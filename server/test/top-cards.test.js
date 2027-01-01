// The most-viewed cards finished in December 2026: the server's own rules for them (top-rules.js), their
// rare steps (top-steps.js) and their handlers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, targetShieldOf, boardNeedsProblem } from '../shared/card-actions.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksDirectly, attacksAllowed, applyRestrictions, isUnaffected, canBeTargeted, otherMaterialProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { fewerTributes, setsFaceUp } from '../shared/lasting-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applySpecial } from '../src/special-effects.js';
import { applyLocks } from '../shared/lockdown.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const theirs = { user: 'kaiba' };
const at = (card, zone, index) => ({ card, id: card.id, side: 'mine', zone, index });
const as = (r, writer) => ({ writer });
const step = (effect, i) => effect.steps[i];
const effectsOf = (name, extra = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...extra })).effects;
const attack = (a, ai, t, ti, by = 'yugi') => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti, status: 'declared' });

test('Mound of the Bound Creator: 1000 damage for a monster a Level 10 destroyed by battle', () => {
  const big = mon('Obelisk', 4000, 4000, { level: 10 }), foe = mon('Foe', 1000, 1000, theirs), mound = st('Mound of the Bound Creator', { race: 'Field' });
  const before = room(board({ m: [big], s: [null, null, null, null, null, mound].map((x) => x || empty()) }), board({ m: [foe] }), { phase: 'battle', pendingAttack: attack(big, 1, foe, 1) });
  const after = room(before.hostBoard, board({ graveyard: [off(foe)], lifePoints: 5000 }), { phase: 'battle' });
  assert.equal(applyRoomRules(before, after, as(after, 'yugi')).guestBoard.lifePoints, 4000);
  const small = { ...big, level: 9 };
  const b2 = room(board({ m: [small], s: before.hostBoard.st.slice(1) }), before.guestBoard, before.duel);
  assert.equal(applyRoomRules(b2, { ...after, hostBoard: b2.hostBoard }, as(after, 'yugi')).guestBoard.lifePoints, 5000);
});

test('Dark Room of Nightmare: 300 more for effect damage, not for battle damage or your own costs', () => {
  const dark = st('Dark Room of Nightmare');
  const before = room(board({ s: [dark] }), board());
  const hit = (lp, duel = {}) => room(before.hostBoard, board({ lifePoints: lp }), duel);
  assert.equal(applyRoomRules(before, hit(7500), as(0, 'yugi')).guestBoard.lifePoints, 7200);
  assert.equal(applyRoomRules(before, hit(7500), as(0, 'kaiba')).guestBoard.lifePoints, 7500, 'LP kaiba paid');
  const a = mon('A'), fight = { ...before, hostBoard: board({ m: [a], s: [dark] }), duel: { ...before.duel, phase: 'battle', pendingAttack: attack(a, 1, null, null) } };
  assert.equal(applyRoomRules(fight, { ...fight, guestBoard: board({ lifePoints: 7000 }), duel: { ...fight.duel, pendingAttack: null } }, as(0, 'yugi')).guestBoard.lifePoints, 7000);
});

test('Solemn Wishes and Appropriate answer a draw, once for a draw of several cards', () => {
  const wishes = trap('Solemn Wishes'), app = trap('Appropriate', theirs);
  const before = room(board({ s: [wishes] }), board({ s: [app] }));
  const after = room(board({ s: [wishes], hand: [off(mon('X')), off(mon('Y'))], deckCount: 28 }), before.guestBoard);
  const r = applyRoomRules(before, after, as(0, 'yugi'));
  assert.equal(r.hostBoard.lifePoints, 8500);
  assert.deepEqual(r.guestBoard.returning, [{ draw: 2 }]);
  // Added from the graveyard: not a draw.
  const y = off(mon('Y'));
  const g0 = room(board({ s: [wishes], graveyard: [y] }), before.guestBoard), g1 = room(board({ s: [wishes], hand: [y] }), before.guestBoard);
  const none = applyRoomRules(g0, g1, as(0, 'yugi'));
  assert.equal(none.hostBoard.lifePoints, 8000);
  assert.equal(none.guestBoard.returning, undefined);
  // The Draw Phase's own draw doesn't set off Appropriate.
  const d = { phase: 'draw' };
  assert.equal(applyRoomRules({ ...before, duel: { ...before.duel, ...d } }, { ...after, duel: { ...after.duel, ...d } }, as(0, 'yugi')).guestBoard.returning, undefined);
});

test('Shared Ride draws for a card the opponent searched or took back, not one they drew', () => {
  const locks = [{ by: 'kaiba', turn: 3, kind: 'sharedRide', source: 'Shared Ride' }];
  const found = off(mon('Found'));
  const before = room(board(), board(), { locks });
  const go = (host, from = before) => applyRoomRules(from, room(board(host), board(), { locks }), as(0, 'yugi')).guestBoard.returning;
  assert.deepEqual(go({ hand: [found] }), [{ draw: 1 }], 'a search: taken out of the Deck in the update before');
  assert.equal(go({ hand: [found], deckCount: 29 }), undefined, 'a draw');
  assert.deepEqual(go({ hand: [found] }, room(board({ graveyard: [found] }), board(), { locks })), [{ draw: 1 }], 'from the graveyard');
  assert.equal(go({ hand: [found] }, room(board({ m: [{ ...found, exists: true }] }), board(), { locks })), undefined, 'returned from the field');
});

test('Chain Energy: 500 LP for each card played from the hand, and none can be played without them', () => {
  const chain = st('Chain Energy'), set = off(trap('Set Me'));
  const before = room(board({ s: [chain], hand: [set] }), board());
  const after = room(board({ s: [chain, { ...set, exists: true, set: true }] }), board());
  assert.equal(applyRoomRules(before, after, as(0, 'yugi')).hostBoard.lifePoints, 7500);
  assert.ok(lockProblems({ ...before, hostBoard: { ...before.hostBoard, lifePoints: 400 } }, 'yugi', { kind: 'activate', card: set }).some((x) => /Chain Energy/.test(x)));
  assert.ok(!lockProblems(before, 'yugi', { kind: 'activate', card: set }).some((x) => /Chain Energy/.test(x)));
});

