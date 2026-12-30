// Batch 83, and more cards that answer an activation: with conditions on its monster, setting a Trap
// again, turning a monster to Defense Position, taking the damage as LP, and from the graveyard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findActivationResponses, payResponse, linkFor, applyChainRule, followUpEffect, describeActivationResponse } from '../shared/activation-responses.js';
import { findTriggers } from '../shared/triggers.js';
import { parseActions, candidates, withCount, applyStep } from '../shared/card-actions.js';
import { applyLeftFieldRule } from '../src/rules.js';
import { applyTopRules } from '../shared/top-rules.js';
import { applyControlEquips } from '../shared/control-equips.js';
import { effectProof, summonProblems } from '../shared/restrictions.js';

let id = 30950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
// kaiba activates `source` (in m1 or st, zone 1); yugi may answer with `name`.
const against = (source, mine, duel = {}) => {
  const kind = /Monster/.test(source.type) ? 'monster' : /Trap/.test(source.type) ? 'trap' : 'spell';
  const c = { ...source, user: 'kaiba' };
  const theirs = board(kind === 'monster' ? { m: [c] } : { s: [c] });
  const pending = { by: 'kaiba', board: 'guestBoard', kind, name: c.name, id: c.id, uid: c.uid, zone: kind === 'monster' ? 'monsters' : 'spelltraps', index: 1, at: 100, turn: 3 };
  return room(mine, theirs, { turnPlayer: 'kaiba', pendingActivation: pending, ...duel });
};
const optionsOf = (r) => findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingActivation, room: r });
const answer = (r, name, more = {}) => {
  const option = optionsOf(r).find((o) => o.card.name === name && o.entry);
  assert.ok(option, `${name} is offered`);
  const paid = payResponse({ option, responder: r.hostBoard, turn: 3, ...more });
  const next = { ...r, hostBoard: paid, duel: { ...r.duel, pendingActivation: { ...linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 3, under: r.duel.pendingActivation }), passed: true } } };
  return applyChainRule(r, next);
};
const set = (name, race = 'Counter', more = {}) => trap(name, { race, set: true, setTurn: 1, ...more });

test('Malfunction Sets the Trap again; Memory Loss turns the monster to Defense Position', () => {
  const trapped = against(trap('Jar of Greed', { set: false }), board({ s: [set('Malfunction')] }));
  const after = answer(trapped, 'Malfunction');
  assert.equal(after.duel.activationAnswer.negated, true);
  assert.equal(after.guestBoard.st[1].set, true);
  assert.equal(after.guestBoard.graveyard.length, 0);
  assert.equal(after.hostBoard.lifePoints, 7500);
  const lost = answer(against(card('Foe'), board({ s: [set('Memory Loss', 'Normal')] })), 'Memory Loss');
  assert.equal(lost.guestBoard.m1[1].defensePosition, true);
  assert.equal(lost.duel.activationAnswer.negated, true);
  assert.equal(optionsOf(against(card('Foe', { defensePosition: true }), board({ s: [set('Memory Loss', 'Normal')] }))).filter((o) => o.entry).length, 0);
});

test('Xyz Wrath: Level 5 or higher, an Xyz Monster of yours, a discard, once per turn', () => {
  const xyz = card('My Xyz', { type: 'XYZ Monster', frameType: 'xyz', level: null, rank: 4 });
  const mine = () => board({ m: [xyz], s: [trap('Xyz Wrath', { race: 'Continuous' })], hand: [card('Cost')] });
  const big = against(card('Big', { level: 7 }), mine());
  const after = answer(big, 'Xyz Wrath', { discard: big.hostBoard.hand[0] });
  assert.deepEqual(after.guestBoard.graveyard.map((c) => c.name), ['Big']);
  assert.deepEqual(after.hostBoard.graveyard.map((c) => c.name), ['Cost']);
  assert.equal(after.hostBoard.st[1].name, 'Xyz Wrath');
  const wrath = big.hostBoard.st[1];
  assert.equal(optionsOf({ ...big, duel: { ...big.duel, used: after.duel.used } }).filter((o) => o.card.name === wrath.name).length, 0);
  assert.equal(optionsOf(against(card('Small', { level: 4 }), mine())).length, 0);
  assert.equal(optionsOf(against(card('Big', { level: 7 }), board({ s: [trap('Xyz Wrath', { race: 'Continuous' })], hand: [card('Cost')] }))).length, 0);
});

