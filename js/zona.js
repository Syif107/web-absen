// ==============================================
// HALAMAN MASA KERJA RELAWAN — KETUA ZONA
// Halaman berdiri sendiri: tanpa sidebar, tanpa app.js, tanpa login admin.
// Semua data lewat RPC berkode akses zona (zona_masuk, zona_daftar_relawan,
// zona_simpan_masa_kerja). Halaman ini tidak pernah membaca tabel langsung.
// ==============================================

const ZONA_LS_KEY = 'zonaAkses_v1';

const stateZona = {
    kode: '',
    zona: '',
    label: '',
    tanggal: '',
    daftar: []
};

const $z = (id) => document.getElementById(id);

function zEsc(teks) {
    return String(teks ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function zonaUrlFoto(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (raw.startsWith('/foto/')) return raw;
    const matchDrive = raw.match(/(?:drive\.google\.com\/(?:open\?id=|file\/d\/|uc\?id=)|[?&]id=)([A-Za-z0-9_-]{10,})/);
    if (matchDrive) return `https://drive.google.com/thumbnail?id=${matchDrive[1]}&sz=w240`;
    if (/^https?:\/\//i.test(raw)) return raw;
    return '/foto/' + raw.replace(/^\/+/, '');
}

function zonaFotoBesar(fotoUrl, fotoPath = '') {
    const thumb = zonaUrlFoto(fotoPath || fotoUrl);
    if (!thumb) return '';
    return thumb.replace(/(drive\.google\.com\/thumbnail\?id=[^&]+)&sz=w\d+/, '$1&sz=w1200');
}

function zonaAvatarHtml(fotoUrl, nama, ukuran = 'w-16 h-16', fotoPath = '') {
    const thumb = zonaUrlFoto(fotoPath || fotoUrl);
    const alt = zEsc(nama || 'Relawan');
    const fallback = `<div class="${ukuran} shrink-0 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-2xl"><i class="fa-regular fa-user"></i></div>`;
    if (!thumb) return fallback;
    const besar = zEsc(zonaFotoBesar(fotoUrl, fotoPath));
    return `<button type="button" data-foto-besar="${besar}" data-foto-nama="${alt}" onclick="zonaBukaFoto(this)" title="Lihat foto ${alt}" class="${ukuran} shrink-0 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 block cursor-zoom-in p-0">
        <img src="${zEsc(thumb)}" alt="${alt}" loading="lazy" class="w-full h-full object-cover" onerror="this.parentElement.outerHTML='<div class=&quot;${ukuran} shrink-0 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 flex items-center justify-center text-2xl&quot;><i class=&quot;fa-regular fa-user&quot;></i></div>'">
    </button>`;
}

function zonaBukaFoto(button) {
    const modal = $z('modalFoto');
    const img = $z('fotoModalImg');
    const nama = $z('fotoModalNama');
    if (!modal || !img) return;
    const besar = button?.dataset?.fotoBesar || '';
    if (!besar) return;
    img.src = besar;
    img.alt = button.dataset.fotoNama || 'Foto relawan';
    if (nama) nama.textContent = button.dataset.fotoNama || '';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function zonaKlikLatarFoto(event) {
    if (event && event.target === $z('modalFoto')) zonaTutupFoto();
}

function zonaTutupFoto() {
    const modal = $z('modalFoto');
    const img = $z('fotoModalImg');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    if (img) img.removeAttribute('src');
}

async function zonaRpc(nama, params = {}) {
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

function zToast(pesan, jenis = 'info') {
    const box = $z('toastZona');
    if (!box) return;
    box.textContent = pesan;
    box.className = 'fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl text-white text-sm font-bold shadow-lg ' +
        (jenis === 'error' ? 'bg-red-600' : jenis === 'sukses' ? 'bg-emerald-600' : 'bg-slate-800');
    box.classList.remove('hidden');
    clearTimeout(zToast._t);
    zToast._t = setTimeout(() => box.classList.add('hidden'), 3200);
}

// Tambah hari memakai UTC: tanggal 31 tidak boleh bergeser gara-gara zona waktu.
function tambahHari(tanggal, hari) {
    const t = new Date(`${tanggal}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() + hari);
    return t.toISOString().slice(0, 10);
}

function bacaAksesZona() {
    try {
        const isi = JSON.parse(localStorage.getItem(ZONA_LS_KEY) || 'null');
        return isi && isi.kode ? isi : null;
    } catch (e) {
        return null;
    }
}

async function cobaMasuk(kode, diam) {
    try {
        const hasil = await zonaRpc('zona_masuk', { p_kode: kode });
        if (!hasil || hasil.ok !== true) throw new Error('Kode akses tidak dikenali');
        stateZona.kode = kode;
        stateZona.zona = hasil.zona;
        stateZona.label = hasil.label;
        stateZona.tanggal = hasil.server_tanggal || '';
        localStorage.setItem(ZONA_LS_KEY, JSON.stringify({ kode, zona: hasil.zona }));
        return true;
    } catch (e) {
        if (!diam) {
            const err = $z('pesanKodeZona');
            if (err) {
                err.textContent = /tidak dikenali|lebih dari satu/.test(e.message)
                    ? e.message
                    : 'Kode akses salah atau server tidak dapat dihubungi.';
                err.classList.remove('hidden');
            }
        }
        return false;
    }
}

async function bukaAplikasi() {
    $z('zonaLock').classList.add('hidden');
    $z('zonaApp').classList.remove('hidden');
    $z('zonaLabel').textContent = stateZona.label;
    $z('zonaTanggal').textContent = `Hari ini: ${stateZona.tanggal} WIB`;
    await muatDaftar('');
}

async function muatDaftar(q) {
    try {
        const rows = await zonaRpc('zona_daftar_relawan', {
            p_kode: stateZona.kode,
            p_q: q || null
        });
        stateZona.daftar = Array.isArray(rows) ? rows : [];
        renderDaftar();
    } catch (e) {
        const pesan = /zona_daftar_relawan|could not find function|PGRST202/.test(e.message)
            ? 'Fungsi masa kerja belum tersedia di database (migrasi fase35 belum dijalankan). Hubungi admin.'
            : e.message;
        zToast(pesan, 'error');
    }
}

function badgeMasaKerja(status) {
    const peta = {
        belum: ['Belum diisi', 'bg-amber-100 text-amber-700'],
        akan_datang: ['Akan datang', 'bg-indigo-100 text-indigo-700'],
        aktif: ['Aktif', 'bg-emerald-100 text-emerald-700'],
        berakhir: ['Berakhir', 'bg-slate-200 text-slate-600']
    };
    const [label, kelas] = peta[status] || [status || '-', 'bg-slate-200 text-slate-600'];
    return `<span class="badge-masa-kerja text-xs font-bold px-2 py-1 rounded ${kelas}">${zEsc(label)}</span>`;
}

function labelSisaMasaKerja(r) {
    if (!r || r.status_masa_kerja === 'belum') return 'Masa kerja belum diisi';
    if (r.status_masa_kerja === 'akan_datang') return `Belum mulai (jadwal ${r.tgl_mulai})`;
    if (r.status_masa_kerja === 'berakhir') return 'Masa kerja sudah berakhir';
    if (r.sisa_hari == null) return 'Masa kerja belum diisi';
    if (Number(r.sisa_hari) <= 0) return 'Berakhir hari ini';
    return `Sisa ${Number(r.sisa_hari)} hari lagi`;
}

function renderDaftar() {
    const box = $z('zonaDaftar');
    if (!box) return;
    const rows = stateZona.daftar || [];

    box.innerHTML = rows.map((r) => {
        const mulai = r.tgl_mulai || stateZona.tanggal;
        const selesai = r.tgl_selesai || tambahHari(mulai, 30);
        return `<div class="bg-white rounded-2xl shadow p-3 space-y-2" data-nip="${zEsc(r.nip)}">
            <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0">
                    ${zonaAvatarHtml(r.foto_url, r.nama, 'w-16 h-16', r.foto_path)}
                    <div class="min-w-0">
                        <p class="font-bold text-sm truncate">${zEsc(r.nama)}</p>
                        <p class="text-xs text-slate-500">${zEsc(r.nip)}${r.lokasi_sekarang ? ' • ' + zEsc(r.lokasi_sekarang) : ''}</p>
                        <p class="text-xs font-bold text-slate-600 dark:text-slate-300" data-sisa-masa-kerja>${zEsc(labelSisaMasaKerja(r))}</p>
                    </div>
                </div>
                ${badgeMasaKerja(r.status_masa_kerja)}
            </div>
            <div class="grid grid-cols-2 gap-2">
                <label class="text-xs text-slate-500">Mulai
                    <input type="date" id="mulai-${zEsc(r.nip)}" value="${zEsc(mulai)}"
                           class="mt-1 w-full px-2 py-2 rounded-lg border border-slate-300 text-sm">
                </label>
                <label class="text-xs text-slate-500">Selesai
                    <input type="date" id="selesai-${zEsc(r.nip)}" value="${zEsc(selesai)}"
                           class="mt-1 w-full px-2 py-2 rounded-lg border border-slate-300 text-sm">
                </label>
            </div>
            <div class="flex flex-col sm:flex-row gap-2">
                <button onclick="simpanMasaKerja('${zEsc(r.nip)}')"
                        class="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold">
                    Simpan masa kerja
                </button>
                <button type="button" data-kosongkan-masa-kerja onclick="zonaKosongkanMasaKerja('${zEsc(r.nip)}')"
                        class="${r.status_masa_kerja === 'belum' ? 'hidden ' : ''}py-2 px-3 rounded-xl border border-red-200 text-red-600 text-xs font-bold">
                    <i class="fa-solid fa-eraser mr-1"></i>Kosongkan
                </button>
            </div>
        </div>`;
    }).join('') || '<p class="text-center text-slate-400 text-sm py-6">Tidak ada relawan tetap di zona ini.</p>';

    perbaruiPenghitung();
}

function perbaruiPenghitung() {
    const el = $z('zonaCounter');
    if (!el) return;
    const belum = (stateZona.daftar || []).filter((r) => r.status_masa_kerja === 'belum').length;
    el.textContent = belum ? `${belum} belum diisi` : '';
}

// Perbarui satu kartu tanpa render ulang seluruh daftar: isian baris lain
// yang belum disimpan tidak boleh hilang.
function perbaruiKartu(nip, hasil) {
    const kartu = typeof document.querySelector === 'function'
        ? document.querySelector(`[data-nip="${String(nip).replace(/"/g, '\\"')}"]`)
        : null;
    if (!kartu) return;
    const badge = kartu.querySelector('.badge-masa-kerja');
    if (badge) badge.outerHTML = badgeMasaKerja(hasil.status);
    const info = kartu.querySelector('[data-sisa-masa-kerja]');
    const row = (stateZona.daftar || []).find((r) => String(r.nip) === String(nip));
    if (info && row) info.textContent = labelSisaMasaKerja(row);
    const tombol = kartu.querySelector('[data-kosongkan-masa-kerja]');
    if (tombol) tombol.classList.toggle('hidden', hasil.status === 'belum');
}

async function simpanMasaKerja(nip) {
    const inputMulai = $z(`mulai-${nip}`);
    const inputSelesai = $z(`selesai-${nip}`);
    const mulai = inputMulai ? inputMulai.value : '';
    const selesai = inputSelesai ? inputSelesai.value : '';

    if (!mulai || !selesai) {
        zToast('Isi tanggal mulai dan tanggal selesai', 'error');
        return;
    }
    if (selesai < mulai) {
        zToast('Tanggal selesai tidak boleh sebelum tanggal mulai', 'error');
        return;
    }

    try {
        const hasil = await zonaRpc('zona_simpan_masa_kerja', {
            p_kode: stateZona.kode,
            p_nip: nip,
            p_tgl_mulai: mulai,
            p_tgl_selesai: selesai
        });
        const row = stateZona.daftar.find((r) => String(r.nip) === String(nip));
        if (row) {
            row.tgl_mulai = hasil.tgl_mulai;
            row.tgl_selesai = hasil.tgl_selesai;
            row.status_masa_kerja = hasil.status;
            row.sisa_hari = hasil.sisa_hari;
        }
        perbaruiKartu(nip, hasil);
        perbaruiPenghitung();
        zToast(`${hasil.nama}: ${hasil.tgl_mulai} s.d. ${hasil.tgl_selesai}`, 'sukses');
    } catch (e) {
        zToast(e.message, 'error');
    }
}

async function zonaKosongkanMasaKerja(nip) {
    const row = (stateZona.daftar || []).find((r) => String(r.nip) === String(nip));
    const nama = row ? row.nama : nip;
    if (!confirm(`Kosongkan masa kerja ${nama}? Status akan kembali "Belum diisi".`)) return;
    try {
        const hasil = await zonaRpc('zona_hapus_masa_kerja', {
            p_kode: stateZona.kode,
            p_nip: nip
        });
        if (row) {
            row.tgl_mulai = null;
            row.tgl_selesai = null;
            row.sisa_hari = null;
            row.status_masa_kerja = hasil.status || 'belum';
        }
        const inputMulai = $z(`mulai-${nip}`);
        const inputSelesai = $z(`selesai-${nip}`);
        if (inputMulai) inputMulai.value = '';
        if (inputSelesai) inputSelesai.value = '';
        perbaruiKartu(nip, { status: row ? row.status_masa_kerja : 'belum' });
        perbaruiPenghitung();
        zToast(`Masa kerja ${nama} dikosongkan`, 'sukses');
    } catch (e) {
        zToast(e.message, 'error');
    }
}

let timerCariZona = null;

document.addEventListener('DOMContentLoaded', async () => {
    $z('formKodeZona').addEventListener('submit', async (e) => {
        e.preventDefault();
        const kode = $z('inputKodeZona').value.trim();
        if (!kode) return;
        if (await cobaMasuk(kode, false)) await bukaAplikasi();
    });

    $z('btnKeluarZona').addEventListener('click', () => {
        localStorage.removeItem(ZONA_LS_KEY);
        stateZona.kode = '';
        stateZona.zona = '';
        stateZona.daftar = [];
        $z('zonaApp').classList.add('hidden');
        $z('zonaLock').classList.remove('hidden');
        $z('inputKodeZona').value = '';
    });

    $z('cariZona').addEventListener('input', (e) => {
        clearTimeout(timerCariZona);
        const nilai = e.target.value;
        timerCariZona = setTimeout(() => muatDaftar(nilai), 250);
    });

    const tersimpan = bacaAksesZona();
    if (tersimpan && await cobaMasuk(tersimpan.kode, true)) {
        await bukaAplikasi();
        return;
    }
    localStorage.removeItem(ZONA_LS_KEY);
    $z('zonaLock').classList.remove('hidden');
    $z('zonaApp').classList.add('hidden');
});
