import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, describeStep, candidates, unpaidTribute, tokenRoom, applyStep, FIELD_ONLY, parseWhich, leavesAfterUse, fusionMaterials, matchesFilter, effectsUsableFrom, parseCount, countOf } from '../shared/card-actions.js';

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
  // The End Phase banish is now the server's (card.endPhaseGo), not a note for the player.
  assert.equal(teleport.effects[0].note, null);
  assert.equal(teleport.effects[0].steps[0].endPhase, 'banish');
  assert.deepEqual(parseActions(card('Veiler', 'Effect Monster', 'During your opponent\'s Main Phase (Quick Effect): You can send this card from your hand to the GY, then target 1 Effect Monster your opponent controls; negate the effects of that face-up monster.')).steps.map((s) => s.do), ['move', 'negate']);
  // Either of two kinds of card (Manju of the Ten Thousand Hands).
  assert.deepEqual(parseWhich('1 Ritual Monster or 1 Ritual Spell').filter, { kind: 'card', anyOf: [{ frame: 'ritual', kind: 'monster' }, { kind: 'spell', sub: 'Ritual' }] });
  assert.equal(parseWhich('1 Ritual Monster or 1 frobnicated Spell'), null);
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
  // "This card cannot attack the turn this effect is activated" is carried out (it was a note).
  assert.equal(bls.effects[0].steps.at(-1).do, 'selfNoAttack');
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

// ---- William's second round of notes: summons with a cost, once-per-turn field effects ----
const wcard = (name, type, desc, extra = {}) => ({ id: name.length * 13, name, type, desc, frameType: /Xyz/.test(type) ? 'xyz' : /Synchro/.test(type) ? 'synchro' : 'effect', exists: false, set: false, defensePosition: false, ...extra });
const REDOX = wcard('Redox, Dragon Ruler of Boulders', 'Effect Monster', 'If this card is in your hand or Graveyard: You can banish a total of 2 EARTH and/or Dragon-Type monsters from your hand and/or Graveyard, except this card; Special Summon this card. During your opponent\'s End Phase, if this card was Special Summoned: Return it to the hand.', { race: 'Dragon', attribute: 'EARTH', level: 7 });
const SU = wcard('Hieratic Dragon of Su', 'Effect Monster', 'You can Special Summon this card (from your hand) by Tributing 1 "Hieratic" monster. Once per turn: You can Tribute 1 "Hieratic" monster, except this card, from your hand or your side of the field, to target 1 Spell/Trap Card your opponent controls; destroy that target. When this card is Tributed: Special Summon 1 Dragon-Type Normal Monster from your hand, Deck, or Graveyard, and make its ATK and DEF 0.', { race: 'Dragon', attribute: 'LIGHT', level: 5 });

test('the Dragon Rulers banish 2 EARTH and/or Dragon monsters from the hand or graveyard, not themselves', () => {
  const [summon] = effectsUsableFrom(REDOX, 'graveyard');
  assert.ok(summon, 'usable from the graveyard');
  assert.ok(effectsUsableFrom(REDOX, 'hand').includes(summon), 'and from the hand');
  const [cost, self] = summon.steps;
  assert.equal(cost.cost, true);
  assert.equal(cost.to, 'banished');
  assert.deepEqual(cost.pick.from, ['hand', 'graveyard']);
  assert.equal(cost.pick.n, 2);
  assert.ok(self.pick.self && self.to === 'field');
  const dragon = { id: 1, name: 'Tidal', type: 'Effect Monster', race: 'Dragon', attribute: 'WATER' };
  const rock = { id: 2, name: 'Rock', type: 'Normal Monster', race: 'Rock', attribute: 'EARTH' };
  const spellcaster = { id: 3, name: 'Wizard', type: 'Normal Monster', race: 'Spellcaster', attribute: 'DARK' };
  const mine = { m1: [], st: [], hand: [dragon], graveyard: [{ ...REDOX }, rock, spellcaster], banishedZone: [] };
  const names = candidates({ mine, theirs: { m1: [], st: [], hand: [], graveyard: [], banishedZone: [] }, step: cost, self: { side: 'mine', zone: 'graveyard', index: 0, id: REDOX.id, card: REDOX } }).map((o) => o.card.name).sort();
  assert.deepEqual(names, ['Rock', 'Tidal']);
  assert.match(describeStep(cost), /2 EARTH and\/or Dragon monsters from your hand or graveyard, except this card/);
});

