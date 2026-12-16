/* Vela tools: input, painting, selection, lasso, fill, gradient, shapes, text, transform, eyedropper, guides */
'use strict';
{
const { mk, cx, clamp } = V;
const stage = V.stage;
V.tool = 'brush';
V.toolBrush = { brush: 'studio', eraser: 'softair', smudge: 'blender' };
V.selMode = 'replace';
V.opts = { wandTol: 24, fillTol: 18, fillSample: 'layer', gradType: 'linear', gradTo: 'clear', shape: 'ellipse', shapeFill: false, shapeSides: 6, quickShape: true, guide: 'off', guideSize: 64, sampleAll: true };
V.color2 = '#ffffff';
V.prefs = { rightPan: true, pencilOnly: false, touchHold: true, pencilAsked: false };

const tmpMask = { c: null }, tmpLive = { c: null }, tmpBuf = { c: null }, tmpTail = { c: null }, tmpJoin = { c: null };
const docRect = () => ({ x: 0, y: 0, w: V.doc.w, h: V.doc.h });

/* ---------- selection ---------- */
V.selChanged = () => {
  const s = V.sel; s.ov = null;
  if (s.mask) {
    const d = V.doc, ov = mk(d.w, d.h), g = cx(ov);
    const p = mk(12, 12), pg = cx(p); pg.fillStyle = 'rgba(20,10,30,.42)'; pg.fillRect(0, 0, 12, 12); pg.strokeStyle = 'rgba(209,47,134,.35)'; pg.lineWidth = 2; pg.beginPath(); pg.moveTo(-2, 14); pg.lineTo(14, -2); pg.stroke();
    g.fillStyle = g.createPattern(p, 'repeat'); g.fillRect(0, 0, d.w, d.h);
    g.globalCompositeOperation = 'destination-out'; g.drawImage(s.mask, 0, 0);
    s.ov = ov;
  }
  V.emit('sel'); V.req();
};
V.applySelShape = (drawFn, outline) => {
  const d = V.doc, nm = mk(d.w, d.h), g = cx(nm); g.fillStyle = '#fff'; drawFn(g);
  const s = V.sel, mode = V.selMode;
  if (mode === 'replace' || !s.mask) { s.mask = nm; s.paths = mode === 'subtract' ? [] : [outline]; if (mode === 'subtract') { const full = mk(d.w, d.h), fg = cx(full); fg.fillStyle = '#fff'; fg.fillRect(0, 0, d.w, d.h); fg.globalCompositeOperation = 'destination-out'; fg.drawImage(nm, 0, 0); s.mask = full; } }
  else { const mg = cx(s.mask); mg.globalCompositeOperation = mode === 'add' ? 'source-over' : 'destination-out'; mg.drawImage(nm, 0, 0); mg.globalCompositeOperation = 'source-over'; (s.paths = s.paths || []).push(outline); }
  V.selChanged();
};
V.selectAll = () => V.applySelOp(() => { const d = V.doc; const m = mk(d.w, d.h); cx(m).fillStyle = '#fff'; cx(m).fillRect(0, 0, d.w, d.h); V.sel.mask = m; V.sel.paths = [{ rect: [0, 0, d.w, d.h] }]; });
V.deselect = () => V.applySelOp(() => { V.sel.mask = null; V.sel.paths = null; });
V.invertSel = () => V.applySelOp(() => { const d = V.doc, m = mk(d.w, d.h), g = cx(m); g.fillStyle = '#fff'; g.fillRect(0, 0, d.w, d.h); if (V.sel.mask) { g.globalCompositeOperation = 'destination-out'; g.drawImage(V.sel.mask, 0, 0); } V.sel.mask = m; V.sel.paths = null; });
V.featherSel = (px) => V.applySelOp(() => { if (!V.sel.mask) return; const d = V.doc, m = mk(d.w, d.h); V.blurInto(cx(m), V.sel.mask, px); V.sel.mask = m; });
V.applySelOp = (fn) => { const before = { mask: V.sel.mask, paths: V.sel.paths }; fn(); const after = { mask: V.sel.mask, paths: V.sel.paths }; V.pushOp(() => { Object.assign(V.sel, before); V.selChanged(); }, () => { Object.assign(V.sel, after); V.selChanged(); }, 'selection'); V.selChanged(); };
const recordSel = (fn) => { const before = { mask: V.sel.mask, paths: V.sel.paths }; fn(); const after = { mask: V.sel.mask, paths: V.sel.paths }; V.pushOp(() => { Object.assign(V.sel, before); V.selChanged(); }, () => { Object.assign(V.sel, after); V.selChanged(); }, 'selection'); };

/* mask a source canvas by the selection, returns canvas to draw */
const masked = (src) => { if (!V.sel.mask) return src; const t = V.scratch(tmpMask), g = cx(t); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(V.sel.mask, 0, 0); g.globalCompositeOperation = 'source-over'; return t; };
V.masked = masked;
const applyBuf = (dst, layer, buf, mode, opacity) => {
  const src = masked(buf), g = cx(dst);
  g.globalAlpha = opacity; g.globalCompositeOperation = mode === 'erase' ? 'destination-out' : layer.alphaLock ? 'source-atop' : 'source-over';
  g.drawImage(src, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
};

/* live painting state */
V.live = null; // {layer, buf, mode, opacity}
V.liveHook = (l) => {
  if (V.live && V.live.layer === l) {
    let src = V.live.buf;
    if (V.live.tail) { const j = V.scratch(tmpJoin), jg = cx(j); jg.drawImage(V.live.buf, 0, 0); jg.drawImage(V.live.tail, 0, 0); src = j; }
    const t = V.scratch(tmpLive); cx(t).drawImage(l.c, 0, 0); applyBuf(t, l, src, V.live.mode, V.live.opacity); return t;
  }
  if (V.float && V.float.layer === l) { const t = V.scratch(tmpLive), g = cx(t); g.drawImage(l.c, 0, 0); drawFloat(g); return t; }
  return null;
};
const canPaint = () => {
  const l = V.layer();
  if (!l.visible) { V.hud('This layer is hidden'); return false; }
  if (l.locked) { V.hud('This layer is locked'); return false; }
  return true;
};
V.canPaint = canPaint;
const commitLive = (label) => {
  const lv = V.live; if (!lv) return; V.live = null;
  const snap = V.snap(lv.layer); applyBuf(lv.layer.c, lv.layer, lv.buf, lv.mode, lv.opacity);
  V.commitPix(lv.layer, snap, lv.rect || docRect(), label); V.changed();
};
V.brushById = (id) => V.brushes.find(b => b.id === id) || V.brushes[0];
V.curBrush = () => V.brushById(V.toolBrush[V.tool === 'eraser' ? 'eraser' : V.tool === 'smudge' ? 'smudge' : 'brush']);

/* ---------- tools ---------- */
const T = V.tools = {};
const near = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y) < r;

/* paint / erase / smudge */
const painter = (mode) => ({
  cursor: 'none',
  down(p) {
    if (!canPaint()) return false;
    const b = V.curBrush(), l = V.layer();
    this.raw = [p]; this.snapped = null;
    if (mode === 'smudge') {
      this.snap = V.snap(l);
      this.st = new V.Stroke(b, { target: l.c, layerCanvas: l.c, mode: 'smudge', sym: true });
      this.st.add(p.x, p.y, p.p, p.t, p.tilt, p.az);
    } else {
      const buf = V.scratch(tmpBuf);
      const tail = (b.taperEnd > 0 || b.stamp) ? V.scratch(tmpTail) : null;
      V.live = { layer: l, buf, tail, mode, opacity: b.opacity };
      this.st = new V.Stroke(b, { target: buf, tail, color: V.color, mode, sym: true });
      this.st.add(p.x, p.y, p.p, p.t, p.tilt, p.az);
    }
    this.armQS(p); V.req();
  },
  move(p, ev) {
    if (!this.st) return;
    if (this.snapped) { if (this.snapped.kind === 'line') { this.snapped.b = p; this.redrawSnap(); } return; }
    this.raw.push(p);
    this.st.add(p.x, p.y, p.p, p.t, p.tilt, p.az);
    if (Math.hypot(p.x - this.qsAt.x, p.y - this.qsAt.y) > 3 / V.view.zoom + 2) this.armQS(p);
    if (mode === 'smudge') V.changed(); else V.req();
  },
  up(p) {
    clearTimeout(this.qsT);
    if (!this.st) return;
    if (!this.snapped) this.st.finish(p.x, p.y, p.p); else this.st.end();
    if (mode === 'smudge') {
      const l = V.layer();
      if (V.sel.mask) { const keep = mk(V.doc.w, V.doc.h), kg = cx(keep); kg.drawImage(this.snap, 0, 0); kg.globalCompositeOperation = 'destination-out'; kg.drawImage(V.sel.mask, 0, 0); const lg = cx(l.c); lg.globalCompositeOperation = 'destination-in'; lg.drawImage(V.sel.mask, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.drawImage(keep, 0, 0); }
      V.commitPix(l, this.snap, this.st.rect(), 'smudge'); V.changed();
    } else { V.live.tail = null; V.live.rect = this.snapped || this.st.isStamp ? docRect() : this.st.rect(); commitLive(mode === 'erase' ? 'erase' : 'stroke'); }
    this.st = null;
  },
  cancel() { clearTimeout(this.qsT); if (mode === 'smudge' && this.snap) cx(V.layer().c).drawImage(this.snap, 0, 0); V.live = null; this.st = null; V.req(); },
  armQS(p) {
    clearTimeout(this.qsT); this.qsAt = p;
    if (!V.opts.quickShape || mode === 'smudge' || V.curBrush().stamp) return;
    this.qsT = setTimeout(() => this.quickShape(), 600);
  },
  quickShape() {
    const pts = this.raw; if (!this.st || pts.length < 6) return;
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (len * V.view.zoom < 40) return;
    const a = pts[0], z = pts[pts.length - 1], chord = Math.hypot(z.x - a.x, z.y - a.y);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of pts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const avgP = pts.reduce((s, q) => s + q.p, 0) / pts.length;
    if (chord / len > .88) this.snapped = { kind: 'line', a, b: z, p: avgP };
    else if (chord < Math.hypot(x1 - x0, y1 - y0) * .3) this.snapped = { kind: 'ellipse', cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, p: avgP };
    else return;
    this.redrawSnap(); V.hud('QuickShape: ' + this.snapped.kind + (this.snapped.kind === 'line' ? ' — keep dragging to adjust' : ''));
  },
  redrawSnap() {
    const s = this.snapped, b = V.curBrush(), buf = V.live.buf; cx(buf).clearRect(0, 0, buf.width, buf.height);
    V.live.tail = null; this.st = new V.Stroke(Object.assign({}, b, { streamline: 0, taper: 0, taperEnd: 0, stamp: false }), { target: buf, color: V.color, mode, sym: true, raw: true });
    const pts = s.kind === 'line' ? lineP(s.a, s.b) : ellipseP(s.cx, s.cy, s.rx, s.ry);
    for (const q of pts) this.st.add(q.x, q.y, s.p);
    V.req();
  },
});
const lineP = (a, b) => { const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2)), o = []; for (let i = 0; i <= n; i++) o.push({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }); return o; };
const ellipseP = (x, y, rx, ry, rot = 0) => { const n = Math.max(24, Math.ceil(Math.PI * (rx + ry) / 2)), o = [], c = Math.cos(rot), s = Math.sin(rot); for (let i = 0; i <= n + 1; i++) { const t = i / n * 2 * Math.PI, ex = Math.cos(t) * rx, ey = Math.sin(t) * ry; o.push({ x: x + ex * c - ey * s, y: y + ex * s + ey * c }); } return o; };
T.brush = painter('paint'); T.eraser = painter('erase'); T.smudge = painter('smudge');

