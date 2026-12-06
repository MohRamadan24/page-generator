#!/usr/bin/env python3
"""Validator dan penulis data halaman.

Dijalankan oleh workflow `tambah-halaman.yml` saat Issue dibuka. Skrip ini
adalah SATU-SATUNYA yang menulis ke `site/data/` dan merupakan validator
otoritatif (validasi di builder hanya untuk kenyamanan pengguna).

Keamanan:
- Isi Issue dibaca dari berkas event (`GITHUB_EVENT_PATH`), tidak pernah
  lewat argumen shell.
- `id`, `pemilik`, dan `dibuat` selalu dibuat di sini, tidak pernah diambil
  dari input pengguna. Field yang tidak dikenal dibuang.
- Nilai yang ditulis ke `GITHUB_OUTPUT` hanya buatan skrip ini: status tetap,
  id angka, dan pesan dari kamus PESAN (boleh disertai nomor kartu, berupa
  angka). Tidak ada potongan input pengguna di sana.

Penggunaan:
    GITHUB_EVENT_PATH=event.json GITHUB_OUTPUT=out.txt python3 scripts/add_page.py
    python3 scripts/add_page.py --bangun-ulang-indeks   # setelah menghapus halaman manual
"""

from __future__ import annotations

import argparse
import hmac
import json
import os
import re
import sys
import tempfile
import traceback
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

AKAR = Path(__file__).resolve().parent.parent
DATA_BAWAAN = AKAR / "site" / "data"
BLOCKLIST_BAWAAN = AKAR / "config" / "blocklist.json"

AWALAN_JUDUL = "[Halaman]"
AWALAN_EDIT = "[Edit]"
AWALAN_HAPUS = "[Hapus]"
# Peran di repo yang boleh mengubah/menghapus halaman milik siapa pun.
ASOSIASI_PENGELOLA = {"OWNER", "MEMBER", "COLLABORATOR"}
TEMA = ("sunny", "bubblegum", "mint", "sky")
TEMA_BAWAAN = "sunny"
TIPE_KARTU = ("teks", "link", "gambar", "youtube", "kontak")

# Batas (harus sama dengan BATAS di site/js/render.js).
MAKS_JUDUL = 60
MAKS_BIO = 200
MIN_KARTU = 1
MAKS_KARTU = 12
MAKS_TEKS = 500
MAKS_LABEL = 60
MAKS_URL = 500
MAKS_EMOJI = 4
MAKS_ALT = 120
MAKS_EMAIL = 254
MAKS_BYTE_JSON = 20 * 1024
MAKS_BYTE_BODY = 64 * 1024  # batas kasar isi Issue sebelum JSON diekstrak
MAKS_PER_PEMILIK = 10
MAKS_TOTAL = 5000
UMUR_AKUN_MIN = timedelta(days=7)

RE_YOUTUBE = re.compile(r"^[A-Za-z0-9_-]{11}$")
RE_WA = re.compile(r"^\+?[0-9]{8,15}$")
RE_EMAIL = re.compile(
    r"^[^\s@<>\"'(),;:\\\[\]]{1,64}@"
    r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*"
    r"\.[A-Za-z]{2,24}$"
)
RE_LOGIN = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")
RE_NAMA_DATA = re.compile(r"^([1-9][0-9]{0,5})\.json$")
RE_PAGAR = re.compile(r"^\s*(`{3,}|~{3,})[^\n]*\n(.*?)\n?\s*\1\s*$", re.DOTALL)
RE_BAGIAN_DATA = re.compile(r"^###\s+Data\s*$", re.MULTILINE)
RE_JUDUL_BAGIAN = re.compile(r"^###\s+", re.MULTILINE)
RE_BAGIAN_ID = re.compile(r"^###\s+Nomor halaman\s*$", re.MULTILINE)
RE_ID = re.compile(r"^[1-9][0-9]{0,5}$")
RE_KODE_HASH = re.compile(r"^[0-9a-f]{64}$")
RE_TIKET = re.compile(r"^[0-9a-f]{16}$")
AKSI_DISPATCH = ("buat", "edit", "hapus")

# Karakter tak terlihat yang bisa menipu tampilan: tanda arah (bidi),
# zero-width space, word joiner, BOM. ZWJ/ZWNJ (U+200C/D) dipertahankan
# karena dipakai emoji gabungan dan beberapa aksara.
TAK_TERLIHAT = {
    0x200B, 0x200E, 0x200F,
    0x202A, 0x202B, 0x202C, 0x202D, 0x202E,
    0x2060, 0x2061, 0x2062, 0x2063, 0x2064,
    0x2066, 0x2067, 0x2068, 0x2069,
    0xFEFF,
}

