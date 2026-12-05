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

## Keputusan kecil yang diambil
| Topik | Keputusan |
|---|---|
| Tema tidak dikenal | **Ditolak** ("Tema tidak dikenal"). Bila field `tema` tidak ada sama sekali, dipakai `sunny`. |
| Panjang teks | Dihitung per code point (Python `len`, JS `[...s].length`), jadi batasnya sama di builder dan validator. |
| Pembersihan teks | NFC, buang karakter kontrol (kecuali `\n`, `\t`), buang karakter tak terlihat yang menipu (tanda arah bidi, zero-width space, BOM). ZWJ dipertahankan untuk emoji gabungan. Judul, label, alt: baris baru diganti spasi. |
| URL | Hanya `https://` mutlak; ditolak bila mengandung spasi, karakter kontrol/format, `\`, `user@host`, atau host tanpa titik. |
| Kartu kontak | Wajib berisi minimal satu dari email atau WhatsApp. |
| Tipe kartu asing | Seluruh kiriman ditolak (bukan sekadar dilewati), dengan nomor kartu di pesan galat. |
| Umur akun | Akun GitHub yang lebih muda dari 7 hari ditolak. Bila tanggal akun gagal diambil, pemeriksaan dilewati. |
| Akun bot | Ditolak. |
| `index.json` | Disusun ulang dari semua berkas `<id>.json` setiap kali halaman ditambah, jadi otomatis rapi setelah pemilik menghapus berkas. |
| Laporan | Tautan "Laporkan" membuka template Issue `laporan.yml` dengan nomor halaman terisi. Template ini diabaikan workflow. |
| Indeks mesin pencari | `page.html` memakai `noindex`. |
| CSP | `page.html` memakai Content-Security-Policy ketat (skrip hanya dari situs sendiri, iframe hanya `youtube-nocookie.com`). |

## Keamanan: bagaimana injeksi lewat isi Issue dicegah
Isi Issue (judul dan body) ditulis siapa saja yang punya akun GitHub, jadi seluruhnya dianggap **tidak tepercaya**.

1. **Tidak ada interpolasi isi Issue ke shell.** Di `tambah-halaman.yml` tidak ada `${{ github.event.issue.title }}` atau `${{ github.event.issue.body }}` di dalam `run:`. Satu-satunya pemakaian judul ada di `if:` tingkat job (`startsWith(...)`), yang dievaluasi mesin ekspresi Actions dan tidak pernah dijalankan shell.
2. **Body dibaca dari berkas.** `scripts/add_page.py` membaca event dari `GITHUB_EVENT_PATH` (JSON milik runner), lalu mem-parse body dengan `json.loads`. Tidak ada `eval`, `subprocess`, atau shell.
3. **Output antar langkah hanya buatan skrip.** Ke `GITHUB_OUTPUT` hanya ditulis `status` (`ok`/`gagal`/`skip`), `id` (angka yang dihitung skrip), dan `pesan` dari kamus `PESAN` yang tetap (paling banyak ditambah nomor kartu berupa angka). Tidak ada potongan input pengguna, sehingga baris output tidak bisa disisipi (mis. `\nstatus=ok`).
4. **Nilai antar langkah lewat `env:`.** Langkah commit dan balasan membaca `ID_HALAMAN`, `STATUS`, `PESAN` dari variabel lingkungan yang dikutip (`"$PESAN"`), bukan dari `${{ }}` di dalam skrip. Login GitHub untuk cek umur akun juga lewat `env:`, dan karakternya memang dibatasi GitHub.
5. **Data disimpan sebagai data.** Field asing dibuang, `id`/`pemilik`/`dibuat` selalu dibuat skrip, dan semua batas ditegakkan sebelum berkas ditulis.
6. **Render aman.** `render.js` hanya memakai `textContent`/`createElement`/`setAttribute`, memvalidasi ulang URL `https`, dan `page.html` dilindungi CSP. Payload seperti `<script>` atau `"><img onerror>` tampil sebagai teks biasa.

Tes `tests/test_add_page.py` mencakup payload berbahaya (URL `javascript:`/`data:`, karakter kontrol, bidi, `user@host`, JSON sangat besar atau sangat dalam, kunci ganda, NaN) dan memastikan pesan galat tidak pernah memuat input pengguna.

## Menghapus halaman (pemilik repo)
Hapus `site/data/<id>.json`, lalu susun ulang indeks dan commit:
```bash
python3 scripts/add_page.py --bangun-ulang-indeks
```
(Indeks juga tersusun ulang otomatis saat halaman berikutnya dibuat.)

## Pengujian
```bash
python3 -m pytest tests/
for f in site/js/*.js; do node --check "$f"; done
```

## Daftar periksa pemilik (manual)
1. Repo GitHub **publik**, kode ada di branch `main`.
2. Settings > **Pages** > Source: **GitHub Actions**; isi **Custom domain**.
3. Settings > Secrets and variables > Actions > **Variables**: `SITE_URL` (mis. `https://domain-saya.com`, tanpa garis miring akhir).
4. `site/config.js`: `REPO: "pemilik/nama-repo"`.
5. Settings > General > Features: **Issues** aktif.
6. Cloudflare: DNS ke GitHub Pages, SSL **Full**, matikan **Rocket Loader**, cache pendek/bypass untuk `data/*.json`.
7. Setelah sertifikat siap: **Enforce HTTPS** di Settings > Pages.
