// ==========================================
// LOGIKA RIWAYAT ABSEN, EXPORT & EDIT V2
// ==========================================

let riwayatData = [];
let koreksiMasterData = [];
let koreksiAwal = new Set();
let riwayatMasterNips = new Set();
let riwayatMasterByNip = new Map();
let riwayatFilteredData = [];
let riwayatCurrentPage = 1;
let riwayatRowsPerPage = 50;
let riwayatSortMode = 'tanggal_desc';

const LOKASI_UTAMA_KOREKSI = window.RelawanDomain?.PROYEK_KHUSUS || [];

document.addEventListener("DOMContentLoaded", async () => {
    await getAksesUser();
    document.getElementById('filterTanggal').valueAsDate = new Date();
    bacaFilterSumberDariUrl();
    muatIdentitasLaporan();
    loadRiwayatData();

    // Filter tanggal spesifik: bulan/tahun dikosongkan agar tidak saling bertabrakan.
    document.getElementById('filterTanggal').addEventListener('change', (event) => {
        if (event.target.value) {
            document.getElementById('filterBulan').value = '';
            document.getElementById('filterTahun').value = '';
        }
        terapkanFilterRiwayat();
    });

    // Filter bulan/tahun memuat periode dari server; tanggal spesifik dikosongkan.
    ['filterBulan', 'filterTahun'].forEach(id => {
        document.getElementById(id).addEventListener('change', () => {
            if (document.getElementById('filterBulan').value || document.getElementById('filterTahun').value) {
                document.getElementById('filterTanggal').value = '';
            }
            terapkanFilterRiwayat();
        });
    });

    // Filter ini bekerja pada data periode yang sudah dimuat.
    ['filterLokasi', 'filterOrganisasi'].forEach(id => {
        document.getElementById(id).addEventListener('change', () => {
            jalankanFilterDanSortRiwayat();
        });
    });

    // Event listener untuk pencarian real-time
    document.getElementById('filterCari').addEventListener('input', () => {
        jalankanFilterDanSortRiwayat();
    });
    document.getElementById('filterYatim')?.addEventListener('change', () => {
        jalankanFilterDanSortRiwayat();
    });
    // Sumber riwayat (log absensi / temporer PJ) memuat periode dari server.
    document.getElementById('filterSumber')?.addEventListener('change', () => {
        terapkanFilterRiwayat();
    });
});

// ==========================================
// KELOLA KEHADIRAN BULANAN & HISTORIS
// ==========================================
async function bukaModalKelolaKehadiran() {
    if (!userIsAdmin()) {
        showToast('Hanya admin yang boleh mengoreksi kehadiran.', 'error');
        return;
    }
    const modal = document.getElementById('modalKelolaKehadiran');
    modal?.classList.remove('hidden');
    modal?.classList.add('flex');
    const bulanSekarang = tanggalLokalHariIni().slice(0, 7);
    document.getElementById('koreksiBulan').value ||= bulanSekarang;
    document.getElementById('historisBulan').value ||= bulanSekarang;
    document.getElementById('koreksiLokasi').value ||= LOKASI_UTAMA_KOREKSI[0];

    if (!koreksiMasterData.length) {
        const res = await supabaseFetchAll('v_personel_terpadu_v3?select=nip,nama,jabatan,asal_organisasi,zona_asal,kategori_personel&kategori_personel=eq.reguler&order=nama.asc');
        if (res.status !== 'success') {
            showToast(res.message || 'Gagal memuat daftar personel.', 'error');
            return;
        }
        koreksiMasterData = res.data || [];
        const select = document.getElementById('koreksiPersonel');
        select.innerHTML = koreksiMasterData.map(row => `<option value="${escapeAttribute(row.nip)}">${escapeHTML(row.nama)} — ${escapeHTML(row.asal_organisasi || '-')}</option>`).join('');
    }

    const lokasi = [...new Set([
        ...LOKASI_UTAMA_KOREKSI,
        ...riwayatData.map(row => String(row.lokasi || '').trim()).filter(Boolean)
    ])].sort((a, b) => a.localeCompare(b, 'id'));
    document.getElementById('daftarLokasiKoreksi').innerHTML = lokasi.map(item => `<option value="${escapeAttribute(item)}"></option>`).join('');
}

function tutupModalKelolaKehadiran() {
    const modal = document.getElementById('modalKelolaKehadiran');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
}

async function muatKoreksiBulanan() {
    const nip = document.getElementById('koreksiPersonel').value;
    const bulan = document.getElementById('koreksiBulan').value;
    const lokasi = document.getElementById('koreksiLokasi').value.trim();
    if (!nip || !bulan || !lokasi) {
        showToast('Personel, bulan, dan lokasi wajib dipilih.', 'error');
        return;
    }

    const [tahunText, bulanText] = bulan.split('-');
    const tahun = Number(tahunText);
    const nomorBulan = Number(bulanText);
    const jumlahHari = new Date(tahun, nomorBulan, 0).getDate();
    const awal = `${bulan}-01`;
    const akhir = `${bulan}-${String(jumlahHari).padStart(2, '0')}`;
    const res = await supabaseFetchAll(`log_absensi?select=id,tanggal,sesi,lokasi&nip=eq.${encodeURIComponent(nip)}&tanggal=gte.${awal}&tanggal=lte.${akhir}&lokasi=eq.${encodeURIComponent(lokasi)}`);
    if (res.status !== 'success') {
        showToast(res.message || 'Gagal membaca kalender kehadiran.', 'error');
        return;
    }

    koreksiAwal = new Set((res.data || []).map(row => `${String(row.tanggal).slice(0, 10)}|${row.sesi === 'Siang' ? 'Pagi' : row.sesi}`));
    const hariPertama = new Date(tahun, nomorBulan - 1, 1).getDay();
    const offsetSenin = (hariPertama + 6) % 7;
    const hariIni = tanggalLokalHariIni();
    const namaHari = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    let html = namaHari.map(nama => `<div class="hidden lg:block text-center text-[10px] font-black uppercase text-slate-400 py-1">${nama}</div>`).join('');
    html += Array.from({ length: offsetSenin }, () => '<div class="hidden lg:block"></div>').join('');
    for (let hari = 1; hari <= jumlahHari; hari += 1) {
        const tanggal = `${bulan}-${String(hari).padStart(2, '0')}`;
        const future = tanggal > hariIni;
        const pagi = koreksiAwal.has(`${tanggal}|Pagi`);
        const malam = koreksiAwal.has(`${tanggal}|Malam`);
        const labelHari = namaHari[(new Date(tahun, nomorBulan - 1, hari).getDay() + 6) % 7];
        html += `<article class="rounded-xl border ${future ? 'border-slate-100 opacity-45' : 'border-slate-200 dark:border-slate-700'} bg-slate-50 dark:bg-slate-700/40 p-2.5"><div class="flex justify-between items-center"><span class="font-black">${hari}</span><span class="text-[9px] text-slate-400 lg:hidden">${labelHari}</span></div><label class="mt-2 flex items-center gap-2 text-[11px] font-bold"><input class="koreksi-sesi accent-amber-500" data-tanggal="${tanggal}" data-sesi="Pagi" type="checkbox" ${pagi ? 'checked' : ''} ${future ? 'disabled' : ''}>Pagi</label><label class="mt-1.5 flex items-center gap-2 text-[11px] font-bold"><input class="koreksi-sesi accent-violet-500" data-tanggal="${tanggal}" data-sesi="Malam" type="checkbox" ${malam ? 'checked' : ''} ${future ? 'disabled' : ''}>Malam</label></article>`;
    }
    document.getElementById('kalenderKoreksi').innerHTML = html;
    document.getElementById('infoKoreksiKalender').textContent = `${koreksiAwal.size} sesi sudah tercatat`;
}

