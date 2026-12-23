import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (relativePath) => fs.readFileSync(join(root, relativePath), 'utf8');

function buatKonteksLaporan() {
    const ctx = {
        console,
        window: {
            RelawanDomain: {
                PROYEK_KHUSUS: [],
                labelZona: (zona) => zona || ''
            }
        },
        document: {
            documentElement: { classList: { contains: () => false } },
            addEventListener() {},
            getElementById: () => null
        },
        Chart: undefined
    };
    return vm.createContext(ctx);
}

test('laporan periode punya filter keaktifan, badge, dan kontrak master status_relawan', () => {
    const html = read('laporan.html');
    const js = read('js/laporan.js');

    assert.match(html, /id="lapKeaktifan"/);
    assert.match(html, /<option value="semua" selected>Semua Keaktifan<\/option>/);
    assert.match(html, /<option value="tetap">Relawan Tetap<\/option>/);
    assert.match(html, /<option value="temporer">Temporer<\/option>/);
    assert.match(html, /js\/laporan\.js\?v=43/);
    assert.equal((html.match(/>Keaktifan<\/th>/g) || []).length, 2);

    assert.match(js, /jenis_personel_label,status_relawan/);
    assert.match(js, /function statusKeaktifanDipilihLaporan\(/);
    assert.match(js, /function statusKeaktifanBarisLaporan\(/);
    assert.match(js, /function badgeKeaktifanLaporan\(/);
    assert.match(js, /bangunLaporan\(logsGabungan, masterRes\.data \|\| \[\], awal, akhir, lokasi, keaktifan\)/);
    assert.match(js, /gabungLogPjLaporan\(\s*logRes\.data[\s\S]*masterRes\.data[\s\S]*keaktifan\s*\)/);
    assert.match(js, /\['No', 'Nama Personel', 'Keaktifan', 'NIP \/ ID'/);
    assert.match(js, /\['No', 'Nama', 'Keaktifan', 'NIP', 'Organisasi'/);

    const ctx = buatKonteksLaporan();
    vm.runInContext(read('js/laporan.js'), ctx, { filename: 'js/laporan.js' });
    assert.match(vm.runInContext("badgeKeaktifanLaporan('tetap')", ctx), /TETAP/);
    assert.match(vm.runInContext("badgeKeaktifanLaporan('temporer')", ctx), /TEMPORER/);
    assert.equal(
        vm.runInContext("lapMeta = { start: '2026-12-01', end: '2026-12-31', lokasi: 'Semua', keaktifan: 'tetap' }; namaFileLaporan('xlsx')", ctx),
        'Laporan_Kehadiran_tetap_Semua_2026-12-01_sd_2026-12-31.xlsx'
    );
});

test('filter tetap/temporer memakai kategori PJ dan status master, bukan kemiripan nama', () => {
    const ctx = buatKonteksLaporan();
    vm.runInContext(read('js/laporan.js'), ctx, { filename: 'js/laporan.js' });

    const hasil = vm.runInContext(`(() => {
        const masters = [
            { nip: 'T1', nama: 'Ani Tetap', asal_organisasi: 'DPC A', jabatan: 'Helper', status_relawan: 'tetap', zona_asal: 'zona_1', jenis_personel_label: 'Reguler' },
            { nip: 'M1', nama: 'Budi Temporer', asal_organisasi: 'DPC B', jabatan: 'Helper', status_relawan: 'temporer', zona_asal: 'zona_2', jenis_personel_label: 'Reguler' }
        ];
        const logs = [
            { tanggal: '2026-12-03', sesi: 'Pagi', lokasi: 'Lokasi A', nip: 'T1', nama: 'Ani Tetap', organisasi: 'DPC A' },
            { tanggal: '2026-12-03', sesi: 'Malam', lokasi: 'Lokasi A', nip: 'T1', nama: 'Ani Tetap', organisasi: 'DPC A' },
            { tanggal: '2026-12-04', sesi: 'Pagi', lokasi: 'Lokasi A', nip: 'M1', nama: 'Budi Temporer', organisasi: 'DPC B' }
        ];
        const pj = [
            { tanggal: '2026-12-04', sesi: 'Pagi', lokasi: 'Lokasi A', nip: '', nama: 'Ani Tetap', bidang: 'Kerja Bakti', organisasi: 'DPC C', kategori: 'temporer' }
        ];
        const merged = gabungLogPjLaporan(logs, pj, masters, 'semua');
        const ringkas = (laporan) => laporan.rows.map((row) => ({
            nama: row.nama, keaktifan: row.keaktifan, total: row.total, hariHadir: row.hariHadir
        }));
        return JSON.stringify({
            merged: merged.length,
            semua: { total: bangunLaporan(merged, masters, '2026-12-01', '2026-12-31', 'Semua', 'semua').totalSesi },
            tetap: ringkas(bangunLaporan(merged, masters, '2026-12-01', '2026-12-31', 'Semua', 'tetap')),
            temporer: ringkas(bangunLaporan(merged, masters, '2026-12-01', '2026-12-31', 'Semua', 'temporer'))
        });
    })()`, ctx);

    const hasilObjek = JSON.parse(hasil);
    assert.equal(hasilObjek.merged, 4);
    assert.equal(hasilObjek.semua.total, 4);
    assert.deepEqual(hasilObjek.tetap, [
        { nama: 'Ani Tetap', keaktifan: 'tetap', total: 2, hariHadir: 1 }
    ]);
    assert.equal(hasilObjek.temporer.length, 2);
    assert.ok(hasilObjek.temporer.some((row) => row.nama === 'Budi Temporer' && row.keaktifan === 'temporer'));
    assert.ok(hasilObjek.temporer.some((row) => row.nama === 'Ani Tetap' && row.keaktifan === 'temporer'));
});

test('dedupe lintas sumber tidak membuang PJ tetap saat log duplikatnya temporer', () => {
    const ctx = buatKonteksLaporan();
    vm.runInContext(read('js/laporan.js'), ctx, { filename: 'js/laporan.js' });

    const hasil = vm.runInContext(`(() => {
        const masters = [
            { nip: 'T2', nama: 'Rani', asal_organisasi: 'DPC R', jabatan: 'Helper', status_relawan: 'temporer', zona_asal: 'zona_1', jenis_personel_label: 'Reguler' }
        ];
        const logs = [
            { tanggal: '2026-12-05', sesi: 'Pagi', lokasi: 'Lokasi A', nip: 'T2', nama: 'Rani', organisasi: 'DPC R' }
        ];
        const pj = [
            { tanggal: '2026-12-05', sesi: 'Pagi', lokasi: 'Lokasi A', nip: 'T2', nama: 'Rani', bidang: 'PJ Tetap', organisasi: 'DPC R', kategori: 'tetap' }
        ];
        const mergedTetap = gabungLogPjLaporan(logs, pj, masters, 'tetap');
        const laporanTetap = bangunLaporan(mergedTetap, masters, '2026-12-01', '2026-12-31', 'Semua', 'tetap');
        const mergedTemporer = gabungLogPjLaporan(logs, pj, masters, 'temporer');
        const laporanTemporer = bangunLaporan(mergedTemporer, masters, '2026-12-01', '2026-12-31', 'Semua', 'temporer');
        return JSON.stringify({
            mergedTetap: mergedTetap.length,
            tetap: laporanTetap.totalSesi,
            keaktifanTetap: laporanTetap.rows[0]?.keaktifan,
            mergedTemporer: mergedTemporer.length,
            temporer: laporanTemporer.totalSesi,
            keaktifanTemporer: laporanTemporer.rows[0]?.keaktifan
        });
    })()`, ctx);

    assert.deepEqual(JSON.parse(hasil), {
        mergedTetap: 2,
        tetap: 1,
        keaktifanTetap: 'tetap',
        mergedTemporer: 1,
        temporer: 1,
        keaktifanTemporer: 'temporer'
    });
});