test('Mirror Wall halves the ATK of a monster that attacked, while the Wall is there', () => {
  const wall = trap('Mirror Wall', { ...theirs, desc: 'x' }), a = mon('A', 2400);
  const before = room(board({ m: [a, mon('B', 2000)] }), board({ s: [wall] }), { phase: 'battle' });
  const r = applyRoomRules(before, { ...before, duel: { ...before.duel, pendingAttack: attack(a, 1, null, null) } }, as(0, 'yugi'));
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1200);
  assert.equal(currentStats(r, 'hostBoard', 2).atk, 2000);
  assert.equal(currentStats({ ...r, guestBoard: board() }, 'hostBoard', 1).atk, 2400);
});

test('A Legendary Ocean and Harpie Channeler change Levels, and give them back', () => {
  const ocean = st('A Legendary Ocean', { race: 'Field' }), fish = off(mon('Fish', 1, 1, { attribute: 'WATER', level: 5 })), xyz = mon('Rank', 1, 1, { attribute: 'WATER', frameType: 'xyz', type: 'XYZ Monster', level: 4 });
  const field = [empty(), empty(), empty(), empty(), empty(), ocean];
  const r = applyRoomRules(null, room(board({ s: field, hand: [fish], m: [xyz, mon('Rock', 1, 1, { level: 5 })] }), board({ m: [mon('Sea', 1, 1, { ...theirs, attribute: 'WATER', level: 7 })] })), as(0, 'yugi'));
  assert.equal(r.hostBoard.hand[0].level, 4);
  assert.deepEqual([r.hostBoard.m1[1].level, r.hostBoard.m1[2].level, r.guestBoard.m1[1].level], [4, 5, 6]);
  const again = applyRoomRules(r, r, as(0, 'yugi'));
  assert.equal(again.hostBoard.hand[0].level, 4, 'once, not every update');
  const gone = applyRoomRules(r, { ...r, hostBoard: { ...r.hostBoard, st: board().st } }, as(0, 'yugi'));
  assert.equal(gone.hostBoard.hand[0].level, 5);
  assert.equal(gone.hostBoard.hand[0].levelWas, undefined);
  const channeler = mon('Harpie Channeler', 1400, 1300), dragon = mon('Pet', 2000, 2500, { race: 'Dragon' });
  assert.equal(applyRoomRules(null, room(board({ m: [channeler, dragon] }), board()), as(0, 'yugi')).hostBoard.m1[1].level, 7);
  assert.equal(applyRoomRules(null, room(board({ m: [channeler] }), board({ m: [{ ...dragon, ...theirs }] })), as(0, 'yugi')).hostBoard.m1[1].level, 4);
});

test('A lowered Level goes back into the Deck as printed', () => {
  const card = off(mon('Fish', 1, 1, { level: 4, levelWas: 5 }));
  const { stored } = applyDeckRequest({ room: room(board(), board(), { startedAt: 1 }), stored: { startedAt: 1, mainDeck: [], extraDeck: [] }, username: 'yugi', request: { op: 'put', card }, loadDeck: () => null });
  assert.equal(stored.mainDeck[0].level, 5);
  assert.equal(stored.mainDeck[0].levelWas, undefined);
});

test('Prohibition stops cards with the declared name, not the ones already on the field', () => {
  const p = st('Prohibition', { declared: { name: 'Raigeki' } });
  const inHand = off(st('Raigeki', { race: 'Normal', ...theirs })), onField = st('Raigeki', { set: true, ...theirs });
  const r = room(board({ s: [p] }), board({ hand: [inHand], s: [onField] }));
  assert.ok(lockProblems(r, 'kaiba', { kind: 'activate', card: inHand }).some((x) => /Prohibition/.test(x)));
  assert.ok(!lockProblems(r, 'kaiba', { kind: 'activate', card: onField }).some((x) => /Prohibition/.test(x)));
  assert.ok(!lockProblems(r, 'kaiba', { kind: 'activate', card: off(st('Dark Hole')) }).some((x) => /Prohibition/.test(x)));
});

test('Cold Wave: neither player plays or Sets Spells or Traps, this turn and the next', () => {
  const locks = [0, 1].map((n) => ({ by: 'yugi', both: true, turn: 3 + n, kind: 'noSpellTrap', source: 'Cold Wave' }));
  const s = off(st('Dark Hole')), m = off(mon('M'));
  for (const [turn, user, stopped] of [[3, 'yugi', true], [4, 'kaiba', true], [5, 'yugi', false]]) {
    const r = room(board({ hand: [s, m] }), board({ hand: [s, m] }), { turn, turnPlayer: user, locks });
    for (const kind of ['activate', 'set']) assert.equal(lockProblems(r, user, { kind, card: s }).some((x) => /Cold Wave/.test(x)), stopped, `${turn} ${kind}`);
    assert.ok(!lockProblems(r, user, { kind: 'set', card: m }).some((x) => /Cold Wave/.test(x)));
  }
});

test('The Elemental Lords: the Battle Phase of your next turn is skipped once one leaves', () => {
  const lord = mon('Moulinglacia the Elemental Lord', 2800, 2200, { desc: 'If this face-up card leaves the field, skip the Battle Phase of your next turn.' });
  const before = room(board({ m: [lord] }), board());
  const gone = applyRoomRules(before, room(board({ graveyard: [off(lord)] }), board()), as(0, 'kaiba'));
  assert.deepEqual(gone.duel.locks.map((l) => [l.by, l.turn, l.kind]), [['yugi', 5, 'noBattlePhase']]);
  const onTheirs = applyRoomRules({ ...before, duel: { ...before.duel, turnPlayer: 'kaiba' } }, room(board({ graveyard: [off(lord)] }), board(), { turnPlayer: 'kaiba' }), as(0, 'kaiba'));
  assert.equal(onTheirs.duel.locks[0].turn, 4);
  const taken = applyRoomRules(before, room(board(), board({ m: [{ ...lord, controlTaken: true }] })), as(0, 'kaiba'));
  assert.ok(!(taken.duel.locks || []).length, 'only its control changed');
});