test('Hieratic Dragon of Su: its summon Tributes from the field; its once-per-turn effect from the hand or field, not itself', () => {
  const [summon] = effectsUsableFrom(SU, 'hand');
  assert.equal(summon.steps[0].tribute, true);
  assert.deepEqual(summon.steps[0].pick.from, ['monsters']);
  const [destroy] = effectsUsableFrom(SU, 'monsters');
  assert.ok(destroy, 'the field effect is read');
  const [tribute, target] = destroy.steps;
  assert.deepEqual(tribute.pick.from, ['hand', 'monsters']);
  assert.equal(tribute.pick.notSelf, true);
  assert.equal(target.destroy, true);
  assert.equal(target.pick.side, 'theirs');
  const empty = () => ({ card: { exists: false } });
  const tefnuit = { id: 7, name: 'Hieratic Dragon of Tefnuit', type: 'Effect Monster', exists: true };
  const mine = { m1: [empty(), { ...SU, exists: true }, tefnuit, empty(), empty(), empty()], st: [], hand: [{ ...tefnuit, id: 8 }], graveyard: [], banishedZone: [] };
  const options = candidates({ mine, theirs: { m1: [], st: [], hand: [], graveyard: [], banishedZone: [] }, step: tribute, self: { side: 'mine', zone: 'monsters', index: 1, id: SU.id, card: SU } });
  assert.deepEqual(options.map((o) => `${o.zone}:${o.card.id}`).sort(), ['hand:8', 'monsters:7']);
});

test('Number 11: Big Eye takes control of the target as it is; Scrap Dragon destroys one card on each side', () => {
  const bigEye = wcard('Number 11: Big Eye', 'XYZ Monster', '2 Level 7 monsters\nOnce per turn: You can detach 1 material from this card, then target 1 monster your opponent controls; take control of that monster. This card cannot attack the turn this effect is activated.');
  const [take] = parseActions(bigEye).effects;
  const step = take.steps[1];
  assert.equal(step.control, true);
  const empty = () => ({ card: { exists: false } });
  const dm = { id: 9, name: 'Dark Magician', type: 'Normal Monster', user: 'kaiba', exists: true, set: false, defensePosition: true };
  const r = applyStep({ mine: { m1: [empty(), empty(), empty(), empty(), empty(), empty()], st: [], hand: [], graveyard: [], banishedZone: [] }, theirs: { m1: [empty(), empty(), dm, empty(), empty(), empty()], st: [], hand: [], graveyard: [], banishedZone: [] }, step, picks: [{ side: 'theirs', zone: 'monsters', index: 2, card: dm }], me: 'yugi', opponent: 'kaiba' });
  assert.equal(r.theirs.m1[2].card.exists, false);
  const mine = r.mine.m1.find((c) => c.exists);
  assert.equal(mine.name, 'Dark Magician');
  assert.equal(mine.user, 'kaiba');
  assert.equal(mine.defensePosition, true, 'keeps its position');
  assert.equal(mine.controlTaken, true);
  assert.equal(describeStep(step), 'Take control of 1 monster your opponent controls');
  const enemyController = wcard('Enemy Controller', 'Spell Card', 'Tribute 1 monster, then target 1 face-up monster your opponent controls; take control of it until the End Phase.');
  const [, until] = parseActions(enemyController).effects[0].steps;
  assert.equal(until.control, true);
  assert.equal(until.untilEndPhase, true, 'control until the End Phase: it goes back then');
  const taken = applyStep({ mine: { m1: [empty(), empty(), empty(), empty(), empty(), empty()], st: [], hand: [], graveyard: [], banishedZone: [] }, theirs: { m1: [empty(), empty(), dm, empty(), empty(), empty()], st: [], hand: [], graveyard: [], banishedZone: [] }, step: until, picks: [{ side: 'theirs', zone: 'monsters', index: 2, card: dm }], me: 'yugi', opponent: 'kaiba', turn: 4 });
  assert.equal(taken.mine.m1.find((c) => c.exists).controlUntil, 4);
  const scrap = wcard('Scrap Dragon', 'Synchro Monster', '1 Tuner + 1+ non-Tuner monsters\nOnce per turn: You can target 1 card you control and 1 card your opponent controls; destroy them.');
  const steps = parseActions(scrap).effects[0].steps;
  assert.deepEqual(steps.map((s) => s.pick.side), ['mine', 'theirs']);
  assert.ok(steps.every((s) => s.destroy));
});

