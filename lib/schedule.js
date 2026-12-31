// Ritme posting: 4 slot per hari dengan jam acak seeded per tanggal WIB.
// Metode: seeded PRNG + weighted time windows + anti-collision spacing.
const services = require('./services');
const time = require('./time');
const { dailyPRNG, weightedChoice, randInt } = require('./prng');

// Time windows dengan bobot (human pattern)
const WINDOWS = [
  { start: 8 * 60, end: 11 * 60, weight: 25 },   // 08:00-11:00 Pagi
  { start: 11 * 60, end: 15 * 60, weight: 30 },  // 11:00-15:00 Siang
  { start: 15 * 60, end: 19 * 60, weight: 25 },  // 15:00-19:00 Sore
  { start: 19 * 60, end: 23 * 60, weight: 20 },  // 19:00-23:00 Malam
];

const MIN_GAP_MINUTES = 90;   // Min 1.5 jam antar slot
const MAX_GAP_MINUTES = 300;  // Max 5 jam antar slot
const JITTER_MIN = 5;
const JITTER_MAX = 45;
// Aturan kejar slot terlewat: kalau slot berikutnya datang <= 90 menit dari sekarang,
// slot terlewat dilewati. Kalau > 90 menit, slot terlewat dikejar berapa pun telatnya.
const CATCH_UP_NEXT_MIN = 90;

/**
 * Generate 4 slot time untuk 1 hari (dalam menit sejak 00:00 WIB)
 * @param {Date} date - tanggal WIB
 * @returns {number[]} - array of minutes since midnight, sorted
 */
function generateDailySlots(date) {
  const rng = dailyPRNG(date);
  const slots = [];
  const SAFE_START = 8 * 60;    // 08:00
  const SAFE_END = 23 * 60;      // 23:00
  
  // Generate 4 base times dari weighted windows
  for (let i = 0; i < 4; i += 1) {
    const windowItems = WINDOWS.map(w => ({ value: w, weight: w.weight }));
    const window = weightedChoice(windowItems, rng);
    
    // Base time di dalam window
    const windowSpan = window.end - window.start;
    const baseMinute = window.start + Math.floor(rng() * windowSpan);
    
    // Jitter ±5-25 menit (lebih kecil dari sebelumnya)
    const jitterRange = randInt(5, 25, rng);
    const jitter = jitterRange * (rng() < 0.5 ? -1 : 1);
    let minute = baseMinute + jitter;
    
    // Hard clamp ke safe window
    if (minute < SAFE_START) minute = SAFE_START + randInt(0, 30, rng);
    if (minute >= SAFE_END) minute = SAFE_END - randInt(5, 60, rng);
    
    slots.push(minute);
  }
  
  // Sort dan anti-collision
  slots.sort((a, b) => a - b);
  
  for (let i = 1; i < slots.length; i += 1) {
    const gap = slots[i] - slots[i - 1];
    if (gap < MIN_GAP_MINUTES) {
      // Push slot ke depan
      slots[i] = slots[i - 1] + MIN_GAP_MINUTES + randInt(5, 20, rng);
    }
  }
  
  // Final clamp semua slot
  for (let i = 0; i < slots.length; i += 1) {
    if (slots[i] < SAFE_START) slots[i] = SAFE_START + i * 15;
    if (slots[i] >= SAFE_END) slots[i] = SAFE_END - (slots.length - i) * 15;
  }
  
  return slots;
}

/**
 * Konversi tanggal UTC ke WIB date (tanpa waktu)
 * @param {number} epochMs 
 * @returns {Date}
 */
function toWibDate(epochMs) {
  const wibStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(epochMs));
  
  const [year, month, day] = wibStr.split('-').map(Number);
  const d = new Date(year, month - 1, day);
  return d;
}

/**
 * Hitung jam:menit WIB dari epochMs
 * @param {number} epochMs 
 * @returns {{ hour: number, minute: number }}
 */
function wibTime(epochMs) {
  const wibStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(epochMs));
  
  const [hour, minute] = wibStr.split(':').map(Number);
  return { hour, minute };
}

/**
 * Konversi WIB date + menit ke epoch UTC ms
 * @param {Date} wibDate 
 * @param {number} minutesSinceMidnight 
 * @returns {number}
 */
function wibToEpoch(wibDate, minutesSinceMidnight) {
  const year = wibDate.getFullYear();
  const month = wibDate.getMonth();
  const day = wibDate.getDate();
  const hour = Math.floor(minutesSinceMidnight / 60);
  const minute = minutesSinceMidnight % 60;
  
  // WIB = UTC+7, jadi WIB 08:00 = UTC 01:00
  // Date.UTC membuat UTC timestamp
  const utcMs = Date.UTC(year, month, day, hour - 7, minute, 0);
  
  return utcMs;
}

/**
 * Cari slot aktif atau berikutnya untuk waktu tertentu
 * @param {*} config 
 * @param {number} epochMs 
 */
