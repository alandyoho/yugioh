// The duel itself: who goes first, whose turn and phase it is, what happened, and who won.
// It lives in room.duel and the server keeps it up to date on every write to a room, so every
// screen and the practice bot see the same thing.
//
//   room.duel = {
//     startedAt, coin: 'heads' | 'tails', firstPlayer,   // coin null: the loser of a Match's last duel chose
//     turn, turnPlayer, phase,           // phase: one of PHASES
//     surrender, deckOut,                // written by a player's screen: that player loses
//     view: { by, zone, owner }          // written by a screen when a player looks at a zone;
//                                        // the server logs it and removes it
//     battle: { by, attacker, target }   // an attack being declared (target null: directly);
//                                        // logged and removed like view
//     attacks: [zone index, ...]         // monsters that attacked this turn; cleared each turn
//     normalSummon: { turn, by, name }  // the turn's Normal Summon or Set (name null for a Set)
//     pendingAttack: { by, attackerIndex, attackerId, attackerName, targetIndex, targetId,
//                      targetName, status }   // an attack waiting for the defender's answer
//                                        // (status 'declared' or 'responding'); no time limit
//     boosts: [{ name, board, index, id, atk, def, until, turn, by }]
//                                        // ATK/DEF changes that last until the end of the turn
//                                        // ('turn'), the Battle Phase ('battle') or the next turn
//                                        // ('nextTurn'); see shared/stats.js. Dropped here when due.
//     locks: [{ by, turn, kind, source }]
//                                        // a player's own restrictions for the rest of a turn,
//                                        // from using a card (Soul Charge: kind 'noBattlePhase';
//                                        // Pot of Duality: 'noSpecialSummon'); see
//                                        // shared/restrictions.js. Dropped here when the turn ends.
//     event: { by, kind, ... }           // an attack step or a Tribute Summon (EVENTS), logged and removed
//     drawOffer, drawRefused             // a draw offered or turned down; only the server writes
//                                        // them (drawOffer.js)
//     nudges: { <username>: when }      // each player's last nudge; only the server writes it (nudge.js)
//     result: null | { winner, loser, reason }   // winner and loser are null for a draw
//     shown: [{ by, id, name, at }]     // cards added from the Deck that the other player is shown
//     log: [{ at, text }]                // oldest first, last LOG_LIMIT entries
//   }
//
// Players write turn, turnPlayer and phase themselves (the "Next phase" button); the server
// adds the coin toss, the log and the result.

import { banishedFaceDown } from '../shared/hidden-cards.js';
import { isDeepStrictEqual } from 'node:util';
import { matchGoing, matchWinningAttack, newMatch, scoreDuel } from './match.js';
import { freshBoards } from './rematch.js';
import { sameCopy } from '../shared/copies.js';
import { hasExodia } from '../shared/special-flips.js';
import { counterWinners } from '../shared/counters.js';
import { topWinners, lastTurnResult } from '../shared/top-rules.js';

export const PHASES = ['draw', 'standby', 'main1', 'battle', 'main2', 'end'];
export const PHASE_NAMES = { draw: 'Draw Phase', standby: 'Standby Phase', main1: 'Main Phase 1', battle: 'Battle Phase', main2: 'Main Phase 2', end: 'End Phase' };
export const LOG_LIMIT = 200;

const BOARDS = ['hostBoard', 'guestBoard'];
const UNTILS = ['turn', 'battle', 'nextTurn', 'attack'];

// Keeps only well-formed boosts (a screen wrote them), stamping each with the turn it was added.
function cleanBoosts(list, duel) {
  if (!Array.isArray(list)) return [];
  return list.slice(-40).filter((b) => b && BOARDS.includes(b.board) && Number.isInteger(b.index) && b.index >= 1 && b.index <= 5
    && UNTILS.includes(b.until) && Number.isFinite(Number(b.atk)) && Number.isFinite(Number(b.def)))
    .map((b) => ({
      name: String(b.name || 'a card').slice(0, 80), board: b.board, index: b.index, ...(b.id !== undefined ? { id: b.id } : {}),
      atk: Math.max(-10000, Math.min(10000, Number(b.atk))), def: Math.max(-10000, Math.min(10000, Number(b.def))),
      until: b.until, turn: Number.isInteger(b.turn) ? b.turn : duel.turn, ...(typeof b.by === 'string' ? { by: b.by.slice(0, 40) } : {}),
    }));
}
const UNTIL_TEXT = { attack: 'for this battle', turn: 'until the end of the turn', battle: 'until the end of the Battle Phase', nextTurn: "until the end of the opponent's next turn" };
const statText = (atk, def) => {
  const part = (n, w) => (n ? `${n > 0 ? 'gains' : 'loses'} ${Math.abs(n)} ${w}` : '');
  if (atk && atk === def) return part(atk, 'ATK/DEF');
  return [part(atk, 'ATK'), part(def, 'DEF')].filter(Boolean).join(' and ');
};
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
// The generic Token card ("This card can be used as any Token.") has no name: the log calls it "a Token".
const named = (card) => (card.name ? card : { ...card, name: card.id === 'token' || /\bToken\b/.test(card.desc || '') ? 'a Token' : 'a card' });
const present = (slot) => {
  const card = cardIn(slot);
  return card && card.exists ? named(card) : null;
};
const sameCard = (a, b) => a && b && sameCopy(a, b);
const position = (c) => (c.defensePosition ? 'Defense Position' : 'Attack Position');

