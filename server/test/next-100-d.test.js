// Rules and handlers of the sixth hundred (January 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, ownNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { restrictionsOf, attackProblems, attacksAllowed } from '../shared/restrictions.js';
import { lockedOut } from '../shared/lockdown.js';
import { lockProblems } from '../shared/turn-locks.js';
import { findResponses } from '../shared/attack-responses.js';
import { findMoments } from '../shared/moments.js';
import { copyKey } from '../shared/copies.js';
import { applyRoomRules } from '../src/rules.js';
import { applySpecial } from '../src/special-effects.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Normal', desc: '', exists: true, set: false, user: 'yugi', ...more });
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const kaiba = { user: 'kaiba' };
const effects = (name, extra = {}) => parseActions(mon(name, 1000, 1000, { desc: 'x', ...extra })).effects;
const attack = (a, ai, t, ti, by = 'yugi') => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti, status: 'declared' });
const look = (step, { mine, theirs = board(), last = [], self = null }) => withCount(step, mine, last, last.length, null, { theirs, self, turn: 3 });
const NEROKIUS = '3 "Gladiator Beast" monsters\nMust first be Special Summoned (from your Extra Deck) by shuffling the above cards you control into the Deck. (You do not use "Polymerization".) Cannot be destroyed by battle. If this card attacks or is attacked, your opponent cannot activate cards or effects until the end of the Damage Step.';

test('a rule right after a bracketed note is read', () => {
  assert.equal(restrictionsOf(mon('Gladiator Beast Nerokius', 2800, 1900, { type: 'Fusion Monster', desc: NEROKIUS })).indestructibleByBattle, true);
  assert.equal(restrictionsOf(mon('Slime', 0, 3000, { desc: '(This card is also still a Trap.) This card cannot declare an attack.' })).cannotAttack, true);
});

test('Majestic Mech - Ohka leaves only the turn it was Summoned without Tributes', () => {
  const e = effects('Majestic Mech - Ohka').find((x) => x.trigger === 'phase'), duel = { turn: 3 };
  const ohka = mon('Majestic Mech - Ohka', 2400, 1400, { summonedTurn: 3 });
  assert.equal(ownNeedsProblem(e, board({ m: [ohka] }), ohka, duel), null);
  for (const more of [{ tributes: [{ name: 'A' }] }, { specialSummoned: true }, { summonedTurn: 1 }]) assert.ok(ownNeedsProblem(e, board(), { ...ohka, ...more }, duel), JSON.stringify(more));
});

test('the Arcana Force monsters keep the side their coin came up', () => {
  const [heads, tails] = ['heads', 'tails'].map((side) => effects('Arcana Force XVIII - The Moon').find((e) => e.ownNeeds && e.ownNeeds.arcana === side));
  const moon = mon('Arcana Force XVIII - The Moon', 2800, 2800, { arcana: 'heads' });
  assert.equal(ownNeedsProblem(heads, board(), moon, { turn: 3 }), null);
  assert.ok(ownNeedsProblem(tails, board(), moon, { turn: 3 }));
});

test("Queen of the Night's lock lasts while that same Queen is face-up", () => {
  const queen = mon('Number 87: Queen of the Night', 3200, 2800, { uid: 'q1' });
  const set = st('Mirror Force', { type: 'Trap Card', set: true, user: 'kaiba', queenBy: copyKey(queen) });
  const mark = effects('Number 87: Queen of the Night').flatMap((e) => e.steps).find((s) => s.do === 'mark');
  assert.equal(look(mark, { mine: board({ m: [queen] }), self: { card: queen, zone: 'monsters', index: 1 } }).set.queenBy, copyKey(queen));
  assert.match(lockedOut(room(board({ m: [queen] }), board({ s: [set] })), set), /Queen of the Night/);
  assert.equal(lockedOut(room(board(), board({ s: [set] })), set), null);
  assert.equal(lockedOut(room(board({ m: [{ ...queen, uid: 'q2' }] }), board({ s: [set] })), set), null, 'another copy');
});

