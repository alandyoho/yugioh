import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, matchesFilter, treatedAs } from '../shared/card-actions.js';
import { findActivationResponses, payResponse, linkFor, applyChainRule, ACTIVATION_RESPONSES } from '../shared/activation-responses.js';
import { findTriggers } from '../shared/triggers.js';
import { applyLeftStamps, leftFits } from '../shared/revivals.js';
import { laterEntry, laterIds, applyLaterRule } from '../shared/later.js';
import { applyDeclaredRule, lastingAttackProblems, lastingProtection } from '../shared/lasting-rules.js';
import { applyRestrictions, canBeTargeted, isUnaffected, materialBlock, otherMaterialProblems, tributeBlock, inPlay } from '../shared/restrictions.js';
import { redirectWrite } from '../shared/attack-responses.js';
import { runEffect } from '../scripts/bot-brain.js';

const none = () => ({ card: { defenseMode: false, exists: false } });
const board = (over = {}) => ({ m1: [none(), none(), none(), none(), none(), none()], st: [none(), none(), none(), none(), none(), none(), none()], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, ...over });
const row = (...cards) => [none(), ...cards, ...Array.from({ length: 5 - cards.length }, none)];
const mon = (name, user, over = {}) => ({ id: name, name, user, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: '', exists: true, ...over });
const card = (name, type = 'Spell Card', race = 'Normal') => ({ id: name, name, type, race, desc: `${name}.` });
const effects = (name, type, race = 'Normal') => parseActions(card(name, type, race)).effects;
const room = (over = {}) => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1' }, ...over });

// Ann activated `kind`; Bob responds with the card; both pass. Returns the room after the Chain.
function chain(r, pending, answererBoard, pick, extra = {}) {
  const p = { by: 'ann', board: 'hostBoard', at: 100, turn: r.duel.turn, ...pending };
  const option = findActivationResponses({ board: r[answererBoard], duel: r.duel, pending: p, room: r }).find((o) => o.card.name === pick);
  if (!option) return { option: null };
  const paid = payResponse({ option, responder: r[answererBoard], turn: r.duel.turn, ...extra });
  const link = linkFor({ option, by: 'bob', board: answererBoard, turn: r.duel.turn, under: p });
  const before = { ...r, [answererBoard]: paid, duel: { ...r.duel, pendingActivation: link } };
  return { option, before, after: applyChainRule(before, { ...before, duel: { ...before.duel, pendingActivation: { ...link, passed: true } } }) };
}

test('Mist Valley Apex Avian returns a Mist Valley card and negates, once per Chain', () => {
  const avian = mon('Mist Valley Apex Avian', 'bob'), other = mon('Mist Valley Soldier', 'bob');
  const r = room({ guestBoard: board({ m1: row(avian, other) }) });
  const { after } = chain(r, { kind: 'spell', name: 'Raigeki', id: 'r', zone: 'spelltraps', index: 1 }, 'guestBoard', 'Mist Valley Apex Avian', { tribute: other });
  assert.equal(after.duel.activationAnswer.negated, true);
  assert.deepEqual(after.guestBoard.hand.map((c) => c.name), ['Mist Valley Soldier']);
  const again = findActivationResponses({ board: r.guestBoard, duel: r.duel, room: r, pending: { by: 'ann', board: 'hostBoard', kind: 'spell', at: 9, chain: [{ response: 'x', id: avian.id }] } });
  assert.equal(again.length, 0);
});

test('Big Shield Gardna only answers while Set, and turns to face-up Defense Position', () => {
  const pending = { kind: 'spell', name: 'Dark Hole', id: 'd', zone: 'spelltraps', index: 1 };
  const setUp = (set) => room({ guestBoard: board({ m1: row(mon('Big Shield Gardna', 'bob', { set, defensePosition: true })) }) });
  assert.equal(chain(setUp(false), pending, 'guestBoard', 'Big Shield Gardna').option, null);
  const { after } = chain(setUp(true), pending, 'guestBoard', 'Big Shield Gardna');
  assert.equal(after.duel.activationAnswer.negated, true);
  assert.equal(after.guestBoard.m1[1].set, false);
  assert.equal(after.guestBoard.m1[1].defensePosition, true);
});

