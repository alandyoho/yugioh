// Cards the reader can't work out from their text (round 64).
import { destroy, effect, move, once, pick, some, spell } from './kit.js';

const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
// The targets are chosen before the other player is asked, so those cards can't answer (shutTargets).
const aimed = (p) => [{ do: 'choose', pick: { ...p, target: true }, cost: true }, destroy({ ...p, all: true, upTo: false }, { sameTarget: true, say: 'Destroy what was chosen' })];

export default {
  'Night Beam': some(['Target 1 Set Spell/Trap your opponent controls', 'Your opponent cannot activate the targeted card'], [spell('Target 1 Set Spell/Trap your opponent controls; destroy that target.', aimed(pick('spelltraps', 'theirs', { kind: 'spelltrap', faceDown: true })), { shutsTargets: true })]),
  'Mobius the Mega Monarch': some(['When this card is Tribute Summoned: You can target up to 3', 'If this card was Tribute Summoned by Tributing a WATER', 'Your opponent cannot activate the targeted cards'], [effect('When this card is Tribute Summoned: You can target up to 3 Spell/Trap Cards on the field; destroy those targets.', aimed(pick('spelltraps', 'either', { kind: 'spelltrap' }, { n: 3, upTo: true })), { trigger: 'summoned', how: 'tribute', shutsTargets: 'WATER' })]),
  'Spellstone Sorcerer Karood': some('Once per turn, you can remove 1 Spellstone Counter', [effect("Once per turn, you can remove 1 Spellstone Counter from this card to select 1 card in your opponent's Graveyard; banish it.", [
    { do: 'uncounter', n: 1, from: 'field', kind: 'Spellstone', cost: true }, move(pick('graveyard', 'theirs', { kind: 'card' }, { target: true }), 'banished')], { ...once(), ...MAIN })]),
};
