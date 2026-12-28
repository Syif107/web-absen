// ==========================================
// LOGIKA EXECUTIVE DASHBOARD DENGAN DRILL-DOWN & LEADERBOARD (V4)
// ==========================================

let chartTrendInst = null;
let chartOrgInst = null;
let chartLokasiInst = null;
let chartProyeksiTenagaInst = null;

let globalMasterData = [];
let globalMasterByNip = new Map();
let globalLogData = [];
let globalTodayLogs = [];
let logsThisMonth = []; 

// Cache per bulan + status pemuatan, supaya dashboard tidak mengunduh seluruh riwayat.
const logBulanCache = new Map();
let logVisibilitasCache = null;
let tanggalTerbaruCache = null;

let currentTodayStr = "";
let selectedYear = "";
let selectedMonth = "";

function dashboardFormatTanggal(nilai, fallback = '-') {
    if (typeof formatTanggalDMY === 'function') return formatTanggalDMY(nilai, fallback);
    if (nilai === null || nilai === undefined || nilai === '') return fallback;
    const raw = String(nilai).trim();
    const cocok = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (cocok) return `${cocok[3]}/${cocok[2]}/${cocok[1]}`;
    return raw || fallback;
}

Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.color = '#94a3b8'; 
Chart.defaults.scale.grid.color = '#f1f5f9'; 

// Apply dark mode chart colors if needed
if (document.documentElement.classList.contains('dark')) {
    Chart.defaults.scale.grid.color = '#1e293b';
}

document.addEventListener("DOMContentLoaded", () => {
    siapkanFilterWaktu();
    bacaFilterKeaktifanDariUrl();
    if (modeProyeksiTenaga()) {
        tampilkanProyeksiTenaga(true);
        siapkanKontrolProyeksi();
    }
    loadDashboardData();
});

function siapkanFilterWaktu() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    
    currentTodayStr = `${yyyy}-${mm}-${dd}`;
    
    const elTahun = document.getElementById('filterTahun');
    for(let i = 0; i <= 5; i++) {
        let y = yyyy - i;
        elTahun.innerHTML += `<option value="${y}">${y}</option>`;
    }

    document.getElementById('filterBulan').value = mm;
    document.getElementById('filterTahun').value = yyyy;
}

function bacaFilterKeaktifanDariUrl() {
    const params = new URLSearchParams(window.location.search);
    const status = String(params.get('status') || params.get('kategori') || 'semua').toLowerCase();
    const select = document.getElementById('filterKeaktifan');
    if (select && ['semua', 'tetap', 'temporer'].includes(status)) select.value = status;
}

function statusKeaktifanDipilih() {
    const nilai = document.getElementById('filterKeaktifan')?.value || 'semua';
    return ['semua', 'tetap', 'temporer'].includes(nilai) ? nilai : 'semua';
}

// Status keaktifan tetap/temporer: baris PJ memakai kategori view (tetap/temporer),
// sedangkan log manual/Google Form mengikuti master_relawan.status_relawan.
// Personel yang belum terdaftar / statusnya bukan tetap otomatis dianggap temporer.
function statusKeaktifanBaris(row) {
    if (barisAbsenPj(row)) return row.kategori === 'tetap' ? 'tetap' : 'temporer';
    const nip = String(row?.nip || '').trim();
    const master = nip ? globalMasterByNip.get(nip) : null;
    return String(master?.status_relawan || 'temporer').toLowerCase() === 'tetap' ? 'tetap' : 'temporer';
}

function filterLogKeaktifan(rows) {
    const status = statusKeaktifanDipilih();
    if (status === 'semua') return rows || [];
    return (rows || []).filter(row => statusKeaktifanBaris(row) === status);
}

function labelStatusKeaktifan(row) {
    return statusKeaktifanBaris(row) === 'tetap' ? 'TETAP' : 'TEMPORER';
}

function badgeStatusKeaktifan(row) {
    const tetap = statusKeaktifanBaris(row) === 'tetap';
    const kelas = tetap
        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
        : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';
    return `<span class="inline-block ml-1 px-1.5 py-0.5 rounded text-[9px] font-black ${kelas}">${labelStatusKeaktifan(row)}</span>`;
}

function resetFilterDashboard() {
    const now = new Date();
    document.getElementById('filterBulan').value = String(now.getMonth() + 1).padStart(2, '0');
    document.getElementById('filterTahun').value = now.getFullYear();
    const filterStatus = document.getElementById('filterKeaktifan');
    if (filterStatus) filterStatus.value = 'semua';
    if (window.history && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname);
    ubahPeriodeDashboard();
}

function ubahFilterKeaktifanDashboard() {
    if (window.history && window.history.replaceState) {
        const status = statusKeaktifanDipilih();
        const url = new URL(window.location.href);
        if (status === 'semua') url.searchParams.delete('status');
        else url.searchParams.set('status', status);
        url.searchParams.delete('kategori');
        window.history.replaceState(null, '', url);
    }
    terapkanFilterDashboard();
}

// Kunci bulan "YYYY-MM" dan tanggal akhir bulan untuk filter server.
function kunciBulanDashboard(tahun, bulan) {
    return `${tahun}-${String(bulan).padStart(2, '0')}`;
}

function akhirBulanDashboard(kunci) {
    const [tahun, bulan] = kunci.split('-').map(Number);
    // Date.UTC mencegah pergeseran tanggal karena zona waktu lokal.
    return new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10);
}

// Baris yang berasal dari PJ (tetap/temporer) tetap dihitung walaupun NIP-nya
// tidak ada di Master reguler (kasus temporer memang tanpa NIP).
function barisAbsenPj(row) {
    return row && (row.kategori === 'tetap' || row.kategori === 'temporer');
}

function kunciBarisAbsen(row) {
    return [row.tanggal, row.sesi, (row.lokasi || '').trim(), String(row.nip || row.nama || '').trim()].join('|');
}

// Absen PJ (tetap + temporer) dijadikan satu source dengan format kolom yang sama
// seperti log kanonik, agar bisa digabung ke KPI/grafik dashboard.
async function muatLogPjBulanDashboard(kunci) {
    try {
        const url = await terapkanFilterLokasi(
            'v_absen_pj_dashboard?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi,kategori' +
            `&tanggal=gte.${kunci}-01&tanggal=lte.${akhirBulanDashboard(kunci)}` +
            '&order=tanggal.asc'
        );
        const res = await supabaseFetchAll(url);
        if (res.status !== 'success') return [];
        return (Array.isArray(res.data) ? res.data : []).map(r => ({ ...r, kategori: r.kategori || 'tetap' }));
    } catch (e) {
        console.warn('Gagal memuat absen PJ untuk dashboard:', e);
        return [];
    }
}

