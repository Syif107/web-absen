// ==========================================
// ABSENSI RELAWAN SEKTOR — Daftar Seluruh Relawan
// ==========================================
// Fitur:
// - 3 tab: Belum Ada Absen | Masuk Pagi | Masuk Malam
// - Filter tanggal, sektor, status
// - Card relawan horizontal (desktop) / vertikal (mobile)
// - Tombol Masuk Pagi (hijau) & Masuk Malam (ungu)
// - Status: Belum Absen / Masuk Pagi / Masuk Malam / Lengkap
// - Tidak membuat data absensi ganda
// ==========================================

// Konfigurasi warna tab
const TAB_WARNA = {
    belum: { bg: 'indigo-50', teks: 'indigo-600', badge: 'indigo-400', border: 'indigo-500' },
    pagi:   { bg: 'emerald-50', teks: 'emerald-600', badge: 'emerald-400', border: 'emerald-500' },
    malam:  { bg: 'violet-50',  teks: 'violet-600',  badge: 'violet-400', border: 'violet-500' },
    lengkap: { bg: 'amber-50',  teks: 'amber-600',  badge: 'amber-400', border: 'amber-500' }
};

// State aplikasi
let stateSektor = {
    tanggal: '',           // format YYYY-MM-DD
    sektor: 'zona_1',      // filter sektor aktif
    statusFilter: 'all',   // 'belum' | 'pagi' | 'malam' | 'lengkap'
    dataRelawan: [],       // array {nip, nama, jabatan, sektor, ...}
    absenMap: new Map()    // key: nip -> {pagi: bool, malam: bool, timestamp: string}
};

// Elemen DOM yang akan digunakan
const elements = {
    gridSektor: document.getElementById('gridSektor'),
    tabBelum: document.getElementById('tabBelumSektor'),
    tabPagi: document.getElementById('tabPagiSektor'),
    tabMalam: document.getElementById('tabMalamSektor'),
    tabLengkap: document.getElementById('tabLengkapSektor'),
    badgeBelum: document.getElementById('badgeBelumSektor'),
    badgePagi: document.getElementById('badgePagiSektor'),
    badgeMalam: document.getElementById('badgeMalamSektor'),
    badgeLengkap: document.getElementById('badgeLengkapSektor') || document.createElement('span'),
    jumlahTotal: document.getElementById('jumlahTotalSektor'),
    filterTanggal: document.getElementById('filterTanggalSektor'),
    cariRelawan: document.getElementById('cariRelawanSektor'),
    filterSektor: document.getElementById('filterSektor'),
    filterStatus: document.getElementById('filterStatusSektor')
};

// Inisialisasi badge lengkap jika belum ada
if (elements.badgeLengkap.parentNode) {
    elements.badgeLengkap.textContent = '0';
} else {
    elements.badgeLengkap.className = 'text-xs font-medium';
    elements.badgeLengkap.style.marginLeft = '4px';
}

