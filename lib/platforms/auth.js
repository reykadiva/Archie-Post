const common = require('./common');
const humanize = require('../humanize');
const env = require('../env');

const HOME = {
  x: 'https://x.com/home',
  facebook: 'https://www.facebook.com/',
  threads: 'https://www.threads.com/',
};

const MARKERS = {
  x: ['[data-testid="SideNav_AccountSwitcher_Button"]', '[data-testid="SideNav_NewTweet_Button"]'],
  facebook: ['div[data-pagelet="LeftRail"]', 'div[aria-label="Your profile"]'],
  threads: ['a[href="/settings"]', 'div[contenteditable="true"]'],
};

// Tanda teks dipakai sebagai cadangan ketika selector berubah. Halaman login tidak memuat frasa ini.
const TEXT_MARKERS = {
  x: ['for you', 'following', 'untuk anda', 'mengikuti', 'skip to home timeline'],
  facebook: ['apa yang anda pikirkan', "what's on your mind", 'buat postingan', 'menu facebook'],
  threads: ['utas baru', 'new thread', "what's new", 'apa yang baru', 'untuk anda'],
};

const LOGGED_OUT_TITLES = ['masuk atau daftar', 'log in', 'log into facebook', 'sign in'];

const CRED = {
  x: { email: 'X_EMAIL', password: 'X_PASSWORD', label: 'X' },
  facebook: { email: 'FB_EMAIL', password: 'FB_PASSWORD', label: 'Facebook' },
  threads: { email: 'THREADS_EMAIL', password: 'THREADS_PASSWORD', label: 'Threads' },
};

const NEXT = ['Lanjutkan', 'Next', 'Berikutnya', 'Lanjut'];
const SUBMIT = ['Log in', 'Masuk', 'Sign in', 'Masuk ke X'];
const USE_PASSWORD = ['Use password', 'Gunakan kata sandi', 'Pakai kata sandi', 'Masuk dengan kata sandi'];

function credentials(key) {
  const map = CRED[key];
  if (!map) return { ready: false, email: '', password: '' };
  const email = env.get(map.email);
  const password = env.get(map.password);
  return { ready: Boolean(email && password), email, password };
}

function loginWall(url) {
  return /\/login|\/i\/flow\/login|\/i\/jf\/onboarding|\/signup|checkpoint|\/i\/flow\/signup/.test(url || '');
}

async function dashboardOpen(page, key) {
  const url = page.url();
  if (!url || url === 'about:blank') return false;
  if (loginWall(url)) return false;

  // X menyajikan /home ke sesi yang sudah masuk. Tanpa sesi, URL /home bisa bertahan sebentar
  // sebelum redirect (SPA) — jadi URL saja tidak cukup, harus ada marker halaman yang sudah login.
  if (key === 'x' && /^https?:\/\/x\.com\/home(\/|$|\?)/.test(url)) {
    for (const selector of MARKERS.x) {
      if (await page.$(selector)) return true;
    }
    const bodyText = ((await common.pageText(page).catch(() => '')) || '').toLowerCase();
    if ((TEXT_MARKERS.x || []).some((needle) => bodyText.includes(needle))) return true;
    return false;
  }

  const title = ((await page.title().catch(() => '')) || '').toLowerCase();
  if (LOGGED_OUT_TITLES.some((needle) => title.includes(needle))) return false;

  for (const selector of MARKERS[key] || []) {
    if (await page.$(selector)) return true;
  }

  const bodyText = ((await common.pageText(page).catch(() => '')) || '').toLowerCase();
  return (TEXT_MARKERS[key] || []).some((needle) => bodyText.includes(needle));
}

async function waitDashboard(page, key, timeoutMs) {
  return common.waitFor(async () => ((await dashboardOpen(page, key)) ? { ok: true } : null), timeoutMs);
}

async function shot(ctx, stage) {
  if (typeof ctx.shot === 'function') await ctx.shot(stage).catch(() => null);
}

async function typeInto(page, handle, value) {
  await handle.click();
  await humanize.sleep(120);
  await handle.evaluate((el) => {
    if (el.select) el.select();
    else if (el.isContentEditable) document.execCommand('selectAll', false, null);
  }).catch(() => null);
  await page.keyboard.type(value, { delay: 22 });
  await humanize.sleep(150);
}

async function visibleDialogText(page) {
  return page
    .evaluate(() => {
      const dialogs = [...document.querySelectorAll('div[role="dialog"], [role="alertdialog"]')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
      });
      return dialogs.map((node) => node.innerText || '').join('\n');
    })
    .catch(() => '');
}

async function hasVisible(page, selector) {
  const handle = await page.$(selector);
  if (!handle) return false;
  const box = await handle.boundingBox().catch(() => null);
  return Boolean(box && box.width > 2 && box.height > 2);
}

