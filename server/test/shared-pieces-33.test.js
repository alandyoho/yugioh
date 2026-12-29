// What the cards left open by the sixth hundred share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, boardNeedsProblem, applyStep, candidates, matchesFilter, ownNeedsProblem } from '../shared/card-actions.js';
import { controlCanSwitch } from '../shared/restrictions.js';
import { battleNegator } from '../shared/triggers.js';
import { fieldRuleProblems } from '../shared/field-rules.js';
import { lastingExtraNormal } from '../shared/lasting-rules.js';
import { isTuner } from '../shared/extra-summon.js';
import { applyTopRules } from '../shared/top-rules.js';
import { simpleLockProblems, simpleAttackProblems, simpleDirect } from '../shared/simple-rules.js';
import { currentStats } from '../shared/stats.js';
import { followUpEffect } from '../shared/activation-responses.js';
import { attackProblems } from '../shared/restrictions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import fs from 'node:fs';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => { const id = `m${nextId++}`; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'DARK', level: 4, atk, def, desc: '', exists: true, set: false, user: 'yugi', ...more }; };
const st = (name, more = {}) => { const id = `s${nextId++}`; return { id, uid: `u${id}`, name, type: 'Spell Card', race: 'Normal', desc: '', exists: true, set: false, user: 'yugi', ...more }; };
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const effects = (name, extra = {}) => parseActions(mon(name, 1000, 1000, { desc: 'x', ...extra })).effects;

test('control of an Element monster can switch unless a WATER monster is on the field', () => {
  const water = mon('Fish', 500, 500, { attribute: 'WATER' });
  for (const name of ['Element Magician', 'Element Soldier', 'Element Valkyrie']) {
    const e = mon(name), take = { do: 'move', to: 'field', control: true, pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1 } };
    const can = (mine, own) => candidates({ mine: board({ m: mine }), theirs: board({ m: [own] }), step: take }).length;
    assert.deepEqual([can([], e), can([water], e), can([{ ...water, set: true }], e), can([water], { ...e, negated: true })], [1, 0, 1, 1], name);
    assert.equal(controlCanSwitch(e, [board({ m: [e, water] }), board()]), false);
  }
});

test('Element Soldier negates what it destroys while an EARTH monster is on the field', () => {
  const s = mon('Element Soldier'), dead = mon('Tomato'), earth = mon('Rock', 1, 1, { attribute: 'EARTH' });
  assert.equal(battleNegator(s, board({ m: [s] }), dead, board()), null);
  assert.equal(battleNegator(s, board({ m: [s] }), dead, board({ m: [earth] })), s);
  assert.equal(battleNegator(s, board({ m: [s, earth] }), dead, board()), s);
});

test('Elemental Mistress Doriado has the other four Attributes too, face-up on the field only', () => {
  const d = mon('Elemental Mistress Doriado', 1200, 1400, { attribute: 'LIGHT' });
  const has = (c) => ['LIGHT', 'WIND', 'WATER', 'FIRE', 'EARTH', 'DARK'].filter((attribute) => matchesFilter(c, { attribute }));
  assert.deepEqual(has(d), ['LIGHT', 'WIND', 'WATER', 'FIRE', 'EARTH']);
  for (const c of [off(d), { ...d, set: true }, { ...d, negated: true }]) assert.deepEqual(has(c), ['LIGHT']);
});

test('Warlock of the Ice Barrier makes Spells be Set first, with another Ice Barrier monster', () => {
  const w = mon('Warlock of the Ice Barrier', 500, 1000, { desc: 'While you control another face-up "Ice Barrier" monster, both players must Set Spell Cards before activating them, and cannot activate them until their next turn after Setting them.' });
  const pot = off(st('Pot of Greed')), act = (m) => fieldRuleProblems(room(board({ m, hand: [pot] }), board()), 'yugi', { kind: 'activate', card: pot, from: 'hand' }).length;
  assert.deepEqual([act([w]), act([w, mon('Medium of the Ice Barrier')]), act([w, mon('Medium of the Ice Barrier', 1, 1, { set: true })])], [0, 1, 0]);
});

