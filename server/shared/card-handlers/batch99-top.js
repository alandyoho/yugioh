// Monsters with a Special Summon of their own, monsters that copy another, and equips that act in the Damage Step.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, detach, effect, some, once } from './kit.js';

const CARD = { kind: 'card' };
const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const GY = 'graveyard';
const FIELD = ['monsters', 'spelltraps'];
const FROM_HAND = { ...SELF, from: ['hand'] };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const SANCTUARY = [{ fieldHas: { ...CARD, faceUp: true, names: ['The Sanctuary in the Sky'] } }];
const HOST = { equipped: true, from: ['monsters'], side: 'either', filter: M, n: 1, all: false, upTo: false };
const FOE = { battled: true, from: ['monsters'], side: 'theirs', filter: M, n: 1, all: false, upTo: false };
const HELD = { ...CARD, markedAs: 'equipMonster', equippedToSelf: true };
const arcana = (heads, tails) => effect('When this card is Special Summoned: Toss a coin and apply the result while it is face-up on the field.', [{ do: 'coin', times: 1, atLeast: 1, wrong: true },
  { do: 'mark', self: true, set: { arcana: 'heads' }, coinRight: true, say: `Heads: ${heads}` }, { do: 'mark', self: true, set: { arcana: 'tails' }, coinWrong: true, say: `Tails: ${tails}` }], { trigger: 'summoned', how: 'special', noResponse: true });

const HEROES = all('monsters', 'mine', { ...UP, named: 'Destiny HERO' });
const safeHeroes = [{ do: 'protect', pick: HEROES, battle: true, effects: true }, { do: 'mark', pick: HEROES, set: { unhurtTurn: 'turn' }, say: 'You take no battle damage when they battle this turn' }];

