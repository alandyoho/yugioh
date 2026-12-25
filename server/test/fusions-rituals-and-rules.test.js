import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules, applyEndPhaseRule, applyOwnerPiles } from '../src/rules.js';
import { applySpecial } from '../src/special-effects.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applyDuelRules } from '../src/duel.js';
import { parseActions, applyStep, describeStep, candidates, levelOf } from '../shared/card-actions.js';
import { attackProblems, summonProblems, canBeTargeted, materialBlock, monsterEffectsBlocked, tributeBlock, otherMaterialProblems } from '../shared/restrictions.js';
import { applySummonWindow } from '../shared/summon-responses.js';
import { swappable, applyCreatureSwap } from '../shared/creature-swap.js';
import { skipsDraw, extraNormalSummon, hasExodia, EXODIA } from '../shared/special-flips.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 9000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, desc: '', id: nextId++, exists: true, user, ...extra });
const card = (name, type, race, desc, user, extra = {}) => ({ name, type, race, desc, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1 } });
const deckOf = (...names) => names.map((n) => mon(n, null));
const decks = () => ({ mine: { mainDeck: deckOf('M1', 'M2', 'M3', 'M4'), extraDeck: [] }, theirs: { mainDeck: deckOf('T1', 'T2', 'T3', 'T4'), extraDeck: [] } });
const special = (r, name, extra = {}, d = decks()) => {
  const src = r.hostBoard.st[1];
  return { out: applySpecial({ room: r, mine: d.mine, theirs: d.theirs, username: 'ann', request: { name, id: src.id, ...extra }, random: () => 0 }), d };
};
const steps = (desc, extra = {}) => parseActions({ name: 'X', type: 'Spell Card', race: 'Normal', desc, id: nextId++, ...extra }).effects.map((e) => e.steps);

// ---- the coverage report's "nothing left" cards ----
test('"You can only Special Summon X once per turn this way" limits the Summon from the hand', () => {
  const rem = parseActions({ name: 'Red-Eyes Darkness Metal Dragon', type: 'Effect Monster', race: 'Dragon', level: 10, id: nextId++,
    desc: 'You can Special Summon this card (from your hand) by banishing 1 face-up Dragon monster you control. You can only Special Summon "Red-Eyes Darkness Metal Dragon" once per turn this way. During your Main Phase: You can Special Summon 1 Dragon monster from your hand or GY, except "Red-Eyes Darkness Metal Dragon". You can only use this effect of "Red-Eyes Darkness Metal Dragon" once per turn.' });
  const own = rem.effects.find((e) => e.from.includes('hand') && e.steps.at(-1).pick.self);
  assert.deepEqual(own.limit, { hard: true, per: 'turn', index: rem.effects.indexOf(own) });
});

// ---- quick wins ----
test('Fissure picks the lowest ATK face-up monster, ties left to the player', () => {
  const [[step]] = steps('Destroy the 1 face-up monster your opponent controls that has the lowest ATK (your choice, if tied).');
  const mine = board(), theirs = board();
  theirs.m1[1] = mon('Big', 'bob', { atk: 2000 });
  theirs.m1[2] = mon('Small', 'bob', { atk: 500 });
  theirs.m1[3] = mon('Small too', 'bob', { atk: 500 });
  theirs.m1[4] = mon('Hidden', 'bob', { atk: 0, set: true });
  assert.deepEqual(candidates({ mine, theirs, step }).map((o) => o.card.name), ['Small', 'Small too']);
  assert.match(describeStep(step), /lowest ATK/);
});

test('Dust Tornado: destroy, then you can Set a Spell/Trap from your hand', () => {
  const [s] = steps('Target 1 Spell/Trap your opponent controls; destroy that target, then you can Set 1 Spell/Trap from your hand.', { race: 'Normal', type: 'Trap Card' });
  const set = s.at(-1);
  assert.equal(set.to, 'spelltraps');
  assert.ok(set.optional);
  const mine = board();
  mine.hand = [card('Trap', 'Trap Card', 'Normal', '', 'ann'), mon('Not this', 'ann')];
  const options = candidates({ mine, theirs: board(), step: set });
  assert.deepEqual(options.map((o) => o.card.name), ['Trap']);
  const r = applyStep({ mine, theirs: board(), step: set, picks: options, me: 'ann', opponent: 'bob', turn: 3 });
  assert.equal(r.mine.st[1].name, 'Trap');
  assert.ok(r.mine.st[1].set && r.mine.st[1].setTurn === 3);
  assert.deepEqual(r.mine.hand.map((c) => c.name), ['Not this']);
});