// Ambil log satu bulan saja (kolom seperlunya), simpan di cache memori.
async function muatLogBulanDashboard(kunci) {
    if (logBulanCache.has(kunci)) return logBulanCache.get(kunci);
    const url = await terapkanFilterLokasi(
        'v_log_absensi_operasional?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi' +
        `&terhubung=eq.true&tanggal=gte.${kunci}-01&tanggal=lte.${akhirBulanDashboard(kunci)}` +
        '&order=tanggal.asc'
    );
    const res = await supabaseFetchAll(url);
    if (res.status !== 'success') throw new Error(res.message || 'Gagal memuat data absensi.');
    const reguler = (Array.isArray(res.data) ? res.data : []).map(r => ({ ...r, kategori: 'reguler' }));

    // Hindari double count bila admin juga menginput PJ tetap lewat input massal.
    const pj = await muatLogPjBulanDashboard(kunci);
    const dilihat = new Set(reguler.map(kunciBarisAbsen));
    const tambahan = pj.filter(r => !dilihat.has(kunciBarisAbsen(r)));
    const rows = [...reguler, ...tambahan].sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));
    logBulanCache.set(kunci, rows);
    return rows;
}

// Koordinator hanya boleh melihat personel yang pernah tercatat di lokasinya.
// Cukup kolom nip; hanya dijalankan untuk peran koordinator.
async function muatNipVisibilitasDashboard(akses) {
    if (!akses || akses.role !== 'koordinator') return [];
    if (logVisibilitasCache) return logVisibilitasCache;
    const [res, resPj] = await Promise.all([
        supabaseFetchAll(await terapkanFilterLokasi('v_log_absensi_operasional?select=nip&terhubung=eq.true')),
        supabaseFetchAll(await terapkanFilterLokasi('v_absen_pj_dashboard?select=nip'))
    ]);
    const gabung = [
        ...(res.status === 'success' && Array.isArray(res.data) ? res.data : []),
        ...(resPj.status === 'success' && Array.isArray(resPj.data) ? resPj.data : [])
    ];
    logVisibilitasCache = gabung;
    return logVisibilitasCache;
}

// Tanggal absensi terbaru, untuk pindah periode bila bulan berjalan masih kosong.
async function ambilTanggalTerbaruDashboard() {
    if (tanggalTerbaruCache) return tanggalTerbaruCache;
    const [res, resPj] = await Promise.all([
        supabaseFetch(await terapkanFilterLokasi('v_log_absensi_operasional?select=tanggal&terhubung=eq.true&order=tanggal.desc&limit=1'), 'GET'),
        supabaseFetch(await terapkanFilterLokasi('v_absen_pj_dashboard?select=tanggal&order=tanggal.desc&limit=1'), 'GET')
    ]);
    const kandidat = [];
    if (res.status === 'success' && Array.isArray(res.data) && res.data.length) kandidat.push(String(res.data[0].tanggal).slice(0, 10));
    if (resPj.status === 'success' && Array.isArray(resPj.data) && resPj.data.length) kandidat.push(String(resPj.data[0].tanggal).slice(0, 10));
    if (kandidat.length) tanggalTerbaruCache = kandidat.sort().reverse()[0];
    return tanggalTerbaruCache;
}

async function loadDashboardData() {
    const overlay = document.getElementById('loadingOverlay');
    if (modeProyeksiTenaga()) {
        if (overlay) overlay.classList.remove('hidden');
        try {
            if (!stateProyeksiTenaga.siap) siapkanKontrolProyeksi();
            await muatProyeksiTenaga();
        } catch (error) {
            showToast(error.message || "Terjadi kesalahan jaringan", "error");
        } finally {
            if (overlay) overlay.classList.add('hidden');
        }
        return;
    }
    overlay.classList.remove('hidden');

    try {
        const sekarang = new Date();
        const bulanIni = kunciBulanDashboard(sekarang.getFullYear(), sekarang.getMonth() + 1);
        const bulanAktif = kunciBulanDashboard(document.getElementById('filterTahun').value, document.getElementById('filterBulan').value);

        const [masterRes, logBulanIni] = await Promise.all([
            supabaseFetchAll('v_personel_terpadu_v3?select=nip,nama,jabatan,asal_organisasi,kategori_personel,zona_asal,status_relawan&kategori_personel=eq.reguler&order=nip.asc'),
            muatLogBulanDashboard(bulanIni)
        ]);

        if (masterRes.status !== "success") {
            showToast(masterRes.message || "Gagal menarik data personel", "error");
            return;
        }

        const akses = await getAksesUser();
        const logVisibilitas = await muatNipVisibilitasDashboard(akses);
        globalMasterData = batasiPersonelKeLogTerlihat(masterRes.data, logVisibilitas, akses);
        globalMasterByNip = new Map(globalMasterData.map(row => [String(row.nip || '').trim(), row]).filter(([nip]) => nip));
        const nipReguler = new Set(globalMasterData.map(row => row.nip).filter(Boolean));

        globalTodayLogs = logBulanIni.filter(row =>
            row.tanggal === currentTodayStr && (nipReguler.has(row.nip) || barisAbsenPj(row)));

        let logTerpilih = bulanAktif === bulanIni ? logBulanIni : await muatLogBulanDashboard(bulanAktif);

        // Bulan aktif masih kosong: buka bulan terakhir yang benar-benar punya absensi.
        if (!logTerpilih.some(row => nipReguler.has(row.nip) || barisAbsenPj(row))) {
            const tanggalTerbaru = await ambilTanggalTerbaruDashboard();
            const bulanTerbaru = String(tanggalTerbaru || '').slice(0, 7);
            if (/^\d{4}-\d{2}$/.test(bulanTerbaru) && bulanTerbaru !== bulanAktif) {
                const [tahun, bulan] = bulanTerbaru.split('-');
                const tahunSelect = document.getElementById('filterTahun');
                if (![...tahunSelect.options].some(option => option.value === tahun)) {
                    tahunSelect.insertAdjacentHTML('beforeend', `<option value="${escapeAttribute(tahun)}">${escapeHTML(tahun)}</option>`);
                }
                tahunSelect.value = tahun;
                document.getElementById('filterBulan').value = bulan;
                logTerpilih = await muatLogBulanDashboard(bulanTerbaru);
            }
        }

        globalLogData = logTerpilih.filter(row => nipReguler.has(row.nip) || barisAbsenPj(row));
        terapkanFilterDashboard();
        cekNotifikasiReminder();
    } catch (error) {
        showToast(error.message || "Terjadi kesalahan jaringan", "error");
    } finally {
        overlay.classList.add('hidden');
    }
}

