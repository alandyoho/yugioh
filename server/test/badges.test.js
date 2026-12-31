import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGES, badgeOf, badgesOf, mainType } from '../shared/badges.js';
import { addFacts, monsterTypes, RECORDS } from '../src/duelRecords.js';
import { createServer } from '../src/server.js';

let at = 0;
const rec = (winner, mine = {}, more = {}) => ({
  at: (at += 10), startedAt: at - 5, turns: 6, first: 'ann', host: 'ann', guest: 'bob', winner, how: 'life', bot: false, match: null, ...more,
  players: { ann: { cards: {}, summons: {}, chain: 0, bigHit: 0, bigTurn: 0, lowest: 5000, end: 5000, deck: 'A', ...mine }, [more.guest || 'bob']: { cards: {}, summons: {}, lowest: 0, end: 0, deck: 'B' } },
});
const earned = (records, name = 'ann') => badgesOf(records, name).filter((b) => b.earned).map((b) => b.id);
const has = (id, ...records) => earned(records).includes(id);

test('sixty-three badges, each its own', () => {
  assert.equal(BADGES.length, 63);
  assert.equal(new Set(BADGES.map((b) => b.id)).size, 63);
  assert.equal(new Set(BADGES.map((b) => b.name)).size, 63);
  assert.equal(new Set(BADGES.map((b) => b.how)).size, 63);
  assert.deepEqual(earned([]), []);
  assert.equal(badgeOf('nope'), null);
});

test('earned in the duel that reaches the goal, and kept', () => {
  const records = [rec('ann'), rec('ann'), rec('ann'), rec('bob')];
  const streak = badgesOf(records, 'ann').find((b) => b.id === 'streak-3');
  assert.deepEqual([streak.earned, streak.duel, streak.have], [records[2].at, records[2].startedAt, 3]);
  assert.equal(badgesOf([...records].reverse(), 'ann').find((b) => b.id === 'streak-3').earned, records[2].at, 'in any order');
  assert.equal(badgesOf(records, 'ann').find((b) => b.id === 'wins-10').have, 3);
  assert.equal(has('streak-3', rec('ann'), rec('ann'), rec(null), rec('ann')), false, 'a draw ends a streak');
});

test('one duel is enough for these', () => {
  assert.ok(has('heart', rec('ann', { lowest: 499 })));
  assert.ok(!has('heart', rec('ann', { lowest: 500 })));
  assert.ok(!has('heart', rec('bob', { lowest: 0 })), 'you have to win');
  assert.ok(!has('heart', rec('ann', { lowest: 100 }, { how: 'surrender' })));
  assert.ok(has('wire', rec('ann', { end: 100 })) && !has('wire', rec('ann', { end: 150 })));
  assert.ok(has('untouched', rec('ann', { lowest: 8000 })));
  assert.ok(has('exodia', rec('ann', {}, { how: 'exodia' })));
  assert.ok(has('deck-out', rec('ann', {}, { how: 'deck' })));
  assert.ok(has('fast', rec('ann', {}, { turns: 3 })) && !has('fast', rec('ann', {}, { turns: 4 })));
  assert.ok(has('long', rec('ann', {}, { turns: 21 })) && !has('long', rec('ann', {}, { turns: 20 })));
  assert.ok(has('one-turn', rec('bob', { bigTurn: 8000 })), 'also in a duel you lost');
  assert.deepEqual(earned([rec('bob', { chain: 4 })]), ['chain-3', 'chain-4']);
  assert.ok(has('all-kinds', rec('bob', { summons: { fusion: 1, ritual: 1 } }), rec('bob', { summons: { synchro: 1, xyz: 2 } })));
  assert.ok(has('storm', rec('bob', { summons: { xyz: 3, synchro: 2 } })) && !has('storm', rec('bob', { summons: { xyz: 3 } }), rec('bob', { summons: { xyz: 2 } })));
});

test('ten losses in a row', () => {
  const lost = (n) => Array.from({ length: n }, () => rec('bob'));
  assert.ok(has('losses-10', ...lost(10)));
  assert.ok(!has('losses-10', ...lost(9), rec('ann'), rec('bob')));
  assert.ok(!has('losses-10', ...lost(9), rec(null), rec('bob')), 'a draw ends it');
  assert.ok(has('losses-10', ...lost(10), rec('ann')), 'and it stays earned');
});

test('won without the Extra Deck, against someone who used theirs', () => {
  const duel = (mine, theirs, winner = 'ann', more = {}) => { const r = rec(winner, mine, more); Object.assign(r.players.bob, theirs); return r; };
  assert.ok(has('no-extra', duel({ extra: 0 }, { extra: 1 })));
  assert.ok(has('no-extra', duel({ extra: 0, summons: { synchro: 1 } }, { extra: 1 })), 'one brought back from a graveyard is fine');
  assert.ok(has('no-extra', duel({ extra: 0 }, { extra: 2 }, 'ann', { how: 'surrender' })));
  assert.ok(!has('no-extra', duel({ extra: 1 }, { extra: 1 })));
  assert.ok(!has('no-extra', duel({ extra: 0 }, { extra: 0 })));
  assert.ok(!has('no-extra', duel({ extra: 0 }, { extra: 1 }, 'bob')));
  assert.ok(has('no-extra', duel({}, { summons: { xyz: 1 } })) && !has('no-extra', duel({ summons: { fusion: 1 } }, { summons: { xyz: 1 } })), 'older records');
});

