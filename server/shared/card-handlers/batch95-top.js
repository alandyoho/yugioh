// Equips borrowed for a turn, a declared Type that is destroyed, and one monster doing all the attacking.
import { SELF, pick, all, move, summon, destroy, lp, detach, effect, spell, some, once, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const small = { ...M, frame: 'normal', levelMax: 2 };

export default {
  'Swords at Dawn': some(['Target 1 Equip Spell Card in your Graveyard', 'Destroy that Equip Spell Card'], [
    spell('Target 1 Equip Spell Card in your Graveyard and 1 appropriate monster on the field; equip the Equip Spell Card to that monster. Destroy that Equip Spell Card during the End Phase.', [
      { do: 'choose', pick: pick('monsters', 'either', UP, { target: true }) },
      { do: 'equipHere', toLast: true, pick: pick(GY, 'mine', { kind: 'spell', sub: 'Equip' }, { target: true }), say: 'Equip 1 Equip Spell in your graveyard to that monster' },
      { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', ifDone: true, say: 'Destroy that Equip Spell during the End Phase' }], { boardNeeds: [{ pile: GY, min: 1, filter: { kind: 'spell', sub: 'Equip' } }] })]),
  'Dark Catapulter': some(['During your Standby Phase, if this card is in Defense', 'You can banish a number', 'Then remove all counter'], [
    effect('During your Standby Phase, if this card is in Defense Position: Put 1 counter on this card.', [
      { do: 'counter', n: 1, pick: SELF, say: 'Put 1 counter on this card' }], { trigger: 'phase', phase: 'standby', turn: 'mine', selfDefense: true, noResponse: true }),
    effect('You can banish cards from your Graveyard equal to the number of counters on this card; destroy that many Spell or Trap Cards on the field, then remove all counters from this card.', [
      move(pick(GY, 'mine', CARD, { nCounters: true }), 'banished', cost),
      destroy(pick('spelltraps', 'either', CARD, { n: MOVED_N })),
      { do: 'clearCounters', pick: SELF, say: 'Remove all counters from this card' }], { ...MAIN, ownNeeds: { counters: 1 } })]),
  'Card of Sacrifice': some(['Draw 2 cards, if the combined ATK', 'You cannot Summon or change'], [
    spell("If the combined ATK of all your face-up Attack Position monsters (minimum 2) is less than the ATK of your opponent's face-up monster with the lowest ATK: Draw 2 cards. You cannot Summon or change battle positions this turn.", [
      { do: 'draw', n: 2 }, { do: 'turnLock', kind: 'noSummon', say: "You can't Summon this turn" },
      { do: 'turnLock', kind: 'noPositionChange', say: "You can't change battle positions this turn" }], { boardNeeds: [{ weaker: 2 }] })]),
  'Human-Wave Tactics': some(['During the End Phase of each turn', 'The Deck is then shuffled'], [
    effect('During the End Phase of each turn: Special Summon Level 2 or lower Normal Monsters from your Deck, equal to the number of your Level 2 or lower Normal Monsters destroyed by battle this turn.', [
      summon(pick('deck', 'mine', small, { killedCount: small }))], { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { killed: small } })]),
  'Sword Breaker': some(['Once per turn: You can detach', 'At the start of the Damage Step'], [
    effect('Once per turn: You can detach 1 Xyz Material from this card to declare 1 Monster Type.', [
      detach(), { do: 'declare', what: 'race', any: true }, { do: 'keepDeclared', what: 'race', also: true, say: 'This card destroys monsters of that Type it battles' }], once()),
    effect('At the start of the Damage Step, if this card battles a monster of a Type that has been declared: Destroy that monster.', [
      destroy({ battled: true, from: ['monsters'], side: 'theirs', filter: UP, n: 1, all: false, upTo: false })], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: { faceUp: true, declaredRace: true }, dsSelf: {} })]),
  'Single Purchase': some(['If you have 3 or more cards in your hand', 'If you do, you cannot'], [
    spell('If you have 3 or more other cards in your hand, and none of them are monsters: Banish your entire hand; add 1 monster from your Deck to your hand, and if you do, you cannot Normal or Special Summon monsters for the rest of this turn, except monsters with that name.', [
      move(all('hand', 'mine', CARD), 'banished'), move(pick('deck', 'mine', M), 'hand', { ifDone: true }),
      { do: 'turnLock', kind: 'onlySummonNamed', about: 'lastName', ifDone: true, say: "You can't Normal or Special Summon monsters this turn, except ones with that name" }], { boardNeeds: [{ handMin: 3 }, { hand: 'noMonsters' }] })]),
  'Diffusion Wave-Motion': some(['If your opponent controls a monster', 'It must attack', 'The effects of monsters destroyed', 'This turn, it must attack', 'Pay 1000'], [
    spell('If your opponent controls a monster: Pay 1000 LP, then target 1 Level 7 or higher Spellcaster monster you control; this turn, it must attack all monsters your opponent controls once each, and your other monsters cannot attack. The effects of monsters it destroys are negated.', [
      lp('me', -1000, cost), { do: 'choose', pick: pick('monsters', 'mine', { ...UP, race: 'Spellcaster', levelMin: 7 }, { target: true }) },
      { do: 'mark', pick: pick('monsters', 'mine', UP), sameTarget: true, set: { waveTurn: 'turn', mustAttackTurn: 'turn' }, say: "It must attack all your opponent's monsters once each this turn" },
      { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], { ...MAIN, boardNeeds: [{ side: 'theirs', min: 1, filter: M }, { side: 'mine', min: 1, filter: { ...UP, race: 'Spellcaster', levelMin: 7 } }] })]),
  'Ninjitsu Art of Super-Transformation': some(['Activate this card by targeting 1 "Ninja"', 'When this card leaves the field'], [
    spell('Activate this card by targeting 1 "Ninja" monster you control and 1 face-up monster your opponent controls; send them to the GY, then Special Summon 1 Dragon, Dinosaur, or Sea Serpent monster from your Deck whose Level is less than or equal to their combined original Levels. When this card leaves the field, banish that monster.', [
      move(pick('monsters', 'mine', { ...UP, named: 'Ninja' }, { target: true }), GY),
      move(pick('monsters', 'theirs', UP, { target: true }), GY, { ifDone: true, addPicks: true }),
      summon(pick('deck', 'mine', { ...M, levelMin: 1, anyOf: [{ race: 'Dragon' }, { race: 'Dinosaur' }, { race: 'Sea Serpent' }] }, { levelMaxSumOfLast: true }), null, { ifDone: true, tiedTo: 'banish' })], {
      boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ninja' } }, { side: 'theirs', min: 1, filter: UP }] })]),
};
