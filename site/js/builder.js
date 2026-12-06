// builder.js: editor halaman dengan pratinjau langsung.
// Pratinjau memakai renderHalaman() yang sama dengan page.js.
// Validasi di sini hanya untuk kenyamanan; scripts/add_page.py tetap otoritatif.
import {
  renderHalaman,
  el,
  TEMA,
  TIPE_KARTU,
  BATAS,
  panjang,
  urlHttpsAman,
  idYoutubeValid,
  waValid,
  emailValid,
} from "./render.js";
import { tandaiJs, pasangEfek, konfeti } from "./effects.js";

tandaiJs();

const KUNCI_DRAF = "pembuat-halaman:draf:v1";
const MAKS_URL_ISSUE = 7000;
const REPO = window.CONFIG?.REPO ?? "";
const REPO_VALID = /^[\w.-]+\/[\w.-]+$/.test(REPO);
// Jalur Worker (tanpa akun GitHub) aktif bila API dan site key Turnstile diisi di config.js.
const API = window.CONFIG?.API ?? "";
const SITEKEY = window.CONFIG?.TURNSTILE_SITEKEY ?? "";
const API_VALID = /^https:\/\/[\w.-]+(:\d+)?$/.test(API) && /^[\w-]{10,}$/.test(SITEKEY);
const RE_KODE = /^[A-Za-z0-9_-]{22}$/;
// Kode yang diketik di mode edit: kode edit (22 karakter) atau kode admin (bebas, tanpa spasi di ujung).
const kodeIsianValid = (k) => k.length >= 6 && k.length <= 128;
const KUNCI_KODE = (id) => `pembuat-halaman:kode:${id}`;
let pakaiWorker = API_VALID; // halaman lama yang dibuat lewat Issue tetap diedit lewat Issue

// Mode edit: builder.html?edit=<id> memuat halaman yang sudah ada.
const mentahEdit = new URLSearchParams(location.search).get("edit");
let idEdit = mentahEdit && /^\d{1,6}$/.test(mentahEdit) && Number(mentahEdit) > 0 ? Number(mentahEdit) : null;

const INFO_TIPE = {
  teks: { nama: "Teks", emoji: "📝" },
  link: { nama: "Link", emoji: "🔗" },
  gambar: { nama: "Gambar", emoji: "🖼️" },
  youtube: { nama: "YouTube", emoji: "▶️" },
  kontak: { nama: "Kontak", emoji: "💬" },
};

const EMOJI_CEPAT = ["📸", "🎵", "🛒", "📺", "💼", "🌐", "⭐", "💌"];

// Definisi isian tiap tipe kartu.
const SKEMA = {
  teks: [{ kunci: "isi", label: "Isi teks", jenis: "textarea", maks: BATAS.teks, wajib: true, placeholder: "Tulis sesuatu yang seru…" }],
  link: [
    { kunci: "label", label: "Label tombol", maks: BATAS.linkLabel, wajib: true, placeholder: "Mis. Instagram" },
    { kunci: "url", label: "Alamat (URL)", jenis: "url", maks: BATAS.url, wajib: true, placeholder: "https://instagram.com/akunmu" },
    { kunci: "emoji", label: "Emoji (opsional)", maks: BATAS.emoji, placeholder: "📸", pilihan: EMOJI_CEPAT },
  ],
  gambar: [
    {
      kunci: "url",
      label: "URL gambar",
      jenis: "url",
      maks: BATAS.url,
      wajib: true,
      placeholder: "https://contoh.com/foto.jpg",
      bantuan: "Tautan gambar https dari internet. Unggah berkas tidak tersedia.",
    },
    { kunci: "alt", label: "Deskripsi gambar (untuk pembaca layar)", maks: BATAS.alt, placeholder: "Mis. Kue cokelat di atas meja kayu" },
  ],
  youtube: [
    {
      kunci: "id",
      label: "Tautan atau ID video YouTube",
      wajib: true,
      placeholder: "https://youtu.be/dQw4w9WgXcQ",
      bantuan: "Tempel tautan video; ID-nya diambil otomatis.",
    },
  ],
  kontak: [
    { kunci: "email", label: "Email", jenis: "email", maks: BATAS.email, placeholder: "halo@contoh.com" },
    { kunci: "whatsapp", label: "Nomor WhatsApp", jenis: "tel", placeholder: "+628123456789", bantuan: "Isi minimal salah satu: email atau WhatsApp." },
  ],
};

// ---------- State ----------

let uidBerikut = 1;
let state = { judul: "", bio: "", tema: "sunny", kartu: [] };

function kartuBaru(tipe, isi = {}) {
  const k = { uid: uidBerikut++, tipe };
  for (const f of SKEMA[tipe]) k[f.kunci] = typeof isi[f.kunci] === "string" ? isi[f.kunci] : "";
  return k;
}

function stateAwal() {
  return { judul: "", bio: "", tema: "sunny", kartu: [kartuBaru("teks"), kartuBaru("link")] };
}

function stateContoh() {
  return {
    judul: "Toko Kue Ani",
    bio: "Kue rumahan, dibuat dengan cinta di Bandung. Pesan H-1 ya! 🍰",
    tema: "bubblegum",
    kartu: [
      kartuBaru("teks", { isi: "Halo! Aku Ani 👋\nTiap pagi aku memanggang kue segar untuk tetangga dan teman-teman." }),
      kartuBaru("link", { label: "Lihat menu di Instagram", url: "https://instagram.com/", emoji: "📸" }),
      kartuBaru("link", { label: "Pesan lewat toko online", url: "https://example.com/toko", emoji: "🛒" }),
      kartuBaru("kontak", { email: "halo@example.com", whatsapp: "+628123456789" }),
    ],
  };
}

