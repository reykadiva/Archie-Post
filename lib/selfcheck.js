const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const content = require('./content');
const rotate = require('./rotate');
const stateStore = require('./state');
const imagesLib = require('./images');
const settingsLoader = require('./settings');
const env = require('./env');

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || '' });
  } catch (err) {
    results.push({ name, ok: false, detail: err.message });
  }
}

function fakeState() {
  return { version: 1, usage: {}, history: [], lastPlatform: null, lastAudience: null };
}

check('settings.json terbaca', () => {
  const config = settingsLoader.load();
  const platforms = Object.keys(config.platforms);
  if (!platforms.length) throw new Error('tidak ada platform aktif');
  return platforms.join(', ');
});

check('konten tiap layanan 15 teks', () => {
  const config = settingsLoader.load();
  const summary = [];
  const missing = [];
  const platforms = content.platforms();

  for (const service of config.services.list) {
    for (const platform of platforms) {
      for (const audience of service.audiences) {
        const loaded = content.load(platform, `${service.id}/${audience}`);
        const label = `${service.id}/${platform}/${audience}`;
        if (loaded.missing) {
          missing.push(label);
          continue;
        }
        if (loaded.blocks.length !== 15) {
          throw new Error(`${label} berisi ${loaded.blocks.length} blok, harusnya 15`);
        }
        const ids = loaded.blocks.map((b) => b.id);
        if (new Set(ids).size !== ids.length) throw new Error(`${label} ada id duplikat`);
        const texts = loaded.blocks.map((b) => b.text.toLowerCase());
        if (new Set(texts).size !== texts.length) throw new Error(`${label} ada teks duplikat`);
        const empty = loaded.blocks.filter((b) => b.text.length < 20);
        if (empty.length) throw new Error(`${label} blok terlalu pendek: ${empty.map((b) => b.id).join(',')}`);
        summary.push(label);
      }
    }
  }

  if (missing.length) {
    throw new Error(`set hilang: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` (+${missing.length - 4})` : ''}`);
  }
  if (!summary.length) throw new Error('tidak ada set konten');
  return `${summary.length} set x 15 teks`;
});

check('rotasi enter: 15 teks habis dulu sebelum ulang', () => {
  const loaded = content.load('x', 'buyer');
  const snapshot = fakeState();
  const seen = [];
  for (let i = 0; i < 15; i += 1) {
    const pick = rotate.pickByEnter(loaded.blocks, 'x', 'buyer', snapshot);
    seen.push(pick.item.id);
    if (pick.item.used !== 0) throw new Error(`pick ke-${i + 1} sudah pernah dipakai (${pick.item.used})`);
    stateStore.markUsed(snapshot, 'x', 'buyer', pick.item.id);
  }
  if (new Set(seen).size !== 15) throw new Error(`hanya ${new Set(seen).size} teks unik dari 15`);
  const next = rotate.pickByEnter(loaded.blocks, 'x', 'buyer', snapshot);
  if (next.item.used !== 1) throw new Error(`setelah satu putaran, hitungan harus 1, dapat ${next.item.used}`);
  return `urutan: ${seen.join(' ')}`;
});

check('tier teratas acak, bukan urutan tetap', () => {
  const loaded = content.load('threads', 'reseller');
  const snapshot = fakeState();
  for (const id of [1, 2, 3]) stateStore.markUsed(snapshot, 'threads', 'reseller', id);
  const picks = new Set();
  for (let i = 0; i < 40; i += 1) {
    const pick = rotate.pickByEnter(loaded.blocks, 'threads', 'reseller', snapshot);
    if ([1, 2, 3].includes(pick.item.id)) throw new Error('teks yang sudah dipakai ikut terpilih padahal masih ada yang 0');
    picks.add(pick.item.id);
  }
  if (picks.size < 6) throw new Error(`variasi terlalu kecil: ${picks.size} teks berbeda`);
  return `${picks.size} teks berbeda dari 12 kandidat, semua bebas dari tier bekas`;
});

check('pilih nomor manual', () => {
  const loaded = content.load('facebook', 'buyer');
  const snapshot = fakeState();
  const pick = rotate.pickByNumber(loaded.blocks, 'facebook', 'buyer', snapshot, 7);
  if (!pick) throw new Error('nomor 7 tidak ketemu');
  if (pick.item.id !== 7) throw new Error('id salah');
  const none = rotate.pickByNumber(loaded.blocks, 'facebook', 'buyer', snapshot, 99);
  if (none) throw new Error('nomor 99 seharusnya tidak ada');
  return `lengkap, teks #7 ${pick.item.text.length} karakter`;
});

