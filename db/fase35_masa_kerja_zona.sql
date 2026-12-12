-- =====================================================================
-- FASE 35: MASA KERJA RELAWAN OLEH KETUA ZONA
-- =====================================================================
-- Latar:
--   Relawan tetap keluar dari formulir pendaftaran dan masuk master data.
--   Ketua zona lalu mengisi masa kerja (tanggal mulai & selesai) lewat
--   tautan berkode milik zonanya. Lokasi proyek TIDAK diisi di sini; lokasi
--   ditentukan PJ saat merekrut (fase36).
--
-- Isi migrasi:
--   A. Tabel kode akses zona (hash bcrypt, tanpa grant tabel).
--   B. Tabel masa kerja per relawan (satu baris per nip).
--   C. RPC zona (dipanggil tanpa login, divalidasi kode sendiri):
--      zona_masuk, zona_daftar_relawan, zona_simpan_masa_kerja.
--   D. RPC admin: admin_daftar_zona, admin_simpan_zona, admin_hapus_zona.
--
-- Keamanan:
--   - zona_kode_akses & relawan_masa_kerja: RLS aktif tanpa policy, tanpa
--     grant ke anon/authenticated. Semua akses lewat RPC SECURITY DEFINER.
--   - Kode yang dipakai dua zona ditolak, bukan dipilih salah satu.
--   - pgcrypto di server pustaka5 ada di schema `extensions`.
--
-- Jalankan setelah fase34. Uji dulu di cluster sementara
-- (references/uji-migrasi-postgres.md), jangan langsung ke database target.
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- -----------------------------------------------------
-- A. KODE AKSES ZONA (RAHASIA)
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.zona_kode_akses (
    zona             text PRIMARY KEY,
    kode_akses_hash  text NOT NULL,
    diperbarui_pada  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT zona_kode_akses_zona_check CHECK (zona IN (
        'zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom'
    ))
);

ALTER TABLE public.zona_kode_akses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.zona_kode_akses FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------
-- B. MASA KERJA PER RELAWAN
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.relawan_masa_kerja (
    nip              text PRIMARY KEY
                     REFERENCES public.master_relawan (nip)
                     ON UPDATE CASCADE ON DELETE CASCADE,
    zona             text NOT NULL,
    tgl_mulai        date NOT NULL,
    tgl_selesai      date NOT NULL,
    ditetapkan_pada  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT relawan_masa_kerja_zona_check CHECK (zona IN (
        'zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom'
    )),
    CONSTRAINT relawan_masa_kerja_rentang CHECK (tgl_selesai >= tgl_mulai),
    CONSTRAINT relawan_masa_kerja_maksimal CHECK (tgl_selesai <= tgl_mulai + 366)
);

CREATE INDEX IF NOT EXISTS idx_masa_kerja_zona_tanggal
    ON public.relawan_masa_kerja (zona, tgl_mulai, tgl_selesai);

