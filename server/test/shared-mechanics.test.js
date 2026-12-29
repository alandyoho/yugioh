// Draws, total Levels, answers from face-up Spells and Traps, and copied Spells (batch 22, January 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, levelOf, totalLevelProblem, totalLevelPossible, ownNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { noteDrew, newDraw } from '../shared/drew.js';
import { findActivationResponses, payResponse, linkFor, applyChainRule, BECAME, ACTIVATION_RESPONSES, describeActivationResponse } from '../shared/activation-responses.js';
import { applyDeckRequest } from '../src/duelDecks.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const K = { user: 'kaiba' };
const cardAt = (b, i, row = 'm1') => b[row][i].card || b[row][i];
const off = (c) => ({ ...c, exists: false });
const effectsOf = (name, more = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...more })).effects;
const TRAP = { type: 'Trap Card', frameType: 'trap' }, SPELL = { type: 'Spell Card', frameType: 'spell' };
const as = (c, side, index, zone = 'monsters') => ({ card: c, side, zone, index });
// `by` draws `cards`: what each of yugi's cards offers.
const drawn = (mine, theirs, by, cards, how, duel = {}) => {
  const before = room(mine, theirs, { phase: 'draw', turnPlayer: by, ...duel });
  const key = by === 'yugi' ? 'hostBoard' : 'guestBoard';
  const after = { ...before, [key]: { ...before[key], hand: [...before[key].hand, ...cards] }, duel: noteDrew(before.duel, by, cards, how) };
  return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' });
};
const names = (found) => found.map((t) => t.card.name);
const x = { desc: 'x' };

test('a draw is recorded by the server: who, how, and which cards', () => {
  const deck = [mon('A'), mon('B'), mon('C')].map(off);
  const stored = { startedAt: 1, deck: 'd', mainDeck: deck, extraDeck: [] };
  const draw = (r, reason, count = 1) => { const c = { ...r, duel: { ...r.duel } }; applyDeckRequest({ room: c, stored, username: 'yugi', request: { op: 'draw', deck: 'd', reason, count } }); return c.duel.drew; };
  const r = room(board(), board(), { phase: 'draw' });
  assert.deepEqual(draw(r, 'deck'), { n: 1, turn: 3, phase: 'draw', by: 'yugi', how: 'normal', ids: [deck[0].id] });
  // The app's and the bot's own Draw Phase draw gives no reason.
  assert.equal(draw(r, undefined).how, 'normal');
  assert.equal(draw({ ...r, duel: { ...r.duel, drawnTurn: 3 } }, undefined).how, 'effect');
  assert.equal(draw({ ...r, duel: { ...r.duel, phase: 'main1' } }, undefined).how, 'effect');
  assert.deepEqual(draw(r, 'effect', 2), { n: 1, turn: 3, phase: 'draw', by: 'yugi', how: 'effect', ids: [deck[0].id, deck[1].id] });
  const d = noteDrew(r.duel, 'yugi', deck, 'effect');
  assert.equal(newDraw(r.duel, d).by, 'yugi');
  assert.equal(newDraw(d, d), null);
});

test('Drop Off answers only the normal draw; the opponent discards that card and no other', () => {
  const drop = trap('Drop Off', { ...x, set: true, setTurn: 1 }), old = off(mon('Old', 1, 1, K)), fresh = off(mon('New', 1, 1, K));
  const theirs = board({ hand: [old] });
  const [t] = drawn(board({ s: [drop] }), theirs, 'kaiba', [fresh], 'normal');
  assert.equal(t.card.name, 'Drop Off');
  assert.deepEqual(t.self.gained, [fresh.id]);
  assert.deepEqual(drawn(board({ s: [drop] }), theirs, 'kaiba', [fresh], 'effect'), []);
  assert.deepEqual(drawn(board({ s: [drop] }), board(), 'yugi', [fresh], 'normal'), []);
  assert.deepEqual(drawn(board({ s: [{ ...drop, setTurn: 3 }] }), theirs, 'kaiba', [fresh], 'normal'), [], 'Set this turn');
  const mine = board(), now = board({ hand: [old, fresh] });
  const step = withCount(t.effect.steps[0], mine, [], 0, null, { theirs: now, self: t.self, turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: now, mainDeck: [], extraDeck: [], step, self: t.self, source: t.card }).map((o) => o.card.name), ['New']);
});

