// The second thousand, first round.
import { SELF, pick, target, all, move, summon, destroy, lp, effect, spell, some, once, hard, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const ST = { kind: 'spelltrap' };
const CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const EITHER = { timing: { turn: null, phases: null } };
const GY = 'graveyard';
const inHand = { ...SELF, from: ['hand'] };
const inGY = { ...SELF, from: [GY] };
const ATTACKER = { attacker: true, target: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const cost = { cost: true };
const draw = (n, more = {}) => ({ do: 'draw', n, ...more });
const set1 = (filter) => ({ do: 'placeSpell', set: true, pick: pick('deck', 'mine', filter), say: `Set 1 "${filter.named}" card from your Deck` });
const control = (side, filter, min = 1) => ({ side, min, filter });
const levelOfChosen = (more = {}) => ({ do: 'level', pick: SELF, set: 1, levelOfLast: true, ...more });
// The Sylvans: excavate, send the Plants away, the rest go under the Deck.
const sylvan = (n) => [{ do: 'excavateTop', n, ...(n > 1 ? { chooseN: true } : {}), filter: { ...M, race: 'Plant' }, takeAll: true, to: GY, rest: 'bottom', say: `Excavate ${n > 1 ? `up to ${n} cards` : 'the top card'} of your Deck: Plant monsters go to the graveyard, the rest to the bottom of your Deck` }];
const OTHERWISE = 'Otherwise, place it on the bottom of your Deck';
const lookTop = { do: 'lookTop', say: 'Look at the top card of your Deck, then put it back on the top or the bottom' };
// "in addition to your Normal Summon/Set": from the turn it was Normal Summoned.
const extraFor = (name) => effect(`During the turn this card was Normal Summoned, you can Normal Summon 1 "${name}" monster in addition to your Normal Summon/Set.`, [
  { do: 'bonusNormal', name, say: `You can Normal Summon 1 more "${name}" monster this turn` }], { trigger: 'summoned', how: 'normal' });
const thunder = (name) => effect(`Once per turn: You can Normal Summon 1 Level 4 LIGHT Thunder-Type monster from your hand, except "${name}", as an additional Normal Summon.`, [
  { do: 'bonusNormal', name: '', except: name, attribute: 'LIGHT', race: 'Thunder', level: 4, say: 'You can Normal Summon 1 more Level 4 LIGHT Thunder monster this turn' }], { ...once(), ...MAIN });

export default {
  // Decks: the Sylvans and other looks at the top card.
  'Sylvan Sagequoia': some(['Once per turn: You can excavate the top card', OTHERWISE], [effect('Once per turn: You can excavate the top card of your Deck, and if it is a Plant-Type monster, send it to the Graveyard. Otherwise, place it on the bottom of your Deck.', sylvan(1), { ...once(), ...MAIN })]),
  'Sylvan Peaskeeper': some(['When this card is Normal or Special Summoned: You can excavate', OTHERWISE], [effect('When this card is Normal or Special Summoned: You can excavate the top card of your Deck, and if it is a Plant-Type monster, send it to the Graveyard. Otherwise, place it on the bottom of your Deck.', sylvan(1), { trigger: 'summoned', how: 'any' })]),
  'Sylvan Flowerknight': some(['When this card is Normal Summoned: You can excavate', OTHERWISE], [effect('When this card is Normal Summoned: You can excavate the top card of your Deck, and if it is a Plant-Type monster, send it to the Graveyard. Otherwise, place it on the bottom of your Deck.', sylvan(1), { trigger: 'summoned', how: 'normal' })]),
  'Sylvan Cherubsprout': some('When this card is Special Summoned: You can choose', [effect('When this card is Special Summoned: You can excavate 1 or 2 cards from the top of your Deck, and send any excavated Plant-Type monsters to the Graveyard.', sylvan(2), { trigger: 'summoned', how: 'special' })]),
  'Sylvan Marshalleaf': some('When this card is Normal Summoned: You can choose', [effect('When this card is Normal Summoned: You can excavate 1 or 2 cards from the top of your Deck, and send any excavated Plant-Type monsters to the Graveyard.', sylvan(2), { trigger: 'summoned', how: 'normal' })]),
  'Sylvan Komushroomo': some('When this card is flipped face-up: You can choose', [effect('When this card is flipped face-up: You can excavate 1 to 5 cards from the top of your Deck, and send any excavated Plant-Type monsters to the Graveyard.', sylvan(5), { trigger: 'flip' })]),
  'Sylvan Guardioak': some('Once per turn: You can choose a number from 1 to 3', [effect('Once per turn: You can excavate 1 to 3 cards from the top of your Deck, and send any excavated Plant-Type monsters to the Graveyard.', sylvan(3), { ...once(), ...MAIN })]),
  'Sunlight Unicorn': some(['Once per turn: You can excavate the top card', OTHERWISE], [effect('Once per turn: You can excavate the top card of your Deck, and if it is an Equip Spell Card, add it to your hand. Otherwise, place it on the bottom of your Deck.', [
    { do: 'excavateTop', n: 1, filter: { kind: 'spell', sub: 'Equip' }, takeAll: true, to: 'hand', rest: 'bottom', say: 'Excavate the top card of your Deck: an Equip Spell goes to your hand, anything else to the bottom of your Deck' }], { ...once(), ...MAIN })]),
  'Dark Tinker': some(['When this card you control is sent to the Graveyard', 'Return that card to either the top'], [effect('When this card you control is sent to the Graveyard, look at the top card of your Deck, then return it to either the top or the bottom of the Deck.', [lookTop], { from: [GY], trigger: 'graveyard', fromField: true })]),

  // One more Normal Summon.
  'Constellar Pollux': some('During the turn this card was Normal Summoned', [extraFor('Constellar')]),
  'Evilswarm Castor': some('During the turn this card was Normal Summoned', [extraFor('lswarm')]),
  Pahunder: some('Once per turn: You can Normal Summon 1 Level 4', [thunder('Pahunder')]),
  Mahunder: some('Once per turn: You can Normal Summon 1 Level 4', [thunder('Mahunder')]),

  // Pay, then destroy or return.
  'Solitaire Magician': some(['Once per turn, you can select 1 face-up "Fortune Lady"', 'Reduce the Level of the selected'], [effect('Once per turn: Target 1 face-up "Fortune Lady" monster you control and 1 other face-up monster on the field; reduce the Level of the first by 3, and destroy the other.', [
    { do: 'level', pick: target('mine', { named: 'Fortune Lady', levelMin: 4 }), by: -3 }, destroy(target('either', {}, { notLast: true }))], { ...once(), ...MAIN })]),
  'Lair Wire': some(['Banish 1 Insect-Type monster from your Graveyard and select', 'Destroy the selected monster'], [spell('Remove from play 1 Insect-Type monster from your Graveyard; destroy 1 monster your opponent controls.', [
    move(pick(GY, 'mine', { ...M, race: 'Insect' }), 'banished', cost), destroy(pick('monsters', 'theirs', M, { target: true }))])]),
  'Daigusto Gulldos': some('Once per turn: You can shuffle 2 "Gusto"', [effect('Once per turn: You can shuffle 2 "Gusto" monsters from your Graveyard into the Main Deck to target 1 face-up monster your opponent controls; destroy that target.', [
    move(pick(GY, 'mine', { ...M, named: 'Gusto', mainDeck: true }, { n: 2 }), 'deck', cost), destroy(target('theirs'))], { ...once(), ...MAIN })]),
  'Lavalval Dragon': some('You can shuffle 2 "Laval"', [effect('You can shuffle 2 "Laval" monsters from your Graveyard into your Main Deck to target 1 card your opponent controls; return it to the hand.', [
    move(pick(GY, 'mine', { ...M, named: 'Laval', mainDeck: true }, { n: 2 }), 'deck', cost), move(pick(['monsters', 'spelltraps'], 'theirs', CARD, { target: true }), 'hand')], MAIN)]),
  'Laval Lakeside Lady': some('If this card is in your Graveyard and you have 3', [effect('If you have 3 or more "Laval" monsters with different names in your Graveyard: You can banish this card and 1 other "Laval" monster from your Graveyard to target 1 Set card your opponent controls; destroy that target.', [
    move(inGY, 'banished', cost), move(pick(GY, 'mine', { ...M, named: 'Laval' }), 'banished', cost), destroy(pick(['monsters', 'spelltraps'], 'theirs', { ...CARD, faceDown: true }, { target: true }))], { from: [GY], ...MAIN, boardNeeds: [{ pile: GY, min: 3, distinct: true, filter: { ...M, named: 'Laval' } }] })]),
  'Assault Mercenary': some('Once per turn, you can return 1 "Assault Mode', [effect('Once per turn, you can return 1 "Assault Mode Activate" from your hand or Graveyard to the Deck to destroy 1 Spell or Trap Card your opponent controls.', [
    move(pick(['hand', GY], 'mine', { ...CARD, names: ['Assault Mode Activate'] }), 'deck', cost), destroy(pick('spelltraps', 'theirs', ST))], { ...once(), ...MAIN })]),
  'Arcane Archer of the Forest': some('By Tributing 1 Plant-Type monster', [effect('By Tributing 1 Plant-Type monster on your side of the field, destroy 1 Spell or Trap Card on the field.', [
    move(pick('monsters', 'mine', { ...M, race: 'Plant' }), GY, { cost: true, tribute: true }), destroy(pick('spelltraps', 'either', ST))], MAIN)]),
  'Vylon Epsilon': some('Once per turn: You can send 1 Equip Card equipped', [effect('Once per turn: You can send 1 Equip Card equipped to this card to the Graveyard to target 1 monster your opponent controls; destroy that target.', [
    move(pick('spelltraps', 'mine', { ...CARD, equippedToSelf: true }), GY, cost), destroy(pick('monsters', 'theirs', M, { target: true }))], { ...once(), ...MAIN })]),
  Darklight: some('Tribute 1 DARK monster with 1500 or more ATK', [spell('Tribute 1 DARK monster with 1500 or more ATK; destroy all monsters that were Special Summoned this turn.', [
    move(pick('monsters', 'mine', { ...M, attribute: 'DARK', atkMin: 1500 }), GY, { cost: true, tribute: true }), destroy(all('monsters', 'either', { ...M, specialSummoned: true, arrived: true }))])]),
  'Wrath of Neos': some(['Select 1 face-up "Elemental HERO Neos"', 'Return it to the Deck and destroy'], [spell('Target 1 face-up "Elemental HERO Neos" you control; return it to the Deck and destroy all cards on the field.', [
    move(target('mine', { names: ['Elemental HERO Neos'] }), 'deck'), destroy(all(['monsters', 'spelltraps'], 'either', CARD, { notSelf: true }), { ifDone: true })])]),
  'D - Counter': some('When a "Destiny HERO" monster you control is targeted', [spell('When a "Destiny HERO" monster you control is targeted for an attack: Destroy the attacking monster.', [destroy({ ...ATTACKER, target: false })], { whenText: 'when a "Destiny HERO" monster you control is targeted for an attack' })]),
  'Straight Flush': some("When all of your opponent's Spell & Trap Card Zones", [spell("If all of your opponent's Spell & Trap Card Zones are occupied: Destroy all cards in them.", [
    destroy(all('spelltraps', 'theirs', { ...CARD, notAnyOf: [{ sub: 'Field' }] }))], { boardNeeds: [{ side: 'theirs', row: 'st', min: 5, filter: { ...CARD, notAnyOf: [{ sub: 'Field' }] } }] })]),
  Tornado: some('When there are 3 or more cards in your opponent', [spell("If there are 3 or more cards in your opponent's Spell & Trap Card Zone: Destroy 1 of them.", [
    destroy(pick('spelltraps', 'theirs', { ...CARD, notAnyOf: [{ sub: 'Field' }] }))], { boardNeeds: [{ side: 'theirs', row: 'st', min: 3, filter: { ...CARD, notAnyOf: [{ sub: 'Field' }] } }] })]),
  'Big Burn': some('When your opponent activates a card that targets a monster in the Graveyard', [spell("When your opponent activates a card that targets a monster in the Graveyard: Remove from play all monsters in both players' Graveyards.", [
    move(all(GY, 'either', M), 'banished')], { whenText: 'when your opponent activates a card that targets a monster in the Graveyard' })]),

  // Special Summons.
  'Chronomaly City Babylon': some('Once per turn: You can banish 1 "Chronomaly"', [spell('Once per turn: You can banish 1 "Chronomaly" monster from your Graveyard, then target 1 "Chronomaly" monster in your Graveyard with the same Level as the banished monster; Special Summon it.', [
    move(pick(GY, 'mine', { ...M, named: 'Chronomaly', notFrame: 'xyz' }), 'banished', cost), summon(pick(GY, 'mine', { ...M, named: 'Chronomaly', notFrame: 'xyz' }, { target: true, sameLevelAsLast: true }))], { ...once(), ...MAIN })]),
  'Umbral Horror Ghost': some('During your Main Phase: You can Special Summon this card', [effect('During your Main Phase: You can Special Summon this card and 1 Level 4 or lower Fiend-Type monster from your hand.', [
    summon(inHand), summon(pick('hand', 'mine', { ...M, race: 'Fiend', levelMax: 4 }))], { from: ['hand'], ...hard(), ...MAIN })]),
  'Foolish Revival': some("Select 1 monster from your opponent's Graveyard", [spell("Target 1 monster in your opponent's Graveyard; Special Summon it in face-up Defense Position on your opponent's side of the field.", [
    summon(pick(GY, 'theirs', M, { target: true }), 'defense', { toTheirs: true })])]),
  'Revival Gift': { effects: [spell('Target 1 Tuner monster in your Graveyard; Special Summon it, but its effects are negated, and Special Summon 2 "Gift Fiend Tokens" to your opponent\'s side of the field.', [
    summon(pick(GY, 'mine', { ...M, frame: 'tuner' }, { target: true }), null, { negateSummoned: true }),
    { do: 'token', n: 2, side: 'theirs', token: { name: 'Gift Fiend Token', race: 'Fiend', attribute: 'DARK', level: 3, atk: 1500, def: 1500 }, position: null }])] },  "Viper's Rebirth": some(['If all monsters in your Graveyard are Reptile-Type', 'Special Summon it', 'Destroy it during the End Phase'], [spell('If all monsters in your Graveyard are Reptile-Type: Target 1 non-Tuner monster in your Graveyard; Special Summon it, but destroy it during the End Phase.', [
    summon(pick(GY, 'mine', { ...M, notTuner: true }, { target: true }), null, { endPhase: 'destroy' })], { boardNeeds: [{ pile: GY, none: true, filter: { ...M, notRace: 'Reptile' } }] })]),
  'Bujincarnation': some(['If your opponent controls a monster and you control no monsters: Target 1 "Bujin"', 'They cannot be used as Xyz Material'], [spell('If your opponent controls a monster and you control no monsters: Target 1 "Bujin" monster in your Graveyard and 1 of your banished "Bujin" monsters; Special Summon both targets.', [
    summon(pick(GY, 'mine', { ...M, named: 'Bujin' }, { target: true })), summon(pick('banished', 'mine', { ...M, named: 'Bujin' }, { target: true })),
    { do: 'remind', text: 'They can only be Xyz Material for a Beast, Beast-Warrior or Winged Beast monster' }], { boardNeeds: [control('theirs', M), { side: 'mine', none: true, filter: M }] })]),
  'Crystal Pair': some('When a "Crystal Beast" monster you control is destroyed by battle', [spell('When a "Crystal Beast" monster you control is destroyed by battle and sent to the Graveyard: Place 1 "Crystal Beast" monster from your Deck in your Spell & Trap Zone, then you take no Battle Damage for the rest of this turn.', [
    { do: 'placeSpell', crystal: true, pick: pick('deck', 'mine', { ...M, named: 'Crystal Beast' }), say: 'Place 1 "Crystal Beast" monster from your Deck face-up in your Spell & Trap Zone' },
    { do: 'turnLock', kind: 'noBattleDamage', say: 'You take no battle damage this turn' }], { whenText: 'when a "Crystal Beast" monster you control is destroyed by battle and sent to the Graveyard' })]),

  // Decks, hands and graveyards.
  'Genesis Dragon': some(['Once per turn, you can send 1 Dragon-Type', 'When this card is sent from the field to the Graveyard'], [
    effect('Once per turn, you can send 1 Dragon-Type monster from your hand to the Graveyard to add 1 Dragon-Type monster from your Graveyard to your hand.', [
      move(pick('hand', 'mine', { ...M, race: 'Dragon' }), GY, cost), move(pick(GY, 'mine', { ...M, race: 'Dragon' }), 'hand')], { ...once(), ...MAIN }),
    effect('When this card is sent from the field to the Graveyard, you can return all Dragon-Type monsters from your Graveyard to your Deck.', [move(all(GY, 'mine', { ...M, race: 'Dragon' }), 'deck')], { from: [GY], trigger: 'graveyard', fromField: true })]),
  'Aquamirror Cycle': some('Target 1 WATER monster you control and 2 WATER', [spell('Target 1 WATER monster you control and 2 WATER monsters in your Graveyard; shuffle the first target into the Deck, and if you do, add the second targets to your hand.', [
    move(target('mine', { attribute: 'WATER' }), 'deck'), move(pick(GY, 'mine', { ...M, attribute: 'WATER' }, { n: 2, target: true }), 'hand', { ifDone: true })])]),
  'Survival Instinct': some('Banish any number of Dinosaur-Type', [spell('Banish any number of Dinosaur-Type monsters from your Graveyard; gain 400 Life Points for each.', [
    move(pick(GY, 'mine', { ...M, race: 'Dinosaur' }, { n: MANY, upTo: true }), 'banished', cost), lp('me', 400, { per: { moved: true, text: 'monster banished' } })])]),
  'Bee List Soldier': some('You can Tribute this card and 1 face-up Insect', [effect('You can Tribute this card and 1 face-up Insect monster, except "Bee List Soldier"; draw 2 cards.', [
    move(pick('monsters', 'mine', { ...UP, race: 'Insect', except: 'Bee List Soldier' }), GY, { cost: true, tribute: true }), move(SELF, GY, { cost: true, tribute: true }), draw(2)], MAIN)]),
  'Infestation Infection': some('Once per turn: You can shuffle 1 "lswarm"', [spell('Once per turn: You can shuffle 1 "lswarm" monster from your hand or field into the Main Deck; add 1 "lswarm" monster from your Deck to your hand.', [
    move(pick(['hand', 'monsters'], 'mine', { ...M, named: 'lswarm', mainDeck: true }), 'deck', cost), move(pick('deck', 'mine', { ...M, named: 'lswarm' }), 'hand')], { ...once(), ...MAIN })]),
  'Psychic Path': some(['Pay 800 Life Points and select up to 2', 'Add them to your hand'], [spell('Pay 800 Life Points; add up to 2 of your removed from play Psychic-Type monsters to your hand.', [
    lp('me', -800, cost), move(pick('banished', 'mine', { ...M, race: 'Psychic' }, { n: 2, upTo: true, target: true }), 'hand')])]),
  'Genetic Woman': some(['Once per turn, you can pay 1000 Life Points', 'Add it to your hand'], [effect('Once per turn, you can pay 1000 Life Points; add 1 of your removed from play Psychic-Type monsters to your hand.', [
    lp('me', -1000, cost), move(pick('banished', 'mine', { ...M, race: 'Psychic' }, { target: true }), 'hand')], { ...once(), ...MAIN })]),
  'Justice of Prophecy': some('During your End Phase, if you have activated a "Spellbook"', [effect('During your End Phase, if you have activated a "Spellbook" Spell Card this turn: You can banish this card from the field; add both 1 Level 5 or higher LIGHT or DARK Spellcaster-Type monster and 1 "Spellbook" Spell Card from your Deck to your hand.', [
    move(SELF, 'banished', cost), move(pick('deck', 'mine', { ...M, race: 'Spellcaster', levelMin: 5, anyOf: [{ attribute: 'LIGHT' }, { attribute: 'DARK' }] }), 'hand'), move(pick('deck', 'mine', { kind: 'spell', named: 'Spellbook' }), 'hand')],
    { ...hard(), trigger: 'phase', phase: 'end', turn: 'mine', optional: true, whenText: 'if you have activated a "Spellbook" Spell Card this turn' })]),
  'Karakuri Ninja mdl 7749 "Nanashick"': some('When this card is Normal Summoned: You can draw a number', [effect('When this card is Normal Summoned, you can draw a number of cards equal to the number of face-up Defense Position "Karakuri" monsters you control.', [
    draw(1, { per: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, named: 'Karakuri', defensePosition: true }, text: 'face-up Defense Position "Karakuri" monster you control' } })], { trigger: 'summoned', how: 'normal' })]),
  'Brotherhood of the Fire Fist - Caribou': some('If this card is sent to the Graveyard for the Synchro', [effect('If this card is sent to the Graveyard for the Synchro Summon of a "Fire Fist" monster: You can Set 1 "Fire Formation" Spell Card directly from your Deck.', [
    set1({ kind: 'spell', named: 'Fire Formation' })], { from: [GY], trigger: 'graveyard', fromField: true, whenText: 'if this card was sent to the Graveyard for the Synchro Summon of a "Fire Fist" monster' })]),
  'Dance Princess of the Ice Barrier': some(['Once per turn, if you control another face-up "Ice Barrier"', 'Return the selected Set'], [effect('Once per turn, if you control another "Ice Barrier" monster: You can reveal any number of "Ice Barrier" monsters in your hand; return that many Set Spells/Traps your opponent controls to the hand.', [
    { do: 'choose', reveal: true, cost: true, pick: pick('hand', 'mine', { ...M, named: 'Ice Barrier' }, { n: MANY, upTo: true }) },
    move(pick('spelltraps', 'theirs', { ...ST, faceDown: true }, { countLast: {} }), 'hand')], { ...once(), ...MAIN, boardNeeds: [{ ...control('mine', { ...UP, named: 'Ice Barrier' }), other: true }] })]),

  // Levels, Life Points and positions.
  'Mermail Abyssmander': some(['You can banish this card from your Graveyard to activate', 'Increase the Levels of all "Mermail" monsters you control by 1', 'Increase the Levels of all "Mermail" monsters you control by 2'], [1, 2].map((by) => effect(`You can banish this card from your Graveyard; increase the Levels of all "Mermail" monsters you currently control by ${by}.`, [
    move(inGY, 'banished', cost), { do: 'level', pick: all('monsters', 'mine', { ...UP, named: 'Mermail' }), by }], { from: [GY], ...MAIN, choice: 'You can banish this card from your Graveyard to activate 1 of these effects' }))),
  'Gorgonic Cerberus': some('When this card is Normal Summoned: You can make all Rock', [effect('When this card is Normal Summoned: You can make all Rock-Type monsters you control become Level 3.', [{ do: 'level', pick: all('monsters', 'mine', { ...UP, race: 'Rock' }), set: 3 }], { trigger: 'summoned', how: 'normal' })]),
  'Constellar Siat': some('Once per turn: You can target 1 "Constellar"', [effect("Once per turn: You can target 1 \"Constellar\" monster you control or in your Graveyard; this card's Level becomes the current Level of that monster.", [
    { do: 'choose', pick: pick(['monsters', GY], 'mine', { ...M, named: 'Constellar', levelMin: 1 }, { target: true, notSelf: true }) }, levelOfChosen()], { ...once(), ...MAIN })]),
  'Morphtronic Datatron': some(['While in Attack Position: Once per turn, you can Tribute', 'While in Defense Position: Once per turn, you can inflict'], [
    effect('While in Attack Position: Once per turn, you can Tribute 1 monster to inflict 600 damage to your opponent.', [move(pick('monsters', 'mine', M), GY, { cost: true, tribute: true }), lp('opponent', -600)], { ...once(0), ...MAIN, ownNeeds: { faceUpAttack: true } }),
    effect('While in Defense Position: Once per turn, you can inflict 300 damage to your opponent.', [lp('opponent', -300)], { ...once(1), ...MAIN, ownNeeds: { faceUpDefense: true } })]),
  'Morphtronic Slingen': some('While in Attack Position: Once per turn, you can Tribute', [effect('While in Attack Position: Once per turn, you can Tribute 1 "Morphtronic" monster, except "Morphtronic Slingen", to destroy 1 card on the field.', [
    move(pick('monsters', 'mine', { ...M, named: 'Morphtronic', except: 'Morphtronic Slingen' }), GY, { cost: true, tribute: true }), destroy(pick(['monsters', 'spelltraps'], 'either', CARD))], { ...once(), ...MAIN, ownNeeds: { faceUpAttack: true } })]),
  'Alien Psychic': some('This card is changed to Defense Position when', [effect('This card is changed to Defense Position when it is Normal Summoned or Flip Summoned.', [{ do: 'position', pick: SELF, to: 'defense' }], { trigger: 'summoned', how: 'normalOrFlip' })]),
  'Heliosphere Dragon': some('Once per turn, if you control a Level 8 Dragon', [effect('Once per turn, if you control a Level 8 Dragon-Type monster: You can make this card become Level 8 until the end of this turn.', [
    { do: 'level', pick: SELF, set: 8, untilEndPhase: true }], { ...once(), ...MAIN, boardNeeds: [control('mine', { ...UP, race: 'Dragon', level: 8 })] })]),
  'Life Equalizer': some('When the difference between both players', [spell("When the difference between both players' Life Points is 8000 or more: Both players' Life Points become 3000.", [
    lp('me', 0, { become: 3000, say: 'Your LP become 3000' }), lp('opponent', 0, { become: 3000, say: "Your opponent's LP become 3000" })], { whenText: "when the difference between both players' Life Points is 8000 or more" })]),
  'Venom Shot': some(['If you control a face-up "Venom"', 'Send 1 Reptile-Type monster from your Deck'], [spell('If you control a face-up "Venom" monster, "Vennominaga the Deity of Poisonous Snakes" or "Vennominon the King of Poisonous Snakes": Send 1 Reptile-Type monster from your Deck to the Graveyard and place 2 Venom Counters on 1 face-up monster your opponent controls.', [
    move(pick('deck', 'mine', { ...M, race: 'Reptile' }), GY), { do: 'counter', n: 2, kind: 'Venom', pick: pick('monsters', 'theirs', UP) }], { boardNeeds: [control('mine', { ...UP, anyOf: [{ named: 'Venom' }, { named: 'Vennomin' }] })] })]),
  'TG1-EM1': some('Target 1 monster your opponent controls and 1 "T.G."', [spell('Target 1 monster your opponent controls and 1 "T.G." monster you control; switch control of both monsters.', [
    { do: 'choose', pick: pick('monsters', 'mine', { ...M, named: 'T.G.' }, { target: true }) }, { do: 'swapControl', withLast: true, pick: pick('monsters', 'theirs', M, { target: true }), say: 'Switch control of it with your monster' }])]),
  'Barrier Resonator': some("During either player's turn: You can send this card from your hand", [effect("During either player's turn: You can send this card from your hand to the Graveyard, then target 1 Tuner monster you control; this turn, it cannot be destroyed by battle, also you take no battle damage from attacks involving it.", [
    move(inHand, GY, cost), { do: 'protect', battle: true, pick: target('mine', { frame: 'tuner' }) }, { do: 'remind', text: 'You take no battle damage from attacks involving it this turn' }], { from: ['hand'], ...EITHER })]),
  'Risebell the Star Adjuster': some('When this card is Special Summoned: You can target 1', [1, 2, 3].map((by) => effect(`When this card is Special Summoned: You can target 1 face-up monster on the field; increase its Level by ${by} until the end of this turn.`, [
    { do: 'level', pick: target('either', { levelMin: 1 }), by, untilEndPhase: true }], { trigger: 'summoned', how: 'special', choice: 'Increase its Level by up to 3' }))),
  Overworked: some('Destroy each monster whose ATK is higher', [spell('Destroy each monster whose ATK is higher than its original ATK.', [destroy(all('monsters', 'either', { ...UP, gained: true }))])]),
  'Seven Swords Warrior': some('Once per turn: You can target 1 Equip Card equipped', [effect('Once per turn: You can target 1 Equip Card equipped to this card; send it to the Graveyard.', [
    move(pick('spelltraps', 'mine', { ...CARD, equippedToSelf: true }, { target: true }), GY)], { ...once(5), ...MAIN })]),
  "Koa'ki Meiru Maximus": some('Once per turn, during your Main Phase, you can select and destroy', [effect('Once per turn, during your Main Phase, you can select and destroy 1 card your opponent controls.', [
    destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD, { target: true }))], { ...once(), ...MAIN })]),
  'Naturia Fruitfly': some('Once per turn, you can select 1 face-up monster your opponent controls with 0 DEF', [effect('Once per turn, you can select 1 face-up monster your opponent controls with 0 DEF, and take control of it until the End Phase.', [
    move(target('theirs', { defMax: 0 }), 'field', { control: true, position: 'keep', untilEndPhase: true })], { ...once(), ...MAIN })]),
};