function tandaiSemuaSesiKoreksi(sesi) {
    document.querySelectorAll(`.koreksi-sesi[data-sesi="${sesi}"]:not(:disabled)`).forEach(input => { input.checked = true; });
}

function bersihkanKoreksiBulanan() {
    document.querySelectorAll('.koreksi-sesi:not(:disabled)').forEach(input => { input.checked = false; });
}

async function simpanKoreksiBulanan() {
    const nip = document.getElementById('koreksiPersonel').value;
    const lokasi = document.getElementById('koreksiLokasi').value.trim();
    const catatan = document.getElementById('catatanKoreksi').value.trim();
    const perubahan = [...document.querySelectorAll('.koreksi-sesi')].map(input => {
        const key = `${input.dataset.tanggal}|${input.dataset.sesi}`;
        const sebelumnya = koreksiAwal.has(key);
        if (input.checked === sebelumnya) return null;
        return { tanggal: input.dataset.tanggal, sesi: input.dataset.sesi, hadir: input.checked };
    }).filter(Boolean);
    if (!nip || !lokasi || !catatan) {
        showToast('Personel, lokasi, dan alasan koreksi wajib diisi.', 'error');
        return;
    }
    if (!perubahan.length) {
        showToast('Belum ada perubahan pada kalender.', 'info');
        return;
    }
    const tambah = perubahan.filter(item => item.hadir).length;
    const hapus = perubahan.length - tambah;
    if (!confirm(`Simpan koreksi kehadiran?\n\nTambah: ${tambah} sesi\nHapus: ${hapus} sesi\nLokasi: ${lokasi}`)) return;
    const btn = document.getElementById('btnSimpanKoreksi');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    try {
        const res = await callSupabaseRpc('simpan_koreksi_kehadiran', {
            p_nip: nip,
            p_lokasi: lokasi,
            p_perubahan: perubahan,
            p_catatan: catatan
        });
        if (res.status !== 'success') throw new Error(res.message || 'Database menolak koreksi. Pastikan migrasi Fase 10 sudah diterapkan.');
        showToast('Kehadiran berhasil diperbarui.', 'success');
        await loadRiwayatData();
        await muatKoreksiBulanan();
    } catch (error) {
        showToast(error.message || 'Gagal menyimpan koreksi.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i>Simpan Perubahan';
    }
}

async function simpanKehadiranHistoris() {
    const nip = document.getElementById('koreksiPersonel').value;
    const bulan = document.getElementById('historisBulan').value;
    const lokasi = document.getElementById('koreksiLokasi').value.trim();
    const jumlah = Number.parseInt(document.getElementById('historisJumlahHari').value, 10);
    const catatan = document.getElementById('historisCatatan').value.trim();
    if (!nip || !bulan || !lokasi || !jumlah || !catatan) {
        showToast('Lengkapi personel, bulan, lokasi, jumlah hari, dan sumber data.', 'error');
        return;
    }
    const [tahun, nomorBulan] = bulan.split('-').map(Number);
    const jumlahHariBulan = new Date(tahun, nomorBulan, 0).getDate();
    if (jumlah < 1 || jumlah > jumlahHariBulan) {
        showToast(`Jumlah hari untuk bulan tersebut harus 1–${jumlahHariBulan}.`, 'error');
        return;
    }
    if (!confirm(`Catat ${jumlah} hari historis tanpa tanggal pasti untuk bulan ${bulan}?\n\nData ini hanya menambah hari kumulatif kelayakan.`)) return;
    const btn = document.getElementById('btnSimpanHistoris');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    try {
        const res = await callSupabaseRpc('simpan_kehadiran_historis', {
            p_nip: nip,
            p_bulan: `${bulan}-01`,
            p_lokasi: lokasi,
            p_jumlah_hari: jumlah,
            p_catatan: catatan
        });
        if (res.status !== 'success') throw new Error(res.message || 'Database menolak pencatatan historis.');
        showToast('Kehadiran historis berhasil dicatat.', 'success');
        document.getElementById('historisJumlahHari').value = '';
        document.getElementById('historisCatatan').value = '';
    } catch (error) {
        showToast(error.message || 'Gagal mencatat kehadiran historis.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-plus mr-1"></i>Catat Kredit Historis';
    }
}

// ==========================================
// POPULATE FILTER DROPDOWNS
// ==========================================
function populateFilterDropdowns() {
    // Tahun: daftar tetap 6 tahun terakhir. Data tetap dimuat per periode.
    const tahunSelect = document.getElementById('filterTahun');
    const tahunTerpilih = tahunSelect.value;
    const tahunSekarang = new Date().getFullYear();
    tahunSelect.innerHTML = '<option value="">Semua Tahun</option>' +
        Array.from({ length: 6 }, (_, i) => tahunSekarang - i)
            .map(t => `<option value="${t}">${t}</option>`).join('');
    tahunSelect.value = tahunTerpilih;

    // Populate lokasi
    const lokasiSelect = document.getElementById('filterLokasi');
    const lokasiTerpilih = lokasiSelect.value;
    const lokasiSet = new Set();
    riwayatData.forEach(r => {
        if (r.lokasi) lokasiSet.add(r.lokasi);
    });
    const lokasiList = Array.from(lokasiSet).sort();
    lokasiSelect.innerHTML = '<option value="">Semua Lokasi</option>' +
        lokasiList.map(l => `<option value="${escapeAttribute(l)}">${escapeHTML(l)}</option>`).join('');
    lokasiSelect.value = lokasiList.includes(lokasiTerpilih) ? lokasiTerpilih : '';

    // Populate organisasi
    const orgSelect = document.getElementById('filterOrganisasi');
    const orgTerpilih = orgSelect.value;
    const orgSet = new Set();
    riwayatData.forEach(r => {
        if (r.organisasi) orgSet.add(r.organisasi);
    });
    const orgList = Array.from(orgSet).sort();
    orgSelect.innerHTML = '<option value="">Semua Organisasi</option>' +
        orgList.map(o => `<option value="${escapeAttribute(o)}">${escapeHTML(o)}</option>`).join('');
    orgSelect.value = orgList.includes(orgTerpilih) ? orgTerpilih : '';
}

// ==========================================
// IDENTITAS LAPORAN RESMI (KOP & TTD)
// ==========================================

const IDENTITAS_LAPORAN_KEY = 'relawan_laporan_identitas';

function getIdentitasLaporan() {
    try {
        return JSON.parse(localStorage.getItem(IDENTITAS_LAPORAN_KEY) || 'null') || {};
    } catch (e) {
        return {};
    }
}

function simpanIdentitasLaporan() {
    const data = {
        lembaga: document.getElementById('identLemBaga').value.trim(),
        pjNama: document.getElementById('identPjNama').value.trim(),
        pjJabatan: document.getElementById('identPjJabatan').value.trim(),
        ttdJabatan: document.getElementById('identNipJabatan').value.trim()
    };
    localStorage.setItem(IDENTITAS_LAPORAN_KEY, JSON.stringify(data));
    showToast("Identitas laporan tersimpan.", "success");
    tutupModalIdentitas();
}

function muatIdentitasLaporan() {
    const data = getIdentitasLaporan();
    const set = (id, v) => {
        const el = document.getElementById(id);
        if (el && v) el.value = v;
    };
    set('identLemBaga', data.lembaga);
    set('identPjNama', data.pjNama);
    set('identPjJabatan', data.pjJabatan);
    set('identNipJabatan', data.ttdJabatan);
}

function bukaModalIdentitas() {
    muatIdentitasLaporan();
    document.getElementById('modalIdentitas').classList.remove('hidden');
}

function tutupModalIdentitas() {
    document.getElementById('modalIdentitas').classList.add('hidden');
}

function formatTanggalID(dateStr) {
    if (typeof formatTanggalDMY === 'function') return formatTanggalDMY(dateStr, dateStr || '-');
    if (dateStr === null || dateStr === undefined || dateStr === '') return dateStr;
    if (dateStr instanceof Date) {
        if (Number.isNaN(dateStr.getTime())) return '-';
        return `${String(dateStr.getDate()).padStart(2, '0')}/${String(dateStr.getMonth() + 1).padStart(2, '0')}/${dateStr.getFullYear()}`;
    }
    const teks = String(dateStr).trim();
    const cocok = teks.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (cocok) return `${cocok[3]}/${cocok[2]}/${cocok[1]}`;
    return teks;
}

// ==========================================
// LOAD DATA RIWAYAT
// ==========================================
const riwayatPeriodeCache = new Map();
let riwayatMasterPromise = null;
let riwayatPermintaanTerakhir = 0;

function akhirBulanRiwayat(kunci) {
    const [tahun, bulan] = kunci.split('-').map(Number);
    return new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10);
}

// Periode ditentukan dari filter: tanggal > bulan+tahun > tahun > bulan berjalan.
function periodeRiwayatDariFilter() {
    const tanggal = document.getElementById('filterTanggal').value;
    const bulan = document.getElementById('filterBulan').value;
    const tahun = document.getElementById('filterTahun').value;

    if (tanggal) return { key: `hari:${tanggal}`, mulai: tanggal, selesai: tanggal };

    const tahunAktif = tahun || String(new Date().getFullYear());
    if (bulan) {
        const kunci = `${tahunAktif}-${bulan}`;
        return { key: `bulan:${kunci}`, mulai: `${kunci}-01`, selesai: akhirBulanRiwayat(kunci) };
    }
    if (tahun) return { key: `tahun:${tahun}`, mulai: `${tahun}-01-01`, selesai: `${tahun}-12-31` };

    const sekarang = new Date();
    const kunci = `${sekarang.getFullYear()}-${String(sekarang.getMonth() + 1).padStart(2, '0')}`;
    return { key: `bulan:${kunci}`, mulai: `${kunci}-01`, selesai: akhirBulanRiwayat(kunci) };
}

function muatMasterRiwayat() {
    if (!riwayatMasterPromise) {
        riwayatMasterPromise = supabaseFetchAll('v_personel_terpadu_v3?select=nip,nama,jabatan,asal_organisasi,zona_asal,kategori_personel&kategori_personel=eq.reguler&order=nama.asc')
            .then(res => {
                if (res.status === 'success') {
                    koreksiMasterData = res.data || [];
                    riwayatMasterNips = new Set(koreksiMasterData.map(row => String(row.nip || '')));
                    riwayatMasterByNip = new Map(koreksiMasterData
                        .map(row => [String(row.nip || '').trim(), row])
                        .filter(([nip]) => nip));
                }
                return res;
            })
            .catch(err => {
                riwayatMasterPromise = null;
                throw err;
            });
    }
    return riwayatMasterPromise;
}

async function ambilLogPeriodeRiwayat(periode) {
    if (riwayatPeriodeCache.has(periode.key)) return riwayatPeriodeCache.get(periode.key);

    const url = await terapkanFilterLokasi(
        'v_log_absensi_operasional?select=id,tanggal,sesi,lokasi,nip,nama,bidang,organisasi,terhubung' +
        `&tanggal=gte.${periode.mulai}&tanggal=lte.${periode.selesai}` +
        '&order=tanggal.desc,id.desc'
    );
    const res = await supabaseFetchAll(url);
    if (res.status !== 'success') throw new Error(res.message || 'Gagal mengambil data riwayat.');

    const rows = res.data || [];
    riwayatPeriodeCache.set(periode.key, rows);
    return rows;
}

function bacaFilterSumberDariUrl() {
    const sumber = new URLSearchParams(window.location.search).get('sumber');
    const select = document.getElementById('filterSumber');
    if (select && ['semua', 'log', 'tetap_pj', 'temporer_pj'].includes(sumber)) select.value = sumber;
}

function sumberRiwayatDipilih() {
    const nilai = document.getElementById('filterSumber')?.value || 'semua';
    return ['semua', 'log', 'tetap_pj', 'temporer_pj'].includes(nilai) ? nilai : 'semua';
}

function barisHasilRpc(res) {
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.raw)) return res.raw;
    if (Array.isArray(res?.data)) return res.data;
    return [];
}

