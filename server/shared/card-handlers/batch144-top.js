// Cards outside saved Decks whose "once per turn" the audit of 1 January 2027 found missing.
import { pick, all, move, summon, destroy, stats, effect, some, once } from './kit.js';

const M = { kind: 'monster' };
const ANY_TIME = { timing: { turn: null, phases: null } };

export default {
  // One toss of 3 coins decides which of the four happens; 1 head destroys a card of your own.
  'Gambler of Legend': some(['Once per turn, you can toss a coin 3 times', '3 Heads', '2 Heads', '1 Head', '3 Tails'], [
    effect("Once per turn, you can toss a coin 3 times. 3 Heads: Destroy all monsters your opponent controls. 2 Heads: Discard 1 random card from your opponent's hand. 1 Head: Destroy 1 card you control. 3 Tails: Discard your entire hand.", [
      { do: 'coin', times: 3, atLeast: 0, faces: true },
      destroy(all('monsters', 'theirs', M), { ifRoll: [3] }),
      move(pick('hand', 'theirs', {}, { random: true }), 'graveyard', { discard: true, ifRoll: [2] }),
      destroy(pick(['monsters', 'spelltraps'], 'mine', { kind: 'card' }), { ifRoll: [1] }),
      move(all('hand', 'mine', {}), 'graveyard', { discard: true, ifRoll: [0] })], once())]),
  'Noble Knight Medraut': some(['Once per turn, if you control no other monsters', 'This card becomes DARK and its Level is increased by 1. Once per turn'], [
    effect('Once per turn, if you control no other monsters: You can Special Summon 1 "Noble Knight" monster from your Deck in Defense Position, except "Noble Knight Medraut", and if you do, destroy 1 Equip Spell you control.', [
      summon(pick('deck', 'mine', { ...M, named: 'Noble Knight', except: 'Noble Knight Medraut' }), 'defense'),
      destroy(pick('spelltraps', 'mine', { kind: 'spell', sub: 'Equip' }), { ifDone: true })],
    { ...once(), boardNeeds: [{ side: 'mine', none: true, other: true, filter: M }] })]),
  'Junk Defender': some(["Once per turn, during either player's turn: You can have this card gain 300 DEF"], [
    effect("Once per turn, during either player's turn: You can have this card gain 300 DEF until the end of this turn.", [stats('self', 0, 300, 'end')], { ...once(5), ...ANY_TIME })]),
};
