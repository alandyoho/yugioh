// Dice, coins, turn-long locks and more cards that reuse steps the app already has.
import { SELF, pick, target, all, move, summon, destroy, lp, detach, effect, spell, once, some, MANY } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const have = (filter, min = 1, more = {}) => [{ side: 'mine', min, filter, ...more }];
const inHand = { ...SELF, from: ['hand'] };
const ATTACKER = { attacker: true, target: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const pierce = (p) => ({ do: 'mark', pick: p, set: { pierceTurn: 'turn' }, say: 'They inflict piercing battle damage this turn' });
const both = (kind, say) => ({ do: 'lockBoth', kind, turns: [0, 1], say });
const shock = (what, kind, say) => effect(`Once per turn: You can detach 1 Xyz Material from this card; ${what} until the end of your opponent's next turn.`, [detach(), both(kind, say)], { ...once(), ...MAIN, choice: 'shock' });

export default {
  'Number 16: Shock Master': { effects: [
    shock('Spell Cards cannot be activated', 'noSpells', "Until the end of your opponent's next turn, neither player can activate Spell Cards"),
    shock('Trap Cards cannot be activated', 'noTraps', "Until the end of your opponent's next turn, neither player can activate Trap Cards"),
    shock('monsters cannot activate their effects', 'noMonsterEffects', "Until the end of your opponent's next turn, no monster can activate its effects")] },
  Soundproofed: some('This card can only be activated at the start of Main Phase 1', [spell("Neither player can Special Summon a Synchro Monster until your opponent's next End Phase.", [
    both('noSynchro', "Until your opponent's next End Phase, neither player can Special Summon Synchro Monsters")], { ownNeeds: { startOfMain: true }, timing: { turn: 'mine', phases: ['main1'] }, boardNeeds: [{ side: 'mine', none: true, filter: { ...UP, frame: 'synchro' } }] })]),

  // ---- dice and coins ----
  'Fire Darts': { effects: [spell('Roll a six-sided die 3 times, and inflict damage to your opponent equal to the sum of the die rolls x 100.', [
    { do: 'die', rolls: 3, unless: [] }, lp('opponent', -100, { per: { moved: true, text: 'point rolled' } })], { boardNeeds: [{ hand: 'empty' }] })] },
  'Sand Gambler': { effects: [effect('Once per turn: Toss a coin 3 times. 3 Heads: destroy all monsters your opponent controls. 3 Tails: destroy all monsters you control.', [
    { do: 'coin', times: 3, atLeast: 0, faces: true },
    destroy(all('monsters', 'theirs', M), { ifRoll: [3], say: "3 Heads: destroy all monsters your opponent controls" }),
    destroy(all('monsters', 'mine', M), { ifRoll: [0], say: '3 Tails: destroy all monsters you control' })], { ...once(), ...MAIN })] },

  // ---- Summons ----
  'Evo-Singularity': { effects: [spell('Special Summon 1 "Evolzar" Xyz Monster from your Extra Deck, and attach 1 "Evoltile" and 1 "Evolsaur" monster in your Graveyard to it as Xyz Materials.', [
    summon(pick('extraDeck', 'mine', { ...M, frame: 'xyz', named: 'Evolzar' })),
    { do: 'attach', attachToLast: true, pick: pick(GY, 'mine', { ...M, named: 'Evoltile' }), ifDone: true },
    { do: 'attach', attachToLast: true, pick: pick(GY, 'mine', { ...M, named: 'Evolsaur' }), ifDone: true }],
  { boardNeeds: [{ pile: GY, min: 1, filter: { ...M, named: 'Evoltile' } }, { pile: GY, min: 1, filter: { ...M, named: 'Evolsaur' } }] })] },
  'Enchanting Fitting Room': { effects: [spell('Pay 800 LP; excavate the top 4 cards of your Deck and Special Summon all excavated Level 3 or lower Normal Monsters, then shuffle the rest back into your Deck.', [
    lp('me', -800, cost), { do: 'excavateTop', n: 4, filter: { ...M, frame: 'normal', levelMin: 1, levelMax: 3 }, takeAll: true, to: 'field', rest: 'bottom', say: 'Excavate the top 4 cards of your Deck: Level 3 or lower Normal Monsters are Special Summoned, the rest go back into your Deck' },
    { do: 'shuffleDeck', say: 'Shuffle your Deck' }])] },
  'Backs to the Wall': { effects: [spell('Pay LP so that you only have 100 left; Special Summon as many "Six Samurai" monsters with different names from your GY as possible, except ones you already control.', [
    lp('me', 0, { become: 100, say: 'Your LP become 100' }),
    summon(pick(GY, 'mine', { ...M, named: 'Six Samurai' }, { n: 5, upTo: true, fillZones: true, differentNames: true, notNamesOfMine: true }))], { boardNeeds: [{ lpMin: 101 }] })] },
  'Portable Battery Pack': { effects: [spell('Special Summon 2 "Batteryman" monsters from your Graveyard in Attack Position. When this card is removed from the field, destroy those monsters.', [
    summon(pick(GY, 'mine', { ...M, named: 'Batteryman' }, { n: 2, target: true }), 'attack', { tiedTo: 'destroy' })], { boardNeeds: [{ pile: GY, min: 2, filter: { ...M, named: 'Batteryman' } }] })] },
  'Cry Havoc!': { effects: [spell('During your Main Phase: You can banish 1 monster from your Graveyard; Normal Summon or Set 1 Normal Monster from your hand.', [
    move(pick(GY, 'mine', M), 'banished', cost), { do: 'bonusNormal', name: '', normal: true, many: true, say: 'You can Normal Summon or Set 1 more Normal Monster this turn' }], { ...MAIN })] },
  'Offering to the Immortals': { effects: [spell("When your opponent's monster declares a direct attack while you have 3000 or less LP: Negate the attack, and Special Summon 2 \"Ceremonial Tokens\", then add 1 \"Earthbound Immortal\" card, \"Earthbound Revival\", or \"Roar of the Earthbound\" from your Deck to your hand.", [
    { do: 'negateAttack' },
    { do: 'token', n: 2, side: 'mine', token: { name: 'Ceremonial Token', race: 'Rock', attribute: 'EARTH', level: 1, atk: 0, def: 0 }, position: null, noTributeSummon: 'Earthbound Immortal', noSynchroMaterial: true },
    move(pick('deck', 'mine', { kind: 'card', anyOf: [{ named: 'Earthbound Immortal' }, { names: ['Earthbound Revival', 'Roar of the Earthbound'] }] }), 'hand', { ifDone: true })],
  { whenText: "when your opponent's monster declares a direct attack", boardNeeds: [{ lpMax: 3000 }] })] },

  // ---- the rest ----
  'Sylvan Hermitree': some(['Once per turn: You can excavate the top card', 'Otherwise, place it on the bottom', 'If this card is excavated from the Deck'], [
    effect('Once per turn: You can excavate the top card of your Deck, and if it is a Plant-Type monster, send it to the Graveyard, and if you do, draw 1 card. Otherwise, place it on the bottom of your Deck.', [
      { do: 'excavateTop', n: 1, filter: { ...M, race: 'Plant' }, takeAll: true, to: GY, rest: 'bottom', say: 'Excavate the top card of your Deck: a Plant monster goes to the graveyard, anything else to the bottom of your Deck' },
      { do: 'draw', n: 1, ifDone: true }], { ...once(), ...MAIN }),
    effect('If this card is excavated from the Deck and sent to the Graveyard by a card effect: Look at up to 3 cards from the top of your Deck, then place them on the top of the Deck in any order.', [
      { do: 'orderTop', n: 3, say: 'Put the top 3 cards of your Deck back in any order' }], { from: [GY], whenText: 'if this card is excavated from the Deck and sent to the Graveyard by a card effect' })]),
  'Mass Hypnosis': { effects: [spell('Take control of up to 3 of your opponent\'s monsters that each have an A-Counter. This card is destroyed during the End Phase of the turn it is activated.', [
    move(pick('monsters', 'theirs', { ...M, aCounter: true }, { n: 3, upTo: true }), 'field', { control: true, position: 'keep', whileFaceUp: true }),
    { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', self: true }], { boardNeeds: have({ ...UP, named: 'Alien' }) })] },
  'Gadget Driver': { effects: [effect('You can send this card from your hand to the Graveyard; change the battle positions of any number of face-up "Morphtronic" monsters you control.', [
    move(inHand, GY, cost), { do: 'position', pick: pick('monsters', 'mine', { ...UP, named: 'Morphtronic' }, { n: MANY, upTo: true }), to: 'other' }], { from: ['hand'], timing: { turn: null, phases: null }, boardNeeds: have({ ...UP, named: 'Morphtronic' }) })] },
  'Number 83: Galaxy Queen': { effects: [effect("Once per turn: You can detach 1 Xyz Material from this card; until the opponent's next End Phase, the monsters you currently control cannot be destroyed by battle, and they inflict piercing battle damage.", [
    detach(), { do: 'protect', pick: all('monsters', 'mine', M), battle: true, untilNext: true }, pierce(all('monsters', 'mine', M))], { ...once(), ...MAIN })] },
  'Ambush Fangs': { effects: [spell('When a face-up "Venom" monster you control is selected as an attack target: Negate the attack and end the Battle Phase, then place 1 Venom Counter on the monster that attacked.', [
    { do: 'choose', pick: ATTACKER }, { do: 'negateAttack' }, { do: 'counter', n: 1, kind: 'Venom', pick: { ...ATTACKER, target: false } }, { do: 'endBattle' }], { whenText: 'when a face-up "Venom" monster you control is selected as an attack target' })] },
  'Dark Highlander': some('Once per turn: You can target 1 monster your opponent controls that is equipped', [effect('Once per turn: You can target 1 monster your opponent controls that is equipped with an Equip Card; destroy all Equip Cards equipped to that monster, and if you do, inflict 400 damage to your opponent for each card destroyed.', [
    { do: 'choose', pick: pick('monsters', 'theirs', M, { target: true, hasEquip: true }) },
    destroy(all('spelltraps', 'either', { kind: 'card', equippedToLast: true }), { say: 'Destroy all Equip Cards equipped to it' }), lp('opponent', -400, { per: { moved: true, text: 'card destroyed' }, ifDone: true })], { ...once(), ...MAIN })]),
  Cameraclops: { effects: [effect("If this card attacks a face-up monster whose DEF is higher than this card's ATK, at the start of the Damage Step: Destroy that monster.", [
    destroy({ battled: true, from: ['monsters'], side: 'theirs', filter: UP, n: 1, all: false, upTo: false })], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe: { faceUp: true }, dsSelf: { foeDefAbove: true } })] },
  'Laval Dual Slasher': some(['This card gains effects based on the number of "Laval" monsters', '2+: Once per turn, if this card attacks'], [effect('Once per turn, if this card attacks a Defense Position monster while you have 2 or more "Laval" monsters in your Graveyard, it can attack once again in a row.', [
    { do: 'attackTwice', pick: SELF }], { trigger: 'damageStep', dsWhen: 'end', dsRole: 'attacker', dsFoe: { defense: true }, dsSelf: {}, boardNeeds: [{ pile: GY, min: 2, filter: { ...M, named: 'Laval' } }], ...once() })]),
  'Fire Formation - Kaiyo': some('During the turn this card is activated', [spell('Beast-Warrior monsters you control inflict piercing battle damage this turn.', [pierce(all('monsters', 'mine', { ...UP, race: 'Beast-Warrior' }))])]),
  'Mystical Cards of Light': some('You cannot use 1 of your Spell & Trap Card Zones', [spell('Choose 1 of your Spell & Trap Zones that cannot be used while this card is on the field.', [
    { do: 'blockZones', n: 1, side: 'mine', rows: ['st'], until: 'source', say: "Choose 1 of your Spell & Trap Zones that can't be used" }])]),
  'Hieroglyph Lithograph': { effects: [spell('Pay 1000 Life Points. During the current Duel, your hand size limit becomes 7.', [
    lp('me', -1000, cost), { do: 'turnLock', kind: 'handOfSeven', turns: [999], say: 'Your hand size limit is 7 for the rest of the Duel' }])] },
};
