-- =========================================================
-- FASE 28 — Zona Pusat/Otonom + import tanpa KTA
-- =========================================================
-- Cakupan:
--   1. zona_asal menerima nilai baru 'zona_pusat_otonom' (terpisah dari zona 1-4).
--   2. kategori_wilayah menerima nilai baru 'pusat_otonom'. Sengaja TIDAK
--      digabungkan dengan 'jombang': pusat/otonom adalah kelompok tersendiri,
--      walau kantor pusatnya berada di Jombang.
--   3. RPC impor_daftar_ulang tidak lagi mewajibkan nomor KTA/KTM. Baris tanpa
--      KTA tetap masuk dan diberi catatan 'KTA/KTM belum ada (import daftar ulang)'.
--   4. Baris yang punya KTA tetapi KTA-nya belum ada akan dicocokkan dengan
--      nama + nomor HP:
--        - baris lama belum punya KTA  -> KTA dilengkapi (tidak membuat data baru)
--        - baris lama punya KTA lain   -> dilewati, dilaporkan alasannya
--   5. Label zona di view master ikut mengenal zona_pusat_otonom.
-- Sifat: aditif. Tidak menghapus data, tidak menimpa riwayat absen/penugasan.
-- Prasyarat: fase24, fase25, fase26, fase27 sudah diterapkan.
--
-- Catatan lanjutan: fungsi merge lama (merge_relawan_manual fase10 dan
-- merge_relawan_tercatat fase13) masih memakai daftar zona/kategori lama.
-- Keduanya tidak dipakai alur import ini; bila pembersihan duplikat nanti
-- memakai jalur merge, fungsi itu perlu diperbarui di migrasi tersendiri.
--
-- Status: DRAFT — belum dijalankan di produksi.
-- =========================================================

BEGIN;

-- ---------------------------------------------------------
-- A. CONSTRAINT ZONA & KATEGORI WILAYAH
-- ---------------------------------------------------------
ALTER TABLE public.master_relawan
    DROP CONSTRAINT IF EXISTS master_relawan_zona_asal_check;

ALTER TABLE public.master_relawan
    ADD CONSTRAINT master_relawan_zona_asal_check
    CHECK (zona_asal IS NULL OR zona_asal IN (
        'zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom'
    ));

ALTER TABLE public.master_relawan
    DROP CONSTRAINT IF EXISTS master_relawan_kategori_wilayah_check;

