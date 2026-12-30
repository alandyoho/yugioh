// Round 60: Traps and Quick-Play Spells used from the hand, and effects on both players' Decks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, candidates, matchesFilter } from '../shared/card-actions.js';
import { activatesFromHand, withHandCards } from '../shared/from-hand.js';
import { findSummonResponses, paySummonResponse } from '../shared/summon-responses.js';
import { findActivationResponses } from '../shared/activation-responses.js';
import { findResponses, applyResponse } from '../shared/attack-responses.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
import { applySpecial } from '../src/special-effects.js';
let id = 59950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const mon = (r, i, side = 'hostBoard') => { const c = r[side].m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const onST = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);
const spells = (name, more = {}) => st(name, { type: 'Spell Card', ...more });

test('Traptrix Atrax: a "Hole" Trap in the hand answers a Summon', () => {
  const hole = off(st('Trap Hole')), other = off(st('Mirror Force')), foe = card('Foe', { user: 'yugi', atk: 2000, summonedTurn: 3 });
  const mine = (atrax = {}) => board({ m: [card('Traptrix Atrax', { user: 'kaiba', ...atrax })], hand: [other, hole] }), h = board({ m: [foe] });
  const pending = { by: 'yugi', board: 'hostBoard', turn: 3, summons: [{ index: 1, id: foe.id, uid: foe.uid, name: foe.name, how: 'normal', atk: 2000 }] };
  const look = (b) => findSummonResponses({ board: b, duel: room(h, b).duel, pending, room: room(h, b) });
  assert.deepEqual([look(mine()).map((o) => o.card.name), look(mine({ negated: 'x' })), look(board({ hand: [hole] }))], [['Trap Hole'], [], []]);
  const paid = paySummonResponse({ option: look(mine())[0], responder: mine() });
  assert.deepEqual([names(paid.hand), names([...onST(paid), ...paid.graveyard]), [...onST(paid), ...paid.graveyard][0].fromHand], [['Mirror Force'], ['Trap Hole'], undefined]);
});

test('Jetroid: any Trap in the hand, only while it is attacked', () => {
  const jet = card('Jetroid', { user: 'kaiba' }), mf = off(st('Mirror Force', { user: 'kaiba' })), b = board({ m: [jet, card('Else', { user: 'kaiba' })], hand: [mf] }), foe = card('Foe');
  const pa = (i, c) => ({ by: 'yugi', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: i, targetId: c && c.id, targetUid: c && c.uid });
  const look = (p) => findResponses({ board: b, duel: { turn: 3, turnPlayer: 'yugi' }, pending: p, me: 'kaiba' });
  assert.deepEqual([look(pa(1, jet)).map((o) => o.card.name), look(pa(2, b.m1[2])), look(pa(null))], [['Mirror Force'], [], []]);
  const got = applyResponse({ option: look(pa(1, jet))[0], defender: b, attacker: board({ m: [foe] }), pending: pa(1, jet), defenderName: 'kaiba', attackerName: 'yugi', turn: 3 }).defender;
  assert.deepEqual([got.hand, names([...onST(got), ...got.graveyard])], [[], ['Mirror Force']]);
});

test('Condemned Maiden: 1 Quick-Play Spell from the hand in the other turn, once per Duel', () => {
  const q = off(spells('Mystical Space Typhoon', { race: 'Quick-Play' })), b = board({ m: [card('Condemned Maiden')], hand: [q] }), theirs = { turn: 4, turnPlayer: 'kaiba', phase: 'main1' };
  const ok = (duel, x = b) => activatesFromHand(q, x, duel, 'yugi');
  assert.deepEqual([ok(theirs), ok({ ...theirs, turnPlayer: 'yugi' }), ok(theirs, board({ hand: [q] })), ok({ ...theirs, locks: [{ kind: 'maidenUsed', by: 'yugi', turn: 999 }] })], [true, false, false, false]);
  const played = applyTopRules(room(b, board(), theirs), room(board({ m: [b.m1[1]], s: [{ ...q, exists: true, set: true }] }), board(), theirs), 'yugi').duel;
  assert.equal(ok(played), false);
  assert.equal(withHandCards(board({ m: [b.m1[1]], hand: [q], s: [1, 2, 3, 4, 5].map((n) => st(`T${n}`)) }), theirs, 'yugi').st.some((c) => c.fromHand), false);
});

