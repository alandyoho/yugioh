// Cards outside saved Decks that the audit of 1 January 2027 found: Gemini monsters whose effects
// were never offered, and effects missing or split in two.
import { SELF, all, destroy, effect, move, pick, some, spell, stats, summon } from './kit.js';

const M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, GY = 'graveyard';
const IRON_CORE = { kind: 'card', names: ["Iron Core of Koa'ki Meiru"] };
const gone = { do: 'choose', pick: { battled: true, from: [GY], side: 'either', filter: M, n: 1, all: false, upTo: false } };

export default {
  'Aquarian Alessa': { effects: [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: Your opponent discards 1 random card.", [
    move(pick('hand', 'theirs', { kind: 'card' }, { random: true }), GY, { discard: true })], { trigger: 'battleKill', noResponse: true })] },
  'Lucky Pied Piper': { effects: [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: Draw 1 card.", [
    { do: 'draw', n: 1 }], { trigger: 'battleKill', noResponse: true })] },
  'Mist Valley Shaman': { effects: [effect('Once per turn: You can return 1 other monster you control to the hand; this card gains 500 ATK until the End Phase.', [
    move(pick('monsters', 'mine', M, { notSelf: true }), 'hand', { cost: true }), stats('self', 500, 0, 'turn')], { limit: { per: 'turn', index: 0 }, timing: { turn: 'mine', phases: ['main1', 'main2'] } })] },
  'Dreadscythe Harvester': { effects: [effect('You can Tribute 1 Insect monster; this card gains 500 ATK until the end of the turn.', [
    move(pick('monsters', 'mine', { ...M, race: 'Insect' }, { notSelf: true }), GY, { cost: true, tribute: true }), stats('self', 500, 0, 'turn')], { timing: { turn: 'mine', phases: ['main1', 'main2'] } })] },
  'Scrap Sheen': { effects: [spell('Target 1 face-up "Scrap" monster you control; destroy it, and all face-up "Scrap" monsters you control gain 1000 ATK until the End Phase.', [
    destroy(pick('monsters', 'mine', { ...UP, named: 'Scrap' }, { target: true })), stats(all('monsters', 'mine', { ...UP, named: 'Scrap' }), 1000, 0, 'turn')])] },
  'Reckoned Power': { effects: [spell('Reveal 1 "Iron Core of Koa\'ki Meiru" in your hand; destroy all face-down Spell and Trap Cards your opponent controls.', [
    { do: 'choose', pick: pick('hand', 'mine', IRON_CORE), cost: true, reveal: true }, destroy(all('spelltraps', 'theirs', { kind: 'spelltrap', faceDown: true }))])] },
  'Photon Trident': some(['Target 1 face-up "Photon" monster you control', 'When it inflicts Battle Damage'], [
    spell('Target 1 face-up "Photon" monster you control; until the End Phase, it gains 700 ATK, and it inflicts piercing battle damage.', [
      stats(pick('monsters', 'mine', { ...UP, named: 'Photon' }, { target: true }), 700, 0, 'turn'),
      { do: 'mark', pick: pick('monsters', 'mine', UP), sameTarget: true, set: { pierceTurn: 'turn', watchedBy: 'self', watchedTurn: 'turn' }, say: 'It inflicts piercing battle damage this turn' }]),
    // From the graveyard by then.
    spell('When it inflicts Battle Damage to your opponent this turn: You can target 1 Spell/Trap Card on the field; destroy that target.', [destroy(pick('spelltraps', 'either', { kind: 'card' }, { target: true }))], { from: ['graveyard'], whenText: 'when the monster selected by this card inflicts battle damage to your opponent this turn' })]),
};
