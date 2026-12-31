// Effects both players carry out, and rules on both players (batch37).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lockProblems } from '../shared/turn-locks.js';
import { simpleAttackProblems } from '../shared/simple-rules.js';
import { canBeTargeted } from '../shared/restrictions.js';
import { shieldFor } from '../shared/shields.js';
import { lpRules } from '../shared/counters.js';
import { withCount, candidates } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { findTriggers } from '../shared/triggers.js';
import fs from 'node:fs';
import { runEffect } from '../scripts/bot-brain.js';

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 8000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (duel, hostBoard = board(), guestBoard = board()) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1, ...duel } });

test('Scary Moth: one Special Summon each turn; And the Band Played On: not the same Level or Rank', () => {
  const moth = board({ m: [mon('Scary Moth')] });
  const did = (k) => ({ did: { turn: 3, yugi: { specials: [], specialEvents: k, activated: [] } } });
  assert.deepEqual([0, 1].map((k) => lockProblems(room(did(k), moth), 'yugi', { kind: 'special', card: mon('X') }).filter((p) => /Scary Moth/.test(p)).length), [0, 1]);
  const band = board({ m: [mon('A', { level: 4 })], s: [mon('And the Band Played On', { type: 'Trap Card' })] });
  const why = (card) => lockProblems(room({}, band), 'yugi', { kind: 'special', card }).filter((p) => /Band/.test(p)).length;
  assert.deepEqual([why(mon('L4')), why(mon('L5', { level: 5 })), why(mon('R4', { type: 'XYZ Monster', frameType: 'xyz' }))], [1, 0, 0]);
});

test('Searchlightman stops Sets of any card; Naturia Spiderfang waits for an activation', () => {
  const locks = [{ by: 'yugi', turn: 3, kind: 'noSet', source: 'Searchlightman' }];
  for (const kind of ['set', 'setCard']) assert.equal(lockProblems(room({ locks }), 'yugi', { kind, card: mon('X') }).filter((p) => /Searchlightman/.test(p)).length, 1);
  assert.equal(lockProblems(room({ locks }), 'joey', { kind: 'setCard', card: mon('X') }).length, 0);
  const spider = mon('Naturia Spiderfang');
  const why = (activated) => simpleAttackProblems(spider, { mine: board({ m: [spider] }), theirs: board(), attackerIndex: 1, turn: 3, duel: room({ did: { turn: 3, joey: { activated } } }).duel }).length;
  assert.deepEqual([why([]), why([1])], [1, 0]);
});

test('Amazoness Scouts: not targeted by monster effects, nor destroyed by effects, that turn only', () => {
  const c = mon('Amazoness Tiger', { scoutedTurn: 3 }), b = board({ m: [c] });
  const by = (type) => canBeTargeted(c, { byOwner: false, board: b, other: board(), by: mon('Y', { type }) });
  assert.deepEqual([by('Effect Monster'), by('Spell Card')], [false, true]);
  const safe = (cause, turn) => !!shieldFor(c, { cause, turn, own: b, other: board(), by: mon('Y') });
  assert.deepEqual([safe('effect', 3), safe('effect', 4), safe('battle', 3)], [true, false, false]);
});

test('Witch Doctor of Sparta only counts Special Summons from the Deck', () => {
  const [rule] = lpRules({ id: 1, desc: "Inflict 500 damage to your opponent each time a monster(s) is Special Summoned from either player's Deck." });
  assert.deepEqual([rule.from, rule.amount, rule.who], ['deck', -500, 'opponent']);
});