test('Gearfried destroys an Equip Card on it, but not a Trap tied to it', () => {
  const gear = mon('Gearfried the Iron Knight', 1800, 1600, { desc: 'If either player equips an Equip Card(s) to this card: Destroy that Equip Card(s).' });
  const to = { board: 'hostBoard', index: 1, id: gear.id };
  const axe = st('Axe of Despair', { race: 'Equip', equippedTo: to }), chain = trap('Fiendish Chain', { ...theirs, equippedTo: to });
  const before = room(board({ m: [gear] }), board({ s: [chain] }));
  const r = applyRoomRules(before, room(board({ m: [gear], s: [axe] }), board({ s: [chain] })), as(0, 'yugi'));
  assert.equal(r.hostBoard.graveyard[0].name, 'Axe of Despair');
  assert.equal(r.guestBoard.st[1].name, 'Fiendish Chain');
});

test('Destiny Board: the messages in order, a win with all four, and all go once one leaves', () => {
  const dest = trap('Destiny Board', { desc: 'x' }), msg = (l) => st(`Spirit Message "${l}"`, { desc: 'x' });
  const [e] = parseActions(dest).effects.filter((x) => x.trigger === 'phase');
  const next = (s) => withCount(step(e, 0), board({ s }), [], 0, null, {}).pick.filter.named;
  assert.equal(next([dest]), 'Spirit Message "I"');
  assert.equal(next([dest, msg('I'), msg('N')]), 'Spirit Message "A"');
  const four = [dest, msg('I'), msg('N'), msg('A')];
  const before = room(board({ s: four }), board());
  const won = applyRoomRules(before, room(board({ s: [...four, msg('L')] }), board()), as(0, 'yugi'));
  assert.equal(applyRoomRules(won, won, as(0, 'yugi')).duel.result.winner, 'yugi');
  const lost = applyRoomRules(before, room(board({ s: [dest, four[1], empty(), four[3]], graveyard: [off(four[2])] }), board()), as(0, 'kaiba'));
  assert.equal(lost.hostBoard.graveyard.length, 4);
  assert.ok(!lost.hostBoard.st.some((z) => z.exists));
  const r = applyStep({ mine: board({ s: [dest], hand: [off(msg('I'))] }), theirs: board(), step: step(e, 0), picks: [{ side: 'mine', zone: 'hand', index: 0, card: off(msg('I')) }], me: 'yugi', opponent: 'kaiba' });
  assert.equal(r.moved, 0, 'a card that is not in the hand any more');
});

test('Black Garden halves a new monster and gives the other side a Rose Token', () => {
  const garden = st('Black Garden', { race: 'Field' }), field = [empty(), empty(), empty(), empty(), empty(), garden];
  const m = off(mon('Hero', 1900)), before = room(board({ s: field, hand: [m] }), board());
  const r = applyRoomRules(before, room(board({ s: field, m: [{ ...m, exists: true }] }), board()), as(0, 'yugi'));
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 950);
  assert.equal(r.guestBoard.m1[1].name, 'Rose Token');
  assert.equal(r.guestBoard.m1[1].atk, 800);
  const again = applyRoomRules(r, r, as(0, 'yugi'));
  assert.equal(again.guestBoard.m1.filter((z) => z.exists).length, 1, 'the Token itself sets off nothing');
  const set = applyRoomRules(before, room(board({ s: field, m: [{ ...m, exists: true, set: true, defensePosition: true }] }), board()), as(0, 'yugi'));
  assert.ok(!set.guestBoard.m1[1].exists);
  const e = parseActions({ ...garden, desc: 'x' }).effects[0];
  const mine = board({ s: field, graveyard: [off(mon('Fit', 800)), off(mon('No', 900))] });
  const plant = board({ m: [{ ...r.guestBoard.m1[1] }] });
  assert.deepEqual(candidates({ mine, theirs: plant, step: withCount(step(e, 0), mine, [], 0, null, { theirs: plant }), self: at(garden, 'spelltraps', 6) }).map((o) => o.card.name), ['Fit']);
});

test('Castle of Dark Illusions and Pumpking grow with their own Standby Phases, up to 4', () => {
  const castle = mon('Castle of Dark Illusions', 920, 1930, { flippedTurn: 2, attribute: 'DARK', race: 'Fiend' }), pump = mon('Pumpking the King of Ghosts', 1800, 2000, { race: 'Zombie' });
  let r = room(board({ m: [castle, pump] }), board(), { turn: 3 });
  assert.equal(currentStats(r, 'hostBoard', 2).atk, 1800 + 200 + 100);
  for (let turn = 4; turn <= 16; turn++) {
    const turnPlayer = turn % 2 ? 'yugi' : 'kaiba';
    const draw = applyRoomRules(r, { ...r, duel: { ...r.duel, turn, turnPlayer, phase: 'draw' } }, as(0, turnPlayer));
    r = applyRoomRules(draw, { ...draw, duel: { ...draw.duel, phase: 'standby' } }, as(0, turnPlayer));
    if (turn === 5) assert.equal(currentStats(r, 'hostBoard', 2).atk, 1800 + 400 + 200);
  }
  assert.equal(currentStats(r, 'hostBoard', 2).atk, 1800 + 1000 + 500);
  const alone = applyRoomRules(r, { ...r, hostBoard: { ...r.hostBoard, m1: r.hostBoard.m1.map((c, i) => (i === 1 ? empty() : c)) } }, as(0, 'yugi'));
  assert.equal(currentStats(alone, 'hostBoard', 2).atk, 1800);
});

test('The Eye of Truth: 1000 LP in their Standby Phase with a Spell in hand', () => {
  const eye = trap('The Eye of Truth');
  const go = (hand) => { const b = room(board({ s: [eye] }), board({ hand }), { turnPlayer: 'kaiba', phase: 'draw' }); return applyRoomRules(b, { ...b, duel: { ...b.duel, phase: 'standby' } }, as(0, 'kaiba')).guestBoard.lifePoints; };
  assert.equal(go([off(st('S'))]), 9000);
  assert.equal(go([off(mon('M'))]), 8000);
});

