# Cara kirim konten baru

Taruh 1 berkas per layanan di folder ini, namanya harus sama dengan `id` layanan di `settings.json`:

- `topup-game.txt`
- `bot-wa-telegram.txt`
- `sosmed-booster.txt`

## Format di dalam berkas

```
## facebook
<15 blok teks, dipisah baris --->

## x
<15 blok teks>

## threads
<15 blok teks>
```

Aturan:

- tiap teks dipisah satu baris berisi `---` saja
- urutan bagian bebas, tapi harus ada 3 bagian: `facebook`, `x`, `threads`
- baris yang diawali `//` diabaikan, jadi contoh aman ditinggal di dalam berkas
- satu baris kosong di dalam teks tetap dipertahankan (jadi paragraf tetap kebaca)

## Batas karakter

| platform | batas | catatan |
| --- | --- | --- |
| x | 280 | URL dihitung 23 karakter, emoji 2 |
| threads | 500 | |
| facebook | 1300 | disarankan, di atas itu kena "Lihat selengkapnya" |

## Cek sebelum kirim ke gw

```
node tools/import-content.js topup-game
```

hasilnya kaya gini:

```
Top Up Game (topup-game)
  facebook             15/15 blok  ok
  x                    12/15 blok  perlu dicek
    kelebihan karakter: 3 (301), 9 (288) (batas 280)
  threads              15/15 blok  ok
```

kalau udah `ok` semua, simpan ke struktur akhir:

```
node tools/import-content.js topup-game --apply
```

tanpa nama layanan = cek semua sekaligus.
