import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const board = (m1 = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m1[i]) || empty()), st: [null, 1, 2, 3, 4, 5, 6].map(() => empty()), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const cerberus = { id: 11, name: 'Mythical Beast Cerberus', type: 'Effect Monster', exists: true, counters: 3, user: 'a',
  desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves. Gains 500 ATK for each Spell Counter on it. At the end of the Battle Phase, if this card battled, remove all Spell Counters on it.' };
const other = { id: 22, name: 'Kuriboh', type: 'Effect Monster', exists: true, user: 'b', desc: '' };
const room = (duel, m1a) => ({ host: 'a', opponent: 'b', hostBoard: board(m1a), guestBoard: board({ 1: other }), duel: { startedAt: 1, turn: 3, turnPlayer: 'a', log: [], ...duel } });

test('a monster that battled loses its counters at the end of the Battle Phase (Mythical Beast Cerberus)', () => {
  let prev = room({ phase: 'battle' }, { 1: cerberus });
  let next = room({ phase: 'battle', pendingAttack: { by: 'a', status: 'declared', attackerIndex: 1, attackerId: 11, targetIndex: 1, targetId: 22 }, attacks: [1] }, { 1: cerberus });
  const declared = applyRoomRules(prev, next, { trusted: true });
  const { uids, ...battled } = declared.duel.battled;
  assert.deepEqual(battled, { turn: 3, ids: [11, 22], kills: [] });
  assert.deepEqual(uids, [declared.duel.pendingAttack.attackerUid, declared.duel.pendingAttack.targetUid]);
  const after = { ...declared, duel: { ...declared.duel, pendingAttack: null, phase: 'main2' } };
  const ended = applyRoomRules(declared, after, { trusted: true });
  assert.equal(ended.hostBoard.m1[1].counters, 0);
  assert.match(ended.duel.log.at(-1).text, /counters were removed/);
});

test("a monster that didn't battle keeps its counters", () => {
  const prev = room({ phase: 'battle' }, { 1: cerberus });
  const next = room({ phase: 'main2' }, { 1: cerberus });
  assert.equal(applyRoomRules(prev, next, { trusted: true }).hostBoard.m1[1].counters, 3);
});

test("a phone can't write duel.battled", () => {
  const prev = room({ phase: 'battle' }, { 1: cerberus });
  const next = room({ phase: 'battle', battled: { turn: 3, ids: [11] } }, { 1: cerberus });
  assert.equal(applyRoomRules(prev, next, { writer: 'a' }).duel.battled, undefined);
});

test("Magical Citadel of Endymion takes the counters of a card destroyed with them", async () => {
  const { applyCounterRule } = await import('../shared/counters.js');
  const citadel = { id: 33, name: 'Magical Citadel of Endymion', type: 'Spell Card', race: 'Field', exists: true, counters: 1, user: 'a',
    desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves. If a card with a Spell Counter(s) is destroyed, place its Spell Counters on this card.' };
  const prev = room({ phase: 'main1' }, { 1: cerberus });
  prev.hostBoard.st[6] = citadel;
  const next = structuredClone(prev);
  next.hostBoard.m1[1] = empty();
  next.hostBoard.graveyard = [{ ...cerberus, exists: false }];
  const out = applyCounterRule(prev, next);
  assert.equal(out.hostBoard.st[6].counters, 4);
  assert.match(out.duel.log.at(-1).text, /took the 3 Spell Counters of Mythical Beast Cerberus/);
});

test('battle protection against some monsters, and destroying any opponent\'s monster before damage', async () => {
  const { applyRestrictions } = await import('../shared/restrictions.js');
  const chick = { id: 1, name: 'Sonic Chick', exists: true, atk: 300, def: 300, desc: 'Cannot be destroyed by battle with a monster that has 1900 or more ATK.' };
  const big = { id: 2, name: 'Gene-Warped Warwolf', exists: true, atk: 2000, def: 100, desc: '' };
  const small = { id: 3, name: 'Kuriboh', exists: true, atk: 1800, def: 200, desc: '' };
  const lost = { damageToDefender: 0, damageToAttacker: 0, targetDestroyed: true, attackerDestroyed: false };
  assert.equal(applyRestrictions(lost, big, chick).targetDestroyed, false);
  assert.equal(applyRestrictions(lost, small, chick).targetDestroyed, true);
  const souza = { id: 4, name: 'X-Saber Souza', exists: true, atk: 2500, desc: "At the start of the Damage Step, if this card battles an opponent's monster: Destroy that monster." };
  const r = applyRestrictions({ damageToDefender: 0, damageToAttacker: 0 }, souza, { ...small, set: false });
  assert.equal(r.beforeDamage, 'target');
});

test('a monster that must be Fusion Summoned is flagged when revived, not when Fusion Summoned', async () => {
  const { summonProblems } = await import('../shared/restrictions.js');
  const wingman = { id: 35809262, name: 'Elemental HERO Flame Wingman', type: 'Fusion Monster', desc: '"Elemental HERO Avian" + "Elemental HERO Burstinatrix"\nMust be Fusion Summoned and cannot be Special Summoned by other ways. When this card destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the ATK of the destroyed monster in the Graveyard.' };
  assert.deepEqual(summonProblems(wingman, { how: 'special', from: 'extraDeck' }), []);
  assert.match(summonProblems(wingman, { how: 'special', from: 'graveyard' })[0], /only be Special Summoned by Fusion Summon/);
  const meklord = { id: 2, name: 'Meklord Emperor Granel', type: 'Effect Monster', desc: 'Cannot be Normal Summoned/Set. Must be Special Summoned by its own effect, and cannot be Special Summoned by other ways.' };
  assert.deepEqual(summonProblems(meklord, { how: 'special', from: 'hand' }), []);
  assert.equal(summonProblems(meklord, { how: 'special', from: 'graveyard' }).length, 1);
});
