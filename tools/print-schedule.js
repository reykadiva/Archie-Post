// Cetak jadwal lengkap 24 jam dalam WIB.
// Pakai: node tools/print-schedule.js            (mulai 07:00 WIB hari ini)
//        node tools/print-schedule.js 2026-12-15 (tanggal lain)
const schedule = require('../lib/schedule');
const settings = require('../lib/settings');
const services = require('../lib/services');
const time = require('../lib/time');

const config = settings.load();
const platforms = (config.daemon && config.daemon.platforms) || ['facebook', 'x', 'threads'];

const day = process.argv[2] || time.day();
const [year, month, date] = day.split('-').map(Number);
if (!year || !month || !date) {
  console.log('format tanggal: YYYY-MM-DD');
  process.exitCode = 1;
  return;
}

// 07:00 WIB = 00:00 UTC
const dayStart = day ? Date.UTC(year, month - 1, date, 0, 0, 0) : Date.now();
const first = schedule.at(config, dayStart);
const boundary = first.kind === 'slot' ? first.slotStart : first.nextStart;
const rows = schedule.plan(config, boundary, 24);

console.log(`JADWAL 24 JAM dari ${schedule.label(boundary).slice(0, 16)} WIB`);
console.log('');

let slots = 0;
for (const row of rows) {
  if (row.cooldown) {
    console.log(`           -- cooldown ${row.durationMs / 60000} menit --`);
    continue;
  }
  slots += 1;
  const images = services.imageFiles(row.service);
  const image = images.length ? 'gambar ok' : 'GAMBAR BELUM ADA';
  console.log(
    `${schedule.label(row.at).slice(0, 16)}  ${row.service.label.padEnd(20)} ${row.audience.padEnd(9)} ${platforms.join(' + ')}  ${image}`,
  );
}

console.log('');
console.log(`${slots} slot x ${platforms.length} platform = ${slots * platforms.length} post per hari`);

const now = Date.now();
const current = schedule.at(config, now);
console.log('');
console.log(`sekarang   : ${schedule.label(now).slice(0, 16)} WIB`);
if (current.kind === 'cooldown') {
  console.log(`posisi     : cooldown, slot berikut ${schedule.label(current.nextStart).slice(0, 16)}`);
} else {
  console.log(`posisi     : slot ${current.service.label} / ${current.audience}`);
  console.log(`berikutnya : ${schedule.label(current.nextStart).slice(0, 16)}`);
}
