import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase37 hanya membaca absen_relawan_tetap dan dijaga admin', () => {
    const sql = read('db/fase37_riwayat_tetap_admin.sql');
    const kode = sql.replace(/--.*$/gm, '');
    assert.match(kode, /CREATE OR REPLACE FUNCTION public\.admin_riwayat_tetap/);
    assert.match(kode, /FROM public\.absen_relawan_tetap a/);
    assert.doesNotMatch(kode, /log_absensi/, 'riwayat tetap tidak boleh membaca log temporer');
    assert.match(sql, /IF NOT public\.fase17_admin\(\)/);
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_riwayat_tetap\(date, date, text\) FROM PUBLIC, anon;/);
    assert.match(sql, /p_sampai > p_dari \+ 93/, 'rentang dibatasi 93 hari di server');
});

test('riwayat-tetap.html memuat sesi admin, filter, dan tabel', () => {
    const html = read('riwayat-tetap.html');
    assert.match(html, /js\/theme\.js/);
    assert.match(html, /js\/app\.js/);
    assert.match(html, /js\/riwayat-tetap\.js/);
    for (const id of ['rttDari', 'rttSampai', 'rttLokasi', 'rttBody', 'btnUnduhCsv', 'rttTotal']) {
        assert.match(html, new RegExp(`id="${id}"`), `harus punya #${id}`);
    }
    assert.match(read('js/app.js'), /href: 'riwayat-tetap\.html'.*adminOnly: true/);
});

test('riwayat-tetap.js memakai RPC admin dan CSV bertanda sep=;', () => {
    const js = read('js/riwayat-tetap.js');
    assert.match(js, /callSupabaseRpc\('admin_riwayat_tetap'/);
    assert.doesNotMatch(js, /log_absensi/, 'tidak boleh menyentuh jalur temporer');
    assert.match(js, /const RTT_SPAN_MAKS = 93/);
    assert.match(js, /Date\.UTC\(sekarang\.getFullYear\(\), sekarang\.getMonth\(\), 1\)/, 'default awal bulan lewat Date.UTC');
    assert.doesNotMatch(js, /new Date\([^)]*,\s*[^)]*\+\s*1\s*,\s*0\)/, 'jangan pakai trik akhir bulan new Date(y,m+1,0)');
    assert.match(js, /teks\.replace\(\/"\/g, '""'\)/, 'kutip ganda CSV harus di-escape');
    assert.match(js, /'sep=;'/);
    assert.match(js, /\\ufeff/);
});
