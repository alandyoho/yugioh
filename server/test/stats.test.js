import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatEffects, currentStats, withCurrentStats, describeChanges } from '../shared/stats.js';
import { applyRoomRules, applyEquipRule, applyBondRule, applyBanishOnLeaveRule, applyLeftFieldRule } from '../src/rules.js';

const empty = () => ({ card: { exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const mon = (name, atk, def, extra = {}) => ({ id: name.length * 7, name, type: 'Normal Monster', frameType: 'normal', race: 'Warrior', attribute: 'EARTH', atk, def, exists: true, set: false, defensePosition: false, ...extra });
const spell = (name, race, desc, extra = {}) => ({ id: name.length * 11, name, type: 'Spell Card', race, desc, exists: true, set: false, ...extra });
const BANNER = 'All monsters you control gain 200 ATK during your Battle Phase only.';
const room = (duel = { turnPlayer: 'yugi', phase: 'main1' }) => {
  const r = { host: 'yugi', opponent: 'kaiba', duel, hostBoard: { m1: row(), st: row(), graveyard: [] }, guestBoard: { m1: row(), st: row(), graveyard: [] } };
  r.hostBoard.m1[1] = mon('Celtic Guardian', 1400, 1200, { user: 'yugi' });
  r.guestBoard.m1[2] = mon('Mystical Elf', 800, 2000, { race: 'Spellcaster', attribute: 'LIGHT', user: 'kaiba' });
  return r;
};

test('Banner of Courage counts only during its controller\'s Battle Phase', () => {
  const r = room();
  r.hostBoard.st[1] = spell('Banner of Courage', 'Continuous', BANNER, { user: 'yugi' });
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1400);
  r.duel.phase = 'battle';
  const s = currentStats(r, 'hostBoard', 1);
  assert.equal(s.atk, 1600);
  assert.equal(describeChanges(s.changes), '+200 ATK (Banner of Courage)');
  // Not the opponent's monsters, and not during the opponent's Battle Phase.
  assert.equal(currentStats(r, 'guestBoard', 2).atk, 800);
  r.duel.turnPlayer = 'kaiba';
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1400);
  // Set face-down, it does nothing.
  r.duel.turnPlayer = 'yugi';
  r.hostBoard.st[1].set = true;
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1400);
});

test('Field Spells: Yami helps Spellcasters on both sides and weakens Fairies', () => {
  const r = room();
  r.guestBoard.st[6] = spell('Yami', 'Field', 'All Fiend and Spellcaster monsters on the field gain 200 ATK/DEF, also all Fairy monsters on the field lose 200 ATK/DEF.');
  assert.deepEqual([currentStats(r, 'guestBoard', 2).atk, currentStats(r, 'guestBoard', 2).def], [1000, 2200]);
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1400);
  r.hostBoard.m1[3] = mon('Fairy', 1000, 1000, { race: 'Fairy' });
  assert.equal(currentStats(r, 'hostBoard', 3).atk, 800);
});

test('Equip Spells apply to the monster they are equipped to; face-down monsters get nothing', () => {
  const r = room();
  r.hostBoard.st[2] = spell('Axe of Despair', 'Equip', 'The equipped monster gains 1000 ATK. When this card is sent from the field to the Graveyard: You can Tribute 1 monster; place this card on the top of your Deck.',
    { equippedTo: { board: 'guestBoard', index: 2, id: r.guestBoard.m1[2].id } });
  assert.equal(currentStats(r, 'guestBoard', 2).atk, 1800);
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1400);
  r.guestBoard.m1[2].set = true;
  assert.equal(currentStats(r, 'guestBoard', 2).atk, 800);
  const copy = withCurrentStats(room(), 'hostBoard', 1);
  assert.equal(copy.baseAtk, 1400);
});

