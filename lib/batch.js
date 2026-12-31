// Alur pilih-banyak: platform (dan target Facebook), template promosi, audiens,
// review (teks + gambar persis dari template), lalu kirim semua sekaligus.
const path = require('path');
const content = require('./content');
const rotate = require('./rotate');
const stateStore = require('./state');
const imagesLib = require('./images');
const services = require('./services');
const browserApi = require('./browser');
const postflow = require('./postflow');
const humanize = require('./humanize');
const select = require('./select');
const ui = require('./console');
const brand = require('./brand');

function ruleLine(width) {
  console.log(brand.paint.muted('-'.repeat(width || 58)));
}

function titleLine() {
  console.log(`  ${brand.paint.cream('ARCHIE')} ${brand.paint.muted('· ArkPrem Post Console')}`);
}

function platformItems(config) {
  return Object.keys(config.platforms)
    .filter((key) => config.platforms[key].enabled !== false)
    .map((key) => ({
      key,
      label: config.platforms[key].label || key,
      note: key === 'facebook' ? 'bisa pilih beberapa target' : config.platforms[key].url || '',
    }));
}

function facebookItems(config) {
  return (config.platforms.facebook.targets || []).map((target, index) => ({
    key: String(index),
    label: target.name,
    note: target.type,
  }));
}

function templateItems(config) {
  return services.list(config).map((service) => {
    const files = services.imageFiles(service);
    const names = files.map((file) => path.basename(file)).join(' + ') || '(belum ada gambar)';
    const audiences = (service.audiences || []).join('/');
    return {
      key: service.id,
      label: audiences ? `${service.label || service.id} (${audiences})` : service.label || service.id,
      note: `${files.length} gambar · ${names}`,
    };
  });
}

function audienceItems(service, platform) {
  return (service.audiences || []).map((name) => ({
    key: name,
    label: name,
    note: `${content.load(platform, services.spec(service, name)).blocks.length} teks`,
  }));
}

function pickTextFor(platform, spec, allocationState) {
  const loaded = content.load(platform, spec);
  if (!loaded.blocks.length) return null;
  const pick = rotate.pickByEnter(loaded.blocks, platform, spec, allocationState);
  stateStore.markUsed(allocationState, platform, spec, pick.item.id);
  return { textId: pick.item.id, caption: pick.item.text, usedBefore: pick.item.used };
}

function buildJobs(config, state, platforms, fbTargets, service, audience) {
  const allocation = JSON.parse(JSON.stringify(state));
  const spec = services.spec(service, audience);
  const images = services.imageFiles(service);
  const jobs = [];

  for (const platform of platforms) {
    if (platform === 'facebook') {
      for (const targetIndex of fbTargets) {
        const target = config.platforms.facebook.targets[Number(targetIndex)];
        const picked = pickTextFor('facebook', spec, allocation);
        if (!picked) continue;
        jobs.push({
          platform,
          audience,
          spec,
          service: service.id,
          target,
          targetName: target.name,
          label: `Facebook · ${target.name}`,
          images,
          ...picked,
        });
      }
      continue;
    }

    const picked = pickTextFor(platform, spec, allocation);
    if (!picked) continue;
    jobs.push({
      platform,
      audience,
      spec,
      service: service.id,
      target: null,
      targetName: null,
      label: config.platforms[platform].label || platform,
      images,
      ...picked,
    });
  }

  return jobs;
}

