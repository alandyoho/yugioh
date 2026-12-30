// Round 61: phases skipped or conducted twice, the other player's Extra Deck, and questions to them.
import { pick, move, destroy, spell, effect, once, some, MOVED_N } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const lock = (kind, turns, say, more = {}) => ({ do: 'turnLock', kind, turns, say, ...more });
const theirTop = (mode, say, more = {}) => ({ do: 'theirTop', mode, say, ...more });
const die = { do: 'die', unless: [] };

const LAW = 'Skip your next Standby Phase.';
const lawbook = (turns, timing) => spell(LAW, [lock('skipStandby', turns, 'Skip your next Standby Phase')], { timing });

const REPORT = 'FLIP: Destroy all of your opponent\'s face-up "Swords of Revealing Light" on the field. If you do, you can conduct your Battle Phase twice this turn (or your next turn, during your opponent\'s turn).';

const theySend = (n) => ({ do: 'theirStep', step: move(pick('extraDeck', 'mine', CARD, { n }), GY, { say: `Send ${n === 1 ? '1 card' : `${n} cards (or all you have)`} from your Extra Deck to the Graveyard` }), say: `Your opponent sends ${n === 1 ? '1 card' : `up to ${n} cards`} from their Extra Deck to the Graveyard` });
const avenger = (foeRanks, words, steps) => effect(`When this card is destroyed by battle with an Xyz Monster and sent to the Graveyard: ${words}`, steps, { from: [GY], trigger: 'battled', lost: true, foeRanks });

const WATER = { ...UP, attribute: 'WATER' };
const lookSet = { do: 'look', setCards: true, say: "Look at all Set cards in your opponent's Spell & Trap Zones" };
const myTop = { do: 'orderTop', n: 2, say: 'Put the top 2 cards of your Deck back in any order' }, foeTop = theirTop('pair', "Look at the top 2 cards of your opponent's Deck and put them back in any order");
const mirror = (steps, filter = WATER) => spell(steps.map((s) => s.say).join(', then '), steps, { boardNeeds: [{ side: 'mine', min: 1, filter }] });
const RITUAL = { ...WATER, frame: 'ritual' };

const PANDEMONIUM = 'Each time a player\'s "Archfiend" monster is destroyed and sent to the Graveyard, except by battle, that player can add 1 "Archfiend" monster from their Deck to their hand that is a lower Level than the destroyed card.';
const fetchArchfiend = move(pick('deck', 'mine', { ...M, named: 'Archfiend' }, { levelUnderBattled: true }), 'hand', { say: 'Add 1 "Archfiend" monster with a lower Level from your Deck to your hand' });
const fell = (side) => ({ from: ['spelltraps'], trigger: 'otherDestroyed', watched: { filter: { ...M, named: 'Archfiend' }, side, cause: 'effect' } });