// ---------- Draf localStorage ----------

let timerSimpan = 0;
function simpanDraf() {
  if (idEdit) return; // mode edit tidak menimpa draf halaman baru
  clearTimeout(timerSimpan);
  timerSimpan = setTimeout(() => {
    try {
      const kartu = state.kartu.map(({ uid, ...sisa }) => sisa);
      localStorage.setItem(KUNCI_DRAF, JSON.stringify({ v: 1, judul: state.judul, bio: state.bio, tema: state.tema, kartu }));
    } catch {
      /* localStorage penuh atau diblokir: abaikan */
    }
  }, 250);
}

function muatDraf() {
  try {
    const mentah = localStorage.getItem(KUNCI_DRAF);
    if (!mentah) return null;
    const d = JSON.parse(mentah);
    if (!d || d.v !== 1) return null;
    const kartu = Array.isArray(d.kartu)
      ? d.kartu.filter((k) => k && TIPE_KARTU.includes(k.tipe)).slice(0, BATAS.kartuMaks).map((k) => kartuBaru(k.tipe, k))
      : [];
    return {
      judul: typeof d.judul === "string" ? d.judul : "",
      bio: typeof d.bio === "string" ? d.bio : "",
      tema: TEMA.includes(d.tema) ? d.tema : "sunny",
      kartu,
    };
  } catch {
    return null;
  }
}

function hapusDraf() {
  try {
    localStorage.removeItem(KUNCI_DRAF);
  } catch {
    /* abaikan */
  }
}

// ---------- Normalisasi ----------

/** Ambil ID video dari tautan YouTube umum, atau kembalikan ID bila sudah ID. */
export function ambilIdYoutube(masukan) {
  const s = (masukan ?? "").trim();
  if (idYoutubeValid(s)) return s;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let kandidat = null;
  if (host === "youtu.be") kandidat = u.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    kandidat = u.searchParams.get("v");
    if (!kandidat) {
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      kandidat = m?.[1] ?? null;
    }
  }
  return idYoutubeValid(kandidat ?? "") ? kandidat : null;
}

const normalWa = (s) => s.trim().replace(/[\s\-().]/g, "");

/** Susun objek data untuk dikirim (tanpa id, pemilik, dibuat). */
export function dataKirim(s = state) {
  const d = { judul: s.judul.trim() };
  const bio = s.bio.trim();
  if (bio) d.bio = bio;
  d.tema = s.tema;
  d.kartu = s.kartu.map((k) => {
    switch (k.tipe) {
      case "teks":
        return { tipe: "teks", isi: k.isi.trim() };
      case "link": {
        const o = { tipe: "link", label: k.label.trim(), url: k.url.trim() };
        if (k.emoji.trim()) o.emoji = k.emoji.trim();
        return o;
      }
      case "gambar": {
        const o = { tipe: "gambar", url: k.url.trim() };
        if (k.alt.trim()) o.alt = k.alt.trim();
        return o;
      }
      case "youtube":
        return { tipe: "youtube", id: ambilIdYoutube(k.id) ?? k.id.trim() };
      case "kontak": {
        const o = { tipe: "kontak" };
        if (k.email.trim()) o.email = k.email.trim();
        if (normalWa(k.whatsapp)) o.whatsapp = normalWa(k.whatsapp);
        return o;
      }
      default:
        return null;
    }
  }).filter(Boolean);
  return d;
}

/** Validasi ramah pengguna. Mengembalikan [{pesan, target}]. */
export function periksa(d, s = state) {
  const galat = [];
  const tambah = (pesan, target) => galat.push({ pesan, target });
  if (!d.judul) tambah("Judul wajib diisi.", "judul");
  else if (panjang(d.judul) > BATAS.judul) tambah(`Judul maksimal ${BATAS.judul} karakter.`, "judul");
  if (panjang(d.bio) > BATAS.bio) tambah(`Bio maksimal ${BATAS.bio} karakter.`, "bio");
  if (d.kartu.length < BATAS.kartuMin) tambah("Tambahkan minimal satu kartu.", "tambah-teks");
  if (d.kartu.length > BATAS.kartuMaks) tambah(`Maksimal ${BATAS.kartuMaks} kartu.`, "daftar-editor");

  d.kartu.forEach((k, i) => {
    const uid = s.kartu[i]?.uid;
    const n = `Kartu ${i + 1} (${INFO_TIPE[k.tipe].nama})`;
    const f = (kunci) => `f-${uid}-${kunci}`;
    switch (k.tipe) {
      case "teks":
        if (!k.isi) tambah(`${n}: isi teks masih kosong.`, f("isi"));
        else if (panjang(k.isi) > BATAS.teks) tambah(`${n}: teks maksimal ${BATAS.teks} karakter.`, f("isi"));
        break;
      case "link":
        if (!k.label) tambah(`${n}: label masih kosong.`, f("label"));
        else if (panjang(k.label) > BATAS.linkLabel) tambah(`${n}: label maksimal ${BATAS.linkLabel} karakter.`, f("label"));
        if (!urlHttpsAman(k.url)) tambah(`${n}: URL harus diawali https:// dan tanpa spasi.`, f("url"));
        if (panjang(k.emoji) > BATAS.emoji) tambah(`${n}: emoji maksimal ${BATAS.emoji} karakter.`, f("emoji"));
        break;
      case "gambar":
        if (!urlHttpsAman(k.url)) tambah(`${n}: URL gambar harus diawali https:// dan tanpa spasi.`, f("url"));
        if (panjang(k.alt) > BATAS.alt) tambah(`${n}: deskripsi maksimal ${BATAS.alt} karakter.`, f("alt"));
        break;
      case "youtube":
        if (!idYoutubeValid(k.id)) tambah(`${n}: tautan atau ID YouTube tidak dikenali.`, f("id"));
        break;
      case "kontak":
        if (!k.email && !k.whatsapp) tambah(`${n}: isi email atau nomor WhatsApp.`, f("email"));
        if (k.email && !emailValid(k.email)) tambah(`${n}: alamat email tidak valid.`, f("email"));
        if (k.whatsapp && !waValid(k.whatsapp)) tambah(`${n}: nomor WhatsApp harus 8 sampai 15 angka.`, f("whatsapp"));
        break;
    }
  });
  return galat;
}