// admin_riwayat_tetap membatasi satu panggilan maksimal 93 hari (selisih tanggal).
// Riwayat admin bisa memilih satu bulan/tahun penuh, jadi rentang dipecah aman.
function pecahRentangRiwayat(mulai, selesai, maksHari = 93) {
    if (!mulai || !selesai || String(mulai) > String(selesai)) return [];
    const satuHari = 86400000;
    const potongan = [];
    let awal = String(mulai);
    const batasAkhir = String(selesai);
    while (awal <= batasAkhir) {
        const batas = new Date(Date.parse(awal + 'T00:00:00Z') + maksHari * satuHari).toISOString().slice(0, 10);
        const akhir = batas < batasAkhir ? batas : batasAkhir;
        potongan.push({ mulai: awal, selesai: akhir });
        if (akhir >= batasAkhir) break;
        awal = new Date(Date.parse(akhir + 'T00:00:00Z') + satuHari).toISOString().slice(0, 10);
    }
    return potongan;
}

function normalisasiTemporerPj(row) {
    return {
        id: row.id,
        tanggal: row.tanggal,
        sesi: row.sesi,
        lokasi: row.lokasi_tugas || row.lokasi || '',
        nama: row.nama || '',
        nip: row.nip || '',
        organisasi: row.organisasi || 'Temporer / Kerja Bakti',
        bidang: row.bidang || row.keterangan || '',
        keterangan: row.keterangan || '',
        oleh_pj: row.oleh_pj || '',
        status_kehadiran: row.status || 'hadir',
        _sumber: 'temporer_pj'
    };
}

