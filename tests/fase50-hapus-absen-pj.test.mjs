import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
