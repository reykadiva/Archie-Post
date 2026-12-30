// Preview jadwal acak 30 hari
const schedule = require('../lib/schedule');
const config = require('../settings.json');

const days = parseInt(process.argv[2]) || 30;
const now = Date.now();
const rows = schedule.plan(config, now, days * 24);

console.log(`\nJADWAL ${days} HARI dari ${schedule.label(now)}\n`);

let currentDay = null;

for (const row of rows) {
  const date = new Date(row.at);
  const dayStr = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(date);
  
  const timeStr = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  
  if (dayStr !== currentDay) {
    if (currentDay !== null) console.log('');
    currentDay = dayStr;
  }
  
  const serviceLabel = row.service.label.padEnd(20);
  const audienceLabel = row.audience.padEnd(10);
  
  console.log(`${dayStr}  ${timeStr}  ${serviceLabel} ${audienceLabel}`);
}

console.log(`\n${rows.length} slot × 3 platform = ${rows.length * 3} post total`);
console.log(`Rata: ${Math.round(rows.length / days)} slot/hari = ${Math.round(rows.length * 3 / days)} post/hari`);
console.log(`Per platform: ${Math.round(rows.length / days)} post/hari\n`);
