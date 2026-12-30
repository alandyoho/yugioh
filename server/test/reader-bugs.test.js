import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, limitKey } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 9100;
const mon = (name, user, desc = '', extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, desc, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1 } });

const DESTROYED = 'If this card is destroyed and sent to the GY: Draw 1 card.';

test('"destroyed and sent to the GY" needs a destruction: a Tribute does not count', () => {
  const card = mon('Destroyed Draw', 'ann', DESTROYED);
  const [e] = parseActions(card).effects;
  assert.equal(e.trigger, 'graveyard');
  assert.ok(e.destroyed, 'the trigger keeps "destroyed"');
  const before = room();
  before.hostBoard.m1[1] = card;
  const tributed = structuredClone(before);
  tributed.hostBoard.m1[1] = blank();
  tributed.hostBoard.graveyard = [{ ...card, exists: false }];
  assert.equal(findTriggers(before, tributed, { me: 'ann', board: 'hostBoard' }).length, 0);
});

test('a card destroyed by an effect is marked, and its trigger is offered', () => {
  const card = mon('Destroyed Draw', 'ann', DESTROYED);
  const before = room();
  before.hostBoard.m1[1] = card;
  const [raigeki] = parseActions({ id: 1, name: 'Raigeki', type: 'Spell Card', race: 'Normal', desc: 'Destroy all monsters your opponent controls.' }).effects;
  const step = raigeki.steps[0];
  const picks = candidates({ mine: before.guestBoard, theirs: before.hostBoard, step });
  const r = applyStep({ mine: before.guestBoard, theirs: before.hostBoard, step, picks, me: 'bob', opponent: 'ann', turn: 3 });
  assert.equal(r.theirs.graveyard[0].destroyedTurn, 3);
  const after = structuredClone(before);
  after.hostBoard = r.theirs;
  after.guestBoard = r.mine;
  assert.equal(findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).length, 1);
});

test('"activate 1 of these effects": the lead sentence\'s "Once per turn" covers both', () => {
  const p = parseActions({ id: 2, name: 'Daigusto Emeral', type: 'XYZ Monster', race: 'Rock',
    desc: '2 Level 4 monsters\nOnce per turn: You can detach 1 material from this card, then activate 1 of these effects.\n● Target 3 monsters in your GY; shuffle all 3 into the Deck, then draw 1 card.\n● Target 1 non-Effect Monster in your GY; Special Summon that target.' });
  assert.equal(p.effects.length, 2);
  const card = { name: 'Daigusto Emeral' };
  const self = { zone: 'monsters', index: 1 };
  const keys = p.effects.map((e) => limitKey(card, e, self));
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
});

test('"destroy that target, and ..." is not read as just "destroy that target"', () => {
  const p = parseActions({ id: 3, name: 'Destroy And Damage Test', type: 'Spell Card', race: 'Normal',
    desc: 'Tribute 1 "Elemental HERO Bladedge", then target 1 monster your opponent controls; destroy that target and inflict damage to your opponent equal to that target\'s original ATK.' });
  assert.ok(p.left.length > 0, 'the unread damage is left for the player');
});

test('"banish it until your next Standby Phase": it comes back', () => {
  const [e] = parseActions({ id: 4, name: 'Wind-Up Rabbit', type: 'Effect Monster', race: 'Beast',
    desc: 'Once per turn: You can target 1 "Wind-Up" monster you control; banish it until your next Standby Phase.' }).effects;
  assert.deepEqual(e.steps[0].comesBack, { when: 'standby', keepPosition: true });
});

test('two-word Types: "Tribute 1 Winged Beast monster"', () => {
  const p = parseActions({ id: 5, name: 'Icarus Test', type: 'Spell Card', race: 'Normal', desc: 'Tribute 1 Winged Beast monster; draw 2 cards.' });
  assert.equal(p.left.length, 0);
  assert.equal(p.effects[0].steps[0].pick.filter.race, 'Winged Beast');
});
