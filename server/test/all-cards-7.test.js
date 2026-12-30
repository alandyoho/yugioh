// Batch 55 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { detachFromChosen } from '../shared/xyz.js';
import { lockProblems } from '../shared/turn-locks.js';
import { tributeBlock, tributeRule } from '../shared/restrictions.js';
// The phone's code (src/utils/tribute.js) is next to the server in the repository, not on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const { canSkipTributes, tributesNeeded, tributeWorth } = tribute || {};

let id = 9500;
const card = (name, more = {}) => ({ id: ++id, uid: `b${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const trap = (name) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', set: true });
const seen = (before, after, name) => findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);
const attack = (mine, foe, target) => {
  const before = room(mine, board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(before);
  after.duel.pendingAttack = { by: 'kaiba', attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, attackerName: foe.name, status: 'declared', ...(target ? { targetId: target.id, targetUid: target.uid, targetIndex: 1 } : { direct: true }) };
  return [before, after];
};
const foe = () => card('Foe', { user: 'kaiba' });

test('Battle Instinct and Morphtronics, Scramble! answer a direct attack', () => {
  for (const name of ['Battle Instinct', 'Morphtronics, Scramble!']) {
    assert.equal(seen(...attack(board({ s: [trap(name)] }), foe(), null), name).length, 1, name);
    const mine = card('Kuriboh');
    assert.equal(seen(...attack(board({ m: [mine], s: [trap(name)] }), foe(), mine), name).length, 0, name);
  }
});

test('Karakuri Klock needs a Defense Position Karakuri monster to be attacked', () => {
  const offered = (more) => { const mine = card('Karakuri Ninja', more); return seen(...attack(board({ m: [mine], s: [trap('Karakuri Klock')] }), foe(), mine), 'Karakuri Klock').length; };
  assert.deepEqual([offered({ defensePosition: true }), offered({}), offered({ defensePosition: true, set: true })], [1, 0, 0]);
});

test('Bujingi Crow is offered from the hand and finds the attacker', () => {
  const mine = card('Bujin Yamato', { race: 'Beast-Warrior' }), other = card('Kuriboh');
  const hand = [card('Bujingi Crow', { exists: false })];
  const [before, after] = attack(board({ m: [mine], hand }), foe(), mine);
  const [found] = seen(before, after, 'Bujingi Crow');
  assert.ok(found, 'offered');
  assert.deepEqual(found.effect.steps.map((s) => s.do), ['move', 'choose', 'negateAttack', 'lp']);
  assert.equal(seen(...attack(board({ m: [other], hand }), foe(), other), 'Bujingi Crow').length, 0);
});

test('Genex Solar sees another face-up Genex monster go to the graveyard', () => {
  const hits = (name, more) => {
    const lost = card(name, more), before = room(board({ m: [card('Genex Solar'), lost] }), board()), after = structuredClone(before);
    after.hostBoard.m1[2] = gone; after.hostBoard.graveyard = [{ ...lost, exists: false, set: false }];
    return seen(before, after, 'Genex Solar').length;
  };
  assert.deepEqual([hits('Genex Neutron'), hits('Genex Neutron', { set: true }), hits('Kuriboh')], [1, 0, 0]);
});

test('Defenders Intersect turns Defense Position monsters up and picks only the opponent\'s', () => {
  const { steps } = parseActions(trap('Defenders Intersect')).effects[0];
  const theirs = board({ m: [card('Attack', { user: 'kaiba' }), card('Hidden', { user: 'kaiba', set: true, defensePosition: true })] });
  const mine = board({ m: [card('Mine', { defensePosition: true })] });
  const picks = candidates({ mine, theirs, step: steps[0] });
  assert.deepEqual(picks.map((p) => p.card.name), ['Hidden']);
  const out = applyStep({ mine, theirs, step: steps[0], picks, me: 'yugi', opponent: 'kaiba', turn: 3 });
  const c = out.theirs.m1[2].card || out.theirs.m1[2];
  assert.deepEqual([!!c.set, !!c.defensePosition], [false, false]);
});

test('Steelswarm Genome counts as 2 Tributes only for a Steelswarm monster', { skip: !tribute }, () => {
  const genome = card('Steelswarm Genome', { desc: 'This card can be treated as 2 Tributes for the Tribute Summon of a "Steelswarm" monster.' });
  assert.deepEqual(['Steelswarm Caucastag', 'Summoned Skull'].map((n) => tributeWorth(genome, card(n, { level: 8 }))), [2, 1]);
});

test('The Lovers follows its coin: 2 Tributes on heads, no Arcana Force Tribute Summons on tails', { skip: !tribute }, () => {
  const desc = 'When this card is Summoned, toss a coin: \u25cf Heads: This card can be treated as 2 Tributes for the Tribute Summon of an "Arcana Force" monster. \u25cf Tails: You cannot Tribute Summon "Arcana Force" monsters.';
  const lovers = (arcana) => card('Arcana Force VI - The Lovers', { desc, arcana });
  const big = card('Arcana Force XXI - The World', { level: 8 });
  assert.deepEqual([lovers('heads'), lovers('tails'), lovers()].map((c) => tributeWorth(c, big)), [2, 1, 1]);
  const stopped = (arcana, summoned) => lockProblems(room(board({ m: [lovers(arcana)] }), board()), 'yugi', { kind: 'normal', card: summoned }).filter((p) => /Lovers/.test(p)).length;
  assert.deepEqual([stopped('tails', big), stopped('heads', big), stopped('tails', card('Summoned Skull', { level: 6 }))], [1, 0, 0]);
});

test('a material can be detached from a monster on either side', () => {
  const xyz = (user) => card('Number 39: Utopia', { user, type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [card('A'), card('B')] });
  const mine = board({ m: [xyz('yugi')] }), theirs = board({ m: [gone, xyz('kaiba')] });
  const { steps } = parseActions(card('Overlay Owl')).effects[0];
  const picks = candidates({ mine, theirs, step: steps[1] });
  assert.deepEqual(picks.map((p) => p.side), ['mine', 'theirs']);
  const out = detachFromChosen({ mine, theirs, side: 'theirs', index: picks[1].index, taken: [1] });
  assert.deepEqual([out.theirs.m1[2].xyzMaterials.map((c) => c.name), out.theirs.graveyard.map((c) => c.name), out.mine.m1[1].xyzMaterials.length, out.mine.graveyard.length], [['A'], ['B'], 2, 0]);
});

test('monsters that need certain Tributes only take those', { skip: !tribute }, () => {
  const testament = card('Testament of the Arcane Lords', { level: 10, desc: 'This card must be Tribute Summoned by Tributing 3 Spellcaster-Type monsters on your side of the field.' });
  const victory = card('Victory Dragon', { level: 8, desc: 'To Tribute Summon this card, you must Tribute 3 Dragon-Type monsters.' });
  const ulevo = card('Ulevo', { level: 10, desc: 'This card must be Tribute Summoned by offering 3 Winged Beast-Type monsters on your side of the field as Tributes.' });
  const commando = card('Flamvell Commando', { level: 6, desc: 'This card can only be Normal Summoned by Tributing 1 "Flamvell" monster you control.' });
  const troposphere = card('Troposphere', { level: 6, desc: 'If you Tribute Summon this card, the Tribute must be Winged Beast-Type.' });
  assert.deepEqual([testament, victory, ulevo, commando, troposphere].map(tributesNeeded), [3, 3, 3, 1, 1]);
  assert.deepEqual([testament, victory, ulevo, commando, troposphere].map(tributeRule), [{ race: 'Spellcaster' }, { race: 'Dragon' }, { race: 'Winged Beast' }, { named: 'Flamvell' }, { race: 'Winged Beast' }]);
  assert.equal(tributeBlock(card('A', { race: 'Spellcaster' }), 'summon', testament), null);
  assert.match(tributeBlock(card('A', { race: 'Dragon' }), 'summon', testament), /Spellcaster/);
  assert.match(tributeBlock(card('Kuriboh'), 'summon', commando), /Flamvell/);
  assert.equal(tributeBlock(card('Kuriboh'), 'summon', { ...troposphere, setting: true }), null);
});

test('Normal Summons without Tributing follow their conditions', { skip: !tribute }, () => {
  const skip = (text, mine, theirs = board()) => canSkipTributes(card('X', { level: 6, desc: `If ${text}, you can Normal Summon this card without Tributing.` }), mine, theirs);
  const serpent = board({ m: [card('S', { race: 'Sea Serpent' })] }), gate = board({ m: [card('Genex Controller')] }), trapped = board({ s: [trap('T')] });
  assert.deepEqual([skip('you control a face-up Sea Serpent-Type monster', serpent), skip('you control a face-up Sea Serpent-Type monster', gate)], [true, false]);
  assert.deepEqual([skip('you control a face-up "Genex Controller"', gate), skip('you control a face-up "Genex Controller"', serpent)], [true, false]);
  const bounzer = 'your opponent controls a card and you control no cards';
  assert.deepEqual([skip(bounzer, board(), trapped), skip(bounzer, trapped, trapped), skip(bounzer, board(), board())], [true, false, false]);
});

test('Parallel Selection waits for a Synchro Monster destroyed by the opponent', () => {
  const hits = (more, byOpponent) => {
    const lost = card('Lost', more), before = room(board({ m: [lost], s: [trap('Parallel Selection')], banishedZone: [card('Dark Hole', { type: 'Spell Card', race: 'Normal' })] }), board()), after = structuredClone(before);
    after.hostBoard.m1[1] = gone;
    after.hostBoard.graveyard = [{ ...lost, exists: false, destroyedTurn: 3, left: { turn: 3, by: byOpponent ? 'kaiba' : 'yugi', to: 'graveyard' } }];
    return seen(before, after, 'Parallel Selection').length;
  };
  assert.equal(hits({ type: 'Synchro Monster', frameType: 'synchro' }, true), 1);
  assert.equal(hits({}, true), 0);
  assert.equal(hits({ type: 'Synchro Monster', frameType: 'synchro' }, false), 0);
});
