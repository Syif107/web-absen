# LANJUTKAN — status kerja & langkah berikutnya

Terakhir diperbarui: 4 Des 2026, 14.55 (lihat `CATATAN-UPDATE.md` untuk log per sesi).
Dokumen rencana besar: `RENCANA-PEMBAHARUAN.md` (7 tahap). Aturan wajib: `AGENTS.md`.
Rencana import yang sedang berjalan: `TODO-IMPORT-CSV.md` (status, keputusan, daftar jangan-dihapus).

---

## 1. Kondisi repo

- Repo lokal: `/home/depai77/web-absen`
- Branch kerja aktif: **`fitur/import-csv-zona-pusat`** @ `3c4f034` (4 commit di atas
  `fitur/menu-berkelompok` @ `a647c78`): `71e2169` pratinjau import, `d9fb25b` fase28,
  `f98eafc` UI zona pusat, `3c4f034` fase29.
- `main` / origin: `9c1037f` — produksi hanya auto-deploy dari `main`
- Branch kerja **belum dipush**, belum PR, belum merge. Fitur import/zona pusat **tidak ada di
  produksi**; jangan menilai keberadaannya dari website produksi.
- Snapshot pemulihan navbar: branch `rescue/menu-grouping-20261203` (stash dangling `5a408cf`, 3 Des 16:03)
- Produksi `https://absen.kaseban.my.id` masih menjalankan `main` (versi lama)

Status migrasi di produksi (hasil probe read-only, 4 Des 2026):
- fase25: sudah ada (kolom identitas + `absen_relawan_tetap` + RPC `simpan_absen_tetap`)
- fase26: **belum** — `v_personel_terpadu_v4` dan RPC `simpan_personel_v5` tidak ada (404 PGRST205/PGRST202)
- fase27: **belum** — kolom `status_pendaftaran`, `no_kta`, `foto_url`, `foto_path` tidak ada
- fase28 (zona pusat + import tanpa KTA): **belum**, baru file migrasi
- fase29 (resolver tidak menimpa zona pusat): **belum**, baru file migrasi


---

## 2. Server produksi

- Host: `pustaka5@100.126.183.87` (Tailscale). Docker sudah bisa dipakai tanpa sudo (user `pustaka5` ada di grup `docker`).
- Folder compose: `/home/pustaka5/web-absen/deploy/docker-compose.yml`
- Container: `relawansync-db` (PostgreSQL 17), `relawansync-auth` (GoTrue), `relawansync-rest` (PostgREST), `relawansync-caddy`
- Auto-deploy frontend: cron tiap 2 menit dari branch `main`
- Backup terakhir: `/home/pustaka5/backup-webabsen-*.dump` (format custom pg_dump, ~1,4 MB)

Data produksi saat ini: master_relawan 1.922 | log_absensi 9.497 | relawan_penugasan **0**

---

## 3. Sudah selesai

**fase25 SUDAH DIJALANKAN DI PRODUKSI dan terverifikasi:**
- 8 kolom identitas baru di `master_relawan`: nik, alamat, no_hp, tgl_lahir, jenis_kelamin, pendidikan, keterampilan, catatan_identitas
- tabel `kategori_relawan` (5 baris: penugasan, rajin, usulan, google_form, lainnya)
- tabel `absen_relawan_tetap` + 4 policy RLS + unique (nip, tanggal, sesi)
- view `v_penugasan_relawan_tetap`, `v_absen_relawan_tetap_harian`
- RPC `simpan_absen_tetap(jsonb)`
- PostgREST sudah reload skema
- Catatan: kolom/perubahan hanya aditif, tidak ada data dihapus

**Uji yang sudah lulus (jangan diulang tanpa alasan):**
- 22/22 uji di PostgreSQL 17 lokal (embedded): migrasi, idempotensi, upsert, RLS koordinator vs admin, constraint status & jam
- `npm test` 60/60 lulus (4 Des 2026)
- Cek silang id HTML ↔ JS: tidak ada yang hilang

**Menu navigasi terkelompok (dipulihkan 4 Des 2026):**
- `injectFeatureNavigation()` di `js/app.js` sekarang menjadi sumber tunggal menu: sidebar dibangun ulang jadi 5 seksi (Dashboard & Ringkasan, Pencatatan & Absensi, Master Data & Personel, Laporan & Analitik, Bantuan) dan mobile bottom nav 8 item.
- Markup statis lama dibersihkan di `absen-tetap.html`, `dashboard-tetap.html`, `dashboard-temporer.html`, `dashboard-gabungan.html`; tautan "Dashboard Gabungan" dan halaman `absen-temporer.html` tidak lagi muncul di menu.
- Asal perubahan: stash dangling `5a408cf`/`c6c3161` ("menu grouping") yang dibuat 3 Des 16:03 lalu hilang karena `reset --hard`; disimpan di branch `rescue/menu-grouping-20261203`.

**Import daftar ulang + zona pusat/otonom (4 Des 2026, branch `fitur/import-csv-zona-pusat`, BELUM rilis):**
- `71e2169` — pratinjau import: peta kolom, panel baris dilewati, penanda duplikat (KTA persis/mirip,
  nama, HP) dan penanda KTA kosong; kolom "Periksa" di tabel pratinjau.
