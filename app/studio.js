/* Vela Brush Studio: create a brush from scratch or edit one, with a live drawing pad */
'use strict';
{
const { mk, cx, clamp } = V;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ser = (b) => { const o = {}; for (const k in b) if (k[0] !== '_') o[k] = b[k]; return o; };

const css = document.createElement('style');
css.textContent = `
#studio{position:fixed;inset:0;z-index:55;background:#1c1c1e;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#studio .body{display:grid;grid-template-columns:minmax(220px,300px) minmax(260px,340px) minmax(0,1fr);height:100%}
#studio nav{background:#1c1c1e;padding:18px 10px;overflow-y:auto;touch-action:pan-y}
#studio nav h1{margin:4px 10px 16px;font-size:34px;font-weight:700;letter-spacing:-.01em;color:#e9e4ea}
#studio nav button{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:13px 14px;border-radius:12px;color:#a9a3ac;font-size:17px;margin-bottom:4px}
#studio nav button.on{background:var(--acc);color:#fff}
#studio .sets{padding:22px 18px;overflow-y:auto;background:#202022;touch-action:pan-y}
#studio .sets h3{margin:0 0 18px;font-size:19px;font-weight:700;color:#cfc9d2}
#studio .sl{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px 10px;margin:0 0 22px}
#studio .sl .lb{font-size:17px;color:#e9e4ea}
#studio .sl output{min-width:78px;text-align:center;padding:6px 12px;border-radius:16px;background:#2c2c2f;color:#a9a3ac;font-variant-numeric:tabular-nums}
#studio .sl input{grid-column:1/-1;width:100%}
#studio .pad{display:flex;flex-direction:column;min-height:0;background:#232325}
#studio .pad header{display:flex;align-items:center;gap:6px;padding:14px 16px;flex-wrap:wrap}
#studio .dp{display:flex;align-items:center;gap:8px;padding:9px 16px;border-radius:22px;background:#1a1a1c;font-weight:700;font-size:18px}
#studio .hb{padding:9px 12px;color:#a9a3ac;font-size:17px}
#studio .hb:hover{color:#fff}
#studio .done{padding:9px 20px;border-radius:10px;background:var(--acc);color:#fff;font-weight:600;font-size:17px}
#studio .padwrap{position:relative;flex:1;min-height:220px;margin:0 14px 14px;border-radius:14px;overflow:hidden}
#studio .padwrap canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}
#studio .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px}
#studio .tile{aspect-ratio:1;border-radius:10px;background:#000;border:2px solid transparent;padding:4px;display:grid;place-items:center;color:var(--mute);font-size:12px}
#studio .tile.on{border-color:var(--acc)}
#studio .tile canvas{width:100%;height:100%}
#studio input[type=text],#studio select{width:100%;background:#2c2c2f;border:1px solid #3a3a3e;border-radius:8px;padding:9px;font-size:16px;color:var(--ink);margin-top:4px}
#studio .hint{color:#8f8893}
@media (max-width:1000px){#studio .body{grid-template-columns:200px minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(240px,45%)}#studio .pad{grid-column:1/-1}#studio nav h1{font-size:24px}#studio nav button{font-size:15px;padding:10px}}
@media (max-width:640px){#studio .body{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr) minmax(220px,40%)}#studio nav{display:flex;overflow-x:auto;touch-action:pan-x;padding:8px}#studio nav h1{display:none}#studio nav button{width:auto;white-space:nowrap}}
#sdraw{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:#000b}
#sdraw .box{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px;width:min(420px,94vw)}
#sdraw canvas{width:100%;aspect-ratio:1;background:#000;border-radius:10px;touch-action:none}
@media (max-width:900px){#studio .body{grid-template-columns:1fr;grid-template-rows:auto auto minmax(260px,1fr);overflow-y:auto}#studio nav{display:flex;overflow-x:auto;border-right:0;touch-action:pan-x}#studio nav button{white-space:nowrap;width:auto}#studio .sets{border-right:0;max-height:none}}
`;
document.head.appendChild(css);

const SHAPES = ['round', 'pencil', 'chalk', 'splatter', 'hair', 'square', 'star', 'sparkle', 'leaf'];
const GRAINS = ['paper', 'grit', 'canvas', 'charcoal'];
const IC = (d) => `<svg class="i" viewBox="0 0 24 24" style="width:22px;height:22px">${d}</svg>`;
const SECTIONS = [
  ['stroke', 'Stroke path', IC('<path d="M5 8c0-3 5-3 7 0s7 3 7 0M5 16c0-3 5-3 7 0s7 3 7 0"/>')],
  ['smooth', 'Stabilization', IC('<circle cx="12" cy="12" r="8"/><path d="M5 13c3-3 5 2 7-1s4-3 7-1"/>')],
  ['taper', 'Taper', IC('<path d="M3 13c4-4 7 2 10-1s5-3 8-1"/>')],
  ['shape', 'Shape', IC('<path d="m12 3 2 4 4-1-1 4 4 2-4 2 1 4-4-1-2 4-2-4-4 1 1-4-4-2 4-2-1-4 4 1z" fill="currentColor"/>')],
  ['grain', 'Grain', IC('<path d="M4 4h4v4H4zM12 4h4v4h-4zM8 8h4v4H8zM16 8h4v4h-4zM4 12h4v4H4zM12 12h4v4h-4zM8 16h4v4H8zM16 16h4v4h-4z" fill="currentColor" stroke="none"/>')],
  ['render', 'Rendering', IC('<path d="M3 20 10 6l4 8 2-3 5 9z" fill="currentColor"/>')],
  ['wet', 'Wet Mix', IC('<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" fill="currentColor"/>')],
  ['color', 'Color dynamics', IC('<path d="M12 12 8 3M12 12l9-4M12 12l4 9M12 12l-9 4" stroke-width="3"/>')],
  ['dyn', 'Dynamics', IC('<path d="M4 17a8 8 0 0 1 16 0"/><path d="m12 17 4-5"/>')],
  ['pencil', 'Apple Pencil', IC('<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M12 6v8M10 14l2 4 2-4" stroke="#1d1420"/>')],
  ['props', 'Properties', IC('<path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"/>')],
  ['about', 'About this brush', IC('<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M12 11v6M12 7.5v.5" stroke="#1d1420" stroke-width="2.4"/>')],
];
const HEAD = { stroke: 'Stroke properties', smooth: 'StreamLine', taper: 'Taper properties', shape: 'Shape source', grain: 'Grain source', render: 'Rendering', wet: 'Wet mix', color: 'Color jitter', dyn: 'Dynamics', pencil: 'Apple Pencil pressure & tilt', props: 'Brush properties', about: 'About this brush' };
const F = {
  stroke: [['spacing', 'Spacing', .01, 3, .01, '%'], ['jitter', 'Jitter', 0, 3, .01, '%'], ['falloff', 'Fall off', 0, 1, .01, '%']],
  smooth: [['streamline', 'StreamLine amount', 0, .95, .01, '%'], ['stabilize', 'Stabilization amount', 0, 1, .01, '%'], ['motionFilter', 'Motion filtering', 0, 1, .01, '%'], ['motionExpr', 'Expression', 0, 1, .01, '%']],
  taper: [['taper', 'Start taper', 0, 1, .01, '%'], ['taperEnd', 'End taper', 0, 1, .01, '%'], ['taperSize', 'Size (how thin the tips get)', 0, 1, .01, '%'], ['taperOpac', 'Opacity (how faint the tips get)', 0, 1, .01, '%']],
  shape: [['rotation', 'Angle', 0, 360, 1, '°'], ['rotJitter', 'Scatter', 0, 1, .01, '%'], ['count', 'Count', 1, 16, 1, 'n'], ['roundness', 'Roundness', .05, 1, .01, '%'], ['hardness', 'Hardness', 0, 1, .01, '%']],
  render: [['flow', 'Flow', .01, 1, .01, '%'], ['opacity', 'Opacity', .01, 1, .01, '%']],
  wet: [['smudge', 'Smudge pull', 0, 1, .01, '%']],
  color: [['hueJitter', 'Hue', 0, 1, .01, '%'], ['satJitter', 'Saturation', 0, 1, .01, '%'], ['briJitter', 'Brightness', 0, 1, .01, '%']],
  dyn: [['sizeJitter', 'Size jitter', 0, 1, .01, '%'], ['opacJitter', 'Opacity jitter', 0, 1, .01, '%']],
  pencil: [['pSize', 'Pressure → size', 0, 1, .01, '%'], ['pOpac', 'Pressure → opacity', 0, 1, .01, '%'], ['minSize', 'Minimum size', 0, 1, .01, '%'], ['tiltSize', 'Tilt → size', 0, 1, .01, '%'], ['tiltOpac', 'Tilt → opacity', 0, 1, .01, '%']],
  props: [['size', 'Maximum size', 1, 1000, 1, 'px']],
};
const unitOf = (k) => { for (const l of Object.values(F)) for (const f of l) if (f[0] === k) return f[5]; return '%'; };
const fmt = (k, v) => { const u = unitOf(k); v = +v || 0; if (u === 'px') return Math.round(v) + ' px'; if (u === '°') return Math.round(v) + '°'; if (u === 'n') return String(Math.round(v)); if (v <= 0.0001 && k !== 'spacing') return 'None'; if (k === 'opacity' && v >= .999) return 'Max'; return Math.round(v * 100) + '%'; };

let draft = null, target = null, isNew = false, section = 'stroke', strokes = [], padBg = 'dark', root = null;
const fileIn = document.createElement('input'); fileIn.type = 'file'; fileIn.accept = 'image/*'; fileIn.hidden = true; document.body.appendChild(fileIn);
const readURL = (f) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
const pickImage = () => new Promise(res => { fileIn.value = ''; fileIn.onchange = async () => { const f = fileIn.files[0]; res(f ? await readURL(f) : null); }; fileIn.click(); });

V.openStudio = async (brush) => {
  isNew = !brush; target = brush || null;
  const base = brush || Object.assign({}, V.BUILTIN.find(b => b.id === 'round'), { name: 'New brush', cat: 'My brushes', size: 30, hardness: .8, flow: .8, pOpac: .4 });
  draft = JSON.parse(JSON.stringify(ser(base)));
  draft.id = 'draft_' + Math.random().toString(36).slice(2, 8);
  draft._shapeImg = base._shapeImg; draft._grainImg = base._grainImg;
  await V.prepBrush(draft); V.invalidateBrush(draft);
  section = isNew ? 'shape' : 'stroke'; strokes = [];
  build();
};

function build() {
  root && root.remove();
  root = document.createElement('div'); root.id = 'studio';
  root.innerHTML = `<div class="body"><nav><h1>Brush Studio</h1>${SECTIONS.map(([k, l, ic]) => `<button data-s="${k}">${ic}<span>${l}</span></button>`).join('')}</nav><div class="sets"></div>
  <div class="pad"><header><span class="dp"><svg class="i" viewBox="0 0 24 24" style="width:20px;height:20px"><rect x="4" y="5" width="13" height="15" rx="3"/><path d="m11 13 8-8 2 2-8 8h-2z"/></svg>Drawing Pad</span><span style="flex:1"></span><button class="hb" data-imp>Import</button><button class="hb" data-clr>Clear</button><button class="hb" data-bg>Light pad</button><button class="hb" data-c>Cancel</button><button class="done" data-d>Done</button></header><div class="padwrap"><canvas></canvas></div></div></div>`;
  document.body.appendChild(root);
  $('[data-c]', root).onclick = close;
  $('[data-d]', root).onclick = save;
  $('[data-clr]', root).onclick = () => { strokes = []; redraw(); };
  $('[data-bg]', root).textContent = 'Light pad';
  $('[data-bg]', root).onclick = (e) => { padBg = padBg === 'light' ? 'dark' : 'light'; e.target.textContent = padBg === 'light' ? 'Dark pad' : 'Light pad'; redraw(); };
  $$('nav [data-s]', root).forEach(b => b.onclick = () => { section = b.dataset.s; renderSection(); });
  $('[data-imp]', root).onclick = (e) => { const r = e.target.getBoundingClientRect(); const m = document.createElement('div'); m.className = 'menu'; m.style.left = Math.min(innerWidth - 250, r.left) + 'px'; m.style.top = (r.bottom + 4) + 'px';
    const item = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { m.remove(); fn(); }; m.appendChild(b); };
    item('Shape from image…', async () => { const d = await pickImage(); if (!d) return; draft.shape = { kind: 'image', data: d }; draft._shapeImg = null; await V.prepBrush(draft); changed(true); section = 'shape'; renderSection(); });
    item('Grain from image…', async () => { const d = await pickImage(); if (!d) return; draft.grain = { kind: 'image', data: d, scale: 1, depth: .8 }; draft._grainImg = null; await V.prepBrush(draft); changed(true); section = 'grain'; renderSection(); });
    item('Draw a shape…', () => { section = 'shape'; renderSection(); drawShape(); });
    document.body.appendChild(m); setTimeout(() => addEventListener('pointerdown', function off(ev) { if (!m.contains(ev.target)) { m.remove(); removeEventListener('pointerdown', off); } }), 0); };
  setupPad(); renderSection();
}
const close = () => { root && root.remove(); root = null; draft = null; };

