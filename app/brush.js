/* Vela brush engine: tips, grains, built-in library, stroke rendering, symmetry */
'use strict';
{
const { mk, cx, clamp } = V;

/* ---------- procedural shapes (white on transparent, 128px) ---------- */
const R = 128, HR = 4;
const mkS = () => { const c = mk(R * HR, R * HR); cx(c).scale(HR, HR); return c; };
const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const SHAPES = {
  round: (b) => { const c = mkS(), g = cx(c), h = clamp(b.hardness ?? .8, 0, 1); const gr = g.createRadialGradient(R / 2, R / 2, 0, R / 2, R / 2, R / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(Math.min(.999, h), '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, R, R); return c; },
  pencil: () => { const c = mkS(), g = cx(c), r = rnd(7); for (let i = 0; i < 900; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * R * .46; g.fillStyle = `rgba(255,255,255,${.25 + r() * .6})`; g.fillRect(R / 2 + Math.cos(a) * d, R / 2 + Math.sin(a) * d, 2.4, 2.4); } return c; },
  chalk: () => { const c = mkS(), g = cx(c), r = rnd(11); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, d = R * (.36 + r() * .12); g.lineTo(R / 2 + Math.cos(a) * d, R / 2 + Math.sin(a) * d); } g.fill(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${r() * .7})`; g.fillRect(r() * R, r() * R, 1 + r() * 4, 1 + r() * 3); } return c; },
  splatter: () => { const c = mkS(), g = cx(c), r = rnd(3); g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = Math.pow(r(), .7) * R * .42; g.beginPath(); g.arc(R / 2 + Math.cos(a) * d, R / 2 + Math.sin(a) * d, 1 + r() * 7 * (1 - d / R), 0, 6.283); g.fill(); } return c; },
  square: () => { const c = mkS(), g = cx(c); g.fillStyle = '#fff'; g.fillRect(14, 14, R - 28, R - 28); return c; },
  star: () => { const c = mkS(), g = cx(c); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? R * .2 : R * .48; g.lineTo(R / 2 + Math.cos(a) * d, R / 2 + Math.sin(a) * d); } g.fill(); return c; },
  sparkle: () => { const c = mkS(), g = cx(c); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 30); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, R, R); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? 7 : 62; g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); } g.fill(); return c; },
  leaf: () => { const c = mkS(), g = cx(c); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(8, 64); g.quadraticCurveTo(64, 4, 120, 64); g.quadraticCurveTo(64, 124, 8, 64); g.fill(); g.globalCompositeOperation = 'destination-out'; g.lineWidth = 3; g.beginPath(); g.moveTo(14, 64); g.lineTo(112, 64); g.stroke(); return c; },
  hair: () => { const c = mkS(), g = cx(c), r = rnd(19); for (let i = 0; i < 34; i++) { g.fillStyle = `rgba(255,255,255,${.4 + r() * .6})`; g.beginPath(); g.arc(10 + r() * 108, 64 + (r() - .5) * 26, 1.5 + r() * 3, 0, 6.283); g.fill(); } return c; },
};
const GRAINS = {
  paper: () => { const n = 256, c = mk(n, n), g = cx(c), im = g.createImageData(n, n), r = rnd(5); const base = new Float32Array(32 * 32).map(() => r()); const at = (x, y) => base[((y & 31) * 32) + (x & 31)]; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const fx = x / 8, fy = y / 8, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy; const v = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty; const vv = clamp(v * .7 + r() * .45, 0, 1); const o = (y * n + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = vv * 255; } g.putImageData(im, 0, 0); return c; },
  grit: () => { const n = 256, c = mk(n, n), g = cx(c), im = g.createImageData(n, n), r = rnd(9); for (let i = 0; i < n * n; i++) { const o = i * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = r() > .35 ? 230 : 40; } g.putImageData(im, 0, 0); return c; },
  canvas: () => { const n = 256, c = mk(n, n), g = cx(c), im = g.createImageData(n, n), r = rnd(13); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const w = (Math.sin(x * .8) * .5 + .5) * ((y >> 2) % 2) + (Math.sin(y * .8) * .5 + .5) * (1 - ((x >> 2) % 2)); const o = (y * n + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = clamp(.35 + w * .5 + r() * .2, 0, 1) * 255; } g.putImageData(im, 0, 0); return c; },
  charcoal: () => { const n = 256, c = mk(n, n), g = cx(c), r = rnd(17); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, n, n); for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(255,255,255,${r() * .8})`; g.fillRect(r() * n, r() * n, 2 + r() * 14, 1 + r() * 2); } return c; },
};
V.SHAPES = SHAPES; V.GRAINS = GRAINS;

/* ---------- image -> alpha mask ---------- */
V.toMask = (img, invert, maxSide = 256) => {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, sc = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * sc)), h = Math.max(1, Math.round(h0 * sc));
  const c = mk(w, h), g = cx(c); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h), d = im.data;
  let hasAlpha = false; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { hasAlpha = true; break; }
  if (invert === undefined) { // auto: if image is opaque and edges are light, the mark is dark on light
    let edge = 0, n = 0; for (let x = 0; x < w; x++) { for (const y of [0, h - 1]) { const o = (y * w + x) * 4; edge += d[o] + d[o + 1] + d[o + 2]; n++; } }
    invert = !hasAlpha && edge / (n * 3) > 128;
  }
  for (let i = 0; i < d.length; i += 4) {
    let lum = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255; if (invert) lum = 1 - lum;
    const a = hasAlpha && !invert ? (d[i + 3] / 255) * (lum > .02 ? Math.max(lum, .0) : 0) : lum * (d[i + 3] / 255);
    d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a * 255;
  }
  g.putImageData(im, 0, 0); return c;
};
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
V.loadImg = loadImg;

