// Cards used in the Damage Step to change a battling monster's ATK: Honest, Battle Fusion, and
// Quick-Play Spells or Traps like Rush Recklessness. Shared by the duel screen and the bot.
//
// The battle (room.duel.pendingAttack) pauses at status 'damageStep' before damage is worked out,
// so the attacking player can use one (DamageStepDialog). The defending player can use them too,
// from the attack's "Cards you could use" list. A trick's change is recorded in room.duel.boosts
// like any other boost; 'attack' ones are dropped by the server once the attack is over.

import { parseTemporaryBoosts, withCurrentStats } from './stats.js';
import { RESPONSES } from './attack-responses.js';
import { leavesAfterUse } from './card-actions.js';
import { isUnaffected } from './restrictions.js';

// Cards whose gain depends on the other monster, which the text reader can't work out.
//   from: where it's used from. fits(monster): which battling monster it can be used on.
//   gain: 'opponentAtk' (ATK equal to the opponent's monster's ATK). until: how long it lasts.
export const TRICKS = {
  'Honest': { from: ['hand'], fits: (m) => m.attribute === 'LIGHT', gain: 'opponentAtk', until: 'turn', text: "gains ATK equal to the opponent's monster's ATK until the end of the turn" },
  'Battle Fusion': { from: ['hand', 'st'], fits: (m) => /fusion/i.test(m.frameType || m.type || ''), gain: 'opponentAtk', until: 'attack', text: "gains ATK equal to the opponent's monster's ATK until the end of the Damage Step" },
};

const exists = (c) => !!(c && c.exists);
const isMonster = (c) => !!c && /Monster/.test(c.type || '');
const isQuickPlay = (c) => /Spell/.test(c?.type || '') && c?.race === 'Quick-Play';
const isTrap = (c) => /Trap/.test(c?.type || '') && !isMonster(c);
const otherBoard = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const signed = (n, w) => `${n > 0 ? 'gains' : 'loses'} ${Math.abs(n)} ${w}`;

function matchesFilter(m, f = {}) {
  if (f.races && !f.races.includes(m.race)) return false;
  if (f.attribute && m.attribute !== f.attribute) return false;
  if (f.archetype && !(m.name || '').includes(f.archetype) && m.archetype !== f.archetype) return false;
  if (f.frame && !(f.frame === 'tuner' ? /tuner/i.test(m.type || '') : (m.frameType || '').startsWith(f.frame))) return false;
  if (f.normal && !/normal/i.test(m.frameType || '')) return false;
  return true;
}

// The battle's two monsters, from one player's side: { board, index, monster, other }.
export function battlingFor(room, role) {
  const pending = room?.duel?.pendingAttack;
  if (!pending || pending.targetIndex == null) return null;
  const attackerBoard = pending.by === room.host ? 'hostBoard' : 'guestBoard';
  const sides = { attacker: [attackerBoard, pending.attackerIndex, pending.attackerId], target: [otherBoard(attackerBoard), pending.targetIndex, pending.targetId] };
  const [board, index, id] = sides[role === 'attacker' ? 'attacker' : 'target'];
  const [oBoard, oIndex, oId] = sides[role === 'attacker' ? 'target' : 'attacker'];
  const here = room[board]?.m1?.[index], there = room[oBoard]?.m1?.[oIndex];
  if (!exists(here) || here.id !== id || !exists(there) || there.id !== oId) return null;
  // A face-down target is flipped by the attack, so both are seen face-up.
  const up = (r, b, i) => ({ ...r, [b]: { ...r[b], m1: r[b].m1.map((c, j) => (j === i ? { ...c, set: false } : c)) } });
  const live = up(up(room, board, index), oBoard, oIndex);
  return { board, index, monster: withCurrentStats(live, board, index), other: withCurrentStats(live, oBoard, oIndex), otherBoard: oBoard, otherIndex: oIndex };
}