function normalisasiTetapPj(row) {
    const nip = String(row.nip || '').trim();
    const master = nip ? riwayatMasterByNip.get(nip) : null;
    return {
        id: `tetap_pj:${row.tanggal || ''}-${row.sesi || ''}-${row.lokasi_tugas || row.lokasi || ''}-${nip}`,
        tanggal: row.tanggal,
        sesi: row.sesi,
        lokasi: row.lokasi_tugas || row.lokasi || '',
        nip,
        nama: row.nama || master?.nama || nip || '-',
        organisasi: master?.asal_organisasi || 'Relawan Tetap',
        bidang: row.bidang || master?.keterampilan || master?.jabatan || 'Relawan Tetap',
        status_kehadiran: row.status || 'hadir',
        jam_masuk: row.jam_masuk || '',
        jam_keluar: row.jam_keluar || '',
        zona: row.zona || '',
        keterangan: row.catatan || '',
        _sumber: 'tetap_pj'
    };
}

function lengkapiTetapDariMaster(rows) {
    return (rows || []).map(row => {
        const master = riwayatMasterByNip.get(String(row.nip || '').trim());
        if (!master) return row;
        return {
            ...row,
            nama: row.nama || master.nama || row.nip || '-',
            organisasi: master.asal_organisasi || row.organisasi,
            bidang: row.bidang || master.keterampilan || master.jabatan
        };
    });
}

async function ambilTemporerPjPeriode(periode) {
    const admin = typeof userIsAdmin === 'function' && userIsAdmin();
    if (admin) {
        if (typeof callSupabaseRpc !== 'function') return [];
        try {
            const res = await callSupabaseRpc('admin_riwayat_pj_temporer', {
                p_dari: periode.mulai,
                p_sampai: periode.selesai,
                p_lokasi: null,
                p_sesi: null
            });
            if (res && res.status && res.status !== 'success') throw new Error(res.message || 'Gagal mengambil riwayat temporer PJ.');
            return barisHasilRpc(res).map(normalisasiTemporerPj);
        } catch (err) {
            console.warn('Gagal memuat temporer PJ:', err);
            showToast('Riwayat temporer PJ belum bisa dimuat: ' + (err.message || 'error'), 'error');
            return [];
        }
    }

    // Koordinator: view security_invoker + filter lokasi (bukan RPC khusus admin).
    try {
        let url = 'v_absen_pj_dashboard?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi,kategori&kategori=eq.temporer' +
            `&tanggal=gte.${encodeURIComponent(periode.mulai)}&tanggal=lte.${encodeURIComponent(periode.selesai)}&order=tanggal.desc`;
        url = await terapkanFilterLokasi(url);
        const res = await supabaseFetchAll(url);
        if (res.status !== 'success') return [];
        return (res.data || []).map(row => normalisasiTemporerPj({
            id: `temporer_pj:${row.tanggal || ''}-${row.sesi || ''}-${row.lokasi || ''}-${row.nama || ''}`,
            tanggal: row.tanggal,
            sesi: row.sesi,
            lokasi_tugas: row.lokasi,
            nip: row.nip,
            nama: row.nama,
            bidang: row.bidang,
            organisasi: row.organisasi,
            keterangan: ''
        }));
    } catch (err) {
        console.warn('Gagal memuat temporer PJ (view):', err);
        return [];
    }
}

async function ambilTetapPjPeriode(periode) {
    const admin = typeof userIsAdmin === 'function' && userIsAdmin();
    if (admin) {
        if (typeof callSupabaseRpc !== 'function') return [];
        try {
            const potongan = pecahRentangRiwayat(periode.mulai, periode.selesai, 93);
            const hasil = await Promise.all(potongan.map(bagian =>
                callSupabaseRpc('admin_riwayat_tetap', {
                    p_dari: bagian.mulai,
                    p_sampai: bagian.selesai,
                    p_lokasi: null
                })
            ));
            const rows = [];
            for (const res of hasil) {
                if (res && res.status && res.status !== 'success') throw new Error(res.message || 'Gagal mengambil riwayat relawan tetap.');
                rows.push(...barisHasilRpc(res));
            }
            return rows.map(normalisasiTetapPj);
        } catch (err) {
            console.warn('Gagal memuat riwayat tetap PJ:', err);
            showToast('Riwayat relawan tetap belum bisa dimuat: ' + (err.message || 'error'), 'error');
            return [];
        }
    }

    // Koordinator: hanya baris hadir pada lokasi proyeknya lewat view security_invoker.
    try {
        let url = 'v_absen_pj_dashboard?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi,kategori&kategori=eq.tetap' +
            `&tanggal=gte.${encodeURIComponent(periode.mulai)}&tanggal=lte.${encodeURIComponent(periode.selesai)}&order=tanggal.desc`;
        url = await terapkanFilterLokasi(url);
        const res = await supabaseFetchAll(url);
        if (res.status !== 'success') return [];
        return (res.data || []).map(row => normalisasiTetapPj({
            ...row,
            lokasi_tugas: row.lokasi,
            status: 'hadir'
        }));
    } catch (err) {
        console.warn('Gagal memuat tetap PJ (view):', err);
        return [];
    }
}

async function muatRiwayatGabungan(periode) {
    const sumber = sumberRiwayatDipilih();
    const jobLog = (sumber === 'log' || sumber === 'semua')
        ? ambilLogPeriodeRiwayat(periode).then(rows => (rows || []).map(r => ({ ...r, _sumber: 'log' })))
        : Promise.resolve([]);
    const jobTetap = (sumber === 'tetap_pj' || sumber === 'semua')
        ? ambilTetapPjPeriode(periode)
        : Promise.resolve([]);
    const jobTemporer = (sumber === 'temporer_pj' || sumber === 'semua')
        ? ambilTemporerPjPeriode(periode)
        : Promise.resolve([]);

    const [logRows, tetapRows, temporerRows] = await Promise.all([
        jobLog,
        jobTetap,
        jobTemporer,
        muatMasterRiwayat().catch(() => null)
    ]);
    return [...logRows, ...lengkapiTetapDariMaster(tetapRows), ...temporerRows];
}

