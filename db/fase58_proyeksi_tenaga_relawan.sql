-- =====================================================================
-- FASE 58: PROYEKSI TENAGA RELAWAN TETAP (ADMIN)
-- =====================================================================
-- Isi:
--   RPC admin_proyeksi_tenaga_relawan() -> jsonb
--   Menghitung relawan tetap dengan masa kerja aktif hari ini
--   (tgl_mulai <= tanggal_jakarta() <= tgl_selesai), dikelompokkan
--   menurut sisa hari: 0-30, 31-60, 61-90, 91+.
--   Relawan yang belum punya baris relawan_masa_kerja TIDAK dihitung
--   (keputusan pemilik 2026-12-20).
--   Hanya admin (public.fase17_admin()), grant hanya authenticated.
-- =====================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.admin_proyeksi_tenaga_relawan()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_tgl date := public.tanggal_jakarta();
    v_total integer := 0;
    v_0_30 integer := 0;
    v_31_60 integer := 0;
    v_61_90 integer := 0;
    v_91_plus integer := 0;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh melihat proyeksi tenaga relawan';
    END IF;

    SELECT
        count(*),
        count(*) FILTER (WHERE (mk.tgl_selesai - v_tgl) BETWEEN 0 AND 30),
        count(*) FILTER (WHERE (mk.tgl_selesai - v_tgl) BETWEEN 31 AND 60),
        count(*) FILTER (WHERE (mk.tgl_selesai - v_tgl) BETWEEN 61 AND 90),
        count(*) FILTER (WHERE (mk.tgl_selesai - v_tgl) > 90)
    INTO v_total, v_0_30, v_31_60, v_61_90, v_91_plus
    FROM public.master_relawan m
    JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
    WHERE m.status_relawan = 'tetap'
      AND mk.tgl_mulai <= v_tgl
      AND mk.tgl_selesai >= v_tgl;

    RETURN jsonb_build_object(
        'tanggal_referensi', to_char(v_tgl, 'YYYY-MM-DD'),
        'total_aktif', v_total,
        'bucket', jsonb_build_array(
            jsonb_build_object('kode', '0_30', 'label', '0–30 hari', 'nilai', v_0_30),
            jsonb_build_object('kode', '31_60', 'label', '31–60 hari', 'nilai', v_31_60),
            jsonb_build_object('kode', '61_90', 'label', '61–90 hari', 'nilai', v_61_90),
            jsonb_build_object('kode', '91_plus', 'label', '91+ hari', 'nilai', v_91_plus)
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_proyeksi_tenaga_relawan() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_proyeksi_tenaga_relawan() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
