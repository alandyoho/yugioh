import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDeckRequest, shuffle } from '../src/duelDecks.js';
import { createServer } from '../src/server.js';

const saved = {
  mainDeck: [
    { id: 1, name: 'Pot of Greed', quantity: 1, desc: '' },
    { id: 2, name: 'Celtic Guardian', quantity: 3, desc: '' },
    { id: 3, name: 'Battle Ox', quantity: 2, desc: '' },
    { id: 4, name: 'Mystical Elf', quantity: 2, desc: 'gains counters' },
  ],
  extraDeck: [{ id: 9, name: 'Utopia', quantity: 1 }, { id: 8, name: 'Gaia Dragon', quantity: 1 }],
};
const room = () => ({ host: 'yugi', opponent: 'kaiba', hostBoard: { hand: [], graveyard: [] }, guestBoard: { hand: [], graveyard: [] }, duel: { startedAt: 100 } });
// These tests use a small deck to keep the counts easy to follow, so the deck rules are left out
// here; the tests at the end check them.
const go = (state, request, username = 'yugi') => applyDeckRequest({ room: state.room, stored: state.stored, username, request, loadDeck: () => saved, random: () => 0.3, rules: () => [] });
// A deck that follows the rules: 40 cards in the Main Deck.
const legal = {
  mainDeck: [...saved.mainDeck.filter((c) => c.name !== 'Pot of Greed'), ...Array.from({ length: 11 }, (_, i) => ({ id: 100 + i, name: `Filler ${i}`, quantity: 3, desc: '' }))],
  extraDeck: saved.extraDeck,
};

test('start deals a hand once per duel, and a reopened screen gets the same Deck back', () => {
  let s = { room: room(), stored: null };
  s = go(s, { op: 'start', deck: 'Starter' });
  assert.equal(s.room.hostBoard.hand.length, 5);
  assert.equal(s.stored.mainDeck.length, 3);
  assert.equal(s.room.hostBoard.deckCount, 3);
  assert.deepEqual(s.stored.extraDeck.map((c) => c.name), ['Gaia Dragon', 'Utopia']);
  assert.ok(s.stored.mainDeck.every((c) => c.user === 'yugi'));
  assert.ok([...s.room.hostBoard.hand, ...s.stored.mainDeck].filter((c) => c.id === 4).every((c) => c.counters === 0));
  const hand = s.room.hostBoard.hand;
  const again = go(s, { op: 'start', deck: 'Starter' });
  assert.equal(again.result.resumed, true);
  assert.deepEqual(again.room.hostBoard.hand, hand);
  // A new duel deals again.
  again.room.duel = { startedAt: 200 };
  again.room.hostBoard = { hand: [], graveyard: [] };
  assert.equal(go(again, { op: 'start', deck: 'Starter' }).result.dealt, 5);
});

test('a duel that began before the server kept Decks: rebuild without dealing', () => {
  const r = room();
  r.hostBoard.hand = [{ id: 2, name: 'Celtic Guardian', user: 'yugi' }];
  r.hostBoard.graveyard = [{ id: 1, name: 'Pot of Greed', user: 'yugi' }];
  r.hostBoard.m1 = [{ card: { exists: false } }, { id: 9, name: 'Utopia', exists: true, user: 'yugi', xyzMaterials: [{ id: 3, name: 'Battle Ox', user: 'yugi' }] }, { id: 50, name: 'Borrowed', exists: true, user: 'kaiba' }];
  const s = go({ room: r, stored: null }, { op: 'start', deck: 'Starter' });
  assert.equal(s.result.rebuilt, true);
  assert.equal(s.room.hostBoard.hand.length, 1);
  // 8 cards, minus Celtic Guardian, Pot of Greed and Battle Ox.
  assert.equal(s.stored.mainDeck.length, 5);
  assert.deepEqual(s.stored.extraDeck.map((c) => c.name), ['Gaia Dragon']);
});

test('draw, mill, shuffle, take and put', () => {
  let s = go({ room: room(), stored: null }, { op: 'start', deck: 'Starter' });
  const top = s.stored.mainDeck[0];
  s = go(s, { op: 'draw', reason: 'effect' });
  assert.equal(s.room.hostBoard.hand.at(-1).id, top.id);
  assert.equal(s.result.mainDeck.length, 2);
  const next = s.stored.mainDeck[0];
  s = go(s, { op: 'mill' });
  assert.equal(s.room.hostBoard.graveyard.at(-1).id, next.id);
  assert.equal(s.room.hostBoard.graveyard.at(-1).exists, false);
  s = go(s, { op: 'shuffle' });
  assert.deepEqual(s.room.duel.event, { by: 'yugi', kind: 'shuffled' });
  s = go(s, { op: 'take', pile: 'extraDeck', id: 9 });
  assert.equal(s.result.card.name, 'Utopia');
  assert.equal(s.room.hostBoard.extraDeckCount, 1);
  s = go(s, { op: 'put', pile: 'extraDeck', card: { ...s.result.card, exists: true, xyzMaterials: [{ name: 'x' }] } });
  assert.deepEqual(s.stored.extraDeck.map((c) => [c.name, !!c.exists, c.xyzMaterials]), [['Gaia Dragon', false, undefined], ['Utopia', false, undefined]]);
  s = go(s, { op: 'put', card: { id: 77, name: 'Kuriboh', exists: true }, position: 'top' });
  assert.equal(s.stored.mainDeck[0].name, 'Kuriboh');
  // Drawing past the end reports it.
  s = go(s, { op: 'draw', count: 10, reason: 'effect' });
  assert.equal(s.result.empty, true);
  assert.equal(s.room.hostBoard.deckCount, 0);
  // The list sent back is sorted, so the order stays secret.
  assert.deepEqual(go(s, { op: 'get' }).result.mainDeck, []);
});

