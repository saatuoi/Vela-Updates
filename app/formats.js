/* Vela file formats: zip read/write, binary plist, Procreate .brush/.brushset/.swatches, GIF encoder, .vela projects */
'use strict';
{
const { mk, cx, clamp } = V;

/* ---------- ZIP ---------- */
const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
const inflateRaw = async (data) => {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([data]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
};
V.unzip = async (buf) => {
  const b = new Uint8Array(buf); let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Not a zip archive');
  let n = u16(b, e + 10), p = u32(b, e + 16); const files = {};
  const td = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (u32(b, p) !== 0x02014b50) break;
    const method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32), lo = u32(b, p + 42);
    const name = td.decode(b.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const ds = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), raw = b.subarray(ds, ds + csize);
    files[name] = { method, raw, get: async () => method === 0 ? raw : method === 8 ? inflateRaw(raw) : Promise.reject(new Error('Unsupported zip method ' + method)) };
  }
  return files;
};
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
V.crc32 = (d) => crc32(d);
const crc32 = (d) => { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
V.zip = (entries) => { // entries: [{name, data:Uint8Array}] -> Blob (stored)
  const te = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const en of entries) {
    const nm = te.encode(en.name), d = en.data, crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nm.length, true);
    parts.push(h, nm, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(c, nm); off += 30 + nm.length + d.length;
  }
  const cs = cen.reduce((s, x) => s + x.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, end], { type: 'application/zip' });
};

/* ---------- binary plist + NSKeyedArchiver ---------- */
V.parseBplist = (buf) => {
  const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (new TextDecoder().decode(b.subarray(0, 6)) !== 'bplist') throw new Error('Not a binary plist');
  const T = b.length - 32, offSize = b[T + 6], refSize = b[T + 7];
  const rdInt = (o, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[o + i]; return v; };
  const numObj = rdInt(T + 8, 8), top = rdInt(T + 16, 8), tableOff = rdInt(T + 24, 8);
  const offs = []; for (let i = 0; i < numObj; i++) offs.push(rdInt(tableOff + i * offSize, offSize));
  const cache = new Map();
  const UID = class { constructor(v) { this.uid = v; } };
  const obj = (i) => {
    if (cache.has(i)) return cache.get(i);
    const o = offs[i], m = b[o], hi = m >> 4, lo = m & 15; let p = o + 1;
    const len = () => { if (lo !== 15) return lo; const im = b[p] & 15, n = 1 << im; const v = rdInt(p + 1, n); p += 1 + n; return v; };
    let r;
    switch (hi) {
      case 0: r = lo === 8 ? false : lo === 9 ? true : null; break;
      case 1: { const n = 1 << lo; r = n === 8 ? Number(dv.getBigInt64(p)) : rdInt(p, n); break; }
      case 2: r = lo === 2 ? dv.getFloat32(p) : dv.getFloat64(p); break;
      case 3: r = new Date(978307200000 + dv.getFloat64(p) * 1000); break;
      case 4: { const n = len(); r = b.slice(p, p + n); break; }
      case 5: { const n = len(); r = new TextDecoder('latin1').decode(b.subarray(p, p + n)); break; }
      case 6: { const n = len(); let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(dv.getUint16(p + k * 2)); r = s; break; }
      case 8: r = new UID(rdInt(p, lo + 1)); break;
      case 10: case 12: { const n = len(); r = []; cache.set(i, r); for (let k = 0; k < n; k++) r.push(obj(rdInt(p + k * refSize, refSize))); return r; }
      case 13: { const n = len(); r = {}; cache.set(i, r); for (let k = 0; k < n; k++) { const key = obj(rdInt(p + k * refSize, refSize)); r[key] = obj(rdInt(p + (n + k) * refSize, refSize)); } return r; }
      default: r = null;
    }
    cache.set(i, r); return r;
  };
  const root = obj(top);
  // NSKeyedArchiver unwrap
  if (root && root.$objects && root.$top) {
    const objs = root.$objects, seen = new Map();
    const res = (v, depth = 0) => {
      if (v instanceof UID) { if (seen.has(v.uid)) return seen.get(v.uid); const t = objs[v.uid]; if (t === '$null') return null; if (t && typeof t === 'object' && !Array.isArray(t) && !(t instanceof Uint8Array)) { const o = {}; seen.set(v.uid, o); for (const k in t) if (k !== '$class') o[k] = depth > 12 ? null : res(t[k], depth + 1); if (o['NS.string'] !== undefined) return o['NS.string']; if (o['NS.objects']) { const a = o['NS.keys'] ? Object.fromEntries(o['NS.keys'].map((k, i) => [k, o['NS.objects'][i]])) : o['NS.objects']; seen.set(v.uid, a); return a; } return o; } return t; }
      if (Array.isArray(v)) return v.map(x => res(x, depth + 1));
      return v;
    };
    const topv = root.$top.root ?? Object.values(root.$top)[0];
    return res(topv);
  }
  return root;
};
const parsePlistAny = (bytes) => {
  if (new TextDecoder().decode(bytes.subarray(0, 6)) === 'bplist') return V.parseBplist(bytes);
  try { // XML plist: grab simple key/string pairs
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml'), out = {};
    const keys = doc.querySelectorAll('dict > key'); keys.forEach(k => { const v = k.nextElementSibling; if (v) out[k.textContent] = v.tagName === 'real' || v.tagName === 'integer' ? +v.textContent : v.tagName === 'true' ? true : v.tagName === 'false' ? false : v.textContent; });
    return out;
  } catch { return {}; }
};

