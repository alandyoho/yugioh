// Round 56: cards that watch the field (who was Summoned, banished or beaten) and act on it, and the
// two monsters that lend a Normal Summon from the graveyard.
import { SELF, pick, target, move, summon, destroy, lp, spell, effect, some } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } }, inGrave = { ...SELF, from: [GY] };
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const hard = (index) => ({ limit: { hard: true, per: 'turn', index } });

// Constellar Sombre, Evilswarm Kerykeion.
const lender = (named) => some(['While this card is in the Graveyard, if it was sent there this turn', `You can banish 1 "${named}" monster from your Graveyard`, 'This turn: You can activate this effect'], [
  effect(`While this card is in the Graveyard, if it was sent there this turn, you can Normal Summon 1 "${named}" monster for 1 less Tribute.`, [
    { do: 'turnLock', kind: 'lessTribute', extra: { named }, say: `You can Normal Summon 1 "${named}" monster this turn for 1 less Tribute` }], { from: [GY], ...hard(0), ...MAIN, ownNeeds: { sentNow: true } }),
  effect(`You can banish 1 "${named}" monster from your Graveyard, then target 1 "${named}" monster in your Graveyard; add that target to your hand, also this turn you can Normal Summon 1 "${named}" monster.`, [
    move(pick(GY, 'mine', { ...M, named }), 'banished', { cost: true }), move(pick(GY, 'mine', { ...M, named }, { target: true }), 'hand'),
    { do: 'bonusNormal', name: named, say: `You can Normal Summon 1 more "${named}" monster this turn` }], { ...hard(1), ...MAIN })]);

export default {
  'Constellar Sombre': lender('Constellar'),
  'Evilswarm Kerykeion': lender('lswarm'),
  'Hero Spirit': some(['During the Battle Phase, if an "Elemental HERO" monster you controlled'], [
    spell('During the Battle Phase, if an "Elemental HERO" monster you controlled was destroyed by battle this turn: Make the Battle Damage from 1 of your opponent\'s monsters 0.', [
      { do: 'choose', pick: pick('monsters', 'theirs', M) }, { do: 'turnLock', kind: 'battleZeroFrom', about: 'last', say: 'You take no battle damage from that monster this turn' }], { timing: { phases: ['battle'] }, ownNeeds: { lostInBattle: { named: 'Elemental HERO' } } })]),
  'Ribbon of Rebirth': some(['During the End Phase, if the equipped monster was destroyed by battle'], [
    effect('During the End Phase, if the equipped monster was destroyed by battle and sent to the Graveyard this turn: Special Summon it from the Graveyard to your side of the field.', [
      summon(pick(GY, 'either', { ...M, ribboned: true, leftNow: true }), null, { say: 'Special Summon the monster that was equipped with this card' })], { from: [GY, 'spelltraps'], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { markNow: 'ribbonTurn' } })]),
  'Dora of Fate': some(["You can only activate this card during your opponent's turn", "Select 1 face-up monster on your opponent's side", 'When you Normal Summon a monster that is 1 Level lower'], [
    spell("Activate only during your opponent's turn. Select 1 face-up monster on your opponent's side of the field.", [
      { do: 'choose', pick: target('theirs', { ...UP, levelMin: 2 }), say: "Select 1 face-up monster your opponent controls" },
      mark('self', { doraTurn: 'turn', doraLevel: 'levelOfLast' }, 'If you Normal Summon a monster 1 Level lower during your next turn, your opponent takes damage equal to the selected monster\'s Level x 500')], { timing: { turn: 'theirs' } })]),
  'Miracle Flipper': some(['If this card is destroyed by battle: Special Summon it', 'If this card is destroyed by battle, Special Summon it', 'If this card is destroyed by the effect of a Spell or Trap'], [
    effect("At the end of the Battle Phase, if this card was destroyed by battle: Special Summon it to your opponent's side of the field.", [
      summon(inGrave, null, { toTheirs: true, say: "Special Summon this card to your opponent's side of the field" })], { from: [GY], trigger: 'phase', phase: 'battleEnd', turn: 'both', noResponse: true, ownNeeds: { markNow: 'flipperTurn' } }),
    effect('If this card is destroyed by the effect of a Spell or Trap Card: Destroy 1 monster your opponent controls.', [
      destroy(pick('monsters', 'theirs', M), { say: 'If a Spell or Trap destroyed this card: Destroy 1 monster your opponent controls' })], { from: [GY], trigger: GY, fromField: true, destroyed: true, cause: 'effect' })]),
  'Destructive Draw': some(["This card's controller loses 700 Life Points"], [
    effect("During your End Phase: You lose 700 Life Points.", [lp('me', -700, { say: 'You lose 700 Life Points' })], { from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'mine', noResponse: true })]),
  'Summon Reactor SK': some(['During the Battle Phase of the turn this effect is activated', 'You can send 1 face-up "Trap Reactor'], [
    effect("During the Battle Phase of the turn this card's effect inflicted damage, when your opponent's monster declares an attack: You can negate the attack.", [
      { do: 'negateAttack' }], { trigger: 'attackDeclared', ownNeeds: { markNow: 'reactorTurn' }, limit: { per: 'turn', index: 0 } }),
    effect('You can send 1 face-up "Trap Reactor Y FI", 1 face-up "Spell Reactor RE" and this face-up card you control to the Graveyard; Special Summon 1 "Flying Fortress SKY FIRE" from your hand, Deck, or Graveyard.', [
      move(pick('monsters', 'mine', { ...UP, names: ['Trap Reactor Y FI'] }), GY, { cost: true }), move(pick('monsters', 'mine', { ...UP, names: ['Spell Reactor RE'] }), GY, { cost: true }), move(SELF, GY, { cost: true }),
      summon(pick(['hand', 'deck', GY], 'mine', { ...M, names: ['Flying Fortress SKY FIRE'] }))], MAIN)]),
  'Storm Caller': some(['When this card is destroyed by a card effect'], ['mine', 'theirs'].map((heldBy) =>
    effect("When this card is destroyed by a card effect: Its controller takes damage equal to its original ATK.", [lp(heldBy === 'mine' ? 'me' : 'opponent', 0, { equalTo: 'atk', ofSelf: true, sign: -1 })], { from: [GY], trigger: GY, fromField: true, destroyed: true, cause: 'effect', noResponse: true, heldBy }))),
  'Zeta Reticulant': some(['You can Tribute 1 "Eva Token" to Special Summon this card'], [
    effect('You can Tribute 1 "Eva Token" to Special Summon this card from your hand.', [
      move(pick('monsters', 'mine', { ...M, names: ['Eva Token'] }), GY, { cost: true, tribute: true }), summon({ ...SELF, from: ['hand'] })], { from: ['hand'], ...MAIN })]),
};
