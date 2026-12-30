// Probe topic Threads: buka composer, ketik topic, lihat daftar saran.
const path = require('path');
const paths = require('../lib/paths');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');

(async () => {
  const config = require('../lib/settings').load();
  config.browser.keepOpenOnError = false;
  const session = await browserApi.launch(config);
  const { browser, page } = session;

  try {
    await page.goto('https://www.threads.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(3000);

    await page.evaluate(() => {
      const node = [...document.querySelectorAll('div[role="button"], button, a')].find(
        (n) => (n.innerText || '').trim().toLowerCase() === 'utas baru'
      );
      if (node) node.click();
    });
    await humanize.sleep(2500);

    const topic = await page.$('div[role="dialog"] input[placeholder*="topik" i], div[role="dialog"] input[placeholder*="komunitas" i]');
    if (!topic) {
      console.log('input topic tidak ketemu');
      await page.screenshot({ path: path.join(paths.diagnostics, 'probe-topic-missing.png') });
      return;
    }

    await topic.click();
    await humanize.sleep(400);
    await page.keyboard.type('zona uang', { delay: 60 });
    await humanize.sleep(2500);
    await page.screenshot({ path: path.join(paths.diagnostics, 'probe-topic-typed.png') });

    const options = await page.evaluate(() => {
      const out = [];
      for (const node of document.querySelectorAll('[role="option"], [role="listitem"], li, div[role="button"]')) {
        const text = (node.innerText || '').trim();
        if (!text || text.length > 60) continue;
        if (!/zona/i.test(text)) continue;
        const box = node.getBoundingClientRect();
        if (box.width < 20 || box.height < 10) continue;
        out.push({ text, x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), role: node.getAttribute('role') });
      }
      return out;
    });
    console.log('opsi:', JSON.stringify(options, null, 1));

    if (options.length) {
      await page.mouse.click(options[0].x, options[0].y);
      await humanize.sleep(2000);
      const after = await page.evaluate(() => {
        const dialog = document.querySelector('div[role="dialog"]');
        const input = dialog ? dialog.querySelector('input[placeholder*="topik" i], input[placeholder*="komunitas" i]') : null;
        return { inputValue: input ? input.value : null, dialogText: dialog ? dialog.innerText.slice(0, 200) : null };
      });
      console.log('setelah klik:', JSON.stringify(after, null, 1));
      await page.screenshot({ path: path.join(paths.diagnostics, 'probe-topic-after.png') });
    }
  } finally {
    await browser.close().catch(() => null);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
