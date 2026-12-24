import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, describeStep, isNegated, FIELD_ONLY } from '../shared/card-actions.js';
import { parseStatEffects } from '../shared/stats.js';
import { rulesOf, restrictionLabels } from '../shared/restrictions.js';
import { applyNegationRule, applyRoomRules } from '../src/rules.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (host, guest, turn = 3) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn, turnPlayer: 'ann', phase: 'main1', log: [] } });
const veiler = { id: 97268402, name: 'Effect Veiler', type: 'Tuner Effect Monster', race: 'Spellcaster',
  desc: "During your opponent's Main Phase (Quick Effect): You can send this card from your hand to the GY, then target 1 Effect Monster your opponent controls; negate the effects of that face-up monster your opponent controls, until the end of this turn." };
const obelisk = { id: 1, name: 'Spirit Guard', type: 'Effect Monster', race: 'Warrior', atk: 1000, def: 1000, user: 'bob', exists: true,
  desc: 'This card cannot be destroyed by battle. You can discard 1 card; draw 1 card.' };

test('Effect Veiler negates a face-up monster until the end of the turn', () => {
  const [effect] = parseActions(veiler).effects;
  assert.deepEqual(effect.steps.map(describeStep), ['Send this card to the graveyard', 'Negate the effects of 1 face-up Effect monster your opponent controls until the end of this turn']);
  const theirs = empty(); theirs.m1[2] = obelisk;
  const step = effect.steps[1];
  const r = applyStep({ mine: empty(), theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 2, card: obelisk }], me: 'ann', opponent: 'bob', turn: 3 });
  const hit = r.theirs.m1[2];
  assert.equal(hit.negated, 3);
  assert.ok(isNegated(hit));
  assert.equal(parseActions(hit).effects.length, 0);
  assert.deepEqual(rulesOf(hit).always, {});
  assert.ok(restrictionLabels(hit, 3).includes('Negated'));
  // The next turn, it's back.
  const later = applyNegationRule({ ...room(empty(), r.theirs, 4) });
  assert.equal(later.guestBoard.m1[2].negated, undefined);
  assert.ok(FIELD_ONLY.includes('negated'));
});

test('a monster summoned "but its effects are negated" stays negated until it leaves', () => {
  const junk = { id: 63977008, name: 'Junk Synchron', type: 'Tuner Effect Monster',
    desc: 'When this card is Normal Summoned: You can target 1 Level 2 or lower monster in your GY; Special Summon it in Defense Position, but its effects are negated.' };
  const step = parseActions(junk).effects[0].steps.find((s) => s.to === 'field');
  assert.equal(step.negateSummoned, true);
  const mine = empty(); const pick = { id: 2, name: 'Sangan', type: 'Effect Monster', level: 3, desc: 'If this card is sent from the field to the GY: Add 1 monster with 1500 or less ATK from your Deck to your hand.' };
  mine.graveyard = [pick];
  const r = applyStep({ mine, theirs: empty(), step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: pick }], me: 'ann', opponent: 'bob', turn: 3 });
  const placed = r.mine.m1.find((c) => c && c.id === 2);
  assert.equal(placed.negated, true);
  const later = applyNegationRule(room(r.mine, empty(), 9));
  assert.equal(later.hostBoard.m1.find((c) => c && c.id === 2).negated, true);
});

test('Skill Drain negates every face-up monster while it is face-up', () => {
  const drain = { id: 82732705, name: 'Skill Drain', type: 'Trap Card', race: 'Continuous', exists: true, set: false, user: 'ann',
    desc: 'Activate by paying 1000 LP. Negate the effects of all face-up monsters while they are face-up on the field (but their effects can still be activated).' };
  assert.deepEqual(parseActions(drain).left, []);
  const mine = empty(); mine.st[1] = drain;
  const theirs = empty(); theirs.m1[2] = obelisk; theirs.m1[3] = { ...obelisk, id: 5, set: true };
  const before = room(mine, theirs);
  const out = applyRoomRules(before, structuredClone(before));
  assert.equal(out.guestBoard.m1[2].negated, 'Skill Drain');
  assert.equal(out.guestBoard.m1[3].negated, undefined, 'face-down monsters are not');
  const gone = structuredClone(out); gone.hostBoard.st[1] = null;
  assert.equal(applyRoomRules(out, gone).guestBoard.m1[2].negated, undefined);
});

test('a negated Gemini-like stat change and Veiler on a Set card do nothing', () => {
  const booster = { id: 6, name: 'Booster', type: 'Effect Monster', user: 'bob', exists: true, desc: 'All Warrior monsters you control gain 500 ATK.' };
  assert.ok(parseStatEffects(booster).length > 0);
  assert.equal(parseStatEffects({ ...booster, negated: 3 }).length, 0);
  const theirs = empty(); theirs.m1[2] = { ...obelisk, set: true };
  const step = parseActions(veiler).effects[0].steps[1];
  const r = applyStep({ mine: empty(), theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 2, card: theirs.m1[2] }], me: 'ann', opponent: 'bob', turn: 3 });
  assert.equal(r.theirs.m1[2].negated, undefined);
});

