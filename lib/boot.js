const fs = require('fs');
const { execFileSync } = require('child_process');
const paths = require('./paths');
const content = require('./content');
const imagesLib = require('./images');
const services = require('./services');
const env = require('./env');
const stateStore = require('./state');
const auth = require('./platforms/auth');
const browserApi = require('./browser');
const humanize = require('./humanize');
const brand = require('./brand');
const localTime = require('./time');
const { C } = require('./console');

const SPIN = ['◐', '◓', '◑', '◒'];
const LABEL_WIDTH = 24;
const CRED_KEYS = ['X_EMAIL', 'X_PASSWORD', 'FB_EMAIL', 'FB_PASSWORD', 'THREADS_EMAIL', 'THREADS_PASSWORD'];

function dots(label) {
  return '.'.repeat(Math.max(3, LABEL_WIDTH - label.length));
}

function mark(status) {
  if (status === 'ok') return brand.paint.cream('●');
  if (status === 'warn') return brand.paint.orange('◐');
  return brand.paint.orange('✕');
}

function value(text, status) {
  return status === 'ok' ? brand.paint.muted(text) : brand.paint.orange(text);
}

async function taskLine(label, task, animate) {
  const head = `${label} ${dots(label)} `;

  if (!animate) {
    const result = await task();
    console.log(`  ${mark(result.status)} ${head}${value(result.text, result.status)}`);
    return result;
  }

  let frame = 0;
  process.stdout.write(`  ${brand.paint.muted(SPIN[0])} ${head}`);
  const started = Date.now();
  const timer = setInterval(() => {
    frame += 1;
    process.stdout.write(`\r  ${brand.paint.muted(SPIN[frame % SPIN.length])} ${head}`);
  }, 85);

  let result;
  try {
    result = await task();
  } finally {
    await humanize.sleep(Math.max(0, 220 - (Date.now() - started)));
    clearInterval(timer);
    process.stdout.write('\r\x1b[K');
  }

  console.log(`  ${mark(result.status)} ${head}${value(result.text, result.status)}`);
  return result;
}

