// Bangun aset visual untuk README (banner, arsitektur, screenshot terminal, crop post).
// Jalankan: node tools/readme-assets/build.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const pptr = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..', '..');
const ASSETS = __dirname;
const DOCS = path.join(ROOT, 'docs');
const SHOTS = path.join(DOCS, 'screenshots');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const ANSI = {
  0: { color: '#c9ced6', bold: false },
  1: { bold: true },
  31: { color: '#f87171' },
  32: { color: '#4ade80' },
  33: { color: '#facc15' },
  36: { color: '#38bdf8' },
  90: { color: '#71717a' },
};

function ansiToSpans(text) {
  const parts = text.split(/\x1b\[([0-9;]*)m/);
  let html = '';
  let color = '#c9ced6';
  let bold = false;
  for (let i = 0; i < parts.length; i += 1) {
    if (i % 2 === 1) {
      const codes = parts[i].split(';').map(Number);
      for (const code of codes) {
        const rule = ANSI[code];
        if (!rule) continue;
        if ('color' in rule) color = rule.color;
        if ('bold' in rule) bold = rule.bold;
      }
    } else if (parts[i]) {
      const style = `color:${color};${bold ? 'font-weight:700;' : ''}`;
      html += `<span style="${style}">${parts[i].replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>`;
    }
  }
  return html || '<span></span>';
}

function terminalHtml(title, text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const maxLen = Math.max(...lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').length), 40);
  const charW = 11.2;
  const padX = 44;
  const width = Math.ceil(maxLen * charW + padX * 2);
  const preH = lines.length * 25.5;
  const height = Math.ceil(64 + preH + 52);
  const body = ansiToSpans(text);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}
    html,body{width:${width}px;height:${height}px;overflow:hidden}
    body{background:#0c0d10;font-family:'Cascadia Mono','Consolas',monospace;color:#c9ced6}
    .win{position:absolute;inset:0;border:1px solid #22262c;border-radius:16px;overflow:hidden;background:#0c0d10}
    .bar{height:46px;background:#111318;border-bottom:1px solid #22262c;display:flex;align-items:center;padding:0 16px;gap:8px}
    .dot{width:12px;height:12px;border-radius:50%}
    .d1{background:#ff5f57}.d2{background:#febc2e}.d3{background:#28c840}
    .ttl{margin-left:12px;font-size:13px;color:#8a919b;letter-spacing:.4px}
    .body{padding:20px ${padX}px 22px;white-space:pre;font-size:17px;line-height:25.5px;color:#c9ced6}
  </style></head><body><div class="win">
    <div class="bar"><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span><span class="ttl">${title}</span></div>
    <div class="body">${body}</div>
  </div></body></html>`;
}

async function render(browser, htmlFile, outFile, width, height, scale = 2) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: scale });
  await page.goto('file:///' + htmlFile.replace(/\\/g, '/'), { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 350));
  await page.screenshot({ path: outFile });
  await page.close();
  console.log('  ✓', path.relative(ROOT, outFile));
}

async function crop(browser, srcImg, outFile, offsetX, offsetY, width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2 });
  const data = fs.readFileSync(srcImg).toString('base64');
  const body = `<body style="margin:0"><img style="position:absolute;left:${-offsetX}px;top:${-offsetY}px;width:1440px" src="data:image/png;base64,${data}"></body>`;
  fs.writeFileSync(path.join(ASSETS, '.crop.html'), body, 'utf8');
  await page.goto('file:///' + path.join(ASSETS, '.crop.html').replace(/\\/g, '/'), { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: outFile, clip: { x: 0, y: 0, width, height } });
  await page.close();
  fs.rmSync(path.join(ASSETS, '.crop.html'), { force: true });
  console.log('  ✓', path.relative(ROOT, outFile));
}

function newest(pattern) {
  const files = fs.readdirSync(path.join(ROOT, 'diagnostics'))
    .filter((f) => pattern.test(f))
    .map((f) => ({ f, m: fs.statSync(path.join(ROOT, 'diagnostics', f)).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  return files.length ? path.join(ROOT, 'diagnostics', files[0].f) : null;
}

(async () => {
  fs.mkdirSync(DOCS, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await pptr.launch({ executablePath: CHROME, headless: true, args: ['--force-device-scale-factor=2'] });

  console.log('Membangun aset README...');

  await render(browser, path.join(ASSETS, 'banner.html'), path.join(DOCS, 'banner.png'), 1500, 520, 2);
  await render(browser, path.join(ASSETS, 'architecture.html'), path.join(DOCS, 'architecture.png'), 1500, 900, 2);

  const menu = (args) => execFileSync('node', ['lib/control-menu.js', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const shots = [
    ['kontrol-jadwal.png', 'ARCHIE-POST.bat V2 — Status (Jadwal & Platform)', menu(['status2'])],
    ['kontrol-platform.png', 'ARCHIE-POST.bat V2 — Status (Target & Platform)', menu(['status3'])],
    ['kontrol-7hari.png', 'ARCHIE-POST.bat V2 — Jadwal 7 Hari', menu(['jadwal', '7'])],
  ];
  for (const [name, title, text] of shots) {
    const html = terminalHtml(title, text);
    const tmp = path.join(ASSETS, `.term-${name}.html`);
    fs.writeFileSync(tmp, html, 'utf8');
    const lines = text.replace(/\r/g, '').split('\n');
    const maxLen = Math.max(...lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').length), 40);
    const width = Math.ceil(maxLen * 11.2 + 88);
    const height = Math.ceil(64 + lines.length * 25.5 + 52);
    await render(browser, tmp, path.join(SHOTS, name), width, height, 2);
    fs.rmSync(tmp, { force: true });
  }

  const threads = newest(/-threads-pre-post\.png$/);
  const facebook = newest(/-facebook-posted\.png$/);
  if (threads) await crop(browser, threads, path.join(SHOTS, 'threads-composer.png'), 408, 100, 622, 700);
  if (facebook) await crop(browser, facebook, path.join(SHOTS, 'facebook-posted.png'), 628, 640, 684, 260);

  await browser.close();
  console.log('Selesai.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
