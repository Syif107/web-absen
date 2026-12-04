-- ============================================================
-- Verifikasi rilis fase26 -> fase29 (read-only).
-- Jalankan SETELAH migrasi, dengan ON_ERROR_STOP=1:
--   docker compose exec -T db psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < deploy/scripts/verifikasi-rilis-fase26-29.sql
--
-- Blok "HARUS" akan melempar exception bila tidak terpenuhi, sehingga
-- skrip rilis berhenti dengan status bukan 0.
-- ============================================================

\pset pager off
\echo '=== 1. Identitas database ==='
SELECT current_database() AS database, current_user AS pengguna, now() AS waktu;

\echo ''
\echo '=== 2. Kolom master_relawan (HARUS semua ada) ==='
WITH harap(kolom) AS (
    VALUES ('nik'), ('alamat'), ('no_hp'), ('tgl_lahir'), ('jenis_kelamin'),
           ('pendidikan'), ('keterampilan'), ('catatan_identitas'),
           ('status_pendaftaran'), ('no_kta'), ('foto_url'), ('foto_path')
)
SELECT h.kolom,
       CASE WHEN c.column_name IS NULL THEN 'HILANG' ELSE 'OK' END AS status
FROM harap h
LEFT JOIN information_schema.columns c
       ON c.table_schema = 'public' AND c.table_name = 'master_relawan' AND c.column_name = h.kolom
ORDER BY h.kolom;

DO $$
DECLARE v_hilang text;
BEGIN
    SELECT string_agg(kolom, ', ') INTO v_hilang
    FROM (VALUES ('nik'), ('alamat'), ('no_hp'), ('tgl_lahir'), ('jenis_kelamin'),
                 ('pendidikan'), ('keterampilan'), ('catatan_identitas'),
                 ('status_pendaftaran'), ('no_kta'), ('foto_url'), ('foto_path')) h(kolom)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = 'master_relawan' AND c.column_name = h.kolom
    );
    IF v_hilang IS NOT NULL THEN
        RAISE EXCEPTION 'Kolom master_relawan belum lengkap: %', v_hilang;
    END IF;
END $$;

\echo ''
\echo '=== 3. View master v4 (HARUS memuat kolom daftar ulang + zona) ==='
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'v_personel_terpadu_v4'
  AND column_name IN ('status_pendaftaran', 'no_kta', 'foto_url', 'foto_path',
                      'zona_label', 'penugasan_lokasi', 'penugasan_mulai')
ORDER BY column_name;

DO $$
DECLARE v_hilang text;
BEGIN
    SELECT string_agg(kolom, ', ') INTO v_hilang
    FROM (VALUES ('status_pendaftaran'), ('no_kta'), ('foto_url'), ('foto_path'),
                 ('zona_label'), ('penugasan_lokasi'), ('penugasan_mulai')) h(kolom)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = 'v_personel_terpadu_v4' AND c.column_name = h.kolom
    );
    IF v_hilang IS NOT NULL THEN
        RAISE EXCEPTION 'v_personel_terpadu_v4 belum lengkap: %', v_hilang;
    END IF;
END $$;

\echo ''
\echo '=== 4. Fungsi wajib + hak akses ==='
SELECT p.proname AS fungsi,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS boleh_authenticated,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS boleh_anon
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('simpan_personel_v4', 'simpan_personel_v5', 'impor_daftar_ulang',
                    'wilayah_personel_terpadu', 'fase17_admin')
ORDER BY p.proname;

DO $$
BEGIN
    IF to_regprocedure('public.impor_daftar_ulang(jsonb)') IS NULL THEN
        RAISE EXCEPTION 'RPC impor_daftar_ulang(jsonb) tidak ada';
    END IF;
    IF to_regprocedure('public.simpan_personel_v5(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,date,date,text,text,text,boolean,text,text,text,date,text,text,text,text)') IS NULL THEN
        RAISE EXCEPTION 'RPC simpan_personel_v5 tidak ada';
    END IF;
    IF has_function_privilege('anon', 'public.impor_daftar_ulang(jsonb)', 'EXECUTE') THEN
        RAISE EXCEPTION 'anon tidak boleh EXECUTE impor_daftar_ulang';
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.impor_daftar_ulang(jsonb)', 'EXECUTE') THEN
        RAISE EXCEPTION 'authenticated harus boleh EXECUTE impor_daftar_ulang';
    END IF;
END $$;

\echo ''
\echo '=== 5. Constraint zona & kategori (HARUS memuat nilai pusat) ==='
SELECT conname, pg_get_constraintdef(oid) AS definisi
FROM pg_constraint
WHERE conrelid = 'public.master_relawan'::regclass
  AND conname IN ('master_relawan_zona_asal_check', 'master_relawan_kategori_wilayah_check')
