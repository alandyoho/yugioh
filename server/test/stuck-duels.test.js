import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { findActivationResponses, payResponse, linkFor } from '../shared/activation-responses.js';
import { stuckOn, unstickable, stampWaiting, UNSTICK_AFTER } from '../shared/unstick.js';
import { waitingFor } from '../shared/waiting.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 9000;
const card = (name, type, race, desc, user, extra = {}) => ({ name, type, race, desc, id: nextId++, exists: true, user, ...extra });
const mon = (name, user) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, id: nextId++, exists: true, user });
const NOW = Date.now();
const room = (duel = {}) => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1, ...duel } });
const BOOK_OF_MOON = ['Book of Moon', 'Spell Card', 'Quick-Play', 'Target 1 face-up monster on the field; change that target to face-down Defense Position.'];
const SAKURETSU = ['Sakuretsu Armor', 'Trap Card', 'Normal', "When an opponent's monster declares an attack: Target the attacking monster; destroy that target."];
// The rules as the server runs them, for one write by one player.
const write = (before, change, writer) => applyRoomRules(before, { ...before, ...change, duel: { ...before.duel, ...(change.duel || {}) } }, { writer });
const settle = (r) => applyRoomRules(r, r, { trusted: true });
// As if the duel had waited on it this long, by the server's stamp.
const aged = (r, ms = UNSTICK_AFTER + 1) => ({ ...r, duel: { ...r.duel, waiting: { ...r.duel.waiting, since: r.duel.waiting.since - ms } } });
// ann's Spell, open for bob, who is asked every time.
const open = (at = NOW - 5000, more = {}) => {
  const r = room();
  r.alwaysAsk = { bob: true };
  r.hostBoard.m1[0] = mon('Axe Raider', 'ann');
  const started = settle(r);
  return write(started, { duel: { pendingActivation: { by: 'ann', board: 'hostBoard', kind: 'spell', name: 'Pot of Greed', id: 55144522, zone: 'spelltraps', index: 0, at, turn: 3, ...more }, activationAnswer: null } }, 'ann');
};
// bob's Sakuretsu Armor with ann's Book of Moon chained: parked at ann's link.
const parked = (at = NOW - 5000) => {
  const r = room({ phase: 'battle' });
  const sak = card(...SAKURETSU, 'bob');
  r.guestBoard.st[2] = sak;
  r.hostBoard.m1[0] = mon('Axe Raider', 'ann');
  r.hostBoard.st[1] = card(...BOOK_OF_MOON, 'ann', { set: true, setTurn: 1 });
  const bottom = { by: 'bob', board: 'guestBoard', kind: 'trap', name: sak.name, id: sak.id, zone: 'spelltraps', index: 2, at: at - 1000, turn: 3, target: 'targeting Axe Raider' };
  const before = settle({ ...r, duel: { ...r.duel, pendingActivation: bottom } });
  const option = findActivationResponses({ board: before.hostBoard, duel: before.duel, pending: bottom, room: before })[0];
  const top = { ...linkFor({ option, by: 'ann', board: 'hostBoard', turn: 3, under: bottom }), at };
  return { bottom, top, room: write(before, { hostBoard: payResponse({ option, responder: before.hostBoard }), duel: { pendingActivation: top } }, 'ann') };
};

test('a window still open stays open, with no answer yet', () => {
  const r = open();
  assert.equal(r.duel.pendingActivation.name, 'Pot of Greed');
  assert.equal(r.duel.activationAnswer, null);
});

