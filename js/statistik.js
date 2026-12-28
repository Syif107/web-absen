// ==========================================
// LOGIKA HALAMAN STATISTIK KEHADIRAN
// ==========================================

let allMasterData = [];
let allLogData = [];
let volunteerStats = [];
let filteredStats = [];

let chartOrgInst = null;
let chartSesiInst = null;
let chartMonthlyInst = null;

let volCurrentPage = 1;
let volPerPage = 50;
let volSortKey = 'totalHadir';
let volSortDir = 'desc';
let rekapBulan = '';

Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.color = '#94a3b8';
Chart.defaults.scale.grid.color = '#f1f5f9';

document.addEventListener("DOMContentLoaded", () => {
    applyDarkModeChartDefaults();
    inisialisasiFilterBulanRekap();
    loadStatistikData();
});

function inisialisasiFilterBulanRekap() {
    const sel = document.getElementById('filterBulanRekap');
    if (!sel) return;
    const namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const now = new Date();

    let html = '<option value="">12 Bulan Terakhir</option>';
    for (let i = 0; i < 12; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        html += `<option value="${prefix}">${namaBulan[d.getMonth()]} ${d.getFullYear()}</option>`;
    }
    sel.innerHTML = html;

    sel.addEventListener('change', () => {
        rekapBulan = sel.value;
        computeVolunteerStats();
        filterVolunteerTable();
    });
}

function applyDarkModeChartDefaults() {
    const isDark = document.documentElement.classList.contains('dark');
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.scale.grid.color = isDark ? '#1e293b' : '#f1f5f9';
}

// ==========================================
// 1. LOAD DATA DARI SUPABASE
// ==========================================

// Statistik dibatasi 12 bulan terakhir agar payload tidak tumbuh mengikuti
// seluruh riwayat absensi. Agregat semua waktu menunggu RPC khusus.
function rentangDuaBelasBulanStatistik() {
    const [tahun, bulan] = tanggalLokalHariIni().split('-').map(Number);
    return {
        mulai: new Date(Date.UTC(tahun, bulan - 12, 1)).toISOString().slice(0, 10),
        selesai: new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10)
    };
}

function barisAbsenPjStatistik(row) {
    return row && (row.kategori === 'tetap' || row.kategori === 'temporer');
}

function kunciBarisAbsenStatistik(row) {
    const sesi = row.sesi === 'Siang' ? 'Pagi' : String(row.sesi || '');
    const identitas = String(row.nip || '').trim() || String(row.nama || '').trim().toUpperCase();
    return [String(row.tanggal || '').slice(0, 10), sesi, String(row.lokasi || '').trim(), identitas].join('|');
}

function gabungLogPjStatistik(logRows, pjRows) {
    const reguler = (logRows || []).map(row => ({ ...row, _sumber: 'log' }));
    const pj = (pjRows || []).map(row => ({ ...row, _sumber: 'log_pj', kategori: row.kategori || 'tetap' }));
    const dilihat = new Set(reguler.map(kunciBarisAbsenStatistik));
    const tambahan = pj.filter(row => !dilihat.has(kunciBarisAbsenStatistik(row)));
    return [...reguler, ...tambahan].sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));
}

