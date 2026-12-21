import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const sqlFase40 = () => read('db/fase40_lepas_terkendali.sql');
const fungsiLepas = () => {
    const sql = sqlFase40();
    const mulai = sql.indexOf('CREATE OR REPLACE FUNCTION public.pj_lepas');
    assert.ok(mulai > 0, 'fungsi pj_lepas fase40 harus ada');
    return sql.slice(mulai, sql.indexOf('$$;', mulai));
};

test('fase40 membuka pj_lepas 4 argumen dan mencabut versi lama', () => {
    const sql = sqlFase40();
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.pj_lepas\(text, text, text\)/);
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.pj_lepas\(text, text, text, text\)/);
    assert.match(sql, /CREATE(?: OR REPLACE)? FUNCTION public\.pj_lepas\(\s*p_lokasi text,\s*p_kode text,\s*p_nip text,\s*p_alasan text DEFAULT NULL/s);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.pj_lepas\(text, text, text, text\) TO anon, authenticated/);
});

test('fase40 mewajibkan alasan dan menolak pelepasan saat transfer berjalan', () => {
    const badan = fungsiLepas();
    assert.match(badan, /Alasan melepas relawan wajib diisi/);
    assert.match(badan, /FROM public\.relawan_transfer[\s\S]*?status IN \('menunggu_pemilik', 'menunggu_penerima'\)/);
    assert.match(badan, /masih punya permintaan transfer berjalan/);
});

test('fase40 mencatat audit lepas dan tidak menghapus riwayat absen', () => {
    const sql = sqlFase40();
    const badan = fungsiLepas();
    assert.match(sql, /ALTER COLUMN sesi DROP NOT NULL/);
    assert.match(sql, /CHECK \(aksi IN \('absen', 'batal', 'lepas'\)\)/);
    assert.match(badan, /INSERT INTO public\.absen_pj_audit[\s\S]*?'lepas'/);
    assert.match(badan, /SET penugasan_id = NULL/);
    assert.match(badan, /DELETE FROM public\.relawan_penugasan/);
    assert.doesNotMatch(badan, /DELETE FROM public\.absen_relawan_tetap/, 'riwayat absen tidak boleh dihapus saat lepas');
});

test('fase40 tidak menimpa master yang sudah diubah admin', () => {
    const badan = fungsiLepas();
    assert.match(badan, /UPDATE public\.master_relawan[\s\S]*?WHERE nip = v_rp\.nip[\s\S]*?AND lokasi_tugas = v_proyek\.nama/);
});

test('halaman PJ menyediakan tombol lepas dengan alasan wajib', () => {
    const js = read('js/pj.js');
    assert.match(js, /data-pj-lepas-nip=/);
    assert.match(js, /onclick="pjLepas\(this\)"/);
    assert.match(js, /async function pjLepas\(btn\)/);
    assert.match(js, /const alasan = prompt\(/);
    assert.match(js, /Alasan melepas wajib diisi/);
    assert.match(js, /pjRpc\('pj_lepas',\s*\{[\s\S]*?p_alasan: alasan\.trim\(\)/);
    assert.match(read('pj.html'), /js\/pj\.js\?v=19/);
});
