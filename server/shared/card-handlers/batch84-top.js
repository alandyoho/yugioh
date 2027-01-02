// Counters as ATK once a card leaves, Levels matched by ATK or DEF, monsters brought back for one
// turn, and what the End Phase then takes.
import { SELF, pick, target, all, battled, move, summon, stats, lp, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const cost = { cost: true };
const choose = (p, say) => ({ do: 'choose', pick: p, ...(say ? { say } : {}) });
const atEnd = (more) => ({ do: 'later', at: 'end', thisTurn: true, ...more });

export default {
  'Man Beast of Ares': { effects: [effect('After a Chain of 2 or more Links resolves, this card gains 500 ATK.', [stats('self', 500, 0)], { whenText: 'when a Chain with 2 or more Links resolves', noResponse: true })] },
  'ESP Amplifier': { effects: [spell('All face-up Psychic-Type monsters you control gain 300 ATK for each of your banished Psychic-Type monsters. During the End Phase, banish those monsters.', [
    stats(all('monsters', 'mine', { ...UP, race: 'Psychic' }), 300, 0, null, { per: { places: [{ zone: 'banished', side: 'mine' }], filter: { ...M, race: 'Psychic' }, text: 'of your banished Psychic monsters' } }),
    atEnd({ kind: 'banish', say: 'During the End Phase, banish those monsters' })])] },
  'Evilswarm Thunderbird': { effects: [effect("During either player's turn, when a card or effect is activated: You can banish this card. During the next Standby Phase, return it to the field with 300 more ATK.", [
    move(SELF, 'banished'), { do: 'later', at: 'standby', whose: 'next', nth: 1, kind: 'toField', self: true, gain: 300, say: 'It returns during the next Standby Phase with 300 more ATK' }], { timing: { turn: null }, whenText: 'when a card or effect is activated', outsideDamage: true, ...hard(0) })] },
  'Star Light, Star Bright': { effects: [spell("Target 1 face-up monster you control; all face-up monsters you control with an ATK or DEF equal to that monster's become the same Level as that monster, until the End Phase.", [
    choose(target('mine', { levelMin: 1, notFrame: 'xyz' })),
    { do: 'level', pick: all('monsters', 'mine', { ...UP, levelMin: 1, notFrame: 'xyz' }, { likeLast: true }), levelOfLast: true, untilEndPhase: true, say: 'Your monsters with the same ATK or DEF become its Level until the End Phase' }])] },
  'Xyz Double Back': { effects: [spell("If you control no monsters: Target 1 Xyz Monster in your Graveyard that was destroyed this turn and 1 monster in your Graveyard with ATK less than or equal to its ATK; Special Summon them, but they are destroyed during the End Phase.", [
    summon(pick(GY, 'mine', { ...M, frame: 'xyz', destroyedNow: true, leftNow: true }, { target: true }), null, { endPhase: 'destroy' }),
    summon(pick(GY, 'mine', M, { target: true, paid: true, capLast: { stat: 'atk', of: 'atk' } }), null, { endPhase: 'destroy' })], { boardNeeds: [{ side: 'mine', none: true, filter: M }, { pile: 'graveyard', min: 2, filter: M }] })] },
  "Sabatiel - The Philosopher's Stone": some(['If you have a "Winged Kuriboh" monster in your GY', 'If this card is in your GY: You can banish 3 copies'], [
    spell('If you have a "Winged Kuriboh" monster in your GY: Pay half your LP; add 1 "Polymerization" Spell or "Fusion" Spell from your Deck to your hand.', [
      lp('me', 'half', cost), move(pick('deck', 'mine', { kind: 'spell', anyOf: [{ named: 'Polymerization' }, { named: 'Fusion' }] }), 'hand')], { boardNeeds: [{ pile: 'graveyard', min: 1, filter: { ...M, named: 'Winged Kuriboh' } }] }),
    effect('If this card is in your GY: You can banish 3 copies of "Sabatiel - The Philosopher\'s Stone" from your GY, then target 1 monster on the field; it gains ATK equal to the highest ATK on the field, until the end of this turn.', [
      move({ ...SELF, from: [GY] }, 'banished', cost), move(pick(GY, 'mine', { kind: 'spell', names: ["Sabatiel - The Philosopher's Stone"] }, { n: 2 }), 'banished', cost),
      stats(target('either'), 0, 0, 'turn', { equal: { of: 'highest', stats: ['atk'], from: ['atk'], original: false, half: false, sign: 1, set: false }, say: 'Target 1 monster: it gains ATK equal to the highest ATK on the field this turn' })],
    { from: [GY], timing: { turn: 'mine', phases: ['main1', 'main2'] }, boardNeeds: [{ pile: 'graveyard', min: 3, filter: { kind: 'spell', names: ["Sabatiel - The Philosopher's Stone"] } }] })]),
  'Armored Axon Kicker': some(["If this card destroys an opponent's monster by battle, you take damage", 'Then, you can Special Summon 1 monster from your Graveyard with ATK'], [
    effect("If this card destroys an opponent's monster by battle: You take damage equal to half the destroyed monster's ATK, then you can Special Summon 1 monster from your Graveyard with ATK up to that damage.", [
      choose({ ...battled(M), from: [GY] }), lp('me', 0, { equalTo: 'atk', half: true, sign: -1, needsPick: true }),
      summon(pick(GY, 'mine', M, { atkHalfOfLast: true }), null, { optional: true, say: 'You can Special Summon 1 monster from your graveyard with ATK up to the damage you took' })], { trigger: 'battleKill' })]),
  'The Dragon Dwelling in the Deep': { effects: [
    effect("During each player's Standby Phase: Place 1 Ocean Counter on this card.", [{ do: 'counter', n: 1, pick: SELF, say: 'Place 1 Ocean Counter on this card' }], { trigger: 'phase', phase: 'standby', turn: 'both', noResponse: true }),
    effect('When this card is removed from the field: All Fish-Type and Sea Serpent-Type monsters you control gain 200 ATK for each Ocean Counter that was on it, until the End Phase.', [
      stats(all('monsters', 'mine', { ...UP, anyOf: [{ race: 'Fish' }, { race: 'Sea Serpent' }] }), 0, 0, 'turn', { countersLeft: 200, say: 'Your Fish and Sea Serpent monsters gain 200 ATK for each Ocean Counter it had' })], { from: [GY, 'banished', 'hand'], whenText: 'when this card leaves the field' })] },
  'Sonic Boom': { effects: [spell("During your turn: Target 1 \"Mecha Phantom Beast\" monster; this turn its ATK becomes double its original ATK, it is unaffected by other Spell/Trap effects and it inflicts piercing battle damage. Other monsters can't attack this turn, and during the End Phase all Machine-Type monsters you control are destroyed.", [
    stats(target('either', { named: 'Mecha Phantom Beast' }), 0, 0, 'turn', { set: { atk: 'doubleOriginal' } }),
    { do: 'unaffected', pick: pick('monsters', 'either', UP), sameTarget: true, kinds: ['spell', 'trap'] },
    { do: 'mark', pick: pick('monsters', 'either', UP), sameTarget: true, set: { pierceTurn: 'turn' }, say: 'It inflicts piercing battle damage this turn' },
    { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' },
    atEnd({ kind: 'destroy', allRace: 'Machine', say: 'During the End Phase, destroy all Machine monsters you control' })], { timing: { turn: 'mine' } })] },
  // Its Special Summon lock is read from its text (turn-locks.js).
  'Message in a Bottle': { effects: [spell("Target 3 monsters with different Levels in your Graveyard; Special Summon all 3, but their ATK becomes 0 and their effects are negated. If you do not Xyz Summon this turn after that, you lose 4000 Life Points during the End Phase. You cannot Special Summon other monsters this turn, except by Xyz Summon.", [
    summon(pick(GY, 'mine', { ...M, levelMin: 1 }, { n: 3, target: true, differentLevels: true }), null, { zero: { atk: true }, negateSummoned: true }),
    atEnd({ kind: 'loseLp', amount: 4000, unlessXyz: true, say: 'Unless you Xyz Summon this turn, you lose 4000 LP during the End Phase' })], { boardNeeds: [{ pile: 'graveyard', min: 3, filter: { ...M, levelMin: 1 } }] })] },
  'Red-Headed Oni': { effects: [effect("When this card is Special Summoned from the Graveyard by the effect of a Zombie-Type monster: You can target 1 face-up Zombie-Type monster you control; detach 1 Xyz Material from a monster on the field, and if you do, that monster gains 1 Level and 300 ATK.", [
    choose(target('mine', { race: 'Zombie', levelMin: 1 })),
    { do: 'detach', n: 1, pick: pick('monsters', 'either', { ...UP, frame: 'xyz', hasMaterial: true }) },
    { do: 'level', pick: pick('monsters', 'mine', UP), sameTarget: true, by: 1, ifDone: true, say: "Increase that monster's Level by 1" },
    stats(pick('monsters', 'mine', UP), 300, 0, null, { sameTarget: true, ifDone: true })], { trigger: 'summoned', how: 'special', ownNeeds: { summonedByRace: 'Zombie', summonedFrom: 'graveyard' } })] },
};
