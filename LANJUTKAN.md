# LANJUTKAN — status kerja & langkah berikutnya

Terakhir diperbarui: 1 Des 2026, sesi kerja Tahap 1–2.
Dokumen rencana besar: `RENCANA-PEMBAHARUAN.md` (7 tahap). Aturan wajib: `AGENTS.md`.

---

## 1. Kondisi repo

- Repo lokal: `/home/depai77/web-absen`
- Branch kerja: `fitur/tahap1-2-relawan-tetap` (BUKAN main)
- Commit lokal: `44b1345` — belum dipush, belum PR, belum merge
- Perubahan belum di-commit: `login.html` (ubah teks subjudul, tidak terkait pekerjaan ini)
- Produksi `https://absen.kaseban.my.id` masih menjalankan versi lama (auto-deploy hanya dari `main`)

File yang berubah di commit itu:
- `db/fase25_relawan_tetap_lengkap.sql` (baru)
- `js/absen-tetap.js` (ditulis ulang: mockup → database)
- `absen-tetap.html` (filter tanggal, input jam masuk/keluar, tombol simpan semua)
- `RENCANA-PEMBAHARUAN.md` (baru)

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
- `npm test` 44/44 lulus
- Cek silang id HTML ↔ JS: tidak ada yang hilang

---

## 4. Masalah yang belum beres (inti pekerjaan berikutnya)

`js/master.js` menyimpan status tetap / lokasi tugas / PJ / tanggal mulai-selesai
ke **kolom di `master_relawan`**.
Halaman Absen Tetap membaca **tabel `relawan_penugasan`** (masih 0 baris).
Dua tempat ini belum tersambung → halaman absen selalu kosong walau master sudah diisi.

---

## 5. Langkah berikutnya: Master Data Relawan Tetap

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
