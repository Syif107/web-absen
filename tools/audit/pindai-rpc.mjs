#!/usr/bin/env node
// Bandingkan RPC yang dipanggil js/*.js dengan FUNCTION yang ada di db/*.sql.
// RPC yang dipanggil tapi tidak pernah dibuat akan gagal senyap: callSupabaseRpc
// mengembalikan {status:'error'} tanpa melempar exception.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const baca = (p) => readFileSync(join(ROOT, p), 'utf8');

const pemanggil = new Map();
for (const f of readdirSync(join(ROOT, 'js')).filter((n) => n.endsWith('.js'))) {
  baca(`js/${f}`).split('\n').forEach((baris, i) => {
    for (const m of baris.matchAll(/callSupabaseRpc\(\s*["']([a-z0-9_]+)["']/g)) {
      if (!pemanggil.has(m[1])) pemanggil.set(m[1], []);
      pemanggil.get(m[1]).push(`js/${f}:${i + 1}`);
    }
  });
}

const terdefinisi = new Set();
for (const f of readdirSync(join(ROOT, 'db')).filter((n) => n.endsWith('.sql'))) {
  for (const m of baca(`db/${f}`).matchAll(/FUNCTION\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi)) {
    terdefinisi.add(m[1]);
  }
}

let gagal = 0;
console.log(`RPC dipanggil JS: ${pemanggil.size} | RPC di db/: ${terdefinisi.size}`);
for (const [nama, lokasi] of [...pemanggil].sort()) {
  if (terdefinisi.has(nama)) continue;
  gagal++;
  console.log(`\n[FATAL] RPC "${nama}" dipanggil tapi tidak ada di db/\n        ${lokasi.join(', ')}`);
}
console.log(`\n${gagal} RPC tanpa definisi.`);
process.exit(gagal > 0 ? 1 : 0);
