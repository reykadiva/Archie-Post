const fs = require('fs');
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');

const PLATFORMS = ['facebook', 'x', 'threads'];

function splitBlocks(raw) {
  return raw
    .replace(/\r\n/g, '\n')
    .split(/^[ \t]*---[ \t]*$/m)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}

function weightedLen(text) {
  const flat = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  let n = 0;
  for (const ch of flat) n += ch.codePointAt(0) > 0xffff ? 2 : 1;
  return n;
}

function norm(s) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sourceFiles(dir) {
  const out = new Map();
  if (!dir || !fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (!/\.txt$/i.test(name)) continue;
    const base = path.basename(name, path.extname(name)).toLowerCase();
    const m = base.match(/^(facebook|x|threads)[-_ ](.+)$/);
    if (m) out.set(`${m[1]}|${norm(m[2])}`, path.join(dir, name));
  }
  return out;
}

function body(text) {
  const lines = text.split('\n');
  let last = lines.length - 1;
  while (last >= 0 && !lines[last].trim()) last -= 1;
  if (last >= 0 && /^#/.test(lines[last].trim())) lines.splice(last, 1);
  return lines.join('\n').trim();
}

function main() {
  const argv = process.argv.slice(2);
  const dirIndex = argv.indexOf('--dir');
  const dir = dirIndex >= 0 ? argv[dirIndex + 1] : null;
  const sources = sourceFiles(dir);
  const cfg = settings.load();
  const services = (cfg.services && cfg.services.list) || [];

  let checked = 0;
  let problems = 0;
  const maxLen = {};

  for (const service of services) {
    for (const platform of PLATFORMS) {
      for (const audience of service.audiences) {
        const file = path.join(paths.content, service.id, platform, `${audience}.txt`);
        const label = `${service.id}/${platform}/${audience}`;

        if (!fs.existsSync(file)) {
          console.log(`kosong  ${label}`);
          continue;
        }

        const blocks = splitBlocks(fs.readFileSync(file, 'utf8'));
        checked += 1;

        let longest = 0;
        for (const text of blocks) {
          const len = platform === 'x' ? weightedLen(text) : text.length;
          if (len > longest) longest = len;
        }
        maxLen[platform] = Math.max(maxLen[platform] || 0, longest);

        const notes = [];
        if (blocks.length !== 15) {
          notes.push(`blok ${blocks.length}/15`);
          problems += 1;
        }

        const source = sources.get(`${platform}|${norm(service.id)}`);
        if (source) {
          const ref = splitBlocks(fs.readFileSync(source, 'utf8'));
          if (ref.length !== blocks.length) {
            notes.push(`beda jumlah dengan berkas asal (${ref.length})`);
            problems += 1;
          } else {
            const mismatch = ref.findIndex((text, i) => body(text) !== body(blocks[i]));
            if (mismatch >= 0) {
              notes.push(`isi beda di blok ${mismatch + 1}`);
              problems += 1;
            }
          }
        }

        const status = notes.length ? 'cek    ' : 'ok     ';
        console.log(`${status}${label.padEnd(38)} ${String(blocks.length).padStart(2)} blok · maks ${String(longest).padStart(4)} chr${notes.length ? ` · ${notes.join(', ')}` : ''}`);
      }
    }
  }

  console.log(`\n${checked} bagian dicek · ${problems} masalah`);
  console.log(`panjang maksimum: facebook ${maxLen.facebook || 0} · x ${maxLen.x || 0}/280 · threads ${maxLen.threads || 0}/500`);
  if (problems) process.exitCode = 1;
}

main();