// ==========================================
// NOTIFIKASI REMINDER - Cek absensi hari ini
// ==========================================
function cekNotifikasiReminder() {
    const logsToday = globalTodayLogs;
    const now = new Date();
    const jam = now.getHours();
    
    if (logsToday.length === 0 && jam >= 9) {
        const btnNotif = document.getElementById('btnNotifikasi');
        if (btnNotif) btnNotif.classList.add('pulse-ring');
        
        if ('Notification' in window && Notification.permission === 'granted') {
            kirimNotifikasiJudul(
                'RelawanSync - Belum Ada Absensi Hari Ini',
                `Belum ada data kehadiran yang tercatat untuk hari ini (${currentTodayStr}). Segera lakukan input absensi.`,
                'assets/icon.png'
            );
        }
    } else {
        const btnNotif = document.getElementById('btnNotifikasi');
        if (btnNotif) btnNotif.classList.remove('pulse-ring');
    }
}

async function ubahPeriodeDashboard() {
    const kunci = kunciBulanDashboard(document.getElementById('filterTahun').value, document.getElementById('filterBulan').value);

    if (!logBulanCache.has(kunci)) {
        const overlay = document.getElementById('loadingOverlay');
        overlay?.classList.remove('hidden');
        try {
            await muatLogBulanDashboard(kunci);
        } catch (error) {
            // Kembalikan pilihan ke periode yang sedang tampil supaya tidak mismatch.
            if (selectedYear) document.getElementById('filterTahun').value = selectedYear;
            if (selectedMonth) document.getElementById('filterBulan').value = selectedMonth;
            showToast(error.message || 'Gagal memuat periode ini.', 'error');
            return;
        } finally {
            overlay?.classList.add('hidden');
        }
    }

    const nipReguler = new Set(globalMasterData.map(row => row.nip).filter(Boolean));
    globalLogData = (logBulanCache.get(kunci) || []).filter(row => nipReguler.has(row.nip) || barisAbsenPj(row));
    terapkanFilterDashboard();
}

function terapkanFilterDashboard() {
    selectedMonth = document.getElementById('filterBulan').value;
    selectedYear = document.getElementById('filterTahun').value;
    const filterPrefix = `${selectedYear}-${selectedMonth}`; 

    const namaBulan = document.getElementById('filterBulan').options[document.getElementById('filterBulan').selectedIndex].text;
    document.getElementById('headerDateText').innerText = `DATA UPDATE TERAKHIR: ${dashboardFormatTanggal(currentTodayStr)} | TAMPILAN: ${namaBulan.toUpperCase()} ${selectedYear}`;

    logsThisMonth = filterLogKeaktifan(globalLogData.filter(r => r.tanggal && r.tanggal.startsWith(filterPrefix)));
    const logsToday = filterLogKeaktifan(globalTodayLogs);

    const uniqueDaysThisMonth = new Set(logsThisMonth.map(r => r.tanggal)).size;
    const avgDaily = uniqueDaysThisMonth > 0 ? Math.round(logsThisMonth.length / uniqueDaysThisMonth) : 0;

    document.getElementById('kpi-master').innerText = globalMasterData.length.toLocaleString('id-ID');
    document.getElementById('kpi-today').innerText = logsToday.length.toLocaleString('id-ID');
    document.getElementById('kpi-month').innerText = logsThisMonth.length.toLocaleString('id-ID');
    document.getElementById('kpi-avg').innerText = avgDaily.toLocaleString('id-ID');

    renderTrendChart(logsThisMonth);
    renderOrgChart(logsThisMonth);
    renderLokasiChart(logsThisMonth);
    renderLiveFeed(logsToday);

    setupFilterTopLokasi();
    renderTopRelawan();
}

// ------------------------------------------
// ZONA LEADERBOARD TOP RELAWAN
// ------------------------------------------

function setupFilterTopLokasi() {
    const filterEl = document.getElementById('filterTopLokasi');
    if (!filterEl) return; 
    
    const uniqueLocations = [...new Set(logsThisMonth.map(r => r.lokasi).filter(Boolean))].sort();
    
    let html = `<option value="Semua">Semua Lokasi Proyek</option>`;
    uniqueLocations.forEach(loc => {
        html += `<option value="${escapeAttribute(loc)}">${escapeHTML(loc)}</option>`;
    });
    
    filterEl.innerHTML = html;
}

// Variabel penyimpan data relawan teraktif yang sedang difilter
let cachedTopRelawanList = [];

function renderTopRelawan() {
    const filterEl = document.getElementById('filterTopLokasi');
    const container = document.getElementById('containerTopRelawan');
    if (!filterEl || !container) return;

    const selectedLoc = filterEl.value;
    
    let filteredLogs = logsThisMonth;
    if (selectedLoc !== "Semua") {
        filteredLogs = logsThisMonth.filter(r => r.lokasi === selectedLoc);
    }

    if (filteredLogs.length === 0) {
        container.innerHTML = `<div class="col-span-full p-6 text-center text-slate-400 font-medium">Belum ada data kehadiran pada pilihan ini.</div>`;
        cachedTopRelawanList = [];
        return;
    }

    const countMap = {};
    filteredLogs.forEach(r => {
        const key = r.nip || r.nama;
        if (!countMap[key]) countMap[key] = { nama: r.nama, org: r.organisasi, total: 0 };
        countMap[key].total += 1;
    });

    // Urutkan dari yang terbanyak secara menyeluruh
    cachedTopRelawanList = Object.values(countMap).sort((a, b) => b.total - a.total);
    
    // Ambil top 9 untuk ditampilkan di halaman utama dashboard
    const topRelawanTampil = cachedTopRelawanList.slice(0, 9);
    
    let html = '';
    const warnaMedali = ['text-yellow-400', 'text-slate-300', 'text-amber-600']; 
    
    topRelawanTampil.forEach((item, index) => {
        let badgeIcon = index < 3 
            ? `<i class="fa-solid fa-medal text-xl ${warnaMedali[index]}"></i>` 
            : `<div class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-400 border border-slate-200">#${index+1}</div>`;

        html += `
            <div class="bg-slate-50 border border-slate-100 p-4 rounded-xl flex items-center justify-between gap-3 shadow-sm hover:shadow-md transition-shadow">
                <div class="flex items-center gap-3 w-full min-w-0">
                    <div class="shrink-0 flex items-center justify-center w-8">
                        ${badgeIcon}
                    </div>
                    <div class="flex-1 min-w-0">
                        <p class="font-bold text-sm text-slate-800 truncate">${escapeHTML(item.nama)}</p>
                        <p class="text-[10px] text-slate-500 font-semibold truncate uppercase">${escapeHTML(item.org || '-')}</p>
                    </div>
                </div>
                <div class="bg-primary/10 text-primary px-3 py-1.5 rounded-lg text-sm font-black text-center shrink-0 border border-primary/20">
                    ${item.total} <span class="text-[10px] font-bold opacity-70">x</span>
                </div>
            </div>
        `;
    });
    
    container.innerHTML = html;
}