function ownerOf(room, board) {
  return board === 'hostBoard' ? room.host : room.opponent;
}

// first: the player going first, if that's already decided (a Match's later duels); otherwise a coin toss.
export function newDuel(room, now, random, first = null) {
  const coin = first ? null : random() < 0.5 ? 'heads' : 'tails';
  // Heads: the host goes first.
  const firstPlayer = first || (coin === 'heads' ? room.host : room.opponent);
  return {
    startedAt: now,
    coin,
    firstPlayer,
    turn: 1,
    turnPlayer: firstPlayer,
    phase: 'draw',
    surrender: null,
    deckOut: null,
    result: null,
    log: [{ at: now, text: coin ? `Coin toss: ${coin === 'heads' ? 'Heads' : 'Tails'}. ${firstPlayer} goes first.` : `${firstPlayer} goes first.` }],
  };
}

// What changed in one row of zones (Monster or Spell & Trap), as log lines.
function describeRow(name, zone, before = [], after = []) {
  const lines = [];
  const removed = [];
  const added = [];
  const count = Math.max(before.length, after.length);
  for (let i = 0; i < count; i++) {
    const was = present(before[i]);
    const now = present(after[i]);
    if (was && now && sameCard(was, now)) {
      if (was.set && !now.set) {
        // Turned face-up into Attack Position is a Flip Summon; a face-down monster that's attacked
        // is flipped face-up in Defense Position.
        if (zone !== 'm1') lines.push(`${name} activated ${now.name}.`);
        else lines.push(now.defensePosition ? `${name} flipped ${now.name} face-up.` : `${name} Flip Summoned ${now.name}.`);
      } else if (!was.set && now.set) {
        lines.push(`${name} set ${zone === 'm1' ? 'a monster' : 'a card'} face-down.`);
      } else if (zone === 'm1' && now.geminiActive && !was.geminiActive) {
        lines.push(`${name} Gemini Summoned ${now.name}.`);
      } else if (zone === 'm1' && !!was.defensePosition !== !!now.defensePosition && !now.set) {
        lines.push(`${name} changed ${now.name} to ${position(now)}.`);
      }
      continue;
    }
    if (was) removed.push(was);
    if (now) added.push(now);
  }
  for (const card of added) {
    // A card that only moved to another zone of the same row isn't news.
    const moved = removed.findIndex((r) => sameCard(r, card));
    if (moved !== -1) { removed.splice(moved, 1); continue; }
    if (zone === 'm1') {
      // One taken face-down (Creature Swap) isn't a Set, and stays unnamed.
      if (card.set && card.controlTaken) lines.push(`${name} took control of a face-down monster.`);
      else if (card.set) lines.push(`${name} set a monster.`);
      // Revival Jam and the like: the server's own line says it came back.
      else if (card.cameBack) continue;
      // A monster that belongs to the other player (Number 11: Big Eye, Change of Heart).
      else if (card.controlTaken) lines.push(`${name} took control of ${card.name}.`);
      else if (Array.isArray(card.xyzMaterials) && card.xyzMaterials.length) lines.push(`${name} Xyz Summoned ${card.name}.`);
      else lines.push(`${name} summoned ${card.name}${card.defensePosition ? ' in Defense Position' : ''}.`);
    } else if (card.set) {
      lines.push(`${name} set a card.`);
    } else if (card.equipMonster) {
      // A monster equipped to another (Thousand-Eyes Restrict): not an activation.
      lines.push(`${name} equipped ${card.name} to a monster.`);
    } else {
      lines.push(`${name} activated ${card.name}.`);
    }
  }
  return lines;
}

const names = (cards) => {
  const list = cards.map((c) => c.name);
  return list.length <= 2 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
};

