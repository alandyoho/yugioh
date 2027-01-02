// Game rules the server applies to duel rooms, whichever screen or script made the move.
//
// Master Rule 2 Field Spells: only one Field Spell Card can be face-up on the whole field.
// When a player puts one face-up in their Field Zone, a face-up Field Spell in the other
// player's Field Zone is destroyed and goes to that player's graveyard. (Replacing your own is
// handled by the duel screens, which already send the old card to the graveyard.)

import { applyUnstick, stampWaiting } from '../shared/unstick.js';
// A duel that has just ended has no question open (applyCreatureSwap runs before the result is known).
const endChoice = (room) => (room && room.duel && room.duel.result && room.duel.pendingChoice ? { ...room, duel: { ...room.duel, pendingChoice: null } } : room);
import { markOpenField } from '../shared/attack-replay.js';
import { sameCopy, newArrival, copyKey, isIt, hasIt, stampRoom, carryUids, stampAttack, sameAttack, stampStays, sameStay, switchedSides } from '../shared/copies.js';
import { applyBlockedZones } from '../shared/blocked-zones.js';
import { vacant } from '../shared/blocked-zones.js';
import { missedTimingNotes } from '../shared/triggers.js';
import { banishesOnLeave, goesToDeckTop } from '../shared/substitutes.js';
import { takesNoDamage } from '../shared/special-flips.js';
import { applyGraveStamps, applyLeftStamps, applyStandbyRule, applyComeBackRule } from '../shared/revivals.js';
import { applyDeclaredRule } from '../shared/lasting-rules.js';
import { applyBattleSubstitutes } from '../shared/unions.js';
import { applySaving } from '../shared/saving.js';
import { applyFieldRules } from '../shared/field-rules.js';
import { applySummonMoment } from '../shared/inferno.js';
import { applyTurnRecord } from '../shared/turn-locks.js';
import { applyControlEquips } from '../shared/control-equips.js';
import { applyCreatureSwap } from '../shared/creature-swap.js';
import { applyCountdowns } from '../shared/countdowns.js';
import { applyLaterRule } from '../shared/later.js';
import { applyClearWater } from '../shared/shields.js';
import { applyDuelRules, surrenderAnyway } from './duel.js';
import { FIELD_ONLY, endPhaseReturn, levelOf, geminiAsleep } from '../shared/card-actions.js';
import { applyCounterRule } from '../shared/counters.js';
import { attackLockOf } from '../shared/simple-rules.js';
import { applySummonWindow } from '../shared/summon-responses.js';
import { applyLocks } from '../shared/lockdown.js';
import { applyUpkeepRule } from '../shared/upkeep.js';
import { applyTopEvents, applyTopRules, topAtEnd } from '../shared/top-rules.js';
import { applyActivationWindow, applyChainRule } from '../shared/activation-responses.js';
// Marks a card keeps only while it's in the graveyard (revivals.js applyLeftStamps).
const GRAVE_ONLY = ['usedAsMaterial', 'muted', 'tributedTurn'];

const BOARDS = ['hostBoard', 'guestBoard'];
export const FIELD_ZONE = 6; // index of the Field Zone in a board's "st" row

// The duel screens store a zone either as the card itself or as { card }.
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const isFaceUp = (card) => !!(card && card.exists && !card.set);
const fieldSpell = (doc, board) => {
  const row = doc && doc[board] && doc[board].st;
  return Array.isArray(row) ? cardIn(row[FIELD_ZONE]) : null;
};
// The same card still face-up there, as far as the stored copy can tell.
const sameCard = (a, b) => isFaceUp(a) && isFaceUp(b) && sameCopy(a, b) && a.user === b.user;

export function applyFieldSpellRule(previous, next) {
  if (!next) return next;
  const newlyFaceUp = BOARDS.filter((board) => {
    const now = fieldSpell(next, board);
    return isFaceUp(now) && !sameCard(fieldSpell(previous, board), now);
  });
  // Exactly one player just put a Field Spell face-up: the other one's goes.
  if (newlyFaceUp.length !== 1) return next;
  const other = BOARDS.find((board) => board !== newlyFaceUp[0]);
  const destroyed = fieldSpell(next, other);
  if (!isFaceUp(destroyed)) return next;

  const board = next[other];
  const st = [...board.st];
  st[FIELD_ZONE] = { card: { defenseMode: false, exists: false } };
  const graveyard = [...(board.graveyard || []), { ...destroyed, exists: false, set: false, defensePosition: false }];
  return { ...next, [other]: { ...board, st, graveyard } };
}

// Xyz Materials: an Xyz Monster keeps its materials (card.xyzMaterials) only while it is in a
// Monster Zone. Wherever else it ends up (graveyard, banished, hand, a Spell & Trap Zone), its
// materials go to the graveyard of that board. Checking where the card is, rather than which
// write moved it, keeps this right whatever order the screens save the zones in. A material that
// move already put in a pile (Paradox Fusion destroying the monster) isn't sent a second time.
export function applyXyzMaterialRule(next) {
  if (!next) return next;
  let result = next;
  const sent = new Set(BOARDS.flatMap((b) => ['graveyard', 'banishedZone', 'hand'].flatMap((pile) => ((next[b] || {})[pile] || []).map((slot) => (cardIn(slot) || {}).uid))).filter(Boolean));
  for (const boardName of BOARDS) {
    const board = result[boardName];
    if (!board) continue;
    const freed = [];
    const changed = {};
    for (const [zone, slots] of Object.entries(board)) {
      if (zone === 'm1' || !Array.isArray(slots)) continue;
      let touched = false;
      const cleaned = slots.map((slot) => {
        const card = cardIn(slot);
        if (!card || !Array.isArray(card.xyzMaterials) || !card.xyzMaterials.length) return slot;
        touched = true;
        freed.push(...card.xyzMaterials.filter((c) => !(c && c.uid && sent.has(c.uid))));
        const { xyzMaterials, ...rest } = card;
        return slot && slot.card ? { ...slot, card: rest } : rest;
      });
      if (touched) changed[zone] = cleaned;
    }
    if (!Object.keys(changed).length) continue;
    const graveyard = [...(changed.graveyard || board.graveyard || []), ...freed.map((c) => ({ ...c, exists: false, set: false, defensePosition: false }))];
    result = { ...result, [boardName]: { ...board, ...changed, graveyard } };
  }
  return result;
}

// Equip Spells: an equipped card (card.equippedTo = { board, index, id }) stays only while that
// monster is still face-up or face-down in that Monster Zone. Once the monster leaves, the
// equipped card goes to its owner's graveyard, as the rules say.
// Fiendish Chain: its monster can't attack and has its effects negated while the Chain is on the
// field (tied to it: equippedTo). Once the Chain has left the field, the monster is free again
// (chainedNoAttack, and the negation it gave: chainNegated).
export function applyChainRelease(next) {
  if (!next || !next.hostBoard || !next.guestBoard) return next;
  let out = next;
  for (const b of BOARDS) {
    const m1 = (out[b] && out[b].m1) || [];
    m1.forEach((slot, i) => {
      const c = cardIn(slot);
      if (!c || !c.exists || typeof c.chainedNoAttack !== 'string') return;
      if (c.chainedNoAttack === 'a card effect') return;
      // The source is still face-up on the field: tied to this monster, or not tied at all (a card
      // whose text doesn't tie it).
      const source = BOARDS.flatMap((sb) => [...((out[sb] && out[sb].st) || []), ...((out[sb] && out[sb].m1) || [])].map(cardIn)).filter((s) => s && s.exists && !s.set && s.name === c.chainedNoAttack);
      if (source.some((s) => !s.equippedTo || sameCopy(s.equippedTo, c))) return;
      const { chainedNoAttack, chainNegated, ...rest } = c;
      const freed = chainNegated && rest.negated === true ? (({ negated, ...r }) => r)(rest) : rest;
      const row = [...out[b].m1];
      row[i] = slot && slot.card ? { ...slot, card: freed } : freed;
      out = { ...out, [b]: { ...out[b], m1: row } };
    });
  }
  return out;
}

export function applyEquipRule(next) {
  if (!next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const board = result[boardName];
    if (!board || !Array.isArray(board.st)) continue;
    board.st.forEach((slot, i) => {
      const card = cardIn(slot);
      const to = card && card.exists && card.equippedTo;
      if (!to || typeof to !== 'object') return;
      const target = cardIn(result[to.board]?.m1?.[to.index]);
      if (target && target.exists && (to.id === undefined || sameCopy(target, to))) return;
      const ownerBoard = card.user && card.user === result.opponent ? 'guestBoard' : card.user && card.user === result.host ? 'hostBoard' : boardName;
      const here = result[boardName];
      const st = [...here.st];
      st[i] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [boardName]: { ...here, st } };
      const { equippedTo, ...rest } = card;
      const owner = result[ownerBoard] || {};
      result = { ...result, [ownerBoard]: { ...owner, graveyard: [...(owner.graveyard || []), { ...rest, exists: false, set: false, defensePosition: false, destroyedTurn: destroyedIn(result) }] } };
    });
  }
  return result;
}

const ownerOf = (doc, card, fallback) => (card && card.user && card.user === doc.opponent ? 'guestBoard' : card && card.user && card.user === doc.host ? 'hostBoard' : fallback);
const gone = (card) => { const { equippedTo, banishWhenLeaves, xyzMaterials, destroyedTurn, ...rest } = card; return { ...rest, exists: false, set: false, defensePosition: false }; };
// Destroyed (not just sent): "If this card is destroyed and sent to the GY" triggers read it (shared/triggers.js).
const destroyedIn = (room) => (room && room.duel && room.duel.turn) || true;

