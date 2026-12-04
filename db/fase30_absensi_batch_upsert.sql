-- =========================================================
-- FASE 30 — Simpan ulang absensi tidak boleh gagal duplicate key
-- =========================================================
-- Masalah: fase14 mengganti insert_absensi_batch dan menghapus
-- ON CONFLICT DO NOTHING pada INSERT log_absensi. Karena fase5 memasang
-- unique index (tanggal, sesi, lokasi, nip) dan fallback nama, menyimpan
-- ulang batch yang sama (jalur "koreksi" yang memang ditawarkan UI) berhenti
-- dengan error 23505 dan seluruh batch dibatalkan.
--
-- Perbaikan: INSERT ... ON CONFLICT DO NOTHING untuk master dan log, lalu
-- hitung inserted/skipped dari ROW_COUNT. Perilaku lain (validasi, hak akses,
-- koordinator hanya lokasi sendiri, master baru wajib punya log) tidak berubah.
--
-- Sifat: hanya mengganti fungsi. Tidak mengubah tabel, data, atau riwayat.
-- Prasyarat: fase5 dan fase14 sudah diterapkan (produksi sudah).
-- =========================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.insert_absensi_batch(
    p_logs jsonb,
    p_skip_duplikat boolean DEFAULT true,
    p_master_baru jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    item jsonb;
    master_item jsonb;
    inserted integer := 0;
    skipped integer := 0;
    master_inserted integer := 0;
    master_skipped integer := 0;
    affected integer := 0;
    v_role text := 'admin';
    v_lokasi_akun text;
    v_tanggal date;
    v_sesi text;
    v_nama text;
    v_lokasi text;
    v_nip text;
    v_existing_name text;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sesi pengguna tidak valid'; END IF;
    IF to_regprocedure('public.akun_role()') IS NOT NULL THEN
        EXECUTE 'SELECT public.akun_role(), public.akun_lokasi()' INTO v_role, v_lokasi_akun;
        IF v_role NOT IN ('admin', 'koordinator') THEN RAISE EXCEPTION 'Akun tidak memiliki akses'; END IF;
    END IF;
    IF p_logs IS NULL OR jsonb_typeof(p_logs) <> 'array' OR jsonb_array_length(p_logs) = 0 THEN
        RAISE EXCEPTION 'p_logs harus berupa array JSON yang tidak kosong';
    END IF;
    p_master_baru := COALESCE(p_master_baru, '[]'::jsonb);
    IF jsonb_typeof(p_master_baru) <> 'array' THEN RAISE EXCEPTION 'p_master_baru harus berupa array JSON'; END IF;

    FOR master_item IN SELECT value FROM jsonb_array_elements(p_master_baru) LOOP
        v_nip := trim(COALESCE(master_item->>'nip', ''));
        v_nama := upper(trim(COALESCE(master_item->>'nama', '')));
        IF v_nip = '' OR v_nama = '' THEN RAISE EXCEPTION 'NIP dan nama relawan baru wajib diisi'; END IF;
        IF NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(p_logs) e
            WHERE trim(COALESCE(e->>'nip', '')) = v_nip
        ) THEN RAISE EXCEPTION 'Master baru % tidak mempunyai log pada batch ini', v_nip; END IF;

        INSERT INTO public.master_relawan (nip, nama, jabatan, asal_organisasi)
        VALUES (
            v_nip, v_nama,
            COALESCE(NULLIF(trim(master_item->>'jabatan'), ''), 'Helper'),
            COALESCE(NULLIF(trim(master_item->>'asal_organisasi'), ''), 'Umum')
        ) ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS affected = ROW_COUNT;
        IF affected = 1 THEN
            master_inserted := master_inserted + 1;
        ELSE
            SELECT upper(trim(nama)) INTO v_existing_name FROM public.master_relawan WHERE nip = v_nip;
            IF v_existing_name IS DISTINCT FROM v_nama THEN
                RAISE EXCEPTION 'Benturan NIP %: sudah dipakai personel lain', v_nip;
            END IF;
            master_skipped := master_skipped + 1;
        END IF;
    END LOOP;

    FOR item IN SELECT value FROM jsonb_array_elements(p_logs) LOOP
        v_tanggal := (item->>'tanggal')::date;
        v_sesi := CASE WHEN trim(COALESCE(item->>'sesi', '')) = 'Siang' THEN 'Pagi' ELSE trim(COALESCE(item->>'sesi', '')) END;
        v_nama := upper(trim(COALESCE(item->>'nama', '')));
        v_lokasi := trim(COALESCE(item->>'lokasi', ''));
        v_nip := trim(COALESCE(item->>'nip', ''));
        IF v_sesi NOT IN ('Pagi', 'Malam') OR v_nama = '' OR v_lokasi = '' OR v_nip = '' THEN
            RAISE EXCEPTION 'Tanggal, sesi Pagi/Malam, lokasi, NIP, dan nama wajib diisi';
        END IF;
        IF v_role = 'koordinator' AND v_lokasi IS DISTINCT FROM trim(COALESCE(v_lokasi_akun, '')) THEN
            RAISE EXCEPTION 'Koordinator hanya boleh mencatat lokasi %', v_lokasi_akun;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.master_relawan WHERE nip = v_nip) THEN
            RAISE EXCEPTION 'Master relawan dengan NIP % tidak ditemukan', v_nip;
        END IF;

        INSERT INTO public.log_absensi (tanggal, sesi, lokasi, nip, nama, bidang, organisasi)
        VALUES (
            v_tanggal, v_sesi, v_lokasi, v_nip, v_nama,
            COALESCE(NULLIF(trim(item->>'bidang'), ''), 'Helper'),
            COALESCE(NULLIF(trim(item->>'organisasi'), ''), 'Umum')
        ) ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS affected = ROW_COUNT;
        IF affected = 1 THEN
            inserted := inserted + 1;
        ELSIF p_skip_duplikat THEN
            skipped := skipped + 1;
        ELSE
            RAISE EXCEPTION 'Absensi duplikat untuk % pada % %', v_nip, v_tanggal, v_sesi;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'inserted', inserted, 'skipped', skipped,
        'master_inserted', master_inserted, 'master_skipped', master_skipped
    );
END;
$$;

REVOKE ALL ON FUNCTION public.insert_absensi_batch(jsonb, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.insert_absensi_batch(jsonb, boolean, jsonb) TO authenticated;

COMMENT ON FUNCTION public.insert_absensi_batch(jsonb, boolean, jsonb)
    IS 'fase30: simpan ulang absensi aman (ON CONFLICT DO NOTHING), master baru otomatis temporer';

COMMIT;

NOTIFY pgrst, 'reload schema';
