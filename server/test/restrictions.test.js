import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restrictionsOf, attackProblems, applyRestrictions, phaseProblem, summonProblems, locksFromUsing, canBeTargeted } from '../shared/restrictions.js';
import { applySummonTurnRule } from '../src/rules.js';
import { parseActions } from '../shared/card-actions.js';

const card = (name, desc, extra = {}) => ({ id: name.length * 7, name, desc, type: 'Effect Monster', atk: 1000, def: 1000, exists: true, ...extra });
const marshmallon = card('Marshmallon', 'FLIP: Inflict 1000 damage to the opponent who flipped this card face-up. This card cannot be destroyed by battle.', { atk: 300, def: 500 });
const spear = card('Spear Dragon', 'If this card attacks a Defense Position monster, inflict piercing battle damage. If this card attacks, it is changed to Defense Position at the end of the Battle Phase.', { atk: 1900, def: 0 });
const obelisk = card('Obelisk the Tormentor', 'Requires 3 Tributes to Normal Summon (cannot be Normal Set). This card\'s Normal Summon cannot be negated. Neither player can target this card with card effects. You can Tribute 2 monsters; destroy all monsters your opponent controls. This card cannot declare an attack the turn this effect is activated.', { atk: 4000, def: 4000 });
const toon = card('Toon Mermaid', 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand), while you control "Toon World". Cannot attack the turn it is Special Summoned.');
const vanity = card("Vanity's Fiend", 'Cannot be Special Summoned. Neither player can Special Summon monsters.');
const soul = { id: 9, name: 'Soul Charge', type: 'Spell Card', desc: 'Target any number of monsters in your GY; Special Summon them, and if you do, you lose 1000 LP for each monster Special Summoned by this effect. You cannot conduct your Battle Phase the turn you activate this card. You can only activate 1 "Soul Charge" per turn.' };
const commander = card('Archfiend Commander', 'Cannot be Normal Summoned/Set.', {});
const board = (...m) => ({ m1: [null, ...m, ...Array(5 - m.length).fill({ exists: false })], st: [] });

test('reads restrictions from card text', () => {
  assert.deepEqual(restrictionsOf(marshmallon), { indestructibleByBattle: true });
  assert.equal(restrictionsOf(spear).piercing, true);
  assert.deepEqual(restrictionsOf(obelisk), { cannotNormalSet: true, untargetable: 'both', cannotAttackAfterEffect: true });
  assert.equal(restrictionsOf(toon).cannotNormalSummon, true);
  assert.match(restrictionsOf(toon).summonedBy, /Toon World/);
  assert.equal(restrictionsOf(toon).cannotAttackTurnSummoned, true);
  assert.deepEqual(restrictionsOf(soul), { locksWhenUsed: ['noBattlePhase'] });
  // Depends on the board: left to the player.
  assert.deepEqual(restrictionsOf(card('Gem-Knight', 'While you control a Token, this card cannot be destroyed by battle or card effects.')), {});
});

test('battle results follow the monsters\' text', () => {
  const plain = { direct: false, flip: false, defending: true, attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };
  const r = applyRestrictions(plain, spear, { ...marshmallon, defensePosition: true });
  assert.equal(r.targetDestroyed, false);
  assert.equal(r.damageToDefender, 1400);
  assert.equal(r.notes.length, 2);
});

test('attack problems', () => {
  const summoned = { ...toon, summonedTurn: 3 };
  assert.deepEqual(attackProblems({ attacker: summoned, attackerIndex: 1, target: null, mine: board(summoned), theirs: board(), turn: 3 }), ["Toon Mermaid can't attack the turn it's Summoned."]);
  assert.deepEqual(attackProblems({ attacker: summoned, attackerIndex: 1, target: null, mine: board(summoned), theirs: board(), turn: 4 }), []);
  assert.equal(attackProblems({ attacker: { ...spear, noAttackTurn: 2 }, attackerIndex: 1, target: null, mine: board(spear), theirs: board(), turn: 2 }).length, 1);
});