ALTER TABLE public.relawan_masa_kerja ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.relawan_masa_kerja FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------
-- C. LABEL ZONA
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.label_zona(p_zona text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE p_zona
        WHEN 'zona_1' THEN 'Zona 1'
        WHEN 'zona_2' THEN 'Zona 2'
        WHEN 'zona_3' THEN 'Zona 3'
        WHEN 'zona_4' THEN 'Zona 4'
        WHEN 'zona_pusat_otonom' THEN 'Pusat / Otonom'
        ELSE coalesce(p_zona, '-')
    END
$$;

REVOKE ALL ON FUNCTION public.label_zona(text) FROM PUBLIC;

-- -----------------------------------------------------
-- D. MASUK PAKAI KODE ZONA SAJA
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.zona_masuk(p_kode text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_kode   text := nullif(trim(p_kode), '');
    v_rec    record;
    v_jumlah integer := 0;
    v_hasil  jsonb;
BEGIN
    IF v_kode IS NULL THEN
        RAISE EXCEPTION 'Kode akses wajib diisi' USING ERRCODE = '28000';
    END IF;

    FOR v_rec IN SELECT z.zona, z.kode_akses_hash FROM public.zona_kode_akses z LOOP
        IF crypt(v_kode, v_rec.kode_akses_hash) = v_rec.kode_akses_hash THEN
            v_jumlah := v_jumlah + 1;
            v_hasil := jsonb_build_object(
                'ok', true,
                'zona', v_rec.zona,
                'label', public.label_zona(v_rec.zona),
                'server_tanggal', to_char(public.tanggal_jakarta(), 'YYYY-MM-DD'),
                'server_jam', to_char(public.jam_jakarta(), 'HH24:MI')
            );
        END IF;
    END LOOP;

    IF v_jumlah = 0 THEN
        RAISE EXCEPTION 'Kode akses tidak dikenali' USING ERRCODE = '28000';
    END IF;
    IF v_jumlah > 1 THEN
        RAISE EXCEPTION 'Kode akses dipakai lebih dari satu zona; minta admin mengganti'
            USING ERRCODE = '28000';
    END IF;

    RETURN v_hasil;
END;
$$;

REVOKE ALL ON FUNCTION public.zona_masuk(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zona_masuk(text) TO anon, authenticated;

-- -----------------------------------------------------
-- E. DAFTAR RELAWAN TETAP DI ZONA ITU
-- -----------------------------------------------------
-- Data yang dikembalikan minimal (tanpa NIK/HP/alamat). Masa kerja yang
-- belum diisi tetap tampil dengan status 'belum' supaya ketua zona bisa
-- mengisinya pada baris yang sama.
CREATE OR REPLACE FUNCTION public.zona_daftar_relawan(
    p_kode text,
    p_q    text DEFAULT NULL
)
RETURNS TABLE (
    nip                text,
    nama               text,
    zona               text,
    tgl_mulai          date,
    tgl_selesai        date,
    status_masa_kerja  text,
    lokasi_sekarang    text,
    pj_proyek          text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona text := (public.zona_masuk(p_kode))->>'zona';
    v_tgl  date := public.tanggal_jakarta();
    v_q    text := nullif(trim(coalesce(p_q, '')), '');
BEGIN
    RETURN QUERY
    SELECT m.nip,
           m.nama,
           coalesce(m.zona_asal, ''),
           mk.tgl_mulai,
           mk.tgl_selesai,
           CASE
               WHEN mk.nip IS NULL         THEN 'belum'
               WHEN v_tgl < mk.tgl_mulai   THEN 'akan_datang'
               WHEN v_tgl > mk.tgl_selesai THEN 'berakhir'
               ELSE 'aktif'
           END,
           rp.lokasi_tugas,
           rp.pj_proyek
      FROM public.master_relawan m
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
      LEFT JOIN LATERAL (
          SELECT x.lokasi_tugas, x.pj_proyek
            FROM public.relawan_penugasan x
           WHERE x.nip = m.nip AND x.tgl_selesai IS NULL
           ORDER BY x.tgl_mulai DESC
           LIMIT 1
      ) rp ON true
     WHERE m.status_relawan = 'tetap'
       AND m.zona_asal = v_zona
       AND (v_q IS NULL OR m.nip ILIKE '%' || v_q || '%' OR m.nama ILIKE '%' || v_q || '%')
     ORDER BY (mk.nip IS NULL) DESC, m.nama
     LIMIT 300;
END;
$$;

REVOKE ALL ON FUNCTION public.zona_daftar_relawan(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zona_daftar_relawan(text, text) TO anon, authenticated;

-- -----------------------------------------------------
-- F. ISI / UBAH MASA KERJA
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.zona_simpan_masa_kerja(
    p_kode        text,
    p_nip         text,
    p_tgl_mulai   date,
    p_tgl_selesai date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona  text := (public.zona_masuk(p_kode))->>'zona';
    v_rel   public.master_relawan;
    v_tgl   date := public.tanggal_jakarta();
    v_hasil public.relawan_masa_kerja;
BEGIN
    IF nullif(trim(coalesce(p_nip, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Relawan wajib dipilih';
    END IF;
    IF p_tgl_mulai IS NULL OR p_tgl_selesai IS NULL THEN
        RAISE EXCEPTION 'Tanggal mulai dan tanggal selesai wajib diisi';
    END IF;
    IF p_tgl_selesai < p_tgl_mulai THEN
        RAISE EXCEPTION 'Tanggal selesai tidak boleh sebelum tanggal mulai';
    END IF;
    IF p_tgl_selesai > p_tgl_mulai + 366 THEN
        RAISE EXCEPTION 'Masa kerja maksimal 366 hari';
    END IF;

    SELECT * INTO v_rel FROM public.master_relawan WHERE nip = trim(p_nip);
    IF v_rel.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ada di master data', p_nip;
    END IF;
    IF v_rel.status_relawan <> 'tetap' THEN
        RAISE EXCEPTION 'Hanya relawan tetap yang punya masa kerja';
    END IF;
    IF coalesce(v_rel.zona_asal, '') <> v_zona THEN
        RAISE EXCEPTION 'Relawan % bukan anggota %', v_rel.nama, public.label_zona(v_zona);
    END IF;

    INSERT INTO public.relawan_masa_kerja AS mk (nip, zona, tgl_mulai, tgl_selesai)
    VALUES (trim(p_nip), v_zona, p_tgl_mulai, p_tgl_selesai)
    ON CONFLICT (nip) DO UPDATE
       SET zona = EXCLUDED.zona,
           tgl_mulai = EXCLUDED.tgl_mulai,
           tgl_selesai = EXCLUDED.tgl_selesai,
           ditetapkan_pada = now()
    RETURNING * INTO v_hasil;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_hasil.nip,
        'nama', v_rel.nama,
        'tgl_mulai', to_char(v_hasil.tgl_mulai, 'YYYY-MM-DD'),
        'tgl_selesai', to_char(v_hasil.tgl_selesai, 'YYYY-MM-DD'),
        'status', CASE
            WHEN v_tgl < v_hasil.tgl_mulai   THEN 'akan_datang'
            WHEN v_tgl > v_hasil.tgl_selesai THEN 'berakhir'
            ELSE 'aktif'
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.zona_simpan_masa_kerja(text, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zona_simpan_masa_kerja(text, text, date, date)
    TO anon, authenticated;

-- -----------------------------------------------------
-- G. RPC ADMIN: KELOLA KODE ZONA
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_daftar_zona()
RETURNS TABLE (zona text, label text, ada_kode boolean, diperbarui_pada timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh mengelola kode zona' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT v.zona,
           public.label_zona(v.zona),
           (zk.zona IS NOT NULL),
           zk.diperbarui_pada
      FROM (VALUES ('zona_1'), ('zona_2'), ('zona_3'), ('zona_4'), ('zona_pusat_otonom')) AS v(zona)
      LEFT JOIN public.zona_kode_akses zk ON zk.zona = v.zona
     ORDER BY v.zona;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_daftar_zona() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_daftar_zona() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_simpan_zona(p_zona text, p_kode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona text := nullif(trim(p_zona), '');
    v_kode text := nullif(trim(p_kode), '');
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh mengelola kode zona' USING ERRCODE = '42501';
    END IF;
    IF v_zona IS NULL OR v_zona NOT IN
       ('zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom') THEN
        RAISE EXCEPTION 'Zona tidak dikenali';
    END IF;
    IF v_kode IS NULL OR char_length(v_kode) < 6 THEN
        RAISE EXCEPTION 'Kode akses minimal 6 karakter';
    END IF;

    INSERT INTO public.zona_kode_akses AS zk (zona, kode_akses_hash, diperbarui_pada)
    VALUES (v_zona, crypt(v_kode, gen_salt('bf', 10)), now())
    ON CONFLICT (zona) DO UPDATE
       SET kode_akses_hash = EXCLUDED.kode_akses_hash,
           diperbarui_pada = now();

    RETURN jsonb_build_object('ok', true, 'zona', v_zona);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_simpan_zona(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_simpan_zona(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_hapus_zona(p_zona text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_jumlah integer;
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh mengelola kode zona' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.zona_kode_akses WHERE zona = trim(p_zona);
    GET DIAGNOSTICS v_jumlah = ROW_COUNT;

    RETURN jsonb_build_object('ok', true, 'dihapus', v_jumlah);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_hapus_zona(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_hapus_zona(text) TO authenticated;

COMMIT;
