// The second round of the remaining cards (batch44-top.js and later).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLaterRule, laterEntry, laterTurn } from '../shared/later.js';
import { attacksAllowed } from '../shared/restrictions.js';
import { candidates, withCount, ownNeedsProblem } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { applyTopRules } from '../shared/top-rules.js';
import { shieldFor, swapFor } from '../shared/shields.js';
import { lastingPiercing } from '../shared/lasting-rules.js';
import { upkeepOf } from '../shared/upkeep.js';
import { selfSubstitute } from '../shared/substitutes.js';

let next = 9000;
const mon = (name, more = {}) => ({ id: next, uid: `u${next++}`, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1000, def: 1000, desc: '', exists: true, ...more });
const board = ({ m = [], s = [], ...more } = {}) => ({ m1: [null, ...Array.from({ length: 5 }, (_, i) => (m[i] ? { card: m[i] } : { card: { exists: false } }))], st: [null, ...Array.from({ length: 6 }, (_, i) => (s[i] ? { card: s[i] } : { card: { exists: false } }))], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...more });
const duel = (more = {}) => ({ turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [], ...more });

test('"your Nth End Phase after activation" counts the End Phase of this turn', () => {
  const nth = (n, d) => laterTurn(d, 'yugi', { whose: 'mine', nth: n, counted: true });
  assert.deepEqual([nth(1, duel()), nth(2, duel()), nth(3, duel())], [3, 5, 7]);
  assert.deepEqual([nth(1, duel({ turnPlayer: 'joey' })), nth(2, duel({ turnPlayer: 'joey' }))], [4, 6]);
  assert.equal(nth(1, duel({ phase: 'end' })), 5, 'activated during the End Phase itself');
  assert.equal(laterTurn(duel(), 'yugi', { whose: 'mine', nth: 2 }), 7, 'Standby Phases count as before');
});

test('Discord is sent to the Graveyard, not destroyed', () => {
  const card = mon('Discord', { type: 'Trap Card', user: 'yugi' });
  const step = HANDLERS.Discord.effects.flatMap((e) => e.steps).find((s) => s.do === 'later');
  const entry = laterEntry(duel(), step, { me: 'yugi', ids: [card.uid], source: 'Discord' });
  const at = (turn, phase) => ({ host: 'yugi', opponent: 'joey', hostBoard: board({ s: [card] }), guestBoard: board(), duel: duel({ turn, phase, later: [entry] }) });
  assert.equal(applyLaterRule(at(5, 'main2'), at(5, 'end')).hostBoard.graveyard.length, 0);
  const gone = applyLaterRule(at(7, 'main2'), at(7, 'end')).hostBoard.graveyard;
  assert.deepEqual([gone.length, gone[0].destroyedTurn], [1, undefined]);
});

test('Chain Thrasher attacks once more for each copy in the graveyard', () => {
  const thrasher = mon('Chain Thrasher');
  assert.equal(attacksAllowed(thrasher), 1);
  assert.equal(attacksAllowed({ ...thrasher, moreAttacks: 2 }), 3);
  assert.equal(attacksAllowed({ ...thrasher, moreAttacks: 2, negated: true }), 1);
  const r = { host: 'yugi', opponent: 'joey', hostBoard: board({ m: [thrasher], graveyard: [mon('Chain Thrasher'), mon('Other')] }), guestBoard: board({ graveyard: [mon('Chain Thrasher')] }), duel: duel() };
  const slot = applyTopRules(r, r).hostBoard.m1[1];
  assert.equal((slot.card || slot).moreAttacks, 1);
});

test('Nimble Musasabi finds its other copies in the Deck', () => {
  const effect = HANDLERS['Nimble Musasabi'].effects.find((e) => e.steps.some((s) => s.toTheirs));
  const mine = board(), mainDeck = [mon('Nimble Musasabi'), mon('Nimble Musasabi'), mon('Other')];
  assert.equal(candidates({ step: withCount(effect.steps[0], mine, [], 0, null, { theirs: board() }), mine, theirs: board(), mainDeck }).length, 2);
});

