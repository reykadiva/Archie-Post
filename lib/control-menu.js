// Render info daemon dengan tabel rapih untuk panel ARCHIE-POST.bat V2 (menu [7]/[8])
const schedule = require('./schedule');
const services = require('./services');
const stateStore = require('./state');
const time = require('./time');
const settingsLoader = require('./settings');
const fs = require('fs');
const path = require('path');

const LOCK_FILE = path.join(__dirname, '../data/daemon.pid');

// ANSI colors
const C = {
  RESET: '\x1b[0m',
  BOLD: '\x1b[1m',
  GREEN: '\x1b[32m',
  RED: '\x1b[31m',
  YELLOW: '\x1b[33m',
  CYAN: '\x1b[36m',
  GRAY: '\x1b[90m',
};

function readLock() {
  try {
    return JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function isDaemonAlive() {
  const lock = readLock();
  if (!lock || !lock.pid) return { alive: false, pid: null };
  
  try {
    process.kill(lock.pid, 0);
    return { alive: true, pid: lock.pid };
  } catch {
    return { alive: false, pid: null };
  }
}

function pad(str, len, align = 'left') {
  const s = String(str);
  const space = Math.max(0, len - s.length);
  if (align === 'right') return ' '.repeat(space) + s;
  if (align === 'center') {
    const left = Math.floor(space / 2);
    const right = space - left;
    return ' '.repeat(left) + s + ' '.repeat(right);
  }
  return s + ' '.repeat(space);
}

function box(title) {
  const len = 70;
  const inner = pad(title, len - 4, 'center');
  console.log('='.repeat(len));
  console.log(`| ${inner} |`);
  console.log('='.repeat(len));
}

function section(title) {
  console.log('');
  console.log(`${title}`);
  console.log('-'.repeat(70));
}

function statusDaemon() {
  const daemon = isDaemonAlive();
  const config = settingsLoader.load();
  const daemonCfg = config.daemon || {};
  
  section('STATUS DAEMON');
  
  if (daemon.alive) {
    console.log(`  Status           : ${C.GREEN}${C.BOLD}HIDUP${C.RESET} (proses ID: ${daemon.pid})`);
  } else {
    console.log(`  Status           : ${C.RED}MATI${C.RESET} (tidak ada proses)`);
  }
  
  const mode = daemonCfg.headless !== false ? 'tersembunyi (tidak ada jendela)' : 'tampil jendela';
  console.log(`  Mode Chrome      : ${mode}`);
  console.log(`  Batas slot telat : ${C.CYAN}${daemonCfg.graceMinutes || 20} menit${C.RESET} (lebih dari itu ikut aturan kejar)`);
  console.log(`  Aturan kejar     : ${C.CYAN}berapa pun telatnya${C.RESET}, kecuali slot depan <= ${C.CYAN}${schedule.CATCH_UP_NEXT_MIN} menit${C.RESET} lagi`);
  console.log(`  Coba ulang gagal : maksimal ${daemonCfg.retryLimit || 3} kali`);
  console.log(`  Istirahat error  : ${daemonCfg.restMinutes || 120} menit`);
}

function jadwalHariIni() {
  const config = settingsLoader.load();
  const now = Date.now();
  const slot = schedule.at(config, now);
  const rows = schedule.plan(config, now, 24);
  const todayRows = rows.slice(0, 4);
  
  const today = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(now));
  
  section(`JADWAL HARI INI (${today})`);
  
  if (todayRows.length === 0) {
    console.log('  (tidak ada slot hari ini)');
  } else {
    console.log(`  ${pad('Waktu', 8)} ${pad('Layanan', 25)} ${pad('Tipe', 10)}`);
    console.log('  ' + '-'.repeat(50));
    
    for (const row of todayRows) {
      const timeStr = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(row.at));
      
      console.log(`  ${C.CYAN}${pad(timeStr, 8)}${C.RESET} ${pad(row.service.label, 25)} ${pad(row.audience, 10)}`);
    }
  }
  
  console.log('');
  
  if (slot.kind === 'waiting') {
    const nextLabel = `${slot.nextService.label} / ${slot.nextAudience}`;
    const nextTime = schedule.label(slot.nextStart);
    const waitMin = Math.ceil(slot.waitMs / 60000);
    console.log(`  Slot berikutnya  : ${C.BOLD}${nextTime}${C.RESET}`);
    console.log(`  Layanan          : ${nextLabel}`);
    console.log(`  Hitung mundur    : ${C.YELLOW}${waitMin} menit lagi${C.RESET}`);
  } else if (slot.kind === 'slot') {
    const lateMin = Math.floor(slot.lateByMs / 60000);
    console.log(`  Slot aktif       : ${C.GREEN}${slot.service.label} / ${slot.audience}${C.RESET}`);
    console.log(`  Telat            : ${lateMin} menit (batas jalan langsung: ${config.daemon?.graceMinutes || 20} menit)`);
  }
}