ALTER TABLE public.master_relawan
    ADD CONSTRAINT master_relawan_kategori_wilayah_check
    CHECK (kategori_wilayah IN (
        'belum_dilengkapi', 'jombang', 'luar_jombang', 'zona_4', 'pusat_otonom'
    ));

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
    v_hp         text;
    v_existing   public.master_relawan%ROWTYPE;
    v_inserted   integer := 0;
    v_updated    integer := 0;
    v_skipped    integer := 0;
    v_tanpa_kta  integer := 0;
    v_penanda    constant text := 'KTA/KTM belum ada (import daftar ulang)';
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
        v_hp     := nullif(regexp_replace(coalesce(v_row->>'no_hp', ''), '[^0-9]', '', 'g'), '');

        IF v_nama IS NULL THEN
            v_skipped := v_skipped + 1;
            v_dilewati := v_dilewati || jsonb_build_object('nama', v_nama, 'alasan', 'nama kosong');
            CONTINUE;
        END IF;
        IF v_zona IS NOT NULL AND v_zona NOT IN ('zona_1','zona_2','zona_3','zona_4','zona_pusat_otonom') THEN
            v_skipped := v_skipped + 1;
            v_dilewati := v_dilewati || jsonb_build_object('nama', v_nama, 'alasan', 'zona tidak valid');
            CONTINUE;
        END IF;

        -- (1) Cocokkan lewat KTA/KTM lebih dulu.
        v_existing := NULL;
        IF v_no_kta IS NOT NULL THEN
            SELECT * INTO v_existing FROM public.master_relawan WHERE no_kta = v_no_kta LIMIT 1;
        END IF;

        IF v_existing.nip IS NOT NULL THEN
            UPDATE public.master_relawan SET
                nama              = upper(v_nama),
                alamat            = nullif(btrim(coalesce(v_row->>'alamat', '')), ''),
                zona_asal         = v_zona,
                asal_organisasi   = upper(nullif(btrim(coalesce(v_row->>'asal_organisasi', '')), '')),
                no_hp             = nullif(btrim(coalesce(v_row->>'no_hp', '')), ''),
                keterampilan      = nullif(btrim(coalesce(v_row->>'keterampilan', '')), ''),
                status_pendaftaran = 'daftar_ulang',
                kategori_tugas    = CASE WHEN kategori_tugas IS NULL THEN 'google_form' ELSE kategori_tugas END,
                foto_url          = nullif(btrim(coalesce(v_row->>'foto_url', '')), ''),
                foto_path         = nullif(btrim(coalesce(v_row->>'foto_path', '')), '')
            WHERE nip = v_existing.nip;
            v_updated := v_updated + 1;
            CONTINUE;
        END IF;

        -- (2) Punya KTA tapi belum terdaftar: cek nama + nomor HP agar orang
        --     yang sama dengan ejaan KTA berbeda tidak masuk dua kali.
        IF v_no_kta IS NOT NULL AND v_hp IS NOT NULL THEN
            v_existing := NULL;
            SELECT * INTO v_existing
            FROM public.master_relawan
            WHERE upper(regexp_replace(btrim(nama), '[[:space:]]+', ' ', 'g')) =
                  upper(regexp_replace(btrim(v_nama), '[[:space:]]+', ' ', 'g'))
              AND regexp_replace(coalesce(no_hp, ''), '[^0-9]', '', 'g') = v_hp
            LIMIT 1;

            IF v_existing.nip IS NOT NULL THEN
                IF nullif(btrim(coalesce(v_existing.no_kta, '')), '') IS NULL THEN
                    -- Baris lama belum punya KTA: lengkapi, jangan buat baris baru.
                    UPDATE public.master_relawan SET
                        no_kta            = v_no_kta,
                        nama              = upper(v_nama),
                        alamat            = nullif(btrim(coalesce(v_row->>'alamat', '')), ''),
                        zona_asal         = v_zona,
                        asal_organisasi   = upper(nullif(btrim(coalesce(v_row->>'asal_organisasi', '')), '')),
                        no_hp             = nullif(btrim(coalesce(v_row->>'no_hp', '')), ''),
                        keterampilan      = nullif(btrim(coalesce(v_row->>'keterampilan', '')), ''),
                        status_pendaftaran = 'daftar_ulang',
                        kategori_tugas    = CASE WHEN kategori_tugas IS NULL THEN 'google_form' ELSE kategori_tugas END,
                        foto_url          = nullif(btrim(coalesce(v_row->>'foto_url', '')), ''),
                        foto_path         = nullif(btrim(coalesce(v_row->>'foto_path', '')), ''),
                        catatan_identitas = CASE WHEN catatan_identitas = v_penanda THEN NULL ELSE catatan_identitas END
                    WHERE nip = v_existing.nip;
                    v_updated := v_updated + 1;
                ELSE
                    v_skipped := v_skipped + 1;
                    v_dilewati := v_dilewati || jsonb_build_object(
                        'nama', v_nama,
                        'alasan', 'nama+HP sama, KTA berbeda (' || v_existing.no_kta || ')'
                    );
                END IF;
                CONTINUE;
            END IF;
        END IF;

        -- (3) Baris baru. Tanpa KTA tetap masuk dengan penanda.
        v_nip := 'REL-DU-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
        INSERT INTO public.master_relawan (
            nip, nama, jabatan, asal_organisasi, asal_daerah,
            kategori_wilayah, zona_asal, kategori_personel,
            status_relawan, status_pendaftaran, kategori_tugas,
            no_kta, alamat, no_hp, keterampilan, foto_url, foto_path,
            catatan_identitas
        ) VALUES (
            v_nip, upper(v_nama), 'BELUM DIISI',
            upper(nullif(btrim(coalesce(v_row->>'asal_organisasi', '')), '')),
            nullif(btrim(coalesce(v_row->>'asal_daerah', '')), ''),
            CASE
                WHEN v_zona = 'zona_4' THEN 'zona_4'
                WHEN v_zona = 'zona_pusat_otonom' THEN 'pusat_otonom'
                WHEN v_zona IS NOT NULL THEN 'luar_jombang'
                ELSE 'belum_dilengkapi'
            END,
            v_zona, 'reguler',
            'temporer', 'daftar_ulang', 'google_form',
            v_no_kta,
            nullif(btrim(coalesce(v_row->>'alamat', '')), ''),
            nullif(btrim(coalesce(v_row->>'no_hp', '')), ''),
            nullif(btrim(coalesce(v_row->>'keterampilan', '')), ''),
            nullif(btrim(coalesce(v_row->>'foto_url', '')), ''),
            nullif(btrim(coalesce(v_row->>'foto_path', '')), ''),
            CASE WHEN v_no_kta IS NULL THEN v_penanda ELSE NULL END
        );
        v_inserted := v_inserted + 1;
        IF v_no_kta IS NULL THEN v_tanpa_kta := v_tanpa_kta + 1; END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'ok', true,
        'inserted', v_inserted,
        'updated', v_updated,
        'skipped', v_skipped,
        'tanpa_kta', v_tanpa_kta,
        'dilewati', v_dilewati
    );