// ---- protections, replacements and piercing ----
const shield = (card, x) => shieldFor(card, { zone: 'monsters', own: board({ m: [card] }), other: board(), turn: 3, ...x });
test('protections in battle: Turbo Rocket, Driven Daredevil, Jurrac Brachis, Serpent Suppression', () => {
  const rocket = mon('Turbo Rocket'), weak = mon('Weak', { atk: 500 }), strong = mon('Strong', { atk: 3000 });
  assert.ok(shield(rocket, { cause: 'battle', attacking: true, foe: strong }));
  assert.equal(shield(rocket, { cause: 'battle', attacking: false, foe: strong }), null);
  const daredevil = mon('Driven Daredevil');
  assert.ok(shield(daredevil, { cause: 'battle', foe: strong }));
  assert.equal(shield(daredevil, { cause: 'battle', foe: weak }), null);
  assert.equal(shield(daredevil, { cause: 'battle', foe: strong, attacking: true }), null, 'its own attack');
  const brachis = mon('Jurrac Brachis');
  assert.equal(shield(brachis, { cause: 'battle', foe: strong }), null, 'alone');
  assert.ok(shield(brachis, { cause: 'battle', foe: strong, own: board({ m: [brachis, mon('Jurrac Velo')] }) }));
  const zero = mon('Zero', { atk: 0 }), trap = board({ s: [mon('Serpent Suppression', { type: 'Trap Card' })] });
  assert.ok(shield(zero, { cause: 'battle', foe: mon('Reptilianne Gorgon'), other: trap }));
  assert.equal(shield(zero, { cause: 'battle', foe: strong, other: trap }), null, 'another monster');
  assert.equal(shield(zero, { cause: 'battle', foe: mon('Reptilianne Gorgon'), own: { ...trap, m1: board({ m: [zero] }).m1 } }), null, "its controller's own");
});

test('protections from effects: Energy Bravery, Bujingi Warg, Armed Protector Dragon', () => {
  const by = { cause: 'effect', byOpponent: true };
  const gemini = mon('Twin', { geminiActive: true }), bravery = mon('Energy Bravery');
  assert.ok(shield(gemini, { ...by, own: board({ m: [gemini, bravery] }) }));
  assert.equal(shield({ ...gemini, geminiActive: false }, { ...by, own: board({ m: [gemini, bravery] }) }), null);
  const bujin = mon('Bujin Yamato'), warg = mon('Bujingi Warg', { defensePosition: true });
  assert.ok(shield(bujin, { ...by, own: board({ m: [bujin, warg] }) }));
  assert.equal(shield(warg, { ...by, own: board({ m: [bujin, warg] }) }), null, 'itself');
  const equip = mon('Axe', { type: 'Spell Card', race: 'Equip' }), dragon = mon('Armed Protector Dragon');
  assert.ok(shield(equip, { ...by, zone: 'spelltraps', own: board({ m: [dragon], s: [equip] }) }));
  assert.equal(shield({ ...equip, race: 'Field' }, { ...by, zone: 'spelltraps', own: board({ m: [dragon], s: [equip] }) }), null);
});