/* lasso selection & lasso fill (freehand drag, or click points for polygon) */
const polyPath = (pts) => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)); p.closePath(); return p; };
const lassoBase = (onClose) => ({
  cursor: 'crosshair', pts: null, poly: false,
  down(p) {
    if (this.poly && this.pts) {
      if (this.pts.length > 2 && near(p, this.pts[0], 10 / V.view.zoom)) return this.close();
      this.pts.push(p); this.dragFrom = p; V.req(); return;
    }
    this.pts = [p]; this.dragFrom = p; this.poly = false; V.req();
  },
  move(p) { if (!this.pts) return; if (this.poly) { this.hover = p; V.req(); return; } this.pts.push(p); V.req(); },
  hoverMove(p) { if (this.poly) { this.hover = p; V.req(); } },
  up(p) {
    if (!this.pts) return;
    if (!this.poly) { let len = 0; for (let i = 1; i < this.pts.length; i++) len += Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].y - this.pts[i - 1].y); if (len * V.view.zoom < 6) { this.poly = true; this.pts = [this.pts[0]]; V.hud('Polygon lasso: click to add points, click the first point or press Enter to close'); return; } this.close(); }
  },
  dbl() { if (this.poly && this.pts && this.pts.length > 2) this.close(); },
  close() { const pts = this.pts; this.pts = null; this.poly = false; this.hover = null; if (pts.length > 2) onClose(pts); V.req(); },
  cancel() { this.pts = null; this.poly = false; V.req(); },
  key(k) { if (k === 'Enter' && this.pts && this.pts.length > 2) { this.close(); return true; } if (k === 'Escape' && this.pts) { this.cancel(); return true; } },
  overlay(g, m) {
    if (!this.pts) return;
    const pts = this.hover && this.poly ? this.pts.concat([this.hover]) : this.pts;
    g.beginPath(); pts.forEach((q, i) => { const s = V.toScreen(q.x, q.y); i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y); });
    g.lineWidth = 1.5; g.strokeStyle = '#000'; g.setLineDash([]); g.stroke(); g.strokeStyle = '#fff'; g.setLineDash([5, 4]); g.lineDashOffset = -V.antT; g.stroke();
    const s0 = V.toScreen(this.pts[0].x, this.pts[0].y); g.setLineDash([]); g.fillStyle = '#d12f86'; g.beginPath(); g.arc(s0.x, s0.y, 5, 0, 6.283); g.fill();
  },
});
T.lasso = lassoBase((pts) => V.applySelShape(g => g.fill(polyPath(pts)), { pts }));
T.lassofill = lassoBase((pts) => {
  if (!canPaint()) return; const l = V.layer(), snap = V.snap(l), buf = V.scratch(tmpBuf), g = cx(buf);
  g.fillStyle = V.color; g.fill(polyPath(pts));
  applyBuf(l.c, l, buf, V.altDown ? 'erase' : 'paint', V.colorA);
  V.commitPix(l, snap, null, 'lasso fill'); V.changed();
});

/* rectangle / ellipse select */
const boxSel = (kind) => ({
  cursor: 'crosshair',
  down(p) { this.a = p; this.b = p; },
  move(p, ev) { if (!this.a) return; let b = { x: p.x, y: p.y }; if (ev.shiftKey) { const s = Math.max(Math.abs(b.x - this.a.x), Math.abs(b.y - this.a.y)); b = { x: this.a.x + Math.sign(b.x - this.a.x || 1) * s, y: this.a.y + Math.sign(b.y - this.a.y || 1) * s }; } this.b = b; V.req(); },
  up() {
    if (!this.a) return; const r = this.rect(); this.a = null;
    if (r.w < 2 || r.h < 2) { if (V.selMode === 'replace') V.deselect(); return; }
    const before = { mask: V.sel.mask, paths: V.sel.paths };
    if (kind === 'rect') V.applySelShape(g => g.fillRect(r.x, r.y, r.w, r.h), { rect: [r.x, r.y, r.w, r.h] });
    else V.applySelShape(g => { g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 6.283); g.fill(); }, { ell: [r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2] });
    const after = { mask: V.sel.mask, paths: V.sel.paths }; V.pushOp(() => { Object.assign(V.sel, before); V.selChanged(); }, () => { Object.assign(V.sel, after); V.selChanged(); }, 'selection');
  },
  rect() { const a = this.a, b = this.b; return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }; },
  overlay(g, m) { if (!this.a) return; const r = this.rect(); g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.beginPath(); if (kind === 'rect') g.rect(r.x, r.y, r.w, r.h); else g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2 || .1, r.h / 2 || .1, 0, 0, 6.283); g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke(); g.setLineDash([5, 4]); g.strokeStyle = '#fff'; g.stroke(); },
});
T.rect = boxSel('rect'); T.ellipse = boxSel('ellipse');
// wrap lasso so it records undo
{ const orig = T.lasso.close; T.lasso.close = function () { const before = { mask: V.sel.mask, paths: V.sel.paths }; const n = this.pts ? this.pts.length : 0; orig.call(this); if (n > 2) { const after = { mask: V.sel.mask, paths: V.sel.paths }; V.pushOp(() => { Object.assign(V.sel, before); V.selChanged(); }, () => { Object.assign(V.sel, after); V.selChanged(); }, 'selection'); } }; }