# Pesan tetap. Hanya nilai-nilai ini (plus nomor kartu) yang keluar ke Issue.
PESAN = {
    "ok": "Halaman dibuat.",
    "ok_edit": "Halaman diperbarui.",
    "ok_hapus": "Halaman dihapus.",
    "id_tidak_valid": "Nomor halaman tidak valid.",
    "halaman_tidak_ada": "Halaman dengan nomor itu tidak ditemukan.",
    "bukan_pemilik": "Hanya pembuat halaman atau pengelola repo yang boleh mengubah atau menghapus halaman ini.",
    "data_tidak_ditemukan": "Kolom Data kosong atau tidak ditemukan. Gunakan tombol Buat halaman di editor.",
    "terlalu_besar": "Data terlalu besar (maksimal 20 KB).",
    "json_rusak": "Data bukan JSON yang valid. Jangan ubah isi kolom Data secara manual.",
    "format_salah": "Format data tidak dikenali.",
    "judul_tidak_valid": "Judul wajib diisi, 1 sampai 60 karakter.",
    "bio_tidak_valid": "Bio maksimal 200 karakter.",
    "tema_tidak_valid": "Tema tidak dikenal. Pilih sunny, bubblegum, mint, atau sky.",
    "jumlah_kartu": "Jumlah kartu harus 1 sampai 12.",
    "kartu_tidak_valid": "Format kartu tidak dikenali.",
    "tipe_kartu": "Tipe kartu tidak dikenal.",
    "teks_tidak_valid": "Isi teks wajib diisi, 1 sampai 500 karakter.",
    "label_tidak_valid": "Label link wajib diisi, 1 sampai 60 karakter.",
    "url_tidak_valid": "URL harus diawali https://, tanpa spasi, maksimal 500 karakter.",
    "emoji_tidak_valid": "Emoji maksimal 4 karakter.",
    "alt_tidak_valid": "Deskripsi gambar maksimal 120 karakter.",
    "youtube_tidak_valid": "ID YouTube harus 11 karakter (huruf, angka, - atau _), bukan URL.",
    "kontak_kosong": "Kartu kontak harus berisi email atau WhatsApp.",
    "email_tidak_valid": "Alamat email tidak valid.",
    "wa_tidak_valid": "Nomor WhatsApp harus 8 sampai 15 angka, boleh diawali +.",
    "akun_diblokir": "Akun ini tidak diizinkan membuat halaman.",
    "akun_tidak_valid": "Akun ini tidak bisa membuat halaman.",
    "akun_baru": "Akun GitHub harus berumur minimal 7 hari untuk membuat halaman.",
    "kuota_pemilik": "Batas 10 halaman per akun sudah tercapai.",
    "kuota_total": "Situs sudah mencapai batas jumlah halaman.",
    "kode_salah": "Kode edit salah, atau halaman ini tidak bisa diubah dengan kode edit.",
    "permintaan_tidak_valid": "Permintaan tidak valid.",
    "internal": "Terjadi kesalahan internal. Coba lagi nanti.",
}


class Tolak(Exception):
    """Input ditolak dengan kode pesan tetap (dan nomor kartu opsional)."""

    def __init__(self, kode: str, kartu: int | None = None):
        assert kode in PESAN, kode
        super().__init__(kode)
        self.kode = kode
        self.kartu = kartu

    @property
    def pesan(self) -> str:
        teks = PESAN[self.kode]
        if self.kartu is not None:
            return f"Kartu ke-{int(self.kartu)}: {teks}"
        return teks


# ---------------------------------------------------------------------------
# Pembersihan teks
# ---------------------------------------------------------------------------

def bersihkan(nilai: str, satu_baris: bool = False) -> str:
    """Normalisasi NFC, buang karakter kontrol (kecuali \\n dan \\t) dan
    karakter tak terlihat, lalu trim. Untuk field satu baris, \\n dan \\t
    diganti spasi tunggal."""
    nilai = unicodedata.normalize("NFC", nilai)
    keluar = []
    for ch in nilai:
        if ch in "\n\t":
            keluar.append(" " if satu_baris else ch)
            continue
        if unicodedata.category(ch) == "Cc" or ord(ch) in TAK_TERLIHAT:
            continue
        keluar.append(ch)
    hasil = "".join(keluar)
    if satu_baris:
        hasil = re.sub(r" {2,}", " ", hasil)
    else:
        hasil = re.sub(r"\n{3,}", "\n\n", hasil)
    return hasil.strip()