ORDER BY conname;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.master_relawan'::regclass
          AND conname = 'master_relawan_zona_asal_check'
          AND pg_get_constraintdef(oid) LIKE '%zona_pusat_otonom%'
    ) THEN
        RAISE EXCEPTION 'CHECK zona_asal belum menerima zona_pusat_otonom';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.master_relawan'::regclass
          AND conname = 'master_relawan_kategori_wilayah_check'
          AND pg_get_constraintdef(oid) LIKE '%pusat_otonom%'
    ) THEN
        RAISE EXCEPTION 'CHECK kategori_wilayah belum menerima pusat_otonom';
    END IF;
END $$;

\echo ''
\echo '=== 6. Resolver wilayah (HARUS menghormati zona pusat) ==='
DO $$
DECLARE v_def text;
BEGIN
    v_def := pg_get_functiondef('public.wilayah_personel_terpadu(text,text,text,text)'::regprocedure);
    IF v_def NOT LIKE '%zona_pusat_otonom%' OR v_def NOT LIKE '%pusat_otonom%' THEN
        RAISE EXCEPTION 'wilayah_personel_terpadu belum memuat short-circuit zona pusat (fase29)';
    END IF;
END $$;
SELECT 'resolver memuat short-circuit zona pusat' AS status;

\echo ''
\echo '=== 6b. Simpan ulang absensi (fase30) ==='
DO $$
DECLARE v_komentar text; v_def text;
BEGIN
    IF to_regprocedure('public.insert_absensi_batch(jsonb,boolean,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'insert_absensi_batch(jsonb,boolean,jsonb) tidak ada';
    END IF;
    v_komentar := obj_description('public.insert_absensi_batch(jsonb,boolean,jsonb)'::regprocedure, 'pg_proc');
    IF coalesce(v_komentar, '') NOT LIKE 'fase30%' THEN
        RAISE EXCEPTION 'insert_absensi_batch belum versi fase30 (komentar: %)', coalesce(v_komentar, '-');
    END IF;
    v_def := pg_get_functiondef('public.insert_absensi_batch(jsonb,boolean,jsonb)'::regprocedure);
    IF v_def NOT LIKE '%INSERT INTO public.log_absensi%ON CONFLICT DO NOTHING%' THEN
        RAISE EXCEPTION 'insert_absensi_batch belum memakai ON CONFLICT DO NOTHING pada log_absensi';
    END IF;
    IF has_function_privilege('anon', 'public.insert_absensi_batch(jsonb,boolean,jsonb)', 'EXECUTE') THEN
        RAISE EXCEPTION 'anon tidak boleh EXECUTE insert_absensi_batch';
    END IF;
END $$;
SELECT 'insert_absensi_batch aman untuk simpan ulang' AS status;

\echo ''
\echo '=== 7. View security_invoker ==='
SELECT c.relname,
       coalesce(array_to_string(c.reloptions, ','), '-') AS opsi
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('v_personel_terpadu_v3', 'v_personel_terpadu_v4')
ORDER BY c.relname;

\echo ''
\echo '=== 8. Jumlah data ==='
SELECT 'master_relawan' AS objek, count(*) AS baris FROM public.master_relawan
UNION ALL SELECT 'relawan_penugasan', count(*) FROM public.relawan_penugasan
UNION ALL SELECT 'log_absensi', count(*) FROM public.log_absensi
UNION ALL SELECT 'status_daftar_ulang', count(*) FROM public.master_relawan WHERE status_pendaftaran = 'daftar_ulang'
UNION ALL SELECT 'zona_pusat_otonom', count(*) FROM public.master_relawan WHERE zona_asal = 'zona_pusat_otonom'
ORDER BY 1;

\echo ''
\echo '=== 9. Konsistensi data (HARUS 0 baris) ==='
SELECT nip, nama, zona_asal, kategori_wilayah
FROM public.master_relawan
WHERE (zona_asal = 'zona_pusat_otonom' AND kategori_wilayah IS DISTINCT FROM 'pusat_otonom')
   OR (zona_asal <> 'zona_pusat_otonom' AND kategori_wilayah = 'pusat_otonom')
LIMIT 20;

DO $$
DECLARE v_n integer;
BEGIN
    SELECT count(*) INTO v_n
    FROM public.master_relawan
    WHERE (zona_asal = 'zona_pusat_otonom' AND kategori_wilayah IS DISTINCT FROM 'pusat_otonom')
       OR (zona_asal <> 'zona_pusat_otonom' AND kategori_wilayah = 'pusat_otonom');
    IF v_n > 0 THEN
        RAISE EXCEPTION 'Ada % baris dengan zona pusat dan kategori tidak konsisten', v_n;
    END IF;
END $$;

\echo ''
\echo '=== 10. Pendaftar tanpa KTA (informasi, bukan kegagalan) ==='
SELECT count(*) AS pendaftar_tanpa_kta
FROM public.master_relawan
WHERE status_pendaftaran = 'daftar_ulang' AND (no_kta IS NULL OR btrim(no_kta) = '');

\echo ''
\echo '=== SELESAI: semua pemeriksaan wajib lulus ==='
