// ==========================================
// LOGIKA MASTER DATA, PAGINATION, & MERGE ENGINE
// ==========================================

let masterData = [];
let filteredData = []; // Menyimpan data setelah difilter/search
let currentPage = 1;
let rowsPerPage = 50;
let masterSortMode = 'nama';
let duplikatMasterGroups = [];
let duplikatMasterMirip = [];
let manualMergeSelectedNips = new Set();
let manualMergeTargetNip = '';
let organisasiData = [];
let organisasiTerpilih = new Set();
let riwayatMergeData = [];
let currentEditMode = 'edit';
let currentDetailPersonel = null;
let pendingDeleteNips = [];
let pendingDeleteImpact = {};

function normalisasiKunciMaster(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function normalisasiNamaMaster(value) {
    return normalisasiKunciMaster(value).replace(/[^A-Z0-9]/g, '');
}

const ALIAS_ORGANISASI_MASTER = new Map([
    ['DCP PLOSO', 'DPC PLOSO'],
    ['MQ12', 'MQ 12'],
    ['MQ13', 'MQ 13'],
    ['IMQ25', 'IMQ 25']
]);

function rapikanNamaMaster(value) {
    return normalisasiKunciMaster(value);
}

function rapikanOrganisasiMaster(value) {
    const key = normalisasiKunciMaster(value);
    return ALIAS_ORGANISASI_MASTER.get(key) || key;
}

const ORGANISASI_JOMBANG_MASTER = new Set([
    'PUSAT', 'DPD JOMBANG', 'DPC KABUH', 'OPSHID KABUH', 'DPC PLOSO',
    'DCP PLOSO', 'DPC KUDU', 'DPC PLANDAAN', 'DPC TEMBELANG',
    'DPC NGUSIKAN', 'DPC MEGALUH', 'DPC KESAMBEN', 'DPC DADITUNGGAL',
    'DPC GABUS BANARAN', 'DPC JATIROWO', 'DPC KLECO'
]);

function kabupatenMaster(row) {
    const tersimpan = normalisasiKunciMaster(row?.kabupaten_normalisasi);
    if (tersimpan) return tersimpan;
    const org = normalisasiKunciMaster(row?.asal_organisasi);
    if (ORGANISASI_JOMBANG_MASTER.has(org)) return 'JOMBANG';
    if (/^DPD\s+/.test(org) && org !== 'DPD ORSHID') {
        return org.replace(/^DPD\s+(?:KAB(?:UPATEN)?\s+)?/, '').trim();
    }
    return normalisasiKunciMaster(row?.asal_daerah);
}

function kunciIdentitasMaster(row) {
    const nama = normalisasiNamaMaster(row?.nama);
    const kabupaten = kabupatenMaster(row);
    if (!nama || !kabupaten) return '';
    return `${nama}\u241F${kabupaten}`;
}

function jarakNamaMaksimalSatu(a, b) {
    const kiri = normalisasiNamaMaster(a);
    const kanan = normalisasiNamaMaster(b);
    if (!kiri || !kanan || kiri === kanan || Math.abs(kiri.length - kanan.length) > 1) return false;
    let i = 0;
    let j = 0;
    let beda = 0;
    while (i < kiri.length && j < kanan.length) {
        if (kiri[i] === kanan[j]) { i += 1; j += 1; continue; }
        beda += 1;
        if (beda > 1) return false;
        if (kiri.length > kanan.length) i += 1;
        else if (kanan.length > kiri.length) j += 1;
        else { i += 1; j += 1; }
    }
    if (i < kiri.length || j < kanan.length) beda += 1;
    return beda === 1;
}

function kategoriWilayahEfektif(row) {
    if (zonaAsalEfektif(row) === 'zona_pusat_otonom') return 'pusat_otonom';
    if (normalisasiKunciMaster(row?.asal_organisasi) === 'PUSAT') return 'jombang';
    return row?.kategori_wilayah || 'belum_dilengkapi';
}

const LABEL_ZONA_MASTER = Object.fromEntries(
    Object.entries(globalThis.RelawanDomain?.ZONA || {
        zona_1: { label: 'Zona 1 — Jawa Timur & Bali' },
        zona_2: { label: 'Zona 2 — Jawa Tengah & DIY' },
        zona_3: { label: 'Zona 3 — Jawa Barat, Jakarta & Banten' },
        zona_4: { label: 'Zona 4 — Sumatera & Kalimantan' },
        zona_pusat_otonom: { label: 'Zona Pusat / Otonom' }
    }).map(([key, value]) => [key, value.label])
);
const UKURAN_ATASAN_MASTER = globalThis.RelawanDomain?.UKURAN_ATASAN || ['S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Khusus'];
const UKURAN_BAWAHAN_MASTER = globalThis.RelawanDomain?.UKURAN_BAWAHAN || ['20', '22', '24', '26', '28', '30', '32', '34', '36', '38', '40', 'Khusus'];
let ukuranStokMaster = [];

function zonaAsalEfektif(row) {
    const zona = String(row?.zona_asal || '').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(LABEL_ZONA_MASTER, zona) ? zona : '';
}

function zonaDariProvinsiMaster(value) {
    const provinsi = normalisasiKunciMaster(value);
    if (['JAWA TIMUR', 'BALI'].includes(provinsi)) return 'zona_1';
    if (['JAWA TENGAH', 'DI YOGYAKARTA', 'DAERAH ISTIMEWA YOGYAKARTA', 'DIY', 'YOGYAKARTA'].includes(provinsi)) return 'zona_2';
    if (['JAWA BARAT', 'DKI JAKARTA', 'JAKARTA', 'BANTEN'].includes(provinsi)) return 'zona_3';
    if (['ACEH', 'SUMATERA UTARA', 'SUMATERA BARAT', 'RIAU', 'KEPULAUAN RIAU', 'JAMBI', 'SUMATERA SELATAN', 'KEPULAUAN BANGKA BELITUNG', 'BENGKULU', 'LAMPUNG', 'KALIMANTAN BARAT', 'KALIMANTAN TENGAH', 'KALIMANTAN SELATAN', 'KALIMANTAN TIMUR', 'KALIMANTAN UTARA'].includes(provinsi)) return 'zona_4';
    return '';
}

function normalisasiJabatanMaster(value) {
    const trimmed = String(value || '').trim();
    const key = normalisasiKunciMaster(trimmed).replace(/\s*\/\s*/g, '/');
    if (['PJ', 'ADMIN', 'PJ/ADMIN', 'ADMIN/PJ'].includes(key)) return 'PJ / Admin';
    return trimmed;
}

document.addEventListener("DOMContentLoaded", async () => {
    const akses = await getAksesUser();
    if (akses.role !== 'admin') return;
    await Promise.all([muatOpsiUkuranMaster(), muatOpsiKategoriTugas()]);
    await loadMasterData();
});

document.addEventListener('keydown', event => {
    const modalEdit = document.getElementById('modalEdit');
    const modalMergeManual = document.getElementById('modalMergeManual');
    const modalOrganisasi = document.getElementById('modalOrganisasi');
    const modalRiwayatMerge = document.getElementById('modalRiwayatMerge');
    const modalDetailPersonel = document.getElementById('modalDetailPersonel');
    const modalHapusPermanen = document.getElementById('modalHapusPermanen');
    if (event.key === 'Escape' && modalEdit && !modalEdit.classList.contains('hidden')) {
        tutupModalEdit();
    }
    if (event.key === 'Escape' && modalMergeManual && !modalMergeManual.classList.contains('hidden')) {
        tutupModalMergeManual();
    }
    if (event.key === 'Escape' && modalOrganisasi && !modalOrganisasi.classList.contains('hidden')) tutupModalOrganisasi();
    if (event.key === 'Escape' && modalRiwayatMerge && !modalRiwayatMerge.classList.contains('hidden')) tutupRiwayatMerge();
    if (event.key === 'Escape' && modalDetailPersonel && !modalDetailPersonel.classList.contains('hidden')) tutupDetailPersonel();
    if (event.key === 'Escape' && modalHapusPermanen && !modalHapusPermanen.classList.contains('hidden')) tutupHapusPermanen();
    if (event.ctrlKey && event.key === 'Enter' && modalEdit && !modalEdit.classList.contains('hidden')) {
        event.preventDefault();
        simpanEditMaster();
    }
});

// 1. Tarik Data Master Sekali di Awal
function daftarUkuranMaster(jenis, tambahan = []) {
    const baku = jenis === 'bawahan' ? UKURAN_BAWAHAN_MASTER : UKURAN_ATASAN_MASTER;
    const hasil = [];
    const sudah = new Set();
    [...baku, ...ukuranStokMaster.filter(row => row.jenis === jenis).map(row => row.ukuran), ...tambahan]
        .forEach(value => {
            const label = String(value || '').trim();
            const key = label.toLocaleUpperCase('id-ID');
            if (!label || sudah.has(key)) return;
            sudah.add(key);
            hasil.push(label);
        });
    return globalThis.RelawanDomain?.urutkanUkuranSeragam
        ? globalThis.RelawanDomain.urutkanUkuranSeragam(jenis, hasil)
        : hasil;
}

function isiOpsiUkuranMaster(selectId, jenis, nilai = '') {
    const select = document.getElementById(selectId);
    if (!select) return;
    const current = String(nilai || select.value || '').trim();
    const values = daftarUkuranMaster(jenis, current ? [current] : []);
    select.innerHTML = `<option value="">Belum diketahui</option>${values.map(value => `<option value="${escapeAttribute(value)}">${escapeHTML(value)}</option>`).join('')}`;
    select.value = current;
}

function segarkanOpsiUkuranMaster() {
    isiOpsiUkuranMaster('editUkuranSeragam', 'atasan');
    isiOpsiUkuranMaster('editUkuranBawahan', 'bawahan');
    isiOpsiUkuranMaster('mergeUkuranSeragam', 'atasan');
    isiOpsiUkuranMaster('mergeUkuranBawahan', 'bawahan');
}

async function muatOpsiUkuranMaster() {
    const res = await supabaseFetchAll('stok_item_seragam?select=jenis,ukuran&order=jenis.asc,ukuran.asc');
    ukuranStokMaster = res.status === 'success' && Array.isArray(res.data) ? res.data : [];
    segarkanOpsiUkuranMaster();
}

// Kategori tugas kini tabel referensi (fase25), bukan teks bebas. Nilai teks
// bebas akan ditolak FOREIGN KEY di master_relawan.
const KATEGORI_TUGAS_CADANGAN = [
    { kode: 'penugasan', label: 'Ditugaskan DPD/Zona' },
    { kode: 'rajin', label: 'Rajin datang tanpa tugas' },
    { kode: 'usulan', label: 'Usulan' },
    { kode: 'google_form', label: 'Mengisi Google Form' },
    { kode: 'lainnya', label: 'Lainnya' }
];
let kategoriTugasMaster = [...KATEGORI_TUGAS_CADANGAN];

async function muatOpsiKategoriTugas() {
    const res = await supabaseFetch('kategori_relawan?select=kode,label&aktif=eq.true&order=urutan.asc', 'GET');
    kategoriTugasMaster = res.status === 'success' && Array.isArray(res.data) && res.data.length
        ? res.data
        : [...KATEGORI_TUGAS_CADANGAN];
    isiOpsiKategoriTugas('editKategoriTugas', document.getElementById('editKategoriTugas')?.value || '');
}

function isiOpsiKategoriTugas(selectId, nilai = '') {
    const select = document.getElementById(selectId);
    if (!select) return;
    const current = String(nilai || '').trim();
    const daftar = [...kategoriTugasMaster];
    if (current && !daftar.some(row => row.kode === current)) {
        daftar.push({ kode: current, label: `${current} (tidak terdaftar)` });
    }
    select.innerHTML = '<option value="">Belum ditentukan</option>' + daftar
        .map(row => `<option value="${escapeAttribute(row.kode)}">${escapeHTML(row.label || row.kode)}</option>`)
        .join('');
    select.value = current;
}

// v4 = v3 + kolom identitas dan penugasan aktif (fase26). Selama migrasi belum
// dijalankan, halaman memakai v3 supaya tidak kosong.
let masterViewAktif = 'v_personel_terpadu_v4';

async function loadMasterData() {
    try {
        let res = await supabaseFetchAll(`${masterViewAktif}?select=*&order=nama.asc`);
        if (res.status !== 'success' && masterViewAktif !== 'v_personel_terpadu_v3') {
            masterViewAktif = 'v_personel_terpadu_v3';
            res = await supabaseFetchAll(`${masterViewAktif}?select=*&order=nama.asc`);
            showToast('Data identitas belum tampil: migrasi fase26 (identitas relawan) belum diterapkan di database.', 'info');
        }
        if (res.status === "success") {
            masterData = Array.isArray(res.data) ? res.data : [];
            renderRingkasanMaster();
            document.getElementById('totalMasterInfo').innerText = `Total: ${masterData.length} Personel`;
            terapkanFilterDanPaginasi();
        } else {
            showToast(res.message || "Gagal mengambil data Master terpadu. Pastikan Fase 20 sudah diterapkan.", "error");
        }
    } catch (err) {
        showToast("Terjadi kesalahan jaringan.", "error");
    }
}

// 2. Fungsi Saat Pilihan Dropdown Diubah
function gantiBatasData() {
    const val = document.getElementById('limitData').value;
    rowsPerPage = Math.max(25, Number.parseInt(val, 10) || 50);
    currentPage = 1; 
    terapkanFilterDanPaginasi();
}

// 3. Fungsi Saat Mengetik di Kolom Pencarian Global
function filterTabelMaster() {
    currentPage = 1; 
    terapkanFilterDanPaginasi();
}

function ubahFilterMaster() {
    currentPage = 1;
    terapkanFilterDanPaginasi();
}

// 4. Inti Mesin Penyaringan, Excel Filter, & Pengurutan Data
function terapkanFilterDanPaginasi() {
    const keyword = (document.getElementById('cariData')?.value || '').trim().toLowerCase();
    const zonaFilter = document.getElementById('filterZonaMaster')?.value || '';
    const jenisFilter = document.getElementById('filterJenisMaster')?.value || '';
    const statusRelawanFilter = document.getElementById('filterStatusRelawan')?.value || '';
    
    // Filter Pencarian Global
    filteredData = masterData.filter(r => {
        const zona = zonaAsalEfektif(r);
        const cocokZona = !zonaFilter || (zonaFilter === 'belum' ? !zona : zona === zonaFilter);
        const cocokJenis = !jenisFilter || (r.kategori_personel || 'reguler') === jenisFilter;
        const cocokStatusRelawan = !statusRelawanFilter || cocokTipeRelawan(r, statusRelawanFilter);
        const cocokKata = !keyword || [
            r.nama, r.nip, r.asal_organisasi, r.asal_daerah, r.kabupaten_normalisasi,
            r.jabatan, r.jabatan_khusus, zona,
            LABEL_ZONA_MASTER[zona], r.ukuran_atasan_efektif, r.ukuran_bawahan_efektif,
            r.status_seragam, r.status_proses, r.status_penguasaan,
            r.status_relawan, r.status_pendaftaran, r.no_kta, r.nik, r.no_hp, r.pendidikan, r.keterampilan,
            r.lokasi_tugas, r.penugasan_lokasi, r.pj_proyek, r.penugasan_pj
        ].some(value => String(value || '').toLowerCase().includes(keyword));
        return cocokZona && cocokJenis && cocokStatusRelawan && cocokKata;
    });

    // Filter berdasarkan pop-up Excel (Checkbox kolom aktif)
    filteredData = RelawanTable.filterRows(filteredData, { columnFilters: activeExcelFilters });

    // Sorting Kolom (A-Z / Z-A) atau Default Nama
    if (activeSortColumn) {
        filteredData = RelawanTable.sortRows(filteredData, activeSortColumn, activeSortDirection);
    } else {
        filteredData.sort((a, b) => {
            if (masterSortMode === 'nama_desc') return String(b.nama || '').localeCompare(String(a.nama || ''), 'id');
            if (masterSortMode === 'total_hari') return Number(b.total_hari || 0) - Number(a.total_hari || 0) || String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
            if (masterSortMode === 'persentase_hari') return Number(b.persentase_hari || 0) - Number(a.persentase_hari || 0) || String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
            if (masterSortMode === 'hadir_pertama') return String(a.hadir_pertama || '9999-12-31').localeCompare(String(b.hadir_pertama || '9999-12-31')) || String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
            if (masterSortMode === 'hadir_terakhir') return String(b.hadir_terakhir || '').localeCompare(String(a.hadir_terakhir || '')) || String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
            if (masterSortMode === 'nip') return String(a.nip || '').localeCompare(String(b.nip || ''), 'id');
            return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
        });
    }

    renderTabelMaster(filteredData);
    perbaruiKartuTipeRelawan();
}

// 5. Fungsi Pindah Halaman (Next / Prev)
function ubahHalaman(arah) {
    currentPage += arah;
    renderTabelMaster(filteredData);
}

// 6. Mesin Render HTML & Kalkulasi Baris
function lokasiTugasEfektif(row) {
    return String(row?.penugasan_lokasi || row?.lokasi_tugas || '').trim();
}

function periodeTugasEfektif(row) {
    const mulai = row?.penugasan_mulai || row?.tgl_mulai_tugas || '';
    const selesai = row?.penugasan_selesai || row?.tgl_selesai_tugas || '';
    if (!mulai) return '';
    return `${formatTanggalMaster(mulai)} — ${selesai ? formatTanggalMaster(selesai) : 'sekarang'}`;
}

function pjProyekEfektif(row) {
    return String(row?.penugasan_pj || row?.pj_proyek || '').trim();
}

// Pendaftar daftar ulang belum berstatus 'tetap' di database (karena belum
// punya lokasi/tanggal tugas), tetapi harus tampil di keranjang Relawan Tetap.
function statusRelawanEfektif(row) {
    if (String(row?.status_relawan || 'temporer') === 'tetap') return 'tetap';
    if (String(row?.status_pendaftaran || '') === 'daftar_ulang') return 'daftar_ulang';
    return 'temporer';
}

function cocokTipeRelawan(row, tipe) {
    const status = statusRelawanEfektif(row);
    if (tipe === 'tetap') return status === 'tetap' || status === 'daftar_ulang';
    if (tipe === 'temporer') return status === 'temporer';
    return true;
}

function labelStatusRelawan(row) {
    return { tetap: 'Tetap', daftar_ulang: 'Pendaftar Daftar Ulang', temporer: 'Temporer' }[statusRelawanEfektif(row)];
}

function selTugasTambahan(r) {
    const tetap = (r.status_relawan || 'temporer') === 'tetap';
    if (!tetap) {
        return `
                <td class="px-5 py-3 text-slate-300 dark:text-slate-600 text-center">—</td>
                <td class="px-5 py-3 text-slate-300 dark:text-slate-600 text-center">—</td>
                <td class="px-5 py-3 text-slate-300 dark:text-slate-600 text-center">—</td>`;
    }
    const lokasi = lokasiTugasEfektif(r);
    const periode = periodeTugasEfektif(r);
    const pj = pjProyekEfektif(r);
    const kategori = escapeHTML(r.penugasan_kategori || r.kategori_tugas || '');
    return `
                <td class="px-5 py-3 text-slate-600 dark:text-slate-300">${lokasi ? `<span class="inline-flex px-2 py-1 rounded-md text-xs font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">${escapeHTML(lokasi)}</span>` : '<span class="text-rose-500 text-xs font-bold">Belum diisi</span>'}${kategori ? `<p class="text-[10px] text-slate-400 mt-1">${kategori}</p>` : ''}</td>
                <td class="px-5 py-3 text-xs text-slate-500 dark:text-slate-400">${periode ? escapeHTML(periode) : '-'}</td>
                <td class="px-5 py-3 text-xs text-slate-500 dark:text-slate-400">${pj ? escapeHTML(pj) : '-'}</td>`;
}

function renderTabelMaster(data) {
    const tbody = document.getElementById('tabelMasterBody');
    const pageState = RelawanTable.paginate(data, currentPage, rowsPerPage);
    currentPage = pageState.page;

    if (data.length === 0) {
        tbody.innerHTML = RelawanTable.emptyRow(15, 'Data tidak ditemukan.');
        RelawanTable.updatePagination({
            info: 'infoPaginasi',
            prev: 'btnPrev',
            next: 'btnNext',
            total: 0,
            page: 1,
            pageSize: rowsPerPage,
            formatInfo: () => 'Menampilkan 0 data'
        });
        toggleMasterBulkAction();
        return;
    }

    const startIndex = pageState.start;
    const dataPaginated = pageState.rows;

    let html = '';
    dataPaginated.forEach((r, idx) => {
        const noUrut = startIndex + idx + 1;
        const nipAttr = escapeAttribute(r.nip);
        const zonaEfektif = zonaAsalEfektif(r);
        const nipTampil = escapeHTML(r.nip);
        const namaTampil = escapeHTML(r.nama);
        const orgTampil = escapeHTML(r.asal_organisasi);
        const bidangTampil = escapeHTML(normalisasiJabatanMaster(r.jabatan));
        const daerahTampil = escapeHTML(r.kabupaten_normalisasi || r.asal_daerah || 'Belum diisi');
        const ukuranTampil = escapeHTML(`${r.ukuran_atasan_efektif || r.ukuran_seragam || '-'} / ${r.ukuran_bawahan_efektif || r.ukuran_bawahan_seragam || '-'}`);
        const labelZona = LABEL_ZONA_MASTER[zonaEfektif] || 'Zona belum diisi';
        const statusEfektif = statusRelawanEfektif(r);
        const badgeStatus = statusEfektif === 'tetap'
            ? '<span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-emerald-200 bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">TETAP</span>'
            : statusEfektif === 'daftar_ulang'
                ? '<span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-teal-200 bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300" title="Sudah daftar ulang, belum ditugaskan">PENDAFTAR</span>'
                : '<span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-slate-200 bg-slate-100 text-slate-700 dark:bg-slate-700/15 dark:text-slate-300">TEMPORER</span>';
        const badgeKta = (!r.no_kta && statusEfektif === 'daftar_ulang')
            ? '<span class="inline-flex mt-1 px-2 py-1 rounded-md text-[9px] font-black border border-amber-200 bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" title="Nomor KTA/KTM belum ada; lengkapi saat checklist ulang data">KTA BELUM ADA</span>'
            : '';

        html += `
            <tr class="hover:bg-indigo-50/50 transition-colors">
                <td class="px-4 py-3 text-center bg-slate-50 border-r border-slate-100">
                    <input type="checkbox" class="master-checkbox w-4 h-4 accent-primary cursor-pointer" value="${nipAttr}" onchange="toggleMasterBulkAction()">
                </td>
                <td class="px-4 py-3 text-center text-slate-400 font-bold bg-slate-50 border-r border-slate-100">${noUrut}</td>
                <td class="px-5 py-3 font-mono text-xs text-slate-500">${nipTampil}</td>
                <td class="px-5 py-3 font-bold text-slate-800">${namaTampil}${r.kategori_personel === 'khusus' ? `<span class="ml-2 inline-flex px-2 py-0.5 rounded-full text-[9px] font-black bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" title="Tidak ikut ranking dan syarat kehadiran otomatis">KHUSUS</span><p class="text-[10px] text-violet-600 mt-1">${escapeHTML(r.jabatan_khusus || normalisasiJabatanMaster(r.jabatan) || 'Personel khusus')}</p>` : ''}</td>
                <td class="px-5 py-3 text-slate-600 font-medium">${orgTampil}</td>
                <td class="px-5 py-3 text-center">${badgeStatus}${badgeKta ? '<br>' + badgeKta : ''}</td>
                <td class="px-5 py-3 text-slate-600 font-medium"><span class="bg-slate-100 px-2 py-1 rounded-md text-xs font-bold border border-slate-200">${bidangTampil}</span></td>
                <td class="px-5 py-3"><span class="inline-flex px-2 py-1 rounded-full text-[10px] font-black ${zonaEfektif ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'}">${escapeHTML(labelZona)}</span><p class="text-[10px] text-slate-400 mt-1">${daerahTampil}</p></td>${selTugasTambahan(r)}
                <td class="px-5 py-3 text-center"><p class="font-black text-slate-700">${Number(r.total_hari || 0).toLocaleString('id-ID')} hari</p><p class="text-[10px] text-slate-400">${Number(r.total_sesi || 0).toLocaleString('id-ID')} sesi • ${Number(r.jumlah_proyek || 0)} proyek</p></td>
                <td class="px-5 py-3 text-center"><p class="font-black text-indigo-600">${Number(r.persentase_hari || 0).toFixed(1)}%</p><p class="text-[10px] text-slate-400">${Number(r.persentase_sesi || 0).toFixed(1)}% sesi</p></td>
                <td class="px-5 py-3 text-xs text-slate-500">${r.hadir_pertama ? formatTanggalMaster(r.hadir_pertama) : '-'}<p class="text-[10px] text-slate-400 mt-1">Terakhir: ${r.hadir_terakhir ? formatTanggalMaster(r.hadir_terakhir) : '-'}</p></td>
                <td class="px-5 py-3 font-black text-center">${ukuranTampil}</td>
            </tr>
        `;
    });
    tbody.innerHTML = html;

    RelawanTable.updatePagination({
        info: 'infoPaginasi',
        prev: 'btnPrev',
        next: 'btnNext',
        total: pageState.total,
        page: pageState.page,
        pageSize: pageState.pageSize,
        formatInfo: state => `Baris ${state.startLabel}-${state.end} dari ${state.total.toLocaleString('id-ID')} Data (Hal ${state.page}/${state.totalPages})`
    });
    toggleMasterBulkAction();
}

function formatTanggalMaster(value) {
    if (!value) return '-';
    if (typeof formatTanggalDMY === 'function') return formatTanggalDMY(value, '-');
    const raw = String(value).trim();
    const cocok = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (cocok) return `${cocok[3]}/${cocok[2]}/${cocok[1]}`;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return raw;
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

function formatTanggalWaktuMaster(value) {
    if (!value) return '-';
    if (typeof formatTanggalWaktuDMY === 'function') return formatTanggalWaktuDMY(value);
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return `${formatTanggalMaster(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function skorProfilMaster(row) {
    const kolomTerisi = ['nama', 'asal_organisasi', 'jabatan', 'asal_daerah', 'kategori_wilayah', 'ukuran_seragam', 'catatan_seragam', 'status_relawan', 'nik', 'no_hp', 'alamat', 'pendidikan']
        .filter(key => String(row?.[key] || '').trim() && row[key] !== 'belum_dilengkapi').length;
    return [
        Number(row?.persentase_hari || 0),
        Number(row?.total_hari || 0),
        Number(row?.total_sesi || 0),
        kolomTerisi,
        String(row?.nip || '')
    ];
}

function bandingkanProfilMaster(a, b) {
    const skorA = skorProfilMaster(a);
    const skorB = skorProfilMaster(b);
    return skorB[0] - skorA[0]
        || skorB[1] - skorA[1]
        || skorB[2] - skorA[2]
        || skorB[3] - skorA[3]
        || skorA[4].localeCompare(skorB[4], 'id');
}

function buatGrupDuplikatAman() {
    const groups = new Map();
    masterData.forEach(row => {
        const key = kunciIdentitasMaster(row);
        if (!key) return;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    });
    return [...groups.entries()]
        .filter(([, rows]) => rows.length > 1)
        .map(([key, rows]) => ({ key, rows: rows.sort(bandingkanProfilMaster) }))
        .sort((a, b) => String(a.rows[0]?.nama || '').localeCompare(String(b.rows[0]?.nama || ''), 'id'));
}

function buatKandidatNamaMirip() {
    const perKabupaten = new Map();
    masterData.forEach(row => {
        const kabupaten = kabupatenMaster(row);
        const nama = normalisasiNamaMaster(row?.nama);
        if (!kabupaten || !nama) return;
        if (!perKabupaten.has(kabupaten)) perKabupaten.set(kabupaten, []);
        perKabupaten.get(kabupaten).push(row);
    });
    const hasil = [];
    perKabupaten.forEach((rows, kabupaten) => {
        for (let i = 0; i < rows.length; i += 1) {
            for (let j = i + 1; j < rows.length; j += 1) {
                if (normalisasiNamaMaster(rows[i].nama) === normalisasiNamaMaster(rows[j].nama)) continue;
                if (jarakNamaMaksimalSatu(rows[i].nama, rows[j].nama)) {
                    hasil.push({ key: `${rows[i].nip}\u241F${rows[j].nip}`, kabupaten, rows: [rows[i], rows[j]].sort(bandingkanProfilMaster) });
                }
            }
        }
    });
    return hasil.sort((a, b) => String(a.rows[0]?.nama || '').localeCompare(String(b.rows[0]?.nama || ''), 'id'));
}

function ringkasJaringanKandidatNamaMirip(groups = duplikatMasterMirip) {
    const rowsByNip = new Map();
    const adjacency = new Map();

    (groups || []).forEach(group => {
        const rows = (group?.rows || []).filter(row => row?.nip);
        rows.forEach(row => {
            rowsByNip.set(row.nip, row);
            if (!adjacency.has(row.nip)) adjacency.set(row.nip, new Set());
        });
        for (let i = 0; i < rows.length; i += 1) {
            for (let j = i + 1; j < rows.length; j += 1) {
                adjacency.get(rows[i].nip).add(rows[j].nip);
                adjacency.get(rows[j].nip).add(rows[i].nip);
            }
        }
    });

    const visited = new Set();
    const components = [];
    adjacency.forEach((_, startNip) => {
        if (visited.has(startNip)) return;
        const queue = [startNip];
        const members = [];
        visited.add(startNip);
        while (queue.length) {
            const nip = queue.shift();
            members.push(rowsByNip.get(nip));
            (adjacency.get(nip) || []).forEach(nextNip => {
                if (visited.has(nextNip)) return;
                visited.add(nextNip);
                queue.push(nextNip);
            });
        }
        components.push(members.filter(Boolean));
    });

    components.sort((a, b) => b.length - a.length
        || String(a[0]?.nama || '').localeCompare(String(b[0]?.nama || ''), 'id'));
    const terbesar = components[0] || [];
    const ukuranJaringanPerNip = new Map();
    components.forEach(component => component.forEach(row => ukuranJaringanPerNip.set(row.nip, component.length)));
    return {
        pasangan: (groups || []).length,
        profil: rowsByNip.size,
        jaringan: components.length,
        terbesar: terbesar.length,
        ukuranJaringanPerNip,
        contohTerbesar: terbesar
            .map(row => String(row?.nama || '').trim())
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b, 'id'))
            .slice(0, 8)
    };
}

function profilUtamaDuplikat(group) {
    return [...(group?.rows || [])].sort(bandingkanProfilMaster)[0] || null;
}

function perbaruiRingkasanDuplikat() {
    duplikatMasterGroups = buatGrupDuplikatAman();
    duplikatMasterMirip = buatKandidatNamaMirip();
    const jumlahProfil = duplikatMasterGroups.reduce((total, group) => total + group.rows.length, 0);
    const duplicateCard = document.getElementById('ringkasanMasterDuplikat');
    const duplicateBadge = document.getElementById('badgeDuplikatMaster');
    if (duplicateCard) duplicateCard.textContent = Number(jumlahProfil).toLocaleString('id-ID');
    if (duplicateBadge) duplicateBadge.textContent = Number(duplikatMasterGroups.length + duplikatMasterMirip.length).toLocaleString('id-ID');
}

function bukaModalRapikanMaster() {
    duplikatMasterGroups = buatGrupDuplikatAman();
    duplikatMasterMirip = buatKandidatNamaMirip();
    renderDuplikatMaster();
    document.getElementById('modalRapikanMaster')?.classList.remove('hidden');
}

function tutupModalRapikanMaster() {
    document.getElementById('modalRapikanMaster')?.classList.add('hidden');
}

function renderDuplikatMaster() {
    const list = document.getElementById('duplikatMasterList');
    const count = document.getElementById('jumlahGrupDuplikat');
    const bulkButton = document.getElementById('btnGabungSemuaDuplikat');
    const miripList = document.getElementById('duplikatMasterMiripList');
    const miripCount = document.getElementById('jumlahKandidatMirip');
    const miripRisk = document.getElementById('risikoKandidatMirip');
    const mergeAllSimilarButton = document.getElementById('btnGabungSemuaMirip');
    const miripFilter = document.getElementById('filterKandidatMirip')?.value || 'prioritas';
    if (!list) return;
    if (count) count.textContent = `${duplikatMasterGroups.length.toLocaleString('id-ID')} kelompok identik`;
    const ringkasanMirip = ringkasJaringanKandidatNamaMirip();
    const kandidatDenganMeta = duplikatMasterMirip.map((group, index) => {
        const organisasiSama = normalisasiKunciMaster(group.rows[0].asal_organisasi) === normalisasiKunciMaster(group.rows[1].asal_organisasi);
        const namaCukupPanjang = Math.min(...group.rows.map(row => normalisasiNamaMaster(row.nama).length)) >= 5;
        const ukuranJaringan = ringkasanMirip.ukuranJaringanPerNip.get(group.rows[0].nip) || 2;
        return { group, index, organisasiSama, ukuranJaringan, prioritas: organisasiSama && namaCukupPanjang && ukuranJaringan === 2 };
    });
    const jumlahPrioritas = kandidatDenganMeta.filter(item => item.prioritas).length;
    if (miripCount) miripCount.textContent = `${jumlahPrioritas.toLocaleString('id-ID')} prioritas / ${ringkasanMirip.pasangan.toLocaleString('id-ID')} pasangan`;
    if (miripRisk) {
        if (!ringkasanMirip.profil) {
            miripRisk.classList.add('hidden');
            miripRisk.innerHTML = '';
        } else {
            const contoh = ringkasanMirip.contohTerbesar.map(escapeHTML).join(', ');
            miripRisk.classList.remove('hidden');
            miripRisk.innerHTML = `<p class="font-black"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Merge massal akan menggabungkan setiap jaringan kandidat menjadi satu profil.</p><p class="mt-1">${ringkasanMirip.pasangan.toLocaleString('id-ID')} pasangan melibatkan ${ringkasanMirip.profil.toLocaleString('id-ID')} profil dalam ${ringkasanMirip.jaringan.toLocaleString('id-ID')} jaringan. Jaringan terbesar berisi ${ringkasanMirip.terbesar.toLocaleString('id-ID')} profil${contoh ? ` seperti ${contoh}${ringkasanMirip.terbesar > ringkasanMirip.contohTerbesar.length ? ', dan lainnya' : ''}` : ''}.</p><p class="mt-1">Profil berpersentase tertinggi dipertahankan; jika sama, sistem memilih hari lalu sesi terbanyak. Setiap batch disimpan agar dapat dipisahkan kembali.</p>`;
        }
    }
    if (bulkButton) bulkButton.disabled = duplikatMasterGroups.length === 0;
    if (mergeAllSimilarButton) mergeAllSimilarButton.disabled = duplikatMasterMirip.length === 0;
    if (!duplikatMasterGroups.length) {
        list.innerHTML = '<div class="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500/30 p-5 text-sm text-emerald-700 dark:text-emerald-300"><i class="fa-solid fa-circle-check mr-2"></i>Tidak ada nama identik dalam kabupaten yang sama.</div>';
    } else {
        list.innerHTML = duplikatMasterGroups.map((group, index) => {
            const target = profilUtamaDuplikat(group);
            const nama = escapeHTML(target?.nama || '-');
            const kabupaten = escapeHTML(kabupatenMaster(target) || '-');
            const anggota = group.rows.map(row => {
                const isTarget = row.nip === target?.nip;
                return `<li class="py-2 border-b border-slate-100 dark:border-slate-700 last:border-0"><div class="flex items-center justify-between gap-3"><span><strong>${escapeHTML(row.nip)}</strong><span class="text-slate-500 dark:text-slate-400 ml-2">${Number(row.total_hari || 0)} hari</span></span><span class="text-[10px] font-black ${isTarget ? 'text-emerald-600' : 'text-amber-600'}">${isTarget ? 'DIPERTAHANKAN' : 'DIGABUNG'}</span></div><p class="text-[10px] text-slate-400 mt-1">${escapeHTML(row.asal_organisasi || '-')} • ${escapeHTML(row.jabatan || '-')}</p></li>`;
            }).join('');
            return `<article class="rounded-xl border border-slate-200 dark:border-slate-700 p-4 bg-white dark:bg-slate-800"><div class="flex flex-wrap items-start justify-between gap-3"><div><p class="font-black">${nama}</p><p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Kabupaten: ${kabupaten}</p><p class="text-[10px] text-slate-400 mt-1">Bidang boleh berbeda; persentase tertinggi dipertahankan. Jika sama, dipilih hari lalu sesi terbanyak.</p></div><button onclick="gabungkanKelompokAman(${index})" class="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-black"><i class="fa-solid fa-code-merge mr-1"></i>Gabungkan kelompok</button></div><ul class="mt-3 text-xs">${anggota}</ul></article>`;
        }).join('');
    }

    if (miripList) {
        const kandidatTampil = kandidatDenganMeta
            .filter(item => miripFilter === 'semua'
                || (miripFilter === 'prioritas' && item.prioritas)
                || (miripFilter === 'organisasi_berbeda' && !item.organisasiSama))
            .sort((a, b) => Number(b.prioritas) - Number(a.prioritas)
                || String(a.group.rows[0]?.nama || '').localeCompare(String(b.group.rows[0]?.nama || ''), 'id'));
        miripList.innerHTML = kandidatTampil.length
            ? kandidatTampil.map(item => {
                const { group, index, organisasiSama, ukuranJaringan, prioritas } = item;
                const badge = prioritas
                    ? '<span class="text-[10px] font-black px-2 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">Prioritas review, bukan auto-merge</span>'
                    : organisasiSama
                        ? `<span class="text-[10px] font-black px-2 py-1 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">Jaringan ${ukuranJaringan} profil</span>`
                        : '<span class="text-[10px] font-black px-2 py-1 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">Organisasi berbeda</span>';
                return `<article class="rounded-xl border border-violet-200 dark:border-violet-500/30 p-4 bg-violet-50/60 dark:bg-violet-500/5"><div class="flex flex-wrap items-center justify-between gap-3"><div><div class="flex flex-wrap items-center gap-2"><p class="font-black">${escapeHTML(group.rows[0].nama)} <span class="text-slate-400">↔</span> ${escapeHTML(group.rows[1].nama)}</p>${badge}</div><p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Kabupaten ${escapeHTML(group.kabupaten)} • ${escapeHTML(group.rows[0].asal_organisasi || '-')} / ${escapeHTML(group.rows[1].asal_organisasi || '-')}</p><p class="text-[10px] text-violet-600 dark:text-violet-300 mt-1">Kemiripan satu karakter hanya petunjuk, bukan bukti bahwa keduanya satu orang.</p></div><button onclick="tinjauKandidatNamaMirip(${index})" class="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-black"><i class="fa-solid fa-magnifying-glass mr-1"></i>Periksa 2 Profil</button></div></article>`;
            }).join('')
            : `<p class="text-sm text-slate-400">Tidak ada kandidat pada filter ${miripFilter === 'prioritas' ? 'prioritas review' : 'yang dipilih'}.</p>`;
    }
}

async function gabungkanKelompokAman(index, tampilkanKonfirmasi = true) {
    const group = duplikatMasterGroups[index];
    const target = profilUtamaDuplikat(group);
    const sources = (group?.rows || []).filter(row => row.nip !== target?.nip);
    if (!target || !sources.length) return { berhasil: 0, gagal: 0 };
    if (tampilkanKonfirmasi && !confirm(`Gabungkan ${sources.length} profil duplikat untuk ${target.nama} dari ${target.asal_organisasi}?\n\nNIP ${target.nip} dipertahankan. Data sumber dipindahkan ke profil utama dan salinan sebelum merge disimpan agar dapat dipisahkan kembali.`)) return { dibatalkan: true };
    try {
        const res = await callSupabaseRpc('merge_relawan_terpadu_v3', {
            p_nips: group.rows.map(row => row.nip),
            p_target_nip: target.nip,
            p_profile: {
                nama: rapikanNamaMaster(target.nama),
                asal_organisasi: rapikanOrganisasiMaster(target.asal_organisasi),
                jabatan: normalisasiJabatanMaster(target.jabatan),
                asal_daerah: target.kabupaten_normalisasi || target.asal_daerah || null,
                kabupaten_normalisasi: kabupatenMaster(target) || null,
                kategori_wilayah: kategoriWilayahEfektif(target),
                zona_asal: zonaAsalEfektif(target) || null,
                ukuran_seragam: target.ukuran_seragam || null,
                ukuran_bawahan_seragam: target.ukuran_bawahan_efektif || target.ukuran_bawahan_seragam || null,
                catatan_seragam: target.catatan_seragam || null
            },
            p_alasan: 'Nama identik dan kabupaten sama'
        });
        if (res.status !== 'success') throw new Error(res.message || 'Merge ditolak server');
        return { berhasil: sources.length, gagal: 0 };
    } catch (error) {
        console.error('Merge duplikat kabupaten:', error);
        if (tampilkanKonfirmasi) showToast(error.message || 'Merge gagal.', 'error');
        return { berhasil: 0, gagal: sources.length };
    }
}

function tinjauKandidatNamaMirip(index) {
    const group = duplikatMasterMirip[index];
    if (!group || group.rows.length < 2) return;
    manualMergeSelectedNips = new Set(group.rows.map(row => row.nip));
    const target = profilUtamaDuplikat(group);
    manualMergeTargetNip = target.nip;
    renderPengaturanMergeManual();
    isiFormMergeManual(target);
    tutupModalRapikanMaster();
    document.getElementById('modalMergeManual')?.classList.remove('hidden');
}

async function gabungkanSemuaDuplikat() {
    if (!duplikatMasterGroups.length) return;
    const konfirmasi = confirm(`Gabungkan ${duplikatMasterGroups.length} kelompok nama identik dalam kabupaten yang sama?\n\nBidang boleh berbeda. Kandidat nama berbeda satu huruf tidak ikut digabung otomatis dan tetap harus ditinjau manual.`);
    if (!konfirmasi) return;
    const groups = [...duplikatMasterGroups];
    let berhasil = 0;
    let gagal = 0;
    for (let index = 0; index < groups.length; index += 1) {
        const hasil = await gabungkanKelompokAman(index, false);
        berhasil += hasil.berhasil || 0;
        gagal += hasil.gagal || 0;
    }
    showToast(`Perapian selesai: ${berhasil} profil digabung${gagal ? `, ${gagal} gagal` : ''}.`, gagal ? 'error' : 'success');
    tutupModalRapikanMaster();
    await loadMasterData();
}

async function gabungkanSemuaKandidatMirip() {
    const ringkasan = ringkasJaringanKandidatNamaMirip();
    if (!ringkasan.pasangan) return;
    const konfirmasi = confirm(`GABUNGKAN SELURUH KANDIDAT NAMA MIRIP\n\n${ringkasan.pasangan} pasangan akan dilebur menjadi ${ringkasan.jaringan} jaringan. Setiap jaringan menjadi satu profil dan profil dengan persentase kehadiran tertinggi dipertahankan.\n\nSistem akan menyimpan jurnal lengkap agar setiap batch dapat dipisahkan kembali. Lanjutkan?`);
    if (!konfirmasi) return;

    const button = document.getElementById('btnGabungSemuaMirip');
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menggabungkan...';
    try {
        const res = await callSupabaseRpc('gabungkan_semua_kandidat_mirip', {});
        if (res.status !== 'success') throw new Error((res.result && res.result.message) || res.message || 'Merge massal ditolak server');
        showToast(`Selesai: ${Number(res.profil_sumber_digabung || 0)} profil digabung dalam ${Number(res.jaringan_digabung || 0)} batch.`, 'success');
        tutupModalRapikanMaster();
        await loadMasterData();
    } catch (error) {
        showToast(error.message || 'Merge seluruh kandidat gagal.', 'error');
        console.error('Merge seluruh kandidat gagal:', error);
    } finally {
        button.disabled = false;
        button.innerHTML = '<i class="fa-solid fa-network-wired mr-1"></i>Gabungkan Semua Kandidat';
    }
}

// ==========================================
// FUNGSI KHUSUS POP-UP EXCEL FILTER MASTER (DENGAN SEARCH & SELECT/DESELECT ALL)
// ==========================================

function bukaExcelFilterMaster(columnKey, event) {
    event?.stopPropagation();
    RelawanTable.openColumnFilter({
        event,
        columnKey,
        rows: masterData,
        selected: activeExcelFilters[columnKey] || [],
        onApply: (selected, key) => {
            activeExcelFilters[key] = selected;
            currentPage = 1;
            terapkanFilterDanPaginasi();
        },
        onSort: (key, direction) => sortDataKolomMaster(key, direction),
        onReset: key => resetFilterKolomMaster(key)
    });
}

function sortDataKolomMaster(columnKey, direction) {
    activeSortColumn = columnKey;
    activeSortDirection = direction;
    currentPage = 1;
    terapkanFilterDanPaginasi();
    const popup = document.getElementById('excelFilterPopup');
    if (popup) popup.classList.add('hidden');
}

function resetFilterKolomMaster(columnKey) {
    delete activeExcelFilters[columnKey];
    currentPage = 1;
    terapkanFilterDanPaginasi();
    const popup = document.getElementById('excelFilterPopup');
    if (popup) popup.classList.add('hidden');
}

// ------------------------------------------
// FUNGSI HAPUS MASSAL & TUNGGAL MASTER DATA
// ------------------------------------------

function toggleAllMaster(source) { 
    document.querySelectorAll('.master-checkbox').forEach(cb => cb.checked = source.checked); 
    toggleMasterBulkAction(); 
}

function toggleMasterBulkAction() {
    const checkboxes = [...document.querySelectorAll('.master-checkbox')];
    const count = checkboxes.filter(checkbox => checkbox.checked).length;
    const actions = document.getElementById('masterSelectionActions');
    const detailButton = document.getElementById('btnDetailMasterTerpilih');
    const editButton = document.getElementById('btnEditMasterTerpilih');
    const mergeButton = document.getElementById('btnMergeMasterTerpilih');
    const checkAll = document.getElementById('checkAllMaster');

    actions?.classList.toggle('hidden', count === 0);
    actions?.classList.toggle('flex', count > 0);
    const selectedCount = document.getElementById('selectedMasterCount');
    if (selectedCount) selectedCount.innerText = count;
    detailButton?.classList.toggle('hidden', count !== 1);
    editButton?.classList.toggle('hidden', count !== 1);
    mergeButton?.classList.toggle('hidden', count < 2);
    if (checkAll) {
        checkAll.checked = checkboxes.length > 0 && count === checkboxes.length;
        checkAll.indeterminate = count > 0 && count < checkboxes.length;
    }
}

function bersihkanPilihanMaster() {
    document.querySelectorAll('.master-checkbox').forEach(checkbox => { checkbox.checked = false; });
    const checkAll = document.getElementById('checkAllMaster');
    if (checkAll) {
        checkAll.checked = false;
        checkAll.indeterminate = false;
    }
    toggleMasterBulkAction();
}

function profilMasterTerpilihTunggal() {
    const selected = masterTerpilih();
    if (selected.length !== 1) {
        showToast('Pilih tepat satu personel untuk aksi ini.', 'error');
        return null;
    }
    return selected[0];
}

function bukaDetailMasterTerpilih() {
    const row = profilMasterTerpilihTunggal();
    if (row) bukaDetailPersonel(row.nip);
}

function bukaEditMasterTerpilih() {
    const row = profilMasterTerpilihTunggal();
    if (!row) return;
    bukaModalEdit(
        row.nip,
        row.nama,
        row.jabatan,
        row.asal_organisasi,
        row.kabupaten_normalisasi || row.asal_daerah || '',
        zonaAsalEfektif(row),
        row.ukuran_atasan_efektif || row.ukuran_seragam || '',
        row.ukuran_bawahan_efektif || row.ukuran_bawahan_seragam || '',
        row.catatan_seragam || '',
        row.kategori_personel || 'reguler',
        row.jabatan_khusus || '',
        row.alasan_khusus || '',
        row.status_relawan || 'temporer',
        row.tgl_mulai_tugas || '',
        row.tgl_selesai_tugas || '',
        row.lokasi_tugas || '',
        row.pj_proyek || '',
        row.kategori_tugas || '',
        row
    );
}

async function deleteBulkMaster() {
    const checked = document.querySelectorAll('.master-checkbox:checked');
    if (checked.length === 0) return;
    await bukaHapusPermanen(Array.from(checked).map(cb => cb.value));
}

function renderRingkasanMaster() {
    // Ringkasan zona mengikuti keranjang yang sedang aktif: di tampilan
    // Relawan Tetap, angka Global/Zona 1..4 hanya menghitung tetap + pendaftar.
    const tipe = document.getElementById('filterStatusRelawan')?.value || '';
    const scope = tipe ? masterData.filter(row => cocokTipeRelawan(row, tipe)) : masterData;
    const countZona = key => scope.filter(row => zonaAsalEfektif(row) === key).length;
    const values = {
        ringkasanMasterGlobal: scope.length,
        ringkasanMasterZona1: countZona('zona_1'),
        ringkasanMasterZona2: countZona('zona_2'),
        ringkasanMasterZona3: countZona('zona_3'),
        ringkasanMasterZona4: countZona('zona_4'),
        ringkasanMasterPusat: countZona('zona_pusat_otonom'),
        ringkasanMasterBelum: scope.filter(row => !zonaAsalEfektif(row)).length
    };
    Object.entries(values).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (element) element.textContent = Number(value).toLocaleString('id-ID');
    });
    const caption = document.getElementById('ringkasanMasterGlobalLabel');
    if (caption) caption.textContent = tipe === 'tetap' ? 'relawan tetap' : tipe === 'temporer' ? 'relawan temporer' : 'seluruh personel';
    perbaruiRingkasanDuplikat();
}

function ubahUrutanMaster() {
    masterSortMode = document.getElementById('sortMaster')?.value || 'nama';
    activeSortColumn = '';
    activeSortDirection = 'asc';
    currentPage = 1;
    terapkanFilterDanPaginasi();
}

function resetKontrolMaster() {
    const values = {
        cariData: '',
        filterZonaMaster: '',
        filterJenisMaster: '',
        filterStatusRelawan: '',
        sortMaster: 'nama',
        limitData: '50'
    };
    Object.entries(values).forEach(([id, value]) => {
        const el = document.getElementById(id);
        if (el) el.value = value;
    });
    rowsPerPage = 50;
    masterSortMode = 'nama';
    activeExcelFilters = {};
    activeSortColumn = '';
    activeSortDirection = 'asc';
    currentPage = 1;
    terapkanFilterDanPaginasi();
}

function filterMasterWilayahKosong() {
    const zona = document.getElementById('filterZonaMaster');
    if (zona) zona.value = 'belum';
    delete activeExcelFilters.zona_asal;
    currentPage = 1;
    terapkanFilterDanPaginasi();
    showToast('Menampilkan personel yang zona asalnya belum dilengkapi.', 'info');
}

function filterMasterZona(zona) {
    const select = document.getElementById('filterZonaMaster');
    if (select) select.value = zona || '';
    delete activeExcelFilters.zona_asal;
    currentPage = 1;
    terapkanFilterDanPaginasi();
    showToast(zona ? `Menampilkan ${LABEL_ZONA_MASTER[zona] || zona}.` : 'Menampilkan seluruh zona.', 'info');
}

// Tampilan pemilih: 3 kartu, data disembunyikan sampai salah satu dipilih.
function tampilkanPilihanMaster() {
    document.getElementById('masterPilihTampilan')?.classList.remove('hidden');
    document.getElementById('masterDataArea')?.classList.add('hidden');
}

function filterTipeRelawan(tipe) {
    const select = document.getElementById('filterStatusRelawan');
    const nilai = (tipe === 'tetap' || tipe === 'temporer') ? tipe : '';
    if (select) select.value = nilai;
    document.getElementById('masterPilihTampilan')?.classList.add('hidden');
    document.getElementById('masterDataArea')?.classList.remove('hidden');
    currentPage = 1;
    terapkanFilterDanPaginasi();
}

function perbaruiKartuTipeRelawan() {
    const nilai = document.getElementById('filterStatusRelawan')?.value || '';
    const aktif = nilai || 'semua';
    ['semua', 'tetap', 'temporer'].forEach(tipe => {
        const kartu = document.getElementById(`kartuTipe${tipe.charAt(0).toUpperCase()}${tipe.slice(1)}`);
        if (kartu) kartu.setAttribute('aria-pressed', String(aktif === tipe));
    });

    const jumlah = tipe => masterData.filter(row => cocokTipeRelawan(row, tipe)).length;
    const values = {
        ringkasanRelawanSemua: masterData.length,
        ringkasanRelawanTetap: jumlah('tetap'),
        ringkasanRelawanTemporer: jumlah('temporer')
    };
    Object.entries(values).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (element) element.textContent = Number(value).toLocaleString('id-ID');
    });

    const label = { '': 'Seluruh Relawan', tetap: 'Data Relawan Tetap', temporer: 'Data Relawan Temporer' }[nilai] || 'Seluruh Relawan';
    const labelAktif = document.getElementById('labelDataAktif');
    if (labelAktif) labelAktif.textContent = label;

    // Import daftar ulang hanya tersedia setelah kartu "Relawan Tetap" dipilih.
    const tombolImpor = document.getElementById('btnImportDaftarUlang');
    if (tombolImpor) tombolImpor.classList.toggle('hidden', nilai !== 'tetap');

    // Angka Global/Zona harus ikut keranjang yang sedang dipilih.
    renderRingkasanMaster();
}

async function bukaHapusPermanen(nips) {
    pendingDeleteNips = [...new Set((nips || []).filter(Boolean))];
    pendingDeleteImpact = {};
    if (!pendingDeleteNips.length) return;
    document.getElementById('hapusPermanenAlasan').value = '';
    document.getElementById('hapusPermanenFrasa').value = '';
    document.getElementById('hapusPermanenSeragam').checked = false;
    document.getElementById('hapusPermanenSeragamWrap').classList.add('hidden');
    document.getElementById('hapusPermanenDampak').innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i>Memeriksa data terkait...';
    document.getElementById('modalHapusPermanen').classList.remove('hidden');
    try {
        const res = await callSupabaseRpc('pratinjau_hapus_personel', { p_nips: pendingDeleteNips });
        if (res.status !== 'success') throw new Error(res.message || 'Pratinjau penghapusan gagal');
        pendingDeleteImpact = res.result && typeof res.result === 'object' ? res.result : res;
        const d = pendingDeleteImpact;
        document.getElementById('hapusPermanenDampak').innerHTML = `<p class="font-black mb-2">Dampak untuk ${Number(d.profil || pendingDeleteNips.length)} profil:</p><div class="grid grid-cols-2 gap-2 text-xs"><span>Absensi: <b>${Number(d.absensi || 0).toLocaleString('id-ID')}</b></span><span>Kredit historis: <b>${Number(d.historis || 0).toLocaleString('id-ID')}</b></span><span>Status seragam: <b>${Number(d.status_seragam || 0).toLocaleString('id-ID')}</b></span><span>Riwayat seragam: <b>${Number(d.riwayat_seragam || 0).toLocaleString('id-ID')}</b></span><span>Mutasi stok dianonimkan: <b>${Number(d.mutasi_stok || 0).toLocaleString('id-ID')}</b></span><span class="${Number(d.seragam_belum_selesai || 0) ? 'text-amber-700 font-black' : ''}">Seragam belum selesai: <b>${Number(d.seragam_belum_selesai || 0).toLocaleString('id-ID')}</b></span></div>`;
        document.getElementById('hapusPermanenSeragamWrap').classList.toggle('hidden', !Number(d.seragam_belum_selesai || 0));
    } catch (error) {
        document.getElementById('hapusPermanenDampak').innerHTML = `<p class="text-red-600 font-bold">${escapeHTML(error.message || 'Pratinjau gagal.')}</p>`;
    }
}

function tutupHapusPermanen() {
    document.getElementById('modalHapusPermanen')?.classList.add('hidden');
    pendingDeleteNips = [];
    pendingDeleteImpact = {};
}

async function eksekusiHapusPermanen() {
    const frasa = document.getElementById('hapusPermanenFrasa').value;
    const alasan = document.getElementById('hapusPermanenAlasan').value.trim();
    const seragamBelum = Number(pendingDeleteImpact.seragam_belum_selesai || 0);
    const seragamSelesai = document.getElementById('hapusPermanenSeragam').checked;
    if (frasa !== 'HAPUS PERMANEN') { showToast('Ketik HAPUS PERMANEN dengan tepat.', 'error'); return; }
    if (!alasan) { showToast('Alasan penghapusan wajib diisi.', 'error'); return; }
    if (seragamBelum && !seragamSelesai) { showToast('Selesaikan dan konfirmasi status fisik seragam terlebih dahulu.', 'error'); return; }
    const btn = document.getElementById('btnEksekusiHapusPermanen');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menghapus...';
    try {
        const res = await callSupabaseRpc('hapus_personel_permanen', {
            p_nips: pendingDeleteNips, p_frasa: frasa, p_alasan: alasan,
            p_selesaikan_seragam: seragamSelesai
        });
        if (res.status !== 'success' || res.ok === false) throw new Error(res.message || 'Penghapusan ditolak database');
        showToast(`${Number(res.profil_dihapus || 0)} profil dan data terkait berhasil dihapus permanen.`, 'success');
        tutupHapusPermanen();
        document.getElementById('checkAllMaster').checked = false;
        toggleMasterBulkAction();
        await loadMasterData();
    } catch (error) {
        showToast(error.message || 'Hapus permanen gagal.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-trash mr-1"></i>Hapus Permanen';
    }
}

// ------------------------------------------
// ZONA EDIT MASTER DATA
// ------------------------------------------

let currentEditNip = "";

// PostgREST menjawab 404 / "Could not find the function ... in the schema cache"
// bila RPC belum ada di database (migrasi belum dijalankan).
function rpcFungsiTidakDitemukan(res) {
    const pesan = String(res?.message || '');
    return res?.httpStatus === 404
        || /could not find the function|schema cache|function .* does not exist/i.test(pesan);
}

function kategoriWilayahOtomatisMaster(organisasi, daerah, zonaAsal) {
    const org = normalisasiKunciMaster(organisasi);
    const kabupaten = normalisasiKunciMaster(daerah);
    if (zonaAsal === 'zona_pusat_otonom') return 'pusat_otonom';
    if (zonaAsal === 'zona_4') return 'zona_4';
    if (org === 'PUSAT' || /(^|\s)JOMBANG(\s|$)/.test(kabupaten)) return 'jombang';
    if (kabupaten || zonaAsal) return 'luar_jombang';
    return 'belum_dilengkapi';
}

function bukaModalEdit(nip, nama, bidang, org, daerah = '', zonaAsal = '', ukuran = '', ukuranBawahan = '', catatanSeragam = '', kategoriPersonel = 'reguler', jabatanKhusus = '', alasanKhusus = '', statusRelawan = 'temporer', tglMulaiTugas = '', tglSelesaiTugas = '', lokasiTugas = '', pjProyek = '', kategoriTugas = '', identitas = {}) {
    currentEditMode = 'edit';
    currentEditNip = nip;
    document.getElementById('judulModalEdit').innerHTML = '<i class="fa-solid fa-pen-to-square mr-2"></i>Edit Data Personel';
    document.getElementById('subjudulModalEdit').textContent = 'Ubah seluruh profil, termasuk status personel khusus dan wilayah.';
    document.getElementById('labelEditNip').textContent = 'NIP / ID (Tidak bisa diubah)';
    document.getElementById('editNip').readOnly = true;
    document.getElementById('editNip').classList.add('cursor-not-allowed');
    document.getElementById('editNip').value = nip;
    document.getElementById('editNama').value = nama;
    document.getElementById('editBidang').value = normalisasiJabatanMaster(bidang);
    document.getElementById('editOrg').value = org;
    document.getElementById('editDaerah').value = daerah;
    document.getElementById('editZonaAsal').value = zonaAsal || '';
    // M3: pilih kartu tipe relawan sesuai status yang tersimpan.
    pilihTipeRelawan(statusRelawan === 'tetap' ? 'tetap' : 'temporer');
    document.getElementById('editTglMulaiTugas').value = tglMulaiTugas || '';
    document.getElementById('editTglSelesaiTugas').value = tglSelesaiTugas || '';
    document.getElementById('editLokasiTugas').value = lokasiTugas || '';
    document.getElementById('editPjProyek').value = pjProyek || '';
    isiOpsiKategoriTugas('editKategoriTugas', kategoriTugas || '');
    isiFormIdentitasEdit(identitas);
    isiOpsiUkuranMaster('editUkuranSeragam', 'atasan', ukuran);
    isiOpsiUkuranMaster('editUkuranBawahan', 'bawahan', ukuranBawahan);
    document.getElementById('editCatatanSeragam').value = catatanSeragam;
    document.getElementById('editKategoriPersonel').value = kategoriPersonel || 'reguler';
    document.getElementById('editJabatanKhusus').value = jabatanKhusus;
    document.getElementById('editAlasanKhusus').value = alasanKhusus;
    ubahKategoriPersonelEdit();

    document.getElementById('modalEdit').classList.remove('hidden');
}

const FIELD_IDENTITAS_EDIT = ['editNik', 'editAlamat', 'editNoHp', 'editKtaOpshid', 'editTglLahir', 'editJenisKelamin', 'editPendidikan', 'editKeterampilan', 'editCatatanIdentitas'];

function isiFormIdentitasEdit(nilai = {}) {
    const data = nilai || {};
    const isian = {
        editNik: data.nik || '',
        editAlamat: data.alamat || '',
        editNoHp: data.no_hp || '',
        editKtaOpshid: data.no_kta || '',
        editTglLahir: data.tgl_lahir ? String(data.tgl_lahir).slice(0, 10) : '',
        editJenisKelamin: data.jenis_kelamin || '',
        editPendidikan: data.pendidikan || '',
        editKeterampilan: data.keterampilan || '',
        editCatatanIdentitas: data.catatan_identitas || ''
    };
    Object.entries(isian).forEach(([id, value]) => {
        const field = document.getElementById(id);
        if (field) field.value = value;
    });
    // Blok identitas dibuka otomatis bila sudah ada isinya, supaya data lama
    // tidak terlihat "hilang" hanya karena tertutup.
    const blok = document.getElementById('editIdentitasFields');
    if (blok) blok.open = Object.values(isian).some(Boolean);
}

function bacaFormIdentitasEdit() {
    const nilai = id => String(document.getElementById(id)?.value || '').trim();
    return {
        nik: nilai('editNik').replace(/\s+/g, ''),
        alamat: nilai('editAlamat'),
        no_hp: nilai('editNoHp'),
        no_kta: nilai('editKtaOpshid').toUpperCase(),
        tgl_lahir: nilai('editTglLahir') || null,
        jenis_kelamin: nilai('editJenisKelamin'),
        pendidikan: nilai('editPendidikan'),
        keterampilan: nilai('editKeterampilan'),
        catatan_identitas: nilai('editCatatanIdentitas')
    };
}

// Kolom no_kta baru ada setelah migrasi fase27. Simpan terpisah supaya form
// manual tetap bisa menyimpan profil walau migrasi belum diterapkan.
async function simpanNoKtaManual(nip, noKta) {
    const res = await supabaseFetch(`master_relawan?nip=eq.${encodeURIComponent(nip)}`, 'PATCH', { no_kta: noKta });
    if (res.status === 'success') return res;
    const pesan = String(res.message || '');
    if (/no_kta|column .* does not exist|schema cache/i.test(pesan)) {
        return { status: 'column_missing', message: pesan };
    }
    if (/idx_master_relawan_no_kta_unik|duplicate key/i.test(pesan)) {
        return { status: 'duplicate', message: 'Nomor KTA/KTM sudah dipakai personel lain.' };
    }
    return res;
}

// Penugasan relawan (relawan_penugasan) dipelihara oleh RPC penyimpanan master itu sendiri:
// simpan_personel_v5 (db/fase26_master_identitas_relawan.sql) dan simpan_personel_v4 (db/fase24)
// sudah menutup baris penugasan lama lalu upsert baris baru dengan parameter yang sama.
// Dulu di sini ada panggilan kedua ke RPC 'kelola_relawan_penugasan' yang tidak pernah dibuat di
// db/ dan tidak ada di database produksi (404 PGRST202). Akibatnya admin melihat toast
// "migrasi fase25 belum dijalankan" disusul toast "Data penugasan berhasil disimpan", lalu
// loadMasterData() jalan dua kali. Jangan menambahkan RPC kedua: dua sumber aturan penugasan
// akan bertabrakan dengan guard yang sudah ada di v5.

function bukaModalTambahPersonel() {
    currentEditMode = 'add';
    currentEditNip = '';
    document.getElementById('judulModalEdit').innerHTML = '<i class="fa-solid fa-user-plus mr-2"></i>Tambah Personel Manual';
    document.getElementById('subjudulModalEdit').textContent = 'Tambahkan personel reguler atau jabatan khusus. ID boleh dikosongkan agar dibuat otomatis.';
    document.getElementById('labelEditNip').textContent = 'NIP / ID (Opsional — otomatis jika kosong)';
    const nipInput = document.getElementById('editNip');
    nipInput.readOnly = false;
    nipInput.classList.remove('cursor-not-allowed');
    nipInput.value = '';
    ['editNama','editBidang','editOrg','editDaerah','editJabatanKhusus','editAlasanKhusus','editCatatanSeragam','editTglMulaiTugas','editTglSelesaiTugas','editLokasiTugas','editPjProyek','editKategoriTugas', ...FIELD_IDENTITAS_EDIT].forEach(id => { document.getElementById(id).value = ''; });
    isiOpsiKategoriTugas('editKategoriTugas', '');
    const blokIdentitas = document.getElementById('editIdentitasFields');
    if (blokIdentitas) blokIdentitas.open = false;
    document.getElementById('editZonaAsal').value = '';
    isiOpsiUkuranMaster('editUkuranSeragam', 'atasan', '');
    isiOpsiUkuranMaster('editUkuranBawahan', 'bawahan', '');
    document.getElementById('editKategoriPersonel').value = 'reguler';
    document.getElementById('editStatusRelawan').value = 'tetap';
    ubahKategoriPersonelEdit();
    pilihTipeRelawan('tetap');
    document.getElementById('modalEdit').classList.remove('hidden');
    setTimeout(() => document.getElementById('editNama')?.focus(), 50);
}

function ubahKategoriPersonelEdit() {
    const khusus = document.getElementById('editKategoriPersonel')?.value === 'khusus';
    document.getElementById('editPersonelKhususFields')?.classList.toggle('hidden', !khusus);
}


function pilihTipeRelawan(tipe) {
    // Tipe relawan hanya dua: tetap atau temporer.
    const nilai = tipe === 'tetap' ? 'tetap' : 'temporer';
    const statusSelect = document.getElementById('editStatusRelawan');
    if (statusSelect) statusSelect.value = nilai;

    document.querySelectorAll('#relawanTabs [data-tipe-relawan]').forEach(kartu => {
        kartu.setAttribute('aria-pressed', String(kartu.dataset.tipeRelawan === nilai));
    });

    document.getElementById('editRelawanTetapFields')?.classList.toggle('hidden', nilai !== 'tetap');
    ['editTglMulaiTugas', 'editLokasiTugas'].forEach(id => {
        const field = document.getElementById(id);
        if (field) field.required = nilai === 'tetap';
    });
}
function tutupModalEdit() {
    document.getElementById('modalEdit').classList.add('hidden');
}

async function simpanEditMaster() {
    const namaBaru = rapikanNamaMaster(document.getElementById('editNama').value);
    const bidangBaru = normalisasiJabatanMaster(document.getElementById('editBidang').value);
    const orgBaru = rapikanOrganisasiMaster(document.getElementById('editOrg').value);
    const daerahBaru = document.getElementById('editDaerah').value.trim();
    const zonaAsalBaru = document.getElementById('editZonaAsal').value;
    const statusRelawanBaru = document.getElementById('editStatusRelawan').value;
    const tglMulaiTugasBaru = document.getElementById('editTglMulaiTugas').value || null;
    const tglSelesaiTugasBaru = document.getElementById('editTglSelesaiTugas').value || null;
    const lokasiTugasBaru = document.getElementById('editLokasiTugas').value.trim() || null;
    const pjProyekBaru = document.getElementById('editPjProyek').value.trim() || null;
    const kategoriTugasBaru = document.getElementById('editKategoriTugas').value.trim() || null;
    const kategoriWilayahBaru = kategoriWilayahOtomatisMaster(orgBaru, daerahBaru, zonaAsalBaru);
    const ukuranSeragamBaru = document.getElementById('editUkuranSeragam').value;
    const ukuranBawahanBaru = document.getElementById('editUkuranBawahan').value;
    const catatanSeragamBaru = document.getElementById('editCatatanSeragam').value.trim();
    const kategoriPersonelBaru = document.getElementById('editKategoriPersonel').value;
    const jabatanKhususBaru = document.getElementById('editJabatanKhusus').value.trim();
    const alasanKhususBaru = document.getElementById('editAlasanKhusus').value.trim();
    const identitasBaru = bacaFormIdentitasEdit();
    
    if(!namaBaru) {
        namaBaru = `(Tanpa Nama ${Math.floor(1000 + Math.random() * 9000)})`;
    }
    if (statusRelawanBaru === 'tetap' && (!tglMulaiTugasBaru || !lokasiTugasBaru)) {
        showToast('Peringatan: Relawan Tetap sebaiknya memiliki Tanggal Mulai dan Lokasi Tugas. Data tetap akan disimpan, tetapi penugasan belum bisa dibuat.', 'info');
    }
    if (tglMulaiTugasBaru && tglSelesaiTugasBaru && tglSelesaiTugasBaru < tglMulaiTugasBaru) {
        showToast('Tanggal selesai tidak boleh sebelum tanggal mulai.', 'error');
        return;
    }
    const hariIni = new Date().toISOString().slice(0, 10);
    if (identitasBaru.tgl_lahir && identitasBaru.tgl_lahir > hariIni) {
        showToast('Tanggal lahir tidak boleh di masa depan.', 'error');
        return;
    }

    const btn = document.getElementById('btnSimpanEdit');
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
    btn.disabled = true;

    const payloadUpdate = {
        nama: namaBaru,
        jabatan: bidangBaru,
        asal_organisasi: orgBaru,
        asal_daerah: daerahBaru || null,
        kabupaten_normalisasi: normalisasiKunciMaster(daerahBaru) || kabupatenMaster({ asal_organisasi: orgBaru }) || null,
        kategori_wilayah: kategoriWilayahBaru,
        zona_asal: zonaAsalBaru || null,
        status_relawan: statusRelawanBaru || null,
        tgl_mulai_tugas: tglMulaiTugasBaru,
        tgl_selesai_tugas: tglSelesaiTugasBaru,
        lokasi_tugas: lokasiTugasBaru,
        pj_proyek: pjProyekBaru,
        kategori_tugas: kategoriTugasBaru,
        ukuran_seragam: ukuranSeragamBaru || null,
        ukuran_bawahan_seragam: ukuranBawahanBaru || null,
        catatan_seragam: catatanSeragamBaru || null,
        kategori_personel: kategoriPersonelBaru,
        jabatan_khusus: kategoriPersonelBaru === 'khusus' ? (jabatanKhususBaru || bidangBaru || null) : null,
        alasan_khusus: kategoriPersonelBaru === 'khusus' ? (alasanKhususBaru || null) : null
    };

    try {
        const paramsSimpan = {
            p_nip: currentEditMode === 'add' ? (document.getElementById('editNip').value.trim() || null) : currentEditNip,
            p_nama: namaBaru, p_jabatan: bidangBaru, p_asal_organisasi: orgBaru,
            p_asal_daerah: daerahBaru || null, p_kabupaten: payloadUpdate.kabupaten_normalisasi,
            p_kategori_wilayah: kategoriWilayahBaru, p_zona_asal: zonaAsalBaru || null,
            p_ukuran_atasan: ukuranSeragamBaru || null, p_ukuran_bawahan: ukuranBawahanBaru || null,
            p_catatan_seragam: catatanSeragamBaru || null, p_kategori_personel: kategoriPersonelBaru,
            p_jabatan_khusus: payloadUpdate.jabatan_khusus, p_alasan_khusus: payloadUpdate.alasan_khusus,
            p_status_relawan: statusRelawanBaru || null,
            p_tgl_mulai_tugas: tglMulaiTugasBaru,
            p_tgl_selesai_tugas: tglSelesaiTugasBaru,
            p_lokasi_tugas: lokasiTugasBaru,
            p_pj_proyek: pjProyekBaru,
            p_kategori_tugas: kategoriTugasBaru,
            p_buat_baru: currentEditMode === 'add',
            p_nik: identitasBaru.nik || null,
            p_alamat: identitasBaru.alamat || null,
            p_no_hp: identitasBaru.no_hp || null,
            p_tgl_lahir: identitasBaru.tgl_lahir || null,
            p_jenis_kelamin: identitasBaru.jenis_kelamin || null,
            p_pendidikan: identitasBaru.pendidikan || null,
            p_keterampilan: identitasBaru.keterampilan || null,
            p_catatan_identitas: identitasBaru.catatan_identitas || null
        };

        let res = await callSupabaseRpc('simpan_personel_v5', paramsSimpan);
        let identitasTersimpan = true;
        // Database yang belum menjalankan fase26 belum punya v5. Simpan inti
        // profil saja lewat v4 dan beri tahu bahwa identitas belum tersimpan,
        // supaya data lama tidak hilang karena galat fungsi tidak ditemukan.
        if (res.status !== 'success' && rpcFungsiTidakDitemukan(res)) {
            identitasTersimpan = false;
            const paramsLama = { ...paramsSimpan };
            Object.keys(paramsLama).filter(kunci => /^p_(nik|alamat|no_hp|tgl_lahir|jenis_kelamin|pendidikan|keterampilan|catatan_identitas)$/.test(kunci))
                .forEach(kunci => delete paramsLama[kunci]);
            res = await callSupabaseRpc('simpan_personel_v4', paramsLama);
        }

        if (res.status === "success" || res.status === 204 || res.status === 201) {
            showToast(currentEditMode === 'add' ? `Personel berhasil ditambahkan${res.nip ? ` dengan ID ${res.nip}` : ''}.` : "Data profil berhasil diperbarui!", "success");
            const nipKta = res.nip || currentEditNip;
            const noKtaBaru = String(identitasBaru.no_kta || '').trim();
            if (nipKta && noKtaBaru) {
                const hasilKta = await simpanNoKtaManual(nipKta, noKtaBaru);
                if (hasilKta.status === 'column_missing') {
                    showToast('No KTA/KTM belum tersimpan: migrasi fase27 belum diterapkan di database.', 'info');
                } else if (hasilKta.status !== 'success') {
                    showToast('No KTA/KTM gagal disimpan: ' + (hasilKta.message || 'tidak diketahui'), 'error');
                }
            }
            if (!identitasTersimpan) {
                showToast('Identitas (NIK/HP/alamat) belum tersimpan: migrasi fase26 belum diterapkan di database.', 'info');
            }
            tutupModalEdit();
            loadMasterData();
        } else {
            throw new Error(res.message || "Gagal mengupdate ke database.");
        }
    } catch (err) {
        showToast(err.message || "Terjadi kesalahan saat mengupdate data.", "error");
    } finally {
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Perubahan';
        btn.disabled = false;
    }
}

// ------------------------------------------
// ZONA MERGE ENGINE (PENGGABUNGAN DATA)
// ------------------------------------------

function masterTerpilih() {
    const nips = [...document.querySelectorAll('.master-checkbox:checked')].map(checkbox => checkbox.value);
    return nips.map(nip => masterData.find(row => row.nip === nip)).filter(Boolean);
}

function bukaModalMergeTerpilih() {
    const rows = masterTerpilih();
    if (rows.length < 2) {
        showToast('Pilih sedikitnya 2 profil untuk digabung.', 'error');
        return;
    }

    manualMergeSelectedNips = new Set(rows.map(row => row.nip));
    const target = [...rows].sort(bandingkanProfilMaster)[0];
    manualMergeTargetNip = target.nip;
    renderPengaturanMergeManual();
    isiFormMergeManual(target);
    document.getElementById('modalMergeManual')?.classList.remove('hidden');
}

function tutupModalMergeManual() {
    document.getElementById('modalMergeManual')?.classList.add('hidden');
    manualMergeSelectedNips = new Set();
    manualMergeTargetNip = '';
}

function renderPengaturanMergeManual() {
    const rows = masterData
        .filter(row => manualMergeSelectedNips.has(row.nip))
        .sort(bandingkanProfilMaster);
    const select = document.getElementById('targetMergeManual');
    const list = document.getElementById('manualMergeSelectedList');
    const count = document.getElementById('manualMergeSelectedCount');
    if (!select || !list || !count) return;

    count.textContent = `${rows.length} profil akan menjadi 1`;
    select.innerHTML = rows.map(row => `<option value="${escapeAttribute(row.nip)}" ${row.nip === manualMergeTargetNip ? 'selected' : ''}>${escapeHTML(row.nama)} — ${escapeHTML(row.nip)} (${Number(row.persentase_hari || 0).toFixed(1)}% • ${Number(row.total_hari || 0)} hari)</option>`).join('');
    list.innerHTML = rows.map(row => `<div class="rounded-xl border ${row.nip === manualMergeTargetNip ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800'} p-3">
        <div class="flex items-start justify-between gap-3"><div><p class="font-black text-sm text-slate-800 dark:text-slate-100">${escapeHTML(row.nama)}</p><p class="text-[10px] text-slate-500 dark:text-slate-400 mt-1">${escapeHTML(row.nip)} • ${escapeHTML(row.asal_organisasi || 'Asal belum diisi')}</p></div><span class="text-[10px] font-black ${row.nip === manualMergeTargetNip ? 'text-emerald-600' : 'text-amber-600'}">${row.nip === manualMergeTargetNip ? 'ID UTAMA' : 'AKAN DIGABUNG'}</span></div>
        <p class="text-[10px] text-slate-500 dark:text-slate-400 mt-2"><strong>${Number(row.persentase_hari || 0).toFixed(1)}%</strong> • ${Number(row.total_hari || 0)} hari • ${Number(row.total_sesi || 0)} sesi • ${escapeHTML(normalisasiJabatanMaster(row.jabatan) || 'Jabatan belum diisi')}</p>
    </div>`).join('');
}

function isiFormMergeManual(row) {
    if (!row) return;
    document.getElementById('mergeNama').value = row.nama || '';
    document.getElementById('mergeOrg').value = row.asal_organisasi || '';
    document.getElementById('mergeBidang').value = normalisasiJabatanMaster(row.jabatan);
    document.getElementById('mergeDaerah').value = row.kabupaten_normalisasi || row.asal_daerah || '';
    document.getElementById('mergeZonaAsal').value = zonaAsalEfektif(row);
    isiOpsiUkuranMaster('mergeUkuranSeragam', 'atasan', row.ukuran_atasan_efektif || row.ukuran_seragam || '');
    isiOpsiUkuranMaster('mergeUkuranBawahan', 'bawahan', row.ukuran_bawahan_efektif || row.ukuran_bawahan_seragam || '');
    document.getElementById('mergeCatatanSeragam').value = row.catatan_seragam || '';
}

function pilihTargetMergeManual() {
    manualMergeTargetNip = document.getElementById('targetMergeManual')?.value || '';
    const target = masterData.find(row => row.nip === manualMergeTargetNip);
    renderPengaturanMergeManual();
    isiFormMergeManual(target);
}

async function eksekusiMergeManual() {
    const rows = masterData.filter(row => manualMergeSelectedNips.has(row.nip));
    const target = rows.find(row => row.nip === manualMergeTargetNip);
    if (!target || rows.length < 2) {
        showToast('Pilihan merge tidak lengkap. Pilih ulang dari tabel.', 'error');
        return;
    }

    const nama = rapikanNamaMaster(document.getElementById('mergeNama').value);
    const asalOrganisasi = rapikanOrganisasiMaster(document.getElementById('mergeOrg').value);
    const jabatan = normalisasiJabatanMaster(document.getElementById('mergeBidang').value);
    const asalDaerah = document.getElementById('mergeDaerah').value.trim();
    const zonaAsal = document.getElementById('mergeZonaAsal').value;
    const kategoriWilayah = kategoriWilayahOtomatisMaster(asalOrganisasi, asalDaerah, zonaAsal);
    const ukuranSeragam = document.getElementById('mergeUkuranSeragam').value;
    const ukuranBawahan = document.getElementById('mergeUkuranBawahan').value;
    const catatanSeragam = document.getElementById('mergeCatatanSeragam').value.trim();

    if (!nama || !asalOrganisasi) {
        showToast('Nama akhir dan asal organisasi wajib diisi.', 'error');
        return;
    }

    const sumber = rows.filter(row => row.nip !== target.nip);
    const daftar = rows.map(row => `• ${row.nama} — ${row.asal_organisasi || 'asal belum diisi'}`).join('\n');
    if (!confirm(`MERGE MANUAL ${rows.length} PROFIL\n\n${daftar}\n\nHasil akhir:\n${nama} — ${asalOrganisasi}\nID utama: ${target.nip}\n\nRiwayat duplikat pada tanggal, sesi, dan proyek yang sama akan dihitung satu kali. ${sumber.length} profil sumber dinonaktifkan dari Master dan dapat dipulihkan lewat Riwayat Merge.`)) return;

    const button = document.getElementById('btnEksekusiMergeManual');
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menggabungkan...';

    try {
        const res = await callSupabaseRpc('merge_relawan_terpadu_v3', {
            p_nips: rows.map(row => row.nip),
            p_target_nip: target.nip,
            p_profile: {
                nama,
                asal_organisasi: asalOrganisasi,
                jabatan,
                asal_daerah: asalDaerah || null,
                kabupaten_normalisasi: normalisasiKunciMaster(asalDaerah) || kabupatenMaster({ asal_organisasi: asalOrganisasi }) || null,
                kategori_wilayah: kategoriWilayah,
                zona_asal: zonaAsal || null,
                ukuran_seragam: ukuranSeragam || null,
                ukuran_bawahan_seragam: ukuranBawahan || null,
                catatan_seragam: catatanSeragam || null
            },
            p_alasan: 'Merge manual dari pilihan Master Data'
        });
        if (res.status !== 'success') {
            const pesanServer = (res.result && res.result.message) || res.message || 'Merge ditolak server.';
            throw new Error(pesanServer);
        }

        showToast(`${rows.length} profil berhasil digabung menjadi ${nama}.`, 'success');
        tutupModalMergeManual();
        document.querySelectorAll('.master-checkbox').forEach(checkbox => { checkbox.checked = false; });
        document.getElementById('checkAllMaster').checked = false;
        toggleMasterBulkAction();
        await loadMasterData();
    } catch (error) {
        showToast(error.message || 'Gagal menggabungkan profil.', 'error');
        console.error('Merge manual gagal:', error);
    } finally {
        button.disabled = false;
        button.innerHTML = '<i class="fa-solid fa-code-merge"></i> Gabungkan & Simpan';
    }
}

// ==========================================
// ORGANISASI, ZONA, DAN RIWAYAT MERGE
// ==========================================

async function bukaModalOrganisasi() {
    document.getElementById('modalOrganisasi')?.classList.remove('hidden');
    resetFormOrganisasi();
    await muatOrganisasi();
}

function tutupModalOrganisasi() {
    document.getElementById('modalOrganisasi')?.classList.add('hidden');
    organisasiTerpilih.clear();
}

async function muatOrganisasi() {
    const list = document.getElementById('organisasiList');
    if (list) list.innerHTML = '<div class="p-6 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Memuat...</div>';
    const res = await supabaseFetchAll('v_organisasi_admin?select=*&order=organisasi_asli.asc');
    if (res.status !== 'success') {
        if (list) list.innerHTML = `<div class="p-6 text-center text-rose-500">${escapeHTML(res.message || 'Gagal memuat organisasi')}</div>`;
        return;
    }
    organisasiData = res.data || [];
    organisasiTerpilih.clear();
    renderOrganisasi();
}

async function sinkronkanZonaOtomatis() {
    const button = document.getElementById('btnSinkronZona');
    if (!button) return;
    const labelAwal = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menyinkronkan...';
    try {
        const res = await callSupabaseRpc('sinkronkan_zona_otomatis', {});
        if (res.status !== 'success' || res.ok === false) {
            throw new Error(res.message || 'Sinkronisasi zona ditolak database.');
        }
        showToast(
            `${Number(res.personel_diperbarui || 0).toLocaleString('id-ID')} personel dipetakan; ${Number(res.personel_belum_dipetakan || 0).toLocaleString('id-ID')} masih perlu diisi manual.`,
            'success'
        );
        await Promise.all([muatOrganisasi(), loadMasterData()]);
    } catch (error) {
        showToast(error.message || 'Zona otomatis gagal diterapkan.', 'error');
    } finally {
        button.disabled = false;
        button.innerHTML = labelAwal;
    }
}

function renderOrganisasi() {
    const list = document.getElementById('organisasiList');
    if (!list) return;
    const keyword = String(document.getElementById('cariOrganisasi')?.value || '').trim().toLowerCase();
    const rows = organisasiData.filter(row => [row.organisasi_asli, row.kabupaten, row.provinsi, row.zona_asal]
        .some(value => String(value || '').toLowerCase().includes(keyword)));
    list.innerHTML = rows.length ? rows.map(row => {
        const key = escapeAttribute(row.organisasi_key);
        const selected = organisasiTerpilih.has(row.organisasi_key) ? 'checked' : '';
        const zona = LABEL_ZONA_MASTER[row.zona_asal] || 'Zona belum diisi';
        return `<div class="grid grid-cols-[36px_minmax(180px,1.4fr)_minmax(120px,1fr)_100px_90px] gap-2 items-center px-3 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-700/40">
            <input type="checkbox" class="w-4 h-4 accent-cyan-600" value="${key}" ${selected} onchange="toggleOrganisasiTerpilih(this)">
            <div><p class="font-black text-slate-800 dark:text-slate-100">${escapeHTML(row.organisasi_asli)}</p><p class="text-[10px] text-slate-400 mt-1">${escapeHTML(zona)}${row.provinsi ? ` • ${escapeHTML(row.provinsi)}` : ''}</p></div>
            <div><p class="font-bold">${escapeHTML(row.kabupaten || 'Belum diisi')}</p><p class="text-[10px] text-slate-400">${escapeHTML(row.catatan || '')}</p></div>
            <span class="font-black text-center">${Number(row.jumlah_personel || 0).toLocaleString('id-ID')}</span>
            <div class="flex justify-end gap-1"><button data-key="${key}" onclick="editOrganisasi(this.dataset.key)" class="w-8 h-8 rounded-lg bg-blue-100 text-blue-700" title="Edit"><i class="fa-solid fa-pen"></i></button><button data-key="${key}" onclick="hapusOrganisasi(this.dataset.key)" class="w-8 h-8 rounded-lg bg-rose-100 text-rose-700" title="Hapus"><i class="fa-solid fa-trash"></i></button></div>
        </div>`;
    }).join('') : '<div class="p-6 text-center text-slate-400">Organisasi tidak ditemukan.</div>';
    perbaruiTargetMergeOrganisasi();
}

function toggleOrganisasiTerpilih(checkbox) {
    if (checkbox.checked) organisasiTerpilih.add(checkbox.value);
    else organisasiTerpilih.delete(checkbox.value);
    perbaruiTargetMergeOrganisasi();
}

function perbaruiTargetMergeOrganisasi() {
    const select = document.getElementById('targetMergeOrganisasi');
    const button = document.getElementById('btnMergeOrganisasi');
    if (!select || !button) return;
    const previous = select.value;
    const selectedRows = organisasiData.filter(row => organisasiTerpilih.has(row.organisasi_key));
    select.innerHTML = '<option value="">Pilih organisasi utama</option>' + selectedRows.map(row => `<option value="${escapeAttribute(row.organisasi_key)}">${escapeHTML(row.organisasi_asli)} (${Number(row.jumlah_personel || 0)})</option>`).join('');
    if (selectedRows.some(row => row.organisasi_key === previous)) select.value = previous;
    button.disabled = selectedRows.length < 2;
}

function resetFormOrganisasi() {
    ['organisasiKeyLama', 'organisasiNama', 'organisasiKabupaten', 'organisasiProvinsi', 'organisasiCatatan'].forEach(id => {
        const input = document.getElementById(id); if (input) input.value = '';
    });
    const zona = document.getElementById('organisasiZona'); if (zona) zona.value = '';
    const title = document.getElementById('judulFormOrganisasi'); if (title) title.textContent = 'Tambah Organisasi';
}

function editOrganisasi(key) {
    const row = organisasiData.find(item => item.organisasi_key === key);
    if (!row) return;
    document.getElementById('organisasiKeyLama').value = row.organisasi_key;
    document.getElementById('organisasiNama').value = row.organisasi_asli || '';
    document.getElementById('organisasiKabupaten').value = row.kabupaten || '';
    document.getElementById('organisasiProvinsi').value = row.provinsi || '';
    document.getElementById('organisasiZona').value = row.zona_asal || '';
    document.getElementById('organisasiCatatan').value = row.catatan || '';
    document.getElementById('judulFormOrganisasi').textContent = `Edit ${row.organisasi_asli}`;
}

function sarankanZonaOrganisasi() {
    const zona = zonaDariProvinsiMaster(document.getElementById('organisasiProvinsi')?.value);
    if (zona) document.getElementById('organisasiZona').value = zona;
}

async function simpanOrganisasi() {
    const nama = normalisasiKunciMaster(document.getElementById('organisasiNama')?.value);
    const kabupaten = normalisasiKunciMaster(document.getElementById('organisasiKabupaten')?.value);
    if (!nama || !kabupaten) {
        showToast('Nama organisasi dan kabupaten/kota wajib diisi.', 'error');
        return;
    }
    const button = document.getElementById('btnSimpanOrganisasi');
    button.disabled = true;
    try {
        const res = await callSupabaseRpc('simpan_organisasi', {
            p_key_lama: document.getElementById('organisasiKeyLama').value || null,
            p_nama: nama,
            p_kabupaten: kabupaten,
            p_provinsi: normalisasiKunciMaster(document.getElementById('organisasiProvinsi').value) || null,
            p_zona_asal: document.getElementById('organisasiZona').value || null,
            p_catatan: document.getElementById('organisasiCatatan').value.trim() || null
        });
        if (res.status !== 'success') throw new Error(res.message || 'Organisasi gagal disimpan');
        showToast('Organisasi dan zona berhasil disimpan.', 'success');
        resetFormOrganisasi();
        await Promise.all([muatOrganisasi(), loadMasterData()]);
    } catch (error) {
        showToast(error.message || 'Gagal menyimpan organisasi.', 'error');
    } finally {
        button.disabled = false;
    }
}

async function hapusOrganisasi(key) {
    const row = organisasiData.find(item => item.organisasi_key === key);
    if (!row || !confirm(`Hapus organisasi ${row.organisasi_asli}?\n\nPenghapusan hanya diizinkan jika tidak ada personel yang masih memakai organisasi ini.`)) return;
    const res = await callSupabaseRpc('hapus_organisasi', { p_organisasi_key: key });
    if (res.status !== 'success') {
        showToast(res.message || 'Organisasi tidak dapat dihapus.', 'error');
        return;
    }
    showToast('Organisasi berhasil dihapus.', 'success');
    await muatOrganisasi();
}

async function mergeOrganisasiTerpilih() {
    const target = document.getElementById('targetMergeOrganisasi')?.value;
    const keys = [...organisasiTerpilih];
    const targetRow = organisasiData.find(row => row.organisasi_key === target);
    if (!target || keys.length < 2 || !targetRow) {
        showToast('Pilih minimal dua organisasi dan organisasi utama.', 'error');
        return;
    }
    if (!confirm(`Gabungkan ${keys.length} organisasi menjadi ${targetRow.organisasi_asli}?\n\nSeluruh personel dan riwayat absensi akan memakai nama organisasi utama.`)) return;
    const res = await callSupabaseRpc('merge_organisasi', { p_source_keys: keys, p_target_key: target });
    if (res.status !== 'success') {
        showToast(res.message || 'Merge organisasi gagal.', 'error');
        return;
    }
    showToast(`${Number(res.personel_diperbarui || 0)} personel diperbarui ke ${targetRow.organisasi_asli}.`, 'success');
    organisasiTerpilih.clear();
    await Promise.all([muatOrganisasi(), loadMasterData()]);
}

async function bukaRiwayatMerge() {
    document.getElementById('modalRiwayatMerge')?.classList.remove('hidden');
    const list = document.getElementById('riwayatMergeList');
    list.innerHTML = '<div class="p-8 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Memuat...</div>';
    const res = await supabaseFetchAll('v_riwayat_merge_personel?select=*&order=id.desc');
    if (res.status !== 'success') {
        list.innerHTML = `<div class="p-8 text-center text-rose-500">${escapeHTML(res.message || 'Gagal memuat riwayat merge')}</div>`;
        return;
    }
    riwayatMergeData = res.data || [];
    renderRiwayatMerge();
}

function tutupRiwayatMerge() {
    document.getElementById('modalRiwayatMerge')?.classList.add('hidden');
}

function renderRiwayatMerge() {
    const list = document.getElementById('riwayatMergeList');
    if (!list) return;
    list.innerHTML = riwayatMergeData.length ? riwayatMergeData.map(row => {
        const aktif = row.status === 'aktif';
        const bisa = aktif && row.dapat_dipisahkan;
        return `<article class="rounded-xl border ${aktif ? 'border-violet-200 dark:border-violet-500/30' : 'border-slate-200 dark:border-slate-700'} p-4 bg-white dark:bg-slate-800">
            <div class="flex flex-wrap items-start justify-between gap-3"><div><div class="flex flex-wrap items-center gap-2"><p class="font-black text-slate-800 dark:text-slate-100">#${Number(row.id)} · ${escapeHTML(row.target_nama)}</p><span class="text-[10px] font-black px-2 py-1 rounded-full ${aktif ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-700'}">${aktif ? 'TERGABUNG' : 'SUDAH DIPISAHKAN'}</span></div><p class="text-xs text-slate-500 mt-1">${Number(row.jumlah_profil)} profil · ${escapeHTML(row.profil_digabung || '-')} → ${escapeHTML(row.target_nip)}</p><p class="text-[10px] text-slate-400 mt-1">${escapeHTML(row.alasan || 'Merge Master Data')} · ${new Date(row.dibuat_pada).toLocaleString('id-ID')}</p></div>${aktif ? `<button onclick="pisahkanMerge(${Number(row.id)})" ${bisa ? '' : 'disabled'} class="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-black disabled:opacity-40" title="${bisa ? 'Pulihkan data sebelum merge' : 'Pisahkan merge yang lebih baru terlebih dahulu'}"><i class="fa-solid fa-object-ungroup mr-1"></i>Pisahkan</button>` : ''}</div>
        </article>`;
    }).join('') : '<div class="p-8 text-center text-slate-400">Belum ada merge tercatat setelah Fase 13.</div>';
}

async function pisahkanMerge(batchId) {
    const row = riwayatMergeData.find(item => Number(item.id) === Number(batchId));
    if (!row || !confirm(`Pisahkan batch #${batchId}?\n\n${row.profil_digabung || 'Profil sumber'} akan dipulihkan bersama data sebelum merge. Kehadiran baru setelah merge tetap berada pada profil utama.`)) return;
    const res = await callSupabaseRpc('pisahkan_merge_personel', { p_batch_id: Number(batchId) });
    if (res.status !== 'success') {
        showToast(res.message || 'Hasil merge tidak dapat dipisahkan.', 'error');
        return;
    }
    showToast(`${Number(res.profil_dipulihkan || 0)} profil berhasil dipulihkan.`, 'success');
    await Promise.all([bukaRiwayatMerge(), loadMasterData()]);
}

// ==========================================
// ZONA IMPORT CSV
// ==========================================
let importCSVData = [];
let editingImportIndex = null;

function bukaModalImportCSV() {
    importCSVData = [];
    editingImportIndex = null;
    document.getElementById('importStepUpload').classList.remove('hidden');
    document.getElementById('importStepPreview').classList.add('hidden');
    document.getElementById('fileCSV').value = '';
    document.getElementById('importTotalInfo').textContent = 'Belum ada data';
    document.getElementById('btnSubmitImport').disabled = true;
    document.getElementById('modalImportCSV').classList.remove('hidden');
}

function tutupModalImportCSV() {
    document.getElementById('modalImportCSV').classList.add('hidden');
    importCSVData = [];
    editingImportIndex = null;
}

function resetImportCSV() {
    importCSVData = [];
    editingImportIndex = null;
    document.getElementById('importStepUpload').classList.remove('hidden');
    document.getElementById('importStepPreview').classList.add('hidden');
    document.getElementById('fileCSV').value = '';
    document.getElementById('importTotalInfo').textContent = 'Belum ada data';
    document.getElementById('btnSubmitImport').disabled = true;
}

function handleFileCSV(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (!file.name.endsWith('.csv')) {
        showToast("File harus berformat .csv!", "error");
        return;
    }
    
    const reader = new FileReader();
    reader.onload = function(e) {
        const content = e.target.result;
        parseCSV(content);
    };
    reader.readAsText(file);
}

function parseCSVRows(content) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const text = String(content || '').replace(/^\uFEFF/, '');

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '"') {
            if (quoted && text[i + 1] === '"') {
                cell += '"';
                i++;
            } else {
                quoted = !quoted;
            }
        } else if (ch === ',' && !quoted) {
            row.push(cell.trim());
            cell = '';
        } else if ((ch === '\n' || ch === '\r') && !quoted) {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cell.trim());
            if (row.some(value => value !== '')) rows.push(row);
            row = [];
            cell = '';
        } else {
            cell += ch;
        }
    }

    row.push(cell.trim());
    if (row.some(value => value !== '')) rows.push(row);
    return rows;
}

