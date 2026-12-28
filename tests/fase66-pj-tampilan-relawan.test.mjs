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
        innerHTML: '', textContent: '', value: '', disabled: false, checked: false,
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

test('fase66 pj.html menghapus input terlihat Keterampilan dan memindahkan saran proyek ke Bidang / Jabatan', () => {
    const html = read('pj.html');
    assert.doesNotMatch(html, />Keterampilan</);
    assert.match(html, />Bidang \/ Jabatan</);
    assert.match(html, /type="hidden" id="editRelawanKeterampilan"/);
    assert.match(html, /id="listBidangProyek"/);
    for (const opsi of ['Helper', 'Tukang', 'Operator', 'Teknisi']) {
        assert.match(html, new RegExp(`value="${opsi}"`));
    }
    assert.match(html, /class="sticky top-0 z-20[^"]*"[\s\S]*?id="cariPantauan"/);
});

test('fase66 daftar relawan PJ menampilkan Nama, Asal DPD, Zona, Bidang, dan Masa Kerja secara jelas', () => {
    const { ctx, elems } = konteksPj();
    vm.runInContext(read('js/pj.js'), ctx, { filename: 'js/pj.js' });
    vm.runInContext(`
        statePj.tanggal = '2026-12-28';
        statePj.lokasi = 'Lokasi Proyek A';
        statePj.filterKehadiran = 'semua';
        statePj.relawan = [{
            nip: '111',
            nama: 'Budi Santoso',
            asal_organisasi: 'DPD JOMBANG',
            zona: 'zona_1',
            jabatan: 'Tukang',
            status_masa_kerja: 'aktif',
            sisa_hari: 10,
            masa_kerja_mulai: '2026-12-01',
            masa_kerja_selesai: '2027-01-07',
            status_pagi: 'belum',
            status_malam: 'belum',
            foto_url: '',
            foto_path: ''
        }];
        renderDaftarRelawan();
    `, ctx);
    const html = elems.pjDaftarRelawan.innerHTML;
    assert.match(html, /Budi Santoso/);
    assert.match(html, /Asal DPD: DPD JOMBANG/);
    assert.match(html, /Zona: zona_1/);
    assert.match(html, /Bidang: Tukang/);
    assert.match(html, /Masa Kerja: Sisa 10 hari lagi/);
});

test('fase66 migrasi SQL menambah keterampilan, jabatan, dan masa_kerja_mulai ke pj_daftar_relawan', () => {
    const sql = read('db/fase66_pj_daftar_relawan_bidang.sql');
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.pj_daftar_relawan\(text, text, date\)/);
    assert.match(sql, /keterampilan text/);
    assert.match(sql, /jabatan text/);
    assert.match(sql, /masa_kerja_mulai date/);
});

test('fase66 halaman pj, zona, dan akun-pj menampilkan kalimat sakral di bagian tengah atas', () => {
    for (const file of ['pj.html', 'zona.html', 'akun-pj.html']) {
        assert.match(read(file), /Atas Berkat Rochmat Alloh Yang Maha Kuasa/, `${file} harus memuat kalimat sakral`);
    }
    const pjHtml = read('pj.html');
    assert.match(pjHtml, /id="pjTanggalRiwayat"/);
    assert.match(pjHtml, /value="tanggal"/);
});
