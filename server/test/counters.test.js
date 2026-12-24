import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCounterRule, counterRules, lpRules, maxCounters } from '../shared/counters.js';
import { parseActions, applyStep, counterProblem, describeStep, usedWhileUp, markWhileUp } from '../shared/card-actions.js';
import { parseStatEffects } from '../shared/stats.js';
import { tributeBlock } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ m1: Array(6).fill(null), st: Array(7).fill(null), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
const library = {
  id: 70791313, name: 'Royal Magical Library', type: 'Effect Monster', race: 'Spellcaster', atk: 0, def: 2000, user: 'ann', exists: true, counters: 0,
  desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves (max. 3). You can remove 3 Spell Counters from this card; draw 1 card.',
};
const pot = { id: 55144522, name: 'Pot of Greed', type: 'Spell Card', race: 'Normal', desc: 'Draw 2 cards.', user: 'ann' };
const room = (host, guest) => ({ host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: guest, duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } });

test('reads what places counters by itself and the maximum', () => {
  assert.deepEqual(counterRules(library).map((r) => [r.on, r.by, r.n, r.kind]), [['spell', 'any', 1, 'Spell']]);
  assert.equal(maxCounters(library), 3);
  const greed = { id: 1, name: 'Shard of Greed', desc: 'Each time you draw a card(s) for your normal draw in your Draw Phase, place 1 Greed Counter on this card.' };
  assert.equal(counterRules(greed)[0].on, 'normalDraw');
});

test('a Spell activated puts a Spell Counter on the Library, up to 3', () => {
  const before = empty(); before.m1[1] = { ...library, counters: 2 }; before.hand = [pot];
  const after = structuredClone(before); after.hand = []; after.st[1] = { ...pot, exists: true, set: false };
  const out = applyCounterRule(room(before, empty()), room(after, empty()));
  assert.equal(out.hostBoard.m1[1].counters, 3);
  assert.match(out.duel.log.at(-1).text, /Royal Magical Library got a Spell Counter \(3\)/);
  // At the maximum: no more.
  const again = structuredClone(out.hostBoard); again.st[2] = { ...pot, id: 2, exists: true };
  const out2 = applyCounterRule(out, { ...out, hostBoard: again });
  assert.equal(out2.hostBoard.m1[1].counters, 3);
});

test('a card Summoned with the Spell gets no counter for it, and taking a move back gives none', () => {
  const before = empty(); before.hand = [pot, library];
  const after = structuredClone(before); after.hand = []; after.st[1] = { ...pot, exists: true }; after.m1[1] = { ...library };
  assert.equal(applyCounterRule(room(before, empty()), room(after, empty())).hostBoard.m1[1].counters, 0);
  const b2 = empty(); b2.m1[1] = { ...library };
  const a2 = structuredClone(b2); a2.st[1] = { ...pot, exists: true };
  const r = room(a2, empty()); r.duel.event = { by: 'ann', kind: 'undo' };
  assert.equal(applyCounterRule(room(b2, empty()), r).hostBoard.m1[1].counters, 0);
});

test('Bushido Counters for "Six Samurai" Summons, and the normal draw for Shard of Greed', () => {
  const united = { id: 3, name: 'Six Samurai United', type: 'Spell Card', race: 'Continuous', user: 'ann', exists: true, counters: 0,
    desc: 'Each time a "Six Samurai" monster(s) is Normal or Special Summoned, place 1 Bushido Counter on this card (max. 2). You can send this card to the GY; draw 1 card for each Bushido Counter on this card.' };
  const yaichi = { id: 4, name: 'The Six Samurai - Yaichi', type: 'Effect Monster', race: 'Warrior', desc: '', user: 'bob' };
  const before = empty(); before.st[1] = united;
  const guestBefore = empty(); guestBefore.hand = [yaichi];
  const guestAfter = empty(); guestAfter.m1[2] = { ...yaichi, exists: true };
  const out = applyCounterRule(room(before, guestBefore), room(before, guestAfter));
  assert.equal(out.hostBoard.st[1].counters, 1);

  const shard = { id: 5, name: 'Shard of Greed', type: 'Spell Card', race: 'Continuous', user: 'ann', exists: true, counters: 1,
    desc: 'Each time you draw a card(s) for your normal draw in your Draw Phase, place 1 Greed Counter on this card. You can send this card with 2 or more Greed Counters to the GY; draw 2 cards.' };
  const b = empty(); b.st[1] = shard;
  const prev = room(b, empty()); prev.duel.drawnTurn = 1;
  const next = room(structuredClone(b), empty()); next.duel.drawnTurn = 3;
  assert.equal(applyCounterRule(prev, next).hostBoard.st[1].counters, 2);
});