test('monster effects: Command Knight boosts its controller\'s Warriors, including itself', () => {
  const r = room();
  r.hostBoard.m1[2] = mon('Command Knight', 1200, 1900, { type: 'Effect Monster', frameType: 'effect', desc: 'All Warrior monsters you control gain 400 ATK. If you control another monster, monsters your opponent controls cannot target this card for attacks.' });
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1800);
  assert.equal(currentStats(r, 'hostBoard', 2).atk, 1600);
  // Stats don't go below 0.
  r.hostBoard.st[3] = spell('Big Loss', 'Equip', 'The equipped monster loses 5000 ATK.', { equippedTo: { board: 'hostBoard', index: 1 } });
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 0);
});

test('reading card text: conditional and one-time wording is left out', () => {
  const p = (desc, type = 'Effect Monster', race = 'Warrior') => parseStatEffects({ id: desc.length, name: desc.slice(0, 20), type, race, desc });
  assert.deepEqual(p('You can Tribute 1 Dinosaur monster; this card gains 500 ATK.'), []);
  assert.deepEqual(p('The equipped monster gains 300 ATK for each monster your opponent controls.', 'Spell Card', 'Equip').map((e) => [e.scope, e.atk, e.per.places]), [['equipped', 300, [{ zone: 'monsters', side: 'theirs' }]]]);
  assert.deepEqual(p('If the equipped monster attacks a face-down Defense Position monster, it gains 1500 ATK during damage calculation only.', 'Spell Card', 'Equip'), []);
  assert.equal(p('Equip only to a "Mermail" monster. It gains 800 ATK.', 'Spell Card', 'Equip')[0].atk, 800);
  assert.deepEqual(p('A FIRE monster equipped with this card increases its ATK by 400 points and decreases its DEF by 200 points.', 'Spell Card', 'Equip').map((e) => [e.scope, e.atk, e.def]), [['equipped', 400, -200]]);
  assert.deepEqual(p('All non-Fairy monsters lose 500 ATK/DEF.', 'Effect Monster', 'Fairy')[0].filter, { notRaces: ['Fairy'] });
});

test('an Equip Spell goes to its owner\'s graveyard when its monster leaves', () => {
  const r = room();
  const elfId = r.guestBoard.m1[2].id;
  r.hostBoard.st[2] = spell('Axe of Despair', 'Equip', 'x', { user: 'yugi', equippedTo: { board: 'guestBoard', index: 2, id: elfId } });
  assert.deepEqual(applyEquipRule(r), r);
  r.guestBoard.m1[2] = empty();
  const after = applyEquipRule(r);
  assert.equal(after.hostBoard.st[2].card.exists, false);
  assert.deepEqual(after.hostBoard.graveyard.map((c) => [c.name, c.exists, c.equippedTo]), [['Axe of Despair', false, undefined]]);
  // A different monster in that zone doesn't keep it either.
  const r2 = room();
  r2.hostBoard.st[2] = spell('Axe of Despair', 'Equip', 'x', { user: 'yugi', equippedTo: { board: 'guestBoard', index: 2, id: 12345 } });
  assert.equal(applyRoomRules(null, r2).hostBoard.graveyard.length, 1);
});

