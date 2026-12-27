import test from 'node:test';
import assert from 'node:assert/strict';
import { lastingRulesOf, applyLastingRules, attackCosts, attackCostProblem, lastingPositionProblem, lastingProtection } from '../shared/lasting-rules.js';
import { attackProblems, applyRestrictions, canBeTargeted, effectProof } from '../shared/restrictions.js';
import { lockProblems, effectActions } from '../shared/turn-locks.js';
import { parseActions } from '../shared/card-actions.js';
import { applySummonTurnRule } from '../src/rules.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1 } });
let nextId = 9700;
const spell = (name, desc, race = 'Continuous') => ({ id: nextId++, name, type: 'Spell Card', race, desc, exists: true, set: false, user: 'ann' });
const trapCard = (name, desc, race = 'Continuous') => ({ id: nextId++, name, type: 'Trap Card', race, desc, exists: true, set: false, user: 'ann' });
const mon = (name, extra = {}) => ({ id: nextId++, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: '', exists: true, set: false, user: 'ann', ...extra });
const put = (b, row, i, card) => { b[row][i] = { card }; return card; };

const LEVEL_LIMIT = 'Change all face-up Level 4 or higher monsters to Defense Position.';
const JAR = 'Change all face-up Dragon-Type monsters on the field to Defense Position, also they cannot change their battle positions.';
const INSECT = 'Insect-Type monsters your opponent controls cannot declare an attack.';
const SOUL_DRAIN = 'Activate by paying 1000 LP. Monsters that are banished, as well as monsters in the GY, cannot activate their effects.';
const NECRO = 'All "Gravekeeper\'s" monsters gain 500 ATK and DEF. Cards in the Graveyard cannot be banished. Negate any card effect that would move a card in the Graveyard to a different place. Negate any card effect that changes Types or Attributes in the Graveyard.';
const MOUND = 'Level 10 or higher monsters on the field cannot be targeted or destroyed by card effects.';
const RAGE = 'Dragon-Type monsters you control inflict piercing Battle Damage when they attack a Defense Position monster.';
const TOLL = 'Each player must pay 500 Life Points to declare an attack.';
const SERVANT = 'Your opponent must send 1 card from the top of their Deck to the Graveyard to declare an attack.';
const SKULL = 'Each time a card(s) is sent to the Graveyard, inflict 300 damage to its owner for each card sent.';
const ABSORB = 'If a card(s) is banished: Gain 500 LP for each.';

test('reading lasting rules from their text', () => {
  const kinds = (c) => lastingRulesOf(c).map((r) => r.kind);
  assert.deepEqual(kinds(spell('Level Limit - Area B', LEVEL_LIMIT)), ['position']);
  const jar = lastingRulesOf(trapCard('Dragon Capture Jar', JAR))[0];
  assert.deepEqual([jar.pos, jar.locked, jar.filter.race, jar.who], ['defense', true, 'Dragon', 'both']);
  assert.deepEqual(lastingRulesOf(trapCard('Insect Barrier', INSECT)).map((r) => [r.kind, r.who, r.filter.race]), [['noAttack', 'opponent', 'Insect']]);
  assert.deepEqual(lastingRulesOf(trapCard('Soul Drain', SOUL_DRAIN)).map((r) => [r.kind, r.zone]), [['noEffects', 'grave']]);
  assert.deepEqual(kinds(spell('Necrovalley', NECRO, 'Field')), ['gyLock']);
  assert.deepEqual(lastingRulesOf(spell('Mound of the Bound Creator', MOUND, 'Field')).map((r) => [r.untargetable, r.noEffectDestroy, r.filter.levelMin]), [[true, true, 10]]);
  assert.deepEqual(kinds(spell("Dragon's Rage", RAGE)), ['piercing']);
  assert.deepEqual(kinds(spell('The Dark Door', 'Only 1 monster can attack during each Battle Phase.')), ['oneAttack']);
  assert.deepEqual(kinds(spell('Deck Lockdown', 'Neither player can add cards from the Deck to their hand except by drawing them. Monsters cannot be Special Summoned from the Main Deck.')), ['noSearch', 'noDeckSpecial']);
  assert.deepEqual(kinds(trapCard('Skull Invitation', SKULL)), ['gyDamage']);
  assert.deepEqual(kinds(trapCard('Soul Absorption', ABSORB)), ['banishGain']);
  // A Normal Trap's "Change all ..." happens once, as it resolves.
  assert.deepEqual(kinds(trapCard('No Entry!!', 'Change all Attack Position monsters to Defense Position.', 'Normal')), []);
});

