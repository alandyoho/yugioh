import { phaseProblem } from '../shared/restrictions.js';
import { copyKey } from '../shared/copies.js';
// The cards whose audit findings (1 January 2027) needed the duel screen: the shared rules behind it.
import { lockProblems } from '../shared/turn-locks.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, applyStep, withCount, candidates, matchesFilter, copyableEffects, describeStep, boardNeedsProblem } from '../shared/card-actions.js';
import { ACTIVATION_RESPONSES, applyChainRule, findActivationResponses, describeActivationResponse } from '../shared/activation-responses.js';
import { findResponses, applyResponse } from '../shared/attack-responses.js';
import { applyControlEquips } from '../shared/control-equips.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
import { drawChoices } from '../shared/normal-draw.js';
import { spellFits, findRitualSpell, ritualFromField, ritualHalves, halveRitual, ritualRequirement } from '../shared/rituals.js';
import { battleStats } from '../shared/stats.js';
import { chooseRitual } from '../scripts/bot-brain.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', uid: `u-${name}`, ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 4, turnPlayer: 'yugi', phase: 'main1', ...more } });
const effects = (name) => parseActions(card(name)).effects;
const names = (cards) => cards.filter((c) => c && c.name).map((c) => c.name);
const pending = (more = {}) => ({ id: 1, name: 'Raigeki', by: 'kaiba', board: 'guestBoard', zone: 'spelltraps', index: 1, kind: 'spell', status: 'waiting', at: 't1', ...more });
const answers = (hand, p) => findActivationResponses({ board: board({ hand }), duel: room(board()).duel, pending: p, room: room(board({ hand })) }).map((o) => o.card.name);

test('Winged Kuriboh LV9 is offered from the hand as Chain Link 3 or higher, and never in the open', { skip }, () => {
  const lv9 = card('Winged Kuriboh LV9');
  assert.equal(effects(lv9.name).length, 0);
  assert.deepEqual(answers([lv9], pending()), []);
  const one = { name: 'Raigeki', by: 'kaiba', board: 'guestBoard', kind: 'spell' };
  assert.deepEqual(answers([lv9], pending({ name: 'Waboku', kind: 'trap', chain: [one] })), [lv9.name]);
});

test('Achacha Chanbara answers an activation that will inflict damage, then deals 400', { skip }, () => {
  const a = card('Achacha Chanbara');
  assert.equal(effects(a.name).length, 0);
  assert.deepEqual(answers([a], pending({ name: 'Ookazi' })), [a.name]);
  const entry = ACTIVATION_RESPONSES[a.name];
  assert.match(describeActivationResponse(entry), /only that will inflict damage/);
  const [out, burn] = entry.thenSteps, mine = board({ hand: [a] });
  const self = { side: 'mine', zone: 'hand', index: 0, id: a.id, uid: a.uid, card: a }, [p] = candidates({ mine, theirs: board(), step: out, self });
  const r = applyStep({ mine, theirs: board(), step: out, picks: [p], me: 'yugi', opponent: 'kaiba', turn: 4, self });
  const was = room(mine), now = { ...was, duel: { ...was.duel, followUps: [{ user: 'yugi', id: a.uid, name: a.name, target: 'Ookazi', at: 't1', turn: 4, inHand: true, goesOn: true }] } };
  const [up] = findTriggers(was, now, { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual([up.card.name, up.self.zone, up.self.index], [a.name, 'hand', 0]);
  assert.deepEqual([names(r.mine.m1), r.mine.hand.length, burn.amount, burn.ifDone], [[a.name], 0, -400, true]);
});

test('the two Freeds search in place of the normal draw', { skip }, () => {
  for (const [name, yes, no] of [['Freed the Matchless General', 'Command Knight', 'Kuriboh'], ['Dark General Freed', 'Archfiend Soldier', 'Kuriboh']]) {
    assert.equal(effects(name).length, 0, name);
    const [c] = drawChoices(board({ m1: row(card(name)) }));
    assert.deepEqual([c.kind, matchesFilter(card(yes), c.filter), matchesFilter(card(no), c.filter)], ['pick', true, false], name);
    assert.deepEqual(drawChoices(board({ m1: row(card(name, { set: true })) })), []);
  }
});

test('Crop Circles: 2000 damage only when nothing was Summoned', { skip }, () => {
  const last = effects('Crop Circles')[0].steps.at(-1);
  assert.deepEqual([last.do, last.who, last.amount, last.unlessDone], ['lp', 'me', -2000, true]);
});

test('Level Retuner and Evolsaur Darwino let you choose 1 or 2', { skip }, () => {
  assert.deepEqual(['Level Retuner', 'Evolsaur Darwino'].map((n) => { const s = effects(n)[0].steps[0]; return [s.by, s.choose]; }), [[-1, 2], [1, 2]]);
  assert.match(describeStep(effects('Level Retuner')[0].steps[0]), /by up to 2$/);
});

test('Destiny HERO - Dogma: 3 Tributes with a Destiny HERO, then their LP are halved', { skip }, () => {
  const dogma = card('Destiny HERO - Dogma'), hero = card('Destiny HERO - Diamond Dude'), k = (i) => card('Kuriboh', { uid: `k${i}` });
  const [e] = effects(dogma.name);
  assert.ok(boardNeedsProblem(e, board({ m1: row(k(1), k(2), k(3)) }), board(), dogma));
  const mine = board({ hand: [dogma], m1: row(k(1), k(2), hero) });
  assert.equal(boardNeedsProblem(e, mine, board(), dogma), null);
  const self = { ...dogma, card: dogma, side: 'mine', zone: 'hand', index: 0 };
  const picks = candidates({ mine, theirs: board(), step: e.steps[0], self });
  const paid = applyStep({ mine, theirs: board(), step: e.steps[0], picks, me: 'yugi', opponent: 'kaiba', turn: 4, self });
  const out = applyStep({ mine: paid.mine, theirs: paid.theirs, step: e.steps[1], picks: candidates({ mine: paid.mine, theirs: paid.theirs, step: e.steps[1], self }), me: 'yugi', opponent: 'kaiba', turn: 4, self });
  assert.deepEqual([names(out.mine.m1), out.mine.graveyard.length], [[dogma.name], 3]);
  const before = room(out.mine, board(), { turn: 5, turnPlayer: 'kaiba', phase: 'draw' });
  const after = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'standby' } });
  assert.equal(after.guestBoard.lifePoints, 4000);
});

