import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// Dua skrip klasik yang dimuat satu halaman tidak boleh sama-sama mendeklarasikan
// nama top-level const/let: deklarasi kedua melempar SyntaxError dan seluruh file
// itu batal dieksekusi (bukan sekadar menimpa seperti `function`). Contoh nyata:
// dashboard-gabungan.html memuat absen-tetap.js + absen-temporer.js, keduanya
// memakai `const SESI_TETAP`, sehingga stateTemporer tidak pernah terdefinisi.
test('skrip yang dimuat satu halaman tidak bertabrakan deklarasi top-level', () => {
  const POLA_FN = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
  const POLA_VAR = /^(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm;
  const deklarasi = (src) => {
    const hasil = [];
    for (const m of src.matchAll(POLA_FN)) hasil.push({ nama: m[1], jenis: 'function' });
    for (const m of src.matchAll(POLA_VAR)) hasil.push({ nama: m[2], jenis: m[1] });
    return hasil;
  };

  for (const file of readdirSync(root).filter((f) => f.endsWith('.html'))) {
    const html = read(file);
    const skrip = [...html.matchAll(/<script[^>]+src=["'](js\/[^"']+)["']/g)]
      .map((m) => m[1].split('?')[0]);
    const pemilik = new Map();
    for (const s of skrip) {
      for (const d of deklarasi(read(s))) {
        if (!pemilik.has(d.nama)) pemilik.set(d.nama, []);
        pemilik.get(d.nama).push({ file: s, jenis: d.jenis });
      }
    }
    for (const [nama, daftar] of pemilik) {
      if (daftar.length < 2) continue;
      const mematikan = daftar.some((d) => d.jenis === 'let' || d.jenis === 'const');
      assert.ok(
        !mematikan,
        `${file}: "${nama}" dideklarasikan di ` +
          daftar.map((d) => `${d.file} (${d.jenis})`).join(' + ')
      );
    }
  }
});

test('absen-temporer.js memakai nama konstanta sesinya sendiri', () => {
  const src = read('js/absen-temporer.js');
  assert.match(src, /const SESI_TEMPORER = 'Pagi'/);
  assert.doesNotMatch(src, /^const SESI_TETAP/m);
  assert.doesNotMatch(src, /SESI_TETAP/);
});

test('halaman pemilik absen-temporer.js memakai penanda versi', () => {
  assert.match(read('absen-temporer.html'), /js\/absen-temporer\.js\?v=2/, 'absen-temporer.html belum v=2');
  for (const file of ['dashboard-temporer.html', 'dashboard-gabungan.html']) {
    const html = read(file);
    assert.match(html, /http-equiv="refresh"/, `${file} harus mengalihkan ke dashboard terpadu`);
    assert.match(html, /index\.html\?status=/, `${file} harus mengarah ke index.html?status=`);
    assert.doesNotMatch(html, /js\/absen-temporer\.js/, `${file} tidak boleh lagi memuat skrip absen temporer`);
  }
});

// js/master.js membaca dua id ini tanpa optional chaining dan tanpa guard:
//   perbaruiRingkasanDuplikat()  -> ringkasanMasterDuplikat
//   isiFormIdentitasEdit()       -> editIdentitasFields (details.open)
// Kalau id-nya tidak ada di halaman, guard `if (blok)` membuat kodenya diam saja:
// angka duplikat tidak pernah tampil dan blok identitas tidak pernah auto-terbuka.
test('master.html menyediakan id yang dibaca js/master.js tanpa guard', () => {
  const html = read('master.html');
  const js = read('js/master.js');
  for (const id of ['ringkasanMasterDuplikat', 'editIdentitasFields']) {
    assert.match(js, new RegExp(`getElementById\\('${id}'\\)`), `${id} tidak dibaca js/master.js`);
    assert.match(html, new RegExp(`id="${id}"`), `${id} tidak ada di master.html`);
  }
});

// callSupabaseRpc mengembalikan {status:'error'} tanpa melempar exception, jadi RPC yang
// namanya tidak pernah dibuat di db/ tampil sebagai "tidak terjadi apa-apa" bagi user.
// Pernah terjadi: kelola_relawan_penugasan dipanggil js/master.js padahal tidak ada di db/
// maupun di database produksi (404 PGRST202), dan admin melihat toast "migrasi belum
// dijalankan" disusul toast sukses.
test('setiap RPC yang dipanggil js/*.js ada di db/*.sql', () => {
  const terdefinisi = new Set();
  for (const file of readdirSync(join(root, 'db')).filter((f) => f.endsWith('.sql'))) {
    for (const m of read(`db/${file}`).matchAll(/FUNCTION\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi)) {
      terdefinisi.add(m[1]);
    }
  }
  const hilang = [];
  for (const file of readdirSync(join(root, 'js')).filter((f) => f.endsWith('.js'))) {
    read(`js/${file}`).split('\n').forEach((baris, i) => {
      for (const m of baris.matchAll(/callSupabaseRpc\(\s*['"]([a-z0-9_]+)['"]/g)) {
        if (!terdefinisi.has(m[1])) hilang.push(`js/${file}:${i + 1} -> ${m[1]}`);
      }
    });
  }
  assert.deepEqual(hilang, [], `RPC tanpa definisi di db/: ${hilang.join(', ')}`);
});
