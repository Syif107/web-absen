# Aturan Wajib AI Agent — Web Absen

File ini adalah aturan dasar proyek. Baca seluruh file ini sebelum memeriksa,
mengedit, menguji, melakukan commit, push, deploy, atau mengubah database.

## 1. Lingkungan Proyek

- Repository resmi: `Syif107/web-absen`.
- Branch produksi: `main`.
- Website produksi: `https://absen.kaseban.my.id`.
- Server produksi: `pustaka5`.
- Database produksi adalah PostgreSQL mandiri di Pustaka5, bukan Supabase cloud.
- Pustaka5 melakukan auto-deploy frontend dari `main` sekitar setiap dua menit.
- Push atau merge ke `main` dapat langsung mengubah website utama.
- Perangkat pengguna sudah pernah diundang ke tailnet yang sama dengan
  Pustaka5. Namun status koneksi dan izin Tailscale dapat berubah, sehingga AI
  wajib memeriksanya pada setiap sesi sebelum mengandalkan jalur tersebut.
- Saat perlu mengakses Pustaka5, periksa `tailscale status`, identitas perangkat,
  dan konektivitas ke hostname/MagicDNS Pustaka5 terlebih dahulu. Jangan
  mengandalkan IP Tailscale lama tanpa verifikasi.
- Jika koneksi Tailscale aktif dan ACL mengizinkan, utamakan jalur privat
  Tailscale. Gunakan Cloudflare SSH yang sudah disiapkan sebagai jalur cadangan;
  jangan membuka port SSH atau database ke internet.
- Staging privat belum boleh dianggap tersedia sebelum keberadaannya benar-benar
  diperiksa. Jangan mengarang alamat staging atau mengklaim staging aktif.

## 2. Aturan Keselamatan Utama

1. Jangan mengedit langsung di branch `main`.
2. Untuk pekerjaan perubahan, tarik `main` terbaru lalu buat branch baru dengan
   nama yang jelas, misalnya `fitur/filter-relawan` atau `perbaikan/login`.
3. Jangan melakukan push, membuat Pull Request, merge ke `main`, deploy, atau
   mengubah server hanya karena pengguna meminta "edit" atau "preview".
4. Setiap tahap memerlukan perintah pengguna yang jelas:
   - **Mulai edit**: buat branch dan edit lokal saja.
   - **Preview**: jalankan preview lokal, atau staging privat jika sudah tersedia.
   - **Push branch**: push hanya branch kerja, bukan `main`.
   - **Buat PR**: buat Pull Request, tetapi jangan merge.
   - **Merge/rilis produksi**: baru boleh merge ke `main` dan memantau deploy.
5. Jangan menonaktifkan login, pemeriksaan sesi, RLS, pembatasan peran, atau
   validasi keamanan untuk mempermudah pengujian.
6. Jangan menaruh password, token, private key, isi `.env`, atau kredensial di
   kode, commit, log, screenshot, maupun jawaban kepada pengguna.
7. Jangan menghapus atau menimpa perubahan pengguna yang tidak terkait.
8. Jika instruksi pengguna berpotensi menyentuh produksi tetapi tahapnya tidak
   jelas, berhenti dan tanyakan apakah yang dimaksud hanya lokal, staging, atau
   produksi.

## 3. Aturan Branch dan GitHub

- Sebelum mengedit, jalankan pemeriksaan branch dan status Git.
- Jika sedang berada di `main`, buat branch baru sebelum perubahan pertama.
- Jangan menggunakan `git push origin main` untuk pekerjaan biasa.
- Jangan melakukan force-push, reset keras, atau menghapus branch/data tanpa
  izin pengguna.
- Commit harus menjelaskan hasil, bukan sekadar "update".
- Push branch tidak sama dengan rilis produksi.
- Pull Request tidak sama dengan merge.
- Setelah merge ke `main`, pantau auto-deploy sampai commit yang benar aktif dan
  lakukan pemeriksaan kesehatan website.

## 4. Preview dan Staging

- Untuk perubahan tampilan tanpa database, utamakan preview lokal.
- Untuk fitur yang membutuhkan login/API/database, gunakan database development
  lokal atau database staging yang terpisah.
- Jangan menghubungkan preview lokal atau staging ke database produksi untuk
  operasi tulis.
