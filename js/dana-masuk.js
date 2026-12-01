// ==========================================
// DANA MASUK (Tahap 8) - Frontend Mockup
// ==========================================

let dataDana = [];

const danaMockup = [
    { tanggal: '2026-11-25', sumber: 'donasi', jenis: 'Donasi Umum', nominal: 500000, metode: 'transfer', keterangan: 'Donasi dari individu', catatVia: 'web' },
    { tanggal: '2026-11-26', sumber: 'bantuan_sosial', jenis: 'Bantuan Sosial', nominal: 2000000, metode: 'transfer', keterangan: 'Bantuan dari yayasan', catatVia: 'bot_telegram' },
    { tanggal: '2026-11-27', sumber: 'sponsor', jenis: 'Sponsor', nominal: 10000000, metode: 'transfer', keterangan: 'Sponsor kegiatan', catatVia: 'web' },
];

function inisialisasiDana() {
    dataDana = [...danaMockup];
    segarkanTabelDana();
    hitungStatistikDana();
    document.getElementById('tglDana').value = new Date().toISOString().split('T')[0];
}

function segarkanTabelDana() {
    const tbody = document.getElementById('tabelDanaMasuk');
    const sorted = [...dataDana].sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));

    if (sorted.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="px-6 py-8 text-center text-slate-400">Belum ada data dana masuk.</td></tr>';
        return;
    }

    tbody.innerHTML = sorted.map(d => {
        const nominalFormat = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(d.nominal);
        const viaClass = d.catatVia === 'bot_telegram' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300';
        const viaIcon = d.catatVia === 'bot_telegram' ? '<i class="fa-brands fa-telegram"></i> Bot Telegram' : '<i class="fa-solid fa-desktop"></i> Web';
        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium">${d.tanggal}</td>
                <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium capitalize">${escapeHtml(d.sumber)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(d.jenis)}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300 font-medium">${nominalFormat}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300 capitalize">${escapeHtml(d.metode)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 text-sm">${escapeHtml(d.keterangan || '-')}</td>
                <td class="px-6 py-3 text-center ${viaClass}">${viaIcon}</td>
            </tr>
        `;
    }).join('');
}

function hitungStatistikDana() {
    const total = dataDana.reduce((sum, d) => sum + d.nominal, 0);
    const today = new Date().toISOString().split('T')[0];
    const bulanIni = dataDana.filter(d => d.tanggal.startsWith(today.substring(0, 7)));

    document.getElementById('statTotalDana').textContent = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(total);
    document.getElementById('statJumlahTransaksi').textContent = dataDana.length;
    document.getElementById('statDanaBulanIni').textContent = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(bulanIni.reduce((sum, d) => sum + d.nominal, 0));
    document.getElementById('statRataRata').textContent = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(dataDana.length > 0 ? total / dataDana.length : 0);
}

function simpanDanaMasuk() {
    const tanggal = document.getElementById('tglDana').value;
    const sumber = document.getElementById('sumberDana').value;
    const nominal = parseInt(document.getElementById('nominalDana').value) || 0;
    const metode = document.getElementById('metodeDana').value;
    const keterangan = document.getElementById('keteranganDana').value;

    if (!tanggal || !nominal) {
        showToast('Isi tanggal dan nominal terlebih dahulu', 'error');
        return;
    }

    const jenisMap = {
        'donasi': 'Donasi Umum',
        'bantuan_sosial': 'Bantuan Sosial',
        'sponsor': 'Sponsor',
        'lainnya': 'Lainnya'
    };

    dataDana.push({
        tanggal, sumber, jenis: jenisMap[sumber], nominal, metode, keterangan, catatVia: 'web'
    });

    segarkanTabelDana();
    hitungStatistikDana();
    document.getElementById('nominalDana').value = '';
    document.getElementById('keteranganDana').value = '';
    showToast('Dana masuk sebesar Rp ' + nominal.toLocaleString('id-ID') + ' dicatat', 'success');
}

document.addEventListener('DOMContentLoaded', () => {
    inisialisasiDana();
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