// Muat data relawan dari Supabase (v_penugasan_relawan + absen_relawan)
async function muatDataSektor() {
    const tanggal = elements.filterTanggal.value.trim();
    const sektor = elements.filterSektor.value.trim();
    const statusFilter = elements.filterStatus.value.trim();

    // Simpan state
    stateSektor.tanggal = tanggal || '';
    stateSektor.sektor = sektor || 'zona_1';
    stateSektor.statusFilter = statusFilter || 'all';

    // Show loading
    elements.gridSektor.innerHTML = '<p class="text-center py-8 text-slate-400 dark:text-slate-500">Memuat data...</p>';

    try {
        // 1. Muat daftar penugasan relawan (dari view v_penugasan_relawan_tetap atau tabel master)
        const resPenugasan = await supabaseFetch(
            'v_penugasan_relawan?select=nip,nama,jabatan,sektor_awal,instansi_tugas',
            'GET'
        );

        if (resPenugasan.status !== 'success') {
            throw new Error(resPenugasan.message || 'Gagal memuat penugasan');
        }

        const daftarPenugasan = resPenugasan.data || [];
        const nipsDenganPenugasan = new Set(daftarPenugasan.map(r => r.nip));

        // 2. Muat data absensi untuk tanggal yang dipilih
        const resAbsen = await supabaseFetch(
            `absen_relawan?select=nip,status,jam_masuk,jam_keluar,tanggal!eq.${encodeURIComponent(tanggal)}`,
            'GET'
        );

        // 3. Bangun peta absensi: nip -> {pagi, malam}
        stateSektor.absenMap = new Map();
        if (resAbsen && resAbsen.data && Array.isArray(resAbsen.data)) {
            resAbsen.data.forEach(b => {
                const key = b.nip;
                if (!stateSektor.absenMap.has(key)) {
                    stateSektor.absenMap.set(key, { pagi: false, malam: false, timestamp: '' });
                }
                if (b.status === 'pagi' || b.status_masuk === 'pagi') {
                    stateSektor.absenMap.get(key).pagi = true;
                    stateSektor.absenMap.get(key).timestamp = b.jam_masuk || '';
                }
                // Catatan: tabel absen_relawan mungkin punya kolom status khusus pagi/malam
                // Sesuaikan dengan schema database project Anda
            });
        }

        // 4. Gabungkan dengan data penugasan
        stateSektor.dataRelawan = daftarPenugasan.map(r => {
            const absen = stateSektor.absenMap.get(r.nip) || { pagi: false, malam: false, timestamp: '' };
            return {
                nip: r.nip,
                nama: r.nama || '-',
                jabatan: r.jabatan || '-',
                sektor: r.sektor_awal || 'SEMUA SEKTOR',
                instansi: r.instansi_tugas || '-',
                absen: absen
            };
        });

        // 5. Terapkan filter dan render
        filterAndRender();

    } catch (err) {
        console.error('Gagal muatDataSektor:', err);
        elements.gridSektor.innerHTML = `<p class="text-red-600 dark:text-red-400 py-8 text-center">Gagal memuat: ${err.message}</p>`;
    }
}

// Filter dan render cards
function filterAndRender() {
    const cari = elements.cariRelawan.value.trim().toLowerCase();
    const sektorFilter = elements.filterSektor.value.trim();
    const statusFilter = elements.filterStatus.value.trim();

    let tampilkan = 0;
    let perTab = { belum: 0, pagi: 0, malam: 0, lengkap: 0 };

    // Reset tab active
    elements.tabBelum.classList.remove('bg-indigo-50', 'dark:bg-indigo-500/10', 'border-indigo-500', 'dark:border-indigo-500/10');
    elements.tabPagi.classList.remove('bg-emerald-50', 'dark:bg-emerald-500/10', 'border-emerald-500', 'dark:border-emerald-500/10');
    elements.tabMalam.classList.remove('bg-violet-50', 'dark:bg-violet-500/10', 'border-violet-500', 'dark:border-violet-500/10');
    elements.tabLengkap.classList.remove('bg-amber-50', 'dark:bg-amber-500/10', 'border-amber-500', 'dark:border-amber-500/10');

    stateSektor.dataRelawan.forEach(r => {
        // Filter sektor
        const sektorCocok = sektorFilter === '' || r.sektor === sektorFilter || r.sektor === 'SEMUA SEKTOR';

        // Filter pencarian
        const namaCocok = (r.nama + ' ' + r.nip + ' ' + (r.jabatan || '')).toLowerCase().includes(cari);
        if (!namaCocok) return; // Lewati jika tidak cocok cari

        // Filter sektornya lanjut jika tidak sesuai
        if (!sektorCocok) return;

        // Tentukan kategori berdasarkan status absen
        const { pagi, malam } = r.absen;
        let kategori;

        if (pagi && malam) {
            kategori = 'lengkap';
        } else if (pagi) {
            kategori = 'pagi';
        } else if (malam) {
            kategori = 'malam';
        } else {
            kategori = 'belum';
        }

        // Filter berdasarkan tab yang dipilih
        if (statusFilter !== 'all' && kategori !== statusFilter) {
            return; // Lewati baris ini karena tidak cocok filter status
        }

        tampilkan++;
        perTab[kategori]++;

        // Buat card relawan
        const card = buatCardRelawan(r, kategori);

        // Masukkan ke grid
        const grid = elements.gridSektor;
        const existing = grid.querySelector(`[data-nip="${r.nip}"]`);
        if (existing) {
            existing.replaceWith(card);
        } else {
            grid.appendChild(card);
        }
    });

    // Update jumlah total
    elements.jumlahTotal.textContent = tampilkan;

    // Update tab badges
    elements.badgeBelum.textContent = perTab.belum;
    elements.badgePagi.textContent = perTab.pagi;
    elements.badgeMalam.textContent = perTab.malam;
    elements.badgeLengkap.textContent = perTab.lengkap;

    // Update tab active states
    elements.tabBelum.dataset.tab === 'belum' && updateTabActive('belum', perTab.belum);
    elements.tabPagi.dataset.tab === 'pagi' && updateTabActive('pagi', perTab.pagi);
    elements.tabMalam.dataset.tab === 'malam' && updateTabActive('malam', perTab.malam);
    elements.tabLengkap.dataset.tab === 'lengkap' && updateTabActive('lengkap', perTab.lengkap);
}

