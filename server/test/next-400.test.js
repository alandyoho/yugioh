// Rules and handlers of the next 400, first half (January 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, targetShieldOf, boardNeedsProblem } from '../shared/card-actions.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksDirectly, attacksAllowed, applyRestrictions, isUnaffected, canBeTargeted, otherMaterialProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { fewerTributes, setsFaceUp } from '../shared/lasting-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applySpecial } from '../src/special-effects.js';
import { applyLocks } from '../shared/lockdown.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const theirs = { user: 'kaiba' };
const at = (card, zone, index) => ({ card, id: card.id, side: 'mine', zone, index });
const as = (r, writer) => ({ writer });
const step = (effect, i) => effect.steps[i];
const effectsOf = (name, extra = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...extra })).effects;
const attack = (a, ai, t, ti, by = 'yugi') => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti, status: 'declared' });
import { applyLaterRule, laterEntry } from '../shared/later.js';
import { activeLocks, lockOn, lockedOut } from '../shared/lockdown.js';
const names = (b, row = 'm1') => b[row].map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const equipTo = (c, m, index, b) => ({ ...c, equippedTo: { id: m.id, index, board: b } });
import { ownNeedsProblem } from '../shared/card-actions.js';

const cardAt = (b, i, row = 'm1') => b[row][i].card || b[row][i];
const live = (s, mine, theirsBoard, more = {}) => withCount(s, mine, more.last || [], more.moved || 0, null, { theirs: theirsBoard, self: more.self || null, turn: 3 });
const run = (s, mine, theirsBoard, picks, self) => applyStep({ mine, theirs: theirsBoard, step: s, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self });
const P = (card, side, index, zone = 'monsters') => ({ card, side, zone, index });

test('Mystic Probe negates only Continuous Spells, only this turn', () => {
  const s = effectsOf('Mystic Probe', { type: 'Trap Card', frameType: 'trap' })[0].steps[0];
  assert.deepEqual(s.extra, { negates: 'spells', subs: ['Continuous'] });
  const lock = { by: 'yugi', turn: 3, kind: 'stun', source: 'Mystic Probe', ...s.extra };
  const r = room(board(), board(), { locks: [lock] });
  const found = activeLocks(r);
  assert.equal(lockOn(found, st('Messenger of Peace'), 'st', 'guestBoard'), 'Mystic Probe');
  assert.equal(lockOn(found, st('Axe of Despair', { race: 'Equip' }), 'st', 'guestBoard'), null);
  assert.equal(lockOn(found, trap('Call of the Haunted'), 'st', 'guestBoard'), null);
  assert.ok(lockedOut(r, st('Messenger of Peace')));
  assert.equal(lockedOut(r, st('Dark Hole', { race: 'Normal' })), null);
  assert.equal(activeLocks(room(board(), board(), { turn: 4, locks: [lock] })).length, 0);
});

test('Invader of the Throne changes sides with the chosen monster', () => {
  const me = mon('Invader of the Throne', 1350, 1700), foe = mon('Blue-Eyes White Dragon', 3000, 2500, theirs);
  const r = run({ do: 'swapControl' }, board({ m: [me] }), board({ m: [empty(), foe] }), [P(foe, 'theirs', 2)], at(me, 'monsters', 1));
  assert.equal(cardAt(r.mine, 1).name, 'Blue-Eyes White Dragon');
  assert.equal(cardAt(r.mine, 1).user, 'kaiba');
  assert.equal(cardAt(r.theirs, 2).name, 'Invader of the Throne');
  assert.equal(cardAt(r.theirs, 2).user, 'yugi');
});

