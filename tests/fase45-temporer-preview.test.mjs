import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), "utf8");

test("fase45 menyimpan bidang/organisasi temporer dan menjaga RPC lama", () => {
  const sql = read("db/fase45_temporer_bidang_org.sql");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS bidang text/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS organisasi text/);
  assert.match(sql, /p_bidang_list text\[\] DEFAULT '\{\}'/);
  assert.match(sql, /p_org_list text\[\] DEFAULT '\{\}'/);
  assert.match(sql, /\(tanggal, sesi, lokasi_tugas, nama, bidang, organisasi, keterangan, oleh_pj\)/);
  assert.match(sql, /RETURN public\.pj_temporer_simpan\(\s*p_lokasi, p_kode, p_tanggal, p_sesi, p_nama_list,\s*'\{\}'::text\[\], '\{\}'::text\[\], p_keterangan\s*\);/);
  for (const fn of ["pj_temporer_daftar", "pj_temporer_riwayat", "admin_riwayat_pj_temporer"]) {
    assert.match(sql, new RegExp(`DROP FUNCTION IF EXISTS public\\.${fn}\\(`));
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\(`));
  }
  assert.doesNotMatch(sql, /DROP TABLE|DELETE FROM/);
});

test("pj.html memakai alur preview dua langkah seperti input.html", () => {
  const html = read("pj.html");
  for (const id of ["pjTemporerStepPaste", "pjTemporerStepReview", "pjTemporerNama", "pjTemporerSummary", "pjTemporerStagingBody", "pjTemporerSubmit"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /Pratinjau &amp; Finalisasi Data/);
  assert.match(html, /Data Preview/);
  assert.match(html, /Kembali Edit Teks/);
  assert.match(html, /Simpan Permanen ke Database/);
  assert.match(html, /Nama Personel[\s\S]*Bidang \/ Jabatan[\s\S]*Asal Organisasi[\s\S]*Status[\s\S]*Hapus/);
  assert.match(html, /placeholder="Paste data absensi \(Excel \/ WA\) di sini\.\.\."/);
  assert.match(html, /js\/pj\.js\?v=21/);
});

test("js/pj.js memanggil RPC 8 argumen dan punya smart parser", () => {
  const js = read("js/pj.js");
  for (const fn of ["pjTemporerPreview", "pjTemporerSubmit", "pjTemporerKembaliEdit", "pjTempKlasifikasiWA", "pjTempEkstrakBaris", "pjTempRenderStaging"]) {
    assert.match(js, new RegExp(`function ${fn}\\(`));
  }
  assert.match(js, /p_nama_list: namaList[\s\S]*p_bidang_list: bidangList[\s\S]*p_org_list: orgList/);
  assert.match(js, /function pjSimpanTemporer/);
});

test("parser temporer PJ melewati meta WA dan memisahkan nama/bidang/organisasi", () => {
  const js = read("js/pj.js");
  const potongan = js.match(/const PJ_TEMP_JABATAN = new Set\(\[[\s\S]*?\nasync function pjTempMuatMaster/)[0]
    .replace(/async function pjTempMuatMaster\s*$/, "");
  const api = new Function(`${potongan}\nreturn { pjTempKlasifikasiWA, pjTempEkstrakBaris, pjTempNorm };`);

  const yangDipakai = api();
  assert.deepEqual(yangDipakai.pjTempKlasifikasiWA("ATAS BERKAT melimpah"), { tipe: "skip" });
  assert.deepEqual(yangDipakai.pjTempKlasifikasiWA("*ABSENSI (Masjid Raya)*"), { tipe: "skip" });
  assert.deepEqual(yangDipakai.pjTempKlasifikasiWA("Hari : Senin, 16 Desember 2026"), { tipe: "skip" });
  assert.deepEqual(yangDipakai.pjTempKlasifikasiWA("Nama PJ : Ustadz Ahmad"), { tipe: "skip" });
  assert.deepEqual(yangDipakai.pjTempKlasifikasiWA("Waktu : Siang"), { tipe: "sesi", sesi: "Pagi" });
  assert.deepEqual(yangDipakai.pjTempKlasifikasiWA("Waktu : Malam"), { tipe: "sesi", sesi: "Malam" });

  const orgs = new Set(["YAYASAN TASHAWWUF"]);
  const bidangs = new Set(["HELPER", "KOORDINATOR"]);
  const baris = yangDipakai.pjTempEkstrakBaris("1. pak ahmad\tHelper\tYayasan Tashawwuf", orgs, bidangs);
  assert.equal(baris.nama, "AHMAD");
  assert.equal(baris.bidang, "Helper");
  assert.equal(baris.org, "Yayasan Tashawwuf");

  const satuKolom = yangDipakai.pjTempEkstrakBaris("Siti Koordinator", orgs, bidangs);
  assert.equal(satuKolom.nama, "SITI");
  assert.equal(satuKolom.bidang, "Koordinator");

  const kurung = yangDipakai.pjTempEkstrakBaris("Budi (Gotong Royong)", orgs, bidangs);
  assert.equal(kurung.nama, "BUDI");
  assert.equal(kurung.org, "Gotong Royong");
});

test("fallback lokal memakai RPC 6 argumen saat Fase45 belum terpasang", () => {
  const js = read("js/pj.js");
  assert.match(js, /DB belum terpasang Fase45/);
  assert.match(js, /rpcBelumAda = \/does not exist\|not found\|schema cache\|PGRST\|404\|pj_temporer_simpan\\\(\/i/);
  assert.match(js, /p_keterangan: \[ketAsli, rincian\]\.filter\(Boolean\)\.join\('\\n'\)/);
  assert.match(js, /disimpan lewat RPC lama/);
});
