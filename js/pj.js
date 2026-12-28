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
    ringkasan: null,
    filterKehadiran: 'belum',
    pencarianPantauan: '',
    hasilCari: [],
    relawanDipilih: new Set(),
    transfer: []
};

const $pj = (id) => document.getElementById(id);

function pjEscape(teks) {
    return String(teks ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function pjFormatTanggal(nilai, fallback = '-') {
    if (nilai === null || nilai === undefined || nilai === '') return fallback;
    if (nilai instanceof Date) {
        if (Number.isNaN(nilai.getTime())) return fallback;
        return `${String(nilai.getDate()).padStart(2, '0')}/${String(nilai.getMonth() + 1).padStart(2, '0')}/${nilai.getFullYear()}`;
    }
    const raw = String(nilai).trim();
    if (!raw) return fallback;
    const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
    const dmyMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s.*)?$/);
    if (dmyMatch) return `${dmyMatch[1]}/${dmyMatch[2]}/${dmyMatch[3]}`;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    return `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`;
}

function pjFormatTanggalWaktu(nilai = new Date()) {
    const date = nilai instanceof Date ? nilai : new Date(nilai);
    if (Number.isNaN(date.getTime())) return '-';
    try {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).formatToParts(date);
        const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
        const jam = get('hour') === '24' ? '00' : get('hour');
        return `${get('day')}/${get('month')}/${get('year')} ${jam}:${get('minute')}`;
    } catch (e) {
        return `${pjFormatTanggal(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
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

function renderMasaKerjaCard(row) {
    const status = row && row.status_masa_kerja ? row.status_masa_kerja : 'belum';
    const mulai = row && (row.masa_kerja_mulai || row.tgl_mulai_masa_kerja || '');
    const selesai = row && (row.masa_kerja_selesai || row.tgl_selesai || '');
    const rentang = mulai && selesai
        ? ` (${pjFormatTanggal(mulai)} – ${pjFormatTanggal(selesai)})`
        : (selesai ? ` (s.d. ${pjFormatTanggal(selesai)})` : '');

    if (status === 'aktif') {
        const sisa = row.sisa_hari != null ? Number(row.sisa_hari) : sisaHariDari(selesai);
        const hampirHabis = sisa != null && sisa <= 3;
        const warna = hampirHabis
            ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
            : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30';
        return `<div class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-bold ${warna}">
            <i class="fa-regular fa-calendar-check"></i>
            <span>Masa Kerja: ${pjEscape(labelSisaMasaKerja(row))}${pjEscape(rentang)}</span>
        </div>`;
    }
    if (status === 'akan_datang') {
        return `<div class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30 text-xs font-bold">
            <i class="fa-regular fa-clock"></i>
            <span>Masa Kerja: ${pjEscape(labelSisaMasaKerja(row))}${pjEscape(rentang)}</span>
        </div>`;
    }
    if (status === 'berakhir') {
        return `<div class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30 text-xs font-bold">
            <i class="fa-regular fa-calendar-xmark"></i>
            <span>Masa Kerja: Sudah berakhir${pjEscape(rentang)}</span>
        </div>`;
    }
    return `<div class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30 text-xs font-bold">
        <i class="fa-solid fa-triangle-exclamation"></i>
        <span>Masa Kerja: Belum diisi</span>
    </div>`;
}


function sisaHariDari(tanggal) {
    const teks = String(tanggal || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return null;
    const target = new Date(`${teks}T00:00:00Z`);
    const sekarang = new Date(`${hariIniJakarta()}T00:00:00Z`);
    if (Number.isNaN(target.getTime()) || Number.isNaN(sekarang.getTime())) return null;
    return Math.round((target - sekarang) / 86400000);
}


function labelSisaMasaKerja(r) {
    if (!r || r.status_masa_kerja === "belum") return "Masa kerja belum diisi";
    if (r.status_masa_kerja === "berakhir") return "Masa kerja sudah berakhir";
    if (r.status_masa_kerja === "akan_datang") {
        const mulai = r.masa_kerja_mulai || r.tgl_mulai || "";
        const n = sisaHariDari(mulai);
        const mulaiTampil = pjFormatTanggal(mulai, "-");
        return n != null && n > 0
            ? `Mulai dalam ${n} hari (${mulaiTampil})`
            : `Belum mulai (jadwal ${mulaiTampil})`;
    }
    const sisa = r.sisa_hari != null
        ? Number(r.sisa_hari)
        : sisaHariDari(r.masa_kerja_selesai || r.tgl_selesai);
    if (sisa == null) return "Masa kerja belum diisi";
    if (sisa <= 0) return "Berakhir hari ini";
    return `Sisa ${sisa} hari lagi`;
}

function perbaruiInfoMasaKarjaEdit(data = null) {
    const info = $pj("editRelawanMasaInfo");
    if (!info) return;
    const mulai = $pj("editRelawanMasaMulai")?.value || "";
    const selesai = $pj("editRelawanMasaSelesai")?.value || "";
    if (!mulai && !selesai) {
        info.textContent = "Masa kerja belum diisi";
        info.className = "text-[11px] font-bold text-slate-500";
        return;
    }
    if (!mulai || !selesai) {
        info.textContent = "Isi tanggal mulai dan selesai";
        info.className = "text-[11px] font-bold text-amber-600";
        return;
    }
    if (selesai < mulai) {
        info.textContent = "Tanggal selesai sebelum tanggal mulai";
        info.className = "text-[11px] font-bold text-red-600";
        return;
    }
    if (data && data.status_masa_kerja
        && data.masa_kerja_mulai === mulai && data.masa_kerja_selesai === selesai) {
        info.textContent = labelSisaMasaKerja(data);
        info.className = "text-[11px] font-bold text-indigo-600 dark:text-indigo-400";
        return;
    }
    const hariIni = hariIniJakarta();
    const status = hariIni < mulai ? "akan_datang" : hariIni > selesai ? "berakhir" : "aktif";
    info.textContent = labelSisaMasaKerja({
        status_masa_kerja: status,
        masa_kerja_mulai: mulai,
        masa_kerja_selesai: selesai,
        sisa_hari: sisaHariDari(selesai)
    });
    info.className = "text-[11px] font-bold text-indigo-600 dark:text-indigo-400";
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
    $pj('pjLokasiAktif').textContent = statePj.lokasi;
    await muatIdentitas();
    await muatSemua();
    await muatRiwayat();
    await muatTransfer(false);
    pjSetDefaultTemporer();
    pjTemporerMuatDraft();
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
        $pj('pjLokasiAktif').textContent = statePj.lokasi;
        const elTgl = $pj('pjTanggalKontrol');
        if (elTgl) {
            elTgl.min = batasSusulanPj();
            elTgl.max = hariIniJakarta();
            elTgl.value = statePj.tanggal || hariIniJakarta();
        }
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

function renderInfoSesi() {
    const j = statePj.jadwal;
    if (!j) return;
    $pj('pjInfoSesi').textContent = `Jadwal referensi: Pagi ${j.pagi_mulai}-${j.pagi_selesai} • Malam ${j.malam_mulai}-${j.malam_selesai} • Absen dicatat dengan jam aktual`;
}

async function muatSemua() {
    renderInfoSesi();
    await Promise.all([muatDaftarRelawan(), muatRingkasan()]);
}

async function muatDaftarRelawan() {
    try {
        const rows = await pjRpc('pj_daftar_relawan', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_tanggal: tanggalAktifPj()
        });
        statePj.relawan = Array.isArray(rows) ? rows : [];
        renderDaftarRelawan();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

function tombolSesi(row, sesi, status, jam, lokasi) {
    const sudah = status === 'hadir';
    const lokasiTercatat = String(lokasi || '').trim();
    const lokasiLain = sudah && lokasiTercatat && lokasiTercatat !== String(statePj.lokasi || '').trim();
    if (lokasiLain) {
        return `<span class="w-full text-xs font-bold px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-center">
            ${sesi} tercatat di
            <span class="block text-[10px] font-normal truncate">${pjEscape(lokasiTercatat)}</span>
        </span>`;
    }
    if (sudah) {
        return `<button onclick="pjBatalkanAbsen('${pjEscape(row.nip)}','${sesi}')"
            class="w-full text-xs sm:text-sm font-black px-3 py-2.5 sm:py-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 shadow-sm text-center">
            <i class="fa-solid fa-check mr-1"></i>${sesi} ${pjEscape(jam || '')}
            <span class="block text-[10px] font-normal">klik untuk batalkan</span>
        </button>`;
    }
    if (status) {
        return `<span class="w-full text-xs font-bold px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-500 text-center">
            ${pjEscape(status)}</span>`;
    }
    return `<button onclick="pjAbsen('${pjEscape(row.nip)}','${sesi}')"
        class="w-full text-xs sm:text-sm font-black px-3 py-2.5 sm:py-3 rounded-xl ${sesi === 'Pagi' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-indigo-600 hover:bg-indigo-700'} text-white shadow-md text-center">
        <i class="fa-solid ${sesi === 'Pagi' ? 'fa-check' : 'fa-arrow-right-to-bracket'} mr-1"></i>Masuk ${sesi}
    </button>`;
}

function relawanSesuaiFilter(row) {
    if (statePj.filterKehadiran === 'pagi') return row.status_pagi === 'hadir';
    if (statePj.filterKehadiran === 'malam') return row.status_malam === 'hadir';
    if (statePj.filterKehadiran === 'belum') return row.status_pagi !== 'hadir' && row.status_malam !== 'hadir';
    return true;
}

function setFilterKehadiran(filter) {
    statePj.filterKehadiran = ['belum', 'pagi', 'malam', 'semua'].includes(filter) ? filter : 'belum';
    document.querySelectorAll('[data-pj-filter]').forEach((button) => {
        const aktif = button.dataset.pjFilter === statePj.filterKehadiran;
        button.setAttribute('aria-pressed', aktif ? 'true' : 'false');
        button.classList.toggle('border-orange-500', aktif);
        button.classList.toggle('text-orange-600', aktif);
        button.classList.toggle('border-transparent', !aktif);
        button.classList.toggle('text-slate-500', !aktif);
    });
    renderDaftarRelawan();
}

function pjUrlFoto(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (raw.startsWith('/foto/')) return raw;
    const matchDrive = raw.match(/(?:drive\.google\.com\/(?:open\?id=|file\/d\/|uc\?id=)|[?&]id=)([A-Za-z0-9_-]{10,})/);
    if (matchDrive) return `https://drive.google.com/thumbnail?id=${matchDrive[1]}&sz=w240`;
    if (/^https?:\/\//i.test(raw)) return raw;
    return '/foto/' + raw.replace(/^\/+/, '');
}

function pjFotoBesar(fotoUrl, fotoPath = '') {
    const thumb = pjUrlFoto(fotoPath || fotoUrl);
    if (!thumb) return '';
    return thumb.replace(/(drive\.google\.com\/thumbnail\?id=[^&]+)&sz=w\d+/, '$1&sz=w1200');
}

function pjAvatarHtml(fotoUrl, nama, ukuran = 'w-16 h-16', fotoPath = '') {
    const thumb = pjUrlFoto(fotoPath || fotoUrl);
    const alt = pjEscape(nama || 'Relawan');
    const besar = pjEscape(pjFotoBesar(fotoUrl, fotoPath));
    if (!thumb) {
        return `<button type="button" data-foto-besar="" data-foto-nama="${alt}" onclick="pjBukaFoto(this)" title="Lihat foto ${alt}" class="${ukuran} shrink-0 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-2xl cursor-pointer p-0"><i class="fa-regular fa-user"></i></button>`;
    }
    return `<button type="button" data-foto-besar="${besar}" data-foto-nama="${alt}" onclick="pjBukaFoto(this)" title="Lihat foto ${alt}" class="${ukuran} shrink-0 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 block cursor-zoom-in p-0">
        <img src="${pjEscape(thumb)}" alt="${alt}" loading="lazy" class="w-full h-full object-cover" onerror="this.parentElement.outerHTML='<div class=&quot;${ukuran} shrink-0 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-2xl&quot;><i class=&quot;fa-regular fa-user&quot;></i></div>'">
    </button>`;
}

function pjBukaFoto(button) {
    const modal = $pj('modalFoto');
    const img = $pj('fotoModalImg');
    const nama = $pj('fotoModalNama');
    if (!modal || !img) return;
    const besar = button?.dataset?.fotoBesar || '';
    img.src = besar;
    img.alt = button.dataset.fotoNama || 'Foto relawan';
    if (nama) nama.textContent = button.dataset.fotoNama || '';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function pjKlikLatarFoto(event) {
    if (event && event.target === $pj('modalFoto')) pjTutupFoto();
}

function pjTutupFoto() {
    const modal = $pj('modalFoto');
    const img = $pj('fotoModalImg');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    if (img) img.removeAttribute('src');
}

function renderDaftarRelawan() {
    const box = $pj('pjDaftarRelawan');
    const rows = statePj.relawan || [];
    const query = statePj.pencarianPantauan.trim().toLocaleLowerCase('id-ID');
    const tampil = rows.filter(relawanSesuaiFilter).filter((row) => !query
        || String(row.nama || '').toLocaleLowerCase('id-ID').includes(query)
        || String(row.nip || '').toLocaleLowerCase('id-ID').includes(query));

    $pj('pjDaftarKosong').classList.toggle('hidden', tampil.length > 0);
    $pj('countBelum').textContent = rows.filter((r) => r.status_pagi !== 'hadir' && r.status_malam !== 'hadir').length;
    $pj('countPagi').textContent = rows.filter((r) => r.status_pagi === 'hadir').length;
    $pj('countMalam').textContent = rows.filter((r) => r.status_malam === 'hadir').length;
    $pj('countSemua').textContent = rows.length;
    $pj('statAktif').textContent = rows.length.toLocaleString('id-ID');
    const elTgl = $pj('pjTanggalKontrol');
    if (elTgl) {
        elTgl.min = batasSusulanPj();
        elTgl.max = hariIniJakarta();
        if (!elTgl.value) elTgl.value = statePj.tanggal || hariIniJakarta();
    }

    box.innerHTML = tampil.map((row) => {
        const bidang = String(row.jabatan || row.keterampilan || row.bidang || '').trim();
        const kelasBidang = bidang
            ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
            : 'bg-slate-50 dark:bg-slate-700/50 text-slate-400 border-slate-200 dark:border-slate-700';
        return `
        <article class="flex flex-col lg:flex-row lg:items-center gap-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm hover:border-indigo-200 dark:hover:border-indigo-500/40 transition-colors">
            <div class="flex items-start gap-3 flex-1 min-w-0">
                ${pjAvatarHtml(row.foto_url, row.nama, 'w-14 h-14 sm:w-16 sm:h-16', row.foto_path)}
                <div class="min-w-0 flex-1 space-y-2">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <p class="text-base font-black text-slate-900 dark:text-white leading-tight">${pjEscape(row.nama)}</p>
                            <span class="text-[11px] font-mono text-slate-400">NIP: ${pjEscape(row.nip)}</span>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <button onclick="bukaModalEditRelawan('${pjEscape(row.nip)}')" title="Edit data relawan"
                                class="flex items-center gap-1 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 border border-indigo-200 dark:border-indigo-500/30 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors">
                                <i class="fa-solid fa-pen"></i><span>Edit</span>
                            </button>
                            <button data-pj-lepas-nip="${pjEscape(row.nip)}" data-pj-lepas-nama="${pjEscape(row.nama)}"
                                onclick="pjLepas(this)" title="Lepas relawan dari lokasi ini"
                                class="flex items-center gap-1 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 border border-red-200 dark:border-red-500/30 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors">
                                <i class="fa-solid fa-user-minus"></i><span class="hidden sm:inline">Lepas</span>
                            </button>
                        </div>
                    </div>
                    <div class="flex flex-wrap gap-1">
                        <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                            <i class="fa-solid fa-building-flag text-slate-400 text-[11px]"></i>Asal DPD: ${pjEscape(row.asal_organisasi || 'belum diisi')}
                        </span>
                        <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-xs font-semibold">
                            <i class="fa-solid fa-map-location-dot text-blue-500 text-[11px]"></i>Zona: ${pjEscape(row.zona || 'belum diisi')}
                        </span>
                        <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold ${kelasBidang}">
                            <i class="fa-solid fa-helmet-safety text-[11px]"></i>Bidang: ${pjEscape(bidang || 'belum diisi')}
                        </span>
                    </div>
                    <div>
                        ${renderMasaKerjaCard(row)}
                    </div>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2 lg:w-80 shrink-0">
                ${tombolSesi(row, 'Pagi', row.status_pagi, row.jam_masuk_pagi, row.lokasi_pagi)}
                ${tombolSesi(row, 'Malam', row.status_malam, row.jam_masuk_malam, row.lokasi_malam)}
            </div>
        </article>
    `;
    }).join('');

    renderBannerMenyusul(rows);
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
        return `<div class="flex-1 flex flex-col items-center gap-1" title="${pjEscape(pjFormatTanggal(h.tanggal))}: pagi ${h.pagi}, malam ${h.malam}">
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
    const tgl = tanggalSusulanPj();
    if (!tgl) return;
    const hariIni = hariIniJakarta();
    let catatan = null;
    if (tgl < hariIni) {
        const alasan = prompt('Absen susulan kertas: tulis alasan (mis. server down).');
        if (!alasan || !alasan.trim()) {
            pjToast('Alasan susulan wajib diisi.', 'error');
            return;
        }
        catatan = `${SUSULAN_KERTAS} ${alasan.trim()}`;
    }
    try {
        const hasil = await pjRpc('pj_absen', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip, p_sesi: sesi,
            p_tanggal: tgl, p_catatan: catatan
        });
        pjToast(tgl < hariIni
            ? `Susulan kertas tercatat untuk ${pjFormatTanggal(tgl)}`
            : `Tercatat ${sesi} jam ${hasil.jam_masuk || '-'}`, 'sukses');
        await muatSemua();
        await muatRiwayat();
    } catch (e) {
        const pesan = String(e.message || '');
        pjToast(/sudah diabsen di lokasi lain/i.test(pesan)
            ? `${pesan}. Batalkan dulu di lokasi asal atau minta admin mengoreksi.`
            : pesan, 'error');
    }
}

async function pjBatalkanAbsen(nip, sesi) {
    const tgl = tanggalAktifPj();
    if (!confirm(`Batalkan absen ${sesi}${tgl !== hariIniJakarta() ? ' tanggal ' + pjFormatTanggal(tgl) : ''} untuk relawan ini?`)) return;
    try {
        const hasil = await pjRpc('pj_hapus_absen', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip, p_sesi: sesi,
            p_tanggal: tgl
        });
        pjToast(Number(hasil.dihapus) > 0
            ? 'Absen dibatalkan'
            : 'Absen ini tidak tercatat di lokasi ini (mungkin tercatat di lokasi asal setelah transfer).', 'info');
        await muatSemua();
        await muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Edit data relawan oleh PJ ----------
async function bukaModalEditRelawan(nip) {
    tutupModalTambah();
    try {
        const d = await pjRpc('pj_detail_relawan', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_nip: nip
        });
        if (!d || d.ok !== true) throw new Error(d?.message || 'Data relawan tidak ditemukan');
        $pj('editRelawanNip').value = d.nip || nip;
        $pj('editRelawanNama').value = d.nama || '';
        $pj('editRelawanJabatan').value = d.jabatan || '';
        $pj('editRelawanOrg').value = d.asal_organisasi || '';
        $pj('editRelawanDaerah').value = d.asal_daerah || '';
        $pj('editRelawanZona').value = d.zona_asal || '';
        $pj('editRelawanNoHp').value = d.no_hp || '';
        $pj('editRelawanNoKta').value = d.no_kta || '';
        $pj('editRelawanAlamat').value = d.alamat || '';
        $pj('editRelawanKeterampilan').value = d.keterampilan || '';
        $pj('editRelawanMasaMulai').value = d.masa_kerja_mulai || '';
        $pj('editRelawanMasaSelesai').value = d.masa_kerja_selesai || '';
        perbaruiInfoMasaKarjaEdit(d);
        $pj('modalEditRelawan').classList.remove('hidden');
        $pj('modalEditRelawan').classList.add('flex');
        setTimeout(() => $pj('editRelawanNama').focus(), 50);
    } catch (e) {
        pjToast(e.message || 'Gagal memuat data relawan', 'error');
    }
}

function tutupModalEditRelawan() {
    $pj('modalEditRelawan').classList.add('hidden');
    $pj('modalEditRelawan').classList.remove('flex');
}

async function simpanEditRelawan(event) {
    if (event) event.preventDefault();
    const btn = $pj('btnSimpanEditRelawan');
    const payload = {
        p_lokasi: statePj.slug,
        p_kode: statePj.kode,
        p_nip: $pj('editRelawanNip').value.trim(),
        p_nama: $pj('editRelawanNama').value.trim(),
        p_jabatan: $pj('editRelawanJabatan').value.trim(),
        p_asal_organisasi: $pj('editRelawanOrg').value.trim(),
        p_asal_daerah: $pj('editRelawanDaerah').value.trim(),
        p_zona_asal: $pj('editRelawanZona').value,
        p_no_hp: $pj('editRelawanNoHp').value.trim(),
        p_alamat: $pj('editRelawanAlamat').value.trim(),
        p_no_kta: $pj('editRelawanNoKta').value.trim(),
        p_keterampilan: $pj('editRelawanKeterampilan').value.trim(),
        p_tgl_mulai: $pj('editRelawanMasaMulai').value || null,
        p_tgl_selesai: $pj('editRelawanMasaSelesai').value || null
    };
    if (!payload.p_nama) {
        pjToast('Nama relawan wajib diisi', 'error');
        return;
    }
    if (payload.p_tgl_mulai !== null && payload.p_tgl_selesai === null) {
        pjToast('Isi tanggal mulai dan selesai masa kerja', 'error');
        return;
    }
    if (payload.p_tgl_mulai === null && payload.p_tgl_selesai !== null) {
        pjToast('Isi tanggal mulai dan selesai masa kerja', 'error');
        return;
    }
    if (payload.p_tgl_mulai !== null && payload.p_tgl_selesai < payload.p_tgl_mulai) {
        pjToast('Tanggal selesai tidak boleh sebelum tanggal mulai', 'error');
        return;
    }
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menyimpan...';
    }
    try {
        const hasil = await pjRpc('pj_edit_relawan', payload);
        const infoMasa = payload.p_tgl_mulai && payload.p_tgl_selesai
            ? ` • ${labelSisaMasaKerja(hasil)}`
            : '';
        pjToast(`Data relawan disimpan${infoMasa}`, 'sukses');
        tutupModalEditRelawan();
        await muatSemua();
    } catch (e) {
        pjToast(e.message || 'Gagal menyimpan data relawan', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = 'Simpan Perubahan';
        }
    }
}

async function pjLepas(btn) {
    const nip = btn.dataset.pjLepasNip;
    const nama = btn.dataset.pjLepasNama;
    const alasan = prompt(`Lepas ${nama} dari ${statePj.lokasi}?\n\nRelawan akan menjadi belum ditempatkan. Riwayat absen tetap tersimpan.\n\nTulis alasan (wajib):`);
    if (alasan === null) return;
    if (!alasan.trim()) {
        pjToast('Alasan melepas wajib diisi', 'error');
        return;
    }
    try {
        await pjRpc('pj_lepas', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip, p_alasan: alasan.trim()
        });
        pjToast(`${nama} dilepas dari lokasi ini`, 'info');
        await muatSemua();
        await muatRingkasan();
        await muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Tab / Temporer / Kerja Bakti ----------
function pjGantiTab(tab) {
    statePj.tab = tab === 'temporer' ? 'temporer' : 'tetap';
    const tetap = statePj.tab === 'tetap';
    $pj('pjTabTetap')?.classList.toggle('hidden', !tetap);
    $pj('pjTabTemporer')?.classList.toggle('hidden', tetap);
    const btnTetap = $pj('tabPjTetap');
    const btnTemporer = $pj('tabPjTemporer');
    if (btnTetap) btnTetap.className = 'flex-1 px-3 py-2.5 rounded-xl text-xs font-black transition-colors ' + (tetap ? 'bg-indigo-600 text-white' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700');
    if (btnTemporer) btnTemporer.className = 'flex-1 px-3 py-2.5 rounded-xl text-xs font-black transition-colors ' + (!tetap ? 'bg-indigo-600 text-white' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700');
    const jenis = $pj('pjJenisRiwayat');
    if (jenis) jenis.value = tetap ? 'tetap' : 'temporer';
    if (!tetap) {
        pjSetDefaultTemporer();
        pjMuatTemporer();
    }
    if (typeof muatRiwayat === 'function') muatRiwayat();
}

function pjSetDefaultTemporer() {
    const tgl = $pj('pjTemporerTanggal');
    if (tgl) {
        tgl.min = batasSusulanPj();
        tgl.max = hariIniJakarta();
        if (!tgl.value) tgl.value = statePj.tanggal || hariIniJakarta();
    }
    const label = $pj('pjTemporerTanggalLabel');
    if (label) label.textContent = pjFormatTanggal(tgl?.value || statePj.tanggal || hariIniJakarta());
}

// ======================================================================
// TEMPORER: SMART PARSER + PREVIEW (alur sama seperti input.html)
// ======================================================================
const PJ_TEMP_DRAFT_KEY = 'pjTemporerDraft_v1';
const pjTempState = {
    staging: [],
    masterCache: [],
    dbSet: new Set(),
    tanggalCache: null
};

const PJ_TEMP_JABATAN = new Set([
    'PJ', 'ADMIN', 'KOORDINATOR', 'KORODINATOR', 'KORDINATOR', 'HELPER',
    'KETUA', 'SEKRETARIS', 'SEKERTARIS', 'BENDAHARA', 'ANGGOTA', 'PENGURUS',
    'PENANGGUNGJAWAB', 'MANDOR', 'PENGAWAS', 'SUPERVISOR'
]);
const PJ_TEMP_TITEL = new Set([
    'BAPAK', 'PAK', 'IBU', 'BU', 'SDR', 'SDRI', 'SAUDARA', 'SAUDARI',
    'H', 'HJ', 'NY', 'NYI', 'MAS', 'MBH', 'KH', 'UST', 'USTADZ', 'USTADZAH'
]);
const PJ_TEMP_GELAR = new Set([
    'DR', 'DRS', 'DRA', 'IR', 'PROF', 'SE', 'SH', 'ST', 'SP', 'SS', 'SI',
    'PD', 'SPD', 'SPDI', 'SHI', 'SIKOM', 'SKOM', 'SKED', 'SKEP', 'SIP',
    'SFARM', 'SAKT', 'SPI', 'SAG', 'SPSI', 'SSOS', 'MM', 'MP', 'MSI',
    'MPD', 'MA', 'MT', 'MH', 'MKM', 'MARS', 'MBA', 'MSC', 'MENG', 'MKOM',
    'MSOS', 'MAG', 'MHK', 'MKN', 'MPDI', 'AK', 'AMD', 'AMK'
]);
const PJ_TEMP_AMBANG_MIRIP = 0.85;

function pjTempNorm(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function pjTempBersihTitel(s) {
    let t = String(s || '').trim();
    const titel = ['BAPAK', 'PAK', 'IBU', 'BU', 'SDR', 'SDRI', 'SAUDARA', 'SAUDARI', 'H.', 'HJ.', 'A.N.'];
    for (const k of titel) {
        if (t.startsWith(k + ' ')) t = t.slice(k.length).trim();
    }
    return t;
}

function pjTempNormCocok(s) {
    const dasar = pjTempNorm(s);
    if (!dasar) return '';
    const token = dasar.split(' ').filter(t => {
        if (!t || t.length === 1) return false;
        if (PJ_TEMP_TITEL.has(t) || PJ_TEMP_GELAR.has(t)) return false;
        return true;
    });
    return token.length ? token.join(' ') : dasar;
}

function pjTempLevenshtein(a, b) {
    const m = a.length, n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    if (Math.abs(m - n) > 6) return Math.max(m, n);
    const dp = [];
    for (let i = 0; i <= m; i++) dp.push([i]);
    for (let j = 1; j <= n; j++) dp[0].push(j);
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        }
    }
    return dp[m][n];
}

function pjTempSkor(a, b) {
    const ka = pjTempNormCocok(a);
    const kb = pjTempNormCocok(b);
    if (!ka || !kb) return 0;
    if (ka === kb) return 1;
    const maxLen = Math.max(ka.length, kb.length);
    const lev = maxLen ? 1 - pjTempLevenshtein(ka, kb) / maxLen : 1;
    const setA = new Set(ka.split(' '));
    const setB = new Set(kb.split(' '));
    let irisan = 0;
    setA.forEach(t => { if (setB.has(t)) irisan += 1; });
    const jaccard = new Set([...setA, ...setB]).size
        ? irisan / new Set([...setA, ...setB]).size : 0;
    const aDidalamB = ka.split(' ').every(t => setB.has(t));
    const bDidalamA = kb.split(' ').every(t => setA.has(t));
    const terkandung = (aDidalamB || bDidalamA) && Math.min(setA.size, setB.size) >= 1 ? 0.9 : 0;
    return Math.max(lev, jaccard, terkandung);
}

function pjTempKlasifikasiWA(line) {
    const up = String(line || '').trim().toUpperCase();
    if (!up) return { tipe: 'skip' };
    if (up.includes('ATAS BERKAT')) return { tipe: 'skip' };
    if (up.startsWith('ABSENSI') || up.startsWith('*ABSENSI')) return { tipe: 'skip' };
    if (/^HARI\s*:/.test(up)) return { tipe: 'skip' };
    if (up.includes('TGL') || up.includes('TANGGAL')) return { tipe: 'skip' };
    if (/^NAMA\s+PJ\s*:/.test(up) || up.startsWith('NAMA PJ')) return { tipe: 'skip' };
    if (/^NAMA\s*[\/\-|\u00B7]\s*BIDANG/.test(up)) return { tipe: 'skip' };
    if (/^NAMA\/BIDANG/.test(up)) return { tipe: 'skip' };
    const mWaktu = up.match(/^WAKTU\s*:\s*(\S+)/);
    if (mWaktu) {
        const k = mWaktu[1].toUpperCase();
        const sesi = (k.startsWith('PAG') || k.startsWith('SIA')) ? 'Pagi' : k.startsWith('MAL') ? 'Malam' : mWaktu[1];
        return { tipe: 'sesi', sesi: sesi };
    }
    return null;
}

function pjTempPisahJabatanOrg(namaAwal, knownOrgs, knownBidangs) {
    const tokens = String(namaAwal || '').trim().split(/\s+/).filter(Boolean);
    let bidang = '', org = '';
    while (tokens.length > 1) {
        const terakhir = tokens[tokens.length - 1];
        const norm = pjTempNorm(terakhir);
        if (!org && norm && knownOrgs.has(norm)) { org = terakhir; tokens.pop(); continue; }
        if (!bidang && norm && (knownBidangs.has(norm) || PJ_TEMP_JABATAN.has(norm))) { bidang = terakhir; tokens.pop(); continue; }
        break;
    }
    return { nama: tokens.join(' '), bidang: bidang, org: org };
}

function pjTempEkstrakBaris(line, knownOrgs, knownBidangs) {
    let s = String(line || '');
    s = s.replace(/^\*{1,2}[^*]*\*{1,2}\s*/, '');
    s = s.replace(/\*/g, ' ');
    s = s.replace(/^\d{1,2}[:\.]\d{2}\s*/, '');
    s = s.replace(/^(\d+[\.\-\)]\s*|[\-\u2022\u00B7\*]\s*)+/, '');
    // Tab dipertahankan supaya baris Excel "NAMA\tBIDANG\tORG" tetap terpisah.
    s = s.replace(/[ \u00A0]+/g, ' ').trim();
    if (!s) return null;

    let nama = '', bidang = '', org = '';
    const paren = s.match(/^(.*?)[\(\[（](.+?)[\)\]）]$/);
    if (paren) {
        nama = paren[1].trim();
        org = paren[2].trim();
    } else {
        let cols;
        if (s.includes('\t')) cols = s.split('\t').map(c => c.trim()).filter(Boolean);
        else if (/\s{2,}/.test(s)) cols = s.split(/\s{2,}/).map(c => c.trim()).filter(Boolean);
        else if (/[-,\/;\|]/.test(s)) cols = s.split(/[-,\/;\|]/).map(c => c.trim()).filter(Boolean);
        else cols = [s];

        if (cols.length >= 3) {
            nama = cols[0]; bidang = cols[1]; org = cols[2];
        } else if (cols.length === 2) {
            nama = cols[0];
            if (knownOrgs.has(pjTempNorm(cols[1]))) org = cols[1];
            else bidang = cols[1];
        } else {
            const pisah = pjTempPisahJabatanOrg(cols[0], knownOrgs, knownBidangs);
            nama = pisah.nama; bidang = pisah.bidang; org = pisah.org;
        }
    }

    const displayNama = pjTempBersihTitel(nama.toUpperCase().replace(/\s+/g, ' ').trim());
    if (!displayNama) return null;
    return { nama: displayNama, kata: pjTempNorm(displayNama), bidang: bidang, org: org };
}

async function pjTempMuatMaster() {
    try {
        const rows = await pjRpc('pj_cari_master', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_q: null,
            p_limit: 50
        });
        pjTempState.masterCache = Array.isArray(rows) ? rows : [];
    } catch (e) {
        pjTempState.masterCache = [];
    }
}

function pjTempCariMaster(kata) {
    const target = pjTempNormCocok(kata);
    let exact = null, mirip = null, best = 0;
    for (const r of pjTempState.masterCache) {
        const n = pjTempNormCocok(r.nama);
        if (!n) continue;
        if (n === target) {
            exact = { nip: r.nip, nama: r.nama, jabatan: r.zona || '', org: '' };
            break;
        }
        const sc = pjTempSkor(n, target);
        if (sc >= PJ_TEMP_AMBANG_MIRIP && sc > best) {
            best = sc;
            mirip = { nip: r.nip, nama: r.nama, jabatan: r.zona || '', org: '', score: sc };
        }
    }
    return { exact, mirip };
}

function pjTempSetDikenal() {
    const orgs = new Set();
    const bidangs = new Set();
    (statePj.temporer || []).forEach(r => {
        if (r.organisasi) orgs.add(pjTempNorm(r.organisasi));
        if (r.bidang) bidangs.add(pjTempNorm(r.bidang));
    });
    pjTempState.masterCache.forEach(r => {
        if (r.zona) bidangs.add(pjTempNorm(r.zona));
    });
    return { orgs, bidangs };
}

function pjTempIsiDatalists() {
    (statePj.temporer || []).forEach(r => {
        if (r.bidang) pjTempTambahOpsi('pjTemporerListBidang', r.bidang);
        if (r.organisasi) pjTempTambahOpsi('pjTemporerListOrg', r.organisasi);
    });
}

function pjTempTambahOpsi(id, nilai) {
    const list = $pj(id);
    if (!list || !nilai) return;
    const val = String(nilai).trim();
    if (!val || [...list.options].some(o => o.value === val)) return;
    const o = document.createElement('option');
    o.value = val;
    list.appendChild(o);
}

function pjTemporerSimpanDraft() {
    try {
        const review = $pj('pjTemporerStepReview') && !$pj('pjTemporerStepReview').classList.contains('hidden');
        localStorage.setItem(PJ_TEMP_DRAFT_KEY, JSON.stringify({
            text: $pj('pjTemporerNama')?.value || '',
            tanggal: $pj('pjTemporerTanggal')?.value || '',
            sesi: $pj('pjTemporerSesi')?.value || 'Pagi',
            keterangan: $pj('pjTemporerKeterangan')?.value || '',
            view: review ? 'review' : 'paste',
            staging: pjTempState.staging
        }));
    } catch (e) { /* localStorage bisa diblokir; draft bukan keharusan */ }
}

function pjTemporerMuatDraft() {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(PJ_TEMP_DRAFT_KEY) || 'null'); } catch (e) { draft = null; }
    if (!draft) return;
    if ($pj('pjTemporerTanggal') && draft.tanggal) $pj('pjTemporerTanggal').value = draft.tanggal;
    if ($pj('pjTemporerSesi') && draft.sesi) $pj('pjTemporerSesi').value = draft.sesi;
    if ($pj('pjTemporerKeterangan')) $pj('pjTemporerKeterangan').value = draft.keterangan || '';
    if ($pj('pjTemporerNama')) $pj('pjTemporerNama').value = draft.text || '';
    pjSetDefaultTemporer();
    if (draft.view === 'review' && Array.isArray(draft.staging) && draft.staging.length) {
        pjTempState.staging = draft.staging;
        pjTempRenderStaging();
        $pj('pjTemporerStepPaste')?.classList.add('hidden');
        $pj('pjTemporerStepReview')?.classList.remove('hidden');
    }
}

async function pjTemporerPreview() {
    const raw = $pj('pjTemporerNama')?.value || '';
    const tanggal = $pj('pjTemporerTanggal')?.value || statePj.tanggal || hariIniJakarta();
    const { orgs, bidangs } = pjTempSetDikenal();
    const baris = [];
    let sesiTerdeteksi = null;

    raw.split(/\r?\n/).forEach(l => {
        const meta = pjTempKlasifikasiWA(l);
        if (meta && meta.tipe === 'skip') return;
        if (meta && meta.tipe === 'sesi') { sesiTerdeteksi = meta.sesi; return; }
        const p = pjTempEkstrakBaris(l, orgs, bidangs);
        if (p) baris.push(p);
    });

    if (sesiTerdeteksi && $pj('pjTemporerSesi') && $pj('pjTemporerSesi').value !== sesiTerdeteksi) {
        $pj('pjTemporerSesi').value = sesiTerdeteksi;
        pjToast(`Sesi otomatis disesuaikan: ${sesiTerdeteksi}.`);
    }
    if (!baris.length) {
        pjToast('Teks data masih kosong / tidak dapat dibaca!', 'error');
        return;
    }

    await pjTempMuatMaster();
    await pjMuatTemporer();

    const sesi = $pj('pjTemporerSesi')?.value || 'Pagi';
    const dilihat = new Set();
    pjTempState.staging = baris.map(p => {
        const match = pjTempCariMaster(p.kata);
        const dupDb = pjTempState.dbSet.has(p.kata + '|' + sesi);
        const dupInput = dilihat.has(p.kata);
        dilihat.add(p.kata);
        let status = 'baru';
        let bidang = p.bidang || 'Temporer';
        let org = p.org || '-';
        if (match.exact) {
            status = 'exact';
            bidang = p.bidang || match.exact.jabatan || 'Temporer';
        } else if (match.mirip) {
            status = 'typo';
            bidang = p.bidang || match.mirip.jabatan || 'Temporer';
        }
        return {
            nama: p.nama, kata: p.kata, bidang: bidang, org: org,
            status: status, flag: dupDb ? 'dupdb' : dupInput ? 'dupinput' : 'none',
            mirip: match.mirip ? match.mirip.nama : ''
        };
    });

    pjTempRenderStaging();
    $pj('pjTemporerStepPaste')?.classList.add('hidden');
    $pj('pjTemporerStepReview')?.classList.remove('hidden');
    pjTemporerSimpanDraft();
}

function pjTempStatusHtml(status, dupDb, dupInput, mirip) {
    const pill = (txt, cls) => `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border whitespace-nowrap ${cls}">${txt}</span>`;
    let html = '';
    if (dupDb) html += pill('<i class="fa-solid fa-triangle-exclamation"></i> Sudah Absen', 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400 border-red-200 dark:border-red-500/20');
    else if (dupInput) html += pill('<i class="fa-solid fa-triangle-exclamation"></i> Duplikat Input', 'bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400 border-orange-200 dark:border-orange-500/20');
    if (status === 'exact') html += pill('<i class="fa-solid fa-user-check"></i> Terdaftar', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20');
    else if (status === 'typo') {
        html += pill('<i class="fa-solid fa-circle-question"></i> Mirip Master', 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border-amber-200 dark:border-amber-500/20');
        if (mirip) html += `<div class="mt-1 text-[10px] text-amber-600 dark:text-amber-400">Diduga: ${pjEscape(mirip)}</div>`;
    } else html += pill('<i class="fa-solid fa-user-plus"></i> Relawan Baru', 'bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border-blue-200 dark:border-blue-500/20');
    return html;
}

function pjTempRenderStaging() {
    const body = $pj('pjTemporerStagingBody');
    if (!body) return;
    body.innerHTML = pjTempState.staging.map((row, idx) => `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors" data-idx="${idx}" data-status="${pjEscape(row.status)}" data-flag="${pjEscape(row.flag)}">
            <td class="px-4 py-2 text-center font-bold text-slate-400 bg-slate-50 dark:bg-slate-700/40 border-r border-slate-100 dark:border-slate-700/50">${idx + 1}</td>
            <td class="px-4 py-2">
                <input type="text" id="pjTempNama-${idx}" value="${pjEscape(row.nama)}" oninput="pjTempReval(${idx})"
                    class="w-full bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 text-sm font-bold text-primary outline-none uppercase focus:border-primary focus:ring-1 focus:ring-primary shadow-sm">
            </td>
            <td class="px-4 py-2">
                <input list="pjTemporerListBidang" id="pjTempBidang-${idx}" value="${pjEscape(row.bidang)}" placeholder="Ketik/Pilih Bidang..."
                    class="w-full bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-sm">
            </td>
            <td class="px-4 py-2">
                <input list="pjTemporerListOrg" id="pjTempOrg-${idx}" value="${pjEscape(row.org)}" placeholder="Ketik/Pilih Organisasi..."
                    class="w-full bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-sm">
            </td>
            <td class="px-4 py-2">${pjTempStatusHtml(row.status, row.flag === 'dupdb', row.flag === 'dupinput', row.mirip)}</td>
            <td class="px-4 py-2 text-center">
                <button type="button" onclick="pjTempHapusBaris(this)" title="Hapus baris"
                    class="text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 w-8 h-8 rounded-lg transition-colors flex items-center justify-center mx-auto">
                    <i class="fa-solid fa-trash-can text-sm"></i>
                </button>
            </td>
        </tr>`).join('');
    pjTempHitungRingkasan();
}

function pjTempReval(idx) {
    const input = $pj('pjTempNama-' + idx);
    const tr = input?.closest('tr');
    if (!input || !tr) return;
    const row = pjTempState.staging[idx];
    if (!row) return;
    const nama = input.value.trim().toUpperCase().replace(/\s+/g, ' ');
    const kata = pjTempNorm(nama);
    row.nama = nama;
    row.kata = kata;
    const match = pjTempCariMaster(kata);
    row.status = match.exact ? 'exact' : match.mirip ? 'typo' : 'baru';
    row.mirip = match.mirip ? match.mirip.nama : '';
    const sesi = $pj('pjTemporerSesi')?.value || 'Pagi';
    let dupDb = pjTempState.dbSet.has(kata + '|' + sesi);
    let dupInput = false;
    pjTempState.staging.forEach((other, i) => {
        if (i !== idx && other.kata === kata) dupInput = true;
    });
    row.flag = dupDb ? 'dupdb' : dupInput ? 'dupinput' : 'none';
    tr.setAttribute('data-status', row.status);
    tr.setAttribute('data-flag', row.flag);
    const td = tr.querySelectorAll('td')[4];
    if (td) td.innerHTML = pjTempStatusHtml(row.status, dupDb, dupInput, row.mirip);
    pjTempHitungRingkasan();
    pjTemporerSimpanDraft();
}

function pjTempHapusBaris(btn) {
    const tr = btn?.closest('tr');
    if (!tr) return;
    const idx = Number(tr.getAttribute('data-idx'));
    pjTempState.staging.splice(idx, 1);
    pjTempRenderStaging();
    pjTemporerSimpanDraft();
}

function pjTempHitungRingkasan() {
    const el = $pj('pjTemporerSummary');
    if (!el) return;
    const rows = Array.isArray(pjTempState.staging) ? pjTempState.staging : [];
    let exact = 0, typo = 0, baru = 0, duplikat = 0;
    rows.forEach(r => {
        if (r.flag && r.flag !== 'none') duplikat++;
        if (r.status === 'exact') exact++;
        else if (r.status === 'typo') typo++;
        else baru++;
    });
    const chip = (txt, cls, icon) => `<span class="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${cls}"><i class="fa-solid ${icon}"></i> ${txt}</span>`;
    let html = chip(`Total: ${rows.length} baris`, 'bg-slate-100 text-slate-700 dark:bg-slate-700/40 dark:text-slate-200 border-slate-200 dark:border-slate-600', 'fa-list');
    html += chip(`Terdaftar: ${exact}`, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20', 'fa-user-check');
    if (typo > 0) html += chip(`Perlu dicek: ${typo}`, 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border-amber-200 dark:border-amber-500/20', 'fa-circle-question');
    html += chip(`Baru: ${baru}`, 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border-blue-200 dark:border-blue-500/20', 'fa-user-plus');
    if (duplikat > 0) html += chip(`Duplikat: ${duplikat}`, 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400 border-red-200 dark:border-red-500/20', 'fa-triangle-exclamation');
    el.innerHTML = html;
}

function pjTemporerKembaliEdit() {
    $pj('pjTemporerStepReview')?.classList.add('hidden');
    $pj('pjTemporerStepPaste')?.classList.remove('hidden');
    pjTemporerSimpanDraft();
}

async function pjTemporerSubmit() {
    const btn = $pj('pjTemporerSubmit');
    try {
        const rows = pjTempState.staging.filter(r => String(r.nama || '').trim());
        if (!rows.length) {
            pjToast('Tidak ada baris valid untuk disimpan.', 'error');
            return;
        }
        const dup = rows.filter(r => r.flag && r.flag !== 'none').length;
        const typo = rows.filter(r => r.status === 'typo').length;
        if (dup && !confirm(`${dup} baris berstatus duplikat. Tetap lanjutkan penyimpanan?`)) return;
        if (typo && !confirm(`${typo} nama mirip dengan Master. Tetap simpan sebagai temporer?`)) return;

        const namaList = [];
        const bidangList = [];
        const orgList = [];
        pjTempState.staging.forEach((r, i) => {
            const nama = String($pj('pjTempNama-' + i)?.value || r.nama).trim().toUpperCase();
            if (!nama) return;
            namaList.push(nama);
            bidangList.push(String($pj('pjTempBidang-' + i)?.value || r.bidang || '').trim());
            orgList.push(String($pj('pjTempOrg-' + i)?.value || r.org || '').trim());
        });

        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menyimpan...'; }
        const tanggalSimpan = $pj('pjTemporerTanggal')?.value || statePj.tanggal || hariIniJakarta();
        const sesiSimpan = $pj('pjTemporerSesi')?.value || 'Pagi';
        let ketAsli = $pj('pjTemporerKeterangan')?.value || '';
        const hariIniTmp = hariIniJakarta();
        if (tanggalSimpan > hariIniTmp) {
            pjToast('Tanggal absen tidak boleh di masa depan.', 'error');
            return;
        }
        if (tanggalSimpan < batasSusulanPj()) {
            pjToast('Susulan kertas maksimal 7 hari ke belakang.', 'error');
            return;
        }
        if (tanggalSimpan < hariIniTmp) {
            let alasan = String(ketAsli || '').trim();
            if (!alasan) {
                const jawab = prompt('Absen susulan kertas: tulis alasan (mis. server down).');
                if (!jawab || !jawab.trim()) {
                    pjToast('Alasan susulan wajib diisi.', 'error');
                    return;
                }
                alasan = jawab.trim();
            }
            if (!alasan.startsWith(SUSULAN_KERTAS)) alasan = `${SUSULAN_KERTAS} ${alasan}`;
            ketAsli = alasan;
        }
        let hasil;
        try {
            hasil = await pjRpc('pj_temporer_simpan', {
                p_lokasi: statePj.slug,
                p_kode: statePj.kode,
                p_tanggal: tanggalSimpan,
                p_sesi: sesiSimpan,
                p_nama_list: namaList,
                p_bidang_list: bidangList,
                p_org_list: orgList,
                p_keterangan: ketAsli || null
            });
        } catch (err) {
            // DB belum terpasang Fase45 (RPC 6 argumen). Fallback lokal supaya
            // tombol Simpan tetap bisa diuji tanpa migration: bidang/org ditaruh
            // di keterangan sementara.
            const pesan = String(err?.message || err || '');
            const rpcBelumAda = /does not exist|not found|schema cache|PGRST|404|pj_temporer_simpan\(/i.test(pesan);
            if (!rpcBelumAda) throw err;
            const rincian = namaList.map((nama, i) =>
                `${nama}: ${bidangList[i] || 'Temporer'} / ${orgList[i] || '-'}`).join('\n');
            hasil = await pjRpc('pj_temporer_simpan', {
                p_lokasi: statePj.slug,
                p_kode: statePj.kode,
                p_tanggal: tanggalSimpan,
                p_sesi: sesiSimpan,
                p_nama_list: namaList,
                p_keterangan: [ketAsli, rincian].filter(Boolean).join('\n') || null
            });
            pjToast('DB belum mendukung kolom bidang/organisasi; disimpan lewat RPC lama.', 'sukses');
        }

        pjTempState.staging = [];
        if ($pj('pjTemporerNama')) $pj('pjTemporerNama').value = '';
        $pj('pjTemporerStepReview')?.classList.add('hidden');
        $pj('pjTemporerStepPaste')?.classList.remove('hidden');
        pjTemporerSimpanDraft();
        const inserted = hasil?.inserted ?? 0;
        const skipped = hasil?.skipped ?? 0;
        pjToast(`Tersimpan ${inserted} nama${skipped ? ', ' + skipped + ' duplikat dilewati' : ''}.`, 'sukses');
        await pjMuatTemporer();
        if (($pj('pjJenisRiwayat')?.value || 'semua') !== 'tetap') muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Simpan Permanen ke Database'; }
    }
}

// Kompatibilitas dengan pemanggil lama.
function pjSimpanTemporer() {
    return pjTemporerSubmit();
}

function renderTemporer() {
    const rows = Array.isArray(statePj.temporer) ? statePj.temporer : [];
    const body = $pj('pjTabelTemporer');
    const kosong = $pj('pjTemporerKosong');
    const count = $pj('pjTemporerCount');
    const ringkas = $pj('pjTemporerRingkas');
    if (count) count.textContent = String(rows.length);
    const tgl = $pj('pjTemporerTanggal')?.value || statePj.tanggal || hariIniJakarta();
    if (ringkas) ringkas.textContent = pjFormatTanggal(tgl) + ' • ' + rows.length + ' nama';
    if (kosong) kosong.classList.toggle('hidden', rows.length > 0);
    if (!body) return;
    body.innerHTML = rows.map((r) => {
        const nama = pjEscape(r.nama || '-');
        const sesi = pjEscape(r.sesi || '-');
        const bidang = pjEscape(r.bidang || '-');
        const org = pjEscape(r.organisasi || '-');
        const ket = pjEscape(r.keterangan || '-');
        const id = Number(r.id);
        return `<tr>
            <td class="px-3 py-2 font-semibold">${nama}</td>
            <td class="px-3 py-2">${bidang}</td>
            <td class="px-3 py-2">${org}</td>
            <td class="px-3 py-2">${sesi}</td>
            <td class="px-3 py-2 text-slate-500">${ket}</td>
            <td class="px-3 py-2">
                <button type="button" class="text-red-600 hover:text-red-700 font-bold" data-id="${id}" data-nama="${nama}" onclick="pjHapusTemporer(this.dataset.id, this.dataset.nama)">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
    pjTempIsiDatalists();
}

async function pjMuatTemporer() {
    try {
        const tanggal = $pj('pjTemporerTanggal')?.value || statePj.tanggal || hariIniJakarta();
        const rows = await pjRpc('pj_temporer_daftar', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_tanggal: tanggal,
            p_sesi: null
        });
        statePj.temporer = Array.isArray(rows) ? rows : [];
        const sesi = $pj('pjTemporerSesi')?.value || 'Pagi';
        pjTempState.dbSet = new Set(statePj.temporer
            .filter(r => !sesi || r.sesi === sesi)
            .map(r => pjTempNorm(r.nama) + '|' + r.sesi));
        pjTempState.tanggalCache = tanggal;
        renderTemporer();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

async function pjHapusTemporer(id, nama) {
    if (!confirm(`Hapus absen temporer "${nama || ''}"?`)) return;
    try {
        await pjRpc('pj_temporer_hapus', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_id: Number(id)
        });
        pjToast('Data temporer dihapus.', 'sukses');
        await pjMuatTemporer();
        if (($pj('pjJenisRiwayat')?.value || 'semua') !== 'tetap') muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Tambah relawan ----------
let timerCari = null;
function bukaModalTambah() {
    tutupModalEditRelawan();
    try {
        statePj.relawanDipilih.clear();
        statePj.hasilCari = [];
        $pj('modalTambah').classList.remove('hidden');
        $pj('modalTambah').classList.add('flex');
        $pj('cariRelawan').value = '';
        $pj('pilihSemuaRelawan').checked = false;
        $pj('cariRelawanKosong').classList.add('hidden');
        $pj('hasilCariRelawan').innerHTML = '<div class="p-4 text-center text-slate-400 text-xs"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat daftar relawan...</div>';
        perbaruiRingkasanPilihan();
        setTimeout(() => $pj('cariRelawan').focus(), 50);
        cariRelawan('');
    } catch (e) {
        pjToast(e.message || 'Gagal membuka modal tambah anggota', 'error');
    }
}

function tutupModalTambah() {
    $pj('modalTambah').classList.add('hidden');
    $pj('modalTambah').classList.remove('flex');
}

function namaCalon(nip) {
    return statePj.hasilCari.find((row) => row.nip === nip)?.nama || nip;
}

function lokasiSamaDenganPj(lokasi) {
    return String(lokasi || '').trim().toLocaleLowerCase('id-ID') === String(statePj.lokasi || '').trim().toLocaleLowerCase('id-ID');
}

function perbaruiRingkasanPilihan() {
    const jumlah = statePj.relawanDipilih.size;
    $pj('jumlahRelawanDipilih').textContent = jumlah.toLocaleString('id-ID');
    $pj('btnTambahRombongan').disabled = jumlah === 0;
    const tersedia = statePj.hasilCari.filter((row) => row.bisa_direkrut);
    $pj('pilihSemuaRelawan').checked = tersedia.length > 0 && tersedia.every((row) => statePj.relawanDipilih.has(row.nip));
}

function togglePilihRelawan(nip, dipilih) {
    if (dipilih) statePj.relawanDipilih.add(nip);
    else statePj.relawanDipilih.delete(nip);
    perbaruiRingkasanPilihan();
}

function pilihSemuaRelawan(dipilih) {
    statePj.hasilCari.filter((row) => row.bisa_direkrut).forEach((row) => {
        if (dipilih) statePj.relawanDipilih.add(row.nip);
        else statePj.relawanDipilih.delete(row.nip);
    });
    renderHasilCariRelawan();
}

function renderHasilCariRelawan() {
    const daftar = statePj.hasilCari;
    if (daftar.length === 0) {
        $pj('hasilCariRelawan').innerHTML = '';
        perbaruiRingkasanPilihan();
        return;
    }

    $pj('hasilCariRelawan').innerHTML = `<div class="px-2 py-1 text-xs font-bold text-slate-500 mb-1">${daftar.length} relawan ditemukan</div>` + daftar.map((r) => {
        const sudahDiLokasiIni = !r.bisa_direkrut && lokasiSamaDenganPj(r.lokasi_sekarang);
        let aksi = '';
        if (r.bisa_direkrut) {
            const checked = statePj.relawanDipilih.has(r.nip) ? ' checked' : '';
            aksi = `<label class="flex items-center gap-2 text-xs font-bold cursor-pointer rounded-lg border border-emerald-200 dark:border-emerald-500/30 px-3 py-2 text-emerald-700 dark:text-emerald-300"><input type="checkbox" class="accent-emerald-600" onchange="togglePilihRelawan('${pjEscape(r.nip)}', this.checked)"${checked}>Pilih</label>`;
        } else if (sudahDiLokasiIni) {
            aksi = '<span class="text-xs font-bold text-emerald-600">Sudah dipantau</span>';
        } else {
            aksi = `<button onclick="pjAjukanTransfer('${pjEscape(r.nip)}')" class="text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white px-3 py-2 rounded-lg whitespace-nowrap"><i class="fa-solid fa-right-left mr-1"></i>Minta Transfer</button>`;
        }
        const catatan = labelSisaMasaKerja(r);
        return `<div class="flex items-center justify-between gap-3 py-3 border-b border-slate-100 dark:border-slate-700/50 last:border-0">
            <div class="flex items-center gap-3 min-w-0">
                ${pjAvatarHtml(r.foto_url, r.nama, 'w-16 h-16', r.foto_path)}
                <div class="min-w-0">
                    <p class="text-sm font-bold truncate">${pjEscape(r.nama)}</p>
                    <p class="text-xs text-slate-500 truncate">NIP: ${pjEscape(r.nip)}</p>
                    <p class="text-[11px] text-slate-500 truncate">Asal DPD: ${pjEscape(r.asal_organisasi || 'belum diisi')} • Zona: ${pjEscape(r.zona || 'zona belum diisi')}</p>
                    ${r.lokasi_sekarang ? `<p class="text-[11px] font-bold ${sudahDiLokasiIni ? 'text-emerald-600' : 'text-amber-600'}">${sudahDiLokasiIni ? 'Dalam pantauan lokasi ini' : `Sedang dipantau: ${pjEscape(r.lokasi_sekarang)}`}</p>` : ''}
                    ${catatan ? `<p class="text-xs font-bold text-amber-700">${pjEscape(catatan)}</p>` : ''}
                </div>
            </div>
            ${aksi}
        </div>`;
    }).join('');
    perbaruiRingkasanPilihan();
}

async function cariRelawan(q) {
    try {
        const rows = await pjRpc('pj_cari_master', {
            p_lokasi: statePj.slug, p_kode: statePj.kode, p_q: q || '', p_limit: 500
        });
        const daftar = Array.isArray(rows) ? rows : [];
        statePj.hasilCari = daftar;

        if (daftar.length === 0) {
            $pj('cariRelawanKosong').classList.remove('hidden');
            $pj('cariRelawanKosong').textContent = q
                ? `Tidak ada relawan tetap yang cocok dengan "${pjEscape(q)}".`
                : 'Tidak ada relawan tetap yang tersedia. Pastikan relawan sudah diubah statusnya menjadi “Tetap” di Master Data.';
            $pj('hasilCariRelawan').innerHTML = '';
        } else {
            $pj('cariRelawanKosong').classList.add('hidden');
            renderHasilCariRelawan();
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

async function pjRekrut(nip) {
    try {
        const hasil = await pjRpc('pj_rekrut', { p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip });
        const nama = namaCalon(nip);
        const menyusul = hasil && hasil.masa_kerja_menyusul === true;
        pjToast(menyusul
            ? `${nama || 'Relawan'} ditambahkan, masa kerja menyusul — minta ketua zona mengisi`
            : `${nama || 'Relawan'} ditambahkan ke lokasi ini`,
            menyusul ? 'info' : 'sukses');
        statePj.relawanDipilih.delete(nip);
        await Promise.all([muatSemua(), cariRelawan($pj('cariRelawan').value)]);
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

async function pjRekrutRombongan() {
    const nips = Array.from(statePj.relawanDipilih);
    if (!nips.length) return;
    const tombol = $pj('btnTambahRombongan');
    tombol.disabled = true;
    tombol.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menambahkan...';
    const gagal = [];
    let berhasil = 0;
    for (const nip of nips) {
        try {
            await pjRpc('pj_rekrut', { p_lokasi: statePj.slug, p_kode: statePj.kode, p_nip: nip });
            statePj.relawanDipilih.delete(nip);
            berhasil += 1;
        } catch (e) {
            gagal.push(`${namaCalon(nip)}: ${e.message}`);
        }
    }
    tombol.innerHTML = '<i class="fa-solid fa-users mr-1"></i>Tambahkan Terpilih';
    await Promise.all([muatSemua(), cariRelawan($pj('cariRelawan').value)]);
    if (gagal.length) {
        pjToast(`${berhasil} berhasil, ${gagal.length} gagal. ${gagal[0]}`, 'error');
    } else {
        pjToast(`${berhasil} relawan masuk dalam pantauan ${statePj.lokasi}`, 'sukses');
        tutupModalTambah();
    }
}

async function pjAjukanTransfer(nip) {
    const row = statePj.hasilCari.find((item) => item.nip === nip);
    if (!row || !row.lokasi_sekarang) return;
    if (!confirm(`Minta transfer ${row.nama} dari ${row.lokasi_sekarang} ke ${statePj.lokasi}? PJ asal harus menyetujui terlebih dahulu.`)) return;
    try {
        await pjRpc('pj_ajukan_transfer', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_nip: nip,
            p_catatan: `Diminta oleh PJ ${statePj.lokasi}`
        });
        pjToast('Permintaan transfer dikirim ke PJ asal', 'sukses');
        await Promise.all([cariRelawan($pj('cariRelawan').value), muatTransfer(false)]);
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Transfer antar-PJ ----------
function labelStatusTransfer(status) {
    const peta = {
        menunggu_pemilik: 'Menunggu persetujuan PJ asal',
        menunggu_penerima: 'Menunggu konfirmasi PJ tujuan',
        disetujui: 'Transfer selesai',
        ditolak: 'Ditolak',
        dibatalkan: 'Dibatalkan'
    };
    return peta[status] || status;
}

function renderTransfer() {
    const rows = statePj.transfer || [];
    const menunggu = rows.filter((row) => row.butuh_keputusan).length;
    const badge = $pj('badgeTransfer');
    badge.textContent = menunggu;
    badge.classList.toggle('hidden', menunggu === 0);
    badge.classList.toggle('flex', menunggu > 0);
    $pj('transferKosong').classList.toggle('hidden', rows.length > 0);

    $pj('daftarTransfer').innerHTML = rows.map((row) => {
        const lokasiAsal = String(row.dari_lokasi || '');
        const lokasiTujuan = String(row.ke_lokasi || '');
        const lokasiIniAsal = lokasiSamaDenganPj(lokasiAsal);
        const lokasiIniTujuan = lokasiSamaDenganPj(lokasiTujuan);
        let aksi = '';
        if (row.butuh_keputusan) {
            const tahap = lokasiIniAsal ? 'melepas relawan ini' : 'menerima relawan ini';
            aksi = `<div class="flex gap-2 mt-3">
                <button onclick="pjPutuskanTransfer(${Number(row.id)}, true)" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"><i class="fa-solid fa-check mr-1"></i>Setujui ${pjEscape(tahap)}</button>
                <button onclick="pjPutuskanTransfer(${Number(row.id)}, false)" class="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 text-xs font-bold border border-red-200 dark:border-red-500/30">Tolak</button>
            </div>`;
        } else if (lokasiIniTujuan && ['menunggu_pemilik', 'menunggu_penerima'].includes(row.status)) {
            aksi = `<button onclick="pjBatalkanTransfer(${Number(row.id)})" class="mt-3 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-500">Batalkan permintaan</button>`;
        }
        const warna = row.status === 'disetujui' ? 'text-emerald-600' : row.status === 'ditolak' ? 'text-red-600' : 'text-amber-600';
        return `<article class="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
            <div class="flex items-start justify-between gap-3">
                <div>
                    <p class="font-black text-sm">${pjEscape(row.nama)}</p>
                    <p class="text-xs font-mono text-slate-400">${pjEscape(row.nip)}</p>
                </div>
                <span class="text-[11px] font-bold ${warna}">${pjEscape(labelStatusTransfer(row.status))}</span>
            </div>
            <div class="mt-2 flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                <span>${pjEscape(lokasiAsal)}</span><i class="fa-solid fa-arrow-right text-indigo-500"></i><span>${pjEscape(lokasiTujuan)}</span>
            </div>
            ${row.catatan ? `<p class="text-[11px] text-slate-500 mt-2">${pjEscape(row.catatan)}</p>` : ''}
            ${row.alasan_penolakan ? `<p class="text-[11px] text-red-600 mt-1">Alasan: ${pjEscape(row.alasan_penolakan)}</p>` : ''}
            ${aksi}
        </article>`;
    }).join('');
}

async function muatTransfer(tampilkanModal = true) {
    if (tampilkanModal) {
        $pj('modalTransfer').classList.remove('hidden');
        $pj('modalTransfer').classList.add('flex');
        $pj('daftarTransfer').innerHTML = '<div class="py-6 text-center text-xs text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Memuat transfer...</div>';
    }
    try {
        const rows = await pjRpc('pj_transfer_daftar', { p_lokasi: statePj.slug, p_kode: statePj.kode });
        statePj.transfer = Array.isArray(rows) ? rows : [];
        renderTransfer();
    } catch (e) {
        if (tampilkanModal) pjToast(e.message, 'error');
    }
}

function tutupModalTransfer() {
    $pj('modalTransfer').classList.add('hidden');
    $pj('modalTransfer').classList.remove('flex');
}

async function pjPutuskanTransfer(id, setuju) {
    const alasan = setuju ? null : prompt('Alasan penolakan (opsional):', '') || null;
    if (!setuju && !confirm('Tolak permintaan transfer ini?')) return;
    try {
        const hasil = await pjRpc('pj_putuskan_transfer', {
            p_lokasi: statePj.slug,
            p_kode: statePj.kode,
            p_id: id,
            p_setuju: setuju,
            p_alasan: alasan
        });
        pjToast(setuju ? 'Keputusan transfer disimpan' : 'Permintaan transfer ditolak', setuju ? 'sukses' : 'info');
        await Promise.all([muatTransfer(false), muatSemua()]);
        if (hasil.status === 'disetujui') await muatRiwayat();
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

async function pjBatalkanTransfer(id) {
    if (!confirm('Batalkan permintaan transfer ini?')) return;
    try {
        await pjRpc('pj_batalkan_transfer', { p_lokasi: statePj.slug, p_kode: statePj.kode, p_id: id });
        pjToast('Permintaan transfer dibatalkan', 'info');
        await muatTransfer(false);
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

const SUSULAN_KERTAS = '[SUSULAN KERTAS]';

function tanggalAktifPj() {
    const el = $pj('pjTanggalKontrol');
    return (el && el.value) || statePj.tanggal || hariIniJakarta();
}

function batasSusulanPj() {
    const d = new Date(`${hariIniJakarta()}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 7);
    return d.toISOString().slice(0, 10);
}

function tanggalSusulanPj() {
    const hariIni = hariIniJakarta();
    const tgl = tanggalAktifPj();
    if (tgl > hariIni) {
        pjToast('Tanggal absen tidak boleh di masa depan.', 'error');
        return null;
    }
    if (tgl < batasSusulanPj()) {
        pjToast('Susulan kertas maksimal 7 hari ke belakang.', 'error');
        return null;
    }
    return tgl;
}

function pjGantiTanggalAbsen() {
    const tgl = tanggalSusulanPj();
    if (!tgl) {
        const el = $pj('pjTanggalKontrol');
        if (el) el.value = statePj.tanggal || hariIniJakarta();
        return;
    }
    muatSemua();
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

function badgeJenisRiwayatPj(jenis) {
    return jenis === 'temporer'
        ? '<span class="inline-flex ml-1.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold">Temporer</span>'
        : '<span class="inline-flex ml-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">Tetap</span>';
}

async function muatRiwayat() {
    const pilihan = $pj('pjPeriodeRiwayat').value || 'bulan';
    const jenis = $pj('pjJenisRiwayat')?.value || 'semua';
    const elTgl = $pj('pjTanggalRiwayat');
    if (elTgl) {
        const pakaiTanggal = pilihan === 'tanggal';
        elTgl.classList.toggle('hidden', !pakaiTanggal);
        if (pakaiTanggal && !elTgl.value) elTgl.value = hariIniJakarta();
    }
    const { dari, sampai } = pilihan === 'tanggal'
        ? (() => {
            const tgl = elTgl?.value || hariIniJakarta();
            return { dari: tgl, sampai: tgl };
        })()
        : rentangPeriode(pilihan);
    try {
        const ambilTetap = jenis !== 'temporer';
        const ambilTemporer = jenis !== 'tetap';
        const [hasilTetap, hasilTemporer] = await Promise.allSettled([
            ambilTetap
                ? pjRpc('pj_riwayat', {
                    p_lokasi: statePj.slug, p_kode: statePj.kode, p_dari: dari, p_sampai: sampai
                }).then((rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, _jenis: 'tetap' })))
                : Promise.resolve([]),
            ambilTemporer
                ? pjRpc('pj_temporer_riwayat', {
                    p_lokasi: statePj.slug, p_kode: statePj.kode, p_dari: dari, p_sampai: sampai
                }).then((rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, _jenis: 'temporer' })))
                : Promise.resolve([])
        ]);
        const rowsTetap = hasilTetap.status === 'fulfilled' ? hasilTetap.value : [];
        const rowsTemporer = hasilTemporer.status === 'fulfilled' ? hasilTemporer.value : [];
        if (hasilTetap.status === 'rejected' && hasilTemporer.status === 'rejected') throw hasilTetap.reason;
        if (hasilTetap.status === 'rejected') pjToast('Riwayat relawan tetap gagal dimuat: ' + (hasilTetap.reason?.message || 'error'), 'error');
        if (hasilTemporer.status === 'rejected') pjToast('Riwayat temporer gagal dimuat: ' + (hasilTemporer.reason?.message || 'error'), 'error');
        const daftar = [...rowsTetap, ...rowsTemporer].sort((a, b) =>
            String(b.tanggal || '').localeCompare(String(a.tanggal || '')) ||
            String(a.sesi || '').localeCompare(String(b.sesi || ''))
        );
        $pj('pjRiwayatKosong').textContent = pilihan === 'tanggal'
            ? `Belum ada absen pada tanggal ${pjFormatTanggal(dari)}.`
            : 'Belum ada absen pada periode ini.';
        $pj('pjRiwayatKosong').classList.toggle('hidden', daftar.length > 0);
        $pj('pjTabelRiwayat').innerHTML = daftar.map((r) => {
            const isTemporer = r._jenis === 'temporer';
            const detail = isTemporer
                ? [r.bidang, r.organisasi, r.keterangan].filter(Boolean).map(pjEscape).join(' · ')
                : '';
            return `
                <tr>
                    <td class="px-3 py-2 font-mono text-[11px]">${pjEscape(pjFormatTanggal(r.tanggal))}</td>
                    <td class="px-3 py-2 font-bold">${pjEscape(r.nama || '-')}${badgeJenisRiwayatPj(r._jenis)}${detail ? ' <span class="block text-[10px] text-slate-400 font-normal">' + detail + '</span>' : ''}</td>
                    <td class="px-3 py-2">${pjEscape(r.sesi || '-')}</td>
                    <td class="px-3 py-2">${isTemporer ? '<span class="text-slate-400">-</span>' : pjEscape(String(r.jam_masuk || '').slice(0, 5))}</td>
                    <td class="px-3 py-2">${isTemporer
                        ? '<span class="inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold">Temporer</span>'
                        : pjEscape(r.status || '-')}</td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        pjToast(e.message, 'error');
    }
}

// ---------- Export Laporan (PDF / JPG) ----------
// Pustaka di-lazy-load dari CDN hanya saat export dijalankan agar halaman PJ tetap ringan.
const PJ_EXPORT_CDN = {
    jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
    html2canvas: 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
};
let pjPustakaExportPromise = null;

function pjBukaModalExport() {
    const modal = $pj('modalExportPj');
    if (!modal) return;
    const hari = tanggalAktifPj();
    const dariEl = $pj('pjExportDari');
    const sampaiEl = $pj('pjExportSampai');
    if (dariEl && !dariEl.value) dariEl.value = awalBulan(hari);
    if (sampaiEl && !sampaiEl.value) sampaiEl.value = hari;
    pjPerbaruiInfoExport();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function pjTutupModalExport() {
    const modal = $pj('modalExportPj');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function pjKlikLatarExport(event) {
    if (event && event.target === $pj('modalExportPj')) pjTutupModalExport();
}

function pjFormatPilihanExport() {
    const el = document.querySelector('input[name="pjExportFormat"]:checked');
    return el && el.value === 'jpg' ? 'jpg' : 'pdf';
}

function pjLabelKategoriExport(kategori) {
    if (kategori === 'tetap') return 'Relawan Tetap';
    if (kategori === 'temporer') return 'Temporer / Kerja Bakti';
    return 'Campuran (Tetap + Temporer)';
}

function pjTanggalPanjang(iso) {
    return pjFormatTanggal(iso, '-');
}

function pjPeriodeExport() {
    const pilihan = $pj('pjExportPeriode')?.value || 'hari';
    const box = $pj('pjExportRentangBox');
    if (box) box.classList.toggle('hidden', pilihan !== 'rentang');
    if (pilihan !== 'rentang') {
        const tgl = tanggalAktifPj();
        return { ok: true, dari: tgl, sampai: tgl, label: pjTanggalPanjang(tgl) };
    }
    const dari = $pj('pjExportDari')?.value || '';
    const sampai = $pj('pjExportSampai')?.value || '';
    if (!dari || !sampai) return { ok: false, error: 'Lengkapi tanggal dari dan sampai.' };
    if (dari > sampai) return { ok: false, error: 'Tanggal dari tidak boleh setelah tanggal sampai.' };
    if (sampai > hariIniJakarta()) return { ok: false, error: 'Tanggal laporan tidak boleh di masa depan.' };
    const selisih = Math.round((Date.parse(`${sampai}T00:00:00Z`) - Date.parse(`${dari}T00:00:00Z`)) / 86400000);
    if (selisih > 92) return { ok: false, error: 'Rentang laporan maksimal 93 hari.' };
    return {
        ok: true, dari, sampai,
        label: dari === sampai ? pjTanggalPanjang(dari) : `${pjTanggalPanjang(dari)} – ${pjTanggalPanjang(sampai)}`
    };
}

function pjPerbaruiInfoExport() {
    const info = $pj('pjExportInfo');
    if (!info) return;
    const periode = pjPeriodeExport();
    const kategori = $pj('pjExportKategori')?.value || 'semua';
    const format = pjFormatPilihanExport();
    const btn = $pj('btnJalankanExportPj');
    if (btn) btn.innerHTML = `<i class="fa-solid fa-download mr-1"></i>Unduh ${format.toUpperCase()}`;
    if (!periode.ok) { info.textContent = periode.error; return; }
    info.textContent = `${periode.label} • ${pjLabelKategoriExport(kategori)} • ${format.toUpperCase()}`;
}

async function pjAmbilDataExport(dari, sampai, kategori) {
    const ambilTetap = kategori !== 'temporer';
    const ambilTemporer = kategori !== 'tetap';
    const [hasilTetap, hasilTemporer] = await Promise.allSettled([
        ambilTetap
            ? pjRpc('pj_riwayat', {
                p_lokasi: statePj.slug, p_kode: statePj.kode, p_dari: dari, p_sampai: sampai
            }).then((rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, _jenis: 'tetap' })))
            : Promise.resolve([]),
        ambilTemporer
            ? pjRpc('pj_temporer_riwayat', {
                p_lokasi: statePj.slug, p_kode: statePj.kode, p_dari: dari, p_sampai: sampai
            }).then((rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, _jenis: 'temporer' })))
            : Promise.resolve([])
    ]);
    if (hasilTetap.status === 'rejected' && hasilTemporer.status === 'rejected') throw hasilTetap.reason;
    if (hasilTetap.status === 'rejected') pjToast('Riwayat tetap gagal dimuat: ' + (hasilTetap.reason?.message || 'error'), 'error');
    if (hasilTemporer.status === 'rejected') pjToast('Riwayat temporer gagal dimuat: ' + (hasilTemporer.reason?.message || 'error'), 'error');
    const daftar = [
        ...(hasilTetap.status === 'fulfilled' ? hasilTetap.value : []),
        ...(hasilTemporer.status === 'fulfilled' ? hasilTemporer.value : [])
    ];
    daftar.sort((a, b) =>
        String(a.tanggal || '').localeCompare(String(b.tanggal || '')) ||
        String(a.sesi || '').localeCompare(String(b.sesi || '')) ||
        String(a.nama || '').localeCompare(String(b.nama || ''), 'id')
    );
    return daftar;
}

function pjKunciUnikExport(r) {
    const jenis = r._jenis === 'temporer' ? 'temporer' : 'tetap';
    const ident = jenis === 'tetap'
        ? String(r.nip || r.nama || '').trim().toLowerCase()
        : String(r.nama || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return `${jenis}:${ident}`;
}

function pjRingkasanExport(rows, dari, sampai, kategori) {
    const daftar = Array.isArray(rows) ? rows : [];
    const unikGlobal = new Set();
    const unikTetap = new Set();
    const unikTemporer = new Set();
    const perTanggal = new Map();
    const tanggalMulai = String(dari || '').slice(0, 10);
    const tanggalAkhir = String(sampai || '').slice(0, 10);
    const baruHari = (tgl) => ({ unik: new Set(), sesi: 0, pagi: 0, malam: 0 });
    if (/^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai) && /^\d{4}-\d{2}-\d{2}$/.test(tanggalAkhir)) {
        const cur = new Date(`${tanggalMulai}T00:00:00Z`);
        const end = new Date(`${tanggalAkhir}T00:00:00Z`);
        let guard = 0;
        while (cur <= end && guard < 93) {
            perTanggal.set(cur.toISOString().slice(0, 10), baruHari());
            cur.setUTCDate(cur.getUTCDate() + 1);
            guard++;
        }
    }
    let totalSesi = 0, pagi = 0, malam = 0;
    daftar.forEach((r) => {
        const tgl = String(r.tanggal || '').slice(0, 10);
        if (!perTanggal.has(tgl)) perTanggal.set(tgl, baruHari());
        const hari = perTanggal.get(tgl);
        const kunci = pjKunciUnikExport(r);
        const sesi = String(r.sesi || '').toLowerCase();
        if (!hari.unik.has(kunci)) {
            unikGlobal.add(kunci);
            if (kunci.startsWith('tetap:')) unikTetap.add(kunci); else unikTemporer.add(kunci);
        }
        hari.unik.add(kunci);
        hari.sesi++;
        totalSesi++;
        if (sesi === 'pagi') { hari.pagi++; pagi++; }
        else if (sesi === 'malam') { hari.malam++; malam++; }
    });
    const rekapHarian = [...perTanggal.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([tanggal, h]) => {
            const keys = [...h.unik];
            return {
                tanggal,
                hadirUnik: h.unik.size,
                tetap: keys.filter((k) => k.startsWith('tetap:')).length,
                temporer: keys.filter((k) => k.startsWith('temporer:')).length,
                sesi: h.sesi, pagi: h.pagi, malam: h.malam
            };
        });
    const hariIni = hariIniJakarta();
    const laporanHariIni = tanggalMulai === hariIni && tanggalAkhir === hariIni;
    const pantauan = (kategori !== 'temporer' && laporanHariIni) ? (statePj.relawan || []) : [];
    const hadirNipHariIni = new Set(daftar
        .filter((r) => r._jenis !== 'temporer' && String(r.tanggal || '').slice(0, 10) === hariIni)
        .map((r) => pjKunciUnikExport(r)));
    const belumAbsen = pantauan.filter((r) =>
        !hadirNipHariIni.has(pjKunciUnikExport({ ...r, _jenis: 'tetap' }))).length;
    return {
        tanggalMulai, tanggalAkhir,
        jumlahHari: rekapHarian.length || 1,
        rekapHarian,
        hadirUnik: unikGlobal.size,
        tetapUnik: unikTetap.size,
        temporerUnik: unikTemporer.size,
        totalSesi, pagi, malam,
        rataRata: rekapHarian.length ? (unikGlobal.size / rekapHarian.length) : 0,
        pantauan: pantauan.length, belumAbsen
    };
}

function pjBangunHtmlLaporan(ring, rows, info) {
    const daftar = Array.isArray(rows) ? rows : [];
    const tt = (v) => pjEscape(String(v ?? ''));
    const rekapBaris = (ring.rekapHarian || []).map((h) => `
        <tr data-pj-jaga="1">
            <td>${tt(pjTanggalPanjang(h.tanggal))}</td>
            <td class="num">${h.hadirUnik}</td>
            <td class="num">${h.tetap}</td>
            <td class="num">${h.temporer}</td>
            <td class="num">${h.pagi}</td>
            <td class="num">${h.malam}</td>
            <td class="num">${h.sesi}</td>
        </tr>`).join('');
    const rincianBaris = daftar.length ? daftar.map((r, i) => {
        const temporer = r._jenis === 'temporer';
        const keterangan = temporer
            ? [r.bidang, r.organisasi, r.keterangan].filter(Boolean).join(' · ')
            : String(r.status || '');
        return `
        <tr data-pj-jaga="1">
            <td class="num">${i + 1}</td>
            <td>${tt(pjFormatTanggal(r.tanggal))}</td>
            <td><b>${tt(r.nama || '-')}</b></td>
            <td>${temporer ? 'Temporer' : tt(r.nip || '-')}</td>
            <td>${tt(r.sesi || '-')}</td>
            <td>${temporer ? '-' : tt(String(r.jam_masuk || '').slice(0, 5))}</td>
            <td>${tt(keterangan || '-')}</td>
        </tr>`;
    }).join('') : '<tr data-pj-jaga="1"><td colspan="7" class="kosong">Belum ada data absen pada periode ini.</td></tr>';

    const rata = Number(ring.rataRata || 0).toFixed(1).replace('.', ',');
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan Kehadiran Relawan</title>
      <style>
        *{box-sizing:border-box}
        body{margin:0;padding:36px 40px;width:794px;font-family:Arial,Helvetica,sans-serif;color:#1e293b;font-size:11px;line-height:1.45;background:#ffffff}
        .doa{text-align:center;font-size:10px;font-weight:700;color:#000000;margin:0 0 8px}
        .kop{border-bottom:3px solid #4f46e5;padding-bottom:12px;margin-bottom:16px}
        .kop .tag{font-size:9px;letter-spacing:1.4px;font-weight:700;color:#4f46e5;text-transform:uppercase}
        h1{font-size:20px;margin:4px 0 6px;color:#0f172a;letter-spacing:.3px}
        .meta{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:10px;color:#475569}
        .meta b{color:#0f172a}
        h2{font-size:12px;margin:18px 0 8px;color:#312e81;text-transform:uppercase;letter-spacing:.5px}
        table{width:100%;border-collapse:collapse;margin-bottom:6px}
        th,td{border:1px solid #cbd5e1;padding:6px 7px;text-align:left;vertical-align:top}
        th{background:#eef2ff;color:#312e81;font-size:10px;font-weight:700}
        td.num,th.num{text-align:center;width:56px}
        tr:nth-child(even) td{background:#f8fafc}
        .kosong{text-align:center;color:#64748b;padding:14px}
        .ringkasan{margin-top:20px;border:2px solid #4f46e5;border-radius:8px;padding:14px 16px;background:#fafaff}
        .ringkasan h2{margin:0 0 10px}
        .kpi{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
        .kpi-item{background:#ffffff;border:1px solid #dbeafe;border-radius:6px;padding:8px 10px}
        .kpi-item span{display:block;font-size:9px;color:#64748b;font-weight:700}
        .kpi-item strong{display:block;font-size:18px;color:#3730a3;margin-top:2px}
        .catatan{font-size:9.5px;color:#475569;margin:10px 0 0}
        .ttd{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:34px;text-align:center;font-size:10px}
        .ttd .garis{height:64px}
        .footer{margin-top:22px;border-top:1px solid #e2e8f0;padding-top:8px;font-size:9px;color:#94a3b8;text-align:center}
      </style></head><body>
        <p class="doa" data-pj-jaga="1">Atas Berkat Rochmat Alloh Yang Maha Kuasa</p>
        <div class="kop">
          <div class="tag">RelawanSync &middot; Laporan Absensi Lokasi Proyek</div>
          <h1>LAPORAN KEHADIRAN RELAWAN</h1>
          <div class="meta">
            <span>Lokasi: <b>${tt(info.lokasi)}</b></span>
            <span>PJ: <b>${tt(info.pjNama)}</b></span>
            <span>Periode: <b>${tt(info.periode)}</b></span>
            <span>Kategori: <b>${tt(info.kategori)}</b></span>
            <span>Dicetak: <b>${tt(info.dicetak)}</b></span>
          </div>
        </div>
        <h2>Rekap Harian</h2>
        <table><thead><tr><th>Tanggal</th><th class="num">Hadir Unik</th><th class="num">Tetap</th><th class="num">Temporer</th><th class="num">Pagi</th><th class="num">Malam</th><th class="num">Total Sesi</th></tr></thead><tbody>${rekapBaris}</tbody></table>
        <h2>Rincian Kehadiran</h2>
        <table><thead><tr><th class="num">No</th><th>Tanggal</th><th>Nama</th><th>NIP / Kategori</th><th>Sesi</th><th>Masuk</th><th>Keterangan</th></tr></thead><tbody>${rincianBaris}</tbody></table>
        <section class="ringkasan" data-pj-jaga="1">
          <h2>Ringkasan Garis Besar</h2>
          <div class="kpi">
            <div class="kpi-item"><span>Total Relawan Hadir (Unik)</span><strong>${ring.hadirUnik}</strong></div>
            <div class="kpi-item"><span>Total Kehadiran (Sesi)</span><strong>${ring.totalSesi}</strong></div>
            <div class="kpi-item"><span>Relawan Tetap</span><strong>${ring.tetapUnik}</strong></div>
            <div class="kpi-item"><span>Temporer / Kerja Bakti</span><strong>${ring.temporerUnik}</strong></div>
            <div class="kpi-item"><span>Masuk Pagi</span><strong>${ring.pagi}</strong></div>
            <div class="kpi-item"><span>Masuk Malam</span><strong>${ring.malam}</strong></div>
            <div class="kpi-item"><span>Jumlah Hari Dilaporkan</span><strong>${ring.jumlahHari}</strong></div>
            <div class="kpi-item"><span>Rata-rata Hadir / Hari</span><strong>${rata}</strong></div>
          </div>
          ${ring.pantauan ? `<p class="catatan">Dalam pantauan lokasi: <b>${ring.pantauan}</b> relawan tetap &middot; belum absen pada hari laporan: <b>${ring.belumAbsen}</b> relawan.</p>` : ''}
          <p class="catatan">"Relawan Hadir (Unik)" menghitung satu orang satu kali per hari meski hadir pada dua sesi; "Total Kehadiran (Sesi)" menghitung setiap sesi tercatat. Peserta temporer tanpa NIP dibedakan berdasarkan nama.</p>
        </section>
        <div class="ttd" data-pj-jaga="1">
          <div><p>Mengetahui,</p><p>PJ Lokasi Proyek</p><div class="garis"></div><p><b>${tt(info.pjNama || '(_______________)')}</b></p></div>
          <div><p>Koordinator Lapangan</p><div class="garis"></div><p><b>(_______________)</b></p></div>
        </div>
        <div class="footer">Dicetak otomatis dari halaman Absen PJ RelawanSync &middot; ${tt(String(info.format || 'PDF').toUpperCase())}</div>
      </body></html>`;
}

function pjMuatSkripExport(src) {
    return new Promise((resolve, reject) => {
        const ada = document.querySelector(`script[data-pj-export="${src}"]`);
        if (ada && ada.dataset.pjSiap === '1') return resolve();
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.dataset.pjExport = src;
        s.onload = () => { s.dataset.pjSiap = '1'; resolve(); };
        s.onerror = () => { s.remove(); reject(new Error('Gagal memuat pustaka export dari internet.')); };
        document.head.appendChild(s);
    });
}

function pjMuatPustakaExport() {
    if (!pjPustakaExportPromise) {
        pjPustakaExportPromise = Promise.all([
            pjMuatSkripExport(PJ_EXPORT_CDN.jspdf),
            pjMuatSkripExport(PJ_EXPORT_CDN.html2canvas)
        ]).then(() => {
            if (!window.jspdf?.jsPDF || typeof window.html2canvas !== 'function') {
                throw new Error('Pustaka export tidak tersedia.');
            }
        }).catch((e) => {
            pjPustakaExportPromise = null;
            throw e;
        });
    }
    return pjPustakaExportPromise;
}

async function pjRenderLaporanKeCanvas(html) {
    const box = document.createElement('div');
    box.id = 'pjCetakExport';
    box.style.cssText = 'position:fixed;left:-99999px;top:0;width:794px;background:#ffffff;z-index:-1;';
    const gaya = String(html).match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
    const isi = String(html).match(/<body>([\s\S]*?)<\/body>/)?.[1] || html;
    box.innerHTML = isi;
    const styleEl = document.createElement('style');
    styleEl.textContent = gaya.replace(/body\{([^}]*)\}/, '#pjCetakExport{$1}');
    box.appendChild(styleEl);
    document.body.appendChild(box);
    try {
        const tinggi = Math.max(box.scrollHeight || box.offsetHeight || 1123, 1123);
        const skala = Math.min(2, 16000 / tinggi);
        const canvas = await window.html2canvas(box, {
            scale: skala,
            backgroundColor: '#ffffff',
            useCORS: true,
            logging: false,
            width: 794,
            windowWidth: 794
        });
        const basis = box.getBoundingClientRect().top;
        const pecah = [0];
        box.querySelectorAll('[data-pj-jaga]').forEach((el) => {
            const y = Math.round((el.getBoundingClientRect().top - basis) * skala);
            if (y > 0) pecah.push(y);
        });
        pecah.push(canvas.height);
        return { canvas, pecah: [...new Set(pecah)].sort((a, b) => a - b) };
    } finally {
        box.remove();
    }
}

function pjUnduhJpg(canvas, nama) {
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/jpeg', 0.92);
    link.download = `${nama}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function pjUnduhPdf(canvas, nama, pecah = []) {
    const doc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
    const margin = 22;
    const luasW = doc.internal.pageSize.getWidth() - margin * 2;
    const luasH = doc.internal.pageSize.getHeight() - margin * 2;
    const faktor = canvas.width / luasW;
    const tinggiMaks = Math.floor(luasH * faktor);
    let y = 0;
    let halaman = 0;
    while (y < canvas.height) {
        let potong = Math.min(tinggiMaks, canvas.height - y);
        if (y + potong < canvas.height) {
            const kandidat = (pecah || []).filter((p) => p > y + Math.floor(tinggiMaks * 0.5) && p <= y + tinggiMaks);
            if (kandidat.length) potong = kandidat[kandidat.length - 1] - y;
        }
        const halamanCanvas = document.createElement('canvas');
        halamanCanvas.width = canvas.width;
        halamanCanvas.height = potong;
        const ctx = halamanCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, potong);
        ctx.drawImage(canvas, 0, y, canvas.width, potong, 0, 0, canvas.width, potong);
        if (halaman > 0) doc.addPage();
        doc.addImage(halamanCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, luasW, potong / faktor);
        y += potong;
        halaman++;
    }
    doc.save(`${nama}.pdf`);
}

async function pjJalankanExport() {
    const periode = pjPeriodeExport();
    if (!periode.ok) { pjToast(periode.error, 'error'); return; }
    const kategori = $pj('pjExportKategori')?.value || 'semua';
    const format = pjFormatPilihanExport();
    const btn = $pj('btnJalankanExportPj');
    const labelAwal = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Menyiapkan...'; }
    try {
        const rows = await pjAmbilDataExport(periode.dari, periode.sampai, kategori);
        const ring = pjRingkasanExport(rows, periode.dari, periode.sampai, kategori);
        const info = {
            lokasi: statePj.lokasi || $pj('pjNamaLokasi')?.textContent || '-',
            pjNama: statePj.pjNama || $pj('pjNamaPj')?.textContent || '-',
            kategori: pjLabelKategoriExport(kategori),
            periode: periode.label,
            dicetak: pjFormatTanggalWaktu(new Date()),
            format
        };
        await pjMuatPustakaExport();
        const html = pjBangunHtmlLaporan(ring, rows, info);
        const { canvas, pecah } = await pjRenderLaporanKeCanvas(html);
        const slug = String(statePj.slug || info.lokasi || 'lokasi').toLowerCase()
            .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lokasi';
        const nama = `Laporan-Absen_${slug}_${periode.dari}_${periode.sampai}_${kategori}`;
        if (format === 'jpg') pjUnduhJpg(canvas, nama);
        else pjUnduhPdf(canvas, nama, pecah);
        pjToast(`Laporan ${format.toUpperCase()} siap: ${ring.hadirUnik} relawan hadir (${ring.totalSesi} sesi).`, 'sukses');
        pjTutupModalExport();
    } catch (e) {
        pjToast('Export gagal: ' + (e?.message || 'terjadi kesalahan'), 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = labelAwal || '<i class="fa-solid fa-download mr-1"></i>Unduh PDF'; }
        pjPerbaruiInfoExport();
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
    $pj('btnExportPj')?.addEventListener('click', pjBukaModalExport);
    $pj('tutupExportPj')?.addEventListener('click', pjTutupModalExport);
    $pj('batalExportPj')?.addEventListener('click', pjTutupModalExport);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pjTutupModalExport(); });
    $pj('formJadwal').addEventListener('submit', simpanJadwal);
    $pj('btnTambahRelawan').addEventListener('click', bukaModalTambah);
    $pj('tutupTambah').addEventListener('click', tutupModalTambah);
    $pj('batalTambahRombongan').addEventListener('click', tutupModalTambah);
    $pj('btnTambahRombongan').addEventListener('click', pjRekrutRombongan);
    $pj('tutupEditRelawan').addEventListener('click', tutupModalEditRelawan);
    $pj('batalEditRelawan').addEventListener('click', tutupModalEditRelawan);
    $pj('formEditRelawan').addEventListener('submit', simpanEditRelawan);
    $pj('editRelawanMasaMulai').addEventListener('change', perbaruiInfoMasaKarjaEdit);
    $pj('editRelawanMasaSelesai').addEventListener('change', perbaruiInfoMasaKarjaEdit);
    $pj('pilihSemuaRelawan').addEventListener('change', (e) => pilihSemuaRelawan(e.target.checked));
    $pj('btnTransfer').addEventListener('click', () => muatTransfer(true));
    $pj('tutupTransfer').addEventListener('click', tutupModalTransfer);
    $pj('btnMuatRiwayat').addEventListener('click', muatRiwayat);
    $pj('pjPeriodeRiwayat').addEventListener('change', muatRiwayat);
    $pj('pjTanggalRiwayat')?.addEventListener('change', muatRiwayat);
    $pj('pjJenisRiwayat')?.addEventListener('change', muatRiwayat);
    $pj('pjTemporerTanggal')?.addEventListener('change', pjMuatTemporer);
    $pj('cariPantauan').addEventListener('input', (e) => {
        statePj.pencarianPantauan = e.target.value || '';
        renderDaftarRelawan();
    });
    document.querySelectorAll('[data-pj-filter]').forEach((button) => {
        button.addEventListener('click', () => setFilterKehadiran(button.dataset.pjFilter));
    });
    $pj('cariRelawan').addEventListener('input', (e) => {
        clearTimeout(timerCari);
        const nilai = e.target.value;
        timerCari = setTimeout(() => cariRelawan(nilai), 300);
    });
    setFilterKehadiran('belum');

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
