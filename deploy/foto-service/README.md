# Layanan Foto Daftar Ulang

Layanan kecil ini mengunduh foto dari tautan Google Drive ke volume server,
menerima unggahan foto dari halaman zona, lalu menyajikannya kembali di
`/foto/<nama-file>`. Unduh hanya untuk admin yang sudah login; unggah dari
zona wajib menyertakan kode akses yang divalidasi server.

## Sekali saja di server

1. Buat service account di Google Cloud, aktifkan **Google Drive API**.
2. Unduh kunci JSON-nya dan simpan di:
   `deploy/foto-service/service-account.json`
   File ini sudah masuk `.gitignore`; jangan pernah di-commit.
3. Bagikan folder/file Drive formulir ke alamat email service account itu
   (cukup akses lihat).
4. Pastikan `deploy/.env` berisi `JWT_SECRET`, `ANON_KEY`, dan
   `FOTO_SERVICE_ACCOUNT_PATH` (default sudah menunjuk ke file di atas).
5. Jalankan:
   `docker compose up -d --build foto caddy`

## Mengurangi input rahasia satu per satu

- `node deploy/scripts/generate-keys.mjs --write` mengisi `JWT_SECRET`,
  `ANON_KEY`, dan `SERVICE_ROLE_KEY` otomatis.
- Kalau server lama masih bisa diakses, salin `deploy/.env` lama ke server baru;
  hanya nilai yang berubah (URL, CORS, password database) yang perlu disesuaikan.
- `node deploy/scripts/set-frontend-endpoint.mjs --url ... --anon-key ...`
  menyelaraskan `js/supabase-config.js` dan versi cache service worker.
- Untuk Google, cukup satu service account JSON di server. Jangan membuat API
  key per pengguna.

## Unggah dari halaman zona

`POST /foto/unggah` menerima `multipart/form-data`:

- `kode`: kode akses zona, divalidasi ulang lewat `POST /rest/v1/rpc/zona_masuk`
  memakai `ANON_KEY` (bukan token pengguna, bukan service-role).
- `file`: JPG/PNG/WebP maksimal 12 MB. Browser mengompres gambar ke JPEG
  sebelum mengirim, tetapi server tetap memeriksa magic bytes dan ukuran.

Balasan sukses: `{ "path": "/foto/<nama-acak>.jpg", "zona": "zona_1" }`.
Nama file selalu dibuat acak; nama dari pengguna tidak dipakai langsung.

Endpoint ini mengikuti rute Caddy `handle /foto/*` yang sudah ada, jadi tidak
perlu menambah konfigurasi Caddy. Setelah mengubah `app.py`, image foto perlu
di-build ulang (`docker compose up -d --build foto caddy`) agar endpoint aktif.

## Batas keamanan

- Endpoint `POST /foto/unduh` menolak request tanpa token admin yang sah.
- Endpoint `POST /foto/unggah` menolak kode zona yang tidak dikenali dengan
  HTTP 403; tidak ada penulisan publik ke volume foto.
- Hanya tautan `https://drive.google.com`, `docs.google.com`, dan host Google
  terkait yang diterima, untuk mencegah server dipakai mengambil URL sembarang.
- Nama file dibuat acak; nama dari pengguna tidak dipakai langsung.
