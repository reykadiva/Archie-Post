const common = require('./common');
const humanize = require('../humanize');

const COMPOSE_URL = 'https://x.com/compose/post';

// Di /compose/post, X menaruh dialog komposer DI ATAS timeline yang juga punya kotak tulis sendiri.
// Semua pencarian harus dibatasi ke dalam dialog, kalau tidak teks masuk ke komposer home
// sementara gambar masuk ke dialog, dan hasilnya post tanpa caption.
async function composerScope(page) {
  const dialog = await page.$('div[role="dialog"]');
  return dialog ? 'div[role="dialog"]' : 'body';
}

async function waitEditor(page, scope, timeoutMs = 20000) {
  return common.waitFor(async () => {
    const handles = await page.$$(`${scope} textarea, ${scope} div[role="textbox"][contenteditable="true"]`);
    for (const handle of handles) {
      const box = await handle.boundingBox().catch(() => null);
      if (box && box.width > 150 && box.height > 10) return handle;
    }
    return null;
  }, timeoutMs);
}

async function editorValue(page, scope) {
  return page
    .evaluate((sel) => {
      const el = [...document.querySelectorAll(`${sel} textarea, ${sel} div[role="textbox"][contenteditable="true"]`)].find(
        (node) => node.getBoundingClientRect().width > 150
      );
      if (!el) return null;
      return 'value' in el ? el.value : el.innerText;
    }, scope)
    .catch(() => null);
}

