// Cards sent to a graveyard this turn, hands banished for a while, and attacks on face-down monsters.
import { SELF, pick, target, all, battled, move, destroy, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const onFaceDown = { trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe: { faceDown: true, defense: true }, dsSelf: {} };
const TRI = { trigger: 'battleKill', choice: 'tri', noResponse: true };

export default {
  'Search Striker': some(['If this card attacks a face-down Defense Position monster', 'If you do, this card is changed', "This card's battle position cannot be changed"], [
    effect('If this card attacks a face-down Defense Position monster: You can destroy that monster without flipping it face-up. If you do, this card is changed to Defense Position at the end of the Battle Phase, and its battle position cannot be changed until the end of your next turn.', [
      destroy(battled()), { do: 'later', at: 'battleEnd', thisTurn: true, kind: 'defense', self: true, ifDone: true, say: 'It is changed to Defense Position at the end of the Battle Phase' },
      { do: 'mark', self: true, set: { positionLockUntil: { plus: 2 } }, ifDone: true, say: "Its battle position can't be changed until the end of your next turn" }], onFaceDown)]),
  'Ally of Justice Reverse Break': some(['If this card attacks a face-down Defense Position monster'], [
    effect('If this card attacks a face-down Defense Position monster: Destroy that monster without flipping it face-up.', [destroy(battled())], { ...onFaceDown, noResponse: true })]),
  'Delta Tri': some(['Select 1 appropriate Union monster', 'Target 1 face-up LIGHT Machine-Type monster'], [
    effect("If this card destroys an opponent's monster by battle: Equip 1 appropriate Union monster from your Graveyard to this card.", [{ do: 'equipTo', pick: pick(GY, 'mine', { ...M, sub: 'Union' }, { target: true }) }], TRI),
    effect("If this card destroys an opponent's monster by battle: Return 1 face-up LIGHT Machine-Type monster you control to the Deck, then draw 1 card.", [
      move(target('mine', { attribute: 'LIGHT', race: 'Machine' }), 'deck'), { do: 'draw', n: 1, ifDone: true }], TRI)]),
  'Phantom Hand': { effects: [spell('Once per turn, if you control a face-up "Infernity" monster: You can banish all cards in your hand, face-down, until your next Standby Phase.', [
    move(all('hand', 'mine', { kind: 'card' }), 'banished', { faceDown: true }), { do: 'later', at: 'standby', whose: 'mine', kind: 'toHand', ifDone: true, say: 'They return to your hand in your next Standby Phase' }], { ...once(), boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Infernity' } }] })] },
  'Intercept Wave': { effects: [spell('Change all Synchro Monsters on the field to Defense Position. During the End Phase, return them to the Extra Deck.', [
    { do: 'position', pick: all('monsters', 'either', { ...UP, frame: 'synchro' }), to: 'defense' }, { do: 'later', at: 'end', thisTurn: true, kind: 'toHand', allOf: { ...UP, frame: 'synchro', anySide: true }, say: 'All Synchro Monsters return to the Extra Deck during the End Phase' }], { boardNeeds: [{ fieldHas: { ...UP, frame: 'synchro' } }] })] },
  'Supernatural Regeneration': { effects: [spell('During the End Phase: Gain 1000 LP for each Psychic-Type monster sent to the Graveyard this turn.', [
    lp('me', 1000, { per: { places: [{ zone: GY, side: 'mine' }, { zone: GY, side: 'theirs' }], filter: { ...M, race: 'Psychic', leftNow: true }, text: 'Psychic monster sent to the graveyard this turn' } })], { timing: { turn: 'either', phases: ['end'] } })] },
  'Fairy Guardian': { effects: [effect("You can Tribute this face-up card; return 1 Spell Card sent to your Graveyard by your opponent's card effect this turn to the bottom of your Deck.", [
    move(SELF, GY, { cost: true, tribute: true }), move(pick(GY, 'mine', { kind: 'spell', leftByFoe: true }), 'deck', { bottom: true })])] },
  'Phonon Pulse Dragon': some(['When this card is Synchro Summoned: You can declare'], [
    effect("When this card is Synchro Summoned: You can declare a Level from 1 to 3; this card becomes that Level, also you cannot Special Summon for the rest of this turn, except Synchro Monsters.", [
      { do: 'level', pick: SELF, choose: 3, set: 1 }, { do: 'turnLock', kind: 'noSpecialSummon', extra: { except: { kind: 'monster', frame: 'synchro' } }, say: "You can't Special Summon this turn, except Synchro Monsters" }], { trigger: 'summoned', how: 'synchro' })]),
};
