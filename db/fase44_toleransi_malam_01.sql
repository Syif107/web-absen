-- =============================================================
-- FASE44: TOLERANSI SESI MALAM LEWAT TENGAH MALAM S.D. 01:00
-- -------------------------------------------------------------
-- Latar:
--   pj_absen (fase33) menolak absen Malam bila jam Jakarta sudah
--   melewati jam_selesai_malam lokasi. Kebanyakan lokasi memakai
--   19:00-00:00, sehingga tombol "Masuk Malam" yang diklik jam
--   00:xx selalu 400 P0001.
--
-- Perlakuan:
--   * Sesi Malam yang jadwalnya melewati tengah malam diberi
--     toleransi sampai 01:00 waktu Jakarta.
--   * Sesi Pagi TIDAK diubah, tetap mengikuti jam lokasi.
--   * Tanggal absen tetap public.tanggal_jakarta() (hari berjalan),
--     agar konsisten dengan pj_identitas.server_tanggal,
--     pj_daftar_relawan, pj_hapus_absen, dan pj_riwayat.
--   * pj_identitas menampilkan jam tutup efektif (01:00) supaya
--     label "Malam ... (dibuka)" di pj.html sesuai dengan RPC.
--
-- Catatan: CREATE OR REPLACE saja. Tidak ada DROP/rewrite tabel.
--   File ini BELUM dijalankan ke Pustaka5; menunggu perintah
--   post/deploy.
-- =============================================================

-- -------------------------------------------------------------
-- 1. pj_absen: toleransi Malam s.d. 01:00
-- -------------------------------------------------------------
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
        v_selesai := greatest(v_proyek.jam_selesai_malam, time '01:00');
    END IF;

    -- Sesi malam boleh melewati tengah malam (mis. 19:00 - 01:00).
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

REVOKE ALL ON FUNCTION public.pj_absen(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_absen(text, text, text, text) TO anon, authenticated;

-- -------------------------------------------------------------
-- 2. pj_identitas: jam tutup Malam efektif ikut toleransi
--    (kolom asli tetap dikirim sebagai malam_selesai_tertulis)
-- -------------------------------------------------------------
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
            'malam_selesai', to_char(greatest(v_proyek.jam_selesai_malam, time '01:00'), 'HH24:MI'),
            'malam_selesai_tertulis', to_char(v_proyek.jam_selesai_malam, 'HH24:MI')
        ),
        'server_tanggal', public.tanggal_jakarta(),
        'server_jam', to_char(public.jam_jakarta(), 'HH24:MI')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_identitas(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_identitas(text, text) TO anon, authenticated;

-- -------------------------------------------------------------
-- 3. pj_hapus_absen sengaja TIDAK diubah:
--    sudah memakai public.tanggal_jakarta(), sehingga absen Malam
--    yang tercatat setelah tengah malam tetap bisa dibatalkan.
-- -------------------------------------------------------------