test('Amazoness Spellcaster switches the two original ATKs until the end of the turn', () => {
  const a = mon('Amazoness Fighter', 1500, 1300, { gained: { atk: 300, def: 0 } }), b = mon('Summoned Skull', 2500, 1200, theirs);
  const mine = board({ m: [a] }), foe = board({ m: [b] });
  const s = live({ do: 'swapAtk', pick: {} }, mine, foe, { last: [P(a, 'mine', 1)] });
  const r = run(s, mine, foe, [P(b, 'theirs', 1)], null);
  const after = room(r.mine, r.theirs), next = room(r.mine, r.theirs, { turn: 4 });
  assert.equal(currentStats(after, 'hostBoard', 1).atk, 2800, 'its other gains stay');
  assert.equal(currentStats(after, 'guestBoard', 1).atk, 1500);
  assert.equal(currentStats(next, 'hostBoard', 1).atk, 1800);
  assert.equal(currentStats(next, 'guestBoard', 1).atk, 2500);
});

test('Maju Garzett, Megarock Dragon and Montage Dragon: stats from what was paid', () => {
  const g = mon('Maju Garzett', 0, 0, { tributes: [{ name: 'A', atk: 1200 }, { name: 'B', atk: 1900 }] });
  assert.equal(live(effectsOf('Maju Garzett')[0].steps[0], board({ m: [g] }), board(), { self: at(g, 'monsters', 1) }).set.originalAtk, 3100);
  const paid = [mon('x', 0, 0, { level: 4 }), mon('y', 0, 0, { level: 7 }), mon('z', 0, 0, { level: 3 })].map((c, i) => P(c, 'mine', i, 'hand'));
  const rock = effectsOf('Megarock Dragon')[0].steps[1], montage = effectsOf('Montage Dragon')[0].steps[1];
  assert.deepEqual(live(rock, board(), board(), { last: paid }).markOnSummon, { originalAtk: 2100, originalDef: 2100 });
  assert.deepEqual(live(montage, board(), board(), { last: paid }).markOnSummon, { originalAtk: 4200 });
});

test('Number 33: the difference between original and current ATK', () => {
  const foe = mon('Boosted', 1000, 0, { ...theirs, gained: { atk: 700, def: 0 } });
  const fx = effectsOf('Number 33: Chronomaly Machu Mech')[0].steps, last = [P(foe, 'theirs', 1)];
  assert.equal(live(fx[2], board(), board({ m: [foe] }), { last }).amount, -700);
  assert.equal(live(fx[3], board(), board({ m: [foe] }), { last }).atk, 700);
});

test('Hope for Escape, Inferno Wing and Poseidra: amounts', () => {
  const draw = effectsOf('Hope for Escape', { type: 'Trap Card', frameType: 'trap' })[0].steps[1];
  assert.equal(live(draw, board({ lifePoints: 2000 }), board({ lifePoints: 8000 })).n, 3);
  assert.equal(live(draw, board({ lifePoints: 8000 }), board({ lifePoints: 2000 })).n, 0);
  const wing = effectsOf('Evil HERO Inferno Wing').find((e) => e.trigger === 'battleKill').steps[1];
  assert.equal(live(wing, board(), board(), { last: [P(mon('wall', 500, 2100), 'theirs', 0, 'graveyard')] }).amount, -2100);
  const less = effectsOf('Poseidra, the Atlantean Dragon')[0].steps[3];
  assert.equal(live(less, board(), board(), { moved: 2 }).atk, 0);
  assert.equal(live(less, board(), board(), { moved: 4 }).atk, -1200);
});

test('Picks: 0 ATK monsters, this card\'s ATK, counters and the destroyed monster\'s Level', () => {
  const zero = mon('Zero', 0), big = mon('Big', 2600, 0, theirs), wall = mon('Wall', 100, 2500, theirs), small = mon('Small', 900, 900, theirs);
  assert.deepEqual(live({ do: 'move', pick: { zeroAtkNow: true, filter: {} } }, board({ m: [zero] }), board({ m: [big] })).pick.filter.places, ['mine:1']);
  const laser = mon('Cyber Laser Dragon', 2400);
  assert.deepEqual(live({ do: 'move', pick: { atLeastSelf: true, filter: {} } }, board({ m: [laser] }), board({ m: [big, wall, small] }), { self: at(laser, 'monsters', 1) }).pick.filter.places, ['mine:1', 'theirs:1', 'theirs:2']);
  assert.equal(live({ do: 'move', pick: { levelUpToCounters: true, filter: {} } }, board(), board(), { last: [P(st('Machine Assembly Line', { counters: 5 }), 'mine', 1, 'spelltraps')] }).pick.filter.levelMax, 5);
  const dead = off(mon('Amazoness Paladin', 1700, 300, { level: 4 }));
  assert.equal(live({ do: 'move', pick: { levelUpToBattled: true, filter: {} } }, board({ graveyard: [dead] }), board(), { self: { battled: { side: 'mine', zone: 'graveyard', index: 0, id: dead.id } } }).pick.filter.levelMax, 4);
});

