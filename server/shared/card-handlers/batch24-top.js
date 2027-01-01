// The next hundred most-viewed cards (January 2027). Their lasting halves are in
// shared/hundred-rules.js.
import { some, SELF, pick, target, all, battled, move, summon, destroy, stats, lp, detach, effect, spell, once, hard } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const FIELD = ['monsters', 'spelltraps'];
const ST = { from: ['spelltraps'] };
const inGY = (filter, more) => pick('graveyard', 'mine', { ...M, ...filter }, { target: true, ...more });
const MINE_GY = { ...SELF, from: ['graveyard'] };
const discard = (filter = CARD, more = {}) => move(pick('hand', 'mine', filter, more), 'graveyard', { cost: true, discard: true });
const choose = (p, more = {}) => ({ do: 'choose', pick: p, ...more });
const draw = (n) => ({ do: 'draw', n });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });
const position = (p, to) => ({ do: 'position', pick: p, to });
const token = (name, race, attribute, level, atk, def, more = {}) => ({ do: 'token', n: 1, side: 'mine', token: { name, race, attribute, level, atk, def }, position: null, ...more });
const need = (filter, min = 1, more = {}) => ({ side: 'mine', min, filter, ...more });
const main = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const untilEnd = { control: true, position: 'keep', untilEndPhase: true };
const dead = (whenText, more = {}) => ({ from: ['graveyard'], whenText, ...more });
const coin = { do: 'coin', times: 1, atLeast: 1, wrong: true };
// The Arcana Force monsters: the face that came up stays with the card (card.arcana).
const arcana = (heads, tails) => effect('When this card is Summoned: Toss a coin and apply the result while it is face-up on the field.', [coin,
  { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: `Heads: ${heads}` }, { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: `Tails: ${tails}` }], { trigger: 'summoned', how: 'any' });

