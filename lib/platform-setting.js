// Setting platform interactive untuk panel ARCHIE-POST.bat V2 (menu [P])
const fs = require('fs');
const path = require('path');
const settingsPath = path.join(__dirname, '../settings.json');

function loadSettings() {
  return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
}

function saveSettings(config) {
  fs.writeFileSync(settingsPath, JSON.stringify(config, null, 2), 'utf8');
}

function main() {
  const config = loadSettings();
  const daemonCfg = config.daemon || {};
  const currentPlatforms = daemonCfg.platforms || ['facebook', 'x', 'threads'];
  
  console.log('');
  console.log('======================================================================');
  console.log('|                      SETTING PLATFORM AKTIF                        |');
  console.log('======================================================================');
  console.log('');
  console.log('  Platform yang tersedia:');
  console.log('');
  console.log(`  [1] Facebook   - ${currentPlatforms.includes('facebook') ? 'AKTIF' : 'MATI'}`);
  console.log(`  [2] X/Twitter  - ${currentPlatforms.includes('x') ? 'AKTIF (SUSPEND, matikan!)' : 'MATI'}`);
  console.log(`  [3] Threads    - ${currentPlatforms.includes('threads') ? 'AKTIF' : 'MATI'}`);
  console.log('');
  console.log('  Pilih platform untuk TOGGLE (aktif/mati):');
  console.log('  Ketik angka 1, 2, atau 3, lalu Enter');
  console.log('  Ketik S untuk simpan dan keluar');
  console.log('  Ketik Q untuk batal');
  console.log('');
  console.log('  Platform aktif sekarang: ' + currentPlatforms.join(', '));
  console.log('');
}

// Mode non-interaktif: tampilkan saja
if (process.argv[2] === 'show') {
  main();
  process.exit(0);
}

// Mode toggle: ubah satu platform
if (process.argv[2] === 'toggle') {
  const platform = process.argv[3]; // facebook, x, threads
  const config = loadSettings();
  const daemonCfg = config.daemon || {};
  let platforms = daemonCfg.platforms || ['facebook', 'x', 'threads'];
  
  if (platforms.includes(platform)) {
    platforms = platforms.filter(p => p !== platform);
    console.log(`Platform ${platform} dimatikan`);
  } else {
    platforms.push(platform);
    console.log(`Platform ${platform} diaktifkan`);
  }
  
  config.daemon.platforms = platforms;
  saveSettings(config);
  console.log(`Tersimpan: ${platforms.join(', ')}`);
  process.exit(0);
}

console.log('Usage: node lib/platform-setting.js [show|toggle facebook|x|threads]');
process.exit(1);
