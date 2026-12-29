// The next thousand cards: the rules and conditions they added.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardNeedsProblem, ownNeedsProblem, withCount } from '../shared/card-actions.js';
import { stepProblems } from '../shared/step-shapes.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { battleNegator } from '../shared/triggers.js';
import { canBeTargeted } from '../shared/restrictions.js';
import { simpleAttackProblems, simpleDirect } from '../shared/simple-rules.js';
import { findSummonResponses } from '../shared/summon-responses.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => { const id = `n${nextId++}`; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'DARK', level: 4, atk, def, desc: '', exists: true, set: false, user: 'yugi', ...more }; };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const spell = (name) => ({ ...mon(name), type: 'Spell Card', race: 'Continuous', frameType: 'spell' });

test('every step of the new handlers is one the app knows', () => {
  for (const name of ['Destruction of Destiny', 'Digvorzhak, King of Heavy Industry', 'Storm', 'Gishki Zielgigas', 'Mythic Tree Dragon', 'Minefield Eruption']) {
    assert.ok(HANDLERS[name], name);
    for (const e of HANDLERS[name].effects) for (const s of e.steps) assert.deepEqual(stepProblems(s), [], name);
  }
});

test('Destruction of Destiny counts the Spells and Traps it sent', () => {
  const step = HANDLERS['Destruction of Destiny'].effects[0].steps[1];
  const sent = (...cards) => cards.map((card) => ({ card, side: 'mine', zone: 'graveyard' }));
  assert.equal(withCount(step, board(), sent(spell('A'), mon('B'), spell('C'))).amount, -2000);
  assert.equal(withCount(step, board(), sent(mon('B'))).amount + 0, 0);
});

test('Digvorzhak destroys up to as many cards as monsters it sent', () => {
  const step = HANDLERS['Digvorzhak, King of Heavy Industry'].effects[0].steps[2];
  const last = [mon('A'), spell('B'), mon('C')].map((card) => ({ card, side: 'theirs', zone: 'graveyard' }));
  assert.equal(withCount(step, board(), last).pick.n, 2);
});

test('Swift Birdman Joe needs a WIND monster among its Tributes', () => {
  const e = HANDLERS['Swift Birdman Joe'].effects[0];
  const joe = (attribute) => mon('Swift Birdman Joe', 2300, 1400, { tributes: [{ ...mon('T'), attribute }] });
  const why = (card) => ownNeedsProblem(e, board({ m: [card] }), card, { turn: 3 });
  assert.equal(why(joe('WIND')), null);
  assert.match(why(joe('FIRE')), /Tribute Summoned by Tributing/);
});

test('Aqua Armor Ninja needs another Ninja in the graveyard, not itself', () => {
  const e = HANDLERS['Aqua Armor Ninja'].effects[0], own = mon('Aqua Armor Ninja'), other = mon('Armed Ninja');
  assert.ok(boardNeedsProblem(e, board({ graveyard: [own] }), board(), own));
  assert.equal(boardNeedsProblem(e, board({ graveyard: [own, other] }), board(), own), null);
});

test('Princess Cologne and Noble Knight Drystan are shields against the other player only', () => {
  const cologne = mon('Princess Cologne'), pal = mon('Pal');
  const can = (card, m, byOwner = false) => canBeTargeted(card, { byOwner, board: board({ m }), other: board() });
  assert.deepEqual([can(cologne, [cologne]), can(cologne, [cologne, pal]), can(cologne, [cologne, pal], true)], [true, false, true]);
  const drystan = mon('Noble Knight Drystan', 1800), weak = mon('Page', 1000), knight = mon('Noble Knight Bedwyr', 1900);
  assert.deepEqual([can(weak, [weak, drystan]), can(weak, [weak, drystan, knight]), can(knight, [weak, drystan, knight])], [true, false, true]);
});

test('who may be attacked', () => {
  const a = mon('Attacker'), stops = (target, theirs, more = {}) => simpleAttackProblems(more.attacker || a, { mine: board({ m: [more.attacker || a] }), theirs, target, turn: 3 }).length > 0;
  const osh = mon('Oshaleon'), pal = mon('Pal');
  assert.deepEqual([stops(pal, board({ m: [osh, pal] })), stops(osh, board({ m: [osh, pal] })), stops(pal, board({ m: [{ ...osh, defensePosition: true }, pal] }))], [true, false, false]);
  const marsh = mon('Marshmallon'), glasses = spell('Marshmallon Glasses');
  assert.deepEqual([stops(pal, board({ m: [marsh, pal], s: [glasses] })), stops(marsh, board({ m: [marsh, pal], s: [glasses] })), stops(pal, board({ m: [pal], s: [glasses] }))], [true, false, false]);
  const kitty = mon('Catnipped Kitty', 0, 0, { race: 'Beast' }), beast = mon('Cat', 1, 1, { race: 'Beast' });
  assert.deepEqual([stops(kitty, board({ m: [kitty] })), stops(kitty, board({ m: [kitty, beast] }))], [false, true]);
  const dragon = mon('Galaxy Dragon'), wyrm = mon('Wyrm', 1, 1, { race: 'Dragon' });
  assert.deepEqual([stops(pal, board({ m: [pal] }), { attacker: dragon }), stops(wyrm, board({ m: [wyrm] }), { attacker: dragon })], [true, false]);
  const fresh = mon('Fresh', 1, 1, { summonedTurn: 3 }), mammoth = mon('Big-Tusked Mammoth');
  assert.deepEqual([stops(mammoth, board({ m: [mammoth] }), { attacker: fresh }), stops(mammoth, board({ m: [mammoth] }), { attacker: { ...fresh, summonedTurn: 1 } })], [true, false]);
});

test('attacking directly past monsters', () => {
  const direct = (card, own, foes) => !!simpleDirect(card, { own: board({ m: [card, ...own] }), other: board({ m: foes }) });
  const dew = mon('Dewdark of the Ice Barrier', 1200, 800, { level: 2 }), foe = mon('Foe', 2000);
  assert.deepEqual([direct(dew, [], [foe]), direct(dew, [mon('Big')], [foe])], [true, false]);
  const tutu = mon('Cyber Tutu', 1000);
  assert.deepEqual([direct(tutu, [], [foe]), direct(tutu, [], [foe, mon('Small', 500)])], [true, false]);
  const slayer = mon('Shadowslayer', 1400);
  assert.deepEqual([direct(slayer, [], [{ ...foe, defensePosition: true }]), direct(slayer, [], [foe])], [true, false]);
});

test('whose effects are negated when destroyed by battle', () => {
  const dead = mon('Dead'), plain = mon('Plain', 1, 1, { type: 'Normal Monster', frameType: 'normal' }), flip = mon('Flip', 1, 1, { type: 'Flip Effect Monster' });
  const fiend = mon('Ultimate Obedient Fiend'), saurus = mon('Element Saurus'), wolf = mon('Twin-Headed Wolf', 1500, 1000, { race: 'Fiend' });
  const by = (foe, own, d) => !!battleNegator(foe, board({ m: [foe, ...own] }), d, board());
  assert.deepEqual([by(fiend, [], dead), by(fiend, [], plain)], [true, false]);
  assert.deepEqual([by(saurus, [], dead), by(saurus, [mon('Rock', 1, 1, { attribute: 'EARTH' })], dead)], [false, true]);
  assert.deepEqual([by(wolf, [], flip), by(wolf, [mon('Imp', 1, 1, { race: 'Fiend' })], flip), by(wolf, [mon('Imp', 1, 1, { race: 'Fiend' })], dead)], [false, true, false]);
});
