# AGENTS.md (peta proyek ringkas)

## Stack & Entry Point
- Web statis: HTML + CSS + JavaScript vanilla (tanpa framework JS). Tailwind CSS via CLI (package.json: uild:css -> css/tailwind-input.css => css/tailwind.min.css, config 	ailwind.config.js).
- Data/Backend: Supabase (deps supabase-js; klien di js/supabase-config.js). PWA: manifest.json, service worker sw.js.
- Entry/main (contoh): index.html, login.html, dashboard dashboard-*.html, absensi bsen-*.html, input.html, 
iwayat*.html, master.html di root.

## Peta Folder Penting
- Root (level 1): banyak halaman HTML utama + sw.js, manifest.json, package.json, 	ailwind.config.js.
- js/ (logika/frontend): modul per halaman/util, contoh pp.js, domain.js, supabase-config.js, 	able-core.js, 	heme.js, plus *.js sesuai halaman (mis. dashboard.js, bsen-tetap.js, laporan.js).
- css/: style.css, 	ailwind-input.css, 	ailwind.min.css.
- ssets/: ikon/gambar statis (contoh icon.png, avicon.png, icon-192.png).
- db/: skrip/migrasi SQL bertahap (ase*.sql, udit_duplikat.sql) sebagai referensi skema/data.
- deploy/, 	ests/: aset deploy/config dan pengujian (cek bila perlu).
- Baca file relevan tugas secara selektif; hindari scan penuh folder berat saat eksplorasi rutin.
- Abaikan saat eksplorasi rutin: 
ode_modules/, .git/, endor/, storage/, dist/, uild/, file .log/.sql output.

## Aturan Kerja
- **Jangan garap/deploy ke Pustaka5** (SSH, DB, copy ke `/home/pustaka5/web-absen-public`, Docker/Caddy/db) **sebelum user minta "post/deploy"**. Kerjakan/validasi lokal dulu.
- Sumber implementasi PJ saat ini: `Z:\web-absen-pj` (lebih lengkap). Jangan deploy PJ dari `Z:\web-absen` sebelum disinkronkan, untuk hindari regresi.

## Estafet Terakhir
- **Tujuan Aktif:** Fitur absen PJ 2 kategori (Relawan Tetap + Temporer/Kerja Bakti) + pantau admin.
﻿- **Selesai (sesi ini):** DEPLOY FASE45/46 SELESAI. `db/fase45_temporer_bidang_org.sql` + `db/fase46_dashboard_pj_view.sql` sudah di-apply ke DB Pustaka5, `NOTIFY pgrst, 'reload schema'` sudah dijalankan (uji REST 8 argumen → 400 P0001 "Daftar nama wajib diisi", bukan 404), uji simpan+daftar bidang/org dengan ROLLBACK sukses dan bersih. Frontend produksi sudah di-upload dari `Z:\web-absen-pj`: `pj.html` (`pj.js?v=9`), `js/pj.js` (parser 6 kolom + fallback RPC 6 argumen), `js/dashboard.js?v=42`, `js/riwayat.js?v=3`. Preview `100.73.11.44:5600` juga sudah disamakan. View `v_absen_pj_dashboard` terisi: tetap 2 baris, temporer 1 baris. Test: `web-absen` 115/115, `web-absen-pj` 131/131, `node --check js/pj.js` OK.
  - Fase43 temporer PJ (tabel sendiri `absen_pj_temporer`, bukan `log_absensi`): migration `db/fase43_pj_temporer_kerja_bakti.sql` + RPC `pj_temporer_simpan/daftar/hapus/riwayat` + RPC admin `admin_riwayat_pj_temporer`.
  - UI PJ (`pj.html`, `js/pj.js?v=9`): tab **Relawan Tetap** / **Temporer / Kerja Bakti** (nama bebas per baris, simpan/daftar/hapus/riwayat temporer).
  - UI admin (`riwayat.html`, `js/riwayat.js?v=2`): filter sumber **Log Absensi / Temporer PJ / Semua Sumber**; baris temporer PJ ditandai dan dikelola dari PJ.
  - Fase43 sudah di-apply ke DB Pustaka5 (COMMIT). Frontend produksi sudah di-deploy dari `Z:\web-absen-pj` ke `/home/pustaka5/web-absen-public` (`pj.html, js/pj.js, riwayat.html, js/riwayat.js`).
  - Regresi sempat terjadi karena deploy PJ dari `Z:\web-absen` (baseline lama); sudah diperbaiki dengan redeploy versi `Z:\web-absen-pj` + port fitur temporer.
  - File PJ/riwayat `Z:\web-absen` sudah disamakan dengan `Z:\web-absen-pj` untuk preview lokal.
  - Audit 400 `P0001` `pj_absen`: payload frontend benar (`p_sesi` Pagi/Malam); penyebab jam `00:19` di luar window (Pagi 08:00-16:00, Malam 19:00-00:00). Migration lokal `db/fase44_toleransi_malam_01.sql` + test `tests/fase44-toleransi-malam.test.mjs`: Malam ditoleransi s.d. 01:00 Jakarta, Pagi tidak diubah, tanggal tetap `tanggal_jakarta()`, `pj_identitas` menampilkan jam tutup efektif. Test `web-absen` 107/107, `web-absen-pj` 123/123.
﻿- **Selesai (sesi ini):** DEPLOY FASE45/46 SELESAI. `db/fase45_temporer_bidang_org.sql` + `db/fase46_dashboard_pj_view.sql` sudah di-apply ke DB Pustaka5, `NOTIFY pgrst, 'reload schema'` sudah dijalankan (uji REST 8 argumen → 400 P0001 "Daftar nama wajib diisi", bukan 404), uji simpan+daftar bidang/org dengan ROLLBACK sukses dan bersih. Frontend produksi sudah di-upload dari `Z:\web-absen-pj`: `pj.html` (`pj.js?v=9`), `js/pj.js` (parser 6 kolom + fallback RPC 6 argumen), `js/dashboard.js?v=42`, `js/riwayat.js?v=3`. Preview `100.73.11.44:5600` juga sudah disamakan. View `v_absen_pj_dashboard` terisi: tetap 2 baris, temporer 1 baris. Test: `web-absen` 115/115, `web-absen-pj` 131/131, `node --check js/pj.js` OK.
﻿- **Next Action:** Verifikasi UI produksi dengan hard refresh: preview 6 kolom + simpan temporer (bidang/org kini tersimpan kolom asli, fallback tidak terpakai), riwayat admin sumber Temporer PJ menampilkan bidang/organisasi, KPI dashboard berisi absen PJ tetap/temporer. Uji Masuk Malam jam `00:xx-01:00` ditunda karena `server_jam` saat deploy sudah `01:07` (di luar window); lakukan antara 19:00-01:00 WIB. Tidak ada migration/upload tertunda.
- **Jangan Ubah:** `js/domain.js` (`LOKASI_PROYEK_*`) dan dropdown lokasi `akun-pj.html`/`input.html` yang sudah fix. `input.js` sengaja tidak disentuh; parser disalin ke `pj.js` dengan prefiks `pjTemp`.
- **Catatan:** Fase36/37 belum diterapkan; fase36 tidak kompatibel apa adanya (drop `foto_url/alamat`). Repo `web-absen` vs `web-absen-pj` masih divergen di luar file PJ/riwayat/dashboard yang sudah disamakan. Status “Terdaftar” pada preview temporer memakai `pj_cari_master` (relawan tetap, maks. 50 hasil), bukan Master penuh seperti `input.html`.

## Catatan Update 2026-12-16 — Audit Fungsi & Perbaikan

**Konteks:** permintaan "audit semua file dan fungsi web yang dicurigai tidak berfungsi". `npm test` saat itu 115/115 hijau, tetapi seluruh test adalah regex statis, jadi audit memakai tiga lapis bukti (statis → VM → probe REST read-only).

**Alat audit baru (pakai ulang, jangan ditulis dari nol):**
- `tools/audit/pindai-halaman.mjs` — tabrakan deklarasi top-level antar skrip yang dimuat satu halaman (const/let ganda = SyntaxError, seluruh file kedua batal) + `getElementById` yang tidak ada di halaman dan tidak dibuat dinamis.
- `tools/audit/pindai-rpc.mjs` — setiap `callSupabaseRpc('x')` di `js/*.js` dibandingkan dengan `FUNCTION` di `db/*.sql`.
- `tools/audit/muat-halaman.mjs` — memuat 22 halaman di Node VM, skrip eksternal + inline dijalankan berurutan dalam satu scope global dengan DOM stub. Sudah diuji bisa menangkap `SyntaxError` + `ReferenceError` berantai pada halaman rekaan di `/tmp`.
- Batasan ketiganya: regex top-level (kolom 0), bukan parser JS penuh; dan VM membuktikan urutan/nama, bukan render visual.

**Diperbaiki — 3 commit:**
- `2d63fe5` — `dashboard-gabungan.html` error total. `const SESI_TETAP` ada di `js/absen-tetap.js:12` **dan** `js/absen-temporer.js:23`; halaman memuat keduanya sehingga deklarasi kedua melempar `SyntaxError` dan seluruh `absen-temporer.js` tidak dieksekusi → `stateTemporer`/`muatDataAbsenTemporer` undefined → inline script halaman `ReferenceError`. Perbaikan: `SESI_TETAP`→`SESI_TEMPORER` (8 pemakaian) + `js/absen-temporer.js?v=2` di `absen-temporer.html`, `dashboard-temporer.html`, `dashboard-gabungan.html`. Ikut: `.hermes/` masuk `.gitignore`, `tests/fase47` (3 test).
- `1cb1648` — `master.html` kurang dua id yang dibaca `js/master.js` tanpa guard: `#ringkasanMasterDuplikat` (`perbaruiRingkasanDuplikat` master.js:585, dipanggil :906) dan `#editIdentitasFields` (`<details>` Identitas Relawan, auto-open di master.js:1140 & :1223). Guard `if (blok)` membuat keduanya diam: angka duplikat 0 selamanya dan blok identitas tidak pernah auto-terbuka.
- `f47b719` — RPC `kelola_relawan_penugasan` tidak pernah ada (tidak ada `FUNCTION` di `db/`; produksi menjawab `404 PGRST202`). Penugasan sudah dipelihara RPC penyimpanan master sendiri: `simpan_personel_v5` (`db/fase26_master_identitas_relawan.sql:193-227`) dan `v4` (`db/fase24_relawan_tetap.sql:353-380`), memakai parameter yang sama. Panggilan + fungsi `kelolaPenugasan` dihapus, diganti komentar penjelas. Gejala lama: toast "migrasi fase25 belum dijalankan" disusul toast "Data penugasan berhasil disimpan", lalu `tutupModalEdit()`/`loadMasterData()` jalan dua kali. `tests/fase47` mengunci kontrak "setiap RPC yang dipanggil `js/*.js` ada di `db/*.sql`".

