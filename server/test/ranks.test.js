import test from 'node:test';
import assert from 'node:assert/strict';
import { nextRank, rankFor, rankInfo, RANKS } from '../shared/ranks.js';
import { lostPerDay, xpOf } from '../shared/xp.js';
import { RECORDS } from '../src/duelRecords.js';
import { TUTORIAL_UNITS } from '../shared/tutorial-units.js';
import { createServer } from '../src/server.js';

const DAY = 24 * 60 * 60 * 1000;
const facts = { cards: {}, summons: {}, lowest: 5000, end: 5000 };
const duel = (at, winner = 'ann', more = {}, mine = {}) => {
  const guest = more.guest || 'bob';
  return { at, startedAt: at - 1, turns: 8, first: 'ann', host: 'ann', guest, winner, how: 'life', bot: false, match: null, ...more, players: { ann: { ...facts, ...mine }, [guest]: facts } };
};
// Only the duels, without the badges they'd earn.
const xp = (records, now = records.at(-1).at) => xpOf(records, 'ann', null, now, []);
const day = (n) => n * DAY;

test('more XP, a higher rank, up to diamond', () => {
  const id = (n) => (rankFor(n) || { id: null }).id;
  assert.deepEqual(RANKS.map((r) => r.id), ['iron', 'copper', 'silver', 'gold', 'platinum', 'diamond']);
  RANKS.forEach((r, i) => { if (i) assert.ok(r.at - RANKS[i - 1].at > (i > 1 ? RANKS[i - 1].at - RANKS[i - 2].at : 0), 'each step longer than the last'); });
  for (const r of RANKS) assert.deepEqual([rankFor(r.at).id, id(r.at - 1) === r.id, rankInfo(r.id)], [r.id, false, r]);
  assert.deepEqual([id(0), id(1e6), nextRank(0).id, nextRank(1e6), rankInfo('wood')], [null, 'diamond', 'iron', null, null]);
});

test('what a duel is worth', () => {
  assert.equal(xp([duel(1)]).xp, 100, 'an 8-turn win');
  assert.equal(xp([duel(1, 'bob')]).xp, 40, 'a loss');
  assert.equal(xp([duel(1, null)]).xp, 60, 'a draw');
  assert.equal(xp([duel(1, 'ann', { turns: 20 })]).xp, 160);
  assert.equal(xp([duel(1, 'ann', { turns: 90 })]).xp, 160, 'stalling earns no more');
  assert.equal(xp([duel(1, 'ann', { bot: true })]).xp, 25, 'the practice bot');
  assert.equal(xp([duel(1, 'ann', { how: 'surrender', turns: 2 })]).xp, 0);
  assert.equal(xp([duel(1, 'bob', { how: 'surrender', turns: 2 })]).xp, 0, 'for either player');
  assert.equal(xp([duel(1, 'ann', { how: 'surrender', turns: 3 })]).xp, 75);
  assert.equal(xpOf([], 'ann', null, 5).xp, 0);
  assert.equal(xpOf([duel(1)], 'zed', null, 5).last, null, 'not in it');
});

test('wins in a row are worth more, up to half', () => {
  const run = Array.from({ length: 8 }, (_, i) => duel(day(i + 1)));
  const last = (records) => { const { duel: d, streak } = xp(records).last; return [d, streak]; };
  assert.deepEqual([1, 2, 3, 6, 8].map((n) => last(run.slice(0, n))), [[100, 0], [100, 10], [100, 20], [100, 50], [100, 50]]);
  assert.deepEqual(last([run[0], run[1], duel(day(3), 'bob'), duel(day(4))]), [100, 0], 'a loss ends it');
  assert.deepEqual(last([run[0], duel(day(2), 'kaiba-bot', { bot: true, guest: 'kaiba-bot' }), duel(day(3))]), [100, 10], 'the bot does not');
  assert.deepEqual(last([run[0], run[1], duel(day(3), 'bob')]), [40, 0], 'nor does it pay for a loss');
});

test('the same opponent over and over is worth half after five in a day', () => {
  const lost = (n, more) => duel(n * 1000, 'bob', more);
  const five = [1, 2, 3, 4, 5].map((n) => lost(n));
  assert.equal(xp(five).last.duel, 40);
  assert.equal(xp([...five, lost(6)]).last.duel, 20);
  assert.equal(xp([...five, duel(6000, 'cat', { guest: 'cat' })]).last.duel, 40, 'someone else');
  assert.equal(xp([...five, duel(DAY + 6000, 'bob')]).last.duel, 40, 'a day later');
});

