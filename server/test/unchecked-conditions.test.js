// Conditions that were never checked (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, candidates, withCount, ownNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { summonProblems, tributeBlock, materialBlock } from '../shared/restrictions.js';
import { ritualProblems, ritualRequirement } from '../shared/rituals.js';
import { applyTurnRecord, lockProblems } from '../shared/turn-locks.js';
import { applyRoomRules } from '../src/rules.js';
import { runEffect } from '../scripts/bot-brain.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const gone = (c, more = {}) => { const { exists, ...rest } = c; return { ...rest, exists: false, ...more }; };
const offered = (was, now, name) => { const at = { me: 'yugi', board: 'hostBoard' }; return [...new Set([...findTriggers(was, now, at), ...findMoments(was, now, at)].filter((t) => t.card.name === name).map((t) => t.effect.text))]; };
const foe = () => card('Blue-Eyes White Dragon', { uid: 'f', user: 'kaiba' });
const up = (name, more) => card(name, { exists: true, ...more });
const needs = (c, mine, duel) => ownNeedsProblem(parseActions(c).effects.find((e) => e.ownNeeds), mine, c, { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...duel }, board());

test('Gishki Shadow and Gishki Vision are the whole Tribute for a WATER Ritual Monster', { skip }, () => {
  const spell = card('Gishki Aquamirror'), evigishki = card('Evigishki Mind Augus');
  const need = { ...ritualRequirement(spell, evigishki) };
  for (const name of ['Gishki Shadow', 'Gishki Vision']) {
    assert.deepEqual(ritualProblems([card(name)], need), [], name);
    assert.equal(ritualProblems([card(name)], { ...need, attribute: 'DARK' }).length, 1, `${name}, not WATER`);
  }
  assert.equal(ritualProblems([card('Kuriboh')], need).length, 1);
});

test('Steelswarm Cell: Tributed only for a "Steelswarm" Tribute Summon, never a Synchro Material', { skip }, () => {
  const c = up('Steelswarm Cell');
  assert.equal(tributeBlock(c, 'summon', card('Steelswarm Caucastag')), null);
  assert.ok(tributeBlock(c, 'summon', card('Summoned Skull')));
  assert.ok(tributeBlock(c, 'effect'));
  assert.ok(materialBlock(c, 'synchro', card('Stardust Dragon')));
});

