/* Vela UI: panels, menus, color, layers, timeline, export, import, shortcuts, desktop app */
'use strict';
{
const { mk, cx, clamp } = V;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- saving files ---------- */
let dl = null;
const claudeUse = (n) => (window.claude && typeof window.claude.use === 'function') ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
claudeUse('downloads').then(d => { dl = d; });
V.saveFile = async (name, blob) => {
  if (dl) {
    try { await dl.save({ filename: name, data: blob }); V.hud('Saved ' + name); return; }
    catch (e) { if (e && e.code === 'declined') return; if (e && e.code === 'rate_limited') { V.hud('Another save is waiting for your answer'); return; } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
const safeName = () => (V.doc.name || 'Vela').replace(/[^\w \-]+/g, '').trim() || 'Vela';

/* ---------- modal ---------- */
const modal = $('#modal'), mbox = $('#mbox');
V.modal = (html, bind) => { mbox.innerHTML = html; modal.classList.remove('hide'); bind && bind(mbox); const f = mbox.querySelector('input,textarea,select,button'); f && f.focus(); };
V.closeModal = () => { modal.classList.add('hide'); mbox.innerHTML = ''; };
modal.addEventListener('pointerdown', (e) => { if (e.target === modal && !modal.dataset.lock) V.closeModal(); });
const msg = (title, text) => V.modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button class="btn pri" data-ok>OK</button></div>`, m => m.querySelector('[data-ok]').onclick = V.closeModal);
const progress = (title) => { V.modal(`<h2>${esc(title)}</h2><p id="pg">Working… 0%</p>`); modal.dataset.lock = 1; return { set: (f) => { const p = $('#pg'); if (p) p.textContent = 'Working… ' + Math.round(f * 100) + '%'; }, done: () => { delete modal.dataset.lock; V.closeModal(); } }; };

/* ---------- brushes ---------- */
V.brushes = V.BUILTIN.map(b => Object.assign({}, b));
const ser = (b) => { const o = {}; for (const k in b) if (k[0] !== '_') o[k] = b[k]; return o; };
/* library: titles (brush sets) in order, favorites and pinned brushes */
V.lib = { sets: [], favs: [], pins: [], cur: null };
const newSetId = () => 's_' + Math.random().toString(36).slice(2, 9);
const setById = (id) => V.lib.sets.find(s => s.id === id);
const setOfBrush = (bid) => V.lib.sets.find(s => s.ids.includes(bid));
/* make sure every brush lives in exactly one title, and titles only hold real brushes */
const ensureSets = () => {
  const L = V.lib, have = new Set(V.brushes.map(b => b.id)), seen = new Set();
  for (const s of L.sets) s.ids = s.ids.filter(id => have.has(id) && !seen.has(id) && seen.add(id));
  for (const b of V.brushes) if (!seen.has(b.id)) {
    let s = L.sets.find(x => x.name === (b.cat || 'Imported'));
    if (!s) { s = { id: newSetId(), name: b.cat || 'Imported', pinned: false, ids: [] }; if (b.imported) L.sets.unshift(s); else L.sets.push(s); }
    s.ids.push(b.id); seen.add(b.id);
  }
  L.favs = L.favs.filter(id => have.has(id)); L.pins = L.pins.filter(id => have.has(id));
  if (L.cur !== 'fav' && !setById(L.cur)) { const b = setOfBrush(V.toolBrush.brush); L.cur = b ? b.id : (L.sets[0] && L.sets[0].id); }
  if (L.cur === 'fav' && !L.favs.length) L.cur = L.sets[0] && L.sets[0].id;
};
const orderedSets = () => { const s = V.lib.sets; return s.filter(x => x.pinned).concat(s.filter(x => !x.pinned)); };
const persistBrushes = () => {
  const custom = V.brushes.filter(b => b.imported).map(ser);
  const edits = {}; for (const b of V.brushes) if (!b.imported) { const base = V.BUILTIN.find(x => x.id === b.id); const diff = {}; for (const k in b) if (k[0] !== '_' && JSON.stringify(b[k]) !== JSON.stringify(base[k])) diff[k] = b[k]; if (Object.keys(diff).length) edits[b.id] = diff; }
  V.idb.set('brushes', { custom, edits, toolBrush: V.toolBrush, pg: V.pressureGamma, smooth: V.smooth, prefs: V.prefs, lib: V.lib });
};
let persistT; const persistSoon = () => { clearTimeout(persistT); persistT = setTimeout(persistBrushes, 600); };
const loadBrushes = async () => {
  const s = await V.idb.get('brushes'); if (!s) { ensureSets(); return; }
  for (const id in s.edits || {}) { const b = V.brushes.find(x => x.id === id); if (b) Object.assign(b, s.edits[id]); }
  for (const c of s.custom || []) { try { if (c.stamp === undefined && /^pc_/.test(c.id) && c.spacing >= 1.04) { c.stamp = true; c.taper = 0; c.taperEnd = 0; c.jitter = 0; c.streamline = 0; } await V.prepBrush(c); V.brushes.push(c); } catch { } }
  if (s.toolBrush) for (const k in s.toolBrush) if (V.brushes.some(b => b.id === s.toolBrush[k])) V.toolBrush[k] = s.toolBrush[k];
  if (s.pg) V.pressureGamma = s.pg;
  if (s.smooth) Object.assign(V.smooth, s.smooth);
  if (s.prefs) Object.assign(V.prefs, s.prefs);
  if (s.lib && Array.isArray(s.lib.sets)) V.lib = { sets: s.lib.sets, favs: s.lib.favs || [], pins: s.lib.pins || [], cur: s.lib.cur };
  ensureSets();
};
const paintTool = () => ['brush', 'eraser', 'smudge'].includes(V.tool) ? V.tool : 'brush';
const slotOf = (t) => t === 'eraser' ? 'eraser' : t === 'smudge' ? 'smudge' : 'brush';
const pickBrush = (id) => { V.toolBrush[slotOf(paintTool())] = id; if (!['brush', 'eraser', 'smudge'].includes(V.tool)) V.setTool('brush'); syncSliders(); renderCtx(); renderBset(); renderBrushes(); persistSoon(); };
V.pickBrush = pickBrush;

/* small pop-up menu next to an element */
const popMenu = (anchor, items) => {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu';
  for (const it of items) { if (it === '-') { m.appendChild(document.createElement('hr')); continue; } const bt = document.createElement('button'); bt.innerHTML = `<span>${esc(it[0])}</span>`; if (it[2]) bt.style.color = '#ff6b8a'; bt.onclick = () => { closeMenu(); it[1](); }; m.appendChild(bt); }
  document.body.appendChild(m); openMenu = m;
  const r = anchor.getBoundingClientRect(), mr = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(innerWidth - mr.width - 4, r.right - mr.width)) + 'px';
  m.style.top = (r.bottom + mr.height + 4 > innerHeight ? Math.max(4, r.top - mr.height - 4) : r.bottom + 4) + 'px';
};
const ask = (title, value, ok) => V.modal(`<h2>${esc(title)}</h2><input type="text" id="askIn" value="${esc(value)}" maxlength="60"><div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Save</button></div>`, m => { const i = $('#askIn', m), go = () => { const v = i.value.trim(); V.closeModal(); if (v) ok(v); }; $('[data-x]', m).onclick = V.closeModal; $('[data-ok]', m).onclick = go; i.onkeydown = e => e.key === 'Enter' && go(); i.select(); });
const confirmDlg = (title, text, label, ok) => V.modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>${esc(label)}</button></div>`, m => { $('[data-x]', m).onclick = V.closeModal; $('[data-ok]', m).onclick = () => { V.closeModal(); ok(); }; });

/* press-and-hold then drag to reorder (works with mouse, touch, Pencil and Vela Link) */
const holdDrag = (el, list, onDrop, onTap) => {
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('.ib')) return;
    const sx = e.clientX, sy = e.clientY; let dragging = false, moved = false, ph = null, offY = 0;
    const t = setTimeout(() => {
      if (moved) return; dragging = true; try { el.setPointerCapture(e.pointerId); } catch { }
      const r = el.getBoundingClientRect(); offY = sy - r.top;
      ph = document.createElement('div'); ph.className = 'ph'; ph.style.height = r.height + 'px'; el.after(ph);
      Object.assign(el.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', zIndex: 40, pointerEvents: 'none' }); el.classList.add('lift');
      if (navigator.vibrate) try { navigator.vibrate(8); } catch { }
    }, 280);
    const mv = (ev) => {
      if (!dragging) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) moved = true; return; }
      ev.preventDefault(); el.style.top = (ev.clientY - offY) + 'px';
      const sibs = [...list.children].filter(c => c !== el && c !== ph && !c.classList.contains('fixed'));
      let before = null; for (const c of sibs) { const r = c.getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { before = c; break; } }
      if (before) list.insertBefore(ph, before); else list.appendChild(ph);
      const pr = list.closest('.pane, .col'), r = pr.getBoundingClientRect(); if (ev.clientY < r.top + 30) pr.scrollTop -= 8; else if (ev.clientY > r.bottom - 30) pr.scrollTop += 8;
    };
    const up = (ev) => {
      clearTimeout(t); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (dragging) {
        ph.replaceWith(el); el.removeAttribute('style'); el.classList.remove('lift');
        onDrop([...list.children].filter(c => c.dataset.k).map(c => c.dataset.k));
      } else if (!moved && ev.type === 'pointerup') onTap && onTap(ev);
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
};
$('#p-brushes').addEventListener('touchmove', (e) => { if (document.querySelector('.lift')) e.preventDefault(); }, { passive: false });

const ICON = {
  star: (on) => `<svg class="i" viewBox="0 0 24 24" style="width:18px;height:18px${on ? ';fill:#f7c948;stroke:#f7c948' : ''}"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
  pin: (on) => `<svg class="i" viewBox="0 0 24 24" style="width:18px;height:18px${on ? ';fill:#d12f86;stroke:#d12f86' : ''}"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7"/></svg>`,
  more: `<svg class="i" viewBox="0 0 24 24" style="width:20px;height:20px"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>`,
  swoosh: `<svg viewBox="0 0 24 24" style="width:22px;height:22px;flex:none"><path d="M3 20c6-1 7-6 10-10s6-6 8-7c-1 4-3 8-7 11s-7 5-11 6z" fill="currentColor"/></svg>`,
};

const renderBrushes = () => {
  ensureSets();
  const p = $('#p-brushes'), L = V.lib, cur = V.toolBrush[slotOf(paintTool())], keep = p.querySelector('.col.brs')?.scrollTop || 0, keepS = p.querySelector('.col.sets')?.scrollTop || 0;
  const sets = orderedSets(), sel = L.cur === 'fav' ? { id: 'fav', name: 'Favorites', ids: L.favs, virtual: true } : setById(L.cur);
  const pins = L.pins.map(id => V.brushById(id)).filter(Boolean);
  p.innerHTML = `<div class="row" style="align-items:center"><button class="btn pri" id="bImp">Import brushes</button><button class="btn" id="bImg">From image</button><span style="flex:1"></span><button class="btn" id="bSort" title="Sort titles">Sort</button></div>
  ${pins.length ? `<div class="bcat">Pinned</div><div class="pinbar">${pins.map(b => `<button class="pchip${b.id === cur ? ' on' : ''}" data-pb="${esc(b.id)}" title="${esc(b.name)}"><canvas width="120" height="30"></canvas><span>${esc(b.name)}</span></button>`).join('')}</div>` : ''}
  <p class="hint">Picking for <b>${paintTool() === 'brush' ? 'Paint' : paintTool() === 'eraser' ? 'Eraser' : 'Smudge'}</b> · press and hold to drag into order</p>
  <div class="lib">
   <div class="col sets"><div class="slist">
    <button class="set fixed newset" id="bNewSet">+ New title</button>
    ${L.favs.length ? `<div class="set fixed${L.cur === 'fav' ? ' on' : ''}" data-fav="1">${ICON.star(true)}<span class="nm">Favorites</span></div>` : ''}
    ${sets.map(s => `<div class="set${s.id === L.cur ? ' on' : ''}" data-k="${esc(s.id)}">${ICON.swoosh}<span class="nm">${esc(s.name)}</span>${s.pinned ? `<span class="pinmark">${ICON.pin(true)}</span>` : ''}${s.id === L.cur ? `<button class="ib" data-sm="${esc(s.id)}" title="Title options">${ICON.more}</button>` : ''}</div>`).join('')}
   </div></div>
   <div class="col brs"><div class="blist2">
    <button class="set fixed newset" id="bNewBrush">+ New brush (Brush Studio)</button>
    ${sel ? sel.ids.map(id => V.brushById(id)).filter(Boolean).map(b => `<div class="bitem2${b.id === cur ? ' on' : ''}" data-k="${esc(b.id)}"><div class="bh"><span class="bn">${esc(b.name)}</span>${L.favs.includes(b.id) ? `<span class="mk">${ICON.star(true)}</span>` : ''}${L.pins.includes(b.id) ? `<span class="mk">${ICON.pin(true)}</span>` : ''}<button class="ib" data-bm="${esc(b.id)}" title="Brush options">${ICON.more}</button></div><canvas width="360" height="44"></canvas></div>`).join('') : ''}
    ${sel && !sel.ids.length ? `<p class="hint" style="padding:10px">${sel.virtual ? 'Star a brush to add it here.' : 'This title is empty. Import brushes, or use a brush\'s ⋯ menu → Move to… to add one.'}</p>` : ''}
   </div></div>
  </div>`;
  const setsCol = p.querySelector('.col.sets'), brsCol = p.querySelector('.col.brs'); setsCol.scrollTop = keepS; brsCol.scrollTop = keep;
  $$('.pchip', p).forEach(el => { const b = V.brushById(el.dataset.pb); V.brushPreview(b, el.querySelector('canvas')); el.onclick = () => pickBrush(b.id); });
  // titles
  const slist = p.querySelector('.slist');
  $$('.set[data-k]', p).forEach(el => {
    const s = setById(el.dataset.k);
    holdDrag(el, slist, (order) => { const by = Object.fromEntries(V.lib.sets.map(x => [x.id, x])); V.lib.sets = order.map(k => by[k]).filter(Boolean); /* dragging a title across the pinned group pins or unpins it */ const idx = order.indexOf(s.id), above = order.slice(0, idx).map(k => by[k]), below = order.slice(idx + 1).map(k => by[k]); if (s.pinned && above.some(x => !x.pinned)) s.pinned = false; else if (!s.pinned && below.some(x => x.pinned)) s.pinned = true; renderBrushes(); persistSoon(); }, () => { V.lib.cur = s.id; renderBrushes(); persistSoon(); });
    el.ondblclick = () => renameSet(s);
    el.oncontextmenu = (e) => { e.preventDefault(); setMenu(s, el); };
  });
  const fav = p.querySelector('[data-fav]'); if (fav) fav.onclick = () => { V.lib.cur = 'fav'; renderBrushes(); persistSoon(); };
  $$('[data-sm]', p).forEach(b => b.onclick = (e) => { e.stopPropagation(); setMenu(setById(b.dataset.sm), b); });
  $('#bNewSet').onclick = () => ask('New title', 'Untitled Set', (name) => { const s = { id: newSetId(), name, pinned: false, ids: [] }; const firstUnpinned = V.lib.sets.findIndex(x => !x.pinned); V.lib.sets.splice(firstUnpinned < 0 ? V.lib.sets.length : firstUnpinned, 0, s); V.lib.cur = s.id; renderBrushes(); persistSoon(); });
  // brushes
  const blist = p.querySelector('.blist2');
  $$('.bitem2', p).forEach(el => {
    const b = V.brushById(el.dataset.k); V.brushPreview(b, el.querySelector('canvas'));
    holdDrag(el, blist, (order) => { if (sel.virtual) V.lib.favs = order; else sel.ids = order; renderBrushes(); persistSoon(); }, () => pickBrush(b.id));
    el.ondblclick = () => showTab('bset');
    el.oncontextmenu = (e) => { e.preventDefault(); brushMenu(b, el); };
  });
  $$('[data-bm]', p).forEach(bt => bt.onclick = (e) => { e.stopPropagation(); brushMenu(V.brushById(bt.dataset.bm), bt); });
  $('#bImp').onclick = () => pickFiles('.brush,.brushset', true);
  $('#bImg').onclick = () => pickFiles('image/*', false, 'brushimg');
  $('#bNewBrush').onclick = () => V.openStudio();
  $('#bSort').onclick = (e) => popMenu(e.currentTarget, [
    ['Reverse order (bottom to top)', () => { const pin = V.lib.sets.filter(s => s.pinned).reverse(), rest = V.lib.sets.filter(s => !s.pinned).reverse(); V.lib.sets = pin.concat(rest); renderBrushes(); persistSoon(); }],
    ['Sort titles A → Z', () => sortSets(1)], ['Sort titles Z → A', () => sortSets(-1)],
    '-', ['Sort brushes in this title A → Z', () => { if (sel && !sel.virtual) { sel.ids.sort((a, c) => V.brushById(a).name.localeCompare(V.brushById(c).name, undefined, { numeric: true })); renderBrushes(); persistSoon(); } }],
  ]);
  renderCtx();
};
const sortSets = (dir) => { const cmp = (a, b) => dir * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); V.lib.sets = V.lib.sets.filter(s => s.pinned).sort(cmp).concat(V.lib.sets.filter(s => !s.pinned).sort(cmp)); renderBrushes(); persistSoon(); };
const renameSet = (s) => ask('Rename title', s.name, (v) => { s.name = v; renderBrushes(); persistSoon(); });
const setMenu = (s, anchor) => popMenu(anchor, [
  ['Rename', () => renameSet(s)],
  [s.pinned ? 'Unpin title' : 'Pin title to top', () => { s.pinned = !s.pinned; renderBrushes(); persistSoon(); }],
  ['Move up', () => moveSet(s, -1)], ['Move down', () => moveSet(s, 1)],
  ['Duplicate title', () => { const ids = s.ids.map(id => dupBrush(V.brushById(id), true).id); const n = { id: newSetId(), name: s.name + ' copy', pinned: false, ids }; V.lib.sets.splice(V.lib.sets.indexOf(s) + 1, 0, n); V.lib.cur = n.id; renderBrushes(); persistSoon(); }],
  '-',
  ['Delete title', () => deleteSet(s), true],
]);
const moveSet = (s, d) => { const o = orderedSets(), i = o.indexOf(s), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; if (o[i].pinned !== o[j].pinned) { const t = o[i].pinned; o[i].pinned = o[j].pinned; o[j].pinned = t; } V.lib.sets = o; renderBrushes(); persistSoon(); };
const deleteSet = (s) => {
  const own = s.ids.map(id => V.brushById(id)).filter(b => b && b.imported), builtin = s.ids.length - own.length;
  confirmDlg('Delete “' + s.name + '”?', own.length ? `This deletes the title and its ${own.length} imported or custom brush${own.length > 1 ? 'es' : ''}. ${builtin ? `Its ${builtin} built-in brush${builtin > 1 ? 'es move' : ' moves'} to “Vela brushes”.` : ''} This can't be undone.` : `${builtin ? `Its built-in brushes move to “Vela brushes”.` : 'The title is empty.'}`, 'Delete', () => {
    const rm = new Set(own.map(b => b.id));
    V.brushes = V.brushes.filter(b => !rm.has(b.id));
    const left = s.ids.filter(id => !rm.has(id));
    V.lib.sets = V.lib.sets.filter(x => x !== s);
    if (left.length) { let d = V.lib.sets.find(x => x.name === 'Vela brushes'); if (!d) { d = { id: newSetId(), name: 'Vela brushes', pinned: false, ids: [] }; V.lib.sets.push(d); } d.ids.push(...left); }
    fixToolBrushes(); V.lib.cur = null; renderBrushes(); renderBset(); syncSliders(); persistSoon();
  });
};
const fixToolBrushes = () => { for (const k in V.toolBrush) if (!V.brushes.some(b => b.id === V.toolBrush[k])) V.toolBrush[k] = (V.brushes[0] || V.BUILTIN[0]).id; };
const dupBrush = (b, quiet) => {
  const n = Object.assign(JSON.parse(JSON.stringify(ser(b))), { id: 'c_' + Math.random().toString(36).slice(2, 9), name: quiet ? b.name : b.name + ' copy', imported: true });
  n._shapeImg = b._shapeImg; n._grainImg = b._grainImg; V.brushes.push(n);
  if (!quiet) { const s = setOfBrush(b.id) || setById(V.lib.cur); if (s) s.ids.splice(s.ids.indexOf(b.id) + 1, 0, n.id); }
  return n;
};
const brushMenu = (b, anchor) => {
  const L = V.lib, fav = L.favs.includes(b.id), pin = L.pins.includes(b.id);
  popMenu(anchor, [
    ['Rename', () => ask('Rename brush', b.name, (v) => { b.name = v; renderBrushes(); renderBset(); persistSoon(); })],
    [fav ? 'Remove from favorites' : 'Add to favorites', () => { L.favs = fav ? L.favs.filter(x => x !== b.id) : L.favs.concat(b.id); renderBrushes(); persistSoon(); }],
    [pin ? 'Unpin' : 'Pin to the top', () => { L.pins = pin ? L.pins.filter(x => x !== b.id) : L.pins.concat(b.id); renderBrushes(); persistSoon(); }],
    ['Edit in Brush Studio', () => V.openStudio(b)],
    ['Quick settings', () => { pickBrush(b.id); showTab('bset'); }],
    ['Duplicate', () => { const n = dupBrush(b); pickBrush(n.id); }],
    ['Move to…', () => moveDlg(b)],
    ...(b.imported ? ['-', ['Delete brush', () => confirmDlg('Delete “' + b.name + '”?', 'This removes the brush from Vela. It can\'t be undone.', 'Delete', () => { V.brushes = V.brushes.filter(x => x !== b); fixToolBrushes(); renderBrushes(); renderBset(); syncSliders(); persistSoon(); }), true]] : []),
  ]);
};
const moveDlg = (b) => V.modal(`<h2>Move “${esc(b.name)}” to…</h2><div class="presets" style="grid-template-columns:1fr">${orderedSets().map(s => `<button class="btn" data-to="${esc(s.id)}"${setOfBrush(b.id) === s ? ' disabled' : ''}>${esc(s.name)}</button>`).join('')}</div><div class="acts"><button class="btn" data-x>Cancel</button></div>`, m => {
  $('[data-x]', m).onclick = V.closeModal;
  $$('[data-to]', m).forEach(bt => bt.onclick = () => { const from = setOfBrush(b.id), to = setById(bt.dataset.to); if (from) from.ids = from.ids.filter(x => x !== b.id); to.ids.push(b.id); V.closeModal(); V.lib.cur = to.id; renderBrushes(); persistSoon(); });
});
V.addBrushes = (list) => {
  for (const b of list) V.brushes.push(b);
  const name = list[0].cat || 'Imported'; let s = V.lib.sets.find(x => x.name === name);
  if (!s) { s = { id: newSetId(), name, pinned: false, ids: [] }; const i = V.lib.sets.findIndex(x => !x.pinned); V.lib.sets.splice(i < 0 ? V.lib.sets.length : i, 0, s); }
  for (const b of list) if (!s.ids.includes(b.id)) s.ids.push(b.id);
  V.lib.cur = s.id; V.toolBrush[slotOf(paintTool())] = list[0].id;
  renderBrushes(); renderBset(); syncSliders(); persistSoon(); showTab('brushes'); V.hud(`Imported ${list.length} brush${list.length > 1 ? 'es' : ''}`);
};

/* brush settings */
const BF = [
  ['size', 'Size', 1, 1000, 1], ['opacity', 'Opacity', 0, 1, .01], ['flow', 'Flow', .01, 1, .01], ['spacing', 'Spacing', .01, 3, .01], ['streamline', 'StreamLine', 0, .95, .01], ['taper', 'Start taper', 0, 1, .01], ['taperEnd', 'End taper', 0, 1, .01], ['taperSize', 'Taper thinness', 0, 1, .01],
  ['pSize', 'Pressure → size', 0, 1, .01], ['pOpac', 'Pressure → opacity', 0, 1, .01], ['minSize', 'Minimum size', 0, 1, .01],
  ['jitter', 'Scatter', 0, 3, .01], ['sizeJitter', 'Size jitter', 0, 1, .01], ['opacJitter', 'Opacity jitter', 0, 1, .01], ['hueJitter', 'Hue jitter', 0, 1, .01], ['falloff', 'Fall off', 0, 1, .01], ['count', 'Stamps per dab', 1, 16, 1],
  ['tiltSize', 'Tilt → size', 0, 1, .01], ['tiltOpac', 'Tilt → opacity', 0, 1, .01],
  ['stabilize', 'Stabilization', 0, 1, .01], ['motionFilter', 'Motion filtering', 0, 1, .01], ['motionExpr', 'Expression', 0, 1, .01],
  ['rotation', 'Angle', 0, 360, 1], ['rotJitter', 'Angle jitter', 0, 1, .01], ['roundness', 'Roundness', .05, 1, .01], ['hardness', 'Hardness', 0, 1, .01], ['smudge', 'Smudge strength', 0, 1, .01],
];
const renderBset = () => {
  const p = $('#p-bset'), b = V.curBrush();
  const fmt = (k, v) => k === 'size' || k === 'count' || k === 'rotation' ? Math.round(v) : (+v).toFixed(2);
  p.innerHTML = `<div class="row"><button class="btn pri" id="bsStudio">Open in Brush Studio</button><button class="btn" id="bsNew">+ New brush</button></div><div class="hexrow" style="margin-bottom:8px"><input id="bsName" value="${esc(b.name)}" aria-label="Brush name"></div><canvas id="bsPrev" width="560" height="80" style="width:100%;height:70px;border-radius:10px;background:#0d080f"></canvas>` +
    BF.filter(([k]) => k !== 'hardness' || (b.shape?.kind || 'round') === 'round').map(([k, l, a, z, s]) => `<label class="field"><span>${l}</span><input type="range" data-k="${k}" min="${a}" max="${z}" step="${s}" value="${b[k]}"><output>${fmt(k, b[k])}</output></label>`).join('') +
    `<label class="field"><span>Angle mode</span><select data-k="rotMode"><option value="fixed">Fixed</option><option value="follow">Follow stroke</option><option value="random">Random</option><option value="azimuth">Pencil angle</option></select></label>` +
    (b.grain ? `<div class="bcat">Grain</div><label class="field"><span>Grain scale</span><input type="range" data-g="scale" min=".1" max="4" step=".05" value="${b.grain.scale || 1}"><output>${(+(b.grain.scale || 1)).toFixed(2)}</output></label><label class="field"><span>Grain depth</span><input type="range" data-g="depth" min="0" max="1" step=".01" value="${b.grain.depth ?? 1}"><output>${(+(b.grain.depth ?? 1)).toFixed(2)}</output></label>` : '') +
    `<div class="row" style="margin-top:8px"><button class="btn" id="bsShape">Shape from image…</button><button class="btn" id="bsGrain">Grain from image…</button>${b.grain ? '<button class="btn" id="bsNoGrain">Remove grain</button>' : ''}</div>
    <label class="field"><span>Stamp mode</span><input type="checkbox" id="bsStamp" ${b.stamp ? 'checked' : ''}><span></span></label>
    <p style="font-size:12px;color:var(--mute);margin:-2px 0 8px">Stamp mode places one image per tap. Hold and drag to position it before you let go.</p>
    <div class="bcat">Pen</div><label class="field"><span>Pressure curve</span><input type="range" id="pg" min=".3" max="3" step=".05" value="${V.pressureGamma}"><output>${V.pressureGamma.toFixed(2)}</output></label>
    <div class="bcat">Smoothing for all brushes</div>
    <label class="field"><span>Stabilization</span><input type="range" data-sm="stabilize" min="0" max="1" step=".01" value="${V.smooth.stabilize}"><output>${V.smooth.stabilize.toFixed(2)}</output></label>
    <label class="field"><span>Motion filtering</span><input type="range" data-sm="motion" min="0" max="1" step=".01" value="${V.smooth.motion}"><output>${V.smooth.motion.toFixed(2)}</output></label>
    <label class="field"><span>Expression</span><input type="range" data-sm="expr" min="0" max="1" step=".01" value="${V.smooth.expr}"><output>${V.smooth.expr.toFixed(2)}</output></label>
    <p style="font-size:12px;color:var(--mute);margin:2px 0 8px">The stronger of these and the brush's own values is used. Expression lets quick flicks through motion filtering.</p>
    <div class="bcat">Apple Pencil &amp; touch</div>
    <label class="field"><span>Pencil-only drawing</span><input type="checkbox" id="pOnly" ${V.prefs.pencilOnly ? 'checked' : ''}><span></span></label>
    <label class="field"><span>Touch and hold to pick color</span><input type="checkbox" id="tHoldPick" ${V.prefs.touchHold ? 'checked' : ''}><span></span></label>
    <p style="font-size:12px;color:var(--mute);margin:2px 0 8px">With Pencil-only on, fingers never draw: one finger pans, two fingers pinch to zoom and rotate, a two-finger tap undoes and a three-finger tap redoes. Your palm is ignored while the Pencil draws.</p>
    <div class="bcat">Canvas</div>
    <label class="field"><span>Hold right-click to pan</span><input type="checkbox" id="rpan" ${V.prefs.rightPan ? 'checked' : ''}><span></span></label>
    ${b.imported ? '' : '<div class="row"><button class="btn" id="bsReset">Reset to default</button></div>'}`;
  const prev = () => V.brushPreview(b, $('#bsPrev'));
  prev();
  $('[data-k=rotMode]', p).value = b.rotMode;
  $$('input[data-k],select[data-k]', p).forEach(inp => inp.oninput = () => { const k = inp.dataset.k; b[k] = inp.tagName === 'SELECT' ? inp.value : +inp.value; if (inp.nextElementSibling) inp.nextElementSibling.textContent = fmt(k, b[k]); if (k === 'hardness' || k === 'roundness') V.invalidateBrush(b); prev(); syncSliders(); persistSoon(); });
  $$('input[data-g]', p).forEach(inp => inp.oninput = () => { b.grain[inp.dataset.g] = +inp.value; inp.nextElementSibling.textContent = (+inp.value).toFixed(2); V.invalidateBrush(b); prev(); persistSoon(); });
  $('#bsName').onchange = (e) => { b.name = e.target.value || b.name; renderBrushes(); persistSoon(); };
  $$('input[data-sm]', p).forEach(inp => inp.oninput = () => { V.smooth[inp.dataset.sm] = +inp.value; inp.nextElementSibling.textContent = (+inp.value).toFixed(2); persistSoon(); });
  $('#rpan').onchange = (e) => { V.prefs.rightPan = e.target.checked; persistSoon(); };
  $('#pOnly').onchange = (e) => { V.prefs.pencilOnly = e.target.checked; V.prefs.pencilAsked = true; persistSoon(); };
  $('#tHoldPick').onchange = (e) => { V.prefs.touchHold = e.target.checked; persistSoon(); };
  $('#pg').oninput = (e) => { V.pressureGamma = +e.target.value; e.target.nextElementSibling.textContent = V.pressureGamma.toFixed(2); persistSoon(); };
  $('#bsStamp').onchange = (e) => { b.stamp = e.target.checked; prev(); renderBrushes(); persistSoon(); };
  $('#bsStudio').onclick = () => V.openStudio(b); $('#bsNew').onclick = () => V.openStudio();
  $('#bsShape').onclick = () => pickFiles('image/*', false, 'shape');
  $('#bsGrain').onclick = () => pickFiles('image/*', false, 'grain');
  $('#bsNoGrain') && ($('#bsNoGrain').onclick = () => { b.grain = null; V.invalidateBrush(b); renderBset(); persistSoon(); });
  $('#bsReset') && ($('#bsReset').onclick = () => { const base = V.BUILTIN.find(x => x.id === b.id); for (const k in b) if (k[0] !== '_') delete b[k]; Object.assign(b, JSON.parse(JSON.stringify(base))); V.invalidateBrush(b); renderBset(); renderBrushes(); syncSliders(); persistSoon(); });
};

/* ---------- side sliders ---------- */
const vs = (el, get, set, label) => {
  const upd = () => { const v = get(); el.querySelector('.fill').style.height = (v * 100) + '%'; el.querySelector('.knob').style.bottom = `calc(${v * 100}% - 6px)`; label(); };
  const go = (e) => { const r = el.getBoundingClientRect(); set(clamp(1 - (e.clientY - r.top) / r.height, 0, 1)); upd(); };
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); go(e); el.onpointermove = go; });
  el.addEventListener('pointerup', () => { el.onpointermove = null; persistSoon(); renderCtx(); });
  return upd;
};
const updSize = vs($('#sSize'), () => Math.sqrt(Math.min(1, (V.curBrush().size - 1) / 999)), (v) => { V.curBrush().size = Math.max(1, Math.round(1 + 999 * v * v)); V.req(); }, () => { $('#lSize').textContent = Math.round(V.curBrush().size); });
const updOpac = vs($('#sOpac'), () => V.curBrush().opacity, (v) => { V.curBrush().opacity = Math.max(.01, v); }, () => { $('#lOpac').textContent = Math.round(V.curBrush().opacity * 100) + '%'; });
const syncSliders = () => { updSize(); updOpac(); };