test('locks from Soul Charge stop the Battle Phase that turn only', () => {
  const locks = locksFromUsing(soul, { by: 'yugi', turn: 5 });
  assert.match(phaseProblem('battle', { turn: 5, locks }, 'yugi'), /Soul Charge/);
  assert.equal(phaseProblem('battle', { turn: 6, locks }, 'yugi'), null);
  assert.equal(phaseProblem('battle', { turn: 5, locks }, 'kaiba'), null);
  assert.equal(phaseProblem('main2', { turn: 5, locks }, 'yugi'), null);
});

test('summon problems', () => {
  assert.equal(summonProblems(toon, { how: 'normal' }).length, 1);
  assert.equal(summonProblems(toon, { how: 'special', from: 'hand' }).length, 0);
  assert.equal(summonProblems(obelisk, { how: 'set' }).length, 1);
  assert.equal(summonProblems(obelisk, { how: 'normal' }).length, 0);
  assert.match(summonProblems(spear, { how: 'special', from: 'graveyard', boards: [board(vanity)] })[0], /Vanity's Fiend/);
  assert.equal(summonProblems(spear, { how: 'special', from: 'graveyard', boards: [board({ ...vanity, set: true })] }).length, 0);
  assert.equal(summonProblems(commander, { how: 'set' }).length, 1);
});

test('targeting', () => {
  assert.equal(canBeTargeted(obelisk, { byOwner: true }), false);
  assert.equal(canBeTargeted(spear, { byOwner: false }), true);
});

test('the server records the turn a monster is Summoned', () => {
  const before = { duel: { turn: 4 }, hostBoard: { m1: [null, { card: { exists: false } }, { ...spear }] }, guestBoard: { m1: [] } };
  const next = { duel: { turn: 4 }, hostBoard: { m1: [null, { ...toon }, { ...spear }, { ...marshmallon, set: true }] }, guestBoard: { m1: [] } };
  const out = applySummonTurnRule(before, next);
  assert.equal(out.hostBoard.m1[1].summonedTurn, 4);
  assert.equal(out.hostBoard.m1[2].summonedTurn, undefined, 'already there');
  assert.equal(out.hostBoard.m1[3].summonedTurn, undefined, 'Set, not Summoned');
});

test('"It cannot attack this turn" marks the summon step', () => {
  const c = { id: 1, name: 'Test', type: 'Spell Card', desc: 'Special Summon 1 monster from your GY. It cannot attack this turn.' };
  const steps = parseActions(c).steps;
  assert.ok(steps.some((s) => s.noAttackThisTurn), JSON.stringify(steps));
});

test('effects that target skip cards that can\'t be targeted', async () => {
  const { candidates } = await import('../shared/card-actions.js');
  const { describeRestrictions, restrictionLabels } = await import('../shared/restrictions.js');
  const shy = card('Shy Monster', 'Your opponent cannot target this card with card effects.');
  const mine = board(shy), theirs = board(obelisk, spear);
  const target = { do: 'move', pick: { from: ['monsters'], side: 'both', filter: {}, n: 1, target: true }, to: 'graveyard' };
  const names = (step) => candidates({ mine, theirs, step }).map((o) => o.card.name).sort();
  assert.deepEqual(names(target), ['Shy Monster', 'Spear Dragon'], 'Obelisk out; my own Shy Monster still in');
  assert.deepEqual(names({ ...target, pick: { ...target.pick, target: false } }), ['Obelisk the Tormentor', 'Shy Monster', 'Spear Dragon'], 'not targeting: all');
  const facedown = board({ ...obelisk, set: true });
  assert.equal(candidates({ mine: board(), theirs: facedown, step: target }).length, 1, 'face-down: its text doesn\'t apply');
  assert.ok(describeRestrictions(obelisk).includes("Card effects can't target it."));
  assert.deepEqual(restrictionLabels({ ...toon, summonedTurn: 2 }, 2), ["Can't attack"]);
  assert.deepEqual(restrictionLabels(marshmallon, 2), ['Battle-proof']);
  assert.deepEqual(restrictionLabels(obelisk, 2), ['No target']);
});
