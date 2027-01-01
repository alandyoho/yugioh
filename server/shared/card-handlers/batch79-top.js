// Effects that wait for a battle: a monster chosen by a Spell or Trap that has already left, the end of a Battle Phase.
import { SELF, pick, all, target, move, summon, destroy, effect, spell, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const DAMAGED = 'when the monster selected by this card inflicts battle damage to your opponent this turn';
const watch = (p, say) => ({ do: 'mark', pick: p, set: { watchedBy: 'self', watchedTurn: 'turn' }, say });
const discards = (n, text) => effect(text, [move(pick('hand', 'theirs', CARD, { n, random: true }), GY, { discard: true, say: `Your opponent discards ${n} random card${n > 1 ? 's' : ''}` })], { from: [GY], whenText: DAMAGED, noResponse: true });

export default {
  'The Secret of the Bandit': some(['This card can only be activated during Main Phase 1', 'Select 1 face-up monster', 'Each time the selected monster'], [
    spell('This card can only be activated during Main Phase 1. Select 1 face-up monster on the field.', [watch(target('either'), 'Select 1 face-up monster: each time it inflicts battle damage to your opponent this turn, they discard 1 random card')], { timing: { turn: 'mine', phases: ['main1'] } }),
    discards(1, "Each time the selected monster inflicts Battle Damage to your opponent's Life Points this turn, your opponent discards 1 random card.")]),
  'Secrets of the Gallant': some(['Select 1 Normal Monster', 'When the selected monster'], [
    spell('Select 1 Normal Monster you control.', [watch(target('mine', { sub: 'Normal' }), 'Select 1 Normal Monster you control: when it inflicts battle damage to your opponent this turn, they discard 2 random cards')]),
    discards(2, 'When the selected monster inflicts Battle Damage to your opponent this turn, your opponent discards 2 random cards.')]),
  'Battle Teleportation': { effects: [spell('Activate if you control only 1 face-up Psychic-Type monster, and select that monster. It can attack your opponent directly this turn. At the end of the Battle Phase, give control of that monster to your opponent.', [
    { do: 'attackDirect', pick: target('mine', { race: 'Psychic' }) }, { do: 'later', at: 'battleEnd', thisTurn: true, kind: 'give', say: 'At the end of the Battle Phase, give control of it to your opponent' }], { boardNeeds: [{ side: 'mine', min: 1, exactly: true, filter: { ...UP, race: 'Psychic' } }] })] },
  'Gladiator Beast Torax': { effects: [effect('If this card was Special Summoned by the effect of a "Gladiator Beast" monster, at the end of any Battle Phase that this card attacked or was attacked, you can return it to the Deck to draw 1 card.', [
    move(SELF, 'deck', { cost: true }), { do: 'draw', n: 1 }], { trigger: 'phase', phase: 'battleEnd', battledThisTurn: true, ownNeeds: { summonedByNamed: 'Gladiator Beast' } })] },
  'Blade Bounzer': { effects: [effect("Once per turn, if this card attacks and your opponent controls a monster at the end of the Damage Step: You can discard 1 card; this card can attack an opponent's monster once again during this Battle Phase.", [
    move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true }), { do: 'attackTwice', pick: SELF, monstersOnly: true }], { trigger: 'damageStep', dsWhen: 'end', dsRole: 'attacker', dsSelf: {}, boardNeeds: [{ side: 'theirs', min: 1, filter: M }], ...once() })] },
  'Dark Voltanis': { effects: [effect('After 1 Counter Trap Card you control has been activated and has resolved, you can Tribute 1 DARK monster to Special Summon this card from your hand. If this card is Special Summoned in this way, destroy 1 card on the field.', [
    move(pick('monsters', 'mine', { ...M, attribute: 'DARK' }), GY, { cost: true, tribute: true }), summon({ ...SELF, from: ['hand'] }), destroy(pick(['monsters', 'spelltraps'], 'either', CARD), { ifDone: true })], { from: ['hand'], trigger: 'counterTrap' })] },
  'Counter Gem': some(['Send all cards in your Spell & Trap', 'Place as many "Crystal Beast"', 'During the End Phase, destroy all face-up "Crystal Beast"', 'During the End Phase: Destroy all face-up "Crystal Beast"'], [spell('Send all cards in your Spell & Trap Card Zone to the Graveyard. Place as many "Crystal Beast" monsters as possible from your Graveyard in your Spell & Trap Card Zone, face-up, as Continuous Spell Cards.', [
    move(all('spelltraps', 'mine', { ...CARD, notAnyOf: [{ sub: 'Field' }] }), GY), { do: 'placeSpell', crystal: true, pick: pick(GY, 'mine', { ...M, named: 'Crystal Beast' }, { n: 5, upTo: true }), say: 'Place as many "Crystal Beast" monsters as possible from your graveyard face-up in your Spell & Trap Zone' },
    { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', allOf: { kind: 'card', named: 'Crystal Beast' }, say: 'During the End Phase, destroy all face-up "Crystal Beast" cards you control' }])]),
};
