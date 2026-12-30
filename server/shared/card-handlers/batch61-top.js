// Cards whose ATK/DEF changes the app used to pass over (coverage status "skipped").
import { SELF, pick, target, all, battled, move, destroy, stats, lp, detach, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const ANY = { timing: { turn: null } };
const battling = { from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false, battling: true };
const attacker = { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const lowest = pick('monsters', 'either', { ...UP, extreme: { way: 'lowest', stat: 'atk' } });
const watched = (side, filter, how = ['normal', 'special']) => ({ trigger: 'otherSummoned', watched: { side, how, filter } });
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const pierce = (p) => ({ do: 'mark', pick: p, set: { pierceTurn: 'turn' }, say: 'It inflicts piercing battle damage this turn' });
const watch = (whenText, more = {}) => ({ whenText, noResponse: true, ...more });
const inGrave = { ...SELF, from: [GY] };

export default {
  'Dark Cure': some('When your opponent Summons a monster', [spell('When your opponent Summons a monster: They gain LP equal to half its ATK.', [
    choose(battled(UP)), lp('opponent', 0, { equalTo: 'atk', half: true, sign: 1 })], { ...watched('theirs', M, ['normal', 'special', 'flip']), noResponse: true })]),
  'Armor Ninjitsu Art of Rust Mist': some('When a monster is Special Summoned to your', [spell("When a monster is Special Summoned to your opponent's field, if you control a \"Ninja\" monster: Halve its current ATK.", [
    stats(battled(UP), 0, 0, null, { set: { atk: 'half' } })], { ...watched('theirs', M, ['special']), noResponse: true, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ninja' } }] })]),
  'Zubaba Buster': some('If this card inflicts battle damage to your opponent', [effect('If this card inflicts battle damage to your opponent, at the end of that Damage Step: Destroy the face-up monster with the lowest ATK, then this card loses 800 ATK.', [
    destroy(lowest), stats('self', -800, 0, null, { ifDone: true })], { trigger: 'battleDamage', noResponse: true })]),
  'Chthonian Blast': some('When a face-up monster you control is destroyed', [spell("When a face-up monster you control is destroyed and sent to the Graveyard: Destroy the face-up monster with the lowest ATK, and if you do, both players take damage equal to half its ATK.", [
    destroy(lowest), lp('opponent', 0, { equalTo: 'atk', half: true, sign: -1, ifDone: true }), lp('me', 0, { equalTo: 'atk', half: true, sign: -1, ifDone: true })], { whenText: 'when a face-up monster you control is destroyed and sent to the Graveyard' })]),
  'Mormolith': some('You can Tribute 1 face-up EARTH monster', [effect('You can Tribute 1 face-up EARTH monster; destroy all face-up monsters whose DEF is less than or equal to its ATK.', [
    move(pick('monsters', 'mine', { ...UP, attribute: 'EARTH' }), GY, { cost: true, tribute: true }), destroy(all('monsters', 'either', UP, { defUpToLastAtk: true }))], MAIN)]),
  'That Wacky Magic!': { effects: [spell("Banish all Spell Cards from your Graveyard; destroy all face-up monsters your opponent controls with DEF up to the number banished x 300.", [
    move(all(GY, 'mine', { kind: 'spell' }), 'banished', cost), destroy(all('monsters', 'theirs', UP, { defPerMoved: 300 }))])] },
  'Blackwing - Jin the Rain Shadow': some('If this card battles a face-up monster with DEF', [effect("At the start of the Damage Step, if this card battles a face-up monster whose DEF is less than or equal to this card's ATK: Destroy that monster.", [
    destroy(battled(UP))], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: { faceUp: true }, dsSelf: { foeDefAtMost: true } })]),
  'Firebird': some('Each time a Winged Beast-Type monster', [effect('Each time a Winged Beast monster on your side of the field is destroyed, this card gains 500 ATK.', [stats('self', 500, 0)], watch('when a Winged Beast-Type monster you control is destroyed'))]),
  'Gigantic Cephalotus': some('This card gains 200 ATK each time', [effect('Each time a Plant monster is sent from the field to the Graveyard, this card gains 200 ATK.', [stats('self', 200, 0)], watch('when a face-up or face-down Plant-Type monster is sent from the field to the Graveyard'))]),
  'Sea Dragon Lord Gishilnodon': some('When a face-up Level 3 or lower monster', [effect("When a face-up Level 3 or lower monster on the field is sent to the Graveyard, this card's ATK becomes 3000 until the End Phase.", [
    stats('self', 0, 0, 'turn', { set: { atk: 3000 } })], watch('when a face-up Level 3 or lower monster is sent from the field to the Graveyard'))]),
  'Mokey Mokey Smackdown': some('While a face-up "Mokey Mokey" is on your side', [spell('If a Fairy monster on your side of the field is destroyed while you control a face-up "Mokey Mokey": The ATK of each "Mokey Mokey" you control becomes 3000 until the end of this turn.', [
    stats(all('monsters', 'mine', { ...UP, names: ['Mokey Mokey'] }), 0, 0, 'turn', { set: { atk: 3000 } })], watch('when a Fairy-Type monster you control is destroyed', { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Mokey Mokey'] } }] }))]),
  'Hermit of Prophecy': some('Each time a "Spellbook" Spell Card is activated', [effect('Each time a "Spellbook" Spell Card is activated: This card\'s Level goes up by 2 and it gains 300 ATK.', [
    { do: 'level', pick: SELF, by: 2 }, stats('self', 300, 0)], watch('when a "Spellbook" Spell Card is activated by either player'))]),
  'Naturia Tulip': some('While you control this face-up card, each time', [effect('Each time your opponent activates a Spell or Trap Card: All face-up "Naturia" monsters you control gain 500 ATK until the End Phase.', [
    stats(all('monsters', 'mine', { ...UP, named: 'Naturia' }), 500, 0, 'turn')], watch('when your opponent activates a Spell or Trap Card'))]),
  'Elemental HERO Knospe': some('Each time this card inflicts Battle Damage', [effect('Each time this card inflicts battle damage to your opponent: It gains 100 ATK and loses 100 DEF.', [stats('self', 100, -100)], { trigger: 'battleDamage', noResponse: true })]),
  'Morpho Butterspy': some('Once per turn, when the battle position of an', [effect("Once per turn, when the battle position of an opponent's monster is changed: You can target that monster; it loses 1000 ATK and DEF.", [
    stats(battled(UP), -1000, -1000)], { ...once(), whenText: "when the battle position of an opponent's monster is changed" })]),
  'Rocket Pilder': some('At the end of the Damage Step, if the equipped', [spell('At the end of the Damage Step, if the equipped monster attacked: The attack target loses ATK equal to the ATK of the equipped monster, until the End Phase.', [
    choose({ equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1 }), stats(battled(UP), 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: false, half: false, sign: -1, set: false } })], { trigger: 'equippedBattled' })]),
  'Magic Hole Golem': some(['Once per turn, you can select 1 face-up', 'Its ATK is halved until the End Phase', 'During the turn you activate this effect'], [effect('Once per turn: You can select 1 face-up monster you control; halve its ATK until the End Phase, and it can attack directly this turn. Only that monster can attack this turn.', [
    choose(pick('monsters', 'mine', UP)), stats(pick('monsters', 'mine', UP), 0, 0, 'turn', { sameTarget: true, set: { atk: 'half' } }), { do: 'attackDirect', pick: pick('monsters', 'mine', UP), sameTarget: true }, { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], { ...MAIN, ...once() })]),
  'Shocktopus': some(['When this card is destroyed by battle with an', "That monster's ATK becomes 0"], [effect("When this card is destroyed by battle with an opponent's monster and sent to the Graveyard: You can equip this card to that monster; its ATK becomes 0 and it can't change its battle position.", [
    { do: 'equipSelf', pick: battled(UP), fromZones: [GY] }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' })]),
  'Psychic Nightmare': some(['Once per turn, during your Main Phase, you can', 'If you call it right'], [effect("Once per turn, during your Main Phase: You can call the type of 1 random card in your opponent's hand; if you are right, this card gains 1000 ATK until your opponent's End Phase.", [
    { do: 'myGuess', say: "Call the type of 1 random card in your opponent's hand; if you are right" }, stats('self', 1000, 0, 'next')], { ...MAIN, ...once() })]),
  'Exarion Universe': some(['During your Battle Step, if this card attacks', 'These effects last until the end of this turn'], [effect('When this card attacks a Defense Position monster: You can make this card lose 400 ATK; it inflicts piercing battle damage. Both last until the end of this turn.', [
    stats('self', -400, 0, 'turn'), pierce(SELF)], { trigger: 'attacks', onMonster: true, foeIs: { defensePosition: true } })]),
  'Strike Slash': { effects: [spell('When a monster you control declares an attack: It gains 700 ATK until the End Phase and inflicts piercing battle damage.', [
    stats(battled(UP), 700, 0, 'turn'), pierce(battled(UP))], { whenText: 'when a monster you control declares an attack' })] },
  'Psychic Commander': some('When a Psychic-Type monster you control battles', [effect("When a Psychic monster you control battles, during the Damage Step: You can pay LP in multiples of 100 (at most 500); the monster it's battling loses that much ATK and DEF until the End Phase.", [
    { do: 'payMultiple', unit: 100, most: 500, say: 'Pay LP in multiples of 100 (at most 500)' }, stats(battled(UP), -1, -1, 'turn', { ofPaid: true })], { trigger: 'damageCalc', dcZones: ['monsters'], dcMatch: { race: 'Psychic' } })]),
  'Bark of Dark Ruler': { effects: [spell("If a Fiend monster you control battles, during the Damage Step: Pay LP in multiples of 100; the opponent's battling monster loses that much ATK and DEF until the end of this turn.", [
    { do: 'payMultiple', unit: 100, say: 'Pay LP in multiples of 100' }, stats(battled(UP), -1, -1, 'turn', { ofPaid: true })], { trigger: 'damageCalc', dcZones: ['spelltraps'], dcMatch: { race: 'Fiend' } })] },
  'Covering Fire': { effects: [spell("During the Damage Step, while an opponent's monster is attacking a monster you control: Target 1 other face-up monster you control; your attacked monster gains its ATK during this Damage Step only.", [
    choose(target('mine', {}, { notBattling: true })), stats(battling, 0, 0, 'attack', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: false, half: false, sign: 1, set: false } })], { trigger: 'damageCalc', dcZones: ['spelltraps'], dcRole: 'target' })] },
  'Xyz Reception': { effects: [spell("Target 1 face-up monster you control that has a Level; Special Summon 1 monster with the same Level from your hand. Its effects are negated and its ATK and DEF become 0.", [
    choose(target('mine', { levelMin: 1, notFrame: 'xyz' })), move(pick('hand', 'mine', M, { levelOfLast: true }), 'field', { position: null, negateSummoned: true, zero: { atk: true, def: true } })])] },
  'Number 73: Abyss Splash': some("Once per turn, during either player's turn", [effect("Once per turn, during either player's turn: You can detach 1 material; double this card's ATK until the end of your opponent's turn, but battle damage it inflicts to your opponent this turn is halved.", [
    detach(), stats('self', 0, 0, 'next', { set: { atk: 'double' } }), { do: 'mark', self: true, set: { halfBattleTurn: 'turn' }, say: 'Battle damage it inflicts this turn is halved' }], { ...ANY, ...once() })]),
  'Coach Captain Bearman': some('Once per turn: You can make all Level 4', [effect('Once per turn: You can make all Level 4 Beast-Warrior monsters you control become Level 8 until the end of this turn.', [
    { do: 'level', pick: all('monsters', 'mine', { ...UP, level: 4, race: 'Beast-Warrior' }), set: 8, until: 'turn' }], { ...MAIN, ...once() })]),
  'Telepathic Power': { effects: [spell("When a Psychic monster you control is destroyed by battle with an opponent's attacking monster: Destroy that monster, and if you do, gain LP equal to its ATK on the field.", [
    destroy(battled(UP)), lp('me', 0, { equalTo: 'atk', sign: 1, ifDone: true })], { whenText: "when a Psychic-Type monster you control is destroyed by battle with an opponent's attacking monster" })] },
  'Vice Berserker': some('If this card is sent to the Graveyard as a Synchro', [effect('If this card is sent to the Graveyard as a Synchro Material: The player who Synchro Summoned takes 2000 damage, and that Synchro Monster gains 2000 ATK until the End Phase.', [
    lp('me', -2000), stats(pick('monsters', 'mine', { ...UP, frame: 'synchro', madeWith: 'Vice Berserker' }), 2000, 0, 'turn')], { from: [GY], whenText: 'if this card is sent to the Graveyard as a Synchro Material', noResponse: true })]),
  'Friller Rabca': some(['When a Fish, Sea Serpent, or Aqua-Type monster', 'You can only use this effect of "Friller Rabca"'], [effect('When a Fish, Sea Serpent or Aqua monster you control is targeted for an attack: You can banish this card from your Graveyard; negate the attack, and the attacking monster loses 500 ATK until the end of the next turn.', [
    move(inGrave, 'banished', cost), choose(attacker), { do: 'negateAttack' }, stats(attacker, -500, 0, 'next')], { from: [GY], whenText: 'when a Fish, Sea Serpent or Aqua monster you control is targeted for an attack', ...hard() })]),
};