/* flood fill core: returns mask canvas of region */
const floodMask = (src, x, y, tol) => {
  const d = V.doc, w = d.w, h = d.h; x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  const data = new Uint32Array(cx(src).getImageData(0, 0, w, h).data.buffer), seed = data[y * w + x];
  const sr = seed & 255, sg = seed >> 8 & 255, sb = seed >> 16 & 255, sa = seed >>> 24, t = tol * 2.55;
  const ok = (v) => Math.abs((v & 255) - sr) <= t && Math.abs((v >> 8 & 255) - sg) <= t && Math.abs((v >> 16 & 255) - sb) <= t && Math.abs((v >>> 24) - sa) <= t;
  const seen = new Uint8Array(w * h), stack = [x, y];
  while (stack.length) {
    const yy = stack.pop(), xx0 = stack.pop(); let xx = xx0, i = yy * w + xx;
    while (xx > 0 && !seen[i - 1] && ok(data[i - 1])) { xx--; i--; }
    let up = false, dn = false;
    while (xx < w && !seen[i] && ok(data[i])) {
      seen[i] = 1;
      if (yy > 0) { const j = i - w; if (!seen[j] && ok(data[j])) { if (!up) { stack.push(xx, yy - 1); up = true; } } else up = false; }
      if (yy < h - 1) { const j = i + w; if (!seen[j] && ok(data[j])) { if (!dn) { stack.push(xx, yy + 1); dn = true; } } else dn = false; }
      xx++; i++;
    }
  }
  const m = mk(w, h), mg = cx(m), im = mg.createImageData(w, h), md = new Uint32Array(im.data.buffer);
  for (let i = 0; i < w * h; i++) if (seen[i] || (tol > 0 && ((i % w > 0 && seen[i - 1]) || (i % w < w - 1 && seen[i + 1]) || (i >= w && seen[i - w]) || (i < w * h - w && seen[i + w])))) md[i] = 0xFFFFFFFF;
  mg.putImageData(im, 0, 0); return m;
};
const sampleSrc = (all) => all ? V.flatten(V.frame(), false) : V.layer().c;
T.fill = {
  cursor: 'crosshair',
  down(p) {
    if (!canPaint()) return; const l = V.layer();
    const m = floodMask(sampleSrc(V.opts.fillSample === 'all'), p.x, p.y, V.opts.fillTol); if (!m) return;
    const g = cx(m); g.globalCompositeOperation = 'source-in'; g.fillStyle = V.color; g.fillRect(0, 0, m.width, m.height);
    const snap = V.snap(l); applyBuf(l.c, l, m, 'paint', V.colorA); V.commitPix(l, snap, null, 'fill'); V.changed();
  },
};
T.wand = {
  cursor: 'crosshair',
  down(p) {
    const m = floodMask(sampleSrc(V.opts.sampleAll), p.x, p.y, V.opts.wandTol); if (!m) return;
    recordSel(() => V.applySelShape(g => g.drawImage(m, 0, 0), null)); V.sel.paths = null;
  },
};

/* gradient */
T.gradient = {
  cursor: 'crosshair',
  down(p) { if (!canPaint()) return false; this.a = p; this.b = p; V.live = { layer: V.layer(), buf: V.scratch(tmpBuf), mode: 'paint', opacity: V.colorA }; this.draw(); },
  move(p) { if (!this.a) return; this.b = p; this.draw(); },
  up() { if (!this.a) return; this.a = null; V.live.rect = null; commitLive('gradient'); },
  cancel() { this.a = null; V.live = null; V.req(); },
  draw() {
    const { a, b } = this, buf = V.live.buf, g = cx(buf), d = V.doc; g.clearRect(0, 0, d.w, d.h);
    const gr = V.opts.gradType === 'radial' ? g.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))) : g.createLinearGradient(a.x, a.y, b.x, b.y);
    const [r, gg, bb] = V.hexToRgb(V.color);
    gr.addColorStop(0, V.color); gr.addColorStop(1, V.opts.gradTo === 'clear' ? `rgba(${r},${gg},${bb},0)` : V.color2);
    g.fillStyle = gr; g.fillRect(0, 0, d.w, d.h); V.req();
  },
  overlay(g) { if (!this.a) return; const a = V.toScreen(this.a.x, this.a.y), b = V.toScreen(this.b.x, this.b.y); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); for (const q of [a, b]) { g.fillStyle = '#d12f86'; g.beginPath(); g.arc(q.x, q.y, 6, 0, 6.283); g.fill(); g.stroke(); } },
};

/* shapes drawn with the current brush */
const shapePts = (kind, a, b, sides) => {
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), cxx = (x0 + x1) / 2, cyy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  if (kind === 'line') return [lineP(a, b)];
  if (kind === 'rect') { const c = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }]; let o = []; for (let i = 0; i < 4; i++) o = o.concat(lineP(c[i], c[i + 1])); return [o]; }
  if (kind === 'ellipse') return [ellipseP(cxx, cyy, rx, ry)];
  const n = Math.max(3, sides | 0), star = kind === 'star', c = []; const k = star ? n * 2 : n;
  for (let i = 0; i <= k; i++) { const t = -Math.PI / 2 + i * 2 * Math.PI / k, rr = star && i % 2 ? .45 : 1; c.push({ x: cxx + Math.cos(t) * rx * rr, y: cyy + Math.sin(t) * ry * rr }); }
  let o = []; for (let i = 0; i < k; i++) o = o.concat(lineP(c[i], c[i + 1])); return [o];
};
T.shape = {
  cursor: 'crosshair',
  down(p) { if (!canPaint()) return false; this.a = p; this.b = p; V.live = { layer: V.layer(), buf: V.scratch(tmpBuf), mode: 'paint', opacity: V.curBrushOpacity() }; },
  move(p, ev) {
    if (!this.a) return; let b = { x: p.x, y: p.y };
    if (ev.shiftKey) { if (V.opts.shape === 'line') { const ang = Math.round(Math.atan2(b.y - this.a.y, b.x - this.a.x) / (Math.PI / 12)) * Math.PI / 12, L = Math.hypot(b.x - this.a.x, b.y - this.a.y); b = { x: this.a.x + Math.cos(ang) * L, y: this.a.y + Math.sin(ang) * L }; } else { const s = Math.max(Math.abs(b.x - this.a.x), Math.abs(b.y - this.a.y)); b = { x: this.a.x + Math.sign(b.x - this.a.x || 1) * s, y: this.a.y + Math.sign(b.y - this.a.y || 1) * s }; } }
    this.b = b; this.draw();
  },
  up() { if (!this.a) return; this.a = null; V.live.rect = null; commitLive('shape'); },
  cancel() { this.a = null; V.live = null; V.req(); },
  draw() {
    const buf = V.live.buf, g = cx(buf), d = V.doc; g.clearRect(0, 0, d.w, d.h);
    const paths = shapePts(V.opts.shape, this.a, this.b, V.opts.shapeSides);
    if (V.opts.shapeFill && V.opts.shape !== 'line') { g.fillStyle = V.color; g.beginPath(); paths[0].forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.fill(); }
    const b = V.brushById(V.toolBrush.brush), st = new V.Stroke(Object.assign({}, b, { streamline: 0, taper: 0, opacity: 1 }), { target: buf, color: V.color, mode: 'paint', sym: true, raw: true });
    for (const path of paths) { st.last = null; st.sm = null; for (const q of path) st.add(q.x, q.y, 1); }
    V.req();
  },
};
V.curBrushOpacity = () => V.brushById(V.toolBrush.brush).opacity;


