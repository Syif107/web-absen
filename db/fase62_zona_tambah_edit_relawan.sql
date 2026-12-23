-- =====================================================================
-- FASE 62: HALAMAN ZONA — TAMBAH / EDIT RELAWAN TANPA TABEL BARU
-- =====================================================================
-- Latar:
--   zona.html hanya bisa mengisi masa kerja. Ketua zona juga perlu
--   melengkapi profil dan foto relawan, serta menambah relawan baru.
-- Isi:
--   1. zona_detail_relawan(p_kode, p_nip): profil + foto + masa kerja,
--      hanya untuk relawan tetap yang zona_asal-nya sama dengan zona
--      dari kode akses.
--   2. zona_simpan_relawan(...): dipakai Tambah (p_nip NULL) dan Edit.
--      Menulis ke public.master_relawan yang sama dengan master.html,
--      bukan tabel terpisah. NIP manual dibuat di server mengikuti pola
--      REL-MANUAL-<10 heksa>. Masa kerja tetap di public.relawan_masa_kerja.
-- Keamanan:
--   Kode akses divalidasi ulang di setiap RPC lewat public.zona_masuk.
--   Foto_path hanya boleh /foto/<nama aman>; hapus foto butuh flag
--   eksplisit. Status_relawan, status_pendaftaran, dan penugasan lama
--   tidak bisa diubah lewat jalur edit.
-- =====================================================================
BEGIN;

