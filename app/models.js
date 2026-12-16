/* Vela 3D model import: OBJ (+MTL), STL, PLY, glTF / GLB, FBX (binary and text).
   Produces one merged mesh with vertex colors and a texture atlas that doubles as the paint layer. */
'use strict';
{
const { mk, cx, clamp } = V;
V.MODEL_EXT = /\.(obj|stl|ply|glb|gltf|fbx)$/i;
const base = (p) => String(p).replace(/\\/g, '/').split('/').pop().toLowerCase();
const hexOf = (c) => '#' + c.slice(0, 3).map(v => clamp(Math.round(v * 255), 0, 255).toString(16).padStart(2, '0')).join('');

/* a "part": positions (and optional normals, uvs) in world space, triangles, one material */
const part = () => ({ p: [], n: null, t: null, i: [], col: [1, 1, 1], img: null, flipV: true });

/* ---------------- matrices (column-major) ---------------- */
const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const T = (x, y, z) => { const m = I4(); m[12] = x; m[13] = y; m[14] = z; return m; };
const S = (x, y, z) => { const m = I4(); m[0] = x; m[5] = y; m[10] = z; return m; };
const RX = (a) => { const m = I4(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; };
const RY = (a) => { const m = I4(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; };
const RZ = (a) => { const m = I4(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; };
const Q = (x, y, z, w) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
const applyM = (m, p) => { const o = new Array(p.length); for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; o[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; o[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; o[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; } return o; };
const applyN = (m, n) => { // inverse-transpose of the 3x3 part
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], k = m[10];
  const A = e * k - f * h, B = -(d * k - f * g), C = d * h - e * g, D = -(b * k - c * h), E = a * k - c * g, F = -(a * h - b * g), G = b * f - c * e, H = -(a * f - c * d), K = a * e - b * d;
  const o = new Array(n.length); for (let i = 0; i < n.length; i += 3) { const x = n[i], y = n[i + 1], z = n[i + 2]; let X = A * x + D * y + G * z, Y = B * x + E * y + H * z, Z = C * x + F * y + K * z; const l = Math.hypot(X, Y, Z) || 1; o[i] = X / l; o[i + 1] = Y / l; o[i + 2] = Z / l; } return o;
};

/* ---------------- OBJ + MTL ---------------- */
async function parseOBJ(text, files) {
  const V3 = [], VT = [], VN = [], VC = []; const mats = {}; let cur = null; const parts = new Map();
  for (const lib of (text.match(/^mtllib\s+(.+)$/gm) || [])) {
    const f = files.get(base(lib.replace(/^mtllib\s+/, '').trim())); if (!f) continue;
    let m = null; for (const ln of (await f.text()).split(/\r?\n/)) {
      const t = ln.trim().split(/\s+/), k = t[0];
      if (k === 'newmtl') mats[t.slice(1).join(' ')] = m = { col: [.8, .8, .8], tex: null };
      else if (m && k === 'Kd') m.col = t.slice(1, 4).map(Number);
      else if (m && k === 'map_Kd') m.tex = t[t.length - 1];
    }
  }
  const get = (name) => { let p = parts.get(name); if (!p) { p = part(); p.mat = name; p.key = new Map(); parts.set(name, p); } return p; };
  let P = get('');
  const lines = text.split(/\r?\n/);
  for (const ln of lines) {
    const c0 = ln.charCodeAt(0); if (c0 !== 118 && c0 !== 102 && c0 !== 117) continue; // v, f, u
    const t = ln.trim().split(/\s+/);
    if (t[0] === 'v') { V3.push(+t[1], +t[2], +t[3]); if (t.length >= 7) VC.push(+t[4], +t[5], +t[6]); }
    else if (t[0] === 'vt') VT.push(+t[1], +(t[2] || 0));
    else if (t[0] === 'vn') VN.push(+t[1], +t[2], +t[3]);
    else if (t[0] === 'usemtl') { cur = t.slice(1).join(' '); P = get(cur); }
    else if (t[0] === 'f') {
      const ids = [];
      for (let k = 1; k < t.length; k++) {
        if (!t[k]) continue; const [a, b, c] = t[k].split('/');
        let vi = parseInt(a), ti = b ? parseInt(b) : NaN, ni = c ? parseInt(c) : NaN;
        if (vi < 0) vi = V3.length / 3 + vi + 1; if (ti < 0) ti = VT.length / 2 + ti + 1; if (ni < 0) ni = VN.length / 3 + ni + 1;
        const key = vi + '/' + ti + '/' + ni; let id = P.key.get(key);
        if (id === undefined) {
          id = P.p.length / 3; P.key.set(key, id); P.p.push(V3[vi * 3 - 3], V3[vi * 3 - 2], V3[vi * 3 - 1]);
          if (VC.length) { (P.vc || (P.vc = [])).push(VC[vi * 3 - 3], VC[vi * 3 - 2], VC[vi * 3 - 1]); }
          if (!isNaN(ti)) { (P.t || (P.t = [])).push(VT[ti * 2 - 2], VT[ti * 2 - 1]); } else if (P.t) P.t.push(0, 0);
          if (!isNaN(ni)) { (P.n || (P.n = [])).push(VN[ni * 3 - 3], VN[ni * 3 - 2], VN[ni * 3 - 1]); } else if (P.n) P.n.push(0, 1, 0);
        }
        ids.push(id);
      }
      for (let k = 1; k < ids.length - 1; k++) P.i.push(ids[0], ids[k], ids[k + 1]);
    }
  }
  const out = [];
  for (const p of parts.values()) {
    if (!p.i.length) continue; delete p.key;
    const m = mats[p.mat]; if (m) { p.col = m.col; if (m.tex) { const f = files.get(base(m.tex)); if (f) p.img = await img(f); else p.missing = m.tex; } }
    if (p.t && p.t.length / 2 !== p.p.length / 3) p.t = null; if (p.n && p.n.length / 3 !== p.p.length / 3) p.n = null;
    out.push(p);
  }
  return out;
}

/* ---------------- STL ---------------- */
function parseSTL(buf) {
  const dv = new DataView(buf), p = part(); p.n = [];
  const n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
  if (buf.byteLength === 84 + n * 50 && n > 0) {
    for (let k = 0; k < n; k++) { const o = 84 + k * 50, nx = dv.getFloat32(o, true), ny = dv.getFloat32(o + 4, true), nz = dv.getFloat32(o + 8, true); for (let v = 0; v < 3; v++) { const q = o + 12 + v * 12; p.p.push(dv.getFloat32(q, true), dv.getFloat32(q + 4, true), dv.getFloat32(q + 8, true)); p.n.push(nx, ny, nz); } p.i.push(k * 3, k * 3 + 1, k * 3 + 2); }
  } else {
    const txt = new TextDecoder().decode(buf), re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g; let m;
    while ((m = re.exec(txt))) p.p.push(+m[1], +m[2], +m[3]);
    for (let k = 0; k + 2 < p.p.length / 3; k += 3) p.i.push(k, k + 1, k + 2);
  }
  p.n = null; p.flat = true; // STL normals are often missing or wrong; compute our own
  return [p];
}

/* ---------------- PLY ---------------- */
function parsePLY(buf) {
  const u8 = new Uint8Array(buf); let he = 0; const td = new TextDecoder();
  for (let i = 0; i < Math.min(u8.length, 65536); i++) if (u8[i] === 10 && td.decode(u8.subarray(Math.max(0, i - 11), i)).trim().endsWith('end_header')) { he = i + 1; break; }
  const head = td.decode(u8.subarray(0, he)).split(/\r?\n/), els = []; let fmt = 'ascii';
  for (const l of head) { const t = l.trim().split(/\s+/); if (t[0] === 'format') fmt = t[1]; else if (t[0] === 'element') els.push({ name: t[1], n: +t[2], props: [] }); else if (t[0] === 'property') els[els.length - 1].props.push(t[1] === 'list' ? { list: true, ct: t[2], t: t[3], name: t[4] } : { t: t[1], name: t[2] }); }
  const SZ = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
  const le = fmt !== 'binary_big_endian', dv = new DataView(buf); let off = he;
  let tok = null, ti = 0; if (fmt === 'ascii') { tok = td.decode(u8.subarray(he)).trim().split(/\s+/); }
  const rd = (t) => { if (tok) return +tok[ti++]; let v; switch (t) { case 'char': case 'int8': v = dv.getInt8(off); break; case 'uchar': case 'uint8': v = dv.getUint8(off); break; case 'short': case 'int16': v = dv.getInt16(off, le); break; case 'ushort': case 'uint16': v = dv.getUint16(off, le); break; case 'int': case 'int32': v = dv.getInt32(off, le); break; case 'uint': case 'uint32': v = dv.getUint32(off, le); break; case 'float': case 'float32': v = dv.getFloat32(off, le); break; default: v = dv.getFloat64(off, le); } off += SZ[t] || 8; return v; };
  const p = part(); p.flipV = true; let verts = null;
  for (const e of els) {
    if (e.name === 'vertex') {
      const ix = (nm) => e.props.findIndex(q => q.name === nm), X = ix('x'), Y = ix('y'), Z = ix('z'), NX = ix('nx'), U = Math.max(ix('s'), ix('u'), ix('texture_u')), VV = Math.max(ix('t'), ix('v'), ix('texture_v')), R = ix('red'), G = ix('green'), B = ix('blue');
      if (NX >= 0) p.n = []; if (U >= 0 && VV >= 0) p.t = []; if (R >= 0) p.vc = [];
      for (let k = 0; k < e.n; k++) { const row = e.props.map(q => { if (q.list) { const c = rd(q.ct); const a = []; for (let j = 0; j < c; j++) a.push(rd(q.t)); return a; } return rd(q.t); }); p.p.push(row[X], row[Y], row[Z]); if (p.n) p.n.push(row[NX], row[NX + 1], row[NX + 2]); if (p.t) p.t.push(row[U], row[VV]); if (p.vc) { const k8 = /char|int8/.test(e.props[R].t) ? 255 : 1; p.vc.push(row[R] / k8, row[G] / k8, row[B] / k8); } }
      verts = true;
    } else if (e.name === 'face') {
      for (let k = 0; k < e.n; k++) for (const q of e.props) { if (q.list) { const c = rd(q.ct), a = []; for (let j = 0; j < c; j++) a.push(rd(q.t)); if (/vertex_ind/.test(q.name)) for (let j = 1; j < a.length - 1; j++) p.i.push(a[0], a[j], a[j + 1]); } else rd(q.t); }
    } else { for (let k = 0; k < e.n; k++) for (const q of e.props) { if (q.list) { const c = rd(q.ct); for (let j = 0; j < c; j++) rd(q.t); } else rd(q.t); } }
  }
  if (!verts) throw new Error('No vertices in this PLY file');
  if (!p.i.length) throw new Error('This PLY file has points but no faces');
  return [p];
}

/* ---------------- glTF / GLB ---------------- */
async function parseGLTF(buf, files, isGlb) {
  let json, bin = null;
  if (isGlb) {
    const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Not a GLB file');
    let o = 12; while (o < buf.byteLength) { const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true); if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, len))); else if (type === 0x004E4942) bin = buf.slice(o + 8, o + 8 + len); o += 8 + len; }
  } else json = JSON.parse(new TextDecoder().decode(buf));
  const used = [...(json.extensionsUsed || []), ...(json.extensionsRequired || [])];
  if (used.includes('KHR_draco_mesh_compression') || used.includes('EXT_meshopt_compression')) throw new Error('This model is compressed (Draco/Meshopt), which Vela can\'t read yet. Export it again without compression.');
  const loadUri = async (uri) => { if (uri.startsWith('data:')) return (await fetch(uri)).arrayBuffer(); const f = files.get(base(decodeURIComponent(uri))); if (!f) throw new Error('Missing file ' + uri + ': select it together with the model'); return f.arrayBuffer(); };
  const buffers = []; for (const [i, b] of (json.buffers || []).entries()) buffers[i] = b.uri ? await loadUri(b.uri) : bin;
  const CT = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const acc = (i) => {
    const a = json.accessors[i]; if (a.bufferView == null) return new Array(a.count * NC[a.type]).fill(0);
    const bv = json.bufferViews[a.bufferView], [, sz] = CT[a.componentType], nc = NC[a.type], stride = bv.byteStride || sz * nc, out = new Array(a.count * nc), dv = new DataView(buffers[bv.buffer]), o0 = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const get = { 5120: (o) => dv.getInt8(o), 5121: (o) => dv.getUint8(o), 5122: (o) => dv.getInt16(o, true), 5123: (o) => dv.getUint16(o, true), 5125: (o) => dv.getUint32(o, true), 5126: (o) => dv.getFloat32(o, true) }[a.componentType];
    const nrm = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] || 1 : 1;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) out[k * nc + c] = get(o0 + k * stride + c * sz) / nrm;
    return out;
  };
  const imgs = new Map();
  const image = async (ti) => {
    const tx = json.textures && json.textures[ti]; if (!tx) return null; const si = tx.source ?? (tx.extensions && Object.values(tx.extensions)[0]?.source); if (si == null) return null;
    if (imgs.has(si)) return imgs.get(si);
    const im = json.images[si]; let blob;
    if (im.bufferView != null) { const bv = json.bufferViews[im.bufferView]; blob = new Blob([new Uint8Array(buffers[bv.buffer], bv.byteOffset || 0, bv.byteLength)], { type: im.mimeType || 'image/png' }); }
    else if (im.uri) blob = new Blob([await loadUri(im.uri)]);
    const r = blob ? await createImageBitmap(blob).catch(() => null) : null; imgs.set(si, r); return r;
  };
  const parts = [];
  const visit = async (ni, parent) => {
    const nd = json.nodes[ni]; let m = nd.matrix ? nd.matrix.slice() : mul(T(...(nd.translation || [0, 0, 0])), mul(Q(...(nd.rotation || [0, 0, 0, 1])), S(...(nd.scale || [1, 1, 1]))));
    m = mul(parent, m);
    if (nd.mesh != null) for (const pr of json.meshes[nd.mesh].primitives) {
      const mode = pr.mode ?? 4; if (mode < 4) continue;
      const p = part(); p.flipV = false;
      const pos = acc(pr.attributes.POSITION); p.p = applyM(m, pos);
      if (pr.attributes.NORMAL != null) p.n = applyN(m, acc(pr.attributes.NORMAL));
      if (pr.attributes.TEXCOORD_0 != null) p.t = acc(pr.attributes.TEXCOORD_0);
      if (pr.attributes.COLOR_0 != null) { const c = acc(pr.attributes.COLOR_0), nc = NC[json.accessors[pr.attributes.COLOR_0].type]; p.vc = []; for (let k = 0; k < c.length; k += nc) p.vc.push(c[k], c[k + 1], c[k + 2]); }
      let idx = pr.indices != null ? acc(pr.indices) : [...Array(pos.length / 3).keys()];
      if (mode === 5) { const o = []; for (let k = 0; k + 2 < idx.length; k++) o.push(...(k % 2 ? [idx[k + 1], idx[k], idx[k + 2]] : [idx[k], idx[k + 1], idx[k + 2]])); idx = o; }
      else if (mode === 6) { const o = []; for (let k = 1; k + 1 < idx.length; k++) o.push(idx[0], idx[k], idx[k + 1]); idx = o; }
      if (det(m) < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
      p.i = idx;
      const mat = pr.material != null ? json.materials[pr.material] : null;
      if (mat) {
        const pb = mat.pbrMetallicRoughness || {}, sg = mat.extensions && mat.extensions.KHR_materials_pbrSpecularGlossiness;
        p.col = (pb.baseColorFactor || (sg && sg.diffuseFactor) || [1, 1, 1, 1]).slice(0, 3);
        const ti = pb.baseColorTexture ? pb.baseColorTexture.index : sg && sg.diffuseTexture ? sg.diffuseTexture.index : null;
        if (ti != null) p.img = await image(ti);
      }
      parts.push(p);
    }
    for (const c of nd.children || []) await visit(c, m);
  };
  const sc = json.scenes ? json.scenes[json.scene || 0] : null;
  const roots = sc ? sc.nodes : (json.nodes || []).map((_, i) => i).filter(i => !(json.nodes || []).some(n => (n.children || []).includes(i)));
  for (const r of roots || []) await visit(r, I4());
  return parts;
}
const det = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);

