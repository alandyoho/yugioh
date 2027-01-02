// Effects whose moment the app used to ask its player about ("Did that just happen?"), and three gaps
// the audit of 1 January 2027 left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, effectsUsableFrom, ownNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { momentHolds } from '../shared/moments.js';
import { applyTurnRecord } from '../shared/turn-locks.js';
import { applyLeftStamps } from '../shared/revivals.js';
import { findActivationResponses, applyActivationWindow, applyChainRule, linkFor } from '../shared/activation-responses.js';
import { aimedEffect } from '../shared/quick-answers.js';
import { applyRoomRules } from '../src/rules.js';
import { grantedOnSummon } from '../shared/xyz-grants.js';
let id = 97950;
const card = (name, more = {}) => ({ id: ++id, uid: `t${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const spell = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Continuous', atk: null, def: null, level: null, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', atk: null, def: null, level: null, ...more });
const foe = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const offers = (before, after, name, me = 'yugi') => findTriggers(before, after, { me, board: me === 'yugi' ? 'hostBoard' : 'guestBoard' }).filter((t) => t.card.name === name);
const holds = (c, mine, theirs, duel = {}) => momentHolds(parseActions(c).effects.map((e) => e.whenText).find(Boolean), { mine, theirs, card: c, turn: 3, duel: { turn: 3, ...duel }, me: 'yugi' });
const dead = (c, more = {}) => ({ ...c, exists: false, ...more });
const count = (before, after, c, me) => offers(before, after, c.name, me).length;

test('conditions about this turn are checked, not asked', () => {
  const grado = spell('Greed Grado', { race: 'Quick-Play', desc: 'Activate only if you destroyed a face-up Synchro Monster controlled by your opponent this turn, either by battle or by a card effect. Draw 2 cards.' });
  const sync = (left, more = {}) => board({ graveyard: [dead(foe('S', { type: 'Synchro Monster', frameType: 'synchro' }), { left: { turn: 3, to: 'graveyard', from: 'field', faceUp: true, ...left }, ...more })] });
  assert.deepEqual([
    holds(grado, board(), sync({ battle: true })), holds(grado, board(), sync({ by: 'yugi' }, { destroyedTurn: 3 })),
    holds(grado, board(), sync({ by: 'kaiba' }, { destroyedTurn: 3 })), holds(grado, board(), sync({ by: 'yugi' })), holds(grado, board(), sync({ battle: true, turn: 1 })), holds(grado, board(), sync({ battle: true, faceUp: false })),
  ], [true, true, false, false, false, false]);

  const flower = card('Naturia Hydrangea', { desc: 'If the effect of a "Naturia" monster you control was activated during this turn, you can Special Summon this card from your hand.' });
  assert.deepEqual([holds(flower, board(), board(), { did: { turn: 3, yugi: { naturiaEffect: true } } }), holds(flower, board(), board(), { did: { turn: 3 } }), holds(flower, board(), board(), { did: { turn: 2, yugi: { naturiaEffect: true } } })], [true, false, false]);

  const horn = card('Steelswarm Longhorn', { desc: 'Once per turn, if this card was Tribute Summoned by Tributing a "Steelswarm" monster(s): You can pay 1000 Life Points to target 1 monster on the field; destroy that target.' });
  assert.deepEqual([holds({ ...horn, tributes: [{ name: 'Steelswarm Cell' }] }, board(), board()), holds({ ...horn, tributes: [{ name: 'Kuriboh' }] }, board(), board()), holds(horn, board(), board())], [true, false, false]);

  const seventh = spell('Rank-Up-Magic - The Seventh One', { race: 'Quick-Play' });
  assert.deepEqual([holds(seventh, board(), board(), { did: { turn: 3, yugi: { normalDraw: [seventh.uid] } } }), holds(seventh, board(), board(), { did: { turn: 3, yugi: { normalDraw: ['zz'] } } })], [true, false]);
});

test('what the turn record keeps for them', () => {
  const nat = card('Naturia Beetle'), pa = (more) => ({ by: 'yugi', board: 'hostBoard', kind: 'monster', zone: 'monsters', name: nat.name, id: nat.id, uid: nat.uid, at: 5, turn: 3, ...more });
  const act = (more) => applyTurnRecord(room(board({ m: [nat] }), board()), room(board({ m: [nat] }), board(), { pendingActivation: pa(more) })).duel.did || {};
  assert.equal((act().yugi || {}).naturiaEffect, true);
  assert.equal((act({ zone: 'hand' }).yugi || {}).naturiaEffect, undefined);
  assert.equal((act({ aimed: [] }).yugi || {}).naturiaEffect, undefined);
  const draw = (how) => applyTurnRecord(room(board(), board(), { phase: 'draw' }), room(board(), board(), { phase: 'draw', drew: { n: 1, turn: 3, phase: 'draw', by: 'yugi', how, ids: [1], uids: ['d1'] } })).duel.did || {};
  assert.deepEqual([(draw('normal').yugi || {}).normalDraw, (draw('effect').yugi || {}).normalDraw], [['d1'], undefined]);
  const d = foe('D'), into = applyTurnRecord(room(board(), board({ m: [d] })), room(board(), board({ m: [d] }), { phase: 'battle' })).duel.did;
  assert.deepEqual(into.battleStart, { kaiba: [d.uid] });
  // A room with one player.
  assert.doesNotThrow(() => applyTurnRecord({ host: 'yugi', hostBoard: board(), duel: { turn: 3, phase: 'main1' } }, { host: 'yugi', hostBoard: board(), duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi' } }));
});

test('End Phase and Standby Phase effects are only offered when they can be used', () => {
  const at = (phase, c, where, duel = {}, rest = {}) => { const mine = board({ ...(where === 'm' ? { m: [c] } : where === 's' ? { s: [c] } : { graveyard: [c] }), ...rest }); return count(room(mine, board(), { phase: phase === 'end' ? 'main2' : 'draw', ...duel }), room(mine, board(), { phase, ...duel }), c); };
  const justice = card('Justice of Prophecy');
  assert.deepEqual([at('end', justice, 'm', { did: { turn: 3, yugi: { spellbookSpell: true } } }), at('end', justice, 'm')], [1, 0]);
  const tower = spell('The Grand Spellbook Tower', { race: 'Field' }), mage = card('Mage', { race: 'Spellcaster' });
  assert.deepEqual([at('standby', tower, 's', {}, { graveyard: [mage] }), at('standby', tower, 's', {}, { graveyard: [card('Warrior')] })], [1, 0]);
  const shiryu = card('Pyrotech Mech - Shiryu', { level: 7 });
  assert.deepEqual([at('end', { ...shiryu, tributes: [{ name: 'A' }] }, 'm'), at('end', { ...shiryu, tributes: [{ name: 'A' }, { name: 'B' }] }, 'm'), at('end', shiryu, 'm')], [1, 0, 0]);
  const shel = dead(card('Majiosheldon'));
  assert.deepEqual([at('standby', { ...shel, tributedTurn: 1 }, 'g'), at('standby', shel, 'g'), at('standby', { ...shel, tributedTurn: -1 }, 'g')], [1, 0, 0]);
});

test('Majiosheldon remembers the Tribute Summon it was Tributed for', () => {
  const shel = card('Majiosheldon'), big = card('Big', { level: 6 });
  const go = (summoned) => applyLeftStamps(room(board({ m: [shel], hand: [big] }), board()), 'yugi', room(board({ m: [summoned], graveyard: [dead(shel)] }), board())).hostBoard.graveyard[0].tributedTurn;
  assert.deepEqual([go(big), go(gone)], [3, undefined]);
});

test('a battle position that changes', () => {
  const nord = card('Tanngnjostr of the Nordic Beasts', { desc: 'Once per turn, when this Defense Position card on the field is changed to face-up Attack Position: You can Special Summon 1 "Nordic Beast" monster from your Deck in Defense Position, except "Tanngnjostr of the Nordic Beasts".' });
  const shore = card('Shore Knight', { desc: 'Once per turn, if the battle position of this face-up card on the field is changed: Send 1 WATER monster from your Deck to the GY.' });
  const go = (c, a, b) => count(room(board({ m: [{ ...c, ...a }] }), board()), room(board({ m: [{ ...c, ...b }] }), board()), c);
  const atk = { defensePosition: false }, def = { defensePosition: true }, set = { defensePosition: true, set: true };
  assert.deepEqual([go(nord, def, atk), go(nord, atk, def), go(nord, set, atk), go(nord, atk, atk)], [1, 0, 1, 0]);
  assert.deepEqual([go(shore, def, atk), go(shore, atk, def), go(shore, atk, atk)], [1, 1, 0]);
});

test('monsters that go back to the hand or the Deck', () => {
  const wind = spell('Divine Wind of Mist Valley', { race: 'Field', desc: 'Once per turn, if a WIND monster you control returns to the hand (except during the Damage Step): You can Special Summon 1 Level 4 or lower WIND monster from your Deck.' });
  const knight = card('Altitude Knight', { desc: 'Once per turn, if another monster on the field returns to the hand or Main Deck: Send 1 WIND monster from your Deck to the Graveyard.' });
  const bird = card('Bird', { attribute: 'WIND' }), rock = card('Rock'), theirs = foe('T');
  const back = (c, watcher, s) => count(room(board({ m: [c, ...(s ? [] : [watcher])], s: s ? [watcher] : [] }), board()), room(board({ m: [gone, ...(s ? [] : [watcher])], s: s ? [watcher] : [], hand: [dead(c)] }), board()), watcher);
  assert.deepEqual([back(bird, wind, true), back(rock, wind, true), back(rock, knight, false)], [1, 0, 1]);
  const deck = (after) => count(room(board({ m: [knight] }), board({ m: [theirs], deckCount: 30 })), room(board({ m: [knight] }), board(after)), knight);
  assert.deepEqual([deck({ deckCount: 31 }), deck({ deckCount: 30, graveyard: [dead(theirs)] }), deck({ m: [theirs], deckCount: 31 })], [1, 0, 0]);
});

test('cards lost to an effect', () => {
  const kingdom = spell('Vampire Kingdom', { race: 'Field', desc: 'Once per turn, when a card(s) is sent from your opponent\'s Deck to the Graveyard: Target 1 card on the field; send 1 DARK "Vampire" monster from your hand or Deck to the Graveyard, and if you do, destroy that target.' });
  const milled = foe('M'), mill = (before, after) => count(room(board({ s: [kingdom] }), board(before)), room(board({ s: [kingdom] }), board(after)), kingdom);
  assert.deepEqual([mill({ deckCount: 30 }, { deckCount: 29, graveyard: [dead(milled)] }), mill({ deckCount: 30, hand: [milled] }, { deckCount: 30, graveyard: [dead(milled)] })], [1, 0]);
  const fuse = trap('Chain Ignition', { race: 'Continuous', desc: 'Once per turn, if a monster(s) your opponent controls is destroyed by your opponent\'s card effect (except during the Damage Step): You can target 1 card on the field; destroy that target.' });
  const v = foe('V'), blow = (by, more) => count(room(board({ s: [fuse] }), board({ m: [v] })), room(board({ s: [fuse] }), board({ graveyard: [dead(v, more)] }), { event: { by, kind: 'effect', name: 'X' }, lastWriter: by }), fuse);
  assert.deepEqual([blow('yugi', { destroyedTurn: 3, left: { turn: 3, by: 'yugi' } }), blow('kaiba', {})], [0, 0]);
  const real = (writer) => { const before = room(board({ s: [fuse] }), board({ m: [v] })); const after = applyRoomRules(before, room(board({ s: [fuse] }), board({ graveyard: [dead(v, { destroyedTurn: 3 })] }), { event: { by: writer, kind: 'effect', name: 'X', at: 9 } }), { writer, trusted: true }); return count(before, after, fuse); };
  assert.deepEqual([real('kaiba'), real('yugi')], [1, 0]);
});

test('piercing battle damage done by the card\'s own effect', () => {
  const battle = (watcher, mineM, theirM, { dmg = 500, s } = {}) => {
    const mine = board(s ? { m: [mineM], s: [watcher] } : { m: [mineM, watcher] }), pa = { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: mineM.id, attackerUid: mineM.uid, targetIndex: 1, targetId: theirM.id, targetUid: theirM.uid, at: 7 };
    return count(room(mine, board({ m: [theirM] }), { phase: 'battle', pendingAttack: pa }), room(mine, board({ graveyard: [dead(theirM)], lifePoints: 8000 - dmg }), { phase: 'battle' }), watcher);
  };
  const wall = foe('Wall', { defensePosition: true }), up = foe('Up');
  const earth = trap('Roaring Earth', { race: 'Continuous', desc: 'If you inflict battle damage to your opponent with this effect: Target 1 face-up monster your opponent controls; that target loses 500 ATK and DEF.' });
  assert.deepEqual([battle(earth, card('Lion', { race: 'Beast' }), wall, { s: 1 }), battle(earth, card('Lion', { race: 'Beast' }), up, { s: 1 }), battle(earth, card('Man'), wall, { s: 1 }), battle(earth, card('Lion', { race: 'Beast' }), wall, { s: 1, dmg: 0 })], [1, 0, 0, 0]);
  const spiral = spell('Spiral Spear Strike', { desc: 'If "Gaia the Dragon Champion" inflicts battle damage with this effect: Draw 2 cards, then discard 1 card.' });
  assert.deepEqual([battle(spiral, card('Gaia the Dragon Champion'), wall, { s: 1 }), battle(spiral, card('Gaia The Fierce Knight'), wall, { s: 1 })], [1, 0]);
  const drill = card('Drill Synchron', { race: 'Machine', desc: 'Once per turn, when you inflict battle damage to your opponent with this effect: You can draw 1 card.' });
  assert.deepEqual([battle(drill, card('Man'), wall), battle(drill, card('Lion', { race: 'Beast' }), wall)], [1, 0]);
});

test('Photon Trident: only the monster it chose, this turn', () => {
  const trident = dead(spell('Photon Trident', { race: 'Quick-Play' }));
  const go = (mark) => { const a = card('Photon A', mark), t = foe('T'), mine = board({ m: [a], graveyard: [trident] });
    return count(room(mine, board({ m: [t] }), { phase: 'battle', pendingAttack: { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: t.id, targetUid: t.uid, at: 7 } }), room(mine, board({ graveyard: [dead(t)], lifePoints: 7500 }), { phase: 'battle' }), trident); };
  assert.deepEqual([go({ watchedBy: trident.uid, watchedTurn: 3 }), go({ watchedBy: trident.uid, watchedTurn: 1 }), go({})], [1, 0, 0]);
});

test('Field Marshal and Legacy Hunter: only for a monster that was face-down', () => {
  for (const name of ['Ally of Justice Field Marshal', 'Legacy Hunter']) {
    const go = (t, more = {}) => { const a = card(name), pa = { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: t.id, targetUid: t.uid, at: 7 };
      return count(room(board({ m: [a] }), board({ m: [t], hand: [foe('H')] }), { phase: 'battle', pendingAttack: pa }), room(board({ m: [a] }), board({ graveyard: [dead(t, more)], hand: [foe('H')] }), { phase: 'battle' }), a); };
    assert.deepEqual([name, go(foe('S', { set: true, defensePosition: true })), go(foe('U'))], [name, 1, 0]);
  }
});

test('Mecha Phantom Beast Harrliard: Tributed as the cost of something else', () => {
  const h = card('Mecha Phantom Beast Harrliard', { desc: 'Once per turn, when a monster(s) you control is Tributed to activate a card or effect other than this card\'s: Special Summon 1 "Mecha Phantom Beast Token" (Machine-Type/WIND/Level 3/ATK 0/DEF 0).' });
  const t = card('T'), go = (cost) => count(room(board({ m: [h, t] }), board()), room(board({ m: [h], graveyard: [dead(t)] }), board(), cost ? { missedTiming: { ids: [t.id], uids: [t.uid], at: 8, ...cost } } : {}), h);
  assert.deepEqual([go({ tributed: [t.uid], source: { id: 1, uid: 'q', name: 'Q' } }), go({ tributed: [t.uid], source: { id: h.id, uid: h.uid, name: h.name } }), go({ source: { id: 1, uid: 'q' } }), go(null)], [1, 0, 0, 0]);
});

test('Caribou: the Synchro Summon of a "Fire Fist" monster', () => {
  const c = card('Brotherhood of the Fire Fist - Caribou'), go = (name) => count(room(board({ m: [c] }), board()), room(board({ graveyard: [dead(c, { usedAsMaterial: 'synchro', materialFor: { name } })] }), board()), c);
  assert.deepEqual([go('Brotherhood of the Fire Fist - Horse Prince'), go('Stardust Dragon')], [1, 0]);
});

test('Tualatin: all of at least 2 monsters there at the start of the Battle Phase', () => {
  const tu = card('Tualatin'), a = card('A'), b = card('B'), atk = foe('K');
  const go = (start, grave, left = []) => count(
    room(board({ m: [b, ...left], hand: [tu], graveyard: grave }), board({ m: [atk] }), { phase: 'battle', turnPlayer: 'kaiba', did: { turn: 3, battleStart: { yugi: start } }, pendingAttack: { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: atk.id, attackerUid: atk.uid, targetIndex: 1, targetId: b.id, targetUid: b.uid, at: 7 } }),
    room(board({ m: [gone, ...left], hand: [tu], graveyard: [...grave, dead(b)] }), board({ m: [atk] }), { phase: 'battle', turnPlayer: 'kaiba', did: { turn: 3, battleStart: { yugi: start } } }), tu);
  const deadA = dead(a, { left: { turn: 3, battle: true, to: 'graveyard' } });
  assert.deepEqual([go([a.uid, b.uid], [deadA]), go([b.uid], []), go([a.uid, b.uid], [], [a]), go([a.uid, b.uid], [dead(a, { left: { turn: 3, battle: false, to: 'graveyard' } })])], [1, 0, 0, 0]);
});

// ---- activations ----
const pend = (c, more = {}) => ({ by: 'kaiba', board: 'guestBoard', kind: 'monster', zone: 'monsters', index: 1, name: c.name, id: c.id, uid: c.uid, at: 100, turn: 3, ...more });
const answers = (mine, theirs, p, duel = {}) => { const r = room(mine, theirs, { pendingActivation: p, ...duel }); return findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: p, room: r }).filter((o) => o.quick != null).map((o) => o.card.name); };

test('negated activations are remembered for the cards that wait for them', () => {
  const s = spell('Pot', { race: 'Normal' }), counter = foe('Solemn', { type: 'Trap Card', frameType: 'trap', race: 'Counter' });
  const tata = card('Tatakawa Knight', { desc: 'If the activation of your Spell/Trap Card is negated by your opponent\'s card effect: You can send this card from your hand to the Graveyard; inflict 1500 damage to your opponent.' });
  const forest = spell('Naturia Forest', { race: 'Field', desc: 'If you negate the activation of a card your opponent controls, you can add 1 Level 3 or lower "Naturia" monster from your Deck to your hand.' });
  const van = card("Van'Dalgyon the Dark Dragon Lord", { desc: 'If you negate the activation of an opponent\'s Spell/Trap Card(s), or opponent\'s monster effect(s), with a Counter Trap Card(s): You can Special Summon this card from your hand. If Summoned this way, activate these effects.\n● Spell: Inflict 1500 damage to your opponent.\n● Trap: Target 1 card your opponent controls; destroy it.\n● Monster: Target 1 monster in your Graveyard; Special Summon it.' }), genex = card('Genex Ally Reliever');
  const go = (c, link) => { const mine = c === forest ? board({ s: [c] }) : board({ hand: [c] }); return count(room(mine, board()), room(mine, board(), { lastNegated: { at: 9, turn: 3, links: [link] } }), c); };
  const iDid = { by: 'yugi', of: 'kaiba', kind: 'spell', counterTrap: true }, theyDid = { by: 'kaiba', of: 'yugi', kind: 'spell' };
  assert.deepEqual([go(tata, theyDid), go(tata, { ...theyDid, kind: 'monster' }), go(tata, iDid)], [1, 0, 0]);
  assert.deepEqual([go(van, iDid), go(van, { ...iDid, counterTrap: undefined }), go(van, theyDid)], [1, 0, 0]);
  assert.deepEqual([go(forest, iDid), go(forest, theyDid), go(genex, iDid), go(genex, theyDid)], [1, 0, 1, 0]);
  assert.ok(s && counter);
  // Once it Summoned itself: the one effect for what was negated.
  const out = (kind) => { const c = { ...van, specialSummoned: true, byOwnEffect: 3 }, duel = { lastNegated: { at: 9, turn: 3, links: [{ ...iDid, kind }] } };
    return offers(room(board({ hand: [van] }), board({ m: [foe('T')] }), duel), room(board({ m: [c], graveyard: [dead(card('G'))] }), board({ m: [foe('T')] }), duel), van.name).map((o) => o.effect.steps[0].do); };
  assert.deepEqual([out('spell'), out('monster').length, out('trap').length], [['lp'], 1, 1]);
});

test('Wind-Up Magician and Factory: once the activation has been answered', () => {
  const mag = card('Wind-Up Magician', { desc: 'If the effect of a "Wind-Up" monster is activated, except "Wind-Up Magician": You can Special Summon 1 Level 4 or lower "Wind-Up" monster from your Deck in face-up Defense Position. This effect can only be used once while this card is face-up on the field.' });
  const fac = spell('Wind-Up Factory', { desc: 'Once per turn, if an effect of a "Wind-Up" monster is activated (except during the Damage Step): You can add 1 Level 4 or lower "Wind-Up" monster from your Deck to your hand.' });
  const mine = board({ m: [mag], s: [fac] }), shark = card('Wind-Up Shark'), other = card('Shark');
  const go = (c, watcher, more = {}) => count(room(mine, board()), room(mine, board(), { reveal: { ...pend(c), by: 'yugi', board: 'hostBoard', ...more } }), watcher);
  assert.deepEqual([go(shark, mag), go(shark, fac), go(other, mag), go(other, fac), go(mag, mag), go(mag, fac), go(shark, mag, { kind: 'spell' })], [1, 1, 0, 0, 0, 1, 0]);
  // While it can still be answered: not yet; then once.
  const open = { ...pend(shark), by: 'yugi', board: 'hostBoard' };
  assert.equal(count(room(mine, board()), room(mine, board(), { pendingActivation: open }), mag), 0);
  assert.equal(count(room(mine, board(), { pendingActivation: open }), room(mine, board(), { reveal: open }), mag), 1);
});

test('quick effects that answer an activation', () => {
  const m = foe('M'), s = foe('S', { type: 'Spell Card', frameType: 'spell', race: 'Normal' });
  const bird = card('Evilswarm Thunderbird'), stag = card('Naturia Stag Beetle', { race: 'Insect' });
  assert.deepEqual(answers(board({ m: [bird] }), board({ m: [m] }), pend(m)), [bird.name]);
  assert.deepEqual(answers(board({ m: [{ ...bird, set: true }] }), board({ m: [m] }), pend(m)), []);
  assert.deepEqual(answers(board({ m: [{ ...bird, negated: true }] }), board({ m: [m] }), pend(m)), []);
  const red = card('Number C106: Giant Red Hand', { type: 'XYZ Monster', frameType: 'xyz' }), fed = { ...red, xyzMaterials: [card('Number 106: Giant Hand')] };
  assert.deepEqual([answers(board({ m: [fed] }), board({ m: [m] }), pend(m)), answers(board({ m: [fed] }), board({ hand: [m] }), pend(m, { zone: 'hand' })), answers(board({ m: [{ ...red, xyzMaterials: [card('X')] }] }), board({ m: [m] }), pend(m)), answers(board({ m: [red] }), board({ m: [m] }), pend(m))], [[red.name], [], [], []]);
  const hand = card('Number 106: Giant Hand', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [card('X'), card('Y')] });
  assert.deepEqual([answers(board({ m: [hand] }), board({ m: [m] }), pend(m)), answers(board({ m: [hand] }), board({ s: [s] }), pend(s, { kind: 'spell', zone: 'spelltraps' })), answers(board({ m: [{ ...hand, xyzMaterials: [card('X')] }] }), board({ m: [m] }), pend(m))], [[hand.name], [], []]);
  // Only in your own Battle Phase, after it attacked.
  assert.deepEqual(answers(board({ m: [stag] }), board({ m: [m] }), pend(m)), []);
});

test('effects that wait for what was targeted are asked about then, and only then', () => {
  const m = foe('M'), aim = (c, zone = 'monsters', b = 'hostBoard') => [{ key: c.uid, zone, board: b }];
  const own = (c, mine, p = {}) => answers(mine, board({ m: [m] }), pend(m, { aimed: aim(c), ...p }));
  for (const name of ['Machina Fortress', 'Naturia White Oak', 'Hieratic Dragon of Nuit', 'Maiden with Eyes of Blue']) {
    const c = card(name), x = card('X'), mine = board({ m: [c, x], hand: [card('H')] });
    assert.deepEqual([name, own(c, mine), own(x, mine), answers(mine, board({ m: [m] }), pend(m))], [name, [name], [], []]);
  }
  const fort = card('Machina Fortress');
  assert.deepEqual(own(fort, board({ m: [fort] }), { kind: 'spell' }), []);
  const inm = card('Inmato', { race: 'Plant' }), plant = card('P', { race: 'Plant' }), mine = board({ m: [inm, plant] });
  assert.deepEqual([own(plant, mine, { kind: 'spell' }), own(inm, mine, { kind: 'spell' }), own(plant, mine)], [[inm.name], [], []]);
  const viv = card('Vivid Knight', { attribute: 'LIGHT', race: 'Beast-Warrior' }), b1 = card('B1', { attribute: 'LIGHT', race: 'Beast-Warrior' }), two = card('B2', { attribute: 'LIGHT', race: 'Beast-Warrior' });
  const hm = board({ m: [b1, two], hand: [viv] });
  assert.deepEqual([own(b1, hm), own(b1, hm, { aimed: [...aim(b1), ...aim(two)] })], [[viv.name], []]);
  const ama = card('Amazoness Paladin'), resc = trap('Dramatic Rescue', { set: true, setTurn: 1 });
  assert.deepEqual([own(ama, board({ m: [ama, b1], s: [resc] })), own(b1, board({ m: [ama, b1], s: [resc] })), own(ama, board({ m: [ama], s: [{ ...resc, setTurn: 3 }] }))], [[resc.name], [], []]);
  const burn = trap('Big Burn', { set: true, setTurn: 1 }), g = dead(card('G')), gb = board({ s: [burn], graveyard: [g] });
  assert.deepEqual([own(g, gb, { aimed: aim(g, 'graveyard') }), own(b1, board({ m: [b1], s: [burn], graveyard: [g] }))], [[burn.name], []]);
  const map = trap('Treasure Map', { set: true, setTurn: 1 }), ms = board({ s: [map] });
  assert.deepEqual([own(map, ms, { aimed: aim(map, 'spelltraps'), aimedHand: true }), own(map, ms, { aimed: aim(map, 'spelltraps') })], [[map.name], []]);
});

test('an aimed question: closes by itself, leaves no reveal, and its answer is a link of the Chain', () => {
  const m = foe('M'), maid = card('Maiden with Eyes of Blue'), x = card('X');
  const ask = (c) => { const before = room(board({ m: [maid, x] }), board({ m: [m] })); return applyActivationWindow(before, { ...before, alwaysAsk: { yugi: true }, duel: { ...before.duel, pendingActivation: pend(m, { aimed: [{ key: c.uid, zone: 'monsters', board: 'hostBoard' }] }) } }).duel; };
  assert.equal(ask(maid).pendingActivation.at, 100);
  assert.deepEqual([ask(x).pendingActivation, ask(x).activationAnswer.by, ask(x).reveal], [null, null, undefined]);
  const p = ask(maid).pendingActivation, r = room(board({ m: [maid, x] }), board({ m: [m] }), { pendingActivation: p });
  const [option] = findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: p, room: r });
  const link = linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 3, under: p });
  assert.deepEqual([link.zone, link.quick, link.chain[0].aimed.length], ['monsters', option.quick, 1]);
  // Nobody can answer that link, so its player's screen carries it out; then the Chain is over, and the activation under it goes on.
  const passed = applyChainRule(r, { ...r, duel: { ...r.duel, pendingActivation: link } });
  assert.equal(passed.duel.pendingActivation.resolving, link.at);
  const over = applyChainRule(passed, { ...passed, duel: { ...passed.duel, pendingActivation: { ...passed.duel.pendingActivation, resolving: null, resolved: [link.at] } } });
  assert.deepEqual([over.duel.pendingActivation, over.duel.activationAnswer.by, !!over.duel.activationAnswer.negated], [null, 'yugi', false]);
});

test('Vivid Knight and Dramatic Rescue take the targeted monster, not another', () => {
  for (const name of ['Vivid Knight', 'Dramatic Rescue']) {
    const e = parseActions(name === 'Vivid Knight' ? card(name) : trap(name)).effects.find((y) => /targets/.test(y.whenText || ''));
    assert.deepEqual([name, aimedEffect(e, [{ key: 'k1' }]).steps[0].pick.filter.ids], [name, ['k1']]);
  }
});

// ---- duplicates ----
test('effects carried out elsewhere are no longer offered by hand as well', () => {
  for (const name of ['Gagaga Girl', 'Express Train Trolley Olley', 'Hazy Flame Hydra', 'Star Drawing', 'Heroic Challenger - Extra Sword']) assert.equal(grantedOnSummon(card('X', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [card(name)] })).length, 1, name);
  const star = card('Star Drawing', { desc: 'An Xyz Monster that was Summoned using this card on the field as Xyz Material gains this effect.\n● If it is Xyz Summoned: Draw 1 card.' });
  assert.equal(parseActions(star).effects.filter((e) => e.whenText).length, 0);
  assert.equal(parseActions(spell('Black Feather Beacon')).effects.length, 1);
});

// ---- the audit's three gaps ----
test('Evilswarm Obliviwisp: no Graveyard effects later either, until it leaves the Graveyard', () => {
  const wisp = card('Evilswarm Obliviwisp'), frog = foe('Bloom', { desc: 'If this card is in your Graveyard: You can Special Summon this card from your Graveyard.' });
  const pa = { by: 'yugi', status: 'declared', attackerIndex: 1, attackerId: wisp.id, attackerUid: wisp.uid, targetIndex: 1, targetId: frog.id, targetUid: frog.uid, at: 7 };
  const go = (w) => applyLeftStamps(room(board({ m: [w] }), board({ m: [frog] }), { phase: 'battle', pendingAttack: { ...pa, attackerId: w.id, attackerUid: w.uid } }), 'yugi', room(board({ m: [w] }), board({ graveyard: [dead(frog)] }), { phase: 'battle' })).guestBoard.graveyard[0];
  const hit = go(wisp), plain = go(card('Other'));
  assert.deepEqual([hit.muted, plain.muted], [true, undefined]);
  assert.equal(effectsUsableFrom(hit, 'graveyard').length, 0);
  assert.ok(effectsUsableFrom(plain, 'graveyard').length > 0);
  const before = room(board({ m: [wisp] }), board({ graveyard: [hit] }));
  assert.equal(applyRoomRules(before, room(board({ m: [wisp] }), board({ hand: [hit] })), { writer: 'kaiba', trusted: true }).guestBoard.hand[0].muted, undefined);
});

test('Majestic Star Dragon: the negated monster\'s effect, later the same turn', () => {
  const lent = { name: 'Lent', type: 'Effect Monster', frameType: 'effect', desc: 'Once per turn: You can destroy 1 monster your opponent controls.' };
  const star = card('Majestic Star Dragon', { type: 'Synchro Monster', frameType: 'synchro', borrowed: lent, borrowedTurn: 3 });
  const extra = (c) => effectsUsableFrom(c, 'monsters').filter((e) => e.limit && e.limit.index === 91);
  assert.equal(extra(star).length, 1);
  assert.deepEqual([extra({ ...star, negated: true }).length, extra({ ...star, borrowed: undefined }).length], [0, 0]);
  const [e] = extra(star);
  assert.equal(ownNeedsProblem(e, board(), star, { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(e, board(), star, { turn: 4 }, board()));
});
