// Buka Chrome profil bot di halaman login, lalu lepas prosesnya.
// Jack menyelesaikan captcha/OTP sekali di jendela itu; sesinya tersimpan di profil dan dipakai bot.
const { spawn } = require('child_process');
const fs = require('fs');
const paths = require('../lib/paths');
const settingsLoader = require('../lib/settings');
const auth = require('../lib/platforms/auth');

const TARGETS = {
  x: 'https://x.com/i/flow/login',
  facebook: 'https://www.facebook.com/login',
  threads: 'https://www.threads.com/login',
};

const key = process.argv[2];
const debug = process.argv.includes('--debug');
if (!key || !TARGETS[key]) {
  console.log(`Pakai: node tools/login-window.js <${Object.keys(TARGETS).join('|')}>`);
  process.exit(2);
}

const config = settingsLoader.load();
const chrome = config.browser.executablePath;
if (!fs.existsSync(chrome)) {
  console.error(`Chrome tidak ditemukan: ${chrome}`);
  process.exit(1);
}

paths.ensure(paths.chromeProfile);

const child = spawn(
  chrome,
  [
    `--user-data-dir=${paths.chromeProfile}`,
    `--window-size=${config.browser.windowWidth},${config.browser.windowHeight}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-notifications',
    '--disable-save-password-bubble',
    '--lang=id-ID',
    ...(debug ? ['--remote-debugging-port=9222'] : []),
    TARGETS[key],
  ],
  { detached: true, stdio: 'ignore' }
);

child.unref();

console.log(`Jendela Chrome dibuka untuk login ${key}.`);
console.log(`URL: ${TARGETS[key]}`);
console.log('Selesaikan login (termasuk captcha/OTP) di jendela itu, lalu tutup jendelanya.');
console.log('Setelah itu jalankan: node tools/auto.js --login ' + key);
console.log(`Sesi tersimpan di: ${paths.chromeProfile}`);