// A card tied to the monster its effect Special Summoned (card.equippedTo with bond: true, set by
// the duel screen for Call of the Haunted, Premature Burial, Limit Reverse): when the card leaves
// the field, that monster is destroyed. (The other way round, the monster leaving, is the Equip
// rule below.)
// Equip Spells that take their monster with them: "When this card leaves the field, destroy the
// equipped monster" (Amplifier: "is removed from the field"), "When this card is destroyed, banish
// the equipped monster" (Re-Fusion, Fulfillment of the Contract, Big Bang Shot "leaves the field").
export const EQUIP_LEAVES = /When this card (is destroyed|leaves the field|is removed from the field), (destroy|banish) the equipped monster/i;
export function applyBondRule(previous, next) {
  if (!previous || !next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const before = previous[boardName]?.st;
    if (!Array.isArray(before)) continue;
    before.forEach((slot, i) => {
      const card = cardIn(slot);
      const to = card && card.exists && card.equippedTo;
      const leaves = to && !to.bond && !card.set && !card.negated ? EQUIP_LEAVES.exec(['Safe Zone', 'Battle-Scarred'].includes(card.name) ? 'When this card leaves the field, destroy the equipped monster' : String(card.desc || '')) : null;
      if (!to || (!to.bond && !leaves) || to.board == null) return;
      const now = cardIn(result[boardName]?.st?.[i]);
      if (now && now.exists && sameCopy(now, card)) return; // still there
      // "When this card is destroyed": only when it went to a graveyard.
      if (leaves && /destroyed/i.test(leaves[1]) && !BOARDS.some((b) => (result[b]?.graveyard || []).some((c) => c && sameCopy(c, card)))) return;
      const target = cardIn(result[to.board]?.m1?.[to.index]);
      if (!target || !target.exists || (to.id !== undefined && !sameCopy(target, to))) return;
      const here = result[to.board];
      const m1 = [...here.m1];
      m1[to.index] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [to.board]: { ...here, m1 } };
      const ownerBoard = ownerOf(result, target, to.board);
      const owner = result[ownerBoard] || {};
      const materials = (target.xyzMaterials || []).map(gone);
      // A monster that's banished when it leaves the field goes there instead.
      const updated = target.banishWhenLeaves || (leaves && /banish/i.test(leaves[2])) || /destroy that target, and if you do, banish it/i.test(String(card.desc || ''))
        ? { ...owner, banishedZone: [...(owner.banishedZone || []), gone(target)], graveyard: [...(owner.graveyard || []), ...materials] }
        : { ...owner, graveyard: [...(owner.graveyard || []), { ...gone(target), destroyedTurn: destroyedIn(result) }, ...materials] };
      result = { ...result, [ownerBoard]: updated };
    });
  }
  return result;
}

// Limit Reverse: "If the target is changed to Defense Position, destroy it and this card." The card
// is tied to the monster it summoned (equippedTo.bond); once that monster is in Defense Position,
// both go to their owners' graveyards.
export const DEFENSE_DESTROYS_BOTH = /If the target is changed to Defense Position, destroy it and this card/i;
export function applyDefenseDestroysBoth(next) {
  if (!next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const st = result[boardName] && result[boardName].st;
    if (!Array.isArray(st)) continue;
    st.forEach((slot, i) => {
      const card = cardIn(slot);
      const to = card && card.exists && !card.set && card.equippedTo;
      if (!to || !to.bond || !DEFENSE_DESTROYS_BOTH.test(card.desc || '')) return;
      const target = cardIn(result[to.board]?.m1?.[to.index]);
      if (!target || !target.exists || (to.id !== undefined && !sameCopy(target, to)) || !target.defensePosition) return;
      const m1 = [...result[to.board].m1];
      m1[to.index] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [to.board]: { ...result[to.board], m1 } };
      const tOwner = ownerOf(result, target, to.board);
      result = { ...result, [tOwner]: { ...result[tOwner], graveyard: [...(result[tOwner].graveyard || []), { ...gone(target), destroyedTurn: destroyedIn(result) }, ...(target.xyzMaterials || []).map(gone)] } };
      const here = [...result[boardName].st];
      here[i] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [boardName]: { ...result[boardName], st: here } };
      const cOwner = ownerOf(result, card, boardName);
      result = { ...result, [cOwner]: { ...result[cOwner], graveyard: [...(result[cOwner].graveyard || []), { ...gone(card), destroyedTurn: destroyedIn(result) }] } };
    });
  }
  return result;
}

// The Cloudians, Berserk Gorilla: "If this card is in face-up Defense Position, destroy it." Once
// it's face-up in Defense Position (changed, or Summoned that way), it's destroyed. Not negated ones.
export const DESTROYED_IN_DEFENSE = /(?:^|\. )If this card is in face-up Defense Position, destroy (?:it|this card)\./;
export function applyDefenseSelfDestroy(next) {
  if (!next) return next;
  let result = next;
  // Swords of Burning Light: "If you control a monster, or if your opponent has 5 or more cards in their hand".
  // Electromagnetic Shield: "Destroy this card if you control a face-up Attack Position monster."
  for (const boardName of BOARDS) {
    const foe = boardName === 'hostBoard' ? 'guestBoard' : 'hostBoard';
    ((result[boardName] && result[boardName].st) || []).forEach((slot, i) => {
      const card = cardIn(slot);
      if (!card || !card.exists || card.set || card.negated) return;
      const mine = ((result[boardName] || {}).m1 || []).map(cardIn).filter((c) => c && c.exists);
      const why = card.name === 'Swords of Burning Light' ? (mine.length ? 'its controller has a monster' : ((result[foe] || {}).hand || []).filter(Boolean).length >= 5 ? 'the opponent has 5 or more cards in their hand' : null)
        : card.name === 'Electromagnetic Shield' && mine.some((c) => !c.set && !c.defensePosition) ? 'its controller has an Attack Position monster' : null;
      if (!why) return;
      const row = [...result[boardName].st];
      row[i] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [boardName]: { ...result[boardName], st: row } };
      const owner = ownerOf(result, card, boardName);
      result = { ...result, [owner]: { ...result[owner], graveyard: [...(result[owner].graveyard || []), { ...gone(card), destroyedTurn: destroyedIn(result) }] } };
      const ev = result.duel && result.duel.event;
      if (result.duel) result = { ...result, duel: { ...result.duel, event: [...(ev ? (Array.isArray(ev) ? ev : [ev]) : []), { by: boardName === 'hostBoard' ? result.host : result.opponent, kind: 'selfDestroyed', name: card.name, why }] } };
    });
  }
  for (const boardName of BOARDS) {
    const m1 = result[boardName] && result[boardName].m1;
    if (!Array.isArray(m1)) continue;
    m1.forEach((slot, i) => {
      const card = cardIn(slot);
      if (!card || !card.exists || card.set || !card.defensePosition || card.negated || !DESTROYED_IN_DEFENSE.test(String(card.desc || '').replace(/\n/g, ' '))) return;
      const row = [...result[boardName].m1];
      row[i] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [boardName]: { ...result[boardName], m1: row } };
      const owner = ownerOf(result, card, boardName);
      result = { ...result, [owner]: { ...result[owner], graveyard: [...(result[owner].graveyard || []), { ...gone(card), destroyedTurn: destroyedIn(result), ...(/Cloudian/.test(card.name) ? { ownDeath: destroyedIn(result) } : {}) }, ...(card.xyzMaterials || []).map(gone)] } };
      const by = boardName === 'hostBoard' ? result.host : result.opponent;
      if (result.duel) {
        const ev = result.duel.event;
        const before = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
        result = { ...result, duel: { ...result.duel, event: [...before, { by, kind: 'selfDestroyed', name: card.name, why: 'it was in face-up Defense Position' }] } };
      }
    });
  }
  return result;
}

// A monster Special Summoned "but banish it when it leaves the field" (card.banishWhenLeaves),
// or whose text says "If this face-up card would leave the field, banish it instead" (Dark
// Magician of Chaos): once it has left its Monster Zone, it's banished from wherever it went
// (graveyard or hand). "If this face-up card would be sent from the field to the GY, place it on
// top of the Deck, instead" (Archlord Kristya): from the graveyard to the top of its owner's Deck.
// Not for a card face-down or negated when it left.
export function applyBanishOnLeaveRule(previous, next) {
  if (!previous || !next) return next;
  let result = next;
  // Degenerate Circuit: Monster Cards that would return from the field to the hand are banished instead.
  const circuit = BOARDS.some((b) => (previous[b]?.st || []).some((z) => { const c = cardIn(z); return c && c.exists && !c.set && !c.negated && c.name === 'Degenerate Circuit'; }));
  for (const boardName of BOARDS) {
    const before = previous[boardName]?.m1;
    if (!Array.isArray(before)) continue;
    before.forEach((slot, i) => {
      const card = cardIn(slot);
      if (!card || !card.exists) return;
      const own = !card.set && !card.negated;
      // Lady of the Lake: only once used for a Synchro Summon.
      const lady = own && card.name === 'Lady of the Lake' && BOARDS.some((b) => (result[b]?.graveyard || []).some((c) => c && sameCopy(c, card) && c.usedAsMaterial === 'synchro'));
      const banish = card.banishWhenLeaves || lady || (own && banishesOnLeave(card));
      const toTop = !banish && own && goesToDeckTop(card);
      if (!banish && !toTop && !circuit) return;
      const now = cardIn(result[boardName]?.m1?.[i]);
      if (now && now.exists && sameCopy(now, card)) return;
      if (BOARDS.some((b) => (result[b]?.m1 || []).some((z) => { const c = cardIn(z); return c && c.exists && sameCopy(c, card); }))) return; // only moved zones
      for (const b of BOARDS) {
        for (const pile of toTop ? ['graveyard'] : !banish ? ['hand'] : ['graveyard', 'hand']) {
          const list = result[b]?.[pile];
          if (!Array.isArray(list)) continue;
          const was = (previous[b]?.[pile] || []).filter((c) => c && sameCopy(c, card)).length;
          if (list.filter((c) => c && sameCopy(c, card)).length <= was) continue;
          const k = list.map((c) => c && sameCopy(c, card)).lastIndexOf(true);
          if (k < 0) continue;
          const moved = gone(list[k]);
          const ownerBoard = ownerOf(result, moved, b);
          const rest = list.filter((_, j) => j !== k);
          result = { ...result, [b]: { ...result[b], [pile]: rest } };
          const owner = result[ownerBoard];
          if (toTop) {
            result = { ...result, [ownerBoard]: { ...owner, returning: [...(owner.returning || []), { pile: 'mainDeck', top: true, card: moved }] } };
            if (result.duel) result = { ...result, duel: { ...result.duel, log: [...(result.duel.log || []), { at: Date.now(), text: `${card.name} went to the top of the Deck instead of the graveyard.` }].slice(-200) } };
          } else {
            result = { ...result, [ownerBoard]: { ...owner, banishedZone: [...(owner.banishedZone || []), moved] } };
            if (!card.banishWhenLeaves && result.duel) result = { ...result, duel: { ...result.duel, log: [...(result.duel.log || []), { at: Date.now(), text: `${card.name} was banished instead.` }].slice(-200) } };
          }
          return;
        }
      }
    });
  }
  return result;
}

