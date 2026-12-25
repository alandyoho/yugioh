import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { applySpecial } from '../src/special-effects.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { parseActions, applyStep, describeStep, needsProblem, withCount } from '../shared/card-actions.js';
import { attackProblems, attacksAllowed } from '../shared/restrictions.js';
import { findActivationResponses, payResponse, linkFor, applyChainRule, unanswerable, ACTIVATION_RESPONSES } from '../shared/activation-responses.js';
import { takesNoDamage } from '../shared/special-flips.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 7000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, id: nextId++, exists: true, user, ...extra });
const card = (name, type, race, desc, user, extra = {}) => ({ name, type, race, desc, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1 } });
const real = (c, user, extra = {}) => ({ ...c, id: nextId++, exists: true, user, ...extra });
const deckOf = (...names) => names.map((n) => mon(n, null));

const CHAOS_SORCERER = {"name":"Chaos Sorcerer","type":"Effect Monster","race":"Spellcaster","attribute":"DARK","level":6,"atk":2300,"def":2000,"desc":"Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by banishing 1 LIGHT and 1 DARK monster from your GY. Once per turn: You can target 1 face-up monster on the field; banish that target. This card cannot attack the turn you activate this effect."};
const GATE_GUARDIAN = {"name":"Gate Guardian","type":"Effect Monster","race":"Warrior","attribute":"DARK","level":11,"atk":3750,"def":3400,"desc":"Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by Tributing 1 \"Sanga of the Thunder\", \"Kazejin\", and \"Suijin\"."};
const DARK_ARMED_DRAGON = {"name":"Dark Armed Dragon","type":"Effect Monster","race":"Dragon","attribute":"DARK","level":7,"atk":2800,"def":1000,"desc":"Cannot be Normal Summoned/Set. Must be Special Summoned (from your hand) by having exactly 3 DARK monsters in your GY. You can banish 1 DARK monster from your GY, then target 1 card on the field; destroy that target."};
const JUDGMENT_DRAGON = {"name":"Judgment Dragon","type":"Effect Monster","race":"Dragon","attribute":"LIGHT","level":8,"atk":3000,"def":2600,"desc":"Cannot be Normal Summoned/Set. Must be Special Summoned (from your hand) by having 4 or more \"Lightsworn\" monsters with different names in your GY. You can pay 1000 LP; destroy all other cards on the field. Once per turn, during your End Phase: Send the top 4 cards of your Deck to the GY."};
const INSTANT_FUSION = {"name":"Instant Fusion","type":"Spell Card","race":"Normal","desc":"Pay 1000 LP; Special Summon 1 Level 5 or lower Fusion Monster from your Extra Deck, but it cannot attack, also it is destroyed during the End Phase. (This is treated as a Fusion Summon.) You can only activate 1 \"Instant Fusion\" per turn."};
const GRAVITY_BIND = {"name":"Gravity Bind","type":"Trap Card","race":"Continuous","desc":"Level 4 or higher monsters cannot attack."};
const SUPER_POLYMERIZATION = {"name":"Super Polymerization","type":"Spell Card","race":"Quick-Play","desc":"Discard 1 card; Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from either field as Fusion Material. Neither player can activate cards or effects in response to this card's activation."};
const BLACK_LUSTER_SOLDIER_ENV = {"name":"Black Luster Soldier - Envoy of the Beginning","type":"Effect Monster","race":"Warrior","attribute":"LIGHT","level":8,"atk":3000,"def":2500,"desc":"Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by banishing 1 LIGHT and 1 DARK monster from your GY. Once per turn, you can activate 1 of these effects.\r\n● Target 1 monster on the field; banish it. This card cannot attack the turn this effect is activated.\r\n● If this attacking card destroys an opponent's monster by battle: It can make a second attack in a row."};
const ELEMENTAL_HERO_STRATOS = {"name":"Elemental HERO Stratos","type":"Effect Monster","race":"Warrior","attribute":"WIND","level":4,"atk":1800,"def":300,"desc":"When this card is Normal or Special Summoned: You can activate 1 of these effects.\r\n● Destroy Spells/Traps on the field, up to the number of \"HERO\" monsters you control, except this card.\r\n● Add 1 \"HERO\" monster from your Deck to your hand."};
const CYBER_TWIN_DRAGON = {"name":"Cyber Twin Dragon","type":"Fusion Monster","race":"Machine","attribute":"LIGHT","level":8,"atk":2800,"def":2100,"desc":"\"Cyber Dragon\" + \"Cyber Dragon\"\r\nA Fusion Summon of this card can only be done with the above Fusion Materials. This card can make a second attack during each Battle Phase."};