test('something else goes instead: Laval the Greater, Genex Gaia, Metal Shooter, Desert Protector, Ghoulungulate', () => {
  const swap = (card, cause, b) => swapFor({ hostBoard: b, guestBoard: board() }, { board: 'hostBoard', zone: 'monsters', index: 1 }, card, cause, {});
  const laval = mon('Laval the Greater'), gy = { graveyard: [mon('Laval Magma'), mon('Other')] };
  assert.match(swap(laval, 'effect', board({ m: [laval], ...gy })).line, /Laval Magma was banished/);
  assert.equal(swap(laval, 'battle', board({ m: [laval], ...gy })), null);
  assert.equal(swap(laval, 'effect', board({ m: [laval], graveyard: [mon('Other')] })), null);
  const gaia = mon('Genex Gaia');
  assert.match(swap(gaia, 'battle', board({ m: [gaia, mon('Genex Controller')] })).line, /Genex Controller was destroyed/);
  const shooter = mon('Metal Shooter', { counters: 1 });
  assert.equal(swap(shooter, 'effect', board({ m: [shooter] })).ops[0].set.counters, 0);
  assert.equal(swap({ ...shooter, counters: 0 }, 'effect', board({ m: [shooter] })), null);
  const bug = mon('Bug', { race: 'Insect' }), protector = mon('Desert Protector', { race: 'Insect' });
  assert.match(swap(bug, 'battle', board({ m: [bug, protector] })).line, /Desert Protector was destroyed/);
  assert.equal(swap(protector, 'battle', board({ m: [protector] })), null, 'not for itself');
  const koaki = mon("Koa'ki Meiru Drago"), ghoul = mon("Koa'ki Meiru Ghoulungulate");
  assert.match(swap(koaki, 'battle', board({ m: [koaki, ghoul], graveyard: [mon("Koa'ki Meiru Ice")] })).line, /Koa'ki Meiru Ice was banished/);
});

test('piercing from Infernity Dwarf only with an empty hand; Mud Golem for "Chronomaly" monsters', () => {
  const dwarf = mon('Infernity Dwarf', { desc: 'While you have no cards in your hand, if a monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent.' });
  const other = mon('Other');
  assert.ok(lastingPiercing(other, [board({ m: [dwarf, other] }), board()]));
  assert.ok(!lastingPiercing(other, [board({ m: [dwarf, other], hand: [mon('Card')] }), board()]));
  assert.ok(!lastingPiercing(other, [board({ m: [other] }), board({ m: [dwarf] })]), "the opponent's Dwarf");
  const golem = mon('Chronomaly Mud Golem', { desc: 'If a "Chronomaly" monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent.' });
  assert.ok(lastingPiercing(golem, [board({ m: [golem] }), board()]));
  assert.ok(!lastingPiercing(other, [board({ m: [golem, other] }), board()]));
});

// ---- batch45 ----
test("Spirit's Invitation asks for 500 LP each Standby Phase", () => {
  const card = mon("Spirit's Invitation", { type: 'Trap Card', desc: "Each time your Spirit monster returns to your hand, select 1 monster on your opponent's side of the field and return it to its owner's hand. Pay 500 Life Points during each of your Standby Phases. If you do not, destroy this card." });
  assert.deepEqual(upkeepOf(card), { phase: 'standby', pay: 500, mandatory: false });
});

test('Mermaid Archer and Dark Blade the Captain lose the equipped monster instead', () => {
  assert.equal(selfSubstitute(mon('A', { desc: 'If this card would be destroyed, you can destroy the monster equipped to it with this effect, instead.' })).kind, 'equipMonster');
  assert.equal(selfSubstitute(mon('B', { desc: 'If this card on the field would be destroyed, the monster equipped to it with this effect is destroyed, instead.' })).kind, 'equipMonster');
});

test('Colosseum - Cage of the Gladiator Beasts: another copy is discarded instead, only for effects', () => {
  const cage = mon('Colosseum - Cage of the Gladiator Beasts', { type: 'Spell Card', race: 'Field' });
  const boards = (hand) => ({ hostBoard: board({ s: [cage], hand }), guestBoard: board() });
  const swap = (cause, hand) => swapFor(boards(hand), { board: 'hostBoard', zone: 'spelltraps', index: 1 }, cage, cause, {});
  assert.ok(swap('effect', [mon('Colosseum - Cage of the Gladiator Beasts')]));
  assert.equal(swap('effect', [mon('Other')]), null);
});

test("Physical Double's Token copies the chosen monster; Leopard only works the turn it was Summoned", () => {
  const theirs = board({ m: [mon('Dragon', { race: 'Dragon', attribute: 'WIND', level: 7, atk: 2400, def: 1500 })] });
  const step = withCount(HANDLERS['Physical Double'].effects[0].steps[1], board(), [{ card: theirs.m1[1].card }], 1, null, { theirs });
  const { race, attribute, level, atk, def } = step.token;
  assert.deepEqual({ race, attribute, level, atk, def }, { race: 'Dragon', attribute: 'WIND', level: 7, atk: 2400, def: 1500 });
  const leopard = (summonedTurn) => { const c = mon('Leopard', { summonedTurn }); return ownNeedsProblem(HANDLERS['Brotherhood of the Fire Fist - Leopard'].effects[0], board({ m: [c] }), c, duel()); };
  assert.equal(leopard(3), null);
  assert.ok(leopard(1));
});
