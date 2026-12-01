// ==========================================
// KLASIFIKASI RELAWAN (Tahap 3) - Frontend Mockup
// ==========================================

let dataRelawan = [];
let pilihanTerpilih = new Set();

// Data simulasi (diganti dengan data dari database setelah migrasi SQL dijalankan)
const dataMockup = [
    { nip: '1234567890', nama: 'Ahmad Fauzi', organisasi: 'PMI Kab. Bogor', daerah: 'Bogor', status: null },
    { nip: '1234567891', nama: 'Siti Nurhaliza', organisasi: 'BNPB', daerah: 'Jakarta', status: 'temporer' },
    { nip: '1234567892', nama: 'Budi Santoso', organisasi: 'PMI Kab. Bandung', daerah: 'Bandung', status: null },
    { nip: '1234567893', nama: 'Dewi Sartika', organisasi: 'Baznas', daerah: 'Jakarta', status: 'tetap' },
    { nip: '1234567894', nama: 'Eka Putra', organisasi: 'PMI Kab. Cianjur', daerah: 'Cianjur', status: null },
    { nip: '1234567895', nama: 'Fajar Hidayat', organisasi: 'BPBD', daerah: 'Depok', status: 'temporer' },
    { nip: '1234567896', nama: 'Gita Permata', organisasi: 'PMI Kab. Bekasi', daerah: 'Bekasi', status: null },
    { nip: '1234567897', nama: 'Hendra Wijaya', organisasi: 'PMI Kota Bogor', daerah: 'Bogor', status: null },
    { nip: '1234567898', nama: 'Indah Lestari', organisasi: 'BNPB', daerah: 'Jakarta', status: 'tetap' },
    { nip: '1234567899', nama: 'Joko Priyanto', organisasi: 'PMI Kab. Bogor', daerah: 'Bogor', status: null },
];

function inisialisasiKlasifikasi() {
    dataRelawan = [...dataMockup];
    renderTabelKlasifikasi();
    hitungStatistik();
}

function renderTabelKlasifikasi() {
    const tbody = document.getElementById('tabelKlasifikasi');
    const infoKosong = document.getElementById('infoKosong');
    const filter = document.getElementById('filterStatusKlasifikasi').value;

    let filtered = dataRelawan;
    if (filter === 'belum') filtered = dataRelawan.filter(r => !r.status);
    if (filter === 'tetap') filtered = dataRelawan.filter(r => r.status === 'tetap');
    if (filter === 'temporer') filtered = dataRelawan.filter(r => r.status === 'temporer');

    if (filtered.length === 0) {
        tbody.innerHTML = '';
        infoKosong.classList.remove('hidden');
        return;
    }
    infoKosong.classList.add('hidden');

    tbody.innerHTML = filtered.map(r => {
        const statusLabel = r.status === 'tetap' ? 'TETAP' : r.status === 'temporer' ? 'TEMPORER' : '-';
        const statusClass = r.status === 'tetap' ? 'bg-emerald-100 text-emerald-700' : r.status === 'temporer' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600';
        const terpilih = pilihanTerpilih.has(r.nip) ? 'bg-indigo-50 dark:bg-indigo-900/30 ring-2 ring-indigo-200 dark:ring-indigo-500' : '';
        return `
            <tr class="${terpilih} hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium"><input type="checkbox" onchange="togglePilihan('${r.nip}')" class="accent-indigo-600 mr-2">${r.nip}</td>
                <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium">${escapeHtml(r.nama)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(r.organisasi)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(r.daerah)}</td>
                <td class="px-6 py-3 text-center">
                    <span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-slate-200 ${statusClass}">${statusLabel}</span>
                </td>
                <td class="px-6 py-3 text-center">
                    <button onclick="klasifikasiTunggal('${r.nip}', 'tetap')" class="text-xs bg-emerald-50 text-emerald-700 hover:bg-emerald-200 px-2 py-1 rounded-md border border-emerald-200 transition-colors">Tetap</button>
                    <button onclick="klasifikasiTunggal('${r.nip}', 'temporer')" class="text-xs bg-amber-50 text-amber-700 hover:bg-amber-200 px-2 py-1 rounded-md border border-amber-200 transition-colors ml-1">Temporer</button>
                </td>
            </tr>
        `;
    }).join('');
}

function togglePilihan(nip) {
    if (pilihanTerpilih.has(nip)) pilihanTerpilih.delete(nip);
    else pilihanTerpilih.add(nip);
    renderTabelKlasifikasi();
}

