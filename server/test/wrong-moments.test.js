// Effects usable at the wrong time or not as written (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, candidates, withCount } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { currentStats } from '../shared/stats.js';
import { simpleDirect } from '../shared/simple-rules.js';
import { equipStopsAttack } from '../shared/restrictions.js';
import { findActivationResponses, ACTIVATION_RESPONSES } from '../shared/activation-responses.js';
import { findSummonResponses } from '../shared/summon-responses.js';
import { applyLeftStamps } from '../shared/revivals.js';
import { applyRoomRules } from '../src/rules.js';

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

const worn = (name, on, index = 1, more = {}) => up(name, { uid: `e${name}`, equippedTo: { board: 'hostBoard', index, id: on.id, uid: on.uid }, ...more });
const effects = (name) => parseActions(card(name)).effects;

test('Pumpking, The Wicked Dreadroot and Gemini Imps have nothing left to use by hand', { skip }, () => {
  for (const name of ['Pumpking the King of Ghosts', 'The Wicked Dreadroot', 'Gemini Imps']) assert.equal(effects(name).length, 0, name);
});

test('The Wicked Dreadroot halves every other monster, after the other changes', { skip }, () => {
  const mine = up('Dark Magician', { uid: 'd' }), root = up('The Wicked Dreadroot', { uid: 'r' });
  const r = room(board({ m1: row(mine, root), st: row(worn('Axe of Despair', mine)) }), board({ m1: row(foe()) }));
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1750);
  assert.equal(currentStats(r, 'hostBoard', 2).atk, 4000);
  assert.deepEqual([currentStats(r, 'guestBoard', 1).atk, currentStats(r, 'guestBoard', 1).def], [1500, 1250]);
  root.set = true;
  assert.equal(currentStats(room(board({ m1: row(mine, root) })), 'hostBoard', 1).atk, 2500);
});

test('Gemini Imps answers from the hand, then its player draws', { skip }, () => {
  const duel = { turn: 3, turnPlayer: 'kaiba', phase: 'main1' }, hand = [card('Gemini Imps', { uid: 'g' })];
  const pending = { by: 'kaiba', board: 'guestBoard', kind: 'spell', name: 'Card Destruction', turn: 3 };
  assert.equal(findActivationResponses({ board: board({ hand }), duel, pending }).filter((o) => o.card.name === 'Gemini Imps').length, 1);
  assert.equal(findActivationResponses({ board: board(), duel, pending }).length, 0);
  assert.equal(ACTIVATION_RESPONSES['Gemini Imps'].draws, 1);
});

test('Artifact Caduceus draws only when an "Artifact" monster is Special Summoned', { skip }, () => {
  const cad = up('Artifact Caduceus', { uid: 'c' }), duel = { turnPlayer: 'kaiba' };
  const was = room(board({ m1: row(cad) }), board(), duel);
  const now = (name) => room(board({ m1: row(cad, up(name, { uid: 'n', specialSummoned: true, summonedTurn: 3 })) }), board(), duel);
  assert.equal(offered(was, now('Artifact Moralltach'), 'Artifact Caduceus').length, 1);
  assert.equal(offered(was, now('Dark Magician'), 'Artifact Caduceus').length, 0);
});

test('Zolga gives its owner the Life Points from the Graveyard', { skip }, () => {
  const z = up('Zolga', { uid: 'z' }), skull = card('Summoned Skull', { uid: 's' });
  const was = room(board({ hand: [skull], m1: row(z) }));
  const now = (tributes) => room(board({ graveyard: [gone(z)], m1: row(up('Summoned Skull', { uid: 's', tributeSummoned: true, summonedTurn: 3, tributes })) }));
  assert.equal(offered(was, now([{ name: 'Zolga', uid: 'z' }]), 'Zolga').length, 1);
  assert.equal(offered(was, now([{ name: 'Kuriboh', uid: 'k' }]), 'Zolga').length, 0);
});

test('Cyber Raider: Normal, Special and Flip Summons, and any Equip Card', { skip }, () => {
  const c = card('Cyber Raider', { uid: 'c' });
  const at = (more) => room(board({ m1: row({ ...c, ...more }) }));
  assert.equal(offered(room(board({ hand: [c] })), at({ summonedTurn: 3 }), c.name).length, 2);
  assert.equal(offered(room(board({ hand: [c] })), at({ summonedTurn: 3, specialSummoned: true }), c.name).length, 2);
  assert.equal(offered(at({ set: true, defensePosition: true }), at({ flippedTurn: 3 }), c.name).length, 2);
});

test('Cyber Raider and Evocator Chevalier take a monster equipped by an effect, not a card tied to one', { skip }, () => {
  const host = up('Dark Magician', { uid: 'd' });
  const held = worn('Kuriboh', host, 1, { equipMonster: true }), tied = worn('Call of the Haunted', host);
  tied.equippedTo.bond = true;
  const mine = board({ m1: row(host), st: row(held, tied, worn('Axe of Despair', host)) });
  for (const name of ['Cyber Raider', 'Evocator Chevalier']) {
    const options = candidates({ mine, theirs: board(), step: parseActions(up(name, { geminiActive: true })).effects[0].steps[0], self: { side: 'mine', zone: 'monsters', index: 2 } });
    assert.deepEqual(options.map((o) => o.card.name), ['Kuriboh', 'Axe of Despair'], name);
  }
});

test('Scrap Golem chooses the field, once a turn between the two', { skip }, () => {
  const list = effects('Scrap Golem');
  assert.deepEqual(list.map((e) => !!e.steps[0].toTheirs), [false, true]);
  assert.deepEqual(list.map((e) => [e.limit.per, e.limit.index]), [['turn', 0], ['turn', 0]]);
});

