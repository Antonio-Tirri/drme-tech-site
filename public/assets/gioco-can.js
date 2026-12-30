// Gioco "Decodifica il CAN": trova il byte (e il bit) che risponde a ogni comando.
(() => {
  const G = window.DRME_GIOCO?.("can");
  if (!G) return;
  const { T, $, fmt, put } = G;
  const table = $("table"), bits = $("bits"), cmds = $("cmds");
  table.setAttribute("aria-label", T.table);
  cmds.setAttribute("aria-label", T.controls);
  const hex = (v, n = 2) => v.toString(16).toUpperCase().padStart(n, "0");

  function makeLevel(lv) {
    const r = G.rng(lv * 7919 + 113);
    const rows = Math.min(2 + (lv >> 1), 6), cols = lv <= 2 ? 4 : lv <= 4 ? 6 : 8;
    const nCmd = lv === 1 ? 2 : lv <= 4 ? 3 : 4;
    const ids = new Set();
    while (ids.size < rows) ids.add(0x100 + r.int(0x600));
    const bytes = [...Array(rows * cols)].map(() => ({ kind: "still", v: r() < 0.4 ? 0 : r.int(256) }));
    const free = r.shuffle([...bytes.keys()]);
    const useBits = lv >= 5;
    // Dal livello 5 i primi due comandi stanno nello stesso byte.
    const homes = [...Array(nCmd)].map(() => free.pop());
    if (useBits) homes[1] = homes[0];
    if (lv >= 8) homes[3] = homes[2];
    const names = r.shuffle([...T.cmds.keys()]).slice(0, nCmd);
    const taken = {};
    const list = names.map((name, i) => {
      const at = homes[i], used = (taken[at] ||= []);
      const bit = r.pick([0, 1, 2, 3, 4, 5, 6, 7].filter((b) => !used.includes(b)));
      used.push(bit);
      bytes[at].kind = "cmd";
      return { name, at, bit, on: false, blink: name === 0 };
    });
    const noise = (kind, n) => { while (n-- > 0 && free.length) bytes[free.pop()].kind = kind; };
    if (lv >= 2) noise("count", 1 + (lv >> 2));
    if (lv >= 3) noise("sensor", 1 + (lv >> 1));
    if (lv >= 4) noise("any", lv >= 7 ? 2 : 1);
    if (lv >= 6) noise("check", 2);
    return { rows, cols, ids: [...ids].sort((a, b) => a - b), bytes, list, useBits };
  }

  let L, cells, bitEls, task, errors, stage, tick = 0;
  const value = (i) => L.list.reduce((v, c) => {
    if (c.at !== i) return v;
    const on = c.on && (!c.blink || tick % 4 < 2);
    return on ? v ^ (1 << c.bit) : v;
  }, L.bytes[i].v);

  function paint() {
    L.bytes.forEach((b, i) => {
      const c = cells[i], t = hex(value(i));
      const changed = c.val.textContent !== t;
      if (changed) c.val.textContent = t;
      c.btn.classList.toggle("chg", changed);
    });
    if (stage === "bit") {
      const v = value(L.list[task].at);
      bitEls.forEach((e, b) => { const t = String((v >> b) & 1); if (e.val.textContent !== t) e.val.textContent = t; e.btn.classList.toggle("one", t === "1"); });
    }
  }

  function noise() {
    tick++;
    for (const b of L.bytes) {
      if (b.kind === "count") b.v = (b.v & 0xf0) | ((b.v + 1) & 0x0f);
      else if (b.kind === "check") b.v = Math.floor(Math.random() * 256);
      else if (b.kind === "sensor" && Math.random() < 0.35) b.v = Math.max(0, Math.min(255, b.v + (Math.random() < 0.5 ? -1 : 1)));
    }
    paint();
  }

  const button = (cls, label, parent) => {
    const btn = document.createElement("button"), sr = document.createElement("span"), val = document.createElement("span");
    btn.type = "button";
    btn.className = cls;
    sr.className = "sr";
    sr.textContent = `${label} `;
    btn.append(sr, val);
    parent.append(btn);
    return { btn, val };
  };

  function ask(key) {
    put("msg", key, { cmd: L.list[task] && T.cmds[L.list[task].name] });
    put("stat1", "found", { n: task, m: L.list.length });
    put("stat2", "errors", { n: errors });
  }

  function found() {
    const c = L.list[task];
    cells[c.at].btn.classList.add("found");
    task++;
    stage = "byte";
    bits.hidden = true;
    if (task < L.list.length) return ask("askByte");
    put("stat1", "found", { n: task, m: task });
    stage = "end";
    G.done(fmt(errors ? T.solved : T.perfect, { n: errors }));
  }

  function guessByte(i) {
    if (stage === "end") return;
    if (i !== L.list[task].at) {
      if (stage === "bit") return;
      errors++;
      cells[i].btn.classList.add("bad");
      setTimeout((b) => b.classList.remove("bad"), 700, cells[i].btn);
      return ask("wrongByte");
    }
    if (!L.useBits) return found();
    stage = "bit";
    bits.hidden = false;
    paint();
    ask("askBit");
  }
  function guessBit(b) {
    if (stage !== "bit") return;
    if (b === L.list[task].bit) return found();
    errors++;
    ask("wrongBit");
  }

  G.run((lv) => {
    L = makeLevel(lv);
    task = errors = 0;
    stage = "byte";
    table.textContent = cmds.textContent = bits.textContent = "";
    table.style.setProperty("--cols", L.cols);
    cells = [];
    L.ids.forEach((id, r) => {
      const h = document.createElement("span");
      h.className = "can-id";
      h.textContent = hex(id, 3);
      table.append(h);
      for (let c = 0; c < L.cols; c++) {
        const i = r * L.cols + c, cell = button("can-byte", fmt(T.cell, { id: hex(id, 3), n: c }), table);
        cell.val.textContent = hex(value(i));
        cell.btn.addEventListener("click", () => guessByte(i));
        cells.push(cell);
      }
    });
    bitEls = [];
    for (let b = 7; b >= 0; b--) {
      const e = button("can-bit", fmt(T.bit, { n: b }), bits), n = document.createElement("small");
      n.textContent = b;
      n.setAttribute("aria-hidden", "true");
      e.btn.append(n);
      e.btn.addEventListener("click", () => guessBit(b));
      bitEls[b] = e;
    }
    bits.hidden = true;
    for (const c of L.list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "game-sw";
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = '<span></span><span class="game-sw-track" aria-hidden="true"><span></span></span>';
      b.firstChild.textContent = T.cmds[c.name];
      b.addEventListener("click", () => {
        c.on = !c.on;
        tick = 0; // la freccia parte sempre accesa
        b.setAttribute("aria-pressed", String(c.on));
        for (const x of L.bytes) if (x.kind === "any") x.v = (x.v + 1) & 255;
        paint();
      });
      cmds.append(b);
    }
    ask("askByte");
  });
  setInterval(() => { if (!document.hidden) noise(); }, G.calm ? 1000 : 300);
})();
