"""Tes edit dan hapus halaman (Issue [Edit]/[Hapus], --hapus, --siapkan-deploy)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

AKAR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AKAR / "scripts"))

import add_page as ap  # noqa: E402

SEKARANG = datetime(2026, 12, 6, 9, 30, 0, tzinfo=timezone.utc)
SKRIP = str(AKAR / "scripts" / "add_page.py")


def data_valid(**ubah):
    d = {"judul": "Judul Baru", "bio": "Bio baru", "tema": "sky", "kartu": [{"tipe": "teks", "isi": "Isi baru"}]}
    d.update(ubah)
    return d


def body(id_halaman, data=None):
    teks = f"### Nomor halaman\n\n{id_halaman}\n"
    if data is not None:
        teks += "\n### Data\n\n```json\n" + json.dumps(data, ensure_ascii=False) + "\n```\n"
    return teks


def event(judul, isi, login="ani", asosiasi="NONE"):
    return {"issue": {"title": judul, "body": isi, "user": {"login": login, "type": "User"}, "author_association": asosiasi}}


@pytest.fixture
def repo(tmp_path):
    d = tmp_path / "data"
    d.mkdir()
    for i, pemilik in ((1, "Ani"), (2, "budi")):
        ap.tulis_atomik(d / f"{i}.json", {"id": i, "pemilik": pemilik, "judul": f"Lama {i}", "tema": "sunny", "kartu": [{"tipe": "teks", "isi": "x"}], "dibuat": "2026-12-01T00:00:00Z"})
    ap.tulis_atomik(d / "index.json", ap.bangun_indeks(ap.halaman_ada(d)))
    bl = tmp_path / "blocklist.json"
    bl.write_text('["jahat"]', encoding="utf-8")
    return d, bl


def jalankan(repo, ev):
    d, bl = repo
    return ap.proses(ev, data_dir=d, blocklist_path=bl, sekarang=SEKARANG)


def baca(repo, i):
    return json.loads((repo[0] / f"{i}.json").read_text(encoding="utf-8"))


def indeks(repo):
    return json.loads((repo[0] / "index.json").read_text(encoding="utf-8"))


# ---------- Edit ----------

def test_pembuat_bisa_edit_identitas_dipertahankan(repo):
    hasil = jalankan(repo, event("[Edit] Halaman 1", body(1, data_valid(id=99, pemilik="orang", dibuat="x")), login="ani"))
    assert hasil == {"status": "ok", "id": "1", "pesan": ap.PESAN["ok_edit"], "aksi": "edit"}
    d = baca(repo, 1)
    assert d["id"] == 1 and d["pemilik"] == "Ani" and d["dibuat"] == "2026-12-01T00:00:00Z"
    assert d["diubah"] == "2026-12-06T09:30:00Z"
    assert d["judul"] == "Judul Baru" and d["tema"] == "sky"
    assert [x["judul"] for x in indeks(repo)] == ["Judul Baru", "Lama 2"]
    assert not (repo[0] / "99.json").exists()


def test_orang_lain_tidak_bisa_edit(repo):
    hasil = jalankan(repo, event("[Edit] Halaman 1", body(1, data_valid()), login="budi"))
    assert hasil["status"] == "gagal" and hasil["pesan"] == ap.PESAN["bukan_pemilik"]
    assert baca(repo, 1)["judul"] == "Lama 1"


@pytest.mark.parametrize("asosiasi", ["OWNER", "MEMBER", "COLLABORATOR"])
def test_pengelola_repo_bisa_edit_halaman_siapa_pun(repo, asosiasi):
    assert jalankan(repo, event("[Edit] 2", body(2, data_valid()), login="pemilikrepo", asosiasi=asosiasi))["status"] == "ok"
    assert baca(repo, 2)["pemilik"] == "budi"


@pytest.mark.parametrize("asosiasi", ["NONE", "CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", None, "owner-palsu"])
def test_asosiasi_lain_tidak_dianggap_pengelola(repo, asosiasi):
    assert jalankan(repo, event("[Edit] 2", body(2, data_valid()), login="ani", asosiasi=asosiasi))["pesan"] == ap.PESAN["bukan_pemilik"]


def test_edit_data_tidak_valid_ditolak_tanpa_mengubah(repo):
    hasil = jalankan(repo, event("[Edit] 1", body(1, data_valid(judul="")), login="ani"))
    assert hasil["pesan"] == ap.PESAN["judul_tidak_valid"]
    assert baca(repo, 1)["judul"] == "Lama 1"


@pytest.mark.parametrize("nomor", ["", "abc", "0", "-1", "1234567", "1; rm -rf /", "_No response_"])
def test_nomor_halaman_tidak_valid(repo, nomor):
    assert jalankan(repo, event("[Edit] x", body(nomor, data_valid())))["pesan"] == ap.PESAN["id_tidak_valid"]


def test_nomor_dengan_pagar_pagar_diterima(repo):
    assert jalankan(repo, event("[Edit] 1", body("#1", data_valid())))["status"] == "ok"


def test_halaman_tidak_ada(repo):
    assert jalankan(repo, event("[Edit] 50", body(50, data_valid())))["pesan"] == ap.PESAN["halaman_tidak_ada"]


def test_akun_diblokir_tidak_bisa_edit_walau_pembuat(repo):
    d, _ = repo
    ap.tulis_atomik(d / "3.json", {"id": 3, "pemilik": "jahat", "judul": "x", "tema": "sunny", "kartu": [{"tipe": "teks", "isi": "x"}]})
    assert jalankan(repo, event("[Edit] 3", body(3, data_valid()), login="jahat"))["pesan"] == ap.PESAN["akun_diblokir"]


def test_edit_tidak_terkena_kuota_per_pemilik(repo):
    d, _ = repo
    for i in range(3, 13):
        ap.tulis_atomik(d / f"{i}.json", {"id": i, "pemilik": "ani", "judul": "x"})
    assert jalankan(repo, event("[Edit] 1", body(1, data_valid())))["status"] == "ok"


# ---------- Hapus lewat Issue ----------

def test_pembuat_bisa_hapus(repo):
    hasil = jalankan(repo, event("[Hapus] Halaman 1", body(1), login="ANI"))
    assert hasil == {"status": "ok", "id": "1", "pesan": ap.PESAN["ok_hapus"], "aksi": "hapus"}
    assert not (repo[0] / "1.json").exists()
    assert [x["id"] for x in indeks(repo)] == [2]


def test_orang_lain_tidak_bisa_hapus(repo):
    assert jalankan(repo, event("[Hapus] 1", body(1), login="budi"))["pesan"] == ap.PESAN["bukan_pemilik"]
    assert (repo[0] / "1.json").exists()


def test_pemilik_repo_bisa_hapus_lewat_issue(repo):
    assert jalankan(repo, event("[Hapus] 2", body(2), login="pemilikrepo", asosiasi="OWNER"))["status"] == "ok"


def test_hapus_halaman_tidak_ada(repo):
    assert jalankan(repo, event("[Hapus] 9", body(9)))["pesan"] == ap.PESAN["halaman_tidak_ada"]


@pytest.mark.parametrize("judul", ["[hapus] 1", "Hapus 1", "[Edit]", "[Laporan] 1"])
def test_judul_lain(repo, judul):
    hasil = jalankan(repo, event(judul, body(1, data_valid())))
    if judul == "[Edit]":
        assert hasil["aksi"] == "edit"  # berawalan [Edit]: diproses
    else:
        assert hasil["status"] == "skip"


# ---------- CLI --hapus (workflow pemilik) ----------

def cli(args, data_dir, tmp_path):
    out = tmp_path / "out.txt"
    out.write_text("", encoding="utf-8")
    env = {**os.environ, "GITHUB_OUTPUT": str(out)}
    r = subprocess.run([sys.executable, SKRIP, "--data-dir", str(data_dir), *args], env=env, capture_output=True, text=True)
    return r.returncode, dict(b.split("=", 1) for b in out.read_text(encoding="utf-8").splitlines() if "=" in b)


def test_cli_hapus(repo, tmp_path):
    kode, out = cli(["--hapus", "2"], repo[0], tmp_path)
    assert kode == 0 and out["status"] == "ok" and out["aksi"] == "hapus"
    assert not (repo[0] / "2.json").exists() and [x["id"] for x in indeks(repo)] == [1]


@pytest.mark.parametrize("nilai", ["abc", "0", "1 2", "$(id)", "99"])
def test_cli_hapus_ditolak(repo, tmp_path, nilai):
    kode, out = cli(["--hapus", nilai], repo[0], tmp_path)
    assert kode == 1 and out["status"] == "gagal"
    assert (repo[0] / "1.json").exists() and (repo[0] / "2.json").exists()


# ---------- --siapkan-deploy ----------

def test_siapkan_deploy_membuang_berkas_rusak_dan_menyusun_indeks(repo, tmp_path):
    d, _ = repo
    (d / "5.json").write_text("{rusak", encoding="utf-8")
    ap.tulis_atomik(d / "6.json", {"id": 6, "pemilik": "x", "judul": "J", "tema": "sunny", "kartu": [{"tipe": "link", "label": "a", "url": "javascript:alert(1)"}]})
    ap.tulis_atomik(d / "7.json", {"id": 70, "pemilik": "cici", "judul": "Tujuh", "tema": "mint", "kartu": [{"tipe": "teks", "isi": "ok", "asing": 1}], "dibuat": "t", "skrip": "<x>"})
    ap.tulis_atomik(d / "index.json", [{"id": 999, "judul": "basi"}])
    kode, _ = cli(["--siapkan-deploy"], d, tmp_path)
    assert kode == 0
    assert sorted(p.name for p in d.iterdir()) == ["1.json", "2.json", "7.json", "index.json"]
    tujuh = baca(repo, 7)
    assert tujuh["id"] == 7 and "skrip" not in tujuh and tujuh["kartu"] == [{"tipe": "teks", "isi": "ok"}]
    assert [x["id"] for x in indeks(repo)] == [1, 2, 7]


def test_data_repo_lolos_siapkan_deploy(tmp_path):
    import shutil

    shutil.copytree(AKAR / "tests" / "fixtures" / "data", tmp_path / "data")
    jumlah, dibuang = ap.siapkan_deploy(tmp_path / "data")
    assert dibuang == [] and jumlah >= 1