test('Ultimate Ancient Gear Golem revives Ancient Gear Golem, ignoring its Summoning conditions', { skip }, () => {
  const go = (by) => summonProblems(card('Ancient Gear Golem'), { how: 'special', from: 'graveyard', by, boards: [board(), board()], duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1' }, username: 'yugi' }).length;
  assert.equal(go('Ultimate Ancient Gear Golem'), 0);
  assert.ok(go('Monster Reborn') > 0);
});

test('Illusory Snatcher becomes like the Tribute Summoned monster', { skip }, async () => {
  const c = card('Illusory Snatcher', { uid: 'i' }), big = up('Frostosaurus', { uid: 'b', tributeSummoned: true, summonedTurn: 3, tributes: [{ name: 'Kuriboh' }] }), lamb = up('Kuriboh', { uid: 'k' });
  const was = room(board({ hand: [c, gone(big)], m1: row(lamb) })), now = room(board({ hand: [c], m1: row(null, big), graveyard: [gone(lamb)] }));
  const t = findTriggers(was, now, { me: 'yugi', board: 'hostBoard' }).find((x) => x.card.name === c.name);
  assert.ok(t, 'offered');
  const out = await runEffect({ card: c, effect: t.effect, mine: now.hostBoard, theirs: board(), self: t.self, me: 'yugi', opponent: 'kaiba', io: { turnPlayer: 'yugi' }, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
  const it = out.mine.m1.find((x) => x && x.exists && x.name === c.name);
  assert.deepEqual([it.kindNow, it.levelNow], [{ race: big.race, attribute: big.attribute }, big.level]);
});

test('Summon Breaker: on the turn player\'s third Summon in Main Phase 1', { skip }, () => {
  const spell = up('Summon Breaker', { uid: 's' });
  const go = (from, phase = 'main1') => {
    const was = room(board({ st: row(spell) }), board(), { phase, did: { turn: 3, yugi: { specials: [], activated: [], times: from } } });
    const now = applyTurnRecord(was, { ...was, hostBoard: board({ st: row(spell), m1: row(up('Kuriboh', { uid: 'k', summonedTurn: 3 })) }) });
    assert.equal(now.duel.did.yugi.times, from + 1);
    return offered(was, now, spell.name).length;
  };
  assert.deepEqual([go(0), go(1), go(2), go(3), go(2, 'main2')], [0, 0, 1, 0, 0]);
});

test('"At the start of Main Phase 1": nothing else can have happened in it', { skip }, () => {
  for (const name of ['Soundproofed', 'Cold Wave', 'Pot of Dichotomy', 'Bujin Regalia - The Mirror', 'Calming Magic']) {
    const c = card(name, { uid: 'c' }), other = up('Kuriboh', { uid: 'k', summonedTurn: 3 });
    const was = room(board({ hand: [c] })), after = (now) => applyTurnRecord(was, room(now)).duel;
    assert.equal(needs(c, was.hostBoard, was.duel), null, `${name}, at the start`);
    assert.match(needs(c, was.hostBoard, after(board({ hand: [c], m1: row(other) }))) || '', /start of Main Phase 1/, name);
    assert.equal(needs(c, was.hostBoard, after(board({ st: row({ ...c, exists: true }) }))), null, `${name}, only itself`);
  }
});

test('Harpie Lady Phoenix Formation stops Special Summons from the Main Deck and Extra Deck only', { skip }, () => {
  const c = card('Harpie Lady Phoenix Formation', { uid: 'p' });
  const was = room(board({ hand: [c] })), now = applyTurnRecord(was, room(board({ st: row({ ...c, exists: true }) })));
  const go = (from, name = 'Kuriboh') => summonProblems(card(name), { how: 'special', from, boards: [now.hostBoard, board()], duel: now.duel, username: 'yugi' }).length;
  assert.deepEqual([go('hand'), go('graveyard')], [0, 0]);
  assert.ok(go('deck') && go('extraDeck', 'Stardust Dragon'));
  const summoned = (source) => { const k = card('Kuriboh', { uid: 'k' }), a = room(board({ hand: [c], ...(source ? { [source]: [c, k].slice(source === 'hand' ? 0 : 1) } : {}) })); return lockProblems(applyTurnRecord(a, room(board({ hand: [c], m1: row({ ...k, exists: true, specialSummoned: true, summonedTurn: 3 }) }))), 'yugi', { kind: 'activate', card: c }).length; };
  assert.deepEqual([summoned('graveyard'), summoned('hand')], [0, 0]);
  assert.ok(summoned(null), 'from the Deck');
});

test('Hero Spirit: no battle damage from the chosen monster, all turn', { skip }, () => {
  const a = up('Blue-Eyes White Dragon', { uid: 'a', user: 'kaiba' }), b = up('Summoned Skull', { uid: 'b', user: 'kaiba' });
  const hit = (m) => {
    const pa = { by: 'kaiba', attackerIndex: m === a ? 1 : 2, attackerId: m.id, attackerUid: m.uid, attackerName: m.name, targetId: null, targetIndex: null };
    const was = room(board(), board({ m1: row(a, b) }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: pa, locks: [{ by: 'yugi', turn: 3, kind: 'battleZeroFrom', source: 'Hero Spirit', id: a.id }] });
    const out = applyRoomRules(was, { ...was, hostBoard: board({ lifePoints: 5000 }), duel: { ...was.duel, pendingAttack: null } }, { writer: 'kaiba' });
    return [out.hostBoard.lifePoints, (out.duel.locks || []).some((l) => l.kind === 'battleZeroFrom')];
  };
  assert.deepEqual(hit(a), [8000, true]);
  assert.deepEqual(hit(b), [5000, true]);
});

test('Phantom Dragonray Bronto: 2300 ATK and Defense Position only as an Effect Monster', { skip }, () => {
  const go = (geminiActive) => {
    const c = up('Phantom Dragonray Bronto', { uid: 'g', ...(geminiActive ? { geminiActive } : {}) });
    const attacks = [1];
    const was = room(board({ m1: row(c) }), board(), { phase: 'battle', attacks });
    return !!applyRoomRules(was, { ...was, duel: { ...was.duel, phase: 'main2' } }, { writer: 'yugi' }).hostBoard.m1[1].defensePosition;
  };
  assert.deepEqual([go(true), go(false)], [true, false]);
});

test('X-Saber Pashuul costs LP only in Defense Position; Blue Flame Swordsman needs 600 ATK', { skip }, () => {
  assert.ok(needs(up('X-Saber Pashuul'), board(), {}));
  assert.equal(needs(up('X-Saber Pashuul', { defensePosition: true }), board(), {}), null);
  assert.equal(needs(up('Blue Flame Swordsman'), board(), {}), null);
  assert.ok(needs(up('Blue Flame Swordsman', { gained: { atk: -1500, def: 0 } }), board(), {}));
});

test('Meklord Emperor Skiel pays with an equipped monster, not an Equip Spell', { skip }, () => {
  const c = up('Meklord Emperor Skiel', { uid: 'q' }), to = { board: 'hostBoard', index: 1, id: c.id, uid: 'q' };
  const mine = board({ m1: row(c), st: row(up('Axe of Despair', { uid: 'x', equippedTo: to }), up('Stardust Dragon', { uid: 'y', equipMonster: true, equippedTo: to })) });
  const self = { side: 'mine', zone: 'monsters', index: 1, id: c.id, uid: 'q', card: c };
  const effect = parseActions(c).effects.find((e) => e.steps.some((s) => s.do === 'attackDirect'));
  assert.deepEqual(candidates({ mine, theirs: board(), step: withCount(effect.steps[0], mine, [], 0, null, { theirs: board(), self, turn: 3 }), self }).map((p) => p.card.name), ['Stardust Dragon']);
});

test('no stray effects: Guard Mines\' damage and Dark Nephthys\' revival never stand alone', { skip }, () => {
  assert.deepEqual(parseActions(card('Guard Mines')).effects, []);
  assert.ok(!parseActions(card('Dark Nephthys')).effects.some((e) => (e.from || []).includes('graveyard')));
});
