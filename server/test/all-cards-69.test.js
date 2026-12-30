import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { findActivationResponses, applyChainRule, followUpEffect, payResponse, linkFor } from '../shared/activation-responses.js';
import { findSummonResponses } from '../shared/summon-responses.js';
import { applyStep } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
import { withCount, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import fs from 'node:fs';
let id = 68950;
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
const later = (r) => (r.duel.later || []).map((l) => [l.kind, l.at, l.turn, l.ids]);
const opts = (r) => findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingActivation, room: r });

test("Gravekeeper's Oracle: 1 Gravekeeper's monster is enough, and its Tributes set the ATK and the number of effects", async (t) => {
  const oracle = real("Gravekeeper's Oracle", { tributes: [{ name: "Gravekeeper's Spy", level: 4 }, { name: "Gravekeeper's Guard", level: 4 }, { name: 'Kuriboh', level: 1 }] });
  const mine = board({ m: [oracle] }), self = { side: 'mine', zone: 'monsters', index: 1, id: oracle.id, card: oracle };
  const choice = withCount(steps(oracle.name)[0], mine, [], 0, null, { theirs: board(), self, turn: 3 });
  assert.equal(choice.upTo, 2);
  const foe = card('Foe', { user: 'kaiba', atk: 2500, def: 2100 }), hidden = card('Hidden', { user: 'kaiba', set: true, defensePosition: true });
  const out = run(choice.steps.flat(), mine, board({ m: [foe, hidden] }), undefined, self);
  assert.equal(now(out.mine, 1).atk, 2000 + 900);
  assert.deepEqual(M(out.theirs).map((c) => c.name), ['Foe']);
  assert.equal(currentStats(room(out.mine, out.theirs), 'guestBoard', 1).atk, 500);
  const tribute = await import('../../src/utils/tribute.js').catch(() => null);
  if (!tribute) return t.diagnostic('the app is not here');
  assert.deepEqual([tribute.tributeWorth(card("Gravekeeper's Spy"), oracle), tribute.tributeWorth(card('Kuriboh'), oracle)], [2, 1]);
});

test('Common Soul: the Neo-Spacian goes to the side of the selected monster, which gains its ATK', () => {
  const soul = spellCard('Common Soul'), neo = card('Neo-Spacian Test', { atk: 800, exists: false }), foe = card('Foe', { user: 'kaiba', atk: 1000 }), own = card('Own', { atk: 1000 });
  const self = { side: 'mine', zone: 'spelltraps', index: 1, id: soul.id, card: soul };
  const at = (side) => run(steps(soul.name), board({ m: [own], s: [soul], hand: [neo] }), board({ m: [foe] }), (l) => l.filter((o) => o.zone === 'hand' || o.side === side).slice(0, 1), self);
  const theirs = at('theirs'), mine = at('mine');
  assert.deepEqual([M(theirs.theirs).map((c) => c.name), M(theirs.mine).map((c) => c.name)], [['Foe', neo.name], ['Own']]);
  assert.deepEqual([M(mine.mine).map((c) => c.name), now(mine.mine, 1).atk], [['Own', neo.name], 1800]);
  assert.equal(currentStats(room(theirs.mine, theirs.theirs), 'guestBoard', 1).atk, 1800);
  // The Spell leaves: the Neo-Spacian goes back to its owner's hand, from either side.
  for (const x of [theirs, mine]) {
    const after = go(room(x.mine, x.theirs), (n) => { n.hostBoard.graveyard.push({ ...soul, exists: false }); n.hostBoard.st[1] = gone; }, 'yugi');
    assert.deepEqual([after.hostBoard.hand.map((c) => c.name), [...M(after.hostBoard), ...M(after.guestBoard)].map((c) => c.name).sort()], [[neo.name], ['Foe', 'Own']]);
  }
});

test('Reversal Quiz: the called kind is what the top card is checked against', () => {
  const step = withCount(steps('Reversal Quiz')[2], board(), [], 0, 'trap', { theirs: board(), self: null, turn: 3 });
  assert.equal(step.filter.kind, 'trap');
  assert.equal(steps('Reversal Quiz')[3].do, 'swapLp');
});

