// Gioco "Trova il guasto": un solo elemento interrotto, si misura la tensione verso massa e si ripara.
(() => {
  const G = window.DRME_GIOCO?.("guasto");
  if (!G) return;
  const { T, $, fmt, put, el } = G;
  const svg = $("svg"), VBAT = 12.6, W = 360, RX = 332;
  const volts = (v) => v.toLocaleString(document.documentElement.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const GND = 0, BAT = 1;

  // nodes: punti elettrici. parts: elementi tra due nodi, ognuno può essere quello interrotto.
  function makeLevel(lv) {
    const r = G.rng(lv * 7919 + 31);
    const lamps = lv <= 2 ? 1 : lv <= 5 ? 2 : 3;
    const items = lv <= 3 ? [] : lv <= 7 ? ["fuse"] : ["fuse", "conn"];
    const shared = lv >= 5;
    const nodes = [null, { x: 62, y: 56 }], parts = [], lines = [], count = {};
    const node = (x, y) => nodes.push({ x, y }) - 1;
    const part = (type, a, b, geo) => {
      count[type] = (count[type] || 0) + 1;
      parts.push({ type, a, b, n: count[type], ...geo });
    };
    const wire = (a, b, d) => part("wire", a, b, { d });
    const across = (type, x, y) => { const a = node(x - 32, y), b = node(x + 32, y); part(type, a, b, { x, y }); return [a, b]; };
    const down = (type, x, y, len) => { const a = node(x, y), b = node(x, y + len); part(type, a, b, { x, y: y + len / 2, v: true }); return [a, b]; };

    const [f1, f2] = across("fuse", 150, 56);
    wire(BAT, f1, "M62 56H118");
    const [s1, s2] = across("switch", 270, 56);
    wire(f2, s1, "M182 56H238");
    let last = s2, from = `M302 56H${RX}`, y = 56;
    if (lv >= 2) {
      const [c1, c2] = down("conn", RX, 106, 50);
      wire(last, c1, `${from}V106`);
      last = c2; from = `M${RX} 156`; y = 156;
    }
    const bus = y + 46;
    const xs = [[180], [84, 236], [48, 152, 256]][lamps - 1];
    if (lamps > 1) {
      const s = node(RX, bus);
      wire(last, s, `${from}V${bus}`);
      lines.push([s, `M${RX} ${bus}H${xs[0]}`]);
      last = s;
    }
    const lows = [];
    let end = 0;
    xs.forEach((x, i) => {
      let cur = last, d = lamps > 1 ? `M${x} ${bus}` : `${from}V${bus}H${x}`, yy = bus + 40;
      for (const t of items) {
        const [a, b] = down(t, x, yy, 50);
        wire(cur, a, `${d}V${yy}`);
        cur = b; d = `M${x} ${yy + 50}`; yy += 88;
      }
      const [h, l] = down("lamp", x, yy, 56);
      wire(cur, h, `${d}V${yy}`);
      parts.find((p) => p.type === "lamp" && p.a === h).lamp = i;
      lows.push(l);
      end = yy + 56;
    });
    if (shared) {
      const gy = end + 42, g = node(RX, gy);
      xs.forEach((x, i) => wire(lows[i], g, `M${x} ${end}V${gy}`));
      lines.push([g, `M${xs[0]} ${gy}H${RX}`]);
      part("ground", g, GND, { x: RX, y: gy, gy: gy + 40 });
      end = gy;
    } else xs.forEach((x, i) => part("ground", lows[i], GND, { x, y: end, gy: end + 40 }));

    const L = { nodes, parts, lines, h: end + 66, lampParts: parts.filter((p) => p.type === "lamp") };
    L.sim = parts.map((_, f) => solve(L, f));
    L.fault = r.int(parts.length);
    L.best = target(L);
    return L;
  }

  // Tensioni con l'elemento "f" interrotto (-1 = tutto a posto).
  function solve(L, f) {
    const id = L.nodes.map((_, i) => i);
    const find = (i) => (id[i] === i ? i : (id[i] = find(id[i])));
    L.parts.forEach((p, i) => { if (i !== f && p.type !== "lamp") id[find(p.a)] = find(p.b); });
    const v = {};
    v[find(GND)] = 0;
    v[find(BAT)] = VBAT;
    // Un tratto isolato prende la tensione che gli arriva attraverso la lampada.
    for (let again = true; again;) {
      again = false;
      L.parts.forEach((p, i) => {
        if (p.type !== "lamp" || i === f) return;
        const a = find(p.a), b = find(p.b);
        if (v[a] == null && v[b] != null) { v[a] = v[b]; again = true; }
        else if (v[b] == null && v[a] != null) { v[b] = v[a]; again = true; }
      });
    }
    const volt = L.nodes.map((_, i) => v[find(i)] ?? 0);
    return { volt, lit: L.lampParts.map((p) => L.parts.indexOf(p) !== f && volt[p.a] - volt[p.b] > 1) };
  }

  // Misure sufficienti, nel caso peggiore, partendo dalle luci spente che si vedono.
  function target(L) {
    const key = (s) => s.lit.join();
    const cand = L.sim.map((_, i) => i).filter((i) => key(L.sim[i]) === key(L.sim[L.fault]));
    const memo = new Map();
    const need = (set) => {
      if (set.length < 2) return 0;
      const k = set.join();
      if (memo.has(k)) return memo.get(k);
      let best = Infinity;
      for (let n = 1; n < L.nodes.length; n++) {
        const hi = set.filter((i) => L.sim[i].volt[n] > 1);
        if (!hi.length || hi.length === set.length) continue;
        best = Math.min(best, 1 + Math.max(need(hi), need(set.filter((i) => L.sim[i].volt[n] <= 1))));
      }
      memo.set(k, best);
      return best;
    };
    return need(cand);
  }

  let L, now, read, count, pick, solved, views, dots;
  const nameOf = (p) => fmt(T.types[p.type], { n: p.n });

  // Simboli disegnati in orizzontale; in verticale si ruotano.
  const SYMBOL = {
    fuse: (g) => { el("rect", { x: -22, y: -10, width: 44, height: 20, rx: 5 }, g); el("path", { d: "M-32 0H-14Q-7 -7 0 0T14 0H32" }, g); },
    switch: (g) => { el("rect", { x: -22, y: -13, width: 44, height: 26, rx: 5 }, g); el("path", { d: "M-32 0H-12M12 0H32M-12 -3H12" }, g); el("circle", { cx: -12, cy: 0, r: 3 }, g); el("circle", { cx: 12, cy: 0, r: 3 }, g); },
    conn: (g) => { el("path", { d: "M-25 0H-16M16 0H25" }, g); el("rect", { x: -16, y: -11, width: 15, height: 22, rx: 3 }, g); el("rect", { x: 1, y: -11, width: 15, height: 22, rx: 3 }, g); },
    lamp: (g) => { el("circle", { r: 26, class: "fl-halo" }, g); el("path", { d: "M-28 0H-17M17 0H28" }, g); el("circle", { r: 17 }, g); el("path", { d: "M-12 -12L12 12M-12 12L12 -12" }, g); },
  };

  function control(g, label, act) {
    g.setAttribute("role", "button");
    g.setAttribute("tabindex", "0");
    g.setAttribute("aria-label", label);
    g.addEventListener("click", act);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
  }

  function draw(lv) {
    svg.textContent = "";
    svg.setAttribute("viewBox", `0 0 ${W} ${L.h}`);
    svg.setAttribute("aria-label", fmt(T.alt, { n: lv }));
    for (const [, d] of L.lines) el("path", { d, class: "fw" }, svg);
    const bat = el("g", { class: "fbat" }, svg);
    el("rect", { x: 8, y: 36, width: 44, height: 40, rx: 5 }, bat);
    el("path", { d: "M52 56H62M16 36V30H24V36M36 36V30H44V36" }, bat);
    el("text", { x: 30, y: 61, "text-anchor": "middle" }, bat, "12 V");
    views = L.parts.map((p, i) => {
      const g = el("g", { class: `fp f-${p.type}` }, svg);
      if (p.type === "wire") {
        el("path", { d: p.d, class: "fhit" }, g);
        el("path", { d: p.d, class: "fw" }, g);
      } else if (p.type === "ground") {
        el("rect", { x: p.x - 20, y: p.y + 6, width: 40, height: 52, class: "fhit-box" }, g);
        el("path", { d: `M${p.x} ${p.y}V${p.gy}M${p.x - 15} ${p.gy}H${p.x + 15}M${p.x - 9} ${p.gy + 6}H${p.x + 9}M${p.x - 4} ${p.gy + 12}H${p.x + 4}`, class: "fw" }, g);
      } else {
        const s = el("g", { transform: `translate(${p.x} ${p.y})${p.v ? " rotate(90)" : ""}` }, g);
        SYMBOL[p.type](s);
        const code = { fuse: "F", switch: "S", conn: "C", lamp: "L" }[p.type] + p.n;
        el("text", p.x === RX ? { x: p.x - 18, y: p.y + 5, "text-anchor": "end" } : p.v ? { x: p.x + (p.type === "lamp" ? 24 : 17), y: p.y + 5 } : { x: p.x, y: p.y + 32, "text-anchor": "middle" }, g, code);
      }
      control(g, nameOf(p), () => choose(i));
      return g;
    });
    dots = L.nodes.map((n, i) => {
      if (!n) return null;
      const g = el("g", { class: "fdot" }, svg);
      el("circle", { cx: n.x, cy: n.y, r: 15, class: "fhit-box" }, g);
      el("circle", { cx: n.x, cy: n.y, r: 7.5 }, g);
      const side = n.y === 56;
      el("text", side ? { x: n.x, y: n.y - 16, "text-anchor": "middle" } : n.x === RX ? { x: n.x - 13, y: n.y - 8, "text-anchor": "end" } : { x: n.x + 13, y: n.y + 4 }, g);
      control(g, fmt(T.point, { n: i }), () => measure(i));
      return g;
    });
  }

  function update() {
    put("stat1", "measures", { n: count });
    put("stat2", "target", { n: L.best });
    views.forEach((g, i) => {
      const p = L.parts[i];
      g.classList.toggle("pick", pick === i && !solved);
      g.classList.toggle("fixed", solved && i === L.fault);
      g.classList.toggle("on", p.type === "lamp" && now.lit[p.lamp]);
      g.setAttribute("aria-pressed", String(pick === i));
    });
    const b = $("repair");
    b.disabled = pick == null || solved;
    b.textContent = pick == null ? T.pick : fmt(T.repair, { name: nameOf(L.parts[pick]) });
  }

  function measure(i) {
    if (solved) return;
    if (!read.has(i)) { read.add(i); count++; }
    const v = volts(now.volt[i]), g = dots[i];
    dots.forEach((d) => d?.classList.remove("cur"));
    g.classList.add("cur", now.volt[i] > 1 ? "hi" : "lo");
    g.lastChild.textContent = v;
    g.setAttribute("aria-label", fmt(T.pointRead, { n: i, v }));
    $("meter").textContent = `${v} V`;
    put("where", "point", { n: i });
    update();
  }

  function choose(i) {
    if (solved) return;
    pick = pick === i ? null : i;
    update();
  }

  $("repair").addEventListener("click", () => {
    if (pick == null || solved) return;
    const name = nameOf(L.parts[pick]);
    if (pick !== L.fault) {
      count++;
      pick = null;
      put("msg", "wrong", { name });
      return update();
    }
    solved = true;
    now = solve(L, -1);
    update();
    G.done(fmt(count <= L.best ? T.perfect : T.solved, { name, n: count, m: L.best }));
  });

  G.run((lv) => {
    L = makeLevel(lv);
    now = L.sim[L.fault];
    read = new Set();
    count = 0;
    pick = null;
    solved = false;
    draw(lv);
    $("meter").textContent = "---";
    put("where", "meterIdle");
    const off = now.lit.map((on, i) => (on ? null : `${T.lamps[i]} (L${i + 1})`)).filter(Boolean);
    put("msg", now.lit.length === 1 ? "oneOff" : off.length === now.lit.length ? "allOff" : "someOff", { names: off.join(", ") });
    update();
  });
})();
