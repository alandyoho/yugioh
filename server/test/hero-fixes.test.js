// Reported from a duel with a HERO Deck: Gemini monsters, Bubbleman and Masked HERO Acid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, matchesFilter, parseActions } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = `c${nextId++}`; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1900, def: 1300, desc: 'x', exists: true, set: false, user: 'yugi', ...more }; };
const alius = (more = {}) => mon('Elemental HERO Neos Alius', { type: 'Gemini Effect Monster', ...more });
const board = ({ m = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: Array.from({ length: 7 }, empty), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard: board(), duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1 } });
const count = (from, filter, mine, mainDeck = []) => candidates({ step: { do: 'move', pick: { from: [from], side: 'mine', filter: { kind: 'monster', ...filter }, n: 1 } }, mine, theirs: board(), mainDeck }).length;

test('a Gemini monster is a Normal Monster face-up on the field and in the graveyard only', () => {
  const normal = { frame: 'normal' }, nonEffect = { notFrame: 'effect' }, gone = alius({ exists: false });
  for (const filter of [normal, nonEffect]) {
    assert.equal(count('monsters', filter, board({ m: [alius()] })), 1);
    assert.equal(count('graveyard', filter, board({ graveyard: [gone] })), 1);
    assert.equal(count('graveyard', filter, board({ graveyard: [{ ...gone, geminiActive: true }] })), 1);
    assert.equal(count('monsters', filter, board({ m: [alius({ geminiActive: true })] })), 0);
    assert.equal(count('monsters', filter, board({ m: [alius({ set: true })] })), 0);
    assert.equal(count('hand', filter, board({ hand: [gone] })), 0);
    assert.equal(count('banished', filter, board({ banishedZone: [gone] })), 0);
    assert.equal(count('deck', filter, board(), [gone]), 0);
    assert.equal(count('monsters', filter, board({ m: [mon('Plain Effect')] })), 0);
  }
  // Effect Veiler can't choose it until it's Gemini Summoned; it's still a Gemini monster.
  assert.deepEqual([alius(), alius({ geminiActive: true })].map((c) => matchesFilter(c, { frame: 'effect' })), [false, true]);
  assert.equal(matchesFilter(alius(), { frame: 'gemini' }), true);
});

test('Bubbleman is offered only with no other cards on your field or in your hand', () => {
  const bubble = mon('Elemental HERO Bubbleman', { desc: 'If this is the only card in your hand, you can Special Summon it (from your hand). When this card is Summoned: You can draw 2 cards. You must control no other cards and have no cards in your hand to activate and to resolve this effect.' });
  const offered = (m = [], hand = []) => findTriggers(room(board({ m: [empty(), ...m], hand: [{ ...bubble, exists: false }, ...hand] })), room(board({ m: [bubble, ...m], hand })), { me: 'yugi', board: 'hostBoard' }).length;
  assert.equal(offered(), 1);
  assert.equal(offered([alius()]), 0);
  assert.equal(offered([], [mon('H', { exists: false })]), 0);
});

test('Masked HERO Acid is offered when Special Summoned', () => {
  const acid = mon('Masked HERO Acid', { type: 'Fusion Monster', frameType: 'fusion', specialSummoned: true });
  const found = findTriggers(room(board()), room(board({ m: [acid] })), { me: 'yugi', board: 'hostBoard' });
  assert.equal(found.length, 1);
  const [clear, weaken] = parseActions(acid).effects[0].steps;
  assert.deepEqual([clear.destroy, clear.pick.all, clear.pick.side], [true, true, 'theirs']);
  assert.deepEqual([weaken.atk, weaken.pick.all, weaken.pick.side, weaken.ifDone], [-300, true, 'theirs', true]);
});

test('only an Extra Deck monster with nothing but its materials counts as having no effect', async () => {
  const { onlyMaterials } = await import('../scripts/coverage-report.js');
  assert.equal(onlyMaterials('"Blue-Eyes White Dragon" + "Blue-Eyes White Dragon"'), true);
  assert.equal(onlyMaterials('1 Tuner + 1 or more non-Tuner monsters'), true);
  assert.equal(onlyMaterials('Must be Special Summoned with "Mask Change". When this card is Special Summoned: Destroy it.'), false);
  assert.equal(onlyMaterials('"A" + "B"\nThis card can attack your opponent directly.'), false);
});
