// ================================================================
// KONTRAK DOMAIN TERPUSAT RELAWANSYNC
// Satu sumber istilah untuk proyek, sesi, zona, personel, dan seragam.
// ================================================================
(function pasangKontrakDomain(global) {
    'use strict';

    const PROYEK_KHUSUS = Object.freeze([
        'Perpustakaan Tashawwuf',
        "Masjid Raya Fatchan Mubiina Chaddun 'Adhiim",
        'Monumen Semboyan Sang Mursyid',
        "Kanal Ta'at",
        'Gapura Syukur'
    ]);

    const LOKASI_PROYEK_UTAMA = Object.freeze([
        'Monumen Semboyan Sang Mursyid',
        "Kanal Ta'at",
        'Perpustakaan Tashawwuf',
        "Masjid Raya Fatchan Mubiina Chaddun 'Adhiim",
        'Gapura Syukur'
    ]);
    const LOKASI_PROYEK_LAINNYA = Object.freeze([
        'Kerja Bakti',
        'Pembesian',
        'Paving',
        'Maqom Bapak Wali Talqin',
        'Muat Genteng',
        'Gudang Keramik'
    ]);
    const LOKASI_PROYEK_LAINNYA_NILAI = 'Lainnya';
    const LOKASI_PROYEK_LAINNYA_LABEL = 'Lainnya... (Ketik Manual)';

    const SESI = Object.freeze(['Pagi', 'Malam']);
    const ZONA = Object.freeze({
        zona_1: Object.freeze({ label: 'Zona 1 — Jawa Timur & Bali', wilayah: 'Jawa Timur, Bali' }),
        zona_2: Object.freeze({ label: 'Zona 2 — Jawa Tengah & DIY', wilayah: 'Jawa Tengah, DI Yogyakarta' }),
        zona_3: Object.freeze({ label: 'Zona 3 — Jawa Barat, Jakarta & Banten', wilayah: 'Jawa Barat, DKI Jakarta, Banten' }),
        zona_4: Object.freeze({ label: 'Zona 4 — Sumatera & Kalimantan', wilayah: 'Sumatera, Kalimantan' }),
        zona_pusat_otonom: Object.freeze({ label: 'Zona Pusat / Otonom', wilayah: 'Pusat / Otonom' })
    });
    const STATUS_SERAGAM = Object.freeze({
        belum_memenuhi: 'Belum memenuhi',
        memenuhi_syarat: 'Memenuhi syarat',
        direncanakan: 'Direncanakan',
        menunggu_stok: 'Menunggu stok/ukuran',
        siap_diserahkan: 'Siap diserahkan',
        sudah_diserahkan: 'Sudah diserahkan'
    });
    const PENGUASAAN_SERAGAM = Object.freeze({
        belum_memiliki: 'Belum memiliki',
        dipegang_personel: 'Dipegang personel',
        dititipkan_kantor: 'Dititipkan di kantor',
        perlu_diserahkan_kembali: 'Perlu diserahkan kembali',
        rusak_hilang: 'Rusak/hilang',
        menunggu_penggantian: 'Menunggu penggantian'
    });
    const UKURAN_ATASAN = Object.freeze(['S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Khusus']);
    const UKURAN_BAWAHAN = Object.freeze(['20', '22', '24', '26', '28', '30', '32', '34', '36', '38', '40', 'Khusus']);

    function normalisasiKunci(value) {
        return String(value || '').trim().replace(/s+/g, ' ').toUpperCase();
    }

    function normalisasiSesi(value) {
        const sesi = normalisasiKunci(value);
        if (sesi === 'PAGI' || sesi === 'SIANG') return 'Pagi';
        if (sesi === 'MALAM') return 'Malam';
        return String(value || '').trim();
    }

    function kategoriProyek(value) {
        return PROYEK_KHUSUS.includes(String(value || '').trim()) ? 'khususul_khusus' : 'lainnya';
    }

    function labelZona(value) {
        return ZONA[String(value || '').trim().toLowerCase()]?.label || 'Zona belum diisi';
    }

    function tanggalLokalHariIni() {
        const sekarang = new Date();
        const y = sekarang.getFullYear();
        const m = String(sekarang.getMonth() + 1).padStart(2, '0');
        const d = String(sekarang.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    /**
     * Format tanggal ke DD/MM/YYYY (standar Indonesia) tanpa menggeser zona waktu
     * untuk input ISO YYYY-MM-DD.
     */
    function formatTanggalDMY(nilai, fallback = '-') {
        if (nilai === null || nilai === undefined || nilai === '') return fallback;
        if (nilai instanceof Date) {
            if (Number.isNaN(nilai.getTime())) return fallback;
            const d = String(nilai.getDate()).padStart(2, '0');
            const m = String(nilai.getMonth() + 1).padStart(2, '0');
            const y = nilai.getFullYear();
            return `${d}/${m}/${y}`;
        }
        const raw = String(nilai).trim();
        if (!raw) return fallback;
        const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
        if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
        const dmyMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s.*)?$/);
        if (dmyMatch) return `${dmyMatch[1]}/${dmyMatch[2]}/${dmyMatch[3]}`;
        const parsed = new Date(raw);
        if (Number.isNaN(parsed.getTime())) return raw;
        const d = String(parsed.getDate()).padStart(2, '0');
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const y = parsed.getFullYear();
        return `${d}/${m}/${y}`;
    }

    /**
     * Format timestamp ke DD/MM/YYYY HH:mm (24 jam, default Asia/Jakarta).
     */
    function formatTanggalWaktuDMY(nilai, options = {}) {
        const fallback = options.fallback !== undefined ? options.fallback : '-';
        if (nilai === null || nilai === undefined || nilai === '') return fallback;
        const date = nilai instanceof Date ? nilai : new Date(nilai);
        if (Number.isNaN(date.getTime())) return String(nilai);
        try {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: options.timeZone || 'Asia/Jakarta',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }).formatToParts(date);
            const get = (t) => (parts.find(p => p.type === t) || {}).value || '';
            const jam = get('hour') === '24' ? '00' : get('hour');
            return `${get('day')}/${get('month')}/${get('year')} ${jam}:${get('minute')}`;
        } catch (e) {
            const d = String(date.getDate()).padStart(2, '0');
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const y = date.getFullYear();
            const hh = String(date.getHours()).padStart(2, '0');
            const mm = String(date.getMinutes()).padStart(2, '0');
            return `${d}/${m}/${y} ${hh}:${mm}`;
        }
    }

    global.tanggalLokalHariIni = tanggalLokalHariIni;
    global.formatTanggalDMY = formatTanggalDMY;
    global.formatTanggalWaktuDMY = formatTanggalWaktuDMY;

    function personelReguler(row) {
        return String(row?.kategori_personel || 'reguler').toLowerCase() !== 'khusus';
    }

    function urutkanUkuranSeragam(jenis, values = []) {
        const unik = new Map();
        values.forEach(value => {
            const label = String(value || '').trim();
            const key = normalisasiKunci(label);
            if (label && !unik.has(key)) unik.set(key, label);
        });

        function peringkatAtasan(value) {
            const key = normalisasiKunci(value).replace(/s+/g, '');
            if (key === 'XS') return 10;
            if (key === 'S') return 20;
            if (key === 'M') return 30;
            if (key === 'L') return 40;
            if (/^X+L$/.test(key)) return 40 + ((key.length - 1) * 10);
            const angkaXL = key.match(/^(d+)XL$/);
            if (angkaXL) return 40 + (Number(angkaXL[1]) * 10);
            return 500;
        }

        return Array.from(unik.values()).sort((a, b) => {
            const keyA = normalisasiKunci(a);
            const keyB = normalisasiKunci(b);
            if (keyA === 'KHUSUS') return keyB === 'KHUSUS' ? 0 : 1;
            if (keyB === 'KHUSUS') return -1;

            if (jenis === 'bawahan') {
                const angkaA = /^d+(?:[.,]d+)?$/.test(keyA) ? Number(keyA.replace(',', '.')) : null;
                const angkaB = /^d+(?:[.,]d+)?$/.test(keyB) ? Number(keyB.replace(',', '.')) : null;
                if (angkaA !== null && angkaB !== null && angkaA !== angkaB) return angkaA - angkaB;
                if (angkaA !== null && angkaB === null) return -1;
                if (angkaA === null && angkaB !== null) return 1;
            } else {
                const rankA = peringkatAtasan(a);
                const rankB = peringkatAtasan(b);
                if (rankA !== rankB) return rankA - rankB;
            }

            return String(a).localeCompare(String(b), 'id-ID', { numeric: true, sensitivity: 'base' });
        });
    }

    global.RelawanDomain = Object.freeze({
        PROYEK_KHUSUS,
        LOKASI_PROYEK_UTAMA,
        LOKASI_PROYEK_LAINNYA,
        LOKASI_PROYEK_LAINNYA_NILAI,
        LOKASI_PROYEK_LAINNYA_LABEL,
        SESI,
        ZONA,
        STATUS_SERAGAM,
        PENGUASAAN_SERAGAM,
        UKURAN_ATASAN,
        UKURAN_BAWAHAN,
        normalisasiKunci,
        normalisasiSesi,
        kategoriProyek,
        labelZona,
        personelReguler,
        urutkanUkuranSeragam,
        formatTanggalDMY,
        formatTanggalWaktuDMY,
        SUMBER_PERSONEL: 'v_personel_terpadu_v3',
        SUMBER_SERAGAM: 'v_status_seragam_set_v2'
    });
})(window);
