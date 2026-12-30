// Batch 86: cards that count what was just Tributed or destroyed, and rules for battles around one card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, unpaidTribute, candidates, withCount, applyStep } from '../shared/card-actions.js';
import { applyRestrictions, attackProblems, attacksAllowed } from '../shared/restrictions.js';
import { statRuleChange } from '../shared/stat-rules.js';
import { applyLaterRule, laterEntry } from '../shared/later.js';
import { applyTopRules } from '../shared/top-rules.js';
import { lockProblems } from '../shared/turn-locks.js';
import { applyRoomRules } from '../src/rules.js';
import { unanswerable } from '../shared/activation-responses.js';

let id = 33950;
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

test('Virus Cannon asks for as many Spells as were Tributed', () => {
  const [tribute, theirs] = effectsOf('Virus Cannon')[0].steps;
  const token = card('Sheep', { type: 'Token Monster', frameType: 'token', isToken: true });
  assert.equal(candidates({ mine: board({ m: [card('A'), token] }), theirs: board(), step: tribute }).length, 1);
  assert.equal(count(theirs, board(), [], 2).step.pick.n, 2);
  // One is enough for "any number"; none isn't.
  const unpaid = (m) => unpaidTribute({ mine: board({ m }), theirs: board(), steps: [tribute], self: null, source: null });
  assert.equal(unpaid([card('A')]), null);
  assert.match(unpaid([]), /Tribute any number/);
});