// ---- Summon procedures ----
test('Chaos Sorcerer and Gate Guardian: their own Summons are read as costs from the hand', () => {
  const chaos = parseActions(real(CHAOS_SORCERER, 'ann')).effects.find((e) => e.from.includes('hand'));
  assert.deepEqual(chaos.steps.filter((s) => s.cost).map(describeStep), ['Banish 1 LIGHT monster from your graveyard', 'Banish 1 DARK monster from your graveyard']);
  assert.equal(chaos.steps.at(-1).to, 'field');
  const gate = parseActions(real(GATE_GUARDIAN, 'ann')).effects.find((e) => e.from.includes('hand'));
  assert.equal(gate.steps.filter((s) => s.cost).length, 3);
  assert.deepEqual(gate.steps.filter((s) => s.cost).map((s) => s.pick.filter.names[0]), ['Sanga of the Thunder', 'Kazejin', 'Suijin']);
});

test('Dark Armed Dragon needs exactly 3 DARK monsters in the graveyard; Judgment Dragon 4 Lightsworn with different names', () => {
  const dad = parseActions(real(DARK_ARMED_DRAGON, 'ann')).effects.find((e) => e.needs);
  const mine = board();
  mine.graveyard = [mon('D1', 'ann', { attribute: 'DARK' }), mon('D2', 'ann', { attribute: 'DARK' })];
  assert.ok(needsProblem(dad, mine));
  mine.graveyard.push(mon('D3', 'ann', { attribute: 'DARK' }));
  assert.equal(needsProblem(dad, mine), null);
  mine.graveyard.push(mon('D4', 'ann', { attribute: 'DARK' }));
  assert.ok(needsProblem(dad, mine), 'exactly 3');
  const judgment = parseActions(real(JUDGMENT_DRAGON, 'ann')).effects.find((e) => e.needs);
  const ls = board();
  ls.graveyard = ['Lyla, Lightsworn Sorceress', 'Lyla, Lightsworn Sorceress', 'Ryko, Lightsworn Hunter', 'Garoth, Lightsworn Warrior'].map((n) => mon(n, 'ann'));
  assert.ok(needsProblem(judgment, ls), 'only 3 names');
  ls.graveyard.push(mon('Wulf, Lightsworn Beast', 'ann'));
  assert.equal(needsProblem(judgment, ls), null);
});

// ---- quick wins ----
test('Instant Fusion: the Fusion it Summons is destroyed in the End Phase and cannot attack', () => {
  const step = parseActions(real(INSTANT_FUSION, 'ann')).effects[0].steps.find((s) => s.to === 'field');
  assert.equal(step.endPhase, 'destroy');
  assert.equal(step.noAttackThisTurn, true);
});

test('Gravity Bind: Level 4 or higher monsters cannot attack; Level 3 can', () => {
  const mine = board(), theirs = board();
  theirs.st[1] = real(GRAVITY_BIND, 'bob');
  const big = mon('Big', 'ann', { level: 4 });
  const small = mon('Small', 'ann', { level: 3 });
  assert.equal(attackProblems({ attacker: big, attackerIndex: 1, target: null, mine, theirs, turn: 3 }).length, 1);
  assert.equal(attackProblems({ attacker: small, attackerIndex: 1, target: null, mine, theirs, turn: 3 }).length, 0);
  theirs.st[1] = { ...theirs.st[1], set: true };
  assert.equal(attackProblems({ attacker: big, attackerIndex: 1, target: null, mine, theirs, turn: 3 }).length, 0, 'set: not active');
});

