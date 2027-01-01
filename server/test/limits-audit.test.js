// "Once per turn" limits the audit of 1 January 2027 found shared, missing or wrongly applied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, usedAlready, limitKey } from '../shared/card-actions.js';
import { topLockProblems } from '../shared/top-rules.js';
import { responseUsed } from '../shared/summon-responses.js';
import { ACTIVATION_RESPONSES } from '../shared/activation-responses.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => ({ ...library.find((c) => c.name === name), ...more });
const effects = (name) => parseActions(card(name)).effects;
const key = (name, e) => limitKey(card(name), e, { zone: 'monsters', index: 0 });

test('two different effects of one card never share a limit', { skip }, () => {
  for (const name of ['Seven Swords Warrior', 'Brotherhood of the Fire Fist - Gorilla', 'Destiny End Dragoon', 'Raiden, Hand of the Lightsworn', 'Power Tool Mecha Dragon', 'Ghostrick Skeleton', 'Number C9: Chaos Dyson Sphere', 'Noble Arms - Arfeudutyr', 'Junk Defender']) {
    const keys = effects(name).map((e) => key(name, e)).filter(Boolean);
    assert.equal(new Set(keys).size, keys.length, `${name}: ${keys}`);
  }
});

test('using one of them leaves the other', { skip }, () => {
  const [a, b] = effects('Raiden, Hand of the Lightsworn'), c = card('Raiden, Hand of the Lightsworn', { exists: true, uid: 'r' }), self = { zone: 'monsters', index: 0 };
  const duel = { turn: 3, used: [{ by: 'yugi', turn: 3, uid: 'r', key: limitKey(c, a, self) }] };
  assert.ok(usedAlready(duel, 'yugi', c, a, self));
  assert.ok(!usedAlready(duel, 'yugi', c, b, self));
});

test('a choice of effects is still one use', { skip }, () => {
  for (const name of ['Number 46: Dragluon', 'Gagaga Cowboy', 'Spellbook of Fate']) assert.equal(new Set(effects(name).map((e) => key(name, e))).size, 1, name);
});

test('"only activate 1 per turn" is for activating the card, not for its effect once it is gone', { skip }, () => {
  for (const name of ['Artifact Sanctum', 'Special Schedule']) {
    const [play, later] = effects(name);
    assert.equal(play.limit.shared, 'activate', name);
    assert.equal(later.limit, undefined, name);
  }
});

test('effects without a limit of their own have none', { skip }, () => {
  assert.equal(effects('Kuriphoton').find((e) => e.from.includes('hand')).limit, undefined);
  assert.ok(effects('Kuriphoton').find((e) => e.from.includes('graveyard')).limit.hard);
  assert.equal(effects('Mecha Phantom Beast O-Lion').find((e) => e.steps[0].to === 'banished').limit, undefined);
});

test('limits that were missing', { skip }, () => {
  for (const name of ['Gambler of Legend', 'Noble Knight Medraut', 'Thunder End Dragon', 'Jurrac Dino']) assert.equal(effects(name)[0].limit.per, 'turn', name);
  assert.equal(effects('Gambler of Legend').length, 1);
  assert.ok(effects('Gimmick Puppet Des Troy')[0].whileUp);
  assert.equal(effects('T.G. Wonder Magician')[0].how, 'synchro');
});

test('the material line is not part of the first effect', { skip }, () => {
  assert.match(effects('Thunder End Dragon')[0].text, /^Once per turn/);
  assert.match(effects('T.G. Wonder Magician')[0].text, /^(?:If|When) this card is Synchro Summoned/);
});

const room = (more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: { m1: [], st: [], hand: [], graveyard: [], ...more }, opponentBoard: { m1: [], st: [], hand: [], graveyard: [] }, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1' } });

test('"You can only control 1" holds for Spells and Traps', { skip }, () => {
  const name = 'Noble Arms - Arfeudutyr', r = room({ st: [card(name, { exists: true, uid: 'a' })] });
  const said = (c, kind) => topLockProblems(r, 'yugi', { kind, card: c }).filter((x) => /only control 1/.test(x)).length;
  assert.equal(said(card(name), 'activate'), 1);
  assert.equal(said(card(name, { exists: true, set: true, uid: 'b' }), 'activate'), 1, 'flipping a Set one');
  assert.equal(said(card(name, { exists: true, uid: 'a' }), 'activate'), 0, 'its own effect');
  assert.equal(topLockProblems(room(), 'yugi', { kind: 'activate', card: card(name) }).filter((x) => /only control 1/.test(x)).length, 0);
});

test('Phonon Pulse Dragon is Special Summoned once per turn', { skip }, () => {
  const c = card('Phonon Pulse Dragon'), r = room();
  const said = () => topLockProblems(r, 'yugi', { kind: 'special', card: c }).filter((x) => /once per turn/.test(x)).length;
  assert.equal(said(), 0);
  r.duel.did = { turn: 3, yugi: { specials: [{ name: c.name }] } };
  assert.equal(said(), 1);
  r.duel.did.turn = 2;
  assert.equal(said(), 0);
});

test("Artifact Durendal's two effects are one choice", { skip }, () => {
  const c = card('Artifact Durendal', { exists: true, uid: 'd' }), e = effects(c.name)[0], self = { zone: 'monsters', index: 0 }, entry = ACTIVATION_RESPONSES[c.name];
  assert.ok(usedAlready({ turn: 3, used: [{ by: 'yugi', turn: 3, uid: 'd', key: `xyzResponse:${c.id}` }] }, 'yugi', c, e, self));
  assert.ok(responseUsed({ turn: 3, used: [{ by: 'yugi', turn: 3, uid: 'd', key: limitKey(c, e, self) }] }, entry, c, { by: 'kaiba' }));
  assert.ok(!usedAlready({ turn: 3, used: [] }, 'yugi', c, e, self));
});

test('Crystal Tree places no more monsters than there are free zones, and loses none', { skip }, async () => {
  const { runEffect } = await import('../scripts/bot-brain.js');
  const tree = card('Crystal Tree', { exists: true, uid: 't', counters: 4, user: 'yugi' });
  const filler = (i) => ({ ...card('Wave-Motion Cannon'), exists: true, uid: `w${i}`, user: 'yugi' });
  const board = (st) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], m1: Array.from({ length: 7 }, () => ({ exists: false })), st });
  const st = Array.from({ length: 7 }, () => ({ exists: false })); st[1] = tree; st[2] = filler(2); st[3] = filler(3); st[4] = filler(4);
  const beasts = ['Crystal Beast Cobalt Eagle', 'Crystal Beast Ruby Carbuncle', 'Crystal Beast Topaz Tiger', 'Crystal Beast Sapphire Pegasus'].map((n, i) => card(n, { uid: `b${i}`, user: 'yugi' }));
  const deck = { mainDeck: [...beasts], extraDeck: [] };
  const io = { turnPlayer: 'yugi', take: async (pile, c) => deck[pile].splice(deck[pile].findIndex((x) => x.uid === c.uid), 1)[0], put: async (pile, c) => { deck[pile].push(c); }, draw: async () => null };
  const out = await runEffect({ card: tree, effect: effects('Crystal Tree').find((e) => e.steps[1]), mine: board(st), theirs: board(st.map(() => ({ exists: false }))), self: { side: 'mine', zone: 'spelltraps', index: 1, id: tree.id, uid: 't', card: tree }, me: 'yugi', opponent: 'kaiba', io, decks: deck, turn: 3 });
  const placed = out.mine.st.filter((c) => c.crystal).length;
  assert.equal(placed, 2);
  assert.equal(placed + deck.mainDeck.length, 4);
});
