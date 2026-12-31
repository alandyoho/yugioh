// Cards the reader can't work out from their text (round 86).
import { battled, destroy, once, pick, some, spell, summon } from './kit.js';

const M = { kind: 'monster' };
const crystals = (min) => ({ boardNeeds: [{ side: 'mine', row: 'st', min, filter: { kind: 'monster', named: 'Crystal Beast', faceUp: true } }] });
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

export default {
  // 1+: restrictions.js spellTrapProof; 3+: activation-responses.js.
  'Ancient City - Rainbow Ruins': some(['You must have this many "Crystal Beast" cards', '1+: This card cannot be destroyed', '2+: Once per turn', "3+: During either player's turn", '4+: Once per turn', '5: Once per turn'], [
    spell('With 2 or more "Crystal Beast" cards in your Spell & Trap Zone: Once per turn, during damage calculation: You can halve the battle damage you take.', [
      { do: 'battleMod', mod: 'half', say: 'The battle damage you take from this battle is halved' }], { trigger: 'damageCalc', dcZones: ['spelltraps'], dcWouldTakeDamage: true, ...once(0), ...crystals(2) }),
    spell('With 4 or more "Crystal Beast" cards in your Spell & Trap Zone: Once per turn, during your Main Phase: You can draw 1 card.', [{ do: 'draw', n: 1 }], { ...once(1), ...MAIN, ...crystals(4) }),
    spell('With 5 "Crystal Beast" cards in your Spell & Trap Zone: Once per turn, during your Main Phase: You can target 1 "Crystal Beast" card in your Spell & Trap Zone; Special Summon that target.', [
      summon(pick('spelltraps', 'mine', { ...M, named: 'Crystal Beast', faceUp: true }, { target: true }))], { ...once(2), ...MAIN, ...crystals(5) })]),
  // Its ATK is in stat-rules.js, what it negates in lockdown.js, the attack limit in restrictions.js.
  'Double Tool C&D': some(["During your opponent's turn: Your opponent cannot select a monster"], [
    spell("During your opponent's turn, at the end of the Damage Step, if the equipped monster battled an opponent's monster: Destroy that opponent's monster.", [destroy(battled(M))],
      { trigger: 'damageStep', dsWorn: true, dsWhen: 'end', dsRole: 'target', dsFoe: {}, dsSelf: {} })]),
  // The duel screen's dice (step 'die') ask the player who has this mark.
  'Dice Re-Roll': some('One time, during the rest of this turn', [
    spell('One time, during the rest of this turn, if either player rolls a die (or dice), you can have them re-roll.', [{ do: 'lockSelf', kind: 'reRoll', say: 'Once this turn, you can have a die (or dice) rolled again' }], once(0, { hard: true }))]),
};
