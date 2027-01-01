// Effects the opponent can stop by paying, revealing or discarding, and locks on their next plays.
import { SELF, pick, target, all, battled, move, summon, destroy, lp, detach, effect, spell, some, once, DECLARED } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const cost = { cost: true };
const same = { sameTarget: true };
const stop = (act, more = {}) => ({ do: 'theyMayStop', act, ...more });
const paid = stop('pay', { amount: 1000, say: 'Your opponent can pay 1000 LP to negate this effect' });
const discarded = stop('discard', { say: 'Your opponent can discard 1 card to negate this effect' });
const reveal = (kind, word) => stop('reveal', { filter: { kind }, say: `Your opponent can reveal 1 ${word} in their hand to negate this effect` });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, theirs: true, say, ...more });
const byFoe = { from: [GY], whenText: "if this card is destroyed by your opponent's card and sent to the Graveyard" };
const kills = { trigger: 'battleKill' };
const theyMill = (from) => move(pick('deck', 'mine', { kind: DECLARED }), GY, from);

export default {
  'Number 44: Sky Pegasus': some('Once per turn: You can detach', [effect('Once per turn: You can detach 1 material from this card, then target 1 face-up monster your opponent controls; destroy it, unless your opponent pays 1000 LP.', [
    detach(), { do: 'choose', pick: target('theirs') }, paid, destroy(target('theirs'), same)], once())]),
  'Dark Spirit Art - Greed': { effects: [spell('Tribute 1 DARK monster; draw 2 cards. Your opponent can negate this effect by revealing 1 Spell Card in their hand.', [
    move(pick('monsters', 'mine', { ...M, attribute: 'DARK' }), GY, { cost: true, tribute: true }), reveal('spell', 'Spell'), { do: 'draw', n: 2 }])] },
  'Jurrac Gallim': some('When this card is destroyed by battle', [effect('When this card is destroyed by battle and sent to the Graveyard: Your opponent can discard 1 card, otherwise destroy the monster that destroyed this card.', [
    discarded, destroy(battled())], { from: [GY], whenText: 'when this card is destroyed by battle and sent to the Graveyard' })]),
  'Ambitious Gofer': some('Once per turn: You can target up to 2', [effect('Once per turn: You can target up to 2 monsters your opponent controls; destroy them, unless your opponent reveals 1 monster in their hand.', [
    { do: 'choose', pick: pick('monsters', 'theirs', M, { n: 2, upTo: true, target: true }) }, reveal('monster', 'monster'), destroy(pick('monsters', 'theirs', M, { n: 2, upTo: true, target: true }), same)], { ...once(), ...MAIN })]),
  'Spiritual Light Art - Hijiri': some('Tribute 1 LIGHT monster', [spell('Tribute 1 LIGHT monster to target 1 banished monster; Special Summon it, unless your opponent reveals 1 Trap Card in their hand.', [
    move(pick('monsters', 'mine', { ...M, attribute: 'LIGHT' }), GY, { cost: true, tribute: true }), { do: 'choose', pick: pick('banished', 'either', M, { target: true }) }, reveal('trap', 'Trap'),
    summon(pick('banished', 'either', M, { target: true }), null, same)])]),
  'Dark Scheme': some('Your opponent can discard 1 card', [spell('Both players discard 2 cards, then draw 2 cards, unless your opponent discards 1 card.', [
    discarded, move(pick('hand', 'mine', CARD, { n: 2 }), GY, { discard: true }), move(pick('hand', 'theirs', CARD, { n: 2, theirChoice: true }), GY, { discard: true }), { do: 'draw', n: 2 }, { do: 'drawTheirs', n: 2 }])]),
  'Battle Break': some("When an opponent's monster declares", [spell("When an opponent's monster declares an attack: Destroy it, then end the Battle Phase, unless your opponent reveals 1 monster in their hand.", [
    reveal('monster', 'monster'), destroy({ attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false }), { do: 'endBattle' }], { trigger: 'attackDeclared' })]),
  'Evigishki Tetrogre': some('Once per turn: You can declare 1 card type', [effect('Once per turn: You can declare Monster, Spell or Trap; both players send 1 card of that type from their Deck to the Graveyard, unless your opponent discards 1 card.', [
    { do: 'declare', what: 'kind', say: 'Declare Monster, Spell or Trap' }, discarded, theyMill(), { do: 'theirStep', step: theyMill(), say: 'Your opponent sends 1 card of that type from their Deck to the graveyard' }], { ...once(), ...MAIN })]),
  // Without this, the reader offered the destruction as an effect you activate.
  'Dark Coffin': { effects: [effect('When this face-down card is destroyed and sent to the Graveyard: Your opponent discards 1 random card, or destroys 1 monster they control (their choice).', [
    { do: 'theyChoose', options: ['Discard 1 random card', 'Destroy 1 monster you control'], steps: [move(pick('hand', 'theirs', CARD, { random: true }), GY, { discard: true }), destroy(pick('monsters', 'theirs', M, { theirChoice: true }))], say: 'Your opponent discards 1 random card or destroys 1 of their monsters' }],
  { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, fromSet: true })] },
  'Sonic Jammer': some('FLIP: Your opponent cannot activate', [effect('FLIP: Your opponent cannot activate Spell Cards until the end of the next turn.', [
    lock('noSpells', "Your opponent can't activate Spell Cards until the end of the next turn", { turns: [0, 1] })], { trigger: 'flip' })]),
  'Sage of Silence': some('If this card destroys', [effect("If this card destroys an opponent's monster by battle, your opponent cannot activate Spell Cards during the next turn.", [lock('noSpells', "Your opponent can't activate Spell Cards during the next turn", { turns: [1] })], kills)]),
  'Sage of Stillness': some('If this card destroys', [effect("If this card destroys an opponent's monster by battle, your opponent cannot activate Trap Cards during the next turn.", [lock('noTraps', "Your opponent can't activate Trap Cards during the next turn", { turns: [1] })], kills)]),
  Wattfox: some('If this card is destroyed by your opponent', [effect("If this card is destroyed by your opponent's card, your opponent cannot Special Summon or activate cards or effects for the rest of this turn.", [
    lock('noSpecialSummon', "Your opponent can't Special Summon this turn"), lock('noOtherActivations', "Your opponent can't activate cards or effects this turn")], byFoe)]),
  Wattlemur: some('If this card in its owner', [effect("If this card in your possession is destroyed by your opponent's card: Your opponent cannot conduct their Battle Phase during their next turn.", [
    lock('noBattlePhase', 'Your opponent skips their next Battle Phase', { turns: ['theirNext'] })], { from: [GY], whenText: "if this card in your possession is destroyed by your opponent's card and sent to the Graveyard" })]),
  'Blue Dragon Ninja': some('Once per turn, during either', [effect('Once per turn, during either player\'s turn: You can discard 1 "Ninja" monster and 1 "Ninjitsu Art" card to target 1 face-up monster your opponent controls; negate its effects this turn, also it cannot attack.', [
    move(pick('hand', 'mine', { ...M, named: 'Ninja' }), GY, { cost: true, discard: true }), move(pick('hand', 'mine', { ...CARD, named: 'Ninjitsu Art' }), GY, { cost: true, discard: true }),
    { do: 'negate', pick: target('theirs'), untilEndOfTurn: true, noAttack: true }], { ...once(), timing: { turn: null, phases: null } })]),
  'Abyss Warrior': some('Once per turn: You can discard 1 WATER', ['top', 'bottom'].map((end) => effect(`Once per turn: You can discard 1 WATER monster, then target 1 monster in either player's Graveyard; return it to the ${end} of the Deck.`, [
    move(pick('hand', 'mine', { ...M, attribute: 'WATER' }), GY, { cost: true, discard: true }), move(pick(GY, 'either', M, { target: true }), 'deck', { [end]: true })], { ...once(0), ...MAIN, choice: 'end' }))),
  'Aurora Paragon': some('When another monster is Normal Summoned', [effect('When another monster is Normal Summoned, destroy this card.', [destroy(SELF)], { trigger: 'otherSummoned', watched: { how: ['normal'], filter: M } })]),
  'Jurrac Dino': some("Once during each player's End Phase", [effect('During the End Phase, if this card destroyed a monster by battle this turn: You can Tribute 1 "Jurrac" monster; draw 2 cards.', [
    move(pick('monsters', 'mine', { ...M, named: 'Jurrac' }), GY, { cost: true, tribute: true }), { do: 'draw', n: 2 }], { trigger: 'phase', phase: 'end', killed: true, ...once() })]),
};
