// An Xyz Monster's materials go to the graveyard once, whatever destroys it (two Des Frogs became
// four when Paradox Fusion destroyed Number 61: Volcasaurus).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { applySummonResponse, SUMMON_RESPONSES } from '../shared/summon-responses.js';

const E = () => ({ card: { exists: false } });
const card = (name, more = {}) => ({ id: name, uid: `u-${name}`, name, type: 'Effect Monster', atk: 1900, def: 0, level: 5, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const board = (m = {}, s = {}) => ({ m1: [0, 1, 2, 3, 4, 5].map((i) => m[i] || E()), st: [0, 1, 2, 3, 4, 5, 6].map((i) => s[i] || E()), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 15 });
const frog = (n) => card('Des Frog', { uid: `frog-${n}`, exists: false });
const room = (mine, theirs) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { startedAt: 1, turn: 16, turnPlayer: 'yugi', phase: 'main1', result: null, log: [] } });
const frogs = (r) => [...r.hostBoard.graveyard, ...r.guestBoard.graveyard].filter((c) => c.name === 'Des Frog').map((c) => c.uid).sort();

for (const name of ['Paradox Fusion', 'Solemn Judgment', 'Bottomless Trap Hole', 'Torrential Tribute']) {
  test(`${name} destroys an Xyz Monster as it's Summoned: each material goes once`, () => {
    const entry = SUMMON_RESPONSES[name];
    assert.ok(entry, name);
    const xyz = card('Number 61: Volcasaurus', { type: 'XYZ Monster', frameType: 'xyz', atk: 2500, xyzMaterials: [frog(1), frog(2)] });
    const trap = card(name, { type: 'Trap Card', race: 'Counter', user: 'kaiba' });
    const fusion = card('Absolute Zero', { type: 'Fusion Monster', frameType: 'fusion', user: 'kaiba' });
    const before = room(board({ 2: xyz }), board({ 1: fusion }, { 1: trap }));
    const pending = { by: 'yugi', board: 'hostBoard', how: 'special', summons: [{ ...xyz, index: 2, how: 'special' }] };
    const r = applySummonResponse({ option: { card: trap, index: 1, zone: 'st', entry }, responder: before.guestBoard, summoner: before.hostBoard, pending, names: { responder: 'kaiba', summoner: 'yugi' } });
    const after = applyRoomRules(before, { ...before, hostBoard: r.summoner, guestBoard: r.responder }, { writer: 'kaiba' });
    assert.ok(r.destroyed.includes(xyz.name));
    assert.deepEqual(frogs(after), ['frog-1', 'frog-2']);
    const pile = [...after.hostBoard.graveyard, ...after.hostBoard.banishedZone].find((c) => c.name === xyz.name);
    assert.equal(pile.xyzMaterials, undefined);
    assert.deepEqual(frogs(applyRoomRules(after, structuredClone(after), { writer: 'yugi' })), ['frog-1', 'frog-2']);
  });
}
test('materials nobody has moved yet still go, and two copies of a card are two cards', () => {
  const xyz = card('Gachi', { type: 'XYZ Monster', xyzMaterials: [frog(1), frog(2)] });
  const before = room(board({ 2: xyz }), board());
  const after = applyRoomRules(before, { ...before, hostBoard: { ...board(), graveyard: [frog(3), { ...xyz, exists: false }] } }, { writer: 'yugi' });
  assert.deepEqual(frogs(after), ['frog-1', 'frog-2', 'frog-3']);
});
