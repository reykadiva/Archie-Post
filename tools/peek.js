// Lihat isi jendela Chrome yang sedang jalan lewat CDP: screenshot + ringkasan halaman.
// Pakai: node tools/peek.js [nama]
const path = require('path');
const paths = require('../lib/paths');
const browserApi = require('../lib/browser');

(async () => {
  const name = process.argv[2] || 'peek';
  const { browser, page } = await browserApi.connect();
  const info = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    text: (document.body ? document.body.innerText : '').slice(0, 400).replace(/\n+/g, ' | '),
    inputs: [...document.querySelectorAll('input')].map((el) => ({ type: el.type, name: el.name, value: el.value ? '***' : '' })),
  }));
  console.log(JSON.stringify(info, null, 1));
  const file = path.join(paths.diagnostics, `peek-${name}-${Date.now()}.png`);
  await page.screenshot({ path: file });
  console.log('screenshot:', file);
  browser.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