async function waitAnyVisible(page, selectors, timeoutMs) {
  return common.waitFor(async () => {
    for (const selector of selectors) {
      if (await hasVisible(page, selector)) return selector;
    }
    return null;
  }, timeoutMs);
}

function isCaptcha(text) {
  return /arkose|captcha|i'm not a robot|verifikasi gambar|puzzle/i.test(text);
}

// reCAPTCHA v2 punya kotak centang di iframe. Klik kotaknya, bukan menyelesaikan puzzle.
async function clickRecaptchaCheckbox(page) {
  const frames = page.frames().filter((frame) => /recaptcha|hcaptcha/i.test(frame.url()));
  for (const frame of frames) {
    const box = await frame.$('#recaptcha-anchor, .recaptcha-checkbox-border, [role="checkbox"]').catch(() => null);
    if (!box) continue;
    const bounds = await box.boundingBox().catch(() => null);
    if (bounds) await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    else await box.click().catch(() => null);
    await humanize.sleep(3500);
    return true;
  }
  return false;
}

async function recaptchaSolved(page) {
  const frames = page.frames().filter((frame) => /recaptcha/i.test(frame.url()));
  for (const frame of frames) {
    const solved = await frame
      .$eval('#recaptcha-anchor', (el) => el.getAttribute('aria-checked') === 'true')
      .catch(() => false);
    if (solved) return true;
  }
  return false;
}

async function visibleFields(page) {
  return page
    .evaluate(() => {
      const reallyVisible = (el) => {
        const box = el.getBoundingClientRect();
        if (box.width < 30 || box.height < 10) return false;
        if (box.top < -4 || box.top > window.innerHeight) return false;
        if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const topmost = document.elementFromPoint(cx, cy);
        return Boolean(topmost && (topmost === el || el.contains(topmost) || topmost.contains(el)));
      };

      return [...document.querySelectorAll('input')]
        .map((el) => {
          const box = el.getBoundingClientRect();
          return {
            type: el.type || '',
            name: el.name || '',
            placeholder: el.placeholder || '',
            aria: el.getAttribute('aria-label') || '',
            visible: reallyVisible(el),
            position: Math.round(box.y),
            width: Math.round(box.width),
          };
        })
        .filter((field) => field.visible);
    })
    .catch(() => []);
}

// Mengisi field berdasarkan jenis/label, bukan nama atribut, karena X memakai nama field yang berubah.
async function fillField(page, matcher, value) {
  const focused = await page.evaluate((m) => {
    const reallyVisible = (el) => {
      const box = el.getBoundingClientRect();
      if (box.width < 30 || box.height < 10) return false;
      if (box.top < -4 || box.top > window.innerHeight) return false;
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
      const topmost = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return Boolean(topmost && (topmost === el || el.contains(topmost) || topmost.contains(el)));
    };

    const candidates = [...document.querySelectorAll('input')].filter(reallyVisible);
    const el = candidates.find((input) => {
      if (m.type && input.type !== m.type) return false;
      const haystack = `${input.placeholder} ${input.getAttribute('aria-label') || ''} ${input.name}`.toLowerCase();
      return !m.pattern || new RegExp(m.pattern, 'i').test(haystack);
    });
    if (!el) return false;
    // Jangan klik: field password X adalah container yang overlap dengan field username,
    // klik malah memfokuskan field username sehingga password mendarat di field yang salah.
    el.focus();
    if (el.setSelectionRange && el.value) el.setSelectionRange(0, el.value.length);
    return true;
  }, matcher);

  if (!focused) return false;

  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.type(value, { delay: 20 });
  await humanize.sleep(120);
  return true;
}

async function visibleFielding(page) {
  const fields = await visibleFields(page);
  return {
    fields,
    password: fields.find((field) => field.type === 'password') || null,
    user:
      fields.find(
        (field) =>
          field.type !== 'password' &&
          /email|pengguna|username|phone|telepon|pengguna/i.test(`${field.placeholder} ${field.aria} ${field.name}`)
      ) || null,
  };
}

// Menunggu layar benar-benar berubah, bukan menebak dengan sleep panjang.
async function waitScreen(page, key, timeoutMs, intervalMs = 300) {
  return common.waitFor(
    async () => {
      if (await dashboardOpen(page, key)) return 'dashboard';
      if (await hasVisible(page, 'input[type="password"]')) return 'password';
      if (await page.$('input[name="challenge_response"]')) return 'challenge';
      if (await page.$('iframe[src*="recaptcha"], iframe[src*="arkose"]')) return 'captcha';
      return null;
    },
    timeoutMs,
    intervalMs
  );
}


