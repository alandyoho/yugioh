// Short lasting rules and the handlers of batch 21 (January 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, ownNeedsProblem, levelOf } from '../shared/card-actions.js';
import { attackProblems, attacksDirectly, attacksAllowed, applyRestrictions, phaseProblem, summonProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { simpleLockProblems, simpleTwice } from '../shared/simple-rules.js';
import { selfSubstitute } from '../shared/substitutes.js';
import { applyTopRules } from '../shared/top-rules.js';
import { findTriggers } from '../shared/triggers.js';
import { drawsAllowed } from '../src/special-effects.js';
import { activeLocks, lockOn, lockedOut } from '../shared/lockdown.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const K = { user: 'kaiba' };
const defense = { defensePosition: true };
const cardAt = (b, i, row = 'm1') => b[row][i].card || b[row][i];
const problems = (attacker, mine, theirs, target = null, duel = {}) => attackProblems({ attacker, attackerIndex: 1, target, mine, theirs, turn: 3, duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi', attacks: [], ...duel } });
const plain = (more = {}) => ({ damageToDefender: 0, damageToAttacker: 0, attackerDestroyed: false, targetDestroyed: false, notes: [], ...more });
const effects = (name, more = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...more })).effects;
// A battle that has just finished: what the boards were, and what they are.
const after = (before, now, a, t, extra = {}) => applyTopRules(
  room(...before, { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: a.id, attackerIndex: 1, targetId: t ? t.id : null, targetIndex: t ? 1 : null, status: 'declared' } }),
  room(...now, { phase: 'battle', ...extra }), 'yugi');

test('Black Tyranno attacks directly past Defense Position monsters only, with no Spells or Traps', () => {
  const t = mon('Black Tyranno', 2600, 1800);
  const can = (other) => attacksDirectly(t, { own: board({ m: [t] }), other, turn: 3 });
  assert.equal(can(board({ m: [mon('A', 1, 1, defense), mon('B', 1, 1, { ...defense, set: true })] })), true);
  assert.equal(can(board({ m: [mon('A', 1, 1, defense), mon('B')] })), false);
  assert.equal(can(board({ m: [mon('A', 1, 1, defense)], s: [trap('Mirror Force', { set: true })] })), false);
  assert.equal(attacksDirectly({ ...t, negated: true }, { own: board(), other: board({ m: [mon('A', 1, 1, defense)] }), turn: 3 }), false);
});

test('Ghostrick Parade, Opti-Camouflage Armor and the Six Samurai attack directly under their conditions', () => {
  const a = mon('Watapon', 200), hidden = mon('X', 1, 1, { ...defense, set: true });
  assert.equal(attacksDirectly(a, { own: board({ m: [a], s: [st('Ghostrick Parade', { race: 'Field' })] }), other: board({ m: [hidden] }) }), true);
  assert.equal(attacksDirectly(a, { own: board({ m: [a], s: [st('Ghostrick Parade')] }), other: board({ m: [hidden, mon('Y')] }) }), false);
  assert.equal(attacksDirectly(a, { own: board({ m: [a], s: [st('Opti-Camouflage Armor', { equippedTo: { id: a.id, index: 1, board: 'hostBoard' } })] }), other: board({ m: [mon('Y')] }) }), true);
  const y = mon('The Six Samurai - Yariza', 1000);
  assert.equal(attacksDirectly(y, { own: board({ m: [y, mon('The Six Samurai - Yariza')] }), other: board({ m: [mon('Y')] }) }), false, 'a different name');
  assert.equal(attacksDirectly(y, { own: board({ m: [y, mon('The Six Samurai - Zanji')] }), other: board({ m: [mon('Y')] }) }), true);
});

test('Mermaid Knight and Nisashi attack twice while their condition holds', () => {
  const k = mon('Mermaid Knight'), n = mon('The Six Samurai - Nisashi');
  const sea = board({ m: [k], s: [st('Umi', { race: 'Field' })] });
  assert.equal(simpleTwice(k, sea, board()), true);
  assert.equal(simpleTwice(n, board({ m: [n] }), board()), false);
  const r = applyTopRules(room(sea, board()), room(sea, board()), 'yugi');
  assert.equal(attacksAllowed(cardAt(r.hostBoard, 1), { always: true, turn: 3 }), 2);
  const dry = applyTopRules(r, room({ ...r.hostBoard, st: board().st }, board()), 'yugi');
  assert.equal(attacksAllowed(cardAt(dry.hostBoard, 1), { always: true, turn: 3 }), 1);
});

