// Round 52: monsters Summoned with fewer Tributes, cards that follow one chosen monster, answers to an
// attack, and boosts that last for one battle.
import { SELF, pick, target, move, summon, stats, effect, spell, once, some } from './kit.js';

const GY = 'graveyard', M = { kind: 'monster' }, UP = { kind: 'monster', faceUp: true }, MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const mark = (p, set, say, more = {}) => ({ do: 'mark', ...(p === 'self' ? { self: true } : { pick: p }), set, say, ...more });
const choose = (p, say, more = {}) => ({ do: 'choose', pick: p, say, ...more });
const inHand = { ...SELF, from: ['hand'] }, inGrave = { ...SELF, from: [GY] };
const HOST = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false };
const OGRE = { ...UP, named: 'Cyber Ogre', exactName: true };

// Divine Dragon - Excelion: 1 effect for each other copy in the graveyard.
const EXCELION = [['excelAtk', 'It gains 1000 ATK'], ['excelTwice', 'If it destroys a monster by battle, it can attack once again'], ['excelBurn', "When it destroys a monster by battle, it inflicts damage equal to that monster's ATK"]];
const gets = (list) => effect(`When this card is Normal Summoned: ${list.map(([, say]) => say).join('. ')}.`, list.map(([key, say]) => mark('self', { [key]: true }, say)),
  { trigger: 'summoned', how: 'normal', choice: 'excelion', boardNeeds: [{ pile: GY, min: list.length, filter: { named: 'Divine Dragon - Excelion', exactName: true } }] });