// Buat card relawan HTML
function buatCardRelawan(relawan, kategori) {
    const { nip, nama, jabatan, sektor, instansi, absen } = relawan;
    const { bg: bgTab, teks: teksTab, border: borderTab } = TAB_WARNA[kategori];
    const statusPagi = absen.pagi ? `Sudah Masuk Pagi (${formatJam(absen.timestamp)})` : 'Masuk Pagi';
    const statusMalam = absen.malam ? `Sudah Masuk Malam (${formatJam(absen.timestamp)})` : 'Masuk Malam';

    // Warna tombol berdasarkan kategori
    const btnPagiBg = kategori === 'pagi' || kategori === 'lengkap' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-600';
    const btnMalamBg = kategori === 'malam' || kategori === 'lengkap' ? 'bg-violet-600 hover:bg-violet-700' : 'bg-violet-100 hover:bg-violet-200 text-violet-600';

    // Determin tombol status jika sudah absen
    let btnPagiHtml = `<button class="data-control ${btnPagiBg} rounded-xl py-1.5 px-3 text-sm font-medium transition-colors flex items-center gap-1 w-24" ${absen.pagi ? 'disabled' : ''} onclick="catatAbsen('${nip}', 'pagi')">`;
    btnPagiHtml += absen.pagi ? `<span class="font-medium text-emerald-600 dark:text-emerald-400">Sudah Masuk Pagi</span>` : 'Masuk Pagi';

    let btnMalamHtml = `<button class="data-control ${btnMalamBg} rounded-xl py-1.5 px-3 text-sm font-medium transition-colors flex items-center gap-1 w-24" ${absen.malam ? 'disabled' : ''} onclick="catatAbsen('${nip}', 'malam')">`;
    btnMalamHtml += absen.malam ? `<span class="font-medium text-violet-600 dark:text-violet-400">Sudah Masuk Malam</span>` : 'Masuk Malam';

    const warnaAktif = TAB_WARNA[kategori];
    const warnaClass = kategori === 'belum' ? 'text-slate-500' : kategori === 'pagi' ? 'text-emerald-600' : kategori === 'malam' ? 'text-violet-600' : 'text-amber-600';

    return `
    <div class="group data-[state=selected]:bg-indigo-50 border rounded-xl p-3 shadow-sm transition-all duration-200 cursor-pointer ${kategori === 'belum' ? 'border-transparent' : `border-${borderTab}-500 dark:border-${borderTab}-400`}" data-nip="${nip}">
        <!-- Avatar + Info -->
        <div class="flex items-center gap-3 mb-3">
            <!-- Avatar kotak -->
            <div class="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" id="avatarWarna">
                <i class="fa-solid fa-user-ninja"></i>
            </div>
            <div class="flex-1 min-w-0">
                <p class="text-sm font-medium text-slate-800 dark:text-slate-100 line-clamp-1">${escapeHtml(nama)}</p>
                <p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(nip)}</p>
            </div>
        </div>

        <!-- Detail tugas -->
        <p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">${escapeHtml(sektor)} — ${escapeHtml(instansi)}</p>

        <!-- Tombol absensi -->
        <div class="flex gap-2 mt-3">
            ${btnPagiHtml}
            ${btnMalamHtml}
        </div>

        <!-- Status ringkas -->
        <p class="text-caption text-xs text-slate-400 dark:text-slate-500 mt-1 line-clamp-1">
            ${statusPagi} | ${statusMalam}
        </p>
    </div>
    `;
}