/* ---------- Procreate brushes ---------- */
const pick = (o, ...ks) => { for (const k of ks) if (o[k] !== undefined && o[k] !== null && typeof o[k] !== 'object') return o[k]; return undefined; };
const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : typeof v === 'boolean' ? +v : d;
const blobURL = async (bytes, type = 'image/png') => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(new Blob([bytes], { type })); });
V.mapProcreate = (a, name) => {
  const size = num(pick(a, 'paintSize'), .15), maxS = num(pick(a, 'maxSize'), 1);
  const b = {
    id: 'pc_' + Math.random().toString(36).slice(2, 9), name: String(pick(a, 'name') || name || 'Imported brush'), cat: 'Imported', imported: true,
    size: clamp(Math.round(4 + Math.pow(size, 1.2) * 260 * Math.max(.2, maxS)), 2, 1000),
    minSize: clamp(num(pick(a, 'minSize'), .05), 0, 1),
    opacity: clamp(num(pick(a, 'paintOpacity', 'maxOpacity'), 1), .02, 1),
    flow: clamp(num(pick(a, 'dynamicsGlazedFlow', 'paintFlow', 'flow'), 1), .02, 1),
    spacing: clamp(num(pick(a, 'plotSpacing'), .1) * 1.1, .015, 3),
    jitter: clamp(num(pick(a, 'plotJitter'), 0) * 2, 0, 3),
    streamline: clamp(num(pick(a, 'plotSmoothing', 'streamline'), .3), 0, .95),
    pSize: clamp(num(pick(a, 'dynamicsPressureSize'), .5), 0, 1),
    pOpac: clamp(num(pick(a, 'dynamicsPressureOpacity'), .3), 0, 1),
    sizeJitter: clamp(num(pick(a, 'dynamicsJitterSize'), 0), 0, 1),
    opacJitter: clamp(num(pick(a, 'dynamicsJitterOpacity'), 0), 0, 1),
    hueJitter: clamp(num(pick(a, 'dynamicsJitterHue', 'colorDynamicsStampHue'), 0), 0, 1),
    rotation: num(pick(a, 'shapeRotation'), 0) * 360,
    rotMode: pick(a, 'shapeRandomise') ? 'random' : (num(pick(a, 'shapeOrientation', 'shapeAzimuth'), 0) ? 'follow' : (pick(a, 'shapeAzimuth') === false ? 'fixed' : 'follow')),
    rotJitter: clamp(num(pick(a, 'shapeScatter'), 0), 0, 1),
    roundness: clamp(num(pick(a, 'shapeRoundness'), 1), .05, 1),
    count: clamp(Math.round(num(pick(a, 'shapeCount'), 1)), 1, 16),
    taper: clamp(num(pick(a, 'pencilTaperStartLength', 'taperStartLength', 'pressureTaperStartLength', 'touchTaperStartLength'), 0), 0, 1),
    taperEnd: clamp(num(pick(a, 'pencilTaperEndLength', 'taperEndLength', 'pressureTaperEndLength', 'touchTaperEndLength'), 0), 0, 1),
    taperSize: clamp(num(pick(a, 'taperSize', 'pressureTaperSize', 'pencilTaperSize'), .85), 0, 1),
    taperOpac: clamp(num(pick(a, 'taperOpacity', 'pressureTaperOpacity', 'pencilTaperOpacity'), 0), 0, 1),
    hardness: .9, smudge: .6, shape: { kind: 'round' }, grain: null,
    _src: { shapeInverted: !!pick(a, 'shapeInverted'), grainInverted: !!pick(a, 'textureInverted', 'grainInverted'), textureScale: num(pick(a, 'textureScale'), .5), textureDepth: num(pick(a, 'textureDepth', 'grainDepth', 'textureDepthMinimum'), .8) },
  };
  // Procreate stamps: spacing at maximum (or named as a stamp) means one image per tap
  const ps = num(pick(a, 'plotSpacing'), .1);
  if (ps >= .95 || /stamp/i.test(b.name)) { b.stamp = true; b.taper = 0; b.taperEnd = 0; b.jitter = 0; b.streamline = 0; b.size = clamp(Math.round(40 + Math.pow(size, .8) * 900 * Math.max(.3, maxS)), 40, 1000); b.pSize = Math.min(b.pSize, .3); }
  return b;
};
const BRUSH_EXT = /\.(brush|brushset)$/i;
V.importProcreate = async (file) => {
  const files = await V.unzip(await file.arrayBuffer());
  const names = Object.keys(files), archives = names.filter(n => /(^|\/)Brush\.archive$/i.test(n));
  if (!archives.length) throw new Error('No Brush.archive found in ' + file.name);
  let setName = file.name.replace(BRUSH_EXT, '');
  const bsp = names.find(n => /brushset\.plist$/i.test(n));
  if (bsp) { try { const p = parsePlistAny(await files[bsp].get()); if (p && typeof p.name === 'string') setName = p.name; } catch { } }
  const out = [];
  for (const ap of archives) {
    const dir = ap.slice(0, ap.length - 'Brush.archive'.length);
    let a = {}; try { a = V.parseBplist(await files[ap].get()) || {}; } catch (e) { console.warn('archive', e); }
    const b = V.mapProcreate(a, setName);
    b.cat = archives.length > 1 ? setName : 'Imported';
    const sh = names.find(n => n.startsWith(dir) && /(^|\/)Shape\.(png|jpe?g)$/i.test(n.slice(dir.length)));
    const gr = names.find(n => n.startsWith(dir) && /(^|\/)Grain\.(png|jpe?g)$/i.test(n.slice(dir.length)));
    if (sh) b.shape = { kind: 'image', data: await blobURL(await files[sh].get(), /jpe?g$/i.test(sh) ? 'image/jpeg' : 'image/png'), invert: b._src.shapeInverted ? true : undefined };
    if (gr) b.grain = { kind: 'image', data: await blobURL(await files[gr].get(), /jpe?g$/i.test(gr) ? 'image/jpeg' : 'image/png'), scale: clamp(.25 + b._src.textureScale * 2, .1, 4), depth: clamp(b._src.textureDepth, .1, 1), invert: b._src.grainInverted ? true : undefined };
    delete b._src;
    await V.prepBrush(b);
    out.push(b);
  }
  return out;
};
/* a custom brush from any image (white or black mark) */
V.brushFromImage = async (file) => {
  const data = await blobURL(new Uint8Array(await file.arrayBuffer()), file.type || 'image/png');
  const b = Object.assign({}, V.BUILTIN[0], { id: 'img_' + Math.random().toString(36).slice(2, 9), name: file.name.replace(/\.\w+$/, ''), cat: 'Imported', imported: true, size: 60, spacing: .25, grain: null, pOpac: .2, pSize: .4, shape: { kind: 'image', data }, taper: 0 });
  await V.prepBrush(b); return b;
};
V.importSwatches = async (file) => {
  const files = await V.unzip(await file.arrayBuffer());
  const j = Object.keys(files).find(n => /\.json$/i.test(n)); if (!j) throw new Error('No Swatches.json');
  let data = JSON.parse(new TextDecoder().decode(await files[j].get())); if (!Array.isArray(data)) data = [data];
  const cols = [];
  for (const pal of data) for (const s of pal.swatches || []) if (s) cols.push(V.rgbToHex(...V.hsvToRgb((s.hue || 0) * 360, s.saturation || 0, s.brightness || 0)));
  return { name: data[0]?.name || file.name, colors: cols };
};