END;
$$;

REVOKE ALL ON FUNCTION public.impor_daftar_ulang(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.impor_daftar_ulang(jsonb) TO authenticated;

-- ---------------------------------------------------------
-- C. VIEW MASTER v3 — label zona ikut zona pusat/otonom
-- ---------------------------------------------------------
-- Definisi sama dengan fase24; hanya menambah cabang zona_pusat_otonom.
-- v4 (fase27) membaca v3.* sehingga label baru otomatis terbawa.
CREATE OR REPLACE VIEW public.v_personel_terpadu_v3
WITH (security_invoker = true)
AS
SELECT r.*,
       m.ukuran_bawahan_seragam,
       coalesce(sp.ukuran_atasan, sp.ukuran_dibutuhkan, m.ukuran_seragam) AS ukuran_atasan_efektif,
       coalesce(sp.ukuran_bawahan, m.ukuran_bawahan_seragam) AS ukuran_bawahan_efektif,
       sp.kode_atasan, sp.kode_bawahan,
       sp.status_proses AS status_seragam,
       sp.status_penguasaan AS penguasaan_seragam,
       CASE m.zona_asal
           WHEN 'zona_1' THEN 'Zona 1 — Jawa Timur & Bali'
           WHEN 'zona_2' THEN 'Zona 2 — Jawa Tengah & DIY'
           WHEN 'zona_3' THEN 'Zona 3 — Jawa Barat, Jakarta & Banten'
           WHEN 'zona_4' THEN 'Zona 4 — Sumatera & Kalimantan'
           WHEN 'zona_pusat_otonom' THEN 'Zona Pusat / Otonom'
           ELSE 'Zona belum diisi'
       END AS zona_label,
       CASE WHEN m.kategori_personel = 'khusus' THEN 'Khusus' ELSE 'Reguler' END AS jenis_personel_label,
       m.status_relawan, m.tgl_mulai_tugas, m.tgl_selesai_tugas,
       m.lokasi_tugas, m.pj_proyek, m.kategori_tugas
FROM public.v_ringkasan_personel r
JOIN public.master_relawan m ON m.nip = r.nip
LEFT JOIN public.seragam_penerima sp ON sp.nip = r.nip;

-- ---------------------------------------------------------
-- D. VIEW MASTER v4 — pastikan tetap ada setelah v3 diperbarui
-- ---------------------------------------------------------
-- DROP dulu agar urutan kolom tidak bergantung pada versi v4 sebelumnya.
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
