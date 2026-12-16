/* Vela 3D: posable shapes, paint on them, build your own from points, turn pen shapes into 3D, place renders on the canvas.
   Plain WebGL2, no libraries. */
'use strict';
{
const { mk, cx, clamp } = V;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D2R = Math.PI / 180;

/* ================= math (column-major 4x4) ================= */
const M4 = {
  id: () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), m = new Float32Array(16); m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m; },
  ortho(hw, hh, n, f) { const m = M4.id(); m[0] = 1 / hw; m[5] = 1 / hh; m[10] = -2 / (f - n); m[14] = -(f + n) / (f - n); return m; },
  look(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2]; let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
  inv(m) {
    const a = m, o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
    const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!det) return M4.id(); det = 1 / det;
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
    return o;
  },
  rx(a) { const m = M4.id(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  ry(a) { const m = M4.id(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  rz(a) { const m = M4.id(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  tr(x, y, z) { const m = M4.id(); m[12] = x; m[13] = y; m[14] = z; return m; },
  sc(x, y, z) { const m = M4.id(); m[0] = x; m[5] = y; m[10] = z; return m; },
  pt(m, p) { const x = p[0], y = p[1], z = p[2], w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w]; },
  nrm(m) { const i = M4.inv(m); return new Float32Array([i[0], i[4], i[8], i[1], i[5], i[9], i[2], i[6], i[10]]); },
};
const modelOf = (o) => { const l = localOf(o); if (o.parent) { const p = S3.objs.find(x => x.id === o.parent); if (p && p !== o) return M4.mul(modelOf(p), l); } return l; }; // shapes in a group follow the group
const localOf = (o) => M4.mul(M4.tr(...o.pos), M4.mul(M4.ry(o.rot[1] * D2R), M4.mul(M4.rx(o.rot[0] * D2R), M4.mul(M4.rz(o.rot[2] * D2R), M4.sc(...o.scl)))));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/* ================= geometry ================= */
/* polygon triangulation (ear clipping, no holes); pts: [[x,y]], returns index triples */
const earcut = (pts) => {
  const n = pts.length; if (n < 3) return [];
  let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()]; if (area < 0) idx.reverse();
  const tri = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length], a = pts[ia], b = pts[ib], c = pts[ic];
      if (cr(a, b, c) <= 1e-12) continue;
      let ok = true; for (const j of idx) { if (j === ia || j === ib || j === ic) continue; if (inside(pts[j], a, b, c)) { ok = false; break; } }
      if (!ok) continue;
      tri.push([ia, ib, ic]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) { // degenerate leftovers: fan them
      for (let i = 1; i < idx.length - 1; i++) tri.push([idx[0], idx[i], idx[i + 1]]); idx.length = 0; break;
    }
  }
  if (idx.length === 3) tri.push([idx[0], idx[1], idx[2]]);
  return tri;
};
class Geo {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; }
  v(p, n, t) { this.p.push(...p); this.n.push(...n); this.t.push(...t); return this.p.length / 3 - 1; }
  /* parametric patch: f(u,v) -> [p, n]; uv mapped into rect r=[u0,v0,u1,v1] */
  grid(f, nu, nv, r = [0, 0, 1, 1]) {
    const base = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, [p, n] = f(u, v); this.v(p, n, [r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1])]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; this.i.push(a, c, b, b, c, d); }
  }
  /* flat polygon (3D points), uv from projection into rect */
  poly(ps, r = [0, 0, 1, 1]) {
    let nx = 0, ny = 0, nz = 0; for (let i = 0; i < ps.length; i++) { const a = ps[i], b = ps[(i + 1) % ps.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const n = unit([nx, ny, nz]); const ax = Math.abs(n[0]) > .9 ? [0, 1, 0] : [1, 0, 0]; const e1 = unit(crs(ax, n)), e2 = crs(n, e1);
    const p2 = ps.map(p => [dot(p, e1), dot(p, e2)]);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of p2) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const s = Math.max(x1 - x0, y1 - y0) || 1, ow = (s - (x1 - x0)) / 2, oh = (s - (y1 - y0)) / 2;
    const base = this.p.length / 3;
    ps.forEach((p, k) => this.v(p, n, [r[0] + (p2[k][0] - x0 + ow) / s * (r[2] - r[0]), r[1] + (p2[k][1] - y0 + oh) / s * (r[3] - r[1])]));
    for (const [a, b, c] of earcut(p2)) this.i.push(base + a, base + b, base + c);
  }
}
const cell = (i, cols, rows, pad = .01) => { const x = i % cols, y = Math.floor(i / cols); return [(x + pad) / cols, (y + pad) / rows, (x + 1 - pad) / cols, (y + 1 - pad) / rows]; };
const discUV = (r) => (u, v) => [(r[0] + r[2]) / 2 + Math.cos(u * 2 * Math.PI) * v * (r[2] - r[0]) / 2, (r[1] + r[3]) / 2 + Math.sin(u * 2 * Math.PI) * v * (r[3] - r[1]) / 2];
const disc = (g, y, rad, seg, r, up) => {
  const base = g.p.length / 3, uv = discUV(r);
  for (let j = 0; j <= 1; j++) for (let i = 0; i <= seg; i++) { const u = i / seg, a = u * 2 * Math.PI, rr = j ? rad : 0; g.v([Math.cos(a) * rr, y, Math.sin(a) * rr], [0, up, 0], uv(u, j)); }
  for (let i = 0; i < seg; i++) g.i.push(base + i, base + seg + 1 + i, base + seg + 2 + i);
};
/* lathe profile: [[r,y]], sharp corners keep their own normals */
const lathe = (g, prof, seg) => {
  const pts = []; const L = prof.length;
  const segN = (a, b) => { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
  let len = 0; const acc = [0]; for (let i = 1; i < L; i++) { len += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]); acc.push(len); }
  for (let i = 0; i < L; i++) {
    const nPrev = i > 0 ? segN(prof[i - 1], prof[i]) : null, nNext = i < L - 1 ? segN(prof[i], prof[i + 1]) : null;
    const v = len ? acc[i] / len : 0;
    if (nPrev && nNext && nPrev[0] * nNext[0] + nPrev[1] * nNext[1] < Math.cos(35 * D2R)) { pts.push([prof[i], nPrev, v]); pts.push([prof[i], nNext, v]); }
    else { const n = nPrev && nNext ? [nPrev[0] + nNext[0], nPrev[1] + nNext[1]] : (nPrev || nNext); const l = Math.hypot(n[0], n[1]) || 1; pts.push([prof[i], [n[0] / l, n[1] / l], v]); }
  }
  const base = g.p.length / 3;
  for (const [[r, y], [nr, ny], v] of pts) for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); g.v([c * r, y, s * r], [c * nr, ny, s * nr], [i / seg, v]); }
  for (let j = 0; j < pts.length - 1; j++) { if (pts[j][0] === pts[j + 1][0]) continue; for (let i = 0; i < seg; i++) { const a = base + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; g.i.push(a, c, b, b, c, d); } }
};
const extrude = (g, poly, depth) => {
  let area = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const P = area < 0 ? poly.slice().reverse() : poly, n = P.length, z = depth / 2;
  g.poly(P.map(([x, y]) => [x, y, z]), [0, 0, .5, .5]);
  g.poly(P.slice().reverse().map(([x, y]) => [x, y, -z]), [.5, 0, 1, .5]);
  const sn = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
  let per = 0; const acc = [0]; for (let i = 0; i < n; i++) { per += Math.hypot(P[(i + 1) % n][0] - P[i][0], P[(i + 1) % n][1] - P[i][1]); acc.push(per); }
  const vn = (i, side) => { const pr = sn(P[(i - 1 + n) % n], P[i]), nx = sn(P[i], P[(i + 1) % n]); if (pr[0] * nx[0] + pr[1] * nx[1] >= Math.cos(35 * D2R)) { const s = [pr[0] + nx[0], pr[1] + nx[1]], l = Math.hypot(s[0], s[1]) || 1; return [s[0] / l, s[1] / l]; } return side ? nx : pr; };
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], na = vn(i, 1), nb = vn((i + 1) % n, 0), u0 = acc[i] / per, u1 = acc[i + 1] / per, base = g.p.length / 3;
    g.v([a[0], a[1], z], [na[0], na[1], 0], [u0, .52]); g.v([b[0], b[1], z], [nb[0], nb[1], 0], [u1, .52]);
    g.v([a[0], a[1], -z], [na[0], na[1], 0], [u0, .99]); g.v([b[0], b[1], -z], [nb[0], nb[1], 0], [u1, .99]);
    g.i.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
};
/* faces of a built shape: closed loops of its lines (triangles, quads, and flat loops up to 8) */
const findFaces = (pts, edges) => {
  const n = pts.length, adj = Array.from({ length: n }, () => new Set());
  for (const [a, b] of edges) if (a !== b && a < n && b < n) { adj[a].add(b); adj[b].add(a); }
  const faces = [], seen = new Set();
  const chordless = (cyc) => { for (let i = 0; i < cyc.length; i++) for (let j = i + 2; j < cyc.length; j++) { if (i === 0 && j === cyc.length - 1) continue; if (adj[cyc[i]].has(cyc[j])) return false; } return true; };
  const planar = (cyc) => { if (cyc.length <= 3) return true; const ps = cyc.map(i => pts[i]); let nn = [0, 0, 0]; for (let i = 0; i < ps.length; i++) { const a = ps[i], b = ps[(i + 1) % ps.length]; nn[0] += (a[1] - b[1]) * (a[2] + b[2]); nn[1] += (a[2] - b[2]) * (a[0] + b[0]); nn[2] += (a[0] - b[0]) * (a[1] + b[1]); } const l = Math.hypot(...nn); if (l < 1e-9) return false; nn = nn.map(v => v / l); const d0 = dot(nn, ps[0]); let size = 0; for (const p of ps) size = Math.max(size, Math.hypot(...sub(p, ps[0]))); return ps.every(p => Math.abs(dot(nn, p) - d0) < size * .04); };
  let budget = 300000;
  const dfs = (start, cur, path) => {
    if (path.length > 8 || --budget < 0) return;
    for (const nx of adj[cur]) {
      if (nx === start && path.length >= 3) {
        if (path[1] > path[path.length - 1]) continue; // each loop once per direction
        const key = path.slice().sort((a, b) => a - b).join(','); if (seen.has(key)) continue;
        if (chordless(path) && (path.length <= 4 || planar(path))) { if (path.length === 4 && !planar(path)) { seen.add(key); faces.push([path[0], path[1], path[2]], [path[0], path[2], path[3]]); continue; } seen.add(key); faces.push(path.slice()); }
        continue;
      }
      if (nx <= start || path.includes(nx)) continue;
      path.push(nx); dfs(start, nx, path); path.pop();
    }
  };
  for (let s = 0; s < n; s++) dfs(s, s, [s]);
  return faces;
};
/* build geometry for an object; lo = coarse version (for edge lines) */
/* water spray: a burst of droplets leaving a nozzle at the origin and flying along +X, falling a little */
const SPRAY0 = { n: 260, spread: 22, reach: 1.6, size: .025, vary: .6, fall: .35, mist: .5, seed: 7 };
function sprayGeo(g, P0, lo) {
  const P = Object.assign({}, SPRAY0, P0); let st = (P.seed | 0) * 9301 + 49297; const rnd = () => { st = (st * 16807) % 2147483647; return (st - 1) / 2147483646; };
  const gauss = () => { let u = 0; for (let i = 0; i < 3; i++) u += rnd(); return (u - 1.5) / .5; };
  const nU = lo ? 6 : 10, nV = lo ? 4 : 7, sp = P.spread * Math.PI / 180, n = Math.round(P.n), mistN = Math.round(n * P.mist);
  const drop = (c, r, dir, stretch) => { // a droplet: a small ellipsoid stretched along its flight
    const d = unit(dir), up = Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0], a = unit(crs(d, up)), b = crs(a, d);
    g.grid((u, v) => { const th = v * Math.PI, ph = u * 2 * Math.PI, x = Math.sin(th) * Math.cos(ph), y = Math.sin(th) * Math.sin(ph), z = -Math.cos(th);
      const p = [c[0] + (a[0] * x + b[0] * y) * r + d[0] * z * r * stretch, c[1] + (a[1] * x + b[1] * y) * r + d[1] * z * r * stretch, c[2] + (a[2] * x + b[2] * y) * r + d[2] * z * r * stretch];
      return [p, unit([a[0] * x + b[0] * y + d[0] * z / stretch, a[1] * x + b[1] * y + d[1] * z / stretch, a[2] * x + b[2] * y + d[2] * z / stretch])]; }, nU, nV);
  };
  for (let i = 0; i < n + mistN; i++) {
    const mist = i >= n, t = Math.pow(rnd(), mist ? 1.6 : .75), ay = gauss() * sp * .5, az = gauss() * sp * .5, dist = t * P.reach;
    const dir = [Math.cos(ay) * Math.cos(az), Math.sin(az), Math.sin(ay) * Math.cos(az)];
    const c = [dir[0] * dist, dir[1] * dist - P.fall * t * t * P.reach * .5, dir[2] * dist];
    const vel = [dir[0], dir[1] - P.fall * t, dir[2]];
    let r = P.size * (1 - P.vary * rnd()) * (mist ? .35 : .55 + .9 * t); r = Math.max(.002, r);
    drop(c, r, vel, mist ? 1 : 1 + .8 * (1 - t));
  }
}
const build = (o, lo) => {
  const g = new Geo(), k = o.kind, P = o.params || {}, R = lo ? .25 : 1, S = (x) => Math.max(4, Math.round(x * R));
  const TAU = 2 * Math.PI;
  if (k === 'cube') {
    const F = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    F.forEach(([n, u, v], i) => { const c = (a, b) => [n[0] / 2 + u[0] * a + v[0] * b, n[1] / 2 + u[1] * a + v[1] * b, n[2] / 2 + u[2] * a + v[2] * b]; g.poly([c(-.5, -.5), c(.5, -.5), c(.5, .5), c(-.5, .5)], cell(i, 3, 2)); });
  } else if (k === 'sphere') {
    g.grid((u, v) => { const th = v * Math.PI, ph = u * TAU, n = [Math.sin(th) * Math.cos(ph), -Math.cos(th), Math.sin(th) * Math.sin(ph)]; return [n.map(x => x / 2), n]; }, S(64), S(40));
  } else if (k === 'cylinder') {
    const s = S(64);
    g.grid((u, v) => { const a = u * TAU, c = Math.cos(a), si = Math.sin(a); return [[c / 2, v - .5, si / 2], [c, 0, si]]; }, s, 1, [0, 0, 1, .49]);
    disc(g, .5, .5, s, [.005, .505, .495, .995], 1);
    disc(g, -.5, .5, s, [.505, .505, .995, .995], -1);
  } else if (k === 'cone') {
    const s = S(64);
    g.grid((u, v) => { const a = u * TAU, c = Math.cos(a), si = Math.sin(a), r = .5 * (1 - v); return [[c * r, v - .5, si * r], unit([c, .5, si])]; }, s, S(8), [0, 0, 1, .49]);
    disc(g, -.5, .5, s, [.25, .51, .75, .99], -1);
  } else if (k === 'torus') {
    const Rr = .35, r = .15;
    g.grid((u, v) => { const a = u * TAU, b = v * TAU, c = Math.cos(a), s = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return [[(Rr + r * cb) * c, r * sb, (Rr + r * cb) * s], [cb * c, sb, cb * s]]; }, S(72), S(32));
  } else if (k === 'pyramid') {
    const ap = [0, .5, 0], b = [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5]];
    for (let i = 0; i < 4; i++) g.poly([b[(i + 1) % 4], b[i], ap], cell(i, 3, 2));
    g.poly(b.slice(), cell(4, 3, 2));
  } else if (k === 'spray') {
    sprayGeo(g, P, lo);
  } else if (k === 'plane') {
    g.poly([[-.5, 0, .5], [.5, 0, .5], [.5, 0, -.5], [-.5, 0, -.5]]);
  } else if (k === 'extrude') {
    extrude(g, P.poly, P.depth || .3);
  } else if (k === 'lathe') {
    lathe(g, P.profile, S(64));
  } else if (k === 'built') {
    const pts = P.pts || [], faces = findFaces(pts, P.edges || []), cols = Math.max(1, Math.ceil(Math.sqrt(faces.length))), rows = Math.max(1, Math.ceil(faces.length / cols));
    faces.forEach((f, i) => g.poly(f.map(j => pts[j]), cell(i, cols, rows, .03)));
    g.faces = faces.length;
  }
  return g;
};
/* edges worth drawing: outlines and creases, not the hidden diagonals of flat quads */
const featureEdges = (g, crease = .9999) => {
  const key = (i) => `${Math.round(g.p[i * 3] * 1e4)},${Math.round(g.p[i * 3 + 1] * 1e4)},${Math.round(g.p[i * 3 + 2] * 1e4)}`;
  const weld = new Map(), wid = []; for (let i = 0; i < g.p.length / 3; i++) { const k = key(i); if (!weld.has(k)) weld.set(k, weld.size); wid.push(weld.get(k)); }
  const E = new Map();
  for (let t = 0; t < g.i.length; t += 3) {
    const a = g.i[t], b = g.i[t + 1], c = g.i[t + 2], pa = [g.p[a * 3], g.p[a * 3 + 1], g.p[a * 3 + 2]], pb = [g.p[b * 3], g.p[b * 3 + 1], g.p[b * 3 + 2]], pc = [g.p[c * 3], g.p[c * 3 + 1], g.p[c * 3 + 2]];
    const cr = crs(sub(pb, pa), sub(pc, pa)); if (Math.hypot(...cr) < 1e-12) continue; const n = unit(cr);
    for (const [x, y] of [[a, b], [b, c], [c, a]]) { const wa = wid[x], wb = wid[y]; if (wa === wb) continue; const k = wa < wb ? wa + '_' + wb : wb + '_' + wa; let e = E.get(k); if (!e) E.set(k, e = { x, y, ns: [] }); e.ns.push(n); }
  }
  const out = [];
  for (const e of E.values()) {
    let keep = e.ns.length === 1;
    if (!keep) for (let i = 1; i < e.ns.length && !keep; i++) if (Math.abs(dot(e.ns[0], e.ns[i])) < crease) keep = true;
    if (keep) out.push(g.p.slice(e.x * 3, e.x * 3 + 3), g.p.slice(e.y * 3, e.y * 3 + 3));
  }
  return out;
};

/* ================= GL ================= */
const VS_MESH = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in vec3 aCol;
uniform mat4 uVP, uM; uniform mat3 uNM;
out vec3 vW; out vec3 vN; out vec2 vT; out vec3 vC;
void main(){ vec4 w = uM*vec4(aP,1.); vW = w.xyz; vN = uNM*aN; vT = aT; vC = aCol; gl_Position = uVP*w; }`;
const FS_MESH = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in vec2 vT; in vec3 vC;
uniform vec3 uCol, uCam; uniform float uAmb, uId; uniform int uStyle; uniform sampler2D uTex; uniform bool uHasTex;
uniform float uGloss, uMetal, uGlow, uGlass;
uniform int uLN; uniform int uLType[8]; uniform vec3 uLPos[8], uLDir[8], uLCol[8]; uniform vec2 uLCone[8];
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec3 env(vec3 r){ return mix(vec3(.16,.14,.17), vec3(.92,.95,1.), smoothstep(-.25,.65,r.y)) + vec3(1.,.97,.9)*pow(max(r.y,0.),40.)*.6; }
void main(){
  vec3 N = normalize(vN), Vd = normalize(uCam - vW); if (dot(N,Vd) < 0.) N = -N;
  vec3 alb = uCol*vC; if (uHasTex) { vec4 t = texture(uTex, vT); alb = t.rgb + alb*(1.-t.a); }
  float hemi = .78 + .22*N.y; vec3 c = vec3(0.);
  if (uStyle == 2) { c = alb; }
  else {
    vec3 F0 = mix(vec3(.04), alb, uMetal), dif = alb*(1.-uMetal)*(1.-uGlass*.7);
    float sp = exp2(1. + uGloss*11.);
    vec3 sum = vec3(0.);
    for (int i = 0; i < 8; i++) {
      if (i >= uLN) break;
      vec3 L; float att = 1.;
      if (uLType[i] == 0) L = -uLDir[i];
      else { vec3 d = uLPos[i] - vW; float dist = length(d); L = d/max(dist,1e-4); att = 2./(1. + dist*dist*.5);
        if (uLType[i] == 2) att *= smoothstep(uLCone[i].x, uLCone[i].y, dot(-L, uLDir[i])); }
      float nl = max(dot(N,L),0.);
      if (uStyle == 1) { float bnd = nl > .55 ? 1. : nl > .12 ? .55 : .22; sum += alb*bnd*uLCol[i]*att; continue; }
      vec3 H = normalize(L + Vd); float nh = max(dot(N,H),0.), vh = max(dot(Vd,H),0.);
      vec3 F = F0 + (1.-F0)*pow(1.-vh,5.);
      vec3 spec = F*pow(nh, sp)*(sp+8.)/25.*mix(.15, 1., uGloss);
      sum += (dif*nl + spec*nl)*uLCol[i]*att;
    }
    if (uStyle == 1) c = alb*uAmb*hemi + sum*(1.-uAmb);
    else {
      vec3 R = reflect(-Vd, N), Fv = F0 + (1.-F0)*pow(1.-max(dot(N,Vd),0.),5.);
      c = dif*uAmb*hemi + sum*(1.-uAmb*.5) + env(R)*Fv*mix(.08, 1., uGloss*uGloss)*(uAmb*.6+.4) + alb*uGlow*1.6;
      if (uGlass > 0.) { vec3 T = refract(-Vd, N, 1./1.33); if (dot(T,T) < .01) T = R; float rim = pow(1.-max(dot(N,Vd),0.), 2.); c += uGlass*alb*mix(env(T), vec3(.55,.62,.7), .35)*(1.-Fv)*(.7 - .35*rim); }
    }
  }
  o0 = vec4(c,1.); o1 = vec4(N*.5+.5, uId/255.);
}`;
const VS_LINE = `#version 300 es
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec2 aC;
uniform mat4 uVP, uM; uniform vec2 uRes; uniform float uW;
void main(){
  vec4 a = uVP*uM*vec4(aA,1.), b = uVP*uM*vec4(aB,1.);
  a.z -= .0012*a.w; b.z -= .0012*b.w;
  vec2 sa = a.xy/a.w*uRes, sb = b.xy/b.w*uRes; vec2 d = sb - sa; float l = length(d); d = l > 1e-5 ? d/l : vec2(1.,0.);
  vec2 n = vec2(-d.y, d.x);
  vec4 p = aC.x < .5 ? a : b;
  p.xy += (n*aC.y*uW + d*(aC.x < .5 ? -1. : 1.)*uW*.5)/uRes*p.w;
  gl_Position = p;
}`;
const FS_FLAT = `#version 300 es
precision highp float; uniform vec4 uC; layout(location=0) out vec4 o0;
void main(){ o0 = vec4(uC.rgb*uC.a, uC.a); }`;
const VS_DOT = `#version 300 es
layout(location=0) in vec3 aA; layout(location=1) in vec2 aC; layout(location=2) in vec3 aCol;
uniform mat4 uVP, uM; uniform vec2 uRes; uniform float uW; out vec2 vC; out vec3 vCol;
void main(){ vec4 p = uVP*uM*vec4(aA,1.); p.z -= .003*p.w; p.xy += aC*uW/uRes*p.w; vC = aC; vCol = aCol; gl_Position = p; }`;
const FS_DOT = `#version 300 es
precision highp float; in vec2 vC; in vec3 vCol; layout(location=0) out vec4 o0;
void main(){ float r = length(vC); if (r > 1.) discard; float e = smoothstep(1., .82, r); vec3 c = r > .62 ? vec3(1.) : vCol; o0 = vec4(c*e, e); }`;
const VS_GRID = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP; out vec3 vP; void main(){ vP = aP; gl_Position = uVP*vec4(aP,1.); }`;
const FS_GRID = `#version 300 es
precision highp float; in vec3 vP; uniform vec4 uC; uniform vec3 uT; layout(location=0) out vec4 o0;
void main(){ float f = clamp(1. - length(vP.xz - uT.xz)/9., 0., 1.); float a = uC.a*f*f; o0 = vec4(uC.rgb*a, a); }`;
const VS_SHADOW = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP, uM; uniform vec3 uL; uniform float uG; uniform bool uPt;
void main(){ vec4 w = uM*vec4(aP,1.); vec3 p;
  if (uPt) { float k = (uL.y - uG)/max(uL.y - w.y, .02); p = uL + (w.xyz - uL)*min(k, 40.); }
  else { float h = max(w.y - uG, 0.); p = w.xyz - uL*(h/max(uL.y,.15)); }
  p.y = uG + .0015; gl_Position = uVP*vec4(p,1.); }`;
