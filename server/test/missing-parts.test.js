// Missing parts, split effects and negated Summons (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, candidates, withCount, boardNeedsProblem, applyStep } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { applyTopRules } from '../shared/top-rules.js';
import { lastingProtection } from '../shared/lasting-rules.js';
import { currentStats } from '../shared/stats.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const gone = (c, more = {}) => { const { exists, ...rest } = c; return { ...rest, exists: false, ...more }; };
const offered = (was, now, name) => { const at = { me: 'yugi', board: 'hostBoard' }; return [...new Set([...findTriggers(was, now, at), ...findMoments(was, now, at)].filter((t) => t.card.name === name).map((t) => t.effect.text))]; };
const foe = () => card('Blue-Eyes White Dragon', { uid: 'f', user: 'kaiba' });
const up = (name, more) => card(name, { exists: true, ...more });

const effects = (name) => parseActions(card(name)).effects;
const pile = (c, more) => gone({ ...c, exists: true }, more);
const from = (name) => effects(name).map((e) => e.from[0]);

const M = (name) => effects(name);
const cands = (step, mine, theirs = board(), self = null) => candidates({ mine, theirs, step: withCount(step, mine, [], 0, null, { theirs, self, turn: 3 }), self });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self: null, ...more });
const attackOn = (t, index, attacker = foe()) => ({ status: 'declared', at: 5, by: 'kaiba', attackerId: attacker.id, attackerUid: 'f', attackerIndex: 1, targetId: t.id, targetUid: t.uid, targetIndex: index });

test('No Summon asks for negated effects in words nothing reads', { skip }, () => {
  const wrong = library.filter((c) => parseActions(c).effects.some((e) => (e.steps || []).some((s) => s.do === 'move' && s.to === 'field' && 'negated' in s)));
  assert.deepEqual(wrong.map((c) => c.name), []);
});

test('A monster Summoned with its effects negated is negated', { skip }, () => {
  for (const [name, i, got] of [['Small Piece Golem', 0, 'Medium Piece Golem'], ['Medium Piece Golem', 0, 'Small Piece Golem'], ['Secret Sect Druid Dru', 0, 'Kuriboh'], ['Synchro Change', 1, 'Stardust Dragon'], ['Reptilianne Scylla', 0, 'Kuriboh']]) {
    const c = card(got, { uid: 'x' }), step = effects(name)[0].steps[i], zone = step.pick.battled ? 'graveyard' : step.pick.from[0];
    const pileName = zone === 'deck' ? 'mainDeck' : zone;
    const r = run({ ...step, pick: { ...step.pick, battled: undefined, side: 'mine', filter: {} } }, board(zone === 'graveyard' ? { graveyard: [c] } : {}), board(), [{ side: 'mine', zone: zone === 'graveyard' ? zone : 'taken', from: zone, index: 0, id: c.id, uid: 'x', card: c }], { mainDeck: zone === 'deck' ? [c] : [], extraDeck: zone === 'extraDeck' ? [c] : [], position: 'attack' });
    const there = r.mine.m1.map((z) => z.card || z).find((z) => z.exists);
    assert.equal(there && there.negated, true, `${name} (${pileName})`);
  }
  assert.equal(effects('Evolsaur Vulcano')[0].steps[0].neverAttacks, true);
});

test('Costs and effects that belong together are one effect', { skip }, () => {
  assert.deepEqual(M('Reptilianne Spawn').map((e) => e.steps.map((s) => [s.do, !!s.cost])), [[['move', true], ['token', false]]]);
  assert.deepEqual(M('Revival Gift').map((e) => e.steps.map((s) => s.do)), [['move', 'token']]);
  assert.deepEqual(M('Tri-Blaze Accelerator')[1].steps.map((s) => s.do), ['move', 'move', 'lp', 'turnLock']);
  assert.equal(M('Goblin Out of the Frying Pan').length, 0); // it answers a Spell: activation-responses.js
  assert.deepEqual([M('Nimble Sunfish')[0].steps[1].optional, M('Last Resort')[0].steps[1].theyMay], [true, true]);
});

