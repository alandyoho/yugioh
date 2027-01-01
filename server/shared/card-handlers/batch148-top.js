// Cards outside saved Decks that the audit of 1 January 2027 found: conditions that were never checked.
import { effect, lp, some } from './kit.js';

export default {
  'Summon Breaker': { effects: [effect('During Main Phase 1, when the turn player conducts their third Summon of a monster this turn: It becomes the End Phase.', [{ do: 'toEndPhase' }], { whenText: 'when the turn player conducts their third Summon of a monster this turn', from: ['spelltraps'], noResponse: true })] },
  'X-Saber Pashuul': some(["During each of your opponent's Standby Phases", 'You must control this card in face-up Defense Position'], [
    effect("During each of your opponent's Standby Phases, if this card is in face-up Defense Position: You take 1000 damage.", [lp('me', -1000)], { trigger: 'phase', phase: 'standby', turn: 'opponent', noResponse: true, ownNeeds: { inDefense: true } })]),
};
