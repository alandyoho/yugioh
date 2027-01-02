// Responding to a Summon: after a player Summons, the other player may answer with a set Trap
// (Bottomless Trap Hole, Solemn Warning, Torrential Tribute...). The server opens the window
// (duel.pendingSummon, applySummonWindow) when the other player has a set card that could
// answer; the duel screen (src/DuelingRoomPageComponents/SummonResponse.js) and the bot
// (server/scripts/duel-bot.js) answer it with applySummonResponse or let it pass.
//
//   duel.pendingSummon: { by, board, summons: [{ index, id, name, how, atk }], at, turn }
//     by: the player who Summoned; board: their board ('hostBoard' | 'guestBoard')
//     how: 'normal' | 'special' | 'flip'

import { sameCopy, uidOf, copyKey, isIt, switchedSides } from './copies.js';
import { materialsOf, detach } from './xyz.js';
import { lockedOut } from './lockdown.js';
import { summonEntryOf } from './negation-reader.js';
import { matchesFilter, withoutOne, boardNeedsProblem, isEffectMonster } from './card-actions.js';
import { NO_TRAPS } from './simple-rules.js';
import { canChain } from './activation-responses.js';
import { withHandCards, placeFromHand } from './from-hand.js';

const SLOTS = [1, 2, 3, 4, 5];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const BOARDS = { hostBoard: 'host', guestBoard: 'opponent' };
const other = (board) => (board === 'hostBoard' ? 'guestBoard' : 'hostBoard');

// ---- the cards the app carries out itself ----
//   how: the kinds of Summon it answers; minAtk: only monsters with this much ATK or more
//   pay: LP the responder pays ('half' or a number)
//   negate: the Summon is negated (the monster is destroyed; it never counts as Summoned)
//   destroy: 'summoned' (the monsters that fit) | 'all' (every monster on the field)
//   banish: they're banished instead of going to the graveyard
export const SUMMON_RESPONSES = {
  'Bottomless Trap Hole': { how: ['normal', 'special', 'flip'], minAtk: 1500, destroy: 'summoned', banish: true },
  'Trap Hole': { how: ['normal', 'flip'], minAtk: 1000, destroy: 'summoned' },
  'Torrential Tribute': { how: ['normal', 'special', 'flip'], destroy: 'all' },
  'Solemn Warning': { how: ['normal', 'special', 'flip'], pay: 2000, negate: true, destroy: 'summoned' },
  'Solemn Strike': { how: ['normal', 'special', 'flip'], pay: 1500, negate: true, destroy: 'summoned' },
  'Solemn Judgment': { how: ['normal', 'special', 'flip'], pay: 'half', negate: true, destroy: 'summoned' },
  // Its Summoned monster returns to the hand in the End Phase (returnsEnd: activation-responses.js).
  'Bending Destiny': { how: ['normal'], negate: true, destroy: 'summoned', banish: true, returnsEnd: true, boardNeeds: [{ faceUpMine: { named: 'Fortune Lady' } }] },
  'Black Horn of Heaven': { how: ['special'], negate: true, destroy: 'summoned', exactlyOne: true },
  // pickOne: 1 of the monsters that fit, chosen as it's activated (link.picked). The Summon itself isn't negated.
  'Void Trap Hole': { how: ['special'], minAtk: 2000, pickOne: true, destroy: 'summoned' },
  // maxAtk / maxDef: only monsters with that much or less; effectOnly: only Effect Monsters.
  'Deep Dark Trap Hole': { how: ['special'], minLevel: 5, effectOnly: true, destroy: 'summoned', banish: true, banishOnly: true },
  'Eatgaboon': { how: ['normal', 'flip'], maxAtk: 500, destroy: 'summoned' },
  'House of Adhesive Tape': { how: ['normal', 'flip'], maxDef: 500, destroy: 'summoned' },
  // Only a monster with the same Type as another monster on the field (sameType).
  'The Selection': { how: ['normal', 'special', 'flip'], pay: 1000, negate: true, destroy: 'summoned', sameType: true },
  // Banishes a face-up Fusion Monster, which comes back later (card.comesBackBy, top-rules.js).
  'Paradox Fusion': { how: ['special'], negate: true, destroy: 'summoned', tribute: { filter: { kind: 'monster', frame: 'fusion' }, to: 'banished' } },
  // Its cost is a face-up Synchro Monster; the other player can't Summon for the rest of the turn (locksSummons: activation-responses.js).
  'Gravity Collapse': { how: ['normal', 'special', 'flip'], negate: true, destroy: 'summoned', tribute: { filter: { kind: 'monster', frame: 'synchro', faceUp: true } }, locksSummons: true },
  // Face-up, it stays, and either player can use it (eitherPlayer: the other player's too).
  'Royal Oppression': { how: ['special'], pay: 800, negate: true, destroy: 'summoned', faceUp: true, eitherPlayer: true },
  // A face-up monster sent to the graveyard (monster: true), only against exactly 1 monster.
  'Thunder King Rai-Oh': { how: ['special'], negate: true, destroy: 'summoned', monster: true, exactlyOne: true },
  // A face-up Xyz Monster that detaches materials (shared/xyz.js) and stays.
  'Evolzar Laggia': { how: ['normal', 'special'], negate: true, destroy: 'summoned', monster: true, detach: 2 },
};
// Set cards worded for a Summon (looked at, not carried out: the player does that by hand).
const SUMMON_WORDING = /\bwould (?:be )?(?:Normal |Special |Flip )?Summon|\bWhen (?:your opponent|a (?:player|monster)|a monster(?:\(s\))? (?:is|would be))[^:]*\bSummon/i;

