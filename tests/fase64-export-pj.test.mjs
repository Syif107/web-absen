import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const pjHtml = read('pj.html');
const pjJs = read('js/pj.js');
const sw = read('sw.js');

const HARI_INI = '2026-12-22';

function buatElemen(extra = {}) {
    const kelas = new Set();
    return {
        classList: {
            add(...c) { c.forEach((x) => kelas.add(x)); },
            remove(...c) { c.forEach((x) => kelas.delete(x)); },
            toggle(c, paksa) {
                if (paksa === undefined) {
                    if (kelas.has(c)) { kelas.delete(c); return false; }
                    kelas.add(c); return true;
                }
                if (paksa) kelas.add(c); else kelas.delete(c);
                return paksa;
            },
            contains(c) { return kelas.has(c); }
        },
        addEventListener() {},
        innerHTML: '',
        textContent: '',
        value: '',
        disabled: false,
        style: {},
        dataset: {},
        remove() {},
        ...extra
    };
}

function buatLingkungan({ rpc = async () => [], format = 'pdf', TinggiCanvas = 5000, gagalCdn = false } = {}) {
    const unduhan = [];
    const toast = [];
    const halamanPdf = [];
    const panggilanRpc = [];

    const elems = {
        modalExportPj: buatElemen(),
        pjExportPeriode: buatElemen({ value: 'hari' }),
        pjExportRentangBox: buatElemen(),
        pjExportDari: buatElemen({ value: '2026-12-01' }),
        pjExportSampai: buatElemen({ value: '2026-12-03' }),
        pjExportKategori: buatElemen({ value: 'semua' }),
        pjExportInfo: buatElemen(),
        btnJalankanExportPj: buatElemen({ innerHTML: 'Unduh PDF' }),
        pjNamaLokasi: buatElemen({ textContent: 'Proyek Kaseban' }),
        pjNamaPj: buatElemen({ textContent: 'Budi Santoso' }),
        toastPj: buatElemen()
    };

    const buatCanvas = (tinggi) => ({
        width: 1588,
        height: tinggi,
        toDataURL: () => 'data:image/jpeg;base64,FAKEJPG',
        getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} })
    });

    const document = {
        head: { appendChild(s) { if (s.onload) s.onload(); } },
        body: { appendChild() {} },
        addEventListener() {},
        getElementById: (id) => elems[id] || null,
        querySelector(sel) {
            if (sel === 'input[name="pjExportFormat"]:checked') return { value: format };
            if (sel.startsWith('script[data-pj-export=')) return null;
            return null;
        },
        createElement(tag) {
            if (tag === 'canvas') return buatCanvas(TinggiCanvas);
            if (tag === 'a') return { click() { unduhan.push({ download: this.download, href: this.href }); }, remove() {} };
            if (tag === 'div') {
                const jaga = [0, 900, 1800, 2700, 3600].map((top) => ({
                    getBoundingClientRect: () => ({ top })
                }));
                return {
                    id: '', style: {}, innerHTML: '', scrollHeight: TinggiCanvas / 2,
                    offsetHeight: TinggiCanvas / 2,
                    getBoundingClientRect: () => ({ top: 0 }),
                    querySelectorAll: () => jaga,
                    appendChild() {},
                    remove() {}
                };
            }
            return buatElemen();
        }
    };

    const window = {
        html2canvas: async () => buatCanvas(TinggiCanvas),
        jspdf: {
            jsPDF: function () {
                return {
                    internal: {
                        pageSize: { getWidth: () => 595.28, getHeight: () => 841.89 }
                    },
                    addImage() { halamanPdf.push('img'); },
                    addPage() { halamanPdf.push('page'); },
                    save(nama) { unduhan.push({ download: nama, href: 'pdf' }); }
                };
            }
        }
    };

    const DateJakarta = class extends Date {
        toLocaleDateString(locale, opt) {
            if (opt && opt.timeZone === 'Asia/Jakarta') return HARI_INI;
            return super.toLocaleDateString(locale, opt);
        }
    };

    const ctx = createContext({
        console, setTimeout, clearTimeout, Promise, Math, Number, String, Array, Set, Map,
        Object, JSON, RegExp, Error, Intl, Date: DateJakarta,
        document, window,
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key',
        fetch: async (url, opt) => {
            const nama = String(url).split('/').pop();
            const params = JSON.parse(opt.body);
            panggilanRpc.push({ nama, params });
            try {
                const data = await rpc(nama, params);
                return { ok: true, json: async () => data };
            } catch (e) {
                return { ok: false, status: 500, json: async () => ({ message: e.message }) };
            }
        }
    });

    runInContext(`${pjJs}\n;globalThis.__api = {
        statePj, pjPeriodeExport, pjPerbaruiInfoExport, pjRingkasanExport, pjBangunHtmlLaporan,
        pjAmbilDataExport, pjJalankanExport, pjBukaModalExport, pjTutupModalExport,
        pjUnduhPdf, pjUnduhJpg, pjMuatPustakaExport, pjToast, pjFormatPilihanExport,
        pjLabelKategoriExport, hariIniJakarta, tanggalAktifPj
    };`, ctx);

    const api = ctx.__api;
    api.statePj.kode = '123456';
    api.statePj.slug = 'kaseban';
    api.statePj.lokasi = 'Proyek Kaseban';
    api.statePj.pjNama = 'Budi Santoso';
    api.statePj.tanggal = HARI_INI;
    api.statePj.relawan = [
        { nip: 'N1', nama: 'Andi' },
        { nip: 'N2', nama: 'Siti' },
        { nip: 'N3', nama: 'Rudi' }
    ];

    // Alihkan pjToast agar bisa diinspeksi tanpa DOM asli
    ctx.pjToast = (pesan, jenis) => toast.push({ pesan, jenis });
    // pjJalankanExport memanggil pjToast dari scope yang sama => ganti definisi di context
    runInContext('pjToast = (pesan, jenis) => globalThis.__toast.push({ pesan, jenis });', ctx);
    ctx.__toast = toast;

    if (gagalCdn) {
        window.jspdf = null;
        window.html2canvas = null;
    }

    return { ctx, api, elems, unduhan, toast, halamanPdf, panggilanRpc };
}

