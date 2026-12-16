-- =====================================================================
-- RELAWANSYNC V2 - FASE 31: ABSEN RELAWAN TETAP OLEH PJ LOKASI PROYEK
-- =====================================================================
-- Latar:
--   Relawan tetap diabsen oleh PJ lokasi proyek (Masjid Raya, Perpustakaan,
--   Gapuro Syukur, dst), bukan lewat panel absen temporer. PJ membuka tautan
--   khusus lokasinya dan memasukkan kode akses yang disetel admin.
--
-- Isi migrasi ini:
--   A. Kolom lokasi proyek: slug (untuk tautan) + nama PJ.
--   B. Tabel rahasia kode akses per lokasi (hash bcrypt, tanpa grant tabel).
--   C. Sesi absen tetap menerima 'Malam' (sebelumnya Pagi/Siang).
--   D. Satu relawan hanya boleh punya SATU penugasan terbuka.
--   E. RPC PJ (dipanggil tanpa login, divalidasi kode akses):
--      pj_identitas, pj_daftar_relawan, pj_absen, pj_hapus_absen,
--      pj_cari_master, pj_rekrut, pj_lepas.
--   F. RPC admin: admin_simpan_lokasi, admin_daftar_lokasi.
--
-- Catatan keamanan:
--   - Tabel proyek_kode_akses tidak diberi grant ke anon/authenticated dan
--     RLS aktif tanpa policy, jadi hash tidak bisa dibaca lewat PostgREST.
--   - Semua RPC PJ adalah SECURITY DEFINER dan hanya menerima (lokasi, kode).
--     Tidak ada akses tabel langsung untuk peran anon.
--   - Belum ada pembatasan percobaan kode (throttle). Kode minimal 6 karakter
--     dan dirotasi lewat admin_simpan_lokasi.
--   - pgcrypto di server pustaka5 terpasang di schema `extensions` (bukan
--     public), jadi seluruh fungsi di sini memakai
--     `SET search_path = public, extensions`; tanpa itu crypt()/gen_salt()
--     tidak ditemukan saat RPC dijalankan.
--
-- Jalankan setelah fase30. Uji dulu di cluster sementara (lihat
-- references/uji-migrasi-postgres.md).
-- =====================================================================

BEGIN;

-- -----------------------------------------------------
-- A. KOLOM LOKASI PROYEK
-- -----------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

ALTER TABLE public.proyek ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.proyek ADD COLUMN IF NOT EXISTS pj_nama text;

-- Slug lama diisi dari nama agar tautan PJ langsung bisa dipakai.
UPDATE public.proyek
   SET slug = trim(both '-' from lower(regexp_replace(coalesce(slug, nama), '[^a-zA-Z0-9]+', '-', 'g')))
 WHERE slug IS NULL OR trim(slug) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_proyek_slug_unik ON public.proyek (lower(slug));