/* pen: tap for corners, drag for curves; close on the first point; stays editable until applied */
V.opts.penMode = 'fill';
const bez = (a, c1, c2, b, n) => { const o = []; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; o.push({ x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y }); } return o; };
T.pen = {
  cursor: 'crosshair', nodes: [], closed: false, drag: null,
  has() { return this.nodes.length > 0; },
  /* the outline as points in canvas pixels */
  flat() {
    const N = this.nodes; if (!N.length) return [];
    const out = [{ x: N[0].x, y: N[0].y }], segs = this.closed ? N.length : N.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = N[i], b = N[(i + 1) % N.length], c1 = a.hout || a, c2 = b.hin || b;
      const curved = a.hout || b.hin, len = Math.hypot(b.x - a.x, b.y - a.y) + (curved ? Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - b.x, c2.y - b.y) : 0);
      out.push(...bez(a, c1, c2, b, curved ? clamp(Math.ceil(len / 6), 6, 80) : 1));
    }
    if (this.closed) out.pop();
    return out;
  },
  path2d() { const pts = this.flat(), p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)); if (this.closed) p.closePath(); return p; },
  down(p) {
    const r = 11 / V.view.zoom, N = this.nodes;
    for (let i = N.length - 1; i >= 0; i--) { const n = N[i]; for (const h of ['hout', 'hin']) if (n[h] && near(p, n[h], r)) { this.drag = { kind: 'h', n, h }; return; } }
    if (!this.closed && N.length > 2 && near(p, N[0], r)) { this.closed = true; this.drag = { kind: 'close', n: N[0], start: p, moved: false }; V.emit('pen'); V.req(); return; }
    for (const n of N) if (near(p, n, r)) { this.drag = { kind: 'n', n, ox: p.x - n.x, oy: p.y - n.y, start: p }; return; }
    if (this.closed) { V.hud('Shape closed: Apply it, or drag its points and handles'); return false; }
    const n = { x: p.x, y: p.y, hin: null, hout: null }; N.push(n); this.drag = { kind: 'new', n, start: p }; V.emit('pen'); V.req();
  },
  move(p) {
    const d = this.drag; if (!d) return;
    if (d.kind === 'n') { const dx = p.x - d.ox - d.n.x, dy = p.y - d.oy - d.n.y; d.n.x += dx; d.n.y += dy; for (const h of ['hin', 'hout']) if (d.n[h]) { d.n[h].x += dx; d.n[h].y += dy; } }
    else if (d.kind === 'h') { const n = d.n, o = d.h === 'hout' ? 'hin' : 'hout'; n[d.h] = { x: p.x, y: p.y }; if (n[o] && !d.broken) { const L = Math.hypot(n[o].x - n.x, n[o].y - n.y), a = Math.atan2(n.y - p.y, n.x - p.x); n[o] = { x: n.x + Math.cos(a) * L, y: n.y + Math.sin(a) * L }; } }
    else if (d.kind === 'new' || d.kind === 'close') { if (Math.hypot(p.x - d.start.x, p.y - d.start.y) * V.view.zoom < 4) return; const n = d.n; n.hout = { x: p.x, y: p.y }; n.hin = { x: 2 * n.x - p.x, y: 2 * n.y - p.y }; }
    V.req();
  },
  up() { this.drag = null; V.req(); },
  dbl() { if (!this.closed && this.nodes.length > 1) { this.nodes.pop(); V.hud('Open line finished: press Apply'); V.emit('pen'); V.req(); } },
  cancel() { this.nodes = []; this.closed = false; this.drag = null; V.emit('pen'); V.req(); },
  key(k) {
    if (!this.nodes.length) return false;
    if (k === 'Enter') { this.apply(); return true; }
    if (k === 'Escape') { this.cancel(); return true; }
    if (k === 'Backspace' || k === 'Delete') { if (this.closed) this.closed = false; else this.nodes.pop(); V.emit('pen'); V.req(); return true; }
    return false;
  },
  apply() {
    if (this.nodes.length < 2 || !canPaint()) return;
    const mode = V.opts.penMode, fill = (mode === 'fill' || mode === 'both') && this.closed && this.nodes.length > 2, line = mode === 'line' || mode === 'both' || !this.closed;
    const buf = V.scratch(tmpBuf), g = cx(buf), d = V.doc; g.clearRect(0, 0, d.w, d.h);
    if (fill) { g.fillStyle = V.color; g.fill(this.path2d()); }
    if (line) {
      const pts = this.flat(); if (this.closed) pts.push(pts[0]);
      const b = V.brushById(V.toolBrush.brush), st = new V.Stroke(Object.assign({}, b, { streamline: 0, stabilize: 0, motionFilter: 0, opacity: 1 }), { target: buf, color: V.color, mode: 'paint', raw: true });
      let prev = null; for (const q of pts) { if (prev) for (const r of lineP(prev, q).slice(1)) st.add(r.x, r.y, 1); else st.add(q.x, q.y, 1); prev = q; }
      st.end && st.end();
    }
    V.live = { layer: V.layer(), buf, mode: 'paint', opacity: line && !fill ? V.curBrushOpacity() : V.colorA ?? 1 };
    commitLive('pen shape'); this.cancel();
  },
  toSelection() { if (!this.closed || this.nodes.length < 3) { V.hud('Close the shape first'); return; } const p = this.path2d(); recordSel(() => V.applySelShape(g => g.fill(p), { pts: this.flat() })); this.cancel(); },
  to3D(how) { const pts = this.flat(); if (pts.length < 3 || how === 'extrude' && !this.closed) { V.hud(how === 'extrude' ? 'Close the shape first (tap the first point)' : 'Draw at least three points'); return; } this.cancel(); V.make3DFrom(pts, how); },
  overlay(g) {
    const N = this.nodes; if (!N.length) return;
    const pts = this.flat(), S = (q) => V.toScreen(q.x, q.y);
    g.beginPath(); pts.forEach((q, i) => { const s = S(q); i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y); }); if (this.closed) g.closePath();
    if (this.closed && V.opts.penMode !== 'line') { g.fillStyle = V.color; g.globalAlpha = .35; g.fill(); g.globalAlpha = 1; }
    g.setLineDash([]); g.lineWidth = 3; g.strokeStyle = '#000a'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke();
    for (const n of N) {
      const s = S(n);
      for (const h of ['hin', 'hout']) if (n[h]) { const t = S(n[h]); g.strokeStyle = '#d12f86'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(t.x, t.y); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(t.x, t.y, 4.5, 0, 6.283); g.fill(); g.stroke(); }
      g.fillStyle = n === N[0] && !this.closed && N.length > 2 ? '#d12f86' : '#fff'; g.strokeStyle = '#1d1420'; g.lineWidth = 1.5; g.fillRect(s.x - 5, s.y - 5, 10, 10); g.strokeRect(s.x - 5, s.y - 5, 10, 10);
    }
  },
};
V.on('doc', () => T.pen.cancel());

/* text */
T.text = { cursor: 'text', down(p) { if (!canPaint()) return false; V.emit('textAt', p); } };

/* eyedropper */
T.eyedrop = {
  cursor: 'crosshair',
  down(p) { this.flat = V.flatten(V.frame(), true); this.pick(p); },
  move(p) { if (this.flat) this.pick(p); },
  up() { this.flat = null; this.at = null; V.req(); V.emit('colorCommit'); if (V.prevTool && V.tool === 'eyedrop' && V.eyedropTemp) { V.eyedropTemp = false; V.setTool(V.prevTool); } },
  pick(p) { const x = Math.floor(p.x), y = Math.floor(p.y); if (x < 0 || y < 0 || x >= V.doc.w || y >= V.doc.h) return; const d = cx(this.flat).getImageData(x, y, 1, 1).data; V.setColor(V.rgbToHex(d[0], d[1], d[2]), true); this.at = p; V.req(); },
  overlay(g) { if (!this.at) return; const s = V.toScreen(this.at.x, this.at.y); g.lineWidth = 14; g.strokeStyle = V.color; g.beginPath(); g.arc(s.x, s.y - 60, 34, 0, 6.283); g.stroke(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(s.x, s.y - 60, 41, 0, 6.283); g.stroke(); g.beginPath(); g.arc(s.x, s.y - 60, 27, 0, 6.283); g.stroke(); },
};

/* hand */
T.hand = { cursor: 'grab', down(p, ev) { this.s = { x: ev.offsetX, y: ev.offsetY, vx: V.view.x, vy: V.view.y }; }, move(p, ev) { if (!this.s) return; V.view.x = this.s.vx + ev.offsetX - this.s.x; V.view.y = this.s.vy + ev.offsetY - this.s.y; V.req(); }, up() { this.s = null; } };

/* ---------- transform: freeform / uniform / distort / warp / advanced mesh ---------- */
const DEFORM = (m) => m === 'distort' || m === 'warp' || m === 'mesh';
const bern = (t) => { const s = 1 - t; return [s * s * s, 3 * t * s * s, 3 * t * t * s, t * t * t]; };
const affinePt = (f, u, v) => { const c = Math.cos(f.rot), s = Math.sin(f.rot), x = (u - .5) * f.w * f.sx, y = (v - .5) * f.h * f.sy; return { x: f.cx + x * c - y * s, y: f.cy + x * s + y * c }; };
const homography = (q) => {
  const [p0, p1, p2, p3] = q, sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  let a, b, c, d, e, f, g = 0, h = 0;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) { a = p1.x - p0.x; b = p3.x - p0.x; c = p0.x; d = p1.y - p0.y; e = p3.y - p0.y; f = p0.y; }
  else {
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
    a = p1.x - p0.x + g * p1.x; b = p3.x - p0.x + h * p3.x; c = p0.x; d = p1.y - p0.y + g * p1.y; e = p3.y - p0.y + h * p3.y; f = p0.y;
  }
  return (u, v) => { const w = g * u + h * v + 1; return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w }; };
};
const patch = (net) => (u, v) => { const bu = bern(u), bv = bern(v); let x = 0, y = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const w = bu[i] * bv[j], p = net[j * 4 + i]; x += p.x * w; y += p.y * w; } return { x, y }; };
const mapOf = (f) => f.mode === 'distort' ? homography(f.quad) : patch(f.net);

