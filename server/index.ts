// The one process online: it hands out the built page and keeps the sockets of those who play.
//   npm run server      builds everything and starts it on http://localhost:8080

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { type WebSocket, WebSocketServer } from 'ws';
import data from '../data/online.json' with { type: 'json' };
import { SOCKET_PATH, type ToPage } from '../src/net/protocol';
import { TICK } from '../src/sim/balance';
import { addressOf, createGate, sameSite } from './gate';
import { createLobby, type Line } from './lobby';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.m4a': 'audio/mp4', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2',
};
const ROOT = process.env.ROOT ?? 'dist', PORT = Number(process.env.PORT ?? 8080), LARGEST = 8 * 1024, BACKLOG = 512 * 1024;

// The build is small and never changes while this runs: it is read once, and only what was read can be asked for.
const files = new Map<string, { type: string; body: Buffer; packed: Buffer | null; keep: boolean }>();
for (const f of existsSync(ROOT) ? readdirSync(ROOT, { recursive: true, withFileTypes: true }) : []) {
  if (!f.isFile() || f.name.endsWith('.gz')) continue;
  const path = join(f.parentPath, f.name), name = '/' + relative(ROOT, path).split(sep).join('/');
  files.set(name, { type: TYPES[extname(name)] ?? 'application/octet-stream', body: readFileSync(path), packed: existsSync(`${path}.gz`) ? readFileSync(`${path}.gz`) : null, keep: name.startsWith('/assets/') });
}

const http = createServer((q, a) => {
  const path = (q.url ?? '/').split('?')[0], file = files.get(path === '/' ? '/index.html' : path);
  a.setHeader('X-Content-Type-Options', 'nosniff');
  if (q.method !== 'GET' && q.method !== 'HEAD') { a.writeHead(405).end(); return; }
  if (!file) { a.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não existe'); return; }
  const packed = file.packed && /\bgzip\b/.test(String(q.headers['accept-encoding'] ?? '')) ? file.packed : null, body = packed ?? file.body;
  // The build puts a fingerprint in the names under assets/, so a phone may keep them for good.
  a.writeHead(200, { 'Content-Type': file.type, 'Content-Length': body.length, 'Cache-Control': file.keep ? 'public, max-age=31536000, immutable' : 'no-cache', ...(packed ? { 'Content-Encoding': 'gzip' } : {}), ...(file.packed ? { Vary: 'Accept-Encoding' } : {}) });
  a.end(q.method === 'HEAD' ? undefined : body);
});

// Only Cloud Run sets K_SERVICE; anywhere else nobody stands in front, and anyone could write the header.
const behindProxy = !!process.env.K_SERVICE, gate = createGate(data.perAddress);
const turned = { origin: 0, address: 0 };
let told = -Infinity, entries: number | null = null;
/** Says in the log how many were refused and why, never who; once a minute at most, so that nobody can fill it. */
function refused(why: keyof typeof turned, forwarded: string | undefined): void {
  turned[why]++;
  if (why === 'address') entries = forwarded ? forwarded.split(',').length : 0;
  if (performance.now() - told < 60_000) return;
  told = performance.now();
  console.warn(`refused: ${turned.origin} by origin, ${turned.address} by address${entries === null ? '' : ` (${entries} in X-Forwarded-For at the last)`}`);
  turned.origin = turned.address = 0;
}
const forwardedOf = (q: IncomingMessage): string | undefined => q.headers['x-forwarded-for']?.toString();

const lobby = createLobby(), sockets = new WebSocketServer({
  server: http, path: SOCKET_PATH, maxPayload: LARGEST, perMessageDeflate: false,
  verifyClient: ({ req }: { req: IncomingMessage }) => { const ours = sameSite(req.headers.origin, req.headers.host); if (!ours) refused('origin', forwardedOf(req)); return ours; },
});
const alive = new Map<WebSocket, { silent: number; left: number; age: number; known: boolean }>();

sockets.on('connection', (socket, q) => {
  socket.on('error', () => { /* the close that follows is enough; without this, one bad frame would end everything */ });
  if (alive.size >= data.people) { socket.close(1013); return; }
  const address = addressOf(forwardedOf(q), q.socket.remoteAddress, behindProxy);
  if (!gate.enter(address)) { refused('address', forwardedOf(q)); socket.close(1013); return; }
  const state = { silent: 0, left: data.messagesPerSecond * 2, age: 0, known: false }; alive.set(socket, state);
  const line: Line = {
    // Whoever cannot keep up is let go: on coming back they are told everything afresh.
    send(m: ToPage) { if (socket.readyState !== socket.OPEN) return; if (socket.bufferedAmount > BACKLOG) socket.terminate(); else socket.send(JSON.stringify(m)); },
    close() { socket.close(); },
  };
  socket.on('pong', () => { state.silent = 0; });
  socket.on('message', (raw, binary) => {
    state.silent = 0;
    if (binary || --state.left < 0) { if (state.left < -200) socket.terminate(); return; }
    let m: unknown; try { m = JSON.parse(String(raw)); } catch { return; }
    if ((m as { t?: unknown } | null)?.t === 'hi') state.known = true;
    try { lobby.hear(line, m); } catch (e) { console.error('hear', e); }
  });
  socket.on('close', () => { alive.delete(socket); gate.leave(address); lobby.gone(line); });
});

// Ten steps a second, counted from the clock so that a late one is made up for.
let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now(); owed = Math.min(owed + (now - last) / 1000, 0.5); last = now;
  for (; owed >= TICK; owed -= TICK) try { lobby.tick(); } catch (e) { console.error('tick', e); }
}, 20);
setInterval(() => {
  for (const [socket, x] of alive) {
    x.left = Math.min(x.left + data.messagesPerSecond, data.messagesPerSecond * 2);
    if (++x.silent > data.silence || (++x.age > data.silence && !x.known)) { socket.terminate(); continue; }
    if (x.silent % data.beat === 0) { socket.ping(); if (socket.readyState === socket.OPEN) socket.send('{"t":"beat"}'); }
  }
}, 1000);

http.listen(PORT, () => console.log(`Três Eras em http://localhost:${PORT} (${files.size} ficheiros)`));
for (const end of ['SIGTERM', 'SIGINT'] as const) process.on(end, () => { for (const s of alive.keys()) s.close(1012); http.close(); setTimeout(() => process.exit(0), 500); });
