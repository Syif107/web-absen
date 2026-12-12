// ==============================================
// HALAMAN PJ LOKASI PROYEK
// Halaman berdiri sendiri: tanpa sidebar, tanpa menu admin.
// Semua data diambil lewat RPC berkode akses (tanpa login).
// ==============================================

const PJ_LS_KEY = 'pjAkses_v1';

const statePj = {
    kode: '',
    slug: '',
    lokasi: '',
    pjNama: '',
    jadwal: null,
    tanggal: '',
    relawan: [],
    ringkasan: null
};

const $pj = (id) => document.getElementById(id);

function pjEscape(teks) {
    return String(teks ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Anon key saja: halaman ini tidak memakai sesi login admin, sehingga token
// admin yang kedaluwarsa di browser yang sama tidak mengganggu.
async function pjRpc(nama, params = {}) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${nama}`, {
        method: 'POST',
        headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(params || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.message || data.hint || data.details || 'Gagal menghubungi server');
    }
    return data;
}

function pjToast(pesan, jenis = 'info') {
    const box = $pj('toastPj');
    if (!box) return;
    box.textContent = pesan;
    box.className = 'fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl text-white text-sm font-bold shadow-lg ' +
        (jenis === 'error' ? 'bg-red-600' : jenis === 'sukses' ? 'bg-emerald-600' : 'bg-slate-800');
    box.classList.remove('hidden');
    clearTimeout(pjToast._t);
    pjToast._t = setTimeout(() => box.classList.add('hidden'), 3200);
}

// Masa kerja "boleh menyusul" (keputusan K3): PJ tidak diblokir, tetapi
// ketidaklengkapan harus terlihat supaya bisa ditagih ke ketua zona.
function labelMasaKerja(status) {
    const peta = {
        belum: 'masa kerja belum diisi',
        berakhir: 'masa kerja berakhir',
        akan_datang: 'masa kerja belum mulai'
    };
    return peta[status] || '';
}

function badgeMasaKerja(status) {
    const teks = labelMasaKerja(status);
    if (!teks) return '';
    return `<span class="text-xs font-bold bg-amber-100 text-amber-700 px-2 py-1 rounded-full">${pjEscape(teks)}</span>`;
}

function bacaAksesPj() {
    try {
        const isi = JSON.parse(localStorage.getItem(PJ_LS_KEY) || 'null');
        return isi && isi.kode && isi.slug ? isi : null;
    } catch (e) {
        return null;
    }
}

function simpanAksesPj(data) {
    localStorage.setItem(PJ_LS_KEY, JSON.stringify(data));
}

function hapusAksesPj() {
    localStorage.removeItem(PJ_LS_KEY);
}

function tampilkanKunci(pesan) {
    $pj('pjLock').classList.remove('hidden');
    $pj('pjApp').classList.add('hidden');
    const err = $pj('pesanKodePj');
    if (pesan) {
        err.textContent = pesan;
        err.classList.remove('hidden');
    } else {
        err.classList.add('hidden');
    }
    const input = $pj('inputKodePj');
    input.value = '';
    setTimeout(() => input.focus(), 50);
}

// ---------- Masuk dengan kode ----------
async function cobaMasuk(kode, diam) {
    try {
        const hasil = await pjRpc('pj_masuk', { p_kode: kode });
        if (!hasil || hasil.ok !== true) throw new Error('Kode akses tidak dikenali');
        statePj.kode = kode;
        statePj.slug = hasil.slug;
        statePj.lokasi = hasil.lokasi;
        statePj.pjNama = hasil.pj_nama || '';
        statePj.jadwal = hasil.jadwal || null;
        simpanAksesPj({ kode, slug: hasil.slug, lokasi: hasil.lokasi });
        return true;
    } catch (e) {
        if (!diam) {
            const pesan = /Kode akses tidak dikenali|tidak ditemukan|dipakai lebih dari satu/.test(e.message)
                ? e.message
                : 'Kode akses salah atau server tidak dapat dihubungi.';
            tampilkanKunci(pesan);
        }
        return false;
    }
}

async function bukaAplikasiPj() {
    $pj('pjLock').classList.add('hidden');
    $pj('pjApp').classList.remove('hidden');
    $pj('pjNamaLokasi').textContent = statePj.lokasi;
    $pj('pjNamaPj').textContent = statePj.pjNama ? `PJ: ${statePj.pjNama}` : '';
    await muatIdentitas();
    await muatSemua();
    await muatRiwayat();
}

// ---------- Data ----------
async function muatIdentitas() {
    try {
        const id = await pjRpc('pj_identitas', { p_lokasi: statePj.slug, p_kode: statePj.kode });
        statePj.jadwal = id.jadwal || statePj.jadwal;
        statePj.tanggal = id.server_tanggal || '';
        if (id.lokasi) statePj.lokasi = id.lokasi;
        if (id.pj_nama) statePj.pjNama = id.pj_nama;
        $pj('pjNamaLokasi').textContent = statePj.lokasi;
        $pj('pjNamaPj').textContent = statePj.pjNama ? `PJ: ${statePj.pjNama}` : '';
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

function renderInfoSesi() {
    const j = statePj.jadwal;
    if (!j) return;
    const sekarang = new Date();
    // Jam perangkat hanya untuk menandai sesi yang sedang terbuka; keputusan
    // sah tetap di server.
    const menit = sekarang.getHours() * 60 + sekarang.getMinutes();
    const keMenit = (teks) => {
        const [h, m] = String(teks || '00:00').split(':').map(Number);
        return h * 60 + m;
    };
    const didalam = (mulai, selesai) => {
        const a = keMenit(mulai), b = keMenit(selesai);
        return a < b ? menit >= a && menit <= b : menit >= a || menit <= b;
    };
    const pagiBuka = didalam(j.pagi_mulai, j.pagi_selesai);
    const malamBuka = didalam(j.malam_mulai, j.malam_selesai);
    const label = [];
    label.push(`Pagi ${j.pagi_mulai}-${j.pagi_selesai}${pagiBuka ? ' (dibuka)' : ''}`);
    label.push(`Malam ${j.malam_mulai}-${j.malam_selesai}${malamBuka ? ' (dibuka)' : ''}`);
    $pj('pjInfoSesi').textContent = `Jadwal sesi hari ini: ${label.join(' • ')}`;
}

async function muatSemua() {
    renderInfoSesi();
    await Promise.all([muatDaftarRelawan(), muatRingkasan()]);
}

async function muatDaftarRelawan() {
    try {
        const rows = await pjRpc('pj_daftar_relawan', { p_lokasi: statePj.slug, p_kode: statePj.kode });
        statePj.relawan = Array.isArray(rows) ? rows : [];
        renderDaftarRelawan();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

function tombolSesi(row, sesi, status, jam) {
    const sudah = status === 'hadir';
    if (sudah) {
        return `<button onclick="pjBatalkanAbsen('${pjEscape(row.nip)}','${sesi}')"
            class="text-xs font-bold px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 min-w-[120px]">
            <i class="fa-solid fa-check mr-1"></i>${sesi} ${pjEscape(jam || '')}
            <span class="block text-[10px] font-normal">klik untuk batalkan</span>
        </button>`;
    }
    if (status) {
        return `<span class="text-xs font-bold px-3 py-3 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-500 min-w-[120px] text-center">
            ${pjEscape(status)}</span>`;
    }
    return `<button onclick="pjAbsen('${pjEscape(row.nip)}','${sesi}')"
        class="text-xs font-bold px-4 py-3 rounded-xl ${sesi === 'Pagi' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-indigo-600 hover:bg-indigo-700'} text-white min-w-[120px]">
        <i class="fa-solid fa-hand-point-right mr-1"></i>Masuk ${sesi}
    </button>`;
}

function renderDaftarRelawan() {
    const box = $pj('pjDaftarRelawan');
    const rows = statePj.relawan || [];
    $pj('pjDaftarKosong').classList.toggle('hidden', rows.length > 0);
    $pj('pjTanggalHariIni').textContent = statePj.tanggal || '';
    box.innerHTML = rows.map((row) => `
        <div class="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
            <div class="flex-1 min-w-0">
                <p class="text-sm font-bold truncate">${pjEscape(row.nama)}</p>
                <p class="text-xs text-slate-500">${pjEscape(row.nip)} • ${pjEscape(row.zona || 'zona belum diisi')}</p>
                ${badgeMasaKerja(row.status_masa_kerja)}
            </div>
            <div class="flex items-center gap-2">
                ${tombolSesi(row, 'Pagi', row.status_pagi, row.jam_masuk_pagi)}
                ${tombolSesi(row, 'Malam', row.status_malam, row.jam_masuk_malam)}
                <button onclick="pjLepas('${pjEscape(row.nip)}','${pjEscape(row.nama)}')"
                    class="text-slate-400 hover:text-red-500 px-2 py-2" title="Lepas dari lokasi">
                    <i class="fa-solid fa-user-minus"></i>
                </button>
            </div>
        </div>
    `).join('');

    renderBannerMenyusul(rows);

    const pagi = rows.filter((r) => r.status_pagi === 'hadir').length;
    const malam = rows.filter((r) => r.status_malam === 'hadir').length;
    $pj('statAktif').textContent = rows.length.toLocaleString('id-ID');
    $pj('statPagi').textContent = pagi.toLocaleString('id-ID');
    $pj('statMalam').textContent = malam.toLocaleString('id-ID');
}

function renderBannerMenyusul(rows) {
    const box = $pj('pjBannerMenyusul');
    if (!box) return;
    const menyusul = (rows || []).filter((r) => r.masa_kerja_menyusul).length;
    if (!menyusul) {
        box.classList.add('hidden');
        box.textContent = '';
        return;
    }
    box.classList.remove('hidden');
    box.textContent = `${menyusul} relawan belum punya masa kerja aktif. Absen tetap bisa dicatat — `
        + 'minta ketua zona mengisi masa kerja lewat tautan zona.';
}

async function muatRingkasan() {
    try {
        const ring = await pjRpc('pj_ringkasan', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_dari: awalBulan(statePj.tanggal),
            p_sampai: statePj.tanggal || hariIniJakarta()
        });
        statePj.ringkasan = ring;
        renderGrafik(ring);
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

function renderGrafik(ring) {
    const box = $pj('pjGrafik');
    const harian = Array.isArray(ring?.harian) ? ring.harian.slice(-14) : [];
    if (!harian.length) {
        box.innerHTML = '<p class="text-xs text-slate-400">Belum ada data.</p>';
        return;
    }
    const maks = Math.max(1, ...harian.map((h) => Math.max(Number(h.pagi || 0), Number(h.malam || 0))));
    box.innerHTML = harian.map((h) => {
        const tp = Math.round((Number(h.pagi || 0) / maks) * 80);
        const tm = Math.round((Number(h.malam || 0) / maks) * 80);
        const label = String(h.tanggal || '').slice(8, 10);
        return `<div class="flex-1 flex flex-col items-center gap-1" title="${pjEscape(h.tanggal)}: pagi ${h.pagi}, malam ${h.malam}">
            <div class="w-full flex items-end justify-center gap-0.5 h-20">
                <div class="w-1/2 bg-emerald-500 rounded-t" style="height:${Math.max(tp, 2)}px"></div>
                <div class="w-1/2 bg-indigo-500 rounded-t" style="height:${Math.max(tm, 2)}px"></div>
            </div>
            <span class="text-[9px] text-slate-400">${label}</span>
        </div>`;
    }).join('');
}

// ---------- Aksi absen ----------
async function pjAbsen(nip, sesi) {
    try {
        const hasil = await pjRpc('pj_absen', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip, p_sesi: sesi
        });
        pjToast(`Tercatat ${sesi} jam ${hasil.jam_masuk}`, 'sukses');
        await muatSemua();
        await muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

async function pjBatalkanAbsen(nip, sesi) {
    if (!confirm(`Batalkan absen ${sesi} untuk relawan ini?`)) return;
    try {
        const hasil = await pjRpc('pj_hapus_absen', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip, p_sesi: sesi
        });
        pjToast(Number(hasil.dihapus) > 0 ? 'Absen dibatalkan' : 'Tidak ada absen yang dibatalkan', 'info');
        await muatSemua();
        await muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

async function pjLepas(nip, nama) {
    if (!confirm(`Lepas ${nama} dari lokasi ini? Riwayat absennya tetap tersimpan.`)) return;
    try {
        await pjRpc('pj_lepas', { p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip });
        pjToast(`${nama} dilepas dari lokasi ini`, 'info');
        await muatSemua();
        await muatRingkasan();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Tambah relawan ----------
let timerCari = null;
function bukaModalTambah() {
    $pj('modalTambah').classList.remove('hidden');
    $pj('modalTambah').classList.add('flex');
    $pj('cariRelawan').value = '';
    $pj('cariRelawanKosong').classList.add('hidden');
    $pj('hasilCariRelawan').innerHTML = '<div class="p-4 text-center text-slate-400 text-xs"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat daftar relawan...</div>';
    setTimeout(() => $pj('cariRelawan').focus(), 50);
    cariRelawan('');
}

function tutupModalTambah() {
    $pj('modalTambah').classList.add('hidden');
    $pj('modalTambah').classList.remove('flex');
}

async function cariRelawan(q) {
    try {
        const rows = await pjRpc('pj_cari_master', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_q: q || '', p_limit: 25
        });
        const daftar = Array.isArray(rows) ? rows : [];

        if (daftar.length === 0) {
            $pj('cariRelawanKosong').classList.remove('hidden');
            $pj('cariRelawanKosong').textContent = q
                ? `Tidak ada relawan tetap yang cocok dengan "${pjEscape(q)}".`
                : 'Tidak ada relawan tetap yang tersedia. Pastikan relawan sudah diubah statusnya menjadi “Tetap” di Master Data.';
            $pj('hasilCariRelawan').innerHTML = '';
        } else {
            $pj('cariRelawanKosong').classList.add('hidden');
            $pj('hasilCariRelawan').innerHTML = `<div class="px-2 py-1 text-xs font-bold text-slate-500 mb-1">${daftar.length} relawan ditemukan</div>` + daftar.map((r) => {
                const tombol = r.bisa_direkrut
                    ? `<button onclick="pjRekrut('${pjEscape(r.nip)}','${pjEscape(r.nama)}')" class="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg">Tambah</button>`
                    : `<span class="text-xs font-bold text-amber-600 dark:text-amber-400">di ${pjEscape(r.lokasi_sekarang || 'lokasi lain')}</span>`;
                const catatan = labelMasaKerja(r.status_masa_kerja);
                return `<div class="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-700/50 last:border-0">
                    <div class="min-w-0">
                        <p class="text-sm font-bold truncate">${pjEscape(r.nama)}</p>
                        <p class="text-xs text-slate-500">${pjEscape(r.nip)} • ${pjEscape(r.zona || 'zona belum diisi')}</p>
                        ${catatan ? `<p class="text-xs font-bold text-amber-700">${pjEscape(catatan)}</p>` : ''}
                    </div>
                    ${tombol}
                </div>`;
            }).join('');
        }
    } catch (e) {
        const pesan = /function.*pj_cari_master.*does not exist|procedure.*pj_cari_master.*does not exist|PGRST205|could not find function/.test(e.message)
            ? 'Fungsi pencarian master belum tersedia di database (migrasi fase31 belum dijalankan). Hubungi admin.'
            : (e.message || 'Gagal memuat daftar relawan.');
        $pj('cariRelawanKosong').classList.remove('hidden');
        $pj('cariRelawanKosong').textContent = pesan;
        $pj('hasilCariRelawan').innerHTML = '';
    }
}

async function pjRekrut(nip, nama) {
    try {
        const hasil = await pjRpc('pj_rekrut', { p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip });
        const menyusul = hasil && hasil.masa_kerja_menyusul === true;
        pjToast(menyusul
            ? `${nama || 'Relawan'} ditambahkan, masa kerja menyusul — minta ketua zona mengisi`
            : `${nama || 'Relawan'} ditambahkan ke lokasi ini`,
            menyusul ? 'info' : 'sukses');
        tutupModalTambah();
        await muatSemua();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Jadwal ----------
function bukaModalJadwal() {
    const j = statePj.jadwal || {};
    $pj('jadwalPagiMulai').value = j.pagi_mulai || '08:00';
    $pj('jadwalPagiSelesai').value = j.pagi_selesai || '16:00';
    $pj('jadwalMalamMulai').value = j.malam_mulai || '19:00';
    $pj('jadwalMalamSelesai').value = j.malam_selesai || '00:00';
    $pj('modalJadwal').classList.remove('hidden');
    $pj('modalJadwal').classList.add('flex');
}

function tutupModalJadwal() {
    $pj('modalJadwal').classList.add('hidden');
    $pj('modalJadwal').classList.remove('flex');
}

async function simpanJadwal(event) {
    event.preventDefault();
    try {
        const hasil = await pjRpc('pj_jadwal_simpan', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_pagi_mulai: $pj('jadwalPagiMulai').value,
            p_pagi_selesai: $pj('jadwalPagiSelesai').value,
            p_malam_mulai: $pj('jadwalMalamMulai').value,
            p_malam_selesai: $pj('jadwalMalamSelesai').value
        });
        statePj.jadwal = hasil.jadwal;
        renderInfoSesi();
        tutupModalJadwal();
        pjToast('Jadwal sesi disimpan', 'sukses');
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Riwayat ----------
function hariIniJakarta() {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
}

function awalBulan(tanggal) {
    const dasar = tanggal || hariIniJakarta();
    return `${dasar.slice(0, 7)}-01`;
}

function bulanLalu(tanggal) {
    const dasar = tanggal || hariIniJakarta();
    const t = new Date(`${dasar.slice(0, 7)}-01T00:00:00Z`);
    t.setUTCMonth(t.getUTCMonth() - 1);
    return t.toISOString().slice(0, 7);
}

function rentangPeriode(pilihan) {
    const akhir = statePj.tanggal || hariIniJakarta();
    const akhiran = new Date(`${akhir}T00:00:00Z`);
    const geser = (hari) => {
        const t = new Date(akhiran);
        t.setUTCDate(t.getUTCDate() - hari);
        return t.toISOString().slice(0, 10);
    };
    if (pilihan === 'hari') return { dari: akhir, sampai: akhir };
    if (pilihan === '7') return { dari: geser(6), sampai: akhir };
    if (pilihan === '30') return { dari: geser(29), sampai: akhir };
    if (pilihan === 'bulanlalu') {
        const b = bulanLalu(akhir);
        const akhirBulanLalu = new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)), 0))
            .toISOString().slice(0, 10);
        return { dari: `${b}-01`, sampai: akhirBulanLalu };
    }
    return { dari: awalBulan(akhir), sampai: akhir };
}

async function muatRiwayat() {
    const pilihan = $pj('pjPeriodeRiwayat').value || 'bulan';
    const { dari, sampai } = rentangPeriode(pilihan);
    try {
        const rows = await pjRpc('pj_riwayat', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_dari: dari, p_sampai: sampai
        });
        const daftar = Array.isArray(rows) ? rows : [];
        $pj('pjRiwayatKosong').classList.toggle('hidden', daftar.length > 0);
        $pj('pjTabelRiwayat').innerHTML = daftar.map((r) => `
            <tr>
                <td class="px-3 py-2 font-mono text-[11px]">${pjEscape(String(r.tanggal).slice(0, 10))}</td>
                <td class="px-3 py-2 font-bold">${pjEscape(r.nama)}</td>
                <td class="px-3 py-2">${pjEscape(r.sesi)}</td>
                <td class="px-3 py-2">${pjEscape(String(r.jam_masuk || '').slice(0, 5))}</td>
                <td class="px-3 py-2">${pjEscape(r.status)}</td>
            </tr>
        `).join('');
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Init ----------
document.addEventListener('DOMContentLoaded', async () => {
    $pj('formKodePj').addEventListener('submit', async (e) => {
        e.preventDefault();
        const kode = $pj('inputKodePj').value.trim();
        if (!kode) return;
        const ok = await cobaMasuk(kode, false);
        if (ok) await bukaAplikasiPj();
    });

    $pj('btnKeluarPj').addEventListener('click', () => {
        hapusAksesPj();
        statePj.kode = '';
        tampilkanKunci();
    });

    $pj('btnJadwal').addEventListener('click', bukaModalJadwal);
    $pj('tutupJadwal').addEventListener('click', tutupModalJadwal);
    $pj('formJadwal').addEventListener('submit', simpanJadwal);
    $pj('btnTambahRelawan').addEventListener('click', bukaModalTambah);
    $pj('tutupTambah').addEventListener('click', tutupModalTambah);
    $pj('btnMuatRiwayat').addEventListener('click', muatRiwayat);
    $pj('pjPeriodeRiwayat').addEventListener('change', muatRiwayat);
    $pj('cariRelawan').addEventListener('input', (e) => {
        clearTimeout(timerCari);
        const nilai = e.target.value;
        timerCari = setTimeout(() => cariRelawan(nilai), 300);
    });

    const tersimpan = bacaAksesPj();
    if (tersimpan) {
        const ok = await cobaMasuk(tersimpan.kode, true);
        if (ok) {
            await bukaAplikasiPj();
            return;
        }
        hapusAksesPj();
    }
    tampilkanKunci();
});