const VS_FULL = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1,-1), vec2(3,-1), vec2(-1,3)); void main(){ gl_Position = vec4(P[gl_VertexID],0,1); }`;
const FS_COMP = `#version 300 es
precision highp float;
uniform sampler2D uCol, uNrm, uDep; uniform int uSS; uniform float uT, uNear, uFar; uniform bool uOrtho, uOutline, uExport;
uniform vec3 uLineCol, uBg, uSelCol; uniform float uSel; uniform vec2 uOff;
out vec4 o;
float lin(float z){ if (uOrtho) return 1. + z*(uFar-uNear); float n = uNear, f = uFar; z = z*2.-1.; return 2.*n*f/(f+n-z*(f-n)); }
float edgeAt(ivec2 p, out float sel){
  ivec2 sz = textureSize(uDep, 0); sel = 0.;
  vec4 nc = texelFetch(uNrm, p, 0); float dc = texelFetch(uDep, p, 0).r; float lc = lin(dc); bool bc = dc >= 1.;
  float e = 0.; int t = int(uT);
  for (int k = 0; k < 8; k++) {
    ivec2 o2 = k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):k==3?ivec2(0,-1):k==4?ivec2(1,1):k==5?ivec2(-1,-1):k==6?ivec2(1,-1):ivec2(-1,1);
    ivec2 q = clamp(p + o2*t, ivec2(0), sz-1);
    vec4 nq = texelFetch(uNrm, q, 0); float dq = texelFetch(uDep, q, 0).r; bool bq = dq >= 1.;
    float ec = 0.;
    if (bc != bq) ec = 1.;
    else if (!bc) {
      if (abs(nc.a - nq.a) > .002) ec = 1.;
      else { float lq = lin(dq); if (abs(lc - lq) > .03*max(lc,lq) + (uOrtho ? .002 : .0)) ec = 1.; if (dot(nc.rgb*2.-1., nq.rgb*2.-1.) < .55) ec = 1.; }
    }
    if (ec > 0.) { e = 1.; if (uSel > 0. && (abs(nc.a*255. - uSel) < .5 || abs(nq.a*255. - uSel) < .5)) sel = 1.; }
  }
  return e;
}
void main(){
  ivec2 base = ivec2(gl_FragCoord.xy - uOff)*uSS;
  vec2 tsz = vec2(textureSize(uCol, 0));
  vec4 c = texture(uCol, (vec2(base) + float(uSS)*.5)/tsz);
  float cov = 0., scov = 0.;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { if (i >= uSS || j >= uSS) continue; float s; float e = edgeAt(base + ivec2(i,j), s); cov += e; scov += s; }
  float n = float(uSS*uSS); cov /= n; scov /= n;
  vec3 rgb; float a;
  if (uExport) { a = c.a; rgb = a > 0. ? c.rgb/a : vec3(0.); }
  else { rgb = c.rgb + uBg*(1.-c.a); a = 1.; }
  if (uOutline && cov > 0.) { rgb = mix(rgb, uLineCol, cov); a = max(a, cov); }
  if (!uExport && scov > 0. && !uOutline) rgb = mix(rgb, uSelCol, scov);
  o = vec4(rgb, a);
}`;
const FS_PICK = `#version 300 es
precision highp float; in vec3 vW; in vec3 vN; in vec2 vT; in vec3 vC; uniform float uId;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec2 t = clamp(vT, 0., 1.); vec2 q = floor(t*65535.); o0 = vec4(floor(q.x/256.), mod(q.x,256.), floor(q.y/256.), mod(q.y,256.))/255.; o1 = vec4(uId/255., 0, 0, 1); }`;

const R3 = {}; // renderer state
const hex3 = (h) => { const [r, g, b] = V.hexToRgb(h); return [r / 255, g / 255, b / 255]; };
function glInit(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, premultipliedAlpha: true });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); } const a = {}; const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); for (let i = 0; i < na; i++) { const nm = gl.getActiveAttrib(p, i).name; a[nm] = gl.getAttribLocation(p, nm); } return { p, u, a }; };
  Object.assign(R3, { gl, P: { mesh: prog(VS_MESH, FS_MESH), line: prog(VS_LINE, FS_FLAT), dot: prog(VS_DOT, FS_DOT), grid: prog(VS_GRID, FS_GRID), shadow: prog(VS_SHADOW, FS_FLAT), comp: prog(VS_FULL, FS_COMP), pick: prog(VS_MESH, FS_PICK) } });
  // unit quad corners for instanced lines and dots
  R3.qbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R3.qbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  R3.dbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R3.dbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const gp = []; for (let i = -20; i <= 20; i++) { gp.push(i * .5, 0, -10, i * .5, 0, 10, -10, 0, i * .5, 10, 0, i * .5); }
  R3.grid = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R3.grid); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gp), gl.STATIC_DRAW); R3.gridN = gp.length / 3;
  gl.vertexAttrib3f(3, 1, 1, 1);
  R3.max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 8192);
  return gl;
}
const tex = (gl, w, h, ifmt, fmt, type, filt) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
function makeTarget(w, h) {
  const gl = R3.gl, t = { w, h };
  t.col = tex(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  t.nrm = tex(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
  t.dep = tex(gl, w, h, gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, gl.NEAREST);
  t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.col, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, t.nrm, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, t.dep, 0);
  return t;
}
const freeTarget = (t) => { if (!t) return; const gl = R3.gl; gl.deleteTexture(t.col); gl.deleteTexture(t.nrm); gl.deleteTexture(t.dep); gl.deleteFramebuffer(t.fb); if (t.out) { gl.deleteTexture(t.out); gl.deleteFramebuffer(t.ofb); } };
/* per-object GPU buffers */
function gpuOf(o) {
  const gl = R3.gl;
  if (o._gpu && o._gpu.ver === o._ver) return o._gpu;
  if (o._gpu) freeGpu(o);
  const M = o.kind === 'model' ? S3.models.get(o.params.model) : null;
  const g = M ? { p: M.geo.pos, n: M.geo.nrm, t: M.geo.uv, c: M.geo.col, i: M.geo.idx } : build(o, false);
  const G = { ver: o._ver, n: g.i.length, faces: g.faces };
  G.vao = gl.createVertexArray(); gl.bindVertexArray(G.vao);
  const buf = (data, loc, size) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); return b; };
  G.bufs = [buf(g.p, 0, 3), buf(g.n, 1, 3), buf(g.t, 2, 2)]; if (g.c) G.bufs.push(buf(g.c, 3, 3));
  G.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.i instanceof Uint32Array ? g.i : new Uint32Array(g.i), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  G.pos = g.p; // for shadows & bounds
  // edge lines are worked out only when something needs them (big models have a lot)
  Object.defineProperty(G, 'lines', { configurable: true, get() {
    let segs;
    if (o.kind === 'built') { segs = []; const P = o.params.pts; for (const [a, b] of o.params.edges) if (P[a] && P[b]) segs.push(P[a], P[b]); }
    else segs = M ? (g.i.length / 3 > 400000 ? [] : featureEdges({ p: g.p, i: g.i }, .94)) : featureEdges(build(o, true));
    const L = lineVao(segs); Object.defineProperty(G, 'lines', { value: L }); G.nl = segs.length / 2; return L;
  } });
  if (o.kind === 'built') { G.lines; }
  o._gpu = G; return G;
}
function lineVao(segs) {
  const gl = R3.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, R3.qbuf); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
  const d = new Float32Array(segs.length * 3); segs.forEach((p, i) => d.set(p, i * 3));
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d.length ? d : new Float32Array(6), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(0, 1);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null); return { vao, b };
}
function freeGpu(o) { const gl = R3.gl, G = o._gpu; if (!G) return; gl.deleteVertexArray(G.vao); G.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteBuffer(G.ib); const d = Object.getOwnPropertyDescriptor(G, 'lines'); if (d && 'value' in d) { gl.deleteVertexArray(d.value.vao); gl.deleteBuffer(d.value.b); } o._gpu = null; }
function texOf(o) {
  if (o._ptex) return o._ptex;
  const gl = R3.gl; if (!o.tex || o.texHide) return null;
  if (!o._gtex) { o._gtex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, o._gtex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); o._dirty = null; }
  else if (o._dirty) {
    const r = o._dirty; o._dirty = null; gl.bindTexture(gl.TEXTURE_2D, o._gtex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (r === true) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, o.tex);
    else { const x = Math.max(0, r.x | 0), y = Math.max(0, r.y | 0), w = Math.min(o.tex.width - x, Math.ceil(r.w) + 2), h = Math.min(o.tex.height - y, Math.ceil(r.h) + 2); if (w > 0 && h > 0) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, cx(o.tex).getImageData(x, y, w, h)); }
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  return o._gtex;
}

/* ================= scene ================= */
const LOOK0 = { style: 'soft', outline: true, outW: 2, outCol: '#1b1220', edges: false, hidden: false, shadow: true, lightAz: 35, lightEl: 50, amb: .35, shine: .25, lens: 40, flat: false, grid: true, frame: true };
const S3 = { models: new Map(), objs: [], sel: null, cam: { yaw: 35, pitch: 22, dist: 4.2, tgt: [0, .5, 0] }, look: Object.assign({}, LOOK0), mode: 'view', moveAxis: 'ground', snap: true, buildH: 0, bsel: -1, texSize: V.isIOS ? 1024 : 2048 };
V.scene3d = S3;
let uid = 1;
const NAMES = { light: 'Light', group: 'Group', model: 'Model', cube: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Torus', pyramid: 'Pyramid', plane: 'Plane', spray: 'Water spray', extrude: 'Extruded shape', lathe: 'Spun shape', built: 'Built shape' };
const restY = { light: 2, group: 0, model: 0, cube: .5, sphere: .5, cylinder: .5, cone: .5, torus: .15, pyramid: .5, plane: 0, spray: .9, extrude: .5, lathe: 0, built: 0 };
const PALETTE = ['#d9d4dc', '#e6b8c9', '#b9d6e8', '#c9e3c2', '#f0dcae', '#d2c4ef'];
function addObj(kind, params, extra) {
  const n = S3.objs.length;
  const o = Object.assign({ id: uid++, name: NAMES[kind] || 'Shape', kind, params: params || {}, pos: [0, restY[kind] ?? .5, 0], rot: [0, 0, 0], scl: [1, 1, 1], color: PALETTE[n % PALETTE.length], visible: true, tex: null, _ver: 1 }, extra || {});
  if (n && !extra?.pos && kind !== 'built') { const a = n * 2.4; o.pos[0] = Math.round(Math.cos(a) * Math.min(2.5, .6 + n * .35) * 4) / 4; o.pos[2] = Math.round(Math.sin(a) * Math.min(2.5, .6 + n * .35) * 4) / 4; }
  S3.objs.push(o); ALL.set(o.id, o); S3.sel = o; return o;
}
const ALL = new Map();
const visW = (o) => { let r = o, k = 0; while (r) { if (!r.visible) return false; if (!r.parent || k++ > 32) return true; r = S3.objs.find(x => x.id === r.parent); } return true; };
const selObj = () => S3.objs.includes(S3.sel) ? S3.sel : null;

/* ================= camera ================= */
const eye = () => { const c = S3.cam, y = c.yaw * D2R, p = c.pitch * D2R; return [c.tgt[0] + Math.cos(p) * Math.sin(y) * c.dist, c.tgt[1] + Math.sin(p) * c.dist, c.tgt[2] + Math.cos(p) * Math.cos(y) * c.dist]; };
/* view-projection; frac = part of the viewport height covered (for the export frame) */
function camVP(w, h, frac = 1) {
  const L = S3.look, e = eye(), view = M4.look(e, S3.cam.tgt, [0, 1, 0]), asp = w / h, near = Math.max(.01, S3.cam.dist * .02), far = S3.cam.dist * 30 + 30;
  let proj;
  if (L.flat) { const hh = S3.cam.dist * Math.tan(L.lens * D2R / 2) * frac; proj = M4.ortho(hh * asp, hh, -S3.cam.dist * 2, far); }
  else proj = M4.persp(2 * Math.atan(Math.tan(L.lens * D2R / 2) * frac), asp, near, far);
  return { vp: M4.mul(proj, view), e, near: L.flat ? -S3.cam.dist * 2 : near, far, ortho: L.flat };
}
/* every light that's on: the built-in sun plus any light shapes */
const aimDir = (o) => { const a = o.rot[0] * D2R, b = o.rot[1] * D2R; return [-Math.sin(b) * Math.sin(a), -Math.cos(a), -Math.cos(b) * Math.sin(a)]; };
const LTYPE = { sun: 0, bulb: 1, spot: 2, flood: 2 };
function gatherLights() {
  const L = S3.look, out = [];
  if (L.sunOn !== false) { const d = lightDir(), k = L.sunPower ?? 1, c = hex3(L.sunColor || '#ffffff'); out.push({ type: 0, pos: [d[0] * 50, d[1] * 50, d[2] * 50], dir: [-d[0], -d[1], -d[2]], col: c.map(v => v * k), cone: [0, 0], shadow: true, soft: .02 }); }
  for (const o of S3.objs) {
    if (o.kind !== 'light' || !o.params.on || !visW(o)) continue; const P = o.params, m = modelOf(o), t = LTYPE[P.type] ?? 1;
    const ang = (P.type === 'flood' ? (P.angle || 70) : (P.angle || 35)) * D2R / 2, edge = P.type === 'flood' ? .35 : .12;
    out.push({ obj: o, type: t, pos: [m[12], m[13], m[14]], dir: aimDir(o), col: hex3(P.color || '#ffffff').map(v => v * (P.power ?? 1)), cone: [Math.cos(ang), Math.cos(ang * (1 - edge))], shadow: P.shadow !== false, soft: P.size ?? .1 });
    if (out.length >= 8) break;
  }
  return out;
}
const MAT0 = { gloss: .3, metal: 0, glow: 0, glass: 0, ior: 1.5 };
const matOf = (o) => Object.assign({}, MAT0, o.mat || {});
const lightDir = () => { const L = S3.look, a = L.lightAz * D2R, e = L.lightEl * D2R; return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]; };

/* ================= drawing a frame ================= */
function drawScene(t, cam, opts) {
  const gl = R3.gl, L = S3.look, P = R3.P;
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [.5, .5, .5, 0]); gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
  const objs = S3.objs.filter(visW);
  const styleN = { soft: 0, toon: 1, flat: 2, wire: 0 }[L.style] ?? 0;
  if (L.style !== 'wire') {
    gl.useProgram(P.mesh.p); const u = P.mesh.u;
    gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform3fv(u.uCam, cam.e); gl.uniform1f(u.uAmb, L.amb); gl.uniform1i(u.uStyle, styleN); gl.uniform1i(u.uTex, 0);
    const LS = gatherLights(), f3 = (k) => { const a = new Float32Array(24); LS.forEach((l, i) => a.set(l[k], i * 3)); return a; };
    gl.uniform1i(u.uLN, LS.length); gl.uniform1iv(u['uLType[0]'], new Int32Array(8).map((_, i) => LS[i] ? LS[i].type : 0));
    gl.uniform3fv(u['uLPos[0]'], f3('pos')); gl.uniform3fv(u['uLDir[0]'], f3('dir')); gl.uniform3fv(u['uLCol[0]'], f3('col'));
    { const a = new Float32Array(16); LS.forEach((l, i) => a.set(l.cone, i * 2)); gl.uniform2fv(u['uLCone[0]'], a); }
    objs.forEach((o, i) => {
      const G = gpuOf(o); if (!G.n) return; const m = modelOf(o);
      gl.uniformMatrix4fv(u.uM, false, m); gl.uniformMatrix3fv(u.uNM, false, M4.nrm(m)); gl.uniform3fv(u.uCol, hex3(o.color)); gl.uniform1f(u.uId, (S3.objs.indexOf(o) + 1) % 255);
      { const mt = matOf(o); gl.uniform1f(u.uGloss, mt.gloss); gl.uniform1f(u.uMetal, mt.metal); gl.uniform1f(u.uGlow, mt.glow); gl.uniform1f(u.uGlass, mt.glass); }
      const tx = texOf(o); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tx); gl.uniform1i(u.uHasTex, tx ? 1 : 0);
      gl.bindVertexArray(G.vao); gl.drawElements(gl.TRIANGLES, G.n, gl.UNSIGNED_INT, 0);
    });
  }
  // from here on only colour is written
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  if (opts.grid && L.grid) {
    gl.useProgram(P.grid.p); gl.uniformMatrix4fv(P.grid.u.uVP, false, cam.vp); gl.uniform4fv(P.grid.u.uC, [.85, .75, .9, .22]); gl.uniform3fv(P.grid.u.uT, S3.cam.tgt);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, R3.grid); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.LINES, 0, R3.gridN); gl.disableVertexAttribArray(0);
  }
  if (L.shadow && L.style !== 'wire') {
    gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.useProgram(P.shadow.p); const u = P.shadow.u; gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform1f(u.uG, 0);
    const LS = gatherLights().filter(l => l.shadow).slice(0, 4), tot = LS.reduce((s, l) => s + Math.max(...l.col), 0) || 1;
    for (const l of LS) {
      if (l.type !== 0 && l.pos[1] <= .05) continue;
      gl.clear(gl.STENCIL_BUFFER_BIT); gl.uniform1i(u.uPt, l.type === 0 ? 0 : 1); gl.uniform3fv(u.uL, l.type === 0 ? [-l.dir[0], -l.dir[1], -l.dir[2]] : l.pos);
      gl.uniform4fv(u.uC, [.05, .02, .07, .32 * Math.min(1, Math.max(...l.col) / tot * 1.2)]);
      for (const o of objs) { if (o.kind === 'light' || matOf(o).glow > .5) continue; const G = gpuOf(o); if (!G.n) continue; gl.uniformMatrix4fv(u.uM, false, modelOf(o)); gl.bindVertexArray(G.vao); gl.drawElements(gl.TRIANGLES, G.n, gl.UNSIGNED_INT, 0); }
    }
    gl.disable(gl.STENCIL_TEST);
  }
  // lines: object edges (wire style / edges option / built shapes)
  const lw = opts.scale || 1, res = [t.w / 2, t.h / 2];
  const lines = (G, m, w, col) => { const L = G.lines; if (!G.nl) return; const u = P.line.u; gl.uniformMatrix4fv(u.uM, false, m); gl.uniform1f(u.uW, w); gl.uniform4fv(u.uC, col); gl.bindVertexArray(L.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, G.nl); };
  gl.useProgram(P.line.p); gl.uniformMatrix4fv(P.line.u.uVP, false, cam.vp); gl.uniform2fv(P.line.u.uRes, res);
  const lc = hex3(L.outCol), wireCol = L.style === 'wire' ? [...hex3(L.outCol === '#1b1220' && !opts.export ? '#f3e9f1' : L.outCol), 1] : [...lc, .9];
  for (const o of objs) {
    const G = gpuOf(o), show = L.style === 'wire' || L.edges || o.kind === 'built' && (!G.faces || opts.editing === o);
    if (!show) continue; const m = modelOf(o), w = Math.max(1, (L.style === 'wire' ? L.outW * .8 : L.outW * .6)) * lw;
    const col = o.kind === 'built' && opts.editing === o ? [.82, .18, .53, 1] : wireCol;
    if (L.hidden || L.style === 'wire') { gl.depthFunc(gl.GREATER); lines(G, m, w * .8, [col[0], col[1], col[2], .28]); gl.depthFunc(gl.LEQUAL); }
    lines(G, m, w, col);
  }
  // ink lines on surfaces
  { const u = P.line.u; gl.useProgram(P.line.p); gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform2fv(u.uRes, res);
    for (const o of objs) { if (!o.inks || !o.inks.length) continue; const m = modelOf(o); gl.uniformMatrix4fv(u.uM, false, m); for (const x of inkVaos(o)) { gl.uniform1f(u.uW, x.w * lw); gl.uniform4fv(u.uC, x.col); gl.bindVertexArray(x.L.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, x.n); } } }
  // build points
  if (opts.editing && S3.mode === 'build') {
    const o = opts.editing, pts = o.params.pts; if (pts.length) {
      const d = new Float32Array(pts.length * 6); pts.forEach((p, i) => { d.set(p, i * 6); d.set(i === S3.bsel ? [.82, .18, .53] : [.24, .16, .28], i * 6 + 3); });
      if (!R3.dotVao) { R3.dotVao = gl.createVertexArray(); R3.dotB = gl.createBuffer(); gl.bindVertexArray(R3.dotVao); gl.bindBuffer(gl.ARRAY_BUFFER, R3.dbuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, R3.dotB); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(0, 1); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 12); gl.vertexAttribDivisor(2, 1); }
      gl.bindVertexArray(R3.dotVao); gl.bindBuffer(gl.ARRAY_BUFFER, R3.dotB); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      gl.useProgram(P.dot.p); gl.uniformMatrix4fv(P.dot.u.uVP, false, cam.vp); gl.uniformMatrix4fv(P.dot.u.uM, false, modelOf(o)); gl.uniform2fv(P.dot.u.uRes, res); gl.uniform1f(P.dot.u.uW, 9 * lw);
      gl.disable(gl.DEPTH_TEST); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pts.length); gl.enable(gl.DEPTH_TEST);
    }
  }
  gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.BLEND);
}
function composite(t, cam, ss, opts) {
  const gl = R3.gl, L = S3.look, P = R3.P.comp, u = P.u;
  gl.useProgram(P.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.col); gl.uniform1i(u.uCol, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.nrm); gl.uniform1i(u.uNrm, 1);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t.dep); gl.uniform1i(u.uDep, 2);
  gl.uniform1i(u.uSS, ss); gl.uniform1f(u.uT, Math.max(1, Math.round(L.outW * (opts.scale || 1) * ss / 2))); gl.uniform1f(u.uNear, cam.near); gl.uniform1f(u.uFar, cam.far);
  gl.uniform1i(u.uOrtho, cam.ortho ? 1 : 0); gl.uniform1i(u.uOutline, L.outline && L.style !== 'wire' ? 1 : 0); gl.uniform1i(u.uExport, opts.export ? 1 : 0);
  gl.uniform3fv(u.uLineCol, hex3(L.outCol)); gl.uniform3fv(u.uBg, opts.bg || [0, 0, 0]); gl.uniform3fv(u.uSelCol, [.82, .18, .53]);
  const so = selObj(); gl.uniform1f(u.uSel, !opts.export && so && S3.mode !== 'paint' && S3.mode !== 'erase' ? (S3.objs.indexOf(so) + 1) % 255 : 0);
  gl.uniform2fv(u.uOff, opts.off || [0, 0]);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
  gl.activeTexture(gl.TEXTURE0);
}

/* ================= workspace UI ================= */
const css = document.createElement('style');
css.textContent = `
#v3d{position:fixed;inset:0;z-index:55;background:#151017;display:grid;grid-template-rows:auto minmax(0,1fr);padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#v3d header{display:flex;align-items:center;gap:6px;padding:8px 10px;background:var(--panel);border-bottom:1px solid var(--line);flex-wrap:wrap}
#v3d header h2{margin:0 8px 0 4px;font-size:17px;font-weight:600}
#v3d .modes{display:flex;gap:2px;background:#0004;border-radius:10px;padding:3px}
#v3d .modes button{padding:7px 11px;border-radius:8px;color:var(--mute);display:flex;align-items:center;gap:6px}
#v3d .modes button.on{background:var(--acc);color:#fff}
#v3d .modes svg{width:18px;height:18px}
#v3d .sp{flex:1}
#v3d .hb{padding:7px 11px;border-radius:8px;color:var(--ink);background:var(--panel2)}
#v3d .hb:disabled{opacity:.4}
#v3d .pri{background:var(--acc);color:#fff;font-weight:600}
#v3d .body{display:grid;grid-template-columns:86px minmax(0,1fr) 300px;min-height:0}
#v3d .adds{display:flex;flex-direction:column;gap:4px;padding:8px 6px;overflow-y:auto;background:var(--panel);border-right:1px solid var(--line);touch-action:pan-y}
#v3d .adds button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 2px;border-radius:10px;color:var(--mute);font-size:11.5px}
#v3d .adds button:hover{background:var(--panel2);color:var(--ink)}
#v3d .adds svg{width:30px;height:30px;stroke-width:1.4}
#v3d .adds h4{margin:4px 0 2px;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#7d6a7a;text-align:center;font-weight:600}
#v3d .view{position:relative;min-width:0;min-height:0;overflow:hidden}
#v3d .view canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
#v3d .view canvas.giz{pointer-events:none}
#v3d .view .frame{position:absolute;pointer-events:none;box-shadow:0 0 0 9999px #0006;outline:1px dashed #ffffff55;border-radius:2px}
#v3d .tip{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);padding:7px 14px;border-radius:18px;background:#000b;color:#e9dfe9;font-size:13px;pointer-events:none;max-width:92%;text-align:center}
#v3d .side{background:var(--panel);border-left:1px solid var(--line);overflow-y:auto;padding:10px 12px 30px;touch-action:pan-y}
#v3d .side h3{margin:14px 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute);font-weight:600}
#v3d .side h3:first-child{margin-top:2px}
#v3d .objs{display:flex;flex-direction:column;gap:3px}
#v3d .ob{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;background:var(--panel2);text-align:left}
#v3d .ob.on{outline:2px solid var(--acc)}
#v3d .ob.multi{background:#d12f8644;outline:1.5px dashed var(--acc)}
#v3d .ob .sw{width:16px;height:16px;border-radius:50%;flex:none;border:1px solid #fff3}
#v3d .ob span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#v3d .ob .eye{opacity:.7;padding:0 4px}
#v3d .row{display:grid;grid-template-columns:78px 1fr 44px;align-items:center;gap:8px;margin:6px 0;font-size:13px}
#v3d .row input[type=range]{width:100%}
#v3d .row output{text-align:right;color:var(--mute);font-variant-numeric:tabular-nums}
#v3d .row2{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
#v3d .row2 .hb{font-size:13px;padding:6px 10px}
#v3d .seg3{display:flex;background:#0004;border-radius:9px;padding:2px;gap:2px;margin:6px 0;flex-wrap:wrap}
#v3d .seg3 button{flex:1;padding:6px 6px;border-radius:7px;color:var(--mute);font-size:13px;white-space:nowrap}
#v3d .seg3 button.on{background:var(--panel2);color:var(--ink);box-shadow:0 0 0 1px var(--line)}
#v3d .chk{display:flex;align-items:center;gap:8px;margin:7px 0;font-size:13px}
#v3d input[type=color]{width:38px;height:28px;border:0;background:none;padding:0}
#v3d .hint{font-size:12.5px;color:var(--mute);margin:6px 0}
#v3d .minibar,#v3d .rsz{display:none}
#v3d.mini{inset:auto;right:18px;bottom:18px;width:var(--mw,400px);height:var(--mh,320px);border-radius:14px;overflow:hidden;box-shadow:0 18px 50px #000c;border:1px solid var(--line);z-index:40;padding:0}
#v3d.mini header .modes,#v3d.mini header [data-h],#v3d.mini header .sp,#v3d.mini .adds,#v3d.mini .side,#v3d.mini .tip,#v3d.mini .frame{display:none}
#v3d.mini header{padding:4px 6px 4px 10px;cursor:move;flex-wrap:nowrap}#v3d.mini header h2{display:block!important;font-size:13px;margin:0}
#v3d.mini .body{grid-template-columns:1fr!important;grid-template-rows:1fr!important}
#v3d.mini .minibar{display:flex;gap:4px;margin-left:auto}#v3d .minibar button{padding:3px 8px;border-radius:6px;background:var(--panel2);font-size:12px}
#v3d.mini .rsz{display:block;position:absolute;left:0;top:0;width:18px;height:18px;cursor:nwse-resize;z-index:5;background:linear-gradient(135deg,#fff6 0 30%,transparent 30%)}
#v3d .camref{position:absolute;pointer-events:none;display:none;object-fit:fill}
@media (max-width:1560px){#v3d .modes button span{display:none}#v3d .modes button{padding:7px 9px}}
@media (max-width:900px){#v3d .body{grid-template-columns:70px minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(150px,38%)}#v3d .side{grid-column:1/-1;border-left:0;border-top:1px solid var(--line)}#v3d .modes button span{display:none}#v3d header h2{display:none}}
`;
document.head.appendChild(css);
const SV = (d) => `<svg class="i" viewBox="0 0 32 32">${d}</svg>`;
const ADD_ICONS = {
  cube: SV('<path d="M16 4 27 10v12L16 28 5 22V10z"/><path d="M5 10l11 6 11-6M16 16v12"/>'),
  sphere: SV('<circle cx="16" cy="16" r="11"/><ellipse cx="16" cy="16" rx="11" ry="4"/><path d="M16 5c-5 5-5 17 0 22" stroke-opacity=".5"/>'),
  cylinder: SV('<ellipse cx="16" cy="8" rx="9" ry="3.5"/><path d="M7 8v16c0 2 4 3.5 9 3.5s9-1.5 9-3.5V8"/>'),
  cone: SV('<path d="M16 4 7 24c0 2 4 3.5 9 3.5s9-1.5 9-3.5z"/><path d="M7 24c0-2 4-3.5 9-3.5s9 1.5 9 3.5" stroke-opacity=".5"/>'),
  torus: SV('<ellipse cx="16" cy="16" rx="12" ry="7"/><ellipse cx="16" cy="15" rx="5" ry="2.2"/>'),
  pyramid: SV('<path d="M16 4 4 24l12 4 12-4z"/><path d="M16 4v24"/>'),
  plane: SV('<path d="M3 20 14 13h15L18 20z"/>'),
  spray: SV('<path d="M4 13h5v6H4z"/><circle cx="14" cy="16" r="1.3"/><circle cx="19" cy="12" r="1.6"/><circle cx="19" cy="20" r="1.4"/><circle cx="24" cy="9" r="1.8"/><circle cx="25" cy="16" r="2"/><circle cx="24" cy="23" r="1.6"/><circle cx="28.5" cy="12.5" r="1.2"/>'),
};
const MODE_IC = {
  pose: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="4" r="2"/><path d="M12 6v7l-4 7M12 13l4 7M7 9l5 1 5-3"/></svg>',
  sculpt: '<svg class="i" viewBox="0 0 24 24"><path d="M4 20c2-5 5-6 8-6s5-3 5-6"/><path d="M15 4l5 5-3 3-5-5z"/><path d="M4 20h6"/></svg>',
  view: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M3 12c3-6 15-6 18 0M3 12c3 6 15 6 18 0"/></svg>',
  move: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3 9 6m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3"/></svg>',
  turn: '<svg class="i" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/></svg>',
  size: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2"/><path d="M9 15l6-6M11 9h4v4"/></svg>',
  paint: '<svg class="i" viewBox="0 0 24 24"><path d="M14 4l6 6-8 8H6v-6z"/><path d="M12 6l6 6"/></svg>',
  erase: '<svg class="i" viewBox="0 0 24 24"><path d="m7 21-4-4L15 5l6 6-10 10z"/><path d="M7 21h14"/></svg>',
  build: '<svg class="i" viewBox="0 0 24 24"><circle cx="5" cy="18" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="16" r="2"/><path d="M6.2 16.4 11 6.8M13 6.8l5 7.4M7 18l10-1.6"/></svg>',
};
const MODES = [['view', 'View'], ['move', 'Move'], ['turn', 'Turn'], ['size', 'Size'], ['sculpt', 'Sculpt'], ['pose', 'Pose'], ['paint', 'Paint'], ['erase', 'Erase'], ['build', 'Build']];
const TIPS = {
  pose_: '',
  pose: 'Auto: Person fits a skeleton · drag a white joint to bend that part · select a joint and press R to turn it',
  sculpt: 'Drag on a shape to sculpt it · Shift = smooth · Alt = dig in · fingers orbit when Pencil-only is on',
  view: 'Drag to orbit · two fingers or right-drag to pan · pinch or scroll to zoom · tap a shape to select it, then drag its arrows to move it',
  move: 'Drag an arrow to move along X (left/right), Y (up/down) or Z (front/back) · hold Shift for fine steps · or drag the shape itself across the floor',
  turn: 'Drag a colored ring to turn the selected shape (green spins, red tips, blue rolls) · or drag the shape itself · Shift snaps to 15°',
  size: 'Drag a corner to resize the selected shape · red handles: width, green: height · or drag the shape up/down',
  paint: 'Paint right onto the shapes with your current Vela brush and color · fingers orbit when Pencil-only is on',
  erase: 'Erase paint from the shapes',
  build: 'Tap the floor to place points · each new point joins the last one · tap a point to join a line to it · tap the selected point again to stop · closed loops become faces',
};

let root = null, gl = null, canvas = null, tgt = null, needs = true, raf = 0, hist = [], redo = [], openedFrom = null;
const req = () => { needs = true; if (!raf && root) raf = requestAnimationFrame(frame); };
V.req3d = req;
function frame() {
  raf = 0; if (!root || !needs || S3.paused) return; needs = false;
  const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ss = dpr >= 2 || w * h > 3e6 ? 1 : 2;
  if (!tgt || tgt.w !== w * ss || tgt.h !== h * ss) { freeTarget(tgt); tgt = makeTarget(w * ss, h * ss); }
  projectPaint();
  const cam = camVP(w, h), so = selObj();
  drawScene(tgt, cam, { grid: true, scale: dpr * ss, editing: S3.mode === 'build' ? so : null });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
  composite(tgt, cam, ss, { bg: [.085, .063, .094], scale: dpr });
  placeFrame(); drawGizmo();
}
/* the dashed frame = what lands on the canvas */
const frameRect = () => { const r = canvas.getBoundingClientRect(), d = V.doc, asp = d.w / d.h, m = .9; let fw = r.width * m, fh = fw / asp; if (fh > r.height * m) { fh = r.height * m; fw = fh * asp; } return { x: (r.width - fw) / 2, y: (r.height - fh) / 2, w: fw, h: fh, frac: fh / r.height }; };
const placeFrame = () => { matchPos();
 const f = $('.frame', root); if (!f) return; f.style.display = S3.look.frame ? '' : 'none'; const q = frameRect(); Object.assign(f.style, { left: q.x + 'px', top: q.y + 'px', width: q.w + 'px', height: q.h + 'px' }); };

/* ---------- history (inside the 3D workspace) ---------- */
const snapState = () => JSON.stringify(S3.objs.map(o => ({ id: o.id, parent: o.parent || 0, mat: o.mat || null, inks: o.inks || null, rig: o.rig || null, name: o.name, kind: o.kind, params: o.params, pos: o.pos, rot: o.rot, scl: o.scl, color: o.color, visible: o.visible, texHide: !!o.texHide })));
let pendingBefore = null;
const begin = () => { if (!pendingBefore) pendingBefore = { s: snapState(), sel: S3.sel && S3.sel.id }; };
const commit = () => {
  if (!pendingBefore) return; const before = pendingBefore; pendingBefore = null; const after = { s: snapState(), sel: S3.sel && S3.sel.id };
  if (before.s === after.s) return;
  hist.push({ undo: () => restore(before), redo: () => restore(after) }); if (hist.length > 60) hist.shift(); redo = []; syncHist();
};
const change = (fn) => { begin(); fn(); commit(); panel(); req(); };
function restore(st) {
  const arr = JSON.parse(st.s), old = ALL;
  S3.objs = arr.map(a => { const o = old.get(a.id); if (o) { const geoSame = JSON.stringify(o.params) === JSON.stringify(a.params) && o.kind === a.kind; Object.assign(o, a); if (!a.parent) delete o.parent; if (!a.rig) delete o.rig; o._inkVer = (o._inkVer || 0) + 1; if (!geoSame) o._ver++; return o; } return Object.assign({ tex: null, _ver: 1 }, a); });
  for (const o of S3.objs) ALL.set(o.id, o);
  S3.sel = S3.objs.find(o => o.id === st.sel) || null; S3.bsel = -1;
  for (const o of S3.objs) if (o.kind === 'model' && (o.rig || S3.models.get(o.params.model)?.rest)) { const M = S3.models.get(o.params.model); if (M) M._rig = null; if (o.rig) applyPose(o); else if (M && M.rest) { M.geo.pos.set(M.rest); M.geo.nrm.set(M.restN); M.rest = null; o._ver++; } }
  panel(); req();
}
const syncHist = () => { if (!root) return; $('[data-h=undo]', root).disabled = !hist.length; $('[data-h=redo]', root).disabled = !redo.length; };
const undo = () => { const h = hist.pop(); if (!h) return; h.undo(); redo.push(h); syncHist(); };
const redoF = () => { const h = redo.pop(); if (!h) return; h.redo(); hist.push(h); syncHist(); };

/* ---------- open / close ---------- */
V.open3D = (opts = {}) => {
  if (opts.empty) opts.add = null;
  if (root) { if (opts.add) addFrom(opts.add); return; }
  if (V.float) V.applyFloat();
  root = document.createElement('div'); root.id = 'v3d';
  root.innerHTML = `<header><h2>3D</h2><div class="modes">${MODES.map(([m, l]) => `<button data-m="${m}" title="${l}${({ move: ' (G)', turn: ' (R)', size: ' (S)' })[m] || ''}">${MODE_IC[m]}<span>${l}</span></button>`).join('')}</div><span class="sp"></span>
    <button class="hb" data-h="mini" title="3D reference panel: a small 3D window that stays over your canvas while you draw">🗗</button><button class="hb" data-h="turn" title="Turntable: export a spinning view as GIF or video">⟳</button><button class="hb" data-h="match" title="Match drawing: show your drawing through the 3D view to line the camera up with it">◐</button>
    <span class="minibar"><button data-mb="full" title="Open the full 3D workspace">⤢ Full</button><button data-mb="close" title="Close">✕</button></span>
    <button class="hb" data-h="undo" title="Undo (Ctrl+Z)">Undo</button><button class="hb" data-h="redo" title="Redo">Redo</button>
    <button class="hb" data-h="guide" title="Put the picture on a faded layer to draw over">Place as guide</button><button class="hb pri" data-h="place" title="Put the picture on a new layer">Place on canvas</button><button class="hb" data-h="done">Done</button></header>
    <div class="body"><div class="adds"><h4>Add</h4>${Object.keys(ADD_ICONS).map(k => `<button data-add="${k}">${ADD_ICONS[k]}${NAMES[k]}</button>`).join('')}<h4>Lights</h4>${[['sun', '☀', 'Sun'], ['bulb', '💡', 'Bulb'], ['spot', '🔦', 'Spot'], ['flood', '▤', 'Flood']].map(([t, i, l]) => `<button data-light="${t}"><span style="font-size:22px;line-height:30px">${i}</span>${l}</button>`).join('')}<h4>Import</h4><button data-imp="1" title="FBX, OBJ (+MTL), GLB/glTF, DAE, BLEND, STL, PLY — select textures too, or a .zip">${SV('<path d="M16 4v15M10 13l6 6 6-6"/><path d="M5 21v5h22v-5"/>')}Import model</button><h4>Make</h4><button data-add="built">${MODE_IC.build.replace('class="i"', 'class="i" style="width:30px;height:30px"')}From points</button></div>
    <div class="view"><canvas></canvas><canvas class="giz"></canvas><canvas class="camref"></canvas><div class="frame"></div><div class="rsz"></div><div class="tip"></div></div><div class="side"></div></div>`;
  document.body.appendChild(root);
  canvas = $('canvas', root);
  try { gl = R3.gl && R3.canvas === canvas ? R3.gl : glInit(canvas); R3.canvas = canvas; } catch (e) { console.error(e); gl = null; }
  if (!gl) { root.remove(); root = null; V.modal(`<h2>3D isn't available</h2><p>This device or browser can't run 3D graphics (WebGL 2). Try updating it.</p><div class="acts"><button class="btn pri" data-x>OK</button></div>`, m => m.querySelector('[data-x]').onclick = V.closeModal); return; }
  // GPU objects belong to the old context
  for (const o of S3.objs) { o._gpu = null; o._gtex = null; } tgt = null; R3.dotVao = null; R3.pick = null;
  $$('[data-m]', root).forEach(b => b.onclick = () => setMode(b.dataset.m));
  $$('[data-light]', root).forEach(b => b.onclick = () => addLight(b.dataset.light));
  $$('[data-add]', root).forEach(b => b.onclick = () => { const k = b.dataset.add; change(() => { const o = addObj(k, k === 'built' ? { pts: [], edges: [] } : k === 'spray' ? Object.assign({}, SPRAY0) : {}); if (k === 'spray') { o.color = '#e8f6ff'; o.mat = Object.assign({}, MAT0, { gloss: .98, glass: 1, ior: 1.33 }); } if (k === 'built') { S3.bsel = -1; setMode('build', true); } }); });
  $('[data-imp]', root).onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.vene,.fbx,.obj,.mtl,.glb,.gltf,.bin,.dae,.blend,.stl,.ply,.zip,image/*'; i.onchange = () => importFiles([...i.files]); i.click(); };
  root.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
  root.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) importFiles(fs); });
  $('[data-h=mini]', root).onclick = () => setMini(true);
  $('[data-mb=full]', root).onclick = () => setMini(false);
  $('[data-mb=close]', root).onclick = () => close3D();
  $('[data-h=turn]', root).onclick = turntableDialog;
  $('[data-h=match]', root).onclick = () => { S3.match = !S3.match; matchRef(); };
  miniDrag();
  $('[data-h=undo]', root).onclick = undo; $('[data-h=redo]', root).onclick = redoF;
  $('[data-h=done]', root).onclick = close3D;
  $('[data-h=place]', root).onclick = () => place(false);
  $('[data-h=guide]', root).onclick = () => place(true);
  hist = []; redo = []; syncHist();
  if (S3.editLayer) { $('[data-h=place]', root).textContent = 'Update layer'; $('[data-h=guide]', root).style.display = 'none'; $('h2', root).textContent = '3D · ' + S3.editLayer.name; }
  bindView();
  if (!S3.objs.length && !opts.add && !opts.empty) { addObj('cube'); }
  if (opts.add) addFrom(opts.add);
  if (opts.mini) setMini(true);
  setMode(opts.add ? 'view' : (S3.mode === 'build' && selObj()?.kind !== 'built' ? 'view' : S3.mode));
  addEventListener('resize', req); addEventListener('keydown', onKey, true);
  req();
};
function close3D() {
  if (!root) return; S3.match = false; endPaint();
  removeEventListener('resize', req); removeEventListener('keydown', onKey, true);
  for (const o of S3.objs) { o._gpu = null; o._gtex = null; }
  const lose = gl && gl.getExtension('WEBGL_lose_context'); freeTarget(tgt); tgt = null; R3.pick = null; if (lose) lose.loseContext();
  R3.gl = null; gl = null; root.remove(); root = null; canvas = null;
  if (S3.editLayer) { S3.editLayer = null; if (S3.stash) { installScene(S3.stash, true); S3.stash = null; } }
  V.emit('hist'); V.req();
}
V.close3D = close3D;
async function importFiles(fs) {
  if (!fs.length) return;
  const tip = $('.tip', root); tip.textContent = 'Loading model…';
  try {
    const res = await V.loadModels(fs, S3.texSize);
    for (const r of res) {
      const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      let off = [0, 0, 0]; if (r.keepPlace) { const P = r.geo.pos; let b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], P[i + a]); b[a + 3] = Math.max(b[a + 3], P[i + a]); } off = [(b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2]; for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) P[i + a] -= off[a]; }
      S3.models.set(id, { geo: r.geo, atlas: r.atlas, name: r.name });
      let o; change(() => { o = addObj('model', { model: id }, { name: r.name.slice(0, 40) || 'Model', color: '#ffffff' }); o.pos = off.slice(); o.players = []; if (r.atlas) { o.tex = mk(S3.texSize, S3.texSize); cx(o.tex).drawImage(r.atlas, 0, 0); } });
      if (r.rig && r.norm) veneRigIn(o, r, off);
      S3.cam.tgt = [o.pos[0], .6, o.pos[2]];
      V.hud(`Imported ${r.name} (${r.tris.toLocaleString()} triangles)`);
      if (r.warn) V.modal(`<h2>Imported ${esc(r.name)}</h2><p>${esc(r.warn)}</p><div class="acts"><button class="btn pri" data-x>OK</button></div>`, m => m.querySelector('[data-x]').onclick = V.closeModal);
      if (r.missing.length) V.modal(`<h2>Some textures are missing</h2><p>${esc(r.name)} uses ${r.missing.map(esc).join(', ')}. Import again and select those image files together with the model (or put everything in a .zip).</p><div class="acts"><button class="btn pri" data-x>OK</button></div>`, m => m.querySelector('[data-x]').onclick = V.closeModal);
    }
  } catch (e) { console.error(e); V.modal(`<h2>Couldn't import that model</h2><p>${esc(e.message || e)}</p><p style="font-size:13px">Vela reads .vene, .fbx, .obj (with .mtl), .glb, .gltf, .dae, .blend, .stl and .ply. For other formats, export from your 3D app as FBX or GLB.</p><div class="acts"><button class="btn pri" data-x>OK</button></div>`, m => m.querySelector('[data-x]').onclick = V.closeModal); }
  tip.textContent = TIPS[S3.mode]; req();
}
/* a skeleton read from a .vene file: Vene turns each bone around its own joint; in Vela a bone turns around its parent joint */
function veneRigIn(o, r, off = [0, 0, 0]) {
  const R0 = r.rig, { c, sc } = r.norm;
  const j = R0.p.map((p, k) => ({ p: [(p[0] - c[0]) * sc - off[0], (p[1] - c[1]) * sc - off[1], (p[2] - c[2]) * sc - off[2]], par: R0.par[k] }));
  const acc = (k) => k < 0 || R0.par[k] < 0 ? [0, 0, 0, 1] : R0.A[R0.par[k]];
  const q = j.map((jj, k) => jj.par < 0 ? [0, 0, 0, 1] : (() => { const a = Q.mul(Q.inv(acc(jj.par)), acc(k)), l = Math.hypot(...a) || 1; return a.map(v => v / l); })());
  o.rig = { j, q, names: R0.names.slice(), mx: (j[0] && j[0].p[0]) || 0 };
  const M = S3.models.get(o.params.model); if (M) { M.rest = null; M._rig = null; } rigBind(o);
  // use Vene's own skin weights where a point matches one of Vene's (Vela's guess stays for the rest)
  if (M && M._rig && R0.wp && R0.wp.length) {
    const key = (x, y, z) => Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000), look = new Map(), wp = R0.wp;
    for (let v = 0; v < wp.length / 3; v++) look.set(key((wp[v * 3] - c[0]) * sc - off[0], (wp[v * 3 + 1] - c[1]) * sc - off[1], (wp[v * 3 + 2] - c[2]) * sc - off[2]), v);
    const J = o.rig.j, velaBone = J.map((jj, b) => { const ch = J.findIndex(x => x.par === b); return ch >= 0 ? ch : jj.par >= 0 ? b : -1; });
    const P = M.rest, { wi, ww } = M._rig; let hit = 0;
    for (let v = 0; v < P.length / 3; v++) {
      const u = look.get(key(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])); if (u === undefined) continue;
      const L = []; for (let s2 = 0; s2 < 2; s2++) { const b = R0.wj[u * 2 + s2], w = R0.ww[u * 2 + s2]; if (b < 0 || !w) continue; const k = velaBone[b]; if (k < 0) continue; const e = L.find(x => x[0] === k); if (e) e[1] += w; else L.push([k, w]); }
      if (!L.length) continue; const t = L.reduce((a2, x) => a2 + x[1], 0); hit++;
      wi[v * 2] = L[0][0]; ww[v * 2] = L[0][1] / t; wi[v * 2 + 1] = L[1] ? L[1][0] : -1; ww[v * 2 + 1] = L[1] ? L[1][1] / t : 0;
    }
    o._veneWeights = hit;
  }
  applyPose(o);
}
V.import3D = (fs) => { V.open3D({ empty: true }); importFiles(fs); };
function addFrom(a) {
  let o; change(() => { o = addObj(a.kind, a.params, a.name ? { name: a.name } : null); if (a.color) o.color = a.color; o.pos[1] = a.kind === 'lathe' ? 0 : .5 * (a.h || 1); });
  S3.cam.tgt = [o.pos[0], .5, o.pos[2]]; S3.cam.dist = Math.max(2.6, Math.min(S3.cam.dist, 4.2)); req();
}
function setMode(m, silent) {
  endPaint(); S3.mode = m;
  if (m === 'build') { const o = selObj(); if (!o || o.kind !== 'built') { begin(); addObj('built', { pts: [], edges: [] }); commit(); S3.bsel = -1; } }
  $$('[data-m]', root).forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('.tip', root).textContent = TIPS[m]; panel(); req();
}
function onKey(e) {
  if (root && root.classList.contains('mini')) return;
  if (!root || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'range') return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z') { e.preventDefault(); e.stopPropagation(); e.shiftKey ? redoF() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); e.stopPropagation(); redoF(); return; }
  if ((k === 'delete' || k === 'backspace') && !mod) { e.preventDefault(); e.stopPropagation(); if (S3.mode === 'build' && S3.bsel >= 0) delPoint(); else delObj(); return; }
  if (S3.rrot) { if (k === 'escape') { e.preventDefault(); e.stopPropagation(); rrotEnd(false); return; } if (k === 'enter') { e.preventDefault(); e.stopPropagation(); rrotEnd(true); return; } if ('xyzt'.includes(k) && k.length === 1) { e.preventDefault(); e.stopPropagation(); const R2 = S3.rrot, nx = k === 't' ? 'twist' : k; R2.axis = R2.axis === nx ? 'view' : nx; turnBone(R2.o, R2.k, R2.q0, R2.axis, R2.ang); V.hud(R2.axis === 'view' ? 'Turning toward you' : R2.axis === 'twist' ? 'Twisting along the bone' : 'Turning around ' + R2.axis.toUpperCase()); return; } }
  if (k === 'r' && !mod && S3.mode === 'pose') { e.preventDefault(); e.stopPropagation(); if (S3.rrot) rrotEnd(true); else rrotStart(); return; }
  if (!mod && S3.mode !== 'pose' && S3.mode !== 'build' && ({ g: 'move', r: 'turn', s: 'size' })[k] && !S3.rrot) { e.preventDefault(); e.stopPropagation(); setMode({ g: 'move', r: 'turn', s: 'size' }[k]); V.hud({ g: 'Move', r: 'Turn', s: 'Size' }[k] + ': drag the handles around the selected shape'); return; }
  if (k === 'escape') { e.preventDefault(); e.stopPropagation(); if (S3.mode === 'build' && S3.bsel >= 0) { S3.bsel = -1; req(); } else close3D(); return; }
  e.stopPropagation(); // keep Vela's own shortcuts out of the 3D view
}

