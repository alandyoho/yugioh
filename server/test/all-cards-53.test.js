// Round 53: protections that last a turn or two, cards that watch draws and discards, a whole column.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, ownNeedsProblem, candidates } from '../shared/card-actions.js';
import { tributeBlock, canBeTargeted } from '../shared/restrictions.js';
import { shieldFor } from '../shared/shields.js';
import { findTriggers } from '../shared/triggers.js';
import { applyLeftStamps } from '../shared/revivals.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
let id = 52950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



const at = (r, i) => { const c = r.hostBoard.m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const phaseOf = (mine, theirs, name, duel = {}) => {
  const before = room(mine, theirs, { phase: 'main2', ...duel });
  return findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.steps[0].to || t.effect.steps[0].do);
};

const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const lps = (r) => [r.hostBoard.lifePoints, r.guestBoard.lifePoints];
const START = lps(room(board(), board()));

test('Magical Thorn and Blessings of the Nile: cards discarded from a hand', () => {
  const thorn = st('Magical Thorn', { user: 'kaiba' }), nile = st('Blessings of the Nile'), a = off(card('A')), b = off(card('B'));
  const before = room(board({ s: [nile], hand: [a, b] }), board({ s: [thorn] }));
  const after = { ...before, hostBoard: { ...before.hostBoard, hand: [], graveyard: [a, b] } };
  assert.deepEqual(lps(applyTopRules(before, after, 'kaiba')), [START[0] - 1000 + 1000, START[1]]);
  assert.deepEqual(lps(applyTopRules(before, after, 'yugi')), [START[0] - 1000, START[1]]);
});

test('Cyber Esper shows what is drawn; Greed deals its damage in the End Phase', () => {
  const a = off(card('Drawn One', { user: 'kaiba' })), greed = st('Greed');
  const before = room(board({ m: [card('Cyber Esper')], s: [greed] }), board());
  const drew = { n: 1, turn: 3, phase: 'main1', by: 'kaiba', how: 'effect', ids: [a.id], uids: [a.uid] };
  const after = applyTopRules(before, { ...before, guestBoard: { ...before.guestBoard, hand: [a] }, duel: { ...before.duel, drew } }, 'kaiba');
  assert.ok(after.duel.log.some((l) => /Cyber Esper: kaiba drew Drawn One/.test(l.text)));
  assert.deepEqual(lps(after), START);
  const end = applyTopRules(after, { ...after, duel: { ...after.duel, phase: 'end' } }, 'yugi');
  assert.deepEqual(lps(end), [START[0], START[1] - 500]);
  assert.equal(end.duel.greed, undefined);
});

test('Spirit of the Pot of Greed: 1 more card, only in Attack Position', () => {
  const pot = { zone: 'spelltraps', card: st('Pot of Greed', { type: 'Spell Card' }) }, draw = { do: 'draw', n: 2 };
  const n = (more) => withCount(draw, board({ m: [card('Spirit of the Pot of Greed', more)] }), [], 0, null, { theirs: board(), self: pot, turn: 3 }).n;
  assert.deepEqual([n({}), n({ defensePosition: true }), n({ set: true })], [3, 2, 2]);
});

