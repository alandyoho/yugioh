// Zones that can't be used (Ground Collapse, Ghostrick Socuteboss, Dimensionhole, Phantom Dragon).
// duel.blocked: [{ board, row: 'm1' | 'st', index, source: { id, name }, until }], written by the step
// 'blockZones'. until: { kind: 'source' } while that card is face-up on the field, { kind: 'banished', id }
// while that card is banished, { kind: 'named', name, user } while that player controls such a monster.
// The server marks each blocked zone's empty slot (slot.card.blocked: the card's name), so every screen,
// the bot and the steps that look for a free zone (vacant) see it.
import { sameCopy } from './copies.js';
const BOARDS = ['hostBoard', 'guestBoard'];
const SLOTS = [1, 2, 3, 4, 5];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const empty = (blocked) => ({ card: { defenseMode: false, exists: false, ...(blocked ? { blocked } : {}) } });

// A zone with no card that can be used.
export const vacant = (slot) => { const c = cardIn(slot); return !exists(c) && !(c && c.blocked); };
export const ZONE_WORDS = { m1: 'Monster Zone', st: 'Spell & Trap Zone' };
// The zones a 'blockZones' step can choose: [{ board, side, row, index }].
export function blockable(step, { mine, theirs, boardNames }) {
  const sides = step.side === 'either' ? ['mine', 'theirs'] : [step.side || 'theirs'];
  return sides.flatMap((side) => (step.rows || ['m1']).flatMap((row) => SLOTS
    .filter((i) => vacant(((side === 'mine' ? mine : theirs) || {})[row] && (side === 'mine' ? mine : theirs)[row][i]))
    .map((index) => ({ side, board: boardNames[side], row, index }))));
}
export const zoneWords = (z) => `${z.side === 'mine' ? 'Your' : "Your opponent's"} ${ZONE_WORDS[z.row]} ${z.index}`;
// The zones next to a monster it could move to (Senet Switch, Alien Infiltrator).
export const neighbours = (board, index) => [index - 1, index + 1].filter((i) => SLOTS.includes(i) && vacant(((board && board.m1) || [])[i]));
// The two rows face each other, one drawn upside down: zone 1 faces zone 5.
export const facing = (index) => 6 - index;

function holds(room, z) {
  const on = (b, row) => ((room[b] && room[b][row]) || []).map(cardIn).filter((c) => exists(c) && !c.set);
  const u = z.until || { kind: 'source' };
  if (u.kind === 'banished') return BOARDS.some((b) => ((room[b] && room[b].banishedZone) || []).some((c) => c && sameCopy(c, u)));
  if (u.kind === 'named') return on(u.user === room.host ? 'hostBoard' : 'guestBoard', 'm1').some((c) => String(c.name || '').includes(u.name));
  return !!z.source && BOARDS.some((b) => ['m1', 'st'].some((row) => on(b, row).some((c) => sameCopy(c, z.source))));
}

export function applyBlockedZones(previous, next) {
  if (!next || !next.duel || !next.hostBoard || !next.guestBoard) return next;
  const had = Array.isArray(next.duel.blocked) ? next.duel.blocked : [];
  const marked = BOARDS.some((b) => ['m1', 'st'].some((row) => (next[b][row] || []).some((s) => { const c = cardIn(s); return c && c.blocked; })));
  if (!had.length && !marked) return next;
  const list = had.filter((z) => z && BOARDS.includes(z.board) && ['m1', 'st'].includes(z.row) && SLOTS.includes(z.index) && holds(next, z)).slice(-10);
  let out = next;
  const lines = [];
  for (const b of BOARDS) for (const row of ['m1', 'st']) {
    if (!Array.isArray(out[b][row])) continue;
    const why = (i) => { const z = list.find((x) => x.board === b && x.row === row && x.index === i); return z ? (z.source && z.source.name) || 'a card' : null; };
    const slots = [...out[b][row]];
    let changed = false;
    for (const i of SLOTS) {
      const c = cardIn(slots[i]), w = why(i);
      if (exists(c) && w) {
        // Placed there by hand: it goes to a free zone beside it, if there is one.
        const old = cardIn((((previous || {})[b] || {})[row] || [])[i]);
        const free = SLOTS.find((k) => !exists(cardIn(slots[k])) && !why(k));
        if (!(old && old.blocked) || free == null) continue;
        slots[free] = slots[i];
        slots[i] = empty(w);
        changed = true;
        lines.push(`${w}: that zone can't be used, so ${c.set ? 'the card' : c.name} went to the next free one.`);
      } else if (!exists(c) && (w || null) !== ((c && c.blocked) || null)) { slots[i] = empty(w); changed = true; }
    }
    if (changed) out = { ...out, [b]: { ...out[b], [row]: slots } };
  }
  const { blocked, ...duel } = out.duel;
  const at = Date.now();
  return { ...out, duel: { ...duel, ...(list.length ? { blocked: list } : {}), ...(lines.length ? { log: [...(duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } : {}) } };
}
