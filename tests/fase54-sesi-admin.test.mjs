import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const now = () => Math.floor(Date.now() / 1000);
const jwt = (exp, sub = 'u1') => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
    return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub, exp })}.x`;
};
const storage = () => {
    const isi = new Map();
    return {
        getItem: (k) => (isi.has(k) ? isi.get(k) : null),
        setItem: (k, v) => isi.set(k, String(v)),
        removeItem: (k) => isi.delete(k)
    };
};
const respons = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
});
function konteks({ tokenAwal = null, refreshAwal = null, aktifAwal = null, fetchImpl } = {}) {
    const session = storage();
    const local = storage();
    if (tokenAwal) session.setItem('relawan_token', tokenAwal);
    if (refreshAwal) session.setItem('relawan_refresh_token', refreshAwal);
    if (aktifAwal != null) session.setItem('relawan_terakhir_aktif', String(aktifAwal));
    const panggilan = [];
    const fetch = async (url, opts = {}) => {
        panggilan.push({ url, opts });
        return fetchImpl(url, opts);
    };
    const ctx = {
        console, JSON, Number, String, Object, Array, Promise, Math,
        Date, encodeURIComponent, decodeURIComponent, atob, btoa,
        setTimeout, clearTimeout, setInterval, clearInterval,
        window: { location: { pathname: '/index.html', replace() {} }, addEventListener() {} },
        sessionStorage: session,
        localStorage: local,
        fetch
    };
    vm.createContext(ctx);
    vm.runInContext(read('js/supabase-config.js'), ctx);
    return { ctx, session, local, panggilan };
}

test('fase54 kontrak refresh token dan versi aset', () => {
    const config = read('js/supabase-config.js');
    const app = read('js/app.js');
    assert.match(config, /RELAWAN_REFRESH_KEY/);
    assert.match(config, /grant_type=refresh_token/);
    assert.match(config, /function segarkanSesi\(/);
    assert.match(config, /function pastikanSesiSiap\(/);
    assert.match(config, /function mulaiPenjagaSesi\(/);
    assert.match(config, /SESI_IDLE_MS\s*=\s*8 \* 60 \* 60 \* 1000/);
    assert.match(config, /simpanTokenRelawan\(data\.access_token, data\.refresh_token/);
    assert.doesNotMatch(config, /localStorage\.setItem\(RELAWAN_REFRESH_KEY/);
    assert.match(app, /mulaiPenjagaSesi\(\)/);
    for (const nama of readdirSync(root).filter((f) => f.endsWith('.html'))) {
        const html = read(nama);
        if (html.includes('js/supabase-config.js')) {
            assert.match(html, /js\/supabase-config\.js\?v=42/, `${nama} harus memuat config v42`);
        }
        if (html.includes('js/app.js')) {
            assert.match(html, /js\/app\.js\?v=45/, `${nama} harus memuat app v45`);
        }
    }
});

test('fase54 login menyimpan access token, refresh token, dan waktu aktivitas', async () => {
    const exp = now() + 3600;
    const { ctx, session, panggilan } = konteks({
        fetchImpl: async () => respons(200, {
            access_token: jwt(exp), refresh_token: 'r1', expires_in: 3600
        })
    });
    await vm.runInContext(`supabaseLogin('admin@example.com', 'rahasia')`, ctx);
    assert.equal(session.getItem('relawan_token'), jwt(exp));
    assert.equal(session.getItem('relawan_refresh_token'), 'r1');
    assert.ok(Number(session.getItem('relawan_terakhir_aktif')) > 0);
    assert.match(panggilan[0].url, /auth\/v1\/token\?grant_type=password/);
});

test('fase54 token kedaluwarsa diperbarui otomatis memakai refresh token', async () => {
    const baru = jwt(now() + 3600);
    const { ctx, session, panggilan } = konteks({
        tokenAwal: jwt(now() - 10), refreshAwal: 'r1',
        fetchImpl: async () => respons(200, { access_token: baru, refresh_token: 'r2' })
    });
    assert.equal(await vm.runInContext('pastikanSesiSiap()', ctx), true);
    assert.equal(session.getItem('relawan_token'), baru);
    assert.equal(session.getItem('relawan_refresh_token'), 'r2');
    assert.equal(panggilan.length, 1);
    assert.match(panggilan[0].url, /auth\/v1\/token\?grant_type=refresh_token/);
    assert.deepEqual(JSON.parse(panggilan[0].opts.body), { refresh_token: 'r1' });
});

test('fase54 dua panggilan bersamaan hanya melakukan satu refresh', async () => {
    let lepas;
    const tunda = new Promise((r) => { lepas = r; });
    const baru = jwt(now() + 3600);
    const { ctx, panggilan } = konteks({
        tokenAwal: jwt(now() - 10), refreshAwal: 'r1',
        fetchImpl: async () => { await tunda; return respons(200, { access_token: baru, refresh_token: 'r2' }); }
    });
    const a = vm.runInContext('pastikanSesiSiap()', ctx);
    const b = vm.runInContext('pastikanSesiSiap()', ctx);
    assert.equal(panggilan.length, 1);
    lepas();
    assert.deepEqual(await Promise.all([a, b]), [true, true]);
    assert.equal(panggilan.length, 1);
});

test('fase54 refresh ditolak membersihkan token; 401 dicoba ulang satu kali', async () => {
    const gagal = konteks({
        tokenAwal: jwt(now() - 10), refreshAwal: 'r1',
        fetchImpl: async () => respons(400, { error: 'invalid_grant' })
    });
    assert.equal(await vm.runInContext('pastikanSesiSiap()', gagal.ctx), false);
    assert.equal(gagal.session.getItem('relawan_token'), null);
    assert.equal(gagal.session.getItem('relawan_refresh_token'), null);

    const valid = jwt(now() + 3600);
    const baru = jwt(now() + 7200);
    let n = 0;
    const ulang = konteks({
        tokenAwal: valid, refreshAwal: 'r1',
        fetchImpl: async (url) => {
            n++;
            if (n === 1) return respons(401, { message: 'JWT expired' });
            if (n === 2) return respons(200, { access_token: baru, refresh_token: 'r2' });
            return respons(200, { ok: true });
        }
    });
    const hasil = await vm.runInContext(`supabaseFetch('profil?select=id', 'GET')`, ulang.ctx);
    assert.equal(hasil.status, 'success');
    assert.equal(ulang.panggilan.length, 3);
    assert.match(ulang.panggilan[1].url, /grant_type=refresh_token/);
    assert.equal(ulang.panggilan[2].opts.headers.Authorization, `Bearer ${baru}`);
});

test('fase54 idle 8 jam mengakhiri sesi, token kedaluwarsa tetap false untuk guard', async () => {
    const idle = konteks({
        tokenAwal: jwt(now() + 3600), refreshAwal: 'r1',
        aktifAwal: Date.now() - 9 * 60 * 60 * 1000,
        fetchImpl: async () => respons(200, {})
    });
    assert.equal(await vm.runInContext('pastikanSesiSiap()', idle.ctx), false);
    assert.equal(idle.session.getItem('relawan_token'), null);

    const guard = konteks({
        tokenAwal: jwt(now() - 10), refreshAwal: 'r1',
        fetchImpl: async () => respons(200, {})
    });
    assert.equal(vm.runInContext('isSessionAlive()', guard.ctx), false);
});