function parseCSV(content) {
    const rows = parseCSVRows(content);
    if (rows.length === 0) {
        showToast("File CSV kosong!", "error");
        return;
    }

    importCSVData = [];
    let startIndex = 0;
    
    const firstLine = rows[0].join(',').toLowerCase();
    if (firstLine.includes('nama') || firstLine.includes('name') || firstLine.includes('nip') || firstLine.includes('jabatan') || firstLine.includes('organisasi')) {
        startIndex = 1;
    }
    
    for (let i = startIndex; i < rows.length; i++) {
        const cols = rows[i].map(c => c.trim());
        
        if (cols.length < 2) continue;
        
        let nip, nama, jabatan, organisasi;
        
        if (cols.length >= 4) {
            nip = cols[0] || '';
            nama = cols[1] || '';
            jabatan = cols[2] || '';
            organisasi = cols[3] || '';
        } else if (cols.length === 3) {
            nip = '';
            nama = cols[0] || '';
            jabatan = cols[1] || '';
            organisasi = cols[2] || '';
        } else {
            nip = '';
            nama = cols[0] || '';
            jabatan = '';
            organisasi = '';
        }
        
        if (!nama || nama === '') {
            nama = `(Tanpa Nama ${Math.floor(1000 + Math.random() * 9000)})`;
        }
        
        nama = rapikanNamaMaster(nama);
        organisasi = rapikanOrganisasiMaster(organisasi);
        
        const existing = masterData.find(r => r.nama === nama);
        const nipFinal = nip || (existing ? existing.nip : `REL-${nama.replace(/\s+/g, '').substring(0,10)}${Math.floor(1000 + Math.random() * 9000)}`);
        
        importCSVData.push({
            nip: nipFinal,
            nama: nama,
            jabatan: normalisasiJabatanMaster(jabatan || (existing ? existing.jabatan : 'Helper')),
            asal_organisasi: organisasi || (existing ? existing.asal_organisasi : 'Umum'),
            isDuplicate: !!existing
        });
    }
    
    if (importCSVData.length === 0) {
        showToast("Tidak ada data valid ditemukan di CSV!", "error");
        return;
    }
    
    renderImportPreview();
}

