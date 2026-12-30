// The rest of cards that were partly done: Inzektor equips, Levels declared, and effects that look through a hand or the Deck.
import { SELF, pick, target, all, move, summon, destroy, lp, detach, effect, some, once, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const EQUIPPED = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false };
const BOOK = { kind: 'spell', named: 'Spellbook' };
const equipInzektor = { do: 'equipTo', pick: pick(['hand', GY], 'mine', { ...M, named: 'Inzektor' }, { notSelf: true }), say: 'Equip 1 "Inzektor" monster from your hand or graveyard to this card' };
const LIGHT_FOE = [{ min: 1, filter: { ...UP, attribute: 'LIGHT' } }];
const armor = { ...once(), ...MAIN, choice: 'armor', boardNeeds: LIGHT_FOE };
const princess = (from, to) => effect(`During a turn that the equipped monster destroyed a Level 5 or higher monster by battle: You can Tribute the equipped "${from}" and this card; Special Summon 1 "${to}" from your hand or Deck.`, [
  move({ ...EQUIPPED, filter: { ...M, names: [from] } }, GY, { ...cost, tribute: true }), move({ ...SELF, from: ['spelltraps'] }, GY, cost),
  summon(pick(['hand', 'deck'], 'mine', { ...M, names: [to] }))], { from: ['spelltraps'], timing: { turn: null }, ownNeeds: { equipped: true, hostKilled: 5, hostNamed: from } });

