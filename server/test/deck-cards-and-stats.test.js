// The last cards in the players' decks, and ATK/DEF changes with counted, copied or conditional amounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, counterProblem, leavesAfterUse, sayStep } from '../shared/card-actions.js';
import { currentStats, battleStats, untilLive } from '../shared/stats.js';
import { findTriggers, damageTaken, battleNegator } from '../shared/triggers.js';
import { applyRestrictions, isUnaffected } from '../shared/restrictions.js';
import { applyBattleSubstitutes } from '../shared/unions.js';
import { lockProblems } from '../shared/turn-locks.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk, def, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const spell = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const board = ({ m = [], st = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => st[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { turn: 3, phase: 'main1', turnPlayer: 'yugi', ...duel } });
const at = (card, zone, index) => ({ card, id: card.id, side: 'mine', zone, index });
// Carries out an effect's steps the way the duel screen does, choosing the first options.
function run(effect, { mine, theirs, self, turn = 3, choose = {} }) {
  let last = [], paid = [], moved = 0, own = self;
  for (const [i, written] of effect.steps.entries()) {
    const step = withCount(written, mine, (written.paid || (written.pick && written.pick.paid)) && paid.length ? paid : last, moved, null, { theirs, self: own });
    if (step.do === 'lp') { const b = step.who === 'me' ? mine : theirs; const next = { ...b, lifePoints: b.lifePoints + step.amount }; if (step.who === 'me') mine = next; else theirs = next; continue; }
    if (step.do === 'choose' || step.pick || step.do === 'stats' || step.do === 'token' || step.do === 'uncounter') {
      const options = step.pick ? candidates({ mine, theirs, mainDeck: [], extraDeck: [], step, self: own, source: own && own.card }) : [];
      const picks = !step.pick ? [] : step.pick.all || step.pick.self || step.pick.battled ? options : choose[i] ? options.filter((o) => choose[i].includes(o.card.id)) : options.slice(0, step.pick.n || 1);
      if (step.do !== 'choose') {
        const r = applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', position: 'attack', turn, self: own, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
        mine = r.mine; theirs = r.theirs; moved = r.moved;
        if (step.pick && step.pick.self && step.to === 'field' && r.placed.length) own = { ...own, zone: 'monsters', index: r.placed[0].index, id: r.placed[0].id };
      }
      if (step.cost && picks.length) paid = picks;
      if (step.pick) last = picks;
    }
  }
  return { mine, theirs };
}
const effectsOf = (name, extra = {}) => parseActions(mon(name, 0, 0, extra)).effects;
const statsAt = (r, b, i) => { const s = currentStats(r, b, i); return [s.atk, s.def]; };

test('lasting changes of the card\'s own kind', () => {
  const burden = spell('Burden of the Mighty');
  const r = room(board({ st: [burden] }), board({ m: [mon('Foe', 2000, 1000, { level: 7, user: 'kaiba' }), mon('Xyz', 2000, 1000, { level: 4, frameType: 'xyz', type: 'XYZ Monster', user: 'kaiba' })] }));
  assert.deepEqual(statsAt(r, 'guestBoard', 1), [1300, 1000]);
  assert.deepEqual(statsAt(r, 'guestBoard', 2), [2000, 1000], 'an Xyz Monster has no Level');
  const knight = mon('Blade Knight', 1600, 1000);
  assert.deepEqual(statsAt(room(board({ m: [knight], hand: [{}] }), board()), 'hostBoard', 1), [2000, 1000]);
  assert.deepEqual(statsAt(room(board({ m: [knight], hand: [{}, {}] }), board()), 'hostBoard', 1), [1600, 1000]);
  const target = mon('Big', 2600, 0);
  const evo = spell('Unstable Evolution', { race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: target.id } });
  assert.equal(statsAt(room(board({ m: [target], st: [evo], lifePoints: 4000 }), board()), 'hostBoard', 1)[0], 2400);
  assert.equal(statsAt(room(board({ m: [target], st: [evo] }), board({ lifePoints: 4000 })), 'hostBoard', 1)[0], 1000);
  const dweller = mon('Abyss Dweller', 1700, 1400, { attribute: 'WATER', frameType: 'xyz', type: 'XYZ Monster', xyzMaterials: [{ attribute: 'WATER' }] });
  assert.equal(statsAt(room(board({ m: [dweller] }), board()), 'hostBoard', 1)[0], 2200);
  assert.equal(statsAt(room(board({ m: [{ ...dweller, xyzMaterials: [{ attribute: 'FIRE' }] }] }), board()), 'hostBoard', 1)[0], 1700);
});

