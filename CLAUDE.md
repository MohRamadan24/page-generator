# CLAUDE.md: konvensi proyek Pembuat Halaman

Situs statis non-komersial tempat pengunjung membuat halaman link-in-bio berbasis kartu. Hosting hanya GitHub Pages; data masuk lewat Issue GitHub dan diproses GitHub Actions.

## Keputusan final (jangan diubah tanpa bertanya ke pemilik)
- Hosting **hanya GitHub Pages** (deploy via Actions, `site/` adalah satu-satunya folder yang dipublikasikan). **Tanpa backend** apa pun.
- Halaman dibuat lewat **Issue dari template `halaman.yml`** → `tambah-halaman.yml` → `scripts/add_page.py` → commit → `deploy.yml` (dipanggil via `workflow_call`).
- Data: **satu JSON per halaman** `site/data/<id>.json` + `site/data/index.json`. Bukan SQLite.
- Alamat: `page.html?id=<angka>`. Pratinjau sosial lewat `p/<id>/` (dibuat saat deploy).
- Gambar hanya URL `https://` eksternal. Tidak ada unggah, login sendiri, edit/hapus oleh pengguna, pembayaran, opsi B (data di URL) atau opsi C (Worker).
- `id`, `pemilik`, `dibuat` **selalu** diisi Actions, tidak pernah dari input pengguna.
- Tema tak dikenal **ditolak** oleh validator.

## Keamanan (wajib)
- Frontend: data pengguna hanya lewat `textContent`, `createElement`, `setAttribute` pada atribut yang dikontrol. **Dilarang `innerHTML`** untuk data pengguna.
- Workflow: isi Issue **tidak pernah** disisipkan ke `run:`. Skrip membaca `GITHUB_EVENT_PATH`. Output ke `GITHUB_OUTPUT` hanya nilai buatan skrip (status, id angka, kode pesan tetap).
- `add_page.py` adalah satu-satunya penulis `site/data/` dan validator otoritatif. Validasi di builder hanya untuk UX.

## Perintah
```bash
python3 -m http.server -d site 8000     # server lokal
python3 -m pytest tests/                # tes validator
for f in site/js/*.js; do node --check "$f"; done
```

## Konvensi
- Antarmuka, pesan galat, dan pesan commit dalam **bahasa Indonesia**. Nama berkas/fungsi boleh Inggris, nama field data dalam bahasa Indonesia (`judul`, `kartu`, `tipe`, ...).
- Frontend: HTML/CSS/JS vanilla (modul ES), tanpa pustaka animasi. Animasi hanya `transform`/`opacity`, hormati `prefers-reduced-motion`.
- Python: pustaka standar (pytest hanya untuk tes).
- Panjang teks dihitung per code point (Python `len`, JS `[...s].length`).
- Commit kecil dan sering.
