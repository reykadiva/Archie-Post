// Uji apakah headless dengan UA Chrome biasa bisa membaca sesi X (bukan halaman 403).
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

(async () => {
  const config = settings.load();
  const { browser, page } = await browserApi.launch(config, { headless: true });
  try {
    await page.setUserAgent(UA);
    await page.setExtraHTTPHeaders({ 'accept-language': 'id-ID,id;q=0.9,en;q=0.8' });

    for (const [name, url] of [
      ['x', 'https://x.com/home'],
      ['threads', 'https://www.threads.com/'],
      ['facebook', 'https://www.facebook.com/'],
    ]) {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
      await humanize.sleep(2500);
      const info = await page.evaluate(() => ({
        url: location.href,
        title: document.title,
        text: (document.body ? document.body.innerText : '').slice(0, 120).replace(/\n/g, ' | '),
        switcher: Boolean(document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]')),
        leftRail: Boolean(document.querySelector('div[data-pagelet="LeftRail"]')),
        threadSettings: Boolean(document.querySelector('a[href="/settings"]')),
      }));
      console.log(name, JSON.stringify(info));
    }
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
