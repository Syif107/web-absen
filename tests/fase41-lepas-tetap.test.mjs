import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const sqlFase41 = () => read('db/fase41_lepas_tetap_belum_ditempatkan.sql');
const fungsiLepas = () => {
    const sql = sqlFase41();
    const mulai = sql.indexOf('CREATE OR REPLACE FUNCTION public.pj_lepas');
    assert.ok(mulai > 0, 'fungsi pj_lepas fase41 harus ada');
    return sql.slice(mulai, sql.indexOf('$$;', mulai));
};
const fungsiSimpanV5 = () => {
    const sql = sqlFase41();
    const mulai = sql.indexOf('CREATE OR REPLACE FUNCTION public.simpan_personel_v5');
    assert.ok(mulai > 0, 'fungsi simpan_personel_v5 fase41 harus ada');
    return sql.slice(mulai, sql.indexOf('$$;', mulai));
};

test('fase41 melonggarkan constraint tetap agar boleh belum ditempatkan', () => {
    const sql = sqlFase41();
    assert.match(sql, /DROP CONSTRAINT IF EXISTS master_relawan_tetap_wajib_isi_check/);
    assert.match(sql, /tgl_mulai_tugas IS NULL AND lokasi_tugas IS NULL/);
    assert.match(sql, /tgl_mulai_tugas IS NOT NULL AND lokasi_tugas IS NOT NULL/);
    assert.match(sql, /status_relawan <> 'tetap'/);
});

test('fase41 pj_lepas mengosongkan master secara lengkap tanpa mengubah status tetap', () => {
    const badan = fungsiLepas();
    assert.match(badan, /SET lokasi_tugas = NULL,[\s\S]*?pj_proyek = NULL,[\s\S]*?tgl_mulai_tugas = NULL,[\s\S]*?tgl_selesai_tugas = NULL/);
    assert.match(badan, /WHERE nip = v_rp\.nip[\s\S]*?AND lokasi_tugas = v_proyek\.nama/);
    assert.doesNotMatch(badan, /status_relawan\s*=\s*'temporer'/);
    assert.match(badan, /Alasan melepas relawan wajib diisi/);
    assert.doesNotMatch(badan, /DELETE FROM public\.absen_relawan_tetap/, 'riwayat absen tidak boleh dihapus saat lepas');
});

test('fase41 simpan_personel_v5 menerima tetap belum ditempatkan tapi menolak data separuh', () => {
    const badan = fungsiSimpanV5();
    assert.match(badan, /v_status = 'tetap' AND \(\(v_mulai IS NULL\) <> \(v_lokasi IS NULL\)\)/);
    assert.match(badan, /belum ditempatkan/);
    assert.match(badan, /v_status = 'tetap' AND v_mulai IS NOT NULL AND v_lokasi IS NOT NULL THEN/);
    assert.match(badan, /Relawan temporer, atau tetap tapi belum ditempatkan: tutup penugasan aktif/);
});

test('master.js mengizinkan tetap belum ditempatkan (hanya peringatan)', () => {
    const js = read('js/master.js');
    assert.match(js, /Peringatan: Relawan Tetap sebaiknya memiliki Tanggal Mulai dan Lokasi Tugas\. Data tetap akan disimpan/);
    assert.doesNotMatch(js, /Relawan Tetap wajib memiliki Tanggal Mulai dan Lokasi Tugas\./);
});