test('Unification sends the other Levels; Crashbug Road and Cocoon Rebirth limit the choice', () => {
  const [a, b, x] = [mon('A'), mon('B', { level: 7 }), mon('X', { type: 'XYZ Monster', frameType: 'xyz' })];
  const mine = board({ m: [a, b, x] });
  const names = (step, last, m = mine) => candidates({ step: withCount(step, m, last ? [{ card: last }] : [], 0, null, { theirs: board() }), mine: m, theirs: board() }).map((o) => o.card.name);
  assert.deepEqual(names(HANDLERS.Unification.effects[0].steps[0].steps[1], a), ['B']);
  const road = board({ m: [mon('F', { level: 3 }), mon('G', { level: 7 })], hand: [mon('H3', { level: 3 }), mon('H4'), mon('H7', { level: 7 })] });
  assert.deepEqual(names(HANDLERS['Crashbug Road'].effects[0].steps[0], null, road), ['H3']);
  const gy = board({ graveyard: [mon('Neo-Spacian Aqua Dolphin'), mon('Neo-Spacian Glow Moss')] });
  assert.deepEqual(names(HANDLERS['Cocoon Rebirth'].effects[0].steps[1], mon('Chrysalis Dolphin', { desc: 'Summon 1 "Neo-Spacian Aqua Dolphin".' }), gy), ['Neo-Spacian Aqua Dolphin']);
});

test('Ectoplasmer: the turn player Tributes, and their opponent takes half', async () => {
  const card = mon('Ectoplasmer', { type: 'Spell Card' });
  const go = (turnPlayer) => runEffect({ card, effect: { ...HANDLERS.Ectoplasmer.effects[0], from: [] }, mine: board({ m: [mon('Mine', { atk: 1000 })] }), theirs: board({ m: [mon('Theirs', { atk: 2000, user: 'joey' })] }), self: { card, side: 'mine', zone: 'spelltraps', index: 1, id: card.id }, me: 'yugi', opponent: 'joey', io: { turnPlayer, draw: async () => null, put: async () => {}, take: async () => null }, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
  const a = await go('yugi'), b = await go('joey');
  assert.deepEqual([a.mine.lifePoints, a.theirs.lifePoints, a.mine.graveyard.length], [8000, 7500, 1]);
  assert.deepEqual([b.mine.lifePoints, b.theirs.lifePoints, b.theirs.graveyard.length], [7000, 8000, 1]);
});

test('Phase effects of Spells and Traps are offered on both players\' turns, and only when the turn player has a monster', () => {
  const ecto = mon('Ectoplasmer', { type: 'Spell Card', race: 'Continuous', desc: "Once per turn, during each player's End Phase: The turn player must Tribute 1 face-up monster, and if they do, inflict damage to their opponent equal to half the original ATK of the Tributed monster." });
  const seen = (turnPlayer, m) => { const at = (phase) => room({ turnPlayer, phase }, board({ s: [ecto] }), board({ m })); return findTriggers(at('main2'), at('end'), { me: 'yugi', board: 'hostBoard' }).length; };
  assert.deepEqual([seen('joey', [mon('T', { user: 'joey' })]), seen('joey', []), seen('yugi', [mon('T', { user: 'joey' })])], [1, 0, 0]);
  for (const name of ['Unification', 'Aerial Recharge', 'Sargasso the D.D. Battlefield', 'Cocoon Rebirth']) for (const e of HANDLERS[name].effects) assert.deepEqual(e.from, ['spelltraps'], name);
});

const LIBRARY = new URL('../data/card-library/cards.json', import.meta.url);
test('No Spell or Trap has an effect written as used from a Monster Zone', { skip: !fs.existsSync(LIBRARY) }, () => {
  const lib = JSON.parse(fs.readFileSync(LIBRARY, 'utf8'));
  const types = new Map((Array.isArray(lib) ? lib : lib.data || lib.cards || Object.values(lib)).map((c) => [c.name, c.type]));
  // Machine King - 3000 B.C. and The First Monarch are Traps that become monsters.
  const wrong = Object.entries(HANDLERS).filter(([name, h]) => !['Machine King - 3000 B.C.', 'The First Monarch'].includes(name) && /^(?:Spell|Trap)/.test(types.get(name) || '') && (h.effects || []).some((e) => (e.from || []).includes('monsters')));
  assert.deepEqual(wrong.map(([name]) => name), []);
});
