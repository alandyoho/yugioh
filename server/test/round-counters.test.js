import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counterWinAt, counterWinners, counterRules } from '../shared/counters.js';
import { countOf, parseActions } from '../shared/card-actions.js';

const venom = { id: 1, name: 'Vennominaga', type: 'Effect Monster', desc: 'When 3 Hyper-Venom Counters are on this card, you win the Duel.' };

test('counter wins: 3 Hyper-Venom Counters win the Duel', () => {
  assert.equal(counterWinAt(venom), 3);
  const room = (n) => ({ host: 'a', opponent: 'b', hostBoard: { m1: [{ ...venom, exists: true, counters: n }, null], st: [] }, guestBoard: { m1: [], st: [] } });
  assert.deepEqual(counterWinners(room(2)), []);
  assert.deepEqual(counterWinners(room(3)), ['a']);
});

test('"put 1 Spell Counter" each time either player activates a Spell', () => {
  const rules = counterRules({ id: 2, name: 'Flame Lord', desc: 'Each time you or your opponent activates 1 Spell Card, put 1 Spell Counter on this card.' });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].on, 'spell');
});

test('counters on this card count from where the card is', () => {
  assert.equal(countOf({ self: 'counters' }, { self: { zone: 'spelltraps', index: 0, card: { counters: 4 } } }), 4);
  assert.equal(countOf({ self: 'counters' }, { self: { counters: 2, desc: 'x' } }), 2);
});

test('remove counters to destroy: the cost, then the effect', () => {
  const p = parseActions({ id: 3, name: 'Flame Lord', type: 'Effect Monster', desc: 'Remove 3 Spell Counters from this card to destroy all monsters on the field except this card.' });
  const steps = p.effects[0].steps;
  assert.equal(steps[0].do, 'uncounter');
  assert.equal(steps[0].n, 3);
});

test('Token rules: no attacks, no Synchro Material, no Tribute the turn they arrive', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const { tributeBlock, materialBlock } = await import('../shared/restrictions.js');
  const board = () => ({ m1: [null, null, null, null, null], st: [], hand: [], graveyard: [], banishedZone: [] });
  const photon = parseActions({ id: 4, name: 'Photon Sanctuary', type: 'Spell Card', race: 'Normal', desc: 'Special Summon 2 "Photon Tokens" (Thunder-Type/LIGHT/Level 4/ATK 2000/DEF 0) in Defense Position. These Tokens cannot attack or be used as Synchro Material Monsters.' }).effects[0].steps[0];
  const made = applyStep({ mine: board(), theirs: board(), step: photon, picks: [], me: 'a', opponent: 'b', turn: 3 }).mine.m1.filter(Boolean);
  assert.equal(made.length, 2);
  assert.equal(made[0].chainedNoAttack, 'Photon Sanctuary');
  assert.ok(materialBlock(made[0], 'synchro', {}));
  const dandy = parseActions({ id: 5, name: 'Dandylion', type: 'Effect Monster', desc: 'Special Summon 2 "Fluff Tokens" (Plant-Type/WIND/Level 1/ATK 0/DEF 0) in Defense Position. These Tokens cannot be Tributed for a Tribute Summon during the turn they are Special Summoned.' }).effects[0].steps[0];
  const fluff = applyStep({ mine: board(), theirs: board(), step: dandy, picks: [], me: 'a', opponent: 'b', turn: 3 }).mine.m1.find(Boolean);
  assert.ok(tributeBlock(fluff, 'summon', { name: 'X', turn: 3 }));
  assert.equal(tributeBlock(fluff, 'summon', { name: 'X', turn: 4 }), null);
});

