import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, withCount, candidates, boardNeedsProblem, usedAlready } from '../shared/card-actions.js';
import { lockProblems, xyzLevelLock } from '../shared/turn-locks.js';
import { wrongEquipTarget } from '../shared/equip-targets.js';
import { findTriggers } from '../shared/triggers.js';
import { applySpecial } from '../src/special-effects.js';
import { chooseExtraSummon } from '../scripts/bot-brain.js';
import { applyRoomRules } from '../src/rules.js';
let id = 70950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const S = (r) => r.st.map((s) => s.card || s).filter((c) => c.exists);
const steps = (name, i = 0) => read(name, i).steps;
let deckNow = [];
const run = (list, mine, theirs, choose = (o) => o.slice(0, 1), self = null) => {
  let last = [], moved = 0;
  for (const written of list) {
    const step = withCount(written, mine, last, moved, null, { theirs, self, turn: 3 });
    const all = step.pick ? candidates({ mine, theirs, step, self, mainDeck: deckNow }) : [];
    const picks = step.pick && step.pick.all ? all : choose(all, step);
    if (step.do === 'choose') { last = picks; continue; } // the screen only remembers the choice
    const r = applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self });
    mine = r.mine; theirs = r.theirs; moved = r.moved; last = picks;
  }
  return { mine, theirs };
};

test('Contact Out returns a "Neos" Fusion Monster, then needs every listed material in the Deck', () => {
  const neos = real('Elemental HERO Storm Neos'), [, second] = steps('Contact Out');
  const names = ['Elemental HERO Neos', 'Neo-Spacian Air Hummingbird', 'Neo-Spacian Aqua Dolphin'];
  const mainDeck = [...names.map((n) => real(n, { exists: false })), card('Other', { exists: false })];
  const look = (deck, last = neos) => { const step = withCount(second, board(), [{ card: last }], 1, null, { theirs: board(), self: null, turn: 3 }); return [step.pick.n, candidates({ mine: board(), theirs: board(), step, mainDeck: deck, self: null }).map((o) => o.card.name)]; };
  assert.deepEqual(look(mainDeck), [3, names]);
  assert.deepEqual(look(mainDeck.slice(1))[1], []);
  assert.equal(look(mainDeck, real('Elemental HERO Air Neos'))[1].length, 2); // printed "Elemental Hero Neos"
  assert.deepEqual(look(mainDeck, real('Elemental HERO Neos Knight'))[1], []); // "1 Warrior monster" isn't a listed card
});

test('Roll Out! equips a Union monster only to a monster it fits, as a Union', () => {
  const head = real('X-Head Cannon'), other = card('Someone Else'), union = real('Y-Dragon Head', { exists: false });
  const [first] = steps('Roll Out!'), mine = board({ m: [other, head], graveyard: [union] });
  const step = withCount(first, mine, [], 0, null, { theirs: board(), self: null, turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: board(), step }).map((o) => o.card.name), ['X-Head Cannon']);
  const r = run(steps('Roll Out!'), mine, board());
  assert.deepEqual([S(r.mine)[0].name, S(r.mine)[0].unionEquip, S(r.mine)[0].equippedTo.uid, r.mine.graveyard.length], ['Y-Dragon Head', true, head.uid, 0]);
});

test('which monsters an Equip Card may be on', () => {
  const equip = (name) => real(name), warrior = card('W'), foe = { sameSide: false };
  assert.equal(wrongEquipTarget(equip('Divine Sword - Phoenix Blade'), warrior), false);
  assert.equal(wrongEquipTarget(equip('Divine Sword - Phoenix Blade'), card('D', { race: 'Dragon' })), true);
  assert.equal(wrongEquipTarget(equip('Snatch Steal'), warrior), true);
  assert.equal(wrongEquipTarget(equip('Snatch Steal'), warrior, foe), false);
  assert.equal(wrongEquipTarget(equip('Cyber Shield'), card('Harpie Lady Sisters')), false);
  assert.equal(wrongEquipTarget(equip('Cyber Shield'), card('Harpie Lady 1')), true);
  assert.equal(wrongEquipTarget(equip('Nordic Relic Draupnir'), card('Tanngrisnir of the Nordic Beasts')), false);
  assert.equal(wrongEquipTarget(equip('Thorn of Malice'), card('P', { race: 'Plant' })), false);
  assert.equal(wrongEquipTarget(equip('Pestilence'), card('B', { race: 'Beast' })), true);
  assert.equal(wrongEquipTarget(equip('Pestilence'), card('B', { race: 'Beast-Warrior' })), false);
  assert.equal(wrongEquipTarget(equip('Hydro Pressure Cannon'), card('A', { attribute: 'WATER', level: 3 })), false);
  assert.equal(wrongEquipTarget(equip('Hydro Pressure Cannon'), card('A', { attribute: 'WATER', level: 4 })), true);
  assert.equal(wrongEquipTarget(equip('Axe of Despair'), warrior, foe), false);
});

