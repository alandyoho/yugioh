// The next thousand cards: the rules and conditions they added.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardNeedsProblem, ownNeedsProblem, withCount, applyStep, describeStep } from '../shared/card-actions.js';
import { stepProblems } from '../shared/step-shapes.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { battleNegator, findTriggers } from '../shared/triggers.js';
import { canBeTargeted, applyRestrictions } from '../shared/restrictions.js';
import { simpleAttackProblems, simpleDirect, handLimit } from '../shared/simple-rules.js';
import { findResponses } from '../shared/attack-responses.js';
import { applyCounterRule } from '../shared/counters.js';
import { currentStats } from '../shared/stats.js';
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

test('Amazoness Heirloom answers an attack by the monster it is equipped to, if the target is still there', () => {
  const paladin = mon('Amazoness Paladin', 1700), other = { ...paladin, uid: 'second copy' }, foe = mon('Wall', 0, 3000, { user: 'kaiba' });
  const heirloom = { ...spell('Amazoness Heirloom'), race: 'Equip', desc: 'After damage calculation, if the equipped monster attacks a monster: Destroy the attacked monster.', equippedTo: { board: 'hostBoard', index: 1, id: paladin.id, uid: paladin.uid } };
  const found = (attacker, after = board({ m: [foe] })) => {
    const mine = board({ m: [paladin, other], s: [heirloom] });
    const attack = { by: 'yugi', attackerId: attacker.id, attackerUid: attacker.uid, targetId: foe.id, targetUid: foe.uid, attackerIndex: 1, targetIndex: 1 };
    const room = (guestBoard, duel) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard, duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi', ...duel } });
    return findTriggers(room(board({ m: [foe] }), { pendingAttack: attack }), room(after, { pendingAttack: null }), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'equippedBattled').length;
  };
  assert.deepEqual([found(paladin), found(other), found(paladin, board({ graveyard: [foe] }))], [1, 0, 0]);
});

test("Kasha's ATK is 1000 for each face-up Zombie it shuffled away", () => {
  const kasha = mon('Kasha', -1, 1000), zombie = (more) => ({ card: mon('Zombie', 1, 1, { race: 'Zombie', ...more }), side: 'mine', zone: 'monsters' });
  const step = withCount(HANDLERS.Kasha.effects[0].steps[1], board({ m: [kasha] }), [zombie(), zombie({ set: true }), zombie(), { card: mon('Knight'), side: 'theirs', zone: 'monsters' }]);
  const r = applyStep({ mine: board({ m: [kasha] }), theirs: board(), step, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3, self: { card: kasha, id: kasha.id, side: 'mine', zone: 'monsters', index: 1 } });
  assert.equal(currentStats({ hostBoard: r.mine, guestBoard: r.theirs }, 'hostBoard', 1).atk, 2000);
});

test('no card is called "undefined" in a prompt', () => {
  assert.match(describeStep({ do: 'counter', n: 1, pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 } }), /1 monster/);
  assert.match(describeStep({ do: 'move', to: 'hand', pick: { from: ['deck'], side: 'mine', filter: { names: ['Gather Your Mind'] }, n: 1 } }), /"Gather Your Mind" card/);
});

test('Eisbahn turns the Summoned monster, and only that one', () => {
  const e = HANDLERS.Eisbahn.effects[0], ice = { ...spell('Eisbahn'), type: 'Trap Card', frameType: 'trap', user: 'a', desc: 'If a non-WATER monster(s) is Normal or Special Summoned while you control a WATER monster: Change that Summoned monster to Defense Position.' }, fish = mon('Fish', 1000, 1000, { attribute: 'WATER' }), old = mon('Old'), fresh = mon('New');
  const state = (theirs) => ({ host: 'a', opponent: 'b', hostBoard: board({ m: [fish], s: [ice] }), guestBoard: board({ m: theirs }), duel: { turn: 3, turnPlayer: 'b', phase: 'main1' } });
  const found = findTriggers(state([old]), state([old, fresh]), { board: 'hostBoard', me: 'a' }).filter((t) => t.card.name === 'Eisbahn');
  assert.equal(found.length, 1);
  assert.equal(found[0].self.battled.id, fresh.id);
  assert.equal(e.steps[0].pick.battled, true);
});

test('Gentlemander, Watthopper and Freya: who can be attacked', () => {
  const a = mon('Attacker'), stops = (target, m) => simpleAttackProblems(a, { mine: board({ m: [a] }), theirs: board({ m }), target, turn: 3 }).length > 0;
  const gent = mon('Gentlemander'), pal = mon('Pal');
  assert.deepEqual([stops(pal, [gent, pal]), stops(gent, [gent, pal])], [true, false]);
  const hopper = mon('Watthopper'), watt = mon('Wattpheasant');
  assert.deepEqual([stops(watt, [hopper, watt]), stops(hopper, [hopper, watt]), stops(pal, [hopper, pal])], [true, false, false]);
  assert.equal(canBeTargeted(watt, { byOwner: false, board: board({ m: [hopper, watt] }), other: board() }), false);
  const freya = mon('Freya, Spirit of Victory', 100, 100, { race: 'Fairy' }), fairy = mon('Fairy', 1, 1, { race: 'Fairy' });
  assert.deepEqual([stops(freya, [freya]), stops(freya, [freya, fairy])], [false, true]);
});

