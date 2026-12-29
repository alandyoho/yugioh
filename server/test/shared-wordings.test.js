// Wordings many cards share, and the cards finished with them (late December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, targetShieldOf, boardNeedsProblem } from '../shared/card-actions.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksDirectly, attacksAllowed, applyRestrictions, isUnaffected, canBeTargeted, otherMaterialProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { fewerTributes, setsFaceUp } from '../shared/lasting-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applySpecial } from '../src/special-effects.js';
import { applyLocks } from '../shared/lockdown.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const theirs = { user: 'kaiba' };
const at = (card, zone, index) => ({ card, id: card.id, side: 'mine', zone, index });
const as = (r, writer) => ({ writer });
const step = (effect, i) => effect.steps[i];
const effectsOf = (name, extra = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...extra })).effects;
const attack = (a, ai, t, ti, by = 'yugi') => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti, status: 'declared' });


import { momentHolds } from '../shared/moments.js';
import { modernWords } from '../shared/old-wordings.js';
import { lastingRulesOf } from '../shared/lasting-rules.js';

// The app's own file: it isn't beside the server where only the server is deployed.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const phase = (host, guest, duel) => room(board(host), board(guest), duel);
const names = (b, row = 'm1') => b[row].map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);

test('"Activate only when/if ..." is read as the condition of what follows', () => {
  const t = { type: 'Trap Card' };
  assert.equal(modernWords("Activate only when your opponent's monster declares an attack. Destroy it.", t), "When your opponent's monster declares an attack: Destroy it.");
  assert.equal(modernWords('You can only activate this card if you control a "Frog" monster. Draw 1 card.', t), 'If you control a "Frog" monster: Draw 1 card.');
  const monster = { type: 'Effect Monster' };
  assert.equal(modernWords('Activate only when X. Draw 1 card.', monster), 'Activate only when X. Draw 1 card.', 'monsters are left alone');
  const croak = parseActions(trap('Des Croaking', { desc: 'Activate only while you control 3 face-up "Des Frogs". Destroy all cards your opponent controls.' })).effects[0];
  const frogs = (n) => board({ m: Array.from({ length: n }, () => mon('Des Frog')) });
  assert.ok(boardNeedsProblem(croak, frogs(2), board()));
});

test('conditions on Life Points, hands and banished cards are checked, not asked', () => {
  const b = (mine, theirs) => ({ mine: board(mine), theirs: board(theirs) });
  assert.equal(momentHolds("when your opponent's Life Points are 3000 or less", b({}, { lifePoints: 3000 })), true);
  assert.equal(momentHolds("when your opponent's Life Points are 3000 or less", b({}, { lifePoints: 3100 })), false);
  assert.equal(momentHolds("when the difference between both players' Life Points is 8000 or more", b({ lifePoints: 100 }, { lifePoints: 8100 })), true);
  const gone = Array.from({ length: 7 }, () => off(mon('Gone')));
  assert.equal(momentHolds('if 7 or more of your cards are currently removed from play', b({ banishedZone: gone }, {})), true);
  assert.equal(momentHolds('when your opponent has 5 or more cards in their hand', b({}, { hand: gone.slice(0, 4) })), false);
});

test('the Karakuri change position when they are attacked; Scrap Goblin is destroyed after the battle', () => {
  const a = mon('A', 1500), k = mon('Karakuri', 1500, 1000, { ...theirs, desc: 'When this Attack Position card is selected as an attack target, change it to Defense Position.' });
  const before = phase({ m: [a] }, { m: [k] }, { phase: 'battle' });
  const after = { ...before, duel: { ...before.duel, pendingAttack: attack(a, 1, k, 1) } };
  const r = applyRoomRules(before, after, as(0, 'yugi'));
  assert.equal((r.guestBoard.m1[1].card || r.guestBoard.m1[1]).defensePosition, true);
  const again = applyRoomRules(r, { ...r, duel: { ...r.duel, pendingAttack: { ...r.duel.pendingAttack, status: 'responding' } } }, as(0, 'kaiba'));
  assert.equal((again.guestBoard.m1[1].card || again.guestBoard.m1[1]).defensePosition, true, 'only once');
  const g = mon('Scrap Goblin', 0, 500, { ...theirs, defensePosition: true, desc: 'If this Defense Position card is selected as an attack target, destroy this card at the end of the Battle Phase.' });
  const b1 = phase({ m: [a] }, { m: [g] }, { phase: 'battle' });
  const hit = applyRoomRules(b1, { ...b1, duel: { ...b1.duel, pendingAttack: attack(a, 1, g, 1) } }, as(0, 'yugi'));
  const calm = { ...hit, duel: { ...hit.duel, pendingAttack: null } };
  const done = applyRoomRules(calm, { ...calm, duel: { ...calm.duel, phase: 'main2' } }, as(0, 'yugi'));
  assert.deepEqual(names(done.guestBoard), []);
  assert.equal(done.guestBoard.graveyard.length, 1);
});

