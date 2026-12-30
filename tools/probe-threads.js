// Probe composer Threads: buka dialog, dump field dan tombol apa adanya.
const path = require('path');
const paths = require('../lib/paths');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');

(async () => {
  const config = require('../lib/settings').load();
  const session = await browserApi.launch(config);
  const { browser, page } = session;

  try {
    await page.goto('https://www.threads.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(3000);

    const opened = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('div[role="button"], button, a')];
      for (const node of nodes) {
        const t = (node.innerText || '').trim().toLowerCase();
        if (t === 'utas baru' || t === 'new thread') {
          const box = node.getBoundingClientRect();
          node.click();
          return { x: Math.round(box.x), y: Math.round(box.y), text: node.innerText };
        }
      }
      return null;
    });
    console.log('buka composer:', JSON.stringify(opened));
    await humanize.sleep(3000);

    const dump = await page.evaluate(() => {
      const dialog = document.querySelector('div[role="dialog"]');
      const inputs = [...document.querySelectorAll('input, textarea, [contenteditable="true"]')].map((el) => {
        const b = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          type: el.type || '',
          ph: el.placeholder || '',
          aria: el.getAttribute('aria-label'),
          role: el.getAttribute('role'),
          w: Math.round(b.width),
          h: Math.round(b.height),
          visible: b.width > 0 && b.height > 0,
        };
      });
      const texts = dialog
        ? [...dialog.querySelectorAll('span, div')]
            .map((n) => (n.innerText || '').trim())
            .filter((t) => t && t.length < 40)
            .slice(0, 25)
        : [];
      return { hasDialog: Boolean(dialog), inputs, texts };
    });
    console.log(JSON.stringify(dump, null, 1));
    await page.screenshot({ path: path.join(paths.diagnostics, 'probe-threads-composer.png') });
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
