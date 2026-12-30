const puppeteer = require('puppeteer-core');
const path = require('path');
const paths = require('../lib/paths');
async function main() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false, userDataDir: paths.chromeProfile, defaultViewport: null,
    args: ['--start-maximized','--no-first-run','--no-default-browser-check','--lang=id-ID','--disable-notifications'],
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 5000));
  await (await page.$('input[name="username_or_email"]')).click();
  await page.keyboard.type('reyka334@gmail.com', { delay: 15 });
  const pos = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[role="button"],button')].find((n) => (n.innerText||'').trim() === 'Lanjutkan' && n.getBoundingClientRect().top > 0);
    const b = btn.getBoundingClientRect();
    return [b.x + b.width/2, b.y + b.height/2];
  });
  await page.mouse.click(pos[0], pos[1]);
  await new Promise((r) => setTimeout(r, 6000));

  const res = await page.evaluate(() => {
    const link = [...document.querySelectorAll('button')].find((n) => (n.innerText||'').trim().toLowerCase() === 'gunakan kata sandi' && n.getBoundingClientRect().top > 0);
    if (!link) return 'no-link';
    const target = link.querySelector('p') || link;
    const b = target.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, clientX: b.x + b.width/2, clientY: b.y + b.height/2, pointerId: 1, isPrimary: true, button: 0, buttons: 1 };
    target.dispatchEvent(new PointerEvent('pointerdown', opts));
    target.dispatchEvent(new MouseEvent('mousedown', opts));
    target.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0 }));
    target.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
    target.dispatchEvent(new MouseEvent('click', { ...opts, buttons: 0 }));
    return 'dispatched';
  });
  console.log('dispatch:', res);
  await new Promise((r) => setTimeout(r, 5000));
  const after = await page.evaluate(() => ({ hash: location.hash, types: [...document.querySelectorAll('input')].map((i) => i.type), body: (document.body.innerText||'').slice(0,200).replace(/\n/g,' | ') }));
  console.log('after:', JSON.stringify(after));
  await page.screenshot({ path: path.join(paths.diagnostics, 'probe-pw4.png') });
  await browser.close();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
