// ==========================================
// LOGIKA SMART PARSER & BULK INPUT ABSENSI
// FASE 1: PASTE PINTAR + DETEKSI TYPO/DUPLIKAT + TEMPLATE
// ==========================================

let masterDataCache = [];
let knownOrgs = new Set();
let knownBidangs = new Set();

// Set nama (ternormalisasi) yang sudah absen pada tanggal+sesi ini (dari DB & dari input)
let logHariIniSet = new Set();
let logHariIniTanggal = null;

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById('inputTanggal').valueAsDate = new Date();
    isiDropdownLokasiInput();
    muatDaftarPreset();
    muatPengaturanGelar();
    pulihkanDraft();
    loadMasterDataUntukStaging().then(() => {
        if (perluPulihkanPreview) generateStagingGrid();
    });
});

// ==========================================
// 0. DRAFT: AUTO-SAVE KE localStorage (tidak hilang saat pindah halaman)
// ==========================================

const DRAFT_KEY = 'relawan_draft';
const PERTAHANKAN_GELAR_KEY = 'relawan_pertahankan_gelar';
let perluPulihkanPreview = false;

function getPertahankanGelar() {
    try {
        return localStorage.getItem(PERTAHANKAN_GELAR_KEY) !== '0';
    } catch (e) {
        return true;
    }
}

function ubahPengaturanGelar() {
    const cek = elById('pertahankanGelar');
    const nilai = cek && cek.checked ? '1' : '0';
    try {
        localStorage.setItem(PERTAHANKAN_GELAR_KEY, nilai);
    } catch (e) { }
    // Bila pratinjau sedang terbuka, parse ulang agar status sesuai
    if (elById('step-review') && !elById('step-review').classList.contains('hidden') && elById('daftarNama').value.trim()) {
        generateStagingGrid();
    }
}

function muatPengaturanGelar() {
    const cek = elById('pertahankanGelar');
    if (cek) cek.checked = getPertahankanGelar();
}

function elById(id) {
    return document.getElementById(id);
}

function simpanDraft() {
    const text = elById('daftarNama') ? elById('daftarNama').value : '';
    const draft = {
        text: text,
        tanggal: elById('inputTanggal') ? elById('inputTanggal').value : '',
        sesi: elById('inputSesi') ? elById('inputSesi').value : '',
        lokasi: elById('inputLokasi') ? elById('inputLokasi').value : '',
        lokasiCustom: elById('inputLokasiCustom') ? elById('inputLokasiCustom').value : '',
        org: elById('inputOrgDefault') ? elById('inputOrgDefault').value : '',
        view: elById('step-review') ? (elById('step-review').classList.contains('hidden') ? 'paste' : 'review') : 'paste',
        waktu: Date.now()
    };
    try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (e) { /* localStorage penuh / private mode */ }
}

function pulihkanDraft() {
    let draft = null;
    try {
        draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    } catch (e) {
        draft = null;
    }
    if (!draft) return;

    const setVal = (id, v) => {
        const el = elById(id);
        if (el && v) el.value = v;
    };
    setVal('daftarNama', draft.text);
    setVal('inputTanggal', draft.tanggal);
    setVal('inputSesi', draft.sesi);
    setVal('inputLokasiCustom', draft.lokasiCustom);
    setVal('inputOrgDefault', draft.org);

    // Pastikan lokasi ada di dropdown (termasuk lokasi custom dari template)
    const lok = elById('inputLokasi');
    if (lok && draft.lokasi) {
        if (!Array.from(lok.options).some(o => o.value === draft.lokasi)) {
            const opt = document.createElement('option');
            opt.value = draft.lokasi;
            opt.textContent = draft.lokasi;
            lok.appendChild(opt);
        }
        lok.value = draft.lokasi;
    }

    const custom = elById('inputLokasiCustom');
    if (custom && lok && lok.value === 'Lainnya') custom.classList.remove('hidden');

    perluPulihkanPreview = draft.view === 'review' && !!draft.text;
}


function isiDropdownLokasiInput(selectedValue) {
    const dropdown = document.getElementById('inputLokasi');
    if (!dropdown || !window.RelawanDomain) return;
    const D = window.RelawanDomain;
    dropdown.innerHTML = '';
    (D.LOKASI_PROYEK_UTAMA || []).forEach(nama => {
        const o = document.createElement('option');
        o.value = nama; o.textContent = nama; dropdown.appendChild(o);
    });
    if (D.LOKASI_PROYEK_LAINNYA && D.LOKASI_PROYEK_LAINNYA.length) {
        const g = document.createElement('optgroup');
        g.label = 'Proyek Lainnya';
        D.LOKASI_PROYEK_LAINNYA.forEach(nama => {
            const o = document.createElement('option');
            o.value = nama; o.textContent = nama; g.appendChild(o);
        });
        dropdown.appendChild(g);
    }
    const oLain = document.createElement('option');
    oLain.value = D.LOKASI_PROYEK_LAINNYA_NILAI || 'Lainnya';
    oLain.textContent = D.LOKASI_PROYEK_LAINNYA_LABEL || 'Lainnya... (Ketik Manual)';
    dropdown.appendChild(oLain);
    if (selectedValue) dropdown.value = selectedValue;
}

function hapusDraft() {
    try {
        localStorage.removeItem(DRAFT_KEY);
    } catch (e) { }
    perluPulihkanPreview = false;
}

// ==========================================
// 1. DATA MASTER: CACHE + DATALIST
// ==========================================

async function loadMasterDataUntukStaging() {
    try {
        const res = await supabaseFetchAll('v_personel_terpadu_v3?select=nip,nama,jabatan,asal_organisasi,zona_asal,kategori_personel&kategori_personel=eq.reguler&order=nip.asc');
        if (res.status === "success") {
            masterDataCache = res.data;
            bangunSetDikenal();
            populateDatalists();
        } else {
            showToast("Gagal memuat data master.", "error");
        }
    } catch (err) {
        showToast("Terjadi kesalahan jaringan.", "error");
    }
}

