import test from 'node:test';
import assert from 'node:assert/strict';
import { summonsIn, findSummonResponses, applySummonWindow, applySummonResponse, SUMMON_RESPONSES } from '../shared/summon-responses.js';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (host, guest, turn = 3) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn, turnPlayer: 'ann', phase: 'main1', log: [] } });
const ox = { id: 11, name: 'Battle Ox', type: 'Normal Monster', atk: 1700, def: 1000, user: 'ann' };
const trap = (name, extra = {}) => ({ id: name.length + 100, name, type: 'Trap Card', race: 'Normal', desc: 'When your opponent Summons a monster: destroy it.', exists: true, set: true, setTurn: 1, user: 'bob', ...extra });

test('a Normal Summon opens a window when the opponent has a set Bottomless Trap Hole', () => {
  const before = empty(); before.hand = [ox];
  const after = empty(); after.m1[2] = { ...ox, exists: true };
  const guest = empty(); guest.st[1] = trap('Bottomless Trap Hole');
  const s = summonsIn(room(before, guest), room(after, guest));
  assert.deepEqual(s.map((x) => [x.how, x.name, x.by]), [['normal', 'Battle Ox', 'ann']]);
  const out = applySummonWindow(room(before, guest), room(after, guest));
  assert.equal(out.duel.pendingSummon.by, 'ann');
  assert.equal(out.duel.pendingSummon.summons[0].index, 2);
  // Through the whole rule chain too.
  assert.ok(applyRoomRules(room(before, guest), room(after, guest)).duel.pendingSummon);
});

test('no window without a fitting card, or for a card Set this turn', () => {
  const before = empty(); before.hand = [{ ...ox, atk: 900 }];
  const after = empty(); after.m1[2] = { ...ox, atk: 900, exists: true };
  const guest = empty(); guest.st[1] = trap('Trap Hole', { desc: 'When your opponent Normal or Flip Summons 1 monster with 1000 or more ATK: Target that monster; destroy that target.' });
  assert.equal(applySummonWindow(room(before, guest), room(after, guest)).duel.pendingSummon, undefined);
  const fresh = empty(); fresh.st[1] = trap('Solemn Warning', { setTurn: 3 });
  assert.equal(applySummonWindow(room(before, fresh), room(after, fresh)).duel.pendingSummon, undefined);
  // An unknown card worded for a Summon still opens it (the player does that one by hand).
  const other = empty(); other.st[1] = trap('Some Trap', { desc: 'When your opponent Special Summons a monster: banish it.' });
  assert.equal(summonsIn(room(empty(), other), room(after, other))[0].how, 'normal');
  const special = empty(); special.m1[2] = { ...ox, exists: true, specialSummoned: true };
  assert.ok(applySummonWindow(room(empty(), other), room(special, other)).duel.pendingSummon);
});

test('Bottomless Trap Hole banishes the monster; Solemn Warning costs 2000 LP; Torrential Tribute clears the field', () => {
  const summoner = empty(); summoner.m1[2] = { ...ox, exists: true };
  const responder = empty(); responder.st[1] = trap('Bottomless Trap Hole'); responder.m1[1] = { id: 5, name: 'Wall', exists: true, user: 'bob' };
  const pending = { by: 'ann', board: 'hostBoard', summons: [{ index: 2, id: 11, name: 'Battle Ox', how: 'normal', atk: 1700 }], turn: 3 };
  const [opt] = findSummonResponses({ board: responder, duel: { turn: 3 }, pending });
  const r = applySummonResponse({ option: opt, responder, summoner, pending, names: { responder: 'bob', summoner: 'ann' } });
  assert.equal(r.summoner.m1[2].card.exists, false);
  assert.deepEqual(r.summoner.banishedZone.map((c) => c.name), ['Battle Ox']);
  assert.deepEqual(r.responder.graveyard.map((c) => c.name), ['Bottomless Trap Hole']);

  const warn = empty(); warn.st[2] = trap('Solemn Warning');
  const [w] = findSummonResponses({ board: warn, duel: { turn: 3 }, pending });
  const rw = applySummonResponse({ option: w, responder: warn, summoner, pending, names: { responder: 'bob', summoner: 'ann' } });
  assert.equal(rw.responder.lifePoints, 6000);
  assert.deepEqual(rw.summoner.graveyard.map((c) => c.name), ['Battle Ox']);

  const tor = empty(); tor.st[3] = trap('Torrential Tribute'); tor.m1[1] = { id: 5, name: 'Wall', exists: true, user: 'bob' };
  const [t] = findSummonResponses({ board: tor, duel: { turn: 3 }, pending });
  const rt = applySummonResponse({ option: t, responder: tor, summoner, pending, names: { responder: 'bob', summoner: 'ann' } });
  assert.deepEqual(rt.destroyed.sort(), ['Battle Ox', 'Wall']);
  assert.ok(SUMMON_RESPONSES['Black Horn of Heaven'].how.includes('special'));
});

test('the window closes when the monster is gone or the turn moves on', () => {
  const after = empty(); after.m1[2] = { ...ox, exists: true };
  const guest = empty(); guest.st[1] = trap('Bottomless Trap Hole');
  const open = room(after, guest); open.duel.pendingSummon = { by: 'ann', board: 'hostBoard', summons: [{ index: 2, id: 11, name: 'Battle Ox', how: 'normal', atk: 1700 }], turn: 3 };
  const gone = structuredClone(open); gone.hostBoard.m1[2] = null;
  assert.equal(applySummonWindow(open, gone).duel.pendingSummon, null);
  const later = structuredClone(open); later.duel.turn = 4;
  assert.equal(applySummonWindow(open, later).duel.pendingSummon, null);
  assert.ok(applySummonWindow(open, structuredClone(open)).duel.pendingSummon);
});
