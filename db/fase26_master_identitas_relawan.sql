-- =========================================================
-- FASE 26 — Master Data Relawan Tetap (M1–M3)
-- =========================================================
-- Cakupan : lanjutan LANJUTKAN.md bagian 5
--           M1. identitas lengkap tersimpan lewat form master
--           M2. status tetap + lokasi + tanggal mulai -> relawan_penugasan
--               (pindah lokasi = tutup baris lama, buat baris baru)
--           M3. lokasi tugas, periode, PJ terbaca di tabel master
-- Sifat   : aditif + mengganti view/fungsi dengan NAMA BARU.
--           Tidak mengubah fase24/fase25 dan tidak menghapus data.
-- Status  : diuji lokal (embedded PostgreSQL). BELUM dijalankan di produksi.
--
-- Prasyarat: fase24 + fase25 sudah dijalankan.
--
-- Catatan: fase24.simpan_personel_v4 tidak menulis kolom identitas fase25,
-- sehingga form master tidak bisa menyimpan NIK/HP/alamat. Fungsi di bawah
-- adalah penggantinya (v5). v4 dibiarkan utuh agar pemanggil lama tidak rusak.
-- =========================================================

BEGIN;

-- ---------------------------------------------------------
-- A. IDENTITAS RELAWAN (idempoten, aman bila fase25 sudah jalan)
-- ---------------------------------------------------------
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS nik text;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS alamat text;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS no_hp text;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS tgl_lahir date;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS jenis_kelamin text;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS pendidikan text;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS keterampilan text;
ALTER TABLE public.master_relawan ADD COLUMN IF NOT EXISTS catatan_identitas text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_master_relawan_nik_unik
    ON public.master_relawan (nik)
    WHERE nik IS NOT NULL AND btrim(nik) <> '';