/* ---------- tip & grain caches ---------- */
V.prepBrush = async (b) => {
  if (b.shape?.data && !b._shapeImg) b._shapeImg = V.toMask(await loadImg(b.shape.data), b.shape.invert, 1024);
  if (b.grain?.data && !b._grainImg) b._grainImg = V.toMask(await loadImg(b.grain.data), b.grain.invert, 1024);
  b._tip = null; b._grainC = null;
};
const tipOf = (b) => {
  if (b._tip) return b._tip;
  if (b.shape?.kind === 'image' && b._shapeImg) b._tip = b._shapeImg;
  else b._tip = (SHAPES[b.shape?.kind] || SHAPES.round)(b);
  return b._tip;
};
const grainOf = (b) => {
  if (!b.grain) return null;
  if (b._grainC) return b._grainC;
  let src = b.grain.kind === 'image' ? b._grainImg : (GRAINS[b.grain.kind] || GRAINS.paper)();
  if (!src) return null;
  const depth = clamp(b.grain.depth ?? 1, 0, 1), c = mk(src.width, src.height), g = cx(c);
  g.fillStyle = `rgba(255,255,255,${1 - depth})`; g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = depth; g.drawImage(src, 0, 0);
  b._grainC = c; return c;
};
V.tipOf = tipOf;
/* mipmaps: halving chain of the tip so every stamp size is drawn from a close-sized, smoothly filtered image */
const mipsOf = (b) => {
  const base = tipOf(b); if (b._mips && b._mipsSrc === base) return b._mips;
  const out = [base]; let cur = base;
  while (Math.max(cur.width, cur.height) > 12) { const n = mk(Math.max(1, Math.round(cur.width / 2)), Math.max(1, Math.round(cur.height / 2))), g = cx(n); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cur, 0, 0, n.width, n.height); out.push(n); cur = n; }
  b._mips = out; b._mipsSrc = base; return out;
};
const levelFor = (ms, px) => { let i = ms.length - 1; while (i > 0 && Math.max(ms[i].width, ms[i].height) < px) i--; return i; };
const tintCache = new Map(); let tintPx = 0;
const tinted = (b, color, lvl = 0) => {
  const key = b.id + '|' + (b._ver || 0) + '|' + color + '|' + lvl;
  let t = tintCache.get(key); if (t) return t;
  const tip = mipsOf(b)[lvl], c = mk(tip.width, tip.height), g = cx(c);
  g.drawImage(tip, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  if (tintPx > 24e6 || tintCache.size > 400) { tintCache.clear(); tintPx = 0; }
  tintCache.set(key, c); tintPx += c.width * c.height; return c;
};
V.invalidateBrush = (b) => { b._tip = null; b._grainC = null; b._mips = null; b._ver = (b._ver || 0) + 1; };

/* ---------- built-in library ---------- */
const D = { size: 20, minSize: .1, opacity: 1, flow: 1, spacing: .1, jitter: 0, sizeJitter: 0, opacJitter: 0, hueJitter: 0, rotation: 0, rotMode: 'fixed', rotJitter: 0, roundness: 1, pSize: .8, pOpac: .3, streamline: .3, taper: .2, hardness: .9, count: 1, shape: { kind: 'round' }, grain: null, smudge: .6, stabilize: 0, motionFilter: 0, motionExpr: .5, tiltSize: 0, tiltOpac: 0, falloff: 0, satJitter: 0, briJitter: 0, taperEnd: 0, taperSize: .85, taperOpac: 0, stamp: false };
const B = (id, name, cat, o) => Object.assign({}, D, { id, name, cat }, o);
V.BUILTIN = [
  B('pencil6b', '6B Pencil', 'Sketching', { tiltSize: .9, tiltOpac: .5,  size: 9, shape: { kind: 'pencil' }, grain: { kind: 'paper', scale: 1, depth: .85 }, spacing: .08, pSize: .55, pOpac: .9, streamline: .1, taper: 0, flow: .9 }),
  B('pencilhb', 'HB Pencil', 'Sketching', { tiltSize: .6, tiltOpac: .4,  size: 4, shape: { kind: 'pencil' }, grain: { kind: 'paper', scale: .6, depth: .9 }, spacing: .08, pSize: .4, pOpac: .9, flow: .7, streamline: .1, taper: 0 }),
  B('charcoal', 'Charcoal', 'Sketching', { tiltSize: .8, tiltOpac: .35,  size: 34, shape: { kind: 'chalk' }, grain: { kind: 'charcoal', scale: 1.2, depth: .9 }, spacing: .1, rotMode: 'random', pSize: .5, pOpac: .8, flow: .7, taper: 0 }),
  B('studio', 'Studio Pen', 'Inking', { taperEnd: .5,  size: 12, hardness: .97, spacing: .03, minSize: .03, pSize: .95, pOpac: 0, streamline: .5, taper: .5 }),
  B('tech', 'Technical Pen', 'Inking', { size: 6, hardness: .98, spacing: .03, pSize: 0, pOpac: 0, streamline: .65, taper: 0 }),
  B('dryink', 'Dry Ink', 'Inking', { taperEnd: .3,  size: 14, shape: { kind: 'chalk' }, grain: { kind: 'grit', scale: .7, depth: .5 }, spacing: .05, pSize: .8, pOpac: .2, streamline: .35, taper: .3 }),
  B('round', 'Round Brush', 'Painting', { taperEnd: .2,  size: 40, hardness: .7, flow: .55, spacing: .06, pSize: .5, pOpac: .7, taper: .2 }),
  B('gouache', 'Gouache', 'Painting', { tiltSize: .3,  size: 50, shape: { kind: 'chalk' }, grain: { kind: 'canvas', scale: 1, depth: .55 }, flow: .85, spacing: .05, rotMode: 'follow', pSize: .4, pOpac: .5, taper: .1 }),
  B('flat', 'Flat Brush', 'Painting', {  size: 44, hardness: .85, roundness: .28, rotMode: 'follow', rotation: 90, spacing: .04, flow: .7, pSize: .35, pOpac: .6 }),
  B('bristle', 'Bristle', 'Painting', { size: 46, shape: { kind: 'hair' }, rotMode: 'follow', rotation: 90, spacing: .03, flow: .35, pSize: .4, pOpac: .6, taper: .1 }),
  B('water', 'Watercolor', 'Painting', { size: 90, hardness: .1, flow: .12, opacity: .85, grain: { kind: 'paper', scale: 2, depth: .45 }, spacing: .05, sizeJitter: .12, pSize: .4, pOpac: .6, taper: 0 }),
  B('softair', 'Soft Airbrush', 'Airbrushing', { tiltSize: .4,  size: 140, hardness: 0, flow: .07, spacing: .05, pSize: 0, pOpac: 1, streamline: .2, taper: 0 }),
  B('hardair', 'Hard Airbrush', 'Airbrushing', { size: 60, hardness: .85, flow: .25, spacing: .04, pSize: 0, pOpac: 1, taper: 0 }),
  B('spray', 'Spray Paint', 'Airbrushing', { size: 70, shape: { kind: 'splatter' }, spacing: .25, jitter: .4, rotMode: 'random', flow: .6, pSize: .3, pOpac: .5, taper: 0 }),
  B('marker', 'Marker', 'Inking', { size: 24, shape: { kind: 'square' }, roundness: .6, rotation: 30, flow: .4, opacity: .85, spacing: .04, pSize: .1, pOpac: .2, taper: 0 }),
  B('callig', 'Calligraphy', 'Calligraphy', { taperEnd: .35,  size: 26, hardness: .95, roundness: .18, rotation: 45, spacing: .02, pSize: .6, pOpac: 0, streamline: .5, taper: .3 }),
  B('stars', 'Starfield', 'Elements', { size: 26, shape: { kind: 'star' }, spacing: 1.4, jitter: 1.6, sizeJitter: .8, rotMode: 'random', hueJitter: .08, pSize: .3, pOpac: 0, taper: 0, streamline: 0 }),
  B('sparkle', 'Sparkle', 'Elements', { size: 36, shape: { kind: 'sparkle' }, spacing: 1.8, jitter: 1.8, sizeJitter: .75, opacJitter: .5, rotJitter: .1, pSize: .2, pOpac: 0, taper: 0, streamline: 0 }),
  B('leaves', 'Leaves', 'Elements', { size: 40, shape: { kind: 'leaf' }, spacing: .9, jitter: .7, sizeJitter: .5, rotMode: 'follow', rotJitter: .35, hueJitter: .06, pSize: .3, pOpac: 0, taper: 0, streamline: .2 }),
  B('blender', 'Soft Blender', 'Smudge', { size: 60, hardness: .2, spacing: .08, smudge: .55, pSize: .3, pOpac: .5, taper: 0 }),
];

/* ---------- symmetry ---------- */
V.sym = { mode: 'off', n: 6, cx: null, cy: null };
V.symXforms = () => {
  const s = V.sym, d = V.doc, cxx = s.cx ?? d.w / 2, cyy = s.cy ?? d.h / 2, id = [(x, y, a) => [x, y, a]];
  if (s.mode === 'v') return id.concat([(x, y, a) => [2 * cxx - x, y, Math.PI - a]]);
  if (s.mode === 'h') return id.concat([(x, y, a) => [x, 2 * cyy - y, -a]]);
  if (s.mode === 'quad') return id.concat([(x, y, a) => [2 * cxx - x, y, Math.PI - a], (x, y, a) => [x, 2 * cyy - y, -a], (x, y, a) => [2 * cxx - x, 2 * cyy - y, a + Math.PI]]);
  if (s.mode === 'radial' || s.mode === 'kaleido') {
    const out = [], n = Math.max(2, s.n | 0);
    for (let k = 0; k < n; k++) {
      const t = k * 2 * Math.PI / n, c = Math.cos(t), sn = Math.sin(t);
      out.push((x, y, a) => { const dx = x - cxx, dy = y - cyy; return [cxx + dx * c - dy * sn, cyy + dx * sn + dy * c, a + t]; });
      if (s.mode === 'kaleido') out.push((x, y, a) => { const dx = x - cxx, dy = -(y - cyy); return [cxx + dx * c - dy * sn, cyy + dx * sn + dy * c, -a + t]; });
    }
    return out;
  }
  return id;
};

/* ---------- stroke ---------- */
V.pressureGamma = 1;
V.smooth = { stabilize: 0, motion: 0, expr: .5 };
const grainScratch = { c: null };
const smallScratch = (n) => { if (!grainScratch.c || grainScratch.c.width < n) grainScratch.c = mk(n, n); const g = cx(grainScratch.c); g.imageSmoothingQuality = 'high'; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, n, n); return grainScratch.c; };

