// The next thousand cards, first round: one-off effects made of steps the app already has.
import { SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const ST = { kind: 'spelltrap' };
const FIELD = ['monsters', 'spelltraps'];
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const tribute = (p) => move(p, 'graveyard', { cost: true, tribute: true });
const discardThis = move({ ...SELF, from: ['hand'] }, 'graveyard', { cost: true, discard: true });
const inHand = { ...SELF, from: ['hand'] };
const venom = (n) => some('Once per turn', [effect(`Once per turn, you can place ${n} Venom Counter${n > 1 ? 's' : ''} on 1 monster your opponent controls.`, [{ do: 'counter', n, kind: 'Venom', pick: pick('monsters', 'theirs', UP) }], { ...once(), ...MAIN })]);

export default {
  'Venom Serpent': venom(1),
  'Venom Snake': venom(1),
  'Venom Boa': venom(2),
  'Minefield Eruption': some(['Inflict 1000 damage to your opponent for each face-up "Mine Golem"', 'After that, destroy all face-up "Mine Golem"'], [spell('Inflict 1000 damage to your opponent for each face-up "Mine Golem" on your side of the field. After that, destroy all face-up "Mine Golem"(s) on your side of the field.', [
    lp('opponent', -1000, { per: { places: [{ zone: 'monsters', side: 'mine' }], filter: { ...UP, names: ['Mine Golem'] }, text: 'face-up "Mine Golem" you control' } }), destroy(all('monsters', 'mine', { ...UP, names: ['Mine Golem'] }))])]),
  'Fabled Ragin': some('When this card is Synchro Summoned', [effect('When this card is Synchro Summoned: You can draw until you have 2 cards in your hand.', [{ do: 'draw', n: 2, upToHand: 2, say: 'Draw until you have 2 cards in your hand' }], { trigger: 'summoned', how: 'synchro' })]),
  'Burning Algae': some('When this card is sent to the Graveyard', [effect("When this card is sent to the Graveyard, increase your opponent's Life Points by 1000 points.", [lp('opponent', 1000)], { from: ['graveyard'], trigger: 'graveyard' })]),
  'Vampiric Koala': some('If this card inflicts battle damage to your opponent by battle', [effect('If this card inflicts battle damage to your opponent by battle with a monster: Gain LP equal to the battle damage inflicted.', [lp('me', 0, { ofDamage: 1 })], { trigger: 'battleDamage', notDirect: true })]),
  "Fruits of Kozaky's Studies": some('Look at the top 3 cards of your Deck', [spell('Look at the top 3 cards of your Deck and return those cards to the top of the Deck in any order.', [{ do: 'orderTop', n: 3, say: 'Put the top 3 cards of your Deck back in any order' }])]),
  'Mythic Tree Dragon': some('Once per turn', [effect("Once per turn: You can target 1 WATER Dragon-Type monster you control; this card's Level becomes the current Level of that monster.", [
    { do: 'choose', pick: target('mine', { attribute: 'WATER', race: 'Dragon' }) }, { do: 'level', pick: SELF, set: 1, levelOfLast: true }], { ...once(), ...MAIN })]),
  'Desert Sunlight': some('All monsters on your side of the field', [spell('All monsters on your side of the field are changed to face-up Defense Position.', [{ do: 'position', pick: all('monsters', 'mine', M), to: 'defense' }])]),
  'Delta Flyer': some('Once per turn', [effect('Once per turn, you can select 1 other face-up monster you control and increase its Level by 1.', [{ do: 'level', pick: target('mine', { other: true }), by: 1 }], { ...once(), ...MAIN })]),
  'Anti-Aircraft Flower': some('By Tributing 1 Insect-Type monster', [effect('By Tributing 1 Insect-Type monster on your side of the field, inflict 800 points of damage to your opponent.', [tribute(pick('monsters', 'mine', { ...UP, race: 'Insect' })), lp('opponent', -800)], MAIN)]),
  'Infernity Beetle': some('While you have no cards in your hand', [effect('While you have no cards in your hand, you can Tribute this card to Special Summon up to 2 "Infernity Beetle" from your Deck.', [
    tribute(SELF), summon(pick('deck', 'mine', { ...M, names: ['Infernity Beetle'] }, { n: 2, upTo: true }))], { boardNeeds: [{ hand: 'empty' }], ...MAIN })]),
  'Neo Space Pathfinder': some('You can discard this card', [effect('You can discard this card to the Graveyard to add 1 "Neo Space" from your Deck or Graveyard to your hand.', [discardThis, move(pick(['deck', 'graveyard'], 'mine', { kind: 'spell', names: ['Neo Space'] }), 'hand')], { from: ['hand'], ...MAIN })]),
  'Really Eternal Rest': some('Destroy all monsters equipped', [spell('Destroy all monsters equipped with an Equip Card(s).', [destroy(all('monsters', 'either', M, { equippedMonsters: true }), { say: 'Destroy all monsters equipped with an Equip Card' })])]),
  'Release Restraint Wave': some('Target 1 face-up Equip Spell Card', [spell('Target 1 face-up Equip Spell Card you control; destroy the Equip Spell Card and all face-down Spell and Trap Cards your opponent controls.', [
    destroy(pick('spelltraps', 'mine', { kind: 'spell', sub: 'Equip', faceUp: true }, { target: true })), destroy(all('spelltraps', 'theirs', { ...ST, faceDown: true }))])]),
  "Galaxy Queen's Light": some('Target 1 face-up Level 7 or higher', [spell('Target 1 face-up Level 7 or higher monster you control; the Levels of all other face-up monsters you currently control become the current Level of that monster, until the End Phase.', [
    { do: 'choose', pick: target('mine', { levelMin: 7 }) }, { do: 'level', pick: all('monsters', 'mine', UP, { notLast: true }), set: 1, levelOfLast: true, untilEndPhase: true }])]),
  'Cannon Soldier MK-2': some('You can Tribute 2 monsters', [effect('You can Tribute 2 monsters to inflict 1500 damage to your opponent.', [tribute(pick('monsters', 'mine', M, { n: 2 })), lp('opponent', -1500)], MAIN)]),
  'A Major Upset': some('Tribute 1 face-up Attack Position Level 2', [spell('Tribute 1 face-up Attack Position Level 2 or lower monster you control; return all Level 7 or higher Special Summoned monsters to the hand.', [
    tribute(pick('monsters', 'mine', { ...UP, attackPosition: true, levelMax: 2 })), move(all('monsters', 'either', { ...UP, levelMin: 7, specialSummoned: true }), 'hand')])]),
  'Chronomaly Golden Jet': some('Once per turn', [effect('Once per turn: You can increase the Levels of all "Chronomaly" monsters you currently control by 1.', [{ do: 'level', pick: all('monsters', 'mine', { ...UP, named: 'Chronomaly' }), by: 1 }], { ...once(), ...MAIN })]),
  'Ray of Hope': some('Add 2 LIGHT monsters', [spell('Add 2 LIGHT monsters from your Graveyard to your Deck and shuffle it.', [move(pick('graveyard', 'mine', { ...M, attribute: 'LIGHT' }, { n: 2 }), 'deck')])]),
  'Order to Smash': some('Target 1 Level 2 or lower non-Token', [spell('Target 1 Level 2 or lower non-Token Normal Monster you control; Tribute that Normal Monster, and if you do, destroy up to 2 Spells/Traps your opponent controls.', [
    tribute(pick('monsters', 'mine', { ...UP, frame: 'normal', levelMax: 2 })), destroy(pick('spelltraps', 'theirs', ST, { n: 2, upTo: true }))])]),
  'Arsenal Robber': some('Your opponent selects 1 Equip Spell', [spell('Your opponent selects 1 Equip Spell Card from their Deck and sends it to the Graveyard.', [
    { do: 'theirStep', step: move(pick('deck', 'mine', { kind: 'spell', sub: 'Equip' }), 'graveyard'), say: 'Your opponent sends 1 Equip Spell Card from their Deck to the graveyard' }])]),
  'Naturia Marron': some('Once per turn', [effect('Once per turn: You can target 2 "Naturia" monsters in your Graveyard; shuffle both those targets into the Deck, then draw 1 card.', [
    move(pick('graveyard', 'mine', { ...M, named: 'Naturia' }, { n: 2, target: true }), 'deck'), { do: 'draw', n: 1, ifDone: true }], { ...once(1), ...MAIN })]),
  'Lightray Daedalus': some('Once per turn', [effect('Once per turn: You can target 1 Field Spell Card and 2 other cards on the field; destroy them.', [
    destroy(pick('spelltraps', 'either', { kind: 'spell', sub: 'Field' }, { target: true })), destroy(pick(FIELD, 'either', { kind: 'card' }, { n: 2, target: true, notLast: true }))], { ...once(1), ...MAIN, boardNeeds: [{ fieldHas: { kind: 'spell', sub: 'Field' } }] })]),
  'Catnipped Kitty': some('Once per turn, you can make the DEF', [effect("Once per turn, you can make the DEF of 1 monster on your opponent's side of the field 0 until the end of this turn.", [
    { do: 'stats', pick: pick('monsters', 'theirs', UP), set: { def: 0 }, until: 'turn' }], { ...once(), ...MAIN })]),
  'Scrubbed Raid': some('During the Battle Phase, you can send', [spell('During the Battle Phase, you can send 1 card you control to the Graveyard, except this card, to end the Battle Phase.', [
    move(pick(FIELD, 'mine', { kind: 'card', other: true }), 'graveyard', { cost: true }), { do: 'endBattle' }])]),
  Hanewata: some(': You can discard this card', [effect('You can discard this card; you take no effect damage this turn.', [discardThis, { do: 'turnLock', kind: 'noEffectDamage', say: 'You take no effect damage this turn' }], { from: ['hand'] })]),
  'Gimmick Puppet Des Troy': some('When this card is sent from the field', [effect('When this card is sent from the field to the GY: You can Special Summon 1 or 2 "Gimmick Puppet" monsters from your hand.', [
    summon(pick('hand', 'mine', { ...M, named: 'Gimmick Puppet' }, { n: 2, upTo: true }))], { from: ['graveyard'], trigger: 'graveyard', fromField: true })]),
  "Koa'ki Meiru Gravirose": some('During each of your Standby Phases', [effect('During each of your Standby Phases, you can send 1 Level 3 or lower monster from your Deck to your Graveyard.', [
    move(pick('deck', 'mine', { ...M, levelMax: 3 }), 'graveyard')], { trigger: 'phase', phase: 'standby', turn: 'mine' })]),
  'Cloudian - Acid Cloud': some('You can remove 2 Fog Counters', [effect('You can remove 2 Fog Counters from this card to destroy 1 Spell or Trap Card.', [{ do: 'uncounter', n: 2, from: 'self', cost: true }, destroy(pick('spelltraps', 'either', ST))], MAIN)]),
};