function renderImportPreview() {
    document.getElementById('importStepUpload').classList.add('hidden');
    document.getElementById('importStepPreview').classList.remove('hidden');
    
    const tbody = document.getElementById('importPreviewBody');
    const newCount = importCSVData.filter(d => !d.isDuplicate).length;
    const dupeCount = importCSVData.filter(d => d.isDuplicate).length;
    
    document.getElementById('importInfo').textContent = `${importCSVData.length} data ditemukan (${newCount} baru, ${dupeCount} sudah ada)`;
    document.getElementById('importTotalInfo').textContent = `${importCSVData.length} data siap diimport`;
    document.getElementById('btnSubmitImport').disabled = false;
    
    let html = '';
    importCSVData.forEach((row, idx) => {
        const statusBadge = row.isDuplicate 
            ? '<span class="bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[10px] px-2 py-0.5 rounded font-bold">Sudah Ada</span>'
            : '<span class="bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] px-2 py-0.5 rounded font-bold">Baru</span>';
        
        const isEditing = editingImportIndex === idx;
        
        if (isEditing) {
            html += `
                <tr class="bg-blue-50 dark:bg-blue-500/5 border border-blue-200 dark:border-blue-500/20">
                    <td class="px-4 py-2 text-center text-slate-400 font-bold">${idx + 1}</td>
                    <td class="px-4 py-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                        <input type="text" value="${escapeHTML(row.nip || '')}" class="edit-import-input w-full bg-transparent border-none text-xs font-mono text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="nip" data-idx="${idx}">
                    </td>
                    <td class="px-4 py-2 font-bold text-slate-800 dark:text-slate-100">
                        <input type="text" value="${escapeHTML(row.nama || '')}" class="edit-import-input w-full bg-transparent border-none text-sm font-bold text-slate-800 dark:text-slate-100 focus:ring-0 outline-none" data-field="nama" data-idx="${idx}">
                    </td>
                    <td class="px-4 py-2 text-slate-600 dark:text-slate-300">
                        <input type="text" value="${escapeHTML(row.jabatan || '')}" class="edit-import-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="jabatan" data-idx="${idx}">
                    </td>
                    <td class="px-4 py-2 text-slate-600 dark:text-slate-300">
                        <input type="text" value="${escapeHTML(row.asal_organisasi || '')}" class="edit-import-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="asal_organisasi" data-idx="${idx}">
                    </td>
                    <td class="px-4 py-2 text-center">${statusBadge}</td>
                    <td class="px-4 py-2 text-center">
                        <button onclick="simpanEditBarisImport(${idx})" class="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded font-bold">Simpan</button>
                        <button onclick="batalEditBarisImport(${idx})" class="text-xs bg-slate-400 hover:bg-slate-500 text-white px-2 py-1 rounded font-bold ml-1">Batal</button>
                    </td>
                </tr>
            `;
        } else {
            html += `
                <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                    <td class="px-4 py-2 text-center text-slate-400 font-bold">${idx + 1}</td>
                    <td class="px-4 py-2 font-mono text-xs text-slate-500 dark:text-slate-400">${escapeHTML(row.nip)}</td>
                    <td class="px-4 py-2 font-bold text-slate-800 dark:text-slate-100">${escapeHTML(row.nama)}</td>
                    <td class="px-4 py-2 text-slate-600 dark:text-slate-300">${escapeHTML(row.jabatan)}</td>
                    <td class="px-4 py-2 text-slate-600 dark:text-slate-300">${escapeHTML(row.asal_organisasi)}</td>
                    <td class="px-4 py-2 text-center">${statusBadge}</td>
                    <td class="px-4 py-2 text-center">
                        <button onclick="editBarisImport(${idx})" class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded font-bold">Edit</button>
                        <button onclick="hapusBarisImport(${idx})" class="text-xs bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded font-bold ml-1">Hapus</button>
                    </td>
                </tr>
            `;
        }
    });
    
    tbody.innerHTML = html;
}

