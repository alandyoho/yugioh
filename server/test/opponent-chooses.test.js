// Effects the opponent can stop, and locks on what they do next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lockProblems } from '../shared/turn-locks.js';
import { simpleAttackProblems } from '../shared/simple-rules.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { withCount, candidates } from '../shared/card-actions.js';
import { drawsAllowed } from '../src/special-effects.js';
import { runEffect } from '../scripts/bot-brain.js';

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 7000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const board = ({ m = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: Array.from({ length: 7 }, empty), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (locks, hostBoard = board(), guestBoard = board()) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'joey', phase: 'main1', startedAt: 1, locks } });

test('Sonic Jammer and Sage of Silence stop Spells only, on the turns they name', () => {
  const spell = mon('Dark Hole', { type: 'Spell Card' }), trap = mon('Trap Hole', { type: 'Trap Card' });
  const on = (turn, by, card) => lockProblems(room([{ by, turn, kind: 'noSpells', source: 'Sonic Jammer' }]), 'joey', { kind: 'activate', card }).length;
  assert.deepEqual([on(3, 'joey', spell), on(4, 'joey', spell), on(3, 'yugi', spell), on(3, 'joey', trap)], [1, 0, 0, 0]);
});

test('Artifact Achilleshield: "Artifact" monsters can not be attacked this turn', () => {
  const attacker = mon('A', { user: 'joey' }), locks = [{ by: 'joey', turn: 3, kind: 'noAttackOn', named: 'Artifact', source: 'Artifact Achilleshield' }];
  const why = (target, l) => { const mine = board({ m: [attacker] }), theirs = board({ m: [target] }); return simpleAttackProblems(attacker, { mine, theirs, target, attackerIndex: 1, turn: 3, duel: room(l).duel }).length; };
  assert.deepEqual([why(mon('Artifact Scythe'), locks), why(mon('Kuriboh'), locks), why(mon('Artifact Scythe'), [])], [1, 0, 0]);
});

const play = async (name, theirs, answer) => {
  const deck = [mon('D1'), mon('D2')], asked = [];
  const io = { draw: async () => deck.shift() || null, put: async () => {}, take: async () => null, theirOption: async (options) => { asked.push(options); return answer(options); } };
  const card = mon(name, { type: 'Spell Card' });
  const r = await runEffect({ card, effect: { ...HANDLERS[name].effects[0], from: [] }, mine: board({ hand: [mon('H1'), mon('H2')] }), theirs, self: { card, side: 'mine', zone: 'spelltraps', index: 1, id: card.id }, me: 'yugi', opponent: 'joey', io, decks: { mainDeck: deck, extraDeck: [] }, turn: 3 });
  return { r, asked };
};
test('Dark Scheme: a discard stops it, and nobody is asked with an empty hand', async () => {
  const hand = () => board({ hand: ['T1', 'T2', 'T3'].map((x) => mon(x, { user: 'joey' })) });
  const stopped = await play('Dark Scheme', hand(), () => 0);
  assert.deepEqual([stopped.r.mine.hand.length, stopped.r.theirs.hand.length, stopped.r.theirs.graveyard.length], [2, 2, 1]);
  const goes = await play('Dark Scheme', hand(), (o) => o.indexOf('Let it happen'));
  assert.equal(goes.r.mine.graveyard.length, 2);
  assert.equal((await play('Dark Scheme', board(), () => 0)).asked.length, 0);
});

test('Dark Scheme lets the opponent draw 2, and the declared type limits what Tetrogre sends', () => {
  assert.equal(drawsAllowed("Your opponent can discard 1 card to negate this card's effect, otherwise both players discard 2 cards, then draw 2 cards."), 2);
  assert.equal(drawsAllowed('Both players discard 2 cards.'), 0);
  const send = HANDLERS['Evigishki Tetrogre'].effects[0].steps[2];
  const step = withCount(send, board(), [], 0, 'spell', { theirs: board() });
  const deck = [mon('M'), mon('S', { type: 'Spell Card' }), mon('T', { type: 'Trap Card' })];
  assert.deepEqual(candidates({ step, mine: board(), theirs: board(), mainDeck: deck, extraDeck: [] }).map((o) => o.card.name), ['S']);
});
