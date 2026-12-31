import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { applyRoomRules } from '../src/rules.js';
import { FINISHED, recordDuel, RUNNING } from '../src/finishedDuels.js';
import { playedCards, RECORDS } from '../src/duelRecords.js';
import { rivalsOf, statsOf, versus } from '../src/playerStats.js';
import { createServer } from '../src/server.js';

const none = () => ({ card: { defenseMode: false, exists: false } });
const mon = (id, name, atk, extra = {}) => ({ id, name, type: 'Effect Monster', atk, def: 0, level: 4, desc: '', exists: true, set: false, defensePosition: false, card_images: [], ...extra });
const board = (m = {}, st = {}) => ({ lifePoints: 8000, m1: Array.from({ length: 6 }, (_, i) => m[i] || none()), st: Array.from({ length: 6 }, (_, i) => st[i] || none()), hand: [], graveyard: [], banishedZone: [] });

// A duel between ann (host) and bob, written down as the server does it.
function duel(db, { isBot } = {}) {
  let room = applyRoomRules(null, { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board() }, {});
  recordDuel(db, 'ann', null, room, undefined, { isBot });
  return {
    write(fields, writer) {
      const next = structuredClone(room);
      for (const [path, value] of Object.entries(fields)) { const keys = path.split('.'); let at = next; for (const k of keys.slice(0, -1)) at = at[k]; at[keys.at(-1)] = structuredClone(value); }
      const done = applyRoomRules(room, next, { writer });
      recordDuel(db, 'ann', room, done, (name) => ({ name: `${name}'s Deck` }), { writer, isBot, pending: next.duel.pendingActivation });
      room = done;
    },
    facts: () => db.getDocument(RUNNING, 'ann').facts.players,
  };
}
const row = (cards) => board(cards).m1;
const attack = { by: 'ann', status: 'declared', attackerIndex: 1, attackerId: 1, attackerName: 'Frog', attackerAtk: 2000, targetIndex: null, targetId: null };

test('a duel leaves a small record: cards played, damage, the lowest Life Points, how it ended', () => {
  const db = openDatabase(':memory:');
  const d = duel(db);
  d.write({ 'hostBoard.m1': row({ 1: mon(1, 'Frog', 2000) }) }, 'ann');
  d.write({ 'hostBoard.m1': row({ 1: mon(1, 'Frog', 2000), 2: mon(2, 'Secret', 100, { set: true }), 3: mon(3, 'Big Dragon', 2500, { type: 'Synchro Monster' }) }) }, 'ann');
  d.write({ 'duel.pendingAttack': attack }, 'ann');
  // The defender's phone settles the battle.
  d.write({ 'duel.pendingAttack': null, 'guestBoard.lifePoints': 6000, 'duel.event': { by: 'bob', kind: 'noResponse' } }, 'bob');
  d.write({ 'guestBoard.lifePoints': 5500 }, 'ann');
  assert.deepEqual(d.facts().ann.cards, { Frog: 1, 'Big Dragon': 1 }, 'the Set monster is not in it');
  d.write({ 'guestBoard.lifePoints': 0 }, 'ann');
  const [{ data: r }] = db.listDocuments(RECORDS);
  assert.deepEqual([r.winner, r.how, r.bot, r.host, r.guest], ['ann', 'life', false, 'ann', 'bob']);
  assert.deepEqual(r.players.ann, { cards: { Frog: 1, 'Big Dragon': 1 }, summons: { synchro: 1 }, extra: 1, types: null, chain: 0, bigHit: 5500, bigTurn: 8000, lowest: 8000, end: 8000, deck: "ann's Deck" });
  assert.equal(r.players.bob.lowest, 0);
  assert.equal(db.getDocument(RUNNING, 'ann'), null);
  assert.equal(db.listDocuments(FINISHED).length, 1);
});

test("Life Points paid aren't damage, and a move taken back doesn't count", () => {
  const db = openDatabase(':memory:');
  const d = duel(db);
  d.write({ 'guestBoard.lifePoints': 7000 }, 'bob');
  assert.equal(d.facts().ann.bigHit, 0, 'bob paid for something');
  d.write({ 'duel.pendingAttack': attack }, 'ann');
  d.write({ 'duel.pendingAttack': null, 'guestBoard.lifePoints': 3500, 'duel.event': { by: 'bob', kind: 'stopped' } }, 'bob');
  assert.equal(d.facts().ann.bigHit, 0, 'bob paid to stop the attack');
  d.write({ 'hostBoard.m1': row({ 1: mon(1, 'Frog', 2000) }) }, 'ann');
  assert.deepEqual(d.facts().ann.cards, { Frog: 1 });
  d.write({ 'hostBoard.m1': row({}), 'duel.event': { by: 'ann', kind: 'undo' } }, 'ann');
  assert.deepEqual(d.facts().ann.cards, {});
});

