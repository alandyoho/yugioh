import test from 'node:test';
import assert from 'node:assert/strict';
import { readActivationResponse, readSummonResponse, activationEntryOf } from '../shared/negation-reader.js';
import { ACTIVATION_RESPONSES, findActivationResponses, payResponse, linkFor, applyChainRule } from '../shared/activation-responses.js';
import { findSummonResponses, paySummonResponse, summonLink, resolveSummonResponse } from '../shared/summon-responses.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'bob', phase: 'main1', log: [], startedAt: 1 } });
let nextId = 9500;
const trap = (name, desc, user = 'ann', race = 'Counter') => ({ id: nextId++, name, type: 'Trap Card', race, desc, exists: true, set: true, setTurn: 1, user });
const mon = (name, extra = {}) => ({ id: nextId++, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: '', exists: true, user: 'ann', ...extra });

const HORN = 'When a monster(s) would be Summoned: Tribute 1 monster; negate the Summon, and if you do, destroy that monster(s).';
const WIRETAP = 'When a Trap Card is activated: Negate the activation, and if you do, shuffle that card into the Deck.';
const CHAOS = 'When a LIGHT or DARK monster(s) would be Summoned: Pay 2000 LP; negate the Summon of the LIGHT and DARK monster(s), and if you do, banish it.';
const ROACH = '2 Level 4 monsters\nWhen a Level 5 or higher monster(s) would be Special Summoned (Quick Effect): You can detach 1 material from this card; negate the Special Summon, and if you do, destroy it.';
const COUNTER_COUNTER = 'Negate the activation of a Counter Trap Card, and destroy it.';
const VIGILANCE = 'If you control a Level 7 or higher Normal Monster, when a monster would be Summoned OR a Spell/Trap Card is activated: Negate the Summon or activation, and if you do, destroy it. You can only activate 1 "Champion\'s Vigilance" per turn.';
const FORCED_BACK = 'Negate the Normal Summon or Flip Summon of a monster and return it to its owner\'s hand.';
const DEBUNK = 'When a monster effect is activated in the hand or GY: Negate the activation, and if you do, banish it.';

test('reading negating cards from their text', () => {
  assert.deepEqual(readSummonResponse(trap('Horn of Heaven', HORN)), { negate: true, how: ['normal', 'special', 'flip'], tribute: { filter: { kind: 'monster' } }, destroy: 'summoned', others: [] });
  assert.deepEqual(readActivationResponse(trap('Wiretap', WIRETAP)), { kinds: ['trap'], toDeck: true, others: [] });
  const chaos = readSummonResponse(trap('Chaos Trap Hole', CHAOS));
  assert.deepEqual([chaos.attributes, chaos.pay, chaos.banish], [['LIGHT', 'DARK'], 2000, true]);
  const roach = readSummonResponse({ ...mon('Steelswarm Roach', { type: 'XYZ Monster' }), desc: ROACH });
  assert.deepEqual([roach.how, roach.minLevel, roach.monster, roach.detach], [['special'], 5, true, 1]);
  assert.equal(readActivationResponse(trap('Counter Counter', COUNTER_COUNTER)).judged, 'of a Counter Trap Card');
  const v = trap("Champion's Vigilance", VIGILANCE);
  assert.equal(readActivationResponse(v).judged, 'while you control a Level 7 or higher Normal Monster');
  assert.deepEqual(readSummonResponse(v).how, ['normal', 'special', 'flip']);
  assert.deepEqual(readSummonResponse(trap('Forced Back', FORCED_BACK)).how, ['normal', 'flip']);
  assert.deepEqual(readActivationResponse(trap('Debunk', DEBUNK)).zones, ['hand', 'graveyard']);
  // A Continuous Trap's "negate" is a lasting rule, and a result it can't read is not guessed.
  assert.equal(readActivationResponse(trap('Royal Oppression', 'Either player can pay 800 Life Points to negate the Special Summon of a monster(s).', 'ann', 'Continuous')), null);
  assert.equal(readActivationResponse(trap('Malfunction', 'Negate the activation of a Trap Card and return it to its original position.')), null);
  // A Spell or Trap with another sentence it doesn't read is left to its player.
  const vanish = trap('Unlisted Counter', 'Discard 2 cards from your hand. Negate the activation of a Spell Card and destroy it.');
  assert.ok(readActivationResponse(vanish));
  assert.equal(activationEntryOf(vanish, ACTIVATION_RESPONSES), null);
});

