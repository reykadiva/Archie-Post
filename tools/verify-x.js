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
  await page.goto('https://x.com/arashieyyy', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 6000));
  const body = (await page.evaluate(() => document.body.innerText || '')).toLowerCase();
  const loaded = content.load('x', 'reseller');
  const hits = loaded.blocks.map((b) => b.text.split('\n')[0].slice(0, 30).toLowerCase()).filter((n) => body.includes(n));
  console.log('caption cocok di profil X:', JSON.stringify(hits));
  await page.screenshot({ path: paths.diagnostics + '\\verify-x-profile.png' });
  await browser.close();
})();