test('timing: Effect Veiler only during the opponent\'s Main Phase', async () => {
  const { parseActions, timingProblem } = await import('../shared/card-actions.js');
  const veiler = { name: 'Effect Veiler', type: 'Tuner Monster', desc: "During your opponent's Main Phase (Quick Effect): You can send this card from your hand to the GY, then target 1 Effect Monster your opponent controls; negate the effects of that face-up monster your opponent controls, until the end of this turn." };
  const [e] = parseActions(veiler).effects;
  assert.deepEqual(e.timing, { turn: 'opponent', phases: ['main1', 'main2'] });
  assert.match(timingProblem(e, { turnPlayer: 'ann', phase: 'main1' }, 'ann'), /opponent's Main Phase/);
  assert.equal(timingProblem(e, { turnPlayer: 'bob', phase: 'main2' }, 'ann'), null);
  assert.ok(timingProblem(e, { turnPlayer: 'bob', phase: 'battle' }, 'ann'));
});

test('when Spells and Traps can be activated', async () => {
  const { activationTimingProblem: p } = await import('../shared/card-actions.js');
  const mine = { turn: 4, turnPlayer: 'ann', phase: 'main1' };
  const theirs = { turn: 5, turnPlayer: 'bob', phase: 'battle' };
  const mst = { name: 'Mystical Space Typhoon', type: 'Spell Card', race: 'Quick-Play', setTurn: 4 };
  const pot = { name: 'Pot of Greed', type: 'Spell Card', race: 'Normal', setTurn: 2 };
  const trap = { name: 'Mirror Force', type: 'Trap Card', race: 'Normal', setTurn: 5 };
  assert.equal(p(mst, { from: 'field', duel: theirs, me: 'ann' }), null);
  assert.match(p(mst, { from: 'hand', duel: theirs, me: 'ann' }), /only be activated from the hand during your own turn/);
  assert.equal(p(mst, { from: 'hand', duel: { ...mine, phase: 'battle' }, me: 'ann' }), null);
  assert.match(p({ ...mst, setTurn: 5 }, { from: 'field', duel: theirs, me: 'ann' }), /set this turn/);
  assert.match(p(pot, { from: 'field', duel: theirs, me: 'ann' }), /only be activated during your own Main Phase/);
  assert.match(p(pot, { from: 'hand', duel: { ...mine, phase: 'battle' }, me: 'ann' }), /Main Phase/);
  assert.equal(p(pot, { from: 'hand', duel: mine, me: 'ann' }), null);
  assert.match(p(trap, { from: 'field', duel: theirs, me: 'ann' }), /the turn it was set/);
  assert.equal(p(trap, { from: 'field', duel: theirs, me: 'ann', temple: true }), null);
  assert.equal(p({ ...trap, setTurn: 4 }, { from: 'field', duel: theirs, me: 'ann' }), null);
});

test('older FLIP wordings: Select …, top cards of the Deck, face-down Special Summons', async () => {
  const { parseActions, describeStep } = await import('../shared/card-actions.js');
  const read = (desc) => parseActions({ id: Math.random(), name: 'X', type: 'Flip Effect Monster', desc }).effects.map((e) => e.steps.map(describeStep).join('; '));
  assert.deepEqual(read("FLIP: Select 1 monster on the field and return it to its owner's hand."), ['Return 1 monster on the field to the hand']);
  assert.deepEqual(read('FLIP: Select 1 Defense Position monster on your opponent\'s side of the field and change it to Attack Position.'), ['Change 1 Defense Position monster your opponent controls to Attack Position']);
  assert.deepEqual(read('FLIP: Send the top 3 cards of your Deck to the GY.'), ['Send the top 3 cards of your Deck to the graveyard']);
  assert.deepEqual(read('FLIP: You can Special Summon 1 Level 3 or lower Beast monster from your Deck in face-down Defense Position.'), ['Special Summon 1 Level 3 or lower Beast monster from your Deck in face-down Defense Position']);
});

test('"you can" parts of an effect are optional steps', async () => {
  const { parseActions } = await import('../shared/card-actions.js');
  const steps = (desc) => parseActions({ id: Math.random(), name: 'X', type: 'Flip Effect Monster', desc }).effects.map((e) => e.steps.map((s) => !!s.optional));
  assert.deepEqual(steps('FLIP: Apply these effects (simultaneously). ● You can destroy 1 card on the field. ● Send the top 3 cards of your Deck to the GY.'), [[true, false]]);
  assert.deepEqual(steps('FLIP: Destroy 1 card on the field, then you can send the top 3 cards of your Deck to the GY.'), [[false, true]]);
  assert.deepEqual(steps('You can discard 1 card; draw 1 card.'), [[false, false]]);
});
