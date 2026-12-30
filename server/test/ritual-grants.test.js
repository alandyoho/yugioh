// The Djinns of Rituals, Spirits that stay on the field, and Chains of 3 or more links.
import test from 'node:test';
import assert from 'node:assert/strict';
import { djinnsIn, ritualWith } from '../shared/ritual-grants.js';
import { triggeredEffects } from '../shared/card-actions.js';
import { activeLocks, lockOn } from '../shared/lockdown.js';
import { isUnaffected } from '../shared/restrictions.js';
import { topLockProblems } from '../shared/top-rules.js';
import { upkeepOf } from '../shared/upkeep.js';
import { chainResolved } from '../shared/moments.js';
import { applyChainRule } from '../shared/activation-responses.js';
import { applyEndPhaseRule } from '../src/rules.js';

let id = 5000;
const mon = (name, more = {}) => ({ id: ++id, uid: `r${id}`, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1000, def: 1000, desc: '', exists: true, user: 'yugi', ...more });
const row = (cards, n) => [null, ...Array.from({ length: n }, (_, i) => cards[i] || { exists: false })];
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: row(m, 5), st: row(s, 6), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (host, guest = {}, duel = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard: board(host), guestBoard: board(guest), duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [], ...duel } });
const D = (x) => `Djinn ${x} of Rituals`;
const made = (x, more = {}) => mon('Relinquished', { type: 'Ritual Effect Monster', ritualWith: [D(x)], ...more });

test('the Djinns in a graveyard can be used, and the Ritual Monster remembers them', () => {
  assert.deepEqual(djinnsIn([mon('Kuriboh'), mon(D('Presider'))]).map((x) => x.index), [1]);
  assert.deepEqual(ritualWith([mon('Kuriboh'), mon(D('Releaser')), mon(D('Releaser'))]), { ritualWith: [D('Releaser')] });
  assert.deepEqual(ritualWith([mon('Kuriboh')]), {});
});

test('Releaser stops only the other player Special Summoning, while the monster is face-up', () => {
  const stops = (user, more) => topLockProblems(room({ m: [made('Releaser', more)] }), user, { kind: 'special', card: mon('X', { exists: false }) }).filter((p) => /Releaser/.test(p)).length;
  assert.deepEqual([stops('joey'), stops('yugi'), stops('joey', { set: true })], [1, 0, 0]);
});

test('Disserere: unaffected by Traps, not Spells', () => {
  const m = made('Disserere'), own = board({ m: [m] });
  const by = (type) => isUnaffected(m, { by: mon('Y', { type, user: 'joey' }), own, other: board() });
  assert.deepEqual([by('Trap Card'), by('Spell Card')], [true, false]);
});

test('Cursenchanter negates Synchro Monsters, even while the Ritual Monster itself is negated', () => {
  for (const s of [[], [mon('Skill Drain', { type: 'Trap Card', race: 'Continuous' })]]) {
    const locks = activeLocks(room({ m: [made('Cursenchanter')], s }));
    assert.equal(lockOn(locks.filter((l) => l.name === D('Cursenchanter')), mon('S', { type: 'Synchro Monster' }), 'm1', 'guestBoard'), D('Cursenchanter'));
    assert.equal(lockOn(locks.filter((l) => l.name === D('Cursenchanter')), mon('E'), 'm1', 'guestBoard'), null);
  }
});

test('Presider and Prognosticator give the Ritual Monster an effect', () => {
  assert.deepEqual(triggeredEffects(made('Presider'), 'battleKill').map((e) => e.steps[0].do), ['draw']);
  assert.deepEqual(triggeredEffects(made('Prognosticator'), 'battleDamage').map((e) => e.steps[0].pick.side), ['theirs']);
  assert.deepEqual(triggeredEffects(mon('Relinquished'), 'battleKill'), []);
});

test('Spirits return in the End Phase unless something lets them stay', () => {
  const desc = 'During the End Phase of the turn this card is Normal Summoned or flipped face-up: Return it to the hand.';
  const back = ({ m = [], s = [], foe = {} } = {}, more = {}) => {
    const spirit = mon('Spirit', { type: 'Spirit Monster', desc, summonedTurn: 3, ...more });
    const before = room({ m: [spirit, ...m], s: s.map((c) => (c.name === 'Mirror of Yata' ? { ...c, equippedTo: { id: spirit.id, uid: spirit.uid } } : c)) }, foe, { phase: 'main2' });
    return applyEndPhaseRule(before, { ...before, duel: { ...before.duel, phase: 'end' } }).hostBoard.hand.length;
  };
  const machine = () => mon('Spiritual Energy Settle Machine', { type: 'Spell Card', race: 'Continuous' });
  assert.equal(back(), 1);
  assert.deepEqual([back({ m: [mon('Izanagi')] }), back({ s: [mon('Mirror of Yata', { type: 'Spell Card', race: 'Equip' })] }), back({ s: [machine()] }), back({ foe: { s: [machine()] } })], [0, 0, 0, 0]);
  assert.equal(back({ foe: { m: [mon('Izanagi')] } }), 1);
});

test('Spiritual Energy Settle Machine is kept by discarding in the End Phase', () => {
  assert.deepEqual(upkeepOf({ desc: 'Discard 1 card from your hand during each of your End Phases. If you do not, destroy this card.' }), { phase: 'end', costs: [{ kind: 'send', filter: { kind: 'card' } }] });
});

test('a Chain of 2 or more links is noted once it resolves, with whether their names differ', () => {
  const link = (name, at, by, more = {}) => ({ by, board: by === 'yugi' ? 'hostBoard' : 'guestBoard', kind: 'trap', name, id: at, zone: 'spelltraps', index: 1, at, turn: 3, ...more });
  const run = (names) => {
    const chain = [link(names[0], 1, 'yugi'), link(names[1], 2, 'joey', { response: names[1] })];
    const top = link(names[2], 3, 'yugi', { response: names[2], chain: names[3] === 'short' ? [chain[0]] : chain, passed: true });
    const before = room({}, {}, { pendingActivation: { ...top, passed: false } }), after = applyChainRule(before, room({}, {}, { pendingActivation: top }));
    return chainResolved(before, after);
  };
  assert.deepEqual([run(['A', 'Seven Tools of the Bandit', 'Solemn Judgment']).distinct, run(['Solemn Judgment', 'Seven Tools of the Bandit', 'Solemn Judgment']).distinct], [true, false]);
  assert.equal(run(['A', 'B', 'Solemn Judgment']).n, 3);
  assert.equal(run(['A', 'B', 'Solemn Judgment', 'short']).n, 2);
});
