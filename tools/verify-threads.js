// Cek apakah postingan terakhir benar-benar muncul di profil Threads.
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');
const content = require('../lib/content');

(async () => {
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const session = await browserApi.launch(config);
  const { browser, page } = session;

  try {
    await page.goto('https://www.threads.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(3000);
    const profileHref = await page.evaluate(() => {
      const link = [...document.querySelectorAll('a[href^="/@"]')].find((a) => a.getBoundingClientRect().width > 0);
      return link ? link.getAttribute('href') : null;
    });
    console.log('profil:', profileHref);

    if (!profileHref) {
      await page.screenshot({ path: path.join(paths.diagnostics, 'verify-profile-missing.png') });
      return;
    }

    await page.goto(`https://www.threads.com${profileHref}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(4000);

    const loaded = content.load('threads', 'reseller');
    const needles = loaded.blocks.map((block) => block.text.split('\n')[0].slice(0, 40).toLowerCase());
    const body = (await page.evaluate(() => document.body.innerText || '')).toLowerCase();
    const hit = needles.find((needle) => body.includes(needle));

    console.log('caption pertama yang cocok:', hit || '(tidak ada)');
    await page.screenshot({ path: path.join(paths.diagnostics, 'verify-threads-profile.png'), fullPage: false });
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
