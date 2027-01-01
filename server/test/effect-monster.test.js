import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, isEffectMonster, matchesFilter } from '../shared/card-actions.js';

// "Effect Monster" is any monster with an effect, whatever the colour of its card.
const skill = { id: 78474168, name: 'Breakthrough Skill', type: 'Trap Card', frameType: 'trap', race: 'Normal',
  desc: 'Target 1 face-up Effect Monster your opponent controls; that face-up monster your opponent controls has its effects negated until the end of this turn.\r\nDuring your turn, except the turn this card was sent to the Graveyard: You can banish this card from your Graveyard, then target 1 face-up Effect Monster your opponent controls; that target has its effects negated until the end of this turn.' };
const on = { user: 'bob', exists: true, atk: 2100, def: 1000 };
const ark = { ...on, id: 48739166, name: 'Number 101: Silent Honor ARK', type: 'XYZ Monster', frameType: 'xyz', typeline: ['Aqua', 'Xyz', 'Effect'], desc: '2 Level 4 monsters\r\nOnce per turn: You can detach 2 materials.' };
const plain = { ...on, id: 2, name: 'Gem-Knight Pearl', type: 'XYZ Monster', frameType: 'xyz', typeline: ['Rock', 'Xyz'], desc: '2 Level 4 monsters' };
const board = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });

test('Breakthrough Skill negates an Xyz Monster, from the field and from the Graveyard', () => {
  const { effects } = parseActions(skill);
  assert.deepEqual(effects.map((e) => e.from), [['spelltraps'], ['graveyard']]);
  for (const e of effects) {
    const step = e.steps.find((s) => s.do === 'negate');
    assert.ok(matchesFilter(ark, step.pick.filter));
    assert.ok(!matchesFilter(plain, step.pick.filter), 'an Xyz Monster without an effect is not one');
    const theirs = board(); theirs.m1[0] = ark;
    const r = applyStep({ mine: board(), theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 0, card: ark }], me: 'ann', opponent: 'bob', turn: 14 });
    assert.equal(r.theirs.m1[0].negated, 14);
  }
});

test('which monsters are Effect Monsters', () => {
  const is = (type, frameType, more = {}) => isEffectMonster({ type, frameType, ...more });
  assert.ok(is('Effect Monster', 'effect'));
  assert.ok(is('Tuner Monster', 'effect'));
  assert.ok(is('Ritual Effect Monster', 'ritual'));
  assert.ok(is('Synchro Tuner Monster', 'synchro'));
  assert.ok(is('Fusion Monster', 'fusion', { typeline: ['Dragon', 'Fusion', 'Effect'] }));
  // Without a typeline, its text says: more than its materials.
  assert.ok(is('Synchro Monster', 'synchro', { desc: '1 Tuner + 1 or more non-Tuner monsters\nWhen this card attacks, draw 1 card.' }));
  assert.ok(is('Fusion Monster', 'fusion', { desc: 'Must be Special Summoned with "Mask Change". Gains 100 ATK for each "HERO" monster in your GY.' }));
  assert.ok(!is('Fusion Monster', 'fusion', { desc: '"Petit Angel" + "Mystical Sheep #2"' }));
  assert.ok(!is('Fusion Monster', 'fusion', { typeline: ['Dragon', 'Fusion'], desc: 'a\nb' }));
  for (const [t, f] of [['Normal Monster', 'normal'], ['Normal Tuner Monster', 'normal'], ['Ritual Monster', 'ritual'], ['Token', 'token'], ['Trap Card', 'trap']]) assert.ok(!is(t, f), t);
  // A Gemini Monster on the field is a Normal Monster until it's Summoned again.
  const gemini = { type: 'Gemini Effect Monster', frameType: 'effect', user: 'ann', exists: true };
  assert.ok(!isEffectMonster(gemini));
  assert.ok(isEffectMonster({ ...gemini, geminiActive: true }));
});
