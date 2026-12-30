import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';
import { readReport } from '../src/timing.js';
const phone = await import('../../backend/timing.js').catch(() => null);

test('a report keeps only the numbers it should', () => {
  const total = { n: 5, mid: 90, p90: 120, max: 200 };
  const r = readReport({ trip: 80, username: 'ann', kinds: { write: { total: { ...total, card: 'x' }, note: 'y' }, secret: { total } } }, Date.UTC(2026, 11, 30, 4, 59));
  assert.deepEqual(r, { hour: '2026-12-30T04:00Z', trip: 80, kinds: { write: { total } } });
  for (const bad of [null, {}, { trip: 80 }, { trip: -1, kinds: { write: { total } } }, { trip: '80', kinds: { write: { total } } }, { trip: 80, kinds: { write: { total: { ...total, max: 1e9 } } } }]) assert.equal(readReport(bad), null);
});

test('the server says how long it took, and takes reports from signed-in players only', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timing-'));
  const app = createServer({ dataDir, log: { error() {} } });
  try {
    const { port } = await app.listen(0, '127.0.0.1'), base = `http://127.0.0.1:${port}`;
    assert.match((await fetch(`${base}/health`)).headers.get('x-took'), /^\d+\.\d$/);
    const post = (p, body, token) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    const report = { trip: 80, kinds: { write: { total: { n: 5, mid: 90, p90: 120, max: 200 } } } };
    assert.equal((await post('/timing', report)).status, 401);
    const { token } = await (await post('/auth/signup', { email: 'timing@example.test', password: 'secret123' })).json();
    assert.equal((await post('/timing', { trip: 'x' }, token)).status, 400);
    assert.equal((await post('/timing', report, token)).status, 200);
    const kept = fs.readFileSync(path.join(dataDir, 'request-times.jsonl'), 'utf8');
    assert.equal(kept.trim().split('\n').length, 1);
    assert.doesNotMatch(kept, /timing@|uid|127\.0/);
  } finally { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});

test('the phone sums up its waits and sends them now and then', { skip: !phone && 'no app code here' }, async () => {
  let clock = 0; const sent = [];
  const t = phone.createTiming({ every: 4, now: () => clock, ping: async () => { clock += 70; }, send: async (r) => { sent.push(r); } });
  assert.equal(t.note('PATCH', '/db/rooms/a', 100, 10), null);
  t.note('PATCH', '/db/rooms/a', 300, NaN);
  t.note('GET', '/health', 5, 1); t.note('POST', '/duel/deck', 900_000, 1);
  t.note('POST', '/duel/deck', 90, 200);
  await t.note('GET', '/db/users/a', 50, 5);
  assert.deepEqual(sent, [{ trip: 70, kinds: {
    write: { total: { n: 2, mid: 300, p90: 300, max: 300 }, away: { n: 1, mid: 90, p90: 90, max: 90 } },
    deck: { total: { n: 1, mid: 90, p90: 90, max: 90 }, away: { n: 1, mid: 0, p90: 0, max: 0 } },
    other: { total: { n: 1, mid: 50, p90: 50, max: 50 }, away: { n: 1, mid: 45, p90: 45, max: 45 } } } }]);
  assert.ok(readReport(sent[0]), 'the server accepts it');
  const broken = phone.createTiming({ every: 1, ping: async () => { throw new Error('offline'); }, send: async () => {} });
  await broken.note('GET', '/db/users/a', 50, 5);
});