const chain = (trap, foe, mine = {}) => {
  const target = { by: 'kaiba', board: 'guestBoard', kind: 'spell', name: foe.name, id: foe.id, uid: foe.uid, zone: 'spelltraps', index: 1, at: 7, turn: 3 };
  return room(board({ s: [trap], ...mine }), board({ s: [foe], hand: [card('In Hand', { user: 'kaiba' })] }), { pendingActivation: target });
};
const answered = (r) => {
  const [option] = opts(r), n = structuredClone(r);
  Object.assign(n.hostBoard, payResponse({ option, responder: r.hostBoard, turn: 3 }));
  n.duel.pendingActivation = { ...linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 3, under: r.duel.pendingActivation }), passed: true };
  return applyChainRule(r, n);
};
test('Bending Destiny banishes what it negates until the End Phase, and answers a Normal Summon', () => {
  const trap = real('Bending Destiny', { set: true, setTurn: 1 }), foe = spellCard('Their Spell', { user: 'kaiba' }), lady = card('Fortune Lady Test');
  assert.equal(opts(chain(trap, foe, { m: [lady, card('Other')] })).length, 0);
  const out = answered(chain(trap, foe, { m: [lady] }));
  assert.deepEqual([S(out.guestBoard).length, out.guestBoard.banishedZone.map((c) => c.name), later(out)], [0, ['Their Spell'], [['toHand', 'end', 3, [foe.uid]]]]);
  const home = go({ ...out, duel: { ...out.duel, phase: 'main2' } }, (n) => { n.duel.phase = 'end'; }, 'yugi');
  assert.deepEqual([home.guestBoard.banishedZone.length, home.guestBoard.hand.some((c) => c.name === 'Their Spell')], [0, true]);
  const came = card('Came', { user: 'kaiba' });
  const can = (how, m) => { const b = board({ s: [trap], m }), g = board({ m: [came] }); return findSummonResponses({ board: b, duel: { turn: 3, turnPlayer: 'kaiba' }, pending: { by: 'kaiba', board: 'guestBoard', summons: [{ how, index: 1, id: came.id, uid: came.uid, name: came.name, atk: 1500 }] }, room: room(b, g) }).filter((o) => o.entry).length; };
  assert.deepEqual([can('normal', [lady]), can('special', [lady]), can('normal', [lady, card('Other')])], [1, 0, 0]);
});

test('Rebound negates, then sends a card from their hand or field', () => {
  const trap = real('Rebound', { set: true, setTurn: 1 }), foe = spellCard('Their Spell', { user: 'kaiba' });
  const out = answered(chain(trap, foe));
  const up = out.duel.followUps.find((x) => x.name === 'Rebound');
  assert.equal(up.user, 'yugi');
  assert.deepEqual(followUpEffect(up, trap).steps[0].steps.map((l) => l[0].pick.from), [['hand'], ['monsters', 'spelltraps']]);
});

test('Raging Cloudian brings back a Cloudian destroyed by its own effect, and keeps it in Attack Position', () => {
  const cloud = real('Cloudian - Cirrostratus'), trap = real('Raging Cloudian', { set: true, setTurn: 1 });
  const before = room(board({ m: [cloud], s: [trap] }), board());
  const after = go(before, (n) => { n.hostBoard.m1[1] = { ...cloud, defensePosition: true }; });
  assert.deepEqual(after.hostBoard.graveyard.map((c) => c.name), [cloud.name]);
  const offer = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === trap.name);
  assert.equal(offer.length, 1);
  const out = run(offer[0].effect.steps, after.hostBoard, after.guestBoard, undefined, offer[0].self);
  const back = M(out.mine)[0];
  assert.deepEqual([back.name, back.counters, !!back.defensePosition, back.fogHeld], [cloud.name, 1, false, true]);
  const turned = applyStep({ mine: out.mine, theirs: out.theirs, step: { do: 'position', to: 'defense', pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 } }, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: back }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.equal(!!M(turned.mine)[0].defensePosition, false);
  // One that was destroyed in another way isn't offered.
  const other = go(before, (n) => { n.hostBoard.m1[1] = gone; n.hostBoard.graveyard = [{ ...cloud, exists: false, destroyedTurn: 3 }]; });
  assert.equal(findTriggers(before, other, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === trap.name).length, 0);
});

test("Horseytail's Token destroyed by battle with a Plant: its controller sends a card from the hand", () => {
  const tail = real('Horseytail', { exists: false }), token = card('Horseytail Token', { user: 'kaiba', isToken: true, race: 'Plant', atk: 0, def: 0, defensePosition: true });
  const asks = (race) => {
    const plant = card('Attacker', { race });
    const pending = { by: 'yugi', status: 'declared', at: 9, attackerIndex: 1, attackerId: plant.id, attackerUid: plant.uid, targetIndex: 1, targetId: token.id, targetUid: token.uid };
    const before = room(board({ m: [plant], graveyard: [tail] }), board({ m: [token], hand: [card('Kept', { user: 'kaiba' })] }), { phase: 'battle', pendingAttack: pending });
    const after = go(before, (n) => { n.guestBoard.m1[1] = gone; n.duel.pendingAttack = null; }, 'yugi');
    return findTriggers(before, after, { me: 'kaiba', board: 'guestBoard' }).filter((t) => t.card.name === 'Horseytail').map((t) => [t.effect.steps[0].pick.from, t.effect.steps[0].to, t.self]);
  };
  assert.deepEqual([asks('Plant'), asks('Warrior')], [[[['hand'], 'graveyard', null]], []]);
});
