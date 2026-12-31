// Probe: cek handle X yang sedang login di profil (pakai konfigurasi daemon).
const settingsLoader = require('../lib/settings');
const browserApi = require('../lib/browser');

(async () => {
  const config = settingsLoader.load();
  const { browser, page } = await browserApi.launch(config, { headless: true });

  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
  await new Promise((r) => setTimeout(r, 6000));

  const info = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const handleMatch = text.match(/@([A-Za-z0-9_]{2,15})/);
    const acct = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    return {
      url: location.href,
      title: document.title,
      firstHandle: handleMatch ? handleMatch[1] : null,
      acctText: acct ? (acct.innerText || '').slice(0, 80) : null,
      loginWall: /\/login|\/i\/flow\/login/.test(location.href),
      bodySnippet: text.replace(/\s+/g, ' ').slice(0, 200),
    };
  });

  console.log(JSON.stringify(info, null, 2));
  await browser.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
