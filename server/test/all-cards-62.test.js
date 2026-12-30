// Round 62: deals and guesses with the other player, cards face-up in the Deck, and hand limit discards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, candidates, matchesFilter, declaredFilter, boardNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applySpecial } from '../src/special-effects.js';
let id = 61950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const effects = (name) => parseActions({ name, type: 'x', desc: 'x' }).effects;
const special = (self, mine, theirs, r) => applySpecial({ room: r, mine, theirs, username: 'yugi', request: { name: self.name, id: self.id, uid: self.uid, theirTop: true }, random: Math.random });
const draw = (username, r, deck, count = 1) => applyDeckRequest({ room: r, stored: { startedAt: 1, mainDeck: deck, extraDeck: [] }, username, request: { op: 'draw', reason: 'effect', count } });

test('Grave Lure: the top card is turned face-up, and goes to the graveyard when drawn', () => {
  const self = st('Grave Lure'), deck = [1, 2, 3].map((n) => off(card(`D${n}`, { user: 'kaiba' })));
  const r = room(board({ s: [self] }), board()), theirs = { mainDeck: [...deck], extraDeck: [] };
  special(self, { mainDeck: [], extraDeck: [] }, theirs, r);
  assert.deepEqual([names(theirs.mainDeck), names(theirs.mainDeck.filter((c) => c.lured))], [['D1', 'D2', 'D3'], ['D1']]);
  assert.match(r.duel.event.text, /D1/);
  const out = draw('kaiba', r, theirs.mainDeck, 3), b = (out.room || r).guestBoard;
  assert.deepEqual([names(b.hand), names(b.graveyard), b.graveyard[0].lured], [['D2', 'D3'], ['D1'], undefined]);
});

test("Pharaoh's Treasure: shuffled in face-up; drawing it returns a card from the graveyard", () => {
  const self = st("Pharaoh's Treasure"), old = off(card('Sangan')), mine = { mainDeck: [], extraDeck: [] };
  const r = room(board({ s: [self], graveyard: [old] }), board());
  special(self, mine, { mainDeck: [], extraDeck: [] }, r);
  assert.deepEqual([names(mine.mainDeck), r.hostBoard.deckCount, r.hostBoard.st.some((s) => (s.card || s).exists)], [["Pharaoh's Treasure"], 1, false]);
  const before = structuredClone(r), out = draw('yugi', r, mine.mainDeck), after = out.room || r;
  assert.deepEqual([names(after.hostBoard.hand), names(after.hostBoard.graveyard)], [[], ["Pharaoh's Treasure", 'Sangan']]);
  const found = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual(found.map((t) => t.card.name), ["Pharaoh's Treasure"]);
  assert.deepEqual(candidates({ mine: after.hostBoard, theirs: board(), step: found[0].effect.steps[0] }).map((o) => o.card.name), ['Sangan']);
  // Sent there any other way, nothing happens.
  const sent = off(st("Pharaoh's Treasure"));
  assert.equal(findTriggers(room(board({ hand: [sent], graveyard: [old] }), board()), room(board({ graveyard: [old, sent] }), board()), { me: 'yugi', board: 'hostBoard' }).length, 0);
});

test('Dark World Grimoire: only monsters discarded this turn for the hand size limit', () => {
  const book = st('Dark World Grimoire', { type: 'Spell Card', race: 'Continuous' }), a = off(card('Goldd')), old = off(card('Old'), { limitTurn: 1 }), s = off(st('Raigeki'));
  const look = (stamp, m = book) => findTriggers(room(board({ s: [m], hand: [a, s], graveyard: [old] }), board(), { phase: 'end' }), room(board({ s: [m], graveyard: [old, { ...a, ...stamp }, s] }), board(), { phase: 'end' }), { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual([look({ limitTurn: 3 }).length, look({}).length, look({ limitTurn: 3 }, { ...book, set: true }).length], [1, 0, 0]);
  const mine = board({ graveyard: [old, { ...a, limitTurn: 3 }, off(card('Else'))] });
  const step = withCount(effects('Dark World Grimoire')[0].steps[0], mine, [], 0, null, { theirs: board(), turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: board(), step }).map((o) => o.card.name), ['Goldd']);
});

test('Berserker Soul: a direct attack for 1500 or less', () => {
  const soul = st('Berserker Soul', { type: 'Spell Card', race: 'Quick-Play', set: true, setTurn: 1 }), m = card('Celtic Guardian');
  const hit = (lost, target = null) => {
    const pa = { by: 'yugi', at: 5, attackerId: m.id, attackerUid: m.uid, attackerIndex: 1, attackerName: m.name, ...(target ? { targetId: target.id, targetUid: target.uid, targetIndex: 1 } : { targetIndex: null }), status: 'damageStep' };
    const mine = board({ m: [m], s: [soul], hand: [off(card('Kuriboh'))] }), foe = board({ m: target ? [target] : [] });
    return findTriggers(room(mine, foe, { phase: 'battle', pendingAttack: pa }), room(mine, { ...foe, lifePoints: 8000 - lost }, { phase: 'battle', pendingAttack: null, battle: { by: 'yugi', attacker: m.name, target: target && target.name } }), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Berserker Soul').length;
  };
  assert.deepEqual([hit(1500), hit(1600), hit(500, card('Foe', { user: 'kaiba', atk: 1000 }))], [1, 0, 0]);
});

test('Monster Slots: the drawn card is Summoned only with the same Level', () => {
  const summon = effects('Monster Slots')[0].steps[3];
  assert.deepEqual([4, 5].map((level) => matchesFilter(off(card('Drawn', { level })), declaredFilter(summon.ifLastIs, { level: 4 }))), [true, false]);
});

test('Question needs a monster in your graveyard', () => {
  const [e] = effects('Question'), q = st('Question');
  assert.ok(boardNeedsProblem(e, board({ graveyard: [off(st('Raigeki'))] }), board(), q));
  assert.ok(!boardNeedsProblem(e, board({ graveyard: [off(card('Sangan'))] }), board(), q));
});
