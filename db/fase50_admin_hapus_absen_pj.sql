-- =====================================================================
-- RELAWANSYNC V2 - FASE 50: ADMIN MENGHAPUS ABSEN PJ (TETAP & TEMPORER)
-- =====================================================================
-- Latar:
--   PJ hanya bisa membatalkan absen hari ini lewat pj_hapus_absen /
--   pj_temporer_hapus. Kesalahan absen yang baru disadari belakangan tidak
--   bisa dibetulkan admin dari halaman riwayat (baris PJ read-only).
--
-- Perbaikan:
--   1. Dua RPC admin SECURITY DEFINER (fase17_admin(), EXECUTE hanya
--      authenticated):
--      - admin_hapus_absen_pj_tetap(p_nip, p_tanggal, p_sesi)
--        kunci unik absen_relawan_tetap (nip, tanggal, sesi)
--      - admin_hapus_absen_pj_temporer(p_id)
--   2. Setiap penghapusan menulis satu baris absen_pj_audit aksi='hapus'
--      berisi salinan data baris; nip boleh NULL untuk temporer tanpa NIP.
--   3. Tidak menyentuh penugasan, master_relawan, atau riwayat lain.
-- =====================================================================
BEGIN;

ALTER TABLE public.absen_pj_audit
    DROP CONSTRAINT IF EXISTS absen_pj_audit_aksi_check;
ALTER TABLE public.absen_pj_audit
    ADD CONSTRAINT absen_pj_audit_aksi_check
    CHECK (aksi IN ('absen', 'batal', 'lepas', 'hapus'));

ALTER TABLE public.absen_pj_audit
    ALTER COLUMN nip DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_hapus_absen_pj_tetap(
    p_nip text,
    p_tanggal date,
    p_sesi text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_nip  text := nullif(btrim(coalesce(p_nip, '')), '');
    v_sesi text := initcap(lower(btrim(coalesce(p_sesi, ''))));
    v_oleh text;
    v_baris public.absen_relawan_tetap%ROWTYPE;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh menghapus riwayat absen PJ' USING ERRCODE = '42501';
    END IF;
    IF v_nip IS NULL OR p_tanggal IS NULL OR v_sesi NOT IN ('Pagi', 'Siang', 'Malam') THEN
        RAISE EXCEPTION 'Identitas absen PJ tidak lengkap';
    END IF;
    v_oleh := coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email',
        'admin'
    );

    DELETE FROM public.absen_relawan_tetap a
     WHERE a.nip = v_nip AND a.tanggal = p_tanggal AND a.sesi = v_sesi
    RETURNING a.* INTO v_baris;

    IF v_baris.id IS NULL THEN
        RAISE EXCEPTION 'Data absen tetap tidak ditemukan';
    END IF;

    INSERT INTO public.absen_pj_audit
        (nip, tanggal, sesi, lokasi_tugas, aksi, penugasan_id, oleh_pj, data)
    VALUES
        (v_baris.nip, v_baris.tanggal, v_baris.sesi, v_baris.lokasi_tugas, 'hapus',
         v_baris.penugasan_id, v_oleh,
         jsonb_build_object(
             'sumber', 'tetap_pj',
             'status', v_baris.status,
             'jam_masuk', v_baris.jam_masuk,
             'jam_keluar', v_baris.jam_keluar,
             'catatan', v_baris.catatan,
             'di_luar_lokasi', v_baris.di_luar_lokasi
         ));

    RETURN jsonb_build_object('ok', true, 'dihapus', 1, 'id', v_baris.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_hapus_absen_pj_temporer(p_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_oleh  text;
    v_baris public.absen_pj_temporer%ROWTYPE;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh menghapus riwayat absen PJ' USING ERRCODE = '42501';
    END IF;
    IF p_id IS NULL THEN
        RAISE EXCEPTION 'ID absen temporer wajib diisi';
    END IF;
    v_oleh := coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email',
        'admin'
    );

    DELETE FROM public.absen_pj_temporer t
     WHERE t.id = p_id
    RETURNING t.* INTO v_baris;

    IF v_baris.id IS NULL THEN
        RAISE EXCEPTION 'Data absen temporer tidak ditemukan';
    END IF;

    INSERT INTO public.absen_pj_audit
        (nip, tanggal, sesi, lokasi_tugas, aksi, oleh_pj, data)
    VALUES
        (v_baris.nip, v_baris.tanggal, v_baris.sesi, v_baris.lokasi_tugas, 'hapus', v_oleh,
         jsonb_build_object(
             'sumber', 'temporer_pj',
             'nama', v_baris.nama,
             'bidang', v_baris.bidang,
             'organisasi', v_baris.organisasi,
             'keterangan', v_baris.keterangan,
             'id', v_baris.id
         ));

    RETURN jsonb_build_object('ok', true, 'dihapus', 1, 'id', v_baris.id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_hapus_absen_pj_tetap(text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_hapus_absen_pj_tetap(text, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_hapus_absen_pj_temporer(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_hapus_absen_pj_temporer(bigint) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
