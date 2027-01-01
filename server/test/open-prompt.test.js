import test from 'node:test';
import assert from 'node:assert/strict';

// The phone app's code isn't installed beside the server on the Pi.
const { openPrompt } = await import('../../src/utils/openPrompt.js').catch(() => ({}));
const skip = openPrompt ? false : "the phone app's code isn't here";
const of = (duel, more = {}) => openPrompt({ duel: { turn: 3, attacks: [], ...duel }, me: 'yugi', ...more });
const attack = (more) => ({ pendingAttack: { by: 'kaiba', status: 'declared', attackerIndex: 1, targetIndex: 2, ...more } });
const link = (more) => ({ pendingActivation: { by: 'kaiba', id: 5, at: 10, chain: [], ...more } });
const summon = (more) => ({ pendingSummon: { by: 'kaiba', at: 10, summons: [{ id: 7, index: 1 }], ...more } });

test('an attack, an activation and a Summon by the other player are prompts; your own are not', { skip }, () => {
  for (const pending of [attack, link, summon]) {
    assert.ok(of(pending()));
    assert.equal(of(pending({ by: 'yugi' })), null);
  }
  assert.equal(of({}), null);
});

test('your own Damage Step is a prompt, the other player\'s is not', { skip }, () => {
  assert.ok(of(attack({ by: 'yugi', status: 'damageStep' })));
  assert.equal(of(attack({ status: 'damageStep' })), null);
});

test('once you are responding, or the Chain resolves, the board is already free: nothing to minimize', { skip }, () => {
  for (const status of ['responding', 'replay', 'own']) assert.equal(of(attack({ status })), null);
  assert.equal(of(link({ passed: true })), null);
  assert.equal(of(link({ resolving: 10 })), null);
  assert.equal(of({ ...attack(), result: { winner: 'kaiba' } }), null);
});

test('the same prompt keeps its key, and a new one gets another, so it opens by itself', { skip }, () => {
  assert.equal(of(attack()), of(attack()));
  assert.equal(of(summon()), of(summon()));
  assert.notEqual(of({ ...attack(), attacks: [1] }), of({ ...attack(), attacks: [1, 1] }));
  assert.notEqual(of(link()), of(link({ at: 11 })));
  assert.notEqual(of(summon()), of(summon({ at: 11 })));
});

test('an open question comes before the response windows, and waiting ones hold them back', { skip }, () => {
  const choicePick = { title: 'Dupe Frog' };
  assert.equal(of(attack(), { choicePick, queued: 1 }), choicePick);
  assert.equal(of(attack(), { queued: 1 }), null);
});
