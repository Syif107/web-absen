-- =====================================================================
-- FASE 36: PJ BEKERJA DENGAN MASA KERJA "BOLEH MENYUSUL"
-- =====================================================================
-- Latar:
--   Keputusan owner 12 Des 2026 (K3): relawan tetap boleh direkrut dan
--   diabsen PJ walaupun ketua zona belum mengisi masa kerja. Masa kerja
--   adalah kelengkapan administrasi, bukan gerbang operasional — relawan
--   sudah terlanjur datang ke lokasi, tidak boleh tertahan.
--   Karena itu fase ini TIDAK membuat trigger penolak absen. Sebagai
--   gantinya ketidaklengkapan ditandai dan dikumpulkan untuk tindak lanjut.
--
-- Isi migrasi:
--   A. pj_cari_master  : tampilkan status masa kerja; bisa_direkrut tidak
--                        lagi mensyaratkan masa kerja.
--   B. pj_rekrut       : tidak menolak tanpa masa kerja; balasan memuat
--                        masa_kerja_menyusul.
--   C. pj_daftar_relawan: LEFT JOIN masa kerja + status_masa_kerja;
--                        relawan bermasa kerja "belum/berakhir" tetap tampil.
--   D. RPC admin_absen_tetap_tanpa_masa_kerja: daftar tindak lanjut admin.
--
-- Keamanan:
--   - Semua fungsi SECURITY DEFINER + validasi kode lokasi sendiri.
--   - RPC tindak lanjut memeriksa public.fase17_admin(); grant hanya
--     authenticated, anon tidak boleh memanggil.
--
-- Jalankan setelah fase35. Uji dulu di cluster sementara
-- (references/uji-migrasi-postgres.md), jangan langsung ke database target.
-- =====================================================================

BEGIN;

-- -----------------------------------------------------
-- A. CARI MASTER: STATUS MASA KERJA TERLIHAT
-- -----------------------------------------------------
-- Return type berubah (tambah 3 kolom) -> wajib DROP, bukan REPLACE.
DROP FUNCTION IF EXISTS public.pj_cari_master(text, text, text, integer);

