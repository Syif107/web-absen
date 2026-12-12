import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('PJ menandai masa kerja menyusul tanpa mematikan tombol absen', () => {
    const html = read('pj.html');
    assert.match(html, /id="pjBannerMenyusul"/);

    const js = read('js/pj.js');
    assert.match(js, /masa_kerja_menyusul/);
    assert.match(js, /status_masa_kerja/);
    assert.match(js, /function labelMasaKerja/);
    assert.match(js, /function renderBannerMenyusul/);

    // tombol absen tidak boleh bergantung pada status masa kerja
    const tombol = js.match(/function tombolSesi[\s\S]*?\n}/)[0];
    assert.doesNotMatch(tombol, /masa_kerja/);

    const rekrut = js.match(/async function pjRekrut[\s\S]*?\n}/)[0];
    assert.match(rekrut, /masa kerja menyusul/);
    assert.match(rekrut, /masa_kerja_menyusul === true/);
});


test('fase36: pj_cari_master menampilkan status masa kerja tanpa memblokir rekrut', () => {
    const sql = read('db/fase36_pj_masa_kerja_menyusul.sql');
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.pj_cari_master\(text, text, text, integer\)/);
    assert.match(sql, /status_masa_kerja text/);
    assert.match(sql, /'belum'[\s\S]*'akan_datang'[\s\S]*'berakhir'[\s\S]*'aktif'/);
    // bisa_direkrut tidak boleh menyebut relawan_masa_kerja
    const blok = sql.match(/\(m\.status_relawan = 'tetap' AND rb\.nip IS NULL\)/);
    assert.ok(blok, 'bisa_direkrut harus hanya bergantung status tetap + penugasan terbuka');
    assert.match(sql, /LEFT JOIN public\.relawan_masa_kerja mk ON mk\.nip = m\.nip/);
});

test('fase36: pj_rekrut menerima relawan tanpa masa kerja dan menandainya menyusul', () => {
    const sql = read('db/fase36_pj_masa_kerja_menyusul.sql');
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.pj_rekrut[\s\S]*?\n\$\$;/)[0];
    assert.doesNotMatch(badan, /RAISE EXCEPTION[^;]*masa kerja/i, 'rekrut tidak boleh menolak karena masa kerja');
    assert.match(badan, /v_menyusul := v_mk\.nip IS NULL/);
    assert.match(badan, /coalesce\(p_tgl_mulai, v_mk\.tgl_mulai, public\.tanggal_jakarta\(\)\)/);
    assert.match(badan, /'masa_kerja_menyusul', v_menyusul/);
    assert.match(badan, /sumber_penetapan[\s\S]*'penugasan'/);
});

test('fase36: pj_daftar_relawan memakai LEFT JOIN dan tetap menampilkan yang menyusul', () => {
    const sql = read('db/fase36_pj_masa_kerja_menyusul.sql');
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.pj_daftar_relawan\(text, text, date\)/);
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.pj_daftar_relawan[\s\S]*?\n\$\$;/)[0];
    assert.match(badan, /LEFT JOIN public\.relawan_masa_kerja mk ON mk\.nip = rp\.nip/);
    assert.doesNotMatch(badan, /(?<!LEFT )JOIN public\.relawan_masa_kerja/, 'masa kerja tidak boleh jadi filter');
    assert.doesNotMatch(badan, /v_tgl BETWEEN mk\.tgl_mulai AND mk\.tgl_selesai\s*$/m);
    assert.match(badan, /masa_kerja_menyusul boolean/);
    assert.match(badan, /\(mk\.nip IS NULL OR v_tgl NOT BETWEEN mk\.tgl_mulai AND mk\.tgl_selesai\)/);
});

test('fase36: tindak lanjut lewat RPC admin, bukan trigger penolak absen', () => {
    const sql = read('db/fase36_pj_masa_kerja_menyusul.sql');
    assert.doesNotMatch(sql, /CREATE TRIGGER/i, 'K3: absen tidak boleh diblokir trigger');
    assert.doesNotMatch(sql, /wajib_masa_kerja/i);
    assert.doesNotMatch(sql, /CREATE OR REPLACE VIEW public\.v_absen_tetap/i);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_absen_tetap_tanpa_masa_kerja/);
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.admin_absen_tetap_tanpa_masa_kerja[\s\S]*?\n\$\$;/)[0];
    assert.match(badan, /IF NOT public\.fase17_admin\(\) THEN/);
    assert.match(badan, /mk\.nip IS NULL[\s\S]*NOT BETWEEN mk\.tgl_mulai AND mk\.tgl_selesai/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_absen_tetap_tanpa_masa_kerja\(date, date\) FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_absen_tetap_tanpa_masa_kerja\(date, date\) TO authenticated/);
});

test('grant RPC tidak terbuka untuk PUBLIC', () => {
    const sql = read('db/fase36_pj_masa_kerja_menyusul.sql');
    for (const fn of ['pj_cari_master(text, text, text, integer)', 'pj_rekrut(text, text, text, date)', 'pj_daftar_relawan(text, text, date)']) {
        assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn.replace(/[().]/g, '\\$&')} FROM PUBLIC, anon, authenticated`));
        assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn.replace(/[().]/g, '\\$&')} TO anon, authenticated`));
    }
});
