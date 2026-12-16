-- =========================================================
-- FASE 27 — Daftar ulang relawan (formulir → Master Data)
-- =========================================================
-- Cakupan : import massal CSV/XLSX dari formulir daftar ulang.
-- Sifat   : aditif. Tidak menghapus kolom, tidak menimpa riwayat absen/penugasan.
-- Prasyarat: fase24, fase25, fase26, dan kategori_relawan ('google_form') sudah ada.
--
-- KEPUTUSAN PEMILIK PROYEK:
--   - Import tidak mengisi tgl_mulai_tugas / lokasi_tugas. Data masuk dulu
--     dengan status_relawan = 'tetap' dan status_pendaftaran = 'daftar_ulang'.
--     Penugasan massal menyusul sebagai tahap terpisah.
--   - KTA dan KTM memakai SATU kolom no_kta (pembedanya ada pada pola nomor).
--   - Foto diunduh ke server oleh layanan /foto; yang disimpan di sini foto_path.
--
-- Status: DRAFT — belum dijalankan di produksi.
-- =========================================================

BEGIN;

-- ---------------------------------------------------------
-- A. KOLOM BARU
-- ---------------------------------------------------------
ALTER TABLE public.master_relawan
    ADD COLUMN IF NOT EXISTS status_pendaftaran text NOT NULL DEFAULT 'tidak_terdaftar',
    ADD COLUMN IF NOT EXISTS no_kta text,
    ADD COLUMN IF NOT EXISTS foto_url text,
    ADD COLUMN IF NOT EXISTS foto_path text;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'master_relawan_status_pendaftaran_check'
          AND conrelid = 'public.master_relawan'::regclass
    ) THEN
        ALTER TABLE public.master_relawan
            ADD CONSTRAINT master_relawan_status_pendaftaran_check
            CHECK (status_pendaftaran IN ('tidak_terdaftar', 'daftar_ulang'));
    END IF;
END $$;

-- Satu nomor KTA/KTM hanya boleh melekat pada satu personel.
CREATE UNIQUE INDEX IF NOT EXISTS idx_master_relawan_no_kta_unik
    ON public.master_relawan (no_kta)
    WHERE no_kta IS NOT NULL AND btrim(no_kta) <> '';

CREATE INDEX IF NOT EXISTS idx_master_relawan_status_pendaftaran
    ON public.master_relawan (status_pendaftaran);

-- ---------------------------------------------------------
-- B. RPC IMPORT MASSAL
-- ---------------------------------------------------------
-- Satu transaksi untuk seluruh batch. Baris lama tidak dihapus; bila no_kta
-- sudah ada, profilnya diperbarui dan riwayat absen/penugasan tetap menempel
-- pada nip yang sama.
CREATE OR REPLACE FUNCTION public.impor_daftar_ulang(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row        jsonb;
    v_nama       text;
    v_no_kta     text;
    v_nip        text;
    v_zona       text;
    v_existing   public.master_relawan%ROWTYPE;
    v_inserted   integer := 0;
    v_updated    integer := 0;
    v_skipped    integer := 0;
    v_alasan     text;
    v_dilewati   jsonb := '[]'::jsonb;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh mengimport daftar ulang';
    END IF;

    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN
        RAISE EXCEPTION 'Data import kosong atau bukan array';
    END IF;

    FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows)
    LOOP
        v_nama   := nullif(btrim(coalesce(v_row->>'nama', '')), '');
        v_no_kta := nullif(upper(btrim(coalesce(v_row->>'no_kta', ''))), '');
        v_zona   := nullif(btrim(coalesce(v_row->>'zona_asal', '')), '');

        IF v_nama IS NULL THEN
            v_skipped := v_skipped + 1;
            v_dilewati := v_dilewati || jsonb_build_object('nama', v_nama, 'alasan', 'nama kosong');
            CONTINUE;
        END IF;
        IF v_no_kta IS NULL THEN
            v_skipped := v_skipped + 1;
            v_dilewati := v_dilewati || jsonb_build_object('nama', v_nama, 'alasan', 'no_kta kosong');
            CONTINUE;
        END IF;
        IF v_zona IS NOT NULL AND v_zona NOT IN ('zona_1','zona_2','zona_3','zona_4') THEN
            v_skipped := v_skipped + 1;
            v_dilewati := v_dilewati || jsonb_build_object('nama', v_nama, 'alasan', 'zona tidak valid');
            CONTINUE;
        END IF;

        SELECT * INTO v_existing FROM public.master_relawan WHERE no_kta = v_no_kta LIMIT 1;

        IF FOUND THEN
            UPDATE public.master_relawan SET
                nama              = upper(v_nama),
                alamat            = nullif(btrim(coalesce(v_row->>'alamat', '')), ''),
                zona_asal         = v_zona,
                asal_organisasi   = upper(nullif(btrim(coalesce(v_row->>'asal_organisasi', '')), '')),
                no_hp             = nullif(btrim(coalesce(v_row->>'no_hp', '')), ''),
                keterampilan      = nullif(btrim(coalesce(v_row->>'keterampilan', '')), ''),
                status_pendaftaran = 'daftar_ulang',
                status_relawan = 'tetap',
                kategori_tugas    = CASE WHEN kategori_tugas IS NULL THEN 'google_form' ELSE kategori_tugas END,
                foto_url          = nullif(btrim(coalesce(v_row->>'foto_url', '')), ''),
                foto_path         = nullif(btrim(coalesce(v_row->>'foto_path', '')), '')
            WHERE nip = v_existing.nip;
            v_updated := v_updated + 1;
        ELSE
            v_nip := 'REL-DU-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
            INSERT INTO public.master_relawan (
                nip, nama, jabatan, asal_organisasi, asal_daerah,
                kategori_wilayah, zona_asal, kategori_personel,
                status_relawan, status_pendaftaran, kategori_tugas,
                no_kta, alamat, no_hp, keterampilan, foto_url, foto_path
            ) VALUES (
                v_nip, upper(v_nama), 'BELUM DIISI',
                upper(nullif(btrim(coalesce(v_row->>'asal_organisasi', '')), '')),
                nullif(btrim(coalesce(v_row->>'asal_daerah', '')), ''),
                CASE WHEN v_zona = 'zona_4' THEN 'zona_4'
                     WHEN v_zona IS NOT NULL THEN 'luar_jombang'
                     ELSE 'belum_dilengkapi' END,
                v_zona, 'reguler',
                'tetap', 'daftar_ulang', 'google_form',
                v_no_kta,
                nullif(btrim(coalesce(v_row->>'alamat', '')), ''),
                nullif(btrim(coalesce(v_row->>'no_hp', '')), ''),
                nullif(btrim(coalesce(v_row->>'keterampilan', '')), ''),
                nullif(btrim(coalesce(v_row->>'foto_url', '')), ''),
                nullif(btrim(coalesce(v_row->>'foto_path', '')), '')
            );
            v_inserted := v_inserted + 1;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'ok', true,
        'inserted', v_inserted,
        'updated', v_updated,
        'skipped', v_skipped,
        'dilewati', v_dilewati
    );
