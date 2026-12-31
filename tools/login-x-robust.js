// Login X robust: isi username_or_email dulu, Enter, lalu password, Enter.
// Field password X adalah container yang overlap dengan field email, jadi fokus harus
// diarahkan langsung (el.focus()) tanpa klik (klik mendarat di field email yang di atas).
const settingsLoader = require('../lib/settings');
const browserApi = require('../lib/browser');
const auth = require('../lib/platforms/auth');
const humanize = require('../lib/humanize');

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const log = (m) => console.log(`[login-x] ${m}`);

async function typeInto(input, page, value) {
  await input.evaluate((el) => {
    el.focus();
  }).catch(() => null);
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.type(value, { delay: 35 });
  await humanize.sleep(250);
}

async function setValue(input, page, value) {
  // Set langsung + event input (React), lalu verifikasi nilai.
  await input.evaluate((el, text) => {
    const proto = window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value') || {};
    el.focus();
    if (setter.set) setter.set.call(el, text);
    else el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value).catch(() => null);
  await humanize.sleep(300);
  const current = await input.evaluate((el) => el.value).catch(() => '');
  if (!current.includes(value)) {
    await typeInto(input, page, value);
  }
}

async function findInput(page, sel) {
  const el = await page.$(sel);
  if (!el) return null;
  const box = await el.boundingBox().catch(() => null);
  if (!box || box.width < 40 || box.height < 8) return null;
  return el;
}

(async () => {
  const config = settingsLoader.load();
  const cred = auth.credentials('x');
  if (!cred.ready) { log('Kredensial X belum diisi di .env'); process.exit(1); }

  const assist = arg('assist') === true;
  const assistMinutes = Number.parseInt(arg('assist-minutes', '6'), 10) || 6;
  const headless = arg('headless') === true;

  const { browser, page } = await browserApi.launch(config, { headless });
  const ctx = { log, shot: () => null, waitHuman: async (m) => log(m) };

  log('Buka halaman login X');
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(2500);

  let done = false;
  for (let step = 0; step < 12; step += 1) {
    if (await auth.dashboardOpen(page, 'x')) { done = true; break; }

    const url = page.url();
    const dialogText = ((await page.evaluate(() => {
      const d = [...document.querySelectorAll('div[role="dialog"], [role="alertdialog"]')].filter((n) => n.getBoundingClientRect().height > 0);
      return d.map((n) => n.innerText || '').join('\n');
    }).catch(() => '')) || '').toLowerCase();

    if (/arkose|captcha|i'm not a robot|verifikasi gambar|puzzle/.test(dialogText) || (await page.$('iframe[src*="arkose"], iframe[src*="recaptcha"]'))) {
      log('Captcha terdeteksi — perlu diselesaikan manual.');
      if (assist) { await waitManual(page, browser, 'x', assistMinutes); done = await auth.dashboardOpen(page, 'x'); }
      break;
    }

    if (await page.$('input[name="challenge_response"]')) {
      log('Verifikasi nomor telepon (knowledge_check) — perlu diselesaikan manual.');
      if (assist) { await waitManual(page, browser, 'x', assistMinutes); done = await auth.dashboardOpen(page, 'x'); }
      break;
    }

    // Field username (visible) — isi dan Enter.
    const user = await findInput(page, 'input[name="username_or_email"], input[autocomplete="username"]');
    const pass = await findInput(page, 'input[name="password"], input[type="password"]');

    const userVal = user ? (await user.evaluate((el) => el.value).catch(() => '')) : '';
    const passVal = pass ? (await pass.evaluate((el) => el.value).catch(() => '')) : '';

    if (user && !userVal) {
      log(`Langkah ${step + 1}: isi username/email`);
      await setValue(user, page, cred.email);
      await page.keyboard.press('Enter');
      await humanize.sleep(2500);
      continue;
    }

    if (pass && !passVal) {
      log(`Langkah ${step + 1}: isi password`);
      await setValue(pass, page, cred.password);
      await page.keyboard.press('Enter');
      await humanize.sleep(3000);
      // Kalau kembali ke field username (error "email tidak ditemukan"), isi ulang.
      continue;
    }

    if (user && userVal && pass && passVal) {
      log(`Langkah ${step + 1}: kedua field terisi, submit`);
      await page.keyboard.press('Enter');
      await humanize.sleep(3000);
      continue;
    }

    log(`Langkah ${step + 1}: tunggu perubahan (${url})`);
    await humanize.sleep(2500);
  }

  if (await auth.dashboardOpen(page, 'x')) {
    log('SUKSES: sesi X aktif.');
  } else {
    log('BELUM LOGIN. Kalau butuh verifikasi manual, jalankan tools/login-window.js x dan selesaikan di jendela.');
    const shot = await page.screenshot({ path: `diagnostics/x-robust-${Date.now()}.png` }).catch(() => null);
    if (shot) log(`Screenshot: ${shot}`);
  }

  await browser.close();
})().catch((err) => { console.error(err.message); process.exit(1); });

async function waitManual(page, browser, key, minutes) {
  log(`Menunggu penyelesaian manual sampai ${minutes} menit...`);
  const deadline = Date.now() + minutes * 60000;
  while (Date.now() < deadline) {
    await humanize.sleep(3000);
    if (await auth.dashboardOpen(page, key)) { log('Sesi aktif setelah manual.'); return; }
  }
}
