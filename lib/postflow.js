const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const browserApi = require('./browser');
const platformModules = require('./platforms');
const auth = require('./platforms/auth');
const humanize = require('./humanize');

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function pruneDiagnostics(limit) {
  paths.ensure(paths.diagnostics);
  const files = fs
    .readdirSync(paths.diagnostics)
    .filter((f) => f.endsWith('.png'))
    .map((f) => ({ f, t: fs.statSync(path.join(paths.diagnostics, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const entry of files.slice(limit)) {
    fs.unlinkSync(path.join(paths.diagnostics, entry.f));
  }
}

async function capture(page, platform, tag, limit = 20) {
  paths.ensure(paths.diagnostics);
  const file = path.join(paths.diagnostics, `${stamp()}-${platform}-${tag}.png`);
  await page.screenshot({ path: file }).catch(() => null);
  pruneDiagnostics(limit);
  return fs.existsSync(file) ? file : null;
}

async function post(job, config, hooks = {}) {
  const log = hooks.log || (() => {});
  const mod = platformModules.get(job.platform);
  const limit = config.posting.keepDiagnostics;
  let session = null;
  let ownSession = true;

  const ctx = {
    log,
    waitHuman: hooks.waitHuman || (async (message) => log(message)),
    shot: async (stage) => {
      if (!session) return null;
      return capture(session.page, job.platform, stage, limit).catch(() => null);
    },
  };

  const attached = hooks.attach === true;
  const headless = hooks.headless === true;

  try {
    session =
      hooks.session ||
      (attached ? await browserApi.connect() : await browserApi.launch(config, { headless }));
    ownSession = !hooks.session;
    const { browser, page } = session;

    const sessionInfo = await auth.ensureLoggedIn(page, job.platform, ctx);
    log(`Sesi: ${sessionInfo.via}`);

    await mod.prepare(page, job, config, ctx);
    const preShot = await capture(page, job.platform, 'pre-post', limit);

    if (hooks.beforeSubmit) {
      const proceed = await hooks.beforeSubmit({ preShot, page });
      if (!proceed) {
        await humanize.sleep(500);
        if (!ownSession) { /* sesi milik pemanggil */ }
        else if (attached) browser.disconnect();
        else await browser.close().catch(() => null);
        return { status: 'cancelled', detail: 'dibatalkan sebelum klik Post', screenshots: [preShot].filter(Boolean) };
      }
    }

    const result = await mod.finalize(page, job, config, ctx);
    const postShot = await capture(page, job.platform, result.ok ? 'posted' : 'unverified', limit);
    await humanize.sleep(2500);
    if (!ownSession) { /* biarkan sesi tetap hidup */ }
    else if (attached) browser.disconnect();
    else await browser.close().catch(() => null);

    return {
      status: result.ok ? 'posted' : 'unverified',
      detail: result.detail,
      sessionVia: sessionInfo.via,
      screenshots: [preShot, postShot].filter(Boolean),
    };
  } catch (err) {
    let shot = null;
    if (session) shot = await capture(session.page, job.platform, 'error', limit);

    // Chrome yang ditinggal terbuka mengunci profil dan menggagalkan slot berikutnya.
    const forceClose = Boolean(
      session && ownSession && !attached && (hooks.headless || !config.browser.keepOpenOnError),
    );
    if (forceClose) await session.browser.close().catch(() => null);
    const leftOpen = Boolean(session && ownSession && !attached && !forceClose);

    return {
      status: 'failed',
      code: err.code || 'ERROR',
      detail: err.message,
      screenshot: shot,
      browserLeftOpen: leftOpen,
    };
  }
}

async function checkLogin(config, hooks = {}) {
  const log = hooks.log || (() => {});
  const ctx = { log, waitHuman: hooks.waitHuman || (async (message) => log(message)) };
  const results = [];
  let session = null;
  let ownSession = true;

  try {
    session = await browserApi.launch(config, { headless: hooks.headless === true });
    const { page } = session;

    for (const [key, cfg] of Object.entries(config.platforms)) {
      if (cfg.enabled === false) continue;
      log(`--- ${cfg.label || key} ---`);
      try {
        const info = await auth.ensureLoggedIn(page, key, ctx);
        results.push({ key, label: cfg.label || key, loggedIn: true, via: info.via });
      } catch (err) {
        results.push({ key, label: cfg.label || key, loggedIn: false, via: err.message });
      }
    }
  } finally {
    if (session) await session.browser.close().catch(() => null);
  }

  return results;
}

module.exports = { post, checkLogin, capture };