async function loadStatistikData() {
    const overlay = document.getElementById('loadingOverlay');
    overlay.classList.remove('hidden');

    try {
        const rentang = rentangDuaBelasBulanStatistik();
        const logUrl = await terapkanFilterLokasi(
            'v_log_absensi_operasional?select=tanggal,sesi,nip,nama,organisasi' +
            `&terhubung=eq.true&tanggal=gte.${rentang.mulai}&tanggal=lte.${rentang.selesai}` +
            '&order=tanggal.asc'
        );
        const pjUrl = await terapkanFilterLokasi(
            'v_absen_pj_dashboard?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi,kategori' +
            `&tanggal=gte.${rentang.mulai}&tanggal=lte.${rentang.selesai}` +
            '&order=tanggal.asc'
        );
        const [masterRes, logRes, pjRes] = await Promise.all([
            supabaseFetchAll('v_personel_terpadu_v3?select=nip,nama,jabatan,asal_organisasi,zona_asal,zona_label,kategori_personel&kategori_personel=eq.reguler&order=nip.asc'),
            supabaseFetchAll(logUrl),
            supabaseFetchAll(pjUrl).catch(() => ({ status: 'error', data: [] }))
        ]);

        if (masterRes.status === "success" && logRes.status === "success") {
            const akses = await getAksesUser();
            const logsGabungan = gabungLogPjStatistik(
                logRes.data || [],
                pjRes.status === 'success' ? (pjRes.data || []) : []
            );
            allMasterData = batasiPersonelKeLogTerlihat(masterRes.data, logsGabungan, akses);
            const nipReguler = new Set(allMasterData.map(row => row.nip).filter(Boolean));
            allLogData = logsGabungan.filter(row => nipReguler.has(row.nip) || barisAbsenPjStatistik(row));
            computeAll();
        } else {
            showToast("Gagal menarik data dari server", "error");
        }
    } catch (error) {
        showToast("Terjadi kesalahan jaringan", "error");
        console.error("Statistik Load Error:", error);
    } finally {
        overlay.classList.add('hidden');
    }
}

// ==========================================
// 2. KALKULASI & RENDER SEMUA
// ==========================================

function computeAll() {
    renderSummaryCards();
    computeVolunteerStats();
    filterVolunteerTable();
    renderOrgChart();
    renderSesiChart();
    renderMonthlyTrend();
}

// ==========================================
// 3. SUMMARY CARDS
// ==========================================

function renderSummaryCards() {
    const totalRelawan = allMasterData.length;
    const totalKehadiran = allLogData.length;
    const uniqueDays = new Set(allLogData.map(r => r.tanggal).filter(Boolean)).size;
    const rataRata = uniqueDays > 0 ? (totalKehadiran / uniqueDays).toFixed(1) : '0';

    document.getElementById('stat-total-relawan').innerText = totalRelawan.toLocaleString('id-ID');
    document.getElementById('stat-total-kehadiran').innerText = totalKehadiran.toLocaleString('id-ID');
    document.getElementById('stat-hari-aktif').innerText = uniqueDays.toLocaleString('id-ID');
    document.getElementById('stat-rata-rata').innerText = rataRata;
}

function statistikFormatTanggal(nilai, fallback = '-') {
    if (typeof formatTanggalDMY === 'function') return formatTanggalDMY(nilai, fallback);
    if (nilai === null || nilai === undefined || nilai === '' || nilai === '-') return fallback;
    const raw = String(nilai).trim();
    const cocok = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (cocok) return `${cocok[3]}/${cocok[2]}/${cocok[1]}`;
    return raw || fallback;
}

// ==========================================
// 4. PER-VOLUNTEER STATISTICS
// ==========================================

function computeVolunteerStats() {
    const map = {};
    const masterByNip = new Map(allMasterData.map(row => [row.nip, row]));
    const periodePrefix = rekapBulan;
    const logs = periodePrefix
        ? allLogData.filter(l => l.tanggal && l.tanggal.slice(0, 7) === periodePrefix)
        : allLogData;

    logs.forEach(log => {
        const nama = log.nama || '-';
        const identityKey = log.nip || `NAMA:${normalizeNama(nama)}`;
        if (!map[identityKey]) {
            const profile = masterByNip.get(log.nip) || {};
            map[identityKey] = {
                nip: log.nip || '',
                nama: nama,
                organisasi: log.organisasi || '-',
                zona: profile.zona_label || window.RelawanDomain?.labelZona(profile.zona_asal) || 'Zona belum diisi',
                totalHadir: 0,
                hariSet: new Set(),
                sesiTerakhir: log.tanggal || '-'
            };
        }
        map[identityKey].totalHadir += 1;
        if (log.tanggal) map[identityKey].hariSet.add(log.tanggal);
        if (log.tanggal && log.tanggal > (map[identityKey].sesiTerakhir || '')) {
            map[identityKey].sesiTerakhir = log.tanggal;
        }
    });

    volunteerStats = Object.values(map).map(v => ({
        nip: v.nip,
        nama: v.nama,
        organisasi: v.organisasi,
        zona: v.zona,
        totalHadir: v.totalHadir,
        hariAktif: v.hariSet.size,
        sesiTerakhir: v.sesiTerakhir
    }));

    filteredStats = [...volunteerStats];
    sortVolunteerStats();
}

