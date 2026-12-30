const common = require('./common');
const humanize = require('../humanize');

const COMPOSER_TRIGGERS = [
  'Utas baru',
  'New thread',
  'Start a thread',
  'Mulai thread',
  'Apa yang baru?',
  "What's new?",
  'Thread baru',
  'Tulis sesuatu',
];
const EXISTING_EDITOR = 'div[contenteditable="true"]';
const TOPIC_FIELDS = [
  'div[role="dialog"] input[type="search"]',
  'input[type="search"]:not([placeholder="Cari"]):not([aria-label="Cari"])',
  'div[role="dialog"] input[placeholder*="community" i]',
  'div[role="dialog"] input[placeholder*="topic" i]',
  'div[role="dialog"] input[placeholder*="topik" i]',
  'div[role="dialog"] input[placeholder*="komunitas" i]',
  'div[role="dialog"] input[aria-label*="community" i]',
  'div[role="dialog"] input[aria-label*="topic" i]',
  'div[role="dialog"] input[aria-label*="topik" i]',
  'div[role="dialog"] input[aria-label*="komunitas" i]',
  'input[placeholder*="community" i]',
  'input[placeholder*="topic" i]',
  'input[placeholder*="tanda" i]',
];

async function openComposer(page, ctx) {
  const existing = await page.$('div[role="dialog"] ' + EXISTING_EDITOR);
  if (existing) return true;

  ctx.log('Buka composer thread');
  
  // Screenshot before click (debug)
  await page.screenshot({ path: 'diagnostics/threads-before-click.png' });
  
  // Priority: tombol "Utas baru" kiri-bawah. Pakai mouse click nyata; DOM click tidak membuka composer.
  const triggerPoint = await page.evaluate((triggers) => {
    const nodes = [...document.querySelectorAll('button, [role="button"], div, span, a')];
    const candidates = [];
    for (const node of nodes) {
      const text = (node.innerText || '').trim().toLowerCase();
      if (!triggers.some(t => text === t.toLowerCase() || text.includes(t.toLowerCase()))) continue;
      const box = node.getBoundingClientRect();
      const isBottomLeft = box.x < 300 && box.y > window.innerHeight - 200;
      const isLeftSidebar = box.x < 300 && box.width > 50 && box.width < 300 && box.height > 20 && box.height < 120;
      if (isBottomLeft || isLeftSidebar) candidates.push({ node, area: box.width * box.height });
    }
    if (!candidates.length) return null;
    const picked = candidates.sort((a, b) => a.area - b.area)[0].node;
    picked.scrollIntoView({ block: 'center', inline: 'nearest' });
    const visibleBox = picked.getBoundingClientRect();
    return { x: visibleBox.x + visibleBox.width / 2, y: visibleBox.y + visibleBox.height / 2 };
  }, COMPOSER_TRIGGERS);

  let clicked = false;
  if (triggerPoint) {
    ctx.log(`Klik Utas baru (${Math.round(triggerPoint.x)},${Math.round(triggerPoint.y)})`);
    await page.mouse.click(triggerPoint.x, triggerPoint.y);
    clicked = true;
  }
  
  if (clicked) {
    ctx.log('Tombol Utas baru diklik, tunggu dialog...');
    
    // WAIT sampai ada contenteditable muncul (dialog composer pasti punya editor)
    const composerReady = await common.waitFor(async () => {
      const editables = await page.$$('div[contenteditable="true"]');
      // Harus ada minimal 1 editable (atau 2+ kalau inline masih ada)
      return editables.length > 0 ? editables[0] : null;
    }, 8000);
    
    if (!composerReady) {
      ctx.log('Composer tidak muncul setelah klik tombol');
      await page.screenshot({ path: 'diagnostics/threads-after-click-failed.png' });
      return false;
    }
    
    await humanize.sleep(1000); // Extra settle time
    await page.screenshot({ path: 'diagnostics/threads-composer-ready.png' });
  }
  
  // Fallback: coba common.clickExactText
  if (!clicked) {
    clicked = await common.clickExactText(page, COMPOSER_TRIGGERS, 'body', 8000);
  }

  if (!clicked) {
    // Last resort: klik inline composer (tapi ini ga ada topic field!)
    const inline = await page.evaluate(() => {
      const node = [...document.querySelectorAll('div, span')].find((el) => {
        const text = (el.innerText || '').trim().toLowerCase();
        const box = el.getBoundingClientRect();
        return /apa yang baru|what's new/.test(text) && text.length < 40 && box.width > 80 && box.height > 10;
      });
      if (!node) return false;
      node.click();
      return true;
    });
    clicked = inline;
  }

  if (!clicked) return false;

  // Wait dialog ATAU composer expanded (detect dengan jumlah contenteditable bertambah)
  const dialog = await common.waitFor(async () => {
    // 1. Dialog popup
    const popup = await page.$('div[role="dialog"]');
    if (popup) return popup;
    
    // 2. Composer expanded (lebih dari 1 contenteditable = composer terbuka)
    const editables = await page.$$('div[contenteditable="true"]');
    if (editables.length > 1) return editables[0];
    
    // 3. Ada input[type=search] yang bukan di header
    const searches = await page.$$('input[type="search"]');
    for (const search of searches) {
      const box = await search.boundingBox();
      if (box && box.y > 150 && box.y < 600) return search; // Di area tengah
    }
    
    return null;
  }, 15000);
  
  if (dialog) {
    ctx.log('Composer terbuka (dialog atau expanded)');
  }
  
  return Boolean(dialog);
}