function at(config, epochMs) {
  const list = services.list(config);
  const wibDate = toWibDate(epochMs);
  const slots = generateDailySlots(wibDate);
  const currentTime = wibTime(epochMs);
  const currentMinute = currentTime.hour * 60 + currentTime.minute;
  
  // Cari slot yang sedang aktif atau baru lewat
  let matchedSlotIndex = -1;
  let slotStart = 0;
  
  for (let i = 0; i < slots.length; i += 1) {
    const slotMinute = slots[i];
    const slotEpoch = wibToEpoch(wibDate, slotMinute);
    
    if (epochMs >= slotEpoch) {
      matchedSlotIndex = i;
      slotStart = slotEpoch;
    } else {
      break;
    }
  }
  
  // Kalau masih dalam slot (belum lewat grace)
  if (matchedSlotIndex >= 0) {
    const service = list[matchedSlotIndex];
    const lateByMs = epochMs - slotStart;
    const graceMs = (config.daemon?.graceMinutes || 20) * 60000;
    
    if (lateByMs <= graceMs) {
      return {
        kind: 'slot',
        slotIndex: matchedSlotIndex,
        service,
        audience: services.audienceFor(service, Math.floor(wibDate.getTime() / 86400000)),
        slotStart,
        lateByMs,
      };
    }
  }
  
  // Cari slot berikutnya
  let nextSlotIndex = matchedSlotIndex + 1;
  let nextDate = wibDate;
  let nextSlots = slots;
  
  if (nextSlotIndex >= slots.length) {
    // Besok
    nextDate = new Date(wibDate);
    nextDate.setDate(nextDate.getDate() + 1);
    nextSlots = generateDailySlots(nextDate);
    nextSlotIndex = 0;
  }
  
  const nextSlotMinute = nextSlots[nextSlotIndex];
  const nextStart = wibToEpoch(nextDate, nextSlotMinute);
  const nextService = list[nextSlotIndex];
  
  return {
    kind: 'waiting',
    slotIndex: null,
    service: null,
    audience: null,
    nextSlotIndex,
    nextService,
    nextAudience: services.audienceFor(nextService, Math.floor(nextDate.getTime() / 86400000)),
    nextStart,
    waitMs: nextStart - epochMs,
  };
}

function label(epochMs) {
  return time.stamp(new Date(epochMs).toISOString());
}

/**
 * Buat rencana N hari ke depan
 * @param {*} config 
 * @param {number} fromMs 
 * @param {number} hours 
 */
function plan(config, fromMs, hours) {
  const list = services.list(config);
  const end = fromMs + hours * 3600000;
  const rows = [];
  
  let currentDate = toWibDate(fromMs);
  const endDate = toWibDate(end);
  
  while (currentDate <= endDate) {
    const slots = generateDailySlots(currentDate);
    const dayIndex = Math.floor(currentDate.getTime() / 86400000);
    
    for (let i = 0; i < slots.length; i += 1) {
      const slotEpoch = wibToEpoch(currentDate, slots[i]);
      if (slotEpoch < fromMs || slotEpoch >= end) continue;
      
      const service = list[i];
      rows.push({
        at: slotEpoch,
        slotIndex: i,
        service,
        audience: services.audienceFor(service, dayIndex),
      });
    }
    
    currentDate = new Date(currentDate);
    currentDate.setDate(currentDate.getDate() + 1);
  }
  
  return rows;
}

/**
 * Slot paling akhir yang sudah mulai (slotStart <= epochMs) pada hari WIB tersebut.
 * Dipakai untuk mengejar slot yang terlewat. Mengembalikan null sebelum slot pertama hari ini.
 * @param {*} config
 * @param {number} epochMs
 */
function lastStarted(config, epochMs) {
  const list = services.list(config);
  const wibDate = toWibDate(epochMs);
  const slots = generateDailySlots(wibDate);
  let matched = -1;
  for (let i = 0; i < slots.length; i += 1) {
    if (wibToEpoch(wibDate, slots[i]) <= epochMs) matched = i;
    else break;
  }
  if (matched < 0) return null;

  const slotStart = wibToEpoch(wibDate, slots[matched]);
  const service = list[matched];
  return {
    kind: 'slot',
    slotIndex: matched,
    service,
    audience: services.audienceFor(service, Math.floor(wibDate.getTime() / 86400000)),
    slotStart,
    lateByMs: epochMs - slotStart,
  };
}

/**
 * Slot berikutnya yang benar-benar di masa depan (at > epochMs), paling lambat 3 hari ke depan.
 * @param {*} config
 * @param {number} epochMs
 * @returns {{ at: number, slotIndex: number, service: any, audience: string } | null}
 */
function nextSlot(config, epochMs) {
  const list = services.list(config);
  const base = toWibDate(epochMs);
  for (let d = 0; d < 3; d += 1) {
    const date = new Date(base);
    date.setDate(date.getDate() + d);
    const dayIndex = Math.floor(date.getTime() / 86400000);
    const slots = generateDailySlots(date);
    for (let i = 0; i < slots.length; i += 1) {
      const at = wibToEpoch(date, slots[i]);
      if (at > epochMs) {
        return { at, slotIndex: i, service: list[i], audience: services.audienceFor(list[i], dayIndex) };
      }
    }
  }
  return null;
}

module.exports = { at, plan, label, generateDailySlots, toWibDate, lastStarted, nextSlot, CATCH_UP_NEXT_MIN };