function sortVolunteerStats() {
    filteredStats = RelawanTable.sortRows(filteredStats, volSortKey, volSortDir);
    updateSortIcons();
}

function updateSortIcons() {
    ['nama', 'organisasi', 'zona', 'totalHadir', 'hariAktif', 'sesiTerakhir'].forEach(key => {
        const icon = document.getElementById(`sort-icon-${key}`);
        if (!icon) return;
        icon.className = 'fa-solid text-[10px] text-slate-400';
        if (key === volSortKey) {
            icon.className = volSortDir === 'asc'
                ? 'fa-solid fa-sort-up text-[10px] text-primary'
                : 'fa-solid fa-sort-down text-[10px] text-primary';
        }
    });
}

function sortVolunteerTable(key) {
    if (volSortKey === key) {
        volSortDir = volSortDir === 'asc' ? 'desc' : 'asc';
    } else {
        volSortKey = key;
        volSortDir = (key === 'totalHadir' || key === 'hariAktif') ? 'desc' : 'asc';
    }
    sortVolunteerStats();
    volCurrentPage = 1;
    const select = document.getElementById('sortVolunteer');
    const selectedValue = `${volSortKey}_${volSortDir}`;
    if (select && Array.from(select.options).some(option => option.value === selectedValue)) {
        select.value = selectedValue;
    }
    renderVolunteerTable();
}

function filterVolunteerTable() {
    const keyword = document.getElementById('searchVolunteer').value || '';
    filteredStats = RelawanTable.filterRows(volunteerStats, {
        keyword,
        fields: ['nama', 'nip', 'organisasi', 'zona']
    });
    sortVolunteerStats();
    volCurrentPage = 1;
    renderVolunteerTable();
}

function renderVolunteerTable() {
    const tbody = document.getElementById('volunteerTableBody');
    const pageState = RelawanTable.paginate(filteredStats, volCurrentPage, volPerPage);
    volCurrentPage = pageState.page;

    const offset = pageState.start;
    tbody.innerHTML = RelawanTable.renderRows(pageState.rows, {
        colspan: 7,
        emptyMessage: 'Tidak ada data ditemukan.',
        columns: [
            { className: 'px-4 py-3 text-center text-slate-500 text-xs', render: (row, index) => offset + index + 1 },
            { className: 'px-4 py-3 font-bold text-slate-800 dark:text-slate-100', render: row => escapeHTML(row.nama) },
            { className: 'px-4 py-3 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase', render: row => escapeHTML(row.organisasi) },
            { className: 'px-4 py-3 text-slate-600 dark:text-slate-400 text-xs font-semibold', render: row => escapeHTML(row.zona) },
            { className: 'px-4 py-3 text-center', render: row => `<span class="bg-indigo-100 dark:bg-indigo-500/10 text-primary font-black px-3 py-1 rounded-lg text-xs border border-indigo-200 dark:border-indigo-500/20">${row.totalHadir}</span>` },
            { className: 'px-4 py-3 text-center', render: row => `<span class="bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-black px-3 py-1 rounded-lg text-xs border border-emerald-200 dark:border-emerald-500/20">${row.hariAktif}</span>` },
            { className: 'px-4 py-3 text-slate-500 dark:text-slate-400 text-xs font-semibold', render: row => escapeHTML(row.sesiTerakhir && row.sesiTerakhir !== '-' ? statistikFormatTanggal(row.sesiTerakhir) : '-') }
        ]
    });

    RelawanTable.updatePagination({
        info: 'volunteerPaginationInfo',
        prev: 'btnVolPrev',
        next: 'btnVolNext',
        total: pageState.total,
        page: pageState.page,
        pageSize: pageState.pageSize,
        formatInfo: state => `Baris ${state.startLabel}-${state.end} dari ${state.total.toLocaleString('id-ID')} data • Halaman ${state.page}/${state.totalPages}`
    });
}

