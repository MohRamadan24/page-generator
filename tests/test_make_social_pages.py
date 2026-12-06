"""Tes untuk scripts/make_social_pages.py."""

from __future__ import annotations

import json
import sys
from html.parser import HTMLParser
from pathlib import Path

AKAR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AKAR / "scripts"))

import make_social_pages as msp  # noqa: E402


class Pengurai(HTMLParser):
    """Kumpulkan meta, tag, dan teks untuk memeriksa hasil."""

    def __init__(self):
        super().__init__()
        self.meta = {}
        self.tag = []
        self.teks = []
        self.judul = ""
        self._di_title = False

    def handle_starttag(self, tag, attrs):
        self.tag.append(tag)
        a = dict(attrs)
        if tag == "meta":
            kunci = a.get("property") or a.get("name") or a.get("http-equiv")
            if kunci:
                self.meta[kunci] = a.get("content")
        if tag == "title":
            self._di_title = True

    def handle_endtag(self, tag):
        if tag == "title":
            self._di_title = False

    def handle_data(self, data):
        if self._di_title:
            self.judul += data
        self.teks.append(data)


def urai(teks: str) -> Pengurai:
    p = Pengurai()
    p.feed(teks)
    return p


def tulis(site: Path, nama: str, isi) -> None:
    d = site / "data"
    d.mkdir(parents=True, exist_ok=True)
    (d / nama).write_text(isi if isinstance(isi, str) else json.dumps(isi, ensure_ascii=False), encoding="utf-8")


def test_meta_dasar_dan_pengalihan(tmp_path):
    tulis(tmp_path, "3.json", {"id": 3, "judul": "Toko Kue", "bio": "Kue enak", "tema": "mint", "kartu": [{"tipe": "teks", "isi": "x"}]})
    assert msp.buat_semua(tmp_path, "https://contoh.id") == 1
    p = urai((tmp_path / "p" / "3" / "index.html").read_text(encoding="utf-8"))
    assert p.judul == "Toko Kue · Pembuat Halaman"
    assert p.meta["og:title"] == "Toko Kue"
    assert p.meta["og:description"] == "Kue enak"
    assert p.meta["og:url"] == "https://contoh.id/p/3/"
    assert p.meta["twitter:card"] == "summary"
    assert "og:image" not in p.meta
    assert p.meta["refresh"] == "0; url=../../page.html?id=3"
    assert p.meta["robots"] == "noindex"
    assert p.meta["Content-Security-Policy"].startswith("default-src 'none'")


def test_gambar_pertama_yang_valid_dipakai(tmp_path):
    kartu = [
        {"tipe": "gambar", "url": "javascript:alert(1)"},
        {"tipe": "gambar", "url": "http://tidak-aman.com/a.jpg"},
        {"tipe": "gambar", "url": "https://cdn.contoh.com/a.jpg?w=1&h=2", "alt": "Foto kue"},
        {"tipe": "gambar", "url": "https://cdn.contoh.com/b.jpg"},
    ]
    tulis(tmp_path, "1.json", {"judul": "X", "kartu": kartu})
    msp.buat_semua(tmp_path)
    mentah = (tmp_path / "p" / "1" / "index.html").read_text(encoding="utf-8")
    p = urai(mentah)
    assert p.meta["og:image"] == "https://cdn.contoh.com/a.jpg?w=1&h=2"
    assert "w=1&amp;h=2" in mentah  # & di-escape di atribut
    assert p.meta["og:image:alt"] == "Foto kue"
    assert p.meta["twitter:card"] == "summary_large_image"


def test_payload_berbahaya_di_escape(tmp_path):
    jahat = '"><script>alert(1)</script><img src=x onerror=alert(2)>'
    kartu = [{"tipe": "gambar", "url": 'https://a.com/x.jpg?q="><script>alert(3)</script>', "alt": jahat}]
    tulis(tmp_path, "9.json", {"judul": jahat[:60], "bio": jahat + " & ' ‮", "kartu": kartu})
    msp.buat_semua(tmp_path)
    mentah = (tmp_path / "p" / "9" / "index.html").read_text(encoding="utf-8")
    p = urai(mentah)
    # Hanya tag yang memang dibuat skrip; tidak ada script/img dari data.
    assert set(p.tag) == {"html", "head", "meta", "title", "body", "p", "a"}
    assert "<script" not in mentah and "<img" not in mentah
    assert p.meta["og:title"] == jahat[:60]  # nilai asli utuh setelah di-unescape
    assert "‮" not in mentah  # karakter bidi dibuang
    assert p.meta["og:image"].startswith("https://a.com/x.jpg?q=")


def test_judul_bio_panjang_dipotong_dan_bio_kosong_diberi_bawaan(tmp_path):
    tulis(tmp_path, "2.json", {"judul": "j" * 200, "kartu": []})
    msp.buat_semua(tmp_path)
    p = urai((tmp_path / "p" / "2" / "index.html").read_text(encoding="utf-8"))
    assert len(p.meta["og:title"]) == msp.MAKS_JUDUL
    assert p.meta["og:description"] == msp.DESKRIPSI_BAWAAN


def test_berkas_rusak_dan_nama_asing_dilewati_dan_folder_lama_dibersihkan(tmp_path):
    (tmp_path / "p" / "77").mkdir(parents=True)
    (tmp_path / "p" / "77" / "index.html").write_text("lama", encoding="utf-8")
    tulis(tmp_path, "1.json", {"judul": "A"})
    tulis(tmp_path, "2.json", "{rusak")
    tulis(tmp_path, "3.json", "[1,2]")
    tulis(tmp_path, "index.json", [])
    tulis(tmp_path, "abc.json", {"judul": "B"})
    tulis(tmp_path, "0.json", {"judul": "C"})
    assert msp.buat_semua(tmp_path) == 1
    assert sorted(x.name for x in (tmp_path / "p").iterdir()) == ["1"]


def test_url_situs():
    assert msp.url_situs({"SITE_URL": "https://domain.id/"}) == "https://domain.id"
    assert msp.url_situs({"SITE_URL": "", "GITHUB_REPOSITORY": "Pemilik/repo-ku"}) == "https://pemilik.github.io/repo-ku"
    assert msp.url_situs({"SITE_URL": "javascript:alert(1)", "GITHUB_REPOSITORY": "a/b"}) == "https://a.github.io/b"
    assert msp.url_situs({"SITE_URL": 'https://a.com/"><x'}) == ""
    assert msp.url_situs({}) == ""


def test_data_contoh_repo(tmp_path):
    """Jalankan pada salinan site/ asli; tidak menyentuh repo."""
    import shutil

    shutil.copytree(AKAR / "tests" / "fixtures" / "data", tmp_path / "data")
    assert msp.buat_semua(tmp_path, "https://contoh.id") >= 1
    p = urai((tmp_path / "p" / "1" / "index.html").read_text(encoding="utf-8"))
    assert p.meta["og:title"] == "Halaman Contoh"
    assert p.meta["og:image"] == "https://picsum.photos/id/1025/800/600"
