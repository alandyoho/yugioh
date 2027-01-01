import { test as run } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { answerCard, answersTo, atkOf, CARDS, isLost, makeBoard, judge, movesOn, nextPhase, callsFor, findsFor, hitsFor, play, reasonFor, refuse, tributeZones, vexEvent, vexPlay, tricksFor, zoneOf } = await import('../../src/tutorial/engine.js').catch(missing);
const { UNITS, LESSONS, lessonStatus, afterLesson, unlockedBy, finishText } = await import('../../src/tutorial/lessons.js').catch(missing);
const { repliesOf, openChain, addLink, vexReply, runChain, resolveChain, speedOf } = await import('../../src/tutorial/chain.js').catch(missing);
const { materialsWrong } = await import('../../src/tutorial/extra.js').catch(missing);
const { offerWrong } = await import('../../src/tutorial/extra.js').catch(missing);
const { questionsOf, reviewOf } = await import('../../src/tutorial/reviews.js').catch(missing);
const rematch = await import('../../src/tutorial/rematch.js').catch(missing);
const { oddsOf, mixOdds, dealHand } = await import('../../src/tutorial/deck.js').catch(missing);
const test = (name, body) => run(name, { skip: !LESSONS }, body);

// Every way to play a board out: the winning lines, without the moves that change nothing.
const nameOf = (board, move) => plainName(board, move) + (move.replies?.some(Boolean) ? ` + ${move.replies.filter(Boolean).join(' + ')}` : '');
const plainName = (board, move) => {
  if (move.type === 'effect') return move.target ? `tribute ${board.mine[move.target.zone].k}` : `effect ${board.mine[move.zone].k}`;
  if (move.type === 'cast' && move.pay) return `cast ${move.card} - ${move.pay}`;
  if (move.type === 'cast' && move.find) return `cast ${move.card} - ${move.find}`;
  if (move.type === 'summon') return `${move.how} ${move.card}${move.call ? ` + ${move.call}` : ''}`;
  if (move.type === 'special') return `${move.card} (${move.zones.map((z) => board.mine[z].k).sort().join(' + ')})`;
  if (move.type === 'turn') return `turn ${board.mine[move.zone].k}`;
  if (['end', 'next', 'draw'].includes(move.type)) return move.type;
  if (move.type === 'cast' || move.type === 'place') return `${move.type} ${move.card}`;
  if (move.type === 'activate') return `cast ${board.back[move.zone].k}${move.pay || move.find ? ` - ${move.pay || move.find}` : ''}`;
  if (move.type === 'calloff') return 'call off';
  return `${board.mine[move.from].k}>${move.to === null ? 'vex' : board.foe[move.to].k}${move.tricks ? ` with ${move.tricks.join(' then ')}` : ''}`;
};
function wins(board, seen = new Map()) {
  if (!board.vex) return [[]];
  if (isLost(board)) return [];
  const key = JSON.stringify(board);
  if (!seen.has(key)) seen.set(key, movesOn(board).flatMap((move) => wins(play(board, move).board, seen).map((line) => [nameOf(board, move), ...line])));
  return seen.get(key);
}

// The ways through a "survive" step: what was played before ending the turn, and what answered Vex.
function survivals(step, board, line = []) {
  const found = new Set();
  for (const move of movesOn(board)) {
    if (move.type !== 'end') {
      for (const way of survivals(step, play(board, move).board, move.type === 'next' ? line : [...line, nameOf(board, move)])) found.add(way);
      continue;
    }
    const tries = [[]];
    for (let b = board, event = vexEvent(b), i = 0; event; b = vexPlay(b, event).board, event = vexEvent(b), i += 1) {
      for (const z of answersTo(b, event)) tries.push([...Array(i).fill(null), z]);
    }
    for (const answers of tries) if (judge(step, board, { type: 'end', answers }).ok) found.add([...line].sort().join(', ') + (answers.length ? ' + answer' : ''));
  }
  return found;
}

// The move a step asks for.
function wanted(step, board) {
  if (step.respond) return { ...wanted({ ...step, respond: null }, board), replies: step.respond };
  if (step.act === 'answer') return { type: 'answer', card: step.card };
  const foe = board.foe.findIndex(Boolean);
  if (step.act === 'end') {
    const answers = [];
    for (let b = board, event = vexEvent(b); event; b = vexPlay(b, event, answers.at(-1)).board, event = vexEvent(b)) answers.push(step.letIn ? null : answersTo(b, event)[0] ?? null);
    assert.deepEqual([...new Set(answers.filter((z) => z !== null).map((z) => answerCard(board, z)))], step.answer ? [step.answer] : [], 'he can be answered exactly when the lesson says so');
    return { type: 'end', answers };
  }
  if (step.with && CARDS[step.card].makes) {
    const zones = step.with.map((k) => zoneOf(board.mine, k)).filter((z) => z >= 0);
    return { type: 'cast', card: step.card, zone: 2, offer: { zones, hand: step.with.filter((k) => zoneOf(board.mine, k) < 0) } };
  }
  if (step.with) { const zones = step.with.map((k) => zoneOf(board.mine, k)); return { type: 'special', card: step.card, zones, zone: zones[0] ?? board.mine.findIndex((m) => !m) }; }
  if (step.act === 'draw' || step.why === 'firstDraw') return { type: 'draw' };
  if (step.act === 'discard') return { type: 'discard', card: board.hand[0] };
  if (step.act === 'cast' || step.act === 'place') return { type: step.act, card: step.card, zone: 2, target: step.target ? { side: 'mine', zone: zoneOf(board.mine, step.target) } : null };
  if (step.why === 'noCost') return { type: 'cast', card: step.card, zone: 2 };
  if (step.why === 'protected') return { type: 'cast', card: step.card, zone: 2, target: { side: 'foe', zone: zoneOf(board.foe, step.target) } };
  if (step.act === 'effect' || step.why === 'once') return { type: 'effect', zone: zoneOf(board.mine, step.card), target: step.target ? { side: 'mine', zone: zoneOf(board.mine, step.target) } : null };
  if (step.why === 'freshTrap') return { type: 'activate', zone: zoneOf(board.back, step.card) };
  if (step.act === 'turn' || step.why === 'freshSet') return { type: 'turn', zone: zoneOf(board.mine, step.card) };
  if (step.act === 'summon' || step.why === 'summoned' || step.why === 'tributes' || step.why === 'ritual') return { type: 'summon', card: step.card, zone: board.mine.findIndex((m) => !m), how: step.how || 'atk', ...(step.call && { call: step.call }) };
  return { type: 'attack', from: zoneOf(board.mine, step.card), to: foe < 0 ? null : foe, ...(step.use && { tricks: step.use }) };
}

test('a lesson has one coach from start to finish: Juno, or Han standing in', () => {
  for (const lesson of LESSONS) {
    const coach = lesson.coach || 'juno';
    for (const step of lesson.steps) {
      assert.ok(['vex', coach].includes(step.who), `${lesson.id}: ${step.who} says “${step.say}”`);
      for (const line of [step.lose, step.short]) if (line) assert.ok(['vex', coach].includes(line[0]), lesson.id);
    }
  }
  assert.deepEqual(LESSONS.filter((l) => l.coach).map((l) => l.id), ['price', 'cards-are-fuel', 'better-together', 'straight-through', 'keep-the-pressure']);
});