def teks_wajib(nilai, maks: int, kode: str, kartu=None, satu_baris=True) -> str:
    if not isinstance(nilai, str):
        raise Tolak(kode, kartu)
    nilai = bersihkan(nilai, satu_baris)
    if not 1 <= len(nilai) <= maks:
        raise Tolak(kode, kartu)
    return nilai


def teks_opsional(nilai, maks: int, kode: str, kartu=None, satu_baris=True) -> str:
    if nilai is None:
        return ""
    if not isinstance(nilai, str):
        raise Tolak(kode, kartu)
    nilai = bersihkan(nilai, satu_baris)
    if len(nilai) > maks:
        raise Tolak(kode, kartu)
    return nilai


def url_https(nilai, kartu=None) -> str:
    """Terima hanya URL https mutlak tanpa spasi, karakter kontrol/format,
    garis miring terbalik, atau info pengguna (user@host)."""
    if not isinstance(nilai, str) or not 1 <= len(nilai) <= MAKS_URL:
        raise Tolak("url_tidak_valid", kartu)
    for ch in nilai:
        if ch.isspace() or ch == "\\" or unicodedata.category(ch) in ("Cc", "Cf", "Zl", "Zp"):
            raise Tolak("url_tidak_valid", kartu)
    if not nilai[:8].lower() == "https://":
        raise Tolak("url_tidak_valid", kartu)
    try:
        bagian = urlsplit(nilai)
        _ = bagian.port  # memicu ValueError untuk port tidak valid
    except ValueError:
        raise Tolak("url_tidak_valid", kartu) from None
    host = bagian.hostname or ""
    if bagian.scheme.lower() != "https" or not host or "@" in bagian.netloc:
        raise Tolak("url_tidak_valid", kartu)
    if "." not in host.strip(".") and not host.startswith("["):
        raise Tolak("url_tidak_valid", kartu)
    return nilai


# ---------------------------------------------------------------------------
# Validasi kartu dan halaman
# ---------------------------------------------------------------------------

def kartu_teks(k: dict, n: int) -> dict:
    return {"tipe": "teks", "isi": teks_wajib(k.get("isi"), MAKS_TEKS, "teks_tidak_valid", n, satu_baris=False)}


def kartu_link(k: dict, n: int) -> dict:
    hasil = {
        "tipe": "link",
        "label": teks_wajib(k.get("label"), MAKS_LABEL, "label_tidak_valid", n),
        "url": url_https(k.get("url"), n),
    }
    emoji = teks_opsional(k.get("emoji"), MAKS_EMOJI, "emoji_tidak_valid", n)
    if emoji:
        hasil["emoji"] = emoji
    return hasil


def kartu_gambar(k: dict, n: int) -> dict:
    hasil = {"tipe": "gambar", "url": url_https(k.get("url"), n)}
    alt = teks_opsional(k.get("alt"), MAKS_ALT, "alt_tidak_valid", n)
    if alt:
        hasil["alt"] = alt
    return hasil


def kartu_youtube(k: dict, n: int) -> dict:
    vid = k.get("id")
    if not isinstance(vid, str) or not RE_YOUTUBE.fullmatch(vid):
        raise Tolak("youtube_tidak_valid", n)
    return {"tipe": "youtube", "id": vid}


def kartu_kontak(k: dict, n: int) -> dict:
    hasil = {"tipe": "kontak"}
    email = k.get("email")
    wa = k.get("whatsapp")
    if email not in (None, ""):
        if not isinstance(email, str) or len(email) > MAKS_EMAIL or not RE_EMAIL.fullmatch(email):
            raise Tolak("email_tidak_valid", n)
        hasil["email"] = email
    if wa not in (None, ""):
        if not isinstance(wa, str) or not RE_WA.fullmatch(wa):
            raise Tolak("wa_tidak_valid", n)
        hasil["whatsapp"] = wa
    if len(hasil) == 1:
        raise Tolak("kontak_kosong", n)
    return hasil


VALIDATOR_KARTU = {
    "teks": kartu_teks,
    "link": kartu_link,
    "gambar": kartu_gambar,
    "youtube": kartu_youtube,
    "kontak": kartu_kontak,
}


