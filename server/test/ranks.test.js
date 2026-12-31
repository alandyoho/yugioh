import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGES } from '../shared/badges.js';
import { earnedCount, nextRank, rankFor, rankInfo, RANKS } from '../shared/ranks.js';
import { RECORDS } from '../src/duelRecords.js';
import { TUTORIAL_UNITS } from '../shared/tutorial-units.js';
import { createServer } from '../src/server.js';

const id = (n) => (rankFor(n) || { id: null }).id;

test('more badges, a higher rank, up to diamond', () => {
  assert.deepEqual(RANKS.map((r) => r.id), ['iron', 'copper', 'silver', 'gold', 'platinum', 'diamond']);
  RANKS.forEach((r, i) => { if (i) assert.ok(r.at > RANKS[i - 1].at); });
  assert.ok(RANKS.at(-1).at <= BADGES.length, 'diamond can be reached');
  assert.deepEqual([0, 1, 4, 5, 49, 50, BADGES.length].map(id), [null, 'iron', 'iron', 'copper', 'platinum', 'diamond', 'diamond']);
  assert.deepEqual([nextRank(0).id, nextRank(5).id, nextRank(50)], ['iron', 'silver', null]);
  assert.equal(rankInfo('wood'), null);
  assert.equal(earnedCount([{ earned: 1 }, { earned: null }]), 1);
  assert.equal(earnedCount(undefined), 0);
});

test('over the network: beside every picture, and up to date after a duel or a lesson', async () => {
  const app = createServer({ dataDir: ':memory:', log: { log() {}, error() {}, warn() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  try {
    const call = async (path, token, body) => {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', connection: 'close', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
      return { status: res.status, ...(await res.json()) };
    };
    const join = async (name, friend) => {
      const { token } = await call('/auth/signup', null, { email: `${name}@example.test`, password: 'test-pass-1' });
      app.db.putDocument('users', name, { username: name, email: `${name}@example.test`, friends: [friend] });
      return token;
    };
    const ann = await join('ann', 'bob'), bob = await join('bob', 'ann');
    const rankOf = async () => (await call('/rank?username=ann', ann)).rank;
    assert.equal(await rankOf(), null);
    assert.equal((await call('/rank?username=ann', bob)).status, 403, 'your own; friends see it on your page');
    assert.equal((await call('/rank?username=ann')).status, 401);
    const facts = { cards: {}, summons: {}, lowest: 5000, end: 5000 };
    const duel = (at, mine) => ({ at, startedAt: at - 1, turns: 6, first: 'ann', host: 'ann', guest: 'bob', winner: 'ann', how: 'life', bot: false, match: null, players: { ann: { ...facts, ...mine }, bob: facts } });
    app.db.putDocument(RECORDS, '1-ann', duel(10, {}));
    assert.equal(await rankOf(), 'iron', 'the first win');
    app.db.putDocument(RECORDS, '2-ann', duel(20, { chain: 4, bigHit: 3000 }));
    assert.equal(await rankOf(), 'iron', 'four badges');
    await call('/tutorial', ann, { username: 'ann', done: TUTORIAL_UNITS[0].lessons });
    assert.equal(await rankOf(), 'copper', 'a Tutorial unit is the fifth');
    const seen = async (path) => call(path, bob);
    assert.equal((await seen('/stats?username=bob&of=ann')).rank, 'copper');
    assert.equal((await seen('/stats?username=bob')).rivals.find((r) => r.username === 'ann').rank, 'copper');
    assert.equal((await seen('/players')).players.find((p) => p.username === 'ann').rank, 'copper');
    const { room } = await call('/duel/open', ann, { username: 'ann' });
    assert.ok(room);
    assert.equal((await seen('/duel/rooms?username=bob')).rooms.find((r) => r.username === 'ann').rank, 'copper');
  } finally { await app.close(); }
});
