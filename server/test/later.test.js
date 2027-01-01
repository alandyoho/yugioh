import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laterTurn, laterEntry, applyLaterRule } from '../shared/later.js';
import { parseActions } from '../shared/card-actions.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [empty(), empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty()], graveyard: [], banishedZone: [], hand: [] });

test('laterTurn counts your and your opponent\'s turns from now', () => {
  assert.equal(laterTurn({ turn: 3, turnPlayer: 'ann' }, 'ann', { whose: 'mine', nth: 2 }), 7);
  assert.equal(laterTurn({ turn: 3, turnPlayer: 'ann' }, 'ann', { whose: 'theirs', nth: 4 }), 10);
  assert.equal(laterTurn({ turn: 4, turnPlayer: 'bob' }, 'ann', { whose: 'mine', nth: 1 }), 5);
});

test('Different Dimension Capsule: the banished card comes to the hand in the 2nd Standby Phase', () => {
  const p = parseActions({ id: 5, name: 'Different Dimension Capsule', type: 'Spell Card', race: 'Continuous', desc: 'Select 1 card from your Deck and remove it from play face-down. During your 2nd Standby Phase after activation, destroy this card and add the removed card to your hand.' });
  const steps = p.effects[0].steps;
  assert.deepEqual(steps.map((s) => s.do), ['move', 'later', 'later']);
  assert.equal(steps[0].faceDown, true);
  const duel = { turn: 3, turnPlayer: 'ann', phase: 'main1' };
  const later = [laterEntry(duel, steps[1], { me: 'ann', ids: [5], source: 'Capsule' }), laterEntry(duel, steps[2], { me: 'ann', ids: [9], source: 'Capsule' })];
  assert.equal(later[0].turn, 7);
  const host = board();
  host.st[0] = { id: 5, name: 'Different Dimension Capsule', exists: true, user: 'ann' };
  host.banishedZone = [{ id: 9, name: 'Exodia', set: true, user: 'ann' }];
  const room = (turn, phase) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: board(), duel: { turn, turnPlayer: 'ann', phase, later } });
  // Turn 5 (the 1st Standby): nothing yet.
  assert.equal(applyLaterRule(room(5, 'draw'), room(5, 'standby')).duel.later.length, 2);
  const after = applyLaterRule(room(7, 'draw'), room(7, 'standby'));
  assert.equal(after.duel.later.length, 0);
  assert.equal(after.hostBoard.st[0].card.exists, false);
  assert.deepEqual(after.hostBoard.graveyard.map((c) => c.name), ['Different Dimension Capsule']);
  assert.deepEqual(after.hostBoard.hand.map((c) => c.name), ['Exodia']);
});

test('End Phase delays on a Summon: Iron Call, Fire Ant Ascator, Madolche Anjelly, Rescue Rabbit', () => {
  const iron = parseActions({ name: 'Iron Call', type: 'Spell Card', race: 'Normal', desc: 'If you control a Machine monster: Target 1 Level 4 or lower Machine monster in your GY; Special Summon that target, but its effects are negated, also destroy it during the End Phase.' });
  assert.equal(iron.effects[0].steps.find((s) => s.to === 'field').endPhase, 'destroy');
  assert.deepEqual(iron.left, []);
  const ant = parseActions({ name: 'Fire Ant Ascator', type: 'Effect Monster', desc: 'When this card is destroyed by battle and sent to the GY: You can target 1 Level 5 monster in your GY; Special Summon that target, but its effects are negated, also send it to the GY during the End Phase of this turn.' });
  assert.equal(ant.effects[0].steps.find((s) => s.to === 'field').endPhase, 'send');
  const anj = parseActions({ name: 'Anjelly (its wording)', type: 'Effect Monster', desc: 'You can Tribute this card; Special Summon 1 "Madolche" monster from your Deck, but shuffle it into the Deck during the End Phase of your next turn.' });
  const s = anj.effects[0].steps.find((st) => st.to === 'field');
  assert.equal(s.endPhase, 'deck');
  assert.equal(s.endPhaseTurn, 'yourNext');
  const rabbit = parseActions({ name: 'Rescue Rabbit', type: 'Effect Monster', desc: 'You can banish this face-up card you control; Special Summon 2 Level 4 or lower Normal Monsters with the same name from your Deck, but destroy them during the End Phase.' });
  const sum = rabbit.effects[0].steps.find((st) => st.to === 'field');
  assert.equal(sum.pick.sameName, true);
  assert.equal(sum.endPhase, 'destroy');
  assert.equal(rabbit.effects[0].steps[0].cost, true);
});

