// What the server writes down so that a problem in a duel can be looked at afterwards (M0).
// None of it changes a duel, and a failure to write any of it never stops a move.
//
//   Who wrote what   room_writes (SQLite): one row per change to a room
//                      room, rev, at, who, role, code, route, parts
//                    who: the player, from the account that was signed in (never what the phone
//                    says), or null for the server itself; role: host, guest, other or server;
//                    code: the app version the phone says it runs (its _write.code: "b56 built-in",
//                    "b56 2027-01-02T07:56Z", "b56 web", "bot"; backend/client.js codeStamp), or, for
//                    a request that doesn't say (a draw offer, a nudge, a rematch), the code of
//                    that player's last change to the room; parts: the parts of the room that changed.
//                    Kept KEEP_WRITES_MS.
//   Cards            data/card-problems.jsonl: a copy of a card that is in two places (doubled), or
//                    that was in the duel and is nowhere (lost), once that has lasted: one line
//                    each, with the change it began at (since: who as host or guest, their code,
//                    the kind of request, the parts changed), and a second line if it mended
//                    itself. Tokens come and go. Checked against the boards and both stored Decks.
//   Errors           data/server-errors.jsonl: anything that went wrong on the server that wasn't an
//                    answer to a request: where, the room, who (as host or guest), their app's
//                    code, and the stack (without this computer's folders).
//
// A room is named after its host, so these do hold that name; when an account is deleted,
// forgetPlayer takes out everything about its rooms, from the table and from both files.
//
// Both files are turned over at MAX_FILE (one older copy kept, .1). Read them with
// scripts/evidence.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copiesIn } from '../shared/copies.js';

// The shape of a saved room. Raise it when a change means an older room must be read differently;
// writes.js stamps it on every save (room.v), so a room says which shape it was last saved in.
export const ROOM_FORMAT = 1;

export const KEEP_WRITES_MS = 14 * 24 * 3600_000;
const PRUNE_EVERY_MS = 3600_000;
const MAX_FILE = 2 * 1024 * 1024;
const MAX_PARTS = 40;
// How long a copy may be missing or in two places before it is written down (see cards below).
export const SETTLE_MS = 60_000;
const RECENT = 100;
const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A line of a stack or a message without this computer's folders: the server's own files as
// src/..., anything else under the home folder as ~/...
export function withoutFolders(text, { root = SERVER_DIR, home = os.homedir() } = {}) {
  let out = String(text);
  for (const [dir, to] of [[root, ''], [home, '~/']]) {
    if (!dir || dir === '/') continue;
    const d = dir.replace(/\/+$/, '');
    out = out.split(`file://${d}/`).join(to).split(`${d}/`).join(to);
  }
  return out;
}
// A part of a room, as it is written down: a plain name, or '?' (a phone chooses the names).
const partName = (p) => (typeof p === 'string' && /^[\w.$~-]{1,48}$/.test(p) ? p : '?');
// A room is the host's name, or that name and ~N for another room of theirs.
const roomOf = (name) => (room) => typeof room === 'string' && (room === name || room.startsWith(`${name}~`));

// What a phone may say of its own code: short and plain, or nothing.
export const codeOf = (v) => (typeof v === 'string' && /^[\w .:+-]{1,48}$/.test(v) ? v : null);

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const roleOf = (room, who) => (!who ? 'server' : room && who === room.host ? 'host' : room && who === room.opponent ? 'guest' : 'other');
const ZONES = ['m1', 'st', 'hand', 'graveyard', 'banishedZone'];

