// Extra Deck monsters the coverage report used to miss, and Paradox Fusion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesFilter, geminiAsleep, applyStep, candidates } from '../shared/card-actions.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { simpleDirect } from '../shared/simple-rules.js';
import { attacksAllowed } from '../shared/restrictions.js';
import { contactMaterials } from '../shared/extra-summon.js';
import { applyTopRules } from '../shared/top-rules.js';
import { applyLaterRule, laterEntry } from '../shared/later.js';
import { findActivationResponses, payResponse } from '../shared/activation-responses.js';
import { findSummonResponses, paySummonResponse } from '../shared/summon-responses.js';
import { selfSubstitute } from '../shared/substitutes.js';
import { ATTACK_LOCK } from '../src/rules.js';
import { HANDLERS } from '../shared/card-handlers/index.js';

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 9000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const fusion = (name, more = {}) => mon(name, { type: 'Fusion Monster', frameType: 'fusion', ...more });
const row = (cards, size) => [empty(), ...Array.from({ length: size }, (_, i) => cards[i] || empty())];
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: row(m, 5), st: row(s, 6), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, ...rest });
const room = (hostBoard, guestBoard = board(), duel = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 4, turnPlayer: 'joey', phase: 'main1', startedAt: 1, ...duel } });
const atkOf = (card, r = {}, duel = {}) => currentStats(room(board({ m: [card], ...r }), board({ user: 'joey' }), duel), 'hostBoard', 1);

test('ATK worked out from the materials, the turn and Life Points', () => {
  const used = [{ name: 'Elemental HERO Neos', atk: 2500 }, { name: 'B', atk: 1500 }];
  assert.equal(atkOf(fusion('Chimeratech Fortress Dragon', { atk: 0, materialsUsed: used })).atk, 2000);
  assert.equal(atkOf(fusion('UFOroid Fighter', { atk: -1, def: -1, materialsUsed: used })).def, 4000);
  assert.equal(atkOf(fusion('Elemental HERO Neos Knight', { atk: 2500, materialsUsed: used })).atk, 3250);
  assert.equal(atkOf(mon('Giganticastle', { atk: 2900, materialsUsed: [...used, { name: 'C', atk: 0 }] })).atk, 3300);
  assert.deepEqual(['yugi', 'joey'].map((turnPlayer) => atkOf(fusion('Armityle the Chaos Phantasm', { atk: 0 }), {}, { turnPlayer }).atk), [10000, 0]);
  assert.deepEqual([3000, 8000].map((lifePoints) => atkOf(fusion('Elemental HERO Air Neos', { atk: 2500 }), { lifePoints }).atk), [7500, 2500]);
});

test('direct attacks and second attacks', () => {
  const sword = fusion("Alligator's Sword Dragon"), mariner = fusion('Elemental HERO Mariner');
  const foe = (...m) => board({ m });
  assert.equal(simpleDirect(sword, { own: board({ m: [sword] }), other: foe(mon('A', { attribute: 'FIRE' }), mon('B', { set: true, attribute: 'DARK' })) }), true);
  assert.equal(simpleDirect(sword, { own: board({ m: [sword] }), other: foe(mon('A', { attribute: 'DARK' })) }), false);
  assert.equal(simpleDirect(mariner, { own: board({ m: [mariner], s: [mon('T', { type: 'Trap Card', set: true })] }), other: foe(mon('A')) }), true);
  assert.equal(simpleDirect(mariner, { own: board({ m: [mariner] }), other: foe(mon('A')) }), false);
  assert.equal(attacksAllowed(fusion('Elemental HERO Neos Knight', { desc: 'Can make a second attack during each Battle Phase.' })), 2);
  assert.equal(attacksAllowed(fusion('Elemental HERO Wildedge', { desc: 'This card can attack every monster your opponent controls (one attack on each monster per Battle Phase).' })), 5);
});