test('Super Polymerization cannot be responded to', () => {
  assert.equal(unanswerable(real(SUPER_POLYMERIZATION, 'ann')), true);
  assert.equal(unanswerable(mon('Other', 'ann')), false);
});

test("Black Luster Soldier: banishing stops it attacking that turn; it and Cyber Twin Dragon may attack twice", () => {
  const bls = real(BLACK_LUSTER_SOLDIER_ENV, 'ann');
  const effect = parseActions(bls).effects.find((e) => e.from.includes('monsters'));
  assert.deepEqual(effect.steps.map((s) => s.do), ['move', 'selfNoAttack']);
  const mine = board();
  mine.m1[2] = bls;
  const r = applyStep({ mine, theirs: board(), step: { do: 'selfNoAttack' }, picks: [], me: 'ann', opponent: 'bob', turn: 3, self: { zone: 'monsters', index: 2, id: bls.id } });
  assert.equal(r.mine.m1[2].noAttackTurn, 3);
  assert.equal(attacksAllowed(bls), 2);
  assert.equal(attacksAllowed(bls, { always: true }), 1, 'the bot only counts sure second attacks');
  assert.equal(attacksAllowed(real(CYBER_TWIN_DRAGON, 'ann'), { always: true }), 2);
  assert.equal(attacksAllowed(mon('Plain', 'ann')), 1);
});

test('Elemental HERO Stratos destroys up to the number of HERO monsters you control', () => {
  const effect = parseActions(real(ELEMENTAL_HERO_STRATOS, 'ann')).effects.find((e) => e.steps[0].pick && e.steps[0].pick.countOf);
  const mine = board();
  mine.m1[1] = mon('Elemental HERO Neos', 'ann');
  mine.m1[2] = mon('Elemental HERO Stratos', 'ann');
  mine.m1[3] = mon('Not a hero', 'ann');
  assert.equal(withCount(effect.steps[0], mine).pick.n, 2);
  assert.match(describeStep(effect.steps[0]), /up to the number of "HERO" monsters you control/);
});

// ---- negating responses ----
const pendingSpell = (by = 'ann', board = 'hostBoard') => ({ by, board, kind: 'spell', name: 'Pot of Greed', id: 1, zone: 'spelltraps', index: 1, at: 100, turn: 3 });
test('Dark Paladin negates a Spell for a discard; Herald of Orange Light needs another Fairy in the hand', () => {
  const r = room();
  r.guestBoard.m1[1] = mon('Dark Paladin', 'bob', { type: 'Fusion Monster' });
  assert.equal(findActivationResponses({ board: r.guestBoard, duel: r.duel, pending: pendingSpell(), room: r }).length, 0, 'no card to discard');
  r.guestBoard.hand = [mon('Discard me', 'bob')];
  const [option] = findActivationResponses({ board: r.guestBoard, duel: r.duel, pending: pendingSpell(), room: r });
  assert.equal(option.card.name, 'Dark Paladin');
  const paid = payResponse({ option, responder: r.guestBoard, discard: r.guestBoard.hand[0] });
  assert.equal(paid.hand.length, 0);
  assert.equal(paid.graveyard[0].name, 'Discard me');
  assert.ok(paid.m1[1].card ? paid.m1[1].card.exists : paid.m1[1].exists, 'Dark Paladin stays');

  const h = room();
  h.duel.turnPlayer = 'bob'; // the Herald works in either turn
  const monsterEffect = { by: 'ann', board: 'hostBoard', kind: 'monster', name: 'X', id: 2, zone: 'monsters', index: 1, at: 100, turn: 3 };
  h.guestBoard.hand = [mon('Herald of Orange Light', 'bob', { race: 'Fairy' })];
  assert.equal(findActivationResponses({ board: h.guestBoard, duel: h.duel, pending: monsterEffect, room: h }).length, 0);
  h.guestBoard.hand.push(mon('Another Fairy', 'bob', { race: 'Fairy' }));
  const [herald] = findActivationResponses({ board: h.guestBoard, duel: h.duel, pending: monsterEffect, room: h });
  const after = payResponse({ option: herald, responder: h.guestBoard, discard: h.guestBoard.hand[1] });
  assert.deepEqual(after.graveyard.map((c) => c.name).sort(), ['Another Fairy', 'Herald of Orange Light']);
});

