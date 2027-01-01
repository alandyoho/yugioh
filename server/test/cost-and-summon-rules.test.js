// Costs told apart from effects, "must be Summoned this way", and what an effect needs (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { summonProblems } from '../shared/restrictions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const effects = (name, more) => parseActions(card(name, more)).effects;
const discard = (name) => effects(name).flatMap((e) => e.steps).find((s) => s.do === 'move' && s.to === 'graveyard' && s.pick.from.join() === 'hand');

test('a discard after the ";" is an effect, so the card counts as discarded by one', { skip }, () => {
  for (const name of ['Brron, Mad King of Dark World', 'The Gates of Dark World', 'Dragunity Knight - Gae Dearg', 'Fire Formation - Yoko', 'Evilswarm Bahamut', 'The Cheerful Coffin', 'Dark Smog', 'Graceful Charity', 'The Fabled Nozoochee', 'Transforming Sphere', 'Trance Archfiend', 'Dark World Lightning']) {
    const s = discard(name);
    assert.ok(s && !s.cost && s.discard, name);
  }
  // Still costs.
  for (const name of ['Cranium Fish', 'Special Hurricane', 'Double Attack']) assert.ok(discard(name).cost, name);
});

test('... and it can only be used with a card to discard', { skip }, () => {
  const e = effects('The Gates of Dark World').find((x) => x.boardNeeds);
  assert.ok(boardNeedsProblem(e, board({ hand: [card('Kuriboh')].filter((c) => c.race !== 'Fiend') }), board()));
  assert.equal(boardNeedsProblem(e, board({ hand: [card('Beiige, Vanguard of Dark World')] }), board()), null);
});

test('what comes before the ";" is paid as a cost', { skip }, () => {
  for (const name of ['Onomatopaira', 'The First Monarch', 'Laval Blaster', 'Lightsworn Barrier', 'Gadget Hauler', 'Armageddon Designator', 'Maniacal Servant', "Battlin' Boxing Spirits", 'Card Blocker', 'Fabled Raven', 'Hidden Armory', 'Single Purchase', 'Tricky Spell 4', 'NEX', 'Lady Assailant of Flames', 'Celestia, Lightsworn Angel', 'Charge of the Light Brigade', 'Battle Tuned', 'Card Rotator', 'Cyber Valley', 'Shutendoji', 'Rainbow Neos']) {
    assert.ok(effects(name).some((e) => e.steps[0].cost), name);
  }
  assert.deepEqual(effects('Wonder Wand').find((e) => e.steps.some((s) => s.do === 'draw')).steps.map((s) => !!s.cost), [true, true, false]);
});

const revive = (name, more) => summonProblems(card(name, more), { how: 'special', from: 'graveyard', boards: [board(), board()], duel: { turn: 3 }, username: 'yugi', by: 'Monster Reborn' });
const left = { left: { from: 'field', to: 'graveyard', turn: 2 } };
test('monsters Summoned only in their own way are never brought back', { skip }, () => {
  for (const name of ['Judgment Dragon', 'Dark Armed Dragon', 'Destiny HERO - Plasma', 'Arcana Force EX - The Light Ruler', 'Amulet Dragon', 'Stardust Dragon/Assault Mode', 'Montage Dragon']) {
    assert.ok(revive(name).length && revive(name, left).length, name);
  }
  assert.deepEqual(revive('Wulf, Lightsworn Beast'), []);
  // By their own way from the hand, they can.
  assert.deepEqual(summonProblems(card('Dark Armed Dragon'), { how: 'special', from: 'hand', boards: [board(), board()], duel: { turn: 3 }, username: 'yugi', own: true }), []);
});

test('"Must first be" monsters come back once they were Summoned properly', { skip }, () => {
  for (const name of ['Gem-Knight Seraphinite', 'Gladiator Beast Heraklinos', 'Dragonecro Nethersoul Dragon', 'Aqua Spirit']) {
    assert.ok(revive(name).length, name); assert.deepEqual(revive(name, left), [], name);
  }
});

