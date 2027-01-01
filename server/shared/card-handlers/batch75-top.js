// Monsters Summoned with 1 Tribute, coin and Level effects, and choices measured against another card.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const sameNames = { do: 'turnLock', kind: 'name', about: 'lastName', ifDone: true, say: "You can't activate cards or effects with that name this turn" };
const flamvell = { pile: GY, min: 3, filter: { ...M, named: 'Flamvell' } };
const shaman = (text, more, extra) => effect(`If this card destroys an opponent's monster by battle while you have 3 or more "Flamvell" monsters in your Graveyard, select 1 card in your opponent's Graveyard and remove it from play. ${text}`, [
  move(pick(GY, 'theirs', CARD, { target: true }), 'banished'), ...more], { trigger: 'battleKill', noResponse: true, boardNeeds: [flamvell, extra] });

export default {
  'Vulcan the Divine': { effects: [effect('If this card is Synchro Summoned: Target 1 face-up card you control and 1 face-up card your opponent controls; return those targets to the hand, but for the rest of this turn, you cannot activate cards, or the effects of cards, with the same names.', [
    move(pick(['monsters', 'spelltraps'], 'mine', { ...CARD, faceUp: true }, { target: true }), 'hand'), sameNames,
    move(pick(['monsters', 'spelltraps'], 'theirs', { ...CARD, faceUp: true }, { target: true }), 'hand'), sameNames], { trigger: 'summoned', how: 'synchro', noResponse: true, ...hard(), boardNeeds: [{ side: 'theirs', min: 1, filter: { ...CARD, faceUp: true } }] })] },
  'Sylvan Princessprout': { effects: [
    effect('You can Tribute this card; excavate the top card of your Deck, send it to the Graveyard, then you can place 1 "sprout" monster in your Graveyard on top of your Deck.', [
      move(SELF, GY, { cost: true, tribute: true }), { do: 'mill', n: 1 }, move(pick(GY, 'mine', { ...M, named: 'sprout' }, { upTo: true }), 'deck', { top: true })], { ...hard(0), ...MAIN }),
    effect('If this card is excavated from the Deck and sent to the Graveyard by a card effect: You can declare a Level from 1 to 8; Special Summon this card from the Graveyard, and if you do, it becomes that Level.', [
      summon({ ...SELF, from: [GY] }), { do: 'level', pick: SELF, choose: 8, set: 1, say: 'It becomes the Level you declare' }], { ...hard(1), from: [GY], whenText: 'if this card is excavated from the Deck and sent to the Graveyard by a card effect' })] },
  'Lucky Punch': some(["Once per turn, when an opponent's monster declares an attack", 'If the result is 3 heads'], [spell("Once per turn, when an opponent's monster declares an attack: You can toss a coin 3 times. If the result is 3 heads, draw 3 cards, but if the result is 3 tails, destroy this card.", [
    { do: 'coin', times: 3, atLeast: 0, faces: true }, { do: 'draw', n: 3, ifRoll: [3], say: '3 heads: draw 3 cards' }, destroy({ ...SELF, from: ['spelltraps'] }, { ifRoll: [0], say: '3 tails: destroy this card' })], { ...once(0), trigger: 'attackDeclared' })]),
  'Neo Flamvell Shaman': { effects: [
    shaman('', [], { pile: GY, side: 'theirs', min: 1, filter: { kind: 'spell' } }),
    shaman('If your opponent has no Spell Cards in their Graveyard, inflict 500 damage to your opponent.', [lp('opponent', -500)], { pile: GY, side: 'theirs', none: true, filter: { kind: 'spell' } })] },
  'Tail Swipe': { effects: [spell('Target 1 Level 5 or higher Dinosaur monster you control; choose up to 2 monsters your opponent controls that have a lower Level than it, or are face-down, and return them to the hand.', [
    choose(target('mine', { race: 'Dinosaur', levelMin: 5 })), move(pick('monsters', 'theirs', M, { n: 2, upTo: true, lowerOrDown: true }), 'hand', { say: 'Return up to 2 monsters your opponent controls that are face-down or have a lower Level' })])] },
  'Jewels of the Valiant': { effects: [spell('If exactly 1 monster is banished from your Graveyard (and no other cards): You can send, from your Deck to the Graveyard, 1 monster that has a different Attribute from that banished monster.', [
    choose({ ...battled(M), from: ['banished'] }), move(pick('deck', 'mine', M, { notAttributeOfLast: true }), GY, { say: 'Send 1 monster with a different Attribute from your Deck to the graveyard' })], { ...hard(), whenText: 'if exactly 1 monster is banished from your Graveyard (and no other cards)' })] },
  'Mirror Ladybug': some(['If you control at least 1 face-up monster and have no monsters', "When this card is Special Summoned this way, this card's Level", 'If the Level of this card is higher than 12'], [effect('If you control at least 1 face-up monster and have no monsters in your Graveyard, you can Special Summon this card from your hand. Its Level becomes equal to the total Levels of all other monsters you control. If its Level is higher than 12, destroy this card.', [
    summon({ ...SELF, from: ['hand'] }), { do: 'level', pick: SELF, set: 1, sumOthers: true, say: "Its Level becomes the total Levels of your other monsters" },
    destroy(all('monsters', 'mine', { ...M, names: ['Mirror Ladybug'], levelMin: 13 }), { say: 'If its Level is higher than 12, destroy it' })], { from: ['hand'], ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: UP }, { pile: GY, none: true, filter: M }] })]),
  // ---- lasting rules (field-rules.js, stat-rules.js) with something of their own to do ----
  'Closed Forest': { effects: [effect('When this card is destroyed: Field Spell Cards cannot be activated for the rest of this turn.', [
    { do: 'turnLock', kind: 'noFieldSpells', say: "Field Spell Cards can't be activated this turn" }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, noResponse: true })] },
  'Abyss-sphere': some(['Special Summon 1 "Mermail"', 'Destroy this card during your opponent'], [spell('Special Summon 1 "Mermail" monster from your Deck. Its effects are negated. When this card leaves the field, destroy that monster. Destroy this card during your opponent\'s next End Phase after activation.', [
    summon(pick('deck', 'mine', { ...M, named: 'Mermail' }), null, { negateSummoned: true, tiedTo: 'destroy' }),
    { do: 'later', at: 'end', whose: 'theirs', nth: 1, kind: 'destroy', self: true, say: "Destroy this card during your opponent's next End Phase" }])]),
  'Guardian Dreadscythe': some(['When this card is Special Summoned: You can equip'], [effect('When this card is Special Summoned: You can equip 1 "Reaper Scythe - Dreadscythe" from your Deck to this card.', [
    { do: 'equipTo', pick: pick('deck', 'mine', { ...CARD, names: ['Reaper Scythe - Dreadscythe'] }), say: 'Equip 1 "Reaper Scythe - Dreadscythe" from your Deck to this card' }], { trigger: 'summoned', how: 'special' })]),
  'Malevolent Mech - Goku En': some(['Once per turn, during the End Phase, if this card was Summoned this way', 'This card must be the only Zombie'], [effect('Once per turn, during the End Phase, if this card was Normal Summoned without Tributing and is the only Zombie monster on the field: Send it to the GY, then take damage equal to its original ATK in the GY.', [
    move(SELF, GY), lp('me', 0, { equalTo: 'atk', original: true, sign: -1, ifDone: true, say: 'Take damage equal to its original ATK' })], { ...once(), trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { noTributes: true }, boardNeeds: [{ side: 'either', none: true, other: true, filter: { ...UP, race: 'Zombie' } }] })]),
  'Glorious Illusion': some(['Activate this card by targeting 1 "Lightsworn"'], [spell('Activate this card by targeting 1 "Lightsworn" monster in your Graveyard; Special Summon that target in face-up Attack Position. When either card leaves the field, destroy the other.', [
    summon(pick(GY, 'mine', { ...M, named: 'Lightsworn' }, { target: true }), 'attack', { bond: true })])]),
  'Infernity Avenger': some(['When a monster you control, except "Infernity Avenger"', 'In that case, the Level'], [effect('When a monster you control, except "Infernity Avenger", is destroyed by battle and sent to the Graveyard, while you have no cards in your hand: You can Special Summon this card from your Graveyard. Its Level becomes that monster\'s Level.', [
    summon({ ...SELF, from: [GY] }), choose({ ...battled(M), from: [GY] }, { ifDone: true, say: 'The destroyed monster' }), { do: 'level', pick: SELF, set: 1, levelOfLast: true, say: "Its Level becomes that monster's Level" }], {
    from: [GY], whenText: 'when a monster you control, except "Infernity Avenger", is destroyed by battle and sent to the Graveyard', boardNeeds: [{ hand: 'empty' }] })]),
  'Majestic Mech - Goryu': some(['If Summoned this way, during the End Phase'], [effect('If this card was Tribute Summoned with 1 Tribute, during the End Phase: Send it to the Graveyard.', [move(SELF, GY)], { trigger: 'phase', phase: 'end', noResponse: true, ownNeeds: { oneTributeNow: true } })]),
  'Emissary from Pandemonium': some(['If you do, it becomes Level 5'], [effect('If this card was Normal Summoned with 1 Tribute, it becomes Level 5 and its original ATK and DEF are halved.', [
    { do: 'level', pick: SELF, set: 5 }, stats('self', 0, 0, null, { set: { atk: 'halfOriginal', def: 'halfOriginal' }, say: 'Its original ATK and DEF are halved' })], { trigger: 'summoned', how: 'normal', noResponse: true, ownNeeds: { oneTributeNow: true } })]),
};
