// Batch 87: monsters fed by what they hold or what was sent for them, and cards that end the duel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, candidates, withCount, applyStep } from '../shared/card-actions.js';
import { attackProblems } from '../shared/restrictions.js';
import { statRuleChange } from '../shared/stat-rules.js';
import { applyDeclaredRule } from '../shared/lasting-rules.js';
import { markQuieted } from '../shared/lockdown.js';
import { applyTopRules, topWinners } from '../shared/top-rules.js';
import { fieldRuleProblems } from '../shared/field-rules.js';
import { tributeOptions, ACTIVATION_RESPONSES } from '../shared/activation-responses.js';

let id = 34950;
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

const held = (name, host, more = {}) => card(name, { equipMonster: true, equippedTo: { id: host.id, uid: host.uid }, ...more });
const change = (c, own, foe = board()) => statRuleChange(c, { isSelf: true, c, m: c, own, foe, base: { atk: 0, def: 0 } });

test('The Atmosphere and Meklord Emperor Granel gain what they hold; Granel half its LP too', () => {
  const air = card('The Atmosphere');
  assert.deepEqual(change(air, board({ m: [air], s: [held('X', air, { atk: 1800, def: 1500 })] })), { atk: 1800, def: 1500 });
  const granel = card('Meklord Emperor Granel');
  assert.deepEqual(change(granel, { ...board({ m: [granel], s: [held('S', granel, { atk: 2500 })] }), lifePoints: 6000 }), { atk: 5500, def: 3000 });
  const back = effectsOf('Meklord Emperor Granel').find((e) => /Defense Position/.test(e.text)).steps[0];
  const mine = board({ m: [granel], s: [held('S', granel), trap('Other')] });
  assert.deepEqual(candidates({ mine, theirs: board(), step: back, self: self(granel) }).map((o) => o.card.name), ['S']);
});

test('Starduston: 1000 for each Duston sent, limits on the other player, and gone with more monsters', () => {
  const stats = effectsOf('Starduston')[0].steps[2];
  assert.equal(count(stats, board(), [], 3).atk, 3000);
  const c = card('Starduston', { desc: "Your opponent cannot Flip or Special Summon any monsters, or activate any Set Spell/Trap Cards on the field. If you control more monsters than your opponent does, destroy this card." });
  const r = lpBoth(room(board({ m: [c] }), board({ m: [card('Foe', { user: 'kaiba' })] })));
  const why = (user, action) => fieldRuleProblems(r, user, action).length;
  const trapSet = trap('T', { set: true, user: 'kaiba' });
  assert.deepEqual([why('kaiba', { kind: 'special', card: card('A') }), why('kaiba', { kind: 'flip', card: card('A') }), why('kaiba', { kind: 'normal', card: card('A') }), why('kaiba', { kind: 'activate', card: trapSet })], [1, 1, 0, 1]);
  assert.equal(why('yugi', { kind: 'special', card: card('A') }), 0);
  assert.equal(slotOf(applyTopRules(r, r), 1).name, 'Starduston');
  const alone = { ...r, guestBoard: { ...r.guestBoard, m1: board().m1 } };
  assert.equal(applyTopRules(r, alone).hostBoard.graveyard.length, 1);
});

test('Simorgh: 1000 damage in each End Phase, less 500 for each Spell or Trap', () => {
  const bird = card('Simorgh, Bird of Divinity');
  const hit = (s) => { const r = lpBoth(room(board({ m: [bird], s }), board(), { phase: 'main2' })); return applyTopRules(r, { ...r, duel: { ...r.duel, phase: 'end' } }).hostBoard.lifePoints; };
  assert.deepEqual([hit([]), hit([trap('A')]), hit([trap('A'), trap('B')])], [7000, 7500, 8000]);
});

test('Disaster Leo and Jackpot 7 win the duel', () => {
  const leo = (more) => card('Number C88: Gimmick Puppet Disaster Leo', { type: 'XYZ Monster', ...more });
  const wins = (m, lifePoints, phase = 'end') => topWinners(room({ ...board({ m: [m] }), lifePoints: 8000 }, { ...board(), lifePoints }, { phase })).length;
  assert.deepEqual([wins(leo(), 2000), wins(leo(), 2100), wins(leo({ xyzMaterials: [card('M')] }), 2000), wins(leo(), 2000, 'main2')], [1, 0, 0, 0]);
  const seven = (jackpot) => card('Jackpot 7', { exists: false, ...(jackpot ? { jackpot } : {}) });
  const with3 = (third) => topWinners(room({ ...board(), banishedZone: [seven(true), seven(true), seven(third)] }, board()));
  assert.deepEqual([with3(true), with3(false)], [['yugi'], []]);
});

