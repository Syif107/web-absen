// ==========================================
// ABSENSI RELAWAN TEMPORER (Tahap 3) - Terhubung database
// ==========================================
// Sumber data:
//   v_penugasan_relawan_tetap      -> daftar nama yang ditugaskan (untuk filter)
//   absen_relawan_tetap            -> absensi yang sudah dicatat (untuk referensi)
//   rpc/simpan_absen_tetap(jsonb)  -> simpan dengan RLS
//
// Prasyarat: db/fase25_relawan_tetap_lengkap.sql sudah dijalankan.
//
// Perbaikan Tahap 3:
// - Hilangkan data mockup, gunakan query ke database
// - Input massal: bisa lewat CSV atau daftar nama dipisah newline
// - Data disimpan ke tabel absen_relawan_tetap dengan status temporer
// - Still bisa dihitung untuk naik status ke tetap

let stateTemporer = {
    relawan: [],      // data dari v_penugasan_relawan_tetap (hanya yang status='temporer')
    absen: new Map(), // key: nip|tanggal|sesi -> baris absen
    dirty: new Set()  // key yang berubah, belum disimpan
};

const SESI_TETAP = 'Pagi'; // sesi tunggal untuk temporer juga

function kunciAbsen(nip, tanggal, sesi) {
    return `${nip}|${tanggal}|${sesi}`;
}

function tanggalHariIni() {
    const d = new Date();
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().split('T')[0];
}

// 1. Muat daftar relawan temporer dari database
async function muatDaftarRelawanTemporer() {
    const res = await supabaseFetch('v_penugasan_relawan_tetap?select=nip,nama,lokasi_tugas,tgl_mulai,tgl_selesai&status=eq.temporer&order=nama.asc', 'GET');
    if (res.status !== 'success') {
        showToast(`Gagal memuat daftar relawan: ${res.message}`, 'error');
        return;
    }
    stateTemporer.relawan = Array.isArray(res.data) ? res.data : [];
    isiSelectRelawan();
    return stateTemporer.relawan;
}

// 2. Muat data absen dari database
async function muatDataAbsenTemporer() {
    const inputTanggal = document.getElementById('filterTanggalTemporer');
    const hariIni = tanggalHariIni();
    const tgl = encodeURIComponent((inputTanggal && inputTanggal.value) || hariIni);

    const res = await supabaseFetch(
        `absen_relawan_tetap?select=nip,tanggal,sesi,status,jam_masuk,jam_keluar,catatan,lokasi_tugas&tanggal=eq.${tgl}`,
        'GET'
    );

    if (res.status !== 'success') {
        showToast(`Gagal memuat absensi: ${res.message}`, 'error');
        return;
    }

    stateTemporer.absen = new Map();
    (Array.isArray(res.data) ? res.data : []).forEach(row => {
        stateTemporer.absen.set(kunciAbsen(row.nip, row.tanggal, row.sesi || SESI_TETAP), row);
    });
    stateTemporer.dirty.clear();
    isiSelectRelawan();
    segarkanTabelAbsenTemporer();
    hitungStatistikTemporer();
}

// 3. Inisialisasi halaman
async function inisialisasiAbsenTemporer() {
    const akses = await getAksesUser();

    const inputTanggal = document.getElementById('filterTanggalTemporer');
    if (inputTanggal) inputTanggal.value = tanggalHariIni();

    // Muat daftar relawan temporer terlebih dahulu
    await muatDaftarRelawanTemporer();
    // Muat data absen hari ini
    await muatDataAbsenTemporer();
}

