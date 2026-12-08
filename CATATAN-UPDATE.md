# CATATAN UPDATE — Web Absen

Log perubahan per sesi kerja. Entri terbaru di paling atas. Waktu = WIB.
Dokumen status & rencana tetap di `LANJUTKAN.md` dan `RENCANA-PEMBAHARUAN.md`.

---

## 8 Desember 2026, 12.30 — Fase 31–32: absen relawan tetap oleh PJ lokasi (database, UI belum)

Tujuan: relawan tetap diabsen PJ lokasi proyek lewat tautan + kode akses, bukan panel absen
temporer. **Belum ada perubahan UI, belum diterapkan ke database mana pun.**

- `db/fase31_absen_pj_lokasi.sql`
  - `proyek` mendapat `slug` (tautan PJ) dan `pj_nama`; slug lama diisi otomatis.
  - Tabel rahasia `proyek_kode_akses` (bcrypt, `pgcrypto`), RLS aktif tanpa policy dan
    `REVOKE ... FROM anon, authenticated` → hash tidak bisa dibaca lewat PostgREST.
  - Sesi absen tetap menerima `Malam` (`Pagi`/`Siang`/`Malam`).
  - `idx_relawan_penugasan_satu_terbuka` (unique parsial `nip` WHERE `tgl_selesai IS NULL`):
    satu relawan hanya boleh punya satu penugasan terbuka, jadi tidak bisa direbut lokasi lain.
  - RPC PJ (dipanggil anon, divalidasi kode): `pj_identitas`, `pj_daftar_relawan`, `pj_absen`
    (satu klik Pagi/Malam, idempoten lewat `ON CONFLICT nip+tanggal+sesi`), `pj_hapus_absen`
    (salah klik), `pj_cari_master` (tanpa NIK/HP, hanya relawan tetap), `pj_rekrut`, `pj_lepas`.
  - RPC admin: `admin_simpan_lokasi` (kode minimal 6 karakter, hash bcrypt), `admin_daftar_lokasi`.
- `db/fase32_transfer_relawan_pj.sql`
  - `relawan_transfer` dengan dua tahap persetujuan: PJ tujuan mengajukan → PJ asal melepas →
    PJ tujuan menyetujui (baru penugasan pindah). Satu permintaan berjalan per relawan
    (unique parsial).
  - `pj_pesan` + RPC `pj_pesan_daftar`/`pj_pesan_baca`: notifikasi untuk PJ asal dan tujuan di
    setiap langkah (diajukan, disetujui asal, ditolak, dibatalkan, selesai).
  - `pj_pindahkan_penugasan`: penugasan lama ditutup (atau dihapus bila baru mulai hari itu,
    karena belum ada riwayat), baris baru dibuat di lokasi tujuan; `master_relawan` ikut
    diperbarui.
- `db/fase33_jadwal_pj_riwayat.sql`
  - `proyek` mendapat jadwal sendiri: `jam_mulai_pagi` 08.00 / `jam_selesai_pagi` 16.00 /
    `jam_mulai_malam` 19.00 / `jam_selesai_malam` 00.00 (default), dengan CHECK + durasi minimal
    30 menit + sesi malam tidak boleh menabrak sesi pagi. Sesi malam boleh melewati tengah malam
    (19.00–00.00), jadi validasi memakai durasi +24 jam dan pengecekan jendela memakai cabang
    `v_jam >= mulai OR v_jam <= selesai`.
  - `pj_jadwal_simpan` — **PJ mengubah jadwal lokasinya sendiri** (divalidasi kode akses);
    `admin_simpan_jadwal` untuk admin.
  - `pj_absen` menolak absen di luar jam sesi lokasi; seluruh tanggal/jam memakai
    `Asia/Jakarta` (`tanggal_jakarta()`, `jam_jakarta()`) supaya tidak bergeser di server UTC.
  - `pj_masuk(p_kode)` — satu pintu masuk: PJ mengetik kode saja, sistem menemukan lokasinya.
    Kode yang dipakai dua lokasi ditolak (tidak menebak).
  - `pj_riwayat` (harian s.d. bulanan, maksimal 93 hari) dan `pj_ringkasan` (relawan aktif,
    total hadir pagi/malam, grafik per hari, rekap per relawan) untuk halaman PJ.
  - `admin_daftar_lokasi` diperluas dengan kolom jadwal supaya halaman admin bisa menampilkan
    dan mengisi ulang jadwal.
- Uji SQL di cluster PostgreSQL sementara (rantai fase25→31→32→33, bukan database target):
  `uji-fase31.mjs` **42/42**, `uji-fase32.mjs` **43/43**, `uji-fase33.mjs` **37/37** (kode
  benar/salah/ganda, hash tak terbaca anon, rekrut, klik ganda, sesi asing, absen di luar jam,
  sesi malam melewati tengah malam, rebut relawan, penolakan/pembatalan transfer, PJ ketiga
  diblokir, riwayat tidak hilang, idempotensi).
