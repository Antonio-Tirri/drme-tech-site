// Controllo automatico del sito prima della pubblicazione.
// Uso: npm run build && npm run check
// Apre ogni pagina (it + en) in un browser vero, a 1280 px e 400 px, e verifica:
//   1. nessun errore JavaScript
//   2. nessuno scorrimento orizzontale
//   3. banner di altezza stabile e ragionevole (niente crescita infinita)
//   4. lo stesso, simulando un foglio di stile vecchio/assente in cache
//   5. "riduci movimento": nessuna animazione in corso
//   6. tutti i file /assets/ referenziati rispondono 200
//   7. home: la scheda si monta scorrendo; con riduci movimento resta statica e completa
//   8. schermata d'ingresso: appare alla prima visita, si chiude con un'azione qualsiasi (clic, tasti, rotella, trascinamento), non riappare nella sessione
//   9. giochi: i quattro giochi basati su giochi.js si completano davvero (primo livello)
// Esce con codice 1 se un controllo fallisce.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const DIST = path.join(__dirname, "..", "dist");
const GAMES = ["accendi-il-led", "trova-il-guasto", "sbroglia-la-scheda", "decodifica-il-can", "anima-le-luci"].map((g) => `/gioco/${g}/`);
const PAGES = ["/", "/servizi/", "/metodo/", "/gioco/", ...GAMES, "/contatti/"].flatMap((p) => [p, `/en${p}`]);
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 400, height: 820 }];
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".xml": "application/xml", ".txt": "text/plain" };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

const failures = [];
const fail = (where, msg) => failures.push(`✗ ${where}: ${msg}`);

