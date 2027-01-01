// The last single cards the audit of 1 January 2027 found.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, ownNeedsProblem, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules } from '../shared/top-rules.js';
import { applyUpkeepRule } from '../shared/upkeep.js';
import { lockProblems } from '../shared/turn-locks.js';
import { applyRoomRules } from '../src/rules.js';
import { battleStats } from '../shared/stats.js';
import { equipStopsAttack, effectProof, tributeBlock, materialBlock } from '../shared/restrictions.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', uid: name.slice(0, 4), ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const offered = (was, now, name) => findTriggers(was, now, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);
const dead = (c, more = {}) => ({ ...c, exists: false, set: false, destroyedTurn: 3, left: { turn: 3, from: 'field', to: 'graveyard', side: 'hostBoard', faceUp: true }, ...more });
const on = (c, host) => ({ ...c, equippedTo: { id: host.id, uid: host.uid, board: 'hostBoard', index: 1 } });
const change = (c, step) => { const at = { side: 'mine', zone: 'monsters', index: 1, card: c }; const r = applyStep({ mine: board({ m1: row(c) }), theirs: board(), step, picks: [at], me: 'yugi', opponent: 'kaiba', turn: 3, self: at }); return r.mine.m1[1].card || r.mine.m1[1]; };
const effects = (name) => parseActions(card(name)).effects;

test('Inzektor Earwig helps the monster it was equipped to', { skip }, () => {
  const k = card('Kuriboh'), w = card('Inzektor Earwig');
  const [t] = offered(room(board({ m1: row(k), st: row(on(w, k)) })), room(board({ m1: row(k), graveyard: [dead(w)] })), 'Inzektor Earwig');
  assert.deepEqual([t.self.battled.side, t.self.battled.zone, t.self.battled.index], ['mine', 'monsters', 1]);
});

test('Vylon Vanguard and Vylon Soldier need an Equip Card', { skip }, () => {
  const v = card('Vylon Vanguard'), axe = card('Axe of Despair');
  const gone = { ...dead(v), sentBy: { turn: 3, user: 'kaiba', name: 'Raigeki' } };
  assert.equal(offered(room(board({ m1: row(v) })), room(board({ graveyard: [gone] })), v.name).length, 0);
  assert.equal(offered(room(board({ m1: row(v), st: row(on(axe, v)) })), room(board({ graveyard: [gone, dead(axe)] })), v.name).length, 1);
  const s = card('Vylon Soldier', { exists: true }), e = effects('Vylon Soldier')[0];
  assert.ok(ownNeedsProblem(e, board(), s, { turn: 3 }, board()));
  assert.equal(ownNeedsProblem(e, board({ st: row(on(axe, s)) }), s, { turn: 3 }, board()), null);
});

test('Thestalos discards when it is Tribute Summoned, and only then', { skip }, () => {
  const t = card('Thestalos the Firestorm Monarch', { summonedTurn: 3 }), k = card('Kuriboh');
  assert.equal(offered(room(board({ m1: row(k), hand: [t] })), room(board({ m1: row({ ...t, tributeSummoned: true, tributes: [{ name: k.name, id: k.id }] }), graveyard: [dead(k)] })), t.name).length, 1);
  assert.equal(offered(room(board({ hand: [t] })), room(board({ m1: row({ ...t, specialSummoned: true }) })), t.name).length, 0);
});

test('a Flip Summon changes a battle position (Madolche Chickolates)', { skip }, () => {
  const c = card('Madolche Chickolates');
  assert.equal(offered(room(board({ m1: row({ ...c, set: true, defensePosition: true, setTurn: 1 }) })), room(board({ m1: row({ ...c, flipSummoned: 3 }) })), c.name).length, 1);
});

test('Aegis of Gaia hurts when it was face-up, back in the Deck too', { skip }, () => {
  const a = card('Aegis of Gaia');
  const gone = (set, now) => offered(room(board({ st: row({ ...a, set, setTurn: 1 }) })), room(board(now)), a.name).length;
  assert.deepEqual([gone(true, { graveyard: [dead(a)] }), gone(false, { graveyard: [dead(a)] }), gone(false, { deckCount: 21 })], [0, 1, 1]);
});