export function describeSummonResponse(entry) {
  const parts = [];
  if (entry.pay) parts.push(entry.pay === 'half' ? 'pay half your LP' : `pay ${entry.pay} LP`);
  if (entry.discard) parts.push('discard 1 card');
  if (entry.tribute) parts.push(entry.tribute.to === 'banished' ? 'banish 1 face-up Fusion Monster you control' : 'Tribute 1 monster');
  if (entry.detach) parts.push(`detach ${entry.detach} material${entry.detach === 1 ? '' : 's'}`);
  else if (entry.monster && !entry.stays) parts.push('send this card to the graveyard');
  if (entry.judged) parts.push(`(only ${entry.judged})`);
  if (entry.negate) parts.push('negate the Summon');
  if (entry.pickOne) parts.push(`negate the effects of 1 of those monsters with ${entry.minAtk} or more ATK, and destroy it`);
  else if (entry.destroy === 'all') parts.push('destroy all monsters on the field');
  else if (entry.toHand) parts.push("return the monster to its owner's hand");
  else parts.push(`${entry.banishOnly ? 'banish' : entry.banish ? 'destroy and banish' : 'destroy'} the monster${entry.minAtk ? ` (${entry.minAtk}+ ATK)` : ''}${entry.maxAtk != null ? ` (${entry.maxAtk} or less ATK)` : ''}${entry.maxDef != null ? ` (${entry.maxDef} or less DEF)` : ''}${entry.effectOnly ? ' (Effect Monsters)' : ''}${entry.minLevel ? ` (Level ${entry.minLevel} or higher)` : ''}${entry.attributes ? ` (${entry.attributes.join(' or ')})` : ''}`);
  return parts.join(', ');
}

// What was Summoned in this update, by whom: [{ board, by, index, id, name, how, atk }].
// A monster new to a Monster Zone face-up (a Normal Summon, unless it's marked specialSummoned,
// as effects and the duel screen's Special Summon do, or it's a Token or an Extra Deck or Ritual
// Monster), or a Set monster turned face-up in Attack Position (a Flip Summon). Not monsters
// taken over.
const GOD_SUMMON = /When Normal Summoned, (?:other )?cards and effects cannot be activated/i;

export function summonsIn(previous, next) {
  const out = [];
  if (!previous || !next || !previous.duel || !next.duel || previous.duel.startedAt !== next.duel.startedAt) return out;
  for (const [board, role] of Object.entries(BOARDS)) {
    const was = previous[board] || {}, now = next[board] || {};
    const before = new Map();
    for (const slot of was.m1 || []) { const c = cardIn(slot); if (exists(c)) before.set(copyKey(c), c); }
    SLOTS.forEach((i) => {
      const c = cardIn((now.m1 || [])[i]);
      if (!exists(c) || c.set || c.controlTaken || switchedSides(previous, board, c)) return;
      const old = before.get(copyKey(c));
      let how = null;
      if (!old) how = c.specialSummoned || c.isToken || /Fusion|Synchro|XYZ|Xyz|Ritual/.test(c.type || '') ? 'special' : 'normal';
      else if (old.set && !c.defensePosition) how = 'flip';
      if (!how) return;
      out.push({ board, by: next[role], index: i, id: c.id, name: c.name, how, atk: Number(c.atk) || 0, def: Number(c.def) || 0, level: Number(c.levelNow || c.level) || 0, effect: isEffectMonster(c), ...(c.attribute ? { attribute: c.attribute } : {}) });
    });
  }
  return out;
}

