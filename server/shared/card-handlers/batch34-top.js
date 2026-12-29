// Extra Deck monsters whose effects the coverage report used to miss.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, some, once, MANY, MOVED_N } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const ST = { kind: 'spelltrap' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const cost = { cost: true };
const synchro = { trigger: 'summoned', how: 'synchro' };
const special = { trigger: 'summoned', how: 'special' };
const hits = { trigger: 'battleDamage' };
const direct = { trigger: 'battleDamage', direct: true };
const kills = { trigger: 'battleKill' };
const handToTop = move(pick('hand', 'theirs', CARD, { random: true }), 'deck', { top: true });
const block = (n) => ({ do: 'blockZones', n, side: 'theirs', rows: ['m1'], until: 'source', say: `Choose up to ${n} of your opponent's Monster Zones that can't be used` });
const destroyedByFoe = "if this card is destroyed by your opponent's card and sent to the Graveyard";
const swapRobo = (name) => some(['You can Special Summon', 'You cannot use this effect during the same turn'], [effect(`You can Special Summon "${name}" by returning this card from the field to the Extra Deck.`, [
  move(SELF, 'deck', cost), summon(pick('extraDeck', 'mine', { ...M, names: [name] }))], { ...MAIN, ownNeeds: { notSpecialTurn: true } })]);