test('Sylvan Sagequoia is not offered in the Damage Step', { skip }, () => {
  const s = card('Sylvan Sagequoia'), v = card('Sylvan Marshalleaf', { uid: 'leaf' }), foe = card('Blue-Eyes White Dragon', { user: 'kaiba', uid: 'f' });
  const attack = { by: 'kaiba', attackerId: foe.id, attackerUid: 'f', attackerIndex: 1, targetId: v.id, targetUid: v.uid, targetIndex: 1, at: 5 };
  const run = (more) => offered(room(board({ m1: row(v), hand: [s] }), board({ m1: row(foe) }), more), room(board({ hand: [s], graveyard: [dead(v)] }), board({ m1: row(foe) })), s.name).length;
  assert.deepEqual([run({}), run({ pendingAttack: attack })], [1, 0]);
});

test("Satellite Cannon and Ape Fighter lose only what their own effect gave", { skip }, () => {
  for (const name of ['Satellite Cannon', 'Ape Fighter']) {
    const steps = effects(name).flatMap((e) => e.steps), gain = steps.find((s) => s.atk > 0), drop = steps.find((s) => s.set);
    const c = change(card(name, { exists: true, gained: { atk: 500, def: 200 } }), gain);
    assert.equal(c.gained.atk, 500 + gain.atk, name);
    const after = change(c, drop);
    assert.deepEqual([after.gained.atk, after.gained.def, after.ownGain], [500, 200, undefined], name);
  }
});

test('Omega Goggles stops its monster only in a turn it is used; flips it silences; targets', { skip }, () => {
  const k = card('Kuriboh');
  assert.equal(equipStopsAttack(k, [board({ st: row(on(card('Omega Goggles'), k)) }), board()]), null);
  for (const name of ['Tin Archduke', 'Ally of Justice Searcher']) assert.ok(effects(name)[0].steps.find((s) => s.do === 'position').noFlip, name);
  for (const name of ['Neo Flamvell Shaman', 'Genex Ally Chemistrer']) assert.ok(effects(name)[0].steps.some((s) => s.pick && s.pick.target), name);
  assert.deepEqual(effects('Phantom Dragon').map((e) => [e.from ? e.from[0] : null, e.steps[0].do]), [['hand', 'move'], ['monsters', 'blockZones']]);
});

test('Vampire Kingdom: 500 more ATK for Zombies, in damage calculation only', { skip }, () => {
  const z = card('Vampire Lord', { exists: true }), foe = card('Blue-Eyes White Dragon', { user: 'kaiba', uid: 'f' });
  const r = room(board({ m1: row(z), st: row(card('Vampire Kingdom')) }), board({ m1: row(foe) }));
  const { attacker, target } = battleStats(r, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 });
  assert.deepEqual([attacker.atk, target.atk], [Number(z.atk) + 500, Number(foe.atk)]);
  assert.ok(!effects('Vampire Kingdom').some((e) => e.steps.some((s) => s.do === 'stats')));
});

test('the cost of Armed Changer and Mark of the Rose is paid before they are equipped', { skip }, () => {
  for (const [name, from, filter] of [['Armed Changer', 'hand', { sub: 'Equip' }], ['Mark of the Rose', 'graveyard', { race: 'Plant' }]]) {
    const [pay, equip] = effects(name).find((e) => e.steps.some((x) => x.do === 'equipSelf')).steps;
    assert.ok(pay.cost && pay.pick.from[0] === from && Object.entries(filter).every(([k, v]) => pay.pick.filter[k] === v), name);
    assert.equal(equip.do, 'equipSelf', name);
  }
});

