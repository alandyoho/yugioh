import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, timingProblem, describeStep } from '../shared/card-actions.js';

const mon = (name, desc, extra = {}) => ({ id: 7, name, type: 'Effect Monster', race: 'Dragon', attribute: 'WIND', level: 7, atk: 2400, def: 2200, desc, ...extra });

test('The Dragon Rulers: discard this card and 1 WIND monster', () => {
  const p = parseActions(mon('Tempest, Dragon Ruler of Storms', 'You can discard this card and 1 WIND monster to the GY; add 1 Dragon monster from your Deck to your hand.'));
  const e = p.effects[0];
  assert.deepEqual(e.from, ['hand']);
  assert.equal(e.steps[0].pick.self, true);
  assert.equal(e.steps[1].pick.from[0], 'hand');
  assert.equal(e.steps[1].pick.filter.attribute, 'WIND');
  assert.deepEqual(p.left, []);
});

test('Conditions about this turn: Cardcar D, Red-Eyes Wyvern', () => {
  const card = mon('Cardcar D', 'During your Main Phase 1, if this card was Normal Summoned this turn: You can Tribute this card; draw 2 cards, then it becomes the End Phase.');
  const e = parseActions(card).effects[0];
  assert.deepEqual(e.turnNeeds, { selfNormal: true });
  assert.equal(describeStep(e.steps.at(-1)), 'It becomes the End Phase');
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main1' };
  assert.match(timingProblem(e, duel, 'a', card), /Normal Summoned this turn/);
  assert.equal(timingProblem(e, { ...duel, normalSummon: { turn: 3, by: 'a', name: 'Cardcar D', id: 7 } }, 'a', card), null);
  assert.match(timingProblem(e, { ...duel, phase: 'main2', normalSummon: { turn: 3, by: 'a', name: 'Cardcar D', id: 7 } }, 'a', card), /Main Phase 1/);
  const wyvern = parseActions(mon('Red-Eyes Wyvern', 'During your End Phase, if you did not Normal Summon/Set a monster this turn: You can banish this card from your Graveyard; Special Summon 1 "Red-Eyes" monster from your Graveyard, except "Red-Eyes B. Chick".'));
  assert.deepEqual(wyvern.left, []);
  assert.equal(wyvern.effects[0].noNormal, true);
});

test('Protection: this turn (Cyber Dragon Drei) and lasting (Tiras, Red Nova Dragon)', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const blank = () => ({ card: { exists: false } });
  const b = (m) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [] });
  const drei = parseActions(mon('Cyber Dragon Drei', 'If this card is banished: You can target 1 "Cyber Dragon" you control; it cannot be destroyed by battle or card effects this turn.'));
  const step = drei.effects[0].steps[0];
  assert.deepEqual([step.do, step.battle, step.effects], ['protect', true, true]);
  const cd = { id: 9, name: 'Cyber Dragon', type: 'Effect Monster', exists: true, desc: '' };
  const r = applyStep({ mine: b({ 1: cd }), theirs: b({}), step, picks: [{ side: 'mine', zone: 'monsters', index: 1 }], me: 'a', opponent: 'b', turn: 3 });
  assert.deepEqual(r.mine.m1[1].protectedTurn, { turn: 3, battle: true, effects: true });
  const raigeki = parseActions({ name: 'Raigeki', type: 'Spell Card', race: 'Normal', desc: 'Destroy all monsters your opponent controls.' }).effects[0].steps[0];
  const tiras = { id: 1, name: 'Tiras', type: 'XYZ Monster', exists: true, desc: 'This card cannot be destroyed by card effects.' };
  const nova = { id: 2, name: 'Red Nova Dragon', type: 'Synchro Monster', exists: true, desc: "Cannot be destroyed by an opponent's card effects." };
  const out = applyStep({ mine: b({}), theirs: b({ 1: tiras, 2: nova, 3: { ...r.mine.m1[1], id: 3 } }), step: raigeki, picks: [1, 2, 3].map((index) => ({ side: 'theirs', zone: 'monsters', index })), me: 'b', opponent: 'a', turn: 3, self: { card: { type: 'Spell Card' } } });
  assert.deepEqual(out.theirs.m1.slice(1, 4).map((s) => s.exists), [true, true, true]);
  const later = applyStep({ mine: b({}), theirs: b({ 3: { ...r.mine.m1[1], id: 3 } }), step: raigeki, picks: [{ side: 'theirs', zone: 'monsters', index: 3 }], me: 'b', opponent: 'a', turn: 4 });
  assert.equal(later.theirs.m1[3].card ? later.theirs.m1[3].card.exists : later.theirs.m1[3].exists, false);
});