test('Judgment of Anubis: the rest of its effect is offered to its player once', () => {
  const trap = { ...card('Judgment of Anubis', 'Trap Card', 'Counter'), user: 'bob', exists: true, set: true, setTurn: 1 };
  const r = room({ guestBoard: board({ st: [none(), trap, none(), none(), none(), none(), none()], hand: [card('Junk')] }) });
  const { before, after } = chain(r, { kind: 'spell', name: 'Heavy Storm', id: 'h', zone: 'spelltraps', index: 1 }, 'guestBoard', 'Judgment of Anubis', { discard: { id: 'Junk' } });
  const found = findTriggers(before, after, { me: 'bob', board: 'guestBoard' });
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].effect.steps.map((s) => s.do), ['move', 'lp']);
  assert.equal(found[0].effect.noResponse, true);
  assert.equal(findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).length, 0);
  assert.equal(findTriggers(after, after, { me: 'bob', board: 'guestBoard' }).length, 0);
});

test('Number C104 needs Number 104 under it; Traptrix Trap Hole Nightmare needs this turn\'s Special Summon', () => {
  const pending = { kind: 'monster', name: 'Foe', id: 'Foe', zone: 'monsters', index: 1 };
  const foe = (over) => board({ m1: row(mon('Foe', 'ann', over)) });
  const c104 = (mats) => mon('Number C104: Umbral Horror Masquerade', 'bob', { type: 'XYZ Monster', xyzMaterials: mats.map((n) => ({ id: n, name: n })) });
  assert.ok(chain(room({ hostBoard: foe(), guestBoard: board({ m1: row(c104(['Number 104: Masquerade'])) }) }), pending, 'guestBoard', 'Number C104: Umbral Horror Masquerade').option);
  assert.equal(chain(room({ hostBoard: foe(), guestBoard: board({ m1: row(c104(['Kuriboh'])) }) }), pending, 'guestBoard', 'Number C104: Umbral Horror Masquerade').option, null);
  const trap = { ...card('Traptrix Trap Hole Nightmare', 'Trap Card'), user: 'bob', exists: true, set: true, setTurn: 1 };
  const g = board({ st: [none(), trap, none(), none(), none(), none(), none()] });
  assert.ok(chain(room({ hostBoard: foe({ specialSummoned: true, summonedTurn: 3 }), guestBoard: g }), pending, 'guestBoard', trap.name).option);
  assert.equal(chain(room({ hostBoard: foe({ specialSummoned: true, summonedTurn: 1 }), guestBoard: g }), pending, 'guestBoard', trap.name).option, null);
});

test('Barrel Behind the Door sends the damage back, Shift moves the target: neither negates', async () => {
  const set = (name, race) => ({ ...card(name, 'Trap Card', race), user: 'bob', exists: true, set: true, setTurn: 1 });
  const g = board({ st: [none(), set('Barrel Behind the Door', 'Counter'), set('Shift', 'Normal'), none(), none(), none(), none()] });
  const pending = { kind: 'spell', name: 'Ookazi', id: 'o', zone: 'spelltraps', index: 1 };
  const barrel = chain(room({ guestBoard: g }), pending, 'guestBoard', 'Barrel Behind the Door').after.duel.activationAnswer;
  assert.deepEqual([barrel.negated, barrel.reflect], [false, 1]);
  const shift = chain(room({ guestBoard: g }), pending, 'guestBoard', 'Shift').after.duel.activationAnswer;
  assert.deepEqual([shift.negated, shift.retarget.where, shift.retarget.by], [false, 'own', 'bob']);
  // The bot's own effect, answered that way.
  const burn = { steps: [{ do: 'lp', who: 'opponent', amount: -800 }] };
  const run = (effect, answer, theirs = board()) => runEffect({ card: card('Test'), effect, mine: board(), theirs, self: null, me: 'bot', opponent: 'ann', io: { theirField: async () => [0] }, turn: 3, answer });
  const back = await run(burn, { reflect: 1 });
  assert.deepEqual([back.mine.lifePoints, back.theirs.lifePoints], [7200, 8000]);
  const destroy = { steps: [{ do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'graveyard', destroy: true }] };
  const foes = board({ m1: row(mon('Strong', 'ann', { atk: 3000 }), mon('Weak', 'ann', { atk: 100 })) });
  const moved = await run(destroy, { retarget: { where: 'own', name: 'Shift' } }, foes);
  assert.deepEqual(moved.theirs.graveyard.map((c) => c.name), ['Weak']);
});

