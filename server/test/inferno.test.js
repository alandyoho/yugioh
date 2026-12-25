import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { applySpecial } from '../src/special-effects.js';
import { infernoProblem } from '../shared/inferno.js';
import { parseActions } from '../shared/card-actions.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
const SWAP = { id: 9126351, name: 'Swap Frog', type: 'Effect Monster', race: 'Aqua', attribute: 'WATER', level: 2, atk: 1000, def: 500, desc: 'If this card is Summoned: You can send 1 Level 2 or lower WATER Aqua monster from your Deck or field to the GY.' };
const HORUS = { id: 11224103, name: 'Horus the Black Flame Dragon LV6', type: 'Effect Monster', level: 6, atk: 2300, def: 1600, desc: '' };
const OPTI = { id: 14531242, name: 'Opticlops', type: 'Normal Monster', level: 4, atk: 1800, def: 1700, desc: '' };
const INF = { id: 52684508, name: 'Inferno Reckless Summon', type: 'Spell Card', race: 'Normal', desc: 'When exactly 1 monster with 1500 or less ATK is Special Summoned to your field while your opponent controls a face-up monster: Special Summon as many monsters as possible with the same name as the Summoned monster, from your hand, Deck, and Graveyard, in Attack Position, also your opponent Special Summons as many monsters as possible with the same name as 1 of their face-up monsters, from their hand, Deck, and Graveyard.' };
const up = (c, user, extra = {}) => ({ card: { ...c, exists: true, set: false, defensePosition: false, user, ...extra } });
const rules = (prev, next) => applyRoomRules(prev, next, { trusted: true });

function duel() {
  const r = { host: 'yugi', opponent: 'bot', hostBoard: board(), guestBoard: board(), duel: { turn: 20, turnPlayer: 'yugi', phase: 'main1', log: [], startedAt: 1 } };
  r.guestBoard.m1[1] = up(HORUS, 'bot');
  r.guestBoard.m1[2] = up(OPTI, 'bot');
  r.hostBoard.hand = [{ ...INF, user: 'yugi' }, { ...SWAP, user: 'yugi' }];
  return r;
}
// Swap Frog Special Summoned from the hand.
function summoned() {
  const before = duel();
  const after = structuredClone(before);
  after.hostBoard.hand = [{ ...INF, user: 'yugi' }];
  after.hostBoard.m1[1] = up(SWAP, 'yugi', { specialSummoned: true, summonedTurn: 20 });
  return rules(before, after);
}
const activate = (room) => {
  const next = structuredClone(room);
  next.hostBoard.hand = next.hostBoard.hand.filter((c) => c.name !== INF.name);
  next.hostBoard.st[1] = up(INF, 'yugi');
  return rules(room, next);
};

test('Inferno Reckless Summon reads as its own effect', () => {
  const p = parseActions(INF);
  assert.equal(p.effects.length, 1);
  assert.equal(p.effects[0].steps[0].do, 'special');
  assert.equal(p.left.length, 0);
});

test('a Special Summon of exactly 1 monster opens the moment', () => {
  const room = summoned();
  assert.equal(room.duel.summonMoment.name, 'Swap Frog');
  assert.equal(infernoProblem(room, 'hostBoard'), null);
});

test('carrying out an effect first ends the moment', () => {
  const room = summoned();
  const next = structuredClone(room);
  next.hostBoard.graveyard = [{ id: 46239604, name: 'Dupe Frog', type: 'Effect Monster' }];
  const after = rules(room, next);
  assert.equal(after.duel.summonMoment, null);
  assert.match(infernoProblem(after, 'hostBoard'), /right after exactly 1 monster is Special Summoned/);
});

test('a client cannot write the moment itself', () => {
  const room = duel();
  const next = structuredClone(room);
  next.duel.summonMoment = { board: 'hostBoard', index: 1, id: 1, name: 'X', turn: 20, print: '' };
  assert.equal(applyRoomRules(room, next, { writer: 'yugi' }).duel.summonMoment ?? null, null);
});

test('2 monsters Summoned at once, or one over 1500 ATK: no Inferno', () => {
  const before = duel();
  const two = structuredClone(before);
  two.hostBoard.m1[1] = up(SWAP, 'yugi', { specialSummoned: true });
  two.hostBoard.m1[2] = up(SWAP, 'yugi', { specialSummoned: true });
  assert.equal(rules(before, two).duel.summonMoment ?? null, null);
  const big = structuredClone(before);
  big.hostBoard.m1[1] = up(HORUS, 'yugi', { specialSummoned: true });
  assert.match(infernoProblem(rules(before, big), 'hostBoard'), /2300 ATK/);
});

test('activating it claims the moment, so a response to it doesn\'t stop it', () => {
  const room = activate(summoned());
  assert.equal(room.duel.summonMoment.claimed, INF.id);
  const answered = structuredClone(room);
  answered.guestBoard.graveyard = [{ id: 1, name: 'Mystical Space Typhoon', type: 'Spell Card' }];
  assert.equal(rules(room, answered).duel.summonMoment.claimed, INF.id);
});

test('it resolves: every copy for you, and for the monster your opponent picked', () => {
  const room = activate(summoned());
  room.hostBoard.graveyard = [{ ...SWAP, user: 'yugi' }];
  room.guestBoard.hand = [{ ...OPTI, user: 'bot' }];
  const mine = { mainDeck: [{ ...SWAP, user: 'yugi' }, { id: 7, name: 'Pot of Greed', type: 'Spell Card' }], extraDeck: [] };
  const theirs = { mainDeck: [{ ...OPTI, user: 'bot' }, { ...HORUS, user: 'bot' }], extraDeck: [] };
  const { result } = applySpecial({ room, mine, theirs, username: 'yugi', request: { name: INF.name, id: INF.id, theirs: { index: 2, id: OPTI.id } }, random: () => 0 });
  const names = (b) => b.m1.map((s) => (s.card && s.card.exists ? s.card.name : (s.exists ? s.name : '-')));
  assert.deepEqual(names(room.hostBoard).filter((n) => n === 'Swap Frog').length, 3);
  assert.deepEqual(names(room.guestBoard).filter((n) => n === 'Opticlops').length, 3);
  assert.equal(room.hostBoard.graveyard.filter((c) => c.name === 'Swap Frog').length, 0);
  assert.deepEqual(mine.mainDeck.map((c) => c.name), ['Pot of Greed']);
  assert.deepEqual(theirs.mainDeck.map((c) => c.name), [HORUS.name]);
  assert.ok(room.hostBoard.graveyard.some((c) => c.name === INF.name), 'the Spell goes to the graveyard');
  assert.match(result.text, /yugi Special Summoned 2 more Swap Frog; bot chose Opticlops: bot Special Summoned 2 more Opticlops/);
  const placed = room.hostBoard.m1.map((s) => s.card || s).filter((c) => c.exists && c.name === 'Swap Frog');
  assert.ok(placed.every((c) => !c.defensePosition && !c.set), 'in Attack Position');
});

test('activated too late, it is refused', () => {
  const room = summoned();
  const passed = structuredClone(room);
  passed.hostBoard.graveyard = [{ id: 46239604, name: 'Dupe Frog', type: 'Effect Monster' }];
  const late = activate(rules(room, passed));
  assert.throws(() => applySpecial({ room: late, mine: { mainDeck: [], extraDeck: [] }, theirs: { mainDeck: [], extraDeck: [] }, username: 'yugi', request: { name: INF.name, id: INF.id } }), /right after exactly 1 monster/);
});