test('Magic Drain: the Spell\'s player can discard a Spell to stop it', async () => {
  const A = await import('../shared/activation-responses.js');
  const blank = () => ({ card: { exists: false } });
  const board = (st = {}, hand = []) => ({ m1: [null, 1, 2, 3, 4, 5].map(blank), st: [null, 1, 2, 3, 4, 5, 6].map((i) => (i && st[i]) || blank()), hand, graveyard: [], banishedZone: [], lifePoints: 8000 });
  const pot = { id: 1, name: 'Pot of Greed', type: 'Spell Card', race: 'Normal', exists: true, user: 'a' };
  const drain = { id: 2, name: 'Magic Drain', type: 'Trap Card', race: 'Normal', exists: true, user: 'b' };
  const spare = { id: 3, name: 'Monster Reborn', type: 'Spell Card', race: 'Normal', user: 'a' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main1' };
  const spell = { by: 'a', board: 'hostBoard', kind: 'spell', name: 'Pot of Greed', id: 1, zone: 'spelltraps', index: 1, at: 100, turn: 3 };
  const drainLink = { by: 'b', board: 'guestBoard', kind: 'trap', name: 'Magic Drain', id: 2, zone: 'spelltraps', index: 2, at: 101, turn: 3, response: 'Magic Drain', chain: [spell] };
  const options = A.findActivationResponses({ board: board({ 1: pot }, [spare]), duel, pending: drainLink });
  assert.equal(options.length, 1);
  assert.equal(options[0].response, A.MAGIC_DRAIN_ANSWER);
  const answerLink = A.linkFor({ option: options[0], by: 'a', board: 'hostBoard', turn: 3, under: drainLink });
  assert.equal(answerLink.response, A.MAGIC_DRAIN_ANSWER);
  const room = { host: 'a', opponent: 'b', hostBoard: board({ 1: pot }), guestBoard: board({ 2: drain }), duel: { ...duel, pendingActivation: { ...answerLink, passed: true } } };
  const out = A.applyChainRule(room, room);
  assert.equal(out.duel.activationAnswer.negated, false);
  assert.equal(out.guestBoard.st[2].exists === false || (out.guestBoard.st[2].card && out.guestBoard.st[2].card.exists === false), true);
  // Without a Spell in hand there's nothing to answer with.
  assert.equal(A.findActivationResponses({ board: board({ 1: pot }, []), duel, pending: drainLink }).length, 0);
});

test("Looking at the opponent's hand: Confiscation, Trap Dustshoot", async () => {
  const { candidates, applyStep, handNeedsProblem } = await import('../shared/card-actions.js');
  const blank = () => ({ card: { exists: false } });
  const b = (hand) => ({ m1: [null, 1, 2, 3, 4, 5].map(blank), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand, graveyard: [], banishedZone: [] });
  const hand = () => [{ id: 1, name: 'Raigeki', type: 'Spell Card' }, { id: 2, name: 'Kuriboh', type: 'Effect Monster' }];
  const conf = parseActions({ name: 'Confiscation', type: 'Spell Card', race: 'Normal', desc: "Pay 1000 LP. Look at your opponent's hand, select 1 card in it and discard that card." });
  assert.deepEqual(conf.left, []);
  const step = conf.effects[0].steps.find((s) => s.pick && s.pick.side === 'theirs');
  const theirs = b(hand());
  const opts = candidates({ mine: b([]), theirs, step });
  assert.deepEqual(opts.map((o) => o.card.name), ['Raigeki', 'Kuriboh']);
  const r = applyStep({ mine: b([]), theirs, step, picks: [opts[0]], me: 'a', opponent: 'b', turn: 3 });
  assert.deepEqual(r.theirs.graveyard.map((c) => c.name), ['Raigeki']);
  const dust = parseActions({ name: 'Trap Dustshoot', type: 'Trap Card', race: 'Normal', desc: "Activate only while your opponent has 4 or more cards in their hand. Look at your opponent's hand, select 1 Monster Card in it, and return that card to its owner's Deck." });
  assert.deepEqual(dust.left, []);
  assert.match(handNeedsProblem(dust.effects[0], b(hand())), /4 or more/);
  const ds = dust.effects[0].steps[0];
  assert.deepEqual(candidates({ mine: b([]), theirs: b(hand()), step: ds }).map((o) => o.card.name), ['Kuriboh']);
  const out = applyStep({ mine: b([]), theirs: b(hand()), step: ds, picks: candidates({ mine: b([]), theirs: b(hand()), step: ds }), me: 'a', opponent: 'b', turn: 3 });
  assert.deepEqual(out.toDeck.map((x) => [x.side, x.card.name]), [['theirs', 'Kuriboh']]);
});

test('Trap Dustshoot: the server shuffles the card into its owner\'s Deck, and only cards from that hand', async () => {
  const { applyRoomRules } = await import('../src/rules.js');
  const blank = () => ({ card: { exists: false } });
  const board = (hand) => ({ m1: [null, 1, 2, 3, 4, 5].map(blank), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand, graveyard: [], banishedZone: [], lifePoints: 8000 });
  const kuriboh = { id: 2, name: 'Kuriboh', type: 'Effect Monster', user: 'b' };
  const raigeki = { id: 1, name: 'Raigeki', type: 'Spell Card', user: 'b' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main1' };
  const previous = { host: 'a', opponent: 'b', hostBoard: board([]), guestBoard: board([raigeki, kuriboh]), duel };
  const next = { ...previous, guestBoard: board([raigeki]), duel: { ...duel, toTheirDeck: { board: 'guestBoard', ids: [2, 99], at: 5 } } };
  const out = applyRoomRules(previous, next, { writer: 'a' });
  assert.deepEqual((out.guestBoard.returning || []).map((x) => [x.pile, x.card.name]), [['mainDeck', 'Kuriboh']]);
  assert.equal(out.duel.toTheirDeck, undefined);
  // A card still in the hand isn't taken.
  const sneaky = { ...previous, duel: { ...duel, toTheirDeck: { board: 'guestBoard', ids: [1], at: 6 } } };
  assert.equal((applyRoomRules(previous, sneaky, { writer: 'a' }).guestBoard.returning || []).length, 0);
});

test('Time Wizard: right destroys theirs; wrong destroys yours and you take half their ATK', async () => {
  const { runEffect } = await import('../scripts/bot-brain.js');
  const blank = () => ({ card: { exists: false } });
  const mk = (cards) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && cards[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
  const wiz = { id: 1, name: 'Time Wizard', type: 'Effect Monster', race: 'Spellcaster', atk: 500, def: 400, exists: true, user: 'a', desc: 'Once per turn: You can toss a coin and call it. If you call it right, destroy all monsters your opponent controls. If you call it wrong, destroy as many monsters you control as possible, and if you do, take damage equal to half the total ATK those destroyed monsters had while face-up on the field.' };
  const ogre = { id: 2, name: 'Ogre', type: 'Normal Monster', atk: 2500, def: 0, exists: true, user: 'a' };
  const foe = { id: 3, name: 'Foe', type: 'Normal Monster', atk: 1000, def: 0, exists: true, user: 'b' };
  const effect = parseActions(wiz).effects[0];
  const run = async (heads) => {
    const real = Math.random;
    Math.random = () => (heads ? 0.1 : 0.9);
    try {
      return await runEffect({ card: wiz, effect, mine: mk({ 1: wiz, 2: ogre }), theirs: mk({ 1: foe }), self: { zone: 'monsters', index: 1, card: wiz }, me: 'a', opponent: 'b', io: { pick: async (o) => o, ask: async () => true }, turn: 3 });
    } finally { Math.random = real; }
  };
  const right = await run(true);
  assert.equal(right.theirs.m1[1].exists === false || right.theirs.m1[1].card?.exists === false, true);
  assert.equal(right.mine.lifePoints, 8000);
  const wrong = await run(false);
  assert.equal(wrong.mine.lifePoints, 8000 - 1500);
  assert.equal(wrong.theirs.m1[1].name, 'Foe');
});

test('Destiny HERO - Plasma negates only the opponent\'s face-up monsters', async () => {
  const { applyLocks } = await import('../shared/lockdown.js');
  const blank = () => ({ card: { exists: false } });
  const mk = (cards) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && cards[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [] });
  const plasma = { id: 1, name: 'Destiny HERO - Plasma', type: 'Effect Monster', exists: true };
  const mine = { id: 2, name: 'Elemental HERO Stratos', type: 'Effect Monster', exists: true };
  const theirs = { id: 3, name: 'Cyber Dragon', type: 'Effect Monster', exists: true };
  const down = { id: 4, name: 'Man-Eater Bug', type: 'Effect Monster', exists: true, set: true };
  const room = { duel: { turn: 3 }, hostBoard: mk({ 1: plasma, 2: mine }), guestBoard: mk({ 1: theirs, 2: down }) };
  const out = applyLocks(room);
  assert.equal(out.guestBoard.m1[1].negated, 'Destiny HERO - Plasma');
  assert.equal(out.guestBoard.m1[2].negated, undefined);
  assert.equal(out.hostBoard.m1[1].negated, undefined);
  assert.equal(out.hostBoard.m1[2].negated, undefined);
  // Gone: the negation goes with it.
  const later = applyLocks({ ...out, hostBoard: mk({ 2: mine }) });
  assert.equal(later.guestBoard.m1[1].negated, undefined);
});

test('Fiendish Chain: one target, negated and unable to attack; the Chain leaves with it', async () => {
  const { applyStep, candidates } = await import('../shared/card-actions.js');
  const { applyEquipRule } = await import('../src/rules.js');
  const { attackProblems } = await import('../shared/restrictions.js');
  const p = parseActions({ name: 'Fiendish Chain', type: 'Trap Card', race: 'Continuous', desc: 'Activate this card by targeting 1 Effect Monster on the field; negate the effects of that face-up monster while it is on the field, also that face-up monster cannot attack. When it is destroyed, destroy this card.' });
  assert.deepEqual(p.left, []);
  assert.deepEqual(p.effects[0].steps.map((s) => [s.do, !!s.noAttack, !!s.tie]), [['negate', true, true]]);
  const blank = () => ({ card: { exists: false } });
  const mk = (m = {}, st = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map((i) => (i && st[i]) || blank()), hand: [], graveyard: [], banishedZone: [] });
  const cyber = { id: 3, name: 'Cyber Dragon', type: 'Effect Monster', frameType: 'effect', exists: true, user: 'b' };
  const chain = { id: 9, name: 'Fiendish Chain', type: 'Trap Card', exists: true, user: 'a' };
  const step = p.effects[0].steps[0];
  const theirs = mk({ 1: cyber });
  const r = applyStep({ mine: mk({}, { 1: chain }), theirs, step, picks: candidates({ mine: mk(), theirs, step }), me: 'a', opponent: 'b', turn: 3, self: { zone: 'spelltraps', index: 1, card: chain } });
  assert.equal(r.theirs.m1[1].negated, true);
  assert.equal(r.theirs.m1[1].chainedNoAttack, 'Fiendish Chain');
  assert.ok(attackProblems({ attacker: r.theirs.m1[1], attackerIndex: 1, target: null, mine: r.theirs, theirs: r.mine, turn: 4 }).some((x) => /can't attack/.test(x)));
  // Tied like an Equip: once Cyber Dragon leaves, the Chain goes to the graveyard.
  const room = { host: 'a', opponent: 'b', hostBoard: mk({}, { 1: { ...chain, equippedTo: { board: 'guestBoard', index: 1, id: 3 } } }), guestBoard: mk() };
  const out = applyEquipRule(room);
  assert.equal(out.hostBoard.st[1].card.exists, false);
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), ['Fiendish Chain']);
});

test('Number C39: Utopia Ray V gains its effect only with a "Utopia" material', async () => {
  const { materialNeedsProblem } = await import('../shared/card-actions.js');
  const card = { id: 5, name: 'Number C39: Utopia Ray V', type: 'XYZ Monster', desc: 'If this card has a "Utopia" monster as an Xyz Material, it gains this effect.\n● Once per turn: You can detach 1 Xyz Material from this card, then target 1 monster your opponent controls; destroy that monster.' };
  const e = parseActions(card).effects.find((x) => x.materialNeeds);
  assert.ok(e);
  assert.match(materialNeedsProblem(e, { ...card, xyzMaterials: [{ name: 'Gagaga Magician', type: 'Effect Monster' }] }), /Utopia/);
  assert.equal(materialNeedsProblem(e, { ...card, xyzMaterials: [{ name: 'Number 39: Utopia', type: 'XYZ Monster' }] }), null);
  const named = parseActions({ ...card, name: 'Number C9: Chaos Dyson Sphere', desc: 'If this card has "Number 9: Dyson Sphere" as an Xyz Material, it gains this effect.\n● Once per turn: You can detach 1 Xyz Material from this card; inflict 800 damage to your opponent.' }).effects.find((x) => x.materialNeeds);
  assert.match(String(materialNeedsProblem(named, { xyzMaterials: [{ name: 'Gagaga Magician', type: 'Effect Monster' }] })), /Dyson Sphere/);
  assert.equal(materialNeedsProblem(named, { xyzMaterials: [{ name: 'Number 9: Dyson Sphere', type: 'XYZ Monster' }] }), null);
});
