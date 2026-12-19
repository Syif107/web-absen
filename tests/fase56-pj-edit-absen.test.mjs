import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const sql = () => read('db/fase56_pj_edit_relawan_absen_bebas_jadwal.sql');

const badanFungsi = (s, nama) => {
    const mulai = s.indexOf(`FUNCTION public.${nama}(`);
    assert.ok(mulai > 0, `FUNCTION public.${nama} harus ada`);
    const selesai = s.indexOf('$$;', mulai);
    assert.ok(selesai > mulai, `badan ${nama} harus ditutup $$;`);
    return s.slice(mulai, selesai);
};

test('fase56 menambah asal_organisasi ke RPC daftar dan pencarian relawan PJ', () => {
    const s = sql();
    for (const fn of ['pj_cari_master', 'pj_daftar_relawan']) {
        const badan = badanFungsi(s, fn);
        assert.match(badan, /asal_organisasi text/, `${fn} harus mengembalikan asal_organisasi`);
        assert.match(badan, /coalesce\(m\.asal_organisasi, ''\)/, `${fn} harus mengambil asal_organisasi master`);
    }
});

test('fase56 menyediakan detail dan edit relawan hanya untuk anggota lokasi', () => {
    const s = sql();
    for (const fn of ['pj_detail_relawan', 'pj_edit_relawan']) {
        const badan = badanFungsi(s, fn);
        assert.match(badan, /public\.pj_lokasi_validasi\(p_lokasi, p_kode\)/);
        assert.match(badan, /FROM public\.relawan_penugasan rp/);
        assert.match(badan, /rp\.lokasi_tugas = v_proyek\.nama/);
        assert.match(badan, /rp\.tgl_mulai <= public\.tanggal_jakarta\(\)/);
    }

    const edit = badanFungsi(s, 'pj_edit_relawan');
    assert.match(edit, /UPDATE public\.master_relawan/);
    assert.match(edit, /SET nama = v_nama/);
    assert.match(edit, /no_hp = v_no_hp/);
    assert.match(edit, /no_kta = v_no_kta/);
    const update = edit.slice(edit.indexOf('UPDATE public.master_relawan'));
    assert.doesNotMatch(update, /status_relawan\s*=|status_pendaftaran\s*=|lokasi_tugas\s*=|tgl_mulai\s*=|penugasan_id\s*=/);

    const sig = 'text,text,text,text,text,text,text,text,text,text,text,text';
    assert.match(s, new RegExp(`REVOKE ALL ON FUNCTION public\\.pj_edit_relawan\\(${sig}\\) FROM PUBLIC, anon, authenticated`));
    assert.match(s, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.pj_edit_relawan\\(${sig}\\) TO anon, authenticated`));
    assert.match(s, /REVOKE ALL ON FUNCTION public\.pj_detail_relawan\(text,text,text\) FROM PUBLIC, anon, authenticated/);
    assert.match(s, /GRANT EXECUTE ON FUNCTION public\.pj_detail_relawan\(text,text,text\) TO anon, authenticated/);
});

test('fase56 menghapus batas jam sesi pada pj_absen tetapi tetap mencatat jam aktual', () => {
    const s = sql();
    const absen = badanFungsi(s, 'pj_absen');
    assert.match(absen, /v_tgl date := public\.tanggal_jakarta\(\)/);
    assert.match(absen, /v_jam time := public\.jam_jakarta\(\)/);
    assert.match(absen, /INSERT INTO public\.absen_relawan_tetap/);
    assert.match(absen, /'jam_masuk', to_char\(v_jam_masuk, 'HH24:MI'\)/);
    assert.doesNotMatch(absen, /v_didalam|IF NOT v_didalam|hanya bisa diisi antara/);
});
