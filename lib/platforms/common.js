const humanize = require('../humanize');

async function waitFor(fn, timeoutMs, intervalMs = 300) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await fn().catch(() => null);
    if (value) return value;
    await humanize.sleep(intervalMs);
  }
  return null;
}

async function rectOfText(page, texts, rootSelector = 'body') {
  return page.evaluate(
    (list, root) => {
      const scope = document.querySelector(root) || document.body;
      const nodes = [...scope.querySelectorAll('div[role="button"], button, [role="button"], a, span, div')];
      for (const wanted of list) {
        const needle = wanted.toLowerCase();
        let best = null;
        for (const node of nodes) {
          const label = `${node.getAttribute('aria-label') || ''} ${node.innerText || ''}`.trim();
          if (!label || label.length > 160) continue;
          if (!label.toLowerCase().includes(needle)) continue;
          const box = node.getBoundingClientRect();
          if (box.width < 4 || box.height < 4) continue;
          if (box.top < 0 || box.bottom > window.innerHeight) continue;
          const area = box.width * box.height;
          // Ambil elemen terkecil yang cocok: itu yang benar-benar bisa diklik, bukan pembungkusnya.
          if (!best || area < best.area) {
            best = { x: box.x + box.width / 2, y: box.y + box.height / 2, label, area };
          }
        }
        if (best) return { x: best.x, y: best.y, label: best.label };
      }
      return null;
    },
    texts,
    rootSelector
  );
}

async function clickText(page, texts, rootSelector = 'body', timeoutMs = 15000) {
  const target = await waitFor(() => rectOfText(page, texts, rootSelector), timeoutMs);
  if (!target) return null;
  await humanize.moveAndClick(page, target.x, target.y);
  return target;
}

// Label matching for buttons: aria-label ATAU teks isinya harus persis sama dengan kata yang dicari.
// Digabung tidak bisa, karena tombol Facebook punya aria-label "Posting" dan teks "Posting" sekaligus.
async function rectOfExactText(page, texts, rootSelector = 'body') {
  return page.evaluate(
    (list, root) => {
      const scope = document.querySelector(root) || document.body;
      const nodes = [...scope.querySelectorAll('div[role="button"], button, [role="button"]')];
      for (const wanted of list) {
        const needle = wanted.toLowerCase();
        let best = null;
        for (const node of nodes) {
          const aria = (node.getAttribute('aria-label') || '').trim().toLowerCase();
          const text = (node.innerText || '').trim().toLowerCase();
          if (aria !== needle && text !== needle) continue;
          const box = node.getBoundingClientRect();
          if (box.width < 4 || box.height < 4) continue;
          if (box.top < 0 || box.bottom > window.innerHeight) continue;
          const area = box.width * box.height;
          if (!best || area < best.area) {
            best = { x: box.x + box.width / 2, y: box.y + box.height / 2, label: aria || text, area };
          }
        }
        if (best) return best;
      }
      return null;
    },
    texts,
    rootSelector
  );
}

async function clickExactText(page, texts, rootSelector = 'body', timeoutMs = 15000) {
  const target = await waitFor(() => rectOfExactText(page, texts, rootSelector), timeoutMs);
  if (!target) return null;
  await humanize.moveAndClick(page, target.x, target.y);
  return target;
}


async function firstPresent(page, selectors, timeoutMs = 15000) {
  return waitFor(
    async () => {
      for (const selector of selectors) {
        const handle = await page.$(selector);
        if (handle) return { handle, selector };
      }
      return null;
    },
    timeoutMs
  );
}

async function visibleCount(page, selector) {
  return page.$$eval(selector, (nodes) => nodes.filter((n) => n.getBoundingClientRect().width > 2).length).catch(() => 0);
}

async function uploadFiles(page, selector, files) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const input = await page.$(selector);
    if (input) {
      await input.uploadFile(...files);
      return true;
    }
    await humanize.sleep(300);
  }
  return false;
}

async function pageText(page, rootSelector = 'body') {
  return page.$eval(rootSelector, (el) => el.innerText || '').catch(() => '');
}

async function hasText(page, needle, rootSelector = 'body') {
  const text = await pageText(page, rootSelector);
  return text.toLowerCase().includes(needle.toLowerCase());
}

module.exports = {
  waitFor,
  rectOfText,
  rectOfExactText,
  clickText,
  clickExactText,
  firstPresent,
  visibleCount,
  uploadFiles,
  pageText,
  hasText,
};
