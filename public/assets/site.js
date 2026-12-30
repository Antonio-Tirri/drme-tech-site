// Pulsante "Copia" per l'indirizzo email.
document.querySelectorAll("[data-copy]").forEach((btn) => {
  const label = btn.textContent;
  btn.addEventListener("click", () => {
    const done = () => {
      btn.textContent = btn.dataset.done;
      setTimeout(() => (btn.textContent = label), 1800);
    };
    navigator.clipboard?.writeText(btn.dataset.copy).then(done).catch(() => {
      const r = document.createRange();
      r.selectNodeContents(document.getElementById("email"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
  });
});

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Veicolo: cavi, centraline e infine fari e luci posteriori si accendono uno alla volta mentre la sezione scorre nello schermo.
document.querySelectorAll("[data-car]").forEach((sec) => {
  if (reduceMotion) return; // tutto acceso, fermo
  const parts = [...sec.querySelectorAll(".wire, .node, .lamp")];
  sec.classList.add("armed");
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = sec.getBoundingClientRect();
    // 0 quando la sezione entra dal basso, 1 quando il suo centro arriva a metà schermo.
    const k = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.5 + r.height * 0.5)));
    parts.forEach((p, i) => p.classList.toggle("lit", i / parts.length < k * 1.3));
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update);
  update();
});

// Timeline: la pista si riempie quando la sezione è visibile.
document.querySelectorAll("[data-timeline]").forEach((tl) => {
  if (reduceMotion || !("IntersectionObserver" in window)) return;
  tl.classList.add("armed");
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { tl.classList.add("in"); io.disconnect(); }
  }), { threshold: 0.4 });
  io.observe(tl);
});

// Scia luminosa del cursore (solo mouse, solo se il movimento è consentito).
if (!reduceMotion && matchMedia("(hover: hover) and (pointer: fine)").matches) {
  const cv = document.createElement("canvas");
  cv.className = "trail";
  cv.setAttribute("aria-hidden", "true");
  document.body.append(cv);
  const cx = cv.getContext("2d");
  const rgb = getComputedStyle(document.documentElement).getPropertyValue("--trail").trim() || "24, 119, 242";
  let pts = [], raf = 0, dpr = 1;
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  addEventListener("resize", size);
  const frame = () => {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    pts.forEach((p) => (p.a -= 0.05));
    pts = pts.filter((p) => p.a > 0);
    cx.lineWidth = 2; cx.lineCap = "round";
    for (let i = 1; i < pts.length; i++) {
      cx.strokeStyle = `rgba(${rgb}, ${pts[i].a * 0.8})`;
      cx.beginPath(); cx.moveTo(pts[i - 1].x, pts[i - 1].y); cx.lineTo(pts[i].x, pts[i].y); cx.stroke();
    }
    raf = pts.length ? requestAnimationFrame(frame) : 0;
  };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    pts.push({ x: e.clientX, y: e.clientY, a: 1 });
    if (pts.length > 40) pts.shift();
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });
}

// Form contatti: compone un'email nel programma di posta del visitatore (il sito non salva né invia dati).
document.querySelectorAll("form[data-mailto]").forEach((f) => {
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = (n) => (f.elements[n]?.value || "").trim();
    const labels = [...f.querySelectorAll("label")].map((l) => l.firstChild.textContent.trim());
    const body = ["name", "email", "type", "timing", "message"]
      .map((n, i) => `${labels[i]}: ${n === "message" ? "\n" : ""}${v(n)}`).join("\n");
    location.href = `mailto:${f.dataset.mailto}?subject=${encodeURIComponent(`${f.dataset.subject} — ${v("name")}`)}&body=${encodeURIComponent(body)}`;
  });
});

// Fascia dei settori: scorre piano da sola; si può trascinare (mouse o dito) e spostare con le frecce, avanti e indietro.
// Si ferma col mouse sopra. Con "riduci movimento" resta una lista ferma su più righe.
(() => {
  const band = document.querySelector(".band");
  if (!band || reduceMotion) return;
  const view = band.querySelector(".band-view"), track = band.querySelector(".band-track");
  const row = track.querySelector(".band-row"), nav = band.querySelector(".band-nav");
  if (!view || !row) return;
  band.classList.add("live");
  if (nav) nav.hidden = false;
  let x = 0, len = 1, speed = 0, last = 0, raf = 0, hover = false, drag = null, vel = 0, goal = null, visible = true;
  const measure = () => { len = row.getBoundingClientRect().width || 1; speed = len / (innerWidth <= 860 ? 70 : 125); };
  const wrap = () => { x = ((x % len) + len) % len; };
  const frame = (now) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (drag) {
      // segue il dito
    } else if (goal !== null) {
      const d = goal - x, k = 1 - Math.pow(0.0005, dt);
      x += d * k;
      if (Math.abs(d) < 0.5) { x = goal; goal = null; }
    } else if (Math.abs(vel) > 5) {
      x += vel * dt; vel *= Math.pow(0.05, dt); // lancio che rallenta
    } else if (!hover) x += speed * dt;
    if (goal === null) wrap();
    track.style.transform = `translate3d(${-x}px,0,0)`;
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } };
  view.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hover = true; });
  view.addEventListener("pointerleave", () => { hover = false; });
  view.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag = { id: e.pointerId, sx: e.clientX, x0: x, t: performance.now(), px: e.clientX, moved: false };
    goal = null; vel = 0;
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.sx;
    if (!drag.moved && Math.abs(dx) > 6) { drag.moved = true; band.classList.add("dragging"); try { view.setPointerCapture(e.pointerId); } catch {} }
    if (!drag.moved) return;
    const now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
    vel = -(e.clientX - drag.px) / dt;
    drag.t = now; drag.px = e.clientX;
    x = drag.x0 - dx;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved || performance.now() - drag.t > 120) vel = 0;
    drag = null; band.classList.remove("dragging");
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
  band.querySelectorAll(".band-btn").forEach((b) => b.addEventListener("click", () => {
    const step = Math.min(view.clientWidth * 0.6, 700) * +b.dataset.dir;
    vel = 0;
    goal = (goal ?? x) + step;
    if (goal < 0) { x += len; goal += len; }
    start();
  }));
  measure();
  new ResizeObserver(measure).observe(row);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : (cancelAnimationFrame(raf), raf = 0); }).observe(band);
  document.addEventListener("visibilitychange", start);
})();