export default {
  'Reaper on the Nightmare': some('If this card successfully attacks', [effect("When this card inflicts battle damage to your opponent by a direct attack: Discard 1 random card from their hand.", [
    move(pick('hand', 'theirs', CARD, { random: true }), GY, { discard: true })], direct)]),
  'Ojama King': some(['Select up to 3 of your opponent', 'The selected zones cannot be used'], [effect("Select up to 3 of your opponent's Monster Zones; they can't be used.", [block(3)], special)]),
  'Ojama Knight': some(['Select up to 2 of your opponent', 'The selected zones cannot be used'], [effect("Select up to 2 of your opponent's Monster Zones; they can't be used.", [block(2)], special)]),
  'X-Saber Urbellum': some('When this card inflicts Battle Damage', [effect('When this card inflicts Battle Damage to your opponent while they have 4 or more cards in their hand: Place 1 random card from their hand on top of their Deck.', [handToTop], { ...hits, handNeeds: { theirs: 4 } })]),
  Wattchimera: some('When this card inflicts Battle Damage', [effect("When this card inflicts Battle Damage to your opponent by a direct attack: Place 1 random card from your opponent's hand on top of their Deck.", [handToTop], direct)]),
  'Dark Blade the Dragon Knight': some('Each time this card inflicts Battle Damage', [effect("Each time this card inflicts Battle Damage to your opponent, you can banish up to 3 monsters from your opponent's Graveyard.", [
    move(pick(GY, 'theirs', M, { n: 3, upTo: true, target: true }), 'banished')], hits)]),
  'Flamvell Uruquizas': some('This card gains 300 ATK each time', [effect('This card gains 300 ATK each time it inflicts Battle Damage to your opponent.', [stats('self', 300, 0)], hits)]),
  'Iron Chain Dragon': some('You can banish all', [effect('You can banish all "Iron Chain" monsters from your Graveyard; this card gains 200 ATK for each, until the End Phase.', [
    move(all(GY, 'mine', { ...M, named: 'Iron Chain' }), 'banished', cost), stats('self', 200, 0, 'turn', { perMoved: true })], MAIN)]),
  'Jurrac Meteor': some(['When this card is Synchro Summoned', 'Then, you can Special Summon 1 Tuner'], [effect('When this card is Synchro Summoned, destroy all cards on the field. Then, you can Special Summon 1 Tuner monster from your Graveyard.', [
    destroy(all(FIELD, 'either', CARD)), summon(pick(GY, 'mine', { ...M, frame: 'tuner' }), null, { optional: true })], synchro)]),
  'Cyberdark Dragon': some('When this monster is Special Summoned', [effect('When this monster is Special Summoned: Target 1 Dragon monster in your Graveyard; equip it to this card.', [
    { do: 'equipTo', pick: pick(GY, 'mine', { ...M, race: 'Dragon' }, { target: true }) }], special)]),
  'XX-Saber Gottoms': some('You can Tribute 1', [effect('You can Tribute 1 "X-Saber" monster; discard 1 random card from your opponent\'s hand.', [
    move(pick('monsters', 'mine', { ...M, named: 'X-Saber' }), GY, { cost: true, tribute: true }), move(pick('hand', 'theirs', CARD, { random: true }), GY, { discard: true })], MAIN)]),
  'Psychic Lifetrancer': some('Once per turn, you can banish 1 Psychic', [effect('Once per turn, you can banish 1 Psychic monster from your Graveyard; gain 1200 LP.', [
    move(pick(GY, 'mine', { ...M, race: 'Psychic' }), 'banished', cost), lp('me', 1200)], { ...once(), ...MAIN })]),
  'Dewloren, Tiger King of the Ice Barrier': some(['Once per turn, you can return any number', 'For each card returned'], [effect("Once per turn, you can return any number of face-up cards you control to the owner's hand; this card gains 500 ATK for each, until the End Phase.", [
    move(pick(FIELD, 'mine', { ...CARD, faceUp: true }, { n: MANY, upTo: true, notSelf: true }), 'hand'), stats('self', 500, 0, 'turn', { perMoved: true })], { ...once(), ...MAIN })]),
  'XX-Saber Hyunlei': some('When this card is Synchro Summoned', [effect('When this card is Synchro Summoned: You can destroy up to 3 Spell or Trap Cards on the field.', [
    destroy(pick('spelltraps', 'either', ST, { n: 3, upTo: true, target: true }))], synchro)]),
  'Super Roboyarou': swapRobo('Super Robolady'),
  'Super Robolady': swapRobo('Super Roboyarou'),
  'Mokey Mokey King': some('When this card is removed from the field', [effect('When this card leaves the field: You can Special Summon as many "Mokey Mokey" as possible from your Graveyard.', [
    summon(pick(GY, 'mine', { ...M, names: ['Mokey Mokey'] }, { n: 5, fillZones: true }))], { from: [GY], whenText: 'when this card leaves the field' })]),
  'Black Brutdrago': some(['Once per turn, you can send 1 Gemini', 'When this card is destroyed and sent', 'The Special Summoned Gemini monster'], [
    effect('When this card is destroyed and sent to the Graveyard: You can target 1 Gemini monster in your Graveyard; Special Summon it, and it gains its effects.', [
      summon(pick(GY, 'mine', { ...M, sub: 'Gemini' }, { target: true }), null, { markOnSummon: { geminiActive: true } })], { from: [GY], whenText: 'when this card is destroyed and sent to the Graveyard' }),
    effect('Once per turn, you can send 1 Gemini monster from your hand to the Graveyard; destroy 1 Spell or Trap Card your opponent controls.', [
    move(pick('hand', 'mine', { ...M, sub: 'Gemini' }), GY, cost), destroy(pick('spelltraps', 'theirs', ST, { target: true }))], { ...once(), ...MAIN })]),
  'Dragunity Knight - Barcha': some('When this card is Synchro Summoned', [effect('When this card is Synchro Summoned: You can equip any number of Dragon "Dragunity" monsters from your Graveyard to this card.', [
    { do: 'equipTo', pick: pick(GY, 'mine', { ...M, race: 'Dragon', named: 'Dragunity' }, { n: 5, upTo: true, target: true }) }], synchro)]),
  'Junk Gardna': some(['Once per turn, you can select 1 monster your opponent controls', 'This effect can be activated during either'], [effect("Once per turn, during either player's turn, you can target 1 monster your opponent controls; change its battle position.", [
    { do: 'position', pick: pick('monsters', 'theirs', M, { target: true }), to: 'other' }], { ...once(), timing: { turn: null, phases: null } })]),
  'Reptilianne Hydra': some('When this card is Synchro Summoned', [effect('When this card is Synchro Summoned: Destroy all face-up monsters with 0 ATK your opponent controls, and draw 1 card for each destroyed.', [
    destroy(all('monsters', 'theirs', UP, { zeroAtkNow: true })), { do: 'draw', n: MOVED_N, ifDone: true }], synchro)]),
  'Ambulance Rescueroid': some('Once per turn, when a monster on your side', [effect('Once per turn, when a monster you control is destroyed by battle and sent to the Graveyard: You can Special Summon it in Defense Position.', [
    summon(pick(GY, 'mine', { ...M, killedNow: true }), 'defense')], { ...once(), whenText: 'when a monster you control is destroyed by battle and sent to your Graveyard' })]),
  'Infernity Doom Dragon': some(['Once per turn, if you have no cards in your hand', 'Destroy that monster and inflict', 'This card cannot attack during the same turn'], [effect("Once per turn, if you have no cards in your hand: You can target 1 monster your opponent controls; destroy it and inflict damage equal to half its ATK. This card can't attack this turn.", [
    destroy(pick('monsters', 'theirs', M, { target: true })), lp('opponent', 0, { equalTo: 'atk', half: true, sign: -1, needsPick: true, ifDone: true }), { do: 'selfNoAttack' }], { ...once(), ...MAIN, ownNeeds: { emptyHand: true } })]),
  'Gladiator Beast Gaiodiaz': some('At the end of the Battle Phase', [effect('At the end of the Battle Phase, if this card attacked or was attacked: You can return it to the Extra Deck; Special Summon 2 "Gladiator Beast" monsters from your Deck, except "Gladiator Beast Spartacus".', [
    move(SELF, 'deck', cost), summon(pick('deck', 'mine', { ...M, named: 'Gladiator Beast', except: 'Gladiator Beast Spartacus' }, { n: 2 }))], { trigger: 'phase', phase: 'battleEnd', battledThisTurn: true })]),
  'Scrap Twin Dragon': some(['Once per turn, you can select 1 card you control', 'Destroy the one you control'], [effect('Once per turn: You can target 1 card you control and 2 cards your opponent controls; destroy yours, and return theirs to the hand.', [
    destroy(pick(FIELD, 'mine', CARD, { target: true })), move(pick(FIELD, 'theirs', CARD, { n: 2, target: true }), 'hand', { ifDone: true })], { ...once(), ...MAIN })]),
  'Atomic Scrap Dragon': some(['Once per turn, you can select 1 card you control', 'Destroy your selected card'], [effect("Once per turn: You can target 1 card you control and up to 3 cards in your opponent's Graveyard; destroy yours, and return theirs to the Deck.", [
    destroy(pick(FIELD, 'mine', CARD, { target: true })), move(pick(GY, 'theirs', CARD, { n: 3, upTo: true, target: true }), 'deck', { ifDone: true })], { ...once(), ...MAIN })]),
  'Ultimate Axon Kicker': some('When this card destroys', [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: Gain LP equal to its ATK.", [
    { do: 'choose', pick: { ...battled(M), from: [GY] } }, lp('me', 0, { equalTo: 'atk', sign: 1 })], kills)]),
  'Hydro Genex': some('When this card destroys', [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: Gain LP equal to its ATK.", [
    { do: 'choose', pick: { ...battled(M), from: [GY] } }, lp('me', 0, { equalTo: 'atk', sign: 1 })], kills)]),
  Watthydra: some(['When this card inflicts Battle Damage', 'Add that card to your hand'], [effect('When this card inflicts Battle Damage to your opponent by a direct attack: Banish 1 card from your Deck; add it to your hand during your 2nd Standby Phase.', [
    move(pick('deck', 'mine', CARD), 'banished'), { do: 'later', at: 'standby', whose: 'mine', nth: 2, kind: 'toHand' }], direct)]),
  'Ally of Justice Field Marshal': some('When this card attacks a face-down', [effect('When this card attacks a face-down Defense Position monster, destroys it by battle, and sends it to the Graveyard: Draw 1 card.', [
    { do: 'draw', n: 1 }], { ...kills, selfAttacked: true, whenText: 'if the monster it attacked was face-down' })]),
  'Ancient Flamvell Deity': some(['When this card is Synchro Summoned', 'This card gains 200 ATK for each'], [effect("When this card is Synchro Summoned: Banish cards from your opponent's Graveyard up to the number of cards in their hand; this card gains 200 ATK for each.", [
    move(pick(GY, 'theirs', CARD, { upTo: true, countOf: { zone: 'hand', side: 'theirs', filter: CARD, text: "cards in your opponent's hand" } }), 'banished'), stats('self', 200, 0, null, { perMoved: true })], synchro)]),
  'Lightning Tricorn': some('If this card is destroyed by your opponent', [effect('If this card is destroyed by your opponent\'s card: You can target 1 "Thunder Unicorn" or "Voltic Bicorn" in your Graveyard; Special Summon it.', [
    summon(pick(GY, 'mine', { ...M, names: ['Thunder Unicorn', 'Voltic Bicorn'] }, { target: true }))], { from: [GY], whenText: destroyedByFoe })]),
  'Voltic Bicorn': some('If this card is destroyed by your opponent', [effect("If this card is destroyed by your opponent's card: Both players send the top 7 cards of their Deck to the Graveyard.", [
    { do: 'mill', n: 7 }, { do: 'millTheirs', n: 7 }], { from: [GY], whenText: destroyedByFoe })]),
  'Locomotion R-Genex': some(['When this card is Synchro Summoned', "(If it's a tie"], [effect('When this card is Synchro Summoned: Take control of the face-up monster your opponent controls with the highest Level.', [
    move(pick('monsters', 'theirs', { ...UP, notFrame: 'xyz', extreme: { way: 'highest', stat: 'level' } }), 'field', { control: true, position: 'keep' })], synchro)]),
  'Mist Valley Thunder Lord': some(['Once per turn, you can select 1 card you control', 'Return it to the hand', 'This effect can be activated during either'], [effect("Once per turn, during either player's turn: You can target 1 card you control; return it to the hand, and this card gains 500 ATK until the End Phase.", [
    move(pick(FIELD, 'mine', CARD, { target: true }), 'hand'), stats('self', 500, 0, 'turn', { ifDone: true })], { ...once(), timing: { turn: null, phases: null } })]),
  'Windmill Genex': some('You can send 1 card from your hand', [effect('You can send 1 card from your hand to the Graveyard; destroy 1 face-down Spell or Trap Card.', [
    move(pick('hand', 'mine', CARD), GY, cost), destroy(pick('spelltraps', 'either', { ...CARD, faceDown: true }, { target: true }))], MAIN)]),
  'Zeman the Ape King': some("When an opponent's monster declares", [effect("When an opponent's monster declares an attack: You can send 1 monster from your hand or field to the Graveyard; negate the attack.", [
    move(pick(['hand', 'monsters'], 'mine', M), GY, cost), { do: 'negateAttack' }], { trigger: 'attackDeclared' })]),
  'Frozen Fitzgerald': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard, while you control no monsters: You can discard 1 card; Special Summon this card in Defense Position.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), summon({ ...SELF, from: [GY] }, 'defense')], { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard', boardNeeds: [{ side: 'mine', none: true, filter: M }] })]),
  'Underground Arachnid': some(['Once per turn, you can select 1 face-up', '(You can only equip 1 monster'], [effect('Once per turn: You can target 1 face-up monster your opponent controls; equip it to this card (max. 1).', [
    { do: 'equipTo', pick: target('theirs'), max1: true }], { ...once(), ...MAIN, ownNeeds: { noEquipHeld: true } })]),
};
