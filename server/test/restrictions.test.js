import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockProblems } from '../shared/turn-locks.js';
import { restrictionsOf, attackProblems, applyRestrictions, phaseProblem, summonProblems, locksFromUsing, canBeTargeted } from '../shared/restrictions.js';
import { applySummonTurnRule } from '../src/rules.js';
import { parseActions } from '../shared/card-actions.js';

const card = (name, desc, extra = {}) => ({ id: name.length * 7, name, desc, type: 'Effect Monster', atk: 1000, def: 1000, exists: true, ...extra });
const marshmallon = card('Marshmallon', 'FLIP: Inflict 1000 damage to the opponent who flipped this card face-up. This card cannot be destroyed by battle.', { atk: 300, def: 500 });
const spear = card('Spear Dragon', 'If this card attacks a Defense Position monster, inflict piercing battle damage. If this card attacks, it is changed to Defense Position at the end of the Battle Phase.', { atk: 1900, def: 0 });
const obelisk = card('Obelisk the Tormentor', 'Requires 3 Tributes to Normal Summon (cannot be Normal Set). This card\'s Normal Summon cannot be negated. Neither player can target this card with card effects. You can Tribute 2 monsters; destroy all monsters your opponent controls. This card cannot declare an attack the turn this effect is activated.', { atk: 4000, def: 4000 });
const toon = card('Toon Mermaid', 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand), while you control "Toon World". Cannot attack the turn it is Special Summoned.');
const vanity = card("Vanity's Fiend", 'Cannot be Special Summoned. Neither player can Special Summon monsters.');
const soul = { id: 9, name: 'Soul Charge', type: 'Spell Card', desc: 'Target any number of monsters in your GY; Special Summon them, and if you do, you lose 1000 LP for each monster Special Summoned by this effect. You cannot conduct your Battle Phase the turn you activate this card. You can only activate 1 "Soul Charge" per turn.' };
const commander = card('Archfiend Commander', 'Cannot be Normal Summoned/Set.', {});
const board = (...m) => ({ m1: [null, ...m, ...Array(5 - m.length).fill({ exists: false })], st: [] });

test('reads restrictions from card text', () => {
  assert.deepEqual(restrictionsOf(marshmallon), { indestructibleByBattle: true });
  assert.equal(restrictionsOf(spear).piercing, true);
  assert.deepEqual(restrictionsOf(obelisk), { cannotNormalSet: true, untargetable: 'both', cannotAttackAfterEffect: true });
  assert.equal(restrictionsOf(toon).cannotNormalSummon, true);
  assert.match(restrictionsOf(toon).summonedBy, /Toon World/);
  assert.equal(restrictionsOf(toon).cannotAttackTurnSummoned, true);
  assert.deepEqual(restrictionsOf(soul), { locksWhenUsed: ['noBattlePhase'] });
  // Depends on the board: left to the player.
  assert.deepEqual(restrictionsOf(card('Gem-Knight', 'While you control a Token, this card cannot be destroyed by battle or card effects.')), {});
});

test('battle results follow the monsters\' text', () => {
  const plain = { direct: false, flip: false, defending: true, attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };
  const r = applyRestrictions(plain, spear, { ...marshmallon, defensePosition: true });
  assert.equal(r.targetDestroyed, false);
  assert.equal(r.damageToDefender, 1400);
  assert.equal(r.notes.length, 2);
});

test('attack problems', () => {
  const summoned = { ...toon, summonedTurn: 3 };
  assert.deepEqual(attackProblems({ attacker: summoned, attackerIndex: 1, target: null, mine: board(summoned), theirs: board(), turn: 3 }), ["Toon Mermaid can't attack the turn it's Summoned."]);
  assert.deepEqual(attackProblems({ attacker: summoned, attackerIndex: 1, target: null, mine: board(summoned), theirs: board(), turn: 4 }), []);
  assert.equal(attackProblems({ attacker: { ...spear, noAttackTurn: 2 }, attackerIndex: 1, target: null, mine: board(spear), theirs: board(), turn: 2 }).length, 1);
});

