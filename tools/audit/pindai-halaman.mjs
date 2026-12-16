#!/usr/bin/env node
// Pindai setiap halaman HTML:
//  A. bentrok deklarasi top-level antar skrip klasik yang dimuat bersamaan
//     (const/let + nama sama => SyntaxError, seluruh file kedua batal)
//  B. getElementById yang tidak ada di halaman dan tidak dibuat dinamis
// Batasan yang disengaja: regex top-level (kolom 0), bukan parser JS penuh.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const baca = (p) => readFileSync(join(ROOT, p), 'utf8');
const halaman = readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();

const POLA_FN = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
const POLA_VAR = /^(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm;

function deklarasi(src) {
  const hasil = [];
  for (const m of src.matchAll(POLA_FN)) hasil.push({ nama: m[1], jenis: 'function' });
  for (const m of src.matchAll(POLA_VAR)) hasil.push({ nama: m[2], jenis: m[1] });
  return hasil;
}

let fatal = 0;
const baris = [];

for (const file of halaman) {
  const html = baca(file);
  const skrip = [...html.matchAll(/<script[^>]+src=["'](js\/[^"']+)["']/g)]
    .map((m) => m[1].split('?')[0]);

  const isi = new Map(skrip.map((s) => [s, baca(s)]));

  // A. bentrok deklarasi top-level
  const pemilik = new Map();
  for (const [s, src] of isi) {
    for (const d of deklarasi(src)) {
      if (!pemilik.has(d.nama)) pemilik.set(d.nama, []);
      pemilik.get(d.nama).push({ file: s, jenis: d.jenis });
    }
  }
  for (const [nama, daftar] of pemilik) {
    if (daftar.length < 2) continue;
    const mematikan = daftar.some((d) => d.jenis === 'let' || d.jenis === 'const');
    if (!mematikan) continue;
    fatal++;
    baris.push(`[FATAL] ${file}\n        deklarasi ganda "${nama}": ` +
      daftar.map((d) => `${d.file} (${d.jenis})`).join(' + ') +
      ' -> SyntaxError, skrip terakhir tidak dieksekusi');
  }

  // B. id diminta tapi tidak ada / tidak dibuat dinamis
  const idHtml = new Set([...html.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]));
  const dibuat = new Set();
  const diminta = new Map();
  for (const [s, src] of isi) {
    for (const m of src.matchAll(/\.id\s*=\s*["']([^"']+)["']/g)) dibuat.add(m[1]);
    for (const m of src.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)) {
      if (!diminta.has(m[1])) diminta.set(m[1], new Set());
      diminta.get(m[1]).add(s);
    }
  }
  const hilang = [...diminta].filter(([id]) => !idHtml.has(id) && !dibuat.has(id));
  if (hilang.length) {
    baris.push(`[CEK]   ${file}\n        id tidak ada di halaman: ` +
      hilang.map(([id, asal]) => `${id} (${[...asal].join(',')})`).join('; '));
  }
}

console.log(baris.join('\n'));
console.log(`\n${halaman.length} halaman dipindai, ${fatal} masalah fatal.`);
process.exit(fatal > 0 ? 1 : 0);