test('Marina waits for 1 Plant and nothing else; Goblin Fan silences a Flip Summon', { skip }, () => {
  const ma = card('Marina, Princess of Sunflowers'), p = card('Lonefire Blossom'), other = card('Messenger of Peace');
  const was = (more) => room(board({ m1: row(ma, p), ...more })), now = (...gone) => room(board({ m1: row(ma), graveyard: gone }));
  assert.equal(offered(was({}), now(dead(p)), ma.name).length, 1);
  assert.equal(offered(was({ st: row(other) }), now(dead(p), dead(other)), ma.name).length, 0);
  const bug = card('Man-Eater Bug'), flip = (st) => offered(room(board({ m1: row({ ...bug, set: true, defensePosition: true, setTurn: 1 }) }), board({ st })), room(board({ m1: row({ ...bug, flipSummoned: 3 }) }), board({ st })), bug.name).length;
  assert.deepEqual([flip(row()), flip(row(card('Goblin Fan', { user: 'kaiba' })))], [1, 0]);
});

test("Blazing Hiita's monster goes when the other player takes Hiita", { skip }, () => {
  const h = card('Blazing Hiita'), m = card('Solar Flare Dragon', { tiedTo: { id: h.id, to: 'destroy' }, summonedTurn: 2, specialSummoned: true });
  const was = room(board({ m1: row(h, m) })), keep = applyTopRules(was, room(board({ m1: row(h, m) })), 'yugi');
  assert.ok(keep.hostBoard.m1[2].exists);
  const taken = applyTopRules(was, room(board({ m1: [empty(), empty(), { ...m, exists: true }, empty(), empty(), empty(), empty()] }), board({ m1: row({ ...h, controlTaken: true }) })), 'kaiba');
  assert.deepEqual([!!taken.hostBoard.m1[2].exists, taken.hostBoard.graveyard.map((c) => c.name)], [false, [m.name]]);
});

const pickAll = (step, mine, more = {}) => candidates({ mine, theirs: board(), mainDeck: [], extraDeck: mine.extraDeck || [], step, ...more });

test('Evo-Singularity puts both monsters under the one it Summons', { skip }, () => {
  const evolzar = library.find((c) => /Evolzar/.test(c.name) && /xyz/i.test(c.type)), tile = library.find((c) => /^Evoltile/.test(c.name)), saur = library.find((c) => /^Evolsaur/.test(c.name));
  let mine = board({ graveyard: [card(tile.name), card(saur.name)], extraDeck: [card(evolzar.name)] }), last = [];
  for (const s of effects('Evo-Singularity')[0].steps) {
    const step = withCount(s, mine, last, 1, null, { theirs: board(), turn: 3 });
    last = pickAll(step, mine).slice(0, 1);
    mine = applyStep({ mine, theirs: board(), step, picks: last, me: 'yugi', opponent: 'kaiba', turn: 3, self: null }).mine;
  }
  const out = mine.m1.map((z) => z.card || z).find((c) => c.exists);
  assert.deepEqual([out.name, out.xyzMaterials.map((c) => c.name), mine.graveyard.length], [evolzar.name, [tile.name, saur.name], 0]);
});

test('Dragon Laser needs the Trigon that is on Delta Tri', { skip }, () => {
  const tri = card('Delta Tri'), other = card('Kuriboh');
  const n = (host) => { const mine = board({ m1: row(tri, other), st: row(on(card('Trigon'), host)) }); return pickAll(withCount(effects('Dragon Laser')[0].steps[0], mine, [], 0, null, { theirs: board(), turn: 3 }), mine).length; };
  assert.deepEqual([n(tri), n(other)], [1, 0]);
});

