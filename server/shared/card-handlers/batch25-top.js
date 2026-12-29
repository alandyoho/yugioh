// The cards left open by the sixth hundred: what they share is in the rules modules, the rest is here.
import { SELF, pick, target, move, summon, stats, lp, effect, spell, some, hard } from './kit.js';

const M = { kind: 'monster' };
const BOSS = { ...M, anyOf: [{ named: 'B.E.S.' }, { names: ['Big Core'] }] };

export default {
  Buten: { effects: [effect('You can banish this card from your Graveyard to target 1 face-up Level 4 or lower LIGHT Fairy-Type monster you control; it is treated as a Tuner monster while face-up on the field.', [
    move({ ...SELF, from: ['graveyard'] }, 'banished', { cost: true }), { do: 'mark', pick: target('mine', { levelMax: 4, attribute: 'LIGHT', race: 'Fairy' }), set: { tunerNow: true }, say: 'It is treated as a Tuner' }],
  { from: ['graveyard'], timing: { turn: 'mine', phases: ['main1', 'main2'] } })] },
  'Jenis, Lightsworn Mender': { effects: [effect('During the End Phase, if a card was sent from your Deck to the Graveyard by the effect of a "Lightsworn" card this turn: Inflict 500 damage to your opponent, and if you do, gain 500 LP.', [lp('opponent', -500), lp('me', 500, { ifDone: true })],
    { trigger: 'phase', phase: 'end', ownNeeds: { milledBy: 'Lightsworn' } })] },
  'Spark Blaster': some(['During your Main Phase: You can target 1 face-up monster', 'After you use this effect 3 times'], [spell('During your Main Phase: You can target 1 face-up monster; change the battle position of that target. After you use this effect 3 times, destroy this card.', [
    { do: 'position', pick: target('either'), to: 'other' }, { do: 'mark', self: true, set: { timesUsed: 'more' }, say: 'Count this use (this card is destroyed after 3)' }], { timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
  'Destiny HERO - Double Dude': some(['During your Standby Phase, if this card was destroyed since', 'This card must be in your Graveyard to activate', 'Only if this card was destroyed since your last Standby Phase'], [effect('During your Standby Phase, if this card was destroyed since your last Standby Phase: You can Special Summon 2 "Double Dude Tokens" (Warrior-Type/DARK/Level 4/ATK 1000/DEF 1000).', [
    { do: 'token', n: 2, side: 'mine', token: { name: 'Double Dude Token', race: 'Warrior', attribute: 'DARK', level: 4, atk: 1000, def: 1000 }, position: null }],
  { from: ['graveyard'], trigger: 'phase', phase: 'standby', turn: 'mine', ownNeeds: { destroyedSinceStandby: true } })]),
  'Boss Rush': some(['You cannot Normal Summon or Set', 'During the End Phase of the turn that a "B.E.S."'], [spell('During the End Phase of the turn that a "B.E.S." monster or a "Big Core" is destroyed and sent to the Graveyard, you can Special Summon 1 "B.E.S." monster or 1 "Big Core" from your Deck.', [
    summon(pick('deck', 'mine', BOSS))], { trigger: 'phase', phase: 'end', ownNeeds: { destroyedNow: BOSS } })]),
  'Max Warrior': some("If this card destroys an opponent's monster by battle, until your next Standby Phase", [effect("If this card destroys an opponent's monster by battle, until your next Standby Phase: this card becomes Level 2 and its original ATK and DEF are halved.", [
    { do: 'mark', self: true, set: { levelNow: 2, levelMine: 'untilStandby' }, say: 'It becomes Level 2 until your next Standby Phase' }, { do: 'stats', self: true, set: { atk: 'halfOriginal', def: 'halfOriginal' }, until: 'myStandby' }], { trigger: 'battleKill', noResponse: true })]),
  'Vampire Takeover': { effects: [spell('If you have no card in your Field Zone and all face-up monsters you control (min. 1) are Zombie-Type: Activate 1 "Vampire Kingdom" directly from your Deck, then, you can Special Summon 1 DARK "Vampire" monster from your Graveyard in face-up Defense Position.', [
    { do: 'fieldSpell', pick: pick('deck', 'mine', { kind: 'spell', names: ['Vampire Kingdom'] }), say: 'Activate 1 "Vampire Kingdom" from your Deck' },
    summon(pick('graveyard', 'mine', { ...M, attribute: 'DARK', named: 'Vampire' }), 'defense', { ifDone: true, optional: true })],
  { ...hard(), boardNeeds: [{ noFieldZone: true, faceUpMine: { race: 'Zombie' } }] })] },
  'Cobraman Sakuzy': some('When this card is flipped face-up: Look at all Set Spell and Trap Cards', [effect("When this card is flipped face-up, look at all Set Spell and Trap Cards on your opponent's side of the field.", [{ do: 'look', setCards: true }], { trigger: 'flip' })]),
  'Mazera DeVille': some(['You can Special Summon this card ⟨hand⟩ by', 'If "Pandemonium" is on your side of the field when you Special Summon', 'If "Pandemonium" is not on your side of the field'], [
    effect('Special Summon this card (from your hand) by Tributing 1 face-up "Warrior of Zera" on your side of the field while "Pandemonium" is on the field.', [
      move(pick('monsters', 'mine', { ...M, faceUp: true, names: ['Warrior of Zera'] }), 'graveyard', { cost: true, tribute: true }), summon({ ...SELF, from: ['hand'] })], { from: ['hand'], boardNeeds: [{ onField: 'Pandemonium' }] }),
    effect('If "Pandemonium" is on your side of the field when you Special Summon this card, your opponent discards 3 random cards from their hand.', [
      move(pick('hand', 'theirs', { kind: 'card' }, { n: 3, random: true }), 'graveyard', { discard: true })], { trigger: 'summoned', how: 'special', boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'card', faceUp: true, names: ['Pandemonium'] } }] })]),
};
