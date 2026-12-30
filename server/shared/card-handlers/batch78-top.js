// Cards remembered from an earlier step: the one this card banished, the Levels just moved, the monster given away.
import { SELF, pick, target, move, summon, destroy, effect, spell, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  'Armor Breaker': some(['While equipped to a monster by this'], [effect('While equipped to a monster by this effect, when that monster inflicts Battle Damage to your opponent, destroy 1 card on the field.', [
    destroy(pick(['monsters', 'spelltraps'], 'either', CARD))], { from: ['spelltraps'], whenText: 'when the equipped monster inflicts battle damage to your opponent' })]),
  'Dimension Gate': some(['Activate this card by targeting 1 monster', 'Target 1 monster you control', "When an opponent's monster declares a direct attack", 'If this card is sent to the Graveyard'], [
    spell('Activate this card by targeting 1 monster you control; banish that target face-up.', [move(target('mine', {}), 'banished', { holds: true })]),
    effect("When an opponent's monster declares a direct attack: You can send this face-up card on the field to the Graveyard.", [move({ ...SELF, from: ['spelltraps'] }, GY)], { from: ['spelltraps'], trigger: 'attackDeclared', onYourMonster: true, direct: true, orDirect: true }),
    effect("If this card is sent to the Graveyard: You can Special Summon the monster banished by this card's effect.", [summon(pick('banished', 'mine', { ...M, bannedBySelf: true }))], { from: [GY], whenText: 'if this card is sent to the Graveyard' })]),
  'Gotterdammerung': some(['Target 1 "Aesir" monster you control', "During your opponent's next End Phase"], [spell('Target 1 "Aesir" monster you control; give control of that monster to your opponent. During your opponent\'s next End Phase, destroy that monster, and if you do, banish all cards your opponent controls.', [
    move(target('mine', { named: 'Aesir' }), 'field', { give: true, position: 'keep' }), { do: 'later', at: 'end', whose: 'theirs', nth: 1, kind: 'destroy', banishAll: true, say: "During your opponent's next End Phase: destroy that monster, then banish all cards they control" }])]),
  'Unibird': { effects: [effect('You can banish this face-up card and 1 other face-up monster you control to select 1 Synchro Monster in your Graveyard with a Level less than or equal to the combined original Levels of the other 2 monsters. Special Summon that Synchro Monster.', [
    move(SELF, 'banished', { cost: true }), move(pick('monsters', 'mine', UP, { notSelf: true }), 'banished', { cost: true }),
    summon(pick(GY, 'mine', { ...M, frame: 'synchro' }, { target: true, levelMaxLastPlusSelf: true }))], MAIN)] },
  'Psychic Feel Zone': { effects: [spell('Select 2 of your banished monsters (1 Psychic Tuner and 1 Psychic non-Tuner), return them to the Graveyard, and Special Summon 1 Psychic Synchro Monster from your Extra Deck in Defense Position, whose Level equals the total Levels of the returned monsters.', [
    move(pick('banished', 'mine', { ...M, race: 'Psychic', frame: 'tuner' }), GY, { cost: true }), move(pick('banished', 'mine', { ...M, race: 'Psychic', notTuner: true }), GY, { cost: true }),
    summon(pick('extraDeck', 'mine', { ...M, race: 'Psychic', frame: 'synchro' }, { paid: true, levelSumOfLast: true }), 'defense')])] },
};