test('effects that place, remove and need counters', () => {
  const breaker = { id: 71413901, name: 'Breaker the Magical Warrior', type: 'Effect Monster', race: 'Spellcaster', atk: 1600, def: 1000,
    desc: 'When this card is Normal Summoned: Place 1 Spell Counter on it (max. 1). Gains 300 ATK for each Spell Counter on it. You can remove 1 Spell Counter from this card, then target 1 Spell/Trap on the field; destroy that target.' };
  const effects = parseActions(breaker).effects;
  assert.deepEqual(effects.map((e) => e.steps.map(describeStep)), [['Place 1 counter on this card'], ['Remove 1 counter from this card', 'Destroy 1 Spell/Trap on the field']]);
  const mine = empty(); mine.m1[1] = { ...breaker, exists: true, counters: 0 };
  const self = { side: 'mine', zone: 'monsters', index: 1, id: breaker.id, card: mine.m1[1] };
  const placed = applyStep({ mine, theirs: empty(), step: effects[0].steps[0], picks: [], me: 'ann', opponent: 'bob', self });
  assert.equal(placed.mine.m1[1].counters, 1);
  const again = applyStep({ mine: placed.mine, theirs: empty(), step: effects[0].steps[0], picks: [], me: 'ann', opponent: 'bob', self });
  assert.equal(again.mine.m1[1].counters, 1, 'max. 1');
  assert.match(counterProblem({ mine, steps: effects[1].steps, self }), /no counters; this needs 1/);
  assert.equal(counterProblem({ mine: placed.mine, steps: effects[1].steps, self: { ...self, card: placed.mine.m1[1] } }), null);
  const removed = applyStep({ mine: placed.mine, theirs: empty(), step: effects[1].steps[0], picks: [], me: 'ann', opponent: 'bob', self });
  assert.equal(removed.mine.m1[1].counters, 0);
  // "Tribute this card with 3 Spell Counters": needs 3.
  const skilled = { id: 73752131, name: 'Skilled Dark Magician', type: 'Effect Monster', desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves (max. 3). You can Tribute this card with 3 Spell Counters on it; Special Summon 1 "Dark Magician" from your hand, Deck, or GY.' };
  const steps = parseActions(skilled).effects[0].steps;
  assert.equal(steps[0].do, 'needCounters');
  assert.match(counterProblem({ mine, steps, self: { ...self, card: { ...skilled, counters: 2 } } }), /2 counters; this needs 3/);
});

test('"N Counters:" bullets are each a counter cost from your field, taken from several cards', () => {
  const gateway = { id: 6, name: 'Gateway of the Six', type: 'Spell Card', race: 'Continuous',
    desc: 'Each time a "Six Samurai" monster(s) is Normal or Special Summoned, place 2 Bushido Counters on this card. You can remove Bushido Counters from your field to activate these effects.\n● 4 Counters: Add 1 "Six Samurai" monster from your Deck or GY to your hand.\n● 6 Counters: Target 1 "Shien" Effect Monster in your GY; Special Summon that target.' };
  const effects = parseActions(gateway).effects;
  assert.deepEqual(effects.map((e) => e.steps[0].do + e.steps[0].n), ['uncounter4', 'uncounter6']);
  const mine = empty(); mine.st[1] = { ...gateway, exists: true, counters: 3 }; mine.st[2] = { id: 7, name: 'Temple', exists: true, counters: 2 };
  assert.equal(counterProblem({ mine, steps: effects[0].steps }), null);
  assert.match(counterProblem({ mine, steps: effects[1].steps }), /5 counters; this needs 6/);
  const r = applyStep({ mine, theirs: empty(), step: effects[0].steps[0], picks: [], me: 'ann', opponent: 'bob' });
  assert.equal(r.mine.st[1].counters + r.mine.st[2].counters, 1);
});

test('Spell Absorption gains LP, and the server rule runs with the others', () => {
  const absorb = { id: 51481927, name: 'Spell Absorption', type: 'Spell Card', race: 'Continuous', user: 'ann', exists: true,
    desc: 'Each time a Spell Card is activated, gain 500 LP immediately after it resolves.' };
  assert.equal(lpRules(absorb)[0].amount, 500);
  const before = empty(); before.st[1] = absorb; before.hand = [pot];
  const after = structuredClone(before); after.hand = []; after.st[2] = { ...pot, exists: true };
  const out = applyRoomRules(room(before, empty()), room(after, empty()));
  assert.equal(out.hostBoard.lifePoints, 8500);
});

test('a Gemini monster has no effects until it is Gemini Summoned', () => {
  const pyron = { id: 8, name: 'King Pyron', type: 'Gemini Monster', race: 'Fiend', atk: 1600, def: 1300, user: 'ann', exists: true,
    desc: 'This card is treated as a Normal Monster while face-up on the field or in the Graveyard. While this card is face-up on the field, you can Normal Summon it to have it be treated as an Effect Monster with this effect:\n● Once per turn, you can inflict 1000 damage to your opponent.' };
  assert.equal(parseActions(pyron).effects.length, 0);
  const awake = { ...pyron, geminiActive: true };
  assert.deepEqual(parseActions(awake).effects.map((e) => e.steps.map(describeStep)), [['Inflict 1000 damage to your opponent']]);
  assert.deepEqual(parseActions(awake).left, []);
  const valkyria = { id: 9, name: 'Dark Valkyria', type: 'Gemini Monster', race: 'Fairy', atk: 1800, def: 1050, user: 'ann', exists: true, counters: 1,
    desc: 'This card is treated as a Normal Monster while face-up on the field or in the Graveyard. While this card is a Normal Monster on the field, you can Normal Summon it to have it become an Effect Monster with this effect.\n● Once, while this card is face-up on the field: You can place 1 Spell Counter on it. This card gains 300 ATK for each Spell Counter on it. You can remove 1 Spell Counter from this card, then target 1 monster on the field; destroy that target.' };
  assert.equal(parseStatEffects(valkyria).length, 0);
  assert.ok(parseStatEffects({ ...valkyria, geminiActive: true }).length > 0);
  const [place, destroy] = parseActions({ ...valkyria, geminiActive: true }).effects;
  assert.equal(place.whileUp, true);
  assert.equal(place.steps[0].do, 'counter');
  assert.equal(destroy.steps[0].do, 'uncounter');
});

test('"once while this card is face-up" is remembered on the card', () => {
  const soldier = { id: 10, name: 'Wind-Up Kitten', type: 'Effect Monster', user: 'ann', exists: true,
    desc: 'You can target 1 monster your opponent controls; return that target to the hand. This effect can only be used once while this card is face-up on the field.' };
  const effect = parseActions(soldier).effects[0];
  assert.equal(effect.whileUp, true);
  const mine = empty(); mine.m1[1] = soldier;
  const self = { side: 'mine', zone: 'monsters', index: 1, id: 10, card: soldier };
  assert.equal(usedWhileUp(effect, self), false);
  const once = markWhileUp(mine, effect, self);
  assert.equal(once.row, 'm1');
  assert.equal(usedWhileUp(effect, { ...self, card: once.list[1] }), true);
});

test('cannot be Tributed', () => {
  const monk = { name: 'Summoner Monk', desc: 'While this card is face-up on the field, it cannot be Tributed.' };
  assert.ok(tributeBlock(monk, 'summon'));
  assert.ok(tributeBlock(monk, 'effect'));
  const fox = { name: 'Fox Fire', desc: 'This face-up card cannot be Tributed for a Tribute Summon.' };
  assert.ok(tributeBlock(fox, 'summon'));
  assert.equal(tributeBlock(fox, 'effect'), null);
  const bushi = { name: 'The Immortal Bushi', desc: 'While this card is face-up on the field, it cannot be Tributed, except for the Tribute Summon of a Warrior-Type monster.' };
  assert.equal(tributeBlock(bushi, 'summon', { name: 'Gilford', race: 'Warrior' }), null);
  assert.ok(tributeBlock(bushi, 'summon', { name: 'Dragon', race: 'Dragon' }));
  const sheep = { name: 'Sheep Token', desc: '', noTributeSummon: true };
  assert.ok(tributeBlock(sheep, 'summon'));
  assert.equal(tributeBlock(sheep, 'effect'), null);
  const scapegoat = { id: 73915051, name: 'Scapegoat', type: 'Spell Card', race: 'Quick-Play', desc: 'Special Summon 4 "Sheep Tokens" (Beast/EARTH/Level 1/ATK 0/DEF 0) in Defense Position. They cannot be Tributed for a Tribute Summon.' };
  const step = parseActions(scapegoat).effects[0].steps.find((s) => s.do === 'token');
  const r = applyStep({ mine: empty(), theirs: empty(), step, picks: [], me: 'ann', opponent: 'bob', turn: 3 });
  assert.equal(r.mine.m1[1].noTributeSummon, true);
});