-- -----------------------------------------------------
-- B. KODE AKSES PER LOKASI (RAHASIA)
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proyek_kode_akses (
    proyek_id        uuid PRIMARY KEY REFERENCES public.proyek(id) ON DELETE CASCADE,
    kode_akses_hash  text NOT NULL,
    diperbarui_pada  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.proyek_kode_akses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.proyek_kode_akses FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------
-- C. SESI: TAMBAH 'Malam'
-- -----------------------------------------------------
ALTER TABLE public.absen_relawan_tetap
    DROP CONSTRAINT IF EXISTS absen_tetap_sesi_check;
ALTER TABLE public.absen_relawan_tetap
    ADD CONSTRAINT absen_tetap_sesi_check
    CHECK (sesi IN ('Pagi', 'Siang', 'Malam'));

-- -----------------------------------------------------
-- C2. TRIGGER updated_at YANG SALAH PASANG
-- -----------------------------------------------------
-- Di pustaka5, trigger trg_absen_tetap_updated_at memakai
-- set_updated_at_fase6() yang menulis NEW.updated_at tanpa cek kolom.
-- Tabel absen_relawan_tetap hanya punya diperbarui_pada, sehingga setiap
-- UPDATE di tabel itu gagal ("record new has no field updated_at") — termasuk
-- klik absen kedua yang idempoten. Fungsi dibuat toleran: menulis kolom mana
-- pun yang memang ada di baris.
CREATE OR REPLACE FUNCTION public.set_updated_at_fase6()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF to_jsonb(NEW) ? 'updated_at' THEN
        NEW.updated_at := now();
    END IF;
    IF to_jsonb(NEW) ? 'diperbarui_pada' THEN
        NEW.diperbarui_pada := now();
    END IF;
    RETURN NEW;
END;
$$;

-- -----------------------------------------------------
-- D. SATU RELAWAN = SATU PENUGASAN TERBUKA
-- -----------------------------------------------------
-- Relawan yang sudah direkrut satu lokasi tidak boleh direbut lokasi lain.
-- Perpindahan hanya lewat persetujuan kedua PJ (fase32). Baris ganda yang
-- terlanjur terbuka ditutup lebih dulu (yang terbaru dipertahankan) supaya
-- index unik bisa dibuat tanpa menghapus riwayat.
WITH peringkat AS (
    SELECT id,
           row_number() OVER (PARTITION BY nip ORDER BY tgl_mulai DESC, id DESC) AS rn
      FROM public.relawan_penugasan
     WHERE tgl_selesai IS NULL
)
UPDATE public.relawan_penugasan rp
   SET tgl_selesai = greatest(current_date - 1, rp.tgl_mulai),
       diperbarui_pada = now()
  FROM peringkat p
 WHERE p.id = rp.id
   AND p.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_relawan_penugasan_satu_terbuka
    ON public.relawan_penugasan (nip)
 WHERE tgl_selesai IS NULL;

-- -----------------------------------------------------
-- E. RPC PJ
-- -----------------------------------------------------

-- Validasi kode akses. Dipakai internal oleh RPC lain (tidak digrant ke anon).
CREATE OR REPLACE FUNCTION public.pj_lokasi_validasi(p_lokasi text, p_kode text)
RETURNS public.proyek
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_hash   text;
BEGIN
    IF nullif(trim(p_lokasi), '') IS NULL OR nullif(trim(p_kode), '') IS NULL THEN
        RAISE EXCEPTION 'Lokasi dan kode akses wajib diisi' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_proyek
      FROM public.proyek
     WHERE aktif
       AND (lower(slug) = lower(trim(p_lokasi)) OR lower(nama) = lower(trim(p_lokasi)))
     LIMIT 1;

    IF v_proyek.id IS NULL THEN
        RAISE EXCEPTION 'Lokasi proyek tidak ditemukan atau tidak aktif' USING ERRCODE = '28000';
    END IF;

    SELECT kode_akses_hash INTO v_hash
      FROM public.proyek_kode_akses
     WHERE proyek_id = v_proyek.id;

    IF v_hash IS NULL OR crypt(trim(p_kode), v_hash) <> v_hash THEN
        RAISE EXCEPTION 'Kode akses salah' USING ERRCODE = '28000';
    END IF;

    RETURN v_proyek;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_lokasi_validasi(text, text) FROM PUBLIC, anon, authenticated;

-- Identitas lokasi untuk layar kunci PJ.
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
        'pj_nama', v_proyek.pj_nama
    );
END;
$$;

-- Daftar relawan lokasi + status absen hari itu.
CREATE OR REPLACE FUNCTION public.pj_daftar_relawan(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT current_date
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
    v_tgl date := coalesce(p_tanggal, current_date);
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

-- Satu klik masuk: catat kehadiran sesi Pagi/Malam hari ini.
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
    v_tgl date := current_date;
    v_lokasi_absen text;
    v_status text;
    v_jam_masuk time;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    IF v_sesi NOT IN ('Pagi', 'Malam') THEN
        RAISE EXCEPTION 'Sesi absen harus Pagi atau Malam';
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
        (p_nip, v_tgl, v_sesi, 'hadir', localtime(0), v_proyek.nama, v_penugasan_id)
    ON CONFLICT (nip, tanggal, sesi) DO UPDATE
       SET status = 'hadir',
           jam_masuk = coalesce(public.absen_relawan_tetap.jam_masuk, localtime(0)),
           lokasi_tugas = EXCLUDED.lokasi_tugas,
           penugasan_id = EXCLUDED.penugasan_id,
           diperbarui_pada = now()
    RETURNING status, jam_masuk INTO v_status, v_jam_masuk;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', p_nip,
        'sesi', v_sesi,
        'status', v_status,
        'jam_masuk', v_jam_masuk,
        'lokasi', v_proyek.nama,
        'tanggal', v_tgl
    );