// Records the turn a monster arrived face-up in a Monster Zone (card.summonedTurn), for cards
// that "cannot attack the turn they are Summoned" (shared/restrictions.js). However it got
// there: Normal, Tribute, Special, Xyz or Fusion Summon, or an effect. A monster Set face-down
// isn't Summoned, and flipping one face-up later doesn't count.
export function applySummonTurnRule(previous, next) {
  const turn = next && next.duel && next.duel.turn;
  if (!turn) return next;
  let out = next;
  for (const board of ['hostBoard', 'guestBoard']) {
    const row = next[board] && next[board].m1;
    if (!Array.isArray(row)) continue;
    const before = (previous && previous[board] && previous[board].m1) || [];
    let changed = null;
    // How many of each card the hand had before and has now: a monster that arrived without
    // leaving the hand came from somewhere else (graveyard, Deck, Extra Deck, banished), which is
    // a Special Summon. From the hand, the duel screen marks a Special Summon itself.
    const count = (list) => { const n = new Map(); for (const c of list || []) if (c) n.set(c.id, (n.get(c.id) || 0) + 1); return n; };
    const handBefore = count(previous && previous[board] && previous[board].hand);
    const handNow = count(next[board].hand);
    // Monsters that left this Monster Zone row in this change (the Tributes of a Tribute Summon).
    const ids = (list) => (list || []).map((s) => (s && s.card ? s.card : s)).filter((c) => c && c.exists).map(copyKey);
    const nowIds = ids(row);
    const left = ids(before).filter((id) => !nowIds.includes(id)).length;
    row.forEach((slot, i) => {
      const card = slot && slot.card ? slot.card : slot;
      if (!card || !card.exists) return;
      const old = before[i] && before[i].card ? before[i].card : before[i];
      const same = old && old.exists && sameCopy(old, card);
      // Flipped face-up this turn (Spirit monsters go back to the hand in the End Phase).
      if (same && old.set && !card.set && card.flippedTurn !== turn) {
        changed = changed || [...row];
        changed[i] = { ...card, flippedTurn: turn };
        return;
      }
      // Written by an effect that began before the server had added it: it was still Summoned that turn.
      if (same && !card.set && card.summonedTurn == null && old.summonedTurn === turn && card.arrived != null && old.arrived === card.arrived) {
        changed = changed || [...row];
        changed[i] = { ...card, summonedTurn: old.summonedTurn };
        return;
      }
      if (card.set || card.summonedTurn === turn || same || card.controlTaken || switchedSides(previous, board, card)) return;
      // Only moved from another of this row's zones: not Summoned.
      const movedHere = before.some((o, k) => { const was = o && o.card ? o.card : o; const now = row[k] && row[k].card ? row[k].card : row[k]; return k !== i && was && was.exists && sameCopy(was, card) && !(now && now.exists && sameCopy(now, card)); });
      if (movedHere) return;
      const fromHand = (handBefore.get(card.id) || 0) > (handNow.get(card.id) || 0);
      changed = changed || [...row];
      // A Level 5 or higher monster Normal Summoned from the hand while monsters left this field
      // in the same move was Tribute Summoned (March of the Monarchs, The Monarchs Erupt).
      const tribute = fromHand && !card.specialSummoned && (Number(card.level) || 0) >= 5 && !/Fusion|Synchro|Xyz|Link|Ritual/.test(card.type || '') && left > 0;
      changed[i] = { ...card, summonedTurn: turn, ...(!fromHand && previous ? { specialSummoned: true } : {}), ...(tribute ? { tributeSummoned: true } : {}) };
      if (fromHand) handBefore.set(card.id, handBefore.get(card.id) - 1);
    });
    if (changed) out = { ...out, [board]: { ...out[board], m1: changed } };
  }
  return out;
}

// A monster's own original ATK change (card.originalAtk) lasts only while it's on the field: a
// card in the hand, graveyard or banished has its printed ATK again. A Token (card.isToken, made
// by an effect such as Scapegoat's) that leaves the field is gone.
const HAND_LEVEL = ['levelNow', 'levelUntil', 'handLevel'];
export function applyLeftFieldRule(next) {
  let out = next;
  for (const board of ['hostBoard', 'guestBoard']) {
    for (const pile of ['hand', 'graveyard', 'banishedZone']) {
      const list = out && out[board] && out[board][pile];
      if (Array.isArray(list) && list.some((c) => c && c.isToken)) {
        out = { ...out, [board]: { ...out[board], [pile]: list.filter((c) => !(c && c.isToken)) } };
      }
    }
    for (const pile of ['hand', 'graveyard', 'banishedZone']) {
      const list = out && out[board] && out[board][pile];
      // Fusion Recovery's "used as material" mark (usedAsMaterial) only holds in the graveyard.
      // Star Blast: a Level lowered in the hand (card.handLevel: the turn) stays there for that turn.
      const goes = (c) => (pile === 'hand' && c.handLevel != null && next.duel && c.handLevel === next.duel.turn ? FIELD_ONLY.filter((k) => !HAND_LEVEL.includes(k))
        // How it got there this turn (card.left, revivals.js) stays until the turn ends: "During the End Phase, if this card was sent ... this turn".
        : c.left && next.duel && c.left.turn === next.duel.turn && c.left.to === (pile === 'graveyard' ? 'graveyard' : pile === 'banishedZone' ? 'banished' : null) ? FIELD_ONLY.filter((k) => k !== 'left') : FIELD_ONLY);
      const onlyThere = (c) => c && (goes(c).some((k) => c[k] != null) || (pile !== 'graveyard' && GRAVE_ONLY.some((k) => c[k] != null)));
      if (!Array.isArray(list) || !list.some(onlyThere)) continue;
      out = { ...out, [board]: { ...out[board], [pile]: list.map((c) => {
        if (!onlyThere(c)) return c;
        const rest = { ...c };
        for (const k of goes(c)) delete rest[k];
        if (pile !== 'graveyard') for (const k of GRAVE_ONLY) delete rest[k];
        return rest;
      }) } };
    }
  }
  return out;
}

