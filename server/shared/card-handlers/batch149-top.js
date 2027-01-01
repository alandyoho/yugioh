// Cards outside saved Decks that the audit of 1 January 2027 found: effects usable at the wrong time, or not as written.
import { effect, pick, move, summon, destroy, lp, target, once, some } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const SCRAP = { ...M, named: 'Scrap', levelMax: 4 };

export default {
  // Its own field or the opponent's: one use a turn between them.
  'Scrap Golem': { effects: [
    effect('Once per turn: You can target 1 Level 4 or lower "Scrap" monster in your GY; Special Summon that target to your field.', [summon(pick(GY, 'mine', SCRAP, { target: true }))], { ...once(), choice: 'golem' }),
    effect('Once per turn: You can target 1 Level 4 or lower "Scrap" monster in your GY; Special Summon that target to your opponent\'s field.', [summon(pick(GY, 'mine', SCRAP, { target: true }), null, { toTheirs: true })], { ...once(), choice: 'golem' })] },
  // Any Equip Card, not only Equip Spells.
  'Evocator Chevalier': { effects: [
    effect('You can send 1 face-up Equip Card you control to the Graveyard, then target 1 card your opponent controls; destroy that target.', [
      move(pick('spelltraps', 'mine', { kind: 'card', equipCard: true, faceUp: true }), GY, { cost: true }),
      destroy(pick(['monsters', 'spelltraps'], 'theirs', { kind: 'card' }, { target: true }))])] },
};
