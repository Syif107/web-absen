import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function buatElemen(extra = {}) {
    const kelas = new Set();
    return {
        textContent: '', innerHTML: '', value: '', children: [],
        classList: {
            add: (c) => kelas.add(c),
            remove: (c) => kelas.delete(c),
            toggle: (c, aktif) => { if (aktif) kelas.add(c); else kelas.delete(c); },
            contains: (c) => kelas.has(c)
        },
        getContext: () => ({}),
        ...extra
    };
}

function buatKonteksDashboard({ search = '', rpcResult } = {}) {
    const anakLain = buatElemen();
    const section = buatElemen();
    section.classList.add('hidden');
    const elems = {
        loadingOverlay: buatElemen(),
        dashboardKonten: buatElemen({ children: [anakLain, section] }),
        sectionProyeksiTenaga: section,
        chartProyeksiTenaga: buatElemen(),
        proyeksiTotal: buatElemen(),
        proyeksi30: buatElemen(),
        proyeksi60: buatElemen(),
        proyeksi90: buatElemen(),
        proyeksi91: buatElemen(),
        proyeksiTanggalRef: buatElemen()
    };
    const state = {
        panggilan: [],
        toast: [],
        fetch: 0,
        chart: { dibuat: 0, dihancurkan: 0, konfigurasi: null }
    };

    function ChartStub(ctx, config) {
        state.chart.dibuat++;
        state.chart.konfigurasi = config;
        this.destroy = () => { state.chart.dihancurkan++; };
    }
    ChartStub.defaults = { font: {}, color: '', scale: { grid: {} } };

    const ctx = {
        console, URL, URLSearchParams, setTimeout, clearTimeout, Math, Date, Number, String, Array, JSON,
        document: {
            documentElement: { classList: { contains: () => false } },
            addEventListener: () => {},
            getElementById: (id) => elems[id] || null
        },
        window: {
            location: { search, href: `http://localhost/index.html${search}`, pathname: '/index.html' },
            RelawanDomain: { PROYEK_KHUSUS: ['Proyek Khusus'], labelZona: (zona) => zona || '' },
            open: () => null
        },
        Chart: ChartStub,
        callSupabaseRpc: async (nama, params) => {
            state.panggilan.push({ nama, params });
            return rpcResult;
        },
        showToast: (pesan, tipe) => state.toast.push({ pesan, tipe }),
        supabaseFetch: async () => { state.fetch++; throw new Error('supabaseFetch tidak boleh dipanggil di tab proyeksi'); },
        supabaseFetchAll: async () => { state.fetch++; throw new Error('supabaseFetchAll tidak boleh dipanggil di tab proyeksi'); },
        normalizeNama: (nama) => String(nama || '').toUpperCase().trim()
    };
    ctx.globalThis = ctx;
    return { ctx: vm.createContext(ctx), elems, state, anakLain, section };
}

const hasilContoh = {
    status: 'success',
    tanggal_referensi: '2026-12-20',
    total_aktif: 9,
    bucket: [
        { kode: '0_30', label: '0–30 hari', nilai: 3 },
        { kode: '31_60', label: '31–60 hari', nilai: 2 },
        { kode: '61_90', label: '61–90 hari', nilai: 2 },
        { kode: '91_plus', label: '91+ hari', nilai: 2 }
    ]
};

test('menu sidebar menaruh Proyeksi Tenaga Relawan setelah Executive Dashboard', () => {
    const app = read('js/app.js');
    assert.match(app, /\{ href: 'index\.html', icon: 'fa-chart-pie', label: 'Executive Dashboard' \},\s*\{ href: 'index\.html\?tab=proyeksi', icon: 'fa-user-clock', label: 'Proyeksi Tenaga Relawan' \}/);
    assert.doesNotMatch(app, /label: 'Sisa Masa Kerja'/);
    assert.ok(app.indexOf('Proyeksi Tenaga Relawan') < app.indexOf('Pencatatan & Absensi'), 'item harus di kategori Dashboard & Ringkasan');
});

