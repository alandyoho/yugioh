// Cards outside saved Decks that the audit of 1 January 2027 found: parts read as separate effects, and wrong choices.
import { all, destroy, lp, move, pick, spell, summon } from './kit.js';

const M = { kind: 'monster' }, CARD = { kind: 'card' }, GY = 'graveyard', FIELD = ['monsters', 'spelltraps'];
const hopes = (n, more) => spell(`Target 5 "Elemental HERO" cards in your Graveyard; shuffle them into the Deck, then draw ${n} cards.`, [
  move(pick(GY, 'mine', { ...CARD, named: 'Elemental HERO' }, { n: 5, target: true }), 'deck'), { do: 'draw', n }], more);

export default {
  // The cost and what it pays for, as one effect.
  'Battery Charger': { effects: [spell('Pay 500 Life Points; Special Summon 1 "Batteryman" monster from your Graveyard.', [
    lp('me', -500, { cost: true }), summon(pick(GY, 'mine', { ...M, named: 'Batteryman' }))])] },
  'Mega Ton Magical Cannon': { effects: [spell("Remove 10 Spell Counters on your side of the field; destroy all cards on your opponent's side of the field.", [
    { do: 'uncounter', n: 10, from: 'field', kind: 'Spell', cost: true }, destroy(all(FIELD, 'theirs', CARD))])] },
  'Pinpoint Guard': { effects: [spell("When an opponent's monster declares an attack: Target 1 Level 4 or lower monster in your Graveyard; Special Summon it in Defense Position. It cannot be destroyed by battle or card effects this turn.", [
    summon(pick(GY, 'mine', { ...M, levelMax: 4 }, { target: true }), 'defense'),
    { do: 'protect', pick: pick('monsters', 'mine', M), sameTarget: true, battle: true, effects: true }], { trigger: 'attackDeclared' })] },
  'Detonate': { effects: [spell('Destroy as many "Kuriboh" and "Kuriboh Tokens" you control as possible, then destroy cards your opponent controls, up to the number of cards destroyed by this effect.', [
    destroy(all('monsters', 'mine', { ...M, names: ['Kuriboh', 'Kuriboh Token'] })), destroy(pick(FIELD, 'theirs', CARD, { n: 9, upTo: true }), { ifDone: true })])] },
  'Fifth Hope': { effects: [hopes(3, { ownNeeds: { emptyHand: true, noOtherCards: true } }), hopes(2)] },
};
