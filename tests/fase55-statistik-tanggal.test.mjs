import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => fs.readFileSync(join(root, path), 'utf8');

function konteksStatistik() {
    const elemen = () => ({
        classList: { add() {}, remove() {}, contains: () => false },
        addEventListener() {},
        value: '',
        innerHTML: '',
        textContent: ''
    });
    const ctx = {
        console,
        Date,
        setTimeout,
        clearTimeout,
        document: {
            addEventListener() {},
            documentElement: { classList: { contains: () => false } },
            getElementById: () => elemen()
        },
        Chart: class {
            constructor() { this.destroy = () => {}; this.update = () => {}; }
        },
        showToast: () => {}
    };
    ctx.Chart.defaults = { font: {}, color: '', scale: { grid: {} } };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    return vm.createContext(ctx);
}

test('loadStatistikData tidak menampilkan toast jaringan karena tanggalLokalHariIni hilang', async () => {
    const toasts = [];
    const ctx = konteksStatistik();
    ctx.showToast = (msg, type) => toasts.push({ msg, type });
    ctx.supabaseFetchAll = async () => ({ status: 'success', data: [] });
    ctx.terapkanFilterLokasi = async (url) => url;
    ctx.getAksesUser = async () => ({ role: 'admin', lokasi: null });
    ctx.batasiPersonelKeLogTerlihat = (master) => master;

    vm.runInContext(read('js/domain.js'), ctx, { filename: 'js/domain.js' });
    vm.runInContext(read('js/statistik.js'), ctx, { filename: 'js/statistik.js' });
    vm.runInContext('computeAll = () => {};', ctx);

    await vm.runInContext('loadStatistikData()', ctx);

    assert.deepEqual(toasts, []);
});

test('statistik memakai helper tanggal bersama, bukan fungsi milik riwayat.js', () => {
    const ctx = konteksStatistik();
    vm.runInContext(read('js/domain.js'), ctx, { filename: 'js/domain.js' });
    vm.runInContext(read('js/statistik.js'), ctx, { filename: 'js/statistik.js' });

    const hariIni = vm.runInContext('tanggalLokalHariIni()', ctx);
    const hasil = vm.runInContext('rentangDuaBelasBulanStatistik()', ctx);

    assert.match(hariIni, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(hasil.mulai, /^\d{4}-\d{2}-01$/);
    assert.match(hasil.selesai, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(hasil.mulai < hasil.selesai);
    assert.match(read('js/domain.js'), /global\.tanggalLokalHariIni\s*=\s*tanggalLokalHariIni/);
    assert.doesNotMatch(read('js/riwayat.js'), /function tanggalLokalHariIni\(/);
});
