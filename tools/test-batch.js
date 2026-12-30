// Uji alur pilih-banyak tanpa TTY: select dan keputusan review diganti stub, tidak ada browser dibuka.
const path = require('path');

const answers = [
  ['x', 'threads', 'facebook'],
  ['0', '1'],
  'reseller',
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
  for (const job of result.jobs) console.log(`  ${job.label} -> teks #${job.textId}`);
  process.exitCode = result.jobs.length === 4 ? 0 : 1;
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