test('every lesson can be played from start to finish', () => {
  for (const lesson of LESSONS) {
    let board = null;
    lesson.steps.forEach((step, i) => {
      const at = `${lesson.id} step ${i}`;
      if (step.board) board = step.board;
      assert.ok(board && step.say && step.who && step.mood, at);
      if (step.ask) assert.ok(step.ask.options[step.ask.answer] && step.ask.why, at);
      else if (step.order) assert.deepEqual([...step.order.shown].sort(), step.order.items.map((_, n) => n), at);
      else if (step.deal) assert.ok(step.deal.why && step.deal.decks.every((d, n) => n === step.deal.answer || d.wrong), at);
      else if (step.trim) assert.ok(step.trim.why && step.trim.keepAny && Object.keys({ ...step.trim.out, ...step.trim.keep }).every((k) => step.trim.cards.includes(k)) && Object.values(step.trim.out).every(Boolean), at);
      else if (step.act === 'read' || step.act === 'pick') assert.ok(board.hand.includes(step.card) && step.wrong, at);
      else if (step.act === 'solve') assert.ok(wins(board).length && step.lose, at);
      else if (step.act === 'survive') {
        assert.ok(survivals(step, board).size && step.lose && step.hint, at);
      } else if (step.act) {
        while ((step.act === 'phase' && nextPhase(board) !== step.to) || (step.act === 'end' && board.phase && board.phase !== 'end')) {
          const on = judge(step, board, { type: 'next' });
          assert.equal(on.ok, null, at);
          board = on.board;
        }
        if (step.act === 'phase') { const there = judge(step, board, { type: 'next' }); assert.equal(there.ok, true, at); board = there.board; return; }
        const verdict = judge(step, board, wanted(step, board));
        assert.equal(verdict.ok, true, at);
        if (step.respond) {
          assert.ok(step.wrongReply, at);
          assert.equal(judge(step, board, { ...wanted(step, board), replies: step.respond.map((k) => (k ? null : 'any')) }).ok, false, `${at}: another answer isn’t accepted`);
        }
        assert.ok((step.wrong || step.act === 'answer') && (!['summon', 'cast'].includes(step.act) || step.wrongHow) && (!step.target || step.act === 'refused' || step.wrongTarget) && (!step.call || step.wrongCall), at);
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

test('Trap Sprung needs all three Spells before the attack', () => {
  const board = LESSONS.find((l) => l.id === 'trap-sprung').steps.find((s) => s.act === 'solve').board;
  const lines = new Set(wins(board).map((line) => line.filter((m) => !m.startsWith('place')).join(', ')));
  assert.equal(lines.size, 6, 'any order');
  for (const line of lines) {
    assert.deepEqual(line.split(', ').slice(0, 3).sort(), ['cast fissure', 'cast nuzzler', 'cast typhoon']);
    assert.ok(line.endsWith('ox>vex'));
  }
  const hasty = judge({ act: 'solve' }, board, { type: 'attack', from: 2, to: 2 });
  assert.deepEqual([hasty.stuck, hasty.trapped, hasty.board.mine[2]], [true, 2, null]);
});

test('Spells: burn, equips that leave with their monster, and what Fissure picks', () => {
  const board = makeBoard({ mine: { 0: 'fang' }, foe: { 1: 'raider', 3: { k: 'soldier', pos: 'def' } }, hand: ['nuzzler', 'fissure', 'ookazi', 'typhoon', 'armor'], spells: true });
  const cast = (b, card, zone, target = null) => play(b, { type: 'cast', card, zone, target }).board;
  assert.equal(cast(board, 'ookazi', 0).vex, 7200);
  assert.deepEqual(cast(board, 'fissure', 0).foe.map((m) => m && m.k), [null, 'raider', null, null, null]);
  const big = cast(board, 'nuzzler', 4, { side: 'mine', zone: 0 });
  assert.deepEqual([atkOf(big.mine[0]), big.back[4].on], [1900, 0]);
  const tie = play(big, { type: 'attack', from: 0, to: 1 }).board;
  assert.deepEqual([tie.mine[0], tie.foe[1], tie.back[4]], [null, null, null]);
  assert.equal(refuse(board, { type: 'cast', card: 'typhoon', zone: 0 }), 'noTarget');
  assert.equal(refuse(board, { type: 'cast', card: 'armor', zone: 0 }), 'trapFromHand');
  assert.equal(refuse(big, { type: 'place', card: 'armor', zone: 4 }), 'taken');
});

test('Set cards: not the same turn, and only at their moment', () => {
  const board = makeBoard({ mine: { 2: 'celtic' }, foe: { 2: 'raider' }, hand: ['armor', 'rush', 'hole', 'fissure'], spells: true, turns: 9 });
  let b = board;
  ['armor', 'rush', 'hole', 'fissure'].forEach((card, zone) => { b = play(b, { type: 'place', card, zone }).board; });
  assert.deepEqual([0, 1, 2, 3].map((zone) => refuse(b, { type: 'activate', zone })), ['freshTrap', 'freshQuick', 'freshTrap', null]);
  assert.deepEqual(answersTo(b, vexEvent(b)), [0, 1], 'not Trap Hole, on an attack');
  const armor = play(b, { type: 'end', answer: 0 }), rush = play(b, { type: 'end', answer: 1 }), none = play(b, { type: 'end' });
  assert.deepEqual([armor.board.foe[2], armor.board.you, armor.board.back[0]], [null, 8000, null]);
  assert.deepEqual([rush.board.vex, rush.board.foe[2], atkOf(rush.board.mine[2])], [7800, null, 1400], 'the boost ends with the turn');
  assert.deepEqual([none.board.you, none.board.mine[2]], [7500, null]);
  assert.equal(refuse(none.board, { type: 'activate', zone: 0 }), 'notYet');
  assert.equal(refuse(armor.board, { type: 'activate', zone: 1 }), null);
  assert.deepEqual(answersTo(b, { type: 'summon', card: 'kuriboh', zone: 0 }), []);
  assert.deepEqual(answersTo(b, { type: 'summon', card: 'ox', zone: 0 }), [2]);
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

const stepOf = (id, act) => { const { steps } = LESSONS.find((l) => l.id === id); const at = steps.findIndex((s) => s.act === act); return { ...steps[at], board: steps.slice(0, at + 1).findLast((s) => s.board).board }; };

test('phases: what each one allows, and the hand limit', () => {
  let b = makeBoard({ deck: ['ox', 'elf'], hand: ['fissure', 'rush', 'fang'], mine: { 0: 'celtic' }, foe: { 0: 'doll' }, phase: 'draw', spells: true, turns: 9 });
  const go = () => { b = play(b, { type: 'next' }).board; };
  const attack = { type: 'attack', from: 0, to: 0 }, summon = { type: 'summon', card: 'fang', zone: 1, how: 'atk' };
  assert.equal(refuse(b, { type: 'next' }), 'mustDraw');
  b = play(b, { type: 'draw' }).board;
  assert.deepEqual([b.hand.at(-1), b.deck, refuse(b, { type: 'draw' }), refuse(b, summon)], ['ox', ['elf'], 'drawn', 'phaseMain']);
  go(); go();
  assert.deepEqual([b.phase, refuse(b, attack), refuse(b, summon), refuse(b, { type: 'end' })], ['main1', 'phaseAttack', null, 'notEnd']);
  go();
  assert.deepEqual([refuse(b, attack), refuse(b, summon), refuse(b, { type: 'cast', card: 'fissure', zone: 0 }), refuse(b, { type: 'cast', card: 'rush', zone: 0 })], [null, 'phaseMain', 'phaseMain', null]);
  go();
  assert.deepEqual([b.phase, refuse(b, attack), refuse(b, summon)], ['main2', 'phaseAttack', null]);
  go();
  const after = play(b, { type: 'end' }).board;
  assert.deepEqual([after.phase, after.drawn, after.turn, after.foeStep], ['draw', false, 2, undefined]);
  const full = makeBoard({ hand: ['ox', 'elf', 'fang', 'doll', 'skull', 'dragon', 'rush'], phase: 'end', turns: 9 });
  assert.equal(refuse(full, { type: 'end' }), 'handLimit');
  assert.equal(refuse(play(full, { type: 'discard', card: 'rush' }).board, { type: 'end' }), null);
});

test('going first: no draw, no Battle Phase, until the next turn', () => {
  const b = makeBoard({ deck: ['ox'], mine: { 0: 'fang' }, phase: 'main1', first: true, turns: 9 });
  assert.deepEqual([nextPhase(b), refuse(b, { type: 'attack', from: 0, to: null }), refuse({ ...b, phase: 'draw' }, { type: 'draw' })], ['end', 'firstAttack', 'firstDraw']);
  const later = play({ ...b, phase: 'end' }, { type: 'end' }).board;
  assert.deepEqual([refuse(later, { type: 'draw' }), nextPhase({ ...later, phase: 'main1' })], [null, 'battle']);
});

test('Vex can Tribute, Summon and attack in one turn, and a face-down monster is turned over', () => {
  const b = makeBoard({ mine: { 2: 'raider' }, foe: { 2: { k: 'soldier', pos: 'set' } }, back: { 0: 'armor' }, spells: true, turns: 9, plays: [{ k: 'skull', tribute: true, attacks: true }] });
  const hit = play(b, { type: 'attack', from: 2, to: 2 });
  assert.deepEqual([hit.board.you, hit.board.foe[2].pos, hit.board.mine[2].k], [7900, 'def', 'raider']);
  const saved = play(hit.board, { type: 'end', answers: [null, 0] }), lost = play(hit.board, { type: 'end' });
  assert.deepEqual([saved.board.foe[2], saved.board.mine[2].k, saved.board.you], [null, 'raider', 7900]);
  assert.deepEqual([lost.board.foe[2].k, lost.board.mine[2], lost.board.you], ['skull', null, 7300]);
});

test('Unit 4’s boards to win: Dark Hole before the Summon, and Fissure for both attacks', () => {
  const plays = (id) => [...new Set(wins(stepOf(id, 'solve').board).map((line) => line.filter((m) => m !== 'next' && !m.startsWith('place')).join(', ')))];
  assert.ok(plays('cards-are-fuel').length && plays('cards-are-fuel').every((l) => l.endsWith('cast darkhole, atk raider, raider>vex')), 'Fissure first also works, but wastes a card');
  assert.ok(plays('win-or-survive').length && plays('win-or-survive').every((l) => /cast fissure/.test(l) && /celtic>vex/.test(l) && /raider>vex/.test(l)));
  const { board } = stepOf('cards-are-fuel', 'solve');
  const summoned = judge({ act: 'solve' }, board, { type: 'summon', card: 'raider', zone: 2, how: 'atk' });
  assert.equal(summoned.ok, null, 'the mistake can be played out');
  assert.equal(judge({ act: 'solve' }, summoned.board, { type: 'cast', card: 'darkhole', zone: 2 }).stuck, true);
});

test('Unit 4’s turns to survive', () => {
  const open = survivals(stepOf('going-first', 'survive'), stepOf('going-first', 'survive').board);
  assert.ok(open.has('set elf') && open.has('atk raider, place armor + answer'), [...open].join(' | '));
  assert.ok(!open.has('') && !open.has('atk raider') && !open.has('set raider') && !open.has('atk elf'));
  const low = survivals(stepOf('win-or-survive', 'survive'), stepOf('win-or-survive', 'survive').board);
  assert.deepEqual([...low].sort(), ['set fang', 'set raider']);
  const rash = judge({ act: 'survive' }, makeBoard({ you: 500, mine: { 0: 'raider' }, foe: { 2: 'skull' }, phase: 'battle', turns: 9 }), { type: 'attack', from: 0, to: 2 });
  assert.equal(rash.stuck, true, 'losing on your own turn counts too');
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
  for (const card of Object.values(CARDS).filter((c) => !c.token)) {
    const real = all.find((c) => c.id === card.id);
    if (card.sort) assert.deepEqual([card.name, card.kind, card.desc], [real.name, `${real.race} ${real.type.replace(' Card', '')}`, real.desc]);
    else assert.deepEqual([card.name, card.atk, card.def, card.level || card.rank, card.kind], [real.name, real.atk, real.def, real.level, real.race]);
    if (card.sort) continue;
    if (card.effect) assert.equal(card.desc, real.desc);
    assert.deepEqual([!!card.tuner, card.from], [/Tuner/.test(real.type), /(XYZ|Synchro|Fusion)/.exec(real.type)?.[1].toLowerCase()]);
    if (card.fuse) assert.deepEqual(card.fuse.map((k) => CARDS[k].name), [...real.desc.matchAll(/"([^"]+)"/g)].slice(0, 2).map((m) => m[1]));
  }
});

const { newDuel, take, legal, vexMove, vexAnswer, viewOf, answersFor, hintFor, yourMoves, YOUR_DECK, VEX_DECK, START_POINTS } = await import('../../src/tutorial/duel.js').catch(() => ({}));
const dice = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// A whole duel. choose(duel) makes your moves; answers: whether you use your Set cards on his turn.
function playOut(seed, choose, answers = true, each = () => {}) {
  let duel = newDuel(dice(seed));
  for (let n = 0; n < 3000 && !duel.over; n += 1) {
    const move = duel.who === 'vex' ? vexMove(viewOf(duel, 'vex')) : choose(duel);
    assert.ok(legal(duel, move), `seed ${seed}: ${duel.who} ${JSON.stringify(move)} in ${duel.phase}`);
    const answer = duel.who === 'vex' ? (answers ? answersFor(duel, move)[0] ?? null : null) : vexAnswer(duel, move);
    duel = take(duel, move, answer).duel;
    each(duel);
  }
  assert.ok(duel.over, `seed ${seed} never ended`);
  return duel;
}

test('the full duel: legal Decks, made of cards from the lessons', () => {
  for (const deck of [YOUR_DECK, VEX_DECK]) {
    assert.equal(deck.length, 40);
    for (const k of new Set(deck)) assert.ok(CARDS[k] && deck.filter((c) => c === k).length <= (k === 'darkhole' ? 1 : 3), k);
  }
  const met = new Set(LESSONS.flatMap((l) => l.steps).flatMap(({ board: b }) => (b ? [...b.hand, ...b.deck, ...[...b.mine, ...b.foe, ...b.back, ...b.foeBack].map((m) => m?.k)] : [])));
  assert.deepEqual([...new Set(YOUR_DECK)].filter((k) => !met.has(k)), []);
});

test('the full duel: every move is legal, no card appears or vanishes, and it always ends', () => {
  const whole = (d) => {
    assert.ok(d.you >= 0 && d.vex >= 0 && d.you <= START_POINTS && d.vex <= START_POINTS);
    for (const [deck, ...at] of [[YOUR_DECK, d.hand, d.deck, d.mine, d.back], [VEX_DECK, d.foeHand, d.foeDeck, d.foe, d.foeBack]]) {
      const left = at.flat().filter(Boolean).map((c) => c.k || c);
      for (const k of new Set(left)) assert.ok(left.filter((c) => c === k).length <= deck.filter((c) => c === k).length, k);
    }
  };
  for (let seed = 1; seed <= 150; seed += 1) {
    const roll = dice(seed + 9000);
    playOut(seed, (d) => { const moves = yourMoves(d); return moves[Math.floor(roll() * moves.length)]; }, true, whole);
    playOut(seed, (d) => hintFor(d).move, true, whole);
  }
});

test('the full duel: Vex can be beaten, but not by doing nothing', () => {
  const won = (choose, answers) => Array.from({ length: 300 }, (_, i) => playOut(i + 1, choose, answers).over.won).filter(Boolean).length / 300;
  const good = won((d) => hintFor(d).move);
  assert.ok(good > 0.6 && good < 0.85, `${good}`);
  const passing = won((d) => (d.phase === 'draw' && !refuse(d, { type: 'draw' }) ? { type: 'draw' } : d.phase !== 'end' ? { type: 'next' } : d.hand.length > 6 ? { type: 'discard', card: d.hand[0] } : { type: 'end' }));
  assert.equal(passing, 0);
});

test('the full duel: neither side sees what it shouldn’t', () => {
  const start = newDuel(dice(3), 'vex');
  const duel = { ...start, phase: 'main1', mine: [{ k: 'elf', pos: 'set', boost: 0, rush: 0 }, null, null, null, null], back: [{ k: 'armor' }, null, null, null, null] };
  const his = viewOf(duel, 'vex');
  assert.deepEqual([his.foe[0].k, his.foeBack[0].k], [null, null]);
  assert.ok([...his.foeHand, ...his.foeDeck, ...his.deck].every((k) => k === null));
  assert.deepEqual(his.hand, duel.foeHand);
});

test('the full duel: his Traps answer you, yours answer him, and an empty Deck loses', () => {
  const on = (k, pos = 'atk') => ({ k, pos, boost: 0, rush: 0 });
  const base = { ...newDuel(dice(5), 'you'), turn: 4, drawn: true };
  const summon = { type: 'summon', card: 'raider', zone: 0, how: 'atk' };
  const holed = { ...base, phase: 'main1', hand: ['raider'], foeBack: [null, { k: 'hole' }, null, null, null] };
  assert.equal(vexAnswer(holed, summon), 1);
  const gone = take(holed, summon, 1);
  assert.deepEqual([gone.used, gone.duel.mine[0], gone.duel.foeBack[1], gone.duel.summoned], ['hole', null, null, true]);
  assert.equal(vexAnswer(holed, { ...summon, how: 'set' }), null, 'Trap Hole can’t answer a Set');
  const his = { ...base, who: 'vex', phase: 'battle', foe: [on('skull'), null, null, null, null], mine: [on('raider'), null, null, null, null], back: [{ k: 'armor' }, { k: 'rush' }, null, null, null] };
  const attack = { type: 'attack', from: 0, to: 0 };
  assert.deepEqual(answersFor(his, attack), [0, 1]);
  assert.deepEqual([take(his, attack, 0).duel.foe[0], take(his, attack, 0).duel.you], [null, base.you]);
  assert.deepEqual([take(his, attack, 1).duel.foe[0], take(his, attack, 1).hurt, take(his, attack, 1).damage], [null, 'vex', 100]);
  assert.deepEqual([take(his, attack).hurt, take(his, attack).damage], ['you', 600]);
  assert.deepEqual(take({ ...base, phase: 'end', hand: [], foeDeck: [] }, { type: 'end' }).duel.over, { won: true, why: 'deck' });
});

test('winning the full duel finishes only that lesson', () => {
  assert.deepEqual(afterLesson('first-duel', ['zero'], true), ['zero', 'first-duel']);
  assert.equal(lessonStatus('first-duel', []), 'open');
});

// Unit 5: Chains.
const boardAt = (id, act, nth = 0) => {
  const { steps } = LESSONS.find((l) => l.id === id);
  const at = steps.map((s, i) => (s.act === act ? i : -1)).filter((i) => i >= 0)[nth];
  return { step: steps[at], board: steps.slice(0, at + 1).findLast((s) => s.board).board };
};
const playAt = (id, act, nth) => { const { step, board } = boardAt(id, act, nth); return play(board, { ...wanted(step, board) }); };
const statuses = (r) => r.steps.map((s) => `${r.chain[s.at].k} ${s.status}`);

test('Spell Speeds', () => {
  assert.deepEqual(['fissure', 'nuzzler', 'book', 'armor', 'gravity', 'jammer', 'tools'].map(speedOf), [1, 1, 2, 2, 2, 3, 3]);
});

test('Answer Back: the last card happens first, and ends the duel before Hinotama', () => {
  const won = playAt('answer-back', 'answer', 0), lost = playAt('answer-back', 'answer', 1);
  assert.deepEqual([won.board.vex, won.board.you, statuses(won)], [0, 500, ['desserts done']]);
  assert.deepEqual([lost.board.vex, lost.board.you], [1000, 0]);
});

test('Last In, First Out: Book of Moon leaves Rush Recklessly nothing to work on', () => {
  const won = playAt('last-in-first-out', 'attack', 0), lost = playAt('last-in-first-out', 'attack', 1);
  assert.deepEqual(statuses(won), ['book done', 'rush nothing']);
  assert.deepEqual([won.fought.foe[2].pos, won.board.foe[2], won.board.mine[2].k, won.board.you, won.board.vex], ['set', null, 'raider', 8000, 8000]);
  assert.deepEqual([lost.board.mine[2], lost.board.foe[2].k, lost.board.you], [null, 'ox', 7500]);
});

test('Destroyed isn’t negated, except for a card that has to stay on the field', () => {
  const typhoon = playAt('destroyed-isnt-cancelled', 'answer', 0), jammer = playAt('destroyed-isnt-cancelled', 'answer', 1), bind = playAt('destroyed-isnt-cancelled', 'answer', 2);
  assert.deepEqual([typhoon.board.you, statuses(typhoon)], [0, ['typhoon done', 'hinotama done']]);
  assert.deepEqual([jammer.board.you, jammer.board.hand, statuses(jammer)], [500, [], ['jammer done', 'hinotama negated']]);
  assert.deepEqual([bind.board.foeBack[2], statuses(bind)], [null, ['typhoon done', 'gravity nothing']]);
  const { board } = boardAt('destroyed-isnt-cancelled', 'answer', 2);
  const bound = play(board, { type: 'answer', card: 'gravity', replies: [null] }).board;
  assert.equal(refuse(bound, { type: 'attack', from: 2, to: null }), 'bound');
});

test('Speed Limits: only a Counter Trap answers a Counter Trap', () => {
  const { board } = boardAt('speed-limits', 'cast');
  let state = openChain(board, { type: 'cast', card: 'fissure', zone: 2 });
  state = addLink(state, vexReply(state));
  assert.deepEqual([state.chain.at(-1).k, state.board.foeHand], ['jammer', 0]);
  const { can, slow } = repliesOf(state);
  assert.deepEqual([can.map((l) => l.k), slow], [['tools'], ['desserts']]);
  const r = playAt('speed-limits', 'cast');
  assert.deepEqual([r.board.you, r.board.foe[2], statuses(r)], [500, null, ['tools done', 'jammer negated', 'fissure done']]);
  assert.deepEqual(repliesOf({ ...state, board: { ...state.board, you: 1000 } }).can, [], '1000 Life Points can’t all be paid');
  assert.deepEqual(r.board.back.map((m) => m && m.k), [null, 'desserts', null, null, null], 'used cards leave the field');
});

test('Take the Bait and Chain Reaction have one way to win', () => {
  const lines = (id) => [...new Set(wins(boardAt(id, 'solve').board).map((line) => line.filter((m) => !m.startsWith('place')).join(', ')))];
  assert.deepEqual(lines('take-the-bait'), ['cast hinotama, cast fissure, raider>vex']);
  assert.deepEqual(lines('chain-reaction'), ['cast hinotama, cast fissure, raider>vex + tools']);
});

test('a losing order is called lost once the attack is over', () => {
  const { step, board } = boardAt('chain-reaction', 'solve');
  let b = play(board, { type: 'cast', card: 'fissure', zone: 0 }).board;
  assert.ok(b.foe[2], 'Fissure was negated');
  b = play(b, { type: 'cast', card: 'hinotama', zone: 0 }).board;
  const over = judge(step, b, { type: 'attack', from: 2, to: 2, replies: ['tools'] });
  assert.deepEqual([over.ok, over.stuck, over.board.vex], [false, true, 1200]);
  const armor = judge(step, b, { type: 'attack', from: 2, to: 2, replies: [null] });
  assert.deepEqual([armor.stuck, armor.lost, armor.board.mine[2]], [true, true, null]);
});

test('Chains keep every card: nothing appears twice or vanishes early', () => {
  for (const lesson of UNITS.find((u) => u.id === 'chains').lessons) for (const step of lesson.steps.filter((s) => s.board)) {
    for (const move of movesOn(step.board).filter((m) => m.replies)) {
      const r = runChain(step.board, move, move.replies);
      assert.equal(r.steps.at(-1)?.at ?? 0, 0, `${lesson.id}: every link resolves`);
      assert.ok([...r.board.back, ...r.board.foeBack].every((m) => !m || !m.up || CARDS[m.k].kind === 'Continuous Trap'), `${lesson.id}: used cards leave`);
      assert.ok(r.board.you >= 0 && r.board.vex >= 0);
    }
  }
  assert.deepEqual(resolveChain(openChain(makeBoard({ chains: true, mine: { 0: 'fang' } }), { type: 'attack', from: 0, to: null })), []);
});

// Unit 6: the Extra Deck.
const onField = (zones) => zones.filter(Boolean).map((m) => m.k);

test('materials: Levels, Tuners and Ranks', () => {
  const b = makeBoard({ mine: { 0: 'tune', 1: 'ox', 2: 'doll', 3: { k: 'pearl', under: [] }, 4: 'soldier' }, extra: ['pearl', 'gaia', 'archfiend'] });
  const ok = (k, zones) => materialsWrong(b, k, zones) === null;
  assert.deepEqual([ok('pearl', [1, 2]), ok('pearl', [0, 1]), ok('pearl', [1]), ok('pearl', []), ok('pearl', [1, 3])], [true, false, false, false, false]);
  assert.deepEqual([ok('archfiend', [0, 1]), ok('archfiend', [1, 4]), ok('archfiend', [0, 3]), ok('gaia', [0, 1]), ok('gaia', [0, 4]), ok('gaia', [0])], [true, false, false, false, true, false]);
  assert.match(materialsWrong(b, 'gaia', [0, 1]), /3 \+ 4 = 7/);
  assert.match(materialsWrong(b, 'archfiend', [0, 3]), /Rank/);
  assert.match(materialsWrong(b, 'blackskull', [0, 1]), /Polymerization/);
  assert.ok(!materialsWrong(makeBoard({ mine: { 0: 'ox', 1: { k: 'doll', pos: 'def' } }, extra: ['pearl'] }), 'pearl', [0, 1]), 'Defense Position is fine');
  assert.ok(materialsWrong(makeBoard({ mine: { 0: 'ox', 1: { k: 'doll', pos: 'set' } }, extra: ['pearl'] }), 'pearl', [0, 1]), 'face-down isn’t');
});

test('Extra Deck Summons: where the materials go, and the Normal Summon is left alone', () => {
  const b = makeBoard({ mine: { 1: 'ox', 3: 'doll' }, hand: ['tune'], extra: ['pearl', 'archfiend'] });
  const xyz = play(b, { type: 'special', card: 'pearl', zones: [3, 1], zone: 3 }).board;
  assert.deepEqual([xyz.mine[3].k, xyz.mine[3].under, xyz.mine[1], xyz.extra, xyz.summoned], ['pearl', ['doll', 'ox'], null, ['archfiend'], false]);
  assert.equal(refuse(xyz, { type: 'attack', from: 3, to: null }), null, 'it can attack right away');
  assert.deepEqual([b.extra.length, onField(b.mine)], [2, ['ox', 'doll']], 'the first board is untouched');
  assert.equal(refuse(xyz, { type: 'special', card: 'pearl', zones: [3], zone: 3 }), 'gone', 'only once');
});

test('Fusion: from the hand or the field, and only with the monsters it names', () => {
  const cast = { type: 'cast', card: 'poly', zone: 2, target: null };
  const hand = play(makeBoard({ hand: ['skull', 'poly', 'redeyes'], extra: ['blackskull'], spells: true }), cast).board;
  assert.deepEqual([hand.hand, onField(hand.mine), hand.extra, hand.back[2]], [[], ['blackskull'], [], null]);
  const field = play(makeBoard({ mine: { 0: 'ox', 1: 'fang', 2: 'skull', 3: 'elf', 4: 'doll' }, hand: ['poly', 'redeyes'], extra: ['blackskull'], spells: true }), cast).board;
  assert.deepEqual(onField(field.mine), ['ox', 'fang', 'blackskull', 'elf', 'doll'], 'a full field makes room');
  assert.equal(refuse(makeBoard({ hand: ['skull', 'poly', 'kuriboh'], extra: ['blackskull'], spells: true }), cast), 'noFusion');
});

test('Utopia: each material stops one attack, and without any it falls', () => {
  const { board } = boardAt('whats-underneath', 'end');
  const after = play(board, { type: 'end', answers: [7, 7] }).board;
  assert.deepEqual([after.you, after.mine[2].under, onField(after.foe), after.foe[1].hit], [500, [], ['dragon', 'skull'], false]);
  assert.equal(play(board, { type: 'end', answers: [null] }).board.you, 0, 'Blue-Eyes gets through');
  const one = play(board, { type: 'end', answers: [7, null] }).board;
  assert.deepEqual([one.you, one.mine[2], onField(one.foe)], [500, null, ['dragon']], 'Summoned Skull ties');
  const bare = makeBoard({ mine: { 2: { k: 'utopia', under: [] } }, foe: { 1: 'fang', 2: 'dragon' }, turns: 1 });
  const target = vexPlay(bare, { type: 'attack', from: 2, to: 2, flipped: false });
  assert.deepEqual([target.board.mine[2], target.board.you, target.damage], [null, 8000, 0]);
  assert.deepEqual(answersTo(bare, { type: 'attack', from: 2, to: 2 }), []);
});

test('Trap Hole catches a Normal Summon of 1000 ATK or more, and nothing else', () => {
  const { board } = boardAt('around-the-trap', 'solve');
  const summon = (card, how = 'atk') => play(board, { type: 'summon', card, zone: 0, how });
  assert.deepEqual([summon('ox').trapped, summon('ox').board.mine[0], summon('ox').board.foeBack[2], summon('ox').board.summoned], [2, null, null, true]);
  assert.deepEqual([summon('ox', 'set').trapped, summon('elf').trapped], [undefined, undefined]);
  const safe = play(summon('elf').board, { type: 'special', card: 'archfiend', zones: [0, 2], zone: 0 });
  assert.deepEqual([safe.trapped, safe.board.mine[0].k, safe.board.foeBack[2].k], [undefined, 'archfiend', 'hole']);
  assert.equal(judge(boardAt('around-the-trap', 'solve').step, board, { type: 'summon', card: 'ox', zone: 0, how: 'atk' }).stuck, true);
});

test('Around the Trap and Full Power have one way to win', () => {
  const lines = (id) => [...new Set(wins(boardAt(id, 'solve').board).map((line) => line.filter((m) => !m.startsWith('place') && !m.includes('>')).sort().join(', ')))];
  assert.deepEqual(lines('around-the-trap'), ['archfiend (elf + tune), atk elf']);
  assert.deepEqual(lines('full-power'), ['archfiend (elf + tune), atk elf, cast poly']);
});

// Unit 7: Card Text.
test('costs: Lightning Vortex needs a card to discard, and the cost is paid first', () => {
  const cast = { type: 'cast', card: 'vortex', zone: 2 };
  const b = makeBoard({ foe: { 1: 'skull', 3: { k: 'ox', pos: 'set' } }, hand: ['vortex', 'kuriboh', 'dandy', 'peten'], deck: ['peten'], spells: true });
  assert.equal(refuse({ ...b, hand: ['vortex'] }, cast), 'noCost');
  assert.equal(refuse({ ...b, foe: b.foe.map((m) => m && m.pos === 'set' ? m : null) }, cast), 'noTarget');
  const after = play(b, { ...cast, pay: 'kuriboh' }).board;
  assert.deepEqual([after.hand, onField(after.foe), after.mine.filter(Boolean)], [['dandy', 'peten'], ['ox'], []], 'face-down is safe');
  assert.deepEqual(onField(play(b, { ...cast, pay: 'dandy' }).board.mine), ['token', 'token']);
  assert.deepEqual(onField(play(b, { ...cast, pay: 'peten' }).board.mine), [], 'Peten misses its moment');
  assert.equal(b.hand.length, 4, 'the first board is untouched');
});

test('Lord of D. stops targeting, and only targeting', () => {
  const b = makeBoard({ foe: { 1: 'lord', 3: 'dragon' }, hand: ['taker', 'smashing', 'vortex'], spells: true });
  const taker = (zone) => ({ type: 'cast', card: 'taker', zone: 2, target: { side: 'foe', zone } });
  assert.deepEqual([refuse(b, taker(3)), refuse(b, taker(1))], ['protected', null]);
  const after = play(b, taker(1)).board;
  assert.deepEqual([after.vex, onField(after.foe), refuse({ ...after, hand: ['taker'] }, taker(3))], [9000, ['dragon'], null]);
  assert.deepEqual(onField(play(b, { type: 'cast', card: 'smashing', zone: 2 }).board.foe), ['lord']);
});

test('Giant Rat, Peten and Dandylion: how they left decides', () => {
  const rat = makeBoard({ mine: { 2: 'raider' }, foe: { 2: 'rat' }, hand: ['fissure'], foeDeck: ['fang'], spells: true });
  const hit = play(rat, { type: 'attack', from: 2, to: 2 }).board;
  assert.deepEqual([onField(hit.foe), hit.vex, hit.foeDeck], [['fang'], 7500, []]);
  assert.deepEqual(onField(play(rat, { type: 'cast', card: 'fissure', zone: 2 }).board.foe), []);
  const mine = (k) => makeBoard({ mine: { 1: 'cannon', 2: k }, foe: { 2: 'dragon' }, deck: ['peten'] });
  const burnt = (k) => onField(play(mine(k), { type: 'effect', zone: 1, target: { side: 'mine', zone: 2 } }).board.mine);
  const fought = (k) => onField(play(mine(k), { type: 'attack', from: 2, to: 2 }).board.mine);
  assert.deepEqual([burnt('peten'), burnt('dandy')], [['cannon'], ['token', 'cannon', 'token']]);
  assert.deepEqual([fought('peten'), fought('dandy')], [['peten', 'cannon'], ['token', 'cannon', 'token']]);
  const full = makeBoard({ mine: { 0: 'ox', 1: 'cannon', 2: 'dandy', 3: 'fang', 4: 'elf' } });
  assert.deepEqual(onField(play(full, { type: 'effect', zone: 1, target: { side: 'mine', zone: 2 } }).board.mine), ['ox', 'cannon', 'fang', 'elf'], 'two Tokens need two zones');
});

test('once per turn: Volcanic Slicer has it, Cannon Soldier doesn’t', () => {
  const b = makeBoard({ mine: { 0: 'slicer', 1: 'cannon', 2: 'ox', 3: 'slicer' }, turns: 2 });
  const burnt = play(b, { type: 'effect', zone: 0 }).board;
  assert.deepEqual([burnt.vex, refuse(burnt, { type: 'effect', zone: 0 }), refuse(burnt, { type: 'effect', zone: 3 })], [7500, 'once', null]);
  assert.equal(refuse(burnt, { type: 'attack', from: 0, to: null }), 'burned');
  assert.equal(refuse(play(b, { type: 'attack', from: 0, to: null }).board, { type: 'effect', zone: 0 }), 'burnLate');
  assert.equal(refuse(play(burnt, { type: 'end' }).board, { type: 'effect', zone: 0 }), null, 'again next turn');
  const shoot = (board, zone) => play(board, { type: 'effect', zone: 1, target: { side: 'mine', zone } }).board;
  assert.deepEqual([shoot(shoot(b, 2), 1).vex, onField(shoot(shoot(b, 2), 1).mine)], [7000, ['slicer', 'slicer']]);
});

test('Card Text’s boards have one way to win, to the exact Life Point', () => {
  const plans = (id) => {
    const { board } = boardAt(id, 'solve');
    return [...new Set(wins(board).map((line) => line.filter((m) => !m.startsWith('place')).sort().join(', ')))];
  };
  assert.deepEqual(plans('how-did-it-leave'), ['cast fissure, raider>vex']);
  assert.deepEqual(plans('once-per-turn'), ['effect slicer, tribute cannon, tribute slicer']);
  assert.deepEqual(plans('when-or-if'), ['atk dandy, tribute cannon, tribute dandy, tribute token, tribute token'].concat(['set dandy, tribute cannon, tribute dandy, tribute token, tribute token']));
  assert.deepEqual(plans('the-fine-print'), ['atk ox, cannon>vex, cast vortex - dandy, gemini>vex, ox>vex, tribute cannon, tribute gemini, tribute ox, tribute token, tribute token']);
  for (const id of ['how-did-it-leave', 'once-per-turn', 'when-or-if', 'the-fine-print']) {
    const { board } = boardAt(id, 'solve');
    assert.equal(wins({ ...board, vex: board.vex + 100 }).length, 0, `${id}: 100 more is out of reach`);
  }
});

test('the final notices a lost board quickly', () => {
  const { step, board } = boardAt('the-fine-print', 'solve');
  const b = play(play(board, { type: 'cast', card: 'vortex', zone: 0, pay: 'peten' }).board, { type: 'summon', card: 'ox', zone: 0, how: 'atk' }).board;
  const from = Date.now();
  assert.equal(judge(step, b, { type: 'attack', from: 0, to: null }).stuck, true);
  assert.ok(Date.now() - from < 1500, `${Date.now() - from} ms`);
});

test('Battle’s boards have one way to win, to the exact Life Point', () => {
  // A plan: the fights, and the cards used, wherever in the turn a Spell was used.
  const plans = (id) => [...new Set(wins(boardAt(id, 'solve').board).map((line) => line.filter((m) => !m.startsWith('place')).sort().join(', ')))];
  assert.deepEqual(plans('straight-through').filter((p) => p.includes('swordbeast>fang')).length, plans('straight-through').length);
  assert.deepEqual(plans('new-challenger'), ['gemini>skull with shrink, gemini>vex']);
  assert.ok(plans('who-hits-what').length && plans('who-hits-what').every((p) => p.includes('skull>ox') && p.includes('swordbeast>fang')));
  assert.ok(plans('blow-for-blow').length && plans('blow-for-blow').every((p) => p.includes('doll>dragon with honest then shrink') && p.includes('swordbeast>fang') && p.includes('atk swordbeast')), plans('blow-for-blow').join(' / '));
  for (const id of ['straight-through', 'new-challenger', 'who-hits-what', 'blow-for-blow']) {
    const { board } = boardAt(id, 'solve');
    assert.equal(wins({ ...board, vex: board.vex + 100 }).length, 0, `${id}: 100 more is out of reach`);
  }
});

test('cards in the middle of an attack', () => {
  const b = makeBoard({ mine: { 1: 'doll', 2: 'gemini' }, foe: { 1: 'dragon' }, hand: ['honest', 'shrink', 'rush'], tricks: true, spells: true, turns: 3 });
  const hit = (from, tricks, on = b) => ({ type: 'attack', from, to: 1, tricks });
  assert.deepEqual([tricksFor(b, hit(1)), tricksFor(b, hit(2))], [['honest', 'shrink', 'rush'], ['shrink', 'rush']], 'Honest is for LIGHT monsters');
  assert.equal(refuse(b, hit(2, ['honest'])), 'gone');
  assert.equal(refuse(b, hit(1, ['shrink', 'shrink'])), 'gone', 'each card once');
  const took = (from, tricks) => 8000 - play(b, hit(from, tricks)).board.vex;
  assert.deepEqual([took(1, ['honest']), took(1, ['honest', 'shrink']), took(1, ['shrink', 'honest']), took(2, ['shrink'])], [1600, 3100, 1600, 400]);
  assert.deepEqual(play(b, hit(1, ['honest', 'shrink'])).board.hand, ['rush']);
  assert.deepEqual(tricksFor({ ...b, foeBack: [{ k: 'armor' }, null, null, null, null] }, hit(1)), [], 'his Trap comes first');
  assert.deepEqual(tricksFor({ ...b, tricks: undefined }, hit(1)), [], 'only in lessons that teach it');
  const halved = play(b, { type: 'cast', card: 'shrink', zone: 0, target: { side: 'foe', zone: 1 } }).board;
  assert.deepEqual([atkOf(halved.foe[1]), tricksFor(halved, hit(1))], [1500, ['honest', 'rush']]);
  assert.equal(atkOf(play({ ...halved, mine: halved.mine.map(() => null) }, { type: 'end' }).board.foe[1]), 3000, 'until the end of the turn');
});

test('piercing damage goes through a weaker defender only', () => {
  const b = makeBoard({ mine: { 1: 'swordbeast', 2: 'gemini' }, foe: { 1: { k: 'fang', pos: 'def' }, 2: { k: 'elf', pos: 'def' }, 3: { k: 'kuriboh', pos: 'set' } } });
  const at = (from, to) => { const { board } = play(b, { type: 'attack', from, to }); return [8000 - board.vex, 8000 - board.you]; };
  assert.deepEqual([at(1, 1), at(1, 2), at(1, 3), at(2, 1)], [[600, 0], [0, 600], [1200, 0], [0, 0]]);
});

test('a replay: attack the new monster or call it off, and nothing else first', () => {
  const b = makeBoard({ mine: { 1: 'ox', 2: 'gemini' }, foeBack: { 2: 'call' }, foeGrave: ['skull'], hand: ['shrink'], tricks: true, spells: true });
  const { board, replay, trapped } = play(b, { type: 'attack', from: 2, to: null });
  assert.deepEqual([replay, trapped, board.vex, board.foe[2].k, board.foeBack[2].up], [true, 2, 8000, 'skull', true]);
  assert.equal(refuse(board, { type: 'attack', from: 1, to: 2 }), 'replay');
  assert.equal(refuse(board, { type: 'cast', card: 'shrink', zone: 2 }), 'replay');
  const off = play(board, { type: 'calloff' }).board;
  assert.deepEqual([refuse(off, { type: 'attack', from: 2, to: 2 }), refuse(off, { type: 'attack', from: 1, to: 2 }), refuse(off, { type: 'calloff' })], ['hit', null, 'gone']);
  const won = play(board, { type: 'attack', from: 2, to: 2, tricks: ['shrink'] }).board;
  assert.deepEqual([won.vex, onField(won.foe), onField(won.foeBack)], [7350, [], []], 'Call of the Haunted goes with its monster');
});

// Unit 9: Strategy.
test('Vex can use Dark Hole before the rest of his turn, and can’t Tribute what isn’t there', () => {
  const b = makeBoard({ mine: { 1: 'ox' }, foe: { 2: 'fang' }, spells: true, turns: 9, plays: [{ cast: 'darkhole' }, 'doll', { k: 'skull', tribute: true, or: 'celtic' }] });
  assert.deepEqual(vexEvent(b), { type: 'cast', card: 'darkhole' });
  const one = play(b, { type: 'end' }).board;
  assert.deepEqual([onField(one.mine), onField(one.foe), one.you, one.plays.length], [[], ['doll'], 8000, 1]);
  assert.deepEqual(onField(play(one, { type: 'end' }).board.foe), ['skull'], 'Rogue Doll was Tributed');
  assert.deepEqual(onField(play({ ...one, foe: one.foe.map(() => null) }, { type: 'end' }).board.foe), ['celtic']);
  assert.deepEqual([onField(b.mine), b.plays.length], [['ox'], 3], 'the first board is untouched');
});

// Each winning line, split into turns.
const byTurn = (id) => [...new Set(wins(boardAt(id, 'solve').board).map((line) => line.filter((m) => !m.startsWith('place')).join(', ')))].map((line) => line.split(/(?:^|, )end, /));
test('Strategy’s boards can only be won the way they teach', () => {
  const all = (id, ok) => { const lines = byTurn(id); assert.ok(lines.length && lines.every((l) => ok(...l)), `${id}: ${lines.find((l) => !ok(...l))}`); };
  all('save-it', (one, two) => one === 'ox>fang' && two === 'cast fissure, ox>vex');
  all('test-the-water', (one) => one === 'celtic>vex, raider>vex');
  all('keep-one-back', (one, two) => !one.includes('raider') && two === 'atk raider, raider>vex');
  all('keep-the-pressure', (one, two) => /(gemini|raider)>ox/.test(one) && />vex/.test(one) && />fang/.test(two));
  // Bait for the Trap, Gemini Elf over Battle Ox, and Fissure and Vorse Raider saved for the second turn.
  all('the-long-game', (one, two) => /^((atk|set) fang, )?(celtic|fang)>.*gemini>ox/.test(one) && !/fissure|raider/.test(one) && /cast fissure/.test(two) && two.endsWith('raider>vex'));
  for (const id of ['save-it', 'test-the-water', 'keep-one-back', 'the-long-game']) {
    const { board } = boardAt(id, 'solve');
    assert.equal(wins({ ...board, vex: board.vex + 100 }).length, 0, `${id}: 100 more is out of reach`);
  }
});

// Unit 10: Deck Building.
test('Reinforcement of the Army adds a Level 4 or lower Warrior', () => {
  const b = makeBoard({ hand: ['rota'], deck: ['celtic', 'raider', 'tune', 'gaia'], spells: true });
  assert.deepEqual(findsFor(b, 'rota'), ['celtic', 'tune'], 'not a Beast-Warrior, not Level 6');
  const cast = { type: 'cast', card: 'rota', zone: 2, find: 'tune' };
  const after = play(b, cast).board;
  assert.deepEqual([after.hand, after.deck, after.back[2], b.deck.length], [['tune'], ['celtic', 'raider', 'gaia'], null, 4]);
  assert.deepEqual([refuse(b, { ...cast, find: 'raider' }), refuse({ ...b, deck: ['raider'] }, { ...cast, find: undefined })], ['gone', 'noFind']);
});

test('Marauding Captain brings a Level 4 or lower monster, only when Normal Summoned face-up', () => {
  const b = makeBoard({ hand: ['captain', 'tune', 'skull', 'fissure'], mine: { 0: 'ox' }, spells: true });
  const summon = { type: 'summon', card: 'captain', zone: 2, how: 'atk', call: 'tune' };
  assert.deepEqual(callsFor(b, 'captain'), ['tune']);
  const after = play(b, summon).board;
  assert.deepEqual([onField(after.mine), after.hand, after.summoned], [['ox', 'tune', 'captain'], ['skull', 'fissure'], true]);
  assert.equal(refuse(after, { type: 'attack', from: 1, to: null }), null);
  assert.deepEqual([refuse(b, { ...summon, how: 'set' }), refuse(b, { ...summon, call: 'skull' })], ['gone', 'gone']);
  assert.deepEqual(callsFor(makeBoard({ hand: ['captain', 'tune'], mine: { 0: 'ox', 1: 'ox', 2: 'ox', 3: 'ox' } }), 'captain'), [], 'no room for two');
  assert.deepEqual(onField(play({ ...b, foeBack: [{ k: 'hole' }, null, null, null, null] }, summon).board.mine), ['ox'], 'Trap Hole comes first');
});

test('Deck Building’s boards need the search, the combo and the right Level', () => {
  const plans = (id) => [...new Set(wins(boardAt(id, 'solve').board).map((line) => line.filter((m) => m !== 'next' && !m.startsWith('place')).sort().join(', ')))];
  assert.deepEqual(plans('go-find-it'), ['atk tune, cast rota - tune, tune>vex']);
  assert.deepEqual(plans('built-to-win'), ['atk captain + tune, cast fissure, cast rota - captain, gaia (captain + tune), gaia>skull, ox>vex']);
  for (const id of ['go-find-it', 'built-to-win']) {
    const { board } = boardAt(id, 'solve');
    assert.equal(wins({ ...board, vex: board.vex + 100 }).length, 0, `${id}: 100 more is out of reach`);
  }
});

test('the odds the lessons quote are right', () => {
  const percent = (n) => Math.round(n * 100);
  assert.deepEqual([percent(oddsOf(3)), percent(oddsOf(3, 60)), percent(oddsOf(4))], [34, 23, 43]);
  assert.deepEqual([8, 20, 34].map((n) => percent(mixOdds(n))), [69, 95, 58]);
  assert.equal(percent(2 * oddsOf(3) - oddsOf(6)), 10, 'two certain cards at once');
  const roll = dice(4), hands = Array.from({ length: 4000 }, () => dealHand(8, roll));
  assert.ok(hands.every((h) => h.length === 5 && new Set(h).size === 5 && h.every((k) => CARDS[k])));
  assert.ok(Math.abs(hands.filter((h) => h.some((k) => CARDS[k].sort) && h.some((k) => !CARDS[k].sort)).length / 4000 - mixOdds(8)) < 0.03, 'the hands dealt match the odds shown');
});

test('what the Deck lessons say about limits matches the app’s list', async () => {
  const { limitOf } = await import('../shared/banlist.js');
  assert.deepEqual(['darkhole', 'rota', 'tune', 'captain', 'raider', 'typhoon'].map((k) => limitOf({ name: CARDS[k].name })), [1, 1, 3, 3, 3, 3]);
});

// Unit 11: Mastery. The most damage a board allows this turn, and the plans that reach it. Which zone
// a card goes to and the order of moves that don't matter are left out.
function mostDamage(start) {
  const seen = new Map();
  const nameIt = (board, m) => nameOf(board, m) + (m.type === 'summon' && board.mine[m.zone] ? ` for ${board.mine[m.zone].k}` : '') + (m.hit ? ` hits ${board[m.hit.side][m.hit.zone]?.k}` : '');
  const go = (board) => {
    const key = JSON.stringify({ ...board, vex: 0 });
    if (seen.has(key)) return seen.get(key);
    let most = 0, plans = new Set(['']);
    for (const move of movesOn(board)) {
      if (['end', 'place', 'turn'].includes(move.type)) continue;
      const after = play(board, move).board, rest = go(after), damage = board.vex - after.vex + rest.most;
      if (damage < most || !damage) continue;
      if (damage > most) { most = damage; plans = new Set(); }
      for (const plan of rest.plans) plans.add([...plan.split(', '), move.type === 'next' ? '' : nameIt(board, move)].filter(Boolean).sort().join(', '));
    }
    seen.set(key, { most, plans });
    return seen.get(key);
  };
  const { most, plans } = go({ ...start, vex: 1e6 });
  // A plan with moves that add nothing isn't another plan.
  const lists = [...plans].map((plan) => plan.split(', '));
  return { most, plans: lists.filter((l) => !lists.some((o) => o.length < l.length && o.every((m) => l.includes(m)))).map((l) => l.join(', ')) };
}

test('Mastery’s winning turns need every point, and one plan', () => {
  const expected = {
    'work-backwards': [2650, ['cast fissure, cast shrink, cast smashing, gemini>raider, ox>vex', 'cast fissure, cast shrink, cast smashing, gemini>vex, ox>raider']],
    'the-heroes': [2500, ['cast ecall - burst, cast poly, wingman>skull']],
    'the-monarchs': [4100, ['atk zaborg for dandy hits skull, ox>vex, zaborg>vex']],
    'eight-thousand': [8000, ['atk zaborg for dandy hits dragon, cannon>vex, cast ecall - burst, cast poly, tribute cannon, tribute token, tribute token, tribute wingman, tribute zaborg, wingman>ox, zaborg>vex']],
  };
  for (const [id, [vex, plans]] of Object.entries(expected)) {
    const { board } = boardAt(id, 'solve');
    assert.deepEqual([id, board.vex, mostDamage(board).most, mostDamage(board).plans.sort()], [id, vex, vex, plans]);
  }
});

test('two face-up Dupe Frogs stop every attack, and nothing else on the board does', () => {
  const { step, board } = boardAt('the-frogs', 'survive');
  assert.deepEqual([...survivals(step, board)], ['atk dupe']);
  const one = makeBoard({ mine: { 0: 'ox', 2: { k: 'dupe', pos: 'def' } }, foe: { 2: 'skull' }, turns: 1 });
  assert.equal(vexEvent(one).to, 2, 'with one, he has to attack it');
  assert.equal(vexEvent({ ...one, mine: one.mine.map((m) => m && { ...m, pos: m.k === 'dupe' ? 'set' : m.pos }) }).to, 0, 'face-down, it does nothing');
});

test('Zaborg destroys a monster when Tribute Summoned, and only then', () => {
  const b = makeBoard({ mine: { 1: 'dandy' }, foe: { 0: 'fang', 4: 'skull' }, hand: ['zaborg'] });
  const summon = { type: 'summon', card: 'zaborg', zone: 1, how: 'atk', hit: { side: 'foe', zone: 4 } };
  const after = play(b, summon).board;
  assert.deepEqual([onField(after.foe), onField(after.mine)], [['fang'], ['token', 'zaborg', 'token']]);
  const set = play(b, { ...summon, how: 'set', hit: undefined }).board;
  assert.deepEqual([onField(set.foe), onField(set.mine)], [['fang', 'skull'], ['token', 'zaborg', 'token']], 'a Tribute Set destroys nothing');
  assert.equal(refuse({ ...b, foe: b.foe.map(() => null) }, summon), 'gone');
  assert.deepEqual(hitsFor({ ...b, foe: b.foe.map(() => null) }, 'zaborg', 1), [{ side: 'mine', zone: 1 }], 'alone on the field, it has to destroy itself');
});

test('a Tribute is too late for Peten, in time for Dandylion, and its Tokens can’t be Tributed for a Summon yet', () => {
  const tribute = (k) => play(makeBoard({ mine: { 2: k }, hand: ['skull'], deck: ['peten'] }), { type: 'summon', card: 'skull', zone: 2, how: 'atk' }).board;
  assert.deepEqual([onField(tribute('peten').mine), onField(tribute('dandy').mine)], [['skull'], ['token', 'token', 'skull']]);
  const b = makeBoard({ mine: { 0: { k: 'token', pos: 'def', fresh: true } }, hand: ['skull'] });
  const summon = { type: 'summon', card: 'skull', zone: 0, how: 'atk' };
  assert.deepEqual([refuse(b, summon), refuse({ ...b, mine: b.mine.map((m) => m && { ...m, fresh: false }) }, summon)], ['tributes', null]);
});

test('Flame Wingman burns for the ATK of what it destroys, in any position', () => {
  const hit = (foe) => { const { board, damage } = play(makeBoard({ mine: { 2: 'wingman' }, foe: { 2: foe } }), { type: 'attack', from: 2, to: 2 }); return [8000 - board.vex, damage, 8000 - board.you]; };
  assert.deepEqual([hit('fang'), hit({ k: 'skull', pos: 'def' }), hit({ k: 'soldier', pos: 'def' }), hit('dragon'), hit({ k: 'dragon', pos: 'def' })], [[2100, 2100, 0], [2500, 2500, 0], [1300, 1300, 0], [0, 900, 900], [0, 400, 400]]);
});

test('the server knows the same units and lessons', async () => {
  const { TUTORIAL_UNITS } = await import('../shared/tutorial-units.js');
  const { unitFinished } = await import('../../src/tutorial/lessons.js');
  assert.deepEqual(TUTORIAL_UNITS, UNITS.map((unit) => ({ id: unit.id, lessons: unit.lessons.map((lesson) => lesson.id) })));
  const first = TUTORIAL_UNITS[0].lessons;
  assert.equal(unitFinished(first.slice(1), first).id, 'first-blood-unit');
  assert.equal(unitFinished(first, [...first, 'shields']), null, 'its badge is only new once');
});

// Unit 12: Encore.
test('Ritual Summons: the Spell, its monster, and Levels of 8 or more without extras', () => {
  const board = makeBoard({ spells: true, mine: { 2: 'ox' }, foe: { 2: 'magician' }, hand: ['luster', 'lusterRitual', 'celtic', 'skull', 'elf'] });
  const cast = (zones, hand) => ({ type: 'cast', card: 'lusterRitual', zone: 0, offer: { zones, hand } });
  assert.equal(refuse(board, { type: 'summon', card: 'luster', zone: 0, how: 'atk' }), 'ritual');
  assert.equal(refuse({ ...board, hand: ['lusterRitual', 'celtic'] }, cast([2], ['celtic'])), 'noRitual');
  for (const [zones, hand, words] of [[[], [], /needs Tributes/], [[2], [], /Level 4 isn’t enough/], [[2], ['celtic', 'skull'], /extra/], [[], ['luster'], /Only monsters/]]) {
    assert.equal(refuse(board, cast(zones, hand)), 'offer');
    assert.match(offerWrong(board, 'lusterRitual', { zones, hand }), words);
  }
  assert.equal(refuse(board, cast([2], ['skull'])), null, '4 + 6 is more than 8, and that’s fine');
  const after = play(board, cast([2], ['celtic'])).board;
  assert.deepEqual([after.mine[2].k, after.hand, after.back[0], after.summoned], ['luster', ['skull', 'elf'], null, false]);
  const full = makeBoard({ spells: true, mine: { 0: 'fang', 1: 'fang', 2: 'fang', 3: 'fang', 4: 'fang' }, hand: ['luster', 'lusterRitual', 'celtic', 'elf'] });
  assert.match(offerWrong(full, 'lusterRitual', { zones: [], hand: ['celtic', 'elf'] }), /Monster Zone/);
});

test('Encore opens piece by piece: a unit that’s finished stays finished', () => {
  const done = (...ids) => UNITS.filter((u) => ids.includes(u.id)).flatMap((u) => u.lessons.map((l) => l.id));
  assert.equal(lessonStatus('the-blue-cards', done('chains')), 'locked');
  assert.equal(lessonStatus('the-blue-cards', done('the-extra-deck')), 'open');
  assert.equal(lessonStatus('the-rematch', [...done('the-extra-deck'), 'the-blue-cards']), 'locked');
  assert.equal(lessonStatus('the-rematch', done('mastery')), 'open');
  assert.deepEqual(afterLesson('the-rematch', ['zero'], true), ['zero', 'the-rematch']);
});

test('the Rematch: legal Decks and moves, no card appears or vanishes, and it always ends', async () => {
  const { limitOf } = await import('../shared/banlist.js');
  const { YOUR_REMATCH_DECK, VEX_REMATCH_DECK, newRematch, rematchMove, rematchHint, playMove, allowed, REMATCH_POINTS } = rematch;
  const copies = (deck, k) => deck.filter((c) => c === k).length;
  for (const deck of [YOUR_REMATCH_DECK, VEX_REMATCH_DECK]) {
    assert.equal(deck.length, 40);
    for (const k of new Set(deck)) assert.ok(copies(deck, k) <= limitOf({ name: CARDS[k].name }), k);
  }
  const DECKS = [[YOUR_REMATCH_DECK, 'hand', 'deck', 'mine', 'back'], [VEX_REMATCH_DECK, 'foeHand', 'foeDeck', 'foe', 'foeBack']];
  const whole = (d) => {
    assert.ok(d.you >= 0 && d.vex >= 0 && d.you <= REMATCH_POINTS && d.vex <= REMATCH_POINTS);
    for (const [deck, ...rows] of DECKS) {
      const left = rows.flatMap((r) => d[r]).filter(Boolean).map((c) => c.k || c);
      for (const k of new Set(left)) assert.ok(copies(left, k) <= copies(deck, k), k);
    }
    if (!d.over) assert.ok([...d.back, ...d.foeBack].every((m) => !m?.up), 'a used card has left the field');
  };
  let won = 0;
  const countered = {};
  for (let seed = 1; seed <= 240; seed += 1) {
    const roll = dice(seed + 5000), random = seed % 4 === 0; // every fourth duel is played at random
    let d = newRematch(dice(seed)), n = 0;
    for (; n < 3000 && !d.over; n += 1) {
      const moves = random && d.who === 'you' ? yourMoves(d) : null;
      const move = d.who === 'vex' ? rematchMove(viewOf(d, 'vex')) : moves ? moves[Math.floor(roll() * moves.length)] : rematchHint(viewOf(d, 'you')).move;
      assert.ok(allowed(d, move), `seed ${seed}: ${d.who} ${JSON.stringify(move)} in ${d.phase}`);
      const played = playMove(d, move);
      for (const l of played.chain || []) if (l.by === 'vex' && l.on !== null) countered[played.chain[l.on].k] = (countered[played.chain[l.on].k] || 0) + 1;
      d = played.duel;
      whole(d);
    }
    assert.ok(d.over, `seed ${seed} never ended`);
    if (d.over.won && !random) won += 1;
  }
  assert.ok(won / 180 > 0.45 && won / 180 < 0.75, `${won / 180}`);
  assert.ok(countered.smashing && countered.fissure && !countered.typhoon, JSON.stringify(countered));
});

test('the Rematch: what Vex saves his Counter Traps for, and how a Chain ends', () => {
  const { newRematch, open, answersOf, askedSide, addLink, settle, chooseAnswer, chainOf, playMove, duelOf } = rematch;
  const on = (k, pos = 'atk') => ({ k, pos, boost: 0, rush: 0, hit: false });
  const set = (...ks) => [0, 1, 2, 3, 4].map((z) => (ks[z] ? { k: ks[z], fresh: false } : null));
  const base = { ...newRematch(dice(5), 'you'), turn: 4, drawn: true, phase: 'main1', foeHand: ['fang', 'dragon'] };
  const cast = (card) => ({ type: 'cast', card, zone: 4, target: null });
  const strong = { ...base, foe: [on('skull'), null, null, null, null], mine: [on('raider'), null, null, null, null], foeBack: set('jammer'), hand: ['smashing', 'fissure'] };
  assert.equal(chooseAnswer(open(strong, cast('smashing')), 'vex').k, 'jammer');
  assert.equal(chooseAnswer(open({ ...strong, foe: [on('fang'), null, null, null, null] }, cast('smashing')), 'vex'), null, 'not for a Silver Fang');
  const stopped = playMove(strong, cast('smashing'), (s, side) => (side === 'vex' ? chooseAnswer(s, side) : null));
  assert.deepEqual([stopped.duel.foe[0].k, stopped.duel.foeHand, stopped.duel.foeBack[0], stopped.duel.hand], ['skull', ['dragon'], null, ['fissure']]);
  // Your Seven Tools answers it, for 1000 Life Points, and Smashing Ground works after all.
  let state = addLink(open({ ...strong, back: set('tools') }, cast('smashing')), chooseAnswer(open(strong, cast('smashing')), 'vex'));
  assert.equal(askedSide(state), 'you');
  assert.deepEqual(answersOf(state, 'you').can.map((l) => l.k), ['tools']);
  state = addLink(state, answersOf(state, 'you').can[0]);
  assert.deepEqual(chainOf(state).map((l) => l.by), ['you', 'vex', 'you']);
  const end = settle(state);
  assert.deepEqual([end.duel.foe[0], end.duel.you, end.steps.map((s) => s.status)], [null, 7000, ['done', 'negated', 'done']]);
  // On his turn, from the other side of the table: your Trap Hole, and your Magic Jammer with the card you choose.
  const his = { ...base, who: 'vex', foeHand: ['raider', 'smashing'], hand: ['fang', 'dragon'], mine: [on('skull'), null, null, null, null], back: set('hole', 'jammer') };
  const summon = open(his, { type: 'summon', card: 'raider', zone: 2, how: 'atk' });
  assert.deepEqual([askedSide(summon), answersOf(summon, 'you').can.map((l) => l.k), duelOf(summon).foe[2].k], ['you', ['hole'], 'raider']);
  assert.deepEqual([settle(addLink(summon, answersOf(summon, 'you').can[0])).duel.foe[2], settle(summon).duel.foe[2].k], [null, 'raider']);
  const spell = open(his, cast('smashing')), jam = answersOf(spell, 'you').can.find((l) => l.k === 'jammer');
  assert.deepEqual(settle(addLink(spell, { ...jam, pay: 'dragon' })).duel.hand, ['fang']);
  // An attack stopped by Book of Moon doesn't go on.
  const attack = open({ ...his, phase: 'battle', foe: [on('raider'), null, null, null, null], mine: [null, null, null, null, null], back: set('book') }, { type: 'attack', from: 0, to: null });
  assert.deepEqual([settle(attack).duel.you, settle(addLink(attack, answersOf(attack, 'you').can[0])).duel.you], [6100, 8000]);
});

test('the Rematch: Vex doesn’t look at your hidden cards', () => {
  const { newRematch, rematchMove, playMove, open, opens, chooseAnswer, askedSide } = rematch;
  for (let seed = 1; seed <= 40; seed += 1) {
    let d = newRematch(dice(seed));
    while (!d.over) {
      const move = d.who === 'vex' ? rematchMove(viewOf(d, 'vex')) : rematch.rematchHint(viewOf(d, 'you')).move;
      if (d.who === 'you' && opens(d, move)) {
        const other = { ...d, hand: d.hand.map((k) => (k === move.card ? k : 'kuriboh')), back: d.back.map((m, z) => (m && z !== move.zone ? { ...m, k: 'gravity' } : m)), deck: d.deck.map(() => 'kuriboh') };
        const a = open(d, move), b = open(other, move);
        if (askedSide(a) === 'vex') assert.deepEqual(chooseAnswer(a, 'vex'), chooseAnswer(b, 'vex'));
      }
      d = playMove(d, move).duel;
    }
  }
});

test('every lesson but the finals has a question for later, and the server knows which', async () => {
  const { hasReview } = await import('../shared/tutorial-units.js');
  for (const lesson of LESSONS) {
    assert.equal(!!reviewOf(lesson.id), hasReview(lesson.id), lesson.id);
    for (const { say } of questionsOf(lesson)) assert.doesNotMatch(say, /^(And|Sort these|Now|Last one)\b/, say);
  }
  assert.equal(reviewOf('speed-limits', 1).step.say, 'Which Spell Speed is Book of Moon?');
  assert.equal(reviewOf('no-such-lesson'), null);
});
