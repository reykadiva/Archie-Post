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

function lastLineIndex(block) {
  const lines = block.split('\n');
  let last = lines.length - 1;
  while (last >= 0 && !lines[last].trim()) last -= 1;
  return last;
}

function hasHashtagLine(block) {
  const lines = block.split('\n');
  const last = lastLineIndex(block);
  return last >= 0 && /^#/.test(lines[last].trim());
}

function rewriteBlock(block, tags) {
  const lines = block.split('\n');
  const last = lastLineIndex(block);
  if (last < 0) return { block, changed: false };
  if (!/^#/.test(lines[last].trim())) return { block, changed: false };

  const changed = lines[last].trim() !== tags;
  lines[last] = tags;
  return { block: lines.join('\n'), changed };
}

function main() {
  const argv = process.argv.slice(2);
  const apply = argv.includes('--apply');
  const names = [];
  const skip = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') continue;
    if (arg === '--skip') {
      skip.push(argv[i + 1]);
      i += 1;
      continue;
    }
    if (!arg.startsWith('--')) names.push(arg);
  }

  const cfg = settings.load();
  const services = ((cfg.services && cfg.services.list) || []).filter(
    (s) => !names.length || names.includes(s.id),
  );

  let files = 0;
  let blocks = 0;

  for (const service of services) {
    if (!service.hashtags) {
      console.log(`${service.id}: belum ada "hashtags" di settings.json, dilewati`);
      continue;
    }

    for (const platform of PLATFORMS) {
      if (skip.includes(platform)) continue;

      for (const audience of service.audiences) {
        const file = path.join(paths.content, service.id, platform, `${audience}.txt`);
        if (!fs.existsSync(file)) continue;

        const list = splitBlocks(fs.readFileSync(file, 'utf8'));
        const result = list.map((block) => rewriteBlock(block, service.hashtags));
        const changed = result.filter((r) => r.changed).length;
        const tagged = list.filter((block) => hasHashtagLine(block)).length;
        const next = result.map((r) => r.block);
        files += 1;
        blocks += next.length;

        const label = `${service.id}/${platform}/${audience}`;
        if (!changed) {
          const note = tagged ? 'sudah sesuai' : 'tanpa baris hashtag, dilewati';
          console.log(`${label.padEnd(38)} ${next.length} blok · ${note}`);
          continue;
        }

        const before = list[0].split('\n').filter((l) => l.trim()).pop();
        console.log(`${label.padEnd(38)} ${changed}/${next.length} blok`);
        if (before && before !== service.hashtags) {
          console.log(`  dari: ${before.slice(0, 90)}${before.length > 90 ? '...' : ''}`);
          console.log(`  jadi: ${service.hashtags.slice(0, 90)}${service.hashtags.length > 90 ? '...' : ''}`);
        }

        if (apply) {
          fs.writeFileSync(file, `${next.join('\n---\n')}\n`, 'utf8');
        }
      }
    }
  }

  console.log(`\n${files} berkas · ${blocks} blok`);
  if (!apply) console.log('mode lihat saja. tambahkan --apply untuk menulis.');
}

if (require.main === module) main();

module.exports = { rewriteBlock, splitBlocks, hasHashtagLine };
