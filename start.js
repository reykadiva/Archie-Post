#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const paths = require('./lib/paths');
const settingsLoader = require('./lib/settings');
const stateStore = require('./lib/state');
const content = require('./lib/content');
const rotate = require('./lib/rotate');
const imagesLib = require('./lib/images');
const services = require('./lib/services');
const ui = require('./lib/console');
const postflow = require('./lib/postflow');
const auth = require('./lib/platforms/auth');
const boot = require('./lib/boot');
const batch = require('./lib/batch');
const brand = require('./lib/brand');
const time = require('./lib/time');
const statusLib = require('./lib/status');

const VERSION = '1.0.0';

// Panel V2: fungsi kontrol daemon yang dulu ada di KONTROL-ARCHIE.bat.
const CONTROL_SCRIPT = path.join(paths.ROOT, 'lib', 'control-menu.js');
const PLATFORM_SCRIPT = path.join(paths.ROOT, 'lib', 'platform-setting.js');
const DAEMON_TASK = 'ArchiePost-Daemon';
const LOCK_FILE = path.join(paths.data, 'daemon.pid');

function platformList(config) {
  return Object.entries(config.platforms)
    .filter(([, cfg]) => cfg.enabled !== false)
    .map(([key, cfg]) => ({ key, label: cfg.label || key, targets: cfg.targets || [] }));
}

let lastReport = { allOk: true, notices: [] };

function ruleLine(width = 58) {
  console.log(brand.paint.muted('─'.repeat(width)));
}

function titleLine() {
  const left = `  ${brand.paint.cream('ARCHIE')} ${brand.paint.muted('· ArkPrem Post Console')}`;
  const right = `${brand.paint.muted(`v${VERSION}`)}  `;
  const gap = Math.max(2, 58 - visible(left) - visible(right));
  console.log(`${left}${' '.repeat(gap)}${right}`);
}

function visible(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, '').length;
}

function statusBlock(report) {
  if (!report || !report.notices || !report.notices.length) {
    console.log(`  ${brand.paint.cream('siap')} ${brand.paint.muted('· semua sesi aktif · langsung bisa posting')}`);
    return;
  }
  console.log(`  ${brand.paint.orange('perlu perhatian')}`);
  for (const notice of report.notices) {
    console.log(`    ${notice.label.padEnd(16, ' ')}${brand.paint.muted(notice.detail)}`);
  }
}

function header(config, state, options = {}) {
  ui.clear();
  if (options.hero) brand.heroBlock(VERSION);
  else titleLine();
  console.log('');
  statusBlock(lastReport);
  ruleLine();
}

function waitHuman(message) {
  ui.rule('-');
  ui.warn(message);
  ui.wait('Enter kalau sudah selesai di jendela Chrome');
  return true;
}

function renderMenu() {
  const rows = [
    ['1', 'Post', 'pilih platform, template promosi + gambar, lalu kirim'],
    ['2', 'Cek + login', 'buka Chrome, cek sesi, login otomatis kalau habis'],
    ['3', 'Statistik', 'pemakaian teks per platform'],
    ['4', 'Riwayat', '20 post terakhir'],
    ['5', 'Cek gambar', 'gambar template tiap layanan + default'],
    ['6', 'Settings', 'path settings.json'],
    ['7', 'Status daemon', 'hidup/mati, jadwal, volume, rotasi konten'],
    ['8', 'Jadwal 7 hari', 'preview posting seminggu'],
    ['9', 'Kontrol daemon', 'nyalakan / matikan / restart daemon'],
    ['P', 'Setting platform', 'aktif/nonaktif Facebook, X, Threads'],
    ['0', 'Keluar', ''],
  ];
  console.log(brand.paint.muted('MENU'));
  for (const [key, label, description] of rows) {
    console.log(`  [${key}] ${label.padEnd(14, ' ')}${brand.paint.muted(description)}`);
  }
  ruleLine();
}

function homeScreen(config, state) {
  header(config, state, { hero: true });
  renderMenu();
  const lock = statusLib.lockState();
  if (lock.running) {
    console.log(
      brand.paint.muted(`daemon aktif (pid ${lock.pid}) · menu 1 dan 2 bisa rebutan profil Chrome, cek menu 7 dulu`),
    );
  }
}