test('a cost before ";" stops the effect when it cannot be paid', () => {
  const card = wcard('Gagagadraw', 'Spell Card', 'Banish 3 "Gagaga" monsters from your Graveyard; draw 2 cards.');
  const [banish] = parseActions(card).effects[0].steps;
  assert.equal(banish.cost, true);
});

test('"in any Graveyard" counts both graveyards (Colossal Fighter)', () => {
  const spec = parseCount('Warrior-Type monster in any Graveyard');
  assert.deepEqual(spec.places, [{ zone: 'graveyard', side: 'mine' }, { zone: 'graveyard', side: 'theirs' }]);
  const w = { type: 'Normal Monster', race: 'Warrior' };
  assert.equal(countOf(spec, { mine: { graveyard: [w, w] }, theirs: { graveyard: [w, { type: 'Spell Card' }] } }), 3);
});

// ---- Tributed triggers, once-per-turn limits, ATK and DEF 0 ----
const HIERATIC_SU = 'You can Special Summon this card (from your hand) by Tributing 1 "Hieratic" monster. Once per turn: You can Tribute 1 "Hieratic" monster, except this card, from your hand or your side of the field, to target 1 Spell/Trap Card your opponent controls; destroy that target. When this card is Tributed: Special Summon 1 Dragon-Type Normal Monster from your hand, Deck, or Graveyard, and make its ATK and DEF 0.';

test('"When this card is Tributed" is a triggered effect, not a Use Effect one, and its monster has 0 ATK and DEF', async () => {
  const { triggeredEffects } = await import('../shared/card-actions.js');
  const su = wcard('Hieratic Dragon of Su', 'Effect Monster', HIERATIC_SU, { race: 'Dragon', level: 5 });
  const [trigger] = triggeredEffects(su, 'tributed');
  assert.ok(trigger);
  assert.deepEqual(trigger.from, []);
  const [summon] = trigger.steps;
  assert.deepEqual(summon.pick.from, ['hand', 'deck', 'graveyard']);
  assert.deepEqual(summon.zero, { atk: true, def: true });
  assert.ok(!effectsUsableFrom(su, 'graveyard').includes(trigger));
  const tefnuit = wcard('Hieratic Dragon of Tefnuit', 'Effect Monster', 'When this card is Tributed: Special Summon 1 Dragon Normal Monster from your hand, Deck, or GY, but make its ATK/DEF 0.');
  assert.deepEqual(triggeredEffects(tefnuit, 'tributed')[0].steps[0].zero, { atk: true, def: true });
  const empty = () => ({ card: { exists: false } });
  const luster = { id: 5, name: 'Luster Dragon', type: 'Normal Monster', race: 'Dragon', atk: 1900, def: 1600 };
  const r = applyStep({ mine: { m1: [empty(), empty(), empty(), empty(), empty(), empty()], st: [], hand: [luster], graveyard: [], banishedZone: [] }, theirs: { m1: [], st: [], hand: [], graveyard: [], banishedZone: [] }, step: summon, picks: [{ side: 'mine', zone: 'hand', index: 0, card: luster }], me: 'yugi', opponent: 'kaiba' });
  const placed = r.mine.m1.find((c) => c.exists);
  assert.equal(placed.originalAtk, 0);
  assert.equal(placed.originalDef, 0);
  assert.equal(placed.specialSummoned, true);
});