function changeVolunteerPage(delta) {
    const totalPages = Math.max(1, Math.ceil(filteredStats.length / volPerPage));
    volCurrentPage += delta;
    if (volCurrentPage < 1) volCurrentPage = 1;
    if (volCurrentPage > totalPages) volCurrentPage = totalPages;
    renderVolunteerTable();
}

function ubahUrutanStatistik() {
    const value = document.getElementById('sortVolunteer')?.value || 'totalHadir_desc';
    const splitAt = value.lastIndexOf('_');
    volSortKey = splitAt > 0 ? value.slice(0, splitAt) : 'totalHadir';
    volSortDir = value.endsWith('_asc') ? 'asc' : 'desc';
    volCurrentPage = 1;
    sortVolunteerStats();
    renderVolunteerTable();
}

function ubahBatasStatistik() {
    volPerPage = Math.max(25, Number.parseInt(document.getElementById('limitVolunteer')?.value, 10) || 50);
    volCurrentPage = 1;
    renderVolunteerTable();
}

function resetKontrolStatistik() {
    const search = document.getElementById('searchVolunteer');
    const bulan = document.getElementById('filterBulanRekap');
    const sort = document.getElementById('sortVolunteer');
    const limit = document.getElementById('limitVolunteer');
    if (search) search.value = '';
    if (bulan) bulan.value = '';
    if (sort) sort.value = 'totalHadir_desc';
    if (limit) limit.value = '50';
    rekapBulan = '';
    volSortKey = 'totalHadir';
    volSortDir = 'desc';
    volPerPage = 50;
    volCurrentPage = 1;
    computeVolunteerStats();
    filterVolunteerTable();
}

// ==========================================
// 5. CHART: TOP 10 ORGANISASI
// ==========================================

function renderOrgChart() {
    const orgCount = {};
    allLogData.forEach(r => {
        const org = r.organisasi || '-';
        orgCount[org] = (orgCount[org] || 0) + 1;
    });

    const sortedOrgs = Object.entries(orgCount).sort((a, b) => b[1] - a[1]).slice(0, 10);

    const ctx = document.getElementById('chartOrgStats').getContext('2d');
    if (chartOrgInst) chartOrgInst.destroy();

    chartOrgInst = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: sortedOrgs.map(item => item[0]),
            datasets: [{
                data: sortedOrgs.map(item => item[1]),
                backgroundColor: [
                    '#4F46E5', '#818CF8', '#3B82F6', '#10B981', '#F59E0B',
                    '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'
                ],
                borderRadius: 6,
                barThickness: 20
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(ctx) { return ` ${ctx.raw} Kehadiran`; }
                    }
                }
            },
            scales: {
                x: { beginAtZero: true, border: { display: false } },
                y: { grid: { display: false } }
            }
        }
    });
}

// ==========================================
// 6. CHART: DISTRIBUSI SESI (PAGI vs MALAM)
// ==========================================