-- ---------------------------------------------------------
-- B. SIMPAN PERSONEL v5 (v4 + 8 kolom identitas)
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.simpan_personel_v5(
    p_nip text DEFAULT NULL,
    p_nama text DEFAULT NULL,
    p_jabatan text DEFAULT NULL,
    p_asal_organisasi text DEFAULT NULL,
    p_asal_daerah text DEFAULT NULL,
    p_kabupaten text DEFAULT NULL,
    p_kategori_wilayah text DEFAULT 'belum_dilengkapi',
    p_zona_asal text DEFAULT NULL,
    p_ukuran_atasan text DEFAULT NULL,
    p_ukuran_bawahan text DEFAULT NULL,
    p_catatan_seragam text DEFAULT NULL,
    p_kategori_personel text DEFAULT 'reguler',
    p_jabatan_khusus text DEFAULT NULL,
    p_alasan_khusus text DEFAULT NULL,
    p_status_relawan text DEFAULT 'temporer',
    p_tgl_mulai_tugas date DEFAULT NULL,
    p_tgl_selesai_tugas date DEFAULT NULL,
    p_lokasi_tugas text DEFAULT NULL,
    p_pj_proyek text DEFAULT NULL,
    p_kategori_tugas text DEFAULT NULL,
    p_buat_baru boolean DEFAULT false,
    -- fase 26: identitas
    p_nik text DEFAULT NULL,
    p_alamat text DEFAULT NULL,
    p_no_hp text DEFAULT NULL,
    p_tgl_lahir date DEFAULT NULL,
    p_jenis_kelamin text DEFAULT NULL,
    p_pendidikan text DEFAULT NULL,
    p_keterampilan text DEFAULT NULL,
    p_catatan_identitas text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nip text := nullif(trim(p_nip), '');
    v_status text := coalesce(nullif(lower(trim(p_status_relawan)), ''), 'temporer');
    v_nik text := nullif(upper(trim(p_nik)), '');
    v_jk text := nullif(upper(trim(p_jenis_kelamin)), '');
    v_kategori_tugas text := nullif(trim(p_kategori_tugas), '');
BEGIN
    IF NOT public.fase17_admin() THEN RAISE EXCEPTION 'Hanya admin yang boleh menyimpan personel'; END IF;
    IF nullif(trim(p_nama), '') IS NULL THEN RAISE EXCEPTION 'Nama wajib diisi'; END IF;
    IF coalesce(p_kategori_personel, 'reguler') NOT IN ('reguler','khusus') THEN
        RAISE EXCEPTION 'Kategori personel tidak valid';
    END IF;
    IF v_status NOT IN ('tetap', 'temporer') THEN
        RAISE EXCEPTION 'Status relawan tidak valid';
    END IF;
    IF v_status = 'tetap' AND (p_tgl_mulai_tugas IS NULL OR nullif(trim(p_lokasi_tugas), '') IS NULL) THEN
        RAISE EXCEPTION 'Relawan Tetap wajib memiliki tanggal mulai dan lokasi tugas';
    END IF;
    IF p_tgl_mulai_tugas IS NOT NULL AND p_tgl_selesai_tugas IS NOT NULL
       AND p_tgl_selesai_tugas < p_tgl_mulai_tugas THEN
        RAISE EXCEPTION 'Tanggal selesai tidak boleh sebelum tanggal mulai';
    END IF;

    -- Identitas: pesan galat dibuat jelas, bukan sekadar "permission denied"
    -- atau "duplicate key value violates unique constraint".
    IF v_jk IS NOT NULL AND v_jk NOT IN ('L', 'P') THEN
        RAISE EXCEPTION 'Jenis kelamin hanya boleh L atau P';
    END IF;
    IF p_tgl_lahir IS NOT NULL AND p_tgl_lahir > current_date THEN
        RAISE EXCEPTION 'Tanggal lahir tidak boleh di masa depan';
    END IF;
    IF v_nik IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.master_relawan
        WHERE nik = v_nik AND nip <> coalesce(v_nip, '')
    ) THEN
        RAISE EXCEPTION 'NIK % sudah dipakai personel lain', v_nik;
    END IF;
    IF v_kategori_tugas IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.kategori_relawan WHERE kode = v_kategori_tugas
    ) THEN
        RAISE EXCEPTION 'Kategori tugas "%" tidak terdaftar di kategori_relawan', v_kategori_tugas;
    END IF;

    IF p_buat_baru THEN
        IF v_nip IS NULL THEN
            v_nip := 'REL-MANUAL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
        END IF;
        IF EXISTS (SELECT 1 FROM public.master_relawan WHERE nip = v_nip) THEN
            RAISE EXCEPTION 'NIP / ID sudah digunakan';
        END IF;
        INSERT INTO public.master_relawan (
            nip, nama, jabatan, asal_organisasi, asal_daerah, kabupaten_normalisasi,
            kategori_wilayah, zona_asal, ukuran_seragam, ukuran_bawahan_seragam,
            catatan_seragam, kategori_personel, jabatan_khusus, alasan_khusus,
            status_relawan, tgl_mulai_tugas, tgl_selesai_tugas,
            lokasi_tugas, pj_proyek, kategori_tugas,
            nik, alamat, no_hp, tgl_lahir, jenis_kelamin, pendidikan,
            keterampilan, catatan_identitas
        ) VALUES (
            v_nip, upper(trim(p_nama)), coalesce(nullif(trim(p_jabatan), ''), 'BELUM DIISI'),
            upper(trim(coalesce(p_asal_organisasi, 'BELUM DIISI'))), nullif(trim(p_asal_daerah), ''),
            nullif(upper(trim(p_kabupaten)), ''), coalesce(nullif(trim(p_kategori_wilayah), ''), 'belum_dilengkapi'),
            nullif(trim(p_zona_asal), ''), nullif(trim(p_ukuran_atasan), ''), nullif(trim(p_ukuran_bawahan), ''),
            nullif(trim(p_catatan_seragam), ''), coalesce(p_kategori_personel, 'reguler'),
            nullif(trim(p_jabatan_khusus), ''), nullif(trim(p_alasan_khusus), ''),
            v_status,
            CASE WHEN v_status = 'tetap' THEN p_tgl_mulai_tugas ELSE NULL END,
            CASE WHEN v_status = 'tetap' THEN p_tgl_selesai_tugas ELSE NULL END,
            CASE WHEN v_status = 'tetap' THEN nullif(trim(p_lokasi_tugas), '') ELSE NULL END,
            CASE WHEN v_status = 'tetap' THEN nullif(trim(p_pj_proyek), '') ELSE NULL END,
            CASE WHEN v_status = 'tetap' THEN v_kategori_tugas ELSE NULL END,
            v_nik, nullif(trim(p_alamat), ''), nullif(trim(p_no_hp), ''), p_tgl_lahir,
            v_jk, nullif(trim(p_pendidikan), ''), nullif(trim(p_keterampilan), ''),
            nullif(trim(p_catatan_identitas), '')
        );
    ELSE
        IF v_nip IS NULL OR NOT EXISTS (SELECT 1 FROM public.master_relawan WHERE nip = v_nip) THEN
            RAISE EXCEPTION 'Personel yang akan diedit tidak ditemukan';
        END IF;
        UPDATE public.master_relawan SET
            nama = upper(trim(p_nama)),
            jabatan = coalesce(nullif(trim(p_jabatan), ''), 'BELUM DIISI'),
            asal_organisasi = upper(trim(coalesce(p_asal_organisasi, 'BELUM DIISI'))),
            asal_daerah = nullif(trim(p_asal_daerah), ''),
            kabupaten_normalisasi = nullif(upper(trim(p_kabupaten)), ''),
            kategori_wilayah = coalesce(nullif(trim(p_kategori_wilayah), ''), 'belum_dilengkapi'),
            zona_asal = nullif(trim(p_zona_asal), ''),
            ukuran_seragam = nullif(trim(p_ukuran_atasan), ''),
            ukuran_bawahan_seragam = nullif(trim(p_ukuran_bawahan), ''),
            catatan_seragam = nullif(trim(p_catatan_seragam), ''),
            kategori_personel = coalesce(p_kategori_personel, 'reguler'),
            jabatan_khusus = CASE WHEN p_kategori_personel = 'khusus' THEN nullif(trim(p_jabatan_khusus), '') ELSE NULL END,
            alasan_khusus = CASE WHEN p_kategori_personel = 'khusus' THEN nullif(trim(p_alasan_khusus), '') ELSE NULL END,
            status_relawan = v_status,
            tgl_mulai_tugas = CASE WHEN v_status = 'tetap' THEN p_tgl_mulai_tugas ELSE NULL END,
            tgl_selesai_tugas = CASE WHEN v_status = 'tetap' THEN p_tgl_selesai_tugas ELSE NULL END,
            lokasi_tugas = CASE WHEN v_status = 'tetap' THEN nullif(trim(p_lokasi_tugas), '') ELSE NULL END,
            pj_proyek = CASE WHEN v_status = 'tetap' THEN nullif(trim(p_pj_proyek), '') ELSE NULL END,
            kategori_tugas = CASE WHEN v_status = 'tetap' THEN v_kategori_tugas ELSE NULL END,
            nik = v_nik,
            alamat = nullif(trim(p_alamat), ''),
            no_hp = nullif(trim(p_no_hp), ''),
            tgl_lahir = p_tgl_lahir,
            jenis_kelamin = v_jk,
            pendidikan = nullif(trim(p_pendidikan), ''),
            keterampilan = nullif(trim(p_keterampilan), ''),
            catatan_identitas = nullif(trim(p_catatan_identitas), '')
        WHERE nip = v_nip;
    END IF;

    IF v_status = 'tetap' THEN
        -- Riwayat penugasan tidak pernah ditimpa: baris yang masih berjalan
        -- ditutup sehari sebelum periode baru, lalu baris baru dibuat.
        IF EXISTS (
            SELECT 1 FROM public.relawan_penugasan
            WHERE nip = v_nip
              AND tgl_mulai >= p_tgl_mulai_tugas
              AND NOT (tgl_mulai = p_tgl_mulai_tugas AND lokasi_tugas = trim(p_lokasi_tugas))
        ) THEN
            RAISE EXCEPTION 'Tanggal mulai harus setelah awal penugasan sebelumnya; ubah tanggal agar riwayat perpindahan tetap jelas';
        END IF;

        UPDATE public.relawan_penugasan
        SET tgl_selesai = p_tgl_mulai_tugas - 1,
            diperbarui_pada = now()
        WHERE nip = v_nip
          AND tgl_mulai < p_tgl_mulai_tugas
          AND (tgl_selesai IS NULL OR tgl_selesai >= p_tgl_mulai_tugas)
          AND NOT (tgl_mulai = p_tgl_mulai_tugas AND lokasi_tugas = trim(p_lokasi_tugas));

        INSERT INTO public.relawan_penugasan (
            nip, lokasi_tugas, pj_proyek, kategori_tugas, sumber_penetapan,
            tgl_mulai, tgl_selesai, diperbarui_pada
        ) VALUES (
            v_nip, trim(p_lokasi_tugas), nullif(trim(p_pj_proyek), ''),
            v_kategori_tugas, 'penugasan',
            p_tgl_mulai_tugas, p_tgl_selesai_tugas, now()
        )
        ON CONFLICT (nip, tgl_mulai, lokasi_tugas) DO UPDATE SET
            pj_proyek = EXCLUDED.pj_proyek,
            kategori_tugas = EXCLUDED.kategori_tugas,
            tgl_selesai = EXCLUDED.tgl_selesai,
            diperbarui_pada = now();
    ELSE
        UPDATE public.relawan_penugasan
        SET tgl_selesai = current_date,
            diperbarui_pada = now()
        WHERE nip = v_nip
          AND tgl_mulai <= current_date
          AND tgl_selesai IS NULL;
    END IF;

    RETURN jsonb_build_object('ok', true, 'nip', v_nip, 'baru', p_buat_baru);
END;
$$;

REVOKE ALL ON FUNCTION public.simpan_personel_v5(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,date,date,text,text,text,boolean,text,text,text,date,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simpan_personel_v5(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,date,date,text,text,text,boolean,text,text,text,date,text,text,text,text) TO authenticated;

-- ---------------------------------------------------------
-- C. VIEW MASTER v4 (v3 + identitas + penugasan aktif)
-- ---------------------------------------------------------
-- Halaman master membaca view ini. Bila belum tersedia, frontend turun ke v3
-- sehingga halaman tidak kosong saat migrasi belum diterapkan.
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

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------
-- D. PEMERIKSAAN SETELAH MIGRASI (manual, read-only)
-- ---------------------------------------------------------
-- SELECT count(*) FROM public.master_relawan WHERE nik IS NOT NULL;
-- SELECT nip, nama, nik, no_hp, penugasan_lokasi, penugasan_mulai, penugasan_selesai
--   FROM public.v_personel_terpadu_v4 WHERE status_relawan = 'tetap' LIMIT 10;
-- SELECT nip, lokasi_tugas, tgl_mulai, tgl_selesai FROM public.relawan_penugasan
--   ORDER BY nip, tgl_mulai;