END;
$$;

-- Batalkan salah klik (hanya absen hari ini di lokasi PJ itu sendiri).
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
       AND a.tanggal = current_date
       AND a.sesi = v_sesi
       AND a.lokasi_tugas = v_proyek.nama;
    GET DIAGNOSTICS v_jumlah = ROW_COUNT;

    RETURN jsonb_build_object('ok', true, 'dihapus', v_jumlah);
END;
$$;

-- Cari relawan tetap di master untuk direkrut. Data yang dikembalikan minimal
-- (tidak ada NIK/alamat/HP) karena halaman PJ hanya butuh nama & zona.
CREATE OR REPLACE FUNCTION public.pj_cari_master(
    p_lokasi text,
    p_kode text,
    p_q text DEFAULT NULL,
    p_limit integer DEFAULT 20
)
RETURNS TABLE (
    nip text,
    nama text,
    zona text,
    status_relawan text,
    lokasi_sekarang text,
    bisa_direkrut boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_q text := nullif(trim(coalesce(p_q, '')), '');
    v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    RETURN QUERY
    SELECT m.nip,
           m.nama,
           coalesce(m.zona_asal, ''),
           m.status_relawan,
           rb.lokasi_tugas,
           (m.status_relawan = 'tetap' AND rb.nip IS NULL)
      FROM public.master_relawan m
      LEFT JOIN LATERAL (
          SELECT rp.nip, rp.lokasi_tugas
            FROM public.relawan_penugasan rp
           WHERE rp.nip = m.nip AND rp.tgl_selesai IS NULL
           ORDER BY rp.tgl_mulai DESC
           LIMIT 1
      ) rb ON true
     WHERE m.status_relawan = 'tetap'
       AND (v_q IS NULL OR m.nip ILIKE '%' || v_q || '%' OR m.nama ILIKE '%' || v_q || '%')
     ORDER BY (rb.nip IS NULL) DESC, m.nama
     LIMIT v_limit;
END;
$$;

-- Rekrut relawan tetap dari master ke lokasi PJ ini.
CREATE OR REPLACE FUNCTION public.pj_rekrut(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_tgl_mulai date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_relawan public.master_relawan;
    v_lokasi_lain text;
    v_tgl date := coalesce(p_tgl_mulai, current_date);
    v_id bigint;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    SELECT * INTO v_relawan FROM public.master_relawan WHERE nip = p_nip;
    IF v_relawan.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ada di master data', p_nip;
    END IF;
    IF v_relawan.status_relawan <> 'tetap' THEN
        RAISE EXCEPTION 'Hanya relawan tetap yang bisa direkrut ke lokasi proyek';
    END IF;

    SELECT rp.lokasi_tugas INTO v_lokasi_lain
      FROM public.relawan_penugasan rp
     WHERE rp.nip = p_nip AND rp.tgl_selesai IS NULL
     LIMIT 1;

    IF v_lokasi_lain = v_proyek.nama THEN
        RETURN jsonb_build_object('ok', true, 'sudah_ada', true, 'lokasi', v_proyek.nama);
    END IF;
    IF v_lokasi_lain IS NOT NULL THEN
        RAISE EXCEPTION 'Relawan sudah terdaftar di lokasi %; perpindahan harus lewat persetujuan kedua PJ', v_lokasi_lain;
    END IF;

    INSERT INTO public.relawan_penugasan
        (nip, lokasi_tugas, pj_proyek, kategori_tugas, sumber_penetapan, tgl_mulai)
    VALUES
        (p_nip, v_proyek.nama, v_proyek.pj_nama, coalesce(v_relawan.kategori_tugas, 'penugasan'), 'penugasan', v_tgl)
    RETURNING id INTO v_id;

    UPDATE public.master_relawan
       SET lokasi_tugas = v_proyek.nama,
           pj_proyek = v_proyek.pj_nama,
           tgl_mulai_tugas = least(coalesce(tgl_mulai_tugas, v_tgl), v_tgl),
           tgl_selesai_tugas = NULL
     WHERE nip = p_nip;

    RETURN jsonb_build_object('ok', true, 'penugasan_id', v_id, 'lokasi', v_proyek.nama, 'nip', p_nip);
END;
$$;

-- Lepas relawan dari lokasi PJ ini (penugasan ditutup, riwayat absen tetap).
CREATE OR REPLACE FUNCTION public.pj_lepas(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_catatan text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_jumlah integer;
    v_mulai date;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    SELECT rp.tgl_mulai INTO v_mulai
      FROM public.relawan_penugasan rp
     WHERE rp.nip = p_nip
       AND rp.lokasi_tugas = v_proyek.nama
       AND rp.tgl_selesai IS NULL;

    IF v_mulai IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak sedang terdaftar di lokasi %', p_nip, v_proyek.nama;
    END IF;

    IF v_mulai >= current_date THEN
        -- Penugasan yang belum punya riwayat (mulai hari ini / akan datang)
        -- dihapus. Absen yang sudah tercatat tetap ada; penugasan_id menjadi NULL.
        DELETE FROM public.relawan_penugasan rp
         WHERE rp.nip = p_nip
           AND rp.lokasi_tugas = v_proyek.nama
           AND rp.tgl_selesai IS NULL;
    ELSE
        UPDATE public.relawan_penugasan rp
           SET tgl_selesai = current_date - 1,
               catatan = coalesce(nullif(trim(p_catatan), ''), rp.catatan),
               diperbarui_pada = now()
         WHERE rp.nip = p_nip
           AND rp.lokasi_tugas = v_proyek.nama
           AND rp.tgl_selesai IS NULL;
    END IF;
    GET DIAGNOSTICS v_jumlah = ROW_COUNT;

    RETURN jsonb_build_object('ok', true, 'dilepas', v_jumlah, 'lokasi', v_proyek.nama);
END;
$$;

-- -----------------------------------------------------
-- F. RPC ADMIN (SETEL LOKASI + KODE AKSES)
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_simpan_lokasi(
    p_id uuid DEFAULT NULL,
    p_nama text DEFAULT NULL,
    p_pj_nama text DEFAULT NULL,
    p_kode text DEFAULT NULL,
    p_aktif boolean DEFAULT true,
    p_slug text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_nama text := nullif(trim(p_nama), '');
    v_slug text;
    v_kode text := nullif(trim(p_kode), '');
    v_id uuid := p_id;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh menyetel lokasi dan kode akses';
    END IF;

    IF v_kode IS NOT NULL AND char_length(v_kode) < 6 THEN
        RAISE EXCEPTION 'Kode akses minimal 6 karakter';
    END IF;

    IF v_id IS NULL THEN
        IF v_nama IS NULL THEN
            RAISE EXCEPTION 'Nama lokasi wajib diisi';
        END IF;
        IF v_kode IS NULL THEN
            RAISE EXCEPTION 'Kode akses wajib diisi untuk lokasi baru';
        END IF;

        v_slug := trim(both '-' from lower(regexp_replace(coalesce(nullif(trim(p_slug), ''), v_nama), '[^a-zA-Z0-9]+', '-', 'g')));

        INSERT INTO public.proyek (nama, aktif, slug, pj_nama)
        VALUES (v_nama, coalesce(p_aktif, true), v_slug, nullif(trim(p_pj_nama), ''))
        RETURNING id INTO v_id;

        INSERT INTO public.proyek_kode_akses (proyek_id, kode_akses_hash)
        VALUES (v_id, crypt(v_kode, gen_salt('bf', 10)));

        RETURN jsonb_build_object('ok', true, 'id', v_id, 'slug', v_slug, 'baru', true);
    END IF;

    UPDATE public.proyek
       SET nama = coalesce(v_nama, nama),
           pj_nama = coalesce(nullif(trim(p_pj_nama), ''), pj_nama),
           aktif = coalesce(p_aktif, aktif),
           slug = coalesce(
               nullif(trim(p_slug), ''),
               nullif(trim(both '-' from lower(regexp_replace(coalesce(v_nama, nama), '[^a-zA-Z0-9]+', '-', 'g'))), ''),
               slug
           )
     WHERE id = v_id
     RETURNING slug INTO v_slug;

    IF v_slug IS NULL THEN
        RAISE EXCEPTION 'Lokasi proyek tidak ditemukan';
    END IF;

    IF v_kode IS NOT NULL THEN
        INSERT INTO public.proyek_kode_akses (proyek_id, kode_akses_hash, diperbarui_pada)
        VALUES (v_id, crypt(v_kode, gen_salt('bf', 10)), now())
        ON CONFLICT (proyek_id) DO UPDATE
           SET kode_akses_hash = EXCLUDED.kode_akses_hash,
               diperbarui_pada = now();
    END IF;

    RETURN jsonb_build_object('ok', true, 'id', v_id, 'slug', v_slug, 'baru', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_daftar_lokasi()
RETURNS TABLE (
    id uuid,
    nama text,
    slug text,
    pj_nama text,
    aktif boolean,
    ada_kode boolean,
    kode_diperbarui timestamptz,
    jumlah_relawan bigint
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
             WHERE rp.lokasi_tugas = p.nama AND rp.tgl_selesai IS NULL)
      FROM public.proyek p
      LEFT JOIN public.proyek_kode_akses ka ON ka.proyek_id = p.id
     ORDER BY p.nama;
END;
$$;

-- -----------------------------------------------------
-- G. GRANT
-- -----------------------------------------------------
REVOKE ALL ON FUNCTION public.pj_identitas(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_daftar_relawan(text, text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_absen(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_hapus_absen(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_cari_master(text, text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_rekrut(text, text, text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pj_lepas(text, text, text, text) FROM PUBLIC;

-- Halaman PJ memakai anon key tanpa sesi login: akses hanya lewat RPC berkode.
GRANT EXECUTE ON FUNCTION public.pj_identitas(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_daftar_relawan(text, text, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_absen(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_hapus_absen(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_cari_master(text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_rekrut(text, text, text, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_lepas(text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------
-- H. RPC ADMIN: HAPUS PERMANEN LOKASI
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_hapus_lokasi(
    p_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_nama text;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh menghapus lokasi permanen';
    END IF;

    SELECT nama INTO v_nama FROM public.proyek WHERE id = p_id;
    IF v_nama IS NULL THEN
        RAISE EXCEPTION 'Lokasi proyek tidak ditemukan';
    END IF;

    DELETE FROM public.proyek_kode_akses WHERE proyek_id = p_id;
    DELETE FROM public.proyek WHERE id = p_id;

    RETURN jsonb_build_object('ok', true, 'id', p_id, 'nama', v_nama, 'dihapus', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_hapus_lokasi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_hapus_lokasi(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_simpan_lokasi(uuid, text, text, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_simpan_lokasi(uuid, text, text, text, boolean, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_daftar_lokasi() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_daftar_lokasi() TO authenticated;

-- -----------------------------------------------------
-- H. CEK HASIL
-- -----------------------------------------------------
SELECT column_name, data_type
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'proyek'
   AND column_name IN ('slug', 'pj_nama')
 ORDER BY column_name;

SELECT conname, pg_get_constraintdef(oid) AS definisi
  FROM pg_constraint
 WHERE conrelid = 'public.absen_relawan_tetap'::regclass
   AND conname = 'absen_tetap_sesi_check';

SELECT indexname FROM pg_indexes
 WHERE schemaname = 'public'
   AND indexname IN ('idx_proyek_slug_unik', 'idx_relawan_penugasan_satu_terbuka');

COMMIT;

NOTIFY pgrst, 'reload schema';
