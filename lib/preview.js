const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const paths = require('./paths');

function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fileUrl(target) {
  const normalized = target.replace(/\\/g, '/');
  const parts = normalized.split('/').map((segment, index) => {
    if (index === 0 && /^[A-Za-z]:$/.test(segment)) return segment;
    return encodeURIComponent(segment);
  });
  return `file:///${parts.join('/')}`;
}

function buildHtml(job, config) {
  const platform = config.platforms[job.platform] || {};
  const target = job.target || (platform.targets || [])[0];
  const images = (job.images || [])
    .map((file) => `<img src="${fileUrl(file)}" alt="${esc(path.basename(file))}">`)
    .join('\n');

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Preview - ${esc(platform.label || job.platform)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 28px; background: #0b0b0d; color: #e8e8ea; font: 15px/1.55 "Segoe UI", system-ui, sans-serif; }
  .wrap { max-width: 760px; margin: 0 auto; }
  .bar { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; letter-spacing: 0.04em; text-transform: uppercase; color: #8b8b93; border-bottom: 1px solid #232329; padding-bottom: 12px; }
  .bar b { color: #f2f2f4; font-weight: 600; }
  .card { background: #15151a; border: 1px solid #232329; border-radius: 12px; padding: 18px; margin-top: 18px; }
  .who { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
  .avatar { width: 34px; height: 34px; border-radius: 50%; background: #2a2a33; color: #ff6b4a; display: flex; align-items: center; justify-content: center; font-weight: 700; }
  .name { font-weight: 600; }
  .topic { display: inline-block; margin: 4px 0 12px; padding: 3px 10px; border-radius: 999px; background: #1d2a3a; color: #8cc2ff; font-size: 12px; }
  .caption { white-space: pre-wrap; margin: 0; font-size: 15px; }
  .media { display: grid; gap: 10px; margin-top: 14px; }
  .media img { width: 100%; border-radius: 10px; display: block; background: #1d1d24; }
  .foot { margin-top: 22px; font-size: 12px; color: #6f6f78; }
</style>
</head>
<body>
<div class="wrap">
  <div class="bar">
    <span>platform <b>${esc(platform.label || job.platform)}</b></span>
    <span>target <b>${esc(target ? target.name : '-')}</b></span>
    <span>audiens <b>${esc(job.audience || '-')}</b></span>
    <span>teks <b>#${esc(job.textId)}</b></span>
  </div>
  <div class="card">
    <div class="who">
      <div class="avatar">A</div>
      <div>
        <div class="name">Archie</div>
        <div style="font-size:12px;color:#8b8b93">${esc(job.audience === 'reseller' ? 'post reseller' : 'post buyer')}</div>
      </div>
    </div>
    ${platform.topic ? `<div class="topic">${esc(platform.topic)}</div>` : ''}
    <p class="caption">${esc(job.caption || '')}</p>
    <div class="media">${images}</div>
  </div>
  <div class="foot">${esc(job.images.length)} gambar template · ${esc(job.caption ? job.caption.length : 0)} karakter · preview bukan pengganti cek di platform</div>
</div>
</body>
</html>
`;
}

function render(job, config) {
  paths.ensure(paths.diagnostics);
  const file = path.join(paths.diagnostics, `preview-${job.platform}.html`);
  fs.writeFileSync(file, buildHtml(job, config), 'utf8');
  return file;
}

function open(file) {
  return new Promise((resolve) => {
    execFile('cmd', ['/c', 'start', '', file], { windowsHide: true }, (err) => resolve(!err));
  });
}

async function show(job, config) {
  const file = render(job, config);
  const opened = await open(file);
  return { file, opened };
}

module.exports = { show, render, open, buildHtml };
