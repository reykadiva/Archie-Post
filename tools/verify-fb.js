// Cek apakah caption tertentu sudah muncul di halaman Facebook (profil atau grup).
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');
const content = require('../lib/content');

(async () => {
  const index = Number(process.argv[2] || 0);
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const target = config.platforms.facebook.targets[index];

  const session = await browserApi.launch(config);
  const { browser, page } = session;

  try {
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(6000);

    const loaded = content.load('facebook', 'reseller');
    const needles = loaded.blocks.map((block) => block.text.split('\n')[0].slice(0, 35).toLowerCase());
    const body = (await page.evaluate(() => document.body.innerText || '')).toLowerCase();
    const hits = needles.filter((needle) => body.includes(needle));

    console.log(`target: ${target.name}`);
    console.log(`cocok: ${hits.length ? hits.join(' | ') : '(tidak ada)'}`);
    await page.screenshot({ path: path.join(paths.diagnostics, `verify-fb-${index}.png`) });
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