test('Atum\'s "but make its ATK/DEF 0" and Black Rose\'s ATK 0 until the end of this turn', () => {
  const atum = wcard('Hieratic Dragon King of Atum', 'XYZ Monster', '2 Level 6 Dragon monsters\nOnce per turn: You can detach 1 material from this card; Special Summon 1 Dragon monster from your Deck, but make its ATK/DEF 0. This card cannot attack during the turn you activate this effect.');
  const [effect] = parseActions(atum).effects;
  assert.deepEqual(effect.steps[1].zero, { atk: true, def: true });
  assert.equal(effect.note, null);
  const rose = wcard('Black Rose Dragon', 'Synchro Monster', '1 Tuner + 1+ non-Tuner monsters\nOnce per turn: You can banish 1 Plant monster from your GY, then target 1 Defense Position monster your opponent controls; change that target to face-up Attack Position, and if you do, its ATK becomes 0 until the end of this turn.');
  const turn = parseActions(rose).effects[0].steps[1];
  assert.equal(turn.do, 'position');
  assert.deepEqual(turn.zero, { atk: true, thisTurn: true });
  const empty = () => ({ card: { exists: false } });
  const wall = { id: 8, name: 'Wall', type: 'Normal Monster', exists: true, set: false, defensePosition: true, atk: 1500, def: 2000, user: 'kaiba' };
  const r = applyStep({ mine: { m1: [], st: [], hand: [], graveyard: [], banishedZone: [] }, theirs: { m1: [empty(), wall, empty(), empty(), empty(), empty()], st: [], hand: [], graveyard: [], banishedZone: [] }, step: turn, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: wall }], me: 'yugi', opponent: 'kaiba', turn: 6 });
  assert.equal(r.theirs.m1[1].defensePosition, false);
  assert.equal(r.theirs.m1[1].originalAtk, 0);
  assert.equal(r.theirs.m1[1].statsUntilTurn, 6);
});

test('once per turn: soft for each copy, hard by name, and shared for "1 effect per turn"', async () => {
  const { limitKey, usedAlready, useEntry } = await import('../shared/card-actions.js');
  const su = wcard('Hieratic Dragon of Su', 'Effect Monster', HIERATIC_SU);
  const opt = parseActions(su).effects[1];
  assert.deepEqual(opt.limit, { per: 'turn', index: 1 });
  const a = { zone: 'monsters', index: 1 }, b = { zone: 'monsters', index: 3 };
  assert.notEqual(limitKey(su, opt, a), limitKey(su, opt, b), 'each copy has its own');
  const duel = { turn: 5, used: [useEntry({ turn: 5 }, 'yugi', su, opt, a)] };
  assert.equal(usedAlready(duel, 'yugi', su, opt, a), true);
  assert.equal(usedAlready(duel, 'yugi', su, opt, b), false);
  assert.equal(usedAlready(duel, 'kaiba', su, opt, a), false, 'each player has their own');
  assert.equal(usedAlready({ ...duel, turn: 6 }, 'yugi', su, opt, a), false, 'a new turn');
  assert.equal(parseActions(su).effects[0].limit, undefined, 'no limit on its summon');
  const [summon, search] = parseActions(REDOX_FULL).effects;
  assert.equal(limitKey(REDOX_FULL, summon, a), limitKey(REDOX_FULL, search, { zone: 'banished', index: 0 }), 'one key for every Redox effect');
  const pot = wcard('Pot of Riches', 'Spell Card', 'Shuffle 3 monsters from your Graveyard into the Deck. You can only activate 1 "Pot of Riches" per turn.');
  const hard = wcard('Sangan Test', 'Effect Monster', 'If this card is in your Graveyard: You can banish this card; draw 1 card. You can only use this effect of "Sangan Test" once per Duel.');
  const [draw] = parseActions(hard).effects;
  assert.deepEqual(draw.limit, { hard: true, per: 'duel', index: 0 });
  const used = { turn: 2, used: [useEntry({ turn: 2 }, 'yugi', hard, draw, null)] };
  assert.equal(usedAlready({ ...used, turn: 9 }, 'yugi', hard, draw, { zone: 'graveyard', index: 4 }), true, 'once per Duel lasts');
  void pot;
});
const REDOX_FULL = wcard('Redox, Dragon Ruler of Boulders', 'Effect Monster', 'If this card is in your hand or Graveyard: You can banish a total of 2 EARTH and/or Dragon-Type monsters from your hand and/or Graveyard, except this card; Special Summon this card. During your opponent\'s End Phase, if this card was Special Summoned: Return it to the hand. If this card is banished: You can add 1 EARTH Dragon-Type monster from your Deck to your hand. You can only use 1 "Redox, Dragon Ruler of Boulders" effect per turn, and only once that turn.', { race: 'Dragon', attribute: 'EARTH' });

