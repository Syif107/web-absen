import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function kelas() {
    const set = new Set(['hidden']);
    return {
        add: (k) => set.add(k),
        remove: (k) => set.delete(k),
        contains: (k) => set.has(k),
        toggle: (k, paksa) => (paksa === undefined ? (set.has(k) ? set.delete(k) : set.add(k)) : (paksa ? set.add(k) : set.delete(k)))
    };
}

function konteksZona() {
    const elems = {};
    const buat = (id) => ({
        id,
        innerHTML: '',
        textContent: '',
        value: '',
        checked: false,
        disabled: false,
        files: [],
        options: [
            { value: 'zona_1', disabled: false },
            { value: 'zona_2', disabled: false },
            { value: 'zona_3', disabled: false },
            { value: 'zona_4', disabled: false },
            { value: 'zona_pusat_otonom', disabled: false }
        ],
        classList: kelas(),
        addEventListener() {},
        removeAttribute() {},
        setAttribute() {},
        focus() {},
        reset() {}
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
            getElementById: (id) => elems[id] || (elems[id] = buat(id)),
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

function muat(ctx) {
    vm.runInContext(read('js/zona.js'), ctx, { filename: 'js/zona.js' });
}

test('fase62 zona.html punya tombol dan modal Tambah/Edit dengan versi baru', () => {
    const html = read('zona.html');
    for (const id of [
        'btnTambahRelawanZona', 'btnEditRelawanZona', 'modalRelawanZona', 'formRelawanZona',
        'judulModalRelawan', 'inputFotoRelawan', 'btnPilihFotoRelawan', 'btnHapusFotoRelawan',
        'relawanFotoPreview', 'relawanNama', 'relawanJabatan', 'relawanOrg', 'relawanDaerah',
        'relawanZona', 'relawanNoHp', 'relawanNoKta', 'relawanAlamat', 'relawanKeterampilan',
        'relawanMasaMulai', 'relawanMasaSelesai', 'relawanHapusMasa', 'btnSimpanRelawanZona'
    ]) {
        assert.match(html, new RegExp(`id="${id}"`), `${id} wajib ada`);
    }
    assert.match(html, /js\/zona\.js\?v=3/);
    assert.match(html, /<meta name="theme-color" content="#4F46E5">/);
    assert.match(html, /<link rel="apple-touch-icon" href="assets\/icon\.png">/);
    assert.match(html, /<link rel="icon" type="image\/png" href="assets\/favicon\.png">/);
    assert.match(html, /fa-user-plus/);
    assert.match(html, /accept="image\/jpeg,image\/png,image\/webp"/);
    assert.match(html, /id="modalFoto"/, 'modal foto lama tetap dipakai');
});

test('fase62 js/zona.js memakai RPC baru dan tidak membaca tabel langsung', () => {
    const js = read('js/zona.js');
    for (const fn of [
        'zonaBukaModalTambah', 'zonaBukaModalEdit', 'zonaMuatDetailRelawan', 'zonaIsiFormDariDetail',
        'zonaKompresFoto', 'zonaPilihFotoRelawan', 'zonaUnggahFotoRelawan', 'zonaKumpulkanPayload',
        'zonaSimpanRelawan', 'zonaKunciZonaSelect'
    ]) {
        assert.match(js, new RegExp(`function ${fn}\\(`), `${fn} wajib ada`);
    }
    for (const rpc of ['zona_detail_relawan', 'zona_simpan_relawan']) {
        assert.match(js, new RegExp(`'${rpc}'`));
    }
    assert.match(js, /data-edit-relawan=/, 'tombol Edit di kartu tidak boleh hilang');
    assert.match(js, /function zonaBukaDialogFoto\(/);
    assert.match(js, /\/foto\/unggah/);
    assert.match(js, /image\/jpeg', 'image\/png', 'image\/webp/);
    assert.match(js, /12 \* 1024 \* 1024/);
    assert.doesNotMatch(js, /supabaseFetch\(/);
    assert.doesNotMatch(js, /\/rest\/v1\/(?!rpc\/)/);
});

test('fase62 dropdown zona terkunci ke zona aktif', () => {
    const { ctx } = konteksZona();
    muat(ctx);
    vm.runInContext("stateZona.zona = 'zona_2'; zonaKunciZonaSelect();", ctx);
    const hasil = vm.runInContext(`JSON.stringify({
        nilai: $z('relawanZona').value,
        disabled: $z('relawanZona').options.map((o) => o.disabled)
    })`, ctx);
    assert.deepEqual(JSON.parse(hasil), {
        nilai: 'zona_2',
        disabled: [true, false, true, true, true]
    });
});

test('fase62 payload Tambah dan Edit berbeda pada p_nip dan p_hapus_masa_kerja', () => {
    const { ctx, elems } = konteksZona();
    muat(ctx);
    vm.runInContext("stateZona.zona = 'zona_3'; stateZona.kode = 'KODE';", ctx);
    Object.assign(elems, {
        relawanNama: { value: 'Budi Santoso' },
        relawanJabatan: { value: 'Logistik' },
        relawanOrg: { value: 'DPD JOMBANG' },
        relawanDaerah: { value: 'JOMBANG' },
        relawanNoHp: { value: '0812345' },
        relawanNoKta: { value: 'kta-01' },
        relawanAlamat: { value: 'Jl. Contoh' },
        relawanKeterampilan: { value: 'Medis' },
        relawanMasaMulai: { value: '2026-12-01' },
        relawanMasaSelesai: { value: '2026-12-31' },
        relawanHapusMasa: { checked: false }
    });
    const tambah = JSON.parse(vm.runInContext("JSON.stringify(zonaKumpulkanPayload(null))", ctx));
    assert.equal(tambah.p_nip, null);
    assert.equal(tambah.p_nama, 'Budi Santoso');
    assert.equal(tambah.p_zona_asal, 'zona_3');
    assert.equal(tambah.p_no_kta, 'kta-01');
    assert.equal(tambah.p_hapus_masa_kerja, false);

    elems.relawanNip = { value: 'REL-MANUAL-ABCDEF1234' };
    elems.relawanHapusMasa = { checked: true };
    vm.runInContext("stateZona.modeRelawan = 'edit'", ctx);
    const edit = JSON.parse(vm.runInContext("JSON.stringify(zonaKumpulkanPayload('/foto/abc.jpg'))", ctx));
    assert.equal(edit.p_nip, 'REL-MANUAL-ABCDEF1234');
    assert.equal(edit.p_foto_path, '/foto/abc.jpg');
    assert.equal(edit.p_hapus_foto, false);
    assert.equal(edit.p_hapus_masa_kerja, true);
});

test('fase62 buka modal edit mengisi daftar pilihan dan memuat detail', async () => {
    const { ctx, elems } = konteksZona();
    muat(ctx);
    vm.runInContext(`
        stateZona.daftar = [
            { nip: 'NIP-1', nama: 'BUDI' },
            { nip: 'NIP-2', nama: 'SARI' }
        ];
        stateZona.kode = 'KODE';
        muatSemuaDetail = [];
        zonaRpc = async (nama, params) => {
            muatSemuaDetail.push({ nama, params });
            return { nip: 'NIP-2', nama: 'SARI', foto_path: '/foto/sari.jpg', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-31' };
        };
    `, ctx);
    await vm.runInContext("zonaBukaModalEdit('NIP-2')", ctx);
    const detail = JSON.parse(vm.runInContext('JSON.stringify(muatSemuaDetail)', ctx));
    assert.equal(detail[0].nama, 'zona_detail_relawan');
    assert.equal(JSON.stringify(detail[0].params), JSON.stringify({ p_kode: 'KODE', p_nip: 'NIP-2' }));
    assert.equal(elems.relawanNip.value, 'NIP-2');
    assert.equal(elems.relawanMasaMulai.value, '2026-12-01');
    assert.match(elems.pilihRelawanZona.innerHTML, /NIP-2/);
    assert.equal(elems.judulModalRelawan.textContent, 'Edit Data Relawan');
    assert.equal(vm.runInContext("stateZona.modeRelawan", ctx), 'edit');
});

test('fase62 simpan mengunggah foto lebih dulu lalu memanggil RPC dan memuat ulang daftar', async () => {
    const { ctx, elems } = konteksZona();
    muat(ctx);
    vm.runInContext(`
        stateZona.modeRelawan = 'tambah';
        stateZona.kode = 'KODE';
        stateZona.zona = 'zona_1';
        stateZona.fotoBaru = { size: 100 };
        urutan = [];
        zonaUnggahFotoRelawan = async () => { urutan.push('unggah'); return '/foto/hasil.jpg'; };
        zonaRpc = async (nama, params) => {
            urutan.push(nama);
            globalThis.__params = params;
            return { ok: true, nama: 'BUDI' };
        };
        muatDaftar = async (q) => { urutan.push('daftar:' + q); };
        zToast = (pesan, jenis) => { globalThis.__toast = { pesan, jenis }; };
    `, ctx);
    Object.assign(elems, { relawanNama: { value: 'BUDI' }, cariZona: { value: 'BUDI' } });
    await vm.runInContext('zonaSimpanRelawan()', ctx);
    assert.equal(vm.runInContext("JSON.stringify(urutan)", ctx), JSON.stringify(['unggah', 'zona_simpan_relawan', 'daftar:BUDI']));
    assert.equal(vm.runInContext('__params.p_foto_path', ctx), '/foto/hasil.jpg');
    assert.equal(vm.runInContext("__params.p_kode", ctx), 'KODE');
    assert.equal(vm.runInContext('__toast.jenis', ctx), 'sukses');
    assert.equal(vm.runInContext('stateZona.sedangMenyimpan', ctx), false);
});

test('fase62 tanggal setengah diisi ditolak tanpa RPC', async () => {
    const { ctx, elems } = konteksZona();
    muat(ctx);
    vm.runInContext(`
        globalThis.__dipanggil = false;
        globalThis.__toast = '';
        zonaRpc = async () => { globalThis.__dipanggil = true; return { ok: true }; };
        zToast = (pesan) => { globalThis.__toast = pesan; };
    `, ctx);
    Object.assign(elems, {
        relawanNama: { value: 'BUDI' },
        relawanMasaMulai: { value: '2026-12-01' },
        relawanMasaSelesai: { value: '' }
    });
    await vm.runInContext('zonaSimpanRelawan()', ctx);
    assert.equal(vm.runInContext('__dipanggil', ctx), false);
    assert.match(vm.runInContext('__toast', ctx), /mulai dan selesai/i);
});

test('fase62 cegah double submit saat masih menyimpan', async () => {
    const { ctx } = konteksZona();
    muat(ctx);
    vm.runInContext(`
        globalThis.__jumlah = 0;
        stateZona.sedangMenyimpan = true;
        zonaRpc = async () => { globalThis.__jumlah++; return { ok: true }; };
        relawanNama = { value: 'BUDI' };
    `, ctx);
    await vm.runInContext('zonaSimpanRelawan()', ctx);
    assert.equal(vm.runInContext('__jumlah', ctx), 0);
});