export default {
  'Inzektor Hopper': some(['Once per turn: You can equip 1 "Inzektor"', 'While this card is equipped to a monster: You can send', 'Other monsters cannot attack'], [
    effect('Once per turn: You can equip 1 "Inzektor" monster from your hand or Graveyard to this card.', [equipInzektor], once()),
    effect('While this card is equipped to a monster: You can send this Equip Card to the Graveyard; the monster it was equipped to can attack your opponent directly this turn. Other monsters cannot attack this turn.', [
      choose({ ...EQUIPPED, target: true }), move({ ...SELF, from: ['spelltraps'] }, GY, cost),
      { do: 'attackDirect', pick: target('either'), sameTarget: true }, { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], { from: ['spelltraps'], ...MAIN, ownNeeds: { equipped: true } })]),
  'Inzektor Firefly': some(['Once per turn: You can equip 1 "Inzektor"', 'If an "Inzektor" card equips'], [
    effect('Once per turn: You can equip 1 "Inzektor" monster from your hand or Graveyard to this card, then you can look at all Set cards your opponent controls.', [
      equipInzektor, { do: 'look', setCards: true, setMonsters: true, ifDone: true, say: 'Look at all Set cards your opponent controls' }], once())]),
  'Neo-Spacian Marine Dolphin': some(['Once per turn, you can discard 1 card', 'If you control a monster with ATK'], [
    effect("Once per turn, you can discard 1 card to look at your opponent's hand and select 1 Monster Card in it. If you control a monster with ATK greater than or equal to its ATK, destroy it and inflict 500 damage to your opponent.", [
      move(pick('hand', 'mine', CARD), GY, { ...cost, discard: true }),
      destroy(pick('hand', 'theirs', M, { look: true, atkMaxOfMine: true }), { say: "Look at your opponent's hand and destroy 1 monster in it with no more ATK than a monster you control" }), lp('opponent', -500, { ifDone: true })], { ...once(), ...MAIN, handNeeds: { theirs: 1 } })]),
  'Ally of Justice Decisive Armor': some(['Once per turn, if your opponent controls a face-up LIGHT', 'Select 1 Set card', 'Send 1 card from your hand', 'Send all cards in your hand', 'Then, inflict damage'], [
    effect('Once per turn, if your opponent controls a face-up LIGHT monster: You can destroy 1 Set card your opponent controls.', [destroy(pick(FIELD, 'theirs', { ...CARD, faceDown: true }, { target: true }))], armor),
    effect('Once per turn, if your opponent controls a face-up LIGHT monster: You can send 1 card from your hand to the Graveyard; destroy all Spell/Trap Cards your opponent controls.', [
      move(pick('hand', 'mine', CARD), GY, cost), destroy(all('spelltraps', 'theirs', CARD))], armor),
    effect("Once per turn, if your opponent controls a face-up LIGHT monster: You can send all cards in your hand to the Graveyard; look at your opponent's hand, send all LIGHT monsters in it to the Graveyard, and inflict damage to your opponent equal to their total ATK.", [
      move(all('hand', 'mine', CARD), GY, cost), move(all('hand', 'theirs', { ...M, attribute: 'LIGHT' }, { look: true }), GY, { say: "Look at your opponent's hand and send all LIGHT monsters in it to the graveyard" }),
      lp('opponent', 0, { equalTo: 'atk', original: true, sign: -1, ofAll: true, needsPick: true, ifDone: true, say: 'Your opponent takes damage equal to their total ATK' })], { ...armor, boardNeeds: [...LIGHT_FOE, { handMin: 1 }] })]),
  'World of Prophecy': some(['When this card is Special Summoned by the effect', 'When you add card'], [
    effect('When this card is Special Summoned by the effect of a Spellcaster-Type monster or a "Spellbook" Spell Card: You can target 2 "Spellbook" Spell Cards in your Graveyard; add those targets to your hand, then you can reveal 4 "Spellbook" Spell Cards with different names in your hand; destroy all other cards on the field.', [
      move(pick(GY, 'mine', BOOK, { n: 2, target: true }), 'hand'),
      choose(pick('hand', 'mine', BOOK, { n: 4, differentNames: true }), { reveal: true, optional: true, ifDone: true, say: 'Reveal 4 "Spellbook" Spells with different names in your hand' }),
      destroy(all(FIELD, 'either', CARD, { notSelf: true }), { ifDone: true, ifLastIs: BOOK, say: 'Destroy all other cards on the field' })], { whenText: 'when this card is Special Summoned by the effect of a Spellcaster-Type monster or a "Spellbook" Spell Card' })]),
  Sirenorca: some(['If you control both Fish', 'When you do', 'If you activate this effect'], [
    effect('If you control both Fish and Winged Beast-Type monsters, you can Special Summon this card from your hand. When you do: You can declare a Level from 3 to 5; the Levels of all monsters you control become the declared Level, and your monsters cannot activate their effects for the rest of this turn, except WATER monsters.', [
      summon({ ...SELF, from: ['hand'] }),
      { do: 'level', pick: all('monsters', 'mine', { ...UP, levelMin: 1, notFrame: 'xyz' }), choose: 5, chooseMin: 3, optional: true, ifDone: true, say: 'The Levels of all your monsters become a Level from 3 to 5' },
      { do: 'turnLock', kind: 'noMonsterEffects', ifDone: true, extra: { except: { attribute: 'WATER' } }, say: "Your monsters can't activate their effects this turn, except WATER monsters" }], { from: ['hand'], ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, race: 'Fish' } }, { side: 'mine', min: 1, filter: { ...UP, race: 'Winged Beast' } }] })]),
  'Vylon Disigma': some('At the start of the Damage Step', [
    effect('At the start of the Damage Step, if this card battles a monster whose Attribute is the same as a card equipped by this effect: Destroy that monster.', [
      destroy({ battled: true, from: ['monsters'], side: 'theirs', filter: UP, n: 1, all: false, upTo: false })], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: { faceUp: true, wornAttribute: true }, dsSelf: {} })]),
  'Empress of Prophecy': some('Once per turn: You can detach', [
    effect('Once per turn: You can detach 1 Xyz Material from this card; excavate the top 5 cards of your Deck, destroy monsters on the field up to the number of "Spellbook" cards excavated, then place the excavated cards on the top of the Deck in any order.', [
      detach(), { do: 'excavateTop', n: 5, tally: true, shuffle: true, filter: { ...CARD, named: 'Spellbook' }, rest: 'top', say: 'Shuffle your Deck, excavate the top 5 cards and put them back on top in any order' },
      destroy(pick('monsters', 'either', M, { n: MOVED_N, upTo: true }))], { ...once(), ...MAIN })]),
  'Trap Master': some(['FLIP', 'If the selected card is Set', 'If it is a Trap Card', 'If it is a Spell Card'], [
    effect('FLIP: Select 1 Trap Card on the field and destroy it. If the selected card is Set, reveal it; if it is a Spell Card, return it to its original position.', [
      choose(pick('spelltraps', 'either', { ...CARD, trapOrSet: 'Trap' }, { target: true }), { reveal: true }),
      destroy(pick('spelltraps', 'either', CARD), { sameTarget: true, ifLastIs: { kind: 'trap' }, say: 'If it is a Trap, destroy it' })], { trigger: 'flip', noResponse: true })]),
  'Darkness Neosphere': some('You can Special Summon this card', [
    effect("When your opponent's monster declares an attack: You can send 1 Fiend-Type monster you control and 1 Fiend-Type monster from your hand to the Graveyard; Special Summon this card from your hand.", [
      move(pick('monsters', 'mine', { ...M, race: 'Fiend' }), GY, cost), move(pick('hand', 'mine', { ...M, race: 'Fiend' }, { notSelf: true }), GY, cost), summon({ ...SELF, from: ['hand'] })], { from: ['hand'], whenText: "when an opponent's monster declares an attack", boardNeeds: [{ side: 'mine', min: 1, filter: { ...M, race: 'Fiend' } }, { handMin: 1 }] })]),
  'Xyz Remora': some(['You can Special Summon this card', 'When you do', 'Their effects are negated'], [
    effect('You can detach 2 Xyz Materials from your monsters; Special Summon this card from your hand. When you do: You can target 2 Level 4 Fish-Type monsters in your Graveyard; Special Summon them in Defense Position. Their effects are negated, and they cannot attack or change their battle positions.', [
      { do: 'detach', n: 1, from: 'field', cost: true }, { do: 'detach', n: 1, from: 'field', cost: true }, summon({ ...SELF, from: ['hand'] }),
      summon(pick(GY, 'mine', { ...M, race: 'Fish', level: 4 }, { n: 2, target: true }), 'defense', { optional: true, ifDone: true, negateSummoned: true, noAttack: true, markOnSummon: { noPosition: true, onlyXyzFor: 'WATER' } })], { from: ['hand'], ...MAIN })]),
  'Trial of the Princesses': some('During a turn that the equipped monster', [princess('White Magician Pikeru', 'Princess Pikeru'), princess('Ebon Magician Curran', 'Princess Curran')]),
};
