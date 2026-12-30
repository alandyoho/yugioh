import test from 'node:test';
import assert from 'node:assert/strict';
import { applyStep } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
import { applyBattleSubstitutes } from '../shared/unions.js';
import { applyBanishOnLeaveRule } from '../src/rules.js';
import { settleReturns } from '../src/duelDecks.js';
import { withoutSubstitutes } from '../shared/substitutes.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = (cards) => [empty(), ...[1, 2, 3, 4, 5].map((i) => cards[i] || empty())];
const board = (m = {}, st = {}) => ({ m1: row(m), st: row(st), hand: [], graveyard: [], banishedZone: [] });
const mon = (id, name, desc = '', extra = {}) => ({ id, name, desc, type: 'Effect Monster', atk: 1000, def: 1000, exists: true, user: 'me', ...extra });
const raigeki = { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, all: true }, to: 'graveyard', destroy: true };
const picksOf = (b, side) => b.m1.map((z, index) => ({ z, index })).filter(({ z }) => z.exists || (z.card && z.card.exists)).map(({ z, index }) => ({ side, zone: 'monsters', index, card: z.card || z }));

const GEARFRAME = 'If the equipped monster would be destroyed by battle or card effect, destroy this card instead.';
const ARK = 'If this face-up card on the field would be destroyed by battle or card effect, you can detach 1 material from this card instead.';
const RESTRICT = 'If this card would be destroyed by battle, destroy that equipped monster instead.';

test('a card effect destroys the equip that says so, not the monster it saves', () => {
  const theirs = board({ 1: mon(11, 'Ox', '', { user: 'them' }) }, { 1: mon(21, 'Machina Gearframe', GEARFRAME, { user: 'them', equippedTo: { index: 1, id: 11 } }) });
  const out = applyStep({ mine: board(), theirs, step: raigeki, picks: picksOf(theirs, 'theirs'), me: 'me', opponent: 'them' });
  assert.equal(out.theirs.m1[1].name, 'Ox');
  assert.deepEqual(out.theirs.graveyard.map((c) => c.name), ['Machina Gearframe']);
  assert.deepEqual(out.replaced, ['Machina Gearframe was destroyed instead of Ox.']);
});

test('an Xyz Monster detaches a material instead; with none left it is destroyed', () => {
  const ark = mon(12, 'Number 101: Silent Honor ARK', ARK, { user: 'them', xyzMaterials: [mon(31, 'Mat A', '', { user: 'them' }), mon(32, 'Mat B', '', { user: 'them' })] });
  const theirs = board({ 1: ark });
  const once = applyStep({ mine: board(), theirs, step: raigeki, picks: picksOf(theirs, 'theirs'), me: 'me', opponent: 'them' });
  assert.deepEqual(once.theirs.m1[1].xyzMaterials.map((m) => m.name), ['Mat B']);
  assert.deepEqual(once.theirs.graveyard.map((c) => c.name), ['Mat A']);
  const bare = board({ 1: { ...ark, xyzMaterials: [] } });
  const gone = applyStep({ mine: board(), theirs: bare, step: raigeki, picks: picksOf(bare, 'theirs'), me: 'me', opponent: 'them' });
  assert.equal(gone.theirs.graveyard[0].name, 'Number 101: Silent Honor ARK');
});

test('a battle-only substitute does nothing against a card effect', () => {
  const theirs = board({ 1: mon(13, 'Thousand-Eyes Restrict', RESTRICT, { user: 'them' }) }, { 1: mon(22, 'Ox', '', { user: 'them', equipMonster: true, equippedTo: { index: 1, id: 13 } }) });
  const out = applyStep({ mine: board(), theirs, step: raigeki, picks: picksOf(theirs, 'theirs'), me: 'me', opponent: 'them' });
  assert.equal(out.theirs.graveyard.some((c) => c.name === 'Thousand-Eyes Restrict'), true);
});