test('Nikitama gives 1 more Normal Summon, of a Spirit, the turn it arrives', () => {
  const desc = 'During the turn this card was Normal Summoned or flipped face-up, you can Normal Summon 1 Spirit monster in addition to your Normal Summon/Set.';
  const spirit = mon('Asura Priest', 1700, 1200, { type: 'Spirit Monster' }), other = mon('Celtic Guardian');
  const can = (more, card) => lastingExtraNormal(room(board({ m: [mon('Nikitama', 800, 1800, { desc, ...more })] }), board()), 'hostBoard', card);
  assert.deepEqual([can({ summonedTurn: 3 }, spirit), can({ flippedTurn: 3 }, spirit), can({ summonedTurn: 3 }, other), can({ summonedTurn: 1 }, spirit)], [true, true, false, false]);
});

test('Buten makes a small LIGHT Fairy a Tuner', () => {
  const [mark] = effects('Buten')[0].steps.slice(1), fairy = mon('Shining Angel', 1400, 800, { attribute: 'LIGHT', race: 'Fairy' });
  const mine = board({ m: [fairy, mon('Big', 1, 1, { attribute: 'LIGHT', race: 'Fairy', level: 5 })] }), picks = candidates({ mine, theirs: board(), step: mark });
  assert.equal(picks.length, 1);
  const now = applyStep({ mine, theirs: board(), step: mark, picks, me: 'yugi', opponent: 'kaiba', turn: 3 }).mine.m1[1], c = now.card || now;
  assert.deepEqual([isTuner(fairy), isTuner(c), isTuner(off(c))], [false, true, false]);
});

test('Jenis needs a card milled by a Lightsworn card this turn', () => {
  const [e] = effects('Jenis, Lightsworn Mender'), j = mon('Jenis, Lightsworn Mender');
  const why = (...graveyard) => !!ownNeedsProblem(e, board({ m: [j], graveyard }), j, { turn: 3 });
  const by = (name, turn) => off(mon('X', 1, 1, { sentBy: { name, turn } }));
  assert.deepEqual([why(), why(by('Lyla, Lightsworn Sorceress', 3)), why(by('Lyla, Lightsworn Sorceress', 2)), why(by('Card Trooper', 3))], [true, false, true, true]);
});

test('Sky Scourge Norleras is Summoned by banishing 1 LIGHT Fairy and 3 DARK Fiends', () => {
  const e = effects('Sky Scourge Norleras', { desc: 'This card cannot be Normal Summoned or Set. This card cannot be Special Summoned except by removing from play 1 LIGHT Fairy-Type monster and 3 DARK Fiend-Type monsters in your Graveyard.' }).find((x) => x.from.includes('hand'));
  const gy = [mon('A', 1, 1, { attribute: 'LIGHT', race: 'Fairy' }), ...['B', 'C', 'D'].map((n) => mon(n, 1, 1, { race: 'Fiend' })), mon('E', 1, 1, { race: 'Fairy' })].map(off);
  assert.deepEqual(e.steps.slice(0, 2).map((step) => [step.pick.n, candidates({ mine: board({ graveyard: gy }), theirs: board(), step }).length, step.cost]), [[1, 1, true], [3, 3, true]]);
});

test('Grave Protector sends what a battle destroyed to its owner\'s Deck', () => {
  const g = mon('Grave Protector', 0, 2000), a = mon('Celtic Guardian', 1400), b = mon('Kuriboh', 300, 200, { user: 'kaiba' });
  const attack = { by: 'yugi', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, attackerName: a.name, targetId: b.id, targetUid: b.uid, targetIndex: 1, status: 'declared' };
  const before = room(board({ m: [a, g] }), board({ m: [b] }), { phase: 'battle', pendingAttack: attack });
  const after = room(board({ m: [a, g] }), board({ graveyard: [off(b)] }), { phase: 'battle', pendingAttack: null, battled: { turn: 3, ids: [a.id, b.id] } });
  const r = applyTopRules(before, after);
  assert.deepEqual([r.guestBoard.graveyard.length, (r.guestBoard.returning || []).map((x) => [x.pile, x.card.name])], [0, [['mainDeck', 'Kuriboh']]]);
  const none = applyTopRules({ ...before, hostBoard: board({ m: [a] }) }, { ...after, hostBoard: board({ m: [a] }) });
  assert.equal(none.guestBoard.graveyard.length, 1);
});