test('Share the Pain: your opponent chooses the monster they Tribute', () => {
  const steps = parseActions({ ...card('Share the Pain'), desc: 'Tribute 1 monster; make your opponent Tribute 1 monster (for no effect).' }).effects[0].steps;
  assert.deepEqual(steps.map((s) => [!!s.cost, !!s.pick.theirChoice, s.pick.side]), [[true, false, 'mine'], [false, true, 'theirs']]);
});

test('Rank-Up-Magic: the target and its materials go under a monster 1 Rank higher', () => {
  const xyz = (name, level, over = {}) => mon(name, 'ann', { type: 'XYZ Monster', frameType: 'xyz', level, race: 'Aqua', ...over });
  const ark = xyz('Number 101: Silent Honor ARK', 4, { xyzMaterials: [{ id: 'm', name: 'M', user: 'ann' }] });
  const mine = board({ m1: row(ark) });
  const extra = [xyz('Number C101: Silent Honor DARK', 5, { exists: false }), xyz('Number C102: Archfiend Seraph', 5, { exists: false, race: 'Fairy' }), xyz('Number 32: Shark Drake', 5, { exists: false })];
  const names = (card1) => {
    const [first, second] = effects(card1, 'Spell Card')[0].steps;
    const target = candidates({ mine, theirs: board(), step: first })[0];
    assert.equal(target.card.name, ark.name);
    const step = withCount(second, mine, [target], 1);
    return { step, found: candidates({ mine, theirs: board(), extraDeck: extra, step }) };
  };
  const { step, found } = names("Rank-Up-Magic Barian's Force");
  assert.deepEqual(found.map((o) => o.card.name), ['Number C101: Silent Honor DARK']);
  assert.deepEqual(names('Rank-Up-Magic Quick Chaos').found.map((o) => o.card.name), ['Number C101: Silent Honor DARK']);
  assert.equal(names("Rank-Up-Magic Limited Barian's Force").found.length, 2);
  const r = applyStep({ mine, theirs: board(), step, picks: [{ ...found[0], zone: 'taken' }], me: 'ann', opponent: 'bob', turn: 3 });
  const out = r.mine.m1.map((z) => z.card || z).filter((c) => c.exists);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].xyzMaterials.map((m) => m.name), ['M', 'Number 101: Silent Honor ARK']);
  // Then a material of the opponent's goes to it.
  const theirs = board({ m1: row(xyz('Foe', 4, { user: 'bob', xyzMaterials: [{ id: 'x', name: 'X' }] })) });
  const steal = withCount(effects("Rank-Up-Magic Barian's Force", 'Spell Card')[0].steps[2], r.mine, [found[0]], 1);
  const s = applyStep({ mine: r.mine, theirs, step: steal, picks: candidates({ mine: r.mine, theirs, step: steal }), me: 'ann', opponent: 'bob', turn: 3 });
  assert.equal(s.mine.m1.map((z) => z.card || z).find((c) => c.exists).xyzMaterials.length, 3);
  assert.equal(s.theirs.m1[1].xyzMaterials.length, 0);
});