test('Number 107 gains 1000 ATK for each effect of the opponent in the Battle Phase', () => {
  const [e] = effectsOf('Number 107: Galaxy-Eyes Tachyon Dragon');
  const n107 = mon('Number 107: Galaxy-Eyes Tachyon Dragon', 3000, 2500), foe = mon('Foe', 2000, 0, { ...theirs, gained: { atk: 700, def: 0 } });
  let mine = board({ m: [n107] }), them = board({ m: [foe] });
  for (const s of e.steps.slice(1)) {
    const picks = s.pick ? candidates({ mine, theirs: them, step: s, self: at(n107, 'monsters', 1) }) : [];
    const r = applyStep({ mine, theirs: them, step: s, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self: at(n107, 'monsters', 1) });
    mine = r.mine; them = r.theirs;
  }
  const r0 = room(mine, them, { phase: 'battle' });
  assert.equal(currentStats(r0, 'guestBoard', 1).atk, 2000);
  assert.ok(them.m1[1].negated);
  assert.equal(attacksAllowed(mine.m1[1], { turn: 3 }), 2);
  const act = (by) => applyRoomRules(r0, { ...r0, duel: { ...r0.duel, event: { by, kind: 'effect', name: 'X', steps: ['x'] } } }, as(0, by));
  assert.equal(currentStats(act('kaiba'), 'hostBoard', 1).atk, 4000);
  assert.equal(currentStats(act('yugi'), 'hostBoard', 1).atk, 3000);
});

test('End Phase: Where Arf Thou? and Super Rejuvenation', () => {
  const end = (duel, host = {}) => { const b = room(board(host), board(), duel); return applyRoomRules(b, { ...b, duel: { ...b.duel, phase: 'end' } }, as(0, 'yugi')); };
  const arf = { user: 'yugi', turn: 3, kind: 'normalSummonOr', name: 'Kuribandit', amount: 2000, source: 'Where Arf Thou?', from: 0 };
  assert.equal(end({ atEnd: [arf] }).hostBoard.lifePoints, 6000);
  const b = room(board(), board(), { atEnd: [arf] });
  const summoned = applyRoomRules(b, { ...b, duel: { ...b.duel, normalSummon: { turn: 3, by: 'yugi', name: 'Kuribandit', count: 1 } } }, as(0, 'yugi'));
  assert.equal(applyRoomRules(summoned, { ...summoned, duel: { ...summoned.duel, phase: 'end' } }, as(0, 'yugi')).hostBoard.lifePoints, 8000);
  const d1 = off(mon('D1', 1, 1, { race: 'Dragon' })), d2 = mon('D2', 1, 1, { race: 'Dragon' });
  const rej = { user: 'yugi', turn: 3, kind: 'drawDragons', source: 'Super Rejuvenation' };
  const r0 = room(board({ hand: [d1], m: [d2] }), board(), { atEnd: [rej] });
  const r1 = applyRoomRules(r0, { ...r0, hostBoard: board({ graveyard: [d1, off(d2)] }), duel: { ...r0.duel, event: { by: 'yugi', kind: 'tribute', tributes: ['D2'] } } }, as(0, 'yugi'));
  assert.deepEqual(applyRoomRules(r1, { ...r1, duel: { ...r1.duel, phase: 'end' } }, as(0, 'yugi')).hostBoard.returning, [{ draw: 2 }]);
});

test('Magical Hats: a monster hidden among 2 cards, which go when the Battle Phase ends', () => {
  const m = mon('Hidden', 2500), a = off(st('A')), b = off(trap('B'));
  const r = applyStep({ mine: board({ m: [m] }), theirs: board(), step: { do: 'magicHats' }, picks: [{ zone: 'monsters', side: 'mine', index: 1, card: m }, { zone: 'taken', side: 'mine', card: a }, { zone: 'taken', side: 'mine', card: b }], me: 'yugi', opponent: 'kaiba', turn: 4 });
  const row = r.mine.m1.filter((z) => z.exists);
  assert.deepEqual(row.map((c) => c.name).sort(), ['A', 'B', 'Hidden']);
  assert.ok(row.every((c) => c.set && c.defensePosition && /Monster/.test(c.type)));
  const before = room(r.mine, board(), { turn: 4, turnPlayer: 'kaiba', phase: 'battle' });
  const after = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'main2' } }, as(0, 'kaiba'));
  assert.deepEqual(after.hostBoard.m1.filter((z) => z.exists).map((c) => c.name), ['Hidden']);
  const settled = applyRoomRules(after, after, as(0, 'kaiba'));
  assert.deepEqual(settled.hostBoard.graveyard.map((c) => c.type).sort(), ['Spell Card', 'Trap Card'], 'they are Spells and Traps again');
});