test('Harpie Dancer and Gemini Summoner Normal Summon as the effect resolves', { skip }, () => {
  const d = effects('Harpie Dancer')[0].steps[1], g = effects('Gemini Summoner')[0].steps[1];
  assert.deepEqual([d.do, d.normal, d.filter.attribute, d.setToo], ['tributeNow', true, 'WIND', undefined]);
  assert.deepEqual([g.do, g.normal, g.filter.sub, g.setToo], ['tributeNow', true, 'Gemini', true]);
});

test('Zekt Conversion equips the attacked Inzektor to the attacker and takes it', { skip }, () => {
  const bug = card('Inzektor Dragonfly'), zekt = card('Zekt Conversion', { set: true, setTurn: 1 }), foe = card('Dark Magician', { user: 'kaiba' });
  const mine = board({ m1: row(bug), st: row(zekt) }), theirs = board({ m1: row(foe) });
  const attack = { by: 'kaiba', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: bug.id, status: 'waiting' };
  const duel = { turn: 4, turnPlayer: 'kaiba', phase: 'battle' };
  assert.equal(findResponses({ board: { ...mine, m1: row(card('Kuriboh')) }, duel, pending: attack }).some((o) => o.card.name === zekt.name), false);
  const option = findResponses({ board: mine, duel, pending: attack }).find((o) => o.card.name === zekt.name);
  const r = applyResponse({ option, defender: mine, attacker: theirs, pending: attack, defenderName: 'yugi', attackerName: 'kaiba', turn: 4, attackerBoardName: 'guestBoard' });
  assert.equal(r.stop, true);
  const was = room(mine, theirs, duel), now = applyRoomRules(was, { ...was, hostBoard: r.defender, guestBoard: r.attacker });
  assert.deepEqual([names(now.hostBoard.m1), names(now.guestBoard.m1), names(now.hostBoard.st), names(now.hostBoard.graveyard)], [[foe.name], [], [bug.name], [zekt.name]]);
  // The Inzektor leaves: the monster goes back.
  const gone = applyControlEquips(now, { ...now, hostBoard: { ...now.hostBoard, st: row() } });
  assert.deepEqual([names(gone.hostBoard.m1), names(gone.guestBoard.m1)], [[], [foe.name]]);
});

test('Spellbinding Circle holds its target, and goes when that monster is destroyed', { skip }, () => {
  const ring = card('Spellbinding Circle'), foe = card('Dark Magician', { user: 'kaiba' });
  const mine = board({ st: row(ring) }), theirs = board({ m1: row(foe) }), [e] = effects(ring.name), step = e.steps[0];
  assert.deepEqual([e.whileUp, step.tie], [true, true]);
  const r = applyResponse({ option: { card: { ...ring, exists: true, set: true }, from: 'st', index: 1, entry: { from: 'st', stop: true, after: 'stay', tie: true } }, defender: mine, attacker: theirs, pending: { attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid }, defenderName: 'yugi', attackerName: 'kaiba', turn: 4, attackerBoardName: 'guestBoard' });
  const held = room(r.defender, r.attacker);
  assert.equal(held.guestBoard.m1[1].chainedNoAttack, ring.name);
  const now = applyRoomRules(held, { ...held, guestBoard: board({ graveyard: [{ ...foe, exists: false, destroyedTurn: 4 }] }) });
  assert.deepEqual([names(now.hostBoard.st), names(now.hostBoard.graveyard)], [[], [ring.name]]);
});

