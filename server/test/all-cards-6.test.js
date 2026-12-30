// Batch 52 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { simpleBattle, simpleDirect } from '../shared/simple-rules.js';
import { fewerTributes } from '../shared/lasting-rules.js';
import { applyRestrictions } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
// The phone's code (src/utils/tribute.js) is next to the server in the repository, not on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const { tributeWorth } = tribute || {};

let id = 9000;
const card = (name, more = {}) => ({ id: ++id, uid: `a${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const trap = (name) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', set: true });

test('Morphtransition changes the attacked monster, not the attacker', () => {
  const mine = card('Morphtronic Celfon'), foe = card('Foe', { user: 'kaiba' });
  const before = room(board({ m: [mine], s: [trap('Morphtransition')] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' });
  const after = structuredClone(before);
  after.duel.pendingAttack = { by: 'kaiba', attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, attackerName: foe.name, targetId: mine.id, targetUid: mine.uid, targetIndex: 1, status: 'declared' };
  const [found] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Morphtransition');
  assert.ok(found, 'offered');
  const picks = candidates({ mine: after.hostBoard, theirs: after.guestBoard, step: found.effect.steps[1], self: found.self });
  assert.deepEqual(picks.map((p) => [p.side, p.card.name]), [['mine', 'Morphtronic Celfon']]);
});

test('Infernity Force needs an empty hand', () => {
  const offered = (hand) => {
    const mine = card('Infernity Beast'), foe = card('Foe', { user: 'kaiba' });
    const before = room(board({ m: [mine], s: [trap('Infernity Force')], hand }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' });
    const after = structuredClone(before);
    after.duel.pendingAttack = { by: 'kaiba', attackerId: foe.id, attackerIndex: 1, attackerName: foe.name, targetId: mine.id, targetIndex: 1, status: 'declared' };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Infernity Force').length;
  };
  assert.deepEqual([offered([]), offered([card('A', { exists: false })])], [1, 0]);
});

test('Brotherhood of the Fire Fist - Snake answers a Fire Formation card going to your graveyard', () => {
  const offered = (name) => {
    const f = card(name, { type: 'Spell Card', frameType: 'spell', race: 'Continuous' });
    const before = room(board({ m: [card('Brotherhood of the Fire Fist - Snake')], s: [f] }), board());
    const after = structuredClone(before);
    after.hostBoard.st[1] = gone; after.hostBoard.graveyard = [{ ...f, exists: false }];
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => /Snake/.test(t.card.name)).length;
  };
  assert.deepEqual([offered('Fire Formation - Tenki'), offered('Swords')], [1, 0]);
});

test('Photon Circle halves its own controller\'s battle damage; Abrolhos destroys nothing by battle', () => {
  const circle = card('Photon Circle'), foe = card('Foe'), big = card('Blackwing - Abrolhos the Megaquake');
  assert.equal(simpleBattle({ damageToAttacker: 1000, damageToDefender: 0 }, circle, foe).damageToAttacker, 500);
  assert.equal(simpleBattle({ damageToAttacker: 0, damageToDefender: 1000 }, foe, circle).damageToDefender, 500);
  assert.equal(simpleBattle({ damageToAttacker: 0, damageToDefender: 1000 }, circle, foe).damageToDefender, 1000);
  assert.deepEqual([simpleBattle({ targetDestroyed: true }, big, foe).targetDestroyed, simpleBattle({ attackerDestroyed: true }, foe, big).attackerDestroyed, simpleBattle({ attackerDestroyed: true }, big, foe).attackerDestroyed], [false, false, true]);
});

test('Infernity Archer attacks directly only with an empty hand', () => {
  const a = card('Infernity Archer'), other = board({ m: [card('Foe')] });
  assert.deepEqual([[], [card('A')]].map((hand) => !!simpleDirect(a, { own: board({ m: [a], hand }), other })), [true, false]);
});

test('Hazy Pillar and Amarylease: 1 less Tribute, only for the player who has it', () => {
  const pillar = card('Hazy Pillar', { type: 'Spell Card', race: 'Continuous', desc: 'You can Normal Summon "Hazy Flame" monsters for 1 less Tribute.' });
  const r = room(board({ s: [pillar] }), board()), hazy = card('Hazy Flame Sphynx', { level: 6 });
  assert.deepEqual([fewerTributes(r, hazy, 'hostBoard'), fewerTributes(r, hazy, 'guestBoard'), fewerTributes(r, card('Summoned Skull'), 'hostBoard')], [1, 0, 0]);
  const locked = (turn) => room(board(), board(), { locks: [{ kind: 'lessTribute', by: 'yugi', turn }] });
  assert.deepEqual([fewerTributes(locked(3), hazy, 'hostBoard'), fewerTributes(locked(3), hazy, 'guestBoard'), fewerTributes(locked(2), hazy, 'hostBoard')], [1, 0, 0]);
});

test('Galactic Charity: the damage the other player takes this turn is halved', () => {
  const before = room(board(), board(), { locks: [{ by: 'yugi', turn: 3, kind: 'halfDamage', source: 'Galactic Charity' }] });
  const hit = (b, n) => ({ ...before, [b]: { ...before[b], lifePoints: 8000 - n } });
  const left = (b, n, writer) => applyRoomRules(before, hit(b, n), { writer })[b].lifePoints;
  assert.equal(left('guestBoard', 1000, 'yugi'), 7500);
  assert.equal(left('hostBoard', 1000, 'kaiba'), 7000, 'not your own');
  assert.equal(left('guestBoard', 1000, 'kaiba'), 7000, 'LP they pay themselves still go');
});

test('Black-Winged Strafe reaches face-up and Set Defense Position monsters, not Attack Position', () => {
  const step = parseActions(card('Black-Winged Strafe', { type: 'Spell Card', race: 'Normal' })).effects[0].steps[1];
  const theirs = board({ m: [card('Attack'), card('Defense', { defensePosition: true }), card('Hidden', { set: true, defensePosition: true })] });
  assert.deepEqual(candidates({ mine: board(), theirs, step }).map((x) => x.card.name), ['Defense', 'Hidden']);
});

test('Saambell Summons only a monster with its own Level', () => {
  const me = card('Saambell the Summoner', { level: 2 }), self = { side: 'mine', zone: 'monsters', index: 1, id: me.id, uid: me.uid, card: me };
  const mine = board({ m: [me], hand: [card('Two', { level: 2, exists: false }), card('Four', { exists: false })] });
  const { steps } = parseActions(me).effects[0];
  const lastPicks = candidates({ mine, theirs: board(), step: steps[0], self });
  const now = withCount(steps[1], mine, lastPicks, 0, null, { theirs: board(), self });
  assert.deepEqual(candidates({ mine, theirs: board(), step: now, self }).map((x) => x.card.name), ['Two']);
});

const declares = (attacker, target, by) => {
  const mineAttacks = by === 'yugi', a = { ...attacker, user: by }, t = { ...target, user: mineAttacks ? 'kaiba' : 'yugi' };
  return { a, t, mine: mineAttacks ? a : t, foe: mineAttacks ? t : a, attack: { by, attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, attackerName: a.name, targetId: t.id, targetUid: t.uid, targetIndex: 1, status: 'declared' } };
};
const offeredOn = (name, attacker, target, by) => {
  const d = declares(attacker, target, by);
  const before = room(board({ m: [d.mine], s: [trap(name)] }), board({ m: [d.foe] }), { phase: 'battle', turnPlayer: by });
  const after = structuredClone(before);
  after.duel.pendingAttack = d.attack;
  return { after, found: findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name) };
};

test('Karakuri Showdown Castle turns the monster a Karakuri attacks', () => {
  const field = (attacker, target, by) => {
    const d = declares(attacker, target, by);
    const before = room(board({ m: [d.mine], s: [card('Karakuri Showdown Castle', { type: 'Spell Card', race: 'Field' })] }), board({ m: [d.foe] }), { phase: 'battle', turnPlayer: by });
    const after = structuredClone(before);
    after.duel.pendingAttack = d.attack;
    const [hit] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => /Castle/.test(t.card.name));
    return hit ? candidates({ mine: after.hostBoard, theirs: after.guestBoard, step: hit.effect.steps[0], self: hit.self }).map((x) => [x.side, x.card.name]) : null;
  };
  assert.deepEqual(field(card('Karakuri Barrel'), card('Foe'), 'yugi'), [['theirs', 'Foe']]);
  assert.equal(field(card('Other'), card('Foe'), 'yugi'), null);
  assert.equal(field(card('Karakuri Barrel'), card('Foe', { set: true }), 'yugi'), null);
});

test('Mirage Tube: a face-up monster of yours is attacked', () => {
  const n = (over, by) => offeredOn('Mirage Tube', card('A', by === 'yugi' ? over : {}), card('B', by === 'yugi' ? {} : over), by).found.length;
  assert.deepEqual([n({}, 'kaiba'), n({ set: true }, 'kaiba'), n({}, 'yugi')], [1, 0, 0]);
});

test('Call of the Reaper: only a Special Summon from your own graveyard', () => {
  const offered = (from, own) => {
    const c = card('Zombie'), before = room(board({ s: [trap('Call of the Reaper')], graveyard: from === 'graveyard' && own ? [{ ...c, exists: false }] : [], hand: from === 'hand' ? [{ ...c, exists: false }] : [] }), board({ graveyard: own ? [] : [{ ...c, exists: false }] }));
    const after = structuredClone(before);
    after.hostBoard.graveyard = []; after.hostBoard.hand = []; after.guestBoard.graveyard = [];
    after[own ? 'hostBoard' : 'guestBoard'].m1[1] = { ...c, user: own ? 'yugi' : 'kaiba', specialSummoned: true, summonedTurn: 3 };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => /Reaper/.test(t.card.name)).length;
  };
  assert.deepEqual([offered('graveyard', true), offered('hand', true), offered('graveyard', false)], [1, 0, 0]);
});

test('Butterspy Protection halves the damage you take this turn', () => {
  const before = room(board(), board(), { locks: [{ by: 'yugi', turn: 3, kind: 'halfDamageMine' }] });
  const left = (b, writer) => applyRoomRules(before, { ...before, [b]: { ...before[b], lifePoints: 7000 } }, { writer })[b].lifePoints;
  assert.deepEqual([left('hostBoard', 'kaiba'), left('guestBoard', 'yugi')], [7500, 7000]);
});

test('Vertical Landing: one Token for each monster Tributed', () => {
  const v = card('Vertical Landing', { type: 'Spell Card', race: 'Quick-Play' });
  const { steps } = parseActions(v).effects[0];
  const now = withCount(steps[1], board(), [], 2, null, {});
  assert.equal(applyStep({ mine: board(), theirs: board(), step: now, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3 }).mine.m1.filter((c) => c && (c.card || c).exists).length, 2);
});

test('Darklord Edeh Arae pierces only once revived', () => {
  const desc = 'If this card is Special Summoned from the Graveyard, it gains this effect. ● If this card attacks a Defense Position monster, inflict piercing battle damage to your opponent.';
  const hit = (more) => applyRestrictions({ damageToDefender: 0, damageToAttacker: 0, targetDestroyed: true, notes: [], defending: true }, card('Darklord Edeh Arae', { atk: 2300, desc, ...more }), card('Wall', { defensePosition: true, def: 1000 }), {}).damageToDefender;
  assert.deepEqual([hit({}), hit({ specialSummoned: true, summonedFrom: 'graveyard' })], [0, 1300]);
});

test('one Tribute is enough when it is the right monster', { skip: !tribute }, () => {
  const by = (what) => card('Big', { level: 8, desc: `You can Tribute Summon this card in face-up Attack Position by Tributing 1 ${what} monster.` });
  const worth = (what, tribute) => tributeWorth(tribute, by(what));
  assert.deepEqual([worth('"Steelswarm"', card('Steelswarm Scout')), worth('"Steelswarm"', card('Kuriboh')), worth('"Steelswarm"', card('Steelswarm Scout', { set: true }))], [2, 1, 1]);
  assert.deepEqual([worth('Reptile-Type "Worm"', card('Worm Apocalypse', { race: 'Reptile' })), worth('Reptile-Type "Worm"', card('Worm Drake'))], [2, 1]);
  const lizard = card('Phantom Beast Rock-Lizard', { level: 7, desc: 'If you\'re Tributing a "Phantom Beast" monster or "Gazelle the King of Mythical Beasts", this card can be Normal Summoned with 1 Tribute.' });
  assert.deepEqual(['Phantom Beast Cross-Wing', 'Gazelle the King of Mythical Beasts', 'Kuriboh'].map((n) => tributeWorth(card(n), lizard)), [2, 2, 1]);
});

test('Automatic Laser only answers an opponent\'s Summon of 1000 or more ATK', () => {
  const offered = (atk, side) => {
    const c = card('New', { atk, user: side === 'guestBoard' ? 'kaiba' : 'yugi', specialSummoned: true, summonedTurn: 3 });
    const before = room(board({ s: [trap('Automatic Laser')] }), board()), after = structuredClone(before);
    after[side].m1[1] = c;
    const hits = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Automatic Laser');
    if (hits[0]) assert.deepEqual(candidates({ mine: after.hostBoard, theirs: after.guestBoard, step: hits[0].effect.steps[1], self: hits[0].self }).map((x) => x.card.name), ['New']);
    return hits.length;
  };
  assert.deepEqual([offered(1000, 'guestBoard'), offered(900, 'guestBoard'), offered(1000, 'hostBoard')], [1, 0, 0]);
});

test('Reptilianne Poison: the same monster it turns has its ATK reduced to 0', () => {
  const { steps } = parseActions(card('Reptilianne Poison', { type: 'Spell Card', race: 'Normal' })).effects[0];
  const theirs = board({ m: [card('Attack'), card('Hidden', { set: true, defensePosition: true, user: 'kaiba' })] });
  const picks = candidates({ mine: board(), theirs, step: steps[0] });
  assert.deepEqual(picks.map((p) => p.card.name), ['Hidden']);
  const turned = applyStep({ mine: board(), theirs, step: steps[0], picks, me: 'yugi', opponent: 'kaiba', turn: 3 }).theirs.m1[2];
  assert.deepEqual([!!(turned.card || turned).set, !!(turned.card || turned).defensePosition], [false, false]);
});
