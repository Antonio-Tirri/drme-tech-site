// Home "scrollytelling": animazioni legate allo scorrimento, senza librerie.
// - La pagina scorre in modo nativo (niente scroll "dirottato"): ammorbidiamo solo l'avanzamento
//   delle animazioni, così il movimento resta fluido anche con la rotella a scatti.
// - Con "riduci movimento" non parte nulla: la pagina resta statica e completa (scheda montata, testi visibili).
// - Il ciclo di disegno gira solo mentre qualcosa si sta ancora muovendo, poi si ferma.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = (x) => x * x * (3 - 2 * x);
  const vh = () => window.innerHeight || 1;

  // ---- Titoli lettera per lettera (il testo vero resta leggibile dagli screen reader) ----
  const splits = [...document.querySelectorAll("[data-split]")];
  splits.forEach((el) => {
    const text = el.textContent.trim();
    const sr = document.createElement("span");
    sr.className = "sr";
    sr.textContent = text;
    const vis = document.createElement("span");
    vis.setAttribute("aria-hidden", "true");
    let i = 0;
    text.split(/\s+/).forEach((word, wi) => {
      if (wi) vis.append(" ");
      const w = document.createElement("span");
      w.className = "w";
      for (const c of word) {
        const ch = document.createElement("span");
        ch.className = "ch";
        ch.style.setProperty("--i", i++);
        ch.textContent = c;
        w.append(ch);
      }
      vis.append(w);
    });
    el.replaceChildren(sr, vis);
    el.classList.add("split", "armed");
  });
  const stag = [...document.querySelectorAll("[data-stagger]")];
  stag.forEach((el) => el.classList.add("armed"));
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { threshold: 0.25, rootMargin: "0px 0px -8% 0px" });
    [...splits, ...stag].forEach((el) => io.observe(el));
  } else {
    [...splits, ...stag].forEach((el) => el.classList.add("in"));
  }

  // ---- Scene legate allo scorrimento ----
  // Ogni scena: target(rect) → avanzamento 0..1; apply(valore ammorbidito).
  const scenes = [];
  const add = (el, target, apply, smooth = 0.14) => scenes.push({ el, target, apply, smooth, cur: null });

  // Pista in cima: quanto della pagina è stato letto.
  const pista = document.querySelector(".scroll-pista");
  if (pista) {
    const bar = pista.firstElementChild;
    add(pista, () => clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - vh())),
      (k) => bar.style.setProperty("--k", k.toFixed(4)), 0.2);
  }

  // Scheda che si monta: un passo per servizio.
  const asm = document.querySelector("[data-asm]");
  if (asm) {
    const steps = [...asm.querySelectorAll(".asm-step")];
    const N = steps.length;
    const rig = asm.querySelector(".rig");
    const meter = asm.querySelector(".asm-meter");
    const L = [...asm.querySelectorAll(".ly")];
    const traces = [...asm.querySelectorAll(".trace")];
    asm.style.setProperty("--steps", N);
    asm.classList.add("armed");
    asm.classList.remove("lit");
    const narrow = matchMedia("(max-width: 860px)");
    // Altezza della barra in alto (su telefono va su più righe): la scena fissa parte sotto.
    const hdr = document.querySelector("header.top");
    const setHdr = () => hdr && document.documentElement.style.setProperty("--hdr", hdr.offsetHeight + "px");
    setHdr();
    addEventListener("resize", setHdr);
    let shown = -1;
    // Ogni strato ha data-at: il passo in cui compare (-1 = c'è da subito: ombra e livelli del circuito).
    // Gli strati restano separati per tutti i passi, così si vede che la scheda è fatta di più livelli;
    // all'ultimo passo si compattano. Solo trasformazioni e opacità: niente che costringa a ridisegnare.
    const at = L.map((ly) => +ly.dataset.at);
    const base = L.map((ly) => (ly.classList.contains("ly-shadow") ? -1 : 0));
    let order = 0;
    const idx = L.map((ly, i) => (base[i] < 0 ? -1 : order++));
    rig.style.setProperty("--sc", "0.86");
    const last = new Array(L.length).fill("");
    const set = (el, i, z, a) => {
      const key = z.toFixed(1) + "|" + a.toFixed(2);
      if (key === last[i]) return;
      last[i] = key;
      el.style.transform = `translateZ(${z.toFixed(1)}px)`;
      el.style.opacity = a.toFixed(2);
    };
    add(asm, (r) => clamp(-r.top / Math.max(1, r.height - vh())), (k) => {
      const p = k * N; // 0..N
      const settle = ease(clamp(p - (N - 1))); // ultimo passo: la scheda si compatta
      const spread = (narrow.matches ? 30 : 50) * (1 - 0.88 * settle);
      L.forEach((ly, i) => {
        if (idx[i] < 0) return;
        const a = at[i] < 0 ? 1 : ease(clamp((p - at[i]) / 0.6));
        set(ly, i, idx[i] * spread + (1 - a) * 360, a);
      });
      const draw = clamp(p / 0.9);
      if (draw < 1 || traces[0].style.getPropertyValue("--draw") !== "1.000") {
        traces.forEach((t, i) => t.style.setProperty("--draw", clamp(draw * 1.6 - i * 0.08).toFixed(3)));
      }
      rig.style.setProperty("--rx", (56 - 22 * settle - p * 1.5).toFixed(2) + "deg");
      rig.style.setProperty("--rz", (-32 + p * 3 + settle * 10).toFixed(2) + "deg");
      const cur = Math.min(N - 1, Math.floor(p));
      if (cur !== shown) {
        steps.forEach((s, i) => s.classList.toggle("on", i === cur));
        shown = cur;
      }
      meter.style.setProperty("--m", clamp(p / N).toFixed(3));
      asm.classList.toggle("lit", p > N - 0.5);
    }, 0.1);
  }

  // Fascia dei settori: le due righe scorrono in versi opposti.
  const band = document.querySelector("[data-band]");
  if (band) {
    band.classList.add("armed");
    const [r1, r2] = band.querySelectorAll(".band-row");
    add(band, (r) => clamp((vh() - r.top) / (vh() + r.height)), (k) => {
      const w1 = Math.max(0, r1.scrollWidth - band.clientWidth + 32);
      const w2 = Math.max(0, r2.scrollWidth - band.clientWidth + 32);
      r1.style.setProperty("--x", (-k * w1).toFixed(1) + "px");
      r2.style.setProperty("--x", (-(1 - k) * w2).toFixed(1) + "px");
    });
  }

  // Sezioni che si aprono a tutto schermo entrando.
  document.querySelectorAll("[data-reveal]").forEach((sec) => {
    sec.classList.add("armed");
    add(sec, (r) => clamp((vh() - r.top) / (vh() * 0.7)), (k) => sec.style.setProperty("--r", (1 - ease(k)).toFixed(3)));
  });

  // Chiusura: il LED si accende man mano che arriva.
  const fin = document.querySelector("[data-finale]");
  if (fin) add(fin, (r) => clamp((vh() - r.top) / (vh() * 0.8)), (k) => fin.style.setProperty("--g", ease(k).toFixed(3)));

  if (!scenes.length) return;

  // ---- Ciclo: legge lo scorrimento, ammorbidisce, applica; si ferma quando tutto è fermo ----
  let raf = 0;
  const frame = () => {
    raf = 0;
    let moving = false;
    // Prima tutte le letture, poi tutte le scritture: così il browser non ricalcola il layout a metà.
    const targets = scenes.map((s) => s.target(s.el.getBoundingClientRect()));
    scenes.forEach((s, i) => {
      const t = targets[i];
      if (s.cur === null) s.cur = t;
      else s.cur += (t - s.cur) * s.smooth;
      if (Math.abs(t - s.cur) < 0.0004) s.cur = t; else moving = true;
      s.apply(s.cur);
    });
    if (moving) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener("scroll", kick, { passive: true });
  addEventListener("resize", kick);
  frame();
})();