test('Ojama Tokens: 300 damage each, by an effect or in battle', () => {
  const [e] = parseActions(trap('Ojama Trio', { desc: 'x' })).effects;
  const r = applyStep({ mine: board(), theirs: board(), step: step(e, 0), picks: [], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.equal(r.theirs.m1.filter((z) => z.exists).length, 3);
  const t = r.theirs.m1[1];
  const all = [1, 2, 3].map((index) => ({ side: 'mine', zone: 'monsters', index, card: r.theirs.m1[index] }));
  assert.equal(applyStep({ mine: r.theirs, theirs: board(), step: { do: 'move', pick: { from: ['monsters'] }, to: 'graveyard', destroy: true }, picks: all, me: 'kaiba', opponent: 'yugi', turn: 3 }).mine.lifePoints, 7100);
  assert.equal(applyStep({ mine: r.theirs, theirs: board(), step: { do: 'move', pick: { from: ['monsters'] }, to: 'graveyard', cost: true, tribute: true }, picks: all, me: 'kaiba', opponent: 'yugi', turn: 3 }).mine.lifePoints, 8000, 'Tributed, not destroyed');
  const a = mon('A', 2000), before = room(board({ m: [a] }), r.theirs, { phase: 'battle', pendingAttack: attack(a, 1, t, 1) });
  const m1 = [...r.theirs.m1]; m1[1] = empty();
  assert.equal(applyRoomRules(before, room(before.hostBoard, { ...r.theirs, m1 }, { phase: 'battle' }), as(0, 'yugi')).guestBoard.lifePoints, 7700);
});

test('A Set card is revealed, and destroyed only when it is the right kind', () => {
  for (const [name, kind, hit, miss] of [['De-Spell', 'spelltraps', st('S', { ...theirs, set: true }), trap('T', { ...theirs, set: true })], ['Reaper of the Cards', 'monsters', trap('T', { ...theirs, set: true }), st('S', { ...theirs, set: true })]]) {
    const src = name === 'De-Spell' ? st(name, { desc: 'x', race: 'Normal' }) : mon(name, 1, 1, { desc: 'x' });
    const [e] = parseActions(src).effects;
    const mine = kind === 'spelltraps' ? board({ s: [src] }) : board({ m: [src] }), them = board({ s: [hit, miss, name === 'De-Spell' ? trap('Up', theirs) : st('Up', theirs)] });
    const options = candidates({ mine, theirs: them, step: step(e, 0), self: at(src, kind, 1) });
    assert.equal(options.filter((o) => o.side === 'theirs').length, 2, `${name}: not a face-up card of the other kind`);
    const go = (i) => applyStep({ mine, theirs: them, step: step(e, 0), picks: [options.find((o) => o.side === 'theirs' && o.index === i)], me: 'yugi', opponent: 'kaiba', turn: 3, self: at(src, kind, 1) });
    assert.equal(go(1).theirs.graveyard.length, 1);
    assert.equal(go(2).theirs.graveyard.length, 0);
    assert.ok(go(2).theirs.st[2].set, 'back as it was');
  }
});

test('Stardust Spark Dragon saves a card once, from an effect or in battle', () => {
  const m = mon('M', 1000, 1000, { protectedOnce: 3 });
  const hit = (b) => applyStep({ mine: board(), theirs: b, step: { do: 'move', pick: { from: ['monsters'] }, to: 'graveyard', destroy: true }, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: m }], me: 'kaiba', opponent: 'yugi', turn: 3 });
  const once = hit(board({ m: [m] }));
  assert.ok(once.theirs.m1[1].exists);
  assert.ok(!hit(once.theirs).theirs.m1[1].exists);
  const fight = (c, turn = 3) => applyRestrictions({ targetDestroyed: true, attackerDestroyed: false, damageToDefender: 0, damageToAttacker: 0 }, mon('A', 3000), c, { attackerBoard: board(), defenderBoard: board({ m: [c] }), turn });
  assert.equal(fight(m).targetDestroyed, false);
  assert.equal(fight({ ...m, battleSavedTurn: 3 }).targetDestroyed, true);
  assert.equal(fight(m, 4).targetDestroyed, true, 'only that turn');
});

test('Lasting rules: Lord of D., Atlantean Dragoons, Wall of Revealing Light, Geartown, Light of Intervention', () => {
  const dragon = mon('Blue', 3000, 2500, { race: 'Dragon' });
  const lord = mon('Lord of D.', 1200, 1100, { desc: 'Neither player can target Dragon monsters on the field with card effects.' });
  assert.equal(canBeTargeted(dragon, { byOwner: true, board: board({ m: [dragon] }), other: board({ m: [lord] }) }), false);
  assert.equal(canBeTargeted(mon('W'), { byOwner: true, board: board(), other: board({ m: [lord] }) }), true);
  const dragoons = mon('Atlantean Dragoons', 1800, 0, { desc: 'All Level 3 or lower Sea Serpent-Type monsters you control can attack your opponent directly.' });
  const own = board({ m: [dragoons] });
  assert.ok(attacksDirectly(mon('Small', 1, 1, { race: 'Sea Serpent', level: 3 }), { own, other: board() }));
  assert.ok(!attacksDirectly(mon('Big', 1, 1, { race: 'Sea Serpent', level: 4 }), { own, other: board() }));
  assert.ok(!attacksDirectly(mon('Small', 1, 1, { race: 'Sea Serpent', level: 3 }), { own: board(), other: own }));
  const wall = trap('Wall of Revealing Light', { ...theirs, paidLp: 2000, desc: 'Activate by paying any multiple of 1000 Life Points. Monsters your opponent controls cannot attack if their ATK is less than or equal to the amount you paid.' });
  const problems = (atk) => attackProblems({ attacker: mon('A', atk), attackerIndex: 1, target: null, mine: board(), theirs: board({ s: [wall] }), turn: 3, duel: { turn: 3 } }).length;
  assert.deepEqual([problems(2000), problems(2001)], [1, 0]);
  const town = st('Geartown', { race: 'Field', desc: 'Both players can Normal Summon "Ancient Gear" monsters for 1 less Tribute.' });
  const r = room(board({ s: [empty(), empty(), empty(), empty(), empty(), town] }), board());
  assert.deepEqual([fewerTributes(r, mon('Ancient Gear Golem', 3000)), fewerTributes(r, mon('Blue'))], [1, 0]);
  assert.ok(setsFaceUp(room(board({ s: [trap('Light of Intervention', { desc: 'While this card is on the field, Monster Cards cannot be Set or flipped face-down. If a Monster Card would be Set, it must be Normal Summoned in face-up Defense Position.' })] }), board())));
});

test('The Monarchs Erupt spares Tribute Summoned monsters', () => {
  const erupt = trap('The Monarchs Erupt', { desc: 'x' }), a = mon('A'), t = mon('T', 1, 1, { tributeSummoned: true });
  const r = applyLocks(room(board({ s: [erupt], m: [a, t] }), board({ m: [mon('F', 1, 1, theirs)] })));
  assert.deepEqual([!!r.hostBoard.m1[1].negated, !!r.hostBoard.m1[2].negated, !!r.guestBoard.m1[1].negated], [true, false, true]);
  const inHand = off(erupt);
  const stopped = (b) => lockProblems(room(board({ hand: [inHand], ...b }), board()), 'yugi', { kind: 'activate', card: inHand }).some((x) => /Erupt/.test(x));
  assert.ok(stopped({ m: [t] }));
  assert.ok(!stopped({ m: [t], extraDeckCount: 0 }));
});

