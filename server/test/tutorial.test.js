import { test as run } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { CARDS, isLost, makeBoard, judge, movesOn, play, reasonFor, refuse, tributeZones, zoneOf } = await import('../../src/tutorial/engine.js').catch(missing);
const { UNITS, LESSONS, lessonStatus, afterLesson, unlockedBy, finishText } = await import('../../src/tutorial/lessons.js').catch(missing);
const test = (name, body) => run(name, { skip: !LESSONS }, body);

// Every way to play a board out: the winning lines, without the moves that change nothing.
const nameOf = (board, move) => {
  if (move.type === 'summon') return `${move.how} ${move.card}`;
  if (move.type === 'turn') return `turn ${board.mine[move.zone].k}`;
  if (move.type === 'end') return 'end';
  return `${board.mine[move.from].k}>${move.to === null ? 'vex' : board.foe[move.to].k}`;
};
function wins(board, seen = new Map()) {
  if (!board.vex) return [[]];
  if (isLost(board)) return [];
  const key = JSON.stringify(board);
  if (!seen.has(key)) seen.set(key, movesOn(board).flatMap((move) => wins(play(board, move).board, seen).map((line) => [nameOf(board, move), ...line])));
  return seen.get(key);
}

// The move a step asks for.
function wanted(step, board) {
  const foe = board.foe.findIndex(Boolean);
  if (step.act === 'end') return { type: 'end' };
  if (step.act === 'turn' || step.why === 'freshSet') return { type: 'turn', zone: zoneOf(board.mine, step.card) };
  if (step.act === 'summon' || step.why === 'summoned' || step.why === 'tributes') return { type: 'summon', card: step.card, zone: board.mine.findIndex((m) => !m), how: step.how || 'atk' };
  return { type: 'attack', from: zoneOf(board.mine, step.card), to: foe < 0 ? null : foe };
}

test('every lesson can be played from start to finish', () => {
  for (const lesson of LESSONS) {
    let board = null;
    lesson.steps.forEach((step, i) => {
      const at = `${lesson.id} step ${i}`;
      if (step.board) board = step.board;
      assert.ok(board && step.say && step.who && step.mood, at);
      if (step.ask) assert.ok(step.ask.options[step.ask.answer] && step.ask.why, at);
      else if (step.order) assert.deepEqual([...step.order.shown].sort(), step.order.items.map((_, n) => n), at);
      else if (step.act === 'read' || step.act === 'pick') assert.ok(board.hand.includes(step.card) && step.wrong, at);
      else if (step.act === 'solve') assert.ok(wins(board).length && step.lose, at);
      else if (step.act) {
        const verdict = judge(step, board, wanted(step, board));
        assert.equal(verdict.ok, true, at);
        assert.ok(step.wrong && (step.act !== 'summon' || step.wrongHow), at);
        board = verdict.board;
      }
    });
  }
});

test('the picks are right: highest ATK, then highest DEF', () => {
  const steps = LESSONS.find((l) => l.id === 'read').steps;
  const hand = steps[0].board.hand;
  const best = (stat) => [...hand].sort((a, b) => CARDS[b][stat] - CARDS[a][stat])[0];
  assert.deepEqual(steps.filter((s) => s.act === 'pick').map((s) => s.card), [best('atk'), best('def')]);
});

test('each board to solve has one answer', () => {
  const solve = (id) => new Set(wins(LESSONS.find((l) => l.id === id).steps.find((s) => s.act === 'solve').board).map((line) => line.join(', ')));
  assert.deepEqual([...solve('path')], ['raider>ox, celtic>vex']);
  assert.deepEqual([...solve('first-blood')], ['atk raider, raider>doll, celtic>vex']);
  assert.ok([...solve('surprise')].every((line) => line.includes('atk raider') && line.includes('raider>vex') && line.includes('celtic>vex')));
});

test('Hold the Line needs both walls and then the dragon', () => {
  const lines = wins(LESSONS.find((l) => l.id === 'three-turns').steps.find((s) => s.act === 'solve').board);
  const plays = new Set(lines.map((line) => line.filter((m) => /^(atk|set) /.test(m)).join(', ')));
  assert.deepEqual([...plays].sort(), ['set elf, set soldier, atk dragon', 'set soldier, set elf, atk dragon']);
});

test('Vex’s turn: walls hold, weak defenders fall without damage, an empty field is hit', () => {
  const end = (mine, foe = 'raider') => play(makeBoard({ mine, foe: { 2: foe }, positions: true, turns: 3 }), { type: 'end' });
  let r = end({ 1: { k: 'elf', pos: 'set' } });
  assert.deepEqual([r.board.vex, r.board.you, r.attack, r.board.mine[1].pos], [7900, 8000, { from: 2, to: 1, flipped: true }, 'def']);
  r = end({ 1: { k: 'fang', pos: 'def' } });
  assert.deepEqual([r.board.vex, r.board.you, r.lost, r.board.mine[1]], [8000, 8000, true, null]);
  r = end({ 1: 'soldier', 3: { k: 'elf', pos: 'def' } });
  assert.deepEqual([r.board.you, r.lost, r.attack.to], [7400, true, 1], 'he goes for the weak attacker');
  assert.equal(end({}).board.you, 6100);
  assert.equal(end({ 1: 'skull' }).attack, null, 'he doesn’t attack something stronger');
  assert.equal(r.board.turn, 2);
});

