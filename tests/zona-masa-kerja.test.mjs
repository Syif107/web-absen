import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('admin mengelola kode 5 zona dan menyalin tautan zona', () => {
    const html = read('akun-pj.html');
    assert.match(html, /id="zonaKodeBody"/);
    assert.match(html, /id="tautanZonaContoh"/);
    const js = read('js/akun-pj.js');
    for (const rpc of ['admin_daftar_zona', 'admin_simpan_zona', 'admin_hapus_zona']) {
        assert.match(js, new RegExp(`'${rpc}'`), `akun-pj.js harus memanggil ${rpc}`);
    }
    assert.match(js, /await muatZonaKode\(\);/);
    const tautan = js.match(/function tautanZona\(zona\)[\s\S]*?\n}/)[0];
    assert.match(tautan, /\/zona\.html\?zona=/);
    assert.doesNotMatch(tautan, /kode=/i, 'kode akses tidak boleh masuk URL');
    assert.match(js, /if \(kode\.length < 6\)/, 'validasi 6 karakter harus di klien juga');
});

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

test('halaman zona berdiri sendiri dan hanya memakai RPC berkode', () => {
    const html = read('zona.html');
    assert.doesNotMatch(html, /js\/app\.js/, 'zona.html tidak boleh memuat sidebar admin');
    assert.doesNotMatch(html, /href="(index|master|input|riwayat|akun-pj|pj|absen-tetap)\.html"/);
    assert.match(html, /id="zonaLock"/);
    assert.match(html, /id="zonaDaftar"/);
    assert.match(html, /js\/zona\.js/);

    const js = read('js/zona.js');
    for (const rpc of ['zona_masuk', 'zona_daftar_relawan', 'zona_simpan_masa_kerja']) {
        assert.match(js, new RegExp(`'${rpc}'`), `zona.js harus memanggil ${rpc}`);
    }
    assert.doesNotMatch(js, /supabaseFetch\(/, 'zona.js tidak boleh membaca tabel langsung');
    assert.doesNotMatch(js, /\/rest\/v1\/(?!rpc\/)/, 'hanya endpoint rpc yang boleh dipakai');
    // Tanggal selesai tidak boleh lewat tengah malam lokal (tanggal 31 hilang).
    assert.match(js, /Date\.UTC|setUTCDate/, 'aritmetika tanggal harus UTC');
});
