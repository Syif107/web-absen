# TODO — Import Data Formulir (CSV/XLSX) ke Data Relawan Tetap

Dibuat: 4 Des 2026 (ide pemilik proyek, dicatat setelah sesi navigasi).
Branch acuan: `fitur/menu-berkelompok` (belum dipush). Rencana besar: `RENCANA-PEMBAHARUAN.md`.

---

## 1. Jawaban singkat atas pertanyaan

### Timestamp perlu atau tidak?

Tidak wajib. Timestamp hanya berguna untuk urutan pendaftaran dan audit, bukan identitas.
- Parser saat ini **sudah mengabaikan** kolom `Timestamp` (tidak ada di `DU_ALIAS`, `js/master.js:2160`), jadi CSV apa adanya tetap bisa diimpor.
- Kalau ingin disimpan, tambah kolom `waktu_daftar timestamptz` di migrasi berikutnya. **Tunda** sampai ada contoh CSV asli: format Google Forms (`12/3/2026 14:22:05`) bisa dd/mm atau mm/dd, dan salah parse tidak kelihatan sampai data dipakai.
- Untuk sekarang: biarkan di file, jangan disimpan. Tidak menghalangi import.

### Import langsung di Master → Data Relawan Tetap?

Sudah begitu. Tombol "Import Daftar Ulang" hanya muncul setelah kartu **Data Relawan Tetap** dipilih (`js/master.js:992`), dan modalnya sudah menyatakan data masuk sebagai pendaftar. Tidak perlu lewat Klasifikasi Relawan.

### Panel Klasifikasi Relawan dihapus?

Bisa, dan memang tidak perlu kalau satu-satunya jalur input adalah CSV formulir. Tapi ini unit terpisah: menyentuh nav (`js/app.js:119`), halaman + JS-nya, `panduan.html` bagian 7, dan dokumen. Daftar sentuh ada di T6.

---

## 2. Peta kolom CSV → database

Sudah dicek terhadap `js/master.js` (parser) dan `db/fase27_daftar_ulang.sql` (RPC `impor_daftar_ulang`).

| Kolom formulir | Kolom DB | Status |
|---|---|---|
| Timestamp | — (diabaikan) | opsional, lihat §1 |
| NAMA (sesuai KTP) | `nama` (disimpan UPPER) | siap |
| ALAMAT (sesuai KTP) | `alamat` | siap |
| ZONA | `zona_asal` (`zona_1`…`zona_4`) | siap, **hanya menerima angka 1–4 / "Zona N"** |
| DPD / OTONOM | `asal_organisasi` (teks UPPER) | siap, tapi tidak divalidasi ke tabel organisasi |
| NOMOR HANDPHONE | `no_hp` | siap |
| NOMOR KTA OPSHID | `no_kta` (unik, wajib) | siap; duplikat = baris lama di-update |
| KEAHLIAN | `keterampilan` | siap |
| FOTO DIRI | `foto_url` (+ `foto_path` bila diunduh) | siap untuk URL; unduhan butuh layanan foto |
| — | NIP | digenerate `REL-DU-xxxxxxxxxx` |
| — | `status_relawan`, `status_pendaftaran`, `kategori_tugas` | otomatis `temporer`, `daftar_ulang`, `google_form` |

Catatan: NIK, tanggal lahir, jenis kelamin, pendidikan tidak ada di formulir → kosong, diisi belakangan. Baris tanpa `nama` atau tanpa `no_kta` **ditolak** oleh RPC dan masuk daftar `dilewati`.

---

## 3. Keputusan yang menunggu pemilik proyek

1. **Isi kolom ZONA** — angka ("1"/"Zona 1") atau nama wilayah ("Jawa Timur")? Parser hanya paham angka; kalau nama wilayah, perlu peta wilayah → zona.
2. **DPD / OTONOM** — kalau isinya nama DPD yang belum ada di tabel organisasi: dibuatkan otomatis, atau ditolak saat pratinjau?
3. **FOTO DIRI** — berupa link Google Drive (harus dibuka aksesnya) atau file? Kalau link Drive, foto baru bisa diunduh ke server lewat layanan `/foto` yang butuh service account.
4. **Duplikat KTA** — setuju baris lama ditimpa (alamat/HP/keahlian/foto diperbarui, NIP tetap)?
5. **Baris tanpa KTA** — dilewati (sekarang) atau tetap masuk dengan penanda "KTA belum ada"?
6. **Timestamp** — simpan atau abaikan? (rekomendasi: abaikan dulu).

---

## 4. To-do list

Urut dari yang paling menghambat. Tanda ⚡ = dibutuhkan besok.

