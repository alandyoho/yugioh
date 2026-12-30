// Cards whose rule the server keeps (top-rules.js) once they're played, and Vylon Vanguard's draws.
import { all, target, pick, effect, spell, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };

export default {
  'Ancient Forest': some(['When you activate this card, change any Defense Position', 'Flip Effects are not activated at this time'], [
    spell('When you activate this card, change any Defense Position monsters to face-up Attack Position. Flip Effects are not activated at this time.', [
      { do: 'position', pick: all('monsters', 'either', { ...M, defensePosition: true }), to: 'attack', noFlip: true }])]),
  'Solemn Authority': some('Activate this card by targeting 1 "Aesir"', [
    spell('Activate this card by targeting 1 "Aesir" monster you control; it cannot be targeted by other card effects while this card is on the field.', [
      { do: 'mark', pick: target('mine', { ...UP, named: 'Aesir' }), set: { solemnBy: 'self' }, say: "It can't be targeted by other card effects while this card is on the field" }])]),
  'Vylon Vanguard': { effects: [effect('When this card is destroyed by a card effect and sent to the Graveyard: You can draw 1 card for each Equip Card that was equipped to this card.', [
    { do: 'draw', n: 1, per: { self: 'leftEquips', text: 'Equip Card that was equipped to this card' } }], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'effect' })] },
  'Constellar Meteor': { effects: [spell('During the turn this card is activated, if an opponent\'s monster battles a "Constellar" monster, and is not destroyed, shuffle it into the Deck at the end of the Damage Step.', [
    { do: 'turnLock', kind: 'constellarMeteor', say: 'This turn, an opponent\'s monster that battles a "Constellar" monster and survives is shuffled into the Deck' }])] },
  'Lucky Cloud': { effects: [spell('During the End Phase, if you Summoned 2 or more "Cloudian" monsters with the same name this turn, draw 2 cards.', [
    { do: 'turnLock', kind: 'luckyCloud', say: 'Draw 2 cards in the End Phase if you Summoned 2 or more "Cloudian" monsters with the same name this turn' }])] },
  'Guard Penalty': { effects: [spell('Select 1 monster on the field. If it is changed to Defense Position this turn, draw 1 card.', [
    { do: 'mark', pick: pick('monsters', 'either', M, { target: true }), set: { guardTurn: 'turn', guardBy: 'self' }, say: 'If it is changed to Defense Position this turn, you draw 1 card' }])] },
};