test("Koa'ki Meiru Guardian is Tributed to negate; Naturia Barkion banishes 2 from the graveyard", () => {
  const r = room();
  r.guestBoard.m1[1] = mon("Koa'ki Meiru Guardian", 'bob');
  const monsterEffect = { by: 'ann', board: 'hostBoard', kind: 'monster', name: 'X', id: 2, zone: 'monsters', index: 1, at: 100, turn: 3 };
  const [option] = findActivationResponses({ board: r.guestBoard, duel: r.duel, pending: monsterEffect, room: r });
  const paid = payResponse({ option, responder: r.guestBoard });
  assert.equal(paid.m1[1].card.exists, false);
  assert.equal(paid.graveyard[0].name, "Koa'ki Meiru Guardian");

  const n = room();
  n.guestBoard.m1[1] = mon('Naturia Barkion', 'bob', { type: 'Synchro Monster' });
  const trap = { ...pendingSpell(), kind: 'trap' };
  n.guestBoard.graveyard = [mon('G1', 'bob')];
  assert.equal(findActivationResponses({ board: n.guestBoard, duel: n.duel, pending: trap, room: n }).length, 0);
  n.guestBoard.graveyard.push(mon('G2', 'bob'), mon('G3', 'bob'));
  const [barkion] = findActivationResponses({ board: n.guestBoard, duel: n.duel, pending: trap, room: n });
  const paid2 = payResponse({ option: barkion, responder: n.guestBoard, banish: [n.guestBoard.graveyard[2].id] });
  assert.deepEqual(paid2.banishedZone.map((c) => c.name).sort(), ['G1', 'G3']);
  assert.deepEqual(paid2.graveyard.map((c) => c.name), ['G2']);
});

test('Dark Bribe: the Spell is negated and its player draws 1 from the stored Deck', () => {
  const before = room();
  before.guestBoard.st[2] = card('Dark Bribe', 'Trap Card', 'Counter', 'When your opponent activates a Spell/Trap Card: Your opponent draws 1 card, also negate the Spell/Trap activation, and if you do, destroy it.', 'bob', { set: true, setTurn: 1 });
  before.hostBoard.st[1] = card('Pot of Greed', 'Spell Card', 'Normal', 'Draw 2 cards.', 'ann');
  const opened = structuredClone(before);
  opened.duel.pendingActivation = { ...pendingSpell(), id: before.hostBoard.st[1].id };
  const [option] = findActivationResponses({ board: opened.guestBoard, duel: opened.duel, pending: opened.duel.pendingActivation, room: opened });
  assert.equal(option.card.name, 'Dark Bribe');
  const responded = structuredClone(opened);
  responded.guestBoard = payResponse({ option, responder: opened.guestBoard });
  responded.duel.pendingActivation = linkFor({ option, by: 'bob', board: 'guestBoard', turn: 3, under: opened.duel.pendingActivation });
  const passed = structuredClone(responded);
  passed.duel.pendingActivation = { ...passed.duel.pendingActivation, passed: true };
  const out = applyChainRule(responded, passed);
  assert.equal(out.duel.activationAnswer.negated, true);
  assert.deepEqual(out.hostBoard.returning, [{ draw: 1 }]);
  assert.equal(out.hostBoard.st[1].card.exists, false, 'the Spell is destroyed');
});

