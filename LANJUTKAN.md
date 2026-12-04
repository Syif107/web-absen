# LANJUTKAN — status kerja & langkah berikutnya

Terakhir diperbarui: 4 Des 2026, 01.03 (lihat `CATATAN-UPDATE.md` untuk log per sesi).
Dokumen rencana besar: `RENCANA-PEMBAHARUAN.md` (7 tahap). Aturan wajib: `AGENTS.md`.

---

## 1. Kondisi repo

- Repo lokal: `/home/depai77/web-absen`
- Branch kerja: `fitur/menu-berkelompok` (dibuat dari `fitur/daftar-ulang-relawan-tetap` @ `2d2fc90`)
- `main` / origin: `9c1037f` — produksi hanya auto-deploy dari `main`
- Branch kerja **belum dipush**, belum PR, belum merge
- Snapshot pemulihan navbar: branch `rescue/menu-grouping-20261203` (stash dangling `5a408cf`, 3 Des 16:03)
- Produksi `https://absen.kaseban.my.id` masih menjalankan `main` (versi lama)

Status migrasi di produksi (hasil probe read-only, 4 Des 2026):
- fase25: sudah ada (kolom identitas + `absen_relawan_tetap` + RPC `simpan_absen_tetap`)
- fase26: **belum** — `v_personel_terpadu_v4` dan RPC `simpan_personel_v5` tidak ada (404 PGRST205/PGRST202)
- fase27: **belum** — kolom `status_pendaftaran`, `no_kta`, `foto_url`, `foto_path` tidak ada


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
