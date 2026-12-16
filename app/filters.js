/* Vela filters: colour grading, blurs, stylize effects, and lighting & gloss for photos and paintings.
   Each filter: { t: title, g: menu group, f: [[name, label, min, max, default, step?]], px(imageData, values) } */
'use strict';
{
const { clamp } = V;
const lum = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const hsl2rgb = (h, s, l) => { const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0) * 255, f(8) * 255, f(4) * 255]; };
const each = (im, fn) => { const d = im.data; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const o = fn(d[i], d[i + 1], d[i + 2], i); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; } };
const copy = (im) => new ImageData(new Uint8ClampedArray(im.data), im.width, im.height);
/* sample with clamped edges */
const at = (d, w, h, x, y) => ((clamp(y, 0, h - 1) | 0) * w + (clamp(x, 0, w - 1) | 0)) * 4;
/* 3x3 convolution */
const conv = (im, k, bias = 0, keepAlpha = true) => { const s = copy(im).data, d = im.data, w = im.width, h = im.height;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (keepAlpha && !s[o + 3]) continue; for (let c = 0; c < 3; c++) { let v = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += s[at(s, w, h, x + i, y + j) + c] * k[n++]; d[o + c] = v + bias; } } };
/* grey height map from brightness (and alpha), softened */
const heightMap = (im, soft) => { const w = im.width, h = im.height, d = im.data, g = new ImageData(w, h), o = g.data; for (let i = 0; i < d.length; i += 4) { const v = lum(d[i], d[i + 1], d[i + 2]) * d[i + 3] / 255; o[i] = o[i + 1] = o[i + 2] = v; o[i + 3] = 255; } if (soft > 0) V.blurImageData(g, soft); const H = new Float32Array(w * h); for (let i = 0; i < H.length; i++) H[i] = o[i * 4] / 255; return H; };
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/* ---------- water: one droplet = a little lens (flips and magnifies what is behind it), a dark rim, a bright glint and a soft shadow ---------- */
const rng = (seed) => { let t = (seed * 2654435761) >>> 0 || 1; return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ t >>> 15, 1 | t); r ^= r + Math.imul(r ^ r >>> 7, 61 | r); return ((r ^ r >>> 14) >>> 0) / 4294967296; }; };
const gauss = (R) => (R() + R() + R() - 1.5) / .5;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/* drops: [{x, y, r, ang, st}] ang = stretch direction (radians), st = stretch (1 = round) */
function renderDrops(im, drops, o) {
  const w = im.width, h = im.height, d = im.data, src = new Uint8ClampedArray(d), L = [-.55, -.7];
  // soft shadows first (light from the top left, so shadows fall to the lower right)
  if (o.shadow > 0) for (const q of drops) {
    const sx = q.x - L[0] * q.r * .45, sy = q.y - L[1] * q.r * .45, R2 = q.r * 1.15, x0 = Math.max(0, sx - R2 * q.st | 0), x1 = Math.min(w - 1, sx + R2 * q.st + 1 | 0), y0 = Math.max(0, sy - R2 * q.st | 0), y1 = Math.min(h - 1, sy + R2 * q.st + 1 | 0);
    const ca = Math.cos(q.ang), sa = Math.sin(q.ang);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = x - sx, dy = y - sy, u = (dx * ca + dy * sa) / q.st, v = -dx * sa + dy * ca, dd = Math.hypot(u, v) / R2; if (dd >= 1) continue;
      const a = o.shadow * .32 * (1 - sstep(.45, 1, dd)), i = (y * w + x) * 4; d[i] *= 1 - a; d[i + 1] *= 1 - a; d[i + 2] *= 1 - a; d[i + 3] = Math.max(d[i + 3], a * 255 * .8); }
  }
  const base = new Uint8ClampedArray(d);
  for (const q of drops) {
    const R2 = q.r * Math.max(1, q.st), x0 = Math.max(0, q.x - R2 - 1 | 0), x1 = Math.min(w - 1, q.x + R2 + 1 | 0), y0 = Math.max(0, q.y - R2 - 1 | 0), y1 = Math.min(h - 1, q.y + R2 + 1 | 0), ca = Math.cos(q.ang), sa = Math.sin(q.ang);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + .5 - q.x, dy = y + .5 - q.y; let u = (dx * ca + dy * sa) / q.st, v = -dx * sa + dy * ca; u /= q.r; v /= q.r; const dd = Math.hypot(u, v); if (dd >= 1) continue;
      const edge = clamp((1 - dd) * q.r * 1.4, 0, 1), hgt = Math.sqrt(1 - dd * dd);
      // screen-space version of the local offset, for the lens
      const lx = (u * q.st * ca - v * sa) * q.r, ly = (u * q.st * sa + v * ca) * q.r, k = o.refr * (.55 + .45 * (1 - hgt));
      const s2 = at(src, w, h, q.x - lx * k, q.y - ly * k), i = (y * w + x) * 4;
      const sv = (lx * L[0] + ly * L[1]) / q.r; // -1 lit side ... +1 far side
      const lift = 1 + .22 * clamp(-sv, -1, 1) * -1 * .9 + .12 * hgt; // a bit brighter where light gathers (far side)
      let r = src[s2] * lift, g = src[s2 + 1] * lift, b = src[s2 + 2] * lift * 1.02, a = Math.max(src[s2 + 3], 70 + 60 * (1 - hgt));
      if (src[s2 + 3] < 30) { r = 205; g = 220; b = 232; } // over nothing: clear water tint
      // dark rim, darker on the lit side
      const rim = sstep(.62, 1, dd) * (.3 + .3 * clamp(-sv, 0, 1)) * o.rim;
      r *= 1 - rim; g *= 1 - rim; b *= 1 - rim * .85; a = Math.max(a, rim * 255);
      // glints: a main one toward the light and a faint one on the far side
      const gx = u * q.st, gy = v; // not exact for stretched drops, close enough
      const hl = (1 - sstep(.06, .26, Math.hypot(lx / q.r + .36, ly / q.r + .42))) * o.shine + (1 - sstep(.03, .16, Math.hypot(lx / q.r - .3, ly / q.r - .5))) * o.shine * .35;
      r += (255 - r) * clamp(hl, 0, 1); g += (255 - g) * clamp(hl, 0, 1); b += (255 - b) * clamp(hl, 0, 1); a = Math.max(a, clamp(hl, 0, 1) * 255);
      const m = edge * o.op; d[i] = base[i] + (r - base[i]) * m; d[i + 1] = base[i + 1] + (g - base[i + 1]) * m; d[i + 2] = base[i + 2] + (b - base[i + 2]) * m; d[i + 3] = base[i + 3] + (Math.min(255, a) - base[i + 3]) * m;
    }
  }
}

