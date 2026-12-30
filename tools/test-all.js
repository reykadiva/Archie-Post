// Uji end-to-end: satu browser, empat target posting berurutan.
// Pakai: node tools/test-all.js [--attach] [--only x] [--dry]
const fs = require('fs');
const path = require('path');
const paths = require('../lib/paths');
const settingsLoader = require('../lib/settings');
const stateStore = require('../lib/state');
const content = require('../lib/content');
const rotate = require('../lib/rotate');
const imagesLib = require('../lib/images');
const browserApi = require('../lib/browser');
const postflow = require('../lib/postflow');
const humanize = require('../lib/humanize');

const args = process.argv.slice(2);
const has = (flag) => args.includes(`--${flag}`);
const value = (flag, fallback = null) => {
  const i = args.indexOf(`--${flag}`);
  return i === -1 ? fallback : args[i + 1];
};

function buildJobs(config, state) {
  const jobs = [];
  // Alokasi memakai salinan state supaya tiap target dapat teks berbeda tanpa mengubah hitungan asli.
  const allocation = JSON.parse(JSON.stringify(state));

  const add = (platform, targetIndex) => {
    const loaded = content.load(platform, 'reseller');
    if (!loaded.blocks.length) return;
    const pick = rotate.pickByEnter(loaded.blocks, platform, 'reseller', allocation);
    stateStore.markUsed(allocation, platform, 'reseller', pick.item.id);
    const targets = config.platforms[platform].targets || [null];
    const target = targets[targetIndex] || targets[0];
    jobs.push({
      platform,
      audience: 'reseller',
      textId: pick.item.id,
      caption: pick.item.text,
      images: imagesLib.resolveSet(config, platform),
      target,
      label: `${platform}${target ? ` / ${target.name}` : ''}`,
    });
  };

  add('x', 0);
  add('threads', 0);
  const fbTargets = config.platforms.facebook.targets || [];
  fbTargets.forEach((_, index) => add('facebook', index));
  return jobs;
}

(async () => {
  const config = settingsLoader.load();
  const state = stateStore.load();

  const only = value('only');
  let jobs = buildJobs(config, state);
  if (only) jobs = jobs.filter((job) => job.platform === only);

  if (has('dry')) {
    for (const job of jobs) {
      console.log(`[dry] ${job.label} #${job.textId} ${job.caption.length} karakter, ${job.images.length} gambar`);
    }
    return;
  }

  const attach = has('attach');
  const session = attach ? await browserApi.connect() : await browserApi.launch(config);
  const report = [];

  try {
    for (const job of jobs) {
      console.log(`\n=== ${job.label} ===`);
      const result = await postflow.post(job, config, {
        session,
        log: (m) => console.log(`  ${m}`),
        waitHuman: async (m) => {
          await postflow.capture(session.page, job.platform, 'need-human', 40);
          throw Object.assign(new Error(m), { code: 'NEEDS_HUMAN' });
        },
        beforeSubmit: async () => true,
      });

      if (result.status === 'posted' || result.status === 'unverified') {
        stateStore.markUsed(state, job.platform, job.audience, job.textId);
        stateStore.addHistory(state, {
          platform: job.platform,
          audience: job.audience,
          textId: job.textId,
          target: job.target ? job.target.name : null,
          status: result.status,
          detail: result.detail,
        });
        stateStore.save(state);
      }

      report.push({
        label: job.label,
        textId: job.textId,
        status: result.status,
        detail: result.detail || '',
        screenshots: result.screenshots || (result.screenshot ? [result.screenshot] : []),
      });
      console.log(`  -> ${result.status} ${result.detail || ''}`);
    }
  } finally {
    if (attach) session.browser.disconnect();
    else await session.browser.close().catch(() => null);
  }

  const outFile = path.join(paths.diagnostics, 'test-report.json');
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8');

  console.log('\n=== RINGKASAN ===');
  for (const row of report) console.log(`${row.status.padEnd(11)} ${row.label}  ${row.detail}`);
  console.log(`laporan: ${outFile}`);
  process.exitCode = report.every((r) => r.status === 'posted') ? 0 : 1;
})().catch(async (err) => {
  console.error(`GAGAL [${err.code || 'ERROR'}] ${err.message}`);
  process.exitCode = 1;
  await humanize.sleep(200);
});
