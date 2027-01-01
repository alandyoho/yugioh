// Attach Material: more Xyz Materials for an Xyz Monster already on the field, from its menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachOptions, attachMaterials } from '../shared/attach-material.js';
import { applyRoomRules } from '../src/rules.js';
import { applyDuelRules } from '../src/duel.js';

const E = () => ({ card: { exists: false } });
const card = (name, more = {}) => ({ id: name, uid: `u-${name}`, name, type: 'Effect Monster', atk: 500, def: 500, level: 2, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const off = (name, more = {}) => card(name, { exists: false, ...more });
const board = (m = {}, more = {}) => ({ m1: [0, 1, 2, 3, 4, 5].map((i) => m[i] || E()), st: [0, 1, 2, 3, 4, 5, 6].map(E), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 15, ...more });
const mist = (more = {}) => card('Number 96: Dark Mist', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [off('Swap Frog')], ...more });
const names = (list) => list.map((o) => (o.card || o).name);
const mine = () => board({
  1: card('Ronintoadin'), 2: mist(), 3: card('Face-down', { set: true }), 4: card('Sheep Token', { isToken: true }), 5: mist({ name: 'Number 61: Volcasaurus', id: 61, uid: 'u-61', xyzMaterials: [off('Des Frog')] }),
}, { hand: [off('Dupe Frog')], graveyard: [off('Salvage', { type: 'Spell Card' }), off('Treeborn Frog')] });

test('what can be attached: your other face-up monsters, your hand and your graveyard', () => {
  assert.deepEqual(names(attachOptions(mine(), 2, mist())), ['Ronintoadin', 'Number 61: Volcasaurus', 'Dupe Frog', 'Salvage', 'Treeborn Frog']);
  assert.deepEqual(attachOptions(mine(), 1, card('Ronintoadin')), []); // not an Xyz Monster
  assert.deepEqual(attachOptions(board({ 2: mist({ set: true }) }, { hand: [off('Dupe Frog')] }), 2, mist()), []);
  assert.deepEqual(attachOptions(board({}, { hand: [off('Dupe Frog')] }), 2, mist()), []); // it left
});

test('the chosen cards leave where they were and go under the Xyz Monster', () => {
  const b = mine(), chosen = attachOptions(b, 2, mist()).filter((o) => o.card.name !== 'Salvage').map((o) => o.card);
  const r = attachMaterials(b, 2, mist(), chosen, { me: 'yugi', opponent: 'kaiba' });
  assert.deepEqual(r.names, ['Ronintoadin', 'Number 61: Volcasaurus', 'Dupe Frog', 'Treeborn Frog']);
  const host = r.mine.m1[2].card || r.mine.m1[2];
  assert.deepEqual(names(host.xyzMaterials), ['Swap Frog', ...r.names]);
  assert.ok(host.xyzMaterials.every((m) => !m.exists && m.user === 'yugi'));
  assert.equal((r.mine.m1[1].card || r.mine.m1[1]).exists, false);
  assert.deepEqual(r.mine.hand, []);
  assert.deepEqual(names(r.mine.graveyard), ['Salvage', 'Des Frog']); // Volcasaurus's own material goes there
  assert.deepEqual(names(b.hand), ['Dupe Frog']); // the boards it was given aren't changed

  // Saved: the server keeps every card once, and says it in the log.
  const room = (hostBoard, event) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard: board(), duel: { startedAt: 1, turn: 3, turnPlayer: 'yugi', phase: 'main1', result: null, log: [], ...(event ? { event } : {}) } });
  const before = room(b), after = applyRoomRules(before, room(r.mine, { by: 'yugi', kind: 'attached', name: 'Number 96: Dark Mist', materials: r.names }), { writer: 'yugi' });
  const saved = after.hostBoard.m1[2].card || after.hostBoard.m1[2];
  assert.equal(saved.xyzMaterials.length, 5);
  assert.deepEqual(names(after.hostBoard.graveyard), ['Salvage', 'Des Frog']);
  const log = applyDuelRules(before, after).duel.log.map((l) => l.text);
  assert.ok(log.includes('yugi attached Ronintoadin, Number 61: Volcasaurus, Dupe Frog and Treeborn Frog to Number 96: Dark Mist as Xyz Material.'), log.join('\n'));
});

test('nothing is attached when a chosen card, or the Xyz Monster, left meanwhile', () => {
  const frog = off('Dupe Frog');
  assert.equal(attachMaterials(board({ 2: mist() }), 2, mist(), [frog], { me: 'yugi' }), null);
  assert.equal(attachMaterials(board({}, { hand: [frog] }), 2, mist(), [frog], { me: 'yugi' }), null);
  assert.equal(attachMaterials(mine(), 2, mist(), [], { me: 'yugi' }), null);
});
