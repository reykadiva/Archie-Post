// Resolve link share grup Facebook jadi URL kanonik /groups/<id>/ memakai profil bot yang sudah login.
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');

const links = process.argv.slice(2);

(async () => {
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const { browser, page } = await browserApi.launch(config);

  try {
    for (const link of links) {
      await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
      await humanize.sleep(5000);
      const finalUrl = page.url();
      const title = await page.title().catch(() => '');
      console.log(`${link}\n  -> ${finalUrl}\n  -> ${title}\n`);
    }
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
