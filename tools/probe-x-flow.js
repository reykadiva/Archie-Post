const puppeteer = require('puppeteer-core');
const path = require('path');
const paths = require('../lib/paths');

async function main() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false,
    userDataDir: paths.chromeProfile,
    defaultViewport: null,
    args: ['--start-maximized','--no-first-run','--no-default-browser-check','--lang=id-ID','--disable-notifications'],
  });
  const page = (await browser.pages())[0] || (await browser.newPage());
  const dump = async (l) => {
    const s = await page.evaluate(() => ({ hash: location.hash, inputs: [...document.querySelectorAll('input')].map((i) => i.type), body: (document.body.innerText || '').slice(0, 200).replace(/\n/g, ' | ') }));
    console.log(l, JSON.stringify(s));
  };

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
  await dump('after-email');

  // fokuskan tautan lalu tekan Enter
  const focused = await page.evaluate(() => {
    const link = [...document.querySelectorAll('button, [role="button"], a')].find((n) => (n.innerText||'').trim().toLowerCase() === 'gunakan kata sandi' && n.getBoundingClientRect().top > 0);
    if (!link) return false;
    link.focus();
    return document.activeElement === link;
  });
  console.log('focused:', focused);
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 5000));
  await dump('after-enter');

  // kalau masih belum, coba Space
  await page.keyboard.press('Space');
  await new Promise((r) => setTimeout(r, 4000));
  await dump('after-space');
  await page.screenshot({ path: path.join(paths.diagnostics, 'probe-pw2.png') });
  await browser.close();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
