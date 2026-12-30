// Sylvan excavations, Gemini and Level changes on Summoning, and cards with limits of their own.
import { SELF, pick, move, summon, effect, spell, lp, detach, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const EQUIPPED = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false };
const EXCAVATED = 'if this card is excavated from the Deck and sent to the Graveyard by a card effect';
const plants = (more = {}) => ({ do: 'excavateTop', n: 1, filter: { ...M, race: 'Plant' }, takeAll: true, to: GY, rest: 'bottom', say: 'Excavate the top card of your Deck: a Plant monster goes to the graveyard, anything else to the bottom of your Deck', ...more });
const TOP = 'You can excavate the top card of your Deck, and if it is a Plant-Type monster, send it to the Graveyard. Otherwise, place it on the bottom of your Deck.';

export default {
  'Sylvan Snapdrassinagon': some(['If this card is sent from the field or the hand', 'Otherwise, place it on the bottom', 'If this card is excavated from the Deck'], [
    effect(`If this card is sent from the field to the Graveyard: ${TOP}`, [plants()], { from: [GY], trigger: 'graveyard', fromField: true }),
    effect(`If this card is sent from the hand to the Graveyard: ${TOP}`, [plants()], { from: [GY], trigger: 'graveyard', fromHand: true }),
    effect(`If this card is excavated from the Deck and sent to the Graveyard by a card effect: ${TOP}`, [plants()], { from: [GY], whenText: EXCAVATED })]),
  'Sylvan Lotuswain': some(['Once per turn: You can excavate a number of cards', 'If this card is excavated from the Deck'], [
    effect('Once per turn: You can excavate a number of cards from the top of your Deck, equal to the number of cards your opponent controls, send any excavated Plant-Type monsters to the Graveyard, also place the other cards on the bottom of your Deck.', [
      plants({ perTheirs: true, say: 'Excavate 1 card for each card your opponent controls: Plant monsters go to the graveyard, the others to the bottom of your Deck' })], { ...once(0), ...MAIN, boardNeeds: [{ side: 'theirs', min: 1, filter: CARD }] }),
    effect('If this card is excavated from the Deck and sent to the Graveyard by a card effect: You can target up to 5 "Sylvan" cards in your Graveyard, except "Sylvan Lotuswain"; place them on the bottom of your Deck.', [
      move(pick(GY, 'mine', { ...CARD, named: 'Sylvan', except: 'Sylvan Lotuswain' }, { n: 5, upTo: true, target: true }), 'deck', { bottom: true })], { from: [GY], whenText: EXCAVATED })]),
  'Mount Sylvania': some(['You can send 1 Plant-Type monster from your hand', "Once per turn, during your opponent's End Phase", 'Otherwise, place it on either'], [
    effect('You can send 1 Plant-Type monster from your hand or face-up from your side of the field to the Graveyard; choose 1 "Sylvan" card from your Deck and place it on top of the Deck.', [
      move(pick(['hand', 'monsters'], 'mine', { ...UP, race: 'Plant' }), GY, cost), move(pick('deck', 'mine', { ...CARD, named: 'Sylvan' }), 'deck', { top: true })], { from: ['spelltraps'], ...hard(0), ...MAIN }),
    effect("Once per turn, during your opponent's End Phase: You can excavate the top card of your Deck, and if it is a Plant-Type monster, send it to the Graveyard. Otherwise, place it on either the top or bottom of your Deck.", [
      plants({ askRest: true, say: 'Excavate the top card of your Deck: a Plant monster goes to the graveyard, anything else to the top or bottom of your Deck' })], { from: ['spelltraps'], ...once(1), trigger: 'phase', phase: 'end', turn: 'theirs' })]),
  'Level Warrior': some(['If there are no monsters on the field, you can Normal Summon this card', 'If your opponent controls a monster and you control no monsters'], [
    effect('If there were no monsters on the field, you can Normal Summon this card as a Level 2 monster.', [{ do: 'level', pick: SELF, set: 2, say: 'It is a Level 2 monster' }], { trigger: 'summoned', how: 'normal', boardNeeds: [{ side: 'either', none: true, other: true, filter: M }] }),
    effect('If your opponent controls a monster and you control no monsters, you can Special Summon this card from your hand as a Level 4 monster.', [
      summon({ ...SELF, from: ['hand'] }), { do: 'level', pick: SELF, set: 4, say: 'It is a Level 4 monster' }], { from: ['hand'], ...MAIN, boardNeeds: [{ side: 'theirs', min: 1, filter: M }, { side: 'mine', none: true, filter: M }] })]),
  'Legend of Heart': some(['Pay 2000 LP and Tribute 1 Warrior monster'], [spell('Pay 2000 LP and Tribute 1 Warrior monster; banish up to 3 "Legendary Dragon" Spells with different names from your hand and/or GY, and if you do, Special Summon that many "Legendary Knight" monsters with different names from your hand, Deck, and/or GY.', [
    lp('me', -2000, cost), move(pick('monsters', 'mine', { ...M, race: 'Warrior' }), GY, { cost: true, tribute: true }),
    move(pick(['hand', GY], 'mine', { kind: 'spell', names: ['The Eye of Timaeus', 'The Claw of Hermos', 'The Fang of Critias'] }, { n: 3, upTo: true, differentNames: true }), 'banished'),
    summon(pick(['hand', 'deck', GY], 'mine', { ...M, named: 'Legendary Knight' }, { countLast: {}, differentNames: true }), null, { ifDone: true })], hard())]),
  'Super Double Summon': { effects: [spell('Select 1 Gemini monster you control and Normal Summon it. During the End Phase of this turn, return it to your hand.', [
    { do: 'mark', pick: pick('monsters', 'mine', { ...UP, sub: 'Gemini' }), set: { geminiActive: true }, say: 'Normal Summon 1 face-up Gemini monster you control: it gains its effects' },
    { do: 'later', at: 'end', thisTurn: true, kind: 'toHand', say: 'Return it to your hand during the End Phase' }])] },
  'Slushy': some(['If you have 3 copies of "Slushy" total'], [effect('If you have 3 copies of "Slushy" total, either banished and/or in your GY (combined): You can banish this card from your GY, then target 1 Level 5 or higher Sea Serpent monster in your GY; Special Summon that target.', [
    move({ ...SELF, from: [GY] }, 'banished', cost), summon(pick(GY, 'mine', { ...M, race: 'Sea Serpent', levelMin: 5 }, { target: true }))], { from: [GY], ...hard(1), ...MAIN, boardNeeds: [{ pile: [GY, 'banishedZone'], min: 3, filter: { ...M, names: ['Slushy'] } }] })]),
  'CXyz Battleship Cherry Blossom': some(["Once per turn, during your opponent's End Phase", 'Only if your opponent has more cards in their hand', 'You can detach 1 Xyz Material from this card'], [
    effect("Once per turn, during your opponent's End Phase, if your opponent has more cards in their hand than you do: They discard 1 card.", [
      move(pick('hand', 'theirs', CARD, { theirChoice: true }), GY, { discard: true })], { ...once(0), trigger: 'phase', phase: 'end', turn: 'theirs', noResponse: true, boardNeeds: [{ theirHandMore: 1 }] }),
    effect('You can detach 1 Xyz Material from this card; inflict 300 damage to your opponent for each card on the field.', [
      detach(), lp('opponent', -300, { per: { places: [{ zone: 'monsters', side: 'mine' }, { zone: 'spelltraps', side: 'mine' }, { zone: 'monsters', side: 'theirs' }, { zone: 'spelltraps', side: 'theirs' }], filter: CARD, text: 'card on the field' } })], {
      ...hard(1), ...MAIN, materialNeeds: { filter: { names: ['Battlecruiser Dianthus'] }, text: '"Battlecruiser Dianthus"' } })]),
  'Worm Jetelikpse': { effects: [effect('If this card was flipped face-up, when it is destroyed and sent to the Graveyard this turn: Special Summon it from the Graveyard in face-up Defense Position.', [
    summon({ ...SELF, from: [GY] }, 'defense')], { from: [GY], whenText: 'when this card is destroyed after being flipped face-up this turn and sent to the Graveyard' })] },
  'Omega Goggles': some(['Once per turn, you can look at 1 random card', 'The equipped monster cannot attack'], [effect("Once per turn, you can look at 1 random card in your opponent's hand. The equipped monster cannot attack the turn you activate this effect.", [
    { do: 'noAttackTurn', pick: EQUIPPED, say: "The equipped monster can't attack this turn" }, { do: 'choose', pick: pick('hand', 'theirs', CARD, { random: true }), reveal: true, say: "Look at 1 random card in your opponent's hand" }], { from: ['spelltraps'], ...once(), ...MAIN })]),
  "Tyrant's Tummyache": some(['Activate by Tributing 1 monster'], [spell('Activate by Tributing 1 monster.', [move(pick('monsters', 'mine', M), GY, { cost: true, tribute: true })])]),
  'Sanguine Swamp': some(['Destroy this card during your 2nd Standby Phase'], [spell('Destroy this card during your 2nd Standby Phase after activation.', [
    { do: 'later', at: 'standby', whose: 'mine', nth: 2, kind: 'destroy', self: true, say: 'Destroy this card during your 2nd Standby Phase' }])]),
};
