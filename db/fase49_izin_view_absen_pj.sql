-- =====================================================================
-- RELAWANSYNC V2 - FASE 49: IZIN BACA TABEL DASAR VIEW ABSEN PJ
-- =====================================================================
-- Latar:
--   Fase43 mencabut seluruh izin public.absen_pj_temporer dari anon dan
--   authenticated (termasuk SELECT) lalu hanya memasang RLS policy admin.
--   Fase46 membuat v_absen_pj_dashboard dengan security_invoker = true,
--   sehingga query view oleh akun login (authenticated) ikut memeriksa
--   izin SELECT ke tabel dasar. Tanpa GRANT SELECT, query view gagal
--   "permission denied for table absen_pj_temporer" dan dashboard/laporan
--   tidak pernah menerima baris absen PJ.
--
-- Perbaikan:
--   Beri SELECT pada tabel dasar untuk authenticated. Akses baris tetap
--   dibatasi RLS absen_pj_temporer_admin_select (hanya fase17_admin()),
--   dan anon tetap tidak punya izin apa pun.
--
-- Verifikasi setelah migrasi:
--   SELECT has_table_privilege('authenticated', 'public.absen_pj_temporer', 'SELECT') AS temporer_select,
--          has_table_privilege('authenticated', 'public.v_absen_pj_dashboard', 'SELECT') AS view_select,
--          has_table_privilege('anon', 'public.absen_pj_temporer', 'SELECT') AS anon_select;
--   -- harus: true, true, false
-- =====================================================================

BEGIN;

GRANT SELECT ON TABLE public.absen_pj_temporer TO authenticated;
GRANT SELECT ON public.v_absen_pj_dashboard TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
