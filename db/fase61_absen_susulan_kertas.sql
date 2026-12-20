-- =====================================================================
-- RELAWANSYNC V2 - FASE 61: ABSEN SUSULAN KERTAS (BACKLOG PAPER FORM)
-- =====================================================================
-- Rekomendasi: PJ lokasi yang memasukkan susulan karena memegang kertas
-- absensi; admin memverifikasi via foto + audit. Batas: hari ini s.d.
-- 7 hari ke belakang, wajib alasan. Alasan ditulis dengan awalan
-- '[SUSULAN KERTAS]' di catatan (tetap) atau keterangan (temporer).
-- Tidak ada perubahan skema; memakai kolom catatan/keterangan yang ada.
-- =====================================================================
BEGIN;

-- 1) pj_absen: tanggal opsional + catatan susulan.
DROP FUNCTION IF EXISTS public.pj_absen(text, text, text, text);

CREATE OR REPLACE FUNCTION public.pj_absen(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_sesi text DEFAULT 'Pagi',
    p_tanggal date DEFAULT NULL,
    p_catatan text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_sesi text := initcap(lower(coalesce(nullif(trim(p_sesi), ''), 'Pagi')));
    v_tgl date := coalesce(p_tanggal, public.tanggal_jakarta());
    v_ket text := nullif(btrim(coalesce(p_catatan, '')), '');
    v_penugasan_id bigint;
    v_lokasi_absen text;
    v_status text;
    v_jam time := public.jam_jakarta();
    v_jam_masuk time;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi absen harus Pagi atau Malam';
    END IF;
    IF v_tgl > public.tanggal_jakarta() THEN
        RAISE EXCEPTION 'Tanggal absen tidak boleh di masa depan';
    END IF;
    IF v_tgl < public.tanggal_jakarta() - 7 THEN
        RAISE EXCEPTION 'Susulan kertas maksimal 7 hari ke belakang';
    END IF;
    IF v_tgl < public.tanggal_jakarta() AND v_ket IS NULL THEN
        RAISE EXCEPTION 'Alasan susulan kertas wajib diisi';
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
        RAISE EXCEPTION 'Relawan sudah diabsen di lokasi lain pada tanggal tersebut';
    END IF;

    INSERT INTO public.absen_relawan_tetap
        (nip, tanggal, sesi, status, jam_masuk, lokasi_tugas, penugasan_id, catatan)
    VALUES
        (p_nip, v_tgl, v_sesi, 'hadir',
         CASE WHEN v_tgl = public.tanggal_jakarta() THEN v_jam ELSE NULL END,
         v_proyek.nama, v_penugasan_id, v_ket)
    ON CONFLICT (nip, tanggal, sesi) DO UPDATE
       SET status = 'hadir',
           jam_masuk = coalesce(public.absen_relawan_tetap.jam_masuk, EXCLUDED.jam_masuk),
           lokasi_tugas = EXCLUDED.lokasi_tugas,
           penugasan_id = EXCLUDED.penugasan_id,
           catatan = coalesce(EXCLUDED.catatan, public.absen_relawan_tetap.catatan),
           diperbarui_pada = now()
    RETURNING status, jam_masuk INTO v_status, v_jam_masuk;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', p_nip,
        'sesi', v_sesi,
        'status', v_status,
        'jam_masuk', to_char(v_jam_masuk, 'HH24:MI'),
        'lokasi', v_proyek.nama,
        'tanggal', v_tgl,
        'catatan', v_ket
    );
END;
$$;

-- 2) pj_hapus_absen: batalkan pada tanggal yang dipilih (maks 7 hari).
DROP FUNCTION IF EXISTS public.pj_hapus_absen(text, text, text, text);

