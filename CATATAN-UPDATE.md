# CATATAN UPDATE — Web Absen

Log perubahan per sesi kerja. Entri terbaru di paling atas. Waktu = WIB.
Dokumen status & rencana tetap di `LANJUTKAN.md` dan `RENCANA-PEMBAHARUAN.md`.

---

## 4 Desember 2026, 14.25 — Pratinjau import CSV + migrasi fase28 (zona pusat/otonom)

Branch: `fitur/import-csv-zona-pusat`, dibuat dari `fitur/menu-berkelompok` @ `a647c78`.
Commit: `71e2169` (pratinjau import) + commit migrasi fase28 pada branch ini.
Status: belum dipush, belum PR, belum masuk produksi.

### Latar

Pemilik proyek memberi contoh CSV Google Forms (9 kolom, `Timestamp` + 8 kolom formulir).
Keputusan pemilik: KTA tidak dinormalisasi (hanya ditandai), baris tanpa KTA tetap masuk
dengan penanda, "PUSAT / OTONOM" menjadi zona tersendiri (`zona_pusat_otonom`, kategori
`pusat_otonom`, tidak digabung dengan Jombang), baris bergeser tidak diimpor, dan data
dobel harus terlihat di pratinjau.

### Yang berubah

- `js/master.js` — parser daftar ulang mengembalikan baris valid + baris dilewati (nomor
  baris & alasan), mengenali `zona_pusat_otonom`, dan menandai KTA persis/mirip, nama
  ganda, HP ganda, HP tidak wajar. Baris tanpa KTA tetap disimpan; tabel master memberi
  badge `KTA BELUM ADA`. Toast hasil import menyebut jumlah tanpa KTA dan alasan dilewati.
- `master.html` — panel kolom terbaca (Timestamp dicoret = diabaikan), ringkasan duplikat,
  daftar baris dilewati, kolom "Periksa" di pratinjau.
- `db/fase28_zona_pusat_otonom.sql` — CHECK zona menerima `zona_pusat_otonom`; CHECK
  kategori menerima `pusat_otonom`; RPC `impor_daftar_ulang` tidak lagi mewajibkan KTA
  (penanda di `catatan_identitas`), mencocokkan KTA lalu nama+HP (KTA berbeda = dilewati,
  baris lama tanpa KTA = dilengkapi); view v3/v4 memberi label "Zona Pusat / Otonom".
- `tests/daftar-ulang.test.mjs` — 7 test baru (detail parser, zona pusat, baris bergeser,
  header tanpa NAMA, fase28, badge KTA).

### Verifikasi

- `npm test` 66/66 lulus; `node --check js/master.js` OK.
- Uji browser (CDP) dengan `master.html` asli + data master dummy + CSV contoh: 32 baris
  valid, 4 dilewati (baris 8, 9, 11, 36), panel kolom/ringkasan/dilewati terisi, badge
  duplikat muncul, `window.__errs` kosong.
- Harness PostgreSQL lokal (embedded): fase27 lalu fase28, 19/19 lulus — constraint,
  import tanpa KTA, upgrade KTA, KTA berbeda dilewati, label view, idempoten.

### Sengaja belum dikerjakan

- fase26/fase27/fase28 **belum diterapkan di database mana pun** (termasuk produksi);
  tombol simpan baru berfungsi setelah migrasi berurutan dijalankan.
- UI zona pusat di halaman lain (kartu/filter master, domain.js, peringkat, seragam) = Unit 3.
- Fungsi merge lama (`merge_relawan_manual`, `merge_relawan_tercatat`) masih memakai daftar
  zona/kategori lama; perlu migrasi tersendiri saat fitur pembersihan duplikat dikerjakan.

---

## 4 Desember 2026, 01.03 — Navigasi terkelompok dipulihkan & di-port

Branch: `fitur/menu-berkelompok` @ `3f4f7e4`, dibuat dari `fitur/daftar-ulang-relawan-tetap` @ `2d2fc90`.
Status: belum dipush, belum PR, belum masuk produksi.

### Latar

- 3 Des 16:03 pekerjaan "menu grouping" sempat dibuat sebagai stash, lalu hilang karena `reset --hard` saat pindah branch bolak-balik.
- Stash itu tidak muncul di `git stash list`; ditemukan lewat `git fsck` sebagai commit yatim: `5a408cf` (identik `c6c3161`, basis `29b518b`) dan `1c6160e` (basis `1c6ebd6`, belum ada pekerjaan daftar-ulang).
- Diamankan sebelum dianalisis: branch `rescue/menu-grouping-20261203` + patch `/tmp/opencode/menu-grouping-5a408cf.patch`.

### Yang berubah

- `js/app.js` — `injectFeatureNavigation()` menjadi sumber tunggal menu: sidebar dibangun ulang jadi 5 seksi (Dashboard & Ringkasan, Pencatatan & Absensi, Master Data & Personel, Laporan & Analitik, Bantuan) berisi 14 tautan, plus mobile bottom nav 8 item. Tautan "Dashboard Gabungan" dan `absen-temporer.html` tidak lagi muncul di menu; Seragam tetap `admin-only`.
- `css/style.css` — kelas `.nav-section-title` (dan varian gelap/collapsed). Wajib ditambah sendiri karena `text-[10px]`, `pt-1`, `pt-4` tidak ada di `css/tailwind.min.css`.
- `absen-tetap.html`, `dashboard-tetap.html`, `dashboard-temporer.html`, `dashboard-gabungan.html` — markup navigasi statis lama dibersihkan; label "Validasi Absensi" → "Absen Relawan Temporer"; "Lihat semua" di dashboard temporer → `input.html`.
- `LANJUTKAN.md`, `RENCANA-PEMBAHARUAN.md` — status disesuaikan kondisi nyata (bukan status di snapshot lama).

### Verifikasi

- `npm test` 60/60 lulus; `node --check js/app.js` OK.
- Uji fungsi dengan stub DOM: 5 seksi, 14 tautan sidebar, 8 tautan mobile, active = `master.html`, tidak ada tautan ganda.
- Tidak ada tautan `.html` rusak; jumlah `<div>` seimbang; hash `js/app.js` dan `css/style.css` di disk sama dengan yang disajikan preview :5500.

### Sengaja belum dikerjakan

- `absen-temporer.html` + `js/absen-temporer.js` **tidak** dihapus. Snapshot aslinya menghapus keduanya dan menukar script dashboard-temporer ke `absen-tetap.js`, padahal halaman itu masih memanggil `stateTemporer`/`muatDataAbsenTemporer` — akan error.
- Migrasi fase26/fase27 belum diterapkan, RPC `kelola_relawan_penugasan` belum ditulis, query absen temporer masih salah.

### Temuan database (probe read-only ke produksi)

- fase25 ada; `v_personel_terpadu_v4` dan `simpan_personel_v5` → 404 (PGRST205/PGRST202); kolom `status_pendaftaran`, `no_kta`, `foto_url`, `foto_path` tidak ada.
- Halaman master menarik `v_personel_terpadu_v3?select=*` dua halaman × ~850 KB (±1,7 MB) setiap kali dibuka.