/* ---------------- FBX ---------------- */
const inflate = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
async function fbxBinary(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), ver = dv.getUint32(23, true), big = ver >= 7500, td = new TextDecoder();
  let off = 27; const pend = [];
  const rdU = () => { const v = big ? Number(dv.getBigUint64(off, true)) : dv.getUint32(off, true); off += big ? 8 : 4; return v; };
  const node = () => {
    const end = rdU(), np = rdU(); rdU(); const nl = u8[off++]; const name = td.decode(u8.subarray(off, off + nl)); off += nl;
    if (end === 0) return null;
    const props = [];
    for (let k = 0; k < np; k++) {
      const t = String.fromCharCode(u8[off++]);
      switch (t) {
        case 'Y': props.push(dv.getInt16(off, true)); off += 2; break;
        case 'C': props.push(!!u8[off]); off += 1; break;
        case 'I': props.push(dv.getInt32(off, true)); off += 4; break;
        case 'F': props.push(dv.getFloat32(off, true)); off += 4; break;
        case 'D': props.push(dv.getFloat64(off, true)); off += 8; break;
        case 'L': props.push(Number(dv.getBigInt64(off, true))); off += 8; break;
        case 'S': case 'R': { const n = dv.getUint32(off, true); off += 4; const b = u8.slice(off, off + n); off += n; props.push(t === 'S' ? td.decode(b) : b); break; }
        case 'f': case 'd': case 'l': case 'i': case 'b': {
          const n = dv.getUint32(off, true), enc = dv.getUint32(off + 4, true), cl = dv.getUint32(off + 8, true); off += 12;
          const raw = u8.slice(off, off + cl); off += cl; const slot = { t, n, raw, enc }; props.push(slot); pend.push(slot); break;
        }
        default: throw new Error('This FBX file has data Vela doesn\'t understand (' + t + ')');
      }
    }
    const kids = []; while (off < end) { const c = node(); if (!c) break; kids.push(c); } off = end;
    return { name, props, kids };
  };
  const top = []; while (off < buf.byteLength - 13) { const n = node(); if (!n) break; top.push(n); }
  // decompress arrays, then turn them into plain arrays
  for (const s of pend) {
    const data = s.enc === 1 ? await inflate(s.raw) : s.raw, ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    const A = { f: Float32Array, d: Float64Array, i: Int32Array, l: BigInt64Array, b: Uint8Array }[s.t];
    let arr = new A(ab, 0, s.n); if (s.t === 'l') arr = Array.from(arr, Number);
    s.arr = arr;
  }
  const fix = (n) => { n.props = n.props.map(p => p && p.arr ? p.arr : p); n.kids.forEach(fix); };
  top.forEach(fix);
  return top;
}
function fbxText(txt) {
  // text FBX: Name: prop, prop { ... }  arrays as  *N { a: 1,2,3 }  or long comma lines
  const root = { kids: [] }, st = [root]; let i = 0; const L = txt.length;
  const props = (s) => { const out = []; let cur = '', q = false; for (const ch of s) { if (ch === '"') { q = !q; continue; } if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out.map(v => v !== '' && !isNaN(v) ? +v : v); };
  const lines = txt.split(/\r?\n/); let buf = '';
  for (let k = 0; k < lines.length; k++) {
    let l = lines[k].replace(/^\s+/, ''); if (!l || l[0] === ';') continue;
    // continuation of a long list
    if (buf) { buf += l; if (/,\s*$/.test(l)) continue; l = buf; buf = ''; }
    else if (/,\s*$/.test(l) && !/\{\s*$/.test(l)) { buf = l; continue; }
    if (l[0] === '}') { st.pop(); continue; }
    const m = l.match(/^([A-Za-z0-9_|]+):\s*(.*)$/); if (!m) continue;
    let rest = m[2].trim(), open = false; if (rest.endsWith('{')) { open = true; rest = rest.slice(0, -1).trim(); }
    if (rest.startsWith('*')) rest = '';
    const n = { name: m[1], props: props(rest), kids: [] }; st[st.length - 1].kids.push(n); if (open) st.push(n);
  }
  return root.kids;
}
const kid = (n, name) => n && n.kids.find(k => k.name === name);
const arrOf = (n) => { if (!n) return null; const a = kid(n, 'a'); const v = a ? a.props : n.props; return v.length === 1 && (v[0] instanceof Float64Array || v[0] instanceof Float32Array || v[0] instanceof Int32Array || Array.isArray(v[0])) ? v[0] : v; };
const p70 = (n) => { const o = {}; const P = kid(n, 'Properties70') || kid(n, 'Properties60'); if (P) for (const p of P.kids) o[p.props[0]] = p.props.slice(p.name === 'Property' ? 3 : 4); return o; };
async function parseFBX(buf, files) {
  const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(20, buf.byteLength)));
  const top = head.startsWith('Kaydara FBX Binary') ? await fbxBinary(buf) : fbxText(new TextDecoder().decode(buf));
  const objs = kid({ kids: top }, 'Objects'), cons = kid({ kids: top }, 'Connections');
  if (!objs) throw new Error('No objects found in this FBX file');
  const byId = new Map(); for (const o of objs.kids) byId.set(o.props[0], o);
  const parentOf = new Map(), childrenOf = new Map(), propCon = [];
  for (const c of cons ? cons.kids : []) { if (c.name !== 'C' && c.name !== 'Connect') continue; const [kind, a, b, prop] = c.props; if (kind === 'OO' || kind === 'OP') { if (!childrenOf.has(b)) childrenOf.set(b, []); childrenOf.get(b).push(a); if (kind === 'OO') { if (!parentOf.has(a)) parentOf.set(a, []); parentOf.get(a).push(b); } if (kind === 'OP') propCon.push([a, b, prop]); } }
  const gs = p70(kid({ kids: top }, 'GlobalSettings') || { kids: [] }), up = gs.UpAxis ? gs.UpAxis[0] : 1;
  const D = Math.PI / 180;
  const rot = (r, order) => mul(RZ(r[2] * D), mul(RY(r[1] * D), RX(r[0] * D))); // XYZ order (FBX default)
  const local = (m) => { const P = p70(m), t = P['Lcl Translation'] || [0, 0, 0], r = P['Lcl Rotation'] || [0, 0, 0], s = P['Lcl Scaling'] || [1, 1, 1], pre = P.PreRotation || [0, 0, 0], post = P.PostRotation || [0, 0, 0], rp = P.RotationPivot || [0, 0, 0], sp = P.ScalingPivot || [0, 0, 0], ro = P.RotationOffset || [0, 0, 0], so = P.ScalingOffset || [0, 0, 0];
    return mul(T(t[0] + ro[0] + rp[0], t[1] + ro[1] + rp[1], t[2] + ro[2] + rp[2]), mul(rot(pre), mul(rot(r), mul(inv3(rot(post)), mul(T(-rp[0] + so[0] + sp[0], -rp[1] + so[1] + sp[1], -rp[2] + so[2] + sp[2]), mul(S(s[0], s[1], s[2]), T(-sp[0], -sp[1], -sp[2])))))));
  };
  const inv3 = (m) => [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; // pure rotation inverse
  const isModel = (n) => n && n.name === 'Model';
  const world = (id, seen = 0) => { const m = byId.get(id); if (!isModel(m) || seen > 64) return I4(); const par = (parentOf.get(id) || []).find(p => isModel(byId.get(p))); return mul(par != null ? world(par, seen + 1) : I4(), local(m)); };
  const texFor = async (matId) => {
    for (const [a, b, prop] of propCon) { if (b !== matId || !/Diffuse|BaseColor|base_color/i.test(prop || '')) continue; const tx = byId.get(a); if (tx) return texImage(tx); }
    for (const a of childrenOf.get(matId) || []) { const tx = byId.get(a); if (tx && tx.name === 'Texture') return texImage(tx); }
    return null;
  };
  const texImage = async (tx) => {
    for (const a of childrenOf.get(tx.props[0]) || []) { const v = byId.get(a); const c = v && kid(v, 'Content'); if (c && c.props[0] && c.props[0].length > 16) { const im = await createImageBitmap(new Blob([c.props[0]])).catch(() => null); if (im) return im; } }
    for (const k of ['RelativeFilename', 'FileName']) { const n = kid(tx, k); if (n && n.props[0]) { const f = files.get(base(n.props[0])); if (f) return img(f); } }
    return null;
  };
  const parts = [];
  const geoms = objs.kids.filter(o => (o.name === 'Geometry' || o.name === 'Model') && kid(o, 'Vertices'));
  if (!geoms.length) throw new Error('No meshes found in this FBX file');
  for (const g of geoms) {
    const id = g.props[0], modelId = g.name === 'Model' ? id : (parentOf.get(id) || []).find(p => isModel(byId.get(p)));
    const mdl = byId.get(modelId);
    let m = modelId != null ? world(modelId) : I4();
    if (mdl) { const P = p70(mdl), gt = P.GeometricTranslation, gr = P.GeometricRotation, gsc = P.GeometricScaling; if (gt || gr || gsc) m = mul(m, mul(T(...(gt || [0, 0, 0])), mul(rot(gr || [0, 0, 0]), S(...(gsc || [1, 1, 1]))))); }
    if (up === 2) m = mul(RX(-Math.PI / 2), m);
    const verts = arrOf(kid(g, 'Vertices')), pvi = arrOf(kid(g, 'PolygonVertexIndex'));
    if (!verts || !pvi) continue;
    const layer = (name, data, index, size) => { const L = kid(g, name); if (!L) return null; const d = arrOf(kid(L, data)); if (!d) return null; const ix = arrOf(kid(L, index)); const mp = (kid(L, 'MappingInformationType') || { props: [''] }).props[0], rf = (kid(L, 'ReferenceInformationType') || { props: [''] }).props[0]; return { d, ix: /Index/.test(rf) && ix ? ix : null, mp, size }; };
    const NL = layer('LayerElementNormal', 'Normals', 'NormalsIndex', 3), UL = layer('LayerElementUV', 'UV', 'UVIndex', 2), CL = layer('LayerElementColor', 'Colors', 'ColorIndex', 4);
    const ML = kid(g, 'LayerElementMaterial'), mats = ML ? arrOf(kid(ML, 'Materials')) : null, matMap = ML ? (kid(ML, 'MappingInformationType') || { props: [''] }).props[0] : '';
    const val = (Lr, corner, vtx, poly) => { if (!Lr) return null; let k = /ByPolygonVertex/.test(Lr.mp) ? corner : /ByPolygon$/.test(Lr.mp) ? poly : /AllSame/.test(Lr.mp) ? 0 : vtx; if (Lr.ix) k = Lr.ix[k]; const o = []; for (let c = 0; c < Lr.size; c++) o.push(Lr.d[k * Lr.size + c]); return o; };
    const modelMats = (childrenOf.get(modelId) || []).filter(c => byId.get(c) && byId.get(c).name === 'Material');
    const byMat = new Map();
    const getP = async (mi) => { if (byMat.has(mi)) return byMat.get(mi); const p = part(); p.n = NL ? [] : null; p.t = UL ? [] : null; p.vc = CL ? [] : null; const matId = modelMats[mi]; const mat = matId != null ? byId.get(matId) : null; if (mat) { const P = p70(mat); const c = P.DiffuseColor || P.Diffuse || P.BaseColor; if (c) p.col = c.slice(0, 3).map(Number); p.img = await texFor(matId); } byMat.set(mi, p); return p; };
    let poly = 0, start = 0;
    for (let c = 0; c < pvi.length; c++) {
      if (pvi[c] >= 0) continue;
      const mi = mats ? (/AllSame/.test(matMap) ? mats[0] : mats[poly] ?? 0) : 0, p = await getP(mi), base0 = p.p.length / 3;
      for (let k = start; k <= c; k++) {
        const vi = pvi[k] < 0 ? ~pvi[k] : pvi[k]; p.p.push(verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]);
        if (p.n) { const n = val(NL, k, vi, poly); p.n.push(...(n || [0, 1, 0])); }
        if (p.t) { const t = val(UL, k, vi, poly); p.t.push(...(t || [0, 0])); }
        if (p.vc) { const q = val(CL, k, vi, poly); p.vc.push(...(q ? q.slice(0, 3) : [1, 1, 1])); }
      }
      for (let k = 1; k < c - start; k++) p.i.push(base0, base0 + k, base0 + k + 1);
      poly++; start = c + 1;
    }
    for (const p of byMat.values()) { if (!p.i.length) continue; p.p = applyM(m, p.p); if (p.n) p.n = applyN(m, p.n); if (det(m) < 0) for (let k = 0; k < p.i.length; k += 3) { const t = p.i[k + 1]; p.i[k + 1] = p.i[k + 2]; p.i[k + 2] = t; } parts.push(p); }
  }
  return parts;
}

