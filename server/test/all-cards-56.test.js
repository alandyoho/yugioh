// Round 56: cards that watch the field and act on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, ownNeedsProblem } from '../shared/card-actions.js';
import { fewerTributes } from '../shared/lasting-rules.js';
import { attackProblems } from '../shared/restrictions.js';
import { fieldRuleProblems } from '../shared/field-rules.js';
import { applyStandbyRule } from '../shared/revivals.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
let id = 55950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



const at = (r, i) => { const c = r.hostBoard.m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const phaseOf = (mine, theirs, name, duel = {}) => {
  const before = room(mine, theirs, { phase: 'main2', ...duel });
  return findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.steps[0].to || t.effect.steps[0].do);
};

const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const mon = (r, i, side = 'hostBoard') => { const c = r[side].m1[i]; return c.card || c; };
const lp = (r, side = 'hostBoard') => r[side].lifePoints;
// The attacker (theirs unless mine) battled the target; `after` is the field once damage was dealt.
const battle = ({ mine, foe, after, attacker = 'foe', lose = 0 }) => {
  const [one, two] = attacker === 'foe' ? [foe, mine] : [mine, foe], by = attacker === 'foe' ? 'kaiba' : 'yugi';
  const pa = { by, at: 5, attackerId: one.id, attackerUid: one.uid, attackerIndex: 1, attackerName: one.name, targetId: two.id, targetUid: two.uid, targetIndex: 1, status: 'damageStep' };
  const duel = { turnPlayer: by, phase: 'battle' }, before = room(after.hostWas || board({ m: [mine] }), board({ m: [foe] }), { ...duel, pendingAttack: pa });
  const host = { ...after.host, lifePoints: before.hostBoard.lifePoints - lose };
  return applyTopRules(before, room(host, after.guest, { ...duel, pendingAttack: null }), by);
};

const names = (r, side = 'hostBoard') => r[side].m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const LP = board().lifePoints;

