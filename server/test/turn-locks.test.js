import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { turnLocksOf, lockProblems, applyTurnRecord } from '../shared/turn-locks.js';
import { summonProblems, phaseProblem } from '../shared/restrictions.js';
import { handTrapProblem, handTrapLock, maxxDraws } from '../shared/hand-traps.js';
import { findSummonResponses, paySummonResponse } from '../shared/summon-responses.js';
import { parseActions } from '../shared/card-actions.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
const room = (turnPlayer = 'ann', phase = 'main1') => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer, phase, log: [] } });
const duality = { name: 'Pot of Duality', type: 'Spell Card', race: 'Normal', id: 98645731, desc: 'Excavate the top 3 cards of your Deck, add 1 of them to your hand, also, after that, shuffle the rest back into your Deck. You can only activate 1 "Pot of Duality" per turn. You cannot Special Summon during the turn you activate this card.' };
const drei = { name: 'Cyber Dragon Drei', type: 'Effect Monster', id: 59281922, desc: 'When this card is Normal Summoned: You can make all "Cyber Dragon" you currently control become Level 5. You cannot Special Summon any monsters during the turn you activate this effect, except Machine monsters.' };
const lava = { name: 'Lava Golem', type: 'Effect Monster', id: 102380, desc: 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) to your opponent\'s field by Tributing 2 monsters they control. You cannot Normal Summon/Set the turn you Special Summon this card.' };
const ox = (extra = {}) => ({ name: 'Battle Ox', type: 'Normal Monster', race: 'Beast-Warrior', attribute: 'EARTH', level: 4, atk: 1700, def: 1000, id: 5053103, user: 'ann', ...extra });

test('reads the turn restrictions on cards', () => {
  assert.deepEqual(turnLocksOf(duality), [{ kind: 'noSpecialSummon', when: 'activate' }]);
  assert.deepEqual(turnLocksOf(drei), [{ kind: 'noSpecialSummon', when: 'activate', except: { race: 'Machine', kind: 'monster' } }]);
  assert.deepEqual(turnLocksOf(lava), [{ kind: 'noNormalSummon', when: 'specialSummoned' }]);
});