function bangunSetDikenal() {
    knownOrgs.clear();
    knownBidangs.clear();
    masterDataCache.forEach(r => {
        if (r.asal_organisasi) knownOrgs.add(normalizeNama(r.asal_organisasi));
        if (r.jabatan) knownBidangs.add(normalizeNama(r.jabatan));
    });
}

function populateDatalists() {
    const orgSet = new Set();
    const bidangSet = new Set();

    masterDataCache.forEach(r => {
        if (r.asal_organisasi && r.asal_organisasi !== '-') orgSet.add(r.asal_organisasi);
        if (r.jabatan && r.jabatan !== '-') bidangSet.add(r.jabatan);
    });

    const orgList = document.getElementById('listOrgData');
    const bidangList = document.getElementById('listBidangData');
    orgList.replaceChildren();
    bidangList.replaceChildren();

    Array.from(orgSet).sort().forEach(org => {
        const option = document.createElement('option');
        option.value = org;
        orgList.appendChild(option);
    });
    Array.from(bidangSet).sort().forEach(bidang => {
        const option = document.createElement('option');
        option.value = bidang;
        bidangList.appendChild(option);
    });
}

// Jabatan umum yang kerap ikut terparsing bersama nama pada satu kolom.
const JABATAN_UMUM = new Set([
    'PJ', 'ADMIN', 'KOORDINATOR', 'KORODINATOR', 'KORDINATOR', 'HELPER',
    'KETUA', 'SEKRETARIS', 'SEKERTARIS', 'BENDAHARA', 'ANGGOTA', 'PENGURUS',
    'PENANGGUNGJAWAB', 'MANDOR', 'PENGAWAS', 'SUPERVISOR'
]);

const AMBANG_MIRIP_NAMA = 0.85;
const AMBANG_SARAN_OTOMATIS = 0.95;
const AMBANG_KANDIDAT_NAMA = 0.45;

// Cari cocokkan paling mirip di Master (sinkron, pakai cache).
// Memakai normalisasi tahan-gelar + skor gabungan (leksikal, token, containment)
// agar personel yang sudah terdaftar tidak salah ditandai "Relawan Baru".
function cariPencocok(kata) {
    const target = normalisasiNamaCocok(kata);
    let exact = null;
    let mirip = null;
    let bestScore = 0;
    const kandidat = [];

    for (const r of masterDataCache) {
        const n = normalisasiNamaCocok(r.nama);
        if (!n) continue;

        if (n === target) {
            exact = { nama: r.nama, nip: r.nip, jabatan: r.jabatan, org: r.asal_organisasi, score: 1 };
            mirip = exact;
            bestScore = 1;
            break;
        }

        const sc = skorKemiripanNama(kata, r.nama);
        // Kandidat untuk dropdown manual memakai ambang lebih longgar,
        // sedangkan status "Mirip Master" tetap memakai ambang AMBANG_MIRIP_NAMA.
        if (sc >= AMBANG_KANDIDAT_NAMA) {
            kandidat.push({ nama: r.nama, nip: r.nip, jabatan: r.jabatan, org: r.asal_organisasi, score: sc });
        }
        if (sc >= AMBANG_MIRIP_NAMA && sc > bestScore) {
            bestScore = sc;
            mirip = { nama: r.nama, nip: r.nip, jabatan: r.jabatan, org: r.asal_organisasi, score: sc };
        }
    }

    kandidat.sort((a, b) => b.score - a.score);
    return { exact: exact, mirip: mirip, bestScore: bestScore, kandidat: kandidat.slice(0, 8) };
}

// Pisahkan jabatan/organisasi yang menempel di ujung nama pada baris satu kolom.
function pisahJabatanOrganisasi(namaAwal) {
    const tokens = String(namaAwal || '').trim().split(/\s+/).filter(Boolean);
    let bidang = '';
    let org = '';
    while (tokens.length > 1) {
        const terakhir = tokens[tokens.length - 1];
        const norm = normalizeNama(terakhir);
        if (!org && norm && knownOrgs.has(norm)) {
            org = terakhir;
            tokens.pop();
            continue;
        }
        if (!bidang && norm && (knownBidangs.has(norm) || JABATAN_UMUM.has(norm))) {
            bidang = terakhir;
            tokens.pop();
            continue;
        }
        break;
    }
    return { nama: tokens.join(' '), bidang: bidang, org: org };
}

function buatNipSementara(nama) {
    return `REL-${normalizeNama(nama).replace(/\s+/g, '').substring(0, 10)}${Math.floor(1000 + Math.random() * 9000)}`;
}

// ==========================================
// 3. MENGAMBIL LOG HARI INI (untuk deteksi duplikat)
// ==========================================

async function muatLogHariIni(tanggal) {
    if (logHariIniTanggal === tanggal) return;
    logHariIniSet = new Set();
    logHariIniTanggal = tanggal;
    if (!tanggal) return;
    try {
        const res = await supabaseFetch(await terapkanFilterLokasi(`log_absensi?select=nama,sesi,lokasi&tanggal=eq.${tanggal}`), 'GET');
        if (res.status === "success") {
            res.data.forEach(r => {
                const sesiNormal = r.sesi === 'Siang' ? 'Pagi' : (r.sesi || '');
                if (r.nama) logHariIniSet.add(normalizeNama(r.nama) + '|' + sesiNormal + '|' + (r.lokasi || ''));
            });
        }
    } catch (e) { /* non-fatal: lanjut tanpa deteksi duplikat */ }
}

// ==========================================
// 4. SMART PARSER SATU BARIS (WA / EXCEL)
// ==========================================

