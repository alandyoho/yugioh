// Batch 75: 1-Tribute monsters, coins, and choices measured against another card.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findMoments } from '../shared/moments.js';
import { withCount, parseActions, candidates, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { fewerTributes } from '../shared/lasting-rules.js';

let id = 22950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const steps = (c) => parseActions(c).effects[0].steps;
const effectsOf = (c) => parseActions(c).effects;
const GONE = { exists: false };

test('Tail Swipe: face-down, or a lower Level than the Dinosaur', () => {
  const dino = card('Dino', { race: 'Dinosaur', level: 6 }), e = effectsOf(trap('Tail Swipe'))[0];
  const theirs = board({ m: [card('Low', { level: 5 }), card('Same', { level: 6 }), card('Hidden', { level: 8, set: true })] });
  const step = withCount(e.steps[1], board({ m: [dino] }), [{ card: dino, side: 'mine', zone: 'monsters', index: 1 }], 1, null, { theirs });
  assert.deepEqual(candidates({ mine: board({ m: [dino] }), theirs, step }).map((o) => o.card.name), ['Low', 'Hidden']);
});
test('Jewels of the Valiant: exactly 1 monster from your Graveyard, then another Attribute', () => {
  const j = trap('Jewels of the Valiant'), a = card('A', { ...GONE, attribute: 'DARK' }), b = card('B', GONE);
  const hits = (g, z) => findMoments(room(board({ s: [j], graveyard: [a, b] }), board()), room(board({ s: [j], graveyard: g, banishedZone: z }), board()), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === j.name);
  assert.deepEqual([hits([b], [a]).length, hits([], [a, b]).length, hits([a, b], []).length], [1, 0, 0]);
  const step = withCount(hits([b], [a])[0].effect.steps[1], board(), [{ card: a, side: 'mine', zone: 'banished', index: 0 }], 1, null, { theirs: board() });
  assert.deepEqual(candidates({ mine: board(), theirs: board(), mainDeck: [card('Dark', { ...GONE, attribute: 'DARK' }), card('Fire', { ...GONE, attribute: 'FIRE' })], step }).map((o) => o.card.name), ['Fire']);
});
test('Neo Flamvell Shaman: 500 damage only without Spells in their Graveyard', () => {
  const s = card('Neo Flamvell Shaman'), mine = board({ m: [s], graveyard: [1, 2, 3].map((n) => card(`Flamvell ${n}`, GONE)) });
  const fits = (g) => effectsOf(s).filter((e) => !boardNeedsProblem(e, mine, board({ graveyard: g }), s)).map((e) => e.steps.length);
  assert.deepEqual([fits([{ ...card('Spell', GONE), type: 'Spell Card', race: 'Normal' }]), fits([card('Elf', GONE)])], [[1], [2]]);
});
test('Goryu and Emissary: 1 Tribute is enough, and has its price', () => {
  for (const [name, desc] of [['Majestic Mech - Goryu', 'You can Tribute Summon (but not Set) this card with 1 Tribute.'], ['Emissary from Pandemonium', 'You can Normal Summon this card with 1 Tribute.']]) {
    const c = card(name, { desc, level: 8, summonedTurn: 3 }), e = effectsOf(c)[0];
    assert.equal(fewerTributes({ duel: { turn: 3 } }, c), 1);
    const need = (tributes) => ownNeedsProblem(e, board({ m: [{ ...c, tributes }] }), { ...c, tributes }, { turn: 3 });
    assert.equal(need([{ id: 1 }]), null, name);
    assert.ok(need([{ id: 1 }, { id: 2 }]), name);
  }
});
test('Mirror Ladybug: the total Levels of the other face-up monsters', () => {
  const l = card('Mirror Ladybug', { level: 1 }), e = effectsOf(l).find((x) => x.from.includes('hand'));
  const mine = board({ m: [l, card('A', { level: 4 }), card('B', { level: 3 }), card('C', { level: 5, set: true })] });
  const index = mine.m1.findIndex((z) => (z.card || z).name === l.name);
  assert.equal(withCount(e.steps[1], mine, [], 1, null, { theirs: board(), self: { card: l, side: 'mine', zone: 'monsters', index } }).set, 7);
});