test('Photon Generator Unit Tributes 2 Cyber Dragons; "destroy all cards on the field" takes the card itself', async () => {
  const { parseActions, candidates } = await import('../shared/card-actions.js');
  const unit = parseActions({ name: 'Photon Generator Unit', type: 'Spell Card', race: 'Normal', desc: 'Tribute 2 "Cyber Dragons". Special Summon 1 "Cyber Laser Dragon" from your hand, Deck, or Graveyard.' });
  const [cost, summon] = unit.effects[0].steps;
  assert.equal(cost.cost && cost.tribute && cost.pick.n, 2);
  assert.equal(summon.pick.filter.named, 'Cyber Laser Dragon');
  const e = () => Array.from({ length: 7 }, () => ({ card: { exists: false } }));
  const board = (m1) => ({ m1, st: e(), graveyard: [], hand: [], banishedZone: [] });
  const m1 = e(); m1[1] = { id: 1, name: 'Cyber Dragon', type: 'Effect Monster', exists: true }; m1[2] = { id: 2, name: 'Cyber Dragon', type: 'Effect Monster', exists: true }; m1[3] = { id: 3, name: 'Luster Dragon', type: 'Normal Monster', exists: true };
  assert.deepEqual(candidates({ mine: board(m1), theirs: board(e()), step: cost, self: { zone: 'spelltraps', side: 'mine', index: 1 } }).map((o) => o.index), [1, 2]);
  const rose = { id: 7, name: 'Black Rose Dragon', type: 'Synchro Monster', desc: '1 Tuner + 1+ non-Tuner monsters\nWhen this card is Synchro Summoned: You can destroy all cards on the field.' };
  const all = parseActions(rose).effects[0].steps[0];
  const m = e(); m[1] = { ...rose, exists: true }; m[2] = { id: 3, name: 'Luster Dragon', type: 'Normal Monster', exists: true };
  assert.deepEqual(candidates({ mine: board(m), theirs: board(e()), step: all, self: { zone: 'monsters', side: 'mine', index: 1, id: 7 } }).map((o) => o.card.name), ['Black Rose Dragon', 'Luster Dragon']);
});

