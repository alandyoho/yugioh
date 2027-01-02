// Getting a duel going again when it's waiting for something that isn't coming: a phone that was
// closed in the middle of an effect, a write that was lost, a window nobody has on screen.
//
// Either player writes duel.unstick: { at } (a plain room write; who wrote it is what the server
// knows, never what the body says). The server clears the one thing the duel is waiting on, in the
// way that lets every screen and the bot carry on, says so in the Duel Log, and notes it in
// duel.unstuck: { by, at, what, name, on } for both screens to show. Only the server writes that.
//
// What is cleared, the first of these that's there:
//   link     a Chain link its player's phone is carrying out (pendingActivation.resolving): it's
//            skipped, and the rest of the Chain resolves.
//   window   an open response window (pendingActivation): it counts as passed.
//   choice   a question to the other player (pendingChoice): closed with no answer, and the effect
//            that asked carries on as its card says for "no answer".
//   summon   a Summon's response window (pendingSummon): closed, no response.
//   attack   an attack that never finished (pendingAttack): ended without battle.
//   effect   the note that someone is carrying an effect out (duel.resolving).
//
// So that it isn't a way to skip the other player's answer: what waits on the other player can only
// be cleared once the duel has waited on them for a minute, by the server's clock (duel.waiting,
// stamped by the server when the duel starts waiting: not a time a phone wrote). What waits on
// you, you can clear at once, when that is no more than declining: not a question you were asked,
// which has to be answered (Creature Swap would do nothing).
// A request may say what it means (what, of): it clears that, or nothing.
import { sameCopy } from './copies.js';

export const UNSTICK_AFTER = 60 * 1000;