test('Absorbing Jar: each player draws for their own Set cards, and nothing can be Set afterwards', () => {
  const [wreck, draw, drawTheirs] = effectsOf('Absorbing Jar')[0].steps;
  const set = (name, user) => trap(name, { set: true, user });
  const mine = board({ s: [set('A', 'yugi'), spellCard('Up')] }), theirs = board({ s: [set('B', 'kaiba'), set('C', 'kaiba')] });
  const picks = candidates({ mine, theirs, step: wreck });
  assert.equal(picks.length, 3);
  assert.deepEqual([count(draw, mine, picks).n, count(drawTheirs, mine, picks).n], [1, 2]);
  const r = room(mine, theirs, { locks: [{ kind: 'noSet', by: 'yugi', turn: 3, source: 'Absorbing Jar' }] });
  assert.match(lockProblems(r, 'yugi', { kind: 'set', card: card('X') }).join(' '), /can't Set/);
  assert.doesNotMatch(lockProblems(r, 'yugi', { kind: 'normal', card: card('X') }).join(' '), /can't Set/);
});

test('Cybernetic Zone: back in the End Phase with double its ATK', () => {
  const steps = effectsOf('Cybernetic Zone')[0].steps, dragon = card('Cyber End Dragon', { atk: 4000, exists: false });
  const before = room({ ...board(), banishedZone: [dragon] }, board(), { phase: 'main2' });
  before.duel.later = [laterEntry(before.duel, steps[1], { me: 'yugi', ids: [dragon.uid], source: 'Cybernetic Zone' })];
  const after = applyLaterRule(before, { ...before, duel: { ...before.duel, phase: 'end' } });
  assert.equal(slotOf(after, 1).gained.atk, 4000);
  assert.equal(after.hostBoard.banishedZone.length, 0);
});

test('Sonic Shooter attacks directly past monsters only with no Spells or Traps behind them, for its original ATK', () => {
  const shooter = card('Sonic Shooter', { atk: 2300, originalAtk: 1300, desc: "If there are no cards in your opponent's Spell & Trap Zone, this card can attack your opponent directly. If it does, the battle damage inflicted to your opponent is the original ATK of this card." });
  const foe = card('Foe', { user: 'kaiba' }), mine = board({ m: [shooter] });
  const r = applyRestrictions({ ...clash, targetDestroyed: false, damageToDefender: 2300 }, shooter, null, { attackerBoard: mine, defenderBoard: board({ m: [foe] }), turn: 3 });
  assert.equal(r.damageToDefender, 1300);
});

test('Elemental Absorber and Geomancer stop attacks by one Attribute', () => {
  const step = effectsOf('Elemental Absorber')[0].steps[1];
  assert.deepEqual(count(step, board(), [{ card: card('Fish', { attribute: 'WATER' }) }]).set, { absorbs: 'WATER' });
  const why = (attribute, theirs, target = null) => attackProblems({ attacker: card('A', { attribute }), attackerIndex: 1, target, mine: board(), theirs, turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).join(' ');
  const absorber = board({ s: [trap('Elemental Absorber', { absorbs: 'WATER', user: 'kaiba' })] });
  assert.match(why('WATER', absorber), /Elemental Absorber/);
  assert.equal(why('FIRE', absorber), '');
  const geo = card('Geomancer of the Ice Barrier', { geoWard: 'FIRE', user: 'kaiba' });
  assert.match(why('FIRE', board({ m: [geo] }), geo), /Geomancer/);
  assert.equal(why('WATER', board({ m: [geo] }), geo), '');
});

test('Intrigue Shield saves an Attack Position monster once a turn, and its player takes no battle damage from it', () => {
  const m = card('Weak'), foe = card('Foe', { user: 'kaiba', atk: 2500 });
  const shield = trap('Intrigue Shield', { equippedTo: { id: m.id, uid: m.uid } });
  const go = (x) => applyRestrictions({ ...clash, damageToDefender: 1000 }, foe, x, { attackerBoard: board({ m: [foe] }), defenderBoard: board({ m: [x], s: [shield] }), turn: 3 });
  assert.deepEqual([go(m).targetDestroyed, go(m).damageToDefender], [false, 0]);
  assert.equal(go({ ...m, defensePosition: true }).targetDestroyed, true);
});

test('Laevateinn finds the monster that destroyed another this turn, and nothing can answer it', () => {
  const killer = card('Killer', { user: 'kaiba' }), other = card('Other', { user: 'kaiba' });
  const theirs = board({ m: [killer, other] });
  const mine = { ...board(), graveyard: [card('Lost', { exists: false, killedBy: { id: killer.id, uid: killer.uid, turn: 3 } })] };
  const step = effectsOf('Nordic Relic Laevateinn')[0].steps[0];
  assert.deepEqual(candidates({ mine, theirs, step: count(step, mine, [], 0, theirs) }).map((o) => o.card.name), ['Killer']);
  assert.equal(candidates({ mine: board(), theirs, step: count(step, board(), [], 0, theirs) }).length, 0);
  assert.ok(unanswerable({ desc: "Cards and effects cannot be activated in response to this card's activation." }));
});

test('Spawn Alligator brings back a monster it was Tribute Summoned with', () => {
  const croc = card('Spawn Alligator', { tributes: [{ name: 'Snake', race: 'Reptile' }] });
  const gone = (name) => card(name, { exists: false, left: { turn: 3, from: 'field', to: 'graveyard' } });
  const mine = { ...board({ m: [croc] }), graveyard: [gone('Snake'), gone('Bird')] };
  const step = effectsOf('Spawn Alligator')[0].steps[0];
  assert.deepEqual(candidates({ mine, theirs: board(), step: count(step, mine, [], 0, board(), self(croc)) }).map((o) => o.card.name), ['Snake']);
});

test('Fog King has its Tributes\' ATK; Hourglass of Courage has half its ATK, then double', () => {
  const change = (c, turn, base) => statRuleChange(c, { isSelf: true, c, base, room: { duel: { turn } } });
  assert.equal(change(card('Fog King', { tributes: [{ atk: 1800 }] }), 3, { atk: 0, def: 0 }).atk, 1800);
  const glass = card('Hourglass of Courage', { summonedTurn: 3 }), base = { atk: 1100, def: 1200 };
  assert.deepEqual([3, 5, 6].map((t) => change(glass, t, base).atk), [-550, -550, 1100]);
  assert.equal(change({ ...glass, specialSummoned: true }, 3, base), null);
});

test('Malicious Fiend turns the other player\'s monsters to Attack Position as their Battle Phase starts', () => {
  const fiend = card('Evil HERO Malicious Fiend'), hidden = card('Hidden', { user: 'kaiba', set: true, defensePosition: true });
  const go = (turnPlayer) => { const r = lpBoth(room(board({ m: [fiend] }), board({ m: [hidden] }), { turnPlayer })); return slotOf(applyTopRules(r, { ...r, duel: { ...r.duel, phase: 'battle' } }), 1, 'guestBoard'); };
  assert.deepEqual([go('kaiba').set, go('kaiba').defensePosition, go('kaiba').mustAttackId], [false, false, fiend.uid]);
  assert.equal(go('yugi').set, true);
});

test('Pyramid of Light takes Andro Sphinx with it; Miracle Jurassic Egg counts Dinosaurs', () => {
  const pyramid = trap('Pyramid of Light'), sphinx = card('Andro Sphinx');
  const before = lpBoth(room(board({ m: [sphinx], s: [pyramid] }), board()));
  const after = applyTopRules(before, { ...before, hostBoard: { ...before.hostBoard, st: board().st } });
  assert.equal(after.hostBoard.banishedZone[0].name, 'Andro Sphinx');
  assert.equal(slotOf(applyTopRules(before, before), 1).name, 'Andro Sphinx');
  const egg = card('Miracle Jurassic Egg'), rex = card('Rex', { race: 'Dinosaur', exists: false });
  const nest = lpBoth(room(board({ m: [egg] }), board()));
  const laid = applyTopRules(nest, { ...nest, hostBoard: { ...nest.hostBoard, graveyard: [rex] } });
  assert.equal(slotOf(laid, 1).counters, 2);
  assert.equal(slotOf(applyTopRules(laid, laid), 1).counters, 2);
});

test('Rhinotaurus attacks twice after 2 of the opponent\'s monsters were destroyed by battle', () => {
  const lost = () => card('Lost', { user: 'kaiba', exists: false, killedBy: { id: 1, turn: 3 } });
  const n = (graveyard) => { const r = lpBoth(room(board({ m: [card('Rhinotaurus')] }), { ...board(), graveyard }, { phase: 'battle' })); return attacksAllowed(slotOf(applyTopRules(r, r), 1), { turn: 3 }); };
  assert.deepEqual([n([lost()]), n([lost(), lost()])], [1, 2]);
});

test('Heroic Retribution Sword shares battle damage; Power Giant stops effect damage in its battles', () => {
  const hero = card('Heroic Challenger'), sword = trap('Heroic Retribution Sword', { equippedTo: { id: hero.id, uid: hero.uid } });
  const pendingAttack = { by: 'kaiba', at: 1, attackerId: 9, attackerUid: 'x', targetId: hero.id, targetUid: hero.uid };
  const before = lpBoth(room(board({ m: [hero], s: [sword] }), board(), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack }));
  const after = applyTopRules(before, { ...before, hostBoard: { ...before.hostBoard, lifePoints: 7000 }, duel: { ...before.duel, pendingAttack: null } });
  assert.deepEqual([after.hostBoard.lifePoints, after.guestBoard.lifePoints], [7000, 7000]);
  // Its monster was destroyed in that battle, and the Sword with it: the attacker still goes.
  const foe = card('Foe', { user: 'kaiba' }), fight = { ...pendingAttack, attackerId: foe.id, attackerUid: foe.uid };
  const set2 = { ...before, guestBoard: { ...before.guestBoard, m1: board({ m: [foe] }).m1 }, duel: { ...before.duel, pendingAttack: fight } };
  const lost = applyTopRules(set2, { ...set2, hostBoard: { ...set2.hostBoard, m1: board().m1, st: board().st, lifePoints: 7000 }, duel: { ...set2.duel, pendingAttack: null } });
  assert.deepEqual([lost.guestBoard.lifePoints, lost.guestBoard.graveyard.map((c) => c.name)], [7000, ['Foe']]);
  const giant = card('Power Giant');
  const hit = (pa) => { const r = lpBoth(room(board({ m: [giant] }), board(), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: pa })); return applyTopRules(r, { ...r, hostBoard: { ...r.hostBoard, lifePoints: 7500 } }, 'kaiba').hostBoard.lifePoints; };
  assert.equal(hit({ by: 'kaiba', at: 1, attackerId: 9, attackerUid: 'x', targetId: giant.id, targetUid: giant.uid }), 8000);
  assert.equal(hit(null), 7500);
});

test('How a card got to the graveyard is remembered until the turn ends', () => {
  const c = card('Gone'), before = room(board({ m: [c] }), board());
  const write = (was, next) => applyRoomRules(was, next, { writer: 'yugi' });
  const sent = write(before, { ...before, hostBoard: { ...before.hostBoard, m1: board().m1, graveyard: [{ ...c, exists: false }] } });
  assert.equal(sent.hostBoard.graveyard[0].left.turn, 3);
  // Any later change that turn used to clear it.
  const later = write(sent, { ...sent, duel: { ...sent.duel, phase: 'end' } });
  assert.equal(later.hostBoard.graveyard[0].left.to, 'graveyard');
  // Back in the hand, it's gone.
  const back = write(later, { ...later, hostBoard: { ...later.hostBoard, graveyard: [], hand: later.hostBoard.graveyard } });
  assert.equal(back.hostBoard.hand[0].left, undefined);
});