/* ---------- tabs & tool rail ---------- */
const showTab = (t) => { $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); $$('.pane').forEach(p => p.classList.toggle('hide', p.id !== 'p-' + t)); $('#side').classList.remove('closed'); if (t === 'bset') renderBset(); if (t === 'color') drawPicker(); };
$$('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
$('#bSide').onclick = () => $('#side').classList.toggle('closed');
$$('#rail [data-tool]').forEach(b => b.onclick = () => { if (V.tool === b.dataset.tool && ['brush', 'eraser', 'smudge'].includes(V.tool)) showTab('brushes'); V.setTool(b.dataset.tool); });
V.on('pen', () => { if (V.tool === 'pen') renderCtx(); });
$('#b3d').onclick = () => V.open3D();
V.on('tool', () => { $$('#rail [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === V.tool)); syncSliders(); renderCtx(); if (['brush', 'eraser', 'smudge'].includes(V.tool)) { renderBrushes(); if (!$('#p-bset').classList.contains('hide')) renderBset(); } });

/* ---------- context bar ---------- */
const seg = (name, val, opts) => `<span class="seg" data-seg="${name}">` + opts.map(([v, l]) => `<button data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('') + '</span>';
const renderCtx = () => {
  const c = $('#ctx'), t = V.tool, o = V.opts; let h = '';
  if (['brush', 'eraser', 'smudge'].includes(t)) {
    const b = V.curBrush();
    const pinned = V.lib.pins.map(id => V.brushById(id)).filter(x => x && x.id !== b.id);
    h = `<button class="tb" data-a="brushes">${esc(b.name)} ▾</button>${pinned.length ? `<span class="pins">${pinned.map(x => `<button data-pin="${esc(x.id)}" title="Pinned brush">${esc(x.name)}</button>`).join('')}</span>` : ''}<label>Size <b>${Math.round(b.size)}px</b></label><label>Opacity <b>${Math.round(b.opacity * 100)}%</b></label>
    <label>StreamLine <input type="range" data-bk="streamline" min="0" max=".95" step=".01" value="${b.streamline}"></label>
    <label>Symmetry ${seg('sym', V.sym.mode, [['off', 'Off'], ['v', '↔'], ['h', '↕'], ['quad', 'Quad'], ['radial', 'Radial'], ['kaleido', 'Kaleido']])}</label>
    ${V.sym.mode === 'radial' || V.sym.mode === 'kaleido' ? `<label>Spokes <input type="range" data-o="symN" min="2" max="16" step="1" value="${V.sym.n}"><b>${V.sym.n}</b></label>` : ''}
    ${V.sym.mode !== 'off' ? '<button class="tb" data-a="symCenter">Center on canvas</button>' : ''}
    <label><input type="checkbox" data-c="quickShape" ${o.quickShape ? 'checked' : ''}> QuickShape (hold at end of stroke)</label>`;
  } else if (['lasso', 'rect', 'ellipse', 'wand'].includes(t)) {
    h = `${seg('selMode', V.selMode, [['replace', 'New'], ['add', 'Add'], ['subtract', 'Subtract']])}
    ${t === 'wand' ? `<label>Tolerance <input type="range" data-o="wandTol" min="0" max="100" value="${o.wandTol}"><b>${o.wandTol}%</b></label><label><input type="checkbox" data-c="sampleAll" ${o.sampleAll ? 'checked' : ''}> Sample all layers</label>` : ''}
    ${t === 'lasso' ? '<span>Drag for freehand · click points for polygon</span>' : ''}
    <button class="tb" data-a="selAll">All</button><button class="tb" data-a="invert">Invert</button><button class="tb" data-a="feather">Feather</button><button class="tb" data-a="deselect">Clear</button>
    <button class="tb" data-a="copyPaste">Copy &amp; paste</button><button class="tb" data-a="cutPaste">Cut to layer</button><button class="tb" data-a="fillSel">Fill</button><button class="tb" data-a="eraseSel">Erase</button><button class="tb pri" data-a="xform">Transform</button>`;
  } else if (t === 'lassofill') h = '<span>Draw a shape to fill it with your color · hold <b>Alt</b> while closing to erase instead · click points for straight edges</span>';
  else if (t === 'fill') h = `<label>Threshold <input type="range" data-o="fillTol" min="0" max="100" value="${o.fillTol}"><b>${o.fillTol}%</b></label>${seg('fillSample', o.fillSample, [['layer', 'This layer'], ['all', 'All layers']])}<button class="tb" data-a="fillLayer">Fill whole layer</button>`;
  else if (t === 'gradient') h = `${seg('gradType', o.gradType, [['linear', 'Linear'], ['radial', 'Radial']])}${seg('gradTo', o.gradTo, [['clear', 'Color → clear'], ['two', 'Color → secondary']])}<span>Secondary</span><input type="color" id="c2" value="${V.color2}">`;
  else if (t === 'shape') h = `${seg('shape', o.shape, [['line', 'Line'], ['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['poly', 'Polygon'], ['star', 'Star']])}${['poly', 'star'].includes(o.shape) ? `<label>Points <input type="range" data-o="shapeSides" min="3" max="16" value="${o.shapeSides}"><b>${o.shapeSides}</b></label>` : ''}<label><input type="checkbox" data-c="shapeFill" ${o.shapeFill ? 'checked' : ''}> Fill</label><span>Outlined with your current brush · Shift constrains</span>`;
  else if (t === 'move') { const m = V.float ? V.float.mode : (V.xformMode || 'uniform'); h = '<span>' + ({ uniform: 'Drag inside to move · corners scale evenly (Shift stretches) · green dot or outside to rotate', freeform: 'Corners stretch freely (Shift keeps proportions) · drag inside to move · green dot or outside to rotate', distort: 'Drag any corner anywhere for perspective · drag inside to move it all', warp: 'Drag anywhere inside to bend the image like fabric · corners pin the edges · drag outside to move', mesh: 'Drag any of the 16 mesh points for precise control · drag between them to warp' })[m] + ' · arrow keys nudge · Enter applies</span>'; }
  else if (t === 'pen') { const pn = V.tools.pen, has = pn.nodes.length > 1; h = `${seg('penMode', o.penMode, [['fill', 'Fill'], ['line', 'Outline'], ['both', 'Both']])}<span>${pn.closed ? 'Closed: drag points or handles to adjust' : pn.nodes.length ? 'Tap the first point to close · double-tap to finish an open line' : 'Tap for corners · drag for curves'}</span>
    <button class="tb pri" data-a="penApply" ${has ? '' : 'disabled'}>Apply</button><button class="tb" data-a="penSel" ${pn.closed ? '' : 'disabled'}>Make selection</button><button class="tb" data-a="penExtrude" ${pn.closed ? '' : 'disabled'} title="Pull the flat shape out into 3D">3D: Extrude</button><button class="tb" data-a="penSpin" ${has ? '' : 'disabled'} title="Spin the outline around its left edge, like a vase on a wheel">3D: Spin</button><button class="tb" data-a="penClear" ${pn.nodes.length ? '' : 'disabled'}>Clear</button>`; }
  else if (t === 'text') h = '<span>Click on the canvas to place text on a new layer</span>';
  else if (t === 'eyedrop') h = '<span>Click or drag to pick a color · hold <b>Alt</b> with any paint tool for a quick pick</span>';
  else if (t === 'hand') h = '<span>Drag to pan · hold right-click to pan with any tool · scroll to zoom · Alt+scroll rotates · two fingers pinch, rotate · two-finger tap undo, three-finger tap redo</span>';
  c.innerHTML = h;
  $$('[data-seg]', c).forEach(s => s.onclick = (e) => { const v = e.target.dataset.v; if (!v) return; const n = s.dataset.seg; if (n === 'sym') V.sym.mode = v; else if (n === 'selMode') V.selMode = v; else V.opts[n] = v; renderCtx(); V.req(); });
  $$('[data-o]', c).forEach(i => i.oninput = () => { const k = i.dataset.o; if (k === 'symN') V.sym.n = +i.value; else V.opts[k] = +i.value; const b = i.nextElementSibling; if (b) b.textContent = i.value + (k.endsWith('Tol') ? '%' : ''); V.req(); });
  $$('[data-c]', c).forEach(i => i.onchange = () => { V.opts[i.dataset.c] = i.checked; });
  $$('[data-bk]', c).forEach(i => i.oninput = () => { V.curBrush()[i.dataset.bk] = +i.value; persistSoon(); });
  $$('[data-a]', c).forEach(b => b.onclick = () => ACT[b.dataset.a]());
  $$('[data-pin]', c).forEach(b => b.onclick = () => pickBrush(b.dataset.pin));
  const c2 = $('#c2'); if (c2) c2.oninput = () => { V.color2 = c2.value; };
};

/* ---------- actions ---------- */
const needSel = () => { if (!V.sel.mask) { V.hud('Make a selection first'); return false; } return true; };
const pixelEdit = (label, fn) => { if (!V.canPaint()) return; const l = V.layer(), snap = V.snap(l); fn(l, cx(l.c)); V.commitPix(l, snap, null, label); V.changed(); };
const selToCanvas = (l) => { const c = mk(V.doc.w, V.doc.h); cx(c).drawImage(V.masked(l.c), 0, 0); return c; };
V.pasteCanvas = (c, name) => pasteCanvas(c, name);
const pasteCanvas = (c, name) => { V.structOp('paste', () => { const f = V.frame(), n = V.newLayer(name || 'Pasted', c); f.layers.splice(f.li + 1, 0, n); f.li++; }); V.setTool('move'); };
const ACT = V.ACT = {
  brushes: () => showTab('brushes'),
  symCenter: () => { V.sym.cx = null; V.sym.cy = null; V.req(); },
  selAll: () => V.selectAll(), deselect: () => V.deselect(), invert: () => V.invertSel(),
  feather: () => { if (!needSel()) return; V.modal(`<h2>Feather selection</h2><label class="field"><span>Radius</span><input type="range" id="fr" min="1" max="100" value="12"><output>12</output></label><div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Feather</button></div>`, m => { const r = $('#fr', m); r.oninput = () => r.nextElementSibling.textContent = r.value; $('[data-x]', m).onclick = V.closeModal; $('[data-ok]', m).onclick = () => { V.closeModal(); V.featherSel(+r.value); }; }); },
  copy: () => { const l = V.layer(); V.clip = selToCanvas(l); V.hud('Copied'); },
  cut: () => { if (!needSel()) return; ACT.copy(); ACT.eraseSel(); },
  paste: () => { if (V.clip) pasteCanvas(V.clip); else V.hud('Nothing copied yet'); },
  penApply: () => V.tools.pen.apply(), penSel: () => V.tools.pen.toSelection(), penClear: () => V.tools.pen.cancel(),
  penExtrude: () => V.tools.pen.to3D('extrude'), penSpin: () => V.tools.pen.to3D('spin'),
  copyPaste: () => { if (!needSel()) return; pasteCanvas(selToCanvas(V.layer()), 'Copied'); },
  cutPaste: () => { if (!needSel() || !V.canPaint()) return; const c = selToCanvas(V.layer()); ACT.eraseSel(); pasteCanvas(c, 'Cut'); },
  fillSel: () => pixelEdit('fill', (l, g) => { const t = mk(V.doc.w, V.doc.h), tg = cx(t); tg.fillStyle = V.color; tg.fillRect(0, 0, t.width, t.height); g.globalAlpha = V.colorA; g.globalCompositeOperation = l.alphaLock ? 'source-atop' : 'source-over'; g.drawImage(V.masked(t), 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }),
  fillLayer: () => ACT.fillSel(),
  eraseSel: () => pixelEdit('erase', (l, g) => { if (V.sel.mask) { g.globalCompositeOperation = 'destination-out'; g.drawImage(V.sel.mask, 0, 0); g.globalCompositeOperation = 'source-over'; } else g.clearRect(0, 0, l.c.width, l.c.height); }),
  xform: () => V.setTool('move'),
  flipLayerH: () => pixelEdit('flip', (l, g) => { const s = V.snap(l); g.clearRect(0, 0, l.c.width, l.c.height); g.save(); g.translate(l.c.width, 0); g.scale(-1, 1); g.drawImage(s, 0, 0); g.restore(); }),
  flipLayerV: () => pixelEdit('flip', (l, g) => { const s = V.snap(l); g.clearRect(0, 0, l.c.width, l.c.height); g.save(); g.translate(0, l.c.height); g.scale(1, -1); g.drawImage(s, 0, 0); g.restore(); }),
  flipCanvasH: () => flipAll(true), flipCanvasV: () => flipAll(false),
  undo: () => V.undo(), redo: () => V.redo(),
};
const flipAll = (h) => {
  const ls = V.layers().slice(), befores = ls.map(l => cx(l.c).getImageData(0, 0, l.c.width, l.c.height));
  for (const l of ls) { const s = V.snap(l), g = cx(l.c); g.clearRect(0, 0, l.c.width, l.c.height); g.save(); if (h) { g.translate(l.c.width, 0); g.scale(-1, 1); } else { g.translate(0, l.c.height); g.scale(1, -1); } g.drawImage(s, 0, 0); g.restore(); }
  const afters = ls.map(l => cx(l.c).getImageData(0, 0, l.c.width, l.c.height));
  V.pushOp(() => ls.forEach((l, i) => cx(l.c).putImageData(befores[i], 0, 0)), () => ls.forEach((l, i) => cx(l.c).putImageData(afters[i], 0, 0)), 'flip canvas'); V.changed();
};

/* ---------- layers ---------- */
const thumbFor = (src, c) => { const g = cx(c); g.clearRect(0, 0, c.width, c.height); const k = Math.min(c.width / src.width, c.height / src.height), w = src.width * k, h = src.height * k; g.drawImage(src, (c.width - w) / 2, (c.height - h) / 2, w, h); };
const renderLayers = () => {
  const p = $('#p-layers'), f = V.frame(), cur = V.layer(), d = V.doc;
  const rows = f.layers.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => `<div class="layer${i === f.li ? ' on' : ''}${l.clip ? ' clip' : ''}" data-i="${i}"><input type="checkbox" ${l.visible ? 'checked' : ''} title="Visible" aria-label="Visible"><canvas width="104" height="80"></canvas><div><div class="nm">${l.s3d ? '<b style="font-size:10px;background:var(--acc);color:#fff;border-radius:4px;padding:1px 4px;margin-right:4px">3D</b>' : ''}${esc(l.name)}</div><div class="md">${esc((V.BLENDS.find(b => b[0] === l.blend) || [, ''])[1])} · ${Math.round(l.opacity * 100)}%${l.alphaLock ? '<span class="tag">α</span>' : ''}${l.clip ? '<span class="tag">clip</span>' : ''}${l.locked ? '<span class="tag">lock</span>' : ''}</div></div></div>`).join('');
  p.innerHTML = `<div class="row"><button class="btn pri" data-l="add">+ Layer</button><button class="btn" data-l="dup">Duplicate</button><button class="btn" data-l="del">Delete</button><button class="btn" data-l="merge">Merge down</button></div>
  <div class="lprops"><label class="field"><span>Opacity</span><input type="range" id="lOp" min="0" max="100" value="${Math.round(cur.opacity * 100)}"><output>${Math.round(cur.opacity * 100)}</output></label>
  <label class="field"><span>Blend mode</span><select id="lBl">${V.BLENDS.map(([v, n]) => `<option value="${v}"${v === cur.blend ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
  <div class="row"><button class="btn${cur.alphaLock ? ' pri' : ''}" data-l="alpha">Alpha lock</button><button class="btn${cur.clip ? ' pri' : ''}" data-l="clip">Clipping mask</button><button class="btn${cur.locked ? ' pri' : ''}" data-l="lock">Lock</button></div>
  <div class="row"><button class="btn" data-l="up">Move up</button><button class="btn" data-l="down">Move down</button><button class="btn" data-l="rename">Rename</button><button class="btn" data-l="clear">Clear</button></div>
  ${cur.s3d ? '<div class="row"><button class="btn pri" data-l="edit3d" title="Reopen the 3D scene this layer came from: change the view, pose or lights, then update the layer">✎ Edit 3D scene</button></div>' : ''}</div>
  ${rows}
  <div class="layer" style="grid-template-columns:22px 52px 1fr"><input type="checkbox" id="bgVis" ${d.bgVisible ? 'checked' : ''} title="Show background"><input type="color" id="bgCol" value="${d.bg}" style="width:52px;height:40px;border:0;background:none;padding:0" aria-label="Background color"><div class="nm">Background color</div></div>`;
  $$('.layer[data-i]', p).forEach(el => {
    const i = +el.dataset.i, l = f.layers[i];
    thumbFor(l.c, el.querySelector('canvas'));
    el.onclick = (e) => { if (e.target.tagName === 'INPUT') return; if (V.float) V.applyFloat(); f.li = i; renderLayers(); };
    el.ondblclick = () => l.s3d && V.edit3DLayer ? V.edit3DLayer(l) : ACTL.rename();
    el.querySelector('input').onchange = (e) => { V.structOp('visibility', () => { l.visible = e.target.checked; }); };
  });
  $$('[data-l]', p).forEach(b => b.onclick = () => ACTL[b.dataset.l]());
  let opS = null; const op = $('#lOp');
  op.oninput = () => { if (!opS) opS = cur.opacity; cur.opacity = op.value / 100; op.nextElementSibling.textContent = op.value; V.req(); };
  op.onchange = () => { const from = opS, to = cur.opacity; opS = null; V.pushOp(() => { cur.opacity = from; }, () => { cur.opacity = to; }, 'opacity'); renderLayers(); };
  $('#lBl').onchange = (e) => V.structOp('blend mode', () => { cur.blend = e.target.value; });
  $('#bgVis').onchange = (e) => { d.bgVisible = e.target.checked; V.req(); };
  $('#bgCol').oninput = (e) => { d.bg = e.target.value; V.req(); };
};
const ACTL = {
  edit3d: () => { const l = V.layer(); if (l.s3d && V.edit3DLayer) V.edit3DLayer(l); },
  add: () => V.structOp('add layer', () => { const f = V.frame(); f.layers.splice(f.li + 1, 0, V.newLayer()); f.li++; }),
  dup: () => V.structOp('duplicate layer', () => { const f = V.frame(); f.layers.splice(f.li + 1, 0, V.cloneLayer(V.layer())); f.li++; }),
  del: () => { const f = V.frame(); if (f.layers.length < 2) { pixelEdit('clear', (l, g) => g.clearRect(0, 0, l.c.width, l.c.height)); return; } V.structOp('delete layer', () => { f.layers.splice(f.li, 1); f.li = Math.max(0, f.li - 1); }); },
  merge: () => {
    const f = V.frame(); if (f.li < 1) return V.hud('No layer below to merge into');
    const top = f.layers[f.li], below = f.layers[f.li - 1], before = cx(below.c).getImageData(0, 0, below.c.width, below.c.height);
    V.structOp('merge down', () => {
      const g = cx(below.c); let src = top.c;
      if (top.clip) { const t = mk(top.c.width, top.c.height), tg = cx(t); tg.drawImage(top.c, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(below.c, 0, 0); src = t; }
      g.globalAlpha = top.opacity; g.globalCompositeOperation = top.clip && top.blend === 'source-over' ? 'source-atop' : top.blend; if (top.visible) g.drawImage(src, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      f.layers.splice(f.li, 1); f.li--;
    });
    const after = cx(below.c).getImageData(0, 0, below.c.width, below.c.height), e = V.hist.u[V.hist.u.length - 1], u = e.undo, r = e.redo;
    e.undo = () => { u(); cx(below.c).putImageData(before, 0, 0); }; e.redo = () => { r(); cx(below.c).putImageData(after, 0, 0); };
  },
  alpha: () => V.structOp('alpha lock', () => { const l = V.layer(); l.alphaLock = !l.alphaLock; }),
  clip: () => { if (V.frame().li === 0) return V.hud('A clipping mask needs a layer below it'); V.structOp('clipping mask', () => { const l = V.layer(); l.clip = !l.clip; }); },
  lock: () => V.structOp('lock', () => { const l = V.layer(); l.locked = !l.locked; }),
  up: () => { const f = V.frame(); if (f.li >= f.layers.length - 1) return; V.structOp('move layer', () => { const [l] = f.layers.splice(f.li, 1); f.layers.splice(f.li + 1, 0, l); f.li++; }); },
  down: () => { const f = V.frame(); if (f.li <= 0) return; V.structOp('move layer', () => { const [l] = f.layers.splice(f.li, 1); f.layers.splice(f.li - 1, 0, l); f.li--; }); },
  rename: () => { const l = V.layer(); V.modal(`<h2>Rename layer</h2><input type="text" id="rn" value="${esc(l.name)}"><div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Rename</button></div>`, m => { const go = () => { const v = $('#rn', m).value.trim(); V.closeModal(); if (v) V.structOp('rename', () => { l.name = v; }); }; $('[data-x]', m).onclick = V.closeModal; $('[data-ok]', m).onclick = go; $('#rn', m).onkeydown = e => e.key === 'Enter' && go(); $('#rn', m).select(); }); },
  clear: () => pixelEdit('clear', (l, g) => g.clearRect(0, 0, l.c.width, l.c.height)),
};
V.ACTL = ACTL;

/* ---------- color ---------- */
let hsv = [326, .78, .82];
const sv = $('#sv'), hue = $('#hue');
const drawPicker = () => {
  const g = cx(sv), W = sv.width, H = sv.height;
  g.fillStyle = V.rgbToHex(...V.hsvToRgb(hsv[0], 1, 1)); g.fillRect(0, 0, W, H);
  let gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const x = hsv[1] * W, y = (1 - hsv[2]) * H; g.lineWidth = 3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, 9, 0, 6.283); g.stroke(); g.lineWidth = 1; g.strokeStyle = '#000'; g.beginPath(); g.arc(x, y, 11, 0, 6.283); g.stroke();
  const hg = cx(hue); gr = hg.createLinearGradient(0, 0, hue.width, 0); for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `hsl(${i * 60},100%,50%)`); hg.fillStyle = gr; hg.fillRect(0, 0, hue.width, hue.height);
  const hx = hsv[0] / 360 * hue.width; hg.fillStyle = '#fff'; hg.fillRect(hx - 2, 0, 4, hue.height); hg.strokeStyle = '#000'; hg.strokeRect(hx - 3, 0, 6, hue.height);
};
V.setColor = (hex, fromPick) => {
  if (hex !== V.color) V.color2 = V.color;
  V.color = hex; $('#swatch').style.background = hex; const hx = $('#hex'); if (hx && document.activeElement !== hx) hx.value = hex;
  if (fromPick !== 'hsv') { const h = V.rgbToHsv(...V.hexToRgb(hex)); if (h[1] > .01 && h[2] > .01) hsv = h; else hsv = [hsv[0], h[1], h[2]]; }
  if (!$('#p-color').classList.contains('hide')) drawPicker();
};
const pickDrag = (el, fn) => { el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); fn(e); el.onpointermove = fn; }); el.addEventListener('pointerup', () => { el.onpointermove = null; commitRecent(); }); };
pickDrag(sv, (e) => { const r = sv.getBoundingClientRect(); hsv[1] = clamp((e.clientX - r.left) / r.width, 0, 1); hsv[2] = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); V.setColor(V.rgbToHex(...V.hsvToRgb(...hsv)), 'hsv'); drawPicker(); });
pickDrag(hue, (e) => { const r = hue.getBoundingClientRect(); hsv[0] = clamp((e.clientX - r.left) / r.width, 0, .999) * 360; V.setColor(V.rgbToHex(...V.hsvToRgb(...hsv)), 'hsv'); drawPicker(); });
$('#hex').onchange = (e) => { let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v)) { V.setColor(V.rgbToHex(...V.hexToRgb(v))); commitRecent(); } };
$('#cAlpha').oninput = (e) => { V.colorA = e.target.value / 100; $('#oAlpha').textContent = e.target.value; };
let recent = [], palette = ['#000000', '#3b2f3f', '#7a6f7d', '#c9bfc8', '#ffffff', '#6b1747', '#d12f86', '#f28cbe', '#ffd6e8', '#2b0f3a', '#e8452c', '#f39c38', '#f7e463', '#9bd65b', '#2ea56f', '#2fb9c4', '#3b6fe0', '#5a3fd1', '#8f5ae8', '#c45ab8', '#5b3a29', '#a36b45', '#e0b48a', '#f6e3c8', '#1b2a4a'];
const drawSwatches = () => {
  $('#recent').innerHTML = recent.map(c => `<button style="background:${c}" data-c="${c}" title="${c}"></button>`).join('');
  $('#palette').innerHTML = palette.map((c, i) => `<button style="background:${c}" data-c="${c}" data-pi="${i}" title="${c} — right-click to remove"></button>`).join('');
  $$('#recent button, #palette button').forEach(b => { b.onclick = () => { V.setColor(b.dataset.c); commitRecent(); }; b.oncontextmenu = (e) => { e.preventDefault(); if (b.dataset.pi) { palette.splice(+b.dataset.pi, 1); drawSwatches(); V.idb.set('palette', palette); } }; });
};
const commitRecent = () => { recent = [V.color, ...recent.filter(c => c !== V.color)].slice(0, 20); drawSwatches(); };
V.on('colorCommit', commitRecent);
V.on('prefs', () => { persistSoon(); if (!$('#p-bset').classList.contains('hide')) renderBset(); });
$('#addSw').onclick = () => { if (!palette.includes(V.color)) palette.push(V.color); drawSwatches(); V.idb.set('palette', palette); };
$('#impSw').onclick = () => pickFiles('.swatches', false);
$('#swatch').onclick = () => showTab('color');

/* ---------- timeline / animation ---------- */
V.animOn = false; V.playing = false;
const tl = $('#tl');
const toggleAnim = (on = !V.animOn) => { V.animOn = on; tl.classList.toggle('hide', !on); renderFrames(); setTimeout(() => { V.resize(); }, 0); V.req(); };
const renderFrames = () => {
  if (!V.animOn) return; const d = V.doc;
  $('#frames').innerHTML = d.frames.map((f, i) => `<div class="fr${i === d.fi ? ' on' : ''}" data-f="${i}" draggable="true"><canvas width="184" height="120"></canvas><span>${i + 1}</span>${f.hold > 1 ? `<span class="hold">×${f.hold}</span>` : ''}</div>`).join('') + '<button class="fr add" id="addFr" title="Add frame">+</button>';
  $$('.fr[data-f]').forEach(el => {
    const i = +el.dataset.f; thumbFor(V.flatten(d.frames[i], true, .1), el.querySelector('canvas'));
    el.onclick = () => gotoFrame(i);
    el.ondragstart = (e) => { e.dataTransfer.setData('text/plain', i); };
    el.ondragover = (e) => e.preventDefault();
    el.ondrop = (e) => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (from === i || isNaN(from)) return; V.structOp('reorder frames', () => { const [f] = d.frames.splice(from, 1); d.frames.splice(i, 0, f); d.fi = i; }); };
  });
  $('#addFr').onclick = () => V.structOp('add frame', () => { d.frames.splice(d.fi + 1, 0, { layers: [V.newLayer('Frame layer')], li: 0, hold: 1 }); d.fi++; });
  $('#tHold').value = V.frame().hold; $('#tFps').value = d.fps; $('#tOnion').value = d.onion; $('#tOnionA').value = Math.round(d.onionA * 100); $('#tLoop').value = d.loop;
  $('#tInfo').textContent = `Frame ${d.fi + 1} of ${d.frames.length}`;
};
const gotoFrame = (i) => { if (V.float) V.applyFloat(); const d = V.doc; d.fi = (i + d.frames.length) % d.frames.length; V.emit('doc'); V.req(); };
$('#tDup').onclick = () => V.structOp('duplicate frame', () => { const d = V.doc, f = V.frame(); d.frames.splice(d.fi + 1, 0, { layers: f.layers.map(l => V.cloneLayer(l, true)), li: f.li, hold: f.hold }); d.fi++; });
$('#tDel').onclick = () => { const d = V.doc; if (d.frames.length < 2) return V.hud('An animation needs at least one frame'); V.structOp('delete frame', () => { d.frames.splice(d.fi, 1); d.fi = Math.min(d.fi, d.frames.length - 1); }); };
$('#tHold').onchange = (e) => V.structOp('hold', () => { V.frame().hold = clamp(+e.target.value || 1, 1, 24); });
$('#tFps').onchange = (e) => { V.doc.fps = clamp(+e.target.value || 12, 1, 60); };
$('#tOnion').onchange = (e) => { V.doc.onion = clamp(+e.target.value, 0, 5); V.req(); };
$('#tOnionA').oninput = (e) => { V.doc.onionA = e.target.value / 100; V.req(); };
$('#tLoop').onchange = (e) => { V.doc.loop = e.target.value; };
let playT = null, playDir = 1, holdLeft = 0;
const play = (on = !V.playing) => {
  V.playing = on; $('#tPlay').innerHTML = on ? '<svg class="i" viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg class="i" viewBox="0 0 24 24"><path d="M7 5v14l12-7z"/></svg>';
  clearInterval(playT); if (!on) { V.req(); renderFrames(); return; }
  if (V.float) V.applyFloat();
  holdLeft = V.frame().hold;
  playT = setInterval(() => {
    const d = V.doc; if (--holdLeft > 0) return;
    let n = d.fi + playDir;
    if (n >= d.frames.length || n < 0) { if (d.loop === 'loop') n = (n + d.frames.length) % d.frames.length; else if (d.loop === 'ping') { playDir *= -1; n = d.fi + playDir; n = clamp(n, 0, d.frames.length - 1); } else { play(false); return; } }
    d.fi = n; holdLeft = d.frames[n].hold; $$('.fr[data-f]').forEach(el => el.classList.toggle('on', +el.dataset.f === n)); V.req();
  }, 1000 / V.doc.fps);
};
$('#tPlay').onclick = () => play();

/* ---------- exports ---------- */
const expandFrames = () => { const out = []; for (const f of V.doc.frames) for (let k = 0; k < f.hold; k++) out.push(f); return out; };
const EXP = {
  png: () => V.flatten(V.frame(), true).toBlob(async b => V.saveFile(safeName() + '.png', await V.pngDpi(b, V.doc.dpi)), 'image/png'),
  pngT: () => V.flatten(V.frame(), false).toBlob(async b => V.saveFile(safeName() + '.png', await V.pngDpi(b, V.doc.dpi)), 'image/png'),
  jpg: () => V.flatten(V.frame(), true).toBlob(b => V.saveFile(safeName() + '.jpg', b), 'image/jpeg', .92),
  project: async () => { const pg = progress('Saving project'); try { const b = await V.saveProject(); pg.done(); V.saveFile(safeName() + '.vela.zip', b); } catch (e) { pg.done(); msg('Could not save', e.message); } },
  psd: async () => { const pg = progress('Writing PSD'); await new Promise(r => setTimeout(r, 30)); try { const b = V.encodePSD(); pg.done(); V.saveFile(safeName() + '.psd', b); } catch (e) { pg.done(); msg('Could not write PSD', e.message); } },
  gif: () => V.modal(`<h2>Export animated GIF</h2><p>${V.doc.frames.length} frame${V.doc.frames.length > 1 ? 's' : ''} at ${V.doc.fps} fps. GIFs use up to 256 colors per frame.</p><label class="field"><span>Scale</span><select id="gs"><option value="1">100%</option><option value="0.5" selected>50%</option><option value="0.25">25%</option></select></label><label class="field"><span>Transparent background</span><input type="checkbox" id="gt"></label><div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Export GIF</button></div>`, m => {
    $('[data-x]', m).onclick = V.closeModal;
    $('[data-ok]', m).onclick = async () => {
      const sc = +$('#gs', m).value, tr = $('#gt', m).checked; V.closeModal(); const pg = progress('Encoding GIF');
      try { const d = V.doc, frames = d.frames.map(f => V.flatten(f, !tr, sc)), delays = d.frames.map(f => Math.max(2, Math.round(100 / d.fps * f.hold))); const b = await V.encodeGIF(frames, frames[0].width, frames[0].height, delays, tr, pg.set); pg.done(); V.saveFile(safeName() + '.gif', b); } catch (e) { pg.done(); msg('GIF export failed', e.message); }
    };
  }),
  video: async () => {
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], type = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!type) return msg('Video export unavailable', 'This system cannot record video. Try GIF or PNG frames instead.');
    const d = V.doc, w = d.w - d.w % 2, h = d.h - d.h % 2, c = mk(w, h), g = cx(c), seq = expandFrames();
    const loops = Math.max(1, Math.ceil(3 / (seq.length / d.fps)));
    const pg = progress('Recording video'); const stream = c.captureStream(d.fps), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(r => rec.onstop = r);
    const frames = seq.map(f => V.flatten(f, true));
    rec.start(); const total = seq.length * loops;
    for (let k = 0; k < total; k++) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(frames[k % seq.length], 0, 0); pg.set(k / total); await new Promise(r => setTimeout(r, 1000 / d.fps)); }
    rec.stop(); await done; pg.done();
    V.saveFile(safeName() + (type.includes('mp4') ? '.mp4' : '.webm'), new Blob(chunks, { type: type.split(';')[0] }));
  },
  frames: async () => { const pg = progress('Exporting frames'), es = []; const d = V.doc; for (let i = 0; i < d.frames.length; i++) { const c = V.flatten(d.frames[i], true); es.push({ name: `${safeName()}_${String(i + 1).padStart(3, '0')}.png`, data: new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()) }); pg.set((i + 1) / d.frames.length); } pg.done(); V.saveFile(safeName() + '_frames.zip', V.zip(es)); },
};
V.EXP = EXP;

/* ---------- PSD (layered) ---------- */
const PSDB = { 'source-over': 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', darken: 'dark', lighten: 'lite', 'color-dodge': 'div ', 'color-burn': 'idiv', 'hard-light': 'hLit', 'soft-light': 'sLit', difference: 'diff', exclusion: 'smud', hue: 'hue ', saturation: 'sat ', color: 'colr', luminosity: 'lum ', lighter: 'lddg' };
V.encodePSD = () => {
  const d = V.doc, w = d.w, h = d.h, N = w * h, parts = []; let len = 0;
  const push = (u8) => { parts.push(u8); len += u8.length; };
  const be = (n, bytes) => { const a = new Uint8Array(bytes); for (let i = bytes - 1; i >= 0; i--) { a[i] = n & 255; n = Math.floor(n / 256); } return a; };
  const str = (s) => new TextEncoder().encode(s);
  const planes = (c) => { const px = cx(c).getImageData(0, 0, w, h).data, ch = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)]; for (let i = 0, j = 0; j < N; i += 4, j++) { ch[0][j] = px[i]; ch[1][j] = px[i + 1]; ch[2][j] = px[i + 2]; ch[3][j] = px[i + 3]; } return ch; };
  push(str('8BPS')); push(be(1, 2)); push(new Uint8Array(6)); push(be(4, 2)); push(be(h, 4)); push(be(w, 4)); push(be(8, 2)); push(be(3, 2));
  push(be(0, 4)); push(be(0, 4));
  const ls = V.frame().layers, recs = [], datas = [];
  for (const l of ls) {
    const r = []; const add = (u) => r.push(u);
    add(be(0, 4)); add(be(0, 4)); add(be(h, 4)); add(be(w, 4)); add(be(4, 2));
    for (const id of [-1, 0, 1, 2]) { add(be(id < 0 ? 65535 : id, 2)); add(be(N + 2, 4)); }
    add(str('8BIM')); add(str(PSDB[l.blend] || 'norm')); add(new Uint8Array([Math.round(l.opacity * 255), l.clip ? 1 : 0, (l.visible ? 0 : 2) | (l.alphaLock ? 1 : 0), 0]));
    let nm = str(l.name).slice(0, 255); const plen = (1 + nm.length + 3) & ~3, pn = new Uint8Array(plen); pn[0] = nm.length; pn.set(nm, 1);
    add(be(8 + plen, 4)); add(be(0, 4)); add(be(0, 4)); add(pn);
    recs.push(...r);
    const ch = planes(l.c); for (const k of [3, 0, 1, 2]) { datas.push(be(0, 2), ch[k]); }
  }
  let infoLen = 2 + recs.reduce((s, x) => s + x.length, 0) + datas.reduce((s, x) => s + x.length, 0); const pad = infoLen % 2;
  push(be(4 + infoLen + pad + 4, 4)); push(be(infoLen + pad, 4)); push(be(ls.length, 2)); recs.forEach(push); datas.forEach(push); if (pad) push(new Uint8Array(1)); push(be(0, 4));
  const m = planes(V.flatten(V.frame(), true)); push(be(0, 2)); for (const k of [0, 1, 2, 3]) push(m[k]);
  return new Blob(parts, { type: 'image/vnd.adobe.photoshop' });
};

/* ---------- imports ---------- */
const fileIn = $('#fileIn'); let pickMode = null;
const pickFiles = (accept, multiple, mode) => { pickMode = mode || null; fileIn.accept = accept; fileIn.multiple = !!multiple; fileIn.value = ''; fileIn.click(); };
fileIn.onchange = () => { const fs = [...fileIn.files], m = pickMode; pickMode = null; handleFiles(fs, m); };
const handleFiles = async (files, mode) => {
  const brushes = [];
  if (V.import3D && (mode === 'model' || [...files].some(f => V.MODEL_EXT.test(f.name)))) { V.import3D([...files]); return; }
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      if (mode === 'shape' || mode === 'grain') {
        let b = V.curBrush();
        if (!b.imported) { const n = Object.assign(JSON.parse(JSON.stringify(ser(b))), { id: 'c_' + Math.random().toString(36).slice(2, 9), name: b.name + ' (custom)', cat: 'My brushes', imported: true }); V.brushes.push(n); V.toolBrush[slotOf(paintTool())] = n.id; b = n; }
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
        if (mode === 'shape') { b.shape = { kind: 'image', data }; b._shapeImg = null; } else { b.grain = { kind: 'image', data, scale: 1, depth: .8 }; b._grainImg = null; }
        await V.prepBrush(b); V.invalidateBrush(b); renderBrushes(); renderBset(); persistSoon(); continue;
      }
      if (mode === 'brushimg') { brushes.push(await V.brushFromImage(f)); continue; }
      if (/\.(brush|brushset)$/.test(n)) { brushes.push(...await V.importProcreate(f)); continue; }
      if (n.endsWith('.swatches')) { const s = await V.importSwatches(f); palette = [...new Set(palette.concat(s.colors))]; drawSwatches(); V.idb.set('palette', palette); showTab('color'); V.hud(`Added ${s.colors.length} colors from ${s.name}`); continue; }
      if (n.endsWith('.vela') || n.endsWith('.vela.zip') || (n.endsWith('.zip') && mode === 'open')) { await V.loadProject(await f.arrayBuffer()); V.doc.name = f.name.replace(/\.vela(\.zip)?$|\.zip$/i, ''); V.fit(); continue; }
      if (n.endsWith('.zip')) { const fl = await V.unzip(await f.arrayBuffer()); if (fl['project.json']) { await V.loadProject(await f.arrayBuffer()); V.fit(); } else msg('Unknown archive', f.name + ' is not a Vela project.'); continue; }
      if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/.test(n)) {
        const img = await createImageBitmap(f);
        if (mode === 'open') { V.newDoc(img.width, img.height, '#ffffff'); V.doc.name = f.name.replace(/\.\w+$/, ''); cx(V.layer().c).drawImage(img, 0, 0); V.hist = { u: [], r: [] }; V.emit('doc'); V.changed(true); V.fit(); continue; }
        const d = V.doc, c = mk(d.w, d.h), k = Math.min(1, d.w / img.width, d.h / img.height); cx(c).drawImage(img, (d.w - img.width * k) / 2, (d.h - img.height * k) / 2, img.width * k, img.height * k);
        pasteCanvas(c, f.name.replace(/\.\w+$/, '')); continue;
      }
      msg('Unsupported file', `Vela can't open ${f.name}. It reads images, 3D models (.vene, .fbx, .obj, .glb, .gltf, .dae, .blend, .stl, .ply), .brush, .brushset, .swatches and .vela projects.`);
    } catch (e) { console.error(e); msg('Import failed', `${f.name}: ${e.message || e}`); }
  }
  if (brushes.length) V.addBrushes(brushes);
};
V.handleFiles = handleFiles;
let dragN = 0;
window.addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { dragN++; $('#drop').classList.remove('hide'); } });
window.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#drop').classList.add('hide'); } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => { e.preventDefault(); dragN = 0; $('#drop').classList.add('hide'); if (e.dataTransfer.files.length) handleFiles([...e.dataTransfer.files]); });
window.addEventListener('paste', e => { if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); handleFiles(fs); } else if (V.clip) ACT.paste(); });

/* ---------- new canvas ---------- */
/* the screen's real pixel size, so a new canvas is as sharp as the display (like Procreate's Screen Size) */
V.screenCanvas = () => {
  const d = window.devicePixelRatio || 1; let w = Math.round(Math.max(screen.width, screen.height) * d), h = Math.round(Math.min(screen.width, screen.height) * d);
  const cap = V.isIOS ? 6.2e6 : 8.3e6; if (w * h > cap) { const k = Math.sqrt(cap / (w * h)); w = Math.round(w * k); h = Math.round(h * k); }
  return [w, h];
};
const PRESETS = () => [['Screen size', ...V.screenCanvas(), 132], ['Square', 2048, 2048, 300], ['4K', 3840, 2160, 300], ['Animation HD', 1920, 1080, 132], ['Portrait post', 1080, 1350, 72], ['Phone wallpaper', 1170, 2532, 460], ['A4 print', 2480, 3508, 300], ['Letter print', 2550, 3300, 300], ['A5 print', 1748, 2480, 300], ['Sketch', 2400, 1800, 300]];
const UNITS = { px: 1, in: 1, cm: 1 / 2.54, mm: 1 / 25.4 };
const newCanvasDlg = () => V.modal(`<h2>New canvas</h2><div class="presets">${PRESETS().map(([n, w, h, dpi]) => `<button class="btn" data-w="${w}" data-h="${h}" data-dpi="${dpi}">${n}<br><small style="color:var(--mute)">${w} × ${h} px · ${dpi} dpi</small></button>`).join('')}</div>
  <div class="row" style="align-items:flex-end"><label style="flex:1">Width<input type="number" id="nw" value="${V.screenCanvas()[0]}" min="1" step="any"></label><label style="flex:1">Height<input type="number" id="nh" value="${V.screenCanvas()[1]}" min="1" step="any"></label>
  <label style="width:84px">Units<select id="nu" style="width:100%;background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:8px;color:var(--ink);font-size:16px"><option value="px">px</option><option value="in">in</option><option value="cm">cm</option><option value="mm">mm</option></select></label>
  <label style="width:84px">DPI<input type="number" id="nd" value="132" min="10" max="1200"></label></div>
  <p id="nInfo" style="margin:2px 0 10px"></p>
  <label class="field"><span>Background</span><input type="color" id="nbg" value="#ffffff"><span></span></label><label class="field"><span>Transparent</span><input type="checkbox" id="ntr"><span></span></label>
  <p style="font-size:13px">DPI decides the print size and is saved in exported PNG files. Sharpness on screen comes from the pixel size: “Screen size” matches this display exactly.</p>
  <p>Unsaved work on the current canvas will be replaced.</p><div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Create</button></div>`, m => {
  let unit = 'px';
  const px = () => { const d = +$('#nd', m).value || 72, k = unit === 'px' ? 1 : UNITS[unit] * d; return [Math.round((+$('#nw', m).value || 0) * k), Math.round((+$('#nh', m).value || 0) * k)]; };
  const info = () => { const [w, h] = px(), d = +$('#nd', m).value || 72, mp = w * h; $('#nInfo', m).innerHTML = `<b style="color:var(--ink)">${w} × ${h} px</b> · prints at ${(w / d).toFixed(2)} × ${(h / d).toFixed(2)} in (${(w / d * 2.54).toFixed(1)} × ${(h / d * 2.54).toFixed(1)} cm)` + (mp > 16777216 ? ' · <span style="color:#ff8a65">too large: keep under 16.7 million pixels</span>' : mp > (V.isIOS ? 8e6 : 12e6) ? ' · <span style="color:#f7c948">large: fewer layers and frames will fit in memory</span>' : ''); };
  const setPx = (w, h) => { const d = +$('#nd', m).value || 72, k = unit === 'px' ? 1 : UNITS[unit] * d; $('#nw', m).value = +(w / k).toFixed(unit === 'px' ? 0 : 2); $('#nh', m).value = +(h / k).toFixed(unit === 'px' ? 0 : 2); info(); };
  $$('[data-w]', m).forEach(b => b.onclick = () => { $('#nd', m).value = b.dataset.dpi; setPx(+b.dataset.w, +b.dataset.h); });
  $('#nu', m).onchange = (e) => { const [w, h] = px(); unit = e.target.value; setPx(w, h); };
  $('#nd', m).oninput = () => { if (unit === 'px') info(); else info(); };
  $('#nw', m).oninput = info; $('#nh', m).oninput = info; info();
  $('[data-x]', m).onclick = V.closeModal;
  $('[data-ok]', m).onclick = () => { const [w, h] = px(); if (w < 16 || h < 16) return V.hud('That canvas is too small'); if (w > 8192 || h > 8192 || w * h > 16777216) return V.hud('That canvas is too large: keep width × height under 16.7 million pixels'); V.newDoc(w, h, $('#nbg', m).value); V.doc.dpi = clamp(+$('#nd', m).value || 132, 10, 1200); if ($('#ntr', m).checked) V.doc.bgVisible = false; V.closeModal(); V.emit('doc'); };
});

/* ---------- adjustments ---------- */
const ADJ = {
  hsb: { t: 'Hue, saturation, brightness', f: [['h', 'Hue', -180, 180, 0], ['s', 'Saturation', 0, 300, 100], ['b', 'Brightness', 0, 300, 100], ['c', 'Contrast', 0, 300, 100]], css: v => `hue-rotate(${v.h}deg) saturate(${v.s}%) brightness(${v.b}%) contrast(${v.c}%)`,
    px: (im, v) => V.colorMatrix(im, [V.M.hue(v.h), V.M.sat(v.s / 100)], (r, g, b) => { const k = v.b / 100, c = v.c / 100, f = (x) => clamp((clamp(x * k, 0, 1) - .5) * c + .5, 0, 1); return [f(r), f(g), f(b)]; }) },
  blur: { t: 'Gaussian blur', f: [['r', 'Radius', 0, 80, 6]], css: v => `blur(${v.r}px)`, px: (im, v) => V.blurImageData(im, v.r) },
  invert: { t: 'Invert colors', f: [['a', 'Amount', 0, 100, 100]], css: v => `invert(${v.a}%)`, px: (im, v) => V.colorMatrix(im, [], (r, g, b) => { const a = v.a / 100; return [r + (1 - 2 * r) * a, g + (1 - 2 * g) * a, b + (1 - 2 * b) * a]; }) },
  gray: { t: 'Desaturate', f: [['a', 'Amount', 0, 100, 100]], css: v => `grayscale(${v.a}%)`, px: (im, v) => V.colorMatrix(im, [V.M.sat(1 - v.a / 100)]) },
  sepia: { t: 'Warm tone', f: [['a', 'Amount', 0, 100, 60]], css: v => `sepia(${v.a}%)`, px: (im, v) => V.colorMatrix(im, [V.M.sepia(v.a / 100)]) },
  noise: { t: 'Noise', f: [['a', 'Amount', 0, 100, 20], ['m', 'Mono (1) / color (0)', 0, 1, 1]], px: (im, v) => { const d = im.data, a = v.a * 2.55; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const n = (Math.random() - .5) * a; d[i] += v.m ? n : (Math.random() - .5) * a; d[i + 1] += v.m ? n : (Math.random() - .5) * a; d[i + 2] += v.m ? n : (Math.random() - .5) * a; } } },
  posterize: { t: 'Posterize', f: [['n', 'Levels', 2, 16, 5]], px: (im, v) => { const d = im.data, s = 255 / (v.n - 1); for (let i = 0; i < d.length; i += 4) { d[i] = Math.round(d[i] / s) * s; d[i + 1] = Math.round(d[i + 1] / s) * s; d[i + 2] = Math.round(d[i + 2] / s) * s; } } },
};
Object.assign(ADJ, V.FILTERS || {});
const adjust = (k) => {
  if (!V.canPaint()) return; const A = ADJ[k], l = V.layer(), snap = V.snap(l), vals = {}; A.f.forEach(([n, , , , dv]) => vals[n] = dv);
  const apply = () => {
    const g = cx(l.c), w = l.c.width, h = l.c.height; g.clearRect(0, 0, w, h);
    if (A.css && V.hasFilter) { g.filter = A.css(vals); g.drawImage(snap, 0, 0); g.filter = 'none'; }
    else { g.drawImage(snap, 0, 0); const im = g.getImageData(0, 0, w, h); A.px(im, vals); g.putImageData(im, 0, 0); }
    if (V.sel.mask) { const keep = mk(w, h), kg = cx(keep); kg.drawImage(snap, 0, 0); kg.globalCompositeOperation = 'destination-out'; kg.drawImage(V.sel.mask, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(V.sel.mask, 0, 0); g.globalCompositeOperation = 'source-over'; g.drawImage(keep, 0, 0); }
    if (l.alphaLock || k === 'blur') { /* keep */ }
    V.req();
  };
  let tmr; const later = () => { clearTimeout(tmr); tmr = setTimeout(apply, A.css && V.hasFilter ? 16 : 140); };
  V.modal(`<h2>${A.t}</h2><p>${V.sel.mask ? 'Applies inside the selection' : 'Applies to the whole layer'} “${esc(l.name)}”.</p>${A.f.map(([n, lb, a, z, dv, st]) => `<label class="field"><span>${lb}</span><input type="range" data-n="${n}" min="${a}" max="${z}" step="${st || (z - a <= 5 ? .05 : 1)}" value="${dv}"><output>${dv}</output></label>`).join('')}<div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Apply</button></div>`, m => {
    modal.dataset.lock = 1;
    $$('[data-n]', m).forEach(i => i.oninput = () => { vals[i.dataset.n] = +i.value; i.nextElementSibling.textContent = i.value; later(); });
    $('[data-x]', m).onclick = () => { clearTimeout(tmr); const g = cx(l.c); g.clearRect(0, 0, l.c.width, l.c.height); g.drawImage(snap, 0, 0); delete modal.dataset.lock; V.closeModal(); V.changed(); };
    $('[data-ok]', m).onclick = () => { clearTimeout(tmr); apply(); V.commitPix(l, snap, null, A.t.toLowerCase()); delete modal.dataset.lock; V.closeModal(); V.changed(); };
  });
  apply();
};

/* ---------- light & shadow on a painting: shading on the layer and a cast shadow below it ---------- */
const lightShadow = () => {
  if (!V.canPaint()) return; const l = V.layer(), d = V.doc, snap = V.snap(l), w = l.c.width, h = l.c.height;
  const v = { a: 45, e: 35, len: 60, soft: 8, op: 55, type: 1, shade: 60, gloss: 40, col: '#1d1426' };
  const sh = mk(w, h); let tmr;
  const apply = () => {
    const g = cx(l.c); g.clearRect(0, 0, w, h); g.drawImage(snap, 0, 0);
    const an = v.a * Math.PI / 180, dx = Math.cos(an), dy = Math.sin(an), cot = 1 / Math.tan(Math.max(5, v.e) * Math.PI / 180), dist = v.len / 100 * Math.min(w, h) * .12 * cot;
    // shading and gloss on the layer itself, lit from the light's side
    if (v.shade > 0 || v.gloss > 0) { const im = g.getImageData(0, 0, w, h); V.FILTERS.light.px(im, { x: 50 - dx * 90, y: 50 - dy * 90, z: 10 + v.e, i: 100 + v.shade * .6, amb: v.shade * .6, bump: 40, soft: 2, gl: v.gloss, sh: 30, h: 40, s: 10 }); g.putImageData(im, 0, 0); }
    // cast shadow: the layer's outline pushed away from the light
    const sg = cx(sh); sg.clearRect(0, 0, w, h); const sil = mk(w, h), lg = cx(sil); lg.drawImage(snap, 0, 0); lg.globalCompositeOperation = 'source-in'; lg.fillStyle = v.col; lg.fillRect(0, 0, w, h);
    if (v.type) { const steps = Math.max(1, Math.min(60, Math.round(dist / 3))); for (let k = 1; k <= steps; k++) { sg.globalAlpha = 1; sg.drawImage(sil, dx * dist * k / steps, dy * dist * k / steps); } }
    else sg.drawImage(sil, dx * dist, dy * dist);
    if (v.soft > 0) { const t = mk(w, h); cx(t).drawImage(sh, 0, 0); sg.clearRect(0, 0, w, h); V.blurInto(sg, t, v.soft); }
    if (V.sel.mask) { /* keep it simple: whole layer */ }
    V.liveShadow = { below: l, c: sh, op: v.op / 100 }; V.req();
  };
  const later = () => { clearTimeout(tmr); tmr = setTimeout(apply, 120); };
  const F = [['a', 'Shadow direction (light opposite)', 0, 360], ['e', 'Light height', 5, 85], ['len', 'Shadow length', 0, 300], ['soft', 'Shadow softness', 0, 40], ['op', 'Shadow darkness', 0, 100], ['shade', 'Shading on the painting', 0, 100], ['gloss', 'Shine', 0, 150]];
  V.modal(`<h2>Light & shadow</h2><p>Lights “${esc(l.name)}” and casts its shadow onto a new layer underneath.</p>${F.map(([k, lb, a, z]) => `<label class="field"><span>${lb}</span><input type="range" data-n="${k}" min="${a}" max="${z}" value="${v[k]}"><output>${v[k]}</output></label>`).join('')}
    <label class="field"><span>Shadow style</span><select id="lsT"><option value="1" selected>Cast (attached to the shapes)</option><option value="0">Drop (floating)</option></select></label>
    <label class="field"><span>Shadow color</span><input type="color" id="lsC" value="${v.col}"><span></span></label>
    <div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Apply</button></div>`, (m) => {
    modal.dataset.lock = 1;
    $$('[data-n]', m).forEach(i => i.oninput = () => { v[i.dataset.n] = +i.value; i.nextElementSibling.textContent = i.value; later(); });
    $('#lsT', m).onchange = (e) => { v.type = +e.target.value; later(); }; $('#lsC', m).oninput = (e) => { v.col = e.target.value; later(); };
    const end = () => { clearTimeout(tmr); V.liveShadow = null; delete modal.dataset.lock; V.closeModal(); };
    $('[data-x]', m).onclick = () => { end(); const g = cx(l.c); g.clearRect(0, 0, w, h); g.drawImage(snap, 0, 0); V.changed(); };
    $('[data-ok]', m).onclick = () => { clearTimeout(tmr); apply(); end(); V.commitPix(l, snap, null, 'light & shadow');
      V.structOp('cast shadow', () => { const f = V.frame(), i = f.layers.indexOf(l), n = V.newLayer(l.name + ' shadow', sh); n.opacity = v.op / 100; f.layers.splice(i, 0, n); f.li = i + 1; }); V.changed(); };
  });
  apply();
};

/* ---------- text ---------- */
V.on('textAt', (p) => V.modal(`<h2>Add text</h2><textarea id="tx" rows="3" placeholder="Type here"></textarea>
  <label class="field"><span>Font</span><select id="tf"><option value="Outfit">Outfit</option><option value="Georgia, serif">Georgia</option><option value="'Segoe UI', Arial, sans-serif">Segoe UI</option><option value="'Brush Script MT', cursive">Brush script</option><option value="Impact, sans-serif">Impact</option><option value="'Courier New', monospace">Courier</option><option value="'Comic Sans MS', cursive">Comic</option></select></label>
  <label class="field"><span>Size</span><input type="range" id="ts" min="8" max="600" value="96"><output>96</output></label>
  <label class="field"><span>Bold</span><input type="checkbox" id="tb"><span></span></label><label class="field"><span>Italic</span><input type="checkbox" id="ti"><span></span></label>
  <div class="acts"><button class="btn" data-x>Cancel</button><button class="btn pri" data-ok>Add text</button></div>`, m => {
  const ts = $('#ts', m); ts.oninput = () => ts.nextElementSibling.textContent = ts.value;
  $('[data-x]', m).onclick = V.closeModal;
  $('[data-ok]', m).onclick = () => {
    const t = $('#tx', m).value; if (!t.trim()) return V.closeModal(); const sz = +ts.value, font = `${$('#ti', m).checked ? 'italic ' : ''}${$('#tb', m).checked ? 'bold ' : ''}${sz}px ${$('#tf', m).value}`; V.closeModal();
    V.structOp('text', () => { const f = V.frame(), l = V.newLayer('Text: ' + t.slice(0, 18)), g = cx(l.c); g.font = font; g.fillStyle = V.color; g.globalAlpha = V.colorA; g.textBaseline = 'top'; t.split('\n').forEach((line, i) => g.fillText(line, p.x, p.y + i * sz * 1.2)); f.layers.splice(f.li + 1, 0, l); f.li++; });
    V.setTool('move');
  };
}));

/* ---------- reference image ---------- */
const refImage = () => pickFiles('image/*', false, 'ref');
{ const orig = handleFiles; V.handleFiles = async (fs, mode) => { if (mode === 'ref' && fs[0]) { showRef(URL.createObjectURL(fs[0])); return; } return orig(fs, mode); }; fileIn.onchange = () => { const fs = [...fileIn.files], m = pickMode; pickMode = null; V.handleFiles(fs, m); }; }
const showRef = (url) => {
  let r = $('#ref'); if (!r) { r = document.createElement('div'); r.id = 'ref'; r.style.cssText = 'position:fixed;right:320px;top:110px;width:260px;height:220px;z-index:20;background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;resize:both;box-shadow:0 10px 30px #000a;display:flex;flex-direction:column'; r.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 8px;cursor:move;font-size:12px;color:var(--mute)" class="rh">Reference<button class="ibtn" style="width:26px;height:26px">✕</button></div><img style="flex:1;min-height:0;object-fit:contain;width:100%" alt="Reference">'; document.body.appendChild(r); r.querySelector('button').onclick = () => r.remove(); const h = r.querySelector('.rh'); h.onpointerdown = (e) => { if (e.target.tagName === 'BUTTON') return; const sx = e.clientX - r.offsetLeft, sy = e.clientY - r.offsetTop; h.setPointerCapture(e.pointerId); h.onpointermove = (ev) => { r.style.left = (ev.clientX - sx) + 'px'; r.style.top = (ev.clientY - sy) + 'px'; r.style.right = 'auto'; }; h.onpointerup = () => h.onpointermove = null; }; }
  r.querySelector('img').src = url;
  // click the reference to pick its colors
  r.querySelector('img').onclick = (e) => { const img = e.target, c = mk(img.naturalWidth, img.naturalHeight); cx(c).drawImage(img, 0, 0); const rect = img.getBoundingClientRect(), k = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight), ox = (rect.width - img.naturalWidth * k) / 2, oy = (rect.height - img.naturalHeight * k) / 2; const x = (e.clientX - rect.left - ox) / k, y = (e.clientY - rect.top - oy) / k; if (x < 0 || y < 0 || x >= c.width || y >= c.height) return; const d = cx(c).getImageData(x | 0, y | 0, 1, 1).data; V.setColor(V.rgbToHex(d[0], d[1], d[2])); commitRecent(); };
};

/* ---------- menus ---------- */
const MENUS = {
  file: [['New canvas…', newCanvasDlg, 'Ctrl+N'], ['Open image or project…', () => pickFiles('image/*,.vela,.zip,.vene', false, 'open'), 'Ctrl+O'], ['Import image as layer…', () => pickFiles('image/*', true)], '-', ['Save project (.vela.zip)', EXP.project, 'Ctrl+S'], '-', ['Export PNG', EXP.png, 'Ctrl+E'], ['Export PNG (transparent)', EXP.pngT], ['Export JPEG', EXP.jpg], ['Export PSD (layers, for Procreate/Photoshop)', EXP.psd], '-', ['Export animated GIF…', EXP.gif], ['Export video (MP4/WebM)', EXP.video], ['Export frames as PNGs (.zip)', EXP.frames], '-', ['Import 3D model (VENE, FBX, OBJ, GLB, DAE, BLEND, STL, PLY)…', () => pickFiles('.vene,.fbx,.obj,.mtl,.glb,.gltf,.bin,.dae,.blend,.stl,.ply,.zip,image/*', true, 'model')], ['Import Procreate brushes…', () => pickFiles('.brush,.brushset', true)], ['Import Procreate swatches…', () => pickFiles('.swatches')], ['Reference image…', refImage]],
  edit: [['Undo', V.undo, 'Ctrl+Z'], ['Redo', V.redo, 'Ctrl+Shift+Z'], '-', ['Cut', ACT.cut, 'Ctrl+X'], ['Copy', ACT.copy, 'Ctrl+C'], ['Paste', ACT.paste, 'Ctrl+V'], '-', ['Fill layer / selection with color', ACT.fillSel, 'Ctrl+Backspace'], ['Clear layer / selection', ACT.eraseSel, 'Delete'], ['Transform', ACT.xform, 'V'], '-', ['Flip layer horizontally', ACT.flipLayerH], ['Flip layer vertically', ACT.flipLayerV], ['Flip canvas horizontally', ACT.flipCanvasH], ['Flip canvas vertically', ACT.flipCanvasV]],
  select: [['Select all', V.selectAll, 'Ctrl+A'], ['Deselect', V.deselect, 'Ctrl+D'], ['Invert selection', V.invertSel, 'Ctrl+Shift+I'], ['Feather…', ACT.feather], '-', ['Copy & paste to new layer', ACT.copyPaste, 'Ctrl+J'], ['Cut to new layer', ACT.cutPaste, 'Ctrl+Shift+J'], '-', ['Lasso', () => V.setTool('lasso'), 'L'], ['Rectangle', () => V.setTool('rect'), 'M'], ['Ellipse', () => V.setTool('ellipse')], ['Magic wand', () => V.setTool('wand'), 'W']],
  adjust: (() => { const out = [['Light & shadow scene…', () => lightShadow()], '-'], groups = {}; for (const k of Object.keys(ADJ)) (groups[ADJ[k].g || 'Basic'] = groups[ADJ[k].g || 'Basic'] || []).push(k); Object.values(groups).forEach((ks, i) => { if (i) out.push('-'); ks.forEach(k => out.push([ADJ[k].t + '…', () => adjust(k)])); }); return out; })(),
  view: [['3D shapes…', () => V.open3D(), '3'], ['3D reference panel (while drawing)', () => V.toggle3DRef()], '-', ['Fit canvas to screen', () => V.fit(), '0'], ['Actual pixels', () => { const r = V.stage.getBoundingClientRect(); V.zoomAt(r.width / 2, r.height / 2, 1 / V.view.zoom); }, '1'], ['Rotate view left', () => V.rotateView(-15), 'Q'], ['Rotate view right', () => V.rotateView(15), 'R'], ['Flip view (check proportions)', V.flipView, 'H'], '-', ['Guide: off', () => setGuide('off')], ['Guide: grid', () => setGuide('grid')], ['Guide: isometric', () => setGuide('iso')], ['Guide: 1-point perspective', () => setGuide('p1')], ['Guide: 2-point perspective', () => setGuide('p2')], ['Guide spacing…', () => guideDlg()], '-', ['Symmetry: off', () => setSym('off')], ['Symmetry: vertical', () => setSym('v')], ['Symmetry: horizontal', () => setSym('h')], ['Symmetry: quadrant', () => setSym('quad')], ['Symmetry: radial', () => setSym('radial')], ['Symmetry: kaleidoscope', () => setSym('kaleido')], '-', ['Reference image…', refImage]],
  anim: [[() => V.animOn ? 'Hide timeline' : 'Show timeline (animation)', () => toggleAnim(), 'Ctrl+T'], ['Play / pause', () => { if (!V.animOn) toggleAnim(true); play(); }, 'Enter'], ['Add frame', () => { if (!V.animOn) toggleAnim(true); $('#addFr').click(); }, 'Ctrl+Shift+N'], ['Duplicate frame', () => { if (!V.animOn) toggleAnim(true); $('#tDup').click(); }], ['Previous frame', () => gotoFrame(V.doc.fi - 1), ','], ['Next frame', () => gotoFrame(V.doc.fi + 1), '.'], '-', ['Export animated GIF…', EXP.gif], ['Export video', EXP.video]],
};
const setGuide = (g) => { V.opts.guide = g; V.req(); };
const setSym = (s) => { V.sym.mode = s; if (!['brush', 'eraser', 'smudge'].includes(V.tool)) V.setTool('brush'); renderCtx(); V.req(); };
const guideDlg = () => V.modal(`<h2>Guide spacing</h2><label class="field"><span>Spacing</span><input type="range" id="gsz" min="8" max="400" value="${V.opts.guideSize}"><output>${V.opts.guideSize}</output></label><div class="acts"><button class="btn pri" data-ok>Done</button></div>`, m => { const i = $('#gsz', m); i.oninput = () => { V.opts.guideSize = +i.value; i.nextElementSibling.textContent = i.value; if (V.opts.guide === 'off') V.opts.guide = 'grid'; V.req(); }; $('[data-ok]', m).onclick = V.closeModal; });
let openMenu = null;
const closeMenu = () => { if (openMenu) { openMenu.remove(); openMenu = null; $$('.mbtn').forEach(b => b.classList.remove('on')); } };
$$('.mbtn').forEach(b => b.onclick = (e) => {
  e.stopPropagation(); const was = b.classList.contains('on'); closeMenu(); if (was) return;
  b.classList.add('on'); const m = document.createElement('div'); m.className = 'menu'; const r = b.getBoundingClientRect(); m.style.left = r.left + 'px'; m.style.top = (r.bottom + 4) + 'px';
  MENUS[b.dataset.menu].forEach(it => { if (it === '-') { m.appendChild(document.createElement('hr')); return; } const [lab, fn, key] = it, bt = document.createElement('button'); bt.innerHTML = `<span>${esc(typeof lab === 'function' ? lab() : lab)}</span>${key ? `<kbd>${key}</kbd>` : ''}`; bt.onclick = () => { closeMenu(); fn(); }; m.appendChild(bt); });
  document.body.appendChild(m); openMenu = m; const mr = m.getBoundingClientRect(); if (mr.bottom > innerHeight) { m.style.top = Math.max(4, innerHeight - mr.height - 4) + 'px'; } if (mr.right > innerWidth) m.style.left = (innerWidth - mr.width - 4) + 'px';
});
window.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target) && !e.target.classList.contains('mbtn')) closeMenu(); });
$('#bUndo').onclick = V.undo; $('#bRedo').onclick = V.redo;
V.on('hist', () => { $('#bUndo').disabled = !V.hist.u.length; $('#bRedo').disabled = !V.hist.r.length; dirtySince = true; });
$$('#xform [data-x]').forEach(b => b.onclick = () => V.xformAction(b.dataset.x));
$$('#xform [data-xm]').forEach(b => b.onclick = () => V.setXformMode(b.dataset.xm));
V.on('xform', () => {
  const f = V.float, mode = f ? f.mode : (V.xformMode || 'uniform');
  $$('#xform [data-xm]').forEach(b => b.classList.toggle('on', b.dataset.xm === mode || (mode === 'mesh' && b.dataset.xm === 'warp')));
  const mb = $('#xMesh'); mb.classList.toggle('on', mode === 'mesh'); mb.disabled = !(mode === 'warp' || mode === 'mesh');
  const sm = $('#xSmooth'); sm.querySelector('span').textContent = f && !f.smooth ? 'Nearest' : 'Bilinear'; sm.classList.toggle('on', !!(f && !f.smooth));
  renderCtx();
});

