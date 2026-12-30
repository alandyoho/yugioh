// The remaining cards, round 1 (batch40 on): Set cards that can't be activated, monsters that can't be
// Tributed, "during your End Phase", and picks and materials that follow the card chosen before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withCount, candidates, applyStep } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { lockedOut } from '../shared/lockdown.js';
import { tributeBlock } from '../shared/restrictions.js';

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 9000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const trap = (name, more = {}) => mon(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', set: true, user: 'joey', ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1, ...duel } });
const stepsOf = (name, i = 0) => HANDLERS[name].effects[i].steps;
const at = (b, side, zone, index) => { const slot = b[zone === 'monsters' ? 'm1' : 'st'][index]; return { key: `${side}:${zone}:${index}`, side, zone, index, card: slot.card || slot }; };

test('Sergeant Electro stops the Set card only while it is face-up', () => {
  const sergeant = mon('Sergeant Electro'), mine = board({ m: [sergeant] }), theirs = board({ s: [trap('Dust Tornado')] });
  const r = applyStep({ mine, theirs, step: stepsOf('Sergeant Electro')[0], picks: [at(theirs, 'theirs', 'spelltraps', 1)], self: { ...sergeant, card: sergeant, zone: 'monsters', index: 1 }, me: 'yugi', opponent: 'joey', turn: 3 });
  const stopped = r.theirs.st[1].card || r.theirs.st[1];
  assert.match(lockedOut(room(r.mine, r.theirs), stopped) || '', /Sergeant Electro/);
  assert.equal(lockedOut(room(board({ m: [{ ...sergeant, set: true }] }), r.theirs), stopped), null, 'face-down');
  assert.equal(lockedOut(room(board({ graveyard: [sergeant] }), r.theirs), stopped), null, 'gone');
});

test('Cursed Fig stops its 2 Set cards only while it is in the Graveyard', () => {
  const fig = mon('Cursed Fig'), theirs = board({ s: [trap('A'), trap('B')] });
  const r = applyStep({ mine: board({ graveyard: [fig] }), theirs, step: stepsOf('Cursed Fig')[0], picks: [1, 2].map((i) => at(theirs, 'theirs', 'spelltraps', i)), self: { ...fig, card: fig, zone: 'graveyard' }, me: 'yugi', opponent: 'joey', turn: 3 });
  for (const i of [1, 2]) assert.ok(lockedOut(room(board({ graveyard: [fig] }), r.theirs), r.theirs.st[i].card || r.theirs.st[i]), `card ${i}`);
  assert.equal(lockedOut(room(board({ banishedZone: [fig] }), r.theirs), r.theirs.st[1].card || r.theirs.st[1]), null);
});

test('"that card cannot be activated this turn": only that copy, only this turn', () => {
  const a = trap('Twin'), b = trap('Twin', { id: a.id });
  const r = (turn) => room(board(), board({ s: [a, b] }), { turn, locks: [{ kind: 'thatCard', turn: 3, uids: [a.uid], by: 'yugi' }] });
  assert.ok(lockedOut(r(3), a));
  assert.equal(lockedOut(r(3), b), null, 'the other copy');
  assert.equal(lockedOut(r(4), a), null, 'the next turn');
});

test("a monster Summoned by Zenmailfunction can't be Tributed", () => {
  assert.ok(tributeBlock(mon('A', { cannotTribute: true }), 'summon'));
  assert.ok(tributeBlock(mon('A', { cannotTribute: true }), 'cost'));
  assert.equal(tributeBlock(mon('A'), 'summon'), null);
});

test("Jinzo - Returner: destroyed in your End Phase, this turn's or the next", () => {
  const when = (myTurn) => withCount(stepsOf('Jinzo - Returner')[0], board(), [], 0, null, { theirs: board(), turn: 3, myTurn }).endPhaseTurn;
  assert.deepEqual([when(true), when(false)], [undefined, 'next']);
});

test("Tribe-Shocking Virus destroys only monsters with the banished monster's Type", () => {
  const mine = board({ m: [mon('Mine', { race: 'Fiend' })] }), theirs = board({ m: [mon('Fiend', { race: 'Fiend' }), mon('Warrior'), mon('Hidden', { race: 'Fiend', set: true })] });
  const step = withCount(stepsOf('Tribe-Shocking Virus')[1], mine, [{ card: mon('Cost', { race: 'Fiend' }) }], 1, null, { theirs });
  assert.deepEqual(candidates({ step, mine, theirs }).map((o) => o.card.name), ['Mine', 'Fiend']);
});

test('Numbers Overlay Boost attaches to the chosen monster', () => {
  const xyz = (name) => mon(name, { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [] });
  const mine = board({ m: [xyz('Number 1: A'), xyz('Number 2: B')], hand: [mon('H1'), mon('H2')] });
  const step = withCount(stepsOf('Numbers Overlay Boost')[1], mine, [at(mine, 'mine', 'monsters', 2)], 1, null, { theirs: board() });
  const r = applyStep({ mine, theirs: board(), step, picks: mine.hand.map((card, index) => ({ key: `mine:hand:${index}`, side: 'mine', zone: 'hand', index, card })), self: { id: 1, zone: 'spelltraps', index: 1 }, me: 'yugi', opponent: 'joey', turn: 3 });
  const mats = [1, 2].map((i) => ((r.mine.m1[i].card || r.mine.m1[i]).xyzMaterials || []).length);
  assert.deepEqual([mats, r.mine.hand.length], [[0, 2], 0]);
});

// ---- reactions (batch42), through findMoments ----
const { findMoments } = await import('../shared/moments.js');
const { parseActions } = await import('../shared/card-actions.js');
const offered = (before, after) => findMoments(before, after, { me: 'yugi', board: 'hostBoard' }).map((x) => x.card.name);
const setTrap = (name) => trap(name, { user: 'yugi', setTurn: 1, desc: 'x' });
const upSpell = (name, race = 'Continuous', more = {}) => mon(name, { type: 'Spell Card', frameType: 'spell', race, desc: 'x', ...more });
const attack = (by, a, t) => ({ by, attackerId: a.id, attackerIndex: 1, attackerName: a.name, targetId: t ? t.id : null, targetIndex: t ? 1 : null, status: 'declared' });

test('battle damage by your monster: which monster, how much, and by a direct attack', () => {
  const at = (attacker, target, name, damage) => {
    const s = upSpell(name), foe = target ? board({ m: [target] }) : board();
    const before = room(board({ m: [attacker], s: [s] }), foe, { phase: 'battle', pendingAttack: attack('yugi', attacker, target) });
    return findMoments(before, room(before.hostBoard, { ...foe, lifePoints: 8000 - damage }, { phase: 'battle', pendingAttack: null }), { me: 'yugi', board: 'hostBoard' });
  };
  const watt = mon('Watt', { race: 'Thunder' }), warrior = mon('W');
  assert.deepEqual(at(watt, null, 'Wattcine', 700).map((x) => [x.card.name, x.self.damage]), [['Wattcine', 700]]);
  assert.deepEqual([at(warrior, null, 'Wattcine', 700).length, at(watt, null, 'Wattcine', 0).length], [0, 0]);
  assert.equal(at(warrior, mon('T', { user: 'joey' }), "Hard-sellin' Goblin", 300).length, 1);
  const blessing = (target) => { const s = setTrap("Sebek's Blessing"); s.type = 'Spell Card'; s.race = 'Quick-Play'; const foe = target ? board({ m: [target] }) : board(); const b = room(board({ m: [warrior], s: [s] }), foe, { phase: 'battle', pendingAttack: attack('yugi', warrior, target) }); return offered(b, room(b.hostBoard, { ...foe, lifePoints: 7500 }, { phase: 'battle', pendingAttack: null })).length; };
  assert.deepEqual([blessing(null), blessing(mon('T', { user: 'joey' }))], [1, 0]);
});

test('Summons from the Main Deck, and in Attack Position', () => {
  const foe = (more) => mon('New', { user: 'joey', specialSummoned: true, ...more });
  const go = (name, card, s = setTrap(name)) => { const mine = board(/Beetle/.test(name) ? { m: [mon(name, { desc: 'x' })] } : { s: [s] }); return offered(room(mine, board()), room(mine, board({ m: [card] }))).length; };
  assert.deepEqual([go('Mirror of Oaths', foe({ summonedFrom: 'deck' })), go('Mirror of Oaths', foe({ summonedFrom: 'extraDeck' })), go('Mirror of Oaths', foe({ summonedFrom: 'graveyard' }))], [1, 0, 0]);
  const beetle = "Koa'ki Meiru Beetle";
  assert.deepEqual([go(beetle, foe({ attribute: 'DARK' })), go(beetle, foe({ attribute: 'DARK', defensePosition: true })), go(beetle, foe({ attribute: 'FIRE' }))], [1, 0, 0]);
});

test('a battle position that changes', () => {
  const k = mon('Karakuri A'), other = mon('Other');
  const go = (m) => offered(room(board({ m: [m], s: [setTrap('Karakuri Trick House')] }), board()), room(board({ m: [{ ...m, defensePosition: true }], s: [setTrap('Karakuri Trick House')] }), board())).length;
  assert.deepEqual([go(k), go(other)], [1, 0]);
  const cord = upSpell('Morphtronic Cord', 'Equip', { equippedTo: { id: k.id, uid: k.uid } });
  assert.deepEqual(offered(room(board({ m: [k], s: [cord] }), board()), room(board({ m: [{ ...k, defensePosition: true }], s: [cord] }), board())), ['Morphtronic Cord']);
});

test("Anti-Magic Prism answers only the opponent's Quick-Play Spell", () => {
  const prism = setTrap('Anti-Magic Prism'), go = (h, g) => offered(room(board({ s: [prism] }), board()), room(board({ s: [prism, ...h] }), board({ s: g }))).length;
  assert.deepEqual([go([], [upSpell('Q', 'Quick-Play', { user: 'joey' })]), go([], [upSpell('N', 'Normal', { user: 'joey' })]), go([upSpell('Mine', 'Quick-Play')], [])], [1, 0, 0]);
});

// ---- negations ----
const { findActivationResponses, payResponse, followUpEffect } = await import('../shared/activation-responses.js');
const { findSummonResponses } = await import('../shared/summon-responses.js');
const answers = (mine, pending, theirs = board()) => findActivationResponses({ board: mine, duel: { turn: 3, turnPlayer: 'joey', phase: 'battle' }, pending: { by: 'joey', board: 'guestBoard', zone: 'spelltraps', index: 1, name: 'X', id: 'x', at: 1, ...pending }, room: room(mine, theirs, { turnPlayer: 'joey', phase: 'battle' }) });

test('Oh F!sh! shuffles back a banished Fish; Burgeoning Whirlflame sends a Laval from the hand', () => {
  const fish = mon('F', { race: 'Fish' }), mine = board({ s: [setTrap('Oh F!sh!')], banishedZone: [mon('W'), fish] });
  const [o] = answers(mine, { kind: 'monster', zone: 'monsters' });
  const r = payResponse({ option: o, responder: mine, turn: 3 });
  assert.deepEqual([r.banishedZone.map((c) => c.name), r.returning.map((x) => x.card.name)], [['W'], ['F']]);
  assert.equal(answers(board({ s: [setTrap('Oh F!sh!')], banishedZone: [mon('W')] }), { kind: 'monster', zone: 'monsters' }).length, 0);
  const flame = board({ s: [setTrap('Burgeoning Whirlflame')], hand: [mon('X'), mon('Laval A')] });
  const [w] = answers(flame, { kind: 'trap' });
  const p = payResponse({ option: w, responder: flame, turn: 3 });
  assert.deepEqual([p.hand.map((c) => c.name), p.graveyard.map((c) => c.name).sort(), p.returning], [['X'], ['Burgeoning Whirlflame', 'Laval A'], undefined]);
});

test('Do a Barrel Roll Tributes every Mecha Phantom Beast Token', () => {
  const token = () => mon('Mecha Phantom Beast Token', { isToken: true }), mine = board({ m: [token(), mon('Stays'), token()], s: [setTrap('Do a Barrel Roll')] });
  const [o] = answers(mine, { kind: 'spell' });
  const r = payResponse({ option: o, responder: mine, turn: 3 });
  assert.deepEqual([1, 2, 3].map((i) => !!(r.m1[i].card || r.m1[i]).exists), [false, true, false]);
});

test("conditions: Exterio's Fang, Iron Core Luster, Madolche Tea Break, Chow Chow Chan", () => {
  const can = (name, more, pending = { kind: 'spell' }) => answers(board({ s: [setTrap(name)], ...more }), pending).length;
  assert.deepEqual([can("Exterio's Fang", { m: [mon('Naturia A')], hand: [mon('H')] }), can("Exterio's Fang", { hand: [mon('H')] }), can("Exterio's Fang", { m: [mon('Naturia A')] })], [1, 0, 0]);
  assert.deepEqual([can('Iron Core Luster', { hand: [upSpell("Iron Core of Koa'ki Meiru")] }), can('Iron Core Luster', { hand: [mon('H')] })], [1, 0]);
  assert.deepEqual([can('Madolche Tea Break', {}), can('Madolche Tea Break', { graveyard: [mon('G')] })], [1, 0]);
  assert.ok(followUpEffect({ name: 'Madolche Tea Break' }, mon('T')).boardNeeds);
  const chan = (p) => answers(board({ hand: [mon('Chow Chow Chan')] }), { kind: 'trap', ...p }).length;
  assert.deepEqual([chan({ normal: true }), chan({ normal: false })], [1, 0]);
});

test('The Selection needs another monster of the same Type on the field', () => {
  const summoned = mon('New', { user: 'joey', race: 'Fiend' });
  const go = (m) => { const mine = board({ m, s: [setTrap('The Selection')] }), theirs = board({ m: [summoned] }); return findSummonResponses({ board: mine, duel: { turn: 3, turnPlayer: 'joey' }, pending: { by: 'joey', board: 'guestBoard', summons: [{ index: 1, id: summoned.id, uid: summoned.uid, name: 'New', how: 'normal', atk: 1000 }] }, room: room(mine, theirs) }).filter((o) => o.entry).length; };
  assert.deepEqual([go([mon('A', { race: 'Fiend' })]), go([mon('A')]), go([])], [1, 0, 0]);
});

test('Overlay Capture moves nothing under your monster unless materials came off', () => {
  const e = HANDLERS['Overlay Capture'].effects[0];
  assert.deepEqual(e.steps.map((s) => [s.do, !!s.ifDone]), [['stripMaterials', false], ['attach', true]]);
  assert.equal(parseActions(upSpell('Overlay Capture', 'Normal')).effects.length, 1);
});

// ---- batch43 ----
test('Chain Whirlwind and Earthquake Giant see their moments', () => {
  const lost = upSpell('Lost'), wind = setTrap('Chain Whirlwind');
  const go = (more) => offered(room(board({ s: [wind, lost] }), board()), room(board({ s: [wind], graveyard: [{ ...lost, exists: false, ...more }] }), board())).length;
  assert.deepEqual([go({ destroyedTurn: 3 }), go({})], [1, 0]);
  const giant = mon('Earthquake Giant', { desc: 'x' });
  assert.deepEqual(offered(room(board({ m: [giant] }), board()), room(board({ m: [{ ...giant, defensePosition: true }] }), board())), ['Earthquake Giant']);
  assert.deepEqual(offered(room(board({ m: [giant, mon('B')] }), board()), room(board({ m: [giant, mon('B', { defensePosition: true })] }), board())), []);
});

test('First Step Towards Infestation returns only a Tribute Summoned Steelswarm monster', () => {
  const mine = board({ m: [mon('Steelswarm A'), mon('Steelswarm B', { tributeSummoned: true }), mon('C', { tributeSummoned: true })] });
  const got = candidates({ step: withCount(stepsOf('First Step Towards Infestation')[0], mine, [], 0, null, { theirs: board() }), mine, theirs: board() }).map((o) => o.card.name);
  assert.deepEqual(got, ['Steelswarm B']);
});

test('Cyborg Doctor: the same Attribute and Level; Bujinfidel: a different name', () => {
  const gy = [mon('Same', { attribute: 'EARTH', level: 3 }), mon('Level', { attribute: 'EARTH', level: 4 }), mon('Attribute', { attribute: 'FIRE', level: 3 })];
  const mine = board({ graveyard: gy });
  const step = withCount(stepsOf('Cyborg Doctor')[1], mine, [{ card: mon('Tuner', { attribute: 'EARTH', level: 3 }) }], 1, null, { theirs: board() });
  assert.deepEqual(candidates({ step, mine, theirs: board() }).map((o) => o.card.name), ['Same']);
  const b = board({ graveyard: [mon('Bujin A'), mon('Bujin B')] });
  const other = withCount(stepsOf('Bujinfidel')[1], b, [{ card: mon('Bujin A') }], 1, null, { theirs: board() });
  assert.deepEqual(candidates({ step: other, mine: b, theirs: board() }).map((o) => o.card.name), ['Bujin B']);
});

test('Xyz Reversal switches both monsters', () => {
  const xyz = (name, user) => mon(name, { user, type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [] });
  const mine = board({ m: [xyz('Mine', 'yugi')] }), theirs = board({ m: [xyz('Theirs', 'joey')] });
  const step = withCount(stepsOf('Xyz Reversal')[1], mine, [at(mine, 'mine', 'monsters', 1)], 1, null, { theirs });
  const r = applyStep({ mine, theirs, step, picks: [at(theirs, 'theirs', 'monsters', 1)], self: { zone: 'spelltraps', index: 1 }, me: 'yugi', opponent: 'joey', turn: 3 });
  assert.deepEqual([(r.mine.m1[1].card || r.mine.m1[1]).name, (r.theirs.m1[1].card || r.theirs.m1[1]).name], ['Theirs', 'Mine']);
});