test('a monster from the Extra Deck, or back from a graveyard', () => {
  const room = (m1, graveyard = []) => ({ host: 'ann', opponent: 'bob', duel: { startedAt: 1, turn: 1 }, hostBoard: { m1, graveyard, lifePoints: 8000 }, guestBoard: { lifePoints: 8000 } });
  const dragon = { id: 1, uid: 'x1', name: 'Stardust Dragon', type: 'Synchro Monster', exists: true };
  const line = [{ text: 'ann summoned Stardust Dragon.' }];
  const first = addFacts(null, room([]), room([dragon]), line).players.ann;
  assert.deepEqual([first.extra, first.summons.synchro], [1, 1]);
  const back = addFacts(null, room([], [dragon]), room([dragon]), line).players.ann;
  assert.deepEqual([back.extra, back.summons.synchro], [0, 1]);
});

test('won with a Deck of one Type', () => {
  assert.ok(has('type-dragon', rec('ann', { types: { Dragon: 8, Fairy: 2 } })));
  assert.ok(!has('type-dragon', rec('ann', { types: { Dragon: 11, Fairy: 3 } })), '79%');
  assert.ok(!has('type-dragon', rec('ann', { types: { Dragon: 9 } })), 'too few monsters');
  assert.ok(!has('type-dragon', rec('bob', { types: { Dragon: 20 } })));
  assert.ok(has('type-winged-beast', rec('ann', { types: { 'Winged Beast': 12 } })));
  assert.equal(mainType(undefined), null);
  assert.deepEqual(monsterTypes([{ type: 'Effect Monster', race: 'Dragon' }, { type: 'Normal Monster', race: 'Dragon', quantity: 3 }, { type: 'Spell Card', race: 'Normal' }, null]), { Dragon: 4 });
});

test('a Match won 2–0', () => {
  const match = (wins, over = true) => ({ match: { over, winner: over ? 'ann' : null, wins } });
  assert.ok(has('sweep', rec('ann', {}, match({ ann: 1, bob: 0 }, false)), rec('ann', {}, match({ ann: 2, bob: 0 }))));
  assert.ok(!has('sweep', rec('ann', {}, match({ ann: 2, bob: 1 }))));
});

test('the practice bot counts for one badge only', () => {
  const bot = (winner) => rec(winner, { bigTurn: 9000, chain: 6 }, { bot: true, guest: 'kaiba-bot' });
  assert.deepEqual(earned([bot('ann')]), ['bot']);
  assert.deepEqual(earned([bot('kaiba-bot')]), []);
});

test('over the network: seen by friends, shown only when earned', async () => {
  const app = createServer({ dataDir: ':memory:', log: { log() {}, error() {}, warn() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  try {
    const call = (path, token, body, method = body ? 'POST' : 'GET') => fetch(base + path, { method, headers: { 'content-type': 'application/json', connection: 'close', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    const join = async (name, friend) => {
      const { token } = await (await call('/auth/signup', null, { email: `${name}@example.test`, password: 'test-pass-1' })).json();
      app.db.putDocument('users', name, { username: name, email: `${name}@example.test`, friends: [friend] });
      return token;
    };
    const ann = await join('ann', 'bob'), bob = await join('bob', 'ann');
    app.db.putDocument(RECORDS, '1', rec('ann'));
    assert.equal((await call('/badges/show', ann, { username: 'ann', badge: 'exodia' })).status, 403, 'not earned');
    assert.equal((await call('/badges/show', bob, { username: 'ann', badge: 'first-win' })).status, 403, 'not your page');
    assert.equal((await call('/badges/show', ann, { username: 'ann', badge: 'first-win' })).status, 200);
    const seen = await (await call('/stats?username=bob&of=ann', bob)).json();
    assert.deepEqual([seen.badge, seen.badges.filter((b) => b.earned).map((b) => b.id)], ['first-win', ['first-win']]);
    assert.equal((await call('/db/users/ann', ann, { fields: { badge: 'exodia' } }, 'PATCH')).status, 403, 'not around the check');
    assert.equal((await call('/db/users/ann', ann, { fields: { hosting: false } }, 'PATCH')).status, 200);
    assert.equal((await call('/badges/show', ann, { username: 'ann', badge: null })).status, 200);
    assert.equal((await (await call('/stats?username=ann', ann)).json()).badge, null);
  } finally { await app.close(); }
});
