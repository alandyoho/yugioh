// Round 62: deals and guesses with the other player, cards face-up in the Deck, and hand limit discards.
import { pick, target, all, move, summon, spell, effect, some, DECLARED } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, CARD = { kind: 'card' };
const parley = (mode, say) => ({ do: 'parley', mode, say });
const theirTop = (mode, say) => ({ do: 'theirTop', mode, say });
const only = (samples, text, steps, more) => some(samples, [spell(text, steps, more)]);
const SYLVAN = { ...CARD, named: 'Sylvan' };
const onTop = { top: true };

export default {
  'Yu-Jo Friendship': only(['Offer your opponent a handshake', 'If they accept your handshake', 'If you have "Unity" in your hand'],
    "Offer your opponent a handshake. If they accept, each player's LP become half the combined LP of both players. If you show \"Unity\" in your hand, they must accept.",
    [parley('handshake', "Offer your opponent a handshake: if they accept, each player's LP become half of both players' LP together")]),
  Ante: only(['Each Player reveals 1 card', 'If one card is higher Level'],
    'Each player reveals 1 card from their hand. The card with the lower Level is sent to the Graveyard and its player takes 1000 damage (Spells and Traps are Level 0).',
    [parley('ante', 'Each player reveals 1 card from their hand; the lower Level goes to the Graveyard and its player takes 1000 damage')]),
  Question: only(['When activating this card, your opponent cannot check', 'Your opponent calls the name', 'If he/she calls it right', 'If he/she calls it wrong'],
    'Your opponent calls the name of the first monster at the bottom of your Graveyard. If they are right, it is banished; if they are wrong, it is Special Summoned to your side of the field.',
    [parley('question', 'Your opponent names the first monster at the bottom of your Graveyard: right, it is banished; wrong, it is Special Summoned')], { boardNeeds: [{ pile: GY, min: 1, filter: M }] }),
  'Chosen One': only(['Select 1 Monster Card and 2 non-Monster', 'Your opponent randomly selects', 'If it is a Monster Card, it is Special', 'If not, send all'],
    'Select 1 Monster Card and 2 non-Monster Cards from your hand; your opponent picks 1 of them at random. If it is the monster, Special Summon it and send the others to the Graveyard; if not, send all of them to the Graveyard.',
    [parley('chosen', '1 of 3 cards from your hand is picked at random: the monster is Special Summoned; the rest go to the Graveyard')]),
  'Berserker Soul': only(['When a monster you control inflicts 1500 or less', 'If a non-Monster Card is excavated'],
    'When a monster you control inflicts 1500 or less damage to your opponent by a direct attack: Discard your entire hand; excavate cards from the top of your Deck, up to 8, until you excavate a non-Monster Card: send the monsters to the Graveyard and inflict 500 damage for each.',
    [parley('soul', 'Discard your hand; excavate up to 8 cards until one is not a monster: 500 damage for each monster')], { whenText: 'when a monster you control inflicts 1500 or less battle damage to your opponent by a direct attack', oncePerTurn: true, hard: true }),
  'Monster Slots': only(['Target 1 face-up monster you control and 1 monster in your Graveyard'],
    'Target 1 face-up monster you control and 1 monster in your Graveyard with the same Level; banish that target from the Graveyard, then draw 1 card and show it; if it is a monster with that same Level, Special Summon it.', [
      { do: 'choose', saysLevel: true, pick: target('mine', { levelMin: 1 }) }, move(pick(GY, 'mine', M, { sameLevelAsLast: true, target: true }), 'banished'),
      { do: 'draw', n: 1, show: true }, summon(pick('hand', 'mine', M), null, { sameTarget: true, ifLastIs: { ...M, level: DECLARED }, say: 'If it is a monster with the same Level, Special Summon it' })]),
  'Sylvan Charity': only(['Draw 3 cards, then, if you have a "Sylvan"', 'Otherwise, reveal your entire hand'],
    'Draw 3 cards. Then, if you have a "Sylvan" card in your hand, place 2 cards from your hand, including a "Sylvan" card, on top of your Deck in any order; otherwise, place your whole hand on top of your Deck in any order.', [
      { do: 'draw', n: 3 },
      move(all('hand', 'mine', CARD), 'deck', { ...onTop, ifHandLacks: SYLVAN, say: 'With no "Sylvan" card, reveal your hand and place it all on top of your Deck' }),
      { do: 'orderTop', n: 1, ofMoved: true, ifHandLacks: CARD, say: 'Put them in any order' },
      move(pick('hand', 'mine', SYLVAN), 'deck', { ...onTop, ifHandHas: SYLVAN, say: 'Reveal 1 "Sylvan" card and place it on top of your Deck' }),
      move(pick('hand', 'mine', CARD), 'deck', { ...onTop, ifHandHas: CARD, say: 'Reveal 1 more card and place it on top of your Deck' }),
      { do: 'orderTop', n: 2, ifHandHas: CARD, say: 'Put them in any order' }]),
  'Grave Lure': only(["Turn the top card of your opponent's Deck", 'When your opponent draws the face-up card'],
    "Turn the top card of your opponent's Deck face-up, then your opponent shuffles their Deck. When they draw that face-up card, it is sent to the Graveyard.",
    [theirTop('lure', "Turn the top card of your opponent's Deck face-up and shuffle it in: it goes to the Graveyard when they draw it")]),
  "Pharaoh's Treasure": some(['Shuffle this card face-up', 'If you draw this face-up card'], [
    spell('Shuffle this card face-up into your Deck. If you draw it, it goes to the Graveyard and you add 1 card from your Graveyard to your hand.', [theirTop('bury', 'Shuffle this card face-up into your Deck')]),
    effect("If you draw this face-up card: Send it to the Graveyard, then target 1 card in your Graveyard, except this card; add that target to your hand.", [
      move(pick(GY, 'mine', { ...CARD, except: "Pharaoh's Treasure" }, { target: true }), 'hand')], { from: [GY], trigger: 'graveyard', ownNeeds: { markNow: 'treasureTurn' } })]),
  'Dark World Grimoire': some(['During your End Phase, if you discard'], [
    effect('During your End Phase, if you discard a monster to the Graveyard because of your hand size limit: You can target 1 of those monsters; Special Summon it.', [
      summon(pick(GY, 'mine', { ...M, limitNow: true }, { target: true }))], { from: ['spelltraps'], trigger: 'limitDiscard' })]),
};