async function loginX(page, ctx) {
  const cred = credentials('x');
  if (!cred.ready) return false;

  ctx.log('X: buka halaman login');
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(1800);
  await shot(ctx, 'x-login-open');

  let lastAction = '';

  for (let step = 0; step < 8; step += 1) {
    if (!loginWall(page.url()) && (await dashboardOpen(page, 'x'))) return true;

    const dialog = await visibleDialogText(page);
    if (isCaptcha(dialog) || (await page.$('iframe[src*="arkose"]'))) {
      ctx.log('X: captcha muncul, perlu diselesaikan manual');
      await shot(ctx, 'x-captcha');
      return false;
    }

    // Layar "Konfirmasi akun Anda" meminta nomor telepon. Di akun ini tombol Gunakan kata sandi
    // tidak bereaksi, jadi langkah ini diserahkan ke Jack sekali saja, lalu sesi tersimpan.
    const phoneChallenge = await page.$('input[name="challenge_response"]');
    if (phoneChallenge) {
      ctx.log('X: minta verifikasi nomor telepon (knowledge_check)');
      await shot(ctx, 'x-phone-challenge');
      return false;
    }

    const { password, user } = await visibleFielding(page);

    // X versi 2026 menampilkan email dan password sekaligus di satu layar.
    if (user && password) {
      ctx.log(`X: form gabungan, isi email + password (langkah ${step + 1})`);
      await fillField(page, { pattern: 'email|pengguna|username|phone|telepon' }, cred.email);
      await fillField(page, { type: 'password' }, cred.password);
      await shot(ctx, 'x-both-filled');
      const submitted = await common.clickExactText(page, [...NEXT, ...SUBMIT], 'body', 6000);
      if (!submitted) await page.keyboard.press('Enter');
      lastAction = 'both';
      await waitScreen(page, 'x', 12000);
      continue;
    }

    if (password) {
      ctx.log(`X: isi password (langkah ${step + 1})`);
      await fillField(page, { type: 'password' }, cred.password);
      await shot(ctx, 'x-password-filled');
      const submitted = await common.clickExactText(page, SUBMIT, 'body', 6000);
      if (!submitted) await page.keyboard.press('Enter');
      lastAction = 'password';
      await waitScreen(page, 'x', 20000);
      continue;
    }

    if (user) {
      ctx.log(`X: isi email (langkah ${step + 1})`);
      await fillField(
        page,
        { pattern: 'email|pengguna|username|phone|telepon' },
        cred.email
      );
      await shot(ctx, 'x-email-filled');
      const advanced = await common.clickExactText(page, NEXT, 'body', 5000);
      if (!advanced) await page.keyboard.press('Enter');
      lastAction = 'email';
      await waitScreen(page, 'x', 12000, 250);
      continue;
    }

    const usePassword = await common.clickExactText(page, USE_PASSWORD, 'body', 3000);
    if (usePassword) {
      ctx.log('X: layar OTP, pindah ke mode password');
      await shot(ctx, 'x-otp-use-password');
      lastAction = 'use-password';
      await humanize.sleep(1500);
      continue;
    }

    ctx.log(`X: layar tidak dikenal (${page.url()}) aksi terakhir ${lastAction || '-'}`);
    await shot(ctx, 'x-unknown');
    await humanize.sleep(1500);
  }

  if (await dashboardOpen(page, 'x')) return true;
  ctx.log('X: login belum selesai');
  await shot(ctx, 'x-login-stuck');
  return false;
}