test('Overwhelm needs a Tribute Summoned Level 7; Gemini Counter turns a Gemini monster face-down', () => {
  const big = card('Lord', { level: 8, tributeSummoned: true });
  const gone1 = answer(against(card('Foe'), board({ m: [big], s: [set('Overwhelm')] })), 'Overwhelm');
  assert.deepEqual(gone1.guestBoard.graveyard.map((c) => c.name), ['Foe']);
  assert.equal(optionsOf(against(card('Foe'), board({ m: [card('Lord', { level: 8 })], s: [set('Overwhelm')] }))).filter((o) => o.entry).length, 0);
  const twin = card('Twin', { type: 'Gemini Effect Monster', frameType: 'effect' });
  const spell = card('Some Spell', { type: 'Spell Card', frameType: 'spell', race: 'Normal' });
  const down = answer(against(spell, board({ m: [twin], s: [set('Gemini Counter')] })), 'Gemini Counter');
  assert.equal(down.hostBoard.m1[1].set, true);
  assert.equal(down.hostBoard.m1[1].defensePosition, true);
  assert.deepEqual(down.guestBoard.graveyard.map((c) => c.name), ['Some Spell']);
});

test('Bujingi Turtle answers from the graveyard and is banished; Inzektor Orb is sent away', () => {
  const r = against(card('Foe'), board({ m: [card('Bujin Yamato')], graveyard: [card('Bujingi Turtle'), card('Bujingi Turtle')] }));
  assert.equal(optionsOf(r).length, 1);
  const after = answer(r, 'Bujingi Turtle');
  assert.deepEqual(after.hostBoard.banishedZone.map((c) => c.name), ['Bujingi Turtle']);
  assert.equal(after.hostBoard.graveyard.length, 1);
  assert.equal(after.guestBoard.m1[1].name, 'Foe');
  assert.equal(after.duel.activationAnswer.negated, true);
  assert.equal(optionsOf(against(card('Foe'), board({ graveyard: [card('Bujingi Turtle')] }))).length, 0);
  const orb = answer(against(card('Foe'), board({ m: [card('Inzektor Ant')], s: [trap('Inzektor Orb')] })), 'Inzektor Orb');
  assert.deepEqual(orb.hostBoard.graveyard.map((c) => c.name), ['Inzektor Orb']);
});

test('Energy-Absorbing Monolith takes the damage as LP; Guard Mines, Fusion Guard and Retort go on afterwards', () => {
  const burn = card('Ookazi', { type: 'Spell Card', frameType: 'spell', race: 'Normal' });
  const absorbed = answer(against(burn, board({ s: [set('Energy-Absorbing Monolith', 'Normal')] })), 'Energy-Absorbing Monolith');
  assert.equal(absorbed.duel.activationAnswer.negated, false);
  assert.equal(absorbed.duel.activationAnswer.reflect, 'absorb');
  const mines = answer(against(card('Foe'), board({ s: [set('Guard Mines', 'Normal')] })), 'Guard Mines');
  assert.deepEqual(followUpEffect(mines.duel.followUps[0], card('Guard Mines')).steps, [{ do: 'lp', who: 'opponent', amount: -500 }]);
  const guard = answer(against(burn, board({ s: [set('Fusion Guard')] })), 'Fusion Guard');
  assert.equal(followUpEffect(guard.duel.followUps[0], card('Fusion Guard')).steps[0].pick.random, true);
  const mine = board({ s: [set('Retort')], graveyard: [{ ...burn, id: 1, uid: 'mine' }, card('Other')] });
  const back = answer(against(burn, mine), 'Retort');
  const effect = followUpEffect(back.duel.followUps[0], card('Retort'));
  assert.deepEqual(candidates({ mine: back.hostBoard, theirs: back.guestBoard, step: effect.steps[0] }).map((o) => o.card.uid), ['mine']);
  assert.equal(optionsOf(against(burn, board({ s: [set('Retort')] }))).filter((o) => o.entry).length, 0);
  assert.match(describeActivationResponse(optionsOf(against(burn, board({ s: [set('Energy-Absorbing Monolith', 'Normal')] })))[0].entry), /gain LP equal/);
});

