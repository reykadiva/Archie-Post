const fs = require('fs');
const assert = require('assert');
const daemon = require('../daemon');

const LOCK = daemon.LOCK_FILE;
const saved = fs.existsSync(LOCK) ? fs.readFileSync(LOCK, 'utf8') : null;

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
  console.log(`ok   ${name}`);
}

try {
  fs.rmSync(LOCK, { force: true });

  ok('daemon pertama dapat kunci', () => {
    const lock = daemon.acquireLock();
    assert.strictEqual(lock.ok, true);
    assert.strictEqual(daemon.readLock().pid, process.pid);
  });

  ok('daemon kedua ditolak', () => {
    const lock = daemon.acquireLock();
    assert.strictEqual(lock.ok, false);
    assert.strictEqual(lock.pid, process.pid);
  });

  ok('pid mati tidak memblokir', () => {
    fs.writeFileSync(LOCK, JSON.stringify({ pid: 999999, heartbeat: Date.now() }), 'utf8');
    const lock = daemon.acquireLock();
    assert.strictEqual(lock.ok, true);
    assert.strictEqual(daemon.readLock().pid, process.pid);
  });

  ok('pid hidup tapi detak basi tetap diambil alih', () => {
    fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, heartbeat: Date.now() - daemon.LOCK_TTL_MS - 60000 }), 'utf8');
    const lock = daemon.acquireLock();
    assert.strictEqual(lock.ok, true);
  });
} finally {
  process.emit('exit', 0);
  if (saved === null) fs.rmSync(LOCK, { force: true });
  else fs.writeFileSync(LOCK, saved, 'utf8');
}

console.log(`\n${pass}/4 lolos\nLOCK OK`);