**Verifikasi akhir unit ini:** `npm test` 120/120; `pindai-halaman` 22 halaman 0 fatal; `muat-halaman` 22 halaman 0 error; `pindai-rpc` 37 RPC dipanggil / 107 di `db/` / 0 tanpa definisi; preview `:5600` hash disk = served untuk setiap file yang diubah. Database produksi **tidak disentuh** (tanpa DDL/DML).

**Sengaja belum dikerjakan (jangan diulang tanpa keputusan pemilik):**
- `pjSimpanTemporer` (`js/pj.js:944`) fungsi mati; jalur yang terpasang `pjTemporerSubmit` (`pj.html:210`). Dikunci `tests/fase43-temporer-pj.test.mjs:33` dan `tests/fase45-temporer-preview.test.mjs:43`, dan `js/pj.js` membawa 1025 baris belum commit → menghapusnya berarti mengubah unit lain.
- Modal `#modalImportCSV` (`master.html:646`) + `bukaModalImportCSV/tutupModalImportCSV/resetImportCSV/submitImportCSV` tanpa pemicu; alur aktif `bukaModalImportDaftarUlang` (`master.html:96`). Keputusan produk.
- `#editPersonelKhususFields` (`js/master.js:1238`) tidak ada di `master.html`, tetapi field khusus memang sengaja disembunyikan (`<div class="hidden" aria-hidden="true">`, "tidak ditampilkan di form manual") → sisa kode, bukan bug.
- `showToast` dideklarasikan di `js/app.js:43` dan `js/absen-sektor.js:334`; `absen-sektor.html` memuat keduanya sehingga versi `absen-sektor.js` menimpa (legal, bukan error). Belum diseragamkan.

**Positif palsu — jangan dikejar lagi:** `excelFilterPopup` dibuat dinamis di `js/app.js:313`; `inputLokasi`/`inputLokasiCustom` opsional (`js/app.js:221`); `dashboard-tetap.html`/`dashboard-temporer.html` memang tanpa id form (guard `if (!tbody) return` di `js/absen-tetap.js:147`); `pj.html` & `zona.html` orphan dari menu adalah desain.

**Next Action unit ini:** satu query read-only di Pustaka5 untuk memastikan badan `simpan_personel_v5` di produksi masih memuat blok penugasan:
```sql
SELECT proname, position('relawan_penugasan' in prosrc) > 0 AS menyentuh_penugasan
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND proname IN ('simpan_personel_v4','simpan_personel_v5');
```
Harus `t` untuk kedua baris. Kalau `simpan_personel_v5` = `f`, **jangan rilis `f47b719`** — yang perlu dilengkapi v5 produksi, bukan klien.

**Catatan git penting:** working tree masih membawa pekerjaan fase42-46 yang belum di-commit (`js/pj.js` 1025 baris, `js/master.js` 285+ baris, `master.html` 45+ baris, rewrite `AGENTS.md` 141→37 baris, 10 dokumen `.md` terhapus, `absen-sektor.html` + `js/absen-sektor.js` sudah ter-stage, 9 file `db/`+`tests/` baru). Karena itu commit unit ini tidak memakai `git add <file>` penuh untuk file yang bercampur: dibuat patch dari versi `HEAD` + edit sendiri lalu `git apply --cached`, sehingga commit hanya memuat hunk miliknya. `git commit` juga meng-commit seluruh index — cek `git diff --cached --name-only` sebelum commit, dan kembalikan status staged `absen-sektor.*` setelahnya.

## Catatan Sesi 2026-12-16 — Penyatuan Dashboard & Riwayat PJ (branch `fitur/dashboard-relawan-terpadu`)

**Sudah selesai sebelum unit ini (baseline):**
- Baseline branch `fitur/masa-kerja-zona` (commit `18af7bd`) sudah di-push ke `origin`; branch kerja `fitur/dashboard-relawan-terpadu` dibuat dari commit tersebut di folder kanonik `Z:\web-absen`.
- Sumber live `:5600` = `Z:\web-absen`. Kontrak database yang sudah ada dan dipakai ulang: `v_absen_pj_dashboard` (Fase46, penggabung absen PJ tetap `hadir` + `absen_pj_temporer`), `admin_riwayat_tetap` (Fase37), `admin_riwayat_pj_temporer` (Fase43/45), `pj_riwayat`, `pj_temporer_riwayat` (Fase45), serta `master_relawan.status_relawan` (`tetap`/`temporer`, default `temporer`).
- Tidak menambah/mengubah DDL database produksi pada unit ini; frontend memakai view/RPC yang sudah ada.

**Rencana yang akan dikerjakan di branch ini:**
1. `index.html` + `js/dashboard.js`: filter Keaktifan Relawan Semua/Tetap/Temporer untuk KPI kehadiran, grafik, top relawan, live feed, modal rincian, dan rekap harian. Baris log manual/Google Form diklasifikasikan lewat `status_relawan` master (default `temporer` bila tidak bertanda `tetap`); baris PJ memakai `kategori` view. `dashboard-tetap.html`, `dashboard-temporer.html`, `dashboard-gabungan.html` jadi pengalih ke `index.html?status=...`; menu ganda dihapus dari `js/app.js`.
2. `riwayat.html` + `js/riwayat.js`: satu riwayat admin dengan default `Semua Sumber` = log kanonik + PJ tetap + PJ temporer; badge sumber/status, filter sumber (`semua`, `log`, `tetap_pj`, `temporer_pj`), perbaikan argumen periode RPC temporer (`periode.mulai`/`periode.selesai`), fallback view lokasi untuk non-admin, dan tautan `riwayat-tetap.html` dihapus/dialihkan.
3. `pj.html` + `js/pj.js`: riwayat PJ punya opsi `Semua (Tetap + Temporer)` sebagai default yang memuat `pj_riwayat` + `pj_temporer_riwayat` dalam satu tabel bertanda.
4. `js/laporan.js`, `js/kalender.js`, `js/statistik.js`, `js/export-rekap.js`: mengambil/menggabungkan `v_absen_pj_dashboard` ke sumber log kanonik, dedupe slot agar laporan/ekspor tidak menghitung ganda, tetap memasukkan personel PJ yang tidak ada di master reguler.
5. Uji: sesuaikan/tambah `tests/*.test.mjs`, jalankan `npm test` dan alat audit `tools/audit/*`; naikkan versi cache `sw.js`; catat hasil akhir di AGENTS.md, commit, dan push branch.

**Hasil akhir (selesai diimplementasikan di branch ini):**
- **Dashboard terpadu (`index.html`, `js/dashboard.js`)**: ditambahkan filter `#filterKeaktifan` `Semua Relawan` / `Relawan Tetap` / `Relawan Temporer` (tersinkron ke URL `?status=` dan `?kategori=`) yang menyaring KPI, grafik, top relawan, live feed, modal rincian, dan rekap harian. Klasifikasi baris log memakai `v_personel_terpadu_v3.status_relawan`; baris PJ memakai `v_absen_pj_dashboard.kategori`; personel tanpa status/tidak terdaftar default `temporer`. Menu ganda di `js/app.js` dihapus; `dashboard-tetap.html`, `dashboard-temporer.html`, `dashboard-gabungan.html` kini redirect ke `index.html?status=...`. Rekap harian juga melakukan dedupe log vs PJ.
- **Riwayat terpadu (`riwayat.html`, `js/riwayat.js`)**: default sumber `Semua Sumber` menggabungkan log/manual + PJ tetap (`admin_riwayat_tetap`) + PJ temporer (`admin_riwayat_pj_temporer`), termasuk badge sumber/status dan mode read-only untuk baris PJ. Rentang admin tetap dipecah otomatis per <=93 hari agar filter bulan/tahun tidak ditolak RPC; fallback non-admin memakai view `v_absen_pj_dashboard` yang tetap terfilter lokasi. `riwayat-tetap.html` dialihkan ke `riwayat.html?sumber=tetap_pj`; tautan lama dihapus. Filter "Belum terhubung" hanya untuk baris log.
- **Riwayat PJ (`pj.html`, `js/pj.js`)**: opsi `Semua (Tetap + Temporer)` menjadi default dan memuat `pj_riwayat` + `pj_temporer_riwayat` paralel (`Promise.allSettled`), diurutkan dan ditandai sumbernya; error satu sumber tidak mengosongkan sumber lain. Versi skrip dinaikkan ke `pj.js?v=10`.
- **Laporan, kalender, statistik, ekspor (`js/laporan.js`, `js/kalender.js`, `js/statistik.js`, `js/export-rekap.js`)**: ikut mengambil `v_absen_pj_dashboard`, menggabungkan dengan log kanonik, dedupe slot absen (termasuk normalisasi sesi `Siang` -> `Pagi`) agar tidak double count, dan menerima personel PJ yang tidak ada di master reguler dengan label jenis PJ Tetap/Temporer. Kalender ikut memilih `nip` agar dedupe akurat.
- **Cache/aset**: versi skrip dinaikkan (`app.js?v=43`, `dashboard.js?v=43`, `riwayat.js?v=4`, `pj.js?v=10`, laporan/kalender/statistik/export-rekap `?v=42`) dan cache SW menjadi `relawansync-v42-self-host-cache`. Test lama disesuaikan dan ditambah `tests/fase48-relawan-terpadu.test.mjs` (uji VM klasifikasi status, pemecahan rentang RPC, merge/dedupe laporan, kalender, statistik, ekspor).
- **Verifikasi**: `npm test` 126/126 lulus; `node --check` seluruh JS yang diubah lulus; `tools/audit/pindai-halaman.mjs` 22 halaman 0 fatal (hanya ID opsional lama yang memang dinamis), `pindai-rpc.mjs` 37 RPC dipanggil / 107 definisi / 0 tanpa definisi, `muat-halaman.mjs` 22 halaman 0 error. Preview `http://100.73.11.44:5600` sudah menyajikan perubahan `index.html`, `js/dashboard.js`, `riwayat.html`, `js/riwayat.js`, `pj.html`, dan halaman redirect.
- **Batasan**: tidak ada DDL/DML database baru; seluruh perubahan memakai kolom/view/RPC yang sudah ada. Tidak menyentuh `js/domain.js`, `js/input.js`, maupun file untracked `Microsoft/`, `fix_test.cjs`, `tmp_fix.mjs`.

