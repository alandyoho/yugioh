// Cards nobody had started: reactions to activations and Summons, and effects made of steps the app already has.
import { SELF, pick, target, all, battled, move, summon, destroy, lp, effect, spell, once } from './kit.js';

const M = { kind: 'monster' };
const UP = { kind: 'monster', faceUp: true };
const CARD = { kind: 'card' };
const GY = 'graveyard';
const cost = { cost: true };
const MAIN = { timing: { turn: 'mine', phases: ['main1', 'main2'] } };
const inHand = { ...SELF, from: ['hand'] };
const inGrave = (filter = M) => ({ ...battled(filter), from: [GY] });
const discard = move(pick('hand', 'mine', CARD), GY, { cost: true, discard: true });
const mark = (p, set, say, more = {}) => ({ do: 'mark', pick: p, set, say, ...more });
const control = (min, filter) => ({ side: 'mine', min, filter: { ...UP, ...filter } });
const reactor = (kind) => ({ effects: [effect(`Once per turn, when your opponent activates a ${kind} Card, you can destroy the ${kind} Card and inflict 800 damage to your opponent.`, [
  destroy(pick('spelltraps', 'theirs', { ...CARD, gained: true }), { say: `Destroy that ${kind} Card` }), lp('opponent', -800)], { whenText: `when your opponent activates a ${kind} Card, which this card can destroy`, ...once() })] });