function platformAktif() {
  const config = settingsLoader.load();
  const daemonCfg = config.daemon || {};
  const platforms = daemonCfg.platforms || ['facebook', 'x', 'threads'];
  
  section('PLATFORM YANG DIPAKAI');
  
  const fbTypes = daemonCfg.facebookTypes || ['profile'];
  const fbLabel = fbTypes.includes('profile') ? 'Profil Chiro' : fbTypes.join(', ');
  
  const fb = platforms.includes('facebook') ? `${C.GREEN}[AKTIF]${C.RESET}` : `${C.GRAY}[MATI] ${C.RESET}`;
  const x = platforms.includes('x') ? `${C.GREEN}[AKTIF]${C.RESET}` : `${C.GRAY}[MATI] ${C.RESET}`;
  const th = platforms.includes('threads') ? `${C.GREEN}[AKTIF]${C.RESET}` : `${C.GRAY}[MATI] ${C.RESET}`;
  
  console.log(`  ${fb} Facebook   (target: ${fbLabel})`);
  
  if (platforms.includes('x')) {
    console.log(`  ${x} X/Twitter  ${C.YELLOW}(PERINGATAN: akun suspend, matikan dulu)${C.RESET}`);
  } else {
    console.log(`  ${x} X/Twitter`);
  }
  
  console.log(`  ${th} Threads    (topik: ${config.platforms?.threads?.topic || 'zona uang'})`);
  console.log('');
  console.log(`  ${C.GRAY}Untuk ubah: edit settings.json bagian "daemon" -> "platforms"${C.RESET}`);
}

function volumeTarget() {
  const config = settingsLoader.load();
  const list = services.list(config);
  const daemonCfg = config.daemon || {};
  const platforms = daemonCfg.platforms || [];
  
  section('TARGET POSTING');
  
  const slotsPerDay = 4;
  const totalPerDay = slotsPerDay * platforms.length;
  
  console.log(`  ${slotsPerDay} kali posting/hari × ${platforms.length} platform = ${totalPerDay} post total per hari`);
  console.log(`  Setiap platform: ${slotsPerDay} post per hari`);
  console.log(`  Jam istirahat: 23:00 - 08:00 WIB (tidak posting)`);
  console.log('');
  console.log(`  Strategi: jam posting SELALU ACAK setiap hari untuk hindari deteksi bot`);
}

function rotasiKonten() {
  const config = settingsLoader.load();
  const state = stateStore.load();
  const list = services.list(config);
  
  section('VARIASI KONTEN (Sudah Dipakai / Total)');
  
  console.log(`  ${pad('Layanan / Tipe', 40)} ${pad('Sudah', 8)} ${pad('Total', 8)} ${pad('%', 5)}`);
  console.log('  ' + '-'.repeat(65));
  
  for (const service of list) {
    for (const audience of service.audiences) {
      let total = 0;
      let used = 0;
      
      // Hitung file teks per platform
      const platforms = ['facebook', 'x', 'threads'];
      for (const platform of platforms) {
        const keyPrefix = `${platform}|${service.id}/${audience}|`;
        const keys = Object.keys(state.counters || {}).filter(k => k.startsWith(keyPrefix));
        
        if (keys.length > 0) {
          total = Math.max(total, keys.length);
          used = keys.filter(k => state.counters[k] > 0).length;
        }
      }
      
      // Fallback: hitung dari file
      if (total === 0) {
        try {
          // Coba baca dari salah satu platform untuk hitung blok
          const contentPath = path.join(__dirname, `../content/${service.id}/${audience}`);
          const files = fs.readdirSync(contentPath);
          const txtFiles = files.filter(f => f.endsWith('.txt'));
          
          if (txtFiles.length > 0) {
            const content = fs.readFileSync(path.join(contentPath, txtFiles[0]), 'utf8');
            const blocks = content.split('---').filter(b => b.trim().length > 0);
            total = blocks.length;
          } else {
            total = 15;
          }
        } catch {
          total = 15;
        }
      }
      
      const label = `${service.label} / ${audience}`;
      const pct = total > 0 ? Math.round((used / total) * 100) : 0;
      
      console.log(`  ${pad(label, 40)} ${pad(used, 8)} ${pad(total, 8)} ${pad(pct, 5)}`);
    }
  }
  
  console.log('');
  console.log('  Sistem otomatis pilih teks yang paling jarang dipakai');
}