function chromeVersion(exe) {
  try {
    const out = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', `(Get-Item '${exe.replace(/'/g, "''")}').VersionInfo.ProductVersion`],
      { timeout: 6000, encoding: 'utf8' }
    );
    return out.trim().split('.')[0];
  } catch {
    return null;
  }
}

function checkChrome(config) {
  const exe = config.browser.executablePath;
  if (!fs.existsSync(exe)) return { status: 'fail', text: 'tidak ditemukan, betulkan browser.executablePath' };
  const major = chromeVersion(exe);
  return { status: 'ok', text: major ? `Chrome ${major}` : 'chrome.exe ditemukan' };
}

function checkContent() {
  const platforms = content.platforms();
  let sets = 0;
  let blocks = 0;
  let chars = 0;
  for (const platform of platforms) {
    for (const audience of content.audiences(platform)) {
      const loaded = content.load(platform, audience);
      sets += 1;
      blocks += loaded.blocks.length;
      chars += loaded.blocks.reduce((sum, block) => sum + block.chars, 0);
    }
  }
  if (!sets) return { status: 'fail', text: 'folder content kosong' };
  return { status: 'ok', text: `${sets} set · ${blocks} teks · ${Math.round(chars / 1000)}k karakter` };
}

function checkImages(config) {
  const groups = [];
  for (const service of services.list(config)) {
    const files = services.imageFiles(service);
    groups.push({ label: service.label || service.id, files });
  }
  const defaults = imagesLib.resolveSet(config, 'default');
  if (defaults.length) groups.push({ label: 'Default', files: defaults });

  const missing = [];
  const sizes = [];
  for (const group of groups) {
    if (!group.files.length) {
      missing.push(`${group.label}: folder gambar kosong`);
      continue;
    }
    const check = imagesLib.check(group.files);
    for (const file of check.missing) missing.push(`${group.label}: ${file}`);
    sizes.push(...check.sizes);
  }
  if (missing.length) {
    return { status: 'fail', text: `${missing.length} file hilang` };
  }
  if (!groups.length) {
    return { status: 'fail', text: 'belum ada gambar template' };
  }
  const total = sizes.reduce((sum, item) => sum + item.kb, 0);
  return { status: 'ok', text: `${groups.length} set · ${sizes.length} gambar · ${total} KB` };
}

function checkCredentials() {
  const filled = CRED_KEYS.filter((key) => env.get(key)).length;
  if (filled === CRED_KEYS.length) return { status: 'ok', text: `${filled}/${CRED_KEYS.length} terisi · login otomatis siap` };
  if (filled === 0) return { status: 'warn', text: 'kosong · login harus manual' };
  return { status: 'warn', text: `${filled}/${CRED_KEYS.length} terisi · sebagian manual` };
}

function checkHistory(state) {
  // Dihitung memakai tanggal WIB, bukan UTC, supaya "hari ini" sama dengan yang dilihat Jack.
  const today = localTime.day();
  const posts = state.history.filter((entry) => localTime.day(entry.at) === today);
  const sent = posts.filter((entry) => entry.status === 'posted').length;
  return { status: 'ok', text: posts.length ? `${sent} terkirim dari ${posts.length} percobaan hari ini` : 'belum ada post hari ini' };
}

function sessionSummary(results) {
  const bits = results.map((row) => {
    const state = row.unknown ? 'tidak bisa dicek' : row.ok ? 'aktif' : 'belum';
    return `${row.label.split(' ')[0]} ${state}`;
  });
  const allOk = results.every((row) => row.ok && !row.unknown);
  return { status: allOk ? 'ok' : 'warn', text: bits.join(' · '), items: results };
}

async function liveSessions(config) {
  const results = [];
  let session = null;
  try {
    session = await browserApi.launch(config, { headless: true });
    const { page } = session;
    for (const [key, cfg] of Object.entries(config.platforms)) {
      if (cfg.enabled === false) continue;
      const home = auth.HOME[key];
      if (!home) continue;

      await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 40000 }).catch(() => null);
      await humanize.sleep(2000);

      const url = page.url();
      const body = await commonText(page);
      const blocked = url.startsWith('chrome-error') || /HTTP ERROR|akses ke x\.com ditolak|access denied/i.test(body.slice(0, 400));
      if (blocked) {
        // Jangan menebak: kalau halaman tidak bisa dibaca, statusnya dilaporkan apa adanya.
        results.push({ key, label: cfg.label || key, ok: false, unknown: true });
        continue;
      }

      const ok = await auth.dashboardOpen(page, key);
      results.push({ key, label: cfg.label || key, ok });
    }
  } finally {
    if (session) await session.browser.close().catch(() => null);
  }
  return results;
}

async function commonText(page) {
  return page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
}

async function sessionCheck(config, state, force) {
  // Cache dimatikan secara default: setiap pembukaan CLI memeriksa sesi sungguhan lewat headless,
  // supaya status tidak pernah tertinggal dari kenyataan.
  const minutes = config.boot && config.boot.sessionCacheMinutes !== undefined ? config.boot.sessionCacheMinutes : 0;
  const keys = Object.keys(config.platforms).filter((key) => config.platforms[key].enabled !== false);
  const cached = state.sessions || {};

  const fresh =
    minutes > 0 &&
    keys.length > 0 &&
    keys.every(
      (key) => cached[key] && cached[key].ok && Date.now() - new Date(cached[key].at).getTime() < minutes * 60000
    );

  if (fresh && !force) {
    const results = keys.map((key) => ({
      key,
      label: config.platforms[key].label || key,
      ok: Boolean(cached[key].ok),
    }));
    const summary = sessionSummary(results);
    const age = Math.max(1, Math.round((Date.now() - new Date(cached[keys[0]].at).getTime()) / 60000));
    return { ...summary, text: `${summary.text} (cek ${age} menit lalu)` };
  }

  const results = await liveSessions(config);
  if (!results.length) return { status: 'warn', text: 'tidak ada platform aktif', items: [] };

  state.sessions = state.sessions || {};
  for (const row of results) {
    if (row.unknown) continue;
    state.sessions[row.key] = { ok: row.ok, at: new Date().toISOString() };
  }
  stateStore.save(state);

  return sessionSummary(results);
}

async function run(config, state, options = {}) {
  const animate = options.animate !== undefined ? options.animate : process.stdout.isTTY;

  brand.heroBlock(options.version || '1.0.0');
  console.log('');

  const report = [];

  const chrome = await taskLine('chrome', async () => checkChrome(config), animate);
  report.push({ key: 'chrome', label: 'Chrome', ...chrome });

  const konten = await taskLine('konten', async () => checkContent(), animate);
  report.push({ key: 'konten', label: 'Konten', ...konten });

  const gambar = await taskLine('gambar template', async () => checkImages(config), animate);
  report.push({ key: 'gambar', label: 'Gambar template', ...gambar });

  const kredensial = await taskLine('kredensial .env', async () => checkCredentials(), animate);
  report.push({ key: 'kredensial', label: 'Kredensial', ...kredensial });

  const riwayat = await taskLine('riwayat hari ini', async () => checkHistory(state), animate);
  report.push({ key: 'riwayat', label: 'Riwayat', ...riwayat });

  const sesi = await taskLine(
    'sesi platform',
    async () => {
      try {
        return await sessionCheck(config, state, options.forceSession);
      } catch (err) {
        return { status: 'warn', text: `tidak bisa dicek (${err.message.slice(0, 40)})`, items: [] };
      }
    },
    animate
  );

  await humanize.sleep(animate ? 320 : 0);

  const notices = [];
  for (const row of report) {
    if (row.status !== 'ok') notices.push({ label: row.label, detail: row.text });
  }
  if (sesi.status !== 'ok') {
    const items = sesi.items && sesi.items.length ? sesi.items : [];
    const down = items.filter((item) => !item.ok);
    if (down.length) {
      for (const item of down) {
        notices.push({
          label: item.label,
          detail: item.unknown
            ? 'tidak bisa dicek lewat headless, buka menu 2 untuk memastikan'
            : 'sesi belum aktif, menu 2 untuk login otomatis',
        });
      }
    } else {
      notices.push({ label: 'Sesi', detail: sesi.text });
    }
  }

  return { allOk: notices.length === 0, notices, session: sesi };
}

module.exports = { run, checkContent, checkImages, checkCredentials, checkHistory };
