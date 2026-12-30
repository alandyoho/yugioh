// Effects that depend on the card drawn or on this turn's Tributes, answers to the opponent's Summon or Set, and an Option Token.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, some, once } from './kit.js';

const CARD = { kind: 'card' };
const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const cost = { cost: true };
// Neo-Spacian Glow Moss and Twinkle Moss: what the card drawn does.
const moss = (draw, who) => {
  const by = (kind, step) => ({ ...step, ifLastIs: { kind } });
  const steps = (attacking) => [draw, by('monster', { do: 'endBattle' }),
    ...(attacking ? [by('spell', { do: 'redirectAttack', direct: true, optional: true, say: 'If it is a Spell, you can change the attack to a direct attack' })] : []),
    by('trap', { do: 'position', pick: SELF, to: 'defense' })];
  return [effect(`If this card attacks: ${who}; a monster ends the Battle Phase, a Spell lets you attack directly instead, a Trap changes this card to Defense Position.`, steps(true), { trigger: 'attacks', noResponse: true }),
    effect(`If this card is attacked: ${who}; a monster ends the Battle Phase, a Trap changes this card to Defense Position.`, steps(false), { trigger: 'attackTargeted', noResponse: true })];
};
const theirTurnOnce = { limit: { per: 'turn', index: 1 } };
// Trial and Tribulation, Advance Zone: in the End Phase, by the monsters Tributed this turn (duel.tributed).
const trial = (count, text, step) => effect(`During the End Phase, if you Tributed ${count[0]}${count[1] > 3 ? ' or more' : ''} monster${count[0] > 1 ? 's' : ''} this turn: ${text}`, [step], { from: [GY], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { markNow: 'trialTurn', tributed: { count } } });
const advance = (n, text, step) => effect(`During the End Phase, if you Tributed ${n} or more monster${n > 1 ? 's' : ''} for Tribute Summons this turn: ${text}`, [step], { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'both', ownNeeds: { tributed: { count: [n, 99], summon: true } }, limit: { per: 'turn', index: n } });