test('Rosaria banishes 1 Plant from the hand and 1 from the Graveyard, not itself', { skip }, () => {
  const rosaria = card('Rosaria, the Stately Fallen Angel', { uid: 'r' }), a = card('Tytannial, Princess of Camellias', { uid: 'a' }), b = card('Tytannial, Princess of Camellias', { uid: 'b' });
  const mine = board({ hand: [rosaria, a], graveyard: [b] }), self = { side: 'mine', zone: 'hand', index: 0, id: rosaria.id, uid: 'r', card: rosaria };
  const steps = M(rosaria.name)[0].steps;
  assert.deepEqual([0, 1].map((i) => cands(steps[i], mine, board(), self).map((o) => [o.zone, o.card.uid])), [[['hand', 'a']], [['graveyard', 'b']]]);
});

test('Cards that go back to the Main Deck are Main Deck monsters', { skip }, () => {
  for (const [name, inside, outside] of [['Lavalval Dragon', 'Laval Magma Cannoneer', 'Lavalval Chain'], ['Daigusto Gulldos', 'Gusto Gulldo', 'Daigusto Emeral']]) {
    const gy = [card(inside, { uid: 'i' }), card(outside, { uid: 'o' })];
    assert.ok(cands(M(name)[0].steps[0], board({ graveyard: gy })).every((o) => o.card.uid === 'i'), name);
    assert.equal(cands(M(name)[0].steps[0], board({ graveyard: gy })).length, 1, name);
  }
  const city = M('Chronomaly City Babylon')[0].steps[0];
  assert.deepEqual(cands(city, board({ graveyard: [card('Number 33: Chronomaly Machu Mech', { uid: 'x' }), card('Chronomaly Golden Jet', { uid: 'j' })] })).map((o) => o.card.uid), ['j']);
});

test('Gagaga Child needs a different Level', { skip }, () => {
  const child = up('Gagaga Child', { uid: 'c' }), same = up('Gagaga Magician', { uid: 's', levelNow: child.level }), other = up('Gagaga Magician', { uid: 'o' });
  const mine = board({ m1: row(child, same, other) });
  assert.deepEqual(cands(M('Gagaga Child')[1].steps[0], mine, board(), { side: 'mine', zone: 'monsters', index: 1, id: child.id, uid: 'c', card: child }).map((o) => o.card.uid), ['o']);
});

test('Clay Charge and Hate Buster destroy the monster that is being attacked', { skip }, () => {
  for (const [trap, name] of [['Clay Charge', 'Elemental HERO Clayman'], ['Hate Buster', 'Summoned Skull']]) {
    const a = up(name, { uid: 'a' }), b = up(name, { uid: 'b' }), t = card(trap, { uid: 't', exists: true, set: true, setTurn: 1 });
    const mine = board({ m1: row(a, b), st: row(t) }), theirs = board({ m1: row(foe()) }), at = { me: 'yugi', board: 'hostBoard' };
    const more = { turnPlayer: 'kaiba', phase: 'battle' };
    const found = [...findTriggers(room(mine, theirs, more), room(mine, theirs, { ...more, pendingAttack: attackOn(b, 2) }), at), ...findMoments(room(mine, theirs, more), room(mine, theirs, { ...more, pendingAttack: attackOn(b, 2) }), at)].find((f) => f.card.name === trap);
    assert.ok(found, trap);
    const step = M(trap)[0].steps.find((s) => s.pick && s.pick.battled);
    assert.deepEqual(cands(step, mine, theirs, found.self).map((o) => o.card.uid), ['b'], trap);
  }
});

test('Union Attack adds only your own monsters', { skip }, () => {
  const a = up('Kuriboh', { uid: 'a' }), b = up('Dark Magician', { uid: 'b' }), mine = board({ m1: row(a, b) }), theirs = board({ m1: row(foe()) });
  const step = withCount(M('Union Attack')[0].steps[1], mine, [{ side: 'mine', zone: 'monsters', index: 1, id: a.id, uid: 'a', card: a }], 1, null, { theirs, self: null, turn: 3 });
  assert.equal(step.atk, 2500);
});