class Stroke {
  /* opts: {target canvas (buffer), color, mode: 'paint'|'erase'|'smudge', layerCanvas (for smudge), sym: bool, scale: size multiplier} */
  constructor(b, opts) {
    this.b = b; this.o = opts; this.g = cx(opts.target);
    this.pts = []; this.dist = 0; this.left = 0; this.last = null; this.sm = null; this.angle = 0;
    this.color = opts.color || '#ffffff'; this.rgb = V.hexToRgb(this.color);
    this.xf = opts.sym ? V.symXforms() : [(x, y, a) => [x, y, a]];
    this.bbox = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    this.seed = 1 + Math.floor(Math.random() * 1e6); this.r = rnd(this.seed);
    const gr = grainOf(b); this.grain = gr ? this.g.createPattern(gr, 'repeat') : null;
    this.scale = opts.scale || 1;
    this.g.imageSmoothingEnabled = true; this.g.imageSmoothingQuality = 'high';
    this.isStamp = !!b.stamp && opts.mode !== 'smudge';
    this.tailLen = (b.taperEnd || 0) * b.size * this.scale * 3;
    this.q = this.tailLen > 0 && opts.mode !== 'smudge' && !this.isStamp ? [] : null;
    this.tg = opts.tail ? cx(opts.tail) : null;
    if (this.tg) { this.tg.imageSmoothingEnabled = true; this.tg.imageSmoothingQuality = 'high'; }
  }
  tipFor(color, px) { const ms = mipsOf(this.b), i = levelFor(ms, px); return this.o.mode === 'paint' ? tinted(this.b, color, i) : ms[i]; }
  /* stamp mode: one image per tap; while held it follows the pen so you can place it */
  stampList() { const s = this.sp; this.r = rnd(this.seed); this.dist = 0; return this.dabList(s.x, s.y, s.p); }
  drawPending(g) {
    if (this.isStamp) { if (this.sp) for (const s of this.stampList()) this.stamp(...s, g); return; }
    if (this.q) for (const e of this.q) for (const s of e.list) this.stamp(...s, g);
  }
  refreshTail() { if (!this.tg) return; const t = this.o.tail; this.tg.setTransform(1, 0, 0, 1, 0, 0); this.tg.clearRect(0, 0, t.width, t.height); this.drawPending(this.tg); }
  /* paint any stamps held back for the end taper (or the placed stamp) */
  end() {
    if (this.ended) return; this.ended = true;
    if (this.isStamp) { if (this.sp) for (const s of this.stampList()) this.stamp(...s); }
    else if (this.q) {
      const total = this.dist, b = this.b, ts = b.taperSize ?? .85, to = b.taperOpac || 0;
      for (const e of this.q) { const f = clamp((total - e.d) / this.tailLen, 0, 1); for (const s of e.list) this.stamp(s[0], s[1], s[2], s[3] * Math.max(.04, 1 - ts * (1 - f)), s[4] * (1 - to * (1 - f)), s[5]); }
      this.q.length = 0;
    }
    if (this.tg) { const t = this.o.tail; this.tg.setTransform(1, 0, 0, 1, 0, 0); this.tg.clearRect(0, 0, t.width, t.height); }
  }
  add(x, y, p, t, tilt = 0, az = 0) {
    const b = this.b, G = V.smooth;
    if (this.isStamp) { if (this.tilt === undefined) { this.tilt = tilt; this.azx = Math.cos(az); this.azy = Math.sin(az); } this.sp = { x, y, p: Math.pow(clamp(p, 0, 1), V.pressureGamma) }; this.refreshTail(); return; }
    if (this.tilt === undefined) { this.tilt = tilt; this.azx = Math.cos(az); this.azy = Math.sin(az); }
    else { this.tilt += (tilt - this.tilt) * .35; this.azx += (Math.cos(az) - this.azx) * .35; this.azy += (Math.sin(az) - this.azy) * .35; } p = Math.pow(clamp(p, 0, 1), V.pressureGamma);
    if (t === undefined) t = (this.lt ?? 0) + 8;
    this.lt = t;
    // motion filtering (One Euro filter): removes shaky jitter, expression lets fast flicks through
    const raw = this.o.raw;
    const mf = raw ? 0 : Math.max(b.motionFilter || 0, G.motion);
    if (mf > 0) [x, y] = this.euro(x, y, t, mf, (b.motionFilter || 0) >= G.motion ? (b.motionExpr ?? .5) : G.expr);
    // stabilization: averages the pen over a time window, steadier lines with a little lag
    const sb = raw ? 0 : Math.max(b.stabilize || 0, G.stabilize);
    if (sb > 0) [x, y] = this.stab(x, y, t, sb);
    // streamline
    if (!this.sm) this.sm = { x, y, p };
    else { const k = 1 - clamp(b.streamline, 0, .95) * .92; this.sm.x += (x - this.sm.x) * k; this.sm.y += (y - this.sm.y) * k; this.sm.p += (p - this.sm.p) * Math.min(1, k * 1.5); }
    this.walk(this.sm.x, this.sm.y, this.sm.p);
    if (this.q) this.refreshTail();
  }
  euro(x, y, t, amt, expr) {
    const e = this.eu; if (!e) { this.eu = { x, y, dx: 0, dy: 0, t }; return [x, y]; }
    const dt = Math.max(.001, (t - e.t) / 1000); e.t = t;
    const a = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    const ad = a(1.2); e.dx += ((x - e.x) / dt - e.dx) * ad; e.dy += ((y - e.y) / dt - e.dy) * ad;
    const speed = Math.hypot(e.dx, e.dy) * (V.view?.zoom || 1);
    const k = a((14 - 13.4 * amt) + expr * .04 * speed);
    e.x += (x - e.x) * k; e.y += (y - e.y) * k; return [e.x, e.y];
  }
  stab(x, y, t, amt) {
    const q = this.sq || (this.sq = []); q.push({ x, y, t });
    const win = 15 + amt * 340; while (q.length > 1 && q[0].t < t - win) q.shift();
    let sx = 0, sy = 0, sw = 0; q.forEach((o, i) => { const w = i + 1; sx += o.x * w; sy += o.y * w; sw += w; });
    return [sx / sw, sy / sw];
  }
  finish(x, y, p) { // catch up streamline lag at end of stroke, then finish the end taper
    if (this.sm && !this.isStamp) { const steps = 6; for (let i = 1; i <= steps; i++) this.walk(this.sm.x + (x - this.sm.x) * i / steps, this.sm.y + (y - this.sm.y) * i / steps, this.sm.p); }
    this.end();
  }
  sizeAt(p) { const b = this.b; const s = b.size * this.scale * (1 - b.pSize * (1 - p)); return Math.max(.5, Math.max(s, b.size * this.scale * b.minSize * (b.pSize ? 1 : 0))); }
  walk(x, y, p) {
    const last = this.last;
    if (!last) { this.last = { x, y, p }; this.dab(x, y, p); return; }
    const dx = x - last.x, dy = y - last.y, len = Math.hypot(dx, dy);
    if (len < .01) return;
    this.angle = Math.atan2(dy, dx);
    let t = 0;
    while (true) {
      const sp = Math.max(.5, this.sizeAt(last.p + (p - last.p) * t) * this.b.spacing);
      const need = sp - this.left;
      if (t * len + need > len) { this.left += len * (1 - t); break; }
      t += need / len; this.left = 0;
      this.dist += need;
      this.dab(last.x + dx * t, last.y + dy * t, last.p + (p - last.p) * t);
    }
    this.last = { x, y, p };
  }
  dab(x, y, p) {
    const list = this.dabList(x, y, p); if (!list.length) return;
    if (this.q) {
      this.q.push({ d: this.dist, list });
      const cut = this.dist - this.tailLen;
      while (this.q.length && this.q[0].d <= cut) { const e = this.q.shift(); for (const s of e.list) this.stamp(...s); }
    } else for (const s of list) this.stamp(...s);
  }
  dabList(x, y, p) {
    const b = this.b, r = this.r, out = [];
    let size = this.sizeAt(p);
    let alpha = b.flow * (1 - b.pOpac * (1 - p));
    if (b.taper > 0 && !this.isStamp) { const tl = b.taper * b.size * this.scale * 3; if (this.dist < tl) { const f = this.dist / tl; size *= Math.max(.04, 1 - (b.taperSize ?? .85) * (1 - f)); alpha *= 1 - (b.taperOpac || 0) * (1 - f); } }
    if (b.falloff > 0) { const fl = b.size * this.scale * (3 + 80 * (1 - b.falloff) ** 2); alpha *= Math.max(0, 1 - this.dist / fl); if (alpha <= 0) return out; }
    const tl = this.tilt || 0;
    if (tl > 0) { size *= 1 + (b.tiltSize || 0) * tl * 2.5; alpha *= 1 - (b.tiltOpac || 0) * tl * .85; }
    const count = Math.max(1, b.count | 0);
    for (let k = 0; k < count; k++) {
      let s = size * (1 - b.sizeJitter * r()), a = alpha * (1 - b.opacJitter * r());
      let px = x, py = y;
      if (b.jitter) { const ang = r() * 6.283, dd = r() * b.jitter * size * .5; px += Math.cos(ang) * dd; py += Math.sin(ang) * dd; }
      let rot = b.rotation * Math.PI / 180;
      if (b.rotMode === 'follow') rot += this.angle; else if (b.rotMode === 'random') rot += r() * 6.283; else if (b.rotMode === 'azimuth') rot += Math.atan2(this.azy || 0, this.azx || 1);
      if (b.rotJitter) rot += (r() - .5) * 6.283 * b.rotJitter;
      let col = this.color;
      if ((b.hueJitter || b.satJitter || b.briJitter) && this.o.mode === 'paint') {
        const [h, sv, vv] = V.rgbToHsv(...this.rgb), nh = (h + (r() - .5) * 360 * (b.hueJitter || 0) + 360) % 360;
        const ns = clamp(sv + (r() - .5) * 2 * (b.satJitter || 0), 0, 1), nv = clamp(vv + (r() - .5) * 2 * (b.briJitter || 0), 0, 1);
        col = V.rgbToHex(...V.hsvToRgb(nh, ns, nv));
      }
      for (const f of this.xf) { const [qx, qy, qa] = f(px, py, rot); out.push([col, qx, qy, s, a, qa]); }
    }
    return out;
  }
  stamp(col, x, y, s, a, rot, g = this.g) {
    const b = this.b, rd = clamp(b.roundness, .05, 1), tip = this.tipFor(col, s);
    const hw = s / 2 * Math.max(1, tip.width / tip.height), hh = s / 2 * Math.max(1, tip.height / tip.width) * rd;
    const ext = Math.hypot(hw, hh) + 2;
    const bb = this.bbox; bb.x0 = Math.min(bb.x0, x - ext); bb.y0 = Math.min(bb.y0, y - ext); bb.x1 = Math.max(bb.x1, x + ext); bb.y1 = Math.max(bb.y1, y + ext);
    const tw = s * Math.min(1, tip.width / tip.height), th = s * Math.min(1, tip.height / tip.width);
    if (this.o.mode === 'smudge') return this.smudgeStamp(tip, x, y, s, a, rot, tw, th, rd);
    if (!this.grain) {
      g.globalAlpha = clamp(a, 0, 1);
      g.setTransform(1, 0, 0, 1, x, y); g.rotate(rot); g.scale(1, rd);
      g.drawImage(tip, -tw / 2, -th / 2, tw, th);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    } else {
      const n = Math.ceil(ext * 2) + 2, sc = smallScratch(n), sg = cx(sc), ox = Math.floor(x - n / 2), oy = Math.floor(y - n / 2);
      sg.setTransform(1, 0, 0, 1, x - ox, y - oy); sg.rotate(rot); sg.scale(1, rd); sg.drawImage(tip, -tw / 2, -th / 2, tw, th);
      sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'destination-in';
      const gs = (b.grain.scale || 1);
      this.grain.setTransform(new DOMMatrix([gs, 0, 0, gs, -ox, -oy]));
      sg.fillStyle = this.grain; sg.fillRect(0, 0, n, n); sg.globalCompositeOperation = 'source-over';
      g.globalAlpha = clamp(a, 0, 1); g.drawImage(sc, 0, 0, n, n, ox, oy, n, n); g.globalAlpha = 1;
    }
  }
  smudgeStamp(tip, x, y, s, a, rot, tw, th, rd) {
    const lc = this.o.layerCanvas, prev = this.prevSm; this.prevSm = { x, y };
    if (!prev) return;
    const n = Math.ceil(s * 1.5) + 2, sc = smallScratch(n), sg = cx(sc);
    sg.drawImage(lc, Math.round(prev.x - n / 2), Math.round(prev.y - n / 2), n, n, 0, 0, n, n);
    sg.globalCompositeOperation = 'destination-in'; sg.setTransform(1, 0, 0, 1, n / 2, n / 2); sg.rotate(rot); sg.scale(1, rd); sg.drawImage(tip, -tw / 2, -th / 2, tw, th);
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'source-over';
    const lg = cx(lc); lg.globalAlpha = clamp(this.b.smudge * a / Math.max(.05, this.b.flow), 0, 1);
    lg.drawImage(sc, 0, 0, n, n, Math.round(x - n / 2), Math.round(y - n / 2), n, n); lg.globalAlpha = 1;
  }
  rect() { const b = this.bbox; return { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }; }
}
V.Stroke = Stroke;