test("Naturia Beast's mill and Dark Bribe's draw come from the server; a phone can't queue its own", () => {
  const before = room();
  const next = structuredClone(before);
  next.hostBoard.returning = [{ draw: 5 }];
  const out = applyRoomRules(before, next, { writer: 'ann' });
  assert.equal(out.hostBoard.returning, undefined);
  assert.equal(ACTIVATION_RESPONSES['Naturia Beast'].mill, 2);
});

test('settleReturns draws and mills from the stored Deck', async () => {
  const { settleReturns } = await import('../src/duelDecks.js');
  const r = room();
  r.hostBoard.returning = [{ draw: 1 }, { mill: 2 }];
  const stored = { mainDeck: deckOf('A', 'B', 'C', 'D'), extraDeck: [] };
  let saved = null;
  const out = settleReturns(r, () => stored, (u, s) => { saved = s; });
  assert.deepEqual(out.hostBoard.hand.map((c) => c.name), ['A']);
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), ['B', 'C']);
  assert.equal(out.hostBoard.deckCount, 1);
  assert.deepEqual(saved.mainDeck.map((c) => c.name), ['D']);
  assert.equal(out.hostBoard.returning, undefined);
});

// ---- each player, and the opponent's hand and Deck ----
const decks = () => ({ mine: { mainDeck: deckOf('M1', 'M2', 'M3', 'M4'), extraDeck: [] }, theirs: { mainDeck: deckOf('T1', 'T2', 'T3', 'T4'), extraDeck: [] } });
const special = (r, name, extra = {}, d = decks(), random = () => 0) => {
  const src = r.hostBoard.st[1] && r.hostBoard.st[1].name === name ? r.hostBoard.st[1] : r.hostBoard.m1[1];
  return { out: applySpecial({ room: r, mine: d.mine, theirs: d.theirs, username: 'ann', request: { name, id: src.id, ...extra }, random }), d };
};

test('Dark World Dealings: each draws 1, then each discards the card they chose', () => {
  const r = room();
  r.hostBoard.st[1] = card('Dark World Dealings', 'Spell Card', 'Normal', '', 'ann');
  r.hostBoard.hand = [mon('Mine', 'ann')];
  r.guestBoard.hand = [mon('Theirs', 'bob')];
  const d = decks();
  const first = special(r, 'Dark World Dealings', {}, d).out;
  assert.deepEqual(first.result.hand.map((c) => c.name), ['Mine', 'M1']);
  assert.equal(r.guestBoard.hand.length, 2);
  const theirsId = r.guestBoard.hand[1].id;
  special(r, 'Dark World Dealings', { step: 'discard', mine: [r.hostBoard.hand[0].id], theirs: [theirsId] }, d);
  assert.deepEqual(r.hostBoard.hand.map((c) => c.name), ['M1']);
  assert.deepEqual(r.guestBoard.hand.map((c) => c.name), ['Theirs']);
  assert.deepEqual(r.guestBoard.graveyard.map((c) => c.name), ['T1']);
  assert.equal(r.hostBoard.st[1].card.exists, false, 'the Spell is used up');
  assert.throws(() => special(structuredClone(r), 'Dark World Dealings', { step: 'discard' }, d), /isn't face-up|Draw first/);
});

test('Hand Destruction: each sends 2 (at random without a choice), then draws 2', () => {
  const r = room();
  r.hostBoard.st[1] = card('Hand Destruction', 'Spell Card', 'Quick-Play', '', 'ann');
  r.hostBoard.hand = [mon('A', 'ann'), mon('B', 'ann'), mon('C', 'ann')];
  r.guestBoard.hand = [mon('X', 'bob')];
  special(r, 'Hand Destruction', { mine: [r.hostBoard.hand[2].id, r.hostBoard.hand[0].id] });
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name), ['C', 'A', 'Hand Destruction']);
  assert.deepEqual(r.hostBoard.hand.map((c) => c.name), ['B', 'M1', 'M2']);
  assert.deepEqual(r.guestBoard.graveyard.map((c) => c.name), ['X'], 'only the 1 it had');
  assert.deepEqual(r.guestBoard.hand.map((c) => c.name), ['T1', 'T2']);
});

