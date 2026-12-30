// Xyz Summons right after an effect, and effects that go with the rules added alongside them.
import { SELF, pick, target, move, summon, destroy, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const ANY = { timing: { turn: null } };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const xyzNow = (more = {}) => ({ do: 'xyzNow', ...more });
const again = { do: 'attackTwice', pick: SELF };
const fromGrave = (filter, n) => pick(GY, 'mine', { ...M, ...filter }, { n, target: true });

export default {
  // ---- "immediately after this effect resolves, Xyz Summon" ----
  'Advanced Heraldry Art': { effects: [spell('Target 2 "Heraldic Beast" monsters in your Graveyard; Special Summon both those targets. Immediately after this card resolves, Xyz Summon 1 Xyz Monster using those 2 monsters only.', [
    summon(fromGrave({ named: 'Heraldic Beast' }, 2)), xyzNow()])] },
  'Gazer Shark': { effects: [effect('You can banish this card from your Graveyard, then target 2 Level 5 WATER monsters in your Graveyard, except "Gazer Shark"; Special Summon both those monsters, but their effects are negated. Immediately after this effect resolves, Xyz Summon 1 WATER Xyz Monster using only those 2 monsters.', [
    move({ ...SELF, from: [GY] }, 'banished', { cost: true }), summon(fromGrave({ level: 5, attribute: 'WATER', except: 'Gazer Shark' }, 2), null, { negateSummoned: true }), xyzNow({ filter: { attribute: 'WATER' } })], { from: [GY], ...once(0, { hard: true }), ...MAIN })] },
  'Artifacts Unleashed': some(['Target 2 "Artifact" monsters you control; immediately after'], [spell('Target 2 "Artifact" monsters you control; immediately after this effect resolves, Xyz Summon 1 Xyz Monster using those 2 monsters only, also for the rest of this turn after this card resolves, monsters you control cannot attack, except "Artifact" monsters.', [
    choose(target('mine', { named: 'Artifact' }, { n: 2 })), { do: 'turnLock', kind: 'onlyNamedAttack', extra: { named: 'Artifact' }, say: 'Only "Artifact" monsters you control can attack this turn' }, xyzNow()])]),
  'Galaxy Tyranno': some(['When Summoned this way, you can: Immediately after'], [effect('When this card is Special Summoned this way, you can: Immediately after this effect resolves, Xyz Summon 1 "Galaxy" Xyz Monster, using only "Galaxy" monsters you control.', [
    xyzNow({ filter: { named: 'Galaxy' }, using: 'Galaxy' })], { whenText: 'when this card is Special Summoned this way' })]),

  // ---- battles ----
  'Brain Golem': some(['If this card destroys a LIGHT monster by battle'], [effect('If this card destroys a LIGHT monster by battle, it can attack once again in a row.', [again], { trigger: 'battleKill', battledAttribute: 'LIGHT', noResponse: true })]),
  'Alien Hunter': { effects: [effect('If this card destroys a monster with an A-Counter by battle, it can attack once again in a row.', [again], { trigger: 'battleKill', battledACounter: true, noResponse: true })] },
  'Worm Rakuyeh': some(['If this card attacks, it is changed to face-down'], [effect('If this card attacks, it is changed to face-down Defense Position at the end of the Battle Phase.', [
    { do: 'position', pick: SELF, to: 'set' }], { trigger: 'phase', phase: 'battleEnd', turn: 'mine', ownNeeds: { attackedNow: true }, noResponse: true })]),
  'Cross Attack': { effects: [spell('Target 2 face-up Attack Position monsters you control with the same ATK; this turn, one of them can attack your opponent directly and the other cannot attack.', [
    { do: 'attackDirect', pick: target('mine', { attackPosition: true }) }, { do: 'noAttackTurn', pick: target('mine', { attackPosition: true }, { sameAtkAsLast: true, notLast: true }), say: 'Another of your monsters with the same ATK cannot attack this turn' }],
  { timing: { turn: 'mine', phases: ['main1'] } })] },

  // ---- protection ----
  "Tuner's Barrier": { effects: [spell('Select 1 face-up Tuner monster you control. That monster cannot be destroyed by battle or by card effects, until the End Phase of the next turn.', [
    { do: 'protect', pick: pick('monsters', 'mine', { ...UP, sub: 'Tuner' }), battle: true, effects: true, untilNext: true }])] },
  'Evo-Miracle': { effects: [spell('Target 1 monster that was Special Summoned by the effect of an "Evoltile" monster; this turn, it cannot be destroyed by battle or by card effects.', [
    { do: 'protect', pick: target('either', { summonedByNamed: 'Evoltile' }), battle: true, effects: true }])] },

  // ---- the rest ----
  Wattkeeper: { effects: [spell('Select 1 Level 4 or lower "Watt" monster in your Graveyard. Special Summon that monster from the Graveyard. Destroy it during the End Phase.', [
    summon(pick(GY, 'mine', { ...M, named: 'Watt', levelMax: 4 }, { target: true }), null, { endPhase: 'destroy' })])] },
  'Resonance Device': { effects: [spell('Target 2 face-up monsters you control with the same Type and Attribute; change one of their Levels to the current Level of the other, until the End Phase.', [
    choose(target('mine', { levelMin: 1 })), { do: 'level', pick: target('mine', { levelMin: 1 }, { raceOfLast: true, attributeOfLast: true, notLast: true }), levelOfLast: true, untilEndPhase: true, say: "Change the Level of another monster of the same Type and Attribute to the first one's Level until the End Phase" }])] },
  'Overlay Eater': { effects: [effect('You can banish this card from your Graveyard; take 1 Xyz Material from a monster your opponent controls and attach it to an Xyz Monster you control as Xyz Material.', [
    move({ ...SELF, from: [GY] }, 'banished', { cost: true }), choose(pick('monsters', 'mine', { ...UP, frame: 'xyz' })), { do: 'stealMaterial', pick: pick('monsters', 'theirs', { ...UP, hasMaterial: true }) }],
  { from: [GY], boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, frame: 'xyz' } }, { side: 'theirs', min: 1, filter: { ...UP, hasMaterial: true } }], ...MAIN })] },
  'Venom Burn': { effects: [spell('Select 1 monster with a Venom Counter(s). Remove all Venom Counters from that card, and inflict 700 damage to your opponent for each Venom Counter removed.', [
    choose(pick('monsters', 'either', { ...UP, counterOf: 'Venom', countersMin: 1 })), lp('opponent', 0, { countersOfLast: -700, say: 'Inflict 700 damage for each Venom Counter on it' }),
    { do: 'clearCounters', pick: pick('monsters', 'either', { ...UP, counterOf: 'Venom', countersMin: 1 }), sameTarget: true, say: 'Remove all of its Venom Counters' }])] },
  'Worm Linx': { effects: [effect('FLIP: During each End Phase, if this card is face-up, draw 1 card.', [{ do: 'draw', n: 1 }], { trigger: 'phase', phase: 'end', turn: 'both', ownNeeds: { flipped: true } })] },
  'Radiant Jeral': { effects: [effect('When this card is sent to the Graveyard (except if destroyed by battle), gain 1000 Life Points if "The Sanctuary in the Sky" is on the field.', [lp('me', 1000)],
    { from: [GY], trigger: 'graveyard', cause: 'notBattle', boardNeeds: [{ fieldHas: { kind: 'card', faceUp: true, names: ['The Sanctuary in the Sky'] } }] })] },
  'Ally Salvo': { effects: [effect('When this card is destroyed by battle with a LIGHT monster and sent to the Graveyard, select 2 cards on the field and destroy them.', [
    destroy(pick(['monsters', 'spelltraps'], 'either', CARD, { n: 2, target: true }))], { from: [GY], trigger: 'battled', foeAttribute: 'LIGHT', lost: true })] },
  'Blazewing Butterfly': some(['You can Tribute this card, then target 1 Gemini'], [effect('You can Tribute this card, then target 1 Gemini monster in your Graveyard, except "Blazewing Butterfly"; Special Summon that target, and if you do, it becomes an Effect Monster, and gains its effect.', [
    move(SELF, GY, { cost: true, tribute: true }), summon(pick(GY, 'mine', { ...M, sub: 'Gemini', except: 'Blazewing Butterfly' }, { target: true }), null, { markOnSummon: { geminiActive: true } })], MAIN)]),
  'Gishki Emilia': some(['When this card is Normal Summoned or flipped face-up: Negate all Trap', 'You must control another face-up "Gishki" monster'], [effect('When this card is Normal Summoned or flipped face-up: Negate all Trap Card effects on the field, until the End Phase. You must control another face-up "Gishki" monster to activate and to resolve this effect.', [
    { do: 'turnLock', kind: 'trapStun', say: 'Negate all Trap effects on the field this turn' }], { whenText: 'when this card is Normal Summoned or flipped face-up', boardNeeds: [{ side: 'mine', min: 1, other: true, filter: { ...UP, named: 'Gishki' } }] })]),
};
