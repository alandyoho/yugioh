import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLocks, lockedOut } from '../shared/lockdown.js';
import { applyRoomRules } from '../src/rules.js';
import { parseActions } from '../shared/card-actions.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (host, guest) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } });
const up = (name, type, extra = {}) => ({ id: name.length * 7 + (extra.idAdd || 0), name, type, race: 'Continuous', desc: '', exists: true, set: false, ...extra });
const neg = (r, board, row, i) => { const s = r[board][row][i]; return (s && s.card ? s.card : s).negated; };

test('Jinzo negates face-up Traps and stops them being activated; set ones are left alone', () => {
  const host = empty(); host.m1[1] = up('Jinzo', 'Effect Monster');
  const guest = empty(); guest.st[1] = up('Call of the Haunted', 'Trap Card'); guest.st[2] = up('Mirror Force', 'Trap Card', { set: true });
  const r = applyLocks(room(host, guest));
  assert.equal(neg(r, 'guestBoard', 'st', 1), 'Jinzo');
  assert.equal(neg(r, 'guestBoard', 'st', 2), undefined);
  assert.match(lockedOut(r, guest.st[2]), /can't be activated while Jinzo/);
  assert.equal(lockedOut(r, { name: 'Pot of Greed', type: 'Spell Card' }), null);
  // Jinzo gone: the Trap works again.
  const gone = structuredClone(r); gone.hostBoard.m1[1] = null;
  assert.equal(neg(applyLocks(gone), 'guestBoard', 'st', 1), undefined);
});

test('Royal Decree negates other Traps, not itself; Imperial Order negates Spells; a negated card does nothing', () => {
  const host = empty(); host.st[1] = up('Royal Decree', 'Trap Card'); host.st[2] = up('Imperial Order', 'Trap Card', { idAdd: 1 });
  const guest = empty(); guest.st[1] = up('Swords of Revealing Light', 'Spell Card', { desc: 'Flip all monsters your opponent controls face-up.' });
  const r = applyLocks(room(host, guest));
  assert.equal(neg(r, 'hostBoard', 'st', 1), undefined);
  assert.equal(neg(r, 'hostBoard', 'st', 2), 'Royal Decree');
  // Imperial Order is negated by Royal Decree, so Spells are fine.
  assert.equal(neg(r, 'guestBoard', 'st', 1), undefined);
  const io = empty(); io.st[2] = up('Imperial Order', 'Trap Card');
  const r2 = applyLocks(room(io, guest));
  assert.equal(neg(r2, 'guestBoard', 'st', 1), 'Imperial Order');
  assert.match(lockedOut(r2, { name: 'Pot of Greed', type: 'Spell Card' }), /Imperial Order negates Spell Cards/);
  const card = r2.guestBoard.st[1];
  assert.equal(parseActions(card).effects.length, 0);
});

test('Jinzo and Skill Drain: whichever negated the other first keeps winning', () => {
  const host = empty(); host.m1[1] = up('Jinzo', 'Effect Monster');
  const guest = empty(); guest.st[1] = up('Skill Drain', 'Trap Card');
  let r = applyRoomRules(room(host, guest), room(host, guest));
  const first = [neg(r, 'hostBoard', 'm1', 1), neg(r, 'guestBoard', 'st', 1)];
  assert.equal(first.filter(Boolean).length, 1);
  for (let i = 0; i < 3; i++) r = applyRoomRules(r, structuredClone(r));
  assert.deepEqual([neg(r, 'hostBoard', 'm1', 1), neg(r, 'guestBoard', 'st', 1)], first);
});

test('no Summon or activation window for a Trap that Jinzo stops', async () => {
  const { applySummonWindow } = await import('../shared/summon-responses.js');
  const before = empty(); before.hand = [{ id: 11, name: 'Battle Ox', type: 'Normal Monster', atk: 1700 }];
  const after = empty(); after.m1[2] = { id: 11, name: 'Battle Ox', type: 'Normal Monster', atk: 1700, exists: true };
  after.m1[1] = up('Jinzo', 'Effect Monster'); before.m1[1] = after.m1[1];
  const guest = empty(); guest.st[1] = { id: 5, name: 'Bottomless Trap Hole', type: 'Trap Card', exists: true, set: true, setTurn: 1 };
  assert.equal(applySummonWindow(room(before, guest), room(after, guest)).duel.pendingSummon, undefined);
});
