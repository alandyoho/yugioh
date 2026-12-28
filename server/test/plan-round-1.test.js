import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { applyRestrictions, restrictionsOf, rulesOf } from '../shared/restrictions.js';
import { lastingAttackProblems, ownAttackCost } from '../shared/lasting-rules.js';
import { limitsOf } from '../shared/field-rules.js';
import { skipNextDraw, skipsDraw } from '../shared/special-flips.js';
import { RESPONSES, applyModifiers } from '../shared/attack-responses.js';
import { laterEntry, applyLaterRule } from '../shared/later.js';

const board = (extra = {}) => ({ m1: [null, null, null, null, null], st: [null, null, null, null, null], hand: [], graveyard: [], banishedZone: [], ...extra });
const mon = (name, over = {}) => ({ id: name, name, type: 'Effect Monster', race: 'Warrior', atk: 1000, def: 1000, exists: true, desc: '', ...over });
const plain = (over) => ({ direct: false, attackerDestroyed: false, targetDestroyed: false, damageToDefender: 0, damageToAttacker: 0, ...over });

test('Old wordings: direct attacks, reflected damage, Barrier Statues, Dark Elf', () => {
  assert.ok(restrictionsOf(mon('Leghul', { desc: "This monster may attack your opponent's Life Points directly." })).canAttackDirectly);
  assert.ok(restrictionsOf(mon('Amazoness Swords Woman', { desc: 'Your opponent takes any battle damage you would have taken from battles involving this card instead.' })).reflectBattleDamage);
  assert.deepEqual(limitsOf({ desc: 'No monsters can be Special Summoned, except for WIND monsters.' }).map((l) => [l.kind, l.attribute]), [['summonOnly', 'WIND']]);
  assert.equal(ownAttackCost({ desc: 'This card requires a cost of 1000 of your own Life Points to attack.' }), 1000);
});

test('Time Seal: your opponent skips their next Draw Phase', () => {
  const step = parseActions({ id: 't', name: 'Time Seal', type: 'Trap Card', race: 'Normal', desc: "Skip the Draw Phase of your opponent's next turn." }).effects[0].steps[0];
  assert.deepEqual(step, { do: 'skipDraw', theirs: true });
  const duel = { turn: 3, turnPlayer: 'ann' };
  const w = skipNextDraw(duel, 'bob', 'ann');
  assert.deepEqual(w.skipDraws, [{ user: 'bob', turns: [4], by: 'ann' }]);
  assert.ok(skipsDraw({ ...duel, ...w, turn: 4 }, 'bob'));
});

test('Stone Statue of the Aztecs doubles the damage to its attacker; The Sanctuary in the Sky shields Fairies', () => {
  const statue = mon('Stone Statue of the Aztecs', { desc: 'Double any Battle Damage your opponent takes when they attack this monster.', def: 2000, defensePosition: true });
  const r = applyRestrictions(plain({ defending: true, damageToAttacker: 500 }), mon('Attacker'), statue, {});
  assert.equal(r.damageToAttacker, 1000);
  const sanctuary = { id: 's', name: 'The Sanctuary in the Sky', type: 'Spell Card', race: 'Field', exists: true, desc: 'Battle damage to the controller of a Fairy monster from a battle involving that monster becomes 0.' };
  const fairy = mon('Fairy', { race: 'Fairy' });
  const defenderBoard = board({ m1: [fairy, null, null, null, null], st: [null, null, null, null, null, sanctuary] });
  const hit = applyRestrictions(plain({ damageToDefender: 800, targetDestroyed: true }), mon('Attacker', { atk: 1800 }), fairy, { attackerBoard: board(), defenderBoard });
  assert.equal(hit.damageToDefender, 0);
});

test('Dimension Wall: the attacker takes the damage you would have taken', () => {
  assert.ok(RESPONSES['Dimension Wall']);
  const r = applyModifiers(plain({ damageToDefender: 1200 }), RESPONSES['Dimension Wall'].modifiers);
  assert.equal(r.damageToDefender, 0);
  assert.equal(r.damageToAttacker, 1200);
});

test("Twilight Rose Knight: your opponent can't attack your Plant monsters", () => {
  const rose = mon('Twilight Rose Knight', { race: 'Plant', desc: 'Monsters your opponent controls cannot target Plant monsters for attacks.' });
  const plant = mon('Plant', { race: 'Plant' });
  const other = mon('Rock', { race: 'Rock' });
  const theirs = board({ m1: [rose, plant, other, null, null] });
  assert.equal(lastingAttackProblems(mon('Attacker'), { mine: board(), theirs, target: plant }).length, 1);
  assert.equal(lastingAttackProblems(mon('Attacker'), { mine: board(), theirs, target: other }).length, 0);
});

test('Soul-Absorbing Bone Tower: only while you control another Zombie monster', () => {
  const r = rulesOf(mon('Soul-Absorbing Bone Tower', { desc: 'If you control another Zombie-Type monster, your opponent cannot target this card for attacks.' }));
  assert.deepEqual(r.conditional.map((c) => [c.kind, c.when.race]), [['cannotBeAttacked', 'Zombie']]);
});

test('Shield & Sword: original ATK and DEF switch until the end of the turn', () => {
  const p = parseActions({ id: 'ss', name: 'Shield & Sword', type: 'Spell Card', race: 'Normal', desc: 'Switch the original ATK and DEF of all face-up monsters currently on the field, until the end of this turn.' });
  assert.equal(p.left.length, 0);
  const step = p.effects[0].steps[0];
  const m = mon('Wall', { atk: 300, def: 2000 });
  const r = applyStep({ mine: board({ m1: [m, null, null, null, null] }), theirs: board(), step, picks: [{ side: 'mine', zone: 'monsters', index: 0, card: m }], me: 'ann', opponent: 'bob', turn: 2 });
  const stats = currentStats({ duel: { turn: 2, phase: 'main1' }, hostBoard: r.mine, guestBoard: board() }, 'hostBoard', 0);
  assert.deepEqual([stats.atk, stats.def], [2000, 300]);
});

test('Reload: the hand goes back and that many are drawn', () => {
  const p = parseActions({ id: 'rl', name: 'Reload', type: 'Spell Card', race: 'Quick-Play', desc: 'Add all cards in your hand to your Deck and shuffle it. Then draw the same number of cards that you added to your Deck.' });
  assert.equal(p.left.length, 0);
  assert.deepEqual(p.effects[0].steps.map((s) => s.do), ['move', 'draw']);
});

test('Later steps at the end of the Battle Phase come back when it ends', () => {
  const empty = () => ({ card: { defenseMode: false, exists: false } });
  const b = () => ({ m1: [empty(), empty(), empty(), empty(), empty()], st: [], graveyard: [], banishedZone: [], hand: [] });
  const duel = { turn: 3, turnPlayer: 'ann', phase: 'battle' };
  const entry = laterEntry(duel, { do: 'later', at: 'battleEnd', thisTurn: true, kind: 'toField' }, { me: 'ann', ids: ['g'], source: 'Test' });
  assert.equal(entry.turn, 3);
  const host = b(); host.banishedZone = [{ id: 'g', name: 'Galaxy', user: 'ann', type: 'Effect Monster' }];
  const room = (phase) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: b(), duel: { ...duel, phase, later: [entry] } });
  const after = applyLaterRule(room('battle'), room('main2'));
  assert.equal(after.duel.later.length, 0);
  assert.equal(after.hostBoard.m1[1].name, 'Galaxy');
  assert.equal(applyLaterRule(room('main1'), room('battle')).duel.later.length, 1);
});