test('ATK of the card\'s own kind: Skull Servants, Overdragon, 7 Completed, Gagaga Cowboy, Nitro Warrior, Double or Nothing!', () => {
  const king = mon('King of the Skull Servants', -1, 0);
  assert.equal(currentStats(room(board({ m: [king], graveyard: [off(mon('Skull Servant')), off(mon('Skull Servant')), off(mon('Other'))] }), board()), 'hostBoard', 1).atk, 2000);
  const over = mon('Chimeratech Overdragon', -1, -1, { materialsUsed: [1, 2, 3, 4].map((id) => ({ id })), desc: "Each turn, this card can attack your opponent's monsters a number of times equal to the number of Fusion Materials used for its Fusion Summon." });
  assert.equal(currentStats(room(board({ m: [over] }), board()), 'hostBoard', 1).atk, 3200);
  assert.equal(attacksAllowed(over, { turn: 3 }), 4);
  assert.ok(attackProblems({ attacker: over, attackerIndex: 1, target: null, mine: board({ m: [over] }), theirs: board(), turn: 3, duel: { turn: 3, attacks: [1] } }).length);
  const mach = mon('M', 1000, 1000, { race: 'Machine' }), seven = (statChoice) => st('7 Completed', { race: 'Equip', desc: 'x', statChoice, equippedTo: { board: 'hostBoard', index: 1, id: mach.id } });
  const eq = (c) => { const s = currentStats(room(board({ m: [mach], s: [seven(c)] }), board()), 'hostBoard', 1); return [s.atk, s.def]; };
  assert.deepEqual([eq('atk'), eq('def')], [[1700, 1000], [1000, 1700]]);
  const fight = (a) => { const s = battleStats(room(board({ m: [a] }), board({ m: [mon('F', 2000, 0, theirs)] }), { phase: 'battle' }), { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 }); return [s.attacker.atk, s.target.atk]; };
  assert.deepEqual(fight(mon('Gagaga Cowboy', 1500, 2400, { cowboyTurn: 3 })), [2500, 1500]);
  assert.deepEqual(fight(mon('Gagaga Cowboy', 1500, 2400, { cowboyTurn: 2 })), [1500, 2000]);
  assert.deepEqual(fight(mon('X', 1500, 0, { doubleAttackTurn: 3 })), [3000, 2000]);
  const nitro = mon('Nitro Warrior', 2800, 1800), spell = off(st('Dark Hole', { race: 'Normal' }));
  const before = room(board({ m: [nitro], hand: [spell] }), board({ m: [mon('F', 2000, 0, theirs)] }));
  const r = applyRoomRules(before, { ...before, hostBoard: board({ m: [nitro], s: [{ ...spell, exists: true }] }) }, as(0, 'yugi'));
  assert.deepEqual(fight(r.hostBoard.m1[1]), [3800, 2000]);
});

