import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase35 menyimpan kode zona sebagai hash tanpa grant tabel', () => {
    const sql = read('db/fase35_masa_kerja_zona.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.zona_kode_akses/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.zona_kode_akses FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /crypt\(v_kode, v_rec\.kode_akses_hash\) = v_rec\.kode_akses_hash/);
    assert.match(sql, /gen_salt\('bf', 10\)/);
    assert.match(sql, /Kode akses dipakai lebih dari satu zona/);
    // Kode tidak boleh bisa dibaca lewat PostgREST.
    assert.doesNotMatch(sql, /GRANT SELECT .*zona_kode_akses/);
});

test('fase35 membatasi masa kerja dan hanya untuk relawan tetap satu zona', () => {
    const sql = read('db/fase35_masa_kerja_zona.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.relawan_masa_kerja/);
    assert.match(sql, /relawan_masa_kerja_rentang CHECK \(tgl_selesai >= tgl_mulai\)/);
    assert.match(sql, /relawan_masa_kerja_maksimal CHECK \(tgl_selesai <= tgl_mulai \+ 366\)/);
    assert.match(sql, /Hanya relawan tetap yang punya masa kerja/);
    assert.match(sql, /bukan anggota %/);
    assert.match(sql, /ON CONFLICT \(nip\) DO UPDATE/);
});

test('zona_daftar_relawan tetap menampilkan relawan yang masa kerjanya belum diisi', () => {
    const sql = read('db/fase35_masa_kerja_zona.sql');
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.zona_daftar_relawan[\s\S]*?\n\$\$;/)[0];
    assert.match(badan, /LEFT JOIN public\.relawan_masa_kerja mk ON mk\.nip = m\.nip/);
    assert.match(badan, /WHEN mk\.nip IS NULL\s+THEN 'belum'/);
    assert.match(badan, /m\.status_relawan = 'tetap'/);
    assert.match(badan, /m\.zona_asal = v_zona/);
    // Data minimal: NIK/HP/alamat tidak boleh ikut keluar ke pemegang kode.
    assert.doesNotMatch(badan, /m\.nik|m\.no_hp|m\.alamat/);
});

test('RPC admin zona hanya untuk admin dan wajib kode 6 karakter', () => {
    const sql = read('db/fase35_masa_kerja_zona.sql');
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.admin_simpan_zona[\s\S]*?\n\$\$;/)[0];
    assert.match(badan, /IF NOT public\.fase17_admin\(\) THEN/);
    assert.match(badan, /char_length\(v_kode\) < 6/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_simpan_zona\(text, text\) FROM PUBLIC, anon/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_simpan_zona\(text, text\) TO authenticated/);
});