export default {
  'Archlord Zerato': { effects: [
    effect('Tribute 1 face-up "Warrior of Zera" you control while "The Sanctuary in the Sky" is on the field; Special Summon this card from your hand.', [
      move(pick('monsters', 'mine', { ...UP, names: ['Warrior of Zera'] }), GY, { cost: true, tribute: true }), summon(FROM_HAND)], { from: ['hand'], ...MAIN, boardNeeds: SANCTUARY }),
    effect('If "The Sanctuary in the Sky" is on your side of the field: You can discard 1 LIGHT monster; destroy all monsters your opponent controls.', [
      move(pick('hand', 'mine', { ...M, attribute: 'LIGHT' }), GY, { cost: true, discard: true }), destroy(all('monsters', 'theirs', M))], { ...MAIN, boardNeeds: SANCTUARY })] },
  'Sophia, Goddess of Rebirth': { effects: [
    effect('Banish 1 face-up Ritual, Fusion, Synchro and Xyz Monster from the field; Special Summon this card from your hand.', [
      ...['ritual', 'fusion', 'synchro', 'xyz'].map((frame) => move(pick('monsters', 'either', { ...UP, frame }), 'banished', cost)), summon(FROM_HAND)], { from: ['hand'], ...MAIN,
      boardNeeds: ['ritual', 'fusion', 'synchro', 'xyz'].map((frame) => ({ fieldHas: { ...UP, frame } })) }),
    effect("When this card is Special Summoned: Banish all other cards from both players' hands, fields, and Graveyards.", [
      move(all(['hand', ...FIELD, GY], 'either', CARD, { notSelf: true }), 'banished', { say: "Banish all other cards from both players' hands, fields and graveyards" })], { trigger: 'summoned', how: 'special', noResponse: true })] },
  'Destiny HERO - Dreadmaster': some(['If this card is Special Summoned by "Clock Tower Prison"', 'After this card is Special Summoned'], [
    effect('If this card is Special Summoned by "Clock Tower Prison": Destroy all monsters you control, except "Destiny HERO" monsters, then you can Special Summon up to 2 "Destiny HERO" monsters from your Graveyard. This turn, your "Destiny HERO" monsters cannot be destroyed, also you take no battle damage when they battle.', [
      destroy(all('monsters', 'mine', { ...M, exceptNamed: 'Destiny HERO' })), summon(pick(GY, 'mine', { ...M, named: 'Destiny HERO' }, { n: 2, upTo: true }), null, { optional: true }), ...safeHeroes], { trigger: 'summoned', how: 'special', ownNeeds: { summonedByNamed: 'Clock Tower Prison' } }),
    effect('After this card is Special Summoned, for the rest of this turn, "Destiny HERO" monsters you control cannot be destroyed, also you take no battle damage when they battle.', [
      ...safeHeroes], { trigger: 'summoned', how: 'special', noResponse: true })]),
  'Arcana Force EX - The Light Ruler': some('When this card is Special Summoned: toss', [
    arcana("when this card destroys an opponent's monster by battle, you can add 1 card from your Graveyard to your hand", 'when a card or effect that targets this card is activated, this card loses 1000 ATK, and that activation is negated and the card destroyed'),
    effect("When this card destroys an opponent's monster by battle and sends it to the Graveyard: You can target 1 card in your Graveyard; add that target to your hand.", [
      move(pick(GY, 'mine', CARD, { target: true }), 'hand')], { trigger: 'battleKill', ownNeeds: { arcana: 'heads' } })]),
  'Number C5: Chaos Chimera Dragon': some(['At the end of the Damage Step, if this card attacked', 'At the end of the Battle Phase'], [
    effect("At the end of the Damage Step, if this card attacked: You can detach 1 Xyz Material from this card; this card can attack an opponent's monster again in a row.", [
      detach(), { do: 'attackTwice', pick: SELF, monstersOnly: true }], { trigger: 'damageStep', dsWhen: 'end', dsRole: 'attacker', dsFoe: {}, dsSelf: {} }),
    effect('At the end of the Battle Phase: You can pay half your Life Points, then target 2 cards in any Graveyards; place 1 of them on the top of the Deck, and if you do, attach the other to this card.', [
      lp('me', 'half', cost), move(pick(GY, 'either', CARD, { target: true }), 'deck', { top: true, say: 'Place 1 card from a graveyard on top of the Deck' }),
      { do: 'attach', pick: pick(GY, 'either', CARD, { target: true }), ifDone: true }], { trigger: 'phase', phase: 'battleEnd', turn: 'mine', boardNeeds: [{ side: 'either', pile: GY, min: 2, filter: CARD }] })]),
  'V Salamander': some('Once per turn, while this card is equipped', [
    effect("Once per turn, while this card is equipped to a monster: You can detach 1 Xyz Material from the equipped monster; negate its effects, destroy all monsters your opponent controls, and inflict 1000 damage to your opponent for each monster destroyed.", [
      { do: 'detach', n: 1, cost: true, pick: HOST }, { do: 'negate', pick: HOST }, destroy(all('monsters', 'theirs', M)),
      lp('opponent', -1000, { perLast: { filter: M }, ifDone: true, say: 'Inflict 1000 damage for each monster destroyed' })], { from: ['spelltraps'], ownNeeds: { equipped: true }, ...once(2), ...MAIN })]),
  'DZW - Chimera Clad': some('At the end of the Damage Step', [
    effect("At the end of the Damage Step, when the equipped monster attacks an opponent's monster that was not destroyed: You can make that monster's ATK 0, and the equipped monster can make a second attack on it.", [
      stats(FOE, 0, 0, null, { set: { atk: 0 } }), { do: 'attackTwice', pick: HOST, monstersOnly: true, sameTarget: true, ifDone: true }], { from: ['spelltraps'], trigger: 'damageStep', dsWorn: true, dsWhen: 'end', dsRole: 'attacker', dsFoe: {}, dsSelf: {} })]),
  'Gwenhwyfar, Queen of Noble Arms': some(['Apply the appropriate effect', 'DARK: If the equipped'], [
    effect("If the equipped DARK monster battles an opponent's monster, at the start of the Damage Step: You can destroy that monster, then destroy this card.", [
      destroy(FOE), destroy({ ...SELF, from: ['spelltraps'] })], { from: ['spelltraps'], trigger: 'damageStep', dsWorn: true, dsWhen: 'start', dsRole: 'any', dsFoe: {}, dsSelf: { attribute: 'DARK' } })]),
  'Mermail Abyssbalaen': some(['When you do: Target', 'You can Tribute 1 other', 'At the start of the Damage Step'], [
    effect('When you Special Summon this card with its own effect: Target cards your opponent controls, up to the number of "Mermail" monsters in your Graveyard; this card gains 500 ATK, and destroy those targets.', [
      stats('self', 500, 0, null), destroy(pick(FIELD, 'theirs', CARD, { upTo: true, target: true, countOf: { zone: GY, filter: { ...M, named: 'Mermail' }, text: '"Mermail" monsters in your graveyard' } }))], { trigger: 'summoned', how: 'special', ownNeeds: { byOwnEffect: true } }),
    effect('You can Tribute 1 other face-up Attack Position "Mermail" monster; this turn, at the start of the Damage Step, if this card battles a Defense Position monster: Destroy that monster.', [
      move(pick('monsters', 'mine', { ...UP, attackPosition: true, named: 'Mermail' }, { notSelf: true }), GY, { cost: true, tribute: true }),
      { do: 'mark', self: true, set: { balaenTurn: 'turn' }, say: 'This turn, it destroys a Defense Position monster it battles at the start of the Damage Step' }], MAIN),
    effect('At the start of the Damage Step, if this card battles a Defense Position monster: Destroy that monster.', [destroy(FOE)], { trigger: 'damageStep', dsWhen: 'start', dsRole: 'any', dsFoe: { defense: true }, dsSelf: { markTurn: 'balaenTurn' }, noResponse: true })]),
  'Transforming Sphere': some(['Once per turn: You can target 1 face-up Defense', 'During the End Phase'], [
    effect('Once per turn: You can target 1 face-up Defense Position monster your opponent controls; discard 1 card and equip that target to this card.', [
      move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), { do: 'equipTo', pick: target('theirs', { defensePosition: true }), max1: true }], { ...once(), ...MAIN }),
    effect("During the End Phase: Special Summon the monster equipped to this card to your opponent's side of the field in face-up Defense Position.", [
      summon(pick('spelltraps', 'mine', HELD), 'defense', { toTheirs: true })], { trigger: 'phase', phase: 'end', turn: 'both', ownNeeds: { equipHeld: true }, noResponse: true })]),
  'Number C69: Heraldry Crest of Horror': some('Once per turn: You can detach', [
    effect("Once per turn, if this card has \"Number 69: Heraldry Crest\" as an Xyz Material: You can detach 1 Xyz Material, then target 1 face-up Xyz Monster your opponent controls; this card gains that monster's original ATK, and has its name and effects, until the End Phase.", [
      detach(), { do: 'choose', pick: target('theirs', { frame: 'xyz' }) }, stats('self', 0, 0, 'turn', { equal: { of: 'last', stats: ['atk'], from: ['atk'], original: true, half: false, sign: 1, set: false }, say: "Gain ATK equal to that monster's original ATK until the End Phase" }),
      { do: 'copyCard', pick: pick('monsters', 'theirs', M), sameTarget: true, say: 'This card has its name and effects until the End Phase' }], { ...once(), ...MAIN, materialNeeds: { filter: { names: ['Number 69: Heraldry Crest'] }, text: 'Number 69: Heraldry Crest' } })]),
  'Blackwing - Aurora the Northern Lights': { effects: [
    effect('Banish 1 "Blackwing" Tuner and 1 non-Tuner monster you control, both face-up; Special Summon this card from your hand.', [
      move(pick('monsters', 'mine', { ...UP, sub: 'Tuner', named: 'Blackwing' }), 'banished', cost), move(pick('monsters', 'mine', { ...UP, notTuner: true }), 'banished', cost), summon(FROM_HAND)], { from: ['hand'], ...MAIN,
      boardNeeds: [{ side: 'mine', min: 1, filter: { ...UP, sub: 'Tuner', named: 'Blackwing' } }, { side: 'mine', min: 1, filter: { ...UP, notTuner: true } }] }),
    effect('Once per turn: You can banish 1 "Blackwing" Synchro Monster from your Extra Deck; until the End Phase, this card has that monster\'s name, original ATK and effects.', [
      move(pick('extraDeck', 'mine', { ...M, frame: 'synchro', named: 'Blackwing' }), 'banished'), { do: 'copyCard', atk: true, pick: pick('banished', 'mine', M), sameTarget: true, ifDone: true, say: 'This card has its name, original ATK and effects until the End Phase' }], { ...once(), ...MAIN })] },
};