test('Collected Power moves every Equip Card, destroys the wrong ones and leaves Call of the Haunted', () => {
  const host = card('Host'), was = card('Was', { user: 'kaiba' }), on = (c, more = {}) => ({ board: 'guestBoard', index: 1, id: c.id, uid: c.uid, ...more });
  const axe = real('Axe of Despair', { user: 'kaiba', equippedTo: on(was) }), beast = real('Sword of Dark Rites', { equippedTo: on(was) });
  const haunted = card('Call of the Haunted', { type: 'Trap Card', race: 'Continuous', user: 'kaiba', equippedTo: on(was, { bond: true }) });
  const mine = board({ m: [host], s: [beast] }), theirs = board({ m: [was], s: [axe, haunted] });
  assert.equal(boardNeedsProblem(read('Collected Power'), mine, theirs, null), null);
  assert.ok(boardNeedsProblem(read('Collected Power'), mine, board({ s: [haunted] }), null) === null);
  assert.ok(boardNeedsProblem(read('Collected Power'), board({ m: [host] }), board({ s: [haunted] }), null));
  const r = applyStep({ mine, theirs, step: steps('Collected Power')[0], picks: [{ card: host, side: 'mine', zone: 'monsters', index: 1 }], me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  assert.deepEqual([S(r.theirs)[0].equippedTo.uid, S(r.theirs)[0].equippedTo.board, S(r.theirs)[1].equippedTo.uid], [host.uid, 'hostBoard', was.uid]);
  assert.deepEqual([S(r.mine).length, r.mine.graveyard.map((c) => c.name)], [0, ['Sword of Dark Rites']]);
});

test('Sylvan Blessing: the monster is unaffected this turn and goes to the Deck in the End Phase', () => {
  const sylvan = real('Sylvan Sagequoia', { exists: false }), trap = real('Sylvan Blessing', { exists: false });
  const mine = board({ hand: [card('Placed')], graveyard: [sylvan] });
  const r = run(steps('Sylvan Blessing'), mine, board()), up = M(r.mine)[0];
  assert.deepEqual([up.name, up.blessed, up.unaffectedTurn.kinds.length, r.mine.hand.length], ['Sylvan Sagequoia', true, 3, 0]);
  const at = (phase, more = {}) => room({ ...r.mine, graveyard: [trap], ...more }, board(), { phase });
  const names = (a, b) => findTriggers(a, b, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name);
  assert.deepEqual(names(at('main2'), at('end')), ['Sylvan Blessing']);
  assert.deepEqual(names(at('main2', { m1: board().m1 }), at('end', { m1: board().m1 })), []);
  const go = (more) => applyStep({ mine: r.mine, theirs: board(), step: { ...steps('Sylvan Blessing', 1)[0], ...more }, picks: [{ card: up, side: 'mine', zone: 'monsters', index: 1 }], me: 'yugi', opponent: 'kaiba', turn: 3 }).toDeck[0];
  assert.deepEqual([go({ top: true }).top, go({ top: true }).bottom, go({}).bottom, go({}).card.blessed], [true, undefined, true, undefined]);
});

test('Elfuria and Elfobia hold both players to the revealed Level for the right time', () => {
  const lock = (kind, turn, more = {}) => ({ by: 'yugi', both: true, turn, kind, source: 'Fairy', level: 4, from: 3, ...more });
  const xyz = (turn, level, type = 'Effect Monster') => xyzLevelLock({ turn, locks: [3, 4].map((t) => lock('xyzLevel', t)) }, 'kaiba', card('A', { level, type }));
  assert.deepEqual([!!xyz(3, 5), !!xyz(4, 3), xyz(4, 4), xyz(5, 5), xyz(3, 5, 'XYZ Monster')], [true, true, null, null, null]);
  const use = (turn, phase, level, type = 'Effect Monster') => lockProblems(room(board(), board(), { turn, phase, turnPlayer: turn === 3 ? 'yugi' : 'kaiba', locks: [3, 4].map((t) => lock('levelEffects', t, { untilMain1: true })) }), 'kaiba', { kind: 'activate', card: card('A', { level, type }), zone: 'monsters' }).length;
  assert.deepEqual([use(3, 'end', 5), use(4, 'main1', 5), use(4, 'battle', 5), use(4, 'main1', 4), use(4, 'main1', 5, 'XYZ Monster'), use(5, 'main1', 5)], [1, 1, 0, 0, 0, 0]);
  // The bot keeps to it as well.
  const pair = [card('A', { level: 4, atk: 100 }), card('B', { level: 4, atk: 100 })], extra = [card('Big', { type: 'XYZ Monster', frameType: 'xyz', level: 4, atk: 2500, desc: '2 Level 4 monsters' })];
  const bot = (level) => chooseExtraSummon({ me: board({ m: pair }), them: board(), extra, duel: { turn: 3, locks: [lock('xyzLevel', 3, { level })] }, username: 'kaiba' });
  assert.deepEqual([!!bot(4), bot(5)], [true, null]);
  for (const name of ['Mystical Fairy Elfuria', 'Ghost Fairy Elfobia']) assert.deepEqual([steps(name)[0].reveal, steps(name)[1].extra.level], [true, 'ofLast']);
});

test('Exchange of the Spirit swaps graveyards and Decks, once per Duel, and nothing counts as sent', () => {
  const fill = (n, tag, user, more = {}) => Array.from({ length: n }, (_, i) => card(`${tag}${i}`, { user, exists: false, ...more }));
  const trap = real('Exchange of the Spirit'), fusion = card('Fused', { type: 'Fusion Monster', frameType: 'fusion', exists: false });
  const before = room(board({ s: [trap], graveyard: [...fill(15, 'g', 'yugi'), fusion], lifePoints: 8000 }), board({ graveyard: fill(15, 'k', 'kaiba') }));
  const mine = { mainDeck: fill(3, 'd', 'yugi'), extraDeck: [] }, theirs = { mainDeck: fill(4, 'e', 'kaiba'), extraDeck: [] }, next = structuredClone(before);
  const ask = (r) => applySpecial({ room: r, mine, theirs, username: 'yugi', request: { name: 'Exchange of the Spirit', id: trap.id } });
  const short = structuredClone(before); short.guestBoard.graveyard.pop();
  assert.throws(() => ask(short), /15 or more/);
  ask(next);
  assert.deepEqual([mine.mainDeck.length, mine.extraDeck.map((c) => c.name), next.hostBoard.graveyard.map((c) => c.name), next.hostBoard.lifePoints], [15, ['Fused'], ['d0', 'd1', 'd2', 'Exchange of the Spirit'], 7000]);
  assert.deepEqual([theirs.mainDeck.length, next.guestBoard.graveyard.length], [15, 4]);
  assert.deepEqual(findTriggers(before, next, { me: 'yugi', board: 'hostBoard' }), []);
  const settled = applyRoomRules(before, next, { writer: 'yugi', trusted: true });
  assert.deepEqual([settled.hostBoard.graveyard.length, settled.duel.exchanged], [4, ['yugi']]);
  next.hostBoard.st[1] = trap; // a second copy
  assert.throws(() => ask(next), /per Duel/);
  const effect = parseActions(trap).effects[0];
  assert.ok(boardNeedsProblem(effect, short.hostBoard, short.guestBoard, trap));
  assert.equal(boardNeedsProblem(effect, before.hostBoard, before.guestBoard, trap), null);
  assert.ok(usedAlready(settled.duel, 'yugi', trap, effect, null));
});