test('locks from Soul Charge stop the Battle Phase that turn only', () => {
  const locks = locksFromUsing(soul, { by: 'yugi', turn: 5 });
  assert.match(phaseProblem('battle', { turn: 5, locks }, 'yugi'), /Soul Charge/);
  assert.equal(phaseProblem('battle', { turn: 6, locks }, 'yugi'), null);
  assert.equal(phaseProblem('battle', { turn: 5, locks }, 'kaiba'), null);
  assert.equal(phaseProblem('main2', { turn: 5, locks }, 'yugi'), null);
});

test('summon problems', () => {
  assert.equal(summonProblems(toon, { how: 'normal' }).length, 1);
  assert.equal(summonProblems(toon, { how: 'special', from: 'hand' }).length, 0);
  assert.equal(summonProblems(obelisk, { how: 'set' }).length, 1);
  assert.equal(summonProblems(obelisk, { how: 'normal' }).length, 0);
  assert.match(summonProblems(spear, { how: 'special', from: 'graveyard', boards: [board(vanity)] })[0], /Vanity's Fiend/);
  assert.equal(summonProblems(spear, { how: 'special', from: 'graveyard', boards: [board({ ...vanity, set: true })] }).length, 0);
  assert.equal(summonProblems(commander, { how: 'set' }).length, 1);
});

test('targeting', () => {
  assert.equal(canBeTargeted(obelisk, { byOwner: true }), false);
  assert.equal(canBeTargeted(spear, { byOwner: false }), true);
});

test('the server records the turn a monster is Summoned', () => {
  const before = { duel: { turn: 4 }, hostBoard: { m1: [null, { card: { exists: false } }, { ...spear }] }, guestBoard: { m1: [] } };
  const next = { duel: { turn: 4 }, hostBoard: { m1: [null, { ...toon }, { ...spear }, { ...marshmallon, set: true }] }, guestBoard: { m1: [] } };
  const out = applySummonTurnRule(before, next);
  assert.equal(out.hostBoard.m1[1].summonedTurn, 4);
  assert.equal(out.hostBoard.m1[2].summonedTurn, undefined, 'already there');
  assert.equal(out.hostBoard.m1[3].summonedTurn, undefined, 'Set, not Summoned');
});

test('"It cannot attack this turn" marks the summon step', () => {
  const c = { id: 1, name: 'Test', type: 'Spell Card', desc: 'Special Summon 1 monster from your GY. It cannot attack this turn.' };
  const steps = parseActions(c).steps;
  assert.ok(steps.some((s) => s.noAttackThisTurn), JSON.stringify(steps));
});

test('effects that target skip cards that can\'t be targeted', async () => {
  const { candidates } = await import('../shared/card-actions.js');
  const { describeRestrictions, restrictionLabels } = await import('../shared/restrictions.js');
  const shy = card('Shy Monster', 'Your opponent cannot target this card with card effects.');
  const mine = board(shy), theirs = board(obelisk, spear);
  const target = { do: 'move', pick: { from: ['monsters'], side: 'both', filter: {}, n: 1, target: true }, to: 'graveyard' };
  const names = (step) => candidates({ mine, theirs, step }).map((o) => o.card.name).sort();
  assert.deepEqual(names(target), ['Shy Monster', 'Spear Dragon'], 'Obelisk out; my own Shy Monster still in');
  assert.deepEqual(names({ ...target, pick: { ...target.pick, target: false } }), ['Obelisk the Tormentor', 'Shy Monster', 'Spear Dragon'], 'not targeting: all');
  const facedown = board({ ...obelisk, set: true });
  assert.equal(candidates({ mine: board(), theirs: facedown, step: target }).length, 1, 'face-down: its text doesn\'t apply');
  assert.ok(describeRestrictions(obelisk).includes("Card effects can't target it."));
  assert.deepEqual(restrictionLabels({ ...toon, summonedTurn: 2 }, 2), ["Can't attack"]);
  assert.deepEqual(restrictionLabels(marshmallon, 2), ['Battle-proof']);
  assert.deepEqual(restrictionLabels(obelisk, 2), ['No target']);
});

test('restrictions that depend on the board', async () => {
  const { inPlay, describeRestrictions, restrictionLabels } = await import('../shared/restrictions.js');
  const dracossa = card('Mecha Phantom Beast Dracossack', 'While you control a Token, this card cannot be destroyed by battle or card effects.', { atk: 2600, def: 2200 });
  const token = { id: 31533706, name: 'Mecha Phantom Beast Token', type: 'Token', desc: '', atk: 0, def: 0, exists: true };
  assert.equal(inPlay(dracossa, { own: board(dracossa), other: board() }).indestructibleByBattle, undefined);
  assert.equal(inPlay(dracossa, { own: board(dracossa, token), other: board() }).indestructibleByBattle, true);
  const plain = { direct: false, flip: false, defending: false, attackerDestroyed: false, targetDestroyed: true, damageToDefender: 400, damageToAttacker: 0 };
  const attacker = card('Big One', '', { atk: 3000 });
  assert.equal(applyRestrictions(plain, attacker, dracossa).targetDestroyed, true, 'no boards: only unconditional');
  assert.equal(applyRestrictions(plain, attacker, dracossa, { attackerBoard: board(attacker), defenderBoard: board(dracossa, token), turn: 1 }).targetDestroyed, false);
  assert.deepEqual(restrictionLabels(dracossa, 1, { own: board(dracossa, token), other: board() }), ['Battle-proof']);
  assert.deepEqual(restrictionLabels(dracossa, 1, { own: board(dracossa), other: board() }), []);
  assert.match(describeRestrictions(dracossa, 1, { own: board(dracossa), other: board() })[0], /while you control a Token \(doesn't apply now\)/);

  // Ghostrick: Normal Summon only with another Ghostrick; it can still be Set.
  const jiangshi = card('Ghostrick Jiangshi', 'Cannot be Normal Summoned, unless you control a "Ghostrick" monster. Once per turn: You can change this card to face-down Defense Position.');
  assert.match(summonProblems(jiangshi, { how: 'normal', boards: [board(), board()] })[0], /unless you control a "Ghostrick" monster/);
  assert.equal(summonProblems(jiangshi, { how: 'normal', boards: [board(card('Ghostrick Yeti', '', { set: true })), board()] }).length, 0);
  assert.equal(summonProblems(jiangshi, { how: 'set', boards: [board(), board()] }).length, 0);

  // Command Knight: can't be attacked while you control another monster.
  const knight = card('Command Knight', 'All Warrior monsters you control gain 400 ATK. If you control another monster, monsters your opponent controls cannot target this card for attacks.');
  assert.equal(attackProblems({ attacker, attackerIndex: 1, target: knight, mine: board(attacker), theirs: board(knight), turn: 1 }).length, 0);
  assert.equal(attackProblems({ attacker, attackerIndex: 1, target: knight, mine: board(attacker), theirs: board(knight, spear), turn: 1 }).length, 1);
});

test('once per turn, cards that affect others', () => {
  const slacker = card('Slacker Magician', 'This card cannot attack. Once per turn, this card cannot be destroyed by battle.', { atk: 2600, def: 2000 });
  const plain = { direct: false, flip: false, defending: false, attackerDestroyed: true, targetDestroyed: false, damageToDefender: 0, damageToAttacker: 400 };
  const big = card('Big One', '', { atk: 3000 });
  const ctx = { attackerBoard: board(slacker), defenderBoard: board(big), turn: 7 };
  const first = applyRestrictions(plain, slacker, big, ctx);
  assert.equal(first.attackerDestroyed, false);
  assert.deepEqual(first.saved, [{ side: 'attacker', id: slacker.id }]);
  assert.equal(applyRestrictions(plain, { ...slacker, battleSavedTurn: 7 }, big, ctx).attackerDestroyed, true, 'used this turn');
  assert.equal(applyRestrictions(plain, { ...slacker, battleSavedTurn: 6 }, big, ctx).attackerDestroyed, false, 'a new turn');

  const swords = { id: 72302403, name: 'Swords of Revealing Light', type: 'Spell Card', desc: 'After this card\'s activation, it remains on the field, but destroy it during the End Phase of your opponent\'s 3rd turn. When this card is activated: If your opponent controls a face-down monster, flip all monsters they control face-up. While this card is face-up on the field, your opponent\'s monsters cannot declare an attack.', exists: true };
  const theirs = { ...board(big), st: [null, swords] };
  assert.match(attackProblems({ attacker: spear, attackerIndex: 1, target: big, mine: board(spear), theirs, turn: 1 })[0], /Swords of Revealing Light stops your monsters attacking/);
  assert.equal(attackProblems({ attacker: spear, attackerIndex: 1, target: big, mine: board(spear), theirs: { ...board(big), st: [null, { ...swords, set: true }] }, turn: 1 }).length, 0, 'face-down');

  const barrier = { id: 53239672, name: 'Spirit Barrier', type: 'Trap Card', desc: 'While you control a monster, you take no battle damage.', exists: true };
  const hit = { direct: false, flip: false, defending: false, attackerDestroyed: false, targetDestroyed: true, damageToDefender: 1100, damageToAttacker: 0 };
  assert.equal(applyRestrictions(hit, big, spear, { attackerBoard: board(big), defenderBoard: { ...board(spear), st: [null, barrier] }, turn: 1 }).damageToDefender, 0);
  const direct = { direct: true, damageToDefender: 3000, damageToAttacker: 0 };
  assert.equal(applyRestrictions(direct, big, null, { attackerBoard: board(big), defenderBoard: { ...board(), st: [null, barrier] }, turn: 1 }).damageToDefender, 3000, 'no monster: no protection');
});

test("unaffected by Spells or Traps: the card's own text, Tyrant's Temper and Non-Spellcasting Area", async () => {
  const { isUnaffected, restrictionLabels, describeRestrictions } = await import('../shared/restrictions.js');
  const empty = () => ({ card: { exists: false } });
  const b = () => ({ m1: [null, empty(), empty(), empty(), empty(), empty()], st: [null, empty(), empty(), empty(), empty(), empty(), empty()] });
  const up = (name, type, desc, x = {}) => ({ id: name.length, name, type, desc, exists: true, set: false, ...x });
  const horus = up('Horus the Black Flame Dragon LV6', 'Effect Monster', 'This card is unaffected by Spell effects. During the End Phase, something else.');
  const ox = up('Battle Ox', 'Normal Monster', 'A monster with tremendous power.');
  const imp = up('Feral Imp', 'Normal Monster', 'A playful little fiend.');
  const darkHole = up('Dark Hole', 'Spell Card', 'Destroy all monsters on the field.');
  const mirror = up('Mirror Force', 'Trap Card', "When an opponent's monster declares an attack: Destroy all your opponent's Attack Position monsters.");
  const temper = up("Tyrant's Temper", 'Trap Card', 'Tribute 1 monster to activate this card. All face-up monsters on the field that you own are unaffected by other Trap Cards.');
  const own = b(), other = b();
  own.m1[1] = horus; own.m1[2] = ox;
  assert.equal(isUnaffected(horus, { by: darkHole, own, other }), true);
  assert.equal(isUnaffected(horus, { by: mirror, own, other }), false);
  assert.equal(isUnaffected({ ...horus, set: true }, { by: darkHole, own, other }), false, 'not face-down');
  assert.equal(isUnaffected(ox, { by: mirror, own, other }), false);
  own.st[1] = temper;
  assert.equal(isUnaffected(ox, { by: mirror, own, other }), true);
  assert.equal(isUnaffected(ox, { by: darkHole, own, other }), false, 'only Traps');
  assert.equal(isUnaffected(ox, { by: temper, own, other }), false, '"other" Trap Cards');
  other.m1[1] = imp;
  assert.equal(isUnaffected(imp, { by: mirror, own: other, other: own }), false, "only its owner's monsters");
  assert.deepEqual(restrictionLabels(ox, 1, { own, other }), ['Trap-proof']);
  assert.deepEqual(restrictionLabels(horus, 1, { own, other }), ['Spell/Trap-proof']);
  assert.deepEqual(describeRestrictions(temper, 1), ['Your face-up monsters are unaffected by other Trap Cards.']);
  // Non-Spellcasting Area: monsters that aren't Effect Monsters, on both sides.
  own.st[1] = up('Non-Spellcasting Area', 'Spell Card', 'All face-up monsters, except for Effect Monsters, are unaffected by other Spell effects.');
  assert.equal(isUnaffected(imp, { by: darkHole, own: other, other: own }), true);
  assert.equal(isUnaffected({ ...ox, type: 'Effect Monster' }, { by: darkHole, own, other }), false);
});

test("Scapegoat's lock: no Summons that turn, but Setting is fine", () => {
  const goat = { id: 73915051, name: 'Scapegoat', type: 'Spell Card', desc: 'Special Summon 4 "Sheep Tokens" (Beast/EARTH/Level 1/ATK 0/DEF 0) in Defense Position. You cannot Summon other monsters the turn you activate this card (but you can Normal Set).' };
  assert.deepEqual(restrictionsOf(goat).locksWhenUsed, ['noSummon']);
  const duel = { turn: 5, locks: locksFromUsing(goat, { by: 'kaiba', turn: 5 }) };
  const ox = { id: 9, name: 'Battle Ox', type: 'Normal Monster', desc: '' };
  assert.equal(summonProblems(ox, { how: 'normal', duel, username: 'kaiba' }).length, 1);
  assert.equal(summonProblems(ox, { how: 'special', duel, username: 'kaiba' }).length, 1);
  assert.equal(summonProblems(ox, { how: 'set', duel, username: 'kaiba' }).length, 0);
  assert.equal(summonProblems(ox, { how: 'normal', duel, username: 'yugi' }).length, 0, "only the player who used it");
});

test("a card's own rule for the turn doesn't stop its own effect (Scapegoat's Tokens), only other Summons", () => {
  const goat = { id: 73915051, name: 'Scapegoat', type: 'Spell Card', desc: 'Special Summon 4 "Sheep Tokens" (Beast/EARTH/Level 1/ATK 0/DEF 0) in Defense Position. You cannot Summon other monsters the turn you activate this card (but you can Normal Set).' };
  // As the server records it, the moment the card is face-up: before its effect is carried out.
  const duel = { turn: 5, turnPlayer: 'kaiba', phase: 'main1', locks: [{ by: 'kaiba', turn: 5, kind: 'noSummon', source: 'Scapegoat' }, { by: 'kaiba', turn: 5, kind: 'noSpecialSummon', source: 'Scapegoat', except: { race: 'Beast' } }] };
  const token = { name: 'a monster', type: 'Effect Monster' };
  const room = { host: 'kaiba', opponent: 'yugi', hostBoard: {}, guestBoard: {}, duel };
  assert.deepEqual(summonProblems(token, { how: 'special', duel, username: 'kaiba', using: goat }), []);
  assert.deepEqual(lockProblems(room, 'kaiba', { kind: 'special', using: goat }), []);
  assert.equal(summonProblems(token, { how: 'special', duel, username: 'kaiba', using: { name: 'Monster Reborn' } }).length, 1);
  assert.equal(lockProblems(room, 'kaiba', { kind: 'special', using: { name: 'Monster Reborn' } }).length, 1);
});

test('Normal Summons and Sets are for your own Main Phases', () => {
  const ox = card('Battle Ox', '');
  const why = (phase, how = 'normal', turnPlayer = 'yugi') => summonProblems(ox, { how, duel: { turn: 3, phase, turnPlayer }, username: 'yugi' });
  assert.deepEqual([why('main1'), why('main2'), why('main1', 'set')], [[], [], []]);
  for (const phase of ['draw', 'standby', 'battle', 'end']) for (const how of ['normal', 'set']) assert.equal(why(phase, how).length, 1, `${phase} ${how}`);
  assert.match(why('draw')[0], /It's the Draw Phase/);
  assert.match(why('main1', 'normal', 'kaiba')[0], /isn't your turn/);
  assert.equal(why('draw', 'special').length, 0);
  assert.equal(summonProblems(ox, { how: 'normal' }).length, 0);
});
