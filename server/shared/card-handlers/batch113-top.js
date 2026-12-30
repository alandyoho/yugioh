// Round 60: effects on both players' Decks and Extra Decks, and Fusion Monsters that bring back a material.
import { pick, summon, spell, effect, some } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const theirTop = (mode, say) => ({ do: 'theirTop', mode, say });
const listed = "Special Summon 1 monster from the Graveyard that is listed on that Fusion Monster";
const fell = (side) => ({ from: ['spelltraps'], trigger: 'otherDestroyed', watched: { filter: { ...M, frame: 'fusion' }, side, cause: 'effect' } });
const FIELD = 'When a Fusion Monster is destroyed by a card effect and sent to the Graveyard: Its owner targets 1 Fusion Material Monster in their Graveyard that is listed on that Fusion Monster; that player Special Summons that target.';

export default {
  'Success Probability 0%': some(['Send 2 random Fusion Monsters'], [
    spell("Send 2 random Fusion Monsters from your opponent's Extra Deck to the Graveyard.", [theirTop('fusions', "Send 2 random Fusion Monsters from your opponent's Extra Deck to the Graveyard")])]),
  'Tri-and-Guess': some(['If each player has an Extra Deck'], [
    spell('Declare Fusion, Synchro or Xyz; the player with more of those in their Extra Deck gains 3000 Life Points.', [theirTop('guess', 'Declare Fusion, Synchro or Xyz: whoever has more of them in their Extra Deck gains 3000 LP')])]),
  'Inferno Tempest': some(['When you take 3000 or more Battle Damage', "Remove all monsters in each player's Deck"], [
    spell("When you take 3000 or more Battle Damage from 1 attack: Banish all monsters in each player's Deck and Graveyard.", [theirTop('purge', "Banish every monster in both players' Decks and Graveyards")], { whenText: 'when you take 3000 or more battle damage from 1 attack' })]),
  'Bubble Illusion': some(['If you control a face-up "Elemental Hero Bubbleman"'], [
    spell('If you control a face-up "Elemental HERO Bubbleman": During this turn, you can activate 1 Trap Card from your hand.', [{ do: 'lockSelf', kind: 'trapFromHand', say: 'You can activate 1 Trap Card from your hand this turn' }],
      { boardNeeds: [{ side: 'mine', min: 1, filter: { ...M, faceUp: true, names: ['Elemental HERO Bubbleman'] } }] })]),
  'Centrifugal Field': some(['When a Fusion Monster is destroyed by a card effect'], [
    effect(FIELD, [summon(pick(GY, 'mine', M, { target: true, listedOnBattled: true }), undefined, { say: listed })], fell('mine')),
    effect(FIELD, [summon(pick(GY, 'theirs', M, { target: true, theirChoice: true, listedOnBattled: true }), 'attack', { toTheirs: true, say: `Your opponent can ${listed.replace(/^S/, 's')}` })], fell('theirs'))]),
};
