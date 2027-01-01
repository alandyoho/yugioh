// Cards with one sentence left to read.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, hard, once, some, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const inGrave = { ...SELF, from: [GY] };
const backNextStandby = { do: 'later', at: 'standby', whose: 'next', nth: 1, kind: 'toField', self: true, say: 'Special Summon this card during the next Standby Phase' };
const atBattleEnd = (kind, say, more = {}) => ({ do: 'later', at: 'battleEnd', thisTurn: true, kind, say, ...more });
const scrap = (name) => some('If this face-up Defense Position card is selected', [effect(`If this face-up Defense Position card is selected as an attack target: Destroy ${name} at the end of the Battle Phase.`, [
  atBattleEnd('destroy', 'Destroy this card at the end of the Battle Phase', { self: true })], { trigger: 'attackTargeted', ownNeeds: { faceUpDefense: true }, noResponse: true })]);

export default {
  'Froggy Forcefield': { effects: [spell('When a face-up "Frog" monster you control, except "Frog the Jam", is selected as an attack target: Destroy all Attack Position monsters your opponent controls.', [
    destroy(all('monsters', 'theirs', { ...M, attackPosition: true }))], { whenText: 'when a face-up "Frog" monster you control, except "Frog the Jam", is selected as an attack target' })] },
  'Firewall': some('When your opponent declares a direct attack', [effect("When your opponent declares a direct attack: You can banish 1 Pyro monster from your Graveyard; negate that attack.", [
    move(pick(GY, 'mine', { ...M, race: 'Pyro' }), 'banished', cost), { do: 'negateAttack' }], { from: ['spelltraps'], whenText: 'when your opponent declares a direct attack' })]),
  'Snow Plow Hustle Rustle': some("When your opponent's monster declares a direct attack", [effect("When your opponent's monster declares a direct attack, while you control a card(s) in your Spell & Trap Zone: You can Special Summon this card from your hand, then destroy as many cards in your Spell & Trap Zone as possible, and if you do, inflict 200 damage to your opponent for each destroyed card.", [
    summon({ ...SELF, from: ['hand'] }), destroy(all('spelltraps', 'mine', CARD)), lp('opponent', -200, { perLast: { filter: CARD }, ifDone: true, say: '200 damage for each destroyed card' })], { from: ['hand'], whenText: "when your opponent's monster declares a direct attack", boardNeeds: [{ side: 'mine', row: 'st', min: 1, filter: CARD }] })]),
  'Madolche Butlerusk': some(['When this card is Normal Summoned', 'There must be another face-up "Madolche"'], [effect('When this card is Normal Summoned, if there is another face-up "Madolche" monster on the field: You can add 1 Field Spell from your Deck to your hand.', [
    move(pick('deck', 'mine', { kind: 'spell', sub: 'Field' }), 'hand')], { trigger: 'summoned', how: 'normal', boardNeeds: [{ side: 'either', min: 1, other: true, filter: { ...UP, named: 'Madolche' } }] })]),
  'T.G. Blade Blaster': some(["Once per turn, during your opponent's turn", 'During the next Standby Phase after'], [effect("Once per turn, during your opponent's turn: You can banish 1 \"T.G.\" monster from your Graveyard; banish this face-up card, and Special Summon it during the next Standby Phase.", [
    move(pick(GY, 'mine', { ...M, named: 'T.G.' }), 'banished', cost), backNextStandby, move(SELF, 'banished')], { ...once(1), timing: { turn: 'opponent' } })]),
  'Angel of Zera': some('During the Standby Phase of the next turn', [effect('When this card is banished: Special Summon it during the Standby Phase of the next turn.', [backNextStandby], { from: ['banished'], trigger: 'banished', ...hard(), noResponse: true })]),
  'D - Shield': some('When an Attack Position "Destiny HERO"', [spell('When an Attack Position "Destiny HERO" monster you control is targeted for an attack: Change it to Defense Position and equip it with this card.', [
    { do: 'position', pick: { ...battled({ ...M, named: 'Destiny HERO' }), side: 'mine' }, to: 'defense' }, { do: 'equipSelf', pick: { ...battled({ ...M, named: 'Destiny HERO' }), side: 'mine' } }], { whenText: 'when an Attack Position "Destiny HERO" monster you control is targeted for an attack' })]),
  'Double-Edged Sword Technique': { effects: [spell("Target 2 \"Six Samurai\" monsters in your GY; Special Summon them in Attack Position. During the End Phase of this turn, destroy them, and you take damage equal to those destroyed monsters' ATK.", [
    summon(pick(GY, 'mine', { ...M, named: 'Six Samurai' }, { n: 2, target: true }), 'attack'), { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', atkDamage: true, say: 'Destroy them during the End Phase, and take damage equal to their ATK' }])] },
  'Blackwing - Calima the Haze': { effects: [effect("During your opponent's Battle Phase, if you control no monsters: You can banish this card from the Graveyard, then target 1 Synchro Monster in your Graveyard; Special Summon it, but banish it at the end of the Battle Phase.", [
    move(inGrave, 'banished', cost), summon(pick(GY, 'mine', { ...M, frame: 'synchro' }, { target: true })), atBattleEnd('banish', 'Banish it at the end of the Battle Phase')], { from: [GY], timing: { turn: 'opponent', phases: ['battle'] }, boardNeeds: [{ side: 'mine', none: true, filter: M }] })] },
  'Stealthroid': some('If this card attacks', [effect('At the end of the Battle Phase, if this card attacked and you control another "roid" monster: Destroy 1 Spell or Trap Card.', [
    destroy(pick('spelltraps', 'either', CARD))], { trigger: 'phase', phase: 'battleEnd', turn: 'mine', ownNeeds: { attackedNow: true }, boardNeeds: [{ side: 'mine', min: 1, other: true, filter: { ...UP, named: 'roid' } }] })]),
  'Scrap Goblin': scrap('this card'),
  'Scrap Soldier': scrap('this card'),
  'Survival of the Fittest': some('When that attacking monster destroys', [effect("When the equipped monster attacks and destroys an opponent's monster by battle and sends it to the Graveyard: It can make a second attack on an opponent's monster in a row.", [
    { do: 'attackTwice', pick: pick('monsters', 'either', UP, { equipped: true }), say: 'The equipped monster can attack a monster again' }], { from: ['spelltraps'], trigger: 'equippedKill', timing: { turn: 'mine', phases: ['battle'] } })]),
  'Infernal Dragon': some(['Once per turn, during the End Phase', 'Only if this card attacked this turn'], [effect('Once per turn, during the End Phase, if this card attacked this turn: Destroy this card.', [destroy(SELF)], { trigger: 'phase', phase: 'end', ownNeeds: { attackedNow: true }, noResponse: true })]),
  'Mist Archfiend': some(['Once per turn, during the End Phase', 'Only if this card was Summoned this way'], [effect('During the End Phase, if this card was Normal Summoned without Tributing: Destroy this card, and if you do, take 1000 damage.', [destroy(SELF), lp('me', -1000, { ifDone: true })], { trigger: 'phase', phase: 'end', boardNeeds: [], ownNeeds: { noTributes: true }, noResponse: true })]),
  'Sephylon, the Ultimate Timelord': some(['Once per turn: You can Special Summon', 'Its ATK becomes 4000', 'Must be Special Summoned'], [
    effect('You can Special Summon this card (from your hand) by having 10 or more monsters in your GY.', [summon({ ...SELF, from: ['hand'] })], { from: ['hand'], boardNeeds: [{ pile: GY, min: 10, filter: M }] }), effect('Once per turn: You can Special Summon 1 Level 8 or higher Fairy monster from your hand or GY, but its effects are negated, also its ATK becomes 4000.', [
    summon(pick(['hand', GY], 'mine', { ...M, race: 'Fairy', levelMin: 8 }), null, { negateSummoned: true, markOnSummon: { setStats: { turn: null, atk: 4000 } } })], once(0))]),
  'Cherry Inmato': some(['When this card is destroyed by battle', 'They cannot be used as Synchro'], [effect('When this card is destroyed by battle and sent to the Graveyard: You can Special Summon up to 2 "Inmato" monsters from your Deck. They cannot be used as Synchro Materials this turn.', [
    summon(pick('deck', 'mine', { ...M, named: 'Inmato' }, { n: 2, upTo: true }), null, { noSynchroNow: true })], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' })]),
  'Inzektor Giga-Weevil': some(['If this card is sent to the Graveyard while', 'This effect of "Inzektor Giga-Weevil"'], [effect('If this card is sent to the Graveyard while equipped to a monster: You can target 1 "Inzektor" monster in your Graveyard; Special Summon that target.', [
    summon(pick(GY, 'mine', { ...M, named: 'Inzektor' }, { target: true }))], { from: [GY], whenText: 'if this card is sent to the Graveyard while equipped to a monster', ...hard(1) })]),
  'Telekinetic Power Well': { effects: [spell('Special Summon any number of Level 2 or lower Psychic monsters from your Graveyard. You take damage equal to their total Levels x 300.', [
    summon(pick(GY, 'mine', { ...M, race: 'Psychic', levelMax: 2 }, { n: MANY, upTo: true })), lp('me', 0, { sumLevels: -300, ifDone: true, say: 'You take 300 damage x their total Levels' })])] },
};