// Where every copy in the duel is: Map uid -> [{ id, name, token, at }], at: 'hostBoard.hand',
// 'hostBoard.m1 (material)', 'host Deck', 'guest Extra Deck'.
export function census(room, decks = {}) {
  const found = new Map();
  const add = (c, at) => {
    if (!c || typeof c !== 'object' || typeof c.name !== 'string' || !c.name || !c.uid) return;
    found.set(c.uid, [...(found.get(c.uid) || []), { id: c.id ?? null, name: c.name, token: !!c.isToken || /Token/.test(c.type || ''), at }]);
  };
  for (const board of ['hostBoard', 'guestBoard']) {
    for (const zone of ZONES) {
      for (const slot of (room && room[board] && Array.isArray(room[board][zone]) ? room[board][zone] : [])) {
        const c = slot && plain(slot.card) ? slot.card : slot;
        add(c, `${board}.${zone}`);
        for (const m of (c && Array.isArray(c.xyzMaterials) ? c.xyzMaterials : [])) add(m && plain(m.card) ? m.card : m, `${board}.${zone} (material)`);
      }
    }
  }
  for (const [role, stored] of Object.entries(decks)) {
    for (const [pile, label] of [['mainDeck', 'Deck'], ['extraDeck', 'Extra Deck']]) for (const c of (stored && Array.isArray(stored[pile]) ? stored[pile] : [])) add(c, `${role} ${label}`);
  }
  return found;
}
// now: the clock; read each time, so a test that holds Date.now holds this too.
export function createEvidence({ db, dataDir, now = () => Date.now(), log = console } = {}) {
  const dir = dataDir && dataDir !== ':memory:' ? dataDir : null;
  const files = { cards: dir && path.join(dir, 'card-problems.jsonl'), errors: dir && path.join(dir, 'server-errors.jsonl') };
  const recent = { cards: [], errors: [] }; // the latest of each, for tests and a quick look
  const keep = (kind, entry) => {
    recent[kind].push(entry);
    if (recent[kind].length > RECENT) recent[kind].shift();
    const file = files[kind];
    if (!file) return;
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_FILE) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
    } catch (err) { log.error?.(`Could not write to ${path.basename(file)}:`, err.message); }
  };
  // Nothing here may stop a move. One exception: SQLite undoes a whole transaction by itself on
  // some errors (a full disk). Then the room's change is already gone, and the caller must hear
  // of it, or what it does next would be saved without the change it belongs to.
  const safely = (what, fn) => {
    const inside = db.raw.isTransaction === true;
    try { return fn(); } catch (err) {
      try { log.error?.(`Could not ${what}:`, err.message); } catch { /* nothing more to do */ }
      if (inside && db.raw.isTransaction === false) throw err;
      return null;
    }
  };
  // The lines of a file (and its older copy) without those about a room.
  const without = (file, gone) => {
    for (const f of [file, `${file}.1`]) {
      if (!f || !fs.existsSync(f)) continue;
      const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
      const kept = lines.filter((l) => { try { return !gone(JSON.parse(l).room); } catch { return true; } });
      if (kept.length !== lines.length) fs.writeFileSync(f, kept.length ? `${kept.join('\n')}\n` : '');
    }
  };

  db.raw.exec('CREATE TABLE IF NOT EXISTS room_writes (room TEXT NOT NULL, rev INTEGER NOT NULL, at INTEGER NOT NULL, who TEXT, role TEXT NOT NULL, code TEXT, route TEXT, parts TEXT NOT NULL)');
  db.raw.exec('CREATE INDEX IF NOT EXISTS room_writes_room ON room_writes (room, rev)');
  db.raw.exec('CREATE INDEX IF NOT EXISTS room_writes_at ON room_writes (at)');
  db.raw.exec('CREATE INDEX IF NOT EXISTS room_writes_who ON room_writes (who)');
  const insert = db.raw.prepare('INSERT INTO room_writes (room, rev, at, who, role, code, route, parts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const prune = db.raw.prepare('DELETE FROM room_writes WHERE at < ?');
  const select = db.raw.prepare('SELECT room, rev, at, who, role, code, route, parts FROM room_writes WHERE room = ? ORDER BY rowid DESC LIMIT ?');
  // Their rooms: the name itself, and name~N (GLOB, since _ and % are letters a name may hold).
  const forget = db.raw.prepare('DELETE FROM room_writes WHERE room = ? OR room GLOB ?');
  const forgetWho = db.raw.prepare('DELETE FROM room_writes WHERE who = ?');
  let prunedAt = -Infinity;

  const counts = new Map(); // room -> { startedAt, host, opponent, known: uid -> place, open: problems not mended }
  const lastCode = new Map(); // room -> { who: code }
  const lastWrite = new Map(); // room -> { rev, by, route, parts }: the change a count of cards follows

  return {
    recent,
    // One change to a room, as it was saved. parts: the parts that changed (writes.js).
    wrote(host, previous, saved, { by = null, code = null, route = null, parts = [] } = {}) {
      safely('note a change to a room', () => {
        const at = now();
        if (at - prunedAt > PRUNE_EVERY_MS || at < prunedAt) { prunedAt = at; prune.run(at - KEEP_WRITES_MS); }
        const named = [...new Set(parts.map(partName))];
        const listed = named.length > MAX_PARTS ? [...named.slice(0, MAX_PARTS), `+${named.length - MAX_PARTS}`] : named;
        const said = codeOf(code);
        insert.run(host, Number(saved && saved.rev) || 0, at, by || null, roleOf(saved && saved.host ? saved : previous, by), said || (by && (lastCode.get(host) || {})[by]) || null, route, listed.join(' '));
        if (by && said) lastCode.set(host, { ...(lastCode.get(host) || {}), [by]: said });
        lastWrite.set(host, { rev: Number(saved && saved.rev) || 0, by: by || null, route, parts: listed });
        if (lastWrite.size > 400) lastWrite.delete(lastWrite.keys().next().value);
        if (lastCode.size > 400) lastCode.delete(lastCode.keys().next().value);
      });
    },
    // The changes to a room, newest first (as they were written: a room opened again starts at 1): [{ rev, at, who, role, code, route, parts: [...] }].
    writesOf(host, limit = 200) {
      return select.all(host, Math.max(1, Math.min(2000, limit))).map((r) => ({ ...r, parts: r.parts ? r.parts.split(' ') : [] }));
    },
    // After a change is saved: is every copy of a card still in one place?
    //   decks  { host: stored Deck, guest: stored Deck }, as they are now
    // A card taken from a Deck is nowhere until the screen's next change puts it down, and one
    // put back is in both places until then: a problem is only written down once it has lasted
    // (SETTLE_MS, or the turn passing), with the change it began at. One that began at a Deck
    // request waits for the turn: the screen may hold the card while it asks the player
    // something, for as long as they take. A duel ending, a player leaving or the room closing
    // is no reason by itself: what is still young then is dropped. If a problem mends itself
    // after it was written down, a second line says so. Returns the lines written now.
    cards(host, room, decks, { closing = false } = {}) {
      return safely('check the cards of a duel', () => {
        const was = counts.get(host);
        const duel = room && room.duel;
        const startedAt = duel ? duel.startedAt ?? null : null;
        const same = !!(was && duel && was.startedAt === startedAt && was.host === room.host && was.opponent === room.opponent);
        const at = now(), written = [];
        const write = (open, more) => {
          const entry = { at, room: host, duel: open.duel, kind: open.kind, uid: open.uid, id: open.id, name: open.name, ...(open.kind === 'lost' ? { was: open.where } : { in: open.where }), since: open.since, ...more };
          keep('cards', entry);
          written.push(entry);
        };
        const told = () => {
          const news = written.filter((e) => !e.mended);
          if (news.length) log.warn?.(`Cards: ${news.filter((e) => e.kind === 'doubled').length} doubled, ${news.filter((e) => e.kind === 'lost').length} lost in ${host}'s room (data/card-problems.jsonl)`);
          return written;
        };
        // The room closed, another duel began, or a player changed: what had lasted is written
        // down as it stood; a card that was only on its way is not.
        if (was && (!same || closing)) {
          for (const open of was.open.values()) if (!open.written && (at - open.since.at >= SETTLE_MS || open.since.turn !== was.turn)) write(open, { why: closing ? 'the room closed' : 'the duel ended' });
        }
        if (!duel || closing) { counts.delete(host); return told(); }
        const state = same ? was : { startedAt, host: room.host, opponent: room.opponent, known: new Map(), open: new Map(), first: true };
        counts.delete(host); counts.set(host, state);
        if (counts.size > 400) counts.delete(counts.keys().next().value);
        const found = census(room, decks);
        const last = lastWrite.get(host) || {};
        const who = last.rev === room.rev ? last.by : null;
        const since = { at, rev: room.rev ?? null, turn: duel.turn ?? null, phase: duel.phase ?? null, by: roleOf(room, who), code: (who && (lastCode.get(host) || {})[who]) || null, route: last.rev === room.rev ? last.route : null, parts: last.rev === room.rev ? last.parts : [] };
        const now_ = new Map();
        for (const [uid, places] of found) if (places.length > 1) now_.set(`doubled:${uid}`, { kind: 'doubled', uid, id: places[0].id, name: places[0].name, where: places.map((p) => p.at) });
        for (const [uid, c] of state.known) if (!found.has(uid) && !c.token) now_.set(`lost:${uid}`, { kind: 'lost', uid, id: c.id, name: c.name, where: c.at });
        for (const [uid, places] of found) state.known.set(uid, places[0]);
        // A Token that is gone is gone for good.
        for (const [uid, c] of state.known) if (c.token && !found.has(uid)) state.known.delete(uid);
        for (const [key, open] of state.open) {
          if (now_.has(key)) continue;
          if (open.written) write(open, { mended: true, after: at - open.since.at });
          state.open.delete(key);
        }
        // The first look at a duel (it began, or the server started again in the middle of it):
        // what is wrong then was so before, and no change can be named for it.
        const began = state.first ? { at, rev: room.rev ?? null, turn: duel.turn ?? null, phase: duel.phase ?? null, by: null, code: null, route: null, parts: [], unknown: 'already so when the server first looked' } : since;
        for (const [key, p] of now_) if (!state.open.has(key)) state.open.set(key, { ...p, duel: startedAt, since: began, written: false });
        state.first = false;
        state.turn = duel.turn ?? null;
        for (const open of state.open.values()) {
          if (open.written) continue;
          const held = /^deck\b/.test(open.since.route || '');
          const why = (duel.turn ?? null) !== open.since.turn ? 'the turn passed' : !held && at - open.since.at >= SETTLE_MS ? 'it lasted' : null;
          if (!why) continue;
          open.written = true;
          write(open, { why, rev: room.rev ?? null });
        }
        return told();
      });
    },
    // Something went wrong that wasn't an answer to a request.
    //   where  'PATCH /db/rooms', 'card rules', 'uncaught'; room, who, code: when known
    error(err, { where = null, room = null, who = null, code = null, ...more } = {}) {
      return safely('note an error', () => {
        const stack = withoutFolders(String((err && err.stack) || err)).split('\n').slice(0, 8).map((l) => l.trim().slice(0, 200));
        // Who as host or guest, not by name.
        const doc = room ? safely('read the room', () => db.getDocument('rooms', room)) : null;
        const entry = { at: now(), where, room, by: who ? roleOf(doc, who) : null, code: codeOf(code) || (room && who && (lastCode.get(room) || {})[who]) || null, message: withoutFolders(String((err && err.message) || err)).slice(0, 300), stack, ...more };
        keep('errors', entry);
        return entry;
      });
    },
    // A room that is gone: what was counted for it. (What was written down of its changes stays
    // until it is old: a problem is often looked into after the room has closed.)
    forgetCards(host) { this.cards(host, null, {}, { closing: true }); lastCode.delete(host); lastWrite.delete(host); },
    // A player who deleted their account: their changes, and everything about their rooms (a
    // room is named after its host), those closed earlier too: from the table and both files.
    forgetPlayer(name, rooms = []) {
      if (!name || typeof name !== 'string') return;
      const theirs = roomOf(name);
      safely('forget a player', () => {
        forgetWho.run(name);
        forget.run(name, `${name.replace(/[[*?]/g, '[$&]')}~*`);
        for (const room of rooms) forget.run(room, room);
        for (const map of [counts, lastCode, lastWrite]) for (const room of [...map.keys()]) if (theirs(room) || rooms.includes(room)) map.delete(room);
        for (const kind of ['cards', 'errors']) {
          recent[kind] = recent[kind].filter((e) => !theirs(e.room));
          if (files[kind]) without(files[kind], theirs);
        }
      });
    },
  };
}
