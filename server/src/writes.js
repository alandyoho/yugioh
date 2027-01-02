// Safe writes to a duel room.
//
// Numbers: every change to a room raises room.rev by one (stamp). An app sends the number it last
// saw with each change, so the server can tell when it was working from an older room.
//
// Repeats: each change also has an id. When an answer is lost on the way back, the app sends the
// change again with the same id, and the server answers without doing it twice (room_actions, kept
// ten minutes).
//
// Conflicts: for now they're only noted, in data/write-conflicts.jsonl, never refused. A change to a
// part of the room ("hostBoard.m1", "duel.phase") is noted when
//   outdated  someone else changed that part after the number the app last saw (for a zone or pile,
//             only when that would lose a card or undo what they did: see undoes), or
//   reverts   it puts back what someone else changed in a zone or pile a moment ago. The number
//             alone misses this: a screen can see the new room while an effect started on the old one.
// The notes hold no names or cards: who as host, guest or server, which parts, and the fields sent.
//
// Sent in the body of a change as _write: { id, seen, app, code }. Apps from before this send none.
// code: which code the phone runs (evidence.js keeps it with who changed what); app: the number of
// this way of writing. Every save also stamps the room's shape, room.v (evidence.js ROOM_FORMAT).
import fs from 'node:fs';
import path from 'node:path';
import { copiesIn } from '../shared/copies.js';
import { ROOM_FORMAT, codeOf } from './evidence.js';

export const KEEP_ACTIONS_MS = 10 * 60_000;
const RECENT_MS = 3 * 60_000;
const MAX_LOG = 2 * 1024 * 1024;
// (duel.resolving only says that someone is carrying an effect out: either screen may write it last.)
const QUIET = new Set(['rev', 'engine', 'lastSeen', 'duel.log', 'duel.event', 'duel.resolving']);
const ROWS = new Set(['m1', 'st']), PILES = new Set(['hand', 'graveyard', 'banishedZone']);

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : plain(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const text = (v) => JSON.stringify(sorted(v)) ?? 'null';
// Without what the server adds to a card for its own use.
const bare = (v) => (Array.isArray(v) ? v.map(bare) : plain(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'uid' && k !== 'stay').map(([k, x]) => [k, bare(x)])) : v);
const cardOf = (slot) => { const c = slot && plain(slot.card) ? slot.card : slot; return c && c.exists !== false && c.id != null ? c : null; };
// The copies in a zone or pile. (In a pile, a card says exists: false: it isn't on the field.)
const uidsIn = (kind, list) => (Array.isArray(list) ? list : []).map((s) => (PILES.has(kind) ? s : cardOf(s))).map((c) => c && c.uid).filter(Boolean);

// The room as its parts: { 'hostBoard.m1': [...], 'duel.phase': 'main1', opponent: 'x', ... }.
export function partsOf(room) {
  const out = {};
  for (const [k, v] of Object.entries(room || {})) {
    if (plain(v)) for (const [k2, v2] of Object.entries(v)) out[`${k}.${k2}`] = v2;
    else out[k] = v;
  }
  return out;
}
// The parts a change writes whole. Adding to a list, or the server's clock, can't undo anything.
export function writtenParts(fields, next) {
  const now = partsOf(next), out = [];
  for (const [key, value] of Object.entries(fields || {})) {
    if (plain(value) && typeof value.__op === 'string' && value.__op !== 'delete') continue;
    const part = key.split('.').slice(0, 2).join('.');
    if (key.includes('.') || !plain(value)) out.push(part);
    else out.push(...Object.keys(now).filter((p) => p.startsWith(`${key}.`)));
  }
  return [...new Set(out)].filter((p) => !QUIET.has(p));
}

// Whether `written` puts back a card that left from `was` to `now`: in its zone exactly as it was, or
// in the pile it had left. (A card that arrived and is gone again isn't: it may just have been used.)
export function reverts(part, was, now, written) {
  const kind = part.split('.')[1];
  if (!Array.isArray(was) || !Array.isArray(now) || !Array.isArray(written)) return false;
  if (ROWS.has(kind)) {
    return was.some((slot, i) => {
      const a = cardOf(slot), b = cardOf(now[i]);
      return !!a && !(b && (a.uid && b.uid ? a.uid === b.uid : a.id === b.id)) && text(slot) === text(written[i]);
    });
  }
  if (!PILES.has(kind)) return false;
  const uids = (list) => new Set(list.map((c) => c && c.uid).filter(Boolean));
  const b = uids(now), w = uids(written);
  return [...uids(was)].some((u) => !b.has(u) && w.has(u));
}

