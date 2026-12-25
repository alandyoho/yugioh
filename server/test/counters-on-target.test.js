import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { substituteFor } from '../shared/substitutes.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const up = (c, user = 'ann', extra = {}) => ({ ...c, exists: true, set: false, defensePosition: false, user, ...extra });

const APPRENTICE = { id: 9156135, name: 'Apprentice Magician', type: 'Effect Monster', race: 'Spellcaster', attribute: 'DARK', level: 2, atk: 400, def: 800, desc: 'If this card is Summoned: Target 1 face-up card on the field that you can place a Spell Counter on; place 1 Spell Counter on that target. If this card is destroyed by battle: You can Special Summon 1 Level 2 or lower Spellcaster monster from your Deck in face-down Defense Position.' };
const LIBRARY = { id: 70791313, name: 'Royal Magical Library', type: 'Effect Monster', race: 'Spellcaster', attribute: 'LIGHT', level: 4, atk: 0, def: 2000, desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves (max. 3). You can remove 3 Spell Counters from this card; draw 1 card.' };
const REFLECTOR = { id: 61844784, name: 'Magic Reflector', type: 'Spell Card', race: 'Normal', desc: 'Target 1 face-up Spell Card you control; place 1 counter on it. If it would ever be destroyed, remove the counter instead.' };
const BREAKER = { id: 71413901, name: 'Breaker the Magical Warrior', type: 'Effect Monster', race: 'Spellcaster', attribute: 'DARK', level: 4, atk: 1600, def: 1000, desc: 'If this card is Normal Summoned: Place 1 Spell Counter on it (max. 1). Gains 300 ATK for each Spell Counter on it. You can remove 1 Spell Counter from this card, then target 1 Spell/Trap on the field; destroy that target.' };
const CELTIC = { id: 91152256, name: 'Celtic Guardian', type: 'Normal Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1400, def: 1200, desc: 'An elf.' };
const FIELD_SPELL = { id: 5, name: 'Some Continuous Spell', type: 'Spell Card', race: 'Continuous', desc: 'Nothing.' };

test('Apprentice Magician: when Summoned, a Spell Counter on a card that can have them', () => {
  const p = parseActions(APPRENTICE);
  assert.equal(p.left.length, 0);
  const effect = p.effects.find((e) => e.trigger === 'summoned');
  assert.ok(effect, 'its Summon effect reads');
  const mine = board(); mine.m1[1] = up(APPRENTICE); mine.m1[2] = up(LIBRARY, 'ann', { counters: 1 }); mine.m1[3] = up(CELTIC);
  const theirs = board(); theirs.m1[1] = up(LIBRARY, 'bob', { counters: 3 });
  const step = effect.steps[0];
  const options = candidates({ mine, theirs, step });
  assert.deepEqual(options.map((o) => `${o.side}:${o.card.name}`), ['mine:Royal Magical Library'], 'not Celtic Guardian, not a full Library');
  const r = applyStep({ mine, theirs, step, picks: options, me: 'ann', opponent: 'bob', turn: 3 });
  assert.equal(r.mine.m1[2].counters, 2);
});

test('"Place 1 Spell Counter on it" with no target is still this card (Breaker)', () => {
  const effect = parseActions(BREAKER).effects[0];
  assert.equal(effect.steps[0].do, 'counter');
  assert.equal(effect.steps[0].pick, undefined);
});

test('Magic Reflector: its counter is removed instead of the Spell being destroyed', () => {
  const p = parseActions(REFLECTOR);
  assert.equal(p.left.length, 0);
  const step = p.effects[0].steps[0];
  assert.equal(step.shield, true);
  const mine = board(); mine.st[2] = up(FIELD_SPELL);
  const options = candidates({ mine, theirs: board(), step });
  assert.deepEqual(options.map((o) => o.card.name), ['Some Continuous Spell']);
  const r = applyStep({ mine, theirs: board(), step, picks: options, me: 'ann', opponent: 'bob', turn: 3 });
  const spell = r.mine.st[2];
  assert.equal(spell.counters, 1);
  assert.ok(substituteFor({ hostBoard: r.mine }, { board: 'hostBoard', zone: 'spelltraps', index: 2 }, spell, 'effect'));
  assert.equal(substituteFor({ hostBoard: r.mine }, { board: 'hostBoard', zone: 'spelltraps', index: 2 }, { ...spell, counters: 0 }, 'effect'), null, 'no counter left: destroyed as usual');
});

test('Magical Plant Mandragola: a Spell Counter on every face-up card that can have one', () => {
  const MANDRAGOLA = { id: 7802006, name: 'Magical Plant Mandragola', type: 'Flip Effect Monster', race: 'Plant', attribute: 'DARK', level: 2, atk: 500, def: 200, desc: 'FLIP: Place 1 Spell Counter on each face-up card on the field that you can place a Spell Counter on.' };
  const effect = parseActions(MANDRAGOLA).effects[0];
  assert.equal(effect.trigger, 'flip');
  const mine = board(); mine.m1[1] = up(MANDRAGOLA); mine.m1[2] = up(LIBRARY); mine.m1[3] = up(CELTIC);
  const theirs = board(); theirs.m1[1] = up(BREAKER, 'bob');
  const options = candidates({ mine, theirs, step: effect.steps[0] });
  assert.deepEqual(options.map((o) => o.card.name).sort(), ['Breaker the Magical Warrior', 'Royal Magical Library']);
});