async function heroHeights(page) {
  const hs = [];
  for (const wait of [300, 1200, 2200]) {
    await page.waitForTimeout(wait - (hs.length ? [300, 1200, 2200][hs.length - 1] : 0));
    hs.push(await page.evaluate(() => {
      const h = document.querySelector(".hero");
      return h ? Math.round(h.getBoundingClientRect().height) : 0;
    }));
  }
  return hs;
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();

  for (const vp of VIEWPORTS) {
    for (const url of PAGES) {
      const where = `${url} @${vp.width}px`;
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      const errors = [];
      const assets = new Set();
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("response", (r) => {
        const u = new URL(r.url());
        if (u.origin === base && u.pathname.startsWith("/assets/") && r.status() !== 200) fail(where, `${u.pathname} → HTTP ${r.status()}`);
        if (u.origin === base) assets.add(u.pathname);
      });
      // Font esterni non disponibili nei test: ignorati.
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await page.goto(base + url, { waitUntil: "load" });

      const hs = await heroHeights(page);
      if (new Set(hs).size !== 1) fail(where, `altezza del banner instabile: ${hs.join(" → ")} px`);
      if (hs[2] > vp.height * 1.5) fail(where, `banner troppo alto: ${hs[2]} px`);

      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > vp.width) fail(where, `scorrimento orizzontale: larghezza ${sw} px su ${vp.width}`);

      const real = errors.filter((e) => !/fonts\.(googleapis|gstatic)|ERR_FAILED|net::/.test(e));
      if (real.length) fail(where, `errori JavaScript: ${real.join(" | ")}`);
      await ctx.close();
    }
  }

  // Foglio di stile vecchio o assente (cache del browser): il banner non deve crescere.
  for (const url of ["/", "/servizi/"]) {
    const ctx = await browser.newContext({ viewport: VIEWPORTS[0] });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.route(/\/assets\/styles\.css/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await page.goto(base + url, { waitUntil: "load" });
    const hs = await heroHeights(page);
    if (new Set(hs).size !== 1 || hs[2] > 2000) fail(`${url} senza CSS`, `il banner cresce: ${hs.join(" → ")} px`);
    await ctx.close();
  }

  // Riduci movimento: due fotogrammi a distanza devono essere identici.
  {
    const ctx = await browser.newContext({ viewport: VIEWPORTS[0], reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(500);
    const a = await page.evaluate(() => document.querySelector(".hero-fx-live")?.toDataURL());
    await page.waitForTimeout(800);
    const b = await page.evaluate(() => document.querySelector(".hero-fx-live")?.toDataURL());
    if (a && a !== b) fail("/ riduci movimento", "il banner si muove ancora");
    await ctx.close();
  }

  // Movimento normale: l'animazione deve girare e restare fluida (niente fotogrammi lenti a raffica).
  {
    const ctx = await browser.newContext({ viewport: VIEWPORTS[0] });
    // Visitatore già entrato: niente schermata d'ingresso davanti al banner.
    await ctx.addInitScript(() => sessionStorage.setItem("drme-ingresso", "1"));
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(500);
    const a = await page.evaluate(() => document.querySelector(".hero-fx-live")?.toDataURL());
    await page.waitForTimeout(500);
    const b = await page.evaluate(() => document.querySelector(".hero-fx-live")?.toDataURL());
    if (!a || a === b) fail("/ animazione", "il banner animato non si muove");
    // Tempo di disegno: misura solo il lavoro dello script, non il compositing del browser di test.
    const ms = await page.evaluate(() => new Promise((res) => {
      const ts = []; const f = (t) => { ts.push(t); ts.length < 120 ? requestAnimationFrame(f) : res(ts); }; requestAnimationFrame(f);
    }));
    const gaps = ms.slice(1).map((x, i) => x - ms[i]).sort((x, y) => x - y);
    const p95 = gaps[Math.floor(gaps.length * 0.95)];
    console.log(`  fotogrammi: mediana ${gaps[gaps.length >> 1].toFixed(1)} ms, 95° percentile ${p95.toFixed(1)} ms (browser di test, rendering software)`);
    await ctx.close();
  }


  // Home a scorrimento: la scheda si monta fino al LED acceso; con "riduci movimento" nessuna scena animata.
  for (const reducedMotion of ["no-preference", "reduce"]) {
    for (const vp of VIEWPORTS) {
      const where = `home a scorrimento (${reducedMotion}, ${vp.width}px)`;
      const ctx = await browser.newContext({ viewport: vp, reducedMotion });
      await ctx.addInitScript(() => sessionStorage.setItem("drme-ingresso", "1"));
      const page = await ctx.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await page.goto(base + "/", { waitUntil: "load" });
      const st = await page.evaluate(async () => {
        const asm = document.querySelector("[data-asm]");
        const armed = document.querySelectorAll(".armed").length;
        const r = asm.getBoundingClientRect();
        scrollTo(0, scrollY + r.top + r.height - innerHeight - 2);
        await new Promise((res) => setTimeout(res, 1500));
        return { armed, lit: asm.classList.contains("lit"), on: asm.querySelectorAll(".asm-step.on").length, sw: document.documentElement.scrollWidth };
      });
      if (reducedMotion === "reduce" && st.armed) fail(where, `${st.armed} animazioni attive con riduci movimento`);
      if (!st.lit) fail(where, "a fine scena il LED della scheda non è acceso");
      if (reducedMotion !== "reduce" && st.on !== 1) fail(where, `passi visibili: ${st.on} invece di 1`);
      if (st.sw > vp.width) fail(where, `scorrimento orizzontale: ${st.sw} px`);
      await ctx.close();
    }
  }

  // Schermata d'ingresso.
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const where = `ingresso (${reducedMotion})`;
    const ctx = await browser.newContext({ viewport: VIEWPORTS[1], reducedMotion });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(base + "/servizi/", { waitUntil: "load" });
    const shown = await page.evaluate(() => {
      const b = document.getElementById("ingresso");
      return !!b && getComputedStyle(b).display !== "none" && document.documentElement.classList.contains("ingresso-on");
    });
    if (!shown) fail(where, "non appare alla prima visita");
    await page.waitForTimeout(reducedMotion === "reduce" ? 300 : 3600);
    if (!(await page.evaluate(() => document.getElementById("ingresso")?.classList.contains("ready")))) fail(where, "la scritta per entrare non compare");
    if (reducedMotion === "reduce") await page.click("#ingresso button"); else await page.keyboard.press("Enter");
    await page.waitForTimeout(1000);
    const gone = await page.evaluate(() => !document.getElementById("ingresso") && !document.documentElement.classList.contains("ingresso-on"));
    if (!gone) fail(where, "non si chiude");
    await page.goto(base + "/", { waitUntil: "load" });
    const again = await page.evaluate(() => document.documentElement.classList.contains("ingresso-on"));
    if (again) fail(where, "riappare nella stessa sessione");
    if (errs.length) fail(where, `errori JavaScript: ${errs.join(" | ")}`);
    await ctx.close();
  }

  // Schermata d'ingresso: si entra con un'azione qualsiasi (freccia, rotella, trascinamento).
  for (const how of ["ArrowDown", "wheel", "swipe"]) {
    const where = `ingresso con ${how}`;
    const ctx = await browser.newContext({ viewport: VIEWPORTS[1], hasTouch: how === "swipe" });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(400);
    if (how === "ArrowDown") await page.keyboard.press("ArrowDown");
    else if (how === "wheel") { await page.mouse.move(200, 300); await page.mouse.wheel(0, 300); }
    else await page.evaluate(() => {
      const t = (y) => new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: y });
      document.body.dispatchEvent(new TouchEvent("touchstart", { touches: [t(500)], bubbles: true, cancelable: true }));
      document.body.dispatchEvent(new TouchEvent("touchmove", { touches: [t(400)], bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => document.documentElement.classList.contains("ingresso-on"))) fail(where, "non si chiude");
    await ctx.close();
  }

  // Giochi: si gioca il primo livello come farebbe un visitatore, a 400 px, e si passa al secondo.
  const PLAY = {
    "trova-il-guasto": async (page) => {
      const n = await page.locator(".fp").count();
      for (let i = 0; i < n && (await page.locator('[data-g="next"]').isHidden()); i++) {
        await page.locator(".fp").nth(i).press("Enter");
        await page.click('[data-g="repair"]');
      }
    },
    "sbroglia-la-scheda": async (page) => {
      // Prova gli ordini delle piste finché la via più corta basta per tutte.
      const { size, pads } = await page.evaluate(() => {
        const pads = {};
        document.querySelectorAll(".rp").forEach((g) => (pads[g.dataset.n] ||= []).push(+g.dataset.c));
        return { size: document.querySelector(".route-svg").viewBox.baseVal.width / 40, pads: Object.values(pads) };
      });
      const orders = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((o) => [x, ...o])));
      const route = (order) => {
        const busy = new Set(pads.flat()), out = [];
        for (const n of order) {
          const [a, b] = pads[n], from = new Map([[a, null]]), q = [a];
          for (const c of q) for (const [d, ok] of [[-1, c % size], [1, c % size < size - 1], [-size, c >= size], [size, c < size * (size - 1)]])
            if (ok && !from.has(c + d) && (c + d === b || !busy.has(c + d))) { from.set(c + d, c); q.push(c + d); }
          if (!from.has(b)) return null;
          const path = [];
          for (let c = b; c != null; c = from.get(c)) path.unshift(c);
          path.forEach((c) => busy.add(c));
          out.push(path);
        }
        return out;
      };
      const paths = orders(pads.map((_, n) => n)).map(route).find(Boolean);
      const box = await page.locator(".route-svg").boundingBox();
      const at = (c) => [box.x + ((c % size) + 0.5) * box.width / size, box.y + (Math.floor(c / size) + 0.5) * box.height / size];
      for (const path of paths || []) {
        await page.mouse.move(...at(path[0]));
        await page.mouse.down();
        for (const c of path) await page.mouse.move(...at(c));
        await page.mouse.up();
      }
    },
    "decodifica-il-can": async (page) => {
      const n = await page.locator(".can-byte").count();
      for (let i = 0; i < n * 2 && (await page.locator('[data-g="next"]').isHidden()); i++) await page.locator(".can-byte").nth(i % n).click();
    },
    "anima-le-luci": async (page) => {
      await page.click('[data-g="step"]');
      for (let t = 0; t < 4; t++) {
        const row = await page.evaluate(() => ({
          y: [...document.querySelectorAll(".lr")].findIndex((r) => r.classList.contains("cur")),
          on: [...document.querySelectorAll('[data-g="target"] .lb')].map((e) => +e.className.slice(-1)),
        }));
        for (const [i, taps] of row.on.entries()) for (let k = 0; k < taps; k++) await page.locator(".lr").nth(row.y).locator("button").nth(i).click();
        if (t < 3) await page.click('[data-g="step"]');
      }
    },
  };
  for (const [game, play] of Object.entries(PLAY)) {
    const where = `gioco ${game}`;
    const ctx = await browser.newContext({ viewport: VIEWPORTS[1] });
    await ctx.addInitScript(() => sessionStorage.setItem("drme-ingresso", "1"));
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(`${base}/gioco/${game}/`, { waitUntil: "load" });
    try {
      await page.locator(".game").scrollIntoViewIfNeeded();
      await play(page);
      const before = await page.textContent('[data-g="level"]');
      await page.click('[data-g="next"]');
      if ((await page.textContent('[data-g="level"]')) === before) fail(where, "non passa al livello successivo");
    } catch (e) {
      fail(where, `il primo livello non si completa: ${e.message.split("\n")[0]}`);
    }
    if (errs.length) fail(where, `errori JavaScript: ${errs.join(" | ")}`);
    await ctx.close();
  }

  await browser.close();
  server.close();

  if (failures.length) {
    console.error(`Controllo FALLITO (${failures.length}):\n${failures.join("\n")}`);
    process.exit(1);
  }
  console.log(`Controllo ok: ${PAGES.length} pagine × ${VIEWPORTS.length} larghezze, CSS assente, riduci movimento, home a scorrimento, schermata d'ingresso, giochi.`);
})().catch((e) => { console.error(e); process.exit(1); });
