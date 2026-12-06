"""Tes jalur Cloudflare Worker (repository_dispatch)."""
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import add_page as ap  # noqa: E402

KODE_HASH = hashlib.sha256(b"kode-rahasia").hexdigest()
DATA = {"judul": "Halo", "tema": "mint", "kartu": [{"tipe": "teks", "isi": "Hai"}]}


def ev(**p):
    return {"action": "halaman", "client_payload": p}


def buat(tmp, tiket="0123456789abcdef", kode_hash=KODE_HASH):
    return ap.proses_dispatch(ev(aksi="buat", kode_hash=kode_hash, tiket=tiket, data=json.dumps(DATA)), data_dir=tmp)


def test_buat_menyimpan_hash_tiket_dan_pemilik_kosong(tmp_path):
    h = buat(tmp_path)
    assert h["status"] == "ok" and h["id"] == "1"
    d = json.loads((tmp_path / "1.json").read_text())
    assert d["pemilik"] == "" and d["kode_hash"] == KODE_HASH and d["tiket"] == "0123456789abcdef"
    idx = json.loads((tmp_path / "index.json").read_text())
    assert idx[0]["tiket"] == "0123456789abcdef" and "kode_hash" not in idx[0]


def test_edit_dengan_kode_benar(tmp_path):
    buat(tmp_path)
    baru = dict(DATA, judul="Baru")
    h = ap.proses_dispatch(ev(aksi="edit", id="1", kode_hash=KODE_HASH, tiket="1111111111111111", data=json.dumps(baru)), data_dir=tmp_path)
    assert h["status"] == "ok"
    d = json.loads((tmp_path / "1.json").read_text())
    assert d["judul"] == "Baru" and d["kode_hash"] == KODE_HASH and d["tiket"] == "0123456789abcdef"


def test_edit_dan_hapus_dengan_kode_salah_ditolak(tmp_path):
    buat(tmp_path)
    salah = hashlib.sha256(b"lain").hexdigest()
    for aksi in ("edit", "hapus"):
        h = ap.proses_dispatch(ev(aksi=aksi, id="1", kode_hash=salah, tiket="1111111111111111", data=json.dumps(DATA)), data_dir=tmp_path)
        assert h["status"] == "gagal" and h["pesan"] == ap.PESAN["kode_salah"]
    assert (tmp_path / "1.json").exists()


def test_halaman_dari_issue_tidak_bisa_diubah_lewat_worker(tmp_path):
    (tmp_path / "1.json").write_text(json.dumps({"id": 1, "pemilik": "budi", **DATA, "dibuat": "x"}))
    h = ap.proses_dispatch(ev(aksi="hapus", id="1", kode_hash=KODE_HASH, tiket="1111111111111111"), data_dir=tmp_path)
    assert h["status"] == "gagal"


def test_hapus_dengan_kode_benar(tmp_path):
    buat(tmp_path)
    h = ap.proses_dispatch(ev(aksi="hapus", id="1", kode_hash=KODE_HASH, tiket="1111111111111111"), data_dir=tmp_path)
    assert h["status"] == "ok" and not (tmp_path / "1.json").exists()


def test_payload_tidak_valid(tmp_path):
    assert ap.proses_dispatch(ev(aksi="lain"), data_dir=tmp_path)["status"] == "gagal"
    assert buat(tmp_path, tiket="ZZ")["status"] == "gagal"
    assert buat(tmp_path, kode_hash="abc")["status"] == "gagal"
    h = ap.proses_dispatch(ev(aksi="buat", kode_hash=KODE_HASH, tiket="0123456789abcdef", data='{"judul":"<x>","tema":"neon","kartu":[]}'), data_dir=tmp_path)
    assert h["status"] == "gagal" and not list(tmp_path.glob("*.json"))


def test_siapkan_deploy_menerima_halaman_worker(tmp_path):
    buat(tmp_path)
    (tmp_path / "2.json").write_text(json.dumps({"id": 2, "pemilik": "", **DATA, "dibuat": "x"}))
    jumlah, dibuang = ap.siapkan_deploy(tmp_path)
    assert jumlah == 1 and len(dibuang) == 1
    assert json.loads((tmp_path / "1.json").read_text())["kode_hash"] == KODE_HASH


def test_admin_boleh_edit_dan_hapus_halaman_mana_pun(tmp_path):
    buat(tmp_path)
    (tmp_path / "2.json").write_text(json.dumps({"id": 2, "pemilik": "budi", **DATA, "dibuat": "x"}))
    lain = hashlib.sha256(b"kode-admin").hexdigest()
    h = ap.proses_dispatch(ev(aksi="edit", id="1", kode_hash=lain, tiket="1111111111111111", admin=True, data=json.dumps(dict(DATA, judul="Admin"))), data_dir=tmp_path)
    assert h["status"] == "ok"
    d = json.loads((tmp_path / "1.json").read_text())
    assert d["judul"] == "Admin" and d["kode_hash"] == KODE_HASH  # kode pembuat tetap berlaku
    h = ap.proses_dispatch(ev(aksi="edit", id="2", kode_hash=lain, tiket="1111111111111111", admin=True, data=json.dumps(DATA)), data_dir=tmp_path)
    assert h["status"] == "ok" and json.loads((tmp_path / "2.json").read_text())["pemilik"] == "budi"
    h = ap.proses_dispatch(ev(aksi="hapus", id="2", kode_hash=lain, tiket="1111111111111111", admin=True), data_dir=tmp_path)
    assert h["status"] == "ok" and not (tmp_path / "2.json").exists()


def test_admin_harus_bernilai_true_persis(tmp_path):
    buat(tmp_path)
    lain = hashlib.sha256(b"x").hexdigest()
    for nilai in ("true", 1, "ya"):
        h = ap.proses_dispatch(ev(aksi="hapus", id="1", kode_hash=lain, tiket="1111111111111111", admin=nilai), data_dir=tmp_path)
        assert h["status"] == "gagal"
