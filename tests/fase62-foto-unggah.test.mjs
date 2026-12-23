import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const app = readFileSync(join(root, 'deploy/foto-service/app.py'), 'utf8');
const readme = readFileSync(join(root, 'deploy/foto-service/README.md'), 'utf8');

test('fase62 foto service punya endpoint unggah dengan validasi kode zona', () => {
    assert.match(app, /@app\.post\("\/foto\/unggah"\)/);
    assert.match(app, /def foto_unggah\(\):/);
    assert.match(app, /def zona_sah\(kode\):/);
    assert.match(app, /requests\.post\(\s*\n\s*f"\{REST_URL\}\/rpc\/zona_masuk"/);
    assert.match(app, /"Authorization": f"Bearer \{ANON_KEY\}"/);
    assert.match(app, /nilai\.get\("ok"\) is True/);
    assert.match(app, /return jsonify\(\{"message": "Kode akses zona tidak dikenali"\}\), 403/);
});

test('fase62 foto service memeriksa magic bytes, ukuran, dan nama acak', () => {
    assert.match(app, /def jenis_gambar\(data\):/);
    assert.match(app, /b"\\x89PNG\\r\\n\\x1a\\n"/);
    assert.match(app, /b"\\xff\\xd8\\xff"/);
    assert.match(app, /b"RIFF" and data\[8:12\] == b"WEBP"/);
    assert.match(app, /FOTO_UNGGAH_MAKS = 12 \* 1024 \* 1024/);
    assert.match(app, /berkas\.read\(FOTO_UNGGAH_MAKS \+ 1\)/);
    assert.match(app, /uuid\.uuid4\(\)\.hex\[:16\] \+ ekst/);
    assert.match(app, /return jsonify\(\{"path": "\/foto\/" \+ nama, "zona": hasil_zona\.get\("zona"\)\}\)/);
    assert.doesNotMatch(app, /request\.files\["file"\]\.filename/);
});

test('fase62 foto service tidak membuka tulis publik atau memakai service role', () => {
    assert.doesNotMatch(app, /SERVICE_ROLE_KEY/);
    assert.doesNotMatch(app, /@app\.route\("\/foto\/unggah"/);
    assert.match(app, /NAMA_AMAN\.match\(nama\)/);
    assert.match(readme, /POST \/foto\/unggah/);
    assert.match(readme, /docker compose up -d --build foto caddy/);
});