test('Bahamut Shark: "cannot attack for the rest of this turn" after its Summon', () => {
  const p = parseActions({ name: 'Bahamut Shark', type: 'XYZ Monster', race: 'Sea Serpent', id: nextId++,
    desc: '2 Level 4 WATER monsters\nOnce per turn: You can detach 1 material from this card; Special Summon 1 Rank 3 or lower WATER Xyz Monster from your Extra Deck. This card cannot attack for the rest of this turn.' });
  assert.equal(p.effects[0].steps.at(-1).do, 'selfNoAttack');
  assert.deepEqual(p.left, []);
});

test('Double Summon allows a second Normal Summon this turn', () => {
  const r = room();
  r.hostBoard.st[1] = card('Double Summon', 'Spell Card', 'Normal', '', 'ann');
  special(r, 'Double Summon');
  assert.ok(extraNormalSummon(r.duel, 'ann'));
  assert.ok(!extraNormalSummon(r.duel, 'bob'));
  r.duel.turn = 4;
  assert.ok(!extraNormalSummon(r.duel, 'ann'));
});

test('Reckless Greed: draw 2, then the next two Draw Phases are skipped', () => {
  const r = room();
  r.hostBoard.st[1] = card('Reckless Greed', 'Trap Card', 'Normal', '', 'ann');
  const { d } = special(r, 'Reckless Greed');
  assert.equal(r.hostBoard.hand.length, 2);
  assert.equal(d.mine.mainDeck.length, 2);
  // Ann's turns are 3, 5, 7: the next two are 5 and 7.
  for (const [turn, skip] of [[4, false], [5, true], [7, true], [9, false]]) {
    r.duel.turn = turn;
    r.duel.turnPlayer = turn % 2 ? 'ann' : 'bob';
    assert.equal(skipsDraw(r.duel, 'ann'), skip, `turn ${turn}`);
  }
  r.duel.turn = 5; r.duel.turnPlayer = 'ann'; r.duel.phase = 'draw';
  const stored = { mainDeck: deckOf('A'), extraDeck: [], startedAt: 1 };
  assert.throws(() => applyDeckRequest({ room: r, stored, username: 'ann', request: { op: 'draw', count: 1, reason: 'deck' } }), /skip this Draw Phase/);
});

test('Magical Mallet shuffles the chosen cards back and draws as many', () => {
  const r = room();
  r.hostBoard.st[1] = card('Magical Mallet', 'Spell Card', 'Normal', '', 'ann');
  r.hostBoard.hand = [mon('Keep', 'ann'), mon('Back 1', 'ann'), mon('Back 2', 'ann')];
  const ids = r.hostBoard.hand.slice(1).map((c) => c.id);
  const { d } = special(r, 'Magical Mallet', { choice: ids });
  assert.equal(r.hostBoard.hand.length, 3);
  assert.equal(r.hostBoard.hand[0].name, 'Keep');
  assert.equal(d.mine.mainDeck.length, 4);
  assert.ok(d.mine.mainDeck.some((c) => c.name === 'Back 1') || r.hostBoard.hand.some((c) => c.name === 'Back 1'));
});

test('Into the Void: needs 3 cards, draws 1, and the hand is discarded in the End Phase', () => {
  const r = room();
  r.hostBoard.st[1] = card('Into the Void', 'Spell Card', 'Normal', '', 'ann');
  r.hostBoard.hand = [mon('A', 'ann'), mon('B', 'ann')];
  assert.throws(() => special(r, 'Into the Void'), /3 or more/);
  r.hostBoard.hand.push(mon('C', 'ann'));
  special(r, 'Into the Void');
  assert.equal(r.hostBoard.hand.length, 4);
  const before = structuredClone(r);
  const next = structuredClone(r);
  next.duel.phase = 'end';
  const out = applyEndPhaseRule(before, next);
  assert.equal(out.hostBoard.hand.length, 0);
  // The four discarded cards, after Into the Void itself.
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name).slice(1).sort(), ['A', 'B', 'C', 'M1']);
  assert.equal(out.duel.endDiscard.length, 0);
});

