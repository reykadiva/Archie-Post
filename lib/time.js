const TIME_ZONE = 'Asia/Jakarta';

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function toParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const map = {};
  for (const part of formatter.formatToParts(date)) map[part.type] = part.value;
  return map;
}

// "2026-12-07 03:53:57" dalam WIB, dipakai untuk semua tampilan ke Jack.
function stamp(value) {
  const p = toParts(value);
  if (!p) return '-';
  const hour = p.hour === '24' ? '00' : p.hour;
  return `${p.year}-${p.month}-${p.day} ${hour}:${p.minute}:${p.second}`;
}

// Tanggal WIB saja, untuk menghitung "hari ini".
function day(value = new Date()) {
  const p = toParts(value);
  if (!p) return '';
  return `${p.year}-${p.month}-${p.day}`;
}

module.exports = { TIME_ZONE, stamp, day };