/* draw a source image through a mapping (u,v)->point by splitting it into textured triangles */
const drawMapped = (g, img, map, N, smooth) => {
  const W = img.width, H = img.height, P = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) P.push(map(i / N, j / N));
  g.save(); g.imageSmoothingEnabled = smooth; g.imageSmoothingQuality = 'high';
  const tri = (s0, s1, s2, d0, d1, d2) => {
    const dx1 = s1.x - s0.x, dy1 = s1.y - s0.y, dx2 = s2.x - s0.x, dy2 = s2.y - s0.y, den = dx1 * dy2 - dx2 * dy1; if (!den) return;
    const X1 = d1.x - d0.x, Y1 = d1.y - d0.y, X2 = d2.x - d0.x, Y2 = d2.y - d0.y;
    const a = (X1 * dy2 - X2 * dy1) / den, c = (X2 * dx1 - X1 * dx2) / den, b = (Y1 * dy2 - Y2 * dy1) / den, d = (Y2 * dx1 - Y1 * dx2) / den;
    const e = d0.x - a * s0.x - c * s0.y, f = d0.y - b * s0.x - d * s0.y;
    const mx = (d0.x + d1.x + d2.x) / 3, my = (d0.y + d1.y + d2.y) / 3, grow = (q) => { const vx = q.x - mx, vy = q.y - my, l = Math.hypot(vx, vy) || 1; return { x: q.x + vx / l * .7, y: q.y + vy / l * .7 }; };
    const e0 = grow(d0), e1 = grow(d1), e2 = grow(d2);
    g.save(); g.beginPath(); g.moveTo(e0.x, e0.y); g.lineTo(e1.x, e1.y); g.lineTo(e2.x, e2.y); g.closePath(); g.clip();
    g.transform(a, b, c, d, e, f);
    const x0 = Math.max(0, Math.floor(Math.min(s0.x, s1.x, s2.x)) - 2), y0 = Math.max(0, Math.floor(Math.min(s0.y, s1.y, s2.y)) - 2);
    const x1 = Math.min(W, Math.ceil(Math.max(s0.x, s1.x, s2.x)) + 2), y1 = Math.min(H, Math.ceil(Math.max(s0.y, s1.y, s2.y)) + 2);
    if (x1 > x0 && y1 > y0) g.drawImage(img, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    g.restore();
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const s00 = { x: i / N * W, y: j / N * H }, s10 = { x: (i + 1) / N * W, y: j / N * H }, s01 = { x: i / N * W, y: (j + 1) / N * H }, s11 = { x: (i + 1) / N * W, y: (j + 1) / N * H };
    const k = j * (N + 1) + i, d00 = P[k], d10 = P[k + 1], d01 = P[k + N + 1], d11 = P[k + N + 2];
    tri(s00, s10, s11, d00, d10, d11); tri(s00, s11, s01, d00, d11, d01);
  }
  g.restore();
};
/* if a distort/warp is really just a plain move/scale/rotate/skew, draw it in one step */
const affineOf = (f) => {
  const map = mapOf(f), o = map(0, 0), a = map(1, 0), c = map(0, 1);
  const ok = (u, v) => { const q = map(u, v), x = o.x + (a.x - o.x) * u + (c.x - o.x) * v, y = o.y + (a.y - o.y) * u + (c.y - o.y) * v; return Math.abs(q.x - x) < .35 && Math.abs(q.y - y) < .35; };
  for (const [u, v] of [[1, 1], [.5, .5], [1 / 3, 2 / 3], [2 / 3, 1 / 3], [0, .5], [.5, 0], [1, .5], [.5, 1]]) if (!ok(u, v)) return null;
  return [o, a, c];
};
/* exact, seamless warp: every output pixel looks up its source pixel (bilinear), so no triangle seams */
const rasterMapped = (g, img, map, N, smooth) => {
  const W0 = img.width, H0 = img.height, pad = 2, W = W0 + pad * 2, H = H0 + pad * 2;
  const s = cx(img).getImageData(0, 0, W0, H0).data;
  // source with a transparent rim so the outer edge is anti-aliased
  const pm = (u, v) => map((u * W - pad) / W0, (v * H - pad) / H0);
  const P = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) P.push(pm(i / N, j / N));
  const cw = g.canvas.width, ch = g.canvas.height;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of P) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
  const ox = Math.max(0, Math.floor(x0)), oy = Math.max(0, Math.floor(y0)), ow = Math.min(cw, Math.ceil(x1) + 1) - ox, oh = Math.min(ch, Math.ceil(y1) + 1) - oy;
  if (ow <= 0 || oh <= 0) return;
  const out = new ImageData(ow, oh), od = out.data;
  const px = (x, y) => (x < pad || y < pad || x >= W0 + pad || y >= H0 + pad) ? -1 : ((y - pad) * W0 + (x - pad)) * 4;
  const write = (o, sx, sy) => {
    if (!smooth) { const k = px(Math.floor(sx), Math.floor(sy)); if (k >= 0) { od[o] = s[k]; od[o + 1] = s[k + 1]; od[o + 2] = s[k + 2]; od[o + 3] = s[k + 3]; } return; }
    sx -= .5; sy -= .5; const xi = Math.floor(sx), yi = Math.floor(sy), fx = sx - xi, fy = sy - yi;
    let r = 0, gg = 0, b = 0, a = 0;
    const acc = (k, w) => { if (k < 0 || w <= 0) return; const al = s[k + 3] * w; r += s[k] * al; gg += s[k + 1] * al; b += s[k + 2] * al; a += al; };
    acc(px(xi, yi), (1 - fx) * (1 - fy)); acc(px(xi + 1, yi), fx * (1 - fy)); acc(px(xi, yi + 1), (1 - fx) * fy); acc(px(xi + 1, yi + 1), fx * fy);
    if (a > 0) { od[o] = r / a; od[o + 1] = gg / a; od[o + 2] = b / a; od[o + 3] = a; }
  };
  const tri = (s0, s1, s2, d0, d1, d2) => {
    // inverse mapping: destination -> source
    const dx1 = d1.x - d0.x, dy1 = d1.y - d0.y, dx2 = d2.x - d0.x, dy2 = d2.y - d0.y, den = dx1 * dy2 - dx2 * dy1; if (Math.abs(den) < 1e-9) return;
    const X1 = s1.x - s0.x, Y1 = s1.y - s0.y, X2 = s2.x - s0.x, Y2 = s2.y - s0.y;
    const a = (X1 * dy2 - X2 * dy1) / den, c = (X2 * dx1 - X1 * dx2) / den, b = (Y1 * dy2 - Y2 * dy1) / den, d = (Y2 * dx1 - Y1 * dx2) / den;
    const e = s0.x - a * d0.x - c * d0.y, f = s0.y - b * d0.x - d * d0.y, sg = den > 0 ? 1 : -1, eps = -1e-7 * Math.abs(den);
    const tx0 = Math.max(ox, Math.floor(Math.min(d0.x, d1.x, d2.x))), tx1 = Math.min(ox + ow - 1, Math.ceil(Math.max(d0.x, d1.x, d2.x)));
    const ty0 = Math.max(oy, Math.floor(Math.min(d0.y, d1.y, d2.y))), ty1 = Math.min(oy + oh - 1, Math.ceil(Math.max(d0.y, d1.y, d2.y)));
    for (let y = ty0; y <= ty1; y++) {
      const cy = y + .5;
      for (let x = tx0; x <= tx1; x++) {
        const cxp = x + .5;
        const w0 = ((d2.x - d1.x) * (cy - d1.y) - (d2.y - d1.y) * (cxp - d1.x)) * sg, w1 = ((d0.x - d2.x) * (cy - d2.y) - (d0.y - d2.y) * (cxp - d2.x)) * sg, w2 = ((d1.x - d0.x) * (cy - d0.y) - (d1.y - d0.y) * (cxp - d0.x)) * sg;
        if (w0 < eps || w1 < eps || w2 < eps) continue;
        write(((y - oy) * ow + (x - ox)) * 4, a * cxp + c * cy + e, b * cxp + d * cy + f);
      }
    }
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const S = (ii, jj) => ({ x: ii / N * W, y: jj / N * H }), k = j * (N + 1) + i;
    tri(S(i, j), S(i + 1, j), S(i + 1, j + 1), P[k], P[k + 1], P[k + N + 2]);
    tri(S(i, j), S(i + 1, j + 1), S(i, j + 1), P[k], P[k + N + 2], P[k + N + 1]);
  }
  const t = mk(ow, oh); cx(t).putImageData(out, 0, 0); g.drawImage(t, ox, oy);
};
function drawFloat(g, f = V.float, src = f.c, final = false) {
  if (DEFORM(f.mode)) {
    const af = affineOf(f);
    if (af) { const [o, a, c] = af; g.save(); g.transform((a.x - o.x) / src.width, (a.y - o.y) / src.width, (c.x - o.x) / src.height, (c.y - o.y) / src.height, o.x, o.y); g.imageSmoothingEnabled = f.smooth; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0); g.restore(); return; }
    if (final) rasterMapped(g, src, mapOf(f), 48, f.smooth);
    else drawMapped(g, src, mapOf(f), V.tools.move.st ? 14 : 24, f.smooth);
    return;
  }
  g.save(); g.translate(f.cx, f.cy); g.rotate(f.rot); g.scale(f.sx, f.sy); g.imageSmoothingEnabled = f.smooth; g.imageSmoothingQuality = 'high'; g.drawImage(src, -f.w / 2, -f.h / 2); g.restore();
}
const contentBox = (c) => {
  const w = c.width, h = c.height, d = new Uint32Array(cx(c).getImageData(0, 0, w, h).data.buffer);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) if (d[r + x] >>> 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
};
const crop = (src, b) => { const c = mk(b.w, b.h); cx(c).drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); return c; };
V.lift = () => {
  if (V.float) return true;
  if (!canPaint()) return false;
  const l = V.layer(), snap = V.snap(l), src = masked(l.c), box = contentBox(src);
  if (!box) { V.hud('Nothing to transform on this layer'); return false; }
  const c = crop(src, box), m = V.sel.mask ? crop(V.sel.mask, box) : null;
  const g = cx(l.c); if (V.sel.mask) { g.globalCompositeOperation = 'destination-out'; g.drawImage(V.sel.mask, 0, 0); g.globalCompositeOperation = 'source-over'; } else g.clearRect(0, 0, l.c.width, l.c.height);
  const base = { c, m, w: box.w, h: box.h, cx: box.x + box.w / 2, cy: box.y + box.h / 2, sx: 1, sy: 1, rot: 0 };
  V.float = Object.assign({ layer: l, snap, mode: V.xformMode || 'uniform', smooth: true, init: Object.assign({}, base), quad: null, net: null }, base);
  if (DEFORM(V.float.mode)) toDeform(V.float, V.float.mode);
  document.getElementById('xform').classList.remove('hide'); V.emit('xform'); V.req(); return true;
};
/* render the current deformation into plain pixels so it can continue as an ordinary box */
const bake = (f) => {
  const d = V.doc, t = mk(d.w, d.h); drawFloat(cx(t), f, f.c, true);
  const box = contentBox(t); if (!box) return;
  let m = null; if (f.m) { const tm = mk(d.w, d.h); drawFloat(cx(tm), f, f.m, true); m = crop(tm, box); }
  Object.assign(f, { c: crop(t, box), m, w: box.w, h: box.h, cx: box.x + box.w / 2, cy: box.y + box.h / 2, sx: 1, sy: 1, rot: 0, quad: null, net: null });
};
const toDeform = (f, mode) => {
  if (mode === 'distort') { if (f.mode === 'warp' || f.mode === 'mesh') { bake(f); } if (!f.quad || !DEFORM(f.mode)) f.quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => affinePt(f, u, v)); }
  else { const map = f.mode === 'distort' && f.quad ? homography(f.quad) : DEFORM(f.mode) && f.net ? null : (u, v) => affinePt(f, u, v); if (map) { f.net = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) f.net.push(map(i / 3, j / 3)); } }
  f.mode = mode;
};
V.setXformMode = (mode) => {
  V.xformMode = mode; const f = V.float; if (!f) { V.emit('xform'); return; }
  if (DEFORM(mode)) toDeform(f, mode);
  else { if (DEFORM(f.mode)) bake(f); f.mode = mode; }
  V.emit('xform'); V.req();
};
V.applyFloat = () => {
  const f = V.float; if (!f) return; V.float = null;
  drawFloat(cx(f.layer.c), f, f.c, true);
  const selBefore = { mask: V.sel.mask, paths: V.sel.paths };
  if (f.m) { const d = V.doc, m = mk(d.w, d.h); drawFloat(cx(m), f, f.m, true); V.sel.mask = m; V.sel.paths = null; V.selChanged(); }
  const selAfter = { mask: V.sel.mask, paths: V.sel.paths };
  const d = V.doc, before = cx(f.snap).getImageData(0, 0, d.w, d.h), after = cx(f.layer.c).getImageData(0, 0, d.w, d.h), layer = f.layer;
  V.pushOp(() => { cx(layer.c).putImageData(before, 0, 0); Object.assign(V.sel, selBefore); V.selChanged(); }, () => { cx(layer.c).putImageData(after, 0, 0); Object.assign(V.sel, selAfter); V.selChanged(); }, 'transform');
  document.getElementById('xform').classList.add('hide'); V.changed();
};
V.cancelFloat = () => { const f = V.float; if (!f) return; V.float = null; const g = cx(f.layer.c); g.clearRect(0, 0, f.layer.c.width, f.layer.c.height); g.drawImage(f.snap, 0, 0); document.getElementById('xform').classList.add('hide'); V.changed(); };
V.on('cancelFloat', V.cancelFloat);
const corners = () => { const f = V.float; return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => affinePt(f, u, v)); };
const rotHandle = () => { const f = V.float, c = Math.cos(f.rot), s = Math.sin(f.rot), y = -Math.abs(f.h / 2 * f.sy) - 30 / V.view.zoom; return { x: f.cx - y * s, y: f.cy + y * c }; };
const outline = (f) => { const map = mapOf(f), o = []; const n = 24; for (let i = 0; i < n; i++) o.push(map(i / n, 0)); for (let i = 0; i < n; i++) o.push(map(1, i / n)); for (let i = n; i > 0; i--) o.push(map(i / n, 1)); for (let i = n; i > 0; i--) o.push(map(0, i / n)); return o; };
const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
/* find surface coordinates (u,v) under a point */
const findUV = (f, p) => { const map = mapOf(f); let best = null, bd = 1e18; const n = 30; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const q = map(i / n, j / n), dd = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (dd < bd) { bd = dd; best = { u: i / n, v: j / n }; } } return best; };
const moveAll = (pts0, dx, dy) => pts0.map(q => ({ x: q.x + dx, y: q.y + dy }));
const xformPts = (f, fn) => { if (f.mode === 'distort') f.quad = f.quad.map(fn); else f.net = f.net.map(fn); };
T.move = {
  cursor: 'move',
  down(p, ev) {
    if (!V.float && !V.lift()) return false;
    const f = V.float, hr = 12 / V.view.zoom;
    this.st = { p, f: Object.assign({}, f), quad: f.quad && f.quad.map(q => ({ ...q })), net: f.net && f.net.map(q => ({ ...q })) };
    const s = this.st;
    if (f.mode === 'distort') {
      const k = f.quad.findIndex(q => near(p, q, hr)); if (k >= 0) { s.mode = 'pt'; s.k = k; return; }
      s.mode = inPoly(p, f.quad) ? 'moveAll' : 'none'; return;
    }
    if (f.mode === 'warp' || f.mode === 'mesh') {
      const idx = f.mode === 'mesh' ? [...Array(16).keys()] : [0, 3, 12, 15], k = idx.find(i => near(p, f.net[i], hr));
      if (k !== undefined) { s.mode = 'pt'; s.k = k; return; }
      if (inPoly(p, outline(f))) { const uv = findUV(f, p), bu = bern(uv.u), bv = bern(uv.v), w = []; let S = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = bu[i] * bv[j]; w.push(x); S += x * x; } s.mode = 'warp'; s.w = w.map(x => x / S); return; }
      s.mode = 'moveAll'; return;
    }
    const ch = corners().findIndex(q => near(p, q, hr));
    const c = Math.cos(-f.rot), sn = Math.sin(-f.rot), lx = (p.x - f.cx) * c - (p.y - f.cy) * sn, ly = (p.x - f.cx) * sn + (p.y - f.cy) * c;
    if (ch >= 0) s.mode = 'scale';
    else if (near(p, rotHandle(), hr * 1.4)) s.mode = 'rot';
    else if (Math.abs(lx) <= Math.abs(f.w / 2 * f.sx) && Math.abs(ly) <= Math.abs(f.h / 2 * f.sy)) s.mode = 'move';
    else s.mode = 'rot';
  },
  move(p, ev) {
    const s = this.st; if (!s || !V.float) return; const f = V.float, o = s.f, dx = p.x - s.p.x, dy = p.y - s.p.y;
    if (s.mode === 'pt') { const src = f.mode === 'distort' ? s.quad : s.net, dst = f.mode === 'distort' ? f.quad : f.net; dst[s.k] = { x: src[s.k].x + dx, y: src[s.k].y + dy }; }
    else if (s.mode === 'warp') f.net = s.net.map((q, i) => ({ x: q.x + dx * s.w[i], y: q.y + dy * s.w[i] }));
    else if (s.mode === 'moveAll') { if (f.mode === 'distort') f.quad = moveAll(s.quad, dx, dy); else f.net = moveAll(s.net, dx, dy); }
    else if (s.mode === 'move') { f.cx = o.cx + dx; f.cy = o.cy + dy; }
    else if (s.mode === 'rot') { f.rot = o.rot + Math.atan2(p.y - o.cy, p.x - o.cx) - Math.atan2(s.p.y - o.cy, s.p.x - o.cx); if (ev.shiftKey) f.rot = Math.round(f.rot / (Math.PI / 12)) * Math.PI / 12; }
    else if (s.mode === 'scale') {
      const c = Math.cos(-o.rot), sn = Math.sin(-o.rot);
      const lx = (p.x - o.cx) * c - (p.y - o.cy) * sn, ly = (p.x - o.cx) * sn + (p.y - o.cy) * c;
      const l0x = (s.p.x - o.cx) * c - (s.p.y - o.cy) * sn, l0y = (s.p.x - o.cx) * sn + (s.p.y - o.cy) * c;
      const free = (f.mode === 'freeform') !== !!ev.shiftKey;
      if (free) { f.sx = o.sx * (lx / (l0x || 1)); f.sy = o.sy * (ly / (l0y || 1)); }
      else { const k = Math.hypot(lx, ly) / (Math.hypot(l0x, l0y) || 1); f.sx = o.sx * k; f.sy = o.sy * k; }
    }
    V.req();
  },
  up() { this.st = null; V.req(); },
  key(k, ev) {
    if (!V.float) return; const step = ev.shiftKey ? 10 : 1, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    if (mv) { const f = V.float; if (DEFORM(f.mode)) xformPts(f, q => ({ x: q.x + mv[0], y: q.y + mv[1] })); else { f.cx += mv[0]; f.cy += mv[1]; } V.req(); return true; }
    if (k === 'Enter') { V.applyFloat(); return true; } if (k === 'Escape') { V.cancelFloat(); return true; }
  },
  overlay(g) {
    const f = V.float; if (!f) return; const S = (q) => V.toScreen(q.x, q.y);
    const dot = (q, col = '#fff') => { g.fillStyle = col; g.beginPath(); g.arc(q.x, q.y, 6.5, 0, 6.283); g.fill(); g.lineWidth = 2; g.strokeStyle = '#3b82f6'; g.stroke(); };
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.85)';
    if (f.mode === 'distort') { const cs = f.quad.map(S); g.beginPath(); cs.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); g.stroke(); cs.forEach(q => dot(q)); return; }
    if (f.mode === 'warp' || f.mode === 'mesh') {
      const map = patch(f.net), n = 28;
      for (let k = 0; k <= 3; k++) { g.beginPath(); for (let i = 0; i <= n; i++) { const q = S(map(i / n, k / 3)); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); } g.stroke(); g.beginPath(); for (let i = 0; i <= n; i++) { const q = S(map(k / 3, i / n)); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); } g.stroke(); }
      (f.mode === 'mesh' ? f.net : [f.net[0], f.net[3], f.net[12], f.net[15]]).forEach(q => dot(S(q)));
      return;
    }
    const cs = corners().map(S), r = S(rotHandle());
    g.beginPath(); cs.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); g.stroke();
    const top = { x: (cs[0].x + cs[1].x) / 2, y: (cs[0].y + cs[1].y) / 2 }; g.beginPath(); g.moveTo(top.x, top.y); g.lineTo(r.x, r.y); g.stroke();
    cs.forEach(q => dot(q)); dot(r, '#45c09a');
  },
};
V.xformAction = (a) => {
  const f = V.float; if (!f) return;
  if (a === 'apply') return V.applyFloat(); if (a === 'cancel') return V.cancelFloat();
  if (a === 'smooth') { f.smooth = !f.smooth; V.emit('xform'); V.req(); return; }
  if (a === 'reset') { const mode = f.mode; Object.assign(f, f.init, { quad: null, net: null, mode: 'uniform' }); if (DEFORM(mode)) toDeform(f, mode); else f.mode = mode; V.req(); return; }
  if (a === 'mesh') return V.setXformMode(f.mode === 'mesh' ? 'warp' : 'mesh');
  if (DEFORM(f.mode)) {
    if (a === 'fit') { bake(f); const mode = f.mode; f.mode = 'uniform'; const d = V.doc, k = Math.min(d.w / f.w, d.h / f.h); Object.assign(f, { sx: k, sy: k, cx: d.w / 2, cy: d.h / 2 }); toDeform(f, mode); V.req(); return; }
    const pts = f.mode === 'distort' ? f.quad : f.net, mx = pts.reduce((s, q) => s + q.x, 0) / pts.length, my = pts.reduce((s, q) => s + q.y, 0) / pts.length;
    const r = Math.PI / 4, c = Math.cos(r), s = Math.sin(r);
    const fn = a === 'fliph' ? (q) => ({ x: 2 * mx - q.x, y: q.y }) : a === 'flipv' ? (q) => ({ x: q.x, y: 2 * my - q.y }) : (q) => ({ x: mx + (q.x - mx) * c - (q.y - my) * s, y: my + (q.x - mx) * s + (q.y - my) * c });
    xformPts(f, fn); V.req(); return;
  }
  if (a === 'fliph') f.sx *= -1; else if (a === 'flipv') f.sy *= -1; else if (a === 'rot') f.rot += Math.PI / 4;
  else if (a === 'fit') { const d = V.doc, k = Math.min(d.w / f.w, d.h / f.h); f.sx = Math.sign(f.sx) * k; f.sy = Math.sign(f.sy) * k; f.rot = 0; f.cx = d.w / 2; f.cy = d.h / 2; }
  V.req();
};

