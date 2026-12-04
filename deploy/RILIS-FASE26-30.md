# Rilis fase26 → fase29 (import daftar ulang + zona pusat/otonom)

Dokumen ini adalah prosedur rilis **database**. Frontend belum ikut sampai langkah 5.
Jangan jalankan apa pun di dokumen ini tanpa perintah eksplisit pemilik proyek.

- Branch sumber: `fitur/import-csv-zona-pusat` (commit `71e2169`, `d9fb25b`, `f98eafc`,
  `3c4f034`). Belum dipush.
- Status: **SIAP DIUJI, BELUM DIRILIS**. Database produksi belum disentuh.
- Yang dirilis: fase26 (identitas + `simpan_personel_v5` + v4), fase27 (daftar ulang),
  fase28 (zona pusat + import tanpa KTA), fase29 (resolver tidak menimpa zona pusat).
- Yang **tidak** termasuk: import data CSV, merge/push frontend, Penugasan Massal,
  layanan foto, KPI zona pusat di Peringkat.

## Bukti uji sebelum rilis

- Rehearsal rantai lengkap fase26 → 27 → 28 → 29 di PostgreSQL terpisah: 31/31 lulus
  (kolom, view, fungsi, hak akses, constraint, resolver, import pusat, penugasan, idempotensi
  fase27–29).
- `deploy/scripts/verifikasi-rilis-fase26-29.sql` dijalankan pada hasil rehearsal: lulus.
- `npm test` 72/72.
- Catatan penting yang ditemukan saat rehearsal: `fase27` dan `fase28` sekarang melakukan
  `DROP VIEW IF EXISTS v_personel_terpadu_v4` sebelum membuat ulang view, karena fase26 sudah
  membuat v4 dengan urutan kolom berbeda. Tanpa itu rilis berhenti di fase27.
- **Jangan menjalankan ulang fase26 setelah fase27 terpasang** (v4 fase26 lebih sempit).
  Skrip rilis mendeteksi status dan tidak akan mengulang fase26.

## 0. Prasyarat

- [ ] Perintah rilis dari pemilik proyek sudah diterima.
- [ ] Akses server: `ssh pustaka5@100.126.183.87` (Tailscale aktif) atau jalur cadangan.
- [ ] Ruang disk cukup untuk backup (`df -h /home/pustaka5`).
- [ ] Tidak ada proses import/simpan yang sedang berjalan.
- [ ] Akun admin untuk uji UI tersedia.
- [ ] Salinan branch/artefak tersedia di server (langkah 1).

## 1. Salin artefak ke server (branch belum dipush)

Dari komputer lokal:

```bash
cd ~/web-absen
ssh pustaka5@100.126.183.87 'mkdir -p ~/rilis-fase26-29/db ~/rilis-fase26-29/scripts'
scp db/fase26_master_identitas_relawan.sql \
    db/fase27_daftar_ulang.sql \
    db/fase28_zona_pusat_otonom.sql \
    db/fase29_resolver_zona_pusat.sql \
    pustaka5@100.126.183.87:~/rilis-fase26-29/db/
scp deploy/scripts/rilis-fase26-29.sh \
    deploy/scripts/verifikasi-rilis-fase26-29.sql \
    pustaka5@100.126.183.87:~/rilis-fase26-29/scripts/
```

Di server, pastikan `~/web-absen/deploy` (atau folder compose yang aktif) berisi
`docker-compose.yml` dan `.env`.

## 2. Dry-run (tidak mengubah apa pun)

```bash
cd ~/rilis-fase26-29/scripts
bash rilis-fase26-29.sh \
  --deploy-dir ~/web-absen/deploy \
  --migrasi-dir ~/rilis-fase26-29/db
```

Yang harus terlihat:
- `fase26=false fase27=false fase28=false fase29=false`
- daftar 4 migrasi + sha256
- `DRY-RUN selesai. Tidak ada perubahan.`

Kalau status bukan `false semua`, jangan lanjut: periksa dulu apa yang sudah terpasang.

## 3. Eksekusi

```bash
bash rilis-fase26-29.sh \
  --deploy-dir ~/web-absen/deploy \
  --migrasi-dir ~/rilis-fase26-29/db \
  --jalankan
```

Urutan otomatis: backup → uji restore + bandingkan jumlah `master_relawan`/`log_absensi`
→ fase26 → 27 → 28 → 29 → verifikasi.

Berhenti bila:
- backup kosong,
- hasil restore berbeda dengan produksi,
- satu migrasi error (database tidak di-rollback otomatis; lihat §6).

Catat lokasi backup yang dicetak (`deploy/backup/rilis-YYYYmmdd-HHMMSS`).

## 4. Verifikasi pasca-migrasi

Skrip sudah menjalankan `verifikasi-rilis-fase26-29.sql`. Bisa diulang kapan saja:

```bash
cd ~/web-absen/deploy
docker compose --env-file .env -f docker-compose.yml exec -T db \
  psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  < ~/rilis-fase26-29/scripts/verifikasi-rilis-fase26-29.sql
```

Probe PostgREST (read-only, cukup status code):