test('Star Blast takes 1 Level for each 500 LP; Vehicroid Connection Zone protects what it Summons', () => {
  const level = parseActions(card('Star Blast', { type: 'Spell Card', race: 'Normal' })).effects[0].steps[1];
  const blast = card('Star Blast', { type: 'Spell Card', race: 'Normal', paidLp: 1500 });
  const mine = board({ m: [card('Eight', { level: 8 })], s: [blast] });
  const self = { side: 'mine', zone: 'spelltraps', index: 1, card: blast };
  const step = withCount(level, mine, [], 0, null, { theirs: board(), self, turn: 3 });
  assert.equal(step.by, -3);
  // From the hand: that card, not the monster in the zone with its number.
  const held = card('Held', { level: 7 }), hands = board({ m: [card('Eight', { level: 8 })], hand: [card('Junk'), held], s: [blast] });
  const inHand = candidates({ mine: hands, theirs: board(), step, self }).find((o) => o.card.uid === held.uid);
  const after = applyStep({ mine: hands, theirs: board(), step, picks: [inHand], me: 'yugi', opponent: 'kaiba', turn: 3, self }).mine;
  assert.equal(after.hand[1].levelNow, 4);
  assert.equal(after.m1[1].levelNow, undefined);
  // The server keeps it in the hand that turn only.
  assert.equal(applyLeftFieldRule(room(after, board())).hostBoard.hand[1].levelNow, 4);
  assert.equal(applyLeftFieldRule(room(after, board(), { turn: 4 })).hostBoard.hand[1].levelNow, undefined);
  const proof = card('Union', { effectProof: true });
  assert.equal(effectProof(proof), true);
  const board2 = board({ m: [proof] });
  const r = applyStep({ mine: board(), theirs: board2, step: { do: 'negate', pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1 } }, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: proof, id: proof.id }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.ok(!r.theirs.m1[1].negated);
});

test('Destruction Punch destroys an attacker whose ATK was lower than the DEF', () => {
  const run = (atk) => {
    const wall = card('Wall', { def: 2000, defensePosition: true }), foe = card('Foe', { atk, user: 'kaiba' });
    const mine = board({ m: [wall], s: [set('Destruction Punch', 'Normal')] }), theirs = board({ m: [foe] });
    const before = room(mine, theirs, { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', attackerId: foe.uid, attackerIndex: 1, attackerName: 'Foe', targetId: wall.uid, targetIndex: 1, targetName: 'Wall', at: 5 } });
    return findTriggers(before, { ...before, duel: { ...before.duel, pendingAttack: null } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Destruction Punch').length;
  };
  assert.equal(run(1500), 1);
  assert.equal(run(2000), 0);
});

test('Falling Down takes the monster and needs an Archfiend; Reptilianne Servant goes with other monsters; The Big Saturn stays out of the hand', () => {
  const desc = 'Activate this card by targeting an opponent\'s monster; equip this card to it. Take control of it. Destroy this card unless you control an "Archfiend" card. During each of your opponent\'s Standby Phases: You take 800 damage.';
  const foe = card('Foe', { user: 'kaiba' });
  const falling = trap('Falling Down', { type: 'Spell Card', race: 'Equip', archetype: 'Archfiend', desc, equippedTo: { board: 'guestBoard', index: 1, id: foe.id, uid: foe.uid } });
  const before = room(board({ s: [{ ...falling, equippedTo: null }] }), board({ m: [foe] }));
  const taken = applyControlEquips(before, room(board({ s: [falling] }), board({ m: [foe] })));
  assert.equal(taken.hostBoard.m1.filter((c) => c.name === 'Foe').length, 1);
  assert.equal(applyTopRules(before, taken).hostBoard.graveyard.map((c) => c.name).join(), 'Falling Down');
  const kept = { ...taken, hostBoard: { ...taken.hostBoard, m1: taken.hostBoard.m1.map((c, i) => (i === 4 ? card('Archfiend Soldier') : c)) } };
  assert.equal(applyTopRules(before, kept).hostBoard.graveyard.length, 0);
  const servant = card('Reptilianne Servant', { desc: 'Destroy this card if there are face-up monsters on the field other than this card. Destroy this card when it is targeted by the effect of a Spell or Trap Card. Neither player can Normal Summon a monster while this card is face-up on the field.' });
  const alone = room(board({ m: [servant] }), board({ m: [card('Hidden', { set: true })] }));
  assert.equal(applyTopRules(alone, alone).hostBoard.graveyard.length, 0);
  const beside = room(board({ m: [servant] }), board({ m: [foe] }));
  assert.equal(applyTopRules(alone, beside).hostBoard.graveyard.length, 1);
  const saturn = card('The Big Saturn', { desc: 'Cannot be Special Summoned from the hand or Deck.' });
  assert.match(summonProblems(saturn, { how: 'special', from: 'hand', boards: [board(), board()], duel: { turn: 3 }, username: 'yugi' }).join(' '), /from the hand/);
});
