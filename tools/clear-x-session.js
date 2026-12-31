// Bersihkan cookie sesi X di profil (domain x.com / .x.com) tanpa menyentuh sesi FB/Threads.
const settingsLoader = require('../lib/settings');
const browserApi = require('../lib/browser');

(async () => {
  const config = settingsLoader.load();
  const { browser } = await browserApi.launch(config, { headless: true });

  const cookies = await browser.cookies();
  const xCookies = cookies.filter((c) => /(^|\.)x\.com$/i.test(c.domain));
  console.log(`Cookie total: ${cookies.length}, cookie X: ${xCookies.length}`);

  for (const cookie of xCookies) {
    await browser.deleteCookie(cookie).catch(() => null);
  }
  console.log('Cookie X dihapus. Sesi X lama sudah tidak ada di profil.');

  await browser.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