test('"the same number of" uses what the step before moved (Brionac, Delg, Big Wave Small Wave)', async () => {
  const { withCount, movedNone, MOVED_N } = await import('../shared/card-actions.js');
  const b = parseActions({ name: 'Brionac, Dragon of the Ice Barrier', type: 'Synchro Monster', desc: 'You can discard any number of cards to the GY, then target the same number of cards your opponent controls; return those cards to the hand. You can only use this effect of "Brionac, Dragon of the Ice Barrier" once per turn.' });
  const ret = b.effects[0].steps.find((s) => s.pick && s.pick.n === MOVED_N);
  assert.ok(ret, 'the return step counts the discards');
  assert.equal(withCount(ret, {}, [], 2).pick.n, 2);
  assert.equal(movedNone(withCount(ret, {}, [], 0)), true);
  const delg = parseActions({ name: 'Delg the Dark Monarch', type: 'Effect Monster', desc: 'When this card is Normal or Special Summoned: You can target up to 2 cards in your opponent\'s Graveyard; banish that target(s), then send the same number of cards from the top of their Deck to the Graveyard.' });
  const mill = delg.effects[0].steps.find((s) => s.do === 'millTheirs');
  assert.equal(withCount(mill, {}, [], 1).n, 1);
});

test('die results: only the part for the face rolled runs (Zorc, Blind Destruction), and Gatling Dragon counts heads', async () => {
  const { tossFor, MOVED_N } = await import('../shared/card-actions.js');
  const zorc = parseActions({ name: 'Dark Master - Zorc', type: 'Ritual Effect Monster', desc: 'Once per turn: You can roll a six-sided die, then destroy all monsters your opponent controls if you roll 1 or 2, destroy 1 monster your opponent controls if you roll 3, 4 or 5, or destroy all monsters you control if you roll 6.' });
  const steps = zorc.effects[0].steps;
  assert.equal(steps[0].do, 'die');
  assert.deepEqual(steps.slice(1).map((s) => s.ifRoll), [[1, 2], [3, 4, 5], [6]]);
  const blind = parseActions({ name: 'Blind Destruction', type: 'Spell Card', race: 'Continuous', desc: 'Once per turn, during your Standby Phase: Roll a six-sided die. If the result is 1-5, destroy all monsters on the field with the same Level as the number rolled. If it is 6, destroy all Level 6 and higher monsters on the field.' });
  assert.deepEqual(blind.left, []);
  const lv = blind.effects[0].steps.find((s) => s.pick && s.pick.levelOfRemoved);
  assert.deepEqual(lv.ifRoll, [1, 2, 3, 4, 5]);
  const roll = tossFor({ do: 'die', unless: [] }, () => 0.5);
  assert.equal(roll.roll, 4);
  assert.equal(roll.ok, true);
  const gat = parseActions({ name: 'Gatling Dragon', type: 'Fusion Monster', desc: '"Barrel Dragon" + "Blowback Dragon" Once per turn: You can toss a coin 3 times and destroy as many monsters on the field as possible, but not more than the number of heads.' });
  const [coin, destroy] = gat.effects[0].steps;
  assert.equal(coin.atLeast, 0);
  assert.equal(destroy.pick.n, MOVED_N);
  let i = 0;
  assert.equal(tossFor(coin, () => [0.1, 0.9, 0.2][i++]).count, 2);
});

