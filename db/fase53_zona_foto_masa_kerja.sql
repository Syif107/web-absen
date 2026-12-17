-- =====================================================================
-- FASE 53: HALAMAN ZONA — FOTO PROFIL, SISA HARI, KOSONGKAN MASA KERJA
-- =====================================================================
-- Latar:
--   zona.html belum menampilkan foto relawan dan masa kerja yang sudah
--   diisi tidak bisa dikosongkan (status tertahan 'aktif'). Isi masa kerja
--   juga perlu menunjukkan berapa hari lagi masa kerja berakhir.
-- Isi:
--   1. zona_daftar_relawan: tambah foto_url, foto_path, sisa_hari
--      (sisa_hari = tgl_selesai - tanggal_jakarta(); NULL bila belum diisi).
--   2. zona_simpan_masa_kerja: kembalikan juga sisa_hari.
--   3. zona_hapus_masa_kerja(p_kode, p_nip): hapus baris relawan_masa_kerja
--      setelah validasi kode zona dan bahwa relawan milik zona itu.
-- =====================================================================
BEGIN;

DROP FUNCTION IF EXISTS public.zona_daftar_relawan(text, text);

CREATE FUNCTION public.zona_daftar_relawan(
    p_kode text,
    p_q    text DEFAULT NULL
)
RETURNS TABLE (
    nip                text,
    nama               text,
    zona               text,
    tgl_mulai          date,
    tgl_selesai        date,
    status_masa_kerja  text,
    lokasi_sekarang    text,
    pj_proyek          text,
    foto_url           text,
    foto_path          text,
    sisa_hari          integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona text := (public.zona_masuk(p_kode))->>'zona';
    v_tgl  date := public.tanggal_jakarta();
    v_q    text := nullif(trim(coalesce(p_q, '')), '');
BEGIN
    RETURN QUERY
    SELECT m.nip,
           m.nama,
           coalesce(m.zona_asal, ''),
           mk.tgl_mulai,
           mk.tgl_selesai,
           CASE
               WHEN mk.nip IS NULL         THEN 'belum'
               WHEN v_tgl < mk.tgl_mulai   THEN 'akan_datang'
               WHEN v_tgl > mk.tgl_selesai THEN 'berakhir'
               ELSE 'aktif'
           END,
           rp.lokasi_tugas,
           rp.pj_proyek,
           m.foto_url,
           m.foto_path,
           CASE WHEN mk.nip IS NULL THEN NULL ELSE (mk.tgl_selesai - v_tgl)::integer END
      FROM public.master_relawan m
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
      LEFT JOIN LATERAL (
          SELECT x.lokasi_tugas, x.pj_proyek
            FROM public.relawan_penugasan x
           WHERE x.nip = m.nip AND x.tgl_selesai IS NULL
           ORDER BY x.tgl_mulai DESC
           LIMIT 1
      ) rp ON true
     WHERE m.status_relawan = 'tetap'
       AND m.zona_asal = v_zona
       AND (v_q IS NULL OR m.nip ILIKE '%' || v_q || '%' OR m.nama ILIKE '%' || v_q || '%')
     ORDER BY (mk.nip IS NULL) DESC, m.nama
     LIMIT 300;
END;
$$;

REVOKE ALL ON FUNCTION public.zona_daftar_relawan(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zona_daftar_relawan(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.zona_simpan_masa_kerja(
    p_kode        text,
    p_nip         text,
    p_tgl_mulai   date,
    p_tgl_selesai date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona  text := (public.zona_masuk(p_kode))->>'zona';
    v_rel   public.master_relawan;
    v_tgl   date := public.tanggal_jakarta();
    v_hasil public.relawan_masa_kerja;
BEGIN
    IF nullif(trim(coalesce(p_nip, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Relawan wajib dipilih';
    END IF;
    IF p_tgl_mulai IS NULL OR p_tgl_selesai IS NULL THEN
        RAISE EXCEPTION 'Tanggal mulai dan tanggal selesai wajib diisi';
    END IF;
    IF p_tgl_selesai < p_tgl_mulai THEN
        RAISE EXCEPTION 'Tanggal selesai tidak boleh sebelum tanggal mulai';
    END IF;
    IF p_tgl_selesai > p_tgl_mulai + 366 THEN
        RAISE EXCEPTION 'Masa kerja maksimal 366 hari';
    END IF;

    SELECT * INTO v_rel FROM public.master_relawan WHERE nip = trim(p_nip);
    IF v_rel.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ada di master data', p_nip;
    END IF;
    IF v_rel.status_relawan <> 'tetap' THEN
        RAISE EXCEPTION 'Hanya relawan tetap yang punya masa kerja';
    END IF;
    IF coalesce(v_rel.zona_asal, '') <> v_zona THEN
        RAISE EXCEPTION 'Relawan % bukan anggota %', v_rel.nama, public.label_zona(v_zona);
    END IF;

    INSERT INTO public.relawan_masa_kerja AS mk (nip, zona, tgl_mulai, tgl_selesai)
    VALUES (trim(p_nip), v_zona, p_tgl_mulai, p_tgl_selesai)
    ON CONFLICT (nip) DO UPDATE
       SET zona = EXCLUDED.zona,
           tgl_mulai = EXCLUDED.tgl_mulai,
           tgl_selesai = EXCLUDED.tgl_selesai,
           ditetapkan_pada = now()
    RETURNING * INTO v_hasil;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_hasil.nip,
        'nama', v_rel.nama,
        'tgl_mulai', to_char(v_hasil.tgl_mulai, 'YYYY-MM-DD'),
        'tgl_selesai', to_char(v_hasil.tgl_selesai, 'YYYY-MM-DD'),
        'sisa_hari', (v_hasil.tgl_selesai - v_tgl)::integer,
        'status', CASE
            WHEN v_tgl < v_hasil.tgl_mulai   THEN 'akan_datang'
            WHEN v_tgl > v_hasil.tgl_selesai THEN 'berakhir'
            ELSE 'aktif'
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.zona_simpan_masa_kerja(text, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zona_simpan_masa_kerja(text, text, date, date) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.zona_hapus_masa_kerja(
    p_kode text,
    p_nip  text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona   text := (public.zona_masuk(p_kode))->>'zona';
    v_nip    text := nullif(trim(coalesce(p_nip, '')), '');
    v_rel    public.master_relawan;
    v_jumlah integer := 0;
BEGIN
    IF v_nip IS NULL THEN
        RAISE EXCEPTION 'Relawan wajib dipilih';
    END IF;
    SELECT * INTO v_rel FROM public.master_relawan WHERE nip = v_nip;
    IF v_rel.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ada di master data', v_nip;
    END IF;
    IF v_rel.status_relawan <> 'tetap' THEN
        RAISE EXCEPTION 'Hanya relawan tetap yang punya masa kerja';
    END IF;
    IF coalesce(v_rel.zona_asal, '') <> v_zona THEN
        RAISE EXCEPTION 'Relawan % bukan anggota %', v_rel.nama, public.label_zona(v_zona);
    END IF;

    DELETE FROM public.relawan_masa_kerja WHERE nip = v_nip;
    GET DIAGNOSTICS v_jumlah = ROW_COUNT;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_nip,
        'nama', v_rel.nama,
        'dihapus', v_jumlah,
        'status', 'belum'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.zona_hapus_masa_kerja(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zona_hapus_masa_kerja(text, text) TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