// The End Phase: when a player moves to their End Phase (or ends the turn without it), cards
// whose text says so go back:
//   - a monster taken "until the End Phase" (card.controlUntil) returns to its owner's field;
//   - the Dragon Rulers, Special Summoned, return to the hand in their opponent's End Phase;
//   - Spirit monsters return to the hand in the End Phase of the turn they were Normal Summoned
//     or flipped face-up.
// And at the start of a turn, "until the end of this turn" ATK changes (card.statsUntilTurn) end.
const emptyZone = () => ({ card: { defenseMode: false, exists: false } });
export const END_SWEEP = /During your End Phase: Destroy all other monsters you control that did not declare an attack this turn/i;
export function applyEndPhaseRule(previous, next) {
  const duel = next && next.duel;
  const before = previous && previous.duel;
  if (!duel || !before || !before.turn) return next;
  const newTurn = duel.turn !== before.turn || duel.turnPlayer !== before.turnPlayer;
  let ending = null;
  if (!newTurn && duel.phase === 'end' && before.phase !== 'end') ending = { turn: duel.turn, player: duel.turnPlayer };
  else if (newTurn && before.phase !== 'end') ending = { turn: before.turn, player: before.turnPlayer };
  let out = next;
  const lines = [];
  const boardOf = (username, fallback) => (username === out.host ? 'hostBoard' : username === out.opponent ? 'guestBoard' : fallback);
  const nameOf = (board) => (board === 'hostBoard' ? out.host : out.opponent);
  let setAll = null;
  const sweeps = [];
  const setZone = (board, i, value) => { const m1 = [...out[board].m1]; m1[i] = value; out = { ...out, [board]: { ...out[board], m1 } }; };
  const strip = (card) => { const rest = { ...card }; for (const k of [...FIELD_ONLY, 'controlTaken', 'equippedTo', 'banishWhenLeaves']) delete rest[k]; return rest; };
  if (ending && !duel.result && Array.isArray(duel.powerBond) && duel.powerBond.some((x) => x && x.turn === ending.turn)) {
    // Power Bond: the ATK it gave becomes damage to its user now.
    for (const x of duel.powerBond.filter((e) => e && e.turn === ending.turn)) {
      const board = boardOf(x.user, null);
      const dmg = Math.max(0, Math.min(100000, Number(x.damage) || 0));
      if (!board || !dmg || !out[board]) continue;
      out = { ...out, [board]: { ...out[board], lifePoints: Math.max(0, (Number(out[board].lifePoints) || 0) - dmg) } };
      lines.push(`${x.user} took ${dmg} damage from Power Bond.`);
    }
    out = { ...out, duel: { ...out.duel, powerBond: duel.powerBond.filter((e) => e && e.turn !== ending.turn) } };
  }
  if (ending && !duel.result && Array.isArray(duel.endDiscard) && duel.endDiscard.some((x) => x && x.turn === ending.turn)) {
    // Into the Void: that player discards their whole hand.
    for (const x of duel.endDiscard.filter((e) => e && e.turn === ending.turn)) {
      const board = boardOf(x.user, null);
      const hand = (board && out[board] && out[board].hand) || [];
      if (!board || !hand.length) continue;
      out = { ...out, [board]: { ...out[board], hand: [], graveyard: [...(out[board].graveyard || []), ...hand] } };
      lines.push(`${x.user} discarded their hand (${hand.map((c) => c.name).join(', ')}) for Into the Void.`);
    }
    out = { ...out, duel: { ...out.duel, endDiscard: duel.endDiscard.filter((e) => e && e.turn !== ending.turn) } };
  }
  if (ending && !duel.result) {
    // Red Dragon Archfiend: "During your End Phase: Destroy all other monsters you control that did
    // not declare an attack this turn" (duel.attacks: the Monster Zones that attacked).
    const own = boardOf(ending.player, null);
    const row = own && out[own] && out[own].m1;
    const archfiend = Array.isArray(row) && row.map(cardIn).find((c) => c && c.exists && !c.set && !c.negated && END_SWEEP.test(c.desc || ''));
    if (archfiend) {
      const attacked = new Set(Array.isArray(before.attacks) && before.turn === ending.turn ? before.attacks : []);
      const gone = [];
      row.forEach((slot, i) => {
        const card = cardIn(slot);
        if (!card || !card.exists || sameCopy(card, archfiend) || attacked.has(i)) return;
        setZone(own, i, emptyZone());
        const owner = boardOf(card.user, own);
        const materials = (card.xyzMaterials || []).map((m) => ({ ...strip(m), exists: false, set: false, defensePosition: false }));
        const { xyzMaterials, ...rest } = strip(card);
        out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials, ...(card.isToken ? [] : [{ ...rest, exists: false, set: false, defensePosition: false }])] } };
        gone.push(card.name);
      });
      if (gone.length) lines.push(`${archfiend.name} destroyed ${gone.join(', ')}: they didn't declare an attack this turn.`);
    }
    // Limiter Removal ("During the End Phase of this turn, destroy those monsters") and Book of
    // Eclipse (the opponent's face-down Defense Position monsters face-up, then they draw 1 for each):
    // duel.atEnd, written by the card's effect (do: 'atEnd') with the cards it affected.
    const due = (Array.isArray(duel.atEnd) ? duel.atEnd : []).filter((x) => x && x.turn === ending.turn);
    for (const x of due) {
      const top = topAtEnd(out, x);
      if (top) { out = top.room; if (top.line) lines.push(top.line); }
      if (x.kind === 'destroyLast') {
        const ids = new Set(x.ids || []);
        const gone = [];
        for (const board of BOARDS) {
          const row = out[board] && out[board].m1;
          if (!Array.isArray(row)) continue;
          row.forEach((slot, i) => {
            const card = cardIn(slot);
            if (!card || !card.exists || !hasIt([...ids], card) || !sameStay(x, card)) return;
            setZone(board, i, emptyZone());
            const owner = boardOf(card.user, board);
            const materials = (card.xyzMaterials || []).map((m) => ({ ...strip(m), exists: false, set: false, defensePosition: false }));
            const { xyzMaterials, ...rest } = strip(card);
            out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials, ...(card.isToken ? [] : [{ ...rest, exists: false, set: false, defensePosition: false }])] } };
            gone.push(card.name);
          });
        }
        if (gone.length) lines.push(`${x.source} destroyed ${gone.join(', ')} at the End Phase.`);
      }
      if (x.kind === 'eclipse') {
        const mine = boardOf(x.user, null);
        const theirs = BOARDS.find((b) => b !== mine);
        const row = theirs && out[theirs] && out[theirs].m1;
        let n = 0;
        if (Array.isArray(row)) {
          const m1 = row.map((slot) => {
            const card = cardIn(slot);
            if (!card || !card.exists || !card.set) return slot;
            n++;
            return { ...card, set: false, defensePosition: true };
          });
          out = { ...out, [theirs]: { ...out[theirs], m1 } };
        }
        if (n) {
          out = { ...out, [theirs]: { ...out[theirs], returning: [...(out[theirs].returning || []), { draw: n }] } };
          lines.push(`${x.source}: ${n} face-down monster${n === 1 ? ' was' : 's were'} changed to face-up Defense Position, and their controller draws ${n}.`);
        }
      }
    }
    if (due.length) out = { ...out, duel: { ...out.duel, atEnd: duel.atEnd.filter((x) => x && x.turn !== ending.turn) } };
    // Majestic Mech - Senku: "During the End Phase of the turn this card was Summoned: Send it to the
    // Graveyard." (either player's End Phase; card.summonedTurn is that turn).
    for (const board of BOARDS) {
      const row = out[board] && out[board].m1;
      if (!Array.isArray(row)) continue;
      row.forEach((slot, i) => {
        const card = cardIn(slot);
        if (!card || !card.exists || card.set || card.negated || (card.summonedTurn !== ending.turn && card.flipSummoned !== ending.turn) || !SENT_END_OF_SUMMON_TURN.test(card.desc || '')) return;
        setZone(board, i, emptyZone());
        const owner = boardOf(card.user, board);
        const { xyzMaterials, ...rest } = strip(card);
        out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), { ...rest, exists: false, set: false, defensePosition: false }] } };
        lines.push(`${card.name} went to the graveyard: it was Summoned this turn.`);
      });
    }
    // Set by an effect "but banish it during the End Phase of your next turn" (Traptrix Dionaea):
    // a card in the Spell & Trap Zone marked card.endPhaseGo goes now, face-down or not.
    for (const board of BOARDS) {
      const row = out[board] && out[board].st;
      if (!Array.isArray(row)) continue;
      row.forEach((slot, i) => {
        const card = cardIn(slot);
        if (!card || !card.exists || !card.endPhaseGo || card.endPhaseGo.turn !== ending.turn) return;
        const owner = boardOf(card.user, board);
        const go = card.endPhaseGo;
        const { endPhaseGo, ...rest } = strip(card);
        const off = { ...rest, exists: false, set: false, defensePosition: false };
        const st = [...out[board].st]; st[i] = { card: { exists: false } };
        out = { ...out, [board]: { ...out[board], st } };
        const pile = go.kind === 'banish' ? 'banishedZone' : go.kind === 'hand' ? 'hand' : 'graveyard';
        out = { ...out, [owner]: { ...out[owner], [pile]: [...(out[owner][pile] || []), off] } };
        lines.push(`${card.name} was ${{ destroy: 'destroyed', banish: 'banished', hand: 'returned to the hand', send: 'sent to the graveyard' }[go.kind] || 'sent to the graveyard'} (End Phase).`);
      });
    }
    // "until the End Phase": Level changes (Hieratic Dragon of Eset) end now.
    for (const board of BOARDS) for (const key of ['m1', 'hand']) {
      const row = out[board] && out[board][key];
      if (!Array.isArray(row) || !row.some((slot) => cardIn(slot) && cardIn(slot).levelUntil != null)) continue;
      out = { ...out, [board]: { ...out[board], [key]: row.map((slot) => {
        const card = cardIn(slot);
        if (!card || card.levelUntil == null || (card.levelUntil !== true && card.levelUntil > ending.turn)) return slot;
        const { levelNow, levelUntil, ...rest } = card;
        return rest;
      }) } };
    }
    for (const board of BOARDS) {
      const row = out[board] && out[board].m1;
      if (!Array.isArray(row)) continue;
      row.forEach((slot, i) => {
        const card = cardIn(slot);
        if (!card || !card.exists) return;
        const owner = boardOf(card.user, board);
        // Taken until the End Phase: back to its owner's field, as it is (or their graveyard if full).
        if (card.controlTaken && card.controlUntil != null && (card.controlUntil === true || card.controlUntil <= ending.turn)
          // Evilswarm Coppelia: "until your next End Phase", the End Phase of the player who took it.
          && !(card.controlUntilMine && ending.player && ending.player !== nameOf(board))) {
          setZone(board, i, emptyZone());
          const home = out[owner].m1 || [];
          const free = [1, 2, 3, 4, 5].find((k) => vacant(home[k]));
          const { controlTaken, controlUntil, controlUntilMine, ...back } = card;
          if (owner !== board && free) setZone(owner, free, { ...back, exists: true });
          else out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), { ...strip(card), exists: false, set: false, defensePosition: false }] } };
          lines.push(`${card.name} went back to ${nameOf(owner)}.`);
          return;
        }
        if (card.set) return;
        // Elemental HERO Prisma: "this card's name becomes the sent monster's until the End Phase".
        if (card.nameAs && (card.nameAsTurn == null || card.nameAsTurn <= ending.turn)) {
          const { nameAs, nameAsTurn, ...plain } = card;
          setZone(board, i, plain);
          lines.push(`${card.name} is no longer treated as ${nameAs}.`);
        }
        // Marked by its Special Summon (Emergency Teleport, Flash Fusion): it goes now.
        const go = card.endPhaseGo;
        if (go && go.turn === ending.turn) {
          setZone(board, i, emptyZone());
          const materials = (card.xyzMaterials || []).map((m) => ({ ...strip(m), exists: false, set: false, defensePosition: false }));
          const { xyzMaterials, endPhaseGo, ...rest } = strip(card);
          const off = { ...rest, exists: false, set: false, defensePosition: false };
          const extra = /Fusion|Synchro|Xyz/.test(card.type || '');
          const pile = go.kind === 'banish' ? 'banishedZone' : go.kind === 'hand' && !extra ? 'hand' : go.kind === 'deck' ? null : 'graveyard';
          out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials] } };
          if (pile) out = { ...out, [owner]: { ...out[owner], [pile]: [...(out[owner][pile] || []), off] } };
          else out = { ...out, [owner]: { ...out[owner], returning: [...(out[owner].returning || []), { pile: extra ? 'extraDeck' : 'mainDeck', card: off }] } };
          lines.push(`${card.name} was ${{ destroy: 'destroyed', banish: 'banished', deck: 'shuffled into the Deck', hand: 'returned to the hand', send: 'sent to the graveyard' }[go.kind] || 'destroyed'} (End Phase).`);
          return;
        }
        const kind = endPhaseReturn(card);
        if (card.negated) return;
        // Neo Space: the Neos Fusions stay.
        if (kind === 'extraDeck' && ['hostBoard', 'guestBoard'].some((b) => { const f = cardIn(((out[b] || {}).st || [])[6]); return f && f.exists && !f.set && !f.negated && f.name === 'Neo Space'; })) return;
        // Instant Neo Space: so does the one it's equipped to.
        if (kind === 'extraDeck' && ['hostBoard', 'guestBoard'].some((b) => ((out[b] || {}).st || []).map(cardIn).some((s) => s && s.exists && !s.set && !s.negated && s.name === 'Instant Neo Space' && s.equippedTo && isIt(card, s.equippedTo.uid || s.equippedTo.id)))) return;
        if (kind === 'graveyardIfSpecial' && card.specialSummoned) {
          setZone(board, i, emptyZone());
          const materials = (card.xyzMaterials || []).map((m) => ({ ...strip(m), exists: false, set: false, defensePosition: false }));
          const { xyzMaterials, ...rest } = strip(card);
          out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials, { ...rest, exists: false, set: false, defensePosition: false }] } };
          lines.push(`${card.name} was sent to the graveyard (End Phase).`);
          return;
        }
        if (kind === 'extraDeck') {
          // Back to the Extra Deck, which the server keeps apart from the room: queued on the
          // board (board.returning) for the server to move (settleReturns in duelDecks.js).
          setZone(board, i, emptyZone());
          const materials = (card.xyzMaterials || []).map((m) => ({ ...strip(m), exists: false, set: false, defensePosition: false }));
          const { xyzMaterials, ...rest } = strip(card);
          out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials], returning: [...(out[owner].returning || []), { pile: 'extraDeck', card: { ...rest, exists: false, set: false, defensePosition: false } }] } };
          lines.push(`${card.name} was shuffled into ${nameOf(owner)}'s Extra Deck (End Phase).`);
          // Elemental HERO Chaos Neos: "and if you do, Set all face-up monsters on the field."
          if (/into the Extra Deck, and if you do, Set all face-up monsters on the field/i.test(card.desc || '')) setAll = card.name;
          // Magma Neos: "Return all cards on the field to the hand"; Storm Neos: "Shuffle all cards on the field into the Deck".
          const all = String(card.desc || '').match(/shuffled into the Extra Deck this way: (Return all cards on the field to the hand|Shuffle all cards on the field into the Deck)/i);
          if (all) sweeps.push({ name: card.name, to: /hand/i.test(all[1]) ? 'hand' : 'mainDeck' });
          return;
        }
        if (kind === 'spirit' && spiritStays(out, board, card)) return;
        const goes = (kind === 'opponent' && card.specialSummoned && nameOf(board) !== ending.player)
          || (kind === 'spiritSpecial' && card.specialSummoned && card.summonedTurn === ending.turn)
          || (kind === 'spirit' && ((card.summonedTurn === ending.turn && !card.specialSummoned) || card.flippedTurn === ending.turn));
        if (!goes) return;
        setZone(board, i, emptyZone());
        const materials = (card.xyzMaterials || []).map((m) => ({ ...strip(m), exists: false, set: false, defensePosition: false }));
        const { xyzMaterials, ...rest } = strip(card);
        out = { ...out, [owner]: { ...out[owner], hand: [...(out[owner].hand || []), { ...rest, exists: false, set: false, defensePosition: false }], graveyard: [...(out[owner].graveyard || []), ...materials] } };
        lines.push(`${card.name} returned to ${nameOf(owner)}'s hand (End Phase).`);
      });
    }
    for (const { name, to } of sweeps) {
      let moved = 0;
      for (const board of BOARDS) for (const row of ['m1', 'st']) ((out[board] && out[board][row]) || []).forEach((slot, i) => {
        const card = cardIn(slot);
        if (!card || !card.exists) return;
        const owner = boardOf(card.user, board), extra = /Fusion|Synchro|XYZ/i.test(card.type || '');
        const { xyzMaterials = [], ...rest } = strip(card), off = (c) => ({ ...c, exists: false, set: false, defensePosition: false });
        const cells = [...out[board][row]];
        cells[i] = emptyZone();
        out = { ...out, [board]: { ...out[board], [row]: cells } };
        const home = out[owner], materials = xyzMaterials.map((m) => off(strip(m)));
        moved++;
        out = { ...out, [owner]: { ...home, graveyard: [...(home.graveyard || []), ...materials], ...(card.isToken ? {} : to === 'hand' && !extra ? { hand: [...(home.hand || []), off(rest)] } : { returning: [...(home.returning || []), { pile: extra ? 'extraDeck' : 'mainDeck', card: off(rest) }] }) } };
      });
      if (moved) lines.push(`${name}: all cards on the field were ${to === 'hand' ? 'returned to the hand' : 'shuffled into the Deck'}.`);
    }
    if (setAll) {
      let turned = 0;
      for (const board of BOARDS) ((out[board] && out[board].m1) || []).forEach((slot, i) => {
        const card = cardIn(slot);
        if (!card || !card.exists || card.set || /Token/.test(card.type || '')) return;
        const down = { ...card, set: true, defensePosition: true, setTurn: ending.turn, ...(card.geminiActive ? { geminiActive: false } : {}) };
        setZone(board, i, slot.card ? { ...slot, card: down } : down);
        turned++;
      });
      if (turned) lines.push(`${setAll}: the face-up monsters on the field were Set.`);
    }
  }
  if (newTurn) {
    for (const board of BOARDS) {
      const row = out[board] && out[board].m1;
      if (!Array.isArray(row) || !row.some((slot) => cardIn(slot) && cardIn(slot).statsUntilTurn != null && cardIn(slot).statsUntilTurn < duel.turn)) continue;
      out = { ...out, [board]: { ...out[board], m1: row.map((slot) => {
        const card = cardIn(slot);
        if (!card || card.statsUntilTurn == null || card.statsUntilTurn >= duel.turn) return slot;
        const { statsUntilTurn, originalAtk, originalDef, ...rest } = card;
        return rest;
      }) } };
    }
  }
  if (!lines.length) return out;
  const at = Date.now();
  const log = [...((out.duel && out.duel.log) || [])];
  // Ending the turn without the End Phase: these come before the new turn's line.
  const turnLine = newTurn ? log.map((l) => l && l.text).lastIndexOf(`Turn ${duel.turn}: ${duel.turnPlayer}'s turn.`) : -1;
  log.splice(turnLine >= 0 ? turnLine : log.length, 0, ...lines.map((text) => ({ at, text })));
  return applyEquipRule({ ...out, duel: { ...out.duel, log: log.slice(-200) } });
}

