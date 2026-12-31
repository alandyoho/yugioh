// Cards the reader can't work out from their text (round 78).
import { MANY, SELF, effect, hard, move, pick, some, spell, stats, summon, target } from './kit.js';

const M = { kind: 'monster' }, GY = 'graveyard';
const ALL = ['spell', 'trap', 'monster'];
const spared = { do: 'turnLock', kind: 'noDamage', theirs: true, say: 'Your opponent takes no further damage this turn' };
const CASTER = { race: 'Spellcaster' };

export default {
  'Ogre of the Scarlet Sorrow': some(["During your opponent's turn, when your opponent declares a second direct attack", "When you do, this card's ATK and DEF", 'The turn this card is Special Summoned with this effect'], [
    effect("During your opponent's turn, when your opponent declares a second direct attack during the same Battle Phase, you can Special Summon this card from your hand. Its ATK and DEF become those of the first monster that attacked directly this turn, and it's the only monster your opponent can attack this turn.", [
      summon({ ...SELF, from: ['hand'] }), stats('self', 0, 0, null, { set: { atk: 'firstDirect', def: 'firstDirect' }, say: 'Its ATK and DEF become those of the first monster that attacked directly' }),
      { do: 'mark', self: true, set: { soleTargetTurn: 'turn' }, say: 'Your opponent can attack no other monster this turn' }], { from: ['hand'], trigger: 'attackDeclared', direct: true, secondDirect: true })]),
  'Confusion Chaff': some('When your opponent declares a second direct attack', [
    spell('Activate only when your opponent declares a second direct attack during the same Battle Phase. Conduct battle between the attacking monster and the first monster that attacked directly.', [
      { do: 'clash', say: 'The attacking monster battles the first monster that attacked directly' }], { whenText: "when your opponent's monster declares a direct attack", ownNeeds: { secondDirect: true } })]),
  'Super Junior Confrontation': some(["When an opponent's monster declares an attack: Negate the battle", 'After that battle, end the Battle Phase'], [
    spell("Activate only when an opponent's monster declares an attack. Negate the battle, and 1 monster with the lowest ATK in face-up Attack Position your opponent controls battles against 1 monster with the lowest DEF in face-up Defense Position you control. After that battle, end the Battle Phase.", [
      { do: 'juniors', say: "Your opponent's Attack Position monster with the lowest ATK battles your Defense Position monster with the lowest DEF instead, then the Battle Phase ends" }], { whenText: "when an opponent's monster declares an attack", boardNeeds: [{ side: 'mine', row: 'm1', min: 1, filter: { ...M, faceUp: true, defense: true } }] })]),
  'The Monarchs Awaken': some('If you have no cards in your Extra Deck', [
    spell('If you have no cards in your Extra Deck: Target 1 face-up Tribute Summoned monster you control; its effects are negated, also it is unaffected by the effects of cards other than this card.', [
      { do: 'unaffected', pick: target('mine', { tributeSummoned: true }), kinds: ALL, stays: true, say: "Target 1 Tribute Summoned monster you control: it is unaffected by other cards' effects" },
      { do: 'mark', pick: target('mine', { tributeSummoned: true }), sameTarget: true, set: { negated: true }, say: 'Its effects are negated' }])]),
  'Spellbook of Judgment': some('During the End Phase of the turn this card was activated', [
    spell('During the End Phase of the turn this card was activated, add "Spellbook" Spell Cards from your Deck to your hand.', [
      { do: 'mark', self: true, set: { judgeTurn: 'turn', judged: 0 }, say: 'In the End Phase, add as many "Spellbook" Spells as Spells activated after this' }], hard()),
    effect('During the End Phase of the turn this card was activated, add "Spellbook" Spell Cards from your Deck to your hand, except "Spellbook of Judgment", up to the number of Spell Cards activated after this card\'s resolution, then, you can Special Summon from your Deck 1 Spellcaster-Type monster whose Level is less than or equal to the number of cards added to your hand by this effect.', [
      move(pick('deck', 'mine', { kind: 'spell', named: 'Spellbook', notNames: ['Spellbook of Judgment'] }, { n: MANY, upTo: true, nJudged: true }), 'hand', { say: 'Add "Spellbook" Spells from your Deck to your hand, up to the number of Spells activated after this card' }),
      summon(pick('deck', 'mine', { ...M, ...CASTER }, { levelMaxMoved: true }), null, { ifDone: true, optional: true, say: 'Special Summon 1 Spellcaster from your Deck, up to that Level' })],
    { from: [GY], trigger: 'phase', phase: 'end', turn: 'both', noResponse: true, ownNeeds: { markNow: 'judgeTurn', markAbove: 'judged' } })]),
  'Gishki Vanity': some('During your Main Phase: You can discard this card', [
    effect("During your Main Phase: You can discard this card; this turn, your opponent cannot activate cards or effects when a \"Gishki\" monster is Ritual Summoned, or when a \"Gishki\" Ritual Spell Card is activated.", [
      move({ ...SELF, from: ['hand'] }, GY, { cost: true, discard: true }), { do: 'turnLock', kind: 'quietSummon', name: 'Gishki', say: 'Your opponent cannot respond to your "Gishki" Ritual Summons and Ritual Spells this turn' }],
    { from: ['hand'], timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
  'Spell Wall': some(['Activate 1 of these effects', 'Your opponent takes no further damage', 'During this turn, no Summon of a Spellcaster', 'Target 1 Spellcaster'], [
    spell('Your opponent takes no further damage this turn. During this turn, no Summon of a Spellcaster-Type monster can be negated, and when a Spellcaster-Type monster is Summoned, your opponent cannot activate cards or effects.', [
      spared, { do: 'turnLock', kind: 'quietSummon', race: 'Spellcaster', say: 'Your opponent cannot respond to Summons of Spellcasters this turn' }]),
    spell('Your opponent takes no further damage this turn. Target 1 Spellcaster-Type monster you control; if it attacks this turn, your opponent cannot activate cards or effects until the end of the Damage Step.', [
      { do: 'mark', pick: target('mine', CASTER), set: { quietAttackTurn: 'turn' }, say: 'Target 1 Spellcaster you control: if it attacks this turn, your opponent cannot activate cards or effects' }, spared])]),
};