test('fase64 UI modal export PJ lengkap denganPDF sebagai default', () => {
    assert.match(pjHtml, /js\/pj\.js\?v=21/);
    assert.match(pjHtml, /id="btnExportPj"/);
    assert.match(pjHtml, /id="modalExportPj"/);
    assert.match(pjHtml, /id="pjExportPeriode"[\s\S]*?<option value="hari" selected>Hari ini<\/option>/);
    assert.match(pjHtml, /<option value="rentang">Rentang waktu tertentu<\/option>/);
    assert.match(pjHtml, /id="pjExportDari"/);
    assert.match(pjHtml, /id="pjExportSampai"/);
    assert.match(pjHtml, /id="pjExportKategori"[\s\S]*?<option value="semua" selected>Campuran \(Tetap \+ Temporer\)<\/option>/);
    assert.match(pjHtml, /<option value="tetap">Relawan Tetap saja<\/option>/);
    assert.match(pjHtml, /<option value="temporer">Temporer \/ Kerja Bakti saja<\/option>/);
    assert.match(pjHtml, /name="pjExportFormat" value="pdf" checked/);
    assert.match(pjHtml, /name="pjExportFormat" value="jpg"/);
    assert.match(pjHtml, /id="btnJalankanExportPj"/);
    assert.match(pjHtml, /id="pjExportInfo"/);
    assert.match(sw, /relawansync-v64-self-host-cache/);
    assert.match(pjJs, /cdn\.jsdelivr\.net\/npm\/jspdf@/);
    assert.match(pjJs, /cdn\.jsdelivr\.net\/npm\/html2canvas@/);
    const render = pjJs.match(/async function pjRenderLaporanKeCanvas[\s\S]*?\n}/)[0];
    assert.match(render, /#pjCetakExport\{\$1\}/);
});

