#!/usr/bin/env node
// Muat setiap halaman di Node VM: skrip eksternal + <script> inline dijalankan
// BERURUTAN dalam satu context global, dengan DOM stub.
// Menangkap: SyntaxError per file, ReferenceError untuk global yang tidak ada
// karena skrip sebelumnya batal, TypeError saat top-level menyentuh DOM.
// Batasan: hanya top-level + inline. Kode di dalam DOMContentLoaded tidak jalan,
// jadi ini membuktikan urutan skrip dan tabrakan nama, BUKAN render visual.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const baca = (p) => readFileSync(join(ROOT, p), 'utf8');

function elemen() {
  const dasar = {
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    style: {}, dataset: {}, options: [], children: [], files: [],
    value: '', textContent: '', innerHTML: '', checked: false, open: false,
    appendChild() {}, append() {}, removeChild() {}, remove() {},
    setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    addEventListener() {}, removeEventListener() {},
    focus() {}, blur() {}, click() {},
    closest: () => null,
    querySelector: () => null, querySelectorAll: () => [],
    insertAdjacentHTML() {}, reset() {}, submit() {},
  };
  return new Proxy(dasar, {
    get: (t, p) => (p in t ? t[p] : undefined),
    set: (t, p, v) => ((t[p] = v), true),
  });
}

const hasil = [];

for (const file of readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort()) {
  const html = baca(file);
  const idAda = new Set([...html.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]));
  const simpanan = new Map();
  const sesi = new Map();

  const ctx = vm.createContext({
    document: {
      getElementById: (id) => (idAda.has(id) ? elemen() : null),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => elemen(),
      addEventListener() {}, removeEventListener() {},
      body: elemen(), head: elemen(), documentElement: elemen(),
      readyState: 'loading', cookie: '', title: '',
    },
    localStorage: {
      getItem: (k) => (simpanan.has(k) ? simpanan.get(k) : null),
      setItem: (k, v) => simpanan.set(k, String(v)),
      removeItem: (k) => simpanan.delete(k),
      clear: () => simpanan.clear(),
    },
    sessionStorage: {
      getItem: (k) => (sesi.has(k) ? sesi.get(k) : null),
      setItem: (k, v) => sesi.set(k, String(v)),
      removeItem: (k) => sesi.delete(k),
      clear: () => sesi.clear(),
    },
    // JANGAN beri kunci serviceWorker: `'serviceWorker' in navigator` harus false
    // supaya js/app.js melewati pendaftaran service worker.
    navigator: { userAgent: 'audit', language: 'id' },
    location: {
      href: 'http://audit/', pathname: '/' + file, search: '', hash: '',
      replace() {}, assign() {}, reload() {},
    },
    history: { replaceState() {}, pushState() {} },
    CustomEvent: class CustomEvent {
      constructor(type, opsi = {}) { this.type = type; this.detail = opsi.detail; }
    },
    Event: class Event { constructor(type) { this.type = type; } },
    KeyboardEvent: class KeyboardEvent { constructor(type, opsi = {}) { Object.assign(this, opsi); this.type = type; } },
    MutationObserver: class MutationObserver {
      constructor() {}
      observe() {} disconnect() {} takeRecords() { return []; }
    },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    // js/theme.js memanggil window.dispatchEvent(new CustomEvent(...)) pada top-level.
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
    fetch: () => Promise.reject(new Error('audit: fetch dimatikan')),
    setTimeout, clearTimeout, setInterval, clearInterval,
    alert() {}, confirm: () => false, prompt: () => null,
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    Chart: Object.assign(function () { return {}; }, {
      defaults: {
        font: {}, color: '', borderColor: '',
        scale: { grid: {}, ticks: {} },
        plugins: { legend: { labels: {} }, tooltip: {} },
      },
    }),
    XLSX: { utils: {}, read() {}, write() {}, writeFile() {} },
    Blob: function () {},
    URL: { createObjectURL: () => 'blob:audit', revokeObjectURL() {} },
  });
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;

  const galat = [];
  const jalankan = (kode, label) => {
    try {
      vm.runInContext(kode, ctx, { filename: label });
    } catch (err) {
      galat.push(`${label}: ${err.name}: ${String(err.message).split('\n')[0]}`);
    }
  };

  for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = (m[1].match(/src=["'](js\/[^"']+)["']/) || [])[1];
    if (src) {
      const path = src.split('?')[0];
      jalankan(baca(path), path);
    } else if (m[2].trim()) {
      jalankan(m[2], `${file} <inline>`);
    }
  }

  hasil.push({ file, galat });
}

let gagal = 0;
for (const h of hasil) {
  if (!h.galat.length) continue;
  gagal++;
  console.log(`\n[GAGAL] ${h.file}`);
  for (const g of h.galat) console.log(`        ${g}`);
}
console.log(`\n${hasil.length} halaman dimuat, ${gagal} halaman error.`);
process.exit(gagal > 0 ? 1 : 0);
