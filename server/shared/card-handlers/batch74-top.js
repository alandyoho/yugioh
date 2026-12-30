// Deck and hand effects, equips, and Levels that change by another card's Level or a hand's size.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, once, hard, MANY, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const bujin = { ...M, race: 'Beast-Warrior', named: 'Bujin' };
const sixth = (text, p, more) => effect(text, [...(more.first || []), { do: 'level', pick: p, by: 0, byHand: true, untilEndPhase: true, say: 'Increase its Level by the number of cards in your hand' }], { ...more, first: undefined });
const reach = (n, steps, exactly) => effect(`When this card is Normal or Special Summoned: You can activate this effect; apply as many effects as possible, based on the number of "Spellbook" Spell Cards with different names in your Graveyard (${n}${exactly ? '' : ' or more'}).`, steps, {
  trigger: 'summoned', how: 'any', choice: 'reaper', ...hard(), boardNeeds: [{ pile: GY, distinct: true, min: n, ...(exactly ? { exactly: true } : {}), filter: { kind: 'spell', named: 'Spellbook' } }] });
const reaper = [stats('self', 600, 0), move(pick('deck', 'mine', { kind: 'spell', named: 'Spellbook' }), 'hand'), summon(pick('deck', 'mine', { ...M, attribute: 'DARK', race: 'Spellcaster', levelMin: 5 }))];

