// Base comune dei giochi: testi dalla pagina (JSON dai file di lingua), disegno SVG, livelli con seme.
// Nessun dato salvato, nessuna richiesta esterna.
window.DRME_GIOCO = (name) => {
  const root = document.querySelector(`[data-gioco="${name}"]`);
  if (!root) return null;
  const T = Object.assign({}, ...[...root.querySelectorAll('script[type="application/json"]')].map((s) => JSON.parse(s.textContent)));
  const $ = (n) => root.querySelector(`[data-g="${n}"]`);
  const fmt = (s, o = {}) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  const put = (n, key, o) => { $(n).textContent = fmt(T[key], o); };
  const el = (tag, attrs, parent, text) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const a in attrs) e.setAttribute(a, attrs[a]);
    if (text != null) e.textContent = text;
    if (parent) parent.append(e);
    return e;
  };
  // Generatore pseudo-casuale con seme: lo stesso livello è sempre uguale.
  const rng = (seed) => {
    const r = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.int = (n) => Math.floor(r() * n);
    r.pick = (a) => a[r.int(a.length)];
    r.shuffle = (a) => {
      a = a.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
      return a;
    };
    return r;
  };
  // Livelli: start(n) prepara il livello, done(testo) lo chiude e offre il successivo.
  let level = 1;
  const next = $("next");
  const run = (start) => {
    const go = (n) => {
      level = n;
      root.classList.remove("lit");
      next.hidden = true;
      put("level", "level", { n });
      start(n);
    };
    next.addEventListener("click", () => { go(level + 1); root.querySelector('[data-g="reset"]').focus({ preventScroll: true }); });
    $("reset").addEventListener("click", () => go(level));
    go(1);
  };
  const done = (text) => {
    root.classList.add("lit");
    $("msg").textContent = text;
    next.hidden = false;
    next.focus({ preventScroll: true });
  };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { root, T, $, fmt, put, el, rng, run, done, calm };
};
