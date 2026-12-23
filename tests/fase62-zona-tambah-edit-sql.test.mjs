import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const sql = readFileSync(join(root, 'db/fase62_zona_tambah_edit_relawan.sql'), 'utf8');

function badanFungsi(nama) {
    const mulai = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nama}(`);
    assert.notEqual(mulai, -1, `${nama} harus dibuat`);
    const akhir = sql.indexOf('\n$$;', mulai);
    assert.notEqual(akhir, -1, `${nama} harus ditutup`);
    return sql.slice(mulai, akhir);
}

test('fase62 menulis ke master_relawan, bukan tabel baru', () => {
    const badan = badanFungsi('zona_simpan_relawan');
    assert.match(badan, /INSERT INTO public\.master_relawan/);
    assert.match(badan, /UPDATE public\.master_relawan/);
    assert.match(badan, /INSERT INTO public\.relawan_penugasan/);
    assert.match(badan, /INSERT INTO public\.relawan_masa_kerja/);
    assert.doesNotMatch(sql, /CREATE TABLE/i, 'tidak boleh membuat tabel baru');
});

test('fase62 membuat NIP server-side dan status awal mengikuti master', () => {
    const badan = badanFungsi('zona_simpan_relawan');
    assert.match(badan, /REL-MANUAL-' \|\| upper\(substr\(replace\(gen_random_uuid\(\)::text, '-', ''\), 1, 10\)\)/);
    assert.match(badan, /'tetap', 'tidak_terdaftar'/);
    assert.match(badan, /coalesce\(v_mulai, v_tgl\), public\.label_zona\(v_zona\)/);
    assert.match(badan, /sumber_penetapan, tgl_mulai\)\s*\n\s*VALUES \(v_nip, public\.label_zona\(v_zona\), 'penugasan'/);
});

test('fase62 validasi kode zona dipanggil ulang di kedua RPC', () => {
    for (const nama of ['zona_detail_relawan', 'zona_simpan_relawan']) {
        const badan = badanFungsi(nama);
        assert.match(badan, /public\.zona_masuk\(p_kode\)/, `${nama} wajib memvalidasi kode`);
        assert.match(badan, /SECURITY DEFINER/);
        assert.match(badan, /SET search_path = public, extensions/);
    }
    const edit = badanFungsi('zona_simpan_relawan');
    assert.match(edit, /coalesce\(v_rel\.zona_asal, ''\) <> v_zona/);
    assert.match(edit, /v_rel\.status_relawan <> 'tetap'/);
});

test('fase62 edit hanya whitelist profil/foto dan tidak mengubah status/penugasan', () => {
    const edit = badanFungsi('zona_simpan_relawan');
    const blokUpdate = edit.match(/UPDATE public\.master_relawan[\s\S]*?WHERE nip = v_rel\.nip;/)[0];
    for (const kolom of ['nama', 'jabatan', 'asal_organisasi', 'asal_daerah', 'kabupaten_normalisasi', 'no_hp', 'alamat', 'no_kta', 'keterampilan', 'foto_url', 'foto_path']) {
        assert.match(blokUpdate, new RegExp(`\\b${kolom}\\s*=`), `${kolom} boleh diubah`);
    }
    assert.doesNotMatch(blokUpdate, /status_relawan\s*=|status_pendaftaran\s*=|zona_asal\s*=|tgl_mulai_tugas\s*=/);
    assert.doesNotMatch(edit, /UPDATE public\.relawan_penugasan/);
    assert.match(edit, /WHEN unique_violation THEN\s*\n\s*RAISE EXCEPTION 'No KTA\/KTM sudah dipakai relawan lain'/);
});

test('fase62 membatasi foto dan masa kerja serta memberi grant yang benar', () => {
    const badan = badanFungsi('zona_simpan_relawan');
    assert.ok(badan.includes("'^/foto/[A-Za-z0-9_.-]+$'"), 'path foto dibatasi');
    assert.match(badan, /WHEN v_hapus_foto THEN NULL/);
    assert.match(badan, /p_hapus_masa_kerja/);
    assert.match(badan, /DELETE FROM public\.relawan_masa_kerja/);
    assert.match(badan, /v_selesai < v_mulai/);
    assert.match(badan, /v_selesai > v_mulai \+ 366/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.zona_detail_relawan\(text, text\) FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.zona_detail_relawan\(text, text\) TO anon, authenticated/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.zona_simpan_relawan\(text,text,text,text,text,text,text,text,text,text,text,text,boolean,date,date,boolean\) FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.zona_simpan_relawan\(text,text,text,text,text,text,text,text,text,text,text,text,boolean,date,date,boolean\) TO anon, authenticated/);
    assert.match(sql, /NOTIFY pgrst, 'reload schema'/);
});
