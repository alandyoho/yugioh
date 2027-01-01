// The next thousand cards, second round: more one-off effects made of steps the app already has.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, some, once, detach } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const ST = { kind: 'spelltrap' };
const CARD = { kind: 'card' };
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const STANDBY = { trigger: 'phase', phase: 'standby', turn: 'mine' };
const tribute = (p) => move(p, 'graveyard', { cost: true, tribute: true });
const GRAVE = { ...SELF, from: ['graveyard'] };
const inHand = { ...SELF, from: ['hand'] };
const diedInBattle = { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' };
const setFormation = (filter) => ({ do: 'placeSpell', set: true, pick: pick('deck', 'mine', { named: 'Fire Formation', ...filter }), say: 'Set 1 "Fire Formation" card from your Deck' });
const draw = (n, more = {}) => ({ do: 'draw', n, ...more });
const chrysalis = (to) => some('By Tributing this card while "Neo Space" is on the field', [effect(`By Tributing this card while "Neo Space" is on the field, Special Summon 1 "${to}" from your hand or Deck.`, [
  tribute(SELF), summon(pick(['hand', 'deck'], 'mine', { ...M, names: [to] }))], { boardNeeds: [{ onField: 'Neo Space' }], ...MAIN })]);

export default {
  'Chrysalis Dolphin': chrysalis('Neo-Spacian Aqua Dolphin'),
  'D - Spirit': some(['Special Summon 1 Level 4 or lower "Destiny HERO"', 'You must not control any face-up "Destiny HERO"'], [spell('If you control no face-up "Destiny HERO" monsters: Special Summon 1 Level 4 or lower "Destiny HERO" monster from your hand.', [
    summon(pick('hand', 'mine', { ...M, named: 'Destiny HERO', levelMax: 4 }))], { boardNeeds: [{ side: 'mine', none: true, filter: { ...UP, named: 'Destiny HERO' } }] })]),
  'Destruction of Destiny': some('Send 3 cards from the top of your Deck', [spell('Send 3 cards from the top of your Deck to the Graveyard, and take 1000 damage for each Spell or Trap Card sent to the Graveyard this way.', [
    { do: 'mill', n: 3 }, lp('me', -1000, { perLast: { filter: ST }, say: 'Take 1000 damage for each Spell or Trap sent' })])]),
  'Gishki Zielgigas': some('Once per turn: You can pay 1000', [effect('Once per turn: You can pay 1000 Life Points; draw 1 card, and if you do, reveal it, then, if it was a "Gishki" monster, shuffle 1 card from the field into the Deck.', [
    lp('me', -1000, { cost: true }), draw(1, { show: true }), move(pick(FIELD, 'either', CARD), 'deck', { ifLastIs: { ...M, named: 'Gishki' }, say: 'If it was a "Gishki" monster, shuffle 1 card on the field into the Deck' })], { ...once(), ...MAIN })]),
  'Swift Birdman Joe': some('If you Tribute Summon this card by Tributing', [effect("If you Tribute Summon this card by Tributing a WIND monster, return all Spell and Trap Cards on the field to the owners' hands.", [
    move(all('spelltraps', 'either', ST), 'hand')], { trigger: 'summoned', how: 'tribute', ownNeeds: { tributedWith: { attribute: 'WIND' } } })]),
  'Atomic Firefly': some('When this face-up card on the field attacks', [effect('When this face-up card on the field attacks or is attacked and it is destroyed as a result of battle, the player who destroyed it takes 1000 points of damage.', [lp('opponent', -1000)], diedInBattle)]),
  'Thunder Sea Horse': some('You can discard this card', [effect('You can discard this card; add 2 Level 4 LIGHT Thunder-Type monsters of the same name with 1600 or less ATK from your Deck to your hand.', [
    move(inHand, 'graveyard', { cost: true, discard: true }), move(pick('deck', 'mine', { ...M, race: 'Thunder', attribute: 'LIGHT', level: 4, atkMax: 1600 }, { n: 2, sameName: true }), 'hand')], { from: ['hand'], ...MAIN })]),
  'Soul Reversal': some('Return 1 Flip Effect Monster', [spell('Return 1 Flip Effect Monster from your Graveyard to the top of your Deck.', [move(pick('graveyard', 'mine', { ...M, sub: 'Flip' }), 'deck', { top: true })])]),
  'Blade Rabbit': some('When this card is changed from Attack Position', [effect("When this card is changed from Attack Position to face-up Defense Position, destroy 1 monster on your opponent's side of the field.", [destroy(pick('monsters', 'theirs', M))], { whenText: 'when this card is changed from Attack Position to face-up Defense Position' })]),
  'Elemental HERO Flash': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard: You can banish this card and 3 "Elemental HERO" Monster Cards with different names from your Graveyard to target 1 Normal Spell Card in your Graveyard; add that target to your hand.', [
    move(GRAVE, 'banished', { cost: true }), move(pick('graveyard', 'mine', { ...M, named: 'Elemental HERO' }, { n: 3, differentNames: true }), 'banished', { cost: true }), move(pick('graveyard', 'mine', { kind: 'spell', sub: 'Normal' }, { target: true }), 'hand')], diedInBattle)]),
  'Brotherhood of the Fire Fist - Rooster': some('Once per turn: You can send 1 face-up "Fire Formation"', [effect('Once per turn: You can send 1 face-up "Fire Formation" Spell/Trap you control to the GY; Set 1 "Fire Formation" Spell/Trap directly from your Deck.', [
    move(pick('spelltraps', 'mine', { ...ST, faceUp: true, named: 'Fire Formation' }), 'graveyard', { cost: true }), setFormation(ST)], { ...once(1), ...MAIN })]),
  'Brotherhood of the Fire Fist - Gorilla': some("Once per turn, when this card destroys an opponent's monster", [effect('Once per turn, when this card destroys an opponent\'s monster by battle and sends it to the GY: You can Set 1 "Fire Formation" Spell directly from your Deck.', [setFormation({ kind: 'spell' })], { trigger: 'battleKill', ...once(5) })]),
  'Brotherhood of the Fire Fist - Kirin': some('When this card is Synchro Summoned', [effect('When this card is Synchro Summoned: You can Set 1 "Fire Formation" Spell/Trap Card directly from your Deck.', [setFormation(ST)], { trigger: 'summoned', how: 'synchro' })]),
  'Shadowpriestess of Ohm': some('You can Tribute 1 face-up DARK', [effect('You can Tribute 1 face-up DARK monster you control to inflict 800 damage to your opponent.', [tribute(pick('monsters', 'mine', { ...UP, attribute: 'DARK' })), lp('opponent', -800)], MAIN)]),
  "Man-Thro' Tro'": some('By Tributing 1 Normal Monster', [effect('By Tributing 1 Normal Monster (except a Token) on your side of the field, inflict 800 points of damage to your opponent.', [tribute(pick('monsters', 'mine', { ...UP, frame: 'normal' })), lp('opponent', -800)], MAIN)]),
  'Cross Porter': some('You can send 1 monster you control', [effect('You can send 1 monster you control to the Graveyard and Special Summon 1 "Neo-Spacian" monster from your hand.', [
    move(pick('monsters', 'mine', M), 'graveyard'), summon(pick('hand', 'mine', { ...M, named: 'Neo-Spacian' }), null, { ifDone: true })], MAIN)]),
  'Phoenixian Seed': some('You can send this face-up card', [effect('You can send this face-up card to the Graveyard to Special Summon 1 "Phoenixian Cluster Amaryllis" from your hand.', [
    move(SELF, 'graveyard', { cost: true }), summon(pick('hand', 'mine', { ...M, names: ['Phoenixian Cluster Amaryllis'] }))], MAIN)]),
  "Koa'ki Meiru Urnight": some('Once per turn', [effect('Once per turn, you can reveal 1 "Iron Core of Koa\'ki Meiru" in your hand to Special Summon 1 Level 4 or lower "Koa\'ki Meiru" monster from your Deck, except "Koa\'ki Meiru Urnight".', [
    { do: 'choose', pick: pick('hand', 'mine', { ...CARD, names: ["Iron Core of Koa'ki Meiru"] }), cost: true, reveal: true }, summon(pick('deck', 'mine', { ...M, named: "Koa'ki Meiru", levelMax: 4, except: "Koa'ki Meiru Urnight" }))], { ...once(), ...MAIN })]),
  'Dragunity Darkspear': some('Once per turn', [effect('Once per turn, you can Tribute 1 Dragon-Type "Dragunity" monster to select 1 Level 4 or lower Winged Beast-Type monster in your Graveyard, and Special Summon it.', [
    tribute(pick('monsters', 'mine', { ...UP, race: 'Dragon', named: 'Dragunity' })), summon(pick('graveyard', 'mine', { ...M, race: 'Winged Beast', levelMax: 4 }, { target: true }))], { ...once(), ...MAIN })]),
  'Indomitable Gladiator Beast': { effects: [
    spell('Target 1 face-up "Gladiator Beast" monster you control; it gains 500 ATK until the End Phase.', [stats(target('mine', { named: 'Gladiator Beast' }), 500, 0, 'turn')]),
    effect('While this card is in your Graveyard, you can return 2 "Gladiator Beast" cards from your Graveyard to the Deck to return this card to your hand.', [
      move(pick('graveyard', 'mine', { ...CARD, named: 'Gladiator Beast', other: true }, { n: 2 }), 'deck', { cost: true }), move(GRAVE, 'hand')], { from: ['graveyard'] })] },
  Storm: some(['Destroy as many Spell/Trap Cards you control', 'Destroy all Spell/Trap Cards you control, then'], [spell('Destroy as many Spell/Trap Cards you control as possible, then destroy as many Spell/Trap Cards your opponent controls as possible, up to the number of cards destroyed by this effect.', [
    destroy(all('spelltraps', 'mine', { ...ST, other: true })), destroy(pick('spelltraps', 'theirs', ST, { countLast: {}, upTo: true }), { ifDone: true, say: 'Destroy as many Spell/Trap Cards your opponent controls, up to that number' })])]),
  'Weed Out': some(['Pay 500 Life Points', 'Destroy all face-up Attack Position Level 3'], [spell('Pay 500 Life Points; destroy all face-up Attack Position Level 3 monsters.', [lp('me', -500, { cost: true }), destroy(all('monsters', 'either', { ...UP, attackPosition: true, level: 3 }))])]),
  'Simultaneous Loss': some('Each player sends the top card', [spell('Each player sends the top card of their Deck to the Graveyard.', [{ do: 'mill', n: 1 }, { do: 'millTheirs', n: 1 }])]),
  'Volcanic Recharge': some('Return up to 3 "Volcanic"', [spell('Return up to 3 "Volcanic" Monster Cards from your Graveyard to your Deck.', [move(pick('graveyard', 'mine', { ...M, named: 'Volcanic' }, { n: 3, upTo: true }), 'deck')])]),
  'Call of the Atlanteans': some('Target 3 Level 3 or lower Sea Serpent', [spell('Target 3 Level 3 or lower Sea Serpent-Type monsters in your Graveyard; Special Summon all 3 of them.', [summon(pick('graveyard', 'mine', { ...M, race: 'Sea Serpent', levelMax: 3 }, { n: 3, target: true }))])]),
  'Cloudian Squall': some('During each of your Standby Phases', [spell('During each of your Standby Phases, place 1 Fog Counter on every face-up monster.', [{ do: 'counter', n: 1, kind: 'Fog', pick: all('monsters', 'either', UP) }], STANDBY)]),
  'Fog Control': some('Tribute 1 face-up "Cloudian" monster you control', [spell('Tribute 1 face-up "Cloudian" monster you control; place 3 Fog Counters on 1 face-up monster.', [tribute(pick('monsters', 'mine', { ...UP, named: 'Cloudian' })), { do: 'counter', n: 3, kind: 'Fog', pick: pick('monsters', 'either', UP) }])]),
  'Cloudian - Storm Dragon': some('Once per turn', [effect('Once per turn, you can place 1 Fog Counter on 1 monster on the field.', [{ do: 'counter', n: 1, kind: 'Fog', pick: pick('monsters', 'either', UP) }], { ...once(), ...MAIN })]),
  'Healing Wave Generator': some('Once per turn', [effect("Once per turn, you can select another face-up monster you control to gain Life Points equal to that monster's Level x 100.", [
    { do: 'choose', pick: target('mine', { other: true }) }, lp('me', 0, { levelTimes: 100, say: 'Gain LP equal to its Level x 100' })], { ...once(), ...MAIN })]),
  'Umbral Horror Ghoul': some('Once per turn', [effect('Once per turn: You can make this card\'s ATK 0, and if you do, Special Summon 1 "Umbral Horror" monster with 0 ATK from your hand.', [
    stats('self', 0, 0, null, { set: { atk: 0 } }), summon(pick('hand', 'mine', { ...M, named: 'Umbral Horror', atkMax: 0 }))], { ...once(), ...MAIN })]),
  'Raptor Wing Strike': some('Shuffle 1 "Blackwing" monster', [spell('Shuffle 1 "Blackwing" monster you control into the Main Deck; add 1 "Blackwing" monster from your Deck to your hand.', [
    move(pick('monsters', 'mine', { ...M, named: 'Blackwing' }), 'deck', { cost: true }), move(pick('deck', 'mine', { ...M, named: 'Blackwing' }), 'hand')])]),
  'Generation Shift': some('Target 1 face-up monster you control; destroy', [spell('Target 1 face-up monster you control; destroy that target, then add 1 card with the same name as the destroyed card from your Deck to your hand.', [
    destroy(target('mine')), move(pick('deck', 'mine', CARD, { nameOfLast: true }), 'hand', { ifDone: true, say: 'Add 1 card with the same name from your Deck to your hand' })])]),
  'Time Passage': some('Increase the Level of 1 face-up "Fortune Lady"', [spell('Increase the Level of 1 face-up "Fortune Lady" monster you control by 3, until the End Phase.', [{ do: 'level', pick: target('mine', { named: 'Fortune Lady' }), by: 3, untilEndPhase: true }])]),
  'Faustian Bargain': some('Target 1 Special Summoned monster', [spell('Target 1 Special Summoned monster on either field; send it to the GY, and if you do, Special Summon 1 Level 4 or lower Normal Monster from your hand.', [
    move(pick('monsters', 'either', { ...M, specialSummoned: true }, { target: true }), 'graveyard'), summon(pick('hand', 'mine', { ...M, frame: 'normal', levelMax: 4 }), null, { ifDone: true })])]),
  'Dark-Piercing Light': some('Flip all face-down monsters', [spell("Flip all face-down monsters on your opponent's side of the field face-up.", [{ do: 'position', pick: all('monsters', 'theirs', { ...M, faceDown: true }), to: 'defense' }])]),
  'Rigorous Reaver': some('FLIP: Each player discards 1 card', [effect('FLIP: Each player discards 1 card.', [
    move(pick('hand', 'mine', CARD), 'graveyard', { discard: true }), { do: 'theirStep', step: move(pick('hand', 'mine', CARD), 'graveyard', { discard: true }), say: 'Your opponent discards 1 card' }], { trigger: 'flip' })]),
  'Localized Tornado': some('Shuffle all cards from your hand and Graveyard', [spell('Shuffle all cards from your hand and Graveyard into the Deck.', [move(all(['hand', 'graveyard'], 'mine', { ...CARD, other: true }), 'deck')])]),
  'Laval Volcano Handmaiden': some('When this card is sent to the Graveyard', [effect('When this card is sent to the Graveyard, if you have a "Laval" monster in your Graveyard other than "Laval Volcano Handmaiden": You can send 1 "Laval" monster from your Deck to your Graveyard.', [
    move(pick('deck', 'mine', { ...M, named: 'Laval' }), 'graveyard')], { from: ['graveyard'], trigger: 'graveyard', boardNeeds: [{ pile: 'graveyard', min: 1, filter: { ...M, named: 'Laval', except: 'Laval Volcano Handmaiden' } }] })]),
  Shreddder: some('Once per turn', [effect("Once per turn: You can send 1 Machine-Type monster from your hand to the Graveyard, then target 1 monster your opponent controls with a Level less than or equal to the sent monster's; destroy that target.", [
    move(pick('hand', 'mine', { ...M, race: 'Machine' }, { levelOverTheirs: true }), 'graveyard', { cost: true }), destroy(target('theirs', {}, { levelMaxOfLast: true }))], { ...once(), ...MAIN })]),
  'Rosaria, the Stately Fallen Angel': some(['Must first be Special Summoned', 'Once per turn'], [
    effect('You can Special Summon this card from your hand by banishing 2 Level 7 or higher Plant monsters (1 from your hand and 1 from your Graveyard).', [
      move(pick('hand', 'mine', { ...M, race: 'Plant', levelMin: 7 }, { notSelf: true }), 'banished', { cost: true }), move(pick('graveyard', 'mine', { ...M, race: 'Plant', levelMin: 7 }), 'banished', { cost: true }), summon({ ...SELF, from: ['hand'] })], { from: ['hand'] }),
    effect('Once per turn: You can negate the effects of all other face-up cards currently on the field, until the end of this turn.', [
    { do: 'negate', pick: all('monsters', 'either', { ...UP, other: true }), untilEndOfTurn: true }, { do: 'negate', pick: all('spelltraps', 'either', { ...CARD, faceUp: true }), untilEndOfTurn: true }], { ...once(), ...MAIN })]),
  'Gem-Knight Emerald': some('You can banish this face-up card', [effect('You can banish this face-up card you control and 1 face-up Normal Monster you control to target 1 "Gem-Knight" Fusion Monster in your Graveyard; Special Summon it from the Graveyard.', [
    move(SELF, 'banished', { cost: true }), move(pick('monsters', 'mine', { ...UP, frame: 'normal' }), 'banished', { cost: true }), summon(pick('graveyard', 'mine', { ...M, named: 'Gem-Knight', frame: 'fusion' }, { target: true }))], MAIN)]),
  'Familiar Knight': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard: Each player can Special Summon 1 Level 4 monster from their hand.', [
    summon(pick('hand', 'mine', { ...M, level: 4 }), null, { optional: true }), { do: 'theirStep', theyMay: true, step: summon(pick('hand', 'mine', { ...M, level: 4 })), say: 'Your opponent can Special Summon 1 Level 4 monster from their hand' }], diedInBattle)]),
  'Relinquished Spider': some('If you have 4 or more Insect-Type', [effect('If you have 4 or more Insect-Type monsters in your Graveyard, you can Tribute this card to destroy all face-up Defense Position monsters your opponent controls.', [
    tribute(SELF), destroy(all('monsters', 'theirs', { ...UP, defensePosition: true }))], { boardNeeds: [{ pile: 'graveyard', min: 4, filter: { ...M, race: 'Insect' } }], ...MAIN })]),
  'Naturia Beans': some('When this face-up card is selected as an attack target', [effect('When this face-up card is selected as an attack target, inflict 500 damage to your opponent.', [lp('opponent', -500)], { trigger: 'attackTargeted' })]),
  'Naturia Butterfly': some("Once per turn, when your opponent's monster declares", [effect("Once per turn, when your opponent's monster declares an attack, you can send the top card of your Deck to the Graveyard and negate that attack.", [{ do: 'mill', n: 1, cost: true }, { do: 'negateAttack' }], { trigger: 'attackDeclared', ...once() })]),
  'Aqua Armor Ninja': some("When your opponent's monster declares a direct attack", [effect('When your opponent\'s monster declares a direct attack, if you have another "Ninja" monster in your Graveyard: You can banish this card from your Graveyard to target the attacking monster; negate that attack.', [
    move(GRAVE, 'banished', { cost: true }), { do: 'negateAttack' }], { from: ['graveyard'], trigger: 'attackDeclared', direct: true, boardNeeds: [{ pile: 'graveyard', min: 1, other: true, filter: { ...M, named: 'Ninja' } }] })]),
  'Elemental HERO Ice Edge': some('When this card inflicts battle damage to your opponent by a direct', [effect("When this card inflicts battle damage to your opponent by a direct attack: You can target 1 Set card in your opponent's Spell & Trap Card Zone; destroy that target.", [
    destroy(pick('spelltraps', 'theirs', { ...ST, faceDown: true }, { target: true }))], { trigger: 'battleDamage', direct: true })]),
  Wattpheasant: some('When this card inflicts Battle Damage', [effect('When this card inflicts Battle Damage to your opponent by a direct attack, select 1 face-up monster on the field and remove it from play until the End Phase of this turn.', [
    move(target('either'), 'banished', { comesBack: { when: 'end' } })], { trigger: 'battleDamage', direct: true })]),
  'Medium Piece Golem': some(['When this card is Summoned', "That monster's effect is negated while"], [effect('When this card is Summoned, if you control a "Big Piece Golem", you can Special Summon 1 "Small Piece Golem" from your Deck. That monster\'s effect is negated while it is face-up on the field.', [
    summon(pick('deck', 'mine', { ...M, names: ['Small Piece Golem'] }), null, { negateSummoned: true })], { trigger: 'summoned', how: 'all', boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Big Piece Golem'] } }] })]),
  'Small Piece Golem': some(['When this card is Summoned', "That monster's effect is negated while"], [effect('When this card is Summoned, if you control a "Big Piece Golem", you can Special Summon 1 "Medium Piece Golem" from your Deck. That monster\'s effect is negated while it is face-up on the field.', [
    summon(pick('deck', 'mine', { ...M, names: ['Medium Piece Golem'] }), null, { negateSummoned: true })], { trigger: 'summoned', how: 'all', boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Big Piece Golem'] } }] })]),
  'Mother Spider': some('If you have only Insect-Type monsters in your Graveyard', [effect('If you have only Insect-Type monsters in your Graveyard, you can send 2 face-up Defense Position monsters your opponent controls to the Graveyard and Special Summon this card from your hand.', [
    move(pick('monsters', 'theirs', { ...UP, defensePosition: true }, { n: 2 }), 'graveyard', { cost: true }), summon(inHand)], { from: ['hand'], boardNeeds: [{ pile: 'graveyard', min: 1, filter: { ...M, race: 'Insect' } }, { pile: 'graveyard', none: true, filter: { ...M, notRace: 'Insect' } }], ...MAIN })]),
  'Digvorzhak, King of Heavy Industry': some('Once per turn', [effect("Once per turn: You can detach 1 material from this card; send the top 3 cards of your opponent's Deck to the GY, then, if any monsters were sent to the GY by this effect, destroy cards your opponent controls, up to the number of monsters sent.", [
    detach(), { do: 'millTheirs', n: 3 }, destroy(pick(FIELD, 'theirs', CARD, { countLast: { filter: M }, upTo: true }), { say: 'Destroy cards your opponent controls, up to the number of monsters sent' })], { ...once(), ...MAIN })]),
  'Gem Flash Energy': some('During each of your Standby Phases', [spell('During each of your Standby Phases, inflict damage to your opponent equal to the number of face-up Continuous Spell Cards on the field x 300.', [
    lp('opponent', -300, { per: { places: [{ zone: 'spelltraps', side: 'mine' }, { zone: 'spelltraps', side: 'theirs' }], filter: { kind: 'spell', sub: 'Continuous', faceUp: true }, text: 'face-up Continuous Spell Card on the field' } })], STANDBY)]),
};