// Spirits that don't go back to the hand: with Spiritual Energy Settle Machine on the field, or, as it's
// up to their player, beside Izanagi or with Mirror of Yata (the player can still return them by hand).
function spiritStays(room, board, card) {
  const live = (b, row) => ((room[b] || {})[row] || []).map(cardIn).filter((c) => c && c.exists && !c.set && !c.negated);
  return ['hostBoard', 'guestBoard'].some((b) => live(b, 'st').some((c) => c.name === 'Spiritual Energy Settle Machine' || (c.name === 'Mirror of Yata' && c.equippedTo && sameCopy(c.equippedTo, card))))
    || live(board, 'm1').some((c) => c.name === 'Izanagi');
}

// ---- negation ----
// Skill Drain, Jinzo, Royal Decree, Imperial Order and Spell Canceller, face-up on the field:
// the cards they reach have card.negated = the source's name, cleared once it's gone
// (shared/lockdown.js). A negation that lasts "until the end of this turn" (card.negated is that
// turn) ends when the next turn starts.
export function applyNegationRule(next) {
  return applyLocks(next);
}

// board.returning (cards into the stored Deck, draws, mills) is for the room rules alone: what a
// phone writes there is dropped, so no one can draw or add cards to their Deck that way.
function dropClientReturning(previous, next) {
  if (!next) return next;
  let out = next;
  for (const board of ['hostBoard', 'guestBoard']) {
    const b = out[board];
    if (!b || !('returning' in b)) continue;
    const was = previous && previous[board] && previous[board].returning;
    if (JSON.stringify(was || null) === JSON.stringify(b.returning || null)) continue;
    const { returning: _, ...rest } = b;
    out = { ...out, [board]: was ? { ...rest, returning: was } : rest };
  }
  return out;
}

// Trap Dustshoot: a player's effect took cards out of the other player's hand to that player's
// Deck (duel.toTheirDeck: { board, ids, at, from?, top?, bottom?, also? }). Only cards that were in that pile
// (hand, graveyard or banished; hand if not given) before and are gone from it now go back,
// shuffled in, on the top (Phoenix Wing Wind Blast) or on the bottom (Gravekeeper's Ambusher), through board.returning.
function applyToTheirDeck(previous, next) {
  const ask = next && next.duel && next.duel.toTheirDeck;
  const was = previous && previous.duel && previous.duel.toTheirDeck;
  if (!ask || (was && was.at === ask.at)) return next;
  const { toTheirDeck: _, ...duel } = next.duel;
  const board = ask.board === 'hostBoard' || ask.board === 'guestBoard' ? ask.board : null;
  if (!board) return { ...next, duel };
  // also: cards from another pile in the same write (the practice bot, one write for a whole effect).
  const asks = [ask, ...(Array.isArray(ask.also) ? ask.also.slice(0, 10) : [])].filter((a) => a && Array.isArray(a.ids));
  const cardsOn = (doc) => ['m1', 'st'].flatMap((row) => ((doc && doc[board] && doc[board][row]) || []).map(cardIn).filter((c) => c && c.exists));
  const returning = [...(next[board].returning || [])], start = returning.length, sent = {};
  for (const one of asks) {
    // From their field: each card that was there and is gone from it now.
    const pile = one.from === 'field' ? 'field' : one.from === 'graveyard' ? 'graveyard' : one.from === 'banished' ? 'banishedZone' : 'hand';
    const before = pile === 'field' ? cardsOn(previous).filter((c) => !c.isToken) : (previous && previous[board] && previous[board][pile]) || [];
    const now = pile === 'field' ? cardsOn(next) : (next[board] && next[board][pile]) || [];
    const back = (sent[pile] = sent[pile] || []);
    // (A whole hand, for Photon Leo.)
    for (const id of one.ids.slice(0, 60)) {
      const had = before.filter((c) => isIt(c, id)).length;
      const has = now.filter((c) => isIt(c, id)).length;
      const card = before.find((c) => isIt(c, id));
      if (!card || had <= has || back.filter((c) => isIt(c, id)).length >= had - has) continue;
      back.push(card);
      returning.push({ pile: /Fusion|Synchro|XYZ/.test(card.type || '') ? 'extraDeck' : 'mainDeck', card: pile === 'field' ? { ...card, exists: false, set: false, defensePosition: false, equippedTo: undefined } : card, ...(one.top === true ? { top: true } : one.bottom === true ? { bottom: true } : {}) });
    }
  }
  if (returning.length === start) return { ...next, duel };
  return { ...next, duel, [board]: { ...next[board], returning } };
}