test('activating Pot of Duality by hand locks Special Summons; having Special Summoned stops it', () => {
  // Activated by hand: put face-up in the Spell & Trap Zone.
  let before = room();
  let after = structuredClone(before);
  after.hostBoard.st[2] = { ...duality, exists: true, set: false, user: 'ann' };
  let r = applyRoomRules(before, after);
  assert.equal(r.duel.locks.length, 1);
  assert.equal(r.duel.locks[0].kind, 'noSpecialSummon');
  assert.match(summonProblems(ox(), { how: 'special', boards: [r.hostBoard, r.guestBoard], duel: r.duel, username: 'ann' }).join(' '), /can't Special Summon/);
  assert.deepEqual(summonProblems(ox(), { how: 'special', boards: [r.guestBoard, r.hostBoard], duel: r.duel, username: 'bob' }), []);
  // The same lock isn't added twice when the duel screen adds it too.
  const again = structuredClone(r);
  again.duel.locks = [...r.duel.locks, { ...r.duel.locks[0] }];
  assert.equal(applyRoomRules(r, again).duel.locks.length, 2); // what the phone wrote stays
  // Special Summoned first: Pot of Duality is warned about.
  before = room();
  after = structuredClone(before);
  after.hostBoard.m1[1] = { ...ox(), exists: true, specialSummoned: true };
  r = applyRoomRules(before, after);
  assert.equal(r.duel.did.ann.specials.length, 1);
  assert.match(lockProblems(r, 'ann', { kind: 'activate', card: duality }).join(' '), /can't be activated the turn you Special Summon/);
  assert.deepEqual(lockProblems(r, 'bob', { kind: 'activate', card: duality }), []);
});

test('exceptions, Normal Summon locks and the record starting over each turn', () => {
  const r = room();
  r.duel.locks = [{ by: 'ann', turn: 3, kind: 'noSpecialSummon', source: 'Cyber Dragon Drei', except: { race: 'Machine', kind: 'monster' } }];
  assert.deepEqual(summonProblems(ox(), { how: 'special', boards: [r.hostBoard, r.guestBoard], duel: r.duel, username: 'ann' }), []);
  assert.match(lockProblems(r, 'ann', { kind: 'special', card: ox() }).join(' '), /not this one/);
  assert.deepEqual(lockProblems(r, 'ann', { kind: 'special', card: { ...ox(), race: 'Machine', type: 'Effect Monster' } }), []);
  // Lava Golem Special Summoned: no Normal Summon for the rest of the turn.
  const before = room();
  const after = structuredClone(before);
  after.guestBoard.m1[1] = { ...lava, exists: true, specialSummoned: true, user: 'ann' };
  const r2 = applyRoomRules(before, after);
  assert.equal(r2.duel.locks.find((l) => l.kind === 'noNormalSummon').by, 'bob'); // the board's player Summoned it here
  const next = structuredClone(r2);
  next.duel.turn = 4;
  const r3 = applyTurnRecord(r2, next);
  assert.equal(r3.duel.did.turn, 4);
  assert.deepEqual(lockProblems(r3, 'bob', { kind: 'normal', card: ox() }), []);
});

test('Black Luster Soldier cannot attack the turn its effect is activated', () => {
  const bls = { name: 'Black Luster Soldier - Envoy of the Beginning', type: 'Effect Monster', id: 72989439, desc: 'Once per turn, you can activate 1 of these effects. ● Target 1 monster on the field; banish it. This card cannot attack the turn this effect is activated.' };
  const before = room();
  before.hostBoard.m1[1] = { ...bls, exists: true, user: 'ann' };
  const after = structuredClone(before);
  after.duel.pendingActivation = { by: 'ann', board: 'hostBoard', kind: 'monster', name: bls.name, id: bls.id, at: 1 };
  const r = applyTurnRecord(before, after);
  assert.equal(r.hostBoard.m1[1].noAttackTurn, 3);
});

test('Battle Phase locks still come from restrictions.js', () => {
  const r = room();
  const soul = { name: 'Soul Charge', type: 'Spell Card', race: 'Normal', id: 54447022, desc: 'Target any number of monsters in your GY; Special Summon them. You cannot conduct your Battle Phase the turn you activate this card.' };
  const after = structuredClone(r);
  after.hostBoard.st[1] = { ...soul, exists: true, set: false, user: 'ann' };
  const r2 = applyRoomRules(r, after);
  assert.match(phaseProblem('battle', r2.duel, 'ann'), /Soul Charge/);
});

test('Droll & Lock Bird: after a search outside the Draw Phase, nobody adds from the Deck', () => {
  const droll = { name: 'Droll & Lock Bird', type: 'Effect Monster', id: 94145021, desc: 'x' };
  const before = room();
  assert.match(handTrapProblem(droll, { duel: before.duel, me: 'bob', them: 'ann' }), /hasn't added/);
  const after = structuredClone(before);
  after.hostBoard.hand = [ox()];
  after.hostBoard.deckCount = 29;
  const r = applyRoomRules(before, after);
  assert.equal(r.duel.did.ann.deckAdds, 1);
  assert.equal(handTrapProblem(droll, { duel: r.duel, me: 'bob', them: 'ann' }), null);
  r.duel.locks = [handTrapLock(droll, { duel: r.duel, me: 'bob', them: 'ann' })];
  assert.match(lockProblems(r, 'ann', { kind: 'search' }).join(' '), /Droll & Lock Bird/);
  assert.match(lockProblems(r, 'bob', { kind: 'draw' }).join(' '), /can't be added/);
  // A draw in the Draw Phase isn't one.
  const dp = room('ann', 'draw');
  const dp2 = structuredClone(dp); dp2.hostBoard.hand = [ox()]; dp2.hostBoard.deckCount = 29;
  assert.ok(!(applyRoomRules(dp, dp2).duel.did.ann || {}).deckAdds);
  assert.equal(parseActions(droll).effects[0].steps[0].do, 'handTrap');
});

test('Maxx "C" draws once for each of the opponent\'s Special Summons after it', () => {
  const maxx = { name: 'Maxx "C"', type: 'Effect Monster', id: 23434538, desc: 'x' };
  let r = room();
  r.duel.locks = [handTrapLock(maxx, { duel: r.duel, me: 'bob', them: 'ann' })];
  assert.equal(maxxDraws({ duel: r.duel, me: 'bob', them: 'ann' }), null);
  for (const zone of [1, 2]) {
    const next = structuredClone(r);
    next.hostBoard.m1[zone] = { ...ox({ id: 100 + zone }), exists: true, specialSummoned: true };
    r = applyRoomRules(r, next);
  }
  const d = maxxDraws({ duel: r.duel, me: 'bob', them: 'ann' });
  assert.equal(d.n, 2);
  r.duel.locks = d.locks;
  assert.equal(maxxDraws({ duel: r.duel, me: 'bob', them: 'ann' }), null);
  assert.match(handTrapProblem(maxx, { duel: r.duel, me: 'bob', them: 'ann' }), /already working/);
});

test('Thunder King Rai-Oh: no searches while face-up, and it answers exactly 1 Special Summon', () => {
  const raioh = { name: 'Thunder King Rai-Oh', type: 'Effect Monster', id: 71564252, atk: 1900, def: 800, level: 4, desc: 'x' };
  const r = room();
  r.guestBoard.m1[2] = { ...raioh, exists: true, user: 'bob' };
  assert.match(lockProblems(r, 'ann', { kind: 'search' }).join(' '), /Rai-Oh/);
  assert.deepEqual(lockProblems(r, 'ann', { kind: 'draw' }), []);
  const one = { by: 'ann', board: 'hostBoard', at: 5, turn: 3, summons: [{ how: 'special', index: 1, id: 1, atk: 1700 }] };
  const [opt] = findSummonResponses({ board: r.guestBoard, duel: r.duel, pending: one, room: r });
  assert.equal(opt.card.name, 'Thunder King Rai-Oh');
  const paid = paySummonResponse({ option: opt, responder: r.guestBoard });
  assert.equal(paid.m1[2].card.exists, false);
  assert.deepEqual(paid.graveyard.map((c) => c.name), ['Thunder King Rai-Oh']);
  const two = { ...one, summons: [...one.summons, { how: 'special', index: 2, id: 2, atk: 1700 }] };
  assert.equal(findSummonResponses({ board: r.guestBoard, duel: r.duel, pending: two, room: r }).length, 0);
});

test('Maxx "C" chained to an effect that Special Summons draws for that Summon', async () => {
  const { findActivationResponses, payResponse, linkFor, applyChainRule } = await import('../shared/activation-responses.js');
  const { maxxDraws, handTrapOffer } = await import('../shared/hand-traps.js');
  const maxx = { id: 23434538, uid: 'maxx', name: 'Maxx "C"', type: 'Effect Monster', race: 'Insect', desc: '' };
  const spell = (name, desc) => ({ id: name, uid: name, name, type: 'Spell Card', race: 'Normal', desc, exists: true, user: 'kaiba' });
  const doom = spell('Silent Doom', 'Target 1 Normal Monster in your GY; Special Summon it in Defense Position.');
  const cells = (n, c) => Array.from({ length: n }, (_, i) => (i === 1 && c) || { card: { exists: false } });
  const make = (card, zone, duel = {}, pend = {}) => ({ host: 'yugi', opponent: 'kaiba',
    hostBoard: { m1: cells(6), st: cells(7), hand: [maxx], graveyard: [], banishedZone: [], lifePoints: 8000 },
    guestBoard: { m1: cells(6), st: cells(7, zone === 'spelltraps' && card), hand: zone === 'hand' ? [card] : [], graveyard: [], banishedZone: [], lifePoints: 8000 },
    duel: { startedAt: 1, turn: 5, turnPlayer: 'kaiba', phase: 'main1', did: { turn: 5, kaiba: { specialEvents: 1 } }, ...duel,
      pendingActivation: { by: 'kaiba', board: 'guestBoard', kind: /Monster/.test(card.type) ? 'monster' : 'spell', name: card.name, id: card.id, uid: card.uid, zone, index: 1, at: 10, turn: 5, ...pend } } });
  const options = (r) => findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingActivation, room: r });
  const frog = { id: 9126351, uid: 'frog', name: 'Swap Frog', type: 'Effect Monster', race: 'Aqua', desc: 'You can Special Summon this card (from your hand) by discarding 1 other WATER monster.' };
  assert.deepEqual([
    options(make(doom, 'spelltraps')).length,
    options(make(spell('Pot of Greed', 'Draw 2 cards.'), 'spelltraps')).length,
    options(make(frog, 'hand')).length,
    options(make(doom, 'spelltraps', { locks: [{ by: 'yugi', turn: 5, kind: 'maxx', seen: 0 }] })).length,
    options(make(doom, 'spelltraps', { used: [{ by: 'yugi', turn: 5, key: 'Maxx "C"#activate' }] })).length,
    options(make(doom, 'spelltraps', {}, { summons: false })).length,
  ], [1, 0, 0, 0, 0, 0]);
  const r = make(doom, 'spelltraps'), [option] = options(r), p = r.duel.pendingActivation;
  const link = linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 5, under: p });
  const done = applyChainRule(r, { ...r, hostBoard: payResponse({ option, responder: r.hostBoard, turn: 5 }), duel: { ...r.duel, pendingActivation: link } });
  assert.equal(done.duel.pendingActivation, null);
  assert.equal(done.duel.activationAnswer.negated, false, 'Silent Doom goes ahead');
  assert.deepEqual([done.hostBoard.hand.length, done.hostBoard.graveyard[0].name, done.guestBoard.st[1].name], [0, 'Maxx "C"', 'Silent Doom']);
  assert.deepEqual(done.duel.used.map((u) => u.key), ['Maxx "C"#activate']);
  assert.equal(maxxDraws({ duel: done.duel, me: 'yugi', them: 'kaiba' }), null, 'not for the earlier Summon');
  const summoned = { ...done.duel, did: { turn: 5, kaiba: { specialEvents: 2 } } };
  assert.equal(maxxDraws({ duel: summoned, me: 'yugi', them: 'kaiba' }).n, 1);
  // Passing on the Chain: that Summon isn't asked about again, the next one is.
  const after = (n) => ({ hostBoard: { hand: [maxx] }, duel: { startedAt: 1, turn: 5, did: { turn: 5, kaiba: { specialEvents: n } } } });
  const ask = (n) => !!handTrapOffer({ before: after(n - 1), room: after(n), board: 'hostBoard', me: 'yugi', them: 'kaiba', declined: { turn: 5, seen: 1 } });
  assert.deepEqual([ask(2), ask(3)], [false, true]);
});