test('Nerokius: nothing answers its battles, attacking or attacked', () => {
  const n = mon('Gladiator Beast Nerokius', 2800, 1900, { type: 'Fusion Monster', desc: NEROKIUS }), foe = mon('Foe', 1000, 1000, kaiba);
  const fight = (by) => { const r = room(board({ m: [n] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: by });
    return applyRoomRules(r, { ...r, duel: { ...r.duel, pendingAttack: by === 'yugi' ? attack(n, 1, foe, 1) : attack(foe, 1, n, 1, 'kaiba') } }, { writer: by }); };
  for (const by of ['yugi', 'kaiba']) {
    const r = fight(by);
    assert.equal(r.duel.pendingAttack.lockAllFor, 'kaiba');
    assert.ok(lockProblems(r, 'kaiba', { kind: 'activate', card: mon('Honest', 1100, 1900, kaiba) }).some((x) => /Nerokius is battling/.test(x)));
    assert.ok(!lockProblems(r, 'yugi', { kind: 'activate', card: mon('Honest') }).some((x) => /Nerokius/.test(x)));
  }
  assert.deepEqual(findResponses({ board: board({ s: [st('Mirror Force', { type: 'Trap Card', set: true })] }), duel: { turn: 3 }, pending: fight('yugi').duel.pendingAttack }), []);
});

test('Asura Strike: its monster attacks each monster once', () => {
  const u = mon('Number 39: Utopia', 2500, 2000), a = mon('A', 100, 100, kaiba), b = mon('B', 100, 100, kaiba);
  const zw = st('ZW - Asura Strike', { type: 'Effect Monster', equippedTo: { id: u.id, index: 1, board: 'hostBoard' } });
  const r = room(board({ m: [u], s: [zw] }), board({ m: [a, b] }));
  const out = applyRoomRules(r, r, { writer: 'yugi' }), now = out.hostBoard.m1[1].card || out.hostBoard.m1[1];
  assert.equal(attacksAllowed(now), 5);
  const duel = { turn: 3, turnPlayer: 'yugi', attacks: [1], battled: { turn: 3, ids: [u.id, a.id] } };
  const tries = (target) => attackProblems({ attacker: now, mine: out.hostBoard, theirs: out.guestBoard, target, attackerIndex: 1, turn: 3, duel }).length;
  assert.deepEqual([tries(a) > 0, tries(b) > 0, tries(null) > 0], [true, false, true]);
  const gone = room(board({ m: [now] }), board());
  const after = applyRoomRules(out, gone, { writer: 'yugi' }).hostBoard.m1[1];
  assert.equal(attacksAllowed(after.card || after), 1, 'once Asura Strike is gone');
});

test('Grave Ohja hides behind a face-down monster', () => {
  const o = mon('Grave Ohja', 1600, 1500, { desc: 'While there is a face-down Defense Position monster(s) on your side of the field, no player can select this card as an attack target.' });
  const a = mon('A', 2000, 0, kaiba), tries = (mine) => attackProblems({ attacker: a, mine: board({ m: [a] }), theirs: mine, target: o, attackerIndex: 1, turn: 3, duel: { turn: 3, turnPlayer: 'kaiba' } }).length;
  assert.equal(tries(board({ m: [o] })), 0);
  assert.ok(tries(board({ m: [o, mon('B', 0, 0, { set: true })] })) > 0);
});

test('ATK from the monsters equipped to it: half for Atlandis, all of it for Zubaba General', () => {
  for (const [name, atk] of [['Number 6: Chronomaly Atlandis', 3600], ['Zubaba General', 4600]]) {
    const m = mon(name, 2600, 1000), held = st('Held', { type: 'Effect Monster', atk: 2000, equipMonster: true, equippedTo: { id: m.id, index: 1, board: 'hostBoard' } });
    assert.equal(currentStats(room(board({ m: [m], s: [held] }), board()), 'hostBoard', 1).atk, atk, name);
  }
});

test('picks by the card before: a lower Level, DEF up to its ATK', () => {
  const big = mon('Big', 2000, 0, { race: 'Zombie', level: 6 }), low = mon('Low', 0, 0, { race: 'Zombie', level: 4 }), same = mon('Same', 0, 0, { race: 'Zombie', level: 6 });
  const back = effects('Vampire Genesis')[0].steps[1], mine = board({ graveyard: [off(low), off(same)] });
  const f = look(back, { mine, last: [{ card: big }] }).pick.filter;
  assert.deepEqual([low, same].map((c) => matchesFilter(c, f)), [true, false]);
  const skull = mon('Summoned Skull', 2500, 1200), soft = mon('Soft', 0, 2500, kaiba), hard = mon('Hard', 0, 2600, kaiba);
  const makiu = effects('Makiu, the Magical Mist', { type: 'Spell Card' }).flatMap((e) => e.steps).find((s) => s.destroy);
  assert.ok(makiu.pick.defUpToLastAtk);
  const boards = { mine: board({ m: [skull] }), theirs: board({ m: [soft, hard] }) };
  const step = look(makiu, { ...boards, last: [{ card: skull, side: 'mine', zone: 'monsters', index: 1 }] });
  assert.deepEqual(candidates({ ...boards, step }).map((o) => o.card.name), ['Soft']);
});

test('the moments: every monster of a Special Summon, exactly 1 Set monster, the equipped monster\'s damage', () => {
  const offered = (before, after) => findMoments(before, after, { me: 'yugi', board: 'hostBoard' });
  const kid = mon('Alien Kid', 1600, 700, { desc: 'x' }), one = mon('One', 1, 1, { ...kaiba, specialSummoned: true }), two = mon('Two', 1, 1, { ...kaiba, specialSummoned: true });
  const hit = offered(room(board({ m: [kid] }), board()), room(board({ m: [kid] }), board({ m: [one, two] })));
  assert.deepEqual(hit[0].self.gained, [copyKey(one), copyKey(two)]);
  const hole = st('D.D. Trap Hole', { type: 'Trap Card', set: true, setTurn: 1, desc: 'x' }), down = mon('Down', 1, 1, { ...kaiba, set: true });
  const mine = board({ m: [mon('Mine')], s: [hole] }), hand = board({ hand: [off(down)] });
  assert.equal(offered(room(mine, hand), room(mine, board({ m: [down] }))).length, 1);
  assert.equal(offered(room(mine, hand), room(mine, board({ m: [down], s: [st('X', { ...kaiba, set: true })] }))).length, 0, 'a Spell or Trap Set as well');
  const host = mon('Burning Beast', 1500, 1000), union = st('Freezing Beast', { type: 'Effect Monster', desc: 'x', equippedTo: { id: host.id, index: 1, board: 'hostBoard' } });
  const b = board({ m: [host], s: [union] }), fight = room(b, board(), { phase: 'battle', pendingAttack: attack(host, 1, null, null) });
  const done = (lp) => ({ ...fight, guestBoard: board({ lifePoints: lp }), duel: { ...fight.duel, pendingAttack: null } });
  assert.equal(offered(fight, done(6500)).length, 1);
  assert.equal(offered(fight, done(8000)).length, 0, 'no damage');
});

test('Great Phantom Thief takes every copy of the declared card, and costs nothing on a miss', () => {
  const desc = "If this card inflicts battle damage to your opponent: Declare 1 card name; look at your opponent's hand, and if you do, discard all cards with that name in their hand.";
  const thief = mon('Great Phantom Thief', 1000, 1000, { desc }), raigeki = () => off(st('Raigeki', kaiba));
  const go = (declared) => { const r = room(board({ m: [thief], hand: [off(st('Mine'))] }), board({ hand: [raigeki(), raigeki(), off(st('Other', kaiba))] }));
    applySpecial({ room: r, mine: { mainDeck: [] }, theirs: { mainDeck: [] }, username: 'yugi', request: { name: thief.name, id: thief.id, declared } }); return [r.hostBoard.hand.length, r.guestBoard.hand.length, r.guestBoard.graveyard.length]; };
  assert.deepEqual(go('raigeki'), [1, 1, 2]);
  assert.deepEqual(go('Pot of Greed'), [1, 3, 0]);
});

test('Common Charity draws 2, then takes a Normal Monster', () => {
  const sp = st('Common Charity', { type: 'Trap Card' }), normal = { id: 91, name: 'Vorse Raider', type: 'Normal Monster', attribute: 'DARK' }, effect = { id: 92, name: 'Dark Effect', type: 'Effect Monster', attribute: 'DARK' };
  const go = (deck) => { const r = room(board({ s: [sp] }), board()), mine = { mainDeck: deck, extraDeck: [] }; return { r, mine, ask: (more = {}) => applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'yugi', request: { name: sp.name, id: sp.id, ...more } }) }; };
  const a = go([normal, effect]); a.ask();
  assert.throws(() => a.ask({ step: 'banish', choice: 92 }), /Normal Monster/);
  a.ask({ step: 'banish', choice: 91 });
  assert.deepEqual([a.r.hostBoard.hand.map((c) => c.name), a.r.hostBoard.banishedZone.map((c) => c.name)], [['Dark Effect'], ['Vorse Raider']]);
  const b = go([effect, { ...effect, id: 93 }]); b.ask();
  assert.deepEqual([b.r.hostBoard.hand.length, b.r.hostBoard.graveyard.filter((c) => c.name === 'Dark Effect').length], [0, 2]);
});