test('positions and Tributes', () => {
  const board = makeBoard({ mine: { 0: { k: 'celtic', pos: 'set' }, 3: 'fang' }, hand: ['skull', 'dragon', 'ox'], positions: true });
  const flipped = play(board, { type: 'turn', zone: 0 }).board;
  assert.equal(flipped.mine[0].pos, 'atk');
  assert.equal(refuse(flipped, { type: 'turn', zone: 0 }), 'moved');
  assert.deepEqual(tributeZones(board, 'skull', 3), [3], 'the monster it was dropped on');
  const big = play(flipped, { type: 'summon', card: 'dragon', zone: 1, how: 'atk' }).board;
  assert.deepEqual(big.mine.map((m) => m && m.k), [null, 'dragon', null, null, null]);
  assert.equal(refuse(big, { type: 'summon', card: 'ox', zone: 0, how: 'atk' }), 'summoned');
  assert.equal(refuse(big, { type: 'turn', zone: 1 }), 'fresh');
  const one = makeBoard({ mine: { 0: 'fang' }, hand: ['dragon'] }), move = { type: 'summon', card: 'dragon', zone: 1, how: 'atk' };
  assert.equal(refuse(one, move), 'tributes');
  assert.equal(reasonFor(one, move, 'tributes'), 'Blue-Eyes White Dragon is Level 8. It needs 2 Tributes, and you have 1.');
  assert.equal(refuse(one, { type: 'turn', zone: 0 }), 'gone', 'positions aren’t part of Unit 1');
  assert.equal(refuse(one, { type: 'end' }), 'gone');
});

test('battles: the difference, a tie, and a direct attack', () => {
  const fight = (mine, foe) => play(makeBoard({ mine: { 0: mine }, foe: foe ? { 4: foe } : {} }), { type: 'attack', from: 0, to: foe ? 4 : null });
  let r = fight('raider', 'ox');
  assert.deepEqual([r.board.vex, r.board.you, r.beat, r.lost], [7800, 8000, true, false]);
  r = fight('celtic', 'ox');
  assert.deepEqual([r.board.vex, r.board.you, r.beat, r.lost], [8000, 7700, false, true]);
  r = fight('raider', 'gemini');
  assert.deepEqual([r.board.vex, r.board.you, r.beat, r.lost, r.hurt], [8000, 8000, true, true, null]);
  assert.equal(fight('ox').board.vex, 6300);
});

test('the slip of the tongue is only for the first win', () => {
  const end = (before, firstTry) => finishText('first-blood', before, afterLesson('first-blood', before, firstTry));
  assert.equal(end([], false), 'You beat Anton - I mean Vex.');
  assert.equal(end([], true), 'You beat Anton - I mean Vex. First try, so all of Unit 1 is complete.');
  assert.equal(end(['first-blood'], false), 'You beat Vex.');
  assert.equal(finishText('three-turns', ['first-blood'], afterLesson('three-turns', ['first-blood'], true)), 'You beat Vex. First try, so all of Unit 2 is complete.');
  assert.equal(finishText('zero', [], ['zero']), 'Zero Means Zero: done.');
});

test('illegal moves are stopped', () => {
  const board = makeBoard({ mine: { 0: 'ox' }, foe: { 1: 'doll' }, hand: ['fang', 'raider'] });
  assert.equal(refuse(board, { type: 'attack', from: 0, to: null }), 'guarded');
  assert.equal(refuse(board, { type: 'summon', card: 'fang', zone: 0, how: 'atk' }), 'taken');
  const { board: after } = play(board, { type: 'summon', card: 'fang', zone: 1, how: 'set' });
  assert.equal(refuse(after, { type: 'summon', card: 'raider', zone: 2, how: 'set' }), 'summoned');
  assert.equal(refuse(after, { type: 'attack', from: 1, to: 1 }), 'faceDown');
  assert.equal(board.hand.length, 2, 'the board before is unchanged');
  const lost = judge({ act: 'solve' }, makeBoard({ vex: 1600, mine: { 1: 'celtic' }, foe: { 2: 'ox' } }), { type: 'attack', from: 1, to: 2 });
  assert.equal(lost.stuck, true);
});

test('lessons open one by one, and a first-try win skips the unit', () => {
  assert.equal(lessonStatus('zero', []), 'open');
  assert.equal(lessonStatus('read', []), 'locked');
  assert.equal(lessonStatus('read', ['zero']), 'open');
  assert.equal(lessonStatus('first-blood', []), 'open');
  assert.deepEqual(afterLesson('zero', [], true), ['zero']);
  assert.deepEqual(afterLesson('first-blood', ['zero'], false), ['zero', 'first-blood']);
  assert.deepEqual(unlockedBy([], ['zero']), { finished: ['zero'], opened: ['read'] });
  assert.deepEqual(unlockedBy(['zero'], ['zero']), { finished: [], opened: [] }, 'playing a lesson again unlocks nothing');
  assert.deepEqual(unlockedBy(['zero'], afterLesson('first-blood', ['zero'], false)).opened, ['shields'], 'beating Vex opens the next unit');
  assert.equal(lessonStatus('shields', []), 'locked');
  assert.equal(lessonStatus('three-turns', []), 'open');
  assert.equal(afterLesson('first-blood', [], true).length, UNITS[0].lessons.length);
});

run('card numbers match the card library', { skip: !CARDS || !fs.existsSync(new URL('../data/card-library/cards.json', import.meta.url)) }, () => {
  const file = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
  const all = Array.isArray(file) ? file : file.cards || Object.values(file);
  for (const card of Object.values(CARDS)) {
    const real = all.find((c) => c.id === card.id);
    assert.deepEqual([card.name, card.atk, card.def, card.level, card.kind], [real.name, real.atk, real.def, real.level, real.race]);
  }
});