// Format jam HH:MM dari timestamp ISO
function formatJam(iso) {
    if (!iso) return '-';
    try {
        const d = new Date(iso);
        return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    } catch (e) {
        return iso;
    }
}

// Catat absen (pagi atau malam) via RPC
async function catatAbsen(nip, tipe) {
    const tanggal = stateSektor.tanggal || tanggalHariIni();

    if (!tanggal) {
        showToast('Pilih tanggal terlebih dahulu', 'error');
        return;
    }

    // Cek apakah sudah absen di tanggal ini (anti-ganda)
    const sudahPunya = stateSektor.absenMap.get(nip);
    if (sudahPunya) {
        if (tipe === 'pagi' && sudahPunya.pagi) {
            showToast('Relawan sudah absen pagi pada tanggal ini', 'warning');
            return;
        }
        if (tipe === 'malam' && sudahPunya.malam) {
            showToast('Relawan sudah absen malam pada tanggal ini', 'warning');
            return;
        }
    }

    // Kirim ke Supabase RPC
    const res = await supabaseRpc('simpan_absensi_relawan', {
        p_nip: nip,
        p_tanggal: tanggal,
        p_tipe: tipe // 'pagi' atau 'malam'
    });

    if (res.status === 'success') {
        // Update state lokal
        if (stateSektor.absenMap.has(nip)) {
            if (tipe === 'pagi') stateSektor.absenMap.get(nip).pagi = true;
            if (tipe === 'malam') stateSektor.absenMap.get(nip).malam = true;
            stateSektor.absenMap.get(nip).timestamp = res.data?.timestamp || new Date().toISOString();
        } else {
            stateSektor.absenMap.set(nip, { pagi: tipe === 'pagi', malam: tipe === 'malam', timestamp: res.data?.timestamp || new Date().toISOString() });
        }

        showToast(`Absen ${tipe === 'pagi' ? 'pagi' : 'malam'} berhasil disimpan`, 'success');
        filterAndRender(); // Refresh tampilan
    } else {
        showToast(res.message || 'Gagal menyimpan absen', 'error');
    }
}

// Filter real-time saat input berubah
function quickFilter() {
    const debounce = setTimeout(() => {
        filterAndRender();
    }, 300);
}

// Filter berdasarkan sektor (dipanggil dari HTML onchange)
function filterSektor() {
    filterAndRender();
}