// Whether the cards put back really came back: each was somewhere else on the boards just before (Treeborn
// Frog, Summoned from the graveyard and then Tributed; an Xyz material detached) and this change
// moves it from there. A change made from an older room leaves it in both places instead.
export function cameBack(part, was, previous, next, written) {
  const [board, kind] = part.split('.');
  const here = new Set(uidsIn(kind, previous && previous[board] && previous[board][kind])), sent = new Set(uidsIn(kind, written));
  const back = uidsIn(kind, was).filter((u) => !here.has(u) && sent.has(u));
  const count = (room) => copiesIn(room).reduce((m, c) => m.set(c.uid, (m.get(c.uid) || 0) + 1), new Map());
  const before = count(previous), after = count(next);
  return back.length > 0 && back.every((u) => before.get(u) >= 1 && after.get(u) === 1);
}

// Whether `written`, sent without having seen the change from `was` to `now`, loses a card that arrived
// in that zone or pile (it's nowhere in the room afterwards), or puts a card in a zone back as it was
// (turned, or with other counters). Anything else both players wrote is still there.
export function undoes(part, was, now, written, next) {
  const kind = part.split('.')[1];
  if (!ROWS.has(kind) && !PILES.has(kind)) return true; // LP, the phase, a window: the last one wins
  const had = new Set(uidsIn(kind, was)), left = new Set(copiesIn(next).map((c) => c.uid));
  if (uidsIn(kind, now).some((u) => !had.has(u) && !left.has(u))) return true;
  if (!ROWS.has(kind) || !Array.isArray(was) || !Array.isArray(now) || !Array.isArray(written)) return false;
  return was.some((slot, i) => {
    const a = cardOf(slot), b = cardOf(now[i]);
    return !!a && !!b && a.uid === b.uid && text(bare(slot)) !== text(bare(now[i])) && text(bare(slot)) === text(bare(written[i]));
  });
}

