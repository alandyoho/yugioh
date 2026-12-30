import test from 'node:test';
import assert from 'node:assert/strict';
import { turnNotification, responseNotification } from '../src/push.js';

const room = (turnPlayer, extra = {}) => ({ host: 'ann', opponent: 'bob', duel: { startedAt: 1, turn: 4, turnPlayer, ...extra } });

test("It's your turn: sent to the player whose turn it now is", () => {
  const n = turnNotification(room('ann', { turn: 3 }), room('bob'));
  assert.equal(n.to, 'bob');
  assert.equal(n.message.title, "It's your turn");
  assert.equal(n.message.body, 'Turn 4: your duel with ann is waiting for you.');
  assert.deepEqual(n.message.data, { type: 'yourTurn', room: 'ann', rival: 'ann' });
});

test('not for other writes, a new duel, a finished one, or the bot', () => {
  assert.equal(turnNotification(room('ann'), room('ann', { phase: 'battle' })), null, 'the turn did not change');
  assert.equal(turnNotification(null, room('bob')), null);
  assert.equal(turnNotification({ host: 'ann', opponent: 'bob' }, room('bob')), null, 'the duel just started');
  assert.equal(turnNotification(room('ann'), room('bob', { startedAt: 2 })), null, 'a rematch');
  assert.equal(turnNotification(room('ann'), room('bob', { result: { winner: 'ann' } })), null);
  assert.equal(turnNotification(room('ann'), room('bob'), { botName: 'bob' }), null);
});

test("the server pushes It's your turn after the write that passes the turn", async () => {
  const { createServer } = await import('../src/server.js');
  const pushes = [];
  const push = { configured: () => true, send: async (tokens, message) => tokens.map((token) => { pushes.push({ token, message }); return { token, ok: true }; }) };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, push });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const player = async (username) => {
    const { token } = (await go('POST', '/auth/signup', { email: `${username}@example.test`, password: 'secret123' })).body;
    assert.equal((await go('PUT', `/db/users/${username}`, { data: { username, email: `${username}@example.test` } }, token)).status, 200);
    return token;
  };
  try {
    const ann = await player('ann');
    const bob = await player('bob');
    assert.equal((await go('POST', '/push/register', { token: 'c'.repeat(64), username: 'bob' }, bob)).status, 200);
    assert.equal((await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, ann)).status, 200);
    assert.equal((await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, bob)).status, 200);
    const room = (await go('GET', '/db/rooms/ann', undefined, ann)).body.data;
    assert.ok(room.duel, 'the duel started');
    assert.equal(pushes.length, 0, 'not for the start of the duel');
    // Two turn changes: one of them passes the turn to bob, whoever won the coin toss.
    let turnPlayer = room.duel.turnPlayer;
    for (const turn of [2, 3]) {
      const next = turnPlayer === 'ann' ? 'bob' : 'ann';
      assert.equal((await go('PATCH', '/db/rooms/ann', { fields: { 'duel.turnPlayer': next, 'duel.turn': turn, 'duel.phase': 'draw' } }, turnPlayer === 'ann' ? ann : bob)).status, 200);
      turnPlayer = next;
    }
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(pushes.length, 1, 'only bob has a phone registered');
    assert.equal(pushes[0].message.title, "It's your turn");
    assert.deepEqual(pushes[0].message.data, { type: 'yourTurn', room: 'ann', rival: 'ann' });
  } finally {
    await local.close();
  }
});

// ---- "Do you have a response?" ----
const quiet = { startedAt: 1, turn: 4, turnPlayer: 'ann' };
const duelWith = (duel, extra = {}) => ({ host: 'ann', opponent: 'bob', guestBoard: { m1: [], st: [] }, hostBoard: { m1: [], st: [] }, duel: { ...quiet, ...duel }, ...extra });
const told = (duel, extra, was = {}, opts) => responseNotification(duelWith(was, extra), duelWith(duel, extra), opts);
const text = (n) => n && `${n.to}: ${n.message.title} ${n.message.body}`;
const summon = (summons, at = 10) => ({ pendingSummon: { by: 'ann', board: 'hostBoard', at, turn: 4, summons } });
const dweller = { index: 1, id: 1, name: 'Abyss Dweller', how: 'special', atk: 1700 };

test('a Summon the other player can answer asks them for a response, once', () => {
  const n = told(summon([dweller]));
  assert.equal(text(n), 'bob: Do you have a response? ann Special Summoned Abyss Dweller (1700 ATK).');
  assert.equal(n.message.data.type, 'yourTurn', 'every version of the app opens the duel for it');
  assert.equal(n.message.data.room, 'ann');
  assert.equal(told(summon([dweller]), {}, summon([dweller])), null, 'the same window, another write');
  assert.ok(told(summon([dweller], 11), {}, summon([dweller], 10)), 'a new Summon');
  assert.equal(text(told(summon([dweller, { ...dweller, name: 'Swap Frog', how: 'normal' }]))), 'bob: Do you have a response? ann Summoned Abyss Dweller and Swap Frog.');
});

test('activations and Chains go to the player who can answer now, not once they passed', () => {
  const link = (more) => ({ pendingActivation: { by: 'ann', board: 'hostBoard', kind: 'spell', name: 'Dark Hole', at: 5, turn: 4, ...more } });
  assert.equal(text(told(link())), 'bob: Do you have a response? ann activated Dark Hole.');
  assert.equal(text(told(link({ kind: 'monster', name: 'Abyss Dweller' }))), 'bob: Do you have a response? ann activated the effect of Abyss Dweller.');
  assert.equal(text(told(link({ by: 'bob', board: 'guestBoard', name: 'Dark Bribe', kind: 'trap', at: 6, chain: [{ by: 'ann' }] }), {}, link())), 'ann: Do you have a response? bob chained Dark Bribe.');
  assert.equal(told(link({ passed: true })), null);
});