/* ---------- side panel ---------- */
const row = (lab, key, min, max, step, val, unit = '') => `<label class="row"><span>${lab}</span><input type="range" data-r="${key}" min="${min}" max="${max}" step="${step}" value="${val}"><output>${(+val).toFixed(step < 1 ? (step < .1 ? 2 : 1) : 0)}${unit}</output></label>`;
const seg3 = (name, val, opts) => `<div class="seg3" data-s="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
function panel() {
  if (!root) return; const sd = $('.side', root), o = selObj(), L = S3.look, m = S3.mode;
  const keepScroll = sd.scrollTop;
  const multi = S3.multi, rowOf = (x, depth) => `<button class="ob ${x === o ? 'on' : ''} ${multi.has(x.id) ? 'multi' : ''}" data-o="${x.id}" style="${depth ? `margin-left:${depth * 16}px;padding:4px 8px;font-size:13px` : ''}"><i class="sw" style="background:${x.kind === 'group' ? 'transparent;border:1.5px dashed #fff8' : x.color}"></i><span>${x.kind === 'group' ? '▾ ' : ''}${esc(x.name)}${x.kind === 'group' ? ` <small style="opacity:.6">${kidsOf(x).length} parts</small>` : ''}</span><b class="eye" data-vis="${x.id}" title="Show / hide">${x.visible ? '👁' : '–'}</b></button>`;
  const tree = (x, d) => rowOf(x, d) + (x.kind === 'group' ? kidsOf(x).map(k => tree(k, d + 1)).join('') : '');
  let h = `<h3 style="display:flex;align-items:center">Shapes<span style="flex:1"></span><button class="hb" data-a="multiMode" style="font-size:11.5px;padding:3px 8px;${S3.multiMode ? 'background:var(--acc);color:#fff' : ''}" title="Tap several shapes to group or merge them (or hold Shift)">Select several</button></h3><div class="objs">${S3.objs.filter(x => !x.parent || !S3.objs.some(q => q.id === x.parent)).map(x => tree(x, 0)).join('') || '<p class="hint">Add a shape from the left.</p>'}</div>
  ${multi.size >= 2 ? `<div class="row2"><button class="hb pri" data-a="group">Group ${multi.size}</button><button class="hb" data-a="merge" title="Join into one shape you can sculpt across">Merge into one</button></div>` : ''}
  ${o && o.kind === 'group' ? `<div class="row2"><button class="hb" data-a="enterGroup">Edit parts</button><button class="hb" data-a="ungroup">Ungroup</button><button class="hb" data-a="merge">Merge into one</button></div>` : ''}
  ${S3.inGroup ? `<div class="row2"><button class="hb" data-a="leaveGroup">Done editing group</button></div>` : ''}
  <div class="row2"><button class="hb" data-a="exportDlg">Export 3D…</button></div>`;
  if (m === 'paint' || m === 'erase') {
    const b = V.curBrush ? V.brushById(V.toolBrush.brush) : null, tl = S3.ptool || 'brush', pm = S3.pmirror || [false, false, false];
    h += `<h3>${m === 'paint' ? 'Paint' : 'Erase'}</h3>${seg3('ptool', tl, [['brush', 'Brush'], ['ink', 'Ink lines'], ['smudge', 'Smudge'], ['blur', 'Blur'], ['fill', 'Fill']])}
    ${tl === 'ink' ? `${row('Line width', 'inkW', 1, 14, .5, S3.inkW || 3, 'px')}<p class="hint">${m === 'erase' ? 'Tap a line to remove it.' : 'Draw crisp lines that stick to the surface and stay sharp at any zoom.'}</p>${o && o.inks && o.inks.length ? '<div class="row2"><button class="hb" data-a="inkRecolor">Recolor lines to this color</button><button class="hb" data-a="inkClear">Remove all lines</button></div>' : ''}`
      : tl === 'fill' ? `<p class="hint">${m === 'erase' ? 'Tap a shape to clear its paint layer.' : 'Tap a shape to fill its paint layer with the color.'}</p>`
      : `<p class="hint">Brush: <b>${esc(b ? b.name : '')}</b> (change it in Vela's brush library).</p>${row('Size', 'bsize', 1, 300, 1, b ? Math.min(300, Math.round(b.size)) : 20, 'px')}${tl === 'brush' ? row('Opacity', 'bop', .05, 1, .05, b ? b.opacity : 1) : ''}`}
    <div class="row2"><input type="color" data-k="pcolor" value="${V.color}" title="Paint color"><span class="hint" style="margin:0;align-self:center">Paint color</span></div>
    ${tl === 'brush' ? `<div class="row2" style="align-items:center"><span class="hint" style="margin:0 6px 0 0">Mirror</span>${['X', 'Y', 'Z'].map((l, k) => `<button class="hb" data-pmir="${k}" style="min-width:38px;${pm[k] ? 'background:var(--acc);color:#fff' : ''}">${l}</button>`).join('')}</div>` : ''}`;
    if (o && o.kind !== 'light' && o.kind !== 'group') {
      const L = o.players || [];
      h += `<h3>Paint layers on ${esc(o.name)}</h3><div class="objs">${L.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => `<button class="ob ${i === (o.pli || 0) ? 'on' : ''}" data-pl="${i}"><span>${esc(l.name)}</span><b class="eye" data-plv="${i}">${l.vis ? '👁' : '–'}</b></button>`).join('') || '<p class="hint">A layer is made when you first paint.</p>'}</div>
      ${L.length ? row('Layer opacity', 'plop', 0, 1, .05, (L[o.pli || 0] || {}).op ?? 1) : ''}
      <div class="row2"><button class="hb" data-a="plAdd">＋ Layer</button>${L.length ? '<button class="hb" data-a="plUp">↑</button><button class="hb" data-a="plDown">↓</button><button class="hb" data-a="plRename">Rename</button><button class="hb" data-a="plDel">Delete</button>' : ''}</div>
      <div class="row2"><button class="hb" data-a="fillPaint">Fill layer with color</button><button class="hb" data-a="clearPaint">Clear layer</button></div>`;
    }
  }
  if (m === 'build') {
    const pts = o && o.kind === 'built' ? o.params.pts : [];
    h += `<h3>Build</h3><p class="hint">${pts.length} points · ${o && o.kind === 'built' ? o.params.edges.length : 0} lines · ${o && o._gpu && o._gpu.faces || 0} faces</p>
    ${row('Floor height', 'buildH', -2, 4, .05, S3.buildH)}
    <label class="chk"><input type="checkbox" data-k="snap" ${S3.snap ? 'checked' : ''}> Snap to grid</label>
    ${S3.bsel >= 0 && pts[S3.bsel] ? `${row('Point height', 'ph', -2, 4, .05, pts[S3.bsel][1])}<div class="row2"><button class="hb" data-a="delPoint">Delete point</button><button class="hb" data-a="stopChain">Stop line</button></div>` : ''}
    <div class="row2"><button class="hb" data-a="newBuilt">Start a new shape</button>${pts.length ? '<button class="hb" data-a="clearBuilt">Clear points</button>' : ''}</div>
    <p class="hint">Tip: raise <b>Floor height</b> to place points higher up, like building a second floor.</p>`;
  }
  if (m === 'pose') {
    const J = o && o.rig ? o.rig.j : [];
    h += `<h3>Pose</h3><p class="hint">${o && o.kind !== 'light' && o.kind !== 'group' ? (J.length ? `${J.length} joints on ${esc(o.name)}.` : `Give ${esc(o.name)} a skeleton:`) : 'Tap a model first.'}</p>
    <div class="row2"><button class="hb pri" data-a="rigPerson" style="background:var(--acc);color:#fff" title="Fits spine, head, arms and legs inside a standing figure">🧍 Auto: Person</button><button class="hb" data-a="rigChain" title="A bendy chain along the model, for tails, necks, snakes and tentacles">〰 Auto: Chain</button></div>
    <div class="row2"><button class="hb" data-a="rigAdd" style="${S3.rigAdd ? 'background:var(--acc);color:#fff' : ''}">${S3.rigAdd ? '✓ Adding joints' : '＋ Add joints'}</button>${J.length ? `<button class="hb" data-a="rigMove" style="${S3.rigMove ? 'background:var(--acc);color:#fff' : ''}">${S3.rigMove ? '✓ Moving joints' : '✥ Move joints'}</button><button class="hb" data-a="rigReset">Reset pose</button>` : ''}<button class="hb" data-a="rigMirror" title="Left and right sides move together" style="${S3.rigMirror ? 'background:var(--acc);color:#fff' : ''}">${S3.rigMirror ? '✓ Mirror X' : '⇋ Mirror X'}</button></div>
    <p class="hint">${S3.rigAdd ? 'Tap inside the model to add joints: each new joint joins the selected one.' : S3.rigMove ? 'Drag joints to where the model bends (elbows, knees, neck). Turn this off to pose.' : J.length ? 'Drag a white joint to bend that part. The green joint is the root and stays put.' : 'Automatic skeletons work best on a figure standing upright and facing you.'}</p>
    ${J.length ? `<h3>Drag a joint to</h3>${seg3('poseTool', S3.poseTool || 'aim', [['aim', 'Point'], ['rotate', 'Rotate'], ['twist', 'Twist']])}
    <p class="hint">Or select a joint and press <b>R</b>: move the mouse to turn it (X / Y / Z lock an axis, T twists), click to keep, Esc to cancel.</p>
    <h3>Skeleton colors</h3><div class="row2" style="align-items:center"><input type="color" data-k="rigCol" value="${o.rig.col || '#f2c94c'}"><span class="hint" style="margin:0 10px 0 4px">All bones</span>${S3.rigSel >= 0 && J[S3.rigSel] && J[S3.rigSel].par >= 0 ? `<input type="color" data-k="boneCol" value="${(o.rig.bc && o.rig.bc[S3.rigSel]) || o.rig.col || '#f2c94c'}"><span class="hint" style="margin:0 0 0 4px">This bone</span>` : ''}</div>
    ${o.rig.bc && o.rig.bc.some(Boolean) ? '<div class="row2"><button class="hb" data-a="boneColReset">Reset bone colors</button></div>' : ''}
    <div class="row2">${S3.rigSel >= 0 ? '<button class="hb" data-a="rigDel">Delete joint</button>' : ''}<button class="hb" data-a="rigClear">Remove rig</button></div>` : ''}`;
  }
  if (m === 'sculpt') {
    const tris = o && o.kind !== 'group' ? (geoOf(o) || { idx: [] }).idx.length / 3 : 0;
    h += `<h3>Sculpt</h3>${seg3('scBrush', SC.brush, [['draw', 'Draw'], ['smooth', 'Smooth'], ['grab', 'Grab'], ['inflate', 'Inflate']])}${seg3('scBrush', SC.brush, [['flatten', 'Flatten'], ['pinch', 'Pinch'], ['crease', 'Crease']])}
    ${row('Radius', 'scR', 5, 250, 1, SC.radius, 'px')}${row('Strength', 'scS', .05, 1, .05, SC.strength)}
    <label class="chk"><input type="checkbox" data-k="scInv" ${SC.invert ? 'checked' : ''}> Dig in (push inward)</label>
    <div class="row2" style="align-items:center"><span class="hint" style="margin:0 6px 0 0">Mirror</span>${['X', 'Y', 'Z'].map((l, k) => `<button class="hb" data-mir="${k}" style="min-width:38px;${SC.mirror[k] ? 'background:var(--acc);color:#fff' : ''}">${l}</button>`).join('')}</div>
    ${o && o.kind !== 'group' ? `<p class="hint">${Math.round(tris).toLocaleString()} triangles${o.kind !== 'model' ? ' (more detail is added when you start sculpting)' : ''}</p><div class="row2"><button class="hb" data-a="addDetail">Add detail ×4</button></div>` : '<p class="hint">Tap a shape to sculpt it.</p>'}
    <p class="hint">Shift while sculpting smooths · Alt digs in · Mirror copies your strokes to the other side of the shape.</p>`;
  }
  if (m === 'move') h += `<h3>Move</h3>${seg3('moveAxis', S3.moveAxis, [['ground', 'On the floor'], ['up', 'Up / down']])}`;
  if (o && o.kind === 'light') {
    const P = o.params, shapes = S3.objs.filter(x => x.kind !== 'light' && x.kind !== 'group' && !x.parent);
    h += `<h3>${esc(o.name)}</h3><div class="row2"><button class="hb ${P.on ? 'pri' : ''}" data-a="lightToggle" style="${P.on ? 'background:var(--acc);color:#fff' : ''}">${P.on ? 'On' : 'Off'}</button><input type="color" data-k="lcolor" value="${P.color}" title="Light color"><button class="hb" data-a="rename">Rename</button><button class="hb" data-a="dup">Duplicate</button><button class="hb" data-a="del">Delete</button></div>
    ${row('Brightness', 'lpow', 0, 6, .05, P.power)}${P.type === 'spot' || P.type === 'flood' ? row('Beam width', 'lang', 5, 150, 1, P.angle, '°') : ''}${row('Softness', 'lsize', 0, 1, .02, P.size ?? .1)}
    <label class="chk"><input type="checkbox" data-k="lshadow" ${P.shadow !== false ? 'checked' : ''}> Casts shadows</label>
    ${P.type !== 'bulb' ? `<div class="row2" style="align-items:center"><span class="hint" style="margin:0 6px 0 0">Aim at</span><select data-k="laim" style="flex:1;background:var(--panel2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:5px"><option value="">Choose…</option><option value="center">Center of the view</option>${shapes.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>` : ''}
    <p class="hint">Drag the arrows to move the light${P.type !== 'bulb' ? '; use Turn mode on its icon to point it' : ''}.</p>`;
  } else if (o) {
    const mt = matOf(o), presets = [['matte', 'Matte'], ['plastic', 'Plastic'], ['glossy', 'Glossy'], ['metal', 'Metal'], ['chrome', 'Chrome'], ['gold', 'Gold'], ['glass', 'Glass'], ['glow', 'Glow']];
    h += `<h3>Material</h3><div class="seg3" data-s="matPreset" style="flex-wrap:wrap">${presets.map(([k, l]) => `<button data-v="${k}" style="flex:0 0 23%">${l}</button>`).join('')}</div>
    ${row('Gloss', 'mgloss', 0, 1, .02, mt.gloss)}${row('Metal', 'mmetal', 0, 1, .02, mt.metal)}${row('Glass', 'mglass', 0, 1, .02, mt.glass)}${row('Glow', 'mglow', 0, 2, .05, mt.glow)}
    <p class="hint">Glass bends light in the realistic render. Glow makes a shape light up its surroundings there too.</p>`;
    const tx = texInfo(o);
    if (tx.any && !tx.size) h += `<h3>Texture</h3><p class="hint">No texture image. Its colors come from the model file's materials.</p><div class="row2"><button class="hb" data-a="colRemove">Remove material colors</button></div>`;
    else if (tx.any) h += `<h3>Texture</h3>
    <div class="row2" style="align-items:center;gap:10px"><canvas data-texthumb width="72" height="72" title="Click to view" style="width:72px;height:72px;border-radius:8px;border:1px solid var(--line);cursor:zoom-in;background:repeating-conic-gradient(#3a3340 0 25%,#2a242f 0 50%) 0 0/12px 12px"></canvas>
      <span class="hint" style="margin:0">${tx.base ? 'Texture from the model file' : 'Painted texture'}${tx.layers ? ` + ${tx.layers} paint layer${tx.layers > 1 ? 's' : ''}` : ''}<br>${tx.size} × ${tx.size} px${tx.cols ? '<br>Plus colors from its materials' : ''}</span></div>
    <div class="row2"><button class="hb" data-a="texView">View…</button><button class="hb" data-a="texHide" style="${o.texHide ? 'background:var(--acc);color:#fff' : ''}">${o.texHide ? '✓ Hidden' : 'Hide'}</button><button class="hb" data-a="texSave">Save PNG</button></div>
    <div class="row2">${tx.base || tx.own ? '<button class="hb" data-a="texRemove">Remove texture</button>' : ''}${tx.cols ? '<button class="hb" data-a="colRemove">Remove material colors</button>' : ''}</div>
    <p class="hint">Hide only changes the view (and exports). Remove takes the texture off the model, your paint layers stay. Undo brings it back.</p>`;
  }
  if (o && o.kind !== 'light') {
    h += `<h3>${esc(o.name)}</h3><div class="row2"><input type="color" data-k="ocolor" value="${o.color}" title="Shape color"><button class="hb" data-a="rename">Rename</button><button class="hb" data-a="dup">Duplicate</button><button class="hb" data-a="del">Delete</button></div>
    ${row('Width', 's0', .05, 6, .05, o.scl[0])}${row('Height', 's1', .05, 6, .05, o.scl[1])}${row('Depth', 's2', .05, 6, .05, o.scl[2])}
    ${row('Spin', 'r1', -180, 180, 1, o.rot[1], '°')}${row('Tip', 'r0', -180, 180, 1, o.rot[0], '°')}${row('Roll', 'r2', -180, 180, 1, o.rot[2], '°')}
    ${o.kind === 'extrude' ? row('Thickness', 'depth', .02, 3, .01, o.params.depth) : ''}
    ${o.kind !== 'spray' && o.kind !== 'group' && !(o.params && o.params.wet) ? (() => { const w = wetOf(o), P = Object.assign({}, WET0, w ? w.params.wet : {}); return `<h3>Water droplets</h3>${w ? `${row('Droplets', 'wt_n', 5, 1500, 5, P.n)}${row('Drop size', 'wt_size', .2, 4, .05, P.size)}${row('Size variety', 'wt_vary', 0, .95, .05, P.vary)}${row('Gather on top', 'wt_top', 0, 1, .05, P.top)}<div class="row2"><button class="hb" data-a="wetSeed">Shuffle</button><button class="hb" data-a="wetHide">${w.visible ? 'Hide' : 'Show'}</button><button class="hb" data-a="wetDel">Remove droplets</button></div>` : '<div class="row2"><button class="hb pri" data-a="wetAdd">💧 Add droplets</button></div>'}<div class="row2"><button class="hb" data-a="wetPaint">Paint droplets on texture</button></div><p class="hint">Add droplets puts clear water beads on the surface; they move with the shape and look real in the realistic render. Paint droplets adds them to a new paint layer instead (no 3D, works in any view).</p>`; })() : ''}
    ${o.kind === 'spray' ? (() => { const P = Object.assign({}, SPRAY0, o.params); return `<h3>Water spray</h3>${row('Droplets', 'sp_n', 10, 1500, 10, P.n)}${row('Spread', 'sp_spread', 2, 90, 1, P.spread, '°')}${row('Reach', 'sp_reach', .2, 5, .05, P.reach)}${row('Drop size', 'sp_size', .004, .08, .002, P.size)}${row('Size variety', 'sp_vary', 0, .95, .05, P.vary)}${row('Fall (gravity)', 'sp_fall', 0, 2, .05, P.fall)}${row('Fine mist', 'sp_mist', 0, 2, .05, P.mist)}<div class="row2"><button class="hb" data-a="spSeed">Shuffle droplets</button></div><p class="hint">The spray leaves the small dot and flies along the red X arrow. Turn it with the rings in Turn mode. Droplets are clear water (Glass material): they bend light in the realistic render.</p>`; })() : ''}
    <div class="row2"><button class="hb" data-a="ground">Sit on floor</button><button class="hb" data-a="resetXf">Reset turn &amp; size</button></div>`;
  }
  h += `<h3>Look</h3>${seg3('style', L.style, [['soft', 'Soft'], ['toon', 'Toon'], ['flat', 'Flat'], ['wire', 'Wire']])}
    <label class="chk"><input type="checkbox" data-k="outline" ${L.outline ? 'checked' : ''}> Ink outline</label>
    ${row('Line width', 'outW', 1, 10, .5, L.outW, 'px')}
    <div class="row2"><input type="color" data-k="outCol" value="${L.outCol}"><span class="hint" style="margin:0;align-self:center">Line color</span></div>
    <label class="chk"><input type="checkbox" data-k="edges" ${L.edges ? 'checked' : ''}> Show edges</label>
    <label class="chk"><input type="checkbox" data-k="hidden" ${L.hidden ? 'checked' : ''}> Show hidden lines (construction)</label>
    <label class="chk"><input type="checkbox" data-k="shadow" ${L.shadow ? 'checked' : ''}> Shadow on the floor</label>
    <h3>Main sun</h3><label class="chk"><input type="checkbox" data-k="sunOn" ${L.sunOn !== false ? 'checked' : ''}> Sun on</label>${row('Direction', 'lightAz', -180, 180, 1, L.lightAz, '°')}${row('Height', 'lightEl', 5, 90, 1, L.lightEl, '°')}${row('Brightness', 'sunPower', 0, 4, .05, L.sunPower ?? 1)}<div class="row2"><input type="color" data-k="sunColor" value="${L.sunColor || '#ffffff'}"><span class="hint" style="margin:0;align-self:center">Sun color</span></div>${row('Fill light', 'amb', 0, 1, .05, L.amb)}<button class="hb pri" data-a="render" style="width:100%;margin-top:8px;background:var(--acc);color:#fff">✨ Realistic render…</button>
    <h3>Camera</h3>${row('Lens', 'lens', 10, 100, 1, L.lens, '°')}
    ${S3.match ? row('Drawing shows', 'matchOp', .1, .9, .05, S3.matchOp ?? .5) : ''}
    <label class="chk"><input type="checkbox" data-k="flat" ${L.flat ? 'checked' : ''}> Flat view (no perspective)</label>
    <label class="chk"><input type="checkbox" data-k="grid" ${L.grid ? 'checked' : ''}> Floor grid</label>
    <label class="chk"><input type="checkbox" data-k="frame" ${L.frame ? 'checked' : ''}> Show canvas frame</label>
    <div class="row2"><button class="hb" data-a="front">Front</button><button class="hb" data-a="side">Side</button><button class="hb" data-a="top">Top</button><button class="hb" data-a="threeq">¾ view</button></div>`;
  sd.innerHTML = h; sd.scrollTop = keepScroll;
  { const tc = $('[data-texthumb]', sd), so2 = selObj(); if (tc && so2) { const src = texShown(so2); if (src) cx(tc).drawImage(src, 0, 0, 72, 72); tc.onclick = () => ACTS.texView(); } }
  $$('[data-o]', sd).forEach(b => b.onclick = (e) => { if (e.target.dataset.vis) return; const x = S3.objs.find(q => q.id === +b.dataset.o); if (e.shiftKey || e.ctrlKey || e.metaKey || S3.multiMode) { const r = rootOf(x); if (S3.multi.has(r.id)) S3.multi.delete(r.id); else S3.multi.add(r.id); S3.sel = r; panel(); req(); return; } S3.multi.clear(); S3.inGroup = x.parent ? rootOf(x).id : 0; S3.sel = x; S3.bsel = -1; if (S3.mode === 'build' && S3.sel.kind !== 'built') setMode('view'); else { panel(); req(); } });
  $$('[data-vis]', sd).forEach(b => b.onclick = () => { const x = S3.objs.find(q => q.id === +b.dataset.vis); change(() => x.visible = !x.visible); });
  $$('[data-s]', sd).forEach(s => s.onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; const n = s.dataset.s; if (n === 'moveAxis') S3.moveAxis = v; else if (n === 'scBrush') SC.brush = v; else if (n === 'poseTool') S3.poseTool = v; else if (n === 'ptool') S3.ptool = v; else if (n === 'matPreset') { const so = selObj(); if (so) change(() => { so.mat = Object.assign({}, MAT0, MATP[v]); }); return; } else L[n] = v; panel(); req(); });
  $$('[data-mir]', sd).forEach(b => b.onclick = () => { const k = +b.dataset.mir; SC.mirror[k] = !SC.mirror[k]; panel(); });
  $$('[data-pmir]', sd).forEach(b => b.onclick = () => { const k = +b.dataset.pmir; S3.pmirror = S3.pmirror || [false, false, false]; S3.pmirror[k] = !S3.pmirror[k]; panel(); });
  $$('[data-pl]', sd).forEach(b => b.onclick = (e) => { const so = selObj(); if (!so) return; if (e.target.dataset.plv != null) { const l = so.players[+e.target.dataset.plv]; l.vis = !l.vis; PL.comp(so); panel(); return; } so.pli = +b.dataset.pl; panel(); });
  $$('[data-r]', sd).forEach(i => {
    const out = i.nextElementSibling, k = i.dataset.r;
    i.oninput = () => {
      const v = +i.value; out.textContent = v.toFixed(+i.step < 1 ? (+i.step < .1 ? 2 : 1) : 0) + (out.textContent.match(/[°px]+$/) || [''])[0];
      const so = selObj();
      if (k in L) L[k] = v;
      else if (k === 'buildH') S3.buildH = v;
      else if (k === 'scR') SC.radius = v; else if (k === 'scS') SC.strength = v; else if (k === 'inkW') S3.inkW = v;
      else if (k === 'plop' && so && so.players) { const l = so.players[so.pli || 0]; if (l) { l.op = v; PL.comp(so); } }
      else if (k === 'sunPower') L.sunPower = v; else if (k === 'matchOp') { S3.matchOp = v; matchPos(); }
      else if (so && so.kind === 'light' && ['lpow', 'lang', 'lsize'].includes(k)) { begin(); so.params = Object.assign({}, so.params, { [{ lpow: 'power', lang: 'angle', lsize: 'size' }[k]]: v }); }
      else if (so && ['mgloss', 'mmetal', 'mglass', 'mglow'].includes(k)) { begin(); so.mat = Object.assign(matOf(so), { [k.slice(1)]: v }); }
      else if (k === 'bsize' || k === 'bop') { const b = V.brushById(V.toolBrush.brush); if (b) { b[k === 'bsize' ? 'size' : 'opacity'] = v; V.ui && V.ui.syncSliders && V.ui.syncSliders(); } }
      else if (so) { begin(); if (k[0] === 's' && k.length === 2) so.scl[+k[1]] = v; else if (k[0] === 'r' && k.length === 2) so.rot[+k[1]] = v; else if (k === 'depth') { so.params = Object.assign({}, so.params, { depth: v }); so._ver++; } else if (k.startsWith('wt_') && wetOf(so)) { const w = wetOf(so); w.params = Object.assign({}, w.params, { wet: Object.assign({}, WET0, w.params.wet, { [k.slice(3)]: v }) }); clearTimeout(V._wetT); V._wetT = setTimeout(() => { wetBuild(so, w); req(); }, 60); } else if (k.startsWith('sp_') && so.kind === 'spray') { so.params = Object.assign({}, SPRAY0, so.params, { [k.slice(3)]: v }); so._ver++; } else if (k === 'ph' && S3.bsel >= 0) { so.params.pts[S3.bsel][1] = v; so._ver++; } }
      req();
    };
    i.onchange = () => { commit(); if (k === 'ph') panel(); };
  });
  $$('[data-k]', sd).forEach(i => {
    const k = i.dataset.k;
    if (i.type === 'checkbox') i.onchange = () => { if (k === 'snap') S3.snap = i.checked; else if (k === 'scInv') SC.invert = i.checked; else if (k === 'lshadow') { const so = selObj(); begin(); so.params = Object.assign({}, so.params, { shadow: i.checked }); commit(); } else L[k] = i.checked; panel(); req(); };
    else i.oninput = () => { const so = selObj(); if (k === 'ocolor' && so) { begin(); so.color = i.value; } else if (k === 'pcolor') { if (V.setColor) V.setColor(i.value); else V.color = i.value; } else if (k === 'outCol') L.outCol = i.value; else if (k === 'rigCol' && so && so.rig) { begin(); so.rig = Object.assign({}, so.rig, { col: i.value }); } else if (k === 'boneCol' && so && so.rig && S3.rigSel >= 0) { begin(); const bc = (so.rig.bc || []).slice(); bc[S3.rigSel] = i.value; if (S3.rigMirror) { const m = rigMate(so, S3.rigSel); if (m >= 0) bc[m] = i.value; } so.rig = Object.assign({}, so.rig, { bc }); } else if (k === 'sunColor') L.sunColor = i.value; else if (k === 'lcolor' && so) { begin(); so.params = Object.assign({}, so.params, { color: i.value }); } else if (k === 'laim' && so && i.value) { aimAt(so, i.value); commit(); panel(); } req(); };
    if (i.type === 'color') i.onchange = () => { commit(); panel(); };
  });
  $$('[data-a]', sd).forEach(b => b.onclick = () => ACTS[b.dataset.a]());
}
const delObj = () => { const o = selObj(); if (!o) return; change(() => { const gone = new Set([o, ...allKids(o)]); S3.objs = S3.objs.filter(x => !gone.has(x)); S3.sel = null; S3.multi.clear(); }); };
const delPoint = () => {
  const o = selObj(); if (!o || o.kind !== 'built' || S3.bsel < 0) return; const i = S3.bsel;
  change(() => { const P = o.params; P.pts.splice(i, 1); P.edges = P.edges.filter(([a, b]) => a !== i && b !== i).map(([a, b]) => [a > i ? a - 1 : a, b > i ? b - 1 : b]); o._ver++; S3.bsel = -1; });
};
const VIEWS = { front: [0, 8], side: [90, 8], top: [0, 89], threeq: [35, 22] };
const MATP = { matte: { gloss: .05 }, plastic: { gloss: .45 }, glossy: { gloss: .85 }, metal: { gloss: .6, metal: 1 }, chrome: { gloss: .97, metal: 1 }, gold: { gloss: .8, metal: 1 }, glass: { gloss: .98, glass: 1 }, glow: { gloss: .2, glow: 1.2 } };
function addLight(type) {
  const so = selObj(), tgt = so && so.kind !== 'light' ? (() => { const m = modelOf(so); return [m[12], m[13] + .4, m[14]]; })() : [S3.cam.tgt[0], .5, S3.cam.tgt[2]];
  const n = S3.objs.filter(o => o.kind === 'light').length, a = (n * 1.7 + .6);
  const pos = { sun: [Math.cos(a) * 3, 4, Math.sin(a) * 3], bulb: [tgt[0] + Math.cos(a) * 1.2, 1.6, tgt[2] + Math.sin(a) * 1.2], spot: [tgt[0] + Math.cos(a) * 2, 2.8, tgt[2] + Math.sin(a) * 2], flood: [tgt[0] + Math.cos(a) * 2.6, 2.2, tgt[2] + Math.sin(a) * 2.6] }[type];
  const P = { type, on: true, color: type === 'bulb' ? '#ffd9a0' : '#ffffff', power: { sun: .8, bulb: 1.4, spot: 2.2, flood: 1.6 }[type], angle: type === 'flood' ? 80 : 35, size: type === 'sun' ? .03 : .12, shadow: true };
  let o; change(() => { o = addObj('light', P, { name: { sun: 'Sun', bulb: 'Bulb', spot: 'Spotlight', flood: 'Flood light' }[type], pos, color: '#ffffff' }); aimAtPoint(o, tgt); });
  V.hud(type === 'bulb' ? 'Bulb added: drag its arrows to move it' : `${o.name} added, pointing at ${so && so.kind !== 'light' ? so.name : 'the middle'}`);
}
function aimAtPoint(o, t) { const m = modelOf(o), d = unit([t[0] - m[12], t[1] - m[13], t[2] - m[14]]); o.rot = [Math.round(Math.acos(clamp(-d[1], -1, 1)) / D2R * 10) / 10, Math.round(Math.atan2(-d[0], -d[2]) / D2R * 10) / 10, 0]; }
function aimAt(o, what) { begin(); if (what === 'center') aimAtPoint(o, S3.cam.tgt); else { const x = S3.objs.find(q => q.id === +what); if (x) { const m = modelOf(x); aimAtPoint(o, [m[12], m[13] + .3, m[14]]); } } }
const ACTS = {
  wetAdd: () => { const o = selObj(); if (!o) return; change(() => { wetBuild(o, null); }); V.hud('Droplets added: try the realistic render to see the water'); },
  wetSeed: () => { const o = selObj(), w = o && wetOf(o); if (!w) return; change(() => { w.params = Object.assign({}, w.params, { wet: Object.assign({}, WET0, w.params.wet, { seed: 1 + Math.floor(Math.random() * 99999) }) }); }); wetBuild(o, w); req(); },
  wetHide: () => { const o = selObj(), w = o && wetOf(o); if (w) change(() => { w.visible = !w.visible; }); },
  wetDel: () => { const o = selObj(), w = o && wetOf(o); if (w) change(() => { S3.objs = S3.objs.filter(x => x !== w); }); },
  wetPaint: () => { const o = selObj(); if (!o) return; wetPaint(o); V.hud('Droplets painted on a new layer “Water droplets” (see Paint mode for layers)'); },
  spSeed: () => { const o = selObj(); if (o && o.kind === 'spray') change(() => { o.params = Object.assign({}, SPRAY0, o.params, { seed: 1 + Math.floor(Math.random() * 99999) }); o._ver++; }); },
  texView: () => { const o = selObj(); if (o && texShown(o)) texViewer(o); else V.hud('This shape has no texture image, only colors'); },
  texHide: () => { const o = selObj(); if (!o) return; change(() => { o.texHide = !o.texHide; }); V.hud(o.texHide ? 'Texture hidden' : 'Texture shown'); },
  texSave: () => { const o = selObj(), t = o && texShown(o); if (!t) { V.hud('No texture image to save'); return; } const c = t.toBlob ? t : (() => { const n = mk(t.width, t.height); cx(n).drawImage(t, 0, 0); return n; })(); c.toBlob(b => V.saveFile(`${o.name.replace(/[^\w\- ]+/g, '').trim() || 'texture'} texture.png`, b), 'image/png'); },
  texRemove: () => { const o = selObj(); if (o) { texRemove(o); V.hud('Texture removed (Undo brings it back)'); } },
  colRemove: () => { const o = selObj(); if (o) { colRemove(o); V.hud('Material colors removed (Undo brings them back)'); } },
  boneColReset: () => { const o = selObj(); if (o && o.rig) change(() => { o.rig = Object.assign({}, o.rig, { bc: null }); }); },
  rigPerson: () => autoRig('person'), rigChain: () => autoRig('chain'),
  rigMirror: () => { S3.rigMirror = !S3.rigMirror; V.hud(S3.rigMirror ? 'Mirror on: adding, moving, posing and coloring one side does the other side too' : 'Mirror off'); panel(); req(); },
  rigMove: () => { S3.rigMove = !S3.rigMove; if (S3.rigMove) S3.rigAdd = false; panel(); },
  inkRecolor: () => { const o = selObj(); if (o && o.inks && o.inks.length) change(() => { o.inks = o.inks.map(s2 => Object.assign({}, s2, { c: V.color })); o._inkVer = (o._inkVer || 0) + 1; }); },
  rigAdd: () => { S3.rigAdd = !S3.rigAdd; if (S3.rigAdd) S3.rigMove = false; const o = selObj(); if (S3.rigAdd && o && posed(o)) { change(() => { o.rig = Object.assign({}, o.rig, { q: o.rig.q.map(() => [0, 0, 0, 1]) }); }); applyPose(o); } panel(); req(); },
  rigReset: () => { const o = selObj(); if (!o || !o.rig) return; change(() => { o.rig = Object.assign({}, o.rig, { q: o.rig.q.map(() => [0, 0, 0, 1]) }); }); applyPose(o); },
  rigDel: () => { const o = selObj(); if (!o || !o.rig || S3.rigSel < 0) return; const kill = new Set([S3.rigSel]); if (S3.rigMirror) { const m = rigMate(o, S3.rigSel); if (m >= 0) kill.add(m); } let grew = true; while (grew) { grew = false; o.rig.j.forEach((j, k) => { if (!kill.has(k) && kill.has(j.par)) { kill.add(k); grew = true; } }); }
    change(() => { const map = []; let n = 0; o.rig.j.forEach((j, k) => { map[k] = kill.has(k) ? -1 : n++; }); o.rig = Object.assign({}, o.rig, { j: o.rig.j.filter((_, k) => !kill.has(k)).map(j => ({ p: j.p, par: j.par >= 0 ? map[j.par] : -1 })), q: o.rig.j.filter((_, k) => !kill.has(k)).map(() => [0, 0, 0, 1]), bc: o.rig.bc ? o.rig.bc.filter((_, k) => !kill.has(k)) : null, names: o.rig.names ? o.rig.names.filter((_, k) => !kill.has(k)) : null }); S3.rigSel = -1; }); const M = S3.models.get(o.params.model); if (M) M._rig = null; applyPose(o); },
  rigClear: () => { const o = selObj(); if (!o || !o.rig) return; change(() => { o.rig = Object.assign({}, o.rig, { q: o.rig.q.map(() => [0, 0, 0, 1]) }); }); applyPose(o); change(() => { delete o.rig; }); const M = S3.models.get(o.params.model); if (M) { M.rest = null; M._rig = null; } S3.rigSel = -1; panel(); },
  lightToggle: () => { const o = selObj(); if (o && o.kind === 'light') change(() => { o.params = Object.assign({}, o.params, { on: !o.params.on }); }); },
  render: () => V.render3DDialog && V.render3DDialog(),
  addDetail, group: groupSel, ungroup, merge: mergeSel, exportDlg: exportDialog,
  multiMode: () => { S3.multiMode = !S3.multiMode; if (!S3.multiMode && S3.multi.size < 2) S3.multi.clear(); panel(); },
  enterGroup: () => { const o = selObj(); if (o && o.kind === 'group') { S3.inGroup = o.id; V.hud('Editing inside the group: tap a part to change it'); panel(); } },
  leaveGroup: () => { if (S3.inGroup) { S3.sel = S3.objs.find(x => x.id === S3.inGroup) || null; S3.inGroup = 0; panel(); req(); } },
  sculptBrush: () => { },
  del: delObj, delPoint,
  dup: () => { const o = selObj(); if (!o) return; if (o.kind === 'group') { change(() => { const copy = (src, parent, off) => { const c = addObj(src.kind, JSON.parse(JSON.stringify(src.params)), { name: src.name + (parent ? '' : ' copy'), pos: [src.pos[0] + off, src.pos[1], src.pos[2] + off], rot: src.rot.slice(), scl: src.scl.slice(), color: src.color }); if (parent) c.parent = parent; if (src.tex) { c.tex = mk(src.tex.width, src.tex.height); cx(c.tex).drawImage(src.tex, 0, 0); } for (const k of kidsOf(src)) copy(k, c.id, 0); return c; }; S3.sel = copy(o, o.parent || 0, .5); }); return; } change(() => { const c = addObj(o.kind, JSON.parse(JSON.stringify(o.params)), { name: o.name + ' copy', pos: [o.pos[0] + .5, o.pos[1], o.pos[2] + .5], rot: o.rot.slice(), scl: o.scl.slice(), color: o.color }); if (o.tex) { c.tex = mk(o.tex.width, o.tex.height); cx(c.tex).drawImage(o.tex, 0, 0); } }); },
  rename: () => { const o = selObj(); if (!o) return; const n = prompt('Name this shape', o.name); if (n && n.trim()) change(() => o.name = n.trim().slice(0, 40)); },
  ground: () => { const o = selObj(); if (!o) return; change(() => { let lo = 1e9; for (const x of o.kind === 'group' ? allKids(o) : [o]) { const G = gpuOf(x), m = modelOf(x); for (let i = 0; i < G.pos.length; i += 3) lo = Math.min(lo, M4.pt(m, [G.pos[i], G.pos[i + 1], G.pos[i + 2]])[1]); } if (lo < 1e8) o.pos[1] -= lo; }); },
  resetXf: () => { const o = selObj(); if (!o) return; change(() => { o.rot = [0, 0, 0]; o.scl = [1, 1, 1]; }); },
  fillPaint: () => { const o = selObj(); if (!o) return; paintOp(o, (g, s) => { g.fillStyle = V.color; g.fillRect(0, 0, s, s); }); },
  clearPaint: () => { const o = selObj(); if (!o) return; paintOp(o, (g, s) => g.clearRect(0, 0, s, s)); },
  plAdd: () => { const o = selObj(); if (!o) return; PL.ensure(o); PL.structure(o, () => { const S = o.players[0].c.width; o.players.splice(o.pli + 1, 0, { id: Date.now(), name: 'Paint ' + (o.players.length + 1), c: mk(S, S), vis: true, op: 1 }); o.pli++; }); },
  plDel: () => { const o = selObj(); if (!o || !o.players || !o.players.length) return; PL.structure(o, () => { o.players.splice(o.pli, 1); o.pli = Math.max(0, o.pli - 1); }); },
  plUp: () => { const o = selObj(); if (!o || !o.players || o.pli >= o.players.length - 1) return; PL.structure(o, () => { const L = o.players, i = o.pli; [L[i], L[i + 1]] = [L[i + 1], L[i]]; o.pli++; }); },
  plDown: () => { const o = selObj(); if (!o || !o.players || o.pli <= 0) return; PL.structure(o, () => { const L = o.players, i = o.pli; [L[i], L[i - 1]] = [L[i - 1], L[i]]; o.pli--; }); },
  plRename: () => { const o = selObj(); const l = o && o.players && o.players[o.pli]; if (!l) return; const n = prompt('Name this paint layer', l.name); if (n && n.trim()) { l.name = n.trim().slice(0, 30); panel(); } },
  inkClear: () => { const o = selObj(); if (o && o.inks && o.inks.length) change(() => { o.inks = []; o._inkVer = (o._inkVer || 0) + 1; }); },
  newBuilt: () => { change(() => { addObj('built', { pts: [], edges: [] }); S3.bsel = -1; }); },
  clearBuilt: () => { const o = selObj(); if (!o || o.kind !== 'built') return; change(() => { o.params = { pts: [], edges: [] }; o._ver++; S3.bsel = -1; }); },
  stopChain: () => { S3.bsel = -1; panel(); req(); },
  ...Object.fromEntries(Object.entries(VIEWS).map(([k, [y, p]]) => [k, () => { S3.cam.yaw = y; S3.cam.pitch = p; req(); }])),
};
/* ---------- viewing and removing a model's texture ---------- */
const texShown = (o) => o.tex || PL.base(o);
function texInfo(o) {
  const M = o.kind === 'model' ? S3.models.get(o.params.model) : null, base = PL.base(o), layers = (o.players || []).length, t = texShown(o);
  const own = !base && !layers && !!o.tex; // a texture that lives only on the shape (merged shapes, older files)
  let cols = false; if (M && M.geo.col) { const C = M.geo.col; for (let i = 0; i < C.length; i += 9) if (C[i] < .995 || C[i + 1] < .995 || C[i + 2] < .995) { cols = true; break; } }
  return { any: !!t || cols, base: !!base, own, layers, cols, size: t ? t.width : 0 };
}
function retex(o) {
  const hasL = o.players && o.players.length, b = PL.base(o);
  if (!hasL && !b) { o.tex = null; if (o._gtex) { R3.gl.deleteTexture(o._gtex); o._gtex = null; } }
  else { if (!hasL && b) { o.tex = mk(b.width, b.height); cx(o.tex).drawImage(b, 0, 0); o._dirty = true; } else PL.comp(o); if (o._gtex) { R3.gl.deleteTexture(o._gtex); o._gtex = null; } }
  req();
}
function texRemove(o) {
  const before = { noBase: !!o.noBase, tex: o.tex ? copyC(o.tex) : null }, apply = (st) => { o.noBase = st.noBase; o.tex = st.tex ? copyC(st.tex) : null; if (o._gtex) { R3.gl.deleteTexture(o._gtex); o._gtex = null; } if (!st.keep) retex(o); panel(); req(); };
  o.noBase = true; if (!(o.players && o.players.length)) o.tex = null; retex(o);
  const after = { noBase: true, tex: o.tex ? copyC(o.tex) : null };
  hist.push({ undo: () => apply(Object.assign({ keep: true }, before)), redo: () => apply(Object.assign({ keep: true }, after)) }); if (hist.length > 60) hist.shift(); redo = []; syncHist(); panel();
}
function colRemove(o) {
  const M = S3.models.get(o.params.model); if (!M || !M.geo.col) return; const before = M.geo.col.slice();
  const set = (c) => { M.geo.col = c.slice(); for (const x of S3.objs) if (x.kind === 'model' && x.params.model === o.params.model) x._ver++; panel(); req(); };
  const white = new Float32Array(before.length).fill(1); set(white);
  hist.push({ undo: () => set(before), redo: () => set(white) }); if (hist.length > 60) hist.shift(); redo = []; syncHist();
}
function texViewer(o) {
  const base = PL.base(o), shown = o.tex || base, views = [];
  if (base && o.tex && (o.players || []).length) views.push(['shown', 'With paint', shown], ['base', 'From the model file', base]); else views.push(['shown', base ? 'From the model file' : 'Texture', shown]);
  V.modal(`<h2>${esc(o.name)}: texture</h2>${views.length > 1 ? `<div class="seg3" id="tvSeg" style="display:flex;gap:6px;margin:8px 0">${views.map((v, i) => `<button class="btn ${i ? '' : 'on pri'}" data-tv="${i}">${v[1]}</button>`).join('')}</div>` : ''}
    <div style="max-width:min(78vw,640px);max-height:62vh;overflow:auto;border-radius:10px;border:1px solid var(--line);background:repeating-conic-gradient(#3a3340 0 25%,#2a242f 0 50%) 0 0/16px 16px"><canvas id="tvC" style="display:block;width:100%;image-rendering:auto"></canvas></div>
    <p class="hint" id="tvInfo" style="font-size:12.5px;opacity:.75;margin-top:8px"></p>
    <div class="acts"><button class="btn" data-zoom>Zoom 1:1</button><button class="btn" data-save>Save PNG</button><button class="btn pri" data-x>Close</button></div>`, (m) => {
    const c = m.querySelector('#tvC'); let cur = 0, full = false;
    const show = (i) => { cur = i; const src = views[i][2]; c.width = src.width; c.height = src.height; cx(c).drawImage(src, 0, 0); c.style.width = full ? src.width + 'px' : '100%'; m.querySelector('#tvInfo').textContent = `${src.width} × ${src.height} px · this is how the texture is laid out on the model (its UV map)`; m.querySelectorAll('[data-tv]').forEach(b => { b.classList.toggle('on', +b.dataset.tv === i); b.classList.toggle('pri', +b.dataset.tv === i); }); };
    m.querySelectorAll('[data-tv]').forEach(b => b.onclick = () => show(+b.dataset.tv));
    m.querySelector('[data-zoom]').onclick = (e) => { full = !full; e.target.textContent = full ? 'Fit' : 'Zoom 1:1'; show(cur); };
    m.querySelector('[data-save]').onclick = () => c.toBlob(b => V.saveFile(`${o.name.replace(/[^\w\- ]+/g, '').trim() || 'texture'} texture.png`, b), 'image/png');
    m.querySelector('[data-x]').onclick = V.closeModal; show(0);
  });
}
/* ---------- water droplets sitting on a shape: little clear beads that follow it ---------- */
const WET0 = { n: 160, size: 1, vary: .6, top: .3, seed: 5 };
const wetOf = (t) => S3.objs.find(x => x.parent === t.id && x.params && x.params.wet);
function wetGeo(t, P) {
  const g = geoOf(t); if (!g || !g.idx.length) return null;
  const M = modelOf(t), Mi = M4.inv(M), NMi = M4.nrm(Mi), flip = det3(M) < 0, nv = g.pos.length / 3, W = new Float32Array(nv * 3);
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let v = 0; v < nv; v++) { const q = M4.pt(M, [g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2]]); for (let k = 0; k < 3; k++) { W[v * 3 + k] = q[k]; lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
  const D = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), I = g.idx, nt = I.length / 3, cum = new Float64Array(nt), fn = new Float32Array(nt * 3); let tot = 0;
  for (let t2 = 0; t2 < nt; t2++) { const a = I[t2 * 3], b = I[t2 * 3 + 1], c = I[t2 * 3 + 2], A = [W[a * 3], W[a * 3 + 1], W[a * 3 + 2]], cr = crs(sub([W[b * 3], W[b * 3 + 1], W[b * 3 + 2]], A), sub([W[c * 3], W[c * 3 + 1], W[c * 3 + 2]], A)), ar = Math.hypot(...cr) / 2, n = unit(flip ? cr.map(x => -x) : cr);
    fn.set(n, t2 * 3); const wgt = ar * (1 - P.top + P.top * Math.max(0, n[1] + .25) / 1.25); tot += wgt; cum[t2] = tot; }
  if (!tot) return null;
  let st = (P.seed | 0) * 7919 + 17; const rnd = () => { st = (st * 16807) % 2147483647; return (st - 1) / 2147483646; };
  const pos = [], nrm = [], idx = [], nU = 12, nV = 8;
  for (let i = 0; i < Math.round(P.n); i++) {
    const x = rnd() * tot; let lo2 = 0, hi2 = nt - 1; while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (cum[m] < x) lo2 = m + 1; else hi2 = m; }
    const tr = lo2, a = I[tr * 3], b = I[tr * 3 + 1], c = I[tr * 3 + 2]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = [0, 1, 2].map(k => W[a * 3 + k] * (1 - u - v) + W[b * 3 + k] * u + W[c * 3 + k] * v), n = [fn[tr * 3], fn[tr * 3 + 1], fn[tr * 3 + 2]];
    const r = D * .011 * P.size * (1 - P.vary * Math.pow(rnd(), .5)), up = Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0], ta = unit(crs(n, up)), tb = crs(n, ta), hh = r * .55;
    const sag = Math.max(0, -n[1]) * .25 + (1 - Math.abs(n[1])) * .2; // drops on walls sag a little downward
    const base = pos.length / 3;
    for (let j = 0; j <= nV; j++) for (let k = 0; k <= nU; k++) {
      const th = j / nV * Math.PI, ph = k / nU * 2 * Math.PI, sx = Math.sin(th) * Math.cos(ph), sy = Math.sin(th) * Math.sin(ph), sz = Math.cos(th);
      const loc = [ta[0] * sx * r + tb[0] * sy * r + n[0] * (sz * hh + r * .18), ta[1] * sx * r + tb[1] * sy * r + n[1] * (sz * hh + r * .18), ta[2] * sx * r + tb[2] * sy * r + n[2] * (sz * hh + r * .18)];
      const wp = [p[0] + loc[0], p[1] + loc[1] - sag * r * .3 * (1 - sz), p[2] + loc[2]], q = M4.pt(Mi, wp);
      pos.push(q[0], q[1], q[2]);
      const nw = unit([ta[0] * sx / r + tb[0] * sy / r + n[0] * sz / hh, ta[1] * sx / r + tb[1] * sy / r + n[1] * sz / hh, ta[2] * sx / r + tb[2] * sy / r + n[2] * sz / hh]);
      const nl = unit([NMi[0] * nw[0] + NMi[3] * nw[1] + NMi[6] * nw[2], NMi[1] * nw[0] + NMi[4] * nw[1] + NMi[7] * nw[2], NMi[2] * nw[0] + NMi[5] * nw[1] + NMi[8] * nw[2]]); nrm.push(...nl);
    }
    for (let j = 0; j < nV; j++) for (let k = 0; k < nU; k++) { const A2 = base + j * (nU + 1) + k, B = A2 + 1, C = A2 + nU + 1, Dd = C + 1; if (flip) idx.push(A2, B, C, B, Dd, C); else idx.push(A2, C, B, B, C, Dd); }
  }
  const n3 = pos.length / 3; return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(n3 * 2), col: new Float32Array(n3 * 3).fill(1), idx: new Uint32Array(idx) };
}
function wetBuild(t, child) {
  const P = Object.assign({}, WET0, child ? child.params.wet : {}), geo = wetGeo(t, P); if (!geo) { V.hud('This shape has no surface for droplets'); return null; }
  const id = child ? child.params.model : newModelId(); S3.models.set(id, { geo, atlas: null, name: 'Droplets' });
  if (child) { child._ver++; return child; }
  const keep = S3.sel, o = addObj('model', { model: id, wet: P }, { name: 'Water droplets', parent: t.id, pos: [0, 0, 0], rot: [0, 0, 0], scl: [1, 1, 1], color: '#eaf6ff', mat: Object.assign({}, MAT0, { gloss: .98, glass: 1, ior: 1.33 }) }); S3.sel = keep; return o;
}
function wetPaint(t) {
  const blank = !(t.players && t.players.length) && !t.tex; PL.ensure(t); const S = t.players[0].c.width, base = mk(S, S), bg = cx(base);
  if (t.tex) bg.drawImage(t.tex, 0, 0, S, S); else { bg.fillStyle = t.color; bg.fillRect(0, 0, S, S); }
  if (!t.tex) { bg.globalCompositeOperation = 'destination-over'; bg.fillStyle = t.color; bg.fillRect(0, 0, S, S); }
  const before = bg.getImageData(0, 0, S, S), im = bg.getImageData(0, 0, S, S), P = Object.assign({}, WET0, (wetOf(t) || { params: {} }).params.wet || {});
  let st = (P.seed | 0) * 31 + 7; const rnd = () => { st = (st * 16807) % 2147483647; return (st - 1) / 2147483646; };
  const drops = []; for (let i = 0; i < Math.round(P.n * 2.5); i++) { const r = S * .012 * P.size * (1 - P.vary * Math.pow(rnd(), .5)); drops.push({ x: rnd() * S, y: rnd() * S, r: Math.max(1.5, r), ang: Math.PI / 2, st: 1 + rnd() * .25 }); }
  drops.sort((a, b) => a.r - b.r); V.renderDrops(im, drops, { refr: .8, shine: 1, shadow: .45, rim: 1, op: 1 });
  const lay = mk(S, S), lg = cx(lay), out = lg.createImageData(S, S), A = before.data, B = im.data, O = out.data;
  for (let i = 0; i < A.length; i += 4) { if (A[i] === B[i] && A[i + 1] === B[i + 1] && A[i + 2] === B[i + 2]) continue; O[i] = B[i]; O[i + 1] = B[i + 1]; O[i + 2] = B[i + 2]; O[i + 3] = 255; }
  lg.putImageData(out, 0, 0);
  PL.structure(t, () => { if (blank) t.players = []; t.players.push({ id: Date.now(), name: 'Water droplets', c: lay, vis: true, op: 1 }); t.pli = t.players.length - 1; });
}
const ensureTex = (o) => { if (!o.tex) { o.tex = mk(S3.texSize, S3.texSize); } return o.tex; };
/* paint layers on a shape: o.players (bottom first); o.tex is what you see = the model's own texture + visible layers */
const PL = {
  base(o) { if (o.noBase) return null; const M = o.kind === 'model' && S3.models.get(o.params.model); return (M && M.atlas) || null; },
  ensure(o) {
    if (!o.players) { o.players = []; if (o.tex) { const c = mk(o.tex.width, o.tex.height); cx(c).drawImage(o.tex, 0, 0); o.players.push({ id: 1, name: 'Paint', c, vis: true, op: 1 }); o.noBase = true; } }
    if (!o.players.length) { const S = o.tex ? o.tex.width : S3.texSize; o.players.push({ id: Date.now(), name: 'Paint 1', c: mk(S, S), vis: true, op: 1 }); o.pli = 0; }
    o.pli = clamp(o.pli || 0, 0, o.players.length - 1); return o.players[o.pli];
  },
  comp(o, r) {
    const L = o.players || [], b = PL.base(o); if (!L.length && !b && !o.tex) return;
    const S = (L[0] && L[0].c.width) || (b && b.width) || (o.tex && o.tex.width) || S3.texSize; if (!o.tex || o.tex.width !== S) { o.tex = mk(S, S); r = null; }
    const g = cx(o.tex), x = r ? Math.max(0, r.x | 0) : 0, y = r ? Math.max(0, r.y | 0) : 0, w = r ? Math.min(S - x, Math.ceil(r.w) + 2) : S, h = r ? Math.min(S - y, Math.ceil(r.h) + 2) : S; if (w <= 0 || h <= 0) return;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h);
    if (b) g.drawImage(b, 0, 0, S, S); for (const l of L) if (l.vis) { g.globalAlpha = l.op; g.drawImage(l.c, 0, 0, S, S); } g.restore();
    const rr = { x, y, w, h }; o._dirty = r && o._dirty !== true ? (o._dirty ? union(o._dirty, rr) : rr) : true; req();
  },
  /* undo for a change to one layer's pixels */
  record(o, l, before, x, y, w, h) {
    if (w <= 0 || h <= 0) return; const after = cx(l.c).getImageData(x, y, w, h);
    hist.push({ undo: () => { cx(l.c).putImageData(before, x, y); PL.comp(o, { x, y, w, h }); }, redo: () => { cx(l.c).putImageData(after, x, y); PL.comp(o, { x, y, w, h }); } }); if (hist.length > 60) hist.shift(); redo = []; syncHist();
  },
  /* undo for adding, removing and reordering layers */
  structure(o, fn) { const before = { L: o.players.slice(), i: o.pli }; fn(); const after = { L: o.players.slice(), i: o.pli }; const set = (s2) => { o.players = s2.L.slice(); o.pli = s2.i; PL.comp(o); panel(); }; hist.push({ undo: () => set(before), redo: () => set(after) }); redo = []; syncHist(); PL.comp(o); panel(); },
};
const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
function paintOp(o, fn) {
  const l = PL.ensure(o), g = cx(l.c), s = l.c.width, before = g.getImageData(0, 0, s, s);
  fn(g, s); PL.record(o, l, before, 0, 0, s, s); PL.comp(o);
}