test('equips: the equipped monster as a pick, and its position and effect rules', async () => {
  const { candidates } = await import('../shared/card-actions.js');
  const { equipRuleOn, EQUIP_NO_POSITION_CHANGE, effectProof } = await import('../shared/restrictions.js');
  const mon = { id: 'm', name: 'M', exists: true, type: 'Effect Monster', user: 'a' };
  const unit = { id: 'u', name: 'Morphtronic Repair Unit', exists: true, type: 'Spell Card', desc: 'Special Summon the selected monster and equip it with this card. The equipped monster cannot change its Battle Position. The equipped monster cannot be destroyed by card effects.', equippedTo: { index: 2, id: 'm' } };
  const mine = { m1: [null, null, mon, null, null], st: [unit, null, null, null, null], hand: [], graveyard: [] };
  const theirs = { m1: [null, null, null, null, null], st: [], hand: [], graveyard: [] };
  const lab = parseActions({ id: 7, name: 'Magical Labyrinth', type: 'Spell Card', race: 'Equip', desc: 'You can Tribute the equipped monster; Special Summon 1 "Wall Shadow" from your Deck.' }).effects[0];
  const got = candidates({ mine, theirs, step: lab.steps[0], self: { side: 'mine', zone: 'spelltraps', index: 0, card: unit } });
  assert.deepEqual(got.map((o) => o.index), [2]);
  assert.ok(equipRuleOn(mon, [mine, theirs], EQUIP_NO_POSITION_CHANGE));
  assert.ok(effectProof(mon, { boards: [mine, theirs] }));
  assert.ok(!effectProof(mon, {}));
});

test('the Charmers: control lasts while this card is face-up', async () => {
  const { applyStep, candidates } = await import('../shared/card-actions.js');
  const { applyControlEquips } = await import('../shared/control-equips.js');
  const dharc = { id: 'd', name: 'Dharc the Dark Charmer', type: 'Flip Effect Monster', exists: true, user: 'a', desc: 'FLIP: Take control of 1 DARK monster your opponent controls, while this card remains face-up on the field.' };
  const foe = { id: 'f', name: 'Foe', type: 'Effect Monster', attribute: 'DARK', exists: true, user: 'b' };
  const empty = () => [null, null, null, null, null, null].map(() => ({ card: { exists: false } }));
  const mine = { m1: empty(), st: empty(), hand: [], graveyard: [] };
  const theirs = { m1: empty(), st: empty(), hand: [], graveyard: [] };
  mine.m1[1] = dharc; theirs.m1[2] = foe;
  const step = parseActions(dharc).effects[0].steps[0];
  assert.equal(step.whileFaceUp, true);
  const self = { side: 'mine', zone: 'monsters', index: 1, id: 'd', card: dharc };
  const picks = candidates({ mine, theirs, step, self });
  assert.equal(picks.length, 1);
  const done = applyStep({ mine, theirs, step, picks, me: 'a', opponent: 'b', turn: 2, self });
  const taken = done.mine.m1.find((s) => s && s.id === 'f');
  assert.equal(taken.controlWhile, 'd');
  const room = { host: 'a', opponent: 'b', hostBoard: done.mine, guestBoard: done.theirs };
  assert.ok(applyControlEquips(room, room).hostBoard.m1.some((s) => s && s.id === 'f'), 'kept while Dharc is face-up');
  const gone = { ...room, hostBoard: { ...done.mine, m1: done.mine.m1.map((s) => (s && s.id === 'd' ? { card: { exists: false } } : s)) } };
  const back = applyControlEquips(room, gone);
  assert.ok(!back.hostBoard.m1.some((s) => s && s.id === 'f'));
  assert.ok(back.guestBoard.m1.some((s) => s && s.id === 'f' && s.controlWhile === undefined), 'back to its owner');
});

test("your opponent's hand: their choice of discard, random destroy, return all, look", () => {
  const steps = (desc) => parseActions({ id: 8, name: 'X', type: 'Spell Card', race: 'Normal', desc }).effects[0].steps;
  const [d] = steps('Your opponent discards 1 card.');
  assert.equal(d.pick.side, 'theirs');
  assert.equal(d.pick.theirChoice, true);
  assert.equal(d.to, 'graveyard');
  const [r] = steps("You can discard 1 card; destroy 1 random card in your opponent's hand.").slice(1);
  assert.equal(r.pick.random, true);
  assert.equal(steps("Return all cards in your opponent's hand to the Deck.")[0].to, 'deck');
  assert.equal(steps("Look at your opponent's hand.")[0].do, 'look');
});

