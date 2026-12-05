// effects.js: efek interaktif ringan tanpa pustaka. Semua efek besar
// dimatikan bila pengguna memilih prefers-reduced-motion.

const mqGerak = window.matchMedia("(prefers-reduced-motion: reduce)");
const mqPointerHalus = window.matchMedia("(hover: hover) and (pointer: fine)");

export const gerakDikurangi = () => mqGerak.matches;
const pointerHalus = () => mqPointerHalus.matches;

/** Tandai dokumen bahwa JS aktif (mengaktifkan status awal reveal di CSS). */
export function tandaiJs() {
  document.documentElement.classList.add("js");
}

// ---------- Reveal saat scroll ----------

let pengamat = null;

/** Tampilkan elemen lalu cabut data-reveal setelah animasinya selesai. */
function munculkan(n) {
  n.classList.add("terlihat");
  const i = parseFloat(getComputedStyle(n).getPropertyValue("--i")) || 0;
  setTimeout(() => {
    n.removeAttribute("data-reveal");
    n.classList.remove("terlihat");
  }, 900 + i * 70);
}

/** Amati elemen [data-reveal] di dalam root; tampilkan saat masuk layar. */
export function pantauReveal(root = document) {
  // Urutan stagger dari atribut data-i (atribut style diblokir CSP di HTML).
  root.querySelectorAll("[data-i]").forEach((n) => n.style.setProperty("--i", n.dataset.i));
  const target = root.querySelectorAll("[data-reveal]:not(.terlihat)");
  if (gerakDikurangi() || !("IntersectionObserver" in window)) {
    target.forEach((n) => n.removeAttribute("data-reveal"));
    return;
  }
  pengamat ??= new IntersectionObserver(
    (entri) => {
      for (const e of entri) {
        if (e.isIntersecting) {
          pengamat.unobserve(e.target);
          munculkan(e.target);
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  target.forEach((n) => pengamat.observe(n));
}

// ---------- Tilt mengikuti kursor ----------

/** Pasang efek tilt pada elemen [data-tilt] di dalam root (desktop saja). */
export function pasangTilt(root = document, maksDerajat = 7) {
  if (gerakDikurangi() || !pointerHalus()) return;
  root.querySelectorAll("[data-tilt]:not([data-tilt-siap])").forEach((n) => {
    n.setAttribute("data-tilt-siap", "");
    let frame = 0;
    n.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = n.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        n.classList.add("sedang-tilt");
        n.style.setProperty("--ry", `${(x * maksDerajat * 2).toFixed(2)}deg`);
        n.style.setProperty("--rx", `${(-y * maksDerajat * 2).toFixed(2)}deg`);
      });
    });
    n.addEventListener("pointerleave", () => {
      cancelAnimationFrame(frame);
      n.classList.remove("sedang-tilt");
      n.style.setProperty("--rx", "0deg");
      n.style.setProperty("--ry", "0deg");
    });
  });
}

// ---------- Tombol magnetik ----------

/** Elemen [data-magnet] sedikit tertarik ke arah kursor (desktop saja). */
export function pasangMagnet(root = document, kekuatan = 0.3, maksPx = 12) {
  if (gerakDikurangi() || !pointerHalus()) return;
  root.querySelectorAll("[data-magnet]:not([data-magnet-siap])").forEach((n) => {
    n.setAttribute("data-magnet-siap", "");
    n.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const r = n.getBoundingClientRect();
      const dx = Math.max(-maksPx, Math.min(maksPx, (e.clientX - (r.left + r.width / 2)) * kekuatan));
      const dy = Math.max(-maksPx, Math.min(maksPx, (e.clientY - (r.top + r.height / 2)) * kekuatan));
      n.style.setProperty("--mx", `${dx.toFixed(1)}px`);
      n.style.setProperty("--my", `${dy.toFixed(1)}px`);
    });
    n.addEventListener("pointerleave", () => {
      n.style.setProperty("--mx", "0px");
      n.style.setProperty("--my", "0px");
    });
  });
}

// ---------- Kursor kustom ----------

let kursorSiap = false;