test('in battle, an Xyz Monster detaches instead and stays on the field', () => {
  const ark = mon(12, 'Number 101: Silent Honor ARK', ARK, { user: 'them', xyzMaterials: [mon(31, 'Mat A', '', { user: 'them' }), mon(32, 'Mat B', '', { user: 'them' })] });
  const previous = { host: 'me', opponent: 'them', hostBoard: board({ 1: mon(1, 'Attacker', '') }), guestBoard: board({ 2: ark }), duel: { turn: 3, pendingAttack: { at: 5, by: 'me', attackerIndex: 1, attackerId: 1, targetIndex: 2, targetId: 12 } } };
  const next = { ...previous, guestBoard: { ...board(), graveyard: [{ ...ark, exists: false }, ...ark.xyzMaterials] }, duel: { turn: 3, log: [] } };
  const out = applyBattleSubstitutes(previous, next);
  assert.equal(out.guestBoard.m1[2].name, 'Number 101: Silent Honor ARK');
  assert.deepEqual(out.guestBoard.m1[2].xyzMaterials.map((m) => m.name), ['Mat B']);
  assert.deepEqual(out.guestBoard.graveyard.map((c) => c.name), ['Mat A']);
});

test('Dark Magician of Chaos is banished instead; Kristya goes to the top of the Deck', () => {
  const dmoc = mon(14, 'Dark Magician of Chaos', 'If this face-up card would leave the field, banish it instead.');
  const kristya = mon(15, 'Archlord Kristya', 'If this face-up card would be sent from the field to the GY, place it on top of the Deck, instead.');
  const previous = { host: 'me', opponent: 'them', hostBoard: board({ 1: dmoc, 2: kristya }), guestBoard: board(), duel: { turn: 3, log: [] } };
  const next = { ...previous, hostBoard: { ...board(), hand: [{ ...dmoc, exists: false }], graveyard: [{ ...kristya, exists: false }] } };
  const out = applyBanishOnLeaveRule(previous, next);
  assert.deepEqual(out.hostBoard.banishedZone.map((c) => c.name), ['Dark Magician of Chaos']);
  assert.deepEqual(out.hostBoard.hand, []);
  assert.deepEqual(out.hostBoard.graveyard, []);
  assert.equal(out.hostBoard.returning[0].top, true);
  let stored = { mainDeck: [{ name: 'A' }, { name: 'B' }], extraDeck: [] };
  settleReturns(out, () => stored, (_, s) => { stored = s; });
  assert.equal(stored.mainDeck[0].name, 'Archlord Kristya');
  // Face-down when it left: the rule doesn't apply.
  const setPrev = { ...previous, hostBoard: board({ 1: { ...dmoc, set: true } }) };
  const setOut = applyBanishOnLeaveRule(setPrev, { ...setPrev, hostBoard: { ...board(), graveyard: [{ ...dmoc, exists: false }] } });
  assert.equal(setOut.hostBoard.graveyard.length, 1);
});

test('the substitute sentences are taken out of the text left for the player', () => {
  assert.equal(withoutSubstitutes(`Gains 500 ATK. ${GEARFRAME} Once per turn: draw 1 card.`), 'Gains 500 ATK. Once per turn: draw 1 card.');
});

test("an equip saves only the copy it's equipped to", () => {
  const theirs = board({ 1: mon(11, 'Ox', '', { user: 'them' }), 2: mon(11, 'Ox', '', { user: 'them' }) }, { 1: mon(21, 'Machina Gearframe', GEARFRAME, { user: 'them', equippedTo: { index: 2, id: 11 } }) });
  const out = applyStep({ mine: board(), theirs, step: raigeki, picks: picksOf(theirs, 'theirs'), me: 'me', opponent: 'them' });
  assert.equal(out.theirs.m1[2].name, 'Ox');
  assert.equal((out.theirs.m1[1].card || out.theirs.m1[1]).exists, false);
  assert.deepEqual(out.theirs.graveyard.map((c) => c.name).sort(), ['Machina Gearframe', 'Ox']);
});