// What changed on one player's side of the field, as log lines.
function describeBoard(name, before, after, duel, now = Date.now()) {
  if (!before || !after) return [];
  const lines = [];
  lines.push(...describeRow(name, 'm1', before.m1, after.m1));
  lines.push(...describeRow(name, 'st', before.st, after.st));

  const grew = (zone) => {
    const was = Array.isArray(before[zone]) ? before[zone].length : 0;
    const now = Array.isArray(after[zone]) ? after[zone] : [];
    return now.length > was ? now.slice(was) : [];
  };
  const toGraveyard = grew('graveyard');
  if (toGraveyard.length) lines.push(`${names(toGraveyard)} ${toGraveyard.length === 1 ? 'was' : 'were'} sent to ${name}'s graveyard.`);
  const banished = grew('banishedZone');
  // One banished face-down isn't named: the other player reads this too.
  const open = banished.filter((c) => !banishedFaceDown(c)), down = banished.length - open.length;
  if (open.length) lines.push(`${names(open)} ${open.length === 1 ? 'was' : 'were'} banished.`);
  if (down) lines.push(`${name}: ${down === 1 ? 'a card was' : `${down} cards were`} banished face-down.`);

  const handBefore = Array.isArray(before.hand) ? before.hand.length : 0;
  const handAfter = Array.isArray(after.hand) ? after.hand.length : 0;
  if (handAfter > handBefore) {
    const dealt = Array.isArray(duel.dealt) ? duel.dealt : [];
    if (handBefore === 0 && !dealt.includes(name)) {
      duel.dealt = [...dealt, name];
      lines.push(`${name} drew their opening hand.`);
    } else {
      // Where each new card came from: back from the field (named unless it was face-down), the
      // graveyard or the banished cards. The rest came from the Deck, which nobody sees.
      const had = new Map();
      for (const c of before.hand || []) if (c && c.id != null) had.set(c.id, (had.get(c.id) || 0) + 1);
      const fresh = [];
      for (const c of after.hand || []) {
        if (c && c.id != null && had.get(c.id)) { had.set(c.id, had.get(c.id) - 1); continue; }
        if (c) fresh.push(c);
      }
      const was = (list, id) => (list || []).map(present).find((c) => c && c.id === id) || null;
      // Counted: taking 1 of 2 copies leaves the other there.
      const copies = (list, id) => (list || []).filter((c) => c && c.id === id).length;
      const leftList = (list, id) => copies(list, id) > copies(after[list === before.graveyard ? 'graveyard' : 'banishedZone'], id);
      const returned = [], fromGy = [], fromBanished = [], searched = [];
      let fromDeck = 0;
      for (const c of fresh) {
        const onField = c.id != null && (was(before.m1, c.id) || was(before.st, c.id));
        if (onField) returned.push(onField);
        else if (c.id != null && leftList(before.graveyard, c.id)) fromGy.push(c);
        else if (c.id != null && leftList(before.banishedZone, c.id)) fromBanished.push(c);
        // An effect said which cards it could be, so the other player sees it (card-actions.js).
        else if (c.addedFrom && c.addedFrom.zone === 'deck' && c.addedFrom.shown === true && c.addedFrom.turn === duel.turn) searched.push(c);
        else fromDeck++;
      }
      const shown = returned.filter((c) => !c.set), hidden = returned.length - shown.length;
      if (shown.length) lines.push(`${names(shown)} returned to ${name}'s hand.`);
      if (hidden) lines.push(`${hidden === 1 ? 'A face-down card' : `${hidden} face-down cards`} returned to ${name}'s hand.`);
      if (fromGy.length) lines.push(`${name} added ${names(fromGy)} from their graveyard to their hand.`);
      if (fromBanished.length) {
        // One banished face-down (Different Dimension Capsule) stays unknown.
        const was = (c) => (before.banishedZone || []).find((b) => b && sameCopy(b, c));
        const known = fromBanished.filter((c) => !banishedFaceDown(was(c))), unknown = fromBanished.length - known.length;
        if (known.length) lines.push(`${name} added ${names(known)} from their banished cards to their hand.`);
        if (unknown) lines.push(`${name} added ${unknown === 1 ? 'a face-down banished card' : `${unknown} face-down banished cards`} to their hand.`);
      }
      if (searched.length) {
        lines.push(`${name} added ${names(searched)} from their Deck to their hand.`);
        // The other player's phone shows them (watchChain in the duel screen).
        duel.shown = [...(Array.isArray(duel.shown) ? duel.shown : []), ...searched.map((c) => ({ by: name, id: c.id, name: c.name, at: now }))].slice(-8);
      }
      if (fromDeck) {
        if (duel.phase === 'draw' && duel.turnPlayer === name && fromDeck === 1 && fresh.length === 1) lines.push(`${name} drew a card.`);
        else lines.push(`${name} added ${fromDeck === 1 ? 'a card' : `${fromDeck} cards`} to their hand.`);
      }
    }
  }

  if (typeof before.lifePoints === 'number' && typeof after.lifePoints === 'number' && before.lifePoints !== after.lifePoints) {
    const diff = after.lifePoints - before.lifePoints;
    lines.push(`${name}: ${before.lifePoints} → ${after.lifePoints} LP (${diff > 0 ? '+' : '−'}${Math.abs(diff)}).`);
  }
  return lines;
}