test('who may attack: Ultimate Tyranno first, the Ice Barrier, Noble Knight Brothers, Red Screen', () => {
  const a = mon('Celtic Guardian', 1400, 1200), u = mon('Ultimate Tyranno', 3000, 2200);
  assert.equal(problems(a, board({ m: [a, u] }), board()).length, 1);
  assert.equal(problems(a, board({ m: [a, u] }), board(), null, { attacks: [2] }).length, 0, 'once it has attacked');
  assert.equal(problems(a, board({ m: [a, { ...u, defensePosition: true }] }), board()).length, 0);
  const ice = (name) => board({ m: [mon(name, 200, 1600, K), mon('Dewdark of the Ice Barrier', 1200, 800, K)] });
  assert.equal(problems(a, board({ m: [a] }), ice('Defender of the Ice Barrier')).length, 0);
  assert.equal(problems({ ...a, atk: 1600 }, board({ m: [a] }), ice('Defender of the Ice Barrier')).length, 1);
  assert.equal(problems(a, board({ m: [a] }), ice('Cryomancer of the Ice Barrier')).length, 1);
  assert.equal(problems({ ...a, level: 3 }, board({ m: [a] }), ice('Cryomancer of the Ice Barrier')).length, 0);
  assert.equal(problems(a, board({ m: [a] }), board({ m: [mon('Cryomancer of the Ice Barrier')] })).length, 0, 'alone');
  const b = mon('Noble Knight Brothers', 1200), nk = () => mon('Noble Knight Artorigus');
  assert.equal(problems(b, board({ m: [b, nk(), nk()] }), board()).length, 0);
  assert.equal(problems(b, board({ m: [b, nk()] }), board()).length, 1);
  assert.equal(problems(b, board({ m: [b, nk(), nk(), mon('Z')] }), board()).length, 1);
  assert.equal(problems(a, board({ m: [a] }), board({ s: [trap('Red Screen', { desc: "Your opponent's monsters cannot declare attacks." })] })).length, 1);
});

test('what may be attacked: the guards of a group, Raregold Armor, Shadow Lich, face-down monsters', () => {
  const a = mon('Celtic Guardian', 1400);
  const mine = board({ m: [a] });
  for (const [guard, friend] of [['Vilepawn Archfiend', 'Terrorking Archfiend'], ['Tyr of the Nordic Champions', 'Vanadis of the Nordic Ascendant'], ["Harpie's Pet Baby Dragon", 'Harpie Lady 1']]) {
    const g = mon(guard, 1200, 200, K), f = mon(friend, 1300, 1400, K), field = board({ m: [g, f] });
    assert.equal(problems(a, mine, field, f).length, 1, friend);
    assert.equal(problems(a, mine, field, g).length, 0, guard);
  }
  const w = mon('W', 1, 1, K), o = mon('O', 1, 1, K);
  const armored = board({ m: [w, o], s: [st('Raregold Armor', { equippedTo: { id: w.id, index: 1, board: 'guestBoard' } })] });
  assert.equal(problems(a, mine, armored, o).length, 1);
  assert.equal(problems(a, mine, armored, w).length, 0);
  const lich = mon('Number 48: Shadow Lich', 1800, 0, K);
  assert.equal(problems(a, mine, board({ m: [lich, mon('Phantom Token', 500, 500, K)] }), lich).length, 1);
  assert.equal(problems(a, mine, board({ m: [lich] }), lich).length, 0);
  const hidden = mon('H', 1, 1, { ...K, ...defense, set: true });
  assert.equal(problems(a, mine, board({ m: [hidden, mon('Hieracosphinx', 2400, 1200, K)] }), hidden).length, 1);
  assert.equal(problems(a, mine, board({ m: [hidden] }), hidden).length, 0);
});