// Fungsi untuk Membuka Modal Daftar Peringkat Menyeluruh
function bukaModalLeaderboardSemua() {
    const tbody = document.getElementById('tbodyLeaderboardSemua');
    document.getElementById('totalRelawanLeaderboard').innerText = `Total: ${cachedTopRelawanList.length} Personel`;

    tbody.innerHTML = RelawanTable.renderRows(cachedTopRelawanList, {
        colspan: 4,
        emptyMessage: 'Belum ada data peringkat untuk ditampilkan.',
        rowClass: 'hover:bg-slate-50 transition-colors',
        columns: [
            {
                className: 'px-4 py-3 text-center',
                render: (item, index) => {
                    const rank = index + 1;
                    if (rank === 1) return '<span class="bg-yellow-100 text-yellow-700 font-black px-2.5 py-1 rounded-lg text-xs"><i class="fa-solid fa-medal mr-1"></i> #1 Emas</span>';
                    if (rank === 2) return '<span class="bg-slate-100 text-slate-700 font-black px-2.5 py-1 rounded-lg text-xs"><i class="fa-solid fa-medal mr-1"></i> #2 Perak</span>';
                    if (rank === 3) return '<span class="bg-amber-50 text-amber-700 font-black px-2.5 py-1 rounded-lg text-xs"><i class="fa-solid fa-medal mr-1"></i> #3 Perunggu</span>';
                    return `<span class="font-bold text-slate-600">#${rank}</span>`;
                }
            },
            { className: 'px-4 py-3 font-bold text-slate-800', render: item => escapeHTML(item.nama) },
            { className: 'px-4 py-3 text-slate-600 uppercase text-xs font-semibold', render: item => escapeHTML(item.org || '-') },
            { className: 'px-4 py-3 text-center', render: item => `<span class="bg-indigo-50 text-primary font-black px-3 py-1 rounded-lg text-xs border border-indigo-100">${item.total} Hadir</span>` }
        ]
    });

    document.getElementById('modalLeaderboardSemua').classList.remove('hidden');
}

function tutupModalLeaderboardSemua() {
    document.getElementById('modalLeaderboardSemua').classList.add('hidden');
}

// ------------------------------------------
// ZONA RENDER CHART & DRILL DOWN
// ------------------------------------------

function renderTrendChart(logsThisMonth) {
    const dailyCount = {};
    logsThisMonth.forEach(r => { dailyCount[r.tanggal] = (dailyCount[r.tanggal] || 0) + 1; });
    const sortedDates = Object.keys(dailyCount).sort();
    
    const chartLabels = sortedDates; 
    const chartLabelsTampil = sortedDates.map(d => d.slice(-2)); 
    const chartData = sortedDates.map(d => dailyCount[d]);

    const ctx = document.getElementById('chartTrend').getContext('2d');
    if (chartTrendInst) chartTrendInst.destroy();
    
    const gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, 'rgba(79, 70, 229, 0.5)');
    gradient.addColorStop(1, 'rgba(79, 70, 229, 0.0)');

    chartTrendInst = new Chart(ctx, {
        type: 'line',
        data: {
            labels: chartLabelsTampil,
            fullDates: chartLabels, 
            datasets: [{
                label: 'Total Kehadiran', data: chartData,
                borderColor: '#4F46E5', backgroundColor: gradient, borderWidth: 3,
                pointBackgroundColor: '#ffffff', pointBorderColor: '#4F46E5', fill: true, tension: 0.4
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        title: (items) => (items && items.length ? dashboardFormatTanggal(chartLabels[items[0].dataIndex]) : '')
                    }
                }
            },
            scales: { x: { grid: { display: false } }, y: { beginAtZero: true, border: { display: false } } },
            onClick: (event, elements, chart) => {
                if (elements.length > 0) {
                    const index = elements[0].index;
                    const tanggalPenuh = chart.config.data.fullDates[index];
                    bukaModalRincian('tanggal', `Kehadiran Tanggal: ${dashboardFormatTanggal(tanggalPenuh)}`, 'Rincian relawan yang hadir pada hari tersebut.', tanggalPenuh);
                }
            }
        }
    });
}

function renderOrgChart(logsThisMonth) {
    const orgCount = {};
    logsThisMonth.forEach(r => { orgCount[r.organisasi || '-'] = (orgCount[r.organisasi || '-'] || 0) + 1; });
    const sortedOrgs = Object.entries(orgCount).sort((a, b) => b[1] - a[1]).slice(0, 10);

    const ctx = document.getElementById('chartOrg').getContext('2d');
    if (chartOrgInst) chartOrgInst.destroy();

    chartOrgInst = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: sortedOrgs.map(item => item[0]),
            datasets: [{ data: sortedOrgs.map(item => item[1]), backgroundColor: '#818CF8', borderRadius: 4 }]
        },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true, border: { display: false } }, y: { grid: { display: false } } },
            onClick: (event, elements, chart) => {
                if (elements.length > 0) {
                    const index = elements[0].index;
                    const namaOrg = chart.data.labels[index];
                    bukaModalRincian('instansi', `Rincian Instansi: ${namaOrg}`, 'Daftar kehadiran anggota dari instansi ini pada bulan terpilih.', namaOrg);
                }
            }
        }
    });
}

function renderLokasiChart(logsThisMonth) {
    const locCount = {};
    logsThisMonth.forEach(r => { locCount[r.lokasi || '-'] = (locCount[r.lokasi || '-'] || 0) + 1; });
    const sortedLocs = Object.entries(locCount).sort((a, b) => b[1] - a[1]);
    
    let finalLabels = []; let finalData = [];
    if (sortedLocs.length > 5) {
        finalLabels = sortedLocs.slice(0, 5).map(item => item[0]);
        finalData = sortedLocs.slice(0, 5).map(item => item[1]);
    } else {
        finalLabels = sortedLocs.map(item => item[0]);
        finalData = sortedLocs.map(item => item[1]);
    }

    const ctx = document.getElementById('chartLokasi').getContext('2d');
    if (chartLokasiInst) chartLokasiInst.destroy();

    chartLokasiInst = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: finalLabels,
            datasets: [{ data: finalData, backgroundColor: ['#10B981', '#3B82F6', '#F59E0B', '#8B5CF6', '#F43F5E'], borderWidth: 2, borderColor: '#ffffff' }]
        },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '65%',
            plugins: {
                legend: { position: 'bottom', labels: { boxWidth: 10, padding: 15, font: { size: 11 } } },
                tooltip: { callbacks: { label: function(context) { return ` ${context.label}: ${context.raw} Total Kehadiran`; } } }
            },
            onClick: (event, elements, chart) => {
                if (elements.length > 0) {
                    const index = elements[0].index;
                    const namaLokasi = chart.data.labels[index];
                    bukaModalRincian('lokasi', `Titik Proyek: ${namaLokasi}`, 'Daftar relawan yang ditugaskan di lokasi ini.', namaLokasi);
                }
            }
        }
    });
}

