// Cards that had one sentence left to read (December 2026).
import { some, SELF, pick, target, summon, destroy, move, stats, lp, detach, effect, spell, once, hard, DECLARED } from './kit.js';

const M = { kind: 'monster' };
const inGrave = { ...SELF, from: ['graveyard'] };
const theirDeck = (filter, say) => ({ do: 'theirStep', step: move(pick('deck', 'mine', filter), 'graveyard'), say });
const DECLARE_SEND = 'declare 1 card type (Monster, Spell, or Trap); your opponent sends 1 card of that type from their Deck to the Graveyard.';
const declareSend = [{ do: 'declare', what: 'kind', say: 'Declare Monster, Spell or Trap' }, theirDeck({ kind: DECLARED }, 'Your opponent sends 1 card of that type from their Deck to the graveyard')];
const PIECES = ['Exodia the Forbidden One', 'Right Arm of the Forbidden One', 'Left Arm of the Forbidden One', 'Right Leg of the Forbidden One', 'Left Leg of the Forbidden One'];
const byGladiator = (stat, n) => some(`If this card was Special Summoned by the effect of a "Gladiator Beast" monster, its original ${stat} becomes ${n}`, [
  effect(`When this card is Special Summoned by the effect of a "Gladiator Beast" monster: Its original ${stat} becomes ${n}.`, [{ do: 'stats', self: true, atk: 0, def: 0, set: { [stat.toLowerCase()]: n }, until: null }], { whenText: 'when this card is Special Summoned by the effect of a "Gladiator Beast" monster', noResponse: true })]);
const halved = (when) => some(['If your opponent controls a monster and you control no monsters, you can Special Summon this card', 'If you control no monsters, you can Special Summon this card', 'But its original ATK and DEF become halved'], [
  effect(`${when.text}, you can Special Summon this card (from your hand), but its original ATK and DEF become halved.`, [summon({ ...SELF, from: ['hand'] }, null, { halveOnSummon: 'both' })], { from: ['hand'], boardNeeds: when.needs })]);
const NONE = { side: 'mine', none: true, filter: M };
const levelKill = some('When this card destroys a monster and sends it to the Graveyard as a result of battle, inflict damage', [
  effect("When this card destroys a monster and sends it to the Graveyard as a result of battle: Inflict damage to your opponent's Life Points equal to the Level of the destroyed monster x 500 points.", [{ do: 'choose', pick: { battled: true, from: ['graveyard'], side: 'theirs', filter: M, n: 1, all: false, upTo: false } }, lp('opponent', 0, { levelTimes: -500, say: 'Inflict damage equal to its Level x 500' })], { trigger: 'battleKill' })]);

export default {
  'Destiny End Dragoon': some('Once per turn: You can target 1 monster your opponent controls; destroy that target, and if it was face-up', [
    effect('Once per turn: You can target 1 monster your opponent controls; destroy that target, and if it was face-up, inflict damage to your opponent equal to the ATK it had on the field.', [
      destroy(pick('monsters', 'theirs', M, { target: true })), lp('opponent', 0, { equalTo: 'atk', sign: -1, original: false, ifDone: true, ifLastIs: { kind: 'monster', faceUp: true } })], once(5))]),
  'Vampire Grace': some('Once per turn: You can declare 1 card type (Monster, Spell, or Trap)', [effect(`Once per turn: You can ${DECLARE_SEND}`, declareSend, once(5))]),
  'Vampire Duke': some('When this card is Special Summoned: You can declare 1 card type (Monster, Spell, or Trap)', [effect(`When this card is Special Summoned: You can ${DECLARE_SEND}`, declareSend, { trigger: 'summoned', how: 'special', ...hard(5) })]),
  'Ceruli, Guru of Dark World': some('If this card is discarded to the Graveyard by a card effect', [
    effect("If this card is discarded to the Graveyard by a card effect: Special Summon this card from the Graveyard to your opponent's side of the field in face-up Defense Position.", [summon(inGrave, 'defense', { toTheirs: true })], { from: ['graveyard'], trigger: 'graveyard', fromHand: true })]),
  'Karate Man': { effects: [
    effect('Once per turn: You can double the original ATK of this card, but destroy it during the End Phase.', [stats('self', 0, 0, null, { set: { atk: 'doubleOriginal' } }), { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', self: true }], once())] },
  'Crystal Promise': { effects: [spell('Target 1 "Crystal Beast" card in your Spell & Trap Card Zone; Special Summon that target.', [summon(pick('spelltraps', 'mine', { kind: 'monster', named: 'Crystal Beast', faceUp: true }, { target: true }))])] },
  'Crystal Blessing': { effects: [spell('Target up to 2 "Crystal Beast" monsters in your Graveyard; place those targets face-up in your Spell & Trap Card Zone as Continuous Spell Cards.', [
    { do: 'placeSpell', pick: pick('graveyard', 'mine', { kind: 'monster', named: 'Crystal Beast' }, { n: 2, upTo: true, target: true }), crystal: true, say: 'Place up to 2 "Crystal Beast" monsters from your graveyard face-up in your Spell & Trap Zone' }])] },
  'Emissary of the Afterlife': { effects: [effect('When this card is sent from the field to the Graveyard: Each player adds 1 Level 3 or lower Normal Monster from their Deck to their hand.', [
    move(pick('deck', 'mine', { kind: 'monster', frame: 'normal', levelMax: 3 }), 'hand'), { do: 'theirStep', step: move(pick('deck', 'mine', { kind: 'monster', frame: 'normal', levelMax: 3 }), 'hand'), say: 'Your opponent adds 1 Level 3 or lower Normal Monster from their Deck to their hand' }], { from: ['graveyard'], trigger: 'graveyard', fromField: true })] },
  'Vice Dragon': halved({ text: 'If your opponent controls a monster and you control no monsters', needs: [{ side: 'theirs', min: 1, filter: M }, NONE] }),
  'Solar Wind Jammer': halved({ text: 'If you control no monsters', needs: [NONE] }),
  'Gladiator Beast Laquari': byGladiator('ATK', 2100),
  'Gladiator Beast Hoplomus': byGladiator('DEF', 2400),
  'Dark Scorpion Burglars': { effects: [effect('When this card inflicts Battle Damage to your opponent: Your opponent sends 1 Spell Card from their Deck to the Graveyard.', [theirDeck({ kind: 'spell' }, 'Your opponent sends 1 Spell Card from their Deck to the graveyard')], { trigger: 'battleDamage' })] },
  'Number 47: Nightmare Shark': some('Once per turn: You can detach 1 Xyz Material from this card, then target 1 WATER monster', [
    effect('Once per turn: You can detach 1 Xyz Material from this card, then target 1 WATER monster you control; this turn, that monster can attack your opponent directly, also other monsters cannot attack.', [
      detach(), { do: 'attackDirect', pick: target('mine', { attribute: 'WATER' }) }, { do: 'turnLock', kind: 'onlyAttacker', about: 'last', ifDone: true, say: 'Only that monster can attack this turn' }], once())]),
  'Contract with Exodia': { effects: [spell('If you have all 5 "Forbidden One" cards in your Graveyard: Special Summon 1 "Exodia Necross" from your hand.', [summon(pick('hand', 'mine', { kind: 'monster', names: ['Exodia Necross'] }))],
    { boardNeeds: PIECES.map((name) => ({ pile: 'graveyard', min: 1, filter: { names: [name] } })) })] },
  'Needle Burrower': levelKill,
  'KA-2 Des Scissors': levelKill,
};
