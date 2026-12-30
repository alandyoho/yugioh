// Round 54: cards that were one sentence short. Traps that are monsters, an Equip Spell that shields its
// monster in battle, effects that wait for the End Phase, and limits on the other player's cards.
import { SELF, pick, target, move, summon, destroy, spell, effect, some, MOVED_N } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, ST = { kind: 'spelltrap' };
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const REPTILE = { attribute: 'LIGHT', race: 'Reptile' };
const same = (n, text, steps) => spell(`If you control exactly ${n} face-up monsters with the same name, except Tokens: ${text}`, steps, { ownNeeds: { sameNames: n } });

export default {
  'Planet Pollutant Virus': some(['Tribute 1 "Alien" monster', 'Destroy all face-up monsters without A-Counters', "Until the end of your opponent's 3rd turn"], [
    spell('Tribute 1 "Alien" monster; Destroy all face-up monsters without A-Counters your opponent controls. Until the end of your opponent\'s 3rd turn, place 1 A-Counter on each monster they Summon.', [
      move(pick('monsters', 'mine', { ...M, named: 'Alien' }), GY, { cost: true, tribute: true }), destroy(pick('monsters', 'theirs', { ...UP, aCounter: false }, { all: true })),
      mark('self', { virusTurn: 'turn' }, "Until the end of your opponent's 3rd turn, each monster they Summon gets an A-Counter")])]),
  'Galaxy Zero': some(['Target 1 "Photon" or "Galaxy" monster in your Graveyard'], [
    spell('Target 1 "Photon" or "Galaxy" monster in your Graveyard; Special Summon it in face-up Attack Position and equip it with this card.', [
      summon(pick(GY, 'mine', { ...M, anyOf: [{ named: 'Photon' }, { named: 'Galaxy' }] }, { target: true }), 'attack'),
      { do: 'equipSelf', pick: pick('monsters', 'mine', UP), sameTarget: true, ifDone: true, say: 'Equip this card to it' }], { limit: { hard: true, per: 'turn', shared: 'activate', index: 0 } })]),
  'W Nebula Meteorite': some(['Change all face-down monsters on the field', 'During the End Phase this turn, change all', 'After that, you can Special Summon 1 Level 7'], [
    spell('Change all face-down monsters on the field to face-up Defense Position.', [
      { do: 'position', pick: pick('monsters', 'either', { ...M, faceDown: true }, { all: true }), to: 'defense' }, mark('self', { nebulaTurn: 'turn' }, 'The rest of its effect applies during the End Phase')]),
    effect('During the End Phase: change all face-up LIGHT Reptile-Type monsters you control to face-down Defense Position, then draw 1 card for each. After that, you can Special Summon 1 Level 7 or higher LIGHT Reptile-Type monster from your Deck.', [
      { do: 'position', pick: pick('monsters', 'mine', { ...UP, ...REPTILE }, { all: true }), to: 'set' }, { do: 'draw', n: MOVED_N, ifDone: true },
      summon(pick('deck', 'mine', { ...M, ...REPTILE, levelMin: 7 }), null, { optional: true })], { from: [GY], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { markNow: 'nebulaTurn' } })]),
  'Treaty on Uniform Nomenclature': some(['If you control 2 or more face-up monsters with the same name', 'Exactly 2: Destroy 1 Spell/Trap Card', 'Exactly 3: Destroy all Spell/Trap Cards'], [
    same(2, 'Destroy 1 Spell/Trap Card your opponent controls.', [destroy(pick('spelltraps', 'theirs', ST))]),
    same(3, 'Destroy all Spell/Trap Cards your opponent controls.', [destroy(pick('spelltraps', 'theirs', ST, { all: true }))])]),
  'Rocket Arrow Express': some(['Must be Special Summoned (from your hand) by controlling', 'Must be Special Summoned ⟨hand⟩ by controlling'], [
    effect('Special Summon this card from your hand, if you control no cards.', [summon({ ...SELF, from: ['hand'] })], { from: ['hand'], timing: { turn: 'mine', phases: ['main1', 'main2'] }, ownNeeds: { emptyField: true } })]),
  'Fire Formation - Tenken': some(['Activate only during Main Phase 1', 'When this card is activated: Target 1 Beast-Warrior'], [
    spell('Activate only during Main Phase 1. Target 1 Beast-Warrior-Type monster you control; during this phase, its effects are negated, also it is unaffected by the effects of cards other than this card.', [
      { do: 'negate', pick: target('mine', { race: 'Beast-Warrior' }), untilEndOfTurn: true, say: 'Target 1 Beast-Warrior monster you control: its effects are negated this phase' }, { do: 'unaffected', pick: target('mine', { race: 'Beast-Warrior' }), sameTarget: true, kinds: ['spell', 'trap', 'monster'], say: "It's unaffected by other cards' effects this phase" },
      mark(target('mine', { race: 'Beast-Warrior' }), { tenken: true }, 'Both last until this phase ends', { sameTarget: true })], { timing: { phases: ['main1'] }, whileUp: true })]),
  'Bujin Arasuda': some(['Once per turn, during the End Phase, if a "Bujin" card was added', 'If a "Bujin" monster in your Graveyard or face-up', 'During the End Phase, if a "Bujin" card', 'Only if a "Bujin" card was added', 'You can draw 1 card, then discard 1'], [
    effect('If a "Bujin" monster in your Graveyard or face-up on your side of the field is banished: You can Special Summon this card from your hand in face-up Defense Position.', [summon({ ...SELF, from: ['hand'] }, 'defense')],
      { from: ['hand'], whenText: 'if a "Bujin" monster in your Graveyard or face-up on your side of the field is banished' }),
    effect('Once per turn, during the End Phase, if a "Bujin" card was added from your Deck to your hand this turn, except by drawing it: You can draw 1 card, then discard 1 card.', [
      { do: 'draw', n: 1 }, move(pick('hand', 'mine', { kind: 'card' }), GY)], { trigger: 'phase', phase: 'end', turn: 'both', ownNeeds: { markNow: 'arasudaTurn' }, limit: { per: 'turn', index: 1 } })]),
  'Pumprincess the Princess of Ghosts': some(['While this card is treated as a Continuous Spell Card'], [
    spell("While this card is treated as a Continuous Spell Card by this effect, during each player's Standby Phase: Place 1 Pumpkin Counter on this card.", [{ do: 'counter', n: 1, kind: 'Pumpkin' }], { trigger: 'phase', phase: 'standby', turn: 'both', noResponse: true })]),
};
