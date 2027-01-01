// The next thousand cards, third round.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const ST = { kind: 'spelltrap' };
const CARD = { kind: 'card' };
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const tribute = (p) => move(p, 'graveyard', { cost: true, tribute: true });
const inHand = { ...SELF, from: ['hand'] };
const discardOne = move(pick('hand', 'mine', CARD), 'graveyard', { cost: true, discard: true });
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const purge = (kind) => some(['Discard 1 card from your hand', `Destroy all face-up Continuous ${kind} Cards`], [spell(`Discard 1 card from your hand; destroy all face-up Continuous ${kind} Cards.`, [
  discardOne, destroy(all('spelltraps', 'either', { kind: kind.toLowerCase(), sub: 'Continuous', faceUp: true, other: true }))])]);

export default {
  'Spell Purification': purge('Spell'),
  'Malice Dispersion': purge('Trap'),
  'The Fabled Chawa': some('During your Main Phase: You can activate this effect', [effect('During your Main Phase: You can discard 1 "Fabled" monster, and if you do, Special Summon this card from your hand.', [
    move(pick('hand', 'mine', { ...M, named: 'Fabled', other: true }), 'graveyard', { discard: true }), summon(inHand, null, { ifDone: true })], { from: ['hand'], ...MAIN })]),
  "Battlin' Boxer Veil": some('When you take battle damage', [effect('When you take battle damage: You can Special Summon this card from your hand, and if you do, gain Life Points equal to the damage you took.', [
    summon(inHand), lp('me', 0, { ofDamage: 1, ifDone: true })], { from: ['hand'], trigger: 'tookDamage', damage: 'battle', needsDamage: 'battle' })]),
  'Chopman the Desperate Outlaw': some('When this card is Flip Summoned', [effect('When this card is Flip Summoned: You can equip 1 Equip Spell Card in your Graveyard to this card.', [
    { do: 'equipHere', pick: pick('graveyard', 'mine', { kind: 'spell', sub: 'Equip' }), say: 'Equip 1 Equip Spell in your graveyard to this card' }], { trigger: 'summoned', how: 'flip' })]),
  'Draconnection': some('Reveal 1 Dragon-Type monster in your hand', [spell('Reveal 1 Dragon-Type monster in your hand, shuffle it into the Deck, and add 1 Dragon-Type monster with the same Level from your Deck to your hand.', [
    move(pick('hand', 'mine', { ...M, race: 'Dragon' }), 'deck', { say: 'Reveal 1 Dragon monster in your hand and shuffle it into the Deck' }), move(pick('deck', 'mine', { ...M, race: 'Dragon' }, { sameLevelAsLast: true, notLast: true }), 'hand', { say: 'Add 1 Dragon monster with the same Level from your Deck to your hand' })])]),
  'Tradetoad': some(['Once per turn, you can Tribute 1 Aqua-Type monster to select 1 "Frog"', 'Special Summon that monster from your Graveyard'], [effect('Once per turn, you can Tribute 1 Aqua-Type monster to select 1 "Frog" monster in your Graveyard, except "Frog the Jam", and Special Summon it.', [
    tribute(pick('monsters', 'mine', { ...UP, race: 'Aqua' })), summon(pick('graveyard', 'mine', { ...M, named: 'Frog', except: 'Frog the Jam' }, { target: true }))], { ...once(), ...MAIN })]),
  'Orca Mega-Fortress of Darkness': some(['By Tributing 1 "Torpedo Fish"', 'By Tributing 1 "Cannonball Spear Shellfish"'], [
    effect('By Tributing 1 "Torpedo Fish" on your side of the field, destroy 1 monster on the field.', [tribute(pick('monsters', 'mine', { ...UP, names: ['Torpedo Fish'] })), destroy(pick('monsters', 'either', M))], MAIN),
    effect('By Tributing 1 "Cannonball Spear Shellfish" on your side of the field, destroy 1 Spell or Trap Card on the field.', [tribute(pick('monsters', 'mine', { ...UP, names: ['Cannonball Spear Shellfish'] })), destroy(pick('spelltraps', 'either', ST))], MAIN)]),
  'Magic Triangle of the Ice Barrier': some(['Reveal 3 "Ice Barrier" monsters', "Destroy the opponent's card and Special Summon"], [spell('Reveal 3 "Ice Barrier" monsters with different names in your hand to select 1 card your opponent controls; destroy it and Special Summon 1 "Ice Barrier" monster from your hand.', [
    choose(pick('hand', 'mine', { ...M, named: 'Ice Barrier' }, { n: 3, differentNames: true }), { cost: true, reveal: true }), destroy(pick(FIELD, 'theirs', CARD, { target: true })), summon(pick('hand', 'mine', { ...M, named: 'Ice Barrier' }))])]),
  'Junk Box': some(['Select and Special Summon 1 Level 4 or lower "Morphtronic"', 'Destroy it during the End Phase'], [spell('Select and Special Summon 1 Level 4 or lower "Morphtronic" monster from your Graveyard. Destroy it during the End Phase.', [
    summon(pick('graveyard', 'mine', { ...M, named: 'Morphtronic', levelMax: 4 }, { target: true }), null, { endPhase: 'destroy' })])]),
  'Karakuri Cash Cache': some(['Select 1 face-up "Karakuri" monster you control', 'Add 1 Level 4 or lower "Karakuri"'], [spell('Select 1 face-up "Karakuri" monster you control. Change its battle position and add 1 Level 4 or lower "Karakuri" monster from your Deck to your hand.', [
    { do: 'position', pick: target('mine', { named: 'Karakuri' }), to: 'other' }, move(pick('deck', 'mine', { ...M, named: 'Karakuri', levelMax: 4 }), 'hand')])]),
  'Desertapir': some(['FLIP: Flip 1 face-up monster', 'You cannot select "Desertapir"'], [effect('FLIP: Flip 1 face-up monster on the field, except "Desertapir", into face-down Defense Position.', [
    { do: 'position', pick: pick('monsters', 'either', { ...UP, except: 'Desertapir' }), to: 'set' }], { trigger: 'flip' })]),
  'Code A Ancient Ruins': some('Once per turn, you can remove 2 A-Counters', [spell('Once per turn, you can remove 2 A-Counters from anywhere on the field to Special Summon 1 "Alien" monster from your Graveyard.', [
    { do: 'uncounter', n: 2, kind: 'A', from: 'any', cost: true }, summon(pick('graveyard', 'mine', { ...M, named: 'Alien' }))], { ...once(), ...MAIN })]),
  'Rainbow Gravity': some('If you have 7 "Crystal Beast" cards', [spell('If you have 7 "Crystal Beast" cards with different names on the field or in your Graveyard: Special Summon 1 "Ultimate Crystal" monster from your Deck or Graveyard, ignoring the Summoning conditions.', [
    summon(pick(['deck', 'graveyard'], 'mine', { ...M, named: 'Ultimate Crystal' }))], { whenText: 'if you have 7 "Crystal Beast" cards with different names on the field or in your graveyard' })]),
  'The Grand Spellbook Tower': some('Once per turn, during your Standby Phase, if you have a Spellcaster', [spell('Once per turn, during your Standby Phase, if you have a Spellcaster-Type monster on your side of the field or in your Graveyard: You can place 1 "Spellbook" Spell Card from your Graveyard on the bottom of your Deck, except "The Grand Spellbook Tower", then draw 1 card.', [
    move(pick('graveyard', 'mine', { kind: 'spell', named: 'Spellbook', except: 'The Grand Spellbook Tower' }), 'deck', { bottom: true }), { do: 'draw', n: 1, ifDone: true }], { trigger: 'phase', phase: 'standby', turn: 'mine', optional: true, ...once(1), whenText: 'if you have a Spellcaster monster on your field or in your graveyard' })]),
  'Amazoness Heirloom': some('After damage calculation, if the equipped monster attacks', [spell('After damage calculation, if the equipped monster attacks a monster: Destroy the attacked monster.', [destroy(battled())], { trigger: 'equippedBattled' })]),
  'Mist Valley Soldier': some("While you control this face-up card, any opponent's monster that battles", [effect("At the end of the Damage Step, an opponent's monster that battled this card but was not destroyed returns to its owner's hand.", [move(battled(), 'hand')], { trigger: 'battled', survived: true, stands: true })]),
  'Kasha': some('If this card is Special Summoned: Shuffle as many other', [effect('If this card is Special Summoned: Shuffle all other monsters on the field into the Deck, and this card\'s ATK becomes 1000 x the number of face-up Zombie monsters shuffled this way.', [
    move(all('monsters', 'either', { ...M, other: true }), 'deck'), stats('self', 1000, 0, null, { perLast: { filter: { ...UP, race: 'Zombie' } }, say: "This card's ATK becomes 1000 for each face-up Zombie shuffled into the Deck" })], { trigger: 'summoned', how: 'special' })]),
  'Wild Fire': some(['Destroy a face-up "Blaze Accelerator"', 'Then, Special Summon 1 "Wild Fire Token"', 'Also, you cannot declare an attack this turn', 'Pay 500 Life Points'], [spell('Pay 500 Life Points; destroy a face-up "Blaze Accelerator" card you control and all monsters on the field, then Special Summon 1 "Wild Fire Token" (Pyro/FIRE/Level 3/ATK 1000/DEF 1000) in Attack Position. You cannot declare an attack this turn.', [
    lp('me', -500, { cost: true }), destroy(pick('spelltraps', 'mine', { ...ST, faceUp: true, names: ['Blaze Accelerator'] })), destroy(all('monsters', 'either', M), { ifDone: true }),
    { do: 'token', n: 1, side: 'mine', token: { name: 'Wild Fire Token', race: 'Pyro', attribute: 'FIRE', level: 3, atk: 1000, def: 1000 }, position: 'attack' }, { do: 'turnLock', kind: 'noAttack', say: "You can't declare an attack this turn" }])]),
  'The Spell Absorbing Life': some(['Flip all face-down Defense Position Monster Cards', 'Flip Effects are not activated at this time', 'Gain 400 LP for each Effect Monster'], [spell('Flip all face-down Defense Position monsters on the field face-up (Flip Effects are not activated). Gain 400 LP for each Effect Monster on the field.', [
    { do: 'position', pick: all('monsters', 'either', { ...M, faceDown: true }), to: 'defense', noFlip: true }, lp('me', 400, { per: { places: [{ zone: 'monsters', side: 'mine' }, { zone: 'monsters', side: 'theirs' }], filter: { ...UP, effectMonster: true }, text: 'Effect Monster on the field' } })])]),
};