test('Raptinus gives every face-up Gemini monster its effects, only while it is there', () => {
  const alius = mon('Elemental HERO Neos Alius', { type: 'Gemini Effect Monster' }), rap = fusion('Superalloy Beast Raptinus');
  const start = room(board({ m: [alius] })), withRap = room(board({ m: [alius, rap] }));
  assert.equal(geminiAsleep(alius), true);
  const on = applyTopRules(start, withRap, 'yugi').hostBoard.m1[1], awake = on.card || on;
  assert.equal(geminiAsleep(awake), false);
  assert.equal(matchesFilter(awake, { frame: 'normal' }), false);
  const off = applyTopRules(room(board({ m: [awake, rap] })), room(board({ m: [awake] })), 'yugi').hostBoard.m1[1];
  assert.equal(geminiAsleep(off.card || off), true);
});

test('Air Neos and Gaiodiaz are Contact Fusion Summoned with their older wording', () => {
  const text = 'This card can only be Special Summoned from your Extra Deck by returning the above cards you control to the Deck.';
  const air = fusion('Elemental HERO Air Neos', { desc: `"Elemental Hero Neos" + "Neo-Spacian Air Hummingbird"\n${text}` });
  assert.deepEqual(contactMaterials(air, board({ m: [mon('Elemental HERO Neos'), mon('Neo-Spacian Air Hummingbird')] })), { picks: [1, 2], how: 'deck' });
  assert.ok(contactMaterials(air, board({ m: [mon('Elemental HERO Neos')] })).missing);
});

test('Naturia Exterio needs a card to banish and a card in the Deck', () => {
  const pending = { by: 'joey', board: 'guestBoard', kind: 'spell', name: 'Dark Hole', id: 1, index: 1, turn: 4, zone: 'spelltraps' };
  const offered = (more) => { const b = board({ m: [fusion('Naturia Exterio')], ...more }); return findActivationResponses({ board: b, duel: room(b).duel, pending, room: room(b) }).filter((o) => o.card.name === 'Naturia Exterio').length; };
  assert.equal(offered({ graveyard: [mon('G')] }), 1);
  assert.equal(offered({}), 0);
  assert.equal(offered({ graveyard: [mon('G')], deckCount: 0 }), 0);
});

test('Paradox Fusion: banishes a face-up Fusion Monster, which returns in your 2nd End Phase', () => {
  const trap = () => mon('Paradox Fusion', { type: 'Trap Card', race: 'Counter', set: true, setTurn: 1, desc: 'When a monster(s) would be Special Summoned, OR a Spell/Trap Card is activated: Banish 1 face-up Fusion Monster you control; negate the Special Summon or activation.' });
  const flame = fusion('Elemental HERO Flame Wingman');
  const activation = { by: 'joey', board: 'guestBoard', kind: 'spell', name: 'Dark Hole', id: 1, index: 1, turn: 4, zone: 'spelltraps' };
  const summon = { by: 'joey', board: 'guestBoard', turn: 4, summons: [{ how: 'special', index: 1, id: 5, name: 'X', atk: 2000, def: 0, level: 4 }] };
  for (const [find, pay, pending] of [[findActivationResponses, payResponse, activation], [findSummonResponses, paySummonResponse, summon]]) {
    const options = (m) => { const b = board({ m, s: [trap()] }); return [b, find({ board: b, duel: room(b).duel, pending, room: room(b) }).filter((o) => o.entry)]; };
    assert.equal(options([])[1].length, 0);
    assert.equal(options([{ ...flame, set: true }])[1].length, 0);
    const [b, [option]] = options([flame]);
    const paid = pay({ option, responder: b, tribute: flame, turn: 4 });
    assert.deepEqual([paid.m1[1].card.exists, paid.banishedZone.map((c) => c.name), paid.graveyard.map((c) => c.name)], [false, ['Elemental HERO Flame Wingman'], ['Paradox Fusion']]);
    // Used in turn 4 (theirs): your End Phases are turns 5 and 7.
    let now = applyTopRules(room(b), room(paid), 'yugi');
    assert.deepEqual(now.duel.later.map((x) => [x.user, x.turn, x.kind]), [['yugi', 7, 'toField']]);
    assert.equal(now.hostBoard.banishedZone[0].comesBackBy, undefined);
    const step = (turn, turnPlayer, phase) => { const next = { ...now, duel: { ...now.duel, turn, turnPlayer, phase } }; now = applyLaterRule(now, next); return now.hostBoard.m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => [c.name, !!c.set, !!c.defensePosition]); };
    step(5, 'yugi', 'main1');
    assert.deepEqual(step(5, 'yugi', 'end'), []);
    step(6, 'joey', 'end'); step(7, 'yugi', 'main1');
    assert.deepEqual(step(7, 'yugi', 'end'), [['Elemental HERO Flame Wingman', false, false]]);
    assert.equal(now.hostBoard.banishedZone.length, 0);
  }
});