test('Giant Axe Mummy (face-down) and Des Kangaroo destroy a weaker attacker', () => {
  const a = mon('Celtic Guardian', 1400, 1200);
  const fight = (t, atk = 1400) => applyRestrictions(plain({ defending: true }), { ...a, atk }, t, { attackerBoard: board({ m: [a] }), defenderBoard: board({ m: [t] }), turn: 3 });
  const mummy = mon('Giant Axe Mummy', 1700, 2000, { ...K, ...defense, set: true }), roo = mon('Des Kangaroo', 1500, 1700, { ...K, ...defense });
  assert.equal(fight(mummy).attackerDestroyed, true);
  assert.equal(fight({ ...mummy, set: false }).attackerDestroyed, false, 'only while face-down');
  assert.equal(fight(mummy, 2000).attackerDestroyed, false, 'not lower');
  assert.equal(fight(roo).attackerDestroyed, true);
  assert.equal(fight({ ...roo, defensePosition: false }).attackerDestroyed, false);
});

test('Kishido Spirit, Clock Tower Prison, Lion Heart and Xiaolong in battle', () => {
  const a = mon('A', 1500), t = mon('T', 1500, 1, K);
  const both = plain({ attackerDestroyed: true, targetDestroyed: true });
  const r = applyRestrictions(both, a, t, { attackerBoard: board({ m: [a], s: [st('Kishido Spirit')] }), defenderBoard: board({ m: [t] }), turn: 3 });
  assert.deepEqual([r.attackerDestroyed, r.targetDestroyed], [false, true]);
  const prison = (n) => applyRestrictions(plain({ damageToDefender: 700 }), a, null, { attackerBoard: board({ m: [a] }), defenderBoard: board({ s: [st('Clock Tower Prison', { counters: n })] }), turn: 3 }).damageToDefender;
  assert.deepEqual([prison(3), prison(4)], [700, 0]);
  const lion = mon('Number 54: Lion Heart', 100, 100, { ...K, desc: 'This face-up Attack Position card cannot be destroyed by battle. When you take battle damage from battles involving this card: Inflict damage to your opponent equal to the amount of battle damage you took.' });
  const l = applyRestrictions(plain({ targetDestroyed: true, damageToDefender: 1400 }), a, lion, { attackerBoard: board({ m: [a] }), defenderBoard: board({ m: [lion] }), turn: 3 });
  assert.deepEqual([l.targetDestroyed, l.damageToDefender, l.damageToAttacker], [false, 1400, 1400]);
  const x = mon('Stardust Xiaolong', 100, 100, { ...K, desc: 'Once per turn, if this card would be destroyed by battle, it is not destroyed.' });
  const save = (c) => applyRestrictions(plain({ targetDestroyed: true }), a, c, { attackerBoard: board({ m: [a] }), defenderBoard: board({ m: [c] }), turn: 3 }).targetDestroyed;
  assert.deepEqual([save(x), save({ ...x, battleSavedTurn: 3 })], [false, true]);
});

test('after a battle: banished, burned, marked and returned', () => {
  const win = (a, t, now = {}) => after([board({ m: [a] }), board({ m: [t] })], [board({ m: [a] }), board({ graveyard: [{ ...t, exists: false }], ...now })], a, t);
  const beast = win(mon('D.D. Crazy Beast', 1400), mon('T', 1000, 1000, K));
  assert.deepEqual([beast.guestBoard.graveyard.length, beast.guestBoard.banishedZone.map((c) => c.name)], [0, ['T']]);
  const shinato = mon('Shinato, King of a Higher Plane', 3300);
  assert.equal(win(shinato, mon('T', 1200, 900, { ...K, ...defense })).guestBoard.lifePoints, 6800);
  assert.equal(win(shinato, mon('T', 1200, 900, K)).guestBoard.lifePoints, 8000, 'only from Defense Position');
  const a = mon('A', 1800), h = mon('Harpie Lady 3', 1300, 1400, K);
  const marked = after([board({ m: [a] }), board({ m: [h] })], [board({ m: [a] }), board({ graveyard: [{ ...h, exists: false }] })], a, h);
  const m = cardAt(marked.hostBoard, 1);
  assert.equal(m.harpieUntil, 7);
  assert.equal(problems(m, marked.hostBoard, board(), null, { turn: 7 }).length, 1);
  assert.equal(problems(m, marked.hostBoard, board(), null, { turn: 9 }).length, 0);
  const n = mon('Reptilianne Naga', 0, 2000, K);
  const naga = after([board({ m: [a] }), board({ m: [n] })], [board({ m: [a] }), board({ m: [n] })], a, n);
  const over = applyTopRules(naga, { ...naga, duel: { ...naga.duel, phase: 'main2' } }, 'yugi');
  assert.deepEqual([cardAt(over.hostBoard, 1).setStats.atk, cardAt(over.guestBoard, 1).setStats], [0, undefined]);
  const gone = after([board({ m: [a], s: [trap('Begone, Knave!')] }), board()], [board({ m: [a], s: [trap('Begone, Knave!')] }), board({ lifePoints: 6200 })], a, null);
  assert.deepEqual([gone.hostBoard.hand.map((c) => c.name), !!cardAt(gone.hostBoard, 1).exists, gone.guestBoard.lifePoints], [['A'], false, 6200]);
});