test('switching ATK and DEF', () => {
  const m = mon('Uneven', 1800, 300), at = board({ m: [m] });
  const swap = (name) => { const step = HANDLERS[name].effects[0].steps[0]; const out = applyStep({ mine: at, theirs: board(), step, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: m }], me: 'a', opponent: 'b', turn: 3, self: { zone: 'monsters', index: 1, id: m.id, card: m } }); return currentStats({ hostBoard: out.mine, guestBoard: board(), duel: { turn: 3 } }, 'hostBoard', 1); };
  for (const name of ['Inverse Universe', 'Blackwing - Ghibli the Searing Wind']) { const s = swap(name); assert.deepEqual([s.atk, s.def], [300, 1800], name); }
});

test("at most half of the chosen monster's Level", () => {
  const step = HANDLERS['Over Destiny'].effects[0].steps[1];
  const max = (level) => { const f = withCount(step, board(), [{ card: { ...mon('Chosen'), level }, side: 'mine', zone: 'graveyard' }]).pick.filter; return f.levelMax; };
  assert.deepEqual([max(8), max(5), max(1)], [4, 2, -1]);
});

test('Piranha Army doubles a direct attack only', () => {
  const army = mon('Piranha Army', 800, 200, { desc: "The Battle Damage this card inflicts by attacking your opponent's Life Points directly is doubled." }), weak = mon('Weak', 100, 100);
  assert.equal(applyRestrictions({ damageToDefender: 800, notes: [] }, army, null, { attackerBoard: board({ m: [army] }), defenderBoard: board(), turn: 3 }).damageToDefender, 1600);
  assert.equal(applyRestrictions({ damageToDefender: 700, targetDestroyed: true, notes: [] }, army, weak, { attackerBoard: board({ m: [army] }), defenderBoard: board({ m: [weak] }), turn: 3 }).damageToDefender, 700);
});

test('the hand limit', () => {
  const mist = spell('Enervating Mist'), wobby = mon('Silent Wobby', 1, 1, { desc: "The hand size limit of this card's controller becomes 3." });
  assert.deepEqual([handLimit(board(), board()), handLimit(board(), board({ s: [mist] })), handLimit(board({ s: [mist] }), board()), handLimit(board({ m: [wobby] }), board({ s: [mist] })), handLimit(board(), board({ s: [{ ...mist, set: true }] }))], [6, 5, 6, 3, 6]);
});

test('Chain Burst and Rapid-Fire Magician watch what is activated', () => {
  const burst = { ...spell('Chain Burst'), type: 'Trap Card', desc: 'Each time a player activates a Trap Card, they take 1000 damage immediately after it resolves.' };
  const mage = mon('Rapid-Fire Magician', 1600, 1200, { user: 'a', desc: 'Inflict 400 damage to your opponent each time you activate a Normal Spell Card.' });
  const trap = { ...mon('Some Trap'), type: 'Trap Card', race: 'Normal', set: true }, pot = { ...spell('Some Spell'), race: 'Normal' };
  const room = (host, guest) => ({ host: 'a', opponent: 'b', hostBoard: { ...board(host), lifePoints: 8000 }, guestBoard: { ...board(guest), lifePoints: 8000 }, duel: { turn: 3, startedAt: 1, phase: 'main1', turnPlayer: 'a' } });
  const lps = (before, after) => { const r = applyCounterRule(before, after); return [r.hostBoard.lifePoints, r.guestBoard.lifePoints]; };
  assert.deepEqual(lps(room({ s: [burst] }, { s: [trap] }), room({ s: [burst] }, { s: [{ ...trap, set: false }] })), [8000, 7000]);
  assert.deepEqual(lps(room({ m: [mage] }), room({ m: [mage], s: [pot] })), [8000, 7600]);
  assert.deepEqual(lps(room({ m: [mage] }), room({ m: [mage] }, { s: [pot] })), [8000, 8000]);
});

test("a monster the app already asked about isn't offered again in the attack window", () => {
  const offered = (name, desc) => findResponses({ board: board({ m: [mon(name, 1400, 1600, { desc })] }), duel: { turn: 3 }, pending: { by: 'b', targetIndex: 1 } }).length;
  assert.equal(offered('Archfiend Interceptor', "While you control this face-up Attack Position card, when an opponent's monster declares an attack, inflict 500 damage to your opponent."), 0);
  assert.equal(offered('Unread Knight', "During either player's turn, when an opponent's monster declares an attack: You can flibber this card."), 1);
});