function togglePilihSemuaKlasifikasi() {
    const cb = document.getElementById('pilihSemuaKlasifikasi');
    const filter = document.getElementById('filterStatusKlasifikasi').value;
    let filtered = dataRelawan;
    if (filter === 'belum') filtered = dataRelawan.filter(r => !r.status);
    if (filter === 'tetap') filtered = dataRelawan.filter(r => r.status === 'tetap');
    if (filter === 'temporer') filtered = dataRelawan.filter(r => r.status === 'temporer');

    if (cb.checked) {
        filtered.forEach(r => pilihanTerpilih.add(r.nip));
    } else {
        filtered.forEach(r => pilihanTerpilih.delete(r.nip));
    }
    renderTabelKlasifikasi();
}

function bukaModalBulkKlasifikasi() {
    if (pilihanTerpilih.size === 0) {
        showToast('Pilih minimal satu relawan terlebih dahulu', 'error');
        return;
    }
    const container = document.getElementById('daftarPilihanKlasifikasi');
    container.innerHTML = Array.from(pilihanTerpilih).map(nip => {
        const r = dataRelawan.find(d => d.nip === nip);
        return `<div class="flex items-center justify-between p-2 bg-slate-50 dark:bg-slate-700/30 rounded-lg border border-slate-200 dark:border-slate-600">
            <span class="text-sm font-medium text-slate-700 dark:text-slate-200">${escapeHtml(r.nama)}</span>
            <span class="text-xs text-slate-500 dark:text-slate-400">${r.nip}</span>
        </div>`;
    }).join('');
    document.getElementById('modalBulkKlasifikasi').classList.remove('hidden');
}

function tutupModalBulkKlasifikasi() {
    document.getElementById('modalBulkKlasifikasi').classList.add('hidden');
    pilihanTerpilih.clear();
    document.getElementById('pilihSemuaKlasifikasi').checked = false;
    renderTabelKlasifikasi();
}

function klasifikasiTunggal(nip, status) {
    const r = dataRelawan.find(d => d.nip === nip);
    if (!r) return;
    r.status = status;
    if (status === 'tetap') {
        r.tglMulai = new Date().toISOString().split('T')[0];
    }
    renderTabelKlasifikasi();
    hitungStatistik();
    showToast(`${r.nama} diubah menjadi ${status.toUpperCase()}`, 'success');
}

function simpanKlasifikasiMassal() {
    const selectedRadios = document.getElementsByName('statusBulk');
    let statusDipilih = '';
    selectedRadios.forEach(r => { if (r.checked) statusDipilih = r.value; });

    if (!statusDipilih) {
        showToast('Pilih status relawan terlebih dahulu', 'error');
        return;
    }

    const tglMulai = document.getElementById('tglMulaiTugasBulk').value;
    const pjProyek = document.getElementById('pjProyekBulk').value;

    if (statusDipilih === 'tetap' && (!tglMulai || !pjProyek)) {
        showToast('Untuk Relawan Tetap, Tanggal Mulai dan PJ Proyek wajib diisi', 'error');
        return;
    }

    Array.from(pilihanTerpilih).forEach(nip => {
        const r = dataRelawan.find(d => d.nip === nip);
        if (r) {
            r.status = statusDipilih;
            if (statusDipilih === 'tetap') {
                r.tglMulai = tglMulai;
                r.pjProyek = pjProyek;
            }
        }
    });

    tutupModalBulkKlasifikasi();
    renderTabelKlasifikasi();
    hitungStatistik();
    showToast(`${pilihanTerpilih.size} relawan diubah menjadi ${statusDipilih.toUpperCase()}`, 'success');
}

function terapkanFilterKlasifikasi() {
    pilihanTerpilih.clear();
    document.getElementById('pilihSemuaKlasifikasi').checked = false;
    renderTabelKlasifikasi();
}

function hitungStatistik() {
    const total = dataRelawan.length;
    const sudah = dataRelawan.filter(r => r.status).length;
    const belum = total - sudah;
    document.getElementById('statTotal').textContent = total;
    document.getElementById('statKlasifikasi').textContent = sudah;
    document.getElementById('statBelum').textContent = belum;
}

function segarkanData() {
    showToast('Data direfresh (mockup)', 'info');
}

// Radio change listener untuk menampilkan field tambahan Tetap
document.addEventListener('DOMContentLoaded', () => {
    const radios = document.getElementsByName('statusBulk');
    const fieldTambahan = document.getElementById('fieldTambahanTetap');
    radios.forEach(r => {
        r.addEventListener('change', () => {
            fieldTambahan.classList.toggle('hidden', r.value !== 'tetap');
        });
    });
    inisialisasiKlasifikasi();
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