test('Majestic Star Dragon negates, can use one of that monster\'s effects, and goes back in the End Phase', { skip }, () => {
  const [negate, back] = effects('Majestic Star Dragon');
  assert.deepEqual([negate.steps.map((s) => s.do), negate.steps[1].ofMonster], [['negate', 'copyChosen'], true]);
  assert.ok(copyableEffects(card('Lava Golem', { negated: true }), 'monsters').length === 0);
  assert.ok(copyableEffects(card('Breaker the Magical Warrior', { negated: true }), 'monsters').length >= 1);
  assert.deepEqual([back.trigger, back.phase, back.steps[0].to, back.steps[1].pick.filter.named], ['phase', 'end', 'deck', 'Stardust Dragon']);
  assert.ok(boardNeedsProblem(back, board(), board(), card('Majestic Star Dragon')));
});

test('Forbidden Arts of the Gishki: Gishki only, monsters on either field, and half the ATK', { skip }, () => {
  const arts = card('Forbidden Arts of the Gishki'), gishki = library.find((c) => /Ritual/.test(c.type) && /^(Evigishki)/.test(c.name)), other = card('Relinquished');
  assert.deepEqual([spellFits(arts, gishki), spellFits(arts, other), ritualFromField(arts), ritualHalves(arts), ritualRequirement(arts, gishki).exact], [true, false, true, true, true]);
  assert.equal(findRitualSpell(other, [arts]), null);
  const half = halveRitual(row(gishki), 1)[1];
  assert.equal(battleStats(room(board({ m1: row(half) }), board({ m1: row(card('Kuriboh')) })), { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 }).attacker.atk, Math.ceil(gishki.atk / 2));
  assert.equal(chooseRitual({ me: board({ hand: [gishki, arts], m1: row(card('Kuriboh', { level: gishki.level })) }) }), null);
});

test('a Chain that waits for a player to carry out a link keeps what the links above it set up', { skip }, () => {
  const lv9 = card('Winged Kuriboh LV9'), jar = card('Jar of Greed', { user: 'kaiba' }), ookazi = card('Ookazi');
  const bottom = { id: ookazi.id, name: 'Ookazi', by: 'yugi', board: 'hostBoard', zone: 'spelltraps', index: 1, kind: 'spell', at: 'a1' };
  const link2 = { id: jar.id, uid: jar.uid, name: jar.name, response: jar.name, by: 'kaiba', board: 'guestBoard', zone: 'spelltraps', index: 1, kind: 'trap', generic: true, at: 'a2' };
  const top = { id: lv9.id, uid: lv9.uid, name: lv9.name, response: lv9.name, by: 'yugi', board: 'hostBoard', zone: 'hand', kind: 'monster', at: 'a3', status: 'waiting' };
  const was = room(board({ hand: [lv9], st: row(ookazi) }), board({ st: row(jar) }), { pendingActivation: { ...top, chain: [bottom, link2] } });
  const now = applyChainRule(was, { ...was, duel: { ...was.duel, pendingActivation: { ...was.duel.pendingActivation, passed: true } } });
  assert.equal(now.duel.pendingActivation.resolving, 'a2');
  assert.deepEqual((now.duel.followUps || []).map((f) => [f.name, f.user]), [[lv9.name, 'yugi']]);
  assert.equal(findTriggers(was, now, { me: 'yugi', board: 'hostBoard' }).some((t) => t.card.name === lv9.name), true);
});

test('a Ritual Spell used from the hand counts as activated: Forbidden Arts of the Gishki stops the Battle Phase', { skip }, () => {
  const arts = card('Forbidden Arts of the Gishki'), ogre = card('Evigishki Soul Ogre'), tribute = card('Kuriboh', { exists: true });
  const was = room(board({ hand: [arts, ogre], m1: row(tribute) }), board({}), { phase: 'main1' });
  const summoned = { ...was, hostBoard: { ...was.hostBoard, hand: [], m1: row({ ...ogre, exists: true, specialSummoned: true, ritualBy: copyKey(arts) }), graveyard: [arts, tribute] },
    duel: { ...was.duel, event: { by: 'yugi', kind: 'ritual', name: ogre.name, spell: arts.name, tributes: ['Kuriboh'] } } };
  const now = applyRoomRules(was, summoned);
  assert.deepEqual((now.duel.locks || []).map((l) => [l.by, l.kind, l.source]), [['yugi', 'noBattlePhase', arts.name]]);
  assert.match(String(phaseProblem('battle', now.duel, 'yugi', [now.hostBoard, now.guestBoard])), /Battle Phase/);
  const fought = { ...was, duel: { ...was.duel, phase: 'main2', did: { turn: was.duel.turn, yugi: { specials: [], battle: true, activated: [] } } } };
  assert.match(lockProblems(fought, 'yugi', { kind: 'activate', card: arts, from: 'hand' }).join(), /Battle Phase/);
});
