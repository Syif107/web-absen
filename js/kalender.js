// ==========================================
// LOGIKA KALENDER KEHADIRAN RELAWAN V2
// ==========================================

let allLogData = [];
let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth();
let selectedLocationFilter = 'Semua';
const kalenderBulanCache = new Map();

const MONTH_NAMES_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

document.addEventListener("DOMContentLoaded", () => {
    loadKalenderData();
});

function kunciBulanKalender(tahun, bulan) {
    return `${tahun}-${String(bulan + 1).padStart(2, '0')}`;
}

function akhirBulanKalender(kunci) {
    const [tahun, bulan] = kunci.split('-').map(Number);
    return new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10);
}

function kunciBarisKalender(row) {
    const sesi = row.sesi === 'Siang' ? 'Pagi' : String(row.sesi || '');
    const identitas = String(row.nip || '').trim() || String(row.nama || '').trim().toUpperCase();
    return [String(row.tanggal || '').slice(0, 10), sesi, String(row.lokasi || '').trim(), identitas].join('|');
}

function gabungLogPjKalender(logRows, pjRows) {
    const reguler = (logRows || []).map(row => ({ ...row, _sumber: 'log' }));
    const pj = (pjRows || []).map(row => ({ ...row, _sumber: 'log_pj', kategori: row.kategori || 'tetap' }));
    const dilihat = new Set(reguler.map(kunciBarisKalender));
    const tambahan = pj.filter(row => !dilihat.has(kunciBarisKalender(row)));
    return [...reguler, ...tambahan];
}

async function ambilLogBulanKalender(kunci) {
    if (kalenderBulanCache.has(kunci)) return kalenderBulanCache.get(kunci);
    const url = await terapkanFilterLokasi(
        'v_log_absensi_operasional?select=tanggal,sesi,lokasi,nip,nama,organisasi' +
        `&terhubung=eq.true&tanggal=gte.${kunci}-01&tanggal=lte.${akhirBulanKalender(kunci)}` +
        '&order=tanggal.asc'
    );
    const urlPj = await terapkanFilterLokasi(
        'v_absen_pj_dashboard?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi,kategori' +
        `&tanggal=gte.${kunci}-01&tanggal=lte.${akhirBulanKalender(kunci)}` +
        '&order=tanggal.asc'
    );
    const [res, resPj] = await Promise.all([
        supabaseFetchAll(url),
        supabaseFetchAll(urlPj).catch(() => ({ status: 'error', data: [] }))
    ]);
    if (res.status !== 'success') throw new Error(res.message || 'Gagal memuat data kalender.');
    const rows = gabungLogPjKalender(
        res.data || [],
        resPj.status === 'success' ? (resPj.data || []) : []
    ).sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));
    kalenderBulanCache.set(kunci, rows);
    return rows;
}

async function tampilkanBulanKalender() {
    allLogData = await ambilLogBulanKalender(kunciBulanKalender(currentYear, currentMonth));
    populateLocationFilter();
    renderKalender();
}

async function loadKalenderData() {
    const loading = document.getElementById('loadingOverlay');
    loading.classList.remove('hidden');

    try {
        let rows = await ambilLogBulanKalender(kunciBulanKalender(currentYear, currentMonth));
        if (!rows.length) {
            const [probe, probePj] = await Promise.all([
                supabaseFetchAll(await terapkanFilterLokasi(
                    'v_log_absensi_operasional?select=tanggal&terhubung=eq.true&order=tanggal.desc&limit=1'
                )),
                supabaseFetchAll(await terapkanFilterLokasi(
                    'v_absen_pj_dashboard?select=tanggal&order=tanggal.desc&limit=1'
                )).catch(() => ({ status: 'error', data: [] }))
            ]);
            const kandidatTanggal = [];
            if (probe.status === 'success' && probe.data?.[0]?.tanggal) kandidatTanggal.push(String(probe.data[0].tanggal).slice(0, 7));
            if (probePj.status === 'success' && probePj.data?.[0]?.tanggal) kandidatTanggal.push(String(probePj.data[0].tanggal).slice(0, 7));
            const terbaru = kandidatTanggal.sort().reverse()[0] || '';
            if (/^\d{4}-\d{2}$/.test(terbaru) && terbaru !== kunciBulanKalender(currentYear, currentMonth)) {
                currentYear = Number(terbaru.slice(0, 4));
                currentMonth = Number(terbaru.slice(5, 7)) - 1;
                rows = await ambilLogBulanKalender(terbaru);
            }
        }
        allLogData = rows;
        populateLocationFilter();
        renderKalender();
    } catch (err) {
        showToast(err.message || "Terjadi kesalahan jaringan.", "error");
    } finally {
        loading.classList.add('hidden');
    }
}

