import test from 'node:test';
import assert from 'node:assert/strict';
import { stepProblems, triggerProblems, STEPS } from '../shared/step-shapes.js';
import { parseActions, describeStep } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { loadLibrary, NO_LIBRARY } from './support/library.js';

const library = loadLibrary();
const all = (effects) => (effects || []).flatMap((e) => [...triggerProblems(e), ...(e.steps || []).flatMap((s) => stepProblems(s))]);

test('misspelt settings, wrong types and unknown values are caught', () => {
  const pick = { from: ['monsters'], side: 'mine', filter: { kind: 'monster', race: 'Machine' }, n: 1 };
  assert.deepEqual(stepProblems({ do: 'move', pick, to: 'hand' }), []);
  assert.deepEqual(stepProblems({ do: 'mvoe' }), ['unknown step "mvoe"']);
  assert.deepEqual(stepProblems({ do: 'move', pick, to: 'hnad' }), ['move.to: unknown value "hnad"']);
  assert.deepEqual(stepProblems({ do: 'position', pick, to: 'switch' }), ['position.to: unknown value "switch"']);
  assert.deepEqual(triggerProblems({ trigger: 'equippedBattle' }), ['trigger: unknown value "equippedBattle"']);
  assert.deepEqual(stepProblems({ do: 'draw', n: 1, nn: 2 }), ['draw: unknown "nn"']);
  assert.deepEqual(stepProblems({ do: 'theirStep', step: { do: 'move', to: 'hand', pick: { ...pick, side: 'yours', filter: { race: 'Machine-Type', facUp: true } } } }), [
    'theirStep.move.pick.side: unknown value "yours"', 'theirStep.move.pick.filter: unknown "facUp"',
    'theirStep.move.pick.filter.race: unknown value "Machine-Type"']);
});

test('every handler that writes its effects out uses known steps', () => {
  const wrong = Object.entries(HANDLERS).flatMap(([name, h]) => all(h.effects).map((p) => `${name}: ${p}`));
  assert.deepEqual(wrong, []);
});

test('every handler step can be put into words', () => {
  const odd = Object.entries(HANDLERS).flatMap(([name, h]) => (h.effects || []).flatMap((e) => e.steps.map((s) => [name, describeStep(s)])))
    .filter(([, words]) => !words || /undefined|NaN/.test(words)).map((x) => x.join(': '));
  assert.deepEqual(odd, []);
});

test('every step read from every card has a known shape, and every shape is used', { skip: !library && NO_LIBRARY }, () => {
  const used = new Set();
  const note = (s) => { used.add(s.do); if (s.step) note(s.step); };
  const wrong = library.flatMap((c) => {
    const { effects } = parseActions(c);
    effects.forEach((e) => (e.steps || []).forEach(note));
    return all(effects).map((p) => `${c.name}: ${p}`);
  });
  assert.deepEqual(wrong.slice(0, 20), []);
  assert.deepEqual(Object.keys(STEPS).filter((k) => !used.has(k)), []);
});
