import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const dashboardSrc = readFileSync(resolve(root, 'js/dashboard.js'), 'utf8');
const indexHtml = readFileSync(resolve(root, 'index.html'), 'utf8');

const PROYEKSI_IDS = [
    'loadingOverlay', 'dashboardKonten', 'sectionProyeksiTenaga', 'chartProyeksiTenaga',
    'proyeksiTanggalRef', 'proyeksiKonteks', 'proyeksiPeriode', 'proyeksiKontrolBulan',
    'proyeksiKontrolKustom', 'proyeksiBulan', 'proyeksiTahun', 'proyeksiDari', 'proyeksiSampai',
    'proyeksiLokasi', 'btnTerapkanProyeksi', 'proyeksiZona1', 'proyeksiZona2', 'proyeksiZona3',
    'proyeksiZona4', 'proyeksiZonaOtonom', 'modalProyeksiTanggal', 'modalProyeksiJudul',
    'modalProyeksiSub', 'modalProyeksiThead', 'modalProyeksiTbody', 'modalProyeksiTotal'
];

const OLD_IDS = ['proyeksiTotal', 'proyeksi30', 'proyeksi60', 'proyeksi90', 'proyeksi91'];
const OLD_TEXTS = ['Berakhir ≤ 30 Hari', '31–60 Hari', '61–90 Hari', '91+ Hari'];

const hasilChart = {
    status: 'success',
    tanggal_referensi: '2026-12-20',
    dari: '2026-12-01', sampai: '2026-12-02', lokasi: '',
    titik: [
        { tanggal: '2026-12-01', jumlah: 5 },
        { tanggal: '2026-12-02', jumlah: 7 }
    ],
    zona: [
        { zona: 'zona_1', label: 'Zona 1', jumlah: 3 },
        { zona: 'zona_2', label: 'Zona 2', jumlah: 2 },
        { zona: 'zona_3', label: 'Zona 3', jumlah: 0 },
        { zona: 'zona_4', label: 'Zona 4', jumlah: 1 },
        { zona: 'zona_pusat_otonom', label: 'Pusat / Otonom', jumlah: 4 }
    ]
};
const hasilTanggalRaw = [
    { nip: '1', nama: 'Budi', zona: 'zona_1', masa_mulai: '2026-11-01', masa_selesai: '2026-12-31', lokasi_proyek: 'Lokasi A' },
    { nip: '2', nama: 'Siti', zona: 'zona_2', masa_mulai: '2026-12-01', masa_selesai: '2026-12-15', lokasi_proyek: '' }
];

// Objek yang dihasilkan kode di vm context berada di realm berbeda; bandingkan melalui JSON.
const jsonSama = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));

function buatElemen(extra = {}) {
    const _c = new Set();
    const el = {
        _listener: {},
        classList: {
            add(...cls) { cls.forEach((c) => _c.add(c)); },
            remove(...cls) { cls.forEach((c) => _c.delete(c)); },
            toggle(cls, paksa) {
                if (paksa === undefined) {
                    const now = _c.has(cls);
                    if (now) _c.delete(cls); else _c.add(cls);
                    return !now;
                }
                if (paksa) _c.add(cls); else _c.delete(cls);
                return paksa;
            },
            contains(cls) { return _c.has(cls); }
        },
        addEventListener(ev, fn) { this._listener[ev] = fn; },
        removeEventListener() {},
        disabled: false,
        getContext: () => ({}),
        innerHTML: '',
        value: '',
        textContent: '',
        options: { add() { } },
        style: {},
        ...extra
    };
    return el;
}

function buatKonteksDashboard({ search = '', rpcHandler } = {}) {
    const state = { panggilan: [], fetch: 0, toast: [] };
    const elems = {};
    for (const id of PROYEKSI_IDS) elems[id] = buatElemen();
    elems.dashboardKonten = buatElemen({ children: [buatElemen(), elems.sectionProyeksiTenaga] });
    const context = {
        console, URL, URLSearchParams, setTimeout, clearTimeout, Math, Date, Number, String, Array, JSON, Intl,
        document: {
            documentElement: { classList: { contains: () => false } },
            addEventListener: () => { },
            getElementById: (id) => elems[id] || null
        },
        window: {
            location: { search, href: 'http://localhost/index.html' + search },
            RelawanDomain: {},
            open: () => { }
        },
        state,
        Chart: {
            defaults: { font: { family: '' }, color: '', scale: { grid: { color: '' } } },
            dibuat: null,
            dihancurkan: 0,
            lastConfig: null
        },
        callSupabaseRpc: async (nama, params) => {
            state.panggilan.push({ nama, params });
            return state.rpcHandler ? state.rpcHandler(nama, params) : undefined;
        },
        showToast: (pesan, tipe) => { state.toast.push({ pesan, tipe }); },
        escapeHTML: (v) => String(v),
        escapeAttribute: (v) => String(v),
        supabaseFetch: () => { state.fetch++; throw new Error('supabaseFetch dipanggil'); },
        supabaseFetchAll: () => { state.fetch++; throw new Error('supabaseFetchAll dipanggil'); }
    };
    context.Chart = function (canvas, config) {
        context.Chart.dibuat = config;
        context.Chart.dihancurkan++;
        context.Chart.lastConfig = config;
        return { destroy: () => { context.Chart.dihancurkan++; } };
    };
    context.Chart.defaults = { font: { family: '' }, color: '', scale: { grid: { color: '' } } };
    context.Chart.dibuat = null;
    context.Chart.dihancurkan = 0;
    context.Chart.lastConfig = null;
    return { context, state, elems };
}