const EVENTS = {
  special: (by, e) => `${by} carried out ${e.name}: ${e.text}.`,
  interrupted: (by, e) => (typeof e.name === 'string' ? `${e.name.slice(0, 80)} was interrupted: ${by} left the duel while carrying it out. It may be only partly done.` : null),
  noResponse: (by) => `${by} didn't respond.`,
  noSummonResponse: (by) => `${by} didn't respond to the Summon.`,
  noActivationResponse: (by) => `${by} didn't respond.`,
  upkeepPaid: (by, e) => `${by} paid ${e.pay} LP to keep ${e.name}.`,
  upkeepDestroyed: (by, e) => `${e.name} was destroyed: ${by} didn't pay for it.`,
  selfDestroyed: (by, e) => (typeof e.name === 'string' && typeof e.why === 'string' ? `${e.name.slice(0, 80)} was destroyed: ${e.why.slice(0, 80)}.` : null),
  upkeepSentHand: (by, e) => (typeof e.name === 'string' && Number.isInteger(e.n) ? `${by} sent their whole hand (${e.n} card${e.n === 1 ? '' : 's'}) to the Graveyard to keep ${e.name.slice(0, 80)}.` : null),
  upkeepSent: (by, e) => (typeof e.name === 'string' && typeof e.card === 'string' ? `${by} sent ${e.card.slice(0, 80)} from their hand to the Graveyard to keep ${e.name.slice(0, 80)}.` : null),
  upkeepRevealed: (by, e) => (typeof e.name === 'string' && typeof e.card === 'string' ? `${by} revealed ${e.card.slice(0, 80)} from their hand to keep ${e.name.slice(0, 80)}.` : null),
  upkeepTributed: (by, e) => (typeof e.name === 'string' && typeof e.card === 'string' ? `${by} Tributed ${e.card.slice(0, 80)} to keep ${e.name.slice(0, 80)}.` : null),
  negatedActivation: (by, e) => `${by} negated ${e.target || 'the activation'} with ${e.name || 'a card'}.`,
  reflectedDamage: (by, e) => e.stopped ? `${by} used ${e.name || 'a card'}: ${e.stopped === 'fake' ? `it's destroyed instead of their Trap Cards by ${e.target || 'the effect'}` : e.stopped === 'spare' ? `their monsters aren't destroyed by ${e.target || 'the effect'}` : e.stopped === 'void' ? `the damage from ${e.target || 'the effect'} becomes 0` : `they take no damage from ${e.target || 'the effect'}`}.` : e.absorb ? `${by} used ${e.name || 'a card'}: they gain the damage from ${e.target || 'the effect'} as LP.` : `${by} used ${e.name || 'a card'}: the damage from ${e.target || 'the effect'} goes to its own player.`,
  effectBecame: (by, e) => `${by} used ${e.name || 'a card'}: the effect of ${e.target || 'the card'} becomes "Destroy 1 Spell/Trap Card your opponent controls".`,
  retargeted: (by, e) => `${by} used ${e.name || 'a card'} to change the target of ${e.target || 'the effect'}.`,
  summonResponse: (by, e) => `${by} responded to the Summon with ${e.name || 'a card'}${e.destroyed && e.destroyed.length ? `: ${e.destroyed.join(', ')} ${e.banish ? 'banished' : 'destroyed'}` : ''}.`,
  responded: (by) => `${by} responded to the attack.`,
  continued: () => 'The attack continued.',
  // What a card answering the attack didn't destroy, or destroyed instead: { lines }.
  spared: (by, e) => (Array.isArray(e.lines) ? e.lines : []).filter((t) => typeof t === 'string').slice(0, 6).map((t) => t.slice(0, 160)).join(' ') || null,
  stopped: (by) => `${by} stopped the attack.`,
  fizzled: (by, e) => `${e.name || 'The card'} had no effect: the attack it answered was over.`,
  manual: (by) => `${by} chose to resolve the attack by hand.`,
  cancelled: (by) => `${by} called off the attack.`,
  damageStep: (by) => `${by} can use a card in the Damage Step.`,
  attackerGone: () => 'The attack ended: the attacking monster is no longer on the field.',
  attackReplay: (by, e) => (typeof e.gone === 'string' ? `${e.gone.slice(0, 80)} is no longer there to attack: ${by} chooses again.` : 'A monster is in the way of the direct attack now: the attacking player chooses again.'),
  targetGone: () => 'The attack ended: its target is no longer on the field.',
  shuffled: (by) => `${by} shuffled their Deck.`,
  extraDraw: (by) => `${by} drew an extra card, outside their normal draw.`,
  deckOrder: (by) => `${by} looked through their Deck in draw order.`,
  // A card effect the app carried out: { name, steps: ["Draw 2 cards", ...] }
  effect: (by, e) => {
    const steps = (Array.isArray(e.steps) ? e.steps : []).filter((t) => typeof t === 'string').slice(0, 8).map((t) => t.slice(0, 120));
    if (typeof e.name !== 'string' || !steps.length) return null;
    const replaced = (Array.isArray(e.replaced) ? e.replaced : []).filter((t) => typeof t === 'string').slice(0, 6).map((t) => t.slice(0, 160));
    return `${by} carried out ${e.name.slice(0, 80)}: ${steps.join('; ')}.${replaced.length ? ` ${replaced.join(' ')}` : ''}`;
  },
  // A card's ATK/DEF change until the end of the turn: { name, targets: [monster names], atk, def, until }
  boost: (by, e) => {
    const targets = (Array.isArray(e.targets) ? e.targets : []).filter((n) => typeof n === 'string').slice(0, 10).map((n) => n.slice(0, 80));
    const change = statText(Number(e.atk) || 0, Number(e.def) || 0);
    if (typeof e.name !== 'string' || !targets.length || !change || !UNTIL_TEXT[e.until]) return null;
    const who = targets.length === 1 ? targets[0] : `${targets.slice(0, -1).join(', ')} and ${targets.at(-1)}`;
    return `${by} used ${e.name.slice(0, 80)}: ${who} ${targets.length === 1 ? change : change.replace(/\bgains\b/g, 'gain').replace(/\bloses\b/g, 'lose')} ${UNTIL_TEXT[e.until]}.`;
  },
  // Number 96: Dark Mist: { name, target, self, atk }.
  halved: (by, e) => (typeof e.name === 'string' && typeof e.target === 'string' && typeof e.self === 'string' && Number(e.atk) > 0
    ? `${by} used ${e.name.slice(0, 80)}: ${e.target.slice(0, 80)}'s ATK was halved (-${Number(e.atk)}), and ${e.self.slice(0, 80)} gained ${Number(e.atk)} ATK.` : null),
  undo: (by) => `${by} took back their last move.`,
  declined: (by, e) => (e.zone === 'hand' ? `${by} declined to show their hand.` : e.zone === 'graveyard' ? `${by} declined to let a card be taken from their graveyard.` : null),
  equipped: (by, e) => typeof e.name === 'string' && typeof e.target === 'string'
    ? `${by} equipped ${e.name.slice(0, 80)} to ${e.target.slice(0, 80)}.` : null,
  usedCard: (by, e) => {
    if (e.from === 'st') return typeof e.name === 'string' ? `${by} activated ${e.name.slice(0, 80)}.` : null;
    const where = { hand: 'from their hand', graveyard: 'from their graveyard', banishedZone: 'while it was banished', m1: 'on the field' }[e.from];
    return typeof e.name === 'string' && where ? `${by} used ${e.name.slice(0, 80)} ${where}.` : null;
  },
  ritual: (by, e) => {
    if (typeof e.name !== 'string') return null;
    const names = (Array.isArray(e.tributes) ? e.tributes : []).filter((n) => typeof n === 'string').slice(0, 6).map((n) => n.slice(0, 80));
    const spell = typeof e.spell === 'string' ? ` with ${e.spell.slice(0, 80)}` : '';
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    return `${by} Ritual Summoned ${e.name.slice(0, 80)}${spell}${names.length ? `, ${e.fromDeck ? 'sending' : 'tributing'} ${list}${e.fromDeck ? ' from the Deck' : ''}` : ''}.`;
  },
  discarded: (by, e) => {
    const names = (Array.isArray(e.names) ? e.names : []).filter((n) => typeof n === 'string').slice(0, 10).map((n) => n.slice(0, 80));
    if (!names.length) return null;
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    return `${by} discarded ${list} for the hand size limit.`;
  },
  synchro: (by, e) => {
    const names = (Array.isArray(e.materials) ? e.materials : []).filter((n) => typeof n === 'string').slice(0, 6).map((n) => n.slice(0, 80));
    if (!names.length || typeof e.name !== 'string') return null;
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    return `${by} sent ${list} to the graveyard to Synchro Summon ${e.name.slice(0, 80)}.`;
  },
  contact: (by, e) => {
    const names = (Array.isArray(e.materials) ? e.materials : []).filter((n) => typeof n === 'string').slice(0, 6).map((n) => n.slice(0, 80));
    if (!names.length || typeof e.name !== 'string') return null;
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    return `${by} ${e.how === 'banish' ? 'banished' : 'shuffled'} ${list}${e.how === 'banish' ? '' : ' into the Deck'} to Contact Fusion ${e.name.slice(0, 80)}.`;
  },
  // Attach Material, from the Xyz Monster's menu: { name, materials: [card names] }
  attached: (by, e) => {
    const all = (Array.isArray(e.materials) ? e.materials : []).filter((n) => typeof n === 'string').slice(0, 10).map((n) => n.slice(0, 80));
    if (!all.length || typeof e.name !== 'string') return null;
    return `${by} attached ${all.length === 1 ? all[0] : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`} to ${e.name.slice(0, 80)} as Xyz Material.`;
  },
  tribute: (by, e) => {
    const names = (Array.isArray(e.tributes) ? e.tributes : []).filter((n) => typeof n === 'string').slice(0, 5);
    if (!names.length) return null;
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    return `${by} tributed ${list} for a Tribute ${e.set ? 'Set' : 'Summon'}.`;
  },
};

const VIEWABLE = {
  graveyard: (whose) => `looked at ${whose} graveyard`,
  banishedZone: (whose) => `looked at ${whose} banished cards`,
  extraDeck: (whose) => `looked at ${whose} Extra Deck`,
  mainDeck: (whose) => `looked through ${whose} Deck`,
  hand: (whose) => `looked at ${whose} hand`,
};
const VIEW_REPEAT_MS = 15000; // the same look again this soon isn't logged twice

function describeView(room, view) {
  const players = [room.host, room.opponent];
  if (!view || !players.includes(view.by) || !players.includes(view.owner) || !VIEWABLE[view.zone]) return null;
  return `${view.by} ${VIEWABLE[view.zone](view.by === view.owner ? 'their' : `${view.owner}'s`)}.`;
}

// Requests to see the other player's hand or take a card from their graveyard, from the flags the duel screens write:
// <board>.requestingAccessTo<Zone> = { popupVisible, approved }. A request sets popupVisible on
// the board being asked; an approval sets approved on the asking player's board.
function describeRequests(room, previous) {
  const lines = [];
  const other = (board) => ownerOf(room, board === 'hostBoard' ? 'guestBoard' : 'hostBoard');
  for (const board of BOARDS) {
    const owner = ownerOf(room, board);
    for (const [flag, zone] of [['requestingAccessToHand', 'hand'], ['requestingAccessToGraveyard', 'graveyard']]) {
      const was = (previous[board] && previous[board][flag]) || {};
      const now = (room[board] && room[board][flag]) || {};
      // Anyone may look through a Graveyard, so a request there is to take a card out of it.
      const takes = zone === 'graveyard';
      if (now.popupVisible && !was.popupVisible) lines.push(`${other(board)} asked to ${takes ? 'take a card from' : 'see'} ${owner}'s ${zone}.`);
      if (now.approved && !was.approved) lines.push(`${other(board)} let ${owner} ${takes ? 'take a card from' : 'see'} their ${zone}.`);
    }
  }
  return lines;
}

