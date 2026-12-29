import test from 'node:test';
import assert from 'node:assert/strict';
import { unionEffects, unionTargetOk } from '../shared/unions.js';
import { parseActions, candidates, matchesFilter } from '../shared/card-actions.js';

const empty = () => ({ card: { exists: false } });
const board = (cards = {}, st = {}) => ({ m1: Array.from({ length: 6 }, (_, i) => (cards[i] ? { card: cards[i] } : empty())), st: Array.from({ length: 7 }, (_, i) => (st[i] ? { card: st[i] } : empty())), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const monster = (id, name, race) => ({ id, name, race, type: 'Normal Monster', atk: 1000, def: 1000, exists: true });

test('a Union whose text says "Machine-Type monster" finds Machines, and only those', () => {
  for (const [name, text, race] of [
    ['Oilman', 'Once per turn, you can either: Target 1 Machine-Type monster you control; equip this card to that target, OR: Unequip this card and Special Summon it in Attack Position.', 'Machine'],
    ['Armor Breaker', 'Once per turn, you can equip this card to a Warrior-Type monster you control, OR unequip it to Special Summon this card in face-up Attack Position.', 'Warrior'],
  ]) {
    const card = { id: 1, name, type: 'Union Effect Monster', race: 'Machine', desc: text, exists: true };
    const [equip] = unionEffects(card).effects;
    const right = monster(2, 'Right Type', race), wrong = monster(3, 'Wrong Type', 'Dragon');
    const mine = board({ 1: card, 2: right, 3: wrong });
    const found = candidates({ mine, theirs: board(), step: equip.steps[0], self: { side: 'mine', zone: 'monsters', index: 1, id: 1, card } });
    assert.deepEqual(found.map((o) => o.card.name), ['Right Type'], name);
    assert.ok(unionTargetOk(right, equip.steps[0].pick.filter));
  }
});

test('Crimson Ninja can pick a Trap or a Set card, not a face-up Spell', () => {
  const [flip] = parseActions({ id: 1, name: 'Crimson Ninja', type: 'Flip Effect Monster', desc: 'FLIP: Target 1 Trap Card on the field; destroy it.' }).effects;
  const { filter } = flip.steps[0].pick;
  const spell = { name: 'Umi', type: 'Spell Card', exists: true };
  assert.ok(matchesFilter({ name: 'Jinzo Trap', type: 'Trap Card', exists: true }, filter));
  assert.ok(matchesFilter({ ...spell, set: true }, filter));
  assert.ok(!matchesFilter(spell, filter));
});
