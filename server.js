// Serwer online do gry "Malpi Las" (Node.js 18+ i biblioteka ws).
// Robi cztery rzeczy naraz:
//  1) podaje gre (index.html) pod tym samym adresem, co serwer,
//  2) pamieta pokoje: kod istnieje -> gracz dolacza, nie istnieje -> pokoj powstaje,
//  3) liczy gre (berek, rundy, duchy, wyrzucenie) i rozsyla migawki do graczy,
//  4) odpowiada na /health (do sprawdzenia, czy zyje, i do budzenia darmowego hostingu).
// Dziala na Render.com (nasluchuje na process.env.PORT, wss zalatwia ich proxy), lokalnie i na innych hostingach.
import { WebSocketServer } from 'ws';
import { Room } from './room.mjs';
import http from 'http';
import fs from 'fs';
import zlib from 'zlib';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const VERSION = '2.0';
// Limity (mozna zmienic zmiennymi srodowiskowymi)
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 10;      // graczy w jednym pokoju
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 100;         // pokoi naraz
const MAX_CONN = Number(process.env.MAX_CONN) || 400;           // polaczen naraz
const MAX_CONN_IP = Number(process.env.MAX_CONN_IP) || 20;      // polaczen z jednego adresu IP
const MAX_MSG_BYTES = 2048;                                      // najwieksza dozwolona wiadomosc od gracza
const MSG_RATE = Number(process.env.MSG_RATE) || 60;            // wiadomosci na sekunde na gracza (gra wysyla ok. 20)
const HELLO_TIMEOUT_MS = 10000;                                  // tyle czasu na pierwsza wiadomosc 'dolacz'
const PING_MS = 25000;                                           // ping utrzymujacy polaczenie (proxy usypia ciche polaczenia)
// ALLOWED_ORIGINS: puste = kazdy adres (tez file://, czyli origin "null"). Przyklad: "https://moja-gra.pl,null"
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const originOk = (o) => !ALLOWED.length || ALLOWED.includes(o || 'null');

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------- plik gry ----------
const candidates = [path.join(here, 'index.html'), path.join(here, '..', 'index.html')];
let page = null; // { etag, html: Buffer, gz: Buffer, mtime }
function loadPage() {
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) return null;
  const mt = fs.statSync(file).mtimeMs;
  if (page && page.mtime === mt && page.file === file) return page;
  let html = fs.readFileSync(file, 'utf8');
  // gra sama polaczy sie z tym serwerem (adres bierze z paska adresu)
  const inject = '<script>window.__WS_AUTO=(location.protocol==="https:"?"wss://":"ws://")+location.host;</script><script>window.__GHOST_MUSIC_B64';
  html = html.replace('<script>window.__GHOST_MUSIC_B64', () => inject);
  const buf = Buffer.from(html);
  page = { file, mtime: mt, html: buf, gz: zlib.gzipSync(buf, { level: 9 }), etag: '"' + buf.length.toString(16) + '-' + Math.round(mt).toString(16) + '"' };
  log('Wczytano gre:', file, (buf.length / 1048576).toFixed(2), 'MB, po kompresji', (page.gz.length / 1048576).toFixed(2), 'MB');
  return page;
}

// ---------- pokoje ----------
const rooms = new Map(); // kod -> { room, clients: Map(id -> ws), born }
let counter = 1, totalConn = 0;
const ipCount = new Map();
const stats = { joined: 0, created: 0, rejected: 0, rateKicks: 0 };

const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const cleanName = (s) => String(s || 'Gracz').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Gracz';
const send = (ws, o) => { if (ws.readyState === 1) ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };

function createRoom(code) {
  const r = { clients: new Map(), born: Date.now() };
  r.room = new Room({
    code, bots: false, hostId: null, worldKey: code,
    emit: (to, ev) => {
      const m = JSON.stringify(Object.assign({ t: 'e' }, ev));
      if (to === null) { for (const ws of r.clients.values()) send(ws, m); }
      else { const ws = r.clients.get(to); if (ws) { send(ws, m); if (ev.e === 'drop') setTimeout(() => { try { ws.close(1000, 'drop'); } catch (e) {} }, 400); } }
    },
  });
  rooms.set(code, r); stats.created++;
  log('Nowy pokoj', code, `(pokoi: ${rooms.size})`);
  return r;
}

// ---------- HTTP ----------
function cors(res) { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', '*'); }
const server = http.createServer((req, res) => {
  cors(res);
  const url = (req.url || '/').split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (url === '/health' || url === '/healthz') {
    let players = 0; for (const r of rooms.values()) players += r.room.players.size;
    const body = JSON.stringify({ ok: true, game: 'malpi-las', version: VERSION, rooms: rooms.size, players, uptime: Math.round(process.uptime()) });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  if (url === '/' || url === '/index.html') {
    const p = loadPage();
    if (!p) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Brak pliku index.html obok serwera. Wgraj go do tego samego folderu co server.js.'); }
    const h = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: p.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === p.etag) { res.writeHead(304, h); return res.end(); }
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (gz) h['Content-Encoding'] = 'gzip';
    const body = gz ? p.gz : p.html; h['Content-Length'] = body.length;
    res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : body);
  }
  if (url === '/favicon.ico') { res.writeHead(204); return res.end(); }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Nie ma takiej strony. Gra jest pod /, stan serwera pod /health.');
});
server.keepAliveTimeout = 65000; server.headersTimeout = 66000;

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, maxPayload: MAX_MSG_BYTES, perMessageDeflate: false, verifyClient: (info, done) => {
  const o = info.origin; // dla file:// przegladarka wysyla "null" albo nic
  if (!originOk(o)) { stats.rejected++; return done(false, 403, 'Origin niedozwolony'); }
  done(true);
} });
wss.on('error', () => {}); // bledy serwera obsluguje server.on('error') nizej
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '?').split(',')[0].trim();

