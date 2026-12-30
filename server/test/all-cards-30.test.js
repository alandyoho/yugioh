// Batch 82, and moments that cards wait for and the app didn't watch: excavated, detached, flipped, and how a card left.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findTriggers } from '../shared/triggers.js';
import { momentHolds } from '../shared/moments.js';
import { candidates, countOf, parseActions, ownNeedsProblem, boardNeedsProblem, withCount } from '../shared/card-actions.js';
import { applyLaterRule } from '../shared/later.js';
import { applyTopRules } from '../shared/top-rules.js';

let id = 29950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const sees = (c, before, after, duel, duel0 = duel) => findTriggers(room(...before, duel0), room(...after, duel), { me: 'yugi', board: 'hostBoard' }).some((t) => t.card.name === c.name);
const inGrave = (c, more = {}) => ({ ...c, exists: false, ...more });

test('The Sylvans: only when excavated, not when sent from the Deck some other way', () => {
  const c = card('Sylvan Marshalleaf', { desc: 'If this card is excavated from the Deck and sent to the Graveyard by a card effect: You can target 1 monster on the field; destroy that target.' });
  const go = (more) => sees(c, [board({ deckCount: 20 }), board({ m: [card('Foe', { user: 'kaiba' })] })], [board({ deckCount: 19, graveyard: [inGrave(c, more)] }), board({ m: [card('Foe', { user: 'kaiba' })] })]);
  assert.deepEqual([go({ excavated: 3 }), go({}), go({ excavated: 1 })], [true, false, false]);
});
test('Archfiend Heiress: by a card effect or by battle; Flip Flop Frog: when flipped', () => {
  const h = card('Archfiend Heiress', { desc: 'If this card is sent to the GY by card effect, or by being destroyed by battle: You can add 1 "Archfiend" card from your Deck to your hand, except "Archfiend Heiress".' });
  const by = { sentBy: { name: 'Foolish Burial', type: 'Spell Card', turn: 3 } };
  assert.equal(sees(h, [board({ hand: [h] }), board()], [board({ graveyard: [inGrave(h, by)] }), board()]), true);
  assert.equal(sees(h, [board({ hand: [h] }), board()], [board({ graveyard: [inGrave(h)] }), board()]), false);
  const f = card('Flip Flop Frog', { desc: 'When this card is flipped face-up, you can return monsters your opponent controls to their owners\' hand up to the number of face-up "Frog" monsters you control, except "Frog the Jam".' }), foe = board({ m: [card('Foe', { user: 'kaiba' })] });
  assert.equal(sees(f, [board({ m: [{ ...f, set: true, defensePosition: true }] }), foe], [board({ m: [{ ...f, flippedTurn: 3 }] }), foe]), true);
});
test('What the card had when it went: Clock Tower Prison, Infernal Flame Vixen, Aslla piscu', () => {
  const c = trap('Clock Tower Prison', { type: 'Spell Card', race: 'Field', desc: 'If this card with 4 or more Clock Counters is destroyed and sent to the GY: Special Summon 1 "Destiny HERO - Dreadmaster" from your hand or Deck.' });
  const prison = (counters) => sees(c, [board({ s: [{ ...c, counters }] }), board()], [board({ graveyard: [inGrave(c, { destroyedTurn: 3 })] }), board()]);
  assert.deepEqual([prison(4), prison(3)], [true, false]);
  const v = card('Infernal Flame Vixen', { desc: 'When this card with 2500 or more ATK is destroyed: Target 3 monsters in any Graveyard(s); banish those targets.' });
  const vixen = (atk) => sees(v, [board({ m: [{ ...v, atk }] }), board()], [board({ graveyard: [inGrave(v, { destroyedTurn: 3 })] }), board()]);
  assert.deepEqual([vixen(2500), vixen(2000)], [true, false]);
  const a = card('Earthbound Immortal Aslla piscu', { desc: 'When this face-up card leaves the field, except by its own effect: Destroy as many face-up monsters your opponent controls as possible, and if you do, inflict 800 damage to your opponent for each monster destroyed.' });
  const gone1 = (sentBy) => sees(a, [board({ m: [a] }), board({ m: [card('Foe', { user: 'kaiba' })] })], [board({ graveyard: [inGrave(a, { destroyedTurn: 3, sentBy })] }), board({ m: [card('Foe', { user: 'kaiba' })] })]);
  assert.deepEqual([gone1({ name: 'Raigeki', type: 'Spell Card', turn: 3 }), gone1({ name: a.name, type: a.type, turn: 3 })], [true, false]);
});
test('Xyz Materials: Battlin\' Boxer Lead Yoke, Number C102 and Big Belly Knight', () => {
  const m = [card('A'), card('B')], y = card("Battlin' Boxer Lead Yoke", { desc: 'When an Xyz Material(s) is detached from this card: This card gains 800 ATK.' });
  const yoke = (now) => sees(y, [board({ m: [{ ...y, xyzMaterials: m }] }), board()], [board({ m: [{ ...y, xyzMaterials: now }], graveyard: [inGrave(m[0])] }), board()]);
  assert.deepEqual([yoke([m[1]]), yoke(m)], [true, false]);
  const k = card('Big Belly Knight', { desc: "If this card is detached from an Xyz Monster and sent to the Graveyard to activate that monster's effect: You can Special Summon 1 Level 3 or lower monster from your hand." }), xyz = card('Xyz'), small = card('Small', { level: 3 });
  const knight = (left) => sees(k, [board({ m: [{ ...xyz, xyzMaterials: [k] }], hand: [small] }), board()], [board({ m: left, graveyard: [inGrave(k)], hand: [small] }), board()]);
  assert.deepEqual([knight([{ ...xyz, xyzMaterials: [] }]), knight([])], [true, false]);
});
test('Equipped: Noble Knight Peredur and Gagagarevenge', () => {
  const p = card('Noble Knight Peredur', { desc: 'If this card is sent to the Graveyard while equipped with a "Noble Arms" Equip Spell Card: You can target 1 "Noble Arms" card in your Graveyard; add that target to your hand.' });
  const arms = (name) => trap(name, { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: p.id, uid: p.uid } });
  const peredur = (name) => { const e = arms(name); return sees(p, [board({ m: [p], s: [e] }), board()], [board({ graveyard: [inGrave(p), inGrave(e)] }), board()]); };
  assert.deepEqual([peredur('Noble Arms - Gallatin'), peredur('Axe of Despair')], [true, false]);
  const h = card('Host'), r = trap('Gagagarevenge', { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: h.id, uid: h.uid }, desc: 'When this card is sent to the Graveyard because the equipped monster was used as an Xyz Material: All Xyz Monsters you currently control gain 300 ATK.' }), x = card('Xyz');
  const rev = (materials) => sees(r, [board({ m: [h], s: [r] }), board()], [board({ m: [{ ...x, xyzMaterials: materials }], graveyard: [inGrave(r)] }), board()]);
  assert.deepEqual([rev([h]), rev([])], [true, false]);
});
test('Phases and other cards: Vylon Delta, Rise of the Snake Deity, Dimension Wanderer, Clay Charge', () => {
  const d = card('Vylon Delta', { desc: 'If this card is in face-up Defense Position during your End Phase, you can add 1 Equip Spell Card from your Deck to your hand.' });
  const delta = (defensePosition, turnPlayer = 'yugi') => { const b = [board({ m: [{ ...d, defensePosition }] }), board()]; return sees(d, b, b, { phase: 'end', turnPlayer }, { phase: 'main2', turnPlayer }); };
  assert.deepEqual([delta(true), delta(false), delta(true, 'kaiba')], [true, false, false]);
  const t = trap('Rise of the Snake Deity', { set: true, setTurn: 1, desc: 'When a face-up "Vennominon the King of Poisonous Snakes" you control is destroyed, except by battle: Special Summon 1 "Vennominaga the Deity of Poisonous Snakes" from your hand or Deck.' });
  const rise = (name) => { const k = card(name); return sees(t, [board({ m: [k], s: [t] }), board()], [board({ s: [t], graveyard: [inGrave(k, { destroyedTurn: 3 })] }), board()]); };
  assert.deepEqual([rise('Vennominon the King of Poisonous Snakes'), rise('Other')], [true, false]);
  const w = card('Dimension Wanderer', { desc: 'When a monster is banished by the effect of "Galaxy-Eyes Photon Dragon": You can send this card from your hand to the Graveyard; inflict 3000 damage to your opponent.' });
  const wander = (name) => { const f = card('Foe', { user: 'kaiba' }); return sees(w, [board({ hand: [w] }), board({ m: [f] })], [board({ hand: [w] }), board({ banishedZone: [inGrave(f, { sentBy: { name, type: 'Effect Monster', turn: 3 } })] })]); };
  assert.deepEqual([wander('Galaxy-Eyes Photon Dragon'), wander('Other')], [true, false]);
});
test('Conditions checked when used: Frozen Soul, Rainbow Gravity, Brisote', () => {
  const holds = (text, mine, theirs = board()) => momentHolds(text, { mine, theirs, turn: 3 });
  assert.deepEqual([6000, 6001].map((lifePoints) => holds("when your Life Points are at least 2000 lower than your opponent's", board({ lifePoints }))), [true, false]);
  const beasts = (n) => Array.from({ length: n }, (_, i) => inGrave(card(`Crystal Beast ${i}`)));
  assert.deepEqual([7, 6].map((n) => holds('if you have 7 "Crystal Beast" cards with different names on the field or in your graveyard', board({ graveyard: beasts(n) }))), [true, false]);
  const lost = (n) => Array.from({ length: n }, (_, i) => inGrave(card(`Blackwing ${i}`), { left: { turn: 3, from: 'field', to: 'graveyard', faceUp: true, battle: true } }));
  assert.deepEqual([2, 1].map((n) => holds('if 2 or more face-up "Blackwing" monsters you control were destroyed this turn', board({ graveyard: lost(n) }))), [true, false]);
});