/* ---------- GIF encoder ---------- */
const quantize = (d, transparent) => {
  const hist = new Uint32Array(32768);
  for (let i = 0; i < d.length; i += 4) { if (transparent && d[i + 3] < 128) continue; hist[(d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3]++; }
  const bins = []; for (let i = 0; i < 32768; i++) if (hist[i]) bins.push(i);
  bins.sort((a, b) => hist[b] - hist[a]);
  const maxC = transparent ? 255 : 256, pal = [];
  // seed with most popular, then add colors far from existing ones for coverage
  const toRGB = (k) => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4];
  const take = bins.slice(0, maxC * 6);
  for (const k of take) { if (pal.length >= maxC) break; const c = toRGB(k); let ok = true; for (const p of pal) { if (Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) < 18) { ok = false; break; } } if (ok) pal.push(c); }
  for (const k of bins) { if (pal.length >= maxC) break; const c = toRGB(k); if (!pal.some(p => p[0] === c[0] && p[1] === c[1] && p[2] === c[2])) pal.push(c); }
  while (pal.length < 256) pal.push([0, 0, 0]);
  const map = new Int16Array(32768).fill(-1), idx = new Uint8Array(d.length / 4), n = maxC;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    if (transparent && d[i + 3] < 128) { idx[j] = 255; continue; }
    const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3;
    let m = map[k];
    if (m < 0) { const r = d[i], g = d[i + 1], b = d[i + 2]; let best = 1e9; for (let p = 0; p < n; p++) { const q = pal[p], e = (q[0] - r) ** 2 + (q[1] - g) ** 2 + (q[2] - b) ** 2; if (e < best) { best = e; m = p; } } map[k] = m; }
    idx[j] = m;
  }
  return { pal, idx };
};
const lzw = (idx, out) => {
  const minCode = 8, clear = 256, eoi = 257; let size = 9, next = 258, cur = 0, bits = 0; const bytes = [];
  const emit = (c) => { cur |= c << bits; bits += size; while (bits >= 8) { bytes.push(cur & 255); cur >>>= 8; bits -= 8; } };
  let dict = new Map(); emit(clear);
  let pre = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i], key = pre << 8 | k, f = dict.get(key);
    if (f !== undefined) { pre = f; continue; }
    emit(pre);
    if (next === 4096) { emit(clear); dict = new Map(); next = 258; size = 9; }
    else { if (next >= (1 << size)) size++; dict.set(key, next++); }
    pre = k;
  }
  emit(pre); emit(eoi); if (bits > 0) bytes.push(cur & 255);
  out.push(minCode);
  for (let i = 0; i < bytes.length; i += 255) { const ch = bytes.slice(i, i + 255); out.push(ch.length, ...ch); }
  out.push(0);
};
V.encodeGIF = async (frames, w, h, delaysCs, transparent, onProgress) => {
  const out = []; const s = (t) => { for (const c of t) out.push(c.charCodeAt(0)); }; const w16 = (v) => out.push(v & 255, v >> 8 & 255);
  s('GIF89a'); w16(w); w16(h); out.push(0x70, 0, 0);
  out.push(0x21, 0xFF, 11); s('NETSCAPE2.0'); out.push(3, 1, 0, 0, 0);
  for (let f = 0; f < frames.length; f++) {
    const d = cx(frames[f]).getImageData(0, 0, w, h).data, { pal, idx } = quantize(d, transparent);
    out.push(0x21, 0xF9, 4, (transparent ? 1 : 0) | (2 << 2)); w16(delaysCs[f]); out.push(transparent ? 255 : 0, 0);
    out.push(0x2C); w16(0); w16(0); w16(w); w16(h); out.push(0x87);
    for (const c of pal) out.push(c[0], c[1], c[2]);
    lzw(idx, out);
    onProgress && onProgress((f + 1) / frames.length);
    await new Promise(r => setTimeout(r, 0));
  }
  out.push(0x3B);
  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
};

