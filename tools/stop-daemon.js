const fs = require('fs');
const path = require('path');
const paths = require('../lib/paths');

const LOCK = path.join(paths.data, 'daemon.pid');

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function main() {
  if (!fs.existsSync(LOCK)) {
    console.log('Daemon tidak sedang jalan (tidak ada kunci proses).');
    return;
  }

  let pid = null;
  try {
    pid = JSON.parse(fs.readFileSync(LOCK, 'utf8')).pid;
  } catch {
    pid = Number.parseInt(fs.readFileSync(LOCK, 'utf8'), 10);
  }

  if (!pid || !alive(pid)) {
    fs.rmSync(LOCK, { force: true });
    console.log('Daemon memang sudah mati. Sisa kunci proses sudah dibersihkan.');
    return;
  }

  try {
    process.kill(pid);
  } catch (err) {
    console.log(`Gagal menghentikan PID ${pid}: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  for (let i = 0; i < 20; i += 1) {
    if (!alive(pid)) break;
    const until = Date.now() + 250;
    while (Date.now() < until) {
      // tunggu sebentar tanpa dependency
    }
  }

  if (alive(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // biarkan
    }
  }

  fs.rmSync(LOCK, { force: true });
  console.log(`Daemon PID ${pid} dihentikan.`);
  console.log('Jadwal tidak akan jalan sampai daemon dinyalakan lagi');
  console.log('(otomatis nyala lagi saat login Windows berikutnya).');
}

main();
