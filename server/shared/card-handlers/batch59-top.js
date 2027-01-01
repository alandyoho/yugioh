// Cards about what a card had or was equipped to when it left, the opponent's Life Points, and a few one-offs.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, hard, some, MOVED_N, DECLARED } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inGrave = { ...SELF, from: [GY] };
const GONE = [GY, 'banished', 'hand', 'deck'];

export default {
  'Bujintei Tsukuyomi': some('When this card you controlled while face-up', [effect('When this card leaves the field because of your opponent\'s card: You can target Level 4 Beast-Warrior "Bujin" monsters in your GY, up to the number of Xyz Materials this card had; Special Summon them.', [
    summon(pick(GY, 'mine', { ...M, level: 4, race: 'Beast-Warrior', named: 'Bujin' }, { n: 5, upTo: true, target: true, countOf: { leftMaterials: true, text: 'Xyz Materials this card had' } }))], { from: GONE, whenText: "when this card leaves the field because of your opponent's card", ownNeeds: { hadMaterials: true } })]),
  'Googly-Eyes Drum Dragon': some('If this card is destroyed while it has Xyz Material', [effect('If this card is destroyed while it has Xyz Material: You can banish 1 "Super Defense Robot" monster from your Graveyard; Special Summon this card, then you can attach 1 "Super Defense Robot" monster from your Graveyard to it.', [
    move(pick(GY, 'mine', { ...M, named: 'Super Defense Robot' }), 'banished', cost), summon(inGrave), { do: 'attach', attachToLast: true, pick: pick(GY, 'mine', { ...M, named: 'Super Defense Robot' }, { upTo: true }), ifDone: true }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, ownNeeds: { hadMaterials: true } })]),
  'Des Dendle': some("While equipped to a monster by this card's effect", [effect("Each time the equipped monster destroys 1 of your opponent's monsters: Special Summon 1 \"Wicked Plant Token\".", [
    { do: 'token', n: 1, side: 'mine', token: { name: 'Wicked Plant Token', race: 'Plant', attribute: 'EARTH', level: 1, atk: 800, def: 800 }, position: null }], { from: ['spelltraps'], trigger: 'equippedKill', noResponse: true })]),
  'Earthbound Immortal Wiraqocha Rasca': some('If this card is Normal Summoned: Target 1 to 3', [effect("If this card is Normal Summoned: Target 1 to 3 cards you control; shuffle them into the Deck, then discard the same number of random cards from your opponent's hand, and this card gains 1000 ATK for each.", [
    move(pick(FIELD, 'mine', CARD, { n: 3, upTo: true, target: true, notSelf: true }), 'deck'), move(pick('hand', 'theirs', CARD, { n: MOVED_N, random: true }), GY, { discard: true }), stats('self', 1000, 0, null, { perMoved: true })], { trigger: 'summoned', how: 'normal' })]),
  'Tachyon Chaos Hole': some('When a face-up "Galaxy" Xyz Monster(s) you control', [spell('When a "Galaxy" Xyz monster you control is destroyed by your opponent\'s card and sent to the Graveyard: Destroy as many face-up cards your opponent controls as possible, and banish them.', [
    move(all(FIELD, 'theirs', { ...CARD, faceUp: true }), 'banished', { destroy: true })], { whenText: "when a \"Galaxy\" Xyz monster you control is destroyed by your opponent's card and sent to the Graveyard" })]),
  'Lemuria, the Forgotten City': some('Once per turn, during your Main Phase: You can have', [spell('Once per turn, during your Main Phase: You can have all WATER monsters you control gain Levels equal to their number, until the End Phase.', [
    { do: 'level', pick: all('monsters', 'mine', { ...UP, attribute: 'WATER', levelMin: 1 }), by: 1, perPicked: true, untilEndPhase: true, say: 'All your WATER monsters gain Levels equal to how many you control, until the End Phase' }], { ...MAIN, ...once(0) })]),
  'NEX': { effects: [spell('Send 1 face-up "Neo-Spacian" monster you control to the Graveyard; Special Summon 1 Level 4 monster with the same name from your Extra Deck.', [
    move(pick('monsters', 'mine', { ...UP, named: 'Neo-Spacian' }), GY), summon(pick('extraDeck', 'mine', { ...M, level: 4 }, { nameOfLast: true }), null, { ifDone: true })])] },
  'Ghostrick Ghoul': some('Once per turn, during your Main Phase 1', [effect('Once per turn, during your Main Phase 1: You can target 1 "Ghostrick" monster you control; its ATK becomes the combined original ATK of all "Ghostrick" monsters on the field, until the end of your opponent\'s next turn, but only it can attack this turn.', [
    { do: 'choose', pick: target('mine', { named: 'Ghostrick' }) }, stats(target('mine', { named: 'Ghostrick' }), 0, 0, 'next', { sameTarget: true, sumOriginal: { ...UP, named: 'Ghostrick' }, say: 'Its ATK becomes the combined original ATK of all "Ghostrick" monsters on the field' }), { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], { timing: { turn: 'mine', phases: ['main1'] }, ...once(1) })]),
  'Over Limit': { effects: [spell("Pay 500 Life Points; Special Summon from both players' Graveyards as many Normal Monsters as possible with 1000 or less ATK that were destroyed by battle this turn.", [
    lp('me', -500, cost), summon(pick(GY, 'either', { ...M, frame: 'normal', atkMax: 1000, battleLost: 0.5 }, { fillZones: true, upTo: true }))])] },
  'Hazy Flame Sphynx': some('You can declare 1 card type (Monster, Spell', [effect('You can declare 1 card type; send the top card of your Deck to the Graveyard, then if it was that type, you can Special Summon 1 FIRE monster from your hand or Graveyard.', [
    { do: 'declare', what: 'kind', say: 'Declare Monster, Spell or Trap' }, { do: 'mill', n: 1 }, summon(pick(['hand', GY], 'mine', { ...M, attribute: 'FIRE' }), null, { ifLastIs: { kind: DECLARED }, optional: true })], { ...MAIN, ...hard(0) })]),
  'Gemini Trap Hole': { effects: [spell('When a Gemini monster that is treated as an Effect Monster is destroyed by battle: Destroy all monsters your opponent controls.', [
    destroy(all('monsters', 'theirs', M))], { whenText: 'when a Gemini monster that is treated as an Effect Monster is destroyed by battle' })] },
  'Des Volstgalph': some('Each time a Normal or Quick-Play Spell Card', [effect('Each time a Normal or Quick-Play Spell Card resolves: This card gains 200 ATK until the end of this turn.', [
    stats('self', 200, 0, 'turn')], { whenText: 'if a Normal or Quick-Play Spell Card resolves', noResponse: true })]),
  "Sword of Dragon's Soul": some('After damage calculation, if the equipped monster', [spell('After damage calculation, if the equipped monster battled a Dragon monster: Destroy that monster at the end of that Battle Phase.', [
    { do: 'choose', pick: battled({ race: 'Dragon' }) }, { do: 'later', at: 'battleEnd', thisTurn: true, kind: 'destroy', say: 'Destroy it at the end of the Battle Phase' }], { trigger: 'equippedBattled', eitherRole: true, noResponse: true })]),
  'Wattmole': some('If this card attacks a face-down Defense', [effect('If this card attacks a face-down Defense Position monster: You can destroy it immediately, without flipping it face-up or applying damage calculation.', [
    destroy(battled())], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe: { faceDown: true, defense: true }, dsSelf: {} })]),
  'Blue Duston': some('When this card on the field is destroyed', ['mine', 'theirs'].map((heldBy) => effect("When this card on the field is destroyed: Banish 1 random card from its controller's hand, face-down, until the Standby Phase of the next turn.", [
    move(pick('hand', heldBy, CARD, { random: true }), 'banished', { faceDown: true }), { do: 'later', at: 'standby', whose: 'next', nth: 1, kind: 'toHand', say: 'It returns to the hand during the Standby Phase of the next turn' }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, noResponse: true, heldBy }))),
  'Rescue Warrior': some('If this card is destroyed by battle', [effect('If this card is destroyed by battle: Take control of 1 face-up monster your opponent controls that you own.', [
    move(pick('monsters', 'theirs', { ...UP, taken: true }), 'field', { control: true, position: 'keep' })], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' })]),
  'Endless Decay': some('If this card is Normal or Special Summoned', [effect("If this card is Normal or Special Summoned: This card's ATK becomes half your opponent's LP.", [
    stats('self', 0, 0, null, { halfTheirLp: true, say: "This card's ATK becomes half your opponent's Life Points" })], { trigger: 'summoned', how: 'any', noResponse: true })]),
  'Sword Master': some('If a Warrior-Type monster you control attacks', [effect("If a Warrior monster you control attacks your opponent's monster, and it is not destroyed by battle: You can Special Summon this card from your hand at the end of the Damage Step.", [
    summon({ ...SELF, from: ['hand'] })], { from: ['hand'], whenText: "if a Warrior monster you control attacks your opponent's monster, and it is not destroyed by battle" })]),
  'Evigishki Levianima': some('When this card declares an attack: Draw 1 card', [effect('When this card declares an attack: Draw 1 card and reveal it, then if it was a "Gishki" monster, look at 1 random card in your opponent\'s hand.', [
    { do: 'draw', n: 1, show: true }, { do: 'peekHand', ifLastIs: { ...M, named: 'Gishki' }, say: "Look at 1 random card in your opponent's hand" }], { trigger: 'attacks', noResponse: true })]),
  'Heroic Challenger - Ambush Soldier': some(['During your Standby Phase', 'When you do: You can banish this card'], [effect('During your Standby Phase: You can Tribute this card; Special Summon up to 2 "Heroic Challenger" monsters from your hand and/or Graveyard, except "Heroic Challenger - Ambush Soldier". Then you can banish this card from your Graveyard to make all "Heroic Challenger" monsters you control Level 1.', [
    move(SELF, GY, { cost: true, tribute: true }), summon(pick(['hand', GY], 'mine', { ...M, named: 'Heroic Challenger', except: 'Heroic Challenger - Ambush Soldier' }, { n: 2, upTo: true })), move(inGrave, 'banished', { optional: true, ifDone: true, say: 'Banish this card to make your "Heroic Challenger" monsters Level 1' }), { do: 'level', pick: all('monsters', 'mine', { ...UP, named: 'Heroic Challenger' }), set: 1, ifDone: true }], { trigger: 'phase', phase: 'standby', turn: 'mine', ...hard(0) })]),
  'Bujingi Peacock': some(['During your Main Phase 2: You can send this', 'You cannot activate cards or effects the turn'], [effect('During your Main Phase 2: You can send this card from your hand to the Graveyard; add 1 "Bujin" monster from your Deck to your hand. You can only activate "Bujin" cards and effects for the rest of this turn.', [
    move({ ...SELF, from: ['hand'] }, GY, cost), move(pick('deck', 'mine', { ...M, named: 'Bujin' }), 'hand'), { do: 'turnLock', kind: 'onlyNamedActivations', extra: { named: 'Bujin' }, say: 'You can only activate "Bujin" cards for the rest of this turn' }], { from: ['hand'], timing: { turn: 'mine', phases: ['main2'] }, ...hard(0) })]),
  'Bujin Regalia - The Jewel': some('Once per turn, while this card is equipped', [effect('Once per turn: You can attach 1 "Bujin" monster from your hand to the equipped monster as an Xyz Material.', [
    { do: 'choose', pick: pick('monsters', 'mine', UP, { equipped: true }) }, { do: 'attach', attachToLast: true, pick: pick('hand', 'mine', { ...M, named: 'Bujin' }) }], { from: ['spelltraps'], ...MAIN, ownNeeds: { equipped: true }, ...once(1) })]),
  'Past Image': { effects: [spell('If you control a face-up Psychic monster: Target 1 monster your opponent controls; banish it. During the next Standby Phase, it returns in the same battle position.', [
    move(pick('monsters', 'theirs', M, { target: true }), 'banished', { comesBack: { when: 'standby', keepPosition: true } })], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, race: 'Psychic' } }] })] },
  'Worm Solid': some('If your opponent takes Battle Damage from attacking', [effect('If your opponent takes Battle Damage from attacking this card: Destroy 1 Spell or Trap Card your opponent controls at the end of the Damage Step.', [
    destroy(pick('spelltraps', 'theirs', CARD, { target: true }))], { whenText: 'if your opponent takes Battle Damage from attacking this card', noResponse: true })]),
  'Oath of Companionship': { effects: [spell('If you control no monsters that were Special Summoned from the Extra Deck: Target 1 face-up monster your opponent controls that was Special Summoned from the Extra Deck; take control of it until the End Phase.', [
    move(target('theirs', { fromExtra: true }), 'field', { control: true, position: 'keep', untilEndPhase: true })], { boardNeeds: [{ side: 'mine', none: true, filter: { ...M, fromExtra: true } }] })] },
  'Hero Medal': { effects: [effect("If this Set card is destroyed and sent to the Graveyard by your opponent's card effect: Shuffle it into the Deck, then draw 1 card.", [
    move(inGrave, 'deck'), { do: 'draw', n: 1 }], { from: [GY], whenText: "if this Set card is destroyed by your opponent's card effect and sent to your Graveyard", noResponse: true })] },
};
