================================================================================
INSTRUKSI UNTUK SERVER PUSTAKA5 (PostgreSQL Self-Hosted)
================================================================================
File ini berisi langkah-langkah yang harus Anda jalankan di server pustaka5
via SSH agar frontend RelawanSync V2 yang baru diubah berfungsi dengan benar.

Jangan jalankan di komputer pribadi. Jalankan di server pustaka5 saja.

--------------------------------------------------------------------------------
PRASYARAT
--------------------------------------------------------------------------------
- Akses SSH ke server pustaka5
- PostgreSQL sudah berjalan (Docker Compose: Postgres + GoTrue + PostgREST)
- Anda mengetahui host, port, user, password database
- File SQL sudah ada di folder web-absen (dari GitHub atau salinan lokal)

--------------------------------------------------------------------------------
LANGKAH 1: SALIN FILE SQL KE SERVER PUSTAKA5
--------------------------------------------------------------------------------
Dari komputer Anda (bukan server), salin kedua file SQL ini ke pustaka5:

  scp db/fase24_relawan_tetap.sql user@pustaka5:~/
  scp db/fase20_penyeragaman_sistem.sql user@pustaka5:~/

Atau jika Anda sudah berada di server, pastikan keduanya ada di direktori home.

--------------------------------------------------------------------------------
LANGKAH 2: MASUK KE SERVER PUSTAKA5 VIA SSH
--------------------------------------------------------------------------------
  ssh user@pustaka5

--------------------------------------------------------------------------------
LANGKAH 3: JALANKAN MIGRASI SQL DI POSTGRESQL
--------------------------------------------------------------------------------
Contoh menggunakan psql (sesuaikan host, port, user, database dengan milik Anda):

  # Fase 24: Tambahkan kolom status_relawan dan terkait
  psql -h <host-pustaka5> -p 5432 -U postgres -d postgres -f ~/fase24_relawan_tetap.sql

  # Fase 20 (update): Update RPC simpan_personel_v3 agar mendukung status_relawan
  psql -h <host-pustaka5> -p 5432 -U postgres -d postgres -f ~/fase20_penyeragaman_sistem.sql

Jika menggunakan Docker Compose di pustaka5, Anda bisa jalankan lewat container:

  docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec postgres \
    psql -U postgres -d postgres -f /tmp/fase24_relawan_tetap.sql

  docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec postgres \
    psql -U postgres -d postgres -f /tmp/fase20_penyeragaman_sistem.sql

--------------------------------------------------------------------------------
LANGKAH 4: VERIFIKASI KOLOM BARU SUDAH ADA
--------------------------------------------------------------------------------
  psql -h <host-pustaka5> -p 5432 -U postgres -d postgres -c \
    "\d public.master_relawan"

Pastikan kolom berikut muncul di output:
  - status_relawan (text)
  - tgl_mulai_tugas (date)
  - tgl_selesai_tugas (date)
  - lokasi_tugas (text)
  - pj_proyek (text)
  - kategori_tugas (text)

--------------------------------------------------------------------------------
LANGKAH 5: UJI FRONTEND DI BROWSER
--------------------------------------------------------------------------------
Buka https://absen.kaseban.my.id/master.html (atau alamat web absen Anda)
- Buka modal edit data relawan
- Pastikan dropdown "Status Relawan" muncul (Temporer / Tetap)
- Coba ubah salah satu relawan menjadi "Tetap", isi Tanggal Mulai dan PJ Proyek
- Simpan, pastikan tidak ada error

--------------------------------------------------------------------------------
LANGKAH 6: PUSH KE GITHUB (SETELAH SEMUA DIATAS BERHASIL)
--------------------------------------------------------------------------------
Hanya setelah migrasi SQL berhasil dan frontend diuji, baru push ke GitHub:

  git add .
  git commit -m "Tahap 1-8: Relawan Tetap/Temporer, absen terpisah, gaji, dana"
  git push

Auto-deploy di pustaka5 akan menyalin file frontend ke absen.kaseban.my.id
secara otomatis setelah push.

--------------------------------------------------------------------------------
CATATAN
--------------------------------------------------------------------------------
- File SQL aman dijalankan ulang (menggunakan IF NOT EXISTS / IF EXISTS)
- Data relawan lama (Temporer) tidak akan terhapus
- Jangan hapus atau ubah file SQL setelah dijalankan
================================================================================