/* ---------- keyboard ---------- */
const KEYS = { p: 'pen', b: 'brush', e: 'eraser', s: 'smudge', l: 'lasso', m: 'rect', w: 'wand', v: 'move', g: 'fill', u: 'shape', t: 'text', i: 'eyedrop', d: 'gradient' };
window.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && e.key !== 'Escape') return;
  if (!modal.classList.contains('hide')) { if (e.key === 'Escape' && !modal.dataset.lock) V.closeModal(); return; }
  if (document.getElementById('studio') || (document.getElementById('v3d') && !document.getElementById('v3d').classList.contains('mini'))) return;
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (T().key && T().key(e.key, e)) { e.preventDefault(); return; }
  if (c) {
    const map = { z: e.shiftKey ? V.redo : V.undo, y: V.redo, s: EXP.project, o: () => pickFiles('image/*,.vela,.zip', false, 'open'), n: e.shiftKey ? () => MENUS.anim[2][1]() : newCanvasDlg, e: EXP.png, a: V.selectAll, d: V.deselect, i: e.shiftKey ? V.invertSel : null, c: ACT.copy, x: ACT.cut, v: null, j: e.shiftKey ? ACT.cutPaste : ACT.copyPaste, t: () => toggleAnim(), backspace: ACT.fillSel };
    const f = map[k]; if (f) { e.preventDefault(); f(); } return;
  }
  if (e.shiftKey && k === 'l') { V.setTool('lassofill'); return; }
  if (KEYS[k]) { V.setTool(KEYS[k]); return; }
  if (k === '[' || k === ']') { const b = V.curBrush(); b.size = clamp(Math.round(b.size * (k === ']' ? 1.15 : 1 / 1.15) + (k === ']' ? 1 : -1)), 1, 1000); syncSliders(); renderCtx(); V.req(); return; }
  if (k === '3') return V.open3D();
  if (k === '0') return V.fit();
  if (k === '1') return MENUS.view[1][1]();
  if (k === 'r') return V.rotateView(15); if (k === 'q') return V.rotateView(-15); if (k === 'h') return V.flipView();
  if (k === 'x') { const t = V.color; V.setColor(V.color2); V.color2 = t; return; }
  if (k === ',') return gotoFrame(V.doc.fi - 1); if (k === '.') return gotoFrame(V.doc.fi + 1);
  if (k === 'enter' && V.animOn) return play();
  if (k === 'delete' || k === 'backspace') return ACT.eraseSel();
  if (k === 'escape') { if (V.float) V.cancelFloat(); else if (V.sel.mask) V.deselect(); return; }
  if (k === 'tab') { e.preventDefault(); $('#side').classList.toggle('closed'); }
});
const T = () => V.tools[V.tool];

