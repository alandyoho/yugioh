import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSummon, chooseExtraSummon, chooseFusion, usableEffect, planEffect, chooseAttack, choosePositionChanges, valueOf } from '../scripts/bot-brain.js';
import { fusionTerms } from '../shared/card-actions.js';

const empty = () => ({ card: { exists: false } });
const board = (m = [], st = [], extra = {}) => {
  const m1 = [null, empty(), empty(), empty(), empty(), empty()];
  m.forEach((c, i) => { if (c) m1[i + 1] = { exists: true, ...c }; });
  const s = [null, empty(), empty(), empty(), empty(), empty(), empty()];
  st.forEach((c, i) => { if (c) s[i + 1] = { exists: true, ...c }; });
  return { m1, st: s, hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...extra };
};
let next = 1;
const mon = (name, atk, def, x = {}) => ({ id: next++, name, type: 'Normal Monster', level: 4, atk, def, desc: '', ...x });
const spell = (name, desc) => ({ id: next++, name, type: 'Spell Card', race: 'Normal', desc });
const stats = (me, them) => (side, i) => { const b = side === 'mine' ? me : them; const c = b.m1[i]; return c && c.exists ? c : null; };

test('summons the strongest monster, Sets one that would lose', () => {
  const me = board([], [], { hand: [mon('Small', 1000, 1000), mon('Battle Ox', 1700, 1000), mon('Wall', 300, 2000)] });
  assert.equal(chooseSummon({ me, them: board() }).card.name, 'Battle Ox');
  const them = board([mon('Big', 2400, 1000)]);
  const wallOnly = board([], [], { hand: [mon('Wall', 300, 2000)] });
  assert.deepEqual([chooseSummon({ me: wallOnly, them }).card.name, chooseSummon({ me: wallOnly, them }).set], ['Wall', true]);
  // A monster that can't be Normal Summoned is skipped.
  const toon = mon('Toon Mermaid', 1400, 1500, { type: 'Effect Monster', desc: 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand), while you control "Toon World".' });
  assert.equal(chooseSummon({ me: board([], [], { hand: [toon] }), them: board() }), null);
});

test('uses Dark Hole only when it hurts the opponent more', async () => {
  const hole = spell('Dark Hole', 'Destroy all monsters on the field.');
  const effect = usableEffect(hole);
  assert.ok(effect);
  const plan = (mine, theirs) => planEffect({ card: hole, effect, mine, theirs, self: { card: hole, side: 'mine', zone: 'spelltraps', index: 1 }, me: 'bot', opponent: 'you' });
  assert.ok((await plan(board([mon('Mine', 1000, 1000)]), board([mon('Blue-Eyes', 3000, 2500), mon('Ox', 1700, 1000)]))).gain > 300);
  assert.ok((await plan(board([mon('Blue-Eyes', 3000, 2500)]), board([mon('Weak', 500, 500)]))).gain < 0);
  // A Spell with a condition the bot can't judge isn't used.
  assert.equal(usableEffect(spell('Burst Stream of Destruction', 'Activate only if you control a "Blue-Eyes White Dragon". Destroy all monsters your opponent controls. "Blue-Eyes White Dragon" cannot declare an attack the turn you activate this card.')), null);
});

test('searches its Deck in a dry run without changing it', async () => {
  const search = spell('Searcher', 'Add 1 Dragon monster from your Deck to your hand.');
  const effect = usableEffect(search);
  if (!effect) return; // the wording isn't one the shared code carries out
  const deck = [mon('Luster Dragon', 1900, 1600, { race: 'Dragon' }), mon('Ox', 1700, 1000, { race: 'Beast-Warrior' })];
  const r = await planEffect({ card: search, effect, mine: board(), theirs: board(), self: { card: search, side: 'mine', zone: 'spelltraps', index: 1 }, me: 'bot', opponent: 'you', mainDeck: deck });
  assert.equal(r.after.mine.hand[0].name, 'Luster Dragon');
  assert.equal(deck.length, 2);
});

test('attacks the strongest monster it beats, with the weakest attacker that wins', () => {
  const me = board([mon('Big', 3000, 2500), mon('Mid', 1900, 1600), mon('Small', 1000, 1000)]);
  const them = board([mon('Ox', 1700, 1000), mon('Tiny', 500, 500)]);
  assert.deepEqual(chooseAttack({ me, them, turn: 3, stats: stats(me, them) }), { attackerIndex: 2, targetIndex: 1 });
  // A monster that can't be destroyed by battle, in Defense Position: no point.
  const wall = board([mon('Marshmallon', 300, 500, { type: 'Effect Monster', defensePosition: true, desc: 'This card cannot be destroyed by battle.' })]);
  const one = board([mon('Mid', 1900, 1600)]);
  assert.equal(chooseAttack({ me: one, them: wall, turn: 3, stats: stats(one, wall) }), null);
  // Nothing in the way: directly, strongest first; already attacked: not again.
  assert.deepEqual(chooseAttack({ me, them: board(), turn: 3, stats: stats(me, board()) }), { attackerIndex: 1, targetIndex: null });
  assert.deepEqual(chooseAttack({ me, them: board(), turn: 3, attacked: [1], stats: stats(me, board()) }), { attackerIndex: 2, targetIndex: null });
  // Swords of Revealing Light: no attack at all.
  const swords = { id: 72302403, name: 'Swords of Revealing Light', type: 'Spell Card', desc: 'While this card is face-up on the field, your opponent\'s monsters cannot declare an attack.' };
  const guarded = board([], [swords]);
  assert.equal(chooseAttack({ me, them: guarded, turn: 3, stats: stats(me, guarded) }), null);
  // A face-down monster: only with 1500+ ATK.
  const hidden = board([mon('?', 0, 2500, { set: true, defensePosition: true })]);
  const weak = board([mon('Small', 1000, 1000)]);
  assert.equal(chooseAttack({ me: weak, them: hidden, turn: 3, stats: stats(weak, hidden) }), null);
});

test('moves monsters that would lose to Defense Position', () => {
  const me = board([mon('Wall', 800, 2000), mon('Ox', 1700, 1000), mon('New', 500, 2100, { summonedTurn: 4 })]);
  const them = board([mon('Big', 2400, 1000)]);
  assert.deepEqual(choosePositionChanges({ me, them, turn: 4, stats: stats(me, them) }), [1]);
});

test('board value', () => {
  assert.ok(valueOf(board([mon('A', 2000, 0)]), board()) > valueOf(board(), board([mon('A', 2000, 0)])));
});

test('Synchro and Xyz Summons: the right materials, only when the new monster is stronger', () => {
  const m = (name, level, atk, extra = {}) => ({ id: name.length * 100 + level, name, type: 'Effect Monster', level, atk, def: 0, ...extra });
  const tuner = m('Junk Synchron', 3, 1300, { type: 'Tuner Effect Monster' });
  const warrior = m('Speed Warrior', 2, 900);
  const ox = m('Battle Ox', 4, 1700);
  const junk = { id: 60800381, name: 'Junk Warrior', type: 'Synchro Effect Monster', frameType: 'synchro', level: 5, atk: 2300, def: 1300, desc: '"Junk Synchron" + 1 or more non-Tuner monsters\nSome effect.' };
  const utopia = { id: 84013237, name: 'Number 39: Utopia', type: 'XYZ Monster', frameType: 'xyz', level: 4, atk: 2500, def: 2000, desc: '2 Level 4 monsters\nSome effect.' };
  const them = board([]);
  const s1 = chooseExtraSummon({ me: board([tuner, warrior, ox]), them, extra: [junk, utopia] });
  assert.equal(s1.card.name, 'Junk Warrior');
  assert.equal(s1.kind, 'synchro');
  assert.deepEqual(s1.materials.sort(), [1, 2], 'Junk Synchron (3) + Speed Warrior (2) = 5');
  const s2 = chooseExtraSummon({ me: board([ox, { ...ox, id: 5, name: 'Vorse Raider', atk: 1900 }]), them, extra: [junk, utopia] });
  assert.equal(s2.card.name, 'Number 39: Utopia');
  assert.deepEqual(s2.materials.sort(), [1, 2]);
  // Not with a face-down monster, and not when a material is stronger than the new monster.
  assert.equal(chooseExtraSummon({ me: board([ox, { ...ox, id: 5, set: true }]), them, extra: [utopia] }), null);
  assert.equal(chooseExtraSummon({ me: board([ox, { ...ox, id: 5, atk: 3000 }]), them, extra: [utopia] }), null);
  // A Level changed until the End Phase (Hieratic Dragon of Eset) counts.
  assert.equal(chooseExtraSummon({ me: board([ox, m('Level Six Monster', 6, 1200, { levelNow: 4 })]), them, extra: [utopia] }).card.name, 'Number 39: Utopia');
  assert.equal(chooseExtraSummon({ me: board([ox, m('Level Six Monster', 6, 1200)]), them, extra: [utopia] }), null);
  // Two 1900s for one 2200 isn't worth it on an empty field, but it is when the 2200 can beat a
  // face-up monster of theirs that neither 1900 can.
  const djinn = { id: 90726340, name: 'Queen Dragun Djinn', type: 'XYZ Monster', frameType: 'xyz', level: 4, atk: 2200, def: 1200, desc: '2 Level 4 monsters\nSome effect.' };
  const raiders = board([{ ...ox, atk: 1900 }, { ...ox, id: 6, name: 'Luster Dragon', atk: 1900 }]);
  assert.equal(chooseExtraSummon({ me: raiders, them, extra: [djinn] }), null);
  assert.equal(chooseExtraSummon({ me: raiders, them: board([mon('Big', 2000, 1000)]), extra: [djinn] }).card.name, 'Queen Dragun Djinn');
  // Not when a material can already beat it, or it's face-down.
  assert.equal(chooseExtraSummon({ me: raiders, them: board([mon('Small', 1800, 1000)]), extra: [djinn] }), null);
  assert.equal(chooseExtraSummon({ me: raiders, them: board([mon('Big', 2000, 1000, { set: true })]), extra: [djinn] }), null);
});

test('Fusion Summons: Polymerization with the materials the Fusion Monster names', async () => {
  const bewd = (id) => ({ id, name: 'Blue-Eyes White Dragon', type: 'Normal Monster', race: 'Dragon', level: 8, atk: 3000, def: 2500, desc: '' });
  const ultimate = { id: 23995346, name: 'Blue-Eyes Ultimate Dragon', type: 'Fusion Monster', frameType: 'fusion', level: 12, atk: 4500, def: 3800, desc: '"Blue-Eyes White Dragon" + "Blue-Eyes White Dragon" + "Blue-Eyes White Dragon"' };
  const dragonKnight = { id: 7, name: 'Some Dragon Knight', type: 'Fusion Monster', frameType: 'fusion', level: 6, atk: 2500, def: 1000, desc: '"Battle Ox" + 1 Dragon-Type monster' };
  assert.deepEqual(fusionTerms(ultimate).terms, [{ name: 'Blue-Eyes White Dragon' }, { name: 'Blue-Eyes White Dragon' }, { name: 'Blue-Eyes White Dragon' }]);
  assert.ok(fusionTerms({ desc: '2+ "Elemental HERO" monsters' }).more, 'any number: the bot leaves it alone');
  const ox = mon('Battle Ox', 1700, 1000);
  // Two in the hand and one on the field: the Ultimate Dragon.
  const me = board([bewd(3)], [], { hand: [bewd(1), bewd(2), ox] });
  const plan = chooseFusion({ mine: me, extra: [ultimate, dragonKnight] });
  assert.equal(plan.card.name, 'Blue-Eyes Ultimate Dragon');
  assert.deepEqual(plan.materials.map((o) => o.zone).sort(), ['hand', 'hand', 'monsters']);
  // Only two Blue-Eyes: the other Fusion Monster, with the Battle Ox and a Blue-Eyes.
  const two = board([], [], { hand: [bewd(1), bewd(2), ox] });
  assert.equal(chooseFusion({ mine: two, extra: [ultimate, dragonKnight] }).card.name, 'Some Dragon Knight');
  assert.equal(chooseFusion({ mine: board([], [], { hand: [bewd(1)] }), extra: [ultimate, dragonKnight] }), null);
  // Polymerization is played when it helps, and the board comes out right.
  const poly = { id: 24094653, name: 'Polymerization', type: 'Spell Card', race: 'Normal', desc: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' };
  const effect = usableEffect(poly);
  assert.ok(effect, 'the bot uses Polymerization');
  const r = await planEffect({ card: poly, effect, mine: me, theirs: board([mon('Big', 2500, 2000)]), self: { side: 'mine', zone: 'spelltraps', index: 1, card: poly }, me: 'kaiba', opponent: 'yugi', extraDeck: [ultimate, dragonKnight] });
  assert.ok(r.gain > 0);
  const field = r.after.mine.m1.filter((c) => c && c.exists).map((c) => c.name);
  assert.deepEqual(field, ['Blue-Eyes Ultimate Dragon']);
  assert.deepEqual(r.after.mine.hand.map((c) => c.name), ['Battle Ox']);
  assert.equal(r.after.mine.graveyard.filter((c) => c.name === 'Blue-Eyes White Dragon').length, 3);
});

test("Xyz Summons: the materials' type has to fit too", () => {
  const atum = { id: 27337596, name: 'Hieratic Dragon King of Atum', type: 'XYZ Monster', frameType: 'xyz', level: 6, atk: 2400, def: 2100, desc: '2 Level 6 Dragon monsters\nSome effect.' };
  const them = board([mon('Big', 2450, 1000)]);
  assert.equal(chooseExtraSummon({ me: board([mon('A', 1000, 0, { level: 6, race: 'Dragon' }), mon('B', 1100, 0, { level: 6, race: 'Dragon' })]), them, extra: [atum] }).card.name, 'Hieratic Dragon King of Atum');
  assert.equal(chooseExtraSummon({ me: board([mon('A', 1000, 0, { level: 6, race: 'Dragon' }), mon('B', 1100, 0, { level: 6, race: 'Warrior' })]), them, extra: [atum] }), null);
});