// ---- batch 82 ----
const fx = (name) => parseActions({ name, type: 'Effect Monster', desc: 'x' }).effects;
test('Sent to the graveyard this turn: Supernatural Regeneration and Fairy Guardian', () => {
  const psychic = (turn, more = {}) => inGrave(card('Mind', { race: 'Psychic' }), { left: { turn, to: 'graveyard', from: 'field' }, ...more });
  const mine = board({ graveyard: [psychic(3), psychic(2), inGrave(card('Other'), { left: { turn: 3, to: 'graveyard', from: 'field' } })] }), theirs = board({ graveyard: [psychic(3)] });
  const step = withCount(fx('Supernatural Regeneration')[0].steps[0], mine, [], 0, null, { theirs, turn: 3 });
  assert.deepEqual([step.who, step.amount, countOf(step.per, { mine, theirs })], ['me', 1000, 2]);
  const spell = (turn, by) => inGrave(trap('Spell', { type: 'Spell Card' }), { left: { turn, by, to: 'graveyard', from: 'field' } });
  const g = board({ graveyard: [spell(3, 'kaiba'), spell(3, 'yugi'), spell(2, 'kaiba')] });
  const pickStep = withCount(fx('Fairy Guardian')[0].steps[1], g, [], 0, null, { theirs: board(), turn: 3 });
  assert.equal(candidates({ mine: g, theirs: board(), step: pickStep }).length, 1);
});
test('Dragon Queen of Tragic Endings: 3 Continuous Spells, or back from the field', () => {
  const e = fx('Dragon Queen of Tragic Endings'), hand = e.find((x) => (x.from || [])[0] === 'hand'), back = e.find((x) => x.trigger === 'phase');
  const spells = (n) => board({ s: Array.from({ length: n }, (_, i) => trap(`C${i}`, { type: 'Spell Card', race: 'Continuous' })) });
  assert.deepEqual([3, 2].map((n) => !boardNeedsProblem(hand, spells(n), board(), null)), [true, false]);
  assert.deepEqual(['field', 'hand'].map((from) => !ownNeedsProblem(back, board(), card('Q', { left: { turn: 1, from, to: 'graveyard' } }), { turn: 3 })), [true, false]);
});
test('Search Striker is turned at the end of the Battle Phase; Reverse Break leaves with a LIGHT monster', () => {
  const s = card('Search Striker'), entry = { at: 'battleEnd', turn: 3, kind: 'defense', user: 'yugi', source: s.name, ids: [s.uid] };
  const before = room(board({ m: [s] }), board(), { phase: 'battle', later: [entry] });
  assert.equal(applyLaterRule(before, { ...before, duel: { ...before.duel, phase: 'main2' } }).hostBoard.m1[1].defensePosition ?? applyLaterRule(before, { ...before, duel: { ...before.duel, phase: 'main2' } }).hostBoard.m1[1].card.defensePosition, true);
  const r = card('Ally of Justice Reverse Break', { attribute: 'DARK', desc: 'If a face-up LIGHT monster is on the field, destroy this card.' });
  const stays = (foe) => { const x = room(board({ m: [r] }), board({ m: [card('Foe', { user: 'kaiba', ...foe })] })); const z = applyTopRules(x, x, 'yugi').hostBoard.m1[1]; return !!(z.card || z).exists; };
  assert.deepEqual([stays({ attribute: 'LIGHT' }), stays({ attribute: 'LIGHT', set: true }), stays({ attribute: 'DARK' })], [false, true, true]);
});
