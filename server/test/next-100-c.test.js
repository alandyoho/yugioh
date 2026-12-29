// Rules and handlers of the fifth hundred (January 2027).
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


import { modernWords } from '../shared/old-wordings.js';
import { lastingRulesOf } from '../shared/lasting-rules.js';

// The app's own file: it isn't beside the server where only the server is deployed.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const phase = (host, guest, duel) => room(board(host), board(guest), duel);
const names = (b, row = 'm1') => b[row].map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);


const find = (b, name, row = 'm1') => b[row].map((s) => s.card || s).find((c) => c.exists && c.name === name);
const equipTo = (c, m, index, b) => ({ ...c, equippedTo: { id: m.id, index, board: b } });


import { spellTrapProof } from '../shared/restrictions.js';
import { applyDeclaredRule } from '../shared/lasting-rules.js';
import { bonusNormalFits } from '../shared/special-flips.js';

const look = (step, extra) => withCount(step, extra.mine, extra.last || [], extra.moved || 0, extra.declared || null, { theirs: extra.theirs || board(), self: extra.self, turn: 3 });
const effects = (name, extra = {}) => parseActions(mon(name, 1000, 1000, { desc: 'x', ...extra })).effects;


import { damageStepOptions } from '../shared/battle-tricks.js';
import { findMoments } from '../shared/moments.js';

const standby = (r, who = 'yugi', turn = 3) => applyRoomRules({ ...r, duel: { ...r.duel, phase: 'draw', turn, turnPlayer: who } }, { ...r, duel: { ...r.duel, phase: 'standby', turn, turnPlayer: who } }, as(0, who));

test('Dark Snake Syndrome doubles each time', () => {
  let r = room(board({ s: [st('Dark Snake Syndrome')] }), board());
  r = standby(r); assert.deepEqual([r.hostBoard.lifePoints, r.guestBoard.lifePoints], [7800, 7800]);
  r = standby(r, 'kaiba', 4); assert.equal(r.hostBoard.lifePoints, 7800, "not in the opponent's");
  r = standby(r, 'yugi', 5); assert.equal(r.hostBoard.lifePoints, 7400);
});

test('Des Wombat stops effect damage only; Rainbow Life turns damage into Life Points', () => {
  const w = mon('Des Wombat', 1600, 300), before = room(board({ m: [w] }), board()), hit = room(board({ m: [w], lifePoints: 7000 }), board());
  assert.equal(applyRoomRules(before, hit, as(0, 'kaiba')).hostBoard.lifePoints, 8000);
  assert.equal(applyRoomRules(before, hit, as(0, 'yugi')).hostBoard.lifePoints, 7000, 'a cost of their own');
  const locks = [{ by: 'yugi', turn: 3, kind: 'rainbowLife', source: 'Rainbow Life' }], a = mon('A', 2000, 0, theirs);
  const fight = room(board(), board({ m: [a] }), { locks, phase: 'battle', turnPlayer: 'kaiba', pendingAttack: attack(a, 1, null, null, 'kaiba') });
  assert.equal(applyRoomRules(fight, { ...fight, hostBoard: board({ lifePoints: 6000 }), duel: { ...fight.duel, pendingAttack: null } }, as(0, 'yugi')).hostBoard.lifePoints, 10000);
  const other = room(board(), board(), { locks });
  assert.equal(applyRoomRules(other, { ...other, guestBoard: board({ lifePoints: 7000 }) }, as(0, 'yugi')).guestBoard.lifePoints, 7000);
});

test('Hino-Kagu-Tsuchi empties the hand as the turn begins', () => {
  const c = off(mon('X', 1, 1, theirs));
  const b = room(board(), board({ hand: [c] }), { phase: 'end', locks: [{ by: 'kaiba', turn: 4, kind: 'discardHand', source: 'Hino-Kagu-Tsuchi' }] });
  const r = applyRoomRules(b, { ...b, duel: { ...b.duel, turn: 4, turnPlayer: 'kaiba', phase: 'draw' } }, as(0, 'yugi'));
  assert.equal(r.guestBoard.hand.length, 0); assert.equal(r.guestBoard.graveyard.length, 1);
});

