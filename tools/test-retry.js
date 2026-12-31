// Uji mekanisme ulang di batch:
// job A selalu gagal (harus dicoba 1 + 3 ulangan lalu menyerah), job B berhasil.
// postflow diganti stub, tanpa browser dan tanpa post sungguhan.
const path = require('path');

const calls = [];
let mode = 'fail';

const postflowPath = require.resolve('../lib/postflow');
require.cache[postflowPath] = {
  id: postflowPath,
  filename: postflowPath,
  loaded: true,
  exports: {
    post: async (job) => {
      calls.push(job.textId);
      if (job.textId === 1) {
        return { status: 'failed', code: 'SELECTOR', detail: 'gagal palsu' };
      }
      return { status: 'posted', detail: 'berhasil palsu', screenshots: [] };
    },
    capture: async () => null,
    checkLogin: async () => [],
  },
};

// Uji ini memakai state asli untuk rotasi, tapi tidak boleh menulis balik ke data/state.json.
const stateModulePath = require.resolve('../lib/state');
const realState = require(stateModulePath);
require.cache[stateModulePath].exports = { ...realState, save: () => {} };

const settings = require('../lib/settings');
const stateStore = require('../lib/state');
const batch = require('../lib/batch');

(async () => {
  const config = settings.load();
  const state = stateStore.load();

  const session = {
    page: { goto: async () => null },
    browser: { close: async () => null, disconnect: () => null },
  };

  const base = { platform: 'x', audience: 'reseller', textId: 1, caption: 'uji', target: null, targetName: null };
  const jobs = [
    { ...base, textId: 1, label: 'A gagal' },
    { ...base, textId: 2, label: 'B lancar' },
  ];

  const results = await batch.runJobs(config, state, jobs, {
    session,
    headless: true,
    waitHuman: async () => true,
  });

  const attemptsA = calls.filter((id) => id === 1).length;
  const attemptsB = calls.filter((id) => id === 2).length;

  console.log('percobaan A:', attemptsA, '| percobaan B:', attemptsB);
  console.log('hasil:', JSON.stringify(results));

  const ok =
    attemptsA === 1 + batch.RETRY_LIMIT &&
    attemptsB === 1 &&
    results[0].status === 'failed' &&
    results[1].status === 'posted';

  console.log(ok ? 'RETRY OK' : 'RETRY GAGAL');
  process.exitCode = ok ? 0 : 1;
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
