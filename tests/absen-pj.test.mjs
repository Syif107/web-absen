import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase31 menyediakan absen PJ per lokasi dengan kode akses terpisah', () => {
    const sql = read('db/fase31_absen_pj_lokasi.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.proyek_kode_akses/);
    assert.match(sql, /kode_akses_hash/);
    assert.match(sql, /crypt\(trim\(p_kode\), v_hash\)/);
    assert.match(sql, /gen_salt\('bf'/);
    // Hash tidak boleh bisa dibaca peran anon/authenticated.
    assert.match(sql, /REVOKE ALL ON TABLE public\.proyek_kode_akses FROM PUBLIC, anon, authenticated/);
    for (const rpc of ['pj_identitas', 'pj_daftar_relawan', 'pj_absen', 'pj_hapus_absen', 'pj_cari_master', 'pj_rekrut', 'pj_lepas']) {
        assert.match(sql, new RegExp(`FUNCTION public\\.${rpc}\\(`), `RPC ${rpc} harus ada`);
    }
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.pj_absen\(text, text, text, text\) TO anon, authenticated/);
});

test('fase31 mengizinkan sesi Malam dan menegakkan satu penugasan terbuka per relawan', () => {
    const sql = read('db/fase31_absen_pj_lokasi.sql');
    assert.match(sql, /CHECK \(sesi IN \('Pagi', 'Siang', 'Malam'\)\)/);
    assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS idx_relawan_penugasan_satu_terbuka[\s\S]*?WHERE tgl_selesai IS NULL/);
});

test('RPC admin lokasi hanya untuk admin dan menolak kode pendek', () => {
    const sql = read('db/fase31_absen_pj_lokasi.sql');
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.admin_simpan_lokasi[\s\S]*?\n\$\$;/)[0];
    assert.match(badan, /IF NOT public\.fase17_admin\(\) THEN/);
    assert.match(badan, /char_length\(v_kode\) < 6/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.admin_simpan_lokasi\(uuid, text, text, text, boolean, text\) FROM PUBLIC, anon/);
});

test('fase32 menyediakan perpindahan dua pihak dan pesan PJ', () => {
    const sql = read('db/fase32_transfer_relawan_pj.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.relawan_transfer/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.pj_pesan/);
    assert.match(sql, /CHECK \(status IN \('menunggu_pemilik', 'menunggu_penerima', 'disetujui', 'ditolak', 'dibatalkan'\)\)/);
    // Dua tahap persetujuan: PJ asal lalu PJ tujuan.
    assert.match(sql, /IF v_tr\.status = 'menunggu_pemilik' THEN[\s\S]*?v_proyek\.nama <> v_tr\.dari_lokasi[\s\S]*?status = 'menunggu_penerima'/);
    assert.match(sql, /IF v_proyek\.nama <> v_tr\.ke_lokasi THEN[\s\S]*?pj_pindahkan_penugasan/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.relawan_transfer FROM PUBLIC, anon/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.pj_pesan FROM PUBLIC, anon/);
    for (const rpc of ['pj_ajukan_transfer', 'pj_putuskan_transfer', 'pj_batalkan_transfer', 'pj_transfer_daftar', 'pj_pesan_daftar', 'pj_pesan_baca']) {
        assert.match(sql, new RegExp(`FUNCTION public\\.${rpc}\\(`), `RPC ${rpc} harus ada`);
    }
});

test('fase33 memberi tiap lokasi jadwal sesi sendiri yang bisa diubah PJ', () => {
    const sql = read('db/fase33_jadwal_pj_riwayat.sql');
    assert.match(sql, /jam_mulai_pagi\s+time NOT NULL DEFAULT '08:00'/);
    assert.match(sql, /jam_selesai_pagi time NOT NULL DEFAULT '16:00'/);
    assert.match(sql, /jam_mulai_malam time NOT NULL DEFAULT '20:00'/);
    assert.match(sql, /jam_selesai_malam time NOT NULL DEFAULT '23:00'/);
    assert.match(sql, /FUNCTION public\.pj_jadwal_simpan\(/);
    assert.match(sql, /FUNCTION public\.admin_simpan_jadwal\(/);
    // PJ hanya boleh mengubah jadwal lokasinya sendiri (lewat kode akses).
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.pj_jadwal_simpan[\s\S]*?\n\$\$;/)[0];
    assert.match(badan, /v_proyek := public\.pj_lokasi_validasi\(p_lokasi, p_kode\)/);
    assert.match(badan, /Durasi satu sesi minimal 30 menit/);
});

test('fase33 memakai waktu Jakarta dan menolak absen di luar jam sesi', () => {
    const sql = read('db/fase33_jadwal_pj_riwayat.sql');
    assert.match(sql, /AT TIME ZONE 'Asia\/Jakarta'/);
    const absen = sql.match(/CREATE OR REPLACE FUNCTION public\.pj_absen\([\s\S]*?\n\$\$;/)[0];
    assert.match(absen, /IF v_jam < v_mulai OR v_jam > v_selesai THEN/);
    assert.match(absen, /v_tgl date := public\.tanggal_jakarta\(\)/);
});

test('fase33 menyediakan pintu masuk kode tunggal, riwayat, dan ringkasan grafik', () => {
    const sql = read('db/fase33_jadwal_pj_riwayat.sql');
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_masuk\(p_kode text\)/);
    assert.match(sql, /Kode akses dipakai lebih dari satu lokasi/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_riwayat\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_ringkasan\(/);
    // Riwayat tidak boleh dimuat tanpa batas rentang.
    assert.match(sql, /Rentang riwayat maksimal 93 hari/);
    // Halaman PJ tidak memakai view/tabel admin.
    assert.doesNotMatch(sql, /GRANT SELECT ON TABLE public\.proyek/);
});
