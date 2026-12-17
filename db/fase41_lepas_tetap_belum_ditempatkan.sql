-- =====================================================================
-- RELAWANSYNC V2 - FASE 41: LEPAS RELAWAN TETAP -> BOLEH BELUM DITEMPATKAN
-- =====================================================================
-- Masalah produksi (2026-12-15):
--   pj_lepas fase40 mencoba mengosongkan master_relawan.lokasi_tugas/pj_proyek
--   saat melepas relawan. Constraint fase24 master_relawan_tetap_wajib_isi_check
--   mewajibkan relawan tetap punya lokasi_tugas + tgl_mulai_tugas (keduanya
--   non-null). Akibatnya UPDATE ditolak, transaksi rollback, pelepasan gagal
--   walau alasan sudah diisi (PostgREST 400 / constraint violation).
--
-- Keputusan bisnis:
--   Relawan tetap boleh "belum ditempatkan" setelah dilepas PJ.
--   Status tetap tidak diubah menjadi temporer (agar bisa direkrut kembali).
--
-- Perbaikan:
--   1. Longgarkan constraint: tetap boleh dua-duanya NULL (belum ditempatkan)
--      atau dua-duanya terisi (ditempatkan). Tetap tolak "separuh".
--   2. pj_lepas mengosongkan lokasi_tugas, pj_proyek, tgl_mulai_tugas,
--      tgl_selesai_tugas saat melepas (hanya bila master masih menunjuk lokasi
--      yang sama). Riwayat absen/audit tetap sama seperti fase40.
--   3. simpan_personel_v5 mengikuti aturan yang sama agar form master bisa
--      menyimpan relawan tetap yang belum ditempatkan.
--
-- Jalankan setelah fase40.
-- =====================================================================

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.master_relawan') IS NULL THEN
        RAISE EXCEPTION 'Tabel master_relawan belum ada';
    END IF;
    IF to_regprocedure('public.pj_lepas(text,text,text,text)') IS NULL THEN
        RAISE EXCEPTION 'Jalankan fase40 dulu: pj_lepas(text,text,text,text) belum ada';
    END IF;
    IF to_regprocedure('public.simpan_personel_v5(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,date,date,text,text,text,boolean,text,text,text,date,text,text,text,text)') IS NULL THEN
        RAISE EXCEPTION 'Jalankan fase26 dulu: simpan_personel_v5 belum ada';
    END IF;
END;
$$;

-- Data safety: pastikan tidak ada baris tetap yang sudah "separuh".
DO $$
DECLARE
    v_separuh integer;
BEGIN
    SELECT count(*) INTO v_separuh
      FROM public.master_relawan
     WHERE status_relawan = 'tetap'
       AND ((tgl_mulai_tugas IS NULL) <> (lokasi_tugas IS NULL));
    IF v_separuh > 0 THEN
        RAISE EXCEPTION 'Ada % baris relawan tetap dengan data penempatan separuh (lokasi/tanggal salah satu NULL). Perbaiki dulu sebelum migrasi.', v_separuh;
    END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- 1. CONSTRAINT: tetap boleh ditempatkan (lengkap) atau belum ditempatkan
--    (dua-duanya NULL). Tidak boleh separuh.
-- ---------------------------------------------------------------------
ALTER TABLE public.master_relawan
    DROP CONSTRAINT IF EXISTS master_relawan_tetap_wajib_isi_check;

ALTER TABLE public.master_relawan
    ADD CONSTRAINT master_relawan_tetap_wajib_isi_check
    CHECK (
        status_relawan <> 'tetap'
        OR (tgl_mulai_tugas IS NULL AND lokasi_tugas IS NULL)
        OR (tgl_mulai_tugas IS NOT NULL AND lokasi_tugas IS NOT NULL)
    );

COMMENT ON CONSTRAINT master_relawan_tetap_wajib_isi_check ON public.master_relawan IS
    'Relawan tetap: boleh belum ditempatkan (lokasi+tanggal mulai NULL), atau ditempatkan (keduanya terisi). Tidak boleh separuh.';

-- ---------------------------------------------------------------------
-- 2. pj_lepas: kosongkan master secara lengkap saat belum ditempatkan
-- ---------------------------------------------------------------------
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
    -- Kosongkan penempatan agar status "tetap, belum ditempatkan" konsisten
    -- dengan constraint master_relawan_tetap_wajib_isi_check.
    UPDATE public.master_relawan
       SET lokasi_tugas = NULL,
           pj_proyek = NULL,
           tgl_mulai_tugas = NULL,
           tgl_selesai_tugas = NULL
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
    'PJ melepas relawan dari lokasinya dengan alasan wajib dan jejak audit. Relawan tetap menjadi belum ditempatkan (lokasi/tanggal mulai dikosongkan) tanpa mengubah status_relawan. Perpindahan antarproyek tetap lewat relawan_transfer.';