check('hitungan per platform dan audiens terpisah', () => {
  const snapshot = fakeState();
  stateStore.markUsed(snapshot, 'x', 'buyer', 1);
  const xBuyer = stateStore.countOf(snapshot, 'x', 'buyer', 1);
  const xReseller = stateStore.countOf(snapshot, 'x', 'reseller', 1);
  const fbBuyer = stateStore.countOf(snapshot, 'facebook', 'buyer', 1);
  if (xBuyer !== 1 || xReseller !== 0 || fbBuyer !== 0) {
    throw new Error(`pemisahan gagal: ${xBuyer}/${xReseller}/${fbBuyer}`);
  }
  return 'x/buyer=1, sisanya 0';
});

check('gambar template siap', () => {
  const config = settingsLoader.load();
  const files = imagesLib.resolveSet(config, 'default');
  const result = imagesLib.check(files);
  if (!result.ok) throw new Error(`hilang: ${result.missing.join(', ')}`);
  const heavy = result.sizes.filter((s) => s.kb > 400);
  if (heavy.length) throw new Error(`terlalu berat: ${heavy.map((h) => `${path.basename(h.file)} ${h.kb}KB`).join(', ')}`);
  return result.sizes.map((s) => `${path.basename(s.file)} ${s.kb}KB`).join(', ');
});

check('state.json bisa ditulis dan dibaca ulang', () => {
  const snapshot = stateStore.load();
  const before = JSON.stringify(snapshot);
  stateStore.save(snapshot);
  const after = JSON.stringify(stateStore.load());
  if (before !== after) throw new Error('isi berubah setelah simpan');
  return `usage: ${Object.keys(snapshot.usage).length} entri, riwayat: ${snapshot.history.length}`;
});

check('folder kerja lengkap', () => {
  const required = ['content', 'images', 'data', 'logs', 'diagnostics'];
  const missing = required.filter((dir) => !fs.existsSync(path.join(paths.ROOT, dir)));
  if (missing.length) throw new Error(`hilang: ${missing.join(', ')}`);
  return required.join(', ');
});

check('chrome ditemukan', () => {
  const config = settingsLoader.load();
  if (!fs.existsSync(config.browser.executablePath)) throw new Error(config.browser.executablePath);
  return config.browser.executablePath;
});

check('kredensial .env lengkap', () => {
  const keys = ['X_EMAIL', 'X_PASSWORD', 'FB_EMAIL', 'FB_PASSWORD', 'THREADS_EMAIL', 'THREADS_PASSWORD'];
  const envFile = path.join(paths.ROOT, '.env');
  if (!fs.existsSync(envFile)) throw new Error('.env belum ada, salin dari .env.example');
  const filled = keys.filter((key) => env.get(key));
  const empty = keys.filter((key) => !env.get(key));
  if (empty.length) throw new Error(`kosong: ${empty.join(', ')}`);
  return `${filled.length}/${keys.length} terisi (nilai tidak dicetak)`;
});

check('.env tidak ikut ter-commit', () => {
  const ignore = fs.readFileSync(path.join(paths.ROOT, '.gitignore'), 'utf8');
  if (!/^\.env$/m.test(ignore)) throw new Error('.env tidak ada di .gitignore');
  return 'tertutup oleh .gitignore';
});

check('modul auth siap dan target facebook terdaftar', () => {
  const auth = require('./platforms/auth');
  if (typeof auth.ensureLoggedIn !== 'function') throw new Error('ensureLoggedIn tidak ada');
  for (const key of ['x', 'facebook', 'threads']) {
    if (!auth.credentials(key).ready) throw new Error(`kredensial ${key} tidak terbaca`);
  }
  const config = settingsLoader.load();
  const targets = config.platforms.facebook.targets || [];
  if (targets.length < 2) throw new Error('target facebook kurang dari 2');
  const types = targets.map((t) => t.type).join(',');
  if (!types.includes('profile') || !types.includes('group')) throw new Error(`tipe target: ${types}`);
  return `${targets.length} target (${types})`;
});

check('topic threads terpasang di settings', () => {
  const config = settingsLoader.load();
  const threads = config.platforms.threads || {};
  if (!threads.topic) throw new Error('platforms.threads.topic kosong');
  return `topic="${threads.topic}" wajib=${threads.topicRequired !== false}`;
});

check('preview caption + gambar terbentuk', () => {
  const preview = require('./preview');
  const config = settingsLoader.load();
  const loaded = content.load('threads', 'reseller');
  const job = {
    platform: 'threads',
    audience: 'reseller',
    textId: 1,
    caption: loaded.blocks[0].text,
    images: imagesLib.resolveSet(config, 'threads'),
    target: null,
  };
  const html = preview.buildHtml(job, config);
  const expected = imagesLib.resolveSet(config, 'threads').length;
  const imgs = (html.match(/<img /g) || []).length;
  if (imgs !== expected) throw new Error(`jumlah gambar di preview ${imgs}, harusnya ${expected}`);
  if (!html.includes('file:///')) throw new Error('URL gambar tidak dibuat');
  if (!html.includes('zona uang')) throw new Error('chip topic tidak ikut di preview');
  if (!html.includes('class="caption"')) throw new Error('blok caption tidak ada');
  return `${Math.round(html.length / 1024)} KB html, ${imgs} gambar, topic ikut`;
});