// The summoned monsters an entry answers.
export const summonFits = (entry, s) => entry.how.includes(s.how) && (!entry.minAtk || s.atk >= entry.minAtk)
  && (entry.maxAtk == null || s.atk <= entry.maxAtk) && (entry.maxDef == null || (s.def != null && s.def <= entry.maxDef)) && (!entry.effectOnly || !!s.effect)
  && (!entry.minLevel || (s.level || 0) >= entry.minLevel) && (!entry.attributes || entry.attributes.includes(s.attribute));
const monstersOf = (board) => SLOTS.map((i) => ({ i, c: cardIn((board.m1 || [])[i]) })).filter(({ c }) => exists(c));
// The card is in the hand, so a monster on the field with its name is another copy and can be Tributed.
export const summonTributeOptions = (board, entry, self) => (entry && entry.tribute ? monstersOf(board).filter(({ c }) => !((entry.tribute.to === 'banished' || entry.tribute.filter.faceUp) && c.set) && matchesFilter(c, entry.tribute.filter)).map(({ i, c }) => ({ index: i, card: c })) : []);
export const summonDiscardOptions = (board, entry, self) => (entry && entry.discard ? (board.hand || []).map((c, i) => ({ c, i })).filter(({ c, i }) => c && (!self || i !== (board.hand || []).findIndex((x) => x && sameCopy(x, self))) && (!entry.discardFilter || matchesFilter(c, entry.discardFilter))).map(({ i, c }) => ({ index: i, card: c })) : []);
const payable = (board, entry, card) => (!entry.pay || entry.pay === 'half' || (Number(board.lifePoints) || 0) > entry.pay)
  && (!entry.tribute || summonTributeOptions(board, entry, card).length) && (!entry.discard || summonDiscardOptions(board, entry, card).length);

// The Selection: another face-up monster on the field has the Summoned monster's Type.
const sharesType = (room, pending, s) => {
  const at = `${s.board || pending.board}:${s.index}`;
  const ups = Object.keys(BOARDS).flatMap((b) => SLOTS.map((i) => ({ key: `${b}:${i}`, c: cardIn((((room && room[b]) || {}).m1 || [])[i]) }))).filter(({ c }) => exists(c) && !c.set);
  const it = ups.find((x) => x.key === at);
  return !!it && ups.some((x) => x.key !== at && x.c.race === it.c.race);
};

// The responder's options: [{ key, card, index, entry }] (entry null: worded for a Summon, not
// carried out). Only set cards set before this turn.
// A Set Spell or Trap is turned face-up as it's activated, and a Continuous one stays that way. The
// zones with it turned up, or null when it's face-up already or isn't there.
export function turnedUp(st, self) {
  const now = self && self.zone === 'spelltraps' ? cardIn((st || [])[self.index]) : null;
  if (!exists(now) || !now.set || (self.card && !sameCopy(now, self.card))) return null;
  return st.map((slot, i) => (i === self.index ? { ...now, set: false } : slot));
}