const img = (f) => createImageBitmap(f).catch(() => null);

/* ---------------- finishing: normals, size, texture atlas ---------------- */
function smoothNormals(p, flat) {
  const n = p.p.length / 3, out = new Float32Array(n * 3), P = p.p;
  if (flat) { // own vertices per triangle with face normals
    const np = [], ni = [], nt = p.t ? [] : null, nvc = p.vc ? [] : null, nn = [];
    for (let k = 0; k < p.i.length; k += 3) { const ids = [p.i[k], p.i[k + 1], p.i[k + 2]], f = faceN(P, ...ids); for (const id of ids) { np.push(P[id * 3], P[id * 3 + 1], P[id * 3 + 2]); nn.push(...f); if (nt) nt.push(p.t[id * 2], p.t[id * 2 + 1]); if (nvc) nvc.push(p.vc[id * 3], p.vc[id * 3 + 1], p.vc[id * 3 + 2]); ni.push(ni.length); } }
    p.p = np; p.i = ni; p.n = nn; p.t = nt; p.vc = nvc; return;
  }
  // average face normals over vertices at the same position, keeping creases sharper than ~50°
  const key = (i) => `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
  const weld = new Map(), wid = new Int32Array(n); for (let i = 0; i < n; i++) { const k = key(i); let w = weld.get(k); if (w === undefined) weld.set(k, w = weld.size); wid[i] = w; }
  const fn = [], faces = Array.from({ length: weld.size }, () => []);
  for (let k = 0; k < p.i.length; k += 3) { const f = faceN(P, p.i[k], p.i[k + 1], p.i[k + 2]); fn.push(f); for (let j = 0; j < 3; j++) faces[wid[p.i[k + j]]].push(k / 3); }
  const cosT = Math.cos(50 * Math.PI / 180);
  for (let k = 0; k < p.i.length; k += 3) { const f = fn[k / 3]; for (let j = 0; j < 3; j++) { const v = p.i[k + j]; let x = 0, y = 0, z = 0; for (const o of faces[wid[v]]) { const g = fn[o]; if (g[0] * f[0] + g[1] * f[1] + g[2] * f[2] >= cosT) { x += g[0]; y += g[1]; z += g[2]; } } const l = Math.hypot(x, y, z) || 1; out[v * 3] = x / l; out[v * 3 + 1] = y / l; out[v * 3 + 2] = z / l; } }
  p.n = Array.from(out);
}
const faceN = (P, a, b, c) => { const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2], bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2]; const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };


/* models without a texture layout get one: surfaces are split into patches facing the same way, each patch is
   flattened and the patches are packed side by side, so every bit of the model has its own paint space */
function unwrap(parts) {
  const charts = [];
  for (const p of parts) {
    const P = p.p, nt = p.i.length / 3, cls = new Uint8Array(nt);
    for (let t = 0; t < nt; t++) { const f = faceN(P, p.i[t * 3], p.i[t * 3 + 1], p.i[t * 3 + 2]), a = [Math.abs(f[0]), Math.abs(f[1]), Math.abs(f[2])], ax = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2; cls[t] = ax * 2 + (f[ax] < 0 ? 1 : 0); }
    // join triangles that share an edge and face the same way
    const key = (i) => `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    const weld = new Map(), wid = new Int32Array(P.length / 3); for (let i = 0; i < wid.length; i++) { const k = key(i); let w = weld.get(k); if (w === undefined) weld.set(k, w = weld.size); wid[i] = w; }
    const par = new Int32Array(nt).map((_, i) => i), find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const edges = new Map();
    for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) { const a = wid[p.i[t * 3 + j]], b = wid[p.i[t * 3 + (j + 1) % 3]], k = a < b ? a * 4294967296 + b : b * 4294967296 + a, o = edges.get(k); if (o === undefined) edges.set(k, t); else if (cls[o] === cls[t]) { const ra = find(o), rb = find(t); if (ra !== rb) par[ra] = rb; } }
    const groups = new Map(); for (let t = 0; t < nt; t++) { const r = find(t); let g = groups.get(r); if (!g) groups.set(r, g = []); g.push(t); }
    // new vertex arrays: a vertex used by two patches is split in two
    const np = [], nn = [], nvc = p.vc ? [] : null, ni = new Array(p.i.length), uv = [];
    for (const tris of groups.values()) {
      const c = cls[tris[0]], ax = c >> 1, ua = ax === 0 ? 2 : 0, va = ax === 1 ? 2 : 1, flip = (c & 1) ? -1 : 1, remap = new Map();
      let u0 = 1e30, v0 = 1e30, u1 = -1e30, v1 = -1e30; const first = np.length / 3;
      for (const t of tris) for (let j = 0; j < 3; j++) {
        const v = p.i[t * 3 + j]; let n = remap.get(v);
        if (n === undefined) { n = np.length / 3; remap.set(v, n); np.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nn.push(p.n[v * 3], p.n[v * 3 + 1], p.n[v * 3 + 2]); if (nvc) nvc.push(p.vc[v * 3], p.vc[v * 3 + 1], p.vc[v * 3 + 2]); const u = P[v * 3 + ua] * (ax === 1 ? 1 : flip * (ax === 0 ? -1 : 1)), w = -P[v * 3 + va] * (ax === 1 ? flip : 1); uv.push(u, w); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w); }
        ni[t * 3 + j] = n;
      }
      charts.push({ uv, first, count: np.length / 3 - first, u0, v0, w: u1 - u0, h: v1 - v0, part: p });
    }
    p.p = np; p.n = nn; p.vc = nvc; p.i = ni; p.t = uv; p.flipV = false; p.genUV = true;
  }
  // pack patches on shelves inside a unit square
  let area = 0, maxW = 0; for (const c of charts) { area += (c.w + 1e-6) * (c.h + 1e-6); maxW = Math.max(maxW, c.w); }
  let side = Math.max(Math.sqrt(area) * 1.12, maxW); const padF = .004;
  for (let tries = 0; tries < 12; tries++) {
    const pad = side * padF; let x = pad, y = pad, rowH = 0, ok = true;
    for (const c of charts.slice().sort((a, b) => b.h - a.h)) { if (x + c.w + pad > side) { x = pad; y += rowH + pad; rowH = 0; } c.x = x; c.y = y; x += c.w + pad; rowH = Math.max(rowH, c.h); }
    if (y + rowH + pad <= side) break; side *= 1.08;
  }
  for (const c of charts) for (let k = 0; k < c.count; k++) { const i = (c.first + k) * 2; c.uv[i] = (c.uv[i] - c.u0 + c.x) / side; c.uv[i + 1] = (c.uv[i + 1] - c.v0 + c.y) / side; }
}

