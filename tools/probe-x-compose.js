const puppeteer = require('puppeteer-core');
const paths = require('../lib/paths');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false, userDataDir: paths.chromeProfile, defaultViewport: null,
    args: ['--start-maximized','--no-first-run','--no-default-browser-check','--lang=en-US','--disable-notifications'],
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  for (const url of ['https://x.com/compose/post', 'https://x.com/home']) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
    await new Promise((r) => setTimeout(r, 4500));
    const info = await page.evaluate(() => {
      const eds = [...document.querySelectorAll('[contenteditable="true"], textarea, input[type="text"]')].map((el) => {
        const b = el.getBoundingClientRect();
        return { tag: el.tagName, aria: el.getAttribute('aria-label'), role: el.getAttribute('role'), ph: el.getAttribute('data-placeholder') || el.placeholder || '', w: Math.round(b.width), h: Math.round(b.height) };
      });
      const btns = [...document.querySelectorAll('button, div[role="button"], [data-testid]')].map((n) => ({ t: (n.innerText || '').trim().slice(0, 20), tid: n.getAttribute('data-testid') })).filter((x) => x.t || x.tid).slice(0, 25);
      return { url: location.href, eds, btns };
    });
    console.log(url, '->', JSON.stringify(info, null, 1));
  }
  await browser.close();
})();
