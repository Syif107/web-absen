// ==========================================
// GAJI & BAROKAHAN (Tahap 7) - Frontend Mockup
// ==========================================

let dataGaji = [];

const gajiMockup = [
    { nip: '1234567893', nama: 'Dewi Sartika', proyek: 'Proyek A', hariKerja: 20, totalJam: 160, nominal: 2000000, statusBayar: 'belum', bulan: '2026-11' },
    { nip: '1234567898', nama: 'Indah Lestari', proyek: 'Proyek B', hariKerja: 18, totalJam: 144, nominal: 1800000, statusBayar: 'sudah', bulan: '2026-11' },
];

function inisialisasiGaji() {
    dataGaji = [...gajiMockup];
    isiSelectRelawanGaji();
    segarkanTabelGaji();
    hitungStatistikGaji();
}

function isiSelectRelawanGaji() {
    const select = document.getElementById('pilihRelawanGaji');
    const unik = [...new Set(relawanTetap.map(r => r.nip))];
    select.innerHTML = '<option value="">-- Pilih Relawan Tetap --</option>' +
        unik.map(nip => {
            const r = relawanTetap.find(x => x.nip === nip);
            return r ? `<option value="${r.nip}">${r.nama} (${r.proyek})</option>` : '';
        }).join('');
}

function segarkanTabelGaji() {
    const tbody = document.getElementById('tabelGaji');
    const filterBulan = document.getElementById('filterBulanGaji').value;

    let filtered = dataGaji;
    if (filterBulan !== 'semua') filtered = dataGaji.filter(g => g.bulan === filterBulan);

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="px-6 py-8 text-center text-slate-400">Belum ada data gaji.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(g => {
        const statusClass = g.statusBayar === 'sudah' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700';
        const nominalFormat = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(g.nominal);
        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium">${g.nip}</td>
                <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium">${escapeHtml(g.nama)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(g.proyek)}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${g.hariKerja}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${g.totalJam} jam</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300 font-medium">${nominalFormat}</td>
                <td class="px-6 py-3 text-center"><span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-slate-200 ${statusClass}">${g.statusBayar.toUpperCase()}</span></td>
                <td class="px-6 py-3 text-center">
                    <button onclick="toggleStatusBayar('${g.nip}', '${g.bulan}')" class="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">${g.statusBayar === 'sudah' ? 'Tandai Belum' : 'Tandai Lunas'}</button>
                </td>
            </tr>
        `;
    }).join('');
}

function hitungStatistikGaji() {
    const filterBulan = document.getElementById('filterBulanGaji').value;
    let filtered = dataGaji;
    if (filterBulan !== 'semua') filtered = dataGaji.filter(g => g.bulan === filterBulan);

    const totalPengeluaran = filtered.reduce((sum, g) => sum + g.nominal, 0);
    const sudahBayar = filtered.filter(g => g.statusBayar === 'sudah').length;
    const belumBayar = filtered.filter(g => g.statusBayar === 'belum').length;

    document.getElementById('statTotalGaji').textContent = [...new Set(filtered.map(g => g.nip))].length;
    document.getElementById('statTotalPengeluaran').textContent = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(totalPengeluaran);
    document.getElementById('statSudahBayar').textContent = sudahBayar;
    document.getElementById('statBelumBayar').textContent = belumBayar;
}

function simpanGajiBarokahan() {
    const nip = document.getElementById('pilihRelawanGaji').value;
    const bulan = document.getElementById('bulanGaji').value;
    const nominal = parseInt(document.getElementById('nominalGaji').value) || 0;

    if (!nip || !bulan || !nominal) {
        showToast('Isi semua field terlebih dahulu', 'error');
        return;
    }

    const r = relawanTetap.find(x => x.nip === nip);
    if (!r) {
        showToast('Relawan tidak ditemukan', 'error');
        return;
    }

    dataGaji = dataGaji.filter(g => !(g.nip === nip && g.bulan === bulan));
    dataGaji.push({
        nip, nama: r.nama, proyek: r.proyek, hariKerja: 0, totalJam: 0, nominal, statusBayar: 'belum', bulan
    });

    segarkanTabelGaji();
    hitungStatistikGaji();
    document.getElementById('pilihRelawanGaji').value = '';
    document.getElementById('nominalGaji').value = '';
    showToast('Gaji ${r.nama} bulan ${bulan} disimpan', 'success');
}

function toggleStatusBayar(nip, bulan) {
    const g = dataGaji.find(x => x.nip === nip && x.bulan === bulan);
    if (!g) return;
    g.statusBayar = g.statusBayar === 'sudah' ? 'belum' : 'sudah';
    segarkanTabelGaji();
    hitungStatistikGaji();
    showToast('Status pembayaran diubah menjadi ${g.statusBayar.toUpperCase()}', 'success');
}

function escapeHtml(teks) {
    if (!teks) return '';
    return String(teks)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', () => {
    inisialisasiGaji();
});