test('damage rules: Ghostrick Parade, Fatal Abacus, Heart-eartH Chaos Dragon, Wattgiraffe', () => {
  const a = mon('A', 1800);
  const hit = (mine, atk = a) => after([board({ m: [atk], ...mine }), board()], [board({ m: [atk], ...mine }), board({ lifePoints: 6200 })], atk, null);
  assert.equal(hit({ s: [st('Ghostrick Parade')] }).guestBoard.lifePoints, 8000);
  const c92 = mon('Number C92: Heart-eartH Chaos Dragon', 1000);
  assert.equal(after([board({ m: [a, c92] }), board()], [board({ m: [a, c92] }), board({ lifePoints: 6200 })], a, null).hostBoard.lifePoints, 9800);
  const w = hit({}, mon('Wattgiraffe', 1200));
  assert.ok(lockProblems(w, 'kaiba', { kind: 'activate', card: trap('Mirror Force', K) }).length);
  assert.equal(lockProblems(w, 'yugi', { kind: 'activate', card: trap('Mirror Force') }).length, 0);
  const abacus = [st('Fatal Abacus')], x = mon('X', 1, 1, K);
  const r = applyTopRules(room(board({ s: abacus }), board({ m: [x] })), room(board({ s: abacus }), board({ graveyard: [{ ...x, exists: false }] })), 'yugi');
  assert.deepEqual([r.hostBoard.lifePoints, r.guestBoard.lifePoints], [8000, 7500]);
});

test('cards that are destroyed without another one, and Demotion', () => {
  const alone = (c, friend) => { const b = board({ m: [c, ...(friend ? [friend] : [])] }); return !cardAt(applyTopRules(room(b, board()), room(b, board()), 'yugi').hostBoard, 1).exists; };
  const kozaky = mon('Giant Kozaky', 2500, 2400, { desc: 'If there is no face-up "Kozaky" on the field, destroy this card.' });
  assert.deepEqual([alone(kozaky), alone(kozaky, mon('Kozaky'))], [true, false]);
  const tyr = mon('Tyr of the Nordic Champions', 2000, 2000, { desc: 'If there is no other "Nordic" monster on the field, destroy this card.' });
  assert.deepEqual([alone(tyr), alone(tyr, mon('Vanadis of the Nordic Ascendant'))], [true, false]);
  const s = mon('Mystical Beast of Serket', 2500, 2000, { desc: 'If you do not control "Temple of the Kings", destroy this card.' });
  assert.equal(alone(s), true);
  const m = mon('M', 1, 1, { level: 5 });
  const b = board({ m: [m], s: [st('Demotion', { race: 'Equip', desc: 'Downgrade the monster equipped with this card by 2 Levels.', equippedTo: { id: m.id, index: 1, board: 'hostBoard' } })] });
  assert.equal(levelOf(cardAt(applyTopRules(room(b, board()), room(b, board()), 'yugi').hostBoard, 1)), 3);
});

