// Effects offered at the moment they say (shared/moments.js), on the cards' own texts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findTriggers } from '../shared/triggers.js';
import { momentHolds, knowsMoment } from '../shared/moments.js';
import { parseActions, applyStep } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';

const TEXTS = JSON.parse(fs.readFileSync(new URL('./fixtures/moment-cards.json', import.meta.url), 'utf8'));
let n = 1;
const E = () => ({ card: { exists: false } });
const real = (name, more = {}) => ({ id: `r${n++}`, name, ...TEXTS[name], exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const mon = (name, more = {}) => ({ id: `m${n++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const off = (c, more = {}) => ({ ...c, exists: false, set: false, defensePosition: false, ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [E(), ...Array.from({ length: 5 }, (_, i) => m[i] || E())], st: [E(), ...Array.from({ length: 6 }, (_, i) => s[i] || E())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (h, g, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: h, guestBoard: g, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const K = { user: 'kaiba' };
// What yugi is offered when the room goes from one state to the other (through the server's rules).
const seen = (before, after, writer = 'yugi') => { const a = applyRoomRules(before, after, { writer }); return findTriggers(before, a, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.effect.momentText).map((t) => t.card.name + (t.flip ? ' (Set)' : '')); };
const attack = (a, ai, t, ti, by) => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti ?? null, status: 'declared' });

test('leaving the field: destroyed, returned to the hand, or not at all', () => {
  const zero = real('Elemental HERO Absolute Zero');
  const b = room(board({ m: [zero] }), board());
  assert.deepEqual(seen(b, room(board({ graveyard: [off(zero)] }), board())), [zero.name]);
  assert.deepEqual(seen(b, room(board({ m: [zero, mon('X')] }), board())), []);
  const trooper = real('Card Trooper');
  const t = room(board({ m: [trooper] }), board());
  assert.deepEqual(seen(t, room(board({ graveyard: [off(trooper, { destroyedTurn: 3 })] }), board())), [trooper.name]);
  assert.deepEqual(seen(t, room(board({ graveyard: [off(trooper)] }), board())), [], 'sent, not destroyed');
});

test("destroyed by the opponent's card, not your own", () => {
  const owl = real('Madolche Hootcake');
  const b = room(board({ m: [owl] }), board()), a = room(board({ graveyard: [off(owl, { destroyedTurn: 3 })] }), board());
  assert.deepEqual(seen(b, a, 'kaiba'), [owl.name]);
  assert.deepEqual(seen(b, a, 'yugi'), []);
});

test('sent from the hand or Deck, not from the field', () => {
  const m = real('Minerva, Lightsworn Maiden');
  assert.deepEqual(seen(room(board({ hand: [off(m)] }), board()), room(board({ graveyard: [off(m)] }), board())), [m.name]);
  assert.deepEqual(seen(room(board(), board()), room(board({ graveyard: [off(m)], deckCount: 29 }), board())), [m.name]);
  assert.deepEqual(seen(room(board({ m: [m] }), board()), room(board({ graveyard: [off(m)] }), board())), []);
});

test('as a Synchro Material, and for which monster', () => {
  const fleur = real('Fleur Synchron'), nitro = real('Nitro Synchron');
  const go = (c, materialFor) => seen(room(board({ m: [c] }), board()), room(board({ m: [E(), mon('S', { frameType: 'synchro', type: 'Synchro Monster', specialSummoned: true })], graveyard: [off(c, materialFor ? { usedAsMaterial: 'synchro', materialFor } : {})] }), board()));
  assert.deepEqual(go(fleur, { name: 'S' }), [fleur.name]);
  assert.deepEqual(go(fleur, null), []);
  assert.deepEqual([go(nitro, { name: 'Nitro Warrior' }).length, go(nitro, { name: 'Stardust Dragon' }).length], [1, 0]);
});

test('paid to activate a WATER monster\'s effect', () => {
  const m = real('Atlantean Marksman'), b = room(board({ hand: [off(m)] }), board());
  const go = (attribute) => seen(b, room(board({ graveyard: [off(m)] }), board(), { missedTiming: { ids: [m.id], at: 5, source: { name: 'X', type: 'Effect Monster', attribute } } }));
  assert.deepEqual([go('WATER').length, go('FIRE').length], [1, 0]);
});

test('Summoned: flipped, with a card beside it, by an effect, by Tributing', () => {
  const tsu = real('Tsukuyomi'), hand = off(tsu);
  assert.deepEqual(seen(room(board({ hand: [hand] }), board()), room(board({ m: [tsu] }), board())), [tsu.name]);
  assert.deepEqual(seen(room(board({ m: [{ ...tsu, set: true, defensePosition: true }] }), board()), room(board({ m: [tsu] }), board())), [tsu.name]);
  const king = real("King's Knight");
  const ks = (beside) => seen(room(board({ hand: [off(king)], m: [beside] }), board()), room(board({ m: [beside, king] }), board()));
  assert.deepEqual([ks(mon("Queen's Knight")).length, ks(mon('Other')).length], [1, 0]);
  const darius = real('Gladiator Beast Darius');
  const by = (summonedBy) => seen(room(board(), board()), room(board({ m: [{ ...darius, specialSummoned: true, summonedBy }] }), board()));
  assert.deepEqual([by({ name: 'Gladiator Beast Laquari', type: 'Effect Monster', race: 'Beast-Warrior' }).length, by({ name: 'Monster Reborn', type: 'Spell Card' }).length, by(undefined).length], [1, 0, 0]);
  const angel = real('Celestia, Lightsworn Angel');
  const tr = (name) => { const t = mon(name); return seen(room(board({ hand: [off(angel)], m: [t] }), board()), room(board({ m: [{ ...angel, tributes: [{ name }] }], graveyard: [off(t)] }), board())); };
  assert.deepEqual([tr('Lumina, Lightsworn Summoner').length, tr('Kuriboh').length], [1, 0]);
});

test('an effect marks what it Summons, sends and adds', () => {
  const source = mon('Gladiator Beast Laquari'), c = mon('Target');
  const self = { side: 'mine', zone: 'monsters', index: 1, id: source.id, card: source };
  const go = (step, picks, b) => applyStep({ mine: b, theirs: board(), step, picks, me: 'yugi', opponent: 'kaiba', position: 'attack', turn: 3, self });
  const s = go({ do: 'move', pick: { from: ['deck'] }, to: 'field' }, [{ zone: 'taken', side: 'mine', card: c }], board({ m: [source] })).mine.m1[2];
  assert.deepEqual([s.summonedBy.name, s.summonedFrom], [source.name, 'deck']);
  const g = go({ do: 'move', pick: { from: ['hand'] }, to: 'graveyard' }, [{ zone: 'hand', side: 'mine', index: 0, card: off(c) }], board({ m: [source], hand: [off(c)] })).mine.graveyard[0];
  assert.deepEqual([g.sentBy.name, g.sentBy.turn], [source.name, 3]);
  const h = go({ do: 'move', pick: { from: ['deck'] }, to: 'hand' }, [{ zone: 'taken', side: 'mine', card: c }], board({ m: [source] })).mine.hand[0];
  assert.deepEqual([h.addedFrom.zone, h.addedFrom.turn, h.addedFrom.by.name], ['deck', 3, source.name]);
});

test('other monsters Summoned: whose, how, and from where', () => {
  const lib = real('T.G. Hyper Librarian'), syn = mon('Stardust', { frameType: 'synchro', type: 'Synchro Monster', specialSummoned: true, ...K });
  assert.deepEqual(seen(room(board({ m: [lib] }), board()), room(board({ m: [lib] }), board({ m: [syn] })), 'kaiba'), [lib.name]);
  assert.deepEqual(seen(room(board({ m: [lib] }), board()), room(board({ m: [lib] }), board({ m: [mon('Plain', K)] })), 'kaiba'), []);
  const demise = real('Demise of the Land', { set: true, setTurn: 2 });
  const d = (m, setTurn = 2) => seen(room(board({ s: [{ ...demise, setTurn }] }), board({ hand: [off(m)] })), room(board({ s: [{ ...demise, setTurn }] }), board({ m: [m] })), 'kaiba');
  assert.deepEqual(d(mon('SS', { ...K, specialSummoned: true })), ['Demise of the Land (Set)']);
  assert.deepEqual(d(mon('NS', K)), []);
  assert.deepEqual(d(mon('SS', { ...K, specialSummoned: true }), 3), [], 'Set this turn');
  const shadow = real('Kagetokage');
  const ns = (level) => { const m = mon('N', { level }); return seen(room(board({ hand: [off(shadow), off(m)] }), board()), room(board({ hand: [off(shadow)], m: [m] }), board())); };
  assert.deepEqual([ns(4).length, ns(3).length], [1, 0]);
  const safe = real('Card of Safe Return'), back = mon('B', { specialSummoned: true });
  assert.deepEqual(seen(room(board({ s: [safe], graveyard: [off(back)] }), board()), room(board({ s: [safe], m: [back] }), board())), [safe.name]);
  assert.deepEqual(seen(room(board({ s: [safe], hand: [off(back)] }), board()), room(board({ s: [safe], m: [back] }), board())), []);
  const hole = real('Adhesion Trap Hole', { set: true, setTurn: 1 }), foe = mon('F', K);
  assert.deepEqual(seen(room(board({ s: [hole] }), board({ hand: [off(foe)] })), room(board({ s: [hole] }), board({ m: [foe] })), 'kaiba'), ['Adhesion Trap Hole (Set)']);
});

test('other monsters destroyed or sent away', () => {
  const zure = real('Michizure', { set: true, setTurn: 1 }), m = mon('Lost');
  assert.deepEqual(seen(room(board({ s: [zure], m: [m] }), board()), room(board({ s: [zure], graveyard: [off(m)] }), board()), 'kaiba'), ['Michizure (Set)']);
  assert.deepEqual(seen(room(board({ s: [zure], hand: [off(m)] }), board()), room(board({ s: [zure], graveyard: [off(m)] }), board())), [], 'from the hand');
  const barong = real('Fire King Avatar Barong'), king = mon('Fire King High Avatar Garunix');
  const fire = (card, more) => seen(room(board({ hand: [off(barong)], m: [card] }), board()), room(board({ hand: [off(barong)], graveyard: [off(card, more)] }), board()), 'kaiba');
  assert.deepEqual([fire(king, { destroyedTurn: 3 }).length, fire(king, {}).length, fire(mon('Other'), { destroyedTurn: 3 }).length], [1, 0, 0]);
});

test('attacks: declared, targeted, finished', () => {
  const circle = real("Magician's Circle", { set: true, setTurn: 1 });
  const declare = (race) => { const a = mon('A', { ...K, race }); const b = room(board({ s: [circle] }), board({ m: [a] }), { turnPlayer: 'kaiba', phase: 'battle' }); return seen(b, { ...b, duel: { ...b.duel, pendingAttack: attack(a, 1, null, null, 'kaiba') } }, 'kaiba'); };
  assert.deepEqual([declare('Spellcaster'), declare('Warrior')], [["Magician's Circle (Set)"], []]);
  const force = real('Radiant Mirror Force', { set: true, setTurn: 1 });
  const three = (k) => { const ms = Array.from({ length: k }, () => mon('A', K)); const b = room(board({ s: [force] }), board({ m: ms }), { turnPlayer: 'kaiba', phase: 'battle' }); return seen(b, { ...b, duel: { ...b.duel, pendingAttack: attack(ms[0], 1, null, null, 'kaiba') } }, 'kaiba').length; };
  assert.deepEqual([three(3), three(2)], [1, 0]);
  const utopia = real('Number 39: Utopia', { xyzMaterials: [] }), foe = mon('F', K);
  const hit = (mats) => { const u = { ...utopia, xyzMaterials: mats }; const b = room(board({ m: [u] }), board({ m: [foe] }), { turnPlayer: 'kaiba', phase: 'battle' }); return findTriggers(b, { ...b, duel: { ...b.duel, pendingAttack: attack(foe, 1, u, 1, 'kaiba') } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => /no material/.test(t.effect.momentText || '')).length; };
  assert.deepEqual([hit([]), hit([{ id: 'x' }])], [1, 0]);
  const downerd = real('Downerd Magician'), b = room(board({ m: [downerd] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: attack(downerd, 1, foe, 1, 'yugi') });
  assert.deepEqual(seen(b, { ...b, duel: { ...b.duel, pendingAttack: null } }), [downerd.name]);
  const rainbow = real('Rainbow Kuriboh'), g = room(board({ graveyard: [off(rainbow)] }), board({ m: [foe] }), { turnPlayer: 'kaiba', phase: 'battle' });
  assert.ok(seen(g, { ...g, duel: { ...g.duel, pendingAttack: attack(foe, 1, null, null, 'kaiba') } }, 'kaiba').includes(rainbow.name));
});

test('a changed battle position, and cards milled by another Lightsworn', () => {
  const clown = real('Crass Clown', { defensePosition: true });
  const b = room(board({ m: [clown] }), board());
  assert.deepEqual(seen(b, room(board({ m: [{ ...clown, defensePosition: false }] }), board())), [clown.name]);
  assert.deepEqual(seen(room(board({ m: [{ ...clown, defensePosition: false }] }), board()), b), []);
  const garoth = real('Garoth, Lightsworn Warrior'), x = off(mon('X'));
  const mill = (sentBy) => seen(room(board({ m: [garoth] }), board()), room(board({ m: [garoth], graveyard: [{ ...x, sentBy }], deckCount: 29 }), board()));
  assert.deepEqual([mill({ name: 'Lyla, Lightsworn Sorceress', type: 'Effect Monster', turn: 3 }).length, mill({ name: garoth.name, type: 'Effect Monster', turn: 3 }).length, mill(undefined).length], [1, 0, 0]);
});

test('conditions on the board are checked, not asked', () => {
  const w = (name) => parseActions(real(name)).effects.find((e) => e.whenText).whenText;
  const holds = (name, mine, theirs = board()) => momentHolds(w(name), { mine, theirs });
  assert.equal(holds('Elegant Egotist', board({ m: [mon('Harpie Lady')] })), true);
  assert.equal(holds('Elegant Egotist', board({ m: [mon('Other')] })), false);
  assert.equal(holds('Needle Ceiling', board({ m: [mon('1'), mon('2')] }), board({ m: [mon('3'), mon('4')] })), true);
  assert.equal(holds('Needle Ceiling', board({ m: [mon('1')] })), false);
  assert.equal(holds('Meteor of Destruction', board(), board({ lifePoints: 3000 })), false);
  assert.equal(momentHolds("when an opponent's monster declares an attack", { mine: board(), theirs: board() }), null);
});

test('a card without the moment stays quiet through a whole ordinary turn', () => {
  const cards = Object.keys(TEXTS).filter((name) => /Monster/.test(TEXTS[name].type)).slice(0, 5).map((name) => real(name, { summonedTurn: 1 }));
  let r = room(board({ m: cards }), board(), { phase: 'draw' });
  for (const phase of ['standby', 'main1', 'battle', 'main2', 'end']) {
    const next = { ...r, duel: { ...r.duel, phase } };
    assert.deepEqual(seen(r, next), [], phase);
    r = next;
  }
  assert.ok(knowsMoment({ whenText: 'if this card leaves the field' }));
  assert.ok(!knowsMoment({ whenText: 'when the moon is full' }));
});

test('leaving the field for the Extra Deck, where neither board shows the card', () => {
  const zero = real('Elemental HERO Absolute Zero');
  const b = room(board({ m: [zero], extraDeckCount: 14 }), board());
  const back = board({ extraDeckCount: 15 });
  for (const turnPlayer of ['yugi', 'kaiba']) {
    const was = { ...b, duel: { ...b.duel, turnPlayer } };
    assert.deepEqual(seen(was, room(back, board(), { turnPlayer })), [zero.name], `${turnPlayer}'s turn`);
  }
  const offer = findTriggers(b, room(back, board()), { me: 'yugi', board: 'hostBoard' })[0];
  assert.equal(offer.self.zone, 'deck');
  // Taken by the other player, then returned: still its owner's effect, and not the other player's.
  const taken = room(board({ extraDeckCount: 14 }), board({ m: [{ ...zero, controlTaken: { by: 'kaiba' } }] }));
  const after = room(back, board());
  assert.deepEqual(seen(taken, after), [zero.name]);
  assert.deepEqual(findTriggers(taken, after, { me: 'kaiba', board: 'guestBoard' }), []);
});

test('not the Extra Deck: still on the field, an Xyz Material, or the count unchanged', () => {
  const zero = real('Elemental HERO Absolute Zero');
  const b = room(board({ m: [zero], extraDeckCount: 14 }), board());
  assert.deepEqual(seen(b, room(board({ m: [null, zero], extraDeckCount: 15 }), board())), []);
  assert.deepEqual(seen(b, room(board({ m: [mon('Utopia', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [off(zero)] })], extraDeckCount: 15 }), board())), []);
  assert.deepEqual(seen(b, room(board({ extraDeckCount: 14 }), board())), []);
});