test('ATK gained in the Damage Step only', () => {
  const at = (card, target) => battleStats(room(board({ m: [card] }), board({ m: target ? [target] : [] })), { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: target ? 1 : null }).attacker.atk;
  const wing = mon('Blackwing Armed Wing', { atk: 2300 });
  assert.deepEqual([at(wing, mon('D', { defensePosition: true })), at(wing, mon('A'))], [2800, 2300]);
  assert.deepEqual([at(fusion('Super Roboyarou', { atk: 1200 }), mon('A')), at(fusion('Super Robolady', { atk: 1200 }), null)], [2200, 2200]);
});

test('The Fabled Unicore answers only while both hands are the same size', () => {
  const pending = { by: 'joey', board: 'guestBoard', kind: 'spell', name: 'Dark Hole', id: 1, index: 1, turn: 4, zone: 'spelltraps' };
  const offered = (mine, theirs) => { const b = board({ m: [mon('The Fabled Unicore')], hand: Array.from({ length: mine }, () => mon('H')) }); const r = room(b, board({ hand: Array.from({ length: theirs }, () => mon('H')) })); return findActivationResponses({ board: b, duel: r.duel, pending, room: r }).filter((o) => o.card.name === 'The Fabled Unicore').length; };
  assert.deepEqual([offered(2, 2), offered(0, 0), offered(3, 2), offered(1, 2)], [1, 1, 0, 0]);
});

test('Underground Arachnid loses the monster equipped to it instead of being destroyed by battle', () => {
  const desc = 'If this card would be destroyed by battle, you can destroy the monster equipped to this card by its effect instead.';
  assert.equal(selfSubstitute(mon('Underground Arachnid', { desc })).kind, 'equipMonster');
  assert.ok(ATTACK_LOCK.test('If this card attacks, your opponent cannot activate any Spell or Trap Cards until the end of the Damage Step.'));
});

test('Genex Ally Axel: the monster it Summons has double its ATK', () => {
  const step = HANDLERS['Genex Ally Axel'].effects[0].steps[1];
  const machine = mon('M', { race: 'Machine', atk: 1400, exists: false });
  const r = applyStep({ mine: board({ graveyard: [machine] }), theirs: board(), step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: machine }], me: 'yugi', opponent: 'joey', position: 'attack', turn: 3 });
  const at = r.mine.m1.findIndex((s) => (s.card || s).exists);
  assert.equal(currentStats(room(r.mine), 'hostBoard', at).atk, 2800);
});

test("Axel's monster is banished in this turn's End Phase", () => {
  const step = HANDLERS['Genex Ally Axel'].effects[0].steps[2];
  assert.equal(laterEntry({ turn: 5, turnPlayer: 'yugi', phase: 'main1' }, step, { me: 'yugi', ids: ['x'], source: 'Genex Ally Axel' }).turn, 5);
});

test('Tempest Magician can put the counters on herself', () => {
  const magician = mon('Tempest Magician', { type: 'Synchro Monster', frameType: 'synchro' });
  const step = HANDLERS['Tempest Magician'].effects[0].steps[1], self = { card: magician, side: 'mine', zone: 'monsters', index: 1, id: magician.id, uid: magician.uid };
  assert.equal(candidates({ step, mine: board({ m: [magician] }), theirs: board(), self, source: magician }).length, 1);
});
