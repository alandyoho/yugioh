// The practice bot weighing every effect on its cards, passive Spells, and cards that need the other
// player's choice (scripts/bot-brain.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { effectsNow, choosePassive, equipTargets, planEffect, runEffect, valueOf } from '../scripts/bot-brain.js';
import { parseActions } from '../shared/card-actions.js';

let n = 1;
const E = () => ({ card: { exists: false } });
const mon = (name, atk = 1500, more = {}) => ({ id: `m${n++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def: 1000, desc: '', exists: true, set: false, defensePosition: false, user: 'bot', ...more });
const spell = (name, desc, race = 'Normal', more = {}) => ({ id: `s${n++}`, name, type: 'Spell Card', race, desc, exists: false, user: 'bot', ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [E(), ...Array.from({ length: 5 }, (_, i) => m[i] || E())], st: [E(), ...Array.from({ length: 6 }, (_, i) => s[i] || E())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, ...rest });
const names = (list) => list.map((c) => c && c.name).filter(Boolean);

test('only effects whose condition is true, that nothing else sets off', () => {
  const ctx = (mine, theirs = board()) => ({ mine, theirs, turn: 3 });
  const ceiling = spell('Needle Ceiling', 'When there are 4 or more monsters on the field: Destroy all face-up monsters on the field.');
  const many = board({ m: [mon('a')] }), crowd = board({ m: [mon('b'), mon('c'), mon('d')] });
  assert.equal(effectsNow(ceiling, 'spelltraps', ctx(many)).length, 0);
  assert.equal(effectsNow(ceiling, 'spelltraps', ctx(many, crowd)).length, 1);
  const answer = mon('Answerer', 1000, { desc: "When an opponent's monster declares an attack: You can destroy 1 card on the field." });
  assert.equal(effectsNow(answer, 'monsters', ctx(board({ m: [answer] }))).length, 0, 'not in its own Main Phase');
  const shooter = mon('Shooter', 1000, { desc: 'Once per turn: You can destroy 1 monster your opponent controls.' });
  assert.equal(effectsNow(shooter, 'monsters', ctx(board({ m: [shooter] }))).length, 1);
});

test('a monster\'s own effect is planned, and worth more against a stronger monster', async () => {
  const shooter = mon('Shooter', 1000, { desc: 'Once per turn: You can destroy 1 monster your opponent controls.' });
  const plan = (atk) => { const mine = board({ m: [shooter] }); const [effect] = effectsNow(shooter, 'monsters', { mine, theirs: board(), turn: 3 }); return planEffect({ card: shooter, effect, mine, theirs: board({ m: [mon('Foe', atk, { user: 'me' })] }), self: { side: 'mine', zone: 'monsters', index: 1, id: shooter.id, card: shooter }, me: 'bot', opponent: 'me' }); };
  assert.ok((await plan(3000)).gain > (await plan(1000)).gain);
});

test('Equip, Field and Continuous Spells: where they help, and only where they may go', () => {
  const axe = spell('Axe', 'The equipped monster gains 1000 ATK.', 'Equip'), machine = spell('7', 'Equip only to a Machine monster. It gains 700 ATK.', 'Equip');
  const warrior = mon('W', 1500), robot = mon('R', 1200, { race: 'Machine' });
  assert.deepEqual(equipTargets(machine, { mine: board({ m: [warrior, robot] }), theirs: board() }).map((t) => t.card.name), ['R']);
  const pick = (hand, m, foe = []) => choosePassive({ mine: board({ hand, m }), theirs: board({ m: foe }) });
  assert.equal(pick([axe], [warrior]).equip.card.name, 'W');
  assert.equal(pick([axe], []), null, 'nothing to equip');
  assert.equal(pick([machine], [warrior]), null);
  const field = spell('Sogen', 'All Warrior monsters on the field gain 500 ATK.', 'Field');
  assert.equal(pick([field], [warrior]).slot, 6);
  assert.equal(pick([field], [], [mon('F', 1500, { user: 'me' })]), null, 'it would only help the other player');
  assert.equal(choosePassive({ mine: board({ hand: [axe], m: [warrior] }), theirs: board(), allowed: () => false }), null);
});

test('Painful Choice: it shows its best 5, and keeps the one the other player chose', async () => {
  const card = spell('Painful Choice', 'x', 'Normal', { exists: true });
  const [effect] = parseActions(card).effects;
  const deck = [1, 2, 3, 4, 5, 6].map((k) => mon(`D${k}`, k * 500, { exists: false }));
  const decks = { mainDeck: [...deck] }, shown = [];
  const io = { take: async (pile, c) => { const i = decks.mainDeck.findIndex((x) => x.id === c.id); return decks.mainDeck.splice(i, 1)[0]; }, theirOption: async (options) => { shown.push(...options); return options.indexOf('D2'); } };
  const r = await runEffect({ card, effect, mine: board({ s: [card] }), theirs: board(), self: { side: 'mine', zone: 'spelltraps', index: 1, id: card.id, card }, me: 'bot', opponent: 'me', io, decks, turn: 3 });
  assert.deepEqual([...shown].sort(), ['D2', 'D3', 'D4', 'D5', 'D6']);
  assert.deepEqual(names(r.mine.hand), ['D2']);
  assert.equal(r.mine.graveyard.length, 4);
});

test('The Shallow Grave: planned with your best answer, and done with what you really did', async () => {
  const card = spell('The Shallow Grave', 'x', 'Normal', { exists: true });
  const [effect] = parseActions(card).effects;
  const self = { side: 'mine', zone: 'spelltraps', index: 1, id: card.id, card };
  const mine = board({ s: [card], graveyard: [mon('Mine', 2000, { exists: false })] }), theirs = board({ graveyard: [mon('Yours', 2500, { exists: false, user: 'me' })] });
  const plan = await planEffect({ card, effect, mine: structuredClone(mine), theirs: structuredClone(theirs), self, me: 'bot', opponent: 'me' });
  assert.equal(names(plan.after.theirs.m1)[0], 'Yours');
  assert.ok(plan.gain < 300, 'a better monster for you: not worth it');
  let asked = null;
  const io = { take: async () => null, theirStep: async (step, live) => { asked = names(live.mine.m1); return { mine: live.mine, theirs: live.theirs }; } };
  const r = await runEffect({ card, effect, mine, theirs, self, me: 'bot', opponent: 'me', io, turn: 3 });
  assert.deepEqual(asked, ['Mine'], 'its own half is on the board when you are asked');
  assert.equal(names(r.theirs.m1).length, 0);
});

test('a board is valued with the ATK its monsters have now', () => {
  const m = mon('M', 1000), axe = { ...spell('Axe', 'The equipped monster gains 1000 ATK.', 'Equip'), exists: true, spent: true, equippedTo: { board: 'guestBoard', index: 1, id: m.id } };
  assert.equal(valueOf(board({ m: [m], s: [axe] }), board()) - valueOf(board({ m: [m] }), board()), 1000);
});