// duel.noDamage, duel.viruses and duel.handSwap are the server's (server/src/special-effects.js):
// a phone's changes to them are dropped.
const SERVER_DUEL_FIELDS = ['upsideDown', 'tolls', 'noDamage', 'viruses', 'handSwap', 'extraNormal', 'skipDraws', 'endDiscard', 'reveal', 'summonMoment', 'battled', 'dragonsGone', 'normalNames'];
// Offerings to the Doomed: a player may add a skipped Draw Phase of their own (it only costs them),
// keeping every entry that was there.
function ownSkipDrawsOnly(was, now, writer) {
  if (!writer || !Array.isArray(now)) return false;
  const before = Array.isArray(was) ? was : [];
  const key = (x) => JSON.stringify(x);
  const old = new Set(before.map(key));
  const added = now.filter((x) => !old.has(key(x)));
  const kept = new Set(now.map(key));
  const stillThere = before.every((x) => kept.has(key(x)) || !(x && x.turns && x.turns.length));
  return stillThere && added.length > 0 && added.every((x) => x && (x.user === writer || x.by === writer) && Array.isArray(x.turns) && x.turns.length === 1);
}
function dropServerFields(previous, next, writer) {
  if (!next || !next.duel) return next;
  const was = (previous && previous.duel) || {};
  let duel = next.duel;
  if ((was.startedAt ?? null) !== (duel.startedAt ?? null)) return next; // a new duel starts clean
  for (const key of SERVER_DUEL_FIELDS) {
    if (JSON.stringify(duel[key] ?? null) === JSON.stringify(was[key] ?? null)) continue;
    if (key === 'skipDraws' && ownSkipDrawsOnly(was.skipDraws, duel.skipDraws, writer)) continue;
    const { [key]: _, ...rest } = duel;
    duel = key in was ? { ...rest, [key]: was[key] } : rest;
  }
  return duel === next.duel ? next : { ...next, duel };
}

// "neither player takes damage" (One Day of Peace, Crush Card Virus: duel.noDamage): Life Points a
// protected player loses to the other player's write (battle damage, burn) are given back. What
// a player writes to their own Life Points (a cost) stands.
function applyNoDamage(previous, next, writer) {
  const duel = next && next.duel;
  if (!duel || !writer || !Array.isArray(duel.noDamage) || !duel.noDamage.length || !previous) return next;
  let out = next;
  for (const [board, user] of [['hostBoard', next.host], ['guestBoard', next.opponent]]) {
    if (!user || user === writer || !takesNoDamage(duel, user)) continue;
    const before = Number(previous[board] && previous[board].lifePoints);
    const now = Number(out[board] && out[board].lifePoints);
    if (Number.isFinite(before) && Number.isFinite(now) && now < before) out = { ...out, [board]: { ...out[board], lifePoints: before } };
  }
  return out;
}