test('Elemental Burst Tributes one monster of each Attribute, and only when all four are there', () => {
  const burst = { id: 61411502, name: 'Elemental Burst', type: 'Spell Card', race: 'Normal', desc: "Tribute 1 each of WIND, WATER, FIRE, and EARTH monsters to activate this card. Destroy all cards on your opponent's side of the field." };
  const { effects, left } = parseActions(burst);
  assert.deepEqual(left, []);
  assert.deepEqual(effects[0].steps.map(describeStep), ['Tribute 1 WIND monster', 'Tribute 1 WATER monster', 'Tribute 1 FIRE monster', 'Tribute 1 EARTH monster', 'Destroy all cards your opponent controls']);
  const mon = (id, attribute) => ({ id, name: `${attribute} One`, type: 'Normal Monster', attribute, exists: true });
  const four = [mon(1, 'WIND'), mon(2, 'WATER'), mon(3, 'FIRE'), mon(4, 'EARTH')];
  assert.equal(unpaidTribute({ mine: board(four), theirs: board(), steps: effects[0].steps }), null);
  const three = [...four]; three[2] = mon(5, 'WATER');
  assert.equal(unpaidTribute({ mine: board(three), theirs: board(), steps: effects[0].steps }), 'Tribute 1 FIRE monster');
  // A single Tribute written the same way ("Tribute 1 monster to activate this card.") is read as the cost too.
  const temper = { id: 99, name: 'Test Spell', type: 'Spell Card', race: 'Normal', desc: 'Tribute 1 monster to activate this card. Destroy all monsters your opponent controls.' };
  assert.deepEqual(parseActions(temper).effects[0].steps.map(describeStep).slice(0, 1), ['Tribute 1 monster']);
});

test('Junk Warrior gains the total ATK of your Level 2 or lower monsters, while it stays on the field', () => {
  const junk = { id: 60800381, name: 'Junk Warrior', type: 'Synchro Effect Monster', frameType: 'synchro', level: 5, atk: 2300, def: 1300, desc: '"Junk Synchron" + 1 or more non-Tuner monsters\nIf this card is Synchro Summoned: It gains ATK equal to the total ATK of all Level 2 or lower monsters you currently control.' };
  const { effects, left } = parseActions(junk);
  assert.deepEqual(left, []);
  assert.equal(effects[0].trigger, 'summoned');
  assert.equal(effects[0].how, 'synchro');
  const step = effects[0].steps[0];
  const m = [
    { ...junk, exists: true },
    { id: 2, name: 'Speed Warrior', type: 'Normal Monster', level: 2, atk: 900, exists: true },
    { id: 3, name: 'Sangan', type: 'Effect Monster', level: 3, atk: 1000, exists: true },
    { id: 4, name: 'Kuriboh', type: 'Effect Monster', level: 1, atk: 300, exists: true },
  ];
  const self = { side: 'mine', zone: 'monsters', index: 1, id: junk.id };
  const picks = candidates({ mine: board(m), theirs: board(), step, self });
  assert.deepEqual(picks.map((o) => o.card.name), ['Speed Warrior', 'Kuriboh']);
  const out = applyStep({ mine: board(m), theirs: board(), step, picks, me: 'me', opponent: 'them', self });
  assert.deepEqual(out.mine.m1[1].gained, { atk: 1200, def: 0 });
  assert.ok(FIELD_ONLY.includes('gained'), 'the gain ends when it leaves the field');
});

test("effects leave out monsters that are unaffected by them, but costs don't", () => {
  const horus = { id: 11224103, name: 'Horus the Black Flame Dragon LV6', type: 'Effect Monster', level: 6, atk: 2300, desc: 'This card is unaffected by Spell effects.', exists: true };
  const ox = { id: 5053103, name: 'Battle Ox', type: 'Normal Monster', level: 4, atk: 1700, exists: true };
  const raigeki = { id: 12580477, name: 'Raigeki', type: 'Spell Card', race: 'Normal', desc: 'Destroy all monsters your opponent controls.' };
  const step = parseActions(raigeki).effects[0].steps[0];
  const opts = candidates({ mine: board(), theirs: board([horus, ox]), step, source: raigeki });
  assert.deepEqual(opts.map((o) => o.card.name), ['Battle Ox']);
  const temper = { id: 83266092, name: "Tyrant's Temper", type: 'Trap Card', race: 'Continuous', desc: 'Tribute 1 monster to activate this card. All face-up monsters on the field that you own are unaffected by other Trap Cards.' };
  const steps = parseActions(temper).effects[0].steps;
  assert.deepEqual(steps.map(describeStep), ['Tribute 1 monster', 'Your face-up monsters are unaffected by other Trap Cards, while this card is face-up']);
  // Its own Tribute isn't stopped by another Tyrant's Temper already face-up.
  const mine = board([ox], { st: [null, { ...temper, exists: true }, ...[2, 3, 4, 5, 6].map(() => ({ card: { exists: false } }))] });
  assert.deepEqual(candidates({ mine, theirs: board(), step: steps[0], source: temper }).map((o) => o.card.name), ['Battle Ox']);
});

