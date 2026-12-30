// Batch 63 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, candidates } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksDirectly, canBeTargeted } from '../shared/restrictions.js';
import { countdownOf, applyCountdowns } from '../shared/countdowns.js';
import { laterEntry, applyLaterRule } from '../shared/later.js';
import { applyDeclaredRule } from '../shared/lasting-rules.js';
import { shieldFor, swapFor } from '../shared/shields.js';
import { applySpecial } from '../src/special-effects.js';

let id = 11950;
const card = (name, more = {}) => ({ id: ++id, uid: `e${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Equip', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const on = (m, index = 1, side = 'hostBoard') => ({ equippedTo: { id: m.id, uid: m.uid, index, board: side } });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const at = (b, i, row = 'm1') => { const s = b[row][i]; return s.card || s; };
const step = (name, effect, k) => parseActions(card(name)).effects[effect].steps[k];
const atkOf = (r, side = 'hostBoard', i = 1) => currentStats(r, side, i).atk;
const xyz = (name, n, more = {}) => card(name, { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: Array.from({ length: n }, () => card('Material')), ...more });

test('Prideful Roar pays the difference and gains it with 300 more', () => {
  const mine = board({ m: [card('A', { atk: 1200 })] }), theirs = board({ m: [foe({ atk: 2000 })] });
  const self = { zone: 'spelltraps', index: 1, battling: { side: 'mine', zone: 'monsters', index: 1 }, battled: { side: 'theirs', zone: 'monsters', index: 1 } };
  const say = (k) => withCount(step('Prideful Roar', 0, k), mine, [], 0, null, { theirs, self, turn: 3 });
  assert.equal(say(0).amount, -800);
  assert.equal(say(1).atk, 1100);
});

test('Ghostrick Skeleton counts "Ghostrick" monsters', () => {
  const mine = board({ m: [card('Ghostrick Skeleton'), card('Ghostrick Yeti'), card('Other')] });
  assert.equal(withCount({ do: 'millTheirs', ...step('Ghostrick Skeleton', parseActions(card('Ghostrick Skeleton')).effects.findIndex((e) => e.trigger === 'flip'), 0) }, mine, [], 0, null, { theirs: board(), turn: 3 }).n, 2);
});

test('timed destruction: your Nth End Phase, and the damage from Morphtronic Engine', () => {
  const draw = spell('Break! Draw!', 'Equip', { desc: 'x. Destroy this card during your 3rd End Phase after activation.' });
  assert.deepEqual(countdownOf(draw), { kind: 'ownEnd', n: 3 });
  const start = room(board({ s: [draw] }), board());
  const placed = applyCountdowns(room(board(), board()), start);
  assert.equal(at(placed.hostBoard, 1, 'st').goesTurn, 7);
  const end = (turn, phase) => applyCountdowns(placed, { ...placed, duel: { ...placed.duel, turn, phase } });
  assert.equal(at(end(7, 'main1').hostBoard, 1, 'st').exists, true);
  assert.equal(end(7, 'end').hostBoard.graveyard.length, 1);
  const m = card('Morphtronic Celfon', { atk: 100 });
  const engine = spell('Morphtronic Engine', 'Equip', { desc: "Equip only. During your second Standby Phase after this card's activation, destroy this card, and take damage equal to the original ATK of the equipped monster.", ...on(m) });
  const p = applyCountdowns(room(board({ m: [m] }), board()), room(board({ m: [m], s: [engine] }), board()));
  assert.equal(at(p.hostBoard, 1, 'st').goesTurn, 7);
  const after = applyCountdowns(p, { ...p, duel: { ...p.duel, turn: 7, phase: 'standby' } });
  assert.equal(after.hostBoard.lifePoints, 7900);
  assert.equal(after.hostBoard.graveyard.length, 1);
});

test('Berserk Scales: 2000 ATK is lost in the End Phase', () => {
  const m = card('A', { gained: { atk: 1000, def: 0 } });
  const r = room(board({ m: [m] }), board());
  const entry = laterEntry(r.duel, step('Berserk Scales', 0, 2), { me: 'yugi', ids: [m.uid], source: 'Berserk Scales' });
  const before = { ...r, duel: { ...r.duel, later: [entry] } };
  const after = applyLaterRule(before, { ...before, duel: { ...before.duel, phase: 'end' } });
  assert.equal(at(after.hostBoard, 1).gained.atk, -1000);
  assert.equal(atkOf(after), 500);
});

test('Reptilianne Rage and Ivy Shackles change a Type', () => {
  const m = card('A'), f = foe();
  const rage = applyDeclaredRule(room(board({ m: [m], s: [spell('Reptilianne Rage', 'Equip', on(m))] }), board({ m: [f] })));
  assert.equal(at(rage.hostBoard, 1).race, 'Reptile');
  assert.equal(at(rage.guestBoard, 1).race, 'Warrior');
  const ivy = room(board({ m: [m], s: [card('Ivy Shackles', { type: 'Trap Card', race: 'Continuous' })] }), board({ m: [f] }));
  const now = applyDeclaredRule(ivy);
  assert.deepEqual([at(now.hostBoard, 1).race, at(now.guestBoard, 1).race], ['Warrior', 'Plant']);
  assert.equal(at(applyDeclaredRule({ ...now, duel: { ...now.duel, turnPlayer: 'kaiba' } }).guestBoard, 1).race, 'Warrior');
});

test('lasting ATK changes', () => {
  assert.equal(atkOf(room(board({ m: [xyz('Hazy Flame Basiltrice', 3)] }), board())), 2100);
  assert.equal(atkOf(room(board({ m: [xyz('Hazy Flame Basiltrice', 2)] }), board())), 1500);
  assert.equal(atkOf(room(board({ m: [card('Cyber Blader', { atk: 2100 })] }), board({ m: [foe(), foe()] }))), 4200);
  assert.equal(atkOf(room(board({ m: [card('Cyber Blader', { atk: 2100 })] }), board({ m: [foe()] }))), 2100);
  assert.equal(atkOf(room(board({ m: [card('A', { counters: 2, counterOf: 'Venom' })], s: [spell('Venom Swamp', 'Field')] }), board())), 500);
  const chimera = (name) => card('Ancient Gear Gadjiltron Chimera', { tributeSummoned: true, tributes: [{ name }] });
  assert.deepEqual(['Green Gadget', 'Red Gadget'].map((n) => atkOf(room(board({ m: [chimera(n)] }), board()))), [1800, 1500]);
  const coil = card('Iron Chain Coil'), lifted = card('Iron Chain Snake', { coilBy: coil.uid, coilTimes: 2 });
  assert.equal(atkOf(room(board({ m: [lifted, coil] }), board())), 2100);
  assert.equal(atkOf(room(board({ m: [lifted] }), board())), 1500);
  const supplier = card('Power Supplier');
  assert.equal(atkOf(room(board({ m: [card('A', { supplyBy: supplier.uid }), supplier] }), board())), 1900);
});

test('protections: Basiltrice, Cyber Blader, Rocket Pilder, Kagutsuchi', () => {
  const x = (cause, more = {}) => ({ cause, zone: 'monsters', own: board(), other: board(), turn: 3, ...more });
  assert.ok(shieldFor(xyz('Hazy Flame Basiltrice', 5), x('effect')));
  assert.equal(shieldFor(xyz('Hazy Flame Basiltrice', 4), x('effect')), null);
  const b = (n) => canBeTargeted(xyz('Hazy Flame Basiltrice', n), { byOwner: false, board: board(), other: board() });
  assert.deepEqual([b(3), b(4)], [true, false]);
  const blader = card('Cyber Blader');
  assert.ok(shieldFor(blader, x('battle', { other: board({ m: [foe()] }) })));
  assert.equal(shieldFor(blader, x('battle', { other: board({ m: [foe(), foe()] }) })), null);
  const a = card('A'), own = board({ m: [a], s: [spell('Rocket Pilder', 'Equip', on(a))] });
  assert.ok(shieldFor(a, x('battle', { own, attacking: true })));
  assert.equal(shieldFor(a, x('battle', { own, attacking: false })), null);
  const bujin = card('Bujin Yamato', { race: 'Beast-Warrior' });
  const boards = { hostBoard: board({ m: [bujin, xyz('Bujintei Kagutsuchi', 1)] }), guestBoard: board() };
  assert.ok(swapFor(boards, { board: 'hostBoard', zone: 'monsters', index: 1 }, bujin, 'battle', {}));
});

test('Knospe with another "Elemental HERO"', () => {
  const k = card('Elemental HERO Knospe', { user: 'kaiba' }), a = card('A');
  const ask = (m) => attackProblems({ attacker: a, attackerIndex: 1, target: k, mine: board({ m: [a] }), theirs: board({ m }), turn: 3, duel: { turn: 3 } }).length;
  assert.equal(ask([k]), 0);
  assert.equal(ask([k, foe({ name: 'Elemental HERO Avian' })]), 1);
  const direct = (own) => attacksDirectly(k, { own: board({ m: own }), other: board({ m: [a] }), opponentBoard: board({ m: [a] }) });
  assert.deepEqual([direct([k]), direct([k, card('Elemental HERO Avian')])].map(Boolean), [false, true]);
});

test('Overdoom Line waits for a Plant from the graveyard', () => {
  const plant = card('Rose', { race: 'Plant' }), line = card('Overdoom Line', { type: 'Trap Card', race: 'Continuous' });
  const before = room(board({ s: [line], graveyard: [{ ...plant, exists: false }] }), board());
  const after = room(board({ m: [{ ...plant, specialSummoned: true, summonedFrom: 'graveyard' }], s: [line] }), board());
  const found = (b, a, name) => findTriggers(b, a, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).length;
  assert.equal(found(before, after, 'Overdoom Line'), 1);
});

test('Armed Changer and Power Pickaxe look at the equipped monster', () => {
  const m = card('A', { atk: 1500, level: 4 });
  const last = [{ side: 'mine', zone: 'monsters', index: 1, card: m }];
  const ask = (name, mine, theirs) => {
    const s = withCount(step(name, 0, 1), mine, last, 1, null, { theirs, turn: 3 });
    return candidates({ mine, theirs, mainDeck: [], extraDeck: [], step: s }).map((o) => o.card.name);
  };
  const pile = (key) => [card('Low', { [key]: key === 'atk' ? 1500 : 4 }), card('High', { [key]: key === 'atk' ? 1600 : 5 })];
  assert.deepEqual(ask('Armed Changer', board({ m: [m], graveyard: pile('atk') }), board()), ['Low']);
  assert.deepEqual(ask('Power Pickaxe', board({ m: [m] }), board({ graveyard: pile('level') })), ['Low']);
});

test('Gadjiltron Chimera deals damage only for the Gadget it was Summoned with', () => {
  const foeCard = foe();
  const hit = (name, target) => {
    const m = card('Ancient Gear Gadjiltron Chimera', { tributeSummoned: true, tributes: [{ name, type: 'Effect Monster' }], atk: 2300 });
    const before = room(board({ m: [m] }), board({ m: target ? [foeCard] : [] }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: m.id, attackerUid: m.uid, attackerIndex: 1, attackerName: m.name, status: 'accepted', ...(target ? { targetId: foeCard.id, targetUid: foeCard.uid, targetIndex: 1 } : { targetIndex: null, direct: true }) } });
    const after = structuredClone(before);
    delete after.duel.pendingAttack;
    if (target) { after.guestBoard.m1[1] = gone; after.guestBoard.graveyard = [{ ...foeCard, exists: false }]; } else after.guestBoard.lifePoints -= 2300;
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === m.name).map((t) => t.effect.steps[0].amount);
  };
  assert.deepEqual(hit('Yellow Gadget', true), [-700]);
  assert.deepEqual(hit('Red Gadget', true), []);
  assert.deepEqual(hit('Red Gadget', false), [-500]);
  assert.deepEqual(hit('Green Gadget', false), []);
});

test('the server lets Ghostrick Skeleton banish as many as the "Ghostrick" monsters you control', () => {
  const skeleton = card('Ghostrick Skeleton', { desc: 'When this card is flipped face-up: Banish cards from the top of your opponent\'s Deck face-down, up to the number of "Ghostrick" monsters you control.' });
  const ask = (mill) => {
    const r = room(board({ m: [skeleton, card('Ghostrick Yeti'), card('Other'), card('Ghostrick Ghoul', { set: true })] }), board());
    applySpecial({ room: r, mine: { mainDeck: [], extraDeck: [] }, theirs: { mainDeck: [card('X'), card('Y'), card('Z')], extraDeck: [] }, username: 'yugi', request: { name: skeleton.name, id: skeleton.id, uid: skeleton.uid, mill, banish: true } });
    return r.guestBoard.banishedZone.length;
  };
  assert.equal(ask(2), 2);
  assert.throws(() => ask(3), /that many/);
});
