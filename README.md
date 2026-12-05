# Pembuat Halaman

Situs non-komersial untuk membuat **halaman link-in-bio berbasis kartu** (teks, link, gambar, video YouTube, kontak) dengan 4 tema ceria. Situs di-hosting di **GitHub Pages**. Halaman dibuat lewat **Issue GitHub** dan diproses otomatis oleh **GitHub Actions**, tanpa server sendiri.

Setiap halaman dibuka di `https://<domain>/page.html?id=<angka>`.

> Status: dalam pengembangan. Bagian pemasangan lengkap ditulis di fase akhir.

## Struktur
```
config/blocklist.json        login GitHub yang diblokir
scripts/add_page.py          validator + penulis data (dijalankan Actions)
tests/                       pytest untuk validator
.github/ISSUE_TEMPLATE/      formulir Issue "Halaman baru"
.github/workflows/           tambah-halaman.yml, deploy.yml
site/                        satu-satunya folder yang dipublikasikan ke Pages
  data/<id>.json             data tiap halaman
  data/index.json            daftar ringkas untuk galeri
```

## Menjalankan secara lokal
```bash
python3 -m http.server -d site 8000
```
Lalu buka `http://localhost:8000/page.html?id=1`.

## Daftar periksa pemilik (manual)
1. Repo GitHub **publik**, kode ada di branch `main`.
2. Settings > **Pages** > Source: **GitHub Actions**; isi **Custom domain**.
3. Settings > Secrets and variables > Actions > **Variables**: `SITE_URL` (mis. `https://domain-saya.com`, tanpa garis miring akhir).
4. `site/config.js`: `REPO: "pemilik/nama-repo"`.
5. Settings > General > Features: **Issues** aktif.
6. Cloudflare: DNS ke GitHub Pages, SSL **Full**, matikan **Rocket Loader**, cache pendek/bypass untuk `data/*.json`.
7. Setelah sertifikat siap: **Enforce HTTPS** di Settings > Pages.