export function findSummonResponses({ board: own, duel, pending, room }) {
  const out = [];
  if (!own || !pending) return out;
  const board = withHandCards(own, duel, room && pending.board ? (pending.board === 'hostBoard' ? room.opponent : room.host) : null);
  // Invasion of Flames: "When this card is Normal Summoned successfully, no Trap Cards can be activated."
  // Goblin Pothole Squad: no "Trap Hole" Traps when a monster is Summoned, on either side.
  const potholes = !!room && Object.keys(BOARDS).some((b) => ((room[b] || {}).m1 || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === 'Goblin Pothole Squad'));
  const noTraps = !!room && pending.summons.some((s) => { const c = s.how === 'normal' && cardIn((((room[s.board || pending.board] || {}).m1) || [])[s.index]); return exists(c) && isIt(c, s.uid || s.id) && NO_TRAPS.test(c.desc || ''); });
  for (const i of [1, 2, 3, 4, 5, 6]) {
    const card = cardIn((board.st || [])[i]);
    if (!exists(card) || !/Trap|Spell/.test(card.type || '') || (!card.set && !(SUMMON_RESPONSES[card.name] || {}).faceUp) || (card.negated && !card.set)) continue;
    if (card.set && duel && card.setTurn != null && card.setTurn === duel.turn) continue;
    if (noTraps && /Trap/.test(card.type || '')) continue;
    if (potholes && /Trap Hole/.test(card.name) && card.name !== 'Dark Trap Hole') continue;
    if (room && lockedOut(room, card)) continue; // Jinzo, Royal Decree...
    const found = summonEntryOf(card, SUMMON_RESPONSES) || null;
    const entry = found && !found.monster ? found : null;
    if (entry) {
      const fits = pending.summons.filter((s) => summonFits(entry, s));
      if (!fits.length || (entry.exactlyOne && pending.summons.length !== 1)) continue;
      if (entry.sameType && !fits.some((x) => sharesType(room, pending, x))) continue;
      if (!payable(board, entry, card)) continue;
      if (entry.boardNeeds && boardNeedsProblem(entry, board, (room && room[pending.board]) || {}, card)) continue;
      out.push({ key: `st:${i}:${card.id}`, card, index: i, entry });
    } else if (SUMMON_WORDING.test(card.desc || '')) out.push({ key: `st:${i}:${card.id}`, card, index: i, entry: null });
    // Any other Set Quick-Play Spell or Trap the app can carry out now (Super Polymerization).
    else if (card.set && room && canChain(card, i, board, room, pending)) out.push({ key: `st:${i}:${card.id}`, card, index: i, entry: null, generic: true });
  }
  // The other player's face-up Royal Oppression.
  for (const slot of (room && pending.board && room[pending.board] && room[pending.board].st) || []) {
    const card = cardIn(slot), entry = card && SUMMON_RESPONSES[card.name];
    if (!exists(card) || card.set || card.negated || !entry || !entry.eitherPlayer || !payable(board, entry, card) || lockedOut(room, card)) continue;
    if (pending.summons.some((s) => summonFits(entry, s)) && !out.some((o) => o.card.name === card.name)) out.push({ key: `other:${card.id}`, card, index: -1, entry, theirs: true });
  }
  // Face-up monsters that answer a Summon (Thunder King Rai-Oh).
  for (const i of [1, 2, 3, 4, 5]) {
    const card = cardIn((board.m1 || [])[i]);
    const entry = exists(card) && !card.set && !card.negated ? summonEntryOf(card, SUMMON_RESPONSES) : null;
    if (!entry || !entry.monster) continue;
    if (room && lockedOut(room, card)) continue; // Skill Drain
    const fits = pending.summons.filter((s) => summonFits(entry, s));
    if (!fits.length || (entry.exactlyOne && pending.summons.length !== 1)) continue;
    if (entry.detach && materialsOf(card) < entry.detach) continue;
    if (!payable(board, entry, card)) continue;
    if (responseUsed(duel, entry, card, pending)) continue;
    out.push({ key: `m1:${i}:${card.id}`, card, index: i, zone: 'm1', entry });
  }
  return out.sort((a, b) => (a.entry ? 0 : 1) - (b.entry ? 0 : 1));
}