- `pj.html` + `js/pj.js` — halaman PJ berdiri sendiri (bukan bagian aplikasi admin):
  layar kunci kode → absen satu klik Pagi/Malam, tambah/lepas relawan, pengaturan jadwal
  lokasi, kartu relawan aktif, grafik 14 hari, riwayat harian/bulanan. Tidak memuat `app.js`,
  tanpa sidebar, tanpa tautan ke halaman admin/master; semua data lewat RPC berkode dengan
  anon key (tanpa sesi login).
- `akun-pj.html` + `js/akun-pj.js` + menu sidebar **"Akun PJ"** (admin-only) — buat/ubah lokasi,
  isi nama PJ, setel/ganti kode akses (tombol acak 8 karakter), atur jadwal, salin tautan PJ.
- Verifikasi UI tanpa browser (Chromium di mesin ini tidak bisa jalan: `libnspr4.so` tidak ada):
  `uji-pj-js.mjs` **25/25** (layar kunci, kode salah/benar, render daftar, absen pagi/malam,
  batalkan, simpan jadwal, cari & rekrut, kode tersimpan, keluar) dan `uji-akun-pj-js.mjs`
  **19/19** (muat daftar, status kode/nonaktif, simpan + jadwal, tolak kode pendek, acak kode,
  mode ubah mengosongkan kode). Keduanya menjalankan `js/pj.js` dan `js/akun-pj.js` asli di VM
  dengan server stub RPC.
  `tests/absen-pj.test.mjs` 10/10 lulus. `npm test` 81/84 — 3 kegagalan lama dari perubahan
  `master.js`/`master.html`/`FASE5_ENABLED` yang belum di-commit, bukan dari unit ini.

Belum: penerapan migrasi fase31–33 ke database (termasuk produksi), uji tampilan di browser
sungguhan, throttle percobaan kode, dan UI permintaan pindah relawan (RPC fase32 sudah ada,
belum ada tombolnya di halaman PJ).

---

## 4 Desember 2026, 15.10 — Persiapan rilis fase26–29 (belum dieksekusi)

Tujuan: menyiapkan rilis database yang aman dan bisa diulang. **Tidak ada perintah rilis yang
dijalankan**; server dan database produksi tidak disentuh.

- Rehearsal rantai penuh fase26 → 27 → 28 → 29 di PostgreSQL terpisah menemukan bug urutan:
  fase26 sudah membuat `v_personel_terpadu_v4`, lalu fase27 gagal
  (`cannot change name of view column "penugasan_aktif_id" to "status_pendaftaran"`).
  Perbaikan: `DROP VIEW IF EXISTS public.v_personel_terpadu_v4` sebelum membuat ulang v4 di
  fase27 dan fase28. Rehearsal akhir: **31/31 lulus** (kolom, view, fungsi, hak akses,
  constraint, resolver, import pusat, penugasan v5, idempotensi fase27–29).
- `deploy/RILIS-FASE26-29.md` — runbook: prasyarat, penyalinan artefak ke server (branch belum
  dipush), dry-run, eksekusi, verifikasi PostgREST, rilis frontend, rollback, uji import,
  batasan yang diketahui.
- `deploy/scripts/rilis-fase26-29.sh` — dry-run default; `--jalankan` untuk eksekusi.
  Mendeteksi migrasi yang sudah terpasang, backup pg_dump + counts + sha256, uji restore ke
  database sementara dan membandingkan jumlah data, menjalankan migrasi yang kurang berurutan,
  lalu verifikasi. Berhenti pada error pertama.
- `deploy/scripts/verifikasi-rilis-fase26-29.sql` — pemeriksaan read-only dengan blok `DO`
  yang melempar exception bila kolom/view/fungsi/constraint/resolver/konsistensi data tidak
  sesuai. Diuji pada hasil rehearsal: lulus.
- Catatan operasional: fase26 **tidak boleh diulang** setelah fase27 terpasang (v4 fase26 lebih
  sempit); skrip mendeteksi status dan melewatinya.
- `npm test` 74/74 (2 test baru: drop-v4 dan ketersediaan artefak rilis).

Belum dikerjakan: eksekusi rilis, push/merge frontend (dua branch: `fitur/menu-berkelompok`
dan `fitur/import-csv-zona-pusat`), import CSV nyata, Penugasan Massal.

---

## 4 Desember 2026, 15.00 — Dokumentasi serah-terima import + zona pusat