```bash
BASE=https://absen.kaseban.my.id
ANON=$(curl -s $BASE/js/supabase-config.js | sed -n 's/.*SUPABASE_ANON_KEY *= *"\([^"]*\)".*/\1/p')
# 401/200 = view ada; 404 = belum terlihat PostgREST
curl -s -o /dev/null -w 'v4: %{http_code}\n' \
  "$BASE/rest/v1/v_personel_terpadu_v4?select=nip&limit=1" \
  -H "apikey: $ANON"
# 401 = RPC ada; 404 = belum ada
curl -s -o /dev/null -w 'rpc: %{http_code}\n' -X POST \
  "$BASE/rest/v1/rpc/impor_daftar_ulang" -H "apikey: $ANON" \
  -H 'Content-Type: application/json' -d '{"p_rows":[]}'
```

Kalau masih 404 setelah migrasi sukses, tunggu reload skema PostgREST
(`NOTIFY pgrst, 'reload schema'` sudah dijalankan migrasi) atau restart container `rest`.

## 5. Rilis frontend (setelah database siap)

Frontend harus menyusul, bukan mendahului. Dua branch belum masuk `main`:
- `fitur/menu-berkelompok` (navigasi berkelompok),
- `fitur/import-csv-zona-pusat` (di atasnya; berisi import + zona pusat).

Pilihan (butuh keputusan pemilik):
1. Push + merge `fitur/menu-berkelompok` lebih dulu, lalu `fitur/import-csv-zona-pusat`.
2. Atau pindahkan hanya commit import/zona ke branch baru dari `main` bila menu grouping
   belum ingin dirilis.

Setelah merge ke `main`, auto-deploy berjalan ±2 menit. Verifikasi:
- buka Master Data → Data Relawan Tetap → kartu Zona Pusat muncul,
- modal Import Daftar Ulang tampil dengan panel kolom/duplikat,
- hash file yang disajikan sama dengan disk (lihat `LANJUTKAN.md` §7).

## 6. Rollback

Migrasi bersifat aditif, tetapi fase28/29 mengganti view/fungsi. Rollback = restore backup.

```bash
# 1. hentikan penulisan (minta pengguna berhenti input)
# 2. ekspor data yang masuk setelah backup bila perlu
cd ~/web-absen/deploy
docker compose --env-file .env -f docker-compose.yml exec -T db \
  pg_dump -U postgres -d postgres --schema=public --format=custom \
  > ~/sebelum-rollback-$(date +%Y%m%d-%H%M%S).dump

# 3. pulihkan schema public dari backup rilis (DESTRUKTIF)
docker compose --env-file .env -f docker-compose.yml exec -T db \
  psql -U postgres -d postgres -c 'drop schema public cascade; create schema public;'
docker compose --env-file .env -f docker-compose.yml exec -T db \
  pg_restore -U postgres -d postgres --no-owner --no-privileges \
  < ~/web-absen/deploy/backup/rilis-YYYYmmdd-HHMMSS/public.dump
```

Setelah restore: jalankan `deploy/scripts/verifikasi.sql`, reload PostgREST, dan pastikan
frontend yang aktif sesuai skema (bila frontend sudah terlanjur dirilis, rollback frontend
juga ke commit `main` sebelumnya).

## 7. Uji import setelah rilis (data nyata)

Gunakan file kecil dulu (3–5 baris, data rekaan), bukan CSV 37 baris:

1. Master Data → Data Relawan Tetap → Import Daftar Ulang.
2. Unggah CSV kecil, periksa peta kolom + panel duplikat, lalu simpan.
3. Cek: toast `inserted`, badge `PENDAFTAR`, badge `KTA BELUM ADA` untuk baris tanpa KTA.
4. Hapus baris uji lewat aksi Hapus (bukan SQL manual) setelah cocok.
5. Baru impor CSV asli; cocokkan jumlah dengan pratinjau (32 valid / 4 dilewati untuk file
   contoh 4 Des 2026).

Peringatan: preview `:5500` dan produksi memakai database yang sama. Setelah rilis, uji tulis
di preview = menulis produksi.

## 8. Batasan yang sudah diketahui

- Import menghasilkan **pendaftar** (`temporer` + `daftar_ulang`), belum relawan tetap.
  Untuk menjadikan tetap: Penugasan Massal (belum dibuat) atau edit satu per satu.
- Re-import baris tanpa KTA akan menggandakan baris (keputusan pemilik; dirapikan lewat
  checklist manual nanti).
- KPI "Zona Pusat" di Peringkat belum ada (RPC `daftar_peringkat_v3` hanya `zona4`).
- Kelayakan seragam zona pusat masih 40 hari (belum diputuskan pemilik).
- Fungsi merge lama (`merge_relawan_manual`, `merge_relawan_tercatat`) belum mengenal
  `zona_pusat_otonom`/`pusat_otonom`; jangan memakai jalur merge untuk data pusat sampai
  migrasi tersendiri dibuat.
- Layanan `/foto/unduh` belum dipastikan aktif; `foto_path` bisa kosong.

## 9. Checklist ringkas

- [ ] Perintah rilis diterima
- [ ] Artefak disalin ke server
- [ ] Dry-run: status semua `false`, daftar 4 migrasi benar
- [ ] Eksekusi `--jalankan`: backup + restore test lulus
- [ ] fase26, 27, 28, 29 sukses berurutan
- [ ] Verifikasi SQL lulus (blok HARUS tidak ada yang gagal)
- [ ] Probe PostgREST: v4 dan RPC tidak 404
- [ ] Frontend dirilis (merge `main`) dan hash file cocok
- [ ] Uji import 3–5 baris, lalu hapus data uji
- [ ] Impor CSV asli, cocokkan jumlah
- [ ] Catat hasil di `CATATAN-UPDATE.md`
