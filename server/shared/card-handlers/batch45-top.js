// Cards with two sentences left.
import { theinen } from './batch140-top.js';
import { SELF, pick, target, battled, move, summon, lp, effect, spell, hard, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const traptrix = { ...M, named: 'Traptrix', except: 'Traptrix Nepenthes' };
const morph = { ...M, named: 'Morphtronic' };
const holes = { ...hard(), whenText: 'when you activate a "Hole" Normal Trap Card', choice: 'If you activate a "Hole" Normal Trap Card:' };

// Andro Sphinx, Sphinx Teleia: half the destroyed Defense Position monster's ATK or DEF.
const sphinx = (stat, more = []) => some(['You can pay 500 LP', 'If this card destroys a Defense Position monster'], [
  effect('You can pay 500 Life Points to Special Summon this card when "Pyramid of Light" is on the field.', [lp('me', -500, { cost: true }), summon(inHand)], { from: ['hand'], ...MAIN, boardNeeds: [{ onField: 'Pyramid of Light' }] }),
  effect(`If this card destroys a Defense Position monster as a result of battle, inflict damage to your opponent's Life Points equal to half of the ${stat.toUpperCase()} of the destroyed monster.`, [
    { do: 'choose', pick: { ...battled(), from: [GY, 'banished'] } }, lp('opponent', 0, { equalTo: stat, original: true, half: true, sign: -1, needsPick: true })], { whenText: "when this card destroys an opponent's Defense Position monster by battle" }), ...more]);

export default {
  'Traptrix Nepenthes': some(['If you activate a "Hole" Normal Trap', 'You can only use this effect of "Traptrix Nepenthes"'], [
    effect('Add 1 "Traptrix" monster from your Deck to your hand, except "Traptrix Nepenthes".', [move(pick('deck', 'mine', traptrix), 'hand')], holes),
    effect('Special Summon 1 "Traptrix" monster from your Deck, except "Traptrix Nepenthes".', [summon(pick('deck', 'mine', traptrix))], holes)]),
  'Andro Sphinx': sphinx('atk', [theinen]),
  'Sphinx Teleia': sphinx('def'),
  'Physical Double': { effects: [spell('During your opponent\'s turn: Target 1 face-up monster your opponent controls; Special Summon 1 "Mirage Token" with the same Level, Type, Attribute, ATK, and DEF as that target. Destroy this Token during the End Phase.', [
    { do: 'choose', pick: target('theirs') },
    { do: 'token', n: 1, side: 'mine', token: { name: 'Mirage Token', race: 'Warrior', attribute: 'LIGHT', level: 1, atk: 0, def: 0 }, position: null, copyOfLast: true, endPhase: 'destroy', say: 'Special Summon 1 "Mirage Token" with the same Level, Type, Attribute, ATK and DEF as that monster' }], { timing: { turn: 'opponent' } })] },
  'Brotherhood of the Fire Fist - Leopard': some('During your Main Phase, if this card was Normal', [effect('During your Main Phase, if this card was Normal or Special Summoned this turn: You can Tribute 1 "Fire Fist" monster; Set 1 "Fire Formation" Spell/Trap Card directly from your Deck.', [
    move(pick('monsters', 'mine', { ...M, named: 'Fire Fist' }), GY, { cost: true, tribute: true }),
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spelltrap', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Spell/Trap Card from your Deck' }], { ...hard(), ...MAIN, ownNeeds: { summonedNow: true } })]),
  'Morphtronic Repair Unit': some(['Send 1 "Morphtronic" monster', 'Special Summon the selected monster'], [spell('Send 1 "Morphtronic" monster from your hand to the Graveyard and select 1 "Morphtronic" monster in your Graveyard. Special Summon the selected monster and equip it with this card.', [
    move(pick('hand', 'mine', morph), GY, { cost: true }), summon(pick(GY, 'mine', morph, { target: true }), null, { bond: true })])]),
};
