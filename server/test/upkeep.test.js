import test from 'node:test';
import assert from 'node:assert/strict';
import { upkeepOf, resolveUpkeep } from '../shared/upkeep.js';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (host, guest, phase = 'draw', turn = 3) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn, turnPlayer: 'ann', phase, log: [] } });
const io = { id: 61, name: 'Imperial Order', type: 'Trap Card', desc: 'Negate all Spell effects on the field. Once per turn, during the Standby Phase, you must pay 700 LP (this is not optional), or this card is destroyed.', exists: true, set: false, user: 'ann' };
const mop = { id: 62, name: 'Messenger of Peace', type: 'Spell Card', desc: 'Monsters with 1500 or more ATK cannot declare an attack. Once per turn, during your Standby Phase, pay 100 LP or destroy this card.', exists: true, set: false, user: 'ann' };

test('reading the payments', () => {
  assert.deepEqual(upkeepOf(io), { pay: 700, mandatory: true });
  assert.deepEqual(upkeepOf(mop), { pay: 100, mandatory: false });
});

test('the Standby Phase: Imperial Order is paid for at once, Messenger of Peace waits for a choice', () => {
  const host = empty(); host.st[1] = io; host.st[2] = mop;
  const before = room(host, empty(), 'draw');
  const next = structuredClone(before); next.duel.phase = 'standby';
  const r = applyRoomRules(before, next);
  assert.equal(r.hostBoard.lifePoints, 7300);
  assert.deepEqual(r.duel.upkeep.map((e) => e.name), ['Messenger of Peace']);
  assert.ok(r.duel.log.some((l) => /paid 700 LP to keep Imperial Order/.test(l.text)));
  // The opponent's Standby Phase: nothing (they're Ann's cards).
  const theirs = room(empty(), host, 'draw'); const n2 = structuredClone(theirs); n2.duel.phase = 'standby';
  assert.equal(applyRoomRules(theirs, n2).guestBoard.lifePoints, 8000);
  // Destroying Messenger of Peace.
  const d = resolveUpkeep(r.hostBoard, r.duel.upkeep[0], false, 'ann');
  assert.equal(d.board.st[2].card.exists, false);
  assert.deepEqual(d.board.graveyard.map((c) => c.name), ['Messenger of Peace']);
  // Moving on clears the list.
  const on = structuredClone(r); on.duel.phase = 'main1';
  assert.equal(applyRoomRules(r, on).duel.upkeep, null);
});

test("Imperial Order is destroyed when its controller can't pay", () => {
  const host = empty(); host.st[1] = io; host.lifePoints = 500;
  const before = room(host, empty(), 'draw');
  const next = structuredClone(before); next.duel.phase = 'standby';
  const r = applyRoomRules(before, next);
  assert.equal(r.hostBoard.lifePoints, 500);
  assert.ok(r.hostBoard.graveyard.some((c) => c.name === 'Imperial Order'));
});
