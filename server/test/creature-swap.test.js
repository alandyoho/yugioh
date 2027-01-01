import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { applyDuelRules } from '../src/duel.js';
import { findTriggers } from '../shared/triggers.js';
import { nextPosition, positionProblems } from '../shared/position.js';
import { parseActions } from '../shared/card-actions.js';
import { swapProblem, choiceFor } from '../shared/creature-swap.js';
import { handTrapOffer } from '../shared/hand-traps.js';
import { summonsIn } from '../shared/summon-responses.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const mon = (name, user, extra = {}) => ({ name, type: 'Normal Monster', race: 'Warrior', level: 4, atk: 1500, def: 1000, id: Math.floor(Math.random() * 1e8), exists: true, user, ...extra });
const swapCard = { name: 'Creature Swap', type: 'Spell Card', race: 'Normal', desc: 'Each player chooses 1 monster they control and switches control of those monsters with each other. Those monsters cannot change their battle positions for the rest of this turn.' };

test('Creature Swap: read as its own effect, and needs a monster on each side', () => {
  assert.equal(parseActions(swapCard).effects[0].steps[0].do, 'swap');
  const r = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3 } };
  r.hostBoard.m1[1] = mon('A', 'ann');
  assert.match(swapProblem(r, 'hostBoard'), /opponent doesn't control/);
  r.guestBoard.m1[4] = mon('B', 'bob');
  assert.equal(swapProblem(r, 'hostBoard'), null);
});

test('the server switches the two once the other player chooses', () => {
  const r = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } };
  r.hostBoard.m1[1] = mon('Weak', 'ann', { atk: 300 });
  r.guestBoard.m1[4] = mon('Strong', 'bob', { atk: 2500, set: true, defensePosition: true });
  const asked = structuredClone(r);
  asked.duel.pendingChoice = { kind: 'creatureSwap', by: 'ann', board: 'hostBoard', chooser: 'bob', at: 100, turn: 3, name: 'Creature Swap', mine: { index: 1, id: r.hostBoard.m1[1].id } };
  const waiting = applyRoomRules(r, asked);
  assert.equal(choiceFor(waiting.duel), 'bob');
  // Someone else's answer doesn't count.
  const wrong = structuredClone(waiting);
  wrong.duel.choiceAnswer = { at: 100, by: 'ann', index: 4, id: r.guestBoard.m1[4].id };
  assert.ok(applyRoomRules(waiting, wrong).duel.pendingChoice);
  const answered = structuredClone(waiting);
  answered.duel.choiceAnswer = { at: 100, by: 'bob', index: 4, id: r.guestBoard.m1[4].id };
  const done = applyRoomRules(waiting, answered);
  assert.equal(done.duel.pendingChoice, null);
  assert.equal(done.hostBoard.m1[1].name, 'Strong');
  assert.equal(done.hostBoard.m1[1].user, 'bob');
  assert.equal(done.hostBoard.m1[1].controlTaken, true);
  assert.equal(done.hostBoard.m1[1].set, true); // it stays face-down
  assert.equal(done.hostBoard.m1[1].noPositionTurn, 3);
  assert.equal(done.guestBoard.m1[4].name, 'Weak');
  assert.equal(done.guestBoard.m1[4].controlTaken, true);
  // Switching back with a second Creature Swap returns each to its owner without controlTaken.
  const again = structuredClone(done);
  again.duel.pendingChoice = { kind: 'creatureSwap', by: 'ann', board: 'hostBoard', chooser: 'bob', at: 200, turn: 3, name: 'Creature Swap', mine: { index: 1, id: done.hostBoard.m1[1].id } };
  const w2 = applyRoomRules(done, again);
  const a2 = structuredClone(w2);
  a2.duel.choiceAnswer = { at: 200, by: 'bob', index: 4, id: done.guestBoard.m1[4].id };
  const back = applyRoomRules(w2, a2);
  assert.equal(back.hostBoard.m1[1].name, 'Weak');
  assert.ok(!back.hostBoard.m1[1].controlTaken);
  // A choice left open into the next turn closes.
  const late = structuredClone(waiting);
  late.duel.turn = 4;
  assert.equal(applyRoomRules(waiting, late).duel.pendingChoice, null);
});

