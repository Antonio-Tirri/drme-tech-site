// Gioco "Anima le luci": ricostruire l'animazione di un fanale, passo per passo.
(() => {
  const G = window.DRME_GIOCO?.("luci");
  if (!G) return;
  const { T, $, fmt, put } = G;
  const grid = $("grid"), playBtn = $("play"), slowBtn = $("slow");
  grid.setAttribute("aria-label", T.grid);

  // Ogni schema dice se il LED i è acceso al passo t (n LED, m passi).
  const PATTERNS = [
    (i, t, n, m) => i <= Math.round((t * (n - 1)) / (m - 1)), // riempimento
    (i, t, n, m) => { const p = Math.round((t * (n - 2)) / (m - 1)); return i === p || i === p + 1; }, // inseguimento
    (i, t, n, m) => Math.abs(i - (n - 1) / 2) <= 0.5 + (t * (n / 2 - 1)) / (m - 1), // dal centro
    (i, t, n, m) => { const h = (m - 1) / 2, k = h - Math.abs(t - h), p = Math.round((k * (n - 2)) / h); return i === p || i === p + 1; }, // avanti e indietro
    (i, t, n, m) => { const k = Math.round((t * (n / 2 - 1)) / (m - 1)); return i === k || i === n - 1 - k; }, // dai bordi al centro
    (i, t) => (i + t) % 3 === 0, // catena
    (i, t, n) => (t % 2 ? i >= n / 2 : i < n / 2) && t % 4 !== 3, // alternato
  ];

  function makeLevel(lv) {
    const r = G.rng(lv * 7919 + 211);
    const [n, m] = [[6, 4], [6, 4], [8, 5], [8, 5], [8, 6], [8, 6], [10, 6], [10, 7]][Math.min(lv, 8) - 1];
    const kinds = [1, 2, 3, 4, 6, 5];
    const pat = PATTERNS[lv === 1 ? 0 : kinds[(lv - 2) % kinds.length]];
    const flip = r() < 0.5, back = lv > 1 && r() < 0.5, mode = lv < 4 ? 0 : 1 + r.int(3);
    const goal = [...Array(m)].map((_, t) => [...Array(n)].map((_, i) => {
      const x = flip ? n - 1 - i : i, y = back ? m - 1 - t : t, on = pat(x, y, n, m);
      if (mode === 1) return on ? 2 : x < 2 ? 1 : 0; // luce di posizione rossa fissa, freccia ambra
      if (mode === 2) return on ? (x < n / 2 ? 1 : 2) : 0; // metà rossa, metà ambra
      if (mode === 3) return on ? (y % 2 ? 2 : 1) : 0; // colore alternato a ogni passo
      return on ? 1 : 0;
    }));
    return { n, m, goal, colors: mode ? 3 : 2, best: goal.flat().reduce((a, b) => a + b, 0) };
  }

  let L, mine, edits, solved, t = 0, playing = !G.calm, slow = false, timer, rows, btns, bars;
  const right = (y) => mine[y].every((v, i) => v === L.goal[y][i]);
  const label = (y, i) => fmt(T.cell, { t: y + 1, n: i + 1, s: T.states[mine[y][i]] });

  function show() {
    [L.goal, mine].forEach((a, k) => bars[k].forEach((e, i) => (e.className = `lb s${a[t][i]}`)));
    rows.forEach((e, y) => e.classList.toggle("cur", y === t));
  }
  function update() {
    put("stat1", "edits", { n: edits });
    put("stat2", "best", { n: L.best });
    const ok = mine.filter((_, y) => right(y)).length;
    if (!solved) put("msg", "right", { n: ok, m: L.m });
    playBtn.textContent = playing ? T.pause : T.play;
    slowBtn.setAttribute("aria-pressed", String(slow));
    show();
  }
  function clock() {
    clearInterval(timer);
    if (playing) timer = setInterval(() => { if (!document.hidden) { t = (t + 1) % L.m; show(); } }, slow ? 1200 : 450);
  }

  function tap(y, i) {
    if (solved) return;
    mine[y][i] = (mine[y][i] + 1) % L.colors;
    edits++;
    btns[y][i].className = `lc s${mine[y][i]}`;
    btns[y][i].setAttribute("aria-label", label(y, i));
    solved = L.goal.every((_, k) => right(k));
    update();
    if (!solved) return;
    btns.flat().forEach((b) => (b.disabled = true));
    if (!G.calm) { playing = true; clock(); update(); }
    G.done(fmt(edits <= L.best ? T.perfect : T.solved, { n: edits, m: L.best }));
  }

  playBtn.addEventListener("click", () => { playing = !playing; clock(); update(); });
  slowBtn.addEventListener("click", () => { slow = !slow; clock(); update(); });
  $("step").addEventListener("click", () => {
    playing = false;
    clock();
    t = (t + 1) % L.m;
    update();
    put("now", "now", { t: t + 1, s: L.goal[t].map((v) => T.states[v]).join(", ") });
  });

  G.run((lv) => {
    L = makeLevel(lv);
    mine = L.goal.map((r) => r.map(() => 0));
    edits = t = 0;
    solved = false;
    bars = ["target", "mine"].map((k) => {
      const b = $(k);
      b.textContent = "";
      return mine[0].map(() => b.appendChild(document.createElement("span")));
    });
    grid.textContent = "";
    grid.style.setProperty("--cols", L.n);
    rows = [];
    btns = mine.map((row, y) => {
      const line = grid.appendChild(document.createElement("div")), num = line.appendChild(document.createElement("span"));
      line.className = "lr";
      num.textContent = y + 1;
      num.setAttribute("aria-hidden", "true");
      rows.push(line);
      return row.map((_, i) => {
        const b = line.appendChild(document.createElement("button"));
        b.type = "button";
        b.className = "lc s0";
        b.setAttribute("aria-label", label(y, i));
        b.addEventListener("click", () => tap(y, i));
        return b;
      });
    });
    clock();
    update();
  });
})();