test('cards that need a Field Spell, or another card, are destroyed without it', () => {
  const m = mon('Malefic', 2400, 2000, { desc: 'If there is no face-up Field Spell on the field, destroy this card.' });
  const field = st('Umi', { race: 'Field' });
  const slots = [null, null, null, null, null, field].map((x) => x || empty());
  const before = phase({ m: [m], s: slots }, {}, {});
  assert.deepEqual(names(applyRoomRules(before, { ...before, duel: { ...before.duel, note: 1 } }, as(0, 'yugi')).hostBoard), ['Malefic']);
  assert.deepEqual(names(applyRoomRules(before, { ...before, hostBoard: board({ m: [m] }) }, as(0, 'yugi')).hostBoard), []);
});

test('the Guardians need their Equip Card, and Spirit Messages need Destiny Board', () => {
  const g = off(mon('Guardian Grarl', 2500, 1000, { desc: 'Cannot be Summoned unless you control a "Gravity Axe - Grarl".' }));
  const axe = st('Gravity Axe - Grarl', { race: 'Equip' });
  assert.ok(lockProblems(room(board({ hand: [g] }), board()), 'yugi', { kind: 'normal', card: g }).length);
  assert.equal(lockProblems(room(board({ hand: [g], s: [axe] }), board()), 'yugi', { kind: 'normal', card: g }).length, 0);
  const msg = off(st('Spirit Message "I"', { desc: 'This card can only be placed on the field by the effect of "Destiny Board".' }));
  assert.ok(lockProblems(room(board({ hand: [msg] }), board()), 'yugi', { kind: 'activate', card: msg }).length);
});

test('Tributes: two for one, and none at all when the board allows it', { skip: !tribute && 'needs the app source' }, () => {
  const { tributeWorth, canSkipTributes } = tribute;
  const visionary = { desc: 'You can Tribute Summon this card by Tributing 1 "Gravekeeper\'s" monster.' };
  assert.equal(tributeWorth({ name: "Gravekeeper's Spy" }, visionary), 2);
  assert.equal(tributeWorth({ name: 'Sangan' }, visionary), 1);
  const angler = { desc: 'When Tribute Summoning a WATER monster, you can treat this 1 monster as 2 Tributes.' };
  assert.equal(tributeWorth(angler, { attribute: 'WATER', desc: '' }), 2);
  assert.equal(tributeWorth(angler, { attribute: 'FIRE', desc: '' }), 1);
  const shark = { desc: 'If your opponent controls 2 or more monsters, you can Normal Summon this card without Tributing.' };
  assert.equal(canSkipTributes(shark, board(), board({ m: [mon('A')] })), false);
  assert.equal(canSkipTributes(shark, board(), board({ m: [mon('A'), mon('B')] })), true);
});