//   engine  () => the actions phones send to the engine (engine/store.js): the room says which (room.engine)
//   evidence  where each change is written down (evidence.js), or none
export function createWrites({ db, dataDir, now = Date.now, log = console, engine = () => [], evidence = null }) {
  const history = new Map(); // host -> { part: [{ rev, at, by, knows, was }] }
  const conflicts = [];
  const olderApps = new Set();
  const file = dataDir && dataDir !== ':memory:' ? path.join(dataDir, 'write-conflicts.jsonl') : null;
  const find = db.raw.prepare('SELECT result FROM room_actions WHERE id = ?');
  const add = db.raw.prepare('INSERT INTO room_actions (id, at, result) VALUES (?, ?, ?)');
  const prune = db.raw.prepare('DELETE FROM room_actions WHERE at < ?');

  const roleOf = (room, name) => (!name ? 'server' : room && name === room.host ? 'host' : room && name === room.opponent ? 'guest' : 'other');
  const note = (entry) => {
    conflicts.push(entry);
    if (conflicts.length > 200) conflicts.shift();
    if (!file) return;
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_LOG) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
    } catch (err) { log.error?.('Could not note a write conflict:', err.message); }
  };

  return {
    conflicts,
    // The _write of a request, checked: { id, seen, app }, with nothing for an older app.
    read(body, who) {
      const w = body && plain(body._write) ? body._write : {};
      if (!w.app && who && !olderApps.has(who)) { olderApps.add(who); log.log?.('A player is using an app from before numbered changes'); }
      return {
        id: typeof w.id === 'string' && /^[\w-]{8,64}$/.test(w.id) ? w.id : null,
        seen: Number.isInteger(w.seen) ? w.seen : null,
        app: Number.isInteger(w.app) ? w.app : 1,
        code: codeOf(w.code),
      };
    },
    // The answer already given to this change: { result }, or null when it's new. `who` keeps one
    // account's ids apart from another's. Call both inside the change's transaction.
    done(who, id) {
      const row = id ? find.get(`${who}|${id}`) : null;
      return row ? { result: row.result === null ? null : JSON.parse(row.result) } : null;
    },
    remember(who, id, result = null) {
      if (!id) return;
      prune.run(now() - KEEP_ACTIONS_MS);
      add.run(`${who}|${id}`, now(), result === null ? null : JSON.stringify(result));
    },
    // Saves the room under its next number, and notes what changed and any conflict.
    //   by      the player whose change it is; fields: what they sent
    //   told    parts the answer tells them about (a draw answers the new hand)
    //   code    the app's code (read above); route: which kind of request it came by
    //   who     the account that asked, when it isn't `by` (someone joining; a rematch): only for
    //           what is written down about the change (evidence.js)
    save(host, previous, next, { by = null, fields = {}, seen = null, app = 1, told = [], code = null, route = null, who = null } = {}) {
      const rev = (Number(previous && previous.rev) || 0) + 1;
      const { engine: _, ...rest } = next, on = engine();
      const saved = { ...rest, rev, v: ROOM_FORMAT, ...(on.length ? { engine: on } : {}) };
      db.putDocument('rooms', host, saved);
      const at = now();
      const fresh = !previous || (previous.duel?.startedAt ?? null) !== (next.duel?.startedAt ?? null);
      if (fresh || !history.has(host)) history.set(host, {});
      if (history.size > 200) history.delete(history.keys().next().value);
      const parts = history.get(host), before = partsOf(previous), after = partsOf(saved), sent = partsOf(undot(fields));

      if (!fresh && by) {
        const outdated = [], putBack = [], changedBy = new Set();
        for (const part of writtenParts(fields, next)) {
          if (text(sent[part]) === text(before[part])) continue; // nothing would change
          const others = (parts[part] || []).filter((c) => c.knows !== by && c.at > at - RECENT_MS);
          const late = seen === null ? [] : others.filter((c) => c.rev > seen);
          const back = others.filter((c) => reverts(part, c.was, before[part], sent[part]) && !cameBack(part, c.was, previous, next, sent[part]));
          if (late.length && (back.some((c) => late.includes(c)) || undoes(part, late[0].was, before[part], sent[part], next))) outdated.push(part);
          if (back.length) putBack.push(part);
          if (outdated.includes(part) || back.length) for (const c of [...late, ...back]) changedBy.add(roleOf(previous, c.by));
        }
        if (outdated.length || putBack.length) {
          const duel = previous.duel || {};
          note({ at, duel: duel.startedAt ?? null, turn: duel.turn ?? null, phase: duel.phase ?? null, by: roleOf(previous, by), changedBy: [...changedBy], outdated, reverts: putBack, sent: Object.keys(fields).filter((k) => /^(duel|hostBoard|guestBoard)\b/.test(k)).slice(0, 12), seen, rev, app });
        }
      }

      const changed = [];
      for (const part of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (QUIET.has(part) || part === 'v' || text(before[part]) === text(after[part])) continue;
        changed.push(part);
        // The player who wrote it knows it, unless a rule changed it further.
        const mine = by && (told.includes(part) || (part in sent && text(bare(sent[part])) === text(bare(after[part]))));
        parts[part] = [...(parts[part] || []), { rev, at, by: mine ? by : null, knows: mine ? by : null, was: before[part] }].slice(-6);
      }
      // (Not a change to the quiet parts alone: a screen saying it is still there, every few seconds.)
      if (evidence && (changed.length || !previous)) evidence.wrote(host, previous, saved, { by: by || who, code: by || who ? code : null, route, parts: changed.sort() });
      return saved;
    },
    forget(host) { history.delete(host); },
  };
}

// { 'hostBoard.m1': x } -> { hostBoard: { m1: x } }, so sent parts are named like the room's.
function undot(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields || {})) {
    const [a, b, ...more] = key.split('.');
    if (b === undefined) out[a] = value;
    else if (!more.length) out[a] = { ...(plain(out[a]) ? out[a] : {}), [b]: value };
  }
  return out;
}
