const puppeteer = require('puppeteer-core');
const path = require('path');
const paths = require('../lib/paths');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false,
    userDataDir: paths.chromeProfile,
    defaultViewport: null,
    args: ['--start-maximized','--no-first-run','--no-default-browser-check','--lang=id-ID','--disable-notifications'],
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 6000));
  const info = await page.evaluate(() => [...document.querySelectorAll('input, textarea, [contenteditable="true"]')].map((el) => {
    const b = el.getBoundingClientRect();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return {
      tag: el.tagName,
      type: el.type || '',
      name: el.name || '',
      ph: el.placeholder || '',
      aria: el.getAttribute('aria-label'),
      autocomplete: el.getAttribute('autocomplete'),
      box: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)],
      offsetParent: el.offsetParent ? el.offsetParent.tagName : null,
      atPoint: top ? `${top.tagName}.${top.className?.toString().slice(0,30)}` : null,
      isSelf: top === el,
      contains: top ? (el.contains(top) || top.contains(el)) : false,
      value: el.value || '',
    };
  }));
  console.log(JSON.stringify(info, null, 1));
  await page.screenshot({ path: path.join(paths.diagnostics, 'probe-x.png') });
  await browser.close();
})();