test('no card has a handler in two batches (the older one would win unseen)', async () => {
  const dir = new URL('../shared/card-handlers/', import.meta.url), seen = new Map(), twice = [];
  const src = fs.readFileSync(new URL('index.js', dir), 'utf8');
  for (const [, , file] of src.matchAll(/^import (\w+) from '\.\/([^']+)'/gm)) for (const name of Object.keys((await import(new URL(file, dir))).default || {})) {
    if (seen.has(name)) twice.push(`${name}: ${seen.get(name)} and ${file}`); else seen.set(name, file);
  }
  assert.equal(Object.keys(HANDLERS).length, seen.size, 'every batch was looked at');
  assert.deepEqual(twice, []);
});

test('Spark Blaster is destroyed after its third use', () => {
  const mark = effects('Spark Blaster', { type: 'Spell Card', race: 'Equip' })[0].steps[1];
  let r = room(board({ m: [mon('Elemental HERO Sparkman')], s: [st('Spark Blaster')] }), board());
  const left = [];
  for (let i = 0; i < 3; i++) {
    const card = r.hostBoard.st[1].card || r.hostBoard.st[1];
    const x = applyStep({ mine: r.hostBoard, theirs: r.guestBoard, step: mark, picks: [], self: { card, id: card.id, side: 'mine', zone: 'spelltraps', index: 1 }, me: 'yugi', opponent: 'kaiba', turn: 3 });
    r = applyTopRules(r, { ...r, hostBoard: x.mine, guestBoard: x.theirs });
    left.push(r.hostBoard.graveyard.map((c) => c.name).join());
  }
  assert.deepEqual(left, ['', '', 'Spark Blaster']);
});

test('Double Dude leaves Tokens if it was destroyed since your last Standby Phase', () => {
  const e = effects('Destiny HERO - Double Dude').find((x) => x.trigger === 'phase'), d = mon('Destiny HERO - Double Dude');
  const why = (more, at = 'graveyard') => { const c = off({ ...d, ...more }); return !!ownNeedsProblem(e, board({ [at]: [c] }), c, { turn: 7 }); };
  assert.deepEqual([why({ destroyedTurn: 5 }), why({ destroyedTurn: 6 }), why({ killedBy: { turn: 6 } }), why({ destroyedTurn: 4 }), why({}), why({ destroyedTurn: 6 }, 'banishedZone')], [false, false, false, true, true, true]);
});

test('Boss Rush stops Normal Summons, and replaces a Boss destroyed this turn', () => {
  const rush = st('Boss Rush', { race: 'Continuous' }), r = room(board({ s: [rush] }), board());
  const why = (user, kind, card) => simpleLockProblems(r, user, { kind, card }).length;
  assert.deepEqual([why('yugi', 'normal', mon('A')), why('yugi', 'set', mon('A')), why('yugi', 'set', st('Trap', { type: 'Trap Card' })), why('kaiba', 'normal', mon('A'))], [1, 1, 0, 0]);
  const [e] = effects('Boss Rush', { type: 'Spell Card', race: 'Continuous' }), dead = (name, more) => off(mon(name, 1, 1, more));
  const no = (mine, theirs = []) => !!ownNeedsProblem(e, board({ graveyard: mine }), rush, { turn: 3 }, board({ graveyard: theirs }));
  assert.deepEqual([no([dead('B.E.S. Crystal Core', { destroyedTurn: 3 })]), no([], [dead('Big Core', { killedBy: { turn: 3 } })]), no([dead('Big Core', { destroyedTurn: 2 })]), no([dead('Big Core Token', { destroyedTurn: 3 })]), no([dead('Kuriboh', { destroyedTurn: 3 })])], [false, false, true, true, true]);
});