function jalankanDashboard(context) {
    const ctx = createContext(context);
    runInContext(dashboardSrc, ctx);
    return ctx;
}

// ---------- Tes statis index.html ----------
test('fase59 UI: index.html memiliki elemen baru dan tidak ada elemen lama', () => {
    for (const id of PROYEKSI_IDS) {
        assert.ok(indexHtml.includes(`id="${id}"`), `id=${id} harus ada di index.html`);
    }
    for (const id of OLD_IDS) {
        assert.ok(!indexHtml.includes(`id="${id}"`), `id lama ${id} tidak boleh ada`);
    }
    for (const t of OLD_TEXTS) {
        assert.ok(!indexHtml.includes(t), `teks lama '${t}' tidak boleh ada`);
    }
    assert.ok(indexHtml.includes('js/dashboard.js?v=45'), 'index.html harus memuat dashboard v=45');
    assert.ok(indexHtml.includes('js/app.js?v=46'), 'app.js tetap v=46');
    assert.ok(indexHtml.includes('onclick="tutupModalProyeksiTanggal()"'), 'tutup modal pakai inline handler');
});

// --------- Tes helper via VM ----------
test('fase59 UI: rentangBulanProyeksi dan tanggalJakartaProyeksi', () => {
    const { context } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    jsonSama(ctx.rentangBulanProyeksi(2026, 2), { dari: '2026-02-01', sampai: '2026-02-28' });
    jsonSama(ctx.rentangBulanProyeksi(2024, 2), { dari: '2024-02-01', sampai: '2024-02-29' });
    jsonSama(ctx.rentangBulanProyeksi(2026, 12), { dari: '2026-12-01', sampai: '2026-12-31' });
    assert.strictEqual(ctx.rentangBulanProyeksi(2026, 13), null);
    assert.strictEqual(ctx.rentangBulanProyeksi(2026, 0), null);
    assert.strictEqual(ctx.tanggalJakartaProyeksi(new Date('2026-12-20T18:30:00Z')), '2026-12-21');
});

test('fase59 UI: modeProyeksiTenaga deteksi tab', () => {
    const { context } = buatKonteksDashboard({ search: '' });
    const ctx = jalankanDashboard(context);
    assert.strictEqual(ctx.modeProyeksiTenaga(), false);
    const c2 = buatKonteksDashboard({ search: '?tab=lain' });
    const ctx2 = jalankanDashboard(c2.context);
    assert.strictEqual(ctx2.modeProyeksiTenaga(), false);
    const c3 = buatKonteksDashboard({ search: '?status=tetap' });
    const ctx3 = jalankanDashboard(c3.context);
    assert.strictEqual(ctx3.modeProyeksiTenaga(), false);
    const c4 = buatKonteksDashboard({ search: '?tab=proyeksi' });
    const ctx4 = jalankanDashboard(c4.context);
    assert.strictEqual(ctx4.modeProyeksiTenaga(), true);
});

