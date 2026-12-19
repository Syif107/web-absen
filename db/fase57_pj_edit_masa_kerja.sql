-- =====================================================================
-- FASE 57: PJ MENGISI MASA KERJA + TAMPILKAN SISA HARI
-- =====================================================================
-- Isi:
--   1. pj_detail_relawan: tambah masa_kerja_mulai, masa_kerja_selesai,
--      status_masa_kerja, sisa_hari.
--   2. pj_edit_relawan: tambah p_tgl_mulai/p_tgl_selesai opsional dan
--      upsert relawan_masa_kerja dalam transaksi yang sama dengan profil.
-- Tidak mengubah status_relawan, status_pendaftaran, atau penugasan.
-- =====================================================================
BEGIN;

-- -----------------------------------------------------
-- A. pj_detail_relawan: data awal modal edit PJ
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_detail_relawan(
    p_lokasi text,
    p_kode text,
    p_nip text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_rel public.master_relawan;
    v_mk public.relawan_masa_kerja;
    v_nip text := trim(coalesce(p_nip, ''));
    v_tgl date := public.tanggal_jakarta();
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    IF v_nip = '' THEN
        RAISE EXCEPTION 'NIP relawan wajib diisi';
    END IF;

    SELECT m.* INTO v_rel
      FROM public.master_relawan m
     WHERE m.nip = v_nip;
    IF v_rel.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ditemukan', v_nip;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM public.relawan_penugasan rp
         WHERE rp.nip = v_rel.nip
           AND rp.lokasi_tugas = v_proyek.nama
           AND rp.tgl_mulai <= public.tanggal_jakarta()
           AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= public.tanggal_jakarta())
    ) THEN
        RAISE EXCEPTION 'Relawan % bukan anggota lokasi %', v_rel.nip, v_proyek.nama;
    END IF;

    SELECT * INTO v_mk
      FROM public.relawan_masa_kerja
     WHERE nip = v_rel.nip;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_rel.nip,
        'nama', coalesce(v_rel.nama, ''),
        'jabatan', coalesce(v_rel.jabatan, ''),
        'asal_organisasi', coalesce(v_rel.asal_organisasi, ''),
        'asal_daerah', coalesce(v_rel.asal_daerah, ''),
        'zona_asal', coalesce(v_rel.zona_asal, ''),
        'no_hp', coalesce(v_rel.no_hp, ''),
        'alamat', coalesce(v_rel.alamat, ''),
        'no_kta', coalesce(v_rel.no_kta, ''),
        'keterampilan', coalesce(v_rel.keterampilan, ''),
        'masa_kerja_mulai', CASE
            WHEN v_mk.nip IS NULL THEN NULL
            ELSE to_char(v_mk.tgl_mulai, 'YYYY-MM-DD')
        END,
        'masa_kerja_selesai', CASE
            WHEN v_mk.nip IS NULL THEN NULL
            ELSE to_char(v_mk.tgl_selesai, 'YYYY-MM-DD')
        END,
        'status_masa_kerja', CASE
            WHEN v_mk.nip IS NULL THEN 'belum'
            WHEN v_tgl < v_mk.tgl_mulai THEN 'akan_datang'
            WHEN v_tgl > v_mk.tgl_selesai THEN 'berakhir'
            ELSE 'aktif'
        END,
        'sisa_hari', CASE
            WHEN v_mk.nip IS NULL THEN NULL
            ELSE (v_mk.tgl_selesai - v_tgl)::integer
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_detail_relawan(text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_detail_relawan(text,text,text) TO anon, authenticated;

-- -----------------------------------------------------
-- B. pj_edit_relawan: profil + masa kerja opsional
-- -----------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_edit_relawan(text,text,text,text,text,text,text,text,text,text,text,text);

CREATE OR REPLACE FUNCTION public.pj_edit_relawan(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_nama text DEFAULT NULL,
    p_jabatan text DEFAULT NULL,
    p_asal_organisasi text DEFAULT NULL,
    p_asal_daerah text DEFAULT NULL,
    p_zona_asal text DEFAULT NULL,
    p_no_hp text DEFAULT NULL,
    p_alamat text DEFAULT NULL,
    p_no_kta text DEFAULT NULL,
    p_keterampilan text DEFAULT NULL,
    p_tgl_mulai date DEFAULT NULL,
    p_tgl_selesai date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_rel public.master_relawan;
    v_mk public.relawan_masa_kerja;
    v_nip text := trim(coalesce(p_nip, ''));
    v_nama text := upper(btrim(coalesce(p_nama, '')));
    v_jabatan text := upper(btrim(coalesce(p_jabatan, '')));
    v_org text := upper(btrim(coalesce(p_asal_organisasi, '')));
    v_daerah text := nullif(btrim(coalesce(p_asal_daerah, '')), '');
    v_zona text := nullif(lower(btrim(coalesce(p_zona_asal, ''))), '');
    v_alamat text := nullif(btrim(coalesce(p_alamat, '')), '');
    v_no_hp text := nullif(btrim(coalesce(p_no_hp, '')), '');
    v_no_kta text := nullif(upper(btrim(coalesce(p_no_kta, ''))), '');
    v_keterampilan text := nullif(btrim(coalesce(p_keterampilan, '')), '');
    v_tgl date := public.tanggal_jakarta();
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_nip = '' THEN
        RAISE EXCEPTION 'NIP relawan wajib diisi';
    END IF;
    IF v_nama = '' THEN
        RAISE EXCEPTION 'Nama relawan wajib diisi';
    END IF;

    IF v_jabatan IN ('PJ', 'ADMIN', 'PJ/ADMIN', 'ADMIN/PJ') THEN
        v_jabatan := 'PJ / Admin';
    END IF;
    IF v_jabatan = '' THEN
        v_jabatan := 'BELUM DIISI';
    END IF;
    IF v_org = '' THEN
        v_org := 'BELUM DIISI';
    END IF;
    IF v_zona IS NOT NULL AND v_zona NOT IN
       ('zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom') THEN
        RAISE EXCEPTION 'Zona asal tidak dikenal';
    END IF;

    -- Tanggal masa kerja harus diisi bersama, atau tidak sama sekali.
    IF (p_tgl_mulai IS NULL) <> (p_tgl_selesai IS NULL) THEN
        RAISE EXCEPTION 'Tanggal mulai dan tanggal selesai masa kerja harus diisi bersama';
    END IF;
    IF p_tgl_mulai IS NOT NULL THEN
        IF p_tgl_selesai < p_tgl_mulai THEN
            RAISE EXCEPTION 'Tanggal selesai tidak boleh sebelum tanggal mulai';
        END IF;
        IF p_tgl_selesai > p_tgl_mulai + 366 THEN
            RAISE EXCEPTION 'Masa kerja maksimal 366 hari';
        END IF;
        IF v_zona IS NULL THEN
            RAISE EXCEPTION 'Zona asal relawan wajib diisi sebelum menyimpan masa kerja';
        END IF;
    END IF;

    SELECT m.* INTO v_rel
      FROM public.master_relawan m
     WHERE m.nip = v_nip
     FOR UPDATE;
    IF v_rel.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ditemukan', v_nip;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM public.relawan_penugasan rp
         WHERE rp.nip = v_rel.nip
           AND rp.lokasi_tugas = v_proyek.nama
           AND rp.tgl_mulai <= public.tanggal_jakarta()
           AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= public.tanggal_jakarta())
    ) THEN
        RAISE EXCEPTION 'Relawan % bukan anggota lokasi %', v_rel.nip, v_proyek.nama;
    END IF;

    UPDATE public.master_relawan
       SET nama = v_nama,
           jabatan = v_jabatan,
           asal_organisasi = v_org,
           asal_daerah = v_daerah,
           kabupaten_normalisasi = v_daerah,
           zona_asal = v_zona,
           no_hp = v_no_hp,
           alamat = v_alamat,
           no_kta = v_no_kta,
           keterampilan = v_keterampilan
     WHERE nip = v_rel.nip;

    IF p_tgl_mulai IS NOT NULL THEN
        INSERT INTO public.relawan_masa_kerja AS mk
            (nip, zona, tgl_mulai, tgl_selesai)
        VALUES
            (v_rel.nip, v_zona, p_tgl_mulai, p_tgl_selesai)
        ON CONFLICT (nip) DO UPDATE
           SET zona = EXCLUDED.zona,
               tgl_mulai = EXCLUDED.tgl_mulai,
               tgl_selesai = EXCLUDED.tgl_selesai,
               ditetapkan_pada = now()
        RETURNING * INTO v_mk;
    ELSE
        SELECT * INTO v_mk
          FROM public.relawan_masa_kerja
         WHERE nip = v_rel.nip;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_rel.nip,
        'nama', v_nama,
        'masa_kerja_mulai', CASE
            WHEN v_mk.nip IS NULL THEN NULL
            ELSE to_char(v_mk.tgl_mulai, 'YYYY-MM-DD')
        END,
        'masa_kerja_selesai', CASE
            WHEN v_mk.nip IS NULL THEN NULL
            ELSE to_char(v_mk.tgl_selesai, 'YYYY-MM-DD')
        END,
        'status_masa_kerja', CASE
            WHEN v_mk.nip IS NULL THEN 'belum'
            WHEN v_tgl < v_mk.tgl_mulai THEN 'akan_datang'
            WHEN v_tgl > v_mk.tgl_selesai THEN 'berakhir'
            ELSE 'aktif'
        END,
        'sisa_hari', CASE
            WHEN v_mk.nip IS NULL THEN NULL
            ELSE (v_mk.tgl_selesai - v_tgl)::integer
        END
    );
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'No KTA/KTM sudah dipakai relawan lain';
END;
$$;

REVOKE ALL ON FUNCTION public.pj_edit_relawan(text,text,text,text,text,text,text,text,text,text,text,text,date,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_edit_relawan(text,text,text,text,text,text,text,text,text,text,text,text,date,date) TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
