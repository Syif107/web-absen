-- =====================================================================
-- RELAWANSYNC V2 - FASE 33: JADWAL SESI PER LOKASI + MASUK PAKAI KODE
-- =====================================================================
-- Lanjutan fase31/32.
--   A. Setiap lokasi punya jadwal sendiri: Pagi 08.00-16.00, Malam 20.00-23.00
--      (default). PJ boleh mengubah jadwal lokasinya sendiri karena yang tahu
--      situasi lapangan adalah PJ setempat; admin juga bisa mengubah.
--   B. Absen ditolak di luar jam sesi lokasi.
--   C. Satu pintu masuk: PJ mengetik kode akses saja, sistem menemukan
--      lokasinya (kode tiap lokasi berbeda).
--   D. Halaman PJ: riwayat absen harian s.d. bulanan + ringkasan grafik.
--   E. Semua perhitungan tanggal/jam memakai zona Asia/Jakarta, bukan zona
--      server, supaya absen pagi tidak tercatat di hari sebelumnya.
--
-- Jalankan setelah fase32.
-- =====================================================================

BEGIN;

-- -----------------------------------------------------
-- A. JADWAL SESI PER LOKASI
-- -----------------------------------------------------
ALTER TABLE public.proyek ADD COLUMN IF NOT EXISTS jam_mulai_pagi  time NOT NULL DEFAULT '08:00';
ALTER TABLE public.proyek ADD COLUMN IF NOT EXISTS jam_selesai_pagi time NOT NULL DEFAULT '16:00';
ALTER TABLE public.proyek ADD COLUMN IF NOT EXISTS jam_mulai_malam time NOT NULL DEFAULT '19:00';
ALTER TABLE public.proyek ADD COLUMN IF NOT EXISTS jam_selesai_malam time NOT NULL DEFAULT '00:00';

-- Sesi malam boleh berakhir tepat tengah malam (00:00), jadi jam selesai tidak
-- harus lebih besar dari jam mulai; yang dilarang hanya durasi nol/ambigu.
ALTER TABLE public.proyek DROP CONSTRAINT IF EXISTS proyek_jadwal_pagi_check;
ALTER TABLE public.proyek ADD CONSTRAINT proyek_jadwal_pagi_check
    CHECK (jam_selesai_pagi <> jam_mulai_pagi);

ALTER TABLE public.proyek DROP CONSTRAINT IF EXISTS proyek_jadwal_malam_check;
ALTER TABLE public.proyek ADD CONSTRAINT proyek_jadwal_malam_check
    CHECK (jam_selesai_malam <> jam_mulai_malam);

-- -----------------------------------------------------
-- B. WAKTU JAKARTA (server bisa UTC)
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.tanggal_jakarta()
RETURNS date
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$ SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date $$;

CREATE OR REPLACE FUNCTION public.jam_jakarta()
RETURNS time
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$ SELECT (now() AT TIME ZONE 'Asia/Jakarta')::time $$;

GRANT EXECUTE ON FUNCTION public.tanggal_jakarta() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.jam_jakarta() TO anon, authenticated;

