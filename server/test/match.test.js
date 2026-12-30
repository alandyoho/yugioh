import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';
import { applyRematch, freshBoard } from '../src/rematch.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { MATCH_WINNERS } from '../src/match.js';

const open = (format = 'match') => ({ host: 'yugi', opponent: '', format, hostBoard: freshBoard(), guestBoard: freshBoard() });
const join = (room, opponent = 'kaiba') => applyDuelRules(room, { ...room, opponent }, { now: 1, random: () => 0.1 });
const lose = (room, who) => applyDuelRules(room, { ...room, duel: { ...room.duel, surrender: who } }, { now: 2 });
const bothAsk = (room, firstBy = {}) => ['yugi', 'kaiba'].reduce((r, p) => applyRematch(r, p, { now: r.duel.startedAt + 10, random: () => 0.1, first: firstBy[p] }).room, room);
const lastLines = (room, n = 1) => room.duel.log.slice(-n).map((l) => l.text);

test('a Match goes to two wins, keeps the score between duels, then starts over', () => {
  let room = join(open());
  assert.deepEqual([room.match.number, room.match.wins, room.match.over], [1, { host: 0, guest: 0 }, false]);
  room = lose(room, 'kaiba');
  assert.deepEqual([room.match.wins, room.match.over], [{ host: 1, guest: 0 }, false]);
  assert.equal(lastLines(room)[0], 'Match score: yugi 1, kaiba 0.');
  room = bothAsk(room);
  assert.equal(room.match.number, 2);
  assert.equal(room.duel.result, null);
  assert.equal(room.hostBoard.lifePoints, 8000);
  assert.deepEqual(room.duel.log.map((l) => l.text), ['Duel 2 of the Match.', 'kaiba goes first.'], 'the loser goes first unless they say otherwise');
  room = lose(room, 'yugi');
  room = bothAsk(room);
  room = lose(room, 'kaiba');
  assert.deepEqual([room.match.wins, room.match.over, room.match.winner, room.match.results.length], [{ host: 2, guest: 1 }, true, 'yugi', 3]);
  assert.equal(lastLines(room)[0], 'yugi wins the Match! Final score: yugi 2, kaiba 1.');
  room = bothAsk(room);
  assert.deepEqual([room.match.number, room.match.wins, room.match.over, room.match.results], [1, { host: 0, guest: 0 }, false, []]);
  assert.match(room.duel.log[0].text, /New Match/);
  assert.equal(room.duel.coin, 'heads');
});

test('two straight wins end it', () => {
  const room = lose(bothAsk(lose(join(open()), 'yugi')), 'yugi');
  assert.deepEqual([room.match.over, room.match.winner], [true, 'kaiba']);
});

test('only the loser chooses who goes first, whoever asks first; after a draw there is a coin toss', () => {
  const lost = lose(join(open()), 'yugi');
  assert.equal(bothAsk(lost, { yugi: 'kaiba', kaiba: 'yugi' }).duel.firstPlayer, 'kaiba');
  assert.equal(bothAsk(lost, { yugi: 'yugi', kaiba: 'kaiba' }).duel.firstPlayer, 'yugi');
  assert.equal(bothAsk(lost, { yugi: 'joey' }).duel.firstPlayer, 'yugi', 'not someone else');
  assert.equal(bothAsk(lost).duel.coin, null);
  const start = join(open());
  const drawn = applyDuelRules(start, { ...start, hostBoard: { ...start.hostBoard, lifePoints: 0 }, guestBoard: { ...start.guestBoard, lifePoints: 0 } }, { now: 2 });
  assert.deepEqual([drawn.match.wins, drawn.match.results.length, drawn.match.over], [{ host: 0, guest: 0 }, 1, false]);
  assert.equal(bothAsk(drawn).duel.coin, 'heads');
});