test('Familiar-Possessed pierce only when Summoned by their own effect; Exploder Dragon spares both players', () => {
  const desc = 'If this card Special Summoned by its own effect attacks a Defense Position monster, inflict piercing battle damage.';
  const wall = mon('Wall', 0, 500, { ...theirs, defensePosition: true });
  const fight = (a) => applyRestrictions({ targetDestroyed: true, attackerDestroyed: false, defending: true, damageToDefender: 0, damageToAttacker: 0, notes: [] }, a, wall, { attackerBoard: board({ m: [a] }), defenderBoard: board({ m: [wall] }), turn: 3 });
  assert.equal(fight(mon('Familiar-Possessed - Hiita', 1850, 1500, { desc })).damageToDefender, 0);
  assert.equal(fight(mon('Familiar-Possessed - Hiita', 1850, 1500, { desc, byOwnEffect: true })).damageToDefender, 1350);
  const exploder = mon('Exploder Dragon', 1000, 0, { desc: 'Neither player takes any battle damage from attacks involving this attacking card.' });
  const big = mon('Big', 2000, 0, theirs);
  assert.equal(applyRestrictions({ targetDestroyed: false, attackerDestroyed: true, damageToDefender: 0, damageToAttacker: 1000, notes: [] }, exploder, big, { attackerBoard: board({ m: [exploder] }), defenderBoard: board({ m: [big] }), turn: 3 }).damageToAttacker, 0);
  const cave = mon('Cave Dragon', 2000, 100, { race: 'Dragon', desc: 'This card cannot declare an attack unless you control another Dragon-Type monster.' });
  const go = (m) => attackProblems({ attacker: cave, attackerIndex: 1, target: wall, mine: board({ m }), theirs: board({ m: [wall] }), turn: 3, duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi' } }).length;
  assert.ok(go([cave]));
  assert.equal(go([cave, mon('Other', 1, 1, { race: 'Dragon' })]), 0);
});

test("an Extra Deck monster's materials line no longer hides its lasting rule", () => {
  const a = mon('Mermail Abyssgaios', 2800, 1600, { type: 'XYZ Monster', desc: '2 Level 7 WATER monsters\nWhile this face-up card has Xyz Material, Level 5 or higher monsters cannot attack.' });
  assert.equal(lastingRulesOf(a)[0].kind, 'noAttack');
});

test('Vice Dragon arrives with half its ATK and DEF; Contract with Exodia needs all five', () => {
  const vice = off(mon('Vice Dragon', 2000, 2400, { level: 5, desc: 'x' }));
  const e = parseActions(vice).effects[0];
  assert.ok(boardNeedsProblem(e, board(), board(), vice));
  assert.equal(boardNeedsProblem(e, board(), board({ m: [mon('Foe')] }), vice), null);
  const r = applyStep({ mine: board({ hand: [vice] }), theirs: board(), step: e.steps[0], picks: [{ side: 'mine', zone: 'hand', index: 0, card: vice }], me: 'yugi', opponent: 'kaiba', position: 'attack', turn: 3, self: { ...at(vice, 'hand', 0) } });
  const where = r.mine.m1.findIndex((x) => (x.card || x).exists);
  const now = currentStats(room(r.mine, r.theirs), 'hostBoard', where);
  assert.deepEqual([now.atk, now.def], [1000, 1200]);
  const contract = parseActions(st('Contract with Exodia', { desc: 'x' })).effects[0];
  const five = ['Exodia the Forbidden One', 'Right Arm of the Forbidden One', 'Left Arm of the Forbidden One', 'Right Leg of the Forbidden One', 'Left Leg of the Forbidden One'].map((n) => off(mon(n)));
  assert.ok(boardNeedsProblem(contract, board({ graveyard: five.slice(1) }), board()));
  assert.equal(boardNeedsProblem(contract, board({ graveyard: five }), board()), null);
});

test('Sword Hunter can equip only what it destroyed by battle this turn', () => {
  const hunter = mon('Sword Hunter', 2450, 1700, { desc: 'x' }), foe = mon('Foe', 1000, 1000, theirs);
  const before = room(board({ m: [hunter] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: attack(hunter, 1, foe, 1) });
  const after = applyRoomRules(before, room(before.hostBoard, board({ graveyard: [off(foe)], lifePoints: 6550 }), { phase: 'battle' }), as(0, 'yugi'));
  assert.equal(after.guestBoard.graveyard[0].killedBy.id, hunter.id);
});

test('Kiseitai is offered when it is attacked face-down', () => {
  const k = mon('Kiseitai', 300, 800, { set: true, defensePosition: true, desc: 'x' }), a = mon('A', 1500, 0, theirs);
  const before = room(board({ m: [k] }), board({ m: [a] }), { phase: 'battle', turnPlayer: 'kaiba' });
  const after = { ...before, duel: { ...before.duel, pendingAttack: attack(a, 1, k, 1, 'kaiba') } };
  const found = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual(found.map((f) => f.card.name), ['Kiseitai']);
});