async function terapkanFilterRiwayat() {
    const periode = periodeRiwayatDariFilter();
    const token = ++riwayatPermintaanTerakhir;
    const loading = document.getElementById('loadingOverlay');
    loading.classList.remove('hidden');

    try {
        const [rows] = await Promise.all([
            muatRiwayatGabungan(periode),
            muatMasterRiwayat().catch(() => null)
        ]);
        if (token !== riwayatPermintaanTerakhir) return;

        riwayatData = rows;
        populateFilterDropdowns();
        jalankanFilterDanSortRiwayat();
    } catch (err) {
        if (token === riwayatPermintaanTerakhir) {
            showToast(err.message || "Gagal mengambil data riwayat.", "error");
        }
    } finally {
        if (token === riwayatPermintaanTerakhir) loading.classList.add('hidden');
    }
}

async function loadRiwayatData() {
    const loading = document.getElementById('loadingOverlay');
    loading.classList.remove('hidden');

    const periode = periodeRiwayatDariFilter();
    riwayatPeriodeCache.delete(periode.key);

    try {
        const [rows] = await Promise.all([
            muatRiwayatGabungan(periode),
            muatMasterRiwayat().catch(() => null)
        ]);
        riwayatData = rows;
        populateFilterDropdowns();
        jalankanFilterDanSortRiwayat();
        return true;
    } catch (err) {
        showToast(err.message || "Gagal mengambil data riwayat.", "error");
        return false;
    } finally {
        loading.classList.add('hidden');
    }
}

// ==========================================
// FILTER & SORT
// ==========================================
function resetFilter() {
    document.getElementById('filterTanggal').value = '';
    document.getElementById('filterBulan').value = '';
    document.getElementById('filterTahun').value = '';
    document.getElementById('filterLokasi').value = '';
    document.getElementById('filterOrganisasi').value = '';
    document.getElementById('filterCari').value = '';
    const sort = document.getElementById('sortRiwayat');
    const limit = document.getElementById('limitRiwayat');
    if (sort) sort.value = 'tanggal_desc';
    if (limit) limit.value = '50';
    const filterYatim = document.getElementById('filterYatim');
    if (filterYatim) filterYatim.checked = false;
    const filterSumber = document.getElementById('filterSumber');
    if (filterSumber) filterSumber.value = 'semua';
    activeExcelFilters = {};
    activeSortColumn = null;
    activeSortDirection = 'asc';
    riwayatSortMode = 'tanggal_desc';
    riwayatRowsPerPage = 50;
    riwayatCurrentPage = 1;
    terapkanFilterRiwayat();
}

function jalankanFilterDanSortRiwayat() {
    const filterTgl = document.getElementById('filterTanggal').value;
    const filterBln = document.getElementById('filterBulan').value;
    const filterThn = document.getElementById('filterTahun').value;
    const filterLok = document.getElementById('filterLokasi').value;
    const filterOrg = document.getElementById('filterOrganisasi').value;
    const globalKey = document.getElementById('filterCari').value.toLowerCase();
    const hanyaYatim = document.getElementById('filterYatim')?.checked || false;

    let filtered = riwayatData.filter(r => {
        // Filter tanggal spesifik
        let matchTgl = filterTgl ? r.tanggal === filterTgl : true;

        // Filter bulan
        let matchBln = true;
        if (filterBln && r.tanggal) {
            matchBln = r.tanggal.split('-')[1] === filterBln;
        }

        // Filter tahun
        let matchThn = true;
        if (filterThn && r.tanggal) {
            matchThn = r.tanggal.split('-')[0] === filterThn;
        }

        // Filter lokasi
        let matchLok = filterLok ? (r.lokasi === filterLok) : true;

        // Filter organisasi
        let matchOrg = filterOrg ? (r.organisasi === filterOrg) : true;

        // Pencarian global
        let matchGlobal = globalKey ? [r.nama, r.nip, r.organisasi, r.lokasi, r.sesi]
            .some(value => String(value || '').toLowerCase().includes(globalKey)) : true;

        const matchYatim = hanyaYatim ? (r._sumber === 'log' && !riwayatMasterNips.has(String(r.nip || ''))) : true;

        return matchTgl && matchBln && matchThn && matchLok && matchOrg && matchGlobal && matchYatim;
    });

    // Filter berdasarkan pop-up Excel (Checkbox kolom aktif)
    Object.keys(activeExcelFilters).forEach(col => {
        const allowedVals = activeExcelFilters[col];
        filtered = filtered.filter(item => allowedVals.includes(item[col] || '-'));
    });

    // Sorting dari filter kolom atau dropdown terpadu.
    if (activeSortColumn) {
        filtered = RelawanTable.sortRows(filtered, activeSortColumn, activeSortDirection);
    } else {
        const sortMode = document.getElementById('sortRiwayat')?.value || riwayatSortMode || 'tanggal_desc';
        riwayatSortMode = sortMode;
        const splitAt = sortMode.lastIndexOf('_');
        const key = splitAt > 0 ? sortMode.slice(0, splitAt) : 'tanggal';
        const direction = sortMode.endsWith('_asc') ? 'asc' : 'desc';
        filtered = RelawanTable.sortRows(filtered, key, direction, { numeric: true });
    }

    riwayatFilteredData = filtered;
    riwayatCurrentPage = 1;
    renderTabelRiwayat(riwayatFilteredData);
    updateSummaryCards(filtered);
}

function ubahUrutanRiwayat() {
    activeSortColumn = null;
    activeSortDirection = 'asc';
    riwayatSortMode = document.getElementById('sortRiwayat')?.value || 'tanggal_desc';
    jalankanFilterDanSortRiwayat();
}

function ubahBatasRiwayat() {
    riwayatRowsPerPage = Math.max(25, Number.parseInt(document.getElementById('limitRiwayat')?.value, 10) || 50);
    riwayatCurrentPage = 1;
    renderTabelRiwayat(riwayatFilteredData);
}

function ubahHalamanRiwayat(delta) {
    const totalPages = Math.max(1, Math.ceil(riwayatFilteredData.length / riwayatRowsPerPage));
    riwayatCurrentPage = Math.min(totalPages, Math.max(1, riwayatCurrentPage + Number(delta || 0)));
    renderTabelRiwayat(riwayatFilteredData);
}

