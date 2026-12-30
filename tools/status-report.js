// Laporan status untuk dibaca manusia: dipakai STATUS-ARCHIE.bat.
// Tidak membuka browser, tidak menyentuh postingan.
const fs = require('fs');
const path = require('path');
const paths = require('../lib/paths');
const settings = require('../lib/settings');
const stateStore = require('../lib/state');
const schedule = require('../lib/schedule');
const services = require('../lib/services');
const statusLib = require('../lib/status');
const time = require('../lib/time');

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  ok: '\x1b[32m',
  warn: '\x1b[33m',
  bad: '\x1b[31m',
  info: '\x1b[36m',
};

const WIDTH = 60;

function line(char = '=') {
  console.log(C.dim + char.repeat(WIDTH) + C.reset);
}

function head(title) {
  console.log('');
  console.log(C.bold + title + C.reset);
}

function row(label, value, tone = null) {
  const color = tone ? C[tone] : '';
  console.log(`  ${label.padEnd(15, '.')} ${color}${value}${tone ? C.reset : ''}`);
}

function clock(iso) {
  return time.stamp(iso).slice(11, 16);
}

function humanMinutes(minutes) {
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} jam ${rest} menit` : `${hours} jam`;
}

function contentProgress(config, state) {
  const rows = [];
  for (const service of services.list(config)) {
    for (const audience of service.audiences) {
      let used = 0;
      let total = 0;
      for (const platform of ['facebook', 'x', 'threads']) {
        const loaded = require('../lib/content').load(platform, services.spec(service, audience));
        total += loaded.blocks.length;
        for (const block of loaded.blocks) {
          if (stateStore.countOf(state, platform, services.spec(service, audience), block.id) > 0) used += 1;
        }
      }
      if (total) rows.push({ label: `${service.id} / ${audience}`, used, total });
    }
  }
  return rows;
}

function imageRows(config) {
  return services.list(config).map((service) => {
    const files = services.imageFiles(service);
    if (!files.length) return { label: service.id, value: 'BELUM ADA GAMBAR', tone: 'bad' };
    const names = files.map((file) => path.basename(file)).join(', ');
    const size = Math.round(fs.statSync(files[0]).size / 1024);
    return { label: service.id, value: `${names} (${size} KB)` };
  });
}

function main() {
  const config = settings.load();
  const state = stateStore.load();
  const summary = statusLib.summarize(config, state);
  const daemonCfg = config.daemon || {};
  const platforms = daemonCfg.platforms || ['facebook', 'x', 'threads'];

  line();
  console.log(`${C.bold}  ARCHIE-POST${C.reset} ${C.dim}- laporan status${C.reset}`);
  console.log(`  ${time.stamp(new Date()).slice(0, 16)} WIB`);
  line();

  head('DAEMON');
  if (summary.lock.running) {
    row('status', `HIDUP (pid ${summary.lock.pid})`, 'ok');
  } else if (summary.lock.stale) {
    row('status', `tidak merespon (pid ${summary.lock.pid} sisa)`, 'warn');
    row('artinya', 'prosesnya mati, tapi file kuncinya ketinggalan');
  } else {
    row('status', 'TIDAK JALAN', 'bad');
    row('nyalakan', 'jalankan DAEMON-ARCHIE.bat atau login ulang Windows', 'warn');
  }
  row('mode chrome', daemonCfg.headless === false ? 'jendela terlihat' : 'headless (tanpa jendela)', daemonCfg.headless === false ? 'warn' : 'ok');
  row('platform', platforms.join(', '));
  row('kalau gagal', `ulang ${daemonCfg.retryLimit || 3}x, lalu lanjut slot berikutnya`);

  head('JADWAL');
  const cycle = schedule.configOf(config);
  const now = Date.now();
  if (summary.phase.kind === 'cooldown') {
    row('sekarang', `cooldown, sisa ${humanMinutes(Math.round(summary.phase.cooldownLeftMs / 60000))}`, 'warn');
  } else {
    row('sekarang', `slot ${summary.phase.service.label} / ${summary.phase.audience}`, 'info');
    row('mulai', `${clock(new Date(summary.phase.slotStart).toISOString())} (telat ${humanMinutes(Math.round(summary.phase.lateByMs / 60000))})`);
  }
  if (summary.nextService) {
    row(
      'berikutnya',
      `${clock(new Date(summary.nextAt).toISOString())} - ${summary.nextService.label} / ${summary.nextAudience}`,
      'info',
    );
    row('hitung mundur', humanMinutes(summary.minutesToNext));
  }
  row('siklus', `${cycle.list.length} slot x ${cycle.slotMinutes} menit + ${cycle.cooldownMinutes} menit cooldown`);
  row('putaran ke', String(summary.phase.cycleIndex));

  head('HARI INI (WIB)');
  const counts = summary.counts;
  const perPlatform = {};
  for (const entry of statusLib.today(state)) {
    perPlatform[entry.platform] = (perPlatform[entry.platform] || 0) + 1;
  }
  row('total post', String(summary.total));
  row('terkirim', String(counts.posted || 0), 'ok');
  row('belum pasti', String(counts.unverified || 0), (counts.unverified || 0) ? 'warn' : null);
  row('gagal', String(counts.failed || 0), (counts.failed || 0) ? 'bad' : null);
  if (Object.keys(perPlatform).length) {
    row('per platform', Object.entries(perPlatform).map(([key, value]) => `${key} ${value}`).join(' · '));
  }
  if (summary.last) {
    const where = summary.last.service ? `${summary.last.platform}/${summary.last.service}` : summary.last.platform;
    row('terakhir', `${clock(summary.last.at)} ${where} #${summary.last.textId} ${summary.last.status}`);
  } else {
    row('terakhir', 'belum ada post hari ini');
  }

  head('KALAU ADA PLATFORM DIISTIRAHATKAN');
  const rest = (state.daemon && state.daemon.platformRest) || {};
  const active = Object.entries(rest).filter(([, until]) => until > now);
  if (!active.length) {
    row('kondisi', 'tidak ada, semua platform dipakai', 'ok');
  } else {
    for (const [platform, until] of active) {
      row(platform, `istirahat sampai ${clock(new Date(until).toISOString())}`, 'warn');
    }
    row('sebabnya', 'platform membalas error sendiri (bukan salah kita)');
  }

  head('PROGRES TEKS');
  for (const item of contentProgress(config, state)) {
    row(item.label, `${item.used}/${item.total} teks sudah dipakai`);
  }

  head('GAMBAR PER LAYANAN');
  for (const item of imageRows(config)) row(item.label, item.value, item.tone);

  head('5 LOG TERAKHIR');
  const tail = statusLib.logLines(5);
  if (!tail.length) console.log('  (belum ada log)');
  for (const entry of tail) console.log(`  ${C.dim}${entry}${C.reset}`);

  head('BERKAS');
  row('log', statusLib.LOG_FILE);
  row('data', paths.stateFile);

  head('PERINTAH YANG SERING DIPAKAI');
  console.log('  npm run login     login manual sekali, jendela terlihat (untuk captcha)');
  console.log('  ARCHIE-POST.bat   menu manual: post sendiri, riwayat, statistik');
  console.log('  MATIKAN-ARCHIE.bat  hentikan daemon');
  console.log('  npm run daemon:dry  lihat urutan jadwal tanpa posting');
  line();
  console.log('');
}

main();
