// Round 51: this turn's Tributes, answers to the opponent's Summon or Set, an Option Token, and what battled The Unhappy Girl.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, ownNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { tributeBlock } from '../shared/restrictions.js';
import { unhappy } from '../shared/simple-rules.js';
import { applyDeclaredRule } from '../shared/lasting-rules.js';
import { applyControlEquips } from '../shared/control-equips.js';
import { activeLocks } from '../shared/lockdown.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
import { applyTopRules, applyTopEvents } from '../shared/top-rules.js';
let id = 50950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



const at = (r, i) => { const c = r.hostBoard.m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const phaseOf = (mine, theirs, name, duel = {}) => {
  const before = room(mine, theirs, { phase: 'main2', ...duel });
  return findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.steps[0].to || t.effect.steps[0].do);
};

const spellNamed = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', atk: null, ...more });

test('Tributes are counted for the turn: for Tribute Summons, and in all without Tokens', () => {
  const s = card('Big', { tributes: [{ name: 'A', type: 'Effect Monster' }, { name: 'T', type: 'Token Monster' }], summonedTurn: 3 }), before = room(board({ hand: [off(s)] }), board());
  const one = applyTopEvents(before, room(board({ m: [s] }), board()), 'yugi');
  assert.deepEqual(one.duel.tributed, { turn: 3, yugi: { summon: 2, any: 1 } });
  const paid = applyStep({ mine: board({ m: [card('B')] }), theirs: board(), me: 'yugi', opponent: 'kaiba', turn: 3, step: { do: 'move', to: 'graveyard', tribute: true, cost: true, pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 } }, picks: [{ side: 'mine', zone: 'monsters', index: 1, key: 'x' }] });
  assert.equal(paid.mine.graveyard[0].tributedOn, 3);
  const two = applyTopEvents(one, { ...one, hostBoard: { ...one.hostBoard, graveyard: paid.mine.graveyard } }, 'yugi');
  assert.deepEqual(two.duel.tributed.yugi, { summon: 2, any: 2 });
});

test('Advance Zone and Trial and Tribulation go by that number', () => {
  const go = (name, did, more = {}) => effectsOf(name).filter((e) => e.trigger === 'phase').map((e) => !ownNeedsProblem(e, board(), card(name, { trialTurn: 3, ...more }), { turn: 3, tributed: { turn: 3, yugi: did } }, board()));
  assert.deepEqual(go('Advance Zone', { summon: 2, any: 5 }), [true, true, false]);
  assert.deepEqual(go('Trial and Tribulation', { summon: 0, any: 2 }), [false, true, false]);
  assert.deepEqual(go('Trial and Tribulation', { summon: 0, any: 4 }), [false, false, true]);
  assert.deepEqual(go('Trial and Tribulation', { summon: 0, any: 4 }, { trialTurn: 1 }), [false, false, false]);
});

test("Ma'at: 1000 for each card added", () => {
  const step = effectsOf("Ma'at").find((e) => /declare 3/.test(e.text)).steps[2];
  assert.deepEqual(withCount(step, board(), [], 2, null, { theirs: board(), turn: 3 }).set, { atk: 2000, def: 2000 });
});

test('Infernal Incinerator: a Tribute with 2000 ATK, the rest of the hand, and its ATK', () => {
  const s = card('Infernal Incinerator', { atk: 2800, summonedTurn: 3 }), a = card('A', { exists: false });
  assert.deepEqual([1900, 2000].map((n) => !!tributeBlock(card('T', { atk: n }), 'summon', s)), [true, false]);
  const r = applyTopRules(room(board({ hand: [off(s), a] }), board()), room(board({ m: [s, card('O')], hand: [a] }), board({ m: [card('F'), card('G')] })), 'yugi');
  assert.deepEqual([r.hostBoard.hand.length, r.hostBoard.graveyard.map((c) => c.name)], [0, ['A']]);
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 2800 + 400 - 500);
});