test('Names on the field: Proto-Cyber Dragon there, Harpie Dancer in the graveyard too', () => {
  const proto = { name: 'Proto-Cyber Dragon', type: 'Effect Monster', desc: 'This card\'s name becomes "Cyber Dragon" while on the field.' };
  assert.deepEqual(treatedAs({ ...proto, exists: true }), ['Cyber Dragon']);
  assert.deepEqual(treatedAs({ ...proto, exists: false }), []);
  assert.ok(matchesFilter({ ...proto, exists: true }, { named: 'Cyber Dragon', exactName: true }));
  const dancer = { id: 'hd', name: 'Harpie Dancer', type: 'Effect Monster', desc: 'This card\'s name becomes "Harpie Lady" while on the field or in the GY.' };
  const step = { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { named: 'Harpie Lady', exactName: true }, n: 1 }, to: 'hand' };
  assert.equal(candidates({ mine: board({ graveyard: [dancer] }), theirs: board(), step }).length, 1);
});

test('DNA Surgery and Zombie World change Types, and the printed ones come back', () => {
  const dna = { id: 'dna', name: 'DNA Surgery', type: 'Trap Card', race: 'Continuous', exists: true, desc: 'Activate this card by declaring 1 Monster Type. All face-up monsters on the field become that Type.' };
  const [declare, keep] = effects('DNA Surgery', 'Trap Card', 'Continuous')[0].steps;
  assert.equal(declare.any, true);
  const mine = board({ st: [none(), dna, none(), none(), none(), none(), none()] });
  const kept = applyStep({ mine, theirs: board(), step: withCount(keep, mine, [], 0, 'Insect'), picks: [], self: { zone: 'spelltraps', index: 1, id: 'dna', card: dna } });
  const r = room({ hostBoard: { ...kept.mine, m1: row(mon('A', 'ann'), mon('B', 'ann', { set: true })) }, guestBoard: board({ m1: row(mon('C', 'bob', { race: 'Fiend' })) }) });
  const on = applyDeclaredRule(r);
  assert.deepEqual([on.hostBoard.m1[1].race, on.hostBoard.m1[2].race, on.guestBoard.m1[1].race], ['Insect', 'Warrior', 'Insect']);
  const off = applyDeclaredRule({ ...on, hostBoard: { ...on.hostBoard, st: board().st } });
  assert.deepEqual([off.hostBoard.m1[1].race, off.guestBoard.m1[1].race, off.guestBoard.m1[1].kindWas], ['Warrior', 'Fiend', undefined]);
  const world = { id: 'zw', name: 'Zombie World', type: 'Spell Card', race: 'Field', exists: true, desc: 'All monsters on the field and in the GYs become Zombie monsters. Neither player can Tribute Summon monsters, except Zombie monsters.' };
  const z = applyDeclaredRule(room({ hostBoard: board({ st: [none(), none(), none(), none(), none(), none(), world], graveyard: [mon('G', 'ann', { exists: false })] }), guestBoard: board({ m1: row(mon('C', 'bob')) }) }));
  assert.deepEqual([z.hostBoard.graveyard[0].race, z.guestBoard.m1[1].race], ['Zombie', 'Zombie']);
});