test('Protections: Artifact Aegis from the opponent only, Impenetrable Attack for the Battle Phase, Token Stampede in battle', { skip }, () => {
  const m = up('Artifact Aegis', { uid: 'm' }), spot = { side: 'mine', zone: 'monsters', index: 1, id: m.id, uid: 'm', card: m };
  const safe = run(M('Artifact Aegis')[2].steps[0], board({ m1: row(m) }), board(), [spot]).mine;
  const hit = { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 }, to: 'graveyard', destroy: true };
  const stays = (b) => b.m1.map((z) => z.card || z).some((z) => z.exists);
  assert.equal(stays(run(hit, safe, board(), [spot]).mine), false); // your own effect
  assert.equal(stays(run(hit, board(), safe, [{ ...spot, side: 'theirs' }], { me: 'kaiba', opponent: 'yugi' }).theirs), true);
  const wall = run(M('Impenetrable Attack')[0].steps[0], board({ m1: row({ ...m, set: true, defensePosition: true }) }), board(), [spot]).mine;
  assert.deepEqual(['battle', 'main2'].map((phase) => stays(run(hit, wall, board(), [spot], { phase }).mine)), [true, false]);
  const token = { id: 't1', uid: 't', name: 'Token', type: 'Token Monster', frameType: 'token', isToken: true, atk: 0, def: 0, exists: true, user: 'yugi' }, st = board({ st: row(up('Token Stampede')) });
  assert.ok(lastingProtection(token, [st, board()]).noBattleDestroy);
  assert.equal(lastingProtection({ ...token, defensePosition: true }, [st, board()]).noBattleDestroy, null);
  assert.equal(lastingProtection(up('Kuriboh'), [st, board()]).noBattleDestroy, null);
});

const destroyedBy = (name, more, attack, field) => {
  const c = up(name, { uid: 'c', ...field }), enemy = foe(), pa = { ...attackOn(c, 1, enemy), status: undefined }, duel = { turnPlayer: 'kaiba', ...(attack ? { phase: 'battle' } : {}) };
  const hands = { hand: [card('Kuriboh', { uid: 'h' })] };
  return offered(room(board({ m1: row(c), ...hands }), board({ m1: row(enemy), ...hands }), { ...duel, ...(attack ? { pendingAttack: pa } : {}) }), { ...room(board({ graveyard: [pile(c, { ...(attack ? {} : { destroyedTurn: 3 }), wentToGrave: { turn: 3, by: 'kaiba' }, ...more })], ...hands }), board({ m1: row(enemy), ...hands }), { ...duel, ...(attack ? { pendingAttack: null } : {}), event: { by: 'kaiba', kind: 'effect', name: 'X' } }), lastWriter: 'kaiba' }, name).length;
};

test('Effects for being destroyed: Cameran, Nimble Manta, Bujin Hirume', { skip }, () => {
  assert.deepEqual([destroyedBy('Morphtronic Cameran', {}, true), destroyedBy('Morphtronic Cameran', {}, true, { defensePosition: true }), destroyedBy('Morphtronic Cameran', {}, false)], [1, 0, 0]);
  assert.deepEqual([destroyedBy('Nimble Manta', {}, false), destroyedBy('Nimble Manta', {}, true)], [1, 0]);
  assert.deepEqual([destroyedBy('Bujin Hirume', {}, false), destroyedBy('Bujin Hirume', {}, true)], [1, 1]);
});

test('Green Baboon follows a Beast you lose to an effect', { skip }, () => {
  const g = card('Green Baboon, Defender of the Forest', { uid: 'g' });
  const lose = (name) => { const c = up(name, { uid: 'c' }); return offered(room(board({ m1: row(c), hand: [g] })), room(board({ graveyard: [pile(c, { destroyedTurn: 3 })], hand: [g] })), g.name).length; };
  assert.deepEqual([lose('Berserk Gorilla'), lose('Dark Magician')], [1, 0]);
});

test('Seven Swords Warrior and Handcuffs Dragon follow an Equip Card going to the Graveyard', { skip }, () => {
  const s = up('Seven Swords Warrior', { uid: 's' }), on = { side: 'mine', zone: 'monsters', index: 1, id: s.id, uid: 's' }, axe = up('Axe of Despair', { uid: 'a', equippedTo: on });
  const sent = (worn) => offered(room(board({ m1: row(s), st: row(worn) })), room(board({ m1: row(s), graveyard: [pile(axe)] })), s.name).some((t) => /is sent to the Graveyard/.test(t));
  assert.deepEqual([sent(axe), sent({ ...axe, equippedTo: { ...on, index: 2, uid: 'z', id: 1 } })], [true, false]);
  const enemy = foe(), cuffs = up('Handcuffs Dragon', { uid: 'h', equippedTo: { side: 'theirs', zone: 'monsters', index: 1, id: enemy.id, uid: 'f' } });
  const after = (theirs) => offered(room(board({ st: row(cuffs) }), board({ m1: row(enemy) })), room(board({ graveyard: [pile(cuffs)] }), theirs), cuffs.name).length;
  assert.deepEqual([after(board({ graveyard: [pile(enemy, { destroyedTurn: 3 })] })), after(board({ m1: row(enemy) }))], [1, 0]);
});

