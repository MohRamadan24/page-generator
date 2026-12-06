// Worker Pembuat Halaman: menerima kiriman dari editor, memeriksa captcha
// Turnstile dan batas laju, lalu memicu GitHub Actions lewat repository_dispatch.
// Validasi otoritatif tetap di scripts/add_page.py. REPO dan ASAL_DIIZINKAN dari wrangler.toml.
//
// POST /kirim   {aksi: "buat"|"edit"|"hapus", data?, id?, kode?, turnstile}
//               → 202 {tiket, kode?}   (kode hanya untuk "buat", tampil SEKALI)
// GET  /status?tiket=<16 heksa>
//               → {status: "antri"|"proses"|"ok"|"gagal", id?}

const MAKS_BODY = 32 * 1024;
const MAKS_DATA = 20 * 1024;
const RE_ID = /^[1-9][0-9]{0,5}$/;
const RE_KODE = /^[A-Za-z0-9_-]{22}$/;
const MAKS_KODE = 128;
const RE_TIKET = /^[0-9a-f]{16}$/;
const AKSI = new Set(["buat", "edit", "hapus"]);

export default {
  async fetch(req, env) {
    const asal = req.headers.get("Origin") ?? "";
    const diizinkan = String(env.ASAL_DIIZINKAN ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const cors = diizinkan.includes(asal)
      ? { "Access-Control-Allow-Origin": asal, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
      : { Vary: "Origin" };
    const balas = (status, isi) =>
      new Response(JSON.stringify(isi), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors } });

    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (url.pathname === "/" && req.method === "GET") return balas(200, { ok: true, layanan: "Pembuat Halaman" });
    // /status boleh dibuka langsung di browser (tanpa Origin) untuk pemeriksaan; tiket tidak rahasia.
    const bebasAsal = url.pathname === "/status" && req.method === "GET" && !asal;
    if (!diizinkan.includes(asal) && !bebasAsal) return balas(403, { galat: "Asal permintaan tidak diizinkan." });
    if (!env.GITHUB_TOKEN || !env.REPO) return balas(500, { galat: "Worker belum dikonfigurasi." });

    const ip = req.headers.get("CF-Connecting-IP") ?? "tanpa-ip";
    try {
      if (url.pathname === "/kirim" && req.method === "POST") {
        if (!(await bolehLewat(env.BATAS_KIRIM, ip))) return balas(429, { galat: "Terlalu banyak kiriman. Tunggu satu menit lalu coba lagi." });
        return await kirim(req, env, ip, balas);
      }
      if (url.pathname === "/status" && req.method === "GET") {
        if (!(await bolehLewat(env.BATAS_STATUS, ip))) return balas(429, { galat: "Terlalu sering memeriksa status." });
        return await status(url, env, balas);
      }
    } catch (err) {
      console.error(err);
      return balas(502, { galat: "Gangguan saat menghubungi GitHub. Coba lagi sebentar." });
    }
    return balas(404, { galat: "Tidak ditemukan." });
  },
};

async function bolehLewat(pembatas, kunci) {
  if (!pembatas?.limit) return true; // binding tidak ada (mis. kode ditempel di dashboard)
  const { success } = await pembatas.limit({ key: kunci });
  return success;
}

