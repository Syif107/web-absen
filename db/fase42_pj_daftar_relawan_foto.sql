-- =====================================================================
-- RELAWANSYNC V2 - FASE 42: FOTO PROFIL DI DAFTAR RELAWAN PJ
-- =====================================================================
-- Menambah foto_url/foto_path ke pj_daftar_relawan agar halaman PJ bisa
-- menampilkan foto profil relawan.
--
-- Berdasarkan definisi live fase39 (mempertahankan lokasi_pagi/lokasi_malam).
-- Jalankan setelah fase39.
-- =====================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.pj_daftar_relawan(text,text,date)') IS NULL THEN
        RAISE EXCEPTION 'Jalankan fase39 dulu: pj_daftar_relawan(text,text,date) belum ada';
    END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.pj_daftar_relawan(text, text, date);

CREATE OR REPLACE FUNCTION public.pj_daftar_relawan(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT NULL
)
RETURNS TABLE (
    nip text,
    nama text,
    zona text,
    penugasan_id bigint,
    tgl_mulai date,
    pj_proyek text,
    masa_kerja_selesai date,
    status_masa_kerja text,
    masa_kerja_menyusul boolean,
    status_pagi text,
    jam_masuk_pagi time,
    status_malam text,
    jam_masuk_malam time,
    lokasi_pagi text,
    lokasi_malam text,
    foto_url text,
    foto_path text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_tgl date := coalesce(p_tanggal, public.tanggal_jakarta());
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    RETURN QUERY
    SELECT rp.nip,
           m.nama,
           coalesce(m.zona_asal, ''),
           rp.id,
           rp.tgl_mulai,
           rp.pj_proyek,
           mk.tgl_selesai,
           CASE
               WHEN mk.nip IS NULL         THEN 'belum'
               WHEN v_tgl < mk.tgl_mulai   THEN 'akan_datang'
               WHEN v_tgl > mk.tgl_selesai THEN 'berakhir'
               ELSE 'aktif'
           END,
           (mk.nip IS NULL OR v_tgl NOT BETWEEN mk.tgl_mulai AND mk.tgl_selesai),
           ap.status,
           ap.jam_masuk,
           am.status,
           am.jam_masuk,
           ap.lokasi_tugas,
           am.lokasi_tugas,
           m.foto_url,
           m.foto_path
      FROM public.relawan_penugasan rp
      JOIN public.master_relawan m ON m.nip = rp.nip
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = rp.nip
      LEFT JOIN public.absen_relawan_tetap ap
             ON ap.nip = rp.nip AND ap.tanggal = v_tgl AND ap.sesi = 'Pagi'
      LEFT JOIN public.absen_relawan_tetap am
             ON am.nip = rp.nip AND am.tanggal = v_tgl AND am.sesi = 'Malam'
     WHERE rp.lokasi_tugas = v_proyek.nama
       AND rp.tgl_mulai <= v_tgl
       AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= v_tgl)
     ORDER BY m.nama;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_daftar_relawan(text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_daftar_relawan(text, text, date) TO anon, authenticated;

COMMIT;