test('Armor Exe: a Spell Counter each Standby Phase, or it is destroyed', () => {
  const e = card('Armor Exe'), go = (n) => { const before = room(board({ m: [e, card('Mage', { counters: n, counterOf: 'Spell' })] }), board(), { phase: 'draw' }); const r = applyTopRules(before, { ...before, duel: { ...before.duel, phase: 'standby' } }, 'yugi'); return [r.hostBoard.graveyard.length, Number((at(r, 2) || {}).counters) || 0]; };
  assert.deepEqual([go(2), go(0)], [[0, 1], [1, 0]]);
});

test('Option Token: the same as its Victory Viper, and gone with it', () => {
  const v = card('Victory Viper XX03', { atk: 1200, def: 1000, atkBonus: 0 }), step = effectsOf(v.name).find((e) => e.steps[0].do === 'token').steps[0];
  const r = applyStep({ mine: board({ m: [v] }), theirs: board(), me: 'yugi', opponent: 'kaiba', turn: 3, step, picks: [], self: { card: v, id: v.id, side: 'mine', zone: 'monsters', index: 1 } });
  const i = r.mine.m1.findIndex((z) => { const c = (z && z.card) || z; return c && c.name === 'Option Token'; }), now = room(r.mine, board());
  assert.equal(currentStats(now, 'hostBoard', i).atk, 1200);
  const m1 = r.mine.m1.map((z, k) => (k === 1 ? { card: { exists: false } } : z)), out = applyTopRules(now, room({ ...r.mine, m1, graveyard: [off(v)] }, board()), 'kaiba');
  assert.equal(at(out, i).exists, false);
});

