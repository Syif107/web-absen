import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// ---------- Helper: ekstrak chunk JS dari function mulai hingga sebelum function selesai ----------
const ambilChunk = (js, mulai, selesai) => {
    const cocok = js.match(new RegExp(`function ${mulai}[\\s\\S]*?function ${selesai}`));
    assert.ok(cocok, `tidak menemukan chunk dari function ${mulai} hingga function ${selesai}`);
    return cocok[0].split(`function ${selesai}`)[0].replace(/\basync\s*$/, '').trimEnd();
};

const kelasMock = () => {
    const s = new Set(['hidden']);
    return {
        add: (k) => s.add(k),
        remove: (k) => s.delete(k),
        contains: (k) => s.has(k),
    };
};

const buatElems = () => ({
    modalTambah: { classList: kelasMock() },
    modalEditRelawan: { classList: kelasMock() },
    cariRelawan: { value: '', focus: () => {} },
    pilihSemuaRelawan: { checked: false },
    cariRelawanKosong: { classList: kelasMock(), textContent: '' },
    hasilCariRelawan: { innerHTML: '' },
    jumlahRelawanDipilih: { textContent: '' },
    btnTambahRombongan: { disabled: false },
    modalFoto: { classList: kelasMock() },
    fotoModalImg: { src: '', alt: '', removeAttribute(n) { if (n === 'src') this.src = ''; } },
    fotoModalNama: { textContent: '' },
});

const pjEscape = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

test('struktur div pj.html seimbang agar semua modal tetap menjadi anak body', () => {
    const html = read('pj.html');
    const pembuka = html.match(/<div\b/g) || [];
    const penutup = html.match(/<\/div>/g) || [];
    assert.equal(pembuka.length, penutup.length, 'jumlah tag <div> pembuka dan penutup harus sama');
});

// ---------- Tes 1: pjAvatarHtml selalu balik <button> dengan onclick ----------
test('fase53 avatar PJ selalu render <button onclick="pjBukaFoto(this)"> meski foto kosong', () => {
    const js = read('js/pj.js');
    const potongan = ambilChunk(js, 'pjEscape', 'renderDaftarRelawan');
    const api = new Function('$pj', `${potongan}\nreturn { pjUrlFoto, pjFotoBesar, pjAvatarHtml };`)(
        () => null
    );

    const htmlKosong = api.pjAvatarHtml('', 'Budi Santoso', 'w-16 h-16', '');
    assert.match(htmlKosong, /^<button type="button"/, 'harus balik <button> bukan <div> fallback');
    assert.match(htmlKosong, new RegExp('onclick="pjBukaFoto\\(this\\)"'), 'harus punya onclick pjBukaFoto(this)');
    assert.match(htmlKosong, /data-foto-besar="/, 'harus punya data-foto-besar');
    assert.match(htmlKosong, /data-foto-nama="Budi Santoso"/, 'harus punya data-foto-nama');

    const htmlDenganFoto = api.pjAvatarHtml('https://drive.google.com/open?id=ABC123', 'Budi Santoso', 'w-16 h-16', '');
    assert.match(htmlDenganFoto, /^<button type="button"/);
    assert.match(htmlDenganFoto, new RegExp('onclick="pjBukaFoto\\(this\\)"'));
    assert.match(htmlDenganFoto, /data-foto-besar="https:\/\//);
});

// ---------- Tes 2: pjBukaFoto buka modal meski fotoBesar kosong ----------
test('fase54 pjBukaFoto buka modal dengan placeholder saat fotoBesar kosong', () => {
    const js = read('js/pj.js');
    const potongan = ambilChunk(js, 'pjEscape', 'renderDaftarRelawan');
    const elems = buatElems();
    const api = new Function('$pj', `${potongan}\nreturn { pjBukaFoto, pjTutupFoto };`)(
        (id) => elems[id] || null
    );

    // Tanpa foto sama sekali
    api.pjBukaFoto({ dataset: { fotoBesar: '', fotoNama: 'Budi Santoso' } });
    assert.equal(elems.modalFoto.classList.contains('hidden'), false, 'modalFoto harus tidak hidden');
    assert.equal(elems.modalFoto.classList.contains('flex'), true, 'modalFoto harus punya class flex');
    assert.equal(elems.fotoModalNama.textContent, 'Budi Santoso', 'nama relawan harus ditampilkan');

    api.pjTutupFoto();
    assert.equal(elems.modalFoto.classList.contains('hidden'), true, 'modalFoto harus hidden setelah tutup');
});

// ---------- Tes 3: bukaModalTambah buka modalTambah ----------
test('fase55 bukaModalTambah hilangkan hidden dan tambah flex pada modalTambah', () => {
    const js = read('js/pj.js');
    const potongan = ambilChunk(js, 'tutupModalEditRelawan', 'cariRelawan');
    const elems = buatElems();
    let toastPesan = null;
    let toastJenis = null;
    const statePj = { relawanDipilih: new Set(), hasilCari: [] };

    const api = new Function(
        '$pj', 'statePj', 'pjToast', 'pjEscape', 'pjRpc', 'cariRelawan',
        `${potongan}\nreturn { bukaModalTambah, tutupModalTambah, perbaruiRingkasanPilihan };`
    )(
        (id) => elems[id] || null,
        statePj,
        (pesan, jenis) => { toastPesan = pesan; toastJenis = jenis; },
        pjEscape,
        async () => [],  // pjRpc mock
        async () => {}   // cariRelawan mock
    );

    api.bukaModalTambah();
    assert.equal(elems.modalTambah.classList.contains('hidden'), false, 'modalTambah harus tidak hidden');
    assert.equal(elems.modalTambah.classList.contains('flex'), true, 'modalTambah harus punya class flex');
    assert.equal(toastPesan, null, 'tidak boleh tampilkan toast error');
    assert.equal(toastJenis, null, 'tidak boleh tampilkan toast error');
    assert.equal(statePj.hasilCari.length, 0, 'hasilCari harus direset');
    assert.equal(statePj.relawanDipilih.size, 0, 'relawanDipilih harus dikosongkan');

    api.tutupModalTambah();
    assert.equal(elems.modalTambah.classList.contains('hidden'), true, 'modalTambah harus hidden setelah tutup');
    assert.equal(elems.modalTambah.classList.contains('flex'), false, 'flex harus dihapus setelah tutup');
});