test('Black Horn of Heaven answers the Summon of exactly 1 monster', { skip }, () => {
  const st = row(card('Black Horn of Heaven', { uid: 'b', set: true, setTurn: 1 }));
  const s = (index) => ({ index, id: 5, name: 'X', how: 'special', atk: 1000, def: 1000, level: 4 });
  const find = (summons) => findSummonResponses({ board: board({ st }), duel: { turn: 3, turnPlayer: 'kaiba' }, pending: { by: 'kaiba', board: 'guestBoard', summons, turn: 3 } }).length;
  assert.deepEqual([find([s(1)]), find([s(1), s(2)])], [1, 0]);
});

test('Shooting Star Bow - Ceal lets its monster attack directly; Omega Goggles alone does not stop attacks', { skip }, () => {
  const d = up('Dark Magician', { uid: 'd' }), other = board({ m1: row(foe()) });
  assert.equal(!!simpleDirect(d, { own: board({ m1: row(d), st: row(worn('Shooting Star Bow - Ceal', d)) }), other }), true);
  assert.equal(!!simpleDirect(d, { own: board({ m1: row(d) }), other }), false);
  assert.equal(equipStopsAttack(d, [board({ st: row(worn('Omega Goggles', d)) })]), null);
});

test('Axe of Fools and Wattjustment negate the monster they are on, until they leave', { skip }, () => {
  const j = up('Jinzo', { uid: 'j' });
  for (const name of ['Axe of Fools', 'Wattjustment']) {
    const plain = room(board({ m1: row(j) })), on = room(board({ m1: row(j), st: row(worn(name, j)) }));
    const muted = applyRoomRules(plain, on, { writer: 'yugi' });
    assert.equal(muted.hostBoard.m1[1].negated, name);
    const off = { ...muted, hostBoard: { ...muted.hostBoard, st: row() } };
    assert.equal(applyRoomRules(muted, off, { writer: 'yugi' }).hostBoard.m1[1].negated, undefined);
  }
});

test('Guardian Tryce still knows its Tribute in the Graveyard', { skip }, () => {
  const t = up('Guardian Tryce', { uid: 't', tributes: [{ name: 'Kuriboh', uid: 'k' }] });
  const { tributes, ...left } = gone(t), others = [card('Kuriboh', { uid: 'k' }), card('Dark Magician', { uid: 'd' })];
  const now = applyLeftStamps(room(board({ m1: row(t), graveyard: others })), 'kaiba', room(board({ graveyard: [...others, left] })));
  const self = { side: 'mine', zone: 'graveyard', index: 2, card: now.hostBoard.graveyard[2] };
  const step = withCount(effects('Guardian Tryce')[0].steps[0], now.hostBoard, [], 0, null, { theirs: board(), self, turn: 3 });
  assert.deepEqual(candidates({ mine: now.hostBoard, theirs: board(), step, self }).map((o) => o.card.name), ['Kuriboh']);
});

test('Verdant Sanctuary: not for a face-down Insect destroyed by an effect', { skip }, () => {
  const sanctuary = up('Verdant Sanctuary', { uid: 'v' });
  const seen = (set) => { const bug = up('Man-Eater Bug', { uid: 'm', set, defensePosition: set });
    const was = room(board({ m1: row(bug), st: row(sanctuary) }));
    return offered(was, applyLeftStamps(was, 'kaiba', room(board({ st: row(sanctuary), graveyard: [gone(bug, { set: false, destroyedTurn: 3 })] }))), 'Verdant Sanctuary').length; };
  assert.deepEqual([seen(false), seen(true)], [1, 0]);
});

test('Voltanis counts the Fairies Tributed, not itself', { skip }, () => {
  const at = (c, zone) => ({ card: c, side: 'mine', zone, index: 0 });
  const step = effects('Voltanis the Adjudicator')[0].steps[2];
  const picks = [at(card('Bountiful Artemis'), 'graveyard'), at(card('Zolga'), 'graveyard'), at(card('Kuriboh'), 'graveyard'), at(card('Voltanis the Adjudicator'), 'hand')];
  assert.equal(withCount(step, board(), picks, 1, null, { theirs: board() }).pick.n, 2);
  assert.equal(effects('Voltanis the Adjudicator')[0].steps[1].addPicks, true);
});

test("Shreddder sends only a Machine whose Level reaches one of the opponent's monsters", { skip }, () => {
  const mine = board({ hand: [card('Cyber Dragon', { uid: 'a' }), card('Jinzo', { uid: 'b' })] });
  const sent = (theirs) => candidates({ mine, theirs, step: withCount(effects('Shreddder')[0].steps[0], mine, [], 0, null, { theirs }) }).map((o) => o.card.name);
  assert.deepEqual(sent(board({ m1: row(up('Summoned Skull')) })), ['Jinzo']);
  assert.deepEqual(sent(board({ m1: row(foe()) })), []);
});

test('Resonator Engine searches first; Masked Beast Des Gardius equips either side', { skip }, () => {
  const steps = effects('Resonator Engine')[0].steps;
  assert.deepEqual(steps.map((s) => [s.do, s.to, !!s.ifDone, !!s.sameTarget]), [['choose', undefined, false, false], ['move', 'hand', false, false], ['move', 'deck', true, true]]);
  const choose = effects('Masked Beast Des Gardius')[1].steps[0];
  assert.equal(candidates({ mine: board({ m1: row(up('Kuriboh', { uid: 'k' })) }), theirs: board({ m1: row(foe()) }), step: choose, self: { side: 'mine', zone: 'graveyard', index: 0 } }).length, 2);
});
