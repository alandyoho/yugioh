// Cards the reader can't work out from their text (round 85).
import { effect, lp, move, once, pick, some, spell, summon, target, all, destroy } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const coin = { do: 'coin', times: 1, atLeast: 1, wrong: true };
const side = (arcana, when, say) => ({ do: 'mark', self: true, set: { arcana }, [when]: true, say });

export default {
  // card-actions.js targetShieldOf reads card.arcana.
  'Arcana Force 0 - The Fool': some(['When this card is Summoned: Toss a coin', 'Heads: Negate your card effects that target this card', "Tails: Negate your opponent's card effects that target this card"], [
    effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [coin,
      side('heads', 'coinRight', 'Heads: your card effects that target this card are negated, and those cards are destroyed'),
      side('tails', 'coinWrong', "Tails: your opponent's card effects that target this card are negated, and those cards are destroyed")], { trigger: 'summoned', how: 'any' })]),
  'Confronting the "C"': some(['When your opponent Special Summons a monster', 'If you do, this card is unaffected by monster effects'], [
    effect('When your opponent Special Summons a monster from the Extra Deck: You can Special Summon this card from your hand. If you do, this card is unaffected by monster effects that target this card.', [
      summon({ self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, null, { markOnSummon: { foilsMonsters: true } })],
    { from: ['hand'], whenText: 'when your opponent Special Summons a monster from the Extra Deck' })]),
  // The coin called right can bring out Dark Sage, once the monsters are destroyed.
  'Time Wizard': some(['Once per turn: You can toss', 'If you call it right, destroy', 'If you call it wrong, destroy'], [
    effect('Once per turn: You can toss a coin and call it. If you call it right, destroy all monsters your opponent controls. If you call it wrong, destroy as many monsters you control as possible, and if you do, take damage equal to half the total ATK of the destroyed monsters.', [coin,
      destroy(all('monsters', 'theirs', M), { coinRight: true }),
      move(pick('monsters', 'mine', { ...M, faceUp: true, names: ['Dark Magician'] }), GY, { tribute: true, optional: true, coinRight: true, ifOwns: 'Dark Sage', ifControl: { names: ['Dark Magician'] }, say: 'Tribute 1 "Dark Magician" to Special Summon "Dark Sage"' }),
      summon(pick(['hand', 'deck'], 'mine', { ...M, names: ['Dark Sage'] }), null, { coinRight: true, ifDone: true, ifMoved: true, ifOwns: 'Dark Sage', say: 'Special Summon "Dark Sage" from your hand or Deck' }),
      destroy(all('monsters', 'mine', M), { coinWrong: true }),
      lp('me', 0, { equalTo: 'atk', sign: -1, ofAll: true, half: true, coinWrong: true })], once())]),
  'Dark Sage': some(['Must first be Special Summoned', 'When Special Summoned this way'], [
    effect('When this card is Special Summoned by the effect of a "Time Wizard": Add 1 Spell from your Deck to your hand.', [
      move(pick('deck', 'mine', { kind: 'spell' }), 'hand')], { whenText: 'when this card is Special Summoned by the effect of a "Time Wizard"' })]),
  // Its return is in top-rules.js, with Different Dimension Gate's.
  'Ninjitsu Art of Shadow Sealing': some(['Tribute 1 "Ninja" monster to target', 'While that card is banished', 'When this face-up card leaves the field'], [
    spell('Tribute 1 "Ninja" monster to target 1 monster your opponent controls; banish that target. While that card is banished, its Monster Zone cannot be used.', [
      move(pick('monsters', 'mine', { ...M, named: 'Ninja' }), GY, { cost: true, tribute: true }),
      move(pick('monsters', 'theirs', M, { target: true }), 'banished', { gated: 'zone' }),
      { do: 'blockZones', n: 1, side: 'theirs', rows: ['m1'], of: 'last', until: 'banished', ifDone: true, say: "Its Monster Zone can't be used while it is banished" }])]),
  // The Battle Phase it costs is read from its text.
  'Synchro Material': some('Target 1 face-up monster your opponent controls', [
    spell('Target 1 face-up monster your opponent controls; you can use that monster as Synchro Material this turn, as if you controlled it.', [
      { do: 'synchroLend', pick: target('theirs'), say: "Choose the monster of your opponent's you can use as Synchro Material this turn" }])]),
};