test('Spring of Rebirth answers a monster returned to the hand, not one destroyed', () => {
  const s = st('Spring of Rebirth'), m = mon('M', 1, 1, theirs), b = room(board({ s: [s] }), board({ m: [m] }));
  assert.equal(applyRoomRules(b, room(b.hostBoard, board({ hand: [off(m)] })), as(0, 'yugi')).hostBoard.lifePoints, 8500);
  assert.equal(applyRoomRules(b, room(b.hostBoard, board({ graveyard: [off(m)] })), as(0, 'yugi')).hostBoard.lifePoints, 8000);
});

test('monsters tied to a card are destroyed when it leaves (Raging Eria, Hysteric Party)', () => {
  const e = mon('Raging Eria'), m = mon('Fish', 1, 1, { tiedTo: { id: e.id, to: 'destroy' } }), b = room(board({ m: [e, m] }), board());
  assert.ok(find(applyRoomRules(b, { ...b, duel: { ...b.duel, note: 1 } }, as(0, 'yugi')).hostBoard, 'Fish'));
  const r = applyRoomRules(b, room(board({ m: [empty(), m], graveyard: [off(e)] }), board()), as(0, 'kaiba'));
  assert.equal(find(r.hostBoard, 'Fish'), undefined); assert.ok(r.hostBoard.graveyard.some((c) => c.name === 'Fish'));
});

test('the Mirrors negate monsters of their Attribute, not cards in the hand', () => {
  const mirror = trap('Shadow-Imprisoning Mirror', { ...theirs, desc: 'Negate all DARK monster effects activated on the field or in the Graveyard.' });
  const go = (c, b) => lockProblems(room(b, board({ s: [mirror] })), 'yugi', { kind: 'activate', card: c }).length;
  const dark = mon('D', 1, 1, { attribute: 'DARK' }), light = mon('L', 1, 1, { attribute: 'LIGHT' });
  assert.ok(go(dark, board({ m: [dark] }))); assert.equal(go(light, board({ m: [light] })), 0);
  assert.equal(go(off(dark), board({ hand: [off(dark)] })), 0);
});

test('stats: Unions, Dragonic Attack, Winged Kuriboh LV9, Hunter with 7 Weapons', () => {
  const a = mon('Aitsu', 100, 100), k = { ...equipTo(st('Koitsu', { type: 'Union Effect Monster' }), a, 1, 'hostBoard'), unionEquip: true };
  assert.equal(currentStats(room(board({ m: [a], s: [k] }), board()), 'hostBoard', 1).atk, 3100);
  const w = mon('W', 1000, 1000), d = equipTo(st('Dragonic Attack', { race: 'Equip', desc: 'x' }), w, 1, 'hostBoard'), r = room(board({ m: [w], s: [d] }), board());
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1500); assert.equal(find(applyDeclaredRule(r).hostBoard, 'W').race, 'Dragon');
  const lv = mon('Winged Kuriboh LV9', 0, 0, { desc: 'x' });
  assert.equal(currentStats(room(board({ m: [lv] }), board({ graveyard: [off(st('A')), off(st('B')), off(mon('C'))] })), 'hostBoard', 1).atk, 1000);
  const h = mon('The Hunter with 7 Weapons', 1000, 600, { desc: 'x', huntedRace: 'Dragon' }), go = (race) => battleStats(room(board({ m: [h] }), board({ m: [mon('F', 1, 1, { ...theirs, race })] })), { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 }).attacker.atk;
  assert.deepEqual([go('Dragon'), go('Fiend')], [2000, 1000]);
});