test('Into the Void, Reckless Greed and Double Summon state can only come from the server', () => {
  const r = room();
  const next = structuredClone(r);
  next.duel.skipDraws = [{ user: 'bob', turns: [4, 6] }];
  next.duel.extraNormal = { user: 'ann', turn: 3 };
  next.duel.endDiscard = [{ user: 'bob', turn: 3 }];
  const out = applyRoomRules(r, next, { writer: 'ann' });
  assert.equal(out.duel.skipDraws, undefined);
  assert.equal(out.duel.extraNormal, undefined);
  assert.equal(out.duel.endDiscard, undefined);
});

test('Exodia: the five pieces in one hand win the duel', () => {
  const r = room();
  r.hostBoard.hand = EXODIA.slice(0, 4).map((n) => mon(n, 'ann'));
  assert.ok(!hasExodia(r.hostBoard.hand));
  const next = structuredClone(r);
  next.hostBoard.hand.push(mon(EXODIA[4], 'ann'));
  const out = applyDuelRules(r, next, { now: 5 });
  assert.equal(out.duel.result.winner, 'ann');
  assert.match(out.duel.result.reason, /Exodia/);
});

// ---- Fusions ----
test('Miracle Fusion and Dragon\'s Mirror banish materials from the field or GY; Parallel World Fusion shuffles banished ones', () => {
  const [[miracle]] = steps('Fusion Summon 1 "Elemental HERO" Fusion Monster from your Extra Deck, by banishing Fusion Materials listed on it from your field or your GY.');
  assert.equal(miracle.do, 'fusion');
  assert.deepEqual(miracle.materials, { from: ['monsters', 'graveyard'], side: 'mine', to: 'banished' });
  const [[mirror]] = steps('Fusion Summon 1 Dragon Fusion Monster from your Extra Deck, by banishing Fusion Materials listed on it from your field or GY.');
  assert.equal(mirror.filter.race, 'Dragon');
  assert.equal(mirror.materials.to, 'banished');
  const [[parallel]] = steps('Fusion Summon 1 "Elemental HERO" Fusion Monster from your Extra Deck, by shuffling your banished Fusion Materials listed on it into your Deck.');
  assert.deepEqual(parallel.materials, { from: ['banished'], side: 'mine', to: 'deck' });
});

test('Metamorphosis and The Eye of Timaeus are read as one Fusion step each', () => {
  const [[meta]] = steps('Tribute 1 monster. Special Summon 1 Fusion Monster from your Extra Deck with the same Level as the Tributed monster.');
  assert.ok(meta.materials.sameLevel && meta.materials.tribute);
  const eye = parseActions({ name: 'The Eye of Timaeus', type: 'Spell Card', race: 'Normal', id: nextId++,
    desc: '(This card is also always treated as "Legendary Dragon Timaeus".)\nTarget 1 "Dark Magician" monster you control; Fusion Summon 1 Fusion Monster from your Extra Deck that lists that monster on the field as Fusion Material, using it as the Fusion Material. You can only activate 1 "The Eye of Timaeus" per turn.' });
  const [step] = eye.effects[0].steps;
  assert.ok(step.materials.listed);
  assert.equal(step.materials.target.side, 'mine');
  assert.deepEqual(eye.left, []);
});

// ---- face-up rules ----
test('The Last Warrior from Another Planet and Vanity\'s Ruler stop Summons', () => {
  const mine = board(), theirs = board();
  theirs.m1[1] = mon('The Last Warrior from Another Planet', 'bob', { desc: 'Neither player can Summon monsters.' });
  const m = mon('Any', 'ann');
  assert.match(summonProblems(m, { how: 'normal', boards: [mine, theirs] }).join(' '), /stops both players Summoning/);
  assert.deepEqual(summonProblems(m, { how: 'set', boards: [mine, theirs] }), []);
  const ruler = board();
  ruler.m1[1] = mon("Vanity's Ruler", 'bob', { desc: 'Cannot be Special Summoned. Your opponent cannot Special Summon monsters.' });
  assert.match(summonProblems(m, { how: 'special', boards: [board(), ruler] }).join(' '), /stops you Special Summoning/);
  assert.deepEqual(summonProblems(m, { how: 'special', boards: [ruler, board()] }).filter((p) => /stops you/.test(p)), []);
});

test('Majesty\'s Fiend stops monster effects, not Spells', () => {
  const b = board();
  b.m1[1] = mon("Majesty's Fiend", 'bob', { desc: 'Cannot be Special Summoned. Neither player can activate monster effects.' });
  assert.equal(monsterEffectsBlocked(mon('Any', 'ann'), [board(), b]).name, "Majesty's Fiend");
  assert.equal(monsterEffectsBlocked(card('Pot', 'Spell Card', 'Normal', '', 'ann'), [board(), b]), null);
});

