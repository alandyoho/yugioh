// The remaining cards, by what they share: a Special Summon with a restriction, the Arcana Force
// coin tosses, and the one-sentence effects the existing steps can carry out.
import { SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, some, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const cost = { cost: true };
const kills = { trigger: 'battleKill' };
const destroyedByBattle = { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' };
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });

// The Arcana Force monsters: the face that came up stays with the card (card.arcana).
const arcana = (heads, tails) => effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
  { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: `Heads: ${heads}` }, { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: `Tails: ${tails}` }], { trigger: 'summoned', how: 'any' });
// A Set card stopped while this card is face-up (or by set, in the Graveyard), and "that card" of the
// step before for this turn.
const SET = { kind: 'spelltrap', faceDown: true };
const stop = (p, set = { stoppedBy: 'self' }, say = "It can't be activated while this card is face-up") => ({ do: 'mark', pick: p, set, say });
const thatCard = (more = {}) => lock('thatCard', "It can't be activated this turn", { about: 'lastCards', ...more });
const heads = { ownNeeds: { arcana: 'heads' } };
const tails = { ownNeeds: { arcana: 'tails' } };
const foeNormal = 'when your opponent Normal Summons or Sets a monster';

export default {
  // ---- a coin toss that stays with the card ----
  'Arcana Force III - The Empress': some('When this card is Summoned: Toss', [arcana('each time your opponent Normal Summons or Sets a monster, you can Special Summon an "Arcana Force" monster from your hand', 'each time your opponent Normal Summons or Sets a monster, send a card from your hand to the Graveyard'),
    effect('Each time your opponent Normal Summons or Sets a monster, you can Special Summon 1 "Arcana Force" monster from your hand.', [summon(pick('hand', 'mine', { ...M, named: 'Arcana Force' }))], { whenText: foeNormal, ...heads }),
    effect('Each time your opponent Normal Summons or Sets a monster, send 1 card from your hand to the Graveyard.', [move(pick('hand', 'mine', CARD), GY)], { whenText: foeNormal, ...tails })]),
  'Arcana Force VII - The Chariot': some('When this card is Summoned: Toss', [
    effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
      { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: 'Heads: if this card destroys a monster by battle, you can Special Summon that monster to your field' },
      { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: 'Tails: your opponent gains control of this card' }, move(SELF, 'field', { give: true, coinWrong: true })], { trigger: 'summoned', how: 'any' }),
    effect("If this card destroys an opponent's monster by battle, you can Special Summon that monster to your side of the field.", [summon({ ...battled(), from: [GY] })], { ...kills, ...heads })]),
  // ---- Special Summons with a restriction ----
  'Wicked Rebirth': some(['Activate this card by paying 800', 'Its effects are negated, also', 'When this card leaves the field', 'When that monster is destroyed'], [spell('Activate this card by paying 800 LP, then target 1 Synchro Monster in your Graveyard; Special Summon it in Attack Position. Its effects are negated, also it cannot declare an attack this turn. When this card leaves the field, destroy that monster. When that monster is destroyed, destroy this card.', [
    lp('me', -800, cost), summon(pick(GY, 'mine', { ...M, frame: 'synchro' }, { target: true }), 'attack', { bond: true, negateSummoned: true, noAttackThisTurn: true })])]),
  'Ritual Foregone': { effects: [spell('Pay 1000 LP; Special Summon 1 Ritual Monster from your hand, but it cannot attack, also destroy it during the End Phase. You can only activate 1 "Ritual Foregone" per turn.', [
    lp('me', -1000, cost), summon(pick('hand', 'mine', { ...M, frame: 'ritual' }), null, { noAttack: true, endPhase: 'destroy' })], hard())] },
  'Aquamirror Illusion': { effects: [spell('Special Summon 1 "Gishki" Ritual Monster from your hand. It cannot attack, and is returned to the hand during the End Phase.', [
    summon(pick('hand', 'mine', { ...M, named: 'Gishki', frame: 'ritual' }), null, { noAttack: true, endPhase: 'hand' })])] },
  'Evolsaur Vulcano': some(['When this card is Special Summoned by the effect', 'It cannot declare an attack'], [effect('When this card is Special Summoned by the effect of an "Evoltile" monster: You can target 1 "Evolsaur" monster in your Graveyard; Special Summon that target. It cannot declare an attack.', [
    summon(pick(GY, 'mine', { ...M, named: 'Evolsaur' }, { target: true }), null, { neverAttacks: true })], { whenText: 'when this card is Special Summoned by the effect of an "Evoltile" monster' })]),
  'Radius, the Half-Moon Dragon': some(['If your opponent controls a face-up Xyz', "If you do, this card's Level becomes 8"], [effect("If your opponent controls a face-up Xyz Monster, you can Special Summon this card (from your hand). If you do, this card's Level becomes 8.", [
    summon(inHand, null, { levelOnSummon: 4 })], { from: ['hand'], boardNeeds: [{ side: 'theirs', min: 1, filter: { ...UP, frame: 'xyz' } }], ...MAIN })]),
  'Zenmailfunction': { effects: [spell('Target 1 "Wind-Up" monster in your Graveyard; Special Summon it in face-up Defense Position. Its effect(s) is negated, and it cannot be Tributed or used as a Synchro Material Monster.', [
    summon(pick(GY, 'mine', { ...M, named: 'Wind-Up' }, { target: true }), 'defense', { negateSummoned: true, markOnSummon: { cannotTribute: true }, noSynchroMaterial: true })])] },
  'Mustering of the Dark Scorpions': { effects: [spell('If you control a face-up "Don Zaloog": You can Special Summon any number of "Dark Scorpion" monsters from your hand, but only 1 copy of each.', [
    summon(pick('hand', 'mine', { ...M, named: 'Dark Scorpion' }, { n: 5, upTo: true, differentNames: true }))], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, names: ['Don Zaloog'] } }] })] },
  // ---- one effect, one sentence ----
  'Falchion Beta': some('Send 1 LIGHT Machine-Type monster', [effect('Send 1 LIGHT Machine-Type monster with 1200 or less ATK from your Deck to your Graveyard.', [
    move(pick('deck', 'mine', { ...M, attribute: 'LIGHT', race: 'Machine', atkMax: 1200 }), GY)], { ...kills, choice: "If this card destroys an opponent's monster by battle: Activate 1 of these effects." })]),
  'Gimmick Puppet Egg Head': some(["This card's Level becomes 8", 'You can discard 1 "Gimmick Puppet"', 'Inflict 800 damage'], [
    effect('Discard 1 "Gimmick Puppet" monster: Inflict 800 damage to your opponent.', [move(pick('hand', 'mine', { ...M, named: 'Gimmick Puppet' }), GY, { cost: true, discard: true }), lp('opponent', -800)], { ...hard(), choice: 'You can discard 1 "Gimmick Puppet" monster, then activate 1 of these effects;' }),
    effect("Discard 1 \"Gimmick Puppet\" monster: This card's Level becomes 8 until the End Phase.", [move(pick('hand', 'mine', { ...M, named: 'Gimmick Puppet' }), GY, { cost: true, discard: true }), { do: 'level', pick: SELF, set: 8, untilEndPhase: true }], { ...hard(), choice: 'You can discard 1 "Gimmick Puppet" monster, then activate 1 of these effects;' })]),
  'Elemental HERO Poison Rose': some('Each time this card inflicts Battle Damage', [effect('Each time this card inflicts Battle Damage to your opponent: It gains 200 ATK and loses 200 DEF.', [stats('self', 200, -200)], { trigger: 'battleDamage', noResponse: true })]),
  'Nitro Unit': some('When the equipped monster is destroyed by battle', [effect('When the equipped monster is destroyed by battle and sent to the Graveyard, inflict damage to your opponent equal to the ATK of the equipped monster.', [
    { do: 'choose', pick: { ...battled(), from: [GY] } }, lp('opponent', 0, { equalTo: 'atk', sign: -1 })], { from: [GY], whenText: 'when the equipped monster is destroyed by battle and sent to the Graveyard' })]),
  'Factory of 100 Machines': { effects: [spell('Remove from play all "Morphtronic" monsters from your Graveyard. Target face-up Machine-Type monster you control gains 200 ATK for each card removed, until the End Phase.', [
    move(all(GY, 'mine', { ...M, named: 'Morphtronic' }), 'banished'), stats(target('mine', { race: 'Machine' }), 200, 0, 'turn', { perMoved: true })])] },
  'Space Gift': { effects: [spell('Draw 1 card for each different "Neo-Spacian" name on the monsters you control.', [
    { do: 'draw', n: 1, per: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, named: 'Neo-Spacian' }, distinct: true, text: '"Neo-Spacian" monster you control with a different name' } }])] },
  'Foolish Return': { effects: [spell("Select 1 card in your opponent's Graveyard. Return it to the Deck.", [move(pick(GY, 'theirs', CARD, { target: true }), 'deck')])] },
  'Battle Tuned': { effects: [spell("Remove from play 1 Tuner monster from your Graveyard. Target face-up monster you control gains ATK equal to the removed monster's ATK.", [
    move(pick(GY, 'mine', { ...M, frame: 'tuner' }), 'banished'), stats(target('mine'), 0, 0, null, { equal: { of: 'last', stats: ['atk'], from: ['atk'] } })])] },
  'Judgment of Thunder': { effects: [spell('Activate only when you Summon a Thunder-Type monster(s). Destroy 1 card your opponent controls.', [destroy(pick(FIELD, 'theirs', CARD))], { whenText: 'when you Summon a Thunder-Type monster' })] },
  'Ignition Beast Volcannon': some('When this card is Fusion Summoned', [effect('When this card is Fusion Summoned: You can target 1 monster your opponent controls; destroy that target, also destroy this card, then if both monsters were destroyed, inflict damage to your opponent equal to the ATK of the monster in the Graveyard that was targeted by this effect.', [
    destroy(SELF), destroy(target('theirs', { faceUp: undefined }), { ifDone: true }), lp('opponent', 0, { equalTo: 'atk', sign: -1, ifDone: true, needsPick: true })], { trigger: 'summoned', how: 'fusion' })]),
  'Mecha Phantom Beast Warbluran': some('If this card is sent to the Graveyard for the Synchro', [effect('If this card is sent to the Graveyard for the Synchro Summon of a Machine-Type monster: Special Summon 1 "Mecha Phantom Beast Token" (Machine-Type/WIND/Level 3/ATK 0/DEF 0), also, for the rest of this turn, you cannot Special Summon any other monsters, except WIND monsters.', [
    { do: 'token', n: 1, side: 'mine', token: { name: 'Mecha Phantom Beast Token', race: 'Machine', attribute: 'WIND', level: 3, atk: 0, def: 0 }, position: null },
    lock('noSpecialSummon', "You can't Special Summon other monsters this turn, except WIND monsters", { extra: { except: { attribute: 'WIND' } } })], { from: [GY], whenText: 'if this card is sent to the Graveyard for the Synchro Summon of a Machine-Type monster' })]),
  'Brotherhood of the Fire Fist - Boar': some('Once per turn, when a "Fire Fist" monster', [effect('Once per turn, when a "Fire Fist" monster is Special Summoned from your Extra Deck: You can Set 1 "Fire Formation" Spell Card directly from your Deck.', [
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spell', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Spell from your Deck' }], { ...once(5), whenText: 'when you Special Summon a "Fire Fist" monster from the Extra Deck' })]),
  'D - Time': { effects: [spell('When a face-up "Elemental HERO" monster you control leaves the field: Add 1 "Destiny HERO" monster from your Deck to your hand whose Level is less than or equal to that "Elemental HERO" monster\'s original Level.', [
    move(pick('deck', 'mine', { ...M, named: 'Destiny HERO' }, { levelUpToBattled: true }), 'hand')], { whenText: 'when a face-up "Elemental HERO" monster you control leaves the field' })] },
  'Masked Ninja Ebisu': some('Once per turn, if you control a face-up "Ninja"', [effect('Once per turn, if you control a face-up "Ninja" monster other than "Masked Ninja Ebisu": Return a number of your opponent\'s Spell/Trap Cards to the hand, equal to the number of "Ninja" monsters you control, also every face-up "Goe Goe the Gallant Ninja" you control can attack your opponent directly this turn.', [
    move(pick('spelltraps', 'theirs', { kind: 'spelltrap' }, { countOf: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, named: 'Ninja' }, text: '"Ninja" monsters you control' } }), 'hand'),
    { do: 'attackDirect', pick: all('monsters', 'mine', { ...UP, names: ['Goe Goe the Gallant Ninja'] }) }], { ...once(), ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ninja', except: 'Masked Ninja Ebisu' } }] })]),
  // ---- "that card cannot be activated" (lockdown.js lockedOut, the 'thatCard' turn lock) ----
  'Cursed Fig': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard: Target 2 Set Spell/Trap Cards on the field; while this card is in the Graveyard, those Set cards cannot be activated.', [
    stop(pick('spelltraps', 'either', SET, { n: 2, target: true }), { stoppedByGrave: 'self' }, "Those Set cards can't be activated while this card is in the Graveyard")], destroyedByBattle)]),
  'Fire Formation - Gyokkou': some(['Activate this card by targeting 1 Set', 'Your opponent cannot activate the targeted', 'While this card is face-up on the field, that Set'], [spell('Activate this card by targeting 1 Set Spell/Trap Card your opponent controls. While this card is face-up on the field, that Set card cannot be activated.', [
    stop(pick('spelltraps', 'theirs', SET, { target: true }))])]),
  'Sergeant Electro': some('Once per turn: You can target 1 Set card', [effect("Once per turn: You can target 1 Set card in your opponent's Spell & Trap Zone; while this card is face-up on the field, its target(s) cannot be activated.", [
    stop(pick('spelltraps', 'theirs', SET, { target: true }))], { ...once(), ...MAIN })]),
  'Soul of Silvermountain': some('Once per turn: You can detach 1', [effect("Once per turn: You can detach 1 Xyz Material from this card to target 1 Set card in your opponent's Spell & Trap Card Zone; it cannot be activated while this card is face-up on the field.", [
    detach(), stop(pick('spelltraps', 'theirs', SET, { target: true }))], { ...once(), ...MAIN })]),
  'Xing Zhen Hu Replica': { effects: [spell('Select 1 Set Spell/Trap Card on the field. It cannot be activated.', [stop(pick('spelltraps', 'either', SET, { notSelf: true }))], { noResponse: true })] },
  'Gorgonic Golem': some(['If this card is destroyed by battle', 'You can banish this card from your Graveyard', 'Your opponent cannot activate the targeted'], [
    effect('If this card is destroyed by battle and sent to the Graveyard: The ATK of the monster that destroyed it becomes 0.', [stats(battled({ kind: 'monster', faceUp: true }), 0, 0, null, { set: { atk: 0 } })], { from: [GY], trigger: 'graveyard', fromField: true, cause: 'battle' }),
    effect("You can banish this card from your Graveyard, then target 1 Set Spell/Trap Card your opponent controls; that target cannot be activated this turn. Your opponent cannot activate the targeted card in response to this effect's activation.", [
    move({ ...SELF, from: [GY] }, 'banished', cost), { do: 'choose', pick: pick('spelltraps', 'theirs', SET, { target: true }) }, thatCard({ theirs: true })], { from: [GY], ...MAIN })]),
  'Ancient Gear Drill': { effects: [spell('If you control an "Ancient Gear" monster: Discard 1 card; Set 1 Spell Card directly from your Deck. This turn, that Spell Card cannot be activated.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spell' }), say: 'Set 1 Spell Card from your Deck' }, thatCard()], { boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, named: 'Ancient Gear' } }] })] },
  'Fairy of the Spring': { effects: [spell('Target 1 Equip Spell Card in your Graveyard; add that target to your hand. That Equip Spell Card cannot be activated this turn.', [
    move(pick(GY, 'mine', { kind: 'spell', sub: 'Equip' }, { target: true }), 'hand'), thatCard()])] },
  'Secret Sect Druid Wid': some(['If this card is sent from the field', 'That Set card cannot be activated'], [effect('If this card is sent from the field to the Graveyard: You can target 1 Continuous Spell Card in your Graveyard; Set that target. That Set card cannot be activated this turn.', [
    move(pick(GY, 'mine', { kind: 'spell', sub: 'Continuous' }, { target: true }), 'spelltraps'), thatCard()], { ...hard(), from: [GY], trigger: 'graveyard', fromField: true })]),
  'Block Golem': { effects: [effect('If all the monsters in your Graveyard are EARTH: You can Tribute this card to target 2 Level 4 or lower Rock-Type monsters in your Graveyard, except "Block Golem"; Special Summon those targets, but their effects that activate on the field cannot be activated this turn.', [
    move(SELF, GY, { cost: true, tribute: true }), summon(pick(GY, 'mine', { ...M, race: 'Rock', levelMax: 4, except: 'Block Golem' }, { n: 2, target: true })), thatCard({ extra: { onField: true } })], { ...MAIN, boardNeeds: [{ pile: GY, side: 'mine', none: true, filter: { ...M, notAttribute: 'EARTH' } }] })] },
  // ---- an effect with one more restriction on its target ----
  'Heroic Chance': { effects: [spell('Target 1 face-up "Heroic" monster you control; this turn, double its ATK, but it cannot attack your opponent directly. You can only activate 1 "Heroic Chance" per turn.', [
    stats(target('mine', { named: 'Heroic' }), 0, 0, 'turn', { set: { atk: 'double' } }), { do: 'noAttackTurn', direct: true, pick: target('mine', { named: 'Heroic' }), sameTarget: true }], hard())] },
  'Hero Heart': { effects: [spell("Target 1 face-up \"Elemental HERO\" monster you control; halve its ATK until the end of this turn, but it can attack twice during this turn's Battle Phase.", [
    stats(target('mine', { named: 'Elemental HERO' }), 0, 0, 'turn', { set: { atk: 'half' } }), { do: 'attackTwice', pick: target('mine', { named: 'Elemental HERO' }), sameTarget: true }])] },
  'Shadow Delver': some(['Once per turn, you can select 1 face-up Level 4', 'It can attack your opponent directly'], [effect('Once per turn, you can select 1 face-up Level 4 or lower DARK monster you control. It can attack your opponent directly this turn.', [
    { do: 'attackDirect', pick: pick('monsters', 'mine', { ...UP, attribute: 'DARK', levelMax: 4 }, { target: true }) }], { ...once(), ...MAIN })]),
  'Ape Magician': some(['Once per turn, if this card is in face-up', 'It cannot change its battle position this turn'], [effect('Once per turn, if this card is in face-up Attack Position: You can send 1 monster from your hand to the Graveyard to target 1 face-up Defense Position monster your opponent controls; take control of it until the End Phase. It cannot change its battle position this turn.', [
    move(pick('hand', 'mine', M), GY, cost), { do: 'mark', pick: target('theirs', { defensePosition: true }), set: { noPositionTurn: 'turn' }, say: "It can't change its battle position this turn" },
    move(target('theirs', { defensePosition: true }), 'field', { control: true, position: 'keep', untilEndPhase: true, sameTarget: true })], { ...once(), ...MAIN, ownNeeds: { faceUpAttack: true } })]),
  'Stonehenge Methods': { effects: [spell('When a face-up "Chronomaly" monster(s) you control is destroyed by battle or by a card effect and sent to the Graveyard: Special Summon 1 Level 4 or lower "Chronomaly" monster from your Deck in face-up Defense Position. It cannot change its battle position.', [
    summon(pick('deck', 'mine', { ...M, named: 'Chronomaly', levelMax: 4 }), 'defense', { markOnSummon: { noPosition: true } })], { trigger: 'otherDestroyed', watched: { side: 'mine', filter: { ...UP, named: 'Chronomaly' } } })] },
  'Dododo Buster': some(['If only your opponent controls a monster', 'If Summoned this way, its Level'], [effect('If only your opponent controls a monster, you can Special Summon this card (from your hand). If Summoned this way, its Level becomes 4.', [
    summon(inHand, null, { levelOnSummon: -2 })], { from: ['hand'], ...MAIN, boardNeeds: [{ side: 'theirs', min: 1, filter: M }, { side: 'mine', none: true, filter: M }] })]),
  'Limit Impulse': { effects: [spell('Send 2 cards from your hand to the GY; Special Summon 2 "Soul Tokens" (Fiend/DARK/Level 1/ATK 0/DEF 0). They cannot be Tributed except for a Tribute Summon.', [
    move(pick('hand', 'mine', CARD, { n: 2 }), GY, cost), { do: 'token', n: 2, side: 'mine', token: { name: 'Soul Token', race: 'Fiend', attribute: 'DARK', level: 1, atk: 0, def: 0, desc: 'This card cannot be Tributed, except for a Tribute Summon.' }, position: null }])] },
  'Jinzo - Returner': some(['When this card is sent to the Graveyard', 'Destroy it during your End Phase'], [effect('When this card is sent to the Graveyard: You can Special Summon 1 "Jinzo" from your Graveyard. Destroy it during your End Phase.', [
    summon(pick(GY, 'mine', { ...M, names: ['Jinzo'] }), null, { endPhase: 'destroy', endPhaseTurn: 'yours' })], { from: [GY], trigger: 'graveyard' })]),
};