const killed = (name, held) => {
  const c = card(name, { uid: 'd' }), at = board({ m1: row(c) }), side = held === 'mine' ? 'hostBoard' : 'guestBoard';
  const dead = { ...c, exists: false, destroyedTurn: 3, sentBy: { turn: 3, user: 'kaiba', name: 'Raigeki' }, left: { turn: 3, from: 'field', to: 'graveyard', faceUp: true, by: 'kaiba', side } };
  const was = held === 'mine' ? room(at) : room(board(), at), now = room(board({ graveyard: [dead] }), board(), { event: { by: 'kaiba', kind: 'effect', name: 'Raigeki' } });
  return [...findTriggers(was, now, { me: 'yugi', board: 'hostBoard' }), ...findMoments(was, now, { me: 'yugi', board: 'hostBoard' })].filter((t) => t.card.name === name).length;
};
test('"this card you control", "in your possession": not one your opponent had taken', { skip }, () => {
  for (const name of ['Madolche Magileine', 'Madolche Anjelly', 'Cyber Dragon Nova', 'Wattlemur', 'Fire King Avatar Garunix']) assert.deepEqual([killed(name, 'mine') > 0, killed(name, 'theirs')], [true, 0], name);
});

test('what must be there to use an effect', { skip }, () => {
  const need = (name, mine, theirs = board()) => effects(name).filter((e) => e.boardNeeds).map((e) => !!boardNeedsProblem(e, mine, theirs, card(name, { uid: 'self' })))[0];
  const beast = (uid) => card('Crystal Beast Ruby Carbuncle', { uid });
  assert.deepEqual([need('Crystal Beacon', board({ st: row(beast('a')) })), need('Crystal Beacon', board({ st: row(beast('a'), beast('b')) }))], [true, false]);
  assert.deepEqual([need('The Flute of Summoning Dragon', board()), need('The Flute of Summoning Dragon', board(), board({ m1: row(card('Lord of D.')) }))], [true, false]);
  assert.deepEqual([need('Red Screen', board()), need('Red Screen', board({ m1: row(card('Red Dragon Archfiend')) }))], [true, false]);
  assert.deepEqual([need('Number C103: Ragnafinity', board()), need('Number C103: Ragnafinity', board({ graveyard: [card('Number 103: Ragnazero')] }))], [true, false]);
  const koala = (...others) => need('Sea Koala', board({ m1: row(card('Sea Koala', { uid: 'self' }), ...others) }));
  assert.deepEqual([koala(), koala(card('Tree Otter', { uid: 't' }))], [true, false]);
  const roar = effects('Roar of the Earthbound Immortal')[0], foe = board({ m1: row(card('Kuriboh', { uid: 'f' })) }), at = { turn: 3, pendingAttack: { attackerUid: 'f' } };
  const with_ = (...m) => !!ownNeedsProblem(roar, board({ m1: row(...m) }), card('Roar of the Earthbound Immortal'), at, foe);
  assert.deepEqual([with_(), with_(card('Kuriboh', { uid: 'z' })), with_(card('Earthbound Immortal Aslla piscu', { uid: 'e' }))], [true, true, false]);
  const lord = effects('Destiny HERO - Doom Lord')[0];
  assert.deepEqual([false, true].map((d) => !!ownNeedsProblem(lord, board(), card('Destiny HERO - Doom Lord', { exists: true, defensePosition: d }), { turn: 3 }, board())), [false, true]);
});

test('limits on every copy, and effects that wait for something', { skip }, () => {
  for (const name of ['Chronomaly Crystal Skull', 'Revival Golem', 'Court of Justice', 'Temple of the Kings', 'Constellar Pollux']) assert.ok(effects(name).some((e) => e.limit && e.limit.hard), name);
  assert.equal(effects('Number 9: Dyson Sphere').filter((e) => e.trigger === 'attackTargeted').length, 1);
  const crusher = card('Genex Ally Crusher', { uid: 'c' });
  const offered = (attribute) => { const m = { ...card('Kuriboh', { uid: 'n', attribute }), summonedTurn: 3, arrived: 'x' };
    return findTriggers(room(board({ m1: row(crusher), hand: [m] })), room(board({ m1: row(crusher, m) })), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Genex Ally Crusher').length; };
  assert.deepEqual([offered(crusher.attribute), offered(crusher.attribute === 'FIRE' ? 'WATER' : 'FIRE')], [1, 0]);
});