/* ---------- picking ---------- */
function pickTarget() {
  const w = canvas.width, h = canvas.height;
  if (R3.pick && R3.pick.w === w && R3.pick.h === h) return R3.pick;
  if (R3.pick) { gl.deleteTexture(R3.pick.uv); gl.deleteTexture(R3.pick.id); gl.deleteRenderbuffer(R3.pick.rb); gl.deleteFramebuffer(R3.pick.fb); }
  const p = { w, h, uv: tex(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST), id: tex(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST), rb: gl.createRenderbuffer(), fb: gl.createFramebuffer() };
  gl.bindRenderbuffer(gl.RENDERBUFFER, p.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, p.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.uv, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, p.id, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, p.rb);
  return R3.pick = p;
}
/* what is under these canvas pixels: [{obj, u, v}] */
function pickAt(pts) {
  const p = pickTarget(), w = canvas.width, h = canvas.height, cam = camVP(w, h);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const sx = clamp(Math.floor(x0), 0, w - 1), sy = clamp(h - 1 - Math.floor(y1), 0, h - 1), sw = clamp(Math.floor(x1) - sx + 1, 1, w - sx), sh = clamp(Math.floor(y1) - Math.floor(y0) + 1, 1, h - sy);
  gl.bindFramebuffer(gl.FRAMEBUFFER, p.fb); gl.viewport(0, 0, w, h); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(sx, sy, sw, sh);
  gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true);
  {
    gl.useProgram(R3.P.pick.p); const u = R3.P.pick.u; gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    S3.objs.forEach((o, i) => { if (!visW(o)) return; const G = gpuOf(o); if (!G.n) return; const m = modelOf(o); gl.uniformMatrix4fv(u.uM, false, m); if (u.uNM) gl.uniformMatrix3fv(u.uNM, false, M4.nrm(m)); gl.uniform1f(u.uId, i + 1); gl.bindVertexArray(G.vao); gl.drawElements(gl.TRIANGLES, G.n, gl.UNSIGNED_INT, 0); });
    gl.bindVertexArray(null);
  }
  gl.disable(gl.SCISSOR_TEST);
  const out = [], px = new Uint8Array(4);
  for (const [x, y] of pts) {
    const X = clamp(Math.floor(x), 0, w - 1), Y = clamp(h - 1 - Math.floor(y), 0, h - 1);
    gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(X, Y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const id = px[0];
    if (!id) { out.push(null); continue; }
    gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(X, Y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.push({ obj: S3.objs[id - 1], u: (px[0] * 256 + px[1]) / 65535, v: (px[2] * 256 + px[3]) / 65535 });
  }
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  return out;
}
/* ray from canvas pixel */
function ray(x, y) {
  const w = canvas.width, h = canvas.height, cam = camVP(w, h), inv = M4.inv(cam.vp), nx = x / w * 2 - 1, ny = 1 - y / h * 2;
  const a = M4.pt(inv, [nx, ny, -1]), b = M4.pt(inv, [nx, ny, 1]); return { o: a.slice(0, 3), d: unit(sub(b.slice(0, 3), a.slice(0, 3))) };
}
const hitPlaneY = (r, y) => { if (Math.abs(r.d[1]) < 1e-6) return null; const t = (y - r.o[1]) / r.d[1]; return t > 0 ? [r.o[0] + r.d[0] * t, y, r.o[2] + r.d[2] * t] : null; };
const toScreen = (p, m) => { const w = canvas.width, h = canvas.height, cam = camVP(w, h), q = M4.pt(M4.mul(cam.vp, m), p); return [(q[0] + 1) / 2 * w, (1 - q[1]) / 2 * h, q[3]]; };

/* ---------- painting on shapes ---------- */
let P3 = null; // active paint stroke
/* Projection painting: the stroke is drawn flat on a screen-sized canvas with Vela's own brush engine,
   then every visible surface under it takes the paint through its texture layout. Lines run across seams and edges. */
const VS_UVP = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT;
uniform mat4 uM; uniform vec2 uShift; out vec3 vW;
void main(){ vW = (uM*vec4(aP,1.)).xyz; gl_Position = vec4(aT*2.-1. + uShift, 0., 1.); }`;
const FS_UVP = `#version 300 es
precision highp float; in vec3 vW;
uniform mat4 uVP; uniform sampler2D uStroke, uDepth; uniform float uNear, uFar; uniform bool uOrtho;
out vec4 o;
float lin(float z){ if (uOrtho) return 1. + z*(uFar-uNear); float n = uNear, f = uFar; z = z*2.-1.; return 2.*n*f/(f+n-z*(f-n)); }
void main(){
  vec4 c = uVP*vec4(vW,1.); if (c.w <= 0.) discard; vec3 nd = c.xyz/c.w; vec2 s = nd.xy*.5+.5;
  if (s.x < 0. || s.y < 0. || s.x > 1. || s.y > 1.) discard;
  float d = texture(uDepth, s).r, z = nd.z*.5+.5, ld = lin(d), lz = lin(z);
  if (lz > ld + .012*ld + .003) discard; // hidden behind something
  o = texture(uStroke, vec2(s.x, 1.-s.y));
}`;
const VS_QUAD = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1,-1), vec2(3,-1), vec2(-1,3)); out vec2 vU; void main(){ vU = P[gl_VertexID]*.5+.5; gl_Position = vec4(P[gl_VertexID],0,1); }`;
const FS_COPY = `#version 300 es
precision highp float; in vec2 vU; uniform sampler2D uT; uniform float uA; out vec4 o; void main(){ o = textureLod(uT, vU, 0.)*uA; }`;
function paintProgs() {
  if (R3.Puv) return;
  const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); } return { p, u }; };
  R3.Puv = prog(VS_UVP, FS_UVP); R3.Pcopy = prog(VS_QUAD, FS_COPY);
}
const fbOf = (t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
/* screen-space bounds of an object, to skip shapes the stroke can't touch */
function screenBox(o, vp, w, h) {
  const G = gpuOf(o); if (!G.bb) { const P = G.pos, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i + k]); b[k + 3] = Math.max(b[k + 3], P[i + k]); } G.bb = b; }
  const b = G.bb, m = M4.mul(vp, modelOf(o)); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let k = 0; k < 8; k++) { const q = M4.pt(m, [b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2]]); if (q[3] <= 0) return { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 }; const x = (q[0] + 1) / 2 * w, y = (1 - q[1]) / 2 * h; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}
