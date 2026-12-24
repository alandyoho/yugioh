import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTriggers } from '../shared/triggers.js';
import { parseActions, applyStep, levelOf, triggerOf } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), graveyard: [], banishedZone: [], hand: [] });
const room = () => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [] } });
const SANGAN = { id: 26202165, name: 'Sangan', type: 'Effect Monster', frameType: 'effect', level: 3, atk: 1000, def: 600, user: 'yugi', desc: 'If this card is sent from the field to the GY: Add 1 monster with 1500 or less ATK from your Deck to your hand.' };
const LIMITER = { id: 23171610, name: 'Limiter Overload', type: 'Spell Card', race: 'Normal', user: 'yugi', desc: 'If this card is sent to the Graveyard: Special Summon 1 "Speed Warrior" from your hand, Deck, or Graveyard.' };
const ROSE = { id: 73580471, name: 'Black Rose Dragon', type: 'Synchro Monster', frameType: 'synchro', level: 7, atk: 2400, def: 1800, user: 'yugi', desc: '1 Tuner + 1+ non-Tuner monsters\nWhen this card is Synchro Summoned: You can destroy all cards on the field.' };
const VINDICTIVE = { id: 45141844, name: 'Old Vindictive Magician', type: 'Flip Effect Monster', frameType: 'effect', level: 2, atk: 450, def: 600, user: 'yugi', desc: 'FLIP: Target 1 monster your opponent controls; destroy that target.' };
const GEBEB = { id: 2, name: 'Hieratic Dragon of Gebeb', type: 'Effect Monster', frameType: 'effect', level: 5, atk: 2300, def: 0, user: 'yugi', desc: 'When this card destroys an opponent\'s monster by battle and sends it to the Graveyard: Special Summon 1 Dragon-Type Normal Monster from your hand, Deck, or Graveyard, and make its ATK and DEF 0.' };
const of = (r) => r.map((t) => `${t.card.name} ${t.what}`);

test('reads what sets off an effect, with "When ..., you can" too', () => {
  assert.deepEqual(triggerOf('If this card is sent from the field to the GY: Add 1 monster'), { trigger: 'graveyard', fromField: true });
  assert.deepEqual(triggerOf('When this card is Synchro Summoned, you can Special Summon 1 monster'), { trigger: 'summoned', how: 'synchro' });
  assert.deepEqual(triggerOf('When this card is Normal Summoned: You can add 1 card'), { trigger: 'summoned', how: 'normal' });
  assert.deepEqual(triggerOf('FLIP: Target 1 monster'), { trigger: 'flip' });
  assert.equal(triggerOf('Once per turn: You can target 1 monster'), null);
  assert.equal(parseActions(ROSE).effects[0].trigger, 'summoned', 'the material line no longer eats "When this card is"');
});

test('a monster sent from the field to the graveyard; a Spell sent from the hand', () => {
  const before = room();
  before.hostBoard.m1[2] = { ...SANGAN, exists: true };
  before.hostBoard.hand = [LIMITER];
  const after = structuredClone(before);
  after.hostBoard.m1[2] = empty();
  after.hostBoard.graveyard = [{ ...SANGAN, exists: false }, { ...LIMITER, exists: false }];
  after.hostBoard.hand = [];
  const found = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual(of(found), ['Sangan was sent to the graveyard', 'Limiter Overload was sent to the graveyard']);
  assert.deepEqual(found[0].self, { side: 'mine', zone: 'graveyard', index: 0, id: SANGAN.id, card: found[0].card });
  // Sangan discarded from the hand: not from the field, so no effect.
  const b2 = room(); b2.hostBoard.hand = [SANGAN];
  const a2 = structuredClone(b2); a2.hostBoard.hand = []; a2.hostBoard.graveyard = [SANGAN];
  assert.deepEqual(of(findTriggers(b2, a2, { me: 'yugi', board: 'hostBoard' })), []);
  // The opponent's cards aren't offered to me.
  assert.deepEqual(of(findTriggers(before, after, { me: 'kaiba', board: 'guestBoard' })), []);
});

