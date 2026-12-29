import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { findActivationResponses, payResponse, linkFor, applyChainRule, applyActivationWindow, chainEffects, chainCosts, chainPayable, withoutCosts } from '../shared/activation-responses.js';
import { applySummonWindow } from '../shared/summon-responses.js';
import { aimsAtAttacker, aimOf, RESPONSES } from '../shared/attack-responses.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 9000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, id: nextId++, exists: true, user, ...extra });
const card = (name, type, race, desc, user, extra = {}) => ({ name, type, race, desc, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'battle', log: [], startedAt: 1 } });
const BOOK_OF_MOON = ['Book of Moon', 'Spell Card', 'Quick-Play', 'Target 1 face-up monster on the field; change that target to face-down Defense Position.'];
const MST = ['Mystical Space Typhoon', 'Spell Card', 'Quick-Play', 'Target 1 Spell/Trap on the field; destroy that target.'];
const TORRENTIAL = ['Torrential Tribute', 'Trap Card', 'Normal', 'When a monster is Summoned: Destroy all monsters on the field.'];
const POT = ['Pot of Greed', 'Spell Card', 'Normal', 'Draw 2 cards.'];
const SAKURETSU = ['Sakuretsu Armor', 'Trap Card', 'Normal', 'When an opponent\'s monster declares an attack: Target the attacking monster; destroy that target.'];
// bob (the bot's side) activates Sakuretsu Armor against ann's attack.
const sakuretsuLink = (r) => {
  const sak = card(...SAKURETSU, 'bob');
  r.guestBoard.st[2] = sak;
  return { by: 'bob', board: 'guestBoard', kind: 'trap', name: sak.name, id: sak.id, zone: 'spelltraps', index: 2, at: 1000, turn: 3, target: 'targeting Blue-Eyes White Dragon' };
};

test('chainable cards: Quick-Play Spells and Traps with no cost or condition', () => {
  assert.equal(chainEffects(card(...BOOK_OF_MOON, 'ann')).length, 1);
  assert.equal(chainEffects(card(...MST, 'ann')).length, 1);
  assert.equal(chainEffects(card(...TORRENTIAL, 'ann')).length, 0, 'its condition, a Summon, is not checked');
  assert.equal(chainEffects(card(...POT, 'ann')).length, 0, 'a Normal Spell is Spell Speed 1');
});

test('a set Book of Moon, or one in the hand in your own turn, can be chained', () => {
  const r = room();
  const pending = sakuretsuLink(r);
  r.hostBoard.st[1] = card(...BOOK_OF_MOON, 'ann', { set: true, setTurn: 1 });
  r.hostBoard.hand = [card(...MST, 'ann'), card(...TORRENTIAL, 'ann')];
  r.hostBoard.st[3] = card(...TORRENTIAL, 'ann', { set: true, setTurn: 1 });
  const options = findActivationResponses({ board: r.hostBoard, duel: r.duel, pending, room: r });
  assert.deepEqual(options.map((o) => [o.card.name, o.from || 'st', !!o.generic]), [['Book of Moon', 'st', true], ['Mystical Space Typhoon', 'hand', true]]);
  // Not in the opponent's turn: a Quick-Play Spell is used from the hand only in your own.
  const theirTurn = { ...r, duel: { ...r.duel, turnPlayer: 'bob' } };
  assert.deepEqual(findActivationResponses({ board: r.hostBoard, duel: theirTurn.duel, pending, room: theirTurn }).map((o) => o.card.name), ['Book of Moon']);
});

test('the Chain stops at a generic link for its player, then goes on', () => {
  const r = room();
  const bottom = sakuretsuLink(r);
  const book = card(...BOOK_OF_MOON, 'ann', { set: true, setTurn: 1 });
  r.hostBoard.st[1] = book;
  const option = findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: bottom, room: r })[0];
  const paid = payResponse({ option, responder: r.hostBoard });
  assert.equal(paid.st[1].set, false, 'turned face-up, not sent away yet');
  const top = linkFor({ option, by: 'ann', board: 'hostBoard', turn: 3, under: bottom });
  assert.equal(top.generic, true);
  const before = { ...r, duel: { ...r.duel, pendingActivation: bottom } };
  // bob can't respond to it and isn't asked every time: it resolves, and stops at Book of Moon.
  const next = applyChainRule(before, { ...r, hostBoard: paid, duel: { ...r.duel, pendingActivation: top } });
  const p = next.duel.pendingActivation;
  assert.equal(p.resolving, top.at);
  assert.equal(next.duel.activationAnswer, undefined);
  assert.equal(next.duel.reveal.name, 'Book of Moon', "bob's screen is shown the card it couldn't answer");
  // Nothing more happens until ann's screen says it's done.
  assert.equal(applyChainRule(next, { ...next, duel: { ...next.duel, event: null } }).duel.pendingActivation.resolving, top.at);
  const done = applyChainRule(next, { ...next, duel: { ...next.duel, pendingActivation: { ...p, resolving: null, resolved: [...(p.resolved || []), top.at] } } });
  assert.equal(done.duel.pendingActivation, null);
  assert.deepEqual(done.duel.activationAnswer, { at: bottom.at, by: 'ann', negated: false }, 'Sakuretsu Armor was not negated: the bot checks the attack itself');
});

