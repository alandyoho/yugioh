// Conditions written on cards that weren't checked (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, effectsUsableFrom, candidates, withCount, boardNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { turnLocksOf, lockProblems, applyTurnRecord } from '../shared/turn-locks.js';
import { canEquip } from '../shared/equip-targets.js';
import { applyRoomRules } from '../src/rules.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const found = (was, now) => findTriggers(was, now, { me: 'yugi', board: 'hostBoard' });
const gone = (c, more = {}) => { const { exists, ...rest } = c; return { ...rest, exists: false, ...more }; };
// What a card offers once it has gone from the field to the graveyard.
const leaves = (c, more = {}, duel = {}, theirs = board()) => found(room(board({ m1: row(c) }), theirs, duel.before), room(board({ graveyard: [gone(c, more)] }), theirs, duel.after)).filter((t) => t.card.name === c.name);
const needs = (name, mine, theirs = board(), at = 0) => boardNeedsProblem(parseActions(card(name)).effects[at], mine, theirs, card(name));

test('"Scrap" monsters are only offered after a "Scrap" card destroys them', { skip }, () => {
  for (const name of ['Scrap Beast', 'Scrap Shark', 'Scrap Orthros', 'Scrap Worm', 'Scrap Soldier', 'Scrap Kong', 'Scrap Goblin']) {
    const c = card(name, { uid: 's' });
    const by = (n) => leaves(c, { destroyedTurn: 3, sentBy: { name: n, turn: 3 } }).filter((t) => t.effect.causeNamed).length;
    assert.equal(by('Scrap Dragon'), 1, name);
    assert.equal(by('Dark Hole'), 0, `${name}, Dark Hole`);
  }
});

test('"after being flipped face-up" needs the flip', { skip }, () => {
  for (const name of ['Puny Penguin', "Gravekeeper's Ambusher"]) {
    const offered = (more) => leaves(card(name, { uid: 'p', ...more }), { set: false }).filter((t) => t.effect.wasFlipped).length;
    assert.equal(offered({}), 0, name);
    assert.equal(offered({ flippedTurn: 2 }), 1, name);
    assert.equal(offered({ flipSummoned: 2 }), 1, name);
  }
});

test('a Tribute that names one card takes that card only', { skip }, () => {
  for (const [name, right, wrong] of [['Multiply', 'Kuriboh', 'Winged Kuriboh'], ['Attack Reflector Unit', 'Cyber Dragon', 'Cyber Dragon Zwei'], ["Knight's Title", 'Dark Magician', 'Dark Magician Girl']]) {
    const mine = board({ m1: row(card(right, { uid: 'r' }), card(wrong, { uid: 'w' })) });
    const step = withCount(parseActions(card(name)).effects[0].steps[0], mine, [], 0, null, { theirs: board(), self: null, turn: 3 });
    assert.deepEqual(candidates({ mine, theirs: board(), step, self: null }).map((p) => p.card.name), [right], name);
  }
});

test('activation conditions: cards in the graveyard, LP, Xyz Materials and Levels', { skip }, () => {
  const five = (n) => board({ graveyard: Array.from({ length: n }, (_, i) => card('Summoned Skull', { uid: `g${i}` })) });
  assert.ok(needs('Backup Soldier', five(4)) && !needs('Backup Soldier', five(5)));
  assert.ok(needs('Number C32: Shark Drake Veiss', board({ lifePoints: 1100 })) && !needs('Number C32: Shark Drake Veiss', board({ lifePoints: 1000 })));
  const xyz = (...m) => board({ m1: row(card('Number 39: Utopia', { uid: 'x', xyzMaterials: m })) });
  assert.ok(needs('Black and White Wave', xyz(card('Summoned Skull'))) && !needs('Black and White Wave', xyz(card('Stardust Dragon'))) && !needs('Black and White Wave', board(), xyz(card('Stardust Dragon'))));
  const at = (levelNow) => board({ m1: row(card('Summoned Skull', { uid: 'l', ...(levelNow ? { levelNow } : {}) })) });
  assert.ok(needs('Turnabout', at()) && needs('Turnabout', at(6)) && !needs('Turnabout', at(5)));
  const own = (name, n, more = {}) => { const e = effectsUsableFrom(card(name), 'hand').find((x) => x.boardNeeds); assert.ok(e, name); return boardNeedsProblem(e, { ...five(n), ...more }, board(), card(name)); };
  assert.ok(own('Sephylon, the Ultimate Timelord', 9) && !own('Sephylon, the Ultimate Timelord', 10));
  assert.ok(own('The Dark Creator', 4) && !own('The Dark Creator', 5) && own('The Dark Creator', 5, { m1: row(card('Kuriboh')) }));
});

