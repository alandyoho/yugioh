// More Extra Deck monsters: counters, materials brought back, and copies of their fight rules.
import { SELF, pick, target, battled, move, summon, destroy, stats, lp, effect, some, once, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const GY = 'graveyard';
const cost = { cost: true };

export default {
  'Tempest Magician': some(['Once per turn, you can discard any number', 'You can remove all Spell Counters'], [
    effect('Once per turn, you can discard any number of cards; place 1 Spell Counter on a monster(s) you control for each card you discarded.', [
      move(pick('hand', 'mine', CARD, { n: MANY, upTo: true }), GY, { cost: true, discard: true }),
      { do: 'distribute', n: 'lastPicked', kind: 'Spell', pick: pick('monsters', 'mine', UP), say: 'Place 1 Spell Counter for each card discarded' }], { ...once(), ...MAIN }),
    effect('You can remove all Spell Counters on the field; inflict 500 damage to your opponent for each.', [
      { do: 'uncounter', n: 1, every: true, from: 'any', kind: 'Spell', cost: true }, lp('opponent', -500, { per: { moved: true, text: 'counter removed' } })], MAIN)]),
  "Cosmic Fortress Gol'gar": some(['Once per turn, you can select any number of face-up', 'Return those cards', 'Once per turn, you can remove 2 A-Counters'], [
    effect("Once per turn, you can target any number of face-up Spell or Trap Cards; return them to their owners' hands, and distribute that many A-Counters among monsters on the field.", [
      move(pick('spelltraps', 'either', { kind: 'spelltrap', faceUp: true }, { n: MANY, upTo: true, target: true }), 'hand'),
      { do: 'distribute', n: 'lastPicked', kind: 'A', pick: pick('monsters', 'either', UP), ifDone: true, say: 'Distribute 1 A-Counter for each card returned' }], { ...once(0), ...MAIN }),
    effect('Once per turn, you can remove 2 A-Counters from anywhere on the field; destroy 1 card your opponent controls.', [
      { do: 'uncounter', n: 2, kind: 'A', from: 'any', cost: true }, destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD, { target: true }))], { ...once(1), ...MAIN })]),
  'Jurrac Velphito': some('If this card attacks a face-down', [effect('If this card attacks a face-down Defense Position monster: You can destroy it immediately, without flipping it face-up or applying damage calculation.', [
    destroy(battled())], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe: { faceDown: true, defense: true }, dsSelf: {} })]),
  'Multiple Piece Golem': some(['At the end of the Battle Phase', 'Then, if all of the Fusion Material'], [effect('At the end of the Battle Phase, if this card attacked or was attacked: You can return it to the Extra Deck, then you can Special Summon its Fusion Materials if they are all in your Graveyard.', [
    move(SELF, 'deck'), { do: 'summonMaterials', kind: 'fusion', optional: true }], { trigger: 'phase', phase: 'battleEnd', battledThisTurn: true })]),
  // Without this the reader took "It loses 500 ATK" for this card itself.
  'Thunder Unicorn': some(['Once per turn, during your Main Phase', 'It loses 500 ATK', 'During the turn this effect is activated'], [effect("Once per turn, during your Main Phase: Target 1 face-up monster your opponent controls; it loses 500 ATK for each monster you control, until the End Phase. Only this card can attack this turn.", [
    stats(target('theirs'), -500, 0, 'turn', { per: { places: [{ zone: 'monsters', side: 'mine' }], filter: M, text: 'monster you control' } }),
    { do: 'turnLock', kind: 'onlyAttacker', about: 'self', say: 'Only this card can attack this turn' }], { ...once(), ...MAIN })]),
  'Genex Ally Axel': some(['Once per turn, you can discard 1 card', 'The ATK of that monster is doubled', 'Remove that monster', 'Banish that monster'], [effect("Once per turn, you can discard 1 card and target 1 Level 4 or lower Machine monster in your Graveyard; Special Summon it with double its ATK. It can't attack directly, and is banished during your End Phase.", [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }),
    summon(pick(GY, 'mine', { ...M, race: 'Machine', levelMax: 4 }, { target: true }), null, { noDirectAttack: true, doubleOnSummon: true }),
    { do: 'later', at: 'end', thisTurn: true, kind: 'banish', ifDone: true }], { ...once(), ...MAIN })]),
  'Turbo Cannon': some('Once per turn, you can destroy 1 face-up', [effect('Once per turn, you can destroy 1 face-up monster on the field; inflict damage to its controller equal to half its ATK.', [
    destroy(target('either')), lp('controllerOfLast', 0, { equalTo: 'atk', half: true, sign: -1, needsPick: true, ifDone: true })], { ...once(), ...MAIN })]),
};