test('index.html memuat section proyeksi tersembunyi, KPI, kanvas, dan versi aset baru', () => {
    const html = read('index.html');
    assert.match(html, /id="sectionProyeksiTenaga" class="hidden /);
    assert.match(html, /id="dashboardKonten"/);
    for (const id of ['chartProyeksiTenaga', 'proyeksiTotal', 'proyeksi30', 'proyeksi60', 'proyeksi90', 'proyeksi91', 'proyeksiTanggalRef']) {
        assert.match(html, new RegExp(`id="${id}"`), `${id} harus ada di index.html`);
    }
    assert.ok(html.indexOf('id="dashboardKonten"') < html.indexOf('id="sectionProyeksiTenaga"'), 'section harus di dalam konten dashboard');
    assert.match(html, /js\/dashboard\.js\?v=44/);
    assert.match(html, /js\/app\.js\?v=46/);
});

test('mode proyeksi hanya aktif untuk ?tab=proyeksi', async () => {
    const proyeksi = buatKonteksDashboard({ search: '?tab=proyeksi' });
    vm.runInContext(read('js/dashboard.js'), proyeksi.ctx, { filename: 'js/dashboard.js' });
    assert.equal(vm.runInContext('modeProyeksiTenaga()', proyeksi.ctx), true);

    for (const search of ['', '?tab=lain', '?status=tetap']) {
        const biasa = buatKonteksDashboard({ search });
        vm.runInContext(read('js/dashboard.js'), biasa.ctx, { filename: 'js/dashboard.js' });
        assert.equal(vm.runInContext('modeProyeksiTenaga()', biasa.ctx), false, `search ${search} harus mode biasa`);
    }
});

test('tampilkanProyeksiTenaga menyembunyikan panel dashboard lain dan menampilkan section', () => {
    const { ctx, anakLain, section, elems } = buatKonteksDashboard({ search: '?tab=proyeksi' });
    vm.runInContext(read('js/dashboard.js'), ctx, { filename: 'js/dashboard.js' });
    assert.equal(section.classList.contains('hidden'), true, 'awal: section tersembunyi');
    assert.equal(anakLain.classList.contains('hidden'), false);

    vm.runInContext('tampilkanProyeksiTenaga(true)', ctx);
    assert.equal(anakLain.classList.contains('hidden'), true, 'panel lain disembunyikan');
    assert.equal(section.classList.contains('hidden'), false, 'section ditampilkan');
    assert.equal(elems.loadingOverlay.classList.contains('hidden'), false, 'overlay awal dari HTML belum disembunyikan');

    vm.runInContext('tampilkanProyeksiTenaga(false)', ctx);
    assert.equal(anakLain.classList.contains('hidden'), false);
    assert.equal(section.classList.contains('hidden'), true);
});

test('muatProyeksiTenaga memanggil RPC admin, mengisi KPI dan grafik batang', async () => {
    const { ctx, elems, state } = buatKonteksDashboard({ search: '?tab=proyeksi', rpcResult: hasilContoh });
    vm.runInContext(read('js/dashboard.js'), ctx, { filename: 'js/dashboard.js' });
    await vm.runInContext('muatProyeksiTenaga()', ctx);

    assert.equal(state.panggilan.length, 1);
    assert.equal(state.panggilan[0].nama, 'admin_proyeksi_tenaga_relawan');
    assert.equal(elems.proyeksiTotal.textContent, '9');
    assert.equal(elems.proyeksi30.textContent, '3');
    assert.equal(elems.proyeksi60.textContent, '2');
    assert.equal(elems.proyeksi90.textContent, '2');
    assert.equal(elems.proyeksi91.textContent, '2');
    assert.equal(elems.proyeksiTanggalRef.textContent, 'Per 2026-12-20');

    assert.equal(state.chart.dibuat, 1);
    const konfig = state.chart.konfigurasi;
    assert.equal(konfig.type, 'bar');
    assert.deepEqual(Array.from(konfig.data.labels), ['0–30 hari', '31–60 hari', '61–90 hari', '91+ hari']);
    assert.deepEqual(Array.from(konfig.data.datasets[0].data), [3, 2, 2, 2]);
    assert.match(konfig.options.plugins.title.text, /Distribusi Sisa Masa Kerja/);
    assert.equal(state.toast.length, 0);
});

test('muatProyeksiTenaga menampilkan toast saat RPC gagal tanpa melempar', async () => {
    const { ctx, elems, state } = buatKonteksDashboard({
        search: '?tab=proyeksi',
        rpcResult: { status: 'error', message: 'Hanya admin yang boleh melihat proyeksi tenaga relawan' }
    });
    vm.runInContext(read('js/dashboard.js'), ctx, { filename: 'js/dashboard.js' });
    await vm.runInContext('muatProyeksiTenaga()', ctx);

    assert.equal(state.toast.length, 1);
    assert.match(state.toast[0].pesan, /Hanya admin/);
    assert.equal(state.toast[0].tipe, 'error');
    assert.equal(elems.proyeksiTotal.textContent, '');
    assert.equal(state.chart.dibuat, 0, 'grafik tidak boleh dibuat saat gagal');
});

test('loadDashboardData di tab proyeksi hanya memanggil RPC proyeksi (tanpa fetch dashboard)', async () => {
    const { ctx, elems, state } = buatKonteksDashboard({ search: '?tab=proyeksi', rpcResult: hasilContoh });
    vm.runInContext(read('js/dashboard.js'), ctx, { filename: 'js/dashboard.js' });
    await vm.runInContext('loadDashboardData()', ctx);

    assert.equal(state.fetch, 0, 'fetch dashboard tidak boleh jalan di tab proyeksi');
    assert.equal(state.panggilan.length, 1);
    assert.equal(elems.proyeksiTotal.textContent, '9');
    assert.equal(elems.loadingOverlay.classList.contains('hidden'), true, 'overlay harus kembali tersembunyi');
});

function jalankanInjectNav(pathname, search) {
    const app = read('js/app.js');
    const awal = app.indexOf('function injectFeatureNavigation() {');
    const akhir = app.indexOf('// ==========================================\n// 5B. AKSES UI', awal);
    assert.ok(awal > 0 && akhir > awal, 'fungsi injectFeatureNavigation harus ditemukan di js/app.js');
    const desktopNav = { children: [], innerHTML: '', appendChild(el) { this.children.push(el); } };
    const ctx = {
        console, URLSearchParams,
        document: {
            querySelector: (sel) => (sel === '#sidebar nav' ? desktopNav : null),
            createElement: (tag) => ({ tag, className: '', textContent: '', innerHTML: '', href: '' })
        },
        window: { location: { pathname, search } }
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(app.slice(awal, akhir), ctx);
    vm.runInContext('injectFeatureNavigation()', ctx);
    return desktopNav.children;
}

test('sidebar menandai Proyeksi Tenaga Relawan aktif pada ?tab=proyeksi', () => {
    const anchors = jalankanInjectNav('/index.html', '?tab=proyeksi').filter((el) => el.tag === 'a');
    const aktif = anchors.filter((a) => a.className.includes('bg-indigo-50')).map((a) => a.href);
    assert.deepEqual(Array.from(aktif), ['index.html?tab=proyeksi']);
    assert.ok(anchors.some((a) => /Proyeksi Tenaga Relawan/.test(a.innerHTML)));
    assert.ok(!anchors.some((a) => /Sisa Masa Kerja Relawan/.test(a.innerHTML)));
});

test('sidebar tetap menandai Executive Dashboard aktif di luar tab proyeksi', () => {
    for (const search of ['', '?status=tetap']) {
        const anchors = jalankanInjectNav('/index.html', search).filter((el) => el.tag === 'a');
        const aktif = anchors.filter((a) => a.className.includes('bg-indigo-50')).map((a) => a.href);
        assert.deepEqual(Array.from(aktif), ['index.html'], `search ${search}`);
    }
    const master = jalankanInjectNav('/master.html', '').filter((el) => el.tag === 'a')
        .filter((a) => a.className.includes('bg-indigo-50')).map((a) => a.href);
    assert.deepEqual(Array.from(master), ['master.html']);
});
