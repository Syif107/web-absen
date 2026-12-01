# Rencana Pembaharuan Web Absen

> **Dokumen ini BUKAN perintah kerja otomatis.**
> AI agent yang membaca dokumen ini **tidak boleh** menjalankan tahap mana pun,
> mengubah kode, mengubah database, melakukan commit, push, PR, merge, atau deploy
> hanya karena membaca file ini.
> Setiap tahap baru boleh dikerjakan setelah **diskusi dan persetujuan eksplisit**
> dari pemilik proyek (Abas), satu tahap setiap kali.
> Aturan keselamatan tetap mengikuti `AGENTS.md`.

Sumber ide: `~/Downloads/Ide_Pembaharuan_Web.docx.txt` (9 poin).
Dokumen ini menerjemahkan 9 poin tersebut menjadi tahapan kerja yang berurutan.

---

## Ringkasan: 7 tahap (Tahap 0 sampai Tahap 6)

| Tahap | Nama | Poin ide yang dicakup | Ketergantungan |
|-------|------|------------------------|----------------|
| 0 | Persiapan lingkungan & kesepakatan | (prasyarat semua tahap) | — |
| 1 | Fondasi data | 1, 2, 5 | Tahap 0 |
| 2 | Absen relawan tetap jadi nyata | 6, 8 | Tahap 1 |
| 3 | Absen relawan temporer jadi nyata | 7 | Tahap 1 |
| 4 | Split / merge 3 dashboard | 3, 4 | Tahap 2 & 3 |
| 5 | Dana masuk + bot Telegram | 9 (bagian dana) | Tahap 1 |
| 6 | Gaji & barokahan | 9 (bagian gaji) | Tahap 2, 3, 5 |

Alur: `0 → 1 → 2 → 3 → 4`, sedangkan `5` bisa berjalan paralel setelah Tahap 1,
dan `6` menunggu 2, 3, dan 5 selesai.

---

## Pemetaan ide → tahap

| Poin di dokumen ide | Isi | Ditempatkan di |
|---|---|---|
| 1 | Buat database baru (nama/alamat/asal/dll) | Tahap 1 |
| 2 | Backup data lama | Tahap 0 dan Tahap 1 |
| 3 | Split web / merge data (3 web) | Tahap 4 |
| 4 | Cek akurasi data lama | Tahap 4 |
| 5 | View/database relawan tetap per kategori | Tahap 1 |
| 6 | Panel relawan tetap (absen per PJ/lokasi) | Tahap 2 |
| 7 | Panel relawan temporer (rekap kertas → digital) | Tahap 3 |
| 8 | Sistem absen relawan tetap (periode tugas, kinerja, gaji) | Tahap 2 (data), Tahap 6 (gaji) |
| 9 | Dana pemasukan & catatan gaji/barokahan | Tahap 5 dan Tahap 6 |

---

## Kondisi awal (hasil pemeriksaan repo, 1 Des 2026)

Sudah ada dan **berfungsi** (tersambung database produksi):
`index.html`, `login.html`, `input.html`, `master.html`, `laporan.html`,
`riwayat.html`, `statistik.html`, `klasifikasi-relawan.html` (sebagian).

Sudah ada tetapi **masih mockup** (data palsu, tidak menyimpan ke database):
`absen-tetap.html`, `absen-temporer.html`, `dashboard-tetap.html`,
`dashboard-temporer.html`, `dashboard-gabungan.html`, `dana-masuk.html`,
`gaji-barokahan.html`.

Sudah ada di database sebagai rancangan: `db/fase24_relawan_tetap.sql`
(kolom `status_relawan`, `tgl_mulai_tugas`, `lokasi_tugas`, `pj_proyek`,
`kategori_tugas`, tabel `relawan_penugasan`, view `v_personel_terpadu_v3`).

Artinya pekerjaan utama bukan membuat dari nol, tetapi:
mengubah mockup menjadi fitur nyata + melengkapi database.

Database produksi: PostgreSQL 17 mandiri di Pustaka5 (`100.126.183.87`),
dijalankan lewat Docker (db + GoTrue auth + PostgREST + Caddy).
Bukan Supabase cloud. Alamat publik: `https://absen.kaseban.my.id`.

---

