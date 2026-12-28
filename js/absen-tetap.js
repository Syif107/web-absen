// ==========================================
// ABSENSI RELAWAN TETAP — tersambung database
// ==========================================
// Sumber data:
//   v_penugasan_relawan_tetap      -> daftar nama yang ditugaskan
//   absen_relawan_tetap            -> absensi yang sudah dicatat
//   rpc/simpan_absen_tetap(jsonb)  -> simpan/ubah (upsert) dengan RLS
//
// Prasyarat: db/fase25_relawan_tetap_lengkap.sql sudah dijalankan.
// ==========================================

const SESI_TETAP = 'Pagi'; // sesi tunggal; ubah bila keputusan memakai Pagi/Siang

const stateTetap = {
    tanggal: '',
    lokasi: '',
    akses: { role: 'admin', lokasi: null },
    penugasan: [],
    absen: new Map(),   // key: nip|sesi -> baris absen
    dirty: new Set()    // key yang berubah, belum disimpan
};

function kunciAbsen(nip, sesi) {
    return `${nip}|${sesi}`;
}

function tanggalHariIni() {
    const d = new Date();
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().split('T')[0];
}

async function inisialisasiAbsenTetap() {
    stateTetap.akses = await getAksesUser();

    const inputTanggal = document.getElementById('filterTanggalTetap');
    const inputForm = document.getElementById('tglAbsenTetap');
    const hariIni = tanggalHariIni();
    if (inputTanggal) inputTanggal.value = hariIni;
    if (inputForm) inputForm.value = hariIni;

    // Koordinator/PJ terkunci pada lokasi tugasnya sendiri.
    if (stateTetap.akses.role === 'koordinator' && stateTetap.akses.lokasi) {
        stateTetap.lokasi = stateTetap.akses.lokasi;
    }

    await muatDaftarLokasi();
    await muatDataAbsenTetap();
    if (inputForm) inputForm.value = stateTetap.tanggal || hariIni;
}

