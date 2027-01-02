// Cards used in the Damage Step to change a battling monster's ATK: Honest, Battle Fusion, and
// Quick-Play Spells or Traps like Rush Recklessness. Shared by the duel screen and the bot.
//
// The battle (room.duel.pendingAttack) pauses at status 'damageStep' before damage is worked out,
// so the attacking player can use one (DamageStepDialog). The defending player can use them too,
// from the attack's "Cards you could use" list. A trick's change is recorded in room.duel.boosts
// like any other boost; 'attack' ones are dropped by the server once the attack is over.

import { uidOf, copyKey, hasIt, sameCopy } from './copies.js';
import { parseTemporaryBoosts, withCurrentStats } from './stats.js';
import { RESPONSES } from './attack-responses.js';
import { leavesAfterUse, usedAlready, parseActions, boardNeedsProblem, describeStep, matchesFilter as fitsFilter, isEffectMonster, inGroup } from './card-actions.js';
import { isUnaffected } from './restrictions.js';
import { lockedOut } from './lockdown.js';
import { detach, materialsOf } from './xyz.js';

// Cards whose gain depends on the other monster, which the text reader can't work out.
//   from: where it's used from. fits(monster): which battling monster it can be used on.
//   gain: 'opponentAtk' (ATK equal to the opponent's monster's ATK). until: how long it lasts.
export const TRICKS = {
  'Honest': { from: ['hand'], fits: (m) => m.attribute === 'LIGHT', gain: 'opponentAtk', until: 'turn', text: "gains ATK equal to the opponent's monster's ATK until the end of the turn" },
  'Battle Fusion': { from: ['hand', 'st'], fits: (m) => /fusion/i.test(m.frameType || m.type || ''), gain: 'opponentAtk', until: 'attack', text: "gains ATK equal to the opponent's monster's ATK until the end of the Damage Step" },
  // Every other card effect is negated and only the original ATK and DEF count (stats.js battleStats).
  'Forbidden Scripture': { from: ['hand', 'st'], fits: () => true, scripture: true, until: 'attack', text: 'uses its original ATK and DEF, as does the monster it battles, and all other card effects on the field are negated for this battle' },
};

// The battling monster's own effect, used from the field (Number 96: Dark Mist: "Once per battle,
// ... when an attack is declared involving this card and an opponent's monster: You can detach 1
// Xyz Material from this card; halve the ATK of the opponent's monster, and if you do, this card
// gains that same amount of ATK."). The changes last while each stays face-up (card.gained).
//   detach: materials it costs. halve: what it does. text: in words.
export const OWN_BATTLE_EFFECTS = {
  'Number 96: Dark Mist': { detach: 1, halve: true },
};
// Injection Fairy Lily: "...during damage calculation (in either player's turn): You can pay 2000 LP
// once per battle; this card gains 3000 ATK during that damage calculation only.": { pay, gain }.
const PAY_FOR_ATK = /\bduring damage calculation[^:]*: You can pay (\d+) (?:LP|Life Points)(?: once per battle)?; this card gains (\d+) ATK during (?:that|the) damage calculation only\b/i;
// Suijin, Sanga of the Thunder, Kazejin: "During damage calculation in your opponent's turn, if this
// card is being attacked: You can target the attacking monster; make that target's ATK 0 during
// damage calculation only": { zeroFoe }.
const ZERO_ATTACKER = /\bDuring damage calculation in your opponent's turn, if this card is being attacked: You can target the attacking monster; make that target's ATK 0 during damage calculation only\b/i;
export function ownBattleEffectOf(card) {
  if (!card) return null;
  if (OWN_BATTLE_EFFECTS[card.name]) return OWN_BATTLE_EFFECTS[card.name];
  if (ZERO_ATTACKER.test(String(card.desc || ''))) return { zeroFoe: true };
  const m = String(card.desc || '').match(PAY_FOR_ATK);
  return m ? { pay: Number(m[1]), gain: Number(m[2]) } : null;
}

const exists = (c) => !!(c && c.exists);
const isMonster = (c) => !!c && /Monster/.test(c.type || '');
const isQuickPlay = (c) => /Spell/.test(c?.type || '') && c?.race === 'Quick-Play';
const isTrap = (c) => /Trap/.test(c?.type || '') && !isMonster(c);
const otherBoard = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const signed = (n, w) => `${n > 0 ? 'gains' : 'loses'} ${Math.abs(n)} ${w}`;

