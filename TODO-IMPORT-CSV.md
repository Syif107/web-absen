# TODO — Import Data Formulir (CSV/XLSX) ke Data Relawan Tetap

Dibuat: 4 Des 2026 (ide pemilik proyek, dicatat setelah sesi navigasi).
Diperbarui: 4 Des 2026, 14.50 WIB.

## 0. Status ringkas — baca ini dulu

- Fitur import + zona pusat/otonom **sudah dikerjakan di branch** `fitur/import-csv-zona-pusat`
  (4 commit: `71e2169`, `d9fb25b`, `f98eafc`, `3c4f034`). Belum dipush, belum PR, belum merge.
- Produksi `https://absen.kaseban.my.id` hanya menjalankan `main`, jadi fitur ini **tidak terlihat
  di produksi**. Jangan menyimpulkan fitur belum ada hanya karena produksi belum menampilkannya.
- Migrasi `db/fase26`–`db/fase29` **belum dijalankan di database mana pun**. Tanpa migrasi,
  tombol "Simpan ke Master Data" pada import akan gagal.
- Sebelum menghapus atau mengganti bagian mana pun dari alur ini, baca §6 (daftar yang tidak boleh
  dihapus) dan `CATATAN-UPDATE.md` entri 4 Des 14.25 & 14.50.

---

## 1. Jawaban singkat atas pertanyaan

### Timestamp perlu atau tidak?

Tidak wajib. Timestamp hanya berguna untuk urutan pendaftaran dan audit, bukan identitas.
- Parser **sudah mengabaikan** kolom `Timestamp` (tidak ada di `DU_ALIAS`), dan pratinjau
  menandainya "diabaikan".
- Kalau ingin disimpan, tambah kolom `waktu_daftar timestamptz` di migrasi berikutnya. Tunda
  sampai format Google Forms dipastikan (bisa dd/mm atau mm/dd).

### Import langsung di Master → Data Relawan Tetap?

Sudah begitu. Tombol "Import Daftar Ulang" hanya muncul setelah kartu **Data Relawan Tetap**
dipilih. Data masuk sebagai pendaftar (`status_relawan='temporer'`,
`status_pendaftaran='daftar_ulang'`, `kategori_tugas='google_form'`) dan tetap tampil di keranjang
Relawan Tetap lewat `statusRelawanEfektif()` + badge `PENDAFTAR`. Tidak perlu lewat Klasifikasi
Relawan.

### Panel Klasifikasi Relawan dihapus?

Belum. Itu unit terpisah (T6) dan belum dikerjakan.

---

## 2. Peta kolom CSV → database

| Kolom formulir | Kolom DB | Status |
|---|---|---|
| Timestamp | — (diabaikan) | ditandai "diabaikan" di pratinjau |
| NAMA (sesuai KTP) | `nama` (disimpan UPPER) | siap; NAMA kosong = baris dilewati |
| ALAMAT (sesuai KTP) | `alamat` | siap |
| ZONA | `zona_asal` (`zona_1`…`zona_4`, `zona_pusat_otonom`) | siap; "PUSAT / OTONOM" → `zona_pusat_otonom` |
| DPD / OTONOM | `asal_organisasi` (teks UPPER) | siap, belum divalidasi ke tabel organisasi |
| NOMOR HANDPHONE | `no_hp` | siap; nilai disimpan apa adanya, varian tidak wajar hanya ditandai |
| NOMOR KTA / KTM | `no_kta` (unik parsial, **boleh kosong**) | siap; kosong = tetap masuk + penanda |
| KEAHLIAN | `keterampilan` | siap |
| FOTO DIRI | `foto_url` (+ `foto_path` bila diunduh) | siap untuk URL; unduhan butuh layanan foto |
| — | NIP | digenerate `REL-DU-xxxxxxxxxx` |
| — | `status_relawan`, `status_pendaftaran`, `kategori_tugas` | otomatis `temporer`, `daftar_ulang`, `google_form` |

Catatan: NIK, tanggal lahir, jenis kelamin, pendidikan tidak ada di formulir → kosong, diisi
belakangan. Baris tanpa `nama` **ditolak** (masuk daftar `dilewati` dengan nomor baris), tetapi
baris tanpa `no_kta` **diterima** dengan `catatan_identitas = 'KTA/KTM belum ada (import daftar ulang)'`.

---

## 3. Keputusan pemilik yang sudah diambil — jangan diubah tanpa bertanya

