// Preview dev: render ANSI art ke PNG supaya kelihatan seperti di terminal.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const art = require(path.join(ROOT, 'lib', 'brand-art.js'));

const ESCAPE = /^\x1b\[(?:0|38;2;\d+;\d+;\d+|48;2;\d+;\d+;\d+)m/;

function span(text, color, bg) {
  const style = [];
  if (color) style.push(`color:${color}`);
  if (bg) style.push(`background:${bg}`);
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<span style="${style.join(';')}">${safe}</span>`;
}

function toHtml(line) {
  let out = '';
  let color = null;
  let bg = null;
  let cursor = 0;

  while (cursor < line.length) {
    const rest = line.slice(cursor);
    const match = rest.match(ESCAPE);
    if (match) {
      const code = match[0];
      if (code === '\x1b[0m') {
        color = null;
        bg = null;
      } else {
        const parts = code.slice(2, -1).split(';');
        const rgb = `rgb(${parts[2]},${parts[3]},${parts[4]})`;
        if (parts[0] === '38') color = rgb;
        else bg = rgb;
      }
      cursor += code.length;
      continue;
    }

    const nextEscape = rest.indexOf('\x1b[');
    const chunk = nextEscape === -1 ? rest : rest.slice(0, nextEscape);
    out += span(chunk, color, bg);
    cursor += chunk.length;
  }

  return out;
}

async function main() {
  const rows = art.HERO.map((line) => toHtml(line)).join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin:0; background:#0b0b0c; padding:12px; }
    pre { margin:0; font: 12px/1.2 "Cascadia Mono","Consolas",monospace; color:#f4ede0; letter-spacing:0; }
  </style></head><body><pre>${rows}</pre></body></html>`;

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    defaultViewport: { width: 840, height: 160 },
  });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(ROOT, 'tools', 'ansi-preview.png') });
  await browser.close();
  console.log(`ansi preview: tools/ansi-preview.png (${art.WIDTH}x${art.HEIGHT})`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
