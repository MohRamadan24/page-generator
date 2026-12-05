# Pembuat Halaman 🧁

Situs non-komersial untuk membuat **halaman link-in-bio berbasis kartu** (teks, link, gambar, video YouTube, kontak) dengan 4 tema ceria. Situs di-hosting di **GitHub Pages**. Halaman dibuat lewat **Issue GitHub** dan diproses otomatis oleh **GitHub Actions**, tanpa server sendiri.

- Halaman pengguna: `https://<domain>/page.html?id=<angka>`
- Tautan berbagi (dengan pratinjau judul dan gambar di media sosial): `https://<domain>/p/<angka>/`

## Daftar isi
1. [Cara kerja](#cara-kerja)
2. [Struktur repositori](#struktur-repositori)
3. [Pemasangan dari nol](#pemasangan-dari-nol)
4. [Menjalankan dan menguji secara lokal](#menjalankan-dan-menguji-secara-lokal)
5. [Uji end to end setelah pemasangan](#uji-end-to-end-setelah-pemasangan)
6. [Moderasi dan pemeliharaan](#moderasi-dan-pemeliharaan)
7. [Format data dan batas](#format-data-dan-batas)
8. [Keputusan kecil yang diambil](#keputusan-kecil-yang-diambil)
9. [Keamanan: bagaimana injeksi lewat isi Issue dicegah](#keamanan-bagaimana-injeksi-lewat-isi-issue-dicegah)
10. [Batasan yang diketahui](#batasan-yang-diketahui)
11. [Pemecahan masalah](#pemecahan-masalah)

## Cara kerja
```
builder.html (editor + pratinjau langsung, memakai render.js yang sama dengan page.js)
   │  tombol "Buat halaman" membuka formulir Issue yang sudah terisi
   ▼
github.com/<REPO>/issues/new?template=halaman.yml&title=[Halaman] …&data=<JSON>
   │  pengguna masuk GitHub lalu "Submit new issue"
   ▼
Actions: tambah-halaman.yml (issues.opened, judul berawalan "[Halaman]")
   │  scripts/add_page.py: parse, validasi, bersihkan, batas, tulis site/data/<id>.json + index.json
   │  commit + push ke main, bot membalas dan menutup Issue
   │  memanggil deploy.yml lewat workflow_call
   ▼
deploy.yml: make_social_pages.py membuat site/p/<id>/, lalu site/ di-deploy ke Pages
   ▼
page.html?id=<id> memuat data/<id>.json dan merender kartu
```
Halaman muncul sekitar 1 sampai 2 menit setelah Issue dikirim.

## Struktur repositori
```
config/blocklist.json            login GitHub yang diblokir
scripts/add_page.py              validator + penulis data (satu-satunya yang menulis site/data/)
scripts/make_social_pages.py     membuat site/p/<id>/index.html saat deploy (tidak di-commit)
tests/                           pytest untuk kedua skrip
.github/ISSUE_TEMPLATE/          halaman.yml (Halaman baru), laporan.yml, config.yml
.github/workflows/               tambah-halaman.yml, deploy.yml
site/                            satu-satunya folder yang dipublikasikan
  index.html                     beranda + galeri
  builder.html                   editor
  page.html                      template halaman pengguna
  config.js                      window.CONFIG = { REPO: "pemilik/nama-repo" }
  css/  base, themes, home, page, builder
  js/   render (renderer bersama), page, home, builder, effects
  data/<id>.json, data/index.json
```

## Pemasangan dari nol
Langkah-langkah ini dikerjakan pemilik di GitHub dan Cloudflare; tidak bisa diotomatiskan dari dalam repo.

### 1. Repositori
1. Buat repositori GitHub **publik** (repo privat juga bisa dengan paket berbayar, tetapi data halaman tetap publik lewat Pages).
2. Dorong isi proyek ini ke branch **`main`**. Template Issue dan workflow hanya aktif dari branch bawaan.
3. Edit `site/config.js` dan isi `REPO: "pemilik/nama-repo"` sesuai repositori.
4. Settings > General > Features: pastikan **Issues** aktif.

### 2. GitHub Actions dan Pages
1. Settings > **Pages** > Build and deployment > Source: **GitHub Actions** (bukan "Deploy from a branch").
2. Settings > **Secrets and variables > Actions > Variables** > New repository variable:
   - Nama `SITE_URL`, nilai mis. `https://domain-saya.com` (tanpa garis miring di akhir).
   - Bila belum punya domain, variabel ini boleh dikosongkan; bot memakai `https://<pemilik>.github.io/<repo>`.
3. Jalankan deploy pertama: tab **Actions** > "Deploy ke GitHub Pages" > **Run workflow** (atau cukup push ke `main`).
4. Buka alamat Pages dan pastikan beranda, `builder.html`, dan `page.html?id=1` tampil.

> Workflow mendeklarasikan izinnya sendiri (`contents: write`, `issues: write`, `pages: write`, `id-token: write`), jadi pengaturan "Workflow permissions" bawaan boleh tetap *read-only*. Bila organisasi membatasi izin GITHUB_TOKEN, izinkan izin tulis di Settings > Actions > General.

### 3. Domain sendiri lewat Cloudflare
1. Settings > Pages > **Custom domain**: isi domain (mis. `domain-saya.com`), lalu Save. Berkas `CNAME` di repo **diabaikan** pada mode GitHub Actions, jadi domain hanya diatur di sini.
2. Disarankan: verifikasi domain di Settings akun/organisasi > Pages > *Verified domains* untuk mencegah pengambilalihan domain.
3. Di Cloudflare > DNS:
   - Domain apex: record **A** ke `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (opsional **AAAA** ke `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`).
   - Subdomain `www`: record **CNAME** ke `<pemilik>.github.io`.
   - Supaya GitHub bisa menerbitkan sertifikat, set record ke **DNS only** (awan abu-abu) dulu sampai Settings > Pages menunjukkan sertifikat siap, lalu centang **Enforce HTTPS**. Setelah itu boleh dialihkan ke **Proxied** (awan oranye).
4. Cloudflare > SSL/TLS > Overview: mode **Full** (atau Full (strict) setelah sertifikat GitHub siap).
5. Cloudflare > Speed > Optimization: matikan **Rocket Loader** (mengubah tag `<script>` dan bentrok dengan CSP).
6. Cloudflare > Caching > **Cache Rules** > Create rule:
   - Jika *URI Path* *starts with* `/data/` → **Bypass cache** (atau Edge TTL pendek, mis. 60 detik).
   - Opsional: aturan serupa untuk `/p/` agar pratinjau sosial cepat diperbarui.
   - Di sisi klien, `fetch` sudah memakai `cache: "no-cache"`.
7. Isi atau perbarui variabel `SITE_URL` dengan domain final.

### Daftar periksa singkat
- [ ] Repo publik, kode di `main`
- [ ] `site/config.js` berisi `REPO` yang benar
- [ ] Issues aktif
- [ ] Pages: Source = GitHub Actions
- [ ] Variabel Actions `SITE_URL`
- [ ] Custom domain + Enforce HTTPS
- [ ] Cloudflare: DNS ke GitHub Pages, SSL Full, Rocket Loader mati, cache `/data/` pendek atau bypass

## Menjalankan dan menguji secara lokal
```bash
python3 -m http.server -d site 8000
```
Buka `http://localhost:8000/`, `http://localhost:8000/builder.html`, dan `http://localhost:8000/page.html?id=1`.

```bash
python3 -m pip install pytest
```
```bash
python3 -m pytest tests/
```
```bash
for f in site/js/*.js; do node --check "$f"; done
```
Simulasi event Issue (menulis ke folder sementara, bukan ke repo):
```bash
mkdir -p /tmp/uji && cp -r site/data /tmp/uji/data
```
```bash
GITHUB_EVENT_PATH=event.json GITHUB_OUTPUT=/tmp/uji/out.txt python3 scripts/add_page.py --data-dir /tmp/uji/data
```
(`event.json` berbentuk `{"issue": {"title": "[Halaman] …", "body": "### Data\n\n```json\n{…}\n```", "user": {"login": "nama"}}}`.)

## Uji end to end setelah pemasangan
Kerjakan setelah langkah pemasangan selesai:
1. Buka `builder.html`, tekan **Isi contoh**, lalu **Buat halaman**. Kirim Issue di tab GitHub yang terbuka.
2. Di tab Actions, workflow "Tambah halaman" harus hijau, lalu job `deploy` berjalan.
3. Bot membalas di Issue dengan alamat halaman dan menutup Issue; ada commit "Tambah halaman N" di `main`.
4. Setelah 1 sampai 2 menit, `page.html?id=N` dan `p/N/` terbuka, dan halaman muncul di galeri beranda.
5. Ulangi dengan data tidak valid: buat Issue dari template "Halaman baru" lalu tempel `{"judul": "", "kartu": []}` di kolom Data. Bot harus membalas "Gagal: …", menutup Issue, dan **tidak** ada commit.
6. Buat Issue biasa dengan judul tanpa `[Halaman]` (mis. dari template Laporan): workflow dilewati dan Issue tidak diubah.

## Moderasi dan pemeliharaan
- **Moderasi otomatis.** Semua aturan di `scripts/add_page.py`: batas panjang, hanya `https`, maksimal 10 halaman per akun, 5000 halaman total, akun GitHub minimal berumur 7 hari, akun bot ditolak.
- **Memblokir akun.** Tambahkan login ke `config/blocklist.json` (tidak peka huruf besar/kecil), mis. `["spammer1", "spammer2"]`, lalu commit.
- **Laporan.** Tautan "Laporkan" di tiap halaman membuka template `laporan.yml` dengan nomor halaman terisi. Laporan tidak diproses otomatis.
- **Menghapus halaman.** Hapus `site/data/<id>.json`, susun ulang indeks, lalu commit dan push (push ke `main` memicu deploy):
  ```bash
  python3 scripts/add_page.py --bangun-ulang-indeks
  ```
  Indeks juga tersusun ulang otomatis saat halaman berikutnya dibuat. Halaman `p/<id>/` ikut hilang pada deploy berikutnya. Data tetap ada di riwayat git (repo publik).

## Format data dan batas
`site/data/<id>.json`:
```json
{
  "id": 12,
  "pemilik": "login-github",
  "judul": "Nama atau judul halaman",
  "bio": "Deskripsi singkat",
  "tema": "sunny",
  "kartu": [
    { "tipe": "teks",    "isi": "Halo, saya ..." },
    { "tipe": "link",    "label": "Instagram", "url": "https://instagram.com/akun", "emoji": "📸" },
    { "tipe": "gambar",  "url": "https://contoh.com/foto.jpg", "alt": "Deskripsi gambar" },
    { "tipe": "youtube", "id": "dQw4w9WgXcQ" },
    { "tipe": "kontak",  "email": "a@b.com", "whatsapp": "+628123456789" }
  ],
  "dibuat": "2026-12-05T08:00:00Z"
}
```
`id`, `pemilik` (= login pembuat Issue), dan `dibuat` selalu diisi Actions. `site/data/index.json` berisi `[{id, judul, tema, dibuat}]` urut menaik.

| Field | Aturan |
|---|---|
| `judul` | wajib, 1 sampai 60 karakter |
| `bio` | opsional, maks 200 |
| `tema` | `sunny`, `bubblegum`, `mint`, `sky` |
| `kartu` | 1 sampai 12; tipe `teks`, `link`, `gambar`, `youtube`, `kontak` |
| `teks.isi` | 1 sampai 500 |
| `link` | `label` 1 sampai 60, `url` https maks 500, `emoji` opsional maks 4 |
| `gambar` | `url` https maks 500, `alt` maks 120 |
| `youtube.id` | `^[A-Za-z0-9_-]{11}$` |
| `kontak` | `email` sederhana, `whatsapp` `^\+?[0-9]{8,15}$`, minimal salah satu |
| Ukuran JSON | maks 20 KB |

## Keputusan kecil yang diambil
| Topik | Keputusan |
|---|---|
| Tema tidak dikenal | **Ditolak** ("Tema tidak dikenal"). Bila field `tema` tidak ada sama sekali, dipakai `sunny`. |
| Panjang teks | Dihitung per code point (Python `len`, JS `[...s].length`), jadi batasnya sama di editor dan validator. |
| Pembersihan teks | NFC, buang karakter kontrol (kecuali `\n`, `\t`), buang karakter tak terlihat yang menipu (tanda arah bidi, zero-width space, BOM). ZWJ dipertahankan untuk emoji gabungan. Judul, label, alt: baris baru diganti spasi. |
| URL | Hanya `https://` mutlak; ditolak bila mengandung spasi, karakter kontrol/format, `\`, `user@host`, atau host tanpa titik. Editor otomatis menambahkan `https://` dan mengubah `http://` menjadi `https://` saat isian ditinggalkan. |
| YouTube | Editor menerima tautan YouTube dan mengambil ID-nya; yang dikirim tetap hanya ID. |
| WhatsApp | Editor membuang spasi, tanda hubung, dan kurung sebelum dikirim. |
| Kartu kontak | Wajib berisi minimal satu dari email atau WhatsApp. |
| Tipe kartu asing | Seluruh kiriman ditolak (bukan sekadar dilewati), dengan nomor kartu di pesan galat. |
| Umur akun | Akun GitHub yang lebih muda dari 7 hari ditolak. Bila tanggal akun gagal diambil, pemeriksaan dilewati. |
| Akun bot | Ditolak. |
| `index.json` | Disusun ulang dari semua berkas `<id>.json` setiap kali halaman ditambah. |
| Data panjang | Bila URL Issue > 7000 karakter, editor tidak membuka tab otomatis: JSON disalin ke clipboard, petunjuk ditampilkan, dan tombol **Buka formulir GitHub** membuka formulir tanpa data (dibuka lewat klik pengguna agar tidak diblokir pemblokir pop-up). |
| Pratinjau editor | Hanya tampilan (`inert`): tautan di dalamnya tidak bisa diklik agar pengguna tidak tak sengaja meninggalkan editor. |
| Mode geser kartu | Tidak dibuat; transisi pegas dipakai saat kartu muncul dan saat diurutkan di editor. |
| Laporan | Template Issue `laporan.yml`; diabaikan workflow karena judulnya `[Laporan]`. |
| Indeks mesin pencari | `page.html` dan `p/<id>/` memakai `noindex`; beranda dan editor boleh diindeks. |
| CSP | Semua halaman memakai Content-Security-Policy ketat (skrip hanya dari situs sendiri, iframe hanya `youtube-nocookie.com`, tanpa gaya inline di HTML). |
| Animasi | Bisa dijeda dari tombol di kaki beranda; mati otomatis bila `prefers-reduced-motion`. Kursor kustom hanya untuk mouse di desktop. |

## Keamanan: bagaimana injeksi lewat isi Issue dicegah
Isi Issue (judul dan body) ditulis siapa saja yang punya akun GitHub, jadi seluruhnya dianggap **tidak tepercaya**.

1. **Tidak ada interpolasi isi Issue ke shell.** Di `tambah-halaman.yml` tidak ada `${{ github.event.issue.title }}` atau `${{ github.event.issue.body }}` di dalam `run:`. Satu-satunya pemakaian judul ada di `if:` tingkat job (`startsWith(...)`), yang dievaluasi mesin ekspresi Actions dan tidak pernah dijalankan shell.
2. **Body dibaca dari berkas.** `scripts/add_page.py` membaca event dari `GITHUB_EVENT_PATH` (JSON milik runner), lalu mem-parse body dengan `json.loads`. Tidak ada `eval`, `subprocess`, atau shell.
3. **Output antar langkah hanya buatan skrip.** Ke `GITHUB_OUTPUT` hanya ditulis `status` (`ok`/`gagal`/`skip`), `id` (angka yang dihitung skrip), dan `pesan` dari kamus `PESAN` yang tetap (paling banyak ditambah nomor kartu berupa angka). Tidak ada potongan input pengguna, sehingga baris output tidak bisa disisipi (mis. `\nstatus=ok`).
4. **Nilai antar langkah lewat `env:`.** Langkah commit dan balasan membaca `ID_HALAMAN`, `STATUS`, `PESAN` dari variabel lingkungan yang dikutip (`"$PESAN"`), bukan dari `${{ }}` di dalam skrip. Login GitHub untuk cek umur akun juga lewat `env:`, dan karakternya memang dibatasi GitHub.
5. **Data disimpan sebagai data.** Field asing dibuang, `id`/`pemilik`/`dibuat` selalu dibuat skrip, dan semua batas ditegakkan sebelum berkas ditulis.
6. **Render aman.** `render.js` hanya memakai `textContent`/`createElement`/`setAttribute`, memvalidasi ulang URL `https`, dan halaman dilindungi CSP. Payload seperti `<script>` atau `"><img onerror>` tampil sebagai teks biasa. `make_social_pages.py` meng-escape semua nilai dengan `html.escape(quote=True)` dan halaman `p/<id>/` memakai CSP `default-src 'none'`.

Tes di `tests/` mencakup payload berbahaya (URL `javascript:`/`data:`, karakter kontrol, bidi, `user@host`, JSON sangat besar atau sangat dalam, kunci ganda, NaN, HTML di semua field) dan memastikan pesan galat tidak pernah memuat input pengguna.

## Batasan yang diketahui
- Pembuat halaman wajib punya **akun GitHub**.
- Ada **jeda 1 sampai 2 menit** antara Issue dikirim dan halaman muncul.
- **Semua data publik** (repo, Issue, dan riwayat git), dan pemilik halaman tercatat sebagai login GitHub.
- Gambar hanya URL eksternal; bisa rusak bila sumbernya menghapus atau memblokir hotlink (halaman menampilkan placeholder).
- Pratinjau sosial hanya lewat `p/<id>/`; `page.html` dirender JavaScript.
- Tidak ada edit/hapus oleh pengguna.
- Batas repo Pages sekitar 1 GB, dan kuota build/trafik Pages berlaku (cukup untuk ribuan halaman teks).

## Pemecahan masalah
| Gejala | Penyebab umum |
|---|---|
| Formulir Issue kosong / template tidak muncul | Template harus ada di branch bawaan (`main`); periksa `site/config.js` (`REPO`). |
| Workflow tidak berjalan | Judul Issue harus berawalan `[Halaman]`; Actions harus aktif di repo. |
| Bot gagal commit ("gangguan sementara") | Branch `main` dilindungi aturan yang melarang push oleh `github-actions[bot]`; izinkan atau buat pengecualian. |
| Job deploy gagal "environment protection" | Settings > Environments > `github-pages`: izinkan branch `main`. |
| Halaman baru 404 lebih dari beberapa menit | Cache Cloudflare untuk `/data/` belum di-bypass, atau deploy gagal (lihat tab Actions). |
| Galeri tidak berubah | Sama seperti di atas; `index.json` juga di `/data/`. |
| Situs rusak setelah memakai Cloudflare | Rocket Loader masih aktif. |