/** Bangun URL Issue. Mengembalikan {lengkap, dasar, json}.
 *  Bila idHalaman diberikan, memakai template edit.yml. */
export function buatUrlIssue(d, repo = REPO, idHalaman = null) {
  const json = JSON.stringify(d);
  const dasar = idHalaman
    ? `https://github.com/${repo}/issues/new?template=edit.yml&title=${encodeURIComponent(`[Edit] Halaman ${idHalaman}`)}&id_halaman=${idHalaman}`
    : `https://github.com/${repo}/issues/new?template=halaman.yml&title=${encodeURIComponent(`[Halaman] ${d.judul}`)}`;
  return { lengkap: `${dasar}&data=${encodeURIComponent(json)}`, dasar, json };
}

/** URL Issue untuk menghapus halaman. */
export function buatUrlHapus(idHalaman, repo = REPO) {
  return `https://github.com/${repo}/issues/new?template=hapus.yml&title=${encodeURIComponent(`[Hapus] Halaman ${idHalaman}`)}&id_halaman=${idHalaman}`;
}

// ---------- DOM ----------

const $ = (id) => document.getElementById(id);
const form = $("form-halaman");
const inputJudul = $("judul");
const inputBio = $("bio");
const daftarEditor = $("daftar-editor");
const pratinjauLayar = $("pratinjau-layar");
const pratinjauIsi = $("pratinjau-isi");
const pengumum = $("pengumum");

function umumkan(teks) {
  pengumum.textContent = "";
  requestAnimationFrame(() => {
    pengumum.textContent = teks;
  });
}

function aturHitung(node, nilai, maks) {
  const n = panjang(nilai);
  node.textContent = `${n}/${maks}`;
  node.classList.toggle("lebih", n > maks);
}

// Pratinjau
let framePratinjau = 0;
function jadwalkanPratinjau() {
  cancelAnimationFrame(framePratinjau);
  framePratinjau = requestAnimationFrame(perbaruiPratinjau);
}

function perbaruiPratinjau() {
  const d = dataKirim();
  // Pratinjau bersifat inert (hanya tampilan): tautan di dalamnya tidak bisa diklik
  // sehingga pengguna tidak tak sengaja meninggalkan editor.
  const tema = renderHalaman({ ...d, judul: d.judul || "Judul halamanmu" }, pratinjauIsi);
  // Pratinjau diperbarui tiap ketikan: tanpa animasi muncul agar tidak berkedip.
  pratinjauIsi.querySelectorAll("[data-reveal]").forEach((n) => n.removeAttribute("data-reveal"));
  pratinjauLayar.setAttribute("data-tema", tema);
}

function berubah() {
  jadwalkanPratinjau();
  simpanDraf();
  if (!$("daftar-galat").hidden) tampilkanGalat(periksa(dataKirim()), false);
}

// Editor kartu
function buatIsian(k, f) {
  const id = `f-${k.uid}-${f.kunci}`;
  const idHitung = `${id}-hitung`;
  const idBantuan = `${id}-bantuan`;
  const atribut = {
    id,
    "data-uid": k.uid,
    "data-kunci": f.kunci,
    autocomplete: "off",
    placeholder: f.placeholder ?? null,
    "aria-describedby": [f.maks ? idHitung : null, f.bantuan ? idBantuan : null].filter(Boolean).join(" ") || null,
  };
  let input;
  if (f.jenis === "textarea") {
    input = el("textarea", { ...atribut, rows: 3 });
  } else {
    const tipeInput = { url: "url", email: "email", tel: "tel" }[f.jenis] ?? "text";
    input = el("input", { ...atribut, type: tipeInput, inputmode: f.jenis === "tel" ? "tel" : null, spellcheck: f.jenis ? "false" : null });
  }
  input.value = k[f.kunci];

  const baris = el(
    "div",
    { class: "isian__baris" },
    el("label", { for: id }, f.label, f.wajib ? el("span", { class: "wajib" }, " (wajib)") : null),
    f.maks ? el("span", { class: "hitung", id: idHitung }) : null,
  );
  const wadah = el("div", { class: "isian" }, baris, input);
  if (f.maks) aturHitung(baris.querySelector(".hitung"), k[f.kunci], f.maks);
  if (f.bantuan) wadah.append(el("p", { class: "bantuan", id: idBantuan }, f.bantuan));
  if (f.pilihan) {
    const pilihan = el("div", { class: "emoji-cepat", role: "group", "aria-label": "Pilihan emoji cepat" });
    for (const e of f.pilihan) {
      pilihan.append(el("button", { type: "button", class: "emoji-cepat__tombol", "data-emoji": e, "data-uid": k.uid, "aria-label": `Pakai emoji ${e}` }, e));
    }
    wadah.append(pilihan);
  }
  return wadah;
}

