const common = require('./common');
const humanize = require('../humanize');

const COMPOSER_TRIGGERS = [
  'Apa yang Anda pikirkan',
  "What's on your mind",
  'Tulis sesuatu',
  'Buat postingan',
  'Write something',
];

function isLoginWall(url) {
  return /\/login|checkpoint/.test(url || '');
}

function isCommentBox(label) {
  return /tulis komentar|write a comment|balas|reply/i.test(label || '');
}

// Dialog komposer dicari berdasarkan judulnya, bukan "dialog pertama di halaman".
// Halaman Facebook bisa punya dialog lain (Notifikasi) dengan ukuran 0 yang muncul lebih dulu.
async function findComposerDialog(page) {
  return common.waitFor(async () => {
    const dialogs = await page.$$('div[role="dialog"]');
    for (const handle of dialogs) {
      const box = await handle.boundingBox().catch(() => null);
      if (!box || box.width < 300 || box.height < 200) continue;
      const label = await handle
        .evaluate((el) => `${el.getAttribute('aria-label') || ''} ${(el.innerText || '').slice(0, 80)}`)
        .catch(() => '');
      if (/buat postingan|create post/i.test(label)) return handle;
    }
    return null;
  }, 20000);
}

async function findEditor(page, dialog) {
  return common.waitFor(async () => {
    const scoped = dialog ? await dialog.$$('[contenteditable="true"], div[role="textbox"]') : [];
    for (const handle of scoped) {
      const box = await handle.boundingBox().catch(() => null);
      if (!box || box.width < 150 || box.height < 10) continue;
      const label = await handle.evaluate((el) => el.getAttribute('aria-label') || '').catch(() => '');
      if (isCommentBox(label)) continue;
      return handle;
    }

    // Sebagian render menaruh editor di luar dialog; cari yang terlihat dan bukan kolom komentar.
    const global = await page.$$('[contenteditable="true"], div[role="textbox"]');
    for (const handle of global) {
      const box = await handle.boundingBox().catch(() => null);
      if (!box || box.width < 150 || box.height < 10) continue;
      const label = await handle.evaluate((el) => el.getAttribute('aria-label') || '').catch(() => '');
      if (isCommentBox(label)) continue;
      return handle;
    }
    return null;
  }, 15000);
}

async function prepare(page, job, config, ctx) {
  const target = job.target;
  ctx.log(`Buka Facebook (${target.name})`);
  await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(2000 + Math.random() * 1200);

  if (isLoginWall(page.url())) {
    const err = new Error(`Facebook melempar ke login/checkpoint untuk "${target.name}".`);
    err.code = 'AUTH';
    throw err;
  }

  ctx.log('Cari kotak posting');
  const clicked = await common.clickText(page, COMPOSER_TRIGGERS, 'body', 20000);
  if (!clicked) {
    const err = new Error(`Tombol posting Facebook tidak ketemu di "${target.name}".`);
    err.code = 'SELECTOR';
    throw err;
  }

  let dialog = await findComposerDialog(page);
  if (!dialog) {
    ctx.log('Dialog belum muncul, klik ulang kotak posting');
    await common.clickText(page, COMPOSER_TRIGGERS, 'body', 8000);
    await humanize.sleep(2500);
    dialog = await findComposerDialog(page);
  }
  if (!dialog) {
    const err = new Error('Dialog composer Facebook tidak muncul, posting dibatalkan.');
    err.code = 'SELECTOR';
    throw err;
  }
  await humanize.sleep(600);

  let editor = await findEditor(page, dialog);

  // Kadang dialog terbuka tapi editornya belum terpasang; klik ulang pemicunya sekali.
  if (!editor) {
    ctx.log('Editor belum ada, klik ulang kotak posting');
    await common.clickText(page, COMPOSER_TRIGGERS, 'body', 8000);
    await humanize.sleep(2500);
    dialog = (await findComposerDialog(page)) || dialog;
    editor = await findEditor(page, dialog);
  }

  if (!editor) {
    const err = new Error('Kolom tulis Facebook tidak ketemu, tombolnya sudah diklik dua kali.');
    err.code = 'SELECTOR';
    throw err;
  }

  ctx.log('Ketik caption');
  await editor.click();
  await humanize.sleep(400);
  await humanize.typeText(page, job.caption, config.posting);
  await humanize.sleep(600);

  const hasImages = Array.isArray(job.images) && job.images.length > 0;

  if (hasImages) {
    ctx.log('Upload gambar');
  } else {
    ctx.log('Tanpa gambar, langsung kirim teks');
  }

  // Jalur utama: klik tombol Foto/video lalu kirim file lewat dialog pemilih file,
  // sama seperti orang memilih file sendiri. Jalur input langsung hanya cadangan.
  let uploaded = false;
  try {
    const photoButton = hasImages
      ? await page.$(
          'div[role="dialog"] [aria-label="Foto/video"], div[role="dialog"] [aria-label="Photo/video"], div[role="dialog"] [aria-label="Foto/Video"]'
        )
      : null;
    if (photoButton) {
      const [chooser] = await Promise.all([
        page.waitForFileChooser({ timeout: 8000 }),
        photoButton.click(),
      ]);
      await chooser.accept(job.images);
      uploaded = true;
      ctx.log('Gambar dipilih lewat tombol Foto/video');
    }
  } catch {
    uploaded = false;
  }

  if (hasImages && !uploaded) {
    // Input file bisa berada di luar dialog pada sebagian render, jadi ada cadangan tanpa scope.
    uploaded = await common.uploadFiles(page, 'div[role="dialog"] input[type="file"][accept*="image"]', job.images);
  }
  if (hasImages && !uploaded) {
    uploaded = await common.uploadFiles(page, 'input[type="file"][accept*="image"]', job.images);
  }
  if (hasImages && !uploaded) {
    const err = new Error('Input file Facebook tidak ketemu, gambar gagal diupload.');
    err.code = 'SELECTOR';
    throw err;
  }
  if (!hasImages) {
    await humanize.sleep(800);
    return true;
  }

  ctx.log('Nunggu Facebook selesai upload');
  const ready = await common.waitFor(
    async () => {
      const text = await common.pageText(page).catch(() => '');
      if (/uploading|mengunggah|memproses/i.test(text)) return null;
      return common.firstPresent(
        page,
        ['div[role="dialog"] img[src^="blob:"]', 'div[role="dialog"] img[src^="https://scontent"]'],
        400
      );
    },
    config.posting.submitWaitMs
  );
  if (!ready) ctx.log('Peringatan: preview gambar belum kelihatan, lanjut saja');
  await humanize.sleep(1200);
  return true;
}