test('"This turn": Evil HERO Infernal Prodigy, Fox Fire and D.D. Survivor in the End Phase', () => {
  const endOf = (name, before, after) => {
    const stamped = applyLeftStamps(before, 'ann', after);
    const end = { ...stamped, duel: { ...stamped.duel, phase: 'end' } };
    return findTriggers(stamped, end, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.name === name);
  };
  const full = { 'Evil HERO Infernal Prodigy': 'Once per turn, during the End Phase, if this card was Tributed this turn to Tribute Summon a "HERO" monster: Draw 1 card.' };
  const prodigy = mon('Evil HERO Infernal Prodigy', 'ann', { desc: full['Evil HERO Infernal Prodigy'] });
  const tribute = (name) => {
    const big = mon(name, 'ann', { level: 7, exists: false });
    const before = room({ hostBoard: board({ m1: row(prodigy), hand: [big] }) });
    const after = room({ hostBoard: board({ m1: row({ ...big, exists: true }), graveyard: [{ ...prodigy, exists: false }] }) });
    return endOf(prodigy.name, before, after).length;
  };
  assert.equal(tribute('Evil HERO Malicious Edge'), 1);
  assert.equal(tribute('Summoned Skull'), 0);
  const survivor = mon('D.D. Survivor', 'ann', { desc: 'x.' });
  const banish = (from) => endOf('D.D. Survivor', room({ hostBoard: from }), room({ hostBoard: board({ banishedZone: [{ ...survivor, exists: false }] }) }));
  const found = banish(board({ m1: row(survivor) }));
  assert.deepEqual(found.map((t) => t.self.zone), ['banished']);
  assert.equal(banish(board({ m1: row({ ...survivor, set: true }) })).length, 0);
  assert.equal(banish(board({ hand: [survivor] })).length, 0);
  assert.equal(leftFits({ left: { turn: 2, to: 'graveyard' } }, { to: 'graveyard' }, { turn: 3 }), false);
});

test('Galaxy-Eyes Photon Dragon: both come back after the Battle Phase, with 500 ATK for each material', () => {
  const ged = { ...mon('Galaxy-Eyes Photon Dragon', 'ann', { atk: 3000, level: 8 }), desc: 'x.' };
  const foe = mon('Foe', 'bob', { type: 'XYZ Monster', xyzMaterials: [{ id: 'a', name: 'a', user: 'bob' }, { id: 'b', name: 'b', user: 'bob' }] });
  const steps = parseActions(ged).effects.find((e) => e.trigger === 'attacks').steps;
  const self = { side: 'mine', zone: 'monsters', index: 1, id: ged.id, card: ged, battled: { side: 'theirs', zone: 'monsters', index: 1, id: foe.id } };
  let mine = board({ m1: row(ged) }), theirs = board({ m1: row(foe) });
  const picks = candidates({ mine, theirs, step: steps[0], self }).map((o) => ({ ...o }));
  let r = applyStep({ mine, theirs, step: steps[0], picks, me: 'ann', opponent: 'bob', turn: 3, self });
  const duel = { turn: 3, turnPlayer: 'ann', phase: 'battle' };
  const step = withCount(steps[1], r.mine, picks, 1);
  const entry = laterEntry(duel, { ...step, gainId: ged.id }, { me: 'ann', ids: laterIds(step, ged, picks), source: ged.name });
  assert.deepEqual([entry.ids, entry.gain], [[ged.id, foe.id], { id: ged.id, atk: 1000 }]);
  r = applyStep({ mine: r.mine, theirs: r.theirs, step: steps[2], picks: candidates({ mine: r.mine, theirs: r.theirs, step: steps[2], self }), me: 'ann', opponent: 'bob', turn: 3, self });
  assert.deepEqual([r.mine.banishedZone.length, r.theirs.banishedZone.length, r.theirs.graveyard.length], [1, 1, 2]);
  const at = (phase) => ({ host: 'ann', opponent: 'bob', hostBoard: r.mine, guestBoard: r.theirs, duel: { ...duel, phase, later: [entry] } });
  const after = applyLaterRule(at('battle'), at('main2'));
  assert.deepEqual([after.hostBoard.m1[1].name, after.hostBoard.m1[1].gained.atk, after.guestBoard.m1[1].name], [ged.name, 1000, 'Foe']);
});