REVOKE ALL ON FUNCTION public.pj_lepas(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pj_lepas(text, text, text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. simpan_personel_v5: selaraskan validasi dengan constraint baru
--    (tetap boleh belum ditempatkan = lokasi+tanggal mulai sama-sama NULL).
-- ---------------------------------------------------------------------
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
    v_lokasi text := nullif(trim(p_lokasi_tugas), '');
    v_mulai date := p_tgl_mulai_tugas;
    v_selesai date := p_tgl_selesai_tugas;
BEGIN
    IF NOT public.fase17_admin() THEN RAISE EXCEPTION 'Hanya admin yang boleh menyimpan personel'; END IF;
    IF nullif(trim(p_nama), '') IS NULL THEN RAISE EXCEPTION 'Nama wajib diisi'; END IF;
    IF coalesce(p_kategori_personel, 'reguler') NOT IN ('reguler','khusus') THEN
        RAISE EXCEPTION 'Kategori personel tidak valid';
    END IF;
    IF v_status NOT IN ('tetap', 'temporer') THEN
        RAISE EXCEPTION 'Status relawan tidak valid';
    END IF;
    IF v_status = 'tetap' AND ((v_mulai IS NULL) <> (v_lokasi IS NULL)) THEN
        RAISE EXCEPTION 'Relawan Tetap: isi tanggal mulai dan lokasi tugas bersama-sama, atau kosongkan keduanya untuk status belum ditempatkan';
    END IF;
    IF v_mulai IS NOT NULL AND v_selesai IS NOT NULL
       AND v_selesai < v_mulai THEN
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
            CASE WHEN v_status = 'tetap' THEN v_mulai ELSE NULL END,
            CASE WHEN v_status = 'tetap' THEN v_selesai ELSE NULL END,
            CASE WHEN v_status = 'tetap' THEN v_lokasi ELSE NULL END,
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
            tgl_mulai_tugas = CASE WHEN v_status = 'tetap' THEN v_mulai ELSE NULL END,
            tgl_selesai_tugas = CASE WHEN v_status = 'tetap' THEN v_selesai ELSE NULL END,
            lokasi_tugas = CASE WHEN v_status = 'tetap' THEN v_lokasi ELSE NULL END,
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

    IF v_status = 'tetap' AND v_mulai IS NOT NULL AND v_lokasi IS NOT NULL THEN
        -- Riwayat penugasan tidak pernah ditimpa: baris yang masih berjalan
        -- ditutup sehari sebelum periode baru, lalu baris baru dibuat.
        IF EXISTS (
            SELECT 1 FROM public.relawan_penugasan
            WHERE nip = v_nip
              AND tgl_mulai >= v_mulai
              AND NOT (tgl_mulai = v_mulai AND lokasi_tugas = v_lokasi)
        ) THEN
            RAISE EXCEPTION 'Tanggal mulai harus setelah awal penugasan sebelumnya; ubah tanggal agar riwayat perpindahan tetap jelas';
        END IF;

        UPDATE public.relawan_penugasan
        SET tgl_selesai = v_mulai - 1,
            diperbarui_pada = now()
        WHERE nip = v_nip
          AND tgl_mulai < v_mulai
          AND (tgl_selesai IS NULL OR tgl_selesai >= v_mulai)
          AND NOT (tgl_mulai = v_mulai AND lokasi_tugas = v_lokasi);

        INSERT INTO public.relawan_penugasan (
            nip, lokasi_tugas, pj_proyek, kategori_tugas, sumber_penetapan,
            tgl_mulai, tgl_selesai, diperbarui_pada
        ) VALUES (
            v_nip, v_lokasi, nullif(trim(p_pj_proyek), ''),
            v_kategori_tugas, 'penugasan',
            v_mulai, v_selesai, now()
        )
        ON CONFLICT (nip, tgl_mulai, lokasi_tugas) DO UPDATE SET
            pj_proyek = EXCLUDED.pj_proyek,
            kategori_tugas = EXCLUDED.kategori_tugas,
            tgl_selesai = EXCLUDED.tgl_selesai,
            diperbarui_pada = now();
    ELSE
        -- Relawan temporer, atau tetap tapi belum ditempatkan: tutup penugasan aktif.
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

COMMIT;

