// ==========================================
// RIWAYAT ABSEN TETAP (ADMIN)
// Rekap absen relawan tetap per periode. Sumber data hanya
// absen_relawan_tetap; log kerja bakti/temporer tidak pernah ikut.
// ==========================================

const RTT_SPAN_MAKS = 93;
const rttState = { rows: [], dimuat: false, memuat: false };

const RTT_STATUS = {
    hadir: { label: 'Hadir', kelas: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' },
    izin: { label: 'Izin', kelas: 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' },
    sakit: { label: 'Sakit', kelas: 'bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400' },
    alpha: { label: 'Alpha', kelas: 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400' },
    dinas_luar: { label: 'Dinas Luar', kelas: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400' },
    setengah_hari: { label: 'Setengah Hari', kelas: 'bg-slate-200 text-slate-700 dark:bg-slate-600/40 dark:text-slate-300' }
};

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', async () => {
        aturPeriodeDefaultRiwayatTetap();
        perbaruiInfoFilterRiwayatTetap();
        await isiOpsiLokasiRiwayatTetap();
        muatRiwayatTetap();
    });
}

// ---------- Utilitas tanggal ----------
function rttHariIni() {
    const sekarang = new Date();
    return new Date(Date.UTC(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate())).toISOString().slice(0, 10);
}

function rttAwalBulan() {
    const sekarang = new Date();
    // Awal bulan berjalan; Date.UTC dipakai agar tidak bergeser satu hari.
    return new Date(Date.UTC(sekarang.getFullYear(), sekarang.getMonth(), 1)).toISOString().slice(0, 10);
}

function rttSelisihHari(dari, sampai) {
    const awal = Date.parse(`${dari}T00:00:00Z`);
    const akhir = Date.parse(`${sampai}T00:00:00Z`);
    if (!Number.isFinite(awal) || !Number.isFinite(akhir)) return NaN;
    return Math.round((akhir - awal) / 86400000);
}

function rttFormatTanggal(iso) {
    const teks = String(iso || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return '-';
    const [tahun, bulan, hari] = teks.split('-');
    const namaBulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${Number(hari)} ${namaBulan[Number(bulan) - 1]} ${tahun}`;
}

function rttFormatJam(nilai) {
    const teks = String(nilai || '').slice(0, 5);
    return /^\d{2}:\d{2}$/.test(teks) ? teks : '-';
}

function rttLabelZona(zona) {
    const bersih = String(zona || '').trim();
    if (!bersih) return '-';
    if (typeof window !== 'undefined' && window.RelawanDomain && typeof window.RelawanDomain.labelZona === 'function') {
        return window.RelawanDomain.labelZona(bersih) || bersih;
    }
    return bersih;
}

// ---------- Filter ----------
function aturPeriodeDefaultRiwayatTetap() {
    const dari = document.getElementById('rttDari');
    const sampai = document.getElementById('rttSampai');
    if (dari && !dari.value) dari.value = rttAwalBulan();
    if (sampai && !sampai.value) sampai.value = rttHariIni();
}

async function isiOpsiLokasiRiwayatTetap() {
    const select = document.getElementById('rttLokasi');
    if (!select) return;

    const daftar = new Set();
    try {
        const hasil = await supabaseFetchAll('v_daftar_proyek_absensi?select=nama_proyek&order=nama_proyek.asc');
        if (hasil.status === 'success') {
            (hasil.data || []).forEach((row) => {
                const nama = String(row.nama_proyek || '').trim();
                if (nama) daftar.add(nama);
            });
        }
    } catch (error) {
        console.warn('Daftar lokasi riwayat tetap belum dapat dimuat:', error);
    }

    select.innerHTML = '<option value="">Semua Lokasi</option>'
        + [...daftar].sort((a, b) => a.localeCompare(b, 'id'))
            .map((nama) => `<option value="${escapeAttribute(nama)}">${escapeHTML(nama)}</option>`)
            .join('');
    select.value = '';
}

function validasiPeriodeRiwayatTetap(tampilkanToast = true) {
    const dari = String(document.getElementById('rttDari')?.value || '');
    const sampai = String(document.getElementById('rttSampai')?.value || '');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dari) || !/^\d{4}-\d{2}-\d{2}$/.test(sampai)) {
        if (tampilkanToast) showToast('Tanggal awal dan akhir wajib diisi.', 'error');
        return { ok: false, pesan: 'Lengkapi tanggal awal dan akhir.' };
    }
    if (sampai < dari) {
        if (tampilkanToast) showToast('Tanggal akhir tidak boleh mendahului tanggal awal.', 'error');
        return { ok: false, pesan: 'Tanggal akhir mendahului tanggal awal.' };
    }
    if (rttSelisihHari(dari, sampai) > RTT_SPAN_MAKS) {
        if (tampilkanToast) showToast(`Rentang maksimal ${RTT_SPAN_MAKS} hari. Perkecil periode.`, 'error');
        return { ok: false, pesan: `Rentang melebihi ${RTT_SPAN_MAKS} hari.` };
    }
    return { ok: true, dari, sampai };
}

function perbaruiInfoFilterRiwayatTetap() {
    const info = document.getElementById('rttInfoFilter');
    if (!info) return;
    const { ok, dari, sampai, pesan } = validasiPeriodeRiwayatTetap(false);
    if (!ok) {
        info.innerHTML = `<span class="text-red-500"><i class="fa-solid fa-triangle-exclamation mr-1"></i>${escapeHTML(pesan)}</span>`;
        return;
    }
    info.innerHTML = `<i class="fa-solid fa-calendar-days text-primary mr-1.5"></i>Periode <b>${escapeHTML(rttFormatTanggal(dari))}</b> sampai <b>${escapeHTML(rttFormatTanggal(sampai))}</b>`;
}

// ---------- Muat data ----------
function rttSetMemuat(aktif) {
    rttState.memuat = aktif;
    const tombol = document.getElementById('btnMuatRiwayat');
    if (!tombol) return;
    if (aktif) {
        tombol.disabled = true;
        tombol.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Memuat...';
    } else {
        tombol.disabled = false;
        tombol.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Muat';
    }
}

async function muatRiwayatTetap() {
    const cek = validasiPeriodeRiwayatTetap(true);
    perbaruiInfoFilterRiwayatTetap();
    if (!cek.ok) return;

    const lokasi = document.getElementById('rttLokasi')?.value || '';
    rttSetMemuat(true);

    try {
        const res = await callSupabaseRpc('admin_riwayat_tetap', {
            p_dari: cek.dari,
            p_sampai: cek.sampai,
            p_lokasi: lokasi || null
        });

        if (!res || res.status !== 'success') {
            throw new Error((res && res.message) || 'Gagal memuat riwayat absen tetap.');
        }

        const rows = Array.isArray(res.raw) ? res.raw : (Array.isArray(res.data) ? res.data : []);
        rttState.rows = rows;
        rttState.dimuat = true;
        renderRiwayatTetap();
        showToast(`${rows.length} baris riwayat dimuat.`, 'success');
    } catch (error) {
        console.error('Riwayat tetap error:', error);
        rttState.rows = [];
        rttState.dimuat = false;
        renderRiwayatTetap();
        showToast(error.message || 'Gagal memuat riwayat absen tetap.', 'error');
    } finally {
        rttSetMemuat(false);
    }
}

// ---------- Render ----------
function renderRiwayatTetap() {
    const body = document.getElementById('rttBody');
    if (!body) return;

    const rows = rttState.rows;
    const hadir = rows.filter((row) => String(row.status || '').toLowerCase() === 'hadir').length;
    const personel = new Set(rows.map((row) => String(row.nip || '').trim()).filter(Boolean)).size;
    const hari = new Set(rows.map((row) => String(row.tanggal || '').slice(0, 10)).filter(Boolean)).size;

    document.getElementById('rttTotal').textContent = rows.length.toLocaleString('id-ID');
    document.getElementById('rttHadir').textContent = hadir.toLocaleString('id-ID');
    document.getElementById('rttPersonel').textContent = personel.toLocaleString('id-ID');
    document.getElementById('rttHari').textContent = hari.toLocaleString('id-ID');

    const kosong = document.getElementById('rttKosong');
    if (kosong) kosong.classList.toggle('hidden', rows.length > 0);

    const info = document.getElementById('rttInfoJumlah');
    if (info) {
        info.textContent = rttState.dimuat
            ? `${rows.length.toLocaleString('id-ID')} baris • ${personel.toLocaleString('id-ID')} personel • ${hari.toLocaleString('id-ID')} hari`
            : 'Belum ada data dimuat';
    }

    const tombolCsv = document.getElementById('btnUnduhCsv');
    if (tombolCsv) tombolCsv.disabled = rows.length === 0;

    if (!rows.length) {
        body.innerHTML = '<tr><td colspan="10" class="text-center p-8 text-slate-400 font-medium">Tidak ada catatan absen tetap pada periode ini.</td></tr>';
        return;
    }

    body.innerHTML = rows.map((row, indeks) => {
        const status = RTT_STATUS[String(row.status || '').toLowerCase()] || { label: String(row.status || '-'), kelas: 'bg-slate-100 text-slate-600' };
        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                <td class="px-4 py-3 text-center text-xs text-slate-500">${indeks + 1}</td>
                <td class="px-4 py-3 font-bold text-slate-800 dark:text-slate-100">${escapeHTML(rttFormatTanggal(row.tanggal))}</td>
                <td class="px-4 py-3 font-mono text-xs text-slate-500">${escapeHTML(row.nip || '-')}</td>
                <td class="px-4 py-3 text-slate-700 dark:text-slate-200 font-semibold">${escapeHTML(row.nama || '-')}</td>
                <td class="px-4 py-3 text-xs text-slate-500">${escapeHTML(rttLabelZona(row.zona))}</td>
                <td class="px-4 py-3 text-xs text-slate-500">${escapeHTML(row.lokasi_tugas || '-')}</td>
                <td class="px-4 py-3 text-center text-xs font-bold ${String(row.sesi || '').toLowerCase() === 'malam' ? 'text-indigo-600 dark:text-indigo-400' : 'text-orange-600 dark:text-orange-400'}">${escapeHTML(row.sesi || '-')}</td>
                <td class="px-4 py-3 text-center"><span class="text-xs font-bold px-2 py-1 rounded-full ${status.kelas}">${escapeHTML(status.label.toUpperCase())}</span></td>
                <td class="px-4 py-3 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">${escapeHTML(rttFormatJam(row.jam_masuk))}</td>
                <td class="px-4 py-3 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">${escapeHTML(rttFormatJam(row.jam_keluar))}</td>
            </tr>
        `;
    }).join('');
}

