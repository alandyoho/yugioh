// Effects that were never offered or carried out (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, candidates, withCount, applyStep } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { topLockProblems } from '../shared/top-rules.js';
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
// An attack between a card and the opponent's Blue-Eyes finished (after: where the card is then).
const fought = (c, after, { mine = false } = {}) => {
  const f = foe(), a = mine ? [c, f] : [f, c];
  const pa = { by: mine ? 'yugi' : 'kaiba', attackerIndex: 1, attackerId: a[0].id, attackerUid: a[0].uid, attackerName: a[0].name, targetIndex: 1, targetId: a[1].id, targetUid: a[1].uid, targetName: a[1].name };
  const duel = { phase: 'battle', turnPlayer: pa.by };
  return [room(board({ m1: row(c) }), board({ m1: row(f) }), { ...duel, pendingAttack: pa }), room(after, board({ m1: row(f) }), { ...duel, pendingAttack: null })];
};

test('a monster returned to the Deck still leaves the field', { skip }, () => {
  for (const name of ['Blackwing - Steam the Cloak', 'Reborn Tengu', 'Fortune Lady Light']) {
    const c = card(name, { uid: 'a' }), go = (slot, now) => offered(room(board({ m1: row(slot) }), board(), { turnPlayer: 'kaiba' }), room(now, board(), { turnPlayer: 'kaiba' }), name).length;
    assert.equal(go(c, board({ deckCount: 21 })), 1, name);
    assert.equal(go({ ...c, set: true }, board({ deckCount: 21 })), 0, `${name}, face-down`);
    assert.equal(go(c, board({ deckCount: 21, m1: row(c) })), 0, `${name}, still there`);
  }
  const t = card('Bujintei Tsukuyomi', { uid: 't', xyzMaterials: [card('Kuriboh')] });
  const go = (turnPlayer) => offered(room(board({ m1: row(t) }), board(), { turnPlayer }), room(board({ extraDeckCount: 1 }), board(), { turnPlayer }), t.name).length;
  assert.deepEqual([go('kaiba'), go('yugi')], [1, 0]);
});

test('attacked while Set: the attack flips it face-up, so its effect is offered', { skip }, () => {
  for (const name of ['Blackwing - Steam the Cloak', 'Reborn Tengu', 'Poison Draw Frog', 'Giant Kozaky']) {
    const c = card(name, { uid: 'a', set: true, defensePosition: true });
    const [was, now] = fought(c, board({ graveyard: [gone(c, { set: false })] }));
    assert.equal(offered(was, now, name).length, 1, name);
  }
});

test('Flip Summons count as a change to Attack Position, and as a Flip Summon of your own', { skip }, () => {
  for (const name of ['Crass Clown', 'Grave Ohja']) {
    const c = card(name, { uid: 'a', set: true, defensePosition: true });
    assert.equal(offered(room(board({ m1: row(c) })), room(board({ m1: row({ ...c, set: false, defensePosition: false, flippedTurn: 3, flipSummoned: 3 }) })), name).length, 1, name);
  }
  const c = card('Crass Clown', { uid: 'a', defensePosition: true });
  assert.equal(offered(room(board({ m1: row(c) })), room(board({ m1: row({ ...c, defensePosition: false }) })), c.name).length, 1);
});

test('after a direct attack too', { skip }, () => {
  for (const name of ['Ancient Gear Engineer', 'Red Dragon Archfiend/Assault Mode', 'Phoenixian Cluster Amaryllis']) {
    const c = card(name, { uid: 'a' }), duel = { phase: 'battle' };
    const pa = { by: 'yugi', attackerIndex: 1, attackerId: c.id, attackerUid: 'a', attackerName: name, targetId: null, targetIndex: null };
    assert.equal(offered(room(board({ m1: row(c) }), board(), { ...duel, pendingAttack: pa }), room(board({ m1: row(c) }), board({ lifePoints: 5000 }), { ...duel, pendingAttack: null }), name).length, 1, name);
    assert.equal(offered(room(board({ m1: row(c) }), board(), duel), room(board({ m1: row(c) }), board(), { ...duel, pendingAttack: pa }), name).length, 0, `${name}, only declared`);
  }
});

test('Legendary Jujitsu Master, destroyed in Defense Position', { skip }, () => {
  const go = (defensePosition) => { const c = card('Legendary Jujitsu Master', { uid: 'a', defensePosition }); return offered(...fought(c, board({ graveyard: [gone(c)] })), c.name).length; };
  assert.deepEqual([go(true), go(false)], [1, 0]);
});

test('the Dark World monsters do more when an opponent discards them', { skip }, async () => {
  for (const [name, more] of [['Broww, Huntsman of Dark World', (e) => e.steps[0].n === 2], ['Lucent, Netherlord of Dark World', (e) => e.steps.length === 2], ['Sillva, Warlord of Dark World', (e) => e.steps.some((s) => s.do === 'theirStep')]]) {
    const c = card(name, { uid: 'd' });
    const go = (turnPlayer) => findTriggers(room(board({ hand: [c] }), board(), { turnPlayer }), room(board({ graveyard: [gone(c)] }), board(), { turnPlayer }), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect);
    assert.deepEqual(go('kaiba').map(more), [true], name);
    assert.deepEqual(go('yugi').map(more), [false], name);
  }
});

