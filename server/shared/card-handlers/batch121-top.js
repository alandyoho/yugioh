// Cards the reader can't work out from their text (round 68).
import { all, detach, effect, hard, lp, move, once, pick, some, spell, stats, summon } from './kit.js';

const GY = 'graveyard', CARD = { kind: 'card' }, M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const WORM = { ...M, race: 'Reptile' };
const CAME = pick('monsters', 'mine', { ...UP, frame: 'xyz', attribute: 'LIGHT', race: 'Dragon', arrived: true });
const madeWith = (name) => ({ materialNeeds: { filter: { names: [name] }, text: name } });
// "your opponent takes no further damage this turn", for using either effect.
const spared = { do: 'turnLock', kind: 'noDamage', theirs: true, say: 'Your opponent takes no further damage this turn' };

export default {
  'Number 7: Lucky Straight': { effects: [
    effect("You can detach 1 Xyz Material from this card; roll a die twice and this card's ATK becomes the larger number x 700 until your opponent's next End Phase, then if the total was exactly 7, apply 1 of 3 effects.", [
      detach(), { do: 'die', rolls: 2, unless: [] },
      stats('self', 0, 0, 'next', { maxRollTimes: 700, say: "This card's ATK becomes the larger number rolled x 700 until your opponent's next End Phase" }),
      { do: 'iChoose', ifTotal: 7, say: 'If the total roll was exactly 7: apply 1 of its effects', options: ['Send all other cards on the field to the graveyard', 'Special Summon 1 monster from your hand', 'Special Summon 1 monster from either graveyard', 'Draw 3 cards, then discard 2 cards'], steps: [
        [move(all(['monsters', 'spelltraps'], 'either', CARD, { notSelf: true }), GY, { say: 'Send all other cards on the field to the graveyard' })],
        [summon(pick('hand', 'mine', M))],
        [summon(pick(GY, 'either', M))],
        [{ do: 'draw', n: 3 }, move(pick('hand', 'mine', CARD, { n: 2 }), GY, { discard: true })]] }], MAIN)] },
  'Number C43: High Manipulator of Chaos': some('Once per turn: You can detach 1 Xyz Material from this card; Special Summon', [
    effect("Once per turn: You can detach 1 Xyz Material from this card; Special Summon 1 \"Manipulator Token\" with ATK and DEF equal to half your opponent's LP.", [
      detach(), { do: 'token', n: 1, side: 'mine', token: { name: 'Manipulator Token', race: 'Fiend', attribute: 'DARK', level: 1, atk: 0, def: 0 }, position: null, halfTheirLp: true, say: "Special Summon 1 \"Manipulator Token\" with ATK and DEF equal to half your opponent's LP" }],
    { ...once(), ...MAIN, ...madeWith('Number 43: Manipulator of Souls') })]),
  'Number C6: Chronomaly Chaos Atlandis': some(["If you activate any of this card's effects", 'Once per turn: You can target 1 monster', 'You can detach 3 Xyz Materials from this card'], [
    effect('Once per turn: You can target 1 monster your opponent controls; equip it to this card, which gains 1000 ATK.', [
      { do: 'equipTo', pick: pick('monsters', 'theirs', M, { target: true }), say: 'Equip 1 monster your opponent controls to this card; it gains 1000 ATK' }, spared], { ...once(0), ...MAIN }),
    effect("You can detach 3 Xyz Materials from this card and send all \"Number\" monsters equipped by its effect to the Graveyard; make your opponent's Life Points 100.", [
      move(all('spelltraps', 'mine', { ...CARD, named: 'Number', markedAs: 'equipMonster', equippedToSelf: true }), GY, { cost: true, say: 'Send all "Number" monsters equipped to this card to the graveyard' }),
      detach(3), lp('opponent', 0, { become: 100, say: "Your opponent's LP become 100" }), spared],
    { ...MAIN, ...madeWith('Number 6: Chronomaly Atlandis'), ownNeeds: { holdsNumber: true } })]),
  'Worm Zero': some(['2+: Once per turn', '4+: You can banish 1 Reptile-Type', '6+: Once per turn'], [
    effect('Once per turn, you can select 1 Reptile monster in your Graveyard, and Special Summon it in face-down Defense Position.', [summon(pick(GY, 'mine', WORM, { target: true }), 'set')], { ...once(0), ...MAIN, ownNeeds: { namesUsed: 2 } }),
    effect('You can banish 1 Reptile monster from your Graveyard to send 1 monster on the field to the Graveyard.', [move(pick(GY, 'mine', WORM), 'banished', { cost: true }), move(pick('monsters', 'either', M), GY)], { ...MAIN, ownNeeds: { namesUsed: 4 } }),
    effect('Once per turn, you can draw 1 card.', [{ do: 'draw', n: 1 }], { ...once(2), ...MAIN, ownNeeds: { namesUsed: 6 } })]),
  'Double Dragon Descent': some(["When an opponent's Xyz Monster declares a direct attack", "Its ATK becomes equal to the attacking monster's"], [
    spell("When an opponent's Xyz Monster declares a direct attack: Special Summon 1 LIGHT Dragon Xyz Monster from your Extra Deck in Attack Position; the attack goes to it. Its ATK becomes the attacking monster's, and its effects are negated.", [
      summon(pick('extraDeck', 'mine', { ...M, frame: 'xyz', attribute: 'LIGHT', race: 'Dragon' }), 'attack'),
      { do: 'redirectAttack', pick: CAME, say: 'The attacking monster attacks it instead' },
      { do: 'choose', pick: { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false }, say: 'The attacking monster' },
      stats(CAME, 0, 0, null, { setAtkOfLastNow: true, say: "Its ATK becomes equal to the attacking monster's" }),
      { do: 'negate', pick: CAME, say: 'Its effects are negated' }], { ...hard(), whenText: "when an opponent's Xyz Monster declares a direct attack" })]),
};
