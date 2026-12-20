import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(join(root, p), 'utf8');

test('input.html default baris adalah temporer/kerja bakti; centang berarti relawan tetap', () => {
  const html = read('input.html');
  assert.match(html, /Default: Temporer \/ Kerja Bakti/i);
  assert.match(html, /Nama yang sama dengan relawan tetap tetap dicatat sebagai temporer/i);
  assert.match(html, /Relawan Tetap/);
  const js = read('js/input.js');
  assert.match(js, /toggleRelawanTetapBaris\(this/);
  assert.match(js, /data-jenis="temporer"/);
  assert.match(js, /data-nip=""/);
  assert.match(js, /data-status="temporer"/);
  assert.match(js, /statusCellHtml\('temporer', dupDb, dupInput, null, \[\]\)/);
  assert.doesNotMatch(js, /data-jenis="reguler"/);
  assert.match(js, /function toggleRelawanTetapBaris\(/);
  assert.match(js, /if \(checkbox\.checked\) \{[\s\S]*?tr\.setAttribute\('data-jenis', 'reguler'\);\s*revalBaris\(idx\);/);
});

test('js/input.js tidak menautkan baris temporer ke NIP/master', () => {
  const js = read('js/input.js');
  assert.match(js, /function toggleRelawanTetapBaris\(/);
  assert.match(js, /data-jenis/);
  assert.match(js, /statusMode === 'temporer'/);
  assert.match(js, /const temporer = tr\.getAttribute\('data-jenis'\) === 'temporer'/);
  assert.match(js, /arrayDataTemporer/);
  assert.match(js, /callSupabaseRpc\('admin_temporer_simpan'/);
  assert.match(js, /p_nama_list: arrayDataTemporer\.map/);
  // Baris temporer tidak boleh masuk master baru atau log_absensi biasa.
  assert.match(js, /if \(isNew && !temporer && !namaSudahDitambahkan\.has\(valNama\)\)/);
});

test('admin_temporer_simpan menyimpan ke absen_pj_temporer tanpa menyentuh master/log', () => {
  const sql = read('db/fase60_input_temporer_admin.sql');
  const k = sql.replace(/--.*$/gm, '');
  assert.match(k, /DROP FUNCTION IF EXISTS public\.admin_temporer_simpan\(/);
  assert.match(k, /CREATE OR REPLACE FUNCTION public\.admin_temporer_simpan\(/s);
  assert.match(k, /IF NOT public\.fase17_admin\(\) THEN/);
  assert.match(k, /INSERT INTO public\.absen_pj_temporer/);
  assert.match(k, /oleh_pj[\s\S]*'Admin'/);
  assert.match(k, /GRANT EXECUTE ON FUNCTION public\.admin_temporer_simpan\([^;]+ TO authenticated/);
  assert.doesNotMatch(k, /INSERT INTO public\.master_relawan/);
  assert.doesNotMatch(k, /INSERT INTO public\.log_absensi/);
  assert.doesNotMatch(k, /GRANT[^\n]*TO[^\n]*\banon\b/);
});