function decideResult(room, duel) {
  if (duel.result) return null;
  const players = [room.host, room.opponent];
  const other = (p) => (p === room.host ? room.opponent : room.host);
  if (players.includes(duel.surrender)) return { winner: other(duel.surrender), loser: duel.surrender, reason: `${duel.surrender} surrendered` };
  if (players.includes(duel.deckOut)) return { winner: other(duel.deckOut), loser: duel.deckOut, reason: `${duel.deckOut} couldn't draw a card` };
  // Exodia the Forbidden One: the five pieces in your hand win the duel.
  const exodia = [['hostBoard', room.host], ['guestBoard', room.opponent]].filter(([board]) => hasExodia(room[board] && room[board].hand)).map(([, user]) => user);
  if (exodia.length === 2) return { winner: null, loser: null, reason: 'Both players have all five pieces of Exodia' };
  if (exodia.length === 1) return { winner: exodia[0], loser: other(exodia[0]), reason: `${exodia[0]} has all five pieces of Exodia the Forbidden One` };
  // Vennominaga, Number 88: "When 3 ... Counters are on this card, you win the Duel."
  const byCounters = counterWinners(room);
  if (byCounters.length === 2) return { winner: null, loser: null, reason: 'Both players won by counters at once' };
  if (byCounters.length === 1) return { winner: byCounters[0], loser: other(byCounters[0]), reason: `${byCounters[0]}'s card has enough counters to win the Duel` };
  // Destiny Board with all four Spirit Messages; Exodius with five "Forbidden One" cards in the graveyard.
  const last = lastTurnResult({ ...room, duel });
  if (last) return last.winner ? { winner: last.winner, loser: other(last.winner), reason: `${last.winner}'s ${last.name} is the only monster left after Last Turn` } : { winner: null, loser: null, reason: 'Last Turn ended with no single monster left on the field' };
  const byTop = topWinners(room);
  if (byTop.length === 2) return { winner: null, loser: null, reason: 'Both players won by a card effect at once' };
  if (byTop.length === 1) return { winner: byTop[0], loser: other(byTop[0]), reason: `${byTop[0]} won by a card effect` };
  const lp = (board) => (room[board] && typeof room[board].lifePoints === 'number' ? room[board].lifePoints : 1);
  const hostOut = lp('hostBoard') <= 0;
  const guestOut = lp('guestBoard') <= 0;
  if (hostOut && guestOut) return { winner: null, loser: null, reason: 'Both players reached 0 Life Points' };
  if (hostOut) return { winner: room.opponent, loser: room.host, reason: `${room.host}'s Life Points reached 0` };
  if (guestOut) return { winner: room.host, loser: room.opponent, reason: `${room.opponent}'s Life Points reached 0` };
  return null;
}