/* ---------- desktop app & icon ---------- */
const iconData = fetch('icon256.png').then(r => r.blob()).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); })).catch(() => null);
claudeUse('desktop').then(async (desk) => {
  if (!desk) return;
  if (desk.app?.dock) { const d = await iconData; if (d) desk.app.dock.setIcon(d).catch(() => { }); return; }
  const st = await desk.install?.state().catch(() => 'unavailable'); const b = $('#bInstall');
  if (st === 'available' || (st === 'installed' && desk.install.open)) {
    b.hidden = false; b.title = st === 'installed' ? 'Open the Vela app' : 'Install Vela as an app';
    b.onclick = () => desk.install[st === 'installed' ? 'open' : 'request']().then(r => { if (r === 'installed') V.hud('Installing Vela…'); }).catch(console.error);
  }
});

/* ---------- autosave ---------- */
let dirtySince = false;
setInterval(async () => { if (!dirtySince || V.playing || V.live) return; dirtySince = false; try { const b = await V.saveProject(); await V.idb.set('autosave', { at: Date.now(), name: V.doc.name, blob: b }); } catch (e) { console.warn('autosave', e); } }, 45000);

if (window.velaDesktop && window.velaDesktop.onSaveNow) window.velaDesktop.onSaveNow(async () => { if (V.float) V.applyFloat(); if (V.close3D) V.close3D(); const b = await V.saveProject(); await V.idb.set('autosave', { at: Date.now(), name: V.doc.name, blob: b }); });
/* ---------- update button (installed Windows app) ---------- */
{
  const D = window.velaDesktop, b = $('#bUpd');
  if (D && D.updCheck && b) {
    b.hidden = false; const label = $('span', b); let okT = 0;
    const show = (s) => {
      if (!s) return; b.classList.remove('busy', 'ready', 'ok'); clearTimeout(okT);
      const v = s.version ? ' (you have ' + s.version + ')' : '';
      if (s.state === 'checking') { b.classList.add('busy'); label.textContent = 'Checking…'; b.title = 'Looking for a new version' + v; }
      else if (s.state === 'downloading') { b.classList.add('busy'); label.textContent = 'Downloading ' + (s.percent || 0) + '%'; b.title = 'Downloading Vela ' + (s.next || '') + v; }
      else if (s.state === 'ready') { b.classList.add('ready'); label.textContent = 'Restart to update'; b.title = 'Vela ' + (s.next || '') + ' is ready. Vela saves your work, restarts and reopens it.'; }
      else if (s.state === 'latest') { if (s.manual) { b.classList.add('ok'); label.textContent = 'Up to date'; V.hud('Vela ' + s.version + ' is the latest version'); okT = setTimeout(() => show({ state: 'idle', version: s.version }), 4000); } else show({ state: 'idle', version: s.version }); }
      else if (s.state === 'error') { label.textContent = 'Check for updates'; b.title = 'Last check failed: ' + (s.error || 'no connection') + v; if (s.manual) V.hud('Could not check for updates. Check your internet connection.'); }
      else { label.textContent = 'Check for updates'; b.title = 'Check for a new version of Vela' + v; }
    };
    D.onUpdStatus(show); D.updState().then(show).catch(() => { });
    b.onclick = async () => {
      const r = await D.updCheck().catch(() => null);
      if (r && r.state === 'portable') V.hud('This portable copy can\'t update itself: opening the download page');
      else if (r && r.state === 'dev') V.hud('Updates work in the installed app: opening the download page');
    };
  }
}
V.ui = { renderBrushes: () => renderBrushes(), renderBset: () => renderBset(), syncSliders: () => syncSliders(), persistSoon: () => persistSoon(), showTab: (t) => showTab(t) };
/* ---------- wiring ---------- */
V.on('doc', () => { renderLayers(); renderFrames(); $('#bUndo').disabled = !V.hist.u.length; $('#bRedo').disabled = !V.hist.r.length; V.selChanged(); });
V.on('thumbs', () => { if (!$('#p-layers').classList.contains('hide')) renderLayers(); if (V.animOn && !V.playing) { const el = $(`.fr[data-f="${V.doc.fi}"] canvas`); if (el) thumbFor(V.flatten(V.frame(), true, .1), el); } });
$$('#tabs button').forEach(b => b.addEventListener('click', () => { if (b.dataset.tab === 'layers') renderLayers(); }));
new ResizeObserver(() => V.resize()).observe($('#stageWrap'));