const ZANJI = 'If this card would be destroyed, you can destroy another face-up "Six Samurai" monster you control instead.';
test('The Six Samurai: another face-up "Six Samurai" monster is destroyed instead (effect and battle)', () => {
  const zanji = mon(41, 'The Six Samurai - Zanji', ZANJI, { user: 'them' });
  const yaichi = mon(42, 'The Six Samurai - Yaichi', '', { user: 'them' });
  const theirs = board({ 1: zanji, 3: yaichi });
  const step = { ...raigeki, pick: { ...raigeki.pick, all: false } };
  const out = applyStep({ mine: board(), theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: zanji }], me: 'me', opponent: 'them' });
  assert.equal(out.theirs.m1[1].name, 'The Six Samurai - Zanji');
  assert.equal(out.theirs.m1[3].exists === false || (out.theirs.m1[3].card && out.theirs.m1[3].card.exists === false), true);
  assert.deepEqual(out.theirs.graveyard.map((c) => c.name), ['The Six Samurai - Yaichi']);
  // A face-down one doesn't count.
  const alone = board({ 1: zanji, 3: { ...yaichi, set: true } });
  const gone = applyStep({ mine: board(), theirs: alone, step, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: zanji }], me: 'me', opponent: 'them' });
  assert.equal(gone.theirs.graveyard[0].name, 'The Six Samurai - Zanji');
  // In battle.
  const previous = { host: 'me', opponent: 'them', hostBoard: board({ 1: mon(1, 'Attacker', '') }), guestBoard: board({ 2: zanji, 4: yaichi }), duel: { turn: 3, pendingAttack: { at: 5, by: 'me', attackerIndex: 1, attackerId: 1, targetIndex: 2, targetId: 41 } } };
  const next = { ...previous, guestBoard: { ...board({ 4: yaichi }), graveyard: [{ ...zanji, exists: false }] }, duel: { turn: 3, log: [] } };
  const res = applyBattleSubstitutes(previous, next);
  assert.equal(res.guestBoard.m1[2].name, 'The Six Samurai - Zanji');
  assert.equal(res.guestBoard.m1[4].card ? res.guestBoard.m1[4].card.exists : res.guestBoard.m1[4].exists, false);
  assert.deepEqual(res.guestBoard.graveyard.map((c) => c.name), ['The Six Samurai - Yaichi']);
});

test('Number C102 detaches 2 materials instead; with only 1 it is destroyed', () => {
  const C102 = 'If this face-up card would be destroyed, you can detach 2 Xyz Materials from this card instead.';
  const mats = [mon(51, 'A', '', { user: 'them' }), mon(52, 'B', '', { user: 'them' }), mon(53, 'C', '', { user: 'them' })];
  const theirs = board({ 1: mon(50, 'Number C102: Archfiend Seraph', C102, { user: 'them', xyzMaterials: mats }) });
  const out = applyStep({ mine: board(), theirs, step: raigeki, picks: picksOf(theirs, 'theirs'), me: 'me', opponent: 'them' });
  assert.deepEqual(out.theirs.m1[1].xyzMaterials.map((m) => m.name), ['C']);
  const one = board({ 1: mon(50, 'Number C102: Archfiend Seraph', C102, { user: 'them', xyzMaterials: [mats[0]] }) });
  const gone = applyStep({ mine: board(), theirs: one, step: raigeki, picks: picksOf(one, 'theirs'), me: 'me', opponent: 'them' });
  assert.equal(gone.theirs.graveyard.some((c) => c.name === 'Number C102: Archfiend Seraph'), true);
});

test('Gachi Gachi Gantetsu: a material detached in battle goes to the graveyard, both times', () => {
  const GACHI = 'If this face-up card would be destroyed, you can detach 1 Xyz Material from this card instead.';
  const frog = (uid) => ({ ...mon(40, 'Ronintoadin', '', { user: 'them' }), uid, exists: false });
  let gachi = { ...mon(12, 'Gachi Gachi Gantetsu', GACHI, { user: 'them', xyzMaterials: [frog('r1'), frog('r2')] }), uid: 'g' };
  let graveyard = [];
  for (const [n, left] of [[1, ['r2']], [2, []]]) {
    const previous = { host: 'me', opponent: 'them', hostBoard: board({ 1: { ...mon(1, 'Attacker', ''), uid: 'a' } }), guestBoard: { ...board({ 2: gachi }), graveyard }, duel: { turn: 3, pendingAttack: { at: 5, by: 'me', attackerIndex: 1, attackerId: 1, targetIndex: 2, targetId: 12 }, log: [] } };
    // As the app writes it: the destroyed monster with its materials still attached.
    const next = { ...previous, guestBoard: { ...board(), graveyard: [...graveyard, { ...gachi, exists: false }] }, duel: { turn: 3, log: [] } };
    const out = applyRoomRules(previous, next, { trusted: true });
    gachi = out.guestBoard.m1[2];
    graveyard = out.guestBoard.graveyard;
    assert.equal(gachi.name, 'Gachi Gachi Gantetsu');
    assert.deepEqual(gachi.xyzMaterials.map((m) => m.uid), left);
    assert.deepEqual(graveyard.map((c) => c.uid), ['r1', 'r2'].slice(0, n));
  }
});