test('every way a window closes leaves an answer for the link that opened it', () => {
  const at = NOW - 5000;
  // The turn moves on under it.
  const turned = write(open(at), { duel: { turn: 4, turnPlayer: 'bob', phase: 'draw' } }, 'ann');
  assert.equal(turned.duel.pendingActivation, null);
  assert.deepEqual(turned.duel.activationAnswer, { at, by: null, negated: false, closed: 'turn' });
  // The duel ends under it.
  const over = write(open(at), { hostBoard: { ...open(at).hostBoard, lifePoints: 0 } }, 'ann');
  assert.ok(over.duel.result);
  assert.equal(over.duel.pendingActivation, null);
  assert.deepEqual(over.duel.activationAnswer, { at, by: null, negated: false, closed: 'result' });
  // Passed.
  const passed = write(open(at), { duel: { pendingActivation: { ...open(at).duel.pendingActivation, passed: true } } }, 'bob');
  assert.equal(passed.duel.pendingActivation, null);
  assert.equal(passed.duel.activationAnswer.at, at);
  // Nobody could answer.
  const r = settle(room());
  const alone = write(r, { duel: { pendingActivation: { by: 'ann', board: 'hostBoard', kind: 'spell', name: 'Pot of Greed', id: 1, zone: 'spelltraps', index: 0, at, turn: 3 }, activationAnswer: null } }, 'ann');
  assert.equal(alone.duel.pendingActivation, null);
  assert.equal(alone.duel.activationAnswer.at, at);
  // A Chain parked at a link when the turn moves: the answer is for the bottom link, whose phone waits.
  const p = parked(at);
  assert.equal(p.room.duel.pendingActivation.resolving, p.top.at);
  const gone = write(p.room, { duel: { turn: 4, turnPlayer: 'bob', phase: 'draw' } }, 'ann');
  assert.equal(gone.duel.pendingActivation, null);
  assert.deepEqual(gone.duel.activationAnswer, { at: p.bottom.at, by: null, negated: false, closed: 'turn' });
  // An answer that's there already isn't written over.
  const done = write({ ...passed, duel: { ...passed.duel, pendingActivation: open(at).duel.pendingActivation, activationAnswer: { at, by: 'bob', negated: true, name: 'x' } } }, { duel: { turn: 4, turnPlayer: 'bob', phase: 'draw' } }, 'ann');
  assert.equal(done.duel.activationAnswer.negated, true);
});

test('a late write to a window that has closed opens nothing', () => {
  const at = NOW - 5000;
  const closed = write(open(at), { duel: { pendingActivation: { ...open(at).duel.pendingActivation, passed: true } } }, 'bob');
  // As a phone's dotted "passed" or "finished" lands on a closed window.
  for (const stub of [{ passed: true }, { resolving: null, resolved: [at] }, 'x', 7]) {
    const late = write(closed, { duel: { pendingActivation: stub } }, 'bob');
    assert.equal(late.duel.pendingActivation, null, JSON.stringify(stub));
    assert.deepEqual(late.duel.activationAnswer, closed.duel.activationAnswer);
  }
  // A response added to a Chain that has resolved (a prompt left on screen).
  const p = parked(at);
  const finished = write(p.room, { duel: { pendingActivation: { ...p.room.duel.pendingActivation, resolving: null, resolved: [p.top.at] } } }, 'ann');
  assert.equal(finished.duel.pendingActivation, null);
  assert.equal(finished.duel.activationAnswer.at, p.bottom.at);
  const stale = write(finished, { duel: { pendingActivation: { ...p.top, at: NOW, chain: [p.bottom] }, activationAnswer: null } }, 'ann');
  assert.equal(stale.duel.pendingActivation, null);
  assert.equal(stale.duel.activationAnswer.at, p.bottom.at, 'the answer stays');
  // But a new Chain on a new activation is one.
  const fresh = write(finished, { duel: { pendingActivation: { by: 'ann', board: 'hostBoard', kind: 'spell', name: 'Pot of Greed', id: 1, zone: 'spelltraps', index: 0, at: NOW, turn: 3 }, activationAnswer: null } }, 'ann');
  assert.equal(fresh.duel.activationAnswer.at, NOW);
});