test('Alchemy Cycle and The Unhappy Girl: after a battle', () => {
  const m = card('A', { alchemyTurn: 3 }), foe = card('F', { user: 'kaiba' }), pendingAttack = { by: 'kaiba', attackerId: foe.id, attackerIndex: 1, attackerName: 'F', targetId: m.id, targetIndex: 1, status: 'damageStep' };
  const r = applyTopRules(room(board({ m: [m] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack }), room(board({ graveyard: [off(m)] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' }), 'kaiba');
  assert.deepEqual(r.hostBoard.returning, [{ draw: 1 }]);
  const g = card('The Unhappy Girl'), pa = { ...pendingAttack, targetId: g.id }, b = room(board({ m: [g] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: pa });
  const done = applyTopRules(b, { ...b, duel: { ...b.duel, pendingAttack: null } }, 'kaiba'), hit = done.guestBoard.m1[1].card || done.guestBoard.m1[1];
  assert.deepEqual([unhappy(hit, [done.hostBoard]), unhappy(hit, [board({ m: [{ ...g, defensePosition: true }] })])], [true, false]);
});

test('Cyber Blader negates only against exactly 3 monsters', () => {
  const go = (n) => activeLocks(room(board({ m: [card('Cyber Blader')] }), board({ m: Array.from({ length: n }, () => card('F')) }))).length;
  assert.deepEqual([2, 3, 4].map(go), [0, 1, 0]);
});

test('Naturia Pineapple makes its player\'s monsters Plants', () => {
  const r = applyDeclaredRule(room(board({ m: [card('Naturia Pineapple', { race: 'Plant' }), card('A', { race: 'Fiend' })] }), board({ m: [card('B', { race: 'Fiend' })] })));
  assert.deepEqual([at(r, 2).race, (r.guestBoard.m1[1].card || r.guestBoard.m1[1]).race], ['Plant', 'Fiend']);
  assert.equal(matchesFilter(card('B', { race: 'Fiend' }), { notRaces: ['Plant'] }), true);
});

test('The Mask of Remnants takes control of the monster it is equipped to', () => {
  const f = card('F', { user: 'kaiba' }), m = spellNamed('The Mask of Remnants', { desc: 'Control of the equipped monster is switched.', equippedTo: { board: 'guestBoard', index: 1, id: f.id, uid: f.uid } });
  const r = room(board({ s: [m] }), board({ m: [f] }));
  assert.equal(applyControlEquips(r, r).hostBoard.m1.some((z) => { const c = (z && z.card) || z; return c && c.exists && c.name === 'F'; }), true);
});

test('SKY FIRE: when the opponent Summons or Sets', () => {
  const s = card('Flying Fortress SKY FIRE'), f = card('F', { user: 'kaiba', summonedTurn: 3 }), t = card('T', { type: 'Trap Card', set: true, setTurn: 3, user: 'kaiba' });
  const go = (after) => findTriggers(room(board({ m: [s] }), board({ hand: [off(f), off(t)] }), { turnPlayer: 'kaiba' }), room(board({ m: [s] }), after, { turnPlayer: 'kaiba' }), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === s.name).map((x) => /Sets/.test(x.effect.text));
  assert.deepEqual([go(board({ m: [f], hand: [off(t)] })), go(board({ s: [t], hand: [off(f)] })), go(board({ m: [{ ...f, set: true, defensePosition: true }], hand: [off(t)] }))], [[false], [true], [true]]);
});

test('Advance Zone and Trial and Tribulation are offered in the End Phase', () => {
  const zone = spellNamed('Advance Zone'), trial = off(spellNamed('Trial and Tribulation', { trialTurn: 3 })), foe = () => board({ s: [card('T', { type: 'Trap Card', set: true, user: 'kaiba' })] });
  const mine = board({ s: [zone], graveyard: [trial] }), duel = { tributed: { turn: 3, yugi: { summon: 1, any: 1 } } };
  assert.deepEqual(['Advance Zone', 'Trial and Tribulation'].map((n) => phaseOf(mine, foe(), n, duel).length), [1, 1]);
});

test('Storm Neos and Magma Neos: back to the Extra Deck, and the whole field with them', () => {
  const neos = (name) => ({ ...card(name), type: 'Fusion Monster', frameType: 'fusion', desc: `During the End Phase: Shuffle this card into the Extra Deck. When this card is shuffled into the Extra Deck this way: ${/Storm/.test(name) ? 'Shuffle all cards on the field into the Deck' : 'Return all cards on the field to the hand'}.` });
  const go = (name) => { const before = room(board({ m: [neos(name), card('A')] }), board({ m: [card('F', { user: 'kaiba' })], s: [card('T', { type: 'Trap Card', set: true, user: 'kaiba' })] }), { phase: 'main2' }); const r = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { writer: 'yugi' }); return [r.hostBoard, r.guestBoard].map((b) => [b.hand.length, (b.returning || []).map((x) => x.pile)]); };
  assert.deepEqual(go('Elemental HERO Storm Neos'), [[0, ['extraDeck', 'mainDeck']], [0, ['mainDeck', 'mainDeck']]]);
  assert.deepEqual(go('Elemental HERO Magma Neos'), [[1, ['extraDeck']], [2, []]]);
});

test('Des Gardius equips the monster it chose on the other field', () => {
  const foe = card('F', { user: 'kaiba' }), g = off(card('Masked Beast Des Gardius')), mask = off(spellNamed('The Mask of Remnants')), mine = board({ graveyard: [g] }), theirs = board({ m: [foe] });
  const written = effectsOf(g.name).find((e) => /Equip 1/.test(e.text)).steps[1], chosen = [{ side: 'theirs', zone: 'monsters', index: 1, card: foe }];
  const step = withCount(written, mine, chosen, 1, null, { theirs, turn: 3 });
  const r = applyStep({ mine: { ...mine }, theirs, me: 'yugi', opponent: 'kaiba', turn: 3, step, picks: [{ side: 'mine', zone: 'taken', index: 0, card: mask }], boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  const e = r.mine.st.map((z) => (z && z.card) || z).find((c) => c && c.exists);
  assert.deepEqual([e.name, e.equippedTo.board, e.equippedTo.index, e.equippedTo.uid], ['The Mask of Remnants', 'guestBoard', 1, foe.uid]);
});