function hapusBarisImport(idx) {
    importCSVData.splice(idx, 1);
    if (editingImportIndex !== null && editingImportIndex > idx) editingImportIndex--;
    if (editingImportIndex === idx) editingImportIndex = null;
    renderImportPreview();
}

function editBarisImport(idx) {
    editingImportIndex = idx;
    renderImportPreview();
}

function batalEditBarisImport(idx) {
    editingImportIndex = null;
    renderImportPreview();
}

function simpanEditBarisImport(idx) {
    const row = importCSVData[idx];
    if (!row) return;
    const inputs = document.querySelectorAll(`[data-idx="${idx}"].edit-import-input`);
    inputs.forEach(input => {
        const field = input.getAttribute('data-field');
        row[field] = input.value.trim();
    });
    editingImportIndex = null;
    renderImportPreview();
}

async function submitImportCSV() {
    if (importCSVData.length === 0) return;
    
    const btn = document.getElementById('btnSubmitImport');
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengimport...';
    btn.disabled = true;
    
    const newData = importCSVData.filter(d => !d.isDuplicate);
    
    try {
        if (newData.length > 0) {
            const rows = newData.map(d => ({
                    nip: d.nip,
                    nama: d.nama,
                    jabatan: d.jabatan,
                    asal_organisasi: d.asal_organisasi
                }));
            let inserted = 0;
            let skipped = 0;

            if (FASE5_ENABLED) {
                const res = await callSupabaseRpc('import_master_batch', { p_rows: rows });
                if (res.status !== 'success') {
                    throw new Error(res.message || 'Database menolak import Master Data');
                }
                inserted = res.inserted != null ? res.inserted : 0;
                skipped = res.skipped != null ? res.skipped : 0;
            } else {
                // Kompatibel dengan database lama. Setiap batch diverifikasi,
                // tetapi keseluruhan import belum menjadi satu transaksi.
                const batchSize = 50;
                for (let i = 0; i < rows.length; i += batchSize) {
                    const batch = rows.slice(i, i + batchSize);
                    const res = await supabaseFetch('master_relawan', 'POST', batch);
                    if (res.status !== 'success') {
                        throw new Error(`Import berhenti setelah ${inserted} data tersimpan. ${res.message || 'Database menolak batch berikutnya.'}`);
                    }
                    inserted += batch.length;
                }
            }
            showToast(`${inserted} data baru berhasil diimport${skipped ? `, ${skipped} dilewati` : ''}.`, "success");
        } else {
            showToast("Tidak ada data baru untuk diimport.", "info");
        }
        tutupModalImportCSV();
        loadMasterData();
        
    } catch (err) {
        showToast(err.message || "Gagal mengimport data. Silakan coba lagi.", "error");
        console.error("Import Error:", err);
    } finally {
        btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Import ke Database';
        btn.disabled = false;
    }
}

