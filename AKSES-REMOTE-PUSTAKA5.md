================================================================================
SETUP AWAL AKSES SSH REMOTE KE PUSTAKA5 DARI PC SERVER KANTOR
================================================================================
Panduan langkah demi langkah untuk mengatur akses SSH dari PC server kantor ke
server pustaka5 lewat Tailscale, tanpa harus datang ke kantor.

--------------------------------------------------------------------------------
PRASYARAT (SUDAH TERPENUHI)
--------------------------------------------------------------------------------
- pustaka5 dan PC server kantor sudah terhubung dalam satu tailnet Tailscale
  (akun rekan kerja, beda akun login tidak masalah)
- SSH daemon di pustaka5 sudah aktif (selalu ON)
- Anda memiliki akses login ke PC server kantor

--------------------------------------------------------------------------------
LANGKAH 1: DAPATKAN ALAMAT TAILSCALE PUSTAKA5
--------------------------------------------------------------------------------
Jalankan di PC server kantor:

  tailscale status

Cari baris yang berisi nama pustaka5. Contoh output:

  100.73.11.44  pustaka5  tailscale

Amati IP-nya (contoh: `100.73.11.44`). Simpan IP ini, akan dipakai untuk semua
perintah SSH selanjutnya.

--------------------------------------------------------------------------------
LANGKAH 2: DAPATKAN USERNAME DAN PASSWORD SSH PUSTAKA5
--------------------------------------------------------------------------------
Anda perlu mengetahui:
- Username SSH di pustaka5 (misal: `pustaka5`, `root`, atau nama user lain)
- Password SSH untuk user itu

Jika belum tahu, tanya rekan kerja yang awalnya mengatur pustaka5.

--------------------------------------------------------------------------------
LANGKAH 3: UJI KONEKSI SSH PERTAMA KALI
--------------------------------------------------------------------------------
Dari PC server kantor, jalankan:

  ssh <username>@<ip-tailscale-pustaka5>

Contoh:

  ssh pustaka5@100.73.11.44

Akan muncul pertanyaan fingerprint:

  Are you sure you want to continue connecting (yes/no/[fingerprint])?

Ketik `yes` lalu tekan Enter. Masukkan password SSH pustaka5.

Jika berhasil, prompt akan berubah menjadi prompt di pustaka5, misal:

  user@pustaka5:~$

Berarti koneksi SSH berhasil.

--------------------------------------------------------------------------------
LANGKAH 4: SET KUNCI SSH (TANPA KETIK PASSWORD SETIAP KALI)
--------------------------------------------------------------------------------
Di PC server kantor:

  ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
  ssh-copy-id -i ~/.ssh/id_ed25519.pub <username>@<ip-tailscale-pustaka5>

Contoh:

  ssh-copy-id -i ~/.ssh/id_ed25519.pub pustaka5@100.73.11.44

Masukkan password sekali terakhir saat diminta.

Setelah itu, coba masuk lagi:

  ssh <username>@<ip-tailscale-pustaka5>

Seharusnya langsung masuk tanpa mengetik password.

--------------------------------------------------------------------------------
LANGKAH 5: JALANKAN PERINTAH DARI JARAK JAUH (TANPA MASUK INTERAKTIF)
--------------------------------------------------------------------------------
Setelah kunci SSH terpasang, Anda bisa jalankan perintah tunggal dari PC server
kantor tanpa harus masuk ke pustaka5 terlebih dahulu:

  ssh <username>@<ip-tailscale-pustaka5> "cd /home/pustaka5/web-absen && git status"

  ssh <username>@<ip-tailscale-pustaka5> "psql -h localhost -U postgres -d postgres -c '\d public.master_relawan'"

Atau masuk interaktif seperti biasa:

  ssh <username>@<ip-tailscale-pustaka5>

--------------------------------------------------------------------------------
LANGKAH 6: SETELAH BISA SSH, JALANKAN MIGRASI SQL
--------------------------------------------------------------------------------
Lihat file `INSTRUKSI-PUSTAKA5.md` (sudah dikirim ke Telegram sebelumnya).

Singkatnya:

  scp db/fase24_relawan_tetap.sql <username>@<ip-tailscale-pustaka5>:~/
  scp db/fase20_penyeragaman_sistem.sql <username>@<ip-tailscale-pustaka5>:~/

  ssh <username>@<ip-tailscale-pustaka5> "psql -h localhost -U postgres -d postgres -f ~/fase24_relawan_tetap.sql"
  ssh <username>@<ip-tailscale-pustaka5> "psql -h localhost -U postgres -d postgres -f ~/fase20_penyeragaman_sistem.sql"

Setelah itu verifikasi kolom baru di `master_relawan`, uji frontend di
`absen.kaseban.my.id`, baru push ke GitHub untuk auto-deploy.

--------------------------------------------------------------------------------
TROUBLESHOOTING
--------------------------------------------------------------------------------
Masalah: Connection refused / Connection timed out
Penyebab: SSH daemon tidak aktif di pustaka5, atau IP Tailscale salah.
Solusi: Pastikan `systemctl status ssh` di pustaka5 menunjukkan active. Pastikan
IP yang dipakai adalah IP Tailscale pustaka5, bukan IP lokal biasa.

Masalah: Permission denied (publickey)
Penyebab: Kunci SSH belum disalin ke pustaka5.
Solusi: Jalankan `ssh-copy-id` lagi seperti di Langkah 4.

--------------------------------------------------------------------------------
CATATAN KEAMANAN
--------------------------------------------------------------------------------
- Jangan buka port 22 SSH langsung ke internet publik.
- Selalu pakai Tailscale untuk akses SSH jarak jauh.
- Simpan kunci pribadi (~/.ssh/id_ed25519) dengan izin 600.
================================================================================