test('Photon Thrasher can\'t attack with another monster; Marauding Captain guards other Warriors', () => {
  const mine = board(), theirs = board();
  mine.m1[1] = mon('Photon Thrasher', 'ann', { desc: 'Cannot attack if you control another monster.' });
  assert.deepEqual(attackProblems({ attacker: mine.m1[1], attackerIndex: 1, mine, theirs, turn: 3 }), []);
  mine.m1[2] = mon('Friend', 'ann');
  assert.match(attackProblems({ attacker: mine.m1[1], attackerIndex: 1, mine, theirs, turn: 3 }).join(' '), /another monster/);
  const attacker = mine.m1[2];
  theirs.m1[1] = mon('Marauding Captain', 'bob', { desc: 'Your opponent cannot target Warrior monsters for attacks, except this one.' });
  theirs.m1[2] = mon('Warrior friend', 'bob');
  theirs.m1[3] = mon('Dragon friend', 'bob', { race: 'Dragon' });
  assert.match(attackProblems({ attacker, attackerIndex: 2, target: theirs.m1[2], mine, theirs, turn: 3 }).join(' '), /Marauding Captain/);
  assert.deepEqual(attackProblems({ attacker, attackerIndex: 2, target: theirs.m1[3], mine, theirs, turn: 3 }), []);
  assert.deepEqual(attackProblems({ attacker, attackerIndex: 2, target: theirs.m1[1], mine, theirs, turn: 3 }), []);
});

test('King Dragun shields its controller\'s Dragons from the opponent\'s targets', () => {
  const own = board();
  own.m1[1] = mon('King Dragun', 'bob', { race: 'Dragon', desc: '"Lord of D." + "Divine Dragon Ragnarok"\nYour opponent cannot target Dragon monsters with card effects.' });
  own.m1[2] = mon('Dragon', 'bob', { race: 'Dragon' });
  own.m1[3] = mon('Warrior', 'bob');
  assert.equal(canBeTargeted(own.m1[2], { byOwner: false, board: own }), false);
  assert.equal(canBeTargeted(own.m1[2], { byOwner: true, board: own }), true);
  assert.equal(canBeTargeted(own.m1[3], { byOwner: false, board: own }), true);
});