// ------------------------------------------
// DETAIL PERSONEL & EKSPOR
// ------------------------------------------

async function bukaDetailPersonel(nip) {
    if (!nip) return;
    const modal = document.getElementById('modalDetailPersonel');
    const content = document.getElementById('detailPersonelIsi');
    currentDetailPersonel = null;
    document.getElementById('detailPersonelJudul').textContent = nip;
    content.innerHTML = '<div class="p-10 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Memuat detail...</div>';
    modal.classList.remove('hidden');
    try {
        const res = await callSupabaseRpc('detail_personel_v3', { p_nip: nip });
        if (res.status !== 'success' || !res.profile) throw new Error(res.message || 'Detail personel tidak tersedia');
        currentDetailPersonel = res;
        renderDetailPersonel();
    } catch (error) {
        content.innerHTML = `<div class="p-8 text-center text-red-600 font-bold">${escapeHTML(error.message || 'Gagal memuat detail personel.')}</div>`;
    }
}

function tutupDetailPersonel() {
    document.getElementById('modalDetailPersonel')?.classList.add('hidden');
    currentDetailPersonel = null;
}

function renderDetailPersonel() {
    const data = currentDetailPersonel || {};
    const p = data.profile || {};
    // RPC detail memakai view v3 yang belum memuat kolom identitas; ambil dari
    // baris master yang sedang dimuat supaya detail tidak menampilkan "-" palsu.
    const identitas = masterData.find(row => row.nip === p.nip) || {};
    const projects = Array.isArray(data.projects) ? data.projects : [];
    const attendance = Array.isArray(data.attendance) ? data.attendance : [];
    const uniform = Array.isArray(data.uniform_history) ? data.uniform_history : [];
    document.getElementById('detailPersonelJudul').textContent = `${p.nama || '-'} • ${p.nip || '-'}`;
    const projectRows = RelawanTable.renderRows(projects, {
        colspan: 6,
        rowClass: '',
        emptyMessage: 'Belum ada kehadiran proyek.',
        columns: [
            { className: 'px-3 py-2 font-bold', render: row => escapeHTML(row.nama_proyek || '-') },
            { className: 'px-3 py-2', render: row => escapeHTML(row.kategori === 'khususul_khusus' ? '5 Proyek Khususul Khusus' : 'Proyek Lainnya') },
            { className: 'px-3 py-2 text-center font-black', render: row => Number(row.total_hari_proyek || 0) },
            { className: 'px-3 py-2 text-center', render: row => Number(row.total_sesi_proyek || 0) },
            { className: 'px-3 py-2', render: row => formatTanggalMaster(row.hadir_pertama_proyek) },
            { className: 'px-3 py-2', render: row => formatTanggalMaster(row.hadir_terakhir_proyek) }
        ]
    });
    const attendanceRows = RelawanTable.renderRows(attendance, {
        colspan: 3,
        rowClass: '',
        emptyMessage: 'Belum ada riwayat absensi.',
        columns: [
            { className: 'px-3 py-2', render: row => formatTanggalMaster(row.tanggal) },
            { className: 'px-3 py-2 font-bold', render: row => escapeHTML(row.sesi || '-') },
            { className: 'px-3 py-2', render: row => escapeHTML(row.lokasi || '-') }
        ]
    });
    const uniformRows = RelawanTable.renderRows(uniform.slice(0, 20), {
        colspan: 5,
        rowClass: '',
        emptyMessage: 'Belum ada riwayat seragam.',
        columns: [
            { className: 'px-3 py-2', render: row => formatTanggalWaktuMaster(row.dibuat_pada) },
            { className: 'px-3 py-2', render: row => escapeHTML(row.status_proses || '-') },
            { className: 'px-3 py-2', render: row => escapeHTML(row.status_penguasaan || '-') },
            { className: 'px-3 py-2', render: row => escapeHTML(`${row.ukuran_atasan || row.ukuran || '-'} / ${row.ukuran_bawahan || '-'}`) },
            { className: 'px-3 py-2', render: row => escapeHTML(row.catatan || '-') }
        ]
    });
    document.getElementById('detailPersonelIsi').innerHTML = `
        <section class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <div class="rounded-xl bg-slate-50 dark:bg-slate-700/50 p-3"><p class="text-[10px] uppercase font-black text-slate-400">Jenis</p><p class="font-black mt-1">${p.kategori_personel === 'khusus' ? 'Personel Khusus' : 'Reguler'}</p></div>
            <div class="rounded-xl bg-slate-50 dark:bg-slate-700/50 p-3"><p class="text-[10px] uppercase font-black text-slate-400">Kehadiran</p><p class="font-black mt-1">${Number(p.total_hari || 0)} hari / ${Number(p.total_sesi || 0)} sesi</p></div>
            <div class="rounded-xl bg-slate-50 dark:bg-slate-700/50 p-3"><p class="text-[10px] uppercase font-black text-slate-400">Pertama Hadir</p><p class="font-black mt-1">${formatTanggalMaster(p.hadir_pertama)}</p></div>
            <div class="rounded-xl bg-slate-50 dark:bg-slate-700/50 p-3"><p class="text-[10px] uppercase font-black text-slate-400">Terakhir Hadir</p><p class="font-black mt-1">${formatTanggalMaster(p.hadir_terakhir)}</p></div>
        </section>
        <section class="rounded-xl border border-slate-200 dark:border-slate-700 p-4 mb-5"><h4 class="font-black mb-2">Profil Terpadu</h4><div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm"><p><span class="text-slate-400">ID:</span> <b>${escapeHTML(p.nip || '-')}</b></p><p><span class="text-slate-400">Jenis:</span> <b>${escapeHTML(p.jenis_personel_label || 'Reguler')}</b></p><p><span class="text-slate-400">Jabatan:</span> <b>${escapeHTML(p.jabatan_khusus || p.jabatan || '-')}</b></p><p><span class="text-slate-400">Organisasi:</span> <b>${escapeHTML(p.asal_organisasi || '-')}</b></p><p><span class="text-slate-400">Kabupaten/Kota:</span> <b>${escapeHTML(p.kabupaten_normalisasi || p.asal_daerah || '-')}</b></p><p><span class="text-slate-400">Zona:</span> <b>${escapeHTML(p.zona_label || LABEL_ZONA_MASTER[p.zona_asal] || 'Belum diisi')}</b></p><p><span class="text-slate-400">Ukuran atasan/bawahan:</span> <b>${escapeHTML(`${p.ukuran_atasan_efektif || '-'} / ${p.ukuran_bawahan_efektif || '-'}`)}</b></p><p><span class="text-slate-400">Status seragam:</span> <b>${escapeHTML(p.status_seragam || 'Belum tercatat')}</b></p><p><span class="text-slate-400">Persentase:</span> <b>${Number(p.persentase_hari || 0).toFixed(1)}%</b></p><p><span class="text-slate-400">NIK:</span> <b>${escapeHTML(identitas.nik || '-')}</b></p><p><span class="text-slate-400">No. HP:</span> <b>${escapeHTML(identitas.no_hp || '-')}</b></p><p><span class="text-slate-400">Tgl lahir / JK:</span> <b>${escapeHTML(`${identitas.tgl_lahir ? formatTanggalMaster(identitas.tgl_lahir) : '-'} / ${identitas.jenis_kelamin || '-'}`)}</b></p><p><span class="text-slate-400">Pendidikan:</span> <b>${escapeHTML(identitas.pendidikan || '-')}</b></p><p><span class="text-slate-400">Status relawan:</span> <b>${escapeHTML(labelStatusRelawan(p))}</b></p><p><span class="text-slate-400">Lokasi tugas:</span> <b>${escapeHTML(lokasiTugasEfektif(identitas) || '-')}</b></p><p><span class="text-slate-400">Periode tugas:</span> <b>${escapeHTML(periodeTugasEfektif(identitas) || '-')}</b></p><p><span class="text-slate-400">PJ proyek:</span> <b>${escapeHTML(pjProyekEfektif(identitas) || '-')}</b></p></div></section>
        <section class="rounded-xl border border-slate-200 dark:border-slate-700 p-4 mb-5"><h4 class="font-black mb-2">Identitas Tambahan</h4><div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm"><p class="md:col-span-2"><span class="text-slate-400">Alamat:</span> <b>${escapeHTML(identitas.alamat || '-')}</b></p><p class="md:col-span-2"><span class="text-slate-400">Keterampilan:</span> <b>${escapeHTML(identitas.keterampilan || '-')}</b></p><p class="md:col-span-2"><span class="text-slate-400">Catatan identitas:</span> <b>${escapeHTML(identitas.catatan_identitas || '-')}</b></p></div></section>
        <section class="mb-5"><h4 class="font-black mb-2"><i class="fa-solid fa-location-dot text-indigo-600 mr-2"></i>Lokasi/Proyek yang Pernah Dihadiri</h4><div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700"><table class="w-full text-xs"><thead class="bg-slate-100 dark:bg-slate-700"><tr><th class="px-3 py-2 text-left">Lokasi</th><th class="px-3 py-2 text-left">Kelompok</th><th class="px-3 py-2">Hari</th><th class="px-3 py-2">Sesi</th><th class="px-3 py-2 text-left">Pertama</th><th class="px-3 py-2 text-left">Terakhir</th></tr></thead><tbody>${projectRows}</tbody></table></div></section>
        <details open class="mb-5"><summary class="font-black cursor-pointer mb-2">Riwayat Kehadiran (${attendance.length})</summary><div class="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700"><table class="w-full text-xs"><thead class="sticky top-0 bg-slate-100 dark:bg-slate-700"><tr><th class="px-3 py-2 text-left">Tanggal</th><th class="px-3 py-2 text-left">Sesi</th><th class="px-3 py-2 text-left">Lokasi</th></tr></thead><tbody>${attendanceRows}</tbody></table></div></details>
        <details><summary class="font-black cursor-pointer mb-2">Riwayat Seragam (${uniform.length})</summary><div class="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700"><table class="w-full text-xs"><thead class="sticky top-0 bg-slate-100 dark:bg-slate-700"><tr><th class="px-3 py-2 text-left">Waktu</th><th class="px-3 py-2 text-left">Proses</th><th class="px-3 py-2 text-left">Keberadaan</th><th class="px-3 py-2 text-left">Ukuran</th><th class="px-3 py-2 text-left">Catatan</th></tr></thead><tbody>${uniformRows}</tbody></table></div></details>`;
}

