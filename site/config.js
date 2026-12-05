// Konfigurasi situs. Ubah REPO bila repositori dipindah atau di-fork.
// API dan TURNSTILE_SITEKEY: bila keduanya diisi, editor mengirim lewat
// Cloudflare Worker (tanpa akun GitHub). Kosongkan untuk kembali ke jalur Issue.
window.CONFIG = Object.freeze({
  REPO: "MohRamadan24/page-generator",
  API: "https://api.trinitymerge.my.id",
  TURNSTILE_SITEKEY: "0x4AAAAAAGhCUg25bDuSsYY3",
});