function riwayatPosting(limit = 10) {
  const state = stateStore.load();
  const history = (state.history || []).slice(-limit).reverse();
  
  section(`RIWAYAT ${limit} POST TERAKHIR (WIB)`);
  
  if (history.length === 0) {
    console.log('  (belum ada post yang tercatat)');
    return;
  }
  
  console.log(`  ${pad('Waktu', 18)} ${pad('Platform', 12)} ${pad('Layanan', 22)} ${pad('Status', 14)}`);
  console.log('  ' + '-'.repeat(70));
  
  for (const entry of history) {
    let timeStr = '-';
    if (entry.timestamp || entry.at) {
      try {
        timeStr = time.stamp(entry.timestamp || entry.at);
      } catch {
        timeStr = '-';
      }
    }
    
    const platform = entry.platform || '?';
    const service = entry.service || '?';
    
    let status = entry.status || '?';
    let statusColor = C.RESET;
    
    if (status === 'posted') {
      status = '[OK] terkirim';
      statusColor = C.GREEN;
    } else if (status === 'unverified') {
      status = '[?] belum pasti';
      statusColor = C.YELLOW;
    } else if (status === 'failed') {
      status = '[X] gagal';
      statusColor = C.RED;
    }
    
    console.log(`  ${pad(timeStr, 18)} ${pad(platform, 12)} ${pad(service, 22)} ${statusColor}${pad(status, 14)}${C.RESET}`);
  }
}

function previewJadwal(days = 7) {
  const config = settingsLoader.load();
  const now = Date.now();
  const rows = schedule.plan(config, now, days * 24);
  
  section(`JADWAL ${days} HARI KE DEPAN`);
  
  console.log(`  ${pad('Hari/Tanggal', 16)} ${pad('Waktu', 8)} ${pad('Layanan', 24)} ${pad('Tipe', 10)}`);
  console.log('  ' + '-'.repeat(65));
  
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
    
    const dayLabel = dayStr !== currentDay ? dayStr : '';
    currentDay = dayStr;
    
    console.log(`  ${pad(dayLabel, 16)} ${pad(timeStr, 8)} ${pad(row.service.label, 24)} ${pad(row.audience, 10)}`);
  }
  
  console.log('');
  const platformCount = (config.daemon?.platforms || []).length || 0;
  const totalPosts = rows.length * platformCount;
  console.log(`  Total: ${rows.length} slot x ${platformCount} platform = ${totalPosts} post`);
}

function fullStatus() {
  box('ARCHIE-POST DAEMON CONTROL');
  statusDaemon();
  console.log('');
  console.log(`${C.GRAY}  Tekan Enter untuk lanjut...${C.RESET}`);
}

function fullStatusPage2() {
  box('JADWAL & PLATFORM');
  jadwalHariIni();
  console.log('');
  console.log(`${C.GRAY}  Tekan Enter untuk lanjut...${C.RESET}`);
}

function fullStatusPage3() {
  box('TARGET & PLATFORM');
  platformAktif();
  volumeTarget();
  console.log('');
  console.log(`${C.GRAY}  Tekan Enter untuk lanjut...${C.RESET}`);
}

function fullStatusPage4() {
  box('VARIASI KONTEN');
  rotasiKonten();
}

// CLI usage
const action = process.argv[2];

if (action === 'status') {
  fullStatus();
} else if (action === 'status2') {
  fullStatusPage2();
} else if (action === 'status3') {
  fullStatusPage3();
} else if (action === 'status4') {
  fullStatusPage4();
} else if (action === 'jadwal') {
  const days = parseInt(process.argv[3]) || 7;
  box('JADWAL POSTING');
  previewJadwal(days);
} else if (action === 'riwayat') {
  const limit = parseInt(process.argv[3]) || 20;
  box('RIWAYAT POSTING');
  riwayatPosting(limit);
} else if (action === 'daemon') {
  const daemon = isDaemonAlive();
  console.log(daemon.alive ? `HIDUP (pid ${daemon.pid})` : 'MATI');
} else {
  console.log('Usage: node lib/control-menu.js [status|status2|status3|status4|jadwal|riwayat|daemon]');
  process.exit(1);
}
