// Cards outside saved Decks that the audit of 1 January 2027 found: effects never offered when they should be.
import { effect, lp, move, pick, destroy, summon, some } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const worn = (text, steps) => effect(`When a monster you control that's equipped with this card is destroyed by battle, and this card is sent to the Graveyard, you can either: ${text}`, steps, { from: [GY], whenText: 'when the equipped monster is destroyed by battle and sent to the Graveyard', choice: 'necklace' });
// Once it Summoned itself: one for each kind of card the Counter Trap negated (the player says which).
const after = (kind, text, steps) => effect(`If this card Summoned itself and the Counter Trap negated a ${kind}: ${text}`, steps, { trigger: 'summoned', how: 'special', ownNeeds: { byOwnEffect: true } });

export default {
  'Necklace of Command': { effects: [
    worn('Draw 1 card.', [{ do: 'draw', n: 1 }]),
    worn("Discard 1 random card from your opponent's hand.", [move(pick('hand', 'theirs', { kind: 'card' }, { random: true }), GY, { discard: true })])] },
  "Van'Dalgyon the Dark Dragon Lord": some(['If Summoned this way', 'Spell: Inflict', 'Trap: Target', 'Monster: Target'], [
    after('Spell', 'Inflict 1500 damage to your opponent.', [lp('opponent', -1500)]),
    after('Trap', 'Target 1 card your opponent controls; destroy it.', [destroy(pick(['monsters', 'spelltraps'], 'theirs', { kind: 'card' }, { target: true }))]),
    after('monster effect', 'Target 1 monster in your Graveyard; Special Summon it.', [summon(pick(GY, 'mine', M, { target: true }))])]),
};
