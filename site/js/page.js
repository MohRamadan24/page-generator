// page.js: memuat data/<id>.json lalu merender halaman pengguna.
import { renderHalaman } from "./render.js";
import { tandaiJs, pasangEfek, konfeti } from "./effects.js";

tandaiJs();

const WARNA_TEMA = { sunny: "#fff7e6", bubblegum: "#fff0f7", mint: "#eefbf5", sky: "#eef6ff" };

// Pesan galat tetap (tidak pernah memuat input pengguna).
const GALAT = {
  alamat: {
    emoji: "🧭",
    judul: "Alamat halaman tidak valid",
    teks: "Tautan yang kamu buka sepertinya salah ketik. Periksa lagi nomor halamannya, ya.",
  },
  hilang: {
    emoji: "🫥",
    judul: "Halaman tidak ditemukan",
    teks: "Halaman ini tidak ada, sudah dihapus, atau baru dibuat dan masih diproses (tunggu 1 sampai 2 menit).",
  },
  jaringan: {
    emoji: "📡",
    judul: "Gagal memuat halaman",
    teks: "Ada gangguan saat memuat data. Coba muat ulang sebentar lagi.",
  },
};

const main = document.getElementById("halaman");
const repo = window.CONFIG?.REPO ?? "";

function aturTautanLaporkan(id) {
  const a = document.getElementById("tautan-laporkan");
  if (!a || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return;
  const q = new URLSearchParams({ template: "laporan.yml", title: `[Laporan] Halaman ${id}` });
  if (id) q.set("id_halaman", String(id));
  a.href = `https://github.com/${repo}/issues/new?${q}`;
}

function aturTautanKelola(id, viaWorker) {
  const kotak = document.getElementById("kelola");
  if (!kotak) return;
  document.getElementById("tautan-edit").href = `builder.html?edit=${id}`;
  if (viaWorker) {
    // Halaman dari Worker: hapus juga dilakukan di editor (perlu kode edit).
    const h = document.getElementById("tautan-hapus");
    h.href = `builder.html?edit=${id}`;
    h.removeAttribute("target");
    h.querySelector(".sr-only")?.remove();
    kotak.hidden = false;
    return;
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return;
  const q = new URLSearchParams({ template: "hapus.yml", title: `[Hapus] Halaman ${id}`, id_halaman: String(id) });
  document.getElementById("tautan-hapus").href = `https://github.com/${repo}/issues/new?${q}`;
  kotak.hidden = false;
}

/** Tombol "Salin tautan": memakai alamat pratinjau sosial p/<id>/ (judul dan gambar
 *  muncul saat dibagikan di WhatsApp dan media sosial). */
function aturSalinTautan(id) {
  const kotak = document.getElementById("bagikan");
  const tombol = document.getElementById("tombol-salin-tautan");
  const teks = document.getElementById("teks-salin-tautan");
  const status = document.getElementById("status-salin-tautan");
  if (!kotak) return;
  const tautan = new URL(`p/${id}/`, location.href).href;
  let jedaKembali;
  tombol.addEventListener("click", async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(tautan);
      ok = true;
    } catch {
      // Cadangan untuk peramban tanpa izin clipboard.
      const t = document.createElement("textarea");
      t.value = tautan;
      t.setAttribute("readonly", "");
      t.className = "sr-only";
      document.body.append(t);
      t.select();
      try {
        ok = document.execCommand("copy");
      } catch {}
      t.remove();
    }
    if (!ok) {
      window.prompt("Salin tautan ini:", tautan);
      return;
    }
    teks.textContent = "Tautan tersalin ✓";
    status.textContent = "Tautan halaman disalin.";
    clearTimeout(jedaKembali);
    jedaKembali = setTimeout(() => {
      teks.textContent = "Salin tautan halaman";
    }, 2500);
  });
  kotak.hidden = false;
}

function tampilkanGalat(jenis) {
  const g = GALAT[jenis];
  const isi = document.getElementById("tpl-galat").content.cloneNode(true);
  isi.querySelector(".galat__emoji").textContent = g.emoji;
  isi.querySelector(".galat__judul").textContent = g.judul;
  isi.querySelector(".galat__teks").textContent = g.teks;
  main.replaceChildren(isi);
  main.setAttribute("aria-busy", "false");
  document.title = `${g.judul} · Pembuat Halaman`;
  pasangEfek(main);
}

async function muat() {
  const mentah = new URLSearchParams(location.search).get("id") ?? "";
  if (!/^\d{1,6}$/.test(mentah)) {
    aturTautanLaporkan("");
    tampilkanGalat("alamat");
    return;
  }
  const id = Number(mentah);
  aturTautanLaporkan(id);

  let data;
  try {
    const res = await fetch(`data/${id}.json`, { cache: "no-cache" });
    if (res.status === 404) {
      tampilkanGalat("hilang");
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (err) {
    console.warn("Gagal memuat data halaman:", err);
    tampilkanGalat("jaringan");
    return;
  }

  const tema = renderHalaman(data, main, {
    saatAvatarDiklik: (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      konfeti({ x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight });
    },
  });
  // Tema dipasang di <body> supaya latar, spanduk, dan kaki ikut berubah.
  document.body.setAttribute("data-tema", tema);
  main.removeAttribute("data-tema");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", WARNA_TEMA[tema]);
  main.setAttribute("aria-busy", "false");
  document.title = `${main.querySelector(".profil__judul")?.textContent ?? "Halaman"} · Pembuat Halaman`;
  // Dengan Worker aktif, edit dan hapus selalu lewat editor (kode edit atau kode admin).
  aturSalinTautan(id);
  aturTautanKelola(id, typeof data?.kode_hash === "string" || /^https:\/\//.test(window.CONFIG?.API ?? ""));
  pasangEfek(document);
}

muat();