1. **Nomor KTA tidak dinormalisasi.** Nilai disimpan persis seperti formulir; varian yang mirip
   (mis. `0003-632` vs `0003632`) hanya **ditandai** di pratinjau, tidak digabung.
2. **Baris tanpa KTA/KTM tetap diimpor** dengan penanda. Pemilik memahami re-import akan
   menggandakan baris tanpa KTA; perapiannya lewat fitur checklist manual nanti.
3. **Zona Pusat / Otonom adalah zona tersendiri**: `zona_pusat_otonom` + kategori `pusat_otonom`,
   **bukan** `zona_1` dan **bukan** `jombang`. Jangan menggabungkannya dengan Jombang. Jangan
   menuliskan alasan "pusat = orang yang sudah terpilih" di UI/dokumen web.
4. **Nama + HP sama** hanya dipakai untuk **melengkapi KTA yang masih kosong** pada baris lama.
   Kalau baris lama sudah punya KTA berbeda → baris baru **dilewati** dan alasannya dilaporkan.
5. **Baris bergeser** (NAMA kosong karena jawaban masuk ke kolom ALAMAT) tidak diimpor;
   ditampilkan di panel "baris tidak diimpor" beserta nomor baris dan alasannya.
6. **Zona 1–4 tetap diturunkan dari kabupaten/kota** oleh resolver otomatis. Hanya zona pusat
   yang merupakan pilihan manual dan tidak boleh ditimpa kabupaten (fase29).

Sisa yang belum diputuskan (jangan dikerjakan sendiri):
- Kelayakan seragam zona pusat: tetap 40 hari seperti zona lain, atau memenuhi sejak hari pertama
  seperti Zona 4?
- KPI "Zona Pusat" di halaman Peringkat (butuh perubahan RPC `daftar_peringkat_v3`).
- Validasi DPD/OTONOM ke tabel organisasi (sekarang hanya peringatan, tidak menolak).
- Apakah Timestamp perlu disimpan.
- Layanan foto `/foto/unduh` sudah aktif atau belum di server.

---

## 4. To-do list

Tanda ⚡ = dibutuhkan segera. Tanda ✅ = selesai di branch.

### T1 ⚡ Terapkan migrasi fase26 → fase27 → fase28 → fase29 di database target
Belum ada di database mana pun: `v_personel_terpadu_v4`, `simpan_personel_v5`,
`impor_daftar_ulang`, kolom `status_pendaftaran`/`no_kta`/`foto_url`/`foto_path`, nilai zona pusat.
Tanpa ini tombol import pasti gagal.
- Urutan wajib: fase26 → fase27 → fase28 → fase29.
- Backup → verifikasi checksum → uji restore → migrasi di DB uji → baru target.
- Terima: `select=status_pendaftaran,no_kta,foto_url` mengembalikan 200/401 (bukan 400 kolom
  hilang), `rpc/impor_daftar_ulang` dikenali, dan baris pusat tidak berubah menjadi zona_1.

### T2 ⚡ Uji import dengan CSV contoh (tanpa menulis produksi)
Siapkan 3 file: (a) normal 5 baris, (b) KTA dobel, (c) zona/DPD aneh. Uji di DB dev.
- Status: parser + RPC diuji offline (harness fase28 19/19; harness fase29 13/13) dan pratinjau
  diuji di browser dengan CSV contoh; belum dijalankan di DB target.

### T3 ✅ Rapikan pratinjau import
- Peta kolom terbaca + kolom Timestamp ditandai "diabaikan".
- Panel ringkasan duplikat (KTA persis/mirip, nama ganda, HP ganda/tidak wajar, baris tanpa KTA,
  baris zona pusat).
- Panel "baris tidak diimpor" dengan nomor baris + alasan.
- File tanpa kolom NAMA ditolak dengan pesan berisi header terbaca.
- Status: selesai (`71e2169`).

### T4 Validasi isi (sebagian selesai)
- ✅ Peta "PUSAT / OTONOM" → `zona_pusat_otonom`.
- ✅ Peringatan KTA mirip, nama ganda, HP ganda, HP tidak wajar (tanpa mengubah nilai).
- Belum: peringatan DPD tidak dikenal (jangan auto-buat tanpa keputusan).

### T5 Penanganan foto
- Kalau link Drive: unduh ke server lewat layanan foto (`deploy/foto-service`), simpan `foto_path`,
  `foto_url` tetap disimpan sebagai sumber.