/* draw a preview squiggle of a brush onto a small canvas */
V.brushPreview = (b, c, color = '#f3e9f1') => {
  const g = cx(c); g.clearRect(0, 0, c.width, c.height);
  const W = c.width, H = c.height, buf = mk(W, H);
  const copy = Object.assign({}, b, { streamline: 0, _tip: b._tip, _mips: b._mips, _mipsSrc: b._mipsSrc, _grainC: b._grainC, _shapeImg: b._shapeImg, _grainImg: b._grainImg });
  if (b.stamp) {
    const st = new Stroke(copy, { target: buf, color, mode: 'paint', scale: Math.min(1, (H * .9) / b.size), raw: true });
    st.add(W / 2, H / 2, 1); st.finish(W / 2, H / 2, 1);
  } else {
    const st = new Stroke(copy, { target: buf, color, mode: 'paint', scale: Math.min(1, (H * .5) / b.size), raw: true });
    const n = 60; let x = 0, y = 0, p = 0;
    for (let i = 0; i <= n; i++) { const t = i / n; x = 12 + t * (W - 24); y = H / 2 + Math.sin(t * 6.283) * H * .22; p = .15 + Math.sin(t * Math.PI) * .85; st.add(x, y, p); }
    st.finish(x, y, p);
  }
  b._mips = b._mips || copy._mips; b._mipsSrc = b._mipsSrc || copy._mipsSrc;
  g.globalAlpha = b.opacity; g.drawImage(buf, 0, 0);
};
}
