// ==========================================
// ABSENSI RELAWAN TEMPORER (Tahap 5) - Frontend Mockup
// ==========================================

let relawanTemporer = [];
let absenTemporer = [];

const dataMockupTemporer = [
    { nip: '1234567891', nama: 'Siti Nurhaliza', organisasi: 'BNPB' },
    { nip: '1234567895', nama: 'Fajar Hidayat', organisasi: 'BPBD' },
];

const absenMockupTemporer = [
    { nip: '1234567891', nama: 'Siti Nurhaliza', tanggal: new Date().toISOString().split('T')[0], status: 'hadir', keterangan: 'Mendukung logistik' },
    { nip: '1234567895', nama: 'Fajar Hidayat', tanggal: new Date().toISOString().split('T')[0], status: 'izin', keterangan: 'Izin sakit' },
];

function inisialisasiAbsenTemporer() {
    relawanTemporer = [...dataMockupTemporer];
    absenTemporer = [...absenMockupTemporer];
    isiSelectRelawan();
    segarkanTabelAbsenTemporer();
    hitungStatistikTemporer();
    document.getElementById('tglAbsenTemporer').value = new Date().toISOString().split('T')[0];
}

function isiSelectRelawan() {
    const select = document.getElementById('pilihRelawanTemporer');
    select.innerHTML = '<option value="">-- Pilih Relawan Temporer --</option>' +
        relawanTemporer.map(r => `<option value="${r.nip}">${r.nama} (${r.organisasi})</option>`).join('');
}

function segarkanTabelAbsenTemporer() {
    const tbody = document.getElementById('tabelAbsenTemporer');

    const filtered = [...absenTemporer].sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="px-6 py-8 text-center text-slate-400">Belum ada data absensi.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(a => {
        const statusClass = a.status === 'hadir' ? 'bg-emerald-100 text-emerald-700' : a.status === 'izin' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700';
        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium">${a.nip}</td>
                <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium">${escapeHtml(a.nama)}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${a.tanggal}</td>
                <td class="px-6 py-3 text-center"><span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-slate-200 ${statusClass}">${a.status.toUpperCase()}</span></td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 text-sm">${escapeHtml(a.keterangan || '-')}</td>
                <td class="px-6 py-3 text-center">
                    <button onclick="editAbsenTemporer('${a.nip}', '${a.tanggal}')" class="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">Ubah</button>
                </td>
            </tr>
        `;
    }).join('');
}

function hitungStatistikTemporer() {
    const today = new Date().toISOString().split('T')[0];
    const hariIni = absenTemporer.filter(a => a.tanggal === today);
    const hadir = hariIni.filter(a => a.status === 'hadir').length;

    document.getElementById('statTotalTemporer').textContent = relawanTemporer.length;
    document.getElementById('statHadirTemporer').textContent = hadir;
    document.getElementById('statTotalKehadiran').textContent = absenTemporer.length;
    document.getElementById('statHariAktif').textContent = new Set(absenTemporer.map(a => a.tanggal)).size;
}

function simpanAbsenTemporer() {
    const nip = document.getElementById('pilihRelawanTemporer').value;
    const tanggal = document.getElementById('tglAbsenTemporer').value;
    const status = document.getElementById('statusAbsenTemporer').value;

    if (!nip || !tanggal) {
        showToast('Pilih relawan dan tanggal terlebih dahulu', 'error');
        return;
    }

    const r = relawanTemporer.find(x => x.nip === nip);
    if (!r) {
        showToast('Relawan tidak ditemukan', 'error');
        return;
    }

    absenTemporer = absenTemporer.filter(a => !(a.nip === nip && a.tanggal === tanggal));

    absenTemporer.push({
        nip, nama: r.nama, tanggal, status, keterangan: ''
    });

    segarkanTabelAbsenTemporer();
    hitungStatistikTemporer();
    document.getElementById('pilihRelawanTemporer').value = '';
    showToast('Absensi ${r.nama} tanggal ${tanggal} disimpan', 'success');
}

function editAbsenTemporer(nip, tanggal) {
    const a = absenTemporer.find(x => x.nip === nip && x.tanggal === tanggal);
    if (!a) return;
    document.getElementById('pilihRelawanTemporer').value = nip;
    document.getElementById('tglAbsenTemporer').value = tanggal;
    document.getElementById('statusAbsenTemporer').value = a.status;
    showToast('Silakan ubah status lalu klik Simpan', 'info');
}

document.addEventListener('DOMContentLoaded', () => {
    inisialisasiAbsenTemporer();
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