- Terima: foto tampil di detail personel tanpa membuka Drive.

### T6 Hapus panel Klasifikasi Relawan (belum)
Titik sentuh: `js/app.js`, `klasifikasi-relawan.html`, `js/klasifikasi-relawan.js`, `panduan.html`,
dokumen status, `tests/hardening.test.mjs`.
- Jangan hapus selama alur import belum terbukti di DB target.

### T7 Penugasan Massal (setelah import)
Pilih banyak pendaftar → isi lokasi/tanggal mulai/PJ sekali → ubah `status_relawan='tetap'` +
buat baris `relawan_penugasan`.
- Butuh RPC `kelola_relawan_penugasan` (dipanggil `js/master.js` tetapi belum ada di `db/`).

### T8 Perapian setelah import stabil
- Halaman master menarik `v_personel_terpadu_v3?select=*` ±1,7 MB per buka; ganti `select` kolom
  yang dipakai atau pagination server.
- Perbaiki query `absen-temporer.js` (`v_penugasan…?status=eq.temporer` selalu kosong).

---

## 5. Urutan yang benar sebelum rilis

Prosedur lengkap (backup, uji restore, eksekusi, verifikasi, rollback): **`deploy/RILIS-FASE26-29.md`**.
Ringkasnya:

1. T1: fase26 → 27 → 28 → 29 di DB uji, lalu DB target (butuh perintah rilis eksplisit).
   Gunakan `deploy/scripts/rilis-fase26-29.sh` (dry-run default, `--jalankan` untuk eksekusi)
   dan `deploy/scripts/verifikasi-rilis-fase26-29.sql`.
2. T2: import CSV contoh di DB uji, cocokkan hasil dengan pratinjau.
3. Merge frontend ke `main` setelah migrasi ada (frontend lebih dulu dari migrasi = tombol gagal).
4. T6/T7 menyusul; T4/T5 sesuai keputusan §3.

---

## 6. JANGAN DIHAPUS / JANGAN DIKEMBALIKAN

Bagian-bagian ini terlihat "baru" atau "tidak terpakai" kalau dilihat dari produksi, tetapi
sengaja ada. Menghapusnya akan membatalkan pekerjaan yang sudah diuji.

**UI import daftar ulang (`master.html` + `js/master.js`)**
- Tombol `#btnImportDaftarUlang` dan modal `#modalImportDaftarUlang`.
- `#duPetaKolom`, `#duPeringatanPanel`, `#duDilewatiPanel`, kolom "Baris" dan "Periksa".
- Fungsi `duParseBarisDetail`, `duAnalisisDuplikat`, `duPeringatanBaris`, `duRenderPetaKolom`,
  `duBadge`, `duKunciKta`, `duKunciNama`, `duKunciHp`, `duZonaNormal`.
- Badge `KTA BELUM ADA` pada tabel master dan toast `tanpa_kta`/`dilewati` setelah simpan.
  Jangan diganti dengan aturan "KTA wajib" — pemilik memutuskan baris tanpa KTA tetap masuk.

**Zona pusat/otonom**
- `zona_pusat_otonom` di `js/domain.js`, `LABEL_ZONA_MASTER`, kartu `#ringkasanMasterPusat`,
  opsi di 4 select master, warna baris peringkat, label jalur seragam.
- `kategoriWilayahEfektif`/`kategoriWilayahOtomatisMaster` yang memetakan pusat ke `pusat_otonom`
  (bukan `jombang`).
- Di SQL: CHECK zona/kategori fase28, cabang `zona_label`, RPC `impor_daftar_ulang` fase28, dan
  short-circuit `zona_pusat_otonom` di `wilayah_personel_terpadu` fase29.

**Alur data**
- `status_pendaftaran='daftar_ulang'` + `statusRelawanEfektif()` + badge `PENDAFTAR`: pendaftar
  harus tetap muncul di keranjang Relawan Tetap.
- Pencocokan nama+HP **hanya** untuk melengkapi KTA kosong; jangan menambah dedupe otomatis
  berdasarkan nama saja.

Kalau ragu apakah sesuatu masih dipakai: `grep -rn '<nama fungsi/elemen>' js/*.js *.html tests/*.mjs`
dan baca `CATATAN-UPDATE.md` 4 Des 14.25 & 14.50 sebelum menghapus.