test('Max Warrior is Level 2 with half its original stats until its next Standby Phase', () => {
  const [e] = effects('Max Warrior', { atk: 1800, def: 800 }).filter((x) => x.trigger === 'battleKill');
  let mine = board({ m: [mon('Max Warrior', 1800, 800)] });
  const card = mine.m1[1];
  for (const step of e.steps) mine = applyStep({ mine, theirs: board(), step, picks: [], self: { card, id: card.id, side: 'mine', zone: 'monsters', index: 1 }, me: 'yugi', opponent: 'kaiba', turn: 3 }).mine;
  const at = (turn, turnPlayer, phase) => { const now = room(mine, board(), { turn, turnPlayer, phase }), r = applyTopRules(now, now), c = r.hostBoard.m1[1].card || r.hostBoard.m1[1], s = currentStats(r, 'hostBoard', 1); return [c.levelNow || c.level, s.atk, s.def]; };
  assert.deepEqual([at(3, 'yugi', 'main2'), at(4, 'kaiba', 'end'), at(5, 'yugi', 'draw'), at(5, 'yugi', 'standby')], [[2, 900, 400], [2, 900, 400], [2, 900, 400], [4, 1800, 800]]);
});

test('Ghostrick Museum: only Ghostricks attack, never face-down monsters, and who dealt damage is turned face-down', () => {
  const museum = st('Ghostrick Museum', { race: 'Field' }), a = mon('Celtic Guardian', 1400), g = mon('Ghostrick Jiangshi', 400), down = mon('Kuriboh', 300, 200, { set: true, defensePosition: true, user: 'kaiba' });
  const mine = board({ m: [a, g], s: [null, null, null, null, null, museum].map((x) => x || empty()) }), theirs = board({ m: [down] });
  const why = (who, target) => simpleAttackProblems(who, { mine, theirs, target, attackerIndex: 1, turn: 3 }).length;
  assert.deepEqual([why(a, null), why(g, null), why(g, down), why(g, { ...down, set: false })], [1, 0, 1, 0]);
  assert.equal(simpleDirect(g, { own: mine, other: theirs }), true);
  const attack = { by: 'yugi', attackerId: g.id, attackerUid: g.uid, attackerIndex: 2, attackerName: g.name, targetId: null, status: 'declared' };
  const before = room(mine, board(), { phase: 'battle', pendingAttack: attack });
  const flipped = (lp) => { const r = applyTopRules(before, room(mine, board({ lifePoints: lp }), { phase: 'battle', pendingAttack: null })), c = r.hostBoard.m1[2].card || r.hostBoard.m1[2]; return [!!c.set, !!c.defensePosition]; };
  assert.deepEqual([flipped(7600), flipped(8000)], [[true, true], [false, false]]);
});

test('Heroic Champion - Kusanagi gains 500 ATK after it negates a Trap', () => {
  const k = mon('Heroic Champion - Kusanagi', 2500);
  const e = followUpEffect({ user: 'yugi', id: k.id, name: k.name, at: 1 }, k);
  const r = applyStep({ mine: board({ m: [k] }), theirs: board(), step: e.steps[0], picks: [], self: { card: k, id: k.id, side: 'mine', zone: 'monsters', index: 1 }, me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.equal(currentStats(room(r.mine, board()), 'hostBoard', 1).atk, 3000);
});

test('Vampire Takeover needs an empty Field Zone and only Zombies', () => {
  const [e] = effects('Vampire Takeover', { type: 'Trap Card', race: 'Normal' }), z = mon('Vampire Lady', 1550, 1550, { race: 'Zombie' });
  const why = (m, field) => !!boardNeedsProblem(e, board({ m, s: Array.from({ length: 6 }, (_, i) => (i === 5 && field) || empty()) }), board(), null);
  assert.deepEqual([why([z]), why([]), why([z, mon('Elf')]), why([z, mon('Elf', 1, 1, { set: true })]), why([z], st('Umi', { race: 'Field' }))], [false, true, true, false, true]);
  const kingdom = off(st('Vampire Kingdom', { race: 'Field' }));
  assert.equal(candidates({ mine: board(), theirs: board(), step: e.steps[0], mainDeck: [kingdom, off(st('Umi', { race: 'Field' }))] }).length, 1);
});

test("Meklord Emperor Wisel stops your other monsters attacking", () => {
  const w = mon('Meklord Emperor Wisel', 2500, 2500, { desc: 'Other monsters you control cannot declare an attack.' }), a = mon('Celtic Guardian', 1400);
  const why = (i, c) => attackProblems({ attacker: c, attackerIndex: i, target: null, mine: board({ m: [w, a] }), theirs: board(), turn: 3 }).some((x) => /Wisel stops/.test(x));
  assert.deepEqual([why(2, a), why(1, w)], [true, false]);
});
