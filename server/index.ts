// The one process online: it hands out the built page and keeps the sockets of those who play.
//   npm run server      builds everything and starts it on http://localhost:8080

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { type WebSocket, WebSocketServer } from 'ws';
import firebase from '../data/firebase.json' with { type: 'json' };
import data from '../data/online.json' with { type: 'json' };
import { SOCKET_PATH, type ToPage } from '../src/net/protocol';
import { TICK } from '../src/sim/balance';
import { createBook } from './book';
import { newCast } from './cast';
import { firestoreStore, metadataToken } from './firestore';
import { addressOf, createGate, sameSite } from './gate';
import { createKeeper } from './keeper';
import { createLobby, type Line } from './lobby';
import { firebasePass } from './pass';
import { memoryStore, type Store } from './store';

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

/** On Cloud Run the accounts and the league are kept in Firestore, in the project the accounts are of; anywhere else it lasts as long as this process. */
function database(): Store {
  if (!process.env.K_SERVICE) return memoryStore();
  return firestoreStore({ project: firebase.projectId, collection: 'ligas', accounts: 'contas', fetch, token: metadataToken(fetch) });
}
const day = Math.floor(Date.now() / 86_400_000), book = createBook(newCast(day), day), lobby = createLobby(Math.random, book);
// The checks sign passes of their own, with a key they hand out themselves; online, only Google's will do.
const verify = firebasePass({ project: firebase.projectId, fetch, keys: behindProxy ? undefined : process.env.PASS_KEYS });
const keeper = createKeeper({ verify, store: database(), book, lobby, now: Date.now, log: line => console.warn(line) });

const sockets = new WebSocketServer({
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
  const visitor = keeper.meet(line);
  socket.on('pong', () => { state.silent = 0; });
  socket.on('message', (raw, binary) => {
    state.silent = 0;
    if (binary || --state.left < 0) { if (state.left < -200) socket.terminate(); return; }
    let m: unknown; try { m = JSON.parse(String(raw)); } catch { return; }
    if ((m as { t?: unknown } | null)?.t === 'hi') state.known = true;
    visitor.hear(m);
  });
  socket.on('close', () => { alive.delete(socket); gate.leave(address); visitor.gone(); });
});

// Ten steps a second, counted from the clock so that a late one is made up for.
let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now(); owed = Math.min(owed + (now - last) / 1000, 0.5); last = now;
  for (; owed >= TICK; owed -= TICK) try { lobby.tick(); } catch (e) { console.error('tick', e); }
}, 20);
setInterval(() => {
  keeper.second();
  for (const [socket, x] of alive) {
    x.left = Math.min(x.left + data.messagesPerSecond, data.messagesPerSecond * 2);
    if (++x.silent > data.silence || (++x.age > data.silence && !x.known)) { socket.terminate(); continue; }
    if (x.silent % data.beat === 0) { socket.ping(); if (socket.readyState === socket.OPEN) socket.send('{"t":"beat"}'); }
  }
}, 1000);

await keeper.wake();
http.listen(PORT, () => console.log(`Três Eras em http://localhost:${PORT} (${files.size} ficheiros)`));
// Results still to be kept get a few seconds: Cloud Run gives ten before it ends this for good.
for (const end of ['SIGTERM', 'SIGINT'] as const) process.on(end, () => {
  for (const s of alive.keys()) s.close(1012);
  http.close(); setTimeout(() => process.exit(0), 8000);
  void Promise.all([keeper.flush(), new Promise(done => setTimeout(done, 500))]).then(() => process.exit(0));
});
