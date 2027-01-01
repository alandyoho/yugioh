// Cards with one sentence left that the existing steps can carry out.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, some, hard, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const ST = { kind: 'spelltrap' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const inGrave = { ...SELF, from: [GY] };
const cost = { cost: true };
const toss = { cost: true, discard: true };
const tribute = { cost: true, tribute: true };
const has = (side, filter, min = 1, more = {}) => ({ side, min, filter, ...more });
const none = (side, filter = M) => ({ side, none: true, filter });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });
const levels = (p, more) => ({ do: 'level', pick: p, ...more });
const kills = { trigger: 'battleKill' };
const killed = { ...battled(), from: [GY] };
const synchroFor = (words) => ({ from: [GY], whenText: `if this card is sent to the Graveyard for the Synchro Summon of ${words}` });
const setFrom = (kind, named) => ({ do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind, named }), say: `Set 1 "${named}" card from your Deck` });
const token = (name, race, attribute, level, atk, def, more = {}) => ({ do: 'token', n: 1, side: 'mine', token: { name, race, attribute, level, atk, def }, position: null, ...more });
const count = (zone, side, filter, text, more = {}) => ({ places: [].concat(zone).map((z) => ({ zone: z, side })), filter, text, ...more });

export default {
  // ---- Special Summons ----
  'Brotherhood of the Fire Fist - Coyote': some('If you control a "Fire Formation"', [effect('If you control a "Fire Formation" Spell/Trap Card, and no monsters, you can Special Summon this card (from your hand).', [summon(inHand)],
    { from: ['hand'], ...MAIN, boardNeeds: [has('mine', { ...ST, faceUp: true, named: 'Fire Formation' }), none('mine')] })]),
  'Prominence Hand': some('If you control a "Magic Hand"', [effect('If you control a "Magic Hand", "Fire Hand", or "Ice Hand", you can Special Summon this card (from your hand).', [summon(inHand)],
    { from: ['hand'], ...MAIN, boardNeeds: [has('mine', { ...UP, names: ['Magic Hand', 'Fire Hand', 'Ice Hand'] })] })]),
  'Ally of Justice Cosmic Gateway': some('If your opponent controls 2 or more', [effect('If your opponent controls 2 or more monsters, including a LIGHT monster, you can Special Summon this card from your hand.', [summon(inHand)],
    { from: ['hand'], ...MAIN, boardNeeds: [has('theirs', M, 2), has('theirs', { ...UP, attribute: 'LIGHT' })] })]),
  'Big One Warrior': some('During your Main Phase, you can send', [effect('During your Main Phase, you can send 1 Level 1 monster, except this card, from your hand to the Graveyard to Special Summon this card from your hand.', [
    move(pick('hand', 'mine', { ...M, level: 1 }, { notSelf: true }), GY, cost), summon(inHand)], { from: ['hand'], ...MAIN })]),
  'King of the Beasts': some('You can Tribute 1 face-up "Moja"', [effect('You can Tribute 1 face-up "Moja" you control to Special Summon this card from your hand or Graveyard.', [
    move(pick('monsters', 'mine', { ...UP, names: ['Moja'] }), GY, tribute), summon({ ...SELF, from: ['self'] })], { from: ['hand', GY], ...MAIN })]),
  'Lava Dragon': some('You can Tribute this face-up Defense', [effect('You can Tribute this face-up Defense Position card to Special Summon 2 Level 3 or lower Dragon-Type monsters: 1 from your hand, and 1 from your Graveyard.', [
    move(SELF, GY, tribute), summon(pick('hand', 'mine', { ...M, race: 'Dragon', levelMax: 3 })), summon(pick(GY, 'mine', { ...M, race: 'Dragon', levelMax: 3 }))], { ...MAIN, ownNeeds: { faceUpDefense: true } })]),
  'Minoan Centaur': some('You can Tribute this card to Special Summon 2', [effect('You can Tribute this card to Special Summon 2 Level 4 Beast-Warrior-Type Normal Monsters from your Deck.', [
    move(SELF, GY, tribute), summon(pick('deck', 'mine', { ...M, race: 'Beast-Warrior', frame: 'normal', level: 4 }, { n: 2 }))], { ...MAIN })]),
  'Dragunity Militum': some('Once per turn, you can select 1 "Dragunity"', [effect('Once per turn, you can select 1 "Dragunity" card in your Spell & Trap Card Zone, and Special Summon it.', [
    summon(pick('spelltraps', 'mine', { ...M, faceUp: true, named: 'Dragunity' }))], { ...once(), ...MAIN })]),
  'Chaos Infinity': { effects: [spell('Change as many Defense Position monsters on the field as possible to face-up Attack Position, then Special Summon 1 "Meklord" monster from your Deck or Graveyard, but its effects are negated, also it is destroyed during the End Phase.', [
    { do: 'position', pick: all('monsters', 'either', { ...M, defensePosition: true }), to: 'attack' }, summon(pick(['deck', GY], 'mine', { ...M, named: 'Meklord' }), null, { negateSummoned: true, endPhase: 'destroy' })])] },
  'Chronomaly Gordian Knot': some('When this card is Normal Summoned', [effect('When this card is Normal Summoned: You can Special Summon 1 "Chronomaly" monster from your hand, and if you do, this card\'s Level becomes the current Level of that Special Summoned monster.', [
    summon(pick('hand', 'mine', { ...M, named: 'Chronomaly' })), levels(SELF, { set: 1, levelOfLast: true, ifDone: true })], { trigger: 'summoned', how: 'normal' })]),
  'Searing Fire Wall': { effects: [spell('Banish any number of "Laval" monsters from your Graveyard; Special Summon an equal number of "Laval Tokens" (Pyro-Type/FIRE/Level 1/ATK 0/DEF 0) in Defense Position.', [
    move(pick(GY, 'mine', { ...M, named: 'Laval' }, { n: 5, upTo: true }), 'banished', cost), token('Laval Token', 'Pyro', 'FIRE', 1, 0, 0, { n: MOVED_N, asMany: true, position: 'defense' })])] },
  'Jurrac Spinos': some('If this card destroys an opponent', [effect('If this card destroys an opponent\'s monster by battle and sends it to the GY: Special Summon 1 "Spinos Token" (Dinosaur/FIRE/Level 1/ATK 300/DEF 0) in Attack Position to your opponent\'s field.', [
    token('Spinos Token', 'Dinosaur', 'FIRE', 1, 300, 0, { side: 'theirs', position: 'attack' })], kills)]),
  Trigon: some('While equipped to a monster by this effect', [effect('While equipped to a monster by this effect, if the equipped monster destroys an opponent\'s monster by battle, select and Special Summon 1 Level 4 or lower LIGHT Machine-Type monster from your Graveyard.', [
    summon(pick(GY, 'mine', { ...M, attribute: 'LIGHT', race: 'Machine', levelMax: 4 }))], { from: ['spelltraps'], trigger: 'equippedKill' })]),
  // ---- Levels ----
  'Level Tuning': { effects: [spell('Reduce the Level of all face-up monsters you control by 1, until the End Phase.', [levels(all('monsters', 'mine', { ...UP, levelMin: 2 }), { by: -1, untilEndPhase: true })])] },
  'Dark Spider': some('Once per turn, you can increase the Level', [effect('Once per turn, you can increase the Level of 1 face-up Insect-Type monster you control by 2, until the End Phase.', [levels(pick('monsters', 'mine', { ...UP, race: 'Insect', levelMin: 1 }), { by: 2, untilEndPhase: true })], { ...once(), ...MAIN })]),
  'Silent Strider': some('You can send this card from your hand', [effect('You can send this card from your hand to the Graveyard to reduce the Level of 1 monster on the field by 1, until the End Phase.', [
    move(inHand, GY, cost), levels(pick('monsters', 'either', { ...UP, levelMin: 2 }), { by: -1, untilEndPhase: true })], { from: ['hand'], ...MAIN })]),
  'Spear Shark': some('When this card is Normal Summoned', [effect('When this card is Normal Summoned: You can increase the Levels of all Level 3 Fish-Type monsters you currently control by 1.', [levels(all('monsters', 'mine', { ...UP, race: 'Fish', level: 3 }), { by: 1 })], { trigger: 'summoned', how: 'normal' })]),
  'Chronomaly Sol Monolith': some('Once per turn: You can target 1 "Chronomaly"', [effect('Once per turn: You can target 1 "Chronomaly" monster you control; its Level becomes 6.', [levels(target('mine', { named: 'Chronomaly', levelMin: 1 }), { set: 6 })], { ...once(), ...MAIN })]),
  'Heraldic Beast Berners Falcon': some('When this card is Summoned', [effect('When this card is Summoned: You can make all face-up Level 5 or higher monsters you currently control become Level 4.', [levels(all('monsters', 'mine', { ...UP, levelMin: 5 }), { set: 4 })], { trigger: 'summoned', how: 'any' })]),
  // ---- search, draw and recover ----
  'Caam, Serenity of Gusto': some('Once per turn: You can shuffle 2 "Gusto"', [effect('Once per turn: You can shuffle 2 "Gusto" monsters from your Graveyard into the Main Deck; draw 1 card.', [
    move(pick(GY, 'mine', { ...M, named: 'Gusto' }, { n: 2 }), 'deck', cost), { do: 'draw', n: 1 }], { ...once(), ...MAIN })]),
  Magicat: some('If this card is sent to the Graveyard for', [effect('If this card is sent to the Graveyard for the Synchro Summon of a Spellcaster-Type Synchro Monster, you can return 1 Spell Card from your Graveyard to the top of your Deck.', [
    move(pick(GY, 'mine', { kind: 'spell' }), 'deck', { top: true })], synchroFor('a Spellcaster-Type Synchro Monster'))]),
  'Sinister Sprocket': some('If this card is sent to the Graveyard for', [effect('If this card is sent to the Graveyard for the Synchro Summon of a DARK Synchro Monster, you can destroy 1 face-up Spell or Trap Card.', [
    destroy(pick('spelltraps', 'either', { ...ST, faceUp: true }))], synchroFor('a DARK Synchro Monster'))]),
  'Koa\'ki Meiru Sea Panther': some('Once per turn, you can send 1 "Iron Core', [effect('Once per turn, you can send 1 "Iron Core of Koa\'ki Meiru" from your hand to the Graveyard to return 1 Spell Card from your Graveyard to the top of your Deck.', [
    move(pick('hand', 'mine', { ...CARD, names: ["Iron Core of Koa'ki Meiru"] }), GY, cost), move(pick(GY, 'mine', { kind: 'spell' }), 'deck', { top: true })], { ...once(1), ...MAIN })]),
  'Flamvell Dragnov': some('You can banish this card', [effect('You can banish this card in your Graveyard, along with 1 face-up FIRE monster you control, to add 1 "Flamvell Dragnov" from your Deck to your hand.', [
    move(pick('monsters', 'mine', { ...UP, attribute: 'FIRE' }), 'banished', cost), move(inGrave, 'banished', cost), move(pick('deck', 'mine', { ...M, names: ['Flamvell Dragnov'] }), 'hand')], { from: [GY], ...MAIN })]),
  'Sword of Sparkles': some('You can Tribute 1 monster you control', [effect('You can Tribute 1 monster you control to return this card from your Graveyard to the top of your Deck.', [
    move(pick('monsters', 'mine', M), GY, tribute), move(inGrave, 'deck', { top: true })], { from: [GY], ...MAIN })]),
  'Tour Bus To Forbidden Realms': some('FLIP: Add 1 Fiend-Type', [effect('FLIP: Add 1 Fiend-Type monster from your Deck to your hand, except a DARK or LIGHT monster.', [
    move(pick('deck', 'mine', { ...M, race: 'Fiend', notAnyOf: [{ attribute: 'DARK' }, { attribute: 'LIGHT' }] }), 'hand')], { trigger: 'flip' })]),
  'Z-ONE': { effects: [effect('When this Set card is destroyed and sent to the Graveyard, select 1 Continuous Spell or Field Spell Card in your Graveyard, and add it to your hand.', [
    move(pick(GY, 'mine', { kind: 'spell', anyOf: [{ sub: 'Continuous' }, { sub: 'Field' }] }), 'hand')], { from: [GY], whenText: 'when this Set card is destroyed and sent to the Graveyard' })] },
  'Blackwing - Boobytrap': { effects: [effect('When this Set card is destroyed by your opponent\'s card effect while you control a face-up "Blackwing" monster, inflict 1000 damage to your opponent and draw 1 card.', [
    lp('opponent', -1000), { do: 'draw', n: 1 }], { from: [GY], whenText: "when this Set card is destroyed by your opponent's card effect", boardNeeds: [has('mine', { ...UP, named: 'Blackwing' })] })] },
  'Darksea Float': some('When this card on the field is destroyed', [effect('When this card on the field is destroyed by a card effect and sent to the Graveyard, the owner of this card draws 1 card.', [{ do: 'draw', n: 1 }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'effect' })]),
  'X-Saber Axel': some('While you control this face-up card, when a "Saber"', [effect('While you control this face-up card, when a "Saber" monster is destroyed by battle and sent to the Graveyard, draw 1 card.', [{ do: 'draw', n: 1 }], { whenText: 'when a "Saber" monster is destroyed by battle and sent to the Graveyard' })]),
  'Infernity Inferno': { effects: [spell('Discard up to 2 cards, and send the same number of "Infernity" cards from your Deck to the Graveyard.', [
    move(pick('hand', 'mine', CARD, { n: 2, upTo: true }), GY, { discard: true }), move(pick('deck', 'mine', { ...CARD, named: 'Infernity' }, { n: MOVED_N }), GY)])] },
  'Wave-Motion Inferno': some('You can send this face-up card', [effect('You can send this face-up card from the field to the Graveyard to send all cards from your hand to the Graveyard.', [
    move({ ...SELF, from: ['spelltraps'] }, GY, cost), move(all('hand', 'mine', CARD), GY)], { from: ['spelltraps'], ...MAIN })]),
  // ---- the Fire Fists Set a Fire Formation ----
  'Brotherhood of the Fire Fist - Swallow': some('When this card is Normal or Special Summoned', [effect('When this card is Normal or Special Summoned: You can Set 1 "Fire Formation" Trap Card directly from your Deck.', [setFrom('trap', 'Fire Formation')], { trigger: 'summoned', how: 'any' })]),
  // ---- destroy and return ----
  'X-Saber Uruz': some('When this card destroys an opponent', [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard, you can Tribute this card to return the destroyed card to the top of its owner's Deck.", [move(SELF, GY, tribute), move(killed, 'deck', { top: true })], kills)]),
  'Tribe-Shocking Virus': some('Once per turn: You can banish 1 monster', [effect('Once per turn: You can banish 1 monster from your hand; destroy all face-up monsters on the field with the same Type as that monster.', [
    move(pick('hand', 'mine', M), 'banished', cost), destroy(all('monsters', 'either', UP, { raceOfLast: true }))], { ...once(), ...MAIN })]),
  'Edge Hammer': { effects: [spell("Tribute 1 \"Elemental HERO Bladedge\" to target 1 monster your opponent controls; destroy that target and inflict damage to your opponent equal to that target's original ATK.", [
    move(pick('monsters', 'mine', { ...M, names: ['Elemental HERO Bladedge'] }), GY, tribute), destroy(target('theirs', { faceUp: undefined })), lp('opponent', 0, { equalTo: 'atk', original: true, sign: -1, needsPick: true })])] },
  'Gravelstorm': { effects: [spell('Target 1 Spell/Trap Card on each side of the field; return them to the hand.', [
    move(pick('spelltraps', 'mine', ST, { target: true, notSelf: true }), 'hand'), move(pick('spelltraps', 'theirs', ST, { target: true }), 'hand')])] },
  'Full House': { effects: [spell('Target 2 other face-up Spell/Trap Cards and 3 Set Spell/Trap Cards, on the field; destroy them.', [
    destroy(pick('spelltraps', 'either', { ...ST, faceUp: true }, { n: 2, target: true, notSelf: true })), destroy(pick('spelltraps', 'either', { ...ST, faceDown: true }, { n: 3, target: true, notSelf: true }))])] },
  'Contact with Gusto': { effects: [spell("Target 2 \"Gusto\" monsters in your Graveyard and 1 card your opponent controls; shuffle both targets in your Graveyard into the Deck, then destroy the opponent's target.", [
    move(pick(GY, 'mine', { ...M, named: 'Gusto' }, { n: 2, target: true }), 'deck'), destroy(pick(FIELD, 'theirs', CARD, { target: true }), { ifDone: true })])] },
  "Koa'ki Meiru Tornado": { effects: [spell('You can return 1 "Iron Core of Koa\'ki Meiru" from your hand to the top of the Deck to destroy all Special Summoned monsters your opponent controls.', [
    move(pick('hand', 'mine', { ...CARD, names: ["Iron Core of Koa'ki Meiru"] }), 'deck', { cost: true, top: true }), destroy(all('monsters', 'theirs', { ...M, specialSummoned: true }))])] },
  'Ruthless Denial': { effects: [spell("Select 1 monster you control and send it to the Graveyard, and send 1 random card in your opponent's hand to the Graveyard.", [
    move(pick('monsters', 'mine', M, { target: true }), GY), move(pick('hand', 'theirs', CARD, { random: true }), GY)])] },
  'Saber Slash': { effects: [spell('Destroy a number of face-up cards on the field equal to the number of face-up Attack Position "X-Saber" monsters you control.', [
    destroy(pick(FIELD, 'either', { ...CARD, faceUp: true }, { notSelf: true, countOf: count('monsters', 'mine', { ...UP, attackPosition: true, named: 'X-Saber' }, 'Attack Position "X-Saber" monsters you control') }))])] },
  'Ally of Justice Cyclone Creator': some('Once per turn, you can discard 1 card', [effect('Once per turn, you can discard 1 card from your hand to return Spell/Trap Cards from the field to the hand equal to the number of face-up Tuner monsters on the field.', [
    move(pick('hand', 'mine', CARD), GY, toss), move(pick('spelltraps', 'either', ST, { countOf: { places: [{ zone: 'monsters', side: 'mine' }, { zone: 'monsters', side: 'theirs' }], filter: { ...UP, frame: 'tuner' }, text: 'face-up Tuner monsters on the field' } }), 'hand')], { ...once(), ...MAIN })]),
  // ---- damage ----
  'Seismic Crasher': some('Twice per turn, you can send', [effect('Twice per turn, you can send 1 face-up Continuous Spell or Continuous Trap Card you control to the Graveyard to inflict 500 damage to your opponent.', [
    move(pick('spelltraps', 'mine', { ...ST, faceUp: true, sub: 'Continuous' }), GY, cost), lp('opponent', -500)], { limit: { per: 'turn', index: 0, times: 2 }, ...MAIN })]),
  'Flamvell Grunika': some('When this card destroys a monster', [effect('When this card destroys a monster by battle and sends it to the Graveyard, inflict damage to your opponent equal to the Level of the destroyed monster x 200.', [
    { do: 'choose', pick: killed }, lp('opponent', 0, { levelTimes: -200 })], kills)]),
  'Flame Spirit Ignis': some('You can Tribute 1 face-up FIRE', [effect('You can Tribute 1 face-up FIRE monster to inflict 100 damage to your opponent for each FIRE monsters in your Graveyard.', [
    move(pick('monsters', 'mine', { ...UP, attribute: 'FIRE' }), GY, tribute), lp('opponent', -100, { per: count(GY, 'mine', { ...M, attribute: 'FIRE' }, 'FIRE monster in your Graveyard') })], MAIN)]),
  'Castle Gate': some('Once per turn, if this card is in face-up', [effect("Once per turn, if this card is in face-up Attack Position, you can Tribute 1 Level 5 or lower monster to inflict damage to your opponent equal to that monster's original ATK.", [
    move(pick('monsters', 'mine', { ...M, levelMax: 5 }), GY, tribute), lp('opponent', 0, { equalTo: 'atk', original: true, sign: -1, needsPick: true })], { ...once(), ...MAIN, ownNeeds: { faceUpAttack: true } })]),
  Wattcannon: some('Once per turn, when a Level 4', [effect('Once per turn, when a Level 4 or lower Thunder-Type monster(s) is Normal or Special Summoned to the field, inflict 600 damage to your opponent.', [lp('opponent', -600)], { from: ['spelltraps'], ...once(), whenText: 'when a Level 4 or lower Thunder-Type monster is Normal or Special Summoned' })]),
  'Red Duston': some('When this card on the field is destroyed', ['mine', 'theirs'].map((heldBy) => effect('When this card on the field is destroyed: The controller takes 500 damage.', [lp(heldBy === 'mine' ? 'me' : 'opponent', -500)], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, noResponse: true, heldBy }))),
  // ---- attacks and protection ----
  'Assault Armor': some('During your Main Phase 1, you can send', [effect('During your Main Phase 1, you can send this equipped card to the Graveyard to allow the equipped monster to attack twice during each Battle Phase this turn.', [
    { do: 'attackTwice', pick: pick('monsters', 'mine', M, { equipped: true }) }, move({ ...SELF, from: ['spelltraps'] }, GY)], { from: ['spelltraps'], timing: { turn: 'mine', phases: ['main1'] } })]),
  'Oni-Gami Combo': { effects: [spell('Target 1 face-up Xyz Monster you control and detach all of its Xyz Material; this turn, that target can attack twice during the same Battle Phase.', [
    { do: 'stripMaterials', pick: target('mine', { frame: 'xyz', hasMaterial: true }) }, { do: 'attackTwice', pick: target('mine', { frame: 'xyz' }), sameTarget: true }])] },
  Wattkey: { effects: [spell('Face-up "Watt" monsters you control can attack your opponent directly this turn.', [{ do: 'attackDirect', pick: all('monsters', 'mine', { ...UP, named: 'Watt' }) }])] },
  Gagagaguard: { effects: [spell('If you control 2 or more face-up "Gagaga" monsters: This turn, monsters you control cannot be destroyed by battle or by card effects.', [
    { do: 'protect', battle: true, effects: true, pick: all('monsters', 'mine', M) }], { boardNeeds: [has('mine', { ...UP, named: 'Gagaga' }, 2)] })] },
  'Influence Dragon': some('Once per turn: You can target 1 face-up monster', [effect('Once per turn: You can target 1 face-up monster you control; it becomes Dragon-Type until the End Phase.', [
    { do: 'mark', pick: target('mine'), set: { dragonTurn: 'turn' }, say: 'It becomes Dragon-Type until the End Phase' }], { ...once(), ...MAIN })]),
  // ---- Xyz ----
  'Numbers Overlay Boost': { effects: [spell('Target 1 "Number" Xyz Monster you control that has no Xyz Materials; attach 2 monsters from your hand to that face-up Xyz Monster, as Xyz Materials.', [
    { do: 'choose', pick: target('mine', { frame: 'xyz', named: 'Number', noMaterial: true }) }, { do: 'attach', attachToLast: true, pick: pick('hand', 'mine', M, { n: 2 }) }])] },
  'Reeze, Whirlwind of Gusto': some('Once per turn: You can return 1 card', [effect('Once per turn: You can return 1 card from your hand to the bottom of the Deck to target 1 monster your opponent controls and 1 face-up "Gusto" monster you control; switch control of both monsters.', [
    move(pick('hand', 'mine', CARD), 'deck', { cost: true, bottom: true }), { do: 'choose', pick: target('mine', { named: 'Gusto' }) }, { do: 'swapControl', pick: target('theirs', { faceUp: undefined }), withLast: true }], { ...once(), ...MAIN })]),
  'Counter Cleaner': { effects: [spell('Pay 500 Life Points. Remove all counters from the field.', [lp('me', -500, cost), { do: 'clearCounters', pick: all(FIELD, 'either', { ...CARD, faceUp: true, hasCounters: true }), say: 'Remove all counters from the field' }])] },
};