// The result written down: in the duel, its log and a Match's score.
function withResult(room, duel, result, byCard = null) {
  const lines = [result.winner ? `${result.winner} wins! ${result.reason}.` : `The duel is a draw. ${result.reason}.`];
  let match = null;
  if (room.match && !room.match.over) {
    const scored = scoreDuel(room.match, room, result, byCard);
    match = scored.match;
    lines.push(scored.line);
  }
  return { duel: { ...duel, result }, match, lines };
}

// Ends the duel now, for a reason outside its rules: an agreed draw (drawOffer.js).
export const AGREED = 'Both players agreed to a draw';
export function endDuel(room, result, now) {
  const { duel, match, lines } = withResult(room, room.duel, result);
  return { ...room, ...(match ? { match } : {}), duel: { ...duel, log: [...(Array.isArray(duel.log) ? duel.log : []), ...lines.map((text) => ({ at: now, text }))].slice(-LOG_LIMIT) } };
}

// A surrender when the card rules can't be applied to this room (one of them throws on it): the
// duel ends from the room as it last was, with nothing else of this write, so a room no rule can
// get through can still be left. Null when this write isn't the writer's own surrender of a duel
// that is going on (or nobody says who the writer is).
export function surrenderAnyway(previous, written, writer, now = Date.now()) {
  const was = previous && previous.duel;
  const who = written && written.duel && written.duel.surrender;
  if (!was || was.result || !previous.opponent || typeof who !== 'string') return null;
  if (![previous.host, previous.opponent].includes(who) || who !== writer) return null;
  const result = { winner: who === previous.host ? previous.opponent : previous.host, loser: who, reason: `${who} surrendered` };
  // Nothing is left waiting in a duel that is over.
  const { drawOffer, pendingAttack, ...rest } = was;
  const room = { ...previous, duel: { ...rest, surrender: who, pendingActivation: null, pendingSummon: null, pendingChoice: null, resolving: null } };
  try { return endDuel(room, result, now); } catch {
    // Even the Match score couldn't be worked out: the duel still ends.
    return { ...room, duel: { ...room.duel, result, log: [...(Array.isArray(was.log) ? was.log : []), { at: now, text: `${result.winner} wins! ${result.reason}.` }].slice(-LOG_LIMIT) } };
  }
}

