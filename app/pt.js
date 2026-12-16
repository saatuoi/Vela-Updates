/* Vela realistic render: a progressive path tracer on the GPU (WebGL2).
   Light bounces around the scene for real reflections, metal, glass, glowing shapes and soft shadows. */
'use strict';
{
const { mk, cx, clamp } = V;
const DW = 2048; // width of the data textures

/* ---------- bounding volume hierarchy (binned SAH) ---------- */
function buildBVH(P, n) {
  const bmin = new Float32Array(n * 3), bmax = new Float32Array(n * 3), cen = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const a = P[t * 9 + k], b = P[t * 9 + 3 + k], c = P[t * 9 + 6 + k]; bmin[t * 3 + k] = Math.min(a, b, c); bmax[t * 3 + k] = Math.max(a, b, c); cen[t * 3 + k] = (a + b + c) / 3; }
  const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i;
  const nodes = new Float32Array(Math.max(2, 2 * n) * 8); let nn = 1;
  const B = 12, bc = new Int32Array(B), bb = new Float32Array(B * 6);
  const area = (x0, y0, z0, x1, y1, z1) => { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; return dx * dy + dy * dz + dz * dx; };
  const stack = [[0, 0, n]];
  while (stack.length) {
    const [ni, s, e] = stack.pop(); let x0 = 1e30, y0 = 1e30, z0 = 1e30, x1 = -1e30, y1 = -1e30, z1 = -1e30, c0 = [1e30, 1e30, 1e30], c1 = [-1e30, -1e30, -1e30];
    for (let i = s; i < e; i++) { const t = order[i] * 3; x0 = Math.min(x0, bmin[t]); y0 = Math.min(y0, bmin[t + 1]); z0 = Math.min(z0, bmin[t + 2]); x1 = Math.max(x1, bmax[t]); y1 = Math.max(y1, bmax[t + 1]); z1 = Math.max(z1, bmax[t + 2]); for (let k = 0; k < 3; k++) { c0[k] = Math.min(c0[k], cen[t + k]); c1[k] = Math.max(c1[k], cen[t + k]); } }
    const o = ni * 8; nodes.set([x0, y0, z0, 0, x1, y1, z1, 0], o);
    const cnt = e - s;
    if (cnt <= 4) { nodes[o + 3] = s; nodes[o + 7] = cnt; continue; }
    let ax = 0; const ext = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]]; if (ext[1] > ext[ax]) ax = 1; if (ext[2] > ext[ax]) ax = 2;
    let mid = -1;
    if (ext[ax] > 1e-9) {
      bc.fill(0); for (let k = 0; k < B; k++) bb.set([1e30, 1e30, 1e30, -1e30, -1e30, -1e30], k * 6);
      const sc = B / ext[ax];
      for (let i = s; i < e; i++) { const t = order[i] * 3, k = Math.min(B - 1, ((cen[t + ax] - c0[ax]) * sc) | 0); bc[k]++; for (let j = 0; j < 3; j++) { bb[k * 6 + j] = Math.min(bb[k * 6 + j], bmin[t + j]); bb[k * 6 + 3 + j] = Math.max(bb[k * 6 + 3 + j], bmax[t + j]); } }
      let best = 1e30, bs = -1;
      for (let sp = 1; sp < B; sp++) {
        let lc = 0, rc = 0, l = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30], r = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
        for (let k = 0; k < B; k++) { const tgt = k < sp ? l : r; if (k < sp) lc += bc[k]; else rc += bc[k]; if (!bc[k]) continue; for (let j = 0; j < 3; j++) { tgt[j] = Math.min(tgt[j], bb[k * 6 + j]); tgt[3 + j] = Math.max(tgt[3 + j], bb[k * 6 + 3 + j]); } }
        if (!lc || !rc) continue; const cost = lc * area(...l) + rc * area(...r); if (cost < best) { best = cost; bs = sp; }
      }
      if (bs > 0) { const lim = c0[ax] + bs / sc; let i = s, j = e - 1; while (i <= j) { if (cen[order[i] * 3 + ax] < lim) i++; else { const tmp = order[i]; order[i] = order[j]; order[j] = tmp; j--; } } mid = i; }
    }
    if (mid <= s || mid >= e) { // fall back to a middle split
      const arr = Array.from(order.subarray(s, e)).sort((a, b) => cen[a * 3 + ax] - cen[b * 3 + ax]); order.set(arr, s); mid = (s + e) >> 1;
    }
    const L = nn; nn += 2; nodes[o + 3] = L; nodes[o + 7] = 0;
    stack.push([L, s, mid], [L + 1, mid, e]);
  }
  return { nodes: nodes.subarray(0, nn * 8), order, count: nn };
}

