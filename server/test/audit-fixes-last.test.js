// The last cards the audit of 1 January 2027 found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, withCount, counterProblem, deckNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { attackProblems } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { chosenAgain, replayWrite } from '../shared/attack-replay.js';
import { findTriggers, ownAttackTraps } from '../shared/triggers.js';
import { findBattleTricks } from '../shared/battle-tricks.js';
import { resolveSummonResponse, describeSummonResponse, SUMMON_RESPONSES } from '../shared/summon-responses.js';
import { SUBSTITUTE_SENTENCES, equipSubstitute } from '../shared/substitutes.js';
import { applyTurnRecord } from '../shared/turn-locks.js';
import { applyTopRules } from '../shared/top-rules.js';
let id = 96950;
const card = (name, more = {}) => ({ id: ++id, uid: `z${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const spell = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Continuous', atk: null, def: null, level: null, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', atk: null, def: null, level: null, ...more });
const foe = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const offers = (before, after, name, me = 'yugi') => findTriggers(before, after, { me, board: me === 'yugi' ? 'hostBoard' : 'guestBoard' }).filter((t) => t.card.name === name);
const effectsOf = (name, more) => parseActions(card(name, more)).effects;
// The cards a step takes when it's carried out from this offer.
const taken = (offer, i, mine, theirs, rolled) => {
  let step = withCount(offer.effect.steps[i], mine, [], 0, null, { theirs, self: offer.self, turn: 3 });
  if (rolled) step = { ...step, pick: { ...step.pick, levelsOfRoll: undefined, filter: { ...step.pick.filter, levels: [rolled] } } };
  return candidates({ mine, theirs, step, self: offer.self }).map((o) => o.card.name);
};

test('one use for every monster Summoned together', () => {
  const pair = () => [foe('A', { specialSummoned: true, level: 4, atk: 1900 }), foe('B', { specialSummoned: true, level: 5, atk: 800 })], old = foe('Old');
  const go = (watcher, where, i, rolled) => {
    const [a, b] = pair(), mine = board(where === 'm' ? { m: [watcher] } : { s: [watcher] }), theirs = board({ m: [old, a, b] });
    const found = offers(room(mine, board({ m: [old] })), room(mine, theirs), watcher.name);
    return [found.length, found[0] && taken(found[0], i, mine, theirs, rolled)];
  };
  assert.deepEqual(go(card('Shining Elf', { frameType: 'xyz', type: 'XYZ Monster', xyzMaterials: [card('M')] }), 'm', 1), [1, ['A', 'B']]);
  assert.deepEqual(go(card('Catoblepas and the Witch of Fate'), 'm', 1), [1, ['A', 'B']]);
  assert.deepEqual(go(trap('Dice-nied', { race: 'Continuous' }), 's', 1, 5), [1, ['B']]);
  // Only those with 1000 or more ATK.
  assert.deepEqual(go(trap('Automatic Laser', { set: true, setTurn: 1 }), 's', 1), [1, ['A']]);
});

test('Void Trap Hole: 1 of the monsters, and the Summon itself goes through', () => {
  const entry = SUMMON_RESPONSES['Void Trap Hole'], a = foe('A', { atk: 2500 }), b = foe('B', { atk: 3000 }), small = foe('C', { atk: 1000 });
  const pending = { by: 'kaiba', board: 'guestBoard', summons: [a, b, small].map((c, i) => ({ index: i + 1, id: c.id, uid: c.uid, name: c.name, how: 'special', atk: c.atk })) };
  const go = (picked) => resolveSummonResponse({ entry, responder: board(), summoner: board({ m: [a, b, small] }), pending, names: { responder: 'yugi', summoner: 'kaiba' }, picked }).destroyed;
  assert.deepEqual([go(a.uid), go(b.uid), go(null), go(small.uid)], [['A'], ['B'], ['B'], ['B']]);
  assert.doesNotMatch(describeSummonResponse(entry), /negate the Summon/);
});

test('Evilswarm Obliviwisp: what it destroyed has no Graveyard effects, and is left where it is', () => {
  const wisp = card('Evilswarm Obliviwisp'), sangan = foe('Sangan', { desc: 'If this card is sent from the field to the GY: Add 1 monster with 1500 or less ATK from your Deck to your hand.' });
  const pa = { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: wisp.id, targetIndex: 1, targetId: sangan.id };
  const go = (own) => offers(room(board({ m: [own] }), board({ m: [sangan] }), { phase: 'battle', pendingAttack: { ...pa, attackerId: own.id } }), room(board({ m: [own] }), board({ graveyard: [{ ...sangan, exists: false, destroyedTurn: 3 }] }), { phase: 'battle' }), 'Sangan', 'kaiba').length;
  assert.deepEqual([go(wisp), go(card('Other'))], [0, 1]);
  const theirs = board({ graveyard: [{ ...sangan, exists: false }] }), step = effectsOf(wisp.name).flatMap((e) => e.steps).find((s) => s.do === 'negate') || { do: 'negate', pick: { battled: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1 } };
  assert.deepEqual(candidates({ mine: board({ m: [wisp] }), theirs, step, self: { battled: { side: 'theirs', zone: 'graveyard', index: 0, id: sangan.id, uid: sangan.uid } } }), []);
});

test('Dragunity Javelin: also when it was banished instead', () => {
  const j = card('Dragunity Javelin', { race: 'Dragon' }), host = card('Dragunity Legionnaire', { race: 'Winged Beast' });
  const go = (more, to = 'banishedZone') => offers(room(board({ m: [j, host] }), board()), room(board({ m: [gone, host], [to]: [{ ...j, exists: false, ...more }] }), board()), j.name);
  const [offer] = go({ destroyedTurn: 3 });
  assert.deepEqual([go({ destroyedTurn: 3 }).length, go({}).length], [1, 0]);
  const mine = board({ m: [gone, host], banishedZone: [{ ...j, exists: false }] }), step = offer.effect.steps[0];
  const r = applyStep({ mine, theirs: board(), step, self: offer.self, picks: candidates({ mine, theirs: board(), step, self: offer.self }), me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual([r.mine.banishedZone.length, r.mine.st.filter((c) => c && c.name === j.name).length], [0, 1]);
});

test('Armor Breaker goes instead of the equipped monster, in battle only', () => {
  const words = 'A monster can only be equipped with 1 Union Monster at a time. If the equipped monster would be destroyed by battle, this card is destroyed instead.';
  const sub = equipSubstitute(card('Armor Breaker', { desc: words }));
  assert.ok(sub && sub.battle && !sub.effect);
  assert.equal(equipSubstitute(card('The Allure Queen', { desc: 'If this card would be destroyed by battle, the equipped monster is destroyed instead.' })), null);
  assert.ok(SUBSTITUTE_SENTENCES.some((x) => x.test(words)));
});

test('ZS - Vanish Sage: only the monsters just banished', () => {
  const sage = card('ZS - Vanish Sage'), a = card('A'), earlier = card('E', { exists: false, left: { turn: 3, from: 'field', to: 'banished' } });
  const before = room(board({ m: [sage, a], banishedZone: [earlier] }), board(), { phase: 'battle' }), mine = board({ m: [sage], banishedZone: [earlier, { ...a, exists: false }] });
  const [offer] = offers(before, room(mine, board(), { phase: 'battle' }), sage.name);
  assert.deepEqual(taken(offer, 1, mine, board()), ['A']);
});

test('DZW - Chimera Clad: the second attack is on the same monster', () => {
  const host = card('Number C39: Utopia Ray'), a = foe('A'), b = foe('B'), theirs = board({ m: [a, b] });
  const step = effectsOf('DZW - Chimera Clad').flatMap((e) => e.steps).find((s) => s.do === 'attackTwice');
  const r = applyStep({ mine: board({ m: [host] }), theirs, step, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: host }], self: { side: 'mine', zone: 'spelltraps', index: 1, battled: { side: 'theirs', zone: 'monsters', index: 1, id: a.id, uid: a.uid } }, me: 'yugi', opponent: 'kaiba', turn: 3 });
  const no = (target) => attackProblems({ attacker: r.mine.m1[1], attackerIndex: 1, target, mine: r.mine, theirs, turn: 3, duel: { turn: 3, turnPlayer: 'yugi', attacks: [1] } }).length > 0;
  assert.deepEqual([no(a), no(b), no(null)], [false, true, true]);
});

test('The Big Saturn: its damage to you is damage', () => {
  const step = effectsOf('The Big Saturn').flatMap((e) => e.steps).find((s) => s.ownDamage);
  const go = (m) => withCount(step, board({ m }), [], 0, null, { theirs: board(), self: null, turn: 3 });
  assert.equal(go([card('Des Wombat')]).amount, 0);
  assert.equal(go([card('Life Stream Dragon')]).amount, 0);
  assert.equal(go([card('Des Wombat', { negated: true })]).equalTo, 'atk');
});

test('Geo Genex switches back when the last small Genex goes', () => {
  const geo = card('Geo Genex', { atk: 1800, def: 2800, level: 6 }), small = card('Genex Controller', { level: 3 });
  let mine = board({ m: [geo, small] });
  const effect = effectsOf(geo.name)[0], self = { side: 'mine', zone: 'monsters', index: 1, card: geo, id: geo.id, uid: geo.uid };
  for (const s of effect.steps) mine = applyStep({ mine, theirs: board(), step: withCount(s, mine, [], 0, null, { theirs: board(), self, turn: 3 }), picks: [{ ...self }], self, me: 'yugi', opponent: 'kaiba', turn: 3 }).mine;
  const before = room(mine, board()), atk = (r) => currentStats(r, 'hostBoard', 1).atk;
  assert.equal(atk(before), 2800);
  assert.equal(atk(applyTopRules(before, { ...before }, 'yugi')), 2800);
  assert.equal(atk(applyTopRules(before, room(board({ m: [mine.m1[1]] }), board()), 'yugi')), 1800);
});

test('Spellstone Sorcerer Karood: a Spellstone Counter from any of your cards', () => {
  const k = card('Spellstone Sorcerer Karood', { desc: 'place 1 Spellstone Counter on this card (max. 1).' });
  const stone = (counters) => trap('Powersink Stone', { race: 'Continuous', desc: 'place 1 Spellstone Counter on this card (max. 2).', counters }), other = spell('Citadel', { desc: 'place 1 Spell Counter on this card', counters: 3 });
  const steps = effectsOf(k.name).find((e) => e.steps[0].do === 'uncounter').steps, go = (s) => counterProblem({ mine: board({ m: [k], s }), theirs: board(), steps, self: { card: k }, turn: 3 });
  assert.equal(go([stone(1)]), null);
  assert.match(go([other]), /no Spellstone Counters/);
  const r = applyStep({ mine: board({ m: [k], s: [other, stone(1)] }), theirs: board(), step: steps[0], picks: [], self: { side: 'mine', zone: 'monsters', index: 1, card: k }, me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual([r.mine.st[1].counters, r.mine.st[2].counters], [3, 0]);
});

test('Ghostrick Doll: its End Phase effect comes wherever it is', () => {
  const doll = card('Ghostrick Doll', { flippedTurn: 3 });
  const flipped = applyTurnRecord(room(board({ m: [{ ...doll, set: true, flippedTurn: undefined }] }), board()), room(board({ m: [doll] }), board()));
  const did = flipped.duel.did;
  assert.deepEqual(did.dolls, [{ key: doll.uid, by: 'yugi' }]);
  // A room still waiting for its second player.
  assert.deepEqual(applyTurnRecord(room(board(), undefined), room(board({ m: [doll] }), undefined)).duel.did.dolls, did.dolls);
  const go = (mine, more = {}) => { const before = room(mine, board(), { phase: 'main2', did, ...more }); return offers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, doll.name).length; };
  assert.deepEqual([go(board({ m: [doll] })), go(board({ m: [{ ...doll, set: true }] })), go(board({ graveyard: [{ ...doll, exists: false }] })), go(board()), go(board({ graveyard: [{ ...doll, exists: false, flippedTurn: undefined }] }), { did: undefined })], [1, 1, 1, 0, 0]);
});

test('Iron Core Specimen Lab: the destroyed monster\'s owner searches, whoever has the Field Spell', () => {
  const lab = spell('Iron Core Specimen Lab', { race: 'Field' }), koa = foe("Koa'ki Meiru Guardian");
  const go = (me, more = {}) => offers(room(board({ s: [lab] }), board({ m: [koa] }), { phase: 'end' }), room(board({ s: [lab] }), board({ graveyard: [{ ...koa, exists: false, destroyedTurn: 3, ...more }] }), { phase: 'end' }), lab.name, me).length;
  assert.deepEqual([go('yugi'), go('kaiba'), go('kaiba', { destroyedTurn: undefined })], [0, 1, 0]);
});

test('Scrap Rage: also the Scrap monster you attack', () => {
  const a = card('A', { atk: 2000 }), scrap = foe('Scrap Golem', { defensePosition: true, def: 1400 }), rage = trap('Scrap Rage', { race: 'Counter', desc: 'Activate only during damage calculation, if a Defense Position "Scrap" monster on the field is being attacked.', setTurn: 1 });
  const go = (target) => findBattleTricks(room(board({ m: [a], s: [rage] }), board({ m: [target] }), { phase: 'battle', pendingAttack: { by: 'yugi', status: 'damageStep', attackerIndex: 1, attackerId: a.id, targetIndex: 1, targetId: target.id } }), 'attacker').filter((t) => t.card.name === rage.name);
  const [t] = go(scrap);
  assert.deepEqual([t.self.battling.side, t.self.battling.id], ['theirs', scrap.id]);
  assert.equal(go(foe('Other', { defensePosition: true })).length, 0);
});

test('Meklord Factory: also for the opponent\'s Meklord you attack', () => {
  const a = card('A'), army = card('Meklord Army of Wisel', { exists: false }), f = (setTurn) => trap('Meklord Factory', { set: true, setTurn });
  const go = (target, setTurn = 1) => ownAttackTraps(room(board({ m: [a], s: [f(setTurn)], graveyard: [army] }), board({ m: [target] }), { phase: 'battle' }), { me: 'yugi', board: 'hostBoard', targetIndex: 1 });
  const mek = foe('Meklord Emperor Wisel');
  assert.deepEqual([go(mek).length, go(mek, 3).length, go(foe('B')).length, go({ ...mek, set: true }).length], [1, 0, 0, 0]);
  const offer = go(mek)[0];
  assert.deepEqual(candidates({ mine: board(), theirs: board({ m: [mek] }), step: offer.effect.steps[1], self: offer.self }).map((o) => o.side), ['theirs']);
});

test('cards shown to the other player', () => {
  const show = (name, more) => effectsOf(name, more).flatMap((e) => e.steps).filter((s) => s.do === 'show').map((s) => s.what);
  const t = { type: 'Spell Card', frameType: 'spell', race: 'Normal' };
  assert.deepEqual([show('The Humble Sentry', t), show('Appointer of the Red Lotus', { type: 'Trap Card', frameType: 'trap', race: 'Normal' }), show('The Stern Mystic'), show('Golden Ladybug')], [['hand'], ['hand'], ['set'], ['self']]);
  const bug = card('Golden Ladybug', { exists: false }), r = applyStep({ mine: board({ hand: [bug, card('B')] }), theirs: board(), step: { do: 'show', what: 'self' }, picks: [], self: { ...bug, zone: 'hand' }, me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual(r.mine.hand.map((c) => c.revealedTurn), [3, undefined]);
});

test('Artifact Ignition needs an Artifact monster in the Main Deck', () => {
  const e = effectsOf('Artifact Ignition', { type: 'Spell Card', frameType: 'spell', race: 'Quick-Play' })[0];
  assert.match(deckNeedsProblem(e, [card('Kuriboh')]), /Artifact/);
  assert.equal(deckNeedsProblem(e, [card('Artifact Scythe')]), null);
});

test('timing the player is asked about', () => {
  for (const [name, words] of [['Hieratic Dragon of Nuit', /targeted/], ['Evilswarm Thunderbird', /activated/], ['Vivid Knight', /exactly 1/]]) assert.ok(effectsOf(name).some((e) => words.test(e.whenText || '')), name);
});

test('R-Genex Oracle: added from the Deck by a Genex monster', () => {
  const o = card('R-Genex Oracle', { exists: false, desc: 'If this card is added from your Deck to your hand by the effect of a "Genex" monster, you can Special Summon this card from your hand.' });
  const undine = card('Genex Undine'), mine = board({ m: [undine] });
  const add = (by) => applyStep({ mine, theirs: board(), step: { do: 'move', to: 'hand', shown: true, pick: { from: ['deck'], side: 'mine', filter: {}, n: 1 } }, picks: [{ key: 'd', side: 'mine', zone: 'taken', index: -1, card: o }], self: { side: 'mine', zone: 'monsters', index: 1, card: by, id: by.id }, me: 'yugi', opponent: 'kaiba', turn: 3 }).mine;
  const go = (by) => offers(room(mine, board()), room(add(by), board()), o.name).length;
  assert.deepEqual([go(undine), go(card('Sangan'))], [1, 0]);
});

test('Meklord Factory: the attacking player chooses again once the target is gone', () => {
  const was = { by: 'yugi', status: 'own', attackerIndex: 1, attackerId: 1, attackerName: 'A', targetIndex: 1, targetId: 2, targetName: 'Meklord Emperor Granel' };
  const write = replayWrite('yugi', was.targetName);
  assert.deepEqual([write['duel.pendingAttack.status'], write['duel.event'].gone], ['replay', was.targetName]);
  const next = chosenAgain({ ...was, status: 'replay' }, null)['duel.pendingAttack'];
  assert.deepEqual([next.status, next.instead, next.targetIndex], ['declared', true, null]);
});