test('Sinister Serpent is banished in the opponent\'s next End Phase; Number 62 comes back with double ATK', () => {
  const serpent = mon('Sinister Serpent', 'ann', { exists: false });
  const steps = parseActions({ ...serpent, desc: 'x.' }).effects[0].steps;
  const duel = { turn: 3, turnPlayer: 'ann', phase: 'standby' };
  const entry = laterEntry(duel, steps[1], { me: 'ann', ids: laterIds(steps[1], serpent, []), source: serpent.name });
  assert.deepEqual([entry.turn, entry.at], [4, 'end']);
  const at = (phase, pile) => room({ hostBoard: board({ [pile]: [serpent] }), duel: { turn: 4, turnPlayer: 'bob', phase, later: [entry] } });
  assert.equal(applyLaterRule(at('main2', 'graveyard'), at('end', 'graveyard')).hostBoard.banishedZone.length, 1);
  assert.equal(applyLaterRule(at('main2', 'hand'), at('end', 'hand')).hostBoard.hand.length, 1);
  const n62 = mon('Number 62', 'ann', { atk: 4000, exists: false });
  const back = laterEntry({ turn: 2, turnPlayer: 'bob' }, { kind: 'revive', doubleAtk: true, whose: 'mine', nth: 2 }, { me: 'ann', ids: ['Number 62'], source: 'Number 62' });
  assert.equal(back.turn, 5);
  const r = (phase) => room({ hostBoard: board({ graveyard: [n62] }), duel: { turn: 5, turnPlayer: 'ann', phase, later: [back] } });
  const done = applyLaterRule(r('draw'), r('standby'));
  assert.deepEqual([done.hostBoard.m1[1].name, done.hostBoard.m1[1].gained.atk], ['Number 62', 4000]);
});

test('Attacks move: Jam Defender, Crystal Beast Amber Mammoth, Astral Barrier', () => {
  const pa = { by: 'bob', attackerIndex: 1, attackerId: 'Foe', targetIndex: 1, targetId: 'Crystal Beast Topaz Tiger', status: 'declared', at: 5 };
  const jam = { ...card('Jam Defender', 'Trap Card', 'Continuous'), user: 'ann', exists: true };
  const amber = mon('Crystal Beast Amber Mammoth', 'ann', { desc: 'When another face-up "Crystal Beast" monster you control is targeted for an attack: You can make this card the attack target instead.' });
  const hostBoard = board({ m1: row(mon('Crystal Beast Topaz Tiger', 'ann'), amber), st: [none(), jam, none(), none(), none(), none(), none()] });
  const at = (pendingAttack) => room({ hostBoard, guestBoard: board({ m1: row(mon('Foe', 'bob')) }), duel: { turn: 4, turnPlayer: 'bob', phase: 'battle', ...(pendingAttack ? { pendingAttack } : {}) } });
  const names = (p) => findTriggers(at(null), at(p), { me: 'ann', board: 'hostBoard' }).map((t) => t.card.name).sort();
  assert.deepEqual(names(pa), ['Crystal Beast Amber Mammoth', 'Jam Defender']);
  assert.deepEqual(names({ ...pa, targetIndex: 2, targetId: amber.id }), ['Jam Defender']);
  assert.deepEqual(names({ ...pa, targetIndex: null, targetId: null }), []);
  const w = redirectWrite(pa, { card: amber, index: 2 })['duel.pendingAttack'];
  assert.deepEqual([w.targetIndex, w.targetId, w.attackerId, w.status], [2, amber.id, 'Foe', 'declared']);
  assert.equal(redirectWrite(pa, null)['duel.pendingAttack'].targetIndex, null);
});