test('Tyrant Dragon: a Trap that targets it does nothing to it and is destroyed', async () => {
  const { applyStep, targetShieldOf } = await import('../shared/card-actions.js');
  const tyrant = { id: 't', name: 'Tyrant Dragon', type: 'Effect Monster', exists: true, user: 'b', desc: 'Negate any Trap effects that target this card on the field, and if you do, destroy that Trap.' };
  assert.deepEqual(targetShieldOf(tyrant), { spell: false, trap: true, opponentOnly: false, destroy: true });
  const trap = { id: 'x', name: 'Continuous Trap', type: 'Trap Card', race: 'Continuous', exists: true, user: 'a', desc: '' };
  const mine = { m1: [null, null, null, null, null, null], st: [null, trap, null, null, null, null], hand: [], graveyard: [] };
  const theirs = { m1: [null, tyrant, null, null, null, null], st: [], hand: [], graveyard: [] };
  const step = { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, target: true }, to: 'graveyard', destroy: true };
  const r = applyStep({ mine, theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: tyrant }], me: 'a', opponent: 'b', self: { side: 'mine', zone: 'spelltraps', index: 1, card: trap } });
  assert.ok(r.theirs.m1[1] && r.theirs.m1[1].exists, 'Tyrant Dragon stays');
  assert.ok(r.mine.graveyard.some((c) => c.id === 'x'), 'the Trap is destroyed');
  assert.match(r.replaced.join(' '), /negates Trap effects/);
});

test('the Archfiends roll a die when your opponent targets them', async () => {
  const { targetShieldOf } = await import('../shared/card-actions.js');
  const sk = { name: 'Shadowknight Archfiend', exists: true, desc: "When this card is targeted by the effect of a card controlled by your opponent, when resolving the effect, roll a six-sided die. If the result is 3, negate the effect and destroy the opponent's card." };
  assert.deepEqual(targetShieldOf(sk).faces, [3]);
  const skull = { name: 'Skull Archfiend of Lightning', exists: true, desc: "Before resolving an opponent's card effect that targets this card, roll a six-sided die, negate the effect if you roll 1, 3, or 6, and if you do, destroy that card." };
  assert.deepEqual(targetShieldOf(skull).faces, [1, 3, 6]);
  assert.equal(targetShieldOf(skull).monster, true);
});

test('attach: from the hand to this card, and this card onto a target', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const shark = { id: 's', name: 'Number 47', type: 'XYZ Monster', frameType: 'xyz', exists: true, user: 'a', xyzMaterials: [] };
  const fish = { id: 'f', name: 'Fish', type: 'Effect Monster', level: 3, attribute: 'WATER', user: 'a' };
  const mine = { m1: [null, shark, null, null, null, null], st: [null, null, null, null, null, null], hand: [fish], graveyard: [] };
  const theirs = { m1: [null, null, null, null, null, null], st: [], hand: [], graveyard: [] };
  const step = parseActions({ id: 1, name: 'N47', type: 'XYZ Monster', desc: 'When this card is Special Summoned: You can attach 1 Level 3 WATER monster from your hand or your side of the field to this card as an Xyz Material.' }).effects[0].steps[0];
  const r = applyStep({ mine, theirs, step, picks: [{ side: 'mine', zone: 'hand', index: 0, card: fish }], me: 'a', opponent: 'b', self: { side: 'mine', zone: 'monsters', index: 1, id: 's', card: shark } });
  assert.equal(r.mine.hand.length, 0);
  assert.deepEqual(r.mine.m1[1].xyzMaterials.map((c) => c.id), ['f']);
  const regen = { id: 'o', name: 'Overlay Regen', type: 'Spell Card', exists: true, user: 'a' };
  const mine2 = { ...mine, hand: [], st: [null, regen, null, null, null, null] };
  const st2 = parseActions({ id: 2, name: 'Overlay Regen', type: 'Spell Card', race: 'Normal', desc: 'Target 1 face-up Xyz Monster on the field; attach this card to it as an Xyz Material.' }).effects[0].steps.find((x) => x.do === 'attach');
  const r2 = applyStep({ mine: mine2, theirs, step: st2, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: shark }], me: 'a', opponent: 'b', self: { side: 'mine', zone: 'spelltraps', index: 1, card: regen } });
  assert.deepEqual(r2.mine.m1[1].xyzMaterials.map((c) => c.id), ['o']);
  assert.ok(!r2.mine.st[1] || !r2.mine.st[1].exists && !(r2.mine.st[1].card && r2.mine.st[1].card.exists));
});

