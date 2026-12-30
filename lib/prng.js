// Seeded PRNG untuk jadwal anti-pattern
// Mulberry32 - simple, fast, high-quality

const crypto = require('crypto');

/**
 * Mulberry32 PRNG
 * @param {number} seed 
 */
function mulberry32(seed) {
  return function() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/**
 * Generate seed dari tanggal
 * @param {Date} date 
 * @param {string} [extra] - suffix tambahan untuk variasi
 * @returns {number}
 */
function dateSeed(date, extra = '') {
  const str = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}${extra}`;
  const hash = crypto.createHash('sha256').update(str + 'archie-anti-detect').digest('hex');
  // Ambil 8 karakter pertama sebagai uint32
  return parseInt(hash.slice(0, 8), 16);
}

/**
 * Buat PRNG seeded untuk hari tertentu
 * @param {Date} date 
 * @param {string} [extra]
 * @returns {() => number} - fungsi yang return 0..1
 */
function dailyPRNG(date, extra = '') {
  const seed = dateSeed(date, extra);
  return mulberry32(seed);
}

/**
 * Pilih dari weighted items
 * @param {Array<{value: any, weight: number}>} items 
 * @param {() => number} rng 
 */
function weightedChoice(items, rng) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let pick = rng() * total;
  
  for (const item of items) {
    pick -= item.weight;
    if (pick <= 0) return item.value;
  }
  
  return items[items.length - 1].value;
}

/**
 * Random integer dalam range
 * @param {number} min 
 * @param {number} max 
 * @param {() => number} rng 
 */
function randInt(min, max, rng) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

module.exports = {
  mulberry32,
  dateSeed,
  dailyPRNG,
  weightedChoice,
  randInt
};
