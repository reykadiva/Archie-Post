const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const ESCAPE = /^\x1b\[(?:0|2|1|38;2;\d+;\d+;\d+|48;2;\d+;\d+;\d+|[0-9;]+)m/;

function span(text, style) {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<span style="${style}">${safe}</span>`;
}

function toHtml(line) {
  let out = '';
  let color = '', bg = '', dim = false, bold = false, cursor = 0;
  const current = () => {
    const parts = [];
    if (color) parts.push(`color:${color}`);
    if (bg) parts.push(`background:${bg}`);
    if (dim) parts.push('opacity:0.62');
    if (bold) parts.push('font-weight:700');
    return parts.join(';');
  };
  while (cursor < line.length) {
    const rest = line.slice(cursor);
    const match = rest.match(ESCAPE);
    if (match) {
      const body = match[0].slice(2, -1);
      if (body === '0') { color = ''; bg = ''; dim = false; bold = false; }
      else if (body === '2') dim = true;
      else if (body === '1') bold = true;
      else {
        const parts = body.split(';');
        if (parts[0] === '38') color = `rgb(${parts[2]},${parts[3]},${parts[4]})`;
        else if (parts[0] === '48') bg = `rgb(${parts[2]},${parts[3]},${parts[4]})`;
      }
      cursor += match[0].length;
      continue;
    }
    const next = rest.indexOf('\x1b[');
    const chunk = next === -1 ? rest : rest.slice(0, next);
    out += span(chunk, current());
    cursor += chunk.length;
  }
  return out;
}

function capture(extraArgs) {
  const result = spawnSync(process.execPath, ['start.js', '--no-anim', ...extraArgs], {
    cwd: ROOT,
    env: { ...process.env, ARCHIE_PREVIEW_MENU: '1' },
    encoding: 'utf8',
    timeout: 120000,
  });
  return (result.stdout || '').replace(/\r/g, '');
}

async function shoot(raw, name) {
  const lines = raw.split('\n').map((line) => toHtml(line)).join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin:0; background:#0b0b0c; padding:18px; }
    pre { margin:0; font: 12.5px/1.22 "Cascadia Mono","Consolas",monospace; color:#e8e2d6; letter-spacing:0; }
  </style></head><body><pre>${lines}</pre></body></html>`;

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    defaultViewport: { width: 980, height: 900 },
  });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  const height = await page.evaluate(() => document.body.scrollHeight);
  await page.setViewport({ width: 980, height: Math.min(height + 20, 2200) });
  await page.screenshot({ path: path.join(ROOT, 'tools', `${name}.png`), fullPage: true });
  await browser.close();
  console.log(`${name}.png: ${raw.split('\n').length} baris`);
}

(async () => {
  await shoot(capture(['--boot-only']), 'screen-boot');
  await shoot(capture(['--no-boot', '--report-from-state']), 'screen-menu');
})().catch((e) => { console.error(e.message); process.exit(1); });
