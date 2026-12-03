import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('migrasi fase27 menambah kolom daftar ulang dan RPC import', () => {
    const sql = read('db/fase27_daftar_ulang.sql');
    assert.match(sql, /ADD COLUMN IF NOT EXISTS status_pendaftaran/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS no_kta/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS foto_path/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.impor_daftar_ulang/);
    assert.match(sql, /'temporer', 'daftar_ulang'/);
});

test('import daftar ulang hanya muncul saat kartu Relawan Tetap aktif', () => {
    const js = read('js/master.js');
    const html = read('master.html');
    assert.match(html, /id="btnImportDaftarUlang"/);
    assert.match(html, /id="modalImportDaftarUlang"/);
    assert.match(js, /tombolImpor\.classList\.toggle\('hidden', nilai !== 'tetap'\)/);
});

test('parser daftar ulang mengenali 8 kolom formulir dan hyperlink Excel', () => {
    const js = read('js/master.js');
    for (const kolom of ['nama', 'alamat', 'zona_asal', 'asal_organisasi', 'no_hp', 'no_kta', 'keterampilan', 'foto_url']) {
        assert.match(js, new RegExp(`${kolom}: \\[`));
    }
    assert.match(js, /cell\.l && cell\.l\.Target/);
    assert.match(js, /\/foto\/unduh/);
});

test('endpoint foto dibatasi admin dan hanya menerima host Google', () => {
    const py = read('deploy/foto-service/app.py');
    assert.match(py, /def admin_sah/);
    assert.match(py, /\/rpc\/fase17_admin/);
    assert.match(py, /HOST_DIIZINKAN/);
    assert.match(py, /drive\.google\.com/);
});

test('deploy menyediakan layanan foto dan rute Caddy', () => {
    const compose = read('deploy/docker-compose.yml');
    const caddy = read('deploy/caddy/Caddyfile');
    assert.match(compose, /foto:/);
    assert.match(compose, /foto_data:/);
    assert.match(compose, /GOOGLE_SERVICE_ACCOUNT_FILE/);
    assert.match(caddy, /handle \/foto\/\*/);
    assert.match(caddy, /reverse_proxy foto:8081/);
});

test('pendaftar daftar ulang ikut tampil di keranjang Relawan Tetap', () => {
    const js = read('js/master.js');
    assert.match(js, /status === 'tetap' \|\| status === 'daftar_ulang'/);
    assert.match(js, /status_pendaftaran/);
    assert.match(js, /PENDAFTAR/);
});

test('ringkasan zona mengikuti tipe relawan yang sedang aktif', () => {
    const js = read('js/master.js');
    const html = read('master.html');
    assert.match(js, /const scope = tipe \? masterData\.filter\(row => cocokTipeRelawan\(row, tipe\)\) : masterData/);
    assert.match(js, /ringkasanMasterGlobalLabel/);
    assert.match(html, /id="ringkasanMasterGlobalLabel"/);
});

test('service account tidak ikut git', () => {
    const ignore = read('.gitignore');
    assert.match(ignore, /deploy\/foto-service\/service-account\.json/);
});

test('parser mengubah header formulir menjadi objek 8 kolom', () => {
    const js = read('js/master.js');
    const mulai = js.indexOf('let duData = [];');
    const akhir = js.indexOf('async function duUnduhFoto');
    assert.ok(mulai > 0 && akhir > mulai, 'bagian parser tidak ditemukan');
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(js.slice(mulai, akhir) + '\n;globalThis.duParseBaris = duParseBaris;', sandbox);

    const hasil = sandbox.duParseBaris([
        ['NAMA', 'ALAMAT', 'ZONA', 'DPD/OTONOM', 'NO HANDPHONE', 'NO KTA OPSHID', 'KEAHLIAN', 'FOTO DIRI'],
        ['Budi Santoso', 'Jl. Mawar 1', 'Zona 2', 'DPD Jombang', '0812', 'kta-123', 'Las', 'https://drive.google.com/file/d/abc/view']
    ]);
    assert.equal(hasil.length, 1);
    assert.deepEqual(
        JSON.parse(JSON.stringify(hasil[0])),
        {
            nama: 'Budi Santoso', alamat: 'Jl. Mawar 1', zona_asal: 'zona_2',
            asal_organisasi: 'DPD Jombang', no_hp: '0812', no_kta: 'KTA-123',
            keterampilan: 'Las', foto_url: 'https://drive.google.com/file/d/abc/view'
        }
    );
});

test('parser tanpa header memakai urutan kolom formulir', () => {
    const js = read('js/master.js');
    const mulai = js.indexOf('let duData = [];');
    const akhir = js.indexOf('async function duUnduhFoto');
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(js.slice(mulai, akhir) + '\n;globalThis.duParseBaris = duParseBaris;', sandbox);

    const hasil = sandbox.duParseBaris([['Siti', 'Jl. Kenanga', '4', 'DPD Malang', '0899', 'KTM-9', 'Admin', '']]);
    assert.equal(hasil[0].zona_asal, 'zona_4');
    assert.equal(hasil[0].no_kta, 'KTM-9');
});