CREATE OR REPLACE FUNCTION public.pj_hapus_absen(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_sesi text DEFAULT 'Pagi',
    p_tanggal date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_sesi text := initcap(lower(coalesce(nullif(trim(p_sesi), ''), 'Pagi')));
    v_tgl date := coalesce(p_tanggal, public.tanggal_jakarta());
    v_jumlah integer := 0;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);
    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi absen harus Pagi atau Malam';
    END IF;
    IF v_tgl > public.tanggal_jakarta() THEN
        RAISE EXCEPTION 'Tanggal absen tidak boleh di masa depan';
    END IF;
    IF v_tgl < public.tanggal_jakarta() - 7 THEN
        RAISE EXCEPTION 'Susulan kertas maksimal 7 hari ke belakang';
    END IF;

    WITH dihapus AS (
        DELETE FROM public.absen_relawan_tetap a
         WHERE a.nip = p_nip
           AND a.tanggal = v_tgl
           AND a.sesi = v_sesi
           AND a.lokasi_tugas = v_proyek.nama
        RETURNING a.nip, a.tanggal, a.sesi, a.lokasi_tugas, a.penugasan_id,
                  a.status, a.jam_masuk, a.jam_keluar, a.catatan
    ), dicatat AS (
        INSERT INTO public.absen_pj_audit
            (nip, tanggal, sesi, lokasi_tugas, aksi, penugasan_id, oleh_pj, data)
        SELECT d.nip, d.tanggal, d.sesi, d.lokasi_tugas, 'batal', d.penugasan_id,
               v_proyek.pj_nama,
               jsonb_build_object(
                   'status', d.status,
                   'jam_masuk', d.jam_masuk,
                   'jam_keluar', d.jam_keluar,
                   'catatan', d.catatan
               )
          FROM dihapus d
        RETURNING 1
    )
    SELECT count(*)::integer INTO v_jumlah FROM dihapus;

    RETURN jsonb_build_object('ok', true, 'dihapus', v_jumlah);
END;
$$;

-- 3) pj_temporer_simpan: validasi tanggal mundur + wajib keterangan.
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
    IF v_tgl > public.tanggal_jakarta() THEN
        RAISE EXCEPTION 'Tanggal absen tidak boleh di masa depan.';
    END IF;
    IF v_tgl < public.tanggal_jakarta() - 7 THEN
        RAISE EXCEPTION 'Susulan kertas maksimal 7 hari ke belakang';
    END IF;
    IF v_tgl < public.tanggal_jakarta() AND v_ket IS NULL THEN
        RAISE EXCEPTION 'Alasan susulan kertas wajib diisi';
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

    RETURN jsonb_build_object('ok', true, 'inserted', v_inserted, 'skipped', v_skipped,
                              'tanggal', v_tgl, 'sesi', v_sesi, 'lokasi', v_proyek.nama);
END;
$$;

-- 4) admin_riwayat_tetap: sertakan catatan susulan untuk audit admin.
DROP FUNCTION IF EXISTS public.admin_riwayat_tetap(date, date, text);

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
    jam_keluar time,
    catatan text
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
           a.jam_keluar,
           a.catatan
      FROM public.absen_relawan_tetap a
      JOIN public.master_relawan m ON m.nip = a.nip
     WHERE a.tanggal BETWEEN p_dari AND p_sampai
       AND (v_lokasi IS NULL OR a.lokasi_tugas = v_lokasi)
     ORDER BY a.tanggal DESC, m.nama, a.sesi;
END;
$$;

-- Hak akses RPC PJ.
REVOKE ALL ON FUNCTION public.pj_absen(text, text, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pj_absen(text, text, text, text, date, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.pj_hapus_absen(text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pj_hapus_absen(text, text, text, text, date) TO anon, authenticated;

-- Signature 8 argumen dipertahankan; wrapper 6 argumen dari fase45 tetap memanggil ini.
REVOKE ALL ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text[], text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text[], text[], text) TO anon, authenticated;
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'pj_temporer_simpan'
           AND pg_get_function_identity_arguments(p.oid) =
               'p_lokasi text, p_kode text, p_tanggal date, p_sesi text, p_nama_list text[], p_keterangan text'
    ) THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text) FROM PUBLIC, anon';
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.pj_temporer_simpan(text, text, date, text, text[], text) TO anon, authenticated';
    END IF;
END $$;

REVOKE ALL ON FUNCTION public.admin_riwayat_tetap(date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_riwayat_tetap(date, date, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