test('three duels with the score level is a drawn Match', () => {
  const draw = (r) => applyDuelRules(r, { ...r, hostBoard: { ...r.hostBoard, lifePoints: 0 }, guestBoard: { ...r.guestBoard, lifePoints: 0 } }, { now: 2 });
  const room = draw(bothAsk(lose(bothAsk(lose(join(open()), 'yugi')), 'kaiba')));
  assert.deepEqual([room.match.over, room.match.winner], [true, null]);
  assert.match(lastLines(room)[0], /The Match is a draw/);
});

test("players' screens can't change the score or the format, and a new opponent starts a new Match", () => {
  let room = lose(join(open()), 'kaiba');
  const cheat = applyDuelRules(room, { ...room, format: 'duel', match: { ...room.match, wins: { host: 0, guest: 2 }, over: true, winner: 'kaiba' } }, { now: 3 });
  assert.deepEqual([cheat.match, cheat.format], [room.match, 'match']);
  room = applyDuelRules(room, { ...room, opponent: '' }, { now: 4 });
  assert.equal(room.match, undefined);
  assert.deepEqual(join(room, 'joey').match.wins, { host: 0, guest: 0 });
  const single = join(open('duel'));
  assert.equal(single.match, undefined);
  assert.equal(applyDuelRules(single, { ...single, format: 'match', match: { number: 1 } }, { now: 3 }).match, undefined);
  assert.equal(bothAsk(lose(single, 'yugi')).match, undefined, 'a rematch of a single duel stays one');
});

test('a card that wins the Match ends it at once, only by a direct attack that takes the last Life Points', () => {
  assert.equal(MATCH_WINNERS.size, 8);
  const strike = (card, extra = {}, now = {}) => {
    const room = join(open());
    const m1 = room.hostBoard.m1.map((z, i) => (i === 1 ? { card: { exists: true, id: 1, name: 'Victory Dragon', atk: 2400, ...card } } : z));
    const before = { ...room, hostBoard: { ...room.hostBoard, m1 }, duel: { ...room.duel, turn: 3, phase: 'battle', pendingAttack: { by: 'yugi', attackerIndex: 1, attackerId: 1, attackerName: 'Victory Dragon', targetIndex: null, status: 'damageStep', ...extra } } };
    return applyDuelRules(before, { ...before, guestBoard: { ...before.guestBoard, lifePoints: 0 }, duel: { ...before.duel, pendingAttack: null, ...now } }, { now: 5 });
  };
  const won = strike({});
  assert.deepEqual([won.match.over, won.match.winner, won.match.wins], [true, 'yugi', { host: 1, guest: 0 }]);
  assert.equal(lastLines(won)[0], 'yugi wins the Match with Victory Dragon!');
  for (const [why, r] of [['another monster', strike({ name: 'Battle Ox' })], ['negated', strike({ negated: true })], ['not direct', strike({}, { targetIndex: 2 })], ['surrendered', strike({}, {}, { surrender: 'kaiba' })]]) {
    assert.deepEqual([r.match.over, r.match.wins.host], [false, 1], why);
  }
});

test('later duels of a Match are dealt from the Deck it began with', () => {
  const deck = { mainDeck: [{ id: 3, name: 'Celtic Guardian', quantity: 3, desc: '' }, { id: 4, name: 'Battle Ox', quantity: 3, desc: '' }], extraDeck: [] };
  const asked = [];
  const deal = (room, stored, name) => applyDeckRequest({ room, stored, username: 'yugi', request: { op: 'start', deck: name }, loadDeck: (n) => { asked.push(n); return deck; }, rules: () => [] });
  const one = deal(join(open()), { startedAt: -5, deck: 'Old', mainDeck: [], extraDeck: [] }, 'A');
  const two = deal(bothAsk(lose(one.room, 'yugi')), one.stored, 'B');
  assert.deepEqual(asked, ['A', 'A']);
  assert.equal(two.room.hostBoard.hand.length, 5);
  // A rematch after the app was reopened: it no longer knows the Deck's name.
  deal(bothAsk(lose(join(open('duel')), 'yugi')), one.stored, '');
  assert.equal(asked[2], 'A');
});