### T1 ⚡ Terapkan migrasi fase26 + fase27 di database target
Belum ada di produksi: `v_personel_terpadu_v4` dan `simpan_personel_v5` 404, kolom `status_pendaftaran`/`no_kta`/`foto_url`/`foto_path` tidak ada, RPC `impor_daftar_ulang` tidak ada. Tanpa ini tombol import pasti gagal.
- Backup → verifikasi checksum → uji restore → migrasi di DB uji → baru target.
- Terima: `select=status_pendaftaran,no_kta,foto_url` mengembalikan 200/401 (bukan 400 kolom hilang) dan `rpc/impor_daftar_ulang` dikenali.

### T2 ⚡ Uji import dengan CSV contoh (tanpa menulis produksi)
Siapkan 3 file: (a) normal 5 baris, (b) KTA dobel, (c) zona/DPD aneh. Uji di DB dev.
- Terima: hasil `inserted/updated/skipped` masuk akal, pratinjau menandai baris bermasalah sebelum simpan.
- Status: parser + RPC diuji offline (harness fase28, 19/19) dan pratinjau diuji di browser dengan CSV contoh; belum dijalankan di DB target.

### T3 ⚡ Rapikan pratinjau import
- Tampilkan pemetaan kolom yang terdeteksi ("NAMA (sesuai KTP) → nama", dst) supaya user tahu apa yang dikenali.
- Tandai jelas kolom Timestamp sebagai "diabaikan".
- Tolak file tanpa kolom NAMA atau KTA dengan pesan yang menyebut kolom yang kurang.
- Terima: user bisa melihat 9 kolom terpetakan/8 dipakai sebelum menekan simpan.
- Status: selesai. Kolom KTA tidak lagi wajib (baris tanpa KTA tetap masuk dengan penanda); file tanpa NAMA ditolak; baris bergeser/duplikat ditampilkan.

### T4 Validasi isi (setelah keputusan §3)
- Peta zona dari nama wilayah bila diperlukan.
- Peringatan DPD tidak dikenal (jangan auto-buat tanpa keputusan).
- Normalisasi nomor HP (08…, +62…).
- Terima: baris bermasalah tampil sebagai peringatan, bukan gagal senyap.

### T5 Penanganan foto
- Kalau link Drive: unduh ke server lewat layanan foto yang sudah ada (`deploy/foto-service`), simpan `foto_path`, `foto_url` tetap disimpan sebagai sumber.
- Kalau file: unggah massal per baris.
- Terima: foto tampil di detail personel tanpa membuka Drive.

### T6 Hapus panel Klasifikasi Relawan
Titik sentuh: `js/app.js` (item nav "Klasifikasi Relawan"), `klasifikasi-relawan.html`, `js/klasifikasi-relawan.js`, `panduan.html` (bagian 7), `LANJUTKAN.md`, `RENCANA-PEMBAHARUAN.md`, `CATATAN-UPDATE.md`, `tests/hardening.test.mjs` (cek regex yang menyebut nama halaman).
- Verifikasi: `npm test`, `grep -rn 'klasifikasi-relawan' --include=*.html --include=*.js .` bersih, tidak ada tautan rusak.
- Terima: menu Master Data hanya berisi Master Data Relawan + Kontrol Seragam.

### T7 Penugasan Massal (setelah import)
Pilih banyak pendaftar → isi lokasi/tanggal mulai/PJ sekali → ubah `status_relawan='tetap'` + buat baris `relawan_penugasan`.
- Ini yang membuat mereka muncul di Absen Relawan Tetap.
- Butuh RPC `kelola_relawan_penugasan` (dipanggil `js/master.js:1174` tapi belum ada di `db/`).
- Terima: 10 pendaftar jadi tetap dalam satu aksi, riwayat penugasan tidak menimpa baris lama.

### T8 Perapian setelah import stabil
- Halaman master menarik `v_personel_terpadu_v3?select=*` ±1,7 MB per buka; ganti `select` kolom yang dipakai atau pagination server.
- Perbaiki query `absen-temporer.js` (`v_penugasan…?status=eq.temporer` selalu kosong).
- Update `CATATAN-UPDATE.md` + dokumen status.

---

## 5. Urutan yang disarankan besok

1. T1 (migrasi) — tanpa ini semua mentok.
2. T2 + T3 (uji CSV + pratinjau) — fitur bisa dipakai.
3. T6 (hapus Klasifikasi) — cepat, setelah import terbukti jalan.
4. T7 (penugasan massal) — supaya data formulir bisa jadi relawan tetap.
5. T4/T5 menyusul sesuai jawaban §3.
