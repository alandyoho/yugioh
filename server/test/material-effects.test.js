// Effects of cards used as Synchro Material, and effects Xyz Monsters gain from a material (batch39).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runEffect } from '../scripts/bot-brain.js';
import { materialNeedsProblem, matchesFilter, parseActions } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { tributeBlock } from '../shared/restrictions.js';
import { boardNeedsProblem } from '../shared/card-actions.js';
import { shieldFor } from '../shared/shields.js';
import { triggerProblems } from '../shared/step-shapes.js';
import { currentStats } from '../shared/stats.js';
import { HANDLERS } from '../shared/card-handlers/index.js';

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 8000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (duel, hostBoard, guestBoard = board()) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1, ...duel } });
const at = (b, i) => b.m1[i].card || b.m1[i];
// Its ATK as shown: the printed one with what it gained.
const atk = (r, side, i) => currentStats(room({}, r.mine, r.theirs), side === 'mine' ? 'hostBoard' : 'guestBoard', i).atk;
const io = { turnPlayer: 'yugi', draw: async () => mon('Drawn', { exists: false }), put: async () => {}, take: async () => null };
const play = (card, effect, mine, theirs, self) => runEffect({ card, effect, mine, theirs, self: { card, side: 'mine', id: card.id, ...self }, me: 'yugi', opponent: 'joey', io, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
const synchro = (used, more = {}) => mon('Made', { type: 'Synchro Monster', frameType: 'synchro', race: 'Dragon', atk: 2000, specialSummoned: true, materialsUsed: [{ id: 1, name: used, atk: 0 }], ...more });

const LIBRARY = new URL('../data/card-library/cards.json', import.meta.url);
const library = fs.existsSync(LIBRARY) && (() => { const l = JSON.parse(fs.readFileSync(LIBRARY, 'utf8')); return Array.isArray(l) ? l : l.cards || Object.values(l); })();
const real = (name, more = {}) => { const c = library.find((x) => x.name === name); return mon(name, { type: c.type, frameType: c.frameType, race: c.race, attribute: c.attribute, atk: c.atk, desc: c.desc, ...more }); };

test('Synchro Material effects are offered for the right Type of Synchro Monster only', { skip: !library && 'no card library here' }, () => {
  const offered = (name, race) => {
    const c = real(name), made = synchro(name, { race });
    const before = room({}, board({ m: [c, mon('Other')] }));
    const after = room({}, board({ m: [made], graveyard: [{ ...c, exists: false, usedAsMaterial: 'synchro', materialFor: { name: 'Made', attribute: 'LIGHT', race } }] }));
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).length;
  };
  assert.deepEqual([offered('Hyper Synchron', 'Dragon'), offered('Hyper Synchron', 'Machine')], [1, 0]);
  assert.deepEqual([offered('Mine Mole', 'Beast'), offered('Mine Mole', 'Dragon')], [1, 0]);
  assert.deepEqual(['Flare Resonator', 'Bri Synchron', 'Counselor Lily', 'Darksea Rescue'].map((x) => offered(x, 'Fiend')), [1, 1, 1, 1]);
});

test('they change the monster made with them, not another Synchro Monster', async () => {
  const run = async (name) => {
    const card = mon(name, { exists: false });
    const r = await play(card, HANDLERS[name].effects[0], board({ m: [synchro('Something Else', { atk: 3000 }), synchro(name)], graveyard: [card] }), board(), { zone: 'graveyard', index: 0 });
    return [atk(r, 'mine', 1), atk(r, 'mine', 2), !!at(r.mine, 1).negated, !!at(r.mine, 2).negated, r.mine.lifePoints];
  };
  assert.deepEqual(await run('Flare Resonator'), [3000, 2300, false, false, 8000]);
  assert.deepEqual(await run('Hyper Synchron'), [3000, 2800, false, false, 8000]);
  assert.deepEqual(await run('Bri Synchron'), [3000, 2600, false, true, 8000]);
  assert.deepEqual(await run('Counselor Lily'), [3000, 3000, false, false, 7500]);
  assert.equal(matchesFilter(synchro('A'), { madeWith: 'B' }), false);
});

test('Number C9: 800 damage for each material detached, only with Number 9 under it', { skip: !library && 'no card library here' }, async () => {
  const card = real('Number C9: Chaos Dyson Sphere', { xyzMaterials: [mon('Number 9: Dyson Sphere'), mon('A'), mon('B')] });
  const effect = parseActions(card).effects.find((e) => e.steps.some((s) => s.anyNumber));
  const r = await play(card, effect, board({ m: [card] }), board(), { zone: 'monsters', index: 1 });
  assert.deepEqual([r.theirs.lifePoints, r.mine.graveyard.length, at(r.mine, 1).xyzMaterials.length], [5600, 3, 0]);
  assert.equal(materialNeedsProblem(effect, card), null);
  assert.match(materialNeedsProblem(effect, { ...card, xyzMaterials: [mon('A')] }), /Number 9/);
});

test("Number C92 negates your opponent's face-up cards, not yours", async () => {
  const card = mon('Number C92: Heart-eartH Chaos Dragon', { xyzMaterials: [mon('Number 92: Heart-eartH Dragon')] });
  const r = await play(card, HANDLERS[card.name].effects[0], board({ m: [card, mon('Mine')] }), board({ m: [mon('Foe', { user: 'joey' })], s: [mon('Field', { type: 'Spell Card', user: 'joey' })] }), { zone: 'monsters', index: 1 });
  assert.deepEqual([!!at(r.mine, 2).negated, !!at(r.theirs, 1).negated, !!(r.theirs.st[1].card || r.theirs.st[1]).negated], [false, true, true]);
});

test('Number C96 takes the ATK its opponent had, after making it 0', async () => {
  const card = mon('Number C96: Dark Storm', { atk: 1000, xyzMaterials: [mon('Number 96: Dark Mist')] });
  const foe = mon('Foe', { atk: 2500, user: 'joey' });
  for (const effect of HANDLERS[card.name].effects) {
    const r = await runEffect({ card, effect, mine: board({ m: [card] }), theirs: board({ m: [foe] }), self: { card, side: 'mine', zone: 'monsters', index: 1, id: card.id, battled: { side: 'theirs', zone: 'monsters', index: 1, id: foe.id, uid: foe.uid, card: foe } }, me: 'yugi', opponent: 'joey', io, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
    assert.deepEqual([atk(r, 'theirs', 1), atk(r, 'mine', 1)], [0, 3500]);
  }
});

test("Number C73 can't be destroyed by card effects only while Number 73 is under it", () => {
  const c = (mats) => shieldFor(mon('Number C73: Abyss Supra Splash', { xyzMaterials: mats }), { cause: 'effect', zone: 'monsters', own: board(), other: board(), turn: 3, by: mon('Dark Hole', { type: 'Spell Card' }) });
  assert.ok(c([mon('Number 73: Abyss Splash')]));
  assert.equal(c([mon('A')]), null);
});

test('a material condition with an unknown filter is refused', { skip: !library && 'no card library here' }, () => {
  assert.equal(triggerProblems({ materialNeeds: { filter: { name: 'X' } } }).length, 1);
  assert.deepEqual(Object.entries(HANDLERS).flatMap(([name, h]) => (h.effects || []).flatMap((e) => triggerProblems(e).map((p) => `${name}: ${p}`))), []);
  // The reader's own conditions name the material: another monster under it isn't enough.
  const loose = library.flatMap((c) => parseActions(c).effects.filter((e) => e.materialNeeds && Object.keys(e.materialNeeds.filter).length && !materialNeedsProblem(e, { xyzMaterials: [mon('Kuriboh', { type: 'Normal Monster', frameType: 'normal', race: 'Fish', attribute: 'WIND' })] })).map(() => c.name));
  assert.deepEqual(loose, []);
  // Number C107's 3 attacks need Number 107 under it.
  const card = real('Number C107: Neo Galaxy-Eyes Tachyon Dragon');
  const effect = parseActions(card).effects.find((e) => e.materialNeeds);
  assert.match(String(materialNeedsProblem(effect, { ...card, xyzMaterials: [mon('A')] })), /Number 107/);
  assert.equal(materialNeedsProblem(effect, { ...card, xyzMaterials: [mon('Number 107: Galaxy-Eyes Tachyon Dragon')] }), null);
});

test('Tributes: the Attribute a monster asks for', () => {
  const fish = mon('Fish', { attribute: 'WATER' }), imp = mon('Imp', { attribute: 'DARK' });
  assert.equal(tributeBlock(fish, 'summon', { name: 'Jawsman' }), null);
  assert.match(tributeBlock(imp, 'summon', { name: 'Jawsman' }), /WATER/);
  assert.equal(tributeBlock(imp, 'summon', { name: 'Lich Lord, King of the Underworld' }), null);
  assert.equal(tributeBlock(imp, 'effect', { name: 'Jawsman' }), null);
  assert.equal(tributeBlock(imp, 'summon', null), null);
});

test('Hardened Armed Dragon protects the Level 7 or higher monster it was Tributed for', () => {
  const by = mon('Dark Hole', { type: 'Spell Card' }), x = (cause) => ({ cause, zone: 'monsters', own: board(), other: board(), turn: 3, by });
  const big = (o) => mon('Big', { level: 8, tributeSummoned: true, tributes: [{ name: 'Hardened Armed Dragon', race: 'Dragon', atk: 1000 }], ...o });
  assert.ok(shieldFor(big(), x('effect')));
  assert.equal(shieldFor(big(), x('battle')), null);
  assert.equal(shieldFor(big({ level: 6 }), x('effect')), null);
  assert.equal(shieldFor(big({ tributes: [{ name: 'Other' }] }), x('effect')), null);
});

test('Thorn of Malice: the monster its host battles survives, no one else', () => {
  const host = mon('Host', { user: 'joey' }), foe = mon('Foe');
  const thorn = mon('Thorn of Malice', { type: 'Spell Card', race: 'Equip', user: 'joey', equippedTo: { board: 'guestBoard', index: 1, id: host.id, uid: host.uid } });
  const x = (more) => ({ cause: 'battle', zone: 'monsters', own: board({ m: [foe] }), other: board({ m: [host], s: [thorn] }), turn: 3, by: host, foe: host, ...more });
  assert.equal((shieldFor(foe, x()) || {}).by, 'Thorn of Malice');
  assert.equal(shieldFor(foe, x({ foe: mon('Another', { user: 'joey' }) })), null);
  assert.equal(shieldFor(foe, x({ cause: 'effect' })), null);
});

test('Strong Wind Dragon, Ganashia and Chain Dog', { skip: !library && 'no card library here' }, async () => {
  const wind = real('Strong Wind Dragon', { tributeSummoned: true, tributes: [{ name: 'A', race: 'Dragon', atk: 1900 }, { name: 'B', race: 'Fiend', atk: 3000 }] });
  const e = parseActions(wind).effects.find((x) => x.whenText);
  const r = await play(wind, e, board({ m: [wind] }), board(), { zone: 'monsters', index: 1 });
  assert.equal(atk(r, 'mine', 1), wind.atk + 950);
  const offered = (race) => findTriggers(room({}, board({ hand: [{ ...wind, exists: false }] })), room({ normalSummon: { by: 'yugi', turn: 3 } }, board({ m: [{ ...wind, summonedTurn: 3, tributes: [{ name: 'A', race, atk: 1900 }] }] })), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === wind.name).length;
  assert.deepEqual([offered('Dragon'), offered('Fiend')], [1, 0]);
  const gana = real('The Fabled Ganashia', { exists: false });
  const g = await play(gana, parseActions(gana).effects[0], board({ graveyard: [gana] }), board(), { zone: 'graveyard', index: 0 });
  assert.equal(atk(g, 'mine', 1), gana.atk + 200);
  assert.ok(at(g.mine, 1).banishWhenLeaves);
  const dog = real('Chain Dog', { exists: false }), need = (k) => boardNeedsProblem(parseActions(dog).effects[0], board({ m: Array.from({ length: k }, () => mon('Beast', { race: 'Beast' })), graveyard: [dog] }), board());
  assert.deepEqual([1, 2, 3].map((k) => !need(k)), [false, true, false]);
});