// The server rule: opens a window after a Summon when the other player could respond, and
// closes a stale one (the turn moved on, or the monsters are gone).
// Kogarashi the Wanderer, Noble Knight Eachtar (used as material) and Evo-Karma: the other player can't
// respond to that Summon.
const quietSummon = (next, s) => {
  const c = cardIn(((next[s.board] || {}).m1 || [])[s.index]);
  if (!exists(c)) return false;
  // Spell Wall (Spellcasters), Gishki Vanity ("Gishki" Ritual Summons): a lock of the player who Summons.
  if (!c.set && ((next.duel && next.duel.locks) || []).some((l) => l && l.kind === 'quietSummon' && l.turn === next.duel.turn && l.by === s.by && (l.race ? c.race === l.race : s.how === 'special' && /Ritual/i.test(c.type || '') && String(c.name).toLowerCase().includes(String(l.name).toLowerCase())))) return true;
  if (s.how !== 'special') return false;
  if (c.name === 'Star Eater' && !c.negated && c.summonedFrom !== 'graveyard' && c.summonedFrom !== 'banished') return true;
  const mats = [...(c.materialsUsed || []), ...(c.xyzMaterials || [])].filter(Boolean).map((m) => m.name);
  if (/synchro/i.test(c.type || '') && mats.includes('Blackwing - Kogarashi the Wanderer')) return true;
  if (/synchro|xyz/i.test(c.type || '') && String(c.name).includes('Noble Knight') && mats.includes('Noble Knight Eachtar')) return true;
  return !!(c.summonedBy && String(c.summonedBy.name || '').includes('Evoltile')) && ((next[s.board] || {}).st || []).map(cardIn).some((x) => exists(x) && !x.set && !x.negated && x.name === 'Evo-Karma');
};
export function applySummonWindow(previous, next) {
  if (!next || !next.duel) return next;
  const duel = next.duel;
  if (duel.result) return duel.pendingSummon ? { ...next, duel: { ...duel, pendingSummon: null } } : next;
  if (duel.pendingSummon) {
    const p = duel.pendingSummon;
    const still = p.turn === duel.turn && p.summons.some((s) => { const c = cardIn(((next[p.board] || {}).m1 || [])[s.index]); return exists(c) && sameCopy(c, s); });
    return still ? next : { ...next, duel: { ...duel, pendingSummon: null } };
  }
  const ev = duel.event;
  if ((Array.isArray(ev) ? ev : [ev]).some((e) => e && e.kind === 'undo')) return next;
  // The Egyptian Gods: "This card's Normal Summon cannot be negated. When Normal Summoned, (other)
  // cards and effects cannot be activated." No window opens for them.
  const summons = summonsIn(previous, next).filter((s) => !(s.how === 'normal' && GOD_SUMMON.test(String((cardIn(((next[s.board] || {}).m1 || [])[s.index]) || {}).desc || ''))) && !quietSummon(next, s));
  if (!summons.length) return next;
  const board = summons[0].board;
  const mine = summons.filter((s) => s.board === board);
  const pending = { by: mine[0].by, board, summons: mine.map(({ board: _, by: __, ...s }) => s), turn: duel.turn, at: Date.now() };
  const name = other(board) === 'hostBoard' ? next.host : next.opponent;
  const always = !!(name && next.alwaysAsk && next.alwaysAsk[name]);
  if (!always && !findSummonResponses({ board: next[other(board)], duel, pending, room: next }).length) return next;
  return { ...next, duel: { ...duel, pendingSummon: pending } };
}

// ---- answering ----
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });
const copy = (b) => ({ ...b, m1: [...(b.m1 || [])], st: [...(b.st || [])], graveyard: [...(b.graveyard || [])], banishedZone: [...(b.banishedZone || [])], hand: [...(b.hand || [])] });
const STRIP = ['negated', 'geminiActive', 'onceWhileUp', 'onceWhileUpKeys', 'gained', 'gainedTurn', 'gainedNext', 'gainedUntil', 'setStats', 'levelNow', 'levelUntil', 'statsUntilTurn', 'originalAtk', 'originalDef', 'controlTaken', 'controlUntil', 'specialSummoned', 'summonedTurn'];
const strip = (c) => { const r = leaving(c); for (const k of STRIP) delete r[k]; return r; };

// Using a response: its costs, paid when it's activated (the card goes to the graveyard, and the
// LP for the Solemns). Without an entry the card is only flipped face-up.
const plain = ({ fromHand, ...c }) => c;
export function paySummonResponse({ option, responder, discard, tribute }) {
  const r = copy(placeFromHand(responder, option.card, option.index));
  const card = plain(option.card);
  const entry = option.entry;
  if (!entry) { r.st[option.index] = { ...card, set: false }; return r; }
  // Horn of Heaven's Tribute, Wattcancel's discard: the one picked, or the first that fits.
  const payOthers = () => {
    if (entry.tribute) {
      const opts = summonTributeOptions(r, entry, card);
      const pick = opts.find((o) => isIt(o.card, copyKey(tribute) ?? tribute)) || opts[0];
      if (pick) { r.m1[pick.index] = emptySlot(); for (const m of pick.card.xyzMaterials || []) r.graveyard.push(strip(m)); if (!pick.card.isToken) { if (entry.tribute.to === 'banished') r.banishedZone.push({ ...strip(pick.card), comesBackBy: card.name }); else r.graveyard.push(strip(pick.card)); } }
    }
    if (entry.discard) {
      const opts = summonDiscardOptions(r, entry, card);
      const pick = opts.find((o) => isIt(o.card, copyKey(discard) ?? discard)) || opts[0];
      if (pick) { r.hand.splice(r.hand.findIndex((c) => c && sameCopy(c, pick.card)), 1); r.graveyard.push(strip(pick.card)); }
    }
  };
  if (option.zone === 'm1' && entry.detach) { detach({ board: r, index: option.index, n: entry.detach }); payOthers(); return r; }
  if (option.zone === 'm1' && entry.stays) { payOthers(); return r; }
  if (entry.faceUp) { if (!option.theirs) r.st[option.index] = { ...card, set: false }; } else {
    if (option.zone === 'm1') r.m1[option.index] = emptySlot(); else r.st[option.index] = emptySlot();
    r.graveyard.push(strip(card));
  }
  payOthers();
  const lp = Number(r.lifePoints) || 0;
  if (entry.pay) r.lifePoints = Math.max(0, lp - (entry.pay === 'half' ? Math.floor(lp / 2) : entry.pay));
  return r;
}