test('fase64 validasi periode harian dan rentang kustom maksimal 93 hari', () => {
    const { api, elems } = buatLingkungan();
    assert.equal(api.pjPeriodeExport().ok, true);
    assert.equal(api.pjPeriodeExport().dari, HARI_INI);
    assert.equal(api.pjPeriodeExport().sampai, HARI_INI);
    assert.equal(elems.pjExportRentangBox.classList.contains('hidden'), true);

    elems.pjExportPeriode.value = 'rentang';
    elems.pjExportDari.value = '2026-12-01';
    elems.pjExportSampai.value = '2026-12-03';
    const valid = api.pjPeriodeExport();
    assert.equal(valid.ok, true);
    assert.equal(valid.dari, '2026-12-01');
    assert.equal(valid.sampai, '2026-12-03');
    assert.equal(elems.pjExportRentangBox.classList.contains('hidden'), false);

    elems.pjExportDari.value = '2026-12-05';
    assert.match(api.pjPeriodeExport().error, /tidak boleh setelah/);
    elems.pjExportDari.value = '2026-01-01';
    elems.pjExportSampai.value = '2026-12-22';
    assert.match(api.pjPeriodeExport().error, /maksimal 93 hari/);
    elems.pjExportDari.value = '2026-12-01';
    elems.pjExportSampai.value = '2026-12-25';
    assert.match(api.pjPeriodeExport().error, /masa depan/);
});

test('fase64 ringkasan menghitung relawan hadir unik, sesi, kategori, dan belum absen', () => {
    const { api } = buatLingkungan();
    const rows = [
        { tanggal: HARI_INI, nip: 'N1', nama: 'Andi', sesi: 'Pagi', status: 'hadir', jam_masuk: '08:00', _jenis: 'tetap' },
        { tanggal: HARI_INI, nip: 'N1', nama: 'Andi', sesi: 'Malam', status: 'hadir', jam_masuk: '19:00', _jenis: 'tetap' },
        { tanggal: HARI_INI, nip: 'N2', nama: 'Siti', sesi: 'Pagi', status: 'hadir', jam_masuk: '08:10', _jenis: 'tetap' },
        { tanggal: HARI_INI, nama: 'Andi', sesi: 'Pagi', bidang: 'Logistik', _jenis: 'temporer' }
    ];
    const ring = api.pjRingkasanExport(rows, HARI_INI, HARI_INI, 'semua');
    assert.equal(ring.hadirUnik, 3);          // Andi tetap, Siti tetap, Andi temporer (dibedakan jenis)
    assert.equal(ring.tetapUnik, 2);
    assert.equal(ring.temporerUnik, 1);
    assert.equal(ring.totalSesi, 4);
    assert.equal(ring.pagi, 3);
    assert.equal(ring.malam, 1);
    assert.equal(ring.jumlahHari, 1);
    assert.equal(ring.pantauan, 3);
    assert.equal(ring.belumAbsen, 1);         // Rudi belum absen
    assert.equal(ring.rekapHarian[0].hadirUnik, 3);
    assert.equal(ring.rekapHarian[0].sesi, 4);
    assert.equal(ring.rataRata, 3);

    const duaHari = api.pjRingkasanExport(rows, '2026-12-21', HARI_INI, 'tetap');
    assert.equal(duaHari.jumlahHari, 2);
    assert.equal(duaHari.rekapHarian[0].hadirUnik, 0);
    assert.equal(duaHari.rataRata, 1.5);
});

