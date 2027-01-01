// The third round of the remaining cards (batch47-top.js and later).
import test from 'node:test';
import assert from 'node:assert/strict';
import { withCount, boardNeedsProblem, candidates, applyStep, treatedAs } from '../shared/card-actions.js';
import { laterEntry, laterIds, applyLaterRule } from '../shared/later.js';
import { applyTopRules } from '../shared/top-rules.js';
import { attacksAllowed } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { findActivationResponses, takeSpellCounters } from '../shared/activation-responses.js';
import { HANDLERS } from '../shared/card-handlers/index.js';

let next = 9000;
const mon = (name, more = {}) => ({ id: next, uid: `u${next++}`, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1000, def: 1000, desc: '', exists: true, ...more });
const board = ({ m = [], s = [], ...more } = {}) => ({ m1: [null, ...Array.from({ length: 5 }, (_, i) => (m[i] ? { card: m[i] } : { card: { exists: false } }))], st: [null, ...Array.from({ length: 6 }, (_, i) => (s[i] ? { card: s[i] } : { card: { exists: false } }))], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...more });

test('Chain Destruction and Chain Disappearance send the monster\'s name to the other player', () => {
  for (const [name, i] of [['Chain Destruction', 1], ['Chain Disappearance', 1]]) {
    const step = withCount(HANDLERS[name].effects[0].steps[i], board(), [{ card: mon('Sangan') }], 1, null, { theirs: board() });
    assert.deepEqual([step.step.pick.filter.names, step.step.pick.nameOfLast], [['Sangan'], undefined]);
    const own = board({ hand: [mon('Sangan'), mon('Other')] });
    const found = candidates({ mine: own, theirs: board(), mainDeck: [mon('Sangan'), mon('Kuriboh')], extraDeck: [], step: step.step });
    assert.deepEqual(found.map((o) => [o.zone, o.card.name]), [['hand', 'Sangan'], ['deck', 'Sangan']]);
  }
});

test('hand sizes and three copies of "7"', () => {
  const needs = (name, i, b, card) => boardNeedsProblem(HANDLERS[name].effects[i], b, board(), card);
  const hand = (n) => board({ hand: Array.from({ length: n }, () => mon('H')) });
  assert.equal(needs('Bottomless Shifting Sand', 1, hand(4)), null);
  assert.ok(needs('Bottomless Shifting Sand', 1, hand(5)));
  assert.deepEqual([!needs('Cyber Archfiend', 0, hand(0)), !needs('Cyber Archfiend', 0, hand(1)), !needs('Cyber Archfiend', 1, hand(0)), !needs('Cyber Archfiend', 1, hand(1))], [true, false, false, true]);
  const seven = () => ({ ...mon('7', { type: 'Spell Card', race: 'Continuous' }), id: 67048711 });
  const sevens = (n) => { const s = Array.from({ length: n }, seven); return needs('7', 0, board({ s }), s[0]); };
  assert.equal(sevens(3), null);
  assert.ok(sevens(2));
});

// ---- batch48: banished by this card, and back again ----
const duel = (more = {}) => ({ turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [], ...more });
const room = (mine, d = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard: board(mine), guestBoard: board(), duel: duel(d) });

test("a card's own banished monster comes back, not another copy's", () => {
  const [a, b] = [mon('Hushed Psychic Cleric'), mon('Hushed Psychic Cleric')].map((c) => ({ ...c, id: 777, user: 'yugi' }));
  const psychic = mon('Esper', { race: 'Psychic', exists: false, user: 'yugi' });
  const [, banish, revive] = HANDLERS['Hushed Psychic Cleric'].effects;
  const mine = board({ m: [a], graveyard: [psychic] });
  const r = applyStep({ mine, theirs: board(), step: banish.steps[1], picks: [{ key: 'k', side: 'mine', zone: 'graveyard', index: 0, card: psychic }], self: { side: 'mine', zone: 'monsters', index: 1, id: 777, card: a }, me: 'yugi', turn: 3 });
  assert.equal(r.mine.banishedZone.length, 1);
  // Through the server's rules, which clear marks that only count on the field.
  const before = room({ m: [a], graveyard: [psychic] });
  const after = { ...before, hostBoard: r.mine };
  const kept = (applyRoomRules(before, after) || after).hostBoard;
  const found = (copy) => { const step = withCount(revive.steps[0], kept, [], 1, null, { theirs: board(), self: { zone: 'graveyard', index: 0, card: copy } }); return candidates({ mine: kept, theirs: board(), mainDeck: [], extraDeck: [], step }).length; };
  assert.deepEqual([found(a), found(b)], [1, 0]);
});