function showStats(config, state) {
  header(config, state);
  console.log('STATISTIK PEMAKAIAN TEKS');
  for (const platform of platformList(config)) {
    for (const audience of content.audiences(platform.key)) {
      const blocks = content.load(platform.key, audience).blocks;
      if (!blocks.length) continue;
      const items = rotate.counts(blocks, platform.key, audience, state);
      const total = items.reduce((sum, item) => sum + item.used, 0);
      const usedBlocks = items.filter((item) => item.used > 0).length;
      const lowest = Math.min(...items.map((item) => item.used));
      console.log(`  ${platform.label} / ${audience}: ${total} post, ${usedBlocks}/${blocks.length} teks kepakai, terendah ${lowest}`);
      console.log(`    ${items.map((i) => `${i.id}:${i.used}`).join(' ')}`);
    }
  }
  ui.rule();
  ui.wait();
}

function showHistory(config, state) {
  header(config, state);
  console.log('RIWAYAT 20 POST TERAKHIR (WIB)');
  if (!state.history.length) console.log('  (kosong)');
  for (const entry of state.history.slice(0, 20)) {
    const stamp = time.stamp(entry.at);
    const status = entry.status === 'posted' ? 'ok' : entry.status;
    console.log(`  ${stamp}  ${entry.platform}/${entry.audience} #${entry.textId}  ${status}${entry.detail ? `  ${ui.C.dim}${entry.detail}${ui.C.reset}` : ''}`);
  }
  ui.rule();
  ui.wait();
}

function showImages(config, state) {
  header(config, state);
  console.log('GAMBAR TEMPLATE');
  console.log('  per layanan (dipakai daemon):');
  for (const service of services.list(config)) {
    const files = services.imageFiles(service);
    console.log(`    ${service.label || service.id} · ${service.imageDir}`);
    if (!files.length) console.log('      (folder kosong)');
    for (const check of imagesLib.check(files).sizes) {
      console.log(`      ${path.basename(check.file)}  ${check.kb} KB`);
    }
  }
  const defaults = imagesLib.resolveSet(config, 'default');
  console.log('  default (dipakai posting manual):');
  for (const check of imagesLib.check(defaults).sizes) {
    console.log(`    ${path.basename(check.file)}  ${check.kb} KB`);
  }
  for (const missing of imagesLib.check(defaults).missing) ui.fail(`hilang: ${missing}`);
  ui.rule();
  ui.wait();
}

function showStatus(config, state, { wait = true } = {}) {
  header(config, state);
  console.log('STATUS DAEMON');
  const summary = statusLib.summarize(config, state);
  const { lock, counts, phase } = summary;

  if (lock.running) ui.ok(`hidup · pid ${lock.pid}`);
  else if (lock.stale) ui.warn(`pid ${lock.pid} masih tercatat tapi detaknya basi, kemungkinan sudah mati`);
  else ui.fail('tidak jalan');

  if (phase.kind === 'slot') {
    console.log(`  sekarang   : slot ${phase.service.label} / ${phase.audience}, telat ${Math.round(phase.lateByMs / 60000)} menit`);
  } else {
    console.log('  sekarang   : tidak ada slot berjalan (menunggu jadwal berikutnya)');
  }

  if (summary.catchUp) {
    const cu = summary.catchUp;
    const note = cu.willRun
      ? `akan dikejar (slot berikutnya ${cu.nextInMin} menit lagi, > ${summary.catchUpNextMin} menit)`
      : `dilewati (slot berikutnya ${cu.nextInMin} menit lagi, <= ${summary.catchUpNextMin} menit)`;
    console.log(`  terlewat    : ${cu.service.label} / ${cu.audience} · ${cu.lateMin} menit · ${note}`);
  }

  if (summary.nextService) {
    const at = time.stamp(new Date(summary.nextAt).toISOString()).slice(0, 16);
    console.log(`  berikutnya  : ${summary.nextService.label} / ${summary.nextAudience} · ${at} (${summary.minutesToNext} menit)`);
  }

  console.log(`  hari ini    : ${counts.posted || 0} terkirim · ${counts.unverified || 0} belum pasti · ${counts.failed || 0} gagal`);

  if (summary.last) {
    const service = summary.last.service ? ` ${summary.last.service}` : '';
    console.log(`  terakhir    : ${time.stamp(summary.last.at).slice(0, 16)} ${summary.last.platform}${service} ${summary.last.status}`);
  }

  const tail = statusLib.logLines(5);
  if (tail.length) {
    console.log(`  log terakhir (${path.basename(statusLib.LOG_FILE)}):`);
    for (const line of tail) console.log(`    ${ui.C.dim}${line}${ui.C.reset}`);
  } else {
    console.log('  log terakhir: belum ada');
  }

  ui.rule();
  if (wait) ui.wait();
}

