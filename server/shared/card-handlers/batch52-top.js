// The next most-viewed open cards: Levels, small Summons, and reactions to attacks.
// Each bullet of a "1 of these effects" card is its own effect.
import { SELF, pick, target, battled, move, summon, destroy, stats, all, effect, spell, once, hard, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const inGrave = { ...SELF, from: [GY] };
const level = (p, by, more = {}) => ({ do: 'level', pick: p, by, ...more });
const choose = (p) => ({ do: 'choose', pick: p });

export default {
  'Blackwing - Abrolhos the Megaquake': some('Once per turn, during your Main Phase 1', [effect("Once per turn, during your Main Phase 1: You can have this card lose exactly 1000 ATK, and if you do, return all cards in your opponent's Spell & Trap Zone to the hand.", [
    stats('self', -1000, 0), move(all('spelltraps', 'theirs', { kind: 'card', notAnyOf: [{ sub: 'Field' }] }), 'hand', { ifDone: true })], { ...once(), timing: { turn: 'mine', phases: ['main1'] } })]),
  'Dark Hunter': some(["This card's effect changes depending", '5 or more: You can send this card'], [effect('If there are 5 or more DARK monsters in your Graveyard: You can send this card to the Graveyard; destroy all face-down monsters your opponent controls.', [
    move(SELF, GY, cost), destroy(all('monsters', 'theirs', { ...M, faceDown: true }))], { ...MAIN, boardNeeds: [{ pile: GY, min: 5, filter: { ...M, attribute: 'DARK' } }] })]),
  'Next to be Lost': { effects: [spell('Select 1 face-up monster you control. Send 1 card from your Deck to the Graveyard with the same name.', [
    choose(pick('monsters', 'mine', UP)), move(pick('deck', 'mine', CARD, { nameOfLast: true }), GY)])] },
  'Dark Flattop': some('Once per turn: You can target 1 "Reactor"', [effect('Once per turn: You can target 1 "Reactor" monster or "Flying Fortress SKY FIRE" in your Graveyard; Special Summon that target, ignoring its Summoning conditions.', [
    summon(pick(GY, 'mine', { ...M, anyOf: [{ named: 'Reactor' }, { names: ['Flying Fortress SKY FIRE'] }] }, { target: true }))], { ...once(), ...MAIN })]),
  'Vylon Matter': { effects: [['Draw 1 card.', { do: 'draw', n: 1, ifDone: true }], ['Destroy 1 card your opponent controls.', destroy(pick(FIELD, 'theirs', CARD), { ifDone: true })]].map(([words, step]) => spell(
    `Select 3 Equip Spell Cards in your Graveyard. Return them to the Deck. ${words}`, [move(pick(GY, 'mine', { kind: 'spell', sub: 'Equip' }, { n: 3, target: true }), 'deck'), step], { boardNeeds: [{ pile: GY, min: 3, filter: { kind: 'spell', sub: 'Equip' } }] })) },
  'Gem-Elephant': some('During your Main Phase: You can return this face-up card', [effect('During your Main Phase: You can return this face-up card on the field to the hand.', [move(SELF, 'hand')], MAIN)]),
  Amarylease: some(['During your Main Phase: You can banish this card', 'You can only use the effect of "Amarylease"'], [effect('During your Main Phase: You can banish this card from your Graveyard; you can Normal Summon 1 monster this turn for 1 less Tribute.', [
    move(inGrave, 'banished', cost), { do: 'lockSelf', kind: 'lessTribute', say: 'You can Normal Summon 1 monster this turn for 1 less Tribute' }], { from: [GY], ...hard(), ...MAIN })]),
  Morphtransition: { effects: [spell('Activate only when a face-up "Morphtronic" monster you control is selected as an attack target. Negate the attack, and change the battle position of the selected monster.', [
    { do: 'negateAttack' }, { do: 'position', pick: { ...battled(UP), side: 'mine' }, to: 'other' }], { whenText: 'when a face-up "Morphtronic" monster you control is selected as an attack target' })] },
  'Heraldic Beast Twin-Headed Eagle': some(['You can banish this card from your Graveyard to target', 'You can only use the effect of'], [effect('You can banish this card from your Graveyard to target 1 face-up Xyz Monster you control with no Xyz Materials and 2 "Heraldic Beast" monsters in your Graveyard; attach those monsters to that Xyz Monster.', [
    move(inGrave, 'banished', cost), choose(target('mine', { frame: 'xyz', noMaterial: true })), { do: 'attach', attachToLast: true, pick: pick(GY, 'mine', { ...M, named: 'Heraldic Beast' }, { n: 2, target: true }) }],
  { from: [GY], ...hard(), ...MAIN, boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, frame: 'xyz', noMaterial: true } }, { pile: GY, min: 3, filter: { ...M, named: 'Heraldic Beast' } }] })]),
  'Hazy Pillar': some('Once per turn: You can target 1 face-up Xyz Monster', [effect('Once per turn: You can target 1 face-up Xyz Monster you control; attach 1 "Hazy Flame" monster from your hand or your side of the field to that Xyz Monster as an Xyz Material.', [
    choose(target('mine', { frame: 'xyz' })), { do: 'attach', attachToLast: true, pick: pick(['hand', 'monsters'], 'mine', { ...M, named: 'Hazy Flame' }, { notLast: true }) }], { from: ['spelltraps'], ...once(), ...MAIN })]),
  'Wind-Up Bat': { effects: [effect('You can target 1 "Wind-Up" monster in your Graveyard; change this face-up Attack Position card to face-up Defense Position, and add that target to your hand. This effect can only be used once while this card is face-up on the field.', [
    { do: 'position', pick: SELF, to: 'defense' }, move(pick(GY, 'mine', { ...M, named: 'Wind-Up' }, { target: true }), 'hand')], { whileUp: true, ...MAIN, ownNeeds: { faceUpAttack: true } })] },
  'Blizzard Thunderbird': some(['You can discard 1 card; Special Summon 2 WATER', 'You can only use this effect of'], [effect('You can discard 1 card; Special Summon 2 WATER Winged Beast monsters, 1 from your hand and 1 from your Graveyard, except "Blizzard Thunderbird", then return this card from the field to the hand.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }),
    ...['hand', GY].map((z) => summon(pick(z, 'mine', { ...M, attribute: 'WATER', race: 'Winged Beast', except: 'Blizzard Thunderbird' }))), move(SELF, 'hand', { ifDone: true })], { ...hard(), ...MAIN })]),
  'Saambell the Summoner': some(['During your Main Phase: You can Special Summon 1 monster', 'This effect can only be used once while'], [effect('During your Main Phase: You can Special Summon 1 monster from your hand with the same Level as this card. This effect can only be used once while this card is face-up on the field.', [
    choose(SELF), summon(pick('hand', 'mine', M, { sameLevelAsLast: true }))], { whileUp: true, ...MAIN })]),
  'Royal Knight of the Ice Barrier': { effects: [effect('When this card is Tribute Summoned: Special Summon 1 "Ice Coffin Token" (Aqua/WATER/Level 1/ATK 1000/DEF 0) in Attack Position to your opponent\'s side of the field. It cannot be Tributed for a Tribute Summon.', [
    { do: 'token', n: 1, side: 'theirs', token: { name: 'Ice Coffin Token', race: 'Aqua', attribute: 'WATER', level: 1, atk: 1000, def: 0 }, position: 'attack', noTributeSummon: true }], { trigger: 'summoned', how: 'tribute' })] },
  'Black-Winged Strafe': { effects: [spell('Send 1 "Blackwing" monster from your hand to the Graveyard to select 1 Defense Position monster your opponent controls. Send that monster to the Graveyard.', [
    move(pick('hand', 'mine', { ...M, named: 'Blackwing' }), GY, cost), move(pick('monsters', 'theirs', { ...M, defense: true }, { target: true }), GY)], { boardNeeds: [{ side: 'theirs', min: 1, filter: { ...M, defense: true } }] })] },
  'Trojan Gladiator Beast': { effects: [spell('Special Summon 1 "Gladiator Beast" monster from your hand to your opponent\'s side of the field. Then, draw 1 card.', [
    summon(pick('hand', 'mine', { ...M, named: 'Gladiator Beast' }), null, { toTheirs: true }), { do: 'draw', n: 1, ifDone: true }])] },
  'Galactic Charity': some(['If you control a "Galaxy" Xyz Monster', 'You can only activate 1 "Galactic Charity"'], [spell('If you control a "Galaxy" Xyz Monster: Discard 1 card; draw 2 cards, also any damage your opponent takes for the rest of this turn is halved.', [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), { do: 'draw', n: 2 }, { do: 'lockSelf', kind: 'halfDamage', say: 'Any damage your opponent takes this turn is halved' }],
  { ...hard(), boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, frame: 'xyz', named: 'Galaxy' } }] })]),
  'Level Retuner': { effects: [spell('Reduce the Level of 1 face-up monster you control by up to 2.', [level(pick('monsters', 'mine', { ...UP, levelMin: 2 }), -1, { choose: 2 })])] },
  'Star Changer': { effects: [[1, 'Increase', {}], [-1, 'Reduce', { levelMin: 2 }]].map(([by, word, f]) => spell(`Target 1 face-up monster on the field; ${word.toLowerCase()} that target's Level by 1.`, [level(target('either', { levelMin: 1, ...f }), by)])) },
  'Interdimensional Warp': { effects: [spell('Select a monster you control and a monster with an A-Counter your opponent controls. Switch control of those monsters.', [
    choose(pick('monsters', 'mine', M, { target: true })), { do: 'swapControl', withLast: true, pick: pick('monsters', 'theirs', { ...M, aCounter: true }, { target: true }), say: 'Switch control of it with your monster' }])] },
  'Infernity Force': { effects: [spell('Activate only when an "Infernity" monster is selected as an attack target while you have no cards in your hand. Destroy the attacking monster and Special Summon 1 "Infernity" monster from your Graveyard.', [
    destroy({ attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false }), summon(pick(GY, 'mine', { ...M, named: 'Infernity' }))],
  { whenText: 'when an "Infernity" monster you control is selected as an attack target', boardNeeds: [{ handMax: 0 }] })] },
  'Gladiator Beast Tygerius': some('When this card is Special Summoned by the effect of a "Gladiator Beast"', [effect('When this card is Special Summoned by the effect of a "Gladiator Beast" monster: You can discard 1 "Gladiator Beast" card to add 1 "Gladiator Beast" monster from your Deck to your hand.', [
    move(pick('hand', 'mine', { ...CARD, named: 'Gladiator Beast' }), GY, { cost: true, discard: true }), move(pick('deck', 'mine', { ...M, named: 'Gladiator Beast' }), 'hand')],
  { whenText: 'when this card is Special Summoned by the effect of a "Gladiator Beast" monster' })]),
  Beetron: some(['You can send 1 face-up Spell/Trap', 'You can only use this effect of "Beetron"'], [effect('You can send 1 face-up Spell/Trap you control to the GY, then target 1 Level 4 or lower Insect monster in your GY; Special Summon it in Defense Position.', [
    move(pick('spelltraps', 'mine', { ...CARD, faceUp: true }), GY, cost), summon(pick(GY, 'mine', { ...M, race: 'Insect', levelMax: 4 }, { target: true }), 'defense')], { ...hard(), ...MAIN })]),
  'Brotherhood of the Fire Fist - Snake': some('Once per turn, if a "Fire Formation" Spell/Trap', [effect('Once per turn, if a "Fire Formation" Spell/Trap Card(s) is sent to your Graveyard (except during the Damage Step): You can Set 1 "Fire Formation" Trap Card directly from your Deck.', [
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'trap', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Trap Card from your Deck' }], { ...once(1), whenText: 'when a "Fire Formation" Spell/Trap Card is sent to your Graveyard' })]),
  'Vylon Hept': { effects: [effect('Once per turn: You can target 1 "Vylon" Monster Card you control that is an Equip Card; Special Summon that target in face-up Defense Position. Banish it when it leaves the field.', [
    summon(pick('spelltraps', 'mine', { ...UP, named: 'Vylon' }, { target: true }), 'defense', { banishOnLeave: true })], { ...once(), ...MAIN })] },
};