check('hero CLI tergambar dan aman untuk terminal', () => {
  const art = require('./brand-art');
  if (!Array.isArray(art.HERO) || art.HERO.length < 5) throw new Error('HERO kosong');
  if (art.WIDTH < 40 || art.WIDTH > 100) throw new Error(`lebar ${art.WIDTH} di luar batas aman`);
  const widths = art.HERO.map((line) => line.replace(/\x1b\[[0-9;]*m/g, '').length);
  if (Math.max(...widths) > art.WIDTH + 2) throw new Error('ada baris lebih lebar dari WIDTH');
  const all = art.HERO.join('');
  if (!all.includes('38;2;244;237;224')) throw new Error('warna cream tidak ada');
  if (!all.includes('██') && !all.includes('▀')) throw new Error('blok huruf tidak tergambar');
  return `${art.WIDTH} kolom x ${art.HERO.length} baris`;
});

check('boot membaca konten, gambar, dan kredensial', () => {
  const boot = require('./boot');
  const config = settingsLoader.load();
  const konten = boot.checkContent();
  const gambar = boot.checkImages(config);
  const kredensial = boot.checkCredentials();
  for (const [name, row] of Object.entries({ konten, gambar, kredensial })) {
    if (row.status === 'fail') throw new Error(`${name}: ${row.text}`);
  }
  return `${konten.text} | ${gambar.text} | ${kredensial.text}`;
});

check('alur pilih-banyak menyiapkan 4 job dengan teks + gambar template terpilih', () => {
  const path = require('path');
  const batch = require('./batch');
  const services = require('./services');
  const config = settingsLoader.load();
  const snapshot = stateStore.load();
  const service = services.byId(config, 'aplikasi-premium');
  const jobs = batch.buildJobs(config, snapshot, ['x', 'threads', 'facebook'], ['0', '1'], service, 'reseller');
  if (jobs.length !== 4) throw new Error(`job terbentuk ${jobs.length}, harusnya 4`);
  const fbIds = jobs.filter((job) => job.platform === 'facebook').map((job) => job.textId);
  if (new Set(fbIds).size !== fbIds.length) throw new Error('dua target Facebook memakai teks yang sama');
  const platforms = new Set(jobs.map((job) => job.platform));
  if (!platforms.has('x') || !platforms.has('threads') || !platforms.has('facebook')) {
    throw new Error(`platform kurang: ${[...platforms].join(',')}`);
  }
  const expected = services.imageFiles(service);
  for (const job of jobs) {
    if (job.service !== service.id) throw new Error(`job ${job.platform} bukan template ${service.id}`);
    if (job.spec !== 'aplikasi-premium/reseller') throw new Error(`spec salah: ${job.spec}`);
    if (!job.images || job.images.length !== expected.length || job.images[0] !== expected[0]) {
      throw new Error(`gambar job ${job.platform} bukan dari folder ${service.imageDir}`);
    }
  }
  const all = services.list(config).map((svc) => {
    const one = batch.buildJobs(config, snapshot, ['x'], [], svc, svc.audiences[0])[0];
    if (!one) throw new Error(`template ${svc.id} tidak menghasilkan job`);
    const img = services.imageFiles(svc)[0];
    if (one.service !== svc.id || one.images[0] !== img) throw new Error(`template ${svc.id} salah gambar`);
    return `${svc.id}:${path.basename(one.images[0])}`;
  });
  return `${jobs.map((job) => `${job.platform}#${job.textId}`).join(' ')} | ${all.join(', ')}`;
});

check('waktu riwayat memakai WIB', () => {
  const localTime = require('./time');
  const converted = localTime.stamp('2026-12-06T20:48:42.000Z');
  if (converted !== '2026-12-07 03:48:42') throw new Error(`konversi salah: ${converted}`);
  const today = localTime.day();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`format hari salah: ${today}`);
  return `20:48 UTC -> ${converted} WIB, hari ini ${today}`;
});

const failed = results.filter((r) => !r.ok);
for (const row of results) {
  console.log(`${row.ok ? '[ok]  ' : '[FAIL]'} ${row.name}${row.detail ? ` - ${row.detail}` : ''}`);
}
console.log('');
console.log(`${results.length - failed.length}/${results.length} lolos`);
if (failed.length) process.exitCode = 1;
