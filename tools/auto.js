// Runner tanpa menu, dipakai untuk uji nyata dan debugging: login atau posting satu platform.
// Contoh: node tools/auto.js --login x
//         node tools/auto.js --platform threads --audience reseller
const paths = require('../lib/paths');
const settingsLoader = require('../lib/settings');
const stateStore = require('../lib/state');
const content = require('../lib/content');
const rotate = require('../lib/rotate');
const imagesLib = require('../lib/images');
const servicesLib = require('../lib/services');
const browserApi = require('../lib/browser');
const auth = require('../lib/platforms/auth');
const postflow = require('../lib/postflow');
const humanize = require('../lib/humanize');

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : true;
}

function log(message) {
  console.log(`[auto] ${message}`);
}

function fatal(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function openSession(config, attach, headless) {
  if (attach) return { ...(await browserApi.connect()), attached: true };
  return { ...(await browserApi.launch(config, { headless })), attached: false };
}

async function closeSession(session, keep) {
  if (session.attached) {
    session.browser.disconnect();
    return;
  }
  if (!keep) await session.browser.close().catch(() => null);
}

async function runLogin(config, platformKey, attach) {
  const assist = arg('assist') === true;
  const assistMinutes = Number.parseInt(arg('assist-minutes', '5'), 10) || 5;
  const session = await openSession(config, attach, arg('headless') === true);
  const { page } = session;

  const ctx = {
    log,
    shot: (stage) => postflow.capture(page, platformKey, `auto-${stage}`, 40),
    waitHuman: async (message) => {
      await postflow.capture(page, platformKey, 'need-human', 40);
      if (!assist) throw fatal('NEEDS_HUMAN', message);

      log(`PERLU TINDAKAN: ${message}`);
      log(`Jendela Chrome dibiarkan terbuka. Menunggu sampai ${assistMinutes} menit...`);
      const deadline = Date.now() + assistMinutes * 60000;
      while (Date.now() < deadline) {
        await humanize.sleep(3000);
        if (await auth.dashboardOpen(page, platformKey)) {
          log('Sesi terdeteksi aktif, lanjut.');
          return;
        }
      }
      throw fatal('NEEDS_HUMAN', `waktu tunggu ${assistMinutes} menit habis`);
    },
  };

  try {
    const info = await auth.ensureLoggedIn(page, platformKey, ctx);
    log(`hasil: ${JSON.stringify(info)}`);
    return info.ok;
  } finally {
    await humanize.sleep(assist || attach ? 1200 : 500);
    await closeSession(session, attach);
  }
}

async function runPost(config, state, platformKey, audienceKey, targetIndex, serviceId = null) {
  const service = serviceId ? servicesLib.byId(config, serviceId) : null;
  if (serviceId && !service) throw fatal('NO_SERVICE', `layanan ${serviceId} tidak ada di settings.json`);

  const spec = service ? servicesLib.spec(service, audienceKey) : audienceKey;
  const loaded = content.load(platformKey, spec);
  if (!loaded.blocks.length) throw fatal('NO_CONTENT', `konten ${spec}/${platformKey} kosong`);

  const pick = rotate.pickByEnter(loaded.blocks, platformKey, spec, state);
  const targets = (config.platforms[platformKey].targets || [])[0] ? config.platforms[platformKey].targets : [null];
  const target = targets[targetIndex] || targets[0];

  const images = arg('no-image') === true
    ? []
    : service ? servicesLib.imageFiles(service) : imagesLib.resolveSet(config, platformKey);
  if (!images.length && arg('no-image') !== true) {
    throw fatal('NO_IMAGE', `gambar ${service ? service.imageDir : 'template'} belum ada`);
  }

  const job = {
    service: service ? service.id : null,
    platform: platformKey,
    audience: audienceKey,
    textId: pick.item.id,
    caption: pick.item.text,
    images,
    target,
  };

  log(`post #${job.textId} ke ${platformKey}${target ? ` / ${target.name}` : ''} (${job.caption.length} karakter)`);

  const result = await postflow.post(job, config, {
    log,
    waitHuman: async (message) => {
      throw fatal('NEEDS_HUMAN', message);
    },
    beforeSubmit: async () => true,
    attach: arg('attach') === true,
    headless: arg('headless') === true,
  });

  if (result.status === 'posted' || result.status === 'unverified') {
    stateStore.markUsed(state, job.platform, spec, job.textId);
    state.lastPlatform = job.platform;
    state.lastAudience = spec;
    stateStore.addHistory(state, {
      service: job.service,
      platform: job.platform,
      audience: job.audience,
      textId: job.textId,
      target: target ? target.name : null,
      status: result.status,
      detail: result.detail,
    });
    stateStore.save(state);
  }

  log(`status: ${result.status} ${result.detail || ''}`);
  if (result.screenshots) result.screenshots.forEach((file) => log(`screen: ${file}`));
  return result;
}

(async () => {
  const config = settingsLoader.load();
  if (!process.argv.includes('--keep')) config.browser.keepOpenOnError = false;
  const state = stateStore.load();

  const loginKey = arg('login');
  const attach = arg('attach') === true;
  if (loginKey) {
    const keys = loginKey === true ? Object.keys(config.platforms) : [loginKey];
    let ok = true;
    for (const key of keys) {
      ok = (await runLogin(config, key, attach)) && ok;
    }
    process.exitCode = ok ? 0 : 1;
    return;
  }

  const platform = arg('platform');
  if (!platform) {
    console.log('Pakai: --login <platform> | --platform <platform> [--service <layanan>] [--audience reseller] [--target 0] [--headless] [--attach]');
    process.exitCode = 2;
    return;
  }

  const serviceId = typeof arg('service') === 'string' ? arg('service') : null;
  const service = serviceId ? servicesLib.byId(config, serviceId) : null;
  if (serviceId && !service) {
    console.log(`layanan ${serviceId} tidak ada di settings.json. pilihan: ${servicesLib.list(config).map((s) => s.id).join(', ')}`);
    process.exitCode = 2;
    return;
  }
  const audienceArg = typeof arg('audience') === 'string' ? arg('audience') : null;
  const audience = audienceArg || (service ? service.audiences[0] : 'reseller');
  const targetIndex = Number.parseInt(arg('target', '0'), 10) || 0;
  const result = await runPost(config, state, platform, audience, targetIndex, serviceId);
  process.exitCode = result.status === 'posted' ? 0 : 1;
})().catch((err) => {
  log(`GAGAL [${err.code || 'ERROR'}] ${err.message}`);
  if (err.code === 'NEEDS_HUMAN') {
    log('butuh tindakan manual, screenshot sudah disimpan di diagnostics/');
  }
  process.exitCode = 1;
});