-- -----------------------------------------------------
-- C. MASUK PAKAI KODE SAJA
-- -----------------------------------------------------
-- Kode tiap lokasi berbeda, jadi PJ cukup mengetik kode dan sistem menentukan
-- halaman lokasi yang benar. Bila satu kode dipakai dua lokasi, akses ditolak
-- dan admin diminta mengganti (tidak menebak lokasi).
CREATE OR REPLACE FUNCTION public.pj_masuk(p_kode text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_kode text := nullif(trim(p_kode), '');
    v_rec record;
    v_jumlah integer := 0;
    v_hasil jsonb;
BEGIN
    IF v_kode IS NULL THEN
        RAISE EXCEPTION 'Kode akses wajib diisi' USING ERRCODE = '28000';
    END IF;

    FOR v_rec IN
        SELECT p.id, p.nama, p.slug, p.pj_nama, p.aktif,
               p.jam_mulai_pagi, p.jam_selesai_pagi,
               p.jam_mulai_malam, p.jam_selesai_malam,
               ka.kode_akses_hash
          FROM public.proyek p
          JOIN public.proyek_kode_akses ka ON ka.proyek_id = p.id
         WHERE p.aktif
    LOOP
        IF crypt(v_kode, v_rec.kode_akses_hash) = v_rec.kode_akses_hash THEN
            v_jumlah := v_jumlah + 1;
            v_hasil := jsonb_build_object(
                'ok', true,
                'lokasi', v_rec.nama,
                'slug', v_rec.slug,
                'pj_nama', v_rec.pj_nama,
                'jadwal', jsonb_build_object(
                    'pagi_mulai', to_char(v_rec.jam_mulai_pagi, 'HH24:MI'),
                    'pagi_selesai', to_char(v_rec.jam_selesai_pagi, 'HH24:MI'),
                    'malam_mulai', to_char(v_rec.jam_mulai_malam, 'HH24:MI'),
                    'malam_selesai', to_char(v_rec.jam_selesai_malam, 'HH24:MI')
                )
            );
        END IF;
    END LOOP;

    IF v_jumlah = 0 THEN
        RAISE EXCEPTION 'Kode akses tidak dikenali' USING ERRCODE = '28000';
    END IF;
    IF v_jumlah > 1 THEN
        RAISE EXCEPTION 'Kode akses dipakai lebih dari satu lokasi; minta admin mengganti' USING ERRCODE = '28000';
    END IF;

    RETURN v_hasil;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_masuk(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_masuk(text) TO anon, authenticated;

-- -----------------------------------------------------
-- D. IDENTITAS + JADWAL
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_identitas(p_lokasi text, p_kode text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    RETURN jsonb_build_object(
        'ok', true,
        'lokasi', v_proyek.nama,
        'slug', v_proyek.slug,
        'pj_nama', v_proyek.pj_nama,
        'jadwal', jsonb_build_object(
            'pagi_mulai', to_char(v_proyek.jam_mulai_pagi, 'HH24:MI'),
            'pagi_selesai', to_char(v_proyek.jam_selesai_pagi, 'HH24:MI'),
            'malam_mulai', to_char(v_proyek.jam_mulai_malam, 'HH24:MI'),
            'malam_selesai', to_char(v_proyek.jam_selesai_malam, 'HH24:MI')
        ),
        'server_tanggal', public.tanggal_jakarta(),
        'server_jam', to_char(public.jam_jakarta(), 'HH24:MI')
    );
END;
$$;

-- -----------------------------------------------------
-- E. PJ MENGATUR JADWAL LOKASINYA SENDIRI
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_jadwal_simpan(
    p_lokasi text,
    p_kode text,
    p_pagi_mulai time,
    p_pagi_selesai time,
    p_malam_mulai time,
    p_malam_selesai time
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_durasi_pagi interval;
    v_durasi_malam interval;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF p_pagi_mulai IS NULL OR p_pagi_selesai IS NULL OR p_malam_mulai IS NULL OR p_malam_selesai IS NULL THEN
        RAISE EXCEPTION 'Keempat jam sesi wajib diisi';
    END IF;
    IF p_pagi_selesai = p_pagi_mulai OR p_malam_selesai = p_malam_mulai THEN
        RAISE EXCEPTION 'Jam mulai dan selesai sesi tidak boleh sama';
    END IF;

    -- Sesi yang melewati tengah malam dihitung dengan menambah 24 jam.
    v_durasi_pagi := p_pagi_selesai - p_pagi_mulai;
    IF v_durasi_pagi <= interval '0' THEN
        v_durasi_pagi := v_durasi_pagi + interval '24 hours';
    END IF;
    v_durasi_malam := p_malam_selesai - p_malam_mulai;
    IF v_durasi_malam <= interval '0' THEN
        v_durasi_malam := v_durasi_malam + interval '24 hours';
    END IF;

    IF v_durasi_pagi < interval '30 minutes' THEN
        RAISE EXCEPTION 'Durasi sesi pagi minimal 30 menit';
    END IF;
    IF v_durasi_malam < interval '30 minutes' THEN
        RAISE EXCEPTION 'Durasi sesi malam minimal 30 menit';
    END IF;
    IF p_malam_mulai < p_pagi_selesai THEN
        RAISE EXCEPTION 'Sesi malam harus dimulai setelah sesi pagi berakhir';
    END IF;

    UPDATE public.proyek
       SET jam_mulai_pagi = p_pagi_mulai,
           jam_selesai_pagi = p_pagi_selesai,
           jam_mulai_malam = p_malam_mulai,
           jam_selesai_malam = p_malam_selesai
     WHERE id = v_proyek.id;

    RETURN jsonb_build_object(
        'ok', true,
        'jadwal', jsonb_build_object(
            'pagi_mulai', to_char(p_pagi_mulai, 'HH24:MI'),
            'pagi_selesai', to_char(p_pagi_selesai, 'HH24:MI'),
            'malam_mulai', to_char(p_malam_mulai, 'HH24:MI'),
            'malam_selesai', to_char(p_malam_selesai, 'HH24:MI')
        )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_simpan_jadwal(
    p_id uuid,
    p_pagi_mulai time,
    p_pagi_selesai time,
    p_malam_mulai time,
    p_malam_selesai time
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_nama text;
    v_slug text;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh menyetel jadwal lokasi';
    END IF;

    IF p_pagi_mulai IS NULL OR p_pagi_selesai IS NULL OR p_malam_mulai IS NULL OR p_malam_selesai IS NULL THEN
        RAISE EXCEPTION 'Keempat jam sesi wajib diisi';
    END IF;
    IF p_pagi_selesai = p_pagi_mulai OR p_malam_selesai = p_malam_mulai THEN
        RAISE EXCEPTION 'Jam mulai dan selesai sesi tidak boleh sama';
    END IF;
    IF p_malam_mulai < p_pagi_selesai THEN
        RAISE EXCEPTION 'Sesi malam harus dimulai setelah sesi pagi berakhir';
    END IF;

    UPDATE public.proyek
       SET jam_mulai_pagi = p_pagi_mulai,
           jam_selesai_pagi = p_pagi_selesai,
           jam_mulai_malam = p_malam_mulai,
           jam_selesai_malam = p_malam_selesai
     WHERE id = p_id
     RETURNING nama, slug INTO v_nama, v_slug;

    IF v_nama IS NULL THEN
        RAISE EXCEPTION 'Lokasi proyek tidak ditemukan';
    END IF;

    RETURN jsonb_build_object('ok', true, 'lokasi', v_nama, 'slug', v_slug);
END;
$$;

-- -----------------------------------------------------
-- F. ABSEN: HANYA DI DALAM JAM SESI LOKASI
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
    v_mulai time;
    v_selesai time;
    v_lokasi_absen text;
    v_status text;
    v_jam_masuk time;
    v_didalam boolean;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi absen harus Pagi atau Malam';
    END IF;

    IF v_sesi = 'Pagi' THEN
        v_mulai := v_proyek.jam_mulai_pagi;
        v_selesai := v_proyek.jam_selesai_pagi;
    ELSE
        v_mulai := v_proyek.jam_mulai_malam;
        v_selesai := v_proyek.jam_selesai_malam;
    END IF;

    -- Sesi malam boleh melewati tengah malam (mis. 19:00 - 00:00).
    IF v_mulai < v_selesai THEN
        v_didalam := v_jam >= v_mulai AND v_jam <= v_selesai;
    ELSE
        v_didalam := v_jam >= v_mulai OR v_jam <= v_selesai;
    END IF;

    IF NOT v_didalam THEN
        RAISE EXCEPTION 'Sesi % hanya bisa diisi antara % dan % (sekarang %)',
            v_sesi, to_char(v_mulai, 'HH24:MI'), to_char(v_selesai, 'HH24:MI'), to_char(v_jam, 'HH24:MI');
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

CREATE OR REPLACE FUNCTION public.pj_hapus_absen(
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
    v_jumlah integer;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi absen harus Pagi atau Malam';
    END IF;

    DELETE FROM public.absen_relawan_tetap a
     WHERE a.nip = p_nip
       AND a.tanggal = public.tanggal_jakarta()
       AND a.sesi = v_sesi
       AND a.lokasi_tugas = v_proyek.nama;
    GET DIAGNOSTICS v_jumlah = ROW_COUNT;

    RETURN jsonb_build_object('ok', true, 'dihapus', v_jumlah);
END;
$$;

-- -----------------------------------------------------
-- G. DAFTAR RELAWAN (tanggal Jakarta)
-- -----------------------------------------------------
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
    status_pagi text,
    jam_masuk_pagi time,
    status_malam text,
    jam_masuk_malam time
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
           ap.status,
           ap.jam_masuk,
           am.status,
           am.jam_masuk
      FROM public.relawan_penugasan rp
      JOIN public.master_relawan m ON m.nip = rp.nip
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

-- -----------------------------------------------------
-- H. RIWAYAT ABSEN HARIAN s.d. BULANAN
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_riwayat(
    p_lokasi text,
    p_kode text,
    p_dari date DEFAULT NULL,
    p_sampai date DEFAULT NULL
)
RETURNS TABLE (
    tanggal date,
    nip text,
    nama text,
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
    v_proyek public.proyek;
    v_awal date := coalesce(p_dari, date_trunc('month', public.tanggal_jakarta())::date);
    v_akhir date := coalesce(p_sampai, public.tanggal_jakarta());
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_akhir < v_awal THEN
        RAISE EXCEPTION 'Tanggal akhir tidak boleh sebelum tanggal awal';
    END IF;
    IF v_akhir - v_awal > 92 THEN
        RAISE EXCEPTION 'Rentang riwayat maksimal 93 hari; pilih bulan tertentu';
    END IF;

    RETURN QUERY
    SELECT a.tanggal, a.nip, coalesce(m.nama, a.nip), a.sesi, a.status, a.jam_masuk, a.jam_keluar
      FROM public.absen_relawan_tetap a
      LEFT JOIN public.master_relawan m ON m.nip = a.nip
     WHERE a.lokasi_tugas = v_proyek.nama
       AND a.tanggal BETWEEN v_awal AND v_akhir
     ORDER BY a.tanggal DESC, m.nama, a.sesi;
END;
$$;

-- -----------------------------------------------------
-- I. RINGKASAN UNTUK GRAFIK HALAMAN PJ
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_ringkasan(
    p_lokasi text,
    p_kode text,
    p_dari date DEFAULT NULL,
    p_sampai date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_awal date := coalesce(p_dari, date_trunc('month', public.tanggal_jakarta())::date);
    v_akhir date := coalesce(p_sampai, public.tanggal_jakarta());
    v_aktif integer;
    v_harian jsonb;
    v_total_pagi integer;
    v_total_malam integer;
    v_per_relawan jsonb;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_akhir < v_awal THEN
        RAISE EXCEPTION 'Tanggal akhir tidak boleh sebelum tanggal awal';
    END IF;
    IF v_akhir - v_awal > 92 THEN
        RAISE EXCEPTION 'Rentang ringkasan maksimal 93 hari';
    END IF;

    SELECT count(*) INTO v_aktif
      FROM public.relawan_penugasan rp
     WHERE rp.lokasi_tugas = v_proyek.nama AND rp.tgl_selesai IS NULL;

    SELECT coalesce(jsonb_agg(x ORDER BY x->>'tanggal'), '[]'::jsonb),
           coalesce(sum((x->>'pagi')::int), 0),
           coalesce(sum((x->>'malam')::int), 0)
      INTO v_harian, v_total_pagi, v_total_malam
      FROM (
        SELECT jsonb_build_object(
                   'tanggal', to_char(d.tgl, 'YYYY-MM-DD'),
                   'pagi', count(*) FILTER (WHERE a.sesi = 'Pagi' AND a.status = 'hadir'),
                   'malam', count(*) FILTER (WHERE a.sesi = 'Malam' AND a.status = 'hadir')
               ) AS x
          FROM generate_series(v_awal, v_akhir, interval '1 day') AS d(tgl)
          LEFT JOIN public.absen_relawan_tetap a
                 ON a.tanggal = d.tgl::date
                AND a.lokasi_tugas = v_proyek.nama
         GROUP BY d.tgl
      ) s;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'nip', t.nip,
               'nama', t.nama,
               'pagi', t.pagi,
               'malam', t.malam
           ) ORDER BY t.nama), '[]'::jsonb)
      INTO v_per_relawan
      FROM (
        SELECT rp.nip, coalesce(m.nama, rp.nip) AS nama,
               count(a.id) FILTER (WHERE a.sesi = 'Pagi' AND a.status = 'hadir') AS pagi,
               count(a.id) FILTER (WHERE a.sesi = 'Malam' AND a.status = 'hadir') AS malam
          FROM public.relawan_penugasan rp
          JOIN public.master_relawan m ON m.nip = rp.nip
          LEFT JOIN public.absen_relawan_tetap a
                 ON a.nip = rp.nip
                AND a.lokasi_tugas = v_proyek.nama
                AND a.tanggal BETWEEN v_awal AND v_akhir
         WHERE rp.lokasi_tugas = v_proyek.nama
           AND rp.tgl_mulai <= v_akhir
           AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= v_awal)
         GROUP BY rp.nip, m.nama
      ) t;

    RETURN jsonb_build_object(
        'ok', true,
        'lokasi', v_proyek.nama,
        'dari', v_awal,
        'sampai', v_akhir,
        'relawan_aktif', v_aktif,
        'total_hadir_pagi', v_total_pagi,
        'total_hadir_malam', v_total_malam,
        'harian', v_harian,
        'per_relawan', v_per_relawan
    );
END;
$$;

-- -----------------------------------------------------
-- J. GRANT
-- -----------------------------------------------------
-- Daftar lokasi untuk halaman admin "Akun PJ": ikut menampilkan jadwal.
DROP FUNCTION IF EXISTS public.admin_daftar_lokasi();
CREATE OR REPLACE FUNCTION public.admin_daftar_lokasi()
RETURNS TABLE (
    id uuid,
    nama text,
    slug text,
    pj_nama text,
    aktif boolean,
    ada_kode boolean,
    kode_diperbarui timestamptz,
    jumlah_relawan bigint,
    jam_mulai_pagi time,
    jam_selesai_pagi time,
    jam_mulai_malam time,
    jam_selesai_malam time
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh melihat daftar lokasi';
    END IF;

    RETURN QUERY
    SELECT p.id, p.nama, p.slug, p.pj_nama, p.aktif,
           (ka.kode_akses_hash IS NOT NULL),
           ka.diperbarui_pada,
           (SELECT count(*) FROM public.relawan_penugasan rp
             WHERE rp.lokasi_tugas = p.nama AND rp.tgl_selesai IS NULL),
           p.jam_mulai_pagi, p.jam_selesai_pagi,
           p.jam_mulai_malam, p.jam_selesai_malam
      FROM public.proyek p
      LEFT JOIN public.proyek_kode_akses ka ON ka.proyek_id = p.id
     ORDER BY p.nama;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_daftar_lokasi() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_daftar_lokasi() TO authenticated;

REVOKE ALL ON FUNCTION public.pj_jadwal_simpan(text, text, time, time, time, time) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_riwayat(text, text, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_ringkasan(text, text, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_simpan_jadwal(uuid, time, time, time, time) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.pj_jadwal_simpan(text, text, time, time, time, time) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_riwayat(text, text, date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_ringkasan(text, text, date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_simpan_jadwal(uuid, time, time, time, time) TO authenticated;

-- -----------------------------------------------------
-- K. CEK HASIL
-- -----------------------------------------------------
SELECT column_name, data_type, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'proyek'
   AND column_name LIKE 'jam_%'
 ORDER BY column_name;

COMMIT;

NOTIFY pgrst, 'reload schema';
