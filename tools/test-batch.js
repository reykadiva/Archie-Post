// Uji alur pilih-banyak tanpa TTY: select dan keputusan review diganti stub, tidak ada browser dibuka.
const path = require('path');

const answers = [
  ['x', 'threads', 'facebook'],
  ['0', '1'],
  'topup-game',
  'umum',
];
const decisions = ['run'];

const selectPath = require.resolve('../lib/select');
require.cache[selectPath] = {
  id: selectPath,
  filename: selectPath,
  loaded: true,
  exports: {
    multiSelect: async () => answers.shift(),
    selectOne: async () => answers.shift(),
  },
};

const settings = require('../lib/settings');
const stateStore = require('../lib/state');
const services = require('../lib/services');
const batch = require('../lib/batch');

(async () => {
  const config = settings.load();
  const state = stateStore.load();

  const result = await batch.run(config, state, {
    dry: true,
    decision: async () => decisions.shift(),
    waitHuman: async () => true,
  });

  if (!result || !result.dry) {
    console.error('dry run tidak tercapai');
    process.exit(1);
  }

  console.log(`jumlah job: ${result.jobs.length}`);
  for (const job of result.jobs) {
    console.log(`  ${job.label} -> ${job.service} teks #${job.textId} · ${job.images.map((f) => path.basename(f)).join(' + ')}`);
  }
  const service = services.byId(config, 'topup-game');
  const expected = services.imageFiles(service);
  const ok =
    result.jobs.length === 4 &&
    result.jobs.every(
      (job) =>
        job.service === 'topup-game' &&
        job.spec === 'topup-game/umum' &&
        job.images.length === expected.length &&
        job.images[0] === expected[0]
    );
  process.exitCode = ok ? 0 : 1;
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