test("Gravekeeper's Priestess is \"Necrovalley\" until a Field Spell is face-up", () => {
  const p = card("Gravekeeper's Priestess"), is = (g) => { const h = board({ m: [p] }); return matchesFilter(mon(applyTopRules(room(h, g), room(h, g), 'yugi'), 1), { names: ['Necrovalley'] }); };
  assert.deepEqual([is(board()), is(board({ s: [spells('Forest', { race: 'Field', user: 'kaiba' })] }))], [true, false]);
});

test('Nopenguin and Transmigration Break banish instead', () => {
  const foe = card('Foe', { user: 'kaiba' }), theirs = board({ m: [foe] }), bounce = { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1 }, to: 'hand' };
  const go = (user, m) => { const mine = board({ m }), r = run(bounce, mine, theirs, candidates({ mine, theirs, step: bounce }), { self: { side: 'mine', zone: 'monsters', index: 1, card: card(user) } }).theirs; return [names(r.hand), names(r.banishedZone)]; };
  assert.deepEqual([go('Penguin Soldier', [card('Nopenguin')]), go('Penguin Soldier', []), go('Neo-Spacian', [card('Nopenguin')])], [[[], ['Foe']], [['Foe'], []], [['Foe'], []]]);
  const back = { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: {}, n: 1 }, to: 'deck' }, mine = (s) => board({ s, graveyard: [off(card('Old'))] });
  const put = (s) => { const b = mine(s), r = run(back, b, board(), candidates({ mine: b, theirs: board(), step: back })); return [names(r.mine.banishedZone), (r.toDeck || []).length]; };
  assert.deepEqual([put([st('Transmigration Break', { race: 'Continuous' })]), put([])], [[['Old'], 0], [[], 1]]);
});

test("Success Probability 0%, Tri-and-Guess and Inferno Tempest work on both players' Decks", () => {
  const fu = (n, type = 'Fusion Monster') => off(card(n, { type, user: 'kaiba' })), deck = (extra, main = []) => ({ mainDeck: main, extraDeck: extra });
  const go = (name, mine, theirs, more = {}, h = {}, g = {}) => { const self = st(name), r = room(board({ s: [self], ...h }), board(g)); const out = applySpecial({ room: r, mine, theirs, username: 'yugi', request: { name, id: self.id, uid: self.uid, theirTop: true, ...more }, random: () => 0 }); return { r, out }; };
  const foe = deck([fu('A'), fu('B'), fu('S', 'Synchro Monster')]), a = go('Success Probability 0%', deck([]), foe);
  assert.deepEqual([names(a.r.guestBoard.graveyard), names(foe.extraDeck)], [['A', 'B'], ['S']]);
  assert.equal(go('Success Probability 0%', deck([]), deck([fu('A')])).r.guestBoard.graveyard.length, 0);
  const lps = (declared, m, t) => { const { r } = go('Tri-and-Guess', deck(m), deck(t), { declared }); return [r.hostBoard.lifePoints, r.guestBoard.lifePoints]; };
  assert.deepEqual([lps('Fusion', [fu('A')], [fu('B', 'XYZ Monster')]), lps('Xyz', [fu('A')], [fu('B', 'XYZ Monster')]), lps('Synchro', [fu('A')], [fu('B')]), lps('Fusion', [fu('A')], [])], [[11000, 8000], [8000, 11000], [8000, 8000], [8000, 8000]]);
  const mine = deck([], [off(card('M1')), off(st('T1'))]), theirs = deck([], [off(card('M2', { user: 'kaiba' }))]), t = go('Inferno Tempest', mine, theirs, {}, { graveyard: [off(card('G1')), off(st('T2'))] }).r;
  assert.deepEqual([names(mine.mainDeck), theirs.mainDeck, names(t.hostBoard.banishedZone), names(t.guestBoard.banishedZone), names(t.hostBoard.graveyard), t.hostBoard.deckCount], [['T1'], [], ['G1', 'M1'], ['M2'], ['T2'], 1]);
});

