# MoneyFlow Web

Versi web dari aplikasi mobile **MoneyFlow** (Expo): buku kas pribadi berbahasa Indonesia yang seluruh datanya tersimpan lokal di browser. Dibangun sebagai SPA React + TypeScript dengan Vite dan dapat dipasang sebagai PWA (offline-ready).

Tidak ada akun, server, atau sinkronisasi cloud. Database SQLite berjalan di browser melalui `sql.js` (WASM) dan snapshot-nya disimpan ke IndexedDB.

## Demo langsung

**https://xvferz.github.io/moneyflow-web/**

Data yang Anda buat di demo tersimpan lokal di browser masing-masing (tidak dikirim ke mana pun). Untuk mencoba fitur impor/ekspor, buka bagian **Dompet & Data**.

## Fitur

- **Beranda** — ringkasan pemasukan/pengeluaran bulan ini, kartu **Safe-to-Spend Harian** (sisa saldo yang aman dibelanjakan setelah tagihan rutin dan target tabungan jatuh tempo), pencarian, filter transaksi, dan daftar transaksi per tanggal.
- **Catat Cepat** — dua mode:
  - *Teks cepat*: tulis satu baris seperti `kopi 25rb tunai #kerja` atau `transfer 200rb bca ke gopay admin 2500`, lalu lihat pratinjau hasil parsing sebelum menyimpan.
  - *Ketuk Cepat*: form lengkap untuk pemasukan, pengeluaran, transfer (dengan biaya admin), dan penyesuaian saldo, termasuk edit dan hapus transaksi.
- **Laporan** — rasio pengeluaran terhadap pemasukan, insight mingguan otomatis (perbandingan dengan rata-rata 4 minggu sebelumnya, tanpa AI/cloud), grafik arus kas 6 bulan, dan pengeluaran per kategori.
- **Anggaran & Rutin** — anggaran mingguan/bulanan dengan progres pemakaian, target tabungan, serta transaksi rutin berulang. Jadwal yang jatuh tempo memunculkan pengingat di dalam aplikasi (toast saat memuat + banner yang bisa ditutup).
- **Dompet & Data** — kelola dompet dan kategori (termasuk arsip/hapus aman), ekspor cadangan, impor dari MoneyFlow Mobile, muat data contoh, dan reset data.
- **Tampilan** — 5 palet warna (Hutan, Laut, Bata, Senja, Grafit), mode terang/gelap, sidebar di desktop (≥1024px), bottom navigation + tombol Catat Cepat di mobile.
- **Kunci PIN** — PIN 4–6 digit di-hash dengan SHA-256 + salt acak melalui Web Crypto API.
- **PWA** — dapat dipasang di perangkat dan tetap berfungsi offline setelah kunjungan pertama.

## Ekspor & Impor

| Format | Ekspor | Impor |
| --- | --- | --- |
| `.xlsx` | 4 sheet: `Transaksi`, `Ringkasan`, `Anggaran_Target`, `Master_Data` | Ya |
| `.csv` | UTF-8 dengan BOM, kolom sama dengan sheet `Transaksi` | Ya |
| `.json` | Payload lengkap seluruh tabel + `app_meta` | Ya |
| `.pdf` | — | Dilewati dengan pesan yang jelas |

Alur impor (**Impor dari MoneyFlow Mobile**):

1. File dibaca dan direncanakan dulu; **pratinjau** menampilkan jumlah data baru, duplikat, dan peringatan sebelum apa pun diubah.
2. UUID transaksi yang sudah ada dilewati; data yang sudah ada tidak pernah ditimpa.
3. Dompet/kategori dengan nama yang sama digunakan ulang, bukan diduplikasi.
4. Konfirmasi menerapkan seluruh rencana dalam **satu transaksi database** (atomik) — gagal di tengah berarti tidak ada yang berubah.

Tombol **Muat Data Contoh** mengisi dompet, transaksi, anggaran, target tabungan, dan transaksi rutin realistis (hanya berjalan saat diklik). **Hapus Semua Data** mengembalikan database ke kondisi awal (satu dompet Tunai, kategori bawaan, tanpa transaksi).

## Perbedaan dengan versi mobile

| Aspek | Mobile (Expo) | Web |
| --- | --- | --- |
| Database | `expo-sqlite` | `sql.js` (SQLite WASM) + snapshot IndexedDB |
| Kunci aplikasi | PIN + biometrik perangkat | PIN (SHA-256 + salt, Web Crypto); tanpa biometrik |
| Pengingat rutin | Notifikasi lokal | Toast + banner di dalam aplikasi (tanpa notifikasi latar belakang) |
| Navigasi | Bottom tabs + FAB | Bottom tabs + FAB di mobile, sidebar di desktop |
| Ekspor file | File system + share sheet | Unduhan browser (Blob) |

Skema database dan API repositori dipertahankan kompatibel dengan versi mobile; lihat [`docs/schema-mobile.md`](docs/schema-mobile.md).

## Menjalankan

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
npm run dev        # server pengembangan Vite
npm run build      # cek tipe + build produksi ke dist/
npm run preview    # pratinjau hasil build
npm run typecheck  # tsc --noEmit
npm test           # unit & integration test (Vitest)
```

Build menghasilkan situs statis di `dist/` yang dapat di-host di layanan statis apa pun. Service worker dan manifest dibuat otomatis oleh `vite-plugin-pwa`.

### Deploy ke GitHub Pages

Push ke branch `main` otomatis menjalankan workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml): `npm ci`, `npm test`, build dengan `VITE_BASE=/moneyflow-web/`, lalu deploy ke GitHub Pages. Untuk build dengan subpath lain secara lokal:

```bash
VITE_BASE=/nama-repo/ npm run build   # bash
$env:VITE_BASE='/nama-repo/'; npm.cmd run build   # PowerShell
```

Tanpa `VITE_BASE`, build memakai base `/` (cocok untuk domain sendiri atau `npm run preview`).

## Struktur proyek

```
src/
  App.tsx                  # shell aplikasi, navigasi, pemuatan data, pengingat
  main.tsx                 # mount React, font, registrasi service worker
  styles.css               # mengimpor seluruh stylesheet
  styles/                  # base, overlays, layout, screens, quick, responsive
  core/
    models/                # tipe dan konstanta model
    db/                    # schema, seed, adapter SQLite WASM, repositori, data contoh
    utils/                 # format Rupiah/tanggal, parser Catat Cepat, safe-to-spend, insight, crypto
  features/
    transactions/          # Beranda, Catat Cepat, filter transaksi
    reports/               # Laporan
    budgets/               # Anggaran & Rutin + helper pengingat
    wallets/               # Dompet & Data, layar kunci PIN
    backup/                # ekspor/impor XLSX, CSV, JSON
  ui/                      # tema, ikon, komponen dasar, modal, toast/konfirmasi, pengaturan
  test/, **/*.test.ts      # setup dan pengujian
public/                    # logo, ikon PWA, favicon
scripts/                   # skrip pembantu pembuatan ikon dari logo
docs/                      # salinan skema database mobile sebagai referensi
```

## Catatan privasi & keamanan

- Semua data keuangan tetap di browser/perangkat Anda; tidak ada permintaan jaringan untuk data pengguna.
- Menghapus data situs melalui pengaturan browser akan menghapus database lokal — ekspor backup secara berkala.
- Kunci PIN membatasi akses melalui UI, bukan enkripsi database. Untuk perangkat bersama, gunakan profil browser terpisah.

## Lisensi

MIT — lihat [`LICENSE`](LICENSE). Proyek ini merupakan adaptasi web dari aplikasi mobile MoneyFlow di folder `Money Tracker`.
