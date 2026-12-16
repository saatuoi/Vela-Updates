/* Vela core: document model, layers, history, view, rendering */
'use strict';
const V = window.V = {};
{
const mk = V.mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
const cx = V.cx = (c) => c.getContext('2d', { willReadFrequently: false });
V.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
let uid = 1;
V.uid = () => uid++;

/* ---------- events ---------- */
const L = {};
V.on = (n, f) => (L[n] = L[n] || []).push(f);
V.emit = (n, a) => (L[n] || []).forEach(f => f(a));

/* ---------- document ---------- */
V.BLENDS = [['source-over','Normal'],['multiply','Multiply'],['screen','Screen'],['overlay','Overlay'],['darken','Darken'],['lighten','Lighten'],['color-dodge','Color dodge'],['color-burn','Color burn'],['hard-light','Hard light'],['soft-light','Soft light'],['difference','Difference'],['exclusion','Exclusion'],['hue','Hue'],['saturation','Saturation'],['color','Color'],['luminosity','Luminosity'],['lighter','Add']];

V.newLayer = (name, src) => {
  const d = V.doc, c = mk(d.w, d.h);
  if (src) cx(c).drawImage(src, 0, 0);
  return { id: V.uid(), name: name || 'Layer ' + (V.layerCount = (V.layerCount || 0) + 1), c, opacity: 1, blend: 'source-over', visible: true, alphaLock: false, clip: false, locked: false };
};
V.cloneLayer = (l, keepName) => { const n = V.newLayer(keepName ? l.name : l.name + ' copy', l.c); Object.assign(n, { opacity: l.opacity, blend: l.blend, visible: l.visible, alphaLock: l.alphaLock, clip: l.clip }); return n; };

V.newDoc = (w, h, bg) => {
  V.layerCount = 0;
  V.doc = { w, h, bg: bg || '#ffffff', bgVisible: true, frames: [], fi: 0, fps: 12, onion: 1, onionA: .3, loop: 'loop', name: 'Untitled', dpi: 132 };
  V.doc.frames.push({ layers: [V.newLayer()], li: 0, hold: 1 });
  V.sel = { mask: null, path: null };
  V.hist = { u: [], r: [] };
  V.float = null;
  V.fit();
  V.emit('doc');
  V.changed(true);
};
V.frame = () => V.doc.frames[V.doc.fi];
V.layers = () => V.frame().layers;
V.layer = () => { const f = V.frame(); return f.layers[f.li]; };

/* ---------- history ---------- */
V.isIOS = /iP(ad|hone|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAXH = V.isIOS ? 20 : 40;
V.pushOp = (undo, redo, label) => {
  V.hist.u.push({ undo, redo, label });
  if (V.hist.u.length > MAXH) V.hist.u.shift();
  V.hist.r.length = 0;
  V.emit('hist');
};
V.snap = (layer) => { const s = mk(layer.c.width, layer.c.height); cx(s).drawImage(layer.c, 0, 0); return s; };
V.commitPix = (layer, snap, rect, label) => {
  const d = V.doc;
  let r = rect ? { x: Math.floor(rect.x), y: Math.floor(rect.y), w: Math.ceil(rect.w), h: Math.ceil(rect.h) } : { x: 0, y: 0, w: d.w, h: d.h };
  const x0 = V.clamp(r.x, 0, d.w), y0 = V.clamp(r.y, 0, d.h), x1 = V.clamp(r.x + r.w, 0, d.w), y1 = V.clamp(r.y + r.h, 0, d.h);
  if (x1 <= x0 || y1 <= y0) return;
  const w = x1 - x0, h = y1 - y0;
  const before = cx(snap).getImageData(x0, y0, w, h), after = cx(layer.c).getImageData(x0, y0, w, h);
  V.pushOp(() => { cx(layer.c).putImageData(before, x0, y0); }, () => { cx(layer.c).putImageData(after, x0, y0); }, label);
};
V.undo = () => { if (V.float) return V.emit('cancelFloat'); const e = V.hist.u.pop(); if (!e) return; e.undo(); V.hist.r.push(e); V.hud('Undo' + (e.label ? ' ' + e.label : '')); V.emit('hist'); V.changed(true); };
V.redo = () => { const e = V.hist.r.pop(); if (!e) return; e.redo(); V.hist.u.push(e); V.hud('Redo' + (e.label ? ' ' + e.label : '')); V.emit('hist'); V.changed(true); };

/* structural change helper: snapshot of the frame array state */
V.structOp = (label, fn) => {
  const capture = () => V.doc.frames.map(f => ({ f, layers: f.layers.slice(), li: f.li, hold: f.hold, props: f.layers.map(l => ({ l, opacity: l.opacity, blend: l.blend, visible: l.visible, alphaLock: l.alphaLock, clip: l.clip, name: l.name, locked: l.locked })) }));
  const restore = (st) => {
    V.doc.frames = st.frames.map(s => { s.f.layers = s.layers.slice(); s.f.li = s.li; s.f.hold = s.hold; s.props.forEach(p => Object.assign(p.l, { opacity: p.opacity, blend: p.blend, visible: p.visible, alphaLock: p.alphaLock, clip: p.clip, name: p.name, locked: p.locked })); return s.f; });
    V.doc.fi = Math.min(st.fi, V.doc.frames.length - 1);
  };
  const before = { frames: capture(), fi: V.doc.fi };
  fn();
  const after = { frames: capture(), fi: V.doc.fi };
  V.pushOp(() => restore(before), () => restore(after), label);
  V.emit('doc'); V.changed(true);
};

/* ---------- view ---------- */
V.view = { x: 0, y: 0, zoom: 1, rot: 0, flip: false };
V.stage = document.getElementById('stage');
V.sctx = V.stage.getContext('2d');
V.dpr = 1;
V.mat = () => { const v = V.view, c = Math.cos(v.rot) * v.zoom, s = Math.sin(v.rot) * v.zoom, f = v.flip ? -1 : 1; return new DOMMatrix([c * f, s * f, -s, c, v.x, v.y]); };
V.toDoc = (sx, sy) => { const p = V.mat().inverse().transformPoint(new DOMPoint(sx, sy)); return { x: p.x, y: p.y }; };
V.toScreen = (x, y) => { const p = V.mat().transformPoint(new DOMPoint(x, y)); return { x: p.x, y: p.y }; };
V.fit = () => {
  const r = V.stage.getBoundingClientRect(), d = V.doc; if (!d || !r.width) return;
  const z = Math.min((r.width - 40) / d.w, (r.height - 40) / d.h);
  Object.assign(V.view, { zoom: z, rot: 0, x: (r.width - d.w * z) / 2, y: (r.height - d.h * z) / 2 });
  V.flipFix(); V.req();
};
V.flipFix = () => { /* keep flip centred */ };
V.dprBoost = 1;
V.resize = () => {
  const r = V.stage.getBoundingClientRect(); V.dpr = (window.devicePixelRatio || 1) * (V.dprBoost || 1);
  const maxPx = 9e6; if (r.width * r.height * V.dpr * V.dpr > maxPx) V.dpr = Math.max(window.devicePixelRatio || 1, Math.sqrt(maxPx / Math.max(1, r.width * r.height)));
  V.stage.width = Math.round(r.width * V.dpr); V.stage.height = Math.round(r.height * V.dpr); V.req();
};

/* ---------- compositing ---------- */
const tmpA = { c: null }, tmpB = { c: null }, tmpLive = { c: null }, tmpGroup = { c: null };
const scratch = (o) => { const d = V.doc; if (!o.c || o.c.width !== d.w || o.c.height !== d.h) o.c = mk(d.w, d.h); const g = cx(o.c); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, d.w, d.h); return o.c; };
V.scratch = scratch;

/* returns the canvas to show for a layer, merging any live stroke / floating selection */
V.liveHook = null; // function(layer) -> canvas or null
const layerSrc = (l) => (V.liveHook && V.liveHook(l)) || l.c;

V.composite = (frame, g, opt = {}) => {
  const ls = frame.layers;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (l.clip) continue;
    let j = i + 1; while (j < ls.length && ls[j].clip) j++;
    if (!l.visible) { i = j - 1; continue; }
    const clips = ls.slice(i + 1, j).filter(c => c.visible);
    const src = opt.noLive ? l.c : layerSrc(l);
    if (!opt.noLive && V.liveShadow && V.liveShadow.below === l) { g.globalAlpha = V.liveShadow.op; g.globalCompositeOperation = 'source-over'; g.drawImage(V.liveShadow.c, 0, 0); }
    g.globalAlpha = l.opacity; g.globalCompositeOperation = l.blend;
    if (!clips.length) { g.drawImage(src, 0, 0); }
    else {
      const grp = scratch(tmpGroup), gg = cx(grp);
      gg.drawImage(src, 0, 0);
      for (const c of clips) {
        const t = scratch(tmpB), tg = cx(t);
        tg.drawImage(opt.noLive ? c.c : layerSrc(c), 0, 0);
        tg.globalCompositeOperation = 'destination-in'; tg.drawImage(src, 0, 0);
        gg.globalAlpha = c.opacity; gg.globalCompositeOperation = c.blend === 'source-over' ? 'source-atop' : c.blend;
        gg.drawImage(t, 0, 0); gg.globalAlpha = 1; gg.globalCompositeOperation = 'source-over';
      }
      g.drawImage(grp, 0, 0);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    i = j - 1;
  }
};
/* flatten a frame to a new canvas */
V.flatten = (frame, withBg = true, scale = 1) => {
  const d = V.doc, c = mk(d.w * scale, d.h * scale), g = cx(c);
  g.scale(scale, scale);
  if (withBg && d.bgVisible) { g.fillStyle = d.bg; g.fillRect(0, 0, d.w, d.h); }
  V.composite(frame, g, { noLive: true });
  return c;
};

/* ---------- render loop ---------- */
let dirty = false;
V.req = () => { if (!dirty) { dirty = true; requestAnimationFrame(render); } };
V.overlays = []; // functions(g) drawn in screen space after canvas
let checker = null;
const getChecker = (g) => { if (!checker) { const c = mk(16, 16), t = cx(c); t.fillStyle = '#fff'; t.fillRect(0, 0, 16, 16); t.fillStyle = '#e4e4e4'; t.fillRect(0, 0, 8, 8); t.fillRect(8, 8, 8, 8); checker = g.createPattern(c, 'repeat'); } return checker; };
const onionC = { c: null };
/* onion-skin pictures are cached: other frames don't change while you draw on this one */
const onionCache = new Map();
V.clearOnion = () => onionCache.clear();
V.on('doc', V.clearOnion); V.on('hist', V.clearOnion);
V.afterRender = null;
function render() { try { renderInner(); } finally { if (V.afterRender) try { V.afterRender(); } catch { } } }
function renderInner() {
  dirty = false;
  const d = V.doc; if (!d) return;
  const g = V.sctx, s = V.stage, dpr = V.dpr;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, s.width, s.height);
  const m = V.mat();
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  g.shadowColor = '#0009'; g.shadowBlur = 24 * dpr; g.fillStyle = '#fff'; g.fillRect(0, 0, d.w, d.h); g.shadowBlur = 0; g.shadowColor = 'transparent';
  g.imageSmoothingEnabled = V.view.zoom < 2; g.imageSmoothingQuality = 'high';
  if (d.bgVisible) { g.fillStyle = d.bg; g.fillRect(0, 0, d.w, d.h); } else { g.fillStyle = getChecker(g); g.fillRect(0, 0, d.w, d.h); }
  // onion skin
  if (V.animOn && !V.playing && d.onion > 0 && d.frames.length > 1) {
    for (let k = d.onion; k >= 1; k--) {
      for (const dir of [-1, 1]) {
        let idx = d.fi + dir * k;
        if (d.loop === 'loop') idx = (idx + d.frames.length) % d.frames.length;
        if (idx < 0 || idx >= d.frames.length || idx === d.fi) continue;
        const fr = d.frames[idx], key = dir;
        let oc = onionCache.get(fr)?.[key];
        if (!oc || oc.width !== d.w || oc.height !== d.h) {
          oc = mk(d.w, d.h); const og = cx(oc);
          V.composite(fr, og, { noLive: true });
          og.globalCompositeOperation = 'source-atop'; og.fillStyle = dir < 0 ? '#e0245e' : '#1fa37a'; og.globalAlpha = .55; og.fillRect(0, 0, d.w, d.h);
          const e = onionCache.get(fr) || {}; e[key] = oc; onionCache.set(fr, e);
        }
        g.globalAlpha = d.onionA * (1 - (k - 1) / (d.onion + 1)); g.drawImage(oc, 0, 0); g.globalAlpha = 1;
      }
    }
  }
  V.composite(V.frame(), g);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const o of V.overlays) { g.save(); try { o(g, m); } catch (e) { console.error(e); } g.restore(); }
}
V.render = render;

