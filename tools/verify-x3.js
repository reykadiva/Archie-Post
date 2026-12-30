const puppeteer = require('puppeteer-core');
const paths = require('../lib/paths');
const content = require('../lib/content');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false, userDataDir: paths.chromeProfile, defaultViewport: null,
    args: ['--start-maximized','--no-first-run','--no-default-browser-check','--lang=en-US','--disable-notifications'],
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  await page.goto('https://x.com/arashieyyy?x=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 7000));
  const body = (await page.evaluate(() => document.body.innerText || '')).toLowerCase();
  const loaded = content.load('x', 'reseller');
  const found = loaded.blocks.filter((b) => body.includes(b.text.split('\n')[0].slice(0, 28).toLowerCase())).map((b) => b.id);
  console.log('id terlihat:', JSON.stringify(found));
  console.log('cek 14:', loaded.blocks[13].text.split('\n')[0].slice(0, 40));
  const count = (body.match(/arkprem\.web\.id/g) || []).length;
  console.log('penyebutan arkprem di halaman:', count);
  await page.screenshot({ path: paths.diagnostics + '\\verify-x-final.png' });
  await browser.close();
})();
