// Cards that copy or follow another monster: a Token like a Synchro Monster, a Type taken from a Tribute Summon.
import { SELF, pick, target, move, summon, destroy, effect, spell } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';

export default {
  'Battle Waltz': { effects: [spell('Target 1 Synchro Monster you control; Special Summon 1 "Waltz Token" with the current Type, Attribute, Level, ATK and DEF of that monster. Neither player takes any battle damage from attacks involving this Token.', [
    { do: 'choose', pick: target('mine', { frame: 'synchro' }) },
    { do: 'token', n: 1, side: 'mine', token: { name: 'Waltz Token', race: 'Warrior', attribute: 'LIGHT', level: 1, atk: 0, def: 0 }, position: null, copyOfLast: true, copyNow: true, say: 'Special Summon 1 "Waltz Token" with the current Type, Attribute, Level, ATK and DEF of that monster' }])] },
  'Star Siphon': { effects: [spell('When a Synchro Monster is Special Summoned: Target 1 of them; Special Summon 1 "Siphon Token" (Spellcaster-Type/DARK/Level 1/ATK 0/DEF 0). Its Level becomes that monster\'s current Level and that monster\'s Level becomes 1.', [
    { do: 'choose', pick: pick('monsters', 'either', { ...UP, frame: 'synchro', gained: true }, { target: true }) },
    { do: 'token', n: 1, side: 'mine', token: { name: 'Siphon Token', race: 'Spellcaster', attribute: 'DARK', level: 1, atk: 0, def: 0 }, position: null, levelOfLast: true, say: 'Special Summon 1 "Siphon Token" with the current Level of that monster' },
    { do: 'level', pick: pick('monsters', 'either', { ...UP, frame: 'synchro' }), sameTarget: true, set: 1, ifDone: true, say: "That monster's Level becomes 1" }], { whenText: 'when a Synchro monster is Special Summoned' })] },
  'Illusory Snatcher': { effects: [effect('When you Tribute Summon a monster: You can Special Summon this card from your hand, and if you do, the Type, Attribute, and Level of this card become the same as that face-up Tribute Summoned monster.', [
    summon({ ...SELF, from: ['hand'] }), { do: 'choose', pick: pick('monsters', 'mine', { ...UP, gained: true }), ifDone: true },
    { do: 'mark', self: true, set: { kindNow: { race: 'last', attribute: 'last' } }, ifDone: true, say: 'Its Type and Attribute become those of that monster' }, { do: 'level', pick: SELF, set: 1, levelOfLast: true, say: 'Its Level becomes the Level of that monster' }],
  { from: ['hand'], whenText: 'when a monster is Tribute Summoned to your side of the field' })] },
  'Broken Blocker': { effects: [spell('When a Defense Position monster you control, whose DEF is higher than its ATK, is destroyed by battle: Special Summon up to 2 monsters with the same name as that monster from your Deck in face-up Defense Position.', [
    { do: 'choose', pick: pick(GY, 'mine', { ...M, gained: true }) }, summon(pick('deck', 'mine', M, { n: 2, upTo: true, nameOfLast: true }), 'defense')], { whenText: 'when a Defense Position monster you control, whose DEF is higher than its ATK, is destroyed by battle' })] },
  'Flint Missile': { effects: [spell('Destroy 1 monster equipped with "Flint". You can return this card to your Deck instead of sending it to the Graveyard after it resolves.', [
    destroy(pick('monsters', 'either', M, { hasEquip: 'Flint' })), move({ ...SELF, from: ['spelltraps'] }, 'deck', { optional: true, say: 'Shuffle this card into your Deck instead of sending it to the graveyard' })])] },
};