END;
$$;

REVOKE ALL ON FUNCTION public.impor_daftar_ulang(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.impor_daftar_ulang(jsonb) TO authenticated;

-- ---------------------------------------------------------
-- C. VIEW MASTER v4 — tambah kolom daftar ulang
-- ---------------------------------------------------------
-- Frontend membaca view ini; kolom baru harus ikut terbawa supaya hasil
-- import langsung terlihat tanpa query kedua.
-- DROP dulu: fase26 sudah membuat v4 dengan urutan kolom lain, dan
-- CREATE OR REPLACE VIEW tidak boleh menyisipkan kolom di tengah.
DROP VIEW IF EXISTS public.v_personel_terpadu_v4;
CREATE OR REPLACE VIEW public.v_personel_terpadu_v4
WITH (security_invoker = true)
AS
SELECT v.*,
       m.nik,
       m.alamat,
       m.no_hp,
       m.tgl_lahir,
       m.jenis_kelamin,
       m.pendidikan,
       m.keterampilan,
       m.catatan_identitas,
       m.status_pendaftaran,
       m.no_kta,
       m.foto_url,
       m.foto_path,
       p.id            AS penugasan_aktif_id,
       p.lokasi_tugas  AS penugasan_lokasi,
       p.pj_proyek     AS penugasan_pj,
       p.kategori_tugas AS penugasan_kategori,
       p.tgl_mulai     AS penugasan_mulai,
       p.tgl_selesai   AS penugasan_selesai
FROM public.v_personel_terpadu_v3 v
JOIN public.master_relawan m ON m.nip = v.nip
LEFT JOIN LATERAL (
    SELECT rp.id, rp.lokasi_tugas, rp.pj_proyek, rp.kategori_tugas,
           rp.tgl_mulai, rp.tgl_selesai
    FROM public.relawan_penugasan rp
    WHERE rp.nip = v.nip
      AND rp.tgl_mulai <= current_date
      AND (rp.tgl_selesai IS NULL OR rp.tgl_selesai >= current_date)
    ORDER BY rp.tgl_mulai DESC, rp.id DESC
    LIMIT 1
) p ON true;

REVOKE ALL ON public.v_personel_terpadu_v4 FROM PUBLIC, anon;
GRANT SELECT ON public.v_personel_terpadu_v4 TO authenticated;

COMMIT;

SELECT pg_notify('pgrst', 'reload schema');
