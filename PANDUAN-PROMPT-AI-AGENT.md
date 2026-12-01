# Panduan Prompt AI Agent untuk Web Absen

Panduan ini berisi prompt siap salin untuk mengembangkan Web Absen tanpa
langsung mengubah `absen.kaseban.my.id` atau database produksi Pustaka5.

## Ringkasan Alur

```text
Tarik main terbaru
        ↓
Buat branch kerja
        ↓
Edit dan uji
        ↓
Preview lokal / staging privat
        ↓
Push branch
        ↓
Buat Pull Request
        ↓
Saya periksa dan menyetujui
        ↓
Merge ke main
        ↓
Auto-deploy ke website utama
```

> Penting: push ke branch tidak mengubah website utama. Website utama berubah
> setelah perubahan masuk ke branch `main`.

## 1. Memulai Pekerjaan Baru

Gunakan prompt ini sebelum meminta perubahan apa pun:

```text
Tarik branch main terbaru dari repository Syif107/web-absen. Periksa status Git
dan buat branch baru bernama fitur/[nama-fitur-yang-singkat]. Kerjakan seluruh
perubahan hanya di branch tersebut. Jangan edit langsung di main, jangan push,
jangan membuat Pull Request, jangan deploy, dan jangan mengubah database
produksi Pustaka5 sebelum saya meminta tahap berikutnya.

Perubahan yang saya inginkan:
[tuliskan perubahan di sini]

Setelah selesai, jalankan pengujian dan jelaskan file yang berubah serta cara
melihat preview-nya.
```

Contoh nama branch:

- `fitur/filter-relawan`
- `fitur/dashboard-pj-masjid`
- `perbaikan-tampilan-login`
- `perbaikan-validasi-absen`

## 2. Perubahan Tampilan Saja

```text
Kerjakan perubahan tampilan berikut di branch kerja yang terpisah dari main:
[jelaskan warna, teks, tombol, susunan, atau halaman yang diinginkan].

Jangan mengubah database, login, hak akses, konfigurasi server, atau website
produksi. Jalankan preview lokal dan berikan alamat localhost yang bisa saya
buka. Jika preview lokal gagal, jelaskan penyebabnya tanpa menghubungkan aplikasi
ke database produksi.
```

## 3. Perubahan yang Melibatkan Database

```text
Fitur ini membutuhkan perubahan database:
[jelaskan kebutuhan fiturnya].

Buat implementasi di branch baru. Gunakan database development lokal atau
database staging yang terpisah. Buat perubahan database sebagai file migrasi
SQL baru, jangan mengubah data produksi dan jangan menjalankan migrasi di
Pustaka5. Uji migrasi, rollback, validasi data, dan hak akses admin/PJ. Setelah
selesai, berikan laporan hasil pengujian dan tunggu persetujuan saya.
```

## 4. Meminta Preview Lokal

```text
Jalankan preview lokal dari branch yang sedang dikerjakan. Jangan push atau
merge ke main dan jangan memakai database produksi. Berikan alamat localhost
yang harus saya buka, akun uji jika diperlukan, serta bagian yang perlu saya
periksa. Biarkan preview berjalan sampai saya selesai memeriksa.
```

Jika fitur membutuhkan database tetapi lingkungan lokal belum tersedia:

```text
Periksa apakah lingkungan development lokal Web Absen beserta database uji sudah
tersedia. Jika belum, jangan memakai database produksi. Jelaskan komponen yang
belum tersedia dan siapkan lingkungan lokal yang terpisah jika aman dilakukan.
Jangan deploy atau mengubah Pustaka5 tanpa persetujuan saya.
```

## 5. Meminta Preview Staging Privat

Gunakan ini setelah staging Tailscale benar-benar sudah dibuat:

```text
Deploy branch kerja saat ini ke staging privat Web Absen yang hanya dapat
diakses melalui Tailscale. Gunakan database staging, bukan database produksi.
Jangan mengubah branch main atau absen.kaseban.my.id. Setelah selesai, berikan
alamat staging, commit yang aktif, hasil pengujian, dan hal-hal yang harus saya
periksa.
```

Jika staging belum dibuat:

```text
Periksa secara read-only apakah staging privat Web Absen sudah tersedia. Jangan
menganggap staging ada hanya karena branch sudah dipush. Jika belum ada, buat
rencana staging melalui Tailscale dengan database terpisah, tetapi jangan
melakukan perubahan server sampai saya menyetujuinya.
```

Catatan akses: perangkat Anda sudah pernah diundang ke tailnet yang sama dengan
Pustaka5. AI Agent tetap harus memeriksa `tailscale status` dan izin akses pada
setiap sesi karena koneksi, hostname, IP, atau ACL dapat berubah. Jangan membuka
SSH maupun database Pustaka5 langsung ke internet.

## 6. Meminta Revisi Setelah Preview

```text
Preview belum cocok. Tetap gunakan branch kerja yang sama dan jangan menyentuh
main atau produksi.

Perbaikan yang saya minta:
1. [perbaikan pertama]
2. [perbaikan kedua]
3. [perbaikan berikutnya]

Setelah diperbaiki, jalankan ulang pengujian dan perbarui preview. Jangan push,
buat PR, atau merge sebelum saya meminta.
```