function dataExportMaster() {
    return (filteredData || []).map((r, index) => ({
        No: index + 1, ID: r.nip || '', Nama: r.nama || '',
        'Jenis Personel': r.kategori_personel === 'khusus' ? 'Khusus' : 'Reguler',
        Jabatan: r.jabatan_khusus || r.jabatan || '', Organisasi: r.asal_organisasi || '',
        'Kabupaten/Kota': r.kabupaten_normalisasi || r.asal_daerah || '',
        Zona: LABEL_ZONA_MASTER[zonaAsalEfektif(r)] || 'Belum diisi',
        'Total Hari': Number(r.total_hari || 0), 'Total Sesi': Number(r.total_sesi || 0),
        'Jumlah Proyek': Number(r.jumlah_proyek || 0), 'Persentase Hari': Number(r.persentase_hari || 0),
        'Pertama Hadir': r.hadir_pertama ? formatTanggalMaster(r.hadir_pertama) : '', 'Terakhir Hadir': r.hadir_terakhir ? formatTanggalMaster(r.hadir_terakhir) : '',
        'Ukuran Atasan': r.ukuran_atasan_efektif || r.ukuran_seragam || '',
        'Ukuran Bawahan': r.ukuran_bawahan_efektif || r.ukuran_bawahan_seragam || '',
        'Status Seragam': r.status_seragam || '',
        Catatan: r.catatan_seragam || r.alasan_khusus || '',
        'Status Relawan': labelStatusRelawan(r),
        NIK: r.nik || '', 'No. HP': r.no_hp || '',
        'Tgl Lahir': r.tgl_lahir ? formatTanggalMaster(r.tgl_lahir) : '', 'Jenis Kelamin': r.jenis_kelamin || '',
        Pendidikan: r.pendidikan || '', Alamat: r.alamat || '',
        Keterampilan: r.keterampilan || '',
        'Lokasi Tugas': lokasiTugasEfektif(r),
        'Periode Tugas': periodeTugasEfektif(r),
        'PJ Proyek': pjProyekEfektif(r),
        'Catatan Identitas': r.catatan_identitas || ''
    }));
}