test('badges add theirs, gold ones more', () => {
  const { xp: all, last } = xpOf([duel(10, 'ann', {}, { bigHit: 5000 })], 'ann', null, 10);
  assert.deepEqual([last.duel, last.badges, last.total, all], [100, 450, 550, 550], 'First Win, Heavy Hitter, and Devastator in gold');
  assert.deepEqual([last.rank, last.before, last.after], ['iron', 0, 550]);
  const done = { done: TUTORIAL_UNITS[0].lessons, units: { [TUTORIAL_UNITS[0].id]: 20 } };
  const after = xpOf([duel(10)], 'ann', done, 20);
  assert.deepEqual([after.xp, after.last.total, after.since], [300, 200, 20], "a Tutorial badge isn't the duel's");
});

test('after a week away, a little is lost each day, but never a rank', () => {
  const start = xp([duel(0)]);
  assert.deepEqual([start.xp, start.losing, start.safeUntil], [100, 0, day(8)]);
  const later = (days, records = [duel(0)]) => xp(records, day(days));
  assert.deepEqual([later(7.9).xp, later(7.9).losing], [100, 0]);
  assert.deepEqual([later(8).xp, later(8).losing, later(10).xp], [90, 10, 70]);
  assert.deepEqual([later(500).xp, later(500).losing, later(500).safeUntil], [0, 0, null]);
  // 16 wins at once, for Copper.
  const many = Array.from({ length: 16 }, (_, i) => duel(i, 'ann', { turns: 20, guest: `f${i}` }));
  const top = xp(many);
  assert.equal(top.rank, 'copper');
  assert.equal(lostPerDay(top.xp), 70, '2% of the way from Copper to Silver');
  assert.equal(top.xp - later(9, many).xp, 70);
  const long = later(400, many);
  assert.deepEqual([long.xp, long.rank, long.losing], [rankInfo('copper').at, 'copper', 0], 'the floor');
  const back = xp([...many, duel(day(400), 'bob')]);
  assert.deepEqual([back.xp, back.last.rank, back.safeUntil], [rankInfo('copper').at + 40, null, day(408)], 'carries on from there');
  assert.deepEqual([back.last.before, back.last.after], [rankInfo('copper').at, back.xp], 'after what was lost');
  assert.equal(xp([duel(0), duel(day(7), 'bob')], day(14)).xp, 140, 'any XP starts the week again');
  assert.equal(xp([duel(0), duel(day(7), 'bob', { how: 'surrender', turns: 1 })], day(14)).xp, 30, 'but a duel worth nothing does not');
  assert.equal(lostPerDay(1e6), lostPerDay(rankInfo('platinum').at), 'at the top');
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
    const at = Date.now() - 5000;
    app.db.putDocument(RECORDS, '1-ann', duel(at));
    assert.equal(await rankOf(), null, '200 XP');
    app.db.putDocument(RECORDS, '2-ann', duel(at + 10, 'ann', {}, { bigHit: 3000, chain: 4 }));
    assert.equal(await rankOf(), 'iron', 'three more badges');
    for (let i = 0; i < 12; i += 1) app.db.putDocument(RECORDS, `3-${i}`, duel(at + 20 + i, 'ann', { turns: 20, guest: `f${i}` }));
    assert.equal(await rankOf(), 'copper');
    await call('/tutorial', ann, { username: 'ann', done: TUTORIAL_UNITS[0].lessons });
    const { xp: mine } = await call('/stats?username=ann', ann);
    assert.ok(mine.xp > rankInfo('copper').at && mine.last.startedAt === at + 30 && mine.losing === 0);
    const seen = async (path) => call(path, bob);
    assert.equal((await seen('/stats?username=bob&of=ann')).rank, 'copper');
    assert.equal((await seen('/stats?username=bob')).rivals.find((r) => r.username === 'ann').rank, 'copper');
    assert.equal((await seen('/players')).players.find((p) => p.username === 'ann').rank, 'copper');
    const { room } = await call('/duel/open', ann, { username: 'ann' });
    assert.ok(room);
    assert.equal((await seen('/duel/rooms?username=bob')).rooms.find((r) => r.username === 'ann').rank, 'copper');
  } finally { await app.close(); }
});
