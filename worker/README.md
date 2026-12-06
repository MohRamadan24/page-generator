# Worker Pembuat Halaman

Perantara antara editor (`site/builder.html`) dan GitHub Actions. Di-deploy otomatis oleh Cloudflare Workers Builds setiap ada perubahan di folder ini (root directory `worker`, build watch path `worker/*`).

- `POST /kirim`: periksa asal, batas laju per IP, dan captcha Turnstile, lalu `repository_dispatch` ke `.github/workflows/worker-halaman.yml`.
- `GET /status?tiket=…`: hasil proses dan nomor halaman baru.

Secret (isi di dashboard, jangan di sini): `GITHUB_TOKEN` (fine-grained, repo ini saja, Contents: Read and write, Actions: Read-only) dan `TURNSTILE_SECRET`. Nilai lain ada di `wrangler.toml`. Panduan lengkap ada di README utama, bagian "Jalur Cloudflare Worker".
