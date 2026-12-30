const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const INBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'archie-inbox-'));
const CONTENT = fs.mkdtempSync(path.join(os.tmpdir(), 'archie-content-'));
process.env.ARCHIE_INBOX = INBOX;
process.env.ARCHIE_CONTENT_ROOT = CONTENT;

const imp = require('./import-content');

const TARGET = path.join(CONTENT, 'topup-game');
const REAL = path.join(__dirname, '..', 'content', 'topup-game');
const realBefore = fs.existsSync(REAL) ? fs.readdirSync(REAL).join(',') : null;

function block(tag, i) {
  return `${tag} hook ${i}\n\nParagraf isi ${i} untuk ${tag}.\n\nCTA arkprem.web.id atau WA Admin.\n#uji${tag}${i}`;
}

function section(name, tag, n) {
  const blocks = [];
  for (let i = 1; i <= n; i += 1) blocks.push(block(tag, i));
  return `## ${name}\n\n${blocks.join('\n---\n')}\n`;
}

function full() {
  return [
    section('facebook', 'fb', 15),
    section('x', 'x', 15),
    section('threads', 'th', 15),
  ].join('\n');
}

let pass = 0;

function ok(name, fn) {
  fn();
  pass += 1;
  console.log(`ok   ${name}`);
}

ok('parse 15 blok per bagian', () => {
  const parsed = imp.parseInbox(full());
  assert.strictEqual(parsed.facebook.length, 15);
  assert.strictEqual(parsed.x.length, 15);
  assert.strictEqual(parsed.threads.length, 15);
});

ok('alias header FB dan Twitter', () => {
  const parsed = imp.parseInbox('## FB\n\nteks\n\n## Twitter\n\nteks dua');
  assert.strictEqual(parsed.facebook[0], 'teks');
  assert.strictEqual(parsed.x[0], 'teks dua');
});

ok('baris berawalan // diabaikan', () => {
  const parsed = imp.parseInbox('// contoh\n## x\n\n// isi\nisi asli');
  assert.strictEqual(parsed.x.length, 1);
  assert.strictEqual(parsed.x[0], 'isi asli');
});

ok('URL dihitung 23 karakter', () => {
  assert.strictEqual(imp.weightedLen('https://arkprem.web.id'), 23);
  assert.strictEqual(imp.weightedLen('abc'), 3);
});

ok('kelebihan 280 karakter di x terdeteksi', () => {
  const service = { id: 'topup-game', label: 'T', audiences: ['umum'] };
  const parsed = { x: ['a'.repeat(300), block('x', 2)] };
  const row = imp.inspect(service, parsed).find((r) => r.key === 'x');
  assert.strictEqual(row.over.length, 1);
});

ok('duplikat terdeteksi', () => {
  const service = { id: 'topup-game', label: 'T', audiences: ['umum'] };
  const teks = block('fb', 1);
  const parsed = { facebook: [teks, teks] };
  const row = imp.inspect(service, parsed).find((r) => r.key === 'facebook');
  assert.strictEqual(row.dupes.length, 1);
});

try {
  ok('impor menulis ke struktur layanan', () => {
    fs.writeFileSync(path.join(INBOX, 'topup-game.txt'), full(), 'utf8');
    const stats = imp.run({ apply: true, names: ['topup-game'] });
    assert.strictEqual(stats.ready, 3);

    const written = fs.readFileSync(path.join(TARGET, 'facebook', 'umum.txt'), 'utf8');
    const blocks = written
      .split(/^[ \t]*---[ \t]*$/m)
      .map((chunk) => chunk.trim())
      .filter(Boolean);
    assert.strictEqual(blocks.length, 15);
    assert.ok(fs.existsSync(path.join(TARGET, 'x', 'umum.txt')));
    assert.ok(fs.existsSync(path.join(TARGET, 'threads', 'umum.txt')));
  });

  ok('konten asli tidak tersentuh', () => {
    const realAfter = fs.existsSync(REAL) ? fs.readdirSync(REAL).join(',') : null;
    assert.strictEqual(realAfter, realBefore);
  });
} finally {
  fs.rmSync(INBOX, { recursive: true, force: true });
  fs.rmSync(CONTENT, { recursive: true, force: true });
}

console.log(`\n${pass}/8 lolos\nIMPORT OK`);
