-- =====================================================================
-- RELAWANSYNC V2 - FASE 43: ABSEN PJ TEMPORER / KERJA BAKTI
-- =====================================================================
-- Kategori absen kedua untuk PJ lokasi:
--   1) Relawan tetap  -> absen_relawan_tetap (sudah ada)
--   2) Temporer/Kerja bakti -> absen_pj_temporer (tabel sendiri, fase ini)
--
-- Nama dicatat bebas (tanpa wajib NIP master). Akses PJ tetap lewat kode.
-- Admin dapat memantau lewat RPC admin.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.absen_pj_temporer (
    id           bigserial PRIMARY KEY,
    tanggal      date        NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
    sesi         text        NOT NULL,
    lokasi_tugas text        NOT NULL,
    nama         text        NOT NULL,
    nip          text,
    keterangan   text,
    oleh_pj      text,
    dibuat_pada  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT absen_pj_temporer_sesi_check CHECK (sesi IN ('Pagi', 'Malam')),
    CONSTRAINT absen_pj_temporer_nama_check CHECK (length(btrim(nama)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_absen_pj_temporer_hari
    ON public.absen_pj_temporer (tanggal, sesi, lokasi_tugas, lower(btrim(nama)));

CREATE INDEX IF NOT EXISTS idx_absen_pj_temporer_lokasi_tanggal
    ON public.absen_pj_temporer (lokasi_tugas, tanggal DESC, sesi);

CREATE INDEX IF NOT EXISTS idx_absen_pj_temporer_tanggal
    ON public.absen_pj_temporer (tanggal DESC, lokasi_tugas, sesi);

ALTER TABLE public.absen_pj_temporer ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.absen_pj_temporer FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.absen_pj_temporer_id_seq FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS absen_pj_temporer_admin_select ON public.absen_pj_temporer;
CREATE POLICY absen_pj_temporer_admin_select
    ON public.absen_pj_temporer
    FOR SELECT
    TO authenticated
    USING (public.fase17_admin());

COMMENT ON TABLE public.absen_pj_temporer IS
    'Absen temporer/kerja bakti yang dicatat PJ lokasi. Terpisah dari log_absensi dan absen_relawan_tetap.';

-- ---------------------------------------------------------------------
-- RPC PJ: simpan batch nama temporer/kerja bakti
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_temporer_simpan(text, text, date, text, text[], text);

CREATE OR REPLACE FUNCTION public.pj_temporer_simpan(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT NULL,
    p_sesi text DEFAULT 'Pagi',
    p_nama_list text[] DEFAULT '{}',
    p_keterangan text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_tgl date := coalesce(p_tanggal, public.tanggal_jakarta());
    v_sesi text := initcap(lower(btrim(coalesce(p_sesi, ''))));
    v_nama text;
    v_nama_bersih text;
    v_ket text := nullif(btrim(coalesce(p_keterangan, '')), '');
    v_inserted integer := 0;
    v_skipped integer := 0;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi tidak valid. Gunakan Pagi atau Malam.';
    END IF;
    IF p_nama_list IS NULL OR coalesce(array_length(p_nama_list, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Daftar nama temporer wajib diisi.';
    END IF;

    FOREACH v_nama IN ARRAY p_nama_list LOOP
        v_nama_bersih := nullif(btrim(coalesce(v_nama, '')), '');
        IF v_nama_bersih IS NULL THEN
            CONTINUE;
        END IF;

        INSERT INTO public.absen_pj_temporer
            (tanggal, sesi, lokasi_tugas, nama, keterangan, oleh_pj)
        VALUES
            (v_tgl, v_sesi, v_proyek.nama, v_nama_bersih, v_ket, v_proyek.pj_nama)
        ON CONFLICT (tanggal, sesi, lokasi_tugas, lower(btrim(nama))) DO NOTHING;

        IF FOUND THEN
            v_inserted := v_inserted + 1;
        ELSE
            v_skipped := v_skipped + 1;
        END IF;
    END LOOP;

    IF v_inserted = 0 AND v_skipped = 0 THEN
        RAISE EXCEPTION 'Tidak ada nama valid untuk disimpan.';
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'inserted', v_inserted,
        'skipped', v_skipped,
        'tanggal', v_tgl,
        'sesi', v_sesi,
        'lokasi', v_proyek.nama
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC PJ: daftar temporer per tanggal/sesi
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_temporer_daftar(text, text, date, text);

CREATE OR REPLACE FUNCTION public.pj_temporer_daftar(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT NULL,
    p_sesi text DEFAULT NULL
)
RETURNS TABLE (
    id bigint,
    tanggal date,
    sesi text,
    nama text,
    keterangan text,
    oleh_pj text,
    dibuat_pada timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_tgl date := coalesce(p_tanggal, public.tanggal_jakarta());
    v_sesi text := nullif(initcap(lower(btrim(coalesce(p_sesi, '')))), '');
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    IF v_sesi IS NOT NULL AND v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi tidak valid. Gunakan Pagi atau Malam.';
    END IF;

    RETURN QUERY
    SELECT t.id, t.tanggal, t.sesi, t.nama, t.keterangan, t.oleh_pj, t.dibuat_pada
      FROM public.absen_pj_temporer t
     WHERE t.lokasi_tugas = v_proyek.nama
       AND t.tanggal = v_tgl
       AND (v_sesi IS NULL OR t.sesi = v_sesi)
     ORDER BY t.sesi ASC, t.dibuat_pada DESC, t.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_daftar(text, text, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_daftar(text, text, date, text) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC PJ: hapus satu baris temporer
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_temporer_hapus(text, text, bigint);

CREATE OR REPLACE FUNCTION public.pj_temporer_hapus(
    p_lokasi text,
    p_kode text,
    p_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_id bigint;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    IF p_id IS NULL THEN
        RAISE EXCEPTION 'ID absen temporer wajib diisi.';
    END IF;

    DELETE FROM public.absen_pj_temporer
     WHERE id = p_id
       AND lokasi_tugas = v_proyek.nama
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
        RAISE EXCEPTION 'Data temporer tidak ditemukan di lokasi ini.';
    END IF;

    RETURN jsonb_build_object('ok', true, 'deleted', 1, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_hapus(text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_hapus(text, text, bigint) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC PJ: riwayat temporer (rentang tanggal)
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_temporer_riwayat(text, text, date, date);

CREATE OR REPLACE FUNCTION public.pj_temporer_riwayat(
    p_lokasi text,
    p_kode text,
    p_dari date DEFAULT NULL,
    p_sampai date DEFAULT NULL
)
RETURNS TABLE (
    id bigint,
    tanggal date,
    sesi text,
    nama text,
    keterangan text,
    oleh_pj text,
    dibuat_pada timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_dari date := coalesce(p_dari, public.tanggal_jakarta());
    v_sampai date := coalesce(p_sampai, public.tanggal_jakarta());
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    IF v_dari > v_sampai THEN
        RAISE EXCEPTION 'Rentang tanggal tidak valid.';
    END IF;

    RETURN QUERY
    SELECT t.id, t.tanggal, t.sesi, t.nama, t.keterangan, t.oleh_pj, t.dibuat_pada
      FROM public.absen_pj_temporer t
     WHERE t.lokasi_tugas = v_proyek.nama
       AND t.tanggal BETWEEN v_dari AND v_sampai
     ORDER BY t.tanggal DESC, t.sesi ASC, t.dibuat_pada DESC, t.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_riwayat(text, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_riwayat(text, text, date, date) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC ADMIN: pantau riwayat temporer PJ
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_riwayat_pj_temporer(date, date, text, text);

CREATE OR REPLACE FUNCTION public.admin_riwayat_pj_temporer(
    p_dari date DEFAULT NULL,
    p_sampai date DEFAULT NULL,
    p_lokasi text DEFAULT NULL,
    p_sesi text DEFAULT NULL
)
RETURNS TABLE (
    id bigint,
    tanggal date,
    sesi text,
    lokasi_tugas text,
    nama text,
    keterangan text,
    oleh_pj text,
    dibuat_pada timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_dari date := coalesce(p_dari, (public.tanggal_jakarta() - interval '30 days')::date);
    v_sampai date := coalesce(p_sampai, public.tanggal_jakarta());
    v_lokasi text := nullif(btrim(coalesce(p_lokasi, '')), '');
    v_sesi text := nullif(initcap(lower(btrim(coalesce(p_sesi, '')))), '');
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Akses ditolak. Hanya admin.';
    END IF;

    IF v_dari > v_sampai THEN
        RAISE EXCEPTION 'Rentang tanggal tidak valid.';
    END IF;
    IF v_sesi IS NOT NULL AND v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi tidak valid.';
    END IF;

    RETURN QUERY
    SELECT t.id, t.tanggal, t.sesi, t.lokasi_tugas, t.nama, t.keterangan, t.oleh_pj, t.dibuat_pada
      FROM public.absen_pj_temporer t
     WHERE t.tanggal BETWEEN v_dari AND v_sampai
       AND (v_lokasi IS NULL OR t.lokasi_tugas = v_lokasi)
       AND (v_sesi IS NULL OR t.sesi = v_sesi)
     ORDER BY t.tanggal DESC, t.sesi ASC, t.lokasi_tugas ASC, t.dibuat_pada DESC, t.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_riwayat_pj_temporer(date, date, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_riwayat_pj_temporer(date, date, text, text) TO authenticated;

COMMIT;