test('Commander of Swords needs a Spell or Trap; Drastic Drop Off and Magic Hand tell draws from searches', () => {
  const c = trap('Commander of Swords', { ...x, set: true, setTurn: 1 });
  assert.equal(drawn(board({ s: [c] }), board(), 'kaiba', [off(st('Dark Hole', K))], 'normal').length, 2);
  assert.equal(drawn(board({ s: [c] }), board(), 'kaiba', [off(mon('M', 1, 1, K))], 'normal').length, 0);
  const d = trap('Drastic Drop Off', { ...x, race: 'Counter', set: true, setTurn: 1 }), hand = mon('Magic Hand', 1, 1, x);
  const mine = board({ m: [hand], s: [d] });
  assert.deepEqual(names(drawn(mine, board(), 'kaiba', [off(mon('M', 1, 1, K))], 'effect')), ['Drastic Drop Off']);
  const searched = off(mon('Found', 1, 1, { ...K, addedFrom: { zone: 'deck', turn: 3 } }));
  const before = room(mine, board()), after = room(mine, board({ hand: [searched] }));
  assert.deepEqual(names(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' })).sort(), ['Drastic Drop Off', 'Magic Hand']);
  const e = effectsOf('Magic Hand')[0];
  assert.equal(ownNeedsProblem(e, mine, hand, { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(e, mine, { ...hand, handUsed: true }, { turn: 3 }, board()));
});

test('your own draws: Tethys, Veil of Darkness, Swiftstrike Armor, Speeder; Naturia Ragweed outside the Draw Phase', () => {
  const tethys = mon('Tethys, Goddess of Light', 1, 1, x), veil = st('Veil of Darkness', x), armor = trap('Swiftstrike Armor', x), speeder = mon("Koa'ki Meiru Speeder", 1, 1, x);
  const mine = board({ m: [tethys, speeder], s: [veil, armor] });
  const offered = (card, duel = {}) => names(drawn(mine, board(), 'yugi', [off(card)], 'normal', duel));
  assert.deepEqual(offered(mon('F', 1, 1, { race: 'Fairy' })), ['Tethys, Goddess of Light']);
  assert.deepEqual(offered(mon('D', 1, 1, { attribute: 'DARK' })), ['Veil of Darkness']);
  assert.deepEqual(offered(mon('D', 1, 1, { attribute: 'DARK' }), { phase: 'main1' }), []);
  assert.deepEqual(offered(mon('The Six Samurai - Zanji')), ['Swiftstrike Armor']);
  assert.deepEqual(offered(st("Iron Core of Koa'ki Meiru")), ["Koa'ki Meiru Speeder"]);
  assert.deepEqual(offered(mon('Plain')), []);
  const weed = board({ m: [mon('Naturia Ragweed', 1, 1, x)] });
  assert.equal(drawn(weed, board(), 'kaiba', [off(mon('A', 1, 1, K))], 'effect', { phase: 'main1' }).length, 1);
  assert.equal(drawn(weed, board(), 'kaiba', [off(mon('A', 1, 1, K))], 'effect').length, 0);
});

test('total Levels: exact or at most, against the card chosen before', () => {
  const l = (level) => ({ level });
  assert.equal(totalLevelProblem({ sum: 8 }, [l(4), l(4)]), null);
  assert.ok(totalLevelProblem({ sum: 8 }, [l(4)]));
  assert.equal(totalLevelProblem({ sum: 8, most: true }, [l(4)]), null);
  assert.ok(totalLevelProblem({ sum: 3, most: true }, [l(4)]));
  assert.equal(totalLevelProblem(undefined, [l(4)]), null);
  assert.equal(totalLevelPossible({ sum: 8 }, [l(3), l(4), l(5)]), true);
  assert.equal(totalLevelPossible({ sum: 6 }, [l(4), l(5)]), false);
  assert.equal(totalLevelPossible({ sum: 3, most: true }, [l(4)]), false);
  assert.equal(totalLevelPossible({ sum: -1 }, [l(4)]), false, 'nothing chosen');
  const star = off(mon('Stardust Dragon', 2500, 2000, { level: 8, race: 'Dragon', frameType: 'synchro', type: 'Synchro Monster' })), a = off(mon('A')), b = off(mon('B'));
  const mine = board({ graveyard: [star, a, b] });
  const step = withCount(effectsOf('Stardust Shimmer', SPELL)[0].steps[1], mine, [as(star, 'mine', 0, 'graveyard')], 0, null, { theirs: board(), self: null, turn: 3 });
  assert.equal(step.pick.totalLevel.sum, 8);
  assert.deepEqual(candidates({ mine, theirs: board(), mainDeck: [], extraDeck: [], step, self: null, source: st('Stardust Shimmer') }).map((o) => o.card.name), ['A', 'B'], 'not the monster chosen');
});

test("answers from face-up Spells and Traps: The Dragon's Bead, Rare Metalmorph, Kay'est, Mizuchi", () => {
  const pend = (kind, more = {}) => ({ by: 'kaiba', board: 'guestBoard', kind, name: 'Raigeki', id: 'q', zone: 'spelltraps', index: 1, at: 1, turn: 3, chain: [], ...more });
  const find = (s, kind, more = {}, hand = [off(mon('H'))]) => { const b = board({ s: [s], hand }); return findActivationResponses({ board: b, duel: { turn: 3, turnPlayer: 'kaiba' }, pending: pend(kind, more), room: room(b, board(), { turnPlayer: 'kaiba' }) }); };
  const bead = trap("The Dragon's Bead", x);
  assert.equal(find(bead, 'trap').length, 1);
  assert.equal(find(bead, 'spell').length, 0);
  assert.equal(find(bead, 'trap', {}, []).length, 0, 'nothing to discard');
  assert.equal(find({ ...bead, set: true, setTurn: 1 }, 'trap').filter((o) => o.from === 'stUp').length, 0);
  assert.equal(find({ ...bead, negated: true }, 'trap').length, 0);
  const metal = trap('Rare Metalmorph', x);
  const [o] = find(metal, 'spell');
  const paid = payResponse({ option: o, responder: board({ s: [metal] }), turn: 3 });
  assert.equal(cardAt(paid, 1, 'st').answered, true);
  assert.equal(find(cardAt(paid, 1, 'st'), 'spell').length, 0, 'only once');
  const scale = st('Abyss-scale of the Mizuchi', { ...x, race: 'Equip' });
  const gone = payResponse({ option: find(scale, 'spell')[0], responder: board({ s: [scale] }), turn: 3 });
  assert.deepEqual([cardAt(gone, 1, 'st').exists, gone.graveyard.map((c) => c.name)], [false, ['Abyss-scale of the Mizuchi']]);
  // Kay'est: negates and destroys the Spell, and stays.
  const rod = st("Rod of Silence - Kay'est", { ...x, race: 'Equip' }), spell = st('Raigeki', { ...K, race: 'Normal' });
  const mine = board({ s: [rod] }), theirs = board({ s: [spell] }), under = pend('spell', { id: spell.id });
  const [opt] = findActivationResponses({ board: mine, duel: { turn: 3, turnPlayer: 'kaiba' }, pending: under, room: room(mine, theirs, { turnPlayer: 'kaiba' }) });
  const link = { ...linkFor({ option: opt, by: 'yugi', board: 'hostBoard', turn: 3, under }), passed: true };
  const was = room(mine, theirs, { turnPlayer: 'kaiba', pendingActivation: under });
  const done = applyChainRule(was, { ...was, hostBoard: payResponse({ option: opt, responder: mine, turn: 3 }), duel: { ...was.duel, pendingActivation: link } });
  assert.equal(done.duel.activationAnswer.negated, true);
  assert.deepEqual([cardAt(done.guestBoard, 1, 'st').exists, done.guestBoard.graveyard.map((c) => c.name), cardAt(done.hostBoard, 1, 'st').name], [false, ['Raigeki'], "Rod of Silence - Kay'est"]);
});

test('Jar Robber answers only Pot of Greed and draws; Dark Deal only a Normal Spell, for 1000 LP', () => {
  const set = (name, more) => st(name, { ...x, ...more, set: true, setTurn: 1 });
  const find = (s, pending, lifePoints = 8000) => { const b = board({ s: [s], lifePoints }); return findActivationResponses({ board: b, duel: { turn: 3, turnPlayer: 'kaiba' }, pending: { by: 'kaiba', board: 'guestBoard', kind: 'spell', zone: 'spelltraps', index: 1, id: 'q', at: 1, turn: 3, chain: [], ...pending }, room: room(b, board(), { turnPlayer: 'kaiba' }) }).filter((o) => o.entry); };
  const jar = set('Jar Robber', { race: 'Quick-Play' }), deal = set('Dark Deal', { type: 'Trap Card', race: 'Normal' });
  assert.equal(find(jar, { name: 'Pot of Greed' }).length, 1);
  assert.equal(find(jar, { name: 'Raigeki' }).length, 0);
  assert.equal(ACTIVATION_RESPONSES['Jar Robber'].draws, 1);
  assert.equal(find(deal, { name: 'Raigeki', normal: true }).length, 1);
  assert.equal(find(deal, { name: 'Mystical Space Typhoon' }).length, 0);
  assert.equal(find(deal, { name: 'Raigeki', normal: true }, 1000).length, 0);
  assert.match(describeActivationResponse(ACTIVATION_RESPONSES['Dark Deal']), /1000 LP.*discards 1 random card/);
  assert.deepEqual([BECAME.discards.pick.side, BECAME.discards.pick.random, BECAME.becomes.destroy], ['theirs', true, true]);
});

test('Verdant Sanctuary, Skull Knight #2, Criosphinx and Spirit\'s Invitation see what happened', () => {
  const bug = mon('Bug', 1, 1, { race: 'Insect', level: 3 }), sanctuary = st('Verdant Sanctuary', x);
  const b0 = room(board({ m: [bug], s: [sanctuary] }), board()), b1 = room(board({ s: [sanctuary], graveyard: [{ ...off(bug), destroyedTurn: 3 }] }), board());
  const [t] = findTriggers(b0, b1, { me: 'yugi', board: 'hostBoard' });
  const step = withCount(t.effect.steps[0], b1.hostBoard, [], 0, null, { theirs: b1.guestBoard, self: t.self, turn: 3 });
  assert.equal(step.pick.filter.level, 3);
  const spirit = mon('Yata-Garasu', 200, 100, { type: 'Spirit Monster' }), inv = trap("Spirit's Invitation", x), crio = mon('Criosphinx', 1, 1, x);
  const back = (c) => names(findTriggers(room(board({ m: [crio, c], s: [inv] }), board()), room(board({ m: [crio], s: [inv], hand: [off(c)] }), board()), { me: 'yugi', board: 'hostBoard' })).sort();
  assert.deepEqual(back(spirit), ['Criosphinx', "Spirit's Invitation"]);
  assert.deepEqual(back(mon('Plain')), ['Criosphinx']);
  const s2 = mon('Skull Knight #2', 1000, 1200, { ...x, race: 'Fiend' });
  const tribute = (race) => { const big = mon('Big', 2400, 1, { race, level: 6, tributeSummoned: true, tributes: [{ name: s2.name, race: 'Fiend' }] }); return names(findTriggers(room(board({ m: [s2], hand: [off(big)] }), board()), room(board({ m: [big], graveyard: [off(s2)] }), board()), { me: 'yugi', board: 'hostBoard' })); };
  assert.deepEqual([tribute('Fiend'), tribute('Warrior')], [['Skull Knight #2'], []]);
});