export default {
  'Goblin Recon Squad': some(['If this card successfully attacks directly', 'If it is a Spell Card, send it'], [effect("If this card successfully attacks directly, you can look at 1 random card in your opponent's hand. If it is a Spell Card, send it to the Graveyard.", [
    choose(pick('hand', 'theirs', CARD, { random: true }), { reveal: true, say: "Look at 1 random card in your opponent's hand" }), move(pick('hand', 'theirs', CARD), GY, { sameTarget: true, ifLastIs: { kind: 'spell' }, say: "If it's a Spell Card, send it to the graveyard" })], { trigger: 'battleDamage', direct: true })]),
  'Chronomaly Technology': some(['Target 1 "Chronomaly" monster in your Graveyard'], [spell('Target 1 "Chronomaly" monster in your Graveyard; banish it, then look at the top 2 cards of your Deck, add 1 of them to your hand, and send the other to the Graveyard.', [
    move(pick(GY, 'mine', { ...M, named: 'Chronomaly' }, { target: true }), 'banished'), { do: 'excavateTop', n: 2, filter: CARD, to: 'hand', rest: 'graveyard', ifDone: true, say: 'Look at the top 2 cards of your Deck: 1 goes to your hand and the other to the graveyard' }], hard())]),
  'Bujinunity': some(['If you control no other cards and have at least 1 other card'], [spell('If you control no other cards and have at least 1 other card in your hand: Shuffle all Beast-Warrior-Type "Bujin" monsters from your Graveyard into the Deck (min. 1), and if you do, send your entire hand to the Graveyard (min. 1), then you can add up to 3 Beast-Warrior-Type "Bujin" monsters with different names from your Deck to your hand.', [
    move(all(GY, 'mine', bujin), 'deck'), move(all('hand', 'mine', CARD), GY, { ifDone: true }), move(pick('deck', 'mine', bujin, { n: 3, upTo: true, differentNames: true }), 'hand', { ifDone: true })], { ...hard(), boardNeeds: [{ side: 'mine', none: true, filter: CARD, other: true }, { handMin: 1 }, { pile: GY, min: 1, filter: bujin }] })]),
  'Scrap Mind Reader': some(['Once per turn, while this card is in your Graveyard during your Main Phase 2', 'Destroy that monster and Special Summon this card', 'If you do, remove this card from play'], [
    effect('Once per turn, while this card is in your Graveyard during your Main Phase 2, you can select 1 face-up "Scrap" monster you control, except "Scrap Mind Reader". Destroy that monster and Special Summon this card from the Graveyard. If you do, remove this card from play when it is removed from the field.', [
      destroy(target('mine', { named: 'Scrap', except: 'Scrap Mind Reader' })), summon({ ...SELF, from: [GY] }, null, { ifDone: true, banishOnLeave: true })], { ...once(), from: [GY], timing: { turn: 'mine', phases: ['main2'] } })]),
  'Morphtronic Vacuumen': { effects: [
    effect('While in Attack Position: Once per turn, you can send 1 Equip Card equipped to this card to the Graveyard to inflict 500 damage to your opponent.', [
      move(pick('spelltraps', 'mine', { ...CARD, equippedToSelf: true }), GY, cost), lp('opponent', -500)], { ...once(0), ...MAIN, turnNeeds: { selfAttack: true } }),
    effect('While in Defense Position: Once per turn, you can equip 1 face-up Attack Position monster your opponent controls to this card as an Equip Card.', [
      { do: 'equipTo', pick: pick('monsters', 'theirs', { ...UP, attackPosition: true }), max1: true, say: 'Equip 1 face-up Attack Position monster your opponent controls to this card' }], { ...once(1), ...MAIN, turnNeeds: { selfDefense: true } })] },
  'Reaper of Prophecy': some(['When this card is Normal or Special Summoned: You can activate this effect', '3 or more', '4 or more', '5 or more', 'This card gains 600 ATK', 'Add 1 "Spellbook" Spell Card', 'Special Summon 1 Level 5 or higher'], [
    reach(3, reaper.slice(0, 1), true), reach(4, reaper.slice(0, 2), true), reach(5, reaper, false)]),
  'Evil Blast': some(["Activate only when a monster is Special Summoned to your opponent's side", 'Equip this card to that monster', 'When a monster is Special Summoned to your'], [spell("When a monster is Special Summoned to your opponent's side of the field: Equip this card to that monster.", [
    { do: 'equipSelf', pick: pick('monsters', 'theirs', { ...UP, arrived: true }), say: 'Equip this card to that monster' }], { trigger: 'otherSummoned', watched: { side: 'theirs', how: ['special'], filter: UP } })]),
  'Noble Knight Borz': some(['During your Main Phase: You can reveal 3 "Noble Arms"', 'This card becomes DARK and its Level'], [effect('During your Main Phase: You can reveal 3 "Noble Arms" cards from your Deck, have your opponent randomly add 1 of them to your hand, and send the rest to the Graveyard.', [
    { do: 'revealPick', pick: pick('deck', 'mine', { ...CARD, named: 'Noble Arms' }, { n: 3 }), chooser: 'random', rest: 'graveyard', say: 'Reveal 3 "Noble Arms" cards from your Deck: 1 at random goes to your hand and the rest to the graveyard' }], { ...hard(), ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'spell', sub: 'Equip', named: 'Noble Arms', faceUp: true, equippedToSelf: true } }] })]),
  'Machina Cannon': some(['Must first be Special Summoned (from your hand) by sending', 'You can Special Summon this card', 'Gains 800 ATK for each monster sent'], [effect('Must first be Special Summoned (from your hand) by sending 1 or more other Machine monsters from your hand to the GY. Gains 800 ATK for each monster sent.', [
    move(pick('hand', 'mine', { ...M, race: 'Machine' }, { n: MANY, upTo: true, notSelf: true }), GY, cost), summon({ ...SELF, from: ['hand'] }, null, { keepMoved: true }), stats('self', 800, 0, null, { perMoved: true })], { from: ['hand'], ...MAIN })]),
  'Dragon Mastery': some(['Once per turn, you can select 1 face-up monster you control'], [spell('Once per turn, you can select 1 face-up monster you control, and equip it with 1 Dragon-Type "Dragunity" monster from your hand.', [
    choose(target('mine')), { do: 'equipTo', onLast: true, pick: pick('hand', 'mine', { ...M, race: 'Dragon', named: 'Dragunity' }), say: 'Equip it with 1 Dragon "Dragunity" monster from your hand' }], { ...once(1), ...MAIN })]),
  'Darkworld Shackles': some(['During each of your Standby Phases: Inflict 500 damage'], [effect('During each of your Standby Phases: Inflict 500 damage to the controller of the equipped monster.', [
    lp('opponent', -500, { ofEquipped: true, say: "The equipped monster's controller takes 500 damage" })], { from: ['spelltraps'], trigger: 'phase', phase: 'standby', turn: 'mine', noResponse: true })]),
  'Egotistical Ape': some(['This card can only be Special Summoned by sending 1 Beast', 'You can Special Summon this card', 'When this card is Special Summoned this way', 'Increase the Level of this card', 'Decrease the Level of this card'], [[1, 'increase'], [-1, 'decrease'], [0, 'keep']].map(([by, word]) => effect(`Special Summon this card by sending 1 Beast-Type monster from your hand to the Graveyard; ${word} its Level${by ? " by the sent monster's Level" : ''}.`, [
    move(pick('hand', 'mine', { ...M, race: 'Beast' }, { notSelf: true }), GY, cost), summon({ ...SELF, from: ['hand'] }, null, { keepMoved: true }),
    ...(by ? [{ do: 'level', pick: SELF, by: 0, byLevelOfLast: by, paid: true, say: `${word === 'increase' ? 'Increase' : 'Decrease'} this card's Level by the sent monster's Level` }] : [])], { from: ['hand'], ...MAIN, choice: 'ape' }))),
  'Symphonic Warrior Basses': { effects: [
    sixth('Once per turn, you can select 1 face-up "Symphonic Warrior" monster on the field. Increase its Level by the number of cards in your hand until the End Phase.', target('either', { named: 'Symphonic Warrior', levelMin: 1 }), { ...once(), ...MAIN, boardNeeds: [{ handMin: 1 }] }),
    sixth('You can remove from play this card from your Graveyard to select 1 face-up "Symphonic Warrior" monster you control, and increase its Level by the number of cards in your hand until the End Phase.', target('mine', { named: 'Symphonic Warrior', levelMin: 1 }), { first: [move({ ...SELF, from: [GY] }, 'banished', cost)], from: [GY], ...MAIN, boardNeeds: [{ handMin: 1 }] })] },
};
