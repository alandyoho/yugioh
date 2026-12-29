// Cards that share a mechanic (January 2027): reacting to a draw, total Levels, copying a Spell, and
// reacting to a monster that was destroyed or returned.
import { some, SELF, pick, target, move, summon, destroy, stats, lp, effect, spell, once, hard, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const FIELD = ['monsters', 'spelltraps'];
const ST = { from: ['spelltraps'] };
const gained = (side, filter = CARD, more = {}) => pick('hand', side, { ...filter, gained: true }, more);
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const draw = (n = 1, more = {}) => ({ do: 'draw', n, ...more });
const NORMAL_DRAW = 'when your opponent draws for their normal draw in their Draw Phase';
// The total Levels of the cards picked against the card chosen before.
const total = (times = 1, more = {}) => ({ n: MANY, upTo: true, totalLevel: { of: 'last', times, ...more } });

export default {
  // ---- a draw (moments.js, drew.js) ----
  'Drop Off': { effects: [spell('When your opponent draws for their normal draw in their Draw Phase: Your opponent discards 1 card they just drew.', [
    move(gained('theirs', CARD, { theirChoice: true }), 'graveyard', { discard: true, say: 'Your opponent discards 1 card they just drew' })], { whenText: NORMAL_DRAW })] },
  'Drastic Drop Off': { effects: [spell('When your opponent adds a card(s) from their Deck to their hand, including drawing: They must discard 1 of those cards.', [
    move(gained('theirs', CARD, { theirChoice: true }), 'graveyard', { discard: true, say: 'Your opponent discards 1 of the cards they just added' })], { whenText: 'when your opponent adds a card(s) from their Deck to their hand, including drawing' })] },
  'Commander of Swords': { effects: [['Discard all cards they drew.', move(gained('theirs', CARD, { all: true }), 'graveyard', { discard: true, say: 'Discard the card(s) they drew' })], ['Destroy 1 Spell/Trap Card they control.', destroy(pick('spelltraps', 'theirs', CARD))]]
    .map(([words, step]) => spell(`When your opponent draws for their normal draw in their Draw Phase: They reveal it, then if it is a Spell/Trap Card: ${words}`, [step], { whenText: `${NORMAL_DRAW}, and any is a Spell/Trap Card`, choice: 'swords' })) },
  'Veil of Darkness': { effects: [effect('During your Draw Phase, if you draw a DARK monster(s): You can reveal any number of them; send them to the GY, then you can draw 1 more card.', [
    move(gained('mine', { kind: 'monster', attribute: 'DARK' }, { n: MANY, upTo: true }), 'graveyard', { say: 'Reveal DARK monsters you just drew and send them to the graveyard' }), draw(1, { ifDone: true })], { ...ST, whenText: 'if you draw a DARK monster(s) during your Draw Phase' })] },
  'Tethys, Goddess of Light': { effects: [effect('When you draw a Fairy monster(s) (except during the Damage Step): You can reveal 1 of those monsters; draw 1 card.', [
    choose(gained('mine', { kind: 'monster', race: 'Fairy' }), { cost: true, reveal: true }), draw()], { whenText: 'when you draw a Fairy monster(s)' })] },
  "Koa'ki Meiru Speeder": some('If you draw "Iron Core of Koa\'ki Meiru" during your Draw Phase', [effect('If you draw "Iron Core of Koa\'ki Meiru" during your Draw Phase, you can reveal it to your opponent to draw 1 more card.', [
    choose(gained('mine', { names: ["Iron Core of Koa'ki Meiru"] }), { cost: true, reveal: true }), draw()], { whenText: 'if you draw "Iron Core of Koa\'ki Meiru" during your Draw Phase' })]),
  'Swiftstrike Armor': { effects: [effect('During your Draw Phase, each time you draw a "Six Samurai" Monster Card(s): You can reveal it; Special Summon it.', [
    summon(gained('mine', { kind: 'monster', named: 'Six Samurai' }))], { ...ST, whenText: 'when you draw a "Six Samurai" monster(s) during your Draw Phase' })] },
  'Magic Hand': { effects: [effect('When your opponent adds a card(s) from their Deck to their hand, except by drawing them: You can send that card(s) to the Graveyard, and if you do, inflict 800 damage to your opponent. Once while this card is face-up on the field.', [
    move(gained('theirs', CARD, { all: true }), 'graveyard', { say: 'Send the card(s) they just added to the graveyard' }), lp('opponent', -800, { ifDone: true }), { do: 'mark', self: true, set: { handUsed: true }, say: "This effect can't be used again while this card is face-up" }],
  { ownNeeds: { notMarked: 'handUsed' }, whenText: 'when your opponent adds a card(s) from their Deck to their hand, except by drawing them' })] },
  'Naturia Ragweed': { effects: [effect('When your opponent draws a card(s), except during the Draw Phase, you can send this face-up card you control to the Graveyard to draw 2 cards.', [
    move(SELF, 'graveyard', { cost: true }), draw(2)], { whenText: 'when your opponent draws a card(s), except during the Draw Phase' })] },
  // What was drawn or sent decides the rest.
  'Fragrance Storm': { effects: [spell('Target 1 Plant-Type monster on the field; destroy that target, and if you do, draw 1 card, then if that card is a Plant-Type monster, you can reveal it and draw 1 more card.', [
    destroy(target('either', { race: 'Plant' })), draw(1, { ifDone: true, show: true }), draw(1, { ifLastIs: { kind: 'monster', race: 'Plant' }, say: 'If it is a Plant monster, draw 1 more card' })])] },
  'Mystic Piper': { effects: [effect('You can Tribute this card to draw and reveal 1 card. If that card is a Level 1 monster, draw 1 more card.', [
    move(SELF, 'graveyard', { cost: true, tribute: true }), draw(1, { show: true }), draw(1, { ifLastIs: { kind: 'monster', level: 1 }, say: 'If it is a Level 1 monster, draw 1 more card' })], hard())] },
  Imairuka: { effects: [effect("If this card you control is destroyed by your opponent's card and sent to your GY: Send the top card of your Deck to the GY, then, if it is a WATER monster, draw 1 card.", [
    { do: 'mill', n: 1 }, draw(1, { ifLastIs: { kind: 'monster', attribute: 'WATER' }, say: 'If it is a WATER monster, draw 1 card' })], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, byOpponent: true })] },
  'Spellbook Organization': { effects: [spell('Look at the top 3 cards of your Deck, then return them to the top of the Deck in any order.', [{ do: 'orderTop', n: 3, say: 'Put the top 3 cards of your Deck back in any order' }])] },

  // ---- total Levels (pick.totalLevel) ----
  'The Puppet Magic of Dark Ruler': { effects: [spell('Select 1 Fiend-Type monster from your Graveyard. Remove from play monsters on your side of the field whose total Levels exactly equal its Level. Then Special Summon it.', [
    choose(pick('graveyard', 'mine', { kind: 'monster', race: 'Fiend', levelMin: 1 }, { target: true })),
    move(pick('monsters', 'mine', { kind: 'monster', levelMin: 1 }, total()), 'banished', { cost: true, say: 'Banish monsters you control whose total Levels equal its Level' }),
    summon(pick('graveyard', 'mine', M), null, { sameTarget: true, say: 'Special Summon the chosen monster' })])] },
  'Stardust Shimmer': { effects: [spell('Select 1 Dragon-Type Synchro Monster in your Graveyard. Remove from play other monsters in your Graveyard whose total Levels equal its Level and Special Summon it.', [
    choose(pick('graveyard', 'mine', { kind: 'monster', race: 'Dragon', frame: 'synchro' }, { target: true })),
    move(pick('graveyard', 'mine', { kind: 'monster', levelMin: 1 }, { ...total(), notLast: true }), 'banished', { cost: true, say: 'Banish other monsters in your graveyard whose total Levels equal its Level' }),
    summon(pick('graveyard', 'mine', M), null, { sameTarget: true, say: 'Special Summon the chosen monster' })])] },
  'Ninjitsu Art of Duplication': { effects: [spell('Tribute 1 "Ninja" monster; Special Summon any number of "Ninja" monsters from your Deck, in Attack Position or face-down Defense Position, with combined Levels up to its Level. When this card leaves the field: Destroy them.', [
    move(pick('monsters', 'mine', { ...UP, named: 'Ninja' }), 'graveyard', { cost: true, tribute: true }),
    summon(pick('deck', 'mine', { kind: 'monster', named: 'Ninja' }, total(1, { most: true })), null, { attackOrSet: true, bond: true, say: 'Special Summon "Ninja" monsters from your Deck with combined Levels up to its Level' })])] },

  // ---- another Spell's effect ----
  'Spellbook of the Master': { effects: [spell('If you control a Spellcaster-Type monster: You can reveal 1 other "Spellbook" card in your hand, then target 1 "Spellbook" Normal Spell Card in your Graveyard, except "Spellbook of the Master"; this card\'s effect becomes that target\'s effect.', [
    choose(pick('hand', 'mine', { kind: 'card', named: 'Spellbook' }, { notSelf: true }), { cost: true, reveal: true }),
    choose(pick('graveyard', 'mine', { kind: 'spell', sub: 'Normal', named: 'Spellbook', notNames: ['Spellbook of the Master'] }, { target: true })), { do: 'copyChosen', say: "This card's effect becomes that Spell's" }],
  { ...hard(), boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, race: 'Spellcaster' } }] })] },
  'Rare Metalmorph': some(['Activate this card by targeting 1 Machine-Type monster', 'When that monster leaves the field'], [spell('Activate this card by targeting 1 Machine-Type monster on the field; it gains 500 ATK. When that monster leaves the field, destroy this card.', [
    stats(target('either', { race: 'Machine' }), 500, 0, null, { tie: true })])]),

  // ---- a monster destroyed, returned, or Tributed ----
  'Verdant Sanctuary': { effects: [effect('When a face-up Insect monster is destroyed by battle or card effect and sent to the GY: Its controller can add 1 Insect monster with the same Level from their Deck to their hand.', [
    move(pick('deck', 'mine', { kind: 'monster', race: 'Insect' }, { levelOfBattled: true }), 'hand', { say: 'Add 1 Insect monster with the same Level from your Deck to your hand' })], { ...ST, trigger: 'otherDestroyed', watched: { side: 'mine', filter: { ...UP, race: 'Insect' } } })] },
  "Spirit's Invitation": some('Each time your Spirit monster returns to your hand', [effect('Each time your Spirit monster returns to your hand: Return 1 monster your opponent controls to the hand.', [move(pick('monsters', 'theirs', M), 'hand')], { ...ST, whenText: 'when your Spirit monster returns to your hand' })]),
  Criosphinx: { effects: [effect("When a monster is returned from the field to its owner's hand: Its owner sends 1 card from their hand to the Graveyard.", [move(pick('hand', 'mine', CARD), 'graveyard')], { whenText: 'when a monster is returned from the field to your hand' }),
    effect("When a monster is returned from the field to its owner's hand: Its owner sends 1 card from their hand to the Graveyard.", [move(pick('hand', 'theirs', CARD, { theirChoice: true }), 'graveyard', { say: 'Your opponent sends 1 card from their hand to the graveyard' })], { whenText: "when a monster is returned from the field to your opponent's hand" })] },
  'Skull Knight #2': { effects: [effect('If you Tribute Summon a Fiend-Type monster by Tributing this monster: Special Summon 1 "Skull Knight #2" from your Deck.', [summon(pick('deck', 'mine', { kind: 'monster', names: ['Skull Knight #2'] }))], { from: ['graveyard'], whenText: 'when a Fiend-Type monster is Tribute Summoned by Tributing this card' })] },
  'Two-Man Cell Battle': { effects: [effect("During each player's End Phase, the turn player can Special Summon 1 Level 4 Normal Monster from their hand.", [summon(pick('hand', 'mine', { kind: 'monster', frame: 'normal', level: 4 }))], { ...ST, trigger: 'phase', phase: 'end', turn: 'mine' }),
    effect("During each player's End Phase, the turn player can Special Summon 1 Level 4 Normal Monster from their hand.", [{ do: 'theirStep', step: summon(pick('hand', 'mine', { kind: 'monster', frame: 'normal', level: 4 })), say: 'Your opponent can Special Summon 1 Level 4 Normal Monster from their hand' }], { ...ST, trigger: 'phase', phase: 'end', turn: 'theirs' })] },
};
