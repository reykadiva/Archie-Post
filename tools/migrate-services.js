const fs = require('fs');
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');

const PLATFORMS = ['facebook', 'x', 'threads'];
const LEGACY_SERVICE = 'aplikasi-premium';

function main() {
  const apply = process.argv.includes('--apply');
  const cfg = settings.load();
  const service = ((cfg.services && cfg.services.list) || []).find((s) => s.id === LEGACY_SERVICE);

  if (!service) {
    console.log(`layanan ${LEGACY_SERVICE} tidak ada di settings.json`);
    process.exitCode = 1;
    return;
  }

  const moves = [];
  for (const platform of PLATFORMS) {
    for (const audience of service.audiences) {
      const from = path.join(paths.content, platform, `${audience}.txt`);
      const to = path.join(paths.content, service.id, platform, `${audience}.txt`);
      if (fs.existsSync(from)) moves.push({ from, to });
      else if (fs.existsSync(to)) moves.push({ from: null, to, already: true });
    }
  }

  console.log('berkas konten');
  for (const move of moves) {
    if (move.already) {
      console.log(`  sudah  ${path.relative(paths.ROOT, move.to)}`);
      continue;
    }
    console.log(`  pindah ${path.relative(paths.ROOT, move.from)} -> ${path.relative(paths.ROOT, move.to)}`);
  }

  const stateFile = paths.stateFile;
  let state = null;
  let renamed = 0;
  let untouched = 0;

  if (fs.existsSync(stateFile)) {
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const usage = state.usage || {};
    const nextUsage = {};

    for (const [key, value] of Object.entries(usage)) {
      const parts = key.split('|');
      if (parts.length === 3 && !parts[1].includes('/')) {
        nextUsage[`${parts[0]}|${LEGACY_SERVICE}/${parts[1]}|${parts[2]}`] = value;
        renamed += 1;
      } else {
        nextUsage[key] = value;
        untouched += 1;
      }
    }

    state.usage = nextUsage;
    console.log('\nkunci rotasi');
    console.log(`  ${renamed} kunci diberi awalan ${LEGACY_SERVICE}|, ${untouched} kunci dibiarkan`);
    const sample = Object.keys(nextUsage).slice(0, 2);
    sample.forEach((key) => console.log(`  contoh: ${key}`));
  } else {
    console.log('\nkunci rotasi: data/state.json belum ada, tidak ada yang dipindah');
  }

  if (!apply) {
    console.log('\nmode lihat saja. tambahkan --apply untuk menjalankan.');
    return;
  }

  for (const move of moves) {
    if (!move.from) continue;
    fs.mkdirSync(path.dirname(move.to), { recursive: true });
    fs.rmSync(move.to, { force: true });
    fs.renameSync(move.from, move.to);
  }

  for (const platform of PLATFORMS) {
    const dir = path.join(paths.content, platform);
    if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
  }

  if (state) {
    const backup = stateFile.replace('.json', `.backup-${Date.now()}.json`);
    fs.copyFileSync(stateFile, backup);
    const tmp = `${stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, stateFile);
    console.log(`\ncadangan state: ${path.relative(paths.ROOT, backup)}`);
  }

  console.log('selesai.');
}

main();
