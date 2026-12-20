-- =====================================================================
-- RELAWANSYNC V2 - FASE 60B: BIDANG ABSEN PJ TETAP MEMAKAI KEAHLIAN
-- =====================================================================
-- Sebelumnya view memakai master_relawan.jabatan dan jatuh ke
-- 'Relawan Tetap' saat jabatan kosong. Form PJ/Google Form mengisi
-- master_relawan.keterampilan (Keahlian), jadi urutan yang benar:
--   keterampilan -> jabatan -> 'Relawan Tetap'.
-- =====================================================================
BEGIN;

CREATE OR REPLACE VIEW public.v_absen_pj_dashboard
WITH (security_invoker = true)
AS
SELECT
    a.id,
    a.tanggal,
    CASE WHEN a.sesi = 'Siang' THEN 'Pagi' ELSE a.sesi END AS sesi,
    a.lokasi_tugas AS lokasi,
    a.nip,
    coalesce(nullif(btrim(m.nama), ''), a.nip) AS nama,
    coalesce(nullif(btrim(m.keterampilan), ''), nullif(btrim(m.jabatan), ''), 'Relawan Tetap') AS bidang,
    coalesce(nullif(btrim(m.asal_organisasi), ''), '-') AS organisasi,
    true AS terhubung,
    'tetap'::text AS kategori
FROM public.absen_relawan_tetap a
LEFT JOIN public.master_relawan m ON m.nip = a.nip
WHERE a.status = 'hadir'

UNION ALL

SELECT
    t.id + 1000000000,
    t.tanggal,
    t.sesi,
    t.lokasi_tugas AS lokasi,
    t.nip,
    t.nama,
    coalesce(nullif(btrim(t.bidang), ''), 'Temporer') AS bidang,
    coalesce(nullif(btrim(t.organisasi), ''), '-') AS organisasi,
    true AS terhubung,
    'temporer'::text AS kategori
FROM public.absen_pj_temporer t;

REVOKE ALL ON public.v_absen_pj_dashboard FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_absen_pj_dashboard TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
