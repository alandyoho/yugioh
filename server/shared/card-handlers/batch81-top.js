// Effects at the end of a battle that nothing offered before, and monsters taken from a graveyard for a while.
import { SELF, pick, target, battled, move, summon, destroy, lp, effect, spell, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const EQUIPPED = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false };
const CARD = { kind: 'card' };

export default {
  'Three Thousand Needles': { effects: [effect("At the end of the Damage Step, if this Defense Position card was attacked by a monster whose ATK is lower than this card's DEF: Destroy the attacking monster.", [destroy(battled())], { trigger: 'battled', attacked: true, defense: true, defAbove: true, survived: true })] },
  'Vylon Stella': some('At the end of the Damage Step, if the equipped monster', [spell("At the end of the Damage Step, if the equipped monster battled an opponent's monster: Destroy that opponent's monster.", [destroy(battled())], { trigger: 'equippedBattled', eitherRole: true })]),
  'Ancient Gear Fist': { effects: [spell('At the end of the Damage Step, if the equipped monster battled a monster and is still on the field: Destroy the monster it battled.', [destroy(battled())], { trigger: 'equippedBattled', eitherRole: true })] },
  'Wind-Up Juggler': { effects: [effect("After damage calculation, if this card battled an opponent's monster: You can destroy that opponent's monster. This effect can be used only once while this card is face-up on the field.", [destroy(battled())], { trigger: 'battled', survived: true, whileUp: true })] },
  "Wiseman's Chalice": { effects: [spell("If you control no monsters: Special Summon 1 monster from your opponent's Graveyard. It cannot be Tributed or used as a Synchro Material. During the End Phase of this turn, give control of it to your opponent.", [
    summon(pick(GY, 'theirs', M, { target: true }), null, { noSynchroEver: true, markOnSummon: { cannotTribute: true } }), { do: 'later', at: 'end', thisTurn: true, kind: 'give', say: 'Give control of it to your opponent during the End Phase' }], { boardNeeds: [{ side: 'mine', none: true, filter: M }] })] },
  'Psi-Curse': { effects: [spell("When a Psychic-Type monster you control is destroyed by battle with an opponent's attacking monster: Destroy that monster, and if you do, inflict damage equal to the Level of your destroyed monster x 300.", [
    destroy({ ...battled(), target: true }), { do: 'choose', pick: pick(GY, 'mine', { ...M, race: 'Psychic', killedNow: true }, { newest: true }), ifDone: true }, lp('opponent', 0, { levelTimes: -300, ifDone: true, say: 'Inflict damage equal to the Level of your destroyed monster x 300' })],
  { whenText: "when a Psychic-Type monster you control is destroyed by battle with an opponent's attacking monster" })] },
  'Bone Temple Block': { effects: [spell("Discard 1 card; Special Summon 1 Level 4 or lower monster from your opponent's Graveyard to your field, and they Special Summon 1 Level 4 or lower monster from your Graveyard to theirs. Those monsters are destroyed during the End Phase of the next turn.", [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), summon(pick(GY, 'theirs', { ...M, levelMax: 4 }), null, { endPhase: 'destroy', endPhaseTurn: 'next' }),
    { do: 'theirStep', step: summon(pick(GY, 'theirs', { ...M, levelMax: 4 }), null, { endPhase: 'destroy', endPhaseTurn: 'next' }), say: 'Your opponent Special Summons 1 Level 4 or lower monster from your Graveyard' }])] },
  'Amazoness Willpower': { effects: [spell('Select 1 "Amazoness" monster in your Graveyard; Special Summon it in Attack Position. It cannot change its battle position and must attack if able. When either leaves the field, the other is destroyed.', [
    summon(pick(GY, 'mine', { ...M, named: 'Amazoness' }, { target: true }), 'attack', { bond: true, markOnSummon: { noPosition: true, mustAttackTurn: true } })])] },
  'Adhesive Explosive': { effects: [
    effect("When an opponent's monster attacks this card in face-down Defense Position: Equip this card to the attacking monster.", [{ do: 'equipSelf', pick: battled(M) }, { do: 'negateAttack' }], { trigger: 'attackedFaceDown', noResponse: true }),
    spell("During your opponent's next Standby Phase: Destroy the monster this card is equipped to.", [destroy(EQUIPPED)], { trigger: 'phase', phase: 'standby', turn: 'theirs', noResponse: true })] },
};