function startPaint(p, ev) {
  paintProgs();
  const w = canvas.width, h = canvas.height, cam = camVP(w, h), dpr = w / Math.max(1, canvas.getBoundingClientRect().width);
  // what the camera sees, for hiding paint behind other surfaces
  const dep = tex(gl, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST), dfb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, dfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, w, h);
  gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  for (let k = 0; k < 3; k++) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, null); } gl.activeTexture(gl.TEXTURE0);
  gl.useProgram(R3.P.mesh.p); gl.uniformMatrix4fv(R3.P.mesh.u.uVP, false, cam.vp); gl.uniform1i(R3.P.mesh.u.uHasTex, 0);
  for (const o of S3.objs) { if (!visW(o)) continue; const G = gpuOf(o); if (!G.n) continue; const m = modelOf(o); gl.uniformMatrix4fv(R3.P.mesh.u.uM, false, m); gl.uniformMatrix3fv(R3.P.mesh.u.uNM, false, M4.nrm(m)); gl.bindVertexArray(G.vao); gl.drawElements(gl.TRIANGLES, G.n, gl.UNSIGNED_INT, 0); }
  gl.bindVertexArray(null);
  const sc = mk(w, h), bb = V.brushById(V.toolBrush.brush), erase = S3.mode === 'erase';
  const st = new V.Stroke(Object.assign({}, bb, { opacity: 1 }), { target: sc, color: V.color, mode: erase ? 'erase' : 'paint', scale: dpr });
  const stex = tex(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  const TS = S3.texSize, suv = tex(gl, TS, TS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
  P3 = { w, h, cam, dep, dfb, sc, st, stex, suv, suvFb: fbOf(suv), erase, alpha: erase ? 1 : bb.opacity, size: bb.size * dpr, objs: new Map(), box: null, dirty: false, boxes: new Map() };
  for (const o of S3.objs) if (visW(o) && gpuOf(o).n) P3.boxes.set(o, screenBox(o, cam.vp, w, h));
  paintAt(p, ev);
}
function paintAt(p, ev) {
  if (!P3) return; const pr = ev.pointerType === 'mouse' ? 1 : Math.max(.05, ev.pressure || .5);
  P3.st.add(p.x, p.y, pr, performance.now(), 0, 0);
  const r = P3.size * 1.3 + 6, b = P3.box || (P3.box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  b.x0 = Math.min(b.x0, p.x - r); b.y0 = Math.min(b.y0, p.y - r); b.x1 = Math.max(b.x1, p.x + r); b.y1 = Math.max(b.y1, p.y + r);
  const n = P3.newBox || (P3.newBox = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }), q = P3.last || p; n.x0 = Math.min(n.x0, p.x - r, q.x - r); n.y0 = Math.min(n.y0, p.y - r, q.y - r); n.x1 = Math.max(n.x1, p.x + r, q.x + r); n.y1 = Math.max(n.y1, p.y + r, q.y + r); P3.last = p;
  P3.dirty = true; req();
}
/* bring every touched surface up to date with the stroke so far */
function projectPaint() {
  if (!P3 || !P3.dirty) return; P3.dirty = false;
  const { w, h, cam, box } = P3; if (!box) return;
  // upload only the part of the stroke that changed since last time
  gl.bindTexture(gl.TEXTURE_2D, P3.stex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const nb = P3.newBox || box; P3.newBox = null;
  { const x = clamp(Math.floor(nb.x0), 0, w), y = clamp(Math.floor(nb.y0), 0, h), x2 = clamp(Math.ceil(nb.x1), 0, w), y2 = clamp(Math.ceil(nb.y1), 0, h); if (x2 > x && y2 > y) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, cx(P3.sc).getImageData(x, y, x2 - x, y2 - y)); }
  for (const [o, sb] of P3.boxes) {
    if (sb.x1 < box.x0 || sb.x0 > box.x1 || sb.y1 < box.y0 || sb.y0 > box.y1) continue;
    let E = P3.objs.get(o);
    const TS = o.tex ? o.tex.width : S3.texSize;
    if (!E) { const out = tex(gl, TS, TS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); E = { out, fb: fbOf(out), TS }; P3.objs.set(o, E); }
    const G = gpuOf(o), m = modelOf(o);
    // 1. stroke laid onto this surface's texture layout (with a 1-texel spill so seams don't show)
    gl.bindFramebuffer(gl.FRAMEBUFFER, P3.suvFb); gl.viewport(0, 0, S3.texSize, S3.texSize); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE);
    gl.useProgram(R3.Puv.p); const u = R3.Puv.u;
    gl.uniformMatrix4fv(u.uM, false, m); gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform1f(u.uNear, cam.near); gl.uniform1f(u.uFar, cam.far); gl.uniform1i(u.uOrtho, cam.ortho ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, P3.stex); gl.uniform1i(u.uStroke, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, P3.dep); gl.uniform1i(u.uDepth, 1);
    gl.bindVertexArray(G.vao); const px = 2 / S3.texSize;
    for (const f of paintMirrors()) { gl.uniformMatrix4fv(u.uM, false, M4.mul(m, M4.sc(...f)));
      for (const [dx, dy] of (P3.final ? [[px, 0], [-px, 0], [0, px], [0, -px], [0, 0]] : [[0, 0]])) { gl.uniform2f(u.uShift, dx, dy); gl.drawElements(gl.TRIANGLES, G.n, gl.UNSIGNED_INT, 0); } }
    gl.bindVertexArray(null); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    if (P3.final) { const SS = S3.texSize, q = new Uint8Array(SS * SS * 4); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, SS, SS, gl.RGBA, gl.UNSIGNED_BYTE, q); E.stroke = q; E.SS = SS; }
    // 2. result = what the surface had + the stroke (or minus it, when erasing)
    gl.bindFramebuffer(gl.FRAMEBUFFER, E.fb); gl.viewport(0, 0, E.TS, E.TS); gl.useProgram(R3.Pcopy.p);
    const keep = o._ptex; o._ptex = null; const base = o.tex ? texOf(o) : null; o._ptex = keep; // the surface as it was before this stroke
    if (base) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, base); gl.uniform1i(R3.Pcopy.u.uT, 0); gl.uniform1f(R3.Pcopy.u.uA, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    else { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.enable(gl.BLEND); if (P3.erase) gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, P3.suv); gl.uniform1f(R3.Pcopy.u.uA, P3.alpha); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    o._ptex = E.out;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function endPaint() {
  if (!P3) return;
  try { P3.st.end && P3.st.end(); } catch { }
  P3.dirty = true; P3.final = true; P3.newBox = P3.box; projectPaint();
  const S = P3; P3 = null;
  for (const [o, E] of S.objs) {
    o._ptex = null; gl.deleteFramebuffer(E.fb); gl.deleteTexture(E.out);
    const q = E.stroke, SS = E.SS; if (!q) continue;
    let x0 = SS, y0 = SS, x1 = -1, y1 = -1;
    for (let i = 3; i < q.length; i += 4) if (q[i]) { const p = (i - 3) / 4, x = p % SS, y = (p / SS) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; const a = q[i]; if (a < 255) { const k = 255 / a; q[i - 3] = Math.min(255, q[i - 3] * k); q[i - 2] = Math.min(255, q[i - 2] * k); q[i - 1] = Math.min(255, q[i - 1] * k); } }
    if (x1 < 0) continue;
    const l = PL.ensure(o), LS = l.c.width, k = LS / SS, g = cx(l.c);
    const sc = mk(x1 - x0 + 1, y1 - y0 + 1); { const id = new ImageData(sc.width, sc.height); for (let y = 0; y < sc.height; y++) id.data.set(q.subarray(((y0 + y) * SS + x0) * 4, ((y0 + y) * SS + x1 + 1) * 4), y * sc.width * 4); cx(sc).putImageData(id, 0, 0); }
    const rx = Math.max(0, Math.floor(x0 * k) - 1), ry = Math.max(0, Math.floor(y0 * k) - 1), rw = Math.min(LS - rx, Math.ceil((x1 - x0 + 1) * k) + 2), rh = Math.min(LS - ry, Math.ceil((y1 - y0 + 1) * k) + 2);
    const before = g.getImageData(rx, ry, rw, rh);
    g.save(); g.globalAlpha = S.alpha; g.globalCompositeOperation = S.erase ? 'destination-out' : 'source-over'; g.drawImage(sc, x0 * k, y0 * k, sc.width * k, sc.height * k); g.restore();
    PL.record(o, l, before, rx, ry, rw, rh); PL.comp(o, { x: rx, y: ry, w: rw, h: rh });
  }
  gl.deleteTexture(S.stex); gl.deleteTexture(S.suv); gl.deleteFramebuffer(S.suvFb); gl.deleteTexture(S.dep); gl.deleteFramebuffer(S.dfb);
  req();
}
const paintMirrors = () => { let fs = [[1, 1, 1]]; (S3.pmirror || []).forEach((on, k) => { if (on) fs = fs.concat(fs.map(f => f.map((v, j) => j === k ? -v : v))); }); return fs; };

/* ---------- smudge and blur on the surface (in the paint layer) ---------- */
let UT = null;
function uvToolStart(hit, p, e) { const o = hit.obj, l = PL.ensure(o), S = l.c.width; UT = { o, l, before: cx(l.c).getImageData(0, 0, S, S), box: null, last: null }; uvToolAt(p, e); }
function uvToolAt(p, e) {
  if (!UT) return; const res = pickAt([[p.x, p.y], [p.x + 4, p.y]]), h = res[0]; if (!h || h.obj !== UT.o) { UT.last = null; return; }
  const l = UT.l, S = l.c.width, g = cx(l.c), X = h.u * S, Y = h.v * S; let k = UT.k || 0; const h2 = res[1]; if (h2 && h2.obj === UT.o) { const dd = Math.hypot((h2.u - h.u) * S, (h2.v - h.v) * S) / 4; if (dd > .02 && dd < 40) k = UT.k = k ? k * .7 + dd * .3 : dd; } if (!k) k = UT.k = S / 600;
  const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width), b = V.brushById(V.toolBrush.brush), r = Math.max(2, b.size * dpr * k * .5), pr = e.pointerType === 'mouse' ? 1 : Math.max(.1, e.pressure || .5);
  const x = Math.floor(X - r - 2), y = Math.floor(Y - r - 2), w = Math.ceil(r * 2 + 4);
  if (S3.ptool === 'blur') {
    const t = mk(w, w), tg = cx(t); tg.drawImage(l.c, x, y, w, w, 0, 0, w, w);
    const b2 = mk(w, w), bg = cx(b2); if (V.hasFilter) { bg.filter = `blur(${Math.max(1, r * .25)}px)`; bg.drawImage(t, 0, 0); } else { const im = tg.getImageData(0, 0, w, w); V.blurImageData(im, Math.max(1, r * .25)); bg.putImageData(im, 0, 0); }
    g.save(); g.beginPath(); g.arc(X, Y, r, 0, 6.283); g.clip(); g.clearRect(x, y, w, w); g.drawImage(t, x, y); g.globalAlpha = .6 * pr; g.drawImage(b2, x, y); g.restore();
  } else if (UT.last && Math.hypot(X - UT.last[0], Y - UT.last[1]) < S * .1) { // smudge: drag colour along
    const [lx, ly] = UT.last, t = mk(w, w), tg = cx(t); tg.drawImage(l.c, Math.floor(lx - r - 2), Math.floor(ly - r - 2), w, w, 0, 0, w, w);
    tg.globalCompositeOperation = 'destination-in'; const gr = tg.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, r); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#0000'); tg.fillStyle = gr; tg.fillRect(0, 0, w, w);
    g.save(); g.globalAlpha = .7 * pr; g.drawImage(t, X - w / 2, Y - w / 2); g.restore();
  }
  UT.last = [X, Y]; const rr = { x, y, w, h: w }; UT.box = UT.box ? union(UT.box, rr) : rr; PL.comp(UT.o, rr);
}
function uvToolEnd() { if (!UT) return; const T = UT; UT = null; if (!T.box) return; const S = T.l.c.width, x = clamp(T.box.x, 0, S), y = clamp(T.box.y, 0, S), w = clamp(T.box.x + T.box.w, 0, S) - x, h = clamp(T.box.y + T.box.h, 0, S) - y; if (w <= 0 || h <= 0) return; const full = T.before, crop = new ImageData(w, h); for (let j = 0; j < h; j++) crop.data.set(full.data.subarray(((y + j) * S + x) * 4, ((y + j) * S + x + w) * 4), j * w * 4); PL.record(T.o, T.l, crop, x, y, w, h); }

/* ---------- crisp ink lines that stick to the surface ---------- */
let IK = null;
function rayData(o) { if (o._ray && o._ray.ver === o._ver && o._ray.g === geoOf(o)) return o._ray.sc; const g = geoOf(o), sc = { W: g.pos, tri: Int32Array.from(g.idx), fn: new Float32Array(g.idx.length) }; for (let t = 0; t < sc.tri.length / 3; t++) faceNrm(sc, t); sculptGrid(sc); o._ray = { ver: o._ver, g, sc }; return sc; }
function surfacePoint(o, px, py) { const sc = rayData(o), inv = M4.inv(modelOf(o)), r = ray(px, py), a = M4.pt(inv, r.o).slice(0, 3), b = M4.pt(inv, [r.o[0] + r.d[0], r.o[1] + r.d[1], r.o[2] + r.d[2]]).slice(0, 3), h = sculptRay(sc, a, unit(sub(b, a))); if (!h) return null; const N = dot(h.n, sub(a, h.p)) < 0 ? h.n.map(v => -v) : h.n, s = 1 / (Math.cbrt(Math.abs(o.scl[0] * o.scl[1] * o.scl[2])) || 1); return h.p.map((v, i) => v + N[i] * .004 * s); }
function inkStart(hit, p) { if (posed(hit.obj)) { V.hud('Reset the pose (Pose mode) to draw lines on this shape'); return false; } const o = hit.obj, q = surfacePoint(o, p.x, p.y); if (!q) return false; begin(); o.inks = (o.inks || []).slice(); o.inks.push({ w: S3.inkW || 3, c: V.color, p: q }); o._inkVer = (o._inkVer || 0) + 1; IK = { o, last: p }; req(); return true; }
function inkAt(p) { if (!IK) return; if (Math.hypot(p.x - IK.last.x, p.y - IK.last.y) < 2.5) return; const q = surfacePoint(IK.o, p.x, p.y); if (!q) return; const s = IK.o.inks[IK.o.inks.length - 1]; s.p.push(...q); IK.o._inkVer++; IK.last = p; req(); }
function inkEnd() { if (!IK) return; const o = IK.o; IK = null; const s = o.inks[o.inks.length - 1]; if (s && s.p.length < 6) { o.inks.pop(); o._inkVer++; } commit(); panel(); }
function inkErase(hit, p) { const o = hit.obj; if (!o.inks || !o.inks.length) return; const m = modelOf(o); let best = -1, bd = 24 * (canvas.width / canvas.getBoundingClientRect().width); o.inks.forEach((s, i) => { for (let k = 0; k < s.p.length; k += 3) { const q = toScreen([s.p[k], s.p[k + 1], s.p[k + 2]], m); const d = Math.hypot(q[0] - p.x, q[1] - p.y); if (d < bd) { bd = d; best = i; } } }); if (best >= 0) change(() => { o.inks = o.inks.filter((_, i) => i !== best); o._inkVer = (o._inkVer || 0) + 1; }); }
function inkVaos(o) { const key = (o._inkVer || 0) + ':' + (o._poseVer || 0); if (o._ink && o._ink.v === key) return o._ink.list; if (o._ink) for (const x of o._ink.list) { gl.deleteVertexArray(x.L.vao); gl.deleteBuffer(x.L.b); } const sk = posed(o) ? skinner(o) : null, pt = (s, k) => sk ? sk([s.p[k], s.p[k + 1], s.p[k + 2]]) : [s.p[k], s.p[k + 1], s.p[k + 2]];
  const list = (o.inks || []).filter(s => s.p.length >= 6).map(s => { const segs = []; for (let k = 3; k < s.p.length; k += 3) segs.push(pt(s, k - 3), pt(s, k)); return { L: lineVao(segs), n: segs.length / 2, w: s.w, col: [...hex3(s.c), 1] }; }); o._ink = { v: key, list }; return list; }
/* move a rest-pose point the way the rig moves the model */
function skinner(o) { const J = o.rig.j, { acc, pos } = rigPose(o), bones = J.map((j, k) => j.par >= 0 ? k : -1).filter(k => k >= 0); return (x) => { const dd = new Map(); for (const k of bones) { const a = J[J[k].par].p, b = J[k].p, ab = sub(b, a), t = clamp(dot(sub(x, a), ab) / (dot(ab, ab) || 1), 0, 1); dd.set(k, Math.hypot(x[0] - a[0] - ab[0] * t, x[1] - a[1] - ab[1] * t, x[2] - a[2] - ab[2] * t)); } let b1 = -1, d1 = 1e30; for (const [k, d] of dd) if (d < d1) { d1 = d; b1 = k; } if (b1 < 0) return x; let b2 = -1, d2 = 1e30; for (const [k, d] of dd) { if (k === b1) continue; if ((J[b1].par === k || J[k].par === b1 || J[k].par === J[b1].par) && d < d2) { d2 = d; b2 = k; } } const w1 = 1 / Math.pow(d1 + 1e-4, 6), w2 = b2 >= 0 ? 1 / Math.pow(d2 + 1e-4, 6) : 0, out = [0, 0, 0]; for (const [b, w] of [[b1, w1 / (w1 + w2)], [b2, w2 / (w1 + w2)]]) { if (b < 0 || !w) continue; const h = J[J[b].par].p, H = pos[J[b].par], r = Q.rot(acc[b], sub(x, h)); for (let i = 0; i < 3; i++) out[i] += (H[i] + r[i]) * w; } return out; }; }


/* ---------- simple rigging: joints inside a model, drag them to pose ---------- */
const Q = {
  mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  inv: (q) => [-q[0], -q[1], -q[2], q[3]],
  rot: (q, v) => { const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; },
  between: (a, b) => { a = unit(a); b = unit(b); const c = crs(a, b), d = dot(a, b); if (d < -.9999) { const ax = unit(crs(Math.abs(a[0]) > .9 ? [0, 1, 0] : [1, 0, 0], a)); return [ax[0], ax[1], ax[2], 0]; } const q = [c[0], c[1], c[2], 1 + d], l = Math.hypot(...q); return q.map(v => v / l); },
};
S3.rigAdd = false; S3.rigSel = -1; S3.rigMirror = false;
/* world-free maths in the model's own space: each joint's rotation turns its bone (and everything after it) around the parent joint */
function rigPose(o) {
  const J = o.rig.j, q = o.rig.q, n = J.length, acc = new Array(n), pos = new Array(n);
  for (let k = 0; k < n; k++) {
    const pa = J[k].par;
    if (pa < 0) { acc[k] = [0, 0, 0, 1]; pos[k] = J[k].p.slice(); continue; }
    const qp = acc[pa], qk = Q.mul(qp, q[k] || [0, 0, 0, 1]); acc[k] = qk;
    const rest = sub(J[k].p, J[pa].p), r = Q.rot(qk, rest); pos[k] = [pos[pa][0] + r[0], pos[pa][1] + r[1], pos[pa][2] + r[2]];
  }
  return { acc, pos };
}
function rigBind(o) {
  const M = S3.models.get(o.params.model); if (!M) return;
  if (!M.rest) { M.rest = M.geo.pos.slice(); M.restN = M.geo.nrm.slice(); }
  const J = o.rig.j, bones = J.map((j, k) => j.par >= 0 ? k : -1).filter(k => k >= 0), P = M.rest, n = P.length / 3;
  const wi = new Int16Array(n * 2).fill(-1), ww = new Float32Array(n * 2);
  if (bones.length) for (let v = 0; v < n; v++) {
    const x = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], dist = new Map();
    for (const k of bones) { const a = J[J[k].par].p, b = J[k].p, ab = sub(b, a), t = clamp(dot(sub(x, a), ab) / (dot(ab, ab) || 1), 0, 1), c = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]; dist.set(k, Math.hypot(x[0] - c[0], x[1] - c[1], x[2] - c[2])); }
    let b1 = -1, d1 = 1e30; for (const [k, d] of dist) if (d < d1) { d1 = d; b1 = k; }
    // blend only with bones joined to the nearest one, so a leg never pulls on the other leg
    let b2 = -1, d2 = 1e30; for (const [k, d] of dist) { if (k === b1) continue; const joined = J[b1].par === k || J[k].par === b1 || J[k].par === J[b1].par; if (joined && d < d2) { d2 = d; b2 = k; } }
    const w1 = 1 / Math.pow(d1 + 1e-4, 6), w2 = b2 >= 0 ? 1 / Math.pow(d2 + 1e-4, 6) : 0, s2 = w1 + w2; wi[v * 2] = b1; wi[v * 2 + 1] = b2; ww[v * 2] = w1 / s2; ww[v * 2 + 1] = w2 / s2;
  }
  M._rig = { wi, ww };
}
function applyPose(o) {
  const M = S3.models.get(o.params.model); if (!M || !o.rig) return; if (!M._rig || !M.rest) rigBind(o);
  const { acc } = rigPose(o), J = o.rig.j, R = M.rest, RN = M.restN, P = M.geo.pos, N = M.geo.nrm, { wi, ww } = M._rig, n = R.length / 3;
  // per bone: rotate about its rest head, then move with the posed head
  const { pos } = rigPose(o), T = J.map((j, k) => j.par < 0 ? null : { q: acc[k], h: J[j.par].p, H: pos[j.par] });
  for (let v = 0; v < n; v++) {
    let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, wsum = 0;
    for (let s2 = 0; s2 < 2; s2++) { const b = wi[v * 2 + s2], w = ww[v * 2 + s2]; if (b < 0 || !w) continue; const t = T[b], r = Q.rot(t.q, [R[v * 3] - t.h[0], R[v * 3 + 1] - t.h[1], R[v * 3 + 2] - t.h[2]]), rn = Q.rot(t.q, [RN[v * 3], RN[v * 3 + 1], RN[v * 3 + 2]]); x += (t.H[0] + r[0]) * w; y += (t.H[1] + r[1]) * w; z += (t.H[2] + r[2]) * w; nx += rn[0] * w; ny += rn[1] * w; nz += rn[2] * w; wsum += w; }
    if (!wsum) { P[v * 3] = R[v * 3]; P[v * 3 + 1] = R[v * 3 + 1]; P[v * 3 + 2] = R[v * 3 + 2]; N[v * 3] = RN[v * 3]; N[v * 3 + 1] = RN[v * 3 + 1]; N[v * 3 + 2] = RN[v * 3 + 2]; continue; }
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; const l = Math.hypot(nx, ny, nz) || 1; N[v * 3] = nx / l; N[v * 3 + 1] = ny / l; N[v * 3 + 2] = nz / l;
  }
  M._sc = null; o._ray = null; o._poseVer = (o._poseVer || 0) + 1;
  for (const x of S3.objs) { if (x.kind !== 'model' || x.params.model !== o.params.model || !x._gpu || x._gpu.ver !== x._ver) continue; const G = x._gpu; gl.bindBuffer(gl.ARRAY_BUFFER, G.bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, P); gl.bindBuffer(gl.ARRAY_BUFFER, G.bufs[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, N); G.bb = null; }
  req();
}
const posed = (o) => o.rig && o.rig.q.some(q => q && (Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2]) > 1e-6));
function rigScreen(o) { const m = modelOf(o), { pos } = rigPose(o); return pos.map(p => { const s2 = toScreen(p, m); return { x: s2[0], y: s2[1], ok: s2[2] > 0 }; }); }
function drawRig(g) {
  const o = selObj(); if (S3.mode !== 'pose' || !o || !o.rig || !o.rig.j.length) return; const pts = rigScreen(o), J = o.rig.j, dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
  g.lineCap = 'round';
  J.forEach((j, k) => { if (j.par < 0) return; const a = pts[j.par], b = pts[k], sel = k === S3.rigSel; g.strokeStyle = '#000a'; g.lineWidth = (sel ? 10 : 7) * dpr; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.strokeStyle = (o.rig.bc && o.rig.bc[k]) || o.rig.col || '#f2c94c'; g.lineWidth = (sel ? 6 : 4) * dpr; g.stroke(); });
  const mate = S3.rigMirror && S3.rigSel >= 0 ? rigMate(o, S3.rigSel) : -1;
  pts.forEach((q, k) => { g.beginPath(); g.arc(q.x, q.y, (k === S3.rigSel ? 9 : 7) * dpr, 0, 6.283); g.fillStyle = k === S3.rigSel ? '#d12f86' : k === mate ? '#f29bc8' : J[k].par < 0 ? '#59d98e' : '#fff'; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = '#1b1220'; g.stroke(); });
}
function rigJointAt(o, p) { const pts = rigScreen(o), dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width); let best = -1, bd = 26 * dpr; pts.forEach((q, k) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = k; } }); return best; }
/* a point in the middle of the model's thickness under the pointer */
function insidePoint(o, p) {
  const sc = rayData(o), inv = M4.inv(modelOf(o)), r = ray(p.x, p.y), a = M4.pt(inv, r.o).slice(0, 3), b = M4.pt(inv, [r.o[0] + r.d[0], r.o[1] + r.d[1], r.o[2] + r.d[2]]).slice(0, 3), d = unit(sub(b, a));
  const h1 = sculptRay(sc, a, d); if (!h1) return null; const s2 = [h1.p[0] + d[0] * 1e-4, h1.p[1] + d[1] * 1e-4, h1.p[2] + d[2] * 1e-4], h2 = sculptRay(sc, s2, d);
  return h2 ? [(h1.p[0] + h2.p[0]) / 2, (h1.p[1] + h2.p[1]) / 2, (h1.p[2] + h2.p[2]) / 2] : h1.p;
}
function rigDown(p, e) {
  let o = selObj();
  const hit = pickAt([[p.x, p.y]])[0];
  if (o && o.rig && !S3.rigAdd) { const k = rigJointAt(o, p); if (k >= 0) { S3.rigSel = k; panel(); if (S3.rigMove) { if (posed(o)) { o.rig = Object.assign({}, o.rig, { q: o.rig.q.map(() => [0, 0, 0, 1]) }); applyPose(o); } begin(); return { kind: 'rigmove', o, k, mate: S3.rigMirror ? rigMate(o, k) : -1, mid: S3.rigMirror && rigMate(o, k) < 0 && Math.abs(o.rig.j[k].p[0] - rigMid(o)) < rigSize(o) * .04 }; } if (o.rig.j[k].par >= 0) { begin(); const tl = S3.poseTool || 'aim'; if (tl !== 'aim') return { kind: 'rotbone', o, k, q0: o.rig.q.map(q => q.slice()), axis: tl === 'twist' ? 'twist' : 'view', c: headScreen(o, k), a0: null }; return { kind: 'pose', o, k }; } return null; } }
  if (!hit || hit.obj.kind === 'light' || hit.obj.kind === 'group') return null;
  if (hit.obj !== o) { S3.sel = o = hit.obj; S3.rigSel = -1; panel(); }
  if (!S3.rigAdd) { if (!o.rig) V.hud('Choose Auto: Person or Auto: Chain, or turn on Add joints and tap inside the model'); return null; }
  if (o.kind !== 'model' || (o.kind === 'model' && !S3.models.get(o.params.model))) { if (!makeSculptable(o)) return null; }
  if (o.rig) { const k = rigJointAt(o, p); if (k >= 0) { S3.rigSel = k; panel(); req(); return null; } }
  begin();
  if (!o.rig) o.rig = { j: [], q: [] }; else o.rig = Object.assign({}, o.rig, { j: o.rig.j.slice(), q: o.rig.q.map(() => [0, 0, 0, 1]) });
  if (posed(o) || o.rig.q.length) applyPose(o);
  const M = S3.models.get(o.params.model); if (M) { M.rest = null; M._rig = null; } // rebind from the current shape
  const pt = insidePoint(o, p); if (!pt) { pendingBefore = null; return null; }
  const par = S3.rigSel >= 0 && S3.rigSel < o.rig.j.length ? S3.rigSel : -1;
  if (S3.rigMirror && typeof o.rig.mx !== 'number') o.rig.mx = rigMid(o);
  const tolM = o.rig.j.length ? rigSize(o) * .04 : 1e-9, onMid = S3.rigMirror && Math.abs(pt[0] - rigMid(o)) < Math.max(tolM, 1e-3) * 1;
  if (onMid) pt[0] = rigMid(o);
  const mpar = S3.rigMirror && !onMid ? (par >= 0 ? (rigMate(o, par) >= 0 ? rigMate(o, par) : par) : -1) : null;
  o.rig.j.push({ p: pt, par }); o.rig.q.push([0, 0, 0, 1]); S3.rigSel = o.rig.j.length - 1;
  if (mpar !== null) { o.rig.j.push({ p: mirP(o, pt), par: mpar }); o.rig.q.push([0, 0, 0, 1]); }
  rigBind(o); commit(); panel(); req(); return null;
}
function autoRig(kind) {
  let o = selObj(); if (!o || o.kind === 'light' || o.kind === 'group') { V.hud('Tap a model first, then choose an automatic skeleton'); return; }
  if (o.kind !== 'model') { if (!makeSculptable(o)) return; }
  let M = S3.models.get(o.params.model);
  if (o.rig) { o.rig = Object.assign({}, o.rig, { q: o.rig.q.map(() => [0, 0, 0, 1]) }); applyPose(o); }
  const P = M.rest || M.geo.pos; let b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i + k]); b[k + 3] = Math.max(b[k + 3], P[i + k]); }
  M._sc = null; o._ray = null; const sc = rayData(o), cxm = (b[0] + b[3]) / 2, czm = (b[2] + b[5]) / 2, W = b[3] - b[0], H = b[4] - b[1], D = b[5] - b[2];
  /* the middle of the model's thickness at (x, y), looking straight through it front to back */
  const midZ = (x, y) => { const h1 = sculptRay(sc, [x, y, b[5] + 1], [0, 0, -1]); if (!h1) return null; const h2 = sculptRay(sc, [x, y, h1.p[2] - 1e-4], [0, 0, -1]); return h2 ? (h1.p[2] + h2.p[2]) / 2 : h1.p[2]; };
  const snap = (x, y, towards) => { for (let k = 0; k <= 14; k++) { const xx = x + (towards - x) * k / 14, z = midZ(xx, y); if (z !== null) return [xx, y, z]; } return [x, y, czm]; };
  const j = [], add = (p, par) => { j.push({ p, par }); return j.length - 1; };
  if (kind === 'person') {
    const y = (v) => b[1] + v * H, tpose = W > H * .72;
    const hips = add(snap(cxm, y(.5), cxm), -1), spine = add(snap(cxm, y(.62), cxm), hips), chest = add(snap(cxm, y(.73), cxm), spine), neck = add(snap(cxm, y(.84), cxm), chest); add(snap(cxm, y(.93), cxm), neck);
    for (const s2 of [-1, 1]) {
      const sh = add(snap(cxm + s2 * H * .1, y(.8), cxm), chest);
      if (tpose) { const handX = s2 > 0 ? b[3] - H * .04 : b[0] + H * .04, el = add(snap((cxm + s2 * H * .1 + handX) / 2, y(.8), cxm), sh); add(snap(handX, y(.8), cxm), el); }
      else { const el = add(snap(cxm + s2 * H * .14, y(.63), cxm), sh); add(snap(cxm + s2 * H * .15, y(.48), cxm), el); }
      const hp = add(snap(cxm + s2 * H * .055, y(.47), cxm), hips), kn = add(snap(cxm + s2 * H * .06, y(.27), cxm), hp); add(snap(cxm + s2 * H * .06, y(.05), cxm), kn);
    }
  } else {
    const ax = W >= H && W >= D ? 0 : H >= D ? 1 : 2, n = 7;
    for (let k = 0; k < n; k++) { const t = (k + .5) / n, p = [cxm, (b[1] + b[4]) / 2, czm]; p[ax] = b[ax] + (b[ax + 3] - b[ax]) * t; if (ax !== 2) { const z = midZ(p[0], p[1]); if (z !== null) p[2] = z; } add(p, k - 1); }
  }
  let names = null; if (kind === 'person') { const rs = j[5].p[0] < cxm ? ['R', 'L'] : ['L', 'R'], side = (sx) => ['upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot'].map(b => b + '.' + sx); names = ['hips', 'spine', 'chest', 'neck', 'head', ...side(rs[0]), ...side(rs[1])]; }
  begin(); o.rig = { j, q: j.map(() => [0, 0, 0, 1]), mx: cxm, col: o.rig && o.rig.col, names }; M.rest = null; M._rig = null; rigBind(o); commit();
  S3.rigAdd = false; S3.rigMove = false; S3.rigSel = -1; panel(); req();
  V.hud(kind === 'person' ? 'Skeleton fitted: drag a white joint to pose · use Move joints to adjust any that sit wrong' : 'Chain fitted: drag a joint to bend it');
}
function rigMoveDrag(a, p) {
  const o = a.o, k = a.k, m = modelOf(o), inv = M4.inv(m), C = M4.pt(m, o.rig.j[k].p), r = ray(p.x, p.y), vd = unit(sub(C.slice(0, 3), eye())), den = dot(r.d, vd); if (Math.abs(den) < 1e-6) return;
  const t = dot(sub(C.slice(0, 3), r.o), vd) / den; o.rig.j = o.rig.j.slice(); const np = M4.pt(inv, [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t, r.o[2] + r.d[2] * t]).slice(0, 3);
  if (a.mid) np[0] = rigMid(o); // a middle joint stays on the middle line
  o.rig.j[k] = { p: np, par: o.rig.j[k].par }; if (a.mate >= 0) o.rig.j[a.mate] = { p: mirP(o, np), par: o.rig.j[a.mate].par }; req();
}
/* ---------- mirror mode: left and right sides of a skeleton move together ---------- */
function rigMid(o) { // the mirror plane (x = mid) in the model's own space
  if (o.rig && typeof o.rig.mx === 'number') return o.rig.mx;
  const M = S3.models.get(o.params.model); if (!M) return 0; const P = M.rest || M.geo.pos; let lo = 1e9, hi = -1e9; for (let i = 0; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return (lo + hi) / 2;
}
function rigSize(o) { const J = o.rig.j; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; J.forEach(j => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], j.p[i]); hi[i] = Math.max(hi[i], j.p[i]); } }); return Math.max(1e-3, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); }
const mirP = (o, p) => [2 * rigMid(o) - p[0], p[1], p[2]];
/* the joint on the other side (-1 if it sits on the middle line or has no partner) */
function rigMate(o, k) {
  const J = o.rig.j, mx = rigMid(o), tol = rigSize(o) * .04; if (k < 0 || !J[k] || Math.abs(J[k].p[0] - mx) < tol) return -1;
  const t = mirP(o, J[k].p); let best = -1, bd = tol * 1.5; J.forEach((j, i) => { if (i === k) return; const d = Math.hypot(j.p[0] - t[0], j.p[1] - t[1], j.p[2] - t[2]); if (d < bd) { bd = d; best = i; } }); return best;
}
const mirQ = (q) => [q[0], -q[1], -q[2], q[3]];
function mirrorPose(o, k) { if (!S3.rigMirror) return; const m = rigMate(o, k); if (m < 0 || o.rig.j[m].par < 0) return; o.rig.q = o.rig.q.slice(); o.rig.q[m] = mirQ(o.rig.q[k]); applyPose(o); }
const qAxis = (ax, ang) => { const s2 = Math.sin(ang / 2); return [ax[0] * s2, ax[1] * s2, ax[2] * s2, Math.cos(ang / 2)]; };
/* turn bone k by an angle around an axis given in the model's posed space (pivot = the bone's start joint) */
function turnBone(o, k, q0, axisName, ang) {
  o.rig.q = q0.map(q => q.slice()); const J = o.rig.j, pa = J[k].par; if (pa < 0) return;
  const { acc, pos } = rigPose(o); let ax;
  if (axisName === 'twist') ax = unit(sub(pos[k], pos[pa]));
  else if (axisName === 'x') ax = [1, 0, 0]; else if (axisName === 'y') ax = [0, 1, 0]; else if (axisName === 'z') ax = [0, 0, 1];
  else { const m = modelOf(o), inv = M4.inv(m), H = M4.pt(m, pos[pa]), e3 = eye(), toCam = unit(sub(e3, H.slice(0, 3))), a = M4.pt(inv, H.slice(0, 3)).slice(0, 3), b = M4.pt(inv, [H[0] + toCam[0], H[1] + toCam[1], H[2] + toCam[2]]).slice(0, 3); ax = unit(sub(b, a)); }
  const dq = qAxis(ax, ang), qp = acc[pa]; o.rig.q[k] = Q.mul(Q.mul(Q.mul(Q.inv(qp), dq), qp), o.rig.q[k] || [0, 0, 0, 1]); const l = Math.hypot(...o.rig.q[k]); o.rig.q[k] = o.rig.q[k].map(v => v / l);
  applyPose(o); mirrorPose(o, k);
}
const headScreen = (o, k) => { const J = o.rig.j, { pos } = rigPose(o), s2 = toScreen(pos[J[k].par], modelOf(o)); return [s2[0], s2[1]]; };
/* R: the selected bone follows the mouse until you click (Esc cancels) */
function rrotStart() {
  const o = selObj(), k = S3.rigSel; if (!o || !o.rig || k < 0 || o.rig.j[k].par < 0) { V.hud('Tap a white joint first, then press R to turn its bone'); return; }
  begin(); const c = headScreen(o, k); S3.rrot = { o, k, q0: o.rig.q.map(q => q.slice()), axis: 'view', c, a0: null, ang: 0 };
  $('.tip', root).textContent = 'Turning: move the mouse · X / Y / Z lock an axis · T twists · click to keep · Esc cancels'; req();
}
function rrotMove(p) { const R2 = S3.rrot; const a = Math.atan2(p.y - R2.c[1], p.x - R2.c[0]); if (R2.a0 === null) { R2.a0 = a; return; } let d = a - R2.a0; R2.ang = -d; turnBone(R2.o, R2.k, R2.q0, R2.axis, R2.ang); }
function rrotEnd(keep) { const R2 = S3.rrot; if (!R2) return; S3.rrot = null; if (keep) commit(); else { R2.o.rig.q = R2.q0; applyPose(R2.o); pendingBefore = null; } $('.tip', root).textContent = TIPS[S3.mode]; panel(); req(); }
function rigDrag(a, p) {
  const o = a.o, J = o.rig.j, k = a.k, pa = J[k].par, { acc, pos } = rigPose(o), m = modelOf(o), inv = M4.inv(m);
  const Hw = M4.pt(m, pos[pa]), Cw = M4.pt(m, pos[k]), r = ray(p.x, p.y), e3 = eye(), vd = unit(sub(Cw.slice(0, 3), e3));
  const den = dot(r.d, vd); if (Math.abs(den) < 1e-6) return; const t = dot(sub(Cw.slice(0, 3), r.o), vd) / den, Tw = [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t, r.o[2] + r.d[2] * t];
  const T = M4.pt(inv, Tw).slice(0, 3), H = pos[pa], C = pos[k];
  const dq = Q.between(sub(C, H), sub(T, H)), qp = acc[pa];
  o.rig.q = o.rig.q.slice(); o.rig.q[k] = Q.mul(Q.mul(Q.mul(Q.inv(qp), dq), qp), o.rig.q[k] || [0, 0, 0, 1]); const l = Math.hypot(...o.rig.q[k]); o.rig.q[k] = o.rig.q[k].map(v => v / l);
  applyPose(o); mirrorPose(o, k);
}