/* ---------- misc ---------- */
let hudT;
V.hud = (t) => { const h = document.getElementById('hud'); h.textContent = t; h.classList.add('show'); clearTimeout(hudT); hudT = setTimeout(() => h.classList.remove('show'), 1100); };
let chT;
V.changed = (struct) => { V.req(); clearTimeout(chT); chT = setTimeout(() => V.emit('thumbs', struct), 250); };

/* color helpers */
V.hexToRgb = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h.slice(0, 6), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
V.rgbToHex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(V.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
V.hsvToRgb = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5) * 255, f(3) * 255, f(1) * 255]; };
V.rgbToHsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dd = mx - mn; let h = 0; if (dd) { h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? dd / mx : 0, mx]; };
V.color = '#d12f86';
V.colorA = 1;

/* idle-safe storage */
V.idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { try { const r = indexedDB.open('vela', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
  return {
    get: async (k) => { try { const db = await open(); return await new Promise((res) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); } catch { return undefined; } },
    set: async (k, v) => { try { const db = await open(); await new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); } catch { } },
  };
})();

const clamp = V.clamp;
/* ---------- canvas filter support (Safari lacks ctx.filter on some versions) ---------- */
V.hasFilter = (() => { try { const a = mk(2, 2), g = cx(a); g.fillStyle = '#000'; g.fillRect(0, 0, 2, 2); const b = mk(2, 2), h = cx(b); h.filter = 'invert(1)'; if (h.filter !== 'invert(1)') return false; h.drawImage(a, 0, 0); return h.getImageData(0, 0, 1, 1).data[0] > 200; } catch { return false; } })();
const boxes = (s, n = 3) => { const wi = Math.sqrt(12 * s * s / n + 1); let wl = Math.floor(wi); if (wl % 2 === 0) wl--; const wu = wl + 2, m = Math.round((12 * s * s - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4)); return Array.from({ length: n }, (_, i) => ((i < m ? wl : wu) - 1) / 2); };
V.blurImageData = (im, sigma) => {
  if (sigma <= 0) return; const { width: w, height: h, data: d } = im, n = w * h;
  let a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i += 4) { const al = d[i + 3] / 255; a[i] = d[i] * al; a[i + 1] = d[i + 1] * al; a[i + 2] = d[i + 2] * al; a[i + 3] = d[i + 3]; }
  for (const r of boxes(sigma)) {
    const ia = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) for (let ch = 0; ch < 4; ch++) { const row = y * w; let acc = 0; for (let k = -r; k <= r; k++) acc += a[(row + clamp(k, 0, w - 1)) * 4 + ch]; for (let x = 0; x < w; x++) { b[(row + x) * 4 + ch] = acc * ia; acc += a[(row + Math.min(x + r + 1, w - 1)) * 4 + ch] - a[(row + Math.max(x - r, 0)) * 4 + ch]; } }
    for (let x = 0; x < w; x++) for (let ch = 0; ch < 4; ch++) { let acc = 0; for (let k = -r; k <= r; k++) acc += b[(clamp(k, 0, h - 1) * w + x) * 4 + ch]; for (let y = 0; y < h; y++) { a[(y * w + x) * 4 + ch] = acc * ia; acc += b[(Math.min(y + r + 1, h - 1) * w + x) * 4 + ch] - b[(Math.max(y - r, 0) * w + x) * 4 + ch]; } }
  }
  for (let i = 0; i < n * 4; i += 4) { const al = a[i + 3]; d[i + 3] = al; const k = al > 0 ? 255 / al : 0; d[i] = a[i] * k; d[i + 1] = a[i + 1] * k; d[i + 2] = a[i + 2] * k; }
};
/* blur a canvas into a context, with or without ctx.filter */
V.blurInto = (g, src, sigma) => {
  if (V.hasFilter) { g.filter = `blur(${sigma}px)`; g.drawImage(src, 0, 0); g.filter = 'none'; return; }
  const t = mk(src.width, src.height), tg = cx(t); tg.drawImage(src, 0, 0); const im = tg.getImageData(0, 0, t.width, t.height); V.blurImageData(im, sigma); tg.putImageData(im, 0, 0); g.drawImage(t, 0, 0);
};
/* CSS-style color matrices for hue, saturation, sepia */
V.colorMatrix = (im, mats, after) => {
  let M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; const mul = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]); return o; };
  for (const m of mats) M = mul(m, M);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255; let R = clamp(M[0] * r + M[1] * g + M[2] * b, 0, 1), G = clamp(M[3] * r + M[4] * g + M[5] * b, 0, 1), B = clamp(M[6] * r + M[7] * g + M[8] * b, 0, 1); if (after) [R, G, B] = after(R, G, B); d[i] = R * 255; d[i + 1] = G * 255; d[i + 2] = B * 255; }
};
V.M = {
  hue: (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928, .213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283, .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072]; },
  sat: (s) => [.213 + .787 * s, .715 - .715 * s, .072 - .072 * s, .213 - .213 * s, .715 + .285 * s, .072 - .072 * s, .213 - .213 * s, .715 - .715 * s, .072 + .928 * s],
  sepia: (a) => { const k = 1 - a; return [.393 + .607 * k, .769 - .769 * k, .189 - .189 * k, .349 - .349 * k, .686 + .314 * k, .168 - .168 * k, .272 - .272 * k, .534 - .534 * k, .131 + .869 * k]; },
};
}