test('Number C107: its extra attacks are on monsters only', () => {
  const e = effectsOf('Number C107: Neo Galaxy-Eyes Tachyon Dragon', { type: 'XYZ Monster' })[1];
  const c = mon('Number C107: Neo Galaxy-Eyes Tachyon Dragon', 4500), mine = board({ m: [c] });
  const r = applyStep({ mine, theirs: board(), step: withCount(step(e, 1), mine, [], 2), picks: [{ side: 'mine', zone: 'monsters', index: 1, card: c }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.equal(attacksAllowed(r.mine.m1[1], { turn: 3 }), 3);
  const p = (target, attacks) => attackProblems({ attacker: r.mine.m1[1], attackerIndex: 1, target, mine: r.mine, theirs: board(), turn: 3, duel: { turn: 3, attacks } }).length;
  assert.deepEqual([p(null, []), p(null, [1]), p(mon('F', 1, 1, theirs), [1])], [0, 1, 0]);
});

test('Triggers: Marshmallon face-down, the Artifacts, Armory Arm, Galaxy Knight', () => {
  const marsh = mon('Marshmallon', 300, 500, { ...theirs, set: true, defensePosition: true, desc: 'x' }), a = mon('A', 2000);
  const before = room(board({ m: [a] }), board({ m: [marsh] }), { phase: 'battle', pendingAttack: attack(a, 1, marsh, 1) });
  const after = (set) => room(before.hostBoard, board({ m: [{ ...marsh, set: false }] }), { phase: 'battle' });
  const found = (b, x, me, brd) => findTriggers(b, x, { me, board: brd }).map((t) => t.card.name);
  assert.deepEqual(found(before, after(), 'kaiba', 'guestBoard'), ['Marshmallon']);
  const up = { ...before, guestBoard: board({ m: [{ ...marsh, set: false }] }) };
  assert.deepEqual(found(up, after(), 'kaiba', 'guestBoard'), []);

  const scythe = mon('Artifact Scythe', 2200, 900, { set: true, desc: 'x' });
  const s0 = (turnPlayer) => room(board({ s: [scythe] }), board(), { turnPlayer });
  const s1 = (turnPlayer) => room(board({ graveyard: [{ ...off(scythe), set: false, destroyedTurn: 3 }] }), board(), { turnPlayer });
  assert.deepEqual(found(s0('kaiba'), s1('kaiba'), 'yugi', 'hostBoard'), ['Artifact Scythe']);
  assert.deepEqual(found(s0('yugi'), s1('yugi'), 'yugi', 'hostBoard'), []);

  const foe = mon('Foe', 1000, 1000, theirs), arm = mon('Armory Arm', 1800, 1200, { desc: 'x', equippedTo: { board: 'hostBoard', index: 1, id: a.id } });
  const k0 = room(board({ m: [a], s: [arm] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: attack(a, 1, foe, 1) });
  const k1 = room(k0.hostBoard, board({ graveyard: [off(foe)] }), { phase: 'battle' });
  const [t] = findTriggers(k0, k1, { me: 'yugi', board: 'hostBoard' });
  assert.equal(t.card.name, 'Armory Arm');
  assert.equal(candidates({ mine: k1.hostBoard, theirs: k1.guestBoard, step: step(t.effect, 0), self: t.self })[0].card.name, 'Foe');

  const knight = off(mon('Galaxy Knight', 2800, 2600, { level: 8, desc: 'x' })), tribute = mon('T');
  const g = (m, extra = {}) => findTriggers(room(board({ hand: [knight], m }), board()), room(board({ m: [{ ...knight, exists: true, ...extra }], graveyard: m.map(off) }), board()), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Galaxy Knight').length;
  assert.deepEqual([g([]), g([tribute, mon('U')], { tributeSummoned: true })], [1, 0]);
});

test('Smaller checks: Traptrix, Dragonecro, Steam the Cloak, Ryu Senshi, Kizan, Power Tool Dragon', () => {
  const trix = mon('Traptrix Myrmeleo', 1600, 1200, { desc: 'This card is unaffected by the effects of "Hole" Normal Trap Cards.' });
  const by = (name, race = 'Normal') => isUnaffected(trix, { by: trap(name, { race }), own: board({ m: [trix] }), other: board() });
  assert.deepEqual([by('Bottomless Trap Hole'), by('Mirror Force')], [true, false]);
  const necro = mon('Dragonecro Nethersoul Dragon', 3000, 0, { desc: 'Must first be Fusion Summoned. Monsters cannot be destroyed by battle with this card.' }), foe = mon('F', 1000, 0, theirs);
  assert.equal(applyRestrictions({ targetDestroyed: true, attackerDestroyed: false, damageToDefender: 2000, damageToAttacker: 0 }, necro, foe, { attackerBoard: board({ m: [necro] }), defenderBoard: board({ m: [foe] }), turn: 3 }).targetDestroyed, false);
  const steam = mon('Blackwing - Steam the Cloak', 800, 1200, { steamCloak: true }), level = (c) => c.level;
  assert.equal(otherMaterialProblems([steam, mon('Blackwing - Bora')], level).length, 0);
  assert.equal(otherMaterialProblems([steam, mon('Other')], level).length, 1);
  assert.deepEqual(targetShieldOf(mon('Ryu Senshi', 1, 1, { desc: 'Negate the effects of any Spell Card that targets this card and destroy it.' })), { spell: true, trap: false, opponentOnly: false, destroy: true });
  const kizan = mon('Legendary Six Samurai - Kizan', 1800, 500, { desc: 'If you control a "Six Samurai" monster with a different name, you can Special Summon this card (from your hand).' });
  const e = parseActions(kizan).effects.find((x) => x.from.includes('hand'));
  assert.equal(boardNeedsProblem(e, board({ m: [mon('Legendary Six Samurai - Enishi')] }), board(), kizan), null);
  assert.ok(boardNeedsProblem(e, board({ m: [{ ...kizan, id: 'copy' }] }), board(), kizan));
  const tool = mon('Power Tool Dragon', 2300, 2500, { ...theirs, desc: 'If this card would be destroyed while equipped with an Equip Spell Card(s), you can send 1 of those cards to the Graveyard instead.' });
  const axe = st('Axe', { ...theirs, race: 'Equip', equippedTo: { board: 'guestBoard', index: 1, id: tool.id } });
  const hit = (s) => applyStep({ mine: board(), theirs: board({ m: [tool], s }), step: { do: 'move', pick: { from: ['monsters'] }, to: 'graveyard', destroy: true }, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: tool }], me: 'yugi', opponent: 'kaiba', turn: 3 }).theirs;
  // Which Equip Spell goes is its controller's choice (saving.test.js).
  assert.deepEqual([!!hit([axe]).m1[1].saving, hit([axe]).graveyard.length, !!hit([]).m1[1].exists], [true, 0, false]);
});

test('Steps: Exchange, Demise of the Land, the Crystal Beasts, Dragonecro\'s Token, Wedge Counters', () => {
  const take = off(mon('Theirs', 1, 1, theirs));
  const [x] = parseActions(st('Exchange', { race: 'Normal', desc: 'x' })).effects;
  const mine = board(), them = board({ hand: [take] });
  const r = applyStep({ mine, theirs: them, step: step(x, 0), picks: [{ side: 'theirs', zone: 'hand', index: 0, card: take }], me: 'yugi', opponent: 'kaiba' });
  const kept = applyRoomRules(room(mine, them), room(r.mine, r.theirs), as(0, 'yugi'));
  assert.equal(kept.hostBoard.hand[0].name, 'Theirs');
  const used = applyRoomRules(kept, { ...kept, hostBoard: { ...kept.hostBoard, hand: [], graveyard: [kept.hostBoard.hand[0]] } }, as(0, 'yugi'));
  assert.equal(used.guestBoard.graveyard[0].name, 'Theirs', "to its owner's graveyard");

  const old = st('Old', { race: 'Field' }), field = off(st('New', { race: 'Field' }));
  const f = applyStep({ mine: board({ s: [empty(), empty(), empty(), empty(), empty(), old] }), theirs: board(), step: { do: 'fieldSpell' }, picks: [{ zone: 'taken', side: 'mine', card: field }], me: 'yugi', opponent: 'kaiba' });
  assert.deepEqual([f.mine.st[6].name, f.mine.graveyard[0].name], ['New', 'Old']);

  const ruby = off(mon('Crystal Beast Ruby Carbuncle'));
  const c = applyStep({ mine: board({ graveyard: [ruby] }), theirs: board(), step: { do: 'placeSpell', crystal: true }, picks: [{ zone: 'graveyard', side: 'mine', index: 0, card: ruby }], me: 'yugi', opponent: 'kaiba' });
  assert.ok(c.mine.st[1].exists && !c.mine.st[1].set && !c.mine.graveyard.length);

  const token = parseActions(mon('Dragonecro Nethersoul Dragon', 1, 1, { desc: 'x' })).effects.find((e) => e.trigger === 'battled').steps[1];
  assert.deepEqual((({ level, atk }) => [level, atk])(withCount(token, board(), [{ card: mon('F', 1900, 1, { level: 6 }) }]).token), [6, 1900]);

  const wedge = mon('W', 2000, 1500, { ...theirs, counters: 1 }), e = effectsOf('Blackwing Armor Master').find((x2) => x2.steps.some((s) => s.do === 'clearCounters'));
  let m2 = board(), t2 = board({ m: [wedge, mon('Free', 1000, 1000, theirs)] });
  for (const s of e.steps) { const o = applyStep({ mine: m2, theirs: t2, step: s, picks: candidates({ mine: m2, theirs: t2, step: s }), me: 'yugi', opponent: 'kaiba', turn: 3 }); m2 = o.mine; t2 = o.theirs; }
  assert.deepEqual([currentStats(room(m2, t2), 'guestBoard', 1).atk, t2.m1[1].counters, currentStats(room(m2, t2), 'guestBoard', 2).atk], [0, 0, 1000]);
});

test('The server: Nobleman of Extermination and Artifact Durendal', () => {
  const deck = (names) => ({ mainDeck: names.map((name) => off(trap(name))), extraDeck: [] });
  const noble = st('Nobleman of Extermination', { race: 'Normal' }), force = trap('Mirror Force', { ...theirs, set: true });
  const r = room(board({ s: [noble] }), board({ s: [force] })), mine = deck(['Mirror Force', 'X']), them = deck(['Y', 'Mirror Force', 'Mirror Force']);
  applySpecial({ room: r, mine, theirs: them, username: 'yugi', request: { name: noble.name, id: noble.id, choice: { board: 'theirs', index: 1 } } });
  assert.deepEqual([mine.mainDeck.length, them.mainDeck.length, r.hostBoard.banishedZone.length, r.guestBoard.banishedZone.length], [1, 1, 1, 3]);
  const dur = mon('Artifact Durendal', 2400, 2100, { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [off(mon('Mat')), off(mon('Mat2'))] });
  const q = room(board({ m: [dur], hand: [off(mon('H1')), off(mon('H2'))] }), board({ hand: [off(mon('K1', 1, 1, theirs))] })), a = deck(['A', 'B', 'C']), b = deck(['D']);
  applySpecial({ room: q, mine: a, theirs: b, username: 'yugi', request: { name: dur.name, id: dur.id } });
  assert.deepEqual([q.hostBoard.hand.length, q.guestBoard.hand.length, a.mainDeck.length, b.mainDeck.length, q.hostBoard.m1[1].xyzMaterials.length], [2, 1, 3, 1, 1]);
});

test('Necroface: the top 5 cards of your Deck banished', () => {
  const cards = Array.from({ length: 6 }, (_, i) => off(mon(`C${i}`)));
  const { stored, room: r } = applyDeckRequest({ room: room(board(), board()), stored: { startedAt: 1, mainDeck: cards, extraDeck: [] }, username: 'yugi', request: { op: 'mill', count: 5, banish: true }, loadDeck: () => null });
  assert.deepEqual([stored.mainDeck.length, r.hostBoard.banishedZone.length, r.hostBoard.graveyard.length], [1, 5, 0]);
  const triggers = parseActions(mon('Necroface', 1200, 1800, { desc: 'x' })).effects.map((e) => e.trigger);
  assert.deepEqual(triggers, ['summoned', 'banished']);
});

test('A lock for a later turn is kept until that turn is over', () => {
  const locks = [{ by: 'yugi', turn: 4, kind: 'noSpellTrap', both: true, source: 'Cold Wave' }];
  let r = room(board(), board(), { locks });
  for (const [turn, turnPlayer, n] of [[3, 'yugi', 1], [4, 'kaiba', 1], [5, 'yugi', 0]]) {
    r = applyRoomRules(r, { ...r, duel: { ...r.duel, turn, turnPlayer } }, { writer: turnPlayer });
    assert.equal((r.duel.locks || []).length, n, `turn ${turn}`);
  }
});

test('Copies of a card share an id: the rules still see the right one', () => {
  const ride = [{ by: 'kaiba', turn: 3, kind: 'sharedRide', source: 'Shared Ride' }];
  const k = off(mon('Kuriboh', 300, 200, { id: 'same' })), chain = st('Chain Energy');
  const before = room(board({ m: [{ ...k, exists: true }], graveyard: [k] }), board({ hand: [k] }), { locks: ride });
  assert.deepEqual(applyRoomRules(before, room(board({ m: [{ ...k, exists: true }], hand: [k] }), before.guestBoard, { locks: ride }), as(0, 'yugi')).guestBoard.returning, [{ draw: 1 }]);
  const c0 = room(board({ s: [chain], m: [{ ...k, exists: true }], hand: [k] }), board());
  assert.equal(applyRoomRules(c0, room(board({ s: [chain], m: [{ ...k, exists: true }, { ...k, exists: true }] }), board()), as(0, 'yugi')).hostBoard.lifePoints, 7500);
  const foe = { ...k, user: 'kaiba', exists: true }, big = mon('Ten', 4000, 0, { level: 10 }), mound = st('Mound of the Bound Creator');
  const b0 = room(board({ m: [big], s: [mound] }), board({ m: [foe, foe] }), { phase: 'battle', pendingAttack: attack(big, 1, foe, 1) });
  assert.equal(applyRoomRules(b0, room(b0.hostBoard, board({ m: [empty(), foe], graveyard: [off(foe)] }), { phase: 'battle' }), as(0, 'yugi')).guestBoard.lifePoints, 7000);
  const p = st('Prohibition', { declared: { name: 'Kuriboh' } });
  assert.ok(lockProblems(room(board({ s: [p] }), board({ m: [foe], hand: [k] })), 'kaiba', { kind: 'normal', card: k }).some((x) => /Prohibition/.test(x)));
});
