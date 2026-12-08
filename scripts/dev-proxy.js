#!/usr/bin/env node
/**
 * NEMESIS fejlesztői proxy – Docker NÉLKÜLI helyi futtatáshoz (élesben a Caddy végzi ugyanezt).
 *  - /api/*  → API (alap: http://127.0.0.1:3000), a WebSocket (/api/ws) upgrade-del együtt
 *  - minden más → statikus fájl az apps/web mappából; ismeretlen útvonal → index.html
 * Használat: node scripts/dev-proxy.js [port=8080]   (környezet: API_TARGET=http://127.0.0.1:3000, WS_TARGET=http://127.0.0.1:3001 ha WS_WORKERS>0)
 */
const http = require('http'), fs = require('fs'), path = require('path'), net = require('net');
const PORT = +(process.argv[2] || process.env.PORT || 8080);
const API = new URL(process.env.API_TARGET || 'http://127.0.0.1:3000');
// CORE 5.1: külön WebSocket-workerek esetén (WS_WORKERS>0) a /api/ws ide megy (alap: ugyanaz, mint az API)
const WS = new URL(process.env.WS_TARGET || API.href);
const ROOT = path.resolve(__dirname, '..', 'apps', 'web');
const NUI = path.resolve(__dirname, '..', 'fivem', 'resources', '[nemesis-ui]', 'nemesis-ui', 'html');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.woff2': 'font/woff2','.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
// CORE 12.1: tartalombiztonsági szabály (CSP) – ugyanaz, mint az éles Caddy-beállításban (infra/caddy/Caddyfile)
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
const SEC = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), geolocation=()' };

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const p = http.request({ host: API.hostname, port: API.port, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => { res.writeHead(502); res.end('API nem elérhető'); });
    return req.pipe(p);
  }
  const clean = decodeURIComponent(req.url.split('?')[0]);
  // CORE 13.0: böngészős NUI-előnézet (csak fejlesztői proxyn; NEM valódi játékteszt) – a nemesis-ui erőforrás html mappája
  if (clean === '/nui' || clean.startsWith('/nui/')) {
    const rel = clean === '/nui' || clean === '/nui/' ? '/index.html' : clean.slice(4);
    const f = path.resolve(NUI, '.' + rel);
    if (!f.startsWith(NUI) || clean.includes('\0') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SEC });
    return fs.createReadStream(f).pipe(res);
  }
  let file = path.resolve(ROOT, '.' + clean);
  if (!file.startsWith(ROOT) || clean.includes('\0')) { res.writeHead(400); return res.end(); }
  if (clean === '/' || !fs.existsSync(file) || fs.statSync(file).isDirectory() || file.includes(`${path.sep}src${path.sep}`)) file = path.join(ROOT, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('sw.js') || file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600', ...SEC });
  fs.createReadStream(file).pipe(res);
});
// WebSocket: nyers TCP-továbbítás az API felé (a fejlécekkel együtt)
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/api/')) return socket.destroy();
  const T = req.url.split('?')[0] === '/api/ws' ? WS : API;
  const up = net.connect(+T.port, T.hostname, () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + `\r\nx-forwarded-for: ${req.socket.remoteAddress}\r\n\r\n`);
    if (head && head.length) up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy());
});
server.listen(PORT, () => console.log(`NEMESIS fejlesztői proxy: http://localhost:${PORT}  (API: ${API.origin}, web: ${ROOT})`));
