// ==============================================
// HALAMAN ADMIN: AKUN PJ LOKASI PROYEK
// Menyetel lokasi proyek, nama PJ, kode akses, dan jadwal sesi.
// Hanya admin (RPC admin_* memeriksa fase17_admin()).
// ==============================================

const stateAkunPj = {
    daftar: [],
    editId: null
};

const $ap = (id) => document.getElementById(id);

function apEscape(teks) {
    return String(teks ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function apToast(pesan, jenis) {
    if (typeof showToast === 'function') {
        showToast(pesan, jenis === 'error' ? 'error' : jenis === 'sukses' ? 'success' : 'info');
    } else {
        alert(pesan);
    }
}

function isiDropdownLokasiAkunPj() {
    const sel = document.getElementById('lokasiNamaSelect');
    if (!sel) return;
    const D = window.RelawanDomain;
    sel.innerHTML = '';
    if (D && D.LOKASI_PROYEK_UTAMA) {
        (D.LOKASI_PROYEK_UTAMA || []).forEach(nama => {
            const o = document.createElement('option');
            o.value = nama; o.textContent = nama; sel.appendChild(o);
        });
        if (D.LOKASI_PROYEK_LAINNYA && D.LOKASI_PROYEK_LAINNYA.length) {
            const g = document.createElement('optgroup');
            g.label = 'Proyek Lainnya';
            D.LOKASI_PROYEK_LAINNYA.forEach(nama => {
                const o = document.createElement('option');
                o.value = nama; o.textContent = nama; g.appendChild(o);
            });
            sel.appendChild(g);
        }
        const oLain = document.createElement('option');
        oLain.value = D.LOKASI_PROYEK_LAINNYA_NILAI || 'Lainnya';
        oLain.textContent = D.LOKASI_PROYEK_LAINNYA_LABEL || 'Lainnya... (Ketik Manual)';
        sel.appendChild(oLain);
    } else {
        // Fallback if domain not loaded
        const fallback = ['Monumen Semboyan Sang Mursyid', "Kanal Ta'at", 'Perpustakaan Tashawwuf', "Masjid Raya Fatchan Mubiina Chaddun 'Adhiim", 'Gapura Syukur', 'Kerja Bakti', 'Pembesian', 'Paving', 'Maqom Bapak Wali Talqin', 'Muat Genteng', 'Gudang Keramik', 'Lainnya'];
        fallback.forEach(v => {
            const o = document.createElement('option');
            o.value = v === 'Lainnya' ? 'Lainnya' : v;
            o.textContent = v === 'Lainnya' ? 'Lainnya... (Ketik Manual)' : v;
            sel.appendChild(o);
        });
    }
}

function toggleCustomLokasiNama() {
    const sel = document.getElementById('lokasiNamaSelect');
    const custom = document.getElementById('lokasiNamaCustom');
    if (!sel || !custom) return;
    const isCustom = sel.value === (window.RelawanDomain?.LOKASI_PROYEK_LAINNYA_NILAI || 'Lainnya');
    custom.classList.toggle('hidden', !isCustom);
    if (isCustom) custom.focus();
}

function ambilNamaLokasiDariForm() {
    const sel = document.getElementById('lokasiNamaSelect');
    const custom = document.getElementById('lokasiNamaCustom');
    if (!sel) return '';
    if (sel.value === (window.RelawanDomain?.LOKASI_PROYEK_LAINNYA_NILAI || 'Lainnya')) {
        return (custom?.value || '').trim();
    }
    return (sel.value || '').trim();
}


// ---------- Muat daftar ----------
async function muatLokasiPj() {
    const res = await callSupabaseRpc('admin_daftar_lokasi', {});
    if (res.status !== 'success') {
        apToast(res.message || 'Gagal memuat daftar lokasi', 'error');
        return;
    }
    stateAkunPj.daftar = Array.isArray(res.raw) ? res.raw : [];
    renderTabelLokasi();
}

function formatJadwal(baris) {
    return `${baris.jam_mulai_pagi || '-'}–${baris.jam_selesai_pagi || '-'} / ${baris.jam_mulai_malam || '-'}–${baris.jam_selesai_malam || '-'}`;
}

function renderTabelLokasi() {
    const rows = stateAkunPj.daftar || [];
    $ap('infoJumlahLokasi').textContent = `${rows.length} lokasi`;
    $ap('lokasiKosong').classList.toggle('hidden', rows.length > 0);

    $ap('tabelLokasi').innerHTML = rows.map((r) => `
        <tr class="${r.aktif ? '' : 'opacity-50'}">
            <td class="px-4 py-3">
                <p class="font-bold">${apEscape(r.nama)}</p>
                <p class="text-[11px] text-slate-400 font-mono">${apEscape(r.slug || '')}</p>
            </td>
            <td class="px-4 py-3">${apEscape(r.pj_nama || '-')}</td>
            <td class="px-4 py-3 font-mono text-[11px]">${apEscape(formatJadwal(r))}</td>
            <td class="px-4 py-3 text-center font-bold">${Number(r.jumlah_relawan || 0).toLocaleString('id-ID')}</td>
            <td class="px-4 py-3 text-center">
                ${r.ada_kode
                    ? '<span class="text-[10px] font-bold px-2 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">TERPASANG</span>'
                    : '<span class="text-[10px] font-bold px-2 py-1 rounded-full bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400">BELUM ADA</span>'}
                ${r.aktif ? '' : '<span class="text-[10px] font-bold px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500">NONAKTIF</span>'}
            </td>
            <td class="px-4 py-3 text-right whitespace-nowrap">
                <button onclick="ubahLokasiPj('${apEscape(r.id)}')" class="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline mr-2">Ubah</button>
                <button onclick="hapusLokasiPj('${apEscape(r.id)}')" class="text-xs font-bold text-red-600 dark:text-red-400 hover:underline mr-2">Nonaktifkan</button>
                <button data-pj-hapus-id="${apEscape(r.id)}" data-pj-hapus-nama="${apEscape(r.nama)}" onclick="hapusPermanenLokasiPj(this)" class="text-xs font-bold text-red-700 dark:text-red-300 hover:underline mr-2">Hapus Permanen</button>
                <button onclick="salinTautanPj('${apEscape(r.nama)}')" class="text-xs font-bold text-slate-600 dark:text-slate-300 hover:underline">Salin tautan</button>
            </td>
        </tr>
    `).join('');
}

// ---------- Form ----------
function resetFormLokasi() {
    stateAkunPj.editId = null;
    $ap('judulFormLokasi').textContent = 'Tambah lokasi proyek';
    $ap('btnBatalEdit').classList.add('hidden');
    if (typeof isiDropdownLokasiAkunPj === 'function') isiDropdownLokasiAkunPj();
    const sel = document.getElementById('lokasiNamaSelect');
    if (sel && sel.options.length) sel.selectedIndex = 0;
    const custom = document.getElementById('lokasiNamaCustom');
    if (custom) { custom.value = ''; custom.classList.add('hidden'); }
    $ap('lokasiPj').value = '';
    $ap('lokasiAktif').value = '1';
    $ap('lokasiKode').value = '';
    $ap('lokasiKode').placeholder = 'minimal 6 karakter';
    $ap('jamPagiMulai').value = '08:00';
    $ap('jamPagiSelesai').value = '16:00';
    $ap('jamMalamMulai').value = '19:00';
    $ap('jamMalamSelesai').value = '00:00';
    $ap('petunjukKode').textContent = 'Wajib untuk lokasi baru. Saat mengubah, kosongkan bila kode tidak diganti.';
}

function ubahLokasiPj(id) {
    const row = (stateAkunPj.daftar || []).find((r) => String(r.id) === String(id));
    if (!row) return;
    stateAkunPj.editId = row.id;
    $ap('judulFormLokasi').textContent = `Ubah lokasi: ${row.nama}`;
    $ap('btnBatalEdit').classList.remove('hidden');
    if (typeof isiDropdownLokasiAkunPj === 'function') isiDropdownLokasiAkunPj();
    const sel = document.getElementById('lokasiNamaSelect');
    const custom = document.getElementById('lokasiNamaCustom');
    const namaRow = row.nama || '';
    let found = false;
    if (sel) {
        for (let i = 0; i < sel.options.length; i++) {
            if (sel.options[i].value === namaRow) { sel.selectedIndex = i; found = true; break; }
        }
    }
    if (found) {
        if (custom) { custom.value = ''; custom.classList.add('hidden'); }
    } else {
        if (sel && sel.options.length) sel.value = (window.RelawanDomain?.LOKASI_PROYEK_LAINNYA_NILAI || 'Lainnya');
        if (custom) { custom.value = namaRow; custom.classList.remove('hidden'); }
    }
    $ap('lokasiPj').value = row.pj_nama || '';
    $ap('lokasiKode').value = '';
    $ap('lokasiKode').placeholder = 'kosongkan bila tidak diganti';
    $ap('lokasiAktif').value = row.aktif ? '1' : '0';
    $ap('jamPagiMulai').value = row.jam_mulai_pagi || '08:00';
    $ap('jamPagiSelesai').value = row.jam_selesai_pagi || '16:00';
    $ap('jamMalamMulai').value = row.jam_mulai_malam || '19:00';
    $ap('jamMalamSelesai').value = row.jam_selesai_malam || '00:00';
    $ap('petunjukKode').textContent = 'Kosongkan bila kode akses tidak diganti.';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function hapusLokasiPj(id) {
    if (!confirm('Yakin menghapus lokasi proyek ini? Aksi ini tidak dapat dibatalkan dan kode akses akan batal digunakan.')) return;
    
    const row = (stateAkunPj.daftar || []).find((r) => String(r.id) === String(id));
    if (!row) return;
    
    // Non-aktifkan lokasi (set aktif false) - ini akan menghilangkan dari tampilan daftar
    const simpan = await callSupabaseRpc('admin_simpan_lokasi', {
        p_id: row.id,
        p_nama: row.nama,
        p_pj_nama: row.pj_nama,
        p_kode: '',
        p_aktif: false
    });
    
    if (simpan.status !== 'success') {
        apToast(simpan.message || 'Gagal menghapus lokasi', 'error');
        return;
    }
    
    apToast(`Lokasi ${row.nama} telah dihapus (dinonaktifkan)`, 'sukses');
    resetFormLokasi();
    await muatLokasiPj();
}

async function hapusPermanenLokasiPj(btn) {
    const id = btn.dataset.pjHapusId;
    const nama = btn.dataset.pjHapusNama;
    if (!confirm(`Yakin menghapus permanen lokasi "${nama}"? Semua data terkait (kode akses) akan hilang dan tidak dapat dikembalikan.`)) return;
    const simpan = await callSupabaseRpc('admin_hapus_lokasi', {
        p_id: id
    });
    if (simpan.status !== 'success') {
        return apToast(simpan.message || 'Gagal menghapus lokasi permanen', 'error');
    }
    apToast(`Lokasi ${nama} telah dihapus permanen`, 'sukses');
    resetFormLokasi();
    await muatLokasiPj();
}

function acakKode() {
    const alfabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let kode = '';
    const acak = new Uint32Array(8);
    crypto.getRandomValues(acak);
    for (let i = 0; i < 8; i += 1) kode += alfabet[acak[i] % alfabet.length];
    $ap('lokasiKode').value = kode;
    $ap('lokasiKode').type = 'text';
    setTimeout(() => { $ap('lokasiKode').type = 'password'; }, 6000);
}

async function simpanLokasi(event) {
    event.preventDefault();
    const nama = (typeof ambilNamaLokasiDariForm === 'function') ? ambilNamaLokasiDariForm() : '';
    const pjNama = $ap('lokasiPj').value.trim();
    const kode = $ap('lokasiKode').value.trim();
    const aktif = $ap('lokasiAktif').value === '1';

    if (!nama) return apToast('Nama lokasi wajib diisi', 'error');
    if (!stateAkunPj.editId && kode.length < 6) return apToast('Kode akses minimal 6 karakter', 'error');
    if (kode && kode.length < 6) return apToast('Kode akses minimal 6 karakter', 'error');

    const simpan = await callSupabaseRpc('admin_simpan_lokasi', {
        p_id: stateAkunPj.editId,
        p_nama: nama,
        p_pj_nama: pjNama,
        p_kode: kode || null,
        p_aktif: aktif
    });
    if (simpan.status !== 'success') {
        return apToast(simpan.message || 'Gagal menyimpan lokasi', 'error');
    }

    const id = stateAkunPj.editId || simpan.raw?.id || simpan.id;
    if (!id) {
        apToast('Lokasi tersimpan, tetapi id tidak terbaca. Segarkan daftar lalu atur jadwal.', 'error');
        await muatLokasiPj();
        resetFormLokasi();
        return;
    }

    const jadwal = await callSupabaseRpc('admin_simpan_jadwal', {
        p_id: id,
        p_pagi_mulai: $ap('jamPagiMulai').value,
        p_pagi_selesai: $ap('jamPagiSelesai').value,
        p_malam_mulai: $ap('jamMalamMulai').value,
        p_malam_selesai: $ap('jamMalamSelesai').value
    });
    if (jadwal.status !== 'success') {
        apToast(jadwal.message || 'Lokasi tersimpan, tetapi jadwal gagal disimpan', 'error');
        await muatLokasiPj();
        return;
    }

    apToast(stateAkunPj.editId ? 'Lokasi diperbarui' : `Lokasi ${nama} dibuat`, 'sukses');
    resetFormLokasi();
    await muatLokasiPj();
}

async function salinTautanPj(nama) {
    const tautan = `${window.location.origin}/pj.html`;
    try {
        await navigator.clipboard.writeText(tautan);
        apToast(`Tautan halaman PJ disalin. Kirim bersama kode akses ${nama} secara terpisah.`, 'sukses');
    } catch (e) {
        prompt('Salin tautan halaman PJ:', tautan);
    }
}

// ---------- Kode akses zona ----------
// Kode disimpan sebagai hash di server; halaman ini tidak pernah menerima kode
// lama. Mengganti kode = kode lama langsung tidak berlaku.
async function muatZonaKode() {
    const body = $ap('zonaKodeBody');
    const res = await callSupabaseRpc('admin_daftar_zona', {});
    if (res.status !== 'success') {
        body.innerHTML = '';
        const kosong = $ap('zonaKodeKosong');
        kosong.classList.remove('hidden');
        kosong.textContent = /could not find function|does not exist|PGRST202/i.test(res.message || '')
            ? 'Fungsi kode zona belum ada di database (migrasi fase35 belum dijalankan).'
            : (res.message || 'Gagal memuat daftar zona.');
        $ap('infoJumlahZona').textContent = '';
        return;
    }

    const rows = Array.isArray(res.raw) ? res.raw : [];
    $ap('zonaKodeKosong').classList.toggle('hidden', rows.length > 0);
    const terpasang = rows.filter((z) => z.ada_kode).length;
    $ap('infoJumlahZona').textContent = `${terpasang}/${rows.length} zona ada kode`;

    body.innerHTML = rows.map((z) => `
        <tr>
            <td class="px-4 py-3">
                <p class="font-bold">${apEscape(z.label)}</p>
                <p class="text-xs text-slate-400 font-mono">${apEscape(z.zona)}</p>
            </td>
            <td class="px-4 py-3">
                <input id="kode-${apEscape(z.zona)}" type="text" autocomplete="new-password"
                       placeholder="${z.ada_kode ? 'ganti kode' : 'belum ada kode'}"
                       class="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-xs w-40 font-mono">
            </td>
            <td class="px-4 py-3 text-center">
                ${z.ada_kode
                    ? '<span class="text-xs font-bold px-2 py-1 rounded-full bg-emerald-100 text-emerald-700">TERPASANG</span>'
                    : '<span class="text-xs font-bold px-2 py-1 rounded-full bg-amber-100 text-amber-700">BELUM</span>'}
            </td>
            <td class="px-4 py-3 text-right whitespace-nowrap">
                <button onclick="simpanZonaKode('${apEscape(z.zona)}')" class="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline mr-2">Simpan</button>
                <button onclick="salinTautanZona('${apEscape(z.zona)}')" class="text-xs font-bold text-slate-600 dark:text-slate-300 hover:underline mr-2">Salin tautan</button>
                <button onclick="hapusZonaKode('${apEscape(z.zona)}')" class="text-xs font-bold text-red-600 dark:text-red-400 hover:underline">Hapus</button>
            </td>
        </tr>
    `).join('');
}

async function simpanZonaKode(zona) {
    const input = $ap(`kode-${zona}`);
    const kode = input ? input.value.trim() : '';
    if (kode.length < 6) {
        apToast('Kode zona minimal 6 karakter', 'error');
        if (input) input.focus();
        return;
    }
    const res = await callSupabaseRpc('admin_simpan_zona', { p_zona: zona, p_kode: kode });
    if (res.status !== 'success') {
        apToast(res.message || 'Gagal menyimpan kode zona', 'error');
        return;
    }
    apToast(`Kode ${zona} disimpan. Kirim tautan dan kode lewat jalur terpisah.`, 'sukses');
    await muatZonaKode();
}

async function hapusZonaKode(zona) {
    if (!confirm(`Hapus kode ${zona}? Ketua zona tidak bisa mengisi masa kerja sampai kode baru disetel.`)) return;
    const res = await callSupabaseRpc('admin_hapus_zona', { p_zona: zona });
    if (res.status !== 'success') {
        apToast(res.message || 'Gagal menghapus kode zona', 'error');
        return;
    }
    apToast(`Kode ${zona} dihapus`, 'sukses');
    await muatZonaKode();
}

function tautanZona(zona) {
    // Kode akses TIDAK pernah masuk URL; hanya penanda zona.
    return `${window.location.origin}/zona.html?zona=${encodeURIComponent(zona)}`;
}

async function salinTautanZona(zona) {
    const tautan = tautanZona(zona);
    try {
        await navigator.clipboard.writeText(tautan);
        apToast('Tautan zona disalin. Kode akses dikirim terpisah.', 'sukses');
    } catch (e) {
        prompt('Salin tautan zona:', tautan);
    }
}

// ---------- Init ----------
document.addEventListener('DOMContentLoaded', async () => {
    $ap('formLokasi').addEventListener('submit', simpanLokasi);
    $ap('btnBatalEdit').addEventListener('click', resetFormLokasi);
    $ap('btnAcakKode').addEventListener('click', acakKode);
    $ap('tautanPjContoh').textContent = `${window.location.origin}/pj.html`;
    $ap('tautanZonaContoh').textContent = `${window.location.origin}/zona.html`;

    if (typeof applyAccessUi === 'function') {
        const akses = await getAksesUser();
        if (akses.role !== 'admin') {
            apToast('Halaman ini hanya untuk admin.', 'error');
            setTimeout(() => window.location.replace('index.html'), 900);
            return;
        }
    }

    resetFormLokasi();
    await muatLokasiPj();
    await muatZonaKode();
});

document.addEventListener("DOMContentLoaded", function() {
    if (typeof isiDropdownLokasiAkunPj === "function") isiDropdownLokasiAkunPj();
});

if (document.readyState !== "loading") { try { isiDropdownLokasiAkunPj(); } catch(e){} }
