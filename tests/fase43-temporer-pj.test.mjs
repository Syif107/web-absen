import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync(new URL("../db/fase43_pj_temporer_kerja_bakti.sql", import.meta.url), "utf8");
const pjHtml = fs.readFileSync(new URL("../pj.html", import.meta.url), "utf8");
const pjJs = fs.readFileSync(new URL("../js/pj.js", import.meta.url), "utf8");
const riwayatHtml = fs.readFileSync(new URL("../riwayat.html", import.meta.url), "utf8");
const riwayatJs = fs.readFileSync(new URL("../js/riwayat.js", import.meta.url), "utf8");

test("fase43 membuat tabel temporer PJ terpisah + RPC PJ/admin", () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.absen_pj_temporer/i);
  assert.match(sql, /uq_absen_pj_temporer_hari/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_temporer_simpan/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_temporer_daftar/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_temporer_hapus/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pj_temporer_riwayat/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_riwayat_pj_temporer/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.pj_temporer_simpan/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_riwayat_pj_temporer/i);
});

test("pj.html/js punya tab temporer kerja bakti dan memanggil RPC temporer", () => {
  assert.match(pjHtml, /tabPjTemporer/);
  assert.match(pjHtml, /pjTabTemporer/);
  assert.match(pjHtml, /pjTemporerNama/);
  assert.match(pjHtml, /Temporer \/ Kerja Bakti/);
  assert.match(pjHtml, /js\/pj\.js\?v=11/);
  assert.match(pjJs, /pj_temporer_simpan/);
  assert.match(pjJs, /pj_temporer_daftar/);
  assert.match(pjJs, /pj_temporer_hapus/);
  assert.match(pjJs, /pj_temporer_riwayat/);
  assert.match(pjJs, /function pjSimpanTemporer/);
});

test("riwayat admin bisa memuat sumber temporer PJ", () => {
  assert.match(riwayatHtml, /filterSumber/);
  assert.match(riwayatHtml, /Temporer PJ \/ Kerja Bakti/);
  assert.match(riwayatJs, /admin_riwayat_pj_temporer/);
  assert.match(riwayatJs, /normalisasiTemporerPj/);
  assert.match(riwayatJs, /TEMPORER PJ/);
  assert.match(riwayatJs, /_sumber === 'temporer_pj'/);
});
