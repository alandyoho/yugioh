import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDeckOut } from '../src/duelDecks.js';
import { createServer } from '../src/server.js';

const room = (duel) => ({ host: 'ann', opponent: 'bob', duel: { startedAt: 5, turn: 2, turnPlayer: 'bob', phase: 'draw', deckOut: null, ...duel } });
const deck = (cards, startedAt = 5) => () => ({ startedAt, mainDeck: Array.from({ length: cards }, (_, i) => ({ id: i })) });
const said = room({ deckOut: 'bob', drawnTurn: 2 });

test("a player with cards left can't lose by running out, and keeps their draw", () => {
  const kept = checkDeckOut(room({ drawnTurn: 1 }), said, deck(35)).duel;
  assert.equal(kept.deckOut, null);
  assert.equal(kept.drawnTurn, 1);
  assert.equal(checkDeckOut(room(), said, deck(1)).duel.deckOut, null);
});

test('an empty Deck still loses, and so does one the server knows nothing about', () => {
  assert.equal(checkDeckOut(room(), said, deck(0)), said);
  assert.equal(checkDeckOut(room(), said, () => null), said);
  assert.equal(checkDeckOut(room(), said, deck(35, 4)), said, "another duel's Deck");
  const other = room({ phase: 'main1' });
  assert.equal(checkDeckOut(room(), other, () => { throw new Error('not looked up'); }), other);
});

test('over the network: the duel goes on, and the card can still be drawn', async () => {
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    const answer = await res.json();
    assert.ok(res.ok, `${method} ${url}: ${res.status} ${JSON.stringify(answer).slice(0, 200)}`);
    return answer;
  };
  try {
    const tokens = {};
    for (const name of ['ann', 'bob']) {
      tokens[name] = (await go('POST', '/auth/signup', { email: `${name}@example.test`, password: 'secret123' })).token;
      await go('PUT', `/db/users/${name}`, { data: { username: name, email: `${name}@example.test` } }, tokens[name]);
    }
    await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, tokens.ann);
    await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, tokens.bob);
    const now = async () => (await go('GET', '/db/rooms/ann', undefined, tokens.ann)).data;
    const { duel } = await now();
    const player = duel.turnPlayer === 'ann' ? 'bob' : 'ann';
    const cards = Array.from({ length: 2 }, (_, i) => ({ id: 100 + i, name: `Card ${i}`, type: 'Normal Monster', desc: '' }));
    local.db.putDocument('duelDecks', `ann~${player}`, { startedAt: duel.startedAt, deck: 'Test', mainDeck: cards, extraDeck: [] });
    await go('PATCH', '/db/rooms/ann', { fields: { 'duel.turnPlayer': player, 'duel.turn': 2, 'duel.phase': 'draw' } }, tokens[duel.turnPlayer]);
    const giveUp = () => go('PATCH', '/db/rooms/ann', { fields: { 'duel.deckOut': player, 'duel.drawnTurn': 2 } }, tokens[player]);
    await giveUp();
    const after = await now();
    assert.equal(after.duel.result, null);
    assert.notEqual(after.duel.drawnTurn, 2);
    const draw = () => go('POST', '/duel/deck', { host: 'ann', username: player, op: 'draw' }, tokens[player]);
    // Drawn by hand from the Deck: that was this turn's draw, so reopening the duel won't draw again.
    assert.equal((await go('POST', '/duel/deck', { host: 'ann', username: player, op: 'draw', reason: 'deck' }, tokens[player])).drawn, 1);
    assert.equal((await now()).duel.drawnTurn, 2);
    assert.equal((await draw()).drawn, 1);
    assert.equal((await draw()).drawn, 0);
    await giveUp();
    assert.equal((await now()).duel.result.reason, `${player} couldn't draw a card`);
  } finally {
    await local.close();
  }
});