test('Reign-Beaux destroys only when its own effect Summoned it', { skip }, async () => {
  const c = card('Reign-Beaux, Overlord of Dark World', { uid: 'r' }), grave = gone(c);
  const effect = parseActions(c).effects.find((e) => e.trigger === 'graveyard');
  const was = board({ graveyard: [grave] });
  const out = await runEffect({ card: grave, effect, mine: was, theirs: board(), self: { side: 'mine', zone: 'graveyard', index: 0, id: c.id, uid: 'r', card: grave }, me: 'yugi', opponent: 'kaiba', io: { turnPlayer: 'yugi' }, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
  const count = (now) => findTriggers(room(was), room(now), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === c.name && t.effect.trigger === 'summoned').length;
  assert.ok(count(out.mine) >= 1);
  assert.equal(count(board({ m1: row({ ...c, specialSummoned: true, summonedTurn: 3 }) })), 0);
});

test('Fire King Avatar Barong searches in the next Standby Phase, after an effect destroyed it', { skip }, () => {
  const go = (more, turn = 3) => { const c = gone(card('Fire King Avatar Barong', { uid: 'b', ...more })); return offered(room(board({ graveyard: [c] }), board(), { phase: 'draw', turn }), room(board({ graveyard: [c] }), board(), { phase: 'standby', turn }), c.name).length; };
  assert.deepEqual([go({ destroyedTurn: 2 }), go({}), go({ destroyedTurn: 1 }), go({ destroyedTurn: 2, killedBy: { id: 1, turn: 2 } })], [1, 0, 0, 0]);
});

test('Resonant Destruction waits for a "Resonator" used as Synchro Material', { skip }, () => {
  const spell = card('Resonant Destruction', { uid: 's' });
  const go = (name, more) => { const c = card(name, { uid: 'm' }); return offered(room(board({ m1: row(c), st: row(spell) })), room(board({ st: row(spell), graveyard: [gone(c, more)] })), spell.name).length; };
  assert.deepEqual([go('Dark Resonator', { usedAsMaterial: 'synchro' }), go('Dark Resonator', {}), go('Krebons', { usedAsMaterial: 'synchro' })], [1, 0, 0]);
});

test('Ring of Destruction: only monsters with ATK up to the opponent\'s LP', { skip }, () => {
  const theirs = (lifePoints) => board({ lifePoints, m1: row(card('Blue-Eyes White Dragon', { uid: 'x', user: 'kaiba' }), card('Kuriboh', { uid: 'y', user: 'kaiba' })) });
  const go = (lp) => candidates({ mine: board(), theirs: theirs(lp), step: withCount(parseActions(card('Ring of Destruction')).effects[0].steps[0], board(), [], 0, null, { theirs: theirs(lp), self: null, turn: 3 }), self: null }).map((p) => p.card.name);
  assert.deepEqual(go(3000), ['Blue-Eyes White Dragon', 'Kuriboh']);
  assert.deepEqual(go(2900), ['Kuriboh']);
});

test('the Fortune Ladies stop at Level 12', { skip }, () => {
  const c = card('Fortune Lady Wind', { uid: 'w' }), step = parseActions(c).effects[0].steps[0];
  const go = (levelNow) => { const own = { ...c, exists: true, levelNow }, self = { side: 'mine', zone: 'monsters', index: 1, id: c.id, uid: 'w', card: own }; const r = applyStep({ mine: board({ m1: row(own) }), theirs: board(), step, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: own }], me: 'yugi', opponent: 'kaiba', turn: 3, self }); return r.mine.m1[1].levelNow; };
  assert.deepEqual([go(11), go(12)], [12, 12]);
});

test('Moon Dragon Quilla gains half the attacker\'s ATK', { skip }, async () => {
  const c = card('Moon Dragon Quilla', { uid: 'q' }), f = foe();
  const pa = { by: 'kaiba', attackerIndex: 1, attackerId: f.id, attackerUid: 'f', attackerName: f.name, targetIndex: 1, targetId: c.id, targetUid: 'q', targetName: c.name, status: 'declared', at: 1 };
  const duel = { phase: 'battle', turnPlayer: 'kaiba' }, mine = board({ m1: row(c) }), theirs = board({ m1: row(f) });
  const t = findTriggers(room(mine, theirs, duel), room(mine, theirs, { ...duel, pendingAttack: pa }), { me: 'yugi', board: 'hostBoard' }).find((x) => x.card.name === c.name);
  assert.ok(t, 'offered');
  const out = await runEffect({ card: c, effect: t.effect, mine, theirs, self: t.self, me: 'yugi', opponent: 'kaiba', io: { turnPlayer: 'kaiba' }, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
  assert.equal(out.mine.lifePoints, 9500);
});

test('Spirit Ryu: offered in each of its battles, attacking or attacked', { skip }, () => {
  const r = card('Spirit Ryu', { uid: 'r' }), f = foe(), hand = [card('Blue-Eyes White Dragon', { uid: 'h' })];
  const at = (by, a, b) => ({ by, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, attackerName: a.name, targetIndex: 1, targetId: b.id, targetUid: b.uid, targetName: b.name, status: 'accepted', at: 1 });
  const go = (by, role) => damageStepOptions(room(board({ m1: row(r), hand }), board({ m1: row(f) }), { phase: 'battle', turnPlayer: by, pendingAttack: by === 'yugi' ? at(by, r, f) : at(by, f, r) }), role).filter((o) => o.card.name === r.name).length;
  assert.deepEqual([go('yugi', 'attacker'), go('kaiba', 'target')], [1, 1]);
});

test('Flying "C": its controller can\'t Xyz Summon', { skip }, () => {
  const go = (c, name) => topLockProblems(room(board({ m1: row(c) })), 'yugi', { kind: 'special', from: 'extraDeck', card: card(name) }).filter((x) => x.startsWith('Flying')).length;
  assert.deepEqual([go(card('Flying "C"'), 'Number 39: Utopia'), go(card('Flying "C"'), 'Stardust Dragon'), go(card('Kuriboh'), 'Number 39: Utopia')], [1, 0, 0]);
});