test('an attack: a question only if they could answer, and a face-down card is never named', () => {
  const attack = (more) => ({ pendingAttack: { by: 'ann', status: 'declared', attackerIndex: 1, attackerId: 1, attackerName: 'Dark Magician', targetIndex: null, ...more } });
  assert.equal(text(told(attack())), "bob: You're under attack ann's Dark Magician is attacking you directly.");
  const guestBoard = { m1: [null, { card: { exists: true, set: true, name: 'Man-Eater Bug' } }], st: [null, { exists: true, set: true, setTurn: 1, name: 'Mirror Force', type: 'Trap Card', id: 7, desc: "When an opponent's monster declares an attack: Destroy all your opponent's Attack Position monsters." }] };
  const n = told(attack({ targetIndex: 1, targetName: 'Man-Eater Bug' }), { guestBoard });
  assert.equal(text(n), "bob: Do you have a response? ann's Dark Magician is attacking your face-down monster.");
  assert.equal(told(attack({ targetIndex: 2 }), {}, attack()), null, 'the same attack with another target');
});

test('a choice an effect gives them', () => {
  const n = told({ pendingChoice: { kind: 'discard', by: 'ann', chooser: 'bob', at: 3, name: 'Penalty Game!' } });
  assert.equal(n.to, 'bob');
  assert.equal(n.message.title, 'You have a choice to make');
  assert.match(n.message.body, /^ann used Penalty Game!\./);
});

test('no question once the duel is over, in a rematch, or for the bot', () => {
  assert.equal(told({ ...summon([dweller]), result: { winner: 'ann' } }), null);
  assert.equal(told(summon([dweller]), {}, { startedAt: 0 }), null);
  assert.equal(told(summon([dweller]), {}, {}, { botName: 'bob' }), null);
  assert.equal(responseNotification(null, duelWith(summon([dweller]))), null);
  assert.equal(responseNotification({}, {}), null);
});

test("notifications about one duel share an id Apple accepts, however long the host's name is", () => {
  const long = 'x'.repeat(200);
  const n = responseNotification({ ...duelWith({}), host: long }, { ...duelWith({ pendingChoice: { by: long, chooser: 'bob', at: 1 } }), host: long });
  assert.ok(Buffer.byteLength(n.message.collapse) <= 64);
  assert.equal(told(summon([dweller])).message.collapse, turnNotification(room('ann', { turn: 3 }), room('bob')).message.collapse);
});

test('the server asks the other player after a Summon they can answer, and nobody when they cannot', async () => {
  const { createServer } = await import('../src/server.js');
  const pushes = [];
  const push = { configured: () => true, send: async (tokens, message) => tokens.map((token) => { pushes.push({ token, message }); return { token, ok: true }; }) };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, push });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const player = async (username, phone) => {
    const { token } = (await go('POST', '/auth/signup', { email: `${username}@example.test`, password: 'secret123' })).body;
    await go('PUT', `/db/users/${username}`, { data: { username, email: `${username}@example.test` } }, token);
    assert.equal((await go('POST', '/push/register', { token: phone.repeat(64), username }, token)).status, 200);
    return token;
  };
  const none = () => ({ card: { exists: false } });
  const zones = (n, filled = {}) => Array.from({ length: n }, (_, i) => (filled[i] ? { card: { exists: true, ...filled[i] } } : none()));
  const monster = (id, name) => ({ id, uid: `u${id}`, name, type: 'Normal Monster', race: 'Dragon', attribute: 'WIND', level: 4, atk: 1900, def: 1600, desc: '', user: 'ann', specialSummoned: true });
  try {
    const ann = await player('ann', 'a');
    const bob = await player('bob', 'b');
    await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, ann);
    await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, bob);
    const ready = await go('PATCH', '/db/rooms/ann', { fields: { 'duel.turnPlayer': 'ann', 'duel.turn': 4, 'duel.phase': 'main1', 'hostBoard.m1': zones(6), 'guestBoard.m1': zones(6), 'guestBoard.st': zones(7) } }, ann);
    assert.equal(ready.status, 200);
    await new Promise((r) => setTimeout(r, 50));
    pushes.length = 0;
    assert.equal((await go('PATCH', '/db/rooms/ann', { fields: { 'hostBoard.m1': zones(6, { 1: monster(11, 'Luster Dragon') }) } }, ann)).status, 200);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(pushes.length, 0, 'bob has nothing to answer with');

    const hole = { id: 29401950, uid: 'uHole', name: 'Bottomless Trap Hole', type: 'Trap Card', race: 'Normal', set: true, setTurn: 1, user: 'bob', desc: 'When your opponent Summons a monster(s) with 1500 or more ATK: Destroy that monster(s) with 1500 or more ATK, and if you do, banish it.' };
    await go('PATCH', '/db/rooms/ann', { fields: { 'guestBoard.st': zones(7, { 1: hole }) } }, bob);
    await go('PATCH', '/db/rooms/ann', { fields: { 'hostBoard.m1': zones(6, { 1: monster(11, 'Luster Dragon'), 2: monster(12, 'Alexandrite Dragon') }) } }, ann);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(pushes.length, 1);
    assert.equal(pushes[0].token, 'b'.repeat(64), "bob's phone, not ann's");
    assert.equal(pushes[0].message.title, 'Do you have a response?');
    assert.equal(pushes[0].message.body, 'ann Special Summoned Alexandrite Dragon (1900 ATK).');
    assert.doesNotMatch(JSON.stringify(pushes[0].message), /Bottomless/, "their own Set card isn't on the lock screen");
  } finally {
    await local.close();
  }
});
