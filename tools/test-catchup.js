// Uji aturan kejar slot terlewat (daemonDecision + schedule.lastStarted/nextSlot).
// Tidak menyentuh daemon yang sedang jalan, hanya logika murni.
const assert = require('assert');

const schedule = require('../lib/schedule');
const daemon = require('../daemon');
const settings = require('../lib/settings');

const config = settings.load();
const GRACE_MIN = config.daemon?.graceMinutes || 20;
const MIN = 60000;
const list = require('../lib/services').list(config);

function wibEpoch(date, minutes) {
  const y = date.getFullYear();
  const mo = date.getMonth();
  const d = date.getDate();
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return Date.UTC(y, mo, d, hh - 7, mm, 0);
}

function slotsFor(wibDate) {
  return schedule.generateDailySlots(wibDate);
}

function findCases() {
  let runCase = null;
  let skipCase = null;
  for (let day = 1; day <= 40 && (!runCase || !skipCase); day += 1) {
    const probe = new Date(Date.UTC(2027, 0, day, 0, 0) - 7 * 3600000);
    const date = schedule.toWibDate(probe.getTime());
    const slots = slotsFor(date);
    for (let i = 0; i < slots.length - 1; i += 1) {
      const gap = slots[i + 1] - slots[i];
      if (!runCase && gap >= 150) {
        runCase = { date, slotIndex: i, nowMin: slots[i] + (gap - 100) };
      }
      if (!skipCase && gap <= 120) {
        skipCase = { date, slotIndex: i, nowMin: slots[i] + (gap - 30) };
      }
    }
  }
  return { runCase, skipCase };
}

function decisionAt(date, nowMin, state) {
  const now = wibEpoch(date, nowMin);
  const st = { ...(state || {}), daemon: { lastSlot: state && state.lastSlot ? state.lastSlot : null } };
  return { now, decision: daemon.daemonDecision(config, now, st, { graceMinutes: GRACE_MIN }) };
}

const results = [];
function check(name, fn) {
  fn();
  results.push(true);
  console.log(`ok   ${name}`);
}

check('lastStarted/nextSlot konsisten dengan slot hari itu', () => {
  const { runCase } = findCases();
  assert.ok(runCase, 'tidak menemukan kasus run');
  const { date, slotIndex, nowMin } = runCase;
  const now = wibEpoch(date, nowMin);
  const last = schedule.lastStarted(config, now);
  assert.strictEqual(last.slotIndex, slotIndex);
  assert.strictEqual(last.lateByMs > GRACE_MIN * MIN, true);
  const next = schedule.nextSlot(config, now);
  assert.ok(next.at > now);
  assert.strictEqual(next.slotIndex, slotIndex + 1);
});

check('slot on-time (5 menit telat) -> run', () => {
  const { runCase } = findCases();
  const { date, slotIndex } = runCase;
  const slots = slotsFor(date);
  const { decision } = decisionAt(date, slots[slotIndex] + 5, {});
  assert.strictEqual(decision.action, 'run');
  assert.strictEqual(decision.slot.service.id, list[slotIndex].id);
  assert.ok(decision.key);
});

check('slot telat 49 menit (<= grace 50) -> run', () => {
  const { runCase } = findCases();
  const { date, slotIndex } = runCase;
  const slots = slotsFor(date);
  const { decision } = decisionAt(date, slots[slotIndex] + 49, {});
  assert.strictEqual(decision.action, 'run');
});

check('slot terlewat panjang & slot depan > 90 menit -> dikejar (run)', () => {
  const { runCase } = findCases();
  const { date, nowMin, slotIndex } = runCase;
  const { decision } = decisionAt(date, nowMin, {});
  assert.strictEqual(decision.action, 'run');
  assert.ok(decision.lateMin > GRACE_MIN, `lateMin=${decision.lateMin}`);
  assert.ok(decision.nextInMin > schedule.CATCH_UP_NEXT_MIN, `nextInMin=${decision.nextInMin}`);
  assert.strictEqual(decision.slot.service.id, list[slotIndex].id);
});

check('slot terlewat & slot depan <= 90 menit -> dilewati (skip)', () => {
  const { skipCase } = findCases();
  assert.ok(skipCase, 'tidak menemukan kasus skip');
  const { date, nowMin, slotIndex } = skipCase;
  const { decision } = decisionAt(date, nowMin, {});
  assert.strictEqual(decision.action, 'skip');
  assert.ok(decision.lateMin > GRACE_MIN, `lateMin=${decision.lateMin}`);
  assert.ok(decision.nextInMin <= schedule.CATCH_UP_NEXT_MIN, `nextInMin=${decision.nextInMin}`);
  assert.strictEqual(decision.slot.service.id, list[slotIndex].id);
});

check('slot yang sudah pernah diproses -> wait', () => {
  const { runCase } = findCases();
  const { date, slotIndex } = runCase;
  const slots = slotsFor(date);
  const key = new Date(wibEpoch(date, slots[slotIndex])).toISOString();
  const { decision } = decisionAt(date, slots[slotIndex] + 5, { lastSlot: key });
  assert.strictEqual(decision.action, 'wait');
});

check('sebelum slot pertama hari ini -> wait', () => {
  const probe = new Date(Date.UTC(2027, 0, 3, 1, 0) - 7 * 3600000); // 01:00 WIB
  const date = schedule.toWibDate(probe.getTime());
  const first = slotsFor(date)[0];
  const { decision } = decisionAt(date, Math.max(0, first - 120), {});
  assert.strictEqual(decision.action, 'wait');
});

check('batas persis 90 menit -> skip, 90 menit + 1 ms -> run', () => {
  const { runCase } = findCases();
  const { date, slotIndex } = runCase;
  const slots = slotsFor(date);
  const base = wibEpoch(date, slots[slotIndex] + 200); // telat 200 menit, jauh di atas grace

  const origNext = schedule.nextSlot;
  const origLast = schedule.lastStarted;
  try {
    schedule.nextSlot = () => ({ at: base + schedule.CATCH_UP_NEXT_MIN * MIN, service: list[1], audience: 'umum' });
    schedule.lastStarted = () => ({
      kind: 'slot',
      slotIndex,
      service: list[slotIndex],
      audience: 'umum',
      slotStart: base - 200 * MIN,
      lateByMs: 200 * MIN,
    });
    const st = { daemon: { lastSlot: null } };
    assert.strictEqual(daemon.daemonDecision(config, base, st, { graceMinutes: GRACE_MIN }).action, 'skip');
    schedule.nextSlot = () => ({ at: base + schedule.CATCH_UP_NEXT_MIN * MIN + 1, service: list[1], audience: 'umum' });
    assert.strictEqual(daemon.daemonDecision(config, base, st, { graceMinutes: GRACE_MIN }).action, 'run');
  } finally {
    schedule.nextSlot = origNext;
    schedule.lastStarted = origLast;
  }
});

console.log(`\n${results.length}/${results.length} lolos`);
process.exitCode = results.every(Boolean) ? 0 : 1;