test("what can't be activated, Summoned or done", () => {
  const spell = st('Dark Hole', { race: 'Normal', ...K, exists: false }), mine = trap('Mirror Force', { ...K, set: true });
  const locks = (host, card, more = {}, duel = {}) => lockProblems(room(host, board({ hand: [card] }), duel), 'kaiba', { kind: 'activate', card, ...more }).length;
  assert.equal(locks(board({ m: [mon('Mechanical Hound')] }), spell), 1);
  assert.equal(locks(board({ m: [mon('Mechanical Hound')], hand: [spell] }), spell), 0);
  assert.equal(locks(board({ m: [mon('Mechanical Hound')] }), mine), 0, 'Spells only');
  const shoot = { tributeSummoned: true, tributes: [{ name: 'Naturia Beetle' }] };
  assert.equal(locks(board({ m: [mon('Naturia Bamboo Shoot', 2000, 2000, shoot)] }), mine), 1);
  assert.equal(locks(board({ m: [mon('Naturia Bamboo Shoot', 2000, 2000, { ...shoot, tributes: [{ name: 'Kuriboh' }] })] }), mine), 0);
  const inHand = mon('Honest', 1, 1, { ...K, exists: false }), effect = { from: ['hand'], text: 'Discard this card: gain ATK.', steps: [{ do: 'stats' }] };
  assert.equal(locks(board({ s: [trap('Mind Drain')] }), inHand, { effect, zone: 'hand' }), 1);
  const cyber = { from: ['hand'], text: 'You can Special Summon this card from your hand.', steps: [{ do: 'move', to: 'field', pick: { self: true } }] };
  assert.equal(locks(board({ s: [trap('Mind Drain')] }), inHand, { effect: cyber, zone: 'hand' }), 0, 'a Summon procedure');
  const upThere = mon('Lyla', 1, 1, K), fx = { from: ['monsters'], text: 'x', steps: [] };
  assert.equal(locks(board({ s: [trap("Tyrant's Tirade")] }), upThere, { effect: fx, zone: 'monsters' }), 1);
  assert.equal(locks(board({ s: [trap('Mind Drain')] }), upThere, { effect: fx, zone: 'monsters' }), 0);
  assert.equal(locks(board({ m: [mon('Goblin of Greed')] }), upThere, { effect: { ...fx, steps: [{ do: 'move', cost: true, discard: true }] }, zone: 'monsters' }), 1);
  assert.equal(locks(board({ s: [trap('Royal Command')] }), upThere, { effect: { ...fx, trigger: 'flip' }, zone: 'monsters' }), 1);
  const cannon = { by: 'yugi', both: true, kind: 'noTraps', turn: 3, phase: 'battle', source: 'Ancient Gear Cannon' };
  assert.deepEqual([locks(board(), mine, {}, { locks: [cannon] }), locks(board(), mine, {}, { locks: [cannon], phase: 'battle' })], [0, 1]);
  const draw = (phase) => simpleLockProblems(room(board({ m: [mon('Protector of the Sanctuary')] }), board(), { phase }), 'kaiba', { kind: 'draw' }).length;
  assert.deepEqual([draw('draw'), draw('main1')], [0, 1]);
  const flip = (host) => simpleLockProblems(room(host, board()), 'kaiba', { kind: 'flip', card: mon('F', 1, 1, K) }).length;
  assert.deepEqual([flip(board({ m: [mon('Ghostrick Specter')], s: [trap('Ghostrick Night')] })), flip(board({ s: [trap('Ghostrick Night')] }))], [1, 0]);
  const line = board({ s: [st('D.D. Borderline')] });
  assert.ok(phaseProblem('battle', { turn: 3 }, 'kaiba', [board(), line]));
  assert.equal(phaseProblem('battle', { turn: 3 }, 'kaiba', [board(), { ...line, graveyard: [spell] }]), null);
  const bouncer = mon('Cactus Bouncer', 1, 1, { race: 'Plant', desc: 'While another Plant monster is on the field, neither player can Special Summon monsters.' });
  const special = (m) => summonProblems(mon('N'), { how: 'special', from: 'hand', boards: [board(), board({ m })], duel: { turn: 3 }, username: 'kaiba' }).length;
  assert.deepEqual([special([bouncer]), special([bouncer, mon('Lonefire', 1, 1, { race: 'Plant' })])], [0, 1]);
});

test("Triangle Ecstasy Spark negates only the opponent's Traps", () => {
  const steps = effects('Triangle Ecstasy Spark', { type: 'Spell Card', frameType: 'spell' })[0].steps;
  const l = steps.find((s) => s.kind === 'trapStun');
  const r = room(board(), board(), { locks: [{ by: 'kaiba', turn: 3, kind: 'trapStun', source: 'Triangle Ecstasy Spark', ...l.extra }] });
  assert.equal(lockOn(activeLocks(r), trap('Skill Drain', K), 'st', 'guestBoard'), 'Triangle Ecstasy Spark');
  assert.equal(lockOn(activeLocks(r), trap('Skill Drain'), 'st', 'hostBoard'), null);
  assert.equal(lockedOut(r, trap('Mirror Force')), null);
});