test('Morphtronic Monitron turns the monster that was Summoned', { skip }, () => {
  const t = up('Morphtronic Monitron', { uid: 't' }), c = up('Morphtronic Celfon', { uid: 'n', summonedTurn: 3 });
  const at = { me: 'yugi', board: 'hostBoard' }, now = room(board({ st: row(t), m1: row(c) }));
  const f = findTriggers(room(board({ st: row(t), hand: [card('Morphtronic Celfon', { uid: 'n' })] })), now, at).find((x) => x.card.name === t.name);
  assert.ok(f);
  assert.deepEqual(cands(f.effect.steps[0], now.hostBoard, board(), f.self).map((o) => o.card.uid), ['n']);
});

test('Battle damage: Vampiric Koala not by a direct attack; Flyfang and Skystarray are marked for it', { skip }, () => {
  const damage = (name, direct) => {
    const c = up(name, { uid: 'c' }), e = foe(), pa = { at: 1, by: 'yugi', attackerId: c.id, attackerUid: 'c', attackerIndex: 1, ...(direct ? { targetId: null, targetIndex: null } : { targetId: e.id, targetUid: 'f', targetIndex: 1 }) };
    const was = room(board({ m1: row(c) }), board({ m1: row(e) }), { phase: 'battle', pendingAttack: pa }), now = room(board({ m1: row(c) }), board({ lifePoints: 7000, m1: row(e) }), { phase: 'battle', pendingAttack: null });
    const r = applyTopRules(was, now, 'yugi').hostBoard.m1[1];
    return [offered(was, now, name).length, (r.card || r).hitDirect, (r.card || r).hitTurn];
  };
  assert.deepEqual([damage('Vampiric Koala', false)[0], damage('Vampiric Koala', true)[0]], [1, 0]);
  assert.deepEqual([damage('Skystarray', true).slice(1), damage('Skystarray', false).slice(1)], [[3, undefined], [undefined, undefined]]);
  assert.deepEqual([damage('Flyfang', true)[2], damage('Flyfang', false)[2]], [3, 3]);
  const end = (name, mark) => { const c = up(name, { uid: 'c', ...mark }); return offered(room(board({ m1: row(c) }), board(), { phase: 'battle' }), room(board({ m1: row(c) }), board(), { phase: 'main2' }), name).length; };
  assert.deepEqual([end('Flyfang', { hitTurn: 3 }), end('Flyfang', {}), end('Flyfang', { hitTurn: 1 }), end('Skystarray', { hitDirect: 3 })], [1, 0, 0, 1]);
});

test('Stygian Sergeants attacks again; Exa-Beetle gains half of what it holds; Lightray Daedalus needs a Field Spell', { skip }, () => {
  assert.deepEqual([M('Stygian Sergeants')[0].trigger, ...M('Stygian Sergeants')[0].steps.map((s) => s.do)], ['battleKill', 'stats', 'attackTwice']);
  const b = up('Inzektor Exa-Beetle', { uid: 'b' }), held = up('Blue-Eyes White Dragon', { uid: 'h', equipMonster: true, equippedTo: { side: 'mine', zone: 'monsters', index: 1, id: b.id, uid: 'b' } });
  const s = currentStats(room(board({ m1: row(b), st: row(held) })), 'hostBoard', 1);
  assert.deepEqual([s.atk, s.def], [b.atk + 1500, b.def + 1250]);
  const e = M('Lightray Daedalus')[1];
  assert.ok(boardNeedsProblem(e, board(), board()));
  assert.equal(boardNeedsProblem(e, board(), board({ st: row(up('Umi')) })), null);
  assert.equal(M('Brotherhood of the Fire Fist - Swallow')[1].how, 'any');
});