// Monsters that depend on another card, and attackers that end up in Defense Position:
//   'If "Toon World" on the field is destroyed, destroy this card.' (the Toons): once that card
//     has left the field, these monsters are destroyed.
//   "If there is no face-up Field Spell Card on the field, destroy this card." (the Malefics).
//   "If this card attacks, it is changed to Defense Position at the end of the Battle Phase (or
//     Damage Step)." (Goblin Attack Force, Spear Dragon): when the Battle Phase ends, the turn
//     player's monsters that attacked (duel.attacks) are put in Defense Position.
export const DEPENDS_ON = /If "([^"]+)" on the field is destroyed, destroy this card/i;
export const NEEDS_FIELD_SPELL = /If there is no face-up Field Spell Card on the field, destroy this card/i;
export const CLEARS_AFTER_BATTLE = /At the end of the Battle Phase, if this card battled, remove all [A-Za-z -]*Counters? (?:on|from) (?:it|this card)/i;
export const SENT_END_OF_SUMMON_TURN = /During the End Phase of the turn this card was (?:Normal |Special )?Summoned: Send it to the (?:GY|Graveyard)|During the End Phase, if this card was Normal or Flip Summoned this turn: Send it to the (?:GY|Graveyard)/i;
export const LEVEL_UP_AFTER_ATTACK = /If this card attacks, at the end of the Damage Step: Increase its Level by (\d+) until the end of this turn/i;
export const POSITION_LOCK_NEXT_TURN = /You cannot change this battle position until the end of your next turn|its battle position cannot be changed until the End Phase of your next turn|This card's battle position cannot be changed until the end of your next turn, except with a card effect/i;
export const DEFENSE_AFTER_ATTACK = /If this card attacks, (?:it is changed|change it) to Defense Position at the end of the (?:Battle Phase|Damage Step)/i;
export const TO_ATTACK_WHEN_ATTACKED = /If this card is attacked, change it to Attack Position at the end of the Damage Step/i;
// Gladiator Beast Nerokius: attacking or attacked, and monster effects as well.
export const BATTLE_LOCK = /If this card attacks or is attacked, your opponent cannot activate cards or effects until the end of the Damage Step/i;
// Goblin Marauding Squad.
export const ATTACKING_LOCK = /When this card declares an attack, your opponent cannot activate cards or effects\./i;
export const ATTACK_LOCK = /If this card attacks, your opponent cannot activate (?:any )?Spell(?:\/| or )Trap Cards until the end of the Damage Step/i;
export function applyDependsRule(previous, next) {
  if (!previous || !next || !next.duel || next.duel.result) return next;
  const faceUpNamed = (doc, name) => BOARDS.some((b) => [...((doc[b] && doc[b].st) || []), ...((doc[b] && doc[b].m1) || [])].some((slot) => { const c = cardIn(slot); return isFaceUp(c) && c.name === name; }));
  const anyFieldSpell = BOARDS.some((b) => isFaceUp(fieldSpell(next, b)));
  const ownerOf = (card, board) => (card.user && card.user === next.host ? 'hostBoard' : card.user && card.user === next.opponent ? 'guestBoard' : board);
  let out = next;
  for (const board of BOARDS) {
    const row = out[board] && out[board].m1;
    if (!Array.isArray(row)) continue;
    row.forEach((slot, i) => {
      const card = cardIn(slot);
      if (!isFaceUp(card) || card.negated) return;
      const text = String(card.desc || '');
      const lost = (() => { const m = text.match(DEPENDS_ON); return m && faceUpNamed(previous, m[1]) && !faceUpNamed(next, m[1]); })();
      if (!lost && !(NEEDS_FIELD_SPELL.test(text) && !anyFieldSpell)) return;
      const m1 = [...out[board].m1];
      m1[i] = { card: { defenseMode: false, exists: false } };
      out = { ...out, [board]: { ...out[board], m1 } };
      const owner = ownerOf(card, board);
      const { controlTaken, controlUntil, noPositionTurn, ...rest } = card;
      out = { ...out, [owner]: { ...out[owner], graveyard: [...((out[owner] && out[owner].graveyard) || []), { ...rest, exists: false, set: false, defensePosition: false, destroyedTurn: destroyedIn(out) }] } };
    });
  }
  // The monsters that battled this turn (duel.battled: { turn, ids }): both monsters of each attack
  // declared on a monster, for "if this card battled" (Mythical Beast Cerberus).
  const was = previous.duel || {}, now = out.duel;
  if (now) {
    const pa = now.pendingAttack, before = was.pendingAttack;
    const attacking = (p) => p.attackerUid || p.attackerId, attacked = (p) => p.targetUid || p.targetId;
    const fresh = pa && pa.attackerId != null && pa.targetId != null && !(sameAttack(before, pa) && (before.targetUid && pa.targetUid ? before.targetUid === pa.targetUid : before.targetId === pa.targetId));
    const kept = now.battled && now.battled.turn === now.turn ? now.battled : null;
    if (fresh) out = { ...out, duel: { ...now, battled: { turn: now.turn, ids: [...new Set([...((kept && kept.ids) || []), pa.attackerId, pa.targetId])].slice(-20), uids: [...new Set([...((kept && (kept.uids || kept.ids)) || []), attacking(pa), attacked(pa)])].slice(-20), ...(kept && kept.killUids ? { killUids: kept.killUids } : {}), kills: (kept && kept.kills) || [] } } };
    else if (now.battled && !kept) { const { battled, ...rest } = now; out = { ...out, duel: rest }; }
    // An attack on a monster that just finished: the monster that destroyed the other by battle
    // (duel.battled.kills, for "if this card destroyed a monster by battle this turn": Horus the
    // Black Flame Dragon LV6). And "If this card is attacked, change it to Attack Position at the
    // end of the Damage Step" (Big Shield Gardna).
    const done = before && before.targetId != null && !sameAttack(out.duel.pendingAttack, before);
    if (done && out.duel.battled && out.duel.battled.turn === out.duel.turn) {
      const arrived = (mark) => BOARDS.some((b) => ((out[b] && out[b].graveyard) || []).some((c) => isIt(c, mark) && !((previous[b] && previous[b].graveyard) || []).some((o) => sameCopy(o, c))));
      const killUids = [...(out.duel.battled.killUids || out.duel.battled.kills || [])], one = arrived(attacking(before)), two = arrived(attacked(before));
      const kills = [...(out.duel.battled.kills || [])];
      if (two && !one) { kills.push(before.attackerId); killUids.push(attacking(before)); }
      if (one && !two) { kills.push(before.targetId); killUids.push(attacked(before)); }
      if (kills.length !== (out.duel.battled.kills || []).length) out = { ...out, duel: { ...out.duel, battled: { ...out.duel.battled, kills: [...new Set(kills)].slice(-20), killUids: [...new Set(killUids)].slice(-20) } } };
    }
    if (done) {
      for (const board of BOARDS) {
        const row = out[board] && out[board].m1;
        const i = Array.isArray(row) ? row.findIndex((slot) => isIt(cardIn(slot), attacked(before))) : -1;
        const card = i >= 0 ? cardIn(row[i]) : null;
        if (!isFaceUp(card) || card.negated || !card.defensePosition || !TO_ATTACK_WHEN_ATTACKED.test(card.desc || '')) continue;
        const m1 = [...row];
        m1[i] = row[i] && row[i].card ? { ...row[i], card: { ...card, defensePosition: false } } : { ...card, defensePosition: false };
        out = { ...out, [board]: { ...out[board], m1 }, duel: { ...out.duel, log: [...(out.duel.log || []), { at: Date.now(), text: `${card.name} was attacked: it changed to Attack Position at the end of the Damage Step` }].slice(-200) } };
      }
    }
    // "If this card attacks, your opponent cannot activate any Spell/Trap Cards until the end of
    // the Damage Step" (Ancient Gear Golem): the attack carries the lock (pendingAttack.lockSpellTraps).
    const pa2 = out.duel.pendingAttack;
    if (pa2 && pa2.attackerId != null && !pa2.lockSpellTraps) {
      const attacker = BOARDS.map((b) => ((out[b] && out[b].m1) || []).map(cardIn).find((c) => isIt(c, pa2.attackerUid || pa2.attackerId))).find(Boolean);
      if (isFaceUp(attacker) && ((!attacker.negated && !geminiAsleep(attacker) && ATTACK_LOCK.test(attacker.desc || '')) || attackLockOf(attacker, ...(pa2.by === out.host ? [out.hostBoard, out.guestBoard] : [out.guestBoard, out.hostBoard])))) out = { ...out, duel: { ...out.duel, pendingAttack: { ...pa2, lockSpellTraps: true } } };
    }
    const paT = out.duel.pendingAttack;
    if (paT && paT.attackerId != null && !paT.lockTraps) {
      const attacker = BOARDS.map((b) => ((out[b] && out[b].m1) || []).map(cardIn).find((c) => isIt(c, paT.attackerUid || paT.attackerId))).find(Boolean);
      if (isFaceUp(attacker) && /synchro/i.test(attacker.type || '') && (attacker.materialsUsed || []).some((m) => m && m.name === 'Torapart')) out = { ...out, duel: { ...out.duel, pendingAttack: { ...paT, lockTraps: true } } };
    }
    // Dust Storm of Gusto: nothing can answer the attacks of "Gusto" monsters this turn.
    const paG = out.duel.pendingAttack;
    if (paG && paG.attackerId != null && !paG.lockAllFor && (out.duel.locks || []).some((l) => l && l.kind === 'quietGusto' && l.turn === out.duel.turn && l.by === paG.by)) {
      const attacker = BOARDS.map((b) => ((out[b] && out[b].m1) || []).map(cardIn).find((c) => isIt(c, paG.attackerUid || paG.attackerId))).find(Boolean);
      if (isFaceUp(attacker) && String(attacker.name).includes('Gusto')) out = { ...out, duel: { ...out.duel, pendingAttack: { ...paG, lockAllFor: paG.by === out.host ? out.opponent : out.host, lockAllBy: 'Dust Storm of Gusto' } } };
    }
    // Spell Wall: the Spellcaster it chose attacks.
    const paW = out.duel.pendingAttack;
    if (paW && paW.attackerId != null && !paW.lockAllFor) {
      const wall = BOARDS.map((b) => ((out[b] && out[b].m1) || []).map(cardIn).find((c) => isIt(c, paW.attackerUid || paW.attackerId))).find(Boolean);
      if (isFaceUp(wall) && wall.quietAttackTurn === out.duel.turn) out = { ...out, duel: { ...out.duel, pendingAttack: { ...paW, lockAllFor: paW.by === out.host ? out.opponent : out.host, lockAllBy: 'Spell Wall' } } };
    }
    const pa3 = out.duel.pendingAttack;
    if (pa3 && pa3.attackerId != null && !pa3.lockAllFor) {
      for (const [id, board] of BOARDS.flatMap((b) => [[pa3.attackerUid || pa3.attackerId, b], [pa3.targetUid || pa3.targetId, b]])) {
        const c = id == null ? null : ((out[board] && out[board].m1) || []).map(cardIn).find((x) => isIt(x, id));
        if (isFaceUp(c) && !c.negated && (BATTLE_LOCK.test(c.desc || '') || (id === (pa3.attackerUid || pa3.attackerId) && ATTACKING_LOCK.test(c.desc || '')))) out = { ...out, duel: { ...out.duel, pendingAttack: { ...out.duel.pendingAttack, lockAllFor: board === 'hostBoard' ? out.opponent : out.host, lockAllBy: c.name } } };
      }
    }
  }
  // The end of the Battle Phase: Mythical Beast Cerberus ("At the end of the Battle Phase, if this
  // card battled, remove all Spell Counters on it") loses its counters.
  if (was.phase === 'battle' && out.duel && out.duel.phase !== 'battle' && was.turn === out.duel.turn && was.battled && was.battled.turn === was.turn) {
    const ids = was.battled.uids || was.battled.ids || [];
    for (const board of BOARDS) {
      const row = out[board] && out[board].m1;
      if (!Array.isArray(row)) continue;
      let m1 = null;
      row.forEach((slot, i) => {
        const card = cardIn(slot);
        if (!isFaceUp(card) || card.negated || !hasIt(ids, card) || !(Number(card.counters) > 0) || !CLEARS_AFTER_BATTLE.test(card.desc || '')) return;
        m1 = m1 || [...row];
        m1[i] = slot && slot.card ? { ...slot, card: { ...card, counters: 0 } } : { ...card, counters: 0 };
        out = { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), { at: Date.now(), text: `${card.name} battled this turn: its counters were removed at the end of the Battle Phase` }].slice(-200) } };
      });
      if (m1) out = { ...out, [board]: { ...out[board], m1 } };
    }
  }
  // Road Synchron: "If this card attacks, at the end of the Damage Step: Increase its Level by 1
  // until the end of this turn." Once its attack is recorded (duel.attacks), its Level goes up.
  const now1 = out.duel;
  if (now1 && Array.isArray(now1.attacks) && now1.attacks.length && was && now1.turn === was.turn) {
    const fresh = now1.attacks.filter((i) => !(Array.isArray(was.attacks) && was.attacks.includes(i)));
    const board = now1.turnPlayer === out.host ? 'hostBoard' : now1.turnPlayer === out.opponent ? 'guestBoard' : null;
    if (fresh.length && board && Array.isArray(out[board].m1)) {
      const m1 = [...out[board].m1];
      let changed = false;
      for (const i of fresh) {
        const slot = m1[i];
        const card = cardIn(slot);
        const m = card && isFaceUp(card) && !card.negated && LEVEL_UP_AFTER_ATTACK.exec(card.desc || '');
        if (!m) continue;
        const raised = { ...card, levelNow: levelOf(card) + Number(m[1]), levelUntil: now1.turn };
        m1[i] = slot && slot.card ? { ...slot, card: raised } : raised;
        changed = true;
      }
      if (changed) out = { ...out, [board]: { ...out[board], m1 } };
    }
  }
  // The end of the Battle Phase: attackers with DEFENSE_AFTER_ATTACK go to Defense Position.
  const now2 = out.duel;
  if (now2 && was.phase === 'battle' && now2.phase !== 'battle' && was.turn === now2.turn && Array.isArray(was.attacks) && was.attacks.length) {
    const board = now2.turnPlayer === out.host ? 'hostBoard' : now2.turnPlayer === out.opponent ? 'guestBoard' : null;
    if (board && Array.isArray(out[board].m1)) {
      const m1 = [...out[board].m1];
      let changed = false;
      for (const i of was.attacks) {
        const slot = m1[i];
        const card = cardIn(slot);
        if (!isFaceUp(card) || card.defensePosition || geminiAsleep(card) || !DEFENSE_AFTER_ATTACK.test(card.desc || '')) continue;
        // Goblin Attack Force: "and its battle position cannot be changed until the End Phase of
        // your next turn" (card.positionLockUntil: the last turn it's locked; src/utils/position.js).
        const lock = POSITION_LOCK_NEXT_TURN.test(card.desc || '') ? { positionLockUntil: now2.turn + 2 } : {};
        const turned = { ...card, defensePosition: true, ...lock };
        m1[i] = slot && slot.card ? { ...slot, card: turned } : turned;
        changed = true;
      }
      if (changed) out = { ...out, [board]: { ...out[board], m1 } };
    }
  }
  return out;
}

