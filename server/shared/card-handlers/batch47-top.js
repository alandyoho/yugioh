// Reactions to a Summon, hand-size conditions and other single rules.
import { SELF, pick, all, battled, move, summon, destroy, effect, spell, some } from './kit.js';

const M = { kind: 'monster' };
const GY = 'graveyard';
const CARD = { kind: 'card' };
const summoned = (side, filter, how) => ({ trigger: 'otherSummoned', watched: { ...(side ? { side } : {}), ...(how ? { how } : {}), filter: { ...M, ...filter } } });
const their = (step, say) => ({ do: 'theirStep', step, say });
// Every card with the name of the monster chosen before, in one player's hand and Deck.
const named = (to, more = {}) => move({ ...all(['hand', 'deck'], 'mine', CARD), nameOfLast: true }, to, more);
const about = { do: 'choose', pick: battled() };
const phase = (name, more = {}) => ({ trigger: 'phase', phase: name, turn: 'mine', ...more });
const FIELD = ['monsters', 'spelltraps'];

export default {
  'Chain Destruction': some('When a monster with 2000 or less ATK', [
    spell("When your opponent Summons a monster with 2000 or less ATK: Target it; destroy all cards with that name in their hand and Main Deck.", [about, their(named(GY, { destroy: true }), 'Your opponent destroys all cards with that name in their hand and Deck')], summoned('theirs', { atkMax: 2000 })),
    spell('When you Summon a monster with 2000 or less ATK: Target it; destroy all cards with that name in your hand and Main Deck.', [about, named(GY, { destroy: true })], summoned('mine', { atkMax: 2000 }))]),
  'Chain Disappearance': some('When a monster with 1000 or less ATK', [
    spell('When a monster with 1000 or less ATK is Summoned: Banish it, then your opponent banishes all cards with the same name from their hand and Deck.', [move(battled(), 'banished'), their(named('banished'), 'Your opponent banishes all cards with that name from their hand and Deck')], summoned(null, { atkMax: 1000 }))]),
  'Summoning Curse': some('If a monster is Special Summoned', [
    effect('If your opponent Special Summons a monster: They banish 1 card from their hand.', [their(move(pick('hand', 'mine', CARD), 'banished'), 'Your opponent banishes 1 card from their hand')], { from: ['spelltraps'], ...summoned('theirs', {}, ['special']) }),
    effect('If you Special Summon a monster: Banish 1 card from your hand.', [move(pick('hand', 'mine', CARD), 'banished')], { from: ['spelltraps'], ...summoned('mine', {}, ['special']) })]),
  'Agido': { effects: [effect('When this card is destroyed by battle and sent to the Graveyard: Roll a six-sided die. You can Special Summon 1 Fairy monster from your Graveyard whose Level is equal to the number rolled. (If the result is 6, you can Special Summon a Level 6 or higher monster.)', [
    { do: 'die', rolls: 1, unless: [] },
    summon({ ...pick(GY, 'mine', { ...M, race: 'Fairy' }, { upTo: true }), levelsOfRoll: true }, null, { ifRoll: [1, 2, 3, 4, 5] }),
    summon(pick(GY, 'mine', { ...M, race: 'Fairy', levelMin: 6 }, { upTo: true }), null, { ifRoll: [6] })], { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard' })] },
  '7': some(['When there are 3 face-up "7"', 'Then destroy all "7"'], [effect('When there are 3 face-up "7" cards on your side of the field, draw 3 cards from your Deck. Then destroy all "7" cards.', [
    { do: 'draw', n: 3 }, destroy(all(FIELD, 'mine', { ...CARD, names: ['7'], faceUp: true }))], { from: ['spelltraps'], boardNeeds: [{ side: 'mine', row: 'st', min: 3, filter: { kind: 'spelltrap', names: ['7'], faceUp: true } }] })]),
  'Cyber Archfiend': some(['At the beginning of your Draw Phase', 'During your End Phase, if you have 1 or more'], [
    effect('At the beginning of your Draw Phase, if you have no cards in your hand, draw 1 more card in addition to your normal draw.', [{ do: 'draw', n: 1 }], phase('draw', { boardNeeds: [{ handMax: 0 }] })),
    effect('During your End Phase, if you have 1 or more cards in your hand, destroy this card.', [destroy(SELF)], phase('end', { boardNeeds: [{ handMin: 1 }] }))]),
  'Ghostrick Nekomusume': some(['When a Level 4 or higher monster', 'There must be another "Ghostrick"'], [effect('When a Level 4 or higher monster is Normal or Special Summoned, while there is another "Ghostrick" monster on the field: Change that monster to face-down Defense Position.', [
    { do: 'position', pick: battled(), to: 'set' }], { ...summoned(null, { levelMin: 4 }, ['normal', 'special']), boardNeeds: [{ fieldHas: { ...M, named: 'Ghostrick', except: 'Ghostrick Nekomusume' } }] })]),
};