test('Lasting protections: targets, attacks, materials, and effects', () => {
  const pet = mon("Harpie's Pet Phantasmal Dragon", 'ann', { type: 'XYZ Monster', xyzMaterials: [{ id: 'm' }], desc: "3 Level 4 WIND monsters\nThis card's effects can only be applied/resolved while it has Xyz Material. This card can attack your opponent directly. Your opponent cannot target any \"Harpie\" monsters with effects or for attacks." });
  const harpie = mon('Harpie Queen', 'ann');
  const own = (p) => board({ m1: row(p, harpie) });
  const target = (p, byOwner) => canBeTargeted(harpie, { byOwner, board: own(p), other: board() });
  assert.deepEqual([target(pet, false), target(pet, true), target({ ...pet, xyzMaterials: [] }, false)], [false, true, true]);
  assert.equal(lastingAttackProblems(mon('Foe', 'bob'), { mine: board(), theirs: own(pet), target: harpie }).length, 1);
  assert.equal(canBeTargeted(mon('Fusion', 'ann', { untargetableTurn: 3 }), { byOwner: false, board: board(), other: board() }), false);

  const chimera = mon('Scrap Chimera', 'ann', { desc: 'This card cannot be used as a Synchro Material Monster, except for the Synchro Summon of a "Scrap" monster, and all other Synchro Material Monsters must also be "Scrap" monsters.' });
  assert.ok(materialBlock(chimera, 'synchro', { name: 'Stardust Dragon' }));
  assert.equal(materialBlock(chimera, 'synchro', { name: 'Scrap Dragon' }), null);
  assert.equal(otherMaterialProblems([chimera, mon('Junk Synchron', 'ann')], (c) => c.level).length, 1);
  assert.equal(otherMaterialProblems([chimera, mon('Scrap Goblin', 'ann')], (c) => c.level).length, 0);

  const wight = mon('The Lady in Wight', 'ann', { race: 'Zombie', level: 3, desc: 'Face-up Level 3 or lower Zombie-Type monsters on the field, except "The Lady in Wight", cannot be destroyed by battle and are unaffected by Spell/Trap effects.' });
  const skull = mon('Skull Servant', 'ann', { race: 'Zombie', level: 1 });
  const wb = board({ m1: row(wight, skull) });
  assert.ok(lastingProtection(skull, [wb, board()]).noBattleDestroy);
  assert.equal(isUnaffected(skull, { by: { id: 'x', type: 'Trap Card' }, own: wb, other: board() }), true);
  assert.equal(isUnaffected(skull, { by: { id: 'x', type: 'Effect Monster' }, own: wb, other: board() }), false);

  const rocket = mon('Rocket Warrior', 'ann', { desc: 'During your Battle Phase, this card cannot be destroyed by battle and you take no battle damage from attacks involving this card.' });
  const hit = { direct: false, attackerDestroyed: true, targetDestroyed: false, damageToDefender: 0, damageToAttacker: 600 };
  const boards = { attackerBoard: board({ m1: row(rocket) }), defenderBoard: board() };
  const r = applyRestrictions(hit, rocket, mon('Wall', 'bob'), boards);
  assert.deepEqual([r.attackerDestroyed, r.damageToAttacker], [false, 0]);
  assert.equal(inPlay(rocket, { own: boards.attackerBoard, other: board() }).indestructibleByBattle, undefined);

  const token = mon('Doomsday Token', 'ann', { noTributeSummon: { attribute: 'DARK' } });
  assert.equal(tributeBlock(token, 'summon', { name: 'X', attribute: 'DARK' }), null);
  assert.ok(tributeBlock(token, 'summon', { name: 'X', attribute: 'LIGHT' }));
});

test('Number 62 halves its battle damage without Galaxy-Eyes Photon Dragon', () => {
  const n = (mats) => mon('Number 62: Galaxy-Eyes Prime Photon Dragon', 'ann', { type: 'XYZ Monster', xyzMaterials: mats, desc: '2 Level 8 monsters\nAny battle damage this card inflicts to your opponent is halved unless it has "Galaxy-Eyes Photon Dragon" as Xyz Material.' });
  const hit = (mats) => applyRestrictions({ direct: true, damageToDefender: 4000, damageToAttacker: 0 }, n(mats), null, {}).damageToDefender;
  assert.deepEqual([hit([]), hit([{ name: 'Galaxy-Eyes Photon Dragon' }])], [2000, 4000]);
});

test('Every follow-up and retarget entry can be described and read', () => {
  for (const [name, e] of Object.entries(ACTIVATION_RESPONSES)) if (e.then || e.retarget || e.reflect) assert.ok(name && (e.names || e.judged || e.material || e.normalOnly || e.boardNeeds || e.handHas || (e.thenSteps && e.thenSteps.length)), name);
});