function ekstrakBaris(line) {
    let s = String(line || '');
    s = s.replace(/^\*{1,2}[^*]*\*{1,2}\s*/, '');  // header bold semacam "📋 ABSENSI"
    s = s.replace(/\*/g, ' ');
    s = s.replace(/^\d{1,2}[:\.]\d{2}\s*/, '');      // awalan jam "10:32"
    s = s.replace(/^(\d+[\.\-\)]\s*|[\-\u2022\u00B7\*]\s*)+/, ''); // nomor/bullet
    s = s.replace(/\s+/g, ' ').trim();
    if (!s) return null;

    let nama = "", bidang = "", org = "";

    const paren = s.match(/^(.*?)[\(\[（](.+?)[\)\]）]$/);
    if (paren) {
        nama = paren[1].trim();
        org = paren[2].trim();
    } else {
        let cols;
        if (s.includes('\t')) {
            cols = s.split('\t').map(c => c.trim()).filter(Boolean);
        } else if (/\s{2,}/.test(s)) {
            cols = s.split(/\s{2,}/).map(c => c.trim()).filter(Boolean);
        } else if (/[-,\/;\|]/.test(s)) {
            cols = s.split(/[-,\/;\|]/).map(c => c.trim()).filter(Boolean);
        } else {
            cols = [s];
        }

        if (cols.length >= 3) {
            nama = cols[0]; bidang = cols[1]; org = cols[2];
        } else if (cols.length === 2) {
            nama = cols[0];
            if (knownOrgs.has(normalizeNama(cols[1]))) org = cols[1];
            else bidang = cols[1];
        } else {
            // Satu kolom: mungkin masih menempel jabatan/organisasi di ujungnya.
            const pisah = pisahJabatanOrganisasi(cols[0]);
            nama = pisah.nama;
            bidang = pisah.bidang;
            org = pisah.org;
        }
    }

    const namaKotor = nama.toUpperCase().replace(/\s+/g, ' ').trim();
    const displayNama = getPertahankanGelar() ? namaKotor : bersihkanTitel(namaKotor);
    if (!displayNama) return null;

    return { nama: displayNama, kata: normalizeNama(displayNama), bidang: bidang, org: org };
}

// ==========================================
// 4b. PENGENAL BARIS META FORMAT WA ADMIN (ABSENSI)
//     LeWATkan: kalimat sakral, *ABSENSI (loKASI)*, Hari/Tgl, Nama PJ
//     Tangkap:  Waktu : Pagi / Siang / Malam  -> sesi
// ==========================================

