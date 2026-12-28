import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function jalankanKonteks(files, extras = {}) {
    const ctx = {
        console,
        Date,
        Intl,
        Math,
        Number,
        String,
        Array,
        Object,
        JSON,
        RegExp,
        URL,
        URLSearchParams,
        setTimeout,
        clearTimeout,
        document: {
            documentElement: { classList: { contains: () => false } },
            addEventListener() {},
            getElementById: () => null,
            querySelectorAll: () => []
        },
        Chart: Object.assign(function () { return { destroy() {} }; }, {
            defaults: { font: {}, color: '', scale: { grid: {} } }
        }),
        ...extras
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    const context = vm.createContext(ctx);
    for (const f of files) {
        vm.runInContext(read(f), context, { filename: f });
    }
    return context;
}

test('domain.js memformat tanggal dan waktu ke DD/MM/YYYY', () => {
    const ctx = jalankanKonteks(['js/domain.js']);
    assert.equal(ctx.formatTanggalDMY('2026-12-27'), '27/12/2026');
    assert.equal(ctx.formatTanggalDMY('2026-01-05T14:30:00Z'), '05/01/2026');
    assert.equal(ctx.formatTanggalDMY('05/01/2026'), '05/01/2026');
    assert.equal(ctx.formatTanggalDMY(''), '-');
    assert.equal(ctx.formatTanggalDMY(null), '-');
    assert.equal(ctx.RelawanDomain.formatTanggalDMY('2026-03-09'), '09/03/2026');
    assert.equal(ctx.formatTanggalWaktuDMY('2026-12-27T14:55:00Z'), '27/12/2026 21:55');
});

test('semua helper format tanggal halaman admin menghasilkan DD/MM/YYYY', () => {
    const ctxDash = jalankanKonteks(['js/domain.js', 'js/dashboard.js']);
    assert.equal(ctxDash.dashboardFormatTanggal('2026-12-27'), '27/12/2026');
    assert.equal(ctxDash.formatHariTanggalID('2026-12-27'), 'Ahad, 27/12/2026');

    const ctxRiw = jalankanKonteks(['js/domain.js', 'js/riwayat.js']);
    assert.equal(ctxRiw.formatTanggalID('2026-12-27'), '27/12/2026');

    const ctxRtt = jalankanKonteks(['js/domain.js', 'js/riwayat-tetap.js']);
    assert.equal(ctxRtt.rttFormatTanggal('2026-04-09'), '09/04/2026');

    const ctxLap = jalankanKonteks(['js/domain.js', 'js/laporan.js']);
    assert.equal(ctxLap.formatTanggalLaporan('2026-12-05'), '05/12/2026');
    assert.equal(ctxLap.formatTanggalPanjangLaporan('2026-12-27'), 'Ahad, 27/12/2026');

    const ctxMaster = jalankanKonteks(['js/domain.js', 'js/master.js']);
    assert.equal(ctxMaster.formatTanggalMaster('2026-12-05'), '05/12/2026');

    const ctxPeringkat = jalankanKonteks(['js/domain.js', 'js/peringkat.js']);
    assert.equal(ctxPeringkat.formatTanggal('2026-12-05'), '05/12/2026');

    const ctxSeragam = jalankanKonteks(['js/domain.js', 'js/seragam.js']);
    assert.equal(ctxSeragam.formatTanggalSeragam('2026-12-05'), '05/12/2026');
    const parsedPrompt = ctxSeragam.parseTanggalWaktuPromptSeragam('27/12/2026 21:55');
    assert.equal(parsedPrompt.getFullYear(), 2026);
    assert.equal(parsedPrompt.getMonth(), 11);
    assert.equal(parsedPrompt.getDate(), 27);

    const ctxStat = jalankanKonteks(['js/domain.js', 'js/statistik.js']);
    assert.equal(ctxStat.statistikFormatTanggal('2026-12-05'), '05/12/2026');
});

test('halaman PJ dan Zona memformat tanggal ke DD/MM/YYYY', () => {
    const ctxPj = jalankanKonteks(['js/pj.js'], {
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        SUPABASE_URL: 'http://localhost',
        SUPABASE_ANON_KEY: 'anon'
    });
    assert.equal(ctxPj.pjFormatTanggal('2026-12-27'), '27/12/2026');
    assert.equal(ctxPj.pjTanggalPanjang('2026-12-27'), '27/12/2026');
    assert.match(ctxPj.pjFormatTanggalWaktu('2026-12-27T14:55:00Z'), /^27\/12\/2026 21:55$/);

    const htmlLaporan = ctxPj.pjBangunHtmlLaporan(
        {
            rekapHarian: [{ tanggal: '2026-12-27', hadirUnik: 1, tetap: 1, temporer: 0, pagi: 1, malam: 0, sesi: 1 }],
            hadirUnik: 1, totalSesi: 1, tetapUnik: 1, temporerUnik: 0,
            pagi: 1, malam: 0, jumlahHari: 1, rataRata: 1, pantauan: 1, belumAbsen: 0
        },
        [{ tanggal: '2026-12-27', nama: 'Budi', nip: '111', sesi: 'Pagi', jam_masuk: '08:00', status: 'hadir', _jenis: 'tetap' }],
        { lokasi: 'Lokasi A', pjNama: 'PJ A', periode: '27/12/2026', kategori: 'Relawan Tetap', dicetak: '27/12/2026 21:55', format: 'PDF' }
    );
    assert.match(htmlLaporan, /<td>27\/12\/2026<\/td>/);
    assert.doesNotMatch(htmlLaporan, /<td>2026-12-27<\/td>/);

    const ctxZona = jalankanKonteks(['js/zona.js'], {
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        SUPABASE_URL: 'http://localhost',
        SUPABASE_ANON_KEY: 'anon'
    });
    assert.equal(ctxZona.zonaFormatTanggal('2026-12-27'), '27/12/2026');
    assert.equal(ctxZona.labelSisaMasaKerja({ status_masa_kerja: 'akan_datang', tgl_mulai: '2026-12-30' }), 'Belum mulai (jadwal 30/12/2026)');
});

test('table-core.openColumnFilter mendukung formatLabel untuk menampilkan tanggal DD/MM/YYYY', () => {
    const popup = {
        style: {},
        innerHTML: '',
        classList: {
            add() {},
            remove() {}
        },
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const ctx = jalankanKonteks(['js/domain.js', 'js/table-core.js'], {
        document: {
            documentElement: { classList: { contains: () => false } },
            addEventListener() {},
            getElementById: (id) => (id === 'excelFilterPopup' ? popup : null)
        }
    });
    ctx.RelawanTable.openColumnFilter({
        columnKey: 'tanggal',
        rows: [{ tanggal: '2026-12-27' }, { tanggal: '2026-12-28' }],
        formatLabel: (v) => ctx.formatTanggalDMY(v)
    });
    assert.match(popup.innerHTML, /value="2026-12-27"/);
    assert.match(popup.innerHTML, />27\/12\/2026<\/span>/);
    assert.match(popup.innerHTML, /value="2026-12-28"/);
    assert.match(popup.innerHTML, />28\/12\/2026<\/span>/);
});