test('Level Limit - Area B: Level 4 or higher monsters go to Defense Position; Xyz Monsters have no Level', () => {
  const r = room();
  put(r.hostBoard, 'st', 1, spell('Level Limit - Area B', LEVEL_LIMIT));
  const big = put(r.guestBoard, 'm1', 1, mon('Big', { level: 6, user: 'bob' }));
  put(r.guestBoard, 'm1', 2, mon('Small', { level: 3, user: 'bob' }));
  put(r.guestBoard, 'm1', 3, mon('Rank', { level: 4, type: 'XYZ Monster', user: 'bob' }));
  const out = applyLastingRules(r, r);
  assert.equal(out.guestBoard.m1[1].card.defensePosition, true);
  assert.equal(!!out.guestBoard.m1[2].card.defensePosition, false);
  assert.equal(!!out.guestBoard.m1[3].card.defensePosition, false);
  assert.match(out.duel.log.at(-1).text, /Level Limit - Area B changed Big to Defense Position/);
  // Changing it back is a problem; so is changing a Dragon under Dragon Capture Jar.
  assert.match(lastingPositionProblem({ ...big, defensePosition: true }, [r.guestBoard, r.hostBoard]), /keeps/);
  put(r.hostBoard, 'st', 2, trapCard('Dragon Capture Jar', JAR));
  assert.match(lastingPositionProblem(mon('Wyvern', { race: 'Dragon', level: 3, defensePosition: true }), [r.guestBoard, r.hostBoard]), /can't change their battle positions/);
});

test('Insect Barrier, The Dark Door and Vengeful Bog Spirit stop attacks', () => {
  const r = room();
  put(r.hostBoard, 'st', 1, trapCard('Insect Barrier', INSECT));
  const bug = put(r.guestBoard, 'm1', 1, mon('Bug', { race: 'Insect', user: 'bob' }));
  const mine = put(r.hostBoard, 'm1', 1, mon('My Bug', { race: 'Insect' }));
  assert.match(attackProblems({ attacker: bug, attackerIndex: 1, target: null, mine: r.guestBoard, theirs: r.hostBoard, turn: 3 }).join(' '), /Insect Barrier/);
  assert.deepEqual(attackProblems({ attacker: mine, attackerIndex: 1, target: null, mine: r.hostBoard, theirs: r.guestBoard, turn: 3 }), []);
  put(r.hostBoard, 'st', 2, spell('The Dark Door', 'Only 1 monster can attack during each Battle Phase.'));
  assert.match(attackProblems({ attacker: mine, attackerIndex: 1, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, attacks: [2] } }).join(' '), /only 1 monster/);
  put(r.hostBoard, 'st', 3, spell('Vengeful Bog Spirit', 'Monsters cannot attack the turn they are Summoned.'));
  assert.match(attackProblems({ attacker: { ...mine, summonedTurn: 3 }, attackerIndex: 1, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: { turn: 3, attacks: [] } }).join(' '), /turn they're Summoned/);
});

test('Toll costs both players 500 LP to attack; Gravekeeper\'s Servant only its opponent a card', () => {
  const r = room();
  put(r.hostBoard, 'st', 1, spell('Toll', TOLL));
  put(r.hostBoard, 'st', 2, spell("Gravekeeper's Servant", SERVANT));
  assert.deepEqual(attackCosts({ mine: r.hostBoard, theirs: r.guestBoard }), [{ lp: 500, source: 'Toll' }]);
  assert.deepEqual(attackCosts({ mine: r.guestBoard, theirs: r.hostBoard }), [{ lp: 500, source: 'Toll' }, { mill: 1, source: "Gravekeeper's Servant" }]);
  assert.match(attackCostProblem([{ lp: 500, source: 'Toll' }], { lifePoints: 400 }), /at least 500 LP/);
  assert.equal(attackCostProblem([{ lp: 500, source: 'Toll' }], { lifePoints: 500 }), null);
  assert.match(attackCostProblem([{ mill: 1, source: 'S' }], { lifePoints: 8000, deckCount: 0 }), /card in your Deck/);
});

test('Soul Drain stops graveyard monster effects; Necrovalley stops effects that move graveyard cards; Deck Lockdown stops searches', () => {
  const r = room();
  put(r.hostBoard, 'st', 1, trapCard('Soul Drain', SOUL_DRAIN));
  const zombie = { ...mon('Plaguespreader Zombie', { type: 'Tuner Monster', exists: false }), desc: 'If this card is in your GY: You can place 1 card from your hand on the top of your Deck; Special Summon this card, but banish it when it leaves the field. You can only use this effect of "Plaguespreader Zombie" once per Duel.' };
  const effect = parseActions(zombie).effects[0];
  assert.match(lockProblems(r, 'ann', { kind: 'activate', card: zombie, effect }).join(' '), /Soul Drain/);
  // On the field a monster's effect is fine.
  assert.deepEqual(lockProblems(r, 'ann', { kind: 'activate', card: mon('Fielded'), zone: 'monsters' }).filter((p) => /Soul Drain/.test(p)), []);
  const r2 = room();
  put(r2.guestBoard, 'st', 6, spell('Necrovalley', NECRO, 'Field'));
  const reborn = { ...spell('Monster Reborn', 'Target 1 monster in either GY; Special Summon it.', 'Normal') };
  const kinds = effectActions(parseActions(reborn).effects[0]);
  assert.ok(kinds.includes('fromGrave'));
  assert.match(kinds.flatMap((kind) => lockProblems(r2, 'ann', { kind })).join(' '), /Necrovalley/);
  const r3 = room();
  put(r3.guestBoard, 'st', 1, spell('Deck Lockdown', 'Neither player can add cards from the Deck to their hand except by drawing them.'));
  assert.match(lockProblems(r3, 'ann', { kind: 'search' }).join(' '), /Deck Lockdown/);
});

test('Mound of the Bound Creator: Level 10 monsters can\'t be targeted or destroyed by effects; Dragon\'s Rage gives piercing', () => {
  const r = room();
  put(r.hostBoard, 'st', 6, spell('Mound of the Bound Creator', MOUND, 'Field'));
  const god = put(r.guestBoard, 'm1', 1, mon('God', { level: 10, user: 'bob' }));
  assert.equal(canBeTargeted(god, { byOwner: false, board: r.guestBoard, other: r.hostBoard }), false);
  assert.equal(effectProof(god, { boards: [r.guestBoard, r.hostBoard], opponent: true }), true);
  assert.equal(canBeTargeted(mon('Small', { level: 4 }), { byOwner: false, board: r.guestBoard, other: r.hostBoard }), true);
  assert.deepEqual(lastingProtection(mon('Small', { level: 4 }), [r.guestBoard, r.hostBoard]), { untargetable: null, noEffectDestroy: null, noBattleDestroy: null });

  const b = room();
  put(b.hostBoard, 'st', 1, spell("Dragon's Rage", RAGE));
  const dragon = put(b.hostBoard, 'm1', 1, mon('Dragon', { race: 'Dragon', atk: 2500 }));
  const wall = put(b.guestBoard, 'm1', 1, mon('Wall', { def: 1000, defensePosition: true, user: 'bob' }));
  const result = applyRestrictions({ damageToDefender: 0, damageToAttacker: 0, defending: true, targetDestroyed: true, notes: [] }, dragon, wall, { attackerBoard: b.hostBoard, defenderBoard: b.guestBoard, turn: 3 });
  assert.ok(result.notes.some((n) => /piercing/.test(n)));
});

test('Skull Invitation costs owners LP for cards sent to the graveyard; Soul Absorption gains LP for banished cards', () => {
  const before = room();
  put(before.hostBoard, 'st', 1, trapCard('Skull Invitation', SKULL));
  put(before.hostBoard, 'st', 2, trapCard('Soul Absorption', ABSORB));
  const after = structuredClone(before);
  after.guestBoard.graveyard = [mon('A', { exists: false }), mon('B', { exists: false })];
  after.guestBoard.banishedZone = [mon('C', { exists: false })];
  const out = applyLastingRules(before, after);
  assert.equal(out.guestBoard.lifePoints, 8000 - 600);
  assert.equal(out.hostBoard.lifePoints, 8000 + 500);
  // Sent along with them, Skull Invitation doesn't count.
  const gone = structuredClone(before);
  gone.hostBoard.st[1] = blank();
  gone.hostBoard.graveyard = [{ ...before.hostBoard.st[1].card, exists: false }];
  assert.equal(applyLastingRules(before, gone).hostBoard.lifePoints, 8000);
});

test('a Level 5 monster Normal Summoned while a monster leaves the field is Tribute Summoned', () => {
  const before = room();
  const tribute = put(before.hostBoard, 'm1', 1, mon('Tribute'));
  const boss = mon('Boss', { level: 6, exists: false });
  before.hostBoard.hand = [boss];
  const after = structuredClone(before);
  after.hostBoard.m1[1] = blank();
  after.hostBoard.graveyard = [{ ...tribute, exists: false }];
  after.hostBoard.hand = [];
  after.hostBoard.m1[2] = { card: { ...boss, exists: true } };
  const slot = applySummonTurnRule(before, after).hostBoard.m1[2];
  assert.equal((slot.card || slot).tributeSummoned, true);
});
