import test from 'node:test';
import assert from 'node:assert/strict';
import { dueReview, reminderFor, withLessons, withReview } from '../shared/tutorial-units.js';
import { createServer } from '../src/server.js';

const HOUR = 60 * 60_000, DAY = 24 * HOUR;
const NOON = Date.UTC(2027, 0, 4, 12);

test('a question comes back after 1, 3 and 7 days, then never again', () => {
  let kept = withLessons(null, ['zero', 'first-blood'], NOON);
  assert.deepEqual(Object.keys(kept.review), ['zero'], 'the final has no question');
  assert.equal(dueReview(kept, NOON + HOUR), null);
  for (const [n, day] of [[0, 1], [1, 3], [2, 7]]) {
    assert.equal(dueReview(kept, NOON + (day - 1) * DAY + 19 * HOUR), null, `not before day ${day}`);
    assert.deepEqual(dueReview(kept, NOON + day * DAY), { lesson: 'zero', n, more: 0 });
    kept = withReview(kept, 'zero', true, NOON + day * DAY);
  }
  assert.deepEqual(kept.review, {});
  assert.deepEqual(withLessons(kept, ['zero'], NOON + 9 * DAY).review, {}, 'playing the lesson again starts nothing');
});

test('a wrong answer brings it back the next day; an answer sent twice counts once', () => {
  const kept = withLessons(null, ['zero', 'read'], NOON);
  const wrong = withReview(kept, 'zero', false, NOON + DAY);
  assert.deepEqual(dueReview(wrong, NOON + DAY), { lesson: 'read', n: 0, more: 0 });
  assert.deepEqual([wrong.review.zero.n, dueReview(wrong, NOON + 2 * DAY).more], [0, 1]);
  assert.equal(withReview(wrong, 'zero', true, NOON + DAY), wrong);
  assert.equal(withReview(kept, 'constructor', true, NOON + DAY), kept);
  // A late answer doesn't bring the next one the same day.
  const late = withReview(kept, 'zero', true, NOON + 30 * DAY);
  assert.ok(late.review.zero.due > NOON + 30 * DAY + 19 * HOUR);
});

test('one reminder an evening at most, three without an answer, and none when it’s off', () => {
  const kept = { ...withLessons(null, ['zero'], NOON), offset: -8 * 60 }; // noon in London is 4 in the morning in Los Angeles
  const evening = NOON + DAY + 14 * HOUR; // 18:00 there
  assert.equal(reminderFor(kept, evening), true);
  assert.equal(reminderFor(kept, evening - 3 * HOUR), false, 'the afternoon');
  assert.equal(reminderFor(kept, evening + 4 * HOUR), false, 'too late at night');
  assert.equal(reminderFor(kept, evening - DAY), false, 'nothing is waiting');
  assert.equal(reminderFor({ ...kept, noReminders: true }, evening), false);
  assert.equal(reminderFor({ ...kept, offset: undefined }, evening), false);
  assert.equal(reminderFor({ ...kept, reminded: evening - HOUR }, evening), false);
  assert.equal(reminderFor({ ...kept, reminded: evening - DAY }, evening), true);
  assert.equal(reminderFor({ ...kept, unanswered: 3 }, evening + DAY), false);
  assert.equal(withReview({ ...kept, unanswered: 3 }, 'zero', false, evening).unanswered, 0, 'an answer starts them again');
});

test('the server keeps the reviews, the switch, and sends the reminder to that player alone', async () => {
  const sent = [];
  const app = createServer({ dataDir: ':memory:', log: { log() {}, error() {}, warn() {} }, push: { send: async (tokens, message) => { sent.push({ tokens, message }); return []; } } });
  const { port } = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const post = async (path, token, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  try {
    const tokens = {};
    for (const name of ['ann', 'bob']) {
      tokens[name] = (await post('/auth/signup', null, { email: `${name}@example.test`, password: 'test-pass-1' })).token;
      app.db.putDocument('users', name, { username: name, email: `${name}@example.test` });
      app.db.savePushToken(name[0].repeat(64), name);
    }
    const first = await post('/tutorial', tokens.ann, { username: 'ann', done: ['zero'], offset: 0 });
    assert.deepEqual([first.status, first.done, first.review, first.reminders], [200, ['zero'], null, true]);
    assert.equal((await post('/tutorial/review', tokens.bob, { username: 'ann', lesson: 'zero', right: true })).status, 403);
    // As if it had been finished two days ago.
    const past = (days) => { const kept = app.db.getDocument('tutorial', 'ann'); app.db.putDocument('tutorial', 'ann', { ...kept, review: { zero: { n: 0, from: Date.now() - days * DAY, due: Date.now() - DAY } } }); };
    past(2);
    assert.deepEqual((await post('/tutorial', tokens.ann, { username: 'ann', done: [] })).review, { lesson: 'zero', n: 0, more: 0 });
    const evening = new Date(); evening.setUTCHours(18, 0, 0, 0);
    app.remindReviews(+evening); app.remindReviews(+evening + HOUR);
    assert.deepEqual(sent.map((s) => [s.tokens, s.message.data.type]), [[['a'.repeat(64)], 'review']]);
    assert.equal((await post('/tutorial', tokens.ann, { username: 'ann', done: [], reminders: false })).reminders, false);
    app.remindReviews(+evening + DAY);
    assert.equal(sent.length, 1);
    assert.equal((await post('/tutorial/review', tokens.ann, { username: 'ann', lesson: 'zero', right: true })).review, null);
    assert.equal(app.db.getDocument('tutorial', 'ann').review.zero.n, 1);
    // Someone who has finished nothing can switch it off too.
    assert.equal((await post('/tutorial', tokens.bob, { username: 'bob', done: [], reminders: false })).reminders, false);
  } finally { await app.close(); }
});
