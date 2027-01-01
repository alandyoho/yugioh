// Cards an effect banishes and gives back later (move holds, filter bannedBySelf), and monsters that
// return from the graveyard in a later phase.
import { SELF, pick, target, all, battled, move, summon, stats, lp, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const inHand = { ...SELF, from: ['hand'] };
const holds = { holds: true };
const held = { ...M, bannedBySelf: true };
const leaves = { from: [GY], whenText: 'when this card is sent from the field to the Graveyard' };
const killed = { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard' };
const phase = (name, more = {}) => ({ trigger: 'phase', phase: name, ...more });
const psychic = (more = {}) => ({ ...M, race: 'Psychic', ...more });
const back = (whose, say) => ({ do: 'later', at: 'standby', whose, nth: 1, kind: 'toField', say });
const helios = (n) => some('If this card is destroyed by battle and sent', [effect(`If this card is destroyed by battle and sent to the Graveyard: Special Summon it during the End Phase, and it gains ${n} ATK and DEF.`, [
  { do: 'later', at: 'end', thisTurn: true, kind: 'revive', self: true, reviveGain: { atk: n, def: n }, say: `Special Summon it during the End Phase with ${n} more ATK and DEF` }], killed)]);
const fromHand = (n, name) => ({ ...helios(n), covers: [...helios(n).covers, /^You can Special Summon this card by Tributing 1 "Helios/i], effects: [
  effect(`You can Special Summon this card from your hand by Tributing 1 "${name}".`, [
    move(pick('monsters', 'mine', { ...M, names: [name] }), GY, { cost: true, tribute: true }), summon(inHand)], { from: ['hand'] }), ...helios(n).effects] });
const normal = (side) => ({ from: ['spelltraps'], trigger: 'otherSummoned', watched: { side, how: ['normal'], filter: M } });

export default {
  'Hushed Psychic Cleric': { effects: [
    effect('If this card is Normal or Flip Summoned: Change it to Defense Position.', [{ do: 'position', pick: SELF, to: 'defense' }], { trigger: 'summoned', how: 'normalOrFlip' }),
    effect('Once per turn: You can send 1 card from your hand to the Graveyard, then target 1 Psychic monster in your Graveyard; banish that target.', [
      move(pick('hand', 'mine', { kind: 'card' }), GY, cost), move(pick(GY, 'mine', psychic(), { target: true }), 'banished', holds)], { ...once(), ...MAIN }),
    effect("If this card is sent from the field to the Graveyard: Target 1 monster banished by this card's effect; Special Summon that target.", [summon(pick('banished', 'mine', held, { target: true }))], leaves)] },
  'Silent Psychic Wizard': { effects: [
    effect('When this card is Normal Summoned: You can target 1 Psychic monster in your Graveyard; banish that target.', [move(pick(GY, 'mine', psychic(), { target: true }), 'banished', holds)], { trigger: 'summoned', how: 'normal' }),
    effect('If this card is sent from the field to the Graveyard: Special Summon that monster banished by this effect.', [summon(pick('banished', 'mine', held))], leaves)] },
  'Serene Psychic Witch': { effects: [
    effect('When this card on the field is destroyed and sent to the Graveyard: You can banish 1 Psychic monster with 2000 or less ATK from your Deck.', [move(pick('deck', 'mine', psychic({ atkMax: 2000 })), 'banished', holds)], { from: [GY], whenText: 'when this card is destroyed and sent to the Graveyard' }),
    effect("During the next Standby Phase, if this card stays in the Graveyard: Special Summon the monster banished by this card's effect.", [summon(pick('banished', 'mine', held))], { from: [GY], ...phase('standby') })] },
  'Different Dimension Deepsea Trench': { effects: [
    spell('When this card resolves: Banish 1 WATER monster from your hand, Graveyard, or face-up on your field.', [move(pick(['hand', GY, 'monsters'], 'mine', { ...M, attribute: 'WATER' }), 'banished', holds)]),
    effect('Then, when this face-up card on the field is destroyed: Special Summon that banished monster to your side of the field.', [summon(pick('banished', 'mine', held))], { from: [GY], whenText: 'when this card is destroyed and sent to the Graveyard' })] },
  'Forgotten Temple of the Deep': some(['Once per turn: You can target 1 Level 4 or lower Fish', 'During your End Phase: Special Summon'], [
    effect('Once per turn: You can target 1 Level 4 or lower Fish, Sea Serpent or Aqua monster you control; banish that target.', [
      move(target('mine', { levelMax: 4, anyOf: ['Fish', 'Sea Serpent', 'Aqua'].map((race) => ({ race })) }), 'banished', holds)], { from: ['spelltraps'], ...once() }),
    effect('During your End Phase: Special Summon the monster(s) banished by this effect.', [summon(all('banished', 'mine', held))], { from: ['spelltraps'], ...phase('end', { turn: 'mine' }) })]),
  'Future Visions': { effects: [['mine', 'your'], ['theirs', "your opponent's"]].map(([side, whose]) =>
    effect(`Each time ${side === 'mine' ? 'you Normal Summon' : 'your opponent Normal Summons'} a monster: Target that monster; banish it. During ${whose} next Standby Phase: Return it to the field in face-up Attack Position.`, [
      move(battled(), 'banished'), back(side, `It returns to the field in ${whose} next Standby Phase`)], normal(side))) },
  'D.D. Sprite': { effects: [effect('You can Special Summon this card (from your hand) by banishing 1 face-up monster you control. If you Summon this way, during your next Standby Phase: Return the banished monster to the field.', [
    move(pick('monsters', 'mine', { ...M, faceUp: true }), 'banished'), back('mine', 'The banished monster returns to the field in your next Standby Phase'), summon(inHand)], { from: ['hand'], ...MAIN })] },
  "Vampire's Curse": { effects: [effect('When this card is destroyed by battle and sent to the Graveyard: You can pay 500 Life Points; Special Summon it during the Standby Phase of the next turn. When you do: It gains 500 ATK.', [
    lp('me', -500, cost), { do: 'later', at: 'standby', whose: 'next', nth: 1, kind: 'revive', self: true, reviveGain: { atk: 500, def: 0 }, say: 'Special Summon it during the Standby Phase of the next turn, with 500 more ATK' }], killed)] },
  'Helios Trice Megistus': fromHand(500, 'Helios Duo Megistus'),
  'Helios Duo Megistus': fromHand(300, 'Helios - The Primordial Sun'),
  'Weapon Change': { effects: [effect('Once during each of your Standby Phases: You can pay 700 Life Points, then target 1 Warrior or Machine monster you control; switch the current ATK and DEF of that target until the end of your opponent\'s next turn.', [
    lp('me', -700, cost), stats(target('mine', { anyOf: [{ race: 'Warrior' }, { race: 'Machine' }] }), 0, 0, 'next', { set: { atk: 'swapNow', def: 'swapNow' } })], { from: ['spelltraps'], ...once(), ...phase('standby', { turn: 'mine' }) })] },
  'Ultimate Insect LV1': some('During your Standby Phase, by sending', [effect('During your Standby Phase, by sending this face-up card to the Graveyard, Special Summon 1 "Ultimate Insect LV3" from your hand or Deck.', [
    move(SELF, GY, cost), summon(pick(['hand', 'deck'], 'mine', { ...M, names: ['Ultimate Insect LV3'] }))], phase('standby', { turn: 'mine' }))]),
  'Granmarg the Mega Monarch': some(['If this card was Tribute Summoned by Tributing an EARTH', '● Also, draw 1', 'Also, draw 1'], [effect('When this card is Tribute Summoned by Tributing an EARTH monster: Also, draw 1 card.', [{ do: 'draw', n: 1 }], { trigger: 'summoned', how: 'tribute', ownNeeds: { tributedWith: { attribute: 'EARTH' } } })]),
  'Ascending Soul': { effects: [effect('Once per turn, when a Ritual Monster is Ritual Summoned: You can target 1 monster in your Graveyard that was Tributed for the Ritual Summon; add that target to your hand.', [
    move(pick(GY, 'mine', M, { target: true, tributedFor: true }), 'hand')], { from: ['spelltraps'], ...once(), trigger: 'otherSummoned', watched: { how: ['ritual'], filter: M } })] },
};