async function fillTopic(page, topic, ctx) {
  const field = await common.firstPresent(page, TOPIC_FIELDS, 12000);
  if (!field) {
    ctx.log('Kolom community/topic tidak ketemu');
    return { ok: false, reason: 'field tidak ketemu' };
  }

  ctx.log(`Isi topic: ${topic}`);
  await field.handle.focus();
  await field.handle.click();
  await humanize.sleep(500);
  
  // Bersihkan isi field, lalu ketik sekali agar topic tidak dobel.
  await page.keyboard.press('A', { modifiers: ['Control'] });
  await page.keyboard.press('Backspace');
  await page.keyboard.type(topic, { delay: 100 });
  await humanize.sleep(3500);

  // Cari dropdown item "Zona Uang" - prioritas exact match atau partial
  const suggestion = await common.waitFor(async () => {
    const target = await page.evaluate((label) => {
      const needle = label.trim().toLowerCase();
      
      // Cari item dropdown dalam dialog/overlay aktif, bukan hasil search header
      const candidates = [...document.querySelectorAll('[role="option"], [role="listitem"], li, div, span')];
      
      for (const node of candidates) {
        const text = (node.innerText || '').trim();
        if (!text) continue;
        
        const firstLine = text.split('\n')[0].trim().toLowerCase();
        const box = node.getBoundingClientRect();
        
        // Skip yang terlalu kecil atau di luar layar
        if (box.width < 50 || box.height < 20) continue;
        if (box.top < 0 || box.bottom > window.innerHeight) continue;
        if (firstLine === 'cari' || firstLine === 'search') continue;
        if (box.x > window.innerWidth * 0.75) continue;
        
        // Exact match atau starts with
        if (firstLine === needle || firstLine.startsWith(needle)) {
          const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          return { ...point, text: firstLine };
        }
      }
      
      return null;
    }, topic);
    return target;
  }, 10000);

  if (!suggestion) {
    const debug = await page.evaluate(() => ({
      inputs: [...document.querySelectorAll('input')].map(input => ({
        type: input.type,
        placeholder: input.placeholder,
        aria: input.getAttribute('aria-label'),
        value: input.value,
        rect: (() => { const r = input.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })(),
      })),
      visibleTexts: [...document.querySelectorAll('body *')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
        .map(el => (el.innerText || '').trim())
        .filter(text => /zona uang/i.test(text))
        .slice(-20),
    }));
    ctx.log(`Debug topic: ${JSON.stringify(debug)}`);
    // Headless Threads kadang tidak mengecat dropdown ke DOM, tetapi pilihan pertama tetap aktif.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await humanize.sleep(1200);
    const keyboardApplied = await page.evaluate((label) => {
      const needle = label.trim().toLowerCase();
      return [...document.querySelectorAll('input')].some(input => (input.value || '').toLowerCase().includes(needle)) ||
        [...document.querySelectorAll('[role="dialog"], body')].some(node => (node.innerText || '').toLowerCase().includes(label.toLowerCase()));
    }, topic);
    if (!keyboardApplied) return { ok: false, reason: 'saran topik tidak muncul' };
    return { ok: true, via: 'keyboard' };
  }

  ctx.log(`Pilih topik: ${suggestion.text}`);
  await page.mouse.click(suggestion.x, suggestion.y);
  await humanize.sleep(1400);

  // Setelah dipilih, nilai topik tampil di input itu sendiri (bukan chip terpisah).
  const applied = await page.evaluate((label) => {
    const needle = label.trim().toLowerCase();
    const inputs = [...document.querySelectorAll('div[role="dialog"] input')];
    const hit = inputs.some((input) => (input.value || '').toLowerCase().includes(needle));
    const dialog = document.querySelector('div[role="dialog"]');
    const text = dialog ? (dialog.innerText || '').toLowerCase() : '';
    return hit || text.split('\n').some((line) => line.trim() === needle);
  }, topic);

  if (!applied) {
    ctx.log(`Topic "${topic}" belum terpasang`);
    return { ok: false, reason: 'topic tidak terpasang' };
  }

  ctx.log(`Topic "${topic}" terpasang`);
  return { ok: true };
}

async function prepare(page, job, config, ctx) {
  const threadsConfig = config.platforms.threads;
  ctx.log(`Buka ${threadsConfig.url}`);
  await page.goto(threadsConfig.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await humanize.sleep(1500 + Math.random() * 900);

  if (page.url().includes('/login')) {
    const err = new Error('Threads melempar ke halaman login saat buka composer.');
    err.code = 'AUTH';
    throw err;
  }

  const opened = await openComposer(page, ctx);
  if (!opened) ctx.log('Dialog composer tidak terbuka, coba pakai editor yang ada di halaman');

  if (threadsConfig.topic) {
    const topicResult = await fillTopic(page, threadsConfig.topic, ctx);
    if (!topicResult.ok && threadsConfig.topicRequired) {
      const err = new Error(`Topic "${threadsConfig.topic}" gagal dipasang (${topicResult.reason}). Posting dibatalkan.`);
      err.code = 'TOPIC';
      throw err;
    }
  }

  const editor = await common.waitFor(async () => {
    const handles = await page.$$(`div[role="dialog"] ${EXISTING_EDITOR}, ${EXISTING_EDITOR}`);
    for (const handle of handles) {
      const box = await handle.boundingBox();
      if (box && box.width > 120 && box.height > 10) return handle;
    }
    return null;
  }, 20000);

  if (!editor) {
    const err = new Error('Kolom tulis Threads tidak ketemu.');
    err.code = 'SELECTOR';
    throw err;
  }

  ctx.log('Ketik caption');
  await editor.click();
  await humanize.sleep(300);
  await humanize.typeText(page, job.caption, config.posting);
  await humanize.sleep(600);

  ctx.log('Upload gambar');
  const uploaded = await common.uploadFiles(page, 'input[type="file"]', job.images);
  if (!uploaded) {
    const err = new Error('Input file Threads tidak ketemu, gambar gagal diupload.');
    err.code = 'SELECTOR';
    throw err;
  }

  const preview = await common.waitFor(
    () =>
      common.firstPresent(
        page,
        ['div[role="dialog"] img[src^="blob:"]', 'div[role="dialog"] img[src^="https://scontent"]', 'img[src^="blob:"]'],
        400
      ),
    config.posting.submitWaitMs
  );
  if (!preview) ctx.log('Peringatan: preview gambar belum kelihatan, lanjut saja');
  await humanize.sleep(1000);
  return true;
}

async function finalize(page, job, config, ctx) {
  const inDialog = await common.clickExactText(page, ['Post', 'Kirim', 'Posting'], 'div[role="dialog"]', 12000);
  const clicked = inDialog || (await common.clickExactText(page, ['Post', 'Kirim', 'Posting'], 'body', 8000));
  if (!clicked) {
    const err = new Error('Tombol Post Threads tidak ketemu.');
    err.code = 'SELECTOR';
    throw err;
  }
  ctx.log('Tombol post diklik, nunggu konfirmasi');

  const result = await common.waitFor(
    async () => {
      const dialog = await page.$('div[role="dialog"]');
      if (!dialog) return { ok: true, detail: 'dialog tertutup' };
      const text = await common.pageText(page, 'div[role="dialog"]').catch(() => '');
      if (/gagal|failed|coba lagi|try again|too long|terlalu panjang/i.test(text)) {
        return { ok: false, detail: 'pesan error di dialog' };
      }
      return null;
    },
    config.posting.verifyTimeoutMs
  );

  return result || { ok: false, detail: 'tidak ada konfirmasi dalam batas waktu' };
}

module.exports = { key: 'threads', label: 'Threads', prepare, finalize };