test('Synchro Material limits: Ronintoadin, Debris Dragon, Quickdraw Synchron', () => {
  const synchro = (race, line = '1 Tuner + 1 or more non-Tuner monsters') => ({ name: 'S', type: 'Synchro Monster', race, level: 8, desc: `${line}\nText.` });
  const toad = mon('Ronintoadin', 'ann', { desc: 'Cannot be used as a Synchro Material.' });
  assert.ok(materialBlock(toad, 'synchro', synchro('Dragon')));
  const debris = mon('Debris Dragon', 'ann', { type: 'Tuner Effect Monster', desc: 'Cannot be used as Synchro Material, except for the Synchro Summon of a Dragon monster. The other Synchro Material(s) cannot be Level 4.' });
  assert.equal(materialBlock(debris, 'synchro', synchro('Dragon')), null);
  assert.ok(materialBlock(debris, 'synchro', synchro('Warrior')));
  const quick = mon('Quickdraw Synchron', 'ann', { desc: 'Cannot be used as a Synchro Material, except for the Synchro Summon of a monster that lists a "Synchron" Tuner as material.' });
  assert.equal(materialBlock(quick, 'synchro', synchro('Warrior', '"Junk Synchron" + 1 or more non-Tuner monsters')), null);
  assert.ok(materialBlock(quick, 'synchro', synchro('Warrior')));
  const four = mon('Level 4', 'ann', { level: 4 });
  assert.match(otherMaterialProblems([debris, four], levelOf).join(' '), /can't be Level 4/);
  assert.deepEqual(otherMaterialProblems([debris, mon('Level 3', 'ann', { level: 3 })], levelOf), []);
});

test('Ra\'s Disciple can only be Tributed for the Egyptian Gods', () => {
  const disciple = mon("Ra's Disciple", 'ann', { desc: 'Cannot be Tributed, except for the Tribute Summon of "Slifer the Sky Dragon", "Obelisk the Tormentor", or "The Winged Dragon of Ra".' });
  assert.equal(tributeBlock(disciple, 'summon', { name: 'Obelisk the Tormentor' }), null);
  assert.ok(tributeBlock(disciple, 'summon', { name: 'Summoned Skull' }));
  assert.ok(tributeBlock(disciple, 'effect'));
});

test('The Egyptian Gods\' Normal Summon opens no response window', () => {
  const r = room();
  r.guestBoard.st[1] = card('Bottomless Trap Hole', 'Trap Card', 'Normal', 'When your opponent Summons a monster(s) with 1500 or more ATK: Destroy that monster(s) with 1500 or more ATK, and if you do, banish it.', 'bob', { set: true, setTurn: 1 });
  const next = structuredClone(r);
  next.hostBoard.m1[1] = mon('Obelisk the Tormentor', 'ann', { level: 10, atk: 4000, desc: 'Requires 3 Tributes to Normal Summon (cannot be Normal Set). This card\'s Normal Summon cannot be negated. When Normal Summoned, cards and effects cannot be activated.' });
  assert.equal(applySummonWindow(r, next).duel.pendingSummon, undefined);
  const other = structuredClone(r);
  other.hostBoard.m1[1] = mon('Big', 'ann', { atk: 3000 });
  assert.ok(applySummonWindow(r, other).duel.pendingSummon);
});

// ---- reported in play ----
const HORUS_LV4 = 'Control of this face-up card cannot switch. During the End Phase, if this card destroyed a monster by battle this turn: You can send this face-up card to the GY; Special Summon 1 "Horus the Black Flame Dragon LV6" from your hand or Deck.';
test('Horus the Black Flame Dragon LV4: control of it can\'t switch while it\'s face-up', () => {
  const b = board();
  b.m1[1] = mon('Horus the Black Flame Dragon LV4', 'bob', { race: 'Dragon', desc: HORUS_LV4 });
  b.m1[2] = mon('Other', 'bob');
  assert.deepEqual(swappable(b).map((o) => o.card.name), ['Other']);
  b.m1[1] = { ...b.m1[1], set: true, defensePosition: true };
  assert.equal(swappable(b).length, 2);
  // Change of Heart can't take it either.
  const theirs = board();
  theirs.m1[1] = mon('Horus the Black Flame Dragon LV4', 'bob', { race: 'Dragon', desc: HORUS_LV4 });
  theirs.m1[2] = mon('Other', 'bob');
  const take = { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, target: true }, to: 'field', control: true };
  assert.deepEqual(candidates({ mine: board(), theirs, step: take }).map((o) => o.card.name), ['Other']);
  // An answer naming it anyway switches nothing.
  const r = room();
  r.hostBoard.m1[1] = mon('Mine', 'ann');
  r.guestBoard.m1[1] = mon('Horus the Black Flame Dragon LV4', 'bob', { race: 'Dragon', desc: HORUS_LV4 });
  r.duel.pendingChoice = { kind: 'creatureSwap', by: 'ann', board: 'hostBoard', chooser: 'bob', at: 1, turn: 3, name: 'Creature Swap', mine: { index: 1, id: r.hostBoard.m1[1].id } };
  r.duel.choiceAnswer = { at: 1, by: 'bob', index: 1, id: r.guestBoard.m1[1].id };
  const out = applyCreatureSwap(r, r);
  assert.equal(out.hostBoard.m1[1].name, 'Mine');
  assert.equal(out.guestBoard.m1[1].name, 'Horus the Black Flame Dragon LV4');
});

test('A borrowed monster destroyed by battle goes to its owner\'s graveyard', () => {
  const r = room();
  const frog = mon('Dupe Frog', 'ann', { controlTaken: true, noPositionTurn: 3 });
  r.guestBoard.m1[1] = frog;
  const next = structuredClone(r);
  next.guestBoard.m1[1] = blank();
  next.guestBoard.graveyard = [{ ...frog, exists: false }];
  const out = applyOwnerPiles(r, next);
  assert.deepEqual(out.guestBoard.graveyard, []);
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), ['Dupe Frog']);
  assert.equal(out.hostBoard.graveyard[0].controlTaken, undefined);
  // Through the whole room rules too, and cards already in a pile stay put.
  const again = applyRoomRules(r, next, { writer: 'ann' });
  assert.deepEqual(again.hostBoard.graveyard.map((c) => c.name), ['Dupe Frog']);
  const settled = structuredClone(again);
  settled.guestBoard.graveyard.push(mon('Bob own', 'bob', { exists: false }));
  assert.deepEqual(applyOwnerPiles(again, settled).guestBoard.graveyard.map((c) => c.name), ['Bob own']);
});
