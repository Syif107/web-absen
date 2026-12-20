import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const sql = () => read('db/fase58_proyeksi_tenaga_relawan.sql');

const badanRpc = (s) => {
    const m = s.indexOf('FUNCTION public.admin_proyeksi_tenaga_relawan(');
    assert.ok(m > 0, 'FUNCTION public.admin_proyeksi_tenaga_relawan harus ada');
    const e = s.indexOf('$$;', m);
    assert.ok(e > m, 'badan admin_proyeksi_tenaga_relawan harus ditutup $$;');
    return s.slice(m, e);
};

test('fase58 RPC proyeksi tenaga relawan hanya admin dan hanya untuk authenticated', () => {
    const s = sql();
    assert.match(s, /CREATE OR REPLACE FUNCTION public\.admin_proyeksi_tenaga_relawan\(\)/);
    assert.match(s, /RETURNS jsonb/);
    assert.match(s, /LANGUAGE plpgsql/);
    assert.match(s, /SECURITY DEFINER/);
    assert.match(s, /SET search_path = public, extensions/);
    assert.match(s, /REVOKE ALL ON FUNCTION public\.admin_proyeksi_tenaga_relawan\(\) FROM PUBLIC, anon, authenticated/);
    assert.match(s, /GRANT EXECUTE ON FUNCTION public\.admin_proyeksi_tenaga_relawan\(\) TO authenticated/);
    assert.match(s, /NOTIFY pgrst, 'reload schema'/);
    assert.doesNotMatch(s, /GRANT[^\n]*TO[^\n]*\banon\b/, 'anon tidak boleh mendapat grant');
    assert.doesNotMatch(s, /GRANT[^\n]*TO[^\n]*\bPUBLIC\b/, 'PUBLIC tidak boleh mendapat grant');

    const b = badanRpc(s);
    assert.match(b, /IF NOT public\.fase17_admin\(\) THEN/);
    assert.match(b, /RAISE EXCEPTION 'Hanya admin yang boleh melihat proyeksi tenaga relawan'/);
});

test('fase58 hanya menghitung relawan tetap dengan masa kerja aktif (belum diisi tidak tampil)', () => {
    const b = badanRpc(sql());
    assert.match(b, /JOIN public\.relawan_masa_kerja mk ON mk\.nip = m\.nip/);
    assert.match(b, /m\.status_relawan = 'tetap'/);
    assert.match(b, /mk\.tgl_mulai <= v_tgl/);
    assert.match(b, /mk\.tgl_selesai >= v_tgl/);
    assert.match(b, /v_tgl date := public\.tanggal_jakarta\(\)/);
    assert.doesNotMatch(b, /LEFT JOIN/i);
    assert.doesNotMatch(b, /belum diisi/i);
});

test('fase58 bucket sisa hari 0-30, 31-60, 61-90, 91+ dan tanggal referensi string', () => {
    const b = badanRpc(sql());
    assert.match(b, /\(mk\.tgl_selesai - v_tgl\) BETWEEN 0 AND 30/);
    assert.match(b, /\(mk\.tgl_selesai - v_tgl\) BETWEEN 31 AND 60/);
    assert.match(b, /\(mk\.tgl_selesai - v_tgl\) BETWEEN 61 AND 90/);
    assert.match(b, /\(mk\.tgl_selesai - v_tgl\) > 90/);
    for (const kode of ['0_30', '31_60', '61_90', '91_plus']) {
        assert.match(b, new RegExp(`'kode', '${kode}'`));
    }
    assert.match(b, /'tanggal_referensi', to_char\(v_tgl, 'YYYY-MM-DD'\)/);
    assert.match(b, /'total_aktif', v_total/);
});

test('fase58 tanggal acuan dihitung server Jakarta, bukan current_date/localtime', () => {
    const b = badanRpc(sql());
    assert.doesNotMatch(b, /current_date|localtime/i);
    assert.match(b, /public\.tanggal_jakarta\(\)/);
});