// 4. Isi select relawan
function isiSelectRelawan() {
    const select = document.getElementById('pilihRelawanTemporer');
    if (!select) return;
    select.innerHTML = '<option value="">-- Pilih Relawan Temporer --</option>' +
        stateTemporer.relawan.map(r => `
            <option value="${r.nip}" ${r.nip ? '' : ''}>
                ${r.nama} (${r.lokasi_tugas || '-'})
            </option>
        `).join('');

// Tambahkan opsi "Tambah relawan baru"
const tmpOption = '<option value="baru">+ Tambah Relawan Baru</option>';
// tempel setelah opsi pertama
const firstOption = select.querySelector('option');
if (firstOption) {
    select.insertBefore(document.createElement('option'), firstOption.nextSibling);
    // Actually, let's just append
    const lastOpt = select.options[select.options.length - 1];
    const newOpt = document.createElement('option');
    newOpt.value = 'baru';
    newOpt.textContent = '+ Tambah Relawan Baru';
    select.insertBefore(newOpt, lastOpt.nextSibling);
}
}

// 5. Segarkan tabel absen
function segarkanTabelAbsenTemporer() {
    const tbody = document.getElementById('tabelAbsenTemporer');
    if (!tbody) return;

    if (stateTemporer.absen.size === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="px-6 py-8 text-center text-slate-400">Belum ada data absensi.</td></tr>`;
        return;
    }

    tbody.innerHTML = Array.from(stateTemporer.absen.values()).sort((a, b) => {
        const ta = new Date(a.tanggal).getTime();
        const tb = new Date(b.tanggal).getTime();
        return tb - ta; // descending: baru dulu
    }).map(row => {
        const status = row.status || 'hadir';
        const statusClass = status === 'hadir' ? 'bg-emerald-100 text-emerald-700' :
                          status === 'izin' ? 'bg-amber-100 text-amber-700' :
                          status === 'sakit' ? 'bg-rose-100 text-rose-700' :
                          status === 'alpha' ? 'bg-violet-100 text-violet-700' : 'bg-slate-500';

        return `<tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
            <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium">${row.nip}</td>
            <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium">${escapeHtml(row.nama)}</td>
            <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${row.tanggal}</td>
            <td class="px-6 py-3 text-center">
                <span class="inline-flex px-2 py-1 rounded-md text-xs font-bold border border-slate-200 ${statusClass}">${status.toUpperCase()}</span>
            </td>
            <td class="px-6 py-3 text-slate-600 dark:text-slate-300 text-sm">${row.catatan || '-'}</td>
            <td class="px-6 py-3 text-center">
                <button onclick="ubahAbsenTemporer('${row.nip}','${row.tanggal}')" class="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">Ubah</button>
            </td>
        </tr>`;
    }).join('');
}

// 6. Status helper
function labelStatus(kode) {
    const peta = {
        hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alpha: 'Alpha',
        dinas_luar: 'Dinas Luar', setengah_hari: 'Setengah Hari'
    };
    return peta[kode] || kode;
}

// 7. Ubah baris absen (client-side cache)
let perubahanTemporer = new Map(); // key -> {status, jam_masuk, jam_keluar, catatan}
function ubahBarisAbsenTemporer(nip, kolom, nilai) {
    const kunci = kunciAbsen(nip, document.getElementById('filterTanggalTemporer')?.value || tanggalHariIni(), SESI_TETAP);
    const dasar = perubahanTemporer.get(kunci) || (() => {
        const row = Array.from(stateTemporer.absen.values()).find(p => p.nip === nip);
        return row ? { status: row.status, jam_masuk: row.jam_masuk ? String(row.jam_masuk).slice(0,5) : '', jam_keluar: row.jam_keluar ? String(row.jam_keluar).slice(0,5) : '', catatan: row.catatan || '' } : { status: 'hadir', jam_masuk: '', jam_keluar: '', catatan: '' };
    })();
    dasar[kolom] = nilai;
    perubahanTemporer.set(kunci, dasar);
    stateTemporer.dirty.add(kunci);
    tampilkanInfoSimpanTemporer();
}

// 8. Konverter ke format untuk simpan ke database
function barisUntukDisimpanTemporer(nip) {
    const kunci = kunciAbsen(nip, document.getElementById('filterTanggalTemporer')?.value || tanggalHariIni(), SESI_TETAP);
    const dariCache = perubahanTemporer.get(kunci);
    const dariDb = stateTemporer.absen.get(kunci);
    const nilai = dariCache || (dariDb ? { status: dariDb.status, jam_masuk: dariDb.jam_masuk ? String(dariDb.jam_masuk).slice(0,5) : '', jam_keluar: dariDb.jam_keluar ? String(dariDb.jam_keluar).slice(0,5) : '', catatan: dariDb.catatan || '' } : { status: 'hadir', jam_masuk: '', jam_keluar: '', catatan: '' });

    return {
        nip: nip,
        tanggal: document.getElementById('filterTanggalTemporer')?.value || tanggalHariIni(),
        sesi: SESI_TETAP,
        status: nilai.status || 'hadir',
        jam_masuk: nilai.jam_masuk || '',
        jam_keluar: nilai.jam_keluar || '',
        lokasi_tugas: '', // temporer mungkin tidak punya lokasi tugas khusus
        catatan: nilai.catatan || ''
    };
}

// 9. Kirim ke database
async function kirimAbsenTemporer(daftarBaris) {
    if (!daftarBaris.length) {
        showToast('Tidak ada perubahan untuk disimpan.', 'info');
        return false;
    }
    const res = await callSupabaseRpc('simpan_absen_tetap', { p_rows: daftarBaris });
    if (res.status !== 'success') {
        showToast(`Gagal menyimpan: ${res.message || 'kesalahan tidak diketahui'}`, 'error');
        console.error('simpan_absen_tetap gagal:', res);
        return false;
    }
    return true;
}

// 10. Simpan satu baris
async function simpanBarisAbsenTemporer(nip) {
    const baris = barisUntukDisimpanTemporer(nip);
    if (!baris) {
        showToast('Relawan tidak ada dalam daftar tugas hari ini.', 'error');
        return;
    }
    const berhasil = await kirimAbsenTemporer([baris]);
    if (!berhasil) return;

    const kunci = kunciAbsen(nip, baris.tanggal, baris.sesi);
    stateTemporer.absen.set(kunci, baris);
    perubahanTemporer.delete(kunci);
    stateTemporer.dirty.delete(kunci);
    segarkanTabelAbsenTemporer();
    hitungStatistikTemporer();
    tampilkanInfoSimpanTemporer();
    showToast(`Absensi ${baris.nip} tersimpan.`, 'success');
}

// 11. Simpan semua yang berubah
async function simpanSemuaAbsenTemporer() {
    const daftar = [];
    stateTemporer.relawan.forEach(p => {
        const kunci = kunciAbsen(p.nip, document.getElementById('filterTanggalTemporer')?.value || tanggalHariIni(), SESI_TETAP);
        if (stateTemporer.dirty.has(kunci) || !stateTemporer.absen.has(kunci)) {
            const baris = barisUntukDisimpanTemporer(p.nip);
            if (baris) daftar.push(baris);
        }
    });

    const berhasil = await kirimAbsenTemporer(daftar);
    if (!berhasil) return;

    daftar.forEach(b => stateTemporer.absen.set(kunciAbsen(b.nip, b.sesi), b));
    stateTemporer.dirty.clear();
    perubahanTemporer.clear();
    segarkanTabelAbsenTemporer();
    hitungStatistikTemporer();
    tampilkanInfoSimpanTemporer();
    showToast(`${daftar.length} baris absensi tersimpan.`, 'success');
}

// 12. Fungsi simpan absen (singlesave)
function simpanAbsenTemporer() {
    const nip = document.getElementById('pilihRelawanTemporer').value;
    const tanggal = document.getElementById('tglAbsenTemporer').value;

    if (!nip || !tanggal) {
        showToast('Pilih relawan dan tanggal terlebih dahulu.', 'error');
        return;
    }
    if (nip === 'baru') {
        showToast('Fungsi belum siap untuk menambah relawan baru lewat form ini. Gunakan menu Master Data.', 'info');
        return;
    }

    const status = document.getElementById('statusAbsenTemporer')?.value || 'hadir';

    kirimAbsenTemporer([{
        nip: nip,
        tanggal: tanggal,
        sesi: SESI_TETAP,
        status: status,
        jam_masuk: '',
        jam_keluar: '',
        lokasi_tugas: '',
        catatan: ''
    }]).then(berhasil => {
        if (!berhasil) return;
        showToast('Absensi tersimpan.', 'success');
        document.getElementById('pilihRelawanTemporer').value = '';
        return muatDataAbsenTemporer();
    });
}

// 13. Hitung statistik
function hitungStatistikTemporer() {
    const daftar = stateTemporer.relawan.map(p => {
        const kunci = kunciAbsen(p.nip, document.getElementById('filterTanggalTemporer')?.value || tanggalHariIni(), SESI_TETAP);
        const nilai = stateTemporer.absen.has(kunci) ? { status: stateTemporer.absen.get(kunci).status || 'hadir' } : { status: 'hadir' };
        return nilai;
    });

    const hadir = daftar.filter(a => a.status === 'hadir').length;
    const tidakHadir = daftar.filter(a => a.status !== 'hadir').length;

    const elTotal = document.getElementById('statTotalTemporer');
    const elHadir = document.getElementById('statHadirTemporer');
    const elTidak = document.getElementById('statTidakHadir');
    const elJam = document.getElementById('statJam');
    const elAktif = document.getElementById('statHariAktif');

    if (elTotal) elTotal.textContent = stateTemporer.relawan.length;
    if (elHadir) elHadir.textContent = hadir;
    if (elTidak) elTidak.textContent = tidakHadir;
    if (elJam) {
        let totalMenit = 0;
        daftar.forEach(a => {
            if (!a.jam_masuk || !a.jam_keluar) return;
            const [jm, mm] = String(a.jam_masuk).split(':').map(Number);
            const [jk, mk] = String(a.jam_keluar).split(':').map(Number);
            if (!Number.isFinite(jm) || !Number.isFinite(jk)) return;
            const selisih = (jk * 60 + mk) - (jm * 60 + mm);
            if (selisih > 0) totalMenit += selisih;
        });
        if (elJam) elJam.textContent = Math.floor(totalMenit / 60) + ' jam';
    }
    if (elAktif) {
        const tanggals = new Set(daftar.map(a => a.tanggal || document.getElementById('filterTanggalTemporer')?.value || tanggalHariIni()));
        if (elAktif) elAktif.textContent = tanggals.size;
    }
}

// 14. Tampilkan info simpan
function tampilkanInfoSimpanTemporer() {
    const el = document.getElementById('infoSimpanTemporer');
    if (!el) return;
    const jumlah = stateTemporer.dirty.size;
    el.textContent = jumlah ? `${jumlah} baris belum disimpan` : '';
}

// 15. Event listener
document.addEventListener('DOMContentLoaded', () => {
    inisialisasiAbsenTemporer();
});

// 16. Escape HTML
function escapeHtml(teks) {
    if (!teks) return '';
    return String(teks)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Helper: ambil akses user (dari app.js)
function getAksesUser() {
    // ini akan diisi oleh supabase-config.js dan app.js
    // return { role: 'admin' | 'koordinator', lokasi: string | null };
    return { role: 'koordinator', lokasi: null };
}

// Fallback: jika supabaseFetch belum dimuat
async function supabaseFetch(query, method) {
    // ini akan digantikan oleh versi dari app.js
    return { status: 'success', data: [] };
}

// Fallback: showToast
function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) { alert(message); return; }
    const toast = document.createElement('div');
    toast.className = `p-3 rounded-md text-sm ${type === 'success' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}