test('a recorded boost counts for its monster while it stays in its zone', async () => {
  const { parseTemporaryBoosts, boostTargets, canBoost } = await import('../shared/stats.js');
  const r = room();
  r.duel.boosts = [{ name: 'Rush Recklessly', board: 'hostBoard', index: 1, id: r.hostBoard.m1[1].id, atk: 700, def: 0, until: 'turn' }];
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 2100);
  r.hostBoard.m1[1] = { ...r.hostBoard.m1[1], id: 999 };
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 1400);
  const rush = parseTemporaryBoosts({ id: 1, name: 'Rush Recklessly', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 face-up monster on the field; it gains 700 ATK until the end of this turn.' });
  assert.deepEqual(rush, [{ pick: 'one', side: 'any', filter: {}, atk: 700, def: 0, until: 'turn' }]);
  const curse = parseTemporaryBoosts({ id: 2, name: 'Curse of Aging', type: 'Trap Card', race: 'Normal', desc: 'Discard 1 card from your hand. Decrease the ATK and DEF of all monsters on your opponent\'s side of the field by 500 points until the end of the turn this card is activated.' });
  assert.deepEqual(curse.map((b) => [b.pick, b.side, b.atk, b.def]), [['none', 'theirs', -500, -500]]);
  assert.deepEqual(boostTargets(room(), 'hostBoard', curse[0]), [{ board: 'guestBoard', index: 2 }]);
  const tensen = parseTemporaryBoosts({ id: 3, name: 'Tensen', type: 'Spell Card', race: 'Continuous', desc: 'When this card is activated: Target 1 Beast-Warrior-Type monster you control; it gains 700 ATK until the end of this turn.' })[0];
  assert.equal(canBoost(room(), 'hostBoard', tensen, 'hostBoard', 1), false); // Celtic Guardian is a Warrior
  assert.deepEqual(parseTemporaryBoosts({ id: 4, name: 'Card Trooper', type: 'Effect Monster', desc: 'You can send cards from the top of your Deck to the GY; this card gains 500 ATK for each card sent to the GY this way, until the end of this turn.' }), []);
  assert.equal(parseTemporaryBoosts({ id: 5, name: 'Dreadscythe', type: 'Effect Monster', desc: 'You can Tribute 1 Insect-Type monster to have this card gain 500 ATK until the end of the turn.' })[0].pick, 'self');
});

test('"for each" changes are counted from the board', () => {
  const r = room();
  // Dark Paladin: "Gains 500 ATK for each Dragon monster on the field and in the GY."
  r.hostBoard.m1[3] = mon('Dark Paladin', 2900, 2400, { type: 'Fusion Monster', frameType: 'fusion', user: 'yugi', desc: '"Dark Magician" + "Buster Blader"\nGains 500 ATK for each Dragon monster on the field and in the GY.' });
  assert.equal(currentStats(r, 'hostBoard', 3).atk, 2900);
  r.guestBoard.m1[4] = mon('Blue-Eyes White Dragon', 3000, 2500, { race: 'Dragon', user: 'kaiba' });
  r.hostBoard.graveyard.push(mon('Luster Dragon', 1900, 1600, { race: 'Dragon', exists: false, user: 'yugi' }));
  r.guestBoard.m1[5] = mon('Hidden Dragon', 1000, 1000, { race: 'Dragon', set: true, user: 'kaiba' }); // face-down: not counted
  const s = currentStats(r, 'hostBoard', 3);
  assert.equal(s.atk, 3900);
  assert.equal(describeChanges(s.changes), '+1000 ATK (Dark Paladin)');
  // Slifer: "Gains 1000 ATK/DEF for each card in your hand."
  r.hostBoard.hand = [mon('a', 0, 0), mon('bb', 0, 0)];
  r.hostBoard.m1[2] = mon('Slifer the Sky Dragon', 0, 0, { type: 'Effect Monster', frameType: 'effect', user: 'yugi', desc: 'Gains 1000 ATK/DEF for each card in your hand.' });
  assert.deepEqual([currentStats(r, 'hostBoard', 2).atk, currentStats(r, 'hostBoard', 2).def], [2000, 2000]);
  // Per Xyz Material attached to it.
  r.hostBoard.m1[4] = mon('Downerd Magician', 2100, 200, { type: 'XYZ Monster', frameType: 'xyz', user: 'yugi', desc: 'This card gains 200 ATK for each Xyz Material attached to it.', xyzMaterials: [mon('m', 0, 0), mon('mm', 0, 0)] });
  assert.equal(currentStats(r, 'hostBoard', 4).atk, 2500);
});