test('Fishborg Planter tries once while it stays in the Graveyard', { skip }, () => {
  const c = card('Fishborg Planter'), e = effects(c.name)[0], mine = board({ graveyard: [c] }), self = { side: 'mine', zone: 'graveyard', index: 0, card: c, id: c.id, uid: c.uid };
  const r = applyStep({ mine, theirs: board(), step: e.steps[0], picks: pickAll(e.steps[0], mine, { self, source: c }), me: 'yugi', opponent: 'kaiba', turn: 3, self });
  assert.equal(ownNeedsProblem(e, mine, c, { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(e, r.mine, r.mine.graveyard[0], { turn: 5 }, board()));
});

test("Inzektor Gauntlet protects from the opponent's effects only", { skip }, () => {
  const z = card('Inzektor Hopper', { exists: true }), boards = [board({ m1: row(z), st: row(on(card('Inzektor Gauntlet'), z)) }), board()];
  assert.deepEqual([effectProof(z, { boards, opponent: true }), effectProof(z, { boards, opponent: false })], [true, false]);
});

test("Tuner's Scheme: the monster it took is banished when destroyed, and the Trap goes with it", { skip }, () => {
  const t = card("Tuner's Scheme", { exists: true }), dragon = card('Stardust Dragon', { user: 'kaiba', uid: 'sd', exists: true }), self = { side: 'mine', zone: 'spelltraps', index: 1, card: t, id: t.id, uid: t.uid };
  const step = effects(t.name)[0].steps[0], mine = board({ st: row(t) }), theirs = board({ m1: row(dragon) });
  const took = applyStep({ mine, theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: dragon }], me: 'yugi', opponent: 'kaiba', turn: 3, self });
  const i = took.mine.m1.findIndex((z) => (z.card || z).exists), held = took.mine.m1[i].card || took.mine.m1[i];
  assert.equal(held.banishWhenLeaves, true);
  const gone = applyStep({ mine: took.mine, theirs: took.theirs, step: { do: 'move', to: 'graveyard', destroy: true, pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 } }, picks: [{ side: 'mine', zone: 'monsters', index: i, card: held }], me: 'yugi', opponent: 'kaiba', turn: 3, self: null });
  const end = applyRoomRules(room(took.mine, took.theirs), room(gone.mine, gone.theirs), { writer: 'kaiba' });
  assert.deepEqual([end.guestBoard.graveyard.length, end.guestBoard.banishedZone.map((c) => c.name), !!end.hostBoard.st[1].exists], [0, [dragon.name], false]);
});

test('Bujingi Peacock: not after a card that is not "Bujin"', { skip }, () => {
  const p = card('Bujingi Peacock');
  const n = (name) => { const c = card(name); return lockProblems(room(board({ hand: [p], graveyard: [c] }), board(), { phase: 'main2', did: { turn: 3, yugi: { activated: [c.id] } } }), 'yugi', { kind: 'activate', card: p }).length; };
  assert.deepEqual([n('Hane-Hane') > 0, n('Bujin Yamato')], [true, 0]);
});

test("Archfiend's Roar and Perditious Puppeteer: what those monsters can be used for", { skip }, () => {
  const roar = effects("Archfiend's Roar")[0].steps.find((x) => x.markOnSummon).markOnSummon;
  assert.ok(tributeBlock(card('Summoned Skull', roar), 'cost') && tributeBlock(card('Summoned Skull', roar), 'summon'));
  const marks = effects('Perditious Puppeteer').flatMap((e) => e.steps).find((x) => x.do === 'mark').set;
  const taken = card('Kuriboh', { controlTaken: true, ...Object.fromEntries(Object.keys(marks).map((k) => [k, 3])) });
  assert.ok(tributeBlock(taken, 'cost') && materialBlock(taken, 'synchro'));
  assert.ok(!materialBlock(taken, 'xyz'));
});

test('Imperial Order is paid for in both Standby Phases', { skip }, () => {
  const order = card('Imperial Order');
  const at = (turnPlayer, phase, lifePoints = 8000) => room(board({ st: row(order), lifePoints }), board(), { turnPlayer, phase });
  for (const who of ['yugi', 'kaiba']) {
    const r = applyUpkeepRule(at(who, 'draw'), at(who, 'standby'));
    assert.deepEqual([r.hostBoard.lifePoints, r.guestBoard.lifePoints, !!r.hostBoard.st[1].exists], [7300, 8000, true], who);
  }
  const broke = applyUpkeepRule(at('kaiba', 'draw', 500), at('kaiba', 'standby', 500));
  assert.deepEqual([(broke.hostBoard.st[1].card || broke.hostBoard.st[1]).exists, broke.hostBoard.graveyard.length], [false, 1]);
  // Paid once, not again at the next update of the same phase.
  assert.equal(applyUpkeepRule(at('kaiba', 'standby'), at('kaiba', 'standby')).hostBoard.lifePoints, 8000);
});

