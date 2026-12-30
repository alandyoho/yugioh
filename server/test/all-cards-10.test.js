// Batches 61 and 62 and the shared rules with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRestrictions, attackProblems, attacksAllowed } from '../shared/restrictions.js';

let id = 10950;
const card = (name, more = {}) => ({ id: ++id, uid: `d${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const seen = (before, after, name) => findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const step = (name, effect, k) => parseActions(card(name)).effects[effect].steps[k];
const count = (st, mine, theirs, self = null) => withCount(st, mine, [], 0, null, { theirs, self, turn: 3 });
const up = (b, i) => { const s = b.m1[i]; return s.card || s; };

const fought = (mine, theirs, lost, extra = {}, theirExtra = {}) => {
  const before = room(board({ m: [mine], ...extra }), board({ m: [theirs], ...theirExtra }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: mine.id, attackerUid: mine.uid, attackerIndex: 1, attackerName: mine.name, status: 'accepted', targetId: theirs.id, targetUid: theirs.uid, targetIndex: 1 } });
  const after = structuredClone(before);
  delete after.duel.pendingAttack;
  for (const [side, c] of [['hostBoard', mine], ['guestBoard', theirs]]) if (lost.includes(c)) { after[side].m1[1] = gone; after[side].graveyard = [{ ...c, exists: false, geminiActive: undefined }]; }
  return [before, after];
};

const battle = (attacker, target, { attackerBoard = board({ m: [attacker] }), defenderBoard = board({ m: target ? [target] : [] }), result = {} } = {}) => applyRestrictions({ damageToDefender: 0, damageToAttacker: 0, notes: [], ...result }, attacker, target, { attackerBoard, defenderBoard, turn: 3 });

test('piercing, halved and no battle damage for one turn', () => {
  const wall = foe({ defensePosition: true, def: 1000 });
  const guard = { result: { defending: true } };
  assert.equal(battle(card('A', { atk: 1500 }), wall, guard).damageToDefender, 0);
  assert.equal(battle(card('A', { atk: 1500, pierceTurn: 3 }), wall, guard).damageToDefender, 500);
  assert.equal(battle(card('A', { atk: 1500, pierceTurn: 2 }), wall, guard).damageToDefender, 0);
  const hit = { result: { damageToDefender: 900 } };
  assert.equal(battle(card('A', { halfBattleTurn: 3 }), foe(), hit).damageToDefender, 450);
  assert.equal(battle(card('A', { halfBattleTurn: 2 }), foe(), hit).damageToDefender, 900);
  assert.equal(battle(card('A', { harmlessTurn: 3 }), foe(), hit).damageToDefender, 0);
  assert.equal(battle(foe(), card('A', { harmlessTurn: 3 }), { result: { damageToAttacker: 700 } }).damageToAttacker, 0);
});

test("Rod of the Mind's Eye and Continuous Destruction Punch change a battle", () => {
  const a = card('A', { atk: 1500 });
  const rod = card("Rod of the Mind's Eye", { type: 'Spell Card', race: 'Equip', equippedTo: { id: a.id, uid: a.uid, index: 1 } });
  assert.equal(battle(a, foe(), { attackerBoard: board({ m: [a], s: [rod] }), result: { damageToDefender: 200 } }).damageToDefender, 1000);
  assert.equal(battle(a, foe(), { attackerBoard: board({ m: [a], s: [rod] }) }).damageToDefender, 0);
  const wall = foe({ defensePosition: true, def: 2000 }), punch = card('Continuous Destruction Punch', { type: 'Spell Card', race: 'Continuous' });
  assert.equal(!!battle(a, wall, { defenderBoard: board({ m: [wall], s: [punch] }) }).attackerDestroyed, true);
  assert.equal(!!battle(a, wall).attackerDestroyed, false);
  assert.equal(!!battle(a, { ...wall, def: 1500 }, { defenderBoard: board({ m: [wall], s: [punch] }) }).attackerDestroyed, false);
});

test('paying LP takes that much ATK and DEF from the other monster', () => {
  const self = { zone: 'monsters', index: 1, battled: { side: 'theirs', zone: 'monsters', index: 1 } };
  const mine = board({ m: [card('Psychic Commander', { paidLp: 300 })] }), theirs = board({ m: [foe({ atk: 1800, def: 900 })] });
  const s = count(step('Psychic Commander', 0, 1), mine, theirs, self);
  assert.deepEqual([s.atk, s.def], [-300, -300]);
  assert.equal(step('Psychic Commander', 0, 0).most, 500);
  const trap = board({ s: [card('Bark of Dark Ruler', { type: 'Trap Card', paidLp: 1200 })] });
  assert.equal(count(step('Bark of Dark Ruler', 0, 1), trap, theirs, { ...self, zone: 'spelltraps' }).atk, -1200);
});

test('That Wacky Magic! destroys by how many Spells were banished', () => {
  const theirs = board({ m: [foe({ def: 600 }), foe({ def: 601 }), foe({ def: 0, set: true })] });
  const s = withCount(step('That Wacky Magic!', 0, 1), board(), [], 2, null, { theirs, turn: 3 });
  assert.deepEqual(candidates({ mine: board(), theirs, mainDeck: [], extraDeck: [], step: s }).map((o) => o.index), [1]);
});

test('Covering Fire cannot target the monster being attacked', () => {
  const mine = board({ m: [card('A'), card('B')] });
  const self = { zone: 'spelltraps', index: 1, battling: { side: 'mine', zone: 'monsters', index: 1 } };
  const s = count(step('Covering Fire', 0, 0), mine, board(), self);
  assert.deepEqual(candidates({ mine, theirs: board(), mainDeck: [], extraDeck: [], step: s, self }).map((o) => o.index), [2]);
});

test('Magic Hole Golem halves the chosen monster and only that one', () => {
  const mine = board({ m: [card('Magic Hole Golem'), card('A', { atk: 1500 })] });
  const [e] = parseActions(card('Magic Hole Golem')).effects;
  assert.deepEqual(e.steps.map((s) => s.do), ['choose', 'stats', 'attackDirect', 'turnLock']);
  const r = applyStep({ mine, theirs: board(), step: e.steps[1], picks: [{ side: 'mine', zone: 'monsters', index: 2, card: up(mine, 2), id: up(mine, 2).id }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual([up(r.mine, 1).setStats, !!up(r.mine, 2).setStats || up(r.mine, 2).atk !== 1500], [undefined, true]);
});

// `c` leaves hostBoard's zone 2 for the graveyard, destroyed by an effect.
const dies = (watcher, c, zone = 'm') => {
  const before = room(board(zone === 'm' ? { m: [watcher, c] } : { s: [watcher], m: [card('Mokey Mokey', { race: 'Fairy' }), c] }), board());
  const after = structuredClone(before);
  after.hostBoard.m1[2] = gone;
  after.hostBoard.graveyard = [{ ...c, exists: false, set: false, destroyedTurn: 3 }];
  return seen(before, after, watcher.name).length;
};
test('monsters that react to others going to the graveyard', () => {
  assert.equal(dies(card('Firebird'), card('B', { race: 'Winged Beast' })), 1);
  assert.equal(dies(card('Firebird'), card('B', { race: 'Dragon' })), 0);
  assert.equal(dies(card('Gigantic Cephalotus'), card('B', { race: 'Plant', set: true })), 1);
  assert.equal(dies(card('Gigantic Cephalotus'), card('B')), 0);
  assert.equal(dies(card('Sea Dragon Lord Gishilnodon'), card('B', { level: 3 })), 1);
  assert.equal(dies(card('Sea Dragon Lord Gishilnodon'), card('B', { level: 3, set: true })), 0);
  assert.equal(dies(card('Sea Dragon Lord Gishilnodon'), card('B', { level: 4 })), 0);
  const smack = card('Mokey Mokey Smackdown', { type: 'Spell Card', race: 'Continuous' });
  assert.equal(dies(smack, card('B', { race: 'Fairy' }), 's'), 1);
  assert.equal(dies(smack, card('B'), 's'), 0);
});

test('cards that react to Spells, Traps and battle positions', () => {
  const played = (watcher, spell, side) => {
    const before = room(board({ m: [watcher] }), board());
    const after = structuredClone(before);
    after[side].st[1] = spell;
    return seen(before, after, watcher.name).length;
  };
  const book = card('Spellbook of Secrets', { type: 'Spell Card', race: 'Normal' });
  assert.deepEqual([played(card('Hermit of Prophecy'), book, 'hostBoard'), played(card('Hermit of Prophecy'), book, 'guestBoard'), played(card('Hermit of Prophecy'), card('Dark Hole', { type: 'Spell Card' }), 'hostBoard')], [1, 1, 0]);
  assert.deepEqual([played(card('Naturia Tulip'), book, 'guestBoard'), played(card('Naturia Tulip'), book, 'hostBoard')], [1, 0]);
  const turnedBy = (side) => {
    const c = card('B');
    const before = room(board({ m: [card('Morpho Butterspy'), side === 'hostBoard' ? c : gone] }), board({ m: [gone, side === 'guestBoard' ? c : gone] }));
    const after = structuredClone(before);
    after[side].m1[2] = { ...c, defensePosition: true };
    return seen(before, after, 'Morpho Butterspy').length;
  };
  assert.deepEqual([turnedBy('guestBoard'), turnedBy('hostBoard')], [1, 0]);
});

test('Wattcastle and Swift Samurai Storm! follow a finished battle', () => {
  const castle = card('Wattcastle', { type: 'Spell Card', race: 'Field' });
  const [b, a] = fought(card('A'), foe({ name: 'Wattgiraffe' }), [], { s: [castle] });
  assert.equal(seen(b, a, 'Wattcastle').length, 1);
  const [b2, a2] = fought(card('A'), foe(), [], { s: [castle] });
  assert.equal(seen(b2, a2, 'Wattcastle').length, 0);
  const storm = card('Swift Samurai Storm!', { type: 'Trap Card', race: 'Continuous' });
  const [b3, a3] = fought(card('Hand of the Six Samurai'), foe(), [], { s: [storm] });
  const [b4, a4] = fought(card('A'), foe(), [], { s: [storm] });
  assert.deepEqual([seen(b3, a3, storm.name).length, seen(b4, a4, storm.name).length], [1, 0]);
});

test('Telepathic Power is about the attacker that destroyed a Psychic monster', () => {
  const trap = card('Telepathic Power', { type: 'Trap Card', race: 'Normal', set: true });
  const lost = (race, by) => {
    const m = card('P', { race }), f = foe({ atk: 2500 });
    const pa = by === 'kaiba' ? { by, attackerId: f.id, attackerUid: f.uid, attackerIndex: 1, status: 'accepted', targetId: m.id, targetUid: m.uid, targetIndex: 1 } : { by, attackerId: m.id, attackerUid: m.uid, attackerIndex: 1, status: 'accepted', targetId: f.id, targetUid: f.uid, targetIndex: 1 };
    const before = room(board({ m: [m], s: [trap] }), board({ m: [f] }), { phase: 'battle', turnPlayer: by, pendingAttack: pa });
    const after = structuredClone(before);
    delete after.duel.pendingAttack;
    after.hostBoard.m1[1] = gone; after.hostBoard.graveyard = [{ ...m, exists: false }];
    return seen(before, after, 'Telepathic Power').length;
  };
  assert.deepEqual([lost('Psychic', 'kaiba'), lost('Warrior', 'kaiba'), lost('Psychic', 'yugi')], [1, 0, 0]);
});

test('Vision HERO Trinity attacks three times once Fusion Summoned, never directly', () => {
  const t = card('Vision HERO Trinity', { type: 'Fusion Monster', frameType: 'fusion' });
  assert.equal(attacksAllowed({ ...t, moreAttacks: 2 }, { turn: 3 }), 3);
  assert.equal(attacksAllowed(t, { turn: 3 }), 1);
  assert.ok(attackProblems({ attacker: { ...t, desc: 'Cannot attack directly.' }, attackerIndex: 1, target: null, mine: board({ m: [t] }), theirs: board(), turn: 3 }).some((p) => /directly/.test(p)));
});

test('Xyz Reception Summons with 0 ATK and DEF and no effects', () => {
  const mine = board({ hand: [card('B', { atk: 2600, def: 1700, exists: false })] });
  const r = applyStep({ mine, theirs: board(), step: step('Xyz Reception', 0, 1), picks: [{ side: 'mine', zone: 'hand', index: 0, card: mine.hand[0], id: mine.hand[0].id }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  const c = r.mine.m1.map((z) => z.card || z).find((x) => x.name === 'B');
  const now = currentStats(room(r.mine, board()), 'hostBoard', r.mine.m1.findIndex((z) => (z.card || z) === c));
  assert.deepEqual([now.atk, now.def, !!c.negated], [0, 0, true]);
});

test('Construction Train Signal Red is protected as soon as it arrives; Vice Berserker finds the Synchro Monster it made', () => {
  const picks = (name, k, m) => { const mine = board({ m }); return candidates({ mine, theirs: board(), mainDeck: [], extraDeck: [], step: count(step(name, 0, k), mine, board()) }).map((o) => o.index); };
  assert.deepEqual(picks('Construction Train Signal Red', 1, [card('A'), card('Construction Train Signal Red')]), [2]);
  const synchro = (more) => card('S', { type: 'Synchro Monster', frameType: 'synchro', ...more });
  assert.deepEqual(picks('Vice Berserker', 1, [synchro(), synchro({ materialsUsed: [{ name: 'Vice Berserker' }] })]), [2]);
});