test('Guardian Baou: a monster it destroys by battle has its graveyard effects negated', async () => {
  const { findTriggers } = await import('../shared/triggers.js');
  const sangan = { id: 'sg', name: 'Sangan', type: 'Effect Monster', race: 'Fiend', exists: true, user: 'a', desc: 'If this card is sent from the field to the GY: Add 1 monster with 1500 or less ATK from your Deck to your hand.' };
  const room = (foeDesc, alive) => ({
    host: 'a', opponent: 'b',
    hostBoard: { m1: [null, alive ? sangan : null, null, null, null, null], st: [], hand: [], graveyard: alive ? [] : [{ ...sangan, exists: false }] },
    guestBoard: { m1: [null, { id: 'gb', name: 'Foe', type: 'Effect Monster', exists: true, user: 'b', desc: foeDesc }, null, null, null, null], st: [], hand: [], graveyard: [] },
    duel: { turn: 2, turnPlayer: 'b', phase: 'battle', ...(alive ? { pendingAttack: { attackerId: 'gb', targetId: 'sg', by: 'b' } } : {}) },
  });
  const before = (d) => room(d, true), after = (d) => room(d, false);
  assert.equal(findTriggers(before(''), after(''), { me: 'a', board: 'hostBoard' }).length, 1, 'Sangan triggers normally');
  const baou = 'Negate the effects of monsters destroyed by battle with this card.';
  assert.equal(findTriggers(before(baou), after(baou), { me: 'a', board: 'hostBoard' }).length, 0, 'not after Guardian Baou');
});

test('Machine Duplication: Summons only copies with the target\'s name', async () => {
  const { withCount } = await import('../shared/card-actions.js');
  const p = parseActions({ id: 9, name: 'Machine Duplication', type: 'Spell Card', race: 'Normal', desc: 'Target 1 Machine monster you control with 500 or less ATK; Special Summon up to 2 monsters from your Deck with the same name as that face-up monster.' });
  const [choose, summon] = p.effects[0].steps;
  assert.equal(choose.do, 'choose');
  assert.equal(choose.pick.filter.atkMax, 500);
  const step = withCount(summon, { m1: [] }, [{ card: { name: 'Cyber Dragon' } }]);
  assert.equal(step.pick.filter.named, 'Cyber Dragon');
  assert.equal(step.pick.filter.exactName, true);
});

test('Spirit Reaper is destroyed after an effect that targets it resolves', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const reaper = { id: 'r', name: 'Spirit Reaper', type: 'Effect Monster', exists: true, user: 'b', atk: 300, desc: 'Cannot be destroyed by battle. After resolving a card effect that targets this face-up card, destroy this card.' };
  const spell = { id: 'x', name: 'Boost', type: 'Spell Card', race: 'Normal', exists: true, user: 'a', desc: '' };
  const mine = { m1: [null, null, null, null, null, null], st: [null, spell, null, null, null, null], hand: [], graveyard: [] };
  const theirs = { m1: [null, reaper, null, null, null, null], st: [], hand: [], graveyard: [] };
  const step = { do: 'position', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, target: true }, position: 'defense' };
  const r = applyStep({ mine, theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: reaper }], me: 'a', opponent: 'b', turn: 3, self: { side: 'mine', zone: 'spelltraps', index: 1, card: spell } });
  assert.ok(!(r.theirs.m1[1] && (r.theirs.m1[1].exists || (r.theirs.m1[1].card && r.theirs.m1[1].card.exists))), 'Spirit Reaper left the field');
  assert.ok(r.theirs.graveyard.some((c) => c.id === 'r'));
});

