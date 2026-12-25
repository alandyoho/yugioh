import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { applySpecial } from '../src/special-effects.js';
import { parseActions, applyStep, describeStep, candidates } from '../shared/card-actions.js';
import { fieldRuleProblems, activeFieldRules } from '../shared/field-rules.js';
import { unionEffects } from '../shared/unions.js';
import { lockProblems } from '../shared/turn-locks.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
let nextId = 9000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, id: nextId++, exists: true, user, ...extra });
const card = (name, type, race, desc, user, extra = {}) => ({ name, type, race, desc, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } });

const RIVALRY = 'Each player can only control 1 Type of monster. Once per turn, during your Standby Phase, pay 500 LP or destroy this card.';
const GOZEN = 'Each player can only control 1 Attribute of monster. Once per turn, during your Standby Phase, pay 500 LP or destroy this card.';
const FRAGRANCE = 'Both players must Set Spell Cards before activating them, and cannot activate them until their next turn after Setting them.';
const SUMMON_LIMIT = 'Neither player can Summon more than two times per turn. (Count all Normal Summons, Flip Summons and Special Summons.)';
const MACRO = 'When this card is activated: You can add 1 "Helios - The Primordial Sun" from your Deck or GY to your hand. While this card is face-up on the field, any card sent to the GY is banished instead.';

test('Rivalry of Warlords: one Type of monster each; a second Type is refused, and extra ones go to the graveyard', () => {
  const r = room();
  r.hostBoard.st[1] = card('Rivalry of Warlords', 'Spell Card', 'Continuous', RIVALRY, 'ann');
  r.hostBoard.m1[1] = mon('Warrior A', 'ann');
  assert.equal(activeFieldRules(r).length, 1);
  const dragon = mon('Dragon B', 'ann', { race: 'Dragon' });
  assert.equal(fieldRuleProblems(r, 'ann', { kind: 'normal', card: dragon }).length, 1);
  assert.equal(fieldRuleProblems(r, 'ann', { kind: 'normal', card: mon('Warrior C', 'ann') }).length, 0);
  // Already on the field when it's activated: the larger group stays.
  const before = room();
  const next = structuredClone(before);
  next.guestBoard.m1[1] = mon('Fiend', 'bob', { race: 'Fiend' });
  next.guestBoard.m1[2] = mon('Dragon 1', 'bob', { race: 'Dragon' });
  next.guestBoard.m1[3] = mon('Dragon 2', 'bob', { race: 'Dragon' });
  next.hostBoard.st[1] = card('Rivalry of Warlords', 'Spell Card', 'Continuous', RIVALRY, 'ann');
  // The player is asked which Type to keep; nothing leaves until they answer.
  const asked = applyRoomRules(before, next);
  assert.deepEqual(asked.duel.keepGroup.guestBoard.options.sort(), ['Dragon', 'Fiend']);
  assert.equal(asked.guestBoard.m1[1].exists, true);
  // They keep the Fiend: the Dragons go.
  const answered = structuredClone(asked);
  answered.duel.keepAnswer = { guestBoard: 'Fiend' };
  const out = applyRoomRules(asked, answered);
  assert.deepEqual(out.guestBoard.graveyard.map((c) => c.name).sort(), ['Dragon 1', 'Dragon 2']);
  assert.equal(out.guestBoard.m1[1].exists, true);
  assert.equal(out.duel.keepGroup.guestBoard, null);
  // No answer for a minute: the larger group stays.
  const late = structuredClone(asked);
  late.duel.keepGroup.guestBoard.at = Date.now() - 61000;
  const auto = applyRoomRules(late, structuredClone(late));
  assert.deepEqual(auto.guestBoard.graveyard.map((c) => c.name), ['Fiend']);
});

test('Summon Limit counts Flip Summons', () => {
  const s0 = room();
  s0.hostBoard.st[1] = card('Summon Limit', 'Trap Card', 'Continuous', SUMMON_LIMIT, 'ann');
  s0.hostBoard.m1[1] = mon('Face-down', 'ann', { set: true, defensePosition: true });
  s0.duel.did = { turn: 3, ann: { summoned: true, specials: [] } };
  const s1 = structuredClone(s0);
  s1.hostBoard.m1[1] = { ...s1.hostBoard.m1[1], set: false, defensePosition: false, flipSummoned: 3 };
  const after = applyRoomRules(s0, s1);
  assert.equal(after.duel.did.ann.flips, 1);
  assert.equal(fieldRuleProblems(after, 'ann', { kind: 'flip', card: mon('Another', 'ann', { set: true }) }).length, 1);
});