## Catatan Sesi 2026-12-16 - Perbaikan Koneksi Absen PJ ke Admin (lanjutan)

**Latar / diagnosis:**
- User membuat 2 akun PJ lokasi dan tes absen di `pj.html` berhasil, tetapi data absen tidak muncul di dashboard/halaman admin.
- Penyebab utama ada di izin database: `db/fase43_pj_temporer_kerja_bakti.sql:39` mencabut semua izin tabel `public.absen_pj_temporer` dari `authenticated` tanpa pernah memberi `GRANT SELECT`; sementara `db/fase46_dashboard_pj_view.sql` membuat `v_absen_pj_dashboard` dengan `security_invoker = true` sehingga query view oleh akun admin (`authenticated`) gagal membaca tabel dasar `absen_pj_temporer`.
- `js/dashboard.js` menangkap error view lalu mengembalikan `[]`, sehingga dashboard seolah kosong. RPC PJ (`pj_absen`, `pj_temporer_simpan`, `pj_riwayat`, `pj_temporer_riwayat`) memakai `SECURITY DEFINER`, jadi absen PJ tetap tersimpan dan terlihat di `pj.html`.
- Produksi `https://absen.kaseban.my.id` masih menyajikan aset sebelum branch ini (`dashboard.js?v=42`, `riwayat.js?v=3`, `pj.js?v=9`); riwayat admin produksi belum memuat PJ tetap (`admin_riwayat_tetap`). Preview `http://100.73.11.44:5600` sudah menyajikan branch (`v=43`, `v=4`, `v=10`) tetapi tetap terkena masalah izin view untuk dashboard/laporan.

**Rencana perbaikan yang akan dikerjakan:**
1. Tambahkan migrasi SQL baru (tidak mengubah migrasi lama yang sudah diterapkan) untuk memberi `GRANT SELECT ON TABLE public.absen_pj_temporer TO authenticated`, mempertahankan RLS `absen_pj_temporer_admin_select` (anon tetap ditolak, hanya admin yang lolos), dan memastikan view tetap dapat diakses `authenticated`. Sertakan komentar verifikasi izin.
2. Tambahkan test regresi yang memastikan migrasi baru memberi grant SELECT ke `authenticated` dan view memakai `security_invoker = true` dengan dukungan grant tersebut; jalankan seluruh `npm test` dan audit halaman/RPC.
3. Perbarui AGENTS.md dengan hasil akhir, commit, dan push branch. Penerapan migrasi ke database produksi Pustaka5 dan deploy frontend produksi tetap menunggu perintah `post/deploy` dari user.

**Hasil akhir (selesai diimplementasikan di branch ini):**
- **Migrasi database (`db/fase49_izin_view_absen_pj.sql`)**: memberi `GRANT SELECT ON TABLE public.absen_pj_temporer TO authenticated` dan menegaskan ulang `GRANT SELECT ON public.v_absen_pj_dashboard TO authenticated`, lalu `NOTIFY pgrst, 'reload schema'`. Izin `anon`/`PUBLIC` tetap dicabut dan RLS `absen_pj_temporer_admin_select` (`public.fase17_admin()`) tetap membatasi baris hanya untuk admin, sehingga view `v_absen_pj_dashboard` dengan `security_invoker = true` bisa dibaca akun admin.
- **Test regresi (`tests/fase49-izin-view-pj.test.mjs`)**: mengunci kontrak migrasi (grant hanya ke `authenticated`, bukan `anon`/`PUBLIC`), view tetap `security_invoker = true`, dan RLS admin dari Fase43 tetap ada.
- **Verifikasi**: `npm test` 128/128 lulus; `node tools/audit/pindai-halaman.mjs` 22 halaman 0 fatal; `node tools/audit/pindai-rpc.mjs` 37 RPC dipanggil / 107 definisi / 0 tanpa definisi; `node tools/audit/muat-halaman.mjs` 22 halaman 0 error.
- **Status penerapan**: perubahan sudah di-commit di branch `fitur/dashboard-relawan-terpadu`. Database produksi Pustaka5 dan frontend `https://absen.kaseban.my.id` belum diubah karena menunggu perintah `post/deploy` dari user. Setelah deploy, verifikasi wajib: query `v_absen_pj_dashboard` sebagai admin mengembalikan baris PJ tetap/temporer, dashboard/laporan/riwayat admin menampilkan data, dan akses `anon` tetap ditolak.

## Catatan Sesi 2026-12-17 — Penutupan Gap & Deploy Produksi

**Konteks:** user minta "eksekusi kekurangan" dari laporan status project terhenti (`fitur/dashboard-relawan-terpadu` belum dirilis, fase49 belum diterapkan, worktree `~/web-absen-pj` belum tercatat) dan mencatat update web di `AGENTS.md`.

**Dieksekusi (produksi Pustaka5 + GitHub `main`):**
- **Backup DB** sebelum migrasi: `/home/pustaka5/backup/pre-fase37-49-20261217-132516.dump.gz` (1,03 MB, `pg_dump` via `docker exec relawansync-db`).
- **`db/fase37_riwayat_tetap_admin.sql` diterapkan** (sebelumnya belum ada di DB): RPC `admin_riwayat_tetap(p_dari date, p_sampai date, p_lokasi text)`, `EXECUTE` hanya `authenticated`, `anon` ditolak `42501` lewat REST, rentang maks. 93 hari dijaga di server.
- **`db/fase49_izin_view_absen_pj.sql` diterapkan**: `has_table_privilege` → `authenticated` = `absen_pj_temporer: true`, `v_absen_pj_dashboard: true`; `anon: false`; RLS `absen_pj_temporer_admin_select` (SELECT, `authenticated`) dan `security_invoker=true` view utuh; `NOTIFY pgrst, 'reload schema'` dijalankan.
- **Branch `fitur/dashboard-relawan-terpadu` di-push fast-forward ke `origin/main`**: `9c1037f..30209f6` (43 commit, termasuk unifikasi dashboard/riwayat/laporan + fase42–46 yang sudah di DB). Auto-deploy server (cron 2 menit, `~/.local/share/web-absen-autodeploy`) berjalan 13:26 WIB: tes server 128/128, commit `30209f6` aktif, aset `?v=30209f6a5fbe` di `index.html`/`pj.html`, health `127.0.0.1:8090` = 200, halaman utama 200.
- **Commit `5194abd` di `main`**:
  - mencatat migrasi yang sudah diterapkan ke produksi tapi selama ini hanya ada untracked di `~/web-absen-pj`: `db/fase39_audit_dan_konsistensi_absen_pj.sql`, `db/fase40_lepas_terkendali.sql`, `db/fase41_lepas_tetap_belum_ditempatkan.sql` + `tests/fase39-audit.test.mjs`, `tests/fase40-lepas.test.mjs`, `tests/fase41-lepas-tetap.test.mjs` (BOM fase41 dibuang, CRLF→LF; tes `fase40` disesuaikan ke `js/pj.js?v=10`; tes `master.js` disesuaikan ke perilaku main yang hanya memberi peringatan untuk tetap belum ditempatkan);
  - `js/app.js` `backupEverything()` kini ikut mengambil/menyimpan `absen_relawan_tetap`, `relawan_penugasan`, `relawan_transfer`, `relawan_masa_kerja` (`js/app.js?v=44` di 15 HTML);
  - auto-deploy menerapkan `5194abd` 13:32 WIB, live `js/app.js?v=5194abde6b38`, `js/pj.js?v=5194abde6b38`.
- **Verifikasi akhir**: `npm test` 144/144 lulus; `node --check js/app.js` OK; `pindai-halaman.mjs` 22 halaman 0 fatal; `pindai-rpc.mjs` 0 RPC tanpa definisi; `muat-halaman.mjs` 22 halaman 0 error; REST produksi `POST rpc/admin_riwayat_tetap` sebagai anon → `42501` (fungsi ada), `GET v_absen_pj_dashboard` anon → `401`.
- **Query produksi yang menggantung dijawab**: `pg_proc` → `simpan_personel_v4` dan `simpan_personel_v5` keduanya `t` menyentuh `relawan_penugasan` dan kolom yang dipakai frontend (`status_relawan` di `v_personel_terpadu_v3`, `kategori` di `v_absen_pj_dashboard`) ada → rilis `f47b719` aman.
- **Efek `rsync --delete` auto-deploy**: `dana-masuk.html` dan `gaji-barokahan.html` (ada di `main` lama, tidak ada di branch ini) terhapus dari `/home/pustaka5/web-absen-public`; sesuai aturan web-absen tidak memuat fitur aplikasi lain. URL lamanya tetap dibalas `index.html` karena fallback SPA Caddy (bukan file).

**Belum / catatan:**
- Worktree `~/web-absen-pj` (branch `refaktor/sederhanakan-fitur` @ `6c813cc`, 31 file modified + 8 untracked) **masih belum di-commit/di-push**; migrasi uniknya (fase39–41) sudah disalin ke `main`. Sisa versi lamanya (dashboard/riwayat/pj.js, avatar foto di master.js) sengaja tidak di-merge — keputusan pemilik.
- Uji Masuk Malam jam `00:xx–01:00` WIB masih perlu dijalankan di jendela 19:00–01:00 WIB.
- Derau yang tidak disentuh: satu baris CRLF di `AGENTS.md`, CRLF `tests/fase48-relawan-terpadu.test.mjs`, mode 100755 `db/fase49_izin_view_absen_pj.sql` & `tests/fase49-izin-view-pj.test.mjs`, `.AGENTS.md.swp` basi (tidak ada proses pemegang), untracked `Microsoft/`, `fix_test.cjs`, `tmp_fix.mjs`.
- `fase36` tetap jangan dijalankan apa adanya (menghapus `foto_url`/`alamat`).

## Catatan Sesi 2026-12-17 — Hapus Riwayat Absen PJ (Fase 50)

