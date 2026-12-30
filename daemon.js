// Daemon: nunggu slot sesuai jadwal, posting ke semua platform, ulang 24 jam penuh.
// Jalankan: node daemon.js            (mulai bekerja)
//           node daemon.js --dry      (lihat rencana 24 jam, tidak posting)
const settingsLoader = require('./lib/settings');
const stateStore = require('./lib/state');
const schedule = require('./lib/schedule');
const services = require('./lib/services');
const runner = require('./lib/runner');
const time = require('./lib/time');
const paths = require('./lib/paths');
const fs = require('fs');
const path = require('path');

const RETRYABLE = new Set(['SELECTOR', 'TEXT_LOST', 'ERROR', 'TIMEOUT', 'UPLOAD', 'FB_QUERY']);
// Kalau platform membalas error internalnya sendiri, hentikan platform itu beberapa saat.
const REST_CODES = new Set(['UPLOAD', 'FB_QUERY']);
const LOCK_FILE = path.join(paths.data, 'daemon.pid');

// Cegah dua daemon jalan bareng: itu bakal posting dobel di slot yang sama.
// Detak (heartbeat) dipakai karena Windows bisa memakai ulang nomor pid proses yang sudah mati.
const LOCK_TTL_MS = 5 * 60000;

function readLock() {
  try {
    return JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeLock() {
  fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, heartbeat: Date.now() }), 'utf8');
}

function heartbeat() {
  const current = readLock();
  if (current && current.pid === process.pid) writeLock();
}

function acquireLock() {
  paths.ensure(paths.data);
  const existing = readLock();

  if (existing && existing.pid) {
    const fresh = Date.now() - (existing.heartbeat || 0) < LOCK_TTL_MS;
    let alive = false;
    try {
      process.kill(existing.pid, 0);
      alive = true;
    } catch {
      // proses lama sudah mati
    }
    if (alive && fresh) return { ok: false, pid: existing.pid };
  }

  writeLock();
  const release = () => {
    try {
      const current = readLock();
      if (current && current.pid === process.pid) fs.rmSync(LOCK_FILE, { force: true });
    } catch {
      // biarkan
    }
  };

  process.on('exit', release);
  process.on('SIGINT', () => process.exit(0));
  process.on('SIGTERM', () => process.exit(0));
  return { ok: true, pid: process.pid };
}

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : true;
}