## Tahap 0 — Persiapan lingkungan & kesepakatan

**Tujuan:** semua pekerjaan berikutnya bisa diuji tanpa menyentuh data produksi.

**Pekerjaan**
1. Database dev lokal (Docker terpisah) berisi struktur hasil migrasi `fase0`–`fase24`.
2. Data dev memakai data contoh/samaran, bukan data asli.
3. Inventaris skema produksi (read-only): kolom `master_relawan`, `log_absensi`,
   `relawan_penugasan`, view `v_personel_terpadu_v3`.
   Cara: kunci SSH read-only ke Pustaka5, atau kirim `pg_dump --schema-only`.
4. Data dictionary: daftar tabel, kolom, tipe, dan pemilik akses.
5. Skrip backup + verifikasi checksum + uji restore ke database sementara.

**Hasil (deliverable)**
- `deploy/dev/` atau `docker-compose.dev.yml` untuk database dev.
- Dokumen skema (`DOKUMEN-SKEMA.md`) berisi tabel & kolom nyata.
- Laporan backup pertama: ukuran, checksum, jumlah baris, status restore.

**Keputusan yang harus disepakati dulu**
- Jalur akses database: SSH key atau schema dump.
- Apakah database dev memakai data contoh buatan atau salinan tersamarkan.

---

## Tahap 1 — Fondasi data (ide 1, 2, 5)

**Tujuan:** database siap menampung relawan tetap lengkap dengan identitas dan kategori.

**Pekerjaan**
1. Migrasi baru `db/fase25_relawan_tetap_lengkap.sql` (hanya dibuat, belum dijalankan ke produksi):
   - Field identitas relawan (daftar final menunggu keputusan):
     nama lengkap, NIK/NIP, alamat, asal DPD/zona/kabupaten,
     nomor HP, tanggal lahir, jenis kelamin, pendidikan, keterampilan, catatan.
   - Kategori relawan tetap dijadikan tabel referensi
     (ditugaskan, rajin_datang, usulan, google_form, lainnya)
     menggantikan CHECK constraint fase24, supaya bisa ditambah tanpa migrasi baru.
   - Index pencarian: nip, lokasi_tugas, rentang tanggal penugasan.
   - Kebijakan RLS: admin menulis semua, PJ hanya lokasi tugasnya, relawan baca sendiri.
   - View ringkasan `v_personel_terpadu_v4` (master + penugasan aktif + kategori).
2. Jalankan migrasi di database dev, bukan produksi.
3. Uji: query view, uji RLS dengan tiga akun (admin, PJ, tanpa peran).
4. Backup + verifikasi sebelum migrasi menyentuh data nyata.

**Hasil**
- File migrasi yang bisa ditinjau baris per baris.
- Laporan uji (lulus/gagal) dan hasil `npm test`.

**Keputusan yang harus disepakati dulu**
- Daftar field identitas final (atau kirim formulir/Google Form-nya).
- Daftar kategori relawan tetap final.
- Nama kolom mengikuti gaya `snake_case` yang sudah dipakai.

---

## Tahap 2 — Absen relawan tetap jadi nyata (ide 6, 8)

**Tujuan:** `absen-tetap.html` berhenti jadi mockup. PJ membuka web, melihat nama
yang ditugaskan di lokasinya pada tanggal itu, lalu mencatat kehadiran.

**Pekerjaan**
1. Lapisan data:
   - Query daftar penugasan aktif untuk (lokasi, tanggal).
   - Simpan absen harian: nip, tanggal, sesi, status, jam masuk, jam keluar,
     catatan, lokasi, dicatat_oleh.
   - Kunci unik (nip, tanggal, sesi) supaya tidak dobel.
   - Rekap harian per lokasi dan rekap per relawan per periode (dasar gaji nanti).
2. Halaman:
   - Pilih lokasi/PJ + tanggal (default hari ini).
   - Tabel nama otomatis dari penugasan; kolom status dan jam.
   - Penanda "di luar periode tugas" bila tanggal di luar rentang.
   - Simpan per baris dan simpan semua, dengan konfirmasi.
   - Hapus sisa data mockup di halaman tersebut.
3. Penugasan tidak pernah ditimpa: pindah proyek = baris baru di `relawan_penugasan`,
   baris lama ditutup dengan `tgl_selesai`. Absen lama tetap menempel ke penugasan lama.