test('Synchro Summoned, flipped, and moved (nothing)', () => {
  const before = room();
  const after = structuredClone(before);
  after.hostBoard.m1[1] = { ...ROSE, exists: true, specialSummoned: true };
  assert.deepEqual(of(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' })), ['Black Rose Dragon was Special Summoned']);
  const set = room(); set.hostBoard.m1[3] = { ...VINDICTIVE, exists: true, set: true, defensePosition: true };
  const flipped = structuredClone(set); flipped.hostBoard.m1[3] = { ...flipped.hostBoard.m1[3], set: false };
  assert.deepEqual(of(findTriggers(set, flipped, { me: 'yugi', board: 'hostBoard' })), ['Old Vindictive Magician was flipped face-up']);
  const moved = structuredClone(after); moved.hostBoard.m1[4] = moved.hostBoard.m1[1]; moved.hostBoard.m1[1] = empty();
  assert.deepEqual(of(findTriggers(after, moved, { me: 'yugi', board: 'hostBoard' })), []);
  // A Synchro Monster's effect isn't offered for a Normal Summon from the hand (it can't be one anyway).
  const hand = room(); hand.hostBoard.hand = [ROSE];
  const placed = structuredClone(hand); placed.hostBoard.hand = []; placed.hostBoard.m1[1] = { ...ROSE, exists: true };
  assert.deepEqual(of(findTriggers(hand, placed, { me: 'yugi', board: 'hostBoard' })), []);
});

test('destroying a monster by battle', () => {
  const before = room();
  before.hostBoard.m1[1] = { ...GEBEB, exists: true };
  before.guestBoard.m1[2] = { id: 9, name: 'Wall', type: 'Normal Monster', atk: 1000, def: 1000, exists: true, user: 'kaiba' };
  before.duel.pendingAttack = { by: 'yugi', attackerIndex: 1, attackerId: GEBEB.id, targetIndex: 2, targetId: 9 };
  const after = structuredClone(before);
  delete after.duel.pendingAttack;
  after.guestBoard.m1[2] = empty();
  after.guestBoard.graveyard = [{ id: 9, name: 'Wall', type: 'Normal Monster', exists: false }];
  assert.deepEqual(of(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' })), ['Hieratic Dragon of Gebeb destroyed Wall by battle']);
  const bounced = structuredClone(after); bounced.guestBoard.graveyard = []; bounced.guestBoard.hand = [{ id: 9, name: 'Wall' }];
  assert.deepEqual(of(findTriggers(before, bounced, { me: 'yugi', board: 'hostBoard' })), [], 'not destroyed: returned to the hand');
});

test('Hieratic Dragon of Eset makes the Hieratics\' Levels that of a Dragon Normal Monster until the End Phase', () => {
  const eset = { id: 1, name: 'Hieratic Dragon of Eset', type: 'Effect Monster', level: 5, desc: 'Once per turn: You can target 1 face-up Dragon-Type Normal Monster on the field; the Levels of all face-up "Hieratic" monsters currently on the field become the Level of that monster, until the End Phase.' };
  const [effect] = parseActions(eset).effects;
  const [step] = effect.steps;
  assert.equal(step.do, 'level');
  const luster = { id: 5, name: 'Luster Dragon', type: 'Normal Monster', race: 'Dragon', level: 4, exists: true, user: 'yugi' };
  const su = { id: 6, name: 'Hieratic Dragon of Su', type: 'Effect Monster', race: 'Dragon', level: 5, exists: true, user: 'yugi' };
  const r = room();
  r.hostBoard.m1[1] = { ...eset, exists: true, user: 'yugi' };
  r.hostBoard.m1[2] = su;
  r.hostBoard.m1[3] = luster;
  const done = applyStep({ mine: r.hostBoard, theirs: r.guestBoard, step, picks: [{ side: 'mine', zone: 'monsters', index: 3, card: luster }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.equal(levelOf(done.mine.m1[1]), 4);
  assert.equal(levelOf(done.mine.m1[2]), 4);
  assert.equal(done.mine.m1[3].levelNow, undefined, 'not a Hieratic');
  // The End Phase ends it.
  const before = { ...r, hostBoard: done.mine };
  const ended = applyRoomRules(before, { ...structuredClone(before), duel: { ...before.duel, phase: 'end' } }, { now: 2 });
  assert.equal(levelOf(ended.hostBoard.m1[1]), 5);
  assert.equal(ended.hostBoard.m1[1].levelNow, undefined);
});