**Permintaan pemilik:** menambah kemampuan menghapus kesalahan absen yang baru disadari. Sebelumnya
baris `log_absensi` sudah bisa dihapus admin di `riwayat.html`, tetapi baris PJ read-only
("Kelola di PJ"): `pj_hapus_absen` hanya menghapus absen hari ini dan `pj_temporer_hapus` per id
dengan kode lokasi, jadi kesalahan lama tidak bisa dibetulkan.

**Migrasi baru `db/fase50_admin_hapus_absen_pj.sql` (belum diterapkan ke DB produksi):**
- `admin_hapus_absen_pj_tetap(p_nip text, p_tanggal date, p_sesi text)` — kunci unik
  `absen_relawan_tetap (nip, tanggal, sesi)`; `sesi` dinormalkan `initcap(lower(...))`.
- `admin_hapus_absen_pj_temporer(p_id bigint)` — kunci `absen_pj_temporer.id`.
- Keduanya `SECURITY DEFINER SET search_path = public, extensions`, `public.fase17_admin()`
  (pesan `42501`), `REVOKE ALL ... FROM PUBLIC, anon`, `GRANT EXECUTE ... TO authenticated`;
  `NOTIFY pgrst, 'reload schema'`.
- CHECK `absen_pj_audit_aksi_check` diperluas `('absen','batal','lepas','hapus')`;
  `absen_pj_audit.nip` dibuat nullable untuk temporer tanpa NIP. Setiap hapus menulis audit
  `aksi='hapus'` berisi salinan data baris (`oleh_pj` = email admin dari `request.jwt.claims`,
  fallback `'admin'`).
- Tidak menyentuh `relawan_penugasan`, `master_relawan`, atau riwayat lain.

**UI (`js/riwayat.js?v=5`, `riwayat.html`):** sel aksi baris PJ kini tombol hapus admin-only
`hapusBarisPjDariTombol(this)` (data-sumber/data-nip/data-tanggal/data-sesi/data-lokasi, plus
data-id untuk temporer) dengan dialog konfirmasi yang menyebut nama/tanggal/sesi/lokasi, memanggil
RPC fase50, cek `res.status !== 'success'`, lalu `loadRiwayatData()`. `deleteSingleLog` /
`deleteBulkLogs` untuk `log_absensi` tidak diubah. Tidak ada hapus massal untuk baris PJ.

**Test & verifikasi:** `tests/fase50-hapus-absen-pj.test.mjs` (3 tes: kontrak SQL, VM happy path
2 sumber, VM non-admin ditolak + error RPC tidak reload); harness cluster sementara
`/tmp/opencode/uji-fase50.mjs` 12 asersi lulus (admin hapus + audit, non-admin ditolak, hapus dua
kali ditolak, `anon` tidak boleh execute, idempoten). `npm test` 147/147; `node --check
js/riwayat.js` OK; `pindai-halaman.mjs` 22 halaman 0 fatal; `pindai-rpc.mjs` 39 RPC dipanggil /
110 definisi / 0 tanpa definisi; `muat-halaman.mjs` 22 halaman 0 error.

**Commit:** `68401b4` (migrasi + tes) dan `653b739` (UI + tes) di branch `fitur/hapus-absen-pj`
(di atas `944292a` / `main`).

**Status 2026-12-17 14:11 WIB — pratinjau siap, produksi belum:** migrasi
`db/fase50_admin_hapus_absen_pj.sql` sudah diterapkan ke DB bersama (backup
`/home/pustaka5/backup/pre-fase50-20261217-141119.dump.gz`, 1023K, `gzip -t` OK) supaya preview
bisa dipakai; verifikasi: `admin_hapus_absen_pj_tetap`/`_temporer` anon `f` auth `t`, CHECK audit
memuat `hapus`, `absen_pj_audit.nip` nullable, POST anon lewat preview `:5600` → `42501` (bukan
`404 PGRST202`). Preview `http://100.73.11.44:5600` sudah menyajikan branch ini langsung dari
worktree (tanpa copy/rsync; `riwayat.html` → `js/riwayat.js?v=5`, md5 disk = served) dan
meneruskan `/auth`+`/rest` ke DB bersama. **Frontend `main`/`absen.kaseban.my.id` belum diubah**
(otomatis tetap lama sampai `main` dipush). Catatan: hapus baris di preview menghapus baris nyata
di DB bersama. Urutan rilis produksi tetap: push `main` → cek auto-deploy (`riwayat.js?v=<commit>`,
`POST rpc/admin_hapus_absen_pj_temporer` anon → `42501`, bukan `404 PGRST202`).

## Catatan Sesi 2026-12-17 14:47 WIB — Mulai Eksekusi Fase52 (Avatar PJ) & Fase53 (Zona)

Pemilik menyetujui dua rencana dan meminta pencatatan sebelum + sesudah eksekusi:
`.hermes/plans/2026-12-17_143359-foto-avatar-pj-lebih-besar.md` (fase52: avatar daftar pantauan &
tambah anggota PJ jadi `w-16 h-16`, ikon fallback `text-2xl`, `pj.js?v=12`) dan
`.hermes/plans/2026-12-17_144526-zona-foto-sisa-hari-kosongkan-masa-kerja.md` (fase53: migrasi
`db/fase53_zona_foto_masa_kerja.sql` — `zona_daftar_relawan` + `foto_url`/`foto_path`/`sisa_hari`,
`zona_hapus_masa_kerja(p_kode, p_nip)`, `zona_simpan_masa_kerja` + `sisa_hari`; UI `zona.js?v=2`
avatar+popup, label sisa hari, tombol Kosongkan).
- State sebelum eksekusi: branch `fitur/hapus-absen-pj` @ `c70efba`, `npm test` 149 lulus / 0 gagal,
  working tree hanya noise lama (`db/fase49_izin_view_absen_pj.sql`, `tests/fase49-izin-view-pj.test.mjs`,
  file untracked). Belum ada perubahan fase52/fase53.
- Rencana rilis: fase52 commit + push branch tanpa migrasi; fase53 harness SQL sementara → commit →
  backup + terapkan migrasi fase53 ke DB bersama untuk preview `:5600` (bukan push `main`/produksi).

## Catatan Sesi 2026-12-17 14:56 WIB — Selesai Eksekusi Fase52 & Fase53

**Fase52 (avatar PJ) — commit `648fe68`:** `js/pj.js` — dua call site `pjAvatarHtml` jadi
`'w-16 h-16'` (daftar pantauan & hasil cari modal tambah anggota), default param `w-16 h-16`, ikon
fallback `text-lg` → `text-2xl`; `pj.html` bump `js/pj.js?v=12`; test baru
`tests/fase52-pj-avatar-besar.test.mjs` + penanda `v=12` di 6 test lama (`fase40-lepas`,
`fase42-pj-foto`, `fase43-temporer-pj`, `fase45-temporer-preview`, `fase48-relawan-terpadu`,
`fase51-pj-foto-popup`). Verifikasi: test fase52 1/1, `npm test` 150/150, audit 22 halaman 0
fatal/0 error, 0 RPC tanpa definisi; preview `:5600` menyajikan `pj.js?v=12` (md5 `6f123148` =
disk).

**Fase53 (zona) — commit `6b80b60`:** migrasi `db/fase53_zona_foto_masa_kerja.sql` —
`zona_daftar_relawan` di-DROP+CREATE dengan kolom `foto_url`, `foto_path`, `sisa_hari`
(`tgl_selesai - tanggal_jakarta()`), `zona_simpan_masa_kerja` kini mengembalikan `sisa_hari`,
RPC baru `zona_hapus_masa_kerja(p_kode, p_nip)` (validasi kode zona + anggota, `DELETE FROM
relawan_masa_kerja`, status `belum`, grant `anon`/`authenticated`). Harness sementara
`/tmp/opencode/uji-fase53.mjs` di cluster `/tmp/opencode/pgdata50:55450` → **14 lulus, 0 gagal**
(termasuk idempoten, tolak zona lain/kode salah, grant). `js/zona.js` — helper `zonaUrlFoto`,
`zonaFotoBesar`, `zonaAvatarHtml` (64px + popup), `zonaBukaFoto`/`zonaTutupFoto`/
`zonaKlikLatarFoto`, `labelSisaMasaKerja`, tombol `Kosongkan` (`zonaKosongkanMasaKerja`), update
`perbaruiKartu` (badge, label sisa, sembunyikan tombol kosongkan); `zona.html` modal foto, teks
info baru, `js/zona.js?v=2`. Test baru `tests/fase53-zona-foto-masa-kerja.test.mjs` 4/4;
`npm test` **154/154**; `node --check js/zona.js` OK; audit 3 alat 0 temuan.

**DB bersama & preview:** backup `/home/pustaka5/backup/pre-fase53-20261217-145522.dump.gz`
(1024K, `gzip -t` OK) → migrasi diterapkan (APPLIED); grant terverifikasi
`zona_daftar_relawan|t|t`, `zona_hapus_masa_kerja|t|t`; preview `http://100.73.11.44:5600`
menyajikan `zona.html` → `js/zona.js?v=2` (md5 `7bf91fd1` = disk), POST anon
`zona_hapus_masa_kerja` kode salah → `403 28000 "Kode akses tidak dikenali"` (bukan `404`).
**Frontend produksi `main`/`absen.kaseban.my.id` belum diubah**; rilis produksi tetap menunggu
push `main` + cek auto-deploy. Catatan: mengosongkan masa kerja lewat preview menghapus baris nyata
di DB bersama.

## Catatan Sesi 2026-12-19 — Fase56 Edit Relawan PJ, Asal DPD, Absen Bebas Jadwal

Rencana: `.hermes/plans/2026-12-19_111139-pj-edit-relawan-dpd-absen-bebas-jadwal.md`. Branch
`fitur/hapus-absen-pj` (4 commit di depan `origin/fitur/hapus-absen-pj`, belum dipush); commit
fitur `1415a1d` (migrasi + test kontrak), `1627241` (UI + RPC), `683b8b7` (pertahankan kolom
produksi `pj_cari_master`).

**Migrasi `db/fase56_pj_edit_relawan_absen_bebas_jadwal.sql`:**
- `pj_cari_master`: tambah `asal_organisasi`; kolom produksi `foto_url`, `alamat`, serta kolom masa
  kerja tetap ada; default limit 20 / maksimum 500 dipertahankan.
