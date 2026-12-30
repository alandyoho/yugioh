// More cards with one sentence left: delayed ends, Summons with conditions, and marks for a turn.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const tribute = { cost: true, tribute: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inGrave = { ...SELF, from: [GY] };
const destroyAtEnd = { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', self: true, say: 'Destroy this card during the End Phase' };
const helpless = { negateSummoned: true, markOnSummon: { chainedNoAttack: 'a card effect', negated: true } };
const mark = (p, set, say, more = {}) => ({ do: 'mark', pick: p, set, say, ...more });
const twice = { limit: { hard: true, per: 'turn', times: 2, index: 0 } };

export default {
  // The damage: shared/restrictions.js applyRestrictions.
  'Submarineroid': some(['This card can attack your opponent directly', 'But when it does so using this effect'], [effect('This card can attack your opponent directly, but the battle damage it then inflicts is its original ATK.', [{ do: 'attackDirect', pick: SELF }])]),
  'Fiendish Engine Omega': some(['Once per turn: You can have this card gain 1000', 'During the End Phase, if this effect', 'Only if this effect of this card'], [effect('Once per turn: You can have this card gain 1000 ATK until the End Phase; destroy it during the End Phase.', [
    stats('self', 1000, 0, 'turn'), destroyAtEnd], once(1))]),
  'Plague Wolf': some(["Once per turn: You can make this card's ATK", 'Once per turn, during the End Phase', 'Only if this effect was activated'], [effect("Once per turn: You can make this card's ATK become double its original ATK until the end of this turn; destroy it during the End Phase.", [
    stats('self', 0, 0, 'turn', { set: { atk: 'doubleOriginal' } }), destroyAtEnd], once(0))]),
  'Bone Crusher': some('During the End Phase of the turn this card', [effect('During the End Phase of the turn this card was Special Summoned: Destroy it.', [destroy(SELF)], { trigger: 'phase', phase: 'end', selfSpecial: true, summonedThisTurn: true, noResponse: true })]),
  'Sishunder': some(['When this card is Normal Summoned', 'During the End Phase of this turn, add'], [effect('When this card is Normal Summoned: You can target 1 Level 4 LIGHT Thunder monster with 1600 or less ATK in your Graveyard, except "Sishunder"; banish it, and add it to your hand during the End Phase.', [
    move(pick(GY, 'mine', { ...M, level: 4, atkMax: 1600, attribute: 'LIGHT', race: 'Thunder', except: 'Sishunder' }, { target: true }), 'banished'), { do: 'later', at: 'end', thisTurn: true, kind: 'toHand', say: 'Add it to your hand during the End Phase' }], { trigger: 'summoned', how: 'normal' })]),
  'Evo-Force': { effects: [spell('Tribute 1 "Evoltile" monster; Special Summon 1 "Evolsaur" monster from your Deck, as if by the effect of an "Evoltile" monster.', [
    move(pick('monsters', 'mine', { ...M, named: 'Evoltile' }), GY, tribute), summon(pick('deck', 'mine', { ...M, named: 'Evolsaur' }), null, { markOnSummon: { summonedBy: { name: 'Evoltile (Evo-Force)', type: 'Effect Monster', race: 'Reptile' } } })])] },
  'Three of a Kind': { effects: [spell('If you control 3 or more monsters with the same name, except Tokens: Target 3 cards your opponent controls; destroy those targets.', [
    destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD, { n: 3, target: true }))], { ownNeeds: { sameNameMine: 3 } })] },
  'Handcuffs Dragon': some('When this card is destroyed by battle with an attacking', [effect('When this card is destroyed by battle with an attacking monster your opponent controls and is sent to the Graveyard: You can equip this card to that monster.', [
    { do: 'equipSelf', pick: battled(UP), fromZones: [GY] }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle', timing: { turn: 'opponent' } })]),
  'Abyss-squall': { effects: [spell('Target 3 "Mermail" monsters in your Graveyard; Special Summon them in Defense Position. Their effects are negated, they cannot declare an attack, and they are destroyed during the End Phase.', [
    summon(pick(GY, 'mine', { ...M, named: 'Mermail' }, { n: 3, target: true }), 'defense', { ...helpless, endPhase: 'destroy' })])] },
  'Xyz Dimension Splash': { effects: [effect('If this Set card is banished: You can Special Summon 2 Level 8 WATER monsters from your Deck. Their effects are negated, also they cannot declare an attack or be Tributed.', [
    summon(pick('deck', 'mine', { ...M, level: 8, attribute: 'WATER' }, { n: 2 }), null, { ...helpless, markOnSummon: { ...helpless.markOnSummon, cannotTribute: true } })], { from: ['banished'], whenText: 'if this Set card is banished' })] },
  'ZW - Phoenix Bow': some('You can target 1 face-up "Number C39: Utopia Ray"', [effect('You can target 1 face-up "Number C39: Utopia Ray" you control; equip this card from your hand to that target.', [
    { do: 'equipSelf', pick: target('mine', { names: ['Number C39: Utopia Ray'] }), fromZones: ['hand'] }], { from: ['hand'], ...MAIN })]),
  'Pestilence': some('During each of your Standby Phases', [effect('During each of your Standby Phases: Inflict 500 damage to the controller of the equipped monster.', [
    lp('opponent', -500, { ofEquipped: true, say: "The equipped monster's controller takes 500 damage" })], { from: ['spelltraps'], trigger: 'phase', phase: 'standby', turn: 'mine', noResponse: true })]),
  'Worm Millidith': some('Inflict 400 damage to the controller', [effect('During each Standby Phase: Inflict 400 damage to the controller of the equipped monster.', [
    lp('opponent', -400, { ofEquipped: true, say: "The equipped monster's controller takes 400 damage" })], { from: ['spelltraps'], trigger: 'phase', phase: 'standby', turn: 'both', ownNeeds: { equipped: true }, noResponse: true })]),
  'Gorgonic Ghoul': some(['If you control a "Gorgonic Ghoul"', 'You can use the effect of "Gorgonic Ghoul"'], [effect('If you control a "Gorgonic Ghoul": You can pay 300 LP; Special Summon this card from your hand (up to twice per turn).', [
    lp('me', -300, cost), summon({ ...SELF, from: ['hand'] })], { from: ['hand'], ...MAIN, ...twice, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Gorgonic Ghoul'] } }] })]),
  'Mystic Macrocarpa Seed': some(['You can target 1 EARTH monster', 'You can use the effect of "Mystic Macrocarpa Seed"'], [effect('You can target 1 EARTH monster on the field; reduce its Level by 1 (up to twice per turn).', [
    { do: 'level', pick: target('either', { attribute: 'EARTH', levelMin: 2 }), by: -1 }], { ...MAIN, ...twice })]),
  'Ritual of Grace': some('During your Main Phase, you can', [effect("During your Main Phase: You can banish this card from your Graveyard; 1 face-up Ritual Monster you control can't be targeted by effects this turn.", [
    move(inGrave, 'banished', cost), mark(pick('monsters', 'mine', { ...UP, frame: 'ritual' }), { untargetableTurn: 'turn', untargetableByAll: true }, "It can't be targeted by effects this turn")], { from: [GY], ...MAIN })]),
  'D.D. Telepon': some(['If this face-up card you control is banished', 'Then, during your next Standby Phase'], [effect('If this face-up card you control is banished: You can banish 1 Psychic monster with 1500 or less ATK from your Deck. During your next Standby Phase, if this card is still banished: Special Summon that monster.', [
    move(pick('deck', 'mine', { ...M, race: 'Psychic', atkMax: 1500 }), 'banished'), { do: 'later', at: 'standby', whose: 'mine', nth: 1, kind: 'toField', withSelf: true, whileSelf: true, say: 'Special Summon it during your next Standby Phase, if this card is still banished' }], { from: ['banished'], whenText: 'if this face-up card you control is banished' })]),
  'Gundari': some('If this card battles a Synchro Monster', [effect("If this card battles a Synchro Monster: Return both monsters to their owners' hands at the start of the Damage Step (without damage calculation).", [
    move(battled(), 'hand'), move(SELF, 'hand')], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: { frame: 'synchro' }, dsSelf: {}, noResponse: true })]),
  'Number 72: Shogi Rook': some(['Once per turn: You can detach 2', 'But any battle damage your opponent takes'], [effect('Once per turn: You can detach 2 Xyz Materials from this card, then target 1 face-up monster and 1 Set Spell/Trap your opponent controls; destroy them, but any battle damage your opponent takes is halved for the rest of this turn.', [
    detach(2), destroy(target('theirs')), destroy(pick('spelltraps', 'theirs', { ...CARD, faceDown: true }, { target: true })), { do: 'lockSelf', kind: 'halfBattle', say: 'Battle damage your opponent takes this turn is halved' }], once(0))]),
  'Overlay Sentinel': some('If you control a face-up Xyz Monster', [effect('If you control a face-up Xyz Monster that has Xyz Material: You can banish this card from your Graveyard, then target 1 monster your opponent controls; it loses 500 ATK for each Xyz Material attached to a monster you control.', [
    move(inGrave, 'banished', cost), stats(target('theirs'), -500, 0, null, { perMaterials: true, say: '-500 ATK for each Xyz Material on your monsters' })], { from: [GY], ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, frame: 'xyz', hasMaterial: true } }] })]),
  'Evilswarm Coppelia': some('When this card leaves the field because', [effect("When this card leaves the field because of your opponent's card: You can target 1 face-up monster your opponent controls; take control of it until your next End Phase.", [
    move(target('theirs'), 'field', { control: true, position: 'keep', untilMyEnd: true })], { from: [GY, 'banished', 'hand', 'deck'], whenText: "when this card leaves the field because of your opponent's card" })]),
  'Electromagnetic Bagworm': some('FLIP: Target 1 Machine-Type', [effect('FLIP: Target 1 Machine monster your opponent controls; take control of it until your next End Phase.', [
    move(target('theirs', { race: 'Machine' }), 'field', { control: true, position: 'keep', untilMyEnd: true })], { trigger: 'flip', from: ['monsters', GY] })]),
  'Bujingi Swallow': some(['During your Main Phase 1', 'Other monsters cannot attack during'], [effect('During your Main Phase 1: You can send this card from your hand to the Graveyard, then target 1 "Bujin" monster you control; it can make a second attack during each Battle Phase this turn. Other monsters cannot attack this turn.', [
    move({ ...SELF, from: ['hand'] }, GY, cost), { do: 'attackTwice', pick: target('mine', { named: 'Bujin' }) }, { do: 'turnLock', kind: 'onlyAttacker', about: 'last', say: 'Only that monster can attack this turn' }], { from: ['hand'], timing: { turn: 'mine', phases: ['main1'] } })]),
  'Worm Hope': some('FLIP: When this card is flipped', [effect("FLIP: When this card is flipped face-up by an opponent's monster's attack: Draw 1 card.", [{ do: 'draw', n: 1 }], { trigger: 'attackedFaceDown', noResponse: true })]),
  'Duston Roller': some('Target 1 monster on the field; this turn', [spell('Target 1 monster on the field; this turn, it cannot be Tributed, or be used as a Fusion, Synchro, or Xyz Material.', [
    mark(target('either', { faceUp: undefined }), { noUseTurn: 'turn' }, "It can't be Tributed or used as a material this turn")])]),
  'Curse of the Circle': { effects: [spell('Target 1 monster your opponent controls; it cannot be Tributed, or used as a Synchro Material.', [
    mark(target('theirs', { faceUp: undefined }), { cannotTribute: true, noSynchroMaterial: true }, "It can't be Tributed or used as a Synchro Material")])] },
  'Meklord Astro Dragon Asterisk': some('When this card is Special Summoned', [effect("When this card is Special Summoned: You can target any number of other \"Meklord\" monsters you control; send them to the Graveyard, and this card's ATK becomes their combined original ATK.", [
    move(pick('monsters', 'mine', { ...UP, named: 'Meklord' }, { n: 4, upTo: true, target: true, notSelf: true }), GY), stats('self', 0, 0, null, { sumLast: true, ifDone: true, say: "This card's ATK becomes their combined original ATK" })], { trigger: 'summoned', how: 'special' })]),
  'Revival of the Immortals': some(['Target 1 "Earthbound Immortal"', 'But it cannot declare an attack'], [spell('Target 1 "Earthbound Immortal" monster in your Graveyard; Special Summon it, but it cannot declare an attack this turn, also your opponent takes no battle damage from attacks involving it.', [
    summon(pick(GY, 'mine', { ...M, named: 'Earthbound Immortal' }, { target: true }), null, { noAttackThisTurn: true, markOnSummon: { harmless: true } })])]),
  'Inzektor Giga-Cricket': some(['If this card is in your Graveyard', 'This effect of "Inzektor Giga-Cricket"'], [effect('If this card is in your Graveyard: You can banish 1 Insect monster from your Graveyard to target 1 face-up "Inzektor" monster you control; equip this card to that target.', [
    move(pick(GY, 'mine', { ...M, race: 'Insect' }, { notSelf: true }), 'banished', cost), { do: 'equipSelf', pick: target('mine', { named: 'Inzektor' }), fromZones: [GY] }], { from: [GY], ...MAIN, ...hard(0) })]),
};
