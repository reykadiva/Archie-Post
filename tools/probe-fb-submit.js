// Probe tombol kirim Facebook di mode headless: dump semua kandidat tombol setelah media terpasang.
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');
const common = require('../lib/platforms/common');

(async () => {
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const target = config.platforms.facebook.targets[0];
  const images = require('../lib/images').resolveSet(config, 'facebook');

  const { browser, page } = await browserApi.launch(config, { headless: true });
  try {
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(3500);

    const clicked = await common.clickText(page, ['Apa yang Anda pikirkan', 'Tulis sesuatu'], 'body', 15000);
    console.log('buka composer:', JSON.stringify(clicked));
    await humanize.sleep(3000);

    const editor = await page.$('div[role="dialog"] div[contenteditable="true"]');
    if (!editor) {
      console.log('editor tidak ketemu');
      return;
    }
    await editor.click();
    await page.keyboard.type('tes tombol kirim', { delay: 20 });
    await humanize.sleep(500);

    const input = await page.$('div[role="dialog"] input[type="file"][accept*="image"]');
    if (input) {
      await input.uploadFile(images[0]);
      console.log('upload 1 gambar');
    }
    await humanize.sleep(6000);

    const dump = await page.evaluate(() => {
      const dialogs = [...document.querySelectorAll('div[role="dialog"]')].map((d) => {
        const b = d.getBoundingClientRect();
        return { w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.x), y: Math.round(b.y) };
      });
      const buttons = [...document.querySelectorAll('[role="button"], button, input[type="submit"]')].map((n) => {
        const b = n.getBoundingClientRect();
        return {
          tag: n.tagName,
          aria: (n.getAttribute('aria-label') || '').slice(0, 30),
          text: (n.innerText || '').trim().slice(0, 30),
          value: n.value || '',
          role: n.getAttribute('role'),
          x: Math.round(b.x),
          y: Math.round(b.y),
          w: Math.round(b.width),
          h: Math.round(b.height),
          disabled: n.getAttribute('aria-disabled') || n.disabled || false,
        };
      });
      return { dialogs, buttons: buttons.filter((b) => /kirim|posting|post/i.test(`${b.aria} ${b.text} ${b.value}`)) };
    });

    console.log(JSON.stringify(dump, null, 1));
    await page.screenshot({ path: require('path').join(require('../lib/paths').diagnostics, 'probe-fb-submit.png') });
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
