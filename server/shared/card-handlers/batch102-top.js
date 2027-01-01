// Cards that remember another card: one they banished, copied, were Tribute Summoned with or were flipped by.
import { SELF, pick, target, all, move, summon, destroy, stats, detach, effect, some, once } from './kit.js';

const CARD = { kind: 'card' };
const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const LIGHT_MACHINE = { ...M, attribute: 'LIGHT', race: 'Machine' };
const leaves = { from: [GY], whenText: 'when this card is sent from the field to the Graveyard' };
const BOXER = { ...UP, named: "Battlin' Boxer" };
const mark = (key, value, say, more = {}) => ({ do: 'mark', pick: SELF, set: { [key]: value }, say, ...more });
const endOf = (more) => ({ trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ...more });

export default {
  'Space-Time Police': { effects: [
    effect('When this card is Special Summoned: Target 1 face-up card your opponent controls; banish that target.', [
      move(pick(['monsters', 'spelltraps'], 'theirs', { ...CARD, faceUp: true }, { target: true }), 'banished', { holds: true })], { trigger: 'summoned', how: 'special', noResponse: true }),
    effect("When this card leaves the field: Set the card that was banished by this effect to your opponent's side of the field.", [
      summon(all('banished', 'theirs', { ...CARD, bannedBySelf: true }), 'set', { toTheirs: true })], { from: [GY, 'banished', 'hand'], whenText: 'when this card leaves the field', noResponse: true })] },
  Monoceros: some('When you Synchro Summon using this card', [
    effect('When you Synchro Summon using this card and a Beast-Type Tuner monster: You can Special Summon 1 Beast-Type Tuner monster used for the Synchro Summon from the Graveyard.', [
      summon(pick(GY, 'mine', { ...M, race: 'Beast', sub: 'Tuner', leftNow: true, usedAsMaterial: 'synchro' }))], { from: [GY], whenText: 'if this card is sent to the Graveyard for a Synchro Summon', boardNeeds: [{ pile: GY, min: 1, filter: { ...M, race: 'Beast', sub: 'Tuner', usedAsMaterial: 'synchro' } }] })]),
  'Cyber Network': some(['When this card is sent from the field to the GY', 'Monsters that were Special Summoned by this effect'], [
    effect('When this card is sent from the field to the Graveyard: Special Summon as many of your banished LIGHT Machine monsters as possible, and if you do, destroy all Spells and Traps you control. The Summoned monsters cannot activate their effects.', [
      summon(all('banished', 'mine', LIGHT_MACHINE), null, { negateSummoned: true }), destroy(all('spelltraps', 'mine', CARD), { ifDone: true, say: 'Destroy all Spells and Traps you control' })], leaves)]),
  'Guardian Tryce': some('When this card is destroyed and sent', [
    effect('When this card is destroyed and sent to the Graveyard: Special Summon the monster from the Graveyard that was used for its Tribute Summon.', [
      summon(pick(GY, 'mine', M, { usedForSelf: true }))], { from: [GY], whenText: 'when this card is destroyed and sent to the Graveyard' })]),
  'Gladiator Beast Lanista': some('When this card is Special Summoned by', [
    effect('When this card is Special Summoned by the effect of a "Gladiator Beast" monster: Target 1 "Gladiator Beast" monster in your Graveyard; banish that target, and this card\'s name becomes that target\'s name until the End Phase.', [
      move(pick(GY, 'mine', { ...M, named: 'Gladiator Beast' }, { target: true }), 'banished'),
      { ...mark('nameAs', 'nameOfLast', "This card has that monster's name until the End Phase", { ifDone: true }), set: { nameAs: 'nameOfLast', nameAsTurn: 'turn' } }], { trigger: 'summoned', how: 'special', noResponse: true, ownNeeds: { summonedByNamed: 'Gladiator Beast' } })]),
  'Double Payback': { effects: [
    effect("Activate only when you take 1000 or more damage from your opponent's card effect: Place 1 Payback Counter on this card for every 1000 damage you took.", [
      { do: 'counter', n: 1, perDamage: 1000, say: 'Place 1 Payback Counter on this card for every 1000 damage you took' }, mark('paybackTurn', 'turn', 'It is destroyed in the End Phase of your opponent\'s next turn')], { from: ['spelltraps'], whenText: "when you take 1000 or more damage from your opponent's card effect", activation: true }),
    effect("During the End Phase of your opponent's next turn: Destroy this card, and if you do, inflict 2000 damage to your opponent for each Payback Counter on this card.", [
      destroy(SELF), { do: 'lp', who: 'opponent', amount: -2000, per: { self: 'counters', text: 'Payback Counter on this card' }, ifDone: true }], { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'theirs', marked: 'paybackTurn', markedBefore: true, noResponse: true })] },
  "Gradius' Option": some(['This monster can only be Special Summoned by selecting', 'The ATK and DEF of this card', 'If the selected "Gradius" is removed'], [
    effect('You can Special Summon this card from your hand by selecting 1 face-up "Gradius" you control. Its ATK and DEF are the same as that monster\'s. If that monster leaves the field, destroy this card.', [
      summon({ ...SELF, from: ['hand'] }), { do: 'choose', pick: pick('monsters', 'mine', { ...UP, named: 'Gradius', exactName: true }), ifDone: true, say: 'Select 1 face-up "Gradius" you control' },
      mark('optionOf', 'last', 'This card has the same ATK and DEF as that "Gradius"', { ifDone: true })], { from: ['hand'], ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Gradius', exactName: true } }] })]),
  'Sacred Spirit of the Ice Barrier': some(['This card returns to the hand during the End Phase', "In that case, this card's effect changes"], [
    effect('During the End Phase of the turn this card was Normal Summoned or flipped face-up: Return it to the hand, unless you control another face-up "Ice Barrier" monster.', [
      move(SELF, 'hand')], endOf({ arrivedThisTurn: true, boardNeeds: [{ side: 'mine', none: true, filter: { ...UP, named: 'Ice Barrier' } }] })),
    effect('During the End Phase of the turn this card was Normal Summoned or flipped face-up, if you control another face-up "Ice Barrier" monster: Select 1 monster your opponent controls and return it to the hand.', [
      move(pick('monsters', 'theirs', M), 'hand')], endOf({ arrivedThisTurn: true, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ice Barrier' } }] }))]),
  'Rallis the Star Bird': some('If this card attacks, it is removed from play', [
    effect("If this card attacks, it is banished at the end of the Damage Step, and returns to your side of the field in Attack Position at the beginning of your next turn's Battle Phase.", [
      move(SELF, 'banished'), { do: 'later', at: 'battle', whose: 'mine', nth: 1, kind: 'toField', self: true, say: "It returns at the start of your next turn's Battle Phase" }], { trigger: 'battled', attacker: true, orDirect: true, noResponse: true })]),
  'Ghostrick Doll': some('When this card is flipped face-up', [
    effect('During the End Phase of the turn this card was flipped face-up: Change as many face-up monsters on the field as possible to face-down Defense Position, then you can Special Summon 1 "Ghostrick" monster from your Deck in face-down Defense Position, whose Level is less than or equal to the number of monsters flipped face-down.', [
      { do: 'position', pick: all('monsters', 'either', UP), to: 'set' },
      summon(pick('deck', 'mine', { ...M, named: 'Ghostrick', levelMin: 1 }, { levelMaxMoved: true }), 'set', { optional: true, ifDone: true })], endOf({ flippedThisTurn: true }))]),
  "Battlin' Boxer Cheat Commissioner": some('When an attack is declared involving another', [
    effect("When an attack is declared involving another \"Battlin' Boxer\" monster you control: You can detach 2 Xyz Materials from this card; look at your opponent's hand, then Set 1 Spell Card from their hand to your side of the field.", [
      detach(2), { do: 'placeSpell', set: true, pick: pick('hand', 'theirs', { kind: 'spell' }, { look: true }), say: "Look at your opponent's hand and Set 1 Spell Card in it to your side of the field" }], { trigger: 'attackDeclared', otherTargeted: BOXER, otherAttacks: BOXER })]),
  'Orbital 7': some(['When this card is flipped face-up', 'You can remove all You Got It Boss', "After you change this card's ATK", 'Counter on it', 'Counters on this card; its ATK'], [
    effect('When this card is flipped face-up: Place 1 You Got It Boss! Counter on it.', [{ do: 'counter', n: 1, say: 'Place 1 You Got It Boss! Counter on this card' }], { trigger: 'flip', noResponse: true }),
    effect('You can remove all You Got It Boss! Counters from this card; its ATK becomes 2000, but it cannot attack directly this turn, and it is sent to the Graveyard during the End Phase.', [
      { do: 'uncounter', n: 'any', min: 1, from: 'self', cost: true }, stats('self', 0, 0, null, { set: { atk: 2000 } }), mark('noDirectTurn', 'turn', "It can't attack directly this turn"),
      { do: 'later', at: 'end', thisTurn: true, kind: 'send', self: true, say: 'It is sent to the Graveyard during the End Phase' }], MAIN)]),
};