function finish(parts, texSize) {
  parts = parts.filter(p => p.i.length && p.p.length);
  if (!parts.length) throw new Error('No triangles found in this file');
  let tris = 0; for (const p of parts) tris += p.i.length / 3;
  if (tris > 3e6) throw new Error(`This model has ${Math.round(tris / 1e6 * 10) / 10} million triangles, which is too detailed. Try a lighter version (under 3 million).`);
  for (const p of parts) { if (!p.n || p.flat) smoothNormals(p, false); }
  const noUV = parts.filter(p => !p.t); if (noUV.length) unwrap(noUV);
  // size: about 1.5 units tall at most, centred, standing on the floor
  let x0 = 1e30, y0 = 1e30, z0 = 1e30, x1 = -1e30, y1 = -1e30, z1 = -1e30;
  for (const p of parts) for (let k = 0; k < p.p.length; k += 3) { const x = p.p[k], y = p.p[k + 1], z = p.p[k + 2]; if (!isFinite(x + y + z)) continue; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const sc = 1.5 / (Math.max(x1 - x0, y1 - y0, z1 - z0) || 1), cxm = (x0 + x1) / 2, czm = (z0 + z1) / 2;
  // texture atlas: one cell per texture image, plus one empty cell for untextured parts (that's where paint goes)
  const groups = new Map(); const blank = { parts: [], img: null }, gen = { parts: [], img: null, unit: true };
  for (const p of parts) { if (p.img && p.t && !p.genUV) { if (!groups.has(p.img)) groups.set(p.img, { parts: [], img: p.img }); groups.get(p.img).parts.push(p); } else (p.genUV ? gen : blank).parts.push(p); }
  const cells = [...groups.values()]; if (blank.parts.length) cells.push(blank); if (gen.parts.length) cells.push(gen);
  const gN = Math.ceil(Math.sqrt(cells.length)), cs = texSize / gN, pad = Math.max(2, cs * .01);
  const atlas = groups.size ? mk(texSize, texSize) : null, ag = atlas && cx(atlas);
  cells.forEach((c, ci) => {
    const cxp = (ci % gN) * cs + pad, cyp = Math.floor(ci / gN) * cs + pad, cw = cs - 2 * pad;
    // uv range of this cell's parts
    let u0 = 1e9, v0 = 1e9, u1 = -1e9, v1 = -1e9;
    for (const p of c.parts) { if (!p.t) continue; for (let k = 0; k < p.t.length; k += 2) { let u = p.t[k], v = p.flipV ? 1 - p.t[k + 1] : p.t[k + 1]; if (!isFinite(u + v)) continue; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } }
    if (c.unit) { u0 = 0; v0 = 0; u1 = 1; v1 = 1; }
    if (c.img) { // keep the 0..1 square for single-tile textures; tile when the model repeats it
      if (u1 - u0 <= 1.001 && v1 - v0 <= 1.001 && u0 >= -.001 && v0 >= -.001 && u1 <= 1.001 && v1 <= 1.001) { u0 = 0; v0 = 0; u1 = 1; v1 = 1; }
      else { u0 = Math.floor(u0); v0 = Math.floor(v0); u1 = Math.min(u0 + 8, Math.ceil(u1)); v1 = Math.min(v0 + 8, Math.ceil(v1)); }
      const nx = Math.max(1, u1 - u0), ny = Math.max(1, v1 - v0), tw = cw / nx, th = cw / ny;
      ag.imageSmoothingQuality = 'high';
      for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) ag.drawImage(c.img, cxp + ix * tw, cyp + iy * th, tw, th);
    }
    const su = (u1 - u0) || 1, sv = (v1 - v0) || 1;
    for (const p of c.parts) {
      const n = p.p.length / 3, t = new Array(n * 2);
      if (p.t) for (let k = 0; k < n; k++) { let u = p.t[k * 2], v = p.flipV ? 1 - p.t[k * 2 + 1] : p.t[k * 2 + 1]; if (!c.img) { u = (u - u0) / su; v = (v - v0) / sv; } else { u = (u - u0) / su; v = (v - v0) / sv; } t[k * 2] = (cxp + clamp(u, 0, 1) * cw) / texSize; t[k * 2 + 1] = (cyp + clamp(v, 0, 1) * cw) / texSize; }
      else for (let k = 0; k < n; k++) { // no uvs: project along the main direction of each vertex's normal
        const ax = Math.abs(p.n[k * 3]), ay = Math.abs(p.n[k * 3 + 1]), az = Math.abs(p.n[k * 3 + 2]), x = (p.p[k * 3] - x0) / ((x1 - x0) || 1), y = (p.p[k * 3 + 1] - y0) / ((y1 - y0) || 1), z = (p.p[k * 3 + 2] - z0) / ((z1 - z0) || 1);
        const [u, v] = ax >= ay && ax >= az ? [z, 1 - y] : ay >= az ? [x, z] : [x, 1 - y];
        t[k * 2] = (cxp + u * cw) / texSize; t[k * 2 + 1] = (cyp + v * cw) / texSize;
      }
      p.t2 = t;
    }
  });
  // merge
  let nv = 0, ni = 0; for (const p of parts) { nv += p.p.length / 3; ni += p.i.length; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of parts) {
    const n = p.p.length / 3, white = p.img && p.t;
    for (let k = 0; k < n; k++) {
      pos[(ov + k) * 3] = (p.p[k * 3] - cxm) * sc; pos[(ov + k) * 3 + 1] = (p.p[k * 3 + 1] - y0) * sc; pos[(ov + k) * 3 + 2] = (p.p[k * 3 + 2] - czm) * sc;
      nrm.set([p.n[k * 3], p.n[k * 3 + 1], p.n[k * 3 + 2]], (ov + k) * 3); uv.set([p.t2[k * 2], p.t2[k * 2 + 1]], (ov + k) * 2);
      const vc = p.vc ? [p.vc[k * 3], p.vc[k * 3 + 1], p.vc[k * 3 + 2]] : [1, 1, 1], c = white ? [1, 1, 1] : p.col;
      col.set([c[0] * vc[0], c[1] * vc[1], c[2] * vc[2]].map(v => isFinite(v) ? Math.max(0, Math.min(1, v)) : 1), (ov + k) * 3);
    }
    for (let k = 0; k < p.i.length; k++) idx[oi + k] = p.i[k] + ov;
    ov += n; oi += p.i.length;
  }
  const missing = parts.filter(p => p.missing).map(p => p.missing);
  return { geo: { pos, nrm, uv, col, idx }, atlas, tris, missing: [...new Set(missing)] };
}

