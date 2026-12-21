import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, describeStep, candidates, applyStep, parseWhich, leavesAfterUse, fusionMaterials, matchesFilter, effectsUsableFrom, parseCount, countOf } from '../shared/card-actions.js';

const card = (name, type, desc, extra = {}) => ({ id: name.length * 13 + desc.length, name, type, desc, ...extra });
const steps = (c) => parseActions(c).steps.map(describeStep);

test('reads the common staples', () => {
  assert.deepEqual(steps(card('Pot of Greed', 'Spell Card', 'Draw 2 cards.', { race: 'Normal' })), ['Draw 2 cards']);
  assert.deepEqual(steps(card('Monster Reborn', 'Spell Card', 'Target 1 monster in either GY; Special Summon it.', { race: 'Normal' })), ['Special Summon 1 monster from either graveyard']);
  assert.deepEqual(steps(card('Raigeki', 'Spell Card', 'Destroy all monsters your opponent controls.')), ['Destroy all monsters your opponent controls']);
  assert.deepEqual(steps(card('MST', 'Spell Card', 'Target 1 Spell/Trap on the field; destroy that target.')), ['Destroy 1 Spell/Trap on the field']);
  assert.deepEqual(steps(card('Reinforcement', 'Spell Card', 'Add 1 Level 4 or lower Warrior monster from your Deck to your hand.')), ['Add 1 Level 4 or lower Warrior monster from your Deck to your hand']);
  assert.deepEqual(steps(card('Upstart Goblin', 'Spell Card', 'Draw 1 card, then your opponent gains 1000 LP.')), ['Draw 1 card', 'Your opponent gains 1000 LP']);
  assert.deepEqual(steps(card('Graceful Charity', 'Spell Card', 'Draw 3 cards, then discard 2 cards.')), ['Draw 3 cards', 'Discard 2 cards']);
});

test('keeps separate effects apart and leaves what it cannot read', () => {
  const mimic = parseActions(card('Dark Mimic LV1', 'Flip Effect Monster', 'FLIP: Draw 1 card. Once per turn, during your Standby Phase: You can send this card to the GY; Special Summon 1 "Dark Mimic LV3" from your hand or Deck.'));
  assert.equal(mimic.effects.length, 2);
  assert.deepEqual(mimic.effects[0].steps.map(describeStep), ['Draw 1 card']);
  const teleport = parseActions(card('Emergency Teleport', 'Spell Card', 'Special Summon 1 Level 3 or lower Psychic-Type monster from your hand or Deck, but banish it during the End Phase of this turn.'));
  assert.equal(teleport.effects[0].note, 'But banish it during the End Phase of this turn');
  assert.deepEqual(parseActions(card('Veiler', 'Effect Monster', 'During your opponent\'s Main Phase (Quick Effect): You can send this card from your hand to the GY, then target 1 Effect Monster your opponent controls; negate the effects of that face-up monster.')).steps, []);
  assert.equal(parseWhich('1 Ritual Monster or 1 Ritual Spell'), null);
});

