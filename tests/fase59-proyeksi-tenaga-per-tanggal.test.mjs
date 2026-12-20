import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

test('fase59 SQL file must exist and contain DROP FUNCTION', () => {
   const s = read('db/fase59_proyeksi_tenaga_per_tanggal.sql');
   assert.ok(s.includes('DROP FUNCTION IF EXISTS public.admin_proyeksi_tenaga_relawan()'));
});

test('fase59 SQL file must contain CREATE admin_proyeksi_tenaga_relawan', () => {
   const s = read('db/fase59_proyeksi_tenaga_per_tanggal.sql');
   assert.ok(s.includes('CREATE OR REPLACE FUNCTION public.admin_proyeksi_tenaga_relawan('));
});

test('fase59 SQL file must contain admin_proyeksi_tenaga_tanggal', () => {
   const s = read('db/fase59_proyeksi_tenaga_per_tanggal.sql');
   assert.ok(s.includes('admin_proyeksi_tenaga_tanggal'));
});

test('fase59 SQL file must contain grant authenticated', () => {
   const s = read('db/fase59_proyeksi_tenaga_per_tanggal.sql');
   assert.ok(s.includes('GRANT EXECUTE ON FUNCTION public.admin_proyeksi_tenaga_relawan(date, date, text) TO authenticated'));
});