test('One Day of Peace: both draw, and damage written by the other player is given back', () => {
  const r = room();
  r.hostBoard.st[1] = card('One Day of Peace', 'Spell Card', 'Normal', '', 'ann');
  special(r, 'One Day of Peace');
  assert.equal(r.hostBoard.hand.length, 1);
  assert.equal(r.guestBoard.hand.length, 1);
  assert.ok(takesNoDamage(r.duel, 'ann') && takesNoDamage(r.duel, 'bob'));
  const next = structuredClone(r);
  next.duel.turn = 4; next.duel.turnPlayer = 'bob';
  next.hostBoard.lifePoints = 6000; // bob's attack
  next.guestBoard.lifePoints = 7000; // bob paying a cost
  const out = applyRoomRules(r, next, { writer: 'bob' });
  assert.equal(out.hostBoard.lifePoints, 8000);
  assert.equal(out.guestBoard.lifePoints, 7000);
  const later = structuredClone(r);
  later.duel.turn = 5;
  assert.equal(takesNoDamage(later.duel, 'ann'), false, 'over after the opponent\'s next turn');
  // A phone can't give itself the protection.
  const fake = structuredClone(room());
  const faked = structuredClone(fake);
  faked.duel.noDamage = [{ user: 'bob', until: 99 }];
  assert.equal(applyRoomRules(fake, faked, { writer: 'bob' }).duel.noDamage, undefined);
});

test('Nobleman of Crossout banishes a face-down Flip monster and every copy in both Decks', () => {
  const r = room();
  r.hostBoard.st[1] = card('Nobleman of Crossout', 'Spell Card', 'Normal', '', 'ann');
  r.guestBoard.m1[2] = mon('Morphing Jar', 'bob', { type: 'Flip Effect Monster', set: true });
  const d = decks();
  d.theirs.mainDeck.push(mon('Morphing Jar', null), mon('Morphing Jar', null));
  d.mine.mainDeck.push(mon('Morphing Jar', null));
  special(r, 'Nobleman of Crossout', { choice: { board: 'theirs', index: 2 } }, d);
  assert.equal(r.guestBoard.m1[2].card.exists, false);
  assert.equal(r.guestBoard.banishedZone.length, 3);
  assert.equal(r.hostBoard.banishedZone.length, 1);
  assert.equal(d.theirs.mainDeck.length, 4);
  const face = room();
  face.hostBoard.st[1] = card('Nobleman of Crossout', 'Spell Card', 'Normal', '', 'ann');
  face.guestBoard.m1[2] = mon('Up', 'bob');
  assert.throws(() => special(face, 'Nobleman of Crossout', { choice: { board: 'theirs', index: 2 } }), /face-down/);
});