/* ---------- move arrows: drag one to slide the shape along that direction only ---------- */
const AXES = [{ k: 'x', v: [1, 0, 0], c: '#ff5a6e', l: 'X' }, { k: 'y', v: [0, 1, 0], c: '#59d98e', l: 'Y' }, { k: 'z', v: [0, 0, 1], c: '#5aa8ff', l: 'Z' }];
let gizHover = null;
const gizOn = () => { const o = selObj(); return o && visW(o) && (S3.mode === 'view' || S3.mode === 'move') ? o : null; };
/* screen layout of the arrows, in device pixels of the 3D canvas */
function gizmo() {
  const o = gizOn(); if (!o) return null;
  const w = canvas.width, h = canvas.height, cam = camVP(w, h), dpr = w / Math.max(1, canvas.getBoundingClientRect().width);
  const sp = (q) => { const r = M4.pt(cam.vp, q); return [(r[0] + 1) / 2 * w, (1 - r[1]) / 2 * h, r[3]]; };
  const wm = modelOf(o), wpos = [wm[12], wm[13], wm[14]], c = sp(wpos); if (c[2] <= 0) return null;
  const len = 84 * dpr;
  const arrows = AXES.map(a => {
    const t = sp([wpos[0] + a.v[0] * .25, wpos[1] + a.v[1] * .25, wpos[2] + a.v[2] * .25]);
    let dx = t[0] - c[0], dy = t[1] - c[1]; const ppu = Math.hypot(dx, dy) / .25; // pixels per world unit along this axis
    const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
    const k = Math.min(1, ppu * .25 / (14 * dpr)); // shrink an arrow pointing at the camera
    return Object.assign({}, a, { x0: c[0] + dx * 14 * dpr * k, y0: c[1] + dy * 14 * dpr * k, x1: c[0] + dx * len * Math.max(.25, Math.min(1, ppu / (len * 1.2) + .55)), y1: c[1] + dy * len * Math.max(.25, Math.min(1, ppu / (len * 1.2) + .55)), dx, dy, ppu });
  });
  return { o, c, arrows, dpr };
}
function drawGizmo() {
  const gc = $('.giz', root); if (!gc) return; if (gc.width !== canvas.width || gc.height !== canvas.height) { gc.width = canvas.width; gc.height = canvas.height; }
  const g = gc.getContext('2d'); g.clearRect(0, 0, gc.width, gc.height); drawLightIcons(g); drawRig(g); drawTS(g);
  const G = gizmo(); if (!G) return; const d = G.dpr;
  // draw the arrows furthest from the viewer first
  for (const a of G.arrows.slice().sort((p, q) => Math.hypot(p.x1 - p.x0, p.y1 - p.y0) - Math.hypot(q.x1 - q.x0, q.y1 - q.y0))) {
    const on = gizHover === a.k, lw = (on ? 6 : 4.5) * d, hl = 15 * d;
    g.lineCap = 'round'; g.strokeStyle = '#0009'; g.lineWidth = lw + 3 * d; g.beginPath(); g.moveTo(a.x0, a.y0); g.lineTo(a.x1, a.y1); g.stroke();
    g.strokeStyle = on ? '#fff' : a.c; g.lineWidth = lw; g.beginPath(); g.moveTo(a.x0, a.y0); g.lineTo(a.x1 - a.dx * hl * .6, a.y1 - a.dy * hl * .6); g.stroke();
    const px = -a.dy, py = a.dx; g.fillStyle = on ? '#fff' : a.c; g.strokeStyle = '#0009'; g.lineWidth = 1.5 * d;
    g.beginPath(); g.moveTo(a.x1 + a.dx * 3 * d, a.y1 + a.dy * 3 * d); g.lineTo(a.x1 - a.dx * hl + px * hl * .55, a.y1 - a.dy * hl + py * hl * .55); g.lineTo(a.x1 - a.dx * hl - px * hl * .55, a.y1 - a.dy * hl - py * hl * .55); g.closePath(); g.fill(); g.stroke();
    g.font = `600 ${12 * d}px Outfit, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3 * d; g.strokeStyle = '#000b';
    const lx = a.x1 + a.dx * 13 * d, ly = a.y1 + a.dy * 13 * d; g.strokeText(a.l, lx, ly); g.fillStyle = on ? '#fff' : a.c; g.fillText(a.l, lx, ly);
  }
  g.fillStyle = '#fff'; g.strokeStyle = '#000a'; g.lineWidth = 1.5 * d; g.beginPath(); g.arc(G.c[0], G.c[1], 4.5 * d, 0, 6.283); g.fill(); g.stroke();
}
/* light icons */
function lightScreen() {
  const w = canvas.width, h = canvas.height, cam = camVP(w, h), out = [];
  for (const o of S3.objs) { if (o.kind !== 'light' || !visW(o)) continue; const m = modelOf(o), q = M4.pt(cam.vp, [m[12], m[13], m[14]]); if (q[3] <= 0) continue; out.push({ o, x: (q[0] + 1) / 2 * w, y: (1 - q[1]) / 2 * h, m, vp: cam.vp }); }
  return out;
}
function drawLightIcons(g) {
  const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width), r = 13 * dpr;
  for (const L of lightScreen()) {
    const P = L.o.params, on = P.on, col = P.color || '#fff', sel = L.o === selObj();
    if (P.type !== 'bulb') { const d = aimDir(L.o), q = M4.pt(L.vp, [L.m[12] + d[0] * .9, L.m[13] + d[1] * .9, L.m[14] + d[2] * .9]); if (q[3] > 0) { g.setLineDash([5 * dpr, 4 * dpr]); g.strokeStyle = on ? col : '#888'; g.globalAlpha = .8; g.lineWidth = 1.5 * dpr; g.beginPath(); g.moveTo(L.x, L.y); g.lineTo((q[0] + 1) / 2 * g.canvas.width, (1 - q[1]) / 2 * g.canvas.height); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; } }
    g.beginPath(); g.arc(L.x, L.y, r, 0, 6.283); g.fillStyle = on ? '#1b1220ee' : '#1b122088'; g.fill(); g.lineWidth = (sel ? 3 : 1.5) * dpr; g.strokeStyle = sel ? '#d12f86' : on ? col : '#777'; g.stroke();
    g.fillStyle = on ? col : '#777'; g.strokeStyle = on ? col : '#777'; g.lineWidth = 1.6 * dpr;
    if (P.type === 'sun') { g.beginPath(); g.arc(L.x, L.y, r * .35, 0, 6.283); g.fill(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.moveTo(L.x + Math.cos(a) * r * .5, L.y + Math.sin(a) * r * .5); g.lineTo(L.x + Math.cos(a) * r * .75, L.y + Math.sin(a) * r * .75); g.stroke(); } }
    else if (P.type === 'bulb') { g.beginPath(); g.arc(L.x, L.y - r * .12, r * .42, 0, 6.283); g.fill(); g.fillRect(L.x - r * .2, L.y + r * .28, r * .4, r * .25); }
    else if (P.type === 'spot') { g.beginPath(); g.moveTo(L.x - r * .2, L.y - r * .5); g.lineTo(L.x + r * .2, L.y - r * .5); g.lineTo(L.x + r * .5, L.y + r * .45); g.lineTo(L.x - r * .5, L.y + r * .45); g.closePath(); g.fill(); }
    else { g.fillRect(L.x - r * .55, L.y - r * .4, r * 1.1, r * .8); g.fillStyle = '#1b1220'; for (let k = 0; k < 3; k++) g.fillRect(L.x - r * .45 + k * r * .33, L.y - r * .3, r * .22, r * .6); }
  }
}
const lightHit = (p) => { const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width); let best = null, bd = 18 * dpr; for (const L of lightScreen()) { const d = Math.hypot(L.x - p.x, L.y - p.y); if (d < bd) { bd = d; best = L.o; } } return best; };
/* which arrow is under this point (device px) */
/* ---------- turn rings and size handles (Turn and Size modes) ---------- */
function tsGizmo() {
  const o = selObj(), m = S3.mode; if (!o || !visW(o) || o.kind === 'light' || (m !== 'turn' && m !== 'size')) return null;
  const w = canvas.width, h = canvas.height, cam = camVP(w, h), dpr = w / Math.max(1, canvas.getBoundingClientRect().width), wm = modelOf(o), q = M4.pt(cam.vp, [wm[12], wm[13], wm[14]]); if (q[3] <= 0) return null;
  const c = [(q[0] + 1) / 2 * w, (1 - q[1]) / 2 * h], R0 = 92 * dpr;
  if (m === 'turn') return { o, m, c, dpr, rings: [{ k: 'y', l: 'Spin', col: '#59d98e', rx: R0, ry: R0 * .34 }, { k: 'x', l: 'Tip', col: '#ff5a6e', rx: R0 * .34, ry: R0 }, { k: 'z', l: 'Roll', col: '#5aa8ff', rx: R0 * 1.18, ry: R0 * 1.18 }] };
  const b = R0 * .8; return { o, m, c, dpr, b, hs: [{ k: 'all', x: c[0] + b, y: c[1] - b }, { k: 'all', x: c[0] - b, y: c[1] - b }, { k: 'all', x: c[0] + b, y: c[1] + b }, { k: 'all', x: c[0] - b, y: c[1] + b }, { k: 'x', x: c[0] + b, y: c[1], col: '#ff5a6e' }, { k: 'x', x: c[0] - b, y: c[1], col: '#ff5a6e' }, { k: 'y', x: c[0], y: c[1] - b, col: '#59d98e' }, { k: 'y', x: c[0], y: c[1] + b, col: '#59d98e' }] };
}
function tsHit(p) {
  const G = tsGizmo(); if (!G) return null; const tol = 11 * G.dpr;
  if (G.m === 'turn') { let best = null, bd = tol; for (const r of G.rings) for (let i = 0; i < 96; i++) { const a = i / 96 * 6.2832, d = Math.hypot(p.x - (G.c[0] + Math.cos(a) * r.rx), p.y - (G.c[1] + Math.sin(a) * r.ry)); if (d < bd) { bd = d; best = r; } } return best && { G, r: best, id: 'ts' + best.k }; }
  let best = null, bd = 14 * G.dpr; for (const hh of G.hs) { const d = Math.hypot(p.x - hh.x, p.y - hh.y); if (d < bd) { bd = d; best = hh; } } return best && { G, hh: best, id: 'ts' + best.k };
}
function drawTS(g) {
  const G = tsGizmo(); if (!G) return; const d = G.dpr, c = G.c;
  g.save(); g.font = `600 ${11.5 * d}px Outfit, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (G.m === 'turn') for (const r of G.rings) {
    const on = gizHover === 'ts' + r.k; g.lineWidth = (on ? 5 : 3) * d + 3 * d; g.strokeStyle = '#0008'; g.beginPath(); g.ellipse(c[0], c[1], r.rx, r.ry, 0, 0, 6.2832); g.stroke();
    g.lineWidth = (on ? 5 : 3) * d; g.strokeStyle = on ? '#fff' : r.col; g.stroke();
    const lx = r.k === 'y' ? c[0] + r.rx + 22 * d : r.k === 'x' ? c[0] : c[0] + r.rx * .72, ly = r.k === 'y' ? c[1] : r.k === 'x' ? c[1] - r.ry - 12 * d : c[1] - r.ry * .72 - 8 * d;
    g.lineWidth = 3 * d; g.strokeStyle = '#000b'; g.strokeText(r.l, lx, ly); g.fillStyle = on ? '#fff' : r.col; g.fillText(r.l, lx, ly);
  } else {
    const b = G.b; g.setLineDash([6 * d, 5 * d]); g.lineWidth = 1.5 * d; g.strokeStyle = '#ffffffaa'; g.strokeRect(c[0] - b, c[1] - b, b * 2, b * 2); g.setLineDash([]);
    for (const hh of G.hs) { const on = gizHover === 'ts' + hh.k, r = (hh.k === 'all' ? 7 : 6) * d * (on ? 1.3 : 1); g.fillStyle = on ? '#fff' : hh.col || '#f2c94c'; g.strokeStyle = '#000b'; g.lineWidth = 1.5 * d; g.beginPath(); if (hh.k === 'all') g.rect(hh.x - r, hh.y - r, r * 2, r * 2); else g.arc(hh.x, hh.y, r, 0, 6.2832); g.fill(); g.stroke(); }
    g.lineWidth = 3 * d; g.strokeStyle = '#000b'; g.fillStyle = '#fff'; const t = 'corners: all · red: width · green: height'; g.strokeText(t, c[0], c[1] + b + 18 * d); g.fillText(t, c[0], c[1] + b + 18 * d);
  }
  g.fillStyle = '#fff'; g.strokeStyle = '#000a'; g.lineWidth = 1.5 * d; g.beginPath(); g.arc(c[0], c[1], 4 * d, 0, 6.283); g.fill(); g.stroke(); g.restore();
}
function tsDrag(a, p, e) {
  const o = a.o, c = a.c, wrap = (x) => ((x + 180) % 360 + 360) % 360 - 180;
  if (a.r) { const k = a.r.k, i = { x: 0, y: 1, z: 2 }[k]; let v;
    if (k === 'y') v = a.rot0[1] + (p.x - a.start.x) / a.dpr * .6; else if (k === 'x') v = a.rot0[0] + (p.y - a.start.y) / a.dpr * .6;
    else { const ang = Math.atan2(p.y - c[1], p.x - c[0]); if (a.a0 === undefined) a.a0 = ang; let dd = ang - a.a0; v = a.rot0[2] - dd * 180 / Math.PI; }
    if (e.shiftKey) v = Math.round(v / 15) * 15; o.rot = o.rot.slice(); o.rot[i] = wrap(v);
  } else { const k = a.hh.k, d0 = a.d0, d1 = k === 'x' ? Math.abs(p.x - c[0]) : k === 'y' ? Math.abs(p.y - c[1]) : Math.hypot(p.x - c[0], p.y - c[1]), f = clamp(d1 / Math.max(1, d0), .02, 50);
    o.scl = k === 'all' ? a.scl0.map(v => clamp(v * f, .02, 50)) : a.scl0.map((v, j) => j === (k === 'x' ? 0 : 1) ? clamp(v * f, .02, 50) : v);
    if (e.shiftKey) o.scl = o.scl.map(v => Math.round(v * 10) / 10 || .1);
  }
  req(); if (!a.t || Date.now() - a.t > 120) { a.t = Date.now(); panel(); }
}
function gizHit(p) {
  const G = gizmo(); if (!G) return null; let best = null, bd = 16 * G.dpr;
  for (const a of G.arrows) {
    const vx = a.x1 - a.x0, vy = a.y1 - a.y0, L2 = vx * vx + vy * vy || 1, t = clamp(((p.x - a.x0) * vx + (p.y - a.y0) * vy) / L2, 0, 1.15);
    const d = Math.hypot(p.x - (a.x0 + vx * t), p.y - (a.y0 + vy * t)); if (d < bd) { bd = d; best = a; }
  }
  return best && { a: best, o: G.o };
}

/* ---------- pointer handling in the view ---------- */
function bindView() {
  const ptrs = new Map(); let act = null, gest = null;
  const pos = (e) => { const r = canvas.getBoundingClientRect(), dpr = canvas.width / r.width; return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr, cx: e.clientX - r.left, cy: e.clientY - r.top }; };
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); S3.cam.dist = clamp(S3.cam.dist * Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015)), .3, 80); req(); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (S3.rrot) { rrotEnd(e.button !== 2); return; } try { canvas.setPointerCapture(e.pointerId); } catch { }
    ptrs.set(e.pointerId, pos(e));
    if (ptrs.size === 2) { if (act && act.kind === 'paint') endPaint(); if (act && act.kind === 'sculpt') sculptEnd(); if (act && act.kind === 'ink') inkEnd(); if (act && act.kind === 'uvtool') uvToolEnd(); if (act && act.commit) commit(); act = null; const [a, b] = [...ptrs.values()]; gest = { d: Math.hypot(a.cx - b.cx, a.cy - b.cy), m: [(a.cx + b.cx) / 2, (a.cy + b.cy) / 2], dist: S3.cam.dist }; return; }
    if (ptrs.size > 2) return;
    const p = pos(e), m = S3.mode;
    if (e.button === 2 || e.button === 1) { act = { kind: 'pan', last: p }; return; }
    const fingerNav = e.pointerType === 'touch' && V.prefs && V.prefs.pencilOnly;
    if ((m === 'paint' || m === 'erase') && !fingerNav) {
      const hit = pickAt([[p.x, p.y]])[0];
      if (hit && hit.obj.kind !== 'light') {
        const tl = S3.ptool || 'brush'; S3.sel = hit.obj;
        if (tl === 'fill') { const o = hit.obj; if (m === 'erase') paintOp(o, (g, s2) => g.clearRect(0, 0, s2, s2)); else paintOp(o, (g, s2) => { g.fillStyle = V.color; g.fillRect(0, 0, s2, s2); }); act = null; panel(); return; }
        if (tl === 'ink') { if (m === 'erase') { inkErase(hit, p); act = null; return; } if (inkStart(hit, p)) { act = { kind: 'ink' }; return; } }
        else if (tl === 'smudge' || tl === 'blur') { act = { kind: 'uvtool' }; uvToolStart(hit, p, e); return; }
        else { act = { kind: 'paint' }; startPaint(p, e); return; }
      }
      act = { kind: 'orbit', last: p }; return;
    }
    if (m === 'sculpt' && !fingerNav) {
      const hit = pickAt([[p.x, p.y]])[0];
      if (hit && hit.obj.kind !== 'group') { if (S3.sel !== hit.obj) { S3.sel = hit.obj; } if (sculptStart(hit.obj, p, e)) { act = { kind: 'sculpt' }; panel(); return; } }
      act = { kind: 'orbit', last: p }; return;
    }
    if (m === 'pose' && !fingerNav) { const r = rigDown(p, e); act = r ? Object.assign(r, { last: p, start: p }) : { kind: 'orbit', last: p }; return; }
    if (m === 'build') { buildDown(p, e); return; }
    const th = (e.button || 0) === 0 ? tsHit(p) : null;
    if (th) { begin(); gizHover = th.id; const G = th.G; act = { kind: 'ts', o: G.o, r: th.r, hh: th.hh, c: G.c, dpr: G.dpr, start: p, last: p, rot0: G.o.rot.slice(), scl0: G.o.scl.slice(), d0: th.hh ? (th.hh.k === 'x' ? Math.abs(p.x - G.c[0]) : th.hh.k === 'y' ? Math.abs(p.y - G.c[1]) : Math.hypot(p.x - G.c[0], p.y - G.c[1])) : 0, commit: true }; req(); return; }
    const gh = gizHit(p);
    if (gh) { begin(); gizHover = gh.a.k; act = { kind: 'axis', o: gh.o, a: gh.a, start: p, last: p, pos0: gh.o.pos.slice(), commit: true }; req(); return; }
    const lh = lightHit(p), hit = lh ? { obj: lh } : pickAt([[p.x, p.y]])[0];
    if (hit) {
      const r = rootOf(hit.obj), pick = S3.inGroup && rootOf(hit.obj).id === S3.inGroup ? hit.obj : r;
      if (e.shiftKey || e.ctrlKey || e.metaKey || S3.multiMode) { if (S3.multi.has(pick.id)) S3.multi.delete(pick.id); else S3.multi.add(pick.id); if (S3.sel && !S3.multi.size) S3.multi.add(S3.sel.id); S3.sel = pick; panel(); req(); act = { kind: 'orbit', last: p }; return; }
      hit.obj = pick;
      if (S3.sel !== hit.obj) { S3.sel = hit.obj; S3.bsel = -1; S3.multi.clear(); panel(); req(); }
      if (m === 'move' || m === 'turn' || m === 'size') { begin(); const o = hit.obj, r0 = ray(p.x, p.y); act = { kind: m, o, start: p, last: p, pos0: o.pos.slice(), rot0: o.rot.slice(), scl0: o.scl.slice(), plane: o.pos[1], grab: hitPlaneY(r0, o.pos[1]), commit: true }; return; }
      act = { kind: 'orbit', last: p, tapSel: true }; return;
    }
    act = { kind: 'orbit', last: p, tap: p };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (S3.rrot && !ptrs.has(e.pointerId)) { rrotMove(pos(e)); return; }
    if (!ptrs.has(e.pointerId)) { if (e.pointerType !== 'touch') { const pp = pos(e), th = tsHit(pp), h = th ? null : gizHit(pp), k = th ? th.id : h ? h.a.k : null; if (k !== gizHover) { gizHover = k; canvas.style.cursor = k ? 'grab' : ''; req(); } } return; } const p = pos(e); ptrs.set(e.pointerId, p);
    if (gest && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.cx - b.cx, a.cy - b.cy), mm = [(a.cx + b.cx) / 2, (a.cy + b.cy) / 2];
      S3.cam.dist = clamp(gest.dist * gest.d / Math.max(10, d), .3, 80); panBy(mm[0] - gest.m[0], mm[1] - gest.m[1]); gest.m = mm; req(); return;
    }
    if (!act) return;
    const evs = e.getCoalescedEvents && act.kind === 'paint' ? e.getCoalescedEvents() : [e];
    if (act.kind === 'paint') { for (const c of evs) paintAt(pos(c), c); return; }
    if (act.kind === 'ink') { for (const c of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) inkAt(pos(c)); return; }
    if (act.kind === 'uvtool') { uvToolAt(p, e); return; }
    if (act.kind === 'sculpt') { for (const c of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) sculptMove(pos(c), c); return; }
    const dx = p.cx - act.last.cx, dy = p.cy - act.last.cy;
    if (act.tap && Math.hypot(p.cx - act.tap.cx, p.cy - act.tap.cy) > 6) act.tap = null;
    if (act.kind === 'orbit') { S3.cam.yaw -= dx * .4; S3.cam.pitch = clamp(S3.cam.pitch + dy * .4, -89, 89); act.tapSel = false; }
    else if (act.kind === 'pan') panBy(dx, dy);
    else if (act.kind === 'move') {
      const o = act.o;
      if (S3.moveAxis === 'up') { const sc = S3.cam.dist * .0035; o.pos[1] = Math.round((act.pos0[1] - (p.cy - act.start.cy) * sc) * (S3.snap ? 20 : 1000)) / (S3.snap ? 20 : 1000); }
      else { const q = hitPlaneY(ray(p.x, p.y), act.plane); if (q && act.grab) { let nx = act.pos0[0] + q[0] - act.grab[0], nz = act.pos0[2] + q[2] - act.grab[2]; if (S3.snap) { nx = Math.round(nx * 8) / 8; nz = Math.round(nz * 8) / 8; } o.pos[0] = nx; o.pos[2] = nz; } }
    }
    else if (act.kind === 'turn') { const o = act.o; o.rot[1] = wrap(act.rot0[1] + (p.cx - act.start.cx) * .6); o.rot[0] = wrap(act.rot0[0] + (p.cy - act.start.cy) * .6); if (e.shiftKey) { o.rot[0] = Math.round(o.rot[0] / 15) * 15; o.rot[1] = Math.round(o.rot[1] / 15) * 15; } }
    else if (act.kind === 'size') { const o = act.o, f = Math.exp(-(p.cy - act.start.cy) * .006); o.scl = act.scl0.map(s => clamp(s * f, .02, 50)); }
    else if (act.kind === 'bdrag') buildDrag(p);
    else if (act.kind === 'pose') rigDrag(act, p);
    else if (act.kind === 'rigmove') rigMoveDrag(act, p);
    else if (act.kind === 'rotbone') { const a = act.axis === 'twist' ? (p.x - act.start.x) * .012 : (() => { const an = Math.atan2(p.y - act.c[1], p.x - act.c[0]); if (act.a0 === null) act.a0 = an; return -(an - act.a0); })(); turnBone(act.o, act.k, act.q0, act.axis, a); }
    else if (act.kind === 'ts') tsDrag(act, p, e);
    else if (act.kind === 'axis') { const a = act.a, o = act.o, t = ((p.x - act.start.x) * a.dx + (p.y - act.start.y) * a.dy) / Math.max(1e-3, a.ppu); const i = 'xyz'.indexOf(a.k); let v = act.pos0[i] + t; if (S3.snap && !e.shiftKey) v = Math.round(v * 8) / 8; o.pos[i] = v; }
    act.last = p; req();
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
    if (gest) { if (ptrs.size < 2) gest = null; return; }
    if (!act) return; const a = act; act = null;
    if (a.kind === 'paint') { endPaint(); return; }
    if (a.kind === 'ink') { inkEnd(); return; }
    if (a.kind === 'uvtool') { uvToolEnd(); return; }
    if (a.kind === 'sculpt') { sculptEnd(); return; }
    if (a.kind === 'bdrag') { buildUp(a); return; }
    if (a.kind === 'pose' || a.kind === 'rotbone') { commit(); panel(); return; }
    if (a.kind === 'rigmove') { const M = S3.models.get(a.o.params.model); if (M) M._rig = null; rigBind(a.o); commit(); panel(); req(); return; }
    if (a.kind === 'axis' || a.kind === 'ts') { gizHover = null; canvas.style.cursor = ''; req(); }
    if (a.commit) { commit(); panel(); }
    if (a.kind === 'orbit' && a.tap && S3.mode !== 'paint' && S3.mode !== 'erase' && S3.mode !== 'sculpt') { S3.sel = null; S3.multi.clear(); S3.inGroup = 0; panel(); req(); }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const panBy = (dx, dy) => { const c = S3.cam, y = c.yaw * D2R, p = c.pitch * D2R, s = c.dist * .0018; const rgt = [Math.cos(y), 0, -Math.sin(y)], upv = [-Math.sin(p) * Math.sin(y), Math.cos(p), -Math.sin(p) * Math.cos(y)]; for (let i = 0; i < 3; i++) c.tgt[i] += (-dx * rgt[i] + dy * upv[i]) * s; };
  const wrap = (a) => ((a + 180) % 360 + 360) % 360 - 180;
  /* build mode */
  const nearPoint = (p, o) => { const m = modelOf(o); let best = -1, bd = 22 * (canvas.width / canvas.getBoundingClientRect().width); o.params.pts.forEach((q, i) => { const s = toScreen(q, m); if (s[2] <= 0) return; const d = Math.hypot(s[0] - p.x, s[1] - p.y); if (d < bd) { bd = d; best = i; } }); return best; };
  const floorPt = (p, o) => { const inv = M4.inv(modelOf(o)), w = hitPlaneY(ray(p.x, p.y), S3.buildH); if (!w) return null; const l = M4.pt(inv, w).slice(0, 3); if (S3.snap) { l[0] = Math.round(l[0] * 4) / 4; l[2] = Math.round(l[2] * 4) / 4; } l[1] = Math.round(l[1] * 1000) / 1000; return l; };
  function buildDown(p, e) {
    let o = selObj(); if (!o || o.kind !== 'built') { begin(); o = addObj('built', { pts: [], edges: [] }); commit(); }
    const i = nearPoint(p, o);
    begin();
    act = { kind: 'bdrag', o, start: p, last: p, idx: i, moved: false, h0: i >= 0 ? o.params.pts[i][1] : 0 };
  }
  function buildDrag(p) {
    const a = act; if (!a || a.idx < 0) { if (a && Math.hypot(p.cx - a.start.cx, p.cy - a.start.cy) > 6) { a.orbit = true; } if (a && a.orbit) { S3.cam.yaw -= (p.cx - a.last.cx) * .4; S3.cam.pitch = clamp(S3.cam.pitch + (p.cy - a.last.cy) * .4, -89, 89); } return; }
    if (!a.moved && Math.hypot(p.cx - a.start.cx, p.cy - a.start.cy) < 6) return; a.moved = true;
    const o = a.o, P = o.params.pts[a.idx];
    { const m = modelOf(o), inv = M4.inv(m), w = hitPlaneY(ray(p.x, p.y), M4.pt(m, P)[1]); if (w) { let l = M4.pt(inv, w); if (S3.snap) { l[0] = Math.round(l[0] * 4) / 4; l[2] = Math.round(l[2] * 4) / 4; } P[0] = l[0]; P[2] = l[2]; } }
    o._ver++; S3.bsel = a.idx;
  }
  function buildUp(a) {
    const o = a.o, P = o.params;
    if (a.orbit) { pendingBefore = null; return; }
    if (a.moved) { commit(); panel(); req(); return; }
    if (a.idx >= 0) { // tap on a point
      if (S3.bsel === a.idx) S3.bsel = -1;
      else if (S3.bsel >= 0 && P.pts[S3.bsel]) { const s = S3.bsel, t = a.idx; if (!P.edges.some(([x, y]) => x === s && y === t || x === t && y === s)) { P.edges.push([s, t]); o._ver++; } S3.bsel = t; }
      else S3.bsel = a.idx;
    } else { // tap on the floor: new point, joined to the last one
      const l = floorPt(a.start, o); if (!l) { pendingBefore = null; return; }
      P.pts.push(l); const ni = P.pts.length - 1; if (S3.bsel >= 0 && P.pts[S3.bsel]) P.edges.push([S3.bsel, ni]); S3.bsel = ni; o._ver++;
    }
    commit(); panel(); req();
  }
}

