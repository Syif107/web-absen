import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(join(root, p), 'utf8');

function konteksPj() {
    const elems = {};
    const buat = () => ({
        innerHTML: '',
        textContent: '',
        value: '',
        disabled: false,
        checked: false,
        classList: {
            add() {}, remove() {}, toggle() {}, contains: () => false
        },
        addEventListener() {},
        setAttribute() {},
        removeAttribute() {}
    });
    const ctx = {
        console,
        Date,
        setTimeout,
        clearTimeout,
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        document: {
            documentElement: { classList: { contains: () => false } },
            addEventListener: () => {},
            getElementById: (id) => elems[id] || (elems[id] = buat()),
            querySelectorAll: () => []
        },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        SUPABASE_URL: 'http://localhost',
        SUPABASE_ANON_KEY: 'anon'
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    return { ctx: vm.createContext(ctx), elems };
}

test('fase56 pj.html menyediakan modal edit relawan dan versi skrip baru', () => {
    const html = read('pj.html');
    for (const id of [
        'modalEditRelawan', 'formEditRelawan', 'editRelawanNip', 'editRelawanNama',
        'editRelawanJabatan', 'editRelawanOrg', 'editRelawanDaerah', 'editRelawanZona',
        'editRelawanNoHp', 'editRelawanAlamat', 'editRelawanNoKta', 'editRelawanKeterampilan',
        'btnSimpanEditRelawan'
    ]) {
        assert.match(html, new RegExp(`id="${id}"`), `${id} harus ada`);
    }
    assert.match(html, /js\/pj\.js\?v=15/);
    assert.match(html, /Asal DPD/);
    assert.match(html, /Jadwal referensi/);
    assert.match(html, /Absen tidak dibatasi jam/);
});

test('fase56 daftar PJ dan kandidat rekrut menampilkan Asal DPD sebelum Zona', () => {
    const { ctx, elems } = konteksPj();
    vm.runInContext(read('js/pj.js'), ctx, { filename: 'js/pj.js' });
    vm.runInContext(`
        statePj.tanggal = '2026-12-19';
        statePj.lokasi = 'Lokasi A';
        statePj.filterKehadiran = 'semua';
        statePj.relawan = [{
            nip: '111', nama: 'Budi', asal_organisasi: 'DPD JOMBANG', zona: 'zona_1',
            status_pagi: 'hadir', status_malam: 'belum', foto_url: '', foto_path: ''
        }];
        statePj.hasilCari = [{
            nip: '222', nama: 'Siti', asal_organisasi: 'DPC KABUH', zona: 'zona_2',
            bisa_direkrut: true, status_relawan: 'tetap'
        }];
        renderDaftarRelawan();
    `, ctx);
    const daftar = elems.pjDaftarRelawan.innerHTML;
    assert.match(daftar, /Asal DPD: DPD JOMBANG/);
    assert.ok(daftar.indexOf('Asal DPD: DPD JOMBANG') < daftar.indexOf('Zona: zona_1'));

    vm.runInContext('renderHasilCariRelawan();', ctx);
    const cari = elems.hasilCariRelawan.innerHTML;
    assert.match(cari, /Asal DPD: DPC KABUH/);
    assert.ok(cari.indexOf('Asal DPD: DPC KABUH') < cari.indexOf('Zona: zona_2'));
});

test('fase56 simpanEditRelawan mengirim payload pj_edit_relawan', async () => {
    const { ctx, elems } = konteksPj();
    vm.runInContext(read('js/pj.js'), ctx, { filename: 'js/pj.js' });
    vm.runInContext(`
        statePj.slug = 'lokasi-a';
        statePj.kode = 'KODE';
        muatSemua = async () => {};
        pjToast = () => {};
        pjRpc = async (nama, params) => {
            globalThis.__panggilan = globalThis.__panggilan || [];
            globalThis.__panggilan.push({ nama, params });
            return { ok: true };
        };
    `, ctx);
    Object.assign(elems, {
        editRelawanNip: { value: '111' },
        editRelawanNama: { value: 'Budi Santoso' },
        editRelawanJabatan: { value: 'Logistik' },
        editRelawanOrg: { value: 'DPD JOMBANG' },
        editRelawanDaerah: { value: 'JOMBANG' },
        editRelawanZona: { value: 'zona_1' },
        editRelawanNoHp: { value: '0812345' },
        editRelawanAlamat: { value: 'Jl. Contoh' },
        editRelawanNoKta: { value: 'KTA-01' },
        editRelawanKeterampilan: { value: 'Medis' },
        btnSimpanEditRelawan: { disabled: false, innerHTML: '' },
        modalEditRelawan: { classList: { add() {}, remove() {} } }
    });
    await vm.runInContext('simpanEditRelawan()', ctx);
    const panggilan = vm.runInContext('globalThis.__panggilan', ctx);
    assert.equal(panggilan[0].nama, 'pj_edit_relawan');
    assert.equal(panggilan[0].params.p_lokasi, 'lokasi-a');
    assert.equal(panggilan[0].params.p_kode, 'KODE');
    assert.equal(panggilan[0].params.p_nip, '111');
    assert.equal(panggilan[0].params.p_nama, 'Budi Santoso');
    assert.equal(panggilan[0].params.p_asal_organisasi, 'DPD JOMBANG');
    assert.equal(panggilan[0].params.p_zona_asal, 'zona_1');
});