// Escape HTML
function escapeHtml(text) {
    if (text == null) return '';
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Toast notifikasi
function showToast(pesan, jenis = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const warna = jenis === 'success' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700';
    const toast = document.createElement('div');
    toast.className = `p-3 rounded-md text-sm ${warna}`;
    toast.textContent = pesan;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// Fungsi bantuan: ambil hari ini dalam format YYYY-MM-DD
function tanggalHariIni() {
    const d = new Date();
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().split('T')[0];
}

// Inisialisasi saat load
document.addEventListener('DOMContentLoaded', () => {
    // Set default tanggal hari ini
    const hariIni = tanggalHariIni();
    if (elements.filterTanggal) elements.filterTanggal.value = hariIni;

    // Muat data awal
    muatDataSektor();

    // Event listeners
    if (elements.filterTanggal) elements.filterTanggal.addEventListener('change', filterAndRender);
    if (elements.cariRelawan) elements.cariRelawan.addEventListener('input', quickFilter);
    if (elements.filterSektor) elements.filterSektor.addEventListener('change', filterAndRender);
    if (elements.filterStatus) elements.filterStatus.addEventListener('change', filterAndRender);

    // Tab click handlers
    elements.tabBelum.addEventListener('click', () => {
        elements.tabBelum.classList.add('bg-indigo-50', 'dark:bg-indigo-500/10', 'border-indigo-500', 'dark:border-indigo-500/10');
        elements.tabPagi.classList.remove('bg-emerald-50', 'dark:bg-emerald-500/10', 'border-emerald-500', 'dark:border-emerald-500/10');
        elements.tabMalam.classList.remove('bg-violet-50', 'dark:bg-violet-500/10', 'border-violet-500', 'dark:border-violet-500/10');
        elements.tabLengkap.classList.remove('bg-amber-50', 'dark:bg-amber-500/10', 'border-amber-500', 'dark:border-amber-500/10');
        filterAndRender();
    });

    elements.tabPagi.addEventListener('click', () => {
        elements.tabPagi.classList.add('bg-emerald-50', 'dark:bg-emerald-500/10', 'border-emerald-500', 'dark:border-emerald-500/10');
        elements.tabBelum.classList.remove('bg-indigo-50', 'dark:bg-indigo-500/10', 'border-indigo-500', 'dark:border-indigo-500/10');
        elements.tabMalam.classList.remove('bg-violet-50', 'dark:bg-violet-500/10', 'border-violet-500', 'dark:border-violet-500/10');
        elements.tabLengkap.classList.remove('bg-amber-50', 'dark:bg-amber-500/10', 'border-amber-500', 'dark:border-amber-500/10');
        filterAndRender();
    });

    elements.tabMalam.addEventListener('click', () => {
        elements.tabMalam.classList.add('bg-violet-50', 'dark:bg-violet-500/10', 'border-violet-500', 'dark:border-violet-500/10');
        elements.tabPagi.classList.remove('bg-emerald-50', 'dark:bg-emerald-500/10', 'border-emerald-500', 'dark:border-emerald-500/10');
        elements.tabBelum.classList.remove('bg-indigo-50', 'dark:bg-indigo-500/10', 'border-indigo-500', 'dark:border-indigo-500/10');
        elements.tabLengkap.classList.remove('bg-amber-50', 'dark:bg-amber-500/10', 'border-amber-500', 'dark:border-amber-500/10');
        filterAndRender();
    });

    elements.tabLengkap.addEventListener('click', () => {
        elements.tabLengkap.classList.add('bg-amber-50', 'dark:bg-amber-500/10', 'border-amber-500', 'dark:border-amber-500/10');
        elements.tabPagi.classList.remove('bg-emerald-50', 'dark:bg-emerald-500/10', 'border-emerald-500', 'dark:border-emerald-500/10');
        elements.tabMalam.classList.remove('bg-violet-50', 'dark:bg-violet-500/10', 'border-violet-500', 'dark:border-violet-500/10');
        elements.tabBelum.classList.remove('bg-indigo-50', 'dark:bg-indigo-500/10', 'border-indigo-500', 'dark:border-indigo-500/10');
        filterAndRender();
    });
});

// Export fungsi global untuk onclick di HTML
window.catatAbsen = catatAbsen;
window.filterAndRender = filterAndRender;

// ==========================================
// Helper: Supabase RPC calls
// ==========================================

/**
 * Panggil RPC dengan nama dan params
 * @param {string} nama - nama fungsi RPC di Supabase
 * @param {object} params - parameter yang dikirim
 * @returns {Promise} hasil dari supabase
 */
window.supabaseRpc = async function(nama, params = {}) {
    // Implementasi berdasarkan supabase-config.js project
    // Biasanya: supabase.from('nama_tabel').rpc('nama_fungsi', params)
    // Return { status: 'success', data: ... } atau { status: 'error', message: ... }
    try {
        const { supabase } = window;
        if (!supabase) {
            return { status: 'error', message: 'Supabase not initialized' };
        }
        const { data, error } = await supabase.from('absen_relawan').rpc(nama, params);
        if (error) throw error;
        return { status: 'success', data };
    } catch (e) {
        console.error(`RPC ${nama} error:`, e);
        return { status: 'error', message: e.message || 'Unknown RPC error' };
    }
};

// Helper: supabaseFetch umum
window.supabaseFetch = async function(query, method = 'SELECT') {
    // Implementasi dasar - sesuaikan dengan konfigurasi project
    // Biasanya: supabase.from('table').select(query)[method.toLowerCase()]()
    try {
        const { supabase } = window;
        if (!supabase) return { status: 'error', message: 'Supabase not initialized' };
        
        let builder = supabase.from(query).select(method);
        // Jika query berisi nama tabel lengkap, gunakan langsung
        if (query.includes('.')) {
            // format: schema.tabel
            const parts = query.split('.');
            if (parts.length === 2) {
                builder = supabase.from(parts[1]).select(parts[0]);
            }
        }
        
        const { data, error } = await builder;
        if (error) throw error;
        return { status: 'success', data };
    } catch (e) {
        console.error('supabaseFetch error:', e);
        return { status: 'error', message: e.message || 'Unknown fetch error' };
    }
};
