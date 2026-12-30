// Round 57: Traps and Spells that hold monsters in place, and a few that swap one monster for another.
import { pick, target, move, summon, spell, effect, some, MANY, MOVED_N } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const choose = (p, say) => ({ do: 'choose', pick: p, say });
const mark = (p, set, say, more = {}) => ({ do: 'mark', pick: p, set, say, ...more });

const standing = { ...UP, frame: 'effect', defensePosition: false };
const standOff = (side, whose) => [
  { do: 'negate', pick: target(side, standing), say: `Target 1 face-up Attack Position Effect Monster ${whose}: negate its effects` },
  mark(pick('monsters', side, standing), { standoff: true, chainedNoAttack: 'Stand-Off' }, "It can't attack or change its battle position, can't be destroyed by battle and is unaffected by other card effects", { sameTarget: true, ifDone: true })];

export default {
  'Simorgh, Bird of Ancestry': some(['If you Tribute Summon this card by Tributing only WIND monsters'], [
    effect("If you Tribute Summon this card by Tributing only WIND monsters, return up to 2 cards your opponent controls to their owner's hand.", [
      move(pick(['monsters', 'spelltraps'], 'theirs', { kind: 'card' }, { n: 2, upTo: true }), 'hand')], { trigger: 'summoned', how: 'tribute', ownNeeds: { allTributed: { attribute: 'WIND' } } })]),
  'Level Down!?': some(['Select 1 face-up "LV" on the field', "Return the selected card to its owner's Deck"], [
    spell('Select 1 face-up "LV" monster on the field. Return it to its owner\'s Deck and Special Summon 1 monster from the owner\'s Graveyard to their side of the field with the same name but lower "LV".', [
      move(pick('monsters', 'either', { ...UP, named: ' LV' }, { target: true }), 'deck'),
      summon(pick(GY, 'either', { ...M, named: ' LV' }, { lvBelowLast: true }), null, { toOwnerOfLast: true, ifDone: true, say: 'Special Summon the monster with the same name but a lower LV from its owner\'s Graveyard' })])]),
  'Brainwashing Beam': some(['Select 1 monster with at least 1 A-Counter'], [
    spell("Select 1 monster with at least 1 A-Counter on your opponent's side of the field and take control of that monster.", [
      move(pick('monsters', 'theirs', { ...M, aCounter: true }, { target: true }), 'field', { control: true, position: 'keep', whileFaceUp: true })])]),
  'Stand-Off': some(['Target 1 face-up Attack Position Effect Monster on each side'], [
    spell('Target 1 face-up Attack Position Effect Monster on each side of the field; negate their effects, and they stay as they are.', [...standOff('mine', 'you control'), ...standOff('theirs', 'your opponent controls')],
      { boardNeeds: [{ side: 'mine', min: 1, filter: standing }, { side: 'theirs', min: 1, filter: standing }] })]),
  'Oh Tokenbaum!': some(['Tribute 2 or more Tokens with the same Level'], [
    spell('Tribute 2 or more Tokens with the same Level, then target monsters in your GY with that same Level, up to the number of Tokens Tributed; Special Summon them, but their effects are negated, also destroy them during the End Phase.', [
      move(pick('monsters', 'mine', { ...M, frame: 'token' }, { n: MANY, upTo: true, sameLevel: 2 }), GY, { cost: true, tribute: true, say: 'Tribute 2 or more Tokens with the same Level' }),
      summon(pick(GY, 'mine', M, { target: true, n: MOVED_N, upTo: true, sameLevelAsLast: true }), null, { negateSummoned: true, endPhase: 'destroy' })], { boardNeeds: [{ side: 'mine', min: 2, filter: { ...M, frame: 'token' } }] })]),
  'Armor Ninjitsu Art of Freezing': some(["When an opponent's monster declares an attack, if you control a \"Ninja\""], [
    spell("When an opponent's monster declares an attack, if you control a \"Ninja\" monster: Negate that attack and end the Battle Phase.", [{ do: 'negateAttack' }, { do: 'endBattle' }],
      { whenText: "when an opponent's monster declares an attack", boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ninja' } }] })]),
  'Sinister Seeds': some(['When a monster you control is destroyed by a battle in which you took damage'], [
    spell('When an Attack Position monster you control is destroyed by a battle in which you took damage: Special Summon 1 "Sinister Seed Token" (Plant/DARK/Level 1/ATK 100/DEF 100) for every 500 points of damage you took from that battle.', [
      { do: 'token', n: 1, nSeeds: true, side: 'mine', position: null, token: { name: 'Sinister Seed Token', race: 'Plant', attribute: 'DARK', level: 1, atk: 100, def: 100 }, say: 'Special Summon 1 "Sinister Seed Token" for every 500 damage you took' }],
      { whenText: 'when a monster you control is destroyed by battle and sent to your Graveyard', boardNeeds: [{ side: 'mine', pile: GY, min: 1, filter: { ...M, seedsNow: true } }] })]),
  'Grisaille Prison': some(['If you control a face-up monster that was Tribute, Ritual, or Fusion Summoned'], [
    spell("If you control a face-up monster that was Tribute, Ritual, or Fusion Summoned: Until the end of your opponent's next turn, neither player can Synchro or Xyz Summon, Synchro and Xyz Monsters cannot attack, also their effects are negated.", [
      { do: 'turnLock', kind: 'grisaille', turns: [0, 1, 'theirNext'], say: "Until the end of your opponent's next turn: no Synchro or Xyz Summons, and Synchro and Xyz Monsters can't attack and have their effects negated" }],
      { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, anyOf: [{ tributeSummoned: true }, { frame: 'ritual' }, { frame: 'fusion' }] } }] })]),
};