function buatEditorKartu(k, i, total) {
  const info = INFO_TIPE[k.tipe];
  const idSelect = `tipe-${k.uid}`;
  const pilihTipe = el("select", { id: idSelect, class: "pilih-tipe", "data-uid": k.uid, "data-aksi": "tipe" });
  for (const t of TIPE_KARTU) {
    const opsi = el("option", { value: t }, `${INFO_TIPE[t].emoji} ${INFO_TIPE[t].nama}`);
    if (t === k.tipe) opsi.selected = true;
    pilihTipe.append(opsi);
  }
  const tombol = (aksi, simbol, label, nonaktif = false) =>
    el("button", { type: "button", class: `ikon-tombol ikon-tombol--${aksi}`, "data-aksi": aksi, "data-uid": k.uid, "aria-label": label, disabled: nonaktif }, simbol);

  const kepala = el(
    "div",
    { class: "editor-kartu__kepala" },
    el("span", { class: "editor-kartu__lencana", "aria-hidden": "true" }, info.emoji),
    el("span", { class: "editor-kartu__judul" }, `Kartu ${i + 1}`),
    el("label", { class: "sr-only", for: idSelect }, `Jenis kartu ${i + 1}`),
    pilihTipe,
    el(
      "div",
      { class: "editor-kartu__aksi" },
      tombol("naik", "↑", `Pindahkan kartu ${i + 1} ke atas`, i === 0),
      tombol("turun", "↓", `Pindahkan kartu ${i + 1} ke bawah`, i === total - 1),
      tombol("hapus", "✕", `Hapus kartu ${i + 1}`),
    ),
  );
  const badan = el("div", { class: "editor-kartu__badan" });
  for (const f of SKEMA[k.tipe]) badan.append(buatIsian(k, f));
  return el("li", { class: `editor-kartu editor-kartu--${k.tipe}`, "data-uid": k.uid }, kepala, badan);
}

function renderEditor(fokus = null) {
  const total = state.kartu.length;
  daftarEditor.replaceChildren(...state.kartu.map((k, i) => buatEditorKartu(k, i, total)));
  if (!total) daftarEditor.append(el("li", { class: "daftar-editor__kosong" }, "Belum ada kartu. Tambahkan dari tombol di bawah. 👇"));
  $("hitung-kartu").textContent = `${total}/${BATAS.kartuMaks}`;
  document.querySelectorAll("[data-tambah]").forEach((b) => {
    b.disabled = total >= BATAS.kartuMaks;
  });
  if (fokus) {
    const target = typeof fokus === "function" ? fokus() : document.querySelector(fokus);
    target?.focus();
  }
}

function cariKartu(uid) {
  const i = state.kartu.findIndex((k) => k.uid === Number(uid));
  return [i, state.kartu[i]];
}

// ---------- Aksi ----------

function tambahKartu(tipe) {
  if (state.kartu.length >= BATAS.kartuMaks) return;
  const k = kartuBaru(tipe);
  state.kartu.push(k);
  renderEditor(`#f-${k.uid}-${SKEMA[tipe][0].kunci}`);
  const li = daftarEditor.querySelector(`[data-uid="${k.uid}"]`);
  li?.classList.add("baru");
  li?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  umumkan(`Kartu ${INFO_TIPE[tipe].nama} ditambahkan sebagai kartu ${state.kartu.length}.`);
  berubah();
}

function pindahKartu(uid, arah) {
  const [i] = cariKartu(uid);
  const j = i + arah;
  if (i < 0 || j < 0 || j >= state.kartu.length) return;
  [state.kartu[i], state.kartu[j]] = [state.kartu[j], state.kartu[i]];
  const aksi = arah < 0 ? "naik" : "turun";
  renderEditor(() => {
    const tombol = document.querySelector(`[data-aksi="${aksi}"][data-uid="${uid}"]`);
    return tombol && !tombol.disabled ? tombol : document.querySelector(`[data-aksi="${aksi === "naik" ? "turun" : "naik"}"][data-uid="${uid}"]`);
  });
  const li = daftarEditor.querySelector(`[data-uid="${uid}"]`);
  li?.classList.add(arah < 0 ? "pegas-naik" : "pegas-turun");
  umumkan(`Kartu dipindahkan ke posisi ${j + 1}.`);
  berubah();
}

function hapusKartu(uid) {
  const [i] = cariKartu(uid);
  if (i < 0) return;
  state.kartu.splice(i, 1);
  const sisa = state.kartu[Math.min(i, state.kartu.length - 1)];
  renderEditor(sisa ? `[data-aksi="hapus"][data-uid="${sisa.uid}"]` : '[data-tambah="teks"]');
  umumkan(`Kartu ${i + 1} dihapus.`);
  berubah();
}

