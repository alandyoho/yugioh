// Recorded duels: what two real screens (or a screen and the practice bot) sent the server, kept in
// test/fixtures/duel-scenes/*.json and sent again by test/duel-scenes.test.js, which checks that
// the duel comes out the same. New ones are made by scripts/record-duels.js.
//
//   { label, players: { username: email }, start: { 'rooms/x': doc, 'duelDecks/x~y': doc, ... },
//     writes: [{ at, by, method, path, body, status, hash }], end: { same documents } }
//     at      the clock while the server handled it; hash: the documents just after it
//   Cards are stored as the ways they differ from the card library, so no card text or picture is
//   kept: packed({ id, ... }) -> { $card: id, $as: which printed settings it had, ...the rest }.
//
// The server's clock and Math.random are fixed for each write (hold), so shuffles, coin tosses and
// dice come out as they did when it was recorded.
import { uidsFrom, copiesIn } from '../../shared/copies.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../src/server.js';

export const DIR = fileURLToPath(new URL('../fixtures/duel-scenes/', import.meta.url));
export const COLLECTIONS = ['rooms', 'duelDecks', 'decks', 'users'];
const PICTURES = new Set(['card_images', 'card_sets', 'card_prices', 'image', 'imageURL', 'banlist_info', 'file', 'small', 'cover', 'ygoprodeck_url']);
const TEXTS = ['desc', 'pend_desc', 'monster_desc'];

const sorted = (v) => (Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
export const canonical = (v) => JSON.stringify(sorted(v));
const hash = (v) => crypto.createHash('sha256').update(canonical(v)).digest('hex').slice(0, 12);

// Without pictures: they're links to whichever server the screens were using.
export function plain(v) {
  if (Array.isArray(v)) return v.map(plain);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !PICTURES.has(k)).map(([k, x]) => [k, plain(x)]));
}
export function packer(library) {
  const byId = new Map(library.map((c) => [c.id, plain(c)]));
  const pack = (v) => {
    if (Array.isArray(v)) return v.map(pack);
    if (!v || typeof v !== 'object') return v;
    const card = typeof v.id === 'number' && byId.get(v.id);
    if (!card || typeof v.name !== 'string') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
    const same = Object.keys(v).filter((k) => k !== 'id' && k in card && canonical(card[k]) === canonical(v[k]));
    return { $card: v.id, $as: same.sort().join(' '), ...Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'id' && !same.includes(k)).map(([k, x]) => [k, pack(x)])) };
  };
  const unpack = (v) => {
    if (Array.isArray(v)) return v.map(unpack);
    if (!v || typeof v !== 'object') return v;
    if (v.$card === undefined) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]));
    const { $card, $as, ...rest } = v;
    const card = byId.get($card);
    if (!card) throw new Error(`card ${$card} isn't in the library`);
    return { id: $card, ...Object.fromEntries($as.split(' ').filter(Boolean).map((k) => [k, structuredClone(card[k])])), ...unpack(rest) };
  };
  // Without any text of a card worded differently here (an older printing, or a card that isn't in
  // the library): it couldn't be left out by packing.
  const trim = (v) => {
    if (Array.isArray(v)) return v.map(trim);
    if (!v || typeof v !== 'object') return v;
    const card = typeof v.id === 'number' && typeof v.name === 'string' ? byId.get(v.id) || {} : null;
    return Object.fromEntries(Object.entries(v).filter(([k, x]) => !(card && TEXTS.includes(k) && x !== card[k])).map(([k, x]) => [k, trim(x)]));
  };
  return { pack, unpack, trim };
}

// Runs fn with Date.now(), Math.random() and the uids given to cards (shared/copies.js) fixed by `at`.
const realNow = Date.now, realRandom = Math.random;
export async function hold(at, fn) {
  let seed = at % 2147483647 || 1;
  Date.now = () => at;
  Math.random = () => { seed = (seed * 48271) % 2147483647; return (seed - 1) / 2147483646; };
  let given = at % 2147483647 || 1;
  uidsFrom((n) => Array.from({ length: n }, () => { given = (given * 69621) % 2147483647; return (given >> 8) & 255; }));
  try { return await fn(); } finally { Date.now = realNow; Math.random = realRandom; uidsFrom(null); }
}

// The documents a duel is made of.
export function documents(db) {
  const out = {};
  for (const c of COLLECTIONS) for (const { id, data } of db.listDocuments(c)) out[`${c}/${id}`] = plain(data);
  return out;
}
const duelOf = (docs) => Object.fromEntries(Object.entries(docs).filter(([k]) => /^(rooms|duelDecks)\//.test(k)));

// Sends a scene's writes to a new server. Returns { hashes, statuses, doubled, end }.
//   engine   the actions the duel engine is on for
//   instead  (write, room) => the write to send in its place, or null to leave it out
export async function replay(scene, { engine = null, instead = (w) => w } = {}) {
  const app = createServer({ dataDir: ':memory:', engine, log: { log() {}, warn() {}, error() {} }, startBot: () => ({ on() {}, kill() {}, exitCode: 0, killed: true }) });
  const address = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${address.port}`;
  const post = (path, body, token, method = 'POST') => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  try {
    const tokens = {};
    for (const [name, email] of Object.entries(scene.players)) {
      const res = await (await post('/auth/signup', { email, password: 'secret123' })).json();
      if (!res.token) throw new Error(`couldn't sign up ${name}: ${JSON.stringify(res)}`);
      tokens[name] = res.token;
    }
    for (const [key, data] of Object.entries(scene.start)) {
      const i = key.indexOf('/');
      app.db.putDocument(key.slice(0, i), key.slice(i + 1), structuredClone(data));
    }
    const hashes = [], statuses = [], doubled = [];
    for (const written of scene.writes) {
      const w = instead(written, app.db.getDocument('rooms', written.body.host || written.path.split('/').pop()));
      if (!w) continue;
      const res = await hold(w.at, async () => { const r = await post(w.path, w.body, tokens[w.by], w.method); await r.arrayBuffer(); return r; });
      statuses.push(res.status);
      const docs = duelOf(documents(app.db));
      hashes.push(hash(docs));
      // No copy of a card may be in two places.
      for (const { id, data } of app.db.listDocuments('rooms')) {
        const uids = copiesIn(data, Object.entries(docs).filter(([k]) => k.startsWith(`duelDecks/${id}~`)).map(([, d]) => d)).filter((c) => c.uid);
        const twice = uids.find((c, i) => uids.findIndex((x) => x.uid === c.uid) !== i);
        if (twice) doubled.push(`write ${hashes.length}: ${twice.name}`);
      }
    }
    // What the server itself wrote down about cards (evidence.js): copies doubled or lost. What it
    // was still waiting on is written down first, as when a room closes.
    for (const { id } of app.db.listDocuments('rooms')) app.evidence.forgetCards(id);
    return { hashes, statuses, doubled, cards: app.evidence.recent.cards.slice(), end: duelOf(documents(app.db)) };
  } finally { await app.close(); }
}

export const names = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort() : []);
export const load = (file, { unpack }) => unpack(JSON.parse(fs.readFileSync(DIR + file, 'utf8')));
export function save(file, scene, { pack }) {
  fs.mkdirSync(DIR, { recursive: true });
  const { writes, start, end, ...head } = pack(scene);
  const list = (o) => Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  fs.writeFileSync(DIR + file, `{\n${Object.entries(head).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}\n"start": {\n${list(start)}\n},\n"writes": [\n${writes.map((w) => `  ${JSON.stringify(w)}`).join(',\n')}\n],\n"end": {\n${list(end)}\n}\n}\n`);
}