async function gantiBulanKalender(delta) {
    currentMonth += delta;
    if (currentMonth < 0) { currentMonth = 11; currentYear--; }
    if (currentMonth > 11) { currentMonth = 0; currentYear++; }

    const loading = document.getElementById('loadingOverlay');
    loading.classList.remove('hidden');
    try {
        await tampilkanBulanKalender();
    } catch (err) {
        showToast(err.message || 'Gagal memuat bulan tersebut.', 'error');
    } finally {
        loading.classList.add('hidden');
    }
}

// ==========================================
// POPULATE LOCATION FILTER
// ==========================================
function populateLocationFilter() {
    const semua = [];
    kalenderBulanCache.forEach(rows => rows.forEach(d => { if (d.lokasi) semua.push(d.lokasi); }));
    allLogData.forEach(d => { if (d.lokasi) semua.push(d.lokasi); });
    const locations = [...new Set(semua)].sort();

    const select = document.getElementById('filterLokasi');
    const opsiLama = Array.from(select.options).slice(1).map(opt => opt.value);
    if (opsiLama.length === locations.length && opsiLama.every((v, i) => v === locations[i])) return;

    const nilaiLama = select.value;
    select.innerHTML = '<option value="Semua">Semua Lokasi</option>' +
        locations.map(loc => `<option value="${escapeAttribute(loc)}">${escapeHTML(loc)}</option>`).join('');
    select.value = locations.includes(nilaiLama) ? nilaiLama : 'Semua';
}

// ==========================================
// NAVIGASI BULAN
// ==========================================
function prevMonth() {
    return gantiBulanKalender(-1);
}

function nextMonth() {
    return gantiBulanKalender(1);
}

function goToToday() {
    const today = new Date();
    currentYear = today.getFullYear();
    currentMonth = today.getMonth();
    return gantiBulanKalender(0);
}

// ==========================================
// RENDER KALENDER UTAMA
// ==========================================
function renderKalender() {
    selectedLocationFilter = document.getElementById('filterLokasi').value;

    document.getElementById('kalenderTitle').textContent =
        `${MONTH_NAMES_ID[currentMonth]} ${currentYear}`;

    const filteredLogs = allLogData.filter(d => {
        if (selectedLocationFilter !== 'Semua' && d.lokasi !== selectedLocationFilter) return false;
        return true;
    });

    const monthLogs = filteredLogs.filter(d => {
        if (!d.tanggal) return false;
        const parts = d.tanggal.split('-');
        const yr = parseInt(parts[0]);
        const mo = parseInt(parts[1]) - 1;
        return yr === currentYear && mo === currentMonth;
    });

    const dayMap = {};
    monthLogs.forEach(log => {
        const day = parseInt(log.tanggal.split('-')[2]);
        if (!dayMap[day]) dayMap[day] = { siang: false, malam: false, records: [] };
        if (log.sesi === 'Pagi' || log.sesi === 'Siang') dayMap[day].siang = true;
        if (log.sesi === 'Malam') dayMap[day].malam = true;
        dayMap[day].records.push(log);
    });

    const today = new Date();
    const isCurrentMonth = (today.getFullYear() === currentYear && today.getMonth() === currentMonth);
    const todayDate = today.getDate();

    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

    let html = '';

    for (let i = 0; i < firstDay; i++) {
        const dayNum = daysInPrevMonth - firstDay + i + 1;
        html += `<div class="calendar-day other-month"><span class="text-xs font-bold text-slate-400">${dayNum}</span></div>`;
    }

    for (let d = 1; d <= daysInMonth; d++) {
        const info = dayMap[d];
        let classes = 'calendar-day';
        let dots = '';

        if (isCurrentMonth && d === todayDate) classes += ' today';

        if (info) {
            if (info.siang && info.malam) {
                classes += ' has-both';
                dots = `<span class="text-[9px] font-bold text-violet-500 mt-0.5">2 Sesi</span>`;
            } else if (info.siang) {
                classes += ' has-siang';
                dots = `<span class="text-[9px] font-bold text-orange-500 mt-0.5">Pagi</span>`;
            } else if (info.malam) {
                classes += ' has-malam';
                dots = `<span class="text-[9px] font-bold text-indigo-500 mt-0.5">Malam</span>`;
            }
        } else {
            classes += ' no-data';
        }

        const clickAction = info ? `onclick="bukaModalDetail(${d})"` : '';

        html += `
            <div class="${classes}" ${clickAction}>
                <span class="text-sm font-bold text-slate-700 dark:text-slate-200">${d}</span>
                ${dots}
            </div>
        `;
    }

    const totalCells = firstDay + daysInMonth;
    const remainingCells = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (let i = 1; i <= remainingCells; i++) {
        html += `<div class="calendar-day other-month"><span class="text-xs font-bold text-slate-400">${i}</span></div>`;
    }

    document.getElementById('kalenderGrid').innerHTML = html;

    updateStats(monthLogs);
}

