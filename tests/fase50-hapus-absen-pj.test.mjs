import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(join(root, p), 'utf8');

test('fase50 menyediakan dua RPC admin hapus absen PJ dan mencatat audit hapus', () => {
  const sql = read('db/fase50_admin_hapus_absen_pj.sql');
  const kode = sql.replace(/--.*$/gm, '');
  assert.match(kode, /CREATE OR REPLACE FUNCTION public\.admin_hapus_absen_pj_tetap\(/);
  assert.match(kode, /CREATE OR REPLACE FUNCTION public\.admin_hapus_absen_pj_temporer\(/);
  assert.match(kode, /IF NOT public\.fase17_admin\(\)/);
  assert.match(kode, /SECURITY DEFINER/);
  assert.match(kode, /'hapus'/);
  assert.match(kode, /ALTER TABLE public\.absen_pj_audit\s+ALTER COLUMN nip DROP NOT NULL/);
  assert.match(kode, /REVOKE ALL ON FUNCTION public\.admin_hapus_absen_pj_tetap\(text, date, text\) FROM PUBLIC, anon;/);
  assert.match(kode, /REVOKE ALL ON FUNCTION public\.admin_hapus_absen_pj_temporer\(bigint\) FROM PUBLIC, anon;/);
  assert.match(kode, /GRANT EXECUTE ON FUNCTION public\.admin_hapus_absen_pj_tetap\(text, date, text\) TO authenticated;/);
  assert.match(kode, /GRANT EXECUTE ON FUNCTION public\.admin_hapus_absen_pj_temporer\(bigint\) TO authenticated;/);
  assert.match(kode, /NOTIFY pgrst, 'reload schema'/);
  assert.doesNotMatch(kode, /DELETE FROM public\.(relawan_penugasan|master_relawan)/, 'hanya baris absen yang dihapus');
});

function konteksRiwayat(extra = {}) {
  const ctx = {
    console, URL, URLSearchParams, setTimeout, clearTimeout,
    document: {
      documentElement: { classList: { contains: () => false } },
      addEventListener: () => {},
      getElementById: () => ({})
    },
    window: {
      RelawanDomain: { PROYEK_KHUSUS: [] },
      location: { search: '', href: 'http://localhost/', pathname: '/' }
    },
    ...extra
  };
  ctx.globalThis = ctx;
  return vm.createContext(ctx);
}

test('riwayat admin menawarkan hapus baris PJ dan memanggil RPC yang benar', async () => {
  const js = read('js/riwayat.js');
  assert.match(js, /function hapusBarisPjDariTombol\(/);
  assert.match(js, /admin_hapus_absen_pj_tetap/);
  assert.match(js, /admin_hapus_absen_pj_temporer/);
  assert.doesNotMatch(js, /Kelola di PJ/, 'baris PJ tidak lagi read-only');
  assert.match(read('riwayat.html'), /js\/riwayat\.js\?v=5/);

  const panggilan = [];
  const ctx = konteksRiwayat({
    userIsAdmin: () => true,
    confirm: () => true,
    showToast: () => ({ remove() {} }),
    callSupabaseRpc: async (nama, params) => { panggilan.push({ nama, params }); return { status: 'success', raw: [] }; }
  });
  vm.runInContext(js, ctx, { filename: 'js/riwayat.js' });
  // riwayat.js mendeklarasikan loadRiwayatData sendiri; ganti setelah dieksekusi.
  vm.runInContext(`loadRiwayatData = async () => { globalThis.__reload++; return true; }; globalThis.__reload = 0;`, ctx);

  await vm.runInContext(`hapusBarisPjDariTombol({ dataset: {
    sumber: 'temporer_pj', id: '7', nip: '', nama: 'Budi', tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'Lokasi A'
  } })`, ctx);
  await vm.runInContext(`hapusBarisPjDariTombol({ dataset: {
    sumber: 'tetap_pj', id: 'tetap_pj:x', nip: '111', nama: 'Siti', tanggal: '2026-12-15', sesi: 'Malam', lokasi: 'Lokasi B'
  } })`, ctx);

  assert.equal(panggilan.length, 2);
  assert.equal(panggilan[0].nama, 'admin_hapus_absen_pj_temporer');
  assert.equal(panggilan[0].params.p_id, 7);
  assert.equal(panggilan[1].nama, 'admin_hapus_absen_pj_tetap');
  assert.equal(panggilan[1].params.p_nip, '111');
  assert.equal(panggilan[1].params.p_tanggal, '2026-12-15');
  assert.equal(panggilan[1].params.p_sesi, 'Malam');
  assert.equal(vm.runInContext('globalThis.__reload', ctx), 2);
});

test('hapus baris PJ menolak non-admin dan tidak reload saat RPC menolak', async () => {
  let dipanggil = 0;
  const ctx = konteksRiwayat({
    userIsAdmin: () => false,
    confirm: () => true,
    showToast: () => ({ remove() {} }),
    callSupabaseRpc: async () => { dipanggil++; return { status: 'success', raw: [] }; }
  });
  vm.runInContext(read('js/riwayat.js'), ctx, { filename: 'js/riwayat.js' });
  await vm.runInContext(`hapusBarisPjDariTombol({ dataset: { sumber: 'temporer_pj', id: '1', nama: 'X', tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'L' } })`, ctx);
  assert.equal(dipanggil, 0, 'non-admin tidak boleh memanggil RPC');

  const ctx2 = konteksRiwayat({
    userIsAdmin: () => true,
    confirm: () => true,
    showToast: () => ({ remove() {} }),
    callSupabaseRpc: async () => ({ status: 'error', message: 'Data absen temporer tidak ditemukan' })
  });
  vm.runInContext(read('js/riwayat.js'), ctx2, { filename: 'js/riwayat.js' });
  vm.runInContext(`loadRiwayatData = async () => { globalThis.__reload++; return true; }; globalThis.__reload = 0;`, ctx2);
  await vm.runInContext(`hapusBarisPjDariTombol({ dataset: { sumber: 'temporer_pj', id: '1', nama: 'X', tanggal: '2026-12-16', sesi: 'Pagi', lokasi: 'L' } })`, ctx2);
  assert.equal(vm.runInContext('globalThis.__reload', ctx2), 0, 'tidak reload saat RPC menolak');
});
