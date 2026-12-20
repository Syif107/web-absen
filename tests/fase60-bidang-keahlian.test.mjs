import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(join(root, p), 'utf8');

test('view PJ tetap memprioritaskan keterampilan lalu jabatan', () => {
  const sql = read('db/fase60_bidang_keahlian_pj.sql');
  assert.match(sql, /CREATE OR REPLACE VIEW public\.v_absen_pj_dashboard/);
  const k = sql.replace(/--.*$/gm, '');
  assert.match(k, /coalesce\(\s*nullif\(btrim\(m\.keterampilan\),\s*''\),\s*nullif\(btrim\(m\.jabatan\),\s*''\),\s*'Relawan Tetap'\s*\)\s*AS bidang/s);
  assert.match(k, /FROM public\.absen_pj_temporer t/);
  assert.match(k, /coalesce\(nullif\(btrim\(t\.bidang\), ''\), 'Temporer'\) AS bidang/);
  assert.match(k, /GRANT SELECT ON public\.v_absen_pj_dashboard TO authenticated/);
  assert.doesNotMatch(k, /GRANT[^\n]*TO[^\n]*\banon\b/);
});

test('normalizer riwayat PJ tetap memakai bidang baris lalu keterampilan/jabatan master', () => {
  const js = read('js/riwayat.js');
  assert.match(js, /bidang:\s*row\.bidang\s*\|\|\s*master\?\.keterampilan\s*\|\|\s*master\?\.jabatan\s*\|\|\s*'Relawan Tetap'/);
  assert.match(js, /bidang:\s*row\.bidang\s*\|\|\s*master\.keterampilan\s*\|\|\s*master\.jabatan/);
});