test('Timidity and Ghostrick Vanish: what they protect, and until when', () => {
  const x = (own, other, zone) => ({ cause: 'effect', zone, own, other, turn: 3, by: st('Heavy Storm') });
  const timid = board({ graveyard: [off(st('Timidity', { timidTurn: 3 }))] }), hidden = st('Trap Hole', { set: true });
  assert.ok(shieldFor(hidden, x(board({ s: [hidden] }), timid, 'spelltraps')));
  assert.ok(!shieldFor({ ...hidden, set: false }, x(board(), timid, 'spelltraps')));
  const vanish = board({ graveyard: [off(st('Ghostrick Vanish', { vanishTurn: 3 }))] }), facedown = card('Kuriboh', { set: true, defensePosition: true });
  assert.ok(shieldFor(facedown, x(vanish, board(), 'monsters')));
  assert.ok(!shieldFor(card('Kuriboh'), x(vanish, board(), 'monsters')));
  assert.equal(canBeTargeted(facedown, { byOwner: false, board: vanish, other: board() }), false);
  assert.equal(canBeTargeted(card('Ghostrick Jackfrost'), { byOwner: false, board: vanish, other: board() }), false);
  const kept = (duel) => applyTopRules(room(timid, vanish), room(timid, vanish, duel), 'yugi');
  assert.equal(kept({ turn: 4, turnPlayer: 'kaiba', phase: 'draw' }).hostBoard.graveyard[0].timidTurn, 3);
  assert.equal(kept({ turn: 4, turnPlayer: 'kaiba', phase: 'draw' }).guestBoard.graveyard[0].vanishTurn, undefined);
  assert.equal(kept({ turn: 4, turnPlayer: 'kaiba', phase: 'end' }).hostBoard.graveyard[0].timidTurn, undefined);
});

test("Pikeru's Second Sight lasts until the opponent's second End Phase", () => {
  const has = (from, duel) => { const b = board({ graveyard: [off(st("Pikeru's Second Sight", { seerTurn: from }))] }); return applyTopRules(room(b, board()), room(b, board(), duel), 'yugi').hostBoard.graveyard[0].seerTurn != null; };
  assert.deepEqual([has(3, { turn: 4, turnPlayer: 'kaiba', phase: 'end' }), has(3, { turn: 6, turnPlayer: 'kaiba', phase: 'draw' }), has(3, { turn: 6, turnPlayer: 'kaiba', phase: 'end' })], [true, true, false]);
  assert.deepEqual([has(4, { turn: 4, turnPlayer: 'kaiba', phase: 'end' }), has(4, { turn: 6, turnPlayer: 'kaiba', phase: 'end' })], [true, false]);
});

test('Lineage of Destruction needs a destroyed Defense Position monster', () => {
  const wall = card('Wall', { user: 'kaiba', defensePosition: true }), before = room(board(), board({ m: [wall] }), { phase: 'battle' });
  const [e] = parseActions(st('Lineage of Destruction')).effects;
  const lost = (more) => applyLeftStamps(before, 'yugi', { ...before, guestBoard: { ...board(), graveyard: [{ ...off(wall), ...more }] } });
  const problem = (r) => ownNeedsProblem(e, r.hostBoard, st('Lineage of Destruction'), r.duel, r.guestBoard);
  assert.equal(problem(lost({ destroyedTurn: 3 })), null);
  assert.ok(problem(lost({})));
  assert.ok(problem(before));
});

test('Counterforce: the difference in ATK after an attack is negated', () => {
  const trap = st('Counterforce', { set: true, setTurn: 1 }), foe = card('Big', { user: 'kaiba', atk: 2500 }), own = card('Small', { atk: 1000 });
  const pa = { by: 'kaiba', at: 5, attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, attackerName: 'Big', targetId: own.id, targetUid: own.uid, targetIndex: 1 };
  const duel = { turnPlayer: 'kaiba', phase: 'battle' }, boards = [board({ m: [own], s: [trap] }), board({ m: [foe] })];
  const before = room(...boards, { ...duel, pendingAttack: pa }), after = room(...boards, { ...duel, pendingAttack: null, log: [{ at: 9, text: 'yugi stopped the attack.' }] });
  const [t] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((y) => y.card.name === 'Counterforce');
  assert.ok(t);
  assert.equal(withCount(t.effect.steps[0], boards[0], [], 0, null, { theirs: boards[1], self: t.self, turn: 3 }).amount, -1500);
  assert.equal(findTriggers(before, room(...boards, { ...duel, pendingAttack: null }), { me: 'yugi', board: 'hostBoard' }).filter((y) => y.card.name === 'Counterforce').length, 0);
});

test('Inherited Fortune: only during the next Standby Phase', () => {
  const [, e] = parseActions(st('Inherited Fortune')).effects;
  const ok = (turn) => ownNeedsProblem(e, board(), off(st('Inherited Fortune', { fortuneTurn: 3 })), { turn }, board()) === null;
  assert.deepEqual([ok(3), ok(4), ok(5), ok(7)], [false, true, true, false]);
});

