import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, withCount } from '../shared/card-actions.js';
import { findActivationResponses } from '../shared/activation-responses.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const up = (c, user = 'ann', extra = {}) => ({ card: { ...c, exists: true, set: false, defensePosition: false, user, ...extra } });

const HERO_BLAST = { id: 191749, name: 'Hero Blast', type: 'Trap Card', race: 'Normal', desc: 'Target 1 "Elemental HERO" Normal Monster in your Graveyard; add that target to your hand, then if your opponent controls any monsters with ATK less than or equal to that target\'s ATK, destroy 1 of them.' };
const GAIA = { id: 16304628, name: 'Elemental HERO Gaia', type: 'Fusion Monster', frameType: 'fusion', race: 'Warrior', attribute: 'EARTH', level: 6, atk: 2200, def: 2600, desc: '1 "Elemental HERO" monster + 1 EARTH monster\nMust be Fusion Summoned and cannot be Special Summoned by other ways. When this card is Fusion Summoned: Target 1 face-up monster your opponent controls; until the End Phase, its ATK is halved and this card gains the same amount of ATK.' };
const MASK_CHANGE = { id: 21143940, name: 'Mask Change', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 "HERO" monster you control; send it to the GY, also, after that, if it left the field by this effect, Special Summon 1 "Masked HERO" monster from your Extra Deck with the same Attribute that the sent monster had when it was on the field (its original Attribute, if face-down).' };
const SPARKMAN = { id: 20721928, name: 'Elemental HERO Sparkman', type: 'Normal Monster', frameType: 'normal', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1400, desc: 'An Elemental HERO and a warrior of light.' };
const BUBBLEMAN = { id: 79979666, name: 'Elemental HERO Bubbleman', type: 'Effect Monster', race: 'Warrior', attribute: 'WATER', level: 4, atk: 800, def: 1200, desc: '' };
const VAPOR = { id: 50608164, name: 'Masked HERO Vapor', type: 'Fusion Monster', frameType: 'fusion', race: 'Warrior', attribute: 'WATER', level: 6, atk: 2400, def: 2000, desc: 'Must be Special Summoned with "Mask Change". Cannot be destroyed by card effects.' };
const GOKA = { id: 58147549, name: 'Masked HERO Goka', type: 'Fusion Monster', frameType: 'fusion', race: 'Warrior', attribute: 'FIRE', level: 6, atk: 2200, def: 1800, desc: 'Must be Special Summoned with "Mask Change".' };
const cardIn = (slot) => (slot && slot.card ? slot.card : slot);
const mon = (name, atk, id) => ({ id, name, type: 'Normal Monster', race: 'Warrior', attribute: 'DARK', level: 4, atk, def: 1000, desc: '' });

// Carries out an effect's steps the way the duel screen does, picking the first options.
function run(effect, { mine, theirs, extraDeck = [], self }) {
  let lastPicks = [];
  let lastMoved = 0;
  const done = [];
  for (let i = 0; i < effect.steps.length; i++) {
    const step = withCount(effect.steps[i], mine, lastPicks);
    const prev = effect.steps[i - 1];
    if (step.ifDone && prev && prev.do === 'move' && lastMoved === 0) break;
    if (step.do === 'choose') { lastPicks = candidates({ mine, theirs, extraDeck, step, self }).slice(0, 1); continue; }
    const options = step.pick ? candidates({ mine, theirs, extraDeck, step, self }) : [];
    if (step.pick && !options.length) { done.push('nothing'); lastMoved = 0; continue; }
    const picks = step.pick && step.pick.target && lastPicks.length && step.pick.from.every((z) => lastPicks.some((p) => p.zone === z)) ? lastPicks : options.slice(0, step.pick ? step.pick.n || 1 : 0);
    for (const p of picks) if (p.zone === 'deck' || p.zone === 'extraDeck') p.zone = 'taken';
    const r = applyStep({ mine, theirs, step, picks, me: 'ann', opponent: 'bob', position: 'attack', turn: 5, self });
    mine = r.mine; theirs = r.theirs; lastPicks = picks; lastMoved = r.moved || 0;
    done.push(step.do);
  }
  return { mine, theirs, done };
}

test('Hero Blast reads fully', () => {
  const p = parseActions(HERO_BLAST);
  assert.equal(p.left.length, 0);
  assert.equal(p.effects[0].steps.length, 2);
  assert.equal(p.effects[0].steps[1].pick.atkOfLast, true);
});

test('Hero Blast destroys only a monster with ATK up to the returned HERO\'s', () => {
  const mine = board(); mine.graveyard = [{ ...SPARKMAN, user: 'ann' }];
  const theirs = board(); theirs.m1[1] = up(mon('Big', 2000, 1), 'bob'); theirs.m1[2] = up(mon('Small', 1500, 2), 'bob');
  const effect = parseActions(HERO_BLAST).effects[0];
  const step = withCount(effect.steps[1], mine, [{ card: SPARKMAN }]);
  assert.deepEqual(candidates({ mine, theirs, step }).map((o) => o.card.name), ['Small']);
  const none = board(); none.m1[1] = up(mon('Big', 2000, 1), 'bob');
  assert.equal(candidates({ mine, theirs: none, step }).length, 0, 'nothing to destroy: nothing happens');
});

test('Elemental HERO Gaia: when Fusion Summoned, halves a monster and gains the amount', () => {
  const p = parseActions(GAIA);
  const effect = p.effects.find((e) => e.trigger === 'summoned');
  assert.ok(effect, 'its Fusion Summon effect reads');
  assert.equal(effect.how, 'fusion');
  const mine = board(); mine.m1[1] = up(GAIA, 'ann', { summonedTurn: 5 });
  const theirs = board(); theirs.m1[2] = up(mon('Foe', 2500, 3), 'bob');
  const self = { side: 'mine', zone: 'monsters', index: 1, id: GAIA.id, card: mine.m1[1].card };
  const out = run(effect, { mine, theirs, self });
  const foe = cardIn(out.theirs.m1[2]), gaia = cardIn(out.mine.m1[1]);
  assert.equal(foe.setStats.atk, 1250);
  assert.equal(gaia.gainedTurn.atk, 1250);
});

test('Mask Change sends the HERO and Summons the Masked HERO with its Attribute', () => {
  const p = parseActions(MASK_CHANGE);
  assert.equal(p.left.length, 0);
  const effect = p.effects[0];
  const mine = board(); mine.m1[1] = up(BUBBLEMAN);
  const theirs = board();
  const extraDeck = [GOKA, VAPOR];
  const out = run(effect, { mine, theirs, extraDeck, self: null });
  assert.ok(out.mine.graveyard.some((c) => c.name === BUBBLEMAN.name));
  const field = out.mine.m1.map(cardIn).filter((c) => c && c.exists).map((c) => c.name);
  assert.deepEqual(field, ['Masked HERO Vapor']);
});

test('Mask Change is offered against Sakuretsu Armor in your turn', () => {
  const room = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 5, turnPlayer: 'ann', phase: 'battle' } };
  room.hostBoard.hand = [{ ...MASK_CHANGE, user: 'ann' }];
  room.hostBoard.m1[1] = up(BUBBLEMAN);
  const pending = { kind: 'trap', by: 'bob', board: 'guestBoard', name: 'Sakuretsu Armor', zone: 'spelltraps' };
  const options = findActivationResponses({ board: room.hostBoard, duel: room.duel, pending, room });
  assert.deepEqual(options.map((o) => o.card.name), ['Mask Change']);
});

test('"send it to the GY" only reads when that is the whole clause', () => {
  const p = parseActions({ id: 73148972, name: 'Ruthless Denial', type: 'Spell Card', race: 'Normal', desc: 'Select 1 monster you control and send it to the Graveyard, and send 1 random card in your opponent\'s hand to the Graveyard.' });
  assert.equal(p.effects.length, 0);
  assert.equal(p.left.length, 1, 'left for you to do, not half carried out');
});