function renderLiveFeed(logsToday) {
    const container = document.getElementById('liveFeedContainer');
    document.getElementById('liveFeedStatus').innerText = logsToday.length === 0 ? "Belum ada yang absen hari ini." : `Total ${logsToday.length} kehadiran hari ini.`;
    
    let html = '';
    logsToday.slice(0, 50).forEach(row => {
        const isPagi = row.sesi === 'Pagi' || row.sesi === 'Siang';
        const icon = isPagi ? '<i class="fa-solid fa-sun text-orange-500"></i>' : '<i class="fa-solid fa-moon text-indigo-500"></i>';
        const bgIcon = isPagi ? 'bg-orange-50 border-orange-100' : 'bg-indigo-50 border-indigo-100';

        html += `
            <li class="flex items-start gap-3">
                <div class="w-10 h-10 shrink-0 rounded-full border ${bgIcon} flex items-center justify-center text-lg">${icon}</div>
                <div class="flex-1 min-w-0">
                    <p class="text-sm font-bold text-slate-800 truncate">${escapeHTML(row.nama)}${badgeStatusKeaktifan(row)}</p>
                    <p class="text-[11px] text-slate-500 font-medium truncate">${escapeHTML(row.organisasi)} • ${escapeHTML(row.lokasi)}</p>
                </div>
                <div class="text-right shrink-0">
                    <span class="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-semibold border border-slate-200 mt-1 inline-block">${escapeHTML(row.bidang)}</span>
                </div>
            </li>
        `;
    });

    container.innerHTML = html || '<p class="text-xs text-slate-400 text-center py-4">Papan feed kosong.</p>';
}

function bukaModalRincian(tipe, judul, sub, parameter = null) {
    document.getElementById('modalRincianJudul').innerText = judul;
    document.getElementById('modalRincianSub').innerText = sub;
    
    const thead = document.getElementById('modalThead');
    const tbody = document.getElementById('modalTbody');
    let htmlHead = '';
    let columns = [];
    let dataSumber = [];
    
    const filterPrefix = `${selectedYear}-${selectedMonth}`;

    if (tipe === 'master') {
        dataSumber = globalMasterData;
        htmlHead = `<tr><th class="px-4 py-3 w-12 text-center">No</th><th class="px-4 py-3">NIP / ID</th><th class="px-4 py-3">Nama Personel</th><th class="px-4 py-3">Organisasi Terdaftar</th><th class="px-4 py-3">Bidang Utama</th></tr>`;
        columns = [
            { className: 'px-4 py-2 text-center text-slate-500', render: (row, index) => index + 1 },
            { className: 'px-4 py-2 font-mono text-xs text-slate-400', render: row => escapeHTML(row.nip) },
            { className: 'px-4 py-2 font-bold', render: row => escapeHTML(row.nama) },
            { className: 'px-4 py-2 text-slate-600', render: row => escapeHTML(row.asal_organisasi) },
            { className: 'px-4 py-2 text-slate-600', render: row => escapeHTML(row.jabatan) }
        ];
    } else {
        const logTerfilter = filterLogKeaktifan(globalLogData);
        if (tipe === 'hari_ini') {
            dataSumber = filterLogKeaktifan(globalTodayLogs);
        } else if (tipe === 'bulan_ini') {
            dataSumber = logTerfilter.filter(r => r.tanggal && r.tanggal.startsWith(filterPrefix));
        } else if (tipe === 'tanggal') {
            dataSumber = logTerfilter.filter(r => r.tanggal === parameter);
        } else if (tipe === 'instansi') {
            dataSumber = logTerfilter.filter(r => r.tanggal && r.tanggal.startsWith(filterPrefix) && r.organisasi === parameter);
        } else if (tipe === 'lokasi') {
            dataSumber = logTerfilter.filter(r => r.tanggal && r.tanggal.startsWith(filterPrefix) && r.lokasi === parameter);
        }

        htmlHead = `<tr><th class="px-4 py-3 w-12 text-center">No</th><th class="px-4 py-3">Tanggal & Sesi</th><th class="px-4 py-3">Nama Personel</th><th class="px-4 py-3">Organisasi</th><th class="px-4 py-3">Bidang</th><th class="px-4 py-3">Lokasi</th></tr>`;
        columns = [
            { className: 'px-4 py-2 text-center text-slate-500', render: (row, index) => index + 1 },
            {
                className: 'px-4 py-2 text-sm',
                render: row => `<span class="font-bold text-slate-700">${escapeHTML(dashboardFormatTanggal(row.tanggal))}</span> <span class="text-xs bg-slate-100 border border-slate-200 px-1 rounded ml-1">${escapeHTML(row.sesi === 'Siang' ? 'Pagi' : row.sesi)}</span>`
            },
            { className: 'px-4 py-2 font-bold text-primary', render: row => `${escapeHTML(row.nama)}${badgeStatusKeaktifan(row)}` },
            { className: 'px-4 py-2 text-slate-600', render: row => escapeHTML(row.organisasi) },
            { className: 'px-4 py-2 text-slate-600', render: row => escapeHTML(row.bidang) },
            { className: 'px-4 py-2 text-slate-600', render: row => escapeHTML(row.lokasi) }
        ];
    }

    thead.innerHTML = htmlHead;
    tbody.innerHTML = RelawanTable.renderRows(dataSumber, {
        columns,
        colspan: 6,
        rowClass: 'hover:bg-slate-50',
        emptyMessage: 'Tidak ada rincian data ditemukan.'
    });
    document.getElementById('modalTotalBaris').innerText = `Total: ${dataSumber.length.toLocaleString('id-ID')} Baris Data`;
    
    document.getElementById('modalRincian').classList.remove('hidden');
}

function tutupModalRincian() {
    document.getElementById('modalRincian').classList.add('hidden');
}

// ==========================================
// REKAP HARIAN WA-READY (FASE 3)
// ==========================================

function bukaModalRekapHarian() {
    const modal = document.getElementById('modalRekapHarian');
    const tgl = document.getElementById('rekapTanggal');

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');

    if (!tgl.value) tgl.value = `${yyyy}-${mm}-${dd}`;
    modal.classList.remove('hidden');
    generateRekapHarian();
}

