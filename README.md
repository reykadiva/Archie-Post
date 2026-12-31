<div align="center">
  <img src="docs/banner.png" alt="Archie-Post — ArkPrem Auto-Posting Console" width="100%">
</div>

<p align="center">
  <img alt="Node.js >=20" src="https://img.shields.io/badge/Node.js-%E2%89%A520-3c873a?logo=node.js&logoColor=white">
  <img alt="Puppeteer Core" src="https://img.shields.io/badge/Puppeteer%20Core-24-00b4d8?logo=puppeteer&logoColor=white">
  <img alt="Platform" src="https://img.shields.io/badge/Platform-Facebook%20%C2%B7%20Threads%20%C2%B7%20X-1877f2">
  <img alt="Windows" src="https://img.shields.io/badge/Windows%20Task%20Scheduler-0078d4?logo=windows&logoColor=white">
  <img alt="Bahasa" src="https://img.shields.io/badge/Bahasa-Indonesia-e11d48">
</p>

**Archie-Post** adalah konsol posting otomatis multi-platform untuk **ArkPrem** ([arkprem.web.id](https://arkprem.web.id)): daemon 24 jam yang menulis posting ke **Facebook**, **Threads**, dan **X** memakai browser Chrome sendiri (via [Puppeteer Core](https://pptr.dev/)), dengan **jadwal harian yang diacak** supaya tidak terlihat seperti bot, **rotasi konten anti-repetisi**, dan **panel kontrol berbahasa Indonesia**.

> ✅ **X aktif kembali** memakai akun baru **@ArchieSolution**. Kalau suatu saat sesi X habis, jalankan `node tools/login-x-robust.js --assist` untuk login ulang (selesaikan OTP/captcha di jendela kalau muncul).

---

## ✨ Fitur Utama

| Fitur | Detail |
| --- | --- |
| 🎲 **Jadwal acak anti-deteksi** | 4 slot/hari (termasuk akhir pekan), jam berbeda setiap hari, deterministik per tanggal, jendela berbobot 08:00–23:00 WIB, jeda minimum 90 menit, jitter ±5–25 menit. **Bukan** interval tetap. |
| 🧩 **3 platform, 1 profil Chrome** | Facebook (Profil pribadi; grup tersedia di mode manual), Threads (topic `zona uang` wajib + verifikasi chip), X (akun `@ArchieSolution`). Sesi persisten di `profiles/chrome` — tidak perlu login ulang. |
| 📝 **225 blok konten** | 4 layanan × 15 variasi per layanan/platform/audiens. Rotasi memilih teks yang **paling jarang dipakai**, audiens `reseller` ⇄ `buyer` bergantian harian. |
| ⚙️ **Headless daemon + Task Scheduler** | Jalan saat login Windows, restart otomatis 3×, lock pid anti-dobel, heartbeat 5 menit, tanpa jendela cmd. |
| 🖥️ **Kontrol 1 klik (V2)** | `ARCHIE-POST.bat`: hero ARCHIE + logo, animasi loading, cek akun, posting manual, plus 4 halaman status, jadwal 7 hari, riwayat 20 post, start/stop/restart daemon, toggle platform. |
| 🛡️ **Aman & manusiawi** | Slot telat ≤ 50 menit langsung jalan; slot terlewat dikejar berapa pun lamanya selama slot berikutnya masih > 90 menit lagi (kalau ≤ 90 menit, slot terlewat dilewati). Retry 3×, istirahat 120 menit saat platform error, delay ketik diacak. |
| 🖼️ **Audit visual** | Screenshot sebelum/sesudah tiap post di `diagnostics/`. |

---

## 🧠 Cara Kerja

![Arsitektur Archie-Post](docs/architecture.png)

```
content/<layanan>/<platform>/<audiens>.txt  ─┐
images/<layanan>/                            ─┼─▶  Runner ─▶ Adapter Platform ─▶ Post terverifikasi
                                               │        (facebook · threads · x)        │
lib/schedule.js + lib/prng.js ─▶ daemon.js ───┘                                         ▼
    (4 slot acak/hari)     (tunggu slot, runSlot)                             data/state.json · logs · diagnostics
```

| Modul | Peran |
| --- | --- |
| `daemon.js` | Loop utama: lock pid, tunggu slot, jalankan `runSlot`, reload state, heartbeat, retry & cooldown. |
| `lib/schedule.js` + `lib/prng.js` | Generate 4 slot acak per tanggal WIB (seeded PRNG + weighted window + anti-collision). |
| `lib/runner.js` + `lib/postflow.js` | Orkestrasi satu post: pilih teks, buka Chrome, isi caption, upload gambar, verifikasi, simpan state. |
| `lib/platforms/*.js` | Selector & alur spesifik per platform (Facebook, Threads, X). |
| `lib/rotate.js` + `lib/content.js` + `lib/services.js` | Rotasi teks paling jarang dipakai dan bank konten. |
| `lib/control-menu.js` + `lib/platform-setting.js` | Render status/jadwal/riwayat dan toggle platform (dipanggil dari panel `ARCHIE-POST.bat` V2). |
| `start.js` + `lib/boot.js` + `lib/batch.js` | Panel V2: hero + animasi loading + cek akun, kontrol daemon, dan posting manual interaktif (pilih platform/target, template promosi + gambar, audiens). |

---

## ⏰ Jadwal Anti-Deteksi

Daemon **tidak** memakai interval tetap. Setiap hari, `lib/schedule.js` membangkitkan 4 waktu posting dari seed yang diturunkan tanggal itu, jadi dua hari tidak pernah sama persis dan tidak ada pola berulang yang gampang dideteksi.

**Algoritma:**

1. **Seed** = 8 byte pertama `SHA-256(YYYY-M-D + "archie-anti-detect")` → integer 32-bit.
2. **PRNG** = [Mulberry32](https://en.wikipedia.org/wiki/Mulberry32) (seed di atas).
3. **4 slot** dipilih dari 4 jendela waktu berbobot, lalu diacak lagi dengan jitter **±5–25 menit**.
4. **Anti-collision**: antar-slot dijaga **minimal 90 menit** dan maksimal 5 jam.
5. **Clamp** akhir ke jendela aman **08:00–23:00 WIB** (23:00–08:00 = jam istirahat, tidak posting).

| Jendela | Waktu WIB | Bobot |
| --- | --- | --- |
| Pagi | 08:00 – 11:00 | 25% |
| Siang | 11:00 – 15:00 | 30% |
| Sore | 15:00 – 19:00 | 25% |
| Malam | 19:00 – 23:00 | 20% |

Volume **tetap 4 slot per hari, termasuk akhir pekan** (tidak dikurangi). Aturan slot terlewat (misal laptop mati/tidur atau daemon baru nyala):

1. **Telat ≤ `daemon.graceMinutes` (50 menit)** → slot dijalankan seperti biasa.
2. **Telat > 50 menit** → lihat slot jadwal berikutnya:
   - Slot berikutnya datang **dalam 1 jam 30 menit (≤ 90 menit)** → slot yang terlewat **dilewati** (tidak ditumpuk dengan slot berikutnya).
   - Slot berikutnya **tidak ada dalam 1 jam 30 menit (> 90 menit)** → slot yang terlewat **dikejar dan diposting berapa pun lamanya keterlambatan**.
3. Slot yang sudah diproses (tercatat di `state.daemon.lastSlot`) tidak diulang.

Angka 90 menit adalah konstanta `CATCH_UP_NEXT_MIN` di `lib/schedule.js`; log daemon mencatat alasannya (`dikejar (slot berikutnya N menit lagi)` / `dilewati: slot berikutnya N menit lagi (<= 90)`).

![Jadwal 7 hari](docs/screenshots/kontrol-7hari.png)

---

## 📦 Layanan & Rotasi Konten

Empat layanan berjalan berurutan mengikuti urutan slot (posisi 1–4), masing-masing dengan gambar dan set hashtag sendiri.

| Layanan | Audiens | Variasi | Gambar |
| --- | --- | --- | --- |
| **Aplikasi Premium** | `reseller` ⇄ `buyer` (bergantian harian) | 15 × platform | `images/aplikasi-premium/` |
| **Top Up Game** | `umum` | 15 × platform | `images/topup-game/` |
| **Bot WA & Telegram** | `umum` | 15 × platform | `images/bot-wa-telegram/` |
| **Sosmed Booster** | `umum` | 15 × platform | `images/sosmed-booster/` |

<table align="center">
  <tr>
    <td align="center"><img src="images/aplikasi-premium/01-homepage.jpg" width="340"></td>
    <td align="center"><img src="images/topup-game/01-topup-game.jpg" width="340"></td>
  </tr>
  <tr>
    <td align="center"><em>Aplikasi Premium</em></td>
    <td align="center"><em>Top Up Game</em></td>
  </tr>
  <tr>
    <td align="center"><img src="images/bot-wa-telegram/01-bot-wa-telegram.jpg" width="340"></td>
    <td align="center"><img src="images/sosmed-booster/01-sosmed-booster.jpg" width="340"></td>
  </tr>
  <tr>
    <td align="center"><em>Bot WA &amp; Telegram</em></td>
    <td align="center"><em>Sosmed Booster</em></td>
  </tr>
</table>

Setiap file konten berisi **15 blok** teks (dipisah `---`). Saat posting, rotasi memilih blok dengan hitungan pemakaian **paling rendah**, sehingga semua variasi terpakai merata sebelum berulang. Batas karakter: X 280, Threads 500, Facebook 1300.

---

## 🖥️ Mode Daemon

Mode utama Archie-Post adalah **daemon latar belakang**. Ia bangun sendiri tiap slot, posting ke semua platform aktif, lalu tidur sampai slot berikutnya.

- **Autostart**: Windows Task Scheduler `\ArchiePost-Daemon` menjalankan `tools\daemon-start.vbs` saat login (jendela disembunyikan total, semua output ke `logs\daemon.log`).
- **Restart otomatis**: 3× dengan jeda 2 menit; tanpa batas waktu eksekusi (`ExecutionTimeLimit: PT0S`); tetap jalan saat pakai baterai.
- **Anti-dobel**: lock `data\daemon.pid` + heartbeat 5 menit mencegah dua daemon menulis slot yang sama.
- **Cooldown**: kalau platform membalas error internal (`UPLOAD`, `FB_QUERY`), platform itu diistirahatkan `daemon.restMinutes` (120 menit).

| Kunci `settings.json` → `daemon` | Arti | Default |
| --- | --- | --- |
| `headless` | Chrome jalan tanpa jendela | `true` |
| `graceMinutes` | Batas slot masih dianggap on-time; lewat dari ini slot terlewat ikut aturan kejar (≤ 90 menit ke slot depan = dilewati, > 90 menit = dikejar) | `50` |
| `platforms` | Platform yang dipakai daemon | `["facebook","threads","x"]` |
| `facebookTypes` | Jenis target FB (`["profile"]` = hanya profil) | `["profile"]` |
| `retryLimit` | Percobaan ulang per platform | `3` |
| `restMinutes` | Istirahat platform saat error internal | `120` |

---

## 🎛️ Panel Kontrol — ARCHIE-POST.bat V2

`ARCHIE-POST.bat` adalah satu-satunya pintu masuk — klik dua kali, pilih angka, selesai. Panel V2 memakai hero brand **ARCHIE** + logo, animasi loading, dan pengecekan akun (Chrome, konten, gambar template, kredensial `.env`, riwayat hari ini, sesi platform) seperti konsol manual lama, lalu menampilkan menu sederhana berbahasa Indonesia, berwarna, dan dipaginasi.

```
[1] Post              pilih platform (multi-select), template promosi + gambar, lalu kirim
[2] Cek + login       buka Chrome, cek sesi, login otomatis kalau habis
[3] Statistik         pemakaian teks per platform
[4] Riwayat           20 post terakhir
[5] Cek gambar        gambar template tiap layanan + default
[6] Settings          path settings.json
[7] Status daemon     4 halaman: daemon, jadwal hari ini, target & platform, variasi konten
[8] Jadwal 7 hari     preview posting seminggu
[9] Kontrol daemon    nyalakan / matikan / restart daemon
[P] Setting platform  aktif/nonaktif Facebook, X, Threads
[0] Keluar            daemon tetap berjalan di latar belakang
```

Menu `[7]` menampilkan 4 halaman status lengkap (daemon, jadwal hari ini, target & platform, variasi konten). Menu `[9]` berisi aksi daemon: `[1]` nyalakan, `[2]` matikan, `[3]` restart, `[0]` kembali. Sebelum mematikan, panel memverifikasi bahwa PID di `data/daemon.pid` benar-benar proses `daemon.js`; PID asing tidak disentuh. Menyalakan daemon saat sudah aktif tidak menjalankan proses kedua.

Perubahan platform lewat `[P]` langsung ditulis ke `settings.json` dan berlaku setelah daemon di-restart (`[9]` → `[3]`). Keluar lewat `[0]` tidak mematikan daemon.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/kontrol-jadwal.png" width="460"></td>
    <td align="center"><img src="docs/screenshots/kontrol-platform.png" width="460"></td>
  </tr>
</table>

---

## 🕹️ Mode Manual

Untuk posting manual (misal ke grup Facebook yang tidak dipakai daemon), buka `ARCHIE-POST.bat` lalu pilih `[1] Post` (atau jalankan `npm start`). Alurnya interaktif:

1. **Pilih platform** — checklist multi-select (spasi = centang, `a` = semua, Enter = lanjut). Facebook boleh lebih dari satu target.
2. **Pilih target Facebook** (hanya kalau Facebook dicentang) — profil/grup yang dikehendaki.
3. **Pilih template promosi** — 4 layanan: Aplikasi Premium, Top Up Game, Bot WA & Telegram, Sosmed Booster. Daftar menampilkan audiens dan nama file gambar masing-masing; gambar yang dipakai adalah isi `images/<layanan>/` milik template itu (`services.imageFiles`).
4. **Pilih audiens** milik template tersebut (misal Aplikasi Premium: `reseller` / `buyer`; layanan lain: `umum`).
5. Teks otomatis (rotasi paling jarang, per `layanan/audiens`) → **layar review** menampilkan layanan, teks #, jumlah + nama gambar yang akan dikirim → preview HTML di browser (caption + chip topic + gambar persis) → pilih mode **jendela / headless** → `Enter` untuk Post. Semua post berjalan berurutan dalam satu jendela Chrome.

Posting manual memakai gambar dari template promosi yang dipilih (`images/<layanan>/`), sama seperti daemon. `imageSets.default` (`images/template/01-homepage.jpg`) tinggal cadangan untuk job lama yang tidak membawa daftar gambar.

**Uji cepat tanpa menu** (untuk debugging):

```bash
node tools/auto.js --platform threads --service topup-game --headless
node tools/auto.js --platform facebook --target 0
node tools/auto.js --login threads
```

Flag `start.js`: `--no-anim`, `--no-boot`, `--boot-only`, `--recheck-session`, `--plan`, `--menu-preview`, `--status`.

---

## 🚀 Instalasi

**Prasyarat:** Windows 10/11, [Node.js](https://nodejs.org/) ≥ 20 (diuji pada v26.12.1), Google Chrome, dan akun Facebook/Threads/X yang sudah login.

```bash
git clone https://github.com/reykadiva/Archie-Post.git
cd Archie-Post
npm install
```

1. **Isi kredensial.** Salin `.env.example` → `.env`, isi `X_EMAIL`, `FB_EMAIL`, `THREADS_EMAIL` + password. File `.env` **tidak ikut commit**.
2. **Sesuaikan `settings.json`.** Pastikan `browser.executablePath` menunjuk Chrome kamu dan `platforms.facebook.targets` berisi target yang dipakai.
3. **Login sekali.** `node tools/login-window.js facebook` (dan `threads`), selesaikan OTP/captcha di jendela yang terbuka. Sesi menempel di `profiles/chrome`.
4. **Verifikasi.** `npm run check`, lalu `npm run daemon:dry` untuk melihat rencana 24 jam.
5. **Daftarkan autostart** (sekali):

```powershell
$root = "C:\Archie-Bot\Archie-Post"
$action  = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$root\tools\daemon-start.vbs`""
$trigger = New-ScheduledTaskTrigger -AtLogOn
$setting = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "ArchiePost-Daemon" -Action $action -Trigger $trigger -Settings $setting -Force
```

6. **Mulai.** Jalankan `ARCHIE-POST.bat` → `[9]` → `[1]` (atau `schtasks /Run /TN "ArchiePost-Daemon"`).

---

## 📁 Struktur Folder

```
Archie-Post/
├─ daemon.js                 # loop utama daemon (jadwal → runSlot → state)
├─ start.js                  # panel V2 interaktif (brand, boot, kontrol daemon, posting manual)
├─ ARCHIE-POST.bat           # peluncur panel kontrol V2 (hero + logo, animasi, cek akun)
├─ settings.json             # konfigurasi (platform, layanan, daemon)
├─ content/                  # bank teks: <layanan>/<platform>/<audiens>.txt (15 blok)
├─ images/                   # 1 gambar per layanan (+ archive)
├─ lib/                      # logika inti (schedule, prng, runner, postflow, platform...)
├─ tools/                    # utilitas & pengujian (auto.js, import, probe, readme-assets)
├─ data/                     # state.json (rotasi, riwayat) + daemon.pid   [dilewati git]
├─ logs/                     # daemon.log, hasil audit                     [dilewati git]
├─ diagnostics/              # screenshot pre/post                         [dilewati git]
├─ profiles/                 # sesi Chrome persisten                       [dilewati git]
└─ docs/                     # aset visual README (banner, arsitektur, screenshot)
```

---

## ⚙️ Konfigurasi

Semua pengaturan ada di `settings.json` (kecuali kredensial yang tetap di `.env`).

| Bagian | Kunci penting | Arti |
| --- | --- | --- |
| `browser` | `executablePath`, `windowWidth/Height`, `keepOpenOnError` | Chrome, ukuran viewport (1440×900), tahan buka saat error. |
| `posting` | `confirmBeforePost`, `openPreview`, `typeDelayMs/lineDelayMs` | Konfirmasi sebelum Post, preview HTML, delay ketik diacak. |
| `platforms` | `facebook.targets`, `threads.topic/topicRequired`, `x` | Target FB, topic Threads (`zona uang`, wajib), status X. |
| `services` | `list[]`, `slotMinutes`, `anchorHour` | 4 layanan, durasi slot & jam patokan. |
| `daemon` | `headless`, `graceMinutes`, `platforms`, `retryLimit`, `restMinutes` | Perilaku daemon (tabel di atas). |

`.env` (tidak di-commit):

```
X_EMAIL=           FB_EMAIL=           THREADS_EMAIL=
X_PASSWORD=        FB_PASSWORD=        THREADS_PASSWORD=
```

---

## 🔧 Perintah Berguna

| Perintah | Fungsi |
| --- | --- |
| `node daemon.js --dry --hours 24` | Lihat rencana 24 jam, tanpa posting. |
| `node daemon.js` | Mulai bekerja (headless). |
| `npm run check` | Cek isi konten, rotasi, gambar, Chrome (tanpa browser). |
| `npm run plan` | Simulasi rotasi teks. |
| `node lib/control-menu.js status` | 4 halaman status (juga `status2`, `status3`, `status4`, `jadwal 7`, `riwayat 20`). |
| `node tools/test-panel.js` | Uji panel V2 tanpa menyentuh daemon (menu diantrikan lewat `readline-sync`). |
| `node lib/platform-setting.js toggle threads` | Aktif/nonaktif platform. |
| `node tools/import-content.js --dir <folder> --apply` | Impor teks baru ke bank konten. |
| `node tools/test-schedule.js` | Uji urutan slot, cooldown, pergantian reseller/buyer. |
| `node tools/test-catchup.js` | Uji aturan slot terlewat: on-time, telat ≤ 50 menit, kejar > 90 menit, lewati ≤ 90 menit, batas persis 90 menit, slot yang sudah diproses. |
| `node tools/test-retry.js` | Uji kebijakan ulang saat post gagal. |

---

## 🛠️ Troubleshooting

| Gejala | Penyebab & Solusi |
| --- | --- |
| `Profil Chrome Archie sedang dipakai proses lain` | Ada Chrome/jendela lain memakai `profiles/chrome`. Tutup semua jendela itu, lalu jalankan lagi. |
| Daemon mati setelah selesai satu slot | Cek `logs/daemon.log` baris `daemon berhenti: ...`. Verifikasi sintaks `node --check daemon.js`. |
| Slot yang terlewat tidak jalan | Slot terlewat dilewati kalau slot berikutnya ≤ 90 menit lagi, atau slot sudah tercatat diproses. Kalau slot berikutnya > 90 menit lagi, slot terlewat dikejar otomatis. Lihat log `logs/daemon.log` (`dikejar` / `dilewati: slot berikutnya ...`). |
| Topic Threads gagal dipasang | Topic wajib (`topicRequired: true`). Set `false` kalau mau posting tanpa topic, atau cek selector di `lib/platforms/threads.js`. |
| X tidak bisa login / kredensial ditolak | Sesi X habis atau akun dibatasi. Login ulang: `node tools/login-x-robust.js --assist`. Kalau akun kena batas platform, nonaktifkan via menu `[P]`. |
| Gambar tidak ter-upload | Folder `images/<layanan>/` kosong → layanan dilewati. Taruh gambar, lalu `npm run check`. |

---

## 🔒 Keamanan & Privasi

Archie-Post memakai **akun dan Chrome kamu sendiri**, bukan API platform. Yang masuk repo hanyalah kode, konten, dan konfigurasi non-rahasia:

- **Dilewati git** (`.gitignore`): `node_modules/`, `profiles/` (sesi/cookie), `.env` (kredensial), `data/`, `logs/`, `diagnostics/`, `tools/*.png`.
- **Yang dikomit**: kode, `settings.json` (konfigurasi — tidak berisi kata sandi), `content/`, `images/`, `.env.example`, `docs/`.

> Jangan pernah menyalin isi `.env` atau `profiles/` ke repo atau membagikannya. `settings.json` memuat URL grup/profil Facebook — sesuaikan sebelum fork.

---

## 🧾 Kredit

Dibangun untuk **[ArkPrem](https://arkprem.web.id)** — layanan digital & top up game (21 game, 1812 paket, otomatis 24 jam). Konsol ini dirawat sebagai proyek internal dan ditulis berbahasa Indonesia.

Aset visual README dibuat ulang dari template di `tools/readme-assets/` (banner, arsitektur, screenshot terminal, dan crop posting) — jalankan `node tools/readme-assets/build.js` untuk membangunkannya kembali.

© 2026 ArkPrem · Archie-Post v1.0.0