- `pj_daftar_relawan`: tambah `asal_organisasi`; field daftar pantauan tetap.
- `pj_detail_relawan(p_lokasi, p_kode, p_nip)`: RPC baru, validasi kode lokasi lalu pastikan NIP
  anggota penugasan aktif lokasi; mengembalikan field editable modal PJ.
- `pj_edit_relawan(p_lokasi, p_kode, p_nip, p_nama, p_jabatan, p_asal_organisasi, p_asal_daerah,
  p_zona_asal, p_no_hp, p_alamat, p_no_kta, p_keterampilan)`: RPC baru, hanya mengubah kolom profil
  whitelist (`nama`, `jabatan`, `asal_organisasi`, `asal_daerah`/`kabupaten_normalisasi`,
  `zona_asal`, `no_hp`, `alamat`, `no_kta`, `keterampilan`) setelah validasi kode lokasi dan
  keanggotaan penugasan; tidak menyentuh `status_relawan`, `status_pendaftaran`, atau penugasan;
  `unique_violation` no KTA dikembalikan sebagai pesan ramah.
- `pj_absen`: pengecekan jendela jam `v_didalam` dihapus, absen tidak ditolak di luar jadwal; tetap
  mencatat `jam_jakarta()` sebagai `jam_masuk` saat insert dan mempertahankan jam lama saat
  konflik/update.
- Kedua RPC baru diberikan `GRANT EXECUTE` ke `anon` dan `authenticated`; `NOTIFY pgrst, 'reload
  schema'`.

**Frontend (`pj.html`, `js/pj.js?v=13`):** modal Edit Relawan (tombol edit pada daftar pantauan)
dengan field NIP read-only, nama, jabatan, asal DPD (`asal_organisasi`), asal daerah, zona asal,
no HP, alamat, no KTA/KTM, keterampilan; `bukaEditRelawan` memanggil `pj_detail_relawan` lalu
`simpanEditRelawan` memanggil `pj_edit_relawan`. Daftar pantauan dan hasil cari rekrut menampilkan
`Asal DPD: ... • Zona: ...` dengan Asal DPD sebelum Zona. Teks info jadwal diubah menjadi "Jadwal
referensi / Absen tidak dibatasi jam" sehingga selaras dengan absen bebas jadwal. Bump `pj.js?v=13`.

**Test:** `tests/fase56-pj-edit-absen.test.mjs` (kontrak SQL) dan
`tests/fase56-pj-ui-edit-dpd.test.mjs` (UI modal, urutan Asal DPD vs Zona, payload edit); test
lama yang memeriksa versi `pj.js` disesuaikan. `npm test` **168/168 lulus**.

**DB bersama & preview (2026-12-19 12:23 WIB):** backup
`/home/pustaka5/backup/pre-fase56-20261219-122358.dump` (1.6M, `pg_dump -Fc`); uji restore ke
database scratch `uji_restore_fase56` dengan `--exclude-schema=vault` sukses dan row count
`master_relawan` 2126, `relawan_penugasan` 7, `relawan_masa_kerja` 1, `absen_relawan_tetap` 1
cocok, lalu scratch di-drop. Migrasi diuji dulu dalam transaksi `BEGIN...ROLLBACK`, lalu diterapkan
permanen ke DB bersama. Verifikasi: kelima fungsi ada dan `anon`/`authenticated` bisa execute;
`pj_cari_master` mengembalikan `foto_url`/`alamat`; probe RPC via preview `:5600` dengan kode
salah mengembalikan `403 28000` validasi lokasi (bukan `404`).

**Status rilis:** preview `http://100.73.11.44:5600/pj.html` menyajikan `js/pj.js?v=13`;
frontend produksi `https://absen.kaseban.my.id/pj.html` tetap `js/pj.js?v=12` dan **belum
diupdate/dipush ke `main`**. Karena preview memakai DB bersama, perubahan fungsi backend
(`pj_absen`, RPC baru) sudah aktif di DB yang sama; yang sengaja belum berubah hanya file frontend
produksi. Rilis frontend produksi tetap menunggu push `main` + cek auto-deploy. Working tree masih
menyisakan noise untracked lama (`Microsoft/`, `fix_test.cjs`, `tmp_fix.mjs`) yang tidak di-commit.

## Catatan Sesi 2026-12-19 — Fase57 Edit Masa Kerja PJ + Sisa Hari

**Commit:** `3a54d98` di branch `fitur/hapus-absen-pj` (ahead 6 dari origin, belum dipush).

**File yang berubah:**
- `db/fase57_pj_edit_masa_kerja.sql`: `pj_detail_relawan` mengembalikan `masa_kerja_mulai`, `masa_kerja_selesai`, `status_masa_kerja`, `sisa_hari`; `pj_edit_relawan` terima `p_tgl_mulai`/`p_tgl_selesai` opsional dan upsert `relawan_masa_kerja` dalam transaksi yang sama dengan profil. Grant EXECUTE ke `anon`+`authenticated`, revoke PUBLIC.
- `pj.html`: tombol simpan edit (`#btnSimpanEditRelawan`) di footer modal `#modalEditRelawan` difix agar selalu terlihat di bawah (div penutup berlebih dihapus, footer diberi `flex-shrink-0 z-10`), bump `js/pj.js?v=17`.
- `js/pj.js`: helper `sisaHariDari`, `labelSisaMasaKerja`, `perbaruiInfoMasaKarjaEdit`; isi field tanggal saat buka modal; toast menampilkan sisa hari; listener `change` pada kedua input; label sisa hari di daftar pantauan dan hasil cari.
- Test baru: `tests/fase57-pj-masa-kerja.test.mjs` (kontrak SQL), `tests/fase57-pj-masa-kerja-ui.test.mjs` (UI), `tests/fase57-zona-sisa-hari.test.mjs` (regresi zona). 7 test lama disesuaikan ke `v=17`; fix pemanggil `perbaruiInfoMasaKarjaEdit` di commit `f09e325`; fix visibilitas tombol simpan di commit `5f2c9b3`.

**Test & verifikasi:** `npm test` 176/176 lulus; `node --check js/pj.js` OK; 3 alat audit 0 fatal/error, 0 RPC tanpa definisi.

**DB bersama & preview (2026-12-19 14:38 WIB):** backup `/home/pustaka5/backup/pre-fase57-20261219-143808.dump` (1.6M). Migrasi diuji rollback transaksi (exit 0), lalu apply permanen (APPLY-OK). Verifikasi: `pj_detail_relawan` dan `pj_edit_relawan` anon EXECUTE = `t`; signature `pj_edit_relawan` 14 argumen. Probe via preview `:5600` kode salah → `403` `Lokasi proyek tidak ditemukan atau tidak aktif` (bukan 404).

**Status rilis:** preview `http://100.73.11.44:5600/pj.html` menyajikan `js/pj.js?v=17`; frontend produksi `https://absen.kaseban.my.id/pj.html` tetap `js/pj.js?v=12` dan **belum diupdate/dipush ke `main`**. Migrasi fase57 sudah aktif di DB bersama (yang dipakai preview), meski file frontend produksi belum berubah. Rilis frontend produksi tetap menunggu push `main` + cek auto-deploy.

**Validasi manual:** buka preview pj.html, Edit relawan → tanggal mulai/selesai terisi + label `Sisa N hari lagi`; ubah tanggal lalu simpan → toast dan daftar menampilkan sisa baru; zona.html menampilkan sisa hari setelah halaman dimuat ulang.

## Catatan Sesi 2026-12-20 — Fase58 Proyeksi Tenaga Relawan

**Permintaan pemilik:** rencana terakhir setelah fix tombol simpan edit PJ (14:59 WIB, `31afe81`) adalah Fase 58 di `.hermes/plans/2026-12-19_150540-fase58-sisa-masa-kerja-relawan-admin.md`. Pemilik menetapkan: relawan yang belum punya baris `relawan_masa_kerja` **tidak** ditampilkan di grafik, dan nama menu sidebar adalah **"Proyeksi Tenaga Relawan"** (bukan "Sisa Masa Kerja").

**Commit:** `5c90d5e` (migrasi + tes SQL) dan `402748a` (frontend + tes UI), branch `fitur/hapus-absen-pj`, di atas `31afe81`.

**File yang berubah:**
- `db/fase58_proyeksi_tenaga_relawan.sql`: RPC `admin_proyeksi_tenaga_relawan()` → jsonb. `STABLE SECURITY DEFINER SET search_path = public, extensions`, cek `public.fase17_admin()`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE ... TO authenticated`, `NOTIFY pgrst, 'reload schema'`. Menghitung relawan `status_relawan = 'tetap'` yang `relawan_masa_kerja`-nya aktif hari ini (`tgl_mulai <= tanggal_jakarta() <= tgl_selesai`, INNER JOIN — baris tanpa masa kerja tidak dihitung) ke bucket `0_30`, `31_60`, `61_90`, `91_plus`, plus `tanggal_referensi` (`to_char`, string `YYYY-MM-DD`) dan `total_aktif`.
- `js/app.js` (`?v=46` di 15 halaman): item sidebar `{ href: 'index.html?tab=proyeksi', icon: 'fa-user-clock', label: 'Proyeksi Tenaga Relawan' }` tepat setelah Executive Dashboard; logika active state membandingkan `tab` untuk item ber-query (`?tab=proyeksi`), item lain tetap aktif untuk query non-tab (`?status=tetap`).
- `index.html`: `id="dashboardKonten"`, section `#sectionProyeksiTenaga` (default `hidden`) berisi KPI `proyeksiTotal`/`proyeksi30`/`proyeksi60`/`proyeksi90`/`proyeksi91`, `proyeksiTanggalRef`, dan `<canvas id="chartProyeksiTenaga">`; `js/dashboard.js?v=44`.
- `js/dashboard.js`: `modeProyeksiTenaga()`, `tampilkanProyeksiTenaga()` (menyembunyikan semua anak `#dashboardKonten` selain section), `muatProyeksiTenaga()` (via `callSupabaseRpc`, toast error memakai `res.message` bila gagal), `renderProyeksiTenaga()` (KPI + Chart.js bar), dan cabang awal di `loadDashboardData()` sehingga tab proyeksi tidak menarik data dashboard utama.
- Test: `tests/fase58-proyeksi-tenaga-relawan.test.mjs` (4 tes kontrak SQL), `tests/fase58-proyeksi-tenaga-relawan-ui.test.mjs` (9 tes: menu, HTML, VM mode/tampilkan/muat/error/loadDashboardData, active state nav), dan `tests/fase54-sesi-admin.test.mjs` disesuaikan ke `app.js?v=46`.

