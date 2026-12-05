// home.js: beranda. Galeri dari data/index.json, kata berputar di hero,
// tombol konfeti, dan tombol jeda animasi.
import { el, TEMA, BATAS } from "./render.js";
import { tandaiJs, pasangEfek, konfeti, gerakDikurangi } from "./effects.js";

tandaiJs();

const JUMLAH_GALERI = 24;
const NAMA_TEMA = { sunny: "Sunny", bubblegum: "Bubblegum", mint: "Mint", sky: "Sky" };
const formatTanggal = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

// ---------- Galeri ----------

function entriValid(x) {
  return x && Number.isInteger(x.id) && x.id > 0 && x.id < 1e6 && typeof x.judul === "string";
}

function kartuGaleri(x, i) {
  const tema = TEMA.includes(x.tema) ? x.tema : "sunny";
  const judul = [...x.judul].slice(0, BATAS.judul).join("").trim() || "Tanpa judul";
  const t = new Date(x.dibuat);
  const tanggal = Number.isNaN(t.getTime()) ? "" : formatTanggal.format(t);
  const a = el(
    "a",
    { class: "galeri-kartu", href: `page.html?id=${x.id}`, "data-tema": tema, "data-tilt": true },
    el("span", { class: "galeri-kartu__avatar", "aria-hidden": "true" }, [...judul][0].toUpperCase()),
    el("span", { class: "galeri-kartu__judul" }, judul),
    el(
      "span",
      { class: "galeri-kartu__meta" },
      el("span", {}, `#${x.id}`),
      tanggal ? el("span", {}, ` · ${tanggal}`) : null,
    ),
    el("span", { class: "galeri-kartu__tema" }, NAMA_TEMA[tema]),
    el("span", { class: "galeri-kartu__panah", "aria-hidden": "true" }, "↗"),
  );
  const li = el("li", { "data-reveal": true }, a);
  li.style.setProperty("--i", String(i % 8));
  return li;
}

async function muatGaleri() {
  const daftar = document.getElementById("galeri-daftar");
  const info = document.getElementById("galeri-info");
  try {
    const res = await fetch("data/index.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const semua = await res.json();
    if (!Array.isArray(semua)) throw new Error("format index.json salah");
    const valid = semua.filter(entriValid);
    const terbaru = valid.sort((a, b) => b.id - a.id).slice(0, JUMLAH_GALERI);
    if (!terbaru.length) {
      daftar.replaceChildren(
        el(
          "li",
          { class: "galeri__kosong" },
          el("span", { "aria-hidden": "true" }, "🌱"),
          " Belum ada halaman. Jadilah yang pertama! ",
          el("a", { href: "builder.html" }, "Buat halaman"),
        ),
      );
      info.textContent = "Galeri masih kosong.";
    } else {
      daftar.replaceChildren(...terbaru.map(kartuGaleri));
      info.textContent = `${terbaru.length} halaman terbaru dari ${valid.length} halaman.`;
    }
  } catch (err) {
    console.warn("Galeri gagal dimuat:", err);
    daftar.replaceChildren(el("li", { class: "galeri__kosong" }, el("span", { "aria-hidden": "true" }, "📡"), " Galeri gagal dimuat. Coba muat ulang halaman."));
    info.textContent = "Galeri gagal dimuat.";
  }
  daftar.setAttribute("aria-busy", "false");
  pasangEfek(daftar);
}

// ---------- Kata berputar di hero ----------

function putarKata() {
  const node = document.getElementById("putar-kata");
  if (!node) return;
  const kata = ["ceritamu", "karyamu", "jualanmu", "band-mu", "portofoliomu"];
  let i = 0;
  setInterval(() => {
    if (gerakDikurangi() || document.documentElement.classList.contains("gerak-jeda") || document.hidden) return;
    node.classList.add("keluar");
    setTimeout(() => {
      i = (i + 1) % kata.length;
      node.textContent = kata[i];
      node.classList.remove("keluar");
      node.classList.add("masuk");
      requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove("masuk")));
    }, 280);
  }, 2600);
}

// ---------- Tombol ----------

document.getElementById("tombol-pesta")?.addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  konfeti({ x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight });
});

const tombolJeda = document.getElementById("tombol-jeda");
tombolJeda?.addEventListener("click", () => {
  const jeda = document.documentElement.classList.toggle("gerak-jeda");
  tombolJeda.setAttribute("aria-pressed", String(jeda));
  tombolJeda.textContent = jeda ? "▶ Lanjutkan animasi" : "⏸ Jeda animasi";
});

const repo = window.CONFIG?.REPO ?? "";
const tautanRepo = document.getElementById("tautan-repo");
if (tautanRepo && /^[\w.-]+\/[\w.-]+$/.test(repo)) {
  tautanRepo.href = `https://github.com/${repo}`;
  tautanRepo.hidden = false;
}

pasangEfek(document);
putarKata();
muatGaleri();
