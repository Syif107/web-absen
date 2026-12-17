import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const sqlFase39 = () => read('db/fase39_audit_dan_konsistensi_absen_pj.sql');

test('fase39 menyediakan jejak audit pembatalan absen PJ', () => {
    const sql = sqlFase39();
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.absen_pj_audit/);
    assert.match(sql, /CHECK \(aksi IN \('absen', 'batal'\)\)/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.absen_pj_audit FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /INSERT INTO public\.absen_pj_audit/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_absen_pj_audit/);
    assert.match(sql, /fase17_admin\(\)/);
});

test('fase39 memakai tanggal Jakarta dan membersihkan penugasan_id menggantung', () => {
    const sql = sqlFase39();
    const mulai = sql.indexOf('CREATE OR REPLACE FUNCTION public.pj_pindahkan_penugasan');
    assert.ok(mulai > 0, 'fungsi pj_pindahkan_penugasan harus ada');
    const badan = sql.slice(mulai, sql.indexOf('$$;', mulai));
    assert.match(badan, /v_hari date := public\.tanggal_jakarta\(\)/);
    assert.doesNotMatch(badan, /current_date/, 'tanggal Jakarta wajib dipakai, bukan current_date server');
    assert.match(badan, /SET penugasan_id = NULL/);
    assert.match(badan, /FOR UPDATE/);
    assert.match(badan, /sudah berada di lokasi/);
});

test('fase39 mengunci permintaan transfer sebelum diputuskan', () => {
    const sql = sqlFase39();
    const mulai = sql.indexOf('CREATE OR REPLACE FUNCTION public.pj_putuskan_transfer');
    assert.ok(mulai > 0, 'fungsi pj_putuskan_transfer harus ada');
    const badan = sql.slice(mulai, sql.indexOf('$$;', mulai));
    assert.match(badan, /FROM public\.relawan_transfer\s+WHERE id = p_id\s+FOR UPDATE/);
    assert.match(badan, /status NOT IN \('menunggu_pemilik', 'menunggu_penerima'\)/);
});

test('fase39 mengirim lokasi asal absen pada daftar relawan PJ', () => {
    const sql = sqlFase39();
    const mulai = sql.indexOf('CREATE FUNCTION public.pj_daftar_relawan');
    assert.ok(mulai > 0, 'fungsi pj_daftar_relawan harus dibuat ulang');
    const badan = sql.slice(mulai, sql.indexOf('$$;', mulai));
    assert.match(badan, /lokasi_pagi text/);
    assert.match(badan, /lokasi_malam text/);
    assert.match(badan, /ap\.lokasi_tugas/);
    assert.match(badan, /am\.lokasi_tugas/);
});

test('fase39 menutup lagi jalur lepas langsung', () => {
    assert.match(sqlFase39(), /REVOKE ALL ON FUNCTION public\.pj_lepas\(text, text, text\)/);
});

test('halaman PJ menyediakan lepas beralasan dan sadar lokasi absen', () => {
    const js = read('js/pj.js');
    assert.match(js, /async function pjLepas\(btn\)/);
    assert.match(js, /pjRpc\('pj_lepas'/, 'fase40 membuka lepas terkendali');
    assert.match(js, /function tombolSesi\(row, sesi, status, jam, lokasi\)/);
    assert.match(js, /row\.lokasi_pagi/);
    assert.match(js, /row\.lokasi_malam/);
    assert.match(js, /tercatat di/);
});

test('backup admin menyertakan absen tetap dan riwayat penugasan PJ', () => {
    const js = read('js/app.js');
    for (const tabel of ['absen_relawan_tetap', 'relawan_penugasan', 'relawan_transfer', 'relawan_masa_kerja']) {
        assert.match(js, new RegExp(`supabaseFetchAll\\('${tabel}\\?select=\\*`), `backup harus mengambil ${tabel}`);
        assert.match(js, new RegExp(`${tabel}: `), `backup harus menyimpan ${tabel}`);
    }
});