// ---- switching control isn't a Summon ----
const swapNow = (r, mineAt, theirsAt) => {
  const start = applyRoomRules(r, structuredClone(r));
  const asked = structuredClone(start);
  asked.duel.pendingChoice = { kind: 'creatureSwap', by: 'ann', board: 'hostBoard', chooser: 'bob', at: 100, turn: 3, name: 'Creature Swap', mine: { index: mineAt, id: start.hostBoard.m1[mineAt].id } };
  const waiting = applyRoomRules(start, asked);
  const answered = structuredClone(waiting);
  answered.duel.choiceAnswer = { at: 100, by: 'bob', index: theirsAt, id: start.guestBoard.m1[theirsAt].id };
  return { waiting, done: applyRoomRules(waiting, answered) };
};
const specialsOf = (room, name) => ((room.duel.did || {})[name] || {}).specialEvents || 0;
const maxxC = { name: 'Maxx "C"', type: 'Effect Monster', race: 'Insect', level: 2, atk: 500, def: 200, id: 23434538, user: 'ann', desc: 'During either player\'s turn: You can send this card from your hand to the Graveyard; this turn, each time your opponent Special Summons a monster(s), immediately draw 1 card. You can only use 1 "Maxx "C"" per turn.' };

test('Creature Swap with Special Summoned monsters: no Special Summon is counted, so Maxx "C" is not offered', () => {
  const r = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } };
  r.hostBoard.hand = [maxxC];
  r.hostBoard.m1[1] = mon('Ronintoadin', 'ann', { specialSummoned: true, summonedTurn: 3 });
  r.guestBoard.m1[4] = mon('Battle Ox', 'bob', { specialSummoned: true, summonedTurn: 2 });
  const { waiting, done } = swapNow(r, 1, 4);
  assert.equal(done.guestBoard.m1[4].name, 'Ronintoadin');
  assert.equal(specialsOf(done, 'bob'), 0);
  assert.equal(specialsOf(done, 'ann'), 0);
  assert.equal(handTrapOffer({ before: waiting, room: done, board: 'hostBoard', me: 'ann', them: 'bob' }), null);
  assert.deepEqual(summonsIn(waiting, done), []);
});

test('a borrowed monster going back to its owner is not a Summon', () => {
  const r = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } };
  r.hostBoard.m1[1] = mon('Weak', 'ann');
  r.guestBoard.m1[4] = mon('Taken', 'ann', { specialSummoned: true, summonedTurn: 1, controlTaken: true });
  const { waiting, done } = swapNow(r, 1, 4);
  const home = done.hostBoard.m1[1];
  assert.equal(home.name, 'Taken');
  assert.ok(!home.controlTaken);
  assert.equal(home.summonedTurn, 1);
  assert.equal(specialsOf(done, 'ann'), 0);
  assert.deepEqual(summonsIn(waiting, done), []);
  assert.ok(!done.duel.summonMoment);
});

test('a monster that leaves the other field and is Special Summoned to this one still counts', () => {
  const start = applyRoomRules(null, { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: { ...board(), m1: [blank(), mon('Prize', 'bob'), blank(), blank(), blank(), blank()] }, duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } });
  const next = structuredClone(start);
  next.hostBoard.m1[2] = { ...start.guestBoard.m1[1], specialSummoned: true, arrived: 'new' };
  next.guestBoard.m1[1] = blank();
  assert.equal(specialsOf(applyRoomRules(start, next), 'ann'), 1);
});