test('Prime Material Dragon turns effect damage into Life Points, not battle damage or costs', { skip }, () => {
  const d = card('Prime Material Dragon');
  const at = (mine, foe, duel) => room(board({ m1: row(d), lifePoints: mine }), board({ lifePoints: foe }), duel);
  assert.equal(applyTopRules(at(8000, 8000), at(7500, 8000), 'kaiba').hostBoard.lifePoints, 8500);
  assert.equal(applyTopRules(at(8000, 8000), at(8000, 7500), 'yugi').guestBoard.lifePoints, 8500);
  assert.equal(applyTopRules(at(8000, 8000), at(7500, 8000), 'yugi').hostBoard.lifePoints, 7500);
  const attack = { by: 'kaiba', attackerId: 1, attackerIndex: 1, targetIndex: null, at: 5 };
  assert.equal(applyTopRules(at(8000, 8000, { pendingAttack: attack }), at(7000, 8000, { pendingAttack: null }), 'kaiba').hostBoard.lifePoints, 7000);
});

test('Psi-Curse counts the monster just destroyed; Seito brings as many as fit; Captain Tenacious only what it saw', { skip }, () => {
  const psychic = library.filter((c) => c.race === 'Psychic' && /Monster/.test(c.type) && !/synchro|xyz|fusion/i.test(c.type)).slice(0, 2), killed = { killedBy: { turn: 3 } };
  const curse = effects('Psi-Curse')[0].steps.find((s) => s.do === 'choose');
  let mine = board({ graveyard: psychic.map((c) => card(c.name, killed)) });
  assert.deepEqual(pickAll(withCount(curse, mine, [], 1, null, { theirs: board(), turn: 3 }), mine).map((o) => o.card.name), [psychic[1].name]);

  const fist = library.find((c) => /Fire Fist/.test(c.name) && /Effect Monster/.test(c.type)), seito = effects('Ultimate Fire Formation - Seito')[0].steps[1];
  const gy = [0, 1, 2].map((i) => card(fist.name, { uid: `f${i}` }));
  const need = (m1) => { const s = withCount(seito, board({ graveyard: gy, m1 }), [], 7, null, { theirs: board(), turn: 3 }); return [s.pick.n, !!s.pick.upTo]; };
  assert.deepEqual([need(row()), need(row(...[1, 2, 3, 4].map((i) => card('Kuriboh', { uid: `k${i}` }))))], [[3, false], [1, false]]);

  const hero = card('Destiny HERO - Diamond Dude', { killedBy: { turn: 4 } }), step = effects('Destiny HERO - Captain Tenacious')[0].steps[0];
  const seen = (summonedTurn) => { const c = card('Destiny HERO - Captain Tenacious', { summonedTurn }); mine = board({ m1: row(c), graveyard: [hero] }); return pickAll(withCount(step, mine, [], 0, null, { theirs: board(), turn: 5, self: { side: 'mine', zone: 'monsters', index: 1, card: c } }), mine).length; };
  assert.deepEqual([seen(3), seen(5)], [1, 0]);
});

test("Monster Recovery: not while holding the opponent's card", { skip }, () => {
  const c = card('Monster Recovery'), e = effects(c.name)[0];
  const ask = (user) => ownNeedsProblem(e, board({ hand: [c, card('Kuriboh', { user })] }), c, { turn: 3 }, board());
  assert.equal(ask('yugi'), null);
  assert.ok(ask('kaiba'));
});

test('Destiny HERO - Dasher Summons only the monster just drawn', { skip }, () => {
  const d = card('Destiny HERO - Dasher'), held = card('Dark Magician'), drawn = card('Kuriboh'), phase = { phase: 'draw' };
  const was = board({ graveyard: [d], hand: [held], deckCount: 20 }), now = board({ graveyard: [d], hand: [held, drawn], deckCount: 19 });
  const [t] = offered(room(was, board(), phase), room(now, board(), { ...phase, event: { type: 'draw', by: 'yugi', n: 1 } }), d.name);
  assert.ok(t);
  const step = withCount(t.effect.steps[0], now, [], 0, null, { theirs: board(), turn: 3, self: t.self });
  assert.deepEqual(pickAll(step, now, { self: t.self }).map((o) => o.card.name), [drawn.name]);
});
