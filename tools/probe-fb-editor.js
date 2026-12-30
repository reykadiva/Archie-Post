// Probe editor Facebook: buka composer, lalu dump semua dialog dan contenteditable yang benar-benar terlihat.
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');
const common = require('../lib/platforms/common');

const TARGET_INDEX = Number(process.argv[2] || 0);
const HEADLESS = process.argv.includes('--headless');

(async () => {
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const target = config.platforms.facebook.targets[TARGET_INDEX];

  const { browser, page } = await browserApi.launch(config, { headless: HEADLESS });
  try {
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(3500);

    const clicked = await common.clickText(
      page,
      ['Apa yang Anda pikirkan', "What's on your mind", 'Tulis sesuatu'],
      'body',
      20000
    );
    console.log('trigger:', JSON.stringify(clicked));
    await humanize.sleep(4000);

    const dump = await page.evaluate(() => {
      const box = (el) => {
        const b = el.getBoundingClientRect();
        return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
      };

      const dialogs = [...document.querySelectorAll('div[role="dialog"]')].map((d) => ({
        ...box(d),
        aria: d.getAttribute('aria-label') || '',
        text: (d.innerText || '').trim().slice(0, 60).replace(/\n/g, ' | '),
        editors: d.querySelectorAll('[contenteditable="true"], textarea').length,
      }));

      const editables = [...document.querySelectorAll('[contenteditable="true"], textarea')].map((el) => ({
        tag: el.tagName,
        aria: (el.getAttribute('aria-label') || '').slice(0, 50),
        role: el.getAttribute('role') || '',
        ...box(el),
        inDialog: Boolean(el.closest('div[role="dialog"]')),
      }));

      return { dialogs, editables };
    });

    console.log(JSON.stringify(dump, null, 1));
    await page.screenshot({
      path: require('path').join(require('../lib/paths').diagnostics, `probe-fb-editor-${TARGET_INDEX}.png`),
    });
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
