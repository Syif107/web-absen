import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(join(root, p), 'utf8');

test('pj_absen menerima tanggal dan catatan susulan serta memvalidasi 7 hari', () => {
  const sql = read('db/fase61_absen_susulan_kertas.sql');
  const k = sql.replace(/--.*$/gm, '');
  assert.match(k, /DROP FUNCTION IF EXISTS public\.pj_absen\(text, text, text, text\)/);
  assert.match(k, /CREATE OR REPLACE FUNCTION public\.pj_absen\(\s*p_lokasi text,\s*p_kode text,\s*p_nip text,\s*p_sesi text DEFAULT 'Pagi',\s*p_tanggal date DEFAULT NULL,\s*p_catatan text DEFAULT NULL\s*\)/s);
  assert.match(k, /Susulan kertas maksimal 7 hari ke belakang/);
  assert.match(k, /Tanggal absen tidak boleh di masa depan/);
  assert.match(k, /Alasan susulan kertas wajib diisi/);
  assert.match(k, /DROP FUNCTION IF EXISTS public\.pj_hapus_absen\(text, text, text, text\)/);
  assert.match(k, /CREATE OR REPLACE FUNCTION public\.pj_hapus_absen\(\s*p_lokasi text,\s*p_kode text,\s*p_nip text,\s*p_sesi text DEFAULT 'Pagi',\s*p_tanggal date DEFAULT NULL\s*\)/s);
  assert.match(k, /absen_pj_audit/);
});

test('pj_temporer_simpan memvalidasi tanggal mundur dan alasan', () => {
  const sql = read('db/fase61_absen_susulan_kertas.sql');
  const k = sql.replace(/--.*$/gm, '');
  assert.match(k, /CREATE OR REPLACE FUNCTION public\.pj_temporer_simpan\(/);
  assert.match(k, /v_ket text/);
  assert.match(k, /v_ket IS NULL/);
  assert.match(k, /Susulan kertas maksimal 7 hari ke belakang/);
});

test('admin_riwayat_tetap menampilkan catatan susulan', () => {
  const sql = read('db/fase61_absen_susulan_kertas.sql');
  const k = sql.replace(/--.*$/gm, '');
  assert.match(k, /DROP FUNCTION IF EXISTS public\.admin_riwayat_tetap\(date, date, text\)/);
  assert.match(k, /catatan text/);
  assert.match(k, /a\.catatan/);
});

test('pj.html mengaktifkan tanggal untuk susulan kertas', () => {
  const html = read('pj.html');
  assert.doesNotMatch(html, /id="pjTanggalKontrol"[^>]*disabled/);
  assert.match(html, /Susulan kertas maksimal 7 hari/i);
  assert.match(html, /js\/pj\.js\?v=19/);
});

test('UI PJ mengirim tanggal dan catatan ke RPC', () => {
  const js = read('js/pj.js');
  assert.match(js, /function tanggalAktifPj\(/);
  assert.match(js, /p_tanggal: tanggalAktifPj\(\)/);
  assert.match(js, /SUSULAN_KERTAS/);
  assert.match(js, /p_catatan:/);
});
