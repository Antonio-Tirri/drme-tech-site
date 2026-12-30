// Supercar 3D a linee tratteggiate, disegnata su canvas senza librerie.
// - Scorrendo, l'auto ruota e i componenti (rete CAN, centralina, quadro, volante, fari,
//   telecamere, luci posteriori) si accendono uno alla volta con i loro cablaggi colorati.
// - "Riduci movimento": un solo disegno fermo, vista di tre quarti, tutto acceso.
// - Il ciclo di disegno gira solo mentre la sezione è a schermo.
(() => {
  const sec = document.querySelector("[data-supercar]");
  if (!sec) return;
  const stage = sec.querySelector(".car-stage");
  const view = stage.querySelector(".car-view");
  const canvas = view.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = matchMedia("(max-width: 860px)");
  const css = getComputedStyle(document.documentElement);
  const col = (v, d) => (css.getPropertyValue(v) || d).trim();
  const C = {
    body: col("--car-wire", "#7d9fd6"), dim: col("--car-hi", "#4c6a99"), off: col("--wire-off", "#1f2c44"),
    blue: col("--blue", "#1877f2"), blueText: col("--blue-text", "#5ea2ff"), amber: col("--amber", "#ffb020"),
    red: col("--red", "#ff3b47"), teal: col("--teal", "#1fd1c1"), green: col("--green", "#3ddc84"),
    head: col("--headlight", "#f2f8ff"), ink: col("--ink", "#eaf1ff"),
  };
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

  // ---- Modello: sezioni trasversali lungo l'auto (x = lunghezza, y = altezza, z = larghezza) ----
  // [x, mezza larghezza, altezza fiancata, altezza tetto, mezza larghezza tetto]
  const ST = [
    [-2.30, 0.55, 0.36, 0.40, 0.42],
    [-2.08, 0.86, 0.48, 0.53, 0.70],
    [-1.65, 0.98, 0.60, 0.66, 0.80],
    [-1.05, 1.00, 0.68, 0.76, 0.78],
    [-0.60, 1.00, 0.72, 1.00, 0.62],
    [-0.15, 1.00, 0.75, 1.15, 0.55],
    [0.40, 1.02, 0.79, 1.13, 0.52],
    [0.95, 1.05, 0.83, 0.97, 0.56],
    [1.50, 1.05, 0.85, 0.90, 0.70],
    [2.00, 1.00, 0.84, 0.88, 0.80],
    [2.30, 0.92, 0.78, 0.82, 0.80],
  ];
  const FLOOR = 0.2;
  const ring = ([x, w, ys, yt, wt]) => [
    [x, FLOOR, -w * 0.94], [x, ys, -w], [x, yt, -wt], [x, yt, wt], [x, ys, w], [x, FLOOR, w * 0.94],
  ];
  const rings = ST.map(ring);
  const longs = rings[0].map((_, j) => rings.map((r) => r[j]));
  const circle = (cx, cy, cz, r, plane, n = 28) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, u = Math.cos(a) * r, v = Math.sin(a) * r;
      pts.push(plane === "x" ? [cx, cy + u, cz + v] : [cx + u, cy + v, cz]);
    }
    return pts;
  };
  const wheels = [];
  for (const x of [-1.45, 1.45]) for (const z of [-1.02, 1.02]) {
    wheels.push(circle(x, 0.36, z, 0.36, "z"), circle(x, 0.36, z, 0.2, "z", 18));
  }
  // Finestrini laterali e parabrezza
  const glass = [
    [[-0.95, 0.78, -0.82], [-0.15, 1.1, -0.6], [0.9, 0.98, -0.62], [1.2, 0.86, -0.95], [-0.95, 0.78, -0.82]],
    [[-0.95, 0.78, 0.82], [-0.15, 1.1, 0.6], [0.9, 0.98, 0.62], [1.2, 0.86, 0.95], [-0.95, 0.78, 0.82]],
  ];

  // Alettone posteriore e prese d'aria laterali
  const aero = [
    [[2.05, 1.02, -0.92], [2.05, 1.02, 0.92]],
    [[1.92, 1.0, -0.92], [2.12, 1.04, -0.92]], [[1.92, 1.0, 0.92], [2.12, 1.04, 0.92]],
    [[2.0, 0.86, -0.5], [2.04, 1.01, -0.5]], [[2.0, 0.86, 0.5], [2.04, 1.01, 0.5]],
    [[0.55, 0.42, -1.04], [1.05, 0.66, -1.06], [1.05, 0.42, -1.06], [0.55, 0.42, -1.04]],
    [[0.55, 0.42, 1.04], [1.05, 0.66, 1.06], [1.05, 0.42, 1.06], [0.55, 0.42, 1.04]],
  ];

  // ---- Componenti e cablaggi, nell'ordine in cui si accendono ----
  const ECU = [0.2, 0.38, 0];
  const parts = [
    { id: "bus", c: C.blue, at: [1.2, 0.3, 0], wires: [[[-2.0, 0.3, 0], [2.1, 0.3, 0]]], dots: [[-1.0, 0.3, 0], [1.2, 0.3, 0]] },
    { id: "ecu", c: C.blueText, at: ECU, wires: [[[0.2, 0.3, 0], ECU]], box: ECU },
    { id: "cluster", c: C.teal, at: [-0.55, 0.86, -0.42], wires: [[ECU, [0.2, 0.62, -0.42], [-0.55, 0.84, -0.42]]], box: [-0.55, 0.86, -0.42] },
    { id: "wheel", c: C.teal, at: [-0.32, 0.8, -0.42], wires: [[[0.2, 0.62, -0.42], [-0.2, 0.72, -0.42]]], ring: circle(-0.32, 0.8, -0.42, 0.17, "x", 22) },
    { id: "front", c: C.amber, at: [-2.1, 0.5, -0.74], light: C.head,
      wires: [[ECU, [-1.9, 0.38, 0], [-1.98, 0.46, -0.72]], [[-1.9, 0.38, 0], [-1.98, 0.46, 0.72]]],
      lamps: [[[-2.14, 0.5, -0.9], [-2.04, 0.53, -0.52]], [[-2.14, 0.5, 0.9], [-2.04, 0.53, 0.52]]] },
    { id: "camera", c: C.green, at: [-2.3, 0.4, 0],
      wires: [[[-2.0, 0.3, 0], [-2.28, 0.4, 0]], [[2.1, 0.3, 0], [2.29, 0.62, 0]]], dots: [[-2.3, 0.4, 0], [2.3, 0.62, 0]] },
    { id: "rear", c: C.red, at: [2.3, 0.74, 0.86], light: C.red,
      wires: [[ECU, [2.0, 0.4, 0], [2.24, 0.72, 0]]],
      lamps: [[[2.31, 0.74, -0.86], [2.31, 0.74, 0.86]]] },
  ];
  const tags = Object.fromEntries([...stage.querySelectorAll(".car-tags li")].map((li) => [li.dataset.part, li]));
  parts.forEach((p) => tags[p.id]?.style.setProperty("--c", p.c));

  // ---- Proiezione ----
  let W = 0, H = 0, dpr = 1, f = 1, cx = 0, cy = 0;
  const D = 7.5, PITCH = 0.3;
  let yaw = -0.75;
  const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
  const proj = ([x, y, z]) => {
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    y -= 0.55;
    const x1 = x * cyw - z * syw, z1 = x * syw + z * cyw;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const k = f / (D + z2);
    return [cx + x1 * k, cy - y2 * k, z2];
  };
  const fade = (z) => 0.42 + 0.58 * clamp((2.6 - z) / 5.2);

  function size() {
    const r = view.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    f = Math.min(W / 4.7, H / 2.3) * D;
    cx = W / 2; cy = H * 0.52;
  }

  function line(pts, color, width, dash, offset = 0, alpha = 1) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineDashOffset = offset;
    ctx.beginPath();
    let za = 0;
    pts.forEach((p, i) => { const [sx, sy, sz] = proj(p); za += sz; i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
    ctx.globalAlpha = alpha * fade(za / pts.length);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function glow(p, color, r) {
    const [sx, sy] = proj(p);
    ctx.shadowColor = color; ctx.shadowBlur = r * 3;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
  }

  let lit = parts.length, t = 0;
  function draw() {
    ctx.clearRect(0, 0, W, H);
    // Ombra a terra
    ctx.setLineDash([]);
    line([[-2.4, 0.01, -1.15], [2.4, 0.01, -1.15], [2.4, 0.01, 1.15], [-2.4, 0.01, 1.15], [-2.4, 0.01, -1.15]], C.dim, 1, [2, 6]);
    // Carrozzeria tratteggiata
    longs.forEach((l, j) => line(l, C.body, j === 2 || j === 3 ? 1.6 : 1.3, [7, 6]));
    rings.forEach((r) => line([...r, r[0]], C.dim, 1, [4, 6]));
    glass.forEach((g) => line(g, C.body, 1.1, [3, 5]));
    aero.forEach((a) => line(a, C.body, 1.4, [5, 4]));
    wheels.forEach((w, i) => line(w, i % 2 ? C.dim : C.body, i % 2 ? 1 : 1.6, i % 2 ? [] : [6, 4]));
    // Cablaggi e componenti
    parts.forEach((p, i) => {
      const on = i < lit;
      const c = on ? p.c : C.off;
      p.wires.forEach((w) => line(w, c, on ? 2.6 : 1.6, [8, 7], on ? -t * 28 : 0, on ? 1 : 0.8));
      if (p.ring) line(p.ring, c, on ? 2.4 : 1.4, []);
      if (p.box) {
        const [sx, sy] = proj(p.box); const s = p.id === "ecu" ? 9 : 7;
        ctx.setLineDash([]); ctx.fillStyle = c;
        if (on) { ctx.shadowColor = c; ctx.shadowBlur = 16; }
        ctx.fillRect(sx - s, sy - s * 0.7, s * 2, s * 1.4); ctx.shadowBlur = 0;
      }
      (p.dots || []).forEach((d) => (on ? glow(d, c, 4) : glow(d, C.off, 3)));
      (p.lamps || []).forEach((l) => {
        if (on) { ctx.shadowColor = p.light; ctx.shadowBlur = 16; }
        line(l, on ? p.light : C.off, on ? 4 : 2.5, []);
        ctx.shadowBlur = 0;
      });
    });
    // Legenda: i componenti accesi si colorano. Richiamo: solo quello appena acceso, accanto al pezzo.
    parts.forEach((p, i) => tags[p.id]?.classList.toggle("on", i < lit));
    const cur = parts[lit - 1];
    if (cur && tags[cur.id]) {
      const [sx, sy] = proj(cur.at);
      if (callout.dataset.part !== cur.id) {
        callout.dataset.part = cur.id;
        callout.textContent = tags[cur.id].textContent;
        callout.style.setProperty("--c", cur.c);
      }
      callout.style.setProperty("--x", sx.toFixed(1) + "px");
      callout.style.setProperty("--y", sy.toFixed(1) + "px");
      callout.classList.toggle("left", sx > W * 0.6);
      callout.classList.add("on");
    } else callout.classList.remove("on");
  }

  const callout = document.createElement("span");
  callout.className = "car-callout";
  callout.setAttribute("aria-hidden", "true");
  stage.querySelector(".car-view").append(callout);
  stage.classList.add("drawn");
  size();

  if (reduce) {
    draw();
    addEventListener("resize", () => { size(); draw(); });
    return;
  }

  // ---- Animazione legata allo scorrimento ----
  sec.classList.add("armed");
  let k = 0, kt = 0, raf = 0, last = 0, visible = false, idle = 0;
  const target = () => {
    const r = sec.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height - innerHeight));
  };
  const frame = (now) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now; t += dt;
    kt = target();
    k += (kt - k) * 0.08;
    idle += dt * 0.12; // rotazione lenta anche da fermi
    yaw = -0.9 + k * TAU * 0.75 + idle;
    lit = Math.min(parts.length, Math.floor(clamp((k - 0.04) / 0.8) * parts.length + (k > 0.04 ? 1 : 0)));
    draw();
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : (cancelAnimationFrame(raf), raf = 0); }).observe(view);
  document.addEventListener("visibilitychange", start);
  addEventListener("resize", () => { size(); start(); });
  narrow.addEventListener?.("change", () => { size(); start(); });
  lit = 0;
  draw();
})();
