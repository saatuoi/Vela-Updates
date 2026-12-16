/* Vela Link (host side): stream this window to an iPad and take its Pencil and touch input.
   Only active inside the Vela Windows app, which provides window.velaDesktop. */
'use strict';
{
const D = window.velaDesktop;
const btn = document.getElementById('bLink');
if (D && D.linkStart && btn) {
  btn.hidden = false;
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let srv = null, ws = null, pc = null, stream = null, kind = 'window', clientIp = '', running = false, state = 'off', addrIdx = 0;
  let fit = true; try { fit = localStorage.getItem('velaLinkFit') !== '0'; } catch { }
  const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const report = (t) => { setState(state === 'live' ? 'live' : 'wait', t); send({ k: 'status', text: t }); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' timed out')), ms))]);
  let calling = false, offerT = 0, lastHello = null;
  const setState = (s, text) => { state = s; btn.classList.toggle('on', s === 'live'); btn.title = text || 'Vela Link: draw from your iPad'; const el = document.getElementById('lkStatus'); if (el) el.textContent = text; };

  /* ---------- panel ---------- */
  const panel = () => {
    if (!srv) return;
    const url = srv.urls[addrIdx] || '', qr = (srv.qrs && srv.qrs[addrIdx]) || srv.qr || '';
    V.modal(`<h2>Draw from your iPad</h2>
      <div style="display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center">
        <div style="width:180px;height:180px;border-radius:12px;overflow:hidden;background:#fff">${qr}</div>
        <div><p style="margin:0 0 8px">1. Put the iPad on the same Wi-Fi as this PC.<br>2. Open the Camera on the iPad and point it at the code.<br>3. Tap the link to open Vela Link in Safari.</p>
        <p style="margin:0;font-size:13px">Or type this address in Safari:<br><b style="color:var(--ink);user-select:text;-webkit-user-select:text;word-break:break-all">${esc(url)}</b></p></div>
      </div>
      ${srv.urls.length > 1 ? `<p style="font-size:13px">Code not working? <button class="btn" id="lkNext">Try another network address (${addrIdx + 1} of ${srv.urls.length})</button></p>` : ''}
      ${!srv.urls.length ? '<p style="color:#f39c38">This PC doesn\'t seem to be connected to a network. Connect to Wi-Fi and open this again.</p>' : ''}
      <label class="field"><span>Shape this window like the iPad</span><input type="checkbox" id="lkFit" ${fit ? 'checked' : ''}><span></span></label>
      <p id="lkStatus" style="color:var(--ink)">${esc(btn.title)}</p>
      <p style="font-size:12px">The first time, Windows may ask whether Vela can use your network. Allow it on private networks. Only a device that scanned this code can connect, and the code changes each time you start Vela Link.</p>
      <div class="acts"><button class="btn" data-stop>Turn off Vela Link</button><button class="btn pri" data-x>Done</button></div>`, m => {
      m.querySelector('[data-x]').onclick = V.closeModal;
      m.querySelector('[data-stop]').onclick = () => { V.closeModal(); stop(); };
      m.querySelector('#lkFit').onchange = (e) => { fit = e.target.checked; try { localStorage.setItem('velaLinkFit', fit ? '1' : '0'); } catch { } if (!fit) D.linkRestore(); };
      const nx = m.querySelector('#lkNext'); if (nx) nx.onclick = () => { addrIdx = (addrIdx + 1) % srv.urls.length; panel(); };
    });
  };
  btn.onclick = async () => {
    if (!running) { try { await start(); } catch (e) { V.modal(`<h2>Vela Link couldn't start</h2><p>${esc(e.message || e)}</p><div class="acts"><button class="btn pri" data-x>OK</button></div>`, m => m.querySelector('[data-x]').onclick = V.closeModal); return; } }
    panel();
  };

  /* ---------- lifecycle ---------- */
  async function start() {
    srv = await D.linkStart(); running = true; addrIdx = 0;
    setState('wait', 'Waiting for your iPad to connect…'); connectHost();
  }
  function connectHost() {
    if (!running) return;
    ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?role=host&t=${encodeURIComponent(srv.token)}`);
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); };
    ws.onclose = () => { if (running) setTimeout(connectHost, 1000); };
  }
  async function stop() {
    send({ k: 'bye' }); running = false; teardown(); unboost();
    if (stageStream) { stageStream.getTracks().forEach(t => t.stop()); stageStream = null; } clearInterval(keepT); V.afterRender = null;
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    try { ws && ws.close(); } catch { } ws = null;
    await D.linkStop(); srv = null; setState('off'); V.hud('Vela Link is off');
  }
  function teardown() { clearInterval(layoutT); if (pc) { try { pc.close(); } catch { } pc = null; } for (const [id, s] of ptrs) finish(id, s); ptrs.clear(); }

  async function onMsg(m) {
    if (m.k === 'client') {
      if (m.on) { clientIp = m.ip || ''; setState('wait', 'iPad found, starting the picture…'); clearTimeout(offerT); offerT = setTimeout(() => { if (!pc) call(); }, 2500); }
      else { teardown(); unboost(); setState('wait', 'iPad disconnected. Waiting for it to come back…'); if (fit) D.linkRestore(); }
    } else if (m.k === 'hello') {
      clearTimeout(offerT); lastHello = m; ipad = { w: m.w, h: m.h, dpr: m.dpr };
      if (fit && m.w && m.h) { try { await withTimeout(D.linkFit(m.w / m.h), 2000, 'Resizing'); } catch { } await new Promise(r => setTimeout(r, 350)); }
      call();
    } else if (m.k === 'answer' && pc) {
      try { await pc.setRemoteDescription({ type: 'answer', sdp: fastStart(fixSdp(m.sdp, clientIp)) }); } catch (e) { setState('wait', 'Could not connect the picture: ' + e.message); }
    } else if (m.k === 'in') { for (const e of m.pts || []) input(e); }
  }

  /* ---------- video ---------- */
  const fixSdp = (sdp, ip) => ip ? sdp.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.local/gi, ip) : sdp;
  const iceDone = (p) => new Promise(res => { if (p.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 1500); p.addEventListener('icegatheringstatechange', () => { if (p.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
  async function getStream() {
    if (stream && stream.getVideoTracks().some(t => t.readyState === 'live')) return stream;
    report('Capturing the Vela window…');
    const req = navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia ? navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 60, max: 60 } }, audio: false }) : Promise.reject(new Error('Screen capture is not available'));
    try { stream = await withTimeout(req, 5000, 'Window capture'); kind = 'window'; }
    catch (e) {
      req.then(late => late.getTracks().forEach(t => t.stop()), () => { });
      console.warn('window capture failed, streaming the canvas only', e);
      report('Showing the canvas only (window capture failed: ' + (e.message || e) + ')');
      stream = getStageStream(); kind = 'stage';
    }
    return stream;
  }
  async function call() {
    if (calling) return; calling = true; clearTimeout(offerT);
    try { await callInner(); } catch (e) { console.error(e); report('Could not start the picture: ' + (e.message || e)); }
    finally { calling = false; }
  }
  /* the canvas goes as its own sharp track, laid over the window picture on the iPad */
  let stageStream = null, layoutT = 0, lastLayout = '', ipad = null;
  /* frames are pushed by hand: one after every redraw, and a few a second while idle so the encoder keeps sharpening a still picture */
  let keepT = 0;
  const getStageStream = () => {
    if (!stageStream || !stageStream.getVideoTracks().some(t => t.readyState === 'live')) {
      stageStream = V.stage.captureStream(0); const tr = stageStream.getVideoTracks()[0];
      if (tr && tr.requestFrame) {
        let last = 0; const push = () => { last = performance.now(); try { tr.requestFrame(); } catch { } };
        V.afterRender = push; clearInterval(keepT); keepT = setInterval(() => { if (performance.now() - last < 90) return; const g = V.sctx; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,0.001)'; g.fillRect(0, 0, 1, 1); g.restore(); push(); }, 100); // an unchanged canvas sends no frames, so mark it changed
      } else { stageStream = V.stage.captureStream(60); }
    }
    return stageStream;
  };
  function applyBoost() {
    const old = V.dprBoost || 1; let nb = 1;
    if (ipad && ipad.w && ipad.h) { const k = Math.min(ipad.w / innerWidth, ipad.h / innerHeight); nb = V.clamp(k * (ipad.dpr || 2) / (devicePixelRatio || 1), 1, 3); }
    if (Math.abs(nb - old) > .01) { V.dprBoost = nb; V.resize(); }
  }
  const unboost = () => { ipad = null; if ((V.dprBoost || 1) !== 1) { V.dprBoost = 1; V.resize(); } };
  const nrm = (r) => ({ x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight });
  const visible = (el) => { if (!el || !el.isConnected) return null; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; const cs = getComputedStyle(el); return cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05 ? null : r; };
  function layout() {
    const sr = V.stage.getBoundingClientRect();
    let hide = false; for (const q of ['#modal:not(.hide)', '#studio', '#sdraw']) if (visible(document.querySelector(q))) hide = true;
    const holes = [];
    if (!hide) for (const el of document.querySelectorAll('#hud.show, #xform:not(.hide), .menu, #ref, .ph, .lift')) {
      const r = visible(el); if (!r) continue;
      if (r.right <= sr.left || r.left >= sr.right || r.bottom <= sr.top || r.top >= sr.bottom) continue;
      holes.push(nrm({ left: r.left - 2, top: r.top - 2, width: r.width + 4, height: r.height + 4 }));
    }
    return { k: 'stage', rect: nrm(sr), holes, hide };
  }
  function pushLayout(force) {
    if (!pc || kind !== 'window') return;
    const l = layout(), j = JSON.stringify(l);
    if (force || j !== lastLayout) { lastLayout = j; send(l); }
  }
  const startLayout = () => { clearInterval(layoutT); lastLayout = ''; layoutT = setInterval(pushLayout, 120); };

  /* ask the PC's encoder to start high instead of ramping up slowly over several seconds */
  const fastStart = (sdp) => {
    const lines = sdp.split(/\r?\n/), out = []; let inVideo = false, pts = [];
    const extra = 'x-google-start-bitrate=8000;x-google-min-bitrate=2500;x-google-max-bitrate=30000';
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (L.startsWith('m=')) { inVideo = L.startsWith('m=video'); pts = inVideo ? L.split(' ').slice(3) : []; }
      if (inVideo && L.startsWith('a=rtpmap:')) {
        const pt = L.slice(9).split(' ')[0], codec = (L.split(' ')[1] || '').toLowerCase();
        out.push(L);
        if (/^(h264|vp8|vp9|av1)/.test(codec) && !lines.some(x => x.startsWith('a=fmtp:' + pt + ' '))) out.push(`a=fmtp:${pt} ${extra}`);
        continue;
      }
      if (inVideo && L.startsWith('a=fmtp:') && !/apt=/.test(L) && !/x-google-start-bitrate/.test(L)) { out.push(L + ';' + extra); continue; }
      out.push(L);
    }
    return out.join('\r\n');
  };
  const tune = async (sender, o) => {
    try {
      const p = sender.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      Object.assign(p.encodings[0], { maxBitrate: o.br, maxFramerate: o.fps, priority: o.pri || 'high', networkPriority: o.pri || 'high' });
      p.degradationPreference = o.deg; await sender.setParameters(p);
    } catch (e) { console.warn('sender tune', e); }
  };

  async function callInner() {
    teardown();
    applyBoost();
    const s = await getStream(), track = s.getVideoTracks()[0];
    pc = new RTCPeerConnection({ iceServers: [] });
    let sTrack = null, sStream = null, wSender = null, sSender = null;
    if (kind === 'window') {
      try { track.contentHint = 'text'; } catch { try { track.contentHint = 'detail'; } catch { } }
      wSender = pc.addTrack(track, s);
      sStream = getStageStream(); sTrack = sStream.getVideoTracks()[0];
      try { sTrack.contentHint = 'motion'; } catch { }
      sSender = pc.addTrack(sTrack, sStream);
    } else {
      try { track.contentHint = 'motion'; } catch { }
      sSender = pc.addTrack(track, s);
    }
    V.req(); setTimeout(V.req, 300); setTimeout(V.req, 1200);
    try {
      const caps = RTCRtpSender.getCapabilities && RTCRtpSender.getCapabilities('video');
      if (caps) for (const tr of pc.getTransceivers()) if (tr.setCodecPreferences) { const h = caps.codecs.filter(c => /h264/i.test(c.mimeType)), o = caps.codecs.filter(c => !/h264/i.test(c.mimeType)); if (h.length) tr.setCodecPreferences(h.concat(o)); }
    } catch { }
    pc.onconnectionstatechange = () => {
      const st = pc && pc.connectionState;
      if (st === 'connected') { setState('live', 'Connected: draw on your iPad'); V.hud('iPad connected'); pushLayout(true); }
      else if (st === 'failed') setState('wait', 'The picture could not reach the iPad. Check both are on the same Wi-Fi and that Windows allowed Vela on the network.');
    };
    await pc.setLocalDescription(await pc.createOffer());
    await iceDone(pc);
    if (wSender) await tune(wSender, { br: 5e6, fps: 30, deg: 'maintain-resolution', pri: 'medium' });
    await tune(sSender, { br: 22e6, fps: 60, deg: 'balanced', pri: 'high' });
    const fr = frameSize();
    report('Sending the picture to the iPad…');
    const msg = { k: 'offer', sdp: fixSdp(pc.localDescription.sdp, srv.addresses[addrIdx] || srv.addresses[0]), kind, w: fr.w, h: fr.h };
    if (kind === 'window') Object.assign(msg, { wid: s.id, sid: sStream.id, layout: layout() });
    send(msg);
    if (kind === 'window') startLayout();
  }
  const frameSize = () => { if (kind === 'window') return { w: innerWidth, h: innerHeight }; const r = V.stage.getBoundingClientRect(); return { w: r.width, h: r.height }; };
  addEventListener('resize', () => { if (!pc) return; applyBoost(); send(Object.assign({ k: 'frame' }, frameSize())); pushLayout(true); });

  /* ---------- input from the iPad ---------- */
  const ptrs = new Map();
  const toClient = (u, v) => { if (kind === 'window') return { x: u * innerWidth, y: v * innerHeight }; const r = V.stage.getBoundingClientRect(); return { x: r.left + u * r.width, y: r.top + v * r.height }; };
  const isDrag = (el) => !!(el && el.closest && el.closest('input[type=range], .vslider, #sv, #hue, #ref .rh, #studio .padwrap canvas, #sdraw canvas'));
  const PAINT = ['brush', 'eraser', 'smudge'];
  const fire = (type, e, x, y) => {
    const init = { pointerId: 1000 + (e.id | 0) % 100000, pointerType: e.type === 'mouse' ? 'mouse' : e.type, isPrimary: true, clientX: x, clientY: y, screenX: x, screenY: y, bubbles: true, cancelable: true, composed: true,
      pressure: type === 'pointerup' || type === 'pointercancel' || e.ph === 'hover' ? 0 : e.type === 'pen' ? Math.max(.02, e.p || 0) : .5,
      buttons: type === 'pointerup' || type === 'pointercancel' || e.ph === 'hover' ? 0 : 1, button: type === 'pointermove' ? -1 : 0, width: 1, height: 1 };
    if (e.type === 'pen') { if (e.alt != null) init.altitudeAngle = e.alt; if (e.az != null) init.azimuthAngle = e.az; if (e.tx != null) init.tiltX = e.tx; if (e.ty != null) init.tiltY = e.ty; }
    V.stage.dispatchEvent(new PointerEvent(type, init));
  };
  const mouse = (type, x, y, extra) => D.linkInput(Object.assign({ type, x: Math.round(x), y: Math.round(y) }, extra || {}));
  const click = (x, y) => { mouse('mouseMove', x, y); mouse('mouseDown', x, y, { button: 'left', clickCount: 1 }); mouse('mouseUp', x, y, { button: 'left', clickCount: 1 }); };
  function finish(id, s) { if (s.mode === 'stage') fire('pointercancel', { id, type: s.type }, s.lx, s.ly); else if (s.mode === 'drag') mouse('mouseUp', s.lx, s.ly, { button: 'left', clickCount: 1 }); }
  function input(e) {
    const { x, y } = toClient(e.u, e.v);
    let s = ptrs.get(e.id);
    if (e.ph === 'hover') { const el = document.elementFromPoint(x, y); if (el === V.stage) fire('pointermove', e, x, y); return; }
    if (e.ph === 'down') {
      if (s) { finish(e.id, s); ptrs.delete(e.id); }
      const el = kind === 'stage' ? V.stage : document.elementFromPoint(x, y);
      s = { mode: el === V.stage ? 'stage' : isDrag(el) ? 'drag' : 'pending', sx: x, sy: y, lx: x, ly: y, type: e.type };
      ptrs.set(e.id, s);
      if (s.mode === 'stage') {
        fire('pointerdown', e, x, y);
        if (e.type === 'pen') { const painting = PAINT.includes(V.tool) && !V.altDown; send({ k: 'hit', id: e.id, color: V.tool === 'eraser' ? '#ffffff' : V.color, size: painting ? Math.max(1, V.curBrush().size * V.view.zoom) : 0 }); }
      } else if (s.mode === 'drag') { mouse('mouseMove', x, y); mouse('mouseDown', x, y, { button: 'left', clickCount: 1 }); }
      return;
    }
    if (!s) return;
    if (e.ph === 'move') {
      if (s.mode === 'stage') fire('pointermove', e, x, y);
      else if (s.mode === 'drag') mouse('mouseMove', x, y, { button: 'left', modifiers: ['leftButtonDown'] });
      else {
        if (s.mode === 'pending' && Math.hypot(x - s.sx, y - s.sy) > 12) s.mode = 'scroll';
        if (s.mode === 'scroll') mouse('mouseWheel', x, y, { deltaX: x - s.lx, deltaY: y - s.ly, canScroll: true });
      }
      s.lx = x; s.ly = y; return;
    }
    // up / cancel
    ptrs.delete(e.id);
    if (s.mode === 'stage') fire(e.ph === 'cancel' ? 'pointercancel' : 'pointerup', e, x, y);
    else if (s.mode === 'drag') mouse('mouseUp', x, y, { button: 'left', clickCount: 1 });
    else if (s.mode === 'pending' && e.ph === 'up') click(x, y);
  }
  window.addEventListener('beforeunload', () => { if (running) send({ k: 'bye' }); });
  V.link = { input, state: () => state, kind: () => kind, _setKind: (k) => { kind = k; }, stats: async () => { if (!pc) return null; const r = []; (await pc.getStats()).forEach(s => { if (s.type === 'outbound-rtp') r.push({ fs: s.framesSent, w: s.frameWidth, h: s.frameHeight, br: s.targetBitrate, enc: s.encoderImplementation, q: s.qualityLimitationReason }); }); return r; } }; // for testing
}
}
