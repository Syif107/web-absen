import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase53 RPC zona mengembalikan foto, sisa hari, dan bisa mengosongkan masa kerja', () => {
    const sql = read('db/fase53_zona_foto_masa_kerja.sql');
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.zona_daftar_relawan\(text, text\);/);
    assert.match(sql, /foto_url\s+text/);
    assert.match(sql, /foto_path\s+text/);
    assert.match(sql, /sisa_hari\s+integer/);
    assert.match(sql, /mk\.tgl_selesai - v_tgl/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.zona_hapus_masa_kerja\(/);
    assert.match(sql, /DELETE FROM public\.relawan_masa_kerja/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.zona_daftar_relawan\(text, text\)\s+TO anon, authenticated/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.zona_hapus_masa_kerja\(text, text\)\s+TO anon, authenticated/);
});

test('zona.html punya modal foto dan tombol kosongkan masa kerja', () => {
    const html = read('zona.html');
    const js = read('js/zona.js');
    for (const id of ['modalFoto', 'fotoModalImg', 'fotoModalNama']) {
        assert.match(html, new RegExp(`id="${id}"`));
    }
    assert.match(html, /js\/zona\.js\?v=2/);
    assert.match(js, /'zona_hapus_masa_kerja'/);
    for (const fn of ['zonaAvatarHtml', 'zonaBukaFoto', 'zonaTutupFoto', 'zonaKosongkanMasaKerja', 'labelSisaMasaKerja']) {
        assert.match(js, new RegExp(`function ${fn}\\(`));
    }
    assert.doesNotMatch(js, /supabaseFetch\(/);
});

test('label sisa masa kerja, avatar zona, dan popup foto bekerja', () => {
    const js = read('js/zona.js');
    const potongan = js.match(/function zEsc[\s\S]*?\nfunction renderDaftar/)[0]
        .replace(/\nfunction renderDaftar$/, '');
    const kelas = () => {
        const s = new Set(['hidden']);
        return { add: (k) => s.add(k), remove: (k) => s.delete(k), contains: (k) => s.has(k) };
    };
    const elems = {
        modalFoto: { classList: kelas() },
        fotoModalImg: { src: '', alt: '', removeAttribute(n) { if (n === 'src') this.src = ''; } },
        fotoModalNama: { textContent: '' }
    };
    const api = new Function('$z', `${potongan}\nreturn { zonaUrlFoto, zonaAvatarHtml, zonaBukaFoto, zonaTutupFoto, labelSisaMasaKerja };`)(
        (id) => elems[id] || null
    );

    assert.equal(api.labelSisaMasaKerja({ status_masa_kerja: 'belum' }), 'Masa kerja belum diisi');
    assert.equal(api.labelSisaMasaKerja({ status_masa_kerja: 'aktif', sisa_hari: 12 }), 'Sisa 12 hari lagi');
    assert.equal(api.labelSisaMasaKerja({ status_masa_kerja: 'aktif', sisa_hari: 0 }), 'Berakhir hari ini');
    assert.equal(api.labelSisaMasaKerja({ status_masa_kerja: 'akan_datang', tgl_mulai: '2026-12-20' }), 'Belum mulai (jadwal 2026-12-20)');
    assert.equal(api.labelSisaMasaKerja({ status_masa_kerja: 'berakhir', sisa_hari: -3 }), 'Masa kerja sudah berakhir');

    const html = api.zonaAvatarHtml('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv', 'Budi', 'w-16 h-16');
    assert.match(html, /^<button type="button"/);
    assert.match(html, /onclick="zonaBukaFoto\(this\)"/);
    assert.match(html, /sz=w1200/);
    assert.doesNotMatch(html, /target="_blank"/);

    api.zonaBukaFoto({ dataset: { fotoBesar: 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUv&sz=w1200', fotoNama: 'Budi' } });
    assert.equal(elems.modalFoto.classList.contains('hidden'), false);
    assert.equal(elems.modalFoto.classList.contains('flex'), true);
    assert.equal(elems.fotoModalNama.textContent, 'Budi');
    api.zonaTutupFoto();
    assert.equal(elems.modalFoto.classList.contains('hidden'), true);
    assert.equal(elems.fotoModalImg.src, '');
});

test('zonaKosongkanMasaKerja menghapus data dan mengembalikan baris ke belum diisi', async () => {
    const js = read('js/zona.js');
    const potongan = js.match(/async function zonaKosongkanMasaKerja[\s\S]*?\n}/)[0];
    const panggilan = [];
    const input = { 'mulai-111': { value: '2026-12-01' }, 'selesai-111': { value: '2026-12-31' } };
    let kartuHasil = null, penghitungDipanggil = 0, toast = null;
    const stateZona = { kode: 'kode123', daftar: [{ nip: '111', nama: 'Budi', status_masa_kerja: 'aktif', sisa_hari: 14, tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-31' }] };
    const fn = new Function('$z', 'zonaRpc', 'stateZona', 'perbaruiKartu', 'perbaruiPenghitung', 'zToast', 'confirm', `
        ${potongan}
        return zonaKosongkanMasaKerja;
    `)(
        (id) => input[id] || null,
        async (nama, params) => { panggilan.push({ nama, params }); return { ok: true, status: 'belum' }; },
        stateZona,
        (nip, hasil) => { kartuHasil = { nip, hasil }; },
        () => { penghitungDipanggil++; },
        (pesan, jenis) => { toast = { pesan, jenis }; },
        () => true
    );

    await fn('111');
    assert.equal(panggilan[0].nama, 'zona_hapus_masa_kerja');
    assert.deepEqual(panggilan[0].params, { p_kode: 'kode123', p_nip: '111' });
    assert.equal(stateZona.daftar[0].status_masa_kerja, 'belum');
    assert.equal(stateZona.daftar[0].tgl_mulai, null);
    assert.equal(stateZona.daftar[0].sisa_hari, null);
    assert.equal(input['mulai-111'].value, '');
    assert.equal(input['selesai-111'].value, '');
    assert.equal(kartuHasil.nip, '111');
    assert.equal(penghitungDipanggil, 1);
    assert.equal(toast.jenis, 'sukses');
});