test('a linked card destroys its monster when it leaves, and the other way', () => {
  const r = room();
  const id = r.hostBoard.m1[1].id;
  r.hostBoard.st[1] = { id: 97077563, name: 'Call of the Haunted', type: 'Trap Card', race: 'Continuous', user: 'yugi', exists: true, set: false, equippedTo: { board: 'hostBoard', index: 1, id, bond: true } };
  const next = structuredClone(r);
  next.hostBoard.st[1] = empty(); // destroyed by Mystical Space Typhoon
  next.hostBoard.graveyard.push({ ...r.hostBoard.st[1], exists: false });
  const after = applyRoomRules(r, next);
  assert.equal(after.hostBoard.m1[1].card.exists, false);
  assert.deepEqual(after.hostBoard.graveyard.map((c) => c.name), ['Call of the Haunted', 'Celtic Guardian']);
  // The monster leaving takes the trap with it (the Equip rule).
  const next2 = structuredClone(r);
  next2.hostBoard.m1[1] = empty();
  next2.hostBoard.graveyard.push({ ...r.hostBoard.m1[1], exists: false });
  const after2 = applyRoomRules(r, next2);
  assert.equal(after2.hostBoard.st[1].card.exists, false);
  assert.deepEqual(after2.hostBoard.graveyard.map((c) => c.name).sort(), ['Call of the Haunted', 'Celtic Guardian']);
  // Nothing happens while both stay.
  assert.deepEqual(applyBondRule(r, structuredClone(r)), r);
});

test('a monster summoned "but banish it when it leaves the field" is banished', () => {
  const r = room();
  r.hostBoard.banishedZone = [];
  r.hostBoard.m1[3] = mon('Quillbolt Hedgehog', 800, 800, { user: 'yugi', banishWhenLeaves: true });
  const next = structuredClone(r);
  next.hostBoard.m1[3] = empty();
  next.hostBoard.graveyard.push({ ...r.hostBoard.m1[3], exists: false });
  const after = applyBanishOnLeaveRule(r, next);
  assert.deepEqual(after.hostBoard.graveyard, []);
  assert.deepEqual(after.hostBoard.banishedZone.map((c) => [c.name, c.banishWhenLeaves]), [['Quillbolt Hedgehog', undefined]]);
});

test("a monster's own original ATK change (Hieratic Dragon of Eset) lasts while it's on the field", () => {
  const eset = { id: 1, name: 'Hieratic Dragon of Eset', type: 'Effect Monster', atk: 1900, def: 1200, level: 5, exists: true, user: 'yugi', originalAtk: 1000, desc: 'You can Normal Summon this card without Tributing, but its original ATK becomes 1000.' };
  const empty = { card: { exists: false } };
  const room = { host: 'yugi', opponent: 'kaiba', hostBoard: { m1: [empty, eset, empty, empty, empty, empty], st: [], hand: [], graveyard: [] }, guestBoard: { m1: [], st: [], hand: [], graveyard: [] } };
  const s = currentStats(room, 'hostBoard', 1);
  assert.equal(s.atk, 1000);
  assert.equal(s.baseAtk, 1000);
  // Sent to the graveyard: its printed ATK again.
  const next = structuredClone(room);
  next.hostBoard.m1[1] = empty;
  next.hostBoard.graveyard = [{ ...eset, exists: false }];
  const after = applyRoomRules(room, next);
  assert.equal(after.hostBoard.graveyard[0].originalAtk, undefined);
  assert.equal(after.hostBoard.graveyard[0].atk, 1900);
});

test('a Token that leaves the field is gone', () => {
  const sheep = { id: 1000000302, name: 'Sheep Token', type: 'Token', isToken: true, exists: false };
  const room = { hostBoard: { graveyard: [{ id: 1, name: 'Kuriboh' }, sheep], hand: [sheep], banishedZone: [] }, guestBoard: { graveyard: [], hand: [], banishedZone: [sheep] } };
  const out = applyLeftFieldRule(room);
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), ['Kuriboh']);
  assert.deepEqual(out.hostBoard.hand, []);
  assert.deepEqual(out.guestBoard.banishedZone, []);
});