/* ---------- gather the scene into flat arrays ---------- */
const lin = (c) => Math.pow(c, 2.2);
async function gatherScene(texSize) {
  const K = V._3dk, S3 = K.S3, objs = S3.objs.filter(o => o.kind !== 'light' && o.kind !== 'group' && K.visW(o));
  const parts = []; let nt = 0;
  for (const o of objs) { const g = K.geoOf(o); if (!g || !g.idx.length) continue; parts.push({ o, g, m: K.modelOf(o) }); nt += g.idx.length / 3; }
  if (nt > 2.5e6) throw new Error(`The scene has ${(nt / 1e6).toFixed(1)} million triangles; the realistic render handles up to 2.5 million.`);
  const P = new Float32Array(nt * 9), D = new Float32Array(nt * 8 * 4), mats = new Float32Array(Math.max(1, parts.length) * 12), texes = [];
  let t = 0;
  parts.forEach((pt, oi) => {
    const { o, g, m } = pt, nm = K.M4.nrm(m), mt = K.matOf(o), col = K.hex3(o.color).map(lin);
    const M = o.kind === 'model' ? S3.models.get(o.params.model) : null, tex = o.texHide ? null : o.tex || (M && M.atlas);
    let layer = -1; if (tex) { layer = texes.length; texes.push(tex); }
    mats.set([col[0], col[1], col[2], layer, mt.gloss, mt.metal, mt.glass, mt.glow, mt.ior || 1.5, 0, 0, 0], oi * 12);
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    const pk = (v) => { if (!g.col) return 16777215; const r = Math.round(clamp(g.col[v * 3], 0, 1) * 255), gg = Math.round(clamp(g.col[v * 3 + 1], 0, 1) * 255), b = Math.round(clamp(g.col[v * 3 + 2], 0, 1) * 255); return r * 65536 + gg * 256 + b; };
    for (let k = 0; k < g.idx.length; k += 3, t++) {
      const ids = det < 0 ? [g.idx[k], g.idx[k + 2], g.idx[k + 1]] : [g.idx[k], g.idx[k + 1], g.idx[k + 2]];
      ids.forEach((v, j) => {
        const x = g.pos[v * 3], y = g.pos[v * 3 + 1], z = g.pos[v * 3 + 2];
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        P[t * 9 + j * 3] = wx; P[t * 9 + j * 3 + 1] = wy; P[t * 9 + j * 3 + 2] = wz;
        const a = g.nrm[v * 3], b = g.nrm[v * 3 + 1], c = g.nrm[v * 3 + 2]; let X = nm[0] * a + nm[3] * b + nm[6] * c, Y = nm[1] * a + nm[4] * b + nm[7] * c, Z = nm[2] * a + nm[5] * b + nm[8] * c; const l = Math.hypot(X, Y, Z) || 1;
        D.set([wx, wy, wz, pk(v)], (t * 8 + j) * 4); D.set([X / l, Y / l, Z / l, oi], (t * 8 + 3 + j) * 4);
      });
      D.set([g.uv[ids[0] * 2], g.uv[ids[0] * 2 + 1], g.uv[ids[1] * 2], g.uv[ids[1] * 2 + 1]], (t * 8 + 6) * 4);
      D.set([g.uv[ids[2] * 2], g.uv[ids[2] * 2 + 1], 0, 0], (t * 8 + 7) * 4);
    }
  });
  const bvh = buildBVH(P, nt);
  // reorder triangle records to match the tree
  const D2 = new Float32Array(D.length); for (let i = 0; i < nt; i++) D2.set(D.subarray(bvh.order[i] * 32, bvh.order[i] * 32 + 32), i * 32);
  return { tris: D2, nt, bvh, mats, nMat: parts.length, texes };
}