test('Bladefly raises one Attribute and lowers another', () => {
  const fly = mon('Bladefly', 600, 700, { attribute: 'WIND', desc: 'As long as this card remains face-up on the field, increase the ATK of all WIND monsters by 500 points and decrease the ATK of all EARTH monsters by 400 points.' });
  const r = room(board({ m: [fly, mon('Rock', 1000, 1000)] }), board());
  assert.equal(statsAt(r, 'hostBoard', 1)[0], 1100);
  assert.equal(statsAt(r, 'hostBoard', 2)[0], 600);
});

test('changes that count only in battle, a direct attack included', () => {
  const dash = mon('Dash Warrior', 600, 1200);
  const cat = mon("Cat's Ear Tribe", 200, 100, { user: 'kaiba' });
  const r = room(board({ m: [dash] }), board({ m: [cat] }), { phase: 'battle' });
  const direct = battleStats(room(board({ m: [dash] }), board()), { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: null });
  assert.equal(direct.attacker.atk, 1800);
  const fight = battleStats(r, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 1 });
  assert.equal(fight.attacker.atk, 1400, '600 + 1200, less the 400 its original ATK drops');
});

test('until your next Standby Phase', () => {
  const [winds] = parseActions({ id: 'w', name: 'Blustering Winds', type: 'Trap Card', race: 'Normal', desc: 'Target 1 face-up monster you control; it gains 1000 ATK and DEF until your next Standby Phase.' }).effects;
  const { mine } = run(winds, { mine: board({ m: [mon('A', 1000, 500)] }), theirs: board(), self: null });
  const now = (duel) => currentStats(room(mine, board(), duel), 'hostBoard', 1).atk;
  assert.equal(now({ turn: 3, turnPlayer: 'yugi', phase: 'end' }), 2000);
  assert.equal(now({ turn: 4, turnPlayer: 'kaiba', phase: 'battle' }), 2000);
  assert.equal(now({ turn: 5, turnPlayer: 'yugi', phase: 'draw' }), 2000);
  assert.equal(now({ turn: 5, turnPlayer: 'yugi', phase: 'standby' }), 1000);
  assert.equal(untilLive({ turn: 4, who: 'yugi', phase: 'standby' }, { turn: 5, turnPlayer: 'yugi', phase: 'main1' }), false, 'used in the opponent\'s turn');
});

test('amounts counted per monster, and from the card paid', () => {
  const x = (n) => mon('X', 2000, 0, { frameType: 'xyz', type: 'XYZ Monster', xyzMaterials: Array(n).fill({}) });
  const [space] = parseActions({ id: 'r', name: 'Reinforced Space', type: 'Trap Card', race: 'Normal', desc: '-' }).effects;
  const after = run(space, { mine: board({ m: [x(2), x(0), mon('Y', 100, 0)] }), theirs: board(), self: null });
  assert.deepEqual([1, 2, 3].map((i) => currentStats(room(after.mine, board()), 'hostBoard', i).atk), [2600, 2000, 100]);
  // Turret Warrior: the Tributed monster's original ATK, on itself once it's on the field.
  const turret = mon('Turret Warrior', 1200, 2000, { exists: false, desc: "You can Special Summon this card (from your hand) by Tributing 1 Warrior-Type monster, and if you do, it gains ATK equal to the Tributed monster's original ATK." });
  const tribute = mon('Paid', 1700, 0);
  const [proc] = parseActions(turret).effects;
  const t = run(proc, { mine: board({ m: [tribute], hand: [turret] }), theirs: board(), self: at(turret, 'hand', 0) });
  assert.equal(currentStats(room(t.mine, board()), 'hostBoard', 1).atk, 2900);
  // Armed Dragon LV7: only what the sent monster's ATK covers.
  const lv7 = mon('LV7', 2800, 1000, { desc: "You can send 1 monster from your hand to the GY; destroy all monsters your opponent controls with ATK less than or equal to that sent monster's ATK." });
  const [wipe] = parseActions(lv7).effects;
  const w = run(wipe, { mine: board({ m: [lv7], hand: [mon('Sent', 1500, 0, { exists: false })] }), theirs: board({ m: [mon('Small', 1500, 0, { user: 'kaiba' }), mon('Large', 1600, 0, { user: 'kaiba' })] }), self: at(lv7, 'monsters', 1) });
  assert.equal(w.theirs.m1[1].exists || (w.theirs.m1[1].card || {}).exists, false);
  assert.equal(w.theirs.m1[2].name, 'Large');
});