/* write a PNG pHYs chunk so the image opens at the right DPI / print size */
V.pngDpi = async (blob, dpi) => {
  if (!dpi) return blob;
  const b = new Uint8Array(await blob.arrayBuffer()), ppm = Math.round(dpi / .0254);
  const chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const ihdrEnd = 8 + 25; // signature + IHDR chunk
  return new Blob([b.subarray(0, ihdrEnd), chunk, b.subarray(ihdrEnd)], { type: 'image/png' });
};

/* ---------- .vela project ---------- */
const toPng = (c) => new Promise(res => c.toBlob(b => b.arrayBuffer().then(a => res(new Uint8Array(a))), 'image/png'));
V.saveProject = async () => {
  const d = V.doc, entries = [], meta = { app: 'Vela', version: 1, w: d.w, h: d.h, bg: d.bg, bgVisible: d.bgVisible, fps: d.fps, onion: d.onion, onionA: d.onionA, loop: d.loop, fi: d.fi, name: d.name, dpi: d.dpi || 132, frames: [] };
  for (let f = 0; f < d.frames.length; f++) {
    const fr = d.frames[f], fm = { hold: fr.hold, li: fr.li, layers: [] };
    for (let l = 0; l < fr.layers.length; l++) { const ly = fr.layers[l], file = `layers/f${f}_l${l}.png`; entries.push({ name: file, data: await toPng(ly.c) }); fm.layers.push({ name: ly.name, opacity: ly.opacity, blend: ly.blend, visible: ly.visible, alphaLock: ly.alphaLock, clip: ly.clip, locked: ly.locked, file }); if (ly.s3d && V.scene3dSaveAt) { const pre = `l3d/f${f}_l${l}/`, sf = await V.scene3dSaveAt(toPng, ly.s3d.scene, pre); if (sf) { entries.push(...sf); fm.layers[fm.layers.length - 1].s3d = { pre, mode: ly.s3d.mode }; } } }
    meta.frames.push(fm);
  }
  if (V.scene3dSave) { const sc = await V.scene3dSave(toPng); if (sc) entries.push(...sc); }
  entries.unshift({ name: 'project.json', data: new TextEncoder().encode(JSON.stringify(meta)) });
  entries.push({ name: 'preview.png', data: await toPng(V.flatten(V.frame(), true, Math.min(1, 512 / Math.max(d.w, d.h)))) });
  return V.zip(entries);
};
V.loadProject = async (buf) => {
  const files = await V.unzip(buf); if (!files['project.json']) throw new Error('Not a Vela project');
  const m = JSON.parse(new TextDecoder().decode(await files['project.json'].get()));
  V.newDoc(m.w, m.h, m.bg);
  const d = V.doc; Object.assign(d, { bgVisible: m.bgVisible !== false, fps: m.fps || 12, onion: m.onion ?? 1, onionA: m.onionA ?? .3, loop: m.loop || 'loop', name: m.name || 'Untitled', dpi: m.dpi || 132 });
  const frames = [];
  for (const fm of m.frames) {
    const fr = { layers: [], li: fm.li || 0, hold: fm.hold || 1 };
    for (const lm of fm.layers) {
      const l = V.newLayer(lm.name); Object.assign(l, { opacity: lm.opacity, blend: lm.blend, visible: lm.visible, alphaLock: !!lm.alphaLock, clip: !!lm.clip, locked: !!lm.locked });
      if (files[lm.file]) { const img = await createImageBitmap(new Blob([await files[lm.file].get()], { type: 'image/png' })); cx(l.c).drawImage(img, 0, 0); }
      if (lm.s3d && V.scene3dParseAt) { try { l.s3d = { scene: await V.scene3dParseAt(files, lm.s3d.pre), mode: lm.s3d.mode }; } catch (e) { console.warn('3D layer scene', e); } }
      fr.layers.push(l);
    }
    if (!fr.layers.length) fr.layers.push(V.newLayer());
    fr.li = clamp(fr.li, 0, fr.layers.length - 1);
    frames.push(fr);
  }
  d.frames = frames;
  d.fi = clamp(m.fi || 0, 0, d.frames.length - 1);
  if (V.scene3dLoad) await V.scene3dLoad(files);
  V.hist = { u: [], r: [] };
  V.emit('doc'); V.changed(true);
};
}
