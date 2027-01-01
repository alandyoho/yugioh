// Effects used from the wrong place, at the wrong moment or with part of them missing (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, candidates, withCount, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';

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

const effects = (name) => parseActions(card(name)).effects;
const pile = (c, more) => gone({ ...c, exists: true }, more);
const from = (name) => effects(name).map((e) => e.from[0]);

test('Effects that need the card in the Graveyard are used there', { skip }, () => {
  for (const name of ['Volcanic Shell', 'Darklord Marie', 'Imprisoned Queen Archfiend', 'Neko Mane King', 'Sun Dragon Inti']) assert.equal(from(name)[0], 'graveyard', name);
  assert.equal(from('Driving Snow')[0], 'spelltraps');
  for (const name of ['Helios Duo Megistus', 'Helios Trice Megistus', 'Jinzo - Lord']) assert.equal(from(name)[0], 'hand', name);
});

const standby = (turn, player) => [room(board(), board(), { turn, turnPlayer: player, phase: 'draw' }), room(board(), board(), { turn, turnPlayer: player, phase: 'standby' })];
const inGrave = (c, turn, player) => { const [a, b] = standby(turn, player); return offered({ ...a, hostBoard: board({ graveyard: [c] }) }, { ...b, hostBoard: board({ graveyard: [c] }) }, c.name).length; };

test('Darklord Marie gains LP from the Graveyard in its own Standby Phase', { skip }, () => {
  const marie = card('Darklord Marie', { uid: 'm' });
  assert.deepEqual([inGrave(marie, 3, 'yugi'), inGrave(marie, 4, 'kaiba')], [1, 0]);
});

test('Inari Fire comes back only after a card effect destroyed it', { skip }, () => {
  const fire = (more) => card('Inari Fire', { uid: 'i', ...more });
  assert.equal(inGrave(fire({ destroyedTurn: 4 }), 5, 'yugi'), 1);
  assert.equal(inGrave(fire({ destroyedTurn: 3 }), 5, 'yugi'), 1);
  assert.equal(inGrave(fire({ destroyedTurn: 1 }), 5, 'yugi'), 0);
  assert.equal(inGrave(fire({ destroyedTurn: 4, killedBy: { turn: 4 } }), 5, 'yugi'), 0);
  assert.equal(inGrave(fire(), 5, 'yugi'), 0);
});

test("Malice Doll of Demise comes back only after a Continuous Spell's effect", { skip }, () => {
  const doll = (race, turn = 4) => card('Malice Doll of Demise', { uid: 'd', wentToGrave: { turn }, sentBy: { name: 'X', type: 'Spell Card', race, turn } });
  assert.deepEqual([inGrave(doll('Continuous'), 5, 'yugi'), inGrave(doll('Normal'), 5, 'yugi'), inGrave(doll('Continuous', 1), 5, 'yugi'), inGrave(card('Malice Doll of Demise', { uid: 'd' }), 5, 'yugi')], [1, 0, 0, 0]);
});

test('Sun Dragon Inti revives Moon Dragon Quilla in the next turn, however it was destroyed', { skip }, () => {
  const inti = (more) => card('Sun Dragon Inti', { uid: 's', ...more });
  assert.deepEqual([inGrave(inti({ destroyedTurn: 4 }), 5, 'yugi'), inGrave(inti({ killedBy: { turn: 4 } }), 5, 'yugi'), inGrave(inti({ destroyedTurn: 3 }), 5, 'yugi'), inGrave(inti(), 5, 'yugi')], [1, 1, 0, 0]);
});

test("Neko Mane King and Naturia Cherries need the opponent's card", { skip }, () => {
  for (const name of ['Neko Mane King', 'Naturia Cherries']) {
    const c = up(name, { uid: 'c' });
    const sent = (by) => offered(room(board({ m1: row(c) }), board(), { turnPlayer: 'kaiba' }), { ...room(board({ graveyard: [pile(c, { destroyedTurn: 3, wentToGrave: { turn: 3, by } })] }), board(), { turnPlayer: 'kaiba', event: { by, kind: 'effect', name: 'Raigeki' } }), lastWriter: by }, name).length;
    assert.deepEqual([sent('kaiba'), sent('yugi')], [1, 0], name);
  }
});

