// Summons from the Deck, cards added to the hand, and how long effects last (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, effectsUsableFrom, candidates, withCount, applyStep } from '../shared/card-actions.js';
import { findMoments } from '../shared/moments.js';
import { findTriggers } from '../shared/triggers.js';
import { applyLaterRule, laterEntry } from '../shared/later.js';
import { activeLocks, summonProblems, attacksAllowed } from '../shared/restrictions.js';
import { turnLocksOf } from '../shared/turn-locks.js';
import { battleModWrite } from '../shared/attack-responses.js';
import { runEffect } from '../scripts/bot-brain.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: board(), duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const moments = (was, now) => findMoments(was, now, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name);

const io = (deck) => ({ turnPlayer: 'yugi', take: async (pile, c) => { const i = deck[pile].findIndex((x) => x.uid === c.uid); return i < 0 ? null : deck[pile].splice(i, 1)[0]; }, put: async (pile, c) => { deck[pile].push(c); }, draw: async () => null });
const fromDeck = async (c, mine, deck) => {
  const effect = effectsUsableFrom(c, 'deck').find((e) => e.steps.at(-1).pick.self);
  assert.ok(effect, `${c.name} from the Deck`);
  return runEffect({ card: c, effect, mine, theirs: board(), self: { side: 'mine', zone: 'deck', index: 0, id: c.id, uid: c.uid, card: c }, me: 'yugi', opponent: 'kaiba', io: io(deck), decks: deck, turn: 3 });
};

test('the Familiar-Possessed Summon themselves from the Deck, for their cost', { skip }, async () => {
  const c = card('Familiar-Possessed - Aussa', { uid: 'f' }), deck = { mainDeck: [c], extraDeck: [] };
  const out = await fromDeck(c, board({ m1: row(card('Aussa the Earth Charmer', { uid: 'a' }), card('Giant Soldier of Stone', { uid: 'b' })) }), deck);
  const here = out.mine.m1.map((s) => (s.card ? s.card : s)).filter((x) => x.exists);
  assert.deepEqual(here.map((x) => x.name), [c.name]);
  assert.ok(here[0].byOwnEffect);
  assert.equal(out.mine.graveyard.length, 2);
  assert.equal(deck.mainDeck.length, 0);
  for (const n of ['Hiita', 'Wynn', 'Eria', 'Dharc']) assert.ok(effectsUsableFrom(card(`Familiar-Possessed - ${n}`), 'deck').length && effectsUsableFrom(card(`Familiar-Possessed - ${n}`), 'hand').length, n);
});

test('Metalzoa and Red-Eyes Black Metal Dragon come from the Deck for the monster wearing Metalmorph', { skip }, async () => {
  for (const [name, body] of [['Metalzoa', 'Zoa'], ['Red-Eyes Black Metal Dragon', 'Red-Eyes Black Dragon']]) {
    const c = card(name, { uid: 'm' }), host = card(body, { uid: 'z' }), deck = { mainDeck: [c], extraDeck: [] };
    const metal = card('Metalmorph', { uid: 'k', equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: 'z' } });
    assert.equal(effectsUsableFrom(c, 'hand').length, 0, 'not from the hand');
    const step = effectsUsableFrom(c, 'deck')[0].steps[0], offered = (mine) => candidates({ mine, theirs: board(), step: withCount(step, mine, [], 0, null, { theirs: board(), self: null, turn: 3 }), self: null }).length;
    assert.equal(offered(board({ m1: row(host) })), 0, 'without Metalmorph');
    assert.equal(offered(board({ m1: row(host), st: row({ ...metal, name: 'Rare Metalmorph' }) })), 0, 'another card');
    const out = await fromDeck(c, board({ m1: row(host), st: row(metal) }), deck);
    assert.ok(out.mine.m1.some((s) => (s.card || s).name === name), name);
  }
});

test('a card added from the Deck to the hand offers its effect there', { skip }, () => {
  const by = { name: 'Genex Undine', type: 'Effect Monster', race: 'Aqua' };
  const offer = (name, addedFrom) => { const c = card(name, { uid: 'w' }); return moments(room(board()), room(board({ hand: [{ ...c, addedFrom }] , deckCount: 19 }))).includes(name); };
  for (const name of ['Watapon', 'Rose Fairy', 'Ancient Gear Box']) {
    assert.ok(offer(name, { zone: 'deck', turn: 3, by }), name);
    assert.ok(!offer(name, undefined), `${name}, drawn`);
  }
  assert.ok(offer('R-Genex Oracle', { zone: 'deck', turn: 3, by }));
  assert.ok(!offer('R-Genex Oracle', { zone: 'deck', turn: 3, by: { ...by, name: 'Sangan' } }));
  const c = card('Watapon', { uid: 'w' }), out = applyStep({ mine: board(), theirs: board(), step: { do: 'move', to: 'hand', pick: { from: ['deck'], side: 'mine', filter: { kind: 'monster' }, n: 1 } }, picks: [{ zone: 'taken', side: 'mine', card: c }], me: 'yugi', opponent: 'kaiba', turn: 3, self: { card: card('Sangan') } });
  assert.equal(out.mine.hand[0].addedFrom.by.name, 'Sangan');
});