test('Armored Cybern equips to "Cyber Dragon" or a Fusion Monster that lists it', () => {
  const cybern = { name: 'Armored Cybern', type: 'Union Effect Monster', desc: 'Once per turn, you can either: Target 1 "Cyber Dragon" you control, or 1 Fusion Monster you control that lists "Cyber Dragon" as Fusion Material; equip this card to that target, OR: Unequip this card and Special Summon it. Once per turn, while equipped to a monster by this effect: You can target 1 face-up monster on the field; the equipped monster loses exactly 1000 ATK (even if this card leaves the field), and if it does, destroy that target.' };
  const u = unionEffects(cybern);
  const f = u.effects[0].steps[0].pick.filter;
  assert.equal(f.nameOrMaterial, 'Cyber Dragon');
  const mine = board();
  mine.m1[1] = mon('Cyber Twin Dragon', 'ann', { type: 'Fusion Monster', desc: '"Cyber Dragon" + "Cyber Dragon"\nThis card can make a second attack.' });
  mine.m1[2] = mon('Cyber Dragon', 'ann');
  mine.m1[3] = mon('Other', 'ann');
  const self = { side: 'mine', zone: 'monsters', index: 4, id: 1, card: { id: 1 } };
  const names = candidates({ mine, theirs: board(), step: u.effects[0].steps[0], self }).map((o) => o.card.name).sort();
  assert.deepEqual(names, ['Cyber Dragon', 'Cyber Twin Dragon']);
});

test('Gozen Match: one Attribute each', () => {
  const r = room();
  r.guestBoard.st[2] = card('Gozen Match', 'Spell Card', 'Continuous', GOZEN, 'bob');
  r.hostBoard.m1[1] = mon('Light One', 'ann');
  assert.equal(fieldRuleProblems(r, 'ann', { kind: 'special', card: mon('Dark One', 'ann', { attribute: 'DARK' }) }).length, 1);
  assert.equal(fieldRuleProblems(r, 'bob', { kind: 'special', card: mon('Dark One', 'bob', { attribute: 'DARK' }) }).length, 0);
});

test('Anti-Spell Fragrance: Spells are Set first and wait a turn; Summon Limit allows two Summons', () => {
  const r = room();
  r.guestBoard.st[1] = card('Anti-Spell Fragrance', 'Trap Card', 'Continuous', FRAGRANCE, 'bob');
  const pot = card('Pot of Greed', 'Spell Card', 'Normal', 'Draw 2 cards.', 'ann');
  assert.equal(fieldRuleProblems(r, 'ann', { kind: 'activate', card: pot, from: 'hand' }).length, 1);
  assert.equal(fieldRuleProblems(r, 'ann', { kind: 'activate', card: { ...pot, setTurn: 3 }, from: 'field' }).length, 1);
  assert.equal(fieldRuleProblems(r, 'ann', { kind: 'activate', card: { ...pot, setTurn: 1 }, from: 'field' }).length, 0);

  const s = room();
  s.hostBoard.st[1] = card('Summon Limit', 'Trap Card', 'Continuous', SUMMON_LIMIT, 'ann');
  s.duel.did = { turn: 3, bob: { summoned: true, specials: ['x'] } };
  assert.ok(lockProblems(s, 'bob', { kind: 'special', card: mon('Third', 'bob') }).length >= 1);
  assert.equal(lockProblems(s, 'ann', { kind: 'special', card: mon('First', 'ann') }).length, 0);
});

test('Macro Cosmos: a card sent to the graveyard is banished instead', () => {
  const before = room();
  before.hostBoard.st[1] = card('Macro Cosmos', 'Trap Card', 'Continuous', MACRO, 'ann');
  const victim = mon('Victim', 'bob');
  before.guestBoard.m1[1] = victim;
  const next = structuredClone(before);
  next.guestBoard.m1[1] = blank();
  next.guestBoard.graveyard = [{ ...victim, exists: false }];
  const out = applyRoomRules(before, next);
  assert.deepEqual([out.guestBoard.graveyard.length, out.guestBoard.banishedZone.map((c) => c.name)], [0, ['Victim']]);
});