test('a link the other player could not answer is revealed; "always ask" keeps the window open', () => {
  const r = room();
  const pending = { by: 'bob', board: 'guestBoard', kind: 'spell', name: 'Tribute to the Doomed', id: 5, zone: 'spelltraps', index: 1, at: 2000, turn: 3 };
  const closed = applyActivationWindow(r, { ...r, duel: { ...r.duel, pendingActivation: pending } });
  assert.equal(closed.duel.pendingActivation, null);
  assert.deepEqual(closed.duel.reveal, { by: 'bob', name: 'Tribute to the Doomed', id: 5, kind: 'spell', zone: 'spelltraps', index: 1, at: 2000 });
  const asking = { ...r, alwaysAsk: { ann: true } };
  const open = applyActivationWindow(asking, { ...asking, duel: { ...asking.duel, pendingActivation: pending } });
  assert.equal(open.duel.pendingActivation.name, 'Tribute to the Doomed');
  // The bot's own "always ask" setting would mean nothing: only the responder's counts.
  const botAsks = { ...r, alwaysAsk: { bob: true } };
  assert.equal(applyActivationWindow(botAsks, { ...botAsks, duel: { ...botAsks.duel, pendingActivation: pending } }).duel.pendingActivation, null);
});

test('"always ask" opens a Summon window with nothing to respond with', () => {
  const r = room();
  r.duel.phase = 'main1';
  r.duel.turnPlayer = 'bob';
  const after = structuredClone(r);
  after.guestBoard.m1[2] = mon('Blade Knight', 'bob');
  after.duel.normalSummon = { user: 'bob', turn: 3, name: 'Blade Knight', id: after.guestBoard.m1[2].id, count: 1 };
  assert.equal(applySummonWindow(r, after).duel.pendingSummon, undefined);
  const asking = { ...after, alwaysAsk: { ann: true } };
  assert.equal(applySummonWindow({ ...r, alwaysAsk: { ann: true } }, asking).duel.pendingSummon.summons[0].name, 'Blade Knight');
});

test('the reveal is written by the server only', () => {
  const r = room();
  const forged = applyRoomRules(r, { ...r, duel: { ...r.duel, reveal: { by: 'bob', name: 'Fake', at: 1 } } });
  assert.equal(forged.duel.reveal, undefined);
});

test('which attack responses do nothing once the attack is over', () => {
  assert.equal(aimsAtAttacker(RESPONSES['Sakuretsu Armor']), true);
  assert.equal(aimsAtAttacker(RESPONSES['Dimensional Prison']), true);
  assert.equal(aimsAtAttacker(RESPONSES['Mirror Force']), false, 'it destroys every Attack Position monster');
  assert.equal(aimOf(RESPONSES['Sakuretsu Armor'], 'Blue-Eyes White Dragon'), 'targeting Blue-Eyes White Dragon');
  assert.equal(aimOf(RESPONSES['Mirror Force'], 'Blue-Eyes White Dragon'), 'against the attack of Blue-Eyes White Dragon');
});

const CONTROLLER = ['Enemy Controller', 'Spell Card', 'Quick-Play', 'Activate 1 of these effects.\n● Target 1 face-up monster your opponent controls; change that target\'s battle position.\n● Tribute 1 monster, then target 1 face-up monster your opponent controls; take control of that target until the End Phase.'];
test('an effect with a cost can be chained: Enemy Controller Tributes a face-down monster', () => {
  const monster = (name, user, more = {}) => ({ ...card(name, 'Effect Monster', 'Warrior', '', user), atk: 1000, def: 1000, level: 4, exists: true, ...more });
  const ec = card(...CONTROLLER, 'ann', { set: true, setTurn: 1 });
  const effects = chainEffects(ec);
  assert.equal(effects.length, 2);
  const take = effects[1];
  assert.equal(chainCosts(take).length, 1);
  assert.deepEqual(withoutCosts(take).steps.map((s) => !!s.cost), [false]);
  const r = room();
  r.hostBoard.st[1] = ec;
  const self = { side: 'mine', zone: 'spelltraps', index: 1, id: ec.id, card: ec };
  const can = (mine, theirs) => chainPayable(take, { mine: { ...r.hostBoard, m1: [{ exists: false }, mine] }, theirs: { ...r.guestBoard, m1: [{ exists: false }, theirs] }, self });
  const down = monster('Kuriboh', 'ann', { set: true }), up = monster('Prisma', 'bob');
  assert.equal(can(down, up), true, 'face-down is fine for the Tribute');
  assert.equal(can({ exists: false }, up), false, 'nothing to Tribute');
  assert.equal(can(down, { ...up, set: true }), false, 'the target must be face-up');
});
