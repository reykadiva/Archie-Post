const fs = require('fs');
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');
const { rewriteBlock } = require('./set-hashtags');

const INBOX = process.env.ARCHIE_INBOX
  ? path.resolve(process.env.ARCHIE_INBOX)
  : path.join(paths.content, '_inbox');

const CONTENT_ROOT = process.env.ARCHIE_CONTENT_ROOT
  ? path.resolve(process.env.ARCHIE_CONTENT_ROOT)
  : paths.content;

const ALIAS = {
  facebook: 'facebook',
  fb: 'facebook',
  x: 'x',
  twitter: 'x',
  threads: 'threads',
  thread: 'threads',
};

const PLATFORMS = ['facebook', 'x', 'threads'];
const LIMIT = { facebook: 1300, x: 280, threads: 500 };
const WANT = 15;

function clean(raw) {
  return raw.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
}

function stripComments(text) {
  return text
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
}

function weightedLen(text) {
  const flat = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  let n = 0;
  for (const ch of flat) n += ch.codePointAt(0) > 0xffff ? 2 : 1;
  return n;
}

function parseInbox(raw) {
  const lines = stripComments(clean(raw)).split('\n');
  const sections = new Map();
  let current = null;

  for (const line of lines) {
    const head = line.match(/^\s*##\s*(.+?)\s*$/);
    if (head) {
      const parts = head[1].toLowerCase().split(/[\s:]+/).filter(Boolean);
      const platform = ALIAS[parts[0]];
      current = platform ? (parts[1] ? `${platform}:${parts[1]}` : platform) : null;
      if (current && !sections.has(current)) sections.set(current, []);
      continue;
    }
    if (current) sections.get(current).push(line);
  }

  const out = {};
  for (const [key, body] of sections) {
    out[key] = body
      .join('\n')
      .split(/^[ \t]*---[ \t]*$/m)
      .map((chunk) => chunk.trim())
      .filter(Boolean);
  }
  return out;
}

function expectedKeys(service) {
  const keys = [];
  for (const platform of PLATFORMS) {
    for (const audience of service.audiences) {
      keys.push(service.audiences.length === 1 ? platform : `${platform}:${audience}`);
    }
  }
  return keys;
}

function targetPath(service, key) {
  const [platform, aud] = key.split(':');
  const audience = aud || service.audiences[0];
  return path.join(CONTENT_ROOT, service.id, platform, `${audience}.txt`);
}

function inspect(service, parsed) {
  return expectedKeys(service).map((key) => {
    const platform = key.split(':')[0];
    const blocks = parsed[key] || [];
    const seen = new Map();
    const dupes = [];
    const over = [];

    blocks.forEach((text, index) => {
      const norm = text.replace(/\s+/g, ' ').toLowerCase();
      if (seen.has(norm)) dupes.push(`${seen.get(norm)}=${index + 1}`);
      else seen.set(norm, index + 1);
      const len = platform === 'x' ? weightedLen(text) : text.length;
      if (len > LIMIT[platform]) over.push(`${index + 1} (${len})`);
    });

    return {
      key,
      platform,
      blocks,
      dupes,
      over,
      ok: blocks.length === WANT && !over.length && !dupes.length,
    };
  });
}

function parseDir(dir, serviceIds) {
  const out = new Map();
  if (!fs.existsSync(dir)) return out;

  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const idByNorm = new Map(serviceIds.map((id) => [norm(id), id]));

  for (const name of fs.readdirSync(dir)) {
    if (!/\.txt$/i.test(name)) continue;
    const base = path.basename(name, path.extname(name)).toLowerCase();
    const m = base.match(/^(facebook|x|threads)[-_ ](.+)$/);
    if (!m) continue;

    const platform = ALIAS[m[1]];
    const serviceId = idByNorm.get(norm(m[2]));
    if (!serviceId) continue;

    const blocks = clean(fs.readFileSync(path.join(dir, name), 'utf8'))
      .split(/^[ \t]*---[ \t]*$/m)
      .map((chunk) => chunk.trim())
      .filter(Boolean);

    const bucket = out.get(serviceId) || {};
    bucket[platform] = blocks;
    out.set(serviceId, bucket);
  }
  return out;
}

function run({ apply = false, names = [], dir = null } = {}) {
  const cfg = settings.load();
  const services = (cfg.services && cfg.services.list) || [];

  if (!services.length) {
    console.log('settings.json: services.list kosong, tidak ada yang bisa diimpor.');
    return { total: 0, ready: 0 };
  }

  const fromDir = dir ? parseDir(dir, services.map((s) => s.id)) : null;
  if (dir && !fromDir.size) {
    console.log(`tidak ada berkas <platform>_<layanan>.txt di ${dir}`);
    return { total: 0, ready: 0 };
  }

  let total = 0;
  let ready = 0;

  for (const service of services) {
    if (names.length && !names.includes(service.id)) continue;

    console.log(`\n${service.label} (${service.id})`);

    let parsed;
    if (dir) {
      parsed = fromDir.get(service.id);
      if (!parsed) {
        console.log('  berkas belum ada di folder itu');
        continue;
      }
    } else {
      const file = path.join(INBOX, `${service.id}.txt`);
      if (!fs.existsSync(file)) {
        console.log(`  berkas belum ada: ${path.relative(paths.ROOT, file)}`);
        continue;
      }
      parsed = parseInbox(fs.readFileSync(file, 'utf8'));
    }

    for (const row of inspect(service, parsed)) {
      total++;
      if (row.ok) ready++;
      const status = row.ok ? 'ok' : 'perlu dicek';
      console.log(`  ${row.key.padEnd(20)} ${String(row.blocks.length).padStart(2)}/${WANT} blok  ${status}`);
      if (row.dupes.length) console.log(`    duplikat: ${row.dupes.join(', ')}`);
      if (row.over.length) {
        console.log(`    kelebihan karakter: ${row.over.join(', ')} (batas ${LIMIT[row.platform]})`);
      }

      if (apply && row.blocks.length && !row.over.length) {
        const blocks = service.hashtags
          ? row.blocks.map((block) => rewriteBlock(block, service.hashtags).block)
          : row.blocks;
        const target = targetPath(service, row.key);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, `${blocks.join('\n---\n')}\n`, 'utf8');
        console.log(`    tulis: ${path.relative(CONTENT_ROOT, target)}`);
        if (row.blocks.length < WANT) console.log('    catatan: disimpan tapi belum 15 blok');
      }
    }
  }

  console.log(`\n${ready}/${total} bagian siap dipakai.`);
  if (!apply) console.log('mode lihat saja. tambahkan --apply untuk menyimpan.');
  return { total, ready };
}

function main() {
  const argv = process.argv.slice(2);
  const names = [];
  let dir = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') continue;
    if (arg === '--dir') {
      dir = argv[i + 1];
      i += 1;
      continue;
    }
    if (!arg.startsWith('--')) names.push(arg);
  }

  run({ apply: argv.includes('--apply'), names, dir });
}

if (require.main === module) main();

module.exports = {
  run,
  parseInbox,
  weightedLen,
  inspect,
  expectedKeys,
  targetPath,
  LIMIT,
  WANT,
  INBOX,
};
