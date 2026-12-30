// Batch 59 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, ownNeedsProblem, matchesFilter, candidates, declaredFilter, DECLARED } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { lockProblems } from '../shared/turn-locks.js';
import { applyBanishOnLeaveRule } from '../src/rules.js';
import { turnLocksOf } from '../shared/turn-locks.js';
import { applyRestrictions, attackProblems, materialBlock } from '../shared/restrictions.js';
import { counterRules } from '../shared/counters.js';
import { endPhaseReturn } from '../shared/card-actions.js';
const tribute = await import('../../src/utils/tribute.js').catch(() => null);

let id = 9950;
const card = (name, more = {}) => ({ id: ++id, uid: `d${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const seen = (before, after, name) => findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const step = (name, effect, k) => parseActions(card(name)).effects[effect].steps[k];
const count = (st, mine, theirs, self = null) => withCount(st, mine, [], 0, null, { theirs, self, turn: 3 });
const up = (b, i) => { const s = b.m1[i]; return s.card || s; };

test('counts read from what a card had when it left', () => {
  const [e] = parseActions(card('Bujintei Tsukuyomi')).effects.filter((x) => x.ownNeeds && x.ownNeeds.hadMaterials);
  const self = card('Bujintei Tsukuyomi', { left: { turn: 3, materials: [{ name: 'A' }, { name: 'B' }] } });
  assert.equal(count(e.steps[0], board(), board(), self).pick.n, 2);
  assert.equal(ownNeedsProblem(e, board(), self, { turn: 3 }), null);
  assert.ok(ownNeedsProblem(e, board(), card('Bujintei Tsukuyomi', { left: { turn: 3, materials: [] } }), { turn: 3 }));
});

test("Endless Decay and Ghostrick Ghoul work their ATK out from the board", () => {
  const decay = count(step('Endless Decay', 0, 0), board(), board({ lifePoints: 5001 }));
  assert.equal(decay.set.atk, 2501);
  const mine = board({ m: [card('Ghostrick Ghoul', { atk: 1200 }), card('Ghostrick Specter', { atk: 600 }), card('Kuriboh', { atk: 300 })] });
  const ghoul = parseActions(card('Ghostrick Ghoul')).effects.find((e) => e.steps.some((s) => s.sumOriginal));
  assert.equal(count(ghoul.steps[1], mine, board({ m: [card('Ghostrick Stein', { atk: 1600, set: true })] })).set.atk, 1800);
});

test('filters: a monster you own on their side, and one from the Extra Deck', () => {
  assert.equal(matchesFilter(card('A', { controlTaken: true }), { taken: true }), true);
  assert.equal(matchesFilter(card('A'), { taken: true }), false);
  const xyz = { type: 'XYZ Monster', frameType: 'xyz', specialSummoned: true };
  assert.deepEqual([{}, { summonedFrom: 'graveyard' }, { specialSummoned: false }].map((more) => matchesFilter(card('X', { ...xyz, ...more }), { fromExtra: true })), [true, false, false]);
  assert.equal(matchesFilter(card('Sphere of Chaos', { attribute: 'DARK', desc: 'While this card is face-up on the field, its Attribute is also treated as LIGHT.' }), { attribute: 'LIGHT' }), true);
  assert.deepEqual(declaredFilter({ kind: DECLARED }, 'trap'), { kind: 'trap' });
});

test('Lemuria raises Levels by how many WATER monsters you control', () => {
  const mine = board({ m: [card('A', { attribute: 'WATER' }), card('B', { attribute: 'WATER', level: 2 }), card('C')] });
  const s = step('Lemuria, the Forgotten City', 0, 0);
  const picks = candidates({ mine, theirs: board(), mainDeck: [], extraDeck: [], step: s });
  const r = applyStep({ mine, theirs: board(), step: s, picks, me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual([1, 2, 3].map((i) => up(r.mine, i).levelNow || up(r.mine, i).level), [6, 4, 4]);
});

// One attack that has just ended: mine attacked theirs, and `lost` says which of them went to the graveyard.
const fought = (mine, theirs, lost, extra = {}) => {
  const before = room(board({ m: [mine], ...extra }), board({ m: [theirs] }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: mine.id, attackerUid: mine.uid, attackerIndex: 1, attackerName: mine.name, status: 'accepted', targetId: theirs.id, targetUid: theirs.uid, targetIndex: 1 } });
  const after = structuredClone(before);
  delete after.duel.pendingAttack;
  for (const [side, c] of [['hostBoard', mine], ['guestBoard', theirs]]) if (lost.includes(c)) { after[side].m1[1] = gone; after[side].graveyard = [{ ...c, exists: false, geminiActive: undefined }]; }
  return [before, after];
};

test('Gemini Trap Hole hears only a Gemini monster being treated as an Effect Monster', () => {
  const on = (more) => { const g = card('Gemini Elf', more), f = foe(); return seen(...fought(g, f, [g], { s: [card('Gemini Trap Hole', { type: 'Trap Card', frameType: 'trap', race: 'Normal', set: true })] }), 'Gemini Trap Hole').length; };
  assert.deepEqual([on({ geminiActive: true }), on({})], [1, 0]);
});

test('Sword Master comes out only if the monster your Warrior attacked is still there', () => {
  const on = (more, dies) => { const w = card('Marauding Captain', more), f = foe(); return seen(...fought(w, f, dies ? [f] : [], { hand: [card('Sword Master', { exists: false })] }), 'Sword Master').length; };
  assert.deepEqual([on({}, false), on({}, true), on({ race: 'Fiend' }, false)], [1, 0, 0]);
});

test('Des Volstgalph gains ATK for Normal and Quick-Play Spells', () => {
  const on = (race) => { const before = room(board({ m: [card('Des Volstgalph')] }), board()), after = structuredClone(before); after.guestBoard.st[1] = card('Pot', { type: 'Spell Card', frameType: 'spell', race, user: 'kaiba' }); return seen(before, after, 'Des Volstgalph').length; };
  assert.deepEqual([on('Normal'), on('Quick-Play'), on('Continuous')], [1, 1, 0]);
});

test("Worm Solid destroys a Spell or Trap after the attacker's controller takes damage", () => {
  const on = (damage) => { const w = card('Worm Solid', { defensePosition: true, def: 1600 }), f = foe(); const [before, after] = fought(w, f, []); for (const r of [before]) r.duel.pendingAttack = { by: 'kaiba', attackerId: f.id, attackerUid: f.uid, attackerIndex: 1, attackerName: 'Foe', status: 'accepted', targetId: w.id, targetUid: w.uid, targetIndex: 1 }; after.guestBoard.lifePoints = 8000 - damage; return seen(before, after, 'Worm Solid').length; };
  assert.deepEqual([on(100), on(0)], [1, 0]);
});

test('Degenerate Circuit banishes monsters that would return to the hand', () => {
  const m = card('Traveler');
  const play = (s) => { const before = room(board({ m: [m], s }), board()), after = structuredClone(before); after.hostBoard.m1[1] = gone; after.hostBoard.hand = [{ ...m, exists: false }]; const r = applyBanishOnLeaveRule(before, after); return [r.hostBoard.hand.length, r.hostBoard.banishedZone.length]; };
  const circuit = (more) => card('Degenerate Circuit', { type: 'Trap Card', frameType: 'trap', race: 'Continuous', ...more });
  assert.deepEqual([play([circuit()]), play([circuit({ set: true })]), play([])], [[0, 1], [1, 0], [1, 0]]);
});

test('Bujingi Peacock leaves only "Bujin" cards usable', () => {
  const r = room(board(), board(), { locks: [{ by: 'yugi', turn: 3, kind: 'onlyNamedActivations', named: 'Bujin', source: 'Bujingi Peacock' }] });
  const ask = (name) => lockProblems(r, 'yugi', { kind: 'activate', card: card(name) }).length;
  assert.deepEqual([ask('Bujin Yamato'), ask('Kuriboh')], [0, 1]);
});

test('Gravity Behemoth without Tributes, and "Blackwing" Traps from the hand', { skip: !tribute }, () => {
  const { canSkipTributes, handTrapCondition } = tribute || {};
  const b = card('Gravity Behemoth', { level: 6, desc: 'If it is not the first turn of the Duel and there are no cards on the field, you can Normal Summon this card without Tributing.' });
  assert.deepEqual([canSkipTributes(b, board(), board(), 2), canSkipTributes(b, board(), board(), 1), canSkipTributes(b, board(), board({ m: [foe()] }), 2)], [true, false, false]);
  const sonic = card('Black Sonic', { desc: 'If you control exactly 3 "Blackwing" monsters (and no other monsters), you can activate this card from your hand.' });
  const bw = () => card('Blackwing - Bora the Spear');
  assert.deepEqual([handTrapCondition(sonic, board({ m: [bw(), bw(), bw()] })), handTrapCondition(sonic, board({ m: [bw(), bw(), bw(), card('Dog')] })), handTrapCondition(sonic, board({ m: [bw(), bw()] })), handTrapCondition(card('Infinite'), board())], [true, false, false, true]);
});

test('the B.E.S. ships lose a counter after every battle, direct attacks too, and are destroyed with none', () => {
  const after = (counters, direct) => {
    const ship = card('B.E.S. Big Core', { counters, desc: 'At the end of the Damage Step, if this card battled: Remove 1 counter from this card. If you cannot, destroy it.' }), f = foe();
    const [b, a] = fought(ship, f, []);
    if (direct) { b.duel.pendingAttack = { ...b.duel.pendingAttack, targetId: null, targetUid: null, targetIndex: null, direct: true }; }
    return seen(b, a, 'B.E.S. Big Core').map((t) => t.effect.steps[0].do);
  };
  assert.deepEqual([after(3, false), after(1, true), after(0, false), after(0, true)], [['uncounter'], ['uncounter'], ['move'], ['move']]);
});

test('Satellite Cannon goes back to 0 after attacking, not after being attacked; Ape Fighter only if it stayed home', () => {
  const cannon = card('Satellite Cannon', { atk: 0, gained: { atk: 3000, def: 0 }, desc: 'If this card attacks, this increased ATK returns to 0, after damage calculation.' });
  assert.equal(seen(...fought(cannon, foe(), []), 'Satellite Cannon').length, 1);
  const [b, a] = fought(cannon, foe(), []); b.duel.pendingAttack = { ...b.duel.pendingAttack, by: 'kaiba', attackerId: b.guestBoard.m1[1].id, attackerUid: b.guestBoard.m1[1].uid, targetId: cannon.id, targetUid: cannon.uid };
  assert.equal(seen(b, a, 'Satellite Cannon').length, 0);
  const needs = { ownNeeds: { attackedNow: false } };
  assert.equal(ownNeedsProblem(needs, board(), card('Ape Fighter'), { turn: 3 }), null);
  assert.ok(ownNeedsProblem(needs, board(), card('Ape Fighter', { attackedTurn: 3 }), { turn: 3 }));
});

test('limits on a turn: read from the text, and they stop the right things', () => {
  const lib = { 'Backup Warrior': 'You cannot Synchro Summon the turn you Special Summon this card.', 'Spellbook Library of the Crescent': 'You cannot activate any Spell Cards the turn you activate this card, except "Spellbook" Spell Cards.', 'Masked Chameleon': 'You cannot Special Summon any other monsters, except from the Extra Deck, during the turn you activate this effect.', 'Parallel World Fusion': 'You cannot Special Summon monsters except by this card\'s effect, during the turn you activate this card.' };
  const locksOf = (n) => turnLocksOf(card(n, { desc: lib[n] })).map(({ when, ...l }) => ({ ...l, by: 'yugi', turn: 3, source: n }));
  const ask = (n, action) => lockProblems(room(board(), board(), { locks: locksOf(n) }), 'yugi', action).length;
  const synchro = card('Stardust', { type: 'Synchro Monster', frameType: 'synchro' });
  const spellCard = (n) => card(n, { type: 'Spell Card', frameType: 'spell', race: 'Normal' });
  assert.deepEqual([ask('Backup Warrior', { kind: 'special', card: synchro, from: 'extraDeck' }), ask('Backup Warrior', { kind: 'special', card: synchro, from: 'graveyard' })], [1, 0]);
  assert.deepEqual([ask('Spellbook Library of the Crescent', { kind: 'activate', card: spellCard('Pot of Greed') }), ask('Spellbook Library of the Crescent', { kind: 'activate', card: spellCard('Spellbook of Secrets') }), ask('Spellbook Library of the Crescent', { kind: 'activate', card: card('Kuriboh') })], [1, 0, 0]);
  // It can't be activated after a Spell that isn't a "Spellbook" one either.
  const library = card('Spellbook Library of the Crescent', { type: 'Spell Card', frameType: 'spell', desc: lib['Spellbook Library of the Crescent'] });
  const late = (n) => { const c = spellCard(n); return lockProblems(room(board({ graveyard: [{ ...c, exists: false }] }), board(), { did: { turn: 3, yugi: { activated: [c.id] } } }), 'yugi', { kind: 'activate', card: library }).length; };
  assert.deepEqual([late('Pot of Greed'), late('Spellbook of Secrets')], [1, 0]);
  assert.deepEqual([ask('Masked Chameleon', { kind: 'special', card: card('Kuriboh'), from: 'hand' }), ask('Masked Chameleon', { kind: 'special', card: synchro, from: 'extraDeck' }), ask('Masked Chameleon', { kind: 'special', card: card('Kuriboh'), from: 'graveyard', using: { name: 'Masked Chameleon' } })], [1, 0, 0]);
  assert.deepEqual(locksOf('Parallel World Fusion').map((l) => [l.kind, l.except]), [['noSpecialSummon', undefined]]);
  const lion = room(board(), board(), { locks: [{ by: 'yugi', turn: 3, kind: 'noSummonNamed', names: ['Kuriboh'], source: 'Lion Emperor' }] });
  assert.deepEqual(['Kuriboh', 'Winged Kuriboh'].map((n) => lockProblems(lion, 'yugi', { kind: 'normal', card: card(n) }).length), [1, 0]);
});

test('Hero Ring, Sauropod Brachion, Chaos Goddess, Colosseum and Yamato-no-Kami', () => {
  const worn = card('Marauding Captain');
  const ring = card('Hero Ring', { type: 'Trap Card', frameType: 'trap', race: 'Normal', equippedTo: { board: 'guestBoard', index: 1, id: worn.id, uid: worn.uid } });
  const no = (atk) => { const a = card('Attacker', { atk }); return attackProblems({ attacker: a, attackerIndex: 1, target: worn, mine: board({ m: [a] }), theirs: board({ m: [worn], s: [ring] }), turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).filter((p) => /Hero Ring/.test(p)).length; };
  assert.deepEqual([no(1900), no(1800)], [1, 0]);
  const dino = card('Sauropod Brachion', { def: 3000, defensePosition: true, desc: 'If this card is attacked, any battle damage your opponent takes from that battle is doubled.' });
  assert.equal(applyRestrictions({ damageToDefender: 0, damageToAttacker: 500, notes: [] }, foe(), dino, { attackerBoard: board(), defenderBoard: board({ m: [dino] }), turn: 3 }).damageToAttacker, 1000);
  assert.ok(materialBlock(card('Dark', { noSynchroTurn: 1e6 }), 'synchro', card('X')));
  assert.deepEqual(counterRules(card('Colosseum - Cage of the Gladiator Beasts', { desc: "Place 1 Counter on this card each time a monster is Special Summoned from either player's Deck." })).map((r) => [r.on, r.how, r.from, r.n]), [['summon', 'special', 'deck', 1]]);
  assert.equal(endPhaseReturn({ desc: "This card returns to its owner's hand during the End Phase of the turn it is Special Summoned." }), 'spiritSpecial');
});