test('Constellar Sombre: 1 less Tribute for a Constellar, only the turn it was sent there', () => {
  const [e] = parseActions(card('Constellar Sombre')).effects, sent = (turn) => off(card('Constellar Sombre', { wentToGrave: { turn } }));
  assert.equal(ownNeedsProblem(e, board(), sent(3), { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(e, board(), sent(1), { turn: 3 }, board()));
  const r = room(board(), board(), { locks: [{ kind: 'lessTribute', by: 'yugi', turn: 3, named: 'Constellar' }] });
  assert.deepEqual([fewerTributes(r, card('Constellar Virgo', { level: 5 }), 'hostBoard'), fewerTributes(r, card('Other', { level: 5 }), 'hostBoard')], [1, 0]);
});

test('Hero Spirit needs an "Elemental HERO" that lost in battle this turn', () => {
  const [e] = parseActions(st('Hero Spirit')).effects, ok = (name, turn) => ownNeedsProblem(e, board({ graveyard: [off(card(name, { killedBy: { turn } }))] }), st('Hero Spirit'), { turn: 3 }, board()) === null;
  assert.deepEqual([ok('Elemental HERO Avian', 3), ok('Elemental HERO Avian', 2), ok('Kuriboh', 3)], [true, false, false]);
});

test('Ribbon of Rebirth and Miracle Flipper remember a loss in battle', () => {
  const mine = card('Hero'), foe = card('Foe', { user: 'kaiba' }), ribbon = st('Ribbon of Rebirth', { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: mine.id, uid: mine.uid } });
  const out = battle({ mine, foe, after: { hostWas: board({ m: [mine], s: [ribbon] }), host: board({ graveyard: [off(mine), off(ribbon)] }), guest: board({ m: [foe] }) } });
  assert.deepEqual(out.hostBoard.graveyard.map((c) => [!!c.ribboned, c.ribbonTurn]), [[true, undefined], [false, 3]]);
  const flip = card('Miracle Flipper'), lost = battle({ mine: flip, foe, after: { host: board({ graveyard: [off(flip)] }), guest: board({ m: [foe] }) } });
  assert.equal(lost.hostBoard.graveyard[0].flipperTurn, 3);
});

test('Dora of Fate: a Normal Summon 1 Level lower on your next turn', () => {
  const hurt = (more, turn = 3) => { const dora = off(st('Dora of Fate', { doraTurn: 2, doraLevel: 5 })), duel = { turn, turnPlayer: 'yugi' }, m = card('New', { level: 4, summonedTurn: turn, ...more });
    return LP - lp(applyTopRules(room(board({ graveyard: [dora] }), board(), duel), room(board({ m: [m], graveyard: [dora] }), board(), duel), 'yugi'), 'guestBoard'); };
  assert.deepEqual([hurt({}), hurt({ level: 3 }), hurt({ specialSummoned: true }), hurt({}, 5)], [2500, 0, 0, 0]);
});

test('Secret Sanctuary of the Spellcasters', () => {
  const sanct = st('Secret Sanctuary of the Spellcasters', { type: 'Spell Card' }), other = st('Swords', { type: 'Spell Card' }), mage = card('Mage', { race: 'Spellcaster' });
  const seen = ({ race = 'Fiend', mine = [sanct, other], theirs = [] }) => { const host = board({ m: [mage], s: mine }), guest = board({ s: theirs }), m = card('New', { user: 'kaiba', race, summonedTurn: 3 });
    const out = applyTopRules(room(host, guest), room(host, { ...guest, m1: board({ m: [m] }).m1 }), 'kaiba'), c = mon(out, 1, 'guestBoard'); return [c.noAttackTurn === 3, topLockProblems(out, 'kaiba', { kind: 'activate', card: c }).length > 0]; };
  assert.deepEqual([seen({}), seen({ race: 'Spellcaster' }), seen({ mine: [sanct] }), seen({ theirs: [other] })], [[true, true], [false, false], [false, false], [false, false]]);
  const alone = board({ s: [sanct] });
  assert.equal(applyTopRules(room(board({ m: [mage], s: [sanct] }), board()), room(alone, board()), 'yugi').hostBoard.graveyard.length, 1);
});

test('Miracle Flipper: the only face-up target, and only 1', () => {
  const desc = 'Your opponent cannot select another face-up monster as an attack target.', flip = card('Miracle Flipper', { user: 'kaiba', desc }), up = card('Up', { user: 'kaiba' }), down = card('Down', { user: 'kaiba', set: true, defensePosition: true }), me = card('Me');
  const theirs = board({ m: [flip, up, down] }), ok = (target) => attackProblems({ attacker: me, attackerIndex: 1, target, mine: board({ m: [me] }), theirs, turn: 3, duel: { turn: 3 } }).length === 0;
  assert.deepEqual([ok(flip), ok(up), ok(down)], [true, false, true]);
  assert.ok(topLockProblems(room(board(), theirs), 'kaiba', { kind: 'normal', card: off(card('Miracle Flipper', { user: 'kaiba' })) }).length);
});

test('Destructive Draw: 1 more card with no hand, and 3000 damage when it leaves', () => {
  const dd = st('Destructive Draw'), b = board({ s: [dd] }), start = (hand) => { const guest = board({ hand }); return (applyTopRules(room(b, guest, { turn: 3, turnPlayer: 'yugi' }), room(b, guest, { turn: 4, turnPlayer: 'kaiba' }), 'yugi').guestBoard.returning || []).filter((x) => x.draw).length; };
  assert.deepEqual([start([]), start([off(card('Kuriboh'))])], [1, 0]);
  assert.equal(lp(applyTopRules(room(b, board()), room(board({ graveyard: [off(dd)] }), board()), 'kaiba')), LP - 3000);
});

test('Summon Reactor SK: 800 the first time each turn', () => {
  const sk = card('Summon Reactor SK'), host = board({ m: [sk] }), a = card('A', { user: 'kaiba', summonedTurn: 3 }), b = card('B', { user: 'kaiba', summonedTurn: 3 });
  const one = applyTopRules(room(host, board()), room(host, board({ m: [a] })), 'kaiba');
  assert.deepEqual([lp(one, 'guestBoard'), mon(one, 1).reactorTurn], [LP - 800, 3]);
  const two = applyTopRules(one, { ...one, guestBoard: { ...one.guestBoard, m1: board({ m: [a, b] }).m1 } }, 'kaiba');
  assert.equal(lp(two, 'guestBoard'), LP - 800);
});

test('Storm Caller: beaten monsters go on top of the Deck, by another Psychic', () => {
  const back = (name, race) => { const mine = card(name, { race }), foe = card('Foe', { user: 'kaiba' }), host = board({ m: [mine, card('Storm Caller', { race: 'Psychic' })] });
    const out = battle({ mine, foe, attacker: 'mine', after: { hostWas: host, host, guest: board({ graveyard: [off(foe)] }) } }); return [out.guestBoard.graveyard.length, (out.guestBoard.returning || []).map((x) => [x.pile, x.top, x.card.name])]; };
  assert.deepEqual([back('Psi', 'Psychic'), back('Wolf', 'Beast')], [[0, [['mainDeck', true, 'Foe']]], [1, []]]);
});

test('Ido: no Summons, and back in the next Standby Phase alone', () => {
  const desc = 'You cannot Summon monsters. You can only control 1 "Ido the Supreme Magical Force". If this card is destroyed by a card effect and sent to the Graveyard, Special Summon it from your Graveyard during the next turn\'s Standby Phase and destroy all other monsters you control.';
  const ido = card('Ido the Supreme Magical Force', { desc }), r = room(board({ m: [ido] }), board()), k = off(card('Kuriboh'));
  assert.deepEqual([fieldRuleProblems(r, 'yugi', { kind: 'normal', card: k }).length, fieldRuleProblems(r, 'yugi', { kind: 'special', card: k }).length, fieldRuleProblems(r, 'kaiba', { kind: 'normal', card: k }).length], [1, 1, 0]);
  const gy = { ...off(ido), wentToGrave: { turn: 3, battle: false, turnPlayer: 'kaiba', by: 'kaiba' } }, later = room(board({ m: [card('Mine')], graveyard: [gy] }), board({ m: [card('Foe', { user: 'kaiba' })] }), { turn: 4, turnPlayer: 'kaiba', phase: 'standby' });
  const out = applyStandbyRule(later, later);
  assert.deepEqual([names(out), names(out, 'guestBoard')], [['Ido the Supreme Magical Force'], ['Foe']]);
});

test('Zeta Reticulant: an Eva Token when the opponent\'s monster is banished', () => {
  const host = board({ graveyard: [off(card('Zeta Reticulant'))] }), foe = card('Foe', { user: 'kaiba' }), before = room(host, board({ m: [foe] }));
  assert.deepEqual(names(applyTopRules(before, room(host, { ...board(), banishedZone: [off(foe)] }), 'yugi')), ['Eva Token']);
  assert.deepEqual(names(applyTopRules(before, room(host, board({ graveyard: [off(foe)] })), 'yugi')), []);
});
