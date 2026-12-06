# Pembuat Halaman 🧁

Situs non-komersial untuk membuat **halaman link-in-bio berbasis kartu** (teks, link, gambar, video YouTube, kontak) dengan 4 tema ceria. Situs di-hosting di **GitHub Pages**. Halaman dibuat lewat **Issue GitHub** dan diproses otomatis oleh **GitHub Actions**, tanpa server sendiri.

- Halaman pengguna: `https://<domain>/page.html?id=<angka>`
- Tautan berbagi (dengan pratinjau judul dan gambar di media sosial): `https://<domain>/p/<angka>/`
- Edit halaman: `https://<domain>/builder.html?edit=<angka>`

## Daftar isi
1. [Cara kerja](#cara-kerja)
2. [Struktur repositori](#struktur-repositori)
3. [Pemasangan dari nol](#pemasangan-dari-nol)
4. [Menjalankan dan menguji secara lokal](#menjalankan-dan-menguji-secara-lokal)
5. [Uji end to end setelah pemasangan](#uji-end-to-end-setelah-pemasangan)
6. [Edit dan hapus halaman](#edit-dan-hapus-halaman)
7. [Jalur Cloudflare Worker (tanpa akun GitHub)](#jalur-cloudflare-worker-tanpa-akun-github)
8. [Moderasi dan pemeliharaan](#moderasi-dan-pemeliharaan)
9. [Format data dan batas](#format-data-dan-batas)
10. [Keputusan kecil yang diambil](#keputusan-kecil-yang-diambil)
11. [Keamanan: bagaimana injeksi lewat isi Issue dicegah](#keamanan-bagaimana-injeksi-lewat-isi-issue-dicegah)
12. [Batasan yang diketahui](#batasan-yang-diketahui)
13. [Pemecahan masalah](#pemecahan-masalah)

## Cara kerja
```
builder.html (editor + pratinjau langsung, memakai render.js yang sama dengan page.js)
   │  tombol "Buat halaman" membuka formulir Issue yang sudah terisi
   ▼
github.com/<REPO>/issues/new?template=halaman.yml&title=[Halaman] …&data=<JSON>
   │  pengguna masuk GitHub lalu "Submit new issue"
   ▼
Actions: tambah-halaman.yml (issues.opened, judul berawalan "[Halaman]", "[Edit]", atau "[Hapus]")
   │  scripts/add_page.py: parse, validasi, bersihkan, batas, tulis site/data/<id>.json + index.json
   │  commit + push ke main, bot membalas dan menutup Issue
   │  memanggil deploy.yml lewat workflow_call
   ▼
deploy.yml: salin site/ ke _site/, validasi ulang data + susun index.json,
            make_social_pages.py membuat _site/p/<id>/, lalu _site/ di-deploy ke Pages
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
.github/ISSUE_TEMPLATE/          halaman.yml, edit.yml, hapus.yml, laporan.yml, config.yml
.github/workflows/               tambah-halaman.yml, hapus-halaman.yml (pemilik repo), deploy.yml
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
**Memakai subdomain** (mis. `halaman.domain.com`, cara yang disarankan):
1. Cloudflare > DNS > Add record: **CNAME**, Name `halaman`, Target `<pemilik>.github.io` (tanpa nama repo), Proxy status **DNS only**.
2. Repo ini > Settings > Pages > Custom domain: `halaman.domain.com`. Tunggu sertifikat terbit, lalu centang **Enforce HTTPS**.
3. Variabel `SITE_URL` = `https://halaman.domain.com`.

Beberapa subdomain boleh sama-sama mengarah (CNAME) ke `<pemilik>.github.io`, mis. `porto.domain.com` untuk repo portofolio dan `halaman.domain.com` untuk repo ini. GitHub memilih repo berdasarkan Custom domain di Settings > Pages tiap repo. Satu subdomain hanya bisa dipakai satu repo. Situs ini memakai jalur relatif, jadi berjalan baik di root subdomain maupun di `<pemilik>.github.io/<repo>/`.

Dengan **DNS only**, sertifikat HTTPS dari GitHub terbit dan diperpanjang tanpa hambatan, dan pengaturan Cloudflare di bawah (SSL, Rocket Loader, cache) tidak berlaku karena lalu lintas tidak lewat Cloudflare. Bila ingin **Proxied**, aktifkan setelah sertifikat terbit lalu ikuti langkah 4 sampai 6 di bawah.

**Memakai domain utama (apex)** seperti `domain.com`:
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
6. Buat Issue biasa dengan judul tanpa `[Halaman]`/`[Edit]`/`[Hapus]` (mis. dari template Laporan): workflow dilewati dan Issue tidak diubah.
7. Buka `page.html?id=N` > **Edit**, ubah judul, **Kirim perubahan**, lalu kirim Issue. Halaman berubah setelah 1 sampai 2 menit.
8. Dari akun GitHub lain (bukan pembuat dan bukan kolaborator), kirim Issue `[Edit]` untuk halaman yang sama. Bot harus menolak.
9. Tab Actions > **Hapus halaman** > Run workflow dengan nomor halaman uji. Halaman hilang dari situs dan galeri.

## Edit dan hapus halaman
| Siapa | Edit | Hapus |
|---|---|---|
| **Pembuat halaman** (akun GitHub yang membuatnya) | Tautan **Edit** di kaki halaman, atau `builder.html?edit=<id>`, lalu **Kirim perubahan**. Ini membuka Issue `[Edit]` yang terisi otomatis. | Tautan **Hapus** di kaki halaman (atau di editor), lalu kirim Issue `[Hapus]`. |
| **Pemilik/pengelola repo** (OWNER, MEMBER, COLLABORATOR) | Sama seperti di atas, untuk halaman siapa pun; **atau** edit `site/data/<id>.json` langsung di github.com (ikon pensil > Commit). | Tab **Actions** > **Hapus halaman** > Run workflow > isi nomor; **atau** Issue `[Hapus]`; **atau** hapus berkasnya di github.com. |

Cara kerjanya:
- Bot memeriksa izin dari data GitHub, bukan dari isi Issue: login pembuat Issue harus sama dengan `pemilik` halaman (tidak peka huruf besar/kecil), atau `author_association` Issue adalah `OWNER`, `MEMBER`, atau `COLLABORATOR`. Selain itu ditolak dengan "Hanya pembuat halaman atau pengelola repo …".
- Edit mempertahankan `id`, `pemilik`, dan `dibuat`, lalu menambah `diubah`. Isi baru divalidasi dengan aturan yang sama seperti halaman baru. Edit tidak terkena kuota 10 halaman.
- Workflow **Hapus halaman** hanya bisa dijalankan orang dengan akses tulis ke repo.
- Setiap deploy menyalin `site/` ke `_site/`, memvalidasi ulang semua berkas data, dan menyusun ulang `index.json`. Kalau pemilik salah ketik saat mengedit JSON manual, berkas itu **dilewati** (muncul sebagai peringatan di log Actions) dan situs tetap terbit. Perbaiki berkasnya, maka halaman muncul lagi pada deploy berikutnya.
- Akun yang diblokir tidak bisa mengedit atau menghapus lewat Issue, walau pembuat halaman.
- Repo ini publik, jadi isi lama halaman yang diedit atau dihapus tetap tercatat di riwayat git.

## Jalur Cloudflare Worker (tanpa akun GitHub)

Bila `API` dan `TURNSTILE_SITEKEY` diisi di `site/config.js`, editor mengirim halaman lewat Worker di folder `worker/`, bukan lewat Issue:

```
builder.html ──POST /kirim──▶ Worker (captcha Turnstile + batas laju per IP)
             ──repository_dispatch──▶ worker-halaman.yml ──▶ add_page.py ──▶ commit + deploy
builder.html ──GET /status?tiket=…──▶ Worker ──▶ GitHub API (hasil run + nomor halaman)
```

- Pengunjung **tidak perlu akun GitHub**. Saat membuat halaman, Worker memberi **kode edit** acak (128 bit) yang tampil sekali. Yang disimpan di data hanya hash SHA-256-nya (`kode_hash`); kode mentah tidak pernah sampai ke GitHub.
- Edit dan hapus dilakukan di editor (`builder.html?edit=<id>`) dengan kode itu. Tautan kelola `builder.html?edit=<id>#kode=…` mengisi kode otomatis (bagian `#` tidak dikirim ke server).
- Halaman dari Worker punya `pemilik` kosong. Halaman lama dari Issue tetap diedit lewat Issue. Pemilik repo tetap bisa memakai Issue `[Edit]`/`[Hapus]`, workflow **Hapus halaman**, atau mengedit JSON langsung untuk halaman mana pun.
- Jalur Issue tetap ada sebagai cadangan: kosongkan `API` di `config.js` untuk kembali memakainya.
- **Kode admin** (opsional): isi secret `ADMIN_KODE` di Worker. Kode ini berlaku sebagai kode edit untuk **semua** halaman, termasuk halaman lama dari Issue. Worker hanya meneruskan tanda `admin: true` ke Actions; kode admin tidak pernah ditulis ke repo, tidak disimpan di peramban, dan tidak dimasukkan ke tautan kelola. Ganti kapan saja dengan mengubah secret itu.

### Pemasangan Worker
1. **Token GitHub** (fine-grained): hanya repo ini, izin **Contents: Read and write** dan **Actions: Read-only**.
2. **Turnstile**: buat widget untuk hostname situs, mode *Managed*. Site key ke `site/config.js`, secret key ke Worker.
3. **Worker** di Cloudflare: *Workers & Pages* → *Create application* → *Import a repository* → pilih repo ini, lalu atur:
   - **Project name:** `halaman-api` (harus sama dengan `name` di `worker/wrangler.toml`)
   - **Root directory / Path:** `worker`
   - **Build watch paths** (Settings → Build): include `worker/*`. Wajib, agar commit data halaman tidak memicu build.
4. Di Worker → *Settings* → *Variables and Secrets*, tambahkan **Secret** `GITHUB_TOKEN`, `TURNSTILE_SECRET`, dan (opsional) `ADMIN_KODE`. Jangan menambahkan `REPO` atau `ASAL_DIIZINKAN` di dashboard: nilai dashboard menimpa `wrangler.toml`. `REPO` dan `ASAL_DIIZINKAN` diatur di `wrangler.toml` (nilai di sana menimpa dashboard saat deploy).
5. Domain `api.<domain>` dipasang otomatis dari `routes` di `wrangler.toml`. Pastikan alamat ini juga ada di `connect-src` CSP `site/builder.html`.
6. Uji: buka `https://api.<domain>/`, harus membalas `{"ok":true,...}`.

Alternatif tanpa Git: buat Worker *Hello World*, lalu tempel isi `worker/src/index.js` di *Edit code*. Dengan cara ini binding batas laju tidak terpasang (Worker tetap jalan; captcha masih aktif), dan `REPO` serta `ASAL_DIIZINKAN` harus diisi sebagai variabel di dashboard.

Biaya: paket gratis Cloudflare (100.000 request/hari) dan GitHub Actions (gratis untuk repo publik) sudah cukup.

## Moderasi dan pemeliharaan
- **Moderasi otomatis.** Semua aturan di `scripts/add_page.py`: batas panjang, hanya `https`, maksimal 10 halaman per akun, 5000 halaman total, akun GitHub minimal berumur 7 hari, akun bot ditolak.
- **Memblokir akun.** Tambahkan login ke `config/blocklist.json` (tidak peka huruf besar/kecil), mis. `["spammer1", "spammer2"]`, lalu commit.
- **Laporan.** Tautan "Laporkan" di tiap halaman membuka template `laporan.yml` dengan nomor halaman terisi. Laporan tidak diproses otomatis.
- **Menghapus atau mengedit halaman** dijelaskan di [Edit dan hapus halaman](#edit-dan-hapus-halaman). `index.json` di situs selalu disusun ulang saat deploy. Untuk merapikan berkas `index.json` di repo setelah menghapus manual (opsional):
  ```bash
  python3 scripts/add_page.py --bangun-ulang-indeks
  ```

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
`id`, `pemilik` (= login pembuat Issue), `dibuat`, dan `diubah` (hanya setelah diedit) selalu diisi Actions. `site/data/index.json` berisi `[{id, judul, tema, dibuat}]` urut menaik.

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
| Edit/hapus | Ditambahkan atas permintaan pemilik (semula di luar cakupan). Izin dicek dari `issue.user.login` dan `author_association`, keduanya dari GitHub. Mode edit di editor tidak menyimpan draf, supaya draf halaman baru tidak tertimpa. |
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
6. **Izin edit/hapus dari GitHub, bukan dari isi Issue.** Nomor halaman di Issue boleh diisi apa saja, tetapi perubahan hanya diterima bila `issue.user.login` (diisi GitHub) sama dengan `pemilik` di berkas, atau `author_association` adalah OWNER/MEMBER/COLLABORATOR. Nomor halaman divalidasi `^[1-9][0-9]{0,5}$` sebelum dipakai sebagai nama berkas, jadi tidak bisa menunjuk berkas lain. Input workflow **Hapus halaman** juga lewat `env:` dan divalidasi dengan pola yang sama.
7. **Render aman.** `render.js` hanya memakai `textContent`/`createElement`/`setAttribute`, memvalidasi ulang URL `https`, dan halaman dilindungi CSP. Payload seperti `<script>` atau `"><img onerror>` tampil sebagai teks biasa. `make_social_pages.py` meng-escape semua nilai dengan `html.escape(quote=True)` dan halaman `p/<id>/` memakai CSP `default-src 'none'`.

Tes di `tests/` mencakup payload berbahaya (URL `javascript:`/`data:`, karakter kontrol, bidi, `user@host`, JSON sangat besar atau sangat dalam, kunci ganda, NaN, HTML di semua field) dan memastikan pesan galat tidak pernah memuat input pengguna.

## Batasan yang diketahui
- Pembuat halaman wajib punya **akun GitHub**.
- Ada **jeda 1 sampai 2 menit** antara Issue dikirim dan halaman muncul.
- **Semua data publik** (repo, Issue, dan riwayat git), dan pemilik halaman tercatat sebagai login GitHub.
- Gambar hanya URL eksternal; bisa rusak bila sumbernya menghapus atau memblokir hotlink (halaman menampilkan placeholder).
- Pratinjau sosial hanya lewat `p/<id>/`; `page.html` dirender JavaScript.
- Edit dan hapus lewat Issue juga butuh akun GitHub dan jeda 1 sampai 2 menit. Isi lama tetap ada di riwayat git.
- Batas repo Pages sekitar 1 GB, dan kuota build/trafik Pages berlaku (cukup untuk ribuan halaman teks).

## Pemecahan masalah
| Gejala | Penyebab umum |
|---|---|
| Halaman yang diedit manual hilang dari situs | Berkas JSON tidak valid; lihat peringatan "Berkas data tidak valid" di log job deploy. |
| Edit ditolak "Hanya pembuat halaman…" | Issue dikirim dari akun GitHub yang berbeda dengan pembuat halaman. |
| Formulir Issue kosong / template tidak muncul | Template harus ada di branch bawaan (`main`); periksa `site/config.js` (`REPO`). |
| Workflow tidak berjalan | Judul Issue harus berawalan `[Halaman]`; Actions harus aktif di repo. |
| Bot gagal commit ("gangguan sementara") | Branch `main` dilindungi aturan yang melarang push oleh `github-actions[bot]`; izinkan atau buat pengecualian. |
| Job deploy gagal "environment protection" | Settings > Environments > `github-pages`: izinkan branch `main`. |
| Halaman baru 404 lebih dari beberapa menit | Cache Cloudflare untuk `/data/` belum di-bypass, atau deploy gagal (lihat tab Actions). |
| Galeri tidak berubah | Sama seperti di atas; `index.json` juga di `/data/`. |
| Situs rusak setelah memakai Cloudflare | Rocket Loader masih aktif. |
