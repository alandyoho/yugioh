// Batch 85: cards guarded by the ones they chose, prices paid at the Battle Phase, control changes, and
// what a Chain, a hand or a coin toss earlier in the turn allows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, turnNeedsProblem } from '../shared/card-actions.js';
import { summonProblems, attacksAllowed } from '../shared/restrictions.js';
import { shieldFor } from '../shared/shields.js';
import { applyLaterRule, laterEntry } from '../shared/later.js';
import { applyTopRules } from '../shared/top-rules.js';
import { applyRoomRules } from '../src/rules.js';

let id = 32950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const clash = { attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };

const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

test('Viser Des and Northwemko are safe while the cards they chose are on the field', () => {
  const des = card('Viser Des'), foe = card('Foe', { user: 'kaiba', wards: des.uid });
  const x = (cause, own, other) => ({ cause, own, other, turn: 3, zone: 'monsters' });
  assert.ok(shieldFor(des, x('battle', board({ m: [des] }), board({ m: [foe] }))));
  assert.equal(shieldFor(des, x('effect', board({ m: [des] }), board({ m: [foe] }))), null);
  assert.equal(shieldFor(des, x('battle', board({ m: [des] }), board())), null);
  const grace = card('Divine Grace - Northwemko', { ritualTributes: ['a', 'b'] }), spell = spellCard('Field', { wards: grace.uid });
  assert.ok(shieldFor(grace, x('effect', board({ m: [grace], s: [spell] }), board())));
  assert.equal(shieldFor(grace, x('effect', board({ m: [grace], s: [{ ...spell, set: true }] }), board())), null);
  const step = withCount(effectsOf(grace.name)[0].steps[0], board({ m: [grace] }), [], 0, null, { theirs: board(), self: { side: 'mine', zone: 'monsters', index: 1, card: grace } });
  assert.equal(step.pick.n, 2);
});

test('Fishborg Archer: only WATER monsters are left when the Battle Phase starts', () => {
  const step = effectsOf('Fishborg Archer')[0].steps.at(-1);
  const water = card('Fish', { attribute: 'WATER' }), other = card('Rock'), set = card('Hidden', { set: true });
  const before = room(board({ m: [water, other, set] }), board({ m: [card('Foe', { user: 'kaiba' })] }));
  before.duel.later = [laterEntry(before.duel, step, { me: 'yugi', ids: [], source: 'Fishborg Archer' })];
  const kept = applyLaterRule(before, { ...before, hostBoard: { ...before.hostBoard, hand: [card('X')] } });
  assert.equal(kept.duel.later.length, 1);
  const after = applyLaterRule(before, { ...before, duel: { ...before.duel, phase: 'battle' } });
  assert.deepEqual([1, 2, 3].map((i) => !!slotOf(after, i).exists), [true, false, false]);
  assert.equal(slotOf(after, 1, 'guestBoard').exists, true);
  assert.deepEqual(after.duel.later, []);
});

test('Trifortressops: 3 Summons by the opponent, unaffected for good, 500 DEF less each Standby Phase', () => {
  const fx = effectsOf('Trifortressops')[0], tri = card('Trifortressops', { fadesDef: true });
  const duel = (n) => ({ turn: 3, normalSummon: { by: 'kaiba', name: 'A', turn: 3 }, did: { turn: 3, kaiba: { specials: Array(n).fill({}) } } });
  assert.match(turnNeedsProblem(fx, duel(1), 'yugi', tri), /3 or more/);
  assert.equal(turnNeedsProblem(fx, duel(2), 'yugi', tri), null);
  const got = run(fx.steps[1], board({ m: [tri] }), board(), [{ side: 'mine', zone: 'monsters', index: 1, card: tri }]);
  assert.equal(got.mine.m1[1].unaffectedTurn.turn, true);
  const before = room(board({ m: [tri] }), board(), { phase: 'draw', turnPlayer: 'kaiba' });
  const after = applyTopRules(before, { ...before, duel: { ...before.duel, phase: 'standby' } });
  assert.equal(slotOf(after, 1).gained.def, -500);
});

test('Combo Fighter attacks twice after a Chain in Main Phase 1; Supervise wakes its Gemini monster', () => {
  const combo = card('Combo Fighter'), gem = card('Gem', { type: 'Gemini Effect Monster' });
  const sup = spellCard('Supervise', { race: 'Equip', equippedTo: { id: gem.id, uid: gem.uid, board: 'hostBoard', index: 2 } });
  const r = (main1) => { const x = room(board({ m: [combo, gem], s: [sup] }), board(), { longChain: { at: 1, n: 2, main1 } }); return applyTopRules(x, x); };
  assert.equal(attacksAllowed(slotOf(r(3), 1), { turn: 3 }), 2);
  assert.equal(attacksAllowed(slotOf(r(null), 1), { turn: 3 }), 1);
  assert.ok(slotOf(r(3), 2).geminiBy);
});