function renderSesiChart() {
    let pagi = 0;
    let malam = 0;

    allLogData.forEach(r => {
        if (r.sesi === 'Pagi' || r.sesi === 'Siang') pagi += 1;
        else if (r.sesi === 'Malam') malam += 1;
    });

    const ctx = document.getElementById('chartSesi').getContext('2d');
    if (chartSesiInst) chartSesiInst.destroy();

    chartSesiInst = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Pagi', 'Malam'],
            datasets: [{
                data: [pagi, malam],
                backgroundColor: ['#F97316', '#6366F1'],
                borderWidth: 3,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { boxWidth: 12, padding: 16, font: { size: 12, weight: 'bold' } }
                },
                tooltip: {
                    callbacks: {
                        label: function(ctx) {
                            const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : 0;
                            return ` ${ctx.label}: ${ctx.raw} (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
}

// ==========================================
// 7. CHART: MONTHLY TREND (6 BULAN TERAKHIR)
// ==========================================

function renderMonthlyTrend() {
    const now = new Date();
    const months = [];

    for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const prefix = `${yyyy}-${mm}`;
        const label = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });

        const count = allLogData.filter(r => r.tanggal && r.tanggal.startsWith(prefix)).length;

        months.push({ prefix, label, count });
    }

    const ctx = document.getElementById('chartMonthlyTrend').getContext('2d');
    if (chartMonthlyInst) chartMonthlyInst.destroy();

    const gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, 'rgba(79, 70, 229, 0.5)');
    gradient.addColorStop(1, 'rgba(79, 70, 229, 0.0)');

    chartMonthlyInst = new Chart(ctx, {
        type: 'line',
        data: {
            labels: months.map(m => m.label),
            datasets: [{
                label: 'Total Kehadiran',
                data: months.map(m => m.count),
                borderColor: '#4F46E5',
                backgroundColor: gradient,
                borderWidth: 3,
                pointBackgroundColor: '#ffffff',
                pointBorderColor: '#4F46E5',
                pointBorderWidth: 2,
                pointRadius: 5,
                pointHoverRadius: 7,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        title: function(items) {
                            const idx = items[0].dataIndex;
                            return months[idx].label;
                        },
                        label: function(ctx) {
                            return ` ${ctx.raw} Kehadiran`;
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false } },
                y: { beginAtZero: true, border: { display: false } }
            }
        }
    });
}

// ==========================================
// 8. EXPORT CSV
// ==========================================

function exportTableCSV() {
    if (filteredStats.length === 0) {
        showToast("Tidak ada data untuk diexport", "error");
        return;
    }
    const headers = ['No', 'Nama', 'Organisasi', 'Zona', 'Total Hadir', 'Hari Aktif', 'Sesi Terakhir'];

    const rows = filteredStats.map((v, i) => [
        i + 1,
        v.nama || '',
        v.organisasi || '',
        v.zona || '',
        v.totalHadir,
        v.hariAktif,
        v.sesiTerakhir
    ]);

    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    RelawanTable.downloadCsv(`Statistik_Relawan_${dateStr}.csv`, headers, rows);
    showToast("File CSV berhasil diunduh!", "success");
}

function exportTableXLSX() {
    if (filteredStats.length === 0) {
        showToast("Tidak ada data untuk diexport", "error");
        return;
    }
    if (typeof XLSX === 'undefined') {
        showToast("Lib Excel belum dimuat, beralih ke CSV.", "info");
        setTimeout(exportTableCSV, 50);
        return;
    }

    const aoa = [['No', 'Nama', 'Organisasi', 'Zona', 'Total Hadir', 'Hari Aktif', 'Sesi Terakhir']];
    filteredStats.forEach((v, i) => {
        aoa.push([
            i + 1,
            String(v.nama || ''),
            String(v.organisasi || ''),
            String(v.zona || ''),
            Number(v.totalHadir) || 0,
            Number(v.hariAktif) || 0,
            String(v.sesiTerakhir || '-')
        ]);
    });

    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const label = rekapBulan || dateStr;
    const exported = RelawanTable.downloadXlsx(`Rekap_Relawan_${label}.xlsx`, [{
        name: 'Rekap Relawan',
        rows: aoa,
        widths: [5, 30, 25, 32, 11, 10, 14]
    }]);
    if (!exported) {
        showToast("Lib Excel belum dimuat, beralih ke CSV.", "info");
        setTimeout(exportTableCSV, 50);
        return;
    }
    showToast("Export Excel berhasil.", "success");
}

// ==========================================
// 9. RE-AAPPLY DARK MODE CHART DEFAULTS ON TOGGLE
// ==========================================

const _origToggleDarkMode = typeof toggleDarkMode === 'function' ? toggleDarkMode : null;
if (_origToggleDarkMode) {
    window.toggleDarkMode = function() {
        _origToggleDarkMode();
        applyDarkModeChartDefaults();
        if (chartOrgInst) chartOrgInst.update();
        if (chartSesiInst) chartSesiInst.update();
        if (chartMonthlyInst) chartMonthlyInst.update();
    };
}