def validasi(obj) -> dict:
    """Validasi dan bersihkan data dari pengguna. Mengembalikan dict baru yang
    hanya berisi field yang dikenal: judul, bio (bila ada), tema, kartu."""
    if not isinstance(obj, dict):
        raise Tolak("format_salah")

    judul = teks_wajib(obj.get("judul"), MAKS_JUDUL, "judul_tidak_valid")
    bio = teks_opsional(obj.get("bio"), MAKS_BIO, "bio_tidak_valid", satu_baris=False)

    # Tema tidak ada → bawaan sunny; tema ada tetapi tidak dikenal → ditolak.
    tema = obj.get("tema", TEMA_BAWAAN)
    if tema not in TEMA:
        raise Tolak("tema_tidak_valid")

    kartu = obj.get("kartu")
    if not isinstance(kartu, list) or not MIN_KARTU <= len(kartu) <= MAKS_KARTU:
        raise Tolak("jumlah_kartu")
    bersih = []
    for n, k in enumerate(kartu, start=1):
        if not isinstance(k, dict):
            raise Tolak("kartu_tidak_valid", n)
        tipe = k.get("tipe")
        if not isinstance(tipe, str) or tipe not in VALIDATOR_KARTU:
            raise Tolak("tipe_kartu", n)
        bersih.append(VALIDATOR_KARTU[tipe](k, n))

    hasil = {"judul": judul}
    if bio:
        hasil["bio"] = bio
    hasil["tema"] = tema
    hasil["kartu"] = bersih
    return hasil


# ---------------------------------------------------------------------------
# Parsing isi Issue
# ---------------------------------------------------------------------------

def ekstrak_json(body: str) -> str:
    """Ambil teks JSON dari isi Issue Form. Menangani bagian '### Data' dan
    pagar kode (```json ... ```), dengan maupun tanpa keduanya."""
    teks = body.replace("\r\n", "\n").replace("\r", "\n")
    cocok = RE_BAGIAN_DATA.search(teks)
    if cocok:
        teks = teks[cocok.end():]
        berikut = RE_JUDUL_BAGIAN.search(teks)
        if berikut:
            teks = teks[: berikut.start()]
    teks = teks.strip()
    pagar = RE_PAGAR.match(teks)
    if pagar:
        teks = pagar.group(2).strip()
    if not teks or teks == "_No response_":
        raise Tolak("data_tidak_ditemukan")
    return teks


def ekstrak_id(body) -> int:
    """Ambil nomor halaman dari bagian '### Nomor halaman' Issue Form."""
    if not isinstance(body, str):
        raise Tolak("id_tidak_valid")
    teks = body.replace("\r\n", "\n").replace("\r", "\n")
    cocok = RE_BAGIAN_ID.search(teks)
    if not cocok:
        raise Tolak("id_tidak_valid")
    teks = teks[cocok.end():]
    berikut = RE_JUDUL_BAGIAN.search(teks)
    if berikut:
        teks = teks[: berikut.start()]
    teks = teks.strip().lstrip("#").strip()
    if not RE_ID.fullmatch(teks):
        raise Tolak("id_tidak_valid")
    return int(teks)


def _tolak_konstanta(_nama):
    raise ValueError("NaN/Infinity tidak diizinkan")


def _tanpa_kunci_ganda(pasangan):
    hasil = {}
    for k, v in pasangan:
        if k in hasil:
            raise ValueError("kunci ganda")
        hasil[k] = v
    return hasil


def parse_data(body) -> dict:
    if not isinstance(body, str) or not body.strip():
        raise Tolak("data_tidak_ditemukan")
    if len(body.encode("utf-8", "replace")) > MAKS_BYTE_BODY:
        raise Tolak("terlalu_besar")
    return parse_teks_json(ekstrak_json(body))


def parse_teks_json(teks) -> dict:
    if not isinstance(teks, str) or not teks.strip():
        raise Tolak("data_tidak_ditemukan")
    if len(teks.encode("utf-8", "replace")) > MAKS_BYTE_JSON:
        raise Tolak("terlalu_besar")
    try:
        obj = json.loads(teks, parse_constant=_tolak_konstanta, object_pairs_hook=_tanpa_kunci_ganda)
    except (ValueError, RecursionError):
        raise Tolak("json_rusak") from None
    return validasi(obj)


# ---------------------------------------------------------------------------
# Penyimpanan
# ---------------------------------------------------------------------------

