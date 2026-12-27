import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 9100;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, desc: '', id: nextId++, exists: true, user, ...extra });
const room = (phase = 'main1') => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase, log: [], startedAt: 1 } });

const TIGER = 'When this card is Tribute Summoned by Tributing a Dragon monster: You can target up to 2 Set Spell/Trap Cards your opponent controls; destroy those targets.';
test('Tiger Dragon: its effect is offered only when a Dragon was Tributed', () => {
  const p = parseActions({ name: 'x', type: 'Effect Monster', race: 'Dragon', desc: TIGER, level: 6 });
  assert.deepEqual(p.left, []);
  assert.equal(p.effects[0].tributeRace, 'Dragon');
  const run = (race) => {
    const before = room();
    before.hostBoard.m1[1] = mon('Fodder', 'ann', { race });
    const tiger = mon('Tiger Dragon', 'ann', { race: 'Dragon', level: 6, desc: TIGER });
    before.hostBoard.hand = [tiger];
    const after = structuredClone(before);
    after.hostBoard.hand = [];
    after.hostBoard.m1[1] = blank();
    after.hostBoard.graveyard = [{ ...before.hostBoard.m1[1], exists: false }];
    after.hostBoard.m1[2] = { ...tiger, summonedTurn: 3, tributeSummoned: true };
    after.duel.normalSummon = { by: 'ann', turn: 3, id: tiger.id, name: 'Tiger Dragon' };
    return findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.name === 'Tiger Dragon');
  };
  assert.equal(run('Dragon').length, 1);
  assert.equal(run('Warrior').length, 0);
});

const BEHEMOTH = 'During the End Phase, if this card is in the GY because it was destroyed on the field and sent there this turn: You can Special Summon this card, but its ATK/DEF become 1000. You can only use this effect of "Twin-Headed Behemoth" once per Duel.';
test('Twin-Headed Behemoth: from the graveyard in the End Phase it was destroyed, with 1000 ATK/DEF', () => {
  const p = parseActions({ name: 'Twin-Headed Behemoth', type: 'Effect Monster', race: 'Dragon', desc: BEHEMOTH });
  assert.deepEqual(p.left, []);
  const e = p.effects[0];
  assert.deepEqual(e.from, ['graveyard']);
  assert.equal(e.destroyedThisTurn, true);
  const end = (destroyedTurn) => {
    const before = room('main2');
    before.hostBoard.graveyard = [mon('Twin-Headed Behemoth', 'ann', { exists: false, race: 'Dragon', desc: BEHEMOTH, atk: 1500, def: 1200, ...(destroyedTurn ? { destroyedTurn } : {}) })];
    const after = structuredClone(before);
    after.duel.phase = 'end';
    return findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.name === 'Twin-Headed Behemoth');
  };
  assert.equal(end(3).length, 1);
  assert.equal(end(2).length, 0, 'destroyed an earlier turn');
  assert.equal(end(null).length, 0, 'sent, not destroyed');
  // The Summon gives it 1000 ATK and DEF.
  const mine = board();
  mine.graveyard = [mon('Twin-Headed Behemoth', 'ann', { exists: false, atk: 1500, def: 1200 })];
  const step = e.steps[0];
  const self = { side: 'mine', zone: 'graveyard', index: 0, id: mine.graveyard[0].id, card: mine.graveyard[0] };
  const r = applyStep({ mine, theirs: board(), step, picks: candidates({ mine, theirs: board(), step, self }), me: 'ann', opponent: 'bob', turn: 3, self });
  const up = r.mine.m1.map((s) => (s && s.card ? s.card : s)).find((c) => c && c.exists);
  assert.equal(up.originalAtk, 1000);
  assert.equal(up.originalDef, 1000);
});
