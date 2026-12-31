// Ringkasan keadaan daemon untuk menu CLI dan flag --status.
// Sengaja tidak memuat modul browser supaya cepat: kunci daemon dibaca langsung dari file.
const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const schedule = require('./schedule');
const time = require('./time');

const LOCK_FILE = path.join(paths.data, 'daemon.pid');
const LOG_FILE = path.join(paths.logs, 'daemon.log');
const LOCK_TTL_MS = 5 * 60000;

function readLock() {
  try {
    return JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function lockState() {
  const lock = readLock();
  if (!lock || !lock.pid) return { running: false, pid: null, heartbeat: null, stale: false };

  let alive = false;
  try {
    process.kill(lock.pid, 0);
    alive = true;
  } catch {
    alive = false;
  }

  const fresh = Date.now() - (lock.heartbeat || 0) < LOCK_TTL_MS;
  return { running: alive && fresh, pid: lock.pid, heartbeat: lock.heartbeat, stale: alive && !fresh };
}

function today(state) {
  const day = time.day();
  return (state.history || []).filter((entry) => time.day(entry.at) === day);
}

function nextSlotAfter(config, fromMs) {
  let cursor = fromMs;
  for (let step = 0; step < 6; step += 1) {
    const slot = schedule.at(config, cursor + 1000);
    if (slot.kind === 'slot') return slot;
    cursor = slot.nextStart;
  }
  return null;
}

function summarize(config, state) {
  const lock = lockState();
  const entries = today(state);
  const counts = { posted: 0, unverified: 0, failed: 0 };
  for (const entry of entries) {
    if (counts[entry.status] === undefined) counts[entry.status] = 0;
    counts[entry.status] += 1;
  }

  const now = Date.now();
  const phase = schedule.at(config, now);
  const upcoming = schedule.nextSlot ? schedule.nextSlot(config, now) : nextSlotAfter(config, now);

  const daemonCfg = config.daemon || {};
  const graceMs = (daemonCfg.graceMinutes || 20) * 60000;
  const last = schedule.lastStarted ? schedule.lastStarted(config, now) : null;
  let catchUp = null;
  if (last) {
    const key = new Date(last.slotStart).toISOString();
    const handled = Boolean(state.daemon && state.daemon.lastSlot === key);
    if (!handled && last.lateByMs > graceMs) {
      const nextInMs = upcoming ? upcoming.at - now : Infinity;
      catchUp = {
        service: last.service,
        audience: last.audience,
        lateMin: Math.round(last.lateByMs / 60000),
        nextInMin: upcoming ? Math.round(nextInMs / 60000) : null,
        willRun: nextInMs > schedule.CATCH_UP_NEXT_MIN * 60000,
      };
    }
  }

  return {
    lock,
    counts,
    total: entries.length,
    last: entries[0] || null,
    phase,
    nextService: upcoming ? upcoming.service : null,
    nextAudience: upcoming ? upcoming.audience : null,
    nextAt: upcoming ? upcoming.at : null,
    minutesToNext: upcoming ? Math.max(0, Math.round((upcoming.at - now) / 60000)) : 0,
    catchUp,
    catchUpNextMin: schedule.CATCH_UP_NEXT_MIN,
  };
}

function logLines(count = 8) {
  if (!fs.existsSync(LOG_FILE)) return [];
  const lines = fs.readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean);
  return lines.slice(-count);
}

module.exports = { lockState, readLock, today, summarize, logLines, LOCK_FILE, LOG_FILE };
