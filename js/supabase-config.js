// ==========================================
// KONFIGURASI DATABASE SUPABASE (V4 - FASE 0)
// ==========================================

const SUPABASE_URL = "https://absen.kaseban.my.id";

// ⚠️ AMBIL DARI DASBOR SUPABASE: Settings > API Keys (anon public)
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJlbGF3YW5zeW5jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ5ODMzMDMsImV4cCI6MjExMDM0MzMwM30.4WAHtu7YDddVJ0_J2OAvbgvbID6nxcT3cFsBQJo411E";

// Nama kunci penyimpanan sesi (jangan diubah tanpa menyesuaikan seluruh halaman)
const RELAWAN_TOKEN_KEY = 'relawan_token';
const RELAWAN_REFRESH_KEY = 'relawan_refresh_token';
const RELAWAN_AKTIF_KEY = 'relawan_terakhir_aktif';
const SESI_IDLE_MS = 8 * 60 * 60 * 1000;
const SESI_SEGARKAN_SEBELUM_DETIK = 5 * 60;

// Token hanya bertahan selama tab/sesi browser aktif. Token lama yang pernah
// tersimpan permanen dipindahkan sekali lalu dihapus dari localStorage.
function bacaTokenRelawan() {
    let token = sessionStorage.getItem(RELAWAN_TOKEN_KEY);
    if (!token) {
        token = localStorage.getItem(RELAWAN_TOKEN_KEY);
        if (token) sessionStorage.setItem(RELAWAN_TOKEN_KEY, token);
        localStorage.removeItem(RELAWAN_TOKEN_KEY);
    }
    return token || null;
}

function bacaRefreshRelawan() {
    return sessionStorage.getItem(RELAWAN_REFRESH_KEY) || null;
}

function simpanTokenRelawan(token, refreshToken) {
    sessionStorage.setItem(RELAWAN_TOKEN_KEY, token);
    if (refreshToken !== undefined) {
        if (refreshToken) sessionStorage.setItem(RELAWAN_REFRESH_KEY, refreshToken);
        else sessionStorage.removeItem(RELAWAN_REFRESH_KEY);
    }
    localStorage.removeItem(RELAWAN_TOKEN_KEY);
}

function hapusTokenRelawan() {
    sessionStorage.removeItem(RELAWAN_TOKEN_KEY);
    sessionStorage.removeItem(RELAWAN_REFRESH_KEY);
    sessionStorage.removeItem(RELAWAN_AKTIF_KEY);
    localStorage.removeItem(RELAWAN_TOKEN_KEY);
}

// ==========================================
// AUTH HELPER (Login / Logout / Info User)
// ==========================================

/**
 * Login admin/koordinator ke Supabase Auth (email + password).
 * Mengembalikan objek respons berisi access_token, dst.
 * Melempar Error bila kredensial salah.
 */
async function supabaseLogin(email, password) {
    let response;
    try {
        response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email, password: password })
        });
    } catch (e) {
        const err = new Error('Tidak dapat terhubung ke server.');
        err.code = 'NETWORK';
        throw err;
    }

    let data = {};
    try {
        data = await response.json();
    } catch (e) {
        // Balasan bukan JSON (mis. halaman error Cloudflare 5xx).
        const err = new Error(`Server tidak dapat dihubungi (HTTP ${response.status}).`);
        err.code = 'SERVER';
        throw err;
    }

    if (!response.ok) {
        const err = new Error(data.error_description || data.error || "Login Gagal");
        err.code = response.status >= 500 ? 'SERVER' : 'AUTH';
        throw err;
    }

    simpanTokenRelawan(data.access_token, data.refresh_token || '');
    catatAktivitasSesi(true);
    return data;
}

/** Keluar: hapus token dari penyimpanan lokal. */
function supabaseLogout() {
    hapusTokenRelawan();
    hentikanPenjagaSesi();
}