**Verifikasi:** `npm test` **189/189 lulus**; `node --check js/app.js js/dashboard.js` OK; 3 alat audit (`pindai-halaman`, `pindai-rpc`, `muat-halaman`) 0 fatal / 0 RPC tanpa definisi / 0 halaman error; div `index.html` seimbang 83/83; tidak ada link rusak. Harness PostgreSQL lokal (cluster sementara + stub `auth.uid`/`fase17_admin`/`tanggal_jakarta`/`master_relawan`/`relawan_masa_kerja`): 9 relawan tetap aktif → bucket 3/2/2/2, relawan tanpa masa kerja/temporer/akan datang/kedaluwarsa tidak dihitung, koordinator ditolak, anon `42501`, authenticated tanpa klaim admin ditolak, idempoten.

**DB bersama & preview (2026-12-20 13:54 WIB):** backup `/home/pustaka5/backup/pre-fase58-20261220-135422.dump.gz` (1.1M gzip, `gzip -t` OK); uji rollback transaksi exit 0 lalu apply permanen exit 0 ke DB bersama. Verifikasi: `admin_proyeksi_tenaga_relawan` grant `anon=f, authenticated=t`; panggilan RPC dalam transaksi ROLLBACK sebagai admin menghasilkan `total_aktif: 1` (bucket `0_30: 1`, sisanya 0, `tanggal_referensi: 2026-12-20`); probe anon via preview `:5600` → HTTP `401` `42501 permission denied`. Preview `pid 1993` menyajikan `/home/depai77/web-absen`; hash `index.html`, `js/app.js`, `js/dashboard.js` disk = served; `app.js?v=46` dan `dashboard.js?v=44` tersaji.

**Status rilis:** migrasi fase58 sudah aktif di DB bersama (dipakai preview); frontend baru ada di branch `fitur/hapus-absen-pj`, **belum di-push ke `main`** dan produksi `https://absen.kaseban.my.id` masih memuat `app.js?v=12`/`dashboard.js?v=12` (verifikasi curl 2026-12-20). Rilis produksi menunggu push `main` + cek auto-deploy. Render visual di browser belum diuji (halaman ber-auth); perilaku dibuktikan lewat VM stub — batas ini disebutkan di laporan.

## Catatan Sesi 2026-12-20 — Fase60 Input Temporer Admin, Susulan Kertas, Bidang Keahlian

**Permintaan pemilik:** (1) absen temporer/kerja bakti di `input.html` tidak boleh dianggap relawan tetap hanya karena namanya sama dengan master; data 5–16 Desember yang sudah terlanjur tidak diubah; (2) sediakan sistem absen susulan kertas saat server down; (3) kolom Bidang pada dashboard untuk absen PJ tetap memakai Keahlian (keterampilan) hasil Google Form, bukan `Relawan Tetap`.

**Keputusan implementasi:**
- `input.html`/`js/input.js`: setiap baris pratinjau **default-nya Temporer / Kerja Bakti** (tanpa NIP/master, langsung ke `admin_temporer_simpan` → `absen_pj_temporer`) dan kolom centang sekarang berlabel **Relawan Tetap**. Baris baru terdeteksi sebagai relawan tetap (status exact/typo/baru, NIP, atau master baru) setelah admin mencentang **Relawan Tetap**; membatalkan centang mengembalikan baris ke temporer. Batch campuran didukung; baris reguler tetap lewat `insert_absensi_batch`. `data-nama-auto`/`data-bidang-auto`/`data-org-auto` mengembalikan isian asli saat baris kembali temporer.
- `db/fase60_input_temporer_admin.sql`: RPC `admin_temporer_simpan(p_tanggal,p_sesi,p_lokasi,p_nama_list,p_bidang_list,p_org_list,p_keterangan)`; hanya admin atau koordinator lokasi untuk lokasi tersebut; `SECURITY DEFINER`; insert `absen_pj_temporer` dengan `oleh_pj='Admin'`; grant hanya `authenticated` (anon ditolak).
- `db/fase60_bidang_keahlian_pj.sql`: view `v_absen_pj_dashboard` memakai urutan `master_relawan.keterampilan` → `jabatan` → `'Relawan Tetap'`; `js/riwayat.js` diselaraskan dan versi `riwayat.js?v=6`.
- `db/fase61_absen_susulan_kertas.sql`: `pj_absen` 6 argumen (`p_tanggal`, `p_catatan`), `pj_hapus_absen` 5 argumen (`p_tanggal`), `pj_temporer_simpan` 8 argumen memvalidasi tanggal mundur maksimal 7 hari + alasan wajib; `admin_riwayat_tetap` menambah kolom `catatan`. Signature lama 4 argumen di-drop agar PostgREST tidak ambigu. Audit `absen_pj_audit` pada pembatalan tetap dipertahankan.
- `pj.html`/`js/pj.js`: `#pjTanggalKontrol` aktif, `tanggalAktifPj`, `batasSusulanPj`, `tanggalSusulanPj`, `pjGantiTanggalAbsen`; semua aksi absen/batal/daftar memakai tanggal aktif; tanggal mundur meminta alasan dan ditulis `[SUSULAN KERTAS] ...`; `pj_temporer_simpan` juga meminta alasan untuk tanggal mundur. Versi `pj.js?v=18`.
- `docs/SOP-ABSEN-KERTAS.md`: SOP PJ mengisi susulan kertas maksimal 7 hari, alasan wajib, peran PJ vs admin verifikasi.

**Test & verifikasi:**
- `npm test` **199/199 lulus** (3 test baru fase60 + penyesuaian versi test lama).
- `node --check` JS berubah OK; audit `pindai-halaman` 22 halaman 0 fatal, `pindai-rpc` 0 RPC tanpa definisi, `muat-halaman` 22 halaman 0 error.
- Harness PostgreSQL sementara `/tmp/opencode/fase60-harness.cjs` (cluster `/tmp/opencode/pgdata60`, port 55436) menjalankan ketiga migrasi dua kali: `admin_temporer_simpan` admin sukses/koordinator lokasi lain ditolak, view `keterampilan`→`jabatan`→fallback benar, `pj_absen` D-1 dengan catatan, D-8/tanpa alasan/future ditolak, `pj_hapus_absen` D-1 menghapus + audit, `pj_temporer_simpan` validasi 7 hari/alasan, `admin_riwayat_tetap` punya `catatan`, signature lama hilang, grant sesuai. Output akhir: `SEMUA ASSERT LULUS`.
- DB bersama: backup `/home/pustaka5/backup/pre-fase60-20261220-151039.dump.gz` (1.1M, `gzip -t` OK); uji rollback ketiga migrasi exit 0; apply permanen exit 0; verifikasi signature `pj_absen(text,text,text,text,date,text)`, `pj_hapus_absen(...,date)`, `pj_temporer_simpan` 8 arg + wrapper 6 arg, `admin_riwayat_tetap` punya catatan, `admin_temporer_simpan` hanya `authenticated`; view `v_absen_pj_dashboard` hanya `authenticated` SELECT dan baris existing menampilkan `HELPER`/`TUKANG KAYU` (bukan `Relawan Tetap`).
- Preview `http://100.73.11.44:5600` menyajikan file disk: hash `input.html`, `pj.html`, `riwayat.html`, `js/input.js`, `js/pj.js`, `js/riwayat.js` sama; `pj.html` memuat `pj.js?v=19` dan teks susulan.

**Batasan:** verifikasi browser ber-auth belum dilakukan (halaman membutuhkan kode akses PJ/login admin); perilaku frontend dibuktikan lewat tes kontrak/VM audit dan SQL harness. Data historis 5–16 Desember tidak diubah. Frontend produksi belum di-push ke `main`; branch `fitur/hapus-absen-pj` berisi perubahan. Perubahan `input.html` sengaja tidak menambah kolom/skema `log_absensi` agar data seragam/ranking tidak tersentuh.

## Catatan Sesi 2026-12-20 — Fase59 Proyeksi Tenaga per Tanggal, Zona, Lokasi

**Permintaan & keputusan:** mengganti Fase 58 (bucket 30 hari + kartu total) menjadi proyeksi tenaga relawan tetap **per tanggal** untuk rentang per bulan atau kustom, dengan kartu per zona, filter lokasi proyek, dan klik batang menampilkan daftar nama relawan. Grafik bar harian untuk seluruh tanggal pada rentang; tinggi batang = jumlah relawan tetap yang masih dalam masa kerja pada tanggal itu (`INNER JOIN relawan_masa_kerja`; relawan tanpa baris masa kerja tidak pernah dihitung). Rentang: mode Per Bulan (pilih bulan+tahun) dan Rentang Kustom (dari–sampai, maks selisih 92 hari / 93 tanggal), default bulan berjalan di Jakarta. 5 kartu KPI: Zona 1, Zona 2, Zona 3, Zona 4, Pusat/Otonom = relawan tetap dengan masa kerja aktif HARI INI (semua lokasi; tidak terpengaruh filter lokasi/rentang). Filter Lokasi Proyek = opsi "Semua Lokasi" + daftar dari `admin_daftar_lokasi()`; jika dipilih, grafik harian hanya menghitung relawan yang punya penugasan aktif di lokasi itu **pada tanggal yang bersangkutan**. Klik batang membuka modal `#modalProyeksiTanggal` berisi tabel nama relawan tetap aktif pada tanggal tsb (No, NIP, Nama, Zona, Masa Kerja, Lokasi Proyek). Label sidebar tetap "Proyeksi Tenaga Relawan".