async function kirim(req, env, ip, balas) {
  const mentah = await req.text();
  if (mentah.length > MAKS_BODY) return balas(413, { galat: "Data terlalu besar (maksimal 20 KB)." });
  let b;
  try {
    b = JSON.parse(mentah);
  } catch {
    return balas(400, { galat: "Permintaan tidak valid." });
  }
  if (!b || typeof b !== "object" || !AKSI.has(b.aksi)) return balas(400, { galat: "Permintaan tidak valid." });

  if (!(await captchaLolos(b.turnstile, ip, env))) return balas(403, { galat: "Verifikasi anti-robot gagal. Muat ulang halaman lalu coba lagi." });

  const payload = { aksi: b.aksi, tiket: heksAcak(8) };
  let kode = null;
  if (b.aksi === "buat") {
    kode = kodeAcak();
  } else {
    if (typeof b.id !== "string" || !RE_ID.test(b.id)) return balas(400, { galat: "Nomor halaman tidak valid." });
    if (typeof b.kode !== "string" || !b.kode.trim() || b.kode.length > MAKS_KODE) return balas(400, { galat: "Kode edit tidak valid." });
    kode = b.kode.trim();
    payload.id = b.id;
    // Kode admin (secret ADMIN_KODE) berlaku sebagai kode edit untuk semua halaman.
    if (env.ADMIN_KODE && (await samaAman(kode, env.ADMIN_KODE))) payload.admin = true;
    else if (!RE_KODE.test(kode)) return balas(400, { galat: "Kode edit tidak valid." });
  }
  // Kode mentah tidak pernah dikirim ke GitHub; hanya hash-nya.
  payload.kode_hash = await sha256(kode);

  if (b.aksi !== "hapus") {
    if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) return balas(400, { galat: "Data halaman tidak valid." });
    const teks = JSON.stringify(b.data);
    if (new TextEncoder().encode(teks).length > MAKS_DATA) return balas(413, { galat: "Data terlalu besar (maksimal 20 KB)." });
    payload.data = teks;
  }

  const res = await gh(env, `/repos/${env.REPO}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ event_type: "halaman", client_payload: payload }),
  });
  if (res.status !== 204) {
    console.error("dispatch gagal", res.status, await res.text());
    return balas(502, { galat: "Gagal meneruskan ke GitHub. Coba lagi sebentar." });
  }
  return balas(202, b.aksi === "buat" ? { tiket: payload.tiket, kode } : { tiket: payload.tiket });
}

async function status(url, env, balas) {
  const tiket = url.searchParams.get("tiket") ?? "";
  if (!RE_TIKET.test(tiket)) return balas(400, { galat: "Tiket tidak valid." });

  const rRuns = await gh(env, `/repos/${env.REPO}/actions/runs?event=repository_dispatch&per_page=50`);
  if (!rRuns.ok) {
    console.error("daftar run ditolak", rRuns.status, await rRuns.text());
    return balas(502, { status: "galat", galat: "GitHub menolak membaca daftar run. Periksa izin Actions: Read-only pada token.", kode_github: rRuns.status });
  }
  const runs = await rRuns.json();
  const run = runs.workflow_runs?.find((r) => r.display_title === `halaman ${tiket}`);
  if (!run) return balas(200, { status: "antri" });

  const rJobs = await gh(env, `/repos/${env.REPO}/actions/runs/${run.id}/jobs`);
  if (!rJobs.ok) return balas(502, { status: "galat", galat: "GitHub menolak membaca job.", kode_github: rJobs.status });
  const jobs = await rJobs.json();
  const job = jobs.jobs?.find((j) => j.name === "proses");
  if (!job || job.status !== "completed") return balas(200, { status: "proses" });
  if (job.conclusion !== "success") return balas(200, { status: "gagal" });

  // Cari nomor halaman lewat tiket di index.json (cabang utama).
  const r = await gh(env, `/repos/${env.REPO}/contents/site/data/index.json`, { headers: { Accept: "application/vnd.github.raw+json" } });
  if (!r.ok) console.error("index.json ditolak", r.status);
  const indeks = r.ok ? await r.json() : [];
  const e = Array.isArray(indeks) ? indeks.find((x) => x?.tiket === tiket) : null;
  return balas(200, e ? { status: "ok", id: e.id } : { status: "ok" });
}

async function captchaLolos(token, ip, env) {
  if (typeof token !== "string" || !token || token.length > 2048 || !env.TURNSTILE_SECRET) return false;
  const f = new FormData();
  f.append("secret", env.TURNSTILE_SECRET);
  f.append("response", token);
  f.append("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: f });
  const j = await r.json();
  return j.success === true;
}

function gh(env, jalur, init = {}) {
  return fetch(`https://api.github.com${jalur}`, {
    // Jangan pernah memakai jawaban lama dari cache: status run harus selalu terbaru.
    cache: "no-store",
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "pembuat-halaman-worker",
      ...(init.headers ?? {}),
    },
  });
}

function heksAcak(n) {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 16 byte acak → 22 karakter base64url (128 bit).
function kodeAcak() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Bandingkan lewat hash agar waktu perbandingan tidak bergantung pada isi kode.
async function samaAman(a, b) {
  const [ha, hb] = await Promise.all([sha256(a), sha256(b)]);
  let beda = 0;
  for (let i = 0; i < ha.length; i++) beda |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return beda === 0;
}

async function sha256(teks) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(teks));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
