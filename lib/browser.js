const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const paths = require('./paths');

const PREFS = {
  credentials_enable_service: false,
  profile: {
    password_manager_enabled: false,
    password_manager_leak_detection: false,
    default_content_setting_values: {
      notifications: 2,
      geolocation: 2,
      media_stream_mic: 2,
      media_stream_camera: 2,
    },
  },
  autofill: {
    profile_enabled: false,
    credit_card_enabled: false,
  },
};

// Chrome menyimpan izin notifikasi dan tawaran simpan-password di Preferences profil.
// Ditulis sebelum launch supaya prompt itu tidak pernah muncul dan tidak salah dibaca sebagai OTP.
function prepareProfilePrefs() {
  paths.ensure(paths.chromeProfile);
  const dir = path.join(paths.chromeProfile, 'Default');
  paths.ensure(dir);
  const file = path.join(dir, 'Preferences');

  let current = {};
  if (fs.existsSync(file)) {
    try {
      current = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      current = {};
    }
  }

  const merged = {
    ...current,
    ...PREFS,
    profile: { ...(current.profile || {}), ...PREFS.profile },
    autofill: { ...(current.autofill || {}), ...PREFS.autofill },
  };

  try {
    fs.writeFileSync(file, JSON.stringify(merged), 'utf8');
  } catch {
    // Profil sedang dipakai Chrome lain; prompt tetap ditekan oleh flag di bawah.
  }
}

const DENY_ORIGINS = ['https://x.com', 'https://www.facebook.com', 'https://www.threads.com', 'https://www.threads.net'];

// Headless Chrome mengirim UA "HeadlessChrome", dan X langsung membalas 403. UA ini membuat headless
// dibaca sebagai Chrome biasa sehingga pengecekan sesi di layar pembuka memakai data sungguhan.
const HEADLESS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

async function preparePage(page, headless, config) {
  if (!headless) return;
  await page.setUserAgent(HEADLESS_UA).catch(() => null);
  await page.setExtraHTTPHeaders({ 'accept-language': 'id-ID,id;q=0.9,en;q=0.8' }).catch(() => null);
  // Ukuran harus sama dengan mode berjendela, kalau tidak tata letak Threads meluber dan tombolnya bergeser.
  const width = (config && config.browser && config.browser.windowWidth) || 1440;
  const height = (config && config.browser && config.browser.windowHeight) || 900;
  await page.setViewport({ width, height }).catch(() => null);
}

async function launch(config, options = {}) {
  const { executablePath, windowWidth, windowHeight } = config.browser;
  const headless = options.headless === true;
  if (!fs.existsSync(executablePath)) {
    throw new Error(`Chrome tidak ditemukan di ${executablePath}. Betulkan browser.executablePath di settings.json`);
  }
  paths.ensure(paths.chromeProfile);
  if (!headless) prepareProfilePrefs();

  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath,
      userDataDir: paths.chromeProfile,
      headless: headless ? 'new' : false,
      defaultViewport: headless ? { width: 1280, height: 900 } : null,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [
        `--window-size=${windowWidth},${windowHeight}`,
        '--start-maximized',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
        '--disable-notifications',
        '--disable-infobars',
        '--disable-save-password-bubble',
        '--disable-features=PasswordLeakDetection,AutofillServerCommunication,PasswordManagerOnboarding',
        '--lang=id-ID',
      ],
    });
  } catch (err) {
    if (/ProcessSingleton|SingletonLock|profile/i.test(err.message)) {
      const busy = new Error('Profil Chrome Archie sedang dipakai proses lain. Tutup jendelanya atau hentikan proses node lain, lalu coba lagi.');
      busy.code = 'PROFILE_BUSY';
      throw busy;
    }
    throw err;
  }

  const context = browser.defaultBrowserContext();
  for (const origin of DENY_ORIGINS) {
    await context.overridePermissions(origin, []).catch(() => null);
  }

  const pages = await browser.pages();
  const page = pages.find((p) => p.url() !== 'about:blank') || pages[0] || (await browser.newPage());
  await preparePage(page, headless, config);
  await page.bringToFront();
  return { browser, page };
}

// Menempel ke Chrome yang sudah jalan (diluncurkan tools/login-window.js) lewat port debug.
// Cara ini tidak menambahkan flag otomasi apa pun, jadi tampilan dan sidik jarinya sama seperti Chrome biasa.
async function connect(port = 9222) {
  const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null });
  const pages = await browser.pages();
  const page = pages.find((p) => p.url() && p.url() !== 'about:blank') || pages[0];
  return { browser, page, attached: true };
}

module.exports = { launch, connect, prepareProfilePrefs, HEADLESS_UA };