// ---------------------------------------------------------------------------
// Panel V2: kontrol daemon (dipindahkan dari KONTROL-ARCHIE.bat)
// ---------------------------------------------------------------------------

function runNode(script, args) {
  try {
    execFileSync(process.execPath, [script, ...args], { stdio: 'inherit', cwd: paths.ROOT });
  } catch {
    ui.fail(`gagal menjalankan ${path.basename(script)}`);
  }
}

function schtasks(args) {
  try {
    execFileSync('schtasks', args, { windowsHide: true, timeout: 15000, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function processCommandLine(pid) {
  try {
    const out = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`],
      { windowsHide: true, timeout: 10000, encoding: 'utf8' },
    );
    return (out || '').trim();
  } catch {
    return '';
  }
}

function killDaemonPid(lock) {
  if (!lock || !lock.pid) return { killed: false, pid: null, mismatch: false };
  const state = statusLib.lockState();
  if (!state.running && !state.stale) return { killed: false, pid: lock.pid, mismatch: false };

  const cmd = processCommandLine(lock.pid);
  const mismatch = cmd !== '' && !/daemon\.js/i.test(cmd);
  if (mismatch) return { killed: false, pid: lock.pid, mismatch: true };

  try {
    execFileSync('taskkill', ['/F', '/PID', String(lock.pid)], { windowsHide: true, timeout: 10000, stdio: 'ignore' });
  } catch {
    // Proses mungkin sudah mati lebih dulu.
  }
  let alive = true;
  try {
    process.kill(lock.pid, 0);
  } catch {
    alive = false;
  }
  return { killed: !alive, pid: lock.pid, mismatch: false };
}

function removeLock() {
  try {
    fs.unlinkSync(LOCK_FILE);
  } catch {
    // Sudah dihapus proses daemon.
  }
}

function showFullStatus(config, state) {
  for (const page of ['status', 'status2', 'status3', 'status4']) {
    header(config, state);
    runNode(CONTROL_SCRIPT, [page]);
    if (page !== 'status4') ui.wait();
  }
  ui.rule();
  ui.wait();
}

function showSchedule(config, state) {
  header(config, state);
  runNode(CONTROL_SCRIPT, ['jadwal', '7']);
  ui.rule();
  ui.wait();
}

function controlStart(config, state) {
  header(config, state);
  console.log('MENYALAKAN DAEMON');
  const lock = statusLib.lockState();
  if (lock.running) {
    ui.ok(`daemon sudah aktif · pid ${lock.pid} · tidak dijalankan dobel`);
  } else if (schtasks(['/Run', '/TN', DAEMON_TASK])) {
    ui.ok('perintah nyala terkirim · cek menu 7 beberapa detik lagi');
  } else {
    ui.fail(`gagal menyalakan daemon · task "${DAEMON_TASK}" tidak bisa dijalankan, cek Task Scheduler`);
  }
  ui.rule();
  ui.wait();
}

function controlStop(config, state) {
  header(config, state);
  console.log('MATIKAN DAEMON');
  const before = statusLib.lockState();
  schtasks(['/End', '/TN', DAEMON_TASK]);
  if (!before.pid) {
    ui.warn('tidak ada daemon yang tercatat di data/daemon.pid');
  } else {
    const result = killDaemonPid(before);
    if (result.mismatch) {
      ui.fail(`pid ${before.pid} bukan daemon Archie-Post · proses tidak disentuh`);
    } else if (result.killed) {
      removeLock();
      ui.ok(`daemon dimatikan · pid ${before.pid}`);
    } else {
      ui.warn(`daemon (pid ${before.pid}) masih hidup · coba matikan lewat Task Scheduler`);
    }
  }
  ui.rule();
  ui.wait();
}

function controlRestart(config, state) {
  header(config, state);
  console.log('RESTART DAEMON');
  const before = statusLib.lockState();
  schtasks(['/End', '/TN', DAEMON_TASK]);
  if (before.pid) {
    const result = killDaemonPid(before);
    if (result.mismatch) {
      ui.fail(`pid ${before.pid} bukan daemon Archie-Post · restart dibatalkan`);
      ui.rule();
      ui.wait();
      return;
    }
    if (result.killed) {
      removeLock();
      ui.ok(`daemon lama dihentikan · pid ${before.pid}`);
    }
  }
  if (schtasks(['/Run', '/TN', DAEMON_TASK])) {
    ui.ok('perintah restart terkirim · cek menu 7 beberapa detik lagi');
  } else {
    ui.fail(`gagal menjalankan task "${DAEMON_TASK}" · cek Task Scheduler`);
  }
  ui.rule();
  ui.wait();
}

function showPlatforms(config, state) {
  while (true) {
    header(config, state);
    console.log('SETTING PLATFORM AKTIF');
    const current = (config.daemon && config.daemon.platforms) || ['facebook', 'x', 'threads'];
    const rows = [
      ['1', 'Facebook', 'facebook'],
      ['2', 'X / Twitter', 'x'],
      ['3', 'Threads', 'threads'],
    ];
    for (const [key, label, id] of rows) {
      const on = current.includes(id);
      const note = id === 'x' && on ? brand.paint.orange('  (akun suspend, matikan kalau perlu)') : '';
      console.log(`  [${key}] ${label.padEnd(12, ' ')} ${on ? brand.paint.cream('AKTIF') : brand.paint.muted('MATI')}${note}`);
    }
    console.log(`  ${brand.paint.muted('perubahan platform berlaku setelah daemon di-restart (menu 9)')}`);
    ruleLine();
    const answer = ui.ask('Pilih 1-3 untuk toggle, S simpan & keluar, Q batal').toLowerCase();
    if (answer === '') continue;
    if (answer === 'q') return;
    if (answer === 's') {
      console.log('  Pengaturan tersimpan.');
      ui.wait();
      return;
    }
    const pick = { '1': 'facebook', '2': 'x', '3': 'threads' }[answer];
    if (!pick) {
      ui.warn('Input tidak valid');
      ui.wait();
      continue;
    }
    runNode(PLATFORM_SCRIPT, ['toggle', pick]);
    const fresh = settingsLoader.load();
    config.daemon = fresh.daemon;
    console.log(`  ${pick} di-toggle.`);
  }
}

async function checkLogin(config, state) {
  header(config, state);
  console.log('CEK SESI + LOGIN OTOMATIS (Chrome akan terbuka)');
  ui.rule('-');
  const results = await postflow.checkLogin(config, {
    log: (message) => console.log(`  ${ui.C.dim}${message}${ui.C.reset}`),
    waitHuman: async (message) => {
      ui.warn(`${message} · kalau perlu captcha, jalankan "npm run login" (jendela terlihat)`);
      return false;
    },
    headless: config.posting.loginHeadless !== false,
  });
  ui.rule('-');
  for (const row of results) {
    if (row.loggedIn) {
      const how = row.via === 'session' ? 'sesi lama masih aktif' : row.via === 'login' ? 'baru login otomatis' : 'login manual';
      ui.ok(`${row.label}: siap (${how})`);
    } else {
      ui.fail(`${row.label}: belum aktif (${row.via})`);
    }
  }
  const down = results.filter((row) => !row.loggedIn);
  lastReport = down.length
    ? { allOk: false, notices: down.map((row) => ({ label: row.label, detail: `sesi belum aktif (${row.via}), jalankan menu 2 lagi` })) }
    : { allOk: true, notices: [] };
  ui.wait();
}

function planPreview(config, state) {
  header(config, state);
  console.log('SIMULASI ROTASI (tidak membuka browser, hitungan asli tidak diubah)');
  const clone = JSON.parse(JSON.stringify(state));
  for (const platform of platformList(config)) {
    for (const audience of content.audiences(platform.key)) {
      const loaded = content.load(platform.key, audience);
      if (!loaded.blocks.length) continue;
      const picks = [];
      for (let i = 0; i < 3; i += 1) {
        const pick = rotate.pickByEnter(loaded.blocks, platform.key, audience, clone);
        picks.push(pick.item.id);
        stateStore.markUsed(clone, platform.key, audience, pick.item.id);
      }
      const first = loaded.blocks.find((b) => b.id === picks[0]);
      const head = first.text.split('\n')[0];
      console.log(`  ${platform.label}/${audience}: ${loaded.blocks.length} teks, 3 pilihan pertama #${picks.join(' #')}`);
      console.log(`    ${ui.C.dim}${head.slice(0, 80)}${ui.C.reset}`);
    }
  }
  ui.rule('-');
  console.log('  gambar template per layanan:');
  for (const service of services.list(config)) {
    const files = services.imageFiles(service);
    const check = imagesLib.check(files);
    const label = check.ok ? check.sizes.map((s) => `${path.basename(s.file)} ${s.kb}KB`).join(' + ') : 'KOSONG';
    console.log(`    ${service.label || service.id}: ${label}`);
  }
  ui.rule();
}

function noticesFromState(config, state) {
  const notices = [];
  for (const [key, cfg] of Object.entries(config.platforms)) {
    if (cfg.enabled === false) continue;
    const cached = (state.sessions || {})[key];
    if (!cached) {
      notices.push({ label: cfg.label || key, detail: 'sesi belum dicek, jalankan menu 2' });
    } else if (!cached.ok) {
      notices.push({ label: cfg.label || key, detail: 'sesi belum aktif, menu 2 untuk login otomatis' });
    }
  }
  return { allOk: notices.length === 0, notices };
}

async function showDaemonControl(config, state) {
  while (true) {
    header(config, state);
    console.log('KONTROL DAEMON');
    const lock = statusLib.lockState();
    const label = lock.running
      ? brand.paint.cream(`HIDUP · pid ${lock.pid}`)
      : brand.paint.orange(lock.stale ? `pid ${lock.pid} heartbeat basi` : 'MATI');
    console.log(`  status: ${label}`);
    ruleLine('-');
    const rows = [
      ['1', 'Nyalakan daemon'],
      ['2', 'Matikan daemon'],
      ['3', 'Restart daemon'],
      ['0', 'Kembali ke menu utama'],
    ];
    for (const [key, text] of rows) console.log(`  [${key}] ${text}`);
    ruleLine('-');
    const answer = ui.ask('Pilih 1-3 atau 0').toLowerCase();
    if (answer === '0' || answer === 'q') return;
    if (answer === '1') controlStart(config, state);
    else if (answer === '2') controlStop(config, state);
    else if (answer === '3') controlRestart(config, state);
    else {
      ui.warn('Menu tidak dikenal');
      ui.wait();
    }
  }
}

async function main() {
  const config = settingsLoader.load();
  const state = stateStore.load();
  const args = process.argv.slice(2);

  if (args.includes('--menu-preview')) {
    lastReport = noticesFromState(config, state);
    homeScreen(config, state);
    return;
  }
  if (args.includes('--plan')) {
    planPreview(config, state);
    return;
  }
  if (args.includes('--boot-only')) {
    await boot.run(config, state, { animate: false, version: VERSION, forceSession: args.includes('--recheck-session') });
    return;
  }
  if (args.includes('--status')) {
    lastReport = { allOk: true, notices: [] };
    showStatus(config, state, { wait: false });
    return;
  }

  const skipBoot =
    args.includes('--no-boot') || (config.boot && config.boot.animate === false && args.includes('--skip-checks'));
  if (!skipBoot) {
    const animate = !args.includes('--no-anim') && process.stdout.isTTY && !(config.boot && config.boot.animate === false);
    lastReport = await boot.run(config, state, {
      animate,
      version: VERSION,
      forceSession: args.includes('--recheck-session'),
    });
  } else {
    lastReport = args.includes('--report-from-state')
      ? noticesFromState(config, state)
      : { allOk: true, notices: [] };
  }

  homeScreen(config, state);
  if (process.env.ARCHIE_PREVIEW_MENU === '1') return;

  while (true) {
    const answer = ui.ask('Pilih menu');

    if (answer === '0' || answer === 'q') {
      console.log('Sampai jumpa.');
      return;
    }
    if (answer === '1') await batch.run(config, state, { waitHuman });
    else if (answer === '2') await checkLogin(config, state);
    else if (answer === '3') showStats(config, state);
    else if (answer === '4') showHistory(config, state);
    else if (answer === '5') showImages(config, state);
    else if (answer === '6') {
      header(config, state);
      console.log(`Settings: ${paths.settingsFile}`);
      console.log(`State   : ${paths.stateFile}`);
      console.log(`Profil  : ${paths.chromeProfile}`);
      ui.rule();
      ui.wait();
    } else if (answer === '7') showFullStatus(config, state);
    else if (answer === '8') showSchedule(config, state);
    else if (answer === '9') await showDaemonControl(config, state);
    else if (answer.toLowerCase() === 'p') showPlatforms(config, state);
    else if (answer === '') {
      homeScreen(config, state);
      continue;
    } else {
      ui.warn('Menu tidak dikenal');
      ui.wait();
    }

    homeScreen(config, state);
  }
}

module.exports = {
  main,
  renderMenu,
  showFullStatus,
  showSchedule,
  showDaemonControl,
  showPlatforms,
  showImages,
  showStats,
  showHistory,
  showStatus,
  controlStart,
  controlStop,
  controlRestart,
  killDaemonPid,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nFatal: ${err.message}`);
    process.exitCode = 1;
  });
}