test('Traptrix Dionaea: the Set Trap is banished in the End Phase of your next turn', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const { applyEndPhaseRule } = await import('../src/rules.js');
  const p = parseActions({ id: 7, name: 'Traptrix Dionaea', type: 'Effect Monster', race: 'Plant', desc: 'When this card is Special Summoned: You can target 1 "Hole" Normal Trap Card in your Graveyard; Set that target, but banish it during the End Phase of your next turn if it is still on the field.' });
  const step = p.effects[0].steps[0];
  assert.equal(step.to, 'spelltraps');
  assert.equal(step.endPhase, 'banish');
  const hole = { id: 'h', name: 'Trap Hole', type: 'Trap Card', race: 'Normal', user: 'a' };
  const mine = { m1: [null, null, null, null, null, null], st: [null, null, null, null, null, null], hand: [], graveyard: [hole], banishedZone: [] };
  const r = applyStep({ mine, theirs: { m1: [], st: [], hand: [], graveyard: [] }, step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: hole }], me: 'a', opponent: 'b', turn: 3 });
  const zone = r.mine.st.findIndex((s) => s && s.exists);
  assert.ok(zone > 0 && r.mine.st[zone].set);
  assert.equal(r.mine.st[zone].endPhaseGo.turn, 5);
  const room = (phase, turn) => ({ host: 'a', opponent: 'b', hostBoard: { ...r.mine, m1: [null, null, null, null, null, null] }, guestBoard: { m1: [], st: [], hand: [], graveyard: [], banishedZone: [] }, duel: { turn, turnPlayer: 'a', phase } });
  const early = applyEndPhaseRule(room('main1', 3), room('end', 3));
  assert.ok(early.hostBoard.st[zone].exists, 'still there at the end of this turn');
  const later = applyEndPhaseRule(room('main1', 5), room('end', 5));
  assert.ok(!(later.hostBoard.st[zone] && (later.hostBoard.st[zone].exists || (later.hostBoard.st[zone].card && later.hostBoard.st[zone].card.exists))), 'gone in the End Phase of your next turn');
  assert.ok(later.hostBoard.banishedZone.some((c) => c.id === 'h'));
});

test('Ritual Raven can be the whole Tribute for a DARK Ritual Monster', async () => {
  const { ritualProblems, ritualRequirement } = await import('../shared/rituals.js');
  const raven = { name: 'Ritual Raven', level: 1, attribute: 'DARK', desc: 'If you Ritual Summon a DARK Ritual Monster, this 1 card can be used as the entire Tribute.' };
  const dark = ritualRequirement({ desc: 'This card is used to Ritual Summon any DARK Ritual Monster.' }, { level: 8, attribute: 'DARK' });
  const light = ritualRequirement({ desc: '' }, { level: 8, attribute: 'LIGHT' });
  assert.deepEqual(ritualProblems([raven], dark), []);
  assert.equal(ritualProblems([raven], light).length, 1);
});

test('Number 85: Crazy Box reads every die result', async () => {
  const p = parseActions({ id: 85, name: 'Number 85: Crazy Box', type: 'XYZ Monster', race: 'Fiend', desc: 'This card cannot attack. Once per turn: You can detach 1 Xyz Material from this card; roll a six-sided die and apply the result.\n1: Halve your Life Points. 2: Draw 1 card.\n3: Your opponent discards 1 card.\n4: Negate the effects of 1 face-up card on the field until the end of this turn.\n5: Destroy 1 card on the field. 6: Destroy this card.' });
  const steps = p.effects.flatMap((e) => e.steps);
  assert.ok(steps.some((s) => s.do === 'lp' && s.amount === 'half' && !s.cost));
  assert.ok(steps.some((s) => s.do === 'negate' && s.untilEndOfTurn && s.pick.from.includes('spelltraps')));
});