export default {
  'Trap Reactor Y FI': reactor('Trap'),
  'Spell Reactor RE': reactor('Spell'),
  'Jar Turtle': { effects: [effect('Each time "Jar of Greed" is activated, draw 1 card.', [{ do: 'draw', n: 1 }], { whenText: 'when a "Jar of Greed" Trap Card is activated by either player', noResponse: true })] },
  'Goblin Fan': { effects: ['your opponent Flip Summons', 'you Flip Summon'].map((who) => spell('When a Level 2 or lower monster is Flip Summoned, destroy it.', [
    destroy(battled())], { whenText: `when ${who} a Level 2 or lower monster`, noResponse: true })) },
  'Dragon Laser': { effects: [spell('Send 1 "Trigon" equipped to a face-up "Delta Tri" you control to the Graveyard, and destroy all monsters your opponent controls.', [
    move(pick('spelltraps', 'mine', { ...CARD, names: ['Trigon'], faceUp: true, wearer: 'Delta Tri' }), GY, cost), destroy(all('monsters', 'theirs', M))], { boardNeeds: [control(1, { names: ['Delta Tri'] })] })] },
  'Steelswarm Gatekeeper': { effects: [effect('If a "Steelswarm" monster is Tribute Summoned face-up while this card is face-up on the field, you can Normal Summon or Set 1 monster in addition to your Normal Summon or Set that turn.', [
    { do: 'bonusNormal', name: '', say: 'You can Normal Summon or Set 1 more monster this turn' }], { whenText: 'when you Tribute Summon a "Steelswarm" monster' })] },
  'Creature Seizure': { effects: [spell('Each player gives their opponent control of 1 of their monsters. You must choose a face-up Normal Monster.', [
    { do: 'choose', pick: pick('monsters', 'mine', { ...UP, frame: 'normal' }) }, { do: 'swapControl', withLast: true, noPosition: true, pick: pick('monsters', 'theirs', M, { theirChoice: true }), say: 'Switch control of it with 1 monster your opponent chooses' }], { boardNeeds: [control(1, { frame: 'normal' }), { side: 'theirs', min: 1, filter: M }] })] },
  'R-Genex Accelerator': { effects: [effect('When a "Genex" monster is added from your Deck to your hand, you can reveal that monster to Special Summon it.', [
    summon(pick('hand', 'mine', { ...M, named: 'Genex', gained: true }))], { whenText: 'when a "Genex" monster is added from your Deck to your hand' })] },
  'Naturia Beetle': { effects: [effect('Switch the original ATK and DEF of this card each time a Spell Card is activated.', [
    { do: 'stats', atk: 0, def: 0, until: null, pick: SELF, set: { atk: 'swapKept' } }], { whenText: 'when a Spell Card is activated', noResponse: true })] },
  'Trojan Blast': { effects: [spell("Activate only when an opponent's card effect shifts control of a monster from your side of the field to theirs. Destroy that 1 monster and inflict damage to your opponent equal to its ATK.", [
    destroy(battled()), lp('opponent', 0, { equalTo: 'atk', sign: -1, ifDone: true, say: 'Inflict damage equal to its ATK' })], { whenText: 'when your opponent gains control of a monster you controlled' })] },
  'Morphtronic Mix-up': { effects: [spell('If you control 2 or more face-up "Morphtronic" monsters, select 2 cards your opponent controls. Destroy 1 card of your opponent\'s choice from those 2.', [
    { do: 'choose', pick: pick(['monsters', 'spelltraps'], 'theirs', CARD, { n: 2, target: true }) }, destroy(pick(['monsters', 'spelltraps'], 'theirs', CARD, { amongLast: true, theirChoice: true }), { say: 'Destroy the 1 your opponent chooses' })], { boardNeeds: [control(2, { named: 'Morphtronic' })] })] },
  'Synchro Control': { effects: [spell('Activate only if you have no Synchro Monsters on your side of the field or in your Graveyard. Pay 1000 Life Points and select 1 face-up Synchro Monster your opponent controls. Take control of it until the End Phase of your turn.', [
    lp('me', -1000, cost), move(target('theirs', { frame: 'synchro' }), 'field', { control: true, untilMyEnd: true, say: "Take control of 1 Synchro Monster until your turn's End Phase" })], { boardNeeds: [{ side: 'mine', none: true, filter: { ...M, frame: 'synchro' } }, { pile: GY, none: true, filter: { ...M, frame: 'synchro' } }] })] },
  'Necro Linker': { effects: [effect('You can Tribute this card to select 1 "Synchron" Tuner monster in your Graveyard. Special Summon that monster. It cannot be used as a Synchro Material Monster this turn.', [
    move(SELF, GY, { cost: true, tribute: true }), summon(pick(GY, 'mine', { ...M, named: 'Synchron', sub: 'Tuner' }, { target: true }), null, { noSynchroNow: true })], MAIN)] },
  'Fabled Topi': { effects: [effect('If your opponent has 2 or more cards in their hand than you do: You can reveal 1 "Fabled" monster in your hand and Tribute this face-up card, then target 2 Spell/Trap Cards your opponent controls; destroy those targets.', [
    { do: 'choose', reveal: true, cost: true, pick: pick('hand', 'mine', { ...M, named: 'Fabled' }), say: 'Reveal 1 "Fabled" monster in your hand' }, move(SELF, GY, { cost: true, tribute: true }),
    destroy(pick('spelltraps', 'theirs', CARD, { n: 2, target: true }))], { ...MAIN, boardNeeds: [{ theirHandMore: 2 }] })] },
  'Infernity Reflector': { effects: [spell('Activate only by discarding all the cards in your hand when an "Infernity" monster you control is destroyed by battle and sent to the Graveyard. Special Summon that monster from your Graveyard, and inflict 1000 damage to your opponent.', [
    move(all('hand', 'mine', CARD), GY, { cost: true, discard: true }), summon(inGrave()), lp('opponent', -1000)], { boardNeeds: [{ handMin: 1 }], whenText: 'when an "Infernity" monster you control is destroyed by battle and sent to your Graveyard (choose that monster)' })] },
  Wingtortoise: { effects: ['Fish', 'Sea Serpent', 'Aqua'].map((race) => effect('When a face-up Fish, Sea Serpent, or Aqua-Type monster(s) you control is banished: You can Special Summon this card from your hand or Graveyard.', [
    summon({ ...SELF, from: ['hand', GY] })], { from: ['hand', GY], choice: 'tortoise', whenText: `when a face-up ${race}-Type monster you control is banished` })) },
  'Power Break': { effects: [spell('Activate only while you control a face-up "Power Tool Dragon". Return up to 3 Equip Cards on your side of the field and/or in your Graveyard to the Deck, and inflict 500 damage for each.', [
    move(pick(['spelltraps', GY], 'mine', { kind: 'spell', sub: 'Equip' }, { n: 3, upTo: true }), 'deck'), lp('opponent', -500, { per: { moved: true, text: 'card returned' }, ifDone: true })], { boardNeeds: [control(1, { names: ['Power Tool Dragon'] })] })] },
  'Gallis the Star Beast': { effects: [effect('You can reveal this card in your hand; send the top card of your Deck to the Graveyard, then, if it was a monster, inflict damage equal to its Level x 200 and Special Summon this card, otherwise destroy this card.', [
    { do: 'mill', n: 1 }, lp('opponent', 0, { levelTimes: -200, ifLastIs: M, say: 'If it was a monster, inflict damage equal to its Level x 200' }),
    summon(inHand, null, { ifLastIs: M, say: 'If it was a monster, Special Summon this card' }), move(inHand, GY, { ifLastIs: { kind: 'spelltrap' }, destroy: true, say: 'If it was not a monster, destroy this card' })], { from: ['hand'], ...MAIN })] },
  'Spell Calling': { effects: [spell('When this face-down card is destroyed and sent to the Graveyard by the effect of a Spell or Trap Card controlled by your opponent, Set 1 Quick-Play Spell Card from your Deck after showing it to your opponent.', [
    { do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spell', sub: 'Quick-Play' }), say: 'Set 1 Quick-Play Spell from your Deck' }], { from: [GY], trigger: 'graveyard', fromField: true, destroyed: true, fromSet: true, byOpponent: true })] },
  'Brotherhood of the Fire Fist - Wolf': { effects: [
    effect('If this card is flipped face-up: You can Set 1 "Fire Formation" Trap Card directly from your Deck.', [{ do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'trap', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Trap from your Deck' }], { trigger: 'flip' }),
    effect('If this card was Flip Summoned, you can also Set 1 "Fire Formation" Spell Card directly from your Deck.', [{ do: 'placeSpell', set: true, pick: pick('deck', 'mine', { kind: 'spell', named: 'Fire Formation' }), say: 'Set 1 "Fire Formation" Spell from your Deck' }], { trigger: 'summoned', how: 'flip' })] },
  'Bujingi Ibis': { effects: [effect('During your Main Phase 1: You can send this card from your hand to the Graveyard, then target 1 "Bujin" monster you control; this turn, if it attacks a Defense Position monster, inflict piercing battle damage.', [
    move(inHand, GY, cost), mark(target('mine', { named: 'Bujin' }), { pierceTurn: 'turn' }, 'It inflicts piercing battle damage this turn')], { from: ['hand'], timing: { turn: 'mine', phases: ['main1'] } })] },
  'Metabo Globster': { effects: [effect('When you Tribute this card for the Tribute Summon of a DARK monster, Special Summon 3 "Metabo Tokens" (Fiend/DARK/Level 1/ATK 0/DEF 0) in Defense Position. These Tokens cannot be Tributed for a Tribute Summon.', [
    { do: 'token', n: 3, side: 'mine', token: { name: 'Metabo Token', race: 'Fiend', attribute: 'DARK', level: 1, atk: 0, def: 0 }, position: 'defense', noTributeSummon: true }], { from: [GY], noResponse: true, whenText: 'when a DARK monster is Tribute Summoned by Tributing this card' })] },
  "Koa'ki Meiru Hydro Barrier": { effects: [spell('You can return 1 "Iron Core of Koa\'ki Meiru" from your hand to the top of the Deck. If you do, the effects of all face-up Effect Monsters are negated until the Standby Phase of your next turn, except "Koa\'ki Meiru" monsters.', [
    move(pick('hand', 'mine', { ...CARD, names: ["Iron Core of Koa'ki Meiru"] }), 'deck', { top: true }), { do: 'negate', pick: all('monsters', 'either', { ...UP, exceptNamed: "Koa'ki Meiru" }), untilEndOfTurn: true, turns: 1, ifDone: true }])] },
  'Lancer Archfiend': { effects: [effect("Once per turn, when your monster declares an attack on your opponent's Defense Position monster: During that battle, that monster inflicts piercing battle damage.", [
    mark(battled(), { pierceTurn: 'turn' }, 'That monster inflicts piercing battle damage')], { ...once(), whenText: 'when a monster you control declares an attack on a Defense Position monster' })] },
  'Dragunity Primus Pilus': { effects: [effect('When this card is Normal or Special Summoned, you can select 1 face-up Winged Beast-Type "Dragunity" monster you control. Equip it with 1 Level 3 or lower Dragon-Type "Dragunity" monster from your Deck.', [
    { do: 'choose', pick: target('mine', { race: 'Winged Beast', named: 'Dragunity' }) }, { do: 'equipTo', onLast: true, pick: pick('deck', 'mine', { ...M, race: 'Dragon', named: 'Dragunity', levelMax: 3 }), say: 'Equip it with 1 Level 3 or lower Dragon-Type "Dragunity" monster from your Deck' }], { trigger: 'summoned', how: 'any' })] },
  'Worm Ugly': { effects: [effect('When you Tribute Summon a Reptile-Type "Worm" monster by Tributing this card, you can Special Summon this card from your Graveyard to your opponent\'s side of the field, in face-up Attack Position.', [
    summon({ ...SELF, from: [GY] }, 'attack', { toTheirs: true })], { from: [GY], whenText: 'when a Reptile-Type "Worm" monster is Tribute Summoned by Tributing this card' })] },
  'Evolutionary Bridge': { effects: [spell('When a monster you control is targeted for an attack: Target 1 "Evoltile" monster in your Graveyard; Special Summon that target, then switch the attack target to that monster.', [
    summon(pick(GY, 'mine', { ...M, named: 'Evoltile' }, { target: true })), { do: 'redirectAttack', pick: pick('monsters', 'mine', { ...M, named: 'Evoltile', arrived: true }), ifDone: true, say: 'The attack goes to that monster' }], { trigger: 'attackDeclared', onYourMonster: true })] },
  'Decoy Dragon': { effects: [effect('If this card is targeted for an attack: Target 1 Level 7 or higher Dragon-Type monster in your Graveyard; Special Summon it, and if you do, change the attack target to it.', [
    summon(pick(GY, 'mine', { ...M, race: 'Dragon', levelMin: 7 }, { target: true })), { do: 'redirectAttack', pick: pick('monsters', 'mine', { ...M, race: 'Dragon', levelMin: 7, arrived: true }), ifDone: true, say: 'The attack goes to that monster' }], { trigger: 'attackTargeted' })] },
};