## 7. Menyimpan Branch ke GitHub

```text
Hasil lokal sudah cukup untuk disimpan. Periksa diff dan pastikan tidak ada
password, token, file .env, data asli, atau perubahan yang tidak berkaitan.
Jalankan semua pengujian. Jika lulus, commit dengan pesan yang jelas lalu push
hanya branch kerja saat ini ke GitHub. Jangan push atau merge ke main dan jangan
mengubah website produksi. Berikan nama branch, commit, dan tautan GitHub-nya.
```

## 8. Membuat Pull Request Tanpa Merge

```text
Preview sudah cocok. Perbarui branch dari main jika diperlukan, selesaikan
konflik dengan aman, lalu jalankan seluruh pengujian. Buat Pull Request menuju
main dengan ringkasan perubahan, risiko, hasil pengujian, dan cara rollback.
Jangan merge Pull Request tersebut. Berikan tautannya agar saya bisa memeriksa.
```

## 9. Menyetujui Rilis Tanpa Perubahan Database

```text
Pull Request sudah saya periksa dan saya setujui. Pastikan pengujian terakhir
lulus, lalu merge Pull Request ke main. Pantau auto-deploy Pustaka5 sampai commit
baru aktif di absen.kaseban.my.id. Periksa login, halaman utama, fitur yang
diubah, REST API, autentikasi, dan log deploy. Jika pemeriksaan gagal, hentikan
dan lakukan rollback ke versi terakhir yang sehat. Laporkan hasil akhirnya.
```

## 10. Menyetujui Rilis dengan Migrasi Database

```text
Saya menyetujui rilis fitur ini ke produksi. Sebelum menyentuh database
Pustaka5, buat backup baru, verifikasi checksum dan jumlah data, uji restore ke
database sementara, lalu jalankan migrasi pada database sementara. Pastikan
pengujian data dan hak akses lulus.

Jika semua tahap aman, jalankan migrasi produksi, verifikasi jumlah data tidak
berubah secara tidak semestinya, kemudian merge Pull Request ke main dan pantau
auto-deploy. Jika salah satu tahap gagal, jangan lanjutkan ke produksi dan
laporkan kegagalannya. Jangan pernah menampilkan kredensial di laporan.
```

## 11. Meminta Pemeriksaan Saja

```text
Cek masalah berikut secara read-only:
[jelaskan masalah].

Jangan mengedit file, membuat commit, push, deploy, merestart layanan, atau
mengubah database. Berikan penyebab yang ditemukan, bukti pemeriksaan, tingkat
risiko, dan saran perbaikannya. Tunggu perintah saya sebelum memperbaiki.
```

## 12. Membatalkan Pekerjaan

```text
Batalkan pekerjaan pada branch ini. Jangan menghapus branch atau perubahan
secara permanen. Pastikan main dan produksi tidak berubah, lalu jelaskan posisi
terakhir pekerjaan dan cara melanjutkannya kembali jika nanti diperlukan.
```

## 13. Rollback Produksi

Gunakan hanya jika versi produksi benar-benar bermasalah:

```text
Versi produksi terbaru bermasalah. Periksa commit aktif dan log secara read-only,
lalu kembalikan frontend ke commit terakhir yang terbukti sehat. Jangan
melakukan rollback database secara otomatis. Jika masalah melibatkan database,
hentikan operasi tulis bila aman dan jelaskan pilihan pemulihan sebelum
menjalankannya. Setelah frontend pulih, periksa login, API, dan fitur utama serta
laporkan commit yang aktif.
```

## 14. Prompt Singkat Harian

Jika tidak ingin memakai prompt panjang, gunakan format berikut:

```text
TAHAP: MULAI EDIT
LINGKUNGAN: LOKAL
PRODUKSI: JANGAN DIUBAH
DATABASE PRODUKSI: JANGAN DIAKSES UNTUK MENULIS
PERMINTAAN: [tuliskan perubahan]
SELESAI JIKA: perubahan selesai, tes lulus, dan preview lokal tersedia.
```

Untuk tahap lain, ganti nilai `TAHAP` menjadi salah satu ini:

- `PREVIEW LOKAL`
- `PREVIEW STAGING`
- `PUSH BRANCH`
- `BUAT PR TANPA MERGE`
- `MERGE DAN RILIS PRODUKSI`
- `CEK SAJA`

## Checklist Pribadi Sebelum Menyetujui Merge

- [ ] Saya sudah membuka preview.
- [ ] Tampilan di HP dan komputer sudah diperiksa.
- [ ] Login dan logout masih bekerja.
- [ ] Hak akses admin dan PJ tidak tercampur.
- [ ] Data yang ditampilkan bukan data mockup.
- [ ] Tidak ada password atau token di GitHub.
- [ ] Jika ada migrasi database, backup dan uji restore sudah berhasil.
- [ ] Pull Request menjelaskan perubahan dan cara rollback.
- [ ] Saya memang sudah siap mengubah website utama.