function log(message) {
  console.log(`[${time.stamp(new Date())}] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function daemonConfig(config) {
  const cfg = config.daemon || {};
  return {
    headless: cfg.headless !== false,
    graceMinutes: cfg.graceMinutes || 20,
    platforms: cfg.platforms && cfg.platforms.length ? cfg.platforms : ['facebook', 'x', 'threads'],
    facebookTypes: cfg.facebookTypes || ['profile'],
    retryLimit: cfg.retryLimit || 3,
    restMinutes: cfg.restMinutes || 120,
  };
}

function targetTypesFor(platform, daemon) {
  return platform === 'facebook' ? daemon.facebookTypes : null;
}

function sleepUntil(timestamp) {
  return sleepWithHeartbeat(timestamp - Date.now());
}

// Tidur panjang harus tetap menulis detak, kalau tidak kunci dianggap basi oleh pengecek status.
async function sleepWithHeartbeat(ms) {
  const end = Date.now() + Math.max(0, ms);
  while (Date.now() < end) {
    heartbeat();
    await sleep(Math.min(end - Date.now(), 60000));
  }
}

function printPlan(config, hours) {
  const rows = schedule.plan(config, Date.now(), hours);
  const daemon = daemonConfig(config);

  log(`rencana ${hours} jam ke depan (zona ${time.TIME_ZONE})`);
  let posts = 0;
  for (const row of rows) {
    if (row.cooldown) {
      const minutes = Math.round(row.durationMs / 60000);
      console.log(`  ${schedule.label(row.at).slice(0, 16)}  -- cooldown ${minutes} menit --`);
      continue;
    }

    const images = services.imageFiles(row.service);
    const platforms = daemon.platforms.filter((platform) => {
      if (platform !== 'facebook') return true;
      return Boolean(runner.pickTarget(config, platform, daemon.facebookTypes));
    });
    posts += platforms.length;
    const img = images.length ? `${images.length} gambar` : 'GAMBAR BELUM ADA';
    console.log(
      `  ${schedule.label(row.at).slice(0, 16)}  siklus ${row.cycleIndex}  ${row.service.label} / ${row.audience}  ${platforms.join(', ')}  ${img}`,
    );
  }
  log(`${posts} post di ${daemon.platforms.length} platform (${rows.filter((r) => !r.cooldown).length} slot)`);
  log(daemon.headless ? 'mode headless: Chrome jalan di latar belakang' : 'mode jendela: Chrome terlihat');
}

function blockedUntil(state, platform) {
  const map = (state.daemon && state.daemon.platformRest) || {};
  const until = map[platform];
  return until && until > Date.now() ? until : null;
}

function restPlatform(state, platform, minutes, reason) {
  state.daemon = state.daemon || {};
  state.daemon.platformRest = state.daemon.platformRest || {};
  state.daemon.platformRest[platform] = Date.now() + minutes * 60000;
  log(`  ${platform}: diistirahatkan ${minutes} menit (${reason})`);
}

async function runSlot(config, state, slot, daemon) {
  const now = Date.now();
  const late = now - slot.slotStart;

  if (late > daemon.graceMinutes * 60000) {
    log(`slot ${slot.service.label} / ${slot.audience} terlewat ${Math.round(late / 60000)} menit, dilewati (tidak ditumpuk)`);
    return { skipped: 'LATE' };
  }

  log(`=== ${slot.service.label} / ${slot.audience} -> ${daemon.platforms.join(', ')} ===`);
  const summary = { posted: 0, failed: 0, skipped: 0 };

  for (const platform of daemon.platforms) {
    const restUntil = blockedUntil(state, platform);
    if (restUntil) {
      log(`  ${platform}: dilewati, istirahat sampai ${time.stamp(new Date(restUntil).toISOString()).slice(11, 16)}`);
      summary.skipped += 1;
      continue;
    }

    const targetTypes = targetTypesFor(platform, daemon);
    let attempt = 1;
    let lastResult = null;

    while (attempt <= daemon.retryLimit) {
      try {
        const result = await runner.postOne({
          config,
          state,
          service: slot.service,
          platform,
          audience: slot.audience,
          headless: daemon.headless,
          targetTypes,
          log: (message) => log(`  ${platform}: ${message}`),
          waitHuman: async (message) => {
            const err = new Error(message);
            err.code = 'NEEDS_HUMAN';
            throw err;
          },
        });
        lastResult = result;

        if (result.status === 'posted' || result.status === 'unverified') {
          log(`  ${platform}: ${result.status}${attempt > 1 ? ` · percobaan ${attempt}` : ''} ${result.detail || ''}`);
          summary.posted += 1;
          break;
        }

        if (result.code === 'NO_CONTENT' || result.code === 'NO_IMAGE') {
          log(`  ${platform}: dilewati · ${result.detail}`);
          summary.skipped += 1;
          break;
        }

        const retryable = RETRYABLE.has(result.code);
        if (REST_CODES.has(result.code)) {
          restPlatform(state, platform, daemon.restMinutes, result.code);
        }
        if (!retryable || attempt === daemon.retryLimit) {
          log(`  ${platform}: gagal [${result.code || result.status}] ${result.detail || ''}`);
          summary.failed += 1;
          break;
        }

        log(`  ${platform}: gagal [${result.code}] ${result.detail || ''} · ulang (${attempt}/${daemon.retryLimit})`);
      } catch (err) {
        lastResult = { status: 'failed', code: err.code || 'ERROR', detail: err.message };
        log(`  ${platform}: error [${err.code || 'ERROR'}] ${err.message}`);

        if (err.code === 'AUTH' || err.code === 'NEEDS_HUMAN') {
          log(`  ${platform}: butuh login manual sekali · jalankan "npm run login" (jendela terlihat)`);
        }

        if (attempt === daemon.retryLimit || err.code === 'NEEDS_HUMAN') {
          summary.failed += 1;
          break;
        }
        log(`  ${platform}: ulang (${attempt}/${daemon.retryLimit})`);
      }

      attempt += 1;
      await sleep(8000);
    }

    if (lastResult === null) summary.failed += 1;
  }

  log(`slot selesai: ${summary.posted} terkirim, ${summary.failed} gagal, ${summary.skipped} dilewati`);
  return summary;
}

async function run({ dry = false, hours = 24 } = {}) {
  const config = settingsLoader.load();
  // Daemon tidak boleh meninggalkan Chrome terbuka: jendela sisa bikin profil terkunci
  // dan semua slot berikutnya ikut gagal.
  config.browser.keepOpenOnError = false;
  const daemon = daemonConfig(config);
  const list = services.list(config);

  if (!list.length) {
    log('settings.json: services.list kosong');
    process.exitCode = 1;
    return;
  }

  if (dry) {
    printPlan(config, hours);
    return;
  }

  const lock = acquireLock();
  if (!lock.ok) {
    log(`daemon sudah jalan (pid ${lock.pid}), yang ini keluar`);
    return;
  }

  paths.ensure(paths.logs);
  let state = stateStore.load();
  state.daemon = state.daemon || { lastSlot: null };

  log(`daemon hidup · ${list.length} layanan · slot ${config.services.slotMinutes} menit · cooldown ${config.services.cooldownMinutes} menit`);
  log(`platform: ${daemon.platforms.join(', ')}${daemon.headless ? ' · headless' : ' · jendela'}`);

  for (;;) {
    heartbeat();
    const now = Date.now();
    const slot = schedule.at(config, now);

    if (slot.kind === 'waiting') {
      const wait = slot.nextStart - now;
      const nextLabel = `${slot.nextService.label}/${slot.nextAudience}`;
      log(`menunggu slot berikutnya: ${schedule.label(slot.nextStart)} ${nextLabel} (${Math.ceil(wait / 60000)} menit)`);
      await sleep(Math.min(wait, 60000));
      continue;
    }

    if (slot.kind !== 'slot') {
      log(`slot unknown kind: ${slot.kind}`);
      await sleep(60000);
      continue;
    }

    const key = new Date(slot.slotStart).toISOString();
    if (state.daemon.lastSlot === key) {
      const wait = (slot.nextStart || now + 60000) - now;
      await sleep(Math.min(Math.max(wait, 5000), 60000));
      continue;
    }

    await runSlot(config, state, slot, daemon);
    
    // Reload state karena runner.postOne sudah save (tambah history + counter)
    const freshState = stateStore.load();
    freshState.daemon = freshState.daemon || {};
    freshState.daemon.lastSlot = key;
    freshState.daemon.platformRest = state.daemon.platformRest; // Keep rest state
    stateStore.save(freshState);
    
    // Update reference untuk loop berikutnya
    state = freshState;

    await sleep(5000);
  }
}

if (require.main === module) {
  run({ dry: process.argv.includes('--dry'), hours: Number.parseInt(arg('hours', '24'), 10) || 24 }).catch((err) => {
    log(`daemon berhenti: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { run, printPlan, runSlot, daemonConfig, acquireLock, heartbeat, readLock, LOCK_FILE, LOCK_TTL_MS };
