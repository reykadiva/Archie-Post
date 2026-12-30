#!/usr/bin/env node
const path = require('path');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const script = path.join(__dirname, 'optimize-images.ps1');

if (args.length === 0 || args.includes('--help')) {
  console.log('Pakai: node lib/image-tool.js <sumber> <output.jpg> [quality]');
  console.log('Contoh: node lib/image-tool.js "C:\\shots\\promo.png" "images\\template\\03-promo.jpg" 92');
  process.exit(args.length === 0 ? 1 : 0);
}

const [source, out, quality] = args;
if (!source || !out) {
  console.error('Sumber dan output wajib diisi');
  process.exit(1);
}

execFileSync(
  'powershell',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Source', source, '-Out', out, '-Quality', quality || '93'],
  { stdio: 'inherit' }
);
