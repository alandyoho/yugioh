import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { findActivationResponses, applyChainRule, payResponse, linkFor } from '../shared/activation-responses.js';
import { laterEntry, applyLaterRule } from '../shared/later.js';
import { summonProblems } from '../shared/restrictions.js';
import { settleReturns } from '../src/duelDecks.js';
import { applyStep } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
import { withCount, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import fs from 'node:fs';
let id = 69950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const now = (mine, i, theirs = board()) => currentStats(room(mine, theirs), 'hostBoard', i);

const trapCard = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const go = (from, change, by = 'kaiba') => { const n = structuredClone(from); change(n); return applyRoomRules(from, n, { by, writer: by }); };
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const S = (r) => r.st.map((s) => s.card || s).filter((c) => c.exists);
const steps = (name, i = 0) => read(name, i).steps;
const see = (step, mine, theirs, picks = [], last = 0) => withCount(step, mine, picks, last, null, { theirs, self: null, turn: 3 });
const run = (list, mine, theirs, choose = (o) => o.slice(0, 1), self = null) => {
  let last = [], moved = 0;
  for (const written of list) {
    const step = withCount(written, mine, last, moved, null, { theirs, self, turn: 3 });
    const all = step.pick ? candidates({ mine, theirs, step, self }) : [];
    const picks = step.pick && step.pick.all ? all : choose(all, step);
    const r = applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self });
    mine = r.mine; theirs = r.theirs; moved = r.moved; last = picks;
  }
  return { mine, theirs };
};
const opts = (r) => findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingActivation, room: r });

const chain = (trap, foe, mine = {}) => {
  const target = { by: 'kaiba', board: 'guestBoard', kind: 'spell', name: foe.name, id: foe.id, uid: foe.uid, zone: 'spelltraps', index: 1, at: 7, turn: 3 };
  return room(board({ s: [trap], ...mine }), board({ s: [foe], hand: [card('In Hand', { user: 'kaiba' })] }), { pendingActivation: target });
};
const answered = (r, which = 0) => {
  const option = opts(r)[which], n = structuredClone(r);
  Object.assign(n.hostBoard, payResponse({ option, responder: r.hostBoard, discard: r.hostBoard.hand[0], tribute: r.hostBoard.hand[0], turn: 3 }));
  n.duel.pendingActivation = { ...linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 3, under: r.duel.pendingActivation }), passed: true };
  return applyChainRule(r, n);
};

test('Spell Vanishing discards 2 cards and takes every copy from the hand and the Deck', () => {
  const trap = real('Spell Vanishing', { set: true, setTurn: 1 }), foe = spellCard('Their Spell', { user: 'kaiba' });
  const copy = (n) => spellCard('Their Spell', { user: 'kaiba', uid: `copy${n}`, exists: false }), keep = card('Kept', { user: 'kaiba', exists: false });
  const hand = [card('A'), card('B'), card('C')];
  assert.equal(opts(chain(trap, foe, { hand: hand.slice(0, 1) })).length, 0);
  const r = chain(trap, foe, { hand });
  r.guestBoard.hand = [copy(1), keep];
  const out = answered(r);
  assert.deepEqual([out.hostBoard.hand.map((c) => c.name), out.hostBoard.graveyard.map((c) => c.name).sort()], [['C'], ['A', 'B', 'Spell Vanishing']]);
  assert.deepEqual([out.guestBoard.hand.map((c) => c.name), out.guestBoard.graveyard.length], [['Kept'], 2]);
  const decks = { kaiba: { mainDeck: [copy(2), keep, copy(3)], extraDeck: [] } };
  const settled = settleReturns(out, (u) => decks[u], (u, d) => { decks[u] = d; });
  assert.deepEqual([decks.kaiba.mainDeck.map((c) => c.name), settled.guestBoard.graveyard.length, settled.guestBoard.deckCount], [['Kept'], 4, 1]);
});

test('Spell Shield Type-8 has two ways to negate a Spell', () => {
  const trap = real('Spell Shield Type-8', { set: true, setTurn: 1 }), foe = spellCard('Their Spell', { user: 'kaiba' });
  assert.deepEqual(opts(chain(trap, foe)).map((o) => !!o.entry.judged), [true]);
  const r = chain(trap, foe, { hand: [spellCard('Cost')] });
  const list = opts(r);
  assert.equal(list.length, 2);
  const which = list.findIndex((o) => !o.entry.judged), out = answered(r, which);
  assert.deepEqual([out.hostBoard.hand.length, out.guestBoard.graveyard.map((c) => c.name), S(out.guestBoard).length], [0, ['Their Spell'], 0]);
});

test("Number 63: in the opponent's next Standby Phase each player draws 1 card", () => {
  const shamoji = real('Number 63: Shamoji Soldier');
  const step = parseActions(shamoji).effects.flatMap((e) => e.steps).find((x) => x.do === 'later');
  const entry = laterEntry({ turn: 3, turnPlayer: 'yugi' }, step, { me: 'yugi', ids: [shamoji.uid], source: shamoji.name });
  assert.equal(entry.turn, 4);
  const out = applyLaterRule(room(board(), board(), { turn: 4, turnPlayer: 'kaiba', phase: 'draw', later: [entry] }), room(board(), board(), { turn: 4, turnPlayer: 'kaiba', phase: 'standby', later: [entry] }));
  assert.deepEqual([out.hostBoard.returning, out.guestBoard.returning, out.duel.later], [[{ draw: 1 }], [{ draw: 1 }], []]);
});

