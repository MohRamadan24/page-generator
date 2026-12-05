// render.js: renderer halaman pengguna. Dipakai page.js DAN pratinjau builder,
// sehingga pratinjau sama persis dengan hasil akhir.
//
// Aturan keamanan: data pengguna hanya masuk ke DOM lewat textContent,
// createElement, dan setAttribute untuk atribut yang dikontrol. Tidak ada
// innerHTML. Semua URL divalidasi ulang di sini (validator Python tetap
// otoritatif; ini lapisan kedua bila berkas data diubah manual).

export const TEMA = Object.freeze(["sunny", "bubblegum", "mint", "sky"]);
export const TIPE_KARTU = Object.freeze(["teks", "link", "gambar", "youtube", "kontak"]);

// Batas harus sama dengan scripts/add_page.py.
export const BATAS = Object.freeze({
  judul: 60,
  bio: 200,
  kartuMin: 1,
  kartuMaks: 12,
  teks: 500,
  linkLabel: 60,
  url: 500,
  emoji: 4,
  alt: 120,
  email: 254,
});

const RE_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
const RE_WA = /^\+?[0-9]{8,15}$/;
const RE_EMAIL = /^[^\s@<>"'(),;:\\[\]]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,24}$/;
// Spasi, karakter kontrol, karakter format tak terlihat (bidi, zero-width),
// dan garis miring terbalik. Sama dengan aturan url_https() di add_page.py.
const RE_URL_TERLARANG = /[\s\p{Cc}\p{Cf}\\]/u;

/** Panjang per code point (sama dengan len() di Python). */
export function panjang(s) {
  return typeof s === "string" ? [...s].length : 0;
}

function potong(s, maks) {
  if (typeof s !== "string") return "";
  const cp = [...s];
  return cp.length > maks ? cp.slice(0, maks).join("") : s;
}

/** Kembalikan URL bila https murni dan aman, selain itu null. */
export function urlHttpsAman(s) {
  if (typeof s !== "string" || s.length === 0 || panjang(s) > BATAS.url) return null;
  if (RE_URL_TERLARANG.test(s)) return null;
  if (!/^https:\/\//i.test(s)) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !u.hostname || u.username || u.password) return null;
  if (!u.hostname.includes(".") && !u.hostname.startsWith("[")) return null;
  return u.href;
}

export const idYoutubeValid = (s) => typeof s === "string" && RE_YOUTUBE.test(s);
export const waValid = (s) => typeof s === "string" && RE_WA.test(s);
export const emailValid = (s) =>
  typeof s === "string" && s.length <= BATAS.email && RE_EMAIL.test(s);

/**
 * Pembuat elemen kecil. attrs hanya untuk atribut yang dikontrol kode ini;
 * anak berupa string selalu dimasukkan sebagai teks (bukan HTML).
 */
export function el(tag, attrs = {}, ...anak) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const a of anak) {
    if (a === null || a === undefined || a === false) continue;
    node.append(typeof a === "string" ? document.createTextNode(a) : a);
  }
  return node;
}

const linkKeluar = (href, attrs = {}, ...anak) =>
  el("a", { href, target: "_blank", rel: "noopener noreferrer", ...attrs }, ...anak);

const tandaTabBaru = () => el("span", { class: "sr-only" }, " (membuka tab baru)");

// ---------- Kartu ----------

function kartuTeks(k) {
  const isi = potong(k.isi, BATAS.teks).trim();
  if (!isi) return null;
  return el("div", { class: "kartu__isi" }, el("p", { class: "kartu-teks" }, isi));
}

function kartuLink(k) {
  const href = urlHttpsAman(k.url);
  const label = potong(k.label, BATAS.linkLabel).trim();
  if (!href || !label) return null;
  const emoji = potong(typeof k.emoji === "string" ? k.emoji : "", BATAS.emoji).trim();
  let host = "";
  try {
    host = new URL(href).hostname.replace(/^www\./, "");
  } catch {
    /* sudah divalidasi */
  }
  return linkKeluar(
    href,
    { class: "kartu-link" },
    el("span", { class: "kartu-link__emoji", "aria-hidden": "true" }, emoji || "🔗"),
    el(
      "span",
      { class: "kartu-link__teks" },
      el("span", { class: "kartu-link__label" }, label),
      host ? el("span", { class: "kartu-link__host" }, host) : null,
    ),
    el("span", { class: "kartu-link__panah", "aria-hidden": "true" }, "↗"),
    tandaTabBaru(),
  );
}

function gambarRusak(alt) {
  return el(
    "div",
    { class: "gambar-rusak", role: "img", "aria-label": alt ? `Gambar tidak bisa dimuat: ${alt}` : "Gambar tidak bisa dimuat" },
    el("span", { class: "gambar-rusak__emoji", "aria-hidden": "true" }, "🖼️"),
    el("span", { class: "gambar-rusak__teks", "aria-hidden": "true" }, "Gambar tidak bisa dimuat"),
    alt ? el("span", { class: "gambar-rusak__alt", "aria-hidden": "true" }, alt) : null,
  );
}