test('Goldd destroys only when an opponent discarded it', { skip }, () => {
  const c = card('Goldd, Wu-Lord of Dark World', { uid: 'g' });
  const go = (writer) => found(room(board({ hand: [c] })), { ...room(board({ graveyard: [gone(c)] })), duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...writer } }).filter((t) => t.card.name === c.name).map((t) => t.effect.steps.length);
  assert.deepEqual(go({ turnPlayer: 'yugi' }), [1]);
  assert.deepEqual(go({ turnPlayer: 'kaiba' }), [2]);
});

test('Zombie Mammoth: not when it was destroyed face-down', { skip }, () => {
  const c = card('Zombie Mammoth', { uid: 'z' });
  assert.equal(leaves(c, { destroyedTurn: 3 }).length, 1);
  assert.equal(leaves({ ...c, set: true, defensePosition: true }, { destroyedTurn: 3, set: false }).length, 0);
});

test('battles: LIGHT monsters only, a survivor only, and Attack Position only', { skip }, () => {
  const battle = (name, foeName, after, more = {}) => {
    const c = card(name, { uid: 'a', ...more }), foe = card(foeName, { uid: 'f', user: 'kaiba' });
    const pa = { by: 'kaiba', attackerIndex: 1, attackerId: foe.id, attackerUid: 'f', attackerName: foe.name, targetIndex: 1, targetId: c.id, targetUid: 'a', targetName: c.name };
    const now = after === 'dies' ? board({ graveyard: [gone(c)] }) : board({ m1: row(c) });
    return found(room(board({ m1: row(c) }), board({ m1: row(foe) }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: pa }), room(now, board({ m1: row(foe) }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: null })).filter((t) => t.card.name === name).length;
  };
  for (const name of ['Ally of Justice Unknown Crusher', 'Ally of Justice Nullfier']) assert.deepEqual([battle(name, 'Blue-Eyes White Dragon', 'stays'), battle(name, 'Summoned Skull', 'stays')], [1, 0], name);
  assert.deepEqual([battle('Mist Valley Soldier', 'Summoned Skull', 'stays'), battle('Mist Valley Soldier', 'Summoned Skull', 'dies')], [1, 0]);
  const wisp = "Umbral Horror Will o' the Wisp";
  assert.deepEqual([battle(wisp, 'Summoned Skull', 'dies'), battle(wisp, 'Summoned Skull', 'dies', { defensePosition: true })], [1, 0]);
});

test('Skystarray leaves only after a direct hit this turn', { skip }, () => {
  const go = (more) => { const c = card('Skystarray', { uid: 'k', ...more }); return found(room(board({ m1: row(c) }), board(), { phase: 'battle' }), room(board({ m1: row(c) }), board(), { phase: 'main2' })).length; };
  assert.deepEqual([go({}), go({ hitDirect: 1 }), go({ hitDirect: 3 })], [0, 0, 1]);
});

test('Dark Lucius levels up in the next turn after a kill, and LV6 only if LV4 Summoned it', { skip }, () => {
  const standby = (name, more, turn = 3) => { const c = card(name, { uid: 'd', ...more }); return found(room(board({ m1: row(c) }), board(), { phase: 'draw', turn }), room(board({ m1: row(c) }), board(), { phase: 'standby', turn })).length; };
  assert.deepEqual([standby('Dark Lucius LV4', {}), standby('Dark Lucius LV4', { slewTurn: 1 }), standby('Dark Lucius LV4', { slewTurn: 2 }), standby('Dark Lucius LV4', { slewTurn: 1 }, 5)], [0, 1, 1, 0]);
  assert.deepEqual([standby('Dark Lucius LV6', { slewTurn: 1 }), standby('Dark Lucius LV6', { slewTurn: 1, summonedBy: { name: 'Dark Lucius LV4' } })], [0, 1]);
  const c = card('Dark Lucius LV4', { uid: 'd' }), foe = card('Kuriboh', { uid: 'k', user: 'kaiba' });
  const pa = { by: 'yugi', attackerIndex: 1, attackerId: c.id, attackerUid: 'd', attackerName: c.name, targetIndex: 1, targetId: foe.id, targetUid: 'k', targetName: foe.name };
  const out = applyRoomRules(room(board({ m1: row(c) }), board({ m1: row(foe) }), { phase: 'battle', pendingAttack: pa }), room(board({ m1: row(c) }), board({ graveyard: [gone(foe)] }), { phase: 'battle', pendingAttack: null }), { writer: 'yugi' });
  const here = (out.room || out).hostBoard.m1[1];
  assert.equal((here.card || here).slewTurn, 3);
});