// ==========================================
// UPDATE SUMMARY STATS
// ==========================================
function updateStats(monthLogs) {
    const uniqueDays = new Set();
    let countSiang = 0;
    let countMalam = 0;
    let countBoth = 0;

    const dayDetails = {};
    monthLogs.forEach(log => {
        const day = log.tanggal;
        if (!dayDetails[day]) dayDetails[day] = { siang: false, malam: false };
        if (log.sesi === 'Pagi' || log.sesi === 'Siang') dayDetails[day].siang = true;
        if (log.sesi === 'Malam') dayDetails[day].malam = true;
    });

    Object.values(dayDetails).forEach(d => {
        uniqueDays.add(true);
        if (d.siang && d.malam) countBoth++;
        else if (d.siang) countSiang++;
        else if (d.malam) countMalam++;
    });

    document.getElementById('statTotalHari').textContent = Object.keys(dayDetails).length;
    document.getElementById('statTotalSiang').textContent = countSiang + countBoth;
    document.getElementById('statTotalMalam').textContent = countMalam + countBoth;
    document.getElementById('statTotalBoth').textContent = countBoth;
}

// ==========================================
// MODAL DETAIL HARI
// ==========================================
function bukaModalDetail(day) {
    const monthStr = String(currentMonth + 1).padStart(2, '0');
    const dayStr = String(day).padStart(2, '0');
    const dateKey = `${currentYear}-${monthStr}-${dayStr}`;

    const filteredLogs = allLogData.filter(d => {
        if (selectedLocationFilter !== 'Semua' && d.lokasi !== selectedLocationFilter) return false;
        return d.tanggal === dateKey;
    });

    const dateObj = new Date(currentYear, currentMonth, day);
    const dayName = dateObj.toLocaleDateString('id-ID', { weekday: 'long' });

    document.getElementById('modalDetailJudul').textContent =
        `${dayName}, ${day} ${MONTH_NAMES_ID[currentMonth]} ${currentYear}`;
    document.getElementById('modalDetailSub').textContent =
        `${filteredLogs.length} catatan kehadiran pada hari ini.`;

    const tbody = document.getElementById('modalDetailTbody');

    tbody.innerHTML = RelawanTable.renderRows(filteredLogs, {
        colspan: 5,
        emptyMessage: 'Tidak ada data kehadiran pada tanggal ini.',
        columns: [
            { className: 'px-4 py-3 text-center font-bold text-slate-400', render: (row, idx) => idx + 1 },
            { className: 'px-4 py-3 font-bold text-slate-800 dark:text-slate-100', render: row => escapeHTML(row.nama) },
            {
                className: 'px-4 py-3',
                render: row => {
                    const sesiColor = (row.sesi === 'Pagi' || row.sesi === 'Siang') ? 'text-orange-500 bg-orange-50 dark:bg-orange-500/10' : 'text-indigo-600 bg-indigo-50 dark:bg-indigo-500/10';
                    return `<span class="px-2.5 py-1 rounded-lg text-xs font-bold ${sesiColor}">${escapeHTML(row.sesi === 'Siang' ? 'Pagi' : row.sesi)}</span>`;
                }
            },
            { className: 'px-4 py-3 text-slate-600 dark:text-slate-400 text-xs', render: row => escapeHTML(row.lokasi) },
            { className: 'px-4 py-3 text-slate-600 dark:text-slate-400 text-xs font-semibold', render: row => escapeHTML(row.organisasi) }
        ]
    });

    document.getElementById('modalDetailTotal').textContent = `Total: ${filteredLogs.length} Data`;
    document.getElementById('modalDetailHari').classList.remove('hidden');
}

function tutupModalDetail() {
    document.getElementById('modalDetailHari').classList.add('hidden');
}
