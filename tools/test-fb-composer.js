// Uji ketahanan komposer Facebook tanpa memposting apa pun: buka, cek dialog + editor, tutup, ulangi.
// Pakai: node tools/test-fb-composer.js [targetIndex] [jumlahPercobaan]
const settings = require('../lib/settings');
const browserApi = require('../lib/browser');
const humanize = require('../lib/humanize');
const common = require('../lib/platforms/common');
const facebook = require('../lib/platforms/facebook');

const targetIndex = Number.parseInt(process.argv[2] || '0', 10);
const rounds = Number.parseInt(process.argv[3] || '5', 10);
const headless = !process.argv.includes('--window');

(async () => {
  const config = settings.load();
  config.browser.keepOpenOnError = false;
  const target = config.platforms.facebook.targets[targetIndex];
  const { browser, page } = await browserApi.launch(config, { headless });

  let ok = 0;
  try {
    for (let round = 1; round <= rounds; round += 1) {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await humanize.sleep(2500);

      const clicked = await common.clickText(
        page,
        ['Apa yang Anda pikirkan', "What's on your mind", 'Tulis sesuatu'],
        'body',
        20000
      );

      let dialog = clicked ? await facebook.findComposerDialog(page) : null;
      let editor = dialog ? await facebook.findEditor(page, dialog) : null;

      if (!editor && clicked) {
        await common.clickText(page, ['Apa yang Anda pikirkan', "What's on your mind", 'Tulis sesuatu'], 'body', 8000);
        await humanize.sleep(2000);
        dialog = (await facebook.findComposerDialog(page)) || dialog;
        editor = dialog ? await facebook.findEditor(page, dialog) : null;
      }

      const passed = Boolean(clicked && dialog && editor);
      if (passed) ok += 1;
      console.log(`putaran ${round}: ${passed ? 'ok' : 'GAGAL'} (trigger=${Boolean(clicked)}, dialog=${Boolean(dialog)}, editor=${Boolean(editor)})`);

      await page.keyboard.press('Escape').catch(() => null);
      await humanize.sleep(600);
      // Cukup muat ulang halaman untuk membuang dialog; menutup paksa lewat tombol bisa
      // melepas frame dan membuat percobaan berikutnya gagal karena alasan yang salah.
    }
  } finally {
    await browser.close().catch(() => null);
  }

  console.log(`${ok}/${rounds} berhasil membuka komposer`);
  process.exitCode = ok === rounds ? 0 : 1;
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