/* ================= modeling: sculpting, groups, merging, export ================= */
const SC = { brush: 'draw', radius: 40, strength: .5, invert: false, mirror: [false, false, false], subdivMax: 2e6 };
S3.sc = SC;
const geoOf = (o) => { // geometry of any shape: {pos, nrm, uv, col|null, idx}
  if (o.kind === 'model') { const M = S3.models.get(o.params.model); return M && M.geo; }
  const g = build(o, false); return { pos: new Float32Array(g.p), nrm: new Float32Array(g.n), uv: new Float32Array(g.t), col: null, idx: new Uint32Array(g.i) };
};
const newModelId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fillCol = (g) => { if (!g.col) { g.col = new Float32Array(g.pos.length).fill(1); } return g; };
/* split every triangle in four (edges shared, so no cracks); uv and colours follow */
function subdivide(g) {
  const nv = g.pos.length / 3, tri = g.idx.length / 3, mid = new Map();
  let est = nv + tri * 1.6; const P = [], N = [], T = [], C = [];
  const pos = Array.from(g.pos), nrm = Array.from(g.nrm), uv = Array.from(g.uv), col = Array.from(g.col || new Float32Array(nv * 3).fill(1));
  const m = (a, b) => { const k = a < b ? a * 4294967296 + b : b * 4294967296 + a; let v = mid.get(k); if (v !== undefined) return v; v = pos.length / 3; mid.set(k, v);
    for (let c = 0; c < 3; c++) { pos.push((pos[a * 3 + c] + pos[b * 3 + c]) / 2); col.push((col[a * 3 + c] + col[b * 3 + c]) / 2); }
    let x = nrm[a * 3] + nrm[b * 3], y = nrm[a * 3 + 1] + nrm[b * 3 + 1], z = nrm[a * 3 + 2] + nrm[b * 3 + 2], l = Math.hypot(x, y, z) || 1; nrm.push(x / l, y / l, z / l);
    uv.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2); return v; };
  const idx = new Uint32Array(tri * 12);
  for (let t = 0; t < tri; t++) { const a = g.idx[t * 3], b = g.idx[t * 3 + 1], c = g.idx[t * 3 + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a); idx.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], t * 12); }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), col: new Float32Array(col), idx };
}
/* sculpt data: vertices at the same spot are welded so the surface never tears */
function sculptData(M) {
  if (M._sc) return M._sc;
  const g = M.geo, n = g.pos.length / 3, wid = new Int32Array(n), key = new Map(), W = [];
  for (let i = 0; i < n; i++) { const k = g.pos[i * 3] + ',' + g.pos[i * 3 + 1] + ',' + g.pos[i * 3 + 2]; let w = key.get(k); if (w === undefined) { w = W.length / 3; key.set(k, w); W.push(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); } wid[i] = w; }
  const nw = W.length / 3, nt = g.idx.length / 3, tri = new Int32Array(nt * 3);
  for (let k = 0; k < tri.length; k++) tri[k] = wid[g.idx[k]];
  const csr = (count, fill) => { const st = new Int32Array(count + 1); fill((i) => st[i + 1]++); for (let i = 0; i < count; i++) st[i + 1] += st[i]; const L = new Int32Array(st[count]), cur = st.slice(0, count); fill((i, v) => { L[cur[i]++] = v; }, true); return { st, L }; };
  const vf = csr(nw, (f, second) => { for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) second ? f(tri[t * 3 + j], t) : f(tri[t * 3 + j]); });
  const wr = csr(nw, (f, second) => { for (let i = 0; i < n; i++) second ? f(wid[i], i) : f(wid[i]); });
  const nbS = []; for (let v = 0; v < nw; v++) { const s = new Set(); for (let k = vf.st[v]; k < vf.st[v + 1]; k++) { const t = vf.L[k]; for (let j = 0; j < 3; j++) { const u = tri[t * 3 + j]; if (u !== v) s.add(u); } } nbS.push([...s]); }
  const nb = csr(nw, (f, second) => { for (let v = 0; v < nw; v++) for (const u of nbS[v]) second ? f(v, u) : f(v); });
  const sc = { W: new Float32Array(W), wid, tri, vf, wr, nb, fn: new Float32Array(nt * 3), wn: new Float32Array(nw * 3) };
  for (let t = 0; t < nt; t++) faceNrm(sc, t);
  for (let v = 0; v < nw; v++) vertNrm(sc, v);
  return M._sc = sc;
}
function faceNrm(sc, t) { const W = sc.W, a = sc.tri[t * 3] * 3, b = sc.tri[t * 3 + 1] * 3, c = sc.tri[t * 3 + 2] * 3; const ux = W[b] - W[a], uy = W[b + 1] - W[a + 1], uz = W[b + 2] - W[a + 2], vx = W[c] - W[a], vy = W[c + 1] - W[a + 1], vz = W[c + 2] - W[a + 2]; sc.fn[t * 3] = uy * vz - uz * vy; sc.fn[t * 3 + 1] = uz * vx - ux * vz; sc.fn[t * 3 + 2] = ux * vy - uy * vx; }
function vertNrm(sc, v) { let x = 0, y = 0, z = 0; for (let k = sc.vf.st[v]; k < sc.vf.st[v + 1]; k++) { const t = sc.vf.L[k]; x += sc.fn[t * 3]; y += sc.fn[t * 3 + 1]; z += sc.fn[t * 3 + 2]; } const l = Math.hypot(x, y, z) || 1; sc.wn[v * 3] = x / l; sc.wn[v * 3 + 1] = y / l; sc.wn[v * 3 + 2] = z / l; }
/* a uniform grid over the triangles, for quick "what's under the brush" tests */
function sculptGrid(sc) {
  const W = sc.W, nt = sc.tri.length / 3; let b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
  for (let i = 0; i < W.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], W[i + k]); b[k + 3] = Math.max(b[k + 3], W[i + k]); }
  const pad = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) * .02 + 1e-4; for (let k = 0; k < 3; k++) { b[k] -= pad; b[k + 3] += pad; }
  const R = clamp(Math.round(Math.cbrt(nt) * 1.2), 4, 96), cs = [(b[3] - b[0]) / R, (b[4] - b[1]) / R, (b[5] - b[2]) / R];
  const cells = new Map();
  for (let t = 0; t < nt; t++) { let x0 = 1e30, y0 = 1e30, z0 = 1e30, x1 = -1e30, y1 = -1e30, z1 = -1e30; for (let j = 0; j < 3; j++) { const v = sc.tri[t * 3 + j] * 3; x0 = Math.min(x0, W[v]); x1 = Math.max(x1, W[v]); y0 = Math.min(y0, W[v + 1]); y1 = Math.max(y1, W[v + 1]); z0 = Math.min(z0, W[v + 2]); z1 = Math.max(z1, W[v + 2]); }
    const i0 = clamp(Math.floor((x0 - b[0]) / cs[0]), 0, R - 1), i1 = clamp(Math.floor((x1 - b[0]) / cs[0]), 0, R - 1), j0 = clamp(Math.floor((y0 - b[1]) / cs[1]), 0, R - 1), j1 = clamp(Math.floor((y1 - b[1]) / cs[1]), 0, R - 1), k0 = clamp(Math.floor((z0 - b[2]) / cs[2]), 0, R - 1), k1 = clamp(Math.floor((z1 - b[2]) / cs[2]), 0, R - 1);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) { const c = (i * R + j) * R + k; let a = cells.get(c); if (!a) cells.set(c, a = []); a.push(t); } }
  sc.grid = { b, R, cs, cells };
}
/* nearest hit of a ray (local space) on the sculpt surface */
function sculptRay(sc, o, d) {
  if (!sc.grid) sculptGrid(sc); const { b, R, cs, cells } = sc.grid, W = sc.W;
  let t0 = 0, t1 = 1e30; for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-12) { if (o[k] < b[k] || o[k] > b[k + 3]) return null; continue; } let a = (b[k] - o[k]) / d[k], c = (b[k + 3] - o[k]) / d[k]; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return null; }
  const p = [o[0] + d[0] * (t0 + 1e-7), o[1] + d[1] * (t0 + 1e-7), o[2] + d[2] * (t0 + 1e-7)];
  let ix = clamp(Math.floor((p[0] - b[0]) / cs[0]), 0, R - 1), iy = clamp(Math.floor((p[1] - b[1]) / cs[1]), 0, R - 1), iz = clamp(Math.floor((p[2] - b[2]) / cs[2]), 0, R - 1);
  const step = d.map(v => v > 0 ? 1 : -1), tD = d.map((v, k) => Math.abs(cs[k] / (v || 1e-12))), idx = [ix, iy, iz];
  const tM = d.map((v, k) => { const edge = b[k] + (idx[k] + (v > 0 ? 1 : 0)) * cs[k]; return Math.abs(v) < 1e-12 ? 1e30 : (edge - o[k]) / v; });
  let best = null, bt = 1e30; const seen = new Set();
  for (let guard = 0; guard < R * 3 + 3; guard++) {
    const list = cells.get((idx[0] * R + idx[1]) * R + idx[2]);
    if (list) for (const t of list) { if (seen.has(t)) continue; seen.add(t); const a = sc.tri[t * 3] * 3, bb = sc.tri[t * 3 + 1] * 3, c = sc.tri[t * 3 + 2] * 3;
      const e1 = [W[bb] - W[a], W[bb + 1] - W[a + 1], W[bb + 2] - W[a + 2]], e2 = [W[c] - W[a], W[c + 1] - W[a + 1], W[c + 2] - W[a + 2]], h = crs(d, e2), det = dot(e1, h); if (Math.abs(det) < 1e-14) continue;
      const f = 1 / det, s = [o[0] - W[a], o[1] - W[a + 1], o[2] - W[a + 2]], u = f * dot(s, h); if (u < 0 || u > 1) continue; const q = crs(s, e1), v = f * dot(d, q); if (v < 0 || u + v > 1) continue; const tt = f * dot(e2, q); if (tt > 1e-6 && tt < bt) { bt = tt; best = t; } }
    const ax = tM[0] < tM[1] ? (tM[0] < tM[2] ? 0 : 2) : (tM[1] < tM[2] ? 1 : 2);
    if (best !== null && bt <= tM[ax]) break;
    idx[ax] += step[ax]; if (idx[ax] < 0 || idx[ax] >= R) break; tM[ax] += tD[ax];
  }
  if (best === null) return null;
  const fn = [sc.fn[best * 3], sc.fn[best * 3 + 1], sc.fn[best * 3 + 2]], l = Math.hypot(...fn) || 1;
  return { p: [o[0] + d[0] * bt, o[1] + d[1] * bt, o[2] + d[2] * bt], n: fn.map(v => v / l), t: bt };
}
/* turn a shape into a sculptable mesh with enough detail */
function makeSculptable(o) {
  if (o.kind === 'group' || o.kind === 'light') return null;
  if (o.kind === 'built' && !(gpuOf(o).faces)) { V.hud('Add some faces first (close a loop of lines)'); return null; }
  let M = o.kind === 'model' ? S3.models.get(o.params.model) : null;
  const shared = M && S3.objs.some(x => x !== o && x.kind === 'model' && x.params.model === o.params.model);
  let g = M && !shared ? null : geoOf(o);
  if (!g && M && M.geo.idx.length / 3 >= 30000) return M; // ready as it is
  if (!g) g = M.geo;
  g = fillCol({ pos: g.pos, nrm: g.nrm, uv: g.uv, col: g.col, idx: g.idx });
  let k = 0; while (g.idx.length / 3 < 30000 && k++ < 6) g = subdivide(g);
  const id = newModelId(), NM = { geo: g, atlas: M ? M.atlas : null, name: M ? M.name : o.name };
  S3.models.set(id, NM); begin(); o.kind = 'model'; o.params = { model: id }; o._ver++; commit();
  return NM;
}
let SK = null; // active sculpt stroke
const sculptTouched = (st, v) => { if (!st.before.has(v)) st.before.set(v, [st.sc.W[v * 3], st.sc.W[v * 3 + 1], st.sc.W[v * 3 + 2]]); };
function sculptStart(o, p, e) {
  if (o.rig) { const M0 = S3.models.get(o.params.model); if (M0 && (!M0.rest || !M0._rig)) rigBind(o); }
  const M = makeSculptable(o); if (!M) return false;
  gpuOf(o); const sc = sculptData(M); sc.grid = null; sculptGrid(sc);
  const m = modelOf(o), inv = M4.inv(m), sAvg = Math.cbrt(Math.abs(o.scl[0] * o.scl[1] * o.scl[2])) || 1;
  const gb = sc.grid.b; SK = { o, M, sc, m, inv, sAvg, mc: [(gb[0] + gb[3]) / 2, (gb[1] + gb[4]) / 2, (gb[2] + gb[5]) / 2], before: new Map(), last: null, grab: null, lastScreen: null, dirtyV: new Set() };
  sculptMove(p, e, true); return true;
}
const localRay = (px, py) => { const r = ray(px, py), a = M4.pt(SK.inv, r.o).slice(0, 3), b = M4.pt(SK.inv, [r.o[0] + r.d[0], r.o[1] + r.d[1], r.o[2] + r.d[2]]).slice(0, 3); return { o: a, d: unit(sub(b, a)) }; };
const worldPerPx = (wp) => { const w = canvas.width, h = canvas.height, L = S3.look, e = eye(); if (L.flat) return 2 * S3.cam.dist * Math.tan(L.lens * D2R / 2) / h; const d = Math.hypot(wp[0] - e[0], wp[1] - e[1], wp[2] - e[2]); return 2 * d * Math.tan(L.lens * D2R / 2) / h; };
function sculptMove(p, e, first) {
  const st = SK; if (!st) return;
  const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width), rPx = SC.radius * dpr;
  const pr = e.pointerType === 'mouse' ? 1 : Math.max(.1, e.pressure || .5);
  const mode = e.shiftKey ? 'smooth' : SC.brush, inv = (SC.invert ? -1 : 1) * (e.altKey ? -1 : 1);
  if (mode === 'grab') {
    if (first) { const lr = localRay(p.x, p.y), h = sculptRay(st.sc, lr.o, lr.d); if (!h) { SK = null; return; } const wp = M4.pt(st.m, h.p), rL = rPx * worldPerPx(wp) / st.sAvg; st.grab = { start: p, h, rL, sets: grabSets(st, h.p, rL) }; return; }
    const g = st.grab; if (!g) return;
    // movement of the pointer, on a plane facing the camera through the grabbed point
    const wp = M4.pt(st.m, g.h.p), k = worldPerPx(wp) / dpr, c = S3.cam, y = c.yaw * D2R, pi = c.pitch * D2R;
    const rgt = [Math.cos(y), 0, -Math.sin(y)], upv = [-Math.sin(pi) * Math.sin(y), Math.cos(pi), -Math.sin(pi) * Math.cos(y)], dx = (p.x - g.start.x) / dpr * k * dpr, dy = -(p.y - g.start.y) / dpr * k * dpr;
    const dw = [rgt[0] * dx + upv[0] * dy, rgt[1] * dx + upv[1] * dy, rgt[2] * dx + upv[2] * dy];
    const iv = st.inv, dl = [iv[0] * dw[0] + iv[4] * dw[1] + iv[8] * dw[2], iv[1] * dw[0] + iv[5] * dw[1] + iv[9] * dw[2], iv[2] * dw[0] + iv[6] * dw[1] + iv[10] * dw[2]];
    for (const s of g.sets) for (const [v, w, x, yy, z] of s.list) { sculptTouched(st, v); st.sc.W[v * 3] = x + dl[0] * s.f[0] * w; st.sc.W[v * 3 + 1] = yy + dl[1] * s.f[1] * w; st.sc.W[v * 3 + 2] = z + dl[2] * s.f[2] * w; st.dirtyV.add(v); }
    sculptRefresh(); return;
  }
  // dabs along the path, a quarter of the brush apart
  const pts = []; const lp = st.lastScreen;
  if (!lp || first) pts.push(p); else { const d = Math.hypot(p.x - lp.x, p.y - lp.y), sp = Math.max(2, rPx * .25), n = Math.floor(d / sp); for (let i = 1; i <= n; i++) pts.push({ x: lp.x + (p.x - lp.x) * i * sp / d, y: lp.y + (p.y - lp.y) * i * sp / d }); if (!n) return; }
  for (const q of pts) {
    st.lastScreen = q; const lr = localRay(q.x, q.y), h = sculptRay(st.sc, lr.o, lr.d); if (!h) continue;
    const wp = M4.pt(st.m, h.p), rL = rPx * worldPerPx(wp) / st.sAvg;
    const mc = st.mc; for (const f of mirrors()) dab(st, [mc[0] + (h.p[0] - mc[0]) * f[0], mc[1] + (h.p[1] - mc[1]) * f[1], mc[2] + (h.p[2] - mc[2]) * f[2]], f, rL, SC.strength * pr, inv, mode, [lr.d[0] * f[0], lr.d[1] * f[1], lr.d[2] * f[2]]);
  }
  sculptRefresh();
}
const mirrors = () => { let fs = [[1, 1, 1]]; SC.mirror.forEach((on, k) => { if (on) fs = fs.concat(fs.map(f => f.map((v, j) => j === k ? -v : v))); }); return fs; };
function grabSets(st, c, rL) {
  const mc = st.mc; return mirrors().map(f => { const cc = [mc[0] + (c[0] - mc[0]) * f[0], mc[1] + (c[1] - mc[1]) * f[1], mc[2] + (c[2] - mc[2]) * f[2]], W = st.sc.W, list = []; for (let v = 0; v < W.length / 3; v++) { const dx = W[v * 3] - cc[0], dy = W[v * 3 + 1] - cc[1], dz = W[v * 3 + 2] - cc[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < rL * rL) { const t = 1 - d2 / (rL * rL); list.push([v, t * t, W[v * 3], W[v * 3 + 1], W[v * 3 + 2]]); } } return { f, list }; });
}
function dab(st, c, f, rL, s, inv, mode, rayDir) {
  const sc = st.sc, W = sc.W, r2 = rL * rL, hit = [];
  let nx = 0, ny = 0, nz = 0, px = 0, py = 0, pz = 0;
  for (let v = 0; v < W.length / 3; v++) { const dx = W[v * 3] - c[0], dy = W[v * 3 + 1] - c[1], dz = W[v * 3 + 2] - c[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r2) continue;
    const wn = [sc.wn[v * 3], sc.wn[v * 3 + 1], sc.wn[v * 3 + 2]]; if (wn[0] * rayDir[0] + wn[1] * rayDir[1] + wn[2] * rayDir[2] > .35) continue; // skip the far side of thin parts
    const t = 1 - d2 / r2, w = t * t; hit.push(v, w); nx += wn[0] * w; ny += wn[1] * w; nz += wn[2] * w; px += W[v * 3] * w; py += W[v * 3 + 1] * w; pz += W[v * 3 + 2] * w; }
  if (!hit.length) return;
  let ws = 0; for (let i = 1; i < hit.length; i += 2) ws += hit[i];
  const nl = Math.hypot(nx, ny, nz) || 1, N = [nx / nl, ny / nl, nz / nl], C = [px / ws, py / ws, pz / ws], amt = rL * s;
  const avgNb = (v) => { let x = 0, y = 0, z = 0, n = 0; for (let k = sc.nb.st[v]; k < sc.nb.st[v + 1]; k++) { const u = sc.nb.L[k]; x += W[u * 3]; y += W[u * 3 + 1]; z += W[u * 3 + 2]; n++; } return n ? [x / n, y / n, z / n] : [W[v * 3], W[v * 3 + 1], W[v * 3 + 2]]; };
  const moves = [];
  for (let i = 0; i < hit.length; i += 2) {
    const v = hit[i], w = hit[i + 1], P = [W[v * 3], W[v * 3 + 1], W[v * 3 + 2]]; let d = [0, 0, 0];
    if (mode === 'draw') d = N.map(q => q * amt * .22 * w * inv);
    else if (mode === 'inflate') d = [sc.wn[v * 3], sc.wn[v * 3 + 1], sc.wn[v * 3 + 2]].map(q => q * amt * .18 * w * inv);
    else if (mode === 'smooth') { const a = avgNb(v), k = Math.min(1, .6 * s * w * 2); d = [(a[0] - P[0]) * k, (a[1] - P[1]) * k, (a[2] - P[2]) * k]; }
    else if (mode === 'flatten') { const h = dot(sub(P, C), N); d = N.map(q => -q * h * Math.min(1, .5 * s * w * 2)); }
    else if (mode === 'pinch' || mode === 'crease') { const to = sub(C, P), tn = dot(to, N), tang = [to[0] - N[0] * tn, to[1] - N[1] * tn, to[2] - N[2] * tn], k = .25 * s * w * inv; d = tang.map(q => q * k); if (mode === 'crease') d = d.map((q, j) => q - N[j] * amt * .14 * w * inv); }
    moves.push(v, d);
  }
  for (let i = 0; i < moves.length; i += 2) { const v = moves[i], d = moves[i + 1]; sculptTouched(st, v); W[v * 3] += d[0]; W[v * 3 + 1] += d[1]; W[v * 3 + 2] += d[2]; st.dirtyV.add(v); }
}
/* push changed vertices to the screen */
function sculptRefresh() {
  const st = SK; if (!st || !st.dirtyV.size) return; const sc = st.sc, g = st.M.geo, faces = new Set(), verts = new Set();
  for (const v of st.dirtyV) for (let k = sc.vf.st[v]; k < sc.vf.st[v + 1]; k++) faces.add(sc.vf.L[k]);
  for (const t of faces) { faceNrm(sc, t); for (let j = 0; j < 3; j++) verts.add(sc.tri[t * 3 + j]); }
  let lo = 1e9, hi = -1;
  for (const v of verts) { vertNrm(sc, v); for (let k = sc.wr.st[v]; k < sc.wr.st[v + 1]; k++) { const r = sc.wr.L[k]; g.pos[r * 3] = sc.W[v * 3]; g.pos[r * 3 + 1] = sc.W[v * 3 + 1]; g.pos[r * 3 + 2] = sc.W[v * 3 + 2]; g.nrm[r * 3] = sc.wn[v * 3]; g.nrm[r * 3 + 1] = sc.wn[v * 3 + 1]; g.nrm[r * 3 + 2] = sc.wn[v * 3 + 2]; if (r < lo) lo = r; if (r > hi) hi = r; } }
  st.dirtyV.clear();
  if (hi < lo) return;
  for (const o of S3.objs) { if (o.kind !== 'model' || S3.models.get(o.params.model) !== st.M || !o._gpu || o._gpu.ver !== o._ver) continue; const G = o._gpu;
    gl.bindBuffer(gl.ARRAY_BUFFER, G.bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, lo * 12, g.pos, lo * 3, (hi - lo + 1) * 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.bufs[1]); gl.bufferSubData(gl.ARRAY_BUFFER, lo * 12, g.nrm, lo * 3, (hi - lo + 1) * 3); G.bb = null; }
  req();
}
function sculptEnd() {
  const st = SK; if (!st) return; SK = null; st.sc.grid = null; st.o._ray = null; const rigged = !!st.o.rig;
  if (!st.before.size) return;
  const ids = Int32Array.from(st.before.keys()), before = new Float32Array(ids.length * 3), after = new Float32Array(ids.length * 3), W = st.sc.W;
  ids.forEach((v, i) => { before.set(st.before.get(v), i * 3); after.set([W[v * 3], W[v * 3 + 1], W[v * 3 + 2]], i * 3); });
  const M = st.M, apply = (arr) => { const sc = sculptData(M); ids.forEach((v, i) => { sc.W[v * 3] = arr[i * 3]; sc.W[v * 3 + 1] = arr[i * 3 + 1]; sc.W[v * 3 + 2] = arr[i * 3 + 2]; }); SK = { M, sc, dirtyV: new Set(ids) }; sculptRefresh(); SK = null; if (rigged) unskin(st.o, sc, ids); };
  if (rigged) unskin(st.o, st.sc, ids);
  const o = st.o; if (o._gpu) { const d = Object.getOwnPropertyDescriptor(o._gpu, 'lines'); if (d && 'value' in d) { freeGpu(o); } }
  hist.push({ undo: () => apply(before), redo: () => apply(after) }); if (hist.length > 60) hist.shift(); redo = []; syncHist(); panel();
}
/* a sculpted, posed model: work out where the changed points sit in the unposed (rest) shape */
function unskin(o, sc, wids) {
  const M = S3.models.get(o.params.model); if (!M || !o.rig) return;
  if (!posed(o) || !M.rest || !M._rig) { M.rest = null; M._rig = null; return; } // not posed: the current shape is the rest shape
  const { acc, pos } = rigPose(o), J = o.rig.j, { wi, ww } = M._rig, P = M.geo.pos, N = M.geo.nrm;
  const rotM = (q) => { const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]; }; // column-major 3x3
  const mats = J.map((j, k) => j.par < 0 ? null : { R: rotM(acc[k]), h: J[j.par].p, H: pos[j.par] });
  for (const w of wids) for (let t = sc.wr.st[w]; t < sc.wr.st[w + 1]; t++) {
    const v = sc.wr.L[t], A = new Array(9).fill(0), c = [0, 0, 0]; let ws = 0;
    for (let s2 = 0; s2 < 2; s2++) { const b = wi[v * 2 + s2], wt = ww[v * 2 + s2]; if (b < 0 || !wt) continue; const m = mats[b]; ws += wt; for (let i = 0; i < 9; i++) A[i] += m.R[i] * wt; const Rh = [m.R[0] * m.h[0] + m.R[3] * m.h[1] + m.R[6] * m.h[2], m.R[1] * m.h[0] + m.R[4] * m.h[1] + m.R[7] * m.h[2], m.R[2] * m.h[0] + m.R[5] * m.h[1] + m.R[8] * m.h[2]]; for (let i = 0; i < 3; i++) c[i] += (m.H[i] - Rh[i]) * wt; }
    if (!ws) { M.rest.set(P.subarray(v * 3, v * 3 + 3), v * 3); M.restN.set(N.subarray(v * 3, v * 3 + 3), v * 3); continue; }
    // invert the blended 3x3
    const [a, b2, c2, d, e, f, g, h, i2] = A, det = a * (e * i2 - f * h) - d * (b2 * i2 - c2 * h) + g * (b2 * f - c2 * e); if (Math.abs(det) < 1e-9) continue;
    const inv = [(e * i2 - f * h) / det, -(b2 * i2 - c2 * h) / det, (b2 * f - c2 * e) / det, -(d * i2 - f * g) / det, (a * i2 - c2 * g) / det, -(a * f - c2 * d) / det, (d * h - e * g) / det, -(a * h - b2 * g) / det, (a * e - b2 * d) / det];
    const q = [P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]], n = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
    const mv = (x) => [inv[0] * x[0] + inv[3] * x[1] + inv[6] * x[2], inv[1] * x[0] + inv[4] * x[1] + inv[7] * x[2], inv[2] * x[0] + inv[5] * x[1] + inv[8] * x[2]];
    M.rest.set(mv(q), v * 3); const rn = unit(mv(n)); M.restN.set(rn, v * 3);
  }
}
function addDetail() {
  const o = selObj(); if (!o || o.kind === 'group') return;
  const g0 = geoOf(o); if (!g0) return; const n = g0.idx.length / 3;
  if (n * 4 > SC.subdivMax) { V.hud(`That would be ${(n * 4 / 1e6).toFixed(1)} million triangles, which is too many`); return; }
  const M = o.kind === 'model' ? S3.models.get(o.params.model) : null, g = subdivide(fillCol({ pos: g0.pos, nrm: g0.nrm, uv: g0.uv, col: g0.col, idx: g0.idx })), id = newModelId();
  S3.models.set(id, { geo: g, atlas: M ? M.atlas : null, name: M ? M.name : o.name });
  change(() => { o.kind = 'model'; o.params = { model: id }; o._ver++; });
  V.hud(`${(g.idx.length / 3).toLocaleString()} triangles`);
}

/* ---------- groups ---------- */
S3.multi = new Set();
const rootOf = (o) => { let r = o, k = 0; while (r && r.parent && k++ < 32) { const p = S3.objs.find(x => x.id === r.parent); if (!p) break; r = p; } return r; };
const kidsOf = (g) => S3.objs.filter(x => x.parent === g.id);
const allKids = (g) => { const out = []; for (const k of kidsOf(g)) { out.push(k); if (k.kind === 'group') out.push(...allKids(k)); } return out; };
/* split a matrix made as T*Ry*Rx*Rz*S back into position, turn and size */
function decompose(m) {
  const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const r = (i, s) => m[i] / (s || 1);
  const a = Math.asin(clamp(-r(9, sz), -1, 1)), c = Math.atan2(r(1, sx), r(5, sy)), b = Math.atan2(r(8, sz), r(10, sz));
  const R = (v) => Math.round(v / D2R * 100) / 100;
  return { pos: [m[12], m[13], m[14]], rot: [R(a), R(b), R(c)], scl: [sx, sy, sz] };
}
function groupSel() {
  const items = [...S3.multi].map(id => S3.objs.find(o => o.id === id)).filter(Boolean).map(rootOf).filter((o, i, a) => a.indexOf(o) === i);
  if (items.length < 2) { V.hud('Select two or more shapes to group'); return; }
  change(() => {
    let x = 0, z = 0, y = 1e9; for (const o of items) { const w = modelOf(o); x += w[12]; z += w[14]; y = Math.min(y, w[13]); }
    const g = addObj('group', {}, { name: 'Group', pos: [x / items.length, 0, z / items.length], color: '#ffffff' });
    for (const o of items) { o.parent = g.id; o.pos = [o.pos[0] - g.pos[0], o.pos[1], o.pos[2] - g.pos[2]]; }
    S3.sel = g; S3.multi.clear();
  });
  V.hud('Grouped: they now move, turn and size together');
}
function ungroup() {
  const g = selObj(); if (!g || g.kind !== 'group') return;
  change(() => { for (const k of kidsOf(g)) { const d = decompose(modelOf(k)); delete k.parent; Object.assign(k, d); } S3.objs.splice(S3.objs.indexOf(g), 1); S3.sel = null; });
}
/* bake shapes into one sculptable model; their paint and colours come along */
function mergeSel() {
  let items = [...S3.multi].map(id => S3.objs.find(o => o.id === id)).filter(Boolean).map(rootOf);
  if (items.length < 2 && selObj() && selObj().kind === 'group') items = [selObj()];
  items = items.filter((o, i, a) => a.indexOf(o) === i);
  const leaves = []; for (const o of items) { if (o.kind === 'group') leaves.push(...allKids(o).filter(k => k.kind !== 'group' && k.kind !== 'light' && k.visible)); else if (o.kind !== 'light') leaves.push(o); }
  if (leaves.length < 2) { V.hud('Select two or more shapes (or a group) to merge'); return; }
  const TS = S3.texSize, n = leaves.length, gN = Math.ceil(Math.sqrt(n)), cs = TS / gN, pad = Math.max(2, cs * .01), atlas = mk(TS, TS), ag = cx(atlas);
  let nv = 0, ni = 0; const gs = leaves.map(o => { const g = geoOf(o); nv += g.pos.length / 3; ni += g.idx.length; return g; });
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0, x0 = 1e30, z0 = 1e30, x1 = -1e30, z1 = -1e30, y0 = 1e30;
  leaves.forEach((o, k) => {
    const g = gs[k], m = modelOf(o), nm = M4.nrm(m), c = hex3(o.color), cxp = (k % gN) * cs + pad, cyp = Math.floor(k / gN) * cs + pad, cw = cs - 2 * pad;
    const M = o.kind === 'model' ? S3.models.get(o.params.model) : null, src = o.tex || (M && M.atlas);
    if (src) ag.drawImage(src, cxp, cyp, cw, cw);
    for (let v = 0; v < g.pos.length / 3; v++) {
      const q = M4.pt(m, [g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2]]), i = (ov + v) * 3; pos[i] = q[0]; pos[i + 1] = q[1]; pos[i + 2] = q[2];
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); y0 = Math.min(y0, q[1]);
      const a = g.nrm[v * 3], b = g.nrm[v * 3 + 1], cc = g.nrm[v * 3 + 2], X = nm[0] * a + nm[3] * b + nm[6] * cc, Y = nm[1] * a + nm[4] * b + nm[7] * cc, Z = nm[2] * a + nm[5] * b + nm[8] * cc, l = Math.hypot(X, Y, Z) || 1; nrm[i] = X / l; nrm[i + 1] = Y / l; nrm[i + 2] = Z / l;
      const vc = g.col ? [g.col[v * 3], g.col[v * 3 + 1], g.col[v * 3 + 2]] : [1, 1, 1]; col[i] = vc[0] * c[0]; col[i + 1] = vc[1] * c[1]; col[i + 2] = vc[2] * c[2];
      uv[(ov + v) * 2] = (cxp + clamp(g.uv[v * 2], 0, 1) * cw) / TS; uv[(ov + v) * 2 + 1] = (cyp + clamp(g.uv[v * 2 + 1], 0, 1) * cw) / TS;
    }
    for (let j = 0; j < g.idx.length; j++) idx[oi + j] = g.idx[j] + ov;
    if (det3(m) < 0) for (let j = oi; j < oi + g.idx.length; j += 3) { const t = idx[j + 1]; idx[j + 1] = idx[j + 2]; idx[j + 2] = t; }
    ov += g.pos.length / 3; oi += g.idx.length;
  });
  const cX = (x0 + x1) / 2, cZ = (z0 + z1) / 2; for (let i = 0; i < pos.length; i += 3) { pos[i] -= cX; pos[i + 1] -= y0; pos[i + 2] -= cZ; }
  const id = newModelId(); S3.models.set(id, { geo: { pos, nrm, uv, col, idx }, atlas: null, name: 'Merged shape' });
  change(() => {
    const gone = new Set(); for (const o of items) { gone.add(o); if (o.kind === 'group') allKids(o).forEach(k => gone.add(k)); }
    S3.objs = S3.objs.filter(o => !gone.has(o));
    const o = addObj('model', { model: id }, { name: 'Merged shape', pos: [cX, y0, cZ], color: '#ffffff' }); o.tex = atlas; S3.multi.clear();
  });
  V.hud('Merged into one shape: you can sculpt across the joins now');
}
const det3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);