test("Tualatin stops the opponent Summoning monsters of the chosen Attribute", () => {
  const tual = real('Tualatin', { barsKind: 'FIRE' }), fire = card('Fire', { attribute: 'FIRE' }), wind = card('Wind', { attribute: 'WIND' });
  const problems = (c, how, boards) => summonProblems(c, { how, boards, duel: { turn: 3 }, username: 'kaiba' }).filter((p) => /Tualatin/.test(p)).length;
  const own = board({ m: [tual] });
  assert.deepEqual([problems(fire, 'normal', [board(), own]), problems(fire, 'special', [board(), own]), problems(fire, 'set', [board(), own]), problems(wind, 'normal', [board(), own]), problems(fire, 'normal', [own, board()])], [1, 1, 0, 0, 0]);
});

test('Power Capsule: the Token takes after the Viper, which can gain 400 ATK instead', () => {
  const viper = real('Victory Viper XX03'), cap = spellCard('Power Capsule');
  const [mark, choose, off] = steps('Power Capsule');
  const gain = run([mark, choose.steps[0][0], off], board({ m: [viper] }), board());
  assert.deepEqual([now(gain.mine, 1).atk, M(gain.mine)[0].capsuled || null], [viper.atk + 400, null]);
  const made = run([mark, choose.steps[2][0], off], board({ m: [viper], s: [cap] }), board(), undefined, { side: 'mine', zone: 'spelltraps', index: 1, id: cap.id, card: cap });
  assert.deepEqual([M(made.mine).length, M(made.mine)[1].optionOf], [2, viper.uid]);
});

test('Seismic Shockwave is offered for a destroyed Dinosaur, goes in the 3rd Standby Phase, then gets one back', () => {
  const trap = real('Seismic Shockwave', { set: true, setTurn: 1 }), dino = card('Dino', { race: 'Dinosaur' });
  const offered = (race) => {
    const before = room(board({ m: [{ ...dino, race }], s: [trap] }), board());
    const after = go(before, (n) => { n.hostBoard.m1[1] = gone; n.hostBoard.graveyard = [{ ...dino, race, exists: false, destroyedTurn: 3 }]; }, 'kaiba');
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === trap.name);
  };
  assert.deepEqual([offered('Dinosaur').length, offered('Warrior').length], [1, 0]);
  const up = { ...trap, set: false }, step = offered('Dinosaur')[0].effect.steps[1];
  const entry = laterEntry({ turn: 3, turnPlayer: 'yugi' }, step, { me: 'yugi', ids: [up.uid], source: up.name });
  assert.equal(entry.turn, 9);
  const at = (phase) => room(board({ s: [up], graveyard: [{ ...dino, exists: false }] }), board(), { turn: 9, turnPlayer: 'yugi', phase, later: [entry] });
  const after = applyLaterRule(at('draw'), at('standby'));
  assert.equal(S(after.hostBoard).length, 0);
  assert.equal(findTriggers(at('draw'), after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === trap.name).length, 1);
});

test("Particle Fusion: the Fusion Monster gains the ATK of a Gem-Knight used for it", () => {
  const pf = spellCard('Particle Fusion', { ...real('Particle Fusion') }), garnet = card('Gem-Knight Garnet', { atk: 1900, exists: false }), other = card('Gem-Knight Tourmaline', { atk: 1600, exists: false });
  const ruby = card('Gem-Knight Ruby', { atk: 2500, frameType: 'fusion', type: 'Fusion Monster', specialSummoned: true, summonedTurn: 3, particled: pf.uid, materialsUsed: [{ id: garnet.id, name: garnet.name, atk: 1900 }] });
  const before = room(board({ m: [ruby], s: [pf], graveyard: [garnet, other] }), board());
  const after = go(before, (n) => { n.hostBoard.st[1] = gone; n.hostBoard.graveyard.push({ ...pf, exists: false }); }, 'yugi');
  const [offer] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === pf.name);
  assert.ok(offer);
  const seen = [];
  const out = run(offer.effect.steps, after.hostBoard, after.guestBoard, (l, st) => { if (st.pick.madeFrom || (st.pick.from[0] === 'graveyard' && st.do === 'mark')) seen.push(...l.map((o) => o.card.name)); return l.slice(0, 1); }, offer.self);
  assert.deepEqual([seen, now(out.mine, 1).atk, out.mine.banishedZone.length], [['Gem-Knight Garnet'], 4400, 1]);
});

test('a Fusion Summon by a card effect keeps its materials, and the ATK Power Bond gives', () => {
  const made = { ...card('Fused', { atk: 2000, frameType: 'fusion', type: 'Fusion Monster' }), exists: false, materialsUsed: [{ id: 1, name: 'A' }], gained: { atk: 2000, def: 0 } };
  const put = (zone) => M(applyStep({ mine: board({ graveyard: [made] }), theirs: board(), step: { do: 'move', pick: { from: ['extraDeck'], side: 'mine', filter: {}, n: 1 }, to: 'field' }, picks: [{ key: 'f', card: made, side: 'mine', zone, index: 0 }], me: 'yugi', opponent: 'kaiba', turn: 3, position: 'attack' }).mine)[0];
  assert.deepEqual([put('taken').materialsUsed, put('taken').gained], [[{ id: 1, name: 'A' }], { atk: 2000, def: 0 }]);
  // One that comes back from the graveyard starts fresh.
  assert.deepEqual([put('graveyard').materialsUsed, put('graveyard').gained], [undefined, undefined]);
});

test('a monster keeps the turn it was Summoned when an effect writes it back without it', () => {
  const m = card('Fresh', { summonedTurn: 3, specialSummoned: true, arrived: 'a1' });
  const { summonedTurn, ...stale } = m;
  assert.equal(M(go(room(board({ m: [m] }), board()), (n) => { n.hostBoard.m1[1] = stale; }, 'yugi').hostBoard)[0].summonedTurn, 3);
});