// ---------- Tes siapkanKontrolProyeksi ----------
test('fase59 UI: siapkanKontrolProyeksi kontrol + opsi lokasi', async () => {
    const { context, state, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    ctx.window.location.search = '?tab=proyeksi';
    elems.proyeksiLokasi.value = '';
    let rpcLokasi = null;
    const rpcHandler = async (nama, params) => {
        if (nama === 'admin_daftar_lokasi') {
            rpcLokasi = params;
            return { status: 'success', raw: [{ nama: 'Lokasi A', aktif: true }, { nama: 'Lokasi B', aktif: false }] };
        }
        return undefined;
    };
    state.rpcHandler = rpcHandler;
    await ctx.siapkanKontrolProyeksi('2026-12-20');
    assert.strictEqual(elems.proyeksiBulan.value, '12');
    assert.strictEqual(elems.proyeksiTahun.value, '2026');
    assert.ok(elems.proyeksiBulan.innerHTML.includes('Desember'), 'bulan Desember harus ada');
    assert.ok(elems.proyeksiTahun.innerHTML.includes('2025'), 'tahun 2025 harus ada');
    assert.ok(elems.proyeksiTahun.innerHTML.includes('2028'), 'tahun 2028 harus ada');
    assert.strictEqual(elems.proyeksiDari.value, '2026-12-01');
    assert.strictEqual(elems.proyeksiSampai.value, '2026-12-31');
    assert.ok(elems.proyeksiKontrolKustom.classList.contains('hidden'), 'kontrol kustom default hidden');
    jsonSama(rpcLokasi, {});
    assert.ok(elems.proyeksiLokasi.innerHTML.includes('Semua Lokasi'));
    assert.ok(elems.proyeksiLokasi.innerHTML.includes('Lokasi A'));
    assert.ok(elems.proyeksiLokasi.innerHTML.includes('Lokasi B (nonaktif)'));
    assert.strictEqual(elems.proyeksiKontrolKustom.classList.contains('hidden'), true);
});

// ---------- Tes muatProyeksiTenaga ----------
test('fase59 UI: muatProyeksiTenaga mode bulan', async () => {
    const { context, state, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    elems.proyeksiBulan.value = '12';
    elems.proyeksiTahun.value = '2026';
    let rpcChart = null;
    const rpcHandler = async (nama, params) => {
        if (nama === 'admin_proyeksi_tenaga_relawan') { rpcChart = params; return hasilChart; }
        return undefined;
    };
    state.rpcHandler = rpcHandler;
    await ctx.muatProyeksiTenaga();
    jsonSama(rpcChart, { p_dari: '2026-12-01', p_sampai: '2026-12-31' });
    assert.strictEqual(elems.proyeksiZona1.textContent, '3');
    assert.strictEqual(elems.proyeksiZona2.textContent, '2');
    assert.strictEqual(elems.proyeksiZona3.textContent, '0');
    assert.strictEqual(elems.proyeksiZona4.textContent, '1');
    assert.strictEqual(elems.proyeksiZonaOtonom.textContent, '4');
    assert.strictEqual(elems.proyeksiTanggalRef.textContent, 'Aktif per 2026-12-20');
    assert.ok(elems.proyeksiKonteks.textContent.includes('Semua Lokasi'));
    assert.ok(elems.proyeksiKonteks.textContent.includes('2026-12-01 s.d. 2026-12-02'));
    assert.strictEqual(ctx.Chart.dibuat.type, 'bar');
    jsonSama(ctx.Chart.dibuat.data.labels, ['01', '02']);
    jsonSama(ctx.Chart.dibuat.data.datasets[0].data, [5, 7]);
    assert.ok(String(ctx.Chart.dibuat.options.plugins.title.text).includes('Proyeksi Tenaga'));
});

test('fase59 UI: muatProyeksiTenaga mode kustom + lokasi dan validasi', async () => {
    const { context, state, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    elems.proyeksiPeriode.value = 'kustom';
    elems.proyeksiDari.value = '2026-12-10';
    elems.proyeksiSampai.value = '2026-12-20';
    elems.proyeksiLokasi.value = 'Lokasi A';
    let rpcKustom = null;
    const rpcHandler = async (nama, params) => {
        if (nama === 'admin_proyeksi_tenaga_relawan') { rpcKustom = params; return hasilChart; }
        return undefined;
    };
    state.rpcHandler = rpcHandler;
    await ctx.muatProyeksiTenaga();
    jsonSama(rpcKustom, { p_dari: '2026-12-10', p_sampai: '2026-12-20', p_lokasi: 'Lokasi A' });

    // dari > sampai
    state.panggilan = [];
    elems.proyeksiDari.value = '2026-12-20';
    elems.proyeksiSampai.value = '2026-12-10';
    await ctx.muatProyeksiTenaga();
    const toastAwal = state.toast[state.toast.length - 1];
    assert.ok(String(toastAwal.pesan).includes('sebelum tanggal mulai'));
    assert.ok(state.toast.some((t) => t.tipe === 'error'));
    jsonSama(state.panggilan.filter((p) => p.nama === 'admin_proyeksi_tenaga_relawan'), []);

    // 93 hari (dihalangi)
    state.panggilan = [];
    elems.proyeksiDari.value = '2026-01-01';
    elems.proyeksiSampai.value = '2026-04-04';
    await ctx.muatProyeksiTenaga();
    assert.ok(state.toast.some((t) => String(t.pesan).includes('maksimal 93 hari') && t.tipe === 'error'));
    jsonSama(state.panggilan.filter((p) => p.nama === 'admin_proyeksi_tenaga_relawan'), []);

    // 92 hari (diterima)
    state.panggilan = [];
    elems.proyeksiDari.value = '2026-01-01';
    elems.proyeksiSampai.value = '2026-04-03';
    await ctx.muatProyeksiTenaga();
    assert.ok(state.panggilan.some((p) => p.nama === 'admin_proyeksi_tenaga_relawan'));
});

// ---------- Tes klik grafik buka modal ----------
test('fase59 UI: klik batang buka modal drilldown', async () => {
    const { context, state, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    elems.proyeksiBulan.value = '12';
    elems.proyeksiTahun.value = '2026';
    const rpcHandler = async (nama, params) => {
        if (nama === 'admin_proyeksi_tenaga_relawan') return hasilChart;
        if (nama === 'admin_proyeksi_tenaga_tanggal') return { status: 'success', raw: hasilTanggalRaw };
        return undefined;
    };
    state.rpcHandler = rpcHandler;
    await ctx.muatProyeksiTenaga();
    ctx.Chart.dibuat.options.onClick({}, [{ index: 1 }], {});
    await new Promise((r) => setTimeout(r, 0));
    const panggilanTanggal = state.panggilan.filter((p) => p.nama === 'admin_proyeksi_tenaga_tanggal');
    jsonSama(panggilanTanggal[0].params, { p_tanggal: '2026-12-02' });
    assert.strictEqual(elems.modalProyeksiTanggal.classList.contains('hidden'), false);
    assert.ok(elems.modalProyeksiTbody.innerHTML.includes('Budi'));
    assert.ok(elems.modalProyeksiTbody.innerHTML.includes('Siti'));
    assert.strictEqual(elems.modalProyeksiTotal.textContent, 'Total: 2 Relawan');
});

test('fase59 UI: bukaProyeksiTanggal dengan lokasi terpilih', async () => {
    const { context, state, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    elems.proyeksiBulan.value = '12';
    elems.proyeksiTahun.value = '2026';
    elems.proyeksiLokasi.value = 'Lokasi A';
    const rpcHandler = async (nama, params) => {
        if (nama === 'admin_proyeksi_tenaga_relawan') return hasilChart;
        if (nama === 'admin_proyeksi_tenaga_tanggal') return { status: 'success', raw: [] };
        return undefined;
    };
    state.rpcHandler = rpcHandler;
    await ctx.muatProyeksiTenaga();
    ctx.bukaProyeksiTanggal('2026-12-02');
    await new Promise((r) => setTimeout(r, 0));
    const panggilan = state.panggilan.filter((p) => p.nama === 'admin_proyeksi_tenaga_tanggal');
    jsonSama(panggilan[panggilan.length - 1].params, { p_tanggal: '2026-12-02', p_lokasi: 'Lokasi A' });
});

// ---------- Tes error RPC ----------
test('fase59 UI: error RPC tidak melempar dan toast error', async () => {
    const { context, state, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    elems.proyeksiBulan.value = '12';
    elems.proyeksiTahun.value = '2026';
    const rpcHandler = async () => ({ status: 'error', message: 'Hanya admin yang boleh melihat proyeksi tenaga relawan' });
    state.rpcHandler = rpcHandler;
    await ctx.muatProyeksiTenaga();
    assert.ok(state.toast.some((t) => String(t.pesan).includes('Hanya admin') && t.tipe === 'error'));
    assert.strictEqual(ctx.Chart.dibuat, null);
});

// ---------- Tes loadDashboardData mode proyeksi ----------
test('fase59 UI: loadDashboardData mode proyeksi', async () => {
    const { context, state, elems } = buatKonteksDashboard({ search: '?tab=proyeksi' });
    const ctx = jalankanDashboard(context);
    elems.proyeksiBulan.value = '12';
    elems.proyeksiTahun.value = '2026';
    const rpcHandler = async (nama, params) => {
        if (nama === 'admin_proyeksi_tenaga_relawan') return hasilChart;
        if (nama === 'admin_daftar_lokasi') return { status: 'success', raw: [] };
        return undefined;
    };
    state.rpcHandler = rpcHandler;
    await ctx.loadDashboardData();
    assert.strictEqual(state.fetch, 0, 'loadDashboardData proyeksi tidak boleh memanggil supabaseFetchAll');
    const panggilanChart = state.panggilan.filter((p) => p.nama === 'admin_proyeksi_tenaga_relawan');
    assert.strictEqual(panggilanChart.length, 1);
    assert.strictEqual(elems.proyeksiZona1.textContent, '3');
    assert.strictEqual(elems.loadingOverlay.classList.contains('hidden'), true);
});

// ---------- Tes tutup modal ----------
test('fase59 UI: tutupModalProyeksiTanggal', () => {
    const { context, elems } = buatKonteksDashboard();
    const ctx = jalankanDashboard(context);
    elems.modalProyeksiTanggal.classList.remove('hidden');
    ctx.tutupModalProyeksiTanggal();
    assert.strictEqual(elems.modalProyeksiTanggal.classList.contains('hidden'), true);
});