async function finalize(page, job, config, ctx) {
  let clicked = await common.clickExactText(page, ['Kirim', 'Posting', 'Post', 'Kirimkan'], 'div[role="dialog"]', 15000);

  if (!clicked) {
    // Kesimpulan dari audit headless: tombol Kirim kadang dirender di footer yang letaknya di luar
    // div[role="dialog"], jadi dicari di seluruh halaman dan diambil yang paling bawah (footer dialog).
    const pos = await page.evaluate(() => {
      const list = [];
      for (const node of document.querySelectorAll('[role="button"], button')) {
        const aria = (node.getAttribute('aria-label') || '').trim().toLowerCase();
        const text = (node.innerText || '').trim().toLowerCase();
        if (!['kirim', 'posting', 'kirimkan'].includes(aria) && !['kirim', 'posting', 'kirimkan'].includes(text)) continue;
        const box = node.getBoundingClientRect();
        if (box.width < 80 || box.height < 24) continue;
        if (box.top < 0 || box.bottom > window.innerHeight) continue;
        list.push({ x: box.x + box.width / 2, y: box.y + box.height / 2, top: box.top });
      }
      if (!list.length) return null;
      list.sort((a, b) => b.top - a.top);
      return list[0];
    });

    if (pos) {
      await humanize.moveAndClick(page, pos.x, pos.y);
      clicked = { label: 'kirim-footer' };
    }
  }

  if (!clicked) {
    const err = new Error('Tombol Kirim Facebook tidak ketemu di dialog.');
    err.code = 'SELECTOR';
    throw err;
  }
  ctx.log('Tombol posting diklik, nunggu konfirmasi');

  const result = await common.waitFor(
    async () => {
      const stillComposing = await page.$('div[role="dialog"] div[contenteditable="true"]');
      if (!stillComposing) {
        // Grup dengan moderasi menampilkan banner ini; kiriman sudah diterima, hanya menunggu admin.
        const body = await common.pageText(page).catch(() => '');
        if (/menunggu persetujuan admin|pending approval|menunggu persetujuan/i.test(body)) {
          return { ok: true, detail: 'terkirim, menunggu persetujuan admin grup' };
        }
        return { ok: true, detail: 'composer tertutup' };
      }
      const text = await common.pageText(page, 'div[role="dialog"]').catch(() => '');
      const uploadError = /tidak bisa diunggah|tidak dapat mengunggah|tidak ada koleksi foto|gagal mengunggah|error uploading|upload failed|couldn't upload/i;
      if (uploadError.test(text)) {
        return { ok: false, detail: 'facebook menolak unggahan gambar' };
      }
      if (/coba lagi|something went wrong|tidak dapat memposting/i.test(text)) {
        return { ok: false, detail: 'pesan error di dialog' };
      }
      const fallback = await common.pageText(page).catch(() => '');
      if (uploadError.test(fallback)) {
        return { ok: false, detail: 'facebook menolak unggahan gambar' };
      }
      return null;
    },
    config.posting.facebookVerifyTimeoutMs || Math.max(config.posting.verifyTimeoutMs, 30000)
  );

  const failure = result || { ok: false, detail: 'tidak ada konfirmasi dalam batas waktu' };

  if (!failure.ok && /unggah|upload/i.test(failure.detail)) {
    const err = new Error(failure.detail);
    err.code = 'UPLOAD';
    throw err;
  }

  if (!failure.ok) {
    // Facebook kadang membalas error internal di dalam dialog: "Gagal menampilkan kueri".
    // Itu bukan salah selector, jadi ditandai terpisah supaya daemon bisa mengistirahatkan platform.
    const tail = await common.pageText(page).catch(() => '');
    if (/gagal menampilkan kueri|failed to display query|beri masukan/i.test(tail)) {
      const err = new Error('facebook error internal di dialog (gagal menampilkan kueri)');
      err.code = 'FB_QUERY';
      throw err;
    }
  }

  return failure;
}

module.exports = {
  key: 'facebook',
  label: 'Facebook',
  prepare,
  finalize,
  findComposerDialog,
  findEditor,
};
