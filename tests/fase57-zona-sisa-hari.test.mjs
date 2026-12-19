import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const js = readFileSync(join(root, 'js/zona.js'), 'utf8');

test('fase57 simpan masa kerja zona memperbarui sisa_hari di kartu', async () => {
    const potongan = js.match(/async function simpanMasaKerja[\s\S]*?\n}/)[0];
    const input = {
        'mulai-111': { value: '2026-12-01' },
        'selesai-111': { value: '2026-12-31' }
    };
    const stateZona = {
        kode: 'kode123',
        tanggal: '2026-12-19',
        daftar: [{ nip: '111', nama: 'Budi', status_masa_kerja: 'belum', sisa_hari: null }]
    };
    let kartuHasil = null;
    const panggilan = [];
    const fn = new Function(
        '$z', 'zonaRpc', 'stateZona', 'perbaruiKartu', 'perbaruiPenghitung', 'zToast',
        `${potongan}\nreturn simpanMasaKerja;`
    )(
        (id) => input[id] || null,
        async (nama, params) => {
            panggilan.push({ nama, params });
            return {
                ok: true, nip: '111', nama: 'Budi',
                tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-31',
                status: 'aktif', sisa_hari: 12
            };
        },
        stateZona,
        (nip, hasil) => { kartuHasil = { nip, hasil }; },
        () => {},
        () => {}
    );

    await fn('111');
    assert.equal(panggilan[0].nama, 'zona_simpan_masa_kerja');
    assert.deepEqual(panggilan[0].params, {
        p_kode: 'kode123', p_nip: '111',
        p_tgl_mulai: '2026-12-01', p_tgl_selesai: '2026-12-31'
    });
    assert.equal(stateZona.daftar[0].status_masa_kerja, 'aktif');
    assert.equal(stateZona.daftar[0].sisa_hari, 12);
    assert.equal(kartuHasil.nip, '111');
    assert.equal(kartuHasil.hasil.sisa_hari, 12);
});