test('Reversal of Fate turns the coin over', () => {
  const step = effectsOf('Reversal of Fate')[0].steps[0], af = card('Arcana Force 0 - The Fool', { arcana: 'heads' });
  const at = [{ side: 'mine', zone: 'monsters', index: 1, card: af }];
  assert.equal(run(step, board({ m: [af] }), board(), at).mine.m1[1].arcana, 'tails');
});

test('Kunoichi and Vengeful Servant answer a change of control', () => {
  const nin = card('Kunoichi'), sword = spellCard('Vengeful Servant', { race: 'Equip', equippedTo: { id: nin.id, uid: nin.uid } });
  const before = room(board({ m: [nin], s: [sword] }), board());
  before.guestBoard.hand = [card('Held', { user: 'kaiba' })]; before.hostBoard.lifePoints = 8000; before.guestBoard.lifePoints = 8000;
  const after = applyTopRules(before, { ...before, hostBoard: { ...before.hostBoard, m1: board().m1 }, guestBoard: { ...before.guestBoard, m1: board({ m: [nin] }).m1 } });
  assert.equal(after.guestBoard.hand.length, 0);
  assert.equal(after.guestBoard.graveyard[0].name, 'Held');
  assert.equal(after.guestBoard.lifePoints, 6500);
  assert.equal(applyTopRules(after, after).guestBoard.lifePoints, 6500);
});

test('Mikazuchi notes a "Bujin" monster sent from the hand; Mercury an empty hand', () => {
  const mika = card('Bujin Mikazuchi'), merc = card('The Agent of Wisdom - Mercury'), held = card('Bujin Yamato');
  const before = room({ ...board({ m: [mika] }), hand: [held] }, board());
  const after = applyTopRules(before, { ...before, hostBoard: { ...before.hostBoard, hand: [], graveyard: [held] } });
  assert.equal(slotOf(after, 1).bujinTurn, 3);
  const next = applyTopRules(after, { ...after, duel: { ...after.duel, turn: 4 } });
  assert.equal(slotOf(next, 1).bujinTurn || null, null);
  const theirs = (hand) => { const r = room({ ...board({ m: [merc] }), hand }, board(), { turnPlayer: 'kaiba', phase: 'end' }); return applyTopRules(r, { ...r, duel: { ...r.duel, turn: 4, turnPlayer: 'yugi', phase: 'draw' } }); };
  assert.equal(slotOf(theirs([]), 1).emptyHandTurn, 4);
  assert.equal(slotOf(theirs([held]), 1).emptyHandTurn || null, null);
});

test('Felgrand Dragon only comes back from the graveyard, and only once it has left the field', () => {
  const dragon = (more) => card('Felgrand Dragon', { desc: 'Cannot be Special Summoned except from the Graveyard, and only if it was sent there from the field.', exists: false, ...more });
  const why = (from, more) => summonProblems(dragon(more), { how: 'special', from, boards: [board(), board()], duel: { turn: 3 }, username: 'yugi' }).join(' ');
  assert.match(why('hand'), /hand/);
  assert.match(why('graveyard'), /from the field/);
  assert.equal(why('graveyard', { left: { from: 'field', to: 'graveyard' } }), '');
});

test('Earthbound Linewalker keeps an Earthbound Immortal without a Field Spell', () => {
  const god = card('Earthbound Immortal Uru', { desc: 'If there is no face-up Field Spell on the field, destroy this card.' }), walker = card('Earthbound Linewalker');
  const stays = (m) => { const r = room(board({ m }), board()); return !!slotOf(applyTopRules(r, r), 1).exists; };
  assert.equal(stays([god]), false);
  assert.equal(stays([god, walker]), true);
});

test('Instant Neo Space keeps its Neos Fusion through the End Phase; Dust Storm of Gusto quiets an attack', () => {
  const neos = card('Elemental HERO Air Neos', { type: 'Fusion Effect Monster', frameType: 'fusion', desc: 'During the End Phase: Shuffle this card into the Extra Deck.' });
  const eq = spellCard('Instant Neo Space', { race: 'Equip', equippedTo: { id: neos.id, uid: neos.uid, board: 'hostBoard', index: 1 } });
  const stays = (s) => { const r = room(board({ m: [neos], s }), board(), { phase: 'main2' }); return !!slotOf(applyRoomRules(r, { ...r, duel: { ...r.duel, phase: 'end' } }), 1).exists; };
  assert.equal(stays([]), false);
  assert.equal(stays([eq]), true);
  const gusto = card('Gusto Gulldo');
  const r = room(board({ m: [gusto] }), board(), { phase: 'battle', locks: [{ kind: 'quietGusto', by: 'yugi', turn: 3 }] });
  const hit = applyRoomRules(r, { ...r, duel: { ...r.duel, pendingAttack: { by: 'yugi', attackerId: gusto.id, attackerUid: gusto.uid, at: 1 } } });
  assert.equal(hit.duel.pendingAttack.lockAllFor, 'kaiba');
});