/* ---------- tool switching ---------- */
V.setTool = (t) => {
  if (V.tool === t) { V.emit('tool'); return; }
  const prev = T[V.tool]; prev?.cancel && (prev.pts || prev.a) && prev.cancel();
  if (V.float && t !== 'move') V.applyFloat();
  V.prevTool = V.tool; V.tool = t;
  stage.style.cursor = T[t].cursor || 'crosshair';
  if (t === 'move') V.lift();
  V.emit('tool'); V.req();
};

/* ---------- pointer input ---------- */
const ptrs = new Map(); let gesture = null, active = null, spaceDown = false, panS = null, lastTap = 0;
V.altDown = false;
let srect = null;
const sp = (e) => ({ x: e.clientX - srect.left, y: e.clientY - srect.top });
const docPt = (e) => {
  if (!srect) srect = stage.getBoundingClientRect(); const p = V.toDoc(e.clientX - srect.left, e.clientY - srect.top);
  let pr = e.pressure; if (e.pointerType === 'mouse' || !pr) pr = e.buttons || e.type === 'pointerup' ? 1 : .5; if (e.pointerType === 'touch' && pr === .5) pr = 1;
  let tilt = 0, az = 0;
  if (e.pointerType === 'pen') {
    if (e.altitudeAngle > 0 && e.altitudeAngle < Math.PI / 2 - 1e-3) { tilt = 1 - e.altitudeAngle / (Math.PI / 2); az = e.azimuthAngle || 0; }
    else if (e.tiltX || e.tiltY) { tilt = Math.min(1, Math.hypot(e.tiltX, e.tiltY) / 90); az = Math.atan2(Math.tan(e.tiltY * Math.PI / 180), Math.tan(e.tiltX * Math.PI / 180)); }
    az = (V.view.flip ? Math.PI - az : az) - V.view.rot;
  }
  return { x: p.x, y: p.y, p: pr, t: e.timeStamp, tilt, az };
};
V.hover = null;
const toolFor = (e) => { if (V.altDown && ['brush', 'eraser', 'smudge', 'fill', 'gradient', 'shape'].includes(V.tool)) return T.eyedrop; if (e.pointerType === 'pen' && (e.buttons & 32)) return T.eraser; return T[V.tool]; };
const touches = () => [...ptrs.values()].filter(q => q.type === 'touch');
let touchPan = null, holdT = null, penSeen = false;
const startGesture = () => { const ts = touches(); gesture = { start: ts.map(p => ({ ...p })), view: { ...V.view }, n: ts.length, t: performance.now(), moved: false }; };
stage.addEventListener('pointerdown', (e) => {
  srect = stage.getBoundingClientRect();
  const touch = e.pointerType === 'touch';
  if (e.pointerType === 'pen' && !penSeen) {
    penSeen = true;
    if (!V.prefs.pencilAsked) { V.prefs.pencilAsked = true; V.prefs.pencilOnly = true; V.emit('prefs'); V.hud('Pencil detected: fingers now pan, zoom and undo (change in Settings)'); }
  }
  if (touch && active && active.pen) return; // palm rejection while the pen is drawing
  try { stage.setPointerCapture(e.pointerId); } catch { } const s0 = sp(e); ptrs.set(e.pointerId, { x: s0.x, y: s0.y, t: performance.now(), type: e.pointerType });
  if (touch && touches().length >= 2) { // gesture: cancel any finger stroke or pan that just began
    if (active && !active.pen) { active.tool.cancel ? active.tool.cancel() : active.tool.up?.(docPt(e), e); active = null; }
    clearTimeout(holdT); if (touchPan?.picking) T.eyedrop.up(); touchPan = null; startGesture(); return;
  }
  if (touch && V.prefs.pencilOnly) {
    touchPan = { x: s0.x, y: s0.y, vx: V.view.x, vy: V.view.y, moved: false };
    if (V.prefs.touchHold) { clearTimeout(holdT); holdT = setTimeout(() => { if (touchPan && !touchPan.moved && touches().length === 1) { touchPan.picking = true; T.eyedrop.down(docPt(e)); } }, 450); }
    return;
  }
  if (e.button === 1 || spaceDown || (e.button === 0 && e.ctrlKey && e.shiftKey)) { panS = { x: s0.x, y: s0.y, vx: V.view.x, vy: V.view.y }; stage.style.cursor = 'grabbing'; return; }
  if (e.button === 2) { if (V.prefs.rightPan) { panS = { x: s0.x, y: s0.y, vx: V.view.x, vy: V.view.y }; stage.style.cursor = 'grabbing'; } return; }
  const tool = toolFor(e); const p = docPt(e);
  if (e.detail === 2 && tool.dbl) { tool.dbl(); return; }
  if (tool.down(p, e) === false) return;
  active = { tool, t0: performance.now(), pen: e.pointerType === 'pen', id: e.pointerId };
});
stage.addEventListener('pointermove', (e) => {
  if (!srect) srect = stage.getBoundingClientRect();
  const s0 = sp(e);
  if (ptrs.has(e.pointerId)) { const q = ptrs.get(e.pointerId); q.x = s0.x; q.y = s0.y; }
  V.hover = { x: s0.x, y: s0.y, type: e.pointerType };
  if (e.pointerType === 'touch') {
    if (!ptrs.has(e.pointerId)) return;
    if (gesture) { doGesture(); return; }
    if (touchPan) {
      if (touchPan.picking) { T.eyedrop.move(docPt(e)); return; }
      if (Math.hypot(s0.x - touchPan.x, s0.y - touchPan.y) > 8) { touchPan.moved = true; clearTimeout(holdT); }
      if (touchPan.moved) { V.view.x = touchPan.vx + s0.x - touchPan.x; V.view.y = touchPan.vy + s0.y - touchPan.y; V.req(); }
      return;
    }
  }
  if (panS) { V.view.x = panS.vx + s0.x - panS.x; V.view.y = panS.vy + s0.y - panS.y; V.req(); return; }
  if (!active) { T[V.tool].hoverMove?.(docPt(e)); V.req(); return; }
  if (active.id !== undefined && e.pointerId !== active.id) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ce of (evs.length ? evs : [e])) active.tool.move?.(docPt(ce), ce);
});
const endPtr = (e) => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (e.pointerType === 'touch') {
    if (gesture) {
      if (touches().length === 0) { const dt = performance.now() - gesture.t; if (!gesture.moved && dt < 300 && e.type !== 'pointercancel') { if (gesture.n === 2) V.undo(); else if (gesture.n >= 3) V.redo(); } gesture = null; }
      return;
    }
    if (touchPan) { clearTimeout(holdT); if (touchPan.picking) T.eyedrop.up(); touchPan = null; return; }
  }
  if (panS) { panS = null; stage.style.cursor = spaceDown ? 'grab' : (T[V.tool].cursor || 'crosshair'); return; }
  if (active && (active.id === undefined || active.id === e.pointerId)) { const a = active; active = null; a.tool.up?.(docPt(e), e); }
};
stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
stage.addEventListener('pointerleave', () => { V.hover = null; V.req(); });
stage.addEventListener('contextmenu', e => e.preventDefault());
function doGesture() {
  const pts = touches(); if (pts.length < 2) return; const s = gesture.start; if (s.length < 2) return;
  const a0 = s[0], b0 = s[1], a1 = pts[0], b1 = pts[1];
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1, d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const r0 = Math.atan2(b0.y - a0.y, b0.x - a0.x), r1 = Math.atan2(b1.y - a1.y, b1.x - a1.x);
  if (Math.hypot(m1.x - m0.x, m1.y - m0.y) > 8 || Math.abs(d1 - d0) > 8) gesture.moved = true;
  const v0 = gesture.view, k = d1 / d0, dr = r1 - r0;
  // transform: keep doc point under m0 under m1
  Object.assign(V.view, v0); const dp = V.toDoc(m0.x, m0.y);
  V.view.zoom = clamp(v0.zoom * k, .02, 64); V.view.rot = v0.rot + dr;
  const sp = V.toScreen(dp.x, dp.y); V.view.x += m1.x - sp.x; V.view.y += m1.y - sp.y;
  V.req(); V.emit('view');
}
V.zoomAt = (sx, sy, k) => { const dp = V.toDoc(sx, sy); V.view.zoom = clamp(V.view.zoom * k, .02, 64); const sp = V.toScreen(dp.x, dp.y); V.view.x += sx - sp.x; V.view.y += sy - sp.y; V.req(); V.hud(Math.round(V.view.zoom * 100) + '%'); };
V.rotateView = (deg) => { const r = stage.getBoundingClientRect(), dp = V.toDoc(r.width / 2, r.height / 2); V.view.rot += deg * Math.PI / 180; const sp = V.toScreen(dp.x, dp.y); V.view.x += r.width / 2 - sp.x; V.view.y += r.height / 2 - sp.y; V.req(); };
V.flipView = () => { const r = stage.getBoundingClientRect(), dp = V.toDoc(r.width / 2, r.height / 2); V.view.flip = !V.view.flip; const sp = V.toScreen(dp.x, dp.y); V.view.x += r.width / 2 - sp.x; V.view.y += r.height / 2 - sp.y; V.req(); V.hud(V.view.flip ? 'View flipped' : 'View normal'); };
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.altKey) { V.rotateView(e.deltaY > 0 ? 5 : -5); return; }
  if (e.shiftKey && !e.ctrlKey) { V.view.x -= e.deltaY; V.req(); return; }
  V.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)));
}, { passive: false });
window.addEventListener('keydown', (e) => { if (e.key === ' ' && !e.repeat && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { spaceDown = true; stage.style.cursor = 'grab'; e.preventDefault(); } if (e.key === 'Alt') { V.altDown = true; e.preventDefault(); } });
window.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; stage.style.cursor = T[V.tool].cursor || 'crosshair'; } if (e.key === 'Alt') V.altDown = false; });
window.addEventListener('blur', () => { spaceDown = false; V.altDown = false; });