test('the longest Chain a player was in, also when it resolves at once', () => {
  const db = openDatabase(':memory:');
  const d = duel(db);
  d.write({ 'duel.pendingActivation': { by: 'bob', name: 'C', chain: [{ by: 'bob', name: 'A' }, { by: 'ann', name: 'B' }] } }, 'bob');
  assert.deepEqual([d.facts().ann.chain, d.facts().bob.chain], [3, 3]);
});

test('cards read from the log, by whom', () => {
  const lines = ['ann summoned Frog in Defense Position.', 'ann activated Pot of Greed.', 'ann activated Pot of Greed.', 'ann used Maxx "C" from their hand.', 'ann summoned a Token.', 'ann set a monster.', 'anna summoned Other.', 'bob summoned Mine.', 'ann took control of Yours.'];
  assert.deepEqual(playedCards('ann', lines), { summoned: ['Frog'], activated: ['Pot of Greed', 'Maxx "C"'] });
});

const NOW = Date.UTC(2027, 0, 20);
const rec = (at, host, guest, winner, extra = {}) => ({ at, turns: extra.turns || 6, host, guest, winner, bot: !!extra.bot, players: { [host]: { cards: {}, summons: {}, bigHit: 0, ...extra.h }, [guest]: { cards: {}, summons: {}, bigHit: 0, ...extra.g } } });
const RECS = [
  rec(NOW - 4e9, 'ann', 'bob', 'ann', { turns: 9, h: { cards: { Frog: 3 }, deck: 'Frogs' } }),
  rec(NOW - 5e8, 'ann', 'bob', 'ann', { turns: 5, h: { cards: { Frog: 1, Pot: 5 }, deck: 'Frogs', bigHit: 3000 } }),
  rec(NOW - 4e8, 'bob', 'ann', 'bob', { turns: 2, g: { deck: 'Frogs' } }),
  rec(NOW - 3e8, 'carl', 'ann', null, { g: { deck: 'Other' } }),
  rec(NOW - 2e8, 'ann', 'kaiba-bot', 'ann', { bot: true, turns: 1, h: { cards: { Frog: 50 } } }),
];

test('totals leave the practice bot out', () => {
  const s = statsOf(RECS, 'ann');
  assert.deepEqual([s.played, s.won, s.lost, s.draws, s.winRate], [4, 2, 1, 1, 67]);
  assert.deepEqual([s.bestStreak, s.streak, s.fastestWin, s.biggestHit], [2, 0, 5, 3000]);
  assert.deepEqual(s.last, ['won', 'won', 'lost', 'draw']);
  assert.deepEqual(s.favoriteCard, { name: 'Pot', times: 5, duels: 1 });
  assert.deepEqual(s.bestDeck, { name: 'Frogs', played: 3, won: 2, winRate: 67 });
  assert.deepEqual([statsOf([], 'ann').winRate, statsOf([], 'ann').favoriteCard], [null, null]);
});

test('against each friend, and this month', () => {
  assert.deepEqual(versus(RECS, 'ann', 'bob'), { played: 3, won: 2, lost: 1, draws: 0 });
  const { rivals, month } = rivalsOf(RECS, 'ann', ['carl', 'bob'], NOW);
  assert.deepEqual(rivals.map((r) => [r.username, r.won, r.lost]), [['bob', 2, 1], ['carl', 0, 0]]);
  assert.deepEqual(month.map((r) => [r.username, r.won]), [['ann', 1], ['bob', 1], ['carl', 0]]);
});

test('only you and your friends can see your stats', async () => {
  const app = createServer({ dataDir: ':memory:', log: { log() {}, error() {}, warn() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  try {
    const join = async (name) => {
      const r = await (await fetch(`${base}/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ email: `${name}@example.test`, password: 'testing-123', displayName: name }) })).json();
      app.db.putDocument('users', name, { username: name, email: `${name}@example.test`, imageURL: `/files/${name}.png`, friends: name === 'carl' ? [] : ['ann', 'bob'].filter((n) => n !== name) });
      return (q) => fetch(`${base}/stats?${q}`, { headers: { authorization: `Bearer ${r.token}`, connection: 'close' } });
    };
    const ann = await join('ann');
    await join('bob'); await join('carl');
    RECS.forEach((r, i) => app.db.putDocument(RECORDS, String(i), r));
    const mine = await (await ann('username=ann')).json();
    assert.deepEqual([mine.stats.won, mine.rivals.map((r) => r.username)], [2, ['bob']]);
    assert.ok(mine.imageURL && mine.rivals[0].imageURL.includes('bob.png'));
    assert.equal(JSON.stringify(mine).includes('@'), false, 'no email addresses');
    const theirs = await (await ann('username=ann&of=bob')).json();
    assert.deepEqual([theirs.stats.won, theirs.versus.won], [1, 2]);
    assert.equal((await ann('username=ann&of=carl')).status, 403, 'not friends');
    assert.equal((await ann('username=bob')).status, 403, 'not your account');
    assert.equal((await fetch(`${base}/stats?username=ann`)).status, 401);
    assert.equal((await fetch(`${base}/db/duelRecords/0`)).status, 404);
  } finally { await app.close(); }
});
