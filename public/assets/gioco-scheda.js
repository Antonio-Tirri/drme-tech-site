// Gioco "Sbroglia la scheda": piste tra piazzole con lo stesso numero, uno o due strati.
(() => {
  const G = window.DRME_GIOCO?.("scheda");
  if (!G) return;
  const { T, $, fmt, put, el } = G;
  const svg = $("svg"), layerBtn = $("layer"), C = 40;
  const HOLE = -2, FREE = -1;

  const conf = (lv) =>
    lv === 1 ? { s: 5, k: 3, holes: 0, layers: 1 } : lv === 2 ? { s: 6, k: 4, holes: 0, layers: 1 }
    : lv === 3 ? { s: 6, k: 5, holes: 1, layers: 1 } : lv === 4 ? { s: 7, k: 5, holes: 2, layers: 1 }
    : lv <= 6 ? { s: 6, k: 5, holes: 1, layers: 2 } : lv <= 9 ? { s: 7, k: 6, holes: 2, layers: 2 }
    : { s: 8, k: 7, holes: 3, layers: 2 };

  const around = (c, s) => {
    const x = c % s, y = (c / s) | 0, o = [];
    if (x) o.push(c - 1);
    if (x < s - 1) o.push(c + 1);
    if (y) o.push(c - s);
    if (y < s - 1) o.push(c + s);
    return o;
  };

  // Percorso più corto tra due piazzole; ogni passo e ogni via valgono 1.
  function shortest(occ, s, layers, a, b) {
    const seen = new Map(), q = [];
    for (let l = 0; l < layers; l++) { q.push([a, l]); seen.set(a * 2 + l, null); }
    for (let h = 0; h < q.length; h++) {
      const [c, l] = q[h], me = c * 2 + l;
      if (c === b) {
        const path = [];
        for (let k = me; k != null; k = seen.get(k)) path.unshift({ c: k >> 1, l: k & 1 });
        return path;
      }
      const go = (c2, l2) => { const k = c2 * 2 + l2; if (!seen.has(k)) { seen.set(k, me); q.push([c2, l2]); } };
      for (const n of around(c, s)) if (n === b || occ[l][n] === FREE) go(n, l);
      if (layers > 1 && c !== a && occ[1 - l][c] === FREE) go(c, 1 - l);
    }
    return null;
  }

  const lay = (occ, path, n) => path.forEach(({ c, l }) => { if (occ[l][c] === FREE) occ[l][c] = n; });
  const empty = (s, holes, pads) => {
    const occ = [Array(s * s).fill(FREE), Array(s * s).fill(FREE)];
    for (const o of occ) { holes.forEach((c) => (o[c] = HOLE)); pads.forEach((p, n) => p.forEach((c) => (o[c] = n))); }
    return occ;
  };

  // Tracciato casuale valido: le sue estremità diventano le piazzole, quindi una soluzione esiste sempre.
  function attempt(r, { s, k, holes: hn, layers }) {
    const holes = r.shuffle([...Array(s * s).keys()]).slice(0, hn);
    const occ = empty(s, holes, []);
    const both = (c) => occ[0][c] === FREE && occ[1][c] === FREE;
    const paths = [];
    for (let n = 0; n < k; n++) {
      const starts = [...Array(s * s).keys()].filter(both);
      if (!starts.length) return null;
      let l = r.int(layers);
      const path = [{ c: r.pick(starts), l }], used = new Set([path[0].c]);
      const want = s - 1 + r.int(s);
      while (path.length <= want) {
        const { c } = path[path.length - 1];
        const free = (x) => occ[l][x] === FREE && !used.has(x);
        const canVia = layers > 1 && path.length > 2 && path[path.length - 2].c !== c && occ[1 - l][c] === FREE;
        if (canVia && r() < 0.22) { l = 1 - l; path.push({ c, l }); continue; }
        const opts = around(c, s).filter((x) => free(x) && around(x, s).filter((y) => used.has(y)).length < 2);
        if (!opts.length) break;
        const tight = (x) => around(x, s).filter(free).length;
        const to = r() < 0.6 ? opts.reduce((a, b) => (tight(b) < tight(a) ? b : a)) : r.pick(opts);
        path.push({ c: to, l });
        used.add(to);
      }
      while (path.length > 1 && (!both(path[path.length - 1].c) || path[path.length - 2].c === path[path.length - 1].c)) path.pop();
      const a = path[0].c, b = path[path.length - 1].c;
      if (Math.abs((a % s) - (b % s)) + Math.abs(((a / s) | 0) - ((b / s) | 0)) < 2) return null;
      path.forEach(({ c, l: pl }) => (occ[pl][c] = n));
      occ[0][a] = occ[1][a] = occ[0][b] = occ[1][b] = n;
      paths.push(path);
    }
    return { holes, paths, pads: paths.map((p) => [p[0].c, p[p.length - 1].c]) };
  }

  // Quante volte, su "times" ordini a caso, basta la via più corta su un solo strato: misura la facilità.
  function easy(r, s, L, times) {
    let ok = 0;
    for (let t = 0; t < times; t++) {
      const occ = empty(s, L.holes, L.pads);
      ok += r.shuffle(L.pads.map((_, n) => n)).every((n) => {
        const p = shortest(occ, s, 1, ...L.pads[n]);
        if (p) lay(occ, p, n);
        return p;
      });
    }
    return ok / times;
  }

  function makeLevel(lv) {
    const cf = conf(lv), r = G.rng(lv * 7919 + 71);
    let best = null, score = Infinity;
    for (let i = 0, valid = 0; i < 4000 && valid < 60; i++) {
      const L = attempt(r, cf);
      if (!L) continue;
      valid++;
      const e = easy(r, cf.s, L, 24);
      const want = lv === 1 ? 0.6 : lv === 2 ? 0.3 : cf.layers > 1 ? 0 : 0.08;
      if (Math.abs(e - want) < score) { score = Math.abs(e - want); best = L; }
      if (score < 0.05) break;
    }
    // Obiettivo: la soluzione nota, accorciata una pista alla volta.
    const sol = best.paths.slice();
    for (let pass = 0; pass < 4; pass++) {
      sol.forEach((_, n) => {
        const occ = empty(cf.s, best.holes, best.pads);
        sol.forEach((p, m) => m !== n && lay(occ, p, m));
        const p = shortest(occ, cf.s, cf.layers, ...best.pads[n]);
        if (p && p.length < sol[n].length) sol[n] = p;
      });
    }
    return { ...cf, holes: best.holes, pads: best.pads, best: sol.reduce((t, p) => t + p.length - 1, 0) };
  }

  let L, tracks, layer, active, cursor, solved, keys = false;
  const padNet = (c) => L.pads.findIndex((p) => p.includes(c));
  const isDone = (n) => { const t = tracks[n]; return t.length > 1 && padNet(t[t.length - 1].c) === n; };
  const occupancy = () => { const occ = empty(L.s, L.holes, L.pads); tracks.forEach((t, n) => lay(occ, t, n)); return occ; };

  // Prende in mano la pista che passa dalla cella: da una piazzola si riparte da capo.
  function grab(c) {
    if (solved) return false;
    let n = padNet(c);
    if (n >= 0) tracks[n] = [{ c, l: layer }];
    else {
      const has = (l) => tracks.findIndex((t) => t.some((p) => p.c === c && p.l === l));
      n = has(layer) >= 0 ? has(layer) : has(1 - layer);
      if (n < 0) return false;
      cut(n, c);
    }
    active = n;
    return true;
  }
  const cut = (n, c) => { const t = tracks[n]; t.length = t.findIndex((p) => p.c === c) + 1; };

  function step(c) {
    const t = tracks[active], head = t[t.length - 1];
    if (!around(head.c, L.s).includes(c)) return false;
    if (t.some((p) => p.c === c)) { cut(active, c); return true; }
    if (isDone(active)) return false;
    const occ = occupancy(), end = padNet(c) === active;
    if (!end && occ[layer][c] !== FREE) return false;
    if (head.l !== layer) {
      if (t.length === 1) head.l = layer;
      else if (occ[layer][head.c] === FREE) t.push({ c: head.c, l: layer });
      else if (t[t.length - 2].c !== head.c) return false;
      else t.pop(); // via appena fatta: si torna sullo strato di prima
    }
    t.push({ c, l: layer });
    return true;
  }

  // Trascinamento veloce: riempie le celle saltate, una alla volta.
  function toward(c) {
    for (let i = 0; i < L.s * 2 && active != null; i++) {
      const t = tracks[active], h = t[t.length - 1].c;
      if (h === c) return;
      const dx = (c % L.s) - (h % L.s), dy = ((c / L.s) | 0) - ((h / L.s) | 0);
      if (t.some((p) => p.c === c)) return cut(active, c);
      const steps = [];
      if (dx) steps.push(h + Math.sign(dx));
      if (dy) steps.push(h + Math.sign(dy) * L.s);
      if (Math.abs(dy) > Math.abs(dx)) steps.reverse();
      if (!steps.some(step)) return;
    }
  }

  const xy = (c) => [(c % L.s) * C + C / 2, ((c / L.s) | 0) * C + C / 2];

  function draw() {
    svg.textContent = "";
    const size = L.s * C;
    el("rect", { x: 0, y: 0, width: size, height: size, rx: 10, class: "rb" }, svg);
    for (let c = 0; c < L.s * L.s; c++) { const [x, y] = xy(c); el("circle", { cx: x, cy: y, r: 1.6, class: "rg" }, svg); }
    for (const c of L.holes) { const [x, y] = xy(c); el("circle", { cx: x, cy: y, r: 13, class: "rh" }, svg); }
    // Prima lo strato sotto, poi quello sopra.
    for (const l of [1, 0]) {
      tracks.forEach((t, n) => {
        let d = "";
        for (let i = 1; i < t.length; i++) if (t[i].l === l && t[i - 1].l === l) d += `M${xy(t[i - 1].c).join(" ")}L${xy(t[i].c).join(" ")}`;
        if (d) el("path", { d, class: `rt n${n} ${l ? "under" : ""} ${l === layer || L.layers === 1 ? "" : "back"}` }, svg);
      });
    }
    tracks.forEach((t, n) => {
      for (let i = 1; i < t.length; i++) if (t[i].c === t[i - 1].c) { const [x, y] = xy(t[i].c); el("circle", { cx: x, cy: y, r: 7, class: `rv n${n}` }, svg); }
      if (t.length > 1 && !isDone(n)) { const [x, y] = xy(t[t.length - 1].c); el("circle", { cx: x, cy: y, r: 9, class: `re n${n}` }, svg); }
    });
    L.pads.forEach((p, n) => p.forEach((c) => {
      const [x, y] = xy(c), g = el("g", { class: `rp n${n} ${isDone(n) ? "ok" : ""}`, "data-c": c, "data-n": n }, svg);
      el("circle", { cx: x, cy: y, r: 14 }, g);
      el("text", { x, y: y + 5, "text-anchor": "middle" }, g, n + 1);
    }));
    if (keys) { const [x, y] = xy(cursor); el("rect", { x: x - 18, y: y - 18, width: 36, height: 36, rx: 6, class: `rc ${active != null ? "hold" : ""}` }, svg); }
  }

  const length = () => tracks.reduce((s, t) => s + Math.max(0, t.length - 1), 0);
  function update() {
    draw();
    const ok = L.pads.filter((_, n) => isDone(n)).length;
    put("stat1", "length", { n: length() });
    put("stat2", "target", { n: L.best });
    layerBtn.hidden = L.layers === 1;
    layerBtn.textContent = fmt(T.layer, { name: layer ? T.bottom : T.top });
    if (solved) return;
    const text = fmt(T.start, { n: ok, m: L.k });
    if ($("msg").textContent !== text) $("msg").textContent = text;
  }

  function release() {
    if (active == null) return;
    if (tracks[active].length < 2) tracks[active] = [];
    active = null;
    finish();
  }
  function finish() {
    update();
    if (solved || !L.pads.every((_, n) => isDone(n))) return;
    solved = true;
    const n = length();
    G.done(fmt(n <= L.best ? T.perfect : T.solved, { n, m: L.best }));
  }
  function flip() {
    if (L.layers === 1 || solved) return;
    layer = 1 - layer;
    update();
  }

  const cellAt = (e) => {
    const b = svg.getBoundingClientRect();
    const x = Math.floor(((e.clientX - b.left) / b.width) * L.s), y = Math.floor(((e.clientY - b.top) / b.height) * L.s);
    return x < 0 || y < 0 || x >= L.s || y >= L.s ? null : y * L.s + x;
  };
  svg.addEventListener("pointerdown", (e) => {
    const c = cellAt(e);
    keys = false;
    if (e.button || c == null || active != null) return;
    if (!grab(c)) return update();
    cursor = c;
    svg.setPointerCapture(e.pointerId);
    update();
  });
  svg.addEventListener("pointermove", (e) => {
    if (active == null || keys || !e.buttons) return;
    const c = cellAt(e);
    if (c == null || c === cursor) return;
    cursor = c;
    toward(c);
    update();
  });
  for (const ev of ["pointerup", "pointercancel"]) svg.addEventListener(ev, () => { if (!keys) release(); });

  svg.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const enter = e.key === "Enter" || e.key === " ";
    if (!d && !enter && !/^l$/i.test(e.key)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (solved) return;
    keys = true;
    if (d) {
      const x = (cursor % L.s) + d[0], y = ((cursor / L.s) | 0) + d[1];
      if (x < 0 || y < 0 || x >= L.s || y >= L.s) return;
      const c = y * L.s + x;
      if (active != null && !step(c)) { put("msg", "blocked"); return; }
      cursor = c;
      if (active != null && isDone(active)) return release();
    } else if (enter) {
      if (active != null) return release();
      grab(cursor);
    } else return flip();
    update();
  });
  svg.addEventListener("blur", () => { if (keys) { release(); keys = false; update(); } });
  layerBtn.addEventListener("click", flip);

  G.run((lv) => {
    L = makeLevel(lv);
    tracks = L.pads.map(() => []);
    layer = 0;
    active = null;
    cursor = L.pads[0][0];
    solved = false;
    svg.setAttribute("viewBox", `0 0 ${L.s * C} ${L.s * C}`);
    svg.setAttribute("aria-label", fmt(T.alt, { n: lv }));
    update();
  });
})();