- `d9fb25b` — `db/fase28_zona_pusat_otonom.sql`: zona `zona_pusat_otonom` + kategori `pusat_otonom`,
  RPC `impor_daftar_ulang` menerima baris tanpa KTA (dengan penanda) dan mencocokkan nama+HP hanya
  untuk melengkapi KTA kosong; label zona di view v3/v4. Badge `KTA BELUM ADA` di tabel master.
- `f98eafc` — zona pusat di UI: `js/domain.js`, 7 kartu ringkasan master, opsi di filter + 3 form,
  warna peringkat, label jalur seragam, teks panduan.
- `3c4f034` — `db/fase29_resolver_zona_pusat.sql`: resolver `wilayah_personel_terpadu` tidak lagi
  menimpa pilihan manual zona pusat dengan hasil kabupaten (tanpa ini, fase28 tidak akan bertahan).
- Verifikasi: `npm test` 72/72; CDP `master.html` dengan CSV contoh (32 baris valid, 4 dilewati,
  panel & badge benar, tanpa error JS); harness PostgreSQL fase27→28 19/19 dan fase20-tiruan→29 13/13.
- Keputusan pemilik dan daftar komponen yang tidak boleh dihapus: `TODO-IMPORT-CSV.md` §3 dan §6.

**Absen relawan tetap oleh PJ lokasi (8 Des 2026 — database + halaman, BELUM rilis):**
- `db/fase31_absen_pj_lokasi.sql`, `db/fase32_transfer_relawan_pj.sql`,
  `db/fase33_jadwal_pj_riwayat.sql` (lihat `CATATAN-UPDATE.md` 8 Des 12.30). Ringkas: kode akses
  per lokasi (hash), satu klik absen Pagi/Malam dengan jadwal per lokasi (pagi 08.00–16.00,
  malam 19.00–00.00, PJ boleh mengubah), masuk lewat kode saja, satu relawan hanya satu
  penugasan terbuka, perpindahan dua tahap persetujuan PJ, pesan antar-PJ, riwayat + ringkasan.
- `pj.html` (halaman PJ berdiri sendiri, tanpa menu admin) dan `akun-pj.html` (admin, menu
  sidebar "Akun PJ" admin-only) sudah ada.
- Diuji di cluster sementara: `uji-fase31.mjs` 42/42, `uji-fase32.mjs` 43/43,
  `uji-fase33.mjs` 37/37; `tests/absen-pj.test.mjs` 10/10; uji JS UI tanpa browser
  (`uji-pj-js.mjs` 25/25, `uji-akun-pj-js.mjs` 19/19).
- Belum diterapkan ke database mana pun; belum diuji di browser sungguhan (Chromium mesin ini
  kekurangan `libnspr4.so`); UI permintaan pindah relawan belum dibuat.


---

## 4. Masalah yang belum beres (inti pekerjaan berikutnya)

`js/master.js` menyimpan status tetap / lokasi tugas / PJ / tanggal mulai-selesai
ke **kolom di `master_relawan`**.
Halaman Absen Tetap membaca **tabel `relawan_penugasan`** (masih 0 baris).
Dua tempat ini belum tersambung → halaman absen selalu kosong walau master sudah diisi.

---

## 5. Langkah berikutnya: Master Data Relawan Tetap

**Blocker yang harus dibereskan lebih dulu (ditemukan 4 Des 2026):**
- Rencana import data formulir (CSV/XLSX 9 kolom) + penghapusan panel Klasifikasi: lihat `TODO-IMPORT-CSV.md`.
- fase26 dan fase27 belum diterapkan di database mana pun. UI sudah memanggil `v_personel_terpadu_v4`, `simpan_personel_v5`, dan `impor_daftar_ulang`; tanpa migrasi, master diam-diam fallback ke `v3`/`simpan_personel_v4` dan import daftar ulang pasti gagal.
- fase28 (zona_pusat_otonom + import tanpa KTA) dan fase29 (resolver tidak menimpa zona pusat) sudah ditulis dan diuji offline (harness 13/13), belum diterapkan; lihat `CATATAN-UPDATE.md` 4 Des 14.25 dan 14.50.
- **Rilis sudah disiapkan, belum dijalankan:** prosedur + skrip + verifikasi ada di
  `deploy/RILIS-FASE26-29.md`, `deploy/scripts/rilis-fase26-29.sh`,
  `deploy/scripts/verifikasi-rilis-fase26-29.sql`. Rehearsal rantai fase26→29: 31/31 lulus.
  Menunggu perintah rilis eksplisit.
- RPC `kelola_relawan_penugasan` dipanggil `js/master.js` tetapi **tidak didefinisikan** di `db/*.sql`, jadi M2 (master → `relawan_penugasan`) tidak akan pernah membuat baris penugasan.
- `js/absen-temporer.js` masih meminta `v_penugasan_relawan_tetap?status=eq.temporer`, padahal view itu hanya berisi `status_relawan = 'tetap'` → hasil selalu kosong.

