// Effects both players carry out, each on their own turn or one after the other, and rules on both players.
import { SELF, pick, target, all, move, summon, destroy, lp, effect, spell, some, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { ...M, faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const XYZ = { ...UP, frame: 'xyz' };
const LEVELED = { ...UP, notFrame: 'xyz' };
const ANY_TIME = { timing: { turn: null, phases: null } };
// Used face-up in a Spell & Trap Zone (an effect is a monster's unless it says so).
const ST = { from: ['spelltraps'] };
const each = (phase, has, more = {}) => ({ ...ST, trigger: 'phase', phase, ...(has ? { turnPlayerHas: has } : {}), ...more });
const turnPlayer = (say, steps) => ({ do: 'turnPlayer', steps, say });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, theirs: true, say, ...more });
const onTop = move(pick(GY, 'mine', CARD, { target: true }), 'deck', { top: true });

export default {
  Ectoplasmer: some('Once per turn, during each player', [effect("Once per turn, during each player's End Phase: The turn player must Tribute 1 face-up monster, and if they do, inflict damage to their opponent equal to half its original ATK.", [
    turnPlayer('The turn player Tributes 1 face-up monster and inflicts half its original ATK as damage', [
      move(pick('monsters', 'mine', UP), GY, { tribute: true }), lp('opponent', 0, { equalTo: 'atk', original: true, half: true, sign: -1, needsPick: true })])], each('end', UP))]),
  Unification: some('Once per turn, during each player', [effect("Once per turn, during each player's Standby Phase: The turn player declares a Level from among the face-up monsters they control, then sends all face-up monsters they control with a different Level to the Graveyard.", [
    turnPlayer('The turn player keeps one Level of their face-up monsters and sends the others to the graveyard', [
      { do: 'choose', pick: pick('monsters', 'mine', LEVELED), say: 'Choose a monster: its Level is the one you keep' }, move(all('monsters', 'mine', LEVELED, { notLevelOfLast: true }), GY, { say: 'Send your face-up monsters with a different Level to the graveyard' })])], each('standby', LEVELED))]),
  'Sargasso the D.D. Battlefield': some(['Each time a monster is Xyz Summoned', "During each player's End Phase"], [['mine', 'me'], ['theirs', 'opponent']].map(([turn, who]) => (
    effect("During each player's End Phase, the turn player takes 500 damage if they control a face-up Xyz Monster.", [lp(who, -500, { unlessGrave: 'Sargasso Lighthouse' })], each('end', XYZ, { turn }))))),
  'Aerial Recharge': some("During each player's End Phase", [
    effect('During each player\'s End Phase: Tribute 1 Token or "Mecha Phantom Beast" monster.', [move(pick('monsters', 'mine', { ...M, anyOf: [{ frame: 'token' }, { named: 'Mecha Phantom Beast' }] }), GY, { tribute: true, say: 'Tribute 1 Token or "Mecha Phantom Beast" monster' })], each('end', null, { choice: 'keep', noResponse: true })),
    effect("During each player's End Phase: Send this card to the Graveyard.", [move({ ...SELF, from: ['spelltraps'] }, GY)], each('end', null, { choice: 'keep', noResponse: true }))]),
  'Amazoness Scouts': some("During either player's turn", [effect('During either player\'s turn: You can Tribute this card; this turn, face-up "Amazoness" monsters you control cannot be targeted by monster effects, and cannot be destroyed by card effects.', [
    move(SELF, GY, { cost: true, tribute: true }), { do: 'mark', pick: all('monsters', 'mine', { ...UP, named: 'Amazoness' }), set: { scoutedTurn: 'turn' }, say: 'Your "Amazoness" monsters can\'t be targeted by monster effects or destroyed by card effects this turn' }], ANY_TIME)]),
  'Crashbug Road': { effects: [spell('Each player can Special Summon 1 monster from their hand with the same Level as 1 face-up Level 4 or lower monster they control.', [
    summon(pick('hand', 'mine', M, { levelOfMine: 4 }), null, { optional: true }),
    { do: 'theirStep', theyMay: true, step: summon(pick('hand', 'mine', M, { levelOfMine: 4 }), null), say: 'Your opponent can do the same' }])] },
  'Emperor Sem': some('Each time you Tribute Summon', [effect('Each time you Tribute Summon a monster, each player can target 1 card from their Graveyard; return that target to the top of their Deck.', [
    { ...onTop, optional: true }, { do: 'theirStep', theyMay: true, step: onTop, say: 'Your opponent can return 1 card from their Graveyard to the top of their Deck' }], { trigger: 'otherSummoned', watched: { side: 'mine', how: ['normal'], filter: { ...M, tributeSummoned: true } } })]),
  'Power Tool Mecha Dragon': some('Once per turn, during either', [effect("Once per turn, during either player's turn: You can target 1 appropriate face-up Equip Card on the field; equip that target to this card.", [
    { do: 'reequip', to: 'self', say: 'Equip 1 face-up Equip Card on the field to this card' }], { ...once(), ...ANY_TIME })]),
  'Vylon Stigma': some('Once per turn, during either', [effect('Once per turn, during either player\'s turn: You can target 1 face-up "Vylon" Equip Card you control and 1 appropriate face-up monster; equip the first target to the second target.', [
    { do: 'reequip', side: 'mine', filter: { ...CARD, named: 'Vylon' }, say: 'Equip 1 "Vylon" Equip Card you control to another monster' }], { ...once(), ...ANY_TIME })]),
  'Cocoon Rebirth': some('You can Tribute 1 face-up', [effect('You can Tribute 1 face-up "Chrysalis" monster you control to Special Summon 1 "Neo-Spacian" monster written in the card text of that card from either player\'s Graveyard.', [
    move(pick('monsters', 'mine', { ...UP, named: 'Chrysalis' }), GY, { cost: true, tribute: true }), summon(pick(GY, 'either', M, { namedInLast: 'Neo-Spacian' }))], { ...ST, timing: { turn: 'mine', phases: ['main1', 'main2'] } })]),
  'Mesmeric Control': { effects: [spell("During your opponent's next turn after you activate this card, your opponent cannot change the battle positions of monsters, except with a card effect.", [
    lock('noPositionChange', "Your opponent can't change battle positions during their next turn", { turns: ['theirNext'] })])] },
  Searchlightman: some('FLIP: Your opponent cannot Set', [effect('FLIP: Your opponent cannot Set (or flip face-down) any cards for the rest of this turn.', [lock('noSet', "Your opponent can't Set cards this turn")], { trigger: 'flip' })]),
  'Final Inzektion': { effects: [spell('Send 5 face-up "Inzektor" cards you control to the Graveyard; destroy all cards your opponent controls, also, during the Battle Phase of this turn, your opponent cannot activate monster effects that activate in the hand or Graveyard.', [
    move(pick(['monsters', 'spelltraps'], 'mine', { ...CARD, faceUp: true, named: 'Inzektor' }, { n: 5 }), GY, { cost: true }), destroy(all(['monsters', 'spelltraps'], 'theirs', CARD)),
    lock('noHandGraveMonsters', "Your opponent can't activate monster effects in the hand or Graveyard during this Battle Phase", { extra: { phase: 'battle' } })])] },
};
