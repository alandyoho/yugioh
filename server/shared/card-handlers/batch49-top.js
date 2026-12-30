// The attack half of cards whose other half answers activations (activation-responses.js).
import { SELF, detach, effect, some } from './kit.js';

export default {
  'Mermail Abysstrite': some("During either player's turn, when your opponent targets", [effect('When your opponent targets exactly 1 face-up "Mermail" monster you control for an attack: You can detach 1 Xyz Material from this card; that attack now targets this card.', [
    detach(), { do: 'redirectAttack', pick: SELF }], { whenText: 'when a face-up "Mermail" monster you control is targeted for an attack' })]),
};