test('the Allure Queens: the monster she holds is destroyed for her, one at a time, by the level before', () => {
  const desc = 'If this card would be destroyed by battle, the equipped monster is destroyed instead.';
  assert.deepEqual(selfSubstitute({ desc }), { kind: 'equipMonster', battle: true, effect: false });
  const q = mon('Allure Queen LV5', 1000, 1000, { summonedBy: { name: 'Allure Queen LV3' } });
  const [equip, up] = effects('Allure Queen LV5');
  const held = board({ m: [q], s: [mon('Skull', 1, 1, { ...K, equipMonster: true, equippedTo: { id: q.id, index: 1, board: 'hostBoard' } })] }), free = board({ m: [q] });
  const ok = (e, b, c = q) => ownNeedsProblem(e, b, c, { turn: 3 }, board()) == null;
  assert.deepEqual([ok(equip, free), ok(equip, held), ok(up, free), ok(up, held)], [true, false, false, true]);
  assert.equal(ok(equip, free, { ...q, summonedBy: null }), false);
});

test('Chaos King Archfiend switches current stats, Fabled Raven gains for each discard', () => {
  const t = mon('T', 1800, 500, { ...K, gained: { atk: 200, def: 0 } }), r0 = mon('Fabled Raven', 1300, 1000, { level: 2 });
  const run = (s, mine, theirs, picks, self) => applyStep({ mine, theirs, step: s, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self });
  const swap = run(effects('Chaos King Archfiend')[0].steps[0], board(), board({ m: [t] }), [{ card: t, side: 'theirs', zone: 'monsters', index: 1 }], null);
  const set = cardAt(swap.theirs, 1).setStats;
  assert.deepEqual([set.atk, set.def, set.battlePhase], [500, 2000, true]);
  const lv = effects('Fabled Raven')[0].steps[1], mine = board({ m: [r0] });
  const live = withCount(lv, mine, [], 3, null, { theirs: board(), self: null, turn: 3 });
  assert.equal(run(live, mine, board(), [{ card: r0, side: 'mine', zone: 'monsters', index: 1 }], null).moved, 3, 'its ATK counts the discards too');
  assert.equal(levelOf(cardAt(run(live, mine, board(), [{ card: r0, side: 'mine', zone: 'monsters', index: 1 }], null).mine, 1)), 5);
});

test('how many cards the other player may be made to draw, from the text', () => {
  assert.equal(drawsAllowed('If your opponent has 8 or more cards in their hand: They shuffle their entire hand into the Deck, then draw 2 cards.'), 2);
  assert.equal(drawsAllowed("Return all cards in your opponent's hand to the Deck. Then, they draw 3 cards."), 3);
  assert.ok(drawsAllowed('each player can draw 1 card for each of the cards they controlled that was destroyed by this effect.') >= 2);
  assert.equal(drawsAllowed('Your opponent draws 1 card.'), 1);
  assert.equal(drawsAllowed('Draw 2 cards.'), 0);
  assert.ok(drawsAllowed('Your opponent shuffles their entire hand into the Deck, then draws the same number of cards.') >= 6);
  assert.ok(drawsAllowed('Your opponent adds their hand to the Deck and shuffles it, then draws the same number of cards they added to the Deck.') >= 3);
  assert.equal(drawsAllowed('FLIP: Each player shuffles all cards from their hand, field, and Graveyard into the Deck, then draws 5 cards.'), 5);
  assert.equal(drawsAllowed('Discard your hand, then draw the same number of cards.'), 0);
});

test('Golden Ladybug is offered from the hand in your own Standby Phase', () => {
  const bug = { ...mon('Golden Ladybug', 0, 0, { desc: 'During your Standby Phase: You can reveal this card in your hand, and it will remain revealed until the end of this turn; gain 500 LP.' }), exists: false };
  const at = (phase, turnPlayer = 'yugi') => room(board({ hand: [bug] }), board(), { phase, turnPlayer });
  const found = (phase, who) => findTriggers(at('draw', who), at(phase, who), { me: 'yugi', board: 'hostBoard' }).map((t) => [t.card.name, t.self && t.self.zone]);
  assert.deepEqual(found('standby'), [['Golden Ladybug', 'hand']]);
  assert.deepEqual(found('standby', 'kaiba'), []);
  assert.deepEqual(found('end'), []);
});
