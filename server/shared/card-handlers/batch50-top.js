// Field-wide changes, cards that come back or are paid for later, and reactions to attacks.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, effect, spell, once, hard, MANY, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const MAIN1 = { timing: { turn: 'mine', phases: ['main1'] } };
const cost = { cost: true };
const held = { ...M, bannedBySelf: true };
const inGrave = { ...SELF, from: [GY] };
const leaves = { from: [GY], whenText: 'when this card is sent from the field to the Graveyard' };
const killedOnField = { from: [GY], whenText: 'when this card is destroyed and sent to the Graveyard' };
const psychic = (more = {}) => ({ ...M, race: 'Psychic', ...more });

export default {
  'Overmind Archfiend': { effects: [
    effect('Once per turn: You can select 1 Psychic monster in your Graveyard; banish it.', [move(pick(GY, 'mine', psychic()), 'banished', { holds: true })], { ...once(), ...MAIN }),
    effect('When this card is sent from the field to the Graveyard: Special Summon as many monsters as possible that were banished by this effect.', [summon(all('banished', 'mine', held))], leaves)] },
  'Dimension Explosion': { effects: [spell('Return 1 face-up Fusion Monster you control to the Extra Deck. Both players select up to 2 of their banished monsters, and Special Summon them.', [
    move(pick('monsters', 'mine', { ...UP, frame: 'fusion' }), 'deck'), summon(pick('banished', 'mine', M, { n: 2, upTo: true }), null, { ifDone: true }),
    { do: 'theirStep', step: summon(pick('banished', 'mine', M, { n: 2, upTo: true }), null), say: 'Your opponent Special Summons up to 2 of their banished monsters' }])] },
  'Synchro Change': { effects: [spell('Banish 1 face-up Synchro Monster you control. Special Summon 1 Synchro Monster from your Extra Deck whose Level is the same as the banished monster\'s. Its effects are negated.', [
    move(pick('monsters', 'mine', { ...UP, frame: 'synchro' }), 'banished'), summon(pick('extraDeck', 'mine', { ...M, frame: 'synchro' }, { sameLevelAsLast: true }), null, { negateSummoned: true })])] },
  'Memory Crusher': some('If this card successfully attacks directly', [effect("If this card successfully attacks directly, inflict 100 damage to your opponent for each card in their Extra Deck.", [
    lp('opponent', -100, { per: { extraDeck: 'theirs', text: "card in your opponent's Extra Deck" } })], { trigger: 'battleDamage', direct: true })]),
  'Grapple Blocker': some(['When this card is Normal Summoned', 'The selected monster cannot attack or be Tributed'], [effect('When this card is Normal Summoned: You can select 1 monster your opponent controls. It cannot attack or be Tributed while this card remains face-up on the field.', [
    { do: 'noAttackWhile', pick: pick('monsters', 'theirs', M), tie: true, say: "Select 1 monster your opponent controls: it can't attack or be Tributed while this card is face-up" }], { trigger: 'summoned', how: 'normal' })]),
  'Zombie Mammoth': some('When this face-up card is destroyed', [effect('When this face-up card is destroyed, inflict damage to its controller equal to its original ATK.', [lp('me', -1900)], killedOnField)]),
  'Guarded Treasure': { effects: [
    spell('Activate this card by discarding 5 cards; draw 2 cards.', [move(pick('hand', 'mine', CARD, { n: 5 }), GY, { cost: true, discard: true }), { do: 'draw', n: 2 }]),
    effect('While this card is on the field, draw 2 cards instead of 1 for your normal draw during your Draw Phase.', [{ do: 'draw', n: 1 }], { from: ['spelltraps'], whenText: 'when you draw for your normal draw in your Draw Phase' })] },
  'Aegis of Gaia': some('If this face-up card is removed from the field', [effect('If this face-up card is removed from the field, take 3000 damage.', [lp('me', -3000)], { from: [GY, 'banished'], whenText: 'when this card leaves the field' })]),
  'Apocatequil': some('When this card on the field is destroyed', [effect('When this card on the field is destroyed and sent to the Graveyard, you can select and Special Summon 1 "Oracle of the Sun" from your Graveyard.', [
    summon(pick(GY, 'mine', { ...M, names: ['Oracle of the Sun'] }))], killedOnField)]),
  'Silent Insect': some('This card is changed to Defense Position', [effect('This card is changed to Defense Position when it is Normal Summoned or Flip Summoned.', [{ do: 'position', pick: SELF, to: 'defense' }], { trigger: 'summoned', how: 'normalOrFlip' })]),
  'Laval Lancelord': some('If you do, during the End Phase', [effect('If it was Normal Summoned without Tributing, during the End Phase: Send it to the Graveyard.', [move(SELF, GY)], { trigger: 'phase', phase: 'end', ownNeeds: { noTributesNow: true } })]),
  'Madolche Baaple': some('Once per turn: You can target 1 Attack Position "Madolche"', [effect('Once per turn: You can target 1 Attack Position "Madolche" monster you control and 1 face-up Attack Position monster your opponent controls; change them to face-up Defense Position, and they cannot change their battle positions until the end of your opponent\'s next turn.', [
    ['mine', { named: 'Madolche' }], ['theirs', {}]].flatMap(([side, f]) => [{ do: 'position', pick: target(side, { ...f, attackPosition: true }), to: 'defense', noFlip: true },
    { do: 'mark', pick: target(side), sameTarget: true, set: { noPositionTurn: { plus: 1 } }, say: "It can't change its battle position until the end of your opponent's next turn" }]), { ...once(), ...MAIN })]),
  'Gagaga Caesar': some('Once per turn: You can banish 1 monster from your Graveyard', [effect('Once per turn: You can banish 1 monster from your Graveyard that has a Level; the Levels of all face-up "Gagaga" monsters you control become the Level of that monster.', [
    move(pick(GY, 'mine', { ...M, notFrame: 'xyz' }), 'banished', cost), { do: 'level', pick: all('monsters', 'mine', { ...UP, named: 'Gagaga', notFrame: 'xyz' }), set: 1, levelOfLast: true }], { ...once(), ...MAIN })]),
  'Triggered Summon': { effects: [spell("When a monster is Special Summoned to your opponent's side of the field: Each player can Special Summon 1 Level 4 or lower monster from their hand.", [
    summon(pick('hand', 'mine', { ...M, levelMax: 4 }), null, { optional: true }), { do: 'theirStep', theyMay: true, step: summon(pick('hand', 'mine', { ...M, levelMax: 4 }), null), say: 'Your opponent can Special Summon 1 Level 4 or lower monster from their hand' }],
    { trigger: 'otherSummoned', watched: { side: 'theirs', how: ['special'], filter: M } })] },
  'Mermail Abyssocea': some('You can target 1 "Mermail" monster you control', [effect('You can target 1 "Mermail" monster you control; Special Summon any number of Level 4 or lower "Mermail" monsters from your Deck whose combined Levels are less than or equal to its Level, then send it to the Graveyard.', [
    { do: 'choose', pick: target('mine', { named: 'Mermail', notFrame: 'xyz' }) }, summon(pick('deck', 'mine', { ...M, named: 'Mermail', levelMax: 4 }, { n: MANY, upTo: true, totalLevel: { of: 'last', times: 1, most: true } })),
    move(target('mine', { named: 'Mermail' }), GY, { sameTarget: true, ifDone: true })], { ...hard(), ...MAIN })]),
  'Doomkaiser Dragon/Assault Mode': some(['When this card is Special Summoned', "Those monsters' effects are negated"], [effect("When this card is Special Summoned: Special Summon any number of Zombie monsters from either player's Graveyard to your side of the field. Their effects are negated, and they are destroyed during the End Phase.", [
    summon(pick(GY, 'either', { ...M, race: 'Zombie' }, { n: 4, upTo: true }), null, { negateSummoned: true, endPhase: 'destroy' })], { trigger: 'summoned', how: 'special' })]),
  "Shien's Daredevil": some('Once per turn: You can target 1 face-up card', [effect('Once per turn: You can target 1 face-up card on the field that you can place a Bushido Counter on; remove 1 Bushido Counter from this card, then place it on that target.', [
    { do: 'needCounters', n: 1, cost: true }, { do: 'counter', n: 1, kind: 'Bushido', pick: pick(['monsters', 'spelltraps'], 'either', { ...CARD, faceUp: true, holdsCounter: 'Bushido' }, { target: true, notSelf: true }) }, { do: 'uncounter', n: 1, kind: 'Bushido', from: 'self', ifDone: true }], { ...once(), ...MAIN, boardNeeds: [{ fieldHas: { ...CARD, holdsCounter: 'Bushido' } }] })]),
  'Cu Chulainn the Awakened': some(['Once per turn, you can', 'This card gains ATK equal'], [effect("Once per turn, you can banish 1 Normal Monster in your Graveyard. This card gains ATK equal to that monster's ATK, until the Standby Phase of your next turn.", [
    move(pick(GY, 'mine', { ...M, frame: 'normal' }), 'banished', cost), stats('self', 0, 0, 'myStandby', { equal: { of: 'last', stats: ['atk'], from: ['atk'], sign: 1 } })], { ...once(), ...MAIN })]),
  'Number 53: Heart-eartH': some(['Once per turn, when this card is targeted', 'When this card on the field is destroyed by'], [effect('When this card on the field is destroyed by a card effect while it has no Xyz Materials: You can Special Summon 1 "Number 92: Heart-eartH Dragon" from your Extra Deck and attach this card to it.', [
    summon(pick('extraDeck', 'mine', { names: ['Number 92: Heart-eartH Dragon'] })), { do: 'attachThis', say: 'Attach this card to it as an Xyz Material' }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'effect', ownNeeds: { hadMaterials: false } }), effect("Once per turn, when this card is targeted for an attack: It gains ATK equal to that attacking monster's original ATK, until the End Phase.", [
    { do: 'choose', pick: pick('monsters', 'theirs', M, { attacker: true }) }, stats('self', 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], sign: 1, original: true } })], { ...once(), trigger: 'attackTargeted' })]),
};
