# Catatan Daftar Ulang Relawan (Fase 27)

Status: **draf lokal, belum dijalankan di produksi.**
Branch: `fitur/daftar-ulang-relawan-tetap`

## Keputusan pemilik proyek

- Data formulir dipilah dulu oleh admin, lalu diimpor sebagai CSV/XLSX.
- Import hanya muncul di Master Data setelah kartu **Relawan Tetap** dipilih.
- Satu kolom `no_kta` untuk KTA maupun KTM.
- Foto diunduh ke server (bukan hanya URL), memakai satu service account Drive.
- `tgl_mulai_tugas` dan `lokasi_tugas` belum diisi saat import.
- Karena aturan fase24 mewajibkan keduanya untuk status `tetap`, data masuk
  sebagai `status_relawan = 'temporer'` + `status_pendaftaran = 'daftar_ulang'`.
- Penugasan massal menyusul: centang banyak orang, isi lokasi/tanggal/PJ sekali,
  lalu satu RPC memperbarui semuanya.

## Yang sudah dibuat

- `db/fase27_daftar_ulang.sql`
  - kolom `status_pendaftaran`, `no_kta`, `foto_url`, `foto_path`
  - index unik `no_kta`
  - RPC `impor_daftar_ulang(jsonb)` (admin saja)
  - view `v_personel_terpadu_v4` diperluas
- `master.html` + `js/master.js`
  - tombol dan modal "Import Daftar Ulang" hanya pada tampilan Relawan Tetap
  - pembaca CSV/XLSX, termasuk hyperlink sel Excel
  - pratinjau, deteksi `no_kta` yang sudah ada, pemanggilan endpoint foto
- `deploy/foto-service/` + `deploy/docker-compose.yml` + `deploy/caddy/Caddyfile`
  - endpoint admin-only `POST /foto/unduh`, penyajian `GET /foto/<nama>`
  - volume `foto_data`
- `tests/daftar-ulang.test.mjs`

## Verifikasi

- `npm test`: 55/55 lulus.
- Uji migrasi offline (embedded PostgreSQL): 18/18 lulus, termasuk idempotensi,
  upsert `no_kta`, penolakan zona salah, array kosong, dan peran non-admin.

## Berikutnya

1. Terapkan migrasi fase27 di database target (setelah backup + uji restore).
2. Bangun layar **Penugasan Massal** untuk mengubah pendaftar menjadi
   `status_relawan = 'tetap'` sekaligus mengisi `relawan_penugasan`.
3. Baru setelah itu halaman Absen Relawan Tetap akan melihat mereka.
