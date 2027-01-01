// Cards that were partly done: what was left was usually a clean-up, a second effect or a condition.
import { SELF, pick, target, move, summon, destroy, stats, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const held = pick('spelltraps', 'mine', { ...CARD, equippedToSelf: true });

export default {
  'Reverse of Neos': { effects: [spell('When a face-up "Neos" Fusion Monster you control is destroyed: Special Summon 1 "Elemental HERO Neos" from your Deck in Attack Position. It gains 1000 ATK and is destroyed during the End Phase of this turn.', [
    summon(pick('deck', 'mine', { ...M, names: ['Elemental HERO Neos'] }), 'attack', { gainOnSummon: { atk: 1000, def: 0 }, endPhase: 'destroy' })], { trigger: 'otherDestroyed', watched: { filter: { ...UP, named: 'Neos', frame: 'fusion' }, side: 'mine' } })] },
  'Slip Summon': { effects: [spell("When your opponent Summons a monster: Special Summon 1 Level 4 or lower monster from your hand in face-up Defense Position. Return it to the owner's hand during the End Phase.", [
    summon(pick('hand', 'mine', { ...M, levelMin: 1, levelMax: 4 }), 'defense', { endPhase: 'hand' })], { trigger: 'otherSummoned', watched: { filter: M, side: 'theirs' } })] },
  'Revoke Fusion': { effects: [spell('Discard 1 "Polymerization". Send 1 Fusion Monster from your Extra Deck to your Graveyard and Special Summon 1 monster from your hand that is listed as a Fusion Material Monster on that card. It is sent to the Graveyard during the End Phase of this turn.', [
    move(pick('hand', 'mine', { kind: 'spell', names: ['Polymerization'] }), GY, { cost: true, discard: true }), move(pick('extraDeck', 'mine', { ...M, frame: 'fusion' }), GY),
    summon(pick('hand', 'mine', M, { listedByLast: true, listedAny: true }), null, { ifDone: true, endPhase: 'send', say: 'Special Summon 1 monster from your hand that is listed on that Fusion Monster' })])] },
  "Wolf in Sheep's Clothing": { effects: [spell("When you take battle damage from your opponent's direct attack: Reveal 1 Level 1 monster in your hand. Special Summon it, and 1 monster with the same name from your Deck.", [
    choose(pick('hand', 'mine', { ...M, level: 1 }), { reveal: true }), summon(pick('hand', 'mine', M), null, { sameTarget: true, say: 'Special Summon the revealed monster' }),
    summon(pick('deck', 'mine', M, { nameOfLast: true }))], { whenText: "when you take battle damage from your opponent's direct attack" })] },
  'Level Modulation': { effects: [spell('Your opponent draws 2 cards. Special Summon 1 "LV" monster from your Graveyard, ignoring the Summoning conditions. It cannot attack, nor activate or apply its effect this turn.', [
    { do: 'drawTheirs', n: 2 }, summon(pick(GY, 'mine', { ...M, named: 'LV' }), null, { noAttackThisTurn: true }), { do: 'negate', pick: pick('monsters', 'mine', UP), sameTarget: true, ifDone: true, untilEndOfTurn: true, say: "It can't use its effects this turn" }])] },
  'Constellar Kaus': some(['Up to twice per turn', 'Increase its Level by 1', 'Reduce its Level by 1'], [[1, 'increase', 1], [-1, 'reduce', 2]].map(([by, word, levelMin]) => effect(`Up to twice per turn: You can target 1 "Constellar" monster; ${word} its Level by 1.`, [
    { do: 'level', pick: target('either', { named: 'Constellar', levelMin }), by }], { limit: { per: 'turn', index: 0, times: 2 }, ...MAIN, choice: 'kaus' }))),
  'Card Blocker': some(['When a face-up monster you control is targeted', 'When this card is targeted for an attack'], [
    effect('When a face-up monster you control is targeted for an attack: You can change the target to this card.', [{ do: 'redirectAttack', self: true }], { trigger: 'attackDeclared', otherTargeted: UP }),
    effect('When this card is targeted for an attack: You can choose a number from 1 to 3, then send that many cards from the top of your Deck to the Graveyard; this card gains 500 DEF for each card sent, until the End Phase.', [
      { do: 'mill', n: 3, choose: true }, stats('self', 0, 500, 'turn', { perMoved: true })], { trigger: 'attackTargeted' })]),
  'Phoenixian Cluster Amaryllis': some(['If this card attacks, it is destroyed', 'At the end of the Damage Step, if this card attacked', 'During your End Phase'], [
    effect('If this card attacks, it is destroyed after damage calculation.', [destroy(SELF)], { trigger: 'battled', attacker: true, orDirect: true, noResponse: true }),
    effect('During your End Phase, you can remove from play 1 Plant-Type monster from your Graveyard to Special Summon this card from your Graveyard in Defense Position.', [
      move(pick(GY, 'mine', { ...M, race: 'Plant' }, { notSelf: true }), 'banished', cost), summon({ ...SELF, from: [GY] }, 'defense')], { from: [GY], trigger: 'phase', phase: 'end', turn: 'mine' })]),
  'Alector, Sovereign of Birds': some(['If your opponent controls 2 or more', 'Once per turn: You can target 1 face-up card'], [
    effect('If your opponent controls 2 or more face-up monsters of the same Attribute, you can Special Summon this card (from your hand).', [summon({ ...SELF, from: ['hand'] })], { from: ['hand'], ...MAIN, boardNeeds: [{ theirsShareAttribute: 2 }] }),
    effect("Once per turn: You can target 1 face-up card on the field; that target's effects are negated during this turn.", [
      { do: 'negate', pick: pick(['monsters', 'spelltraps'], 'either', { ...CARD, faceUp: true }, { target: true }), untilEndOfTurn: true }], { ...once(1), ...MAIN })]),
  'Inzektor Ladybug': some(['Once per turn: You can equip 1 "Inzektor"', 'While this card is equipped to a monster: You can send this Equip Card'], [
    effect('Once per turn: You can equip 1 "Inzektor" monster from your hand or Graveyard to this card.', [
      { do: 'equipTo', pick: pick(['hand', GY], 'mine', { ...M, named: 'Inzektor' }, { notSelf: true }), say: 'Equip 1 "Inzektor" monster from your hand or graveyard to this card' }], { ...once(), ...MAIN }),
    ...[1, 2].map((by) => effect(`While this card is equipped to a monster: You can send this Equip Card to the Graveyard to target 1 face-up monster you control; increase that target's Level by ${by}.`, [
      move({ ...SELF, from: ['spelltraps'] }, GY, cost), { do: 'level', pick: target('mine', { levelMin: 1 }), by }], { from: ['spelltraps'], ...MAIN, ownNeeds: { equipped: true }, choice: 'ladybug' }))]),
  'Worm Yagan': some(['If the only monster you control is', 'If you do, remove it from play', 'When this card is flipped face-up'], [
    effect('If the only monster you control is "Worm Xex", you can Special Summon this card from your Graveyard in face-down Defense Position. If you do, remove it from play when it is removed from the field.', [
      summon({ ...SELF, from: [GY] }, 'set', { banishOnLeave: true })], { from: [GY], ...MAIN, boardNeeds: [{ side: 'mine', exactly: true, min: 1, filter: M }, { side: 'mine', min: 1, filter: { ...UP, names: ['Worm Xex'] } }] }),
    effect("When this card is flipped face-up, select 1 face-up monster your opponent controls, and return it to its owner's hand.", [move(target('theirs'), 'hand')], { trigger: 'flip', noResponse: true })]),
  'Totem Dragon': some(['If this card is in your Graveyard during', 'You cannot activate this effect if', 'If this card is Special Summoned with this effect'], [
    effect('If this card is in your Graveyard during your Standby Phase and you control no monsters, you can Special Summon this card in Attack Position, if every monster in your Graveyard is Dragon-Type. Remove it from play when it leaves the field.', [
      summon({ ...SELF, from: [GY] }, 'attack', { banishOnLeave: true })], { from: [GY], trigger: 'phase', phase: 'standby', turn: 'mine', boardNeeds: [{ side: 'mine', none: true, filter: M }, { pile: GY, none: true, filter: { ...M, notAnyOf: [{ race: 'Dragon' }] } }] })]),
  'Doom Shaman': { effects: [[['hand', GY], 'mine', 'your hand or Graveyard'], [[GY], 'theirs', "your opponent's Graveyard"]].map(([from, side, words]) => effect(`Once per turn: You can Special Summon 1 Fiend-Type monster from ${words}. When this card leaves the field, destroy it.`, [
    summon(pick(from, side, { ...M, race: 'Fiend' }), null, { tiedTo: 'destroy' })], { ...once(), ...MAIN, choice: 'doom' })) },
  'Meklord Emperor Skiel': some('You can send 1 monster you control that is equipped', [effect('You can send 1 monster you control that is equipped to this card to the Graveyard; this card can attack your opponent directly this turn.', [
    move({ ...held, filter: { ...held.filter, heldMonster: true } }, GY, cost), { do: 'attackDirect', pick: SELF }], { timing: { turn: 'mine', phases: ['main1'] } })]),
  'Meklord Astro Mekanikle': some(['Once per turn, during your Standby Phase: You can send', 'You cannot conduct your Battle Phase'], [effect("Once per turn, during your Standby Phase: You can send 1 of these equipped monsters you control to the Graveyard; inflict damage to your opponent equal to that monster's original ATK. You cannot conduct your Battle Phase the turn you activate this effect.", [
    move(held, GY, cost), lp('opponent', 0, { equalTo: 'atk', original: true, sign: -1 }), { do: 'turnLock', kind: 'noBattlePhase', say: "You can't conduct your Battle Phase this turn" }], { ...once(3), trigger: 'phase', phase: 'standby', turn: 'mine' })]),
};