const mon = (name, user, extra = {}) => ({ id: name.length, name, type: 'Normal Monster', frameType: 'normal', race: 'Warrior', atk: 1500, def: 1000, level: 4, user, exists: true, set: false, defensePosition: false, ...extra });
const empty = () => ({ card: { exists: false } });
const board = (m1 = [], extra = {}) => ({ m1: [null, ...[0, 1, 2, 3, 4].map((i) => m1[i] || empty())], st: [null, ...[0, 1, 2, 3, 4, 5].map(() => empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...extra });

test('Monster Reborn takes a monster from the opponent\'s graveyard to my field', () => {
  const step = parseActions(card('Monster Reborn', 'Spell Card', 'Target 1 monster in either GY; Special Summon it.')).steps[0];
  const mine = board();
  const theirs = board([], { graveyard: [{ ...mon('Battle Ox', 'kaiba'), exists: false }] });
  const options = candidates({ mine, theirs, step });
  assert.equal(options.length, 1);
  const r = applyStep({ mine, theirs, step, picks: options, me: 'yugi', opponent: 'kaiba', position: 'defense' });
  assert.equal(r.theirs.graveyard.length, 0);
  assert.equal(r.mine.m1[1].name, 'Battle Ox');
  assert.equal(r.mine.m1[1].defensePosition, true);
});

test('destroying sends each card to its owner\'s graveyard', () => {
  const step = parseActions(card('Dark Hole', 'Spell Card', 'Destroy all monsters on the field.')).steps[0];
  const mine = board([mon('Celtic Guardian', 'yugi')]);
  const theirs = board([mon('Battle Ox', 'kaiba'), mon('Stolen', 'yugi')]);
  const r = applyStep({ mine, theirs, step, picks: candidates({ mine, theirs, step }), me: 'yugi', opponent: 'kaiba' });
  assert.deepEqual(r.mine.graveyard.map((c) => c.name).sort(), ['Celtic Guardian', 'Stolen']);
  assert.deepEqual(r.theirs.graveyard.map((c) => c.name), ['Battle Ox']);
  assert.ok([1, 2, 3, 4, 5].every((i) => !r.mine.m1[i].exists && !r.theirs.m1[i].exists));
  assert.equal(leavesAfterUse({ type: 'Spell Card', race: 'Normal' }), true);
  assert.equal(leavesAfterUse({ type: 'Spell Card', race: 'Continuous' }), false);
});

test('a card the step is used on can be "this card"', () => {
  const step = parseActions(card('Cyber Dragon', 'Effect Monster', 'If only your opponent controls a monster, you can Special Summon this card (from your hand).')).steps[0];
  const me = mon('Cyber Dragon', 'yugi', { exists: false });
  const mine = board([], { hand: [me] });
  const options = candidates({ mine, theirs: board(), step, self: { side: 'mine', zone: 'hand', index: 0, id: me.id, card: me } });
  const r = applyStep({ mine, theirs: board(), step, picks: options, me: 'yugi', opponent: 'kaiba', position: 'attack' });
  assert.equal(r.mine.hand.length, 0);
  assert.equal(r.mine.m1[1].name, 'Cyber Dragon');
});

test('reads names left out, Tuners, Tributes and summoning procedures', () => {
  const secrets = parseActions({ id: 1, name: 'Spellbook of Secrets', type: 'Spell Card', desc: 'Add 1 "Spellbook" card from your Deck to your hand, except "Spellbook of Secrets". You can only activate 1 "Spellbook of Secrets" per turn.' });
  assert.equal(secrets.left.length, 0);
  assert.equal(secrets.steps[0].pick.filter.except, 'Spellbook of Secrets');
  assert.equal(matchesFilter({ name: 'Spellbook of Secrets', type: 'Spell Card' }, secrets.steps[0].pick.filter), false);
  assert.equal(describeStep(secrets.steps[0]), 'Add 1 "Spellbook" card from your Deck to your hand, except "Spellbook of Secrets"');

  const consonance = parseActions({ id: 2, name: 'Cards of Consonance', type: 'Spell Card', desc: 'Discard 1 Dragon Tuner with 1000 or less ATK; draw 2 cards.' });
  assert.deepEqual(consonance.steps.map((s) => s.do), ['move', 'draw']);
  assert.equal(consonance.steps[0].pick.filter.frame, 'tuner');

  const lonefire = parseActions({ id: 3, name: 'Lonefire Blossom', type: 'Effect Monster', desc: 'Once per turn: You can Tribute 1 face-up Plant monster; Special Summon 1 Plant monster from your Deck.' });
  assert.equal(lonefire.left.length, 0);
  assert.ok(lonefire.steps[0].tribute && lonefire.steps[0].cost);
  assert.deepEqual(lonefire.steps[0].pick.from, ['monsters']);

  const redEyes = parseActions({ id: 4, name: 'Red-Eyes Darkness Metal Dragon', type: 'Effect Monster', desc: 'You can Special Summon this card (from your hand) by banishing 1 face-up Dragon monster you control. You can only Special Summon "Red-Eyes Darkness Metal Dragon" once per turn this way.' });
  assert.equal(redEyes.left.length, 0);
  assert.deepEqual(redEyes.steps.map((s) => s.to), ['banished', 'field']);
  assert.ok(redEyes.steps[1].pick.self);
});

test('reads damage to each player and a choice of effects', () => {
  const each = parseActions({ id: 5, name: 'Each', type: 'Spell Card', desc: 'Inflict 500 damage to each player.' });
  assert.deepEqual(each.steps.map((s) => [s.who, s.amount]), [['me', -500], ['opponent', -500]]);

  const ravine = parseActions({ id: 6, name: 'Dragon Ravine', type: 'Spell Card', desc: 'Once per turn: You can discard 1 card, then activate 1 of these effects; ● Add 1 Level 4 or lower "Dragunity" monster from your Deck to your hand. ● Send 1 Dragon monster from your Deck to the GY.' });
  assert.equal(ravine.effects.length, 2);
  assert.ok(ravine.effects.every((e) => e.steps[0].cost && e.steps.length === 2));
  assert.equal(ravine.effects[1].steps[1].to, 'graveyard');

  const bls = parseActions({ id: 7, name: 'BLS', type: 'Effect Monster', desc: 'Once per turn, you can activate 1 of these effects. ● Target 1 monster on the field; banish it. This card cannot attack the turn this effect is activated. ● If this attacking card destroys an opponent\'s monster, it can make a second attack.' });
  assert.equal(bls.effects.length, 1);
  assert.equal(bls.effects[0].steps[0].to, 'banished');
  assert.match(bls.effects[0].note, /cannot attack/);
});

test('reads Fusion Summons and Fusion Materials', () => {
  const poly = parseActions({ id: 8, name: 'Polymerization', type: 'Spell Card', desc: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' });
  assert.equal(poly.left.length, 0);
  assert.equal(poly.steps[0].do, 'fusion');
  assert.deepEqual(poly.steps[0].materials, { from: ['hand', 'monsters'], side: 'mine' });
  assert.deepEqual(fusionMaterials({ desc: '"Dark Magician" + "Buster Blader"\nThis card gains 500 ATK...' }), { text: '"Dark Magician" + "Buster Blader"', count: 2, upTo: false });
  assert.equal(fusionMaterials({ desc: '2+ "Elemental HERO" monsters\nMust be Fusion Summoned.' }).upTo, true);
});

test('knows where each effect is used from', () => {
  const from = (desc, type = 'Effect Monster') => parseActions({ id: desc.length * 3 + type.length, name: `x${desc.length}`, type, desc }).effects.map((e) => e.from.join('+'));
  assert.deepEqual(from('If only your opponent controls a monster, you can Special Summon this card (from your hand).'), ['hand']);
  assert.deepEqual(from('If this card is sent from the field to the GY: Add 1 monster with 1500 or less ATK from your Deck to your hand.'), ['graveyard']);
  assert.deepEqual(from('When this card is Normal Summoned: You can add 1 "Red Gadget" from your Deck to your hand.'), ['monsters']);
  assert.deepEqual(from('If this face-up card you control is destroyed by your opponent\'s card effect and sent to your Graveyard: Draw 1 card.', 'Spell Card'), ['graveyard']);
  assert.deepEqual(from('Draw 2 cards.', 'Spell Card'), ['spelltraps']);
  assert.deepEqual(from('You can banish this card from your GY; Special Summon 1 "Destiny HERO - Malicious" from your Deck.'), ['graveyard']);
  const dragon = { id: 9, name: 'Cyber Dragon', type: 'Effect Monster', desc: 'If only your opponent controls a monster, you can Special Summon this card (from your hand).' };
  assert.equal(effectsUsableFrom(dragon, 'hand').length, 1);
  assert.equal(effectsUsableFrom(dragon, 'monsters').length, 0);
});

test('reads detach costs, counted amounts and amounts equal to a card\'s ATK', () => {
  const gustav = parseActions({ id: 11, name: 'Gustav Max', type: 'XYZ Monster', desc: '2 Level 10 monsters\nOnce per turn: You can detach 1 material from this card; inflict 2000 damage to your opponent.' });
  assert.deepEqual(gustav.steps.map((s) => s.do), ['detach', 'lp']);
  assert.equal(describeStep(gustav.steps[0]), 'Detach 1 material from this card');
  const shark = parseActions({ id: 12, name: 'Bahamut Shark', type: 'XYZ Monster', desc: '2 Level 4 WATER monsters\nOnce per turn: You can detach 1 material from this card; Special Summon 1 Rank 3 or lower WATER Xyz Monster from your Extra Deck.' });
  assert.equal(shark.steps[1].pick.filter.rankMax, 3);
  assert.equal(matchesFilter({ type: 'XYZ Monster', frameType: 'xyz', level: 3, attribute: 'WATER' }, shark.steps[1].pick.filter), true);
  assert.equal(matchesFilter({ type: 'Effect Monster', frameType: 'effect', level: 3, attribute: 'WATER' }, shark.steps[1].pick.filter), false);

  const burn = parseActions({ id: 13, name: 'Burn', type: 'Spell Card', desc: 'Inflict 300 damage to your opponent for each card in their hand.' });
  assert.equal(burn.steps[0].amount, -300);
  assert.deepEqual(burn.steps[0].per.places, [{ zone: 'hand', side: 'theirs' }]);
  assert.equal(countOf(burn.steps[0].per, { mine: { hand: [] }, theirs: { hand: [{}, {}, {}] } }), 3);
  assert.equal(describeStep(burn.steps[0]), 'Inflict 300 damage to your opponent for each card in their hand');

  const soul = parseActions({ id: 14, name: 'Soul Charge', type: 'Spell Card', desc: 'Target any number of monsters in your GY; Special Summon them, and if you do, you lose 1000 LP for each monster Special Summoned by this effect.' });
  assert.deepEqual(soul.steps.map((s) => s.do), ['move', 'lp']);
  assert.ok(soul.steps[0].pick.upTo && soul.steps[1].per.moved);

  const drain = parseActions({ id: 15, name: 'Drain', type: 'Spell Card', desc: 'Target 1 face-up monster your opponent controls; gain LP equal to its ATK.' });
  assert.deepEqual(drain.steps.map((s) => s.do), ['choose', 'lp']);
  assert.deepEqual([drain.steps[1].equalTo, drain.steps[1].sign, drain.steps[1].who], ['atk', 1, 'me']);
  assert.deepEqual(parseCount('WATER monster on the field, except "Elemental HERO Absolute Zero"').filter, { kind: 'monster', attribute: 'WATER', except: 'Elemental HERO Absolute Zero' });
});

test('ties Call of the Haunted to its monster and marks monsters banished when they leave', () => {
  const coth = parseActions({ id: 16, name: 'Call of the Haunted', type: 'Trap Card', race: 'Continuous', desc: 'Activate this card by targeting 1 monster in your GY; Special Summon that target in Attack Position. When this card leaves the field, destroy that monster. When that monster is destroyed, destroy this card.' });
  assert.equal(coth.left.length, 0);
  assert.ok(coth.steps[0].bond);
  const burial = parseActions({ id: 17, name: 'Premature Burial', type: 'Spell Card', race: 'Equip', desc: 'Activate this card by paying 800 LP, then target 1 monster in your GY; Special Summon that target in Attack Position and equip it with this card. When this card is destroyed, destroy the equipped monster.' });
  assert.equal(burial.left.length, 0);
  assert.deepEqual(burial.steps.map((s) => [s.do, !!s.bond]), [['lp', false], ['move', true]]);
  const hedgehog = parseActions({ id: 18, name: 'Quillbolt Hedgehog', type: 'Effect Monster', desc: 'If this card is in your Graveyard: You can Special Summon this card, but banish it when it leaves the field.' });
  assert.equal(hedgehog.left.length, 0);
  assert.ok(hedgehog.steps[0].banishOnLeave);
  const r = applyStep({ mine: { m1: Array.from({ length: 6 }, () => ({ card: { exists: false } })), st: [], hand: [], graveyard: [{ id: 18, name: 'Quillbolt Hedgehog' }], banishedZone: [] }, theirs: { m1: [], st: [], hand: [], graveyard: [], banishedZone: [] }, step: hedgehog.steps[0], picks: [{ key: 'self', card: { id: 18, name: 'Quillbolt Hedgehog' }, side: 'mine', zone: 'graveyard', index: 0 }], me: 'yugi', opponent: 'kaiba', position: 'defense' });
  assert.equal(r.mine.m1[1].banishWhenLeaves, true);
  assert.deepEqual(r.placed, [{ index: 1, id: 18 }]);
});
