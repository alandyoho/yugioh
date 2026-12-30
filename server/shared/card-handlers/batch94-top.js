// Ranks changed by a card, Attributes remembered from a Synchro Summon, and effects that need several different cards.
import { SELF, pick, all, move, summon, destroy, lp, effect, spell, some, once, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const XYZ = { ...M, frame: 'xyz' };
const cost = { cost: true };
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const lock = (kind, say) => ({ do: 'turnLock', kind, theirs: true, say });
const attach = { do: 'attachThis', ifDone: true, say: 'Attach this card to it as an Xyz Material' };

const knights = (min) => ({ spread: min, filter: { ...CARD, named: 'Noble Knight' } });
const atEnd = (index, min) => ({ from: ['spelltraps'], trigger: 'phase', phase: 'end', turn: 'mine', ...once(index), boardNeeds: [knights(min)] });
const triarm = (attribute) => ({ ...once(), ...MAIN, ownNeeds: { madeOf: attribute } });
const discard = move(pick('hand', 'mine', CARD), GY, { ...cost, discard: true });
const pharaoh = (name) => ({ choice: 'pharaoh', boardNeeds: [{ pile: GY, min: 1, filter: { ...CARD, names: [name] } }] });
// The card library's name for Cliff is longer than the one printed on the card.
const SCORPIONS = ['Don Zaloog', 'Dark Scorpion - Cliff the Trap Remover', 'Dark Scorpion - Chick the Yellow', 'Dark Scorpion - Gorg the Strong', 'Dark Scorpion - Meanae the Thorn'];

export default {
  'Xyz Shift': some(['Tribute 1 Xyz Monster', 'During the End Phase: Send it'], [
    spell('Tribute 1 Xyz Monster; Special Summon from your Extra Deck 1 monster with the same Type, Attribute, and Rank but a different name, and attach this card to it as an Xyz Material. Send it to the Graveyard during the End Phase.', [
      move(pick('monsters', 'mine', { ...UP, frame: 'xyz' }), GY, { ...cost, tribute: true }),
      summon(pick('extraDeck', 'mine', XYZ, { paid: true, raceOfLast: true, attributeOfLast: true, rankOfLast: true, notNameOfLast: true }), null, { endPhase: 'send' }), attach])]),
  'Noble Knights of the Round Table': some(['3 or more', '6 or more', '9 or more', '12'], [
    effect('During your End Phase, if you have 3 or more "Noble Knight" cards with different names in your Graveyard and/or you control: You can send 1 "Noble Knight" card from your Deck to the Graveyard.', [
      move(pick('deck', 'mine', { ...CARD, named: 'Noble Knight' }), GY)], atEnd(0, 3)),
    effect('During your End Phase, if you have 6 or more: You can Special Summon 1 "Noble Knight" monster from your hand, then you can equip 1 "Noble Arms" Equip Spell Card from your hand to that monster.', [
      summon(pick('hand', 'mine', { ...M, named: 'Noble Knight' })),
      { do: 'equipTo', onLast: true, ifDone: true, pick: pick('hand', 'mine', { kind: 'spell', sub: 'Equip', named: 'Noble Arms' }), say: 'Equip 1 "Noble Arms" Equip Spell from your hand to that monster' }], atEnd(1, 6)),
    effect('During your End Phase, if you have 9 or more: You can target 1 "Noble Knight" monster in your Graveyard; add that target to your hand.', [
      move(pick(GY, 'mine', { ...M, named: 'Noble Knight' }, { target: true }), 'hand')], atEnd(2, 9)),
    effect('During your End Phase, if you have 12: You can draw 1 card.', [{ do: 'draw', n: 1 }], atEnd(3, 12))]),
  "Sacred Serpent's Wake": some(['2 or more', '3 or more', '4:'], [
    spell('If you control 2 different kinds of monsters (Ritual, Fusion, Synchro or Xyz): Target 1 monster in your Graveyard or 1 of your banished monsters; add it to your hand. If you control 3 kinds, also target 1 Trap in your Graveyard; add it to your hand. If you control 4, also target 1 Spell in your Graveyard, except "Sacred Serpent\'s Wake"; add it to your hand.', [
      move(pick([GY, 'banished'], 'mine', M, { target: true }), 'hand'),
      { ...move(pick(GY, 'mine', { kind: 'trap' }, { target: true }), 'hand', { optional: true }), ifKinds: 3 },
      { ...move(pick(GY, 'mine', { kind: 'spell', notNames: ["Sacred Serpent's Wake"] }, { target: true }), 'hand', { optional: true }), ifKinds: 4 }], { boardNeeds: [{ kinds: 2 }] })]),
  'Genex Ally Triarm': some(['WIND', 'WATER', 'DARK', "This card's effects depend"], [
    effect("Once per turn, if a WIND non-Tuner was used to Synchro Summon this card: You can discard 1 card; send 1 random card from your opponent's hand to the Graveyard.", [
      discard, move(pick('hand', 'theirs', CARD, { random: true }), GY)], { ...triarm('WIND'), handNeeds: { theirs: 1 } }),
    effect('Once per turn, if a WATER non-Tuner was used: You can discard 1 card; destroy 1 Spell/Trap Card on the field.', [
      discard, destroy(pick('spelltraps', 'either', CARD, { target: true }))], triarm('WATER')),
    effect('Once per turn, if a DARK non-Tuner was used: You can discard 1 card; destroy 1 face-up LIGHT monster on the field and draw 1 card.', [
      discard, destroy(pick('monsters', 'either', { ...UP, attribute: 'LIGHT' }, { target: true })), { do: 'draw', n: 1, ifDone: true }], triarm('DARK'))]),
  'Genex Ally Triforce': some(["This card's effects depend", 'FIRE:', 'LIGHT:'], [
    effect('If a FIRE non-Tuner was used to Synchro Summon this card and it destroys a monster by battle: Inflict damage to your opponent equal to the ATK of the destroyed monster.', [
      choose({ battled: true, from: [GY], side: 'theirs', filter: M, n: 1, all: false, upTo: false }), lp('opponent', 0, { equalTo: 'atk', sign: -1, needsPick: true })], { trigger: 'battleKill', noResponse: true, ownNeeds: { madeOf: 'FIRE' } }),
    effect('Once per turn, if a LIGHT non-Tuner was used: You can Special Summon 1 LIGHT monster from your Graveyard in face-down Defense Position.', [
      summon(pick(GY, 'mine', { ...M, attribute: 'LIGHT' }, { target: true }), 'set')], { ...once(), ...MAIN, ownNeeds: { madeOf: 'LIGHT' } })]),
  'Noble Arms - Excaliburn': some(['During your turn, except the turn this card was sent', 'Xyz Materials attached to it'], [
    effect('During your turn, except the turn this card was sent to the Graveyard: You can banish this card from your Graveyard, then target 1 "Noble Knight" Xyz Monster you control; Special Summon from your Extra Deck 1 "Noble Knight" Xyz Monster with a different name, using that target as the Xyz Material.', [
      move({ ...SELF, from: [GY] }, 'banished', cost), choose(pick('monsters', 'mine', { ...UP, frame: 'xyz', named: 'Noble Knight' }, { target: true })),
      { do: 'move', to: 'field', rankUp: { by: 0, any: true }, pick: pick('extraDeck', 'mine', { ...XYZ, named: 'Noble Knight' }, { notNameOfLast: true }), say: 'Special Summon 1 "Noble Knight" Xyz Monster with a different name, using that monster as the material' }], { from: [GY], ...hard(), ...MAIN })]),
  'Rank-Down-Magic Numeron Fall': some(['Target 1 "Utopia" monster', 'The monster Xyz Summoned', 'If this card attacks'], [
    spell('Target 1 "Utopia" monster you control; Special Summon from your Extra Deck 1 "Utopia" monster with a lower Rank, using it as the Xyz Material. If the Summoned monster battles an opponent\'s monster, that monster\'s effects are negated during the Battle Phase.', [
      choose(pick('monsters', 'mine', { ...UP, frame: 'xyz', named: 'Utopia' }, { target: true })),
      { do: 'move', to: 'field', rankUp: { by: 0, below: true }, pick: pick('extraDeck', 'mine', { ...XYZ, named: 'Utopia' }), markOnSummon: { fallen: true }, say: 'Special Summon 1 "Utopia" monster with a lower Rank, using that monster as the material' }])]),
  'Xyz Universe': some(['Target 2 face-up Xyz Monsters', 'If you activated this card'], [
    spell('Target 2 face-up Xyz Monsters on the field; send both to the Graveyard, then Special Summon 1 Xyz Monster from your Extra Deck, except a "Number" monster, whose Rank is equal to, or 1 less than, their combined Ranks, and attach this card to it as an Xyz Material. Your opponent takes no further damage this turn.', [
      move(pick('monsters', 'either', { ...UP, frame: 'xyz' }, { n: 2, target: true }), GY),
      summon(pick('extraDeck', 'mine', { ...XYZ, notAnyOf: [{ named: 'Number' }] }, { rankSumOfLast: true }), null, { ifDone: true }), attach,
      lock('noDamage', 'Your opponent takes no further damage this turn')])]),
  Gagagaback: some('During the turn a "Gagaga" monster', [
    spell('If a "Gagaga" monster was destroyed by battle and sent to your Graveyard this turn: Special Summon as many monsters as possible from your Graveyard that were destroyed by battle this turn, in Defense Position, then take 600 damage for each.', [
      summon(pick(GY, 'mine', { ...M, killedNow: true }, { fillZones: true }), 'defense'), lp('me', -600, { perLast: { filter: M } })], { ownNeeds: { killedNamed: 'Gagaga' } })]),
  'Core Blast': some('Once per turn, during your Standby Phase', [
    effect("Once per turn, during your Standby Phase, if your opponent controls more monsters than you do and you control a \"Koa'ki Meiru\" monster: You can destroy cards your opponent controls until they control as many cards as you control monsters.", [
      destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD, { cardGap: true }))], { from: ['spelltraps'], trigger: 'phase', phase: 'standby', turn: 'mine', ...once(), boardNeeds: [{ more: true }, { side: 'mine', min: 1, filter: { ...UP, named: "Koa'ki Meiru" } }] })]),
  'Judgment of the Pharaoh': some(['Pay half', 'Select and activate', 'If "Yu-Jo Friendship"', 'If "Unity"'], [
    spell('If "Yu-Jo Friendship" is in your Graveyard: Pay half your LP; until the end of this turn, your opponent cannot Normal Summon, Set, Flip Summon or Special Summon monsters, or activate monster effects.', [
      lp('me', 'half', cost), lock('noSummon', "Your opponent can't Summon monsters this turn"), lock('noSet', "Your opponent can't Set monsters this turn"), lock('noMonsterEffects', "Your opponent's monsters can't activate their effects this turn")], pharaoh('Yu-Jo Friendship')),
    spell('If "Unity" is in your Graveyard: Pay half your LP; until the end of this turn, negate the effects of all Spells and Traps your opponent controls, and your opponent cannot activate or Set Spells or Traps.', [
      lp('me', 'half', cost), { do: 'negate', pick: all('spelltraps', 'theirs', { ...CARD, faceUp: true }), untilEndOfTurn: true }, lock('noSpellTrapMine', "Your opponent can't activate or Set Spells or Traps this turn")], pharaoh('Unity'))]),
  'Dark Scorpion Combination': some(['When there are "Don Zaloog"', 'In that case'], [
    spell('If you control face-up "Don Zaloog", "Cliff the Trap Remover", "Dark Scorpion - Chick the Yellow", "Dark Scorpion - Gorg the Strong" and "Dark Scorpion - Meanae the Thorn": This turn, they can attack directly, and the battle damage each inflicts that way becomes 400.', [
      { do: 'mark', pick: all('monsters', 'mine', { ...UP, names: SCORPIONS }), set: { directTurn: 'turn', scorpionTurn: 'turn' }, say: 'They can attack directly this turn, for 400 damage each' }], {
      boardNeeds: SCORPIONS.map((name) => ({ side: 'mine', min: 1, filter: { ...UP, names: [name] } })) })]),
  'Spellbook of Life': some(['Banish 1 Spellcaster-Type monster', "The equipped monster's Level"], [
    spell('Reveal 1 other "Spellbook" Spell Card in your hand and banish 1 Spellcaster-Type monster from your Graveyard to target 1 Spellcaster-Type monster in your Graveyard; Special Summon it in Attack Position and equip it with this card. Its Level is increased by the Level of the banished monster.', [
      choose(pick('hand', 'mine', { kind: 'spell', named: 'Spellbook' }, { notSelf: true }), { ...cost, reveal: true }),
      move(pick(GY, 'mine', { ...M, race: 'Spellcaster' }), 'banished', cost),
      summon(pick(GY, 'mine', { ...M, race: 'Spellcaster' }, { target: true }), 'attack', { bond: true }),
      { do: 'level', pick: { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false }, by: 0, byLevelOfLast: 1, paid: true, say: "Increase its Level by the banished monster's Level" }], { ...hard(), boardNeeds: [{ pile: GY, min: 2, filter: { ...M, race: 'Spellcaster' } }] })]),
};
