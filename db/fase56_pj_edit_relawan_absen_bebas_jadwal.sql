-- =====================================================================
-- FASE 56: PJ LENGKAPI DATA RELAWAN + ASAL DPD + ABSEN TANPA BATAS JADWAL
-- =====================================================================
-- Isi:
--   1. pj_cari_master  : tambah asal_organisasi ke hasil.
--   2. pj_daftar_relawan: tambah asal_organisasi ke hasil.
--   3. pj_detail_relawan: detail field editable untuk anggota lokasi.
--   4. pj_edit_relawan : update profil terbatas, hanya anggota lokasi.
--   5. pj_absen        : tidak menolak di luar jam sesi; jam aktual dicatat.
--
-- Tidak mengubah status_relawan, status_pendaftaran, penugasan, atau absen.
-- =====================================================================

BEGIN;

-- -----------------------------------------------------
-- A. pj_cari_master: tambah asal_organisasi
-- -----------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_cari_master(text, text, text, integer);

CREATE OR REPLACE FUNCTION public.pj_cari_master(
    p_lokasi text,
    p_kode text,
    p_q text DEFAULT NULL,
    p_limit integer DEFAULT 25
)
RETURNS TABLE (
    nip text,
    nama text,
    asal_organisasi text,
    zona text,
    status_relawan text,
    lokasi_sekarang text,
    masa_kerja_mulai date,
    masa_kerja_selesai date,
    status_masa_kerja text,
    bisa_direkrut boolean,
    foto_url text,
    alamat text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_q text := nullif(trim(coalesce(p_q, '')), '');
    v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 500);
    v_tgl date := public.tanggal_jakarta();
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    RETURN QUERY
    SELECT m.nip,
           m.nama,
           coalesce(m.asal_organisasi, ''),
           coalesce(m.zona_asal, ''),
           m.status_relawan,
           rb.lokasi_tugas,
           mk.tgl_mulai,
           mk.tgl_selesai,
           CASE
               WHEN mk.nip IS NULL         THEN 'belum'
               WHEN v_tgl < mk.tgl_mulai   THEN 'akan_datang'
               WHEN v_tgl > mk.tgl_selesai THEN 'berakhir'
               ELSE 'aktif'
           END,
           (m.status_relawan = 'tetap' AND rb.nip IS NULL),
           coalesce(m.foto_url, ''),
           coalesce(m.alamat, '')
      FROM public.master_relawan m
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
      LEFT JOIN LATERAL (
          SELECT rp.nip, rp.lokasi_tugas
            FROM public.relawan_penugasan rp
           WHERE rp.nip = m.nip AND rp.tgl_selesai IS NULL
           ORDER BY rp.tgl_mulai DESC
           LIMIT 1
      ) rb ON true
     WHERE m.status_relawan = 'tetap'
       AND (v_q IS NULL OR m.nip ILIKE '%' || v_q || '%' OR m.nama ILIKE '%' || v_q || '%')
     ORDER BY (m.status_relawan = 'tetap' AND rb.nip IS NULL) DESC,
              (CASE
                   WHEN mk.nip IS NOT NULL AND v_tgl BETWEEN mk.tgl_mulai AND mk.tgl_selesai THEN 0
                   WHEN mk.nip IS NULL THEN 1
                   ELSE 2
               END),
              m.nama
     LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_cari_master(text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_cari_master(text, text, text, integer) TO anon, authenticated;

-- -----------------------------------------------------
-- B. pj_daftar_relawan: tambah asal_organisasi
-- -----------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_daftar_relawan(text, text, date);

CREATE OR REPLACE FUNCTION public.pj_daftar_relawan(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT NULL
)
RETURNS TABLE (
    nip text,
    nama text,
    asal_organisasi text,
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
           coalesce(m.asal_organisasi, ''),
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

-- -----------------------------------------------------
-- C. pj_detail_relawan: data awal modal edit PJ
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
    v_nip text := trim(coalesce(p_nip, ''));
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
        'keterampilan', coalesce(v_rel.keterampilan, '')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_detail_relawan(text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_detail_relawan(text,text,text) TO anon, authenticated;

-- -----------------------------------------------------
-- D. pj_edit_relawan: PJ melengkapi profil anggota lokasinya
-- -----------------------------------------------------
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
    p_keterampilan text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_rel public.master_relawan;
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
    IF v_zona IS NOT NULL AND v_zona NOT IN ('zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom') THEN
        RAISE EXCEPTION 'Zona asal tidak dikenal';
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

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_rel.nip,
        'nama', v_nama
    );
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'No KTA/KTM sudah dipakai relawan lain';
END;
$$;

REVOKE ALL ON FUNCTION public.pj_edit_relawan(text,text,text,text,text,text,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_edit_relawan(text,text,text,text,text,text,text,text,text,text,text,text) TO anon, authenticated;

-- -----------------------------------------------------
-- E. pj_absen: tidak ada penolakan jendela jam; catat jam aktual
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_absen(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_sesi text DEFAULT 'Pagi'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_sesi text := initcap(lower(coalesce(nullif(trim(p_sesi), ''), 'Pagi')));
    v_penugasan_id bigint;
    v_tgl date := public.tanggal_jakarta();
    v_jam time := public.jam_jakarta();
    v_lokasi_absen text;
    v_status text;
    v_jam_masuk time;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi absen harus Pagi atau Malam';
    END IF;

    SELECT rp.id INTO v_penugasan_id
      FROM public.relawan_penugasan rp
     WHERE rp.nip = p_nip
       AND rp.lokasi_tugas = v_proyek.nama
       AND rp.tgl_selesai IS NULL
       AND rp.tgl_mulai <= v_tgl
     ORDER BY rp.tgl_mulai DESC
     LIMIT 1;

    IF v_penugasan_id IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak terdaftar di lokasi %', p_nip, v_proyek.nama;
    END IF;

    SELECT a.lokasi_tugas INTO v_lokasi_absen
      FROM public.absen_relawan_tetap a
     WHERE a.nip = p_nip AND a.tanggal = v_tgl AND a.sesi = v_sesi;

    IF v_lokasi_absen IS NOT NULL AND v_lokasi_absen <> v_proyek.nama THEN
        RAISE EXCEPTION 'Relawan sudah diabsen di lokasi lain hari ini';
    END IF;

    INSERT INTO public.absen_relawan_tetap
        (nip, tanggal, sesi, status, jam_masuk, lokasi_tugas, penugasan_id)
    VALUES
        (p_nip, v_tgl, v_sesi, 'hadir', v_jam, v_proyek.nama, v_penugasan_id)
    ON CONFLICT (nip, tanggal, sesi) DO UPDATE
       SET status = 'hadir',
           jam_masuk = coalesce(public.absen_relawan_tetap.jam_masuk, EXCLUDED.jam_masuk),
           lokasi_tugas = EXCLUDED.lokasi_tugas,
           penugasan_id = EXCLUDED.penugasan_id,
           diperbarui_pada = now()
    RETURNING status, jam_masuk INTO v_status, v_jam_masuk;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', p_nip,
        'sesi', v_sesi,
        'status', v_status,
        'jam_masuk', to_char(v_jam_masuk, 'HH24:MI'),
        'lokasi', v_proyek.nama,
        'tanggal', v_tgl
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_absen(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_absen(text, text, text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
