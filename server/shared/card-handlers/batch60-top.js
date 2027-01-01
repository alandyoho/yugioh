// The B.E.S. ships' counters, ATK that goes back, and Summons that come with a limit.
import { SELF, pick, move, summon, destroy, stats, effect, spell, detach, once, some } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };

// "If this card attacks or is attacked, remove 1 counter from it at the end of the Damage Step. If you cannot, destroy it."
const core = [
  effect('At the end of the Damage Step, if this card attacked or was attacked: Remove 1 counter from this card.', [{ do: 'uncounter', n: 1 }], { whenText: 'if this card has finished attacking or being attacked', noResponse: true, ownNeeds: { holdsCounter: true } }),
  effect('At the end of the Damage Step, if this card attacked or was attacked and has no counters: Destroy this card.', [destroy(SELF)], { whenText: 'if this card has finished attacking or being attacked', noResponse: true, ownNeeds: { holdsCounter: false } }),
];
const three = effect('When this card is Normal Summoned: Put 3 counters on it.', [{ do: 'counter', pick: SELF, n: 3 }], { trigger: 'summoned', how: 'normal', noResponse: true });
const BATTLED = 'If this card attacks or is attacked, remove 1 counter';
const CANNOT = 'If you cannot, destroy it';
const PUT = 'When this card is Normal Summoned: Put 3 counters';

export default {
  'B.E.S. Big Core': some(['At the end of the Damage Step, if this card', CANNOT], core),
  'B.E.S. Big Core MK-2': some([BATTLED, CANNOT], core),
  'B.E.S. Crystal Core': some([PUT, BATTLED, CANNOT, 'Once per turn, during your Main Phase, you can change'], [three, ...core,
    effect('Once per turn, during your Main Phase: You can change 1 face-up Attack Position monster your opponent controls to face-up Defense Position.', [{ do: 'position', pick: pick('monsters', 'theirs', { ...UP, attackPosition: true }), to: 'defense' }], { ...MAIN, ...once(3) })]),
  'B.E.S. Tetran': some([PUT, BATTLED, CANNOT, 'Once per turn, you can remove 1 counter'], [three, ...core,
    effect('Once per turn: You can remove 1 counter from this card; destroy 1 Spell or Trap Card on the field.', [{ do: 'uncounter', n: 1, cost: true }, destroy(pick('spelltraps', 'either', CARD))], { ...MAIN, ...once(3) })]),
  'Satellite Cannon': some('At the end of the Damage Step, if this card attacked a monster', [effect('If this card attacked, after damage calculation: Its increased ATK returns to 0.', [
    stats('self', 0, 0, null, { set: { atk: 'dropOwn' }, say: 'Its ATK loses what its own effect gave it' })], { whenText: 'if this card has finished attacking', noResponse: true })]),
  'Ape Fighter': some('If this card does not attack during your turn', [effect('During your End Phase, if this card did not attack this turn: The ATK it gained returns to 0.', [
    stats('self', 0, 0, null, { set: { atk: 'dropOwn' }, say: 'Its ATK loses what its own effect gave it' })], { trigger: 'phase', phase: 'end', turn: 'mine', noResponse: true, ownNeeds: { attackedNow: false } })]),
  'Chaos Goddess': { effects: [effect('Once per turn: You can send 1 LIGHT monster from your hand to the GY, then target 1 Level 5 or higher DARK monster in your GY; Special Summon that monster, but it cannot be used as Synchro Material.', [
    move(pick('hand', 'mine', { ...M, attribute: 'LIGHT' }), GY, cost), summon(pick(GY, 'mine', { ...M, attribute: 'DARK', levelMin: 5 }, { target: true }), null, { noSynchroEver: true })], { ...MAIN, ...once(0) })] },
  'Brotherhood of the Fire Fist - Lion Emperor': { effects: [effect('Once per turn: You can detach 1 Xyz Material from this card, then target 1 FIRE monster in your Graveyard; add that target to your hand, but you cannot Normal or Special Summon it, or a monster with the same name, for the rest of this turn.', [
    detach(1), move(pick(GY, 'mine', { ...M, attribute: 'FIRE' }, { target: true }), 'hand'), { do: 'turnLock', kind: 'noSummonNamed', about: 'lastName', say: "You can't Normal or Special Summon a monster with that name this turn" }], { ...MAIN, ...once(0) })] },
  'Gemini Booster': some('When this card is destroyed while equipped', [spell('When this card is destroyed while equipped and sent to the Graveyard: Select 1 face-up Gemini monster and treat it as an Effect Monster.', [
    { do: 'mark', pick: pick('monsters', 'either', { ...UP, sub: 'Gemini' }), set: { geminiActive: true }, say: 'It is treated as an Effect Monster and gains its effects' }], { from: [GY], whenText: 'when this card is destroyed while equipped and sent to the Graveyard' })]),
};