test('a monster taken face-down: not this turn, a Flip Summon the next, and never called a Set', () => {
  const taken = mon('Strong', 'bob', { set: true, defensePosition: true, setTurn: 2, controlTaken: true, noPositionTurn: 3 });
  const duel = (turn) => ({ turn, turnPlayer: 'ann', phase: 'main1', attacks: [] });
  assert.match(positionProblems(taken, 1, duel(3), 'ann').join(' '), /Creature Swap/);
  assert.deepEqual(positionProblems(taken, 1, duel(5), 'ann'), []);
  const flipped = nextPosition(taken);
  assert.equal(flipped.flipSummon, true);
  assert.equal(flipped.card.set, false);
  assert.equal(flipped.card.controlTaken, true);

  const before = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, ...duel(3), result: null, log: [] } };
  const after = structuredClone(before);
  after.hostBoard.m1[1] = taken;
  const log = applyDuelRules(before, after).duel.log.map((l) => l.text);
  assert.ok(log.includes('ann took control of a face-down monster.'), log.join('\n'));
  assert.ok(!log.some((t) => /set a monster|Strong/.test(t)), log.join('\n'));
});

test("flipping a monster you took offers its FLIP effect; taking a face-up one doesn't", () => {
  const bug = { ...mon('Man-Eater Bug', 'bob', { type: 'Flip Effect Monster', set: true, defensePosition: true, controlTaken: true }), uid: 'bug', desc: 'FLIP: Target 1 monster on the field; destroy that target.' };
  const before = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 5, turnPlayer: 'ann', phase: 'main1', log: [] } };
  before.hostBoard.m1[2] = bug;
  before.guestBoard.m1[4] = { ...mon('Gemini Elf', 'bob'), uid: 'elf' };
  const after = structuredClone(before);
  after.hostBoard.m1[2] = nextPosition(bug).card;
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  assert.deepEqual(found.map((f) => [f.card.name, f.what, f.self.index]), [['Man-Eater Bug', 'was flipped face-up', 2]]);
  // Its owner isn't offered it.
  assert.deepEqual(findTriggers(before, after, { me: 'bob', board: 'guestBoard' }), []);
  // Control of a face-up one changing is neither a flip nor a Summon.
  const given = structuredClone(before), taken = structuredClone(before);
  given.hostBoard.m1[2] = blank(); given.guestBoard.m1[3] = { ...bug, set: false, defensePosition: false, controlTaken: false };
  taken.hostBoard.m1[2] = { ...bug, set: false, defensePosition: false };
  assert.deepEqual(findTriggers(given, taken, { me: 'ann', board: 'hostBoard' }), []);
});

test('destroying a monster your opponent took from you by battle counts, though it goes to your own graveyard (Nova Master)', () => {
  const nova = { ...mon('Elemental HERO Nova Master', 'bob', { type: 'Fusion Monster', frameType: 'fusion', atk: 2600 }), uid: 'nova', desc: "Must be Fusion Summoned. If this card destroys an opponent's monster by battle: Draw 1 card." };
  const kills = (owner) => {
    const bubble = { ...mon('Elemental HERO Bubbleman', owner, { atk: 800, ...(owner === 'bob' ? { controlTaken: true } : {}) }), uid: 'bubble' };
    const before = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 29, turnPlayer: 'bob', phase: 'battle', log: [], pendingAttack: { by: 'bob', board: 'guestBoard', attackerIndex: 3, attackerId: 'nova', targetIndex: 1, targetId: 'bubble' } } };
    before.hostBoard.m1[1] = bubble;
    before.guestBoard.m1[3] = nova;
    const after = structuredClone(before);
    after.duel.pendingAttack = null;
    after.hostBoard.m1[1] = blank();
    after[owner === 'bob' ? 'guestBoard' : 'hostBoard'].graveyard = [{ ...bubble, exists: false, controlTaken: undefined }];
    return findTriggers(before, after, { me: 'bob', board: 'guestBoard' }).map((f) => [f.card.name, f.what, f.self.battled && f.self.battled.side]);
  };
  const what = 'destroyed Elemental HERO Bubbleman by battle';
  assert.deepEqual(kills('ann'), [['Elemental HERO Nova Master', what, 'theirs']]);
  assert.deepEqual(kills('bob'), [['Elemental HERO Nova Master', what, 'mine']]);
});