export default {
  "Ma'at": some(['Once per turn: You can declare 3 card names', "This card's ATK and DEF each become"], [
    effect("Once per turn: You can declare 3 card names; excavate the top 3 cards of your Deck, add any of them that you named to your hand, also send the remaining cards to the Graveyard. This card's ATK and DEF each become the number of cards added x 1000.", [
      { do: 'declareAny', times: 3, say: 'Declare 3 card names' },
      { do: 'excavateTop', n: 3, filter: CARD, declaredNames: true, takeAll: true, tally: true, to: 'hand', rest: GY, say: 'Excavate the top 3 cards of your Deck: the ones you named go to your hand, the rest to the graveyard' },
      stats('self', 0, 0, null, { setPerMoved: 1000, say: 'Its ATK and DEF become 1000 for each card added to your hand' })], { ...once(1), timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
  'Neo-Spacian Twinkle Moss': { effects: moss({ do: 'draw', n: 1, show: true }, 'you draw 1 card and reveal it') },
  'Neo-Spacian Glow Moss': { effects: moss({ do: 'drawTheirs', n: 1, say: 'Your opponent draws 1 card and shows it' }, 'your opponent draws 1 card and shows it') },
  'Flying Fortress SKY FIRE': some(['When your opponent Normal Summons or Special', 'When your opponent Sets a card', '● When your opponent Normal Summons or Special', '● When your opponent Sets a card'], [
    effect("Once during each of your opponent's turns, when your opponent Normal or Special Summons a monster: You can destroy it and inflict 800 damage to your opponent.", [
      destroy(pick('monsters', 'theirs', { ...UP, arrived: true })), lp('opponent', -800, { ifDone: true })], { whenText: 'when your opponent Normal or Special Summons a monster', timing: { turn: 'theirs' }, ...theirTurnOnce }),
    effect("Once during each of your opponent's turns, when your opponent Sets a card: You can destroy it and inflict 800 damage to your opponent.", [
      destroy(pick(FIELD, 'theirs', { ...CARD, faceDown: true, arrived: true })), lp('opponent', -800, { ifDone: true })], { whenText: 'when your opponent Sets a card', timing: { turn: 'theirs' }, ...theirTurnOnce })]),
  'Advance Zone': { effects: [
    advance(1, 'Destroy 1 Set card your opponent controls.', destroy(pick(FIELD, 'theirs', { ...CARD, faceDown: true }))),
    advance(2, 'Draw 1 card.', { do: 'draw', n: 1 }),
    advance(3, 'Add 1 monster from your Graveyard to your hand.', move(pick(GY, 'mine', M), 'hand'))] },
  'Trial and Tribulation': { effects: [
    spell('During the End Phase of this turn, apply an effect depending on the number of monsters you Tributed this turn: 1: Draw 1 card; 2: Add 2 monsters from your Graveyard to your hand; 3 or more: Destroy up to 3 face-up cards on the field.', [
      { do: 'mark', self: true, set: { trialTurn: 'turn' }, say: 'Its effect applies during the End Phase, by the monsters you Tributed this turn' }], { limit: { hard: true, per: 'turn', shared: 'activate', index: 0 } }),
    trial([1, 1], 'Draw 1 card.', { do: 'draw', n: 1 }),
    trial([2, 2], 'Add 2 monsters from your Graveyard to your hand.', move(pick(GY, 'mine', M, { n: 2 }), 'hand')),
    trial([3, 99], 'Destroy up to 3 face-up cards on the field.', destroy(pick(FIELD, 'either', { ...CARD, faceUp: true }, { n: 3, upTo: true })))] },
  'Naturia Pineapple': { effects: [
    effect('During your Standby Phase, if you do not control a face-up "Naturia Pineapple" or any Spell or Trap Cards, and have no monsters in your Graveyard except Plant or Beast-Type: You can Special Summon this card from your Graveyard.', [
      summon({ ...SELF, from: [GY] })], { from: [GY], trigger: 'phase', phase: 'standby', turn: 'mine', boardNeeds: [
      { side: 'mine', none: true, filter: { ...UP, names: ['Naturia Pineapple'] } }, { row: 'st', side: 'mine', none: true, filter: CARD }, { pile: GY, side: 'mine', none: true, filter: { ...M, notRaces: ['Plant', 'Beast'] } }] })] },
  'Masked Beast Des Gardius': { effects: [
    effect('Special Summon this card from your hand by Tributing 2 monsters, including at least 1 "Grand Tiki Elder" or "Melchid the Four-Face Beast".', [
      move(pick('monsters', 'mine', { ...M, names: ['Grand Tiki Elder', 'Melchid the Four-Face Beast'] }), GY, { cost: true, tribute: true }), move(pick('monsters', 'mine', M), GY, { cost: true, tribute: true }), summon({ ...SELF, from: ['hand'] })], {
      from: ['hand'], timing: { turn: 'mine', phases: ['main1', 'main2'] }, boardNeeds: [{ side: 'mine', min: 2, filter: M }] }),
    effect('When this card is sent from the field to the Graveyard: Equip 1 "The Mask of Remnants" from your Deck to 1 monster your opponent controls, and take control of it.', [
      { do: 'choose', pick: pick('monsters', 'theirs', UP), say: 'Choose the monster to equip' }, { do: 'equipTo', onLast: true, pick: pick('deck', 'mine', { kind: 'spell', names: ['The Mask of Remnants'] }), say: 'Equip it with "The Mask of Remnants" from your Deck' }], {
      from: [GY], whenText: 'when this card is sent from the field to the Graveyard', noResponse: true })] },
  'The Mask of Remnants': { effects: [spell("Shuffle this card into its owner's Deck.", [move({ ...SELF, from: ['spelltraps'] }, 'deck')])] },
  'Elemental HERO Storm Neos': some('When this card is shuffled into the Extra Deck', [
    effect('If this card is shuffled into the Extra Deck this way: Shuffle all cards on the field into the Deck.', [move(all(FIELD, 'either', CARD), 'deck')], { whenText: 'if this card is shuffled into the Extra Deck this way', noResponse: true })]),
  'Iron Core Specimen Lab': some('Each time a "Koa', [
    effect('Each time a "Koa\'ki Meiru" monster on the field is destroyed during the End Phase: You can add 1 "Koa\'ki Meiru" monster from your Deck to your hand.', [
      move(pick('deck', 'mine', { ...M, named: "Koa'ki Meiru" }), 'hand')], { from: ['spelltraps'], whenText: 'when a face-up "Koa\'ki Meiru" monster on the field is destroyed during the End Phase' })]),
  'Alchemy Cycle': { effects: [
    spell('The original ATK of all face-up monsters you control becomes 0, until the End Phase. Each time one of those monsters is destroyed by battle and sent to the Graveyard, draw 1 card.', [
      { do: 'mark', pick: all('monsters', 'mine', UP), set: { alchemyTurn: 'turn' }, say: 'Draw 1 card each time one of them is destroyed by battle this turn' }, stats(all('monsters', 'mine', UP), 0, 0, 'turn', { set: { atk: 0 } })])] },
  'Explosive Urchin': some(['Activate only when your opponent activates', 'During your Standby Phase: Inflict 1000', 'Your opponent must control a face-up Trap', 'During your 3rd End Phase'], [
    spell('Activate only when your opponent activates a Trap Card. During your 3rd End Phase after activation, send this card to the Graveyard.', [
      { do: 'later', at: 'end', whose: 'mine', nth: 3, counted: true, kind: 'send', self: true, say: 'This card is sent to the Graveyard during your 3rd End Phase' }], { whenText: 'when your opponent activates a Trap Card' }),
    effect('During your Standby Phase, if your opponent controls a face-up Trap Card: Inflict 1000 damage to your opponent.', [lp('opponent', -1000)], {
      from: ['spelltraps'], trigger: 'phase', phase: 'standby', turn: 'mine', noResponse: true, limit: { per: 'turn', index: 1 }, boardNeeds: [{ side: 'theirs', row: 'st', min: 1, filter: { kind: 'trap', faceUp: true } }] })]),
  'Victory Viper XX03': some('Special Summon 1 "Option Token"', [
    effect('If this card destroys an opponent\'s monster by battle: Special Summon 1 "Option Token". Its Type, Attribute, Level, ATK and DEF are always the same as this card, but it leaves the field if this card is no longer face-up on the field.', [
      { do: 'token', n: 1, side: 'mine', position: null, optionOf: true, token: { name: 'Option Token', race: 'Machine', attribute: 'LIGHT', level: 4, atk: 0, def: 0 } }], { trigger: 'battleKill', choice: "If this card destroys an opponent's monster by battle: Activate 1 of these effects." })]),
};