test('Oyster Meister and Radiant Jeral: not when destroyed by battle', { skip }, () => {
  for (const name of ['Oyster Meister', 'Radiant Jeral']) {
    const c = up(name, { uid: 'c' }), enemy = foe();
    const attack = { at: 1, by: 'kaiba', attackerId: enemy.id, attackerUid: 'f', attackerIndex: 1, targetId: c.id, targetUid: 'c', targetIndex: 1 };
    const sanctuary = row(up('The Sanctuary in the Sky'));
    const now = (duel) => room(board({ graveyard: [pile(c)], st: sanctuary }), board({ m1: row(enemy) }), { turnPlayer: 'kaiba', ...duel });
    const was = (duel) => room(board({ m1: row(c), st: sanctuary }), board({ m1: row(enemy) }), { turnPlayer: 'kaiba', ...duel });
    assert.equal(offered(was({}), now({}), name).length, 1, name);
    assert.equal(offered(was({ phase: 'battle', pendingAttack: attack }), now({ phase: 'battle', pendingAttack: null }), name).length, 0, name);
  }
});

test('Gogogo Gigas follows the Special Summon of a "Gogogo" monster', { skip }, () => {
  const g = card('Gogogo Gigas', { uid: 'g' });
  const now = (name) => room(board({ graveyard: [g], m1: row(up(name, { uid: 'n', specialSummoned: true, summonedTurn: 3 })) }));
  assert.deepEqual([offered(room(board({ graveyard: [g] })), now('Gogogo Golem'), g.name).length, offered(room(board({ graveyard: [g] })), now('Dark Magician'), g.name).length], [1, 0]);
});

test('Morphtronic Boomboxen negates an attack on a "Morphtronic" monster, in Defense Position', { skip }, () => {
  const e = effects('Morphtronic Boomboxen')[0], at = (defensePosition) => { const c = up('Morphtronic Boomboxen', { uid: 'b', defensePosition }); return ownNeedsProblem(e, board({ m1: row(c) }), c, { turn: 3 }, board()); };
  assert.equal(at(true), null);
  assert.match(at(false), /Defense Position/);
  const c = up('Morphtronic Boomboxen', { uid: 'b', defensePosition: true }), ally = up('Morphtronic Celfon', { uid: 'a' }), other = up('Dark Magician', { uid: 'o' });
  const mine = board({ m1: row(c, ally, other) }), was = room(mine, board({ m1: row(foe()) }), { turnPlayer: 'kaiba', phase: 'battle' });
  const hit = (t, i) => room(mine, board({ m1: row(foe()) }), { turnPlayer: 'kaiba', phase: 'battle', pendingAttack: { status: 'declared', at: 5, by: 'kaiba', attackerId: foe().id, attackerUid: 'f', attackerIndex: 1, targetId: t.id, targetUid: t.uid, targetIndex: i } });
  assert.deepEqual([offered(was, hit(ally, 2), c.name).length, offered(was, hit(other, 3), c.name).length], [1, 0]);
});

test('Chthonian Polymer answers a Fusion Summon only', { skip }, () => {
  const t = card('Chthonian Polymer', { uid: 't', exists: true, set: true, setTurn: 1 });
  const flame = (from) => up('Flame Swordsman', { uid: 'x', user: 'kaiba', specialSummoned: true, summonedTurn: 3, summonedFrom: from });
  const was = (gy) => room(board({ st: row(t) }), board(gy ? { graveyard: [card('Flame Swordsman', { uid: 'x', user: 'kaiba' })] } : { extraDeckCount: 1 }), { turnPlayer: 'kaiba' });
  const now = (from) => room(board({ st: row(t) }), board({ m1: row(flame(from)) }), { turnPlayer: 'kaiba' });
  assert.deepEqual([offered(was(false), now('extra'), t.name).length, offered(was(true), now('graveyard'), t.name).length], [1, 0]);
});

test('Light of Judgment and Imprisoned Queen Archfiend need their field card', { skip }, () => {
  for (const [name, field] of [['Light of Judgment', 'The Sanctuary in the Sky'], ['Imprisoned Queen Archfiend', 'Pandemonium']]) {
    const e = effects(name)[0];
    assert.ok(boardNeedsProblem(e, board(), board()), name);
    assert.equal(boardNeedsProblem(e, board({ st: row(up(field)) }), board()), null, name);
  }
});