**File/commit:**
- `db/fase59_proyeksi_tenaga_per_tanggal.sql`: buang RPC 0-argumen fase58 (`DROP FUNCTION IF EXISTS ...();`), bikin `admin_proyeksi_tenaga_relawan(date, date, text)` + `admin_proyeksi_tenaga_tanggal(date, text)`, `SECURITY DEFINER`, hanya `public.fase17_admin()`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE ... TO authenticated`, `NOTIFY pgrst, 'reload schema'`.
- `tests/fase59-proyeksi-tenaga-per-tanggal.test.mjs` (kontrak SQL, 4 tes).
- `index.html` + `js/dashboard.js` (`v=44` → `v=45`; `js/app.js?v=46` tidak diubah): section kontrol rentang/lokasi, 5 kartu zona, kanvas grafik bar harian + `onClick` drilldown, modal daftar relawan. `tests/fase58-proyeksi-tenaga-relawan-ui.test.mjs` dihapus, diganti `tests/fase59-proyeksi-tenaga-ui.test.mjs` (11 tes VM).
- Commit Unit 1: `feat(admin): RPC proyeksi tenaga per tanggal, zona, dan lokasi (fase59)`.
- Commit Unit 2: `feat(admin): proyeksi tenaga per tanggal, kartu zona, filter lokasi, drilldown relawan (fase59)`.

**Test & verifikasi:** `npm test` 205/205 lulus (tes kontrak SQL 4 + tes UI fase59 11). `node --check js/app.js js/dashboard.js` OK. Audit `pindai-halaman` 22 halaman 0 fatal, `pindai-rpc` 0 RPC tanpa definisi, `muat-halaman` 22 halaman 0 error. Div index.html seimbang.

**DB bersama:** backup `/home/pustaka5/backup/pre-fase59-20261220-154845.dump.gz` (1.1M, `gzip -t` OK); uji rollback transaksi exit 0; apply permanen exit 0; verifikasi `admin_proyeksi_tenaga_relawan` hanya satu baris `p_dari date, p_sampai date, p_lokasi text` (versi `()` hilang), `admin_proyeksi_tenaga_tanggal` `p_tanggal date, p_lokasi text`, keduanya `anon_exec=f`, `auth_exec=t`; admin id `97ea2a6b-0b04-4525-a90c-1c0bf738f4ea`; panggilan drilldown sukses (semua dalam transaksi ROLLBACK); probe anon via preview `:5600` → `HTTP:401` + `42501 permission denied for function admin_proyeksi_tenaga_relawan`.

**Preview vs produksi:** preview `:5600` serves `/home/depai77/web-absen` langsung dari disk (hash disk = served), `js/dashboard.js?v=45` dan marker fase59 (`proyeksiPeriode`, `proyeksiZonaOtonom`, `modalProyeksiTanggal`) muncul; produksi `https://absen.kaseban.my.id` masih `js/dashboard.js?v=12`, tidak berubah. Branch `fitur/hapus-absen-pj` ahead 2 commit, **belum di-push ke `main`**.

**Batasan:** verifikasi browser ber-auth tidak dijalankan (halaman membutuhkan login admin); perilaku frontend dibuktikan lewat tes VM + verifikasi preview hash/versi + RPC nyata via psql. Jangan mengklaim sudah dilihat di browser.

## Catatan Update 2026-12-21 — Perbaikan Tampilan PJ Preview 100.73.11.44:5600

**Masalah:** tombol "Tambah Anggota" tidak membuka modal; klik foto profil relawan di daftar tetap tidak muncul popup. Masih sama di `absen.kaseban.my.id/pj.html` karena browser pakai cache `v=18`.

**Akar penyebab (ditemukan via audit kode + tes runtime Node):**
1. `pjAvatarHtml` (js/pj.js:324–334): saat `foto_url`/`foto_path` kosong, mengembalikan `<div>` fallback tanpa `onclick="pjBukaFoto(this)"` → klik avatar tidak memicu apa-apa. **Diparas:** selalu render `<button onclick="pjBukaFoto(this)">` meski foto kosong.
2. `pjBukaFoto` (js/pj.js:336–347): memiliki `if (!besar) return;` di awal → modal tidak terbuka saat `data-foto-besar` kosong. **Diparas:** hapus early return agar modal tetap terbuka (`hidden`→`flex`, `img.src=''`, nama relawan ditampilkan).
3. `pj.html` merujuk `js/pj.js?v=18` → browser cache masih ambil versi lama yang belum include perbaikan di atas. **Diparas:** bump ke `v=19`.

**File yang diubah:**
- `js/pj.js` — perbaikan `pjAvatarHtml` + `pjBukaFoto`
- `pj.html` — bump `v=18` → `v=19`
- `tests/fase53-pj-tambah-anggota-dan-foto.test.mjs` — 3 tes regresi baru (fase53/fase54/fase55)
- `tests/fase40,42,43,45,48,51,56,57,60` — update `v=18` → `v=19` (9 file tes)

**Verifikasi:** `npm test` → 208 pass, 0 fail. Server preview di `http://100.73.11.44:5600/pj.html` mengembalikan HTTP 200 dan melayani `js/pj.js?v=19`.

**Fokus:** tampilan lokal (`100.73.11.44:5600`), bukan `absen.kaseban.my.id`. Pustaka5 belum disentuh untuk update web. Deploy ke produksi menunggu instruksi user.

## Catatan Sesi 2026-12-21 — Fase62 Tambah/Edit Relawan & Foto dari Halaman Zona

**Permintaan:** `zona.html` perlu tombol **+ Tambah Relawan**, tombol **Edit Relawan**, dan tombol **Edit** di tiap kartu. Satu modal responsif dipakai untuk Tambah/Edit, lengkap dengan foto profil dari HP, field profil sesuai urutan PJ, kartu Masa Kerja, dan statussimpan tanpa reload.

**Keputusan pemilik:**
- Tambah/Edit **menulis ke `master_relawan` yang sama yang dibaca `master.html`**, bukan tabel terpisah. Mode Tambah membuat baris baru bernip `REL-MANUAL-<10 heksa>`; mode Edit mengubah baris yang sama.
- Foto diunggah lewat endpoint baru `POST /foto/unggah` pada layanan foto yang sudah ada (bukan bucket baru, bukan base64 ke DB).
- Eksekusi boleh sampai **DB bersama yang dipakai preview `:5600`**; produksi `absen.kaseban.my.id` / push `main` tetap menunggu instruksi.

**File yang berubah:**
- `zona.html`: tombol emerald `fa-user-plus` dan tombol indigo `fa-pen` sejajar `#cariZona`/`#zonaCounter`; modal `#modalRelawanZona` (judul dinamis, subjudul tetap, tutup via ×/Esc/backdrop), pratinjau foto + `Pilih / Ambil Foto` + `Hapus Foto`, dropdown zona terkunci, kartu Masa Kerja dengan checkbox `Kosongkan masa kerja`, footer dinamis; bump `js/zona.js?v=3`.
- `js/zona.js`: state mode/foto, `zonaBukaModalTambah`, `zonaBukaModalEdit`, `zonaMuatDetailRelawan`, `zonaIsiFormDariDetail`, `zonaKunciZonaSelect`, `zonaBukaDialogFoto`, `zonaKompresFoto` (Canvas 800px → JPEG 0.82), `zonaPilihFotoRelawan`, `zonaHapusFotoRelawan`, `zonaUnggahFotoRelawan`, `zonaKumpulkanPayload`, `zonaSimpanRelawan`. Avatar fallback kini memakai inisial dan tetap membuka `#modalFoto`.
- `db/fase62_zona_tambah_edit_relawan.sql` (baru): `zona_detail_relawan(p_kode, p_nip)` dan `zona_simpan_relawan(...16 argumen...)`. Keduanya `SECURITY DEFINER`, memanggil ulang `zona_masuk(p_kode)`, `REVOKE FROM PUBLIC, anon, authenticated` lalu `GRANT` ke `anon, authenticated`. Edit hanya whitelist profil/foto; NIP, `status_relawan`, `status_pendaftaran`, `zona_asal`, dan penugasan lama tidak diubah. Tambah membuat NIP server-side, `status_relawan='tetap'`, `status_pendaftaran='tidak_terdaftar'`, `lokasi_tugas=label_zona(zona)`, satu baris `relawan_penugasan` aktif, dan masa kerja opsional. `p_foto_path` hanya boleh `^/foto/[A-Za-z0-9_.-]+$`; KTA duplikat diberi pesan ramah.
- `deploy/foto-service/app.py` + `README.md`: `POST /foto/unggah` (multipart `kode` + `file`) memvalidasi kode lewat `POST {REST_URL}/rpc/zona_masuk` memakai `ANON_KEY`, menolak magic bytes selain JPG/PNG/WebP dan file > 12 MB, menyimpan nama acak ke `FOTO_DIR`, membalas `{path, zona}`; tidak ada tulis publik/service-role. Caddy `handle /foto/*` sudah ada.
- `sw.js`: cache `relawansync-v42-self-host-cache` → `relawansync-v62-self-host-cache`, `zona.html` + `js/zona.js` masuk `PRECACHE_URLS`.
- Test baru: `tests/fase62-zona-tambah-edit-sql.test.mjs`, `tests/fase62-zona-ui.test.mjs`, `tests/fase62-foto-unggah.test.mjs`; `tests/fase53-zona-foto-masa-kerja.test.mjs` dan dua kontrak versi di `tests/hardening.test.mjs` disesuaikan (`v=3`, cache v62).

**Verifikasi:** `npm test` **225/225 lulus**; `node --check` seluruh JS lolos lewat `tests/hardening.test.mjs`; `python3 -m py_compile deploy/foto-service/app.py` OK. Audit `pindai-halaman` 22 halaman 0 fatal, `pindai-rpc` 42 RPC dipanggil / 118 definisi / 0 tanpa definisi, `muat-halaman` 22 halaman 0 error. Probe REST preview `POST /rest/v1/rpc/zona_detail_relawan` dengan kode salah → HTTP `403` `28000 Kode akses tidak dikenali` (bukan `404`). Hash disk = served untuk `zona.html`, `js/zona.js`, dan test fase62; `zona.html` menyajikan `js/zona.js?v=3`.

**DB bersama:** backup `/home/pustaka5/backup/pre-fase62-20261221-170746.dump.gz` (1.1M, `gzip -t` OK). Migrasi diuji dalam transaksi `ROLLBACK` (exit 0) lalu di-apply permanen (exit 0). Verifikasi grant `anon=t`, `authenticated=t` untuk kedua RPC; harness SQL satu transaksi `ROLLBACK` berhasil: Tambah → NIP `REL-MANUAL-9A6DDB908B`, status `aktif`, detail terbaca, Edit mengubah nama/KTA/foto tanpa mengubah masa kerja, `Kosongkan` menghapus masa kerja + foto, kode salah ditolak. Kode zona sementara yang dipakai harness dikembalikan oleh `ROLLBACK`.

