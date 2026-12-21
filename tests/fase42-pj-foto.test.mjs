import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const sql = () => read('db/fase42_pj_daftar_relawan_foto.sql');

test('fase42 menambah foto_url dan foto_path ke pj_daftar_relawan', () => {
    const s = sql();
    assert.match(s, /DROP FUNCTION IF EXISTS public\.pj_daftar_relawan\(text, text, date\)/);
    assert.match(s, /foto_url text/);
    assert.match(s, /foto_path text/);
    assert.match(s, /m\.foto_url/);
    assert.match(s, /m\.foto_path/);
    assert.match(s, /lokasi_pagi text/);
    assert.match(s, /lokasi_malam text/);
});

test('pj.js merender avatar foto dengan fallback inisial', () => {
    const js = read('js/pj.js');
    assert.match(js, /function pjUrlFoto\(url\)/);
    assert.match(js, /drive\.google\.com\/thumbnail\?id=/);
    assert.match(js, /function pjAvatarHtml\(fotoUrl, nama/);
    assert.match(js, /pjUrlFoto\(fotoPath \|\| fotoUrl\)/);
    assert.match(js, /onerror=/);
    assert.match(js, /pjAvatarHtml\(/);
    assert.match(read('pj.html'), /js\/pj\.js\?v=19/);
});


