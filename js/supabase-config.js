// ==========================================
// KONFIGURASI DATABASE - TIDAK PAKE SUPABASE
// Diganti ke PostgreSQL self-hosted di server pustaka5
// ==========================================

// SUPABASE DI-NONAKTIFKAN / DI-REMOVE
// Gunakan database PostgreSQL di server pustaka5 saja
// URL dan KEY dibuang karena sistem sudah migrasi ke DB mandiri

const SUPABASE_URL = "";  // Dihapus/ dikosongkan
const SUPABASE_ANON_KEY = "";  // Dihapus/ dikosongkan

// Nama kunci penyimpanan sesi (tetap ada untuk kebutuhan umum)
// Token relawan sekarang dibaca dari localStorage manually jika masih diperlukan
const RELAWAN_TOKEN_KEY = 'relawan_token';

// ==========================================
// FASE 5: INTEGRITAS TRANSAKSI
// ----------------------------------------------
// Nonaktif - sistem migrasi ke PostgreSQL pustaka5
// ==============================================
const FASE5_ENABLED = false;

// Fase 14 menyatukan sumber laporan, kalender, ranking, dan seragam ke data
// operasional kanonik tanpa menghapus arsip mentah.
const FASE14_ENABLED = true;

// ==========================================
// FASE 4: MULTI-USER (ADMIN + KOORDINATOR)
// ----------------------------------------------
// Nonaktif. Sistem menggunakan role admin default dari PostgreSQL.
// Aktifkan HANYA setelah menjalankan db/fase4_multi_user.sql
// dan mengubah konstanta di bawah menjadi true.
// ==============================================
const FASE4_ENABLED = false;

let _aksesUserCache = null;

/**
 * Peran & lokasi akun yang sedang login.
 * Karena FASE4 nonaktif => selalu admin (perilaku lama, tanpa perubahan DB).
 * Jika butuh koordinator per-lokasi, aktifkan FASE4 setelah migrasi PostgreSQL.
 */
async function getAksesUser() {
    // Selalu return admin karena FASE4 nonaktif dan Supabase dihapus
    return { role: 'admin', lokasi: null };
}

/**
 * Dashboard dan Statistik koordinator hanya menghitung personel yang benar-benar
 * muncul pada log lokasi proyeknya. Admin tetap melihat seluruh Master Data.
 * Karena Supabase dihapus, gunakan data lokal / statis dari database PostgreSQL pustaka5.
 */
function batasiPersonelKeLogTerlihat(masterRows, logRows, akses) {
    const master = Array.isArray(masterRows) ? masterRows : [];
    return master;  // Semua data terlihat karena role admin
}

// ==========================================
// CATATAN PENTING
// ==========================================
// Sistem sekarang menggunakan:
// - PostgreSQL Self-Hosted di server pustaka5 (port 5432)
// - Frontend berkomunikasi langsung ke DB via endpoint kustom jika diperlukan
// - Supabase Inc. sudah tidak digunakan (dihapus dari config)
// - Migrasi database: fase26-30 sudah diterapkan di server pustaka5
// - Fitur: import CSV, batch absensi, filtering zona sudah aktif di absen.kaseban.my.id
// - Semua fungsi yang meminta Supabase REST API atau RPC telah dihapus/disederhanakan