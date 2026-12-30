// Round 61: phases skipped or conducted twice, the other player's Extra Deck, and questions to them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, candidates, matchesFilter } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { phaseAfter } from '../shared/turn-locks.js';
import { upkeepDue } from '../shared/upkeep.js';
import { isUnaffected } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { applySpecial } from '../src/special-effects.js';
let id = 60950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const first = (name) => parseActions({ name, type: 'x', desc: 'x' }).effects;

test("the phase after this one: Solomon's Lawbook, Timeater and An Unfortunate Report", () => {
  const at = (phase, kind, more = {}) => phaseAfter({ turn: 3, turnPlayer: 'yugi', phase, locks: kind ? [{ by: 'yugi', turn: 3, kind, ...more }] : undefined });
  assert.deepEqual(['draw', 'standby', 'main1', 'battle', 'main2', 'end'].map((p) => at(p)), ['standby', 'main1', 'battle', 'main2', 'end', null]);
  assert.equal(phaseAfter({ turn: 1, phase: 'main1' }), 'end');
  assert.deepEqual([at('draw', 'skipStandby'), at('standby', 'skipMain1'), at('main2', 'battleAgain')], ['main1', 'battle', 'battle']);
  assert.deepEqual([at('draw', 'skipStandby', { by: 'kaiba' }), at('main2', 'battleAgain', { turn: 5 })], ['standby', 'end']);
});

test('An Unfortunate Report: the second Battle Phase lets every monster attack again, once', () => {
  const lock = { by: 'yugi', turn: 3, kind: 'battleAgain', source: 'An Unfortunate Report' };
  const before = room(board(), board(), { phase: 'main2', attacks: [1, 2], locks: [lock] });
  const { duel } = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'battle' } }, { by: 'yugi' });
  assert.deepEqual([duel.attacks, (duel.locks || []).length, duel.log.at(-1).text], [[], 0, 'yugi entered a second Battle Phase (An Unfortunate Report).']);
  assert.equal(phaseAfter({ ...duel, phase: 'main2' }), 'end');
});

test('Extra Gate: a monster of the declared Level', () => {
  const step = withCount(first('Extra Gate')[0].steps[1], board(), [], 0, [7], { theirs: board() });
  assert.deepEqual([7, 8].map((level) => matchesFilter(off(card('Big', { level })), step.step.pick.filter)), [true, false]);
});

test("Dragunity Knight - Trident: up to 3 cards from the opponent's Extra Deck", () => {
  const self = card('Dragunity Knight - Trident'), extra = [1, 2, 3, 4].map((n) => off(card(`E${n}`)));
  const go = (put, name = self) => { const r = room(board({ m: [name] }), board()), theirs = { mainDeck: [], extraDeck: [...extra] }; const out = applySpecial({ room: r, mine: { mainDeck: [], extraDeck: [] }, theirs, username: 'yugi', request: { name: name.name, id: name.id, uid: name.uid, theirTop: true, put }, random: Math.random }); return { r, theirs, out }; };
  assert.equal(go(undefined).out.result.top.length, 4);
  const { r, theirs } = go([extra[0].uid, extra[2].uid]);
  assert.deepEqual([names(r.guestBoard.graveyard), names(theirs.extraDeck)], [['E1', 'E3'], ['E2', 'E4']]);
  assert.throws(() => go(extra.map((c) => c.uid)));
  assert.throws(() => go([extra[0].uid, extra[1].uid], card('Xyz Avenger')));
});

test('Contact with the Aquamirror: the top 2 cards of the other Deck, swapped or not', () => {
  const self = st('Contact with the Aquamirror', { type: 'Spell Card' }), deck = [1, 2, 3].map((n) => off(card(`D${n}`)));
  const go = (put) => { const r = room(board({ s: [self] }), board()), theirs = { mainDeck: [...deck], extraDeck: [] }; applySpecial({ room: r, mine: { mainDeck: [], extraDeck: [] }, theirs, username: 'yugi', request: { name: self.name, id: self.id, uid: self.uid, theirTop: true, put }, random: Math.random }); return theirs.mainDeck.map((c) => c.name); };
  assert.deepEqual([go('swap'), go('same')], [['D2', 'D1', 'D3'], ['D1', 'D2', 'D3']]);
});

test('Xyz Avenger: by the Rank it lost to, and untouched by Xyz Monsters', () => {
  const avenger = card('Xyz Avenger', { atk: 1000 });
  const lost = (rank, type = 'XYZ Monster') => {
    const foe = card('Foe', { user: 'kaiba', type, frameType: 'xyz', level: rank, atk: 3000 });
    const duel = { phase: 'battle', turnPlayer: 'kaiba', turn: 4 };
    const before = room(board({ m: [avenger] }), board({ m: [foe] }), { ...duel, pendingAttack: { by: 'kaiba', attackerIndex: 1, targetIndex: 1, at: 1, attackerId: foe.id, targetId: avenger.id } });
    const after = room(board({ graveyard: [off(avenger)] }), board({ m: [foe] }), { ...duel, pendingAttack: null, attacks: [1], battled: { turn: 4 } });
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Xyz Avenger').map((t) => t.effect.foeRanks[0]);
  };
  assert.deepEqual([lost(3), lost(4), lost(7), lost(4, 'Effect Monster')], [[1], [4], [7], []]);
  assert.deepEqual([isUnaffected(avenger, { by: card('X', { type: 'XYZ Monster' }) }), isUnaffected(avenger, { by: card('Y') })], [true, false]);
});

test('Pandemonium: a lower Level than the monster destroyed, and no Standby Phase payments', () => {
  const pan = st('Pandemonium', { type: 'Spell Card', race: 'Field' }), dead = off(card('Terrorking Archfiend', { level: 4 }));
  const mine = board({ s: [pan], graveyard: [dead] });
  const step = withCount(first('Pandemonium')[0].steps[0], mine, [], 0, null, { theirs: board(), self: { ...pan, battled: { side: 'mine', id: dead.id, uid: dead.uid } } });
  assert.deepEqual([3, 4].map((level) => matchesFilter(off(card('Lesser Archfiend', { level })), step.pick.filter)), [true, false]);
  const payer = card('Shadowknight Archfiend', { desc: 'The controller of this card pays 900 Life Points during each of his/her Standby Phases (this is not optional).' });
  const due = (s) => upkeepDue(room(board({ m: [payer], s }), board(), { phase: 'standby' })).length;
  assert.deepEqual([due([]), due([pan]), due([{ ...pan, set: true }])], [1, 0, 1]);
});

test('Pandemonium answers an "Archfiend" monster destroyed by an effect, not by battle', () => {
  const pan = st('Pandemonium', { type: 'Spell Card', race: 'Field' }), arch = card('Terrorking Archfiend');
  const before = room(board({ m: [arch], s: [pan] }), board()), after = room(board({ s: [pan], graveyard: [off(arch, { destroyedTurn: 3 })] }), board());
  const said = findTriggers(before, { ...after, duel: { ...after.duel, event: { by: 'kaiba', kind: 'effect', name: 'Raigeki', text: 'x' } } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Pandemonium');
  assert.equal(said.length, 1);
  assert.deepEqual([said[0].self.battled.side, said[0].self.battled.id], ['mine', arch.id]);
});

test('DNA Checkup: only a face-down monster can be chosen', () => {
  const b = board({ m: [card('Up'), card('Down', { set: true })] });
  assert.deepEqual(candidates({ mine: b, theirs: board(), step: first('DNA Checkup')[0].steps[0] }).map((o) => o.card.name), ['Down']);
});