test('Maxx "C" is offered when the opponent Special Summons, and not again once used', async () => {
  const { handTrapOffer } = await import('../shared/hand-traps.js');
  const maxx = { id: 23434538, name: 'Maxx "C"' }, droll = { id: 94145021, name: 'Droll & Lock Bird' };
  const at = (did, { hand = [maxx], turn = 5, ...duel } = {}) => ({ hostBoard: { hand }, duel: { startedAt: 1, turn, did: { turn, kaiba: did }, ...duel } });
  const offer = (before, room) => (handTrapOffer({ before, room, board: 'hostBoard', me: 'yugi', them: 'kaiba' }) || {}).name;
  assert.equal(offer(at({}), at({ specialEvents: 1 })), 'Maxx "C"');
  assert.equal(offer(at({ specialEvents: 4 }, { turn: 4 }), at({ specialEvents: 1 })), 'Maxx "C"', "last turn's Summons don't count");
  assert.equal(offer(at({ specialEvents: 1 }), at({ specialEvents: 1 })), undefined, 'nothing new');
  assert.equal(offer(at({ specialEvents: 1 }), at({ specialEvents: 2 })), 'Maxx "C"', 'asked again after saying no');
  assert.equal(offer(at({}), at({ specialEvents: 1 }, { hand: [] })), undefined);
  assert.equal(offer(at({}), at({ specialEvents: 1 }, { locks: [{ by: 'yugi', turn: 5, kind: 'maxx', seen: 0 }] })), undefined, 'already working');
  assert.equal(offer(at({}), at({ specialEvents: 1 }, { used: [{ by: 'yugi', turn: 5, key: 'Maxx "C"#activate' }] })), undefined, 'negated: still used');
  assert.equal(offer(at({}), { ...at({}), duel: { ...at({}).duel, did: { turn: 5, yugi: { specialEvents: 1 } } } }), undefined, 'your own Summon');
  assert.equal(offer(at({}, { hand: [droll] }), at({ deckAdds: 1 }, { hand: [droll] })), 'Droll & Lock Bird');
  assert.equal(offer(null, at({ specialEvents: 1 })), undefined, 'opening the duel');
});
