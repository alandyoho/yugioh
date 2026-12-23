import test from 'node:test';
import assert from 'node:assert/strict';
import { battleStats, parseBattleEffects, currentStats } from '../shared/stats.js';
import { findBattleTricks, useBattleTrick } from '../shared/battle-tricks.js';

const empty = () => ({ card: { exists: false } });
const board = (m1 = {}, st = {}, hand = [], extra = {}) => ({
  m1: [0, 1, 2, 3, 4, 5].map((i) => m1[i] || empty()),
  st: [0, 1, 2, 3, 4, 5, 6].map((i) => st[i] || empty()),
  hand, graveyard: [], banishedZone: [], lifePoints: 8000, ...extra,
});
const monster = (name, atk, def, more = {}) => ({ exists: true, id: name.length * 7 + atk, name, atk, def, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', desc: '', ...more });
const SKYSCRAPER = { exists: true, id: 63035430, name: 'Skyscraper', type: 'Spell Card', race: 'Field', desc: 'If an "Elemental HERO" monster attacks a monster that has a higher ATK, the attacking monster gains 1000 ATK during damage calculation only.' };
const HONEST = { id: 37742478, name: 'Honest', type: 'Effect Monster', frameType: 'effect', race: 'Fairy', attribute: 'LIGHT', atk: 1100, def: 1900, desc: 'During your Main Phase: You can return this face-up card from the field to the hand. During the Damage Step, when a LIGHT monster you control battles (Quick Effect): You can send this card from your hand to the GY; that monster gains ATK equal to the ATK of the opponent\'s monster it is battling, until the end of this turn.' };
const BATTLE_FUSION = { id: 6958, name: 'Battle Fusion', type: 'Spell Card', race: 'Quick-Play', desc: 'When an attack is declared involving a Fusion Monster you control and an opponent\'s monster: That monster you control gains ATK equal to the ATK of the opponent\'s monster, until the end of the Damage Step.' };

const room = (hostBoard, guestBoard, pending) => ({ host: 'me', opponent: 'them', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'me', phase: 'battle', pendingAttack: pending } });
const attack = (a, t, aId, tId) => ({ by: 'me', status: 'declared', attackerIndex: a, attackerId: aId, targetIndex: t, targetId: tId });

test('Skyscraper adds 1000 ATK only when a HERO attacks a stronger monster', () => {
  assert.equal(parseBattleEffects(SKYSCRAPER).length, 1);
  const shining = monster('Elemental HERO The Shining', 2600, 2100, { frameType: 'fusion', type: 'Fusion Monster' });
  const blue = monster('Blue-Eyes White Dragon', 3000, 2500, { type: 'Normal Monster', frameType: 'normal', race: 'Dragon' });
  const r = room(board({ 1: shining }, { 6: SKYSCRAPER }), board({ 2: blue }), null);
  const b = battleStats(r, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 2 });
  assert.equal(b.attacker.atk, 3600);
  assert.deepEqual(b.attacker.battleChanges, [{ name: 'Skyscraper', atk: 1000, def: 0 }]);
  assert.equal(b.target.atk, 3000);
  // It isn't a lasting change, and not against a weaker monster.
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 2600);
  const weak = monster('Kuriboh', 300, 200);
  const r2 = room(board({ 1: shining }, { 6: SKYSCRAPER }), board({ 2: weak }), null);
  assert.equal(battleStats(r2, { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: 2 }).attacker.atk, 2600);
});

test('Honest and Battle Fusion are offered in the Damage Step and add the opponent\'s ATK', () => {
  const shining = monster('Elemental HERO The Shining', 2600, 2100, { frameType: 'fusion', type: 'Fusion Monster' });
  const blue = monster('Blue-Eyes White Dragon', 3000, 2500, { type: 'Normal Monster', frameType: 'normal', race: 'Dragon' });
  const r = room(board({ 1: shining }, {}, [HONEST, BATTLE_FUSION]), board({ 2: blue }), attack(1, 2, shining.id, blue.id));
  const options = findBattleTricks(r, 'attacker');
  assert.deepEqual(options.map((o) => o.card.name), ['Honest', 'Battle Fusion']);
  assert.equal(options[0].trick.atk, 3000);
  const used = useBattleTrick(r, 'attacker', options[1], 'me');
  assert.equal(used.boardName, 'hostBoard');
  assert.deepEqual(used.board.hand.map((c) => c.name), ['Honest']);
  assert.equal(used.board.graveyard[0].name, 'Battle Fusion');
  assert.equal(used.boosts[0].until, 'attack');
  const after = { ...r, hostBoard: used.board, duel: { ...r.duel, boosts: used.boosts } };
  assert.equal(currentStats(after, 'hostBoard', 1).atk, 5600);
  // The defender can't use Battle Fusion from the hand (a Quick-Play on the opponent's turn), but its LIGHT Blue-Eyes can take Honest;
  // the attacker's DARK monster can't.
  const dark = monster('Dark Magician', 2500, 2100, { attribute: 'DARK', type: 'Normal Monster', frameType: 'normal' });
  const r3 = room(board({ 1: dark }), board({ 2: blue }, {}, [HONEST, BATTLE_FUSION]), attack(1, 2, dark.id, blue.id));
  assert.deepEqual(findBattleTricks(r3, 'attacker'), []);
  assert.deepEqual(findBattleTricks(r3, 'defender').map((o) => [o.card.name, o.trick.atk]), [['Honest', 2500]]);
  // No tricks against a direct attack.
  const r4 = room(board({ 1: shining }, {}, [HONEST]), board(), { ...attack(1, null, shining.id, null), targetIndex: null });
  assert.deepEqual(findBattleTricks(r4, 'attacker'), []);
});
