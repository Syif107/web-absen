import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('fase52 avatar daftar pantauan dan tambah anggota memakai w-16 h-16', () => {
    const js = read('js/pj.js');
    assert.match(js, /pjAvatarHtml\(row\.foto_url, row\.nama, '(?:w-14 h-14 sm:)?w-16 (?:sm:)?h-16', row\.foto_path\)/);
    assert.match(js, /pjAvatarHtml\(r\.foto_url, r\.nama, 'w-16 h-16', r\.foto_path\)/);
    assert.doesNotMatch(js, /pjAvatarHtml\([^\n]*'w-(10|12) h-(10|12)'/);
    assert.match(js, /items-center justify-center text-2xl/);
    const css = read('css/tailwind.min.css');
    for (const kelas of ['w-16', 'h-16', 'text-2xl']) {
        assert.match(css, new RegExp(`\\.${kelas}\\{`));
    }
});
