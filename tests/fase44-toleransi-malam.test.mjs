import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase44 memberi toleransi Malam s.d. 01:00 tanpa mengubah Pagi', () => {
    const sql = read('db/fase44_toleransi_malam_01.sql');
    const badan = sql.match(/CREATE OR REPLACE FUNCTION public\.pj_absen\([\s\S]*?\n\$\$;/)[0];

    assert.match(badan, /IF v_sesi = 'Pagi' THEN[\s\S]*?v_selesai := v_proyek\.jam_selesai_pagi/);
    assert.match(badan, /ELSE[\s\S]*?v_mulai := v_proyek\.jam_mulai_malam[\s\S]*?v_selesai := greatest\(v_proyek\.jam_selesai_malam, time '01:00'\)/);
    assert.doesNotMatch(badan, /v_selesai := greatest\(v_proyek\.jam_selesai_pagi/);

    // Tanggal tetap Jakarta hari berjalan, selaras dengan RPC lain.
    assert.match(badan, /v_tgl date := public\.tanggal_jakarta\(\)/);
    assert.match(badan, /v_jam time := public\.jam_jakarta\(\)/);
    assert.match(badan, /RAISE EXCEPTION 'Sesi % hanya bisa diisi antara % dan % \(sekarang %\)'/);
    assert.match(badan, /to_char\(v_selesai, 'HH24:MI'\)/);

    // Hak akses RPC tidak berubah.
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.pj_absen\(text, text, text, text\) TO anon, authenticated/);
});

test('fase44 menyelaraskan jam tutup yang ditampilkan ke PJ', () => {
    const sql = read('db/fase44_toleransi_malam_01.sql');
    const identitas = sql.match(/CREATE OR REPLACE FUNCTION public\.pj_identitas\([\s\S]*?\n\$\$;/)[0];
    assert.match(identitas, /'malam_selesai', to_char\(greatest\(v_proyek\.jam_selesai_malam, time '01:00'\), 'HH24:MI'\)/);
    assert.match(identitas, /'malam_selesai_tertulis', to_char\(v_proyek\.jam_selesai_malam, 'HH24:MI'\)/);
    assert.match(identitas, /'server_tanggal', public\.tanggal_jakarta\(\)/);
    // pj_hapus_absen sengaja tidak diredefinisi agar pembatalan tetap konsisten.
    assert.doesNotMatch(sql, /FUNCTION public\.pj_hapus_absen\(/);
});

test('logika jendela fase44: Malam diterima sampai 01:00, Pagi tetap 08:00-16:00', () => {
    const menit = (teks) => {
        const [h, m] = String(teks).split(':').map(Number);
        return h * 60 + m;
    };
    const didalam = (jam, mulai, selesai) => {
        const a = menit(mulai), b = menit(selesai), j = menit(jam);
        return a < b ? j >= a && j <= b : j >= a || j <= b;
    };
    const jadwal = { pagi_mulai: '08:00', pagi_selesai: '16:00', malam_mulai: '19:00', malam_selesai: '00:00' };
    const efektif = (jadwal.malam_mulai < jadwal.malam_selesai)
        ? jadwal.malam_selesai
        : (menit('01:00') > menit(jadwal.malam_selesai) ? '01:00' : jadwal.malam_selesai);

    // Kasus yang gagal sebelumnya.
    assert.equal(didalam('00:19', jadwal.malam_mulai, efektif), true);
    assert.equal(didalam('00:59', jadwal.malam_mulai, efektif), true);
    assert.equal(didalam('01:00', jadwal.malam_mulai, efektif), true);
    assert.equal(didalam('01:01', jadwal.malam_mulai, efektif), false);

    // Pagi tidak berubah.
    assert.equal(didalam('08:00', jadwal.pagi_mulai, jadwal.pagi_selesai), true);
    assert.equal(didalam('16:00', jadwal.pagi_mulai, jadwal.pagi_selesai), true);
    assert.equal(didalam('00:19', jadwal.pagi_mulai, jadwal.pagi_selesai), false);
});