function exportMasterExcel() {
    if (!window.XLSX) { showToast('Pustaka Excel belum termuat. Periksa koneksi lalu muat ulang.', 'error'); return; }
    const rows = dataExportMaster();
    if (!rows.length) { showToast('Tidak ada data sesuai filter untuk diekspor.', 'error'); return; }
    const headers = Object.keys(rows[0]);
    const aoa = [headers, ...rows.map(row => headers.map(key => row[key]))];
    const widths = headers.map(key => Math.min(42, Math.max(12, key.length + 3)));
    RelawanTable.downloadXlsx(`master-personel-${new Date().toISOString().slice(0,10)}.xlsx`, [{
        name: 'Master Personel',
        rows: aoa,
        widths
    }]);
    showToast(`${rows.length} personel diekspor ke Excel.`, 'success');
}

function cetakLaporanHtml(judul, subjudul, isi) {
    const dibuka = RelawanTable.openPrintWindow(judul, isi, {
        subtitle: `${subjudul} • Dibuat ${formatTanggalWaktuMaster(new Date())}`,
        landscape: true,
        styles: 'th,td{vertical-align:top}th{background:#eef2ff}h2{font-size:14px;margin-top:22px}'
    });
    if (!dibuka) showToast('Izinkan pop-up untuk membuat PDF.', 'error');
}

function exportMasterPdf() {
    const rows = dataExportMaster();
    if (!rows.length) { showToast('Tidak ada data sesuai filter untuk diekspor.', 'error'); return; }
    const columns = ['No','ID','Nama','Jenis Personel','Jabatan','Organisasi','Kabupaten/Kota','Zona','Total Hari','Total Sesi','Persentase Hari','Pertama Hadir','Terakhir Hadir'];
    const head = columns.map(key => `<th>${escapeHTML(key)}</th>`).join('');
    const body = rows.map(row => `<tr>${columns.map(key => `<td>${escapeHTML(row[key] ?? '')}</td>`).join('')}</tr>`).join('');
    cetakLaporanHtml('Master Data Personel', `${rows.length} data sesuai pencarian dan filter aktif`, `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`);
}

function exportDetailPersonelExcel() {
    if (!currentDetailPersonel || !window.XLSX) { showToast('Detail atau pustaka Excel belum tersedia.', 'error'); return; }
    const p = currentDetailPersonel.profile || {};
    const book = XLSX.utils.book_new();
    const projects = (currentDetailPersonel.projects || []).map(r => ({
        ...r,
        hadir_pertama_proyek: r.hadir_pertama_proyek ? formatTanggalMaster(r.hadir_pertama_proyek) : '',
        hadir_terakhir_proyek: r.hadir_terakhir_proyek ? formatTanggalMaster(r.hadir_terakhir_proyek) : ''
    }));
    const attendance = (currentDetailPersonel.attendance || []).map(r => ({
        ...r,
        tanggal: r.tanggal ? formatTanggalMaster(r.tanggal) : ''
    }));
    const uniform = (currentDetailPersonel.uniform_history || []).map(r => ({
        ...r,
        dibuat_pada: r.dibuat_pada ? formatTanggalWaktuMaster(r.dibuat_pada) : ''
    }));
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([dataExportMaster().find(r => r.ID === p.nip) || p]), 'Profil');
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(projects), 'Lokasi Proyek');
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(attendance), 'Riwayat Kehadiran');
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(uniform), 'Riwayat Seragam');
    XLSX.writeFile(book, `detail-${String(p.nama || p.nip || 'personel').replace(/[^A-Za-z0-9]+/g,'-')}.xlsx`);
}

function exportDetailPersonelPdf() {
    if (!currentDetailPersonel) { showToast('Detail personel belum tersedia.', 'error'); return; }
    const p = currentDetailPersonel.profile || {};
    const projects = currentDetailPersonel.projects || [];
    const attendance = currentDetailPersonel.attendance || [];
    const projectBody = projects.map(r => `<tr><td>${escapeHTML(r.nama_proyek || '-')}</td><td>${escapeHTML(r.kategori || '-')}</td><td>${Number(r.total_hari_proyek || 0)}</td><td>${Number(r.total_sesi_proyek || 0)}</td><td>${formatTanggalMaster(r.hadir_pertama_proyek)}</td><td>${formatTanggalMaster(r.hadir_terakhir_proyek)}</td></tr>`).join('');
    const attendanceBody = attendance.map(r => `<tr><td>${formatTanggalMaster(r.tanggal)}</td><td>${escapeHTML(r.sesi || '-')}</td><td>${escapeHTML(r.lokasi || '-')}</td></tr>`).join('');
    cetakLaporanHtml(`Detail Personel — ${p.nama || '-'}`, `ID ${p.nip || '-'} • ${Number(p.total_hari || 0)} hari • ${Number(p.total_sesi || 0)} sesi`, `<h2>Profil</h2><table><tbody><tr><th>Jabatan</th><td>${escapeHTML(p.jabatan_khusus || p.jabatan || '-')}</td><th>Organisasi</th><td>${escapeHTML(p.asal_organisasi || '-')}</td></tr><tr><th>Daerah</th><td>${escapeHTML(p.kabupaten_normalisasi || p.asal_daerah || '-')}</td><th>Jenis</th><td>${p.kategori_personel === 'khusus' ? 'Khusus' : 'Reguler'}</td></tr></tbody></table><h2>Lokasi/Proyek</h2><table><thead><tr><th>Lokasi</th><th>Kelompok</th><th>Hari</th><th>Sesi</th><th>Pertama</th><th>Terakhir</th></tr></thead><tbody>${projectBody}</tbody></table><h2>Riwayat Kehadiran</h2><table><thead><tr><th>Tanggal</th><th>Sesi</th><th>Lokasi</th></tr></thead><tbody>${attendanceBody}</tbody></table>`);
}

// ==========================================
// IMPORT DAFTAR ULANG — khusus kartu Relawan Tetap
// ==========================================
let duData = [];
let duDetail = { rows: [], dilewati: [], header: [], peta: {}, adaHeader: false, jumlahKosong: 0 };
let editingDaftarUlangIndex = null;
let duPreviewPage = 1;
const DU_PREVIEW_PAGE_SIZE = 10;

const DU_ALIAS = {
    nama: ['nama', 'name', 'nama_lengkap'],
    alamat: ['alamat', 'address'],
    zona_asal: ['zona', 'zona_asal', 'zone'],
    asal_organisasi: ['dpd', 'dpd_otonom', 'dpd_otonomi', 'asal_organisasi', 'organisasi', 'otonom'],
    no_hp: ['no_hp', 'nohp', 'handphone', 'nomor_handphone', 'no_handphone', 'hp', 'phone', 'no_telp', 'telepon'],
    no_kta: ['no_kta', 'nokta', 'nomor_kta', 'kta', 'ktm', 'no_kta_ktm', 'kta_ktm'],
    keterampilan: ['keahlian', 'keterampilan', 'skill', 'bidang'],
    foto_url: ['foto', 'foto_url', 'link_foto', 'url_foto', 'foto_diri', 'link', 'url']
};
const DU_URUTAN = ['nama', 'alamat', 'zona_asal', 'asal_organisasi', 'no_hp', 'no_kta', 'keterampilan', 'foto_url'];