test('Inferno Tempest: offered at 3000 battle damage from 1 attack', () => {
  const foe = card('Foe', { user: 'kaiba' }), h = board({ s: [spells('Inferno Tempest', { race: 'Quick-Play', set: true, setTurn: 1 })] }), g = board({ m: [foe] });
  const pa = { by: 'kaiba', at: 5, attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, attackerName: 'Foe', targetId: null, targetIndex: null, status: 'damageStep' }, d = { turn: 4, turnPlayer: 'kaiba', phase: 'battle' };
  const offered = (n) => findTriggers(room(h, g, { ...d, pendingAttack: pa }), room({ ...h, lifePoints: 8000 - n }, g, { ...d, pendingAttack: null }), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Inferno Tempest').length;
  assert.deepEqual([offered(3000), offered(2900)], [1, 0]);
});

test('Centrifugal Field: a listed material comes back for the one whose Fusion Monster was destroyed', () => {
  const f = off(card('Flame Wingman', { type: 'Fusion Monster', frameType: 'fusion', desc: '"Elemental HERO Avian" + "Elemental HERO Burstinatrix"\nx', destroyedTurn: 3 }));
  const pile = [off(card('Elemental HERO Avian')), off(card('Kuriboh')), f], [own, foes] = parseActions(spells('Centrifugal Field', { race: 'Field' })).effects;
  const self = (side) => ({ side: 'mine', zone: 'spelltraps', index: 6, battled: { side, zone: 'graveyard', index: 2, id: f.id, uid: f.uid } });
  const look = (e, side, mine, theirs) => candidates({ mine, theirs, step: withCount(e.steps[0], mine, [], 0, null, { theirs, self: self(side), turn: 3 }) }).map((c) => c.card.name);
  assert.deepEqual([look(own, 'mine', board({ graveyard: pile }), board()), look(foes, 'theirs', board(), board({ graveyard: pile }))], [['Elemental HERO Avian'], ['Elemental HERO Avian']]);
});

test('Bubble Illusion needs Bubbleman, however the card spells it', () => {
  const b = spells('Bubble Illusion', { desc: 'Activate only while "Elemental Hero Bubbleman" is face-up on your side of the field. During this turn, you can activate 1 Trap Card from your hand.' });
  const n = (m) => topLockProblems(room(board({ m }), board()), 'yugi', { kind: 'activate', card: b }).length;
  assert.deepEqual([n([card('Elemental HERO Bubbleman')]) , parseActions(b).effects[0].boardNeeds[0].filter.names], [0, ['Elemental HERO Bubbleman']]);
});

test('Condemned Maiden: also when the other player activates something', () => {
  const q = off(spells('Mystical Space Typhoon', { race: 'Quick-Play', desc: 'Target 1 Spell/Trap on the field; destroy that target.' })), foe = spells('Swords of Revealing Light', { user: 'kaiba' });
  const pending = { by: 'kaiba', board: 'guestBoard', kind: 'spell', zone: 'spelltraps', index: 1, id: foe.id, uid: foe.uid, name: foe.name, turn: 4 };
  const look = (m) => { const b = board({ m, hand: [q] }), r = room(b, board({ s: [foe] }), { turn: 4, turnPlayer: 'kaiba' }); return findActivationResponses({ board: b, duel: r.duel, pending, room: r }).map((o) => [o.card.name, o.from]); };
  assert.deepEqual([look([card('Condemned Maiden')]), look([])], [[['Mystical Space Typhoon', 'hand']], []]);
});