def baca_json(path: Path, bawaan=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return bawaan


def tulis_atomik(path: Path, isi) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    teks = json.dumps(isi, ensure_ascii=False, indent=2) + "\n"
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(teks)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def halaman_ada(data_dir: Path) -> list[dict]:
    """Muat semua berkas <id>.json (urut menaik). Berkas rusak dilewati."""
    hasil = []
    if not data_dir.is_dir():
        return hasil
    for p in data_dir.iterdir():
        m = RE_NAMA_DATA.match(p.name)
        if not m:
            continue
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            print(f"Peringatan: {p.name} tidak bisa dibaca, dilewati.", file=sys.stderr)
            continue
        if isinstance(d, dict):
            d["id"] = int(m.group(1))
            hasil.append(d)
    hasil.sort(key=lambda d: d["id"])
    return hasil


def bangun_indeks(halaman: list[dict]) -> list[dict]:
    hasil = []
    for d in sorted(halaman, key=lambda d: d["id"]):
        e = {"id": d["id"], "judul": d.get("judul", ""), "tema": d.get("tema", TEMA_BAWAAN), "dibuat": d.get("dibuat", "")}
        # Tiket (acak, dari Worker) dipakai editor untuk mengetahui nomor halaman barunya.
        if isinstance(d.get("tiket"), str) and RE_TIKET.fullmatch(d["tiket"]):
            e["tiket"] = d["tiket"]
        hasil.append(e)
    return hasil


def muat_blocklist(path: Path) -> set[str]:
    daftar = baca_json(path, [])
    if not isinstance(daftar, list):
        return set()
    return {str(x).strip().lower() for x in daftar if isinstance(x, str)}


def akun_terlalu_baru(akun_dibuat: str | None, sekarang: datetime) -> bool:
    """True bila tanggal pembuatan akun diketahui dan < 7 hari. Bila tidak
    diketahui (gagal diambil), pemeriksaan dilewati."""
    if not akun_dibuat:
        return False
    try:
        t = datetime.fromisoformat(akun_dibuat.replace("Z", "+00:00"))
    except ValueError:
        return False
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return sekarang - t < UMUR_AKUN_MIN


# ---------------------------------------------------------------------------
# Proses utama
# ---------------------------------------------------------------------------

def jenis_issue(judul) -> str | None:
    """'buat', 'edit', 'hapus', atau None (bukan Issue untuk bot)."""
    if not isinstance(judul, str):
        return None
    if judul.startswith(AWALAN_JUDUL):
        return "buat"
    if judul.startswith(AWALAN_EDIT):
        return "edit"
    if judul.startswith(AWALAN_HAPUS):
        return "hapus"
    return None


def cap_waktu(t: datetime) -> str:
    return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def muat_halaman(data_dir: Path, id_halaman: int) -> dict:
    d = baca_json(data_dir / f"{id_halaman}.json")
    if not isinstance(d, dict):
        raise Tolak("halaman_tidak_ada")
    return d


def boleh_mengelola(halaman: dict, login: str, asosiasi) -> bool:
    """Pembuat halaman, atau pengelola repo (OWNER/MEMBER/COLLABORATOR)."""
    if isinstance(asosiasi, str) and asosiasi.upper() in ASOSIASI_PENGELOLA:
        return True
    return str(halaman.get("pemilik", "")).lower() == login.lower()


def hapus_halaman(data_dir: Path, id_halaman: int) -> None:
    (data_dir / f"{id_halaman}.json").unlink()
    tulis_atomik(data_dir / "index.json", bangun_indeks(halaman_ada(data_dir)))


def proses(
    event: dict,
    data_dir: Path = DATA_BAWAAN,
    blocklist_path: Path = BLOCKLIST_BAWAAN,
    sekarang: datetime | None = None,
    akun_dibuat: str | None = None,
) -> dict:
    """Proses satu event Issue. Mengembalikan dict {status, id, pesan, aksi}:
    status 'skip' (bukan Issue untuk bot), 'gagal', atau 'ok';
    aksi 'buat', 'edit', atau 'hapus'."""
    sekarang = sekarang or datetime.now(timezone.utc)
    issue = event.get("issue") if isinstance(event, dict) else None
    aksi = jenis_issue(issue.get("title")) if isinstance(issue, dict) else None
    if aksi is None:
        return {"status": "skip", "id": "", "pesan": "", "aksi": ""}

    try:
        user = issue.get("user") or {}
        login = user.get("login")
        if not isinstance(login, str) or not RE_LOGIN.fullmatch(login) or user.get("type") == "Bot":
            raise Tolak("akun_tidak_valid")
        if login.lower() in muat_blocklist(blocklist_path):
            raise Tolak("akun_diblokir")
        asosiasi = issue.get("author_association")

        if aksi == "buat":
            return _buat(issue, login, data_dir, sekarang, akun_dibuat)

        id_halaman = ekstrak_id(issue.get("body"))
        lama = muat_halaman(data_dir, id_halaman)
        if not boleh_mengelola(lama, login, asosiasi):
            raise Tolak("bukan_pemilik")

        if aksi == "hapus":
            hapus_halaman(data_dir, id_halaman)
            return {"status": "ok", "id": str(id_halaman), "pesan": PESAN["ok_hapus"], "aksi": "hapus"}

        # aksi == "edit": isi diganti, identitas dan tanggal dibuat dipertahankan.
        data = parse_data(issue.get("body"))
        halaman = {
            "id": id_halaman,
            "pemilik": lama.get("pemilik", login),
            **data,
            "dibuat": lama.get("dibuat", cap_waktu(sekarang)),
            "diubah": cap_waktu(sekarang),
            **{k: lama[k] for k in ("kode_hash", "tiket") if k in lama},
        }
        if len(json.dumps(halaman, ensure_ascii=False).encode("utf-8")) > MAKS_BYTE_JSON:
            raise Tolak("terlalu_besar")
    except Tolak as t:
        return {"status": "gagal", "id": "", "pesan": t.pesan, "aksi": aksi}

    tulis_atomik(data_dir / f"{id_halaman}.json", halaman)
    tulis_atomik(data_dir / "index.json", bangun_indeks(halaman_ada(data_dir)))
    return {"status": "ok", "id": str(id_halaman), "pesan": PESAN["ok_edit"], "aksi": "edit"}


def id_berikut(data_dir: Path, semua: list[dict]) -> int:
    indeks_lama = baca_json(data_dir / "index.json", [])
    id_indeks = [x.get("id") for x in indeks_lama if isinstance(x, dict) and isinstance(x.get("id"), int)] if isinstance(indeks_lama, list) else []
    return max([d["id"] for d in semua] + id_indeks + [0]) + 1


def proses_dispatch(event: dict, data_dir: Path = DATA_BAWAAN, sekarang: datetime | None = None) -> dict:
    """Proses event repository_dispatch dari Cloudflare Worker.

    client_payload: {aksi, kode_hash, tiket, id?, data?}. Worker sudah memeriksa
    captcha dan batas laju; kode edit mentah tidak pernah sampai ke sini, hanya
    hash SHA-256-nya. Halaman dari Worker punya `pemilik` kosong (tidak ada akun
    GitHub), jadi lewat jalur Issue hanya pengelola repo yang bisa mengubahnya."""
    sekarang = sekarang or datetime.now(timezone.utc)
    p = event.get("client_payload") if isinstance(event, dict) else None
    aksi = p.get("aksi") if isinstance(p, dict) else None
    if aksi not in AKSI_DISPATCH:
        return {"status": "gagal", "id": "", "pesan": PESAN["permintaan_tidak_valid"], "aksi": ""}
    try:
        kode_hash = p.get("kode_hash")
        tiket = p.get("tiket")
        if not isinstance(kode_hash, str) or not RE_KODE_HASH.fullmatch(kode_hash):
            raise Tolak("permintaan_tidak_valid")
        if not isinstance(tiket, str) or not RE_TIKET.fullmatch(tiket):
            raise Tolak("permintaan_tidak_valid")

        if aksi == "buat":
            data = parse_teks_json(p.get("data"))
            semua = halaman_ada(data_dir)
            if len(semua) >= MAKS_TOTAL:
                raise Tolak("kuota_total")
            id_halaman = id_berikut(data_dir, semua)
            halaman = {"id": id_halaman, "pemilik": "", **data, "dibuat": cap_waktu(sekarang),
                       "kode_hash": kode_hash, "tiket": tiket}
        else:
            mentah = p.get("id")
            if not isinstance(mentah, str) or not RE_ID.fullmatch(mentah):
                raise Tolak("id_tidak_valid")
            id_halaman = int(mentah)
            lama = muat_halaman(data_dir, id_halaman)
            # admin=true hanya diset Worker setelah mencocokkan kode admin (secret ADMIN_KODE);
            # repository_dispatch sendiri hanya bisa dipicu pemegang token tulis repo ini.
            admin = p.get("admin") is True
            tersimpan = lama.get("kode_hash")
            if not admin and (not isinstance(tersimpan, str) or not RE_KODE_HASH.fullmatch(tersimpan)
                              or not hmac.compare_digest(tersimpan, kode_hash)):
                raise Tolak("kode_salah")
            if aksi == "hapus":
                hapus_halaman(data_dir, id_halaman)
                return {"status": "ok", "id": str(id_halaman), "pesan": PESAN["ok_hapus"], "aksi": "hapus"}
            data = parse_teks_json(p.get("data"))
            halaman = {
                "id": id_halaman,
                "pemilik": lama.get("pemilik", ""),
                **data,
                "dibuat": lama.get("dibuat", cap_waktu(sekarang)),
                "diubah": cap_waktu(sekarang),
                **{k: lama[k] for k in ("kode_hash", "tiket") if k in lama},
            }
        if len(json.dumps(halaman, ensure_ascii=False).encode("utf-8")) > MAKS_BYTE_JSON + 200:
            raise Tolak("terlalu_besar")
    except Tolak as t:
        return {"status": "gagal", "id": "", "pesan": t.pesan, "aksi": aksi}

    tulis_atomik(data_dir / f"{id_halaman}.json", halaman)
    tulis_atomik(data_dir / "index.json", bangun_indeks(halaman_ada(data_dir)))
    return {"status": "ok", "id": str(id_halaman), "pesan": PESAN["ok" if aksi == "buat" else "ok_edit"], "aksi": aksi}


def _buat(issue: dict, login: str, data_dir: Path, sekarang: datetime, akun_dibuat: str | None) -> dict:
    """Buat halaman baru (melempar Tolak bila ditolak)."""
    if akun_terlalu_baru(akun_dibuat, sekarang):
        raise Tolak("akun_baru")

    data = parse_data(issue.get("body"))

    semua = halaman_ada(data_dir)
    if len(semua) >= MAKS_TOTAL:
        raise Tolak("kuota_total")
    milik = sum(1 for d in semua if str(d.get("pemilik", "")).lower() == login.lower())
    if milik >= MAKS_PER_PEMILIK:
        raise Tolak("kuota_pemilik")

    id_baru = id_berikut(data_dir, semua)

    halaman = {"id": id_baru, "pemilik": login, **data, "dibuat": cap_waktu(sekarang)}
    if len(json.dumps(halaman, ensure_ascii=False).encode("utf-8")) > MAKS_BYTE_JSON:
        raise Tolak("terlalu_besar")

    tulis_atomik(data_dir / f"{id_baru}.json", halaman)
    tulis_atomik(data_dir / "index.json", bangun_indeks(semua + [halaman]))
    return {"status": "ok", "id": str(id_baru), "pesan": PESAN["ok"], "aksi": "buat"}


def siapkan_deploy(data_dir: Path) -> tuple[int, list[str]]:
    """Validasi ulang semua berkas data di SALINAN situs untuk deploy.
    Berkas yang tidak valid (mis. salah ketik saat diedit manual) dibuang
    dari salinan; sisanya ditulis ulang dalam bentuk bersih, lalu index.json
    disusun ulang. Jangan jalankan pada site/ asli."""
    dibuang = []
    sah = []
    for p in sorted(data_dir.iterdir()):
        m = RE_NAMA_DATA.match(p.name)
        if not m:
            continue
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            if not isinstance(d, dict):
                raise Tolak("format_salah")
            bersih = validasi({k: d[k] for k in ("judul", "bio", "tema", "kartu") if k in d})
            pemilik = d.get("pemilik")
            kode_hash = d.get("kode_hash")
            punya_kode = isinstance(kode_hash, str) and RE_KODE_HASH.fullmatch(kode_hash)
            # Pemilik kosong hanya sah untuk halaman dari Worker (punya kode_hash).
            if not isinstance(pemilik, str) or not (RE_LOGIN.fullmatch(pemilik) or (pemilik == "" and punya_kode)):
                raise Tolak("akun_tidak_valid")
            halaman = {"id": int(m.group(1)), "pemilik": pemilik, **bersih, "dibuat": str(d.get("dibuat", ""))}
            if isinstance(d.get("diubah"), str):
                halaman["diubah"] = d["diubah"]
            if punya_kode:
                halaman["kode_hash"] = kode_hash
            if isinstance(d.get("tiket"), str) and RE_TIKET.fullmatch(d["tiket"]):
                halaman["tiket"] = d["tiket"]
        except Tolak as t:
            dibuang.append(f"{p.name}: {t.pesan}")
            p.unlink()
            continue
        except (OSError, ValueError):
            dibuang.append(f"{p.name}: {PESAN['json_rusak']}")
            p.unlink()
            continue
        tulis_atomik(p, halaman)
        sah.append(halaman)
    tulis_atomik(data_dir / "index.json", bangun_indeks(sah))
    return len(sah), dibuang


def tulis_output(hasil: dict) -> None:
    """Tulis hasil ke GITHUB_OUTPUT (satu baris per nilai)."""
    baris = []
    for kunci in ("status", "id", "pesan", "aksi"):
        nilai = str(hasil.get(kunci, "")).replace("\r", " ").replace("\n", " ")
        baris.append(f"{kunci}={nilai}")
    jalur = os.environ.get("GITHUB_OUTPUT")
    if jalur:
        with open(jalur, "a", encoding="utf-8") as f:
            f.write("\n".join(baris) + "\n")
    print("\n".join(baris))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data-dir", type=Path, default=DATA_BAWAAN)
    ap.add_argument("--blocklist", type=Path, default=BLOCKLIST_BAWAAN)
    ap.add_argument("--bangun-ulang-indeks", action="store_true", help="tulis ulang index.json dari berkas data yang ada")
    ap.add_argument("--hapus", metavar="ID", help="hapus satu halaman (dipakai workflow Hapus halaman milik pemilik repo)")
    ap.add_argument("--siapkan-deploy", action="store_true", help="validasi dan rapikan data di SALINAN situs sebelum deploy")
    args = ap.parse_args(argv)

    if args.siapkan_deploy:
        jumlah, dibuang = siapkan_deploy(args.data_dir)
        for baris in dibuang:
            print(f"::warning::Berkas data tidak valid dan tidak diterbitkan: {baris}")
        print(f"{jumlah} halaman valid siap di-deploy.")
        return 0

    if args.hapus is not None:
        mentah = args.hapus.strip().lstrip("#").strip()
        try:
            if not RE_ID.fullmatch(mentah):
                raise Tolak("id_tidak_valid")
            id_halaman = int(mentah)
            muat_halaman(args.data_dir, id_halaman)
            hapus_halaman(args.data_dir, id_halaman)
            hasil = {"status": "ok", "id": str(id_halaman), "pesan": PESAN["ok_hapus"], "aksi": "hapus"}
        except Tolak as t:
            hasil = {"status": "gagal", "id": "", "pesan": t.pesan, "aksi": "hapus"}
        tulis_output(hasil)
        return 0 if hasil["status"] == "ok" else 1

    if args.bangun_ulang_indeks:
        semua = halaman_ada(args.data_dir)
        tulis_atomik(args.data_dir / "index.json", bangun_indeks(semua))
        print(f"index.json ditulis ulang: {len(semua)} halaman.")
        return 0

    try:
        jalur_event = os.environ.get("GITHUB_EVENT_PATH")
        if not jalur_event:
            print("GITHUB_EVENT_PATH tidak diatur.", file=sys.stderr)
            return 2
        event = json.loads(Path(jalur_event).read_text(encoding="utf-8"))
        if os.environ.get("GITHUB_EVENT_NAME") == "repository_dispatch":
            hasil = proses_dispatch(event, data_dir=args.data_dir)
            tulis_output(hasil)
            return 0 if hasil["status"] == "ok" else 1
        hasil = proses(
            event,
            data_dir=args.data_dir,
            blocklist_path=args.blocklist,
            akun_dibuat=os.environ.get("AKUN_DIBUAT") or None,
        )
    except Exception:  # noqa: BLE001 - galat tak terduga tetap dibalas dengan pesan tetap
        traceback.print_exc()
        hasil = {"status": "gagal", "id": "", "pesan": PESAN["internal"], "aksi": ""}
    tulis_output(hasil)
    # Jalur Worker: gagal ditandai lewat kode keluar agar Worker bisa melaporkannya.
    return 1 if os.environ.get("GITHUB_EVENT_NAME") == "repository_dispatch" and hasil["status"] != "ok" else 0


if __name__ == "__main__":
    sys.exit(main())
