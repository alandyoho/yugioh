// Responding to an activation: before a card's effect is carried out (after its costs), the
// player using it writes duel.pendingActivation; the server keeps it open only when the other
// player has a set card that could negate it (applyActivationWindow), so neither screen looks
// at the other's face-down cards. The other player answers on their screen (or the bot does),
// writing duel.activationAnswer; a negated effect stops and its card goes to the graveyard.
//
//   duel.pendingActivation: the top link of the Chain
//     { by, board, kind, name, id, zone, index, at, turn, response?, chain: [lower links], passed? }
//     kind: 'spell' | 'trap' | 'monster' (a monster's effect); response: the response card's name
//     (a link added by responding); chain: the links under it, the first card at the bottom
//   duel.activationAnswer: { at, by, negated, name }   (at: the bottom link it answers)
//   duel.reveal: { by, name, id, kind, zone, index, at, target? }: a card the server let resolve
//     at once because the other player couldn't respond; their screen shows it (server-only)
//   room.alwaysAsk: { [username]: true }: that player is asked to respond to every activation
//     and Summon, with nothing to respond with too (the duel menu's "Response windows"), so a
//     window opening doesn't tell the other player they hold a response
//
// Chaining a Quick-Play Spell or a Trap the app carries out (Book of Moon, Mystical Space
// Typhoon): a generic link (generic: true). Nobody else can carry out its effect, so when the
// Chain resolves down to it the server stops there (pendingActivation.resolving: its at); its
// player's screen carries it out, then adds its at to pendingActivation.resolved and the Chain
// goes on. negatedLinks: the links already negated by the links above them.
//
// A Chain: responding adds a link (its costs are paid then: the card goes to the graveyard, LP,
// the discard) that the other player can respond to in turn. When the player who could respond
// passes, or can't respond, the server resolves the links from the top down (applyChainRule):
// a link that wasn't negated itself negates the one under it.

import { sameCopy, uidOf, copyKey, isIt } from './copies.js';
import { chainProblem, CHAIN_SENTENCES } from './chain-links.js';
import { vacant } from './blocked-zones.js';
import { lockedOut } from './lockdown.js';
import { materialsOf, detach } from './xyz.js';
import { activatesFromHand } from './from-hand.js';
import { currentStats } from './stats.js';
import { countersOf, withCounters } from './counters.js';
import { SUMMON_RESPONSES, resolveSummonResponse, responseUsed, responseUse } from './summon-responses.js';
import { effectsUsableFrom, matchesFilter, withoutOne, geminiAsleep, parseActions, candidates, unpaidTribute, boardNeedsProblem, ownNeedsProblem, needsProblem, counterProblem, timingProblem, usedAlready, usedWhileUp } from './card-actions.js';
import { activationEntryOf } from './negation-reader.js';
import { handTrapProblem, handTrapLock } from './hand-traps.js';
import { answerOf } from './quick-answers.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const other = (board) => (board === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });

