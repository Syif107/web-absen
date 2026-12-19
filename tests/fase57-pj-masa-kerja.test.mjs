import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const sql = () => read('db/fase57_pj_edit_masa_kerja.sql');

const badanFungsi = (s, nama) => {
    const mulai = s.indexOf(`FUNCTION public.${nama}(`);
    assert.ok(mulai > 0, `FUNCTION public.${nama} harus ada`);
    const selesai = s.indexOf('$$;', mulai);
    assert.ok(selesai > mulai, `badan ${nama} harus ditutup $$;`);
    return s.slice(mulai, selesai);
};

test('fase57 detail PJ mengembalikan tanggal, status, dan sisa hari masa kerja', () => {
    const s = sql();
    const badan = badanFungsi(s, 'pj_detail_relawan');
    assert.match(badan, /v_mk public\.relawan_masa_kerja/);
    assert.match(badan, /FROM public\.relawan_masa_kerja/);
    assert.match(badan, /'masa_kerja_mulai'/);
    assert.match(badan, /'masa_kerja_selesai'/);
    assert.match(badan, /'status_masa_kerja'/);
    assert.match(badan, /'sisa_hari'/);
    assert.match(badan, /v_mk\.tgl_selesai - v_tgl/);
});

test('fase57 edit PJ menerima tanggal opsional dan meng-upsert relawan_masa_kerja', () => {
    const s = sql();
    assert.match(s, /DROP FUNCTION IF EXISTS public\.pj_edit_relawan\(text,text,text,text,text,text,text,text,text,text,text,text\)/);
    const badan = badanFungsi(s, 'pj_edit_relawan');
    assert.match(badan, /p_tgl_mulai date DEFAULT NULL/);
    assert.match(badan, /p_tgl_selesai date DEFAULT NULL/);
    assert.match(badan, /INSERT INTO public\.relawan_masa_kerja/);
    assert.match(badan, /ON CONFLICT \(nip\) DO UPDATE/);
    assert.match(badan, /p_tgl_selesai < p_tgl_mulai/);
    assert.match(badan, /p_tgl_mulai \+ 366/);
    assert.match(badan, /v_zona IS NULL/);
    assert.match(badan, /'sisa_hari'/);
    assert.match(badan, /v_mk\.tgl_selesai - v_tgl/);
});

test('fase57 grant memakai signature 14 argumen dan tidak membuka PUBLIC', () => {
    const s = sql();
    const sig = 'text,text,text,text,text,text,text,text,text,text,text,text,date,date';
    assert.match(s, new RegExp(`REVOKE ALL ON FUNCTION public\\.pj_edit_relawan\\(${sig}\\) FROM PUBLIC, anon, authenticated`));
    assert.match(s, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.pj_edit_relawan\\(${sig}\\) TO anon, authenticated`));
    assert.match(s, /REVOKE ALL ON FUNCTION public\.pj_detail_relawan\(text,text,text\) FROM PUBLIC, anon, authenticated/);
    assert.match(s, /GRANT EXECUTE ON FUNCTION public\.pj_detail_relawan\(text,text,text\) TO anon, authenticated/);
    assert.match(s, /NOTIFY pgrst, 'reload schema'/);
});