function reviewScreen(config, jobs) {
  ui.clear();
  titleLine();
  ruleLine();
  console.log('RENCANA POST');
  ruleLine();
  jobs.forEach((job, index) => {
    const head = job.caption.split('\n')[0];
    const imgs = (job.images || []).map((file) => path.basename(file)).join(' + ');
    console.log(`  ${index + 1}. ${job.label}  [${job.service}]`);
    console.log(`     ${brand.paint.muted(`teks #${job.textId} · ${job.caption.length} karakter · ${(job.images || []).length} gambar (${imgs})`)}`);
    console.log(`     ${brand.paint.muted(head.slice(0, 68))}`);
  });
  ruleLine();
}

async function review(jobs, config) {
  while (true) {
    reviewScreen(config, jobs);
    const answer = ui.ask('Enter = jalankan semua | b = ubah pilihan | q = batal:');
    if (answer === 'q') return 'cancel';
    if (answer === 'b') return 'back';
    return 'run';
  }
}

// Kegagalan satu target tidak menghentikan yang lain. Job yang gagal diulang sampai 3 kali
// (total maksimal 4 percobaan) sebelum dinyatakan gagal permanen.
const RETRY_LIMIT = 3;
const RETRYABLE = new Set(['SELECTOR', 'TEXT_LOST', 'ERROR', 'TIMEOUT']);

async function runJobs(config, state, jobs, hooks) {
  const attach = Boolean(hooks.attach);
  const headless = hooks.headless === true;
  const session = attach ? await browserApi.connect() : await browserApi.launch(config, { headless });
  const results = [];

  // Di mode headless tidak ada jendela untuk dibantu, jadi langkah manual harus gagal cepat
  // dengan pesan yang menyuruh mengulang memakai mode berjendela.
  const waitHuman = headless
    ? async (message) => {
        const err = new Error(`${message} Mode headless tidak bisa dibantu manual; ulangi dengan Non-headless.`);
        err.code = 'NEEDS_HUMAN';
        throw err;
      }
    : hooks.waitHuman;

  try {
    for (const [index, job] of jobs.entries()) {
      console.log('');
      console.log(`${ui.C.bold}[${index + 1}/${jobs.length}] ${job.label}${ui.C.reset}`);
      ruleLine();

      let result = null;
      let attempts = 0;

      while (attempts <= RETRY_LIMIT) {
        attempts += 1;
        if (attempts > 1) {
          console.log(`  ${ui.C.yellow}[ulang ${attempts - 1}/${RETRY_LIMIT}]${ui.C.reset} menyiapkan halaman lagi`);
          // Halaman dibersihkan supaya dialog atau state sisa percobaan sebelumnya tidak mengganggu.
          await session.page.goto('about:blank').catch(() => null);
          await humanize.sleep(1500 + Math.random() * 1000);
        }

        result = await postflow.post(
          {
            platform: job.platform,
            audience: job.audience,
            textId: job.textId,
            caption: job.caption,
            images: job.images || imagesLib.resolveSet(config, job.platform),
            target: job.target,
          },
          config,
          {
            session,
            log: (message) => console.log(`  ${ui.C.dim}${message}${ui.C.reset}`),
            waitHuman,
            beforeSubmit: async () => true,
          }
        );

        const settled = result.status === 'posted' || result.status === 'unverified';
        if (settled) break;
        if (!RETRYABLE.has(result.code)) break;
        if (attempts > RETRY_LIMIT) break;
      }

      if (result.status === 'posted' || result.status === 'unverified') {
        const spec = job.spec || job.audience;
        stateStore.markUsed(state, job.platform, spec, job.textId);
        state.lastPlatform = job.platform;
        state.lastAudience = spec;
        state.lastService = job.service;
        stateStore.addHistory(state, {
          platform: job.platform,
          audience: job.audience,
          service: job.service,
          textId: job.textId,
          target: job.targetName,
          status: result.status,
          detail: result.detail,
        });
        stateStore.save(state);
      }

      const detail = result.detail || '';
      results.push({
        label: job.label,
        status: result.status,
        detail: attempts > 1 ? `${detail} (percobaan ${attempts})` : detail,
      });
      const tone = result.status === 'posted' ? ui.ok : result.status === 'unverified' ? ui.warn : ui.fail;
      tone(`${job.label}: ${result.status}${detail ? ` · ${detail}` : ''}${attempts > 1 ? ` · ${attempts} percobaan` : ''}`);
    }
  } finally {
    if (attach) session.browser.disconnect();
    else await session.browser.close().catch(() => null);
  }

  return results;
}

function summary(results) {
  console.log('');
  ruleLine();
  console.log('RINGKASAN');
  for (const row of results) {
    const mark = row.status === 'posted' ? '●' : row.status === 'unverified' ? '◐' : '✕';
    console.log(`  ${mark} ${row.label.padEnd(34)} ${row.status}${row.detail ? ` · ${row.detail}` : ''}`);
  }
  const sent = results.filter((row) => row.status === 'posted').length;
  ruleLine();
  console.log(`  ${sent}/${results.length} terkirim`);
}

async function run(config, state, hooks = {}) {
  let platforms = null;
  let fbTargets = [];
  let serviceId = state.lastService || null;

  while (true) {
    ui.clear();
    titleLine();
    ruleLine();

    const pickedPlatforms = await select.multiSelect({
      title: 'PILIH PLATFORM',
      items: platformItems(config),
      preselect: platforms || (state.lastPlatform ? [state.lastPlatform] : []),
    });
    if (!pickedPlatforms) return;
    if (!pickedPlatforms.length) {
      ui.warn('Belum ada platform yang dipilih');
      ui.wait();
      continue;
    }
    platforms = pickedPlatforms;

    if (platforms.includes('facebook')) {
      const targets = await select.multiSelect({
        title: 'PILIH TARGET FACEBOOK',
        items: facebookItems(config),
        preselect: fbTargets.length ? fbTargets : [facebookItems(config)[0].key],
      });
      if (!targets) return;
      if (!targets.length) {
        ui.warn('Pilih minimal satu target Facebook');
        ui.wait();
        continue;
      }
      fbTargets = targets;
    } else {
      fbTargets = [];
    }

    const templates = templateItems(config);
    const pickedTemplate = await select.selectOne({
      title: 'PILIH TEMPLATE PROMOSI',
      items: templates,
      cursor: Math.max(0, templates.findIndex((item) => item.key === serviceId)),
    });
    if (!pickedTemplate) return;
    const service = services.byId(config, pickedTemplate);
    if (!service || !(service.audiences || []).length) {
      ui.fail(`Template "${pickedTemplate}" tidak siap (layanan/audiens kosong di settings.json)`);
      ui.wait();
      continue;
    }
    serviceId = service.id;

    const audiencePick = await select.selectOne({
      title: `PILIH AUDIENS · ${service.label || service.id}`,
      items: audienceItems(service, platforms[0]),
    });
    if (!audiencePick) return;
    const audience = audiencePick;

    const jobs = buildJobs(config, state, platforms, fbTargets, service, audience);
    if (!jobs.length) {
      ui.fail('Tidak ada teks yang bisa dipakai untuk pilihan itu');
      ui.wait();
      continue;
    }

    const decision = hooks.decision ? await hooks.decision(jobs) : await review(jobs, config);
    if (decision === 'cancel') return;
    if (decision === 'back') continue;

    if (hooks.dry) {
      ui.clear();
      titleLine();
      ruleLine();
      console.log(`DRY RUN: ${jobs.length} job siap, tidak ada yang dikirim`);
      for (const job of jobs) {
        const imgs = job.images.map((file) => path.basename(file)).join(' + ');
        console.log(`  ${job.label.padEnd(34)} ${job.service} · teks #${job.textId} · ${job.caption.length} karakter · ${imgs}`);
      }
      ruleLine();
      return { dry: true, jobs };
    }

    let mode = hooks.mode;
    if (!mode) {
      mode = await select.selectOne({
        title: 'MODE JENDELA',
        items: [
          { key: 'window', label: 'Non-headless', note: 'jendela Chrome terbuka, bisa dilihat dan dibantu' },
          { key: 'headless', label: 'Headless', note: 'tanpa jendela, lebih cepat' },
        ],
      });
      if (!mode) return;
    }
    const headless = mode === 'headless';

    ui.clear();
    titleLine();
    ruleLine();
    console.log(`Mulai ${jobs.length} post · mode ${headless ? 'headless' : 'non-headless'}`);
    ruleLine();

    const results = await runJobs(config, state, jobs, {
      attach: hooks.attach,
      headless,
      waitHuman: hooks.waitHuman,
    });

    summary(results);
    await hooks.afterRun?.(results);
    ui.wait();
    return results;
  }
}

module.exports = {
  run,
  runJobs,
  buildJobs,
  platformItems,
  facebookItems,
  templateItems,
  audienceItems,
  RETRY_LIMIT,
};
