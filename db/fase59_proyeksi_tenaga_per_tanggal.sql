-- ====================================================================
-- FASE 59: PROYEKSI TENAGA RELAWAN PER TANGGAL, ZONA, LOKASI PROYEK
-- ====================================================================
-- Isi:
--   1. DROP admin_proyeksi_tenaga_relawan() versi fase58 (bucket 30 hari).
--   2. admin_proyeksi_tenaga_relawan(p_dari, p_sampai, p_lokasi) -> jsonb
--      - titik[]: jumlah relawan tetap yang masih dalam masa kerja pada
--        SETIAP tanggal di rentang (termasuk tanggal bernilai 0).
--      - zona[]: 5 zona, jumlah relawan tetap dengan masa kerja aktif HARI INI
--        (semua lokasi; snapshot, tidak terpengaruh p_lokasi/rentang).
--      - p_lokasi opsional: hanya relawan yang punya penugasan aktif di lokasi
--        itu PADA TANGGAL yang sedang dihitung.
--   3. admin_proyeksi_tenaga_tanggal(p_tanggal, p_lokasi) -> TABLE daftar nama.
--   Populasi selalu: master_relawan.status_relawan = 'tetap' DAN
--   relawan_masa_kerja terisi (INNER JOIN; yang belum isi masa kerja tidak
--   pernah dihitung). Tanggal acuan server: public.tanggal_jakarta().
--   Hanya admin (public.fase17_admin()); grant hanya authenticated.
BEGIN;

DROP FUNCTION IF EXISTS public.admin_proyeksi_tenaga_relawan();

CREATE OR REPLACE FUNCTION public.admin_proyeksi_tenaga_relawan(
   p_dari date DEFAULT NULL,
   p_sampai date DEFAULT NULL,
   p_lokasi text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
   v_tgl date := public.tanggal_jakarta();
   v_dari date;
   v_sampai date;
   v_lokasi text := nullif(btrim(coalesce(p_lokasi, '')), '');
   v_titik jsonb;
   v_zona jsonb;
BEGIN
   IF NOT public.fase17_admin() THEN
      RAISE EXCEPTION 'Hanya admin yang boleh melihat proyeksi tenaga relawan';
   END IF;

   v_dari := coalesce(p_dari, date_trunc('month', v_tgl)::date);
   v_sampai := coalesce(p_sampai, (date_trunc('month', v_tgl) + interval '1 month - 1 day')::date);

   IF v_sampai < v_dari THEN
      RAISE EXCEPTION 'Tanggal sampai tidak boleh sebelum tanggal mulai';
   END IF;
   IF (v_sampai - v_dari) > 92 THEN
      RAISE EXCEPTION 'Rentang tanggal maksimal 93 hari';
   END IF;

   WITH hari AS (
      SELECT gs::date AS tanggal
        FROM generate_series(v_dari, v_sampai, interval '1 day') AS gs
   )
   SELECT jsonb_agg(
              jsonb_build_object(
                 'tanggal', to_char(h.tanggal, 'YYYY-MM-DD'),
                 'jumlah', coalesce(j.jumlah, 0)
              ) ORDER BY h.tanggal
          )
      INTO v_titik
      FROM hari h
      LEFT JOIN LATERAL (
         SELECT count(DISTINCT m.nip) AS jumlah
           FROM public.master_relawan m
           JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
          WHERE m.status_relawan = 'tetap'
            AND mk.tgl_mulai <= h.tanggal
            AND mk.tgl_selesai >= h.tanggal
            AND (v_lokasi IS NULL OR EXISTS (
                   SELECT 1
                     FROM public.relawan_penugasan rp
                    WHERE rp.nip = m.nip
                      AND rp.lokasi_tugas = v_lokasi
                      AND rp.tgl_mulai <= h.tanggal
                      AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= h.tanggal)
                ))
      ) j ON true;

   SELECT jsonb_agg(
              jsonb_build_object(
                 'zona', z.kode,
                 'label', z.label,
                 'jumlah', coalesce(c.jumlah, 0)
              ) ORDER BY z.urutan
          )
      INTO v_zona
      FROM (VALUES
         ('zona_1', 'Zona 1', 1),
         ('zona_2', 'Zona 2', 2),
         ('zona_3', 'Zona 3', 3),
         ('zona_4', 'Zona 4', 4),
         ('zona_pusat_otonom', 'Pusat / Otonom', 5)
      ) AS z(kode, label, urutan)
      LEFT JOIN (
         SELECT mk.zona, count(*) AS jumlah
           FROM public.master_relawan m
           JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
          WHERE m.status_relawan = 'tetap'
            AND mk.tgl_mulai <= v_tgl
            AND mk.tgl_selesai >= v_tgl
          GROUP BY mk.zona
      ) c ON c.zona = z.kode;

   RETURN jsonb_build_object(
        'tanggal_referensi', to_char(v_tgl, 'YYYY-MM-DD'),
        'dari', to_char(v_dari, 'YYYY-MM-DD'),
        'sampai', to_char(v_sampai, 'YYYY-MM-DD'),
        'lokasi', coalesce(v_lokasi, ''),
        'titik', coalesce(v_titik, '[]'::jsonb),
        'zona', coalesce(v_zona, '[]'::jsonb)
   );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_proyeksi_tenaga_relawan(date, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_proyeksi_tenaga_relawan(date, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_proyeksi_tenaga_tanggal(
   p_tanggal date,
   p_lokasi text DEFAULT NULL
)
RETURNS TABLE (
   nip text,
   nama text,
   zona text,
   masa_mulai date,
   masa_selesai date,
   lokasi_proyek text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
   v_lokasi text := nullif(btrim(coalesce(p_lokasi, '')), '');
BEGIN
   IF NOT public.fase17_admin() THEN
      RAISE EXCEPTION 'Hanya admin yang boleh melihat daftar proyeksi tenaga relawan';
   END IF;
   IF p_tanggal IS NULL THEN
      RAISE EXCEPTION 'Tanggal wajib diisi';
   END IF;

   RETURN QUERY
   SELECT m.nip,
          m.nama,
          mk.zona,
          mk.tgl_mulai,
          mk.tgl_selesai,
          coalesce(
             (SELECT string_agg(DISTINCT rp.lokasi_tugas, ', ' ORDER BY rp.lokasi_tugas)
                FROM public.relawan_penugasan rp
               WHERE rp.nip = m.nip
                 AND rp.tgl_mulai <= p_tanggal
                 AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= p_tanggal)
                 AND (v_lokasi IS NULL OR rp.lokasi_tugas = v_lokasi)
           ), '') AS lokasi_proyek
     FROM public.master_relawan m
     JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
    WHERE m.status_relawan = 'tetap'
      AND mk.tgl_mulai <= p_tanggal
      AND mk.tgl_selesai >= p_tanggal
      AND (v_lokasi IS NULL OR EXISTS (
             SELECT 1
               FROM public.relawan_penugasan rp
              WHERE rp.nip = m.nip
                AND rp.lokasi_tugas = v_lokasi
                AND rp.tgl_mulai <= p_tanggal
                AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= p_tanggal)
       ));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_proyeksi_tenaga_tanggal(date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_proyeksi_tenaga_tanggal(date, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;