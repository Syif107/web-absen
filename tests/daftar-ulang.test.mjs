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

test('form manual hanya menampilkan satu Bidang / Jabatan dan identitas yang perlu', () => {
    const html = read('master.html');
    const start = html.indexOf('id="modalEdit"');
    const end = html.indexOf('<!-- MODAL DETAIL PERSONEL -->');
    assert.ok(start > 0 && end > start, 'blok modal edit harus ditemukan');
    const form = html.slice(start, end);
    const labels = [...form.matchAll(/<label[^>]*>([\s\S]*?)<\/label>/g)]
        .map(match => match[1].replace(/<[^>]+>/g, '').trim());

    assert.equal(labels.filter(label => label === 'Bidang / Jabatan').length, 1);
    assert.equal(labels.includes('Keahlian / Bidang'), false);
    assert.equal(labels.includes('Jenis Personel'), false);
    assert.equal(labels.includes('NIK'), false);
    assert.equal(labels.includes('Tanggal Lahir'), false);
    assert.equal(labels.includes('Jenis Kelamin'), false);
    assert.equal(labels.includes('Pendidikan'), false);
    assert.equal(labels.includes('Catatan Identitas'), false);
    assert.equal(labels.includes('Zona Asal'), false);
    assert.equal(labels.filter(label => label === 'Zona').length, 1);
    assert.equal(labels.filter(label => label === 'NO KTA OPSHID / KTM').length, 1);
    assert.doesNotMatch(form, /editZonaAsalLama/);
    assert.equal((form.match(/id="editZonaAsal"/g) || []).length, 1);

    // Field lama tetap ada sebagai input tersembunyi agar data lama tidak terhapus saat edit.
    for (const id of ['editKeterampilan', 'editKategoriPersonel', 'editJabatanKhusus', 'editAlasanKhusus', 'editNik', 'editTglLahir', 'editJenisKelamin', 'editPendidikan', 'editCatatanIdentitas']) {
        assert.match(form, new RegExp(`id="${id}"`));
    }
    const js = read('js/master.js');
    assert.match(js, /async function simpanNoKtaManual/);
    assert.match(js, /no_kta: noKta/);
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
            nama: 'Budi Santoso', alamat: 'Jl. Mawar 1', zona_teks: 'Zona 2', zona_asal: 'zona_2',
            asal_organisasi: 'DPD Jombang', no_hp: '0812', no_kta: 'KTA-123',
            keterampilan: 'Las', foto_url: 'https://drive.google.com/file/d/abc/view', baris: 2
        }
    );
});

test('parser mempertahankan baris tanpa KTA dan mengenali zona pusat/otonom', () => {
    const js = read('js/master.js');
    const mulai = js.indexOf('let duData = [];');
    const akhir = js.indexOf('async function duUnduhFoto');
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(js.slice(mulai, akhir) + '\n;globalThis.duParseBaris = duParseBaris;', sandbox);

    const hasil = sandbox.duParseBaris([
        ['NAMA (sesuai KTP)', 'ALAMAT (sesuai KTP)', 'ZONA', 'DPD / OTONOM', 'NOMOR HANDPHONE', 'NOMOR KTA OPSHID', 'KEAHLIAN', 'FOTO DIRI'],
        ['Tanpa Kta', 'Jl. A', 'PUSAT / OTONOM', 'DPD', '0812', '', 'Las', ''],
        ['Dengan Kta', 'Jl. B', 'ZONA 4', 'DPD', '0813', '0003-632', 'Las', '']
    ]);
    assert.equal(hasil.length, 2);
    assert.equal(hasil[0].no_kta, '');
    assert.equal(hasil[0].zona_asal, 'zona_pusat_otonom');
    assert.equal(hasil[1].zona_asal, 'zona_4');
});

test('parser melaporkan baris bergeser sebagai dilewati, bukan hilang diam-diam', () => {
    const js = read('js/master.js');
    const mulai = js.indexOf('let duData = [];');
    const akhir = js.indexOf('async function duUnduhFoto');
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(js.slice(mulai, akhir) + '\n;globalThis.duParseBarisDetail = duParseBarisDetail;', sandbox);

    const hasil = sandbox.duParseBarisDetail([
        ['NAMA', 'ALAMAT', 'ZONA', 'DPD', 'HP', 'KTA', 'KEAHLIAN', 'FOTO'],
        ['', 'Mochammad Irawan Ghozali', 'ZONA 1', 'LUMAJANG', '0812', '0003-3168', 'Tukang batu', ''],
        ['Siti', 'Jl. Kenanga', '4', 'DPD Malang', '0899', 'KTM-9', 'Admin', '']
    ]);
    assert.equal(hasil.rows.length, 1);
    assert.equal(hasil.dilewati.length, 1);
    assert.equal(hasil.dilewati[0].baris, 2);
    assert.match(hasil.dilewati[0].alasan, /bergeser/);
});

test('parser menolak file yang header-nya tidak punya kolom NAMA', () => {
    const js = read('js/master.js');
    const mulai = js.indexOf('let duData = [];');
    const akhir = js.indexOf('async function duUnduhFoto');
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(js.slice(mulai, akhir) + '\n;globalThis.duParseBarisDetail = duParseBarisDetail;', sandbox);

    const hasil = sandbox.duParseBarisDetail([
        ['ALAMAT', 'ZONA', 'DPD', 'HP', 'KTA', 'KEAHLIAN', 'FOTO', 'X'],
        ['Jl. A', 'ZONA 1', 'DPD', '0812', '0001', 'Las', '', '']
    ]);
    assert.equal(hasil.adaHeader, true);
    assert.equal(hasil.peta.nama, undefined);
});

test('fase28 mengenali zona pusat/otonom sebagai kelompok tersendiri', () => {
    const sql = read('db/fase28_zona_pusat_otonom.sql');
    assert.match(sql, /zona_pusat_otonom/);
    assert.match(sql, /'pusat_otonom'/);
    assert.match(sql, /master_relawan_kategori_wilayah_check/);
    assert.doesNotMatch(sql, /WHEN v_zona = 'zona_pusat_otonom' THEN 'jombang'/);
    assert.match(sql, /Zona Pusat \/ Otonom/);
});

test('fase28 tetap memasukkan baris tanpa KTA dengan penanda dan melewati KTA berbeda', () => {
    const sql = read('db/fase28_zona_pusat_otonom.sql');
    assert.match(sql, /KTA\/KTM belum ada \(import daftar ulang\)/);
    assert.doesNotMatch(sql, /'no_kta kosong'/);
    assert.match(sql, /nama\+HP sama, KTA berbeda/);
});

test('tabel master menandai pendaftar yang belum punya KTA', () => {
    const js = read('js/master.js');
    assert.match(js, /KTA BELUM ADA/);
    assert.match(js, /tanpa_kta/);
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
