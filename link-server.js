/* Vela Link server: serves the iPad page on the local network and relays messages
   between the Vela window (host) and one iPad (client) over a tiny WebSocket server.
   Uses only Node built-ins. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const QRCode = require('./qrcode');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.js': 'text/javascript' };
const PUBLIC = new Set(['remote.html', 'icon180.png', 'icon256.png', 'icon512.png', 'icon96.png']);

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      const lname = name.toLowerCase();
      let score = 0;
      if (/^192\.168\./.test(a.address)) score += 3;
      else if (/^10\./.test(a.address)) score += 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 1;
      if (/wi-?fi|wlan|wireless|ethernet|en\d/.test(lname)) score += 2;
      if (/vethernet|virtual|vmware|vbox|hyper-v|docker|wsl|loopback|tailscale|zerotier|vpn/.test(lname)) score -= 5;
      out.push({ address: a.address, name, score });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

function qrSvg(text) {
  const qr = new QRCode(-1, 0 /* M */); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), q = 3; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/* ---- minimal WebSocket (RFC 6455) ---- */
function wsAccept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return null; }
  const acc = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  socket.setNoDelay(true);
  const ws = { socket, open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0), frag = [];
  ws.send = (text) => {
    if (!ws.open) return;
    const data = Buffer.from(text), len = data.length;
    let head;
    if (len < 126) head = Buffer.from([0x81, len]);
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    try { socket.write(Buffer.concat([head, data])); } catch { }
  };
  ws.close = () => { if (!ws.open) return; ws.open = false; try { socket.write(Buffer.from([0x88, 0])); socket.end(); } catch { } ws.onclose && ws.onclose(); };
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80; let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const mOff = off; if (masked) off += 4;
      if (buf.length < off + len) return;
      let payload = buf.subarray(off, off + len);
      if (masked) { const m = buf.subarray(mOff, mOff + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
      buf = buf.subarray(off + len);
      if (op === 0x8) { ws.close(); return; }
      if (op === 0x9) { try { socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); } catch { } continue; }
      if (op === 0xA) continue;
      if (op === 0x1 || op === 0x0) {
        frag.push(payload);
        if (fin) { const msg = Buffer.concat(frag).toString('utf8'); frag = []; ws.onmessage && ws.onmessage(msg); }
      }
    }
  });
  const gone = () => { if (ws.open) { ws.open = false; ws.onclose && ws.onclose(); } };
  socket.on('close', gone); socket.on('error', gone);
  return ws;
}

function start({ root, port = 47800, maxTries = 12, onEvent } = {}) {
  const token = crypto.randomBytes(9).toString('base64url');
  let host = null, client = null;
  const emit = (e) => { try { onEvent && onEvent(e); } catch { } };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let file = decodeURIComponent(u.pathname.replace(/^\/+/, '')) || 'remote.html';
    if (file === 'remote.html' && u.searchParams.get('t') !== token) {
      res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<meta name="viewport" content="width=device-width"><body style="font:18px system-ui;background:#120c14;color:#f3e9f1;padding:40px">This Vela Link address has expired. On your PC, open Vela, press the iPad button and scan the new code.</body>');
      return;
    }
    if (!PUBLIC.has(file)) { res.writeHead(404); res.end(); return; }
    fs.readFile(path.join(root, file), (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(data);
    });
  });
  server.on('upgrade', (req, socket) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/ws' || u.searchParams.get('t') !== token) { socket.destroy(); return; }
    const role = u.searchParams.get('role');
    const isLocal = /^(::ffff:)?127\.0\.0\.1$|^::1$/.test(req.socket.remoteAddress || '');
    if (role === 'host' && !isLocal) { socket.destroy(); return; }
    const ws = wsAccept(req, socket); if (!ws) return;
    if (role === 'host') {
      if (host) host.close();
      host = ws;
      ws.onmessage = (m) => { if (client) client.send(m); };
      ws.onclose = () => { if (host === ws) host = null; };
      if (client) ws.send(JSON.stringify({ k: 'client', on: true, ip: client.ip }));
    } else {
      if (client) { client.send(JSON.stringify({ k: 'replaced' })); client.close(); }
      client = ws; ws.ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      ws.onmessage = (m) => { if (host) host.send(m); };
      ws.onclose = () => { if (client === ws) { client = null; if (host) host.send(JSON.stringify({ k: 'client', on: false })); emit({ type: 'client', on: false }); } };
      if (host) host.send(JSON.stringify({ k: 'client', on: true, ip: ws.ip }));
      emit({ type: 'client', on: true, ip: ws.ip });
    }
  });
  return new Promise((resolve, reject) => {
    let p = port, tries = 0;
    const tryListen = () => {
      server.once('error', (e) => { if (e.code === 'EADDRINUSE' && ++tries < maxTries) { p++; tryListen(); } else reject(e); });
      server.listen(p, '0.0.0.0', () => {
        const addrs = lanAddresses();
        const urls = addrs.map(a => `http://${a.address}:${p}/remote.html?t=${token}`);
        resolve({
          port: p, token, urls, addresses: addrs.map(a => a.address),
          qr: urls[0] ? qrSvg(urls[0]) : null,
          qrFor: (url) => qrSvg(url),
          stop: () => new Promise(r => { try { host && host.close(); client && client.close(); } catch { } server.close(() => r()); setTimeout(r, 500); }),
        });
      });
    };
    tryListen();
  });
}

module.exports = { start, lanAddresses, qrSvg };
