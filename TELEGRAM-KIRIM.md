================================================================================
TEMPLATE PENGIRIMAN KE TELEGRAM BOT
================================================================================
File ini adalah template siap pakai untuk mengirim notifikasi ke Telegram bot
Anda. Cukup ganti [TOKEN_BOT_ANDA] dan [CHAT_ID_ANDA] dengan nilai sebenarnya.

Cara pakai:
  1. Buka file ini
  2. Ganti [TOKEN_BOT_ANDA] dengan token bot Anda (dari @BotFather, format: 123456789:AA...);
  3. Ganti [CHAT_ID_ANDA] dengan Chat ID Anda (dapatkan dengan kirim /start ke bot);
  4. Salin isi pesan di bawah ini ke Telegram, atau jalankan skrip curl.

--------------------------------------------------------------------------------
OPSI A: SALIN DAN TEMPEL PESAN KE TELEGRAM (TERCEPAT)
--------------------------------------------------------------------------------
Salin teks di bawah ini dan kirim ke chat bot Telegram Anda:

  🏢 *RelawanSync V2 - Pembaruan Web Absen*

  Tahap 1-8 selesai dibangun (frontend):
  ✅ Relawan Tetap / Temporer (status_relawan)
  ✅ Panel Absensi Relawan Tetap (PJ Proyek)
  ✅ Panel Absensi Relawan Temporer
  ✅ Dashboard Tetap, Temporer, dan Gabungan
  ✅ Gaji & Barokahan
  ✅ Dana Masuk (siap sinkron bot Telegram)
  ✅ Filter dan pencarian status relawan di Master Data

  ⏳ Belum diuji di database (belum ada akses SSH ke pustaka5)
  ⏳ Belum di-push ke GitHub

  Langkah selanjutnya:
  1. Jalankan INSTRUKSI-PUSTAKA5.md di server pustaka5 (2 file SQL)
  2. Uji di https://absen.kaseban.my.id/master.html
  3. Push ke GitHub untuk auto-deploy

  Siap untuk diuji. 🚀

--------------------------------------------------------------------------------
OPSI B: KIRIM MELALUI CURL (UNTUK OTOMATISASI)
--------------------------------------------------------------------------------
Simpan file ini sebagai kirim-telegram.sh, lalu ganti TOKEN dan CHAT_ID:

  #!/bin/bash
  TOKEN="[TOKEN_BOT_ANDA]"
  CHAT_ID="[CHAT_ID_ANDA]"
  PESAN="🏢 RelawanSync V2 - Pembaruan Web Absen selesai dibangun (Tahap 1-8).
  Frontend siap, pending migrasi SQL di pustaka5 dan push ke GitHub."

  curl -s -X POST "https://api.telegram.org/bot$TOKEN/sendMessage" \
    -d chat_id="$CHAT_ID" \
    -d text="$PESAN" \
    -d parse_mode="HTML"

--------------------------------------------------------------------------------
OPSI C: KIRIM FILE KE TELEGRAM (DOKUMENTASI)
--------------------------------------------------------------------------------
  curl -s -X POST "https://api.telegram.org/bot$TOKEN/sendDocument" \
    -F chat_id="$CHAT_ID" \
    -F document="@INSTRUKSI-PUSTAKA5.md"

--------------------------------------------------------------------------------
CATATAN
--------------------------------------------------------------------------------
- Token Bot Father format: 123456789:AABBCCDDEEFF...
- Dapatkan Chat ID dengan kirim /start ke bot Anda
- Jangan bagikan token bot kepada siapa pun
================================================================================