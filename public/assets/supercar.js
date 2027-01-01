// Supercar 3D in WebGL, senza librerie.
// - Carrozzeria liscia e lucida (riflessi da studio, vetri scuri, ruote con cerchi a razze, alettone),
//   con l'elettronica che si vede "in trasparenza": cablaggi tratteggiati colorati e componenti luminosi.
// - Scorrendo l'auto ruota e i componenti si accendono uno alla volta
//   (rete CAN, centralina, quadro strumenti, volante, fari, telecamere, luci posteriori).
// - "Riduci movimento": un solo disegno fermo, vista di tre quarti, tutto acceso.
// - Il ciclo di disegno gira solo mentre la sezione è a schermo.
(() => {
  const sec = document.querySelector("[data-supercar]");
  if (!sec) return;
  const stage = sec.querySelector(".car-stage");
  const view = stage.querySelector(".car-view");
  const canvas = view.querySelector("canvas");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const css = getComputedStyle(document.documentElement);
  const col = (v, d) => (css.getPropertyValue(v) || d).trim();
  const rgb = (hex) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  const C = {
    blue: col("--blue", "#1877f2"), blueText: col("--blue-text", "#5ea2ff"), amber: col("--amber", "#ffb020"),
    red: col("--red", "#ff3b47"), teal: col("--teal", "#1fd1c1"), green: col("--green", "#3ddc84"),
    head: col("--headlight", "#f2f8ff"), off: col("--wire-off", "#1f2c44"), line: col("--car-wire", "#7d9fd6"),
  };
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ---------- Forma ----------
  // Profili lungo l'auto (x: -2.3 muso, +2.3 coda): [x, mezza larghezza, altezza fiancata, altezza al centro, mezza larghezza in alto]
  const KF = [
    [-2.34, 0.66, 0.36, 0.38, 0.40],
    [-2.22, 0.86, 0.47, 0.47, 0.55],
    [-1.95, 0.97, 0.66, 0.54, 0.62],
    [-1.40, 1.00, 0.76, 0.60, 0.64],
    [-0.95, 0.98, 0.71, 0.67, 0.62],
    [-0.62, 0.97, 0.69, 0.76, 0.60],
    [-0.20, 0.98, 0.71, 1.02, 0.55],
    [0.15, 1.00, 0.73, 1.12, 0.52],
    [0.55, 1.03, 0.77, 1.09, 0.52],
    [1.00, 1.07, 0.83, 0.97, 0.60],
    [1.45, 1.09, 0.89, 0.91, 0.68],
    [1.90, 1.07, 0.85, 0.88, 0.76],
    [2.20, 1.01, 0.81, 0.84, 0.80],
    [2.34, 0.92, 0.75, 0.78, 0.74],
  ];
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const prof = (x) => {
    let i = 0;
    while (i < KF.length - 2 && KF[i + 1][0] < x) i++;
    const a = KF[Math.max(0, i - 1)], b = KF[i], c = KF[i + 1], d = KF[Math.min(KF.length - 1, i + 2)];
    const t = clamp((x - b[0]) / (c[0] - b[0]));
    return [1, 2, 3, 4].map((j) => cr(a[j], b[j], c[j], d[j], t));
  };
  const X0 = -2.34, X1 = 2.34, YB = 0.17;
  const WHEELS = [-1.38, 1.44], WR = 0.33, ARCH = 0.39, TW = 0.25;
  const archY = (x) => {
    let y = 0;
    for (const wx of WHEELS) { const d = Math.abs(x - wx); if (d < ARCH) y = Math.max(y, WR + Math.sqrt(ARCH * ARCH - d * d) * 0.92); }
    return y;
  };
  // Mezza sezione: dal centro in basso (0) al centro in alto (M). u = indice / M va allo shader.
  const M = 13;
  const halfSection = (x) => {
    const [w, belt, top, wt] = prof(x);
    const cab = sstep(0.12, 0.3, top - belt);
    const S = [w * 0.95, belt + 0.02];
    const Cc = [wt, top - 0.1 * cab + (belt - top) * 0.6 * (1 - cab) * (top < belt ? 1 : 0)];
    const ay = archY(x), lift = (y) => Math.min(belt - 0.05, Math.max(y, ay));
    return [
      [0, YB], [w * 0.5, YB], [w * 0.84, lift(YB + 0.01)], [w * 0.97, lift(YB + 0.07)],
      [w, lift(YB + (belt - YB) * 0.4)], [w * 0.985, lift(belt - 0.12)], [w * 0.99, belt - 0.04],
      S, [S[0] + (Cc[0] - S[0]) * 0.5, S[1] + (Cc[1] - S[1]) * 0.55], Cc,
      [wt * 0.72, top - 0.035], [wt * 0.45, top - 0.01], [wt * 0.2, top], [0, top],
    ];
  };
  const NX = 110;
  const pos = [], uv = [], idx = [];
  const ring = 2 * M;
  for (let i = 0; i < NX; i++) {
    const x = X0 + (i / (NX - 1)) * (X1 - X0);
    const hs = halfSection(x);
    for (let j = 0; j <= M; j++) { pos.push(x, hs[j][1], hs[j][0]); uv.push(j / M, 0); }
    for (let j = M - 1; j >= 1; j--) { pos.push(x, hs[j][1], -hs[j][0]); uv.push(j / M, 0); }
  }
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < ring; j++) {
    const a = i * ring + j, b = i * ring + ((j + 1) % ring), c = a + ring, d = b + ring;
    idx.push(a, c, b, b, c, d);
  }
  // Tappi alle estremità, arrotondati verso il centro
  for (const [i, dir] of [[0, -1], [NX - 1, 1]]) {
    const base = i * ring;
    let cyy = 0; for (let j = 0; j < ring; j++) cyy += pos[(base + j) * 3 + 1] / ring;
    const r2 = pos.length / 3;
    for (let j = 0; j < ring; j++) {
      const k = (base + j) * 3;
      pos.push(pos[k] + dir * 0.06, cyy + (pos[k + 1] - cyy) * 0.82, pos[k + 2] * 0.8); uv.push(uv[(base + j) * 2], 0);
    }
    const ctr = pos.length / 3; pos.push(pos[base * 3] + dir * 0.09, cyy, 0); uv.push(0.5, 0);
    for (let j = 0; j < ring; j++) {
      const j2 = (j + 1) % ring;
      if (dir > 0) idx.push(base + j, r2 + j, base + j2, base + j2, r2 + j, r2 + j2, r2 + j, ctr, r2 + j2);
      else idx.push(base + j, base + j2, r2 + j, base + j2, r2 + j2, r2 + j, r2 + j, r2 + j2, ctr);
    }
  }
  const BODY_END = idx.length;

  // Altri pezzi: materiale nel secondo valore uv (0 carrozzeria, 2 gomma, 3 cerchio, 4 scuro, 5 alettone)
  const addMesh = (verts, tris, mat) => {
    const b = pos.length / 3;
    verts.forEach((v) => { pos.push(v[0], v[1], v[2]); uv.push(0, mat); });
    tris.forEach((t) => idx.push(b + t));
  };
  const cyl = (cx, cy, z0, z1, r0, r1, n, mat, axisX = false) => {
    const v = [], t = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      if (axisX) v.push([z0, cy + c * r0, cx + s * r0], [z1, cy + c * r1, cx + s * r1]);
      else v.push([cx + c * r0, cy + s * r0, z0], [cx + c * r1, cy + s * r1, z1]);
    }
    for (let i = 0; i < n; i++) t.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    addMesh(v, t, mat);
  };
  const disk = (cx, cy, z, r0, r1, n, mat) => cyl(cx, cy, z, z, r0, r1, n, mat);
  for (const wx of WHEELS) for (const s of [-1, 1]) {
    const w = prof(wx)[0], zo = s * (w - 0.04), zi = s * (w - 0.04 - TW);
    cyl(wx, WR, zi, zo, WR, WR, 36, 2);              // battistrada
    disk(wx, WR, zo, WR, WR * 0.74, 36, 2);          // spalla
    disk(wx, WR, zo - s * 0.05, WR * 0.74, 0, 36, 4); // fondo del cerchio
    cyl(wx, WR, zo - s * 0.05, zo - s * 0.005, WR * 0.74, WR * 0.74, 36, 3); // canale
    for (let k = 0; k < 5; k++) {                      // razze
      const a = (k / 5) * TAU + 0.3, a2 = a + 0.2, r0 = 0.05, r1 = WR * 0.72, z = zo - s * 0.01, zb = zo - s * 0.045;
      const P = (r, ang, zz) => [wx + Math.cos(ang) * r, WR + Math.sin(ang) * r, zz];
      addMesh([P(r0, a, z), P(r1, a - 0.06, z), P(r1, a2 + 0.06, z), P(r0, a2, z), P(r1, a - 0.06, zb), P(r1, a2 + 0.06, zb)],
        s > 0 ? [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2] : [0, 2, 1, 0, 3, 2, 1, 5, 4, 1, 2, 5], 3);
    }
    disk(wx, WR, zo - s * 0.008, 0.06, 0, 16, 3);     // mozzo
  }
  // Alettone su due montanti
  const box = (x0, x1, y0, y1, z0, z1, mat) => {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    addMesh(v, [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5], mat);
  };
  box(1.98, 2.36, 1.03, 1.065, -0.9, 0.9, 5);
  box(2.32, 2.37, 0.96, 1.1, -0.92, -0.88, 5); box(2.32, 2.37, 0.96, 1.1, 0.88, 0.92, 5);
  box(2.12, 2.18, 0.86, 1.04, -0.5, -0.46, 4); box(2.12, 2.18, 0.86, 1.04, 0.46, 0.5, 4);
  // Specchietti
  box(-0.5, -0.36, 0.82, 0.9, -1.12, -0.98, 5); box(-0.5, -0.36, 0.82, 0.9, 0.98, 1.12, 5);

  // Normali lisce
  const nrm = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
    const e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) { nrm[v] += n[0]; nrm[v + 1] += n[1]; nrm[v + 2] += n[2]; }
  }
  // Verso delle facce del corpo: serve per disegnare prima l'interno e poi l'esterno della carrozzeria trasparente.
  const topV = 50 * (2 * M) + M, OUT_CCW = nrm[topV * 3 + 1] > 0;
  const SEE = 0.22; // trasparenza della carrozzeria vista di fronte (0 = invisibile, 1 = piena)

  // ---------- Componenti e cablaggi, nell'ordine in cui si accendono ----------
  const circle = (cx, cy, cz, r, n = 22) => {
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * TAU; pts.push([cx, cy + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    return pts;
  };
  const ECU = [0.3, 0.42, 0];
  const parts = [
    { id: "bus", c: C.blue, at: [0.9, 0.3, 0], wires: [[[-2.0, 0.3, 0], [2.15, 0.3, 0]]], dots: [[-1.0, 0.3, 0], [1.0, 0.3, 0]] },
    { id: "ecu", c: C.blueText, at: ECU, wires: [[[0.3, 0.3, 0], ECU]], box: ECU },
    { id: "cluster", c: C.teal, at: [-0.42, 0.84, -0.4], wires: [[ECU, [0.3, 0.62, -0.4], [-0.42, 0.82, -0.4]]], box: [-0.42, 0.84, -0.4] },
    { id: "wheel", c: C.teal, at: [-0.22, 0.76, -0.4], wires: [[[0.3, 0.62, -0.4], [-0.1, 0.7, -0.4]]], ring: circle(-0.22, 0.76, -0.4, 0.16) },
    { id: "front", c: C.amber, at: [-2.12, 0.5, -0.72], light: C.head,
      wires: [[ECU, [-1.85, 0.38, 0], [-2.0, 0.48, -0.68]], [[-1.85, 0.38, 0], [-2.0, 0.48, 0.68]]] },
    { id: "camera", c: C.green, at: [-2.4, 0.38, 0],
      wires: [[[-2.0, 0.3, 0], [-2.36, 0.38, 0]], [[2.15, 0.3, 0], [2.36, 0.62, 0]]], dots: [[-2.4, 0.38, 0], [2.4, 0.62, 0]] },
    { id: "rear", c: C.red, at: [2.38, 0.74, 0.8], light: C.red,
      wires: [[ECU, [2.0, 0.44, 0], [2.3, 0.72, 0]]] },
  ];
  const tags = Object.fromEntries([...stage.querySelectorAll(".car-tags li")].map((li) => [li.dataset.part, li]));
  parts.forEach((p) => tags[p.id]?.style.setProperty("--c", p.c));

  // ---------- WebGL ----------
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
  const over = document.createElement("canvas");
  over.setAttribute("aria-hidden", "true");
  view.append(over);
  const ctx = over.getContext("2d");
  if (!ctx) return;

  const VS = `attribute vec3 aP;attribute vec3 aN;attribute vec2 aU;
uniform mat4 uMVP;uniform mat4 uM;varying vec3 vW;varying vec3 vN;varying vec3 vO;varying vec2 vU;
void main(){vO=aP;vU=aU;vW=(uM*vec4(aP,1.)).xyz;vN=mat3(uM)*aN;gl_Position=uMVP*vec4(aP,1.);}`;
  const FS = `precision mediump float;
varying vec3 vW;varying vec3 vN;varying vec3 vO;varying vec2 vU;
uniform vec3 uEye;uniform vec3 uPaint;uniform vec3 uPaintHi;uniform vec3 uHead;uniform vec3 uRed;uniform float uFront;uniform float uRear;uniform float uSee;
float band(float a,float b,float x){return step(a,x)*step(x,b);}
void main(){
 vec3 N=normalize(vN);vec3 V=normalize(uEye-vW);if(dot(N,V)<0.)N=-N;
 vec3 L=normalize(vec3(-0.5,0.9,-0.4));vec3 H=normalize(L+V);
 float nl=max(dot(N,L),0.),nh=max(dot(N,H),0.),nv=max(dot(N,V),0.);
 vec3 R=reflect(-V,N);
 float fr=0.04+0.96*pow(1.-nv,5.);
 vec3 env=mix(vec3(0.01,0.015,0.03),vec3(0.35,0.5,0.8),smoothstep(-0.05,0.6,R.y))+vec3(1.)*exp(-pow((R.y-0.12)*9.,2.))*0.55;
 float head=0.,tail=0.;float m=vU.y;float u=vU.x;float x=vO.x;vec3 c;float a=1.;
 if(m>1.5){
  if(m<2.5){c=vec3(0.02)+vec3(0.06)*nl+env*0.04;}
  else if(m<3.5){c=vec3(0.18,0.21,0.27)*(0.25+0.75*nl)+env*0.5*(0.3+fr)+vec3(1.)*pow(nh,40.)*0.6;}
  else if(m<4.5){c=vec3(0.015,0.02,0.03);}
  else{c=vec3(0.02,0.025,0.04)+env*0.12*(0.3+fr)+vec3(0.8)*pow(nh,60.)*0.5;}
 } else {
  float glass=0.;
  float cabin=step(0.9,vO.y);
  glass+=band(0.58,0.73,u)*band(-0.32,0.92,x)*step(0.86,vO.y);
  glass+=band(0.69,1.01,u)*band(-0.64,0.02,x)*step(0.8,vO.y);
  glass+=band(0.75,1.01,u)*band(0.72,1.32,x)*cabin;
  glass=min(glass,1.);
  float under=1.-step(0.2,u);
  float skirt=band(0.2,0.27,u)*band(-1.0,1.05,x);
  float intake=band(0.3,0.47,u)*band(0.72,1.12,x);
  head=band(0.46,0.55,u)*step(x,-2.12)*band(0.42,0.8,abs(vO.z));
  tail=band(0.43,0.5,u)*step(2.26,x);
  float grille=band(0.18,0.34,u)*step(x,-2.15);
  vec3 paint=mix(uPaint,uPaintHi,0.04+0.6*nl*nl)+env*(0.1+0.9*fr)*0.85+vec3(1.)*pow(nh,160.)*0.7;
  vec3 gl=vec3(0.008,0.012,0.02)+env*(0.1+0.9*fr)*0.8+vec3(1.)*pow(nh,200.)*0.6;
  c=paint;
  c=mix(c,gl,glass);
  c=mix(c,vec3(0.01,0.012,0.02)+env*0.05,max(under,max(max(intake,grille),skirt*0.7)*0.9));
  c=mix(c,mix(vec3(0.03,0.04,0.06)+env*0.3,uHead,uFront),head);
  c=mix(c,mix(vec3(0.18,0.03,0.05),uRed*1.4,uRear),tail);
 }
 if(m<1.5){
  // Carrozzeria in trasparenza: quasi invisibile di fronte, più piena sui bordi (effetto vetro)
  float edge=pow(1.-nv,2.);
  a=mix(uSee,0.95,edge);
  a=max(a,max(head*uFront,tail*uRear));
 }
 gl_FragColor=vec4(c*a,a);
}`;
  const SVS = `attribute vec2 aQ;uniform mat4 uMVP;varying vec2 vQ;void main(){vQ=aQ;gl_Position=uMVP*vec4(aQ.x*2.9,0.002,aQ.y*1.6,1.);}`;
  const SFS = `precision mediump float;varying vec2 vQ;void main(){float d=length(vQ);float a=0.75*(1.-smoothstep(0.25,1.,d));gl_FragColor=vec4(0.,0.,0.,a);}`;

  let prog, sprog, buf = {}, nIdx = 0;
  const glOk = (() => {
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const mk = (v, f) => {
      const a = sh(gl.VERTEX_SHADER, v), b = sh(gl.FRAGMENT_SHADER, f);
      if (!a || !b) return null;
      const p = gl.createProgram(); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
      return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
    };
    prog = mk(VS, FS); sprog = mk(SVS, SFS);
    if (!prog || !sprog) return false;
    const ext = gl.getExtension("OES_element_index_uint");
    if (!ext && pos.length / 3 > 65535) return false;
    const mkb = (data, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
    buf.p = mkb(new Float32Array(pos)); buf.n = mkb(nrm); buf.u = mkb(new Float32Array(uv));
    buf.i = mkb(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER); nIdx = idx.length;
    buf.q = mkb(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    return true;
  })();

  // ---------- Camera ----------
  const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); };
  const lookAt = (e, c) => {
    const z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]], zl = Math.hypot(...z); z.forEach((v, i) => (z[i] = v / zl));
    const x = [z[2], 0, -z[0]], xl = Math.hypot(...x); x.forEach((v, i) => (x[i] = v / xl));
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]);
  };
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const FOV = 0.5, PITCH = 0.3;
  let W = 0, H = 0, dpr = 1, PV, MVP, Mm, eye;
  function size() {
    const r = view.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(devicePixelRatio || 1, W < 700 ? 1.5 : 2);
    for (const c of [canvas, over]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const asp = W / H, th = Math.tan(FOV / 2);
    const dist = Math.max(5.3 / (2 * th * asp), 2.9 / (2 * th)) + 1.2;
    eye = [0, 0.5 + Math.sin(PITCH) * dist, Math.cos(PITCH) * dist];
    PV = mul(persp(FOV, asp, 0.5, 40), lookAt(eye, [0, 0.45, 0]));
  }
  const setYaw = (a) => { Mm = rotY(a); MVP = mul(PV, Mm); };
  const proj = ([x, y, z]) => {
    const m = MVP, cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [((cx / cw + 1) / 2) * W, ((1 - cy / cw) / 2) * H];
  };

  // ---------- Disegno ----------
  const PAINT = rgb(col("--paint-base", "#0c1730")), PAINT_HI = rgb(col("--paint-hi", "#4f84dc"));
  const HEAD = rgb(C.head), RED = rgb(C.red);
  function drawGL(front, rear) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // Ombra a terra
    gl.useProgram(sprog); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(gl.getUniformLocation(sprog, "uMVP"), false, MVP);
    const aq = gl.getAttribLocation(sprog, "aQ");
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.q); gl.enableVertexAttribArray(aq); gl.vertexAttribPointer(aq, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(aq);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    // Auto
    gl.useProgram(prog);
    const U = (n) => gl.getUniformLocation(prog, n);
    gl.uniformMatrix4fv(U("uMVP"), false, MVP); gl.uniformMatrix4fv(U("uM"), false, Mm);
    gl.uniform3fv(U("uEye"), eye); gl.uniform3fv(U("uPaint"), PAINT); gl.uniform3fv(U("uPaintHi"), PAINT_HI);
    gl.uniform3fv(U("uHead"), HEAD); gl.uniform3fv(U("uRed"), RED);
    gl.uniform1f(U("uFront"), front); gl.uniform1f(U("uRear"), rear);
    for (const [name, b, n] of [["aP", buf.p, 3], ["aN", buf.n, 3], ["aU", buf.u, 2]]) {
      const l = gl.getAttribLocation(prog, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.i);
    gl.uniform1f(U("uSee"), SEE);
    // Prima ruote e pezzi pieni, poi la carrozzeria trasparente: lato lontano, poi lato vicino.
    gl.drawElements(gl.TRIANGLES, nIdx - BODY_END, gl.UNSIGNED_SHORT, BODY_END * 2);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.enable(gl.CULL_FACE); gl.frontFace(OUT_CCW ? gl.CCW : gl.CW);
    gl.cullFace(gl.FRONT); gl.drawElements(gl.TRIANGLES, BODY_END, gl.UNSIGNED_SHORT, 0);
    gl.cullFace(gl.BACK); gl.drawElements(gl.TRIANGLES, BODY_END, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  function polyline(pts, color, width, dash, offset = 0, alpha = 1) {
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.setLineDash(dash); ctx.lineDashOffset = offset;
    ctx.beginPath();
    pts.forEach((p, i) => { const [sx, sy] = proj(p); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  function dot(p, color, r) {
    const [sx, sy] = proj(p);
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
  }
  // Linee di carattere tratteggiate: spalla e sottoporta, sui due lati
  const charLines = [];
  for (const s of [-1, 1]) for (const j of [6, 3]) {
    const pts = [];
    for (let x = X0 + 0.15; x <= X1 - 0.1; x += 0.1) { const h = halfSection(x)[j]; pts.push([x, h[1], s * h[0] * 1.005]); }
    charLines.push(pts);
  }

  let lit = parts.length, t = 0;
  function draw() {
    const front = parts.findIndex((p) => p.id === "front") < lit ? 1 : 0;
    const rear = parts.findIndex((p) => p.id === "rear") < lit ? 1 : 0;
    if (glOk) drawGL(front, rear);
    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (!glOk) charLines.forEach((l) => polyline(l, C.line, 1.2, [6, 6], 0, 0.7));
    else charLines.forEach((l) => polyline(l, C.line, 1, [5, 7], 0, 0.22));
    // Elettronica in trasparenza
    ctx.globalCompositeOperation = "lighter";
    parts.forEach((p, i) => {
      const on = i < lit, c = on ? p.c : C.off;
      p.wires.forEach((w) => polyline(w, c, on ? 2.6 : 1.4, [8, 7], on ? -t * 28 : 0, on ? 0.95 : 0.5));
      if (p.ring) polyline(p.ring, c, on ? 2.4 : 1.2, [], 0, on ? 1 : 0.5);
      if (p.box) {
        const [sx, sy] = proj(p.box), s = p.id === "ecu" ? 9 : 7;
        ctx.fillStyle = c; ctx.globalAlpha = on ? 1 : 0.5;
        if (on) { ctx.shadowColor = c; ctx.shadowBlur = 14; }
        ctx.fillRect(sx - s, sy - s * 0.7, s * 2, s * 1.4);
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      }
      (p.dots || []).forEach((d) => dot(d, c, on ? 4 : 3));
    });
    // Alone dei fari e delle luci posteriori quando sono accesi
    const glow = (p, color, r) => {
      const [sx, sy] = proj(p);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.55; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    };
    if (front) for (const s of [-1, 1]) glow([-2.24, 0.5, s * 0.68], C.head, 26);
    if (rear) for (const z of [-0.75, 0, 0.75]) glow([2.36, 0.72, z], C.red, 22);
    ctx.globalCompositeOperation = "source-over";

    // Legenda e richiamo accanto al componente appena acceso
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
  view.append(callout);

  stage.classList.add("drawn");
  size();

  if (reduce) {
    setYaw(-0.62);
    draw();
    addEventListener("resize", () => { size(); setYaw(-0.62); draw(); });
    return;
  }

  // ---------- Animazione legata allo scorrimento ----------
  sec.classList.add("armed");
  let k = 0, raf = 0, last = 0, visible = false, idle = 0;
  const target = () => {
    const r = sec.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height - innerHeight));
  };
  const frame = (now) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now; t += dt;
    k += (target() - k) * (1 - Math.pow(0.002, dt)); // ammorbidimento indipendente dai fotogrammi al secondo
    idle += dt * 0.08; // rotazione lenta anche da fermi
    setYaw(-0.62 + k * TAU * 0.75 + Math.sin(idle) * 0.25);
    lit = Math.min(parts.length, Math.floor(clamp((k - 0.04) / 0.8) * parts.length + (k > 0.04 ? 1 : 0)));
    draw();
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : (cancelAnimationFrame(raf), raf = 0); }).observe(view);
  document.addEventListener("visibilitychange", start);
  addEventListener("resize", () => { size(); setYaw(-0.62); start(); });
  lit = 0;
  setYaw(-0.62);
  draw();
})();