- **M1. Form identitas** — tambahkan 8 field fase25 ke form edit master (`master.html` + `js/master.js`), termasuk tampil di tabel.
- **M2. Sambungkan ke penugasan** — saat status = tetap dan lokasi + tanggal mulai diisi: buat baris `relawan_penugasan`; bila pindah lokasi, tutup baris lama (`tgl_selesai`) dan buat baris baru. Riwayat tidak boleh ditimpa.
- **M3. Tampilan** — kolom lokasi tugas, periode, PJ di tabel master.
- **M4. Uji end-to-end** — ubah 1 relawan jadi tetap + lokasi + periode → buka Absen Tetap → nama muncul → catat absen → cek tersimpan → (data uji dihapus bila dipakai).

Sesudah M4 baru lanjut: Tahap 3 (absen temporer) → Tahap 4 (split 3 dashboard).
Dana masuk, gaji, dan barokahan **bukan** bagian web-absen — semuanya di aplikasi terpisah `~/apps/database-relawan-dpd`.

---

## 6. Keputusan yang masih menunggu pemilik proyek

1. Daftar field identitas final (usulan 8 field di atas; ada tambahan?)
2. Daftar kategori relawan (usulan 5 kategori)
3. Daftar status absensi (hadir, izin, sakit, alpha, dinas_luar, setengah_hari)
4. Sesi absen: satu per hari (sekarang "Pagi") atau Pagi/Siang
5. Absen relawan tetap di lokasi bukan tugasnya: blokir / catat temporer / terima apa adanya
   — sementara: hanya admin yang boleh
6. Perlukah fase25 juga diuji di database dev sebelum dipakai lebih jauh

---

## 7. Catatan teknis yang sering bikin bingung

- **Preview lokal**: `absen` (start/stop/status/log/restart) — skrip di `~/.local/bin/absen`, proxy di `~/tools/webabsen-preview/preview.py`, port 5500.
- Preview **menulis ke database produksi**. Untuk uji yang mengubah data, sadari risikonya.
- Login dari alamat non-produksi gagal karena CORS produksi mengunci satu origin; proxy menyiasatinya dengan meneruskan `/auth` dan `/rest` (satu origin). Anon key asli diambil dari produksi saat runtime, tidak ditulis ke disk.
- Service worker lama bisa menyajikan `js/supabase-config.js` versi cache → gejala: login tetap gagal walau sudah diperbaiki. Solusi: Unregister + Clear site data.
- `SUPABASE_ANON_KEY` di repo adalah placeholder (12 karakter). Jangan bingung kalau REST menolak saat dibuka tanpa proxy.
- Harness uji SQL lokal (embedded PostgreSQL) tidak permanen di `/tmp`. Bila perlu diuji ulang: `npm i @embedded-postgres/linux-x64` lalu initdb.
- Skrip migrasi di server: `/home/pustaka5/jalankan-fase25.sh` (backup → uji restore → migrasi → reload → verifikasi). Aman untuk dijadikan contoh untuk fase berikutnya.

---

## 8. Aturan yang tetap berlaku

- Jangan edit langsung di `main`; kerja di branch.
- Push / PR / merge / deploy hanya atas perintah eksplisit pemilik proyek.
- Database produksi read-only kecuali diminta rilis; setiap perubahan lewat file migrasi di Git.
- Sebelum migrasi produksi: backup, uji restore, uji di tempat lain dulu.
- Jangan hapus riwayat absensi/penugasan; koreksi dengan baris baru.
- `npm test` harus lulus sebelum pekerjaan dinyatakan selesai.

---

## 9. Jangan hapus fitur yang sedang berjalan (import + zona pusat)

Fitur import daftar ulang dan zona pusat/otonom sudah diuji tetapi **hanya ada di branch**
`fitur/import-csv-zona-pusat`. Karena produksi belum memuatnya, fitur ini mudah disangka
"tidak terpakai" lalu dihapus. Jangan lakukan itu.

Yang harus dipertahankan:
- Tombol/modal import (`#btnImportDaftarUlang`, `#modalImportDaftarUlang`) beserta panel
  peta kolom, ringkasan duplikat, baris dilewati, dan kolom "Periksa".
- Aturan "baris tanpa KTA tetap masuk dengan penanda" (badge `KTA BELUM ADA`, catatan
  `KTA/KTM belum ada (import daftar ulang)`) — jangan diganti menjadi KTA wajib.
- `zona_pusat_otonom` / `pusat_otonom` di domain, kartu master, filter, form, peringkat, seragam,
  panduan, dan SQL fase28/fase29. Jangan digabung ke `jombang` atau `zona_1`.
- Pencocokan nama+HP hanya untuk melengkapi KTA kosong; KTA berbeda harus dilewati dan dilaporkan.

Sebelum menghapus/mengganti apa pun di area ini: baca `TODO-IMPORT-CSV.md` §6, lalu
`grep -rn '<nama fungsi/elemen>' js/*.js *.html tests/*.mjs`. Test `tests/daftar-ulang.test.mjs`
dan `tests/zona-pusat.test.mjs` sengaja mengunci bagian-bagian ini.
