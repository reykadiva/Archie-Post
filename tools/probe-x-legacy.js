const puppeteer = require('puppeteer-core');
const paths = require('../lib/paths');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false, userDataDir: paths.chromeProfile, defaultViewport: null,
    args: ['--start-maximized','--no-first-run','--no-default-browser-check','--lang=id-ID','--disable-notifications'],
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  for (const url of ['https://x.com/login', 'https://mobile.x.com/login', 'https://x.com/i/flow/login?lang=en']) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
    await new Promise((r) => setTimeout(r, 3500));
    const info = await page.evaluate(() => ({
      url: location.href,
      inputs: [...document.querySelectorAll('input')].map((i) => ({ type: i.type, name: i.name, ph: i.placeholder })),
      text: (document.body.innerText || '').slice(0, 120).replace(/\n/g, ' | '),
    }));
    console.log(url, '->', JSON.stringify(info));
  }
  await browser.close();
})();