function kartuGambar(k) {
  const src = urlHttpsAman(k.url);
  const alt = potong(typeof k.alt === "string" ? k.alt : "", BATAS.alt).trim();
  const figure = el("figure", { class: "kartu-gambar" });
  if (!src) {
    figure.append(gambarRusak(alt));
    return figure;
  }
  const img = el("img", {
    src,
    alt,
    loading: "lazy",
    decoding: "async",
    referrerpolicy: "no-referrer",
    width: 800,
    height: 600,
  });
  img.addEventListener(
    "error",
    () => {
      figure.replaceChildren(gambarRusak(alt));
    },
    { once: true },
  );
  figure.append(img);
  return figure;
}

function kartuYoutube(k) {
  if (!idYoutubeValid(k.id)) return null;
  return el(
    "div",
    { class: "kartu-video" },
    el("iframe", {
      src: `https://www.youtube-nocookie.com/embed/${k.id}`,
      title: "Video YouTube",
      loading: "lazy",
      referrerpolicy: "strict-origin-when-cross-origin",
      allow: "accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
      allowfullscreen: true,
      width: 560,
      height: 315,
    }),
  );
}

function kartuKontak(k) {
  const email = emailValid(k.email) ? k.email : null;
  const wa = waValid(k.whatsapp) ? k.whatsapp : null;
  if (!email && !wa) return null;
  const tombol = el("div", { class: "kartu-kontak__tombol" });
  if (email) {
    tombol.append(
      el(
        "a",
        { class: "tombol tombol--putih tombol--kecil", href: `mailto:${email}` },
        el("span", { "aria-hidden": "true" }, "✉️"),
        el("span", {}, "Email"),
        el("span", { class: "sr-only" }, `: ${email}`),
      ),
    );
  }
  if (wa) {
    tombol.append(
      linkKeluar(
        `https://wa.me/${wa.replace(/^\+/, "")}`,
        { class: "tombol tombol--kecil" },
        el("span", { "aria-hidden": "true" }, "💬"),
        el("span", {}, "WhatsApp"),
        el("span", { class: "sr-only" }, `: ${wa}`),
        tandaTabBaru(),
      ),
    );
  }
  return el(
    "div",
    { class: "kartu__isi kartu-kontak" },
    el("h2", { class: "kartu-kontak__judul" }, "Hubungi saya"),
    tombol,
  );
}

const PEMBUAT = { teks: kartuTeks, link: kartuLink, gambar: kartuGambar, youtube: kartuYoutube, kontak: kartuKontak };

/** Buat satu <li> kartu, atau null bila tipe/isi tidak valid. */
export function renderKartu(k, indeks = 0) {
  if (!k || typeof k !== "object" || !Object.hasOwn(PEMBUAT, k.tipe)) return null;
  const isi = PEMBUAT[k.tipe](k);
  if (!isi) return null;
  const li = el("li", { class: `kartu kartu--${k.tipe}`, "data-reveal": true });
  if (k.tipe !== "youtube") li.setAttribute("data-tilt", "");
  li.style.setProperty("--i", String(Math.min(indeks + 2, 14)));
  li.append(isi);
  return li;
}

/**
 * Render seluruh halaman ke dalam container (isi lama dihapus).
 * opsi.saatAvatarDiklik: bila diberikan, avatar menjadi tombol.
 * Mengembalikan nama tema yang dipakai.
 */
export function renderHalaman(data, container, opsi = {}) {
  const d = data && typeof data === "object" ? data : {};
  const tema = TEMA.includes(d.tema) ? d.tema : "sunny";
  const judul = potong(d.judul, BATAS.judul).trim() || "Tanpa judul";
  const bio = potong(d.bio, BATAS.bio).trim();

  container.replaceChildren();
  container.setAttribute("data-tema", tema);

  const inisial = [...judul][0].toUpperCase();
  const avatarAttrs = { class: "profil__avatar", "data-reveal": true };
  const avatar = opsi.saatAvatarDiklik
    ? el("button", { ...avatarAttrs, type: "button", "aria-label": "Rayakan! (konfeti)", "data-magnet": true }, el("span", { "aria-hidden": "true" }, inisial))
    : el("div", { ...avatarAttrs, "aria-hidden": "true" }, inisial);
  if (opsi.saatAvatarDiklik) avatar.addEventListener("click", opsi.saatAvatarDiklik);

  const h1 = el("h1", { class: "profil__judul", "data-reveal": true }, judul);
  h1.style.setProperty("--i", "1");
  let bioEl = null;
  if (bio) {
    bioEl = el("p", { class: "profil__bio", "data-reveal": true }, bio);
    bioEl.style.setProperty("--i", "2");
  }
  const kepala = el("header", { class: "profil" }, avatar, h1, bioEl);

  const daftar = el("ul", { class: "daftar-kartu", role: "list" });
  const kartu = Array.isArray(d.kartu) ? d.kartu.slice(0, BATAS.kartuMaks) : [];
  kartu.forEach((k, i) => {
    const li = renderKartu(k, i);
    if (li) daftar.append(li);
  });
  if (!daftar.children.length) {
    daftar.append(el("li", { class: "kartu kartu--kosong" }, el("p", { class: "kartu__isi" }, "Belum ada kartu di halaman ini.")));
  }

  container.append(kepala, daftar);
  return tema;
}