/* ---------- export ---------- */
const s2l = (c) => Math.pow(c, 2.2);
const exportList = (scope) => {
  let objs = scope === 'sel' && selObj() ? [selObj()] : S3.objs.filter(o => !o.parent);
  const out = []; for (const o of objs) { if (o.kind === 'group') out.push(...allKids(o).filter(k => k.kind !== 'group' && visW(k))); else if (visW(o)) out.push(o, ...allKids(o).filter(k => k.kind !== 'group' && visW(k))); }
  return out.map(o => { const g = geoOf(o); if (!g || !g.idx.length) return null; const m = modelOf(o), nm = M4.nrm(m), n = g.pos.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { const q = M4.pt(m, [g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2]]); P.set(q.slice(0, 3), v * 3); const a = g.nrm[v * 3], b = g.nrm[v * 3 + 1], c = g.nrm[v * 3 + 2], X = nm[0] * a + nm[3] * b + nm[6] * c, Y = nm[1] * a + nm[4] * b + nm[7] * c, Z = nm[2] * a + nm[5] * b + nm[8] * c, l = Math.hypot(X, Y, Z) || 1; N.set([X / l, Y / l, Z / l], v * 3); }
    let I = g.idx; if (det3(m) < 0) { I = I.slice(); for (let j = 0; j < I.length; j += 3) { const t = I[j + 1]; I[j + 1] = I[j + 2]; I[j + 2] = t; } }
    const M = o.kind === 'model' ? S3.models.get(o.params.model) : null;
    return { o, name: o.name.replace(/[^\w\- ]+/g, '').trim() || 'shape', P, N, T: g.uv, C: g.col, I, tex: o.texHide ? null : o.tex || (M && M.atlas) || null, color: hex3(o.color) }; }).filter(Boolean);
};
const pngOf = (c) => new Promise(r => c.toBlob(b => b.arrayBuffer().then(a => r(new Uint8Array(a))), 'image/png'));
async function exportGLB(list) {
  const json = { asset: { version: '2.0', generator: 'Vela' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [], images: [], textures: [], samplers: [{ magFilter: 9729, minFilter: 9987 }] };
  const chunks = []; let off = 0;
  const view = (u8, target) => { const pad = (4 - off % 4) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } chunks.push(u8); json.bufferViews.push(Object.assign({ buffer: 0, byteOffset: off, byteLength: u8.byteLength }, target ? { target } : {})); off += u8.byteLength; return json.bufferViews.length - 1; };
  const acc = (arr, type, ct, target, minmax) => { const bv = view(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), target); const a = { bufferView: bv, componentType: ct, count: arr.length / ({ VEC3: 3, VEC2: 2, SCALAR: 1 }[type]), type }; if (minmax) Object.assign(a, minmax); json.accessors.push(a); return json.accessors.length - 1; };
  for (const e of list) {
    let mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30]; for (let i = 0; i < e.P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], e.P[i + k]); mx[k] = Math.max(mx[k], e.P[i + k]); }
    const attrs = { POSITION: acc(e.P, 'VEC3', 5126, 34962, { min: mn, max: mx }), NORMAL: acc(e.N, 'VEC3', 5126, 34962), TEXCOORD_0: acc(new Float32Array(e.T), 'VEC2', 5126, 34962) };
    if (e.C) { const lc = new Float32Array(e.C.length); for (let i = 0; i < lc.length; i++) lc[i] = s2l(e.C[i]); attrs.COLOR_0 = acc(lc, 'VEC3', 5126, 34962); }
    const mat = { name: e.name, pbrMetallicRoughness: { baseColorFactor: [...e.color.map(s2l), 1], metallicFactor: 0, roughnessFactor: .8 }, doubleSided: true };
    if (e.tex) { const bv = view(await pngOf(e.tex)); json.images.push({ bufferView: bv, mimeType: 'image/png' }); json.textures.push({ source: json.images.length - 1, sampler: 0 }); mat.pbrMetallicRoughness.baseColorTexture = { index: json.textures.length - 1 }; mat.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1]; }
    json.materials.push(mat);
    json.meshes.push({ name: e.name, primitives: [{ attributes: attrs, indices: acc(new Uint32Array(e.I), 'SCALAR', 5125, 34963), material: json.materials.length - 1 }] });
    json.nodes.push({ name: e.name, mesh: json.meshes.length - 1 }); json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  const bin = new Uint8Array(await new Blob(chunks).arrayBuffer()), binPad = (4 - bin.length % 4) % 4; json.buffers.push({ byteLength: bin.length + binPad });
  if (!json.images.length) { delete json.images; delete json.textures; delete json.samplers; }
  let js = new TextEncoder().encode(JSON.stringify(json)); const jp = (4 - js.length % 4) % 4;
  const total = 12 + 8 + js.length + jp + 8 + bin.length + binPad, head = new DataView(new ArrayBuffer(20));
  head.setUint32(0, 0x46546C67, true); head.setUint32(4, 2, true); head.setUint32(8, total, true); head.setUint32(12, js.length + jp, true); head.setUint32(16, 0x4E4F534A, true);
  const bh = new DataView(new ArrayBuffer(8)); bh.setUint32(0, bin.length + binPad, true); bh.setUint32(4, 0x004E4942, true);
  return new Blob([head, js, new Uint8Array(jp).fill(32), bh, bin, new Uint8Array(binPad)], { type: 'model/gltf-binary' });
}
async function exportOBJ(list, base) {
  let obj = `# Vela 3D export\nmtllib ${base}.mtl\n`, mtl = '# Vela materials\n', vo = 0; const files = [];
  for (const [k, e] of list.entries()) {
    const mn = `${e.name.replace(/\s+/g, '_')}_${k + 1}`; obj += `o ${mn}\n`;
    for (let v = 0; v < e.P.length / 3; v++) { const c = e.C ? [e.C[v * 3] * e.color[0], e.C[v * 3 + 1] * e.color[1], e.C[v * 3 + 2] * e.color[2]] : null; obj += `v ${e.P[v * 3].toFixed(5)} ${e.P[v * 3 + 1].toFixed(5)} ${e.P[v * 3 + 2].toFixed(5)}${c ? ' ' + c.map(x => x.toFixed(3)).join(' ') : ''}\n`; }
    for (let v = 0; v < e.T.length / 2; v++) obj += `vt ${e.T[v * 2].toFixed(5)} ${(1 - e.T[v * 2 + 1]).toFixed(5)}\n`;
    for (let v = 0; v < e.N.length / 3; v++) obj += `vn ${e.N[v * 3].toFixed(4)} ${e.N[v * 3 + 1].toFixed(4)} ${e.N[v * 3 + 2].toFixed(4)}\n`;
    obj += `usemtl ${mn}\n`;
    for (let j = 0; j < e.I.length; j += 3) { const a = e.I[j] + vo + 1, b = e.I[j + 1] + vo + 1, c = e.I[j + 2] + vo + 1; obj += `f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}\n`; }
    vo += e.P.length / 3;
    mtl += `newmtl ${mn}\nKd ${e.tex ? '1 1 1' : e.color.map(x => x.toFixed(3)).join(' ')}\nKa 0 0 0\nKs 0.1 0.1 0.1\nNs 20\nd 1\n`;
    if (e.tex) { const tn = `${mn}.png`; mtl += `map_Kd ${tn}\n`; files.push({ name: tn, data: await pngOf(e.tex) }); }
  }
  const te = new TextEncoder();
  return V.zip([{ name: `${base}.obj`, data: te.encode(obj) }, { name: `${base}.mtl`, data: te.encode(mtl) }, ...files]);
}
function exportSTL(list) {
  let n = 0; for (const e of list) n += e.I.length / 3;
  const dv = new DataView(new ArrayBuffer(84 + n * 50)); new TextEncoder().encodeInto('Vela 3D export (millimetres, Z up)', new Uint8Array(dv.buffer, 0, 80)); dv.setUint32(80, n, true);
  let o = 84; const S = 100; // 1 unit = 100 mm; printers expect Z up
  for (const e of list) for (let j = 0; j < e.I.length; j += 3) {
    const p = [0, 1, 2].map(k => { const v = e.I[j + k]; return [e.P[v * 3] * S, -e.P[v * 3 + 2] * S, e.P[v * 3 + 1] * S]; }), f = unit(crs(sub(p[1], p[0]), sub(p[2], p[0])));
    [f, ...p].forEach(q => { dv.setFloat32(o, q[0], true); dv.setFloat32(o + 4, q[1], true); dv.setFloat32(o + 8, q[2], true); o += 12; }); o += 2;
  }
  return new Blob([dv.buffer], { type: 'model/stl' });
}
/* ---------- .vene export (for the Vene app): shapes, colors, paint and skeletons ---------- */
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const venc = (a) => ({ _t: a instanceof Uint32Array ? 'u32' : a instanceof Uint16Array ? 'u16' : a instanceof Int32Array ? 'i32' : 'f32', b: b64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) });
const PERSON_PAR = '-1,0,1,2,3,2,5,6,0,8,9,2,11,12,0,14,15';
const VENE_CHILD = { hips: 'spine', spine: 'chest', chest: 'neck', neck: 'head', 'upperArm.L': 'foreArm.L', 'foreArm.L': 'hand.L', 'upperArm.R': 'foreArm.R', 'foreArm.R': 'hand.R', 'thigh.L': 'shin.L', 'shin.L': 'foot.L', 'thigh.R': 'shin.R', 'shin.R': 'foot.R' };
const VENE_LIMB = (n) => /^(upperArm|foreArm|hand|thigh|shin|foot)\.[LR]$/.test(n);
const hexOf = (c) => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
function veneMat(o, e) {
  const m = matOf(o), rec = { color: e.C ? '#ffffff' : hexOf(e.color), rough: clamp(1 - m.gloss, .02, 1), metal: m.metal || 0, emissive: hexOf(e.color), emiI: m.glow ? m.glow : 0, opacity: m.glass ? .35 : 1, wire: false, flat: false, preset: m.metal ? 'Metal' : 'Plastic' };
  if (e.tex) rec.map = e.tex.toDataURL('image/png');
  return rec;
}
function veneColors(e) { if (!e.C) return null; const out = new Float32Array(e.C.length); for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = s2l(clamp(e.C[i + k] * e.color[k], 0, 1)); return out; }
const flipV = (T) => { const t = new Float32Array(T.length); for (let i = 0; i < T.length; i += 2) { t[i] = T[i]; t[i + 1] = 1 - T[i + 1]; } return t; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2)).toUpperCase();
function veneSkin(o, e) {
  const M = S3.models.get(o.params.model); if (!M.rest || !M._rig) rigBind(o);
  const J = o.rig.j, n = J.length, m = modelOf(o), rest = M.rest || M.geo.pos, nv = rest.length / 3;
  // the shape in its unposed form, placed in the world
  const P = new Float32Array(nv * 3); for (let v = 0; v < nv; v++) P.set(M4.pt(m, [rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]]).slice(0, 3), v * 3);
  // joint names: Vene's own for a person skeleton, so its poses work on it
  let names = o.rig.names && o.rig.names.length === n ? o.rig.names.slice() : null;
  if (!names && J.map(x => x.par).join(',') === PERSON_PAR) { const mid = rigMid(o), rs = J[5].p[0] < mid ? ['R', 'L'] : ['L', 'R'], side = (sx) => ['upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot'].map(b => b + '.' + sx); names = ['hips', 'spine', 'chest', 'neck', 'head', ...side(rs[0]), ...side(rs[1])]; }
  if (!names) names = J.map((x, k) => 'bone' + k);
  const root = J.findIndex(x => x.par < 0); if (root >= 0 && !names.includes('hips')) names[root] = 'hips';
  const G = {}; J.forEach((x, k) => G[names[k]] = M4.pt(m, x.p).slice(0, 3));
  let lo = 1e9, hi = -1e9; for (let v = 1; v < P.length; v += 3) { lo = Math.min(lo, P[v]); hi = Math.max(hi, P[v]); } G._H = Math.max(.1, hi - lo);
  // each bone's resting direction, worked out the way Vene does
  const wq = names.map((nm, k) => { if (!VENE_LIMB(nm)) return [0, 0, 0, 1]; const src = nm.startsWith('hand') ? 'foreArm' + nm.slice(4) : nm.startsWith('foot') ? 'shin' + nm.slice(4) : nm, ch = VENE_CHILD[src]; if (!G[ch] || !G[src]) return [0, 0, 0, 1]; return Q.between([0, -1, 0], sub(G[ch], G[src])); });
  const bones = J.map((x, k) => { if (x.par < 0) return { n: names[k], p: null, pos: G[names[k]].slice(), q: [0, 0, 0, 1] }; const ip = Q.inv(wq[x.par]); return { n: names[k], p: names[x.par], pos: Q.rot(ip, sub(G[names[k]], G[names[x.par]])), q: Q.mul(ip, wq[k]) }; });
  // the pose: Vela turns segment (parent -> k) by acc[k]; Vene turns the bone sitting at the parent joint
  const mr = m.slice(0, 12), sx = Math.hypot(mr[0], mr[1], mr[2]) || 1, sy = Math.hypot(mr[4], mr[5], mr[6]) || 1, sz = Math.hypot(mr[8], mr[9], mr[10]) || 1;
  const Ro = qFromMat([mr[0] / sx, mr[1] / sx, mr[2] / sx, mr[4] / sy, mr[5] / sy, mr[6] / sy, mr[8] / sz, mr[9] / sz, mr[10] / sz]);
  const { acc } = rigPose(o), accW = acc.map(a => Q.mul(Q.mul(Ro, a), Q.inv(Ro)));
  const kids = J.map((_, k) => J.map((y, i) => y.par === k ? i : -1).filter(i => i >= 0)), same = (a, b) => Math.abs(Q.mul(Q.inv(a), b)[3]) > .9999;
  const A = new Array(n); J.forEach((x, k) => { const ks = kids[k]; if (x.par < 0) A[k] = ks.length && ks.every(i => same(accW[i], accW[ks[0]])) ? accW[ks[0]] : [0, 0, 0, 1]; else A[k] = ks.length ? accW[ks[0]] : A[x.par]; });
  const Wp = J.map((x, k) => Q.mul(A[k], wq[k])), pose = { hipsY: 1 };
  J.forEach((x, k) => { const L = x.par < 0 ? Wp[k] : Q.mul(Q.inv(Wp[x.par]), Wp[k]), l = Math.hypot(...L) || 1; pose[names[k]] = L.map(v => v / l); });
  // skin weights: Vela's bone k moves with the Vene bone at its parent joint
  const { wi, ww } = M._rig, si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  for (let v = 0; v < nv; v++) { let any = 0; for (let s2 = 0; s2 < 2; s2++) { const b = wi[v * 2 + s2], w = ww[v * 2 + s2]; if (b < 0 || !w) continue; si[v * 4 + s2] = J[b].par; sw[v * 4 + s2] = w; any += w; } if (!any) { si[v * 4] = Math.max(0, root); sw[v * 4] = 1; } }
  let I = M.geo.idx; if (det3(m) < 0) { I = Uint32Array.from(I); for (let j = 0; j < I.length; j += 3) { const t = I[j + 1]; I[j + 1] = I[j + 2]; I[j + 2] = t; } }
  return { P, I, rig: { guide: G, bones }, si, sw, pose };
}
function qFromMat(r) { // column-major 3x3 -> quaternion
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = r, t = m00 + m11 + m22; let q;
  if (t > 0) { const s2 = .5 / Math.sqrt(t + 1); q = [(m21 - m12) * s2, (m02 - m20) * s2, (m10 - m01) * s2, .25 / s2]; }
  else if (m00 > m11 && m00 > m22) { const s2 = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [.25 * s2, (m01 + m10) / s2, (m02 + m20) / s2, (m21 - m12) / s2]; }
  else if (m11 > m22) { const s2 = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s2, .25 * s2, (m12 + m21) / s2, (m02 - m20) / s2]; }
  else { const s2 = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s2, (m12 + m21) / s2, .25 * s2, (m10 - m01) / s2]; }
  const l = Math.hypot(...q) || 1; return q.map(v => v / l);
}
function exportVENE(list) {
  const items = list.map(e => {
    const o = e.o, it = { id: uuid(), type: 'mesh', kind: 'custom', name: e.name, visible: true, t: [[0, 0, 0], [0, 0, 0, 1], [1, 1, 1]], mat: veneMat(o, e) };
    const col = veneColors(e);
    if (o.kind === 'model' && o.rig && o.rig.j.length > 1) {
      const sk = veneSkin(o, e); it.geo = { pos: venc(sk.P), idx: venc(Uint32Array.from(sk.I)) };
      it.rig = sk.rig; it.si = venc(sk.si); it.sw = venc(sk.sw); it.joints = sk.pose;
    } else it.geo = { pos: venc(e.P), idx: venc(Uint32Array.from(e.I)) };
    if (col) it.colors = venc(col);
    if (e.tex) it.uv = venc(flipV(e.T));
    return it;
  });
  const c = S3.cam, yaw = c.yaw * Math.PI / 180, pit = c.pitch * Math.PI / 180, cp = [c.tgt[0] + Math.sin(yaw) * Math.cos(pit) * c.dist, c.tgt[1] + Math.sin(pit) * c.dist, c.tgt[2] + Math.cos(yaw) * Math.cos(pit) * c.dist];
  return new Blob([JSON.stringify({ app: 'Vene', version: 3, cam: { pos: cp, tgt: c.tgt.slice(), lens: 35 }, items, tracks: {}, env: {}, length: 120, fps: 24, ease: 'smooth', hold: 1 })], { type: 'application/json' });
}
V._exportVene = (scope = 'all') => exportVENE(exportList(scope)); // for tests
function exportDialog() {
  const so = selObj();
  V.modal(`<h2>Export 3D</h2>
    <div class="seg3" id="xfmt" style="display:flex;gap:6px;margin:10px 0"><button class="btn on" data-f="glb">GLB</button><button class="btn" data-f="obj">OBJ (.zip)</button><button class="btn" data-f="stl">STL</button><button class="btn" data-f="vene">Vene</button></div>
    <p class="hint" id="xhint" style="font-size:13px;opacity:.8"></p>
    <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="radio" name="xs" value="all" ${so ? '' : 'checked'}> Everything in the scene</label>
    <label style="display:flex;gap:8px;align-items:center;margin:8px 0;${so ? '' : 'opacity:.4'}"><input type="radio" name="xs" value="sel" ${so ? 'checked' : 'disabled'}> Only ${so ? esc(so.name) : 'the selected shape'}</label>
    <div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-go>Export</button></div>`, (m) => {
    let fmt = 'glb'; const H = { glb: 'One file with shapes, colors and paint. Opens in Blender, Windows 3D Viewer, Procreate, web viewers and game engines.', obj: 'A .zip with the model (.obj), its materials (.mtl) and paint images (.png). Opens almost everywhere.', stl: 'For 3D printing: shape only, no colors. Saved in millimetres (1 grid square = 50 mm) with Z up.', vene: 'For the Vene app: shapes, colors, paint and skeletons (with the current pose), ready to pose and animate in Vene.' };
    const hint = m.querySelector('#xhint'); hint.textContent = H.glb;
    m.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { fmt = b.dataset.f; m.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); m.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('pri', x === b)); hint.textContent = H[fmt]; });
    m.querySelector('[data-f=glb]').classList.add('pri');
    m.querySelector('[data-x]').onclick = V.closeModal;
    m.querySelector('[data-go]').onclick = async () => {
      const scope = m.querySelector('input[name=xs]:checked').value, list = exportList(scope);
      if (!list.length) { V.hud('Nothing to export'); return; }
      const base = (scope === 'sel' && so ? so.name : (V.doc.name || 'Vela scene')).replace(/[^\w\- ]+/g, '').trim() || 'Vela 3D';
      V.closeModal(); V.hud('Exporting…');
      try {
        const blob = fmt === 'glb' ? await exportGLB(list) : fmt === 'obj' ? await exportOBJ(list, base.replace(/\s+/g, '_')) : fmt === 'vene' ? exportVENE(list) : exportSTL(list);
        await V.saveFile(`${base}.${fmt === 'obj' ? 'zip' : fmt}`, blob); V.hud('Exported');
      } catch (e) { console.error(e); V.hud('Export failed: ' + (e.message || e)); }
    };
  });
}
V._sc = { sculptData, sculptRay, sculptGrid, makeSculptable, localRayT: (o, px, py) => { const inv = M4.inv(modelOf(o)), r = ray(px, py), a = M4.pt(inv, r.o).slice(0, 3), b = M4.pt(inv, [r.o[0] + r.d[0], r.o[1] + r.d[1], r.o[2] + r.d[2]]).slice(0, 3); return { o: a, d: unit(sub(b, a)) }; } };
V._export3D = async (fmt, scope = 'all') => { const l = exportList(scope); return fmt === 'glb' ? exportGLB(l) : fmt === 'obj' ? exportOBJ(l, 'test') : exportSTL(l); }; // for tests


/* ---------- small 3D reference window over the canvas ---------- */
function setMini(on) {
  if (!root) return; endPaint(); root.classList.toggle('mini', on); S3.mini = on;
  if (on) { setMode('view'); $('h2', root).textContent = '3D reference'; } else $('h2', root).textContent = S3.editLayer ? '3D · ' + S3.editLayer.name : '3D';
  panel(); setTimeout(req, 30); req();
}
function miniDrag() {
  const hd = $('header', root), rs = $('.rsz', root);
  hd.addEventListener('pointerdown', (e) => { if (!root.classList.contains('mini') || e.target.closest('button')) return; e.preventDefault(); const r = root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, R0 = innerWidth - r.right, B0 = innerHeight - r.bottom;
    const mv = (ev) => { root.style.right = clamp(R0 - (ev.clientX - sx), 0, innerWidth - 120) + 'px'; root.style.bottom = clamp(B0 - (ev.clientY - sy), 0, innerHeight - 60) + 'px'; };
    const upf = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upf); }; addEventListener('pointermove', mv); addEventListener('pointerup', upf); });
  rs.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const r = root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
    const mv = (ev) => { root.style.setProperty('--mw', clamp(r.width - (ev.clientX - sx), 220, innerWidth - 40) + 'px'); root.style.setProperty('--mh', clamp(r.height - (ev.clientY - sy), 160, innerHeight - 80) + 'px'); req(); };
    const upf = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upf); req(); }; addEventListener('pointermove', mv); addEventListener('pointerup', upf); });
}
V.toggle3DRef = () => { if (root && root.classList.contains('mini')) close3D(); else if (root) setMini(true); else V.open3D({ mini: true }); };

/* ---------- match drawing: the canvas shows through the 3D view ---------- */
function matchRef() {
  if (!root) return; const c = $('.camref', root), b = $('[data-h=match]', root); b.style.background = S3.match ? 'var(--acc)' : ''; b.style.color = S3.match ? '#fff' : '';
  if (S3.match) { const d = V.doc, f = V.flatten(V.frame(), true, Math.min(1, 1600 / Math.max(d.w, d.h))); c.width = f.width; c.height = f.height; cx(c).drawImage(f, 0, 0); c.style.display = 'block'; c.style.opacity = S3.matchOp ?? .5; V.hud('Your drawing shows through: orbit, zoom and change Lens until the floor and shapes line up'); }
  else c.style.display = 'none';
  matchPos(); panel();
}
function matchPos() { if (!root || !S3.match) return; const c = $('.camref', root), q = frameRect(); Object.assign(c.style, { left: q.x + 'px', top: q.y + 'px', width: q.w + 'px', height: q.h + 'px', opacity: S3.matchOp ?? .5 }); }

/* ---------- turntable: a spinning view as GIF or video ---------- */
function turntableDialog() {
  V.modal(`<h2>Turntable</h2><p style="font-size:13px;opacity:.8">The camera circles your 3D scene once, using the canvas frame.</p>
    <label class="field"><span>Frames</span><input type="range" id="ttn" min="12" max="120" step="12" value="36"><output>36</output></label>
    <label class="field"><span>Seconds</span><input type="range" id="tts" min="1" max="12" value="4"><output>4</output></label>
    <label class="field"><span>Size (longest side)</span><input type="range" id="ttz" min="240" max="1920" step="40" value="720"><output>720</output></label>
    <label class="field"><span>Background</span><select id="ttb"><option value="doc">Canvas color</option><option value="clear">See-through (GIF only)</option><option value="dark">Dark</option></select></label>
    <div class="acts"><button class="btn" data-x>Cancel</button><button class="btn" data-go="video">Video</button><button class="btn pri" data-go="gif">GIF</button></div>`, (m) => {
    m.querySelectorAll('input[type=range]').forEach(i => i.oninput = () => i.nextElementSibling.textContent = i.value);
    m.querySelector('[data-x]').onclick = V.closeModal;
    m.querySelectorAll('[data-go]').forEach(b => b.onclick = async () => {
      const n = +m.querySelector('#ttn').value, secs = +m.querySelector('#tts').value, z = +m.querySelector('#ttz').value, bg = m.querySelector('#ttb').value, fmt = b.dataset.go; V.closeModal();
      const d = V.doc, asp = d.w / d.h, W = Math.round(asp >= 1 ? z : z * asp) & ~1, H = Math.round(asp >= 1 ? z / asp : z) & ~1, frac = frameRect().frac, yaw0 = S3.cam.yaw, frames = [];
      const tip = $('.tip', root);
      try {
        for (let k = 0; k < n; k++) {
          S3.cam.yaw = yaw0 + 360 * k / n; tip.textContent = `Turntable: frame ${k + 1} of ${n}`; await new Promise(r => setTimeout(r, 0));
          const c = renderTo(W, H, frac); if (bg !== 'clear' || fmt === 'video') { const f = mk(W, H), g = cx(f); g.fillStyle = bg === 'dark' ? '#151017' : d.bg; g.fillRect(0, 0, W, H); g.drawImage(c, 0, 0); frames.push(f); } else frames.push(c);
        }
        S3.cam.yaw = yaw0; req(); tip.textContent = 'Encoding…';
        const name = (V.doc.name || 'Vela') + ' turntable';
        if (fmt === 'gif') { const delay = Math.max(2, Math.round(secs * 100 / n)), blob = await V.encodeGIF(frames, W, H, frames.map(() => delay), bg === 'clear', (p) => tip.textContent = `Encoding GIF ${Math.round(p * 100)}%`); await V.saveFile(name + '.gif', blob); }
        else {
          const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], type = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!type) throw new Error('This system can\'t record video; try GIF');
          const c = mk(W, H), g = cx(c), st = c.captureStream(Math.round(n / secs)), rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 8e6 }), chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data); const done = new Promise(r => rec.onstop = r);
          g.drawImage(frames[0], 0, 0); rec.start(); for (let loop = 0; loop < 2; loop++) for (const f of frames) { g.drawImage(f, 0, 0); await new Promise(r => setTimeout(r, secs * 1000 / n)); } rec.stop(); await done;
          await V.saveFile(name + (type.includes('mp4') ? '.mp4' : '.webm'), new Blob(chunks, { type: type.split(';')[0] }));
        }
        V.hud('Turntable saved');
      } catch (e) { console.error(e); V.hud('Turntable failed: ' + (e.message || e)); }
      S3.cam.yaw = yaw0; tip.textContent = TIPS[S3.mode]; req();
    });
  });
}
V._turntable = async (n, W, H) => { const frames = [], yaw0 = S3.cam.yaw; for (let k = 0; k < n; k++) { S3.cam.yaw = yaw0 + 360 * k / n; frames.push(renderTo(W, H, frameRect().frac)); } S3.cam.yaw = yaw0; return frames; }; // for tests

/* ---------- placing the picture on the canvas ---------- */
function renderTo(W, H, frac) {
  const vs = H / (canvas.height * frac) * (canvas.width / Math.max(1, canvas.getBoundingClientRect().width)), ss = W * 2 <= R3.max && H * 2 <= R3.max && W * H * 4 <= 48e6 ? 2 : 1;
  const t = makeTarget(W * ss, H * ss), cam = camVP(W, H, frac);
  drawScene(t, cam, { grid: false, scale: vs * ss, export: true });
  const out = tex(gl, W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST), ofb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, ofb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, W, H);
  composite(t, cam, ss, { export: true, scale: vs });
  const px = new Uint8ClampedArray(W * H * 4); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const c = mk(W, H), id = new ImageData(W, H), row = W * 4; for (let y = 0; y < H; y++) id.data.set(px.subarray((H - 1 - y) * row, (H - y) * row), y * row);
  cx(c).putImageData(id, 0, 0);
  t.out = out; t.ofb = ofb; freeTarget(t); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return c;
}
V._v3d = { pointOnScreen: (i) => { const o = selObj(), r = canvas.getBoundingClientRect(), k = r.width / canvas.width, q = toScreen(o.params.pts[i], modelOf(o)); return [r.left + q[0] * k, r.top + q[1] * k]; } }; // for tests
V._rigScreen = (o) => rigScreen(o); // for tests
V._3dk = { S3, geoOf, modelOf, M4, camVP, frameRect: () => frameRect(), visW, hex3, gatherLights, matOf, aimDir, canvas: () => canvas,
  place: (c, name) => { const scene = snapshotScene(), editing = S3.editLayer; close3D(); const d = V.doc, full = (() => { if (c.width === d.w && c.height === d.h) return c; const c2 = mk(d.w, d.h), g = cx(c2); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.w, d.h); return c2; })();
    if (editing && d.frames.some(f => f.layers.includes(editing))) { updateLayer(editing, full, scene, 'render'); return; }
    V.structOp('place render', () => { const f = V.frame(), n = V.newLayer(name, full); n.s3d = { scene, mode: 'render' }; f.layers.splice(f.li + 1, 0, n); f.li++; }); V.changed(); V.hud('Render placed on a new layer · double-tap the layer later to edit its 3D scene'); },
  pause: (on) => { S3.paused = on; if (!on) req(); } };
V.render3D = (W, H) => renderTo(W, H, frameRect().frac); // for tests
function updateLayer(l, c, scene, mode) {
  const snap = V.snap(l), g = cx(l.c); g.clearRect(0, 0, l.c.width, l.c.height); g.drawImage(c, 0, 0, l.c.width, l.c.height);
  const old = l.s3d; l.s3d = { scene, mode }; V.commitPix(l, snap, null, 'update 3D layer'); V.changed(); V.hud('3D layer updated');
  void old;
}
function place(guide) {
  if (S3.editLayer && S3.editLayer.s3d && S3.editLayer.s3d.mode === 'render' && V.render3DDialog) { V.render3DDialog(); return; }
  const d = V.doc, k = Math.min(1, R3.max / Math.max(d.w, d.h)), W = Math.round(d.w * k), H = Math.round(d.h * k);
  let c = renderTo(W, H, frameRect().frac);
  if (k < 1) { const c2 = mk(d.w, d.h), g = cx(c2); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.w, d.h); c = c2; }
  const scene = snapshotScene(), editing = S3.editLayer, mode = editing ? editing.s3d.mode : guide ? 'guide' : 'shapes';
  close3D();
  if (editing && V.doc.frames.some(f => f.layers.includes(editing))) { updateLayer(editing, c, scene, mode); return; }
  V.structOp(guide ? '3D guide' : 'place 3D', () => { const f = V.frame(), n = V.newLayer(guide ? '3D guide' : '3D shapes', c); if (guide) n.opacity = .35; n.s3d = { scene, mode }; f.layers.splice(f.li + 1, 0, n); f.li++; });
  V.changed(); V.hud(guide ? 'Placed as a faded guide layer: draw over it on a new layer' : 'Placed on a new layer · double-tap the layer later to edit its 3D scene');
  if (!guide) V.setTool('move');
}

/* ---------- saving with the project ---------- */
async function saveScene(toPng, sc, pre = '') {
  if (!sc.objs.length) return null;
  const files = [], objs = [];
  const used = new Set();
  for (const o of sc.objs) { const e = { id: o.id, parent: o.parent || 0, mat: o.mat || null, inks: o.inks || null, rig: o.rig || null, name: o.name, kind: o.kind, params: o.params, pos: o.pos, rot: o.rot, scl: o.scl, color: o.color, visible: o.visible, texHide: !!o.texHide }; if (o.tex) { e.tex = `${pre}scene3d/tex${o.id}.png`; files.push({ name: e.tex, data: await toPng(o.tex) }); }
    if (o.players) { e.pli = o.pli || 0; e.noBase = !!o.noBase; e.players = []; for (const [i, l] of o.players.entries()) { const f = `${pre}scene3d/pl${o.id}_${i}.png`; files.push({ name: f, data: await toPng(l.c) }); e.players.push({ name: l.name, vis: l.vis, op: l.op, file: f }); } } if (o.kind === 'model') used.add(o.params.model); objs.push(e); }
  for (const id of used) { const M = sc.models.get(id); if (!M) continue; const g = M.geo, head = { v: g.pos.length / 3, i: g.idx.length, name: M.name }, hj = new TextEncoder().encode(JSON.stringify(head)), pad = (4 - (hj.length + 4) % 4) % 4;
    const parts = [new Uint32Array([hj.length + pad]), hj, new Uint8Array(pad).fill(32), g.pos, g.nrm, g.uv, g.col, g.idx]; files.push({ name: `${pre}scene3d/${id}.mesh`, data: new Uint8Array(await new Blob(parts).arrayBuffer()) }); if (M.atlas) files.push({ name: `${pre}scene3d/${id}.png`, data: await toPng(M.atlas) }); if (M.rest) files.push({ name: `${pre}scene3d/${id}.rest`, data: new Uint8Array(await new Blob([M.rest, M.restN]).arrayBuffer()) }); }
  files.unshift({ name: `${pre}scene3d.json`, data: new TextEncoder().encode(JSON.stringify({ objs, cam: sc.cam, look: sc.look })) });
  return files;
}
V.scene3dSave = (toPng) => saveScene(toPng, S3, '');
V.scene3dSaveAt = (toPng, sc, pre) => saveScene(toPng, sc, pre);
V.scene3dParseAt = (files, pre) => parseScene(files, pre);
async function parseScene(files, pre = '') {
  const sc = { objs: [], models: new Map(), cam: { yaw: 35, pitch: 22, dist: 4.2, tgt: [0, .5, 0] }, look: Object.assign({}, LOOK0) };
  if (!files || !files[`${pre}scene3d.json`]) return sc;
  const m = JSON.parse(new TextDecoder().decode(await files[`${pre}scene3d.json`].get()));
  Object.assign(sc.cam, m.cam || {}); Object.assign(sc.look, m.look || {});
  const S3x = sc;
  for (const [n, f] of Object.entries(files)) { if (!n.startsWith(pre)) continue; const mm = n.slice(pre.length).match(/^scene3d\/(.+)\.mesh$/); if (!mm) continue; const b = (await f.get()).slice(), ab = b.buffer, hl = new DataView(ab).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl))); let o = 4 + hl; const take = (T, n) => { const a = new T(ab.slice(o, o + n * T.BYTES_PER_ELEMENT)); o += n * T.BYTES_PER_ELEMENT; return a; };
    const geo = { pos: take(Float32Array, head.v * 3), nrm: take(Float32Array, head.v * 3), uv: take(Float32Array, head.v * 2), col: take(Float32Array, head.v * 3), idx: take(Uint32Array, head.i) };
    let atlas = null; const pf = files[`${pre}scene3d/${mm[1]}.png`]; if (pf) { const im = await createImageBitmap(new Blob([await pf.get()], { type: 'image/png' })); atlas = mk(im.width, im.height); cx(atlas).drawImage(im, 0, 0); }
    const rf = files[`${pre}scene3d/${mm[1]}.rest`]; let rest = null, restN = null; if (rf) { const rb = (await rf.get()).slice().buffer, n3 = head.v * 3; rest = new Float32Array(rb.slice(0, n3 * 4)); restN = new Float32Array(rb.slice(n3 * 4, n3 * 8)); }
    S3x.models.set(mm[1], { geo, atlas, name: head.name, rest, restN }); }
  for (const e of m.objs || []) {
    const o = Object.assign({ tex: null, _ver: 1 }, e); delete o.tex; o.tex = null; uid = Math.max(uid, (e.id | 0) + 1);
    if (e.tex && files[e.tex]) { const img = await createImageBitmap(new Blob([await files[e.tex].get()], { type: 'image/png' })); o.tex = mk(img.width, img.height); cx(o.tex).drawImage(img, 0, 0); }
    if (o.kind === 'model' && !S3x.models.has(o.params.model)) continue;
    if (e.players) { o.players = []; for (const L of e.players) { const f = files[L.file]; if (!f) continue; const im = await createImageBitmap(new Blob([await f.get()], { type: 'image/png' })), c = mk(im.width, im.height); cx(c).drawImage(im, 0, 0); o.players.push({ id: Date.now() + Math.random(), name: L.name, vis: L.vis !== false, op: L.op ?? 1, c }); } }
    S3x.objs.push(o);
  }
  return sc;
}
V.scene3dLoad = async (files) => {
  if (root) close3D(); S3.docRef = V.doc; S3.editLayer = null; S3.stash = null;
  installScene(await parseScene(files, ''), true); S3.sel = null; S3.bsel = -1;
};
const copyC = (c) => { const n = mk(c.width, c.height); cx(n).drawImage(c, 0, 0); return n; };
function cloneObj(o) {
  const c = JSON.parse(JSON.stringify({ id: o.id, parent: o.parent || 0, mat: o.mat || null, inks: o.inks || null, rig: o.rig || null, name: o.name, kind: o.kind, params: o.params, pos: o.pos, rot: o.rot, scl: o.scl, color: o.color, visible: o.visible, pli: o.pli || 0, noBase: !!o.noBase, texHide: !!o.texHide }));
  if (!c.parent) delete c.parent; if (!c.rig) delete c.rig; c._ver = 1; c.tex = o.tex ? copyC(o.tex) : null; if (o.players) c.players = o.players.map(l => ({ id: l.id, name: l.name, vis: l.vis, op: l.op, c: copyC(l.c) }));
  return c;
}
const cloneModel = (M) => ({ geo: { pos: M.geo.pos.slice(), nrm: M.geo.nrm.slice(), uv: M.geo.uv, col: M.geo.col, idx: M.geo.idx }, atlas: M.atlas, name: M.name, rest: M.rest ? M.rest.slice() : null, restN: M.restN ? M.restN.slice() : null });
function snapshotScene(sc = S3) { const models = new Map(); for (const o of sc.objs) if (o.kind === 'model') { const M = sc.models.get(o.params.model); if (M && !models.has(o.params.model)) models.set(o.params.model, cloneModel(M)); } return { objs: sc.objs.map(cloneObj), models, cam: JSON.parse(JSON.stringify(sc.cam)), look: JSON.parse(JSON.stringify(sc.look)) }; }
function installScene(sn, own) {
  const src = own ? sn : snapshotScene(sn);
  S3.objs = src.objs; S3.models = src.models; S3.cam = src.cam; S3.look = Object.assign({}, LOOK0, src.look);
  for (const o of S3.objs) { ALL.set(o.id, o); uid = Math.max(uid, (o.id | 0) + 1); if (o.players && o.players.length) PL.comp(o); }
}
/* reopen the scene a layer was made from */
V.edit3DLayer = (l) => {
  if (!l || !l.s3d) return; if (root) close3D();
  S3.stash = snapshotScene(); installScene(l.s3d.scene); S3.editLayer = l; S3.sel = null; S3.multi.clear();
  V.open3D({ empty: true }); V.hud('Editing the 3D scene of “' + l.name + '”: press Update layer when done');
};
V.layer3D = (l, mode) => { l.s3d = { scene: snapshotScene(), mode }; };
S3.docRef = V.doc || null;
V.on('doc', () => { if (V.doc === S3.docRef) return; S3.docRef = V.doc; if (root) close3D(); S3.models = new Map(); S3.objs = []; S3.sel = null; S3.bsel = -1; }); // only a new document clears the 3D scene

/* helpers for the pen tool: turn a flat outline into 3D */
V.make3DFrom = (pts, how) => {
  // pts in canvas pixels (y down) -> normalized, y up, about 1 unit tall
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const s = Math.max(x1 - x0, y1 - y0) || 1, h = (y1 - y0) / s;
  if (how === 'spin') {
    const prof = pts.map(p => [(p.x - x0) / s, (y1 - p.y) / s]);
    // make sure the outline closes onto the axis at both ends for a solid shape
    const out = prof.slice(); if (out.length && out[0][0] > .001) out.unshift([0, out[0][1]]); if (out[out.length - 1][0] > .001) out.push([0, out[out.length - 1][1]]);
    V.open3D({ add: { kind: 'lathe', params: { profile: out }, name: 'Spun shape', h } });
  } else {
    const poly = pts.map(p => [(p.x - (x0 + x1) / 2) / s, (y1 - p.y) / s - h / 2]);
    V.open3D({ add: { kind: 'extrude', params: { poly, depth: .3 }, name: 'Extruded shape', h } });
  }
};
}
