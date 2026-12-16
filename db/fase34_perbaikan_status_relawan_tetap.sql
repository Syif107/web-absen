-- ==============================================
-- FASE 34: Perbaikan status_relawan relawan tetap
-- ==============================================
-- Beberapa relawan yang diimpor lewat jalur daftar ulang
-- sebelumnya tersimpan sebagai status_relawan = 'temporer'
-- meski seharusnya 'tetap'. Akibatnya mereka tidak muncul
-- di pj_cari_master (filter status_relawan = 'tetap').
--
-- Migrasi ini mengubah status_relawan menjadi 'tetap' untuk
-- seluruh master_relawan yang memiliki status_pendaftaran =
-- 'daftar_ulang' namun status_relawan masih 'temporer'.
-- Hanya untuk kartu Relawan Tetap, bukan Relawan Temporer.
-- ==============================================

UPDATE public.master_relawan
SET status_relawan = 'tetap'
WHERE status_pendaftaran = 'daftar_ulang'
  AND status_relawan <> 'tetap';

-- Verifikasi jumlah yang diperbaiki (dapat dilihat di pesan output UPDATE)
-- SELECT count(*) FROM public.master_relawan
--   WHERE status_pendaftaran = 'daftar_ulang' AND status_relawan = 'tetap';