function tutupModalRekapHarian() {
    document.getElementById('modalRekapHarian').classList.add('hidden');
}

async function generateRekapHarian() {
    const tgl = document.getElementById('rekapTanggal').value;
    const sertakanNama = document.getElementById('rekapSertakanNama').checked;
    const preview = document.getElementById('rekapPreview');

    if (!tgl) {
        preview.value = 'Pilih tanggal terlebih dahulu.';
        return;
    }

    preview.value = "Menyusun rekap...";
    try {
        const urlLog = await terapkanFilterLokasi(
            `v_log_absensi_operasional?select=nip,nama,sesi,lokasi,organisasi&terhubung=eq.true&tanggal=eq.${tgl}&order=sesi.asc,lokasi.asc`
        );
        const urlPj = await terapkanFilterLokasi(
            `v_absen_pj_dashboard?select=nama,sesi,lokasi,organisasi,nip,kategori&tanggal=eq.${tgl}&order=sesi.asc,lokasi.asc`
        );
        const [res, resPj] = await Promise.all([supabaseFetch(urlLog, 'GET'), supabaseFetch(urlPj, 'GET')]);
        if (res.status !== "success") {
            preview.value = 'Gagal memuat data rekap.';
            return;
        }
        const logReguler = (res.data || []).map(r => ({ ...r, kategori: 'reguler' }));
        const semuaPj = resPj.status === 'success' && Array.isArray(resPj.data)
            ? resPj.data.map(r => ({ ...r, kategori: r.kategori || 'tetap' }))
            : [];
        const dilihat = new Set(logReguler.map(kunciBarisAbsen));
        const logPj = semuaPj.filter(r => !dilihat.has(kunciBarisAbsen(r)));
        preview.value = susunPesanRekap(filterLogKeaktifan([...logReguler, ...logPj]), tgl, sertakanNama);
    } catch (err) {
        preview.value = 'Terjadi kesalahan jaringan.';
    }
}

function formatHariTanggalID(dateStr) {
    const hari = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const [y, m, d] = String(dateStr).split('-');
    if (!y || !m || !d) return dashboardFormatTanggal(dateStr);
    const tglObj = new Date(y, m - 1, d);
    return `${hari[tglObj.getDay()]}, ${dashboardFormatTanggal(dateStr)}`;
}

function urutSesi(sesi) {
    const prioritas = { 'Pagi': 0, 'Siang': 0, 'Malam': 1 };
    if (prioritas[sesi] !== undefined) return prioritas[sesi];
    return 99;
}

function susunPesanRekap(logs, tanggal, sertakanNama) {
    if (logs.length === 0) {
        return `📊 *REKAP KEHADIRAN RELAWAN*\n📅 ${formatHariTanggalID(tanggal)}\n\nBelum ada data kehadiran yang tercatat pada tanggal ini.`;
    }

    const grup = {};
    logs.forEach(l => {
        const lok = (l.lokasi || 'Lainnya').trim() || 'Lainnya';
        const ses = (l.sesi || '').trim() || '-';
        if (!grup[lok]) grup[lok] = {};
        if (!grup[lok][ses]) grup[lok][ses] = [];
        grup[lok][ses].push(l);
    });

    const baris = [];
    baris.push(`📊 *REKAP KEHADIRAN RELAWAN*`);
    baris.push(`📅 ${formatHariTanggalID(tanggal)}`);
    baris.push(`━━━━━━━━━━━━━━━`);

    const emojiSesi = { 'Pagi': '☀️', 'Siang': '☀️', 'Malam': '🌙' };

    Object.keys(grup)
        .sort((a, b) => a.localeCompare(b, 'id'))
        .forEach(lok => {
            const sesiKeys = Object.keys(grup[lok]).sort((a, b) => urutSesi(a) - urutSesi(b) || a.localeCompare(b, 'id'));

            baris.push('');
            baris.push(`🏗️ *${lok.toUpperCase()}*`);

            let totalLokasi = 0;
            sesiKeys.forEach(ses => {
                const list = grup[lok][ses];
                const unik = [];
                const seen = new Set();
                list.forEach(l => {
                    const k = (l.nama || '').trim();
                    if (k && !seen.has(k)) {
                        seen.add(k);
                        unik.push(l);
                    }
                });
                totalLokasi += unik.length;

                const emoji = emojiSesi[ses] || '✳️';
                baris.push(`${emoji} *${ses}* — ${unik.length} Relawan`);

                if (sertakanNama) {
                    unik.forEach(l => baris.push(`   • ${l.nama.trim()}`));
                }

                const orgCounts = {};
                unik.forEach(l => {
                    const o = (l.organisasi || '').trim();
                    if (o && o !== 'Umum') orgCounts[o] = (orgCounts[o] || 0) + 1;
                });
                const orgKeys = Object.keys(orgCounts);
                if (orgKeys.length > 0) {
                    baris.push(`   ✅ ${orgKeys.map(o => `${o} (${orgCounts[o]})`).join(', ')}`);
                }
            });

            baris.push(`   ⭐ Total ${lok}: ${totalLokasi} Relawan`);
        });

    baris.push('');
    baris.push(`━━━━━━━━━━━━━━━`);
    baris.push(`🚩 *TOTAL: ${logs.length} Relawan*`);
    baris.push(`— disusun via RelawanSync —`);

    return baris.join('\n');
}

function salinRekapWa() {
    const preview = document.getElementById('rekapPreview');
    const teks = preview.value;
    if (!teks || teks.startsWith('Pilih tanggal')) {
        showToast("Buat rekap terlebih dahulu.", "error");
        return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(teks)
            .then(() => showToast("Rekap disalin ke clipboard!", "success"))
            .catch(() => salinRekapFallback(preview));
    } else {
        salinRekapFallback(preview);
    }
}

function salinRekapFallback(preview) {
    preview.removeAttribute('readonly');
    preview.select();
    preview.setSelectionRange(0, preview.value.length);
    let ok = false;
    try {
        ok = document.execCommand('copy');
    } catch (e) {
        ok = false;
    }
    preview.setAttribute('readonly', '');
    preview.blur();
    showToast(ok ? "Rekap disalin ke clipboard!" : "Gagal menyalin otomatis, silakan salin manual.", ok ? "success" : "error");
}

function kirimRekapViaWa() {
    const teks = document.getElementById('rekapPreview').value;
    if (!teks || teks.startsWith('Pilih tanggal') || teks.startsWith('Gagal')) {
        showToast("Buat rekap terlebih dahulu.", "error");
        return;
    }
    const url = 'https://wa.me/?text=' + encodeURIComponent(teks);
    window.open(url, '_blank');
}

