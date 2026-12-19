import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase51 avatar PJ membuka popup foto, bukan tautan Google Drive', () => {
    const html = read('pj.html');
    const js = read('js/pj.js');
    assert.match(html, /id="modalFoto"/);
    assert.match(html, /id="fotoModalImg"/);
    assert.match(html, /id="fotoModalNama"/);
    assert.match(html, /js\/pj\.js\?v=13/);
    assert.match(js, /function pjBukaFoto\(/);
    assert.match(js, /function pjTutupFoto\(/);
    assert.match(js, /function pjFotoBesar\(/);
    const avatar = js.match(/function pjAvatarHtml[\s\S]*?\n}/)[0];
    assert.doesNotMatch(avatar, /target="_blank"/);
    assert.doesNotMatch(avatar, /<a\s/);
    assert.match(avatar, /onclick="pjBukaFoto\(this\)"/);
});

test('fase51 klik avatar menampilkan modal dengan foto besar lalu menutupnya', () => {
    const js = read('js/pj.js');
    const potongan = js.match(/function pjEscape[\s\S]*?\nfunction renderDaftarRelawan/)[0]
        .replace(/\nfunction renderDaftarRelawan$/, '');
    const kelas = () => {
        const s = new Set(['hidden']);
        return {
            add: (k) => s.add(k),
            remove: (k) => s.delete(k),
            contains: (k) => s.has(k)
        };
    };
    const elems = {
        modalFoto: { classList: kelas() },
        fotoModalImg: { src: '', alt: '', removeAttribute(n) { if (n === 'src') this.src = ''; } },
        fotoModalNama: { textContent: '' }
    };
    const api = new Function('$pj', `${potongan}\nreturn { pjUrlFoto, pjFotoBesar, pjAvatarHtml, pjBukaFoto, pjTutupFoto };`)(
        (id) => elems[id] || null
    );

    assert.equal(
        api.pjUrlFoto('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv'),
        'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUv&sz=w240'
    );
    assert.equal(
        api.pjFotoBesar('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv'),
        'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUv&sz=w1200'
    );
    assert.equal(api.pjFotoBesar('', '/foto/budi.jpg'), '/foto/budi.jpg');

    const html = api.pjAvatarHtml('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv', 'Budi Santoso', 'w-12 h-12');
    assert.match(html, /^<button type="button"/);
    assert.match(html, /onclick="pjBukaFoto\(this\)"/);
    assert.match(html, /data-foto-besar="https:\/\/drive\.google\.com\/thumbnail\?id=1AbCdEfGhIjKlMnOpQrStUv&amp;sz=w1200"/);
    assert.doesNotMatch(html, /drive\.google\.com\/open/);

    api.pjBukaFoto({ dataset: { fotoBesar: 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUv&sz=w1200', fotoNama: 'Budi Santoso' } });
    assert.equal(elems.modalFoto.classList.contains('hidden'), false);
    assert.equal(elems.modalFoto.classList.contains('flex'), true);
    assert.equal(elems.fotoModalImg.src, 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUv&sz=w1200');
    assert.equal(elems.fotoModalNama.textContent, 'Budi Santoso');

    api.pjTutupFoto();
    assert.equal(elems.modalFoto.classList.contains('hidden'), true);
    assert.equal(elems.fotoModalImg.src, '');
});
