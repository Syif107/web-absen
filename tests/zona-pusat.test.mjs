import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('domain.js mengenal lima zona termasuk pusat/otonom', () => {
    const context = { window: {} };
    vm.createContext(context);
    vm.runInContext(read('js/domain.js'), context);
    const zona = context.window.RelawanDomain.ZONA;
    assert.deepEqual(Object.keys(zona), ['zona_1', 'zona_2', 'zona_3', 'zona_4', 'zona_pusat_otonom']);
    assert.equal(context.window.RelawanDomain.labelZona('zona_pusat_otonom'), 'Zona Pusat / Otonom');
});

test('form master menampilkan kartu dan pilihan zona pusat/otonom', () => {
    const html = read('master.html');
    assert.match(html, /id="ringkasanMasterPusat"/);
    assert.match(html, /filterMasterZona\('zona_pusat_otonom'\)/);
    const opsi = html.match(/<option value="zona_pusat_otonom">Zona Pusat \/ Otonom<\/option>/g) || [];
    assert.equal(opsi.length, 4, 'filter, organisasi, merge, dan edit harus punya opsi yang sama');
    assert.match(html, /lg:grid-cols-7/);
});

test('master.js memetakan zona pusat ke kategori pusat_otonom, bukan jombang', () => {
    const src = read('js/master.js');
    const badan = src.match(/function kategoriWilayahOtomatisMaster[\s\S]*?\n}/)[0];
    const normalisasiKunciMaster = (nilai) => String(nilai || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const fn = new Function('normalisasiKunciMaster', `${badan}; return kategoriWilayahOtomatisMaster;`)(normalisasiKunciMaster);
    assert.equal(fn('PUSAT', 'JOMBANG', 'zona_pusat_otonom'), 'pusat_otonom');
    assert.equal(fn('DPD JOMBANG', 'JOMBANG', 'zona_pusat_otonom'), 'pusat_otonom');
    assert.equal(fn('PUSAT', 'JOMBANG', 'zona_1'), 'jombang');
    assert.equal(fn('DPD', 'MALANG', 'zona_2'), 'luar_jombang');
});

test('kartu ringkasan dan label zona pusat terpasang di master', () => {
    const src = read('js/master.js');
    assert.match(src, /ringkasanMasterPusat: countZona\('zona_pusat_otonom'\)/);
    assert.match(src, /zona_pusat_otonom: \{ label: 'Zona Pusat \/ Otonom' \}/);
    assert.match(src, /if \(zonaAsalEfektif\(row\) === 'zona_pusat_otonom'\) return 'pusat_otonom'/);
});

test('peringkat dan seragam memberi warna/label untuk zona pusat', () => {
    assert.match(read('js/peringkat.js'), /zona_pusat_otonom' \? 'text-amber-600/);
    assert.match(read('js/seragam.js'), /zona_pusat_otonom: 'Zona Pusat \/ Otonom'/);
});

test('fase27 dan fase28 mengganti v4 dengan drop lebih dulu', () => {
    for (const file of ['db/fase27_daftar_ulang.sql', 'db/fase28_zona_pusat_otonom.sql']) {
        const sql = read(file);
        const drop = sql.indexOf('DROP VIEW IF EXISTS public.v_personel_terpadu_v4');
        const create = sql.indexOf('CREATE OR REPLACE VIEW public.v_personel_terpadu_v4');
        assert.ok(drop > -1 && drop < create, `${file} harus drop v4 sebelum create`);
    }
});

test('artefak rilis fase26-29 tersedia', () => {
    assert.match(read('deploy/scripts/rilis-fase26-29.sh'), /--jalankan/);
    assert.match(read('deploy/scripts/rilis-fase26-29.sh'), /verifikasi-rilis-fase26-29\.sql/);
    assert.match(read('deploy/scripts/verifikasi-rilis-fase26-29.sql'), /zona_pusat_otonom/);
    assert.match(read('deploy/RILIS-FASE26-29.md'), /Rollback/);
});

test('fase29 menjaga zona pusat dari resolver wilayah otomatis', () => {
    const sql = read('db/fase29_resolver_zona_pusat.sql');
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.wilayah_personel_terpadu/);
    assert.match(sql, /p_zona_manual/);
    assert.match(sql, /'zona_pusat_otonom', 'pusat_otonom'/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.wilayah_personel_terpadu/);
});