// ==========================================
// PROYEKSI TENAGA RELAWAN (tab ?tab=proyeksi)
// ==========================================
const PROYEKSI_NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const stateProyeksiTenaga = { data: null, lokasi: '', opsiLokasi: [], siap: false, tanggalTerbuka: '' };

function modeProyeksiTenaga() {
    return new URLSearchParams(window.location.search || '').get('tab') === 'proyeksi';
}

function tampilkanProyeksiTenaga(aktif) {
    const konten = document.getElementById('dashboardKonten');
    const section = document.getElementById('sectionProyeksiTenaga');
    if (!konten || !section) return;
    Array.from(konten.children).forEach((anak) => {
        if (anak === section) return;
        anak.classList.toggle('hidden', Boolean(aktif));
    });
    section.classList.toggle('hidden', !aktif);
}

function tanggalJakartaProyeksi(waktu = new Date()) {
    try {
        const bagian = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(waktu);
        const ambil = (tipe) => (bagian.find((b) => b.type === tipe) || {}).value || '';
        const hasil = `${ambil('year')}-${ambil('month')}-${ambil('day')}`;
        if (/^\d{4}-\d{2}-\d{2}$/.test(hasil)) return hasil;
    } catch (e) {
        // pakai fallback di bawah
    }
    return new Date(waktu.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function rentangBulanProyeksi(tahun, bulan) {
    const y = Number(tahun);
    const m = Number(bulan);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return null;
    return {
        dari: new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10),
        sampai: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    };
}

function rentangKustomProyeksi(dari, sampai) {
    const a = String(dari || '').trim();
    const b = String(sampai || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) {
        showToast('Tanggal mulai dan sampai wajib diisi', 'error');
        return null;
    }
    if (b < a) {
        showToast('Tanggal sampai tidak boleh sebelum tanggal mulai', 'error');
        return null;
    }
    const selisihHari = Math.round((Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1, Number(b.slice(8, 10)))
        - Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1, Number(a.slice(8, 10)))) / 86400000);
    if (!Number.isFinite(selisihHari) || selisihHari > 92) {
        showToast('Rentang tanggal maksimal 93 hari', 'error');
        return null;
    }
    return { dari: a, sampai: b };
}

function aturModePeriodeProyeksi() {
    const mode = (document.getElementById('proyeksiPeriode')?.value) || 'bulan';
    document.getElementById('proyeksiKontrolBulan')?.classList.toggle('hidden', mode !== 'bulan');
    document.getElementById('proyeksiKontrolKustom')?.classList.toggle('hidden', mode !== 'kustom');
}

function siapkanKontrolProyeksi(tanggalAcuan = tanggalJakartaProyeksi()) {
    if (stateProyeksiTenaga.siap) return Promise.resolve();
    stateProyeksiTenaga.siap = true;
    const cocok = String(tanggalAcuan || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const tahunIni = cocok ? Number(cocok[1]) : new Date().getFullYear();
    const bulanIni = cocok ? Number(cocok[2]) : new Date().getMonth() + 1;

    const selBulan = document.getElementById('proyeksiBulan');
    const selTahun = document.getElementById('proyeksiTahun');
    if (selBulan) {
        selBulan.innerHTML = PROYEKSI_NAMA_BULAN.map((nama, i) => `<option value="${String(i + 1).padStart(2, '0')}">${nama}</option>`).join('');
        selBulan.value = String(bulanIni).padStart(2, '0');
    }
    if (selTahun) {
        selTahun.innerHTML = Array.from({ length: 4 }, (_, i) => tahunIni - 1 + i)
            .map((tahun) => `<option value="${tahun}">${tahun}</option>`).join('');
        selTahun.value = String(tahunIni);
    }
    const awalBulan = rentangBulanProyeksi(tahunIni, bulanIni);
    const inputDari = document.getElementById('proyeksiDari');
    const inputSampai = document.getElementById('proyeksiSampai');
    if (awalBulan) {
        if (inputDari) inputDari.value = awalBulan.dari;
        if (inputSampai) inputSampai.value = awalBulan.sampai;
    }
    const selectPeriode = document.getElementById('proyeksiPeriode');
    if (selectPeriode) selectPeriode.addEventListener('change', aturModePeriodeProyeksi);
    const tombol = document.getElementById('btnTerapkanProyeksi');
    if (tombol) tombol.addEventListener('click', terapkanFilterProyeksi);
    aturModePeriodeProyeksi();
    return muatOpsiLokasiProyeksi();
}

async function muatOpsiLokasiProyeksi() {
    const res = await callSupabaseRpc('admin_daftar_lokasi', {});
    if (!res || res.status !== 'success') {
        showToast((res && res.message) || 'Gagal memuat daftar lokasi proyek', 'error');
        return;
    }
    stateProyeksiTenaga.opsiLokasi = Array.isArray(res.raw) ? res.raw : [];
    const select = document.getElementById('proyeksiLokasi');
    if (!select) return;
    select.innerHTML = '<option value="">Semua Lokasi</option>' + stateProyeksiTenaga.opsiLokasi.map((row) => {
        const nama = String((row && row.nama) || '');
        const label = row && row.aktif === false ? `${nama} (nonaktif)` : nama;
        return `<option value="${escapeAttribute(nama)}">${escapeHTML(label)}</option>`;
    }).join('');
    select.value = stateProyeksiTenaga.lokasi || '';
}

function parameterProyeksiSaatIni() {
    const mode = (document.getElementById('proyeksiPeriode')?.value) || 'bulan';
    let rentang = null;
    if (mode === 'kustom') {
        rentang = rentangKustomProyeksi(
            document.getElementById('proyeksiDari')?.value,
            document.getElementById('proyeksiSampai')?.value
        );
    } else {
        rentang = rentangBulanProyeksi(
            document.getElementById('proyeksiTahun')?.value,
            document.getElementById('proyeksiBulan')?.value
        );
        if (!rentang) showToast('Pilih bulan dan tahun yang valid', 'error');
    }
    if (!rentang) return null;
    const params = { p_dari: rentang.dari, p_sampai: rentang.sampai };
    const lokasi = (document.getElementById('proyeksiLokasi')?.value) || '';
    stateProyeksiTenaga.lokasi = lokasi;
    if (lokasi) params.p_lokasi = lokasi;
    return params;
}

function terapkanFilterProyeksi() {
    return muatProyeksiTenaga();
}

async function muatProyeksiTenaga() {
    const params = parameterProyeksiSaatIni();
    if (!params) return;
    const res = await callSupabaseRpc('admin_proyeksi_tenaga_relawan', params);
    if (!res || res.status !== 'success') {
        showToast((res && res.message) || 'Gagal memuat proyeksi tenaga relawan', 'error');
        return;
    }
    stateProyeksiTenaga.data = res;
    renderProyeksiTenaga(res);
}

function labelZonaProyeksi(zona) {
    const peta = {
        zona_1: 'Zona 1', zona_2: 'Zona 2', zona_3: 'Zona 3', zona_4: 'Zona 4',
        zona_pusat_otonom: 'Pusat / Otonom'
    };
    return peta[String(zona || '')] || String(zona || '-');
}

function renderProyeksiTenaga(data) {
    const d = data || {};
    const titik = Array.isArray(d.titik) ? d.titik : [];
    const zona = Array.isArray(d.zona) ? d.zona : [];
    const isi = (id, teks) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(teks);
    };
    const idKartuZona = {
        zona_1: 'proyeksiZona1', zona_2: 'proyeksiZona2', zona_3: 'proyeksiZona3',
        zona_4: 'proyeksiZona4', zona_pusat_otonom: 'proyeksiZonaOtonom'
    };
    Object.keys(idKartuZona).forEach((kode) => isi(idKartuZona[kode], 0));
    zona.forEach((baris) => {
        const id = idKartuZona[baris && baris.zona];
        if (id) isi(id, Number(baris.jumlah) || 0);
    });
    isi('proyeksiTanggalRef', d.tanggal_referensi ? `Aktif per ${dashboardFormatTanggal(d.tanggal_referensi)}` : '-');
    const konteks = [d.lokasi ? `Lokasi: ${d.lokasi}` : 'Semua Lokasi'];
    if (d.dari && d.sampai) konteks.push(`${dashboardFormatTanggal(d.dari)} s.d. ${dashboardFormatTanggal(d.sampai)}`);
    isi('proyeksiKonteks', konteks.join(' • '));

    if (typeof Chart === 'undefined') return;
    const canvas = document.getElementById('chartProyeksiTenaga');
    if (!canvas || typeof canvas.getContext !== 'function') return;
    if (chartProyeksiTenagaInst) chartProyeksiTenagaInst.destroy();

    const tanggal = titik.map((t) => String((t && t.tanggal) || ''));
    const nilai = titik.map((t) => Number(t && t.jumlah) || 0);
    const satuBulan = tanggal.length > 0 && tanggal.every((t) => t.slice(0, 7) === tanggal[0].slice(0, 7));
    const labels = tanggal.map((t) => (satuBulan ? t.slice(8, 10) : `${t.slice(8, 10)}/${t.slice(5, 7)}`));

    chartProyeksiTenagaInst = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Relawan Tetap Aktif',
                data: nilai,
                backgroundColor: '#6366f1',
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                title: { display: true, text: 'Proyeksi Tenaga Relawan Tetap per Tanggal' },
                tooltip: {
                    callbacks: {
                        title: (items) => (items && items.length ? dashboardFormatTanggal(tanggal[items[0].dataIndex]) : '')
                    }
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { maxRotation: 60, minRotation: 0 } },
                y: { beginAtZero: true, ticks: { stepSize: 1 } }
            },
            onClick: (event, elements) => {
                if (!elements || !elements.length) return;
                const tanggalDipilih = tanggal[elements[0].index];
                if (tanggalDipilih) bukaProyeksiTanggal(tanggalDipilih);
            }
        }
    });
}