4. Batas akses PJ diuji di sisi database, bukan hanya disembunyikan di tampilan.
5. Uji di database dev: 3 relawan, 2 lokasi, 2 PJ; uji akses, uji dobel, uji pindah lokasi.

**Hasil**
- `absen-tetap.html` + JS-nya tersambung database.
- Laporan uji akses admin vs PJ.
- Halaman bisa dipakai tanpa mengubah data produksi.

**Keputusan yang harus disepakati dulu**
- Relawan tetap yang absen di lokasi **bukan** tugasnya: diblokir, atau diterima
  tetapi dicatat sebagai temporer, atau diterima apa adanya.
- Status yang dipakai: hadir/izin/sakit/alpha saja, atau perlu tambahan
  (misalnya "dinas luar", "setengah hari").
- Apakah perlu sesi Pagi/Siang seperti `log_absensi` yang sudah ada, atau satu absen per hari.

---

## Tahap 3 — Absen relawan temporer jadi nyata (ide 7)

**Tujuan:** `absen-temporer.html` dipakai untuk mengubah rekap absen kertas menjadi data digital.

**Pekerjaan**
1. Samakan pola dengan halaman validasi/input yang sudah terbukti, jangan membuat mekanisme baru.
2. Input massal per hari: tempel daftar nama, pratinjau, lalu simpan.
3. Data temporer disimpan terpisah dari relawan tetap, tetapi tetap bisa dihitung
   sebagai bahan pertimbangan naik status (temporer → tetap).
4. Uji di database dev, termasuk perilaku saat nama ganda atau nama tidak dikenal.

**Hasil**
- `absen-temporer.html` tersambung database.
- Aturan pemisahan data tetap vs temporer terdokumentasi.

**Keputusan yang harus disepakati dulu**
- Cara menandai relawan temporer yang kemudian diangkat menjadi tetap.
- Sumber nama yang dipakai saat input massal (master atau ketik manual).

---

## Tahap 4 — Split / merge 3 dashboard (ide 3, 4)

**Tujuan:** tiga wajah web (tetap, temporer, gabungan) benar-benar berfungsi.

**Pekerjaan**
1. Putuskan bentuk split: tiga alamat/subdomain terpisah, atau satu web dengan tiga dashboard.
2. Isi dashboard tetap dan temporer dengan query nyata (sekarang masih mockup).
3. Dashboard gabungan menghitung keduanya tanpa double counting.
4. Cek akurasi data lama (poin 4 ide): tidak wajib karena pendataan tetap mulai 1 Des 2026,
   tetapi tetap disediakan skrip pemeriksaan (jumlah baris, duplikat, rentang tanggal).
5. Navigasi didaftarkan ulang sesuai struktur baru.

**Hasil**
- Tiga dashboard berfungsi dengan data nyata.
- Laporan akurasi data lama.

**Keputusan yang harus disepakati dulu**
- Split berupa subdomain terpisah atau satu aplikasi dengan tiga pilihan dashboard.
  Ini menentukan pekerjaan Caddy, sesi login, dan navigasi.
- Apakah login dipisah per web atau satu login untuk ketiganya.

---

## Tahap 5 — Dana masuk + bot Telegram (ide 9, bagian dana)

**Tujuan:** pencatatan dana masuk dari DPD bisa lewat web, dan nanti lewat bot Telegram.

**Pekerjaan**
1. Struktur data dana masuk: tanggal, asal DPD, zona, nominal, metode, bukti transfer, keterangan, sumber input (web/bot).
2. Ganti mockup `dana-masuk.html` dengan data nyata, termasuk rekap dan filter.
3. Aturan format pesan Telegram yang baku (DPD, zona, nominal, tanggal, bukti).
4. Bot Telegram: token disimpan di environment server, **tidak** di repo.
5. Pembacaan gambar bukti transfer (OCR) sebagai tahap lanjutan, dengan strategi hemat kuota
   dan selalu ada tombol konfirmasi manusia sebelum data disimpan.

**Hasil**
- Pencatatan dana masuk manual berfungsi penuh.
- Bot Telegram menerima format pesan dan menyimpan ke database setelah dikonfirmasi.