wss.on('connection', (ws, req) => {
  const ip = clientIp(req);
  if (totalConn >= MAX_CONN || (ipCount.get(ip) || 0) >= MAX_CONN_IP) { stats.rejected++; send(ws, { t: 'x', why: 'busy' }); ws.close(1013, 'busy'); return; }
  totalConn++; ipCount.set(ip, (ipCount.get(ip) || 0) + 1);
  let id = null, r = null, alive = true, tokens = MSG_RATE * 2, tAt = Date.now(), over = 0;
  ws.on('pong', () => { alive = true; });
  const helloT = setTimeout(() => { if (!id) { try { ws.close(1008, 'brak dolaczenia'); } catch (e) {} } }, HELLO_TIMEOUT_MS);
  const pingT = setInterval(() => { if (!alive) { try { ws.terminate(); } catch (e) {} return; } alive = false; try { ws.ping(); } catch (e) {} }, PING_MS);

  ws.on('message', (data, isBinary) => {
    alive = true;
    if (isBinary) return;
    // limit wiadomosci na sekunde (token bucket); zbyt dlugie spamowanie = rozlaczenie
    const now = Date.now(); tokens = Math.min(MSG_RATE * 2, tokens + (now - tAt) / 1000 * MSG_RATE); tAt = now;
    if (tokens < 1) { if (++over > MSG_RATE * 3) { stats.rateKicks++; log('Rozlaczono za spam:', ip); try { ws.close(1008, 'za duzo wiadomosci'); } catch (e) {} } return; }
    tokens -= 1; over = 0;
    let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (!id) {
      if (m.t !== 'j') return;
      const code = normCode(m.room) || 'LAS';
      const mode = m.mode === 'host' ? 'host' : m.mode === 'strict' ? 'strict' : 'join'; // host = NOWY POKOJ, strict = dolacz tylko do istniejacego, join = dolacz albo utworz
      let cur = rooms.get(code); let created = false;
      if (cur && mode === 'host' && cur.room.players.size > 0) { send(ws, { t: 'x', why: 'taken' }); return; }
      if (!cur) {
        if (mode === 'strict') { send(ws, { t: 'x', why: 'noroom' }); return; }
        if (rooms.size >= MAX_ROOMS) { stats.rejected++; send(ws, { t: 'x', why: 'busy' }); return; }
        cur = createRoom(code); created = true;
      }
      if (cur.room.players.size >= MAX_PLAYERS) { send(ws, { t: 'x', why: 'full' }); return; }
      r = cur; clearTimeout(helloT);
      id = 'p' + (counter++);
      const name = cleanName(m.n); const color = Number.isInteger(m.c) && m.c >= 0 && m.c <= 0xffffff ? m.c : 0x6b4a2f;
      r.clients.set(id, ws);
      r.room.addPlayer(id, { name, color });
      send(ws, { t: 'w', id, code, created, players: r.room.players.size });
      r.room.emit(null, { e: 'join', n: name, id });
      if (m.g) r.room.requestGhosts(id);
      stats.joined++;
      log(`${name} -> ${code} (${r.room.players.size} graczy)${created ? ' [nowy]' : ''}${m.g ? ' [DUCH]' : ''}`);
    } else if (m.t === 's') { try { r.room.setState(id, m); } catch (e) {} }
  });
  ws.on('close', () => {
    clearTimeout(helloT); clearInterval(pingT);
    totalConn--; const n = (ipCount.get(ip) || 1) - 1; if (n <= 0) ipCount.delete(ip); else ipCount.set(ip, n);
    if (!id || !r) return;
    const p = r.room.players.get(id);
    r.clients.delete(id);
    if (p) { r.room.removePlayer(id); r.room.emit(null, { e: 'left', n: p.name }); }
  });
  ws.on('error', () => {});
});

// ---------- petla gry (20 razy na sekunde) i sprzatanie pustych pokoi ----------
let last = Date.now();
setInterval(() => {
  const now = Date.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
  for (const [code, r] of rooms) {
    if (r.clients.size === 0) { rooms.delete(code); log('Pokoj', code, 'zamkniety (pusty)', `(pokoi: ${rooms.size})`); continue; }
    try { r.room.update(dt); } catch (e) { log('Blad w pokoju', code, e && e.message); continue; }
    const s = JSON.stringify(r.room.snapshot());
    for (const ws of r.clients.values()) send(ws, s);
  }
}, 50);

server.on('error', (e) => { log('Nie mozna uruchomic serwera:', e.message); process.exit(1); });
process.on('uncaughtException', (e) => log('Nieoczekiwany blad:', e && e.stack || e));
process.on('unhandledRejection', (e) => log('Nieobsluzone odrzucenie:', e));
const bye = () => { log('Zamykanie serwera...'); for (const r of rooms.values()) for (const ws of r.clients.values()) try { ws.close(1001, 'serwer sie restartuje'); } catch (e) {} setTimeout(() => process.exit(0), 500); };
process.on('SIGTERM', bye); process.on('SIGINT', bye);

server.listen(PORT, '0.0.0.0', () => {
  loadPage();
  log(`Serwer Malpiego Lasu ${VERSION} dziala na porcie ${PORT}`);
  log(`Gra: http://localhost:${PORT}   Sprawdzenie: http://localhost:${PORT}/health`);
});