test('a monster equipped by an effect is tied to that copy, and Atlandis can send it', () => {
  const lead = mon('Number 6: Chronomaly Atlandis', 2600, 3000, { uid: 'a1' }), twin = { ...lead, uid: 'a2' }, utopia = mon('Number 39: Utopia', 2500, 2000, { uid: 'u1', type: 'XYZ Monster' });
  const mine = board({ m: [lead, twin], graveyard: [off(utopia)] }), self = { card: lead, side: 'mine', zone: 'monsters', index: 1, id: lead.id };
  const r = applyStep({ mine, theirs: board(), step: { do: 'equipTo' }, picks: [{ side: 'mine', zone: 'graveyard', index: 0, id: utopia.id, card: utopia }], self, me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  const held = r.mine.st.map((s) => s.card || s).find((c) => c.exists);
  assert.equal(held.equippedTo.uid, 'a1');
  const send = effects('Number 6: Chronomaly Atlandis').flatMap((e) => e.steps).find((s) => s.do === 'move');
  const found = (card, index, st1 = r.mine) => { const me = { ...self, card, index }; return candidates({ mine: st1, theirs: board(), self: me, step: withCount(send, st1, [], 0, null, { theirs: board(), self: me, turn: 3 }) }).length; };
  assert.deepEqual([found(lead, 1), found(twin, 2)], [1, 0]);
  const { uid, ...link } = held.equippedTo, old = { ...r.mine, st: r.mine.st.map((s) => ((s.card || s).exists ? { ...held, equippedTo: link } : s)) };
  assert.equal(found(lead, 1, old), 1, 'a link saved without a copy number');
});

test('D. Tribe makes your monsters Dragons only until the End Phase', () => {
  const step = effects('D. Tribe', { type: 'Spell Card' })[0].steps[0];
  const mine = board({ m: [mon('A'), mon('B', 1000, 1000, { kindNow: { attribute: 'DARK' } })] }), theirs = board({ m: [mon('C')] });
  const picks = candidates({ mine, theirs, step });
  assert.equal(picks.length, 2);
  const r = applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3 });
  const kinds = (x) => x.hostBoard.m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => `${c.race} ${c.attribute}`);
  const before = room(mine, theirs), on = applyRoomRules(before, room(r.mine, r.theirs));
  assert.deepEqual(kinds(on), ['Dragon EARTH', 'Dragon DARK']);
  assert.equal(on.guestBoard.m1[1].race, 'Warrior');
  const end = applyRoomRules(on, { ...on, duel: { ...on.duel, phase: 'end' } });
  assert.deepEqual(kinds(end), ['Warrior EARTH', 'Warrior DARK']);
  const next = applyRoomRules(end, { ...end, duel: { ...end.duel, phase: 'draw', turn: 4, turnPlayer: 'kaiba' } });
  assert.deepEqual(kinds(next), ['Warrior EARTH', 'Warrior DARK']);
});
