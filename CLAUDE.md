# CLAUDE.md: konvensi proyek Pembuat Halaman

Situs statis non-komersial tempat pengunjung membuat halaman link-in-bio berbasis kartu. Hosting hanya GitHub Pages; data masuk lewat Issue GitHub dan diproses GitHub Actions.

## Keputusan final (jangan diubah tanpa bertanya ke pemilik)
- Hosting **hanya GitHub Pages** (deploy via Actions, `site/` adalah satu-satunya folder yang dipublikasikan). **Tanpa backend** selain Cloudflare Worker kecil (lihat di bawah).
- Halaman dibuat lewat **Issue dari template `halaman.yml`** → `tambah-halaman.yml` → `scripts/add_page.py` → commit → `deploy.yml` (dipanggil via `workflow_call`).
- Data: **satu JSON per halaman** `site/data/<id>.json` + `site/data/index.json`. Bukan SQLite.
- Alamat: `page.html?id=<angka>`. Pratinjau sosial lewat `p/<id>/` (dibuat saat deploy).
- Gambar hanya URL `https://` eksternal. Tidak ada unggah, login sendiri, pembayaran, atau opsi B (data di URL).
- **Cloudflare Worker** (`worker/`, ditambahkan atas permintaan pemilik): jalur utama bila `API` diisi di `config.js`. Worker memeriksa Turnstile + batas laju, lalu `repository_dispatch` → `worker-halaman.yml` → `add_page.py` (`proses_dispatch`). Kode edit acak; hanya `kode_hash` (SHA-256) yang disimpan, `pemilik` kosong. Kode admin = secret Worker `ADMIN_KODE` (jangan pernah ditulis ke repo); Worker mengirim `admin: true` dan validator melewati cek hash. Jalur Issue tetap ada sebagai cadangan. Nama job `proses` dan `run-name: halaman <tiket>` dibaca Worker, jangan diubah.
- Edit/hapus (ditambahkan atas permintaan pemilik): Issue `[Edit]`/`[Hapus]` dengan izin dari `issue.user.login` == `pemilik` atau `author_association` OWNER/MEMBER/COLLABORATOR; pemilik repo juga bisa memakai workflow `hapus-halaman.yml` atau mengedit JSON langsung (deploy memvalidasi ulang di `_site/`).
- `id`, `pemilik`, `dibuat` **selalu** diisi Actions, tidak pernah dari input pengguna.
- Tema tak dikenal **ditolak** oleh validator.

## Keamanan (wajib)
- Frontend: data pengguna hanya lewat `textContent`, `createElement`, `setAttribute` pada atribut yang dikontrol. **Dilarang `innerHTML`** untuk data pengguna.
- Workflow: isi Issue **tidak pernah** disisipkan ke `run:`. Skrip membaca `GITHUB_EVENT_PATH`. Output ke `GITHUB_OUTPUT` hanya nilai buatan skrip (status, id angka, kode pesan tetap).
- `add_page.py` adalah satu-satunya penulis `site/data/` dan validator otoritatif. Validasi di builder hanya untuk UX.

## Perintah
```bash
python3 -m http.server -d site 8000     # server lokal
python3 -m pytest tests/                # tes validator dan pembuat halaman sosial
for f in site/js/*.js worker/src/*.js; do node --check "$f"; done
python3 scripts/add_page.py --bangun-ulang-indeks       # setelah menghapus site/data/<id>.json
SITE_URL=https://domain python3 scripts/make_social_pages.py --site-dir /tmp/salinan-site   # jangan di site/ asli kecuali untuk uji; site/p/ di-.gitignore
```
- `site/p/` dibuat saat deploy oleh `make_social_pages.py`, tidak di-commit.
- Atribut `style="..."` dilarang di HTML (CSP). Untuk urutan stagger pakai `data-i`.

## Konvensi
- Antarmuka, pesan galat, dan pesan commit dalam **bahasa Indonesia**. Nama berkas/fungsi boleh Inggris, nama field data dalam bahasa Indonesia (`judul`, `kartu`, `tipe`, ...).
- Frontend: HTML/CSS/JS vanilla (modul ES), tanpa pustaka animasi. Animasi hanya `transform`/`opacity`, hormati `prefers-reduced-motion`.
- Python: pustaka standar (pytest hanya untuk tes).
- Panjang teks dihitung per code point (Python `len`, JS `[...s].length`).
- Commit kecil dan sering.