/* ---------- shaders ---------- */
const VS = `#version 300 es
const vec2 Q[3] = vec2[3](vec2(-1,-1), vec2(3,-1), vec2(-1,3)); void main(){ gl_Position = vec4(Q[gl_VertexID],0,1); }`;
const FS_PT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2D uTri, uBvh, uMat, uPrev; uniform sampler2DArray uTex;
uniform mat4 uInvVP; uniform vec2 uRes; uniform int uFrame, uBounces, uBg, uNL; uniform bool uFloor, uEmpty;
uniform vec3 uFloorCol; uniform float uAmb;
uniform int uLType[8]; uniform vec3 uLPos[8], uLDir[8], uLCol[8]; uniform vec2 uLCone[8]; uniform float uLSize[8];
out vec4 o;
const int W = ${DW};
vec4 tf(int i){ return texelFetch(uTri, ivec2(i % W, i / W), 0); }
vec4 bf(int i){ return texelFetch(uBvh, ivec2(i % W, i / W), 0); }
vec4 mf(int i){ return texelFetch(uMat, ivec2(i % W, i / W), 0); }
uint seed;
float rnd(){ seed = seed*747796405u + 2891336453u; uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; w = (w >> 22u) ^ w; return float(w)/4294967295.; }
vec3 ortho(vec3 n){ return abs(n.x) > .9 ? vec3(0,1,0) : vec3(1,0,0); }
vec3 around(vec3 n, float ct, float ph){ vec3 t = normalize(cross(ortho(n), n)), b = cross(n, t); float st = sqrt(max(0., 1. - ct*ct)); return normalize(t*cos(ph)*st + b*sin(ph)*st + n*ct); }
vec3 cosine(vec3 n){ return around(n, sqrt(rnd()), 6.2831853*rnd()); }
vec3 lobe(vec3 r, float e){ return around(r, pow(rnd(), 1./(e+1.)), 6.2831853*rnd()); }
float boxT(vec3 a, vec3 b, vec3 ro, vec3 inv){ vec3 t0 = (a-ro)*inv, t1 = (b-ro)*inv, mn = min(t0,t1), mx = max(t0,t1); float tn = max(max(mn.x,mn.y),mn.z), tx = min(min(mx.x,mx.y),mx.z); return tx >= max(tn,0.) ? max(tn,0.) : 1e30; }
// closest hit: returns t, writes triangle index and barycentrics
float trace(vec3 ro, vec3 rd, out int tri, out vec2 bc, bool any, float tmax){
  tri = -1; float best = tmax; if (uEmpty) return best; vec3 inv = 1./rd; int st[48]; int sp = 0; st[sp++] = 0;
  for (int it = 0; it < 4096 && sp > 0; it++){
    int ni = st[--sp]; vec4 a = bf(ni*2), b = bf(ni*2+1);
    if (boxT(a.xyz, b.xyz, ro, inv) >= best) continue;
    int cnt = int(b.w), f = int(a.w);
    if (cnt > 0){
      for (int k = 0; k < 4; k++){ if (k >= cnt) break; int t = f + k; vec3 p0 = tf(t*8).xyz, p1 = tf(t*8+1).xyz, p2 = tf(t*8+2).xyz;
        vec3 e1 = p1-p0, e2 = p2-p0, h = cross(rd,e2); float d = dot(e1,h); if (abs(d) < 1e-12) continue;
        float fi = 1./d; vec3 s = ro-p0; float u = fi*dot(s,h); if (u < 0. || u > 1.) continue; vec3 q = cross(s,e1); float v = fi*dot(rd,q); if (v < 0. || u+v > 1.) continue;
        float tt = fi*dot(e2,q); if (tt > 1e-5 && tt < best){ best = tt; tri = t; bc = vec2(u,v); if (any) return best; } }
    } else {
      float tl = boxT(bf(f*2).xyz, bf(f*2+1).xyz, ro, inv), tr = boxT(bf(f*2+2).xyz, bf(f*2+3).xyz, ro, inv);
      if (tl < tr){ if (tr < best && sp < 47) st[sp++] = f+1; if (tl < best && sp < 47) st[sp++] = f; }
      else { if (tl < best && sp < 47) st[sp++] = f; if (tr < best && sp < 47) st[sp++] = f+1; }
    }
  }
  return best;
}
vec3 sky(vec3 d){ return mix(vec3(.55,.52,.5), vec3(.75,.85,1.), smoothstep(-.2,.5,d.y)); }
vec3 studio(vec3 d){ return mix(vec3(.62), vec3(1.), smoothstep(-.3,.8,d.y)); }
vec3 envL(vec3 d){ return (uBg == 1 ? sky(d) : studio(d))*uAmb*1.6; }
bool blocked(vec3 p, vec3 d, float dist){ int t; vec2 b; float h = trace(p, d, t, b, true, dist); if (t >= 0) return true; if (uFloor && d.y < 0. && p.y > 1e-3){ float tf2 = -p.y/d.y; if (tf2 < dist) return true; } return false; }
float fres(float c, float f0){ return f0 + (1.-f0)*pow(1.-c,5.); }
/* light arriving straight from the lamps (one picked at random) */
vec3 direct(vec3 p, vec3 N, vec3 V, vec3 dif, vec3 F0, float gloss){
  if (uNL == 0) return vec3(0.);
  int i = min(int(rnd()*float(uNL)), uNL-1); vec3 L; float dist = 1e30, att = 1.;
  if (uLType[i] == 0){ L = normalize(-uLDir[i] + (vec3(rnd(),rnd(),rnd())-.5)*uLSize[i]*2.); }
  else { vec3 q = uLPos[i] + (vec3(rnd(),rnd(),rnd())-.5)*uLSize[i]; vec3 d = q - p; dist = length(d); L = d/dist; att = 2./(1. + dist*dist*.5); if (uLType[i] == 2) att *= smoothstep(uLCone[i].x, uLCone[i].y, dot(-L, uLDir[i])); }
  float nl = dot(N, L); if (nl <= 0. || att <= 0.) return vec3(0.);
  if (blocked(p + N*1e-3, L, dist)) return vec3(0.);
  vec3 H = normalize(L + V); float sp = exp2(1. + gloss*11.); vec3 F = F0 + (1.-F0)*pow(1.-max(dot(V,H),0.),5.);
  vec3 spec = F*pow(max(dot(N,H),0.), sp)*(sp+8.)/25.*mix(.15,1.,gloss);
  return (dif + spec)*nl*uLCol[i]*att*float(uNL);
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  seed = uint(px.x)*1973u + uint(px.y)*9277u + uint(uFrame)*26699u + 1u; rnd(); rnd();
  vec2 ndc = (gl_FragCoord.xy - .5 + vec2(rnd(), rnd()))/uRes*2. - 1.;
  vec4 A = uInvVP*vec4(ndc, -1., 1.), B = uInvVP*vec4(ndc, 1., 1.); vec3 ro = A.xyz/A.w, rd = normalize(B.xyz/B.w - ro);
  vec3 col = vec3(0.), thr = vec3(1.); float alpha = 1.;
  for (int bounce = 0; bounce < 12; bounce++){
    if (bounce > uBounces) break;
    int tri; vec2 bc; float t = trace(ro, rd, tri, bc, false, 1e30);
    bool onFloor = false; if (uFloor && rd.y < 0.){ float tf2 = -ro.y/rd.y; if (tf2 > 1e-4 && tf2 < t){ t = tf2; tri = -2; onFloor = true; } }
    if (tri == -1){ if (bounce == 0){ if (uBg == 2){ alpha = 0.; break; } col += thr*(uBg == 1 ? sky(rd) : studio(rd))*.95; } else col += thr*envL(rd); break; }
    vec3 p = ro + rd*t, N, alb; float gloss = 0., metal = 0., glass = 0., glow = 0., ior = 1.5;
    if (onFloor){
      N = vec3(0,1,0); alb = uFloorCol;
      if (bounce == 0 && uBg == 2){ // shadow catcher: only the darkening is kept
        float sh = 0., tot = 0.; for (int k = 0; k < 8; k++){ if (k >= uNL) break; vec3 L = uLType[k] == 0 ? -uLDir[k] : normalize(uLPos[k] - p); float w = max(max(uLCol[k].r, uLCol[k].g), uLCol[k].b); tot += w; if (blocked(p + N*1e-3, L, uLType[k] == 0 ? 1e30 : length(uLPos[k] - p))) sh += w; }
        alpha = tot > 0. ? clamp(sh/tot, 0., 1.)*.75 : 0.; col = vec3(0.); break; }
    } else {
      vec4 p0 = tf(tri*8), p1 = tf(tri*8+1), p2 = tf(tri*8+2), n0 = tf(tri*8+3), n1 = tf(tri*8+4), n2 = tf(tri*8+5), u01 = tf(tri*8+6), u2 = tf(tri*8+7);
      float w0 = 1. - bc.x - bc.y; N = normalize(n0.xyz*w0 + n1.xyz*bc.x + n2.xyz*bc.y);
      vec2 uv = u01.xy*w0 + u01.zw*bc.x + u2.xy*bc.y;
      vec3 c0 = vec3(float((int(p0.w) >> 16) & 255), float((int(p0.w) >> 8) & 255), float(int(p0.w) & 255))/255.;
      vec3 c1 = vec3(float((int(p1.w) >> 16) & 255), float((int(p1.w) >> 8) & 255), float(int(p1.w) & 255))/255.;
      vec3 c2 = vec3(float((int(p2.w) >> 16) & 255), float((int(p2.w) >> 8) & 255), float(int(p2.w) & 255))/255.;
      int oi = int(n0.w); vec4 m0 = mf(oi*3), m1 = mf(oi*3+1), m2 = mf(oi*3+2);
      alb = m0.rgb*pow(c0*w0 + c1*bc.x + c2*bc.y, vec3(2.2));
      if (m0.w >= 0.){ vec4 tx = texture(uTex, vec3(uv, m0.w)); alb = mix(alb, pow(tx.rgb, vec3(2.2)), tx.a); }
      gloss = m1.x; metal = m1.y; glass = m1.z; glow = m1.w; ior = m2.x;
    }
    vec3 V = -rd; bool inside = dot(N, V) < 0.; vec3 Nf = inside ? -N : N;
    col += thr*alb*glow*2.;
    vec3 F0 = mix(vec3(.04), alb, metal), dif = alb*(1.-metal)*(1.-glass);
    if (glass < .5) col += thr*direct(p, Nf, V, dif, F0, gloss);
    // choose the next direction
    float rough = (1.-gloss)*(1.-gloss);
    if (rnd() < glass){
      float eta = inside ? ior : 1./ior, ci = dot(Nf, V); vec3 Nm = normalize(Nf + (vec3(rnd(),rnd(),rnd())-.5)*rough*.5);
      float F = fres(ci, pow((1.-ior)/(1.+ior), 2.)); vec3 r = refract(-V, Nm, eta);
      if (rnd() < F || dot(r,r) < .5){ rd = reflect(-V, Nm); } else { rd = normalize(r); thr *= mix(vec3(1.), alb, .6); }
      ro = p + rd*2e-4;
    } else {
      float ps = metal > .5 ? 1. : clamp(fres(max(dot(Nf,V),0.), .04)*mix(.3, 1.2, gloss) + gloss*.15, 0., .95);
      if (rnd() < ps){ vec3 r = reflect(-V, Nf); rd = lobe(r, exp2(1. + gloss*11.)); if (dot(rd, Nf) <= 0.) break; thr *= metal > .5 ? F0 : vec3(1.); }
      else { rd = cosine(Nf); thr *= dif/(1.-ps)*(1.-ps); }
      ro = p + Nf*1e-3;
    }
    if (bounce > 2){ float q = max(thr.r, max(thr.g, thr.b)); if (rnd() > q) break; thr /= q; }
  }
  vec4 prev = texelFetch(uPrev, px, 0); vec4 cur = vec4(min(col, vec3(20.)), alpha);
  o = uFrame == 0 ? cur : mix(prev, cur, 1./float(uFrame + 1));
}`;
const FS_SHOW = `#version 300 es
precision highp float; uniform sampler2D uAcc; uniform float uExp; uniform bool uFlip; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); if (uFlip) p.y = textureSize(uAcc,0).y - 1 - p.y; vec4 a = texelFetch(uAcc, p, 0); vec3 c = pow(aces(a.rgb*uExp), vec3(1./2.2)); o = vec4(c*a.a, a.a); }`;

/* ---------- the render window ---------- */
let R = null;
const css = document.createElement('style');
css.textContent = `#ptw{position:fixed;inset:0;z-index:58;background:#0b080cf2;display:grid;grid-template-columns:minmax(0,1fr) 280px}
#ptw .pv{position:relative;display:flex;align-items:center;justify-content:center;padding:18px;min-width:0;background:repeating-conic-gradient(#1a141c 0 25%,#120e14 0 50%) 0 0/24px 24px}
#ptw canvas{max-width:100%;max-height:100%;box-shadow:0 10px 40px #000a}
#ptw .ps{background:var(--panel);border-left:1px solid var(--line);padding:14px;overflow:auto}
#ptw h2{margin:0 0 4px;font-size:18px} #ptw h3{margin:16px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute)}
#ptw .prog{height:6px;border-radius:3px;background:#0005;overflow:hidden;margin:8px 0}#ptw .prog i{display:block;height:100%;background:var(--acc);width:0}
#ptw .seg{display:flex;gap:3px;background:#0004;padding:2px;border-radius:8px;flex-wrap:wrap}#ptw .seg button{flex:1;padding:6px;border-radius:6px;color:var(--mute);font-size:12.5px}#ptw .seg button.on{background:var(--panel2);color:var(--ink)}
#ptw .b{display:block;width:100%;padding:9px;border-radius:9px;background:var(--panel2);margin-top:6px;color:var(--ink)}#ptw .b.pri{background:var(--acc);color:#fff;font-weight:600}
#ptw label{display:grid;grid-template-columns:80px 1fr 40px;gap:8px;align-items:center;font-size:13px;margin:6px 0}#ptw output{text-align:right;color:var(--mute)}
@media (max-width:820px){#ptw{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) auto}#ptw .ps{max-height:44vh;border-left:0;border-top:1px solid var(--line)}}`;
document.head.appendChild(css);
const OPT = { size: 1280, samples: 256, bounces: 5, bg: 0, exposure: 1, floor: true };

V.render3DDialog = async () => {
  if (R) return; const K = V._3dk; if (!K) return;
  const box = document.createElement('div'); box.id = 'ptw';
  box.innerHTML = `<div class="pv"><canvas></canvas></div><div class="ps"><h2>Realistic render</h2><div class="hint" id="pst" style="font-size:13px;color:var(--mute)">Preparing…</div><div class="prog"><i></i></div>
  <h3>Quality</h3><div class="seg" data-o="samples">${[[64, 'Quick'], [256, 'Good'], [1024, 'Best']].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>
  <h3>Size</h3><div class="seg" data-o="size">${[[720, 'Small'], [1280, 'Medium'], [0, 'Canvas size']].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>
  <h3>Background</h3><div class="seg" data-o="bg">${[[0, 'Studio'], [1, 'Sky'], [2, 'See-through']].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>
  <label style="grid-template-columns:auto 1fr"><input type="checkbox" id="pfl" ${OPT.floor ? 'checked' : ''}> Floor (shadows land on it)</label>
  <h3>Light</h3><label><span>Bounces</span><input type="range" data-r="bounces" min="1" max="10" value="${OPT.bounces}"><output>${OPT.bounces}</output></label>
  <label><span>Exposure</span><input type="range" data-r="exposure" min=".2" max="3" step=".05" value="${OPT.exposure}"><output>${OPT.exposure}</output></label>
  <button class="b pri" data-a="place">Place on canvas</button><button class="b" data-a="png">Save as PNG</button><button class="b" data-a="pause">Pause</button><button class="b" data-a="close">Close</button>
  <p class="hint" style="font-size:12px;color:var(--mute);margin-top:12px">The picture gets cleaner the longer it runs. Lights, materials (glossy, metal, glass, glow) and paint all come from your 3D scene.</p></div>`;
  document.body.appendChild(box);
  const cv = box.querySelector('canvas'), st = box.querySelector('#pst'), bar = box.querySelector('.prog i');
  const sync = () => box.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(OPT[s.dataset.o]) === b.dataset.v)));
  sync();
  R = { box, cv, st, bar, frame: 0, paused: false, raf: 0 };
  K.pause(true);
  const restart = () => { if (!R) return; R.frame = 0; R.band = 0; R.paused = false; box.querySelector('[data-a=pause]').textContent = 'Pause'; loop(); };
  box.querySelectorAll('.seg').forEach(s => s.onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; OPT[s.dataset.o] = +v; sync(); if (s.dataset.o === 'size') setup().catch(fail); else if (s.dataset.o === 'samples') { if (R.frame < OPT.samples) restart(); } else restart(); });
  box.querySelector('#pfl').onchange = (e) => { OPT.floor = e.target.checked; restart(); };
  box.querySelectorAll('[data-r]').forEach(i => i.oninput = () => { OPT[i.dataset.r] = +i.value; i.nextElementSibling.textContent = i.value; if (i.dataset.r === 'exposure') show(); else restart(); });
  box.querySelector('[data-a=close]').onclick = closeR;
  box.querySelector('[data-a=pause]').onclick = (e) => { R.paused = !R.paused; e.target.textContent = R.paused ? 'Continue' : 'Pause'; if (!R.paused) loop(); };
  box.querySelector('[data-a=png]').onclick = async () => { const c = snapshot(); const b = await new Promise(r => c.toBlob(r, 'image/png')); V.saveFile((V.doc.name || 'Vela render') + '.png', b); };
  box.querySelector('[data-a=place]').onclick = () => { const c = snapshot(); closeR(); K.place(c, '3D render'); };
  const fail = (e) => { console.error(e); st.textContent = 'Could not render: ' + (e.message || e); };
  try { await setup(); } catch (e) { fail(e); }
  function closeR() { if (!R) return; cancelAnimationFrame(R.raf); const lose = R.gl && R.gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); R.box.remove(); R = null; K.pause(false); }
  async function setup() {
    cancelAnimationFrame(R.raf); st.textContent = 'Preparing the scene…'; await new Promise(r => setTimeout(r, 30));
    const d = V.doc, asp = d.w / d.h, maxS = OPT.size || Math.max(d.w, d.h); let w = asp >= 1 ? maxS : Math.round(maxS * asp), h = asp >= 1 ? Math.round(maxS / asp) : maxS;
    if (!OPT.size) { w = d.w; h = d.h; }
    const lim = 4096; if (w > lim || h > lim) { const k = lim / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
    cv.width = w; cv.height = h;
    let gl = R.gl; if (!gl) { gl = R.gl = cv.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false }); if (!gl) throw new Error('This device can\'t run WebGL 2'); }
    const fl = gl.getExtension('EXT_color_buffer_float'), half = !fl && gl.getExtension('EXT_color_buffer_half_float');
    if (!fl && !half) throw new Error('This device can\'t keep a high-precision picture (no float render targets)');
    const sc = await gatherScene(1024); R.sc = sc;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = (f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); } return { p, u }; };
    if (!R.pt) { R.pt = prog(FS_PT); R.show = prog(FS_SHOW); }
    const dataTex = (arr, texels) => { const hgt = Math.max(1, Math.ceil(texels / DW)), buf = new Float32Array(DW * hgt * 4); buf.set(arr.subarray(0, Math.min(arr.length, buf.length))); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, DW, hgt, 0, gl.RGBA, gl.FLOAT, buf); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
    (R.tex || []).forEach(t => gl.deleteTexture(t));
    const triT = dataTex(sc.tris, Math.max(1, sc.nt * 8)), bvhT = dataTex(sc.bvh.nodes, sc.bvh.count * 2), matT = dataTex(sc.mats, sc.nMat * 3);
    // textures (paint, imported images) in one array
    const arrT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrT); const TS = 1024, layers = Math.max(1, sc.texes.length);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TS, TS, layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    sc.texes.forEach((t, i) => { const c = mk(TS, TS), g = cx(c); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, TS, TS); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, c); });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // two accumulation buffers, used in turn
    const fmt = fl ? gl.RGBA32F : gl.RGBA16F;
    (R.acc || []).forEach(a => { gl.deleteTexture(a.t); gl.deleteFramebuffer(a.f); });
    R.acc = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, gl.RGBA, fl ? gl.FLOAT : gl.HALF_FLOAT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; });
    R.tex = [triT, bvhT, matT, arrT]; R.w = w; R.h = h; R.cur = 0;
    // camera: the same view as the 3D window, framed like "Place on canvas"
    const cam = K.camVP(w, h, K.frameRect().frac); R.inv = K.M4.inv(cam.vp);
    R.lights = K.gatherLights();
    st.textContent = `${sc.nt.toLocaleString()} triangles · ${w}×${h}`;
    restart();
  }
  function drawSample() {
    const gl = R.gl, P = R.pt, u = P.u, src = R.acc[R.cur], dst = R.acc[1 - R.cur], L = R.lights, S3 = K.S3;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, R.w, R.h); gl.useProgram(P.p);
    // big pictures are drawn in bands so the computer stays responsive
    const bands = Math.max(1, Math.ceil(R.w * R.h / (640 * 640))), bh = Math.ceil(R.h / bands), y0 = R.band * bh;
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, R.w, bh);
    [R.tex[0], R.tex[1], R.tex[2]].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.tex[3]);
    gl.uniform1i(u.uTri, 0); gl.uniform1i(u.uBvh, 1); gl.uniform1i(u.uMat, 2); gl.uniform1i(u.uPrev, 3); gl.uniform1i(u.uTex, 4);
    gl.uniformMatrix4fv(u.uInvVP, false, R.inv); gl.uniform2f(u.uRes, R.w, R.h); gl.uniform1i(u.uFrame, R.frame); gl.uniform1i(u.uBounces, OPT.bounces); gl.uniform1i(u.uBg, OPT.bg);
    gl.uniform1i(u.uFloor, OPT.floor ? 1 : 0); gl.uniform1i(u.uEmpty, R.sc.nt ? 0 : 1);
    gl.uniform3fv(u.uFloorCol, OPT.bg === 1 ? [.5, .48, .45] : [.8, .78, .8]); gl.uniform1f(u.uAmb, S3.look.amb);
    gl.uniform1i(u.uNL, L.length);
    const f3 = (k) => { const a = new Float32Array(24); L.forEach((l, i) => a.set(l[k], i * 3)); return a; };
    gl.uniform1iv(u['uLType[0]'], new Int32Array(8).map((_, i) => L[i] ? L[i].type : 0)); gl.uniform3fv(u['uLPos[0]'], f3('pos')); gl.uniform3fv(u['uLDir[0]'], f3('dir')); gl.uniform3fv(u['uLCol[0]'], f3('col'));
    { const a = new Float32Array(16); L.forEach((l, i) => a.set(l.cone, i * 2)); gl.uniform2fv(u['uLCone[0]'], a); }
    gl.uniform1fv(u['uLSize[0]'], new Float32Array(8).map((_, i) => L[i] ? L[i].soft : 0));
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
    R.band++; if (R.band >= bands) { R.band = 0; R.frame++; R.cur = 1 - R.cur; return true; }
    return false;
  }
  function show(target) {
    const gl = R.gl; if (!R.acc) return; gl.bindFramebuffer(gl.FRAMEBUFFER, target || null); gl.viewport(0, 0, R.w, R.h); gl.useProgram(R.show.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.acc[R.cur].t); gl.uniform1i(R.show.u.uAcc, 0); gl.uniform1f(R.show.u.uExp, OPT.exposure); gl.uniform1i(R.show.u.uFlip, target ? 1 : 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function snapshot() {
    const gl = R.gl, w = R.w, h = R.h, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    show(f); const px = new Uint8ClampedArray(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; if (a && a < 255) { const k = 255 / a; px[i] = px[i] * k; px[i + 1] = px[i + 1] * k; px[i + 2] = px[i + 2] * k; } }
    gl.deleteFramebuffer(f); gl.deleteTexture(t); show();
    const c = mk(w, h); cx(c).putImageData(new ImageData(px, w, h), 0, 0); return c;
  }
  function loop() {
    cancelAnimationFrame(R.raf);
    const tick = () => {
      if (!R || R.paused) return;
      if (R.frame >= OPT.samples) { st.textContent = `Done · ${R.frame} samples · ${R.w}×${R.h}`; bar.style.width = '100%'; return; }
      const t0 = performance.now(); let done = false;
      do { done = drawSample() || done; } while (performance.now() - t0 < 10 && R.frame < OPT.samples && R.frame < 2);
      if (done) { show(); st.textContent = `Rendering · ${R.frame} of ${OPT.samples} samples`; bar.style.width = (R.frame / OPT.samples * 100) + '%'; }
      R.raf = requestAnimationFrame(tick);
    };
    R.raf = requestAnimationFrame(tick);
  }
};
V._pt = { buildBVH, gatherScene };
}