test('turn locks: both halves, Synchro Summons, and Summons however they happened', { skip }, () => {
  const kinds = (n) => turnLocksOf(card(n)).map((l) => l.kind).sort();
  for (const n of ['Cards from the Sky', 'Harpie Lady Phoenix Formation', 'Missing Force', 'Kidmodo Dragon']) assert.deepEqual(kinds(n), ['noBattlePhase', 'noSpecialSummon'], n);
  const did = (specials) => room(board(), board(), { did: { turn: 3, yugi: { specials, activated: [] } } });
  const play = (specials) => lockProblems(did(specials), 'yugi', { kind: 'activate', card: card('Variety Comes Out') }).length;
  assert.deepEqual([play([]), play([card('Summoned Skull')]), play([card('Stardust Dragon')])], [0, 0, 1]);
  for (const [name, kind] of [["Battlin' Boxer Sparrer", 'noBattlePhase'], ['Gimmick Puppet Nightmare', 'noSpecialSummon']]) {
    const c = card(name, { uid: 'n' });
    const after = (more) => (applyTurnRecord(room(board()), room(board({ m1: row({ ...c, ...more }) }))).duel.locks || []).map((l) => l.kind);
    assert.deepEqual(after({ specialSummoned: true }), [kind], name);
    assert.deepEqual(after({}), [], `${name}, Normal Summoned`);
  }
});

test('Cranium Fish pays from the hand, and Rope of Life takes what battle destroyed', { skip }, () => {
  assert.ok(effectsUsableFrom(card('Cranium Fish'), 'hand').some((e) => e.steps[0].tribute) && !effectsUsableFrom(card('Cranium Fish'), 'monsters').some((e) => e.steps[0].tribute));
  const mine = board({ graveyard: [card('Kuriboh', { uid: '1' }), card('Summoned Skull', { uid: '2', killedBy: { id: 1, turn: 3 } })] });
  const step = withCount(parseActions(card('Rope of Life')).effects[0].steps[1], mine, [], 0, null, { theirs: board(), self: null, turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: board(), step, self: null }).map((p) => p.card.name), ['Summoned Skull']);
});

test('cards the audit named that were already right', { skip }, () => {
  const ok = (equip, name) => canEquip(card(equip), { ...card(name), exists: true }, {});
  assert.ok(ok('Cyclon Laser', 'Gradius') && !ok('Cyclon Laser', 'Summoned Skull'));
  assert.ok(ok('Ancient Gear Fist', 'Ancient Gear Golem') && !ok('Ancient Gear Fist', 'Summoned Skull'));
  assert.ok(matchesFilter(card('Kuriboh'), turnLocksOf(card('Prior of the Ice Barrier'))[0].except));
});

test('a Spell Set from the Deck with no free zone goes back to the Deck', { skip }, async () => {
  const { runEffect } = await import('../scripts/bot-brain.js');
  const c = card('Brotherhood of the Fire Fist - Gorilla', { uid: 'g', exists: true }), tensu = card('Fire Formation - Tensu', { uid: 't' });
  const run = async (n) => {
    const deck = { mainDeck: [tensu], extraDeck: [] };
    const io = { turnPlayer: 'yugi', take: async (pile, x) => deck[pile].splice(deck[pile].findIndex((y) => y.uid === x.uid), 1)[0], put: async (pile, x) => { deck[pile].push(x); }, draw: async () => null };
    const mine = board({ m1: row(c), st: row(...Array.from({ length: n }, (_, i) => card('Wave-Motion Cannon', { uid: `w${i}` }))) });
    const out = await runEffect({ card: c, effect: parseActions(c).effects.find((e) => e.trigger === 'battleKill'), mine, theirs: board(), self: { side: 'mine', zone: 'monsters', index: 1, id: c.id, uid: 'g', card: c }, me: 'yugi', opponent: 'kaiba', io, decks: deck, turn: 3 });
    return [((out && out.mine) || mine).st.filter((x) => x.name === tensu.name).length, deck.mainDeck.length];
  };
  assert.deepEqual(await run(4), [1, 0]);
  assert.deepEqual(await run(5), [0, 1]);
});