test('Skyscraper 2 and Captain Tenacious: only monsters destroyed by battle, and how long ago', () => {
  const old = off(mon('Elemental HERO Avian', 1000, 1000, { killedBy: { id: 'q', turn: 0 } })), recent = off(mon('Elemental HERO Sparkman', 1600, 1400, { killedBy: { id: 'q', turn: 2 } })), sent = off(mon('Elemental HERO Clayman', 800, 2000));
  const mine = board({ graveyard: [old, recent, sent] });
  const list = (battleLost) => { const s = live({ do: 'move', to: 'field', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster', battleLost }, n: 1 } }, mine, board()); return candidates({ mine, theirs: board(), step: s, self: null, source: null }).map((o) => o.card.name); };
  assert.deepEqual(list(true), ['Elemental HERO Avian', 'Elemental HERO Sparkman']);
  assert.deepEqual(list(2), ['Elemental HERO Sparkman']);
});

test('After the Struggle destroys every monster that battled; Zenmaister\'s target comes back face-up', () => {
  const a = mon('Fighter'), b = mon('Target', 1000, 2000, theirs), c = mon('Bystander', 500, 500, theirs);
  const spellCard = off(st('After the Struggle'));
  const step0 = effectsOf('After the Struggle', { type: 'Spell Card', frameType: 'spell' })[0].steps[0];
  const duel = { phase: 'battle', battled: { turn: 3, ids: [a.id, b.id], kills: [] } };
  const later = [laterEntry({ turn: 3, turnPlayer: 'yugi' }, step0, { me: 'yugi', ids: [spellCard.id], source: 'After the Struggle' })];
  const before = room(board({ m: [a], graveyard: [spellCard] }), board({ m: [b, c] }), { ...duel, later });
  const after = applyLaterRule(before, { ...before, duel: { ...before.duel, phase: 'main2' } });
  assert.deepEqual(names(after.hostBoard), []);
  assert.deepEqual(names(after.guestBoard), ['Bystander']);
  assert.deepEqual(after.hostBoard.graveyard.map((x) => x.name), ['After the Struggle', 'Fighter']);
  const down = mon('Wind-Up Rat', 600, 600, { set: true, defensePosition: true });
  const r0 = room(board({ m: [down] }), board(), { later: [{ user: 'yugi', turn: 3, at: 'end', kind: 'faceUp', ids: [down.id], source: 'Wind-Up Zenmaister' }] });
  const r1 = applyLaterRule(r0, { ...r0, duel: { ...r0.duel, phase: 'end' } });
  assert.equal(cardAt(r1.hostBoard, 1).set, false);
  assert.equal(cardAt(r1.hostBoard, 1).defensePosition, false);
});

test('Kuriphoton: no damage this turn, from battle or the opponent\'s effects', () => {
  const locks = [{ by: 'yugi', turn: 3, kind: 'noDamage', source: 'Kuriphoton' }];
  const before = room(board({ lifePoints: 3000 }), board({ lifePoints: 8000 }), { locks, turnPlayer: 'kaiba' });
  const hit = { ...before, hostBoard: { ...before.hostBoard, lifePoints: 2000 } };
  assert.equal(applyRoomRules(before, hit, as(hit, 'kaiba')).hostBoard.lifePoints, 3000);
  assert.equal(applyRoomRules(before, hit, as(hit, 'yugi')).hostBoard.lifePoints, 2000, 'LP you pay yourself still go');
  const unlocked = { ...before, duel: { ...before.duel, locks: [] } };
  assert.equal(applyRoomRules(unlocked, { ...hit, duel: unlocked.duel }, as(hit, 'kaiba')).hostBoard.lifePoints, 2000);
});

test('Array of Revealing Light stops the declared Type the turn it is Summoned', () => {
  const array = st('Array of Revealing Light', { declared: { race: 'Dragon' } });
  const problems = (attacker) => attackProblems({ attacker, attackerIndex: 1, target: null, mine: board({ m: [attacker] }), theirs: board({ s: [array] }), turn: 3, duel: { turn: 3 } });
  assert.equal(problems(mon('New Dragon', 1000, 0, { race: 'Dragon', summonedTurn: 3 })).length, 1);
  assert.equal(problems(mon('Old Dragon', 1000, 0, { race: 'Dragon', summonedTurn: 1 })).length, 0);
  assert.equal(problems(mon('New Warrior', 1000, 0, { summonedTurn: 3 })).length, 0);
});

test('Phase effects: Manticore of Darkness, Fear Monger and the Fortune Ladies', () => {
  const offered = (host, phase, more = {}) => { const b = room(board(host), board(), { phase: phase === 'end' ? 'main2' : 'draw', ...more }); return findTriggers(b, { ...b, duel: { ...b.duel, phase } }, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name); };
  const card = (name, more) => mon(name, 0, 0, { desc: 'x', ...more });
  const inGrave = (name, more) => off(card(name, more));
  assert.deepEqual(offered({ graveyard: [inGrave('Manticore of Darkness', { left: { turn: 3, to: 'graveyard', from: 'hand' } })] }, 'end'), ['Manticore of Darkness']);
  assert.deepEqual(offered({ graveyard: [inGrave('Manticore of Darkness', { left: { turn: 1, to: 'graveyard', from: 'hand' } })] }, 'end'), []);
  assert.deepEqual(offered({ graveyard: [inGrave('Destiny HERO - Fear Monger', { killedBy: { id: 'q', turn: 2 } })] }, 'standby'), ['Destiny HERO - Fear Monger']);
  assert.deepEqual(offered({ graveyard: [inGrave('Destiny HERO - Fear Monger')] }, 'standby'), []);
  const lady = (level) => card('Fortune Lady Dark', { level, desc: 'During each of your Standby Phases, increase the Level of this card by 1 (max 12).' });
  assert.deepEqual(offered({ m: [lady(5)] }, 'standby'), ['Fortune Lady Dark']);
  assert.deepEqual(offered({ m: [lady(12)] }, 'standby'), []);
});

test('Gimmick Puppet Magnet Doll and Splendid Rose: when they can be used', () => {
  const doll = effectsOf('Gimmick Puppet Magnet Doll')[0], puppet = mon('Gimmick Puppet Egg Head'), foe = board({ m: [mon('x', 1, 1, theirs)] });
  assert.equal(boardNeedsProblem(doll, board({ m: [puppet] }), foe, null), null);
  assert.ok(boardNeedsProblem(doll, board({ m: [puppet, mon('Other')] }), foe, null));
  assert.ok(boardNeedsProblem(doll, board(), foe, null));
  const need = { ownNeeds: { attackedNow: true } }, rose = mon('Splendid Rose', 2200, 2400, { attackedTurn: 3 });
  assert.equal(ownNeedsProblem(need, board({ m: [rose] }), rose, { turn: 3 }), null);
  assert.ok(ownNeedsProblem(need, board({ m: [rose] }), rose, { turn: 5 }));
});

// ---- the second half ----
import { applyTopRules } from '../shared/top-rules.js';
import { battleNegator } from '../shared/triggers.js';

test('A card Set from the Deck is face-down, and can\'t be used that turn', () => {
  const card = off(st('Fire Formation - Tenki'));
  const r = run({ do: 'placeSpell', set: true }, board(), board(), [{ card, side: 'mine', zone: 'taken', index: 0 }], null);
  assert.equal(cardAt(r.mine, 1, 'st').set, true);
  assert.equal(cardAt(r.mine, 1, 'st').setTurn, 3);
});

test('Psychic Jumper switches the two chosen monsters, not itself', () => {
  const jumper = mon('Psychic Jumper', 100, 1500), a = mon('Krebons', 1200, 400, { race: 'Psychic' }), b = mon('Big', 2600, 0, theirs);
  const mine = board({ m: [jumper, a] }), foe = board({ m: [b] });
  const s = live({ do: 'swapControl', withLast: true, noPosition: true, pick: {} }, mine, foe, { last: [P(a, 'mine', 2)], self: at(jumper, 'monsters', 1) });
  const r = run(s, mine, foe, [P(b, 'theirs', 1)], at(jumper, 'monsters', 1));
  assert.deepEqual(names(r.mine), ['Psychic Jumper', 'Big']);
  assert.deepEqual(names(r.theirs), ['Krebons']);
  assert.equal(cardAt(r.mine, 2).noPositionTurn, 3);
});

test('Arcane Barrier, Sasuke Samurai #3, Ljosalf and Kurogane: amounts and choices', () => {
  assert.equal(live({ do: 'draw', n: 1, countersOfLast: true }, board(), board(), { last: [P(st('Arcane Barrier', { counters: 3 }), 'mine', 1, 'spelltraps')] }).n, 3);
  const cards = (n) => Array.from({ length: n }, () => off(mon('x')));
  assert.equal(live({ do: 'drawTheirs', n: 0, upToHand: 7 }, board(), board({ hand: cards(2) })).n, 5);
  assert.equal(live({ do: 'drawTheirs', n: 0, upToHand: 7 }, board(), board({ hand: cards(8) })).n, 0);
  assert.equal(live({ do: 'move', pick: { levelMaxOfLast: true, filter: {} } }, board(), board(), { last: [P(mon('five', 0, 0, { level: 5 }), 'mine', 1)] }).pick.filter.levelMax, 5);
  const gone = off(mon('Tributed')), other = off(mon('Other'));
  const s = live({ do: 'move', to: 'field', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster' }, n: 1, notLast: true } }, board({ graveyard: [gone, other] }), board(), { last: [P(gone, 'mine', 1)] });
  assert.deepEqual(candidates({ mine: board({ graveyard: [gone, other] }), theirs: board(), step: s, self: null, source: null }).map((o) => o.card.name), ['Other']);
});

test('Cyber Kirin stops effect damage only', () => {
  const locks = [{ by: 'yugi', turn: 3, kind: 'noEffectDamage', source: 'Cyber Kirin' }];
  const before = room(board({ lifePoints: 3000 }), board({ lifePoints: 8000 }), { locks, turnPlayer: 'kaiba' });
  const hit = { ...before, hostBoard: { ...before.hostBoard, lifePoints: 2000 } };
  assert.equal(applyRoomRules(before, hit, as(hit, 'kaiba')).hostBoard.lifePoints, 3000);
  const a = mon('Attacker', 1000, 0, theirs), fight = { ...room(board({ lifePoints: 3000 }), board({ m: [a] }), { locks, turnPlayer: 'kaiba', phase: 'battle', pendingAttack: attack(a, 1, null, null, 'kaiba') }) };
  const done = { ...fight, hostBoard: { ...fight.hostBoard, lifePoints: 2000 }, duel: { ...fight.duel, pendingAttack: null } };
  assert.equal(applyRoomRules(fight, done, as(done, 'kaiba')).hostBoard.lifePoints, 2000, 'battle damage still counts');
});

test('Sasuke Samurai #2 stops activating Spells and Traps, not Setting them', () => {
  const r = room(board(), board(), { locks: [{ by: 'yugi', turn: 3, kind: 'noSpellTrap', source: 'Sasuke Samurai #2', activateOnly: true }] });
  const card = off(st('Dark Hole', { race: 'Normal' }));
  assert.ok(lockProblems(r, 'kaiba', { kind: 'activate', card }).length);
  assert.equal(lockProblems(r, 'yugi', { kind: 'set', card }).length, 0);
});

test('Forbidden Dress: neither player can target it; Dark Fusion\'s mark still allows its owner', () => {
  const c = mon('Dressed', 1000, 0, { untargetableTurn: 3, untargetableByAll: true }), d = mon('Fused', 1000, 0, { untargetableTurn: 3 });
  assert.equal(canBeTargeted(c, { byOwner: true, board: board({ m: [c] }), other: board() }), false);
  assert.equal(canBeTargeted(d, { byOwner: true, board: board({ m: [d] }), other: board() }), true);
  assert.equal(canBeTargeted(d, { byOwner: false, board: board({ m: [d] }), other: board() }), false);
});

test('The Inzektors raise the Level of the monster they\'re equipped to, only while equipped', () => {
  const desc = "While this card is equipped to a monster, that monster's Level is increased by 3.";
  const m = mon('Inzektor Dragonfly', 1000, 1000, { level: 3 });
  const eq = equipTo(st('Inzektor Hornet', { type: 'Effect Monster', race: 'Insect', desc, equipMonster: true }), m, 1, 'hostBoard');
  const on1 = room(board({ m: [m], s: [eq] }), board());
  const up = applyTopRules(on1, on1, as(on1, 'yugi'));
  assert.equal(cardAt(up.hostBoard, 1).level, 6);
  const gone = { ...up, hostBoard: { ...up.hostBoard, st: board().st } };
  assert.equal(cardAt(applyTopRules(up, gone, as(gone, 'yugi')).hostBoard, 1).level, 3);
});

test('The Emperor\'s Holiday, Harpie Lady 2, The Calculator, Lost Guardian and Gora Turtle', () => {
  const holiday = room(board({ s: [trap("The Emperor's Holiday")] }), board());
  assert.equal(lockOn(activeLocks(holiday), st('Axe of Despair', { race: 'Equip' }), 'st', 'guestBoard'), "The Emperor's Holiday");
  assert.equal(lockOn(activeLocks(holiday), st('Messenger of Peace'), 'st', 'guestBoard'), null);
  const harpie = mon('Harpie Lady 2', 1300, 1400, { desc: 'Negate the effects of Flip monsters this card destroys by battle.' });
  assert.equal(battleNegator(harpie, board({ m: [harpie] }), mon('Man-Eater Bug', 450, 600, { type: 'Flip Effect Monster' })), harpie);
  assert.equal(battleNegator(harpie, board({ m: [harpie] }), mon('Sangan')), null);
  const calc = mon('The Calculator', -1, 0), four = mon('Four', 0, 0, { level: 4 });
  assert.equal(currentStats(room(board({ m: [{ ...calc, level: 2 }, four] }), board()), 'hostBoard', 1).atk, 1800);
  const guard = mon('Lost Guardian', 100, -1);
  assert.equal(currentStats(room(board({ m: [guard], banishedZone: [off(mon('r', 0, 0, { race: 'Rock' })), off(mon('w'))] }), board()), 'hostBoard', 1).def, 700);
  const gora = mon('Gora Turtle', 1100, 1100, { desc: 'As long as this card remains face-up on the field, monsters with an ATK equal to 1900 or more cannot declare an attack.' });
  const problems = (a) => attackProblems({ attacker: a, attackerIndex: 1, target: null, mine: board({ m: [a] }), theirs: board({ m: [gora] }), turn: 3, duel: { turn: 3 } });
  assert.equal(problems(mon('Strong', 1900)).length, 1);
  assert.equal(problems(mon('Weak', 1800)).length, 0);
});

test('Mystic Probe is offered when a Continuous Spell is activated, not for other cards', () => {
  const probe = trap('Mystic Probe', { set: true, setTurn: 1, race: 'Normal', desc: 'x' });
  const offered = (card) => { const before = room(board({ s: [probe] }), board(), { turnPlayer: 'kaiba' }); return findTriggers(before, { ...before, guestBoard: board({ s: [card] }) }, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name); };
  assert.deepEqual(offered(st('Messenger of Peace', theirs)), ['Mystic Probe']);
  assert.deepEqual(offered(st('Axe of Despair', { ...theirs, race: 'Equip' })), []);
});