function renderSection() {
  $$('nav [data-s]', root).forEach(b => b.classList.toggle('on', b.dataset.s === section));
  const p = $('.sets', root), title = SECTIONS.find(s => s[0] === section)[1];
  const sliders = (list) => list.filter(([k]) => k !== 'hardness' || (draft.shape?.kind || 'round') === 'round').map(([k, l, a, z, s]) => `<label class="sl"><span class="lb">${l}</span><output>${fmt(k, draft[k] ?? 0)}</output><input type="range" data-k="${k}" min="${a}" max="${z}" step="${s}" value="${draft[k] ?? 0}"></label>`).join('');
  let h = `<h3>${HEAD[section] || title}</h3>`;
  if (section === 'shape') {
    const kind = draft.shape?.kind || 'round';
    h += `<div class="tiles">${SHAPES.map(s => `<button class="tile${kind === s ? ' on' : ''}" data-shape="${s}" title="${s}"><canvas width="96" height="96"></canvas></button>`).join('')}${kind === 'image' ? `<button class="tile on" title="Your image"><canvas width="96" height="96" data-own></canvas></button>` : ''}</div>
    <div class="row"><button class="btn" data-shimg>Import shape image</button><button class="btn" data-shdraw>Draw a shape</button>${kind === 'image' ? '<button class="btn" data-shinv>Invert shape</button>' : ''}</div>
    <p class="hint">White marks paint, black stays empty. Any picture works: Vela turns it into a stamp.</p>` + sliders(F.shape) +
      `<label class="sl"><span class="lb">Rotation</span><select data-k="rotMode" style="grid-column:1/-1"><option value="fixed">Fixed angle</option><option value="follow">Follow stroke</option><option value="random">Random</option><option value="azimuth">Pencil angle</option></select></label>`;
  } else if (section === 'grain') {
    const gk = draft.grain ? draft.grain.kind : 'none';
    h += `<div class="tiles"><button class="tile${gk === 'none' ? ' on' : ''}" data-grain="none">No grain</button>${GRAINS.map(g => `<button class="tile${gk === g ? ' on' : ''}" data-grain="${g}" title="${g}"><canvas width="96" height="96"></canvas></button>`).join('')}${gk === 'image' ? `<button class="tile on"><canvas width="96" height="96" data-owng></canvas></button>` : ''}</div>
    <div class="row"><button class="btn" data-grimg>Import grain image</button></div><p class="hint">Grain is a texture the stroke is painted through, like paper or canvas.</p>` +
      (draft.grain ? `<label class="sl"><span class="lb">Scale</span><output>${Math.round((draft.grain.scale || 1) * 100)}%</output><input type="range" data-g="scale" min=".1" max="4" step=".05" value="${draft.grain.scale || 1}"></label><label class="sl"><span class="lb">Depth</span><output>${Math.round((draft.grain.depth ?? 1) * 100)}%</output><input type="range" data-g="depth" min="0" max="1" step=".01" value="${draft.grain.depth ?? 1}"></label>` : '');
  } else if (section === 'props') {
    h += `<label class="sl" style="grid-template-columns:1fr auto"><span class="lb">Stamp mode<br><small style="color:#8f8893;font-size:13px">One image per tap. Hold and drag to place it.</small></span><input type="checkbox" data-stamp ${draft.stamp ? 'checked' : ''} style="grid-column:auto;width:26px;height:26px;accent-color:var(--acc)"></label>` + sliders(F.props) + `<label class="sl"><span class="lb">Orientation</span><select data-k="rotMode" style="grid-column:1/-1"><option value="fixed">Fixed angle</option><option value="follow">Follow stroke</option><option value="random">Random</option><option value="azimuth">Pencil angle</option></select></label>`;
  } else if (section === 'about') {
    const sets = V.lib.sets, curSet = target ? sets.find(s => s.ids.includes(target.id)) : sets.find(s => s.id === V.lib.cur) || sets[0];
    h += `<label style="display:block;margin-bottom:12px">Name<input type="text" data-name value="${esc(draft.name)}" maxlength="60"></label>
    <label style="display:block;margin-bottom:12px">Made by<input type="text" data-author value="${esc(draft.author || '')}" maxlength="60" placeholder="Your name"></label>
    <label style="display:block;margin-bottom:12px">Title (brush set)<select data-set>${sets.map(s => `<option value="${esc(s.id)}"${curSet === s ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="__new">+ New title…</option></select></label>
    <input type="text" data-newset placeholder="New title name" class="hide" style="margin-bottom:12px">
    <p class="hint">${isNew ? 'Your brush is saved into this title when you press Create brush.' : 'Moving it to another title happens when you press Done.'}</p>`;
  } else h += sliders(F[section]);
  const notes = { stroke: 'Spacing is the gap between stamps. Jitter scatters them sideways. Fall off fades the stroke out the longer you draw.', smooth: 'StreamLine smooths wobble. Stabilization averages your hand for steady lines. Motion filtering removes shake; Expression lets quick flicks through.', taper: 'Start and end taper thin each end of a stroke, like a real brush touching down and lifting off. The end taper is added when you lift the pen.', render: 'Flow is how much paint each stamp lays down; Opacity is the most a single stroke can build up to.', wet: 'Smudge pull is how strongly this brush drags color when you use it with the Smudge tool.', color: 'Each stamp shifts a little in hue, saturation or brightness around your chosen color.', dyn: 'Random variation in size and opacity from stamp to stamp.' };
  if (notes[section]) h += `<p class="hint">${notes[section]}</p>`;
  if (section === 'pencil') h += '<p class="hint">Tilt only works with a pen that reports tilt, like the Apple Pencil.</p>';
  p.innerHTML = h;
  // previews
  $$('[data-shape]', p).forEach(t => { const k = t.dataset.shape; drawTile(t.querySelector('canvas'), V.SHAPES[k](Object.assign({}, draft, { hardness: draft.hardness }))); t.onclick = () => { draft.shape = { kind: k }; draft._shapeImg = null; changed(true); renderSection(); }; });
  const own = $('[data-own]', p); if (own && draft._shapeImg) drawTile(own, draft._shapeImg);
  $$('[data-grain]', p).forEach(t => { const k = t.dataset.grain; const c = t.querySelector('canvas'); if (c) drawTile(c, V.GRAINS[k](), true); t.onclick = () => { draft.grain = k === 'none' ? null : { kind: k, scale: draft.grain?.scale || 1, depth: draft.grain?.depth ?? .8 }; draft._grainImg = null; changed(true); renderSection(); }; });
  const owng = $('[data-owng]', p); if (owng && draft._grainImg) drawTile(owng, draft._grainImg, true);
  $$('input[data-k],select[data-k]', p).forEach(i => { if (i.tagName === 'SELECT') i.value = draft[i.dataset.k]; i.oninput = () => { const k = i.dataset.k; draft[k] = i.tagName === 'SELECT' ? i.value : +i.value; const o = i.parentElement.querySelector('output'); if (o && i.tagName !== 'SELECT') o.textContent = fmt(k, draft[k]); changed(k === 'hardness' || k === 'roundness'); if (k === 'hardness') $$('[data-shape="round"] canvas', p).forEach(c => drawTile(c, V.SHAPES.round(draft))); }; });
  $$('input[data-g]', p).forEach(i => i.oninput = () => { draft.grain[i.dataset.g] = +i.value; i.parentElement.querySelector('output').textContent = i.dataset.g === 'scale' ? Math.round(i.value * 100) + '%' : Math.round(i.value * 100) + '%'; changed(true); });
  const shimg = $('[data-shimg]', p); if (shimg) shimg.onclick = async () => { const d = await pickImage(); if (!d) return; draft.shape = { kind: 'image', data: d }; draft._shapeImg = null; await V.prepBrush(draft); changed(true); renderSection(); };
  const shinv = $('[data-shinv]', p); if (shinv) shinv.onclick = async () => { draft.shape.invert = !draft.shape.invert; draft._shapeImg = null; await V.prepBrush(draft); changed(true); renderSection(); };
  const shdraw = $('[data-shdraw]', p); if (shdraw) shdraw.onclick = drawShape;
  const grimg = $('[data-grimg]', p); if (grimg) grimg.onclick = async () => { const d = await pickImage(); if (!d) return; draft.grain = { kind: 'image', data: d, scale: 1, depth: .8 }; draft._grainImg = null; await V.prepBrush(draft); changed(true); renderSection(); };
  const stp = $('[data-stamp]', p); if (stp) stp.onchange = () => { draft.stamp = stp.checked; changed(true); };
  const nm = $('[data-name]', p); if (nm) nm.oninput = () => { draft.name = nm.value; };
  const au = $('[data-author]', p); if (au) au.oninput = () => { draft.author = au.value; };
  const ss = $('[data-set]', p); if (ss) ss.onchange = () => { draft._set = ss.value; $('[data-newset]', p).classList.toggle('hide', ss.value !== '__new'); };
  const ns = $('[data-newset]', p); if (ns) ns.oninput = () => { draft._newSet = ns.value; };
}
const drawTile = (c, src, tile) => {
  const g = cx(c); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  if (tile) { g.fillStyle = g.createPattern(src, 'repeat'); g.globalAlpha = 1; g.fillRect(0, 0, c.width, c.height); return; }
  const k = Math.min(c.width / src.width, c.height / src.height) * .9, w = src.width * k, h = src.height * k; g.drawImage(src, (c.width - w) / 2, (c.height - h) / 2, w, h);
};
let rt = 0;
const changed = (shape) => { if (shape) V.invalidateBrush(draft); clearTimeout(rt); rt = setTimeout(redraw, 40); };

/* ---------- drawing pad ---------- */
let pad, pg, padBuf, cur = null;
function setupPad() {
  pad = $('.padwrap canvas', root); pg = cx(pad);
  const fit = () => { const r = pad.getBoundingClientRect(), d = devicePixelRatio || 1; pad.width = Math.max(1, r.width * d); pad.height = Math.max(1, r.height * d); padBuf = mk(pad.width, pad.height); redraw(); };
  new ResizeObserver(fit).observe(pad); fit();
  const pt = (e) => { const r = pad.getBoundingClientRect(), d = pad.width / r.width; let p = e.pressure; if (e.pointerType === 'mouse' || !p) p = 1; let tilt = 0, az = 0; if (e.pointerType === 'pen' && e.altitudeAngle > 0 && e.altitudeAngle < 1.57) { tilt = 1 - e.altitudeAngle / (Math.PI / 2); az = e.azimuthAngle || 0; } return { x: (e.clientX - r.left) * d, y: (e.clientY - r.top) * d, p, t: e.timeStamp, tilt, az }; };
  pad.onpointerdown = (e) => { try { pad.setPointerCapture(e.pointerId); } catch { } cur = [pt(e)]; strokes.push(cur); redraw(); };
  pad.onpointermove = (e) => { if (!cur) return; const evs = e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]; for (const c of evs) cur.push(pt(c)); redraw(); };
  pad.onpointerup = pad.onpointercancel = () => { cur = null; if (strokes.length > 30) strokes.shift(); };
}
function redraw() {
  if (!pad || !draft) return;
  const g = pg, W = pad.width, H = pad.height, sc = (devicePixelRatio || 1);
  g.fillStyle = padBg === 'light' ? '#f4f0f3' : '#141015'; g.fillRect(0, 0, W, H);
  if (!strokes.length) { // sample squiggle so there's always something to look at
    const n = 80, s = []; for (let i = 0; i <= n; i++) { const t = i / n; s.push({ x: W * (.1 + .8 * t), y: H * (.5 + Math.sin(t * 6.283) * .18), p: .2 + Math.sin(t * Math.PI) * .8, t: i * 8, tilt: 0, az: 0 }); }
    return paint([s], sc, true);
  }
  paint(strokes, sc);
}
function paint(list, sc, sample) {
  const bg = cx(padBuf); bg.clearRect(0, 0, padBuf.width, padBuf.height);
  let color = V.color;
  if (padBg === 'dark') { const [r, g, b] = V.hexToRgb(V.color), lum = (r * .299 + g * .587 + b * .114) / 255; if (lum < .45) { const k = (.75 - lum) / (1 - lum); color = V.rgbToHex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k); } }
  for (const s of list) {
    const tmp = mk(padBuf.width, padBuf.height);
    const st = new V.Stroke(draft, { target: tmp, color, mode: 'paint', scale: sc });
    for (const q of s) st.add(q.x, q.y, q.p, q.t, q.tilt, q.az);
    if (s !== cur) { const l = s[s.length - 1]; st.finish(l.x, l.y, l.p); } else st.drawPending(cx(tmp));
    bg.globalAlpha = draft.opacity; bg.drawImage(tmp, 0, 0); bg.globalAlpha = 1;
  }
  pg.globalAlpha = sample ? .9 : 1; pg.drawImage(padBuf, 0, 0); pg.globalAlpha = 1;
}

/* ---------- draw your own shape ---------- */
function drawShape() {
  const w = document.createElement('div'); w.id = 'sdraw';
  w.innerHTML = `<div class="box"><h2 style="margin:0 0 6px;font-size:18px">Draw a shape</h2><p class="hint">Draw in white. This becomes the stamp your brush paints with.</p><canvas width="512" height="512"></canvas>
  <div class="row" style="margin-top:10px;align-items:center"><label style="display:flex;gap:6px;align-items:center;color:var(--mute)">Size <input type="range" min="4" max="120" value="28" data-sz></label><button class="btn" data-er>Eraser</button><button class="btn" data-cl>Clear</button><span style="flex:1"></span><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Use shape</button></div></div>`;
  document.body.appendChild(w);
  const c = $('canvas', w), g = cx(c); let erase = false, last = null;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const at = (e) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * 512 / r.width, y: (e.clientY - r.top) * 512 / r.height, p: e.pointerType === 'mouse' || !e.pressure ? 1 : e.pressure }; };
  c.onpointerdown = (e) => { try { c.setPointerCapture(e.pointerId); } catch { } last = at(e); c.onpointermove(e); };
  c.onpointermove = (e) => { if (!last) return; const q = at(e); g.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; g.strokeStyle = '#fff'; g.lineWidth = +$('[data-sz]', w).value * (.3 + .7 * q.p); g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(q.x + .01, q.y); g.stroke(); last = q; };
  c.onpointerup = c.onpointercancel = () => { last = null; };
  $('[data-er]', w).onclick = (e) => { erase = !erase; e.target.classList.toggle('pri', erase); };
  $('[data-cl]', w).onclick = () => g.clearRect(0, 0, 512, 512);
  $('[data-x]', w).onclick = () => w.remove();
  $('[data-ok]', w).onclick = async () => { const o = mk(512, 512), og = cx(o); og.fillStyle = '#000'; og.fillRect(0, 0, 512, 512); og.drawImage(c, 0, 0); draft.shape = { kind: 'image', data: o.toDataURL('image/png') }; draft._shapeImg = null; await V.prepBrush(draft); w.remove(); changed(true); renderSection(); };
}

/* ---------- save ---------- */
async function save() {
  const d = draft; if (!d) return;
  d.name = (d.name || '').trim() || 'My brush';
  let setId = d._set, newSet = (d._newSet || '').trim();
  const data = ser(d); delete data.id;
  let b;
  if (isNew) { b = Object.assign(data, { id: 'c_' + Math.random().toString(36).slice(2, 9), imported: true }); V.brushes.push(b); }
  else { b = target; for (const k of Object.keys(b)) if (k[0] !== '_' && k !== 'id' && k !== 'imported') delete b[k]; Object.assign(b, data, { id: target.id }); if (target.imported) b.imported = true; }
  b._shapeImg = d._shapeImg; b._grainImg = d._grainImg; V.invalidateBrush(b); await V.prepBrush(b);
  // place in a title
  const L = V.lib;
  if (setId === '__new' && newSet) { const s = { id: 's_' + Math.random().toString(36).slice(2, 9), name: newSet, pinned: false, ids: [] }; const i = L.sets.findIndex(x => !x.pinned); L.sets.splice(i < 0 ? L.sets.length : i, 0, s); setId = s.id; }
  let to = L.sets.find(s => s.id === setId);
  if (!to && isNew) to = L.sets.find(s => s.id === L.cur) || L.sets[0];
  if (to) { const from = L.sets.find(s => s.ids.includes(b.id)); if (from !== to) { if (from) from.ids = from.ids.filter(x => x !== b.id); to.ids.push(b.id); } L.cur = to.id; }
  close();
  V.pickBrush(b.id); V.ui.persistSoon();
  V.hud(isNew ? `Created “${b.name}”` : `Saved “${b.name}”`);
}
}
