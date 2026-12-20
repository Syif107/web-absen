# SOP Absen Kertas (Susulan)

## Tujuan

Menjaga agar kehadiran tetap tercatat bila server atau sistem digital bermasalah,
tanpa membuka celah pengubahan absensi lama. Kertas absensi adalah bukti fisik;
input digital susulan dilakukan oleh PJ lokasi setelah sistem kembali normal.

## Siapa yang Mengisi

- **Hari normal:** PJ lokasi mengabsenkan relawan langsung lewat `pj.html`
  (tab Relawan Tetap atau Temporer / Kerja Bakti).
- **Saat server down / sistem bermasalah:** PJ mencatat kehadiran pada formulir
  kertas di lokasi.
- **Saat sistem kembali normal:** PJ lokasi yang memasukkan susulan lewat
  `pj.html`, bukan admin. Admin hanya memverifikasi foto kertas dan riwayat.

## Formulir Kertas

Minimal memuat:

- Tanggal dan sesi (Pagi / Malam)
- Nama lokasi proyek
- Nomor, Nama, NIP (bila ada), Bidang/Jabatan, Asal Organisasi
- Keterangan kondisi (mis. server down)
- Tanda tangan PJ lokasi

Kertas disimpan sebagai bukti fisik di lokasi/arsip.

## Input Massal Admin (`input.html`)

- Setiap baris hasil pratinjau **default dicatat sebagai Temporer / Kerja Bakti**
  (tanpa NIP, tanpa Master, masuk ke `absen_pj_temporer`).
- Centang kolom **Relawan Tetap** hanya untuk baris yang benar-benar relawan
  tetap terdaftar; sistem lalu mencocokkan NIP/Master dan menandai typo.
- Batch bisa berisi campuran baris temporer dan relawan tetap.

## Alur Susulan

1. PJ membuka `pj.html`, memilih tanggal susulan di kontrol tanggal.
2. Tanggal yang diizinkan hanya hari ini sampai **7 hari ke belakang**.
3. Klik tombol absen (Masuk Pagi / Masuk Malam) untuk relawan tetap, atau isi
   tab Temporer / Kerja Bakti lalu simpan.
4. Untuk tanggal mundur, sistem meminta **alasan susulan**; isi alasan singkat
   (mis. server down, listrik padam).
5. Sistem menyimpan alasan dengan awalan `[SUSULAN KERTAS]` di kolom `catatan`
   (relawan tetap) atau `keterangan` (temporer).
6. PJ dapat membatalkan salah input susulan pada tanggal yang sama selama masih
   dalam batas 7 hari. Pembatalan relawan tetap tercatat di audit.
7. Admin memverifikasi kertas fisik dan riwayat; koreksi permanen tetap melalui
   jalur admin yang ada.

## Batas dan Larangan

- Tidak ada input susulan untuk tanggal di masa depan.
- Tidak ada input susulan lebih dari 7 hari ke belakang.
- Alasan susulan wajib untuk tanggal mundur.
- Jangan mengubah atau menghapus data tanggal lama di luar batas 7 hari lewat
  jalur PJ; gunakan koreksi admin bila diperlukan.
- Kertas bukan pengganti absen digital harian; kertas hanya cadangan saat
  sistem tidak dapat dipakai.
