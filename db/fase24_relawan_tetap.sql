-- =====================================================================
-- RELAWANSYNC V2 - FASE 24: PENYIMPANAN DATA RELAWAN TETAP
-- =====================================================================
-- Menambah kolom penampungan data Relawan Tetap pada tabel master_relawan
-- tanpa menghapus atau mengubah data Relawan Temporer yang sudah ada.
--
-- CARA MENJALANKAN:
--   1. Buka https://supabase.com/dashboard > pilih proyek.
--   2. Klik menu "SQL Editor" di kiri.
--   3. Paste SEMUA isi file ini, lalu klik "Run".
--   4. Salin output "Cek Hasil" untuk konfirmasi migrasi sukses.
-- =====================================================================

BEGIN;

-- -----------------------------------------------------
-- A. TAMBAH KOLOM BARU PADA master_relawan
-- -----------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'master_relawan'
          AND column_name = 'status_relawan'
    ) THEN
        ALTER TABLE public.master_relawan
            ADD COLUMN status_relawan text NOT NULL DEFAULT 'temporer';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'master_relawan'
          AND column_name = 'tgl_mulai_tugas'
    ) THEN
        ALTER TABLE public.master_relawan
            ADD COLUMN tgl_mulai_tugas date;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'master_relawan'
          AND column_name = 'tgl_selesai_tugas'
    ) THEN
        ALTER TABLE public.master_relawan
            ADD COLUMN tgl_selesai_tugas date;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'master_relawan'
          AND column_name = 'lokasi_tugas'
    ) THEN
        ALTER TABLE public.master_relawan
            ADD COLUMN lokasi_tugas text;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'master_relawan'
          AND column_name = 'pj_proyek'
    ) THEN
        ALTER TABLE public.master_relawan
            ADD COLUMN pj_proyek text;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'master_relawan'
          AND column_name = 'kategori_tugas'
    ) THEN
        ALTER TABLE public.master_relawan
            ADD COLUMN kategori_tugas text;
    END IF;
END $$;

-- -----------------------------------------------------
-- B. CONSTRAINT: status_relawan hanya boleh 'tetap' atau 'temporer'
-- -----------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'master_relawan_status_relawan_check'
          AND conrelid = 'public.master_relawan'::regclass
    ) THEN
        ALTER TABLE public.master_relawan
            ADD CONSTRAINT master_relawan_status_relawan_check
            CHECK (status_relawan IN ('tetap', 'temporer'));
    END IF;
END $$;

-- -----------------------------------------------------
-- C. CONSTRAINT: jika status_relawan = 'tetap', wajib isi tgl_mulai_tugas dan lokasi_tugas
-- -----------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'master_relawan_tetap_wajib_isi_check'
          AND conrelid = 'public.master_relawan'::regclass
    ) THEN
        ALTER TABLE public.master_relawan
            ADD CONSTRAINT master_relawan_tetap_wajib_isi_check
            CHECK (
                (status_relawan <> 'tetap')
                OR (tgl_mulai_tugas IS NOT NULL AND lokasi_tugas IS NOT NULL)
            );
    END IF;
END $$;

-- -----------------------------------------------------
-- D. INDEX untuk mempercepat filter status_relawan dan lokasi_tugas
-- -----------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_master_relawan_status_relawan
    ON public.master_relawan (status_relawan);

CREATE INDEX IF NOT EXISTS idx_master_relawan_lokasi_tugas
    ON public.master_relawan (lokasi_tugas);

CREATE INDEX IF NOT EXISTS idx_master_relawan_nip_status
    ON public.master_relawan (nip, status_relawan);

-- -----------------------------------------------------
-- E. RLS: pastikan tabel masih diaktifkan RLS (Fase 0 sudah atur)
-- -----------------------------------------------------
ALTER TABLE public.master_relawan ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------
-- F. CEK HASIL
-- -----------------------------------------------------
SELECT
    column_name,
    data_type,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'master_relawan'
  AND column_name IN (
      'status_relawan', 'tgl_mulai_tugas', 'tgl_selesai_tugas',
      'lokasi_tugas', 'pj_proyek', 'kategori_tugas'
  )
ORDER BY ordinal_position;

SELECT
    (SELECT count(*) FROM public.master_relawan WHERE status_relawan = 'tetap') AS total_relawan_tetap,
    (SELECT count(*) FROM public.master_relawan WHERE status_relawan = 'temporer') AS total_relawan_temporer,
    (SELECT count(*) FROM public.master_relawan) AS total_semua_master;

COMMIT;

NOTIFY pgrst, 'reload schema';