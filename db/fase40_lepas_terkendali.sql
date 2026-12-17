-- =====================================================================
-- RELAWANSYNC V2 - FASE 40: LEPAS RELAWAN TERKENDALI DARI HALAMAN PJ
-- =====================================================================
-- Fase38 menutup total pj_lepas untuk mencegah pelepasan sepihak yang
-- melewati persetujuan transfer. Dalam praktik, PJ tetap butuh melepas
-- relawan (salah rekrut, relawan berhenti, pindah tanpa tujuan proyek).
--
-- Fase ini membuka kembali pelepasan, tetapi dengan pagar:
--   1. Hanya PJ lokasi tempat relawan benar-benar bertugas.
--   2. Wajib alasan (disimpan di absen_pj_audit, aksi = 'lepas').
--   3. Ditolak bila masih ada permintaan transfer berjalan untuk relawan itu.
--   4. Penugasan ditutup (atau dihapus bila baru mulai hari ini) dan
--      penugasan_id pada absen dilepas agar tidak menggantung.
--   5. Riwayat absen TIDAK dihapus; snapshot lokasi tetap tersimpan.
--   6. master_relawan hanya dikosongkan bila lokasinya masih sama, supaya
--      perubahan admin tidak tertimpa.
--
-- Jalankan setelah fase39.
-- =====================================================================

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.absen_pj_audit') IS NULL THEN
        RAISE EXCEPTION 'Jalankan fase39 dulu: tabel absen_pj_audit belum ada';
    END IF;
END;
$$;

-- Audit pelepasan tidak punya sesi absen.
ALTER TABLE public.absen_pj_audit
    ALTER COLUMN sesi DROP NOT NULL;

ALTER TABLE public.absen_pj_audit
    DROP CONSTRAINT IF EXISTS absen_pj_audit_aksi_check;
ALTER TABLE public.absen_pj_audit
    ADD CONSTRAINT absen_pj_audit_aksi_check
    CHECK (aksi IN ('absen', 'batal', 'lepas'));

COMMENT ON COLUMN public.absen_pj_audit.sesi IS
    'Sesi absen untuk aksi absen/batal; NULL untuk aksi lepas.';

-- Fase38 mencabut versi 3 argumen. Ganti dengan versi 4 argumen (alasan).
DROP FUNCTION IF EXISTS public.pj_lepas(text, text, text);

-- Database produksi lama masih memakai parameter p_catatan pada signature
-- 4 argumen. PostgreSQL tidak bisa mengganti nama parameter lewat
-- CREATE OR REPLACE, jadi versi lama harus di-drop lebih dulu.
DROP FUNCTION IF EXISTS public.pj_lepas(text, text, text, text);

CREATE OR REPLACE FUNCTION public.pj_lepas(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_alasan text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_rp public.relawan_penugasan;
    v_hari date := public.tanggal_jakarta();
    v_nip text := trim(coalesce(p_nip, ''));
    v_alasan text := nullif(trim(coalesce(p_alasan, '')), '');
    v_transfer integer := 0;
    v_absen integer := 0;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_nip = '' THEN
        RAISE EXCEPTION 'NIP relawan wajib diisi';
    END IF;
    IF v_alasan IS NULL THEN
        RAISE EXCEPTION 'Alasan melepas relawan wajib diisi';
    END IF;

    SELECT * INTO v_rp
      FROM public.relawan_penugasan
     WHERE nip = v_nip
       AND lokasi_tugas = v_proyek.nama
       AND tgl_selesai IS NULL
     ORDER BY tgl_mulai DESC, id DESC
     LIMIT 1
       FOR UPDATE;

    IF v_rp.id IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak sedang bertugas di lokasi %', v_nip, v_proyek.nama;
    END IF;

    SELECT count(*) INTO v_transfer
      FROM public.relawan_transfer
     WHERE nip = v_nip
       AND status IN ('menunggu_pemilik', 'menunggu_penerima');
    IF v_transfer > 0 THEN
        RAISE EXCEPTION 'Relawan % masih punya permintaan transfer berjalan; selesaikan atau batalkan dulu', v_nip;
    END IF;

    SELECT count(*) INTO v_absen
      FROM public.absen_relawan_tetap
     WHERE penugasan_id = v_rp.id;

    INSERT INTO public.absen_pj_audit
        (nip, tanggal, sesi, lokasi_tugas, aksi, penugasan_id, oleh_pj, data)
    VALUES
        (v_rp.nip, v_hari, NULL, v_proyek.nama, 'lepas', v_rp.id, v_proyek.pj_nama,
         jsonb_build_object(
             'alasan', v_alasan,
             'tgl_mulai', v_rp.tgl_mulai,
             'tgl_selesai', v_rp.tgl_selesai,
             'sumber_penetapan', v_rp.sumber_penetapan,
             'jumlah_absen_terkait', v_absen
         ));

    IF v_rp.tgl_mulai >= v_hari THEN
        -- Belum ada riwayat: hapus penugasan, tetapi lepaskan rujukan absen.
        UPDATE public.absen_relawan_tetap
           SET penugasan_id = NULL
         WHERE penugasan_id = v_rp.id;
        DELETE FROM public.relawan_penugasan WHERE id = v_rp.id;
    ELSE
        UPDATE public.relawan_penugasan
           SET tgl_selesai = v_hari - 1,
               diperbarui_pada = now()
         WHERE id = v_rp.id;
    END IF;

    -- Jangan menimpa master bila admin sudah memindahkan relawan ini.
    UPDATE public.master_relawan
       SET lokasi_tugas = NULL,
           pj_proyek = NULL
     WHERE nip = v_rp.nip
       AND lokasi_tugas = v_proyek.nama;

    RETURN jsonb_build_object(
        'ok', true,
        'dilepas', 1,
        'nip', v_rp.nip,
        'lokasi', v_proyek.nama,
        'tgl_mulai', v_rp.tgl_mulai,
        'alasan', v_alasan
    );
END;
$$;

COMMENT ON FUNCTION public.pj_lepas(text, text, text, text) IS
    'PJ melepas relawan dari lokasinya dengan alasan wajib dan jejak audit. Perpindahan antarproyek tetap lewat relawan_transfer.';

REVOKE ALL ON FUNCTION public.pj_lepas(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_lepas(text, text, text, text) TO anon, authenticated;

COMMIT;

-- =====================================================================
-- VERIFIKASI READ-ONLY (jalankan manual setelah migrasi)
-- =====================================================================
-- SELECT has_function_privilege('anon', 'public.pj_lepas(text,text,text,text)', 'EXECUTE')
--        AS anon_boleh_lepas;  -- harus true
-- SELECT has_function_privilege('anon', 'public.pj_lepas(text,text,text)', 'EXECUTE')
--        AS anon_boleh_lepas_lama;  -- harus false / fungsi sudah tidak ada
-- SELECT aksi, count(*) FROM public.absen_pj_audit GROUP BY aksi ORDER BY aksi;
