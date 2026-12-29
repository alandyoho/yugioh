// Records duels played against a test server, for test/duel-scenes.test.js (see
// test/support/duel-scenes.js for what a recording holds).
//
//   DATA_DIR=path/to/test/data PORT=4100 node scripts/record-duels.js
//       runs the server on PORT and notes every change the screens and the bot make to a duel.
//       POST /__scene { label } starts a recording (saving the one before); { label: null } stops.
//   node scripts/record-duels.js --update
//       replays the saved duels and saves how they come out now, to commit with a rule change
//
// Use made-up accounts: usernames and what's in the duel are kept in the file.
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/server.js';
import { loadLibrary, NO_LIBRARY } from '../test/support/library.js';
import { packer, plain, hold, documents, replay, names, load, save, canonical } from '../test/support/duel-scenes.js';

const library = loadLibrary();
if (!library) { console.error(NO_LIBRARY); process.exit(1); }
const pack = packer(library);

if (process.argv.includes('--update')) {
  let changed = 0;
  for (const file of names()) {
    const scene = load(file, pack);
    const now = await replay(scene);
    const first = scene.writes.findIndex((w, i) => w.hash !== now.hashes[i] || w.status !== now.statuses[i]);
    if (first < 0) continue;
    changed += 1;
    console.log(`${file}: differs from write ${first + 1} of ${scene.writes.length} (${scene.writes[first].method} ${scene.writes[first].path})`);
    save(file, { ...scene, writes: scene.writes.map((w, i) => ({ ...w, status: now.statuses[i], hash: now.hashes[i] })), end: now.end }, pack);
  }
  console.log(changed ? `${changed} updated. Look at the changes to "end" before committing.` : 'Every duel comes out as it did.');
  process.exit(0);
}

const PORT = Number(process.env.PORT || 4100);
const DATA_DIR = process.env.DATA_DIR;
if (!DATA_DIR) { console.error('Set DATA_DIR to a test folder, never the real one.'); process.exit(1); }
const BOT = fileURLToPath(new URL('./duel-bot.js', import.meta.url));
// The bot goes through the recorder too.
const startBot = (host) => spawn(process.execPath, [BOT, host], { env: { ...process.env, DATA_DIR: path.resolve(DATA_DIR), API_URL: `http://127.0.0.1:${PORT}` }, stdio: 'ignore' });
const app = createServer({ dataDir: path.resolve(DATA_DIR), startBot });
const inner = (await app.listen(0, '127.0.0.1')).port;

let scene = null;
const RECORDED = (req) => (/^\/db\/rooms\//.test(req.url) && /^(PUT|PATCH|DELETE)$/.test(req.method)) || (req.method === 'POST' && /^\/duel\/(deck|rematch|action)$/.test(req.url));
const known = new Map(); // Authorization header -> username
async function usernameOf(req) {
  const key = String(req.headers.authorization || '');
  if (!known.has(key)) {
    const me = await (await fetch(`http://127.0.0.1:${inner}/auth/me`, { headers: { Authorization: key } })).json();
    const email = me.email || (me.user && me.user.email);
    const found = email && app.db.listDocuments('users').find(({ data }) => data.email === email);
    if (!found) return null;
    known.set(key, found.id);
  }
  return known.get(key);
}
async function finish() {
  const s = scene; scene = null;
  if (!s) return null;
  const end = pack.trim(documents(app.db));
  const people = [...new Set(s.writes.map((w) => w.by))];
  // This duel only: its room, both Decks, the players, and the saved deck if one is dealt here.
  const rooms = [...new Set(s.writes.map((w) => (w.path.startsWith('/db/rooms/') ? decodeURIComponent(w.path.slice(10)) : w.body.host)))];
  const dealt = s.writes.filter((w) => w.path === '/duel/deck' && w.body.op === 'start').map((w) => `decks/${w.body.username}-${w.body.deck}`);
  const seats = new Set(rooms.flatMap((r) => [s.start, end].flatMap((d) => { const x = d[`rooms/${r}`]; return x ? [x.host, x.opponent] : []; })).filter(Boolean));
  const keys = new Set([...rooms.flatMap((r) => [`rooms/${r}`, ...[...seats].map((p) => `duelDecks/${r}~${p}`)]), ...[...seats].map((p) => `users/${p}`), ...dealt]);
  const mine = (k) => keys.has(k);
  const players = Object.fromEntries([...new Set([...people, ...seats])].map((p) => [p, `${p}@example.test`]));
  const start = pack.trim(plain(Object.fromEntries(Object.entries(s.start).filter(([k]) => mine(k)).map(([k, v]) => [k, k.startsWith('users/') ? { username: v.username, email: players[v.username], decks: [] } : v]))));
  const out = { label: s.label, players, start, writes: pack.trim(plain(s.writes)) };
  const now = await replay(out);
  const wrong = Object.keys(now.end).filter((k) => canonical(now.end[k]) !== canonical(end[k]));
  const bad = s.writes.findIndex((w, i) => w.status !== now.statuses[i]);
  if (wrong.length || bad >= 0) return `NOT saved, the replay differs: ${wrong.join(', ')}${bad >= 0 ? ` (write ${bad + 1}: ${s.writes[bad].status} then ${now.statuses[bad]})` : ''}`;
  const file = `${s.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
  save(file, { ...out, writes: out.writes.map((w, i) => ({ ...w, hash: now.hashes[i] })), end: now.end }, pack);
  return `${file}: ${s.writes.length} writes`;
}

const send = (req, body) => new Promise((resolve, reject) => {
  const out = http.request({ host: '127.0.0.1', port: inner, method: req.method, path: req.url, headers: req.headers }, (res) => {
    const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => resolve({ res, body: Buffer.concat(parts) }));
  });
  out.on('error', reject); out.end(body);
});
let queue = Promise.resolve(); // one change at a time, so the order is known
const proxy = http.createServer(async (req, res) => {
  const parts = []; for await (const d of req) parts.push(d);
  const body = Buffer.concat(parts);
  const answer = (r) => { res.writeHead(r.res.statusCode, r.res.headers); res.end(r.body); };
  try {
    if (req.url === '/__scene') {
      const { label } = JSON.parse(body.toString() || '{}');
      queue = queue.then(async () => { const said = await finish().catch((e) => `NOT saved: ${e.message}`); if (said) console.log(said); scene = label ? { label, start: documents(app.db), writes: [] } : null; res.end(JSON.stringify({ said })); });
      return;
    }
    if (!RECORDED(req)) { answer(await send(req, body)); return; }
    queue = queue.then(async () => {
      const by = await usernameOf(req);
      const at = Date.now();
      const r = await hold(at, () => send(req, body));
      if (scene) scene.writes.push({ at, by, method: req.method, path: req.url, body: body.length ? JSON.parse(body.toString()) : undefined, status: r.res.statusCode });
      answer(r);
    }).catch((e) => { console.error(e.message); res.destroy(); });
  } catch (e) { console.error(e.message); res.destroy(); }
});
proxy.on('upgrade', (req, socket, head) => {
  const to = net.connect(inner, '127.0.0.1', () => {
    to.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    to.write(head); socket.pipe(to); to.pipe(socket);
  });
  for (const [a, b] of [[socket, to], [to, socket]]) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); }
});
proxy.listen(PORT, '127.0.0.1', () => console.log(`Recording server on http://localhost:${PORT} (data: ${DATA_DIR})`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await app.close(); process.exit(0); });
