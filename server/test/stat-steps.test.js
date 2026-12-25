import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';

const empty = () => ({ card: { exists: false } });
const row = (cards) => [0, 1, 2, 3, 4, 5].map((i) => (cards[i] ? { card: cards[i] } : empty()));
const mon = (name, id, extra = {}) => ({ id, name, desc: '', type: 'Effect Monster', atk: 2000, def: 1000, level: 4, exists: true, set: false, user: 'yugi', ...extra });
const board = (m = {}, st = {}) => ({ m1: row(m), st: row(st), hand: [], graveyard: [] });
const run = (step, mine, theirs, picks, self, turn = 5) => applyStep({ mine, theirs, step, picks, self, me: 'yugi', opponent: 'bot', turn });
const room = (host, guest, turn = 5) => ({ hostBoard: host, guestBoard: guest, duel: { turn } });
const at = (b, i) => b.m1[i].card || b.m1[i];

test('Leviathan Dragon: detach, then this card gains 500 ATK for good', () => {
  const card = mon('Number 17: Leviathan Dragon', 69610924, { type: 'XYZ Monster', desc: '2 Level 3 monsters\nOnce per turn: You can detach 1 Xyz Material from this card; this card gains 500 ATK.' });
  const p = parseActions(card);
  const [cost, gain] = p.effects[0].steps;
  assert.equal(cost.do, 'detach');
  assert.deepEqual({ do: gain.do, atk: gain.atk, until: gain.until }, { do: 'stats', atk: 500, until: null });
  const mine = board({ 2: card });
  const out = run(gain, mine, board(), [], { side: 'mine', zone: 'monsters', index: 2, card });
  assert.equal(currentStats(room(out.mine, board(), 9), 'hostBoard', 2).atk, 2500);
});

test('Ice Princess Zereort: the target\'s ATK becomes 0', () => {
  const zereort = mon('Ice Princess Zereort', 39744713, { type: 'XYZ Monster', desc: '2 Level 5 Winged Beast-Type monsters\nYou can detach 1 Xyz Material from this card, then target 1 face-up monster your opponent controls; its ATK becomes 0.' });
  const step = parseActions(zereort).effects[0].steps[1];
  assert.deepEqual(step.set, { atk: 0 });
  const theirs = board({ 1: mon('Tiger Dragon', 9, { atk: 2400, def: 1500 }) });
  const out = run(step, board({ 2: zereort }), theirs, [{ side: 'theirs', zone: 'monsters', index: 1 }]);
  const stats = currentStats(room(out.mine, out.theirs), 'guestBoard', 1);
  assert.equal(stats.atk, 0);
  assert.equal(stats.def, 1500);
});

test('Rush Recklessly: +700 until the end of this turn only', () => {
  const rush = { id: 70046172, name: 'Rush Recklessly', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 face-up monster on the field; it gains 700 ATK until the end of this turn.', exists: true };
  const step = parseActions(rush).effects[0].steps[0];
  assert.equal(step.until, 'turn');
  const out = run(step, board({ 1: mon('Ox', 5) }), board(), [{ side: 'mine', zone: 'monsters', index: 1 }]);
  assert.equal(currentStats(room(out.mine, board(), 5), 'hostBoard', 1).atk, 2700);
  assert.equal(currentStats(room(out.mine, board(), 6), 'hostBoard', 1).atk, 2000);
});

test('halved, and all monsters your opponent controls lose ATK', () => {
  const half = parseActions({ id: 3, name: 'Half Test', type: 'Effect Monster', desc: 'Once per turn: You can target 1 face-up monster your opponent controls; its ATK is halved until the end of this turn.' }).effects[0].steps[0];
  const theirs = board({ 1: mon('Big', 6, { atk: 3000 }), 2: mon('Small', 7, { atk: 1000 }) });
  let out = run(half, board(), theirs, [{ side: 'theirs', zone: 'monsters', index: 1 }]);
  assert.equal(currentStats(room(out.mine, out.theirs), 'guestBoard', 1).atk, 1500);
  const all = parseActions({ id: 4, name: 'All Test', type: 'Effect Monster', desc: 'Once per turn: You can discard 1 card; all monsters your opponent controls lose 500 ATK.' }).effects[0].steps[1];
  assert.equal(all.pick.all, true);
  const picks = candidates({ mine: board(), theirs, step: all });
  out = run(all, board(), theirs, picks);
  assert.equal(at(out.theirs, 1).gained.atk, -500);
  assert.equal(at(out.theirs, 2).gained.atk, -500);
});

test('lasting text stays lasting: Command Knight, Element Dragon, an Equip Spell', () => {
  const lasting = [
    { name: 'Command Knight', type: 'Effect Monster', desc: 'All Warrior monsters you control gain 400 ATK. If you control another monster, monsters your opponent controls cannot target this card for an attack.' },
    { name: 'Element Dragon', type: 'Effect Monster', desc: 'This card gets these effects based on the Attributes of monsters on the field: ● FIRE: This card gains 500 ATK. ● WIND: This card can make a second attack.' },
    { name: 'Lightsworn Sabre', type: 'Spell Card', race: 'Equip', desc: 'Equip only to a "Lightsworn" monster. It gains 700 ATK.' },
  ];
  lasting.forEach((c, i) => assert.equal(parseActions({ id: 900 + i, ...c }).effects.filter((e) => e.steps.some((s) => s.do === 'stats')).length, 0, c.name));
});
