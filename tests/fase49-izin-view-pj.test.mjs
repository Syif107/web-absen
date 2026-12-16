import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (relativePath) => fs.readFileSync(join(root, relativePath), 'utf8');

test('fase49 memberi SELECT tabel dasar absen PJ tanpa membuka akses anon', () => {
  const sql = read('db/fase49_izin_view_absen_pj.sql');
  assert.match(sql, /GRANT SELECT ON TABLE public\.absen_pj_temporer TO authenticated;/);
  assert.match(sql, /GRANT SELECT ON public\.v_absen_pj_dashboard TO authenticated;/);
  assert.match(sql, /NOTIFY pgrst, 'reload schema';/);
  assert.doesNotMatch(sql, /TO\s+(?:anon|PUBLIC)\b/i, 'grant tidak boleh diberikan ke anon/PUBLIC');
  assert.match(sql, /absen_pj_temporer_admin_select/, 'migrasi harus menjelaskan RLS admin tetap berlaku');
});

test('view absen PJ tetap security_invoker sehingga grant tabel dasar wajib ada', () => {
  const viewSql = read('db/fase46_dashboard_pj_view.sql');
  const fase43 = read('db/fase43_pj_temporer_kerja_bakti.sql');
  assert.match(viewSql, /WITH \(security_invoker = true\)/);
  assert.match(viewSql, /FROM public\.absen_pj_temporer t/);
  assert.match(fase43, /REVOKE ALL ON TABLE public\.absen_pj_temporer FROM PUBLIC, anon, authenticated;/);
  assert.match(fase43, /CREATE POLICY absen_pj_temporer_admin_select[\s\S]*?USING \(public\.fase17_admin\(\)\);/);
});