**Keputusan yang harus disepakati dulu**
- Format pesan Telegram yang final.
- Siapa yang berwenang mengoreksi data dana.
- Apakah OCR langsung menyimpan atau hanya mengisi formulir untuk dikonfirmasi.

**Catatan aturan:** fitur finansial tidak boleh diaktifkan sebagai fitur produksi
sebelum aturan bisnisnya disetujui pemilik proyek (`AGENTS.md` bagian 7).

---

## Tahap 6 — Gaji & barokahan (ide 9, bagian gaji)

**Tujuan:** rekap absen berubah menjadi daftar penerima barokahan yang bisa dicatat dan dipertanggungjawabkan.

**Pekerjaan**
1. Rekap absen per minggu/bulan dari data nyata (tetap dan temporer).
2. Alur persetujuan: usulan → konfirmasi atasan → catat pengeluaran.
3. Ganti mockup `gaji-barokahan.html` dengan data nyata.
4. Riwayat pembayaran tidak boleh diubah diam-diam; koreksi lewat catatan baru.

**Hasil**
- Rekap penerima dan pencatatan pengeluaran berfungsi.
- Jejak persetujuan tercatat.

**Keputusan yang harus disepakati dulu**
- Formula nominal, periode, dan siapa yang berhak menyetujui.
  **AI tidak menentukan nominal atau formula sendiri.**

---

## Aturan kerja yang berlaku di semua tahap

1. Tidak mengedit langsung di `main`. Selalu branch kerja.
2. Setiap tahap berhenti di titik yang disepakati: edit lokal → preview → push branch →
   PR → merge. Push/merge/deploy hanya atas perintah eksplisit.
3. Database produksi read-only secara default. Perubahan hanya setelah permintaan rilis.
4. Setiap perubahan database berbentuk file migrasi SQL yang bisa ditinjau di Git.
5. Sebelum migrasi produksi: backup, verifikasi checksum, uji restore, uji di database sementara.
6. Jangan memakai data asli sebagai data uji.
7. Jangan menonaktifkan login, sesi, RLS, atau pembatasan peran untuk memudahkan pengujian.
8. `npm test` harus lulus sebelum pekerjaan dinyatakan selesai.

---

## Hint dan catatan praktis

- **Preview lokal bukan produksi.** Preview di :5500 meneruskan semua permintaan ke
  `https://absen.kaseban.my.id`, artinya tombol simpan/hapus langsung menulis ke data
  produksi. Pakai preview hanya untuk melihat tampilan dan login. Uji tulis selalu di database dev.
- **Service worker bisa menipu.** Kalau perubahan tidak terlihat, cek Application →
  Service Workers, lalu Unregister + Clear site data.
- **CORS produksi terkunci satu origin.** Halaman yang dibuka dari alamat lain tidak bisa
  memanggil API produksi. Ini akan kembali menjadi masalah saat Tahap 4 (split web);
  putuskan lebih awal apakah tiap subdomain masuk daftar origin yang diizinkan.
- **Migrasi harus idempoten.** Pakai `IF NOT EXISTS`, dan jangan pernah menulis ulang
  migrasi lama yang sudah dijalankan.
- **Jangan menghapus riwayat.** Absen dan penugasan lama adalah dasar perhitungan gaji;
  koreksi dilakukan dengan baris baru, bukan penimpaan.
- **Uji RLS dengan dua akun nyata**, bukan hanya akun admin. Kebocoran paling sering
  terjadi pada peran PJ.
- **Kunci unik mencegah dobel** lebih murah daripada mendeteksi dobel setelah terjadi.
- **Nama kolom snake_case** dan konsisten antara database, JS, dan view.
- **Token bot, password, dan kunci API** hanya di environment server, tidak pernah di repo.
- **Satu tahap, satu tujuan.** Menyelesaikan satu tahap sampai teruji lebih cepat
  daripada mengerjakan tiga tahap setengah jadi.
- **Setiap akhir tahap**, minta ringkasan: apa yang berubah, apa yang belum,
  branch apa, sudah dipush atau belum, sudah masuk produksi atau belum.

---

## Status

Semua tahap: **belum dimulai**.
Tahap berikutnya yang diusulkan: **Tahap 0**, menunggu diskusi dan persetujuan pemilik proyek.
