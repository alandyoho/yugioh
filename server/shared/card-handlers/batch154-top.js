// The last cards the audit of 1 January 2027 found.
import { effect, pick, summon, once, lp, some, elsewhere } from './kit.js';

const STANDBY = { trigger: 'phase', phase: 'standby', turn: 'mine', optional: true };

export default {
  'Hieratic Dragon of Nuit': { effects: [effect("Once per turn, during either player's turn, when this face-up card on the field is targeted by a Spell Card, Trap Card, or card effect: Special Summon 1 Dragon-Type Normal Monster from your hand, Deck, or Graveyard, and make its ATK and DEF 0.", [
    summon(pick(['hand', 'deck', 'graveyard'], 'mine', { kind: 'monster', race: 'Dragon', frame: 'normal' }), null, { zero: { atk: true, def: true } })], {
    ...once(), timing: { turn: null }, whenText: 'when this face-up card is targeted by a Spell, Trap or card effect' })] },
  // Conditions of the phase they are used in.
  Majiosheldon: some('If this card is Tributed for a Tribute Summon, during your next Standby Phase', [effect('During your next Standby Phase after this card was Tributed for a Tribute Summon: You can Special Summon this card from your Graveyard.', [
    summon({ self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false })], { from: ['graveyard'], ...STANDBY, whenText: 'if this card was Tributed for a Tribute Summon, and this is your next Standby Phase' })]),
  'Pyrotech Mech - Shiryu': some('If Summoned this way, during each End Phase', [effect('During each End Phase, if this card was Tribute Summoned with 1 Tribute: You take 1000 damage.', [lp('me', -1000)], { trigger: 'phase', phase: 'end', whenText: 'if this card was Tribute Summoned with 1 Tribute' })]),
  // stats.js battleStats; the server's End Phase (rules.js).
  'Cipher Soldier': elsewhere('If this card battles a Warrior-Type monster, during damage calculation'),
  'Elemental HERO Magma Neos': elsewhere('If this card is shuffled into the Extra Deck this way'),
};