// ---------- CSV ----------
function rttCsvCell(nilai) {
    const teks = String(nilai === null || nilai === undefined ? '' : nilai);
    return `"${teks.replace(/"/g, '""')}"`;
}

function unduhCsvRiwayatTetap() {
    if (!rttState.rows.length) {
        showToast('Tidak ada data untuk diunduh pada periode ini.', 'error');
        return;
    }

    const dari = document.getElementById('rttDari')?.value || '';
    const sampai = document.getElementById('rttSampai')?.value || '';
    const header = ['Tanggal', 'NIP', 'Nama', 'Zona', 'Lokasi Tugas', 'Sesi', 'Status', 'Jam Masuk', 'Jam Keluar'];

    const baris = rttState.rows.map((row) => [
        String(row.tanggal || '').slice(0, 10),
        row.nip || '',
        row.nama || '',
        rttLabelZona(row.zona),
        row.lokasi_tugas || '',
        row.sesi || '',
        (RTT_STATUS[String(row.status || '').toLowerCase()] || {}).label || row.status || '',
        rttFormatJam(row.jam_masuk),
        rttFormatJam(row.jam_keluar)
    ]);

    // sep=; agar Excel regional Indonesia memecah kolom dengan benar.
    const isi = [
        'sep=;',
        header.map(rttCsvCell).join(';'),
        ...baris.map((kolom) => kolom.map(rttCsvCell).join(';'))
    ].join('\r\n');

    const blob = new Blob(['\ufeff' + isi], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const tautan = document.createElement('a');
    tautan.href = url;
    tautan.download = `Riwayat_Absen_Tetap_${dari}_sd_${sampai}.csv`;
    document.body.appendChild(tautan);
    tautan.click();
    document.body.removeChild(tautan);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Riwayat absen tetap diunduh sebagai CSV.', 'success');
}