test('both-player summon and Trap limits (Power Filter, Tyrant\'s Tummyache, Discord, Royal Prison, Jinzo - Lord)', async () => {
  const { fieldRuleProblems } = await import('../shared/field-rules.js');
  const empty = () => ({ card: { exists: false } });
  const b = () => ({ m1: [empty(), empty(), empty(), empty(), empty()], st: [empty(), empty(), empty(), empty(), empty()] });
  const with_ = (desc) => { const h = b(); h.st[0] = { card: { id: 1, name: 'R', type: 'Trap Card', race: 'Continuous', desc, exists: true, user: 'ann' } }; return { host: 'ann', opponent: 'bob', hostBoard: h, guestBoard: b(), duel: { turn: 2, phase: 'main1' } }; };
  const mon = (x) => ({ name: 'x', type: 'Effect Monster', level: 4, atk: 1500, ...x });
  assert.equal(fieldRuleProblems(with_('Neither player can Special Summon monsters with 1000 or less ATK.'), 'bob', { kind: 'special', card: mon({ atk: 1000 }) }).length, 1);
  assert.equal(fieldRuleProblems(with_('Neither player can Special Summon monsters with 1000 or less ATK.'), 'bob', { kind: 'special', card: mon({ atk: 1100 }) }).length, 0);
  assert.equal(fieldRuleProblems(with_('Neither player can Special Summon a Level 6 or higher monster.'), 'ann', { kind: 'special', card: mon({ level: 6 }) }).length, 1);
  assert.equal(fieldRuleProblems(with_('Neither player can Synchro Summon.'), 'bob', { kind: 'special', card: mon({ type: 'Synchro Monster' }) }).length, 1);
  assert.equal(fieldRuleProblems(with_('Monsters cannot be Special Summoned from the Graveyard.'), 'bob', { kind: 'special', card: mon(), from: 'graveyard' }).length, 1);
  assert.equal(fieldRuleProblems(with_('Monsters cannot be Special Summoned from the Graveyard.'), 'bob', { kind: 'special', card: mon(), from: 'hand' }).length, 0);
  assert.equal(fieldRuleProblems(with_('Trap Cards cannot be activated and the effects of all Trap Cards on the field are negated.'), 'bob', { kind: 'activate', card: { name: 'x', type: 'Trap Card', race: 'Normal' } }).length, 1);
});

test('Special Summon procedures: pairs, returning to the hand with an exception, paying LP', () => {
  const aussa = parseActions({ name: 'Familiar-Possessed - Aussa', type: 'Effect Monster', desc: 'You can Special Summon this card (from your hand or Deck) by sending 1 face-up "Aussa the Earth Charmer" and 1 face-up EARTH monster you control to the GY.' });
  const s = aussa.effects[0].steps;
  assert.deepEqual(aussa.effects[0].from, ['hand', 'deck']);
  assert.deepEqual(s.map((x) => x.to), ['graveyard', 'graveyard', 'field']);
  assert.equal(s[0].pick.filter.named, 'Aussa the Earth Charmer');
  assert.equal(s[1].pick.filter.attribute, 'EARTH');
  const grapha = parseActions({ name: 'Grapha, Dragon Lord of Dark World', type: 'Effect Monster', desc: 'You can Special Summon this card (from your Graveyard) by returning 1 "Dark World" monster you control to the hand, except "Grapha, Dragon Lord of Dark World".' });
  const g = grapha.effects[0].steps;
  assert.equal(g[0].to, 'hand');
  assert.equal(g[0].pick.filter.except, 'Grapha, Dragon Lord of Dark World');
  const lord = parseActions({ name: 'Garbage Lord', type: 'Effect Monster', desc: 'You can Special Summon this card (from your hand) by paying 2000 Life Points.' });
  assert.deepEqual(lord.effects[0].steps[0], { do: 'lp', who: 'me', amount: -2000, cost: true });
});