// ==========================================
// SUMMARY CARDS
// ==========================================
function updateSummaryCards(data) {
    // Total data
    document.getElementById('summaryTotal').textContent = data.length.toLocaleString('id-ID');
    const yatim = data.filter(row => row._sumber === 'log' && !riwayatMasterNips.has(String(row.nip || ''))).length;
    const summaryYatim = document.getElementById('summaryYatim');
    if (summaryYatim) summaryYatim.textContent = yatim.toLocaleString('id-ID');

    // Relawan unik
    const namaUnik = new Set();
    data.forEach(r => {
        if (r.nama) namaUnik.add(r.nama);
    });
    document.getElementById('summaryUnik').textContent = namaUnik.size.toLocaleString('id-ID');

    // Lokasi unik
    const lokasiUnik = new Set();
    data.forEach(r => {
        if (r.lokasi) lokasiUnik.add(r.lokasi);
    });
    document.getElementById('summaryLokasi').textContent = lokasiUnik.size.toLocaleString('id-ID');

    // Periode
    if (data.length > 0) {
        const tanggalList = data.map(r => r.tanggal).filter(t => t).sort();
        const tglAwal = tanggalList[0];
        const tglAkhir = tanggalList[tanggalList.length - 1];
        if (tglAwal === tglAkhir) {
            document.getElementById('summaryPeriode').textContent = formatTanggalID(tglAwal);
        } else {
            document.getElementById('summaryPeriode').textContent = `${formatTanggalID(tglAwal)} - ${formatTanggalID(tglAkhir)}`;
        }
    } else {
        document.getElementById('summaryPeriode').textContent = '-';
    }
}