(async () => {
  V.resize();
  V.newDoc(...V.screenCanvas(), '#ffffff');
  await Promise.all(V.brushes.map(b => V.prepBrush(b).catch(() => { })));
  await loadBrushes();
  const pal = await V.idb.get('palette'); if (Array.isArray(pal)) palette = pal;
  V.setColor('#6b1747'); recent = ['#6b1747', '#d12f86', '#1b1220', '#ffffff']; drawSwatches();
  V.setTool('brush'); V.tool = 'brush'; V.emit('tool');
  renderBrushes(); syncSliders(); V.resize(); V.fit();
  if (innerWidth < 900) $('#side').classList.add('closed');
  if (V.isIOS) { for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault()); }
  const as = await V.idb.get('autosave');
  if (as && as.blob && Date.now() - as.at < 14 * 864e5) V.modal(`<h2>Welcome back</h2><p>Vela kept your last session “${esc(as.name || 'Untitled')}” from ${esc(new Date(as.at).toLocaleString())}.</p><div class="acts"><button class="btn" data-x>Start fresh</button><button class="btn pri" data-ok>Restore</button></div>`, m => { $('[data-x]', m).onclick = V.closeModal; $('[data-ok]', m).onclick = async () => { V.closeModal(); try { await V.loadProject(await as.blob.arrayBuffer()); V.doc.name = as.name || 'Untitled'; V.fit(); } catch (e) { msg('Could not restore', e.message); } }; });
})();
}