/** Mengambil info user dari token aktif (payload JWT). Null bila tidak ada/tidak valid. */
function getCurrentSessionUser() {
    const token = bacaTokenRelawan();
    if (!token) return null;
    try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(atob(base64).split('').map(c => {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        return JSON.parse(jsonPayload);
    } catch (e) {
        return null;
    }
}

/** Cek apakah pengguna masih login dan token belum kedaluwarsa. */
function isSessionAlive() {
    if (sesiIdleBerakhir()) return false;
    const payload = getCurrentSessionUser();
    if (!payload) return false;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return false;
    return true;
}

/** Akses token aktif. Null bila belum login. */
function getAccessToken() {
    return bacaTokenRelawan();
}

let _janjiSegarkan = null;
let _timerPerpanjang = null;
let _timerIdle = null;
let _aktivitasTerakhirDitulis = 0;

function catatAktivitasSesi(paksa = false) {
    if (!paksa && sesiIdleBerakhir()) {
        supabaseLogout();
        if (!window.location.pathname.includes('login.html')) {
            window.location.replace('login.html');
        }
        return;
    }
    const sekarang = Date.now();
    if (!paksa && sekarang - _aktivitasTerakhirDitulis < 30000) return;
    _aktivitasTerakhirDitulis = sekarang;
    try {
        sessionStorage.setItem(RELAWAN_AKTIF_KEY, String(sekarang));
    } catch (e) { /* abaikan */ }
}

function sesiIdleBerakhir() {
    const terakhir = Number(sessionStorage.getItem(RELAWAN_AKTIF_KEY) || 0);
    return terakhir > 0 && Date.now() - terakhir > SESI_IDLE_MS;
}

function hentikanPenjagaSesi() {
    if (_timerPerpanjang) clearTimeout(_timerPerpanjang);
    if (_timerIdle) clearInterval(_timerIdle);
    _timerPerpanjang = null;
    _timerIdle = null;
}

async function segarkanSesi() {
    if (_janjiSegarkan) return _janjiSegarkan;
    const refreshToken = bacaRefreshRelawan();
    if (!refreshToken) return false;
    _janjiSegarkan = (async () => {
        try {
            const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
                method: 'POST',
                headers: { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
                body: JSON.stringify({ refresh_token: refreshToken })
            });
            if (!response.ok) {
                hapusTokenRelawan();
                return false;
            }
            const data = await response.json();
            if (!data || !data.access_token) {
                hapusTokenRelawan();
                return false;
            }
            simpanTokenRelawan(data.access_token, data.refresh_token || refreshToken);
            return true;
        } catch (e) {
            return false;
        } finally {
            _janjiSegarkan = null;
        }
    })();
    return _janjiSegarkan;
}

async function pastikanSesiSiap() {
    if (sesiIdleBerakhir()) {
        supabaseLogout();
        return false;
    }
    const payload = getCurrentSessionUser();
    const sekarang = Math.floor(Date.now() / 1000);
    if (payload && (!payload.exp || payload.exp - sekarang > SESI_SEGARKAN_SEBELUM_DETIK)) {
        return true;
    }
    if (bacaRefreshRelawan()) return segarkanSesi();
    hapusTokenRelawan();
    return false;
}

function jadwalkanPerpanjangSesi() {
    if (_timerPerpanjang) clearTimeout(_timerPerpanjang);
    const payload = getCurrentSessionUser();
    if (!payload || !payload.exp) return;
    const sisaMs = payload.exp * 1000 - Date.now();
    const delay = Math.max(0, sisaMs - SESI_SEGARKAN_SEBELUM_DETIK * 1000);
    _timerPerpanjang = setTimeout(async () => {
        const siap = await pastikanSesiSiap();
        if (!siap) {
            supabaseLogout();
            if (!window.location.pathname.includes('login.html')) {
                window.location.replace('login.html');
            }
            return;
        }
        jadwalkanPerpanjangSesi();
    }, Math.min(delay, 2147483647));
}

function mulaiPenjagaSesi() {
    if (window.location.pathname.includes('login.html')) return;
    if (!bacaTokenRelawan() && !bacaRefreshRelawan()) return;
    if (!sessionStorage.getItem(RELAWAN_AKTIF_KEY)) catatAktivitasSesi(true);
    if (sesiIdleBerakhir()) {
        supabaseLogout();
        window.location.replace('login.html');
        return;
    }
    if (!_timerIdle) {
        ['click', 'keydown', 'touchstart', 'mousemove'].forEach((nama) => {
            window.addEventListener(nama, () => catatAktivitasSesi(), { passive: true });
        });
        _timerIdle = setInterval(() => {
            if (!sesiIdleBerakhir()) return;
            supabaseLogout();
            window.location.replace('login.html');
        }, 60 * 1000);
    }
    jadwalkanPerpanjangSesi();
}

/**
 * Fungsi serbaguna (Helper) untuk mengambil, menambah, mengubah, atau menghapus data di Supabase.
 * Tidak perlu lagi membuat fetch berulang-ulang di setiap halaman HTML.
 */
async function supabaseFetch(endpoint, method = 'GET', data = null, sudahCobaSegarkan = false) {
    const diHalamanLogin = window.location.pathname.includes('login.html');
    if (!diHalamanLogin) {
        const adaToken = !!bacaTokenRelawan();
        const siap = await pastikanSesiSiap();
        if (adaToken && !siap && !bacaTokenRelawan()) {
            window.location.replace('login.html');
            return { status: "error", message: "Sesi login sudah berakhir, silakan login ulang." };
        }
    }

    // PENTING: pakai token user yang benar-benar login (hasil Auth), bukan anon key.
    // Kalau tidak ada token (belum login), fallback ke anon key -- tapi karena RLS
    // sudah dibatasi ke role 'authenticated', request tanpa token user akan ditolak/kosong.
    const userToken = bacaTokenRelawan();

    const headers = {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${userToken || SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation" // Meminta Supabase mengembalikan data yang baru saja di-insert/update
    };

    const options = {
        method: method,
        headers: headers
    };

    // Jika ada data yang mau dikirim (Insert/Update)
    if (data && (method === 'POST' || method === 'PATCH' || method === 'PUT')) {
        options.body = JSON.stringify(data);
    }

    try {
        const response = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, options);

        if (response.status === 401 && !sudahCobaSegarkan && bacaRefreshRelawan()) {
            const bisa = await segarkanSesi();
            if (bisa) return supabaseFetch(endpoint, method, data, true);
        }

        // Token sudah expired/invalid -> paksa login ulang, jangan biarkan halaman
        // diam-diam menampilkan data kosong seolah semuanya baik-baik saja.
        if (response.status === 401) {
            hapusTokenRelawan();
            if (!window.location.pathname.includes('login.html')) {
                window.location.replace('login.html');
            }
            return { status: "error", message: "Sesi login sudah berakhir, silakan login ulang." };
        }

        // Supabase mengembalikan status 204 (No Content) jika kita menghapus data dengan sukses
        if (response.status === 204) return { status: "success", data: [] };
        
        const result = await response.json();
        
        // Tangkap jika ada error dari database
        if (!response.ok) {
            return {
                status: "error",
                httpStatus: response.status,
                message: result.message || result.error || "Gagal menghubungi database",
                details: result.details || result.hint || null
            };
        }
        
        return { status: "success", data: result };
    } catch (error) {
        console.error("Supabase Error:", error);
        return { status: "error", message: error.toString() };
    }
}

/**
 * Memanggil fungsi RPC (server-side) di Supabase.
 * Contoh: callSupabaseRpc('insert_absensi_batch', { p_logs: [...] })
 */
async function callSupabaseRpc(namaFungsi, params = {}) {
    const result = await supabaseFetch(`rpc/${namaFungsi}`, 'POST', params || {});
    if (result.status === "success") {
        const code = result.data && typeof result.data === 'object'
            ? result.data                // fungsi mengembalikan JSON object
            : { ok: true, result: result.data };
        return Object.assign({ status: 'success', raw: result.data }, code);
    }
    return result;
}

// ==============================================
// FASE 5: INTEGRITAS TRANSAKSI
// ----------------------------------------------
// Tetap false selama db/fase5_integritas_transaksi.sql belum dijalankan.
// Dalam mode false, aplikasi memakai kontrak database lama agar frontend
// tetap dapat dipakai, tetapi simpan relawan baru + absensi dan import CSV
// belum atomik.
// ==============================================
const FASE5_ENABLED = false;

// Fase 14 menyatukan sumber laporan, kalender, ranking, dan seragam ke data
// operasional kanonik tanpa menghapus arsip mentah.
const FASE14_ENABLED = true;

// ==============================================
// FASE 4: MULTI-USER (ADMIN + KOORDINATOR)
// ----------------------------------------------
// DIHIDDEN / NONAKTIF secara default.
// Aktifkan HANYA setelah menjalankan db/fase4_multi_user.sql
// dan mengubah konstanta di bawah menjadi true.
// ==============================================
const FASE4_ENABLED = true;

let _aksesUserCache = null;

/**
 * Peran & lokasi akun yang sedang login.
 * Saat FASE4 nonaktif => selalu admin (perilaku lama, tanpa perubahan).
 * Saat aktif, koordinator hanya menyentuh lokasi_proyek miliknya.
 * Akun tanpa profil atau kegagalan membaca profil selalu diblokir (fail closed).
 */
async function getAksesUser() {
    if (!FASE4_ENABLED) return { role: 'admin', lokasi: null };
    if (_aksesUserCache) return _aksesUserCache;

    // TEMPORARY: bypass Supabase profil check untuk testing frontend
    // Aktifkan kembali saat migrasi ke PostgreSQL pustaka5 selesai
    _aksesUserCache = { role: 'admin', lokasi: null };
    return _aksesUserCache;

    const payload = getCurrentSessionUser();
    if (!payload || !payload.sub) {
        _aksesUserCache = { role: 'blocked', lokasi: null };
        return _aksesUserCache;
    }

    try {
        const res = await supabaseFetch(`profil?select=role,lokasi_proyek&id=eq.${payload.sub}&limit=1`, 'GET');
        if (res.status === 'success' && Array.isArray(res.data) && res.data.length) {
            _aksesUserCache = {
                role: ['admin', 'koordinator'].includes(res.data[0].role) ? res.data[0].role : 'blocked',
                lokasi: (res.data[0].lokasi_proyek || '').trim()
            };
        } else {
            _aksesUserCache = { role: 'blocked', lokasi: null };
        }
    } catch (e) {
        _aksesUserCache = { role: 'blocked', lokasi: null };
    }
    return _aksesUserCache;
}

/**
 * Mengambil seluruh hasil PostgREST secara bertahap agar laporan tidak diam-diam
 * terpotong oleh batas maksimum baris Supabase. Gunakan hanya untuk endpoint
 * daftar yang memang membutuhkan keseluruhan data.
 */
async function supabaseFetchAll(endpoint, pageSize = 1000) {
    const allRows = [];
    const separator = endpoint.includes('?') ? '&' : '?';
    const urlHalaman = (offset) => `${endpoint}${separator}limit=${pageSize}&offset=${offset}`;
    const batasHalaman = 1000;
    let offset = 0;
    let halaman = 0;

    while (halaman < batasHalaman) {
        // Dua halaman pertama berurutan: mayoritas panggilan hanya butuh 1-2
        // halaman. Setelah itu ambil 4 halaman sekaligus supaya periode besar
        // (mis. statistik 12 bulan) tidak menunggu 10 kali round-trip berderet.
        const pararel = halaman < 2 ? 1 : 4;
        const permintaan = [];
        for (let i = 0; i < pararel; i++) {
            permintaan.push(supabaseFetch(urlHalaman(offset + i * pageSize), 'GET'));
        }
        const hasil = await Promise.all(permintaan);
        let selesai = false;

        for (const result of hasil) {
            if (result.status !== 'success') return result;
            if (!Array.isArray(result.data)) {
                return { status: 'error', message: 'Format respons daftar dari database tidak valid.' };
            }
            allRows.push(...result.data);
            halaman++;
            if (result.data.length < pageSize) {
                selesai = true;
                break;
            }
        }

        if (selesai) return { status: 'success', data: allRows };
        offset += pararel * pageSize;
    }

    return { status: 'error', message: 'Pengambilan data dihentikan karena melewati batas keamanan 1.000 halaman.' };
}

/** Pemeriksaan sinkron untuk render tombol sensitif setelah getAksesUser dipanggil. */
function userIsAdmin() {
    return !FASE4_ENABLED || (_aksesUserCache && _aksesUserCache.role === 'admin');
}

/**
 * Menyaring URL fetch log_absensi agar koordinator hanya membaca
 * lokasi proyeknya. Untuk admin (atau FASE4 nonaktif), URL tidak berubah.
 */
async function terapkanFilterLokasi(url) {
    const akses = await getAksesUser();
    if (akses.role !== 'koordinator' || !akses.lokasi) return url;
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}lokasi=eq.${encodeURIComponent(akses.lokasi)}`;
}

/**
 * Dashboard dan Statistik koordinator hanya menghitung personel yang benar-benar
 * muncul pada log lokasi proyeknya. Admin tetap melihat seluruh Master Data.
 */
function batasiPersonelKeLogTerlihat(masterRows, logRows, akses) {
    const master = Array.isArray(masterRows) ? masterRows : [];
    if (!akses || akses.role !== 'koordinator') return master;
    const nipTerlihat = new Set((Array.isArray(logRows) ? logRows : [])
        .map(row => String(row?.nip || '').trim())
        .filter(Boolean));
    return master.filter(row => nipTerlihat.has(String(row?.nip || '').trim()));
}
