import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, ownNeedsProblem, chateauSaves } from '../shared/card-actions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { shieldFor } from '../shared/shields.js';
import { summonProblems } from '../shared/restrictions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
let id = 71950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const uses = (r, user, c, zone = 'monsters') => lockProblems(r, user, { kind: 'activate', card: c, effect: { text: 'x', steps: [], from: [zone] }, zone }).join(' ');

test("Koa'ki Meiru Doom stops LIGHT and DARK monster effects in the Main Phase, for both players", () => {
  const doom = real("Koa'ki Meiru Doom"), at = (phase, more = {}) => room(board({ m: [{ ...doom, ...more }] }), board(), { phase });
  const light = card('L', { attribute: 'LIGHT' }), fire = card('F', { attribute: 'FIRE' });
  for (const user of ['yugi', 'kaiba']) assert.match(uses(at('main1'), user, light), /Doom/);
  assert.equal(uses(at('main1'), 'yugi', fire), '');
  assert.equal(uses(at('battle'), 'yugi', light), '');
  assert.equal(uses(at('main1', { negated: true }), 'yugi', light), '');
});

test("Gravekeeper's Shaman: graveyard effects, and Field Spells while Necrovalley is up", () => {
  const shaman = real("Gravekeeper's Shaman"), valley = real('Necrovalley'), field = card('Some Field', { type: 'Spell Card', frameType: 'spell', race: 'Field', user: 'kaiba' });
  const inGrave = card('G', { exists: false }), keeper = card("Gravekeeper's Spy", { exists: false });
  const mine = board({ m: [shaman] }), up = board({ m: [shaman] }); up.st[6] = valley;
  assert.match(uses(room(mine, board()), 'kaiba', inGrave, 'graveyard'), /Shaman/);
  assert.doesNotMatch(uses(room(mine, board()), 'kaiba', keeper, 'graveyard'), /Shaman/);
  assert.match(uses(room(up, board()), 'kaiba', field, 'spelltraps'), /Field Spell/);
  assert.doesNotMatch(uses(room(mine, board()), 'kaiba', field, 'spelltraps'), /Field Spell/);
  assert.doesNotMatch(uses(room(up, board()), 'yugi', field, 'spelltraps'), /Shaman/);
  const saved = (own, other, byOpponent, c = valley) => { const s = shieldFor(c, { cause: 'effect', own, other, byOpponent, zone: 'spelltraps', by: card('X') }); return s && s.by; };
  assert.equal(saved(up, board(), true), "Gravekeeper's Shaman");
  assert.equal(saved(up, board(), false), null);
  const theirs = board(); theirs.st[6] = field;
  assert.equal(saved(theirs, up, false, field), "Gravekeeper's Shaman"); // their own effect on their own Field Spell
  assert.equal(saved(theirs, up, true, field), null);
});

test('Madolche Chateau: only a "Madolche" monster effect on your graveyard offers the hand instead', () => {
  const chateau = real('Madolche Chateau'), mine = board(); mine.st[6] = chateau;
  const step = { do: 'move', to: 'deck' }, at = (c, zone = 'graveyard') => [{ card: c, side: 'mine', zone, index: 0 }], pudding = card('Madolche Puddingcess'), sent = card('Madolche Mewfeuille', { exists: false });
  assert.equal(chateauSaves(step, pudding, mine, at(sent)), true);
  assert.equal(chateauSaves(step, card('Other'), mine, at(sent)), false);
  assert.equal(chateauSaves(step, chateau, mine, at(sent)), false); // the Field Spell's own shuffle
  assert.equal(chateauSaves(step, pudding, board(), at(sent)), false);
  assert.equal(chateauSaves(step, pudding, mine, at(pudding, 'monsters')), false);
});

test('Tyrant Dragon from the graveyard needs a Dragon Tribute', () => {
  const tyrant = real('Tyrant Dragon', { exists: false }), boards = [board(), board()];
  assert.match(summonProblems(tyrant, { how: 'special', from: 'graveyard', boards, username: 'yugi' }).join(' '), /Tribute 1 Dragon/);
  assert.deepEqual(summonProblems(tyrant, { how: 'special', from: 'hand', boards, username: 'yugi' }), []);
});

test('Maharaghi remembers its Summon in the hand, for your next Draw Phase only', () => {
  const spirit = real('Maharaghi', { exists: false }), before = room(board({ hand: [spirit] }), board()), after = structuredClone(before);
  after.hostBoard.hand = []; after.hostBoard.m1[1] = { ...spirit, exists: true, summonedTurn: 3 };
  let r = applyRoomRules(before, after, { writer: 'yugi', by: 'yugi' });
  assert.equal(M(r.hostBoard)[0].foresaw, 3);
  const end = structuredClone(r); end.duel.phase = 'end'; r = applyRoomRules(r, end, { writer: 'yugi', by: 'yugi' });
  const next = structuredClone(r); Object.assign(next.duel, { turn: 4, phase: 'draw', turnPlayer: 'kaiba' }); r = applyRoomRules(r, next, { writer: 'yugi', by: 'yugi' });
  assert.deepEqual([r.hostBoard.hand.map((c) => c.name), r.hostBoard.hand[0].foresaw], [['Maharaghi'], 3]);
  const offered = (turn, player, held = r.hostBoard.hand) => { const a = room(board({ hand: held }), board(), { turn: turn - 1, phase: 'end', turnPlayer: 'x' }), b = room(board({ hand: held }), board(), { turn, phase: 'draw', turnPlayer: player }); return findTriggers(a, b, { me: 'yugi', board: 'hostBoard' }).filter((t) => !ownNeedsProblem(t.effect, b.hostBoard, t.card, b.duel, b.guestBoard)).map((t) => t.card.name); };
  assert.deepEqual([offered(5, 'yugi'), offered(4, 'kaiba'), offered(7, 'yugi'), offered(5, 'yugi', [real('Maharaghi', { exists: false })])], [['Maharaghi'], [], [], []]);
});

test('Goblin Circus is offered in your own End Phase', () => {
  const circus = real('Goblin Circus'), at = (phase, turnPlayer) => room(board({ s: [circus] }), board(), { phase, turnPlayer });
  const names = (player) => findTriggers(at('main2', player), at('end', player), { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name);
  assert.deepEqual([names('yugi'), names('kaiba')], [['Goblin Circus'], []]);
  assert.equal(read('Goblin Circus').steps[0].do, 'bottomCard');
  const r = applyStep({ mine: board(), theirs: board(), step: { do: 'move', to: 'banished', faceDown: true, pick: { from: ['deck'], side: 'mine', filter: {}, n: 1 } }, picks: [{ card: card('B', { exists: false }), side: 'mine', zone: 'taken', index: -1 }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual(r.mine.banishedZone.map((c) => [c.name, !!c.set]), [['B', true]]);
});
