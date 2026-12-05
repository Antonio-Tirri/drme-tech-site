// Rigenera i file del logo dalla stessa geometria usata dal sito (public/assets/logo-cells.js).
// Uso: node scripts/logo-assets.cjs [cartella-extra]
//   - public/assets/logo.svg      logo per sfondo scuro (usato nella barra del sito)
//   - public/assets/og-image.png  anteprima 1200×630 per WhatsApp/LinkedIn
//   - [cartella-extra]            se indicata: logo chiaro/scuro in SVG e PNG da consegnare fuori dal repo
// Richiede playwright solo per i PNG.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const BLUE = "#1877F2", WHITE = "#FFFFFF", DARK = "#11141A", BG = "#0A0E18";
const U = 60; // unità del logo in px del file vettoriale

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "public/assets/logo-cells.js"), "utf8"), ctx);
const { cells, w, h } = ctx.window.DRME_LOGO.cells();

const f = (n) => (n * U).toFixed(2);
function cellSvg(c) {
  const { x, y, s } = c;
  if (c.kind === "sq") {
    const [tl, tr, br, bl] = c.rad.map((r) => r * U), X = x * U, Y = y * U, S = s * U;
    const n = (v) => v.toFixed(2);
    return `M${n(X + tl)},${n(Y)} H${n(X + S - tr)} A${n(tr)},${n(tr)} 0 0 1 ${n(X + S)},${n(Y + tr)} V${n(Y + S - br)} A${n(br)},${n(br)} 0 0 1 ${n(X + S - br)},${n(Y + S)} H${n(X + bl)} A${n(bl)},${n(bl)} 0 0 1 ${n(X)},${n(Y + S - bl)} V${n(Y + tl)} A${n(tl)},${n(tl)} 0 0 1 ${n(X + tl)},${n(Y)} Z`;
  }
  const k = 3, st = s / k, th = st * 0.62, out = [];
  for (let i = 0; i < k; i++) {
    if (c.kind === "V") out.push(`<rect x="${f(x + i * st)}" y="${f(y)}" width="${f(th)}" height="${f(s)}"/>`);
    else out.push(`<rect x="${f(x)}" y="${f(y + i * st)}" width="${f(s)}" height="${f(th)}"/>`);
  }
  return out.join("");
}

// La "d" grande: quadrati pieni come path, aste a righe come rect (stesso disegno del canvas).
function svg(textColor, pad = 0, bg = null) {
  const W = w * U + 2 * pad, H = h * U + 2 * pad;
  const d = cells.filter((c) => c.d), rest = cells.filter((c) => !c.d);
  const dParts = d.map((c) => (c.kind === "sq" ? `<path d="${cellSvg(c)}"/>` : cellSvg(c))).join("");
  const body = rest.map(cellSvg).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(-pad).toFixed(2)} ${(-pad).toFixed(2)} ${W.toFixed(2)} ${H.toFixed(2)}">` +
    (bg ? `<rect x="${-pad}" y="${-pad}" width="${W}" height="${H}" fill="${bg}"/>` : "") +
    `<g fill="${BLUE}">${dParts}</g><path fill="${textColor}" d="${body}"/></svg>`;
}

const size = { w: Math.round(w * U * 100) / 100, h: Math.round(h * U * 100) / 100 };
fs.writeFileSync(path.join(ROOT, "public/assets/logo.svg"), svg(WHITE));
console.log("logo.svg", size);

async function png(file, svgText, width, height) {
  const { chromium } = require("playwright");
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width, height } });
  await p.setContent(`<html><body style="margin:0;background:transparent">${svgText.replace("<svg ", `<svg width="${width}" height="${height}" `)}</body></html>`);
  await p.screenshot({ path: file, omitBackground: true });
  await b.close();
}

(async () => {
  // Anteprima social 1200×630: logo centrato su fondo scuro, al massimo 62% della larghezza e 56% dell'altezza.
  const OW = 1200, OH = 630, lw = Math.min(OW * 0.62, OH * 0.56 * w / h), scale = lw / (w * U), lh = h * U * scale;
  const padX = (OW - lw) / 2 / scale, padY = (OH - lh) / 2 / scale;
  const og = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-padX} ${-padY} ${OW / scale} ${OH / scale}">` +
    `<rect x="${-padX}" y="${-padY}" width="${OW / scale}" height="${OH / scale}" fill="${BG}"/>` +
    svg(WHITE).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "") + "</svg>";
  await png(path.join(ROOT, "public/assets/og-image.png"), og, OW, OH);
  console.log("og-image.png");

  const out = process.argv[2];
  if (!out) return;
  fs.mkdirSync(out, { recursive: true });
  const ver = "v1";
  const pad = U * 2;
  const variants = [
    ["drme-tech_logo_scuro", WHITE, BG],   // per sfondo scuro
    ["drme-tech_logo_chiaro", DARK, WHITE], // per sfondo chiaro
  ];
  for (const [name, col, bg] of variants) {
    fs.writeFileSync(path.join(out, `${name}_trasparente_${ver}.svg`), svg(col, pad));
    const W = 2400, H = Math.round(W * (h * U + 2 * pad) / (w * U + 2 * pad));
    await png(path.join(out, `${name}_trasparente_${ver}.png`), svg(col, pad), W, H);
    await png(path.join(out, `${name}_${ver}.png`), svg(col, pad, bg), W, H);
  }
  console.log("file extra in", out);
})();