export default {
  "Solomon's Lawbook": some(['Skip your next Standby Phase'], [
    lawbook([0], { turn: 'mine', phases: ['draw'] }), lawbook(['myNext'], { turn: 'mine', phases: ['standby', 'main1', 'battle', 'main2', 'end'] }), lawbook(['myNext'], { turn: 'theirs' })]),
  Timeater: some(["If this card destroys an opponent's monster by battle"], [
    effect("If this card destroys an opponent's monster by battle: Your opponent skips their next Main Phase 1.", [lock('skipMain1', ['theirNext'], 'Your opponent skips their next Main Phase 1', { theirs: true })], { trigger: 'battleKill', noResponse: true })]),
  'An Unfortunate Report': some(['Your opponent conducts their next Battle Phase twice'], [
    spell('Your opponent conducts their next Battle Phase twice.', [lock('battleAgain', [0, 1], 'Your opponent conducts their next Battle Phase twice', { theirs: true })])]),
  'Weather Report': some(["FLIP: Destroys all of your opponent's", 'If "Swords of Revealing Light" is destroyed'], [
    effect(REPORT, [destroy(pick('spelltraps', 'theirs', { ...CARD, faceUp: true, names: ['Swords of Revealing Light'] }, { all: true })), lock('battleAgain', [0, 1], 'You can conduct your Battle Phase twice', { ifDone: true })], { trigger: 'flip' })]),
  'Extra Gate': some(['Declare a Level between 1 and 12', 'If your opponent does not have a monster of that Level'], [
    spell('Declare a Level between 1 and 12; your opponent banishes 1 monster of that Level from their Extra Deck. If they have none, you discard 1 card.', [
      { do: 'declare', what: 'number', max: 12, times: 1, say: 'Declare a Level between 1 and 12' },
      { do: 'theirStep', tally: true, step: move(pick('extraDeck', 'mine', M, { levelDeclared: true }), 'banished', { say: 'Banish 1 monster of the declared Level from your Extra Deck' }), say: 'Your opponent banishes 1 monster of that Level from their Extra Deck' },
      move(pick('hand', 'mine', CARD), GY, { discard: true, ifRoll: [0], say: "If they didn't have one, discard 1 card" })])]),
  'Dragunity Knight - Trident': some(['Once per turn, you can send up to 3 cards you control'], [
    effect("Once per turn, you can send up to 3 cards you control to the Graveyard to look at your opponent's Extra Deck and send an equal number of cards from there to the Graveyard.", [
      move(pick(['monsters', 'spelltraps'], 'mine', CARD, { n: 3, upTo: true }), GY, { cost: true }), theirTop('extra', "Look at your opponent's Extra Deck and send that many cards from there to the Graveyard", { n: MOVED_N })], { ...once(), ...MAIN })]),
  'Xyz Avenger': some(['Rank 3 or lower', 'Rank 4', 'Rank 5 or higher', 'When this card is destroyed by battle with an Xyz'], [
    avenger([1, 3], 'Your opponent sends 1 card from their Extra Deck to the Graveyard.', [theySend(1)]),
    avenger([4, 4], "Choose 1 card in your opponent's Extra Deck and send it to the Graveyard.", [theirTop('extra', "Send 1 card from your opponent's Extra Deck to the Graveyard", { n: 1 })]),
    ...[5, 6, 7, 8, 9, 10, 11, 12, 13].map((r) => avenger([r, r], `Your opponent sends as many cards from their Extra Deck to the Graveyard as possible, up to ${r}.`, [theySend(r)]))]),
  'Morphtronic Celfon': some(['While in Attack Position: Once per turn, you can roll', 'While in Defense Position: Once per turn, you can roll'], [
    effect('While in Attack Position: Once per turn, you can roll a six-sided die. Excavate that many cards from the top of your Deck, Special Summon 1 Level 4 or lower "Morphtronic" monster among them and shuffle the rest into the Deck.', [die,
      { do: 'excavateTop', n: 1, nRolled: true, filter: { ...M, named: 'Morphtronic', levelMax: 4 }, to: 'field', rest: 'bottom', say: 'Excavate that many cards; Special Summon 1 Level 4 or lower "Morphtronic" monster among them' },
      { do: 'shuffleDeck', say: 'Shuffle the rest into the Deck' }], { ...once(0), ...MAIN, ownNeeds: { faceUpAttack: true } }),
    effect('While in Defense Position: Once per turn, you can roll a six-sided die. Look at that many cards from the top of your Deck, then return them in the same order.', [die,
      { do: 'excavateTop', n: 1, nRolled: true, look: true, same: true, filter: {}, rest: 'top', say: 'Look at that many cards from the top of your Deck and return them in the same order' }], { ...once(1), ...MAIN, ownNeeds: { faceUpDefense: true } })]),
  'Contact with the Aquamirror': some(['Look at all Set cards', 'Look at the 2 top cards', 'If you control a face-up WATER monster'], [
    mirror([lookSet]), mirror([myTop]), mirror([foeTop]), mirror([lookSet, myTop], RITUAL), mirror([lookSet, foeTop], RITUAL)]),
  'DNA Checkup': some(['Select 1 face-down monster', 'Your opponent declares 2 Attributes', 'Reveal the selected monster', 'If its Attribute is one', 'If not, you draw'], [
    spell('Select 1 face-down monster you control. Your opponent declares 2 Attributes. If its Attribute is one of them, your opponent draws 2 cards; if not, you draw 2 cards.', [
      { do: 'choose', pick: pick('monsters', 'mine', { ...M, faceDown: true }) }, { do: 'theyDeclare', say: 'Your opponent declares 2 Attributes and the monster is revealed' },
      { do: 'drawTheirs', n: 2, ifRoll: [1], say: 'If they were right, your opponent draws 2 cards' }, { do: 'draw', n: 2, ifRoll: [0], say: 'If not, you draw 2 cards' }])]),
  Pandemonium: some(['Each time a player\'s "Archfiend" monster is destroyed'], [
    effect(PANDEMONIUM, [fetchArchfiend], fell('mine')),
    effect(PANDEMONIUM, [{ do: 'theirStep', theyMay: true, step: fetchArchfiend, say: 'Your opponent can add 1 "Archfiend" monster with a lower Level from their Deck to their hand' }], { ...fell('theirs'), noResponse: true })]),
};
