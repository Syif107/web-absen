import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function konteksPj() {
    const elems = {};
    const buat = () => ({
        innerHTML: '', textContent: '', value: '', disabled: false,
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        addEventListener() {}, setAttribute() {}, removeAttribute() {}
    });
    const ctx = {
        console, Date, setTimeout, clearTimeout,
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

test('fase57 modal edit punya input masa kerja dan skrip versi baru', () => {
    const html = read('pj.html');
    for (const id of ['editRelawanMasaMulai', 'editRelawanMasaSelesai', 'editRelawanMasaInfo']) {
        assert.match(html, new RegExp(`id="${id}"`), `${id} harus ada`);
    }
    assert.match(html, /js\/pj\.js\?v=18/);
});

test('fase57 label sisa masa kerja konsisten', () => {
    const { ctx } = konteksPj();
    vm.runInContext(read('js/pj.js'), ctx, { filename: 'js/pj.js' });
    const hasil = vm.runInContext(`JSON.stringify({
        aktif: labelSisaMasaKerja({ status_masa_kerja: 'aktif', sisa_hari: 12 }),
        nol: labelSisaMasaKerja({ status_masa_kerja: 'aktif', sisa_hari: 0 }),
        berakhir: labelSisaMasaKerja({ status_masa_kerja: 'berakhir', sisa_hari: -2 }),
        belum: labelSisaMasaKerja({ status_masa_kerja: 'belum' })
    })`, ctx);
    assert.deepEqual(JSON.parse(hasil), {
        aktif: 'Sisa 12 hari lagi',
        nol: 'Berakhir hari ini',
        berakhir: 'Masa kerja sudah berakhir',
        belum: 'Masa kerja belum diisi'
    });
});

test('fase57 simpan mengirim p_tgl_mulai dan p_tgl_selesai', async () => {
    const { ctx, elems } = konteksPj();
    vm.runInContext(read('js/pj.js'), ctx, { filename: 'js/pj.js' });
    vm.runInContext(`
        statePj.slug = 'lokasi-a';
        statePj.kode = 'KODE';
        muatSemua = async () => {};
        pjToast = () => {};
        pjRpc = async (nama, params) => {
            globalThis.__panggilan = { nama, params };
            return { ok: true, status_masa_kerja: 'aktif', sisa_hari: 12 };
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
        editRelawanMasaMulai: { value: '2026-12-01' },
        editRelawanMasaSelesai: { value: '2026-12-31' },
        btnSimpanEditRelawan: { disabled: false, innerHTML: '' },
        modalEditRelawan: { classList: { add() {}, remove() {} } }
    });
    await vm.runInContext('simpanEditRelawan()', ctx);
    const panggilan = vm.runInContext('globalThis.__panggilan', ctx);
    assert.equal(panggilan.nama, 'pj_edit_relawan');
    assert.equal(panggilan.params.p_tgl_mulai, '2026-12-01');
    assert.equal(panggilan.params.p_tgl_selesai, '2026-12-31');
});

test('fase57 tanggal setengah diisi ditolak sebelum RPC', async () => {
    const { ctx, elems } = konteksPj();
    vm.runInContext(read('js/pj.js'), ctx, { filename: 'js/pj.js' });
    vm.runInContext(`
        statePj.slug = 'lokasi-a';
        statePj.kode = 'KODE';
        globalThis.__dipanggil = false;
        globalThis.__toast = '';
        pjRpc = async () => { globalThis.__dipanggil = true; return { ok: true }; };
        pjToast = (pesan) => { globalThis.__toast = pesan; };
    `, ctx);
    Object.assign(elems, {
        editRelawanNip: { value: '111' },
        editRelawanNama: { value: 'Budi Santoso' },
        editRelawanMasaMulai: { value: '2026-12-01' },
        editRelawanMasaSelesai: { value: '' },
        btnSimpanEditRelawan: { disabled: false, innerHTML: '' }
    });
    await vm.runInContext('simpanEditRelawan()', ctx);
    assert.equal(vm.runInContext('globalThis.__dipanggil', ctx), false);
    assert.match(vm.runInContext('globalThis.__toast', ctx), /tanggal mulai dan selesai/i);
});