export default {
  'Dododo Warrior': some(['You can Normal Summon this card without Tributing, but its original ATK'], [
    effect('If this card was Normal Summoned without Tributing, its original ATK becomes 1800.', [stats('self', 0, 0, null, { set: { atk: 1800 }, say: 'Its original ATK becomes 1800' })], { trigger: 'summoned', how: 'normal', noResponse: true, ownNeeds: { noTributesNow: true } })]),
  'Behemoth the King of All Animals': some(['This card can be Normal Summoned or Set with 1 Tribute', 'In that case, the original ATK of this card', 'When this card is Tribute Summoned'], [
    effect('If this card was Normal Summoned with 1 Tribute, its original ATK becomes 2000.', [stats('self', 0, 0, null, { set: { atk: 2000 }, say: 'Its original ATK becomes 2000' })], { trigger: 'summoned', how: 'normal', noResponse: true, ownNeeds: { oneTributeNow: true } }),
    ...[1, 2].map((n) => effect(`When this card is Tribute Summoned with ${n} Tribute${n > 1 ? 's' : ''}: You can return ${n} Beast-Type monster${n > 1 ? 's' : ''} from your Graveyard to the hand.`, [move(pick(GY, 'mine', { ...M, race: 'Beast' }, { n }), 'hand')], { trigger: 'summoned', how: 'normal', ownNeeds: { tributesNow: n } }))]),
  'Gaia Plate the Earth Giant': some(['You can Special Summon this card by removing', 'You can Special Summon this card by banishing', 'During your Standby Phase: Banish 1 Rock', 'During your Standby Phase, remove from play'], [
    effect('Special Summon this card from your hand by banishing 2 Rock-Type monsters from your Graveyard.', [move(pick(GY, 'mine', { ...M, race: 'Rock' }, { n: 2 }), 'banished', { cost: true }), summon(inHand)], { from: ['hand'], ...MAIN }),
    effect('During your Standby Phase: Banish 1 Rock-Type monster from your Graveyard.', [move(pick(GY, 'mine', { ...M, race: 'Rock' }), 'banished')], { trigger: 'phase', phase: 'standby', turn: 'mine', choice: 'plate', noResponse: true }),
    effect('During your Standby Phase: Send this card to the Graveyard.', [move(SELF, GY)], { trigger: 'phase', phase: 'standby', turn: 'mine', choice: 'plate', noResponse: true })]),
  'Future Glow': some(['Activate this card by banishing 1 Psychic'], [spell('Activate this card by banishing 1 Psychic-Type monster from your Graveyard: your Psychic-Type monsters gain ATK equal to its Level x 200.', [
    move(pick(GY, 'mine', { ...M, race: 'Psychic' }), 'banished', { cost: true }), mark('self', { glowLevel: 'levelOfLast' }, 'Your Psychic-Type monsters gain ATK equal to its Level x 200')], { whileUp: true })]),
  'Corrupted Keys': some(['Target 1 face-up Xyz Monster you control; Special Summon 3'], [spell('Target 1 face-up Xyz Monster you control; Special Summon 3 "Umbral Horror Mirage Tokens" with its ATK.', [
    choose(target('mine', { frame: 'xyz' }), 'Target 1 face-up Xyz Monster you control'),
    { do: 'token', n: 3, side: 'mine', position: null, keysOfLast: true, token: { name: 'Umbral Horror Mirage Token', race: 'Fiend', attribute: 'DARK', level: 1, atk: 0, def: 0 }, say: 'Special Summon 3 "Umbral Horror Mirage Tokens" with the same ATK' }])]),
  'Impenetrable Formation': some(['Select 1 monster on your side of the field to activate this card'], [spell('Select 1 monster on your side of the field: it gains 700 DEF while you have 2 or more monsters and all of them are in Defense Position.', [
    choose(pick('monsters', 'mine', M), 'Select 1 monster on your side of the field'), mark('self', { wallOf: 'last' }, 'It gains 700 DEF while all your monsters are in Defense Position')], { whileUp: true })]),
  'Power Frame': some(['When a face-up monster you control is targeted for an attack by a monster', 'The equipped monster gains ATK equal to the difference'], [spell('When a face-up monster you control is targeted for an attack by a monster with a higher ATK: Negate that attack, and equip this card to the attack target.', [
    choose({ battled: true, from: ['monsters'], side: 'mine', filter: UP, n: 1, all: false, upTo: false, target: true }, 'Target the attack target'), { do: 'negateAttack' },
    { do: 'equipSelf', pick: pick('monsters', 'mine', UP), sameTarget: true, say: 'Equip this card to it' }, mark('self', { frameGap: 'gap' }, "It gains the difference between its ATK and the attacker's")],
  { whenText: 'when a face-up monster you control is targeted for an attack by a monster with a higher ATK' })]),
  'Heroic Advance': some(['When a face-up "Heroic" monster you control is targeted for an attack'], [spell('When a face-up "Heroic" monster you control is targeted for an attack: Double the ATK of another face-up Level 4 or lower "Heroic" monster you control during this Battle Phase, and it becomes the attack target. Monsters are not destroyed by this battle.', [
    choose(target('mine', { named: 'Heroic', levelMax: 4 }, { notBattled: true }), 'Target another face-up Level 4 or lower "Heroic" monster you control'),
    stats(pick('monsters', 'mine', UP), 0, 0, 'battlePhase', { set: { atk: 'double' }, sameTarget: true, say: 'Double its ATK during this Battle Phase' }),
    { do: 'redirectAttack', pick: pick('monsters', 'mine', UP), sameTarget: true, say: 'The attack target becomes that monster' }, { do: 'battleMod', mod: 'bothSafe', say: 'Monsters are not destroyed by this battle' }],
  { whenText: 'when a face-up "Heroic" monster you control is targeted for an attack' })]),
  'Alien Skull': some(["You can Tribute 1 face-up Level 3 or lower monster on your opponent's side", 'If you Special Summon this monster this way'], [effect("Tribute 1 face-up Level 3 or lower monster your opponent controls: Special Summon this card to your opponent's side of the field with 1 A-Counter on it.", [
    move(pick('monsters', 'theirs', { ...UP, levelMax: 3 }), GY, { tribute: true, cost: true }), summon(inHand, null, { toTheirs: true, markOnSummon: { counters: 1, aCounter: true }, say: "Special Summon this card to your opponent's field with 1 A-Counter on it" }),
    { do: 'turnLock', kind: 'noNormalSummon', say: "You can't Normal Summon or Set this turn" }], { from: ['hand'], ...MAIN })]),
  'Gauntlet Warrior': some(["During either player's turn: You can Tribute this card; each Warrior"], [effect("You can Tribute this card; each Warrior-Type monster you control gains 500 ATK and DEF, until the end of its next battle.", [
    move(SELF, GY, { tribute: true, cost: true }), stats(pick('monsters', 'mine', { ...UP, race: 'Warrior' }, { all: true }), 500, 500), mark(pick('monsters', 'mine', { ...UP, race: 'Warrior' }, { all: true }), { gauntlets: 'more' }, 'Until the end of its next battle')], { boardNeeds: [{ side: 'mine', min: 2, filter: { ...UP, race: 'Warrior' } }] })]),
  'Assault Spirits': some(['After activation, treat this card as an Equip Card', "Once per turn, during the equipped monster's attack"], [
    spell('Equip this card to a monster you control.', [{ do: 'equipSelf', pick: pick('monsters', 'mine', UP), say: 'Equip this card to a monster you control' }], { boardNeeds: [{ side: 'mine', min: 1, filter: UP }], ownNeeds: { notEquipped: true } }),
    spell("During the equipped monster's attack: Send 1 monster with 1000 or less ATK from your hand to the Graveyard; the equipped monster gains its ATK until the End Phase.", [
      move(pick('hand', 'mine', { ...M, atkMax: 1000 }), GY, { cost: true }), stats(HOST, 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: true, half: false, sign: 1, set: false }, say: 'The equipped monster gains its ATK until the End Phase' })],
    { trigger: 'damageStep', dsWorn: true, dsWhen: 'start', dsRole: 'attacker', dsSelf: {}, ...once(1) })]),
  'Latinum, Exarch of Dark World': some(['If this card is discarded to the Graveyard by a card effect'], [
    effect("If this card is discarded from your hand to your Graveyard by an opponent's card effect: Target 1 Fiend-Type monster on the field; Special Summon this card, then that target gains 500 ATK.", [
      choose(target('either', { race: 'Fiend' }), 'Target 1 Fiend-Type monster on the field'), summon(inGrave), stats(pick('monsters', 'either', UP), 500, 0, null, { sameTarget: true, say: 'That target gains 500 ATK' })],
    { from: [GY], trigger: 'graveyard', fromHand: true, byOpponent: true, boardNeeds: [{ side: 'either', min: 1, filter: { ...UP, race: 'Fiend' } }], choice: 'latinum' }),
    effect("If this card is discarded from your hand to your Graveyard by an opponent's card effect, with no Fiend-Type monster to target: Special Summon this card.", [summon(inGrave)], { from: [GY], trigger: 'graveyard', fromHand: true, byOpponent: true, boardNeeds: [{ side: 'either', none: true, filter: { ...UP, race: 'Fiend' } }] })]),
  'Ebon Arrow': some(['Select 1 face-up monster you control', 'Until the End Phase, it loses 500 ATK', 'When the selected monster destroys a monster by battle'], [spell('Select 1 face-up monster you control: until the End Phase, it loses 500 ATK and inflicts piercing battle damage. If it destroys a monster by battle this turn, inflict damage equal to that monster\'s original DEF.', [
    choose(pick('monsters', 'mine', UP), 'Select 1 face-up monster you control'), stats(pick('monsters', 'mine', UP), -500, 0, 'turn', { sameTarget: true, say: 'It loses 500 ATK until the End Phase' }),
    mark(pick('monsters', 'mine', UP), { ebonTurn: 'turn', pierceTurn: 'turn' }, 'It inflicts piercing battle damage this turn', { sameTarget: true })])]),
  'Morphtronic Staplen': some(['While in Attack Position: Your opponent cannot select another monster', 'While in Defense Position: This card cannot be destroyed by battle'], [
    effect('While in Defense Position: If this card was attacked, after damage calculation, change 1 face-up Attack Position monster your opponent controls to Defense Position and this card to Attack Position.', [
      { do: 'position', pick: pick('monsters', 'theirs', { ...UP, attackPosition: true }), to: 'defense', say: "Change 1 face-up Attack Position monster your opponent controls to Defense Position" }, { do: 'position', pick: SELF, to: 'attack', say: 'Change this card to Attack Position' }],
    { whenText: 'when this card was attacked, after damage calculation', ownNeeds: { faceUpDefense: true }, noResponse: true })]),
  'Cyber Ogre': some(['By discarding this card from your hand to the Graveyard, negate 1 battle', "This effect can be activated during either player's turn"], [effect('Discard this card; negate the attack involving your "Cyber Ogre", and it gains 2000 ATK until the end of its next battle.', [
    move(inHand, GY, { cost: true }), { do: 'negateAttack' }, stats({ battling: true, from: ['monsters'], side: 'mine', filter: OGRE, n: 1, all: false, upTo: false }, 2000, 0, null, { say: 'Your "Cyber Ogre" gains 2000 ATK until the end of its next battle' }),
    mark({ battling: true, from: ['monsters'], side: 'mine', filter: OGRE, n: 1, all: false, upTo: false }, { ogres: 'more' }, 'Until the end of its next battle')], { from: ['hand'], trigger: 'attackDeclared', otherTargeted: OGRE, otherAttacks: OGRE })]),
  'Divine Dragon - Excelion': some(['When this card is Normal Summoned: It gets 1 of the following', 'When this card is Normal Summoned, it gets 1 of the following', 'These effects cannot accumulate', 'This card gains 1000 ATK', "If this card destroys an opponent's monster by battle", 'When this card destroys a monster by battle and sends it'], [
    ...EXCELION.map((x) => gets([x])), gets([EXCELION[0], EXCELION[1]]), gets([EXCELION[0], EXCELION[2]]), gets([EXCELION[1], EXCELION[2]]),
    effect("If this card destroys an opponent's monster by battle, it can attack once again in a row.", [{ do: 'attackTwice', pick: SELF }], { trigger: 'battleKill', ownNeeds: { marked: 'excelTwice' }, ...once(1) })]),
  Blockman: some(['You can Tribute this card; Special Summon in Defense Position', 'These Tokens cannot declare an attack'], [effect('You can Tribute this card; Special Summon in Defense Position a number of "Block Tokens" equal to the number of your turns this card has been face-up on your field. These Tokens cannot declare an attack.', [
    move(SELF, GY, { tribute: true, cost: true }), { do: 'token', n: 1, side: 'mine', position: 'defense', upToCount: { self: 'myTurnsUp', exact: true }, noAttack: 'Blockman', token: { name: 'Block Token', race: 'Rock', attribute: 'EARTH', level: 4, atk: 1000, def: 1500 }, say: 'Special Summon a "Block Token" for each of your turns this card was face-up' }], MAIN)]),
  'Cross Counter': some(["If the DEF of an attacked Defense Position monster is higher", 'Destroy the attacking monster after damage calculation'], [spell("When an opponent's monster attacks a Defense Position monster whose DEF is higher than its ATK: The battle damage to your opponent is doubled, and the attacking monster is destroyed after damage calculation.", [
    { do: 'battleMod', mod: 'crossCounter', say: 'Double the battle damage to your opponent and destroy the attacking monster after damage calculation' }], { whenText: "when an opponent's monster attacks a Defense Position monster you control with higher DEF" })]),
};
