// Batch 81: effects at the end of a battle, and monsters taken from a graveyard for a while.
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseActions } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { mustAttack } from '../shared/forced-attacks.js';
import { watcherOf } from '../shared/moments.js';
import { PROMPTS } from '../shared/card-handlers/prompts.js';
import { readFileSync } from 'node:fs';

const steps = readFileSync(new URL('./fixtures/card-steps.jsonl', import.meta.url), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

let id = 28950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };

// What mine sees after a battle: before has the attack declared, after is the boards it left.
const afterBattle = (mine, theirs, { attacker, target, by, now = {} }) => {
  const at = { by, status: 'declared', attackerId: attacker.id, attackerUid: attacker.uid, attackerIndex: 1, targetId: target.id, targetUid: target.uid, targetIndex: 1 };
  const before = room(mine, theirs, { turnPlayer: by, phase: 'battle', pendingAttack: at });
  return findTriggers(before, { ...before, hostBoard: now.mine || mine, guestBoard: now.theirs || theirs, duel: { ...before.duel, pendingAttack: null } }, { me: 'yugi', board: 'hostBoard' });
};
const names = (list) => list.map((x) => x.card.name);

test('Equip Cards that react to a battle do so whichever monster attacked', () => {
  const foe = card('Foe', { user: 'kaiba' });
  for (const [name, attacking, attacked] of [['Ancient Gear Fist', 1, 1], ['Vylon Stella', 1, 1], ['Light Laser', 1, 1], ["Sword of Dragon's Soul", 1, 1], ['Thorn of Malice', 1, 0]]) {
    const m = card('Mine'), eq = card(name, { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: m.id, uid: m.uid } }), mine = board({ m: [m], s: [eq] }), theirs = board({ m: [foe] });
    const count = (a, t, by) => { const l = afterBattle(mine, theirs, { attacker: a, target: t, by }).filter((x) => x.card.name === name); if (l[0]) assert.equal(l[0].self.battled.side, 'theirs', name); return l.length; };
    assert.deepEqual([count(m, foe, 'yugi'), count(foe, m, 'kaiba')], [attacking, attacked], name);
  }
});
test('Three Thousand Needles and Wind-Up Juggler are offered after their battles', () => {
  const foe = card('Foe', { user: 'kaiba', atk: 1500 }), strong = card('Strong', { user: 'kaiba', atk: 2700 }), n = card('Three Thousand Needles', { atk: 1700, def: 2600, defensePosition: true }), j = card('Wind-Up Juggler', { atk: 1700 });
  const seen = (m, f, mineAttacks) => names(afterBattle(board({ m: [m] }), board({ m: [f] }), mineAttacks ? { attacker: m, target: f, by: 'yugi' } : { attacker: f, target: m, by: 'kaiba' })).includes(m.name);
  assert.deepEqual([seen(n, foe), seen({ ...n, defensePosition: false }, foe), seen(n, strong), seen(j, foe, true), seen(j, foe)], [true, false, false, true, true]);
});
test('Psi-Curse: a Psychic monster destroyed by an attack', () => {
  const foe = card('Foe', { user: 'kaiba' }), trap = card('Psi-Curse', { type: 'Trap Card', race: 'Normal', set: true, setTurn: 1 });
  const seen = (race) => { const m = card('Lost', { race }); return names(afterBattle(board({ m: [m], s: [trap] }), board({ m: [foe] }), { attacker: foe, target: m, by: 'kaiba', now: { mine: board({ s: [trap], graveyard: [{ ...m, exists: false }] }) } })).includes('Psi-Curse'); };
  assert.deepEqual([seen('Psychic'), seen('Warrior')], [true, false]);
});
test('Amazoness Willpower: its monster must attack every turn', () => {
  const step = parseActions(card('Amazoness Willpower', { type: 'Trap Card', race: 'Continuous' })).effects[0].steps[0];
  assert.deepEqual([4, 6].map((turn) => !!mustAttack(card('A', step.markOnSummon), { mine: board(), theirs: board(), turn })), [true, true]);
});

// PROMPTS (card-handlers/prompts.js): effects that wait for a moment are offered at it.
test('Every entry of PROMPTS finds its effect and gives it a moment the app watches', () => {
  const lib = new Map(steps.map((x) => [x.name, x]));
  for (const [name, [re, add]] of Object.entries(PROMPTS)) {
    const e = (lib.get(name) || { effects: [] }).effects.filter((x) => x.trigger === add.trigger && !!x.whenText === !!add.whenText);
    assert.ok(e.length, name);
    if (add.whenText) assert.ok(watcherOf(add.whenText), `${name}: ${add.whenText}`);
    assert.ok(re instanceof RegExp);
  }
});
test('Red Dragon Archfiend: only after attacking a Defense Position monster', () => {
  const r = card('Red Dragon Archfiend', { desc: 'After damage calculation, if this card attacks a Defense Position monster your opponent controls: Destroy all Defense Position monsters your opponent controls.' }), foe = card('Foe', { user: 'kaiba' });
  const seen = (f, mineAttacks = true) => names(afterBattle(board({ m: [r] }), board({ m: [f] }), mineAttacks ? { attacker: r, target: f, by: 'yugi' } : { attacker: f, target: r, by: 'kaiba' })).includes(r.name);
  assert.deepEqual([seen({ ...foe, defensePosition: true }), seen(foe), seen({ ...foe, defensePosition: true }, false)], [true, false, false]);
});
test('Fire Princess, Coffin Seller, Blood Mefist and Gearfried the Swordmaster see their moments', () => {
  const see = (c, before, after) => names(findTriggers(room(...before), room(...after), { me: 'yugi', board: 'hostBoard' })).includes(c.name);
  const p = card('Fire Princess', { desc: 'Each time you gain LP: Inflict 500 damage to your opponent.' }), mine = board({ m: [p] });
  assert.deepEqual([9000, 7000].map((lifePoints) => see(p, [mine, board()], [{ ...mine, lifePoints }, board()])), [true, false]);
  const s = card('Coffin Seller', { type: 'Trap Card', race: 'Continuous', desc: "Each time a monster(s) is sent to your opponent's GY: Inflict 300 damage to your opponent." }), f = card('Foe', { user: 'kaiba' }), b = board({ s: [s] });
  assert.deepEqual([see(s, [b, board({ m: [f] })], [b, board({ graveyard: [{ ...f, exists: false }] })]), see(s, [b, board({ m: [f] })], [b, board({ banishedZone: [{ ...f, exists: false }] })])], [true, false]);
  const bm = card('Blood Mefist', { desc: 'Each time your opponent Sets a Spell or Trap Card(s): Inflict 300 damage to your opponent.' }), trap = card('Trap', { type: 'Trap Card', user: 'kaiba', set: true, setTurn: 3 }), m = board({ m: [bm] });
  assert.deepEqual([see(bm, [m, board()], [m, board({ s: [trap] })]), see(bm, [m, board({ s: [trap] })], [m, board({ s: [trap] })])], [true, false]);
  const g = card('Gearfried the Swordmaster', { desc: 'Each time an Equip Card(s) is equipped to this card: Target 1 monster your opponent controls; destroy that target.' }), other = card('Other'), eq = (to, index) => card('Axe', { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index, id: to.id, uid: to.uid } });
  const q = (e) => see(g, [board({ m: [g, other] }), board({ m: [f] })], [board({ m: [g, other], s: [e] }), board({ m: [f] })]);
  assert.deepEqual([q(eq(g, 1)), q(eq(other, 2))], [true, false]);
});