/* ---------- overlays ---------- */
V.antT = 0; setInterval(() => { if (V.sel.mask || T[V.tool].pts) { V.antT = (V.antT + 1) % 9; V.req(); } }, 120);
V.overlays.push((g, m) => { // guides
  const o = V.opts, d = V.doc; if (o.guide === 'off') return;
  g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.beginPath(); g.rect(0, 0, d.w, d.h); g.clip(); g.lineWidth = 1 / V.view.zoom; g.strokeStyle = 'rgba(80,160,255,.55)'; g.beginPath();
  const s = o.guideSize;
  if (o.guide === 'grid') { for (let x = s; x < d.w; x += s) { g.moveTo(x, 0); g.lineTo(x, d.h); } for (let y = s; y < d.h; y += s) { g.moveTo(0, y); g.lineTo(d.w, y); } }
  else if (o.guide === 'iso') { const t = Math.tan(Math.PI / 6), span = d.w * t + d.h; for (let c = -span; c < span + d.h; c += s) { g.moveTo(0, c); g.lineTo(d.w, c + d.w * t); g.moveTo(0, c); g.lineTo(d.w, c - d.w * t); } for (let x = s; x < d.w; x += s * 2) { g.moveTo(x, 0); g.lineTo(x, d.h); } }
  else if (o.guide === 'p1' || o.guide === 'p2') { const vps = o.guide === 'p1' ? [[d.w / 2, d.h / 2]] : [[-d.w * .15, d.h * .45], [d.w * 1.15, d.h * .45]]; for (const [vx, vy] of vps) for (let i = 0; i < 48; i++) { const a = i / 48 * 2 * Math.PI; g.moveTo(vx, vy); g.lineTo(vx + Math.cos(a) * d.w * 3, vy + Math.sin(a) * d.w * 3); } g.moveTo(-d.w, vps[0][1]); g.lineTo(d.w * 2, vps[0][1]); }
  g.stroke();
});
V.overlays.push((g, m) => { // symmetry
  const s = V.sym, d = V.doc; if (s.mode === 'off') return;
  const cxx = s.cx ?? d.w / 2, cyy = s.cy ?? d.h / 2; g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.lineWidth = 1.5 / V.view.zoom; g.strokeStyle = 'rgba(69,192,154,.9)'; g.setLineDash([8 / V.view.zoom, 6 / V.view.zoom]); g.beginPath();
  if (s.mode === 'v' || s.mode === 'quad') { g.moveTo(cxx, 0); g.lineTo(cxx, d.h); }
  if (s.mode === 'h' || s.mode === 'quad') { g.moveTo(0, cyy); g.lineTo(d.w, cyy); }
  if (s.mode === 'radial' || s.mode === 'kaleido') { const n = s.n * (s.mode === 'kaleido' ? 2 : 1), R = Math.hypot(d.w, d.h); for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / n; g.moveTo(cxx, cyy); g.lineTo(cxx + Math.cos(a) * R, cyy + Math.sin(a) * R); } }
  g.stroke();
});
V.overlays.push((g, m) => { // selection
  const s = V.sel; if (!s.mask) return;
  g.save(); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); if (s.ov && !V.float) g.drawImage(s.ov, 0, 0); g.restore();
  if (!s.paths || V.float) return;
  g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  g.beginPath();
  for (const p of s.paths) { if (!p) continue; if (p.pts) { p.pts.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); } else if (p.rect) { g.rect(...p.rect); } else if (p.ell) { g.moveTo(p.ell[0] + p.ell[2], p.ell[1]); g.ellipse(p.ell[0], p.ell[1], p.ell[2], p.ell[3], 0, 0, 6.283); } }
  g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); g.lineWidth = 1.2; g.strokeStyle = '#000'; g.stroke(); g.setLineDash([5, 4]); g.lineDashOffset = -V.antT; g.strokeStyle = '#fff'; g.stroke();
});
V.overlays.push((g, m) => { const t = T[V.tool]; t.overlay && t.overlay(g, m); if (V.altDown) T.eyedrop.overlay(g, m); });
V.overlays.push((g) => { // brush cursor
  const h = V.hover; if (!h || h.type === 'touch' || !['brush', 'eraser', 'smudge'].includes(V.tool) || V.altDown) return;
  const b = V.curBrush(), r = Math.max(1.5, b.size * V.view.zoom / 2);
  g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.arc(h.x, h.y, r, 0, 6.283); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(h.x, h.y, r + 1, 0, 6.283); g.stroke();
  g.fillStyle = '#fff'; g.fillRect(h.x - .5, h.y - .5, 1.5, 1.5);
});
}