test("Trishula banishes a random hand card, a field card and a graveyard card, only right after it's Summoned", () => {
  const r = room();
  r.hostBoard.m1[1] = mon('Trishula, Dragon of the Ice Barrier', 'ann', { type: 'Synchro Monster', summonedTurn: 3 });
  r.guestBoard.hand = [mon('H1', 'bob'), mon('H2', 'bob')];
  r.guestBoard.st[3] = card('Mirror Force', 'Trap Card', 'Normal', '', 'bob', { set: true });
  r.guestBoard.graveyard = [mon('G1', 'bob')];
  special(r, 'Trishula, Dragon of the Ice Barrier', { hand: true, field: { row: 'st', index: 3 }, gy: r.guestBoard.graveyard[0].id }, decks(), () => 0.9);
  assert.deepEqual(r.guestBoard.banishedZone.map((c) => c.name), ['H2', 'Mirror Force', 'G1']);
  assert.deepEqual(r.guestBoard.hand.map((c) => c.name), ['H1']);
  const late = room();
  late.hostBoard.m1[1] = mon('Trishula, Dragon of the Ice Barrier', 'ann', { type: 'Synchro Monster', summonedTurn: 1 });
  assert.throws(() => special(late, 'Trishula, Dragon of the Ice Barrier', { hand: true }), /right after/);
});

test('Thestalos discards at random and burns for a monster, but not under One Day of Peace', () => {
  const r = room();
  r.hostBoard.m1[1] = mon('Thestalos the Firestorm Monarch', 'ann', { summonedTurn: 3 });
  r.guestBoard.hand = [mon('Lv7', 'bob', { level: 7 })];
  special(r, 'Thestalos the Firestorm Monarch');
  assert.equal(r.guestBoard.lifePoints, 7300);
  const p = room();
  p.duel.noDamage = [{ user: 'bob', until: 4 }];
  p.hostBoard.m1[1] = mon('Thestalos the Firestorm Monarch', 'ann', { summonedTurn: 3 });
  p.guestBoard.hand = [mon('Lv7', 'bob', { level: 7 })];
  special(p, 'Thestalos the Firestorm Monarch');
  assert.equal(p.guestBoard.lifePoints, 8000);
});

test("Crush Card Virus destroys the 1500+ ATK monsters in their hand and field; Deck Devastation also checks their draws", () => {
  const r = room();
  r.hostBoard.st[1] = card('Crush Card Virus', 'Trap Card', 'Normal', '', 'ann');
  r.hostBoard.m1[2] = mon('Dark weakling', 'ann', { attribute: 'DARK', atk: 500 });
  r.guestBoard.m1[1] = mon('Strong', 'bob', { atk: 2000 });
  r.guestBoard.m1[2] = mon('Weak', 'bob', { atk: 1000 });
  r.guestBoard.hand = [mon('Strong in hand', 'bob', { atk: 1500 }), card('Spell', 'Spell Card', 'Normal', '', 'bob')];
  assert.throws(() => special(structuredClone(r), 'Crush Card Virus', { choice: 12345 }), /Tribute/);
  special(r, 'Crush Card Virus', { choice: r.hostBoard.m1[2].id });
  assert.equal(r.hostBoard.m1[2].card.exists, false);
  assert.equal(r.guestBoard.m1[1].card.exists, false);
  assert.equal(r.guestBoard.m1[2].exists, true);
  assert.deepEqual(r.guestBoard.hand.map((c) => c.name), ['Spell']);
  assert.ok(takesNoDamage(r.duel, 'bob') && !takesNoDamage(r.duel, 'ann'));

  const v = room();
  v.hostBoard.st[1] = card('Deck Devastation Virus', 'Trap Card', 'Normal', '', 'ann');
  v.hostBoard.m1[2] = mon('Dark big', 'ann', { attribute: 'DARK', atk: 2400 });
  special(v, 'Deck Devastation Virus', { choice: v.hostBoard.m1[2].id });
  assert.equal(v.duel.viruses[0].until, 8);
  v.duel.turn = 4; v.duel.turnPlayer = 'bob';
  const stored = { mainDeck: [mon('Small draw', null, { atk: 300 })], extraDeck: [], startedAt: 1 };
  const out = applyDeckRequest({ room: v, stored, username: 'bob', request: { op: 'draw', count: 1, reason: 'extra' } });
  assert.deepEqual(out.room.guestBoard.hand.map((c) => c.name), []);
  assert.deepEqual(out.room.guestBoard.graveyard.map((c) => c.name), ['Small draw']);
});
