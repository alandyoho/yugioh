// Counters by kind, Counter Traps, Equip Cards that outlive their monster, and effects that wait
// for a card to leave the field.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const EITHER = { timing: { turn: null, phases: null } };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const inHand = { ...SELF, from: ['hand'] };
const onSpells = { ...SELF, from: ['spelltraps'] };
const inGY = { ...SELF, from: [GY] };
const cost = { cost: true };
const removeAny = (n, kind, from = 'any') => ({ do: 'uncounter', n, from, kind, cost: true });
// An Equip Card in the graveyard, about the monster it was equipped to (moments.js).
const lost = (text, steps, whenText) => effect(text, steps, { from: [GY], whenText });
const theMonster = { do: 'choose', pick: { ...battled(M), from: [GY] }, say: 'Choose the monster this card was equipped to' };
const ofIt = (who, stat, say) => lp(who, 0, { equalTo: stat, original: true, sign: -1, needsPick: true, say });
const counterTrap = (text, steps, make = effect) => make(text, steps, { trigger: 'counterTrap' });
const strike = (text, steps) => spell(text, [removeAny(1, 'Bushido', 'field'), ...steps], { choice: 'Remove 1 Bushido Counter from your side of the field to activate 1 of these effects' });

export default {
  // Counters.
  'Crystal Tree': some('You can send this card to the GY; take a number', [spell('You can send this card to the GY; take a number of "Crystal Beast" monsters from your Deck equal to the number of Crystal Counters that were on this card, and place them face-up in your Spell & Trap Zone as Continuous Spells.', [
    move(onSpells, GY, cost), { do: 'placeSpell', crystal: true, pick: pick('deck', 'mine', { ...M, named: 'Crystal Beast' }, { countersOfLast: true }), say: 'Place "Crystal Beast" monsters from your Deck in your Spell & Trap Zone' }], MAIN)]),
  'Karakuri Anatomy': some('You can send this card from the field to the Graveyard to draw 1 card', [spell('You can send this card from the field to the Graveyard to draw 1 card for each Karakuri Counter on this card.', [
    move(onSpells, GY, cost), { do: 'draw', n: 1, countersOfLast: true, say: 'Draw 1 card for each Karakuri Counter that was on this card' }], MAIN)]),
  'Dragonic Guard': some('You can send this face-up card to the Graveyard to Special Summon', [effect('You can send this face-up card to the Graveyard to Special Summon 1 Dragon-Type monster from your Deck whose Level is less than or equal to the number of Dragonic Counters on this card.', [
    move(SELF, GY, cost), summon(pick('deck', 'mine', { ...M, race: 'Dragon' }, { levelUpToCounters: true }))], MAIN)]),
  'Ice Master': some('You can Tribute this card; destroy all monsters with an Ice Counter', [effect('You can Tribute this card; destroy all monsters with an Ice Counter.', [
    move(SELF, GY, { cost: true, tribute: true }), destroy(all('monsters', 'either', { ...UP, counterOf: 'Ice', countersMin: 1 }))], MAIN)]),
  'Snowdust Dragon': some('You can Special Summon this card', [effect('You can Special Summon this card (from your hand) by removing 4 Ice Counters from anywhere on the field.', [
    removeAny(4, 'Ice'), summon(inHand)], { from: ['hand'], ...MAIN })]),
  'Diamond-Dust Cyclone': some(['Select 1 monster with 4 or more Fog Counters', 'Destroy it and then draw 1 card'], [spell('Select 1 monster with 4 or more Fog Counters. Destroy it and then draw 1 card for every 4 Fog Counters that were on it.', [
    destroy(target('either', { counterOf: 'Fog', countersMin: 4 })), { do: 'draw', n: 1, countersOfLast: true, countersPer: 4, ifDone: true, say: 'Draw 1 card for every 4 Fog Counters that were on it' }])]),
  Updraft: some(['Remove all Fog Counters from the field', 'Inflict 300 damage to your opponent for each Fog Counter'], [spell('Remove all Fog Counters from the field. Inflict 300 damage to your opponent for each Fog Counter you removed.', [
    { do: 'uncounter', n: 1, every: true, from: 'any', kind: 'Fog' }, lp('opponent', -300, { per: { moved: true, text: 'Fog Counter removed' } })])]),
  'Snow Dragon': some('When this card is destroyed by battle or by a card effect and sent', [effect('When this card is destroyed by battle or by a card effect and sent to the Graveyard: Place 1 Ice Counter on each face-up monster on the field.', [
    { do: 'counter', n: 1, pick: all('monsters', 'either', UP), kind: 'Ice' }], { from: [GY], whenText: 'when this card is destroyed by battle or card effect and sent to the Graveyard' })]),
  'Eternal Dread': some('Place 2 Clock Counters on each', [spell('Place 2 Clock Counters on each "Clock Tower Prison".', [
    { do: 'counter', n: 2, pick: all('spelltraps', 'either', { ...CARD, faceUp: true, names: ['Clock Tower Prison'] }), kind: 'Clock' }])]),
  'Six Strike - Thunder Blast': some(['● Target 1 monster your opponent controls; destroy that target', '● Target 1 card your opponent controls; return that target'], [
    strike('Target 1 monster your opponent controls; destroy that target.', [destroy(pick('monsters', 'theirs', M, { target: true }))]),
    strike('Target 1 card your opponent controls; return that target to the hand.', [move(pick(FIELD, 'theirs', CARD, { target: true }), 'hand')])]),
  'Morphtronic Clocken': some(['While in Defense Position: Once per turn, you can place 1 Morph Counter', 'You can Tribute this card to inflict 1000 damage'], [
    effect('While in Defense Position: Once per turn, you can place 1 Morph Counter on this card.', [{ do: 'counter', n: 1 }], { ...once(), ...MAIN, ownNeeds: { faceUpDefense: true } }),
    effect('While in Defense Position: You can Tribute this card to inflict 1000 damage to your opponent for each Morph Counter on it.', [
      move(SELF, GY, { cost: true, tribute: true }), lp('opponent', 0, { countersLeft: -1000, say: 'Inflict 1000 damage for each Morph Counter it had' })], { ...MAIN, ownNeeds: { faceUpDefense: true } })]),

  // Counter Traps.
  'Meltiel, Sage of the Sky': some('Each time a Counter Trap Card is activated', [
    counterTrap('Each time a Counter Trap Card is activated, immediately after it resolves, gain 1000 LP.', [lp('me', 1000)]),
    { ...counterTrap('If "The Sanctuary in the Sky" is on the field after a Counter Trap Card resolves: Destroy 1 card your opponent controls.', [destroy(pick(FIELD, 'theirs', CARD))]), boardNeeds: [{ onField: 'The Sanctuary in the Sky' }] }]),
  'Layard the Liberator': some('Each time a Counter Trap Card is activated', [
    counterTrap('Each time a Counter Trap Card is activated, immediately after it resolves, add 2 of your banished Fairy monsters to your hand.', [move(pick('banished', 'mine', { ...UP, race: 'Fairy' }, { n: 2 }), 'hand')])]),
  'Synthetic Seraphim': some('Each time a Counter Trap Card is activated', [
    counterTrap('Each time a Counter Trap Card is activated, immediately after it resolves, Special Summon 1 "Synthetic Seraphim Token".', [
      { do: 'token', n: 1, side: 'mine', token: { name: 'Synthetic Seraphim Token', race: 'Fairy', attribute: 'LIGHT', level: 1, atk: 300, def: 300 }, position: null }], spell)]),
  'Dodger Dragon': some('After this card was Normal Summoned, your opponent cannot activate Counter Trap', [effect('After this card was Normal Summoned, your opponent cannot activate Counter Trap Cards for the rest of that turn.', [
    { do: 'turnLock', kind: 'noTraps', theirs: true, race: 'Counter', say: "Your opponent can't activate Counter Trap Cards this turn" }], { trigger: 'summoned', how: 'normal' })]),

  // Equip Cards that went with their monster.
  'Cyclone Boomerang': some('When the equipped monster is destroyed by a card effect', [lost('When the equipped monster is destroyed by a card effect and sent to the Graveyard: Destroy all Spell and Trap Cards on the field, then inflict 100 damage to your opponent for each Spell/Trap Card destroyed by this effect.', [
    destroy(all('spelltraps', 'either', { kind: 'spelltrap' })), lp('opponent', -100, { per: { moved: true, text: 'Spell/Trap Card destroyed' }, ifDone: true })], 'when the monster this card was equipped to is destroyed by a card effect and sent to the Graveyard')]),
  'Cursed Bill': some('When the equipped monster is destroyed and this card is sent', [lost("When the equipped monster is destroyed and this card is sent to the Graveyard, inflict damage to the player who controlled the equipped monster, equal to the monster's original DEF.", [
    theMonster, ofIt('controllerOfLast', 'def', 'Its controller takes damage equal to its original DEF')], 'when the monster this card was equipped to is destroyed')]),
  'Morphtronic Rusty Engine': some('If the equipped monster is destroyed, inflict damage to each player', [lost('If the equipped monster is destroyed, inflict damage to each player equal to its original ATK.', [
    theMonster, ofIt('opponent', 'atk', 'Your opponent takes damage equal to its original ATK'), ofIt('me', 'atk', 'You take damage equal to its original ATK')], 'if the monster this card was equipped to is destroyed')]),
  'Bound Wand': some("If the equipped monster is destroyed by your opponent's card", [lost("If the equipped monster is destroyed by your opponent's card and sent to the GY, and this card is sent to your GY as a result: You can Special Summon that monster.", [
    summon({ ...battled(M), from: [GY] })], "if the monster this card was equipped to is destroyed by your opponent's card and sent to the Graveyard")]),
  ...Object.fromEntries(['Gladius', 'Manica'].map((n) => [`Gladiator Beast's Battle ${n}`, some('When the equipped monster is returned from your side', [lost('When the equipped monster is returned from your side of the field to the Deck and this card is sent to the Graveyard, return this card to your hand.', [
    move(inGY, 'hand')], 'when the monster this card was equipped to returns to the Deck')])])),

  // Others within reach.
  'Masked HERO Acid': some('When this card is Special Summoned: Destroy all', [effect('When this card is Special Summoned: Destroy as many Spells and Traps your opponent controls as possible, and if you do, all monsters they control lose 300 ATK.', [
    destroy(all('spelltraps', 'theirs', { kind: 'spelltrap' })), stats(all('monsters', 'theirs', UP), -300, 0, null, { ifDone: true })], { trigger: 'summoned', how: 'special' })]),
  'Photon Alexandra Queen': some('You can detach 1 Xyz Material from this card; return all monsters', [effect('You can detach 1 Xyz Material from this card; return all monsters on the field to the hand, then inflict 300 damage to each player for each card returned to their hand.', [
    { do: 'detach', n: 1, cost: true }, move(all('monsters', 'theirs', M), 'hand'), lp('opponent', -300, { per: { moved: true, text: 'card returned to their hand' } }),
    move(all('monsters', 'mine', M), 'hand'), lp('me', -300, { per: { moved: true, text: 'card returned to your hand' } })], MAIN)]),
  'Bujingi Fox': some("During either player's turn: You can banish this card", [effect("During either player's turn: You can banish this card from your Graveyard and send 1 \"Bujin\" monster from your hand to the Graveyard; you take no damage this turn.", [
    move(inGY, 'banished', cost), move(pick('hand', 'mine', { ...M, named: 'Bujin' }), GY, cost), { do: 'turnLock', kind: 'noDamage', say: 'You take no damage this turn' }], { from: [GY], ...EITHER })]),
  'Hazy Flame Mantikor': some("Once per turn, during either player's turn: You can send 1 FIRE", [effect("Once per turn, during either player's turn: You can send 1 FIRE monster, except this card, from your hand or face-up from your side of the field to the Graveyard; this card cannot be destroyed by card effects this turn.", [
    move(pick(['hand', 'monsters'], 'mine', { ...UP, attribute: 'FIRE', other: true }), GY, cost), { do: 'protect', pick: SELF, effects: true }], { ...once(), ...EITHER })]),
  'Worm Tentacles': some('Once per turn, you can banish 1 Reptile-Type', [effect('Once per turn, you can banish 1 Reptile-Type "Worm" monster in your Graveyard to allow this card to attack twice during the same Battle Phase.', [
    move(pick(GY, 'mine', { ...M, race: 'Reptile', named: 'Worm' }), 'banished', cost), { do: 'attackTwice', pick: SELF }], { ...once(), timing: { turn: 'mine', phases: ['main1', 'battle'] } })]),
  Featherizer: some('When this card is destroyed by battle and sent to the Graveyard', [effect('When this card is destroyed by battle and sent to the Graveyard: You can send 1 Gemini monster from your Deck to the Graveyard and draw 1 card.', [
    move(pick('deck', 'mine', { ...M, sub: 'Gemini' }), GY), { do: 'draw', n: 1, ifDone: true }], { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard' })]),
  'Dark Desertapir': some('When this card is removed from play: You can select 1', [effect('When this card is removed from play: You can select 1 Level 4 or lower Beast-Type monster in your Graveyard and Special Summon it.', [
    summon(pick(GY, 'mine', { ...M, race: 'Beast', levelMax: 4 }, { target: true }))], { from: ['banished'], trigger: 'banished' })]),
};
