// Gioco "Accendi il LED": circuiti di porte logiche generati per livello.
// Testi dalla pagina (data-*), nessun dato salvato, nessuna richiesta esterna.
(() => {
  const root = document.querySelector("[data-game]");
  if (!root) return;
  const T = root.dataset;
  const $ = (n) => root.querySelector(`[data-g="${n}"]`);
  const svg = $("svg"), swBox = $("switches"), msg = $("msg"), next = $("next");
  const fmt = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  const NS = "http://www.w3.org/2000/svg";
  const NAMES = "ABCDE";
  const OPS = {
    AND: (a, b) => a & b, OR: (a, b) => a | b, XOR: (a, b) => a ^ b,
    NAND: (a, b) => 1 - (a & b), NOR: (a, b) => 1 - (a | b),
  };

  // Generatore pseudo-casuale con seme: lo stesso livello è sempre lo stesso circuito.
  const rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const evalNode = (n, s) =>
    n.t === "in" ? s[n.i] : n.t === "not" ? 1 - evalNode(n.a, s) : OPS[n.op](evalNode(n.a, s), evalNode(n.b, s));

  function makeLevel(lv) {
    const k = lv <= 2 ? 2 : lv <= 5 ? 3 : lv <= 9 ? 4 : 5;
    const ops = lv <= 2 ? ["AND", "OR"] : lv <= 4 ? ["AND", "OR", "XOR"] : Object.keys(OPS);
    const pNot = lv <= 1 ? 0 : lv <= 3 ? 0.2 : 0.3;
    for (let attempt = 0; ; attempt++) {
      const r = rng(lv * 7919 + attempt * 104729 + 17);
      const pick = (a) => a[Math.floor(r() * a.length)];
      const build = (lo, hi, top) => {
        let n;
        if (hi - lo === 1) n = { t: "in", i: lo };
        else {
          const mid = lo + (r() < 0.5 ? Math.floor : Math.ceil)((hi - lo) / 2);
          n = { t: "g", op: pick(ops), a: build(lo, mid), b: build(mid, hi) };
        }
        return !top && r() < pNot ? { t: "not", a: n } : n;
      };
      const tree = build(0, k, true);
      const states = [...Array(1 << k)].map((_, m) => [...Array(k)].map((_, i) => (m >> i) & 1));
      const sol = states.filter((s) => evalNode(tree, s));
      if (!sol.length || sol.length === states.length) continue;
      const dist = (s) => Math.min(...sol.map((t) => t.reduce((d, v, i) => d + (v !== s[i]), 0)));
      const want = lv === 1 ? 1 : Math.min(k - 1, lv <= 4 ? 2 : 3);
      const starts = states.filter((s) => !evalNode(tree, s) && dist(s) >= want);
      if (!starts.length && attempt < 300) continue;
      const pool = starts.length ? starts : states.filter((s) => !evalNode(tree, s));
      const start = pick(pool);
      return { k, tree, start, best: dist(start) };
    }
  }

  // Disposizione: ingressi a sinistra, LED a destra, porte in colonne.
  const COL = 104, ROW = 68, GW = 54, GH = 44, PAD = 28;
  function layout(lv) {
    const nodes = [];
    const place = (n) => {
      if (n.t === "in") { n.col = 0; n.y = ROW / 2 + n.i * ROW; }
      else if (n.t === "not") { place(n.a); n.col = n.a.col; n.y = n.a.y; } // disegnata sulla pista, senza colonna
      else { place(n.a); place(n.b); n.col = Math.max(n.a.col, n.b.col) + 1; n.y = (n.a.y + n.b.y) / 2; }
      n.x = PAD + 10 + n.col * COL;
      if (n.t !== "not") nodes.push(n);
    };
    place(lv.tree);
    lv.nodes = nodes;
    lv.ledX = lv.tree.x + COL;
    lv.w = lv.ledX + PAD + 14;
    lv.h = lv.k * ROW;
  }
  const outX = (n) => (n.t === "in" ? n.x + 10 : n.x + GW / 2);

  const el = (name, attrs, parent) => {
    const e = document.createElementNS(NS, name);
    for (const a in attrs) e.setAttribute(a, attrs[a]);
    parent.append(e);
    return e;
  };

  let level = 1, lv, state, moves, solved, parts;

  function draw() {
    svg.textContent = "";
    svg.setAttribute("viewBox", `0 0 ${lv.w} ${lv.h}`);
    svg.setAttribute("aria-label", fmt(T.alt, { n: level }));
    const wires = el("g", {}, svg), body = el("g", {}, svg);
    parts = [];
    const path = (src, x2, y2, xm) => {
      const x1 = outX(src);
      const d = Math.abs(src.y - y2) < 0.5 ? `M${x1} ${src.y}H${x2}` : `M${x1} ${src.y}H${xm}V${y2}H${x2}`;
      parts.push([el("path", { d, class: "gw" }, wires), src]);
    };
    // Pista verso un piedino; una NOT si disegna sulla pista, subito prima del piedino.
    const wire = (from, x2, y2) => {
      if (from.t !== "not") return path(from, x2, y2, x2 - 16);
      path(from.a, x2 - 34, y2, x2 - 50);
      const g = el("g", { class: "gnot" }, body);
      el("path", { d: `M${x2 - 34} ${y2 - 9}L${x2 - 16} ${y2}L${x2 - 34} ${y2 + 9}Z` }, g);
      el("circle", { cx: x2 - 12, cy: y2, r: 3.5 }, g);
      parts.push([g, from]);
      parts.push([el("path", { d: `M${x2 - 8} ${y2}H${x2}`, class: "gw" }, wires), from]);
    };
    for (const n of lv.nodes) {
      if (n.t === "in") {
        const g = el("g", { class: "gin", "data-i": n.i }, body);
        el("circle", { cx: n.x, cy: n.y, r: 11 }, g);
        el("text", { x: n.x - 18, y: n.y + 5, "text-anchor": "end" }, g).textContent = NAMES[n.i];
        parts.push([g, n]);
      } else {
        wire(n.a, n.x - GW / 2, n.y - 11);
        wire(n.b, n.x - GW / 2, n.y + 11);
        const g = el("g", { class: "ggate" }, body);
        el("rect", { x: n.x - GW / 2, y: n.y - GH / 2, width: GW, height: GH, rx: 7 }, g);
        el("text", { x: n.x, y: n.y + 5, "text-anchor": "middle" }, g).textContent = n.op;
        parts.push([g, n]);
      }
    }
    wire(lv.tree, lv.ledX - 14, lv.tree.y);
    const led = el("g", { class: "gled" }, body);
    el("circle", { cx: lv.ledX, cy: lv.tree.y, r: 14, class: "gled-halo" }, led);
    el("circle", { cx: lv.ledX, cy: lv.tree.y, r: 10 }, led);
    parts.push([led, lv.tree]);

    swBox.textContent = "";
    for (let i = 0; i < lv.k; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "game-sw";
      b.dataset.i = i;
      b.innerHTML = `<span class="game-sw-name"></span><span class="game-sw-track" aria-hidden="true"><span></span></span><span class="game-sw-val" aria-hidden="true"></span>`;
      b.firstChild.textContent = NAMES[i];
      swBox.append(b);
    }
  }

  function update() {
    for (const [e, n] of parts) e.classList.toggle("on", !!evalNode(n, state));
    swBox.querySelectorAll(".game-sw").forEach((b, i) => {
      b.setAttribute("aria-pressed", state[i] ? "true" : "false");
      b.setAttribute("aria-label", fmt(T.switch, { name: NAMES[i], state: state[i] ? T.on : T.off }));
      b.lastChild.textContent = state[i];
      b.disabled = solved;
    });
    $("level").textContent = fmt(T.level, { n: level });
    $("moves").textContent = fmt(T.moves, { n: moves });
    $("best").textContent = fmt(T.best, { n: lv.best });
    const lit = !!evalNode(lv.tree, state);
    root.classList.toggle("lit", lit);
    msg.textContent = !lit ? T.ledOff : `${T.ledOn} ${moves <= lv.best ? T.perfect : fmt(T.solved, { n: moves, m: lv.best })}`;
    next.hidden = !solved;
  }

  function start(n) {
    level = n;
    lv = makeLevel(level);
    layout(lv);
    state = lv.start.slice();
    moves = 0;
    solved = false;
    draw();
    update();
  }

  function toggle(i) {
    if (solved || i == null || i >= lv.k) return;
    state[i] ^= 1;
    moves++;
    solved = !!evalNode(lv.tree, state);
    update();
    if (solved) next.focus({ preventScroll: true });
  }

  swBox.addEventListener("click", (e) => {
    const b = e.target.closest(".game-sw");
    if (b) toggle(+b.dataset.i);
  });
  svg.addEventListener("click", (e) => {
    const g = e.target.closest(".gin");
    if (g) toggle(+g.dataset.i);
  });
  next.addEventListener("click", () => {
    start(level + 1);
    swBox.querySelector(".game-sw")?.focus({ preventScroll: true });
  });
  $("reset").addEventListener("click", () => start(level));
  start(1);
})();