test('fase64 HTML laporan menaruh ringkasan garis besar di akhir dan meng-escape data', () => {
    const { api } = buatLingkungan();
    const rows = [
        { tanggal: HARI_INI, nip: 'N1', nama: '<b>Andi</b>', sesi: 'Pagi', status: 'hadir', jam_masuk: '08:00', _jenis: 'tetap' }
    ];
    const ring = api.pjRingkasanExport(rows, HARI_INI, HARI_INI, 'tetap');
    const html = api.pjBangunHtmlLaporan(ring, rows, {
        lokasi: 'Proyek <Kaseban>', pjNama: 'Budi', kategori: 'Relawan Tetap',
        periode: '22 Desember 2026', dicetak: '22/12/2026', format: 'PDF'
    });
    assert.ok(html.indexOf('Ringkasan Garis Besar') > html.indexOf('Rincian Kehadiran'));
    assert.ok(html.indexOf('Mengetahui,') > html.indexOf('Ringkasan Garis Besar'));
    assert.match(html, /&lt;b&gt;Andi&lt;\/b&gt;/);
    assert.match(html, /Proyek &lt;Kaseban&gt;/);
    assert.doesNotMatch(html, /<b>Andi<\/b>/);
    assert.match(html, /Total Relawan Hadir \(Unik\)/);
    assert.match(html, /belum absen pada hari laporan/);
    assert.match(html, /<p class="doa" data-pj-jaga="1">Atas Berkat Rochmat Alloh Yang Maha Kuasa<\/p>/);
    assert.ok(html.indexOf('Atas Berkat Rochmat Alloh Yang Maha Kuasa') < html.indexOf('class="kop"'));
    assert.match(html, /\.doa\{text-align:center;font-size:10px;font-weight:700;color:#000000;margin:0 0 8px\}/);
});

test('fase64 jalankan export PDF default: ambil dua RPC, unduh satu PDF multipage', async () => {
    const { api, elems, unduhan, halamanPdf, panggilanRpc, toast } = buatLingkungan({
        rpc: async (nama) => nama === 'pj_riwayat'
            ? [{ tanggal: HARI_INI, nip: 'N1', nama: 'Andi', sesi: 'Pagi', status: 'hadir', jam_masuk: '08:00' }]
            : [{ tanggal: HARI_INI, nama: 'Siti', sesi: 'Pagi', bidang: 'Logistik' }]
    });
    assert.equal(api.pjFormatPilihanExport(), 'pdf');
    await api.pjJalankanExport();
    assert.equal(panggilanRpc.length, 2);
    assert.equal(panggilanRpc[0].nama, 'pj_riwayat');
    assert.equal(panggilanRpc[1].nama, 'pj_temporer_riwayat');
    assert.equal(panggilanRpc[0].params.p_dari, HARI_INI);
    assert.equal(unduhan.length, 1);
    assert.match(unduhan[0].download, /^Laporan-Absen_kaseban_2026-12-22_2026-12-22_semua\.pdf$/);
    assert.ok(halamanPdf.filter((x) => x === 'img').length >= 2);
    assert.equal(elems.modalExportPj.classList.contains('hidden'), true);
    assert.ok(toast.some((t) => t.pesan.includes('2 relawan hadir')));
});

test('fase64 pilihan JPG, kategori tetap saja memanggil satu RPC dan mengunduh JPG', async () => {
    const { api, elems, unduhan, panggilanRpc } = buatLingkungan({
        format: 'jpg',
        TinggiCanvas: 1500,
        rpc: async () => [{ tanggal: HARI_INI, nip: 'N1', nama: 'Andi', sesi: 'Pagi', status: 'hadir' }]
    });
    assert.equal(api.pjFormatPilihanExport(), 'jpg');
    elems.pjExportKategori.value = 'tetap';
    await api.pjJalankanExport();
    assert.equal(panggilanRpc.length, 1);
    assert.equal(panggilanRpc[0].nama, 'pj_riwayat');
    assert.equal(unduhan.length, 1);
    assert.match(unduhan[0].download, /^Laporan-Absen_kaseban_2026-12-22_2026-12-22_tetap\.jpg$/);
    assert.match(unduhan[0].href, /^data:image\/jpeg/);
});

test('fase64 kegagalan RPC atau pustaka export tidak menghasilkan file dan tombol pulih', async () => {
    const { api, elems, unduhan, toast } = buatLingkungan({
        rpc: async () => { throw new Error('server down'); }
    });
    await api.pjJalankanExport();
    assert.equal(unduhan.length, 0);
    assert.equal(elems.btnJalankanExportPj.disabled, false);
    assert.ok(toast.some((t) => t.jenis === 'error' && t.pesan.includes('server down')));

    const gagal = buatLingkungan({ gagalCdn: true, rpc: async () => [] });
    await gagal.api.pjJalankanExport();
    assert.equal(gagal.unduhan.length, 0, JSON.stringify(gagal.toast));
    assert.ok(gagal.toast.some((t) => t.jenis === 'error' && t.pesan.includes('Export gagal')));
});