// What one card would do for this battle: { atk, def, until, text, all } or null.
function trickOf(card, battle) {
  const known = TRICKS[card.name];
  if (known) {
    if (!known.fits(battle.monster)) return null;
    const atk = Math.max(0, Number(battle.other.atk) || 0);
    return { atk, def: 0, until: known.until, text: `${battle.monster.name} ${known.text} (+${atk}).`, known: true };
  }
  if (RESPONSES[card.name]) return null; // the attack-response table carries those out
  for (const boost of parseTemporaryBoosts(card)) {
    if (boost.pick === 'self') continue;
    if (boost.side === 'theirs') {
      if (!matchesFilter(battle.other, boost.filter) || !(boost.atk < 0 || boost.def < 0)) continue;
      return { atk: boost.atk, def: boost.def, until: boost.until, text: `Their ${battle.other.name} ${describe(boost)}.`, onOther: true };
    }
    if (!matchesFilter(battle.monster, boost.filter) || !(boost.atk > 0 || boost.def > 0)) continue;
    return { atk: boost.atk, def: boost.def, until: boost.until, text: `${battle.monster.name} ${describe(boost)}.` };
  }
  return null;
}
const describe = (b) => [b.atk ? signed(b.atk, 'ATK') : '', b.def ? signed(b.def, 'DEF') : ''].filter(Boolean).join(' and ')
  + ({ turn: ' until the end of the turn', battle: ' until the end of the Battle Phase', nextTurn: " until the end of the opponent's next turn", attack: ' for this battle' }[b.until] || '');

// The cards one player could use in this battle. role: 'attacker' | 'defender'.
// Each: { key, card, from, index, trick }. Hand Spells only on your own turn; set cards not the turn they were set.
export function findBattleTricks(room, role) {
  const battle = battlingFor(room, role === 'attacker' ? 'attacker' : 'target');
  if (!battle) return [];
  const board = room[battle.board];
  const duel = room.duel || {};
  const myTurn = role === 'attacker';
  const out = [];
  const add = (card, from, index) => {
    const known = TRICKS[card.name];
    if (known && !known.from.includes(from)) return;
    const trick = trickOf(card, battle);
    // Not on a monster unaffected by it (Horus the Black Flame Dragon LV6 and Spells, Tyrant's Temper and Traps).
    const onBoard = trick && (trick.onOther ? otherBoard(battle.board) : battle.board);
    if (trick && isUnaffected(trick.onOther ? battle.other : battle.monster, { by: card, own: room[onBoard], other: room[otherBoard(onBoard)] })) return;
    if (trick) out.push({ key: `trick:${from}:${index}:${card.id}`, card, from, index, trick, note: from === 'hand' ? 'In your hand' : 'Set card' });
  };
  (board.hand || []).forEach((card, i) => {
    if (TRICKS[card.name] || (myTurn && isQuickPlay(card))) add(card, 'hand', i);
  });
  for (let i = 1; i <= 5; i++) {
    const card = board.st?.[i];
    if (!exists(card) || !card.set || !(isQuickPlay(card) || isTrap(card))) continue;
    if (card.setTurn != null && card.setTurn === duel.turn) continue;
    add(card, 'st', i);
  }
  return out;
}

// Uses one: the card goes where it goes after use, and the change is recorded as a boost.
// Returns { board (the user's board, changed), boosts: [entries to add], event }.
export function useBattleTrick(room, role, option, me) {
  const battle = battlingFor(room, role === 'attacker' ? 'attacker' : 'target');
  if (!battle) return null;
  const board = { ...room[battle.board], hand: [...(room[battle.board].hand || [])], st: [...(room[battle.board].st || [])], graveyard: [...(room[battle.board].graveyard || [])] };
  const card = option.card;
  const toGrave = { ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 };
  if (option.from === 'hand') {
    board.hand.splice(option.index, 1);
    board.graveyard.push(toGrave);
  } else if (leavesAfterUse(card) || TRICKS[card.name]) {
    board.st[option.index] = { card: { defenseMode: false, exists: false } };
    board.graveyard.push(toGrave);
  } else {
    board.st[option.index] = { ...card, set: false };
  }
  const t = option.trick;
  const on = t.onOther ? { board: battle.otherBoard, index: battle.otherIndex, monster: battle.other } : { board: battle.board, index: battle.index, monster: battle.monster };
  const boost = { name: card.name, board: on.board, index: on.index, id: on.monster.id, atk: t.atk, def: t.def, until: t.until, turn: room.duel?.turn, by: me };
  return {
    boardName: battle.board, board, boosts: [boost],
    event: { by: me, kind: 'boost', name: card.name, targets: [on.monster.name], atk: t.atk, def: t.def, until: t.until },
  };
}