// ==========================================
// RENDER TABEL
// ==========================================
function renderTabelRiwayat(data, tampilkanSemua = false) {
    const tbody = document.getElementById('riwayatBody');
    const pageState = tampilkanSemua
        ? RelawanTable.paginate(data, 1, Math.max(1, data.length))
        : RelawanTable.paginate(data, riwayatCurrentPage, riwayatRowsPerPage);
    if (!tampilkanSemua) riwayatCurrentPage = pageState.page;

    const totalItems = pageState.total;
    const startIndex = pageState.start;
    const endIndex = pageState.end;
    const rows = pageState.rows;

    RelawanTable.updatePagination({
        info: 'totalDataInfo',
        pageInfo: 'pageInfo',
        prev: 'btnRiwayatPrev',
        next: 'btnRiwayatNext',
        total: totalItems,
        page: pageState.page,
        pageSize: pageState.pageSize,
        showAll: tampilkanSemua,
        formatInfo: state => `Baris ${state.startLabel}-${state.end} dari ${state.total.toLocaleString('id-ID')} riwayat`
    });

    const checkAllBtn = document.getElementById('checkAll');
    if (checkAllBtn) checkAllBtn.checked = false;
    toggleBulkActionBanner();

    if (totalItems === 0) {
        tbody.innerHTML = RelawanTable.emptyRow(8, 'Tidak ada data absensi yang sesuai filter.');
        return;
    }

    let html = '';
    rows.forEach((r, idx) => {
        const noUrut = startIndex + idx + 1;
        const idAttr = escapeAttribute(r.id);
        const tanggalAttr = escapeAttribute(r.tanggal);
        const sesiNormal = r.sesi === 'Siang' ? 'Pagi' : r.sesi;
        const sesiAttr = escapeAttribute(sesiNormal);
        const lokasiAttr = escapeAttribute(r.lokasi);
        const orgAttr = escapeAttribute(r.organisasi);
        const nipAttr = escapeAttribute(r.nip || '');
        const namaAttr = escapeAttribute(r.nama || '');
        const isTemporerPj = r._sumber === 'temporer_pj';
        const isTetapPj = r._sumber === 'tetap_pj';
        const isPj = isTemporerPj || isTetapPj;
        const belumTerhubung = !isPj && !riwayatMasterNips.has(String(r.nip || ''));
        const tanggalTampil = escapeHTML(formatTanggalID(r.tanggal));
        const sesiTampil = escapeHTML(sesiNormal);
        const namaTampil = escapeHTML(r.nama);
        const lokasiTampil = escapeHTML(r.lokasi);
        const orgTampil = escapeHTML(r.organisasi);
        const badgeSumber = isTetapPj
            ? '<span class="ml-2 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-black">TETAP PJ</span>'
            : isTemporerPj
                ? '<span class="ml-2 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-black">TEMPORER PJ</span>'
                : '<span class="ml-2 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 text-[9px] font-black">LOG</span>';
        const statusKehadiran = String(r.status_kehadiran || '').toLowerCase();
        const labelStatus = {
            hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alpha: 'Alpha',
            dinas_luar: 'Dinas Luar', setengah_hari: 'Setengah Hari'
        }[statusKehadiran] || '';
        const badgeKehadiran = isPj && labelStatus
            ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[9px] font-black">${escapeHTML(labelStatus.toUpperCase())}</span>`
            : '';

        html += `
            <tr class="${belumTerhubung ? 'bg-rose-50/70 dark:bg-rose-500/5' : ''} hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                <td class="admin-only no-print px-4 py-3 text-center bg-slate-50 dark:bg-slate-800/50 border-r border-slate-100 dark:border-slate-700/50">
                    ${isPj
                        ? '<span class="text-[10px] font-bold text-indigo-500" title="Data PJ dikelola dari halaman PJ">PJ</span>'
                        : '<input type="checkbox" class="log-checkbox w-4 h-4 accent-primary cursor-pointer" value="' + idAttr + '" onchange="toggleBulkActionBanner()">'}
                </td>
                <td class="px-4 py-3 text-center font-bold text-slate-400 bg-slate-50 dark:bg-slate-800/50 border-r border-slate-100 dark:border-slate-700/50">${noUrut}</td>
                <td class="px-4 py-3 text-xs text-slate-500 font-mono">${tanggalTampil}</td>
                <td class="px-4 py-3 font-bold text-slate-800 dark:text-slate-100">${namaTampil}${belumTerhubung ? '<span class="ml-2 px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[9px] font-black">BELUM TERHUBUNG</span>' : ''}${badgeSumber}${badgeKehadiran}</td>
                <td class="px-4 py-3 font-bold ${(r.sesi === 'Pagi' || r.sesi === 'Siang') ? 'text-orange-500' : 'text-indigo-600'}">${sesiTampil}</td>
                <td class="px-4 py-3 text-slate-600 dark:text-slate-300 text-xs">${lokasiTampil}</td>
                <td class="px-4 py-3 text-slate-600 dark:text-slate-300 text-xs font-semibold">${orgTampil}</td>
                <td class="admin-only no-print px-4 py-3 text-center">
                    ${isPj
                        ? `<button onclick="hapusBarisPjDariTombol(this)" data-sumber="${escapeAttribute(r._sumber)}" data-id="${idAttr}" data-nip="${nipAttr}" data-nama="${namaAttr}" data-tanggal="${tanggalAttr}" data-sesi="${sesiAttr}" data-lokasi="${lokasiAttr}" class="bg-red-100 text-red-700 hover:bg-red-200 text-xs font-bold p-2 rounded-lg transition-colors shadow-sm" title="Hapus absen PJ (salah catat)"><i class="fa-solid fa-trash"></i></button>`
                        : `<div class="flex items-center justify-center gap-2">
                        <button onclick="bukaModalEditLogDariTombol(this)" data-id="${idAttr}" data-nip="${nipAttr}" data-nama="${namaAttr}" data-tanggal="${tanggalAttr}" data-sesi="${sesiAttr}" data-lokasi="${lokasiAttr}" data-org="${orgAttr}" class="bg-blue-100 text-blue-700 hover:bg-blue-200 text-xs font-bold p-2 rounded-lg transition-colors shadow-sm" title="Edit atau hubungkan personel">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button onclick="deleteSingleLogDariTombol(this)" data-id="${idAttr}" class="bg-red-100 text-red-700 hover:bg-red-200 text-xs font-bold p-2 rounded-lg transition-colors shadow-sm" title="Hapus">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>`}
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

// ==========================================
// ZONA EDIT DATA RIWAYAT
// ==========================================
function bukaModalEditLogDariTombol(button) {
    bukaModalEditLog(
        button.dataset.id || '',
        button.dataset.nip || '',
        button.dataset.nama || '',
        button.dataset.tanggal || '',
        button.dataset.sesi || '',
        button.dataset.lokasi || '',
        button.dataset.org || ''
    );
}

function bukaModalEditLog(id, nip, nama, tgl, sesi, lokasi, org) {
    document.getElementById('editLogId').value = id;
    document.getElementById('editLogNipLama').value = nip;
    const personelSelect = document.getElementById('editLogPersonel');
    personelSelect.innerHTML = `<option value="">Pertahankan: ${escapeHTML(nama || '-')} — ${escapeHTML(nip || 'NIP kosong')}</option>`
        + koreksiMasterData.map(row => `<option value="${escapeAttribute(row.nip)}">${escapeHTML(row.nama)} — ${escapeHTML(row.asal_organisasi || '-')}</option>`).join('');
    personelSelect.value = riwayatMasterNips.has(String(nip || '')) ? String(nip) : '';
    document.getElementById('editLogTanggal').value = tgl;
    document.getElementById('editLogSesi').value = sesi;
    document.getElementById('editLogLokasi').value = lokasi;
    document.getElementById('editLogOrg').value = org;

    document.getElementById('modalEditLog').classList.remove('hidden');
}

function sinkronkanPersonelEditLog() {
    const nip = document.getElementById('editLogPersonel')?.value || '';
    const personel = koreksiMasterData.find(row => String(row.nip) === nip);
    if (personel) document.getElementById('editLogOrg').value = personel.asal_organisasi || '';
}

function tutupModalEditLog() {
    document.getElementById('modalEditLog').classList.add('hidden');
}

async function simpanEditLog() {
    if (!userIsAdmin()) {
        showToast("Hanya admin yang boleh mengubah riwayat.", "error");
        return;
    }
    const id = document.getElementById('editLogId').value;
    const tgl = document.getElementById('editLogTanggal').value;
    const sesi = document.getElementById('editLogSesi').value;
    const lokasi = document.getElementById('editLogLokasi').value;
    const org = document.getElementById('editLogOrg').value;
    const personelNip = document.getElementById('editLogPersonel')?.value || '';

    const btn = document.getElementById('btnSimpanEditLog');
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
    btn.disabled = true;

    const payload = { tanggal: tgl, sesi: sesi, lokasi: lokasi, organisasi: org };
    if (personelNip) {
        const personel = koreksiMasterData.find(row => String(row.nip) === personelNip);
        if (!personel) {
            showToast('Profil personel tujuan tidak ditemukan.', 'error');
            btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Perubahan';
            btn.disabled = false;
            return;
        }
        payload.nip = personel.nip;
        payload.nama = personel.nama;
        payload.bidang = personel.jabatan || '';
        payload.organisasi = personel.asal_organisasi || org;
    }

    try {
        const res = await supabaseFetch(`log_absensi?id=eq.${encodeURIComponent(id)}`, 'PATCH', payload);
        if (res.status === "success" || res.status === 204 || res.status === 201) {
            showToast("Riwayat absen berhasil diperbarui!", "success");
            tutupModalEditLog();
            loadRiwayatData();
        } else {
            throw new Error(res.message || "Gagal update");
        }
    } catch (err) {
        showToast(err.message || "Terjadi kesalahan saat mengupdate.", "error");
    } finally {
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Perubahan';
        btn.disabled = false;
    }
}

// ==========================================
// ZONA HAPUS MASSAL & EXPORT CSV
// ==========================================
function toggleAll(source) {
    document.querySelectorAll('.log-checkbox').forEach(cb => cb.checked = source.checked);
    toggleBulkActionBanner();
}

function batalkanSeleksi() {
    document.querySelectorAll('.log-checkbox').forEach(cb => cb.checked = false);
    const checkAllBtn = document.getElementById('checkAll');
    if (checkAllBtn) checkAllBtn.checked = false;
    toggleBulkActionBanner();
}

function toggleBulkActionBanner() {
    const count = document.querySelectorAll('.log-checkbox:checked').length;
    const banner = document.getElementById('bulkActionBanner');
    if (count > 0) {
        banner.classList.remove('hidden');
        document.getElementById('selectedCount').innerText = count;
    } else {
        banner.classList.add('hidden');
        const checkAllBtn = document.getElementById('checkAll');
        if (checkAllBtn) checkAllBtn.checked = false;
    }
}

async function deleteSingleLog(id) {
    if (!userIsAdmin()) {
        showToast("Hanya admin yang boleh menghapus riwayat.", "error");
        return;
    }
    if (!confirm("Hapus data absen ini secara permanen?")) return;
    let loading = showToast("Menghapus data...", "loading");
    try {
        const res = await supabaseFetch(`log_absensi?id=eq.${encodeURIComponent(id)}`, 'DELETE');
        loading.remove();
        if (res.status === "success" || res.status === 204 || res.status === 201) {
            showToast("Data absen berhasil dihapus!", "success");
            loadRiwayatData();
        } else {
            throw new Error(res.message || "Database menolak penghapusan");
        }
    } catch (err) {
        if (loading) loading.remove();
        showToast("Terjadi kesalahan jaringan.", "error");
    }
}

function deleteSingleLogDariTombol(button) {
    deleteSingleLog(button.dataset.id || '');
}

async function hapusBarisPjDariTombol(button) {
    if (!userIsAdmin()) {
        showToast("Hanya admin yang boleh menghapus riwayat.", "error");
        return;
    }
    const sumber = button.dataset.sumber || '';
    const nama = button.dataset.nama || '-';
    const tanggal = button.dataset.tanggal || '';
    const sesi = button.dataset.sesi || '';
    const lokasi = button.dataset.lokasi || '-';
    const label = sumber === 'temporer_pj' ? 'Temporer PJ / Kerja Bakti' : 'PJ Relawan Tetap';
    const tanggalTampil = formatTanggalID(tanggal);
    if (!confirm(`Hapus absen ${label}\n${nama}\n${tanggalTampil} • ${sesi} • ${lokasi}?\n\nAbsen ini dihapus permanen. Riwayat lain dan penugasan tidak ikut terhapus.`)) return;

    let loading = showToast("Menghapus absen PJ...", "loading");
    try {
        const res = sumber === 'temporer_pj'
            ? await callSupabaseRpc('admin_hapus_absen_pj_temporer', { p_id: Number(button.dataset.id) })
            : await callSupabaseRpc('admin_hapus_absen_pj_tetap', {
                p_nip: button.dataset.nip || '',
                p_tanggal: tanggal,
                p_sesi: sesi
            });
        if (!res || res.status !== 'success') {
            throw new Error(res?.message || 'Database menolak penghapusan');
        }
        loading.remove();
        showToast(`Absen ${nama} (${tanggalTampil} ${sesi}) berhasil dihapus.`, "success");
        await loadRiwayatData();
    } catch (err) {
        loading.remove();
        showToast(err.message || "Gagal menghapus absen PJ.", "error");
    }
}

async function deleteBulkLogs() {
    if (!userIsAdmin()) {
        showToast("Hanya admin yang boleh menghapus riwayat.", "error");
        return;
    }
    const checked = document.querySelectorAll('.log-checkbox:checked');
    if (checked.length === 0) return;
    const konfirmasi = confirm(`Yakin ingin menghapus ${checked.length} riwayat absen terpilih?`);
    if (!konfirmasi) return;

    let loading = showToast(`Menghapus ${checked.length} data...`, "loading");
    try {
        const ids = Array.from(checked).map(cb => cb.value);
        const results = await Promise.all(ids.map(id => supabaseFetch(`log_absensi?id=eq.${encodeURIComponent(id)}`, 'DELETE')));
        const berhasil = results.filter(r => r.status === 'success').length;
        const gagal = results.length - berhasil;
        loading.remove();
        if (gagal > 0) {
            showToast(`${berhasil} berhasil dihapus, ${gagal} gagal. Data dimuat ulang.`, "error");
        } else {
            showToast(`${berhasil} data berhasil dihapus!`, "success");
        }
        loadRiwayatData();
    } catch (e) {
        loading.remove();
        showToast("Gagal menghapus beberapa data.", "error");
    }
}

function exportToCSV() {
    if (riwayatFilteredData.length === 0) {
        showToast("Tidak ada data untuk diekspor!", "error");
        return;
    }
    const rows = riwayatFilteredData.map((row, index) => [
        index + 1,
        row.tanggal ? formatTanggalID(row.tanggal) : '',
        row.nama || '',
        row.sesi === 'Siang' ? 'Pagi' : (row.sesi || ''),
        row.lokasi || '',
        row.organisasi || ''
    ]);
    const filterTgl = document.getElementById('filterTanggal').value || 'SemuaTanggal';
    RelawanTable.downloadCsv(
        `Laporan_Absen_${filterTgl}.csv`,
        ['No', 'Tanggal', 'Nama Personel', 'Sesi', 'Lokasi Proyek', 'Organisasi'],
        rows
    );
    showToast(`${rows.length.toLocaleString('id-ID')} riwayat terfilter diekspor ke CSV.`, "success");
}

function exportToXLSX() {
    if (riwayatFilteredData.length === 0) {
        showToast("Tidak ada data untuk diekspor!", "error");
        return;
    }

    if (typeof XLSX === 'undefined') {
        showToast("Lib Excel belum dimuat, beralih ke CSV.", "info");
        setTimeout(exportToCSV, 50);
        return;
    }

    const aoa = [['No', 'Tanggal', 'Nama Personel', 'Sesi', 'Lokasi Proyek', 'Organisasi']];
    riwayatFilteredData.forEach((row, index) => {
        aoa.push([
            index + 1,
            row.tanggal ? formatTanggalID(row.tanggal) : '',
            row.nama || '',
            row.sesi === 'Siang' ? 'Pagi' : (row.sesi || ''),
            row.lokasi || '',
            row.organisasi || ''
        ]);
    });

    const filterTgl = document.getElementById('filterTanggal').value || 'SemuaTanggal';
    RelawanTable.downloadXlsx(`Laporan_Absen_${filterTgl}.xlsx`, [{
        name: 'Absensi',
        rows: aoa,
        widths: [5, 14, 30, 9, 30, 25]
    }]);
    showToast(`${riwayatFilteredData.length.toLocaleString('id-ID')} riwayat terfilter diekspor ke Excel.`, "success");
}

// ==========================================
// FITUR CETAK LAPORAN & PDF
// ==========================================
async function cetakLaporanAbsen() {
    let loading = showToast("Menyiapkan lembar cetak...", "loading");

    try {
        const hasilPembaruan = await loadRiwayatData();
        if (hasilPembaruan === false) {
            throw new Error("Data riwayat tidak berhasil diperbarui");
        }

        renderTabelRiwayat(riwayatFilteredData, true);
        isiElemenLaporan();
        window.addEventListener('afterprint', () => renderTabelRiwayat(riwayatFilteredData), { once: true });

        if (loading) loading.remove();

        setTimeout(() => {
            window.print();
        }, 400);

    } catch (error) {
        if (loading) loading.remove();
        showToast("Gagal menyiapkan cetakan laporan.", "error");
        console.error("Print Error:", error);
    }
}

// Isi kop, meta info dan blok TTD dengan identitas + filter terkini
function isiElemenLaporan() {
    const ident = getIdentitasLaporan();
    const setText = (id, v, fallback) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v || fallback || '';
    };

    setText('kopLembaga', ident.lembaga, 'Lembaga / Panitia');
    setText('ttdLeftJabatan', ident.pjJabatan, 'Ketua Panitia');
    setText('ttdLeftNama', ident.pjNama ? ident.pjNama : '(_______________)');
    setText('ttdRightJabatan', ident.ttdJabatan, 'Koordinator Lapangan');

    const ttdNama = document.getElementById('ttdRightNama');
    if (ttdNama) ttdNama.textContent = '(_______________)';

    const tglCetak = new Date();
    const tglCetakStr = formatTanggalID(tglCetak);
    setText('ttdRightTanggal', tglCetakStr, tglCetakStr);

    // Meta laporan berdasarkan filter
    const filterTgl = document.getElementById('filterTanggal').value;
    const filterCari = document.getElementById('filterCari').value.trim();
    const jumlahData = riwayatFilteredData.length;

    let periode = 'Semua Periode';
    if (filterTgl) periode = `Periode: ${formatTanggalID(filterTgl)}`;
    if (filterCari) periode += ` - Kata kunci: "${filterCari}"`;

    setText('printMetaInfo', `${periode} - Jumlah Data: ${jumlahData} - Dicetak: ${tglCetakStr}`, `${periode} - Dicetak: ${tglCetakStr}`);
}