test('A cost and what it pays for are one effect', { skip }, () => {
  for (const [name, costly] of [['Battery Charger', 'lp'], ['Mega Ton Magical Cannon', 'uncounter']]) {
    assert.equal(effects(name).length, 1, name);
    assert.deepEqual(effects(name)[0].steps.map((s) => [s.do, !!s.cost]), [[costly, true], ['move', false]], name);
  }
  assert.deepEqual(effects('Jinzo - Lord')[0].steps.map((s) => s.do), ['move', 'move']);
});

test('Cards that take the right monsters', { skip }, () => {
  const names = (name, i, mine, theirs = board(), self = { side: 'mine', zone: 'monsters', index: 1, card: mine.m1[1] }) => candidates({ mine, theirs, step: effects(name)[0].steps[i], self }).map((o) => o.card.name);
  const k = up('Kuriboh', { uid: 'k' }), w = up('Winged Kuriboh', { uid: 'w' });
  assert.deepEqual(names('Detonate', 0, board({ m1: row(k, w) })), ['Kuriboh']);
  const terra = up('Elemental HERO Terra Firma', { uid: 't' }), ava = up('Elemental HERO Avian', { uid: 'a' });
  assert.deepEqual(names('Elemental HERO Terra Firma', 0, board({ m1: row(terra, ava) })), ['Elemental HERO Avian']);
  assert.deepEqual(names('Allure Queen LV7', 0, board(), board({ m1: row({ ...foe(), set: true, defensePosition: true }) })), ['Blue-Eyes White Dragon']);
  const hand = [card('Dark Magician', { uid: 'd' }), card('Black Luster Soldier', { uid: 'b' })];
  assert.equal(candidates({ mine: board({ hand }), theirs: board(), step: effects('Tribute Doll')[0].steps[1] }).length, 1);
});

test("Giant Trunade and Gryphon's Feather Duster leave themselves out", { skip }, () => {
  for (const name of ['Giant Trunade', "Gryphon's Feather Duster"]) {
    const c = up(name, { uid: 'c' }), mine = board({ st: row(c, up('Axe of Despair', { uid: 'a' })) });
    assert.deepEqual(candidates({ mine, theirs: board(), step: effects(name)[0].steps[0], self: { side: 'mine', zone: 'spelltraps', index: 1, id: c.id, uid: 'c', card: c } }).map((o) => o.card.name), ['Axe of Despair'], name);
  }
});

test('Photon Papilloperative and Pinpoint Guard go on with the same monster; Fifth Hope can draw 3', { skip }, () => {
  assert.deepEqual([effects('Photon Papilloperative')[0].steps[2].sameTarget, effects('Photon Papilloperative')[0].steps[2].pick.filter.defensePosition], [true, undefined]);
  assert.equal(effects('Pinpoint Guard')[0].steps[1].sameTarget, true);
  const hope = card('Fifth Hope', { uid: 'h', exists: true }), e = effects('Fifth Hope')[0];
  assert.equal(e.steps[1].n, 3);
  assert.equal(ownNeedsProblem(e, board({ st: row(hope) }), hope, { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(e, board({ st: row(hope), hand: [card('Kuriboh')] }), hope, { turn: 3 }, board()));
});

test('Guardian Elma: not after a Flip Summon. Mecha Phantom Beast Tetherwolf: in the Damage Step', { skip }, () => {
  const elma = up('Guardian Elma', { uid: 'e', summonedTurn: 3 });
  assert.equal(offered(room(board({ hand: [card('Guardian Elma', { uid: 'e' })] })), room(board({ m1: row(elma) })), elma.name).length, 1);
  assert.equal(offered(room(board({ m1: row({ ...elma, set: true, defensePosition: true }) })), room(board({ m1: row(elma) })), elma.name).length, 0);
  assert.deepEqual([effects('Mecha Phantom Beast Tetherwolf')[1].trigger, effects('Mecha Phantom Beast Tetherwolf')[1].dsRole], ['damageStep', 'any']);
});
