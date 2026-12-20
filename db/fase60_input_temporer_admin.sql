-- =====================================================================
-- RELAWANSYNC V2 - FASE 60A: INPUT TEMPORER / KERJA BAKTI OLEH ADMIN
-- =====================================================================
-- Latar:
--   Input massal admin (input.html) mencocokkan nama ke master_relawan dan
--   menulis log_absensi dengan NIP master. Bila nama temporer/kerja bakti
--   kebetulan sama dengan relawan tetap, absennya ikut tercatat sebagai
--   relawan tetap. Baris yang ditandai admin sebagai temporer harus masuk
--   ke absen_pj_temporer tanpa NIP, tanpa menyentuh master_relawan maupun
--   log_absensi.
--
-- Catatan:
--   - Admin atau koordinator lokasi yang bersangkutan boleh memanggil.
--   - Tidak mengubah tabel atau data lama; hanya menambah RPC.
-- =====================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.admin_temporer_simpan(date, text, text, text[], text[], text[], text);

CREATE OR REPLACE FUNCTION public.admin_temporer_simpan(
    p_tanggal date,
    p_sesi text,
    p_lokasi text,
    p_nama_list text[],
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
    v_lokasi text := nullif(btrim(coalesce(p_lokasi, '')), '');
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
    IF v_lokasi IS NULL THEN
        RAISE EXCEPTION 'Lokasi proyek wajib diisi.';
    END IF;
    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi tidak valid. Gunakan Pagi atau Malam.';
    END IF;
    IF v_tgl > public.tanggal_jakarta() THEN
        RAISE EXCEPTION 'Tanggal absen tidak boleh di masa depan.';
    END IF;
    IF p_nama_list IS NULL OR coalesce(array_length(p_nama_list, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Daftar nama temporer wajib diisi.';
    END IF;

    -- Bila lokasi cocok dengan proyek aktif, pakai nama baku proyek agar
    -- terlihat oleh PJ lokasi tersebut. Lokasi custom tetap disimpan apa adanya.
    SELECT * INTO v_proyek
      FROM public.proyek p
     WHERE p.aktif
       AND (lower(p.nama) = lower(v_lokasi) OR lower(p.slug) = lower(v_lokasi))
     LIMIT 1;
    IF v_proyek.id IS NOT NULL THEN
        v_lokasi := v_proyek.nama;
    END IF;

    IF NOT public.fase17_admin() THEN
        IF public.akun_role() IS DISTINCT FROM 'koordinator'
           OR lower(btrim(v_lokasi)) IS DISTINCT FROM lower(btrim(coalesce(public.akun_lokasi(), ''))) THEN
            RAISE EXCEPTION 'Akses ditolak. Hanya admin atau koordinator lokasi yang boleh input temporer.' USING ERRCODE = '42501';
        END IF;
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
            (v_tgl, v_sesi, v_lokasi, v_nama_bersih, v_bidang, v_org, v_ket, 'Admin')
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
        'lokasi', v_lokasi
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_temporer_simpan(date, text, text, text[], text[], text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_temporer_simpan(date, text, text, text[], text[], text[], text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