test('Glassjaw is offered when an effect sends it from the hand or Deck, not otherwise', { skip }, () => {
  const c = card("Battlin' Boxer Glassjaw", { uid: 'g' });
  const offer = (sentBy) => findTriggers(room(board({ hand: [c] })), room(board({ graveyard: [card("Battlin' Boxer Headgeared", { uid: 'h' }), { ...c, ...(sentBy ? { sentBy } : {}) }] })), { me: 'yugi', board: 'hostBoard' }).some((t) => t.card.name === c.name);
  assert.ok(offer({ name: 'Foolish Burial', type: 'Spell Card', turn: 3 }));
  assert.ok(!offer(null));
});

test('Test Tiger Summons as a "Gladiator Beast" monster would', { skip }, () => {
  const step = parseActions(card('Test Tiger')).effects.at(-1).steps.at(-1), c = card('Gladiator Beast Laquari', { uid: 'l' });
  const out = applyStep({ mine: board(), theirs: board(), step, picks: [{ zone: 'taken', side: 'mine', card: c }], me: 'yugi', opponent: 'kaiba', turn: 3, self: { card: card('Test Tiger') }, position: 'attack' });
  assert.equal(out.mine.m1.map((s) => s.card || s).find((x) => x.exists).summonedBy.name, 'Gladiator Beast');
});

test('the End Phase destroys every such card you control by then', { skip }, () => {
  const end = (name, m1, st = []) => {
    const e = parseActions(card(name)).effects.find((x) => x.steps.some((s) => s.do === 'later')), step = e.steps.find((s) => s.do === 'later');
    const was = room(board({ m1: row(...m1), st: row(...st) })); was.duel.later = [laterEntry(was.duel, step, { me: 'yugi', ids: [], source: name })];
    const out = applyLaterRule(was, { ...was, duel: { ...was.duel, phase: 'end' } });
    return [...out.hostBoard.m1, ...out.hostBoard.st].map((s) => s.card || s).filter((x) => x.exists).map((x) => x.name);
  };
  const normal = library.find((c) => c.type === 'Normal Monster' && c.level === 1), plant = library.find((c) => c.race === 'Plant' && /Monster/.test(c.type));
  assert.deepEqual(end('Triangle Power', [card(normal.name, { uid: 1 }), card('Summoned Skull', { uid: 2 })]), ['Summoned Skull']);
  assert.deepEqual(end('Raging Mad Plants', [card(plant.name, { uid: 1 }), card('Summoned Skull', { uid: 2 })]), ['Summoned Skull']);
  assert.deepEqual(end('Counter Gem', [card('Crystal Beast Topaz Tiger', { uid: 1 }), card('Summoned Skull', { uid: 2 })], [card('Crystal Beast Cobalt Eagle', { uid: 3, crystal: true })]), ['Summoned Skull']);
});

test('Calming Magic stops both players, but not in the End Phase', { skip }, () => {
  const step = parseActions(card('Calming Magic')).effects[0].steps[0], lock = { by: 'yugi', both: true, turn: 3, kind: step.kind, source: 'Calming Magic', ...step.extra };
  const duel = (phase) => ({ turn: 3, turnPlayer: 'yugi', phase, locks: [lock] });
  for (const username of ['yugi', 'kaiba']) {
    assert.equal(activeLocks(duel('main1'), username).length, 1, username);
    assert.ok(summonProblems(card('Summoned Skull'), { how: 'special', from: 'hand', boards: [board(), board()], duel: duel('main1'), username }).some((x) => /Calming Magic/.test(x)), username);
    assert.equal(activeLocks(duel('end'), username).length, 0);
  }
});

test('Red Dragon Vase: no Summons this turn, before or after, or in the next', { skip }, () => {
  const c = card('Red Dragon Vase'), lock = parseActions(c).effects[0].steps.find((s) => s.do === 'turnLock');
  assert.deepEqual([lock.kind, lock.turns], ['noSummon', [0, 1]]);
  assert.ok(turnLocksOf(c).some((l) => l.kind === 'noSummon' && l.when === 'activate'));
});

test('battle protection lasts as long as it says', { skip }, () => {
  const write = battleModWrite({ pendingAttack: { by: 'kaiba' } }, 'safeReflect', 'yugi');
  assert.deepEqual(write['duel.pendingAttack.modifiers'], { safeDefender: true, reflectDefender: true });
  const cestus = parseActions(card("Number 105: Battlin' Boxer Star Cestus")).effects[0].steps, squire = parseActions(card("Shien's Squire")).effects[0].steps;
  assert.ok(!cestus.some((s) => s.do === 'protect'));
  assert.ok(squire.some((s) => s.do === 'protect' && s.battle));
});

test("Psychic Snail's target attacks twice in every Battle Phase", { skip }, () => {
  const step = parseActions(card('Psychic Snail')).effects[0].steps.find((s) => s.do === 'mark');
  assert.equal(attacksAllowed({ ...card('Krebons'), exists: true, ...step.set }, { turn: 9 }), 2);
});
