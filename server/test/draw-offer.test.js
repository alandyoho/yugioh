import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDrawRequest, botAccepts } from '../src/drawOffer.js';
import { applyDuelRules } from '../src/duel.js';
import { howItEnded } from '../src/duelRecords.js';
import { newMatch } from '../src/match.js';
import { responseNotification } from '../src/push.js';
import { freshBoard } from '../src/rematch.js';
import { xpOf } from '../shared/xp.js';

const room = (duel = {}, more = {}) => ({
  host: 'yugi', opponent: 'kaiba', hostBoard: freshBoard(), guestBoard: freshBoard(),
  duel: { startedAt: 1, turn: 5, turnPlayer: 'yugi', phase: 'main1', result: null, log: [], ...duel }, ...more,
});
const texts = (r) => r.duel.log.map((l) => l.text);
const offered = (more) => applyDrawRequest(room({}, more), 'yugi', 'offer', { now: 10 });

test('an offer waits for the other player, and accepting it ends the duel with no winner', () => {
  const asked = offered();
  assert.deepEqual(asked.duel.drawOffer, { by: 'yugi', at: 10, turn: 5 });
  assert.equal(asked.duel.result, null);
  const over = applyDrawRequest(asked, 'kaiba', 'accept', { now: 20 });
  assert.deepEqual(over.duel.result, { winner: null, loser: null, reason: 'Both players agreed to a draw' });
  assert.equal(over.duel.drawOffer, undefined);
  assert.deepEqual(texts(over), ['yugi offered a draw.', 'The duel is a draw. Both players agreed to a draw.']);
  assert.equal(howItEnded(over.duel), 'agreed');
});

test('you can\'t answer your own offer, and only the duel\'s players take part, while it lasts', () => {
  assert.throws(() => applyDrawRequest(offered(), 'yugi', 'accept'), /gone/);
  assert.throws(() => applyDrawRequest(room(), 'kaiba', 'accept'), /gone/);
  assert.throws(() => applyDrawRequest(room(), 'joey', 'offer'), /aren't in this duel/);
  assert.throws(() => applyDrawRequest(room({ result: { winner: 'yugi' } }), 'yugi', 'offer'), /already over/);
  assert.throws(() => applyDrawRequest(room(), 'yugi', 'something'), /Unknown/);
});

test('once declined, no more offers from that player this turn', () => {
  const no = applyDrawRequest(offered(), 'kaiba', 'decline', { now: 20 });
  assert.equal(no.duel.drawOffer, undefined);
  assert.equal(no.duel.result, null);
  assert.equal(texts(no).at(-1), 'kaiba declined the draw.');
  assert.throws(() => applyDrawRequest(no, 'yugi', 'offer'), /next turn/);
  assert.ok(applyDrawRequest(no, 'kaiba', 'offer').duel.drawOffer, 'the other player still can');
  assert.ok(applyDrawRequest({ ...no, duel: { ...no.duel, turn: 6 } }, 'yugi', 'offer').duel.drawOffer);
});

test('an offer can be taken back, and offering while one is waiting accepts it', () => {
  const back = applyDrawRequest(offered(), 'yugi', 'withdraw');
  assert.equal(back.duel.drawOffer, undefined);
  assert.throws(() => applyDrawRequest(offered(), 'kaiba', 'withdraw'), /no draw offer/);
  assert.equal(applyDrawRequest(offered(), 'kaiba', 'offer').duel.result.winner, null);
  const same = offered();
  assert.equal(applyDrawRequest(same, 'yugi', 'offer'), same, 'twice changes nothing');
});

test('a screen can\'t make, answer or remove an offer by writing the room', () => {
  const plain = room();
  const faked = applyDuelRules(plain, { ...plain, duel: { ...plain.duel, drawOffer: { by: 'kaiba', at: 1, turn: 5 } } });
  assert.equal(faked.duel.drawOffer, undefined);
  const asked = offered();
  const { drawOffer, ...gone } = asked.duel;
  assert.deepEqual(applyDuelRules(asked, { ...asked, duel: gone }).duel.drawOffer, drawOffer);
});

test('an offer lasts through the next turn, then runs out; a duel that ends takes it along', () => {
  const asked = offered();
  const turn = (r, n, who) => applyDuelRules(r, { ...r, duel: { ...r.duel, turn: n, turnPlayer: who, phase: 'draw' } });
  const next = turn(asked, 6, 'kaiba');
  assert.ok(next.duel.drawOffer);
  const after = turn(next, 7, 'yugi');
  assert.equal(after.duel.drawOffer, undefined);
  assert.ok(texts(after).includes("yugi's draw offer ran out."));
  const lost = applyDuelRules(asked, { ...asked, duel: { ...asked.duel, surrender: 'yugi' } });
  assert.equal(lost.duel.result.winner, 'kaiba');
  assert.equal(lost.duel.drawOffer, undefined);
});

test('in a Match, an agreed draw counts as a duel nobody won', () => {
  const over = applyDrawRequest(offered({ format: 'match', match: newMatch() }), 'kaiba', 'accept');
  assert.deepEqual(over.match.wins, { host: 0, guest: 0 });
  assert.equal(over.match.results.length, 1);
  assert.equal(over.match.over, false);
});

test('the practice bot answers at once: yes only when it is well behind', () => {
  const ask = (lp) => applyDrawRequest({ ...room(), guestBoard: { ...freshBoard(), lifePoints: lp } }, 'yugi', 'offer', { botName: 'kaiba' });
  assert.equal(ask(8000).duel.result, null);
  assert.equal(ask(8000).duel.drawRefused.by, 'yugi');
  assert.equal(ask(8000).duel.drawOffer, undefined);
  assert.equal(ask(3900).duel.result.reason, 'Both players agreed to a draw');
  assert.equal(botAccepts({ ...room(), hostBoard: { ...freshBoard(), lifePoints: 1000 } }, 'yugi'), true);
});

test('the other player is told about an offer once', () => {
  const asked = offered();
  const push = responseNotification(room(), asked);
  assert.equal(push.to, 'kaiba');
  assert.equal(push.message.body, 'yugi offers you a draw.');
  assert.equal(responseNotification(asked, asked), null);
});

test('a draw agreed before turn 3 is worth no XP, a later one is', () => {
  const r = (turns) => [{ at: 1000, startedAt: 1, turns, host: 'yugi', guest: 'kaiba', winner: null, how: 'agreed', bot: false, players: { yugi: {}, kaiba: {} } }];
  assert.equal(xpOf(r(2), 'yugi', null, 2000, []).xp, 0);
  assert.ok(xpOf(r(8), 'yugi', null, 2000, []).xp > 0);
});
