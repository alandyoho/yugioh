// Long Chains, Spirits that stay (src/rules.js spiritStays), and a few more reactions to Summons.
import { SELF, pick, target, all, battled, move, summon, destroy, effect, spell, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const inHand = { ...SELF, from: ['hand'] };
const inGrave = { ...SELF, from: [GY] };
const chain = { whenText: 'when a Chain with 3 or more Links, with no 2 cards with the same name, resolves' };
const LONG = 'After a Chain with 3 or more Links resolves (with no 2 cards with the same name in it):';

export default {
  'Lightning Punisher': { effects: [effect(`${LONG} Destroy 1 card your opponent controls.`, [destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD))], chain)] },
  'Iris, the Earth Mother': { effects: [effect(`${LONG} Draw 1 card.`, [{ do: 'draw', n: 1 }], chain)] },
  Izanagi: some('You can Special Summon this card from your hand', [effect('You can Special Summon this card from your hand by banishing 1 Spirit monster from your hand.', [
    move(pick('hand', 'mine', { ...M, frame: 'spirit' }, { notSelf: true }), 'banished', cost), summon(inHand)], { from: ['hand'], ...MAIN })]),
  'Spiritual Energy Settle Machine': some('When this card is removed from the field', [effect("When this card is removed from the field: Return all face-up Spirit monsters to the owners' hands.", [
    move(all('monsters', 'either', { ...UP, frame: 'spirit' }), 'hand')], { from: [GY, 'banished'], whenText: 'when this card leaves the field' })]),
  'Hazy Flame Peryton': some('You can send 1 FIRE monster', [effect('You can send 1 FIRE monster from your hand to the Graveyard and Tribute this card; Special Summon 2 "Hazy Flame" monsters from your Deck.', [
    move(pick('hand', 'mine', { ...M, attribute: 'FIRE' }), GY, cost), move(SELF, GY, { cost: true, tribute: true }), summon(pick('deck', 'mine', { ...M, named: 'Hazy Flame' }, { n: 2 }))], { ...hard(), ...MAIN })]),
  'Spellbook of Miracles': { effects: [spell('Target 1 Spellcaster Xyz Monster in your Graveyard and up to 2 of your banished "Spellbook" Spell Cards; Special Summon that monster, and if you do, attach the targeted cards to it as Xyz Materials.', [
    summon(pick(GY, 'mine', { ...M, frame: 'xyz', race: 'Spellcaster' }, { target: true })),
    { do: 'attach', attachToLast: true, pick: pick('banished', 'mine', { kind: 'spell', named: 'Spellbook' }, { n: 2, upTo: true, target: true }), ifDone: true }], hard())] },
  'Dragon Queen of Tragic Endings': some(['When this attacking card inflicts Battle Damage', 'Must first be Special Summoned', 'Cannot be Normal Summoned', 'Only if this card is in your Graveyard', 'During your Standby Phase, if this card is in your'], [effect('When this attacking card inflicts Battle Damage to your opponent: Your opponent sends 1 card from their hand to the Graveyard, then you draw 1 card.', [
    move(pick('hand', 'theirs', CARD, { theirChoice: true }), GY), { do: 'draw', n: 1, ifDone: true }], { trigger: 'battleDamage', attacker: true }),
    effect('While you control 3 or more face-up Continuous Spell Cards: You can Special Summon this card (from your hand).', [summon(inHand)], { from: ['hand'], ...MAIN, boardNeeds: [{ side: 'mine', row: 'st', min: 3, filter: { kind: 'spell', sub: 'Continuous', faceUp: true } }] }),
    effect('During your Standby Phase, if this card is in your Graveyard and was sent there from the field: You can send 1 face-up Continuous Spell Card you control to the Graveyard; Special Summon this card from the Graveyard.', [
      move(pick('spelltraps', 'mine', { kind: 'spell', sub: 'Continuous', faceUp: true }), GY, cost), summon(inGrave)], { from: [GY], trigger: 'phase', phase: 'standby', turn: 'mine', ownNeeds: { cameFromField: true } })]),
  'Scrap Searcher': { effects: [
    effect('When a "Scrap" monster you control, except "Scrap Searcher", is destroyed and sent to the Graveyard while this card is in the Graveyard: You can Special Summon this card from your Graveyard.', [summon(inGrave)],
      { from: [GY], whenText: 'when a "Scrap" monster you control, except "Scrap Searcher", is destroyed and sent to the Graveyard' }),
    effect('When this card is Special Summoned: Destroy all face-up monsters you control, except "Scrap" monsters.', [destroy(all('monsters', 'mine', { ...UP, exceptNamed: 'Scrap' }))], { trigger: 'summoned', how: 'special' })] },
  'Catoblepas and the Witch of Fate': { effects: [effect('When your opponent Special Summons a monster: You can banish 1 monster with ? ATK from your Graveyard; destroy that Special Summoned monster.', [
    move(pick(GY, 'mine', { ...M, atkMax: -1 }), 'banished', cost), destroy(all('monsters', 'theirs', { ...UP, gained: true }), { say: 'Destroy every monster just Special Summoned' })], { trigger: 'otherSummoned', watched: { side: 'theirs', how: ['special'], filter: M, together: true } })] },
};