// ---- the cards the app carries out itself ----
//   kinds: what it answers; pay: LP ('half' or a number); discard: 1 card from the hand
//   ('Spell': a Spell; { race }: a monster of that Type, sent with a Herald from the hand);
//   destroyMonster: the monster whose effect it was is destroyed; opponentsOnly: only the
//   opponent's activation; battleOnly: only in the Battle Phase; tributeSelf: the face-up monster
//   is Tributed (Koa'ki Meiru Guardian); banishFromGY: n cards banished from your graveyard;
//   mill: the top n cards of your Deck go to the graveyard (the server does it: board.returning);
//   opponentDraws: the activator draws n (Dark Bribe, also by the server); anyTurn: a hand
//   response used in either player's turn (the Heralds); judged: the text has a condition the
//   app doesn't check ("that would destroy a card on the field"): the player judges it
//   activator: what the monster whose effect it is must be (a filter); inAttack: it's in face-up Attack
//   Position; toDefense: it's changed to Defense Position; setAgain: the Trap is Set again where it was;
//   sameNameInGY: a card with its name is in your graveyard; reflect 'absorb': its damage becomes LP for you;
//   reflect 'guard': its damage to you becomes 0; 'void': all its damage does; 'spare': your monsters aren't destroyed by it;
//   from 'graveyard': this card is banished from there;
//   discard 'sameKind': a card of the activated card's kind; faceDown + flipUp: used while Set, turned to
//   face-up Defense Position; tribute with to ('hand') and rows: a card of yours that goes there;
//   material: only with that Xyz Material; summonedThisTurn: only a monster Special Summoned this
//   turn; oncePerChain; then: what the card does after it negated, in words the reader knows, offered to its
//   player (duel.followUps, triggers.js); reflect: the effect isn't negated, but its player takes its
//   damage instead (times that: Crimson Fire is 2)
//   partial: the card has another effect the app doesn't carry out (for the coverage report)
export const MAGIC_DRAIN_ANSWER = 'Discard a Spell (against Magic Drain)';
export const ACTIVATION_RESPONSES = {
  'Solemn Judgment': { kinds: ['spell', 'trap'], pay: 'half' },
  // summoning: only an activation that Special Summons.
  'Solemn Warning': { kinds: ['spell', 'trap', 'monster'], pay: 2000, destroyMonster: true, summoning: true },
  'Magic Jammer': { kinds: ['spell'], discard: 'any' },
  'Seven Tools of the Bandit': { kinds: ['trap'], pay: 1000 },
  'Cursed Seal of the Forbidden Spell': { kinds: ['spell'], discard: 'Spell' },
  'Divine Wrath': { kinds: ['monster'], discard: 'any', destroyMonster: true },
  'Trap Jammer': { kinds: ['trap'], battleOnly: true },
  // These negate the monster's effects (until the end of the turn), so its effect does nothing;
  // the monster stays. Effect Veiler is used from the hand, during the opponent's Main Phase.
  'Breakthrough Skill': { kinds: ['monster'], negateMonster: true, onField: true },
  'Effect Veiler': { kinds: ['monster'], negateMonster: true, onField: true, from: 'hand', phases: ['main1', 'main2'] },
  // Face-up Xyz Monsters that detach materials (shared/xyz.js) and stay on the field.
  'Evolzar Dolkka': { kinds: ['monster'], from: 'm1', detach: 1, destroyMonster: true },
  'Evolzar Laggia': { kinds: ['spell', 'trap'], from: 'm1', detach: 2 },
  'Photon Strike Bounzer': { kinds: ['monster'], from: 'm1', detach: 1, opponentsOnly: true, damage: 1000, oncePerTurn: true },
  'Heroic Champion - Kusanagi': { kinds: ['trap'], from: 'm1', detach: 1, oncePerTurn: true, then: 'This card gains 500 ATK.',
    thenSteps: [{ do: 'stats', self: true, atk: 500, def: 0 }] },
  'Norito the Moral Leader': { kinds: ['spell', 'trap'], from: 'm1', detach: 1, opponentsOnly: true, oncePerTurn: true },
  // Face-up monsters, no cost. specialSummonedOnly: only a Special Summoned monster's effect.
  'Justice Bringer': { kinds: ['monster'], from: 'm1', detach: 0, opponentsOnly: true, oncePerTurn: true, specialSummonedOnly: true },
  'Shooting Quasar Dragon': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, oncePerTurn: true, destroyMonster: true },
  'Legendary Six Samurai - Shi En': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, opponentsOnly: true, oncePerTurn: true },
  // Face-up monsters with a cost of their own.
  'Dark Paladin': { kinds: ['spell'], from: 'm1', detach: 0, discard: 'any' },
  'Naturia Beast': { kinds: ['spell'], from: 'm1', detach: 0, mill: 2 },
  'Naturia Barkion': { kinds: ['trap'], from: 'm1', detach: 0, banishFromGY: 2 },
  "Koa'ki Meiru Guardian": { kinds: ['monster'], from: 'm1', detach: 0, tributeSelf: true, destroyMonster: true },
  'Doomcaliber Knight': { kinds: ['monster'], from: 'm1', detach: 0, tributeSelf: true, destroyMonster: true },
  'Stardust Dragon': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, tributeSelf: true, destroyMonster: true, judged: 'that would destroy a card on the field' },
  'Number 104: Masquerade': { kinds: ['monster'], from: 'm1', detach: 1, opponentsOnly: true, battleOnly: true, damage: 800, damageTo: 'activator' },
  'Lightray Gearfried': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, oncePerTurn: true, banishFromGY: 1, banishFilter: { kind: 'monster', race: 'Warrior' }, boardNeeds: [{ faceUpMine: { race: 'Warrior' } }] },
  'Naturia Exterio': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, banishFromGY: 1, mill: 1 },
  'Naturia Landoise': { kinds: ['monster'], from: 'm1', detach: 0, discard: 'Spell', destroyMonster: true },
  'Chevalier de Fleur': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, opponentsOnly: true, oncePerTurn: true, myTurn: true },
  'Dark Balter the Terrible': { kinds: ['spell'], from: 'm1', detach: 0, pay: 1000, normalOnly: true, negateOnly: true },
  // The Fusion Monster comes back in its player's 2nd End Phase (card.comesBackBy, top-rules.js).
  'Paradox Fusion': { kinds: ['spell', 'trap'], tribute: { filter: { kind: 'monster', frame: 'fusion', faceUp: true }, to: 'banished', rows: ['m1'] } },
  // Only while both players hold the same number of cards.
  'The Fabled Unicore': { kinds: ['monster', 'spell', 'trap'], from: 'm1', detach: 0, opponentsOnly: true, sameHands: true, destroyMonster: true },
  'Totem Bird': { kinds: ['spell', 'trap'], from: 'm1', detach: 2 },
  // "when a card or effect is activated that targets this face-up card: ... negate the
  // activation, and if you do, destroy that card" (the player judges the target).
  // Arcana Force EX - The Light Ruler, its coin on tails: it loses 1000 ATK (losesAtk: it needs that much).
  'Arcana Force EX - The Light Ruler': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, arcana: 'tails', losesAtk: 1000, destroyMonster: true, judged: 'that targets this card' },
  'Slacker Magician': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 1, destroyMonster: true, judged: 'that targets this card' },
  'Number 65: Djinn Buster': { kinds: ['monster'], from: 'm1', detach: 2, opponentsOnly: true, destroyMonster: true },
  // From the hand, with another Fairy, in either turn.
  'Herald of Orange Light': { kinds: ['monster'], from: 'hand', discard: { race: 'Fairy' }, opponentsOnly: true, anyTurn: true, destroyMonster: true },
  'Herald of Green Light': { kinds: ['spell'], from: 'hand', discard: { race: 'Fairy' }, opponentsOnly: true, anyTurn: true },
  // Set cards.
  // As Chain Link 4 or higher (chain-links.js): every other card in the Chain, its player's too.
  "Vanity's Call": { kinds: ['spell', 'trap', 'monster'], pay: 'half', allLinks: true, destroyMonster: true },
  'Dark Bribe': { kinds: ['spell', 'trap'], opponentDraws: 1 },
  'My Body as a Shield': { kinds: ['spell', 'trap', 'monster'], pay: 1500, destroyMonster: true, judged: 'that would destroy a monster on the field' },
  // Magic Drain: the Spell's player can answer it by discarding a Spell (MAGIC_DRAIN_ANSWER).
  'Magic Drain': { kinds: ['spell'] },
  'Spell Shield Type-8': { kinds: ['spell'], judged: 'that targets exactly 1 monster on the field' },
  'Spell Shield Type-8 (send a Spell)': { kinds: ['spell'], discard: 'Spell' },
  'Spell Vanishing': { kinds: ['spell'], discard: 'any', tribute: { filter: { kind: 'card' }, rows: ['hand'], to: 'graveyard', says: 'discard 1 more card' }, purge: true },
  [MAGIC_DRAIN_ANSWER]: { kinds: ['trap'], from: 'hand', anyTurn: true, negateOnly: true, answersOnly: 'Magic Drain' },
  // Face-up monsters that negate in either turn (theirTurn: only in the opponent's turn;
  // emptyHand: only while you have no cards in your hand).
  'Majestic Star Dragon': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, tributeSelf: true, destroyAllTheirs: true },
  'Shooting Star Dragon': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, oncePerTurn: true, destroyMonster: true, judged: 'that would destroy a card on the field' },
  'Stardust Dragon/Assault Mode': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, tributeSelf: true, destroyMonster: true },
  'Horus the Black Flame Dragon LV8': { kinds: ['spell'], from: 'm1', detach: 0 },
  'Sorcerer of Dark Magic': { kinds: ['trap'], from: 'm1', detach: 0 },
  'Gladiator Beast Heraklinos': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, discard: 'any' },
  'Herald of Perfection': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, discard: { race: 'Fairy' }, destroyMonster: true },
  'Maryokutai': { kinds: ['spell'], from: 'm1', detach: 0, tributeSelf: true, theirTurn: true },
  'Void Ogre Dragon': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, oncePerTurn: true, emptyHand: true },
  'Loki, Lord of the Aesir': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, oncePerTurn: true, battleOnly: true, myTurn: true },
  'Prime Material Dragon': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, discard: 'any', destroyMonster: true, judged: 'that would destroy a monster on the field' },
  // From the hand.
  'Herald of Purple Light': { kinds: ['trap'], from: 'hand', discard: { race: 'Fairy' }, anyTurn: true },
  'Gemini Imps': { kinds: ['spell', 'trap', 'monster'], from: 'hand', anyTurn: true, opponentsOnly: true, destroyMonster: true, draws: 1, judged: 'that could make you discard' },
  "Gravekeeper's Watcher": { kinds: ['spell', 'trap', 'monster'], from: 'hand', anyTurn: true, destroyMonster: true, judged: 'that could make you discard' },
  // Set Traps whose condition the player judges.
  'Gladiator Beast War Chariot': { kinds: ['monster'], destroyMonster: true, judged: 'while you control a face-up "Gladiator Beast" monster' },
  'Divine Punishment': { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, judged: 'while "The Sanctuary in the Sky" is on the field' },
  'Dark Illusion': { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, judged: 'that targets a DARK monster on the field' },
  'Tutan Mask': { kinds: ['spell', 'trap'], judged: 'that targets exactly 1 Zombie monster on the field' },
  'Mist Valley Apex Avian': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, oncePerChain: true, destroyMonster: true, tribute: { filter: { named: 'Mist Valley' }, to: 'hand', rows: ['m1', 'st'], self: true } },
  'Big Shield Gardna': { kinds: ['spell'], from: 'm1', detach: 0, faceDown: true, flipUp: true, judged: 'that targets this face-down card and nothing else' },
  'Judgment of Anubis': { kinds: ['spell'], opponentsOnly: true, discard: 'any', judged: 'that would destroy a Spell or Trap on the field', then: "You can destroy 1 face-up monster your opponent controls, and if you do, inflict damage to your opponent equal to that monster's ATK." },
  'Number 74: Master of Blades': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 1, destroyMonster: true, judged: 'that targets this card', then: 'You can destroy 1 card on the field.' },
  'Number C104: Umbral Horror Masquerade': { kinds: ['monster'], from: 'm1', detach: 1, onField: true, opponentsOnly: true, oncePerTurn: true, negateOnly: true, material: 'Number 104: Masquerade', then: "You can send 1 random card from your opponent's hand to the Graveyard, and if you do, halve your opponent's Life Points.",
    thenSteps: [{ do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false, random: true }, to: 'graveyard' }, { do: 'lp', who: 'opponent', amount: 'half', ifDone: true }] },
  'Vylon Omega': { kinds: ['monster'], from: 'm1', detach: 0, destroyMonster: true, partial: true, covers: /^During either player's turn, when a monster effect activates/i, tribute: { filter: { kind: 'card' }, equippedToSelf: true, to: 'graveyard', rows: ['st'] } },
  'Phoenix Gearfried': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, judged: 'that targets a monster on the field', partial: true, covers: /^During either player's turn, when a Spell\/Trap Card is activated that targets a monster/i, tribute: { filter: { kind: 'spell', sub: 'Equip', faceUp: true }, to: 'graveyard', rows: ['st'] } },
  'Arcana Knight Joker': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, oncePerTurn: true, discard: 'sameKind', negateOnly: true, judged: 'that targets this card' },
  'Starlight Road': { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, judged: 'that would destroy 2 or more cards you control', then: 'You can Special Summon 1 "Stardust Dragon" from your Extra Deck.' },
  'Traptrix Trap Hole Nightmare': { kinds: ['monster'], onField: true, opponentsOnly: true, summonedThisTurn: true, destroyMonster: true },
  'Pulling the Rug': { kinds: ['monster'], destroyMonster: true, judged: 'that activated when a monster was Normal Summoned' },
  'Chaos Command Magician': { kinds: ['monster'], from: 'm1', detach: 0, negateOnly: true, judged: 'that targets this card' },
  // "Your opponent takes the damage instead": the effect goes ahead, on its own player.
  'Barrel Behind the Door': { kinds: ['spell', 'trap', 'monster'], reflect: 1, judged: 'that would inflict damage to you' },
  'Spell of Pain': { kinds: ['spell', 'trap', 'monster'], reflect: 1, opponentsOnly: true, judged: 'that would inflict effect damage to you' },
  'Crimson Fire': { kinds: ['spell', 'trap'], reflect: 2, opponentsOnly: true, judged: 'that would inflict damage to you, while you control "Red Dragon Archfiend"' },
  // "that Spell now targets the new target": the effect goes ahead on a target this player picks
  // (retarget 'theirs': a card of the player who activated it; 'gone': its target is gone, so it does nothing to it).
  // (retarget: 'own' a monster of theirs, 'any' a card on the field, 'self' this card).
  // "This card loses exactly 500 ATK and DEF and that activation is negated" (loses: needs that much of both).
  'Light and Darkness Dragon': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, oncePerChain: true, negateOnly: true, loses: 500 },
  // (retarget 'becomes': the activated effect is now "Destroy 1 Spell/Trap Card your opponent controls").
  'Artifact Durendal': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 1, oncePerTurn: true, oneChoice: true, retarget: 'becomes', judged: 'that is a monster effect on the field, or a Normal Spell or Trap Card' },
  'Shift': { kinds: ['spell', 'trap'], opponentsOnly: true, retarget: 'own', judged: 'that targets exactly 1 monster you control and nothing else' },
  'Remote Revenge': { kinds: ['spell', 'trap', 'monster'], opponentsOnly: true, retarget: 'theirs', judged: 'that targets exactly 1 monster you control, destroys 1 monster, and could target a monster your opponent controls', boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster' } }] },
  // The Spell's steps are turned around (forOtherPlayer).
  'Mystical Refpanel': { kinds: ['spell'], opponentsOnly: true, retarget: 'player', judged: 'that targets 1 player (such as inflicting damage, gaining LP, drawing or discarding)' },
  // reflect 'fake': the effect doesn't destroy Trap Cards of its player's; this card is what's destroyed.
  'Fake Trap': { kinds: ['spell', 'trap', 'monster'], opponentsOnly: true, reflect: 'fake', judged: 'that would destroy a Trap Card you control', boardNeeds: [{ side: 'mine', row: 'st', min: 2, filter: { kind: 'trap' } }] },
  // goesOn: the effect isn't negated, but the card it targeted is gone; then it's Special Summoned (its followUp).
  // From the hand, in a Chain: nothing is negated, and the card comes out once the Chain has resolved.
  'Winged Kuriboh LV9': { kinds: ['spell', 'trap', 'monster'], from: 'hand', anyTurn: true, keepsSelf: true, goesOn: true, then: 'Special Summon this card from your hand.', covers: /^Activate only as Chain Link 3 or higher/i,
    thenSteps: [{ do: 'move', pick: { self: true, from: ['hand'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', say: 'Special Summon this card from your hand' }] },
  'Achacha Chanbara': { kinds: ['spell', 'trap', 'monster'], from: 'hand', anyTurn: true, keepsSelf: true, goesOn: true, judged: 'that will inflict damage', then: 'Special Summon this card from your hand, and if you do, inflict 400 damage to your opponent.', covers: /^During either player's turn, when a card or effect is activated that will inflict damage/i,
    thenSteps: [{ do: 'move', pick: { self: true, from: ['hand'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', say: 'Special Summon this card from your hand' }, { do: 'lp', who: 'opponent', amount: -400, ifDone: true }] },
  'Dragonic Knight': { kinds: ['monster'], from: 'hand', anyTurn: true, opponentsOnly: true, keepsSelf: true, goesOn: true, judged: 'that targets and destroys a card you control', tribute: { filter: { kind: 'card' }, rows: ['m1', 'st'], to: 'graveyard', says: 'send the targeted card' }, then: 'Special Summon this card from your hand.',
    thenSteps: [{ do: 'move', pick: { self: true, from: ['hand'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', say: 'Special Summon this card from your hand' }] },
  "Fairy's Hand Mirror": { kinds: ['spell'], opponentsOnly: true, retarget: 'any', judged: 'that targets exactly 1 monster on the field and nothing else' },
  'Cairngorgon, Antiluminescent Knight': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 1, retarget: 'any', judged: 'that targets exactly 1 card on the field and nothing else' },
  'Kagemusha of the Six Samurai': { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, retarget: 'self', judged: 'that targets exactly 1 face-up "Six Samurai" monster you control, and could target this card' },
  // Face-up Spells and Traps that answer from the field (from: 'stUp'). onceEver: only once while it's
  // there (card.answered); sendSelf: it goes to the graveyard after; draws: its player draws.
  'Ancient City - Rainbow Ruins': { kinds: ['spell', 'trap'], from: 'stUp', partial: true, covers: /^(?:● )?3\+: During either player's turn, when a Spell\/Trap Card is activated/i, boardNeeds: [{ side: 'mine', row: 'st', min: 3, filter: { kind: 'monster', named: 'Crystal Beast', faceUp: true } }], tribute: { filter: { kind: 'monster', named: 'Crystal Beast', faceUp: true }, rows: ['m1'], to: 'graveyard', says: 'send to the graveyard' } },
  "The Dragon's Bead": { kinds: ['trap'], from: 'stUp', discard: 'any', judged: 'that targets 1 face-up Dragon monster' },
  'Rare Metalmorph': { kinds: ['spell'], from: 'stUp', negateOnly: true, onceEver: true, judged: 'that targets the monster this card was activated on', partial: true, covers: /^Once, negate a Spell effect that targets that monster/i },
  "Rod of Silence - Kay'est": { kinds: ['spell'], from: 'stUp', judged: 'that targets the equipped monster', partial: true, covers: /^Negate other Spell effects that target the equipped monster/i },
  'Abyss-scale of the Mizuchi': { kinds: ['spell'], from: 'stUp', opponentsOnly: true, negateOnly: true, sendSelf: true, partial: true, covers: /^When a Spell effect that was activated on your opponent's side of the field resolves/i },
  'Abyss-scale of the Kraken': { kinds: ['monster'], from: 'stUp', opponentsOnly: true, negateOnly: true, sendSelf: true, partial: true, covers: /^When a monster effect that was activated on your opponent's side of the field resolves/i },
  'Abyss-scale of Cetus': { kinds: ['trap'], from: 'stUp', opponentsOnly: true, negateOnly: true, sendSelf: true, partial: true, covers: /^When a Trap effect that was activated on your opponent's side of the field resolves/i },
  'Obsidian Dragon': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, judged: 'that targets only 1 face-up DARK monster you control' },
  'ZW - Eagle Claw': { kinds: ['trap'], from: 'stUp', opponentsOnly: true, negateOnly: true, oncePerTurn: true, partial: true, covers: /^Once per turn, while this card is equipped to a monster, when a Trap Card or Trap effect/i },
  // Monsters that shield themselves or others from what targets them, at no cost.
  'Gora Turtle of Illusion': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, opponentsOnly: true, negateOnly: true, judged: 'that targets this card' },
  'Frontier Wiseman': { kinds: ['spell'], from: 'm1', detach: 0, judged: 'that targets a Warrior monster you control' },
  'Tyrant Dragon': { kinds: ['trap'], from: 'm1', detach: 0, judged: 'that targets this card', covers: /^Negate any Trap effects that target this card on the field/i },
  'Mid Shield Gardna': { kinds: ['spell'], from: 'm1', detach: 0, faceDown: true, flipUp: true, judged: 'that targets this face-down card and nothing else', partial: true, covers: /^Negate the activation of any Spell Card that targets this 1 face-down monster|^At that time, flip this card into face-up Defense Position/i },
  "Fiend's Hand Mirror": { kinds: ['spell'], opponentsOnly: true, retarget: 'any', judged: 'that targets 1 Spell or Trap Card' },
  'Mermail Abysstrite': { kinds: ['spell', 'trap'], from: 'm1', detach: 1, opponentsOnly: true, retarget: 'self', judged: 'that targets exactly 1 face-up "Mermail" monster you control, and could target this card', partial: true, covers: /^During either player's turn, when your opponent targets exactly 1 face-up "Mermail" monster you control for an attack/i },
  // spellCounters: that many Spell Counters from your side of the field.
  'Anti-Spell': { kinds: ['spell'], spellCounters: 2 },
  'Jar Robber': { kinds: ['spell'], names: ['Pot of Greed'], negateOnly: true, draws: 1 },
  // "the effect of that Normal Spell Card becomes "Your opponent discards 1 random card"".
  'Dark Deal': { kinds: ['spell'], opponentsOnly: true, normalOnly: true, pay: 1000, retarget: 'discards' },
  // Skull Meister: from the hand, in either turn, against an effect activated in the graveyard.
  // Muko: the draw goes ahead, then the cards drawn are discarded (top-rules.js, the lock 'muko').
  Muko: { kinds: ['spell', 'trap', 'monster'], drawing: true },
  'Skull Meister': { kinds: ['spell', 'trap', 'monster'], from: 'hand', inGraveyard: true, opponentsOnly: true, anyTurn: true, negateOnly: true },
  // Maxx "C": chained to an effect that Special Summons, it's working before that monster arrives, so it draws for it
  // too. It negates nothing (handTrap: the lock of shared/hand-traps.js).
  // showHas: 1 of the cards handHas names is shown to the other player as it's activated.
  // boardNeeds, handHas: what its player must have (card-actions.js boardNeedsProblem; a card in their hand).
  'Bending Destiny': { kinds: ['spell', 'trap'], banishIt: true, returnsEnd: true, boardNeeds: [{ faceUpMine: { named: 'Fortune Lady' } }] },
  Rebound: { kinds: ['spell', 'trap', 'monster'], opponentsOnly: true, negateOnly: true, judged: 'that returns a card from the field to the hand', then: "Send 1 card from your opponent's hand (at random) or from their side of the field to the Graveyard.",
    thenSteps: [{ do: 'iChoose', say: "Send 1 card from your opponent's hand (at random) or their field to the graveyard", options: ["A random card from your opponent's hand", 'A card your opponent controls'], steps: [
      [{ do: 'move', pick: { from: ['hand'], side: 'theirs', filter: { kind: 'card' }, n: 1, all: false, upTo: false, random: true }, to: 'graveyard' }],
      [{ do: 'move', pick: { from: ['monsters', 'spelltraps'], side: 'theirs', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard' }]] }] },
  "Snake Deity's Command": { kinds: ['spell'], opponentsOnly: true, handHas: { kind: 'monster', named: 'Venom' }, showHas: true },
  'Goblin Out of the Frying Pan': { kinds: ['spell'], pay: 500, toHand: true },
  'Destruction Jammer': { kinds: ['spell', 'trap', 'monster'], discard: 'any', destroyMonster: true, judged: 'that would destroy a monster on the field' },
  'Madolche Nights': { kinds: ['monster'], boardNeeds: [{ pile: 'graveyard', none: true, filter: { kind: 'monster' } }],
    then: "Shuffle 1 random card from your opponent's hand into the Deck.", thenNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', faceUp: true, names: ['Madolche Puddingcess'] } }],
    thenSteps: [{ do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false, random: true }, to: 'deck' }] },
  'Anti Raigeki': { kinds: ['spell'], names: ['Raigeki'], opponentsOnly: true, negateOnly: true, then: 'Destroy all monsters your opponent controls.',
    thenSteps: [{ do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 60, all: true, upTo: false }, to: 'graveyard', destroy: true }] },
  'Call of the Grave': { kinds: ['spell'], names: ['Monster Reborn'], opponentsOnly: true, negateOnly: true },
  'Spell-Stopping Statute': { kinds: ['spell'], opponentsOnly: true, judged: 'that is a Continuous Spell Card' },
  'Royal Surrender': { kinds: ['trap'], opponentsOnly: true, judged: 'that is a Continuous Trap Card' },
  'Damage Polarizer': { kinds: ['spell', 'trap', 'monster'], negateOnly: true, judged: 'that would inflict damage', then: 'Each player draws 1 card.', thenSteps: [{ do: 'draw', n: 1 }, { do: 'drawTheirs', n: 1 }] },
  'Xyz Reflect': { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, damage: 800, judged: 'that targets a face-up Xyz Monster on the field' },
  // Disarm, Parry: a "Gladiator Beast" card from the hand goes back to the Deck.
  Disarm: { kinds: ['spell'], tribute: { filter: { named: 'Gladiator Beast' }, to: 'deck', rows: ['hand'] } },
  Parry: { kinds: ['trap'], tribute: { filter: { named: 'Gladiator Beast' }, to: 'deck', rows: ['hand'] } },
  'Maxx "C"': { kinds: ['spell', 'trap', 'monster'], from: 'hand', anyTurn: true, opponentsOnly: true, handTrap: true },
  // Costs from other places (tribute.rows): 'hand' to the 'graveyard', 'banishedZone' back to the 'deck'; tribute.all: every
  // one of them. thenNeeds: what its player must control for `then`.
  'Burgeoning Whirlflame': { kinds: ['trap'], partial: true, covers: /^When a Trap Card is activated: Send 1 "Laval" monster/i, tribute: { filter: { kind: 'monster', named: 'Laval' }, to: 'graveyard', rows: ['hand'], says: 'send 1 "Laval" monster from your hand to the graveyard' } },
  'Oh F!sh!': { kinds: ['monster'], destroyMonster: true, tribute: { filter: { kind: 'monster', anyOf: [{ race: 'Fish' }, { race: 'Sea Serpent' }, { race: 'Aqua' }], notAnyOf: ['fusion', 'synchro', 'xyz'].map((frame) => ({ frame })) }, to: 'deck', rows: ['banishedZone'], says: 'shuffle 1 of your banished Fish, Sea Serpent or Aqua monsters into the Deck' } },
  'Do a Barrel Roll': { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, tribute: { filter: { kind: 'monster', names: ['Mecha Phantom Beast Token'] }, all: true, says: 'Tribute all "Mecha Phantom Beast Tokens" you control' } },
  "Exterio's Fang": { kinds: ['spell', 'trap'], opponentsOnly: true, boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', faceUp: true, named: 'Naturia' } }], handHas: { kind: 'card' }, then: 'Send 1 card from your hand to the Graveyard.' },
  "Hero's Rule 2": { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, judged: 'that targets a card in the graveyard' },
  Chivalry: { kinds: ['monster'], opponentsOnly: true, battleOnly: true, destroyMonster: true },
  'Heraldry Record': { kinds: ['monster'], onField: true, opponentsOnly: true, destroyMonster: true, judged: 'that is an Xyz Monster\'s effect activated by detaching its own material' },
  'Lifeforce Harmonizer': { kinds: ['spell', 'trap', 'monster'], from: 'hand', anyTurn: true, opponentsOnly: true, destroyMonster: true, judged: 'that would inflict damage' },
  'Gryphon Wing': { kinds: ['spell'], names: ["Harpie's Feather Duster"], opponentsOnly: true, negateOnly: true, then: 'Destroy all Spell and Trap Cards your opponent controls.',
    thenSteps: [{ do: 'move', pick: { from: ['spelltraps'], side: 'theirs', filter: { kind: 'card' }, n: 60, all: true, upTo: false }, to: 'graveyard', destroy: true }] },
  'Shining Silver Force': { kinds: ['trap'], opponentsOnly: true, judged: 'that would inflict damage', then: 'Destroy all face-up Spell and Trap Cards your opponent controls.',
    thenSteps: [{ do: 'move', pick: { from: ['spelltraps'], side: 'theirs', filter: { kind: 'card', faceUp: true }, n: 60, all: true, upTo: false }, to: 'graveyard', destroy: true }] },
  'By Order of the Emperor': { kinds: ['monster'], from: 'stUp', negateOnly: true, opponentDraws: 1, judged: 'that activated when a monster was Normal Summoned' },
  'Iron Core Luster': { kinds: ['spell', 'trap'], opponentsOnly: true, handHas: { names: ["Iron Core of Koa'ki Meiru"] }, showHas: true },
  'Madolche Tea Break': { kinds: ['spell', 'trap'], toHand: true, boardNeeds: [{ pile: 'graveyard', none: true, filter: { kind: 'monster' } }], then: 'You can destroy 1 card your opponent controls.',
    thenNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', faceUp: true, names: ['Madolche Puddingcess'] } }] },
  'Morphtronic Forcefield': { kinds: ['spell', 'trap'], judged: 'that would destroy a face-up "Morphtronic" monster you control', then: 'Add 1 "Morphtronic" card from your Deck to your hand.' },
  'Dark General Freed': { kinds: ['spell'], from: 'm1', detach: 0, judged: 'that targets a face-up DARK monster you control', partial: true, covers: /^Negate any Spell effects that target a face-up DARK monster/i },
  Carrierroid: { kinds: ['spell', 'trap', 'monster'], from: 'm1', detach: 0, opponentsOnly: true, discard: 'any', destroyMonster: true, judged: 'that targets and destroys a Spell or Trap Card you control' },
  Malfunction: { kinds: ['trap'], pay: 500, setAgain: true },
  Gagagarush: { kinds: ['monster'], opponentsOnly: true, onField: true, destroyMonster: true, boardNeeds: [{ faceUpMine: { named: 'Gagaga' } }], judged: 'that targets a face-up "Gagaga" monster you control', thenHit: true, then: "Inflict damage to your opponent equal to the destroyed monster's ATK or DEF, whichever is higher.",
    thenSteps: [{ do: 'choose', pick: { from: ['graveyard'], side: 'either', filter: { kind: 'monster' }, n: 1, all: true, upTo: false }, say: 'The destroyed monster' },
      { do: 'lp', who: 'opponent', amount: 0, higherOfLast: -1, say: "Your opponent takes damage equal to the destroyed monster's ATK or DEF, whichever is higher" }] },
  'Guard Mines': { kinds: ['spell', 'trap', 'monster'], destroyMonster: true, covers: /^(?:When a card is activated with an effect that would target and destroy 1 monster you control|Then inflict 500 damage to your opponent)/i, judged: 'that would target and destroy 1 monster you control', then: 'Inflict 500 damage to your opponent.', thenSteps: [{ do: 'lp', who: 'opponent', amount: -500 }] },
  'Memory Loss': { kinds: ['monster'], onField: true, opponentsOnly: true, negateOnly: true, inAttack: true, toDefense: true },
  Overwhelm: { kinds: ['trap', 'monster'], destroyMonster: true, boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', faceUp: true, levelMin: 7, tributeSummoned: true } }] },
  'Gemini Counter': { kinds: ['spell'], opponentsOnly: true, tribute: { filter: { kind: 'monster', faceUp: true, sub: 'Gemini' }, to: 'faceDown', rows: ['m1'], says: 'change 1 face-up Gemini monster you control to face-down Defense Position' } },
  'Fusion Guard': { kinds: ['spell', 'trap', 'monster'], negateOnly: true, judged: 'that inflicts damage', then: 'Send 1 random Fusion Monster from your Extra Deck to the Graveyard.',
    thenSteps: [{ do: 'move', pick: { from: ['extraDeck'], side: 'mine', filter: { kind: 'monster', frame: 'fusion' }, n: 1, all: false, upTo: false, random: true }, to: 'graveyard' }] },
  'Sargasso Lighthouse': { kinds: ['spell'], reflect: 'guard', judged: 'that would inflict damage to you', partial: true, covers: /^When a Spell effect that would inflict damage to you is activated/i },
  'Super-Electromagnetic Voltech Dragon': { kinds: ['spell', 'trap'], from: 'm1', detach: 0, negateOnly: true, judged: 'that targets this card and nothing else', tributedFor: 'Batteryman D', partial: true, covers: /^(?:● )?Batteryman D: Negate the effect of a Spell or Trap Card/i },
  'Trap of Board Eraser': { kinds: ['spell', 'trap', 'monster'], reflect: 'guard', judged: 'that would inflict damage to you', then: 'Your opponent discards 1 card.' },
  'Ring of Defense': { kinds: ['trap'], reflect: 'void', judged: 'that would inflict damage' },
  'Damage Eater': { kinds: ['spell', 'trap', 'monster'], from: 'graveyard', opponentsOnly: true, theirTurn: true, reflect: 'absorb', judged: 'that would inflict damage' },
  'White Hole': { kinds: ['spell'], names: ['Dark Hole'], opponentsOnly: true, reflect: 'spare' },
  'Energy-Absorbing Monolith': { kinds: ['spell', 'trap', 'monster'], opponentsOnly: true, reflect: 'absorb', judged: 'that would inflict damage to you' },
  'Xyz Wrath': { kinds: ['monster'], from: 'stUp', oncePerTurn: true, discard: 'any', destroyMonster: true, activator: { kind: 'monster', levelMin: 5 }, boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', faceUp: true, frame: 'xyz' } }] },
  'Bujingi Turtle': { kinds: ['spell', 'trap', 'monster'], from: 'graveyard', negateOnly: true, judged: 'that targets a "Bujin" monster you control', boardNeeds: [{ side: 'mine', min: 1, filter: { kind: 'monster', named: 'Bujin' } }] },
  'Inzektor Orb': { kinds: ['spell', 'trap', 'monster'], from: 'stUp', negateOnly: true, sendSelf: true, judged: 'that targets exactly 1 "Inzektor" monster you control', partial: true, covers: /^When exactly 1 "Inzektor" monster you control is targeted by a card effect/i },
  Retort: { kinds: ['spell', 'trap'], opponentsOnly: true, sameNameInGY: true, then: 'You can add 1 card with that name from your Graveyard to your hand.',
    thenSteps: [{ do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'card', names: ['that name'] }, n: 1, all: false, upTo: false }, to: 'hand' }] },
  'Chow Chow Chan': { kinds: ['trap'], from: 'hand', anyTurn: true, opponentsOnly: true, normalOnly: true, battleOnly: true, judged: "in response to your monster's attack on an opponent's monster" },
};
// Whether an effect Special Summons as it resolves. A monster's own Summon procedure ("You can Special Summon this
// card (from your hand) by ...", with no colon or semicolon) starts no Chain, so nothing can be chained to it.
export function summonsByEffect(effect) {
  const brings = ((effect && effect.steps) || []).filter((st) => st.do === 'token' || (st.do === 'move' && st.to === 'field' && !st.control));
  if (!brings.length) return false;
  return !(!effect.trigger && !/[:;]/.test(effect.text || '') && brings.every((st) => st.pick && st.pick.self));
}
// The activation says so (pending.summons, from the screen that made it), or the card's text does.
const drawsByEffect = (e) => (e.steps || []).some((st) => ['draw', 'drawTheirs', 'drawBoth', 'drawUntil'].includes(st.do) && !st.cost);
// The effects the activated card can be using, from where it was activated.
function pendingEffects(pending, room) {
  const b = room && room[pending.board];
  const card = b && [...(b.st || []), ...(b.m1 || []), ...(b.hand || []), ...(b.graveyard || []), ...(b.banishedZone || [])].map(cardIn).find((c) => c && sameCopy(c, pending));
  return card ? parseActions(card).effects.filter((e) => !pending.zone || !(e.from || []).length || e.from.includes(pending.zone)) : [];
}
function pendingSummons(pending, room) {
  if (typeof pending.summons === 'boolean') return pending.summons;
  const b = room && room[pending.board];
  if (!b) return false;
  const card = [...(b.st || []), ...(b.m1 || []), ...(b.hand || []), ...(b.graveyard || []), ...(b.banishedZone || [])].map(cardIn).find((c) => c && sameCopy(c, pending));
  return !!card && parseActions(card).effects.some((e) => (!pending.zone || !(e.from || []).length || e.from.includes(pending.zone)) && summonsByEffect(e));
}
// Whether a hand card can be the discard (or the Fairy a Herald sends with it).
export const discardFits = (c, discard) => !!c && (discard === 'any' || discard === true
  || (discard === 'Spell' && /Spell/.test(c.type || ''))
  || (discard && discard.cardKind && activationKind(c) === discard.cardKind)
  || (discard && typeof discard === 'object' && !discard.cardKind && /Monster/.test(c.type || '') && (!discard.race || c.race === discard.race)));
const NEGATE_WORDING = /negate (?:the|its|that card's|their) activation/i;

// The costs an effect asks for when it's activated, for chaining it: LP, or cards you choose from
// your field, hand or graveyard. They come before anything else it does, and nothing later counts on
// what was paid (Karma Cut). [] for no cost; null when the app can't take them on activation.
const COUNTS_ON_COST = /paid|last|moved|ifDone|declared/i;
export function chainCosts(effect) {
  const costs = effect.steps.filter((st) => st.cost);
  if (!costs.length) return costs;
  if (effect.whenText || effect.needsDamage || effect.timing || costs.length === effect.steps.length) return null;
  if (effect.steps.slice(0, costs.length).some((st) => !st.cost)) return null;
  const simple = (st) => (st.do === 'lp'
    ? st.who === 'me' && !st.equalTo && !st.ofAll && !st.per && (st.amount === 'half' || (typeof st.amount === 'number' && st.amount < 0))
    : st.do === 'move' && ['graveyard', 'banished'].includes(st.to) && st.pick && st.pick.side === 'mine' && Number.isInteger(st.pick.n) && !st.pick.self && !st.pick.all && !st.pick.upTo
      && !st.pick.random && !st.pick.theirChoice && !st.pick.totalLevel && !st.pick.minTotalLevel && !st.pick.sameName && !st.pick.differentNames
      && st.pick.from.every((z) => ['monsters', 'spelltraps', 'hand', 'graveyard'].includes(z)));
  if (!costs.every(simple) || COUNTS_ON_COST.test(JSON.stringify(effect.steps.slice(costs.length)))) return null;
  return costs;
}
// What a link keeps of the cards paid, for "damage equal to the Tributed monster's ATK".
export const paidCard = (c) => ({ name: c.name, id: c.id, ...uidOf(c), type: c.type, level: c.level ?? null, atk: c.atk ?? null, def: c.def ?? null });
// What's left of it once they're paid: carried out when the Chain resolves.
export const withoutCosts = (effect) => ({ ...effect, steps: effect.steps.filter((st) => !st.cost) });
// Whether an effect's costs can be paid now, and there's something for it to target. self: where the
// card is ({ side: 'mine', zone: 'spelltraps', index, id, card }).
export function chainPayable(effect, { mine, theirs, self }) {
  const costs = chainCosts(effect);
  if (!costs) return false;
  if (!costs.length) return true;
  if (unpaidTribute({ mine, theirs, steps: effect.steps, self, source: self.card })) return false;
  for (const step of costs) {
    if (step.do === 'lp') { if (step.amount !== 'half' && (Number(mine.lifePoints) || 0) + step.amount <= 0) return false; continue; }
    if (candidates({ mine, theirs, step, self, source: self.card }).filter((o) => !sameCopy(o.card, self.card)).length < step.pick.n) return false;
  }
  const target = effect.steps.find((st) => st.pick && st.pick.target);
  return !target || candidates({ mine, theirs, step: target, self, source: self.card }).some((o) => !sameCopy(o.card, self.card));
}
const chainSelf = (card, index) => ({ side: 'mine', zone: 'spelltraps', index, id: card.id, card });
export const canChain = (card, index, board, room, pending) => {
  const effects = chainEffects(card), theirs = room && room[pending.board];
  return theirs ? effects.some((e) => chainPayable(e, { mine: board, theirs, self: chainSelf(card, index) })) : effects.length > 0;
};

// The effects a Quick-Play Spell or a Trap can be chained with: ones the app carries out, whose cost
// (if any) it can take on activation (chainCosts), and with no condition of their own ("When a
// monster is Summoned:", which the app wouldn't check).
const CONDITION = /^(?:When|If|During|At the|Activate (?:only|this card only)|Each time|While|After)\b/i;
export function chainEffects(card) {
  if (!card || !/Quick-Play|^Normal$|^Continuous$/.test(String(card.race || '')) || !/Spell|Trap/.test(String(card.type || ''))) return [];
  if (/Spell/.test(card.type) && card.race !== 'Quick-Play') return [];
  if (CONDITION.test(String(card.desc || '').trim().replace(...CHAIN_SENTENCES[0]))) return [];
  // Not the cards with handlers of their own (the Virus cards, Creature Swap): they ask for
  // responses themselves.
  return effectsUsableFrom(card, 'spelltraps').filter((e) => !e.trigger && e.steps.length && chainCosts(e) && !e.steps.some((st) => ['special', 'handTrap', 'swap'].includes(st.do)));
}

// "Plant monster", "\"Lightsworn\" monster" (for descriptions).
export const filterWords = (f = {}) => [f.faceUp ? 'face-up' : '', f.attribute || '', f.named ? `"${f.named}"` : '', f.race || '', f.kind === 'card' ? 'card' : 'monster'].filter(Boolean).join(' ');
export function describeActivationResponse(entry) {
  if (entry && entry.allLinks) return 'pay half your LP, negate every other card in the Chain and destroy them';
  if (entry && entry.answersOnly === 'Magic Drain') return "discard this Spell Card to negate Magic Drain's effect";
  if (entry.drawing) return 'both players see the cards that effect draws, then they are discarded';
  if (entry.handTrap) return 'send this card to the graveyard, then draw 1 card each time your opponent Special Summons this turn, this one included';
  const parts = [];
  if (entry.pay) parts.push(entry.pay === 'half' ? 'pay half your LP' : `pay ${entry.pay} LP`);
  if (entry.discard) parts.push(entry.discard === 'Spell' ? 'discard 1 Spell' : entry.discard === 'sameKind' || entry.discard.cardKind ? 'discard 1 card of the same kind (Monster, Spell or Trap)' : typeof entry.discard === 'object' ? `send 1 other ${entry.discard.race} monster from your hand to the graveyard` : 'discard 1 card');
  if (entry.tributeSelf) parts.push('Tribute this card');
  if (entry.loses) parts.push(`this card loses ${entry.loses} ATK and DEF`);
  if (entry.losesAtk) parts.push(`this card loses ${entry.losesAtk} ATK`);
  if (entry.flipUp) parts.push('change this card to face-up Defense Position');
  if (entry.tribute && entry.tribute.says) parts.push(entry.tribute.says);
  else if (entry.tribute && entry.tribute.to === 'deck') parts.push(`shuffle 1 "${entry.tribute.filter.named}" card from your hand into the Deck`);
  else if (entry.tribute && entry.tribute.to === 'banished') parts.push('banish 1 face-up Fusion Monster you control');
  else if (entry.tribute && entry.tribute.to) parts.push(`${entry.tribute.to === 'hand' ? 'return' : 'send'} 1 ${entry.tribute.filter.named ? `"${entry.tribute.filter.named}" card` : 'face-up Equip Card'} you control to the ${entry.tribute.to}`);
  else if (entry.tribute) parts.push(`Tribute 1 ${filterWords(entry.tribute.filter)} you control`);
  if (entry.detachAny) parts.push('detach 1 Xyz Material from a monster you control');
  if (entry.banishFromGY) parts.push(`banish ${entry.banishFromGY} ${entry.banishFilter ? filterWords(entry.banishFilter) : entry.banishFromGY === 1 ? 'card' : 'cards'} from your graveyard`);
  if (entry.mill) parts.push(`send the top ${entry.mill === 1 ? 'card' : `${entry.mill} cards`} of your Deck to the graveyard`);
  if (entry.opponentDraws) parts.push('your opponent draws 1 card');
  if (entry.judged) parts.push(`(only ${entry.judged})`);
  if (entry.from === 'hand' && !entry.keepsSelf) parts.push('send this card to the graveyard');
  if (entry.from === 'graveyard') parts.push('banish this card from your graveyard');
  if (entry.detach) parts.push(`detach ${entry.detach} material${entry.detach === 1 ? '' : 's'}`);
  if (entry.sendSelf) parts.push('send this card to the graveyard');
  if (entry.spellCounters) parts.push(`remove ${entry.spellCounters} Spell Counters from your field`);
  if (entry.retarget === 'discards') { parts.push('its effect becomes "Your opponent discards 1 random card" (you do)'); return parts.join(', '); }
  if (entry.retarget === 'becomes') { parts.push('its effect becomes "Destroy 1 Spell/Trap Card your opponent controls"'); return parts.join(', '); }
  if (entry.goesOn) { parts.push(`then ${entry.then.replace(/\.$/, '')}`); return parts.join(', '); }
  if (entry.retarget === 'player') { parts.push('its effect is applied to the other player instead'); return parts.join(', '); }
  if (entry.reflect === 'fake') { parts.push('this card is destroyed instead of your Trap Cards'); return parts.join(', '); }
  if (entry.retarget) { parts.push(entry.retarget === 'self' ? 'this card becomes its target' : 'you choose its new target'); return parts.join(', '); }
  if (entry.reflect === 'guard' || entry.reflect === 'void') { parts.push(entry.reflect === 'void' ? 'its damage becomes 0' : 'you take no damage from it'); if (entry.then) parts.push('then your opponent discards 1 card'); return parts.join(', '); }
  if (entry.reflect === 'spare') { parts.push("your monsters aren't destroyed by it"); return parts.join(', '); }
  if (entry.reflect === 'absorb') { parts.push('gain LP equal to that damage instead of taking it'); return parts.join(', '); }
  if (entry.reflect) { parts.push(`your opponent takes ${entry.reflect === 2 ? 'twice ' : ''}the damage instead`); return parts.join(', '); }
  if (entry.setAgain) { parts.push('negate it and Set that Trap again'); return parts.join(', '); }
  if (entry.toDefense) { parts.push('negate that effect and change that monster to face-up Defense Position'); return parts.join(', '); }
  if (entry.banishIt || entry.toDeck || entry.toHand) { parts.push(`negate it and ${entry.banishIt ? 'banish' : entry.toDeck ? 'shuffle it into the Deck' : 'return it to the hand'}${entry.banishIt ? ' it' : ''}`); return parts.join(', '); }
  parts.push(entry.destroyAllTheirs ? 'negate it and destroy all cards your opponent controls' : entry.negateOnly ? 'negate that effect' : entry.negateMonster ? "negate that monster's effects until the end of the turn" : entry.destroyMonster ? 'negate it and destroy that monster' : entry.damage ? `negate it and inflict ${entry.damage} damage` : 'negate it and destroy that card');
  if (entry.then) parts.push(`then ${entry.then.charAt(0).toLowerCase()}${entry.then.slice(1).replace(/\.$/, '')}`);
  return parts.join(', ');
}
export const activationKind = (card) => (/Monster/.test((card && card.type) || '') ? 'monster' : /Trap/.test((card && card.type) || '') ? 'trap' : 'spell');

// Costs and conditions of entries read from card text (negation-reader.js): another monster to
// Tribute, the right cards to banish from the graveyard, where the effect was activated.
const monstersOf = (board) => [1, 2, 3, 4, 5].map((i) => ({ i, c: cardIn((board.m1 || [])[i]) })).filter(({ c }) => exists(c));
// Spell Shield Type-8's second way: for a Spell from the hand, against any Spell.
export const TYPE8_SECOND = 'Spell Shield Type-8 (send a Spell)';
const PILES = ['hand', 'banishedZone'];
const ownRows = (board, rows) => rows.flatMap((row) => (board[row] || []).map((slot, i) => ({ row, i, c: cardIn(slot) }))).filter(({ row, c }) => (PILES.includes(row) ? !!c : exists(c)));
export const tributeOptions = (board, entry, self) => (entry && entry.tribute && entry.tribute.rows
  ? ownRows(board, entry.tribute.rows).filter(({ c }) => (entry.tribute.self || !self || !sameCopy(c, self)) && !(entry.tribute.filter.faceUp && c.set) && (!entry.tribute.equippedToSelf || !!(self && c.equippedTo && sameCopy(c.equippedTo, self))) && matchesFilter(c, entry.tribute.filter)).map(({ row, i, c }) => ({ row, index: i, card: c }))
  : entry && entry.tribute ? monstersOf(board).filter(({ c }) => (!self || !sameCopy(c, self)) && matchesFilter(c, entry.tribute.filter)).map(({ i, c }) => ({ index: i, card: c })) : []);
export const banishOptions = (board, entry) => (board.graveyard || []).map((c, i) => ({ c, i })).filter(({ c }) => c && (!entry.banishFilter || matchesFilter(c, entry.banishFilter)));
// The entry against this activation: Arcana Knight Joker's discard is of the activated card's kind.
const entryAgainst = (entry, pending) => (entry && entry.discard === 'sameKind' ? { ...entry, discard: { cardKind: pending.kind } } : entry);
const spellCountersOn = (c) => (exists(c) && !c.set ? countersOf(c, 'Spell') : 0);
const countersHeld = (board) => ['m1', 'st'].flatMap((row) => (board[row] || []).map(cardIn)).reduce((n, c) => n + spellCountersOn(c), 0);
// Takes n Spell Counters off a board's cards, Spells and Traps first.
export function takeSpellCounters(board, n) {
  for (const row of ['st', 'm1']) {
    if (n <= 0) break;
    board[row] = (board[row] || []).map((slot) => {
      const c = cardIn(slot), take = Math.min(n, spellCountersOn(c));
      if (!take) return slot;
      n -= take;
      const left = withCounters(c, spellCountersOn(c) - take, 'Spell');
      return slot && slot.card ? { ...slot, card: left } : left;
    });
  }
}
// The activated card where it is now, or null (a monster's effect used from the hand, a Token gone).
const activatedCard = (room, pending) => {
  const b = room && room[pending.board];
  if (!b) return null;
  if (pending.zone === 'monsters') { const c = cardIn((b.m1 || [])[pending.index]); return exists(c) && sameCopy(c, pending) ? c : null; }
  return [...(b.hand || []), ...(b.graveyard || []), ...(b.banishedZone || [])].find((c) => c && sameCopy(c, pending)) || null;
};
function costsPayable(board, entry, card, pending, room) {
  if (entry.sameNameInGY && !(board.graveyard || []).some((c) => c && c.name === pending.name)) return false;
  if (entry.activator || entry.inAttack) {
    const c = activatedCard(room, pending);
    if (!c || (entry.activator && !matchesFilter(c, entry.activator)) || (entry.inAttack && (c.set || c.defensePosition))) return false;
  }
  if (entry.names && !entry.names.includes(pending.name)) return false;
  if (entry.normalOnly && !pending.normal) return false;
  if (entry.tributedFor && !(card.tributeSummoned && (card.tributes || []).some((t) => t && t.name === entry.tributedFor))) return false;
  if (entry.onceEver && card.answered) return false;
  if (entry.oncePerChain && [pending, ...(pending.chain || [])].some((l) => l && l.response && sameCopy(l, card))) return false;
  if (entry.material && !(card.xyzMaterials || []).some((m) => m && m.name === entry.material)) return false;
  if (entry.zones && !entry.zones.includes(pending.zone)) return false;
  if (entry.tribute && !tributeOptions(board, entry, card).length) return false;
  if (entry.boardNeeds && boardNeedsProblem(entry, board, null, card)) return false;
  if (entry.spellCounters && countersHeld(board) < entry.spellCounters) return false;
  if (entry.handHas && !(board.hand || []).some((c) => c && matchesFilter(c, entry.handHas))) return false;
  if (entry.detachAny && !monstersOf(board).some(({ c }) => !c.set && (c.xyzMaterials || []).length)) return false;
  if (entry.banishFilter && banishOptions(board, entry).length < (entry.banishFromGY || 1)) return false;
  return true;
}

// The responder's options: [{ key, card, index, from?, entry }]: set cards set before this turn,
// and cards used from the hand (from: 'hand'; index is in the hand).
// Constellar Belt ("the activation of LIGHT monsters' effects cannot be negated"), Splendid Venus (Spells and
// Traps activated on its controller's field) and Traptrix Atrax (their Normal Traps): the card that says so, or null.
export function cannotBeNegated(pending, room) {
  if (!room || !pending || !pending.board) return null;
  const up = (b, row) => ((b && b[row]) || []).map(cardIn).filter((c) => exists(c) && !c.set && !c.negated);
  const own = room[pending.board] || {};
  // The activated card, wherever its cost has taken it.
  const card = [...(own.m1 || []), ...(own.st || [])].map(cardIn).filter(exists).concat(own.hand || [], own.graveyard || [], own.banishedZone || []).find((c) => c && sameCopy(c, pending)) || {};
  if (card.effectProof && pending.zone === 'monsters') return { name: 'Vehicroid Connection Zone' };
  if (pending.kind === 'monster') return card.attribute === 'LIGHT' ? [room.hostBoard, room.guestBoard].flatMap((b) => up(b, 'st')).find((c) => c.name === 'Constellar Belt') || null : null;
  return up(own, 'm1').find((c) => c.name === 'Splendid Venus' || (c.name === 'Traptrix Atrax' && pending.kind === 'trap' && card.race === 'Normal')) || null;
}
// A monster whose effects your opponent can't answer: Inzektor Crossbow - Zektarrow is equipped to it.
export const sealedBy = (card, boards) => (card ? boards.flatMap((b) => ((b && b.st) || []).map(cardIn)).find((c) => exists(c) && !c.set && !c.negated && c.name === 'Inzektor Crossbow - Zektarrow' && c.equippedTo && sameCopy(c.equippedTo, card)) || null : null);
// The effects that answer an activation with something of their own (quick-answers.js): one option each,
// { key, card, index, from: 'm1' | 'hand' | undefined, entry: null, generic, quick: the effect's place in the card's list }.
export function quickAnswers({ board, duel, pending, room }) {
  const out = [];
  if (!room || !duel || !pending || !pending.board) return out;
  const mineAt = other(pending.board), me = mineAt === 'hostBoard' ? room.host : room.opponent, theirs = room[pending.board] || {};
  const links = [pending, ...(pending.chain || [])];
  const inDamage = !!(duel.pendingAttack && duel.pendingAttack.damageStep);
  const cardOf = (a) => {
    const b = a.board === mineAt ? board : room[a.board] || {};
    const list = a.zone === 'monsters' ? (b.m1 || []).map(cardIn).filter(exists) : a.zone === 'spelltraps' ? (b.st || []).map(cardIn).filter(exists) : a.zone === 'graveyard' ? b.graveyard || [] : [];
    return list.find((c) => c && copyKey(c) === a.key) || null;
  };
  const look = (card, zone, index) => {
    if (!card || links.some((l) => sameCopy(l, card)) || lockedOut(room, card) || chainProblem(card, pending)) return;
    parseActions(card).effects.forEach((effect, quick) => {
      const waits = answerOf(effect);
      if (!waits || !(effect.from || []).includes(zone) || !!waits.aimed !== !!pending.aimed) return;
      const self = { side: 'mine', zone, index, id: card.id, ...uidOf(card), card };
      if (!waits.test(pending, { key: copyKey(card), board: mineAt, cardOf })) return;
      if (effect.outsideDamage && inDamage) return;
      if (usedAlready(duel, me, card, effect, self) || usedWhileUp(effect, self) || timingProblem(effect, duel, me, card) || boardNeedsProblem(effect, board, theirs, card) || ownNeedsProblem(effect, board, card, duel, theirs) || needsProblem(effect, board)) return;
      if (materialsOf(card) < effect.steps.filter((st) => st.do === 'detach').reduce((n, st) => n + (Number(st.n) || 0), 0)) return;
      if (effect.materialNeeds && !(card.xyzMaterials || []).some((m) => m && matchesFilter(m, effect.materialNeeds.filter))) return;
      if (counterProblem({ mine: board, theirs, steps: effect.steps, self, turn: duel.turn }) || unpaidTribute({ mine: board, theirs, steps: effect.steps, self, source: card })) return;
      // Something for it to target, as far as both players can see.
      const aims = effect.steps.find((st) => st.pick && st.pick.target);
      if (aims && !candidates({ mine: board, theirs, step: aims, self, source: card }).length) return;
      out.push({ key: `quick:${zone}:${index}:${card.id}:${quick}`, card, index, ...(zone === 'monsters' ? { from: 'm1' } : zone === 'hand' ? { from: 'hand' } : {}), entry: null, generic: true, quick });
    });
  };
  (board.m1 || []).forEach((slot, i) => { const c = cardIn(slot); if (exists(c) && !c.set && !c.negated && !geminiAsleep(c)) look(c, 'monsters', i); });
  (board.hand || []).forEach((c, i) => { if (c && /Monster/.test(c.type || '')) look(c, 'hand', i); });
  if (!pending.monstersOnly) (board.st || []).forEach((slot, i) => { const c = cardIn(slot); if (exists(c) && c.set && /Trap/.test(c.type || '') && !(c.setTurn != null && c.setTurn === duel.turn)) look(c, 'spelltraps', i); });
  return out;
}
export function findActivationResponses(x) {
  // Asked about its targets: only what waits for them (everything else was asked as it was activated).
  if (x.pending && x.pending.aimed) return x.pending.sealed ? [] : quickAnswers(x).filter((o) => !((x.pending.shut) || []).includes(copyKey(o.card)));
  // Night Beam: the cards it targets can't answer it (pending.shut).
  const shut = (x.pending && x.pending.shut) || [];
  const out = responsesTo(x).filter((o) => !shut.includes(copyKey(o.card)));
  return out.length && cannotBeNegated(x.pending, x.room) ? out.filter((o) => o.generic || (o.entry && (o.entry.handTrap || o.entry.drawing))) : out;
}
function responsesTo({ board, duel, pending, room }) {
  const out = [];
  // Super Polymerization in a Chain: nothing answers it.
  if (!board || !pending || pending.sealed) return out;
  // Gishki Vanity: nothing answers its player's "Gishki" Ritual Spells this turn.
  if (pending.kind === 'spell' && ((duel && duel.locks) || []).some((l) => l && l.kind === 'quietSummon' && l.name && l.turn === duel.turn && l.by === pending.by && String(pending.name).includes(l.name)) && ((room && cardIn(((room[pending.board] || {}).st || [])[pending.index])) || {}).race === 'Ritual') return out;
  // Uria: "Neither player can activate Spell/Trap Cards in response": only monsters answer (pending.monstersOnly).
  if (pending.monstersOnly) return findActivationResponses({ board: { ...board, st: [], hand: (board.hand || []).map((c) => (c && /Monster/.test(c.type || '') ? c : null)) }, duel, pending: { ...pending, monstersOnly: false }, room });
  for (const i of [1, 2, 3, 4, 5, 6]) {
    const card = cardIn((board.st || [])[i]);
    if (!exists(card) || !card.set || !/Trap|Spell/.test(card.type || '')) continue;
    if (duel && card.setTurn != null && card.setTurn === duel.turn) continue;
    if (room && lockedOut(room, card)) continue;
    const entry = entryAgainst(activationEntryOf(card, ACTIVATION_RESPONSES), pending) || null;
    if (entry && entry.from) continue;
    // Spell Vanishing: both cards discarded are from the hand.
    if (entry && entry.purge && withoutOne(board.hand, card).filter(Boolean).length < 2) continue;
    if (card.name === 'Spell Shield Type-8' && pending.kind === 'spell' && withoutOne(board.hand, card).some((c) => c && discardFits(c, 'Spell'))) out.push({ key: `st2:${i}:${card.id}`, card, index: i, entry: ACTIVATION_RESPONSES[TYPE8_SECOND], response: TYPE8_SECOND });
    if (entry) {
      if (!entry.kinds.includes(pending.kind)) continue;
      if (entry.allLinks && chainProblem(card, pending)) continue;
      if (entry.summoning && !pendingSummons(pending, room)) continue;
      if (entry.drawing && !pendingEffects(pending, room).some(drawsByEffect)) continue;
      if (entry.onField && pending.zone !== 'monsters') continue;
      if (entry.inGraveyard && pending.zone !== 'graveyard') continue;
      if (entry.battleOnly && !(duel && duel.phase === 'battle')) continue;
      if (entry.pay && entry.pay !== 'half' && (Number(board.lifePoints) || 0) <= entry.pay) continue;
      if (entry.discard && !withoutOne(board.hand, card).some((c) => c && discardFits(c, entry.discard))) continue;
      if (!costsPayable(board, entry, card, pending, room)) continue;
      if (entry.summonedThisTurn) {
        const activator = room && cardIn(((room[pending.board] || {}).m1 || [])[pending.index]);
        if (!activator || !activator.specialSummoned || !duel || activator.summonedTurn !== duel.turn) continue;
      }
      if (responseUsed(duel, entry, card, pending)) continue;
      out.push({ key: `st:${i}:${card.id}`, card, index: i, entry });
    } else if (NEGATE_WORDING.test(card.desc || '')) out.push({ key: `st:${i}:${card.id}`, card, index: i, entry: null });
    else if (canChain(card, i, board, room, pending) && !chainProblem(card, pending)) out.push({ key: `st:${i}:${card.id}`, card, index: i, entry: null, generic: true });
  }
  // Magic Drain: its target's player can discard 1 Spell Card to negate its effect.
  if (pending.response === 'Magic Drain') {
    (board.hand || []).forEach((card, i) => {
      if (card && /Spell/.test(card.type || '')) out.push({ key: `drain:${i}:${card.id}`, card, index: i, from: 'hand', entry: ACTIVATION_RESPONSES[MAGIC_DRAIN_ANSWER], response: MAGIC_DRAIN_ANSWER });
    });
  }
  // From the hand (Effect Veiler): during the other player's turn, against a monster on the field.
  (board.hand || []).forEach((card, i) => {
    const entry = card && activationEntryOf(card, ACTIVATION_RESPONSES);
    if (entry && entry.answersOnly) return;
    if (!entry || entry.from !== 'hand' || !entry.kinds.includes(pending.kind)) return;
    if (entry.handTrap) {
      const user = room && (pending.board === 'hostBoard' ? room.opponent : room.host);
      if (!user || !pendingSummons(pending, room) || handTrapProblem(card, { duel, me: user, them: pending.by })) return;
      if ([pending, ...(pending.chain || [])].some((l) => l.response === card.name) || ((duel && duel.used) || []).some((u) => u && u.by === user && u.turn === duel.turn && u.key === `${card.name}#activate`)) return;
    }
    if (chainProblem(card, pending)) return;
    if (entry.onField && pending.zone !== 'monsters') return;
    if (entry.inGraveyard && pending.zone !== 'graveyard') return;
    if (!entry.anyTurn && duel && duel.turnPlayer && duel.turnPlayer !== pending.by) return;
    if (entry.phases && duel && duel.phase && !entry.phases.includes(duel.phase)) return;
    if (entry.discard && !withoutOne(board.hand, card).some((c) => c && discardFits(c, entry.discard))) return;
    if (!costsPayable(board, entry, card, pending, room) || responseUsed(duel, entry, card, pending)) return;
    out.push({ key: `hand:${i}:${card.id}`, card, index: i, from: 'hand', entry });
  });
  // Quick-Play Spells from the hand, in your own turn, with a free Spell & Trap Zone.
  const me = room && pending.board ? (pending.board === 'hostBoard' ? room.opponent : room.host) : null;
  const freeZone = [1, 2, 3, 4, 5].some((z) => vacant((board.st || [])[z]));
  // (Condemned Maiden: once per Duel, in the other player's turn.)
  if (me && duel && freeZone) {
    (board.hand || []).forEach((card, i) => {
      if (!card || (duel.turnPlayer !== me && !activatesFromHand(card, board, duel, me)) || card.race !== 'Quick-Play' || activationEntryOf(card, ACTIVATION_RESPONSES) || !canChain(card, null, board, room, pending) || chainProblem(card, pending)) return;
      if (room && lockedOut(room, card)) return;
      out.push({ key: `hand:${i}:${card.id}`, card, index: i, from: 'hand', entry: null, generic: true });
    });
  }
  // Face-up Spells and Traps (The Dragon's Bead).
  for (const i of [1, 2, 3, 4, 5, 6]) {
    const card = cardIn((board.st || [])[i]);
    const entry = exists(card) && !card.set && !card.negated ? ACTIVATION_RESPONSES[card.name] : null;
    if (!entry || entry.from !== 'stUp' || !entry.kinds.includes(pending.kind) || (room && lockedOut(room, card))) continue;
    if ([pending, ...(pending.chain || [])].some((l) => l && sameCopy(l, card))) continue;
    if (entry.discard && !(board.hand || []).some((c) => c && discardFits(c, entry.discard))) continue;
    if (!costsPayable(board, entry, card, pending, room) || responseUsed(duel, entry, card, pending)) continue;
    out.push({ key: `up:${i}:${card.id}`, card, index: i, from: 'stUp', entry });
  }
  // From the graveyard (Bujingi Turtle), one of each name.
  (board.graveyard || []).forEach((card, i) => {
    const entry = card && ACTIVATION_RESPONSES[card.name];
    if (!entry || entry.from !== 'graveyard' || !entry.kinds.includes(pending.kind) || out.some((o) => o.from === 'graveyard' && o.card.name === card.name)) return;
    if (entry.theirTurn && duel && duel.turnPlayer && duel.turnPlayer !== pending.by) return;
    if ((room && lockedOut(room, card)) || !costsPayable(board, entry, card, pending, room) || responseUsed(duel, entry, card, pending)) return;
    out.push({ key: `gy:${i}:${card.id}`, card, index: i, from: 'graveyard', entry });
  });
  // Face-up Xyz Monsters (Evolzar Dolkka): enough materials, face-up, not negated, either turn.
  for (const i of [1, 2, 3, 4, 5]) {
    const card = cardIn((board.m1 || [])[i]);
    const entry = exists(card) && !card.negated && !geminiAsleep(card) ? entryAgainst(activationEntryOf(card, ACTIVATION_RESPONSES), pending) : null;
    if (entry && !!entry.faceDown !== !!card.set) continue;
    if (entry && entry.onField && pending.zone !== 'monsters') continue;
    if (!entry || entry.from !== 'm1' || !entry.kinds.includes(pending.kind)) continue;
    if (materialsOf(card) < (entry.detach || 0)) continue;
    if (room && lockedOut(room, card)) continue;
    if (entry.battleOnly && !(duel && duel.phase === 'battle')) continue;
    if (entry.theirTurn && duel && duel.turnPlayer && duel.turnPlayer !== pending.by) continue;
    if (entry.myTurn && duel && duel.turnPlayer && duel.turnPlayer === pending.by) continue;
    if (entry.emptyHand && (board.hand || []).length) continue;
    if (entry.sameHands && !(room && pending.board && room[pending.board] && (room[pending.board].hand || []).length === (board.hand || []).length)) continue;
    if (entry.discard && !(board.hand || []).some((c) => c && discardFits(c, entry.discard))) continue;
    if (entry.banishFromGY && (board.graveyard || []).length < entry.banishFromGY) continue;
    if (entry.mill && (Number(board.deckCount) || 0) < entry.mill) continue;
    if (!costsPayable(board, entry, card, pending, room)) continue;
    if (entry.arcana && card.arcana !== entry.arcana) continue;
    if (entry.losesAtk && currentStats({ hostBoard: board, guestBoard: {} }, 'hostBoard', i).atk < entry.losesAtk) continue;
    if (entry.loses) { const st = currentStats({ hostBoard: board, guestBoard: {} }, 'hostBoard', i); if (st.atk < entry.loses || st.def < entry.loses) continue; }
    if (entry.specialSummonedOnly) {
      const activator = room && cardIn(((room[pending.board] || {}).m1 || [])[pending.index]);
      if (pending.zone !== 'monsters' || !activator || !activator.specialSummoned) continue;
    }
    if (responseUsed(duel, entry, card, pending)) continue;
    out.push({ key: `m1:${i}:${card.id}`, card, index: i, from: 'm1', entry });
  }
  for (const o of quickAnswers({ board, duel, pending, room })) if (!out.some((y) => y.generic && !y.from && o.from === undefined && y.index === o.index)) out.push(o);
  return out.sort((a, b) => (a.entry ? 0 : 1) - (b.entry ? 0 : 1));
}

// The server rule: a new pendingActivation stays open only if the other player could answer;
// one from an earlier turn closes.
export function applyActivationWindow(previous, next) {
  if (!next || !next.duel) return next;
  const duel = next.duel;
  const p = duel.pendingActivation;
  if (!p) return next;
  const was = previous && previous.duel && previous.duel.pendingActivation;
  // A window never closes without an answer for the link that opened it: a phone is waiting on it.
  if (duel.result || p.turn !== duel.turn) {
    const at = ((Array.isArray(p.chain) && p.chain[0]) || p).at;
    const answered = at == null || (duel.activationAnswer && duel.activationAnswer.at === at);
    return { ...next, duel: { ...duel, pendingActivation: null, ...(answered ? {} : { activationAnswer: { at, by: null, negated: false, closed: duel.result ? 'result' : 'turn' } }) } };
  }
  if (was && was.at === p.at) return next;
  if ((Array.isArray(p.chain) && p.chain.length) || p.summon) return next; // applyChainRule
  if ((!p.aimed && asksAlways(next, other(p.board))) || findActivationResponses({ board: next[other(p.board)], duel, pending: p, room: next }).length) return next;
  if (p.aimed) return { ...next, duel: { ...duel, pendingActivation: null, activationAnswer: { at: p.at, by: null, negated: false } } };
  const becomes = dianaira(next, p);
  const ev = duel.event ? [].concat(duel.event) : [];
  return { ...next, duel: { ...duel, pendingActivation: null, activationAnswer: { at: p.at, by: null, negated: false, ...(becomes ? { retarget: becomes.retarget } : {}) }, reveal: revealOf(p), ...(becomes ? { used: [...(duel.used || []).filter((u) => u && (u.duel || u.turn === duel.turn)), becomes.used], event: [...ev, becomes.event] } : {}) } };
}
// Fabled Dianaira: once per turn, the first Normal Spell of her player's opponent becomes "Your opponent discards 1 card".
function dianaira(room, link) {
  if (link.kind !== 'spell' || !link.normal) return null;
  const foe = other(link.board), by = foe === 'hostBoard' ? room.host : room.opponent, key = 'Fabled Dianaira#becomes', turn = room.duel.turn;
  const queen = ((room[foe] || {}).m1 || []).map(cardIn).find((c) => exists(c) && !c.set && !c.negated && c.name === 'Fabled Dianaira');
  if (!queen || (room.duel.used || []).some((u) => u && u.key === key && u.by === by && u.turn === turn)) return null;
  return { retarget: { by, name: queen.name, id: queen.id, where: 'dianaira' }, used: { by, key, turn }, event: { by, kind: 'effectBecame', name: queen.name, target: link.name } };
}
// Whether the player of that board asked to be asked every time (room.alwaysAsk).
export function asksAlways(room, board) {
  const name = room && (board === 'hostBoard' ? room.host : room.opponent);
  return !!(name && room.alwaysAsk && room.alwaysAsk[name]);
}
const revealOf = (p) => ({ by: p.by, name: p.name, id: p.id, ...uidOf(p), kind: p.kind, zone: p.zone, ...(Array.isArray(p.chain) && p.chain.length ? { first: p.chain[0].at } : {}), index: p.index, at: p.at, ...(p.target ? { target: p.target } : {}), ...(p.mayAttack ? { mayAttack: true } : {}) });

const copyBoard = (b) => ({ ...b, m1: [...(b.m1 || [])], st: [...(b.st || [])], graveyard: [...(b.graveyard || [])], hand: [...(b.hand || [])], banishedZone: [...(b.banishedZone || [])] });

// Using a response: its costs, paid when it's added to the Chain. The card goes to the graveyard
// (or, without an entry, is only flipped face-up), the LP and the discard are paid.
export function payResponse({ option, responder, discard, banish, tribute, turn }) {
  const r = copyBoard(responder);
  const card = option.card;
  const entry = option.entry;
  if (!entry) { r.st[option.index] = { ...card, set: false }; return r; }
  const payDiscard = () => {
    if (!entry.discard || !discard) return;
    const i = r.hand.findIndex((c) => c && sameCopy(c, discard));
    if (i >= 0) r.graveyard.push(leaving(r.hand.splice(i, 1)[0]));
  };
  const payExtras = () => {
    // Xyz Block: a material off the Xyz Monster of yours with the most.
    if (entry.detachAny) {
      const most = monstersOf(r).filter(({ c }) => !c.set && (c.xyzMaterials || []).length).sort((a, b) => b.c.xyzMaterials.length - a.c.xyzMaterials.length)[0];
      if (most) { r.m1 = [...r.m1]; detach({ board: r, index: most.i, n: entry.detachAny }); }
    }
    if (entry.tribute) {
      // Spell Vanishing: not the card already chosen as the discard.
      const open = tributeOptions(r, entry, card).filter((o) => !(entry.purge && discard && sameCopy(o.card, discard)));
      const pick = open.find((o) => isIt(o.card, copyKey(tribute) ?? tribute)) || open[0];
      if (pick && PILES.includes(pick.row)) {
        // Disarm, Parry, Oh F!sh!: shuffled into the Deck by the server; Burgeoning Whirlflame: sent to the graveyard.
        r[pick.row] = [...r[pick.row]];
        const [back] = r[pick.row].splice(pick.index, 1);
        if (entry.tribute.to === 'graveyard') r.graveyard.push(leaving(back));
        else r.returning = [...(r.returning || []), { pile: 'mainDeck', card: leaving(back) }];
      } else if (pick && entry.tribute.to === 'faceDown') {
        r[pick.row] = [...r[pick.row]];
        r[pick.row][pick.index] = { ...pick.card, set: true, defensePosition: true };
      } else if (pick && entry.tribute.to) {
        // Mist Valley Apex Avian: a card of yours back to its owner's hand; Phoenix Gearfried: an Equip Card sent away.
        r[pick.row] = [...r[pick.row]];
        r[pick.row][pick.index] = emptySlot();
        for (const m of pick.card.xyzMaterials || []) r.graveyard.push(leaving(m));
        const { xyzMaterials, equippedTo, ...back } = leaving(pick.card);
        if (pick.card.isToken) { /* gone */ } else if (entry.tribute.to === 'hand' && !/Fusion|Synchro|XYZ/.test(back.type || '')) r.hand.push(back);
        else if (entry.tribute.to === 'hand') r.returning = [...(r.returning || []), { pile: 'extraDeck', card: back }];
        else if (entry.tribute.to === 'banished') r.banishedZone = [...(r.banishedZone || []), { ...back, comesBackBy: card.name }];
        else r.graveyard.push(back);
      } else if (pick) {
        r.m1 = [...r.m1];
        r.m1[pick.index] = emptySlot();
        for (const m of pick.card.xyzMaterials || []) r.graveyard.push(leaving(m));
        if (!pick.card.isToken) r.graveyard.push(leaving(pick.card));
        // Do a Barrel Roll: every one of them (Tokens, so nothing goes to the graveyard).
        if (entry.tribute.all) for (const o of tributeOptions(r, entry, card)) { r.m1[o.index] = emptySlot(); if (!o.card.isToken) r.graveyard.push(leaving(o.card)); }
      }
    }
    if (entry.spellCounters) takeSpellCounters(r, entry.spellCounters);
    if (entry.banishFromGY) {
      const ids = new Set((banish || []).slice(0, entry.banishFromGY));
      const fits = (c) => c && (!entry.banishFilter || matchesFilter(c, entry.banishFilter));
      const chosen = r.graveyard.filter((c) => fits(c) && ids.has(c.id));
      const gone = [...chosen, ...r.graveyard.filter((c) => fits(c) && !ids.has(c.id))].slice(0, entry.banishFromGY);
      const out = new Set(gone.map(copyKey));
      r.graveyard = r.graveyard.filter((c) => !(c && out.has(copyKey(c))));
      r.banishedZone = [...(r.banishedZone || []), ...gone];
    }
  };
  if (option.from === 'm1') {
    r.m1 = [...r.m1];
    if (entry.detach) detach({ board: r, index: option.index, n: entry.detach });
    if (entry.flipUp) { const here = cardIn(r.m1[option.index]); if (exists(here)) r.m1[option.index] = { ...here, set: false, defensePosition: true }; }
    if (entry.losesAtk) { const c = cardIn(r.m1[option.index]); const g = { atk: 0, def: 0, ...(c.gained || {}) }; r.m1[option.index] = { ...c, gained: { ...g, atk: (Number(g.atk) || 0) - entry.losesAtk } }; }
    if (entry.loses) { const c = cardIn(r.m1[option.index]); const g = { atk: 0, def: 0, ...(c.gained || {}) }; r.m1[option.index] = { ...c, gained: { ...g, atk: (Number(g.atk) || 0) - entry.loses, def: (Number(g.def) || 0) - entry.loses } }; }
    if (entry.tributeSelf) {
      const here = cardIn(r.m1[option.index]);
      if (exists(here)) {
        r.m1[option.index] = emptySlot();
        for (const m of here.xyzMaterials || []) r.graveyard.push(leaving(m));
        // Stardust Dragon: "During the End Phase, if this effect was activated this turn" (card.selfActivatedTurn).
        r.graveyard.push(turn != null ? { ...leaving(here), selfActivatedTurn: turn } : leaving(here));
      }
    }
    payDiscard();
    payExtras();
    return r;
  }
  if (option.from === 'stUp') {
    r.st = [...r.st];
    if (entry.sendSelf) { r.st[option.index] = emptySlot(); r.graveyard.push(leaving(card)); } else if (entry.onceEver) r.st[option.index] = { ...cardIn(r.st[option.index]), answered: true };
    payDiscard();
    payExtras();
    return r;
  }
  if (option.from === 'graveyard') {
    const i = r.graveyard.findIndex((c) => c && sameCopy(c, card));
    if (i >= 0) r.banishedZone.push(leaving(r.graveyard.splice(i, 1)[0]));
    payDiscard();
    payExtras();
    return r;
  }
  if (option.from === 'hand') {
    const i = r.hand.findIndex((c) => c && sameCopy(c, card));
    if (i >= 0 && !entry.keepsSelf) r.hand.splice(i, 1);
  } else r.st[option.index] = emptySlot();
  if (!entry.keepsSelf) r.graveyard.push(leaving(card));
  const lp = Number(r.lifePoints) || 0;
  if (entry.pay) r.lifePoints = Math.max(0, lp - (entry.pay === 'half' ? Math.floor(lp / 2) : entry.pay));
  payDiscard();
  payExtras();
  return r;
}

// An entry read from the card's text goes in its link (without its other sentences), for the server.
export const readEntryOf = (option) => {
  if (!option || !option.entry || option.generic || ACTIVATION_RESPONSES[option.response || (option.card && option.card.name)]) return null;
  const { others, ...entry } = option.entry;
  return entry;
};
export const entryOfLink = (link) => (link && (ACTIVATION_RESPONSES[link.response] || link.readEntry)) || null;

// The link a response adds to the Chain.
export function linkFor({ option, by, board, turn, under }) {
  const { chain = [], passed: _, ...below } = under;
  return {
    by, board, kind: activationKind(option.card), name: option.card.name, id: option.card.id, ...uidOf(option.card),
    zone: option.from === 'hand' ? 'hand' : option.from === 'graveyard' ? 'graveyard' : option.from === 'm1' ? 'monsters' : 'spelltraps', index: option.index, at: Math.max(Date.now(), (under.at || 0) + 1), turn,
    response: option.response || option.card.name, chain: [...chain, below], ...(option.generic ? { generic: true, ...(option.quick != null ? { quick: option.quick } : {}), ...(option.choice != null ? { choice: option.choice } : {}), ...(option.paid && option.paid.length ? { paid: option.paid } : {}) } : {}),
    ...(readEntryOf(option) ? { readEntry: readEntryOf(option) } : {}),
    ...(option.generic && unanswerable(option.card) ? { sealed: true } : {}),
  };
}

// A response resolving against the link under it (target): its card is destroyed where it is (a
// Spell or Trap; the monster for Divine Wrath), or the monster's effects are negated (Effect
// Veiler). owner/target: the boards of the response's and the target's players.
export function resolveResponse({ entry, target, owner, targetBoard, names }) {
  const r = copyBoard(owner);
  const a = copyBoard(targetBoard);
  // Photon Strike Bounzer: the effect is negated (the monster stays) and its player takes damage.
  if (entry.damage) {
    a.lifePoints = Math.max(0, (Number(a.lifePoints) || 0) - entry.damage);
    return { owner: r, targetBoard: a };
  }
  // Dark Bribe: the activator draws (the server does it, from their stored Deck).
  if (entry.opponentDraws) a.returning = [...(a.returning || []), { draw: entry.opponentDraws }];
  // Jar Robber: its own player draws.
  if (entry.draws) r.returning = [...(r.returning || []), { draw: entry.draws }];
  if (entry.negateMonster) {
    const here = target.zone === 'monsters' ? cardIn(a.m1[target.index]) : null;
    if (exists(here) && sameCopy(here, target)) {
      const updated = { ...here, negated: target.turn || true };
      a.m1[target.index] = a.m1[target.index] && a.m1[target.index].card ? { ...a.m1[target.index], card: updated } : updated;
    }
    return { owner: r, targetBoard: a };
  }
  const row = target.zone === 'monsters' ? 'm1' : target.zone === 'spelltraps' ? 'st' : null;
  // Malfunction: Set again; Memory Loss: turned to Defense Position.
  if ((entry.setAgain && row === 'st') || (entry.toDefense && row === 'm1')) {
    const here = cardIn(a[row][target.index]);
    if (exists(here) && sameCopy(here, target)) {
      const now = entry.setAgain ? { ...here, set: true } : { ...here, defensePosition: true };
      a[row][target.index] = a[row][target.index].card ? { ...a[row][target.index], card: now } : now;
    }
    return { owner: r, targetBoard: a };
  }
  // Where it goes: banished, shuffled into the Deck, back to the hand, or the graveyard.
  const sendAway = (home, card) => {
    if (entry.banishIt) home.banishedZone.push(leaving(card));
    else if (entry.toDeck) home.returning = [...(home.returning || []), { pile: /Fusion|Synchro|XYZ/.test(card.type || '') ? 'extraDeck' : 'mainDeck', card: leaving(card) }];
    else if (entry.toHand && !/Fusion|Synchro|XYZ/.test(card.type || '')) home.hand.push(leaving(card));
    else home.graveyard.push(leaving(card));
  };
  const moves = entry.destroyMonster || entry.banishIt || entry.toDeck || entry.toHand;
  if (row && (row === 'st' || moves)) {
    const here = cardIn(a[row][target.index]);
    if (exists(here) && sameCopy(here, target)) {
      a[row][target.index] = emptySlot();
      const home = here.user === names.owner ? r : a;
      if (here.isToken) { /* a Token is gone */ } else if (row === 'st' || moves) sendAway(home, here);
      for (const m of here.xyzMaterials || []) home.graveyard.push(leaving(m));
    }
  } else if ((target.zone === 'graveyard' || target.zone === 'hand') && (entry.banishIt || entry.toDeck)) {
    // Debunk: "a monster effect is activated in the hand or GY: ... banish it".
    const pile = target.zone === 'graveyard' ? 'graveyard' : 'hand';
    const at = a[pile].findIndex((c) => c && sameCopy(c, target));
    if (at >= 0) sendAway(a, a[pile].splice(at, 1)[0]);
  }
  // Majestic Star Dragon: "negate the activation, and if you do, destroy all cards your opponent controls".
  if (entry.destroyAllTheirs) {
    for (const row of ['m1', 'st']) (a[row] || []).forEach((slot, i) => {
      const here = cardIn(slot);
      if (!exists(here)) return;
      a[row][i] = emptySlot();
      if (here.isToken) return;
      const home = here.user === names.owner ? r : a;
      home.graveyard.push(leaving(here));
      for (const m of here.xyzMaterials || []) home.graveyard.push(leaving(m));
    });
  }
  return { owner: r, targetBoard: a };
}

// Uses one option and resolves it at once (a Chain of two): { responder, activator, negated }.
export function applyActivationResponse({ option, responder, activator, pending, discard, names }) {
  const paid = payResponse({ option, responder, discard, turn: pending && pending.turn });
  if (!option.entry) return { responder: paid, activator: copyBoard(activator), negated: false };
  const r = resolveResponse({ entry: option.entry, target: pending, owner: paid, targetBoard: activator, names: { owner: names.responder, target: names.activator } });
  return { responder: r.owner, activator: r.targetBoard, negated: true };
}

const BOARD_OF = { hostBoard: 'host', guestBoard: 'opponent' };
// The server rule for a Chain: once the player who could respond passes (pendingActivation.passed),
// or a new link has nothing that could answer it, the links resolve from the top down.
export function applyChainRule(previous, next) {
  if (!next || !next.duel) return next;
  const p = next.duel.pendingActivation;
  if (!p) return next;
  const was = previous && previous.duel && previous.duel.pendingActivation;
  // Not a window: a late "passed" or "finished" written to one that has closed meanwhile.
  if (typeof p !== 'object' || p.at == null) return { ...next, duel: { ...next.duel, pendingActivation: null } };
  if (next.duel.result) return next;
  const chain = Array.isArray(p.chain) ? p.chain : [];
  // A response to a window that has closed meanwhile (its answer is there): too late.
  const given = previous && previous.duel && previous.duel.activationAnswer;
  if (!was && chain.length && given && chain[0] && given.at === chain[0].at) return { ...next, duel: { ...next.duel, pendingActivation: null, activationAnswer: given } };
  const fresh = !(was && was.at === p.at);
  // A Summon response (Bottomless Trap Hole) is the first link of a Chain of its own.
  const stuck = (chain.length || p.summon) && fresh && (p.sealed || !asksAlways(next, other(p.board))) && !findActivationResponses({ board: next[other(p.board)], duel: next.duel, pending: p, room: next }).length;
  // Naturia Beast's cost, the top cards of its player's Deck: the server sends them (settleReturns),
  // when the link is added.
  const millCost = fresh && p.response && entryOfLink(p) && entryOfLink(p).mill;
  if (millCost) next = { ...next, [p.board]: { ...next[p.board], returning: [...(next[p.board].returning || []), { mill: millCost }] } };
  if (!p.passed && !stuck) return next;
  if (p.resolving) return next; // a generic link's player is carrying it out
  const links = [...chain, p];
  const boards = { hostBoard: next.hostBoard, guestBoard: next.guestBoard };
  const negatedAt = new Set(p.negatedLinks || []);
  const followUps = [];
  let sweep = null; // Vanity's Call: the link that negated all the others
  const comeBack = []; // Bending Destiny: what it banished returns to the hand in the End Phase (later.js)
  let reflect = 0;
  let retarget = null;
  const resolved = new Set(p.resolved || []);
  const events = [];
  const used = [];
  const locks = [];
  // What the links resolved so far leave behind: also when the Chain waits for a player to carry out a link.
  const setUp = () => {
    const back = comeBack.length ? { later: [...(next.duel.later || []), ...comeBack] } : {};
    const later = followUps.length ? { followUps: [...(next.duel.followUps || []).filter((x) => x && x.turn === next.duel.turn), ...followUps] } : {};
    const usedNow = used.length ? { used: [...(next.duel.used || []).filter((u) => u && (u.duel || u.turn === next.duel.turn)), ...used] } : {};
    const locked = locks.length ? { locks: [...(next.duel.locks || []).filter((l) => l && l.turn >= next.duel.turn), ...locks] } : {};
    return { ...usedNow, ...locked, ...later, ...back };
  };
  const ev = next.duel.event;
  const before = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
  // The other player never saw this link (they couldn't respond to it): their screen shows it.
  const reveal = stuck ? { reveal: revealOf(p) } : {};
  for (let i = links.length - 1; i >= 1; i--) {
    const link = links[i];
    if (resolved.has(link.at)) continue;
    resolved.add(link.at);
    // Maxx "C" counts as used also when it was negated.
    if (link.response && (ACTIVATION_RESPONSES[link.response] || {}).handTrap) used.push({ by: link.by, key: `${link.response}#activate`, turn: next.duel.turn });
    if (negatedAt.has(link.at)) continue;
    if (link.generic) {
      // Its player's screen carries it out, then the Chain goes on (pendingActivation.resolved).
      const waiting = { ...p, passed: true, resolving: link.at, resolved: [...resolved].filter((at) => at !== link.at), negatedLinks: [...negatedAt] };
      return { ...next, ...boards, duel: { ...next.duel, ...setUp(), pendingActivation: waiting, ...reveal, event: [...before, ...events] } };
    }
    const target = links[i - 1];
    const entry = entryOfLink(link);
    if (!entry || link.board === target.board) continue;
    if (entry.handTrap) {
      locks.push(handTrapLock({ name: link.response }, { duel: next.duel, me: link.by, them: target.by }));
      events.push({ by: link.by, kind: 'effect', name: link.response, steps: ['Draw 1 card each time their opponent Special Summons this turn'] });
      continue;
    }
    if (entry.drawing) {
      locks.push({ by: link.by, turn: next.duel.turn, kind: 'muko', user: target.by, name: target.name, source: link.response, ids: [] });
      events.push({ by: link.by, kind: 'effect', name: link.response, steps: [`Discard the cards ${target.name} draws`] });
      continue;
    }
    // Dragonic Knight: the activated effect goes ahead, without the card it targeted.
    if (entry.goesOn) {
      events.push({ by: link.by, kind: 'effect', name: link.response, steps: [entry.tribute ? 'Send the targeted card to the graveyard' : 'Special Summon itself from the hand'] });
      if (i === 1 && entry.tribute) retarget = { by: link.by, name: link.response, id: link.id, where: 'gone' };
      followUps.push({ user: link.by, id: copyKey(link), name: link.response, target: target.name, at: link.at, turn: next.duel.turn, inHand: true, goesOn: true });
      continue;
    }
    // Barrel Behind the Door: the activated effect goes ahead, but its player takes the damage.
    if (entry.reflect) {
      if (i === 1) reflect = entry.reflect;
      events.push({ by: link.by, kind: 'reflectedDamage', name: link.response, target: target.name, ...(entry.reflect === 'absorb' ? { absorb: true } : {}), ...(['guard', 'void', 'spare', 'fake'].includes(entry.reflect) ? { stopped: entry.reflect } : {}) });
      if (entry.then) followUps.push({ user: link.by, id: link.id, name: link.response, target: target.name, at: link.at, turn: next.duel.turn, stopped: true });
      continue;
    }
    const r = entry.retarget ? { owner: boards[link.board], targetBoard: boards[target.board] } : resolveResponse({ entry, target, owner: boards[link.board], targetBoard: boards[target.board], names: { owner: link.by } });
    boards[link.board] = r.owner;
    boards[target.board] = r.targetBoard;
    if (entry.retarget) {
      if (i === 1) retarget = { by: link.by, name: link.response, id: link.id, where: entry.retarget };
      events.push(entry.retarget === 'player' ? { by: link.by, kind: 'effect', name: link.response, steps: [`${target.name} is applied to the other player`] } : { by: link.by, kind: BECAME[entry.retarget] ? 'effectBecame' : 'retargeted', name: link.response, target: target.name });
      if (entry.oncePerTurn) used.push(responseUse(link, next.duel.turn));
      continue;
    }
    if (entry.returnsEnd) comeBack.push({ user: link.by, turn: next.duel.turn, at: 'end', kind: 'toHand', ids: [copyKey(target)], source: link.response });
    // Spell Vanishing: the Spells with its name in that player's hand, and in their Deck (duelDecks.js settleReturns).
    if (entry.purge) {
      const b = boards[target.board], same = (c) => c && c.name === target.name && /Spell/.test(c.type || '');
      boards[target.board] = { ...b, hand: (b.hand || []).filter((c) => !same(c)), graveyard: [...(b.graveyard || []), ...(b.hand || []).filter(same).map(leaving)], returning: [...(b.returning || []), { purge: target.name }] };
    }
    negatedAt.add(target.at);
    // Vanity's Call: "Negate the activation and effects of all other cards in the same Chain, and destroy them."
    if (entry.allLinks) {
      sweep = link;
      for (const lower of links.slice(0, i - 1)) {
        if (negatedAt.has(lower.at)) continue;
        const foe = other(lower.board), gone = resolveResponse({ entry, target: lower, owner: boards[foe], targetBoard: boards[lower.board], names: { owner: next[BOARD_OF[foe]] } });
        boards[foe] = gone.owner;
        boards[lower.board] = gone.targetBoard;
        negatedAt.add(lower.at);
        events.push({ by: link.by, kind: 'negatedActivation', name: link.response, target: lower.response || lower.name });
      }
    }
    // "..., then you can ...": offered to its player once the Chain is done (triggers.js).
    if (entry.then) followUps.push({ user: link.by, id: link.id, name: link.response, target: target.name, ...(entry.thenHit ? { chosen: [copyKey(target)] } : {}), at: link.at, turn: next.duel.turn });
    events.push({ by: link.by, kind: 'negatedActivation', name: link.response, target: target.name });
    if (entry.oncePerTurn) used.push(responseUse(link, next.duel.turn));
  }
  const negated = links.map((l) => negatedAt.has(l.at));
  const becomes = !negated[0] && !retarget && dianaira({ ...next, ...boards }, { ...links[0], normal: links[0].normal || p.normal });
  if (becomes) { retarget = becomes.retarget; used.push(becomes.used); events.push(becomes.event); }
  // A Summon response at the bottom that wasn't negated: it resolves (the server does it, as
  // there's no one waiting to carry it out).
  const base = links[0];
  if (base.summon && !negated[0]) {
    const entry = SUMMON_RESPONSES[base.response] || base.readEntry;
    const summonBoard = base.summon.board;
    if (entry && summonBoard !== base.board) {
      const r = resolveSummonResponse({ entry, responder: boards[base.board], summoner: boards[summonBoard], pending: base.summon, names: { responder: base.by, summoner: base.summon.by }, picked: base.picked });
      boards[base.board] = r.responder;
      boards[summonBoard] = r.summoner;
      if (entry.returnsEnd && r.destroyed.length) comeBack.push({ user: base.by, turn: next.duel.turn, at: 'end', kind: 'toHand', ids: base.summon.summons.map(copyKey), source: base.response });
      events.push({ by: base.by, kind: 'summonResponse', name: base.response, destroyed: r.destroyed, banish: !!entry.banish, ...(entry.toHand ? { toHand: true } : {}) });
      // Gravity Collapse: "Your opponent cannot Summon a monster until the End Phase of this turn."
      if (entry.locksSummons) locks.push({ by: base.summon.by, turn: next.duel.turn, kind: 'noSummon', source: base.response, foe: true });
      if (entry.oncePerTurn && base.zone === 'monsters') used.push(responseUse(base, next.duel.turn));
    }
  }
  if (!events.length && links.length === 1 && !p.aimed) events.push({ by: next[BOARD_OF[other(p.board)]] || null, kind: 'noActivationResponse' });
  // Which link negated the bottom one: the one right above it.
  const answer = { at: links[0].at, by: links[1] ? (sweep || links[1]).by : null, negated: negated[0], ...(negated[0] ? { name: (sweep || links[1]).response } : {}), ...(reflect && !negated[0] ? { reflect } : {}), ...(retarget && !negated[0] ? { retarget } : {}) };
  // Lightning Punisher, Iris: a Chain of 3 or more links, none with the same name.
  const chainNames = links.map((l) => l.response || l.name);
  // Which activations were negated, by whom (Van'Dalgyon, Naturia Forest, Tatakawa Knight: moments.js).
  const stoppers = links.flatMap((l, i) => {
    const by = negatedAt.has(l.at) && (sweep && sweep.at !== l.at ? sweep : links[i + 1]);
    if (!by) return [];
    const src = ['m1', 'st', 'hand', 'graveyard', 'banishedZone'].flatMap((z) => (boards[by.board] && boards[by.board][z]) || []).map(cardIn).find((c) => c && sameCopy(c, by));
    return [{ by: by.by, with: by.response || by.name, of: l.by, name: l.name, kind: l.kind, ...(by.kind === 'trap' && src && src.race === 'Counter' ? { counterTrap: true } : {}) }];
  });
  const noted = stoppers.length ? { lastNegated: { at: p.at, turn: next.duel.turn, links: stoppers } } : {};
  const long = links.length >= 2 ? { longChain: { at: p.at, n: links.length, distinct: new Set(chainNames).size === links.length, main1: next.duel.phase === 'main1' ? next.duel.turn : (next.duel.longChain || {}).main1 || null } } : {};
  return { ...next, ...boards, duel: { ...next.duel, ...setUp(), ...reveal, ...long, ...noted, pendingActivation: null, activationAnswer: answer, event: [...before, ...events] } };
}

// What an attack response does after damage calculation (its modifiers carry afterBattle; top-rules.js adds the entry).
export const AFTER_BATTLE = {
  'Arcana Force EX - The Dark Ruler': { then: 'Destroy all cards on the field.', what: 'was destroyed (its coin came up tails)',
    thenSteps: [{ do: 'move', pick: { from: ['monsters', 'spelltraps'], side: 'either', filter: { kind: 'card' }, n: 1, all: true, upTo: false }, to: 'graveyard', destroy: true, say: 'Destroy all cards on the field' }] },
  'Vicious Claw': { then: 'Destroy 1 monster, except the one that battled the equipped monster, inflict 600 damage to your opponent, then Special Summon 1 "Evil Token" on their side of the field.', what: 'returned to your hand', notChosen: true,
    thenSteps: [{ do: 'move', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true, say: 'Destroy 1 monster, except the one that battled the equipped monster' },
      { do: 'lp', who: 'opponent', amount: -600 },
      { do: 'token', n: 1, side: 'theirs', token: { name: 'Evil Token', race: 'Fiend', attribute: 'DARK', level: 7, atk: 2500, def: 2500 }, position: null }] },
  "Tyrant's Tantrum": { then: 'Send 1 Spell Card from your Deck to the Graveyard.', what: 'makes you send a Spell from your Deck for the Spell you activated',
    thenSteps: [{ do: 'move', pick: { from: ['deck'], side: 'mine', filter: { kind: 'spell' }, n: 1, all: false, upTo: false }, to: 'graveyard', say: 'Send 1 Spell Card from your Deck to the graveyard' }] },
  // Clear World: for the player with an EARTH (Standby Phase) or WATER (End Phase) monster.
  'Clear World: EARTH': { then: 'Destroy 1 face-up Defense Position monster you control.', what: 'applies in your Standby Phase (EARTH)',
    thenSteps: [{ do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster', faceUp: true, defense: true }, n: 1, all: false, upTo: false, targets: true }, to: 'graveyard', destroy: true, say: 'Target 1 face-up Defense Position monster you control; destroy it' }] },
  'Clear World: WATER': { then: 'Discard 1 card.', what: 'applied in your End Phase (WATER)', thenNeeds: [{ handMin: 1 }],
    thenSteps: [{ do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard', discard: true, say: 'Discard 1 card' }] },
  Horseytail: { then: 'Send 1 card from your hand to the Graveyard.', thenNeeds: [{ handMin: 1 }],
    thenSteps: [{ do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard', say: 'Send 1 card from your hand to the graveyard' }] },
  'Reanimation Wave': { then: 'Special Summon the selected Synchro Monster from your Graveyard.', chosen: true,
    thenSteps: [{ do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster', frame: 'synchro' }, n: 1, all: false, upTo: false }, to: 'field', say: 'Special Summon the selected Synchro Monster from your graveyard' }] },
  'Spellbook of Power': { then: 'You can add 1 "Spellbook" Spell from your Deck to your hand.', what: 'applies: its monster destroyed a monster by battle',
    thenSteps: [{ do: 'move', pick: { from: ['deck'], side: 'mine', filter: { named: 'Spellbook', kind: 'spell' }, n: 1, all: false, upTo: false }, to: 'hand', optional: true, say: 'Add 1 "Spellbook" Spell from your Deck to your hand' }] },
  'Desperate Tag': { then: 'Special Summon 1 Level 4 or lower Warrior monster from your hand.', thenNeeds: [{ pile: 'hand', min: 1, filter: { kind: 'monster', race: 'Warrior', levelMax: 4 } }],
    thenSteps: [{ do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'monster', race: 'Warrior', levelMax: 4 }, n: 1, all: false, upTo: false }, to: 'field', say: 'Special Summon 1 Level 4 or lower Warrior monster from your hand' }] },
  'Fake Explosion': { then: 'Special Summon 1 "Summon Reactor SK" from your hand or Graveyard.' },
};
// The effect a duel.followUps entry offers its player: the card's `then` words, read as an effect.
export function followUpEffect(x, card) {
  const entry = x && (x.afterBattle ? AFTER_BATTLE : ACTIVATION_RESPONSES)[x.name];
  if (!entry || !entry.then) return null;
  const needs = entry.thenNeeds ? { boardNeeds: entry.thenNeeds } : {};
  const read = parseActions({ id: `then:${x.name}`, name: x.name, type: (card && card.type) || 'Trap Card', race: 'Normal', desc: entry.then });
  // Retort: "a card with that name", the negated card's.
  const steps = entry.sameNameInGY ? entry.thenSteps.map((st) => ({ ...st, pick: { ...st.pick, filter: { ...st.pick.filter, names: [x.target] } } }))
    : entry.notChosen ? entry.thenSteps.map((st) => (st.pick ? { ...st, pick: { ...st.pick, filter: { ...st.pick.filter, notIds: x.chosen || [] } } } : st))
    : entry.chosen ? entry.thenSteps.map((st) => ({ ...st, pick: { ...st.pick, filter: { ...st.pick.filter, ids: x.chosen || [] } } }))
    : entry.thenHit ? entry.thenSteps.map((st) => (st.pick ? { ...st, pick: { ...st.pick, filter: { ...st.pick.filter, ids: x.chosen || [] } } } : st)) : entry.thenSteps;
  if (steps) return { text: entry.then, steps, note: null, from: ['monsters', 'graveyard', 'spelltraps'], trigger: 'followUp', noResponse: true, ...needs };
  const effect = read.effects[0];
  return effect && !read.left.length ? { ...effect, trigger: 'followUp', limit: undefined, noResponse: true, text: entry.then, ...needs } : null;
}

// Mystical Refpanel: a Spell's step for the other player ("inflict damage to your opponent", "draw 2 cards").
const TURNED = { draw: 'drawTheirs', drawTheirs: 'draw', mill: 'millTheirs', millTheirs: 'mill' };
export function forOtherPlayer(step) {
  if (step.do === 'lp' && ['me', 'opponent'].includes(step.who)) return { ...step, who: step.who === 'me' ? 'opponent' : 'me', say: undefined };
  if (TURNED[step.do]) return { ...step, do: TURNED[step.do], say: undefined };
  const from = step.pick && step.pick.from;
  if (from && from.length === 1 && from[0] === 'hand' && ['mine', 'theirs'].includes(step.pick.side)) return { ...step, pick: { ...step.pick, side: step.pick.side === 'mine' ? 'theirs' : 'mine' }, say: undefined };
  return step;
}
// Whether a card can be the new target (Shift: one of the answering player's; Remote Revenge: of the other's).
export const canBecomeTarget = (retarget, o) => ['monsters', 'spelltraps'].includes(o.zone) && (retarget.where !== 'own' || o.side === 'theirs') && (retarget.where !== 'theirs' || o.side === 'mine') && (retarget.where !== 'self' || sameCopy(o.card, retarget));
// Artifact Durendal: what the answered effect does instead, for the player who activated it.
export const BECOMES = { do: 'move', pick: { from: ['spelltraps'], side: 'theirs', filter: { kind: 'spelltrap' }, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true };
// What an activated effect turns into, by the answer's retarget (Artifact Durendal, Dark Deal).
export const BECAME = { becomes: BECOMES, discards: { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: { kind: 'card' }, n: 1, all: false, upTo: false, random: true }, to: 'graveyard', discard: true },
  // Fabled Dianaira: "Your opponent discards 1 card", which they choose.
  dianaira: { do: 'theirStep', step: { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard', discard: true, say: 'Discard 1 card' }, say: 'Your opponent discards 1 card' } };
// Whether a sentence of this card is its answer to an activation (the report).
export const isResponseSentence = (card, sentence) => { const e = ACTIVATION_RESPONSES[card && card.name]; return !!(e && e.covers && e.covers.test(sentence)); };
// "Neither player can activate cards or effects in response to this card's activation" (Super
// Polymerization): nobody is asked to respond.
// Spiritualism: "This card's activation and effect cannot be negated."
export const monstersOnlyAnswer = (card) => /(?:Your opponent|Neither player) cannot activate (?:any )?(?:Spell\/Trap|Spells?(?: and |\/| or )Traps?)(?: Cards?)? in response to this (?:card|effect)'s activation|Neither player can activate Spell\/Trap Cards in response to this (?:card|effect)'s activation/i.test(String((card && card.desc) || ''));
// "Your opponent cannot activate the targeted card(s) in response": always (Night Beam), or when made with a WATER Tribute (Mobius).
export const shutTargets = (effect, card) => !!effect.shutsTargets && (effect.shutsTargets === true || ((card && card.tributes) || []).some((t) => t && t.attribute === effect.shutsTargets));
export const unanswerable = (card) => /Cards and effects cannot be activated in response to this card's activation|This card's activation and effect cannot be negated|(?:Your opponent cannot|Neither player can) activate (?:cards or effects|cards, or effects of cards,) in response to this (?:card|effect)'s activation|Neither player can activate cards or effects in response to this card's (?:activation|effect's activation)/i.test(String((card && card.desc) || ''));