// What it does when it resolves: the summoned monsters that fit (or all monsters) are destroyed
// (or banished). Returns { responder, summoner, destroyed: [names] }.
export function resolveSummonResponse({ entry, responder, summoner, pending, names, picked = null }) {
  const r = copy(responder);
  const s = copy(summoner);
  const destroyed = [];
  const ownerPile = (c, side) => (c.user === names.responder ? r : c.user === names.summoner ? s : side);
  const remove = (b, i) => {
    const c = cardIn(b.m1[i]);
    if (!exists(c)) return;
    b.m1[i] = emptySlot();
    const home = ownerPile(c, b);
    home[entry.banish ? 'banishedZone' : 'graveyard'].push(strip(c));
    for (const m of c.xyzMaterials || []) home.graveyard.push(strip(m));
    destroyed.push(c.name);
  };
  if (entry.destroy === 'all') {
    for (const b of [s, r]) for (const i of SLOTS) remove(b, i);
  } else {
    const fits = pending.summons.filter((sm) => summonFits(entry, sm));
    const one = entry.pickOne && (fits.find((sm) => picked != null && isIt(sm, picked)) || [...fits].sort((a, b) => b.atk - a.atk)[0]);
    for (const sm of entry.pickOne ? [one].filter(Boolean) : pending.summons) {
      if (!summonFits(entry, sm)) continue;
      const c = cardIn(s.m1[sm.index]);
      if (!(exists(c) && sameCopy(c, sm))) continue;
      // Forced Back: "negate the Normal Summon or Flip Summon of a monster and return it to its owner's hand".
      if (entry.toHand && !c.isToken && !/Fusion|Synchro|XYZ/.test(c.type || '')) { s.m1[sm.index] = emptySlot(); ownerPile(c, s).hand.push(strip(c)); destroyed.push(c.name); continue; }
      remove(s, sm.index);
    }
  }
  return { responder: r, summoner: s, destroyed };
}

// "Once per turn" for a response: this copy's own use, or with entry.oncePerTurnByName ("You can only
// activate 1 "X" per turn") any of that player's. pending.by is the other player.
export const responseUsed = (duel, entry, card, pending) => !!entry.oncePerTurn && ((duel && duel.used) || []).some((u) => u && (u.key === `xyzResponse:${card.id}` || (entry.oneChoice && String(u.key).startsWith(`${card.name}#`))) && u.turn === duel.turn
  && u.by !== pending.by && (entry.oncePerTurnByName || !u.uid || !card.uid || u.uid === card.uid));
export const responseUse = (link, turn) => ({ by: link.by, key: `xyzResponse:${link.id}`, turn, ...uidOf(link) });

// The Chain link a response starts (server/shared/activation-responses.js): the summoner may
// answer it (Seven Tools of the Bandit, Solemn Judgment) before it resolves.
export function summonLink({ option, by, board, pending, turn, picked = null }) {
  return {
    by, board, kind: option.zone === 'm1' ? 'monster' : 'trap', name: option.card.name, id: option.card.id, ...uidOf(option.card), zone: option.zone === 'm1' ? 'monsters' : 'spelltraps', index: option.index,
    at: Math.max(Date.now(), (pending.at || 0) + 1), turn, response: option.card.name, summon: pending, chain: [], ...(picked != null ? { picked } : {}),
    ...(option.entry && !SUMMON_RESPONSES[option.card.name] ? { readEntry: (({ others, ...e }) => e)(option.entry) } : {}),
  };
}

// Uses one option and resolves it at once: { responder, summoner, destroyed, paid }.
export function applySummonResponse({ option, responder, summoner, pending, names, discard, tribute }) {
  const paid = paySummonResponse({ option, responder, discard, tribute });
  if (!option.entry) return { responder: paid, summoner: copy(summoner), destroyed: [], paid: 0 };
  const r = resolveSummonResponse({ entry: option.entry, responder: paid, summoner, pending, names });
  return { ...r, paid: (Number(responder.lifePoints) || 0) - (Number(paid.lifePoints) || 0) };
}
