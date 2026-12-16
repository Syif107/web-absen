import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (relativePath) => fs.readFileSync(join(root, relativePath), 'utf8');

function buatKonteks(extras = {}) {
  const state = extras.state || { filter: 'semua' };
  const ctx = {
    console,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    document: {
      documentElement: { classList: { contains: () => false } },
      addEventListener: () => {},
      getElementById: (id) => (id === 'filterKeaktifan' ? { value: state.filter } : {})
    },
    window: {
      RelawanDomain: {
        PROYEK_KHUSUS: ['Proyek Khusus'],
        labelZona: (zona) => zona || ''
      },
      location: { search: '', href: 'http://localhost/', pathname: '/' },
      history: { replaceState: () => {} },
      open: () => null
    },
    Chart: {
      defaults: { font: {}, color: '', scale: { grid: {} } }
    },
    normalizeNama: (nama) => String(nama || '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    ...extras
  };
  ctx.state = state;
  ctx.globalThis = ctx;
  const context = vm.createContext(ctx);
  return { ctx: context, state };
}

test('index.html menjadi satu dashboard dengan filter Keaktifan Relawan dan halaman lama dialihkan', () => {
  const html = read('index.html');
  assert.match(html, /id="filterKeaktifan"/);
  assert.match(html, /<option value="semua" selected>Semua Relawan<\/option>/);
  assert.match(html, /<option value="tetap">Relawan Tetap<\/option>/);
  assert.match(html, /<option value="temporer">Relawan Temporer<\/option>/);
  assert.match(html, /ubahFilterKeaktifanDashboard\(\)/);
  assert.ok(html.indexOf('filterTahun') < html.indexOf('filterKeaktifan'), 'filter status ditampilkan setelah filter periode');

  const dashboard = read('js/dashboard.js');
  assert.match(dashboard, /function statusKeaktifanBaris\(/);
  assert.match(dashboard, /status_relawan/);
  assert.match(dashboard, /logsThisMonth = filterLogKeaktifan\(/);
  assert.match(dashboard, /const logsToday = filterLogKeaktifan\(globalTodayLogs\)/);
  assert.match(dashboard, /filterLogKeaktifan\(globalLogData\)/);
  assert.match(dashboard, /function bacaFilterKeaktifanDariUrl\(/);

  for (const [file, target] of [
    ['dashboard-tetap.html', /index\.html\?status=tetap/],
    ['dashboard-temporer.html', /index\.html\?status=temporer/],
    ['dashboard-gabungan.html', /index\.html\?status=semua/]
  ]) {
    const redirect = read(file);
    assert.match(redirect, /http-equiv="refresh"/, `${file} harus berupa redirect`);
    assert.match(redirect, target, `${file} harus mengarah ke dashboard terpadu`);
    assert.doesNotMatch(redirect, /js\/dashboard\.js/, `${file} tidak boleh lagi memuat dashboard.js`);
  }

  const app = read('js/app.js');
  assert.doesNotMatch(app, /dashboard-tetap\.html/);
  assert.doesNotMatch(app, /dashboard-temporer\.html/);
  assert.doesNotMatch(app, /riwayat-tetap\.html/);
  assert.match(app, /href: 'index\.html'.*Executive Dashboard/);
});

test('status keaktifan: log mengikuti status_relawan, PJ mengikuti kategori, default temporer', () => {
  const { ctx, state } = buatKonteks();
  vm.runInContext(read('js/dashboard.js'), ctx, { filename: 'js/dashboard.js' });
  vm.runInContext(`
    globalMasterByNip = new Map([
      ['111', { nip: '111', status_relawan: 'tetap' }],
      ['222', { nip: '222', status_relawan: 'temporer' }],
      ['333', { nip: '333' }]
    ]);
    globalThis.__rowsUji = [
      { tanggal: '2026-12-16', nip: '111', nama: 'Log Tetap', kategori: 'reguler' },
      { tanggal: '2026-12-16', nip: '222', nama: 'Log Temporer', kategori: 'reguler' },
      { tanggal: '2026-12-16', nip: '333', nama: 'Log Tanpa Status', kategori: 'reguler' },
      { tanggal: '2026-12-16', nip: '999', nama: 'Log Belum Terdaftar', kategori: 'reguler' },
      { tanggal: '2026-12-16', nip: '', nama: 'PJ Temporer', kategori: 'temporer' },
      { tanggal: '2026-12-16', nip: '444', nama: 'PJ Tetap', kategori: 'tetap' }
    ];
  `, ctx);

  state.filter = 'tetap';
  const tetap = vm.runInContext(`filterLogKeaktifan(__rowsUji).map(r => r.nama)`, ctx);
  assert.deepEqual(Array.from(tetap), ['Log Tetap', 'PJ Tetap']);

  state.filter = 'temporer';
  const temporer = vm.runInContext(`filterLogKeaktifan(__rowsUji).map(r => r.nama)`, ctx);
  assert.deepEqual(Array.from(temporer), ['Log Temporer', 'Log Tanpa Status', 'Log Belum Terdaftar', 'PJ Temporer']);

  state.filter = 'semua';
  assert.equal(vm.runInContext('filterLogKeaktifan(__rowsUji).length', ctx), 6);
});

test('riwayat admin terpadu memuat tiga sumber dan memecah rentang RPC tetap per 93 hari', () => {
  const html = read('riwayat.html');
  assert.match(html, /<option value="semua" selected>Semua Sumber<\/option>/);
  assert.match(html, /<option value="log">Log \/ Manual<\/option>/);
  assert.match(html, /<option value="tetap_pj">PJ Relawan Tetap<\/option>/);
  assert.match(html, /<option value="temporer_pj">Temporer PJ \/ Kerja Bakti<\/option>/);
  assert.doesNotMatch(html, /riwayat-tetap\.html/);

  const redirect = read('riwayat-tetap.html');
  assert.match(redirect, /http-equiv="refresh"/);
  assert.match(redirect, /riwayat\.html\?sumber=tetap_pj/);

  const js = read('js/riwayat.js');
  assert.match(js, /admin_riwayat_tetap/);
  assert.match(js, /admin_riwayat_pj_temporer/);
  assert.match(js, /p_dari: periode\.mulai/);
  assert.match(js, /p_sampai: periode\.selesai/);
  assert.doesNotMatch(js, /p_dari: periode\.dari/);
  assert.match(js, /function barisHasilRpc\(/);
  assert.match(js, /function pecahRentangRiwayat\(/);
  assert.match(js, /_sumber: 'tetap_pj'/);
  assert.match(js, /_sumber: 'log'/);

  const { ctx } = buatKonteks();
  vm.runInContext(read('js/riwayat.js'), ctx, { filename: 'js/riwayat.js' });
  const hasil = vm.runInContext(`(() => {
    const potongan = pecahRentangRiwayat('2026-01-01', '2026-12-31', 93);
    const temp = normalisasiTemporerPj({
      id: 9, tanggal: '2026-12-16', sesi: 'Pagi', lokasi_tugas: 'Lokasi A',
      nama: 'Relawan X', bidang: 'Bidang X', organisasi: 'Org X', keterangan: 'Catatan'
    });
    return { potongan, tempBidang: temp.bidang, tempOrg: temp.organisasi, tempSumber: temp._sumber };
  })()`, ctx);
  assert.ok(hasil.potongan.length >= 2);
  assert.equal(hasil.potongan[0].mulai, '2026-01-01');
  assert.equal(hasil.potongan.at(-1).selesai, '2026-12-31');
  for (let i = 0; i < hasil.potongan.length; i++) {
    const bagian = hasil.potongan[i];
    const selisihHari = (Date.parse(bagian.selesai + 'T00:00:00Z') - Date.parse(bagian.mulai + 'T00:00:00Z')) / 86400000;
    assert.ok(selisihHari <= 93, `potongan ${i} melebihi 93 hari`);
    if (i > 0) {
      const awalBaru = new Date(Date.parse(hasil.potongan[i - 1].selesai + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
      assert.equal(bagian.mulai, awalBaru, 'potongan harus bersambung tanpa celah');
    }
  }
  assert.equal(hasil.tempBidang, 'Bidang X');
  assert.equal(hasil.tempOrg, 'Org X');
  assert.equal(hasil.tempSumber, 'temporer_pj');
});

test('riwayat PJ sendiri memuat tetap dan temporer dalam satu daftar', () => {
  const html = read('pj.html');
  assert.match(html, /<option value="semua" selected>Semua \(Tetap \+ Temporer\)<\/option>/);
  assert.match(html, /js\/pj\.js\?v=10/);
  const js = read('js/pj.js');
  assert.match(js, /pjRpc\('pj_riwayat'/);
  assert.match(js, /pjRpc\('pj_temporer_riwayat'/);
  assert.match(js, /const jenis = \$pj\('pjJenisRiwayat'\)\?\.value \|\| 'semua'/);
  assert.match(js, /Promise\.allSettled/);
  assert.match(js, /badgeJenisRiwayatPj/);
});

test('laporan dan kalender menggabungkan PJ tanpa double count serta tetap menerima personel PJ non-reguler', () => {
  const laporanJs = read('js/laporan.js');
  assert.match(laporanJs, /v_absen_pj_dashboard/);
  assert.match(laporanJs, /function gabungLogPjLaporan\(/);
  assert.match(laporanJs, /!masterByNip\.has\(nip\) && !logMentah\._dariPj/);

  const kalenderJs = read('js/kalender.js');
  assert.match(kalenderJs, /v_absen_pj_dashboard/);
  assert.match(kalenderJs, /function gabungLogPjKalender\(/);
  assert.match(kalenderJs, /v_log_absensi_operasional\?select=tanggal,sesi,lokasi,nip,nama,organisasi/);

  const { ctx: ctxLap } = buatKonteks();
  vm.runInContext(read('js/laporan.js'), ctxLap, { filename: 'js/laporan.js' });
  const lap = vm.runInContext(`(() => {
    const logs = [{ id: 1, tanggal: '2026-12-16', sesi: 'Siang', lokasi: 'Lokasi A', nip: '111', nama: 'Budi', organisasi: 'Org Log', bidang: 'Bidang Log' }];
    const pj = [
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi A', nip: '111', nama: 'Budi', bidang: 'Bidang PJ', organisasi: 'Org PJ', kategori: 'tetap' },
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi B', nip: '', nama: 'Relawan Temporer', bidang: 'Bidang T', organisasi: 'Org T', kategori: 'temporer' }
    ];
    const merged = gabungLogPjLaporan(logs, pj);
    const masters = [{ nip: '111', nama: 'Budi', asal_organisasi: 'Org Master', jabatan: 'Bidang Master', jenis_personel_label: 'Reguler', zona_asal: 'zona_1' }];
    const hasil = bangunLaporan(merged, masters, '2026-12-01', '2026-12-31', 'Semua');
    return { merged: merged.length, logs: hasil.logs.length, duplikat: hasil.duplikat, rows: hasil.rows.map(r => ({ nama: r.nama, total: r.total })) };
  })()`, ctxLap);
  assert.equal(lap.merged, 2);
  assert.equal(lap.logs, 2);
  assert.equal(lap.duplikat, 0);
  assert.ok(lap.rows.some(r => r.nama === 'Budi' && r.total === 1));
  assert.ok(lap.rows.some(r => r.nama === 'Relawan Temporer' && r.total === 1));

  const { ctx: ctxKal } = buatKonteks();
  vm.runInContext(read('js/kalender.js'), ctxKal, { filename: 'js/kalender.js' });
  const kal = vm.runInContext(`(() => {
    const log = [{ tanggal: '2026-12-16', sesi: 'Siang', lokasi: 'Lokasi A', nip: '111', nama: 'Budi' }];
    const pj = [
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi A', nip: '111', nama: 'Budi', kategori: 'tetap' },
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi A', nip: '', nama: 'Temporer', kategori: 'temporer' }
    ];
    return gabungLogPjKalender(log, pj).map(r => r._sumber);
  })()`, ctxKal);
  assert.deepEqual(Array.from(kal), ['log', 'log_pj']);
});

test('statistik dan export rekap memasukkan PJ tanpa menggandakan absen yang sama', () => {
  const statistikJs = read('js/statistik.js');
  assert.match(statistikJs, /v_absen_pj_dashboard/);
  assert.match(statistikJs, /function gabungLogPjStatistik\(/);
  assert.match(statistikJs, /barisAbsenPjStatistik\(row\)/);

  const exportJs = read('js/export-rekap.js');
  assert.match(exportJs, /v_absen_pj_dashboard/);
  assert.match(exportJs, /function gabungLogPjRekap\(/);
  assert.match(exportJs, /const isPj = l\.kategori === 'tetap' \|\| l\.kategori === 'temporer'/);

  const { ctx: ctxStat } = buatKonteks();
  vm.runInContext(read('js/statistik.js'), ctxStat, { filename: 'js/statistik.js' });
  const stat = vm.runInContext(`(() => {
    const log = [{ tanggal: '2026-12-16', sesi: 'Siang', lokasi: 'Lokasi A', nip: '111', nama: 'Budi' }];
    const pj = [
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi A', nip: '111', nama: 'Budi', kategori: 'tetap' },
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi B', nip: '', nama: 'Temporer', kategori: 'temporer' }
    ];
    return gabungLogPjStatistik(log, pj).map(r => r._sumber);
  })()`, ctxStat);
  assert.deepEqual(Array.from(stat), ['log', 'log_pj']);

  const { ctx: ctxExp } = buatKonteks();
  vm.runInContext(read('js/export-rekap.js'), ctxExp, { filename: 'js/export-rekap.js' });
  const exp = vm.runInContext(`(() => {
    const logs = [{ tanggal: '2026-12-16', sesi: 'Siang', lokasi: 'Lokasi A', nip: '111', nama: 'Budi', organisasi: 'Org Log' }];
    const pj = [
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi A', nip: '111', nama: 'Budi', kategori: 'tetap' },
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi B', nip: '999', nama: 'PJ Tetap Non Master', organisasi: 'Org PJ', kategori: 'tetap' },
      { tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi C', nip: '', nama: 'Temporer', organisasi: 'Org T', kategori: 'temporer' }
    ];
    const merged = gabungLogPjRekap(logs, pj);
    const masters = [{ nip: '111', nama: 'Budi', asal_organisasi: 'Org Master', jabatan: 'Bidang', jenis_personel_label: 'Reguler' }];
    const hasil = bangunRekap(merged, masters, '2026-12-01', '2026-12-31', 'Semua');
    return {
      merged: merged.length,
      total: hasil.totalKehadiran,
      rows: hasil.rows.map(r => ({ nama: r.nama, jenis: r.jenis, total: r.total }))
    };
  })()`, ctxExp);
  assert.equal(exp.merged, 3);
  assert.equal(exp.total, 3);
  assert.ok(exp.rows.some(r => r.nama === 'Budi' && r.total === 1));
  assert.ok(exp.rows.some(r => r.nama === 'PJ Tetap Non Master' && r.total === 1));
  assert.ok(exp.rows.some(r => r.nama === 'Temporer' && r.total === 1));
});


