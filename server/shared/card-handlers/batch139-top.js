// Cards the reader can't work out from their text (round 87).
// Trap Reclamation, Spell Reclamation and Serial Spell are in own-chain.js.
import { some, spell } from './kit.js';

export default {
  'Last Counter': some(['When an attack is declared involving', 'Then, you take damage equal to the amount of ATK gained'], [
    spell('When an attack is declared involving a "Battlin\' Boxer" monster you control and an opponent\'s monster: Negate the attack, send that monster you control to the Graveyard, then another "Battlin\' Boxer" monster you control gains ATK equal to the original ATK of that opponent\'s monster and battles it. Then, you take damage equal to the ATK gained.', [
      { do: 'lastCounter', say: 'Negate the attack, send your battling monster to the Graveyard; another "Battlin\' Boxer" gains the other monster\'s original ATK and battles it, then you take that much damage' }],
    { whenText: 'when an attack is declared involving a "Battlin\' Boxer" monster you control and an opponent\'s monster' })]),
};
