// Inferno Reckless Summon: "When exactly 1 monster with 1500 or less ATK is Special Summoned to
// your field while your opponent controls a face-up monster: Special Summon as many monsters as
// possible with the same name as the Summoned monster, from your hand, Deck, and Graveyard, in
// Attack Position, also your opponent Special Summons as many monsters as possible with the same
// name as 1 of their face-up monsters, from their hand, Deck, and Graveyard."
//
// A Normal Spell is Spell Speed 1: it can only start a chain, so it's used right after the
// Summon, before anything else happens. Carrying out an effect first, even the Summoned monster's
// own "If this card is Summoned", ends that moment.
//
// duel.summonMoment: { board, index, id, name, turn, print }, kept by the server (applySummonMoment,
// in src/rules.js). It's set when an update Special Summons exactly 1 monster to a board, and
// cleared by the next update that changes anything else on the field, in a hand, graveyard or
// banished pile, the Life Points, the phase or the turn (print: those, when it was set).
// Activating Inferno Reckless Summon itself (from the hand, or flipping a Set one) doesn't count:
// it claims the moment (claimed: its id), which then lasts until that card leaves the field, so a
// response to it doesn't stop it resolving (its condition is checked when it's activated).
//
// "The same name" is the monster's name on the field: for Ronintoadin that's "Des Frog", so it calls
// Des Frogs, not other Ronintoadins (namesNow, card-actions.js). moment.as keeps those names, when they
// aren't just the printed one, in case the monster has left by the time this resolves.
//
// The rest is done by the server (src/special-effects.js): the duel screen sends the opponent's
// pick (request.theirs: { index, id }), which they make on their screen (duel.pendingChoice, kind
// 'infernoPick'), or the bot does.

import { sameCopy, switchedSides } from './copies.js';
import { currentStats } from './stats.js';
import { namesNow, shareName } from './card-actions.js';

export const INFERNO = 'Inferno Reckless Summon';
export const isInferno = (c) => !!(c && c.name === INFERNO);

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const otherBoard = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');

// What has to stay the same for the moment to last.
function fingerprint(room) {
  const side = (b) => {
    const board = (room && room[b]) || {};
    const row = (list, skipInferno) => (list || []).map((slot) => { const c = on(slot); return !c || (skipInferno && isInferno(c)) ? '-' : `${c.id}:${c.set ? 's' : c.defensePosition ? 'd' : 'a'}`; }).join(',');
    const pile = (list, skipInferno) => (list || []).filter((c) => c && !(skipInferno && isInferno(c))).map((c) => c.id).join(',');
    return [row(board.m1), row(board.st, true), board.fieldZone ? `${(cardIn(board.fieldZone) || {}).id}` : '', pile(board.hand, true), pile(board.graveyard), pile(board.banishedZone), board.lifePoints].join('|');
  };
  const duel = (room && room.duel) || {};
  return [side('hostBoard'), side('guestBoard'), duel.turn, duel.phase].join('#');
}

// The monsters an update put in a board's Monster Zones: [{ index, card }]. By zone, since copies
// of a card share an id.
function arrived(before, after, board) {
  const was = ((before && before[board] && before[board].m1) || []).map(on);
  return ((after && after[board] && after[board].m1) || []).map((slot, index) => ({ index, card: on(slot) }))
    .filter(({ card, index }) => card && !(was[index] && sameCopy(was[index], card)) && !switchedSides(before, board, card));
}

// The server rule.
export function applySummonMoment(previous, next) {
  const duel = next && next.duel;
  if (!duel || !previous || !previous.duel || duel.result) return next;
  const was = previous.duel.summonMoment || null;
  let moment = was;
  for (const board of ['hostBoard', 'guestBoard']) {
    const here = arrived(previous, next, board);
    if (here.length === 1 && here[0].card.specialSummoned) {
      const { index, card } = here[0];
      const names = namesNow(card);
      moment = { board, index, id: card.id, name: card.name, ...(names.length === 1 && names[0] === card.name ? {} : { as: names }), turn: duel.turn, print: fingerprint(next) };
    } else if (here.length > 1) moment = null;
  }
  if (moment === was && was && !was.claimed) {
    const claim = ((next[was.board] && next[was.board].st) || []).map(on).find((c) => isInferno(c) && !c.set
      && !((previous[was.board] && previous[was.board].st) || []).map(on).some((p) => p && sameCopy(p, c) && !p.set));
    if (claim && was.turn === duel.turn) moment = { ...was, claimed: claim.id };
    else if (fingerprint(next) !== was.print) moment = null;
  } else if (moment === was && was && was.claimed) {
    const still = ((next[was.board] && next[was.board].st) || []).map(on).some((c) => c && c.id === was.claimed && !c.set);
    if (!still || was.turn !== duel.turn) moment = null;
  }
  if (JSON.stringify(moment) === JSON.stringify(duel.summonMoment ?? null)) return next;
  return { ...next, duel: { ...duel, summonMoment: moment } };
}

// The monster the moment is about, if it's still yours and still there: { index, card }.
export function momentMonster(room, board) {
  const m = room && room.duel && room.duel.summonMoment;
  if (!m || m.board !== board || m.turn !== room.duel.turn) return null;
  const card = on(((room[board] || {}).m1 || [])[m.index]);
  return card && sameCopy(card, m) ? { index: m.index, card } : null;
}

// Your opponent's face-up monsters: [{ index, card }].
export const faceUpMonsters = (room, board) => (((room && room[board]) || {}).m1 || []).map((slot, index) => ({ index, card: on(slot) })).filter(({ card }) => card && !card.set);

// Why it can't be activated now, or null.
export function infernoProblem(room, board) {
  const m = room && room.duel && room.duel.summonMoment;
  const monster = momentMonster(room, board);
  if (!monster) {
    return m && m.board === board && m.turn === room.duel.turn
      ? `${m.name} isn't on your field any more.`
      : 'It can only be activated right after exactly 1 monster is Special Summoned to your field, before anything else happens. Carrying out an effect first, even that monster\'s own, ends that moment.';
  }
  const atk = currentStats(room, board, monster.index).atk;
  if (monster.card.set || !(atk <= 1500)) return `${monster.card.name} has ${atk} ATK: the Special Summoned monster needs 1500 or less.`;
  if (!faceUpMonsters(room, otherBoard(board)).length) return "Your opponent doesn't control a face-up monster.";
  return null;
}

// At resolution (the server): the moment this card claimed when it was activated, or null.
export function claimedMoment(room, board, sourceId) {
  const m = room && room.duel && room.duel.summonMoment;
  if (!m || m.board !== board || m.turn !== room.duel.turn) return null;
  if (m.claimed === sourceId || (!m.claimed && !infernoProblem(room, board))) return m;
  return null;
}

// The names the moment's monster has: now if it's still face-up there, or else when it was Summoned.
export function momentNames(room, board) {
  const there = momentMonster(room, board), m = room.duel.summonMoment;
  return there && !there.card.set ? namesNow(there.card) : m.as || [m.name];
}

// Every card with one of these names in a hand, Deck or graveyard (inGrave) that can be Special
// Summoned this way.
export const summonableCopy = (c, names, inGrave = false) => !!(c && shareName(namesNow({ ...c, exists: false, inGrave }), names) && /Monster/.test(c.type || '') && !/Fusion|Synchro|XYZ|Xyz|Link|Token/.test(c.type || '')
  && !/Cannot be Special Summoned|Must (?:first )?be (?:Special Summoned|Ritual Summoned)|Cannot be Normal Summoned\/Set\. Must/i.test(c.desc || ''));