test('needs and counts: Element Dragon, Dyson Sphere, Rare Value, Transformation, Crystal Abundance', () => {
  const el = parseActions(mon('Element Dragon', 1500, 1200, { desc: 'This monster gets the following effect(s) while there is a monster(s) with the following Attribute(s) on the field: ● WIND: If this card destroyed your opponent\'s monster by battle, it can attack once again in a row.' })).effects.find((e) => e.trigger === 'battleKill');
  assert.ok(boardNeedsProblem(el, board(), board())); assert.equal(boardNeedsProblem(el, board(), board({ m: [mon('W', 1, 1, { attribute: 'WIND' })] })), null);
  const ds = mon('Number 9: Dyson Sphere', 2800, 3000), need = { boardNeeds: [{ foeAboveSelf: true }] };
  assert.ok(boardNeedsProblem(need, board({ m: [ds] }), board({ m: [mon('F', 2700)] }), ds)); assert.equal(boardNeedsProblem(need, board({ m: [ds] }), board({ m: [mon('F', 2900)] }), ds), null);
  const cb = (n) => st(`Crystal Beast ${n}`, { type: 'Effect Monster', crystal: true }), rare = parseActions(st('Rare Value', { desc: 'x' })).effects[0];
  assert.ok(boardNeedsProblem(rare, board({ s: [cb(1)], m: [mon('Crystal Beast X')] }), board())); assert.equal(boardNeedsProblem(rare, board({ s: [cb(1), cb(2)] }), board()), null);
  const tr = parseActions(trap('Ninjitsu Art of Transformation', { desc: 'x' })).effects[0].steps[1];
  assert.equal(look(tr, { mine: board(), last: [{ card: mon('N', 1, 1, { level: 4 }) }] }).pick.filter.levelMax, 7);
  const ab = parseActions(st('Crystal Abundance', { desc: 'x' })).effects[0].steps[2];
  assert.equal(look(ab, { mine: board(), last: [{ side: 'mine', card: mon('A') }, { side: 'theirs', card: mon('B') }, { side: 'theirs', card: mon('C') }] }).pick.n, 2);
});

test('Mist Valley Thunderbird is offered when it returns to the hand from the field', () => {
  const t = mon('Mist Valley Thunderbird', 1200, 700, { desc: 'When this face-up card on the field returns to the hand, Special Summon it.' });
  const b = room(board({ m: [t] }), board()), a = room(board({ hand: [off(t)] }), board());
  assert.equal(findMoments(b, a, { me: 'yugi', board: 'hostBoard' }).length, 1);
  assert.equal(findMoments(room(board(), board()), a, { me: 'yugi', board: 'hostBoard' }).length, 0);
});

test('Acid Golem stops its controller Special Summoning', () => {
  const g = mon('Number 30: Acid Golem of Destruction', 3000, 3000, { desc: 'You cannot Special Summon any monsters.' }), c = off(mon('X')), r = room(board({ m: [g], hand: [c] }), board());
  assert.ok(lockProblems(r, 'yugi', { kind: 'special', card: c }).length); assert.equal(lockProblems(r, 'kaiba', { kind: 'special', card: c }).length, 0);
});

test('Exploder Dragonwing only answers a monster with no more ATK; Il Blud never looks in the opponent\'s hand', () => {
  const w = mon('Exploder Dragonwing', 2400, 1600, { desc: 'x' });
  const go = (atk) => { const t = mon('T', atk, 0, theirs); return damageStepOptions(room(board({ m: [w] }), board({ m: [t] }), { phase: 'battle', pendingAttack: { ...attack(w, 1, t, 1), status: 'damageStep' } }), 'attacker').length; };
  assert.deepEqual([go(2400), go(2500)], [1, 0]);
  const b = mon('Il Blud', 2100, 800, { type: 'Gemini Effect Monster', geminiActive: true, desc: '● Once per turn: You can Special Summon 1 Zombie monster from your hand or either GY.' });
  const z = off(mon('Zombie', 1, 1, { ...theirs, race: 'Zombie' }));
  const found = parseActions(b).effects.flatMap((e) => candidates({ mine: board({ m: [b] }), theirs: board({ hand: [z], graveyard: [z] }), step: e.steps[0] }).map((o) => `${o.side}:${o.zone}`));
  assert.deepEqual(found, ['theirs:graveyard']);
});