test('unstick: what waits on the other player needs a minute by the server\'s clock, what waits on you does not', () => {
  // A time the phone wrote, long ago: it buys nothing. The minute runs from when the server saw it.
  const young = open(NOW - 10 * UNSTICK_AFTER);
  assert.deepEqual(stuckOn(young), { what: 'window', name: 'Pot of Greed', on: 'bob', at: NOW - 10 * UNSTICK_AFTER });
  assert.equal(young.duel.waiting.what, 'window');
  assert.ok(Math.abs(young.duel.waiting.since - Date.now()) < 5000, 'stamped by the server, now');
  assert.ok(unstickable(young, 'ann').wait > UNSTICK_AFTER - 5000);
  assert.equal(unstickable(young, 'bob').wait, 0);
  assert.equal(unstickable(young, 'eve'), null);
  // ann, too early: nothing happens, and the request doesn't stay in the room.
  const early = write(young, { duel: { unstick: { at: 1 } } }, 'ann');
  assert.equal(early.duel.pendingActivation.name, 'Pot of Greed');
  assert.ok(!('unstick' in early.duel) && !early.duel.unstuck);
  // A stamp a phone writes is not the server's.
  const forged = write(young, { duel: { waiting: { ...young.duel.waiting, since: 1 } } }, 'ann');
  assert.equal(forged.duel.waiting.since, young.duel.waiting.since);
  assert.equal(write(forged, { duel: { unstick: { at: 1 }, waiting: { ...young.duel.waiting, since: 1 } } }, 'ann').duel.pendingActivation.name, 'Pot of Greed');
  // bob, whose window it is: it counts as a pass.
  const byBob = write(young, { duel: { unstick: { at: 1 } } }, 'bob');
  assert.equal(byBob.duel.pendingActivation, null);
  assert.deepEqual(byBob.duel.activationAnswer, { at: NOW - 10 * UNSTICK_AFTER, by: null, negated: false });
  assert.ok(byBob.duel.log.some((l) => /^bob didn't respond to Pot of Greed\.$/.test(l.text)));
  assert.ok(!byBob.duel.waiting, 'nothing is waited on any more');
  // ann, once the duel has waited on bob for a minute.
  const byAnn = write(aged(young), { duel: { unstick: { at: 2 } } }, 'ann');
  assert.equal(byAnn.duel.pendingActivation, null);
  assert.equal(byAnn.duel.activationAnswer.negated, false);
  assert.deepEqual({ ...byAnn.duel.unstuck, at: 0 }, { by: 'ann', at: 0, asked: 2, what: 'window', name: 'Pot of Greed', on: 'bob' });
  assert.ok(byAnn.duel.log.some((l) => /ann stopped waiting for bob to respond to Pot of Greed: the duel was stuck\. It counts as no response\./.test(l.text)));
  // A server stamp from the future (a clock set back) doesn't lock it for longer than a minute.
  assert.equal(unstickable(aged(young, -9e9), 'ann', NOW).wait, UNSTICK_AFTER);
});

test('unstick: the note is the server\'s, stays through other writes, and a request clears what it names', () => {
  const old = aged(open());
  const forged = write(old, { duel: { unstuck: { by: 'bob', at: 5, what: 'window' } } }, 'ann');
  assert.ok(!forged.duel.unstuck);
  const cleared = write(old, { duel: { unstick: { at: 2 } } }, 'ann');
  const later = write(cleared, { duel: { phase: 'battle', unstuck: null } }, 'bob');
  assert.equal(later.duel.unstuck.by, 'ann');
  // The same request again (a write sent twice) with something else stuck by then.
  const ask = { kind: 'discard', n: 1, by: 'ann', board: 'hostBoard', chooser: 'bob', at: 77, turn: 3, name: 'Confiscation' };
  const asked = aged(write(cleared, { duel: { pendingChoice: ask } }, 'ann'));
  assert.ok(write(asked, { duel: { unstick: { at: 2 } } }, 'ann').duel.pendingChoice);
  assert.equal(write(asked, { duel: { unstick: { at: 3 } } }, 'ann').duel.pendingChoice, null);
  // A request that says what it means clears that or nothing (the confirmation was about something else).
  assert.ok(write(asked, { duel: { unstick: { at: 4, what: 'window', of: old.duel.pendingActivation.at } } }, 'ann').duel.pendingChoice);
  assert.ok(write(asked, { duel: { unstick: { at: 4, what: 'choice', of: 78 } } }, 'ann').duel.pendingChoice);
  assert.equal(write(asked, { duel: { unstick: { at: 4, what: 'choice', of: 77 } } }, 'ann').duel.pendingChoice, null);
  // A write can't bring its own window and clear it.
  const base = settle(room());
  const both = write(base, { duel: { unstick: { at: 3 }, resolving: { by: 'ann', name: 'x', at: 1 } } }, 'ann');
  assert.ok(both.duel.resolving && !both.duel.unstuck);
  // Not after the duel.
  assert.equal(stuckOn({ ...old, duel: { ...old.duel, result: { winner: 'ann' } } }), null);
});

test('unstick: a Chain link is skipped only after the duel has waited on it, and the rest of the Chain resolves', () => {
  // The link was activated long ago; the Chain reached it just now. The minute runs from now.
  const p = parked(NOW - 100 * UNSTICK_AFTER);
  assert.deepEqual(stuckOn(p.room), { what: 'link', name: 'Book of Moon', on: 'ann', at: p.top.at });
  assert.equal(waitingFor(p.room, 'ann'), true, 'the duel waits for the player whose link it is');
  assert.equal(waitingFor(p.room, 'bob'), false);
  assert.ok(unstickable(p.room, 'bob').wait > UNSTICK_AFTER - 5000, 'bob can\'t skip it the moment it starts');
  assert.ok(write(p.room, { duel: { unstick: { at: 9 } } }, 'bob').duel.pendingActivation.resolving);
  const out = write(aged(p.room), { duel: { unstick: { at: 9, what: 'link', of: p.top.at } } }, 'bob');
  assert.equal(out.duel.pendingActivation, null);
  assert.deepEqual([out.duel.activationAnswer.at, out.duel.activationAnswer.negated], [p.bottom.at, false]);
  assert.ok(out.duel.log.some((l) => /bob skipped Book of Moon, which ann was carrying out/.test(l.text)));
  // Its Spell doesn't stay face-up on the field for good.
  assert.equal(p.room.hostBoard.st[1].name, 'Book of Moon');
  assert.ok(!out.hostBoard.st[1].exists);
  assert.equal(out.hostBoard.graveyard.at(-1).name, 'Book of Moon');
  // Its own player can, at once.
  assert.equal(write(p.room, { duel: { unstick: { at: 9 } } }, 'ann').duel.pendingActivation, null);
  // A link that is waiting on a question it asked: the question is what is stuck, not the link.
  const ask = { kind: 'discard', n: 1, by: 'ann', board: 'hostBoard', chooser: 'bob', at: 88, turn: 3, name: 'Book of Moon' };
  const asking = write(p.room, { duel: { pendingChoice: ask } }, 'ann');
  assert.deepEqual([stuckOn(asking).what, stuckOn(asking).on], ['choice', 'bob']);
  const mine = write(asking, { duel: { unstick: { at: 10 } } }, 'ann');
  assert.ok(mine.duel.pendingActivation.resolving && mine.duel.pendingChoice, 'ann waits a minute for bob, and doesn\'t skip her own link by mistake');
});

test('unstick: a question, a Summon window, an attack and the "carrying out" note', () => {
  const base = settle(room());
  const ask = { kind: 'discard', n: 1, by: 'ann', board: 'hostBoard', chooser: 'bob', at: 55, turn: 3, name: 'Confiscation' };
  const asked = write(base, { duel: { pendingChoice: ask, resolving: { by: 'ann', name: 'Confiscation', at: 54 } } }, 'ann');
  assert.equal(stuckOn(asked).what, 'choice', 'the question first, then the note');
  // The player asked can't close it to get out of the effect; the one who asked can, after a minute.
  assert.equal(unstickable(asked, 'bob'), null);
  assert.ok(write(aged(asked), { duel: { unstick: { at: 1 } } }, 'bob').duel.pendingChoice);
  assert.ok(write(asked, { duel: { unstick: { at: 1 } } }, 'ann').duel.pendingChoice);
  const closed = write(aged(asked), { duel: { unstick: { at: 1 } } }, 'ann');
  assert.equal(closed.duel.pendingChoice, null);
  assert.ok(!closed.duel.choiceAnswer, 'no answer is made up');
  assert.ok(closed.duel.resolving, 'one thing at a time');
  assert.equal(closed.duel.waiting.what, 'effect');
  const noted = write(aged(closed), { duel: { unstick: { at: 2 } } }, 'bob');
  assert.equal(noted.duel.resolving, null);
  assert.match(noted.duel.log.at(-1).text, /bob cleared the note that ann was carrying out Confiscation/);
  // An answered question the asker never read waits on the asker, from the answer on.
  const answered = write(aged(asked), { duel: { choiceAnswer: { at: 55, by: 'bob', picks: [0] } } }, 'bob');
  assert.equal(stuckOn(answered).on, 'ann');
  assert.equal(waitingFor(answered, 'bob'), false, 'an answered question waits for nobody');
  assert.ok(unstickable(answered, 'bob').wait > UNSTICK_AFTER - 5000, 'bob can\'t close it before ann\'s phone has read the answer');
  assert.equal(write(aged(answered), { duel: { unstick: { at: 3 } } }, 'bob').duel.pendingChoice, null);

  const summoned = stampWaiting(null, { ...base, alwaysAsk: { bob: true }, duel: { ...base.duel, pendingSummon: { by: 'ann', board: 'hostBoard', summons: [{ index: 0, id: 1, name: 'Axe Raider', how: 'normal', atk: 1700 }], at: 66, turn: 3 } } });
  assert.deepEqual(stuckOn(summoned), { what: 'summon', name: 'Axe Raider', on: 'bob', at: 66 });
  assert.ok(unstickable(summoned, 'ann').wait > 0);
  assert.ok(!write(summoned, { duel: { unstick: { at: 1 } } }, 'ann').duel.unstuck);
  const unsummoned = write(aged(summoned), { duel: { unstick: { at: 1 } } }, 'ann');
  assert.deepEqual([unsummoned.duel.pendingSummon, unsummoned.duel.unstuck.what], [null, 'summon']);

  const attack = { by: 'ann', status: 'own', attackerIndex: 0, attackerId: 1, attackerName: 'Axe Raider' };
  const fighting = stampWaiting(null, { ...base, duel: { ...base.duel, phase: 'battle', pendingAttack: attack } });
  assert.equal(stuckOn(fighting).on, 'ann');
  assert.ok(unstickable(fighting, 'bob').wait > 0);
  const ended = write(aged(fighting), { duel: { unstick: { at: 1 } } }, 'bob');
  assert.equal(ended.duel.pendingAttack ?? null, null);
  assert.match(ended.duel.log.at(-1).text, /bob ended the attack of Axe Raider without a battle/);
  assert.equal(stuckOn({ ...base, duel: { ...base.duel, pendingAttack: { ...attack, status: 'declared' } } }).on, 'bob');
  // A duel from before the server kept the stamp: the thing's own time, or the last log line.
  const legacy = { ...base, duel: { ...base.duel, phase: 'battle', pendingAttack: attack, log: [{ at: NOW - 1000, text: 'x' }] } };
  assert.equal(unstickable(legacy, 'bob', NOW).wait, UNSTICK_AFTER - 1000);
});

test('a question is over with its turn or the duel, whoever asked and whatever kind', () => {
  const base = settle(room());
  const ask = { kind: 'field', n: 1, by: 'bob', board: 'guestBoard', chooser: 'ann', at: NOW, turn: 3, name: 'Smashing Ground', options: [] };
  const asked = write(base, { duel: { pendingChoice: ask } }, 'bob');
  assert.ok(asked.duel.pendingChoice, 'within its turn it waits, with no timer');
  assert.equal(write(aged(asked), { duel: { turn: 4, turnPlayer: 'bob', phase: 'draw' } }, 'ann').duel.pendingChoice, null);
  assert.equal(write(asked, { hostBoard: { ...asked.hostBoard, lifePoints: 0 } }, 'ann').duel.pendingChoice, null);
  // Asked just as the turn changed, by a phone that still showed the old turn: it's for this turn, not dropped on arrival.
  const late = write({ ...base, duel: { ...base.duel, turn: 4, turnPlayer: 'bob', phase: 'draw' } }, { duel: { pendingChoice: ask } }, 'bob');
  assert.equal(late.duel.pendingChoice.turn, 4);
  assert.equal(write(aged(late), { duel: { turn: 5, turnPlayer: 'ann', phase: 'draw' } }, 'bob').duel.pendingChoice, null);
  // Asked in the seconds before the other player ended the turn, before they could see it: kept for the new turn.
  const fresh = write(base, { duel: { pendingChoice: ask } }, 'bob');
  assert.equal(write(fresh, { duel: { turn: 4, turnPlayer: 'bob', phase: 'draw' } }, 'ann').duel.pendingChoice.turn, 4);
  // One without a turn (an older app) is left alone.
  const { turn: _t, ...old } = ask;
  assert.ok(write(write(base, { duel: { pendingChoice: old } }, 'bob'), { duel: { turn: 4, turnPlayer: 'bob', phase: 'draw' } }, 'ann').duel.pendingChoice);
});

test('an effect cut short by leaving the duel is said in the Duel Log', () => {
  const base = settle(room());
  const stale = { ...base, duel: { ...base.duel, resolving: { by: 'ann', name: 'Pot of Greed', at: NOW - 999999 } } };
  const out = write(stale, { duel: { resolving: null, event: { by: 'ann', kind: 'interrupted', name: 'Pot of Greed' } } }, 'ann');
  assert.equal(out.duel.resolving, null);
  assert.match(out.duel.log.at(-1).text, /^Pot of Greed was interrupted: ann left the duel while carrying it out\. It may be only partly done\.$/);
});