async function loginFacebook(page, ctx) {
  const cred = credentials('facebook');
  if (!cred.ready) return false;

  ctx.log('Facebook: buka halaman login');
  await page.goto('https://www.facebook.com/login', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(1800);
  await shot(ctx, 'fb-login-open');

  const emailField = await waitAnyVisible(page, ['input[name="email"]', '#email'], 20000);
  const passField = await waitAnyVisible(page, ['input[name="pass"]', '#pass'], 20000);
  if (!emailField || !passField) {
    ctx.log('Facebook: form login tidak ditemukan');
    await shot(ctx, 'fb-form-missing');
    return false;
  }

  await typeInto(page, await page.$(emailField), cred.email);
  await typeInto(page, await page.$(passField), cred.password);
  await shot(ctx, 'fb-filled');

  const clicked = await common.clickExactText(page, SUBMIT, 'body', 6000);
  if (!clicked) await page.keyboard.press('Enter');
  await humanize.sleep(5000);
  await shot(ctx, 'fb-after-submit');

  // Sheet "simpan info login" / "Save your login info" bukan tantangan, cukup ditutup.
  for (const label of ['Not now', 'Nanti', 'Not Now', 'Sekarang tidak']) {
    const closed = await common.clickExactText(page, [label], 'div[role="dialog"]', 1500);
    if (closed) {
      ctx.log(`Facebook: tutup sheet "${label}"`);
      await humanize.sleep(800);
      break;
    }
  }

  if (loginWall(page.url())) {
    const text = (await visibleDialogText(page)) || (await common.pageText(page)).slice(0, 1200);
    ctx.log(`Facebook: masih di halaman login/checkpoint (${page.url()})`);
    if (isCaptcha(text)) ctx.log('Facebook: captcha terdeteksi');
    await shot(ctx, 'fb-login-stuck');
    return false;
  }

  return dashboardOpen(page, 'facebook');
}

async function loginThreads(page, ctx) {
  const cred = credentials('threads');
  if (!cred.ready) return false;

  ctx.log('Threads: buka halaman login');
  await page.goto('https://www.threads.com/login', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(2200);
  await shot(ctx, 'threads-login-open');

  const userSelector = await waitAnyVisible(
    page,
    ['input[autocomplete="username"]', 'input[placeholder*="Username"]', 'input[placeholder*="username"]'],
    20000
  );
  const passSelector = await waitAnyVisible(page, ['input[autocomplete="current-password"]', 'input[type="password"]'], 20000);
  if (!userSelector || !passSelector) {
    ctx.log('Threads: form login tidak ditemukan');
    await shot(ctx, 'threads-form-missing');
    return false;
  }

  await typeInto(page, await page.$(userSelector), cred.email);
  await typeInto(page, await page.$(passSelector), cred.password);
  await shot(ctx, 'threads-filled');

  const clicked = await common.clickExactText(page, SUBMIT, 'body', 6000);
  if (!clicked) await page.keyboard.press('Enter');
  await humanize.sleep(5000);
  await shot(ctx, 'threads-after-submit');

  // reCAPTCHA muncul di sini; coba klik kotaknya sekali, biasanya langsung lolos di profil nyata.
  if (await clickRecaptchaCheckbox(page)) {
    ctx.log('Threads: klik kotak reCAPTCHA');
    await humanize.sleep(6000);
    await shot(ctx, 'threads-captcha');
    if (await recaptchaSolved(page)) ctx.log('Threads: reCAPTCHA lolos');
  }

  const text = (await visibleDialogText(page)) || '';
  if (isCaptcha(text)) {
    ctx.log('Threads: captcha terdeteksi');
    return false;
  }

  if (page.url().includes('/login')) {
    if (await waitDashboard(page, 'threads', 15000)) return true;
    ctx.log(`Threads: masih di halaman login (${page.url()})`);
    await shot(ctx, 'threads-login-stuck');
    return false;
  }

  return dashboardOpen(page, 'threads');
}

const LOGIN = { x: loginX, facebook: loginFacebook, threads: loginThreads };

async function ensureLoggedIn(page, key, ctx) {
  ctx.log(`Cek sesi ${key}`);
  await page.goto(HOME[key], { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
  await humanize.sleep(1500);

  if (await waitDashboard(page, key, 6000)) {
    ctx.log(`Sesi ${key} aktif`);
    return { ok: true, via: 'session' };
  }

  const cred = credentials(key);
  if (!cred.ready) {
    await ctx.waitHuman(`Sesi ${key} habis dan kredensial belum diisi di .env. Login manual lalu tekan Enter.`);
    if (await waitDashboard(page, key, 12000)) return { ok: true, via: 'manual' };
    const err = new Error(`Sesi ${key} belum aktif dan tidak ada kredensial di .env.`);
    err.code = 'AUTH';
    throw err;
  }

  ctx.log(`Sesi ${key} habis, login otomatis`);
  const ok = await LOGIN[key](page, ctx);
  if (ok) {
    ctx.log(`Login ${key} berhasil`);
    return { ok: true, via: 'login' };
  }

  // Jangan pindah halaman dulu: tantangan (captcha/telepon) harus tetap terlihat saat diserahkan manual.
  if (await dashboardOpen(page, key)) {
    ctx.log(`Login ${key} berhasil setelah verifikasi ulang`);
    return { ok: true, via: 'login' };
  }

  await ctx.waitHuman(`Login ${key} butuh langkah manual (OTP/captcha/checkpoint). Selesaikan di jendela Chrome lalu tekan Enter.`);
  if (await waitDashboard(page, key, 15000)) {
    ctx.log(`Sesi ${key} aktif setelah bantuan manual`);
    return { ok: true, via: 'manual' };
  }

  await page.goto(HOME[key], { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
  if (await waitDashboard(page, key, 10000)) return { ok: true, via: 'manual' };

  const err = new Error(`Sesi ${key} tetap belum aktif setelah login otomatis dan manual.`);
  err.code = 'AUTH';
  throw err;
}

module.exports = { ensureLoggedIn, credentials, HOME, dashboardOpen };
