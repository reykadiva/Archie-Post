const assert = require('assert');
const settingsLoader = require('../lib/settings');
const schedule = require('../lib/schedule');
const services = require('../lib/services');

const config = settingsLoader.load();
const MIN = 60000;
const ANCHOR = schedule.ANCHOR_MS;

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
  console.log(`ok   ${name}`);
}

const at = (minutes) => schedule.at(config, ANCHOR + minutes * MIN);
const list = services.list(config);

ok('4 layanan, slot 60 menit, cooldown 180 menit', () => {
  assert.strictEqual(list.length, 4);
  const cfg = schedule.configOf(config);
  assert.strictEqual(cfg.slotMinutes, 60);
  assert.strictEqual(cfg.cooldownMinutes, 180);
  assert.strictEqual(cfg.cycleMs, 420 * MIN);
});

ok('anchor 07:00 WIB mulai dari layanan pertama', () => {
  const slot = at(0);
  assert.strictEqual(slot.kind, 'slot');
  assert.strictEqual(slot.service.id, 'aplikasi-premium');
  assert.strictEqual(slot.audience, 'reseller');
  assert.strictEqual(schedule.label(slot.slotStart).slice(11, 16), '07:00');
});

ok('urutan slot: aplikasi, topup, bot, sosmed', () => {
  assert.deepStrictEqual(
    [0, 60, 120, 180].map((m) => at(m).service.id),
    ['aplikasi-premium', 'topup-game', 'bot-wa-telegram', 'sosmed-booster'],
  );
});

ok('cooldown 3 jam setelah slot keempat', () => {
  const slot = at(240);
  assert.strictEqual(slot.kind, 'cooldown');
  assert.strictEqual(slot.nextStart, ANCHOR + 420 * MIN);
  assert.strictEqual(at(300).kind, 'cooldown');
  assert.strictEqual(at(419).kind, 'cooldown');
});

ok('siklus berikutnya ganti ke buyer', () => {
  const slot = at(420);
  assert.strictEqual(slot.kind, 'slot');
  assert.strictEqual(slot.cycleIndex, 1);
  assert.strictEqual(slot.audience, 'buyer');
  assert.strictEqual(at(840).audience, 'reseller');
  assert.strictEqual(at(1260).audience, 'buyer');
});

ok('layanan lain tetap pakai set umum', () => {
  assert.strictEqual(at(480).audience, 'umum');
  assert.strictEqual(at(540).audience, 'umum');
});

ok('slot yang telat terdeteksi', () => {
  const slot = at(100);
  assert.strictEqual(slot.slotIndex, 1);
  assert.strictEqual(slot.lateByMs, 40 * MIN);
});

ok('rencana 24 jam berisi 15 slot dan 3 cooldown', () => {
  const rows = schedule.plan(config, ANCHOR, 24);
  const slots = rows.filter((row) => !row.cooldown);
  const cooldowns = rows.filter((row) => row.cooldown);
  assert.strictEqual(slots.length, 15);
  assert.strictEqual(cooldowns.length, 3);
  assert.strictEqual(new Set(slots.map((row) => row.service.id)).size, 4);
});

console.log(`\n${pass}/8 lolos\nSCHEDULE OK`);