export default {
  // ---- Xyz Monsters ----
  'Number 6: Chronomaly Atlandis': some('Once per turn: You can detach 1 Xyz Material from this card, then send', [effect("Once per turn: You can detach 1 Xyz Material from this card, then send the monster equipped by this effect to the Graveyard; halve your opponent's Life Points.", [
    detach(), move(pick('spelltraps', 'mine', { ...CARD, markedAs: 'equipMonster', equippedToSelf: true }), 'graveyard', { cost: true, say: 'Send the monster equipped to this card to the graveyard' }), lp('opponent', 'half')], { ...once(1), ownNeeds: { equipHeld: true } })]),
  'Tri-Edge Levia': some("Once per turn, during either player's turn: You can detach", [effect("Once per turn, during either player's turn: You can detach 1 Xyz Material from this card, then target 1 face-up monster on the field; it loses 800 ATK, also its effects are negated, until the end of this turn.", [
    detach(), stats(target('either'), -800, 0, 'turn'), { do: 'negate', pick: target('either'), sameTarget: true, untilEndOfTurn: true }], once())]),
  'Giant Soldier of Steel': some("Once per turn, during either player's turn: You can detach", [effect("Once per turn, during either player's turn: You can detach 1 Xyz Material from this card; it gains 1000 DEF until the end of this turn, and if it does, you take no effect damage from your opponent's card effects this turn.", [
    detach(), stats('self', 0, 1000, 'turn'), lock('noEffectDamage', 'You take no effect damage this turn')], once())]),
  'Lavalval Ignis': { effects: [effect('If this card attacks or is attacked, during the Damage Step: You can detach 1 Xyz Material from this card once per battle; this card gains 500 ATK until the end of this turn.', [
    detach(), stats('self', 500, 0, 'turn')], { trigger: 'damageStep', dsWhen: 'before', dsRole: 'any', dsFoe: {}, dsSelf: {} })] },
  'Zubaba General': some('Once per turn: You can detach 1 Xyz Material from this card; equip', [effect('Once per turn: You can detach 1 Xyz Material from this card; equip 1 Warrior-Type monster from your hand to this card.', [
    detach(), { do: 'equipTo', pick: pick('hand', 'mine', { ...M, race: 'Warrior' }) }], once())]),
  'Hierophant of Prophecy': { effects: [effect('Once per turn: You can detach 1 Xyz Material from this card; destroy Spell/Trap Card(s) your opponent controls, up to the number of "Spellbook" Spell Cards in your Graveyard.', [
    detach(), destroy(pick('spelltraps', 'theirs', CARD, { upTo: true, countOf: { zone: 'graveyard', filter: { kind: 'spell', named: 'Spellbook' }, text: '"Spellbook" Spell Cards in your graveyard' } }))], { ...once(), boardNeeds: [need({ kind: 'spell', named: 'Spellbook' }, 1, { pile: 'graveyard' })] })] },
  Kurivolt: some('You can target 1 Xyz Monster that has material', [effect('You can target 1 Xyz Monster that has material; detach 1 material from it, and if you do, Special Summon 1 "Kurivolt" from your Deck.', [
    { do: 'detach', n: 1, pick: target('either', { frame: 'xyz', hasMaterial: true }) }, summon(pick('deck', 'mine', { ...M, names: ['Kurivolt'] }), null, { ifDone: true })])]),

  // ---- monsters used from the field ----
  'Reshef the Dark Being': some('Once per turn, by discarding 1 Spell Card', [effect("Once per turn, by discarding 1 Spell Card from your hand, take control of 1 monster on your opponent's side of the field until the end of this turn.", [
    discard({ kind: 'spell' }), move(pick('monsters', 'theirs', M), 'field', untilEnd)], once())]),
  'Vampire Genesis': some('Once per turn: You can discard 1 Zombie-Type monster', [effect("Once per turn: You can discard 1 Zombie-Type monster to the Graveyard, then target 1 Zombie-Type monster in your Graveyard with a Level less than the discarded Zombie-Type monster's; Special Summon that target.", [
    discard({ ...M, race: 'Zombie' }), summon(inGY({ race: 'Zombie' }, { belowLast: true }))], once())]),
  'Psychic Snail': some(['You can pay 800 Life Points and select 1 other', 'That monster can attack twice', 'This card cannot attack the turn you activate'], [effect('You can pay 800 Life Points and select 1 other face-up Psychic-Type monster you control. That monster can attack twice this turn. This card cannot attack the turn you activate this effect.', [
    lp('me', -800, { cost: true }), { do: 'mark', pick: target('mine', { race: 'Psychic' }, { notSelf: true }), set: { twiceEachBattle: true }, say: 'Choose 1 other Psychic monster: it can attack twice each Battle Phase' }, { do: 'selfNoAttack' }], main)]),
  'Batteryman Industrial Strength': some('Once per turn, you can banish 1 Thunder-Type', [effect('Once per turn, you can banish 1 Thunder-Type monster from your Graveyard to destroy 1 monster and 1 Spell or Trap Card on the field.', [
    move(pick('graveyard', 'mine', { ...M, race: 'Thunder' }), 'banished', { cost: true }), destroy(pick('monsters', 'either', M)), destroy(pick('spelltraps', 'either', CARD))], once())]),
  'Volcanic Hammerer': some(['Once per turn, you can inflict damage', 'If you activate this effect, this card cannot attack'], [effect('Once per turn, you can inflict damage to your opponent equal to the number of "Volcanic" monsters in your Graveyard x 200. If you activate this effect, this card cannot attack during this turn.', [
    lp('opponent', -200, { per: { places: [{ zone: 'graveyard', side: 'mine' }], filter: { ...M, named: 'Volcanic' }, text: '"Volcanic" monster in your graveyard' } }), { do: 'selfNoAttack' }], once())]),
  'The Agent of Miracles - Jupiter': some(['The selected monster gains 800 ATK until the End Phase', 'Once per turn, you can banish 1 "The Agent" monster in your Graveyard to select', 'Once per turn, you can remove from play 1 "The Agent" monster in your Graveyard to select', 'While "The Sanctuary in the Sky" is face-up on the field, once per turn, you can discard'], [effect('Once per turn: You can banish 1 "The Agent" monster from your Graveyard, then target 1 face-up LIGHT Fairy monster you control; it gains 800 ATK until the End Phase.', [
    move(pick('graveyard', 'mine', { ...M, named: 'The Agent' }), 'banished', { cost: true }), stats(target('mine', { attribute: 'LIGHT', race: 'Fairy' }), 800, 0, 'turn')], once(0)), effect('While "The Sanctuary in the Sky" is face-up on the field, once per turn, you can discard 1 Fairy-Type monster to select 1 of your removed from play LIGHT Fairy-Type monster, and Special Summon it.', [
    discard({ ...M, race: 'Fairy' }), summon(pick('banished', 'mine', { ...M, race: 'Fairy', attribute: 'LIGHT' }, { target: true }))], { ...once(1), boardNeeds: [{ fieldHas: { ...CARD, faceUp: true, names: ['The Sanctuary in the Sky'] } }] })]),
  'Sky Scourge Norleras': some(['You can Special Summon this card ⟨hand⟩ by', 'You can pay 1000 LP; send all cards'], [effect('Special Summon this card (from your hand) by banishing 1 LIGHT Fairy-Type monster and 3 DARK Fiend-Type monsters from your Graveyard.', [
    move(pick('graveyard', 'mine', { ...M, attribute: 'LIGHT', race: 'Fairy' }), 'banished', { cost: true }), move(pick('graveyard', 'mine', { ...M, attribute: 'DARK', race: 'Fiend' }, { n: 3 }), 'banished', { cost: true }), summon({ ...SELF, from: ['hand'] })], { from: ['hand'] }), effect("You can pay 1000 LP; send all cards on the field and in both players' hands to the Graveyard, then you draw 1 card.", [
    lp('me', -1000, { cost: true }), move(all([...FIELD, 'hand'], 'either', CARD), 'graveyard'), draw(1)])]),
  'Evil Dragon Ananta': some(['You can Special Summon this card ⟨hand⟩ by removing from play all Reptile-Type', "This card's ATK and DEF are each equal"], [effect('Special Summon this card (from your hand) by banishing all Reptile-Type monsters from your side of the field and Graveyard. Its ATK and DEF are each equal to the number of monsters you banished x 600.', [
    move(all(['monsters', 'graveyard'], 'mine', { ...M, race: 'Reptile' }), 'banished', { cost: true }), summon({ ...SELF, from: ['hand'] }, null, { keepMoved: true }), stats('self', 600, 600, null, { perMoved: true })],
  { from: ['hand'], boardNeeds: [{ side: 'mine', min: 1, filter: { ...M, race: 'Reptile' }, places: ['monsters', 'graveyard'] }] })]),
  'Alien Telepath': some("Once per turn, you can remove 1 A-Counter from an opponent's monster", [effect("Once per turn, you can remove 1 A-Counter from an opponent's monster to destroy 1 Spell or Trap Card.", [
    { do: 'uncounter', n: 1, from: 'theirs', kind: 'A', cost: true }, destroy(pick('spelltraps', 'either', CARD))], once())]),
  'Cloudian - Turbulence': some('You can remove 1 Fog Counter from this card', [['your Deck', pick('deck', 'mine', { ...M, names: ['Cloudian - Smoke Ball'] })], ["either player's Graveyard", pick('graveyard', 'either', { ...M, names: ['Cloudian - Smoke Ball'] })]]
    .map(([where, p]) => effect(`You can remove 1 Fog Counter from this card to Special Summon 1 "Cloudian - Smoke Ball" from ${where}.`, [{ do: 'uncounter', n: 1, from: 'self', cost: true }, summon(p)], { choice: 'smoke' }))),
  'Morphtronic Remoten': { effects: [
    effect('Once per turn, while in Attack Position: You can target 1 "Morphtronic" monster in your Graveyard; banish that target and add 1 "Morphtronic" monster with the same Level as the target from your Deck to your hand.', [
      move(inGY({ named: 'Morphtronic' }), 'banished'), move(pick('deck', 'mine', { ...M, named: 'Morphtronic' }, { levelOfLast: true }), 'hand', { ifDone: true })], { ...once(0), turnNeeds: { selfAttack: true } }),
    effect('Once per turn, while in Defense Position: You can send 1 "Morphtronic" monster from your hand to the Graveyard and add 1 other "Morphtronic" monster with the same Level as that monster from your Graveyard to your hand.', [
      move(pick('hand', 'mine', { ...M, named: 'Morphtronic' }), 'graveyard'), move(pick('graveyard', 'mine', { ...M, named: 'Morphtronic' }, { levelOfLast: true, notLast: true }), 'hand', { ifDone: true })], { ...once(1), turnNeeds: { selfDefense: true } })] },
  'Archfiend General': some('You can discard this card to the Graveyard to add', [effect('You can discard this card to the Graveyard to add 1 "Pandemonium" from your Deck to your hand.', [
    move({ ...SELF, from: ['hand'] }, 'graveyard', { cost: true, discard: true }), move(pick('deck', 'mine', { ...CARD, names: ['Pandemonium'] }), 'hand')], { from: ['hand'] })]),
  'Avatar of The Pot': { effects: [effect('By sending 1 "Pot of Greed" from your hand to the Graveyard, draw 3 cards from your Deck.', [move(pick('hand', 'mine', { ...CARD, names: ['Pot of Greed'] }), 'graveyard', { cost: true }), draw(3)])] },
  'Twin Photon Lizard': { effects: [effect('You can Tribute this card; Special Summon, from your Graveyard, both of the Fusion Material Monsters used for the Fusion Summon of this card.', [
    move(SELF, 'graveyard', { cost: true, tribute: true }), { do: 'summonMaterials', kind: 'fusion' }])] },
  'Arcana Force XIV - Temperance': some(['When this card is Summoned: Toss a coin', 'The effect lasts while this card', 'Heads: Halve all Battle Damage you take', 'Tails: Halve all Battle Damage your opponent takes'], [arcana('halve all battle damage you take', 'halve all battle damage your opponent takes')]),
  'Arcana Force XVIII - The Moon': some('When this card is Summoned: Toss', [arcana('during your Standby Phase, you can Special Summon a Moon Token', 'during each of your End Phases, give your opponent a monster you control'),
    effect('During your Standby Phase, you can Special Summon 1 "Moon Token" (Fairy-Type/LIGHT/Level 1/ATK 0/DEF 0).', [token('Moon Token', 'Fairy', 'LIGHT', 1, 0, 0)], { trigger: 'phase', phase: 'standby', turn: 'mine', ownNeeds: { arcana: 'heads' } }),
    effect('During each of your End Phases, select 1 monster you control and give control of it to your opponent.', [move(pick('monsters', 'mine', M), 'field', { give: true })], { trigger: 'phase', phase: 'end', turn: 'mine', ownNeeds: { arcana: 'tails' } })]),
  'Arcana Force I - The Magician': some('When this card is Summoned: Toss', [arcana('when a Spell Card is activated, this card\'s ATK becomes double its original ATK until the End Phase', 'when a Spell Card is activated, your opponent gains 500 LP'),
    effect("When a Spell Card is activated, this card's ATK becomes double its original ATK until the End Phase of that turn.", [stats('self', 0, 0, 'turn', { set: { atk: 2200 } })], { whenText: 'when a Spell Card is activated', ownNeeds: { arcana: 'heads' } }),
    effect('When a Spell Card is activated, your opponent gains 500 Life Points.', [lp('opponent', 500)], { whenText: 'when a Spell Card is activated', ownNeeds: { arcana: 'tails' } })]),

  // ---- monsters: when something happens ----
  'Ghost Gardna': { effects: [
    effect('When a face-up monster you control is selected as an attack target, you can change the target to this card.', [{ do: 'redirectAttack', pick: SELF }], { trigger: 'attackDeclared', onYourMonster: true }),
    effect('When this card is destroyed and sent to the Graveyard, 1 face-up monster your opponent controls loses 1000 ATK, until the End Phase.', [stats(pick('monsters', 'theirs', UP), -1000, 0, 'turn')], dead('when this card is destroyed and sent to the Graveyard'))] },
  'Twin-Sword Marauder': some('Once per Battle Phase, if this card attacks a Defense Position monster', [effect('Once per Battle Phase, if this card attacks a Defense Position monster, it can make a second attack in a row.', [
    { do: 'attackTwice', pick: SELF }], { trigger: 'damageStep', dsWhen: 'end', dsRole: 'attacker', dsFoe: { defense: true }, dsSelf: {}, ...once() })]),
  'Grave Ohja': some('Each time a monster on your side of the field is Flip Summoned', [effect('Each time a monster on your side of the field is Flip Summoned, inflict 300 damage to your opponent.', [lp('opponent', -300)], { whenText: 'when you Flip Summon a monster' }),
    effect('When this card is Flip Summoned, inflict 300 damage to your opponent.', [lp('opponent', -300)], { trigger: 'summoned', how: 'flip' })]),
  'Alien Kid': some("Place 1 A-Counter on all monsters Special Summoned", [effect("Place 1 A-Counter on all monsters Special Summoned to your opponent's side of the field.", [
    { do: 'counter', n: 1, kind: 'A', pick: all('monsters', 'theirs', { ...UP, gained: true }) }], { whenText: "when monsters are Special Summoned to your opponent's side of the field" })]),
  'Roc from the Valley of Haze': { effects: [effect('When this card is sent directly from your hand to the Graveyard, add this card to the Deck and shuffle it.', [move(MINE_GY, 'deck')], dead('when this card is sent from your hand to the Graveyard'))] },
  'Karakuri Watchdog mdl 313 "Saizan"': some('When you take Battle Damage from a battle involving this card', [effect('When you take Battle Damage from a battle involving this card, all face-up "Karakuri" monsters you control gain 800 ATK and DEF until the End Phase.', [
    stats(all('monsters', 'mine', { ...UP, named: 'Karakuri' }), 800, 800, 'turn')], { trigger: 'tookDamage', battle: true, involving: true })]),
  'Mystic Swordsman LV6': some('At the start of the Damage Step, if this card attacks a face-down', [['Destroy that monster.', destroy(battled({}))], ["Destroy that monster and place it on top of your opponent's Deck.", move(battled({}), 'deck', { top: true })]]
    .map(([words, step]) => effect(`At the start of the Damage Step, if this card attacked a face-down Defense Position monster: ${words}`, [step], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'attacker', dsFoe: { faceDown: true, defense: true }, dsSelf: {}, choice: 'swordsman' }))),
  'Brotherhood of the Fire Fist - Spirit': some('When this card is Normal Summoned: You can target 1 Level 3 FIRE', [effect('When this card is Normal Summoned: You can target 1 Level 3 FIRE monster with 200 or less DEF in your GY; Special Summon that target in Defense Position, and if you do, monsters you control cannot attack for the rest of this turn, except Beast-Warrior monsters.', [
    summon(inGY({ level: 3, attribute: 'FIRE', defMax: 200 }), 'defense'), { do: 'noAttackTurn', pick: all('monsters', 'mine', { ...M, notRace: 'Beast-Warrior' }), ifDone: true }], { trigger: 'summoned', how: 'normal', ...hard() })]),
  'Attack Gainer': { effects: [effect("If this card is sent to the Graveyard as a Synchro Material Monster, select 1 face-up monster your opponent controls. It loses 1000 ATK until the End Phase.", [
    stats(pick('monsters', 'theirs', UP), -1000, 0, 'turn')], dead('if this card is sent to the Graveyard as a Synchro Material'))] },
  'Gladiator Beast Nerokius': some('At the end of the Battle Phase, if this card attacked or was attacked', [effect('At the end of the Battle Phase, if this card attacked or was attacked: You can shuffle it into the Extra Deck; Special Summon 2 "Gladiator Beast" monsters from your Deck.', [
    move(SELF, 'deck', { cost: true }), summon(pick('deck', 'mine', { ...M, named: 'Gladiator Beast' }, { n: 2 }))], { trigger: 'phase', phase: 'battleEnd', battledThisTurn: true })]),
  'Majestic Mech - Ohka': some('If you do, during the End Phase', [effect('If this card was Normal Summoned without Tributing, during the End Phase: Send it to the Graveyard.', [move(SELF, 'graveyard')], { trigger: 'phase', phase: 'end', ownNeeds: { noTributesNow: true } })]),
  'Great Phantom Thief': { effects: [effect("If this card inflicts battle damage to your opponent: Declare 1 card name; look at your opponent's hand, and if you do, discard all cards with that name in their hand.", [{ do: 'declareName', where: 'theirHand', otherwise: 'nothing' }], { trigger: 'battleDamage' })] },
  'Destiny HERO - Dread Servant': some('If this card is Normal Summoned: Place 1 Clock Counter', [effect('If this card is Normal Summoned: Place 1 Clock Counter on each "Clock Tower Prison".', [
    { do: 'counter', n: 1, pick: all('spelltraps', 'either', { ...CARD, faceUp: true, names: ['Clock Tower Prison'] }) }], { trigger: 'summoned', how: 'normal' })]),
  'Inzektor Giga-Mantis': some(['If this card is sent to the Graveyard while equipped', 'This effect of "Inzektor Giga-Mantis" can only be used once per turn'], [effect('If this card is sent to the Graveyard while equipped to a monster: You can target 1 "Inzektor" monster in your Graveyard except "Inzektor Giga-Mantis"; Special Summon that target. This effect can only be used once per turn.', [
    summon(inGY({ named: 'Inzektor', notNames: ['Inzektor Giga-Mantis'] }))], dead('if this card is sent to the Graveyard while equipped to a monster', hard(1)))]),
  'Second Goblin': some('While equipped to a monster by this card', [effect("While equipped to a monster by this card's effect, you can change the equipped monster's battle position once per turn.", [
    position({ equipped: true, from: ['monsters'], side: 'either', filter: UP, n: 1, all: false, upTo: false }, 'other')], { ...ST, ownNeeds: { equipped: true }, ...once(2) })]),
  'Freezing Beast': some('While equipped to a monster by this card', [effect('Each time the equipped monster inflicts Battle Damage to your opponent, destroy 1 face-down Spell or Trap Card on the field.', [destroy(pick('spelltraps', 'either', { ...CARD, faceDown: true }))], { ...ST, whenText: 'when the equipped monster inflicts battle damage to your opponent' })]),
  'Burning Beast': some('While equipped to a monster by this card', [effect('Each time the equipped monster inflicts Battle Damage to your opponent, destroy 1 face-up Spell or Trap Card on the field.', [destroy(pick('spelltraps', 'either', { ...CARD, faceUp: true }, { notSelf: true }))], { ...ST, whenText: 'when the equipped monster inflicts battle damage to your opponent' })]),
  Ambulanceroid: { effects: [effect('When a "roid" monster is added from your Graveyard to your hand, you can Special Summon that monster.', [summon(pick('hand', 'mine', { ...M, gained: true }))], { whenText: 'when a "roid" monster is added from your Graveyard to your hand' })] },

  // ---- Spells ----
  'Number 87: Queen of the Night': some('Target 1 Set Spell/Trap Card your opponent controls', [effect("Once per turn, during either player's turn: You can detach 1 Xyz Material from this card, then target 1 Set Spell/Trap Card your opponent controls; while this card is face-up on the field, that Set card cannot be activated.", [
    detach(), { do: 'mark', pick: pick('spelltraps', 'theirs', { ...CARD, faceDown: true }, { target: true }), set: { queenBy: 'self' }, say: "Target 1 Set Spell/Trap Card: it can't be activated while this card is face-up" }], { limit: { per: 'turn', shared: 'choice', index: 2 } })]),
  'Harpie Lady Phoenix Formation': some('If you control 3 or more "Harpie Lady"', [spell('If you control 3 or more "Harpie Lady" and/or "Harpie Lady Sisters": Destroy as many monsters your opponent controls as possible, up to the number of them you control, then inflict damage equal to the highest original ATK among those destroyed.', [
    destroy(pick('monsters', 'theirs', M, { target: true, countOf: { filter: { ...M, names: ['Harpie Lady', 'Harpie Lady Sisters'] }, text: '"Harpie Lady" and "Harpie Lady Sisters"' } })), lp('opponent', 0, { highestOfLast: -1, ifDone: true, say: 'Inflict damage equal to the highest original ATK among the destroyed monsters' })],
  { boardNeeds: [need({ ...UP, names: ['Harpie Lady', 'Harpie Lady Sisters'] }, 3)] })]),
  'Jade Insect Whistle': { effects: [spell('Your opponent selects 1 Insect-Type Monster from their Deck. After shuffling the Deck, place the card on top of the Deck.', [
    { do: 'theirStep', step: move(pick('deck', 'mine', { ...M, race: 'Insect' }), 'deck', { top: true }), say: 'Your opponent puts 1 Insect monster from their Deck on top of it' }])] },
  'Gishki Aquamirror': some('You can shuffle this card from the Graveyard into the Deck', [effect('You can shuffle this card from the Graveyard into the Deck to target 1 "Gishki" Ritual Monster in your Graveyard; return that target to the hand.', [
    move(MINE_GY, 'deck', { cost: true }), move(inGY({ named: 'Gishki', frame: 'ritual' }), 'hand')], { from: ['graveyard'] })]),
  'Double Attack': { effects: [spell('Discard 1 Monster Card from your hand to the Graveyard. Select 1 monster on your side of the field with a lower Level than the discarded monster. The selected monster can attack twice this turn.', [
    discard(M), { do: 'attackTwice', pick: target('mine', {}, { belowLast: true }) }])] },
  'Bonding - H2O': { effects: [spell('Tribute 2 "Hydrogeddon" and 1 "Oxygeddon"; Special Summon 1 "Water Dragon" from your hand, Deck, or GY.', [
    move(pick('monsters', 'mine', { ...M, names: ['Hydrogeddon'] }, { n: 2 }), 'graveyard', { cost: true, tribute: true }), move(pick('monsters', 'mine', { ...M, names: ['Oxygeddon'] }), 'graveyard', { cost: true, tribute: true }),
    summon(pick(['hand', 'deck', 'graveyard'], 'mine', { ...M, names: ['Water Dragon'] }))], { boardNeeds: [need({ ...UP, names: ['Hydrogeddon'] }, 2), need({ ...UP, names: ['Oxygeddon'] })] })] },
  Misfortune: { effects: [spell("Select 1 face-up monster your opponent controls. Inflict damage to your opponent equal to half that monster's original ATK. Your monsters cannot attack this turn.", [
    choose(target('theirs')), lp('opponent', 0, { equalTo: 'atk', original: true, half: true, sign: -1, needsPick: true }), lock('noAttack', "Your monsters can't attack this turn")])] },
  'Dimension Distortion': { effects: [spell('You can only activate this card if there are no cards in your Graveyard. Select 1 removed from play monster and Special Summon it on your side of the field.', [
    summon(pick('banished', 'either', M, { target: true }))], { boardNeeds: [{ side: 'mine', none: true, pile: 'graveyard', filter: CARD }] })] },
  'Makiu, the Magical Mist': some('Target 1 "Summoned Skull"', [spell('Target 1 "Summoned Skull", or 1 Thunder monster, in your Monster Zone; destroy all monsters your opponent controls with DEF less than or equal to the ATK of that monster.', [
    choose(target('mine', { anyOf: [{ names: ['Summoned Skull'] }, { race: 'Thunder' }] })), destroy(all('monsters', 'theirs', UP, { defUpToLastAtk: true }))])]),
  'Earthbound Immortal Revival': { effects: [spell('Discard 1 card, then target 1 "Earthbound Immortal" monster and 1 Field Spell in your GY; add those targets to your hand.', [
    discard(CARD, { notSelf: true }), move(inGY({ named: 'Earthbound Immortal' }), 'hand'), move(pick('graveyard', 'mine', { kind: 'spell', sub: 'Field' }, { target: true }), 'hand')],
  { boardNeeds: [need({ ...M, named: 'Earthbound Immortal' }, 1, { pile: 'graveyard' }), need({ kind: 'spell', sub: 'Field' }, 1, { pile: 'graveyard' })] })] },
  'Bubble Shuffle': { effects: [spell('Target 1 face-up Attack Position "Elemental HERO Bubbleman" you control and 1 face-up Attack Position monster your opponent controls; change both those targets to Defense Position, then Tribute that "Elemental HERO Bubbleman", then Special Summon 1 "Elemental HERO" monster from your hand.', [
    position(target('theirs', { attackPosition: true }), 'defense'), position(target('mine', { attackPosition: true, names: ['Elemental HERO Bubbleman'] }), 'defense'),
    move(target('mine', { names: ['Elemental HERO Bubbleman'] }), 'graveyard', { tribute: true, sameTarget: true, say: 'Tribute that Elemental HERO Bubbleman' }), summon(pick('hand', 'mine', { ...M, named: 'Elemental HERO' }), null, { ifDone: true })],
  { boardNeeds: [need({ ...UP, attackPosition: true, names: ['Elemental HERO Bubbleman'] }), { side: 'theirs', min: 1, filter: { ...UP, attackPosition: true } }] })] },
  'Gift of the Martyr': { effects: [spell('Send 1 monster on your side of the field to the Graveyard. Select 1 monster on your side of the field. It gains ATK equal to the ATK of the sent monster until the end of this turn.', [
    move(pick('monsters', 'mine', M), 'graveyard', { cost: true }), stats(pick('monsters', 'mine', UP), 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: false, half: false, sign: 1, set: false } })], { boardNeeds: [need(M, 2)] })] },

  // ---- Traps ----
  'D. Tribe': { effects: [spell('All monsters on your side of the field are treated as Dragon-Type until the End Phase of this turn.', [
    { do: 'mark', pick: all('monsters', 'mine', UP), set: { dragonTurn: 'turn' }, say: 'Your monsters are Dragons until the End Phase' }])] },
  'Alien Brain': { effects: [spell("When a Reptile-Type monster you control is destroyed by battle with an opponent's attacking monster and sent to the Graveyard: Take control of the opponent's monster, and if you do, it becomes Reptile-Type.", [
    { do: 'mark', pick: battled(M), set: { kindNow: { race: 'Reptile' } }, say: 'It becomes a Reptile' }, move(battled(M), 'field', { control: true, position: 'keep' })],
  { whenText: 'when a Reptile monster you control is destroyed by battle and sent to the Graveyard', timing: { turn: 'opponent', phases: ['battle'] } })] },
  'No Entry!!': { effects: [spell('Change all Attack Position monsters to Defense Position.', [position(all('monsters', 'either', { ...M, attackPosition: true }), 'defense')])] },
  'Nightmare Archfiends': { effects: [spell('Tribute 1 monster; Special Summon 3 "Nightmare Archfiend Tokens" (Fiend-Type/DARK/Level 6/ATK 2000/DEF 2000) to your opponent\'s field in Attack Position. Each time 1 is destroyed, its controller takes 800 damage.', [
    move(pick('monsters', 'mine', M), 'graveyard', { cost: true, tribute: true }), token('Nightmare Archfiend Token', 'Fiend', 'DARK', 6, 2000, 2000, { n: 3, side: 'theirs', position: 'attack', destroyDamage: 800 })])] },
  'Huge Revolution': { effects: [spell("Send all cards in your opponent's hand to the Graveyard and destroy all cards your opponent controls on the field.", [move(all('hand', 'theirs', CARD), 'graveyard'), destroy(all(FIELD, 'theirs', CARD))],
    { ...main, boardNeeds: ['People Running About', 'Oppressed People', 'United Resistance'].map((n) => need({ ...UP, names: [n] })) })] },
  'Hallowed Life Barrier': { effects: [spell("Discard 1 card from your hand. This turn, any damage you take from your opponent's cards and effects becomes 0.", [discard(), lock('noDamage', "You take no damage from your opponent's cards and effects this turn")])] },
  "Tyrant's Throes": some('Activate by Tributing 2 Normal Monsters', [spell('Activate by Tributing 2 Normal Monsters (except Tokens).', [move(pick('monsters', 'mine', { ...M, frame: 'normal' }, { n: 2 }), 'graveyard', { cost: true, tribute: true })])]),
  'Call of the Earthbound': { effects: [spell("When an opponent's monster declares an attack: You choose the target of the attack.", [{ do: 'redirectAttack', pick: pick('monsters', 'mine', M) }], { trigger: 'attackDeclared' })] },
  'Beast Soul Swap': { effects: [spell('Target 1 Beast-Type monster you control; return it to the hand, and if you do, Special Summon 1 Beast-Type monster from your hand with the same Level as the monster that was returned to the hand.', [
    move(target('mine', { race: 'Beast' }), 'hand'), summon(pick('hand', 'mine', { ...M, race: 'Beast' }, { levelOfLast: true }), null, { ifDone: true })])] },
  'Destruction Ring': { effects: [spell("Destroy 1 face-up monster on your side of the field to inflict 1000 points of damage to both players' Life Points.", [destroy(pick('monsters', 'mine', UP)), lp('me', -1000, { ifDone: true }), lp('opponent', -1000, { ifDone: true })])] },
  'D.D. Trap Hole': { effects: [spell('When your opponent Sets exactly 1 monster (and no other cards): Target that Set monster and 1 monster you control; destroy those targets, and if you do, banish them.', [
    move(pick('monsters', 'theirs', { ...M, faceDown: true, gained: true }, { target: true }), 'banished', { destroy: true }), move(pick('monsters', 'mine', M, { target: true }), 'banished', { destroy: true })],
  { whenText: 'when your opponent Sets exactly 1 monster and no other cards', boardNeeds: [need(M)] })] },
};