**Status rilis:** preview `:5600` sudah memakai frontend dan RPC baru. Produksi `absen.kaseban.my.id` belum berubah; branch belum di-push ke `main`. `sw.js` yang tersaji di preview adalah stub milik server preview, jadi bump cache baru berlaku saat aset produksi dirilis.

**Batasan penting:** endpoint `/foto/unggah` ** belum aktif** sampai image `foto-service` di-build ulang/deploy (`docker compose up -d --build foto caddy`); probe preview `/foto/unggah` masih `405` karena server statis preview tidak meneruskan rute `/foto/*`. Verifikasi browser ber-auth belum dilakukan—perilaku dibuktikan lewat VM, kontrak SQL, harness transaksi, dan probe REST. Jangan mengklaim unggah foto sudah terlihat di browser atau produksi.

## Catatan Sesi 2026-12-21 — Fase63 Filter Keaktifan Laporan Periode & Ikon Tab Zona

**Permintaan pemilik:** laporan kehadiran relawan tetap untuk bulan berjalan / rentang tertentu memakai jumlah kemunculan hadir sebagai dasar barokahan; file yang dipakai adalah `laporan.html` / `js/laporan.js` ("Laporan Periode"), bukan `laporan-periode.html` yang tidak ada. Sekalian samakan ikon/logo tab `zona.html` dengan halaman lain.

**Keputusan:** filter **Keaktifan Relawan** = `Semua` (default) / `Relawan Tetap` / `Temporer`. Klasifikasi: baris PJ memakai `kategori` dari `v_absen_pj_dashboard`; log/manual memakai `status_relawan` dari `v_personel_terpadu_v3`; tanpa NIP, master tidak bertanda tetap, atau temporer yang hanya sama nama dengan master tetap → **Temporer**. Filter masuk ke loop normalisasi `bangunLaporan` **sebelum** `slotSet`/dedupe dan agregasi, sehingga KPI, grafik, tabel, Excel/CSV, dan cetak konsisten; `gabungLogPjLaporan` juga menerima master + filter agar PJ tetap dengan duplikat log temporer tidak ikut terbuang. Badge `TETAP`/`TEMPORER` ditampilkan di tabel Per Personel dan modal detail log. `Total Sesi` + `Hari Hadir` tetap dipakai sebagai jumlah kehadiran. Tidak ada DDL/DML baru.

**File yang berubah:** `laporan.html` (select `#lapKeaktifan`, grid 5 kolom, 2 kolom Keaktifan, bump `js/laporan.js?v=43`, teks info badge), `js/laporan.js` (query `status_relawan`, helper `normalisasiKeaktifanLaporan`/`statusKeaktifanDipilihLaporan`/`labelKeaktifanLaporan`/`statusKeaktifanBarisLaporan`/`badgeKeaktifanLaporan`, filter + `_keaktifan`/`keaktifan`, info/Excel/CSV/cetak, nama file mengikuti filter), `zona.html` (3 tag head: `theme-color`, `apple-touch-icon`, `favicon.png`), `sw.js` (`relawansync-v63-self-host-cache`), `tests/hardening.test.mjs` (2 kontrak cache), `tests/fase62-zona-ui.test.mjs` (kontrak ikon tab), test baru `tests/fase63-laporan-keaktifan.test.mjs` (3 tes: kontrak UI/VM, klasifikasi status, dedupe lintas sumber).

**Verifikasi:** seluruh suite **228/228 lulus** (dijalankan dengan Node v24.22.3 dari biner Electron VS Code karena `node`/`npm` tidak ada di PATH; biner Node di `.local/share/nodejs/bin` adalah ELF Linux dan tidak bisa dieksekusi di host ini). `node --check js/laporan.js` OK; `pindai-halaman` 22 halaman 0 fatal; `pindai-rpc` 42 RPC dipanggil / 118 definisi / 0 tanpa definisi; `muat-halaman` 22 halaman 0 error. Preview `http://100.73.11.44:5600/laporan.html` HTTP 200, menyajikan `js/laporan.js?v=43` + `id="lapKeaktifan"`, hash disk = served untuk `js/laporan.js` dan `zona.html`.

**Status rilis:** perubahan hanya lokal/preview. Produksi `absen.kaseban.my.id`, Pustaka5, dan push `main` **tidak disentuh**; menunggu instruksi deploy. Belum ada commit untuk unit ini (working tree masih membawa pekerjaan fase62 yang belum di-commit).

## Catatan Sesi 2026-12-22 — Fase64 Export Laporan Absen PJ (PDF / JPG)

**Permintaan:** tombol Export di `pj.html` untuk melaporkan jumlah relawan hadir hari ini atau rentang tertentu, dengan pilihan PDF / JPG (default PDF).

**Keputusan & implementasi (tanpa DDL/DML):**
- `pj.html`: tombol `#btnExportPj` + modal `#modalExportPj` — periode `Hari ini` (default, mengikuti `tanggalAktifPj()`) atau `Rentang waktu tertentu` (`#pjExportDari`/`#pjExportSampai`, maks. 93 hari sesuai `pj_riwayat`); kategori `Campuran` (default) / `Relawan Tetap saja` / `Temporer saja`; format `PDF` (default, checked) / `JPG`; bump `js/pj.js?v=21`.
- `js/pj.js`: `pjPeriodeExport` (validasi), `pjAmbilDataExport` (paralel `pj_riwayat` +/atau `pj_temporer_riwayat` via `Promise.allSettled`), `pjRingkasanExport` (hadir **unik** per orang per hari vs total sesi, Tetap/Temporer, Pagi/Malam, rekap harian, rata-rata/hari, pantauan belum absen khusus laporan hari ini), `pjBangunHtmlLaporan` (kalimat `Atas Berkat Rochmat Alloh Yang Maha Kuasa` tengah/bold/hitam di paling atas, kop, rekap harian, rincian, **Ringkasan Garis Besar di akhir** + tanda tangan), lazy-load `jspdf@2.5.2` + `html2canvas@1.4.1` dari jsDelivr (`pjMuatPustakaExport`), `pjRenderLaporanKeCanvas` (memetakan CSS `body{}` → `#pjCetakExport{}`, batas potong halaman dari `[data-pj-jaga]`), `pjUnduhPdf` (langsung unduh `.pdf` multipage A4 tanpa dialog cetak, potong mengikuti batas baris), `pjUnduhJpg`, `pjJalankanExport`.
- `sw.js`: cache `relawansync-v64-self-host-cache`; 9 test lama versi `pj.js?v=19` → `v=21`, 2 kontrak cache di `tests/hardening.test.mjs`; test baru `tests/fase64-export-pj.test.mjs` (7 tes kontrak + VM validasi, ringkasan, escaping, PDF multipage, JPG, kegagalan RPC/CDN).

**Verifikasi:** `node --test tests/*.test.mjs` **235/235 lulus** (Node v24.22.3 via `ELECTRON_RUN_AS_NODE=1 "/Applications/Visual Studio Code.app/Contents/MacOS/Code"`); `node --check js/pj.js` OK; `pindai-halaman` 22 halaman 0 fatal, `pindai-rpc` 42 RPC dipanggil / 118 definisi / 0 tanpa definisi, `muat-halaman` 22 halaman 0 error. Preview `http://100.73.11.44:5600` hash disk = served untuk `pj.html` & `js/pj.js`, menyajikan `pj.js?v=21`.

**Status rilis & batas:** perubahan lokal/preview saja; Pustaka5, DB, dan produksi `absen.kaseban.my.id` tidak disentuh (menunggu instruksi deploy). Render nyata `jsPDF`/`html2canvas` di browser ber-auth belum diuji; alur dibuktikan lewat VM stub + kontrak.

## Catatan Sesi 2026-12-23 — Deploy Produksi Fase62–64 + Layanan Foto

**Perintah pemilik:** post/deploy update lokal `~/web-absen` ke Pustaka5 agar muncul di `https://absen.kaseban.my.id`.

**Yang dikerjakan:**
- Commit `ddf2421` (fase62 zona tambah/edit relawan + `POST /foto/unggah`, fase63 filter keaktifan laporan, fase64 export PDF/JPG PJ); `npm test` 235/235 lulus; junk untracked (`Microsoft/`, `fix_test.cjs`, `pj.html.bak`, `tmp_fix.mjs`) tidak di-commit; `index.lock` basi 21 Des dihapus.
- Push `fitur/hapus-absen-pj` dan fast-forward `origin/main` `12a5516..ddf2421`. Auto-deploy Pustaka5 sempat gagal karena DNS GitHub (`Could not resolve host`) dan state masih `12a5516`; setelah DNS pulih, deploy manual `/home/pustaka5/.local/bin/web-absen-auto-deploy` berhasil: tes server 235/235, state `ddf242127ce3...`, aset produksi `?v=ddf242127ce3`.
- Layanan foto produksi sebelumnya belum ada (compose/Caddy server lama tanpa service `foto`). Backup `/home/pustaka5/backup/pre-foto-deploy-20261223-154734/` lalu salin `deploy/docker-compose.yml`, `deploy/caddy/Caddyfile` (tambah `handle /foto/*`), `deploy/foto-service/*` ke `/home/pustaka5/web-absen/deploy`; `service-account.json` dibuat kosong mode 600 (harus diisi kredensial Google asli agar unduh Drive aktif). `docker compose up -d --build foto caddy` + `docker compose restart caddy` (bind-mount Caddyfile baru dibaca setelah restart). Volume baru `relawansync_foto_data`.
- Verifikasi produksi: `index/pj/laporan/zona/sw.js` 200; marker fase62–64 ada di HTML; `POST https://absen.kaseban.my.id/foto/unggah` kode salah → 403 `Kode akses zona tidak dikenali`; `GET /foto/tidakada.jpg` → 404; REST via Caddy normal. DB bersama sudah memuat migrasi fase50–62 (diverifikasi fungsi `zona_simpan_relawan`, `admin_proyeksi_tenaga_*`, dll. ada).
- **Catatan:** folder deploy di server (`/home/pustaka5/web-absen/deploy`) bukan repo auto-deploy; perubahan compose/Caddy/foto-service ke depan harus disalin manual. Render browser ber-auth belum diuji; unggah foto nyata belum diuji end-to-end.