test('Scapegoat and Ojama Trio Special Summon Tokens, only when there is room for all of them', () => {
  const goat = { id: 73915051, name: 'Scapegoat', type: 'Spell Card', race: 'Quick-Play', desc: 'Special Summon 4 "Sheep Tokens" (Beast/EARTH/Level 1/ATK 0/DEF 0) in Defense Position. They cannot be Tributed for a Tribute Summon. You cannot Summon other monsters the turn you activate this card (but you can Normal Set).' };
  const step = parseActions(goat).effects[0].steps[0];
  assert.equal(describeStep(step), 'Special Summon 4 "Sheep Tokens" (Beast/EARTH/Level 1/ATK 0/DEF 0) in Defense Position; they can\'t be Tributed for a Tribute Summon');
  const ox = { id: 5053103, name: 'Battle Ox', type: 'Normal Monster', level: 4, atk: 1700, exists: true };
  const out = applyStep({ mine: board([ox]), theirs: board(), step, picks: [], me: 'kaiba', opponent: 'yugi', turn: 3 });
  const sheep = [2, 3, 4, 5].map((i) => out.mine.m1[i]);
  assert.ok(sheep.every((c) => c.isToken && c.name === 'Sheep Token' && c.type === 'Token Monster' && c.defensePosition && c.user === 'kaiba' && c.atk === 0 && c.level === 1));
  assert.equal(new Set(sheep.map((c) => c.id)).size, 4, 'each Token has its own id');
  assert.equal(out.mine.m1[1].name, 'Battle Ox');
  assert.equal(tokenRoom({ mine: board([ox]), theirs: board(), steps: [step] }), null);
  assert.match(tokenRoom({ mine: board([ox, ox]), theirs: board(), steps: [step] }), /needs 4 free Monster Zones/);
  const trio = { id: 29843091, name: 'Ojama Trio', type: 'Spell Card', race: 'Normal', desc: 'Special Summon 3 "Ojama Tokens" (Beast-Type/LIGHT/Level 2/ATK 0/DEF 1000) to your opponent\'s field in Defense Position. They cannot be Tributed for a Tribute Summon.' };
  const t = parseActions(trio).effects[0].steps[0];
  assert.equal(t.side, 'theirs');
  const given = applyStep({ mine: board(), theirs: board(), step: t, picks: [], me: 'kaiba', opponent: 'yugi', turn: 3 });
  assert.deepEqual([1, 2, 3].map((i) => given.theirs.m1[i].name + ':' + given.theirs.m1[i].user + ':' + given.theirs.m1[i].def), Array(3).fill('Ojama Token:yugi:1000'));
});