async function bukaProyeksiTanggal(tanggal) {
    if (!tanggal) return;
    stateProyeksiTenaga.tanggalTerbuka = tanggal;
    const judul = document.getElementById('modalProyeksiJudul');
    const sub = document.getElementById('modalProyeksiSub');
    const thead = document.getElementById('modalProyeksiThead');
    const tbody = document.getElementById('modalProyeksiTbody');
    const total = document.getElementById('modalProyeksiTotal');
    const modal = document.getElementById('modalProyeksiTanggal');
    const lokasi = stateProyeksiTenaga.lokasi || '';

    if (judul) judul.textContent = `Relawan Aktif pada ${dashboardFormatTanggal(tanggal)}`;
    if (sub) sub.textContent = lokasi ? `Lokasi: ${lokasi}` : 'Semua lokasi proyek';
    if (thead) thead.innerHTML = '<tr><th class="px-4 py-3 w-12 text-center">No</th><th class="px-4 py-3">NIP</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Zona</th><th class="px-4 py-3">Masa Kerja</th><th class="px-4 py-3">Lokasi Proyek</th></tr>';
    if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400">Memuat data...</td></tr>';
    if (total) total.textContent = 'Total: 0 Relawan';
    if (modal) modal.classList.remove('hidden');

    const params = { p_tanggal: tanggal };
    if (lokasi) params.p_lokasi = lokasi;
    const res = await callSupabaseRpc('admin_proyeksi_tenaga_tanggal', params);
    if (!res || res.status !== 'success') {
        const pesan = (res && res.message) || 'Gagal memuat daftar relawan';
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="px-4 py-6 text-center text-red-500">${escapeHTML(pesan)}</td></tr>`;
        showToast(pesan, 'error');
        return;
    }
    const rows = Array.isArray(res.raw) ? res.raw : [];
    if (tbody) {
        tbody.innerHTML = rows.length === 0
            ? '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400">Tidak ada relawan tetap dengan masa kerja aktif pada tanggal ini.</td></tr>'
            : rows.map((r, i) => `<tr class="hover:bg-slate-50">
                <td class="px-4 py-2 text-center text-slate-500">${i + 1}</td>
                <td class="px-4 py-2 font-mono text-xs text-slate-500">${escapeHTML(r.nip || '')}</td>
                <td class="px-4 py-2 font-bold text-slate-700 dark:text-slate-100">${escapeHTML(r.nama || '')}</td>
                <td class="px-4 py-2 text-slate-600 dark:text-slate-300">${escapeHTML(labelZonaProyeksi(r.zona))}</td>
                <td class="px-4 py-2 text-xs text-slate-600 dark:text-slate-300">${escapeHTML(r.masa_mulai ? dashboardFormatTanggal(r.masa_mulai) : '-')} s.d. ${escapeHTML(r.masa_selesai ? dashboardFormatTanggal(r.masa_selesai) : '-')}</td>
                <td class="px-4 py-2 text-slate-600 dark:text-slate-300">${escapeHTML(r.lokasi_proyek || '-')}</td>
            </tr>`).join('');
    }
    if (total) total.textContent = `Total: ${rows.length.toLocaleString('id-ID')} Relawan`;
}

function tutupModalProyeksiTanggal() {
    document.getElementById('modalProyeksiTanggal')?.classList.add('hidden');
    stateProyeksiTenaga.tanggalTerbuka = '';
}

