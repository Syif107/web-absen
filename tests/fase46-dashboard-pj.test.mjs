import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), "utf8");

test("fase46 membuat view jembatan absen PJ untuk dashboard", () => {
  const sql = read("db/fase46_dashboard_pj_view.sql");
  assert.match(sql, /CREATE OR REPLACE VIEW public\.v_absen_pj_dashboard/);
  assert.match(sql, /WITH \(security_invoker = true\)/);
  assert.match(sql, /FROM public\.absen_relawan_tetap a/);
  assert.match(sql, /WHERE a\.status = 'hadir'/);
  assert.match(sql, /FROM public\.absen_pj_temporer t/);
  assert.match(sql, /'tetap'::text AS kategori/);
  assert.match(sql, /'temporer'::text AS kategori/);
  assert.match(sql, /GRANT SELECT ON public\.v_absen_pj_dashboard TO authenticated/);
});

test("dashboard menggabungkan absen PJ tetap/temporer ke KPI dan rekap", () => {
  const js = read("js/dashboard.js");
  assert.match(js, /v_absen_pj_dashboard\?select=tanggal,sesi,lokasi,nip,nama,bidang,organisasi,kategori/);
  assert.match(js, /async function muatLogPjBulanDashboard/);
  assert.match(js, /function barisAbsenPj/);
  assert.match(js, /const tambahan = pj\.filter\(r => !dilihat\.has\(kunciBarisAbsen\(r\)\)\)/);
  assert.match(js, /row\.tanggal === currentTodayStr && \(nipReguler\.has\(row\.nip\) \|\| barisAbsenPj\(row\)\)/);
  assert.match(js, /globalLogData = logTerpilih\.filter\(row => nipReguler\.has\(row\.nip\) \|\| barisAbsenPj\(row\)\)/);
  assert.match(js, /v_absen_pj_dashboard\?select=nama,sesi,lokasi,organisasi/);
});

test("riwayat admin memakai bidang/organisasi dari baris temporer PJ", () => {
  const js = read("js/riwayat.js");
  assert.match(js, /organisasi: row\.organisasi \|\| 'Temporer \/ Kerja Bakti'/);
  assert.match(js, /bidang: row\.bidang \|\| row\.keterangan \|\| ''/);
});