test('Vylon Omega pays with an Equip Card on it only, and spares Special Summoned monsters', () => {
  const omega = card('Vylon Omega'), other = card('Other');
  const mine = board({ m: [omega, other], s: [trap('On it', { equippedTo: { id: omega.id, uid: omega.uid } }), trap('Elsewhere', { equippedTo: { id: other.id, uid: other.uid } })] });
  assert.deepEqual(tributeOptions(mine, ACTIVATION_RESPONSES['Vylon Omega'], omega).map((o) => o.card.name), ['On it']);
  const step = effectsOf('Vylon Omega').find((e) => e.trigger === 'summoned').steps[0];
  assert.deepEqual(candidates({ mine: board({ m: [card('Special', { specialSummoned: true }), card('Normal')] }), theirs: board(), step }).map((o) => o.card.name), ['Normal']);
});

test('Mini-Guts: its original ATK as damage when destroyed by battle', () => {
  const weak = card('Weak', { user: 'kaiba', atk: 1900, gutsTurn: 3 }), pendingAttack = { by: 'yugi', at: 1, attackerId: 9, attackerUid: 'x', targetId: weak.id, targetUid: weak.uid };
  const r = lpBoth(room(board(), board({ m: [weak] }), { phase: 'battle', pendingAttack }));
  const go = (x) => applyTopRules(r, { ...r, guestBoard: { ...r.guestBoard, ...x }, duel: { ...r.duel, pendingAttack: null } }).guestBoard.lifePoints;
  assert.equal(go({ m1: board().m1, graveyard: [{ ...weak, exists: false }] }), 6100);
  assert.equal(go({}), 8000);
});

test('Miracle Fertilizer goes with the monster it brought back', () => {
  const soil = trap('Miracle Fertilizer'), plant = card('Lonefire', { race: 'Plant', exists: false });
  const step = effectsOf('Miracle Fertilizer')[0].steps[0], mine = { ...board({ s: [soil] }), graveyard: [plant] };
  const s = { side: 'mine', zone: 'spelltraps', index: 1, card: soil };
  const picks = candidates({ mine, theirs: board(), step, self: s });
  const got = applyStep({ mine, theirs: board(), step, picks, me: 'yugi', opponent: 'kaiba', self: s, turn: 3 }).mine;
  const up = lpBoth(room(got, board()));
  assert.equal(applyTopRules(up, up).hostBoard.graveyard.length, 0);
  const after = applyTopRules(up, { ...up, hostBoard: { ...up.hostBoard, m1: board().m1 } });
  assert.deepEqual(after.hostBoard.graveyard.map((c) => c.name), ['Miracle Fertilizer']);
});

test('Advanced Dark: Crystal Beasts are DARK, and an Ultimate Crystal silences what it attacks', () => {
  const field = spellCard('Advanced Dark', { race: 'Field' }), beast = card('Crystal Beast Topaz Tiger', { attribute: 'EARTH' });
  const r = applyDeclaredRule(room({ ...board({ m: [beast, card('Plain', { attribute: 'EARTH' })], s: [field] }), graveyard: [card('Crystal Beast Ruby Carbuncle', { attribute: 'LIGHT', exists: false })] }, board()));
  assert.deepEqual([slotOf(r, 1).attribute, slotOf(r, 2).attribute, r.hostBoard.graveyard[0].attribute], ['DARK', 'EARTH', 'DARK']);
  const gone = applyDeclaredRule({ ...r, hostBoard: { ...r.hostBoard, st: board().st } });
  assert.deepEqual([slotOf(gone, 1).attribute, gone.hostBoard.graveyard[0].attribute], ['EARTH', 'LIGHT']);
  const dragon = card('Rainbow Dark Dragon', { name: 'Ultimate Crystal Rainbow Dragon Overdrive' }), foe = card('Foe', { user: 'kaiba' });
  const fight = room(board({ m: [dragon], s: [field] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: { at: 1, attackerIndex: 1, attackerId: dragon.id, attackerUid: dragon.uid, targetId: foe.id, targetUid: foe.uid } });
  assert.equal(slotOf(markQuieted(fight), 1, 'guestBoard').quietBattle.by, 'Advanced Dark');
});

test('Bubble Bringer stops direct attacks by Level 4 or higher monsters; Skelesaurus becomes a Dinosaur', () => {
  const why = (level) => attackProblems({ attacker: card('A', { level }), attackerIndex: 1, target: null, mine: board(), theirs: board({ s: [trap('Bubble Bringer', { user: 'kaiba' })] }), turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).join(' ');
  assert.match(why(4), /Bubble Bringer/);
  assert.doesNotMatch(why(3), /Bubble Bringer/);
  const bones = (geminiActive) => slotOf(applyDeclaredRule(room(board({ m: [card('Skelesaurus', { type: 'Gemini Monster', race: 'Zombie', attribute: 'DARK', geminiActive })] }), board())), 1);
  assert.deepEqual([bones(true).race, bones(true).attribute, bones(false).race], ['Dinosaur', 'EARTH', 'Zombie']);
});
