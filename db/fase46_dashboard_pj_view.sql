-- =====================================================================
-- RELAWANSYNC V2 - FASE 46: JEMBATAN ABSEN PJ -> DASHBOARD
-- =====================================================================
-- Dashboard sebelumnya hanya membaca v_log_absensi_operasional (input massal).
-- Absen PJ tetap (absen_relawan_tetap) dan temporer (absen_pj_temporer)
-- belum ever masuk dashboard. View ini menyatukan keduanya dalam bentuk
-- yang sama dengan kolom yang dipakai dashboard JS.
-- security_invoker = true: RLS tetap berlaku (admin melihat semua,
-- koordinator hanya melihat lokasinya; temporer memang khusus admin).
-- =====================================================================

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
    coalesce(nullif(btrim(m.jabatan), ''), 'Relawan Tetap') AS bidang,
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

REVOKE ALL ON public.v_absen_pj_dashboard FROM PUBLIC;
GRANT SELECT ON public.v_absen_pj_dashboard TO authenticated;
