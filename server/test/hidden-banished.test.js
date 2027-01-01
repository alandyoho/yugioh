// A card banished face-down stays unknown to everyone but its owner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';
import { roomFor } from '../src/spectate.js';
import { banishedFaceDown } from '../shared/hidden-cards.js';

const card = (id, name, more = {}) => ({ id, uid: `u${id}`, name, type: 'Normal Monster', exists: false, set: false, ...more });
const board = () => ({ m1: [], st: [], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const start = () => applyDuelRules(null, { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() }, { now: 1 });
const step = (room, change) => applyDuelRules(room, change(structuredClone(room)), { now: 50 });
const texts = (room) => room.duel.log.map((l) => l.text);

test('the log names a card banished face-up, and only counts those banished face-down', () => {
  const before = start();
  const after = step(before, (r) => { r.hostBoard.banishedZone = [card(1, 'Kuriboh'), card(2, 'Dark Hole', { set: true }), card(3, 'Raigeki', { faceDown: true })]; return r; });
  const added = texts(after).slice(texts(before).length);
  assert.deepEqual(added, ['Kuriboh was banished.', 'yugi: 2 cards were banished face-down.']);
  const one = step(before, (r) => { r.hostBoard.banishedZone = [card(2, 'Dark Hole', { set: true })]; return r; });
  assert.equal(texts(one).at(-1), 'yugi: a card was banished face-down.');
});

test('someone watching sees which cards are banished face-up, but not the face-down ones', () => {
  const room = { ...start(), hostBoard: { ...board(), banishedZone: [card(1, 'Kuriboh'), card(2, 'Dark Hole', { set: true })] } };
  const seen = roomFor(new Set(['joey']), room).hostBoard.banishedZone;
  assert.equal(seen[0].name, 'Kuriboh');
  assert.ok(banishedFaceDown(seen[1]) && !seen[1].exists);
  assert.ok(!JSON.stringify(seen).includes('Dark Hole'));
  assert.equal(roomFor(new Set(['yugi']), room).hostBoard.banishedZone[1].name, 'Dark Hole');
});

test('asking about a Graveyard is asking to take a card, and the answer says so', () => {
  const asked = step(start(), (r) => { r.guestBoard.requestingAccessToGraveyard = { popupVisible: true, approved: false }; return r; });
  assert.equal(texts(asked).at(-1), "yugi asked to take a card from kaiba's graveyard.");
  const yes = step(asked, (r) => { r.guestBoard.requestingAccessToGraveyard = { popupVisible: false, approved: false }; r.hostBoard.requestingAccessToGraveyard = { popupVisible: false, approved: true }; return r; });
  assert.equal(texts(yes).at(-1), 'kaiba let yugi take a card from their graveyard.');
  const no = step(asked, (r) => { r.guestBoard.requestingAccessToGraveyard = { popupVisible: false, approved: false }; r.duel.event = { by: 'kaiba', kind: 'declined', zone: 'graveyard' }; return r; });
  assert.equal(texts(no).at(-1), 'kaiba declined to let a card be taken from their graveyard.');
});
