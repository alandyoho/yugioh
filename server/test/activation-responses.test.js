import test from 'node:test';
import assert from 'node:assert/strict';
import { findActivationResponses, applyActivationWindow, applyActivationResponse } from '../shared/activation-responses.js';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (host, guest) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } });
const set = (name, extra = {}) => ({ id: name.length + 300, name, type: 'Trap Card', desc: 'negate the activation, and if you do, destroy it.', exists: true, set: true, setTurn: 1, user: 'bob', ...extra });
const pot = { id: 55, name: 'Pot of Greed', type: 'Spell Card', race: 'Normal', exists: true, set: false, user: 'ann' };
const pending = (extra = {}) => ({ by: 'ann', board: 'hostBoard', kind: 'spell', name: 'Pot of Greed', id: 55, zone: 'spelltraps', index: 2, at: 1000, turn: 3, ...extra });

test('the window stays open only when the other player could negate it', () => {
  const host = empty(); host.st[2] = pot;
  const none = room(host, empty());
  none.duel.pendingActivation = pending();
  const closed = applyActivationWindow(room(host, empty()), none);
  assert.equal(closed.duel.pendingActivation, null);
  assert.deepEqual(closed.duel.activationAnswer, { at: 1000, by: null, negated: false });

  const guest = empty(); guest.st[1] = set('Magic Jammer', { type: 'Trap Card' }); guest.hand = [{ id: 9, name: 'Kuriboh', type: 'Effect Monster' }];
  const open = room(host, guest); open.duel.pendingActivation = pending();
  assert.ok(applyRoomRules(room(host, guest), open).duel.pendingActivation);
  // Magic Jammer needs a card to discard; Seven Tools only answers Traps.
  const noHand = empty(); noHand.st[1] = set('Magic Jammer');
  assert.equal(findActivationResponses({ board: noHand, duel: open.duel, pending: pending() }).length, 0);
  const tools = empty(); tools.st[1] = set('Seven Tools of the Bandit');
  assert.equal(findActivationResponses({ board: tools, duel: open.duel, pending: pending() }).length, 0);
  assert.equal(findActivationResponses({ board: tools, duel: open.duel, pending: pending({ kind: 'trap' }) }).length, 1);
});

test('Magic Jammer: discard, negate, and the Spell is destroyed', () => {
  const host = empty(); host.st[2] = pot;
  const guest = empty(); guest.st[1] = set('Magic Jammer'); guest.hand = [{ id: 9, name: 'Kuriboh', type: 'Effect Monster', user: 'bob' }];
  const [opt] = findActivationResponses({ board: guest, duel: { turn: 3, phase: 'main1' }, pending: pending() });
  const r = applyActivationResponse({ option: opt, responder: guest, activator: host, pending: pending(), discard: guest.hand[0], names: { responder: 'bob', activator: 'ann' } });
  assert.equal(r.negated, true);
  assert.equal(r.activator.st[2].card.exists, false);
  assert.deepEqual(r.activator.graveyard.map((c) => c.name), ['Pot of Greed']);
  assert.deepEqual(r.responder.graveyard.map((c) => c.name).sort(), ['Kuriboh', 'Magic Jammer']);
  assert.equal(r.responder.hand.length, 0);
});

test('Solemn Judgment pays half; Divine Wrath destroys the monster', () => {
  const host = empty(); host.m1[1] = { id: 77, name: 'Sangan', type: 'Effect Monster', exists: true, user: 'ann' };
  const guest = empty(); guest.lifePoints = 5000; guest.st[1] = set('Solemn Judgment'); guest.st[2] = set('Divine Wrath', { id: 999 }); guest.hand = [{ id: 9, name: 'Kuriboh', user: 'bob' }];
  const p = pending({ kind: 'monster', name: 'Sangan', id: 77, zone: 'monsters', index: 1 });
  const opts = findActivationResponses({ board: guest, duel: { turn: 3 }, pending: p });
  assert.deepEqual(opts.map((o) => o.card.name), ['Divine Wrath']);
  const r = applyActivationResponse({ option: opts[0], responder: guest, activator: host, pending: p, discard: guest.hand[0], names: { responder: 'bob', activator: 'ann' } });
  assert.equal(r.activator.m1[1].card.exists, false);
  const sp = pending();
  const [sj] = findActivationResponses({ board: guest, duel: { turn: 3 }, pending: sp });
  const r2 = applyActivationResponse({ option: sj, responder: guest, activator: { ...empty(), st: (() => { const a = Array(7).fill(null); a[2] = pot; return a; })() }, pending: sp, names: { responder: 'bob', activator: 'ann' } });
  assert.equal(r2.responder.lifePoints, 2500);
});

test("Effect Veiler from the hand negates a monster's effect during the opponent's Main Phase", () => {
  const host = empty(); host.m1[1] = { card: { id: 77, name: 'Sangan', type: 'Effect Monster', exists: true, user: 'ann' } };
  const guest = empty(); guest.hand = [{ id: 8, name: 'Effect Veiler', type: 'Tuner Monster', user: 'bob' }];
  const p = pending({ kind: 'monster', name: 'Sangan', id: 77, zone: 'monsters', index: 1 });
  const [opt] = findActivationResponses({ board: guest, duel: { turn: 3, turnPlayer: 'ann', phase: 'main1' }, pending: p });
  assert.equal(opt.from, 'hand');
  const r = applyActivationResponse({ option: opt, responder: guest, activator: host, pending: p, names: { responder: 'bob', activator: 'ann' } });
  assert.equal(r.negated, true);
  assert.equal(r.activator.m1[1].card.negated, 3);
  assert.equal(r.activator.m1[1].card.exists, true);
  assert.deepEqual(r.responder.graveyard.map((c) => c.name), ['Effect Veiler']);
  assert.equal(r.responder.hand.length, 0);
  // Not in the Battle Phase, not against a Spell, not on your own turn.
  assert.equal(findActivationResponses({ board: guest, duel: { turn: 3, turnPlayer: 'ann', phase: 'battle' }, pending: p }).length, 0);
  assert.equal(findActivationResponses({ board: guest, duel: { turn: 3, turnPlayer: 'ann', phase: 'main1' }, pending: pending() }).length, 0);
  // Ann activates during Bob's turn: Bob's Veiler would be used on his own turn.
  assert.equal(findActivationResponses({ board: guest, duel: { turn: 3, turnPlayer: 'bob', phase: 'main1' }, pending: p }).length, 0);
});