- Jangan menggunakan data asli sebagai data uji. Gunakan data contoh atau data
  yang sudah disamarkan.
- Jika staging privat belum dikonfigurasi, jelaskan bahwa push branch saja tidak
  otomatis membuat alamat staging.
- Staging yang disarankan hanya dapat diakses melalui Tailscale dan menggunakan
  database terpisah dari produksi.

## 5. Database

- Database produksi bersifat **read-only secara default** bagi AI Agent.
- Diagnosis dan pemeriksaan boleh dilakukan secara read-only jika diperlukan.
- Perubahan struktur atau data produksi hanya boleh dilakukan setelah pengguna
  secara jelas meminta rilis/perubahan produksi.
- Setiap perubahan database harus dibuat sebagai file migrasi SQL yang dapat
  ditinjau dan dicatat di Git.
- Migrasi harus diuji pada database lokal atau salinan database terlebih dahulu.
- Sebelum migrasi produksi:
  1. buat backup baru;
  2. verifikasi checksum dan jumlah data;
  3. uji restore backup ke database sementara;
  4. jalankan migrasi di database sementara;
  5. pastikan pengujian lulus;
  6. baru jalankan migrasi produksi.
- Jangan menjalankan ulang migrasi lama secara sembarangan.
- Jangan mengubah atau menghapus riwayat absensi dan penugasan lama.
- Pastikan akses admin, PJ/koordinator, dan lokasi proyek tetap dibatasi di sisi
  database, bukan hanya disembunyikan pada tampilan.

## 6. Pemeriksaan Wajib

Sebelum menyatakan pekerjaan selesai:

- Periksa diff dan pastikan tidak ada kredensial atau file yang tidak terkait.
- Jalankan seluruh pengujian proyek yang relevan.
- Jalankan pemeriksaan sintaks untuk file yang diubah.
- Pastikan login dan pemeriksaan sesi tetap aktif.
- Untuk fitur database, uji hak akses admin dan PJ/koordinator.
- Untuk produksi, periksa website, autentikasi, REST API, commit aktif, dan log
  auto-deploy.
- Laporkan dengan jelas apa yang berubah, apa yang belum berubah, branch yang
  digunakan, apakah sudah dipush, apakah sudah dibuat PR, dan apakah sudah
  masuk produksi.

## 7. Batas Fitur

- Dana masuk, gaji/barokahan, dan bot Telegram **bukan bagian web-absen**. Semuanya
  dikelola di aplikasi terpisah `~/apps/database-relawan-dpd`. Jangan membuat halaman,
  menu, skrip, migrasi, atau tautan untuk fitur itu di repo ini.
- Jangan membuat keputusan nominal, formula, atau hak akses finansial sendiri.
- Halaman mockup tidak boleh dipresentasikan sebagai data nyata.

## 8. Fitur dalam pengerjaan di branch

- Sebagian fitur sudah diuji tetapi **hanya ada di branch kerja** (mis. `fitur/import-csv-zona-pusat`);
  produksi yang menjalankan `main` belum menampilkannya. Jangan menyimpulkan fitur itu tidak dipakai
  lalu menghapus atau menggantinya.
- Sebelum menghapus/mengganti apa pun pada alur import daftar ulang atau zona pusat/otonom, baca
  `LANJUTKAN.md` §9 dan `TODO-IMPORT-CSV.md` §6.
- Jangan mengubah keputusan pemilik yang tercatat di `TODO-IMPORT-CSV.md` §3: nomor KTA disimpan
  persis, baris tanpa KTA tetap masuk dengan penanda, dan zona pusat/otonom bukan Jombang.

## 9. Arti Perintah Singkat Pengguna

- **"Mulai edit"** → branch baru, edit lokal, uji; tanpa push/deploy.
- **"Preview"** → jalankan lokal/staging privat; tanpa produksi.
- **"Push branch"** → push branch kerja saja; tanpa PR/merge kecuali diminta.
- **"Buat PR"** → buat PR dan laporkan; jangan merge.
- **"Sudah cocok, merge"** → merge PR ke `main`, pantau auto-deploy dan cek
  produksi.
- **"Cek saja"** → read-only; jangan mengubah file, server, atau database.

Jika kata-kata pengguna berbeda tetapi maksudnya jelas, ikuti maksudnya dengan
batas keselamatan yang sama.