const otherBoard = (board) => (board === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const playerOf = (room, board) => (board === 'hostBoard' ? room.host : room.opponent);
const rival = (room, name) => (name === room.host ? room.opponent : room.host);
const text = (v) => (typeof v === 'string' ? v.slice(0, 80) : null);

// What the duel is waiting on: { what, name, on (the player it waits for), at } or null.
export function stuckOn(room) {
  const duel = room && room.duel;
  if (!duel || duel.result || !room.host || !room.opponent) return null;
  const p = duel.pendingActivation;
  const c = duel.pendingChoice;
  // A question still to be answered comes first: the effect that asked it (a Chain link, perhaps) waits on it.
  if (c && !(duel.choiceAnswer && duel.choiceAnswer.at === c.at)) return { what: 'choice', name: text(c.name), on: c.chooser || rival(room, c.by), at: c.at, asked: true };
  if (p && p.resolving) {
    const link = [...(Array.isArray(p.chain) ? p.chain : []), p].find((l) => l && l.at === p.resolving) || {};
    return { what: 'link', name: text(link.response || link.name), on: link.by || null, at: p.resolving };
  }
  if (p) return { what: 'window', name: text(p.response || p.name), on: p.board ? playerOf(room, otherBoard(p.board)) : rival(room, p.by), at: p.at };
  // Answered, and the phone that asked never read it: it's that player's effect that is waiting.
  if (c) return { what: 'choice', name: text(c.name), on: c.by || null, at: c.at };
  const s = duel.pendingSummon;
  if (s) return { what: 'summon', name: text(((s.summons || [])[0] || {}).name), on: rival(room, s.by), at: s.at };
  const a = duel.pendingAttack;
  if (a) return { what: 'attack', name: text(a.attackerName), on: ['declared', 'responding'].includes(a.status) ? rival(room, a.by) : a.by, at: a.at };
  const r = duel.resolving;
  if (r) return { what: 'effect', name: text(r.name), on: r.by || null, at: r.at };
  return null;
}

// The server's note of what the duel waits on and since when (server/src/rules.js, on every write).
const sameWait = (w, stuck) => !!w && w.what === stuck.what && (w.at ?? null) === (stuck.at ?? null) && (w.on ?? null) === (stuck.on ?? null);
export function stampWaiting(previous, room, now = Date.now()) {
  if (!room || !room.duel) return room;
  const stuck = stuckOn(room);
  const was = previous && previous.duel && previous.duel.waiting;
  const { waiting: _theirs, ...duel } = room.duel;
  if (stuck) duel.waiting = sameWait(was, stuck) && Number.isFinite(was.since) ? was : { what: stuck.what, at: stuck.at ?? null, on: stuck.on ?? null, since: now };
  return { ...room, duel };
}

// Since when the duel has waited on it: the server's stamp. (A duel from before the stamp: its own
// time, or the last line of the Duel Log for an attack, which has none.)
function since(room, stuck, now) {
  const w = room.duel.waiting;
  if (sameWait(w, stuck) && Number.isFinite(w.since)) return Math.min(w.since, now);
  const log = (room.duel.log || []).at(-1);
  const at = Number.isFinite(stuck.at) ? stuck.at : log && Number.isFinite(log.at) ? log.at : 0;
  return Math.min(at, now); // a phone's clock that runs ahead doesn't make it wait longer
}

// Can this player clear it now? { ...stuck, wait } with wait in ms (0: yes), or null when nothing is stuck
// or they aren't in this duel.
export function unstickable(room, me, now = Date.now()) {
  const stuck = stuckOn(room);
  if (!stuck || !me || (me !== room.host && me !== room.opponent)) return null;
  if (stuck.asked && stuck.on === me) return null; // yours to answer, not to close
  return { ...stuck, wait: stuck.on === me ? 0 : Math.max(0, UNSTICK_AFTER - (now - since(room, stuck, now))) };
}

const LINES = {
  link: (s, by) => `${by} skipped ${s.name || 'a Chain link'}, which ${s.on === by ? 'they were' : `${s.on || 'the other player'} was`} carrying out: the duel was stuck on it.`,
  window: (s, by) => (s.on === by ? `${by} didn't respond${s.name ? ` to ${s.name}` : ''}.` : `${by} stopped waiting for ${s.on || 'the other player'} to respond${s.name ? ` to ${s.name}` : ''}: the duel was stuck. It counts as no response.`),
  choice: (s, by) => `${by} closed the choice for ${s.name || 'an effect'} that ${s.on === by ? 'they were' : `${s.on || 'the other player'} was`} asked to make: the duel was stuck on it. It counts as no answer.`,
  summon: (s, by) => (s.on === by ? `${by} didn't respond to the Summon.` : `${by} stopped waiting for ${s.on || 'the other player'} to respond to the Summon${s.name ? ` of ${s.name}` : ''}: the duel was stuck.`),
  attack: (s, by) => `${by} ended the attack${s.name ? ` of ${s.name}` : ''} without a battle: the duel was stuck on it.`,
  effect: (s, by) => `${by} cleared the note that ${s.on === by ? 'they were' : `${s.on || 'the other player'} was`} carrying out ${s.name || 'an effect'}: the duel was stuck on it.`,
};

// The server rule. Runs before the Chain rule, which then resolves what a skipped link or a pass leaves.
export function applyUnstick(previous, next, writer, now = Date.now()) {
  if (!next || !next.duel) return next;
  const was = (previous && previous.duel) || {};
  const sameDuel = (was.startedAt ?? null) === (next.duel.startedAt ?? null);
  const { unstick: asked, unstuck: _theirs, ...duel } = next.duel;
  if (sameDuel && was.unstuck) duel.unstuck = was.unstuck;
  const out = { ...next, duel };
  // Asked again with the same time (a write sent twice): once is enough.
  if (!asked || typeof asked !== 'object' || !sameDuel || (was.unstuck && was.unstuck.asked === asked.at)) return out;
  // What was stuck before this write: a write can't bring its own window and clear it.
  const able = unstickable(previous, writer, now);
  const stuck = able && stuckOn(out);
  if (!able || able.wait > 0 || !stuck || stuck.what !== able.what || stuck.at !== able.at) return out;
  // What the player was shown when they confirmed: not whatever is stuck by the time it arrives.
  if (asked.what != null && (asked.what !== able.what || (asked.of ?? null) !== (able.at ?? null))) return out;
  const p = duel.pendingActivation;
  if (stuck.what === 'link') {
    duel.pendingActivation = { ...p, resolving: null, resolved: [...(Array.isArray(p.resolved) ? p.resolved : []), p.resolving] };
    // Its Spell or Trap, face-up since it was activated, goes to the graveyard as it would have
    // after resolving (not one that stays on the field).
    const link = [...(Array.isArray(p.chain) ? p.chain : []), p].find((l) => l && l.at === p.resolving) || {};
    const board = out[link.board], here = board && link.zone === 'spelltraps' && Array.isArray(board.st) ? board.st[link.index] : null;
    if (here && here.exists && !here.set && sameCopy(here, link) && /Spell|Trap/.test(here.type || '') && !['Continuous', 'Equip', 'Field'].includes(here.race)) {
      const st = [...board.st];
      st[link.index] = { card: { defenseMode: false, exists: false } };
      out[link.board] = { ...board, st, graveyard: [...(board.graveyard || []), { ...here, exists: false, set: false, defensePosition: false }] };
    }
  }
  else if (stuck.what === 'window') duel.pendingActivation = { ...p, passed: true };
  else if (stuck.what === 'choice') duel.pendingChoice = null;
  else if (stuck.what === 'summon') duel.pendingSummon = null;
  else if (stuck.what === 'attack') duel.pendingAttack = null;
  else duel.resolving = null;
  duel.unstuck = { by: writer, at: now, asked: asked.at ?? null, what: stuck.what, name: stuck.name, on: stuck.on };
  duel.log = [...(duel.log || []), { at: now, text: LINES[stuck.what](stuck, writer) }].slice(-200);
  return out;
}