function matchesFilter(m, f = {}) {
  if (f.races && !f.races.includes(m.race)) return false;
  if (f.attribute && m.attribute !== f.attribute) return false;
  if (f.archetype && !inGroup(m, f.archetype)) return false;
  if (f.frame && !(f.frame === 'tuner' ? /tuner/i.test(m.type || '') : f.frame === 'effect' ? isEffectMonster(m) : (m.frameType || '').startsWith(f.frame))) return false;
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

// The battling monster's own effects for before damage is worked out (card-actions.js triggerOf
// 'damageStep': Yubel, Reflect Bounder, Paladin of White Dragon, Neo-Spacian Grand Mole): options the
// player's duel screen (or the bot) carries out with the normal effect runner, with self.battled the
// other monster. trick.battleEffect: { effect, mandatory, usedKey }. Each is used once per battle
// (pendingAttack.ownEffectsUsed).
export function damageStepOptions(room, role) {
  const battle = battlingFor(room, role === 'attacker' ? 'attacker' : 'target');
  if (!battle) return [];
  const m = battle.monster, o = battle.other;
  // Seen as they are before the attack flips the target: battlingFor shows both face-up.
  const realSelf = room[battle.board].m1[battle.index], realFoe = room[battle.otherBoard].m1[battle.otherIndex];
  const selfCard = realSelf && realSelf.card ? realSelf.card : realSelf, foeCard = realFoe && realFoe.card ? realFoe.card : realFoe;
  if (!selfCard || !foeCard) return [];
  const used = (room.duel.pendingAttack && room.duel.pendingAttack.ownEffectsUsed) || [];
  const out = [];
  // Gwenhwyfar, Chimera Clad (dsWorn): the cards equipped to the battling monster have such effects too.
  const worn = ((room[battle.board] || {}).st || []).map((z, index) => ({ card: z && z.card ? z.card : z, index }))
    .filter(({ card: c }) => exists(c) && !c.set && !c.negated && c.equippedTo && sameCopy(c.equippedTo, selfCard));
  const sources = [...(selfCard.negated ? [] : [{ card: selfCard, index: battle.index }]), ...worn.map((w) => ({ ...w, worn: true }))];
  for (const src of sources) parseActions(src.card).effects.forEach((e, i) => {
    if (e.trigger !== 'damageStep' || !!e.dsWorn !== !!src.worn) return;
    if (e.dsRole === 'attacker' && role !== 'attacker') return;
    if (e.dsRole === 'target' && role === 'attacker') return;
    if (e.boardNeeds && boardNeedsProblem(e, room[battle.board], room[battle.otherBoard], selfCard)) return; // Laval Dual Slasher
    const f = e.dsFoe || {}, me = e.dsSelf || {};
    if (f.faceDown && !foeCard.set) return;
    if (f.faceUp && foeCard.set) return;
    if (f.defense && !foeCard.defensePosition) return;
    if (f.attack && foeCard.defensePosition) return;
    if (f.notAttribute && String(foeCard.attribute || '').toUpperCase() === f.notAttribute) return;
    // Vylon Disigma: the Attribute of a monster equipped to it.
    if (f.wornAttribute && !((room[battle.board] || {}).st || []).map((z) => (z && z.card) || z).some((c) => c && c.exists && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, selfCard) && c.attribute === foeCard.attribute)) return;
    if (f.declaredRace && !(selfCard.declaredRaces || []).includes(foeCard.race)) return; // Sword Breaker
    if (me.attribute && selfCard.attribute !== me.attribute) return;
    if (me.markTurn && selfCard[me.markTurn] !== room.duel.turn) return; // Abyssbalaen
    if (me.faceDown ? !selfCard.set : selfCard.set) return;
    if (me.attack && selfCard.defensePosition) return;
    if (me.defense && !selfCard.defensePosition) return;
    const atk = (c) => Math.max(0, Number(c.atk) || 0), def = (c) => Math.max(0, Number(c.def) || 0);
    if (me.atLeastFoeAtk && atk(m) < atk(o)) return;
    // Blackwing - Jin the Rain Shadow.
    if (me.foeDefAtMost && !(def(o) <= atk(m))) return;
    if (me.foeDefAbove && !(def(o) > atk(m))) return;
    const usedKey = src.worn ? `${battle.board}:st${src.index}:ds${i}` : `${battle.board}:${battle.index}:ds${i}`;
    if (used.includes(usedKey)) return;
    const mandatory = !/\bYou can\b/.test(e.text);
    out.push({
      key: `ds:${src.worn ? 'st' : ''}${src.index}:${src.card.id}:${i}`, card: src.card, from: src.worn ? 'st' : 'field', index: src.index,
      note: mandatory ? 'On your field · it must be used' : 'On your field',
      trick: { battleEffect: true, effect: e, mandatory, usedKey, text: e.steps.map(describeStep).filter(Boolean).join(' ; ') },
      self: { side: 'mine', zone: src.worn ? 'spelltraps' : 'monsters', index: src.index, id: src.card.id, ...uidOf(src.card), card: src.card, battled: { side: 'theirs', zone: 'monsters', index: battle.otherIndex, id: foeCard.id, ...uidOf(foeCard) } },
    });
  });
  return [...out, ...damageCalcOptions(room, role, battle, selfCard, foeCard, used)];
}
// Used during damage calculation (card-actions.js triggerOf 'damageCalc'): Number 62 and Fabled
// Ashenveil (the battling monster), Armored Kappa (any battle of yours), Hedge Guard and Shien's Squire (in your hand), Shield Warrior (in
// your graveyard), Advanced Dark (a face-up card on your field). The card has to be where its cost
// takes it from; self.battling is your monster in the battle, self.battled the other one.
const ZONE_NOTE = { monsters: 'On your field', spelltraps: 'On your field', hand: 'In your hand', graveyard: 'In your graveyard' };
function damageCalcZone(card, e) {
  const t = String(e.text || '');
  if (/\bfrom your hand\b|\bdiscard this card\b/i.test(t)) return 'hand';
  if (/\bthis card from your (?:GY|Graveyard)\b/i.test(t)) return 'graveyard';
  return /monster/i.test(`${card.type || ''}`) && !/Spell|Trap/.test(card.type || '') ? 'monsters' : 'spelltraps';
}
function damageCalcOptions(room, role, battle, mineCard, foeCard, used) {
  const board = room[battle.board];
  const m = battle.monster, o = battle.other;
  const atk = (c) => Math.max(0, Number(c.atk) || 0), def = (c) => Math.max(0, Number(c.def) || 0);
  // "and you would take damage": from the ATK and DEF the battle uses now.
  const iTakeDamage = role === 'attacker' ? (foeCard.defensePosition ? def(o) > atk(m) : atk(o) > atk(m)) : !mineCard.defensePosition && atk(o) > atk(m);
  const iWouldDie = role !== 'attacker' && mineCard.defensePosition ? atk(o) > def(m) : !(role === 'attacker' && foeCard.defensePosition) && atk(o) >= atk(m) && atk(o) > 0;
  const places = [
    ...((board.m1 || []).map((slot, index) => ({ zone: 'monsters', index, card: slot && slot.card ? slot.card : slot }))),
    ...((board.st || []).map((slot, index) => ({ zone: 'spelltraps', index, card: slot && slot.card ? slot.card : slot }))),
    ...((board.hand || []).map((card, index) => ({ zone: 'hand', index, card }))),
    ...((board.graveyard || []).map((card, index) => ({ zone: 'graveyard', index, card }))),
  ].filter((p) => p.card && (p.zone === 'hand' || p.zone === 'graveyard' || (p.card.exists && !p.card.negated && (!p.card.set || (p.zone === 'monsters' && p.index === battle.index)))));
  const out = [];
  for (const place of places) {
    const card = place.card;
    if (card.name !== 'Ancient City - Rainbow Ruins' && !/damage (?:calculation|step)|Battle Step, (?:if a|while an) |would be destroyed by battle, you can send 1 /i.test(card.desc || '')) continue;
    parseActions(card).effects.forEach((e, i) => {
      if (e.trigger !== 'damageCalc') return;
      // dcZones, dcMatch: a handler's own zones, and which of your monsters it helps (Gem-Merchant).
      if (e.dcZones ? !e.dcZones.includes(place.zone) : damageCalcZone(card, e) !== place.zone) return;
      // Scrap Rage: "on the field", so also the opponent's monster you're attacking (self.battling is that one).
      const foes = !!e.dcFoeToo && role === 'attacker';
      if (e.dcMatch && !fitsFilter({ ...(foes ? foeCard : mineCard), set: false }, e.dcMatch)) return;
      if (e.dcWho === 'self' && !(place.zone === 'monsters' && place.index === battle.index)) return;
      if (e.dcRole === 'attacker' && role !== 'attacker') return;
      if (e.dcRole === 'target' && role === 'attacker' && !foes) return;
      if (e.foeHigherAtk && atk(o) <= atk(m)) return;
      // Catapult Zone: "if a monster you control would be destroyed by battle".
      if (e.dcWouldDie && !iWouldDie) return;
      // Desperate Tag: "a face-up Attack Position monster you control".
      if (e.dcInAttack && (mineCard.set || mineCard.defensePosition)) return;
      const f = e.dcFilter;
      if (f && f.race && String(mineCard.race || '').toLowerCase() !== f.race.toLowerCase()) return;
      if (f && f.named && !String(mineCard.name || '').includes(f.named)) return;
      if (e.dcWouldTakeDamage && !iTakeDamage) return;
      if ((card.name === 'Ancient City - Rainbow Ruins' || e.boardNeeds) && boardNeedsProblem(e, board, room[battle.otherBoard], card)) return;
      // Ancient City - Rainbow Ruins: "Once per turn".
      if (e.limit && usedAlready(room.duel, battle.board === 'hostBoard' ? room.host : room.opponent, card, e, { zone: place.zone, index: place.index })) return;
      const usedKey = `${battle.board}:dc:${place.zone}:${place.index}:${card.id}:${i}`;
      if (used.includes(usedKey)) return;
      // Gem-Elephant: "this card gains 1000 DEF": for this damage calculation.
      const effect = { ...e, steps: e.steps.map((st) => (st.do === 'stats' && st.self && !st.until ? { ...st, until: 'attack' } : st)) };
      out.push({
        key: `dc:${place.zone}:${place.index}:${card.id}:${i}`, card, from: place.zone === 'monsters' ? 'field' : place.zone === 'spelltraps' ? 'st' : place.zone, index: place.index,
        note: ZONE_NOTE[place.zone],
        trick: { battleEffect: true, effect, mandatory: false, usedKey, text: effect.steps.map(describeStep).filter(Boolean).join(' ; ') },
        self: { side: 'mine', zone: place.zone, index: place.index, id: card.id, card,
          battled: { side: 'theirs', zone: 'monsters', index: battle.otherIndex, id: foeCard.id, ...uidOf(foeCard) },
          battling: foes ? { side: 'theirs', zone: 'monsters', index: battle.otherIndex, id: foeCard.id, ...uidOf(foeCard) } : { side: 'mine', zone: 'monsters', index: battle.index, id: mineCard.id } },
      });
    });
  }
  return out;
}
// The room field that records a Damage Step effect as used for this battle.
export const battleEffectUsedWrite = (room, option) => ({ 'duel.pendingAttack.ownEffectsUsed': [...((room.duel.pendingAttack && room.duel.pendingAttack.ownEffectsUsed) || []), option.trick.usedKey] });
// What one card would do for this battle: { atk, def, until, text, all } or null.
function trickOf(card, battle) {
  const known = TRICKS[card.name];
  if (known) {
    if (!known.fits(battle.monster)) return null;
    if (known.scripture) return battle.other ? { scripture: true, atk: 0, def: 0, until: known.until, text: `Each monster uses its original ATK and DEF, and all other card effects on the field are negated for this battle.`, known: true } : null;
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
  // The battling monster's own effect: face-up, not negated, with the materials, once per battle.
  const own = ownBattleEffectOf(battle.monster);
  const usedIds = (duel.pendingAttack && duel.pendingAttack.ownEffectsUsed) || [];
  // "This effect can only be used once while this card is face-up on the field" (card.usedFaceUp).
  if (own && own.zeroFoe && !myTurn && !battle.monster.set && !battle.monster.negated && !hasIt(usedIds, battle.monster) && !battle.monster.usedFaceUp && (Number(battle.other.atk) || 0) > 0
    && !isUnaffected(battle.other, { by: battle.monster, own: room[battle.otherBoard], other: board })) {
    out.push({ key: `own:${battle.index}:${battle.monster.id}`, card: battle.monster, from: 'field', index: battle.index, note: 'On your field',
      trick: { own: true, zeroFoe: true, onOther: true, atk: -Number(battle.other.atk), def: 0, until: 'attack', text: `${battle.other.name}'s ATK becomes 0 during this damage calculation.` } });
  } else if (own && own.pay && !battle.monster.set && !battle.monster.negated && !hasIt(usedIds, battle.monster) && (Number(board.lifePoints) || 0) > own.pay) {
    out.push({ key: `own:${battle.index}:${battle.monster.id}`, card: battle.monster, from: 'field', index: battle.index, note: 'On your field',
      trick: { own: true, pay: own.pay, atk: own.gain, def: 0, until: 'attack', text: `Pay ${own.pay} LP: ${battle.monster.name} gains ${own.gain} ATK during this damage calculation.` } });
  } else if (own && !own.pay && !battle.monster.set && !battle.monster.negated && materialsOf(board.m1[battle.index]) >= (own.detach || 0) && !hasIt(usedIds, battle.monster)) {
    const half = Math.floor(Math.max(0, Number(battle.other.atk) || 0) / 2);
    if (half > 0 && !isUnaffected(battle.other, { by: battle.monster, own: room[battle.otherBoard], other: board })) {
      out.push({ key: `own:${battle.index}:${battle.monster.id}`, card: battle.monster, from: 'field', index: battle.index, note: 'On your field',
        trick: { own: true, half, atk: half, def: 0, text: `Detach ${own.detach} material: halve ${battle.other.name}'s ATK (-${half}), and ${battle.monster.name} gains ${half} ATK.` } });
    }
  }
  for (let i = 1; i <= 5; i++) {
    const card = board.st?.[i];
    if (!exists(card) || !card.set || !(isQuickPlay(card) || isTrap(card))) continue;
    if (card.setTurn != null && card.setTurn === duel.turn) continue;
    if (lockedOut(room, card)) continue;
    add(card, 'st', i);
  }
  return [...damageStepOptions(room, role), ...out];
}

// Uses one: the card goes where it goes after use, and the change is recorded as a boost.
// Returns { board (the user's board, changed), boosts: [entries to add], event }.
export function useBattleTrick(room, role, option, me) {
  const battle = battlingFor(room, role === 'attacker' ? 'attacker' : 'target');
  if (!battle) return null;
  const board = { ...room[battle.board], hand: [...(room[battle.board].hand || [])], st: [...(room[battle.board].st || [])], graveyard: [...(room[battle.board].graveyard || [])] };
  const card = option.card;
  // A Damage Step effect is carried out by the effect runner (damageStepOptions), not here.
  if (option.trick && option.trick.battleEffect) return null;
  if (option.from === 'field' && option.trick && option.trick.own) return useOwnBattleEffect(room, battle, option, me);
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
  if (t.scripture) {
    return {
      boardName: battle.board, board, boosts: [],
      writes: { 'duel.pendingAttack.modifiers': { ...((room.duel && room.duel.pendingAttack && room.duel.pendingAttack.modifiers) || {}), scripture: true } },
      event: { by: me, kind: 'effect', name: card.name, steps: ['Negate all other card effects on the field for this battle, and use the original ATK and DEF'] },
    };
  }
  const on = t.onOther ? { board: battle.otherBoard, index: battle.otherIndex, monster: battle.other } : { board: battle.board, index: battle.index, monster: battle.monster };
  const boost = { name: card.name, board: on.board, index: on.index, id: on.monster.id, atk: t.atk, def: t.def, until: t.until, turn: room.duel?.turn, by: me };
  return {
    boardName: battle.board, board, boosts: [boost],
    event: { by: me, kind: 'boost', name: card.name, targets: [on.monster.name], atk: t.atk, def: t.def, until: t.until },
  };
}

// Dark Mist and the like: the cost (detaching), then each monster's lasting change (card.gained).
// Returns the same shape as useBattleTrick, plus writes: the room fields to set as well.
function useOwnBattleEffect(room, battle, option, me) {
  const own = ownBattleEffectOf(option.card);
  if (!own) return null;
  if (own.zeroFoe) {
    const down = Math.max(0, Number(battle.other.atk) || 0);
    const used = [...((room.duel.pendingAttack && room.duel.pendingAttack.ownEffectsUsed) || []), copyKey(battle.monster)];
    const boost = { name: option.card.name, board: battle.otherBoard, index: battle.otherIndex, id: battle.other.id, atk: -down, def: 0, until: 'attack', turn: room.duel?.turn, by: me };
    // Once while face-up: marked on the monster (cleared when it leaves the field, FIELD_ONLY).
    // (The whole row: a dotted path with an index would turn the array into an object.)
    const m1 = [...(room[battle.board].m1 || [])];
    const slot = m1[battle.index];
    if (slot) m1[battle.index] = slot.card ? { ...slot, card: { ...slot.card, usedFaceUp: true } } : { ...slot, usedFaceUp: true };
    const once = /once while this card is face-up/i.test(String(option.card.desc || '')) && slot ? { [`${battle.board}.m1`]: m1 } : {};
    return {
      boardName: battle.board, board: { ...room[battle.board] }, boosts: [boost],
      writes: { 'duel.pendingAttack.ownEffectsUsed': used, ...once },
      event: { by: me, kind: 'boost', name: option.card.name, targets: [battle.other.name], atk: -down, def: 0, until: 'attack' },
    };
  }
  if (own.pay) {
    const lp = Number(room[battle.board].lifePoints) || 0;
    if (lp <= own.pay) return null;
    const board = { ...room[battle.board], lifePoints: lp - own.pay };
    const used = [...((room.duel.pendingAttack && room.duel.pendingAttack.ownEffectsUsed) || []), copyKey(battle.monster)];
    const boost = { name: option.card.name, board: battle.board, index: battle.index, id: battle.monster.id, atk: own.gain, def: 0, until: 'attack', turn: room.duel?.turn, by: me };
    return {
      boardName: battle.board, board, boosts: [boost],
      writes: { [`${battle.board}.lifePoints`]: board.lifePoints, 'duel.pendingAttack.ownEffectsUsed': used },
      event: { by: me, kind: 'boost', name: option.card.name, targets: [battle.monster.name], atk: own.gain, def: 0, until: 'attack', paid: own.pay },
    };
  }
  const board = { ...room[battle.board], m1: [...room[battle.board].m1], graveyard: [...(room[battle.board].graveyard || [])] };
  const other = { ...room[battle.otherBoard], m1: [...room[battle.otherBoard].m1], graveyard: [...(room[battle.otherBoard].graveyard || [])] };
  const owner = battle.board === 'hostBoard' ? room.host : room.opponent;
  if (own.detach && !detach({ board, other, index: battle.index, n: own.detach, owner })) return null;
  const half = Math.floor(Math.max(0, Number(battle.other.atk) || 0) / 2);
  const gain = (row, index, atk) => {
    const slot = row[index];
    const c = slot && slot.card ? slot.card : slot;
    const gained = { ...(c.gained || {}), atk: (Number((c.gained || {}).atk) || 0) + atk };
    row[index] = slot && slot.card ? { ...slot, card: { ...c, gained } } : { ...c, gained };
  };
  gain(other.m1, battle.otherIndex, -half);
  gain(board.m1, battle.index, half);
  const used = [...((room.duel.pendingAttack && room.duel.pendingAttack.ownEffectsUsed) || []), copyKey(battle.monster)];
  return {
    boardName: battle.board, board, boosts: [],
    writes: { [`${battle.board}.m1`]: board.m1, [`${battle.otherBoard}.m1`]: other.m1, [`${battle.otherBoard}.graveyard`]: other.graveyard, 'duel.pendingAttack.ownEffectsUsed': used },
    event: { by: me, kind: 'halved', name: option.card.name, target: battle.other.name, self: battle.monster.name, atk: half },
  };
}
