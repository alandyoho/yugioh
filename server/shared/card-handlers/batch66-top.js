// Looking at the other player's Deck (special-effects.js THEIR_TOP), and Equip Cards that act when their monster goes.
import { SELF, pick, move, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const equipped = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1 };
const theirTop = (mode) => ({ do: 'theirTop', mode });
const lost = (text, steps, whenText) => effect(text, steps, { from: [GY], whenText });
const back = move({ ...SELF, from: [GY] }, 'hand');
const inHand = (words) => `when the equipped monster you control is ${words} and this card is sent to the Graveyard`;

export default {
  // ---- the opponent's Deck ----
  'Dark Scorpion - Chick the Yellow': { effects: [
    effect("When this card inflicts Battle Damage to your opponent: Return 1 card on the field to the owner's hand.", [move(pick(['monsters', 'spelltraps'], 'either', { kind: 'card' }), 'hand')], { trigger: 'battleDamage', choice: 'chick' }),
    effect("When this card inflicts Battle Damage to your opponent: Look at the top card of their Deck, then return it to the top or bottom of the Deck.", [theirTop('ends')], { trigger: 'battleDamage', choice: 'chick' })] },
  'Blizzard Warrior': { effects: [effect("If this card destroys an opponent's monster by battle, look at the top card of your opponent's Deck, then return that card to either the top or the bottom of your opponent's Deck.", [theirTop('ends')], { trigger: 'battleKill' })] },
  'Diabolos, King of the Abyss': some("Once per turn, during your opponent's Draw Phase", [effect("Once per turn, during your opponent's Draw Phase, before their normal draw: Look at the top card of your opponent's Deck, and if you do, place that card on either the top or bottom of their Deck.", [theirTop('ends')], { trigger: 'phase', phase: 'draw', turn: 'theirs', ...once() })]),
  'Senri Eye': { effects: [spell("Once per turn, during each of your Standby Phases: You can pay 100 Life Points to look at 1 card on the top of your opponent's Deck and return it to its original position.", [lp('me', -100, { cost: true }), theirTop('look')], { trigger: 'phase', phase: 'standby', turn: 'mine', whileUp: true, ...once() })] },
  'Ancient Telescope': { effects: [spell("See the top 5 cards of your opponent's Deck. Return the cards to the Deck in the same order.", [theirTop('look')])] },
  'Peeking Goblin': { effects: [spell('Your opponent reveals the top 3 cards of their Deck. Choose one to place on the bottom of the Deck and place the other two on top of the Deck in any order.', [theirTop('order')])] },
  'Mental Seeker': { effects: [effect("When this removed from play card is Special Summoned, reveal the top 3 cards of your opponent's Deck. Choose 1 of those cards and remove it from play. Then, shuffle the others into the Deck.", [theirTop('banish')], { trigger: 'summoned', how: 'special', summonedFromBanished: true })] },
  Conscription: { effects: [spell("Excavate the top card of your opponent's Deck, and if it is a monster that can be Normal Summoned/Set, Special Summon it to your field. Otherwise, add that card to your opponent's hand.", [theirTop('conscript')])] },
  'Dark Designator': { effects: [spell("Declare 1 Monster Card name. If the declared card is in your opponent's Deck, add 1 of that card to your opponent's hand.", [theirTop('name')])] },
  'D.D. Designator': { effects: [spell("Declare 1 card name. Look at your opponent's hand, and if they have the declared card in their hand, remove that 1 card from play. If they do not, remove 1 random card in your hand from play.", [{ do: 'declareName', otherwise: 'banish', say: "Declare a card name: it is banished from your opponent's hand, or 1 random card of yours is" }])] },
  'Poison Chain': { effects: [spell('During the End Phase of your turn, if you did not attack, you can make your opponent send cards equal to the number of face-up "Iron Chain" monsters you control from the top of their Deck to the Graveyard.', [
    { do: 'millTheirs', n: 1, per: { filter: { ...UP, named: 'Iron Chain' }, places: [{ zone: 'monsters', side: 'mine' }], text: '"Iron Chain" monster you control' } }], { trigger: 'phase', phase: 'end', turn: 'mine', whileUp: true, noAttacksNow: true, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Iron Chain' } }], ...once() })] },

  // ---- beside "instead of your normal draw" (normal-draw.js) ----
  'Meteor Flare': { effects: [spell('Activate by sending 2 cards from your hand to the Graveyard while your opponent has more than 3000 Life Points. Inflict 2000 damage to your opponent.', [
    move(pick('hand', 'mine', { kind: 'card' }, { n: 2 }), GY, { cost: true }), lp('opponent', -2000)], { boardNeeds: [{ theirLpMin: 3001 }] })] },
  'Sylvan Waterslide': some(["Each time an opponent's monster declares a direct attack", 'Otherwise, place it on the bottom'], [spell("Each time an opponent's monster declares a direct attack: You can excavate the top card of your Deck; a Plant monster goes to the Graveyard, anything else to the bottom of your Deck.", [
    { do: 'excavateTop', n: 1, filter: { ...M, race: 'Plant' }, takeAll: true, to: GY, rest: 'bottom', say: 'Excavate the top card of your Deck: a Plant monster goes to the graveyard, anything else to the bottom of your Deck' }], { whenText: "when your opponent's monster declares a direct attack" })]),

  // ---- "when the equipped monster is ... and this card is sent to the Graveyard" ----
  'Sword of Kusanagi': { effects: [lost('When the equipped monster you control is returned to the hand and this card is sent to the Graveyard, return this card to your hand.', [back], inHand('returned to the hand'))] },
  'Sword of Dark Rites': some('When the equipped monster is Tributed', [lost('When the equipped monster is Tributed and this card is sent to the Graveyard, return this card to your hand.', [back], 'when the equipped monster is Tributed and this card is sent to the Graveyard')]),
  'Spirit Burner': some(['Once per turn, you can change the battle position', 'When the equipped monster is returned from the field'], [
    spell('Once per turn, you can change the battle position of the equipped monster to Defense Position.', [{ do: 'position', pick: equipped, to: 'defense' }], { ...once(), timing: { turn: 'mine', phases: ['main1', 'main2'] } }),
    lost('When the equipped monster is returned from the field to the hand and this card is sent to the Graveyard, inflict 600 damage to your opponent.', [lp('opponent', -600)], 'when the equipped monster is returned from the field to the hand and this card is sent to the Graveyard')]),
  "Gladiator Beast's Battle Halberd": { effects: [
    spell('When it attacks, destroy 1 Spell or Trap Card at the end of the Damage Step.', [move(pick('spelltraps', 'either', { kind: 'spelltrap' }), GY, { destroy: true })], { trigger: 'equippedBattled' }),
    lost('When the equipped monster is returned from your side of the field to the Deck and this card is sent to the Graveyard, return this card to your hand.', [back], 'when the equipped monster is returned from your side of the field to the Deck and this card is sent to the Graveyard')] },
};
