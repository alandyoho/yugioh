// Rules and handlers of the fourth hundred (January 2027).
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

test('Gandora on its own field has only its printed ATK', () => {
  const g = mon('Gandora the Dragon of Destruction', 0, 0, { desc: 'This card gains 300 ATK for each card destroyed this way.' });
  assert.equal(currentStats(room(board({ m: [g, mon('X')] }), board()), 'hostBoard', 1).atk, 0);
});

test('Malefic Stardust Dragon and Imperial Custom protect the right cards', () => {
  const sd = mon('Malefic Stardust Dragon', 1, 1, { desc: 'Face-up Field Spell Cards cannot be destroyed by effects.' }), f = st('Umi', { race: 'Field' });
  const none = [null, null, null, null, null, f].map((x) => x || empty());
  assert.equal(spellTrapProof(f, [board({ m: [sd], s: none }), board()]), true); assert.equal(spellTrapProof(f, [board({ s: none }), board()]), false);
  const ic = trap('Imperial Custom', { desc: 'Face-up Continuous Traps cannot be destroyed by battle or card effect, except "Imperial Custom".' }), t = trap('Royal Decree');
  assert.equal(spellTrapProof(t, [board({ s: [ic, t] })]), true); assert.equal(spellTrapProof(ic, [board({ s: [ic, t] })]), false);
  const r = applyStep({ mine: board(), theirs: board({ s: [ic, { ...t, user: 'kaiba' }] }), step: { do: 'move', pick: { from: ['spelltraps'], side: 'theirs', filter: {}, n: 1 }, to: 'graveyard', destroy: true }, picks: [{ side: 'theirs', zone: 'spelltraps', index: 2, card: t }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.ok(find(r.theirs, 'Royal Decree', 'st'));
});

test('Homunculus and Scroll of Bewitchment change an Attribute, and it comes back', () => {
  const h = mon('Homunculus the Alchemic Being', 1, 1, { attribute: 'LIGHT', kindNow: { attribute: 'FIRE' } });
  const r = applyDeclaredRule(room(board({ m: [h] }), board()));
  assert.equal(find(r.hostBoard, h.name).attribute, 'FIRE');
  const gone = applyDeclaredRule({ ...r, hostBoard: board({ graveyard: [off(find(r.hostBoard, h.name))] }) });
  assert.equal(gone.hostBoard.graveyard[0].attribute, 'LIGHT');
  const m = mon('M', 1, 1, { attribute: 'EARTH' }), s = equipTo(st('Scroll of Bewitchment', { race: 'Equip', declared: { attribute: 'WATER' } }), m, 1, 'hostBoard');
  const q = applyDeclaredRule(room(board({ m: [m], s: [s] }), board())); assert.equal(find(q.hostBoard, 'M').attribute, 'WATER');
  assert.equal(find(applyDeclaredRule({ ...q, hostBoard: { ...q.hostBoard, st: board().st } }).hostBoard, 'M').attribute, 'EARTH');
  const e = effects('Homunculus the Alchemic Being')[0];
  assert.deepEqual(look(e.steps[1], { mine: board(), declared: 'WIND' }).set.kindNow, { attribute: 'WIND' });
});

test('Elemental HERO Tempest: safe from battle while Tempest is there', () => {
  const t = mon('Elemental HERO Tempest'), m = mon('M', 100, 0, { shieldedBy: t.id }), foe = mon('Foe', 3000, 0, theirs);
  const go = (b) => applyRestrictions({ targetDestroyed: true, attackerDestroyed: false, damageToDefender: 0, damageToAttacker: 0, notes: [] }, foe, m, { attackerBoard: board({ m: [foe] }), defenderBoard: board({ m: b }), turn: 3 }).targetDestroyed;
  assert.equal(go([t, m]), false); assert.equal(go([m]), true);
});

test('A Feint Plan and Horse Prince lock what they say', () => {
  const a = mon('A'), t = mon('T', 1, 1, { ...theirs, set: true, defensePosition: true });
  const go = (locks, target = t) => attackProblems({ attacker: a, attackerIndex: 1, target, mine: board({ m: [a] }), theirs: board({ m: [t] }), turn: 3, duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi', locks } }).length;
  assert.equal(go([]), 0); assert.ok(go([{ kind: 'noFaceDownTargets', turn: 3, by: 'kaiba' }]));
});

test('counts and matches worked out from the board', () => {
  const steps = effects('Asceticism of the Six Samurai', { type: 'Spell Card' })[0].steps;
  const f = look(steps[1], { mine: board(), last: [{ card: mon('Yaichi', 1300) }] }).pick.filter;
  assert.deepEqual([f.atkMin, f.atkMax, f.notNames], [1300, 1300, ['Yaichi']]);
  const frog = effects('Flip Flop Frog')[0] || parseActions(mon('Flip Flop Frog', 1, 1, { desc: 'When this card is flipped face-up, you can return monsters your opponent controls to their owners\' hand up to the number.' })).effects[0];
  assert.equal(look(frog.steps[0], { mine: board({ m: [mon('Swap Frog'), mon('Frog the Jam'), mon('Dupe Frog')] }) }).pick.n, 2);
  const g = mon('Great Maju Garzett', 0, 0, { desc: 'x', tributes: [{ name: 'A', atk: 2500 }, { name: 'B', atk: 1000 }] });
  assert.equal(look(parseActions(g).effects[0].steps[0], { mine: board({ m: [g] }), self: at(g, 'monsters', 1) }).set.atk, 5000);
  const t = (attribute) => { const c = mon('Thestalos the Mega Monarch', 1, 1, { desc: 'If this card is Tribute Summoned: Look at your opponent\'s hand and discard 1 card from their hand.', tributes: [{ attribute }] }); return look(parseActions(c).effects[0].steps[2], { mine: board({ m: [c] }), self: at(c, 'monsters', 1) }).amount; };
  assert.deepEqual([t('FIRE'), t('WATER')], [-1000, 0]);
  const b = { ...off(mon('Balloon Lizard', 1, 1, { desc: 'x' })), left: { counters: 3 } };
  assert.equal(look(parseActions(b).effects[1].steps[0], { mine: board(), self: { card: b, id: b.id, zone: 'graveyard', index: 0 } }).amount, -1200);
});

test('Xyz Reborn attaches itself; King Artorigus equips from the graveyard', () => {
  const x = mon('Xyz', 1, 1, { type: 'XYZ Monster', frameType: 'xyz' }), t = trap('Xyz Reborn', { desc: 'x' });
  const step2 = look(parseActions(t).effects[0].steps[1], { mine: board(), last: [{ card: x }] });
  const r = applyStep({ mine: board({ m: [x], s: [t] }), theirs: board(), step: step2, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3, self: at(t, 'spelltraps', 1) });
  assert.deepEqual(find(r.mine, 'Xyz').xyzMaterials.map((c) => c.name), ['Xyz Reborn']); assert.equal(find(r.mine, 'Xyz Reborn', 'st'), undefined);
  const k = mon('King'), arms = off(st('Noble Arms - Gallatin', { race: 'Equip' }));
  const e = applyStep({ mine: board({ m: [k], graveyard: [arms] }), theirs: board(), step: { do: 'equipHere', pick: { from: ['graveyard'], side: 'mine', filter: {}, n: 3 } }, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: arms }], me: 'yugi', opponent: 'kaiba', turn: 3, self: at(k, 'monsters', 1), boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  assert.equal(find(e.mine, arms.name, 'st').equippedTo.id, k.id); assert.equal(e.mine.graveyard.length, 0);
});

test('Remove Brainwashing sends monsters home; Mask of Dispel burns and goes with its card', () => {
  const stolen = mon('Stolen', 1, 1, { ...theirs, controlTaken: true }), rb = trap('Remove Brainwashing');
  const b = room(board({ m: [stolen] }), board());
  const r = applyRoomRules(b, room(board({ m: [stolen], s: [rb] }), board()), as(0, 'yugi'));
  assert.ok(find(r.guestBoard, 'Stolen')); assert.equal(find(r.hostBoard, 'Stolen'), undefined);
  const mask = st('Mask of Dispel'), sp = st('Messenger of Peace', { ...theirs, dispelledBy: mask.id });
  const q = room(board({ s: [mask] }), board({ s: [sp] }), { phase: 'draw' });
  const s = applyRoomRules(q, { ...q, duel: { ...q.duel, phase: 'standby' } }, as(0, 'yugi'));
  assert.equal(s.guestBoard.lifePoints, 7500);
  assert.equal(find(applyRoomRules(s, { ...s, guestBoard: board({ lifePoints: 7500 }) }, as(0, 'yugi')).hostBoard, 'Mask of Dispel', 'st'), undefined);
});

test('Neo Space keeps a Neos Fusion on the field; Harpie Dancer allows only WIND', () => {
  const n = mon('Elemental HERO Grand Neos', 2500, 2000, { type: 'Fusion Monster', desc: 'During the End Phase: Shuffle this card into the Extra Deck.' }), neo = st('Neo Space', { race: 'Field' });
  const slots = [null, null, null, null, null, neo].map((x) => x || empty());
  const go = (s) => { const b = room(board({ m: [n], s }), board(), { phase: 'main2' }); const e = { ...b, duel: { ...b.duel, phase: 'end' } }; const x = applyRoomRules(b, e, as(0, 'yugi')); return !!find(applyRoomRules(x, { ...x, duel: { ...x.duel, turn: 4, turnPlayer: 'kaiba', phase: 'draw' } }, as(0, 'yugi')).hostBoard, n.name); };
  assert.equal(go([]), false); assert.equal(go(slots), true);
  assert.equal(bonusNormalFits({ name: '', attribute: 'WIND' }, { name: 'A', attribute: 'WIND' }), true); assert.equal(bonusNormalFits({ name: '', attribute: 'WIND' }, { name: 'A', attribute: 'FIRE' }), false);
});