test('Gorz and Tragoedia are offered when you take damage', () => {
  const gorz = mon('Gorz the Emissary of Darkness', 2700, 2500, { exists: false, desc: "When you take damage from a card in your opponent's possession: You can Special Summon this card from your hand." });
  const attacker = mon('Hitter', 1900, 0, { user: 'kaiba' });
  const before = room(board({ hand: [gorz] }), board({ m: [attacker] }), { turnPlayer: 'kaiba', phase: 'battle', pendingAttack: { by: 'kaiba', attackerId: attacker.id, attackerIndex: 1, targetId: null, at: 1 } });
  const after = { ...before, hostBoard: { ...before.hostBoard, lifePoints: 6100 }, duel: { ...before.duel, pendingAttack: null } };
  assert.deepEqual(damageTaken(before, after, { me: 'yugi', board: 'hostBoard' }), { amount: 1900, battle: true });
  const found = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' });
  assert.equal(found.length, 1, 'only the battle damage half');
  const { mine } = run(found[0].effect, { mine: after.hostBoard, theirs: after.guestBoard, self: found[0].self });
  assert.equal(mine.m1[1].name, 'Gorz the Emissary of Darkness');
  assert.deepEqual([mine.m1[2].name, mine.m1[2].atk, mine.m1[2].def], ['Emissary of Darkness Token', 1900, 1900]);
  const crowded = { ...after, hostBoard: { ...after.hostBoard, st: board({ st: [spell('Set', { set: true })] }).st } };
  assert.equal(findTriggers(before, crowded, { me: 'yugi', board: 'hostBoard' }).length, 0, 'not while you control a card');
  // LP you pay yourself isn't damage.
  const paying = { ...before, duel: { ...before.duel, pendingAttack: null, turnPlayer: 'yugi', phase: 'main1' } };
  assert.equal(damageTaken(paying, { ...paying, hostBoard: { ...paying.hostBoard, lifePoints: 7000 } }, { me: 'yugi', board: 'hostBoard' }), null);
});

test('Tragoedia takes a monster with the sent monster\'s Level', () => {
  const trag = mon('Tragoedia', 0, 0, { level: 10, desc: 'Once per turn: You can send 1 monster from your hand to the GY, then target 1 face-up monster your opponent controls with the same Level the sent monster had in the hand; take control of that face-up monster.' });
  const [take] = parseActions(trag).effects.filter((e) => e.steps.some((s) => s.control));
  const r = run(take, { mine: board({ m: [trag], hand: [mon('Seven', 100, 0, { level: 7, exists: false })] }), theirs: board({ m: [mon('Four', 1, 0, { user: 'kaiba' }), mon('Lv7', 2500, 0, { level: 7, user: 'kaiba' })] }), self: at(trag, 'monsters', 1) });
  assert.equal(r.mine.m1[2].name, 'Lv7');
  assert.equal(r.theirs.m1[1].name, 'Four');
});

