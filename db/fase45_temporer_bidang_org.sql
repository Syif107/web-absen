-- =====================================================================
-- RELAWANSYNC V2 - FASE 45: TEMPORER PJ DENGAN BIDANG + ORGANISASI
-- =====================================================================
-- Menyesuaikan tab Temporer di pj.html dengan alur input.html:
-- preview berisi Nama Personel | Bidang/Jabatan | Asal Organisasi | Status.
-- Kolom bidang/organisasi ikut tersimpan di absen_pj_temporer.
-- RPC lama 6 argumen tetap dipertahankan sebagai wrapper.
-- =====================================================================

BEGIN;

ALTER TABLE public.absen_pj_temporer ADD COLUMN IF NOT EXISTS bidang text;
ALTER TABLE public.absen_pj_temporer ADD COLUMN IF NOT EXISTS organisasi text;

-- ----------------------------------------------------------------------
-- Simpan batch dengan array paralel (nama, bidang, organisasi)
-- ----------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_temporer_simpan(text, text, date, text, text[], text[], text[], text);

CREATE OR REPLACE FUNCTION public.pj_temporer_simpan(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT NULL,
    p_sesi text DEFAULT 'Pagi',
    p_nama_list text[] DEFAULT '{}',
    p_bidang_list text[] DEFAULT '{}',
    p_org_list text[] DEFAULT '{}',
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
    v_ket text := nullif(btrim(coalesce(p_keterangan, '')), '');
    v_nama text;
    v_nama_bersih text;
    v_bidang text;
    v_org text;
    v_i integer;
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

    FOR v_i IN 1 .. coalesce(array_length(p_nama_list, 1), 0) LOOP
        v_nama := p_nama_list[v_i];
        v_nama_bersih := nullif(btrim(coalesce(v_nama, '')), '');
        IF v_nama_bersih IS NULL THEN
            CONTINUE;
        END IF;

        v_bidang := CASE WHEN v_i <= coalesce(array_length(p_bidang_list, 1), 0)
            THEN nullif(btrim(coalesce(p_bidang_list[v_i], '')), '') ELSE NULL END;
        v_org := CASE WHEN v_i <= coalesce(array_length(p_org_list, 1), 0)
            THEN nullif(btrim(coalesce(p_org_list[v_i], '')), '') ELSE NULL END;

        INSERT INTO public.absen_pj_temporer
            (tanggal, sesi, lokasi_tugas, nama, bidang, organisasi, keterangan, oleh_pj)
        VALUES
            (v_tgl, v_sesi, v_proyek.nama, v_nama_bersih, v_bidang, v_org, v_ket, v_proyek.pj_nama)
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

-- Kompatibilitas: pemanggil lama 6 argumen tetap bekerja.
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
BEGIN
    RETURN public.pj_temporer_simpan(
        p_lokasi, p_kode, p_tanggal, p_sesi, p_nama_list,
        '{}'::text[], '{}'::text[], p_keterangan
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text[], text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text[], text[], text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text) TO anon, authenticated;

-- ----------------------------------------------------------------------
-- Daftar / riwayat PJ: tambah bidang & organisasi
-- ----------------------------------------------------------------------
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
    bidang text,
    organisasi text,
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
    SELECT t.id, t.tanggal, t.sesi, t.nama, t.bidang, t.organisasi,
           t.keterangan, t.oleh_pj, t.dibuat_pada
      FROM public.absen_pj_temporer t
     WHERE t.lokasi_tugas = v_proyek.nama
       AND t.tanggal = v_tgl
       AND (v_sesi IS NULL OR t.sesi = v_sesi)
     ORDER BY t.sesi ASC, t.dibuat_pada DESC, t.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_daftar(text, text, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_daftar(text, text, date, text) TO anon, authenticated;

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
    bidang text,
    organisasi text,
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
    SELECT t.id, t.tanggal, t.sesi, t.nama, t.bidang, t.organisasi,
           t.keterangan, t.oleh_pj, t.dibuat_pada
      FROM public.absen_pj_temporer t
     WHERE t.lokasi_tugas = v_proyek.nama
       AND t.tanggal BETWEEN v_dari AND v_sampai
     ORDER BY t.tanggal DESC, t.sesi ASC, t.dibuat_pada DESC, t.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_temporer_riwayat(text, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_temporer_riwayat(text, text, date, date) TO anon, authenticated;

-- ----------------------------------------------------------------------
-- Admin: pantau riwayat temporer PJ (tambah bidang & organisasi)
-- ----------------------------------------------------------------------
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
    bidang text,
    organisasi text,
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
    SELECT t.id, t.tanggal, t.sesi, t.lokasi_tugas, t.nama, t.bidang, t.organisasi,
           t.keterangan, t.oleh_pj, t.dibuat_pada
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
