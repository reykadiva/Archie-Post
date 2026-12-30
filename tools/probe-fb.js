// Probe composer Facebook: klik kotak posting, lihat apa yang muncul.
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');
const common = require('../lib/platforms/common');

(async () => {
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const target = config.platforms.facebook.targets[Number(process.argv[2] || 0)];
  const session = await browserApi.launch(config);
  const { browser, page } = session;

  try {
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(3500);

    const clicked = await common.clickText(page, ['Apa yang Anda pikirkan', 'Tulis sesuatu', "What's on your mind"], 'body', 12000);
    console.log('klik composer:', JSON.stringify(clicked));
    await humanize.sleep(4000);

    const state = await page.evaluate(() => {
      const dialogs = [...document.querySelectorAll('div[role="dialog"], [role="alertdialog"], form')].map((n) => {
        const b = n.getBoundingClientRect();
        return { tag: n.tagName, role: n.getAttribute('role'), w: Math.round(b.width), h: Math.round(b.height) };
      });
      const editors = [...document.querySelectorAll('[contenteditable="true"], textarea')].map((n) => {
        const b = n.getBoundingClientRect();
        return { tag: n.tagName, aria: n.getAttribute('aria-label'), ph: n.placeholder || '', w: Math.round(b.width), h: Math.round(b.height) };
      });
      return { url: location.href, dialogs, editors };
    });
    console.log(JSON.stringify(state, null, 1));
    await page.screenshot({ path: path.join(paths.diagnostics, `probe-fb-${process.argv[2] || 0}.png`) });
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