test('Union monsters equip themselves once per turn, and are destroyed in the monster\'s place', () => {
  const head = { name: 'Y-Dragon Head', type: 'Union Effect Monster', race: 'Machine', desc: 'Once per turn, you can either: Target 1 "X-Head Cannon" you control; equip this card to that target, OR: Unequip this card and Special Summon it in face-up Attack Position. While equipped by this effect, the equipped monster gains 400 ATK/DEF. (A monster can only be equipped with 1 Union Monster at a time. If the equipped monster would be destroyed, destroy this card instead.)' };
  const u = unionEffects(head);
  assert.ok(u);
  assert.deepEqual(u.effects.map((e) => e.steps[0].do), ['unionEquip', 'unionUnequip']);
  const mine = board();
  const cannon = mon('X-Head Cannon', 'ann', { atk: 1800 });
  const dragon = mon('Y-Dragon Head', 'ann', { ...head, atk: 1500 });
  mine.m1[1] = cannon; mine.m1[2] = dragon;
  const self = { side: 'mine', zone: 'monsters', index: 2, id: dragon.id, card: dragon };
  const r = applyStep({ step: u.effects[0].steps[0], mine, theirs: board(), self, picks: [{ key: 'x', card: cannon, side: 'mine', zone: 'monsters', index: 1 }], me: 'ann', opponent: 'bob', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  const eq = r.mine.st.map((s) => (s && s.card ? s.card : s)).find((c) => c && c.exists);
  assert.deepEqual([eq.name, eq.unionEquip, eq.equippedTo.index], ['Y-Dragon Head', true, 1]);
  assert.equal(r.mine.m1[2].card.exists, false);
});

test('Emergency Teleport\'s monster is banished in the End Phase; Gold Sarcophagus\'s card comes back', () => {
  const teleport = parseActions({ id: 1, name: 'Emergency Teleport', type: 'Spell Card', race: 'Quick-Play', desc: 'Special Summon 1 Level 3 or lower Psychic-Type monster from your hand or Deck, but banish it during the End Phase of this turn.' });
  const step = teleport.effects[0].steps[0];
  assert.equal(step.endPhase, 'banish');
  assert.match(describeStep(step), /banish it during the End Phase/);
  const psychic = mon('Psychic', 'ann', { race: 'Psychic', level: 3, exists: false });
  const r = applyStep({ step, mine: { ...board(), hand: [psychic] }, theirs: board(), picks: [{ key: 'p', card: psychic, side: 'mine', zone: 'hand', index: 0 }], me: 'ann', opponent: 'bob', turn: 3 });
  const placed = r.mine.m1.find((c) => c && c.name === 'Psychic');
  assert.deepEqual(placed.endPhaseGo, { kind: 'banish', turn: 3 });

  const before = room();
  before.hostBoard.m1 = r.mine.m1;
  before.duel.phase = 'main2';
  const next = structuredClone(before);
  next.duel.phase = 'end';
  const out = applyRoomRules(before, next);
  assert.ok(!out.hostBoard.m1.some((c) => c && c.name === 'Psychic' && c.exists));
  assert.deepEqual(out.hostBoard.banishedZone.map((c) => c.name), ['Psychic']);

  const gold = parseActions({ id: 2, name: 'Gold Sarcophagus', type: 'Spell Card', race: 'Normal', desc: 'Banish 1 card from your Deck, face-up. During your second Standby Phase after this card\'s activation, add that card to the hand.' });
  assert.equal(gold.effects[0].steps[0].returnAt, 'secondStandby');
  const g0 = room();
  g0.duel = { turn: 7, turnPlayer: 'ann', phase: 'draw', log: [] };
  g0.hostBoard.banishedZone = [mon('Saved', 'ann', { exists: false, returnsToHand: { turn: 7 } })];
  const g1 = structuredClone(g0);
  g1.duel.phase = 'standby';
  const gOut = applyRoomRules(g0, g1);
  assert.deepEqual([gOut.hostBoard.hand.map((c) => c.name), gOut.hostBoard.banishedZone.length], [['Saved'], 0]);
});

test('Vampire Lord comes back in its owner\'s next Standby Phase after an opponent\'s card effect, not after battle', () => {
  const VL = 'When this card inflicts battle damage to your opponent: Declare 1 card type (Monster, Spell, or Trap); your opponent sends 1 card of that type from their Deck to the GY. During your next Standby Phase after this card in your possession was destroyed and sent to your GY by an opponent\'s card effect: Special Summon this card from the GY.';
  const vamp = mon('Vampire Lord', 'ann', { race: 'Zombie', attribute: 'DARK', level: 5, atk: 2000, desc: VL });
  // Who sent it decides, when the server knows: ann's own effect in bob's turn doesn't count.
  const w0 = room();
  w0.duel.turnPlayer = 'bob';
  w0.hostBoard.m1[1] = vamp;
  const w1 = structuredClone(w0);
  w1.hostBoard.m1[1] = blank();
  w1.hostBoard.graveyard = [{ ...vamp, exists: false }];
  const self = applyRoomRules(w0, w1, { writer: 'ann' });
  assert.equal(self.hostBoard.graveyard[0].wentToGrave.by, 'ann');
  const x0 = structuredClone(self);
  x0.duel = { ...x0.duel, turn: 4, turnPlayer: 'ann', phase: 'standby' };
  assert.equal(applyRoomRules(self, x0).hostBoard.graveyard.length, 1);
  const s0 = room();
  s0.duel.turnPlayer = 'bob';
  s0.hostBoard.m1[1] = vamp;
  const s1 = structuredClone(s0);
  s1.hostBoard.m1[1] = blank();
  s1.hostBoard.graveyard = [{ ...vamp, exists: false }];
  const stamped = applyRoomRules(s0, s1);
  assert.deepEqual(stamped.hostBoard.graveyard[0].wentToGrave, { turn: 3, battle: false, turnPlayer: 'bob' });
  const t0 = structuredClone(stamped);
  t0.duel = { ...t0.duel, turn: 4, turnPlayer: 'ann', phase: 'draw' };
  const t1 = structuredClone(t0);
  t1.duel.phase = 'standby';
  const back = applyRoomRules(t0, t1);
  assert.equal(back.hostBoard.graveyard.length, 0);
  assert.ok(back.hostBoard.m1.some((c) => c && c.name === 'Vampire Lord' && c.exists && c.specialSummoned));

  // Destroyed in its own turn: it stays in the graveyard.
  const u0 = room();
  u0.hostBoard.m1[1] = vamp;
  const u1 = structuredClone(u0);
  u1.hostBoard.m1[1] = blank();
  u1.hostBoard.graveyard = [{ ...vamp, exists: false }];
  const own = applyRoomRules(u0, u1);
  const v0 = structuredClone(own);
  v0.duel = { ...v0.duel, turn: 5, turnPlayer: 'ann', phase: 'standby' };
  assert.equal(applyRoomRules(own, v0).hostBoard.graveyard.length, 1);
});

test('Pot of Duality, Card Destruction, Allure of Darkness, Monster Gate, Reasoning and Prisma on the Decks', () => {
  const deckOf = (n, u) => Array.from({ length: n }, (_, i) => mon(`${u}${i}`, u, { level: i + 1 }));
  const withSpell = (name, race = 'Normal') => {
    const r = room();
    const sp = card(name, 'Spell Card', race, '', 'ann');
    r.hostBoard.st[1] = sp;
    return { r, sp };
  };
  // Pot of Duality: the top 3 first, then the choice; the spell goes to the graveyard.
  {
    const { r, sp } = withSpell('Pot of Duality');
    const mine = { mainDeck: deckOf(6, 'a'), extraDeck: [] };
    const first = applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Pot of Duality', id: sp.id } });
    assert.equal(first.result.top.length, 3);
    applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Pot of Duality', id: sp.id, choice: first.result.top[1].id }, random: () => 0.5 });
    assert.deepEqual([r.hostBoard.hand.map((c) => c.name), mine.mainDeck.length], [['a1'], 5]);
    assert.ok(r.hostBoard.graveyard.some((c) => c.name === 'Pot of Duality'));
  }
  // Card Destruction.
  {
    const { r, sp } = withSpell('Card Destruction');
    r.hostBoard.hand = [mon('h1', 'ann'), mon('h2', 'ann')];
    r.guestBoard.hand = [mon('g1', 'bob')];
    const mine = { mainDeck: deckOf(5, 'a'), extraDeck: [] }, theirs = { mainDeck: deckOf(5, 'b'), extraDeck: [] };
    applySpecial({ room: r, mine, theirs, username: 'ann', request: { name: 'Card Destruction', id: sp.id } });
    assert.deepEqual([r.hostBoard.hand.length, r.guestBoard.hand.length, r.guestBoard.graveyard.length], [2, 1, 1]);
  }
  // Allure of Darkness: draw, then banish a DARK monster.
  {
    const { r, sp } = withSpell('Allure of Darkness');
    const dark = mon('Dark', 'ann', { attribute: 'DARK' });
    const mine = { mainDeck: [dark, mon('Light', 'ann')], extraDeck: [] };
    const a = applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Allure of Darkness', id: sp.id } });
    assert.deepEqual(a.result.options.map((c) => c.name), ['Dark']);
    applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Allure of Darkness', id: sp.id, step: 'banish', choice: dark.id } });
    assert.deepEqual([r.hostBoard.hand.map((c) => c.name), r.hostBoard.banishedZone.map((c) => c.name)], [['Light'], ['Dark']]);
  }
  // Monster Gate: Tribute, then excavate past a Spell and a Fusion Monster.
  {
    const { r, sp } = withSpell('Monster Gate');
    const fodder = mon('Fodder', 'ann');
    r.hostBoard.m1[2] = fodder;
    const mine = { mainDeck: [card('Pot', 'Spell Card', 'Normal', '', 'ann'), mon('Fusion', 'ann', { type: 'Fusion Monster' }), mon('Found', 'ann'), mon('Under', 'ann')], extraDeck: [] };
    applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Monster Gate', id: sp.id, choice: fodder.id } });
    assert.ok(r.hostBoard.m1.some((c) => c && c.name === 'Found' && c.exists));
    assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name).sort(), ['Fodder', 'Fusion', 'Monster Gate', 'Pot']);
    assert.deepEqual(mine.mainDeck.map((c) => c.name), ['Under']);
  }
  // Reasoning: the declared Level sends them all; another Level summons.
  for (const [declared, summoned] of [[4, false], [5, true]]) {
    const { r, sp } = withSpell('Reasoning');
    const mine = { mainDeck: [card('Trap', 'Trap Card', 'Normal', '', 'ann'), mon('Four', 'ann', { level: 4 })], extraDeck: [] };
    applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Reasoning', id: sp.id, level: declared } });
    assert.equal(r.hostBoard.m1.some((c) => c && c.name === 'Four' && c.exists), summoned);
  }
  // Prisma: reveal a Fusion, send a named material from the Deck, take its name.
  {
    const r = room();
    const prisma = mon('Elemental HERO Prisma', 'ann', { level: 4, atk: 1700 });
    r.hostBoard.m1[1] = prisma;
    const neos = mon('Elemental HERO Neos', 'ann', { level: 7 });
    const fusion = mon('Elemental HERO Air Neos', 'ann', { type: 'Fusion Monster', desc: '"Elemental HERO Neos" + "Neo-Spacian Air Hummingbird"\nMust first be Special Summoned...' });
    const mine = { mainDeck: [neos], extraDeck: [fusion] };
    applySpecial({ room: r, mine, theirs: { mainDeck: [], extraDeck: [] }, username: 'ann', request: { name: 'Elemental HERO Prisma', id: prisma.id, fusionId: fusion.id, choice: 'Elemental HERO Neos' } });
    assert.deepEqual([r.hostBoard.m1[1].nameAs, r.hostBoard.graveyard.map((c) => c.name)], ['Elemental HERO Neos', ['Elemental HERO Neos']]);
    // The End Phase takes the name away.
    const e0 = structuredClone(r);
    e0.duel.phase = 'main2';
    const e1 = structuredClone(e0);
    e1.duel.phase = 'end';
    assert.equal(applyRoomRules(e0, e1).hostBoard.m1[1].nameAs, undefined);
  }
});