test('Orbital Bombardment and Core Compression pay their costs', () => {
  const orb = { id: 1, name: 'Orbital Bombardment', type: 'Spell Card', race: 'Normal', desc: 'Send 1 "Alien" monster from your side of the field to the Graveyard to activate this card. Destroy 1 Spell or Trap Card on the field.' };
  const o = parseActions(orb).effects[0].steps;
  assert.deepEqual(o.map((x) => [describeStep(x), !!x.cost]), [['Send 1 "Alien" monster you control to the graveyard', true], ['Destroy 1 Spell/Trap on the field', false]]);
  const core = { id: 2, name: 'Core Compression', type: 'Spell Card', race: 'Normal', desc: 'Reveal 1 "Iron Core of Koa\'ki Meiru" in your hand and discard 1 "Koa\'ki Meiru" monster to activate this card. Draw 2 cards.' };
  const c = parseActions(core).effects[0].steps;
  assert.deepEqual(c.map((x) => [describeStep(x), !!x.cost]), [['Reveal 1 "Iron Core of Koa\'ki Meiru" card from your hand', true], ['Discard 1 "Koa\'ki Meiru" monster', true], ['Draw 2 cards', false]]);
});

test('older Summon wordings and filters: comma triggers, "select ... and", Levels, exact DEF, except', () => {
  const read = (desc) => { const p = parseActions(card('X', 'Effect Monster', desc)); return { steps: p.effects.map((e) => [e.trigger, e.how, e.steps.map(describeStep).join('; ')]), left: p.left }; };
  assert.deepEqual(read('When this card is Flip Summoned, destroy 1 monster on your opponent\'s side of the field.').steps, [['summoned', 'flip', 'Destroy 1 monster your opponent controls']]);
  assert.deepEqual(read('When this card is Normal Summoned or Flip Summoned, destroy 1 face-up Dragon-Type monster on the field.').steps[0].slice(0, 2), ['summoned', 'normalOrFlip']);
  assert.deepEqual(read('When this card is Normal Summoned, you can select 1 "Scrap" Tuner monster in your Graveyard and Special Summon it.').steps, [['summoned', 'normal', 'Special Summon 1 Tuner "Scrap" monster from your graveyard']]);
  assert.deepEqual(read('When this card is Normal Summoned: You can add 1 Level 3, 4 or 5 Fish-Type monster from your Deck to your hand.').steps[0][2], 'Add 1 Level 3, 4 or 5 Fish monster from your Deck to your hand');
  assert.match(read('When this card is Normal Summoned: You can target 1 monster with 0 DEF in your Graveyard; Special Summon that target in face-up Defense Position.').steps[0][2], /with 0 DEF/);
  assert.match(read('When this card is Normal Summoned: You can Special Summon 1 "Batteryman" monster, except "Batteryman Charger", from your hand or Deck.').steps[0][2], /except "Batteryman Charger"/);
  assert.deepEqual(read('When this card is Normal Summoned, it is changed to Defense Position.').steps, [['summoned', 'normal', 'Change this card to Defense Position']]);
  assert.deepEqual(read('When this card is Normal Summoned: You can shuffle 2 cards from your hand into the Deck, then draw 2 cards.').steps, [['summoned', 'normal', 'Shuffle 2 cards from your hand into the Deck; Draw 2 cards']]);
});

test('the new filters match the right cards', () => {
  const which = parseWhich('1 Level 3, 4 or 5 Fish-Type monster');
  assert.equal(matchesFilter({ type: 'Effect Monster', race: 'Fish', level: 4 }, which.filter), true);
  assert.equal(matchesFilter({ type: 'Effect Monster', race: 'Fish', level: 6 }, which.filter), false);
  const manju = parseWhich('1 Ritual Monster or 1 Ritual Spell').filter;
  assert.equal(matchesFilter({ type: 'Ritual Effect Monster', frameType: 'ritual', race: 'Spellcaster' }, manju), true);
  assert.equal(matchesFilter({ type: 'Spell Card', race: 'Ritual' }, manju), true);
  assert.equal(matchesFilter({ type: 'Spell Card', race: 'Normal' }, manju), false);
  const zero = parseWhich('1 monster with 0 DEF').filter;
  assert.equal(matchesFilter({ type: 'Effect Monster', def: 0 }, zero), true);
  assert.equal(matchesFilter({ type: 'Effect Monster', def: 100 }, zero), false);
});
