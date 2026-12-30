// Batch 88: cards whose rule the server keeps once they're played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, candidates, withCount, applyStep, countOf } from '../shared/card-actions.js';
import { attackProblems, canBeTargeted } from '../shared/restrictions.js';
import { activeLocks, lockOn } from '../shared/lockdown.js';
import { countdownOf } from '../shared/countdowns.js';
import { applyLeftStamps } from '../shared/revivals.js';
import { applyTopRules } from '../shared/top-rules.js';
import { copyKey } from '../shared/copies.js';

let id = 35950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const clash = { attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };

const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });


const to = (r, duel, boards = {}) => ({ ...r, ...boards, duel: { ...r.duel, ...duel } });
const doStep = (step, mine, theirs, picks, me) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', self: me, turn: 3 });

test('Leo: only open to the opponent in its controller\'s Main Phase 2', () => {
  const leo = card('Leo, the Keeper of the Sacred Tree', { type: 'Synchro Monster' });
  const r = room(board({ m: [leo] }), board(), { phase: 'main1' });
  const hit = (x, byOwner) => canBeTargeted(slotOf(x, 1), { byOwner, board: x.hostBoard, other: x.guestBoard });
  assert.deepEqual([hit(r, false), hit(r, true)], [false, true]);
  const two = applyTopRules(r, to(r, { phase: 'main2' }));
  assert.equal(hit(two, false), true);
  assert.equal(hit(applyTopRules(two, to(two, { phase: 'end' })), false), false);
});