test('Xyz Material conditions: filters, Tiras, Abyssgaios', async () => {
  const { matchesFilter, materialNeedsProblem } = await import('../shared/card-actions.js');
  const { lastingRuleOf } = await import('../shared/lasting-rules.js');
  const storm = parseActions({ name: 'Galaxy Storm', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 face-up Xyz Monster on the field that has no Xyz Material; destroy that target.' });
  const f = storm.effects[0].steps[0].pick.filter;
  assert.equal(f.noMaterial, true);
  assert.equal(matchesFilter({ name: 'U', type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [] }, f), true);
  assert.equal(matchesFilter({ name: 'U', type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [{ name: 'm' }] }, f), false);
  const tiras = parseActions({ name: 'Tiras, Keeper of Genesis', type: 'XYZ Monster', desc: '2 Level 5 monsters\nThis card cannot be destroyed by card effects. This card\'s effects can only be applied/resolved while it has Xyz Material. During each of your opponent\'s End Phases: Detach 1 Xyz Material from this card.' });
  assert.ok(tiras.effects.every((e) => e.materialNeeds));
  assert.match(materialNeedsProblem(tiras.effects[0], { name: 'Tiras', xyzMaterials: [] }), /Xyz Material/);
  assert.equal(materialNeedsProblem(tiras.effects[0], { name: 'Tiras', xyzMaterials: [{ name: 'm' }] }), null);
  assert.equal(lastingRuleOf('While this face-up card has Xyz Material, Level 5 or higher monsters cannot attack.')[0].whileMaterial, true);
});

test('names, Types and Levels: name aliases, the Level of the card chosen before', async () => {
  const { matchesFilter, withCount } = await import('../shared/card-actions.js');
  const h2 = { name: 'Harpie Lady 2', type: 'Effect Monster', desc: '(This card\'s name is always treated as "Harpie Lady".) Negate the effects of Flip monsters this card destroys by battle.' };
  assert.equal(matchesFilter(h2, { named: 'Harpie Lady', exactName: true }), true);
  assert.equal(matchesFilter(h2, { names: ['Harpie Lady'] }), true);
  const v = parseActions({ name: 'Vanadis of the Nordic Ascendant', type: 'Tuner Monster', desc: 'Once per turn: You can send 1 "Nordic" monster from your Deck to the GY; this card\'s Level becomes the Level of that monster, until the end of this turn.' });
  const lv = v.effects[0].steps.find((s) => s.do === 'level');
  assert.equal(lv.levelOfLast, true);
  assert.equal(withCount(lv, {}, [{ card: { name: 'Nordic', level: 3 } }], 1).set, 3);
});

test('negating activations: Naturia\'s two Tributes, Xyz Block\'s detach from any Xyz Monster', async () => {
  const { readActivationResponse } = await import('../shared/negation-reader.js');
  const sun = readActivationResponse({ name: 'Naturia Sunflower', type: 'Effect Monster', desc: 'You can Tribute this card and 1 "Naturia" monster to negate the activation of an effect of an Effect Monster your opponent controls, and destroy it.' });
  assert.equal(sun.tributeSelf, true);
  assert.equal(sun.tribute.filter.named, 'Naturia');
  assert.deepEqual(sun.kinds, ['monster']);
  const block = readActivationResponse({ name: 'Xyz Block', type: 'Trap Card', race: 'Counter', desc: 'When your opponent activates a monster effect: Detach 1 Xyz Material from a monster you control; negate the activation, and if you do, destroy that monster.' });
  assert.equal(block.detachAny, 1);
  assert.equal(block.destroyMonster, true);
});

test('revealing from the hand: a cost that shows the cards (High Priestess of Prophecy, Infernity Archfiend)', () => {
  const hp = parseActions({ name: 'High Priestess of Prophecy', type: 'Effect Monster', desc: 'You can reveal 3 "Spellbook" Spells in your hand; Special Summon this card from your hand.' });
  const [rev, sum] = hp.effects[0].steps;
  assert.equal(rev.do, 'choose');
  assert.equal(rev.reveal, true);
  assert.equal(rev.pick.n, 3);
  assert.deepEqual(rev.pick.from, ['hand']);
  assert.equal(sum.to, 'field');
  const inf = parseActions({ name: 'Infernity Archfiend', type: 'Effect Monster', desc: 'When you draw this card, if you have no other cards in your hand: You can reveal this card; Special Summon this card from your hand.' });
  assert.deepEqual(inf.effects[0].steps.map((s) => s.do), ['move']);
});

test('material limits: archetypes, Types, Fusion, and the Dustons', async () => {
  const { materialBlock } = await import('../shared/restrictions.js');
  const t = (desc, kind, summoning) => materialBlock({ name: 'M', type: 'Effect Monster', desc }, kind, summoning);
  assert.equal(t('Cannot be used as a Synchro Material, except for the Synchro Summon of a "Majestic" monster.', 'synchro', { name: 'Majestic Star Dragon' }), null);
  assert.match(t('Cannot be used as a Synchro Material, except for the Synchro Summon of a "Majestic" monster.', 'synchro', { name: 'Stardust Dragon' }), /Majestic/);
  assert.match(t('This card cannot be used as an Xyz Material, except for the Xyz Summon of a Warrior-Type monster.', 'xyz', { race: 'Dragon' }), /Warrior/);
  assert.match(t('This card cannot be used as a Fusion Material Monster.', 'fusion', {}), /Fusion Material/);
  assert.match(t('Cannot be used as a Fusion, Synchro, or Xyz Material for a Summon.', 'synchro', {}), /Synchro Material/);
  assert.equal(t('Ordinary text.', 'fusion', {}), null);
});
