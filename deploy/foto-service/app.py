"""Layanan kecil untuk mengelola foto relawan di volume server.

Akses unduh hanya untuk admin yang sudah login. Unggah dari halaman zona
memakai kode akses zona yang divalidasi ulang lewat RPC zona_masuk. File
disajikan kembali lewat Caddy pada /foto/<nama>. Kredensial GoogleDrive
dibaca dari file service account yang di-mount, bukan dari repo.
"""
import os
import re
import uuid
from pathlib import Path
from urllib.parse import urlparse

import jwt
import requests
from flask import Flask, abort, jsonify, request, send_file

FOTO_DIR = Path(os.getenv("FOTO_DIR", "/srv/foto"))
JWT_SECRET = os.getenv("JWT_SECRET", "")
REST_URL = os.getenv("REST_URL", "http://rest:3000").rstrip("/")
ANON_KEY = os.getenv("ANON_KEY", "")
SA_FILE = os.getenv("GOOGLE_SERVICE_ACCOUNT_FILE", "/app/service-account.json")

HOST_DIIZINKAN = {
    "drive.google.com",
    "docs.google.com",
    "drive.usercontent.google.com",
    "lh3.googleusercontent.com",
}
NAMA_AMAN = re.compile(r"^[A-Za-z0-9_.-]+$")
FOTO_UNGGAH_MAKS = 12 * 1024 * 1024

app = Flask(__name__)
FOTO_DIR.mkdir(parents=True, exist_ok=True)


def token_pengguna():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return ""
    return header[7:].strip()


def admin_sah(token):
    if not token or not JWT_SECRET:
        return False
    try:
        jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except Exception:
        return False
    try:
        respons = requests.get(
            f"{REST_URL}/rpc/fase17_admin",
            headers={"Authorization": f"Bearer {token}", "apikey": ANON_KEY},
            timeout=10,
        )
        if not respons.ok:
            return False
        nilai = respons.json()
        return nilai is True or str(nilai).lower() in ("true", "1")
    except Exception:
        return False


def id_drive(url):
    pola = [
        r"/file/d/([A-Za-z0-9_-]+)",
        r"/uc\?[^#]*?id=([A-Za-z0-9_-]+)",
        r"[?&]id=([A-Za-z0-9_-]+)",
    ]
    for p in pola:
        cocok = re.search(p, url)
        if cocok:
            return cocok.group(1)
    return ""


def unduh_gambar(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in HOST_DIIZINKAN:
        raise ValueError("Hanya tautan Google Drive yang diterima")

    file_id = id_drive(url)
    if file_id and SA_FILE and os.path.isfile(SA_FILE):
        from google.oauth2 import service_account
        from googleapiclient.discovery import build

        kredensial = service_account.Credentials.from_service_account_file(
            SA_FILE, scopes=["https://www.googleapis.com/auth/drive.readonly"]
        )
        layanan = build("drive", "v3", credentials=kredensial, cache_discovery=False)
        return layanan.files().get_media(fileId=file_id).execute()

    # Fallback untuk tautan yang memang sudah publik.
    respons = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0"})
    respons.raise_for_status()
    return respons.content


def ekstensi(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return ".jpg"


def jenis_gambar(data):
    """Ketat: kembalikan ekstensi hanya jika magic bytes dikenal."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return ""


def zona_sah(kode):
    """Validasi kode zona lewat RPC; tidak pernah mempercayai input browser."""
    if not kode or not REST_URL or not ANON_KEY:
        return None
    try:
        respons = requests.post(
            f"{REST_URL}/rpc/zona_masuk",
            headers={
                "apikey": ANON_KEY,
                "Authorization": f"Bearer {ANON_KEY}",
                "Content-Type": "application/json",
            },
            json={"p_kode": kode},
            timeout=10,
        )
        if not respons.ok:
            return None
        nilai = respons.json()
    except Exception:
        return None
    if isinstance(nilai, dict) and nilai.get("ok") is True:
        return nilai
    return None


@app.get("/health")
def health():
    return jsonify({"ok": True})


@app.post("/foto/unduh")
def foto_unduh():
    token = token_pengguna()
    if not admin_sah(token):
        return jsonify({"message": "Tidak berwenang"}), 403

    body = request.get_json(silent=True) or {}
    url = str(body.get("url") or "").strip()
    if not url:
        return jsonify({"message": "URL foto wajib diisi"}), 400

    try:
        data = unduh_gambar(url)
    except Exception as exc:
        return jsonify({"message": "Gagal mengunduh foto: " + str(exc)}), 502

    if not data or len(data) > 12 * 1024 * 1024:
        return jsonify({"message": "Ukuran foto tidak valid"}), 400

    nama = uuid.uuid4().hex[:16] + ekstensi(data)
    (FOTO_DIR / nama).write_bytes(data)
    return jsonify({"path": "/foto/" + nama})


@app.post("/foto/unggah")
def foto_unggah():
    """Unggah foto dari ketua zona; kode zona diverifikasi server-side."""
    kode = str(request.form.get("kode") or "").strip()
    hasil_zona = zona_sah(kode)
    if not hasil_zona:
        return jsonify({"message": "Kode akses zona tidak dikenali"}), 403

    berkas = request.files.get("file")
    if berkas is None or not berkas.filename:
        return jsonify({"message": "Foto wajib dipilih"}), 400

    data = berkas.read(FOTO_UNGGAH_MAKS + 1)
    if not data or len(data) > FOTO_UNGGAH_MAKS:
        return jsonify({"message": "Ukuran foto maksimal 12 MB"}), 400

    ekst = jenis_gambar(data)
    if not ekst:
        return jsonify({"message": "Format foto harus JPG, PNG, atau WebP"}), 400

    nama = uuid.uuid4().hex[:16] + ekst
    (FOTO_DIR / nama).write_bytes(data)
    return jsonify({"path": "/foto/" + nama, "zona": hasil_zona.get("zona")})


@app.get("/foto/<nama>")
def foto_sajikan(nama):
    if not NAMA_AMAN.match(nama):
        abort(404)
    target = FOTO_DIR / nama
    if not target.is_file():
        abort(404)
    return send_file(target, conditional=True)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8081)