test('Corridor of Agony: monsters from the Deck are negated and cannot attack', () => {
  const trap1 = spellCard('Corridor of Agony', { race: 'Continuous' }), a = card('A', { summonedFrom: 'deck', specialSummoned: true }), b = card('B', { summonedFrom: 'hand', specialSummoned: true });
  const mine = board({ m: [a, b], s: [trap1] }), locks = activeLocks(room(mine, board()));
  assert.deepEqual([lockOn(locks, a, 'm1', 'hostBoard'), lockOn(locks, b, 'm1', 'hostBoard')], ['Corridor of Agony', null]);
  const why = (c) => attackProblems({ attacker: c, attackerIndex: 1, target: null, mine, theirs: board(), turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).join(' ');
  assert.match(why(a), /Corridor/);
  assert.doesNotMatch(why(b), /Corridor/);
});

test('Ancient Forest: defenders stand up without flipping, attackers go after the Battle Phase', () => {
  const step = effectsOf('Ancient Forest')[0].steps[0], mine = board({ m: [card('D', { defensePosition: true, set: true }), card('Up')] });
  const picks = candidates({ mine, theirs: board(), step });
  assert.deepEqual(picks.map((p) => p.card.name), ['D']);
  const got = doStep(step, mine, board(), picks).mine.m1[1];
  const c = got.card || got;
  assert.deepEqual([c.set, c.defensePosition, !!c.flipSilenced], [false, false, true]);
  const r = room(board({ m: [card('Hit', { attackedTurn: 3 }), card('Still')], s: [spellCard('Ancient Forest', { race: 'Field' })] }), board(), { phase: 'battle' });
  assert.deepEqual(applyTopRules(r, to(r, { phase: 'main2' })).hostBoard.graveyard.map((x) => x.name), ['Hit']);
});

test('Solemn Authority: no other effect targets its Aesir, and it leaves in the 2nd Standby Phase', () => {
  const auth = trap('Solemn Authority', { desc: 'Send this card to the GY during your 2nd Standby Phase after activation.' }), thor = card('Thor, Lord of the Aesir');
  const step = effectsOf('Solemn Authority')[0].steps[0], mine = board({ m: [thor], s: [auth] });
  const s = { side: 'mine', zone: 'spelltraps', index: 1, card: auth };
  const after = doStep(step, mine, board(), candidates({ mine, theirs: board(), step, self: s }), s).mine;
  const c = after.m1[1].card || after.m1[1];
  assert.equal(c.solemnBy, copyKey(auth));
  assert.equal(canBeTargeted(c, { byOwner: true, board: after, other: board() }), false);
  assert.equal(canBeTargeted(c, { byOwner: true, board: { ...after, st: board().st }, other: board() }), true);
  assert.deepEqual(countdownOf(auth), { kind: 'standby', n: 2 });
});

test('Vylon Vanguard draws for each Equip Card it had', () => {
  const v = card('Vylon Vanguard'), eq = (n) => trap(n, { equippedTo: { id: v.id, uid: v.uid } });
  const r = room(board({ m: [v], s: [eq('A'), eq('B')] }), board());
  const after = applyLeftStamps(r, 'kaiba', to(r, {}, { hostBoard: { ...board(), graveyard: [{ ...v, exists: false }] } }));
  const gone = after.hostBoard.graveyard[0];
  assert.equal(gone.left.equips, 2);
  assert.equal(countOf(effectsOf('Vylon Vanguard')[0].steps[0].per, { mine: after.hostBoard, theirs: board(), self: gone }), 2);
});

test('Queen of Thorns: 1000 LP for a monster from the hand, not for a Plant', () => {
  const lose = (race) => {
    const queen = card('Queen of Thorns', { type: 'Synchro Monster', race: 'Plant' }), c = card('New', { race });
    const r = lpBoth(room({ ...board({ m: [queen] }), hand: [{ ...c, exists: false }] }, board()));
    return applyTopRules(r, to(r, {}, { hostBoard: { ...r.hostBoard, hand: [], m1: board({ m: [queen, c] }).m1 } })).hostBoard.lifePoints;
  };
  assert.deepEqual([lose('Warrior'), lose('Plant')], [7000, 8000]);
});

test('Lucky Cloud and Guard Penalty draw when their condition is met', () => {
  const lucky = (names) => {
    const r = room(board(), board(), { phase: 'main2', locks: [{ by: 'yugi', turn: 3, kind: 'luckyCloud', source: 'Lucky Cloud' }], normalNames: { turn: 3, yugi: [names[0]] }, did: { turn: 3, yugi: { specials: names.slice(1).map((name) => ({ name })) } } });
    return applyTopRules(r, to(r, { phase: 'end' })).hostBoard.returning;
  };
  assert.deepEqual(lucky(['Cloudian - Altus', 'Cloudian - Altus']), [{ draw: 2 }]);
  assert.equal(lucky(['Cloudian - Altus', 'Cloudian - Turbulence']), undefined);
  const spell1 = spellCard('Guard Penalty', { exists: false }), foe = card('Foe', { user: 'kaiba', guardTurn: 3, guardBy: copyKey(spell1) });
  const r = room({ ...board(), graveyard: [spell1] }, board({ m: [foe] }));
  const down = applyTopRules(r, to(r, {}, { guestBoard: board({ m: [{ ...foe, defensePosition: true }] }) }));
  assert.deepEqual(down.hostBoard.returning, [{ draw: 1 }]);
  assert.equal(slotOf(down, 1, 'guestBoard').guardTurn, null);
});

test('Constellar Meteor: a monster that survives a Constellar is shuffled into the Deck', () => {
  const star = card('Constellar Pollux'), foe = card('Foe', { user: 'kaiba' });
  const pendingAttack = { by: 'yugi', at: 1, attackerIndex: 1, attackerId: star.id, attackerUid: star.uid, targetIndex: 1, targetId: foe.id, targetUid: foe.uid };
  const go = (locks) => { const r = lpBoth(room(board({ m: [star] }), board({ m: [foe] }), { phase: 'battle', pendingAttack, locks })); return applyTopRules(r, to(r, { pendingAttack: null })).guestBoard; };
  const gone = go([{ by: 'yugi', turn: 3, kind: 'constellarMeteor', source: 'Constellar Meteor' }]);
  assert.deepEqual(gone.returning.map((x) => [x.pile, x.card.name]), [['mainDeck', 'Foe']]);
  assert.equal(go([]).returning, undefined);
});

test('G.B. Hunter keeps the field out of the Deck; Dimension Fortress Weapon keeps the Deck out of the graveyard', () => {
  const step = { do: 'move', to: 'deck', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1 } };
  const foe = board({ m: [card('Foe', { user: 'kaiba' })] }), picks = (mine) => candidates({ mine, theirs: foe, step });
  const stay = board({ m: [card('G.B. Hunter')] });
  const kept = doStep(step, stay, foe, picks(stay));
  assert.equal((kept.theirs.m1[1].card || kept.theirs.m1[1]).name, 'Foe');
  assert.match(kept.replaced.join(' '), /G\.B\. Hunter/);
  const send = { do: 'move', to: 'graveyard', pick: { from: ['deck'], side: 'mine', filter: { kind: 'monster' }, n: 1 } };
  const from = (m) => candidates({ mine: board({ m }), theirs: board(), mainDeck: [card('In Deck', { exists: false })], step: send }).length;
  assert.deepEqual([from([]), from([card('Dimension Fortress Weapon')])], [1, 0]);
});
