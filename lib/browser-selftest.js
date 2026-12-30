const puppeteer = require('puppeteer-core');
const os = require('os');
const path = require('path');
(async () => {
  const profile = path.join(os.tmpdir(), 'archie-post-selftest');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    userDataDir: profile,
    args: ['--no-first-run', '--no-default-browser-check'],
  });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
  await page.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
  console.log('title:', await page.title());
  console.log('ua ok');
  await browser.close();
  console.log('chrome launch ok');
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