async function typeCaption(page, scope, caption, config, ctx) {
  const editor = await waitEditor(page, scope, 20000);
  if (!editor) {
    const err = new Error('Kotak tulis X tidak ketemu di dalam dialog compose.');
    err.code = 'SELECTOR';
    throw err;
  }

  const probe = caption.split('\n')[0].slice(0, 15).toLowerCase();

  // Fokus harus benar-benar di kotak tulis. Kalau tidak, ketikan masuk ke elemen lain
  // dan kotak tetap kosong walau tidak ada error apa pun.
  const focusEditor = async () => {
    await editor.click().catch(() => null);
    await humanize.sleep(200);
    const focused = await editor
      .evaluate((el) => {
        el.focus();
        return document.activeElement === el;
      })
      .catch(() => false);
    if (!focused) await humanize.sleep(150);
    return focused;
  };

  await focusEditor();
  await humanize.typeText(page, caption, config.posting);
  await humanize.sleep(500);

  let value = (await editorValue(page, scope)) || '';
  if (!value.toLowerCase().includes(probe)) {
    ctx.log(`X: caption tidak masuk lewat keyboard (${value.length} karakter), coba tempel langsung`);
    // React hanya mengenali perubahan kalau nilai diatur lewat setter asli lalu event input.
    await editor
      .evaluate((el, text) => {
        const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLDivElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value') || {};
        el.focus();
        if (setter.set) {
          setter.set.call(el, text);
        } else {
          el.innerText = text;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, caption)
      .catch(() => null);
    await humanize.sleep(800);
    value = (await editorValue(page, scope)) || '';
  }

  if (!value.toLowerCase().includes(probe)) {
    ctx.log(`X: caption tetap kosong (${value.length} karakter), ketik ulang terakhir`);
    await focusEditor();
    await humanize.typeText(page, caption, config.posting);
    await humanize.sleep(800);
    value = (await editorValue(page, scope)) || '';
  }

  if (!value.toLowerCase().includes(probe)) {
    const err = new Error('Caption X tetap kosong setelah tiga cara pengisian.');
    err.code = 'TEXT_LOST';
    throw err;
  }
  return true;
}

async function prepare(page, job, config, ctx) {
  ctx.log(`X: buka ${COMPOSE_URL}`);
  await page.goto(COMPOSE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(2000);
  await ctx.shot?.('x-compose');

  const scope = await composerScope(page);
  ctx.log(`X: cakupan komposer ${scope === 'body' ? 'halaman' : 'dialog'}`);

  ctx.log('X: ketik caption');
  await typeCaption(page, scope, job.caption, config, ctx);
  await ctx.shot?.('x-caption');

  ctx.log('X: upload gambar');
  const fileInput =
    (await page.$(`${scope} input[type="file"]`)) || (await page.$('input[type="file"][accept*="image"]')) || (await page.$('input[type="file"]'));
  if (!fileInput) {
    const err = new Error('Input file X tidak ketemu.');
    err.code = 'SELECTOR';
    throw err;
  }
  await fileInput.uploadFile(...job.images);

  const ready = await common.waitFor(
    () => common.firstPresent(page, [`${scope} img[src^="blob:"]`, 'div[data-testid="attachments"]', '[aria-label="Media"]'], 600),
    config.posting.submitWaitMs
  );
  if (!ready) ctx.log('X: preview gambar belum kelihatan, lanjut');

  // X kadang mengosongkan kotak tulis saat media selesai diproses. Pastikan teks masih ada.
  await humanize.sleep(1200);
  const probe = job.caption.split('\n')[0].slice(0, 15).toLowerCase();
  const value = ((await editorValue(page, scope)) || '').toLowerCase();
  if (!value.includes(probe)) {
    ctx.log('X: caption hilang setelah upload, ketik ulang');
    await typeCaption(page, scope, job.caption, config, ctx);
  }

  await ctx.shot?.('x-media');
  return true;
}

async function clickSubmitNearEditor(page, scope, timeoutMs) {
  return common.waitFor(async () => {
    const pos = await page.evaluate((sel) => {
      const editor = [...document.querySelectorAll(`${sel} textarea, ${sel} div[role="textbox"][contenteditable="true"]`)].find((el) => {
        const b = el.getBoundingClientRect();
        return b.width > 150 && b.height > 10;
      });
      if (!editor) return null;
      const eb = editor.getBoundingClientRect();
      let best = null;
      for (const node of document.querySelectorAll(`${sel} div[role="button"], ${sel} button, ${sel} [role="button"]`)) {
        const aria = (node.getAttribute('aria-label') || '').trim().toLowerCase();
        const text = (node.innerText || '').trim().toLowerCase();
        if (aria !== 'post' && text !== 'post' && text !== 'posting') continue;
        const b = node.getBoundingClientRect();
        if (b.width < 30 || b.height < 20 || b.width > 320) continue;
        if (b.top < 0 || b.top > window.innerHeight) continue;
        const dist = Math.hypot(b.left - eb.right, b.top - eb.top);
        if (!best || dist < best.dist) {
          best = {
            x: b.x + b.width / 2,
            y: b.y + b.height / 2,
            dist,
            disabled: node.getAttribute('aria-disabled') === 'true' || node.disabled === true,
          };
        }
      }
      return best;
    }, scope);

    if (!pos || pos.disabled) return null;
    await humanize.moveAndClick(page, pos.x, pos.y);
    return pos;
  }, timeoutMs, 500);
}

async function finalize(page, job, config, ctx) {
  const scope = await composerScope(page);
  const probe = job.caption.split('\n')[0].slice(0, 15).toLowerCase();

  await page.keyboard.press('Escape').catch(() => null);
  await humanize.sleep(400);
  // Escape bisa menutup dialog; kalau begitu ketik ulang lalu kirim.
  if (!(await waitEditor(page, scope, 3000))) {
    ctx.log('X: dialog tertutup oleh Escape, buka ulang');
    await page.goto(COMPOSE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await humanize.sleep(1500);
    await typeCaption(page, await composerScope(page), job.caption, config, ctx);
  }

  const activeScope = await composerScope(page);
  const value = ((await editorValue(page, activeScope)) || '').toLowerCase();
  if (!value.includes(probe)) {
    ctx.log('X: caption tidak ada tepat sebelum kirim, ketik ulang');
    await typeCaption(page, activeScope, job.caption, config, ctx);
  }

  if (!(await clickSubmitNearEditor(page, activeScope, config.posting.submitWaitMs))) {
    const err = new Error('Tombol Post X tidak aktif di area composer.');
    err.code = 'SELECTOR';
    throw err;
  }

  ctx.log('X: kirim ditekan, menunggu konfirmasi');
  await humanize.sleep(2000);
  await ctx.shot?.('x-after-click');

  const result = await common.waitFor(
    async () => {
      const body = await common.pageText(page).catch(() => '');
      if (/post was sent|postingan anda terkirim|your post was sent/i.test(body)) return { ok: true, detail: 'toast sukses' };
      const dialog = await page.$('div[role="dialog"]');
      if (!dialog) return { ok: true, detail: 'dialog compose tertutup' };
      if (/coba lagi|something went wrong|try again|limit exceeded|too long/i.test(body)) {
        return { ok: false, detail: 'pesan error di halaman' };
      }
      return null;
    },
    config.posting.verifyTimeoutMs
  );

  return result || { ok: false, detail: 'dialog compose tidak tertutup setelah dikirim' };
}

module.exports = { key: 'x', label: 'X / Twitter', prepare, finalize };
