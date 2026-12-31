// Uji panel V2 tanpa menyentuh daemon: jawaban menu diantrikan lewat readline-sync.
// Jalankan: node tools/test-panel.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const readlineSync = require(path.join(ROOT, 'node_modules', 'readline-sync'));

const queue = [];
readlineSync.question = (prompt) => {
  const answer = queue.length ? queue.shift() : '';
  return answer;
};

process.argv = [process.argv[0], path.join(ROOT, 'start.js'), '--no-boot', '--no-anim'];
const start = require(path.join(ROOT, 'start.js'));
const settingsLoader = require(path.join(ROOT, 'lib', 'settings'));
const stateStore = require(path.join(ROOT, 'lib', 'state'));
const statusLib = require(path.join(ROOT, 'lib', 'status'));

const lines = [];
const write = process.stdout.write.bind(process.stdout);
const log = (text = '') => write(`${text}\n`);
process.stdout.write = (chunk) => {
  lines.push(String(chunk));
  return true;
};

async function run() {
  const before = statusLib.lockState();
  log(`daemon sebelum: ${before.running ? `hidup pid ${before.pid}` : 'mati'}`);

  // Alur menu utama: [5] Cek gambar, [P] Setting platform lalu Q, [9] Kontrol daemon
  // lalu [1] Nyalakan (aman: daemon sudah hidup -> tidak memanggil schtasks), [0] keluar.
  queue.push('5', '', 'p', 'q', '9', '1', '', '0', '0');
  await start.main();

  // 4 halaman status lengkap.
  const config = settingsLoader.load();
  const state = stateStore.load();
  queue.push('', '', '', '');
  start.showFullStatus(config, state);

  // Jadwal 7 hari.
  queue.push('');
  start.showSchedule(config, state);

  // Penjaga salah-pid: pid proses uji ini bukan daemon -> wajib mismatch dan tidak dibunuh.
  const guard = start.killDaemonPid({ pid: process.pid });
  assert.strictEqual(guard.mismatch, true, 'pid non-daemon harus terdeteksi mismatch');
  assert.strictEqual(guard.killed, false, 'pid non-daemon tidak boleh dibunuh');

  const after = statusLib.lockState();
  assert.strictEqual(after.running, true, 'daemon harus tetap hidup setelah uji panel');
  assert.strictEqual(after.pid, before.pid, 'pid daemon tidak boleh berubah');

  const text = lines.join('');
  assert.ok(text.includes('GAMBAR TEMPLATE'), 'menu 5 harus menampilkan gambar template');
  assert.ok(text.includes('SETTING PLATFORM AKTIF'), 'menu P harus menampilkan setting platform');
  assert.ok(text.includes('KONTROL DAEMON'), 'menu 9 harus menampilkan submenu kontrol daemon');
  assert.ok(text.includes('daemon sudah aktif'), 'nyalakan daemon saat hidup harus no-op');
  assert.ok(text.includes('Sampai jumpa'), 'menu 0 harus keluar dengan rapi');

  log(`daemon sesudah: ${after.running ? `hidup pid ${after.pid}` : 'mati'}`);
  log('PANEL TEST OK');
}

run().catch((err) => {
  process.stdout.write = write;
  log(`PANEL TEST GAGAL: ${err.message}`);
  process.exitCode = 1;
});