// A guest who leaves empties their place, and the host can wait for another opponent. What was going
// on is set aside as room.left = { by, duel, match }: the same player coming back goes on with it, and
// for anyone else the boards start over. Only the server changes it. (duel: only one not decided.)
function setAside(previous, next) {
  const { duel, match, left, ...rest } = next;
  const was = previous && previous.opponent && previous.duel;
  if (!was) return { ...rest, ...(left && previous && previous.left ? { left: previous.left } : {}) };
  // The host opening a new room in its place: its boards are new too.
  if (!isDeepStrictEqual([next.hostBoard, next.guestBoard], [previous.hostBoard, previous.guestBoard])) return rest;
  const going = !was.result || matchGoing(previous);
  return { ...rest, left: { by: previous.opponent, ...(going ? { duel: was, ...(previous.match ? { match: previous.match } : {}) } : {}) } };
}

// The room before this write, or as the player who just came back had left it: what was written
// down of their duel goes on from there.
export const beforeLeaving = (previous, next) => (previous && previous.left && previous.left.duel && next && next.duel && next.opponent === previous.left.by && !previous.opponent
  ? { ...previous, opponent: previous.left.by, duel: previous.left.duel, ...(previous.left.match ? { match: previous.left.match } : {}) } : previous);

export function applyDuelRules(previous, next, { now = Date.now(), random = Math.random } = {}) {
  if (!next) return next;
  // No opponent (yet, or any more): no duel.
  if (!next.opponent) {
    if (!next.duel && !next.match && !next.left && !(previous && previous.opponent && previous.duel)) return next;
    return setAside(previous, next);
  }
  const opponentJustJoined = !previous || previous.opponent !== next.opponent;
  if (next.left) {
    const { left: sent, ...rest } = next;
    const left = opponentJustJoined && previous && previous.left;
    if (left && left.duel && left.by === next.opponent) {
      const duel = { ...left.duel, log: [...(left.duel.log || []), { at: now, text: `${left.by} left the duel and came back.` }] };
      return { ...rest, duel, ...(left.match ? { match: left.match } : {}) };
    }
    next = left ? { ...rest, ...freshBoards() } : rest;
  }
  // A Match (match.js): only the server changes it, and it starts over with a new opponent.
  if (opponentJustJoined) {
    const { match, ...rest } = next;
    next = next.format === 'match' ? { ...rest, match: newMatch() } : rest;
  } else {
    const { match, format, ...rest } = next;
    next = { ...rest, ...(previous.format ? { format: previous.format } : {}), ...(previous.match ? { match: previous.match } : {}) };
  }
  if (!next.duel || opponentJustJoined) return { ...next, duel: newDuel(next, now, random) };

  const before = previous.duel || {};
  const { drawOffer: _offer, drawRefused: _refused, nudges: _nudges, ...duel } = next.duel;
  const lines = [];
  if (before.nudges) duel.nudges = before.nudges;
  // Only the server changes a draw offer (drawOffer.js) or a nudge (nudge.js). It runs out after the turn that follows.
  if (before.drawRefused) duel.drawRefused = before.drawRefused;
  if (before.drawOffer) {
    if (duel.turn > before.drawOffer.turn + 1) lines.push(`${before.drawOffer.by}'s draw offer ran out.`);
    else duel.drawOffer = before.drawOffer;
  }

  const newTurn = duel.turn !== before.turn || duel.turnPlayer !== before.turnPlayer;
  duel.boosts = cleanBoosts(duel.boosts, duel);
  if (newTurn) {
    // Boosts "until the end of this turn" are over; "until the end of your opponent's turn" last one more.
    duel.boosts = duel.boosts.filter((b) => b.until === 'nextTurn' && b.turn >= duel.turn - 1);
  } else if (before.phase === 'battle' && duel.phase !== 'battle') {
    duel.boosts = duel.boosts.filter((b) => b.until !== 'battle' && b.until !== 'attack');
  }
  // "Until the end of the Damage Step" (Battle Fusion): over once that attack is.
  if (!duel.pendingAttack) duel.boosts = duel.boosts.filter((b) => b.until !== 'attack');
  if (!duel.boosts.length) delete duel.boosts;
  // Once-per-turn uses (duel.used, [{ by, key, turn, duel? }]): this turn's, and "once per Duel" ones.
  if (duel.used !== undefined) {
    duel.used = (Array.isArray(duel.used) ? duel.used : [])
      .filter((u) => u && [next.host, next.opponent].includes(u.by) && typeof u.key === 'string' && u.key.length <= 200 && (u.duel === true || u.turn === duel.turn))
      .slice(-60);
    if (!duel.used.length) delete duel.used;
  }
  if (duel.locks !== undefined) {
    duel.locks = (Array.isArray(duel.locks) ? duel.locks : []).slice(-20)
      .filter((l) => l && typeof l.by === 'string' && typeof l.kind === 'string' && l.turn >= duel.turn);
    if (!duel.locks.length) delete duel.locks;
  }
  if (newTurn) {
    lines.push(`Turn ${duel.turn}: ${duel.turnPlayer}'s turn.`);
    duel.attacks = [];
    delete duel.pendingAttack;
  } else if (duel.phase !== before.phase && duel.phase === 'battle') {
    // An Unfortunate Report, Weather Report: a second Battle Phase, every monster can attack again.
    const again = before.phase === 'main2' && (duel.locks || []).find((l) => l && l.kind === 'battleAgain' && l.turn === duel.turn && l.by === duel.turnPlayer);
    if (again) { duel.attacks = []; duel.locks = duel.locks.filter((l) => !(l && l.kind === 'battleAgain' && l.by === again.by)); }
    lines.push(again ? `${duel.turnPlayer} entered a second Battle Phase (${again.source}).` : `${duel.turnPlayer} entered the Battle Phase.`);
  }
  // An attack comes first in the log, before what it destroyed and the damage.
  if (duel.battle) {
    const { by, attacker, target } = duel.battle;
    delete duel.battle;
    if ([next.host, next.opponent].includes(by) && typeof attacker === 'string' && attacker) {
      lines.push(target ? `${by}'s ${attacker} attacks ${target}.` : `${by}'s ${attacker} attacks directly.`);
    }
  }
  // Taking back a move puts the cards back where they were: that's logged as one line, not as
  // the cards moving again.
  let undone = false;
  if (duel.event) {
    // One event, or a list of them written together (a card used, then the attack stopped).
    const events = (Array.isArray(duel.event) ? duel.event : [duel.event]).slice(0, 5);
    delete duel.event;
    for (const event of events) {
      const { by, kind } = event || {};
      if (![next.host, next.opponent].includes(by) || !Object.hasOwn(EVENTS, kind)) continue;
      const line = EVENTS[kind](by, event);
      if (line) lines.push(line);
      if (kind === 'undo') undone = true;
    }
  }
  if (!undone) for (const board of BOARDS) lines.push(...describeBoard(ownerOf(next, board), previous[board], next[board], duel, now));
  lines.push(...describeRequests(next, previous));
  if (duel.view) {
    const line = describeView(next, duel.view);
    delete duel.view;
    const log = Array.isArray(duel.log) ? duel.log : [];
    const repeat = log.slice(-5).some((entry) => entry.text === line && now - entry.at < VIEW_REPEAT_MS);
    if (line && !repeat) lines.push(line);
  }

  const result = decideResult(next, duel);
  if (result) {
    const ended = withResult(next, duel, result, matchWinningAttack(previous, { ...next, duel }, result));
    duel.result = result;
    delete duel.drawOffer;
    if (ended.match) next = { ...next, match: ended.match };
    lines.push(...ended.lines);
  }

  if (lines.length) duel.log = [...(Array.isArray(duel.log) ? duel.log : []), ...lines.map((text) => ({ at: now, text }))].slice(-LOG_LIMIT);
  // "during that damage calculation only" (card.gainedBattle, setStats.battle: stats.js): over
  // with the attack.
  const out = { ...next, duel };
  if (!duel.pendingAttack) {
    for (const b of ['hostBoard', 'guestBoard']) {
      const row = next[b] && Array.isArray(next[b].m1) ? next[b].m1 : null;
      if (!row) continue;
      const battleOnly = (c) => c && (c.gainedBattle || (c.setStats && c.setStats.battle));
      const clean = (c) => { const { gainedBattle, ...rest } = c; return rest.setStats && rest.setStats.battle ? { ...rest, setStats: undefined } : rest; };
      if (!row.some((slot) => battleOnly(slot && slot.card ? slot.card : slot))) continue;
      out[b] = { ...next[b], m1: row.map((slot) => (slot && slot.card ? (battleOnly(slot.card) ? { ...slot, card: clean(slot.card) } : slot) : battleOnly(slot) ? clean(slot) : slot)) };
    }
  }
  return out;
}
