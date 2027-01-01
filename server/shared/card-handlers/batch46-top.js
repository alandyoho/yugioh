// Cards whose text is mostly about ATK and DEF.
import { SELF, pick, target, all, battled, move, summon, stats, lp, detach, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const UP = { ...M, faceUp: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const inHand = { ...SELF, from: ['hand'] };
const loser = { ...battled(), from: [GY] };
const battling = { from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false, battling: true };
const attacker = { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const gain = (of, more = {}) => ({ equal: { of, stats: ['atk'], from: ['atk'], sign: 1, ...more } });
// Used in the Damage Step to help your battling monster.
const helps = (dcZones, dcMatch, more = {}) => ({ trigger: 'damageCalc', dcZones, dcMatch, ...more });
const kill = { trigger: 'battleKill' };
const levelUp = (next) => effect(`During your Standby Phase, by sending this face-up card to the Graveyard, Special Summon 1 "${next}" from your hand or Deck.`, [
  move(SELF, GY, cost), summon(pick(['hand', 'deck'], 'mine', { ...M, names: [next] }))], { trigger: 'phase', phase: 'standby', turn: 'mine' });

export default {
  'Ultimate Insect LV3': some('During your Standby Phase, by sending', [levelUp('Ultimate Insect LV5')]),
  'Ultimate Insect LV5': some('During your Standby Phase, by sending', [levelUp('Ultimate Insect LV7')]),
  'Truckroid': some("When this card destroys an opponent's monster", [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: Equip that monster to this card.", [{ do: 'equipTo', pick: loser }], kill)]),
  'Heroic Challenger - War Hammer': some("When this card destroys an opponent's monster", [effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: You can equip that monster to this card.", [{ do: 'equipTo', pick: loser, max1: true }], kill)]),
  'Inzektor Exa-Stag': some('Once per turn: You can detach 1', [effect('Once per turn: You can detach 1 Xyz Material from this card to target 1 monster your opponent controls or in their Graveyard; equip that target to this card.', [
    detach(), { do: 'equipTo', pick: pick(['monsters', GY], 'theirs', M, { target: true }) }], { ...once(), ...MAIN })]),
  'Gem-Merchant': some('During the Damage Step, in either', [effect('During the Damage Step, when a face-up EARTH Normal Monster you control attacks or is attacked: You can send this card from your hand to the Graveyard; that monster gains 1000 ATK and DEF until the End Phase.', [
    move(inHand, GY, cost), stats(battling, 1000, 1000, 'turn')], { from: ['hand'], ...helps(['hand'], { attribute: 'EARTH', frame: 'normal' }) })]),
  "Battlin' Boxer Counterpunch": some("During the Damage Step of either player's", [effect("During the Damage Step, when a \"Battlin' Boxer\" monster you control is attacking or being attacked: You can banish this card from your hand or Graveyard; that monster gains 1000 ATK, until the end of this turn.", [
    move({ ...SELF, from: ['hand', GY] }, 'banished', cost), stats(battling, 1000, 0, 'turn')], { from: ['hand', GY], ...hard(), ...helps(['hand', GY], { named: "Battlin' Boxer" }) })]),
  'Constellar Praesepe': some("Once per turn, during the Damage Step", [effect('Once per turn, during the Damage Step, when a "Constellar" monster you control is attacking or being attacked: You can detach 1 Xyz Material from this card; that monster gains 1000 ATK, until the End Phase.', [
    detach(), stats(battling, 1000, 0, 'turn')], { ...once(), ...helps(['monsters'], { named: 'Constellar' }) })]),
  'Muzurhythm the String Djinn': some('When a "Djinn" Xyz Monster you control', [effect('When a "Djinn" Xyz Monster you control is attacking an opponent\'s monster, during the Damage Step: You can detach 1 Xyz Material from this card; the attacking monster\'s ATK is doubled until the End Phase.', [
    detach(), stats(battling, 0, 0, 'turn', { set: { atk: 'double' } })], { ...hard(), ...helps(['monsters'], { named: 'Djinn', frame: 'xyz' }, { dcRole: 'attacker' }) })]),
  'Stronghold Guardian': some('If a Defense Position monster you control', [effect('If a Defense Position monster you control is attacked, you can send this card from your hand to the Graveyard during the Damage Step to have your attacked monster gain 1500 DEF until the End Phase.', [
    move(inHand, GY, cost), stats(battling, 0, 1500, 'turn')], { from: ['hand'], ...helps(['hand'], { defensePosition: true }, { dcRole: 'target' }) })]),
  'Dragunity Knight - Gae Bulg': some('If this card attacks or is attacked, during', [effect('If this card attacks or is attacked, during the Damage Step you can remove from play 1 (only) Winged Beast monster from your Graveyard, to have this card gain the ATK of that monster until the End Phase.', [
    move(pick(GY, 'mine', { ...M, race: 'Winged Beast' }), 'banished', cost), stats('self', 0, 0, 'turn', gain('last'))], helps(['monsters'], {}, { dcWho: 'self' }))]),
  'Lumenize': some("When an opponent's monster declares", [effect("When an opponent's monster declares an attack: Target the attacking monster; negate the attack, and 1 face-up LIGHT monster you control gains ATK equal to that target's ATK, until your next End Phase.", [
    { do: 'choose', pick: attacker }, { do: 'negateAttack' }, stats(target('mine', { attribute: 'LIGHT' }), 0, 0, 'myEnd', gain('last'))], { from: ['spelltraps'], trigger: 'attackDeclared' })]),
  'Photon Current': some('When a face-up LIGHT Dragon-Type monster', [effect("When a face-up LIGHT Dragon monster you control is targeted for an attack: The attack target gains ATK equal to the attacking monster's ATK, until the end of the Damage Step.", [
    { do: 'choose', pick: attacker }, stats(battled(), 0, 0, 'attack', gain('last'))], { from: ['spelltraps'], whenText: 'when a face-up LIGHT Dragon monster you control is targeted for an attack (choose that monster)' })]),
  'Option Hunter': some('When a monster you control is destroyed by battle', [effect('When a monster you control is destroyed by battle and sent to the Graveyard: Gain Life Points equal to the original ATK of that monster.', [
    { do: 'choose', pick: loser }, lp('me', 0, { equalTo: 'atk', original: true, sign: 1, needsPick: true })], { from: ['spelltraps'], whenText: 'when a monster you control is destroyed by battle and sent to your Graveyard (choose that monster)' })]),
  'The Fountain in the Sky': some('When a LIGHT monster is destroyed by battle', [effect('When a LIGHT monster is destroyed by battle and sent to your Graveyard: You can remove that monster from play to gain Life Points equal to its ATK.', [
    move(loser, 'banished', cost), lp('me', 0, { equalTo: 'atk', sign: 1, needsPick: true })], { from: ['spelltraps'], whenText: 'when a LIGHT monster you control is destroyed by battle and sent to your Graveyard (choose that monster)' })]),
  'Twin-Shield Defender': some('When this card you control is destroyed by battle', [effect('When this card you control is destroyed by battle and sent to your Graveyard, you can halve the current ATK of 1 face-up monster your opponent controls, until the End Phase.', [
    stats(target('theirs'), 0, 0, 'turn', { set: { atk: 'half' } })], { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard' })]),
  'Unity': { effects: [spell('Select 1 monster on your side of the field. The DEF of the selected monster becomes equal to the combined original DEF of all face-up monsters on your side of the field, until the end of this turn.', [
    stats(target('mine'), 0, 0, 'turn', { tally: 'myDef', set: { def: 0 } })])] },
  'Leeching the Light': { effects: [spell('Select 1 face-up LIGHT monster your opponent controls. All face-up Attack Position monsters you control gain ATK equal to the ATK of the selected monster, until the End Phase.', [
    { do: 'choose', pick: target('theirs', { attribute: 'LIGHT' }) }, stats(all('monsters', 'mine', { faceUp: true, attackPosition: true }), 0, 0, 'turn', gain('last'))])] },
  'Madolche Lesson': { effects: [spell('Target 1 "Madolche" monster in your Graveyard; shuffle that target into the Deck, and if you do, all "Madolche" monsters you control gain 800 ATK and DEF, then you can shuffle 1 other monster from your Graveyard into the Deck.', [
    move(pick(GY, 'mine', { ...M, named: 'Madolche' }, { target: true }), 'deck'), stats(all('monsters', 'mine', { faceUp: true, named: 'Madolche' }), 800, 800, null, { ifDone: true }), move(pick(GY, 'mine', M, { upTo: true }), 'deck')])] },
  'Night Papilloperative': some('Once per turn: You can detach 1', [effect('Once per turn: You can detach 1 Xyz Material from this card; this card gains 300 ATK for each Xyz Material attached to a monster on the field.', [
    detach(), stats('self', 300, 0, null, { tally: 'materials' })], { ...once(), ...MAIN })]),
  'Unformed Void': some("Once per turn, during your opponent's Main Phase", [effect("Once per turn, during your opponent's Main Phase: You can detach 1 Xyz Material from this card; this card gains ATK and DEF equal to the total ATK of all face-up Xyz Monsters your opponent controls.", [
    detach(), stats('self', 1, 1, null, { tally: 'foeXyzAtk' })], { ...once(), timing: { turn: 'opponent', phases: ['main1', 'main2'] } })]),
  'Synchro Gift': { effects: [spell("Select 2 face-up monsters you control (1 Synchro Monster and 1 non-Synchro Monster). Until the End Phase of this turn, reduce the ATK of the Synchro Monster to 0, and the other monster gains ATK equal to the Synchro Monster's original ATK.", [
    stats(target('mine', { frame: 'synchro' }), 0, 0, 'turn', { set: { atk: 0 } }), stats(target('mine', { notFrame: 'synchro' }), 0, 0, 'turn', gain('last', { original: true }))])] },
  'Karakuri Gold Dust': { effects: [spell('Activate only during the Battle Phase. Target 2 face-up "Karakuri" monsters in Attack Position; change 1 to Defense Position, and the other gains ATK equal to its ATK until the End Phase.', [
    { do: 'position', pick: pick('monsters', 'either', { ...UP, named: 'Karakuri', attackPosition: true }, { target: true }), to: 'defense' },
    stats(pick('monsters', 'either', { ...UP, named: 'Karakuri', attackPosition: true }, { target: true }), 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], sign: 1 } })], { timing: { phases: ['battle'] },
    boardNeeds: [{ side: 'either', min: 2, filter: { ...UP, named: 'Karakuri', attackPosition: true } }] })] },
  'Photon Booster': { effects: [spell('Target 1 Level 4 or lower LIGHT monster on the field, except a Token; the ATK of all monsters on the field with its name become 2000, until the end of this turn.', [
    { do: 'choose', pick: target('either', { attribute: 'LIGHT', levelMax: 4, notFrame: 'token' }) }, stats({ ...all('monsters', 'either', { faceUp: true }), nameOfLast: true }, 0, 0, 'turn', { set: { atk: 2000 } })])] },
  'Mist Condor': some(['You can Special Summon this card from your hand', "If you do, this card's ATK"], [effect('You can Special Summon this card from your hand by returning 1 face-up "Mist Valley" monster you control to the hand. If you do, this card\'s ATK becomes 1700.', [
    move(target('mine', { named: 'Mist Valley' }), 'hand', cost), summon(inHand, null, { gainOnSummon: { atk: 300, def: 0 } })], { from: ['hand'], ...MAIN })]),
};
