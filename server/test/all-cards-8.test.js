// Batches 57 and 58 and the shared rules with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, ownNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRestrictions, summonProblems, materialBlock, otherMaterialProblems, tributeBlock, attackProblems, isUnaffected } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { applyRoomRules } from '../src/rules.js';
const tribute = await import('../../src/utils/tribute.js').catch(() => null);

let id = 9900;
const card = (name, more = {}) => ({ id: ++id, uid: `c${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const trap = (name, more) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', set: true, ...more });
const spell = (name, more) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const seen = (before, after, name) => findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const attack = (mine, by, target) => {
  const before = room(mine, board({ m: [by] }), { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(before);
  after.duel.pendingAttack = { by: 'kaiba', attackerId: by.id, attackerUid: by.uid, attackerIndex: 1, attackerName: by.name, status: 'declared', ...(target ? { targetId: target.id, targetUid: target.uid, targetIndex: 1 } : { direct: true }) };
  return [before, after];
};
const up = (b, i) => { const s = b.m1[i]; return s.card || s; };
const names = (list) => list.filter((c) => c && c.name).map((c) => c.name);

test('attack Traps answer only the attacks they name', () => {
  const on = (name, target) => seen(...attack(board({ m: target ? [target] : [], s: [trap(name)] }), foe(), target), name).length;
  assert.deepEqual([on('Froggy Forcefield', card('Swap Frog')), on('Froggy Forcefield', card('Frog the Jam')), on('Froggy Forcefield', card('Kuriboh'))], [1, 0, 0]);
  assert.deepEqual([on('D - Shield', card('Destiny HERO - Diamond Dude')), on('D - Shield', card('Destiny HERO - Diamond Dude', { defensePosition: true })), on('D - Shield', card('Kuriboh'))], [1, 0, 0]);
  const wall = trap('Firewall', { set: false, race: 'Continuous' });
  assert.equal(seen(...attack(board({ s: [wall], graveyard: [card('Pyro', { race: 'Pyro' })] }), foe(), null), 'Firewall').length, 1);
});

test('Scrap Goblin is only destroyed for being attacked in Defense Position', () => {
  const offered = (more) => { const g = card('Scrap Goblin', more); const [t] = seen(...attack(board({ m: [g] }), foe(), g), 'Scrap Goblin'); return !!t && !ownNeedsProblem(t.effect, board({ m: [g] }), g, { turn: 3 }); };
  assert.deepEqual([offered({ defensePosition: true }), offered({})], [true, false]);
});

test('monsters only one card can Summon: refused for others, allowed for it', () => {
  const ask = (c, by, from = 'graveyard') => summonProblems(c, { how: 'special', from, by, boards: [board(), board()] }).length;
  const ninja = card('White Dragon Ninja', { desc: 'Cannot be Special Summoned, except with a "Ninjitsu Art" card\'s effect. Spells/Traps you control cannot be destroyed by card effects.' });
  assert.deepEqual([ask(ninja, 'Ninjitsu Art of Transformation', 'deck'), ask(ninja, 'Monster Reborn'), ask(ninja, null)], [0, 1, 1]);
  const snake = card('Vennominaga the Deity of Poisonous Snakes', { desc: 'Must first be Special Summoned with "Rise of the Snake Deity" and cannot be Special Summoned by other ways except by its own effect.' });
  assert.deepEqual([ask(snake, 'Rise of the Snake Deity', 'hand'), ask(snake, snake.name), ask(snake, 'Monster Reborn')], [0, 0, 1]);
});

test('Synchro Materials: the kinds a Tuner allows with it, Kochi, and marks for the turn', () => {
  const eel = card('Royal Swamp Eel', { race: 'Fish', desc: 'If this card is used as a Synchro Material Monster, all the other Synchro Material Monsters must be Fish-Type.' });
  assert.deepEqual([otherMaterialProblems([eel, card('Fish', { race: 'Fish' })], (c) => c.level).length, otherMaterialProblems([eel, card('Dog')], (c) => c.level).length], [0, 1]);
  const kochi = (more) => materialBlock(card('Blackwing - Kochi the Daybreak', { desc: 'If this card was Special Summoned, it cannot be used as a Synchro Material.', ...more }), 'synchro', card('X'));
  assert.equal(kochi({}), null);
  assert.ok(kochi({ specialSummoned: true }));
  const rolled = card('Rolled', { noUseTurn: 3 });
  assert.ok(['synchro', 'xyz', 'fusion'].every((k) => materialBlock(rolled, k, card('X'))));
  assert.ok(tributeBlock(rolled, 'effect'));
});

test("battle damage: Sphreez and Mosquito send it back, the Oasis stops it, Submarineroid does its original ATK", () => {
  const fight = (mineCard, helper, more = {}) => applyRestrictions({ damageToDefender: 500, damageToAttacker: 0, targetDestroyed: true, notes: [] }, foe({ atk: 2000 }), mineCard, { attackerBoard: board({ m: [foe()] }), defenderBoard: board({ m: [mineCard, helper] }), turn: 3, ...more });
  const dealt = (r) => [r.damageToDefender || 0, r.damageToAttacker || 0];
  assert.deepEqual(dealt(fight(card('Winda, Priestess of Gusto'), card('Daigusto Sphreez'))), [0, 500]);
  assert.deepEqual(dealt(fight(card('Kuriboh'), card('Daigusto Sphreez'))), [500, 0]);
  assert.deepEqual(dealt(fight(card('Naturia Beetle'), card('Naturia Mosquito'))), [0, 500]);
  assert.deepEqual(dealt(fight(card('Small', { type: 'Normal Monster', frameType: 'normal', level: 3 }), card('Emissary of the Oasis'))), [0, 0]);
  const sub = card('Submarineroid', { atk: 1800, originalAtk: 800 });
  const direct = (m) => applyRestrictions({ direct: true, damageToDefender: 1800, damageToAttacker: 0, notes: [] }, sub, null, { attackerBoard: board({ m: [sub] }), defenderBoard: board({ m }), turn: 3 }).damageToDefender;
  assert.deepEqual([direct([foe()]), direct([])], [800, 1800]);
});

test('attack limits of Reverse Buster, Gagaga Caesar and Sabre Hawk', () => {
  const no = (attacker, target, mine = {}) => attackProblems({ attacker, attackerIndex: 1, target, mine: board({ m: [attacker, ...(mine.m || [])], graveyard: mine.graveyard || [] }), theirs: board({ m: [target || foe()] }), turn: 3, duel: { turn: 3, turnPlayer: 'yugi', attacks: [] } }).length;
  assert.deepEqual([no(card('Reverse Buster'), foe({ set: true, defensePosition: true })), no(card('Reverse Buster'), foe())], [0, 1]);
  assert.deepEqual([no(card('Gagaga Caesar'), foe()), no(card('Gagaga Caesar'), foe(), { m: [card('Gagaga Magician')] })], [1, 0]);
  assert.deepEqual([no(card('Mecha Phantom Beast Sabre Hawk'), foe(), { graveyard: [card('Kuriboh')] }), no(card('Mecha Phantom Beast Sabre Hawk'), foe(), { graveyard: [card('Mecha Phantom Beast Tetherwolf')] })], [1, 0]);
});

test('Poisonous Winds stops WIND Special Summons; Alexander shrugs off Spells once Special Summoned', () => {
  const r = room(board({ s: [spell('Poisonous Winds', { race: 'Continuous' })] }), board());
  const stopped = (attribute) => lockProblems(r, 'yugi', { kind: 'special', card: card('X', { attribute }), from: 'hand' }).some((p) => /Poisonous Winds/.test(p));
  assert.deepEqual([stopped('WIND'), stopped('FIRE')], [true, false]);
  const safe = (more) => isUnaffected(card('Gladiator Beast Alexander', more), { by: spell('Dark Hole'), own: board(), other: board() });
  assert.deepEqual([!!safe({ specialSummoned: true }), !!safe({})], [true, false]);
});

test('Steelswarm Hercules needs 3 "Steelswarm" Tributes', { skip: !tribute }, () => {
  const hercules = card('Steelswarm Hercules', { level: 10, desc: 'Cannot be Special Summoned. Requires 3 "Steelswarm" Tributes to Normal Summon (cannot be Normal Set).' });
  assert.equal(tribute.tributesNeeded(hercules), 3);
  assert.equal(tributeBlock(card('Steelswarm Scout'), 'summon', hercules), null);
  assert.ok(tributeBlock(card('Kuriboh'), 'summon', hercules));
});

test('Swords of Burning Light and Electromagnetic Shield destroy themselves', () => {
  const after = (name, mine, hand = []) => { const before = room(board({ s: [spell(name)] }), board()); const next = structuredClone(before); if (mine) next.hostBoard.m1[1] = mine; next.guestBoard.hand = hand; return names((applyRoomRules(before, next, { writer: 'yugi' }) || next).hostBoard.graveyard); };
  assert.deepEqual(after('Swords of Burning Light', card('A')), ['Swords of Burning Light']);
  assert.deepEqual(after('Swords of Burning Light', null), []);
  assert.deepEqual(after('Swords of Burning Light', null, Array.from({ length: 5 }, () => card('H'))), ['Swords of Burning Light']);
  assert.deepEqual([after('Electromagnetic Shield', card('A')), after('Electromagnetic Shield', card('A', { defensePosition: true }))], [['Electromagnetic Shield'], []]);
});

test('Evilswarm Coppelia: offered when the opponent removed it, and the monster stays until your own End Phase', () => {
  const c = card('Evilswarm Coppelia'), before = room(board({ m: [c] }), board({ m: [foe()] }), { turnPlayer: 'kaiba' });
  const lost = (by) => { const after = structuredClone(before); after.hostBoard.m1[1] = gone; after.hostBoard.graveyard = [{ ...c, exists: false, left: { turn: 3, by, from: 'field', to: 'graveyard', side: 'hostBoard', faceUp: true, battle: false } }]; return seen(before, after, c.name).length; };
  assert.deepEqual([lost('kaiba'), lost('yugi')], [1, 0]);
  const step = parseActions(card('Evilswarm Coppelia')).effects.find((e) => e.whenText).steps[0];
  const theirs = board({ m: [foe()] }), mine = board();
  const out = applyStep({ mine, theirs, step, picks: candidates({ mine, theirs, step }), me: 'yugi', opponent: 'kaiba', turn: 3 });
  const end = (turn, turnPlayer) => { const was = room(out.mine, out.theirs, { turn, turnPlayer }); const now = structuredClone(was); now.duel.phase = 'end'; return names((applyRoomRules(was, now, { writer: turnPlayer }) || now).hostBoard.m1.map((s) => s.card || s)); };
  assert.deepEqual([end(3, 'kaiba'), end(4, 'yugi')], [['Foe'], []]);
});

test('delayed ends: Double-Edged Sword damages its user, D.D. Telepon needs itself banished', () => {
  const six = card('The Six Samurai - Zanji', { atk: 1800 });
  const before = room(board({ m: [six] }), board(), { later: [{ user: 'yugi', turn: 3, at: 'end', kind: 'destroy', ids: [six.uid], source: 'Double-Edged Sword Technique', atkDamage: true }] });
  const next = structuredClone(before); next.duel.phase = 'end';
  const out = applyRoomRules(before, next, { writer: 'yugi' });
  assert.deepEqual([out.hostBoard.lifePoints, names(out.hostBoard.graveyard)], [6200, [six.name]]);
  const back = (still) => {
    const pon = card('D.D. Telepon', { exists: false }), psi = card('Psi', { exists: false });
    const was = room(board({ banishedZone: still ? [pon, psi] : [psi], graveyard: still ? [] : [pon] }), board(), { phase: 'draw', later: [{ user: 'yugi', turn: 3, at: 'standby', kind: 'toField', ids: [pon.uid, psi.uid], whileSelf: true, source: 'D.D. Telepon' }] });
    const now = structuredClone(was); now.duel.phase = 'standby';
    return names(applyRoomRules(was, now, { writer: 'yugi' }).hostBoard.m1.map((s) => s.card || s));
  };
  assert.deepEqual([back(true), back(false)], [['Psi'], []]);
});

test('Three of a Kind needs three of the same name, Tokens aside', () => {
  const { effects: [e] } = parseActions(trap('Three of a Kind'));
  const ok = (list) => !ownNeedsProblem(e, board({ m: list }), null, { turn: 3 });
  const three = (name, more) => Array.from({ length: 3 }, () => card(name, more));
  assert.deepEqual([ok(three('Swap Frog')), ok(three('Sheep Token', { type: 'Token Monster', isToken: true })), ok([card('A'), card('A'), card('B')])], [true, false, false]);
});

test('Artifact Achilleshield\'s effect is for the opponent\'s turn', () => {
  const e = parseActions(card('Artifact Achilleshield')).effects.find((x) => x.trigger === 'summoned');
  assert.equal(e.timing.turn, 'opponent');
});