function gantiTipe(uid, tipe) {
  const [i, lama] = cariKartu(uid);
  if (i < 0 || !TIPE_KARTU.includes(tipe)) return;
  // Pertahankan isian yang namanya sama (mis. url antara link dan gambar).
  state.kartu[i] = { ...kartuBaru(tipe, lama), uid: lama.uid };
  renderEditor(`#tipe-${lama.uid}`);
  umumkan(`Kartu ${i + 1} sekarang bertipe ${INFO_TIPE[tipe].nama}.`);
  berubah();
}

function isiSemua(baru) {
  state = baru;
  inputJudul.value = state.judul;
  inputBio.value = state.bio;
  aturHitung($("hitung-judul"), state.judul, BATAS.judul);
  aturHitung($("hitung-bio"), state.bio, BATAS.bio);
  const radio = form.querySelector(`input[name="tema"][value="${state.tema}"]`);
  if (radio) radio.checked = true;
  renderEditor();
  $("daftar-galat").hidden = true;
  $("hasil-buka").hidden = true;
  $("hasil-salin").hidden = true;
  berubah();
}

// ---------- Galat ----------

function tampilkanGalat(galat, fokus = true) {
  const kotak = $("daftar-galat");
  document.querySelectorAll("[aria-invalid]").forEach((n) => n.removeAttribute("aria-invalid"));
  if (!galat.length) {
    kotak.hidden = true;
    kotak.replaceChildren();
    return;
  }
  const daftar = el("ul");
  for (const g of galat) {
    const target = document.getElementById(g.target);
    target?.setAttribute("aria-invalid", "true");
    const tautan = el("a", { href: `#${g.target}` }, g.pesan);
    tautan.addEventListener("click", (e) => {
      e.preventDefault();
      target?.focus();
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    daftar.append(el("li", {}, tautan));
  }
  kotak.replaceChildren(el("p", { class: "galat-form__judul" }, `Masih ada ${galat.length} hal yang perlu dibenahi:`), daftar);
  kotak.hidden = false;
  if (fokus) kotak.scrollIntoView({ block: "center", behavior: "smooth" });
}

// ---------- Kirim ----------

async function salinTeks(teks) {
  try {
    await navigator.clipboard.writeText(teks);
    return true;
  } catch {
    const ta = $("json-cadangan");
    ta.focus();
    ta.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

async function salinDanLaporkan(json) {
  const ok = await salinTeks(json);
  $("status-salin").textContent = ok ? "✅ Data sudah disalin ke clipboard." : "⚠️ Gagal menyalin otomatis. Salin manual dari kotak di bawah.";
  $("status-salin-langkah").textContent = ok ? "sudah disalin ke clipboard" : "perlu disalin manual dari kotak di bawah";
  umumkan(ok ? "Data disalin ke clipboard." : "Gagal menyalin otomatis.");
}

// ---------- Kirim lewat Worker ----------

let tokenCaptcha = "";
let idWidget = null;
let sedangKirim = false;

function siapkanCaptcha() {
  const kotak = $("turnstile");
  kotak.hidden = false;
  window.onTurnstileSiap = () => {
    idWidget = window.turnstile.render(kotak, {
      sitekey: SITEKEY,
      language: "id",
      callback: (t) => {
        tokenCaptcha = t;
      },
      "expired-callback": () => {
        tokenCaptcha = "";
      },
      "error-callback": () => {
        tokenCaptcha = "";
      },
    });
  };
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileSiap";
  s.async = true;
  document.head.append(s);
}

function resetCaptcha() {
  tokenCaptcha = "";
  if (idWidget !== null) window.turnstile?.reset(idWidget);
}

function aturTampilanJalur() {
  $("catatan-worker").hidden = !pakaiWorker;
  $("catatan-issue").hidden = pakaiWorker;
  if (pakaiWorker) siapkanCaptcha();
}

// Pesan tetap per kode status dari Worker.
const GALAT_WORKER = {
  400: "Permintaan ditolak. Periksa kembali isian dan kode edit.",
  403: "Verifikasi anti-robot gagal. Coba centang ulang lalu kirim lagi.",
  413: "Data terlalu besar (maksimal 20 KB).",
  429: "Terlalu banyak kiriman. Tunggu satu menit lalu coba lagi.",
};

const jeda = (ms) => new Promise((r) => setTimeout(r, ms));

function tampilkanHasilWorker(judul, status) {
  $("hasil-worker-judul").textContent = judul;
  $("hasil-worker-status").textContent = status;
}

async function kirimWorker(d, aksi) {
  if (sedangKirim) return;
  const kode = $("kode-edit").value.trim();
  const galat = aksi === "hapus" ? [] : periksa(d);
  if (aksi !== "buat" && !kodeIsianValid(kode)) galat.push({ pesan: "Isi kode edit halaman ini.", target: "kode-edit" });
  if (!tokenCaptcha) galat.push({ pesan: "Selesaikan verifikasi anti-robot dulu.", target: "turnstile" });
  tampilkanGalat(galat);
  for (const id of ["hasil-buka", "hasil-salin", "hasil-worker", "hasil-worker-kode", "hasil-worker-tautan", "hasil-worker-kelola"]) $(id).hidden = true;
  if (galat.length) {
    umumkan(`Ada ${galat.length} hal yang perlu dibenahi.`);
    return;
  }

  const badan = { aksi, turnstile: tokenCaptcha };
  if (aksi !== "hapus") badan.data = d;
  if (aksi !== "buat") Object.assign(badan, { id: String(idEdit), kode });

  sedangKirim = true;
  $("tombol-buat").disabled = true;
  let res;
  let j = {};
  try {
    res = await fetch(`${API}/kirim`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(badan) });
    j = await res.json().catch(() => ({}));
  } catch (err) {
    console.warn("Gagal menghubungi Worker:", err);
  } finally {
    resetCaptcha();
    sedangKirim = false;
    $("tombol-buat").disabled = false;
  }
  if (!res?.ok || typeof j.tiket !== "string") {
    const pesan = res ? (GALAT_WORKER[res.status] ?? "Server sedang gangguan. Coba lagi sebentar.") : "Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi.";
    tampilkanGalat([{ pesan, target: "tombol-buat" }]);
    umumkan(pesan);
    return;
  }

  const kotak = $("hasil-worker");
  kotak.hidden = false;
  if (aksi === "buat" && typeof j.kode === "string" && RE_KODE.test(j.kode)) {
    $("kode-baru").textContent = j.kode;
    $("hasil-worker-kode").hidden = false;
  }
  tampilkanHasilWorker(
    aksi === "hapus" ? "🗑️ Permintaan hapus terkirim" : aksi === "edit" ? "🛠️ Perubahan terkirim" : "🎉 Halamanmu sedang dibuat",
    "Sedang diproses… (biasanya kurang dari satu menit)",
  );
  kotak.focus();
  if (aksi === "buat") konfeti();
  pantau(j.tiket, aksi, aksi === "buat" ? j.kode : kode);
}

// Diisi saat mode edit dimuat, untuk mengenali kapan versi baru sudah tayang.
let diubahAwal = null;
const JUDUL_ASLI = document.title;

/** Cek berkas data di situs sampai perubahan benar-benar tayang, lalu kabari. */
async function tungguTayang(id, aksi) {
  for (let i = 0; i < 45; i++) {
    await jeda(8000);
    let siap = false;
    try {
      // Kueri unik melewati cache CDN GitHub Pages.
      const r = await fetch(`data/${id}.json?t=${Date.now()}`, { cache: "no-store" });
      if (aksi === "hapus") siap = r.status === 404;
      else if (r.ok) {
        const d = await r.json();
        siap = aksi === "buat" || (typeof d.diubah === "string" && d.diubah !== diubahAwal);
        if (siap && aksi === "edit") diubahAwal = d.diubah;
      }
    } catch {
      continue;
    }
    if (!siap) continue;
    const [judul, teks] =
      aksi === "hapus"
        ? ["🗑️ Halaman dihapus", "Halaman sudah hilang dari situs."]
        : aksi === "edit"
          ? ["✅ Perubahan sudah tayang", "Halamanmu sudah diperbarui. Silakan buka dan bagikan."]
          : ["🎉 Halamanmu sudah tayang!", "Halamanmu sudah bisa dibuka dan dibagikan."];
    tampilkanHasilWorker(judul, teks);
    umumkan(teks);
    document.title = `✅ Siap · ${JUDUL_ASLI}`;
    if (aksi === "hapus") {
      hitungMundurKeBeranda(judul);
      return;
    }
    if (aksi !== "hapus") {
      const t = $("tautan-halaman-baru");
      t.classList.add("tombol--2");
      konfeti();
    }
    return;
  }
  tampilkanHasilWorker("⏳ Situs belum diperbarui", "Datamu sudah tersimpan, tapi pembaruan situs lebih lama dari biasanya. Coba buka halamannya lagi beberapa menit lagi.");
}

/** Setelah halaman benar-benar terhapus: hitung mundur 5 detik lalu ke beranda. */
async function hitungMundurKeBeranda(judul) {
  for (let detik = 5; detik > 0; detik--) {
    tampilkanHasilWorker(judul, `Halaman sudah hilang dari situs. Kembali ke beranda dalam ${detik} detik…`);
    await jeda(1000);
  }
  location.href = "./";
}

async function pantau(tiket, aksi, kode) {
  let gagalBeruntun = 0;
  for (let i = 0; i < 40; i++) {
    await jeda(i === 0 ? 8000 : 6000);
    let s;
    try {
      const r = await fetch(`${API}/status?tiket=${tiket}`, { cache: "no-store" });
      if (!r.ok) {
        // Server tidak bisa membaca hasil (mis. izin token). Data mungkin sudah tersimpan.
        if (++gagalBeruntun >= 5) {
          tampilkanHasilWorker(
            "⚠️ Status tidak bisa dibaca",
            "Kiriman sudah diterima, tapi server tidak bisa mengecek hasilnya. Halamanmu kemungkinan tetap dibuat; coba cek galeri di beranda beberapa menit lagi. Kode edit di atas tetap berlaku.",
          );
          return;
        }
        continue;
      }
      gagalBeruntun = 0;
      s = await r.json();
    } catch {
      continue;
    }
    if (s.status === "gagal") {
      const teks =
        aksi === "buat"
          ? "Halaman ditolak oleh pemeriksa data. Periksa isian lalu kirim ulang."
          : "Ditolak: kode edit salah, atau data tidak valid.";
      tampilkanHasilWorker("⚠️ Tidak berhasil", teks);
      umumkan(teks);
      return;
    }
    if (s.status !== "ok") continue;

    const id = aksi === "buat" ? (Number.isInteger(s.id) && s.id > 0 ? s.id : null) : idEdit;
    if (aksi === "hapus") {
      try {
        localStorage.removeItem(KUNCI_KODE(id));
      } catch {}
      tampilkanHasilWorker("🗑️ Permintaan hapus diterima", "Menunggu situs diperbarui… (biasanya 1 sampai 2 menit)");
      tungguTayang(id, "hapus");
      return;
    }
    // Kode admin tidak pernah disimpan di peramban atau dimasukkan ke tautan kelola.
    if (id && RE_KODE.test(kode)) {
      try {
        localStorage.setItem(KUNCI_KODE(id), kode);
        if (aksi === "buat") localStorage.removeItem(KUNCI_DRAF);
      } catch {}
      const kelola = new URL(`builder.html?edit=${id}`, location.href);
      kelola.hash = `kode=${kode}`;
      $("tautan-kelola").href = kelola.href;
      $("tautan-kelola").textContent = kelola.href;
      $("hasil-worker-kelola").hidden = false;
    }
    if (id) {
      $("tautan-halaman-baru").href = `page.html?id=${id}`;
      $("tautan-halaman-baru").textContent = `Buka halaman #${id}`;
      $("hasil-worker-tautan").hidden = false;
    }
    tampilkanHasilWorker(
      aksi === "buat" ? "🧁 Halaman tersimpan" : "🧁 Perubahan tersimpan",
      "Menunggu situs diperbarui… (biasanya 1 sampai 2 menit). Biarkan tab ini terbuka, nanti kami kabari.",
    );
    if (id) tungguTayang(id, aksi);
    return;
  }
  tampilkanHasilWorker("⏳ Masih diproses", "Prosesnya lebih lama dari biasanya. Coba buka halamannya lagi beberapa menit lagi.");
}

function kirim() {
  const d = dataKirim();
  if (pakaiWorker) {
    kirimWorker(d, idEdit ? "edit" : "buat");
    return;
  }
  const galat = periksa(d);
  if (!REPO_VALID) galat.push({ pesan: "Konfigurasi situs belum lengkap (REPO di config.js). Hubungi pemilik situs.", target: "tombol-buat" });
  tampilkanGalat(galat);
  $("hasil-buka").hidden = true;
  $("hasil-salin").hidden = true;
  if (galat.length) {
    umumkan(`Ada ${galat.length} hal yang perlu dibenahi.`);
    return;
  }

  const { lengkap, dasar, json } = buatUrlIssue(d, REPO, idEdit);
  if (lengkap.length <= MAKS_URL_ISSUE) {
    // window.open harus dipanggil langsung di dalam aksi pengguna agar tidak diblokir.
    window.open(lengkap, "_blank", "noopener");
    $("tautan-issue").href = lengkap;
    $("hasil-buka").hidden = false;
    $("hasil-buka").focus();
    konfeti();
  } else {
    $("json-cadangan").value = json;
    $("tautan-issue-kosong").href = dasar;
    $("hasil-salin").hidden = false;
    $("hasil-salin").focus();
    salinDanLaporkan(json);
  }
}

// ---------- Pasang event ----------

inputJudul.addEventListener("input", () => {
  state.judul = inputJudul.value;
  aturHitung($("hitung-judul"), state.judul, BATAS.judul);
  berubah();
});

inputBio.addEventListener("input", () => {
  state.bio = inputBio.value;
  aturHitung($("hitung-bio"), state.bio, BATAS.bio);
  berubah();
});

$("pilih-tema").addEventListener("change", (e) => {
  if (e.target.name === "tema" && TEMA.includes(e.target.value)) {
    state.tema = e.target.value;
    berubah();
  }
});

daftarEditor.addEventListener("input", (e) => {
  const t = e.target;
  if (!t.dataset.kunci) return;
  const [, k] = cariKartu(t.dataset.uid);
  if (!k) return;
  k[t.dataset.kunci] = t.value;
  const f = SKEMA[k.tipe].find((x) => x.kunci === t.dataset.kunci);
  const hitung = document.getElementById(`${t.id}-hitung`);
  if (f?.maks && hitung) aturHitung(hitung, t.value, f.maks);
  berubah();
});

// Rapikan URL saat keluar isian: tambahkan https:// atau ubah http:// menjadi https://.
daftarEditor.addEventListener("focusout", (e) => {
  const t = e.target;
  if (t.type !== "url") return;
  const v = t.value.trim();
  let baru = v;
  if (/^http:\/\//i.test(v)) baru = `https://${v.slice(7)}`;
  else if (v && !/^[a-z][a-z0-9+.-]*:/i.test(v) && !/\s/.test(v) && v.includes(".")) baru = `https://${v.replace(/^\/+/, "")}`;
  if (baru !== t.value) {
    t.value = baru;
    t.dispatchEvent(new Event("input", { bubbles: true }));
  }
});

daftarEditor.addEventListener("change", (e) => {
  if (e.target.dataset.aksi === "tipe") gantiTipe(e.target.dataset.uid, e.target.value);
});

daftarEditor.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.emoji) {
    const input = document.getElementById(`f-${b.dataset.uid}-emoji`);
    if (input) {
      input.value = b.dataset.emoji;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  const uid = b.dataset.uid;
  if (b.dataset.aksi === "naik") pindahKartu(uid, -1);
  else if (b.dataset.aksi === "turun") pindahKartu(uid, 1);
  else if (b.dataset.aksi === "hapus") hapusKartu(uid);
});

document.querySelectorAll("[data-tambah]").forEach((b) => {
  b.id = `tambah-${b.dataset.tambah}`;
  b.addEventListener("click", () => tambahKartu(b.dataset.tambah));
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  kirim();
});

$("tombol-salin-kode").addEventListener("click", async () => {
  const ok = await salinTeks($("kode-baru").textContent);
  umumkan(ok ? "Kode edit disalin." : "Gagal menyalin. Salin manual.");
  $("tombol-salin-kode").textContent = ok ? "Tersalin ✓" : "Salin manual";
});

$("tombol-hapus-worker").addEventListener("click", () => {
  if (!idEdit || !window.confirm(`Hapus halaman #${idEdit}? Tindakan ini tidak bisa dibatalkan.`)) return;
  kirimWorker(null, "hapus");
});

$("tombol-salin-lagi").addEventListener("click", () => salinDanLaporkan($("json-cadangan").value));

$("tombol-contoh").addEventListener("click", () => {
  const adaIsi = state.judul.trim() || state.kartu.some((k) => SKEMA[k.tipe].some((f) => k[f.kunci].trim()));
  if (adaIsi && !window.confirm("Ganti isi editor dengan contoh? Isi sekarang akan hilang.")) return;
  isiSemua(stateContoh());
  umumkan("Editor diisi dengan contoh.");
});

$("tombol-reset").addEventListener("click", () => {
  if (!window.confirm("Mulai dari awal? Semua isi editor dan draf akan dihapus.")) return;
  hapusDraf();
  isiSemua(stateAwal());
  inputJudul.focus();
  umumkan("Editor dikosongkan.");
});

$("tombol-perbesar").addEventListener("click", (e) => {
  const besar = pratinjauLayar.classList.toggle("besar");
  e.currentTarget.setAttribute("aria-expanded", String(besar));
  e.currentTarget.textContent = besar ? "Perkecil" : "Perbesar";
});

// ---------- Mulai ----------

/** Ubah data halaman dari server menjadi state editor. */
function stateDariHalaman(d) {
  const kartu = (Array.isArray(d.kartu) ? d.kartu : [])
    .filter((k) => k && TIPE_KARTU.includes(k.tipe))
    .slice(0, BATAS.kartuMaks)
    .map((k) => kartuBaru(k.tipe, k));
  return {
    judul: typeof d.judul === "string" ? d.judul : "",
    bio: typeof d.bio === "string" ? d.bio : "",
    tema: TEMA.includes(d.tema) ? d.tema : "sunny",
    kartu,
  };
}

async function mulaiModeEdit() {
  let d;
  try {
    const res = await fetch(`data/${idEdit}.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    d = await res.json();
  } catch (err) {
    console.warn("Gagal memuat halaman untuk diedit:", err);
    const gagalId = idEdit;
    idEdit = null;
    aturTampilanJalur();
    isiSemua(muatDraf() ?? stateAwal());
    tampilkanGalat([{ pesan: `Halaman ${gagalId} tidak ditemukan, jadi editor dibuka untuk halaman baru.`, target: "judul" }], false);
    return;
  }
  // Dengan Worker aktif, semua halaman bisa diedit di sini: halaman dari Worker dengan
  // kode editnya, halaman lama dari Issue hanya dengan kode admin.
  const punyaKode = typeof d.kode_hash === "string";
  pakaiWorker = API_VALID;
  diubahAwal = typeof d.diubah === "string" ? d.diubah : null;
  if (pakaiWorker) {
    // Kode bisa datang dari tautan kelola (#kode=...) atau dari peramban ini.
    const dariTautan = new URLSearchParams(location.hash.slice(1)).get("kode") ?? "";
    let tersimpan = "";
    try {
      tersimpan = localStorage.getItem(KUNCI_KODE(idEdit)) ?? "";
    } catch {}
    const kode = RE_KODE.test(dariTautan) ? dariTautan : RE_KODE.test(tersimpan) ? tersimpan : "";
    $("kode-edit").value = kode;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    $("kotak-kode").hidden = false;
    $("tombol-hapus-worker").hidden = false;
    $("tautan-hapus").hidden = punyaKode;
    if (!punyaKode) $("kode-edit-bantu").textContent = "Halaman ini dibuat lewat GitHub: hanya kode admin yang bisa dipakai di sini. Pembuatnya tetap bisa mengedit lewat GitHub.";
  }
  aturTampilanJalur();
  document.body.classList.add("mode-edit");
  document.title = `Edit halaman ${idEdit} · Pembuat Halaman`;
  $("label-mode").textContent = `Edit halaman #${idEdit}`;
  $("judul-mode").replaceChildren("Poles halamanmu ", el("span", { class: "sorot" }, "lagi"), " 🛠️");
  $("sub-mode").textContent = pakaiWorker
    ? "Ubah isi lalu kirim perubahan. Perlu kode edit yang kamu dapat saat membuat halaman."
    : "Ubah isi lalu kirim perubahan lewat GitHub. Hanya pembuat halaman (akun GitHub yang sama) atau pengelola situs yang bisa menyimpan perubahan.";
  $("teks-tombol-buat").textContent = "Kirim perubahan";
  $("terbit-judul-teks").textContent = "Simpan perubahan";
  $("tautan-lihat").href = `page.html?id=${idEdit}`;
  if (REPO_VALID) $("tautan-hapus").href = buatUrlHapus(idEdit);
  $("kotak-edit").hidden = false;
  isiSemua(stateDariHalaman(d));
}

if (idEdit) mulaiModeEdit();
else {
  aturTampilanJalur();
  isiSemua(muatDraf() ?? stateAwal());
}
pasangEfek(document);