function duNormalHeader(nilai) {
    return String(nilai || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function duPetakanHeader(baris) {
    const peta = {};
    baris.forEach((sel, idx) => {
        const kunci = duNormalHeader(sel);
        if (!kunci) return;
        for (const [kanonik, alias] of Object.entries(DU_ALIAS)) {
            if (peta[kanonik] !== undefined) continue;
            if (alias.some(a => kunci === duNormalHeader(a) || kunci.includes(duNormalHeader(a)))) {
                peta[kanonik] = idx;
                break;
            }
        }
    });
    return peta;
}

function duZonaNormal(nilai) {
    const teks = String(nilai || '').toLowerCase();
    if (/\bpusat\b/.test(teks)) return 'zona_pusat_otonom';
    const m = teks.match(/(?:zona|zone)\s*([1-4])/);
    if (m) return `zona_${m[1]}`;
    if (/^([1-4])$/.test(teks.trim())) return `zona_${teks.trim()}`;
    return '';
}

function duLabelZona(nilai) {
    const label = {
        zona_1: 'Zona 1', zona_2: 'Zona 2', zona_3: 'Zona 3', zona_4: 'Zona 4',
        zona_pusat_otonom: 'Zona Pusat / Otonom'
    };
    return label[nilai] || '';
}

// Kunci untuk PENCARIAN/PENANDA saja — nilai yang disimpan tetap apa adanya.
function duKunciKta(nilai) {
    return String(nilai || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function duKunciNama(nilai) {
    return String(nilai || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

function duKunciHp(nilai) {
    return String(nilai || '').replace(/[^0-9]/g, '');
}

function duParseBarisDetail(barisMentah) {
    const mentah = (barisMentah || []).map(r => Array.isArray(r) ? r : []);
    const hasil = { rows: [], dilewati: [], header: [], peta: {}, adaHeader: false, jumlahKosong: 0 };
    if (!mentah.length) return hasil;

    const terbaca = mentah
        .map((r, i) => ({ cells: r.map(v => String(v == null ? '' : v).trim()), baris: i + 1 }))
        .filter(r => r.cells.some(v => v !== ''));
    hasil.jumlahKosong = mentah.length - terbaca.length;
    if (!terbaca.length) return hasil;

    const kepala = duNormalHeader(terbaca[0].cells.join(' '));
    const petaKepala = duPetakanHeader(terbaca[0].cells);
    // Header dikenali dari NAMA/NAME atau minimal 4 kolom formulir yang cocok,
    // supaya file tanpa header tidak salah dibuang satu barisnya.
    hasil.adaHeader = /NAMA|NAME/.test(kepala) || Object.keys(petaKepala).length >= 4;
    if (hasil.adaHeader) {
        hasil.header = terbaca[0].cells.slice();
        hasil.peta = petaKepala;
    }
    const peta = hasil.peta;
    const mulai = hasil.adaHeader ? 1 : 0;

    for (let i = mulai; i < terbaca.length; i++) {
        const cols = terbaca[i].cells;
        const baris = terbaca[i].baris;
        const ambil = kunci => {
            const idx = peta[kunci];
            return idx === undefined ? '' : (cols[idx] || '').trim();
        };
        const nilai = hasil.adaHeader ? {
            nama: ambil('nama'), alamat: ambil('alamat'), zona_teks: ambil('zona_asal'), zona_asal: duZonaNormal(ambil('zona_asal')),
            asal_organisasi: ambil('asal_organisasi'), no_hp: ambil('no_hp'), no_kta: ambil('no_kta').toUpperCase(),
            keterampilan: ambil('keterampilan'), foto_url: ambil('foto_url')
        } : {
            nama: cols[0] || '', alamat: cols[1] || '', zona_teks: cols[2] || '', zona_asal: duZonaNormal(cols[2]),
            asal_organisasi: cols[3] || '', no_hp: cols[4] || '', no_kta: (cols[5] || '').toUpperCase(),
            keterampilan: cols[6] || '', foto_url: cols[7] || ''
        };
        if (!nilai.nama) {
            hasil.dilewati.push({
                baris,
                alasan: String(nilai.alamat || '').trim() ? 'NAMA kosong (kemungkinan kolom bergeser)' : 'NAMA kosong',
                isi: cols.slice(0, 4)
            });
            continue;
        }
        nilai.baris = baris;
        hasil.rows.push(nilai);
    }
    return hasil;
}

function duParseBaris(barisMentah) {
    return duParseBarisDetail(barisMentah).rows;
}

function duXlsxKeBaris(sheet) {
    if (!sheet || !sheet['!ref']) return [];
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const rows = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
        const row = [];
        for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = sheet[XLSX.utils.encode_cell({ r, c })];
            // Sel hyperlink Excel menyimpan alamat di .l.Target, bukan di .v.
            const nilai = cell ? (cell.l && cell.l.Target ? cell.l.Target : cell.v) : '';
            row.push(nilai == null ? '' : String(nilai).trim());
        }
        rows.push(row);
    }
    return rows;
}

function bukaModalImportDaftarUlang() {
    resetImportDaftarUlang();
    document.getElementById('modalImportDaftarUlang').classList.remove('hidden');
}

function tutupModalImportDaftarUlang() {
    document.getElementById('modalImportDaftarUlang').classList.add('hidden');
    duData = [];
    duDetail = { rows: [], dilewati: [], header: [], peta: {}, adaHeader: false, jumlahKosong: 0 };
    editingDaftarUlangIndex = null;
}

function resetImportDaftarUlang() {
    duData = [];
    duDetail = { rows: [], dilewati: [], header: [], peta: {}, adaHeader: false, jumlahKosong: 0 };
    editingDaftarUlangIndex = null;
    duPreviewPage = 1;
    inisialisasiToggleKolomDaftarUlang();
    const file = document.getElementById('fileDaftarUlang');
    if (file) file.value = '';
    const tempel = document.getElementById('tempelDaftarUlang');
    if (tempel) tempel.value = '';
    document.getElementById('duStepUpload').classList.remove('hidden');
    document.getElementById('duStepPreview').classList.add('hidden');
    document.getElementById('duTotalInfo').textContent = 'Belum ada data';
    document.getElementById('btnSubmitDaftarUlang').disabled = true;
}

function duProsesBaris(rows) {
    const detail = duParseBarisDetail(rows);
    duDetail = detail;
    duData = detail.rows;
    if (detail.adaHeader && detail.peta.nama === undefined) {
        showToast('Kolom NAMA tidak ditemukan. Header terbaca: ' + detail.header.join(', '), 'error');
        return;
    }
    if (!duData.length) {
        const alasan = detail.dilewati[0] ? ' Baris pertama yang dilewati: ' + detail.dilewati[0].alasan + '.' : '';
        showToast('Tidak ada baris valid.' + alasan, 'error');
        return;
    }
    renderPratinjauDaftarUlang();
}

function handleFileDaftarUlang(event) {
    const file = event.target.files[0];
    if (!file) return;
    const nama = file.name.toLowerCase();
    if (nama.endsWith('.xlsx')) {
        if (!window.XLSX) { showToast('Pustaka Excel belum tersedia.', 'error'); return; }
        const reader = new FileReader();
        reader.onload = e => {
            try {
                const book = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                duProsesBaris(duXlsxKeBaris(book.Sheets[book.SheetNames[0]]));
            } catch (err) { showToast('Gagal membaca file Excel: ' + err.message, 'error'); }
        };
        reader.readAsArrayBuffer(file);
        return;
    }
    if (!nama.endsWith('.csv')) { showToast('File harus .csv atau .xlsx.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = e => duProsesBaris(parseCSVRows(e.target.result));
    reader.readAsText(file);
}

function parseTempelDaftarUlang() {
    const teks = document.getElementById('tempelDaftarUlang').value || '';
    const rows = teks.split(/\r?\n/).filter(Boolean).map(baris => baris.split(/\t|,/).map(s => s.trim()));
    duProsesBaris(rows);
}

const DU_WARNA_BADGE = {
    baru: 'bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    perbarui: 'bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400',
    periksa: 'bg-rose-100 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400',
    info: 'bg-blue-100 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400',
    netral: 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
};

function duBadge(teks, jenis, judul) {
    return '<span class="inline-block text-[10px] px-2 py-0.5 rounded font-bold whitespace-nowrap ' + (DU_WARNA_BADGE[jenis] || DU_WARNA_BADGE.netral) + '"'
        + (judul ? ' title="' + escapeAttribute(judul) + '"' : '') + '>' + escapeHTML(teks) + '</span>';
}

function duAnalisisDuplikat() {
    const hasil = { kta: new Map(), ktaMirip: new Map(), nama: new Map(), hp: new Map() };
    const tambah = (peta, kunci, idx) => {
        if (!kunci) return;
        if (!peta.has(kunci)) peta.set(kunci, []);
        peta.get(kunci).push(idx);
    };
    duData.forEach((row, idx) => {
        tambah(hasil.kta, String(row.no_kta || '').trim().toUpperCase(), idx);
        tambah(hasil.ktaMirip, duKunciKta(row.no_kta), idx);
        tambah(hasil.nama, duKunciNama(row.nama), idx);
        tambah(hasil.hp, duKunciHp(row.no_hp), idx);
    });
    return hasil;
}

function duRenderPetaKolom() {
    const wadah = document.getElementById('duPetaKolom');
    if (!wadah) return;
    if (!duDetail.adaHeader) {
        wadah.innerHTML = '<span class="text-xs text-slate-500 dark:text-slate-400">Tanpa baris header — kolom dibaca sesuai urutan formulir (NAMA, ALAMAT, ZONA, DPD/OTONOM, NO HP, NO KTA/KTM, KEAHLIAN, FOTO).</span>';
        return;
    }
    const kanonikPerIdx = {};
    Object.entries(duDetail.peta).forEach(([kanonik, idx]) => { kanonikPerIdx[idx] = kanonik; });
    const namaKolom = {
        nama: 'nama', alamat: 'alamat', zona_asal: 'zona', asal_organisasi: 'DPD/otonom',
        no_hp: 'no. HP', no_kta: 'no. KTA/KTM', keterampilan: 'keahlian', foto_url: 'foto (URL)'
    };
    wadah.innerHTML = duDetail.header.map((sel, idx) => {
        const kanonik = kanonikPerIdx[idx];
        const isi = escapeHTML(sel);
        return kanonik
            ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/20 px-2 py-1 rounded-lg">' + isi + ' <i class="fa-solid fa-arrow-right text-[9px]"></i> ' + namaKolom[kanonik] + '</span>'
            : '<span class="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-600 px-2 py-1 rounded-lg line-through" title="Kolom ini tidak dipakai">' + isi + '</span>';
    }).join('');
}

function duPeringatanBaris(row, analisis) {
    const keluar = [];
    const kunciKta = duKunciKta(row.no_kta);
    if (!row.no_kta) {
        keluar.push(duBadge('KTA belum ada', 'periksa', 'Nomor KTA/KTM belum diisi. Baris tetap disimpan dengan penanda.'));
    } else if ((analisis.ktaMirip.get(kunciKta) || []).length > 1) {
        const varian = [...new Set((analisis.ktaMirip.get(kunciKta) || []).map(i => duData[i].no_kta))];
        if (varian.length > 1) keluar.push(duBadge('KTA mirip', 'periksa', 'Nomor mirip dengan baris lain: ' + varian.join(' vs ')));
    }
    if ((analisis.nama.get(duKunciNama(row.nama)) || []).length > 1) {
        keluar.push(duBadge('Nama ganda', 'periksa', 'Nama yang sama muncul lebih dari satu baris.'));
    }
    const hp = duKunciHp(row.no_hp);
    if (hp && (analisis.hp.get(hp) || []).length > 1) {
        keluar.push(duBadge('HP ganda', 'periksa', 'Nomor HP yang sama muncul lebih dari satu baris.'));
    }
    if (row.no_hp && (hp.length < 9 || /[A-Za-z]/.test(row.no_hp))) {
        keluar.push(duBadge('HP tidak wajar', 'periksa', 'Kurang dari 9 digit atau mengandung huruf. Nilai tidak diubah.'));
    }
    if (row.zona_asal === 'zona_pusat_otonom') {
        keluar.push(duBadge('Zona baru', 'info', 'Zona Pusat/Otonom belum ada di database sampai migrasi diterapkan.'));
    } else if (!row.zona_asal && row.zona_teks) {
        keluar.push(duBadge('Zona tidak dikenal', 'periksa', 'Isi kolom zona: ' + row.zona_teks));
    }
    return keluar.join(' ') || '<span class="text-slate-300 dark:text-slate-600">&ndash;</span>';
}

function duRenderRingkasan(analisis) {
    const wadah = document.getElementById('duPeringatanPanel');
    if (!wadah) return;
    const punyaKolomKta = masterData.some(r => Object.prototype.hasOwnProperty.call(r, 'no_kta'));
    const ktaMaster = new Set(masterData.map(r => String(r.no_kta || '').trim().toUpperCase()).filter(Boolean));
    const baris = [];
    if (!punyaKolomKta) {
        baris.push('<p class="text-[11px] text-amber-700 dark:text-amber-400 font-semibold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Data master belum punya kolom KTA (migrasi fase26/27 belum diterapkan), jadi status "Diperbarui" belum bisa dipastikan.</p>');
    } else {
        baris.push('<p class="text-[11px] text-slate-500 dark:text-slate-400">Pembanding: ' + ktaMaster.size + ' nomor KTA/KTM di master data.</p>');
    }
    const ganda = [];
    analisis.kta.forEach((idxs, kta) => { if (idxs.length > 1) ganda.push('KTA ' + escapeHTML(kta) + ' muncul ' + idxs.length + ' baris'); });
    analisis.nama.forEach((idxs, nama) => { if (idxs.length > 1) ganda.push('Nama ' + escapeHTML(nama) + ' muncul ' + idxs.length + ' baris'); });
    analisis.hp.forEach((idxs, hp) => { if (idxs.length > 1) ganda.push('HP ' + escapeHTML(hp) + ' muncul ' + idxs.length + ' baris'); });
    analisis.ktaMirip.forEach((idxs) => {
        const varian = [...new Set(idxs.map(i => duData[i].no_kta))];
        if (varian.length > 1) ganda.push('KTA mirip: ' + varian.map(escapeHTML).join(' vs '));
    });
    const tanpaKta = duData.filter(r => !r.no_kta).length;
    if (tanpaKta) ganda.push(tanpaKta + ' baris tanpa nomor KTA/KTM (tetap disimpan dengan penanda)');
    const pusat = duData.filter(r => r.zona_asal === 'zona_pusat_otonom').length;
    if (pusat) ganda.push(pusat + ' baris Zona Pusat/Otonom (perlu migrasi zona baru)');
    if (ganda.length) {
        baris.push('<ul class="list-disc list-inside text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 mt-2">' + ganda.map(g => '<li>' + g + '</li>').join('') + '</ul>');
    }
    wadah.innerHTML = baris.join('');
    wadah.classList.remove('hidden');
}

function duRenderDilewati() {
    const wadah = document.getElementById('duDilewatiPanel');
    if (!wadah) return;
    const bagian = [];
    if (duDetail.dilewati.length) {
        bagian.push('<p class="text-[11px] font-bold text-rose-700 dark:text-rose-400 mb-2"><i class="fa-solid fa-circle-minus mr-1"></i>' + duDetail.dilewati.length + ' baris tidak diimpor</p>');
        bagian.push('<ul class="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">' + duDetail.dilewati.map(d =>
            '<li><b>Baris ' + d.baris + '</b> — ' + escapeHTML(d.alasan)
            + '<span class="text-slate-400 font-mono"> — ' + escapeHTML(d.isi.filter(Boolean).join(' | ').slice(0, 90)) + '</span></li>'
        ).join('') + '</ul>');
    }
    if (duDetail.jumlahKosong) {
        bagian.push('<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-2">' + duDetail.jumlahKosong + ' baris kosong diabaikan.</p>');
    }
    if (!bagian.length) {
        wadah.innerHTML = '';
        wadah.classList.add('hidden');
        return;
    }
    wadah.innerHTML = bagian.join('');
    wadah.classList.remove('hidden');
}

function renderPratinjauDaftarUlang() {
    document.getElementById('duStepUpload').classList.add('hidden');
    document.getElementById('duStepPreview').classList.remove('hidden');
    const analisis = duAnalisisDuplikat();
    const ktaMaster = new Set(masterData.map(r => String(r.no_kta || '').trim().toUpperCase()).filter(Boolean));
    duRenderPetaKolom();
    duRenderRingkasan(analisis);
    duRenderDilewati();
    const diBatch = new Set();
    let html = '';

    // Urutkan nama A-Z supaya data ganda mudah dikenali
    duData.sort((a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { sensitivity: 'base' }));

    // Pagination preview: 10 baris per halaman
    const totalRows = duData.length;
    const totalPages = Math.ceil(totalRows / DU_PREVIEW_PAGE_SIZE);
    if (duPreviewPage > totalPages) duPreviewPage = totalPages || 1;
    if (duPreviewPage < 1) duPreviewPage = 1;

    const start = (duPreviewPage - 1) * DU_PREVIEW_PAGE_SIZE;
    const pageRows = duData.slice(start, start + DU_PREVIEW_PAGE_SIZE);

    // Clear editing jika baris yang diedit tidak ada di halaman ini
    if (editingDaftarUlangIndex !== null && !pageRows.some(r => r.baris === editingDaftarUlangIndex)) {
        editingDaftarUlangIndex = null;
    }

    pageRows.forEach((row) => {
        const kta = String(row.no_kta || '').trim().toUpperCase();
        const sudah = !!kta && (ktaMaster.has(kta) || diBatch.has(kta));
        if (kta) diBatch.add(kta);
        const status = sudah
            ? duBadge('Diperbarui', 'perbarui', 'Nomor KTA/KTM sudah ada; profil akan diperbarui.')
            : duBadge('Baru', 'baru', 'Belum ada di master; akan ditambahkan sebagai pendaftar.');
        const foto = row.foto_url
            ? '<span class="text-teal-600 dark:text-teal-400" title="' + escapeAttribute(row.foto_url) + '"><i class="fa-solid fa-image"></i></span>'
            : '<span class="text-slate-300">-</span>';
        const zona = duLabelZona(row.zona_asal) || (row.zona_teks ? row.zona_teks + ' (?)' : '-');
        const isEditing = editingDaftarUlangIndex === row.baris;

        if (isEditing) {
            html += '<tr class="bg-blue-50 dark:bg-blue-500/5 border border-blue-200 dark:border-blue-500/20">'
                + '<td data-col="baris" class="px-3 py-2 text-center text-slate-400 font-bold" title="Baris di file">' + row.baris + '</td>'
                + '<td data-col="nama" class="px-3 py-2 font-bold text-slate-800 dark:text-slate-100">'
                + '<input type="text" value="' + escapeHTML(row.nama || '') + '" class="edit-du-input w-full bg-transparent border-none text-sm font-bold text-slate-800 dark:text-slate-100 focus:ring-0 outline-none" data-field="nama" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="alamat" class="px-3 py-2 text-slate-600 dark:text-slate-300">'
                + '<input type="text" value="' + escapeHTML(row.alamat || '') + '" class="edit-du-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="alamat" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="zona_asal" class="px-3 py-2 text-slate-600 dark:text-slate-300">'
                + '<input type="text" value="' + escapeHTML(row.zona_asal || '') + '" class="edit-du-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="zona_asal" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="asal_organisasi" class="px-3 py-2 text-slate-600 dark:text-slate-300">'
                + '<input type="text" value="' + escapeHTML(row.asal_organisasi || '') + '" class="edit-du-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="asal_organisasi" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="no_hp" class="px-3 py-2 text-slate-600 dark:text-slate-300">'
                + '<input type="text" value="' + escapeHTML(row.no_hp || '') + '" class="edit-du-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="no_hp" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="no_kta" class="px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-300">'
                + '<input type="text" value="' + escapeHTML(row.no_kta || '') + '" class="edit-du-input w-full bg-transparent border-none text-xs font-mono text-slate-600 dark:text-slate-300 focus:ring-0 outline-none uppercase" data-field="no_kta" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="keterampilan" class="px-3 py-2 text-slate-600 dark:text-slate-300">'
                + '<input type="text" value="' + escapeHTML(row.keterampilan || '') + '" class="edit-du-input w-full bg-transparent border-none text-sm text-slate-700 dark:text-slate-300 focus:ring-0 outline-none" data-field="keterampilan" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="foto_url" class="px-3 py-2 text-center">'
                + '<input type="text" value="' + escapeHTML(row.foto_url || '') + '" class="edit-du-input w-full bg-transparent border-none text-xs text-slate-600 dark:text-slate-300 focus:ring-0 outline-none" data-field="foto_url" data-baris="' + row.baris + '">'
                + '</td>'
                + '<td data-col="periksa" class="px-3 py-2 text-center">' + duPeringatanBaris(row, analisis) + '</td>'
                + '<td data-col="status" class="px-3 py-2 text-center">' + status + '</td>'
                + '<td data-col="aksi" class="px-3 py-2 text-center">'
                + '<button onclick="simpanEditBarisDaftarUlang(' + row.baris + ')" class="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded font-bold">Simpan</button>'
                + '<button onclick="batalEditBarisDaftarUlang(' + row.baris + ')" class="text-xs bg-slate-400 hover:bg-slate-500 text-white px-2 py-1 rounded font-bold ml-1">Batal</button>'
                + '</td>'
                + '</tr>';
        } else {
            html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">'
                + '<td data-col="baris" class="px-3 py-2 text-center text-slate-400 font-bold" title="Baris di file">' + row.baris + '</td>'
                + '<td data-col="nama" class="px-3 py-2 font-bold text-slate-800 dark:text-slate-100">' + escapeHTML(row.nama) + '</td>'
                + '<td data-col="alamat" class="px-3 py-2 text-slate-600 dark:text-slate-300">' + escapeHTML(row.alamat) + '</td>'
                + '<td data-col="zona_asal" class="px-3 py-2 text-slate-600 dark:text-slate-300">' + escapeHTML(zona) + '</td>'
                + '<td data-col="asal_organisasi" class="px-3 py-2 text-slate-600 dark:text-slate-300">' + escapeHTML(row.asal_organisasi || '-') + '</td>'
                + '<td data-col="no_hp" class="px-3 py-2 text-slate-600 dark:text-slate-300">' + escapeHTML(row.no_hp || '-') + '</td>'
                + '<td data-col="no_kta" class="px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-300">' + escapeHTML(row.no_kta || '-') + '</td>'
                + '<td data-col="keterampilan" class="px-3 py-2 text-slate-600 dark:text-slate-300">' + escapeHTML(row.keterampilan || '-') + '</td>'
                + '<td data-col="foto_url" class="px-3 py-2 text-center">' + foto + '</td>'
                + '<td data-col="periksa" class="px-3 py-2 text-center">' + duPeringatanBaris(row, analisis) + '</td>'
                + '<td data-col="status" class="px-3 py-2 text-center">' + status + '</td>'
                + '<td data-col="aksi" class="px-3 py-2 text-center">'
                + '<button onclick="editBarisDaftarUlang(' + row.baris + ')" class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded font-bold">Edit</button>'
                + '<button onclick="hapusBarisDaftarUlang(' + row.baris + ')" class="text-xs bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded font-bold ml-1">Hapus</button>'
                + '</td>'
                + '</tr>';
        }
    });
    document.getElementById('duPreviewBody').innerHTML = html;
    terapkanVisibilitasKolomDaftarUlang();

    // Kontrol pagination preview
    const paginationWrap = document.getElementById('duPaginationWrap');
    if (paginationWrap) {
        const from = totalRows === 0 ? 0 : start + 1;
        const to = Math.min(start + pageRows.length, totalRows);
        document.getElementById('duPaginationInfo').textContent = `Menampilkan ${from}-${to} dari ${totalRows} data`;
        document.getElementById('duBtnPrev').disabled = duPreviewPage <= 1;
        document.getElementById('duBtnNext').disabled = duPreviewPage >= totalPages || totalPages === 0;
    }
    const dilewati = duDetail.dilewati.length;
    document.getElementById('duInfo').textContent = duData.length + ' baris siap disimpan'
        + (dilewati ? ', ' + dilewati + ' baris dilewati' : '')
        + '. Data masuk sebagai pendaftar; status relawan tidak diubah.';
    document.getElementById('duTotalInfo').textContent = duData.length + ' data ditemukan'
        + (dilewati ? ' • ' + dilewati + ' dilewati' : '');
    document.getElementById('btnSubmitDaftarUlang').disabled = duData.length === 0;
}

function hapusBarisDaftarUlang(baris) {
    duData = duData.filter(r => r.baris !== baris);
    if (editingDaftarUlangIndex === baris) editingDaftarUlangIndex = null;
    renderPratinjauDaftarUlang();
}

function editBarisDaftarUlang(baris) {
    editingDaftarUlangIndex = baris;
    renderPratinjauDaftarUlang();
}

function batalEditBarisDaftarUlang(baris) {
    editingDaftarUlangIndex = null;
    renderPratinjauDaftarUlang();
}

function duPrevPage() {
    if (duPreviewPage > 1) {
        editingDaftarUlangIndex = null;
        duPreviewPage--;
        renderPratinjauDaftarUlang();
    }
}

function duNextPage() {
    const totalPages = Math.ceil(duData.length / DU_PREVIEW_PAGE_SIZE);
    if (duPreviewPage < totalPages) {
        editingDaftarUlangIndex = null;
        duPreviewPage++;
        renderPratinjauDaftarUlang();
    }
}

let kolomDaftarUlangVisible = {};

function muatPengaturanKolomDaftarUlang() {
    try {
        const simpan = localStorage.getItem('duKolomVisible');
        if (simpan) kolomDaftarUlangVisible = JSON.parse(simpan);
    } catch (e) { kolomDaftarUlangVisible = {}; }
    // Default semua visible
    const semuaKolom = ['baris','nama','alamat','zona_asal','asal_organisasi','no_hp','no_kta','keterampilan','foto_url','periksa','status','aksi'];
    semuaKolom.forEach(k => { if (kolomDaftarUlangVisible[k] === undefined) kolomDaftarUlangVisible[k] = true; });
}

function simpanPengaturanKolomDaftarUlang() {
    try { localStorage.setItem('duKolomVisible', JSON.stringify(kolomDaftarUlangVisible)); } catch (e) {}
}

function togglePengaturanKolomDaftarUlang() {
    const panel = document.getElementById('pengaturanKolomDaftarUlang');
    if (!panel) return;
    const hidden = panel.classList.contains('hidden');
    panel.classList.toggle('hidden');
    if (hidden) {
        // Sinkronkan checkbox dengan state saat ini
        document.querySelectorAll('.kolomDaftarUlangToggle').forEach(cb => {
            cb.checked = kolomDaftarUlangVisible[cb.getAttribute('data-col')] !== false;
        });
    }
    terapkanVisibilitasKolomDaftarUlang();
}

function terapkanVisibilitasKolomDaftarUlang() {
    // Header
    document.querySelectorAll('#duTabelHeader th').forEach(th => {
        const col = th.getAttribute('data-col');
        th.style.display = kolomDaftarUlangVisible[col] !== false ? '' : 'none';
    });
    // Body cells
    document.querySelectorAll('#duPreviewBody tr').forEach(tr => {
        tr.querySelectorAll('td').forEach(td => {
            const col = td.getAttribute('data-col');
            td.style.display = kolomDaftarUlangVisible[col] !== false ? '' : 'none';
        });
    });
    // Edit mode inputs also have data-field; map them
    document.querySelectorAll('.edit-du-input').forEach(input => {
        const field = input.getAttribute('data-field');
        const td = input.closest('td');
        if (td) {
            td.style.display = kolomDaftarUlangVisible[field] !== false ? '' : 'none';
        }
    });
}

function inisialisasiToggleKolomDaftarUlang() {
    muatPengaturanKolomDaftarUlang();
    document.querySelectorAll('.kolomDaftarUlangToggle').forEach(cb => {
        cb.addEventListener('change', () => {
            const col = cb.getAttribute('data-col');
            kolomDaftarUlangVisible[col] = cb.checked;
            simpanPengaturanKolomDaftarUlang();
            terapkanVisibilitasKolomDaftarUlang();
        });
    });
}

function simpanEditBarisDaftarUlang(baris) {
    const row = duData.find(r => r.baris === baris);
    if (!row) return;
    const inputs = document.querySelectorAll('.edit-du-input[data-baris="' + baris + '"]');
    inputs.forEach(input => {
        const field = input.getAttribute('data-field');
        row[field] = input.value.trim();
    });
    editingDaftarUlangIndex = null;
    renderPratinjauDaftarUlang();
}

async function duUnduhFoto(url) {
    if (!url) return { path: '', error: '' };
    try {
        const token = getAccessToken ? getAccessToken() : '';
        const res = await fetch('/foto/unduh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (token || '') },
            body: JSON.stringify({ url })
        });
        const hasil = await res.json().catch(() => ({}));
        if (!res.ok) return { path: '', error: hasil.message || ('HTTP ' + res.status) };
        return { path: hasil.path || '', error: '' };
    } catch (err) {
        return { path: '', error: err.message };
    }
}

async function submitImportDaftarUlang() {
    if (!duData.length) return;
    const btn = document.getElementById('btnSubmitDaftarUlang');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
    let gagalFoto = 0;
    try {
        const rows = [];
        for (const row of duData) {
            const unduhan = await duUnduhFoto(row.foto_url);
            if (unduhan.error) gagalFoto++;
            rows.push({
                nama: row.nama,
                alamat: row.alamat,
                zona_asal: row.zona_asal,
                asal_organisasi: row.asal_organisasi,
                no_hp: row.no_hp,
                no_kta: row.no_kta,
                keterampilan: row.keterampilan,
                foto_url: row.foto_url,
                foto_path: unduhan.path
            });
        }
        const res = await callSupabaseRpc('impor_daftar_ulang', { p_rows: rows });
        if (res.status !== 'success') throw new Error(res.message || 'Database menolak import daftar ulang.');
        const hasil = res.data || {};
        showToast('Import selesai: ' + (hasil.inserted || 0) + ' baru, ' + (hasil.updated || 0) + ' diperbarui, ' + (hasil.skipped || 0) + ' dilewati.', 'success');
        if (hasil.tanpa_kta) showToast(hasil.tanpa_kta + ' data tersimpan tanpa nomor KTA/KTM dan diberi penanda.', 'info');
        if (Array.isArray(hasil.dilewati) && hasil.dilewati.length) {
            const ringkas = hasil.dilewati.slice(0, 3).map(d => (d.nama || '(tanpa nama)') + ': ' + (d.alasan || 'dilewati')).join('; ');
            showToast(hasil.dilewati.length + ' baris dilewati — ' + ringkas + (hasil.dilewati.length > 3 ? '; ...' : ''), 'info');
        }
        if (gagalFoto) showToast(gagalFoto + ' foto gagal diunduh; URL tetap disimpan.', 'info');
        tutupModalImportDaftarUlang();
        loadMasterData();
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan data daftar ulang.', 'error');
        console.error('Import daftar ulang gagal:', err);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Simpan ke Master Data';
    }
}
