-- =====================================================================
-- RELAWANSYNC V2 - FASE 29: ZONA PUSAT / OTONOM TIDAK DITIMPA RESOLVER
-- =====================================================================
-- Jalankan setelah Fase 28.
--
-- Masalah: fase20 memasang resolver wilayah_personel_terpadu() + trigger
-- trg_personel_zona_otomatis. Resolver itu memberi kabupaten/kota prioritas
-- lebih tinggi daripada pilihan zona manual, sehingga baris dengan
-- zona_asal = 'zona_pusat_otonom' yang kabupatennya dikenali (mis. JOMBANG)
-- akan ditimpa menjadi zona_1 dan kategori 'jombang' saat INSERT/UPDATE.
-- Akibatnya import daftar ulang fase28 dan pilihan manual di form Master
-- tidak pernah tersimpan sebagai zona pusat.
--
-- Perbaikan: pilihan manual 'zona_pusat_otonom' dihormati lebih dulu dan
-- kategorinya 'pusat_otonom' (bukan 'jombang'), sesuai keputusan pemilik.
-- Zona 1-4 tetap mengikuti kabupaten seperti sebelumnya.
--
-- Tidak mengubah data lama: baris yang sudah terlanjur menjadi zona_1 tidak
-- ditebak ulang; perbaiki lewat Edit Master atau import ulang.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.wilayah_personel_terpadu(
    p_kabupaten text,
    p_asal_daerah text,
    p_organisasi text,
    p_zona_manual text DEFAULT NULL
)
RETURNS TABLE (
    kabupaten_baku text,
    provinsi_baku text,
    zona_baku text,
    kategori_baku text
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
    v_org text := public.normalisasi_label(coalesce(p_organisasi, ''));
    v_kab text := nullif(public.normalisasi_label(coalesce(nullif(trim(p_kabupaten), ''), p_asal_daerah)), '');
    v_kab_map text;
    v_provinsi_map text;
    v_zona_map text;
    v_provinsi text;
    v_zona_daerah text;
    v_zona text;
    v_kategori text;
BEGIN
    SELECT nullif(public.normalisasi_label(o.kabupaten), ''),
           nullif(public.normalisasi_label(o.provinsi), ''), o.zona_asal
      INTO v_kab_map, v_provinsi_map, v_zona_map
    FROM public.organisasi_kabupaten_map o
    WHERE o.organisasi_key = v_org AND o.aktif
    LIMIT 1;

    IF v_kab IS NULL OR v_kab = 'BELUM DIISI' THEN
        v_kab := v_kab_map;
    END IF;
    IF (v_kab IS NULL OR v_kab = 'BELUM DIISI') AND v_org = 'PUSAT' THEN
        v_kab := 'JOMBANG';
    END IF;

    v_provinsi := coalesce(public.provinsi_dari_daerah(v_kab), v_provinsi_map);

    -- Pilihan manual Zona Pusat / Otonom menang atas kabupaten/kota.
    IF nullif(btrim(coalesce(p_zona_manual, '')), '') = 'zona_pusat_otonom' THEN
        RETURN QUERY SELECT nullif(v_kab, 'BELUM DIISI'), v_provinsi, 'zona_pusat_otonom', 'pusat_otonom';
        RETURN;
    END IF;

    v_zona_daerah := public.zona_otomatis_dari_daerah(v_kab, NULL, v_provinsi);
    -- Kabupaten/kota yang dikenali selalu lebih kuat daripada pilihan lama.
    v_zona := coalesce(v_zona_daerah, v_zona_map, nullif(trim(p_zona_manual), ''),
                       public.zona_otomatis_dari_daerah(NULL, p_organisasi, NULL));

    IF v_zona = 'zona_4' THEN
        v_kategori := 'zona_4';
    ELSIF coalesce(v_kab, '') ~ '(^| )JOMBANG( |$)' THEN
        v_kategori := 'jombang';
    ELSIF v_kab IS NOT NULL AND v_kab <> 'BELUM DIISI' THEN
        v_kategori := 'luar_jombang';
    ELSIF v_org = 'PUSAT' THEN
        v_kategori := 'jombang';
    ELSIF v_zona IS NOT NULL THEN
        v_kategori := 'luar_jombang';
    ELSE
        v_kategori := 'belum_dilengkapi';
    END IF;

    RETURN QUERY SELECT nullif(v_kab, 'BELUM DIISI'), v_provinsi, v_zona, v_kategori;
END;
$$;

REVOKE ALL ON FUNCTION public.wilayah_personel_terpadu(text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wilayah_personel_terpadu(text,text,text,text) TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';

SELECT
    count(*) FILTER (WHERE zona_asal = 'zona_pusat_otonom') AS zona_pusat_otonom,
    count(*) FILTER (WHERE kategori_wilayah = 'pusat_otonom') AS kategori_pusat_otonom
FROM public.master_relawan;
