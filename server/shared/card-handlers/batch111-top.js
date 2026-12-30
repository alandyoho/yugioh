// Round 58: the Sarcophagus set, and cards whose rules the server keeps while they're face-up.
import { pick, all, move, summon, spell, effect, some } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' };
const SECOND = 'The Second Sarcophagus', THIRD = 'The Third Sarcophagus', PARTS = ['The First Sarcophagus', SECOND, THIRD];
const END = { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'theirs', noResponse: true };
const place = (name) => ({ do: 'placeSpell', pick: pick(['hand', 'deck'], 'mine', { names: [name] }), say: `Place "${name}" from your hand or Deck face-up on your side of the field` });
const has = (name) => ({ side: 'mine', row: 'st', min: 1, filter: { names: [name], faceUp: true } });

export default {
  'The First Sarcophagus': some(["During each of your opponent's End Phases, place 1 card face-up", 'When you have all 3 Sarcophagus cards'], [
    effect(`During your opponent's End Phase: Place 1 "${SECOND}" from your hand or Deck face-up on your side of the field.`, [place(SECOND)], { ...END, boardNeeds: [{ ...has(SECOND), min: undefined, none: true }] }),
    effect(`During your opponent's End Phase: Place 1 "${THIRD}" from your hand or Deck face-up on your side of the field, then send all 3 Sarcophagus cards to the Graveyard to Special Summon 1 "Spirit of the Pharaoh" from your hand or Deck.`, [
      place(THIRD), move(all('spelltraps', 'mine', { names: PARTS }), GY, { ifDone: true, say: 'Send all 3 Sarcophagus cards to the Graveyard' }),
      summon(pick(['hand', 'deck'], 'mine', { ...M, names: ['Spirit of the Pharaoh'] }), null, { ifDone: true })], { ...END, boardNeeds: [has(SECOND)] })]),
  'Different Dimension Gate': some(['Activate this card by targeting 1 monster on each side of the field'], [
    spell('Activate this card by targeting 1 monster on each side of the field; banish those targets.', [
      move(pick('monsters', 'mine', M, { target: true }), 'banished', { gated: true }), move(pick('monsters', 'theirs', M, { target: true }), 'banished', { gated: true })],
      { boardNeeds: [{ side: 'mine', min: 1, filter: M }, { side: 'theirs', min: 1, filter: M }] })]),
};