/** Kursor bulat yang mengikuti mouse dengan sedikit jeda (desktop saja). */
export function kursorKustom() {
  if (kursorSiap || gerakDikurangi() || !pointerHalus()) return;
  kursorSiap = true;
  const html = document.documentElement;
  const cincin = document.createElement("div");
  const titik = document.createElement("div");
  cincin.className = "kursor";
  titik.className = "kursor-titik";
  cincin.setAttribute("aria-hidden", "true");
  titik.setAttribute("aria-hidden", "true");
  document.body.append(cincin, titik);
  html.classList.add("kursor-aktif");

  let tx = -100;
  let ty = -100;
  let cx = tx;
  let cy = ty;
  let jalan = false;

  const langkah = () => {
    cx += (tx - cx) * 0.2;
    cy += (ty - cy) * 0.2;
    cincin.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    if (Math.abs(tx - cx) > 0.1 || Math.abs(ty - cy) > 0.1) {
      requestAnimationFrame(langkah);
    } else {
      jalan = false;
    }
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX;
      ty = e.clientY;
      titik.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      html.classList.add("kursor-tampil");
      if (!jalan) {
        jalan = true;
        requestAnimationFrame(langkah);
      }
      const interaktif = e.target instanceof Element && e.target.closest("a, button, [data-tilt], label, select, summary");
      cincin.classList.toggle("di-atas-tautan", Boolean(interaktif));
    },
    { passive: true },
  );
  // Keluar jendela atau masuk iframe (mis. video): tampilkan kursor bawaan lagi.
  document.addEventListener("pointerout", (e) => {
    if (!e.relatedTarget || e.relatedTarget.tagName === "IFRAME") html.classList.remove("kursor-tampil");
  });
  mqGerak.addEventListener("change", () => {
    if (gerakDikurangi()) html.classList.remove("kursor-aktif", "kursor-tampil");
  });
}

// ---------- Konfeti ----------

/** Ledakan konfeti kecil. Tidak melakukan apa pun bila gerak dikurangi. */
export function konfeti({ x = 0.5, y = 0.35, jumlah = 140 } = {}) {
  if (gerakDikurangi()) return;
  const kanvas = document.createElement("canvas");
  kanvas.className = "kanvas-konfeti";
  kanvas.setAttribute("aria-hidden", "true");
  document.body.append(kanvas);
  const ctx = kanvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  kanvas.width = w * dpr;
  kanvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const gaya = getComputedStyle(document.body);
  const warna = ["--aksen-1", "--aksen-2", "--aksen-3", "--teks"]
    .map((v) => gaya.getPropertyValue(v).trim())
    .filter(Boolean)
    .concat(["#ff7a5c", "#5fe3b4", "#7cc7ff", "#ffc531", "#b69cff"]);

  const partikel = Array.from({ length: jumlah }, () => {
    const sudut = Math.random() * Math.PI * 2;
    const laju = 5 + Math.random() * 9;
    return {
      x: x * w,
      y: y * h,
      vx: Math.cos(sudut) * laju,
      vy: Math.sin(sudut) * laju - 6,
      ukuran: 6 + Math.random() * 7,
      putar: Math.random() * Math.PI,
      vputar: (Math.random() - 0.5) * 0.35,
      warna: warna[Math.floor(Math.random() * warna.length)],
      bulat: Math.random() < 0.35,
    };
  });

  const mulai = performance.now();
  const durasi = 2200;
  const gambar = (t) => {
    const umur = t - mulai;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = Math.max(0, 1 - umur / durasi);
    for (const p of partikel) {
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.32;
      p.x += p.vx;
      p.y += p.vy;
      p.putar += p.vputar;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.putar);
      ctx.fillStyle = p.warna;
      if (p.bulat) {
        ctx.beginPath();
        ctx.arc(0, 0, p.ukuran / 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.ukuran / 2, -p.ukuran / 4, p.ukuran, p.ukuran / 2);
      }
      ctx.restore();
    }
    if (umur < durasi) requestAnimationFrame(gambar);
    else kanvas.remove();
  };
  requestAnimationFrame(gambar);
}

/** Pasang semua efek umum sekaligus pada root. */
export function pasangEfek(root = document) {
  pantauReveal(root);
  pasangTilt(root);
  pasangMagnet(root);
  kursorKustom();
}