test('only players in the duel, and only before dealing for the wrong duel', () => {
  const s = { room: room(), stored: null };
  assert.throws(() => go(s, { op: 'start', deck: 'Starter' }, 'mallory'), /aren't in this duel/);
  assert.throws(() => go(s, { op: 'draw' }), /not been dealt/);
  assert.equal(shuffle([1, 2, 3], () => 0).length, 3);
});

test('the Deck endpoint: own account only, and the private Deck is never served', async () => {
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const call = async (method, p, { token, body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const signup = async (email) => (await call('POST', '/auth/signup', { body: { email, password: 'secret123' } })).body.token;
    const yugi = await signup('yugi@example.test');
    const kaiba = await signup('kaiba@example.test');
    await call('PUT', '/db/users/yugi', { token: yugi, body: { data: { username: 'yugi', email: 'yugi@example.test' } } });
    await call('PUT', '/db/users/kaiba', { token: kaiba, body: { data: { username: 'kaiba', email: 'kaiba@example.test' } } });
    await call('PUT', '/db/decks/yugi-Starter', { token: yugi, body: { data: legal } });
    await call('PUT', '/db/decks/yugi-Pots', { token: yugi, body: { data: { ...legal, mainDeck: [...legal.mainDeck, { id: 1, name: 'Pot of Greed', quantity: 1 }] } } });
    await call('PUT', '/db/rooms/yugi', { token: yugi, body: { data: { host: 'yugi', opponent: '', hostBoard: { hand: [] }, guestBoard: { hand: [] } } } });
    await call('PATCH', '/db/rooms/yugi', { token: kaiba, body: { fields: { opponent: 'kaiba' } } });

    assert.equal((await call('POST', '/duel/deck', { token: kaiba, body: { host: 'yugi', username: 'yugi', op: 'start', deck: 'Starter' } })).status, 403);
    // A deck with a Forbidden card isn't dealt.
    const refused = await call('POST', '/duel/deck', { token: yugi, body: { host: 'yugi', username: 'yugi', op: 'start', deck: 'Pots' } });
    assert.equal(refused.status, 422);
    assert.match(refused.body.error.message, /Pot of Greed is Forbidden/);
    const start = await call('POST', '/duel/deck', { token: yugi, body: { host: 'yugi', username: 'yugi', op: 'start', deck: 'Starter' } });
    assert.equal(start.status, 200);
    assert.equal(start.body.mainDeck.length, 35);
    const roomNow = (await call('GET', '/db/rooms/yugi', { token: kaiba })).body.data;
    assert.equal(roomNow.hostBoard.hand.length, 5);
    assert.equal(roomNow.hostBoard.deckCount, 35);
    assert.ok(roomNow.duel.log.some((l) => /opening hand/.test(l.text)));
    assert.equal((await call('GET', '/db/duelDecks/yugi~yugi', { token: kaiba })).status, 404);
    const draw = await call('POST', '/duel/deck', { token: yugi, body: { host: 'yugi', username: 'yugi', op: 'draw', reason: 'deck' } });
    assert.equal(draw.status, 409);
    assert.equal(draw.body.error.code, 'extra-draw');
    const effectDraw = await call('POST', '/duel/deck', { token: yugi, body: { host: 'yugi', username: 'yugi', op: 'draw', reason: 'effect' } });
    assert.equal(effectDraw.body.drawn, 1);
    assert.equal((await call('POST', '/duel/deck', { token: yugi, body: { host: 'yugi', username: 'yugi', op: 'nope' } })).status, 400);
  } finally {
    await local.close();
  }
});

test('only a deck that follows the 2014 rules is dealt, and a duel under way keeps its Deck', () => {
  const start = (deck, stored = null, r = room()) => applyDeckRequest({ room: r, stored, username: 'yugi', request: { op: 'start', deck: 'D' }, loadDeck: () => deck, random: () => 0.3 });
  assert.equal(start(legal).stored.mainDeck.length, 35);
  const tooSmall = { mainDeck: saved.mainDeck.filter((c) => c.name !== 'Pot of Greed'), extraDeck: [] };
  assert.throws(() => start(tooSmall), (e) => e.status === 422 && /has 7 cards: it needs at least 40/.test(e.message));
  const limited = { ...legal, mainDeck: [...legal.mainDeck, { id: 7, name: 'Dark Hole', quantity: 2 }] };
  assert.throws(() => start(limited), /2 copies of Dark Hole: Limited cards can have at most 1/);
  // Dealt before the deck changed: reopening the duel gets the same Deck back.
  const dealt = start(legal);
  const again = applyDeckRequest({ room: dealt.room, stored: dealt.stored, username: 'yugi', request: { op: 'start', deck: 'D' }, loadDeck: () => limited });
  assert.equal(again.result.resumed, true);
});

test('one normal draw a turn; card effects and chosen extra draws are separate', () => {
  let s = go({ room: room(), stored: null }, { op: 'start', deck: 'Starter' });
  const at = (duel) => { s = { ...s, room: { ...s.room, duel: { ...s.room.duel, ...duel } } }; };
  // Turn 1, the player going first: no draw.
  at({ turn: 1, turnPlayer: 'yugi', phase: 'draw' });
  assert.throws(() => go(s, { op: 'draw', reason: 'deck' }), (e) => e.code === 'extra-draw' && /goes first/.test(e.message));
  // The other player's turn.
  at({ turn: 2, turnPlayer: 'kaiba', phase: 'draw' });
  assert.throws(() => go(s, { op: 'draw', reason: 'deck' }), (e) => e.code === 'extra-draw' && /not your turn/.test(e.message));
  // Your Draw Phase: one draw, then (once it's recorded) no more.
  at({ turn: 3, turnPlayer: 'yugi', phase: 'draw' });
  s = go(s, { op: 'draw', reason: 'deck' });
  assert.equal(s.result.drawn, 1);
  at({ drawnTurn: 3 });
  assert.throws(() => go(s, { op: 'draw', reason: 'deck' }), (e) => e.code === 'extra-draw' && /already drawn/.test(e.message));
  at({ phase: 'main1' });
  assert.throws(() => go(s, { op: 'draw', reason: 'deck' }), (e) => e.code === 'extra-draw');
  // Pot of Greed's draws, and an extra draw the player chose (logged).
  assert.equal(go(s, { op: 'draw', reason: 'effect' }).result.drawn, 1);
  // The automatic Draw Phase draw and older app builds send no reason: not checked.
  assert.equal(go(s, { op: 'draw' }).result.drawn, 1);
  const extra = go(s, { op: 'draw', reason: 'extra' });
  assert.equal(extra.result.drawn, 1);
  assert.deepEqual(extra.room.duel.event, { by: 'yugi', kind: 'extraDraw' });
});

test('the Deck in draw order only when asked for, and the look is logged', () => {
  let s = go({ room: room(), stored: null }, { op: 'start', deck: 'Starter' });
  const plain = go(s, { op: 'get' });
  assert.equal(plain.result.drawOrder, undefined);
  const ordered = go(s, { op: 'get', order: 'draw' });
  assert.deepEqual(ordered.result.drawOrder.map((c) => c.id), s.stored.mainDeck.map((c) => c.id));
  assert.deepEqual(ordered.room.duel.event, { by: 'yugi', kind: 'deckOrder' });
  // Drawing while it's shown keeps it current: the drawn card is gone from the front.
  const drew = go(s, { op: 'draw', reason: 'effect', order: 'draw' });
  assert.equal(drew.result.drawOrder[0].id, s.stored.mainDeck[1].id);
});

test("the Deck endpoint sends picture links with the address the client used", async () => {
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const funnel = { 'X-Forwarded-For': '198.51.100.7', 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'pi.example.ts.net' };
  const call = async (method, p, { token, body, headers = {} } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const yugi = (await call('POST', '/auth/signup', { body: { email: 'yugi@example.test', password: 'secret123' } })).body.token;
    await call('PUT', '/db/users/yugi', { token: yugi, body: { data: { username: 'yugi', email: 'yugi@example.test' } } });
    const pictured = { ...legal, mainDeck: legal.mainDeck.map((c) => ({ ...c, card_images: [{ id: c.id, image_url_small: `http://127.0.0.1:4000/files/${c.id}_small.jpg` }] })) };
    await call('PUT', '/db/decks/yugi-Starter', { token: yugi, body: { data: pictured } });
    await call('PUT', '/db/rooms/yugi', { token: yugi, body: { data: { host: 'yugi', opponent: '', hostBoard: { hand: [] }, guestBoard: { hand: [] } } } });
    await call('POST', '/duel/deck', { token: yugi, body: { host: 'yugi', username: 'yugi', op: 'start', deck: 'Starter' } });
    const got = await call('POST', '/duel/deck', { token: yugi, headers: funnel, body: { host: 'yugi', username: 'yugi', op: 'get' } });
    assert.equal(got.status, 200);
    const links = got.body.mainDeck.map((c) => c.card_images[0].image_url_small);
    assert.ok(links.length > 0);
    assert.ok(links.every((l) => l.startsWith('https://pi.example.ts.net/files/')), links[0]);
  } finally {
    await local.close();
  }
});
