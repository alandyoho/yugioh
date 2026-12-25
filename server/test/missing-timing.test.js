import test from 'node:test';
import assert from 'node:assert/strict';
import { findTriggers, optionalWhen } from '../shared/triggers.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
const DUPE = 'This card\'s name becomes "Des Frog" while it is on the field. Monsters your opponent controls cannot target monsters for attacks, except this one. When this card is sent from the field to the Graveyard: You can add 1 "Frog" monster from your Deck or Graveyard to your hand, except "Dupe Frog".';
const IF_SENT = 'If this card is sent from the field to the GY: Draw 1 card.';
const mon = (name, id, desc, user = 'yugi', extra = {}) => ({ name, id, desc, type: 'Effect Monster', race: 'Aqua', attribute: 'WATER', level: 2, atk: 100, def: 2000, exists: true, user, ...extra });
const room = () => ({ host: 'yugi', opponent: 'bot', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'bot', phase: 'main1', log: [], startedAt: 1 } });
const grave = (c) => ({ ...c, exists: false });
const offered = (before, after) => findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'graveyard').map((t) => t.card.name);

// The bot controls yugi's Dupe Frog (Creature Swap) and Tributes it for a Tribute Summon.
function tributeSummon(desc) {
  const frog = mon('Dupe Frog', 46239604, desc);
  const before = room();
  before.guestBoard.m1[2] = { card: frog };
  const after = structuredClone(before);
  after.guestBoard.m1[2] = blank();
  after.guestBoard.m1[3] = { card: mon('Horus the Black Flame Dragon LV6', 11224103, '', 'bot', { level: 6, atk: 2300 }) };
  after.hostBoard.graveyard = [grave(frog)];
  return { before, after };
}

test('optionalWhen: "When ... : You can" only', () => {
  assert.equal(optionalWhen({ text: 'When this card is sent from the field to the Graveyard: You can add 1 "Frog" monster' }), true);
  assert.equal(optionalWhen({ text: 'If this card is sent from the field to the GY: You can draw 1 card' }), false);
  assert.equal(optionalWhen({ text: 'When this card is sent from the field to the Graveyard: Add 1 monster' }), false);
});

test('Dupe Frog Tributed for a Tribute Summon misses the timing', () => {
  const { before, after } = tributeSummon(DUPE);
  assert.deepEqual(offered(before, after), []);
});

test('an "If" effect still goes off when Tributed for a Summon', () => {
  const { before, after } = tributeSummon(IF_SENT);
  assert.deepEqual(offered(before, after), ['Dupe Frog']);
});

test('Dupe Frog destroyed by an effect, with nothing else happening, is offered', () => {
  const frog = mon('Dupe Frog', 46239604, DUPE);
  const before = room();
  before.hostBoard.m1[1] = { card: frog };
  const after = structuredClone(before);
  after.hostBoard.m1[1] = blank();
  after.hostBoard.graveyard = [grave(frog)];
  assert.deepEqual(offered(before, after), ['Dupe Frog']);
});

test('Dupe Frog Tributed as a cost (duel.missedTiming) misses the timing', () => {
  const frog = mon('Dupe Frog', 46239604, DUPE);
  const before = room();
  before.hostBoard.m1[1] = { card: frog };
  const after = structuredClone(before);
  after.hostBoard.m1[1] = blank();
  after.hostBoard.graveyard = [grave(frog)];
  after.duel.missedTiming = { ids: [frog.id], at: 5 };
  assert.deepEqual(offered(before, after), []);
  // An old mark from an earlier cost doesn't count.
  const again = structuredClone(after);
  const later = structuredClone(after);
  again.hostBoard.graveyard = [];
  again.hostBoard.m1[1] = { card: frog };
  later.hostBoard.m1[1] = blank();
  assert.deepEqual(offered(again, later), ['Dupe Frog']);
});
