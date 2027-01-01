// The next thousand cards, fourth round.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, some, once, battled } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const ST = { kind: 'spelltrap' };
const CARD = { kind: 'card' };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const SELF_ST = { ...SELF, from: ['spelltraps'] };
const draw = (n, more = {}) => ({ do: 'draw', n, ...more });
// Destroyed or sent there from the field by a card effect.
const byEffect = { from: ['graveyard'], trigger: 'graveyard', fromField: true, cause: 'effect' };
// "If this card inflicts Battle Damage ..., you can return 1 X from your Graveyard to the top of your Deck."
const recall = (words, filter) => some("If this card inflicts Battle Damage to your opponent's Life Points", [effect(`If this card inflicts Battle Damage to your opponent, you can return 1 ${words} from your Graveyard to the top of your Deck.`, [
  move(pick('graveyard', 'mine', filter), 'deck', { top: true })], { trigger: 'battleDamage', optional: true })]);
const switched = (p, more) => stats(p, 0, 0, null, { set: { atk: 'swapNow', def: 'swapNow' }, ...more });

export default {
  'Brotherhood of the Fire Fist - Hawk': some("If this card in its owner's possession is destroyed", [effect('If this card in its owner\'s possession is destroyed by an opponent\'s card: You can Set 1 "Fire Formation" Spell Card directly from your Deck.', [
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spell', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Spell from your Deck' }], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, byOpponent: true })]),
  Acorno: some('During your Main Phase: You can send 1 "Pinecono"', [effect('During your Main Phase: You can send 1 "Pinecono" from your hand to the Graveyard, and Special Summon this card from the hand.', [
    move(pick('hand', 'mine', { ...M, names: ['Pinecono'] }), 'graveyard', { cost: true }), summon(inHand)], { from: ['hand'], ...MAIN })]),
  Raimei: some("Decrease your opponent's Life Points by 300", [spell("Decrease your opponent's Life Points by 300 points.", [lp('opponent', -300)])]),
  'Mysterious Puppeteer': some('Each time you or your opponent Normal Summons or Flip', [effect('Each time you or your opponent Normal Summons or Flip Summons a monster, increase your Life Points by 500 points.', [lp('me', 500)], { trigger: 'otherSummoned', watched: { how: ['normal', 'flip'], filter: M } })]),
  'Cloudian - Eye of the Typhoon': some('When this card declares an attack, change the battle', [effect('When this card declares an attack, change the battle positions of all face-up monsters, except "Cloudian" monsters.', [
    { do: 'position', pick: all('monsters', 'either', { ...UP, exceptNamed: 'Cloudian' }), to: 'other' }], { trigger: 'attacks' })]),
  'Big Jaws': some('At the end of the Battle Phase, if this card attacked', [effect('At the end of the Battle Phase, if this card attacked: Banish it.', [move(SELF, 'banished')], { trigger: 'phase', phase: 'battleEnd', turn: 'mine', ownNeeds: { attackedNow: true } })]),
  'Morphtronic Accelerator': some(['Return 1 "Morphtronic" monster', 'Destroy 1 card on the field, and draw 1 card'], [spell('Return 1 "Morphtronic" monster from your hand to the Deck. Destroy 1 card on the field, and draw 1 card.', [
    move(pick('hand', 'mine', { ...M, named: 'Morphtronic' }), 'deck', { cost: true }), destroy(pick(['monsters', 'spelltraps'], 'either', { ...CARD, other: true })), draw(1)])]),
  "Gladiator's Return": some('Target 3 "Gladiator Beast" cards', [spell('Target 3 "Gladiator Beast" cards in your Graveyard; shuffle all 3 targets into the Deck, then draw 1 card.', [
    move(pick('graveyard', 'mine', { ...CARD, named: 'Gladiator Beast' }, { n: 3, target: true }), 'deck'), draw(1, { ifDone: true })])]),
  'Gigastone Omega': some('When this face-up card you control is sent to the Graveyard', [effect('When this face-up card you control is sent to the Graveyard by a card effect, destroy all Spell and Trap Cards your opponent controls.', [destroy(all('spelltraps', 'theirs', ST))], byEffect)]),
  'Informer Spider': some('When this card is sent from the field to the Graveyard', [effect('When this card is sent from the field to the Graveyard by a card effect, take control of 1 Defense Position monster your opponent controls.', [
    move(pick('monsters', 'theirs', { ...M, defensePosition: true }), 'field', { control: true, position: 'keep' })], byEffect)]),
  'Seed Cannon': some('You can send this card to the Graveyard to inflict 500', [spell('You can send this card to the Graveyard to inflict 500 damage to your opponent for each Plant Counter on it.', [
    lp('opponent', 0, { countersLeft: -500, say: 'Inflict 500 damage for each Plant Counter on it' }), move(SELF_ST, 'graveyard')], MAIN)]),
  'Dragunity Legionnaire': some('You can send 1 "Dragunity" card from your Spell', [effect('You can send 1 "Dragunity" card from your Spell & Trap Zone to the GY, then target 1 face-up monster your opponent controls; destroy that target.', [
    move(pick('spelltraps', 'mine', { ...CARD, named: 'Dragunity', faceUp: true }), 'graveyard', { cost: true }), destroy(target('theirs'))], MAIN)]),
  'Quill Pen of Gulldos': some('Target 2 WIND monsters', [spell('Target 2 WIND monsters in your Graveyard and 1 card on the field; shuffle both of those first 2 targets into your Deck and return the other to the hand.', [
    move(pick('graveyard', 'mine', { ...M, attribute: 'WIND' }, { n: 2, target: true }), 'deck'), move(pick(['monsters', 'spelltraps'], 'either', { ...CARD, other: true }, { target: true }), 'hand', { ifDone: true })])]),
  'Divine Dragon Aquabizarre': some('Once per turn, you can Tribute 1 other face-up WATER', [effect('Once per turn, you can Tribute 1 other face-up WATER monster and select 1 Continuous or Field Spell Card in your Graveyard to return it to the top of your Deck.', [
    move(pick('monsters', 'mine', { ...UP, attribute: 'WATER', other: true }), 'graveyard', { cost: true, tribute: true }), move(pick('graveyard', 'mine', { kind: 'card', anyOf: [{ kind: 'spell', sub: 'Continuous' }, { kind: 'spell', sub: 'Field' }] }, { target: true }), 'deck', { top: true })], { ...once(), ...MAIN })]),
  'Compulsory Escape Device': some('Each player chooses 1 monster they control', [spell('Each player chooses 1 monster they control, then shuffles it into the Deck.', [
    move(pick('monsters', 'mine', M), 'deck'), { do: 'theirStep', step: move(pick('monsters', 'mine', M), 'deck'), say: 'Your opponent shuffles 1 monster they control into the Deck' }])]),
  'Aswan Apparition': recall('Trap Card', { kind: 'trap' }),
  'Nubian Guard': recall('Continuous Spell Card', { kind: 'spell', sub: 'Continuous' }),
  'Inverse Universe': some('Switch the ATK and DEF of all face-up Effect Monsters', [spell('Switch the ATK and DEF of all face-up Effect Monsters on the field.', [switched(all('monsters', 'either', { ...UP, effectMonster: true }), { say: 'Switch the ATK and DEF of all face-up Effect Monsters' })])]),
  'Blackwing - Ghibli the Searing Wind': some('Once per turn: You can switch the original ATK and DEF', [effect('Once per turn: You can switch the original ATK and DEF of this card, until the end of this turn.', [
    stats('self', 0, 0, 'turn', { set: { atk: 'swapOriginal', def: 'swapOriginal' }, say: "Switch this card's original ATK and DEF" })], { ...once(), ...MAIN })]),
  'Powered Inzektron': some('When this card is Synchro Summoned: This turn', [effect('When this card is Synchro Summoned: This turn, this card cannot be destroyed by battle or by card effects, also you take no damage.', [
    { do: 'protect', pick: SELF, battle: true, effects: true }, { do: 'turnLock', kind: 'noDamage', say: 'You take no damage this turn' }], { trigger: 'summoned', how: 'synchro' })]),
  "Pikeru's Circle of Enchantment": some('Damage to you from card effects becomes 0', [spell('Damage to you from card effects becomes 0 until the end of this turn.', [{ do: 'turnLock', kind: 'noEffectDamage', say: 'You take no effect damage this turn' }])]),
  'Double Shark': some('When this card is Normal Summoned: You can reduce', [effect('When this card is Normal Summoned: You can reduce the Levels of all Level 4 Fish-Type monsters you control by 1.', [{ do: 'level', pick: all('monsters', 'mine', { ...UP, race: 'Fish', level: 4 }), by: -1 }], { trigger: 'summoned', how: 'normal' })]),
  'Whirlwind Weasel': some('FLIP: Your opponent cannot activate any Spell or Trap', [effect('FLIP: Your opponent cannot activate any Spell or Trap Cards for the rest of this turn.', [
    { do: 'turnLock', kind: 'noSpellTrap', theirs: true, extra: { activateOnly: true }, say: "Your opponent can't activate Spell or Trap Cards this turn" }], { trigger: 'flip' })]),
  'The Wicked Eraser': some('During your Main Phase, you can destroy this card', [effect('During your Main Phase, you can destroy this card.', [destroy(SELF)], MAIN)]),
  'Guardian Ceal': some('You can send 1 Equip Spell Card you control', [effect('You can send 1 Equip Spell Card you control that is equipped to this card to the Graveyard to target 1 monster your opponent controls; destroy that target.', [
    move(pick('spelltraps', 'mine', { equippedToSelf: true }), 'graveyard', { cost: true }), destroy(pick('monsters', 'theirs', M, { target: true }))], MAIN)]),
  'Pyrorex the Elemental Lord': some('When this card is Special Summoned: You can target 1 monster', [effect('When this card is Special Summoned: You can target 1 monster your opponent controls; destroy it, and if you do, both players take damage equal to half the original ATK of the destroyed monster.', [
    destroy(pick('monsters', 'theirs', M, { target: true })), ...['opponent', 'me'].map((who) => lp(who, 0, { equalTo: 'atk', original: true, half: true, sign: -1, needsPick: true, ifDone: who === 'opponent' }))], { trigger: 'summoned', how: 'special' })]),
  'Paladin of the Cursed Dragon': some('Once per turn: You can target 1 Level 4 or lower Zombie', [effect("Once per turn: You can target 1 Level 4 or lower Zombie monster in your opponent's GY, that was destroyed by battle; Special Summon that target.", [
    summon(pick('graveyard', 'theirs', { ...M, race: 'Zombie', levelMax: 4, battleLost: true }, { target: true }))], { ...once(), ...MAIN })]),
  'Cloudian - Altus': some('You can remove 3 Fog Counters from anywhere', [effect("You can remove 3 Fog Counters from anywhere on the field to discard 1 random card from your opponent's hand.", [
    { do: 'uncounter', n: 3, from: 'any', cost: true }, move(pick('hand', 'theirs', CARD, { random: true }), 'graveyard', { discard: true })], MAIN)]),
  'Eisbahn': some('If a non-WATER monster is Normal or Special Summoned', [spell('If a non-WATER monster is Normal or Special Summoned while you control a WATER monster: Change that Summoned monster to Defense Position.', [
    { do: 'position', pick: battled(), to: 'defense', say: 'Change that monster to Defense Position' }], { trigger: 'otherSummoned', watched: { how: ['normal', 'special'], filter: { ...M, notAttribute: 'WATER' } }, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, attribute: 'WATER' } }] })]),
  'The Kick Man': some('When this card is Special Summoned: You can equip 1', [effect('When this card is Special Summoned: You can equip 1 appropriate Equip Spell Card from your Graveyard to this card.', [
    { do: 'equipHere', pick: pick('graveyard', 'mine', { kind: 'spell', sub: 'Equip' }), say: 'Equip 1 Equip Spell in your graveyard to this card' }], { trigger: 'summoned', how: 'special' })]),
  'Changer Synchron': some('If this card is sent to the Graveyard for a Synchro Summon', [effect('If this card is sent to the Graveyard for a Synchro Summon, select 1 monster your opponent controls and change its battle position.', [
    { do: 'position', pick: pick('monsters', 'theirs', { kind: 'monster' }), to: 'other' }], { from: ['graveyard'], whenText: 'if this card is sent to the graveyard for a Synchro Summon' })]),
  'Synchro Fusionist': some('If this card is sent to the Graveyard as a Synchro Material', [effect('If this card is sent to the Graveyard as a Synchro Material Monster, you can add 1 Spell Card from your Deck to your hand with "Polymerization" or "Fusion" in the card name, except "Diffusion Wave-Motion".', [
    move(pick('deck', 'mine', { kind: 'spell', except: 'Diffusion Wave-Motion', anyOf: [{ kind: 'spell', nameHas: 'Polymerization' }, { kind: 'spell', nameHas: 'Fusion' }] }), 'hand', { say: 'Add 1 "Polymerization" or "Fusion" Spell from your Deck to your hand' })], { from: ['graveyard'], whenText: 'if this card is sent to the graveyard as a Synchro Material' })]),
  'Archfiend Interceptor': some('While you control this face-up Attack Position card', [effect("While you control this face-up Attack Position card, when an opponent's monster declares an attack, inflict 500 damage to your opponent.", [lp('opponent', -500)], { trigger: 'attackDeclared', turnNeeds: { selfAttack: true } })]),
  'Exxod, Master of The Guard': some('Each time an EARTH monster is Flip Summoned', [effect('Each time an EARTH monster is Flip Summoned while this card remains face-up on the field, inflict 1000 damage to your opponent.', [lp('opponent', -1000)], { trigger: 'otherSummoned', watched: { how: ['flip'], filter: { ...M, attribute: 'EARTH' } } })]),
  'Against the Wind': some(['Select 1 "Blackwing" monster in your Graveyard', 'Take damage equal to the ATK of the selected'], [spell('Select 1 "Blackwing" monster in your Graveyard. Take damage equal to its ATK, and add it to your hand.', [
    move(pick('graveyard', 'mine', { ...M, named: 'Blackwing' }, { target: true }), 'hand'), lp('me', 0, { equalTo: 'atk', original: true, sign: -1, needsPick: true, ifDone: true })])]),
};
