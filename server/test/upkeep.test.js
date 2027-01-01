import test from 'node:test';
import assert from 'node:assert/strict';
import { upkeepOf, resolveUpkeep } from '../shared/upkeep.js';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (host, guest, phase = 'draw', turn = 3) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn, turnPlayer: 'ann', phase, log: [] } });
const io = { id: 61, name: 'Imperial Order', type: 'Trap Card', desc: 'Negate all Spell effects on the field. Once per turn, during the Standby Phase, you must pay 700 LP (this is not optional), or this card is destroyed.', exists: true, set: false, user: 'ann' };
const mop = { id: 62, name: 'Messenger of Peace', type: 'Spell Card', desc: 'Monsters with 1500 or more ATK cannot declare an attack. Once per turn, during your Standby Phase, pay 100 LP or destroy this card.', exists: true, set: false, user: 'ann' };

test('reading the payments', () => {
  assert.deepEqual(upkeepOf(io), { phase: 'standby', pay: 700, mandatory: true });
  assert.deepEqual(upkeepOf(mop), { phase: 'standby', pay: 100, mandatory: false });
});

test('the Standby Phase: Imperial Order is paid for at once, Messenger of Peace waits for a choice', () => {
  const host = empty(); host.st[1] = io; host.st[2] = mop;
  const before = room(host, empty(), 'draw');
  const next = structuredClone(before); next.duel.phase = 'standby';
  const r = applyRoomRules(before, next);
  assert.equal(r.hostBoard.lifePoints, 7300);
  assert.deepEqual(r.duel.upkeep.map((e) => e.name), ['Messenger of Peace']);
  assert.ok(r.duel.log.some((l) => /paid 700 LP to keep Imperial Order/.test(l.text)));
  // The opponent's Standby Phase: Imperial Order says "the Standby Phase", so it's paid for then too;
  // Messenger of Peace ("each of your Standby Phases") isn't.
  const theirs = room(empty(), host, 'draw'); const n2 = structuredClone(theirs); n2.duel.phase = 'standby';
  const other = applyRoomRules(theirs, n2);
  assert.equal(other.guestBoard.lifePoints, 7300);
  assert.ok(!(other.duel.upkeep || []).length);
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

const sandman = { id: 71, name: "Koa'ki Meiru Sandman", type: 'Effect Monster', race: 'Rock', atk: 1700, desc: 'During each of your End Phases, destroy this card unless you send 1 "Iron Core of Koa\'ki Meiru" from your hand to the GY or reveal 1 Rock monster in your hand.', exists: true, user: 'ann' };
const core = { id: 72, name: "Iron Core of Koa'ki Meiru", type: 'Spell Card', race: 'Normal', desc: '', user: 'ann' };
const rock = { id: 73, name: 'Giant Soldier of Stone', type: 'Normal Monster', race: 'Rock', atk: 1300, desc: '', user: 'ann' };
const yubel = { id: 74, name: 'Yubel', type: 'Effect Monster', race: 'Fiend', atk: 0, desc: 'During your End Phase: Tribute 1 other monster or destroy this card.', exists: true, user: 'ann' };

test("the End Phase: Koa'ki Meiru is kept with an Iron Core sent or a Rock revealed, else destroyed", () => {
  const host = empty(); host.m1[1] = sandman; host.hand = [rock, core];
  const before = room(host, empty(), 'main2');
  const next = structuredClone(before); next.duel.phase = 'end';
  const r = applyRoomRules(before, next);
  const [entry] = r.duel.upkeep;
  assert.equal(entry.name, "Koa'ki Meiru Sandman");
  assert.deepEqual(entry.costs.map((c) => c.kind), ['send', 'reveal']);
  // Not in the Standby Phase.
  const s0 = room(host, empty(), 'draw'); const s1 = structuredClone(s0); s1.duel.phase = 'standby';
  assert.equal(applyRoomRules(s0, s1).duel.upkeep, undefined);
  const sent = resolveUpkeep(r.hostBoard, entry, { kind: 'send', index: 1 }, 'ann');
  assert.equal(sent.board.m1[1].name, "Koa'ki Meiru Sandman");
  assert.deepEqual(sent.board.hand.map((c) => c.name), ['Giant Soldier of Stone']);
  assert.equal(sent.board.graveyard.at(-1).name, "Iron Core of Koa'ki Meiru");
  // Sending a card that isn't an Iron Core does nothing: the card is destroyed.
  const wrong = resolveUpkeep(r.hostBoard, entry, { kind: 'send', index: 0 }, 'ann');
  assert.equal(wrong.event.kind, 'upkeepDestroyed');
  const shown = resolveUpkeep(r.hostBoard, entry, { kind: 'reveal', index: 0 }, 'ann');
  assert.equal(shown.event.kind, 'upkeepRevealed');
  assert.equal(shown.board.hand.length, 2);
});

test('Yubel: Tribute another monster or it is destroyed', () => {
  const host = empty(); host.m1[1] = yubel; host.m1[2] = { ...rock, exists: true };
  const entry = { board: 'hostBoard', row: 'm1', index: 1, id: 74, name: 'Yubel', ...upkeepOf(yubel) };
  assert.equal(entry.phase, 'end');
  const r = resolveUpkeep(host, entry, { kind: 'tribute', index: 2 }, 'ann');
  assert.equal(r.event.kind, 'upkeepTributed');
  assert.equal(r.board.m1[1].name, 'Yubel');
  assert.equal(r.board.m1[2].card.exists, false);
  // Yubel itself can't be the Tribute.
  assert.equal(resolveUpkeep(host, entry, { kind: 'tribute', index: 1 }, 'ann').event.kind, 'upkeepDestroyed');
});