/* ---------------- entry point ---------------- */
/* files: File[] (may include .mtl, textures, .bin, or a .zip holding them) -> [{name, geo, atlas, tris, missing}] */
V.loadModels = async (fileList, texSize = 2048) => {
  const files = new Map(); const add = (name, blob) => files.set(base(name), blob);
  for (const f of fileList) {
    if (/\.zip$/i.test(f.name)) { const z = await V.unzip(await f.arrayBuffer()); for (const [n, e] of Object.entries(z)) add(n, new File([await e.get()], base(n), { type: /\.png$/i.test(n) ? 'image/png' : /\.jpe?g$/i.test(n) ? 'image/jpeg' : '' })); }
    else add(f.name, f);
  }
  const models = [...files.entries()].filter(([n]) => V.MODEL_EXT.test(n));
  if (!models.length) throw new Error('No 3D model found. Vela reads .fbx, .obj, .glb, .gltf, .stl and .ply files.');
  const out = [];
  for (const [n, f] of models) {
    const buf = await f.arrayBuffer(); let parts;
    if (/\.obj$/i.test(n)) parts = await parseOBJ(new TextDecoder().decode(buf), files);
    else if (/\.stl$/i.test(n)) parts = parseSTL(buf);
    else if (/\.ply$/i.test(n)) parts = parsePLY(buf);
    else if (/\.glb$/i.test(n)) parts = await parseGLTF(buf, files, true);
    else if (/\.gltf$/i.test(n)) parts = await parseGLTF(buf, files, false);
    else parts = await parseFBX(buf, files);
    const r = finish(parts, texSize); r.name = n.replace(/\.[^.]+$/, ''); out.push(r);
  }
  return out;
};
V._modelParts = { parseOBJ, parseSTL, parsePLY, parseGLTF, parseFBX, finish }; // for tests
}
