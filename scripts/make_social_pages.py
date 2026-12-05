#!/usr/bin/env python3
"""Buat halaman statis site/p/<id>/index.html untuk pratinjau media sosial.

page.html dirender JavaScript, sehingga perayap media sosial (WhatsApp,
Facebook, X, Telegram) tidak melihat judulnya. Skrip ini membuat satu berkas
HTML kecil per halaman berisi meta Open Graph/Twitter, lalu mengalihkan
pengunjung ke ../../page.html?id=<id>.

Dijalankan di workflow deploy sebelum artefak diunggah (hasilnya tidak
di-commit; site/p/ ada di .gitignore). Semua nilai di-escape dengan
html.escape(quote=True) dan data divalidasi ulang.

Penggunaan:
    SITE_URL=https://domain-saya.com python3 scripts/make_social_pages.py
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from add_page import (  # noqa: E402
    MAKS_BIO,
    MAKS_JUDUL,
    RE_NAMA_DATA,
    Tolak,
    bersihkan,
    url_https,
)

AKAR = Path(__file__).resolve().parent.parent
SITE_BAWAAN = AKAR / "site"
NAMA_SITUS = "Pembuat Halaman"
DESKRIPSI_BAWAAN = "Halaman link-in-bio yang dibuat dengan Pembuat Halaman."
RE_SITE_URL = re.compile(r"^https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:/[A-Za-z0-9._~/-]*)?$")


def e(nilai: str) -> str:
    """Escape untuk isi elemen dan nilai atribut ber-tanda-kutip ganda."""
    return html.escape(nilai, quote=True)


def potong(teks: str, maks: int) -> str:
    return teks if len(teks) <= maks else teks[: maks - 1].rstrip() + "…"


def teks_aman(nilai, maks: int, satu_baris: bool = True) -> str:
    if not isinstance(nilai, str):
        return ""
    return potong(bersihkan(nilai, satu_baris=satu_baris), maks)


def gambar_pertama(kartu) -> tuple[str, str] | None:
    """URL dan alt dari kartu gambar pertama yang URL-nya valid."""
    if not isinstance(kartu, list):
        return None
    for k in kartu:
        if isinstance(k, dict) and k.get("tipe") == "gambar":
            try:
                url = url_https(k.get("url"))
            except Tolak:
                continue
            return url, teks_aman(k.get("alt"), 120)
    return None


def url_situs(env: dict | None = None) -> str:
    """SITE_URL dari variabel Actions, atau alamat github.io sebagai bawaan."""
    env = os.environ if env is None else env
    situs = (env.get("SITE_URL") or "").strip().rstrip("/")
    if situs and RE_SITE_URL.fullmatch(situs):
        return situs
    repo = env.get("GITHUB_REPOSITORY", "")
    if re.fullmatch(r"[A-Za-z0-9-]+/[A-Za-z0-9._-]+", repo):
        pemilik, nama = repo.split("/", 1)
        return f"https://{pemilik.lower()}.github.io/{nama}"
    return ""


def buat_html(data: dict, id_halaman: int, situs: str = "") -> str:
    judul = teks_aman(data.get("judul"), MAKS_JUDUL) or "Tanpa judul"
    bio = teks_aman(data.get("bio"), MAKS_BIO) or DESKRIPSI_BAWAAN
    gambar = gambar_pertama(data.get("kartu"))
    tujuan_relatif = f"../../page.html?id={id_halaman}"
    judul_lengkap = f"{judul} · {NAMA_SITUS}"

    meta = [
        ("name", "description", bio),
        ("property", "og:type", "profile"),
        ("property", "og:site_name", NAMA_SITUS),
        ("property", "og:title", judul),
        ("property", "og:description", bio),
        ("property", "og:locale", "id_ID"),
    ]
    if situs:
        meta.append(("property", "og:url", f"{situs}/p/{id_halaman}/"))
    if gambar:
        url_gambar, alt = gambar
        meta += [
            ("property", "og:image", url_gambar),
            ("property", "og:image:alt", alt or judul),
            ("name", "twitter:card", "summary_large_image"),
            ("name", "twitter:image", url_gambar),
        ]
    else:
        meta.append(("name", "twitter:card", "summary"))
    meta += [("name", "twitter:title", judul), ("name", "twitter:description", bio)]

    baris_meta = "\n".join(f'    <meta {jenis}="{e(kunci)}" content="{e(nilai)}" />' for jenis, kunci, nilai in meta)
    tujuan = e(tujuan_relatif)
    return f"""<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'" />
    <meta name="robots" content="noindex" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <title>{e(judul_lengkap)}</title>
{baris_meta}
    <meta http-equiv="refresh" content="0; url={tujuan}" />
  </head>
  <body>
    <p>Mengalihkan ke <a href="{tujuan}">{e(judul)}</a>…</p>
  </body>
</html>
"""


def buat_semua(site_dir: Path, situs: str = "") -> int:
    data_dir = site_dir / "data"
    keluar = site_dir / "p"
    # Mulai bersih agar halaman yang sudah dihapus tidak tertinggal.
    if keluar.is_dir():
        shutil.rmtree(keluar)
    keluar.mkdir(parents=True)
    jumlah = 0
    for berkas in sorted(data_dir.iterdir()) if data_dir.is_dir() else []:
        m = RE_NAMA_DATA.match(berkas.name)
        if not m:
            continue
        try:
            data = json.loads(berkas.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            print(f"Peringatan: {berkas.name} tidak bisa dibaca, dilewati.", file=sys.stderr)
            continue
        if not isinstance(data, dict):
            continue
        id_halaman = int(m.group(1))
        folder = keluar / str(id_halaman)
        folder.mkdir()
        (folder / "index.html").write_text(buat_html(data, id_halaman, situs), encoding="utf-8")
        jumlah += 1
    return jumlah


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--site-dir", type=Path, default=SITE_BAWAAN)
    args = ap.parse_args(argv)
    situs = url_situs()
    jumlah = buat_semua(args.site_dir, situs)
    print(f"{jumlah} halaman pratinjau sosial dibuat di {args.site_dir / 'p'} (situs: {situs or 'tidak diketahui'}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
