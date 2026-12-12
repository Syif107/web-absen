-- fase37: rekap riwayat absen relawan tetap untuk admin.
-- Jalur ini HANYA membaca absen_relawan_tetap (bukan log_absensi temporer),
-- sehingga riwayat tetap dan riwayat kerja bakti tidak pernah tercampur.
--
-- Keputusan owner: rekap per periode dengan filter lokasi, maksimal 93 hari
-- agar satu permintaan tidak menarik seluruh tabel.
BEGIN;

CREATE OR REPLACE FUNCTION public.admin_riwayat_tetap(
    p_dari date,
    p_sampai date,
    p_lokasi text DEFAULT NULL
)
RETURNS TABLE (
    tanggal date,
    nip text,
    nama text,
    zona text,
    lokasi_tugas text,
    sesi text,
    status text,
    jam_masuk time,
    jam_keluar time
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_lokasi text := nullif(trim(coalesce(p_lokasi, '')), '');
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh melihat riwayat absen tetap' USING ERRCODE = '42501';
    END IF;
    IF p_dari IS NULL OR p_sampai IS NULL THEN
        RAISE EXCEPTION 'Rentang tanggal wajib diisi';
    END IF;
    IF p_sampai < p_dari THEN
        RAISE EXCEPTION 'Tanggal akhir sebelum tanggal awal';
    END IF;
    IF p_sampai > p_dari + 93 THEN
        RAISE EXCEPTION 'Rentang riwayat maksimal 93 hari';
    END IF;

    RETURN QUERY
    SELECT a.tanggal,
           a.nip,
           coalesce(m.nama, ''),
           coalesce(m.zona_asal, ''),
           a.lokasi_tugas,
           a.sesi,
           a.status,
           a.jam_masuk,
           a.jam_keluar
      FROM public.absen_relawan_tetap a
      JOIN public.master_relawan m ON m.nip = a.nip
     WHERE a.tanggal BETWEEN p_dari AND p_sampai
       AND (v_lokasi IS NULL OR a.lokasi_tugas = v_lokasi)
     ORDER BY a.tanggal DESC, m.nama, a.sesi;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_riwayat_tetap(date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_riwayat_tetap(date, date, text) TO authenticated;

COMMIT;