function klasifikasiGarisWA(line) {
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

// ==========================================
// 5. GENERATE STAGING GRID + STATUS
// ==========================================

async function generateStagingGrid() {
    const globalOrg = document.getElementById('inputOrgDefault').value;
    const rawText = document.getElementById('daftarNama').value;
    const lines = rawText.split('\n');

    const barisValid = [];
    let sesiTerdeteksi = null;
    lines.forEach(l => {
        const meta = klasifikasiGarisWA(l);
        if (meta && meta.tipe === 'skip') return;
        if (meta && meta.tipe === 'sesi') {
            sesiTerdeteksi = meta.sesi;
            return;
        }
        const p = ekstrakBaris(l);
        if (p) barisValid.push(p);
    });

    if (sesiTerdeteksi) {
        const elSesi = document.getElementById('inputSesi');
        if (elSesi && elSesi.value !== sesiTerdeteksi) {
            elSesi.value = sesiTerdeteksi;
            showToast(`Sesi otomatis disesuaikan: ${sesiTerdeteksi}.`, "info");
        }
    }

    if (barisValid.length === 0) {
        showToast("Teks data masih kosong / tidak dapat dibaca!", "error");
        return;
    }

    // Pastikan Master Data benar-benar termuat. Tanpa ini, seluruh baris bisa
    // salah ditandai "Relawan Baru" saat cache belum siap atau gagal dimuat.
    if (masterDataCache.length === 0) {
        showToast("Memuat data Master terlebih dahulu...", "info");
        await loadMasterDataUntukStaging();
    }
    if (masterDataCache.length === 0) {
        showToast("Data Master belum termuat. Periksa koneksi/login lalu coba lagi agar status 'Terdaftar' dapat dikenali.", "error");
        return;
    }

    const tanggal = document.getElementById('inputTanggal').value;
    const sesi = document.getElementById('inputSesi').value;
    const lokasi = getLokasiTerpilih();

    await muatLogHariIni(tanggal);

    const tbody = document.getElementById('stagingBody');
    const dilihat = new Set();
    let htmlBuffer = '';

    barisValid.forEach((p, idx) => {
        const kata = p.kata;
        const match = cariPencocok(kata);

        let statusMode, matchedNip, isNew;
        let namaRender = p.nama;
        let bidangFinal, orgFinal;
        let bidangAuto = '0';
        let orgAuto = '0';

        if (match.exact) {
            statusMode = 'exact';
            isNew = false;
            matchedNip = match.exact.nip;
            namaRender = match.exact.nama;
            bidangFinal = p.bidang || match.exact.jabatan || 'Helper';
            bidangAuto = p.bidang ? '0' : '1';
            orgFinal = p.org || match.exact.org || globalOrg || 'Umum';
            orgAuto = p.org ? '0' : '1';
        } else if (match.mirip) {
            statusMode = 'typo';
            isNew = true;
            matchedNip = buatNipSementara(p.nama);
            bidangFinal = p.bidang || match.mirip.jabatan || 'Helper';
            bidangAuto = p.bidang ? '0' : '1';
            orgFinal = p.org || globalOrg || 'Umum';
        } else {
            statusMode = 'baru';
            isNew = true;
            matchedNip = buatNipSementara(p.nama);
            bidangFinal = p.bidang || 'Helper';
            orgFinal = p.org || globalOrg || 'Umum';
        }

        const dupDb = logHariIniSet.has(kata + '|' + sesi + '|' + lokasi);
        const dupInput = dilihat.has(kata);
        dilihat.add(kata);

        const flag = dupDb ? 'dupdb' : dupInput ? 'dupinput' : 'none';

        htmlBuffer += `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors"
                data-idx="${idx}" data-nip="${escapeHTML(matchedNip)}"
                data-isnew="${isNew}" data-status="${statusMode}" data-flag="${flag}"
                data-jenis="reguler"
                data-nama-mentah="${escapeAttribute(p.nama)}" data-nama-auto="${statusMode === 'exact' ? '1' : '0'}"
                data-bidang-mentah="${escapeAttribute(p.bidang || '')}"
                data-bidang-auto="${bidangAuto}"
                data-org-mentah="${escapeAttribute(p.org || globalOrg || '')}"
                data-org-auto="${orgAuto}">
                <td class="px-4 py-2 text-center font-bold text-slate-400 bg-slate-50 dark:bg-slate-700/40 border-r border-slate-100 dark:border-slate-700/50">${idx + 1}</td>
                <td class="px-4 py-2">
                    <input type="text" id="nama-${idx}" value="${escapeHTML(namaRender)}" oninput="revalBaris(${idx})"
                        class="w-full bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 text-sm font-bold text-primary outline-none uppercase focus:border-primary focus:ring-1 focus:ring-primary shadow-sm">
                </td>
                <td class="px-4 py-2">
                    <input list="listBidangData" id="bidang-${idx}" value="${escapeHTML(bidangFinal)}" placeholder="Ketik/Pilih Bidang..."
                        oninput="tandaiBidangDiubah(this)"
                        class="w-full bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-sm">
                </td>
                <td class="px-4 py-2">
                    <input list="listOrgData" id="org-${idx}" value="${escapeHTML(orgFinal)}" placeholder="Ketik/Pilih Organisasi..."
                        oninput="tandaiOrgDiubah(this)"
                        class="w-full bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg p-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-sm">
                </td>
                <td class="px-4 py-2">${statusCellHtml(statusMode, dupDb, dupInput, match.mirip, match.kandidat)}</td>
                <td class="px-4 py-2 text-center">
                    <label class="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none" title="Centang jika nama ini adalah orang berbeda: temporer / kerja bakti, bukan relawan tetap yang namanya sama.">
                        <input type="checkbox" onchange="toggleTemporerBaris(this, ${idx})" class="w-4 h-4 accent-primary cursor-pointer">
                        <span>Temporer</span>
                    </label>
                </td>
                <td class="px-4 py-2 text-center">
                    <button type="button" onclick="hapusBarisStaging(this)" title="Hapus baris"
                        class="text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 w-8 h-8 rounded-lg transition-colors flex items-center justify-center mx-auto">
                        <i class="fa-solid fa-trash-can text-sm"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = htmlBuffer;
    hitungRingkasan();
    document.getElementById('step-paste').classList.add('hidden');
    document.getElementById('step-review').classList.remove('hidden');
    simpanDraft();
}

function statusCellHtml(statusMode, dupDb, dupInput, mirip, kandidat) {
    const pill = (txt, colorCls) =>
        `<span class=\"inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border whitespace-nowrap ${colorCls}\">${txt}</span>`;

    let list = '';
    if (dupDb) list += pill('<i class=\"fa-solid fa-triangle-exclamation\"></i> Sudah Absen', 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400 border-red-200 dark:border-red-500/20');
    else if (dupInput) list += pill('<i class=\"fa-solid fa-triangle-exclamation\"></i> Duplikat Input', 'bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400 border-orange-200 dark:border-orange-500/20');

    if (statusMode === 'exact') {
        list += pill('<i class="fa-solid fa-user-check"></i> Terdaftar', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20');
    } else if (statusMode === 'temporer') {
        list += pill('<i class="fa-solid fa-people-carry-box"></i> Temporer / Kerja Bakti', 'bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border-blue-200 dark:border-blue-500/20');
    } else if (statusMode === 'typo') {
        list += pill('<i class=\"fa-solid fa-circle-question\"></i> Mirip Master', 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border-amber-200 dark:border-amber-500/20');
        if (mirip) {
            const miripScore = typeof mirip.score === 'number' ? mirip.score : 0;
            if (miripScore >= AMBANG_SARAN_OTOMATIS) {
                list += `<button type=\"button\" onclick=\"terapkanSaranNama(this)\"
                    data-saran=\"${escapeAttribute(mirip.nama)}\" data-nip=\"${escapeAttribute(mirip.nip)}\"
                    data-bidang=\"${escapeAttribute(mirip.jabatan || 'Helper')}\" data-org=\"${escapeAttribute(mirip.org || '')}\"
                    class=\"mt-1 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border bg-indigo-100 text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20 border-indigo-200 dark:border-indigo-500/20 whitespace-nowrap transition-colors\">
                    <i class=\"fa-solid fa-wand-magic-sparkles\"></i> Perbaiki</button>`;
            }
        }
        list += daftarKandidatHtml(kandidat || (mirip ? [mirip] : []));
    } else {
        list += pill('<i class=\"fa-solid fa-user-plus\"></i> Relawan Baru', 'bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border-blue-200 dark:border-blue-500/20');
        list += daftarKandidatHtml(kandidat || []);
    }
    return list;
}

// Dropdown kecil agar admin bisa menautkan baris ke personel Master secara manual
// ketika pencocokan otomatis tetap meleset.
function daftarKandidatHtml(kandidat) {
    if (!kandidat || kandidat.length === 0) return '';
    const opsi = kandidat.map(k => `
        <option value="${escapeAttribute(k.nip)}"
            data-nama="${escapeAttribute(k.nama)}"
            data-bidang="${escapeAttribute(k.jabatan || '')}"
            data-org="${escapeAttribute(k.org || '')}">${escapeHTML(k.nama)} — ${escapeHTML(k.nip)}</option>`).join('');
    return `
        <select onchange="pilihKandidatMaster(this)" title="Tautkan ke personel Master"
            class="mt-1 block w-full max-w-[240px] text-[10px] font-bold rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 px-2 py-1 outline-none cursor-pointer">
            <option value="">Pilih dari Master…</option>
            ${opsi}
        </select>`;
}

// Menautkan baris ke NIP Master yang dipilih dari dropdown kandidat.
function pilihKandidatMaster(sel) {
    const nip = sel.value;
    if (!nip) return;
    const opt = sel.options[sel.selectedIndex];
    const tr = sel.closest('tr');
    if (!tr) return;
    const idx = tr.getAttribute('data-idx');

    const namaInput = document.getElementById('nama-' + idx);
    if (namaInput && opt.dataset.nama) namaInput.value = opt.dataset.nama;
    if (opt.dataset.bidang) {
        const bid = document.getElementById('bidang-' + idx);
        if (bid && !triadImplicit(bid.value)) bid.value = opt.dataset.bidang;
    }
    if (opt.dataset.org) {
        const org = document.getElementById('org-' + idx);
        if (org && !org.value) org.value = opt.dataset.org;
    }

    tr.setAttribute('data-nip', nip);
    tr.setAttribute('data-isnew', 'false');
    tr.setAttribute('data-status', 'exact');

    const statusTd = tr.querySelectorAll('td')[4];
    if (statusTd) statusTd.innerHTML = statusCellHtml('exact', false, false, null);
    hitungRingkasan();
    showToast(`Baris ditautkan ke Master: ${opt.dataset.nama || nip}`, "success");
}

// ==========================================
// 6. AKSI BARIS: PERBAIKI NAMA / HAPUS / RE-EVALUASI
// ==========================================

function terapkanSaranNama(btn) {
    const tr = btn.closest('tr');
    const idx = tr.getAttribute('data-idx');
    const namaInput = document.getElementById('nama-' + idx);
    if (!namaInput) return;

    namaInput.value = btn.dataset.saran || namaInput.value;
    if (btn.dataset.bidang) {
        const bid = document.getElementById('bidang-' + idx);
        if (bid && !triadImplicit(bid.value)) bid.value = btn.dataset.bidang;
    }
    if (btn.dataset.org) {
        const org = document.getElementById('org-' + idx);
        if (org && !org.value) org.value = btn.dataset.org;
    }

    tr.setAttribute('data-nip', btn.dataset.nip || tr.getAttribute('data-nip'));
    tr.setAttribute('data-isnew', 'false');
    tr.setAttribute('data-status', 'exact');

    const statusTd = tr.querySelectorAll('td')[4];
    if (statusTd) statusTd.innerHTML = statusCellHtml('exact', false, false, null);
    hitungRingkasan();
    showToast(`Nama diperbaiki menjadi "${btn.dataset.saran}"`, "success");
}

function triadImplicit(v) {
    return String(v || '').trim() !== '';
}

function hapusBarisStaging(btn) {
    const tr = btn.closest('tr');
    if (tr) tr.remove();
    hitungRingkasan();
}

function tandaiBidangDiubah(input) {
    const tr = input?.closest('tr');
    if (tr) tr.setAttribute('data-bidang-auto', '0');
}

function tandaiOrgDiubah(input) {
    const tr = input?.closest('tr');
    if (tr) tr.setAttribute('data-org-auto', '0');
}

function toggleTemporerBaris(checkbox, idx) {
    const tr = checkbox?.closest('tr');
    if (!tr) return;
    const namaInput = document.getElementById('nama-' + idx);
    const bidangInput = document.getElementById('bidang-' + idx);
    const orgInput = document.getElementById('org-' + idx);

    if (checkbox.checked) {
        tr.setAttribute('data-jenis', 'temporer');
        tr.setAttribute('data-status', 'temporer');
        tr.setAttribute('data-isnew', 'false');
        tr.setAttribute('data-nip', '');
        if (namaInput && tr.getAttribute('data-nama-auto') === '1') {
            namaInput.value = tr.getAttribute('data-nama-mentah') || namaInput.value;
        }
        if (bidangInput && tr.getAttribute('data-bidang-auto') === '1') {
            bidangInput.value = tr.getAttribute('data-bidang-mentah') || 'Helper';
        }
        if (orgInput && tr.getAttribute('data-org-auto') === '1') {
            orgInput.value = tr.getAttribute('data-org-mentah') || 'Umum';
        }
        tr.setAttribute('data-nama-auto', '0');
        tr.setAttribute('data-bidang-auto', '0');
        tr.setAttribute('data-org-auto', '0');
    } else {
        tr.setAttribute('data-jenis', 'reguler');
    }

    if (checkbox.checked) {
        const flag = tr.getAttribute('data-flag');
        const statusTd = tr.querySelectorAll('td')[4];
        if (statusTd) statusTd.innerHTML = statusCellHtml('temporer', flag === 'dupdb', flag === 'dupinput', null, []);
        hitungRingkasan();
    } else {
        revalBaris(idx);
    }
}

// Re-evaluasi status baris saat admin mengubah nama secara manual
function revalBaris(idx) {
    const namaInput = document.getElementById('nama-' + idx);
    if (!namaInput) return;
    const tr = namaInput.closest('tr');
    if (!tr) return;
    tr.setAttribute('data-nama-auto', '0');
    const kata = normalizeNama(namaInput.value);
    if (!kata) return;
    const sesi = document.getElementById('inputSesi').value;
    const lokasi = getLokasiTerpilih();
    const dupDb = logHariIniSet.has(kata + '|' + sesi + '|' + lokasi);

    if (tr.getAttribute('data-jenis') === 'temporer') {
        const dupInput = tr.getAttribute('data-flag') === 'dupinput';
        tr.setAttribute('data-status', 'temporer');
        tr.setAttribute('data-isnew', 'false');
        tr.setAttribute('data-nip', '');
        tr.setAttribute('data-flag', dupDb ? 'dupdb' : dupInput ? 'dupinput' : 'none');
        const statusTd = tr.querySelectorAll('td')[4];
        if (statusTd) statusTd.innerHTML = statusCellHtml('temporer', dupDb, dupInput, null, []);
        hitungRingkasan();
        return;
    }

    const match = cariPencocok(kata);

    let statusMode, isNew, nip;
    if (match.exact) {
        statusMode = 'exact';
        isNew = false;
        nip = match.exact.nip;
    } else if (match.mirip) {
        statusMode = 'typo';
        isNew = true;
        nip = tr.getAttribute('data-nip') || buatNipSementara(namaInput.value);
    } else {
        statusMode = 'baru';
        isNew = true;
        nip = tr.getAttribute('data-nip') || buatNipSementara(namaInput.value);
    }

    tr.setAttribute('data-status', statusMode);
    tr.setAttribute('data-isnew', isNew ? 'true' : 'false');
    tr.setAttribute('data-nip', nip);
    tr.setAttribute('data-flag', dupDb ? 'dupdb' : 'none');

    const statusTd = tr.querySelectorAll('td')[4];
    if (statusTd) statusTd.innerHTML = statusCellHtml(statusMode, dupDb, false, match.mirip, match.kandidat);
    hitungRingkasan();
}

function hitungRingkasan() {
    const el = document.getElementById('stagingSummary');
    if (!el) return;
    const rows = document.querySelectorAll('#stagingBody tr');
    let total = 0, exact = 0, typo = 0, baru = 0, temporer = 0, duplikat = 0;
    rows.forEach(tr => {
        const st = tr.getAttribute('data-status');
        const fl = tr.getAttribute('data-flag');
        if (fl && fl !== 'none') duplikat++;
        if (st === 'exact') exact++;
        else if (st === 'typo') typo++;
        else if (st === 'temporer') temporer++;
        else if (st === 'baru') baru++;
        total++;
    });

    const chip = (txt, colorCls, icon) =>
        `<span class="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${colorCls}"><i class="fa-solid ${icon}"></i> ${txt}</span>`;

    let html = chip(`Total: ${total} baris`, 'bg-slate-100 text-slate-700 dark:bg-slate-700/40 dark:text-slate-200 border-slate-200 dark:border-slate-600', 'fa-list');
    html += chip(`Terdaftar: ${exact}`, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20', 'fa-user-check');
    if (temporer > 0) html += chip(`Temporer / Kerja Bakti: ${temporer}`, 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border-blue-200 dark:border-blue-500/20', 'fa-people-carry-box');
    if (typo > 0) html += chip(`Perlu dicek: ${typo}`, 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border-amber-200 dark:border-amber-500/20', 'fa-circle-question');
    html += chip(`Baru: ${baru}`, 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border-blue-200 dark:border-blue-500/20', 'fa-user-plus');
    if (duplikat > 0) html += chip(`Duplikat: ${duplikat}`, 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400 border-red-200 dark:border-red-500/20', 'fa-triangle-exclamation');
    el.innerHTML = html;
}

// ==========================================
// 7. TEMPLATE PRESET & ULANG BATCH KEMARIN
// ==========================================

function getLokasiTerpilih() {
    const dropdown = document.getElementById('inputLokasi');
    const custom = document.getElementById('inputLokasiCustom');
    if (dropdown.value === 'Lainnya') return (custom.value || '').trim();
    return dropdown.value;
}

function simpanPreset() {
    const sesi = document.getElementById('inputSesi').value;
    const lokasi = getLokasiTerpilih();
    const org = document.getElementById('inputOrgDefault').value.trim();

    if (lokasi === '') {
        showToast("Pilih atau ketik lokasi proyek dulu.", "error");
        return;
    }

    const judul = prompt("Nama template (misal: Sesi Pagi Monumen):", `${lokasi} - ${sesi}`);
    if (!judul) return;

    const presets = getPresets();
    presets.push({ id: Date.now().toString(), judul: judul.trim(), sesi: sesi, lokasi: lokasi, org: org });
    localStorage.setItem('relawan_input_presets', JSON.stringify(presets));
    muatDaftarPreset();
    showToast("Template berhasil disimpan!", "success");
}

function getPresets() {
    try {
        return JSON.parse(localStorage.getItem('relawan_input_presets') || '[]');
    } catch (e) {
        return [];
    }
}

function muatDaftarPreset() {
    const sel = document.getElementById('presetList');
    if (!sel) return;
    const presets = getPresets();
    if (presets.length === 0) {
        sel.innerHTML = `<option value="">Belum ada template</option>`;
        return;
    }
    sel.innerHTML = presets.map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.judul)}</option>`).join('');
}

function terapkanPreset() {
    const sel = document.getElementById('presetList');
    const preset = getPresets().find(p => p.id === sel.value);
    if (!preset) {
        showToast("Pilih template terlebih dahulu.", "error");
        return;
    }
    document.getElementById('inputSesi').value = preset.sesi;
    document.getElementById('inputOrgDefault').value = preset.org || '';

    const dropdown = document.getElementById('inputLokasi');
    const custom = document.getElementById('inputLokasiCustom');
    const sudahAda = Array.from(dropdown.options).some(o => o.value === preset.lokasi);

    if (sudahAda) {
        dropdown.value = preset.lokasi;
        custom.classList.add('hidden');
        custom.value = '';
    } else {
        const opt = document.createElement('option');
        opt.value = preset.lokasi;
        opt.textContent = preset.lokasi;
        dropdown.appendChild(opt);
        dropdown.value = preset.lokasi;
        custom.classList.add('hidden');
        custom.value = '';
    }
    showToast(`Template "${preset.judul}" diterapkan.`, "success");
    simpanDraft();
}

async function ulangBatchKemarin() {
    const tanggal = document.getElementById('inputTanggal').value;
    const sesi = document.getElementById('inputSesi').value;

    if (!tanggal) {
        showToast("Isi tanggal dulu.", "error");
        return;
    }

    const kemarin = new Date(tanggal + 'T00:00:00');
    kemarin.setDate(kemarin.getDate() - 1);
    const yyyy = kemarin.getFullYear();
    const mm = String(kemarin.getMonth() + 1).padStart(2, '0');
    const dd = String(kemarin.getDate()).padStart(2, '0');
    const tglKemarin = `${yyyy}-${mm}-${dd}`;

    const btn = event && event.target ? event.target.closest('button') : null;
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Ambil data...';
    }

    try {
        const res = await supabaseFetch(await terapkanFilterLokasi(`log_absensi?select=nama&tanggal=eq.${tglKemarin}&sesi=eq.${sesi}&order=nama.asc`), 'GET');
        if (res.status !== "success" || !Array.isArray(res.data) || res.data.length === 0) {
            showToast(`Tidak ada data absensi kemarin (${tglKemarin}, sesi ${sesi}).`, "error");
            return;
        }

        const namaList = res.data
            .map(r => (r.nama || '').toUpperCase().trim())
            .filter((v, i, arr) => v !== '' && arr.indexOf(v) === i);
        document.getElementById('daftarNama').value = namaList.join('\n');
        simpanDraft();

        showToast(`${namaList.length} nama dari batch kemarin dimuat. Klik "Pratinjau" bila perlu.`, "success");
        generateStagingGrid();
    } catch (err) {
        showToast("Gagal mengambil data kemarin.", "error");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-rotate"></i> Ulang Batch Kemarin';
        }
    }
}

// ==========================================
// 8. EKSEKUSI MASSAL + VALIDASI SEBELUM SIMPAN
// ==========================================

function toggleCustomLokasi() {
    const dropdown = document.getElementById('inputLokasi');
    const custom = document.getElementById('inputLokasiCustom');
    if (!custom) return;
    const isCustom = dropdown.value === 'Lainnya';
    custom.classList.toggle('hidden', !isCustom);
    if (isCustom) custom.focus();
}

function cancelStaging() {
    document.getElementById('step-review').classList.add('hidden');
    document.getElementById('step-paste').classList.remove('hidden');
    simpanDraft();
}

async function submitDataToServer() {
    const inputTanggal = document.getElementById('inputTanggal').value;
    const globalSesi = document.getElementById('inputSesi').value;

    const dropdownLokasi = document.getElementById('inputLokasi').value;
    const customLokasi = document.getElementById('inputLokasiCustom').value.trim();

    if (dropdownLokasi === 'Lainnya' && customLokasi === '') {
        showToast("Tuliskan spesifik lokasi proyeknya jika memilih 'Lainnya'!", "error");
        document.getElementById('inputLokasiCustom').focus();
        return;
    }

    const globalLokasi = (dropdownLokasi === 'Lainnya') ? customLokasi : dropdownLokasi;

    if (!inputTanggal) {
        showToast("Tanggal absensi tidak boleh kosong!", "error");
        return;
    }

    const tbody = document.getElementById('stagingBody');
    const rows = tbody.querySelectorAll('tr');

    const arrayDataAbsensi = [];
    const arrayDataTemporer = [];
    const arrayDataMasterBaru = [];
    const namaSudahDitambahkan = new Set();

    let namaTypo = [];
    let namaDuplikat = [];

    rows.forEach(tr => {
        const idx = tr.getAttribute('data-idx');
        const valNama = document.getElementById(`nama-${idx}`).value.trim().toUpperCase();
        if (valNama === "") return;

        const temporer = tr.getAttribute('data-jenis') === 'temporer';
        const nip = temporer ? '' : tr.getAttribute('data-nip');
        const isNew = !temporer && tr.getAttribute('data-isnew') === 'true';
        const bidang = document.getElementById(`bidang-${idx}`).value || 'Helper';
        const organisasi = document.getElementById(`org-${idx}`).value || 'Umum';
        const st = tr.getAttribute('data-status');
        const fl = tr.getAttribute('data-flag');

        if (!temporer && st === 'typo') namaTypo.push(valNama);
        if (fl === 'dupdb' || fl === 'dupinput') namaDuplikat.push(valNama);

        if (temporer) {
            arrayDataTemporer.push({
                nama: valNama,
                bidang: bidang,
                organisasi: organisasi
            });
            return;
        }

        if (isNew && !temporer && !namaSudahDitambahkan.has(valNama)) {
            arrayDataMasterBaru.push({
                nip: nip,
                nama: valNama,
                jabatan: bidang,
                asal_organisasi: organisasi
            });
            namaSudahDitambahkan.add(valNama);
        }

        arrayDataAbsensi.push({
            tanggal: inputTanggal,
            sesi: globalSesi,
            lokasi: globalLokasi,
            nip: nip,
            nama: valNama,
            bidang: bidang,
            organisasi: organisasi
        });
    });

    if (arrayDataAbsensi.length === 0 && arrayDataTemporer.length === 0) {
        showToast("Tidak ada data valid yang bisa dikirim.", "error");
        return;
    }

    // Konfirmasi bila ada nama yang mirip Master atau sudah tercatat
    if (namaTypo.length > 0) {
        const contoh = namaTypo.slice(0, 6).map(n => `  • ${n}`).join('\n');
        const ok = confirm(
            `⚠ Sebagian nama KEMIRIPAN dengan data Master:\n${contoh}\n\n` +
            `Sebaiknya klik tombol "Perbaiki" pada baris tersebut.\n\n` +
            `Pilih "OK" HANYA jika nama tersebut memang relawan BARU yang berbeda.\n` +
            `Pilih "Batal" untuk kembali meninjau.`
        );
        if (!ok) return;
    }

    if (namaDuplikat.length > 0) {
        const contoh = namaDuplikat.slice(0, 6).map(n => `  • ${n}`).join('\n');
        const ok = confirm(
            `❕ Sebagian nama sudah tercatat pada tanggal/sesi ini:\n${contoh}\n\n` +
            `Pilih "OK" hanya jika ingin menyimpan ulang (misal koreksi data).`
        );
        if (!ok) return;
    }

    const btn = document.getElementById('btnSubmitFinal');
    const teksAsli = btn.innerHTML;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Menyinkronkan...`;
    btn.disabled = true;

    try {
        let resRpc = null;
        let resTemporer = null;
        const adaReguler = arrayDataAbsensi.length > 0;
        const adaTemporer = arrayDataTemporer.length > 0;

        if (adaReguler) {
            if (FASE5_ENABLED) {
                // Master baru dan log absensi disimpan oleh satu transaksi database.
                resRpc = await callSupabaseRpc('insert_absensi_batch', {
                    p_logs: arrayDataAbsensi,
                    p_skip_duplikat: true,
                    p_master_baru: arrayDataMasterBaru
                });
            } else {
                // Mode kompatibilitas untuk database lama. Alur ini belum atomik,
                // tetapi menjaga frontend baru tetap dapat dipakai saat Fase 5
                // sengaja belum diterapkan.
                if (arrayDataMasterBaru.length > 0) {
                    const resMaster = await supabaseFetch('master_relawan', 'POST', arrayDataMasterBaru);
                    if (resMaster.status !== 'success') {
                        throw new Error(resMaster.message || 'Gagal menyimpan personel baru ke Master Data.');
                    }
                }
                resRpc = await callSupabaseRpc('insert_absensi_batch', {
                    p_logs: arrayDataAbsensi,
                    p_skip_duplikat: true
                });
            }

            if (resRpc.status !== "success") {
                const pesanServer = resRpc.result && resRpc.result.message ? resRpc.result.message : (resRpc.message || "Gagal menyimpan data absensi.");
                console.error("Insert RPC Gagal:", resRpc);
                showToast(pesanServer, "error");
                return;
            }
        }

        if (adaTemporer) {
            resTemporer = await callSupabaseRpc('admin_temporer_simpan', {
                p_tanggal: inputTanggal,
                p_sesi: globalSesi,
                p_lokasi: globalLokasi,
                p_nama_list: arrayDataTemporer.map(item => item.nama),
                p_bidang_list: arrayDataTemporer.map(item => item.bidang),
                p_org_list: arrayDataTemporer.map(item => item.organisasi)
            });
            if (!resTemporer || resTemporer.status !== "success") {
                const pesanServer = resTemporer?.result?.message || resTemporer?.message || "Gagal menyimpan data temporer / kerja bakti.";
                console.error("Temporer RPC Gagal:", resTemporer);
                showToast(`${pesanServer}${adaReguler ? ' (data reguler sudah tersimpan; baris temporer belum).' : ''}`, "error");
                return;
            }
        }

        let pesanBerhasil = '';
        if (adaReguler) {
            const inserted = resRpc.inserted != null ? resRpc.inserted : arrayDataAbsensi.length;
            const skipped = resRpc.skipped != null ? resRpc.skipped : 0;
            const masterInserted = resRpc.master_inserted != null
                ? resRpc.master_inserted
                : (!FASE5_ENABLED ? arrayDataMasterBaru.length : 0);
            const masterSkipped = resRpc.master_skipped != null ? resRpc.master_skipped : 0;

            pesanBerhasil = `${inserted} data absensi berhasil dicatat!`;
            if (skipped > 0) pesanBerhasil += ` (${skipped} dilewati karena sudah ada).`;
            if (masterInserted > 0) pesanBerhasil += ` ${masterInserted} personel baru ditambahkan ke Master Data.`;
            if (masterSkipped > 0) pesanBerhasil += ` ${masterSkipped} data Master sudah ada dan dilewati.`;
        }
        if (adaTemporer) {
            const tempInserted = resTemporer.inserted != null ? resTemporer.inserted : arrayDataTemporer.length;
            const tempSkipped = resTemporer.skipped != null ? resTemporer.skipped : 0;
            if (pesanBerhasil) pesanBerhasil += ' ';
            pesanBerhasil += `${tempInserted} data temporer / kerja bakti dicatat!`;
            if (tempSkipped > 0) pesanBerhasil += ` (${tempSkipped} duplikat temporer dilewati).`;
        }
        showToast(pesanBerhasil, "success");

        // Tidak memblokir absensi. Bila personel luar Jombang kembali saat
        // seragamnya dititipkan, petugas hanya menerima pengingat singkat.
        if (adaReguler) {
            cekNotifikasiPengembalianSetelahAbsen(arrayDataAbsensi.map(item => item.nip));
        }

        document.getElementById('daftarNama').value = "";
        cancelStaging();
        hapusDraft();
        if (adaReguler) loadMasterDataUntukStaging();
    } catch (err) {
        showToast("Terjadi kesalahan jaringan.", "error");
        console.error("Submit Error:", err);
    } finally {
        btn.innerHTML = teksAsli;
        btn.disabled = false;
    }
}

async function cekNotifikasiPengembalianSetelahAbsen(nipList) {
    try {
        const target = new Set((nipList || []).filter(Boolean));
        if (!target.size) return;
        const res = await supabaseFetchAll('v_status_seragam_set_v2?select=nip,nama&notifikasi_pengembalian=eq.true');
        if (res.status !== 'success') return;
        const perluKembali = (res.data || []).filter(row => target.has(row.nip));
        if (!perluKembali.length) return;
        const nama = perluKembali.slice(0, 3).map(row => row.nama).join(', ');
        const tambahan = perluKembali.length > 3 ? ` dan ${perluKembali.length - 3} personel lain` : '';
        showToast(`Pengingat seragam: ${nama}${tambahan} perlu menerima kembali seragam yang dititipkan di kantor.`, 'info');
    } catch (error) {
        console.warn('Notifikasi seragam tidak dapat diperiksa:', error);
    }
}