test('Ceremonial Token: only for an "Earthbound Immortal" Tribute Summon', () => {
  const t = card('Ceremonial Token', { isToken: true, noTributeSummon: 'Earthbound Immortal' });
  assert.ok(tributeBlock(t, 'effect'));
  assert.ok(tributeBlock(t, 'summon', card('Summoned Skull')));
  assert.equal(tributeBlock(t, 'summon', card('Earthbound Immortal Ccapac Apu')), null);
});

test('Cloak and Dagger banishes the declared monster and itself', () => {
  const trap = st('Cloak and Dagger', { declared: { name: 'Kuriboh' } }), k = card('Kuriboh', { user: 'kaiba' });
  const before = room(board({ s: [trap] }), board()), out = applyTopRules(before, room(board({ s: [trap] }), board({ m: [k] })), 'kaiba');
  assert.deepEqual([out.hostBoard.banishedZone.map((c) => c.name), out.guestBoard.banishedZone.map((c) => c.name)], [['Cloak and Dagger'], ['Kuriboh']]);
  const mine = applyTopRules(before, room(board({ m: [card('Kuriboh')], s: [trap] }), board()), 'yugi');
  assert.equal(mine.hostBoard.banishedZone.length, 0);
});

test('Widespread Dud: goes with either monster, and takes the other', () => {
  const dud = st('Widespread Dud'), a = card('A', { dudBy: dud.uid }), b = card('B', { user: 'kaiba', dudBy: dud.uid });
  const before = room(board({ m: [a], s: [dud] }), board({ m: [b] })), out = applyTopRules(before, room(board({ s: [dud], hand: [off(a)] }), board({ m: [b] })), 'yugi');
  assert.deepEqual([out.hostBoard.graveyard.map((c) => c.name), out.guestBoard.graveyard.map((c) => c.name)], [['Widespread Dud'], ['B']]);
});

test('Call of Darkness and Armageddon Designator stop cards by name', () => {
  const reborn = off(st('Monster Reborn', { type: 'Spell Card' })), can = (r) => topLockProblems(r, 'kaiba', { kind: 'activate', card: reborn }).length === 0;
  const back = card('Back', { user: 'kaiba', summonedBy: { name: 'Monster Reborn' } }), r = room(board({ s: [st('Call of Darkness')] }), board({ m: [back] }));
  assert.equal(can(r), false);
  assert.deepEqual(applyTopRules(r, r, 'yugi').guestBoard.graveyard.map((c) => c.name), ['Back']);
  assert.equal(can(room(board({ graveyard: [off(st('Armageddon Designator', { doomedName: 'Monster Reborn' }))] }), board())), false);
  assert.equal(can(room(board(), board())), true);
});

test('Blasting Fuse: a full column, and only that column', () => {
  const fuse = st('Blasting Fuse'), [e] = parseActions(fuse).effects, foe = (n) => card(n, { user: 'kaiba' });
  const mine = board({ m: [gone, card('Mine'), card('Beside')], s: [gone, fuse] }), full = board({ m: [gone, foe('Beside2'), gone, foe('Theirs')], s: [gone, gone, gone, st('Back', { user: 'kaiba', set: true })] });
  assert.equal(ownNeedsProblem(e, mine, fuse, { turn: 3 }, full), null);
  assert.ok(ownNeedsProblem(e, mine, fuse, { turn: 3 }, board()));
  const self = { side: 'mine', zone: 'spelltraps', index: 2, id: fuse.id, uid: fuse.uid, card: fuse }, step = withCount(e.steps[0], mine, [], 0, null, { theirs: full, self, turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: full, step, mainDeck: [], extraDeck: [], self, source: fuse }).map((p) => p.card.name).filter((n) => n !== 'Blasting Fuse').sort(), ['Back', 'Mine', 'Theirs']);
});