test("Vampire's Curse and the Helios monsters come back with more ATK", () => {
  const run = (name, i, from, to) => {
    const card = mon(name, { exists: false, user: 'yugi' }), step = HANDLERS[name].effects.at(-1).steps[i];
    const entry = laterEntry(duel(), step, { me: 'yugi', ids: laterIds(step, card, []), source: name });
    const at = (d) => ({ ...room({ graveyard: [card] }, { ...d, later: [entry] }) });
    const slot = applyLaterRule(at(from), at(to)).hostBoard.m1[1], c = slot.card || slot;
    return c.exists ? c.gained : null;
  };
  assert.deepEqual(run("Vampire's Curse", 1, { turn: 4, phase: 'draw', turnPlayer: 'joey' }, { turn: 4, phase: 'standby', turnPlayer: 'joey' }), { atk: 500, def: 0 });
  assert.deepEqual(run('Helios Trice Megistus', 0, { phase: 'main2' }, { phase: 'end' }), { atk: 500, def: 500 });
  assert.deepEqual(run('Helios Duo Megistus', 0, { phase: 'main2' }, { phase: 'end' }), { atk: 300, def: 300 });
});

test('Tyrant Dragon attacks twice while the opponent controls a monster', () => {
  const attacks = (foes) => { const r = { ...room({ m: [mon('Tyrant Dragon')] }), guestBoard: board({ m: foes }) }; const s = applyTopRules(r, r).hostBoard.m1[1]; return attacksAllowed(s.card || s); };
  assert.deepEqual([attacks([mon('Foe')]), attacks([])], [2, 1]);
});

test('Forgotten Temple of the Deep counts as "Umi" on the field', () => {
  const temple = mon('Forgotten Temple of the Deep', { type: 'Trap Card', desc: `While this card is on the field, this card's name becomes "Umi". Once per turn: ...` });
  assert.deepEqual([treatedAs(temple), treatedAs({ ...temple, exists: false })], [['Umi'], []]);
});

// ---- answers to an activation ----
const flat = (b) => ({ ...b, m1: b.m1.map((x) => x && x.card), st: b.st.map((x) => x && x.card) });
const answers = (b, pending, d = {}) => findActivationResponses({ board: flat(b), duel: duel(d), pending: { by: 'joey', board: 'guestBoard', zone: 'spelltraps', index: 1, ...pending }, room: { host: 'yugi', opponent: 'joey', hostBoard: flat(b), guestBoard: flat(board()), duel: duel(d) } }).map((o) => o.card.name);

test('Anti-Spell needs 2 Spell Counters, taken from Spells and Traps first', () => {
  const trap = mon('Anti-Spell', { type: 'Trap Card', race: 'Counter', set: true, setTurn: 1 });
  const holder = (type, counters) => mon('Holder', { type, counters, desc: 'Place 1 Spell Counter on this card.' });
  const with_ = (a, b) => board({ s: [trap, holder('Spell Card', a)], m: [holder('Effect Monster', b)] });
  assert.deepEqual([answers(with_(1, 1), { kind: 'spell' }), answers(with_(1, 0), { kind: 'spell' }), answers(with_(1, 1), { kind: 'trap' })], [['Anti-Spell'], [], []]);
  const b = flat(with_(1, 3));
  takeSpellCounters(b, 2);
  assert.deepEqual([b.st[2].counters, b.m1[1].counters], [0, 2]);
});

test('monsters that shield themselves answer only the kinds they name', () => {
  const field = (name, more) => board({ m: [mon(name, more)] });
  assert.deepEqual(answers(field('Gora Turtle of Illusion'), { kind: 'trap' }), ['Gora Turtle of Illusion']);
  assert.deepEqual(answers(field('Gora Turtle of Illusion'), { kind: 'monster' }), []);
  assert.deepEqual([answers(field('Mid Shield Gardna', { set: true }), { kind: 'spell' }), answers(field('Mid Shield Gardna'), { kind: 'spell' })], [['Mid Shield Gardna'], []]);
  const nights = mon('Madolche Nights', { type: 'Trap Card', race: 'Counter', set: true, setTurn: 1 });
  assert.deepEqual([answers(board({ s: [nights] }), { kind: 'monster' }), answers(board({ s: [nights], graveyard: [mon('X')] }), { kind: 'monster' })], [['Madolche Nights'], []]);
});