-- -----------------------------------------------------
-- A. DETAIL RELAWAN UNTUK FORM EDIT
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.zona_detail_relawan(
    p_kode text,
    p_nip  text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona text := (public.zona_masuk(p_kode))->>'zona';
    v_nip  text := nullif(btrim(coalesce(p_nip, '')), '');
    v_rel  public.master_relawan;
    v_mk   public.relawan_masa_kerja;
    v_tgl  date := public.tanggal_jakarta();
BEGIN
    IF v_nip IS NULL THEN
        RAISE EXCEPTION 'Relawan wajib dipilih';
    END IF;

    SELECT * INTO v_rel FROM public.master_relawan WHERE nip = v_nip;
    IF v_rel.nip IS NULL THEN
        RAISE EXCEPTION 'Relawan % tidak ada di master data', v_nip;
    END IF;
    IF v_rel.status_relawan <> 'tetap' THEN
        RAISE EXCEPTION 'Hanya relawan tetap yang bisa dikelola dari zona';
    END IF;
    IF coalesce(v_rel.zona_asal, '') <> v_zona THEN
        RAISE EXCEPTION 'Relawan % bukan anggota %', v_rel.nama, public.label_zona(v_zona);
    END IF;

    SELECT * INTO v_mk FROM public.relawan_masa_kerja WHERE nip = v_nip;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_rel.nip,
        'nama', v_rel.nama,
        'jabatan', v_rel.jabatan,
        'asal_organisasi', v_rel.asal_organisasi,
        'asal_daerah', v_rel.asal_daerah,
        'kabupaten_normalisasi', v_rel.kabupaten_normalisasi,
        'zona_asal', v_rel.zona_asal,
        'no_hp', v_rel.no_hp,
        'no_kta', v_rel.no_kta,
        'alamat', v_rel.alamat,
        'keterampilan', v_rel.keterampilan,
        'foto_url', v_rel.foto_url,
        'foto_path', v_rel.foto_path,
        'tgl_mulai', v_mk.tgl_mulai,
        'tgl_selesai', v_mk.tgl_selesai,
        'status_masa_kerja', CASE
            WHEN v_mk.nip IS NULL         THEN 'belum'
            WHEN v_tgl < v_mk.tgl_mulai   THEN 'akan_datang'
            WHEN v_tgl > v_mk.tgl_selesai THEN 'berakhir'
            ELSE 'aktif'
        END,
        'sisa_hari', CASE WHEN v_mk.nip IS NULL THEN NULL ELSE (v_mk.tgl_selesai - v_tgl)::integer END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.zona_detail_relawan(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zona_detail_relawan(text, text) TO anon, authenticated;

-- -----------------------------------------------------
-- B. TAMBAH / EDIT RELAWAN (SATU RPC)
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.zona_simpan_relawan(
    p_kode              text,
    p_nip               text DEFAULT NULL,
    p_nama              text DEFAULT NULL,
    p_jabatan           text DEFAULT NULL,
    p_asal_organisasi   text DEFAULT NULL,
    p_asal_daerah       text DEFAULT NULL,
    p_zona_asal         text DEFAULT NULL,
    p_no_hp             text DEFAULT NULL,
    p_alamat            text DEFAULT NULL,
    p_no_kta            text DEFAULT NULL,
    p_keterampilan      text DEFAULT NULL,
    p_foto_path         text DEFAULT NULL,
    p_hapus_foto        boolean DEFAULT false,
    p_tgl_mulai         date DEFAULT NULL,
    p_tgl_selesai       date DEFAULT NULL,
    p_hapus_masa_kerja  boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_zona       text := (public.zona_masuk(p_kode))->>'zona';
    v_tgl        date := public.tanggal_jakarta();
    v_nip        text := nullif(btrim(coalesce(p_nip, '')), '');
    v_rel        public.master_relawan;
    v_nama       text := upper(btrim(coalesce(p_nama, '')));
    v_jabatan    text := nullif(upper(btrim(coalesce(p_jabatan, ''))), '');
    v_org        text := nullif(upper(btrim(coalesce(p_asal_organisasi, ''))), '');
    v_daerah     text := nullif(upper(btrim(coalesce(p_asal_daerah, ''))), '');
    v_no_hp      text := nullif(btrim(coalesce(p_no_hp, '')), '');
    v_alamat     text := nullif(btrim(coalesce(p_alamat, '')), '');
    v_no_kta     text := nullif(upper(btrim(coalesce(p_no_kta, ''))), '');
    v_ket        text := nullif(btrim(coalesce(p_keterampilan, '')), '');
    v_foto       text := nullif(btrim(coalesce(p_foto_path, '')), '');
    v_hapus_foto boolean := coalesce(p_hapus_foto, false);
    v_hapus_masa boolean := coalesce(p_hapus_masa_kerja, false);
    v_baru       boolean := false;
    v_mulai      date := p_tgl_mulai;
    v_selesai    date := p_tgl_selesai;
    v_sisa       integer;
    v_status     text;
    v_foto_akhir text;
BEGIN
    IF v_nama = '' THEN
        RAISE EXCEPTION 'Nama lengkap wajib diisi';
    END IF;
    IF v_foto IS NOT NULL AND v_foto !~ '^/foto/[A-Za-z0-9_.-]+$' THEN
        RAISE EXCEPTION 'Path foto tidak dikenali';
    END IF;
    IF (v_mulai IS NULL) <> (v_selesai IS NULL) THEN
        RAISE EXCEPTION 'Isi tanggal mulai dan selesai berdua';
    END IF;
    IF v_mulai IS NOT NULL THEN
        IF v_selesai < v_mulai THEN
            RAISE EXCEPTION 'Tanggal selesai tidak boleh sebelum tanggal mulai';
        END IF;
        IF v_selesai > v_mulai + 366 THEN
            RAISE EXCEPTION 'Masa kerja maksimal 366 hari';
        END IF;
    END IF;
    IF v_hapus_masa AND v_mulai IS NOT NULL THEN
        RAISE EXCEPTION 'Kosongkan kolom tanggal terlebih dahulu untuk mengosongkan masa kerja';
    END IF;

    IF v_nip IS NULL THEN
        -- Tambah: NIP dibuat di server, status/zona mengikuti aturan master.
        v_nip := 'REL-MANUAL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
        v_baru := true;
        INSERT INTO public.master_relawan (
            nip, nama, jabatan, asal_organisasi, asal_daerah, kabupaten_normalisasi,
            kategori_wilayah, zona_asal, status_relawan, status_pendaftaran,
            tgl_mulai_tugas, lokasi_tugas, alamat, no_hp, no_kta, keterampilan,
            foto_url, foto_path
        ) VALUES (
            v_nip, v_nama, coalesce(v_jabatan, 'BELUM DIISI'), coalesce(v_org, 'BELUM DIISI'),
            v_daerah, v_daerah, 'belum_dilengkapi', v_zona, 'tetap', 'tidak_terdaftar',
            coalesce(v_mulai, v_tgl), public.label_zona(v_zona),
            v_alamat, v_no_hp, v_no_kta, v_ket, v_foto, v_foto
        );
        -- Sama seperti Tambah Anggota PJ: relawan langsung punya penugasan aktif.
        INSERT INTO public.relawan_penugasan (nip, lokasi_tugas, sumber_penetapan, tgl_mulai)
        VALUES (v_nip, public.label_zona(v_zona), 'penugasan', coalesce(v_mulai, v_tgl));
        v_foto_akhir := v_foto;
    ELSE
        -- Edit: hanya whitelist profil/foto. NIP, status, pendaftaran, dan
        -- penugasan lama tidak disentuh.
        SELECT * INTO v_rel FROM public.master_relawan WHERE nip = v_nip FOR UPDATE;
        IF v_rel.nip IS NULL THEN
            RAISE EXCEPTION 'Relawan % tidak ada di master data', v_nip;
        END IF;
        IF v_rel.status_relawan <> 'tetap' THEN
            RAISE EXCEPTION 'Hanya relawan tetap yang bisa dikelola dari zona';
        END IF;
        IF coalesce(v_rel.zona_asal, '') <> v_zona THEN
            RAISE EXCEPTION 'Relawan % bukan anggota %', v_rel.nama, public.label_zona(v_zona);
        END IF;

        v_foto_akhir := CASE
            WHEN v_hapus_foto THEN NULL
            WHEN v_foto IS NOT NULL THEN v_foto
            ELSE v_rel.foto_path
        END;

        UPDATE public.master_relawan
           SET nama = v_nama,
               jabatan = coalesce(v_jabatan, 'BELUM DIISI'),
               asal_organisasi = coalesce(v_org, 'BELUM DIISI'),
               asal_daerah = v_daerah,
               kabupaten_normalisasi = v_daerah,
               no_hp = v_no_hp,
               alamat = v_alamat,
               no_kta = v_no_kta,
               keterampilan = v_ket,
               foto_url = CASE
                   WHEN v_hapus_foto THEN NULL
                   WHEN v_foto IS NOT NULL THEN v_foto
                   ELSE v_rel.foto_url
               END,
               foto_path = v_foto_akhir
         WHERE nip = v_rel.nip;
    END IF;

    IF v_hapus_masa THEN
        DELETE FROM public.relawan_masa_kerja WHERE nip = v_nip;
    ELSIF v_mulai IS NOT NULL THEN
        INSERT INTO public.relawan_masa_kerja AS mk (nip, zona, tgl_mulai, tgl_selesai)
        VALUES (v_nip, v_zona, v_mulai, v_selesai)
        ON CONFLICT (nip) DO UPDATE
           SET zona = EXCLUDED.zona,
               tgl_mulai = EXCLUDED.tgl_mulai,
               tgl_selesai = EXCLUDED.tgl_selesai,
               ditetapkan_pada = now();
    END IF;

    SELECT mk.tgl_mulai, mk.tgl_selesai INTO v_mulai, v_selesai
      FROM public.relawan_masa_kerja mk WHERE mk.nip = v_nip;

    IF v_mulai IS NULL THEN
        v_status := 'belum';
        v_sisa := NULL;
    ELSE
        v_sisa := (v_selesai - v_tgl)::integer;
        v_status := CASE
            WHEN v_tgl < v_mulai   THEN 'akan_datang'
            WHEN v_tgl > v_selesai THEN 'berakhir'
            ELSE 'aktif'
        END;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'nip', v_nip,
        'nama', v_nama,
        'baru', v_baru,
        'zona', v_zona,
        'foto_path', v_foto_akhir,
        'status_masa_kerja', v_status,
        'sisa_hari', v_sisa
    );
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'No KTA/KTM sudah dipakai relawan lain';
END;
$$;

REVOKE ALL ON FUNCTION public.zona_simpan_relawan(text,text,text,text,text,text,text,text,text,text,text,text,boolean,date,date,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zona_simpan_relawan(text,text,text,text,text,text,text,text,text,text,text,text,boolean,date,date,boolean) TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
