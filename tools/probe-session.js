const puppeteer = require('puppeteer-core');
const path = require('path');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    userDataDir: path.join('C:\\Archie-Bot\\Archie-Post', 'profiles', 'chrome'),
    defaultViewport: { width: 1280, height: 900 },
    args: ['--no-first-run', '--no-default-browser-check', '--lang=id-ID'],
  });
  const page = await browser.newPage();
  for (const [name, url] of [['threads', 'https://www.threads.com/'], ['x', 'https://x.com/home'], ['facebook', 'https://www.facebook.com/']]) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 }).catch(() => null);
    await new Promise((r) => setTimeout(r, 2500));
    const info = await page.evaluate(() => {
      const has = (sel) => Boolean(document.querySelector(sel));
      const text = (document.body.innerText || '').slice(0, 3000).toLowerCase();
      return {
        url: location.href,
        title: document.title,
        settings: has('a[href="/settings"]'),
        editable: has('div[contenteditable="true"]'),
        search: has('a[href="/search"]'),
        leftRail: has('div[data-pagelet="LeftRail"]'),
        switcher: has('[data-testid="SideNav_AccountSwitcher_Button"]'),
        newTweet: has('[data-testid="SideNav_NewTweet_Button"]'),
        loginWord: text.includes('log in') || text.includes('masuk'),
      };
    });
    console.log(name, JSON.stringify(info));
  }
  await browser.close();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
