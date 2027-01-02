// Small Spells, Traps and battle effects.
import { SELF, pick, target, all, battled, move, summon, destroy, lp, effect, spell, once, hard, some, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const tribute = { cost: true, tribute: true };
const inGrave = { ...SELF, from: [GY] };
const IRON = { ...CARD, names: ["Iron Core of Koa'ki Meiru"] };
const TAMING = { boardNeeds: [{ fieldHas: { ...UP, named: 'Gladiator Beast' } }] };

export default {
  'Synchro Ejection': { effects: [spell('Select 1 face-up Synchro Monster your opponent controls and banish it. Then, your opponent draws 1 card.', [
    move(target('theirs', { frame: 'synchro' }), 'banished'), { do: 'drawTheirs', n: 1, ifDone: true }])] },
  'Tongue Twister': { effects: [effect('If this card was Tribute Summoned, when it is sent from the field to the Graveyard: Draw 2 cards and banish this card.', [
    { do: 'draw', n: 2 }, move(inGrave, 'banished')], { from: [GY], whenText: 'when this Tribute Summoned card is sent from the field to the Graveyard' })] },
  "Koa'ki Ring": { effects: [spell('Reveal 1 "Iron Core of Koa\'ki Meiru" in your hand to select 1 face-up monster on the field. Destroy that monster, and both players take 1000 damage.', [
    { do: 'choose', pick: pick('hand', 'mine', IRON), cost: true, reveal: true }, destroy(target('either')), lp('me', -1000, { ifDone: true }), lp('opponent', -1000, { ifDone: true })])] },
  "Koa'ki Meiru Shield": some('Activate only when your opponent', [spell("When your opponent's monster declares an attack, if you have 2 or more \"Iron Core of Koa'ki Meiru\" in your Graveyard: Destroy all face-up Attack Position monsters your opponent controls.", [
    destroy(all('monsters', 'theirs', { ...UP, attackPosition: true }))], { trigger: 'attackDeclared', boardNeeds: [{ pile: GY, min: 2, filter: IRON }] })]),
  'The Humble Sentry': { effects: [spell('Reveal your hand, choose 1 card, and shuffle it into the Deck.', [{ do: 'show', what: 'hand', say: 'Reveal your hand' }, move(pick('hand', 'mine', CARD), 'deck')])] },
  'Gladiator Taming': { effects: [
    spell('If a face-up "Gladiator Beast" monster is on the field: Select 1 face-up monster your opponent controls, and change its battle position.', [{ do: 'position', pick: target('theirs'), to: 'other' }], TAMING),
    spell('If a face-up "Gladiator Beast" monster is on the field: Select 1 face-up "Gladiator Beast" monster your opponent controls, and take control of it until the End Phase.', [
      move(target('theirs', { named: 'Gladiator Beast' }), 'field', { control: true, position: 'keep', untilEndPhase: true })], TAMING)] },
  'Spell Recycler': { effects: [effect("When an opponent's monster declares an attack: You can banish this card from your Graveyard, then target 1 Spell Card in your Graveyard; send the top card of your Deck to the Graveyard, and if you do, return the target to the bottom of your Deck.", [
    move(inGrave, 'banished', cost), { do: 'mill', n: 1 }, move(pick(GY, 'mine', { kind: 'spell' }, { target: true }), 'deck', { bottom: true })], { from: [GY], trigger: 'attackDeclared', boardNeeds: [{ pile: GY, min: 1, filter: { kind: 'spell' } }] })] },
  'Black Feather Beacon': some('Activate only when you take damage', [effect('When you take damage from a card effect: Special Summon 1 Level 4 or lower "Blackwing" monster from your hand.', [
    summon(pick('hand', 'mine', { ...M, named: 'Blackwing', levelMax: 4 }))], { from: ['spelltraps'], trigger: 'tookDamage', damage: 'effect', needsDamage: 'effect' })]),
  'Parallel Selection': { effects: [spell('When a Synchro Monster you control is destroyed by your opponent\'s card and sent to the Graveyard: Add 1 of your banished Spell Cards to your hand.', [
    move(pick('banished', 'mine', { kind: 'spell' }), 'hand')], { whenText: "when a Synchro Monster you control is destroyed by your opponent's card and sent to the Graveyard" })] },
  'Duck Fighter': { effects: [effect('If this card is in your hand or Graveyard: You can Tribute Tokens whose total Levels equal 3 or more; Special Summon this card.', [
    move(pick('monsters', 'mine', { ...M, frame: 'token' }, { n: MANY, upTo: true, minTotalLevel: 3 }), GY, tribute), summon({ ...SELF, from: ['hand', GY] })], { from: ['hand', GY], ...hard(), ...MAIN })] },
  'Spirit Converter': some(['When this card is sent from the field', 'Once per turn: You can target 1 Xyz Monster'], [effect('Once per turn: You can target 1 Xyz Monster you control; attach 1 face-up Level 4 LIGHT monster you control to it as an Xyz Material.', [
    { do: 'choose', pick: target('mine', { frame: 'xyz' }) }, { do: 'attach', attachToLast: true, pick: pick('monsters', 'mine', { ...UP, level: 4, attribute: 'LIGHT', notFrame: 'token' }, { notLast: true }) }], { from: ['spelltraps'], ...MAIN, ...once(0) }), 
    spell('When this card is sent from the field to the Graveyard: Target 2 Level 4 LIGHT Thunder monsters with the same name in your Graveyard; add those targets to your hand.', [
      move(pick(GY, 'mine', { ...M, level: 4, attribute: 'LIGHT', race: 'Thunder' }, { n: 2, sameName: true, target: true }), 'hand')], { from: [GY], trigger: 'graveyard', fromField: true })]),
  'Emergency Assistance': { effects: [spell('During your Main Phase 2: Special Summon 1 Level 4 monster from your Graveyard that was destroyed by a card effect and sent to the Graveyard this turn.', [
    summon(pick(GY, 'mine', { ...M, level: 4, destroyedNow: true, notAnyOf: [{ killedNow: true }] }))], { timing: { turn: 'mine', phases: ['main2'] } })] },
  'Tyler the Great Warrior': some('When this card destroys a monster as a result', [effect('When this card destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the ATK of the destroyed monster.', [
    { do: 'choose', pick: { ...battled(M), from: [GY] } }, lp('opponent', 0, { equalTo: 'atk', sign: -1, needsPick: true })], { trigger: 'battleKill' })]),
  'Vylon Alpha': some('When this card is Synchro Summoned', [effect('When this card is Synchro Summoned: You can target 1 Equip Spell Card in your Graveyard; equip that target to this card.', [
    { do: 'equipHere', pick: pick(GY, 'mine', { kind: 'spell', sub: 'Equip' }, { target: true }), say: 'Equip 1 Equip Spell from your graveyard to this card' }], { trigger: 'summoned', how: 'synchro' })]),
  'Heroic Gift': { effects: [spell("If your opponent's Life Points are 2000 or less: Make their Life Points 8000, and if you do, draw 2 cards.", [
    lp('opponent', 0, { become: 8000, say: "Your opponent's LP become 8000" }), { do: 'draw', n: 2 }], { whenText: "if your opponent's Life Points are 2000 or less" })] },
};