const DEFENDER = 'Once per turn, if a Spellcaster monster(s) on the field would be destroyed, you can remove 1 Spell Counter from your field for each of those monsters instead.';
test('Defender, the Magical Knight saves Spellcasters once per turn', () => {
  const defender = mon('Defender, the Magical Knight', 1600, 2000, { race: 'Spellcaster', counters: 1, desc: DEFENDER });
  const mage = mon('Mage', 2500, 0, { race: 'Spellcaster' });
  const destroy = { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1 }, to: 'graveyard', destroy: true };
  const hit = (b, turn) => applyStep({ mine: board(), theirs: b, step: destroy, picks: [{ card: mage, side: 'theirs', zone: 'monsters', index: 2 }], me: 'kaiba', opponent: 'yugi', turn });
  const once = hit(board({ m: [defender, mage] }), 3);
  assert.equal(once.theirs.m1[2].name, 'Mage');
  assert.equal(once.theirs.m1[1].counters, 0);
  const again = { ...once.theirs, m1: once.theirs.m1.map((c, i) => (i === 1 ? { ...c, counters: 1 } : c)) };
  assert.equal(hit(again, 3).theirs.graveyard.length, 1, 'only once per turn');
  assert.equal(hit(again, 4).theirs.graveyard.length, 0);
  // By battle: put back by the server's rule.
  const was = room(board({ m: [defender, mage] }), board({ m: [mon('Foe', 3000, 0, { user: 'kaiba' })] }), { turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', attackerIndex: 1, attackerId: 'x', targetIndex: 2, targetId: mage.id, at: 5 } });
  const next = { ...was, hostBoard: { ...was.hostBoard, m1: was.hostBoard.m1.map((c, i) => (i === 2 ? empty() : c)), graveyard: [{ ...mage, exists: false }] }, duel: { ...was.duel, pendingAttack: null } };
  const saved = applyBattleSubstitutes(was, next);
  assert.equal(saved.hostBoard.m1[2].name, 'Mage');
  assert.equal(saved.hostBoard.m1[1].counters, 0);
  assert.equal(saved.hostBoard.graveyard.length, 0);
});

test("Magical Citadel of Endymion's counters pay another card's cost, once per turn", () => {
  const citadel = spell('Magical Citadel of Endymion', { race: 'Field', counters: 3 });
  const breaker = mon('Breaker', 1600, 1000, { counters: 0 });
  const mine = board({ m: [breaker], st: [null, null, null, null, null, citadel] });
  const step = { do: 'uncounter', n: 1, from: 'self', cost: true };
  const self = at(breaker, 'monsters', 1);
  assert.equal(counterProblem({ mine, theirs: board(), steps: [step], self, turn: 3 }), null);
  const r = applyStep({ mine, theirs: board(), step, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3, self });
  assert.equal(r.mine.st[6].counters, 2);
  assert.match(counterProblem({ mine: r.mine, theirs: board(), steps: [step], self, turn: 3 }), /no counters/);
  assert.equal(counterProblem({ mine: r.mine, theirs: board(), steps: [step], self, turn: 5 }), null);
});

test('Relinquished shares the battle damage while it has a monster', () => {
  const rel = mon('Relinquished', 0, 0, { desc: 'While equipped with that monster, any battle damage you take from battles involving this card inflicts equal effect damage to your opponent.' });
  const foe = mon('Foe', 2000, 0, { user: 'kaiba' });
  const held = { ...mon('Held', 500, 500), equipMonster: true, equippedTo: { board: 'hostBoard', index: 1, id: rel.id } };
  const fight = (st) => applyRestrictions({ damageToDefender: 1500, damageToAttacker: 0, targetDestroyed: true, attackerDestroyed: false }, foe, rel, { attackerBoard: board({ m: [foe] }), defenderBoard: board({ m: [rel], st }) });
  assert.deepEqual([fight([held]).damageToDefender, fight([held]).damageToAttacker], [1500, 1500]);
  assert.equal(fight([]).damageToAttacker || 0, 0);
});

test("Silent Swordsman LV5 ignores only the opponent's Spells", () => {
  const sword = mon('Silent Swordsman LV5', 2300, 1000, { desc: "Unaffected by your opponent's Spell effects." });
  const theirs = spell('Smashing Ground', { user: 'kaiba' }), mineSpell = spell('Axe of Despair');
  const own = board({ m: [sword], st: [mineSpell] }), other = board({ st: [theirs] });
  assert.equal(isUnaffected(sword, { by: theirs, own, other }), true);
  assert.equal(isUnaffected(sword, { by: mineSpell, own, other }), false);
  assert.equal(isUnaffected(sword, { by: { ...theirs, id: 't', type: 'Trap Card' }, own, other }), false);
});

test('a card equips itself from the Spell & Trap Zone or the hand, and its bonus counts', () => {
  const kunai = { ...spell('Metal Chain', { type: 'Trap Card', race: 'Normal', desc: 'Target 1 face-up monster you control; equip this card to that target. It gains 500 ATK.' }) };
  const target = mon('Holder', 1000, 0);
  const [eq] = parseActions(kunai).effects;
  const r = run(eq, { mine: board({ m: [target], st: [kunai] }), theirs: board(), self: at(kunai, 'spelltraps', 1) });
  assert.equal(r.mine.st[1].equippedTo.id, target.id);
  assert.equal(currentStats(room(r.mine, r.theirs), 'hostBoard', 1).atk, 1500);
  const zw = mon('ZW - Test', 1200, 0, { exists: false, desc: 'You can target 1 "Utopia" monster you control; equip this monster from your hand or your side of the field to that target. It gains 1200 ATK.' });
  const utopia = mon('Number 39: Utopia', 2500, 2000);
  const [arm] = parseActions(zw).effects;
  assert.deepEqual(arm.from, ['hand', 'monsters']);
  const z = run(arm, { mine: board({ m: [utopia], hand: [zw] }), theirs: board(), self: at(zw, 'hand', 0) });
  assert.equal(z.mine.hand.length, 0);
  assert.equal(currentStats(room(z.mine, z.theirs), 'hostBoard', 1).atk, 3700);
});

test('Slifer: 2000 less, and destroyed only at 0', () => {
  const slifer = mon('Slifer the Sky Dragon', 0, 0, { desc: "If a monster(s) is Normal or Special Summoned to your opponent's field in Attack Position: That monster(s) loses 2000 ATK, then if its ATK has been reduced to 0 as a result, destroy it." });
  for (const [atk, gone] of [[1900, true], [2400, false]]) {
    const came = mon('Came', atk, 0, { user: 'kaiba', specialSummoned: true });
    const before = room(board({ m: [slifer] }), board());
    const after = room(board({ m: [slifer] }), board({ m: [came] }));
    const [t] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' });
    const r = run(t.effect, { mine: after.hostBoard, theirs: after.guestBoard, self: t.self });
    assert.equal(r.theirs.graveyard.length === 1, gone);
  }
  const set = room(board({ m: [slifer] }), board({ m: [mon('Def', 1000, 0, { user: 'kaiba', defensePosition: true })] }));
  assert.equal(findTriggers(room(board({ m: [slifer] }), board()), set, { me: 'yugi', board: 'hostBoard' }).length, 0);
});

test('Blade Knight alone negates a Flip monster it destroys', () => {
  const knight = mon('Blade Knight', 1600, 1000, { desc: 'If you control no other monsters, the effects of Flip monsters destroyed by battle with this card are negated.' });
  const flip = mon('Man-Eater Bug', 450, 600, { type: 'Flip Effect Monster' });
  assert.ok(battleNegator(knight, board({ m: [knight] }), flip));
  assert.equal(battleNegator(knight, board({ m: [knight, mon('Other', 1, 1)] }), flip), null);
  assert.equal(battleNegator(knight, board({ m: [knight] }), mon('Plain', 1, 1)), null);
});

test("Abyss Dweller locks the opponent's graveyard for the turn", () => {
  const [lock] = effectsOf('Abyss Dweller', { type: 'XYZ Monster', frameType: 'xyz', desc: 'Once per turn (Quick Effect): You can detach 1 material from this card; your opponent cannot activate any card effects in their GY this turn.' });
  assert.equal(lock.steps[1].kind, 'noGraveyardActivations');
  assert.equal(sayStep(lock, lock.steps[1]), "Your opponent can't activate card effects in their graveyard this turn");
  const gy = mon('Ghost', 0, 0, { user: 'kaiba', exists: false });
  const r = room(board(), board({ graveyard: [gy] }), { locks: [{ by: 'kaiba', turn: 3, kind: 'noGraveyardActivations', source: 'Abyss Dweller' }] });
  assert.match(lockProblems(r, 'kaiba', { kind: 'activate', card: gy, zone: 'graveyard' }).join(' '), /graveyard/);
  assert.deepEqual(lockProblems(r, 'yugi', { kind: 'activate', card: gy, zone: 'graveyard' }), []);
});

test('Raiden gains only if a Lightsworn was milled', () => {
  const step = effectsOf('Raiden, Hand of the Lightsworn', { desc: '-' }).flatMap((e) => e.steps).find((s) => s.perLast);
  const sent = (names) => names.map((name) => ({ card: mon(name, 0, 0), side: 'mine', zone: 'graveyard' }));
  assert.equal(withCount(step, board(), sent(['Lyla, Lightsworn Sorceress', 'Garoth, Lightsworn Warrior']), 2).atk, 200);
  assert.equal(withCount(step, board(), sent(['Honest', 'Reborn']), 2).atk, 0);
});

test('Swords of Revealing Light stays on the field after it flips the monsters', () => {
  assert.equal(leavesAfterUse(spell('Swords of Revealing Light', { race: 'Normal', desc: "After this card's activation, it remains on the field, but you must destroy it during the End Phase of your opponent's 3rd turn." })), false);
  assert.equal(leavesAfterUse(spell('Raigeki', { race: 'Normal', desc: "Destroy all monsters your opponent controls." })), true);
});

test('an effect about a Summoned monster says "that monster"', () => {
  const step = { do: 'move', pick: { battled: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1 }, to: 'graveyard', destroy: true };
  assert.equal(sayStep({ trigger: 'otherSummoned' }, step), 'Destroy that monster');
  assert.equal(sayStep({ trigger: 'battled' }, step), 'Destroy the monster it battled');
});