Tujuan: sesi/orang berikutnya tidak mengira fitur ini "tidak terpakai" lalu menghapusnya,
dan tidak mengulang keputusan yang sudah diambil pemilik.

- `TODO-IMPORT-CSV.md` — ditulis ulang: status ringkas (branch & commit, fitur belum ada di
  produksi), peta kolom terbaru (KTA boleh kosong, zona pusat), **keputusan pemilik yang sudah
  diambil** (§3), sisa keputusan, status T1–T8, urutan rilis 26→29, dan **§6 daftar jangan-dihapus**
  (modal import, panel pratinjau, badge KTA, zona pusat, aturan pencocokan).
- `LANJUTKAN.md` — §1 branch aktif `fitur/import-csv-zona-pusat` @ `3c4f034` + status fase28/29;
  §3 ringkasan 4 commit dan hasil uji; §9 baru "Jangan hapus fitur yang sedang berjalan".
- `AGENTS.md` — §8 baru: fitur yang hanya ada di branch tidak boleh disimpulkan tidak terpakai;
  larangan mengubah keputusan pemilik di `TODO-IMPORT-CSV.md` §3.
- `RENCANA-PEMBAHARUAN.md` — status tahap diperbarui (fase26–29, fitur di branch, urutan rilis).

Tidak ada perubahan kode di entri ini. `npm test` dijalankan ulang sebelum commit dokumentasi.

---

## 4 Desember 2026, 14.50 — Zona pusat/otonom di halaman lain + fase29

Branch: `fitur/import-csv-zona-pusat`.
Commit: `f98eafc` (UI zona) + commit fase29 pada branch ini.
Status: belum dipush, belum PR, belum masuk produksi.

### Latar

Unit 3 melanjutkan fase28: zona pusat/otonom harus muncul dan bisa dipilih di seluruh
halaman, bukan hanya di parser import. Saat memeriksa jalur simpan ditemukan masalah
tambahan: trigger `trg_personel_zona_otomatis` (fase20) menjalankan
`wilayah_personel_terpadu()`, yang memberi kabupaten/kota prioritas lebih tinggi daripada
zona manual. Baris berzona pusat dengan kabupaten Jombang akan ditimpa menjadi `zona_1`
dan kategori `jombang`, sehingga import fase28 dan pilihan manual tidak pernah tersimpan.

### Yang berubah

- `js/domain.js` — `ZONA` berisi 5 entri, termasuk `zona_pusat_otonom`.
- `js/master.js` — label zona pusat, `kategoriWilayahEfektif` dan
  `kategoriWilayahOtomatisMaster` memakai `pusat_otonom` (bukan `jombang`), kartu
  ringkasan `ringkasanMasterPusat`.
- `master.html` — 7 kartu ringkasan (`lg:grid-cols-7`), opsi "Zona Pusat / Otonom" di
  filter, form organisasi, merge, dan edit.
- `js/peringkat.js` — warna baris pusat (amber); `js/seragam.js` — label jalur kelayakan.
- `panduan.html` — teks zona 1–4 diperbarui dan menjelaskan pusat dipilih manual.
- `db/fase29_resolver_zona_pusat.sql` — resolver menghormati
  `p_zona_manual = 'zona_pusat_otonom'` dan mengembalikan kategori `pusat_otonom`;
  zona 1–4 tetap diturunkan dari kabupaten seperti sebelumnya.
- `tests/zona-pusat.test.mjs` — 6 test statis/VM.

### Verifikasi

- `npm test` 72/72 lulus; `node --check` untuk domain, master, peringkat, seragam.
- CDP dengan `master.html` asli + data dummy: 7 kartu, angka Zona Pusat = 1, klik kartu
  menyaring 1 baris, opsi pusat ada di 4 select, modal edit terisi `zona_pusat_otonom`,
  `window.__errs` kosong.
- Harness PostgreSQL (fase20 tiruan + fase27 + fase28 + fase29): 13/13 lulus —
  membuktikan resolver lama menimpa pusat, lalu setelah fase29 insert/edit/ubah alamat/
  import pusat bertahan, zona 1–4 tidak berubah, label v4 benar, migrasi idempoten.

### Sengaja belum / perlu keputusan

- KPI Peringkat belum punya kartu "Zona Pusat" karena RPC `daftar_peringkat_v3` hanya
  mengembalikan `zona4`; menambahkannya butuh perubahan RPC.
- Target kelayakan seragam zona pusat masih 40 hari seperti zona non-Zona 4. Kalau pemilik
  ingin pusat memenuhi syarat sejak hari pertama (seperti Zona 4), itu perubahan SQL
  tersendiri — belum dikerjakan karena belum ada keputusan.
- fase26–fase29 belum diterapkan di database mana pun.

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
