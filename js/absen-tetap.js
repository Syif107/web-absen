// ==========================================
// ABSENSI RELAWAN TETAP (Tahap 4) - Frontend Mockup
// ==========================================

let relawanTetap = [];
let absenTetap = [];

const dataMockupTetap = [
    { nip: '1234567893', nama: 'Dewi Sartika', proyek: 'Proyek A', tglMulai: '2026-01-15', pj: 'PJ Proyek A' },
    { nip: '1234567898', nama: 'Indah Lestari', proyek: 'Proyek B', tglMulai: '2026-02-01', pj: 'PJ Proyek B' },
];

const absenMockup = [
    { nip: '1234567893', nama: 'Dewi Sartika', proyek: 'Proyek A', tanggal: new Date().toISOString().split('T')[0], status: 'hadir', jamMasuk: '07:30', jamKeluar: '16:00' },
    { nip: '1234567898', nama: 'Indah Lestari', proyek: 'Proyek B', tanggal: new Date().toISOString().split('T')[0], status: 'izin', jamMasuk: '-', jamKeluar: '-' },
];

function inisialisasiAbsenTetap() {
    relawanTetap = [...dataMockupTetap];
    absenTetap = [...absenMockup];
    isiSelectRelawan();
    segarkanTabelAbsenTetap();
    hitungStatistikTetap();
    document.getElementById('tglAbsenTetap').value = new Date().toISOString().split('T')[0];
}

function isiSelectRelawan() {
    const select = document.getElementById('pilihRelawanTetap');
    select.innerHTML = '<option value="">-- Pilih Relawan Tetap --</option>' +
        relawanTetap.map(r => `<option value="${r.nip}">${r.nama} (${r.proyek})</option>`).join('');
}

function segarkanTabelAbsenTetap() {
    const tbody = document.getElementById('tabelAbsenTetap');
    const filterProyek = document.getElementById('filterProyekTetap').value;

    let filtered = absenTetap;
    if (filterProyek) filtered = absenTetap.filter(a => a.proyek === filterProyek);

    // Urutkan tanggal terbaru dulu
    filtered = [...filtered].sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="px-6 py-8 text-center text-slate-400">Belum ada data absensi.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(a => {
        const statusClass = a.status === 'hadir' ? 'bg-emerald-100 text-emerald-700' : a.status === 'izin' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700';
        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium">${a.nip}</td>
                <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium">${escapeHtml(a.nama)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(a.proyek)}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${a.tanggal}</td>
                <td class="px-6 py-3 text-center"><span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-slate-200 ${statusClass}">${a.status.toUpperCase()}</span></td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${a.jamMasuk}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${a.jamKeluar}</td>
                <td class="px-6 py-3 text-center">
                    <button onclick="editAbsenTetap('${a.nip}', '${a.tanggal}')" class="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">Ubah</button>
                </td>
            </tr>
        `;
    }).join('');
}

function hitungStatistikTetap() {
    const today = new Date().toISOString().split('T')[0];
    const hariIni = absenTetap.filter(a => a.tanggal === today);
    const hadir = hariIni.filter(a => a.status === 'hadir').length;
    const tidakHadir = hariIni.filter(a => a.status !== 'hadir').length;
    const totalJam = hariIni.reduce((sum, a) => {
        if (a.jamMasuk !== '-' && a.jamKeluar !== '-') {
            const [jm, jk] = [a.jamMasuk, a.jamKeluar].map(t => {
                const [h, m] = t.split(':').map(Number);
                return h * 60 + m;
            });
            return sum + (jk - jm);
        }
        return sum;
    }, 0);

    document.getElementById('statTotalTetap').textContent = relawanTetap.length;
    document.getElementById('statHadir').textContent = hadir;
    document.getElementById('statTidakHadir').textContent = tidakHadir;
    document.getElementById('statJam').textContent = Math.floor(totalJam / 60) + ' jam';
}

function simpanAbsenTetap() {
    const nip = document.getElementById('pilihRelawanTetap').value;
    const tanggal = document.getElementById('tglAbsenTetap').value;
    const status = document.getElementById('statusAbsenTetap').value;

    if (!nip || !tanggal) {
        showToast('Pilih relawan dan tanggal terlebih dahulu', 'error');
        return;
    }

    const r = relawanTetap.find(x => x.nip === nip);
    if (!r) {
        showToast('Relawan tidak ditemukan', 'error');
        return;
    }

    const jamMasuk = status === 'hadir' ? '07:30' : '-';
    const jamKeluar = status === 'hadir' ? '16:00' : '-';

    // Hapus duplikat tanggal yang sama untuk relawan yang sama
    absenTetap = absenTetap.filter(a => !(a.nip === nip && a.tanggal === tanggal));

    absenTetap.push({
        nip, nama: r.nama, proyek: r.proyek, tanggal, status, jamMasuk, jamKeluar
    });

    segarkanTabelAbsenTetap();
    hitungStatistikTetap();
    document.getElementById('pilihRelawanTetap').value = '';
    showToast('Absensi ${r.nama} tanggal ${tanggal} disimpan', 'success');
}

function editAbsenTetap(nip, tanggal) {
    const a = absenTetap.find(x => x.nip === nip && x.tanggal === tanggal);
    if (!a) return;
    document.getElementById('pilihRelawanTetap').value = nip;
    document.getElementById('tglAbsenTetap').value = tanggal;
    document.getElementById('statusAbsenTetap').value = a.status;
    showToast('Silakan ubah status lalu klik Simpan', 'info');
}

document.addEventListener('DOMContentLoaded', () => {
    inisialisasiAbsenTetap();
});

function escapeHtml(teks) {
    if (!teks) return '';
    return String(teks)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}