CREATE OR REPLACE FUNCTION public.pj_cari_master(
    p_lokasi text,
    p_kode text,
    p_q text DEFAULT NULL,
    p_limit integer DEFAULT 25
)
RETURNS TABLE (
    nip text,
    nama text,
    zona text,
    status_relawan text,
    lokasi_sekarang text,
    masa_kerja_mulai date,
    masa_kerja_selesai date,
    status_masa_kerja text,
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
    v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
    v_tgl date := public.tanggal_jakarta();
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    RETURN QUERY
    SELECT m.nip,
           m.nama,
           coalesce(m.zona_asal, ''),
           m.status_relawan,
           rb.lokasi_tugas,
           mk.tgl_mulai,
           mk.tgl_selesai,
           CASE
               WHEN mk.nip IS NULL         THEN 'belum'
               WHEN v_tgl < mk.tgl_mulai   THEN 'akan_datang'
               WHEN v_tgl > mk.tgl_selesai THEN 'berakhir'
               ELSE 'aktif'
           END,
           -- Masa kerja TIDAK menjadi syarat (K3); hanya penugasan terbuka.
           (m.status_relawan = 'tetap' AND rb.nip IS NULL)
      FROM public.master_relawan m
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = m.nip
      LEFT JOIN LATERAL (
          SELECT rp.nip, rp.lokasi_tugas
            FROM public.relawan_penugasan rp
           WHERE rp.nip = m.nip AND rp.tgl_selesai IS NULL
           ORDER BY rp.tgl_mulai DESC
           LIMIT 1
      ) rb ON true
     WHERE m.status_relawan = 'tetap'
       AND (v_q IS NULL OR m.nip ILIKE '%' || v_q || '%' OR m.nama ILIKE '%' || v_q || '%')
     ORDER BY (m.status_relawan = 'tetap' AND rb.nip IS NULL) DESC,
              (CASE
                   WHEN mk.nip IS NOT NULL AND v_tgl BETWEEN mk.tgl_mulai AND mk.tgl_selesai THEN 0
                   WHEN mk.nip IS NULL THEN 1
                   ELSE 2
               END),
              m.nama
     LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.pj_cari_master(text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_cari_master(text, text, text, integer) TO anon, authenticated;

-- -----------------------------------------------------
-- B. REKRUT: TIDAK DIBLOKIR MASA KERJA
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.pj_rekrut(
    p_lokasi text,
    p_kode text,
    p_nip text,
    p_tgl_mulai date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_proyek public.proyek;
    v_relawan public.master_relawan;
    v_mk public.relawan_masa_kerja;
    v_lokasi_lain text;
    v_tgl date;
    v_id bigint;
    v_menyusul boolean;
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    SELECT * INTO v_relawan FROM public.master_relawan WHERE nip = trim(p_nip);
    IF v_relawan.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ada di master data', p_nip;
    END IF;
    IF v_relawan.status_relawan <> 'tetap' THEN
        RAISE EXCEPTION 'Hanya relawan tetap yang bisa direkrut ke lokasi proyek';
    END IF;

    SELECT * INTO v_mk FROM public.relawan_masa_kerja WHERE nip = v_relawan.nip;
    v_menyusul := v_mk.nip IS NULL;

    -- Tanpa masa kerja: mulai hari ini. Dengan masa kerja: ikuti tanggal zona
    -- supaya penugasan tidak mendahului masa kerja yang sudah ditetapkan.
    v_tgl := coalesce(p_tgl_mulai, v_mk.tgl_mulai, public.tanggal_jakarta());

    SELECT rp.lokasi_tugas INTO v_lokasi_lain
      FROM public.relawan_penugasan rp
     WHERE rp.nip = v_relawan.nip AND rp.tgl_selesai IS NULL
     LIMIT 1;

    IF v_lokasi_lain = v_proyek.nama THEN
        RETURN jsonb_build_object('ok', true, 'sudah_ada', true, 'lokasi', v_proyek.nama,
                                  'nip', v_relawan.nip, 'masa_kerja_menyusul', v_menyusul);
    END IF;
    IF v_lokasi_lain IS NOT NULL THEN
        RAISE EXCEPTION 'Relawan sudah terdaftar di lokasi %; perpindahan harus lewat persetujuan kedua PJ', v_lokasi_lain;
    END IF;

    INSERT INTO public.relawan_penugasan
        (nip, lokasi_tugas, pj_proyek, kategori_tugas, sumber_penetapan, tgl_mulai)
    VALUES
        (v_relawan.nip, v_proyek.nama, v_proyek.pj_nama,
         coalesce(v_relawan.kategori_tugas, 'penugasan'), 'penugasan', v_tgl)
    RETURNING id INTO v_id;

    UPDATE public.master_relawan
       SET lokasi_tugas = v_proyek.nama,
           pj_proyek = v_proyek.pj_nama,
           tgl_mulai_tugas = least(coalesce(tgl_mulai_tugas, v_tgl), v_tgl),
           tgl_selesai_tugas = NULL
     WHERE nip = v_relawan.nip;

    RETURN jsonb_build_object(
        'ok', true,
        'penugasan_id', v_id,
        'lokasi', v_proyek.nama,
        'nip', v_relawan.nip,
        'tgl_mulai', v_tgl,
        'masa_kerja_menyusul', v_menyusul,
        'status_masa_kerja', CASE
            WHEN v_mk.nip IS NULL THEN 'belum'
            WHEN public.tanggal_jakarta() < v_mk.tgl_mulai THEN 'akan_datang'
            WHEN public.tanggal_jakarta() > v_mk.tgl_selesai THEN 'berakhir'
            ELSE 'aktif'
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pj_rekrut(text, text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_rekrut(text, text, text, date) TO anon, authenticated;

-- -----------------------------------------------------
-- C. DAFTAR RELAWAN LOKASI: MASA KERJA MENYUSUL TETAP TAMPIL
-- -----------------------------------------------------
DROP FUNCTION IF EXISTS public.pj_daftar_relawan(text, text, date);

CREATE OR REPLACE FUNCTION public.pj_daftar_relawan(
    p_lokasi text,
    p_kode text,
    p_tanggal date DEFAULT NULL
)
RETURNS TABLE (
    nip text,
    nama text,
    zona text,
    penugasan_id bigint,
    tgl_mulai date,
    pj_proyek text,
    masa_kerja_selesai date,
    status_masa_kerja text,
    masa_kerja_menyusul boolean,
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
    v_tgl date := coalesce(p_tanggal, public.tanggal_jakarta());
BEGIN
    v_proyek := public.pj_lokasi_validasi(p_lokasi, p_kode);

    RETURN QUERY
    SELECT rp.nip,
           m.nama,
           coalesce(m.zona_asal, ''),
           rp.id,
           rp.tgl_mulai,
           rp.pj_proyek,
           mk.tgl_selesai,
           CASE
               WHEN mk.nip IS NULL         THEN 'belum'
               WHEN v_tgl < mk.tgl_mulai   THEN 'akan_datang'
               WHEN v_tgl > mk.tgl_selesai THEN 'berakhir'
               ELSE 'aktif'
           END,
           (mk.nip IS NULL OR v_tgl NOT BETWEEN mk.tgl_mulai AND mk.tgl_selesai),
           ap.status,
           ap.jam_masuk,
           am.status,
           am.jam_masuk
      FROM public.relawan_penugasan rp
      JOIN public.master_relawan m ON m.nip = rp.nip
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = rp.nip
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

REVOKE ALL ON FUNCTION public.pj_daftar_relawan(text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pj_daftar_relawan(text, text, date) TO anon, authenticated;

-- -----------------------------------------------------
-- D. TINDAK LANJUT: ABSEN TETAP TANPA MASA KERJA
-- -----------------------------------------------------
-- Satu baris per absen yang tanggalnya tidak tercakup masa kerja relawan.
-- Dipakai admin untuk menagih ketua zona; bukan penolak absen.
-- Sengaja RPC (bukan view yang diberi grant): security_invoker akan butuh
-- SELECT pada relawan_masa_kerja yang memang dicabut, sedangkan view biasa
-- membocorkan semua lokasi ke peran koordinator.
CREATE OR REPLACE FUNCTION public.admin_absen_tetap_tanpa_masa_kerja(
    p_dari date DEFAULT NULL,
    p_sampai date DEFAULT NULL
)
RETURNS TABLE (
    tanggal date,
    nip text,
    nama text,
    zona text,
    lokasi_tugas text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_sampai date := coalesce(p_sampai, public.tanggal_jakarta());
    v_dari date := coalesce(p_dari, coalesce(p_sampai, public.tanggal_jakarta()) - 30);
BEGIN
    IF NOT public.fase17_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang boleh melihat tindak lanjut masa kerja';
    END IF;
    IF v_dari > v_sampai THEN
        RAISE EXCEPTION 'Tanggal dari (%) tidak boleh setelah sampai (%)', v_dari, v_sampai;
    END IF;

    RETURN QUERY
    SELECT a.tanggal, a.nip, m.nama, coalesce(m.zona_asal, ''), a.lokasi_tugas
      FROM public.absen_relawan_tetap a
      JOIN public.master_relawan m ON m.nip = a.nip
      LEFT JOIN public.relawan_masa_kerja mk ON mk.nip = a.nip
     WHERE a.tanggal BETWEEN v_dari AND v_sampai
       AND (mk.nip IS NULL
            OR a.tanggal NOT BETWEEN mk.tgl_mulai AND mk.tgl_selesai)
     ORDER BY a.tanggal DESC, m.nama;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_absen_tetap_tanpa_masa_kerja(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_absen_tetap_tanpa_masa_kerja(date, date) TO authenticated;

-- Penunjang pencarian absen per nip + tanggal.
CREATE INDEX IF NOT EXISTS idx_absen_tetap_nip_tanggal
    ON public.absen_relawan_tetap (nip, tanggal);

COMMIT;