test('Horn of Heaven: offered only with a monster to Tribute; the Tribute is paid and the Summon destroyed', () => {
  const r = room();
  const horn = trap('Horn of Heaven', HORN);
  r.hostBoard.st[1] = horn;
  const summoned = mon('Summoned Skull', { user: 'bob', atk: 2500, level: 6, attribute: 'DARK' });
  r.guestBoard.m1[1] = summoned;
  const pending = { by: 'bob', board: 'guestBoard', summons: [{ index: 1, id: summoned.id, name: summoned.name, how: 'normal', atk: 2500, level: 6, attribute: 'DARK' }], turn: 3, at: 5 };
  assert.equal(findSummonResponses({ board: r.hostBoard, duel: r.duel, pending, room: r }).length, 0, 'nothing to Tribute');
  const fodder = mon('Fodder', { atk: 300 });
  r.hostBoard.m1[2] = fodder;
  const [option] = findSummonResponses({ board: r.hostBoard, duel: r.duel, pending, room: r });
  assert.equal(option.card.name, 'Horn of Heaven');
  const paid = paySummonResponse({ option, responder: r.hostBoard, tribute: fodder });
  assert.equal(paid.m1[2].card.exists, false);
  assert.deepEqual(paid.graveyard.map((c) => c.name), ['Horn of Heaven', 'Fodder']);
  const link = summonLink({ option, by: 'ann', board: 'hostBoard', pending, turn: 3 });
  assert.ok(link.readEntry, 'the reading goes with the link, for the server');
  const before = { ...r, duel: { ...r.duel } };
  const next = applyChainRule(before, { ...r, hostBoard: paid, duel: { ...r.duel, pendingActivation: link } });
  assert.equal(next.guestBoard.m1[1].card.exists, false, 'the Summoned monster is destroyed');
  assert.equal(next.guestBoard.graveyard[0].name, 'Summoned Skull');
});

test('Chaos Trap Hole and Steelswarm Roach answer only the monsters they name', () => {
  const r = room();
  r.hostBoard.st[1] = trap('Chaos Trap Hole', CHAOS);
  const earth = { index: 1, id: 1, name: 'E', how: 'normal', atk: 1800, level: 4, attribute: 'EARTH' };
  const light = { ...earth, id: 2, attribute: 'LIGHT' };
  const ask = (s) => findSummonResponses({ board: r.hostBoard, duel: r.duel, pending: { by: 'bob', board: 'guestBoard', summons: [s], turn: 3, at: 5 }, room: r }).map((o) => o.card.name);
  assert.deepEqual(ask(earth), []);
  assert.deepEqual(ask(light), ['Chaos Trap Hole']);
  const r2 = room();
  r2.hostBoard.m1[1] = { ...mon('Steelswarm Roach', { type: 'XYZ Monster' }), desc: ROACH, xyzMaterials: [mon('M1')] };
  const ask2 = (s) => findSummonResponses({ board: r2.hostBoard, duel: r2.duel, pending: { by: 'bob', board: 'guestBoard', summons: [s], turn: 3, at: 5 }, room: r2 }).map((o) => o.card.name);
  assert.deepEqual(ask2({ ...earth, how: 'special', level: 4 }), []);
  assert.deepEqual(ask2({ ...earth, how: 'normal', level: 6 }), []);
  assert.deepEqual(ask2({ ...earth, how: 'special', level: 6 }), ['Steelswarm Roach']);
});

test('Forced Back returns the monster to its owner\'s hand', () => {
  const r = room();
  const m = mon('Gene-Warped Warwolf', { user: 'bob', atk: 2000 });
  r.guestBoard.m1[1] = m;
  const entry = readSummonResponse(trap('Forced Back', FORCED_BACK));
  const out = resolveSummonResponse({ entry, responder: r.hostBoard, summoner: r.guestBoard, pending: { summons: [{ index: 1, id: m.id, how: 'normal', atk: 2000 }] }, names: { responder: 'ann', summoner: 'bob' } });
  assert.equal(out.summoner.m1[1].card.exists, false);
  assert.deepEqual(out.summoner.hand.map((c) => c.name), ['Gene-Warped Warwolf']);
});

test('Wiretap: the negated Trap is shuffled into its owner\'s Deck by the server', () => {
  const r = room();
  const sakuretsu = { id: 77, name: 'Sakuretsu Armor', type: 'Trap Card', race: 'Normal', exists: true, set: false, user: 'bob' };
  r.guestBoard.st[2] = sakuretsu;
  r.hostBoard.st[1] = trap('Wiretap', WIRETAP);
  const bottom = { by: 'bob', board: 'guestBoard', kind: 'trap', name: 'Sakuretsu Armor', id: 77, zone: 'spelltraps', index: 2, at: 10, turn: 3 };
  const [option] = findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: bottom, room: r });
  assert.equal(option.card.name, 'Wiretap');
  const paid = payResponse({ option, responder: r.hostBoard });
  const top = linkFor({ option, by: 'ann', board: 'hostBoard', turn: 3, under: bottom });
  assert.deepEqual(top.readEntry, { kinds: ['trap'], toDeck: true });
  const next = applyChainRule({ ...r, duel: { ...r.duel, pendingActivation: bottom } }, { ...r, hostBoard: paid, duel: { ...r.duel, pendingActivation: top } });
  assert.equal(next.duel.activationAnswer.negated, true);
  assert.equal(next.guestBoard.st[2].card.exists, false);
  assert.deepEqual(next.guestBoard.returning.map((x) => [x.pile, x.card.name]), [['mainDeck', 'Sakuretsu Armor']]);
  assert.equal(next.guestBoard.graveyard.length, 0);
});