V.renderDrops = renderDrops;
V.FILTERS = {
  /* ----- water ----- */
  drops: { g: 'Water', t: 'Water droplets', f: [['n', 'Amount', 5, 800, 120], ['sz', 'Drop size', .3, 10, 3, .1], ['var', 'Size variety', 0, 100, 70], ['refr', 'Refraction (lens)', 0, 1.5, .8, .05], ['shine', 'Shine', 0, 150, 100], ['shadow', 'Shadow', 0, 100, 50], ['drip', 'Running down', 0, 100, 15], ['seed', 'Shuffle', 1, 999, 7]],
    px: (im, v) => { const R = rng(v.seed | 0), w = im.width, h = im.height, m = Math.min(w, h), area = w * h / 1e6, n = Math.round(v.n * Math.max(.25, Math.min(6, area))), drops = [];
      for (let i = 0; i < n; i++) { const big = Math.pow(R(), 2.2), r = Math.max(1.5, m * v.sz / 100 * (1 - v.var / 100 * (1 - big))); drops.push({ x: R() * w, y: R() * h, r, ang: Math.PI / 2, st: 1 + v.drip / 100 * R() * .8 }); }
      drops.sort((a, b) => a.r - b.r); renderDrops(im, drops, { refr: v.refr, shine: v.shine / 100, shadow: v.shadow / 100, rim: 1, op: 1 }); } },
  spray: { g: 'Water', t: 'Water spray (spray bottle)', f: [['x', 'Nozzle left – right %', -20, 120, 10], ['y', 'Nozzle top – bottom %', -20, 120, 50], ['a', 'Direction', -180, 180, 0], ['sp', 'Spread', 3, 120, 35], ['reach', 'Reach %', 10, 160, 80], ['n', 'Droplets', 10, 3000, 700], ['sz', 'Drop size', .2, 4, 1, .05], ['mist', 'Mist', 0, 100, 55], ['streak', 'Motion streaks', 0, 100, 35], ['seed', 'Shuffle', 1, 999, 3]],
    px: (im, v) => { const R = rng(v.seed | 0), w = im.width, h = im.height, m = Math.min(w, h), ox = v.x / 100 * w, oy = v.y / 100 * h, a0 = v.a * Math.PI / 180, sp = v.sp * Math.PI / 180, reach = v.reach / 100 * Math.max(w, h), drops = [];
      // mist: a soft fan of fine spray, brightest near the nozzle
      if (v.mist > 0) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), mN = Math.round(260 * v.mist / 100 + 40);
        for (let i = 0; i < mN; i++) { const t = Math.pow(R(), .8), an = a0 + gauss(R) * sp * .32, dist = t * reach * .85, x = ox + Math.cos(an) * dist, y = oy + Math.sin(an) * dist, rr = (8 + t * 70) * m / 1000 * (.6 + R()), al = (1 - t) * .05 * v.mist / 100 + .01;
          const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(255,255,255,${al})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
        g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 1800 * v.mist / 100; i++) { const t = Math.pow(R(), .7), an = a0 + gauss(R) * sp * .35, dist = t * reach, x = ox + Math.cos(an) * dist, y = oy + Math.sin(an) * dist, s3 = Math.max(.6, m / 1400 * (.5 + R())); g.globalAlpha = (1 - t) * .9; g.fillRect(x, y, s3, s3); }
        const md = g.getImageData(0, 0, w, h).data, d = im.data; for (let i = 0; i < d.length; i += 4) { const al = md[i + 3] / 255; if (!al) continue; d[i] += (255 - d[i]) * al; d[i + 1] += (255 - d[i + 1]) * al; d[i + 2] += (255 - d[i + 2]) * al; d[i + 3] = Math.max(d[i + 3], al * 255); } }
      for (let i = 0; i < v.n; i++) { const t = Math.pow(R(), .6), an = a0 + gauss(R) * sp * .3, dist = t * reach, r = Math.max(1, m * v.sz / 100 * .75 * (.25 + .9 * t) * (.4 + R() * .9));
        drops.push({ x: ox + Math.cos(an) * dist, y: oy + Math.sin(an) * dist, r, ang: an, st: 1 + v.streak / 100 * 3 * (1 - t) * R() }); }
      drops.sort((a, b) => a.r - b.r); renderDrops(im, drops, { refr: .7, shine: 1, shadow: .25, rim: .9, op: 1 }); } },
  /* ----- colour ----- */
  levels: { g: 'Color', t: 'Levels', f: [['lo', 'Shadows (black point)', 0, 250, 0], ['hi', 'Highlights (white point)', 5, 255, 255], ['gm', 'Midtones', .2, 3, 1, .05]], px: (im, v) => { const lo = v.lo, hi = Math.max(lo + 1, v.hi), t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = Math.pow(clamp((i - lo) / (hi - lo), 0, 1), 1 / v.gm) * 255; each(im, (r, g, b) => [t[r], t[g], t[b]]); } },
  exposure: { g: 'Color', t: 'Exposure', f: [['e', 'Exposure (stops)', -3, 3, 0, .05], ['o', 'Offset', -50, 50, 0]], px: (im, v) => { const k = Math.pow(2, v.e); each(im, (r, g, b) => [r * k + v.o, g * k + v.o, b * k + v.o]); } },
  temp: { g: 'Color', t: 'Temperature & tint', f: [['t', 'Temperature (cool – warm)', -100, 100, 0], ['n', 'Tint (green – magenta)', -100, 100, 0]], px: (im, v) => { const t = v.t * .6, n = v.n * .5; each(im, (r, g, b) => [r + t + n * .5, g - n, b - t + n * .5]); } },
  vibrance: { g: 'Color', t: 'Vibrance', f: [['a', 'Vibrance', -100, 100, 40]], px: (im, v) => { const a = v.a / 100; each(im, (r, g, b) => { const mx = Math.max(r, g, b), avg = (r + g + b) / 3, k = a * (1 - Math.abs(mx - avg) / 128) * 1.5; return [r + (r - avg) * k, g + (g - avg) * k, b + (b - avg) * k]; }); } },
  balance: { g: 'Color', t: 'Color balance', f: [['r', 'Cyan – red', -100, 100, 0], ['g', 'Magenta – green', -100, 100, 0], ['b', 'Yellow – blue', -100, 100, 0], ['m', 'Shadows (0) – highlights (100)', 0, 100, 50]], px: (im, v) => { each(im, (r, g, b) => { const l = lum(r, g, b) / 255, w = 1 - Math.abs(l - v.m / 100) * 1.2, k = Math.max(0, w) * .6; return [r + v.r * k, g + v.g * k, b + v.b * k]; }); } },
  bw: { g: 'Color', t: 'Black & white', f: [['r', 'Reds', -50, 150, 40], ['g', 'Greens', -50, 150, 40], ['b', 'Blues', -50, 150, 20], ['c', 'Contrast', 50, 200, 100]], px: (im, v) => { const s = (v.r + v.g + v.b) / 100 || 1; each(im, (r, g, b) => { let y = (r * v.r + g * v.g + b * v.b) / 100 / s; y = (y - 128) * v.c / 100 + 128; return [y, y, y]; }); } },
  duotone: { g: 'Color', t: 'Duotone', f: [['h1', 'Shadow color (hue)', 0, 360, 250], ['h2', 'Highlight color (hue)', 0, 360, 40], ['s', 'Color strength', 0, 100, 70]], px: (im, v) => { const a = hsl2rgb(v.h1, v.s / 100, .18), b = hsl2rgb(v.h2, v.s / 100, .85); each(im, (r, g, bb) => { const t = lum(r, g, bb) / 255; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }); } },
  threshold: { g: 'Color', t: 'Threshold (black & white ink)', f: [['t', 'Level', 1, 254, 128]], px: (im, v) => each(im, (r, g, b) => { const y = lum(r, g, b) >= v.t ? 255 : 0; return [y, y, y]; }) },
  /* ----- blur & sharpen ----- */
  sharpen: { g: 'Blur & sharpen', t: 'Sharpen', f: [['a', 'Amount', 0, 300, 80], ['r', 'Radius', .5, 10, 1.5, .5]], px: (im, v) => { const b = copy(im); V.blurImageData(b, v.r); const d = im.data, s = b.data, k = v.a / 100; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - s[i + c]) * k; } },
  motion: { g: 'Blur & sharpen', t: 'Motion blur', f: [['a', 'Angle', 0, 180, 0], ['d', 'Distance', 1, 120, 20]], px: (im, v) => { const s = copy(im).data, d = im.data, w = im.width, h = im.height, n = Math.max(2, Math.round(v.d)), dx = Math.cos(v.a * Math.PI / 180), dy = Math.sin(v.a * Math.PI / 180);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, a = 0; for (let k = 0; k < n; k++) { const t = k - n / 2, o = at(s, w, h, x + dx * t, y + dy * t), al = s[o + 3]; r += s[o] * al; g += s[o + 1] * al; b += s[o + 2] * al; a += al; } const o = (y * w + x) * 4; if (a) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; } d[o + 3] = a / n; } } },
  zoom: { g: 'Blur & sharpen', t: 'Zoom blur', f: [['a', 'Strength', 1, 100, 25], ['x', 'Center X %', 0, 100, 50], ['y', 'Center Y %', 0, 100, 50]], px: (im, v) => { const s = copy(im).data, d = im.data, w = im.width, h = im.height, cx0 = w * v.x / 100, cy0 = h * v.y / 100, n = 24, k = v.a / 100 * .3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, a = 0; for (let j = 0; j < n; j++) { const f = 1 - k * j / n, o = at(s, w, h, cx0 + (x - cx0) * f, cy0 + (y - cy0) * f), al = s[o + 3]; r += s[o] * al; g += s[o + 1] * al; b += s[o + 2] * al; a += al; } const o = (y * w + x) * 4; if (a) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; } d[o + 3] = a / n; } } },
  bloom: { g: 'Blur & sharpen', t: 'Glow / bloom', f: [['t', 'Brightness that glows', 0, 255, 170], ['r', 'Glow size', 2, 80, 18], ['a', 'Strength', 0, 300, 120]], px: (im, v) => { const g = copy(im), gd = g.data; for (let i = 0; i < gd.length; i += 4) { const y = lum(gd[i], gd[i + 1], gd[i + 2]); if (y < v.t) gd[i] = gd[i + 1] = gd[i + 2] = 0; } V.blurImageData(g, v.r); const d = im.data, k = v.a / 100; for (let i = 0; i < d.length; i += 4) { d[i] += gd[i] * k; d[i + 1] += gd[i + 1] * k; d[i + 2] += gd[i + 2] * k; d[i + 3] = Math.max(d[i + 3], gd[i + 3] ? Math.min(255, lum(gd[i], gd[i + 1], gd[i + 2]) * k) : 0); } } },
  /* ----- stylize ----- */
  vignette: { g: 'Stylize', t: 'Vignette', f: [['a', 'Darkness', 0, 100, 50], ['s', 'Size', 10, 100, 60], ['f', 'Softness', 5, 100, 50]], px: (im, v) => { const w = im.width, h = im.height, d = im.data, r0 = v.s / 100, sf = v.f / 100; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (x / w - .5) * 2, dy = (y / h - .5) * 2, r = Math.hypot(dx, dy) / Math.SQRT2, k = 1 - v.a / 100 * clamp((r - r0 * (1 - sf)) / Math.max(.01, sf), 0, 1), o = (y * w + x) * 4; d[o] *= k; d[o + 1] *= k; d[o + 2] *= k; } } },
  pixelate: { g: 'Stylize', t: 'Pixelate', f: [['s', 'Block size', 2, 80, 12]], px: (im, v) => { const w = im.width, h = im.height, d = im.data, s = v.s | 0; for (let by = 0; by < h; by += s) for (let bx = 0; bx < w; bx += s) { let r = 0, g = 0, b = 0, a = 0, n = 0; for (let y = by; y < Math.min(h, by + s); y++) for (let x = bx; x < Math.min(w, bx + s); x++) { const o = (y * w + x) * 4, al = d[o + 3]; r += d[o] * al; g += d[o + 1] * al; b += d[o + 2] * al; a += al; n++; } const R = a ? r / a : 0, G = a ? g / a : 0, B = a ? b / a : 0, A = a / n; for (let y = by; y < Math.min(h, by + s); y++) for (let x = bx; x < Math.min(w, bx + s); x++) { const o = (y * w + x) * 4; d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = A; } } } },
  halftone: { g: 'Stylize', t: 'Halftone dots', f: [['s', 'Dot spacing', 3, 40, 8], ['a', 'Angle', 0, 90, 45], ['c', 'Keep color (1) / ink (0)', 0, 1, 0]], px: (im, v) => { const w = im.width, h = im.height, s0 = copy(im).data, d = im.data, sp = v.s, an = v.a * Math.PI / 180, ca = Math.cos(an), sa = Math.sin(an);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x * ca + y * sa, w2 = -x * sa + y * ca, cu = (Math.floor(u / sp) + .5) * sp, cw = (Math.floor(w2 / sp) + .5) * sp, px = cu * ca - cw * sa, py = cu * sa + cw * ca, o = at(s0, w, h, px, py), dk = 1 - lum(s0[o], s0[o + 1], s0[o + 2]) / 255, rad = Math.sqrt(dk) * sp * .7, dist = Math.hypot(u - cu, w2 - cw), ink = clamp(rad - dist + .5, 0, 1), q = (y * w + x) * 4;
      if (v.c) { d[q] = 255 - (255 - s0[o]) * ink; d[q + 1] = 255 - (255 - s0[o + 1]) * ink; d[q + 2] = 255 - (255 - s0[o + 2]) * ink; } else { const c = 255 * (1 - ink); d[q] = d[q + 1] = d[q + 2] = c; } } } },
  chroma: { g: 'Stylize', t: 'Chromatic aberration', f: [['a', 'Amount', 0, 40, 6]], px: (im, v) => { const s = copy(im).data, d = im.data, w = im.width, h = im.height, cx0 = w / 2, cy0 = h / 2, k = v.a / Math.max(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (x - cx0) * k, dy = (y - cy0) * k, o = (y * w + x) * 4; d[o] = s[at(s, w, h, x + dx, y + dy)]; d[o + 2] = s[at(s, w, h, x - dx, y - dy) + 2]; } } },
  emboss: { g: 'Stylize', t: 'Emboss', f: [['a', 'Strength', 10, 300, 100]], px: (im, v) => { const k = v.a / 100; conv(im, [-2 * k, -k, 0, -k, 1, k, 0, k, 2 * k]); } },
  edges: { g: 'Stylize', t: 'Sketch lines (from photo)', f: [['a', 'Line strength', 10, 400, 150], ['s', 'Detail', 0, 6, 1, .5]], px: (im, v) => { const H = heightMap(im, v.s), w = im.width, h = im.height, d = im.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = (i, j) => H[clamp(y + j, 0, h - 1) * w + clamp(x + i, 0, w - 1)], gx = g(1, -1) + 2 * g(1, 0) + g(1, 1) - g(-1, -1) - 2 * g(-1, 0) - g(-1, 1), gy = g(-1, 1) + 2 * g(0, 1) + g(1, 1) - g(-1, -1) - 2 * g(0, -1) - g(1, -1), e = clamp(Math.hypot(gx, gy) * v.a / 100, 0, 1), c = 255 * (1 - e), o = (y * w + x) * 4; d[o] = d[o + 1] = d[o + 2] = c; d[o + 3] = 255; } } },
  oil: { g: 'Stylize', t: 'Oil paint', f: [['r', 'Brush size', 1, 8, 3]], px: (im, v) => { // Kuwahara filter
    const s = copy(im).data, d = im.data, w = im.width, h = im.height, r = v.r | 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let best = 1e30, br = 0, bg = 0, bb = 0; for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { let m = [0, 0, 0], q = 0, n = 0; for (let j = 0; j <= r; j++) for (let i = 0; i <= r; i++) { const o = at(s, w, h, x + i * sx, y + j * sy), L = lum(s[o], s[o + 1], s[o + 2]); m[0] += s[o]; m[1] += s[o + 1]; m[2] += s[o + 2]; q += L * L; n++; } const mr = m[0] / n, mg = m[1] / n, mb = m[2] / n, ml = lum(mr, mg, mb), vr = q / n - ml * ml; if (vr < best) { best = vr; br = mr; bg = mg; bb = mb; } } const o = (y * w + x) * 4; d[o] = br; d[o + 1] = bg; d[o + 2] = bb; } } },
  dither: { g: 'Stylize', t: 'Dither (retro)', f: [['n', 'Colors per channel', 2, 8, 2], ['s', 'Pattern size', 1, 6, 1]], px: (im, v) => { const w = im.width, d = im.data, st = 255 / (v.n - 1), ps = v.s | 0; for (let i = 0; i < d.length; i += 4) { const p = i / 4, x = (p % w) / ps | 0, y = (p / w) / ps | 0, t = (bayer[(y & 3) * 4 + (x & 3)] / 16 - .5) * st; for (let c = 0; c < 3; c++) d[i + c] = Math.round((d[i + c] + t) / st) * st; } } },
  /* ----- lighting ----- */
  light: { g: 'Lighting', t: 'Lighting & gloss', f: [['x', 'Light left – right %', -20, 120, 25], ['y', 'Light top – bottom %', -20, 120, 20], ['z', 'Light height', 2, 100, 30], ['i', 'Light strength', 0, 250, 110], ['amb', 'Darkness away from light', 0, 100, 45], ['bump', 'Surface depth', 0, 100, 35], ['soft', 'Surface smoothness', 0, 12, 2, .5], ['gl', 'Gloss (shine)', 0, 150, 45], ['sh', 'Shine sharpness', 2, 120, 30], ['h', 'Light color (hue)', 0, 360, 40], ['s', 'Light color strength', 0, 100, 15]],
    px: (im, v) => {
      const w = im.width, h = im.height, d = im.data, H = heightMap(im, v.soft), lc = hsl2rgb(v.h, v.s / 100, .5 + (1 - v.s / 100) * .5).map(c => c / 255), M = Math.max(w, h), bump = v.bump / 100 * 6;
      const Lx = w * v.x / 100, Ly = h * v.y / 100, Lz = M * v.z / 100, amb = 1 - v.amb / 100, I = v.i / 100, gl = v.gl / 100, sp = v.sh;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4; if (!d[o + 3]) continue;
        const hx = (H[y * w + Math.min(w - 1, x + 1)] - H[y * w + Math.max(0, x - 1)]) * bump, hy = (H[Math.min(h - 1, y + 1) * w + x] - H[Math.max(0, y - 1) * w + x]) * bump;
        let nx = -hx, ny = -hy, nz = 1; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        let lx = Lx - x, ly = Ly - y, lz = Lz; const ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll; lz /= ll;
        const fall = 1 / (1 + (ll / M) * (ll / M) * 1.5), dif = Math.max(0, nx * lx + ny * ly + nz * lz) * fall;
        const hxv = lx, hyv = ly, hzv = lz + 1, hl = Math.hypot(hxv, hyv, hzv), spec = Math.pow(Math.max(0, (nx * hxv + ny * hyv + nz * hzv) / hl), sp) * gl * fall * 255;
        const k = amb + (1 - amb) * dif * I * 1.6;
        d[o] = d[o] * k * (1 - (1 - lc[0]) * (1 - amb) * dif) + spec * lc[0]; d[o + 1] = d[o + 1] * k * (1 - (1 - lc[1]) * (1 - amb) * dif) + spec * lc[1]; d[o + 2] = d[o + 2] * k * (1 - (1 - lc[2]) * (1 - amb) * dif) + spec * lc[2];
      }
    } },
  glossy: { g: 'Lighting', t: 'Glossy coat', f: [['gl', 'Gloss', 0, 200, 90], ['sh', 'Sharpness', 4, 150, 50], ['bump', 'Surface depth', 0, 100, 45], ['a', 'Light angle', 0, 360, 225]],
    px: (im, v) => { const w = im.width, h = im.height, d = im.data, H = heightMap(im, 1.5), b = v.bump / 100 * 8, an = v.a * Math.PI / 180, L = [Math.cos(an) * .55, Math.sin(an) * .55, .64], Hv = [L[0], L[1], L[2] + 1], hl = Math.hypot(...Hv);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (!d[o + 3]) continue; const hx = (H[y * w + Math.min(w - 1, x + 1)] - H[y * w + Math.max(0, x - 1)]) * b, hy = (H[Math.min(h - 1, y + 1) * w + x] - H[Math.max(0, y - 1) * w + x]) * b, nl = Math.hypot(hx, hy, 1), s = Math.pow(Math.max(0, (-hx * Hv[0] - hy * Hv[1] + Hv[2]) / nl / hl), v.sh) * v.gl / 100 * 255; d[o] += s; d[o + 1] += s; d[o + 2] += s; } } },
};
}