// A card always goes to its owner's graveyard, banished pile or hand, whoever controlled it: a
// monster taken with Creature Swap or Change of Heart and destroyed by battle goes to its owner
// (card.user), and that player's screen then sees it arrive (Dupe Frog's "sent to the GY").
const OWNER_PILES = ['graveyard', 'banishedZone', 'hand'];
export function applyOwnerPiles(previous, next) {
  if (!previous || !next) return next;
  const boardOf = (user) => (user && user === next.host ? 'hostBoard' : user && user === next.opponent ? 'guestBoard' : null);
  let out = next;
  for (const board of BOARDS) {
    for (const pile of OWNER_PILES) {
      const list = out[board] && out[board][pile];
      if (!Array.isArray(list) || !list.length) continue;
      const was = new Map();
      for (const c of (previous[board] && previous[board][pile]) || []) if (c) was.set(c.id, (was.get(c.id) || 0) + 1);
      const seen = new Map();
      const stay = [];
      const away = [];
      for (const c of list) {
        const k = c ? (seen.get(c.id) || 0) + 1 : 0;
        if (c) seen.set(c.id, k);
        const owner = c && !c.isToken && boardOf(c.user);
        if (c && k > (was.get(c.id) || 0) && owner && owner !== board && !(pile === 'hand' && c.exchanged)) {
          const { controlTaken, controlUntil, controlBy, noPositionTurn, ...rest } = c;
          away.push([owner, rest]);
        } else stay.push(c);
      }
      if (!away.length) continue;
      out = { ...out, [board]: { ...out[board], [pile]: stay } };
      for (const [owner, c] of away) out = { ...out, [owner]: { ...out[owner], [pile]: [...((out[owner] && out[owner][pile]) || []), c] } };
    }
  }
  return out;
}

// "Dupe Frog missed the timing: ...": a note in the duel log when a "When ... : You can" graveyard
// effect isn't offered because the card was a cost or used for a Summon (shared/triggers.js).
// "Once per turn" without "You can only use this effect of ... once per turn" is per copy: a
// card that leaves the field and comes back is a new card, and can use it again that turn (Swap
// Frog returned to the hand and Special Summoned again). A soft use is recorded with its zone
// (card-actions.js limitKey: "Swap Frog#2@monsters:3"); once a different card, or none, is in that
// zone, the use is let go.
export function applySoftLimitReset(previous, next) {
  const used = next && next.duel && next.duel.used;
  if (!previous || !Array.isArray(used) || !used.length) return next;
  const rows = { monsters: 'm1', spelltraps: 'st' };
  const boardOf = (by) => (by === next.host ? 'hostBoard' : by === next.opponent ? 'guestBoard' : null);
  const slotCard = (room, board, row, index) => { const slot = room[board] && room[board][row] && room[board][row][index]; const c = slot && slot.card ? slot.card : slot; return c && c.exists ? c : null; };
  const PILES = { monsters: ['m1', 'st'], spelltraps: ['m1', 'st'], hand: ['hand'], graveyard: ['graveyard'], banished: ['banishedZone'] };
  const holds = (room, uid, zone) => ['hostBoard', 'guestBoard'].some((b) => PILES[zone].some((row) => ((room[b] && room[b][row]) || []).some((slot) => { const c = slot && slot.card ? slot.card : slot; return c && c.uid === uid; })));
  const onFieldAs = (room, uid) => { for (const b of ['hostBoard', 'guestBoard']) for (const row of ['m1', 'st']) for (const slot of (room[b] && room[b][row]) || []) { const c = slot && slot.card ? slot.card : slot; if (c && c.exists && c.uid === uid) return c; } return null; };
  const kept = used.filter((u) => {
    // Which copy is known: let go once it leaves where it was used (the field, for one on the field).
    if (u && u.uid && typeof u.key === 'string') {
      const zone = u.key.startsWith('xyzResponse:') ? 'monsters' : (u.key.match(/@(\w+)(?::\d+)?$/) || [])[1];
      if (!PILES[zone]) return true;
      // A card that returned itself (Swap Frog) had left before the phone recorded the use.
      if (!holds(previous, u.uid, zone)) return PILES[zone][0] !== 'm1' || holds(next, u.uid, zone);
      return holds(next, u.uid, zone) && !(PILES[zone][0] === 'm1' && newArrival(onFieldAs(previous, u.uid), onFieldAs(next, u.uid)));
    }
    const m = u && typeof u.key === 'string' && u.key.match(/^(.*)#[^@]*@(monsters|spelltraps):(\d+)$/);
    if (!m) return true;
    const board = boardOf(u.by);
    if (!board) return true;
    const row = rows[m[2]], index = Number(m[3]);
    const was = slotCard(previous, board, row, index), now = slotCard(next, board, row, index);
    // It left (or was replaced) in this update: the copy that used it is gone.
    if (was && was.name === m[1] && (!now || !sameCopy(now, was))) return false;
    return true;
  });
  return kept.length === used.length ? next : { ...next, duel: { ...next.duel, used: kept } };
}
export function applyMissedTimingNotes(previous, next) {
  if (!previous || !next || !next.duel) return next;
  const notes = missedTimingNotes(previous, next);
  if (!notes.length) return next;
  const at = Date.now();
  return { ...next, duel: { ...next.duel, log: [...(next.duel.log || []), ...notes.map((text) => ({ at, text }))].slice(-200) } };
}
// A Trap monster (card.trapMonster, shared/card-actions.js) is a monster only on the field: once
// it's in a graveyard, a hand or banished, it's the Trap Card it was again.
const TRAP_PILES = ['graveyard', 'hand', 'banishedZone'];
export function applyTrapMonsterRule(next) {
  if (!next) return next;
  let out = next;
  for (const b of BOARDS) {
    const board = out[b];
    if (!board) continue;
    for (const pile of TRAP_PILES) {
      const list = board[pile];
      if (!Array.isArray(list) || !list.some((c) => c && c.trapMonster)) continue;
      const fixed = list.map((c) => {
        if (!c || !c.trapMonster) return c;
        const { trapMonster, summonedTurn, specialSummoned, ...rest } = c;
        return { ...rest, ...trapMonster };
      });
      out = { ...out, [b]: { ...out[b], [pile]: fixed } };
    }
  }
  return out;
}

// A Fusion, Synchro or Xyz Monster can't be in the hand: an effect that would return it there
// (Compulsory Evacuation Device) sends it to its owner's Extra Deck.
const EXTRA_DECK = (c) => !!c && (c.frameType ? /^(?:fusion|synchro|xyz|link)/.test(c.frameType) : /\b(?:Fusion|Synchro|XYZ|Link) /i.test(c.type || ''));
export function applyExtraDeckReturns(next) {
  if (!next || !next.duel) return next;
  let out = next;
  const lines = [];
  for (const [board, name] of [['hostBoard', next.host], ['guestBoard', next.opponent]]) {
    const b = out[board], back = ((b && b.hand) || []).filter(EXTRA_DECK);
    if (!back.length) continue;
    out = { ...out, [board]: { ...b, hand: b.hand.filter((c) => !EXTRA_DECK(c)), returning: [...(b.returning || []), ...back.map((card) => ({ pile: 'extraDeck', card: { ...card, exists: false, set: false } }))] } };
    lines.push(`${back.map((c) => c.name).join(' and ')} returned to ${name}'s Extra Deck.`);
  }
  if (!lines.length) return next;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

// Surrender always works: when a rule throws on this room, the writer's own surrender still ends
// the duel (duel.js surrenderAnyway). Any other write fails as before, and nothing is saved.
// options.onError(err, { surrendered }): told of a rule that threw (the server records it).
export function applyRoomRules(before, written, options) {
  try {
    return applyCardRules(before, written, options);
  } catch (err) {
    let ended = null;
    try { ended = surrenderAnyway(before, written, (options && options.writer) || null); } catch { ended = null; }
    try { if (options && typeof options.onError === 'function') options.onError(err, { surrendered: !!ended }); } catch { /* the record is not what matters here */ }
    if (!ended) throw err;
    console.error('A card rule failed on a surrender, so the duel was ended without the card rules:', err);
    return ended;
  }
}
// A surrender is the player's own: one written for the other player is dropped. (When nobody says
// who wrote it, as in a rule's own test, it stands.)
function ownSurrender(before, written, writer) {
  const now = written && written.duel && written.duel.surrender;
  if (!writer || now == null || now === writer || (before && before.duel && before.duel.surrender === now)) return written;
  const { surrender, ...duel } = written.duel;
  return { ...written, duel: { ...duel, ...(before && before.duel && 'surrender' in before.duel ? { surrender: before.duel.surrender } : {}) } };
}
function applyCardRules(before, given, options) {
  const written = ownSurrender(before, given, (options && options.writer) || null);
  // Every card has its uid before any rule looks: a rule compares the two rooms copy by copy.
  const previous = stampRoom(before);
  const next = markOpenField(previous, stampAttack(previous, stampRoom(carryUids(previous, written))));
  const trusted = !!(options && options.trusted);
  const writer = (options && options.writer) || null;
  const linked = applyTopEvents(previous, applyTrapMonsterRule(applyToTheirDeck(previous, applyChainRelease(applyClearWater(applyDefenseSelfDestroy(applyDefenseDestroysBoth(applyBondRule(previous, trusted ? next : dropServerFields(previous, dropClientReturning(previous, next), (options && options.writer) || null)))))))), writer);
  const settled = applySoftLimitReset(previous, applyMissedTimingNotes(previous, applySummonMoment(previous, applyNoDamage(previous, applyTurnRecord(previous, applyGraveStamps(previous, (options && options.writer) || null, applyFieldRules(previous, applyActivationWindow(previous, applySummonWindow(previous, applyNegationRule(applyEndPhaseRule(previous, applyDuelRules(previous, applyUpkeepRule(previous, applyCreatureSwap(previous, applyChainRule(previous, applyCounterRule(previous, applyLeftFieldRule(applySummonTurnRule(previous, applyBanishOnLeaveRule(previous, applyCountdowns(previous, applyControlEquips(previous, applyEquipRule(applyXyzMaterialRule(applyFieldSpellRule(previous, applySaving(previous, applyBattleSubstitutes(previous, applyComeBackRule(previous, applyStandbyRule(previous, applyDependsRule(previous, applyOwnerPiles(previous, applyLaterRule(previous, applyUnstick(previous, linked, writer))))))), { writer }))))))))))))), options)))))))), (options && options.writer) || null))));
  return stampWaiting(previous, endChoice(stampStays(previous, stampRoom(applyBlockedZones(previous, applyDeclaredRule(applyLeftStamps(previous, writer, applyExtraDeckReturns(applyTopRules(previous, settled, writer)))))))));
}
