// The simpler cards left of the next 400 (January 2027): one short effect each. Their lasting halves
// are in shared/simple-rules.js.
import { some, SELF, pick, target, all, move, summon, destroy, stats, lp, effect, spell, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const FIELD = ['monsters', 'spelltraps'];
const discard = (n = 1, filter = CARD) => move(pick('hand', 'mine', filter, { n }), 'graveyard', { cost: true, discard: true });
const lock = (kind, say, more = {}) => ({ do: 'turnLock', kind, say, ...more });
const die = { do: 'die', unless: [] };
const coin = { do: 'coin', times: 1, atLeast: 1, wrong: true };
const on = (faces, step) => ({ ...step, ifRoll: faces });
const have = (filter, min = 1, more = {}) => [{ side: 'mine', min, filter, ...more }];
const standby = { trigger: 'phase', phase: 'standby', turn: 'mine' };
// Allure Queen LV3, LV5, LV7: a monster of theirs is equipped to her, and she becomes the next one.
const allure = (words, filter, next, needs) => ({ effects: [
  effect(`Once per turn, during your Main Phase: You can select 1 ${words} on your opponent's side of the field and equip it to this card.`, [{ do: 'equipTo', pick: pick('monsters', 'theirs', { ...(words === 'monster' ? { kind: 'monster' } : UP), ...filter }) }], { ...once(0), ownNeeds: { noEquipHeld: true, ...(needs || {}) } }),
  ...(next ? [effect(`During your Standby Phase, by sending this card to the Graveyard while it's equipped due to its effect: Special Summon 1 "${next}" from your hand or Deck.`, [move(SELF, 'graveyard', { cost: true }), summon(pick(['hand', 'deck'], 'mine', { kind: 'monster', names: [next] }))], { ...standby, ownNeeds: { equipHeld: true } })] : []),
] });

export default {
  'Chaos King Archfiend': { effects: [effect('When this card declares an attack: You can switch the current ATK and DEF of all face-up monsters your opponent controls, until the end of the Battle Phase.', [
    { do: 'stats', pick: all('monsters', 'theirs', UP), atk: 0, def: 0, set: { atk: 'swapNow', def: 'swapNow' }, until: 'battlePhase', say: 'Switch the ATK and DEF of all face-up monsters your opponent controls until the end of the Battle Phase' }], { trigger: 'attacks' })] },
  'Abare Ushioni': { effects: [effect('Once per turn: You can toss a coin and call it. Called right, inflict 1000 damage to your opponent; called wrong, you take 1000 damage.', [coin, lp('opponent', -1000, { coinRight: true }), lp('me', -1000, { coinWrong: true })], once())] },
  Dicephoon: { effects: [spell('Roll a six-sided die. 2, 3, or 4: Destroy 1 Spell/Trap on the field. 5: Destroy 2 Spells/Traps on the field. 1 or 6: You take 1000 damage.', [die,
    on([2, 3, 4], destroy(pick('spelltraps', 'either', CARD, { notSelf: true }))), on([5], destroy(pick('spelltraps', 'either', CARD, { n: 2, notSelf: true }))), on([1, 6], lp('me', -1000))])] },
  'Dangerous Machine Type-6': { effects: [effect('During each of your Standby Phases: Roll a six-sided die and apply the result.', [die,
    on([1], move(pick('hand', 'mine', CARD), 'graveyard', { discard: true })), on([2], { do: 'theirStep', step: move(pick('hand', 'mine', CARD), 'graveyard', { discard: true }) }), on([3], { do: 'draw', n: 1 }), on([4], { do: 'drawTheirs', n: 1 }),
    on([5], destroy(pick('monsters', 'theirs', M))), on([6], destroy({ ...SELF, from: ['spelltraps'] }))], { from: ['spelltraps'], ...standby })] },
  'Golden Ladybug': { effects: [effect('During your Standby Phase: You can reveal this card in your hand, and it will remain revealed until the end of this turn; gain 500 LP.', [{ do: 'show', what: 'self', cost: true, say: 'Reveal this card until the end of this turn' }, lp('me', 500)], { from: ['hand'], ...standby, ...once() })] },
  'Heavy Slump': { effects: [spell('If your opponent has 8 or more cards in their hand: They shuffle their entire hand into the Deck, then draw 2 cards.', [move(all('hand', 'theirs', CARD), 'deck'), { do: 'drawTheirs', n: 2 }], { handNeeds: { theirs: 8 } })] },
  'Altar for Tribute': { effects: [spell('Select 1 monster on your side of the field and send it to the Graveyard. Increase your Life Points by an amount equal to the original ATK of the monster.', [move(pick('monsters', 'mine', M), 'graveyard'), lp('me', 0, { highestOfLast: 1, say: 'Gain LP equal to its original ATK' })])] },
  'Machina Force': some('You can send this card you control to the GY, then target 1 "Machina Soldier"', [effect('You can send this card you control to the GY, then target 1 "Machina Soldier", "Machina Sniper", and "Machina Defender" in your GY; Special Summon those targets.', [
    move(SELF, 'graveyard', { cost: true }), ...['Machina Soldier', 'Machina Sniper', 'Machina Defender'].map((n) => summon(pick('graveyard', 'mine', { kind: 'monster', names: [n] }, { target: true })))],
  { boardNeeds: ['Machina Soldier', 'Machina Sniper', 'Machina Defender'].map((n) => ({ side: 'mine', pile: 'graveyard', min: 1, filter: { kind: 'monster', names: [n] } })) })]),
  'Fossil Excavation': { effects: [spell('Discard 1 card, then target 1 Dinosaur monster in your Graveyard; Special Summon that target with its effects negated. When one of the two leaves the field, so does the other.', [discard(), summon(pick('graveyard', 'mine', { kind: 'monster', race: 'Dinosaur' }, { target: true }), null, { bond: true, negateSummoned: true })])] },
  "Harpie's Pet Baby Dragon": { effects: [effect('While you control 3 or more other "Harpie" monsters, once per turn: You can target 1 card your opponent controls; destroy that target.', [destroy(pick(FIELD, 'theirs', CARD, { target: true }))],
    { ...once(), boardNeeds: have({ ...UP, named: 'Harpie', notNames: ["Harpie's Pet Baby Dragon"] }, 3) })] },
  'Ancient Gear Cannon': { effects: [effect('You can Tribute this card; inflict 500 damage to your opponent, and neither player can activate Trap Cards during the Battle Phase of this turn.', [move(SELF, 'graveyard', { cost: true, tribute: true }), lp('opponent', -500),
    lock('noTraps', "Neither player can activate Trap Cards during this turn's Battle Phase", { extra: { both: true, phase: 'battle' } })])] },
  'Triangle Ecstasy Spark': { effects: [spell('Until the end of this turn, the ATK of all "Harpie Lady Sisters" on the field becomes 2700. Your opponent cannot activate Trap Cards, and all their Trap effects on the field are negated.', [
    { do: 'stats', pick: all('monsters', 'either', { ...UP, names: ['Harpie Lady Sisters'] }), atk: 0, def: 0, set: { atk: 2700 }, until: 'turn' },
    lock('noTraps', "Your opponent can't activate Trap Cards this turn", { theirs: true }), lock('trapStun', "Negate your opponent's Trap effects on the field this turn", { theirs: true, extra: { oneSide: true } })])] },
  'Absolute End': { effects: [spell("Activate only during your opponent's turn. This turn, the attacks from your opponent's monsters become direct attacks.", [{ do: 'attackDirect', pick: all('monsters', 'theirs', M) }, lock('directOnly', "Your opponent's attacks can only be direct this turn", { theirs: true })], { timing: { turn: 'opponent', phases: ['draw', 'standby', 'main1', 'battle'] } })] },
  'Fabled Raven': { effects: [effect('Once per turn: You can discard any number of cards; this card gains 1 Level and 400 ATK for each, until the end of this turn.', [
    move(pick('hand', 'mine', CARD, { n: 60, upTo: true }), 'graveyard', { discard: true }), { do: 'level', pick: SELF, by: 1, perMoved: true, untilEndPhase: true }, stats('self', 400, 0, 'turn', { perMoved: true })], once())] },
  'Morphtronic Scopen': { effects: [effect('While in Attack Position, once per turn: You can Special Summon 1 Level 4 "Morphtronic" monster from your hand. Destroy it during the End Phase.', [
    summon(pick('hand', 'mine', { kind: 'monster', named: 'Morphtronic', level: 4 })), { do: 'later', at: 'end', thisTurn: true, kind: 'destroy', say: 'Destroy it during the End Phase' }], { turnNeeds: { selfAttack: true }, ...once() })] },
  'Tour of Doom': { effects: [effect("During your opponent's Standby Phase: Toss a coin. Heads: Your opponent cannot Normal Summon or Flip Summon until the End Phase. Tails: You cannot Normal Summon or Flip Summon during your next turn.", [coin,
    lock('noNormalSummon', "Your opponent can't Normal Summon or Flip Summon this turn", { theirs: true, coinRight: true }), lock('noNormalSummon', "You can't Normal Summon or Flip Summon during your next turn", { turns: ['myNext'], coinWrong: true })],
  { from: ['spelltraps'], trigger: 'phase', phase: 'standby', turn: 'theirs' })] },
  'Ghostrick Night': some('When this card in your possession is destroyed by your opponent', [effect("When this card in your possession is destroyed by your opponent's card and sent to your Graveyard: Your opponent cannot declare attacks for the rest of this turn.", [
    lock('noAttack', "Your opponent can't declare attacks for the rest of this turn", { theirs: true, extra: { imposed: true } })], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, byOpponent: true })]),
  'Giant Kozaky': some('If this face-up card is destroyed, inflict damage equal to the original ATK', ['mine', 'theirs'].map((heldBy) => effect('If this face-up card is destroyed: Its controller takes damage equal to its original ATK.', [lp(heldBy === 'mine' ? 'me' : 'opponent', -2500)], { from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, leftUp: true, noResponse: true, heldBy }))),
  'Dverg of the Nordic Alfar': some('After you Normal Summon this card, you can Normal Summon 1 "Nordic" monster', [effect('When this card is Normal Summoned: You can Normal Summon 1 "Nordic" monster this turn, in addition to your Normal Summon/Set.', [{ do: 'bonusNormal', name: 'Nordic' }], { trigger: 'summoned', how: 'normal' })]),
  'Allure Queen LV3': allure('Level 3 or lower monster', { levelMax: 3 }, 'Allure Queen LV5'),
  'Allure Queen LV5': allure('Level 5 or lower monster', { levelMax: 5 }, 'Allure Queen LV7', { summonedBy: 'Allure Queen LV3' }),
  'Allure Queen LV7': allure('monster', {}, null, { summonedBy: 'Allure Queen LV5' }),
};