async function muatDaftarLokasi() {
    const select = document.getElementById('filterProyekTetap');
    if (!select) return;

    const res = await supabaseFetch('v_penugasan_relawan_tetap?select=lokasi_tugas&order=lokasi_tugas.asc', 'GET');
    if (res.status !== 'success' || !Array.isArray(res.data)) {
        console.error('Gagal memuat daftar lokasi:', res.message);
        return;
    }

    const lokasiUnik = [...new Set(res.data.map(r => (r.lokasi_tugas || '').trim()).filter(Boolean))];
    const terkunci = stateTetap.akses.role === 'koordinator' && stateTetap.akses.lokasi;

    select.innerHTML = (terkunci ? '' : '<option value="">Semua Proyek</option>') +
        lokasiUnik.map(l => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');
    select.disabled = !!terkunci;

    if (terkunci) {
        select.value = stateTetap.akses.lokasi;
        stateTetap.lokasi = stateTetap.akses.lokasi;
    } else if (stateTetap.lokasi) {
        select.value = stateTetap.lokasi;
    }
}

async function muatDataAbsenTetap() {
    const inputTanggal = document.getElementById('filterTanggalTetap');
    const selectLokasi = document.getElementById('filterProyekTetap');

    stateTetap.tanggal = (inputTanggal && inputTanggal.value) || tanggalHariIni();
    stateTetap.lokasi = (selectLokasi && selectLokasi.value) || '';

    const filterLokasiPenugasan = stateTetap.lokasi
        ? `&lokasi_tugas=eq.${encodeURIComponent(stateTetap.lokasi)}`
        : '';
    const filterLokasiAbsen = stateTetap.lokasi
        ? `&lokasi_tugas=eq.${encodeURIComponent(stateTetap.lokasi)}`
        : '';

    const tgl = encodeURIComponent(stateTetap.tanggal);

    const [resPenugasan, resAbsen] = await Promise.all([
        supabaseFetch(
            `v_penugasan_relawan_tetap?select=penugasan_id,nip,nama,lokasi_tugas,pj_proyek,tgl_mulai,tgl_selesai` +
            `&tgl_mulai=lte.${tgl}&or=(tgl_selesai.is.null,tgl_selesai.gte.${tgl})` +
            `${filterLokasiPenugasan}&order=nama.asc`,
            'GET'),
        supabaseFetch(
            `absen_relawan_tetap?select=*&tanggal=eq.${tgl}${filterLokasiAbsen}`,
            'GET')
    ]);

    if (resPenugasan.status !== 'success') {
        showToast(`Gagal memuat daftar tugas: ${resPenugasan.message}`, 'error');
        return;
    }
    if (resAbsen.status !== 'success') {
        showToast(`Gagal memuat absensi: ${resAbsen.message}`, 'error');
        return;
    }

    stateTetap.penugasan = Array.isArray(resPenugasan.data) ? resPenugasan.data : [];
    stateTetap.absen = new Map();
    (Array.isArray(resAbsen.data) ? resAbsen.data : []).forEach(row => {
        stateTetap.absen.set(kunciAbsen(row.nip, row.sesi || SESI_TETAP), row);
    });
    stateTetap.dirty.clear();

    isiSelectRelawan();
    segarkanTabelAbsenTetap();
    hitungStatistikTetap();
    tampilkanInfoSimpan();
}

function isiSelectRelawan() {
    const select = document.getElementById('pilihRelawanTetap');
    if (!select) return;
    select.innerHTML = '<option value="">-- Pilih Relawan Tetap --</option>' +
        stateTetap.penugasan.map(r =>
            `<option value="${escapeHtml(r.nip)}">${escapeHtml(r.nama)} (${escapeHtml(r.lokasi_tugas)})</option>`
        ).join('');
}

function nilaiAbsenBerjalan(row) {
    const tersimpan = stateTetap.absen.get(kunciAbsen(row.nip, SESI_TETAP));
    return {
        status: tersimpan ? tersimpan.status : 'hadir',
        jam_masuk: tersimpan && tersimpan.jam_masuk ? String(tersimpan.jam_masuk).slice(0, 5) : '',
        jam_keluar: tersimpan && tersimpan.jam_keluar ? String(tersimpan.jam_keluar).slice(0, 5) : '',
        catatan: tersimpan ? (tersimpan.catatan || '') : ''
    };
}

function segarkanTabelAbsenTetap() {
    const tbody = document.getElementById('tabelAbsenTetap');
    if (!tbody) return;

    if (stateTetap.penugasan.length === 0) {
        const tglTampil = typeof formatTanggalDMY === 'function' ? formatTanggalDMY(stateTetap.tanggal) : stateTetap.tanggal;
        tbody.innerHTML = `<tr><td colspan="8" class="px-6 py-8 text-center text-slate-400">
            Tidak ada relawan tetap yang ditugaskan pada ${escapeHtml(tglTampil)}${stateTetap.lokasi ? ' di ' + escapeHtml(stateTetap.lokasi) : ''}.</td></tr>`;
        return;
    }

    const tglBaris = typeof formatTanggalDMY === 'function' ? formatTanggalDMY(stateTetap.tanggal) : stateTetap.tanggal;
    tbody.innerHTML = stateTetap.penugasan.map(row => {
        const kunci = kunciAbsen(row.nip, SESI_TETAP);
        const nilai = nilaiAbsenBerjalan(row);
        const tersimpan = stateTetap.absen.has(kunci);

        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors" id="baris-${escapeHtml(row.nip)}">
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300 font-medium">${escapeHtml(row.nip)}</td>
                <td class="px-6 py-3 text-slate-800 dark:text-slate-100 font-medium">${escapeHtml(row.nama)}</td>
                <td class="px-6 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(row.lokasi_tugas)}</td>
                <td class="px-6 py-3 text-center text-slate-600 dark:text-slate-300">${escapeHtml(tglBaris)}</td>
                <td class="px-6 py-3 text-center">
                    <select onchange="ubahBarisAbsen('${escapeHtml(row.nip)}','status',this.value)"
                        class="text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1">
                        ${['hadir', 'izin', 'sakit', 'alpha', 'dinas_luar', 'setengah_hari'].map(s =>
                            `<option value="${s}" ${nilai.status === s ? 'selected' : ''}>${labelStatus(s)}</option>`).join('')}
                    </select>
                </td>
                <td class="px-6 py-3 text-center">
                    <input type="time" value="${escapeHtml(nilai.jam_masuk)}" onchange="ubahBarisAbsen('${escapeHtml(row.nip)}','jam_masuk',this.value)"
                        class="text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1">
                </td>
                <td class="px-6 py-3 text-center">
                    <input type="time" value="${escapeHtml(nilai.jam_keluar)}" onchange="ubahBarisAbsen('${escapeHtml(row.nip)}','jam_keluar',this.value)"
                        class="text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1">
                </td>
                <td class="px-6 py-3 text-center">
                    <button onclick="simpanBarisAbsenTetap('${escapeHtml(row.nip)}')"
                        class="text-xs font-bold ${tersimpan ? 'text-indigo-600 dark:text-indigo-400' : 'text-emerald-600 dark:text-emerald-400'} hover:underline">
                        ${tersimpan ? 'Ubah' : 'Simpan'}
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function labelStatus(kode) {
    const peta = {
        hadir: 'Hadir',
        izin: 'Izin',
        sakit: 'Sakit',
        alpha: 'Alpha',
        dinas_luar: 'Dinas Luar',
        setengah_hari: 'Setengah Hari'
    };
    return peta[kode] || kode;
}

// Cache nilai yang sedang diedit, supaya perubahan di tabel tidak hilang
// sebelum tombol simpan ditekan.
const perubahanTetap = new Map(); // key -> {status, jam_masuk, jam_keluar, catatan}

function ubahBarisAbsen(nip, kolom, nilai) {
    const kunci = kunciAbsen(nip, SESI_TETAP);
    const dasar = perubahanTetap.get(kunci) || (() => {
        const row = stateTetap.penugasan.find(p => p.nip === nip);
        return nilaiAbsenBerjalan(row || { nip });
    })();
    dasar[kolom] = nilai;
    perubahanTetap.set(kunci, dasar);
    stateTetap.dirty.add(kunci);
    tampilkanInfoSimpan();
}

function barisUntukDisimpan(nip) {
    const kunci = kunciAbsen(nip, SESI_TETAP);
    const penugasan = stateTetap.penugasan.find(p => p.nip === nip);
    if (!penugasan) return null;

    const dariCache = perubahanTetap.get(kunci);
    const dariDb = stateTetap.absen.get(kunci);
    const nilai = dariCache || {
        status: dariDb ? dariDb.status : 'hadir',
        jam_masuk: dariDb && dariDb.jam_masuk ? String(dariDb.jam_masuk).slice(0, 5) : '',
        jam_keluar: dariDb && dariDb.jam_keluar ? String(dariDb.jam_keluar).slice(0, 5) : '',
        catatan: dariDb ? (dariDb.catatan || '') : ''
    };

    return {
        nip: nip,
        tanggal: stateTetap.tanggal,
        sesi: SESI_TETAP,
        status: nilai.status,
        jam_masuk: nilai.jam_masuk || '',
        jam_keluar: nilai.jam_keluar || '',
        lokasi_tugas: penugasan.lokasi_tugas,
        penugasan_id: penugasan.penugasan_id,
        catatan: nilai.catatan || ''
    };
}

async function kirimAbsen(daftarBaris) {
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

async function simpanBarisAbsenTetap(nip) {
    const baris = barisUntukDisimpan(nip);
    if (!baris) {
        showToast('Relawan tidak ada dalam daftar tugas hari ini.', 'error');
        return;
    }
    const berhasil = await kirimAbsen([baris]);
    if (!berhasil) return;

    const kunci = kunciAbsen(nip, SESI_TETAP);
    stateTetap.absen.set(kunci, baris);
    perubahanTetap.delete(kunci);
    stateTetap.dirty.delete(kunci);
    segarkanTabelAbsenTetap();
    hitungStatistikTetap();
    tampilkanInfoSimpan();
    showToast(`Absensi ${baris.nip} tersimpan.`, 'success');
}

async function simpanSemuaAbsenTetap() {
    const daftar = [];
    stateTetap.penugasan.forEach(p => {
        const kunci = kunciAbsen(p.nip, SESI_TETAP);
        // Simpan baris yang berubah, atau baris yang belum pernah dicatat sama sekali.
        if (stateTetap.dirty.has(kunci) || !stateTetap.absen.has(kunci)) {
            const baris = barisUntukDisimpan(p.nip);
            if (baris) daftar.push(baris);
        }
    });

    const berhasil = await kirimAbsen(daftar);
    if (!berhasil) return;

    daftar.forEach(b => stateTetap.absen.set(kunciAbsen(b.nip, b.sesi), b));
    stateTetap.dirty.clear();
    perubahanTetap.clear();
    segarkanTabelAbsenTetap();
    hitungStatistikTetap();
    tampilkanInfoSimpan();
    showToast(`${daftar.length} baris absensi tersimpan.`, 'success');
}

function simpanAbsenTetap() {
    const nip = document.getElementById('pilihRelawanTetap').value;
    const tanggal = document.getElementById('tglAbsenTetap').value;
    const status = document.getElementById('statusAbsenTetap').value;
    const jamMasuk = document.getElementById('jamMasukTetap') ? document.getElementById('jamMasukTetap').value : '';
    const jamKeluar = document.getElementById('jamKeluarTetap') ? document.getElementById('jamKeluarTetap').value : '';

    if (!nip || !tanggal) {
        showToast('Pilih relawan dan tanggal terlebih dahulu.', 'error');
        return;
    }
    if (jamMasuk && jamKeluar && jamKeluar < jamMasuk) {
        showToast('Jam keluar tidak boleh lebih awal dari jam masuk.', 'error');
        return;
    }

    const penugasan = stateTetap.penugasan.find(p => p.nip === nip);
    if (!penugasan) {
        showToast('Relawan tersebut tidak ditugaskan pada tanggal ini.', 'error');
        return;
    }

    kirimAbsen([{
        nip: nip,
        tanggal: tanggal,
        sesi: SESI_TETAP,
        status: status,
        jam_masuk: jamMasuk || '',
        jam_keluar: jamKeluar || '',
        lokasi_tugas: penugasan.lokasi_tugas,
        penugasan_id: penugasan.penugasan_id,
        catatan: ''
    }]).then(berhasil => {
        if (!berhasil) return;
        showToast('Absensi tersimpan.', 'success');
        document.getElementById('pilihRelawanTetap').value = '';
        if (document.getElementById('jamMasukTetap')) document.getElementById('jamMasukTetap').value = '';
        if (document.getElementById('jamKeluarTetap')) document.getElementById('jamKeluarTetap').value = '';
        return muatDataAbsenTetap();
    });
}

function hitungStatistikTetap() {
    const daftar = stateTetap.penugasan.map(p => {
        const nilai = perubahanTetap.get(kunciAbsen(p.nip, SESI_TETAP)) || nilaiAbsenBerjalan(p);
        return nilai;
    });

    const hadir = daftar.filter(a => a.status === 'hadir').length;
    const tidakHadir = daftar.filter(a => a.status !== 'hadir').length;

    let totalMenit = 0;
    daftar.forEach(a => {
        if (!a.jam_masuk || !a.jam_keluar) return;
        const [jm, mm] = String(a.jam_masuk).split(':').map(Number);
        const [jk, mk] = String(a.jam_keluar).split(':').map(Number);
        if (!Number.isFinite(jm) || !Number.isFinite(jk)) return;
        const selisih = (jk * 60 + mk) - (jm * 60 + mm);
        if (selisih > 0) totalMenit += selisih;
    });

    const elTotal = document.getElementById('statTotalTetap');
    const elHadir = document.getElementById('statHadir');
    const elTidak = document.getElementById('statTidakHadir');
    const elJam = document.getElementById('statJam');
    if (elTotal) elTotal.textContent = daftar.length;
    if (elHadir) elHadir.textContent = hadir;
    if (elTidak) elTidak.textContent = tidakHadir;
    if (elJam) elJam.textContent = Math.floor(totalMenit / 60) + ' jam';
}

function tampilkanInfoSimpan() {
    const el = document.getElementById('infoSimpanTetap');
    if (!el) return;
    const jumlah = stateTetap.dirty.size;
    el.textContent = jumlah ? `${jumlah} baris belum disimpan` : '';
}

document.addEventListener('DOMContentLoaded', () => {
    inisialisasiAbsenTetap();
});

function escapeHtml(teks) {
    if (teks === null || teks === undefined) return '';
    return String(teks)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
