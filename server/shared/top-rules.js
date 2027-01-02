// Rules of single cards that the server carries out by itself as the duel goes: damage for a battle
// Mound of the Bound Creator saw, Life Points for a draw (Solemn Wishes), Levels that change while
// a card is face-up (A Legendary Ocean, Harpie Channeler), a Duel won with Destiny Board...
//
//   applyTopEvents(previous, next, writer)  before the duel rules, while duel.event (what the writer
//                                           just did) is still there
//   applyTopRules(previous, next, writer)   after them
//   topLockProblems(room, user, action)     what they stop a player doing (turn-locks.js lockProblems)
//   topWinners(room)                        who has won by one of them (src/duel.js)
//   isTopRuleSentence(card, sentence)       for the coverage report
import { skipNextDraw } from './special-flips.js';
import { madeWithDjinn, RELEASER } from './ritual-grants.js';
import { untilLive, currentStats } from './stats.js';
import { countersOf, withCounters } from './counters.js';
import { sameCopy, uidOf, copyKey, isIt, hasIt, sameAttack } from './copies.js';
import { simpleTwice } from './simple-rules.js';
import { vacant } from './blocked-zones.js';
import { WOLVES, vassalHit, effectProof } from './restrictions.js';
import { newDraw } from './drew.js';
import { clearWorldOn } from './clear-world.js';
import { spellToll } from './lockdown.js';
import { laterTurn } from './later.js';
import { shieldFor } from './shields.js';
import { applyStep, matchesFilter, levelOf } from './card-actions.js';

const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const up = (c) => !!(c && c.exists && !c.set && !c.negated);
const other = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const empty = () => ({ card: { defenseMode: false, exists: false } });
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const isXyz = (c) => /xyz|link/i.test(`${(c && c.frameType) || ''} ${(c && c.type) || ''}`);
const userOf = (room, board) => (board === 'hostBoard' ? room.host : room.opponent);
const boardOf = (room, user) => (user && user === room.host ? 'hostBoard' : user && user === room.opponent ? 'guestBoard' : null);
const ownerBoard = (room, card, fallback) => boardOf(room, card && card.user) || fallback;
const off = (c) => ({ ...c, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });
const lp = (b) => Number(b && b.lifePoints) || 0;
const ids = (list) => { const n = new Map(); for (const c of list || []) if (c) n.set(c.id, (n.get(c.id) || 0) + 1); return n; };
const fieldOf = (room, board) => ['m1', 'st'].flatMap((row) => ((room[board] && room[board][row]) || []).map((slot, index) => ({ c: on(slot), row, index, board })).filter((x) => x.c));
// Copies of a card share its id, so arriving and leaving are counted, never matched by id alone.
const countId = (list, id) => list.reduce((n, x) => n + (x.c.id === id ? 1 : 0), 0);
const slotId = (room, board, row, index) => { const c = on(((room[board] || {})[row] || [])[index]); return c ? c.id : null; };
// The face-up, not negated cards with this name (or whose text this fits): [{ c, row, index, board }].
const upNamed = (room, name) => BOARDS.flatMap((b) => fieldOf(room, b)).filter(({ c }) => up(c) && (name instanceof RegExp ? name.test(c.desc || '') : c.name === name));
// A face-up card with this name, or treated as it ("Umi").
const anyUp = (room, name) => BOARDS.some((b) => fieldOf(room, b).some(({ c }) => !c.set && matchesFilter(c, { names: [name] })));
const duel0 = (room) => (room && room.duel) || {};
const damage = (room, board, n) => ({ ...room, [board]: { ...room[board], lifePoints: Math.max(0, lp(room[board]) - n) } });
const heal = (room, board, n) => ({ ...room, [board]: { ...room[board], lifePoints: lp(room[board]) + n } });
const setSlot = (room, board, row, index, value) => { const list = [...room[board][row]]; list[index] = value; return { ...room, [board]: { ...room[board], [row]: list } }; };
// A card on the field to its owner's graveyard (its Xyz Materials with it; a Token is gone).
function toGrave(room, { c, board, row, index }, { destroyed = false } = {}) {
  let out = setSlot(room, board, row, index, empty());
  const home = ownerBoard(room, c, board);
  const { xyzMaterials = [], equippedTo, controlTaken, controlUntil, controlBy, controlWhile, ...rest } = c;
  const list = [...xyzMaterials.map(off), ...(c.isToken ? [] : [{ ...off(rest), ...(destroyed ? { destroyedTurn: (room.duel && room.duel.turn) || true } : {}) }])];
  if (list.length) out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), ...list] } };
  return out;
}

export const SKIPS_BATTLE = /If this face-up card leaves the field, skip the Battle Phase of your next turn\b/i;
export const EQUIPS_DESTROYED = /If either player equips an Equip Card(?:\(s\))? to this card: Destroy that Equip Card/i;
export const SPIRIT_MESSAGES = ['Spirit Message "I"', 'Spirit Message "N"', 'Spirit Message "A"', 'Spirit Message "L"'];
// The next Spirit Message for a side: the first one it doesn't have face-up, once those before it are.
export const nextSpiritMessage = (board) => SPIRIT_MESSAGES.find((n) => !((board && board.st) || []).some((s) => { const c = on(s); return c && !c.set && c.name === n; })) || null;

const PIECES = ['Exodia the Forbidden One', 'Right Arm of the Forbidden One', 'Left Arm of the Forbidden One', 'Right Leg of the Forbidden One', 'Left Leg of the Forbidden One'];
// The sentences each of these cards' rules stand for.
const COVERS = {
  'Convulsion of Nature': [/^As long as this card remains face-up on the field, both players must turn their respective Decks upside down/i],
  'General Raiho of the Ice Barrier': [/^When an effect resolves that was activated by an Effect Monster that was on your opponent's side/i],
  'Theinen the Great Sphinx': [/^This card cannot be Normal Summoned or Set/i, /^This card cannot be Special Summoned except by paying 500 Life Points when both/i],
  'Light Barrier': [/^During your Standby Phase, toss a coin/i, /^If the result is Tails, the following effects are negated/i, /^(?:● )?When you Summon an "Arcana Force" monster, choose which effect/i, /^If an "Arcana Force" monster destroys an opponent's monster by battle/i],
  'Brain Research Lab': [/^If successful, place 1 Psychic Counter/i, /^You can also place 1 Psychic Counter on this card instead of paying/i, /^When this card is removed from the field, the controller/i],
  'Spell Chronicle': [/^If this face-up card in the Spell & Trap Zone leaves the field/i],
  'Vicious Claw': [/^If the equipped monster would be destroyed by battle, return this card/i, /^Then, destroy 1 monster, except the one that battled/i, /^After that, Special Summon 1 "Evil Token"/i, /^During the turn this card is returned to your hand/i],
  'Lucky Chance': [/^Once per Chain, if a monster effect is activated that tosses a coin once/i, /^If your call matches the coin toss/i],
  'The First Monarch': [/^If this card was Summoned this way, you cannot Special Summon monsters/i],
  'Arcana Force EX - The Dark Ruler': [/^(?:● )?Heads: This card can make a second attack during each Battle Phase/i, /^(?:But )?if it does so using this effect, change it to Defense Position/i, /^Its battle position cannot be changed until the end of your next turn/i, /^(?:● )?Tails: If this card is destroyed, destroy all cards/i],
  "Tyrant's Tantrum": [/^Your opponent cannot activate a Spell Card unless they also send/i],
  'Cyber Shadow Gardna': [/^When an opponent's monster declares an attack that targets this card/i, /^Once per turn, during your opponent's End Phase: Set this card/i],
  'Disciple of the Forbidden Spell': [/^If this card attacks a monster that has a declared Attribute/i],
  'Gravity Collapse': [/^Activate by sending 1 face-up Synchro Monster/i, /^Your opponent cannot Summon a monster until the End Phase/i],
  "Gravekeeper's Vassal": [/^Any battle damage this card inflicts to your opponent is treated as effect damage/i],
  Doppelganger: [/^When you take damage from the effect of a monster your opponent controls/i],
  'Light of Destruction': [/^When an opponent's card effect sends (?:a )?cards?(?:\(s\))? from their Deck/i],
  'Blast Asmodian': [/^If any Spell or Trap Card(?:\(s\))? are Chained/i],
  'Powersink Stone': [/^Each time a monster effect is activated, place 1 Spellstone Counter/i, /^While this card has 2 Spellstone Counters/i, /^During each End Phase, remove all Spellstone Counters/i],
  'Morphtronic Lantron': [/^(?:● )?While in Attack Position: Any effect damage you would take/i, /^(?:● )?While in Defense Position: When this card is destroyed by battle/i],
  'Sword of the Soul-Eater': [/^When you activate this card, Tribute all Normal Monsters/i],
  'The Tyrant Neptune': [/^You can Tribute Summon this card by Tributing 1 monster/i],
  'Scrap Shark': [/^When an Effect Monster's effect or a Spell\/Trap Card is activated, destroy this face-up card/i],
  'Spellstone Sorcerer Karood': [/^Once per turn, when another Monster Card's effect is activated while there is no Spellstone Counter/i],
  'Super-Electromagnetic Voltech Dragon': [/^(?:● )?Batteryman C: During battle between this attacking card/i],
  'Roaring Earth': [/^\(This remains even if this card leaves the field/i],
  'Sargasso Lighthouse': [/^While this card is in your Graveyard, you take no damage from the effect of "Sargasso/i],
  Pandemonium: [/^Neither player has to pay Life Points during the Standby Phase for "Archfiend"/i],
  'Xyz Avenger': [/^This card is unaffected by the effects of Xyz Monsters/i],
  Nopenguin: [/^If a card would be returned from the field to the hand by the effect of a "Penguin"/i],
  'Transmigration Break': [/^Any cards? that would be returned to the Deck from the Graveyard/i],
  Jetroid: [/^At the time this card is selected as an attack target/i],
  'Traptrix Atrax': [/^You can activate "Hole" Normal Trap Cards from your hand/i],
  'Condemned Maiden': [/^During your opponent's turn, you can activate 1 Quick-Play Spell/i, /^You can only use this effect of "Condemned Maiden" once per Duel/i],
  "Gravekeeper's Priestess": [/^While there is no face-up Field Spell, the field is treated as "Necrovalley"/i],
  'Sinister Yorishiro': [/^Each turn, 1 Level 5 or higher Fiend monster you Normal Summon/i, /^If exactly 1 Normal Summoned\/Set Level 5 or higher Fiend/i],
  'Moon Dance Ritual': [/^While that monster is on the field, negate the effects of all/i, /^When that monster leaves the field, destroy this card/i, /^During the End Phase of the turn this card was activated: Attach/i],
  'Xyz Encore': [/^Cards and effects cannot be activated in response/i],
  Amplifier: [/^Equip only to "Jinzo"/i, /^While this card is equipped, the equipped monster's effect does not negate/i, /^When this card is removed from the field, destroy the equipped monster/i, /^This card's activation and effect cannot be negated/i],
  'Maiden of the Aqua': [/^As long as this card remains face-up on the field, the field is treated as/i, /^If there is an active Field Spell Card on the field/i],
  'The First Sarcophagus': [/^If 1 Sarcophagus card is removed from your side of the field/i],
  'The Second Sarcophagus': [/^This card can only be placed on the field by the effect of/i],
  'The Third Sarcophagus': [/^This card can only be placed on the field by the effect of/i],
  'Different Dimension Gate': [/^When this card is destroyed and sent to the Graveyard: Return those banished monsters/i],
  // Its Special Summon is Great Dezard's effect (batch127-top.js).
  'Fushioh Richie': [/^This card can only be Special Summoned from your hand or your Deck by Tributing/i],
  // card-actions.js applyStep (shieldFor).
  'Darkbishop Archfiend': [/^When an Archfiend Monster Card on your side of the field is targeted/i, /^If the result is 1, 3, or 6, negate the effect/i],
  // own-chain.js, as you activate the card they're chained to; a rule below brings it back.
  'Trap Reclamation': [/^Discard 1 card and chain this card to a Trap Card/i, /^Whenever that Trap Card is sent/i],
  'Spell Reclamation': [/^Discard 1 card and chain this card to a Spell Card/i, /^Whenever that Spell Card is sent/i],
  'Serial Spell': [/^Activate only when you activate one of your Normal Spell/i, /^Discard all the cards in your hand/i, /^The effect of this card becomes the same/i],
  // Its parts are read by stat-rules.js, lockdown.js, restrictions.js and a rule below.
  'Double Tool C&D': [/^Equip only to a "Power Tool Dragon"/i, /If it attacks, any effects of the attack target/i, /^(?:● )?During your opponent's turn: Your opponent cannot select a monster/i, /^An opponent's monster that battles the equipped monster is destroyed/i],
  // Its Special Summon is part of Time Wizard's effect (batch137-top.js).
  'Dark Sage': [/^Must first be Special Summoned \(from your hand or Deck\) by Tributing 1 "Dark Magician"/i],
  // The duel screen's Tribute Summon.
  'Ancient Gear Castle': [/^If you Tribute Summon an "Ancient Gear" monster face-up, you can Tribute this card instead/i],
  'Natural Disaster': [/^Inflict 500 damage to your opponent each time/i],
  Samsara: [/^Monster Cards Tributed for a Ritual Summon are returned/i],
  'Spatial Collapse': [/^If both you and your opponent each have 5 or less cards/i, /^You can only activate this card if both you/i, /^The maximum number of cards that each player can have/i],
  'Narrow Pass': [/^When both players have 2 monsters or less/i, /^This card can only be activated when both players have 2/i, /^Both players can only Normal Summon up to 2/i],
  'Great Poseidon Beetle': [/^If this card targets an opponent's face-up Attack Position monster/i, /^This effect can only be used twice per turn/i],
  'Simorgh, Bird of Ancestry': [/^This card is treated as a Normal Monster while in your hand/i],
  'Brainwashing Beam': [/^During each of your End Phases, remove 1 A-Counter/i, /^If all A-Counters are removed from that monster/i],
  'Armor Ninjitsu Art of Freezing': [/^While this card is face-up on the field and you control a "Ninja" monster/i],
  'Pole Position': [/^The face-up monster(?:\(s\))? with the highest ATK/i, /^When "Pole Position" is removed from the field/i],
  'Dora of Fate': [/^When you Normal Summon a monster that is 1 Level lower/i],
  'Secret Sanctuary of the Spellcasters': [/^When a monster(?:\(s\))? .*is Normal or Special Summoned to your opponent's side/i, /^(?:\(This applies[^)]*\) )?If you do not control any Spellcaster-Type monsters, destroy this card/i],
  'Miracle Flipper': [/^If you control a "Miracle Flipper", you cannot Summon this card/i],
  'Destructive Draw': [/^If either player has no cards in their hand at the start/i, /^(?:\(If less than 700[^)]*\) )?When this face-up card is removed from the field/i],
  'Summon Reactor SK': [/^The first time a monster(?:\(s\))? is Summoned/i],
  'Storm Caller': [/^You can put your opponent's monsters that are destroyed by battle/i],
  'Zeta Reticulant': [/^While this card is in your Graveyard, each time/i],
  'Ido the Supreme Magical Force': [/^You cannot Summon monsters/i],
  'Total Defense Shogun': [/^This card can attack while it is in Defense Position/i, /^If this card attacks while in Defense Position, apply the ATK/i],
  'Big Evolution Pill': [/^After this card's activation, it remains on the field/i],
  'Pumprincess the Princess of Ghosts': [/^If this face-up card is destroyed while in a Monster Zone/i],
  'Tiki Soul': [/^While this card is an Effect Monster, if another Trap Card you control/i],
  'Tiki Curse': [/^While this card is an Effect Monster, if another Trap Card that is a monster/i],
  'Galaxy Zero': [/^It cannot attack or activate its effects/i, /^If it would be destroyed during the Battle Phase/i, /^When this card leaves the field: The equipped monster's ATK/i],
  'Gate Blocker': [/^Negate the effects of your opponent's Field Spells/i, /^Your opponent cannot place counters on cards/i],
  'Rocket Arrow Express': [/^You cannot activate cards or effects, or Set any cards/i],
  'Vennominon the King of Poisonous Snakes': [/^Cannot be Special Summoned by another Effect Monster's effect/i, /^This card is unaffected by "Venom Swamp"/i],
  'Magical Thorn': [/^When your opponent's cards? in their hand are discarded to the Graveyard/i, /^When your opponent's card\(s\) in their hand/i],
  'Blessings of the Nile': [/^Each time card(?:\(s\))? are discarded from your hand/i],
  'Cyber Esper': [/^While this card is in face-up Attack Position, you can look at every card/i],
  'Greed': [/^Each time a player draws cards because of a card effect/i],
  'Call of Darkness': [/^All monsters restored with "Monster Reborn"/i, /^"Monster Reborn" also cannot be played/i],
  'Cloak and Dagger': [/^If your opponent Normal Summons, Special Summons, or flips that monster/i],
  'Widespread Dud': [/^When any of the selected monsters are removed from the field/i, /^When this card is destroyed/i],
  'Gravekeeper\'s Ambusher': [/^These effects are unaffected by "Necrovalley"/i],
  'Dododo Warrior': [/^If this card attacks, negate all card effects that activate in the opponent's Graveyard/i],
  'Corrupted Keys': [/^When that face-up Xyz Monster leaves the field, destroy these Tokens/i, /^\(?When Summoned, each Token's ATK/i, /^They cannot attack your opponent directly/i],
  'Impenetrable Formation': [/^When the selected monster is removed from the field, destroy this card/i],
  // Carried out with the return itself (src/rules.js).
  'Elemental HERO Storm Neos': [/^When this card is shuffled into the Extra Deck this way/i],
  'The Unhappy Girl': [/^\(?Damage calculation is applied normally/i, /^A monster that battled with this card cannot change its battle position/i],
  'Armor Exe': [/^During each of your and your opponent's Standby Phases, remove 1 Spell Counter/i, /^If you do not, destroy this card/i],
  'Infernal Incinerator': [/^This card can only be Normal Summoned or Set by discarding all other card/i],
  'Cyber Blader': [/^While your opponent controls only 3 monsters, negate the effects/i],
  'Naturia Pineapple': [/^All face-up monsters you control are treated as Plant/i],
  'The Mask of Remnants': [/^Control of the equipped monster is switched/i],
  'Alien Hypno': [/^During each of your End Phases, remove 1 A-Counter/i, /^If all A-Counters are removed from one of these monsters/i],
  'Number 102: Star Seraph Sentry': [/^If you do, any battle damage you take this turn is halved/i],
  'Magicalized Duston Mop': [/^The equipped monster cannot be Tributed, or be used as/i],
  'Mine Mole': [/^If this card is removed from the field by your opponent's card effect, remove this card from play/i],
  Kickfire: [/^Once per turn, when a face-up FIRE monster/i],
  'Morale Boost': [/^Each time a player equips an Equip Spell Card/i, /^Each time an Equip Spell Card is removed from the field/i],
  // Their other names are card-actions.js treatedAs's.
  'Pain Painter': [/^While this card is face-up on the field, its name is treated as "Plaguespreader Zombie"/i, /^They cannot be used as Synchro Material Monsters, except for the Synchro Summon of a Zombie-Type monster/i],
  'Neo-Spacian Marine Dolphin': [/^This card's name is also treated as "Neo-Spacian Aqua Dolphin"/i],
  'Xyz Tribalrivals': [/^Face-up Xyz Monsters on the field with 2 or more Xyz Materials cannot be destroyed/i, /^After damage calculation, if an Xyz Monster you control battles an opponent's monster/i, /^That Xyz Monster must have 2 or more Xyz Materials/i],
  'Relay Soul': [/^While it is face-up on your side of the field, you take no damage/i, /^When it leaves the field, your opponent wins the Duel/i],
  'Interplanetary Invader "A"': [/^Gain control of a monster that attacks this face-up Attack Position card/i],
  'Cloudian - Nimbusman': [/^You can Tribute any number of WATER monsters for the Tribute Summon of this card/i],
  'Spider Web': [/^If a monster declares an attack, it is changed to Defense Position/i, /^It cannot change its battle position until the End Phase of its controller's next turn/i],
  'Judgment of the Desert': [/^The Battle Positions of face-up monsters that are flipped face-up/i],
  'Mucus Yolk': [/^Each time this card inflicts Battle Damage to your opponent's Life Points/i, /^The ATK increase lasts as long as/i],
  'Hyper Psychic Blaster': [/^At the end of the Damage Step, if this card attacked a Defense Position monster/i],
  'Iron Chain Snake': [/^When it is destroyed by battle and sent to the Graveyard, its controller sends/i],
  'Soul Devouring Bamboo Sword': [/^If it inflicts Battle Damage to your opponent while equipped/i],
  'Destiny HERO - Departed': [/^If this card is destroyed by battle[,:] banish it/i, /^If a card effect would send this card/i],
  'Super Vehicroid - Stealth Union': [/^While equipped with a monster by this effect, this card can attack all/i],
  'Leo, the Keeper of the Sacred Tree': [/^Your opponent cannot target this card with card effects, except during your Main Phase 2/i],
  'Queen of Thorns': [/^Each player must pay 1000 LP for each monster/i],
  'Ancient Forest': [/^If a monster attacks, destroy it at the end/i],
  'Solemn Authority': [/^Send this card to the GY during your 2nd Standby Phase/i],
  'Corridor of Agony': [/^Monsters that were Special Summoned from the Main Deck/i],
  'G.B. Hunter': [/^Cards on the field cannot be returned to the Deck/i],
  'Dimension Fortress Weapon': [/^Cards cannot be sent from the Deck to the Graveyard/i],
  'Simorgh, Bird of Divinity': [/^If you Tribute Summon this card, all Tributes must be WIND/i, /^Each player takes 1000 damage during each of their End Phases/i, /^This damage is decreased by 500 for each/i],
  'Number C88: Gimmick Puppet Disaster Leo': [/^Must be Special Summoned with a "Rank-Up-Magic" Spell Card/i, /^During your End Phase, if your opponent's Life Points are 2000 or less/i],
  'Jackpot 7': [/^If 3 of your "Jackpot 7" are currently banished/i],
  'Miracle Fertilizer': [/^If a monster Special Summoned by this effect leaves the field, destroy this card/i],
  'Mini-Guts': [/^This turn, when it is destroyed by battle and sent to their Graveyard/i],
  // lasting-rules.js, lockdown.js.
  'Advanced Dark': [/^All "Crystal Beast" monsters on the field and in the GY become DARK/i, /^If an "Ultimate Crystal" monster attacks/i],
  Skelesaurus: [/^(?:● )?This card becomes EARTH Dinosaur-Type/i],
  // restrictions.js.
  'Bubble Bringer': [/^Level 4 or higher monsters cannot attack directly/i],
  Rhinotaurus: [/^If 2 or more of your opponent's monsters are destroyed by battle with your monsters/i],
  'Evil HERO Malicious Fiend': [/^During your opponent's Battle Phase, all monsters they control are changed to face-up Attack Position/i, /^Must be Special Summoned with "Dark Fusion"/i],
  'Pyramid of Light': [/^If this face-up card is removed from your side of the field, destroy/i],
  'Miracle Jurassic Egg': [/^While face-up on the field, this card cannot be banished/i, /^Each time a Dinosaur-Type monster(?:\(s\))? is sent to your Graveyard/i],
  'Heroic Retribution Sword': [/^After damage calculation: Destroy any opponent/i, /^All Battle Damage you take from battles involving the equipped monster/i],
  'Power Giant': [/^If this card attacks or is attacked, until the end of the Damage Step any effect damage/i],
  // lockdown.js QUIET_EQUIPS.
  'Gravity Blaster': [/^Equip only to a Machine-Type monster/i, /^(?:\(This ATK gain remains[^)]*\) )?If it battles an opponent's monster, that monster's effect is negated/i],
  // restrictions.js.
  'Sonic Shooter': [/^If it does, the battle damage inflicted to your opponent is the original ATK/i],
  'Intrigue Shield': [/^Once per turn, while the equipped monster is in Attack Position, it cannot be destroyed by battle/i, /^You take no battle damage from attacks involving it/i],
  'Combo Fighter': [/^If a Chain \(of 2 or more Links\) occurred in your Main Phase 1/i], 'Combo Master': [/^If a Chain \(of 2 or more Links\) occurred in your Main Phase 1/i],
  Supervise: [/^Equip only to a Gemini monster/i, /^It becomes an Effect Monster, and gains its effects/i],
  'Earthbound Linewalker': [/^"Earthbound Immortal" monsters cannot be destroyed by their own effects/i],
  Kunoichi: [/^When control of this face-up card changes/i], 'Vengeful Servant': [/^When control of the equipped monster changes/i],
  // The duel screen's activation check.
  'Night Wing Sorceress': [/^You can activate "Assault Mode Activate" the turn it is Set/i],
  // The End Phase rule (rules.js).
  'Instant Neo Space': [/^Equip only to a Fusion Monster that lists/i, /^It does not have to activate its effect during the End Phase/i],
  'Dark Snake Syndrome': [/^During each of your Standby Phases: Inflict damage to both players/i, /^This damage begins at 200/i],
  Apocatequil: [/^While this card is face-up on the field, it is Level 5 if you control a face-up Tuner monster/i],
  // A second attack while the opponent still controls a monster (attacksAllowed).
  'Rose Tentacles': [/^At the start of your Battle Phase, for each Plant-Type monster your opponent/i],
  'Tyrant Dragon': [/^During your Battle Phase, if your opponent controls a monster after this card's first attack/i, /^This card cannot be Special Summoned from the (?:GY|Graveyard), unless you Tribute 1 Dragon/i],
  'Helios Trice Megistus': [/^After this card attacks, it can attack once more if your opponent controls a monster/i],
  'Chain Thrasher': [/^This card can attack 1 additional time during the same Battle Phase for each/i],
  'ZW - Asura Strike': [/^While this card is equipped to a monster, that monster can attack all monsters your opponent controls once each/i],
  'Tri-Edge Levia': [/^Banish any monster destroyed by battle with this card/i, /^These changes last until the end of this turn/i],
  'Des Wombat': [/^Any damage to you from a card effect becomes 0/i],
  'Spring of Rebirth': [/^Increase your Life Points by 500 points every time monsters return/i],
  'Rainbow Life': [/^Until the end of this turn, whenever you would take damage you gain/i],
  "Gravekeeper's Stele": [/^This effect cannot be negated by the effect of "Necrovalley"/i],
  'Shadow-Imprisoning Mirror': [/^Negate all DARK monster effects activated/i], 'Light-Imprisoning Mirror': [/^Negate all LIGHT monster effects activated/i],
  'Savage Colosseum': [/^If a monster attacks, at the end of the Damage Step: Its controller gains/i, /^During each End Phase: Destroy all face-up Attack Position monsters/i],
  'All-Out Attacks': [/^If a monster\(s\) is Special Summoned while this card is face-up/i],
  '"A" Cell Incubator': [/^Each time an A-Counter\(s\) is removed/i],
  'Dragon Knight Draco-Equiste': [/^While this card is in Attack Position, your opponent takes any effect damage you would have taken/i],
  'Destiny HERO - Disk Commander': [/^Cannot be Special Summoned from the GY the turn/i],
  'Remove Brainwashing': [/^The control of all monsters on the field returns/i],
  'Mask of Dispel': [/^The controller of the Spell Card takes 500/i, /^When the selected card is removed from the field, destroy this card/i],
  'Naturia Rosewhip': [/^Your opponent can only activate 1 Spell\/Trap Card per turn/i],
  'Neo Space': [/do not have to activate their effects during the End Phase that shuffle them/i],
  'Malefic Stardust Dragon': [/^Face-up Field Spell Cards cannot be destroyed/i],
  'Imperial Custom': [/^Face-up Continuous Traps cannot be destroyed/i, /^You can only control 1 "Imperial Custom"/i],
  'Reptilianne Rage': [/^The equipped monster becomes Reptile/i],
  'Noble Knight Medraut': [/this card becomes an Effect Monster with this effect/i, /^(?:● )?This card becomes DARK and its Level is increased by 1/i],
  'Noble Knight Borz': [/this card becomes an Effect Monster with these effects/i, /^(?:● )?This card becomes DARK and its Level is increased by 1/i],
  'Noble Knight Peredur': [/this card becomes DARK and its Level is increased by 1/i],
  'Stygian Dirge': [/^Reduce the Levels of all monsters your opponent controls by 1/i],
  'Terminal World': [/^Activate only during Main Phase 1/i, /both players skip their Main Phase 2/i],
  'Steelswarm Sentinel': [/Special Summoned Level 5 or higher monsters on the field cannot activate their effects/i],
  'Angel O7': [/^When this card is Tribute Summoned, it gains the following effect/i, /^(?:● )?The effects of Effect Monsters cannot be activated/i],
  'Machina Sniper': [/^Monsters cannot attack "Machina" monsters/i],
  'Morphtronic Bind': [/all Level 4 or higher monsters your opponent controls cannot attack or change their battle positions/i],
  'Ivy Shackles': [/^All face-up monsters your opponent controls become Plant/i],
  'Scroll of Bewitchment': [/^Change the Attribute of the equipped monster/i],
  'Great Shogun Shien': [/^Your opponent can only activate 1 Spell\/Trap Card each turn/i],
  'Medium of the Ice Barrier': [/^Your opponent can only activate 1 Spell\/Trap Card each turn/i],
  'Germ Infection': [/^The ATK of a non Machine-Type monster equipped with this card is decreased by 300/i],
  'Ekibyo Drakmord': [/^Destroy the equipped monster at the end of its controller's 2nd turn/i, /^At that time, this card is returned/i],
  'Kotodama': [/^If there are face-up monsters with the same name on the field, destroy/i, /^\(If a monster is Summoned or flipped face-up that has the same name/i, /^If they are Summoned or flipped face-up at the same time/i],
  'Stumbling': [/^Any monster that is Normal Summoned, Flip Summoned or Special Summoned is changed to Defense/i],
  'Infinite Dismissal': [/^Level 3 or lower monsters are destroyed during the End Phase of the turn/i],
  'Ameba': [/^When the control of this face-up card on the field shifts to your opponent/i, /^This effect can only be used once as long as/i],
  'Griggle': [/^When the control of this face-up card on the field shifts to your opponent/i, /^This effect can only be used once as long as/i],
  'Gellenduo': [/^If you take any damage: Destroy this face-up card/i],
  'Cestus of Dagla': [/^If it inflicts battle damage to your opponent: Gain LP equal/i],
  'Steel Scorpion': [/^A non Machine-Type Monster attacking "Steel Scorpion"/i],
  'Electric Lizard': [/^A non Zombie-Type monster attacking "Electric Lizard"/i],
  'Armed Samurai - Ben Kei': [/^For each Equip Card equipped to this card, it gains 1 additional attack/i],
  'Silent Wobby': [/^The hand size limit of this card's controller becomes 3/i],
  'Rite of Spirit': [/unaffected by "Necrovalley"/i], "Gravekeeper's Chief": [/^Your (?:GY|Graveyard) is unaffected by "Necrovalley"/i],
  'Graverobber': [/^You can use it as your hand until the end of the turn/i, /^If you use it, you take 2000/i],
  'Exodia Necross': [/^Destroy this card unless all 5 of these cards are in your (?:GY|Graveyard)/i],
  'Burning Land': [/^During each player's Standby Phase: The turn player takes 500 damage/i],
  'Dark Zebra': [/^If this is the only Monster Card in your control during your Standby Phase, it is changed to Defense Position/i, /^You cannot change the position of this card during the same turn/i],
  'Destiny HERO - Dogma': [/^Once per turn, if you still control this face-up card during your opponent's next Standby Phase after you Special Summoned it this way: Halve/i],
  'Black-Winged Dragon': [/^If you would take damage from a card effect, place 1 Black Feather Counter on this card instead/i],
  'Final Countdown': [/^After 20 turns have passed/i],
  'Kaiser Colosseum': [/^If there is 1 or more monster\(s\) on the field of the controller of this card/i, /^The cards that are already on the field before this card's activation/i],
  'Mausoleum of the Emperor': [/^During any Main Phase: The turn player can pay 1000 LP x/i, /^\(This is their one Normal Summon/i, /^This is not a Tribute Summon/i],
  'Second Coin Toss': [/^When a coin toss is performed, you can choose to redo/i, /^\(If the toss involved multiple/i],
  'Cost Down': [/^Discard 1 card; for the rest of this turn, reduce the Levels/i],
  'Mound of the Bound Creator': [/^If a Level 10 or higher monster on the field destroys a monster by battle and sends it to the (?:GY|Graveyard)/i],
  'Dark Room of Nightmare': [/^Each time your opponent takes damage from a card effect, except "Dark Room of Nightmare"/i],
  'Solemn Wishes': [/^Increase your Life Points by 500 points each time you draw a card/i],
  'Chain Energy': [/^Each player must pay 500 Life Points per card/i],
  'Mirror Wall': [/^Each of your opponent's monsters that conducted an attack while this card was face-up/i],
  'A Legendary Ocean': [/^Reduce the Level of all WATER monsters in both players' hands and on the field by 1/i],
  'Harpie Channeler': [/^While you control a Dragon(?:-Type)? monster, this card's Level becomes 7/i],
  'Prohibition': [/^Cards with that name, and their effects, cannot be used/i, /^Cards already on the field are not affected/i],
  'Castle of Dark Illusions': [/^During each of your next 4 Standby Phases, each of those Zombie/i, /^These effects last as long as this card is face-up on the field/i],
  'Pumpking the King of Ghosts': [/^Gains 100 ATK\/DEF while "Castle of Dark Illusions" is on the field/i, /^Also, during your Standby Phase, if "Castle of Dark Illusions"/i, /^This effect activates once per turn, for four of your Standby Phases/i,
    /^"Castle of Dark Illusions" must be on the field to activate/i, /^If "Castle of Dark Illusions" is not on the field, this ATK\/DEF gain disappears/i],
  'Destiny Board': [/^When this card and all 4 "Spirit Message" cards with different names are placed on your field, you win the Duel/i, /^When any "Spirit Message" card or "Destiny Board" you control leaves the field/i],
  'Exodius the Ultimate Forbidden Lord': [/^If there are 5 different "Forbidden One" cards in your (?:GY|Graveyard) that were sent there by this card's effect, you win the Duel/i],
  'Black Garden': [/^If a monster\(s\) is Normal or Special Summoned face-up, except by the effect of "Black Garden"/i, /^\(This ATK loss remains even if this card leaves the field/i],
  'Appropriate': [/^Activate only when your opponent draws a card/i, /^After that, each time your opponent draws a card/i],
  'The Eye of Truth': [/^Your opponent must keep their hand revealed/i, /^Once per turn, during your opponent's Standby Phase, if they have a Spell/i],
};
// Wordings several cards share.
export const ONE_ON_FIELD = /There can only be 1 (?:face-up )?"([^"]+)"(?: monster)? on the field/i;
export const GOES_WITH = /(?:Destroy this card when "(?=[^"]+" leaves the field)|When "(?=[^"]+" is removed from the field, destroy this card))([^"]+)"/i;
export const ONLY_WHILE = /(?:Activate only while "(?=[^"]+" is (?:face-up )?on the field)|You can only activate this card while there is a face-up "(?=[^"]+" on your side of the field))([^"]+)"/i;
export const NON_ATTRIBUTE = /If there is a non-(LIGHT|DARK|EARTH|WATER|FIRE|WIND) monster on your side of the field, destroy this face-up card/i;
// The Inzektors: "While this card is equipped to a monster, that monster's Level is increased by 3".
export const LEVEL_WHILE_EQUIPPED = /(?:While this card is equipped to a monster, that monster's|The equipped monster gains \d+ ATK, and its) Level is increased by (\d+)/i;
export const LEVEL_OF_TOKENS = /This card's Level is increased by the total Levels of all "([^"]+?)s?" you control/i;
// The Guardians: "Cannot be Summoned unless you control a "Gravity Axe - Grarl"."
export const SUMMON_NEEDS = /^(?:This card )?(?:C|c)annot be Summoned unless you control an? (?:face-up )?"([^"]+)"/im;
// The Spirit Messages: only Destiny Board puts them on the field.
export const PLACED_ONLY = /This card can only be placed on the field by the effect of "(Destiny Board|The First Sarcophagus)"/i;
// The Karakuri: "When this (Attack Position) card is selected as an attack target, change it to Defense
// Position / change its battle position"; Scrap Goblin: "If this Defense Position card is selected as an attack
// target, destroy this card at the end of the Battle Phase."
export const TURNS_WHEN_ATTACKED = /When this (?:face-up )?Attack Position card is selected as an attack target, change it to Defense Position/i;
export const CHANGES_WHEN_ATTACKED = /When this (?:face-up )?card is selected as an attack target, change its battle position/i;
export const LOST_WHEN_ATTACKED = /If this Defense Position card is selected as an attack target, destroy this card at the end of the Battle Phase/i;
// "If there is no (face-up) Field Spell on the field, destroy this card", "If "The Sanctuary in the Sky" is not on the field, destroy this card".
export const NEEDS_FIELD_SPELL = /If there is no (?:face-up )?Field Spell(?: Card)? on the field, destroy this card/i;
export const NEEDS_ON_FIELD = /If (?:this card is on the field but )?("[^"]+") is not (?:face-up )?on the field, destroy this card/i;
// Giant Kozaky; Mystical Beast of Serket; Tyr of the Nordic Champions.
export const NEEDS_FACE_UP = /If there is no face-up "([^"]+)" on the field, destroy this card/i;
export const NEEDS_CONTROL = /If you do not control "([^"]+)", destroy this card/i;
// Zombie Mammoth.
export const NEEDS_IN_GRAVE = /Destroy this card if you do not have an? ([A-Z][a-z-]+?)(?:-Type)? monster in your (?:GY|Graveyard)/;
// Tyrant's Tummyache; Sanguine Swamp.
export const NEEDS_SMALL_HAND = /If you have (\d+) or more cards in your hand, destroy this card/i;
export const GONE_WITH_MORE = /If you control more monsters than your opponent does, destroy this card/i;
export const NEEDS_ALONE = /If you control any other Spell or Trap Cards, destroy this card/i;
export const NEEDS_ANOTHER = /If there is no other "([^"]+)" monster on the field, destroy this card/i;
// Ally of Justice Reverse Break.
// Falling Down; Reptilianne Servant.
export const NEEDS_ARCHETYPE = /Destroy this card unless you control an? "([^"]+)" card/i;
export const GONE_WITH_OTHERS = /Destroy this card if there are face-up monsters on the field other than this card/i;
export const GONE_WITH_LIGHT = /If a face-up LIGHT monster is on the field, destroy this card/i;
// Demotion.
export const LEVEL_DOWN_EQUIPPED = /Downgrade the monster equipped with this card by (\d+) Levels/i;
// Hidden Temples of Necrovalley.
export const NEEDS_EITHER = /If either a "([^"]+)" monster or "([^"]+)" is not on the field, destroy this card/i;
// Mind on Air, Ceremonial Bell: the duel screen shows that hand without asking.
export const RESPECT_PLAY = /During their respective turns, each player must show their opponent their hand/i;
export const HAND_SHOWN = /Your opponent must (?:keep|play with) their hand revealed|Both players must keep their hands revealed/i;
const SHARED = [RESPECT_PLAY, HAND_SHOWN, SUMMON_NEEDS, PLACED_ONLY, TURNS_WHEN_ATTACKED, CHANGES_WHEN_ATTACKED, LOST_WHEN_ATTACKED, NEEDS_FIELD_SPELL, NEEDS_ON_FIELD, NEEDS_EITHER, NEEDS_FACE_UP, NEEDS_CONTROL, NEEDS_IN_GRAVE, NEEDS_ANOTHER, NEEDS_SMALL_HAND, NEEDS_ALONE, GONE_WITH_MORE, NEEDS_ARCHETYPE, GONE_WITH_OTHERS, GONE_WITH_LIGHT, LEVEL_DOWN_EQUIPPED, ONE_ON_FIELD, GOES_WITH, ONLY_WHILE, NON_ATTRIBUTE, LEVEL_OF_TOKENS, LEVEL_WHILE_EQUIPPED];
export const hasTopRule = (card) => !!card && (SHARED.some((re) => re.test(card.desc || '')) || Object.prototype.hasOwnProperty.call(COVERS, card.name) || SKIPS_BATTLE.test(card.desc || '') || EQUIPS_DESTROYED.test(card.desc || ''));
// Light Barrier: this player chooses the effect of the "Arcana Force" monster they Summoned, without a coin.
export const picksArcana = (card, mine) => /Monster/.test((card && card.type) || '') && String(card.name || '').includes('Arcana Force') && ((mine && mine.st) || []).map(on).some((c) => up(c) && c.name === 'Light Barrier' && !c.barrierOff);
export const isTopRuleSentence = (card, s) => SHARED.some((re) => re.test(s)) || ((card && COVERS[card.name]) || []).some((re) => re.test(s)) || SKIPS_BATTLE.test(s) || EQUIPS_DESTROYED.test(s);

// ---- what they stop ----
export function topLockProblems(room, user, action) {
  const out = [];
  const card = action.card || null;
  const board = boardOf(room, user);
  if (!room || !board || !card) return out;
  const onField = !!card.exists;
  if (action.kind === 'special' && !onField && /xyz/i.test(card.type || '') && action.from === 'extraDeck' && fieldOf(room, board).some((x) => x.row === 'm1' && !x.c.set && !x.c.negated && x.c.name === 'Flying "C"')) out.push('Flying "C": you can\'t Xyz Summon while you control it.');
  if (card.name === 'Vicious Claw' && ['activate', 'set'].includes(action.kind) && !onField && (room[board].hand || []).some((c) => c && c.name === card.name && c.clawTurn === duel0(room).turn)) out.push('Vicious Claw returned to your hand this turn, so you can\'t use "Vicious Claw" from your hand.');
  if (action.kind === 'special' && (duel0(room).locks || []).some((l) => l && l.kind === 'grisaille' && l.turn === room.duel.turn) && !onField && /synchro|xyz/i.test(`${card.frameType || ''} ${card.type || ''}`)) out.push("Grisaille Prison: neither player can Synchro or Xyz Summon.");
  if (card.name === 'Lone Wolf' && action.kind === 'activate') { const own = fieldOf(room, board).filter((x) => x.row === 'm1'); if (own.length !== 1 || own[0].c.set || !WOLVES.includes(own[0].c.name)) out.push('Lone Wolf: your only monster must be "Chu-Ske the Mouse Fighter", "Monk Fighter" or "Master Monk".'); }
  // Force Resonator: while the monster it chose attacks, the other player can't target a monster.
  const forced = action.kind === 'activate' && room.duel && room.duel.pendingAttack;
  if (forced && forced.by !== user && /\btarget(?:ing)? [^.;]*monster|^Select [^.;]*monster/i.test(card.desc || '')) {
    const x = fieldOf(room, boardOf(room, forced.by)).find((y) => y.row === 'm1' && y.index === forced.attackerIndex);
    if (x && x.c.forceTurn === room.duel.turn) out.push("Force Resonator: you can't activate cards or effects that target a monster during this attack.");
  }
  // Spatial Collapse: 5 cards each; Narrow Pass: 2 Normal Summons each while it's face-up.
  const count = (b) => fieldOf(room, b).length;
  if (!onField && ['normal', 'special', 'set', 'activate'].includes(action.kind) && !(action.kind === 'activate' && isMonster(card)) && upNamed(room, 'Spatial Collapse').some((x) => !x.c.negated) && count(board) >= 5) out.push('Spatial Collapse: you can only have 5 cards on the field.');
  if (action.kind === 'normal' && !onField) { const pass = upNamed(room, 'Narrow Pass').find((x) => !x.c.negated); if (pass && ((pass.c.passCount || {})[board] || 0) >= 2) out.push('Narrow Pass: you have already Normal Summoned 2 monsters.'); }
  if (action.kind === 'activate' && card.name === 'Spatial Collapse' && !(onField && !card.set) && BOARDS.some((b) => count(b) > 5)) out.push('Spatial Collapse: each player must have 5 or fewer cards on the field.');
  if (action.kind === 'activate' && card.name === 'Narrow Pass' && !(onField && !card.set) && BOARDS.some((b) => fieldOf(room, b).filter((x) => x.row === 'm1').length > 2)) out.push('Narrow Pass: each player must have 2 or fewer monsters.');
  // Secret Sanctuary of the Spellcasters.
  if (action.kind === 'activate' && onField && card.sanctuaryTurn != null && card.sanctuaryTurn === room.duel.turn) out.push(`Secret Sanctuary of the Spellcasters: ${card.name} can't activate its effects this turn.`);
  if (card.name === 'Miracle Flipper' && !onField && ['normal', 'special', 'summon', 'normalSummon', 'specialSummon'].includes(action.kind) && fieldOf(room, board).some((x) => !x.c.set && x.c.name === card.name)) out.push('You already control a "Miracle Flipper", so you can\'t Summon another.');
  // Galaxy Zero: "It cannot attack or activate its effects."
  if (action.kind === 'activate' && onField && isMonster(card) && upNamed(room, 'Galaxy Zero').some((x) => x.c.equippedTo && sameCopy(x.c.equippedTo, card))) out.push(`Galaxy Zero: ${card.name} can't activate its effects.`);
  // Armageddon Designator: that name, for the rest of the duel.
  if (action.kind === 'activate' && BOARDS.some((b) => ['graveyard', 'banishedZone', 'st'].some((p) => ((room[b] && room[b][p]) || []).map((c) => (c && c.card ? c.card : c)).some((c) => c && c.name === 'Armageddon Designator' && c.doomedName === card.name)))) out.push(`Armageddon Designator: "${card.name}" can't be used for the rest of this duel.`);
  if (!onField && ['activate', 'normal', 'special', 'set'].includes(action.kind)) {
    if (card.name === 'Monster Reborn' && upNamed(room, 'Call of Darkness').length) out.push(`Call of Darkness: "Monster Reborn" can't be used.`);
    for (const { c } of upNamed(room, 'Prohibition')) if (c.declared && c.declared.name === card.name) out.push(`Prohibition: "${card.name}" can't be used.`);
    // Chain Energy: 500 LP for each card played from the hand (the server takes them).
    const fromHand = ((room[board] && room[board].hand) || []).some((c) => c && sameCopy(c, card));
    const cost = 500 * upNamed(room, 'Chain Energy').length;
    const thorns = 1000 * upNamed(room, 'Queen of Thorns').length;
    if (thorns && fromHand && ['normal', 'special'].includes(action.kind) && isMonster(card) && card.race !== 'Plant' && lp(room[board]) < thorns) out.push(`Queen of Thorns: you need ${thorns} LP to Summon a monster from your hand.`);
    if (cost && fromHand && lp(room[board]) < cost) out.push(`Chain Energy: you need ${cost} LP to play a card from your hand.`);
  }
  if (action.kind === 'special') for (const b of BOARDS) if (b !== board) for (const x of fieldOf(room, b)) if (x.row === 'm1' && madeWithDjinn(x.c, RELEASER)) out.push(`${x.c.name} was Ritual Summoned with ${RELEASER}: you can't Special Summon while it's face-up.`);
  // The Malefics: only 1 on the whole field.
  if (!onField && ['normal', 'special'].includes(action.kind)) {
    const one = String(card.desc || '').match(ONE_ON_FIELD);
    if (one && BOARDS.some((b) => fieldOf(room, b).some((x) => x.row === 'm1' && !x.c.set && String(x.c.name || '').includes(one[1])))) out.push(`There can only be 1 face-up "${one[1]}" monster on the field.`);
  }
  // Great Shogun Shien, Medium of the Ice Barrier.
  if (action.kind === 'activate' && /Spell|Trap/.test(card.type || '') && !isMonster(card) && !(onField && !card.set)) {
    const shien = upNamed(room, /Your opponent can only activate 1 Spell\/Trap Card (?:each|per) turn/i).find((x) => x.board !== board);
    const n = ((room.duel || {}).stPlayed || {});
    if (shien && n.turn === (room.duel || {}).turn && (n[user] || 0) >= 1) out.push(`${shien.c.name}: you can only activate 1 Spell/Trap Card each turn.`);
    // Minor Goblin Official.
    const low = String(card.desc || '').match(/You can only activate this card when your opponent's Life Points are (\d+) or less/i);
    if (low && lp(room[other(board)]) > Number(low[1])) out.push(`${card.name} can only be activated when your opponent's LP are ${low[1]} or less.`);
  }
  const placed = !isMonster(card) && !onField && ['activate', 'set'].includes(action.kind) && String(card.desc || '').match(PLACED_ONLY);
  if (placed) out.push(`${card.name} can only be placed on the field by "${placed[1]}".`);
  const guardian = ['normal', 'special'].includes(action.kind) && !onField && String(card.desc || '').match(SUMMON_NEEDS);
  if (guardian && !fieldOf(room, board).some((x) => !x.c.set && matchesFilter(x.c, { names: [guardian[1]] }))) out.push(`${card.name} can't be Summoned unless you control "${guardian[1]}".`);
  // "You can only control 1 "X"" on a Spell or Trap (Noble Arms - Caliburn, Imperial Custom). Monsters: restrictions.js.
  const single = !isMonster(card) && !(onField && !card.set) && ['activate', 'set'].includes(action.kind) && String(card.desc || '').match(/You can only control 1 (?:face-up )?"([^"]+)"/i);
  if (single && single[1] === card.name && !(action.kind === 'set' && /control 1 face-up/i.test(single[0])) && fieldOf(room, board).some((x) => !x.c.set && x.c.name === card.name && !(onField && sameCopy(x.c, card)))) out.push(`You can only control 1 "${card.name}".`);
  // "You can only Special Summon "Phonon Pulse Dragon(s)" once per turn.", however it's done.
  const specialOnce = action.kind === 'special' && String(card.desc || '').match(/You can only Special Summon "([^"]+?)(?:\(s\))?" once per turn\./i);
  const didNow = (room.duel || {}).did;
  if (specialOnce && specialOnce[1] === card.name && didNow && didNow.turn === room.duel.turn && ((didNow[user] || {}).specials || []).some((c) => c && c.name === card.name)) out.push(`You can only Special Summon "${card.name}" once per turn.`);
  // Destiny HERO - Disk Commander: not the turn it went to the graveyard.
  if (action.kind === 'special' && /Cannot be Special Summoned from the GY the turn this card was sent to the GY/i.test(card.desc || '') && card.left && card.left.to === 'graveyard' && card.left.turn === (room.duel || {}).turn) out.push(`${card.name} can't be Special Summoned from the graveyard the turn it was sent there.`);
  // The Mirrors: DARK or LIGHT monsters' effects, on the field or in the graveyard.
  if (action.kind === 'activate' && isMonster(card)) {
    const mirror = upNamed(room, /Negate all (?:DARK|LIGHT) monster effects activated on the field or in the (?:GY|Graveyard)/i).find((x) => new RegExp(`Negate all ${card.attribute} monster`).test(x.c.desc));
    const inHandNow = ((room[board] || {}).hand || []).some((c) => c && sameCopy(c, card)) && !onField;
    if (mirror && !inHandNow) out.push(`${mirror.c.name} negates the effects of ${card.attribute} monsters.`);
  }
  // Kaiser Colosseum: no more monsters than its controller has.
  if (['normal', 'special', 'set'].includes(action.kind) && isMonster(card) && !onField) {
    for (const x of upNamed(room, 'Kaiser Colosseum').filter((y) => y.board !== board)) {
      const count = (b) => fieldOf(room, b).filter((y) => y.row === 'm1').length;
      if (count(x.board) >= 1 && count(board) + 1 > count(x.board)) out.push(`Kaiser Colosseum: you can't have more monsters than ${userOf(room, x.board)} (${count(x.board)}).`);
    }
  }
  // Tornado Wall: "Activate only while "Umi" is on the field."
  const need = action.kind === 'activate' && !isMonster(card) && String(card.desc || '').match(ONLY_WHILE);
  const near = need && /on your side of the field/i.test(String(card.desc || '').split('.')[0]);
  const wanted = need && need[1].replace(/^Elemental Hero /, 'Elemental HERO '); // Bubble Illusion's spelling
  if (need && !(near ? fieldOf(room, board).some((y) => !y.c.set && y.c.name === wanted) : anyUp(room, wanted))) out.push(`${card.name} can only be activated while "${need[1]}" is on the field.`);
  // Dragluon: "Dragon-Type monsters your opponent controls cannot activate their effects".
  const race = action.kind === 'activate' && onField && isMonster(card) && (((room.duel || {}).locks) || []).find((l) => l && l.kind === 'noRaceEffects' && l.turn === room.duel.turn && l.by === user && l.race === card.race);
  // Landoise's Luminous Moss; Steelswarm Sentinel (in Attack Position); Angel O7, Tribute Summoned.
  if (action.kind === 'activate' && isMonster(card)) {
    const moss = ((room.duel || {}).locks || []).find((l) => l && l.kind === 'noMonsterEffects' && l.turn === room.duel.turn && (l.both || l.by === user) && !(l.except && matchesFilter(card, l.except)));
    if (moss) out.push(`${moss.source}: your monsters can't activate their effects this turn.`);
    if (onField && card.specialSummoned && levelOf(card) >= 5 && !/XYZ|Link/i.test(card.type || '') && upNamed(room, 'Steelswarm Sentinel').some((x) => !x.c.defensePosition)) out.push("Steelswarm Sentinel: Special Summoned Level 5 or higher monsters can't activate their effects.");
    if (upNamed(room, 'Angel O7').some((x) => x.c.tributeSummoned)) out.push("Angel O7: the effects of Effect Monsters can't be activated.");
  }
  if (race) out.push(`${race.source}: your ${race.race} monsters can't activate their effects.`);
  // The Monarchs Erupt: "only if you have no cards in your Extra Deck and control a Tribute Summoned monster".
  if (action.kind === 'activate' && card.name === 'The Monarchs Erupt' && (Number((room[board] || {}).extraDeckCount) > 0 || !fieldOf(room, board).some((x) => x.row === 'm1' && !x.c.set && x.c.tributeSummoned))) {
    out.push('The Monarchs Erupt: you need no cards in your Extra Deck and a Tribute Summoned monster.');
  }
  if (action.kind === 'activate' && card.name === 'The Monarchs Awaken' && Number((room[board] || {}).extraDeckCount) > 0) out.push('The Monarchs Awaken: you need no cards in your Extra Deck.');
  // Cold Wave: "you and your opponent cannot play or Set any Spell or Trap Cards".
  const duel = room.duel || {};
  if (['activate', 'set'].includes(action.kind) && /Spell|Trap/.test(card.type || '') && !isMonster(card)) {
    const l = (duel.locks || []).find((x) => x && x.kind === 'noSpellTrap' && x.turn === duel.turn && !(x.activateOnly && action.kind === 'set'));
    const own = (duel.locks || []).find((x) => x && x.kind === 'noSpellTrapMine' && x.turn === duel.turn && x.by === user && !(x.activateOnly && action.kind === 'set'));
    if (own) out.push(`${own.source}: you can't ${own.activateOnly ? 'activate' : 'activate or Set'} Spell or Trap Cards this turn.`);
    if (l) out.push(`${l.source || 'Cold Wave'}: neither player can ${l.activateOnly ? 'activate' : 'play or Set'} Spell or Trap Cards this turn.`);
  }
  return out;
}

// Last Turn, in the End Phase of its turn (or once that turn is over): { winner, name } when one player has the only
// monster on the field, { winner: null } for a draw, null while it isn't time.
export function lastTurnResult(room) {
  const duel = (room && room.duel) || {}, lock = (duel.locks || []).find((l) => l && l.kind === 'lastTurn' && l.turn <= duel.turn);
  if (!lock || (duel.turn === lock.turn && (duel.phase !== 'end' || duel.pendingAttack))) return null;
  const left = BOARDS.flatMap((b) => ((room[b] || {}).m1 || []).map(on).filter((c) => c && c.exists !== false).map((c) => ({ b, c })));
  return left.length === 1 ? { winner: userOf(room, left[0].b), name: left[0].c.set ? 'monster' : left[0].c.name } : { winner: null };
}

// Pyro Clock of Destiny: every count of turns goes on by one. Cards that count one player's turns (Swords of Revealing
// Light, Wave-Motion Cannon) skip one of those, 2 turns; Final Countdown counts each turn. Nothing ends before this turn.
export function turnTheClock(room) {
  const { duel } = room, { turn } = duel, sooner = (t, n) => Math.max(turn, t - n);
  let out = room;
  for (const b of BOARDS) {
    let changed = false;
    const st = ((room[b] || {}).st || []).map((slot) => {
      const c = on(slot);
      if (!c || c.set || (c.goesTurn == null && c.standbysPassed == null)) return slot;
      changed = true;
      const moved = { ...c, ...(c.goesTurn != null ? { goesTurn: sooner(c.goesTurn, 2) } : {}), ...(c.standbysPassed != null ? { activatedTurn: c.activatedTurn - 2, standbysPassed: c.standbysPassed + 1 } : {}) };
      return slot && slot.card ? { ...slot, card: moved } : moved;
    });
    if (changed) out = { ...out, [b]: { ...out[b], st } };
  }
  // "During your 2nd Standby Phase after activation": only while more than one is still to come.
  return { ...out, duel: { ...duel,
    locks: (duel.locks || []).map((l) => (l && l.kind === 'finalCountdown' ? { ...l, turn: sooner(l.turn, 1) } : l)),
    ...(duel.later ? { later: duel.later.map((x) => (x && x.turn - 2 > turn ? { ...x, turn: x.turn - 2 } : x)) } : {}),
    ...(duel.viruses ? { viruses: duel.viruses.map((v) => (v ? { ...v, until: sooner(v.until, 2) } : v)) } : {}) } };
}

export function topWinners(room) {
  return BOARDS.filter((b) => {
    const st = ((room && room[b] && room[b].st) || []).map(on).filter((c) => c && !c.set && !c.negated).map((c) => c.name);
    // Final Countdown: the 20th turn has ended.
    if (room.duel && room.duel.phase === 'end' && (room.duel.locks || []).some((l) => l && l.kind === 'finalCountdown' && l.by === userOf(room, b) && l.turn === room.duel.turn)) return true;
    if (st.includes('Destiny Board') && SPIRIT_MESSAGES.every((n) => st.includes(n))) return true;
    // Relay Soul: the monster the other player Summoned with it has left the field.
    if (((room.duel && room.duel.locks) || []).some((l) => l && l.kind === 'relayLost' && l.by === userOf(room, other(b)))) return true;
    // Jackpot 7: 3 of them banished by their own effect.
    if (((room && room[b] && room[b].banishedZone) || []).filter((c) => c && c.name === 'Jackpot 7' && c.jackpot).length >= 3) return true;
    // Disaster Leo, in its controller's End Phase.
    if (room.duel && room.duel.phase === 'end' && room.duel.turnPlayer === userOf(room, b) && lp(room[other(b)]) <= 2000
      && ((room[b] || {}).m1 || []).map(on).some((c) => c && up(c) && !c.negated && c.name === 'Number C88: Gimmick Puppet Disaster Leo' && !(c.xyzMaterials || []).length)) return true;
    return new Set(((room && room[b] && room[b].graveyard) || []).filter((c) => c && c.sentByExodius).map((c) => c.name)).size >= 5;
  }).map((b) => userOf(room, b));
}

// ---- before the duel rules ----
export function applyTopEvents(previous, next, writer) {
  if (!previous || !next || !next.duel || !previous.duel || next.duel.result || !next.hostBoard || !next.guestBoard) return next;
  let out = next;
  const duel = next.duel;
  const events = duel.event ? [].concat(duel.event).filter(Boolean) : [];
  // Number 107: "each time an opponent's card effect resolves, this card gains 1000 ATK until the end of the Battle Phase".
  const effects = events.filter((e) => e.kind === 'effect' || e.kind === 'special').map((e) => e.by);
  if (effects.length && duel.phase === 'battle') {
    for (const board of BOARDS) {
      const n = effects.filter((u) => u && u !== userOf(next, board)).length;
      if (!n) continue;
      for (const { c, row, index } of fieldOf(out, board)) {
        if (row !== 'm1' || c.tachyonTurn !== duel.turn || !up(c)) continue;
        const r = applyStep({ mine: out[board], theirs: out[other(board)], step: { do: 'stats', self: true, atk: 1000 * n, def: 0, until: 'battlePhase' }, picks: [], me: userOf(out, board), opponent: userOf(out, other(board)), turn: duel.turn, self: { side: 'mine', zone: 'monsters', index, id: c.id, ...uidOf(c), card: c } });
        out = { ...out, [board]: r.mine };
      }
    }
  }
  // Rising Sun Slash: a Rising Sun Counter each time an attack is negated.
  if (previous.duel.pendingAttack && !duel.pendingAttack && events.some((e) => e.kind === 'stopped')) for (const x of upNamed(previous, 'Rising Sun Slash')) {
    const c = on(((out[x.board] || {}).st || [])[x.index]);
    if (c && up(c) && sameCopy(c, x.c)) out = setSlot(out, x.board, 'st', x.index, withCounters(c, countersOf(c, 'Rising Sun') + 1, 'Rising Sun'));
  }
  // Clear World, WIND: 500 LP for each Spell Card activated, put face-up or announced from being Set
  // (duel.tolls { turn, cards }: the ones already paid for).
  const payer = boardOf(next, writer);
  const tantrum = payer ? upNamed(previous, "Tyrant's Tantrum").find((x) => x.board !== payer) : null;
  if (payer && (tantrum || spellToll(previous, payer))) {
    const paid = duel.tolls && duel.tolls.turn === duel.turn ? duel.tolls.cards : [];
    const wasUp = (c) => fieldOf(previous, payer).some((x) => !x.c.set && sameCopy(x.c, c)), p = duel.pendingActivation;
    const announced = p && !p.aimed && p.by === writer && p.kind === 'spell' && p.at !== (previous.duel.pendingActivation || {}).at;
    const played = fieldOf(next, payer).filter(({ c, row }) => row === 'st' && /Spell/.test(c.type || '') && !wasUp(c) && !paid.includes(copyKey(c)) && (!c.set || (announced && sameCopy(c, p)))).map((x) => x.c);
    if (played.length) {
      const wind = spellToll(previous, payer), names = played.map((c) => c.name).join(', ');
      if (wind) out = damage(out, payer, 500 * played.length);
      const text = wind ? `Clear World: ${writer} pays ${500 * played.length} LP to activate ${names} (WIND).` : `Tyrant's Tantrum: ${writer} sends a Spell Card from their Deck to activate ${names}.`;
      // Tyrant's Tantrum: they choose which Spell goes (activation-responses.js AFTER_BATTLE).
      const owed = tantrum ? played.map((c) => ({ user: writer, ...uidOf(tantrum.c), id: tantrum.c.uid || tantrum.c.id, name: "Tyrant's Tantrum", afterBattle: true, target: '', at: `tantrum:${copyKey(c)}:${duel.turn}`, turn: duel.turn })) : [];
      out = { ...out, duel: { ...out.duel, tolls: { turn: duel.turn, cards: [...paid, ...played.map(copyKey)] }, ...(owed.length ? { followUps: [...(out.duel.followUps || []).filter((x) => x && x.turn === duel.turn), ...owed] } : {}), log: [...(out.duel.log || []), { at: Date.now(), text }].slice(-200) } };
    }
  }
  // Muko: the effect it answered is over (applyTopRules discards what it drew).
  if ((duel.locks || []).some((l) => l && l.kind === 'muko' && events.some((e) => e.kind === 'effect' && e.by === l.user && e.name === l.name))) {
    out = { ...out, duel: { ...out.duel, locks: out.duel.locks.map((l) => (l && l.kind === 'muko' && events.some((e) => e.kind === 'effect' && e.by === l.user && e.name === l.name) ? { ...l, over: true } : l)) } };
  }
  // Gimmick Puppet Shadow Feeler: banished instead when it was an Xyz Material.
  const under = BOARDS.flatMap((b) => fieldOf(previous, b)).flatMap(({ c }) => c.xyzMaterials || []).filter((c) => c && c.name === 'Gimmick Puppet Shadow Feeler');
  for (const board of under.length ? BOARDS : []) {
    const gone = (out[board].graveyard || []).filter((c) => c && under.some((u) => sameCopy(u, c)));
    if (gone.length) out = { ...out, [board]: { ...out[board], graveyard: out[board].graveyard.filter((c) => !gone.includes(c)), banishedZone: [...(out[board].banishedZone || []), ...gone] } };
  }
  // Advance Zone, Trial and Tribulation: how many monsters each player Tributed this turn, for Tribute Summons and in all
  // (Tokens don't count in "any"). duel.tributed = { turn, [user]: { summon, any } }.
  for (const board of BOARDS) {
    const user = userOf(next, board), old = new Set(BOARDS.flatMap((b) => fieldOf(previous, b)).filter((x) => x.row === 'm1').map((x) => copyKey(x.c)));
    let summon = 0, any = 0;
    if (duel.turnPlayer === user) for (const x of fieldOf(next, board)) if (x.row === 'm1' && !x.c.specialSummoned && !old.has(copyKey(x.c)) && x.c.summonedTurn === duel.turn) { const t = x.c.tributes || []; summon += t.length; any += t.filter((c) => !/Token/.test(c.type || '')).length; }
    if (writer === user) {
      const before = new Set(BOARDS.flatMap((b) => ['graveyard', 'banishedZone'].flatMap((p) => (previous[b] && previous[b][p]) || [])).filter((c) => c && c.tributedOn === duel.turn).map(copyKey));
      any += BOARDS.flatMap((b) => ['graveyard', 'banishedZone'].flatMap((p) => next[b][p] || [])).filter((c) => c && isMonster(c) && c.tributedOn === duel.turn && !before.has(copyKey(c))).length;
      any += events.filter((e) => e.kind === 'ritual').reduce((n, e) => n + (e.tributes || []).length, 0);
    }
    if (!any && !summon) continue;
    const now = out.duel.tributed && out.duel.tributed.turn === duel.turn ? out.duel.tributed : { turn: duel.turn }, had = now[user] || { summon: 0, any: 0 };
    out = { ...out, duel: { ...out.duel, tributed: { ...now, [user]: { summon: had.summon + summon, any: had.any + any } } } };
  }
  // Super Rejuvenation: the Dragons each player discarded or Tributed this turn (duel.dragonsGone).
  const costs = new Set(((duel.missedTiming && duel.missedTiming.at !== (previous.duel.missedTiming && previous.duel.missedTiming.at) && duel.missedTiming.ids) || []));
  const tributed = events.filter((e) => e.kind === 'tribute').flatMap((e) => e.tributes || []);
  for (const board of BOARDS) {
    const was = ids(previous[board] && previous[board].graveyard);
    const seen = new Map();
    let n = 0;
    for (const c of next[board].graveyard || []) {
      if (!c) continue;
      seen.set(c.id, (seen.get(c.id) || 0) + 1);
      if (seen.get(c.id) <= (was.get(c.id) || 0) || c.race !== 'Dragon' || !isMonster(c)) continue;
      const fromHand = (ids(previous[board].hand).get(c.id) || 0) > (ids(next[board].hand).get(c.id) || 0);
      const fromField = fieldOf(previous, board).some((x) => x.row === 'm1' && sameCopy(x.c, c));
      if (fromHand || (fromField && (costs.has(c.id) || tributed.includes(c.name)))) n++;
    }
    if (!n) continue;
    const kept = out.duel.dragonsGone && out.duel.dragonsGone.turn === duel.turn ? out.duel.dragonsGone : { turn: duel.turn };
    const user = userOf(next, board);
    out = { ...out, duel: { ...out.duel, dragonsGone: { ...kept, [user]: (kept[user] || 0) + n } } };
  }
  // Ogre of the Scarlet Sorrow, Confusion Chaff: who attacked directly first this turn, and how many did.
  { const pd = duel.pendingAttack;
    if (pd && pd.attackerId != null && pd.targetIndex == null && !pd.instead && !sameAttack(previous.duel.pendingAttack, pd) && BOARDS.some((b) => [...((next[b] || {}).hand || []), ...((next[b] || {}).st || []).map(on)].some((c) => c && (c.name === 'Ogre of the Scarlet Sorrow' || c.name === 'Confusion Chaff')))) {
      const d = duel.directs && duel.directs.turn === duel.turn && duel.directs.by === pd.by ? duel.directs : null;
      out = { ...out, duel: { ...out.duel, directs: { turn: duel.turn, by: pd.by, n: (d ? d.n : 0) + 1, first: d ? d.first : { id: pd.attackerId, uid: pd.attackerUid ?? null } } } };
    } }
  // Spellbook of Judgment, in the graveyard: the Spells activated since it resolved, by either player.
  if (BOARDS.some((b) => ((previous[b] || {}).graveyard || []).some((c) => c && c.judgeTurn === duel.turn))) {
    const n = BOARDS.flatMap((b) => fieldOf(next, b)).filter((x) => x.row === 'st' && !x.c.set && /Spell/.test(x.c.type || '') && !isMonster(x.c) && !x.c.equipMonster && !BOARDS.some((b) => fieldOf(previous, b).some((y) => sameCopy(y.c, x.c) && !y.c.set))).length;
    if (n) for (const b of BOARDS) out = { ...out, [b]: { ...out[b], graveyard: (out[b].graveyard || []).map((c) => (c && c.judgeTurn === duel.turn ? { ...c, judged: (c.judged || 0) + n } : c)) } };
  }
  // An attack declared while the other player's Mirror Wall is face-up: that monster is marked with it.
  const pa = duel.pendingAttack, before = previous.duel.pendingAttack;
  if (pa && pa.attackerId != null && !sameAttack(before, pa)) {
    const board = boardOf(next, pa.by);
    const at = board && fieldOf(out, board).find((x) => x.row === 'm1' && isIt(x.c, pa.attackerUid ?? pa.attackerId) && (pa.attackerIndex == null || x.index === pa.attackerIndex));
    const walls = at ? upNamed(out, 'Mirror Wall').filter((x) => x.board !== board && !hasIt(at.c.mirrorWalls, x.c)).map((x) => copyKey(x.c)) : [];
    if (at) out = setSlot(out, board, 'm1', at.index, { ...at.c, attackedTurn: duel.turn });
    // Cyber Shadow Gardna: "The ATK/DEF of this card become the ATK/DEF of the attacking monster."
    { const g = board && at && pa.targetId != null && fieldOf(out, other(board)).find((x) => x.row === 'm1' && up(x.c) && x.c.name === 'Cyber Shadow Gardna' && isIt(x.c, pa.targetUid ?? pa.targetId));
      if (g) { const now = currentStats(out, board, at.index); out = setSlot(out, other(board), 'm1', g.index, { ...g.c, originalAtk: now.atk, originalDef: now.def }); } }
    // Turbo Booster: which monsters battled this turn.
    if (at) out = setSlot(out, board, 'm1', at.index, { ...on(out[board].m1[at.index]), battledTurn: duel.turn });
    { const h = board && pa.targetId != null && fieldOf(out, other(board)).find((x) => x.row === 'm1' && isIt(x.c, pa.targetUid ?? pa.targetId) && (pa.targetIndex == null || x.index === pa.targetIndex)); if (h) out = setSlot(out, other(board), 'm1', h.index, { ...h.c, battledTurn: duel.turn }); }
    // Steel Scorpion, Electric Lizard: what happens to the monster that attacked them.
    const bitten = board && pa.targetId != null && fieldOf(out, other(board)).find((x) => x.row === 'm1' && isIt(x.c, pa.targetUid ?? pa.targetId) && (pa.targetIndex == null || x.index === pa.targetIndex));
    if (at && bitten && !bitten.c.negated) {
      if (bitten.c.name === 'Steel Scorpion' && at.c.race !== 'Machine') out = { ...out, duel: { ...out.duel, later: [...(out.duel.later || []), { user: userOf(out, other(board)), turn: duel.turn + 4, at: 'end', kind: 'destroy', ids: [at.c.id], source: 'Steel Scorpion' }] } };
      if (bitten.c.name === 'Electric Lizard' && at.c.race !== 'Zombie') out = setSlot(out, board, 'm1', at.index, { ...on(out[board].m1[at.index]), noAttackTurn: duel.turn + 2 });
    }
    // The Karakuri and Scrap Goblin, chosen as the attack's target.
    const foe = board && other(board);
    const hit = foe && pa.targetId != null ? fieldOf(out, foe).find((x) => x.row === 'm1' && isIt(x.c, pa.targetUid ?? pa.targetId) && (pa.targetIndex == null || x.index === pa.targetIndex)) : null;
    if (hit && up(hit.c)) {
      const d = String(hit.c.desc || '');
      if ((TURNS_WHEN_ATTACKED.test(d) && !hit.c.defensePosition) || CHANGES_WHEN_ATTACKED.test(d)) out = setSlot(out, foe, 'm1', hit.index, { ...hit.c, defensePosition: !hit.c.defensePosition });
      else if (LOST_WHEN_ATTACKED.test(d) && hit.c.defensePosition) out = setSlot(out, foe, 'm1', hit.index, { ...hit.c, lostAfterBattle: duel.turn });
    }
    if (walls.length) out = setSlot(out, board, 'm1', at.index, { ...at.c, attackedTurn: duel.turn, mirrorWalls: [...(at.c.mirrorWalls || []), ...walls] });
  }
  return out;
}

// The Level this monster has from the cards on the field, or null: A Legendary Ocean (hand and
// field), Harpie Channeler.
function levelFrom(room, board, c, row, oceans) {
  if (!isMonster(c) || isXyz(c)) return null;
  const printed = Number(c.levelWas != null ? c.levelWas : c.level) || 0;
  if (!printed) return null;
  let level = printed;
  if (row === 'm1' && c.name === 'Harpie Channeler' && up(c) && fieldOf(room, board).some((x) => x.row === 'm1' && !x.c.set && x.c.race === 'Dragon')) level = 7;
  if (row === 'm1' && up(c)) for (const b of BOARDS) for (const x of fieldOf(room, b)) { const m = x.row === 'st' && up(x.c) && !x.c.negated && x.c.equippedTo && sameCopy(x.c.equippedTo, c) && String(x.c.desc || '').match(LEVEL_WHILE_EQUIPPED); if (m) level += Number(m[1]); const d = x.row === 'st' && up(x.c) && x.c.equippedTo && sameCopy(x.c.equippedTo, c) && !isXyz(c) && String(x.c.desc || '').match(LEVEL_DOWN_EQUIPPED); if (d) level = Math.max(1, level - Number(d[1])); }
  // Mecha Phantom Beasts: plus the Levels of their Tokens; Cost Down: 2 less in the hand this turn (kept once Summoned).
  const tokens = row === 'm1' && up(c) && String(c.desc || '').match(LEVEL_OF_TOKENS);
  if (tokens) level += fieldOf(room, board).filter((x) => x.row === 'm1' && x.c.isToken && x.c.name === tokens[1]).reduce((n, x) => n + (Number(x.c.level) || 0), 0);
  const turn = room.duel && room.duel.turn;
  if (((room.duel && room.duel.locks) || []).some((l) => l && l.kind === 'costDown' && l.turn === turn && l.by === userOf(room, board)) && (row === 'hand' || (row === 'm1' && c.summonedTurn === turn && c.levelWas != null))) level = Math.max(1, level - 2);
  if (oceans && c.attribute === 'WATER' && !(row === 'm1' && c.set)) level = Math.max(1, level - oceans);
  return level === printed ? null : level;
}
function applyLevels(next) {
  let out = next;
  const oceans = upNamed(next, 'A Legendary Ocean').length ? 1 : 0;
  for (const board of BOARDS) for (const pile of ['m1', 'hand', 'st', 'graveyard', 'banishedZone']) {
    const list = out[board] && out[board][pile];
    if (!Array.isArray(list)) continue;
    let changed = false;
    const fixed = list.map((slot) => {
      const c = cardIn(slot);
      if (!c || !c.name) return slot;
      const want = pile === 'm1' || pile === 'hand' ? (pile === 'm1' && !c.exists ? null : levelFrom(out, board, c, pile, oceans)) : null;
      if (want == null ? c.levelWas == null : c.levelWas != null && c.level === want) return slot;
      changed = true;
      const { levelWas, ...rest } = c;
      const n = want == null ? { ...rest, level: levelWas } : { ...c, level: want, levelWas: levelWas != null ? levelWas : c.level };
      return slot && slot.card ? { ...slot, card: n } : n;
    });
    if (changed) out = { ...out, [board]: { ...out[board], [pile]: fixed } };
  }
  return out;
}

const TOKEN = (name, race, attribute, level, atk, def) => ({ name, race, attribute, level, atk, def });
// Black Garden: a monster just Summoned face-up has its ATK halved, and its controller Special
// Summons a Rose Token to the other field in Attack Position.
function applyGarden(previous, next, say) {
  if (!upNamed(next, 'Black Garden').length || !upNamed(previous, 'Black Garden').length) return next;
  let out = next;
  for (const board of BOARDS) {
    const inZones = (room) => BOARDS.flatMap((b) => fieldOf(room, b)).filter((x) => x.row === 'm1');
    const fresh = fieldOf(out, board).filter(({ c, row, index }) => row === 'm1' && !c.set && !c.controlTaken && !c.byBlackGarden && c.name !== 'Rose Token'
      && slotId(previous, board, 'm1', index) !== c.id && countId(inZones(next), c.id) > countId(inZones(previous), c.id));
    if (!fresh.length) continue;
    const args = { me: userOf(out, board), opponent: userOf(out, other(board)), turn: next.duel.turn, self: null };
    for (const { c, index } of fresh) {
      const r = applyStep({ ...args, mine: out[board], theirs: out[other(board)], step: { do: 'stats', pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 }, atk: 0, def: 0, set: { atk: 'half' }, until: null }, picks: [{ side: 'mine', zone: 'monsters', index, card: c }] });
      out = { ...out, [board]: r.mine };
    }
    const r = applyStep({ ...args, mine: out[board], theirs: out[other(board)], step: { do: 'token', n: 1, side: 'theirs', token: TOKEN('Rose Token', 'Plant', 'DARK', 2, 800, 800), position: 'attack' }, picks: [] });
    out = { ...out, [other(board)]: r.theirs };
    say(`Black Garden halved the ATK of ${fresh.map((x) => x.c.name).join(' and ')}${r.moved ? `, and ${userOf(out, other(board))} got a Rose Token` : ''}.`);
  }
  return out;
}

// What a battle does afterwards by itself: D.D. Crazy Beast and Serket banish what they destroy, Shinato
// does its ATK as damage, Harpie Lady 3 and Reptilianne Naga mark what fought them, Begone, Knave!
// returns what did the damage.
function simpleAfterBattle(previous, next, battle, say) {
  let out = next;
  const mine = boardOf(next, battle.by);
  if (!mine) return out;
  const turn = next.duel.turn;
  const at = (room, p) => p.id != null && fieldOf(room, p.board).find((x) => x.row === 'm1' && x.index === p.index && sameCopy(x.c, p));
  const a = { id: battle.attackerId, board: mine, index: battle.attackerIndex }, t = { id: battle.targetId, board: other(mine), index: battle.targetIndex };
  // Ghostrick Museum: a monster that inflicted battle damage is turned face-down.
  if (upNamed(previous, 'Ghostrick Museum').length) for (const [one, hurt] of [[a, other(mine)], [t, mine]]) {
    if (one.id == null || !(Number(out[hurt].lifePoints) < Number(previous[hurt].lifePoints))) continue;
    const x = at(out, one);
    if (!x || !at(previous, one) || x.c.set || x.c.isToken || /link/i.test(x.c.type || '')) continue;
    const r = applyStep({ mine: out[x.board], theirs: out[other(x.board)], me: userOf(out, x.board), opponent: userOf(out, other(x.board)), turn, self: { card: x.c, id: x.c.id, side: 'mine', zone: 'monsters', index: x.index }, picks: [{ side: 'mine', zone: 'monsters', index: x.index, id: x.c.id, card: x.c }], step: { do: 'position', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false }, to: 'set' } });
    out = { ...out, [x.board]: r.mine, [other(x.board)]: r.theirs };
    say(`Ghostrick Museum: ${x.c.name} was turned face-down.`);
  }
  // Gamushara: the attacking monster was destroyed by the battle. Alien Mother: what it destroyed comes
  // back at the end of the Battle Phase. Spiders' Lair: what battled the chosen Insect.
  for (const [one, foe] of [[a, t], [t, a]]) {
    const was = one.id != null && foe.id != null && at(previous, one), lost = was && at(previous, foe);
    if (!was || !lost) continue;
    const left = at(out, foe), home = !left && BOARDS.find((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, lost.c)));
    if (one === t && home && (out[t.board].graveyard || []).some((c) => c && c.name === 'Gamushara' && c.gamuTurn === turn)) {
      const n = Math.max(0, Number(lost.c.atk) || 0);
      out = { ...damage(out, a.board, n) };
      out = { ...out, [t.board]: { ...out[t.board], graveyard: out[t.board].graveyard.map((c) => (c && c.gamuTurn === turn ? { ...c, gamuTurn: undefined } : c)) } };
      say(`Gamushara: ${userOf(out, a.board)} takes ${n} damage.`);
    }
    // Ribbon of Rebirth, on the monster that lost; Miracle Flipper; Storm Caller's player's other Psychics.
    if (home) {
      const change = (f) => { out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.map((c) => (c && sameCopy(c, lost.c) ? { ...c, ...f } : c)) } }; };
      for (const w of upNamed(previous, 'Ribbon of Rebirth').filter((x) => x.c.equippedTo && sameCopy(x.c.equippedTo, lost.c) && !x.c.negated)) {
        change({ ribboned: true });
        const now = BOARDS.flatMap((b) => fieldOf(out, b)).find((x) => sameCopy(x.c, w.c));
        if (now) out = setSlot(out, now.board, now.row, now.index, { ...now.c, ribbonTurn: turn });
        else for (const b of BOARDS) out = { ...out, [b]: { ...out[b], graveyard: (out[b].graveyard || []).map((c) => (c && sameCopy(c, w.c) ? { ...c, ribbonTurn: turn } : c)) } };
      }
      // Sinister Seeds: the damage its player took from that battle.
      const hurt = Number(previous[lost.board].lifePoints) - Number(next[lost.board].lifePoints);
      if (hurt >= 500 && fieldOf(previous, lost.board).some((x) => x.c.name === 'Sinister Seeds') && !lost.c.set && !lost.c.defensePosition) change({ seedLoss: { turn, n: hurt } });
      if (lost.c.name === 'Miracle Flipper' && !lost.c.negated) change({ flipperTurn: turn });
      if (was.c.race === 'Psychic' && up(was.c) && !lost.c.isToken && lost.board !== was.board && upNamed(out, 'Storm Caller').some((x) => x.board === one.board && !x.c.negated && !sameCopy(x.c, was.c))) {
        const moved = out[home].graveyard.find((c) => c && sameCopy(c, lost.c));
        out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((c) => c !== moved), returning: [...(out[home].returning || []), { pile: /Fusion|Synchro|XYZ/i.test(moved.type || '') ? 'extraDeck' : 'mainDeck', top: true, card: off(moved) }] } };
        say(`Storm Caller: ${moved.name} was put on top of the Deck.`);
      }
    }
    // Great Poseidon Beetle: the Attack Position monster it attacked is still there, so it can attack it again (twice each turn).
    if (one === a && was.c.name === 'Great Poseidon Beetle' && up(was.c) && !was.c.negated && at(out, one)) {
      const now = at(out, one), n = was.c.beetle && was.c.beetle.turn === turn ? was.c.beetle.n : 0, again = !!left && !lost.c.set && !lost.c.defensePosition && n < 2;
      out = setSlot(out, now.board, 'm1', now.index, { ...now.c, beetle: { turn, n: again ? n + 1 : n, at: again ? copyKey(left.c) : null } });
      if (again) { const list = [...(out.duel.attacks || [])], k = list.lastIndexOf(now.index); if (k >= 0) list.splice(k, 1); out = { ...out, duel: { ...out.duel, attacks: list } }; say(`Great Poseidon Beetle can attack ${left.c.name} again.`); }
    }
    const mother = at(out, one);
    if (home && mother && was.c.name === 'Alien Mother' && up(was.c) && !was.c.negated && lost.c.aCounter && Number(lost.c.counters) > 0) {
      out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.map((c) => (c && sameCopy(c, lost.c) ? { ...c, mothered: true } : c)) } };
      out = setSlot(out, mother.board, 'm1', mother.index, { ...mother.c, motherTurn: turn });
    }
    if (left && was.c.lair && upNamed(out, "Spiders' Lair").some((x) => x.board === one.board)) out = setSlot(out, left.board, 'm1', left.index, { ...left.c, lairFoe: 'battled' });
  }
  // Tiki Curse: the opponent's monster that battled another Trap monster of its player is destroyed.
  for (const [one, foe] of [[a, t], [t, a]]) {
    const was = one.id != null && foe.id != null && at(previous, one), x = was && at(out, foe);
    if (!was || !was.c.trapMonster || !x || !fieldOf(previous, one.board).some((y) => y.row === 'm1' && y.c.name === 'Tiki Curse' && y.c.trapMonster && up(y.c) && !sameCopy(y.c, was.c))) continue;
    if (shieldFor(x.c, { cause: 'effect', zone: 'monsters', own: out[x.board], other: out[other(x.board)], turn, by: { name: 'Tiki Curse', type: 'Effect Monster' }, byOpponent: true })) continue;
    out = toGrave(out, x, { destroyed: true });
    say(`Tiki Curse: ${x.c.name} was destroyed.`);
  }
  // Gauntlet Warrior, Cyber Ogre: their boosts end with the battle after them.
  for (const one of [a, t]) {
    const was = one.id != null && at(previous, one), now = was && at(out, one);
    if (!now || !(was.c.gauntlets || was.c.ogres)) continue;
    const both = 500 * (Number(was.c.gauntlets) || 0), { gauntlets, ogres, ...rest } = now.c;
    out = setSlot(out, one.board, 'm1', one.index, rest);
    const r = applyStep({ mine: out[one.board], theirs: out[other(one.board)], me: userOf(out, one.board), opponent: userOf(out, other(one.board)), turn, self: { card: rest, id: rest.id, side: 'mine', zone: 'monsters', index: one.index }, picks: [], step: { do: 'stats', self: true, atk: -both - 2000 * (Number(was.c.ogres) || 0), def: -both, until: null } });
    out = { ...out, [one.board]: r.mine, [other(one.board)]: r.theirs };
    say(`${now.c.name}: its boost ended with the battle.`);
  }
  if (t.id != null) for (const [one, two] of [[a, t], [t, a]]) {
    const was = at(previous, one), foe = at(previous, two), still = at(out, two);
    if (!was || !foe || was.c.negated) continue;
    const name = was.c.name;
    // Boreas the Sharp: the monster the chosen one attacked is destroyed after damage calculation.
    if (still && one === a && was.c.boreasTurn === turn) { out = toGrave(out, still, { destroyed: true }); say(`Boreas the Sharp: ${still.c.name} was destroyed.`); }
    // Breakthrough!: the chosen monster destroyed one by battle.
    if (!still && was.c.breakTurn === turn) {
      for (const x of fieldOf(out, one.board)) if (x.row === 'm1' && up(x.c) && (matchesFilter(x.c, { named: 'Six Samurai' }) || x.c.name === 'Great Shogun Shien')) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, directTurn: turn });
      say(`Breakthrough!: ${userOf(out, one.board)}'s "Six Samurai" monsters can attack directly this turn.`);
    }
    if (still && name === 'Harpie Lady 3') { const theirsNow = next.duel.turnPlayer === userOf(next, two.board); out = setSlot(out, two.board, 'm1', two.index, { ...still.c, harpieUntil: turn + (theirsNow ? 4 : 3) }); say(`Harpie Lady 3: ${still.c.name} can't attack during the next 2 turns of ${userOf(out, two.board)}.`); }
    // Morphtronic Staplen, destroyed in Attack Position: the monster that destroyed it loses 300 ATK.
    if (!at(out, one) && still && name === 'Morphtronic Staplen' && !was.c.defensePosition) {
      const r = applyStep({ mine: out[two.board], theirs: out[one.board], me: userOf(out, two.board), opponent: userOf(out, one.board), turn, self: { card: still.c, id: still.c.id, side: 'mine', zone: 'monsters', index: two.index }, picks: [], step: { do: 'stats', self: true, atk: -300, def: 0, until: null } });
      out = { ...out, [two.board]: r.mine, [one.board]: r.theirs };
      say(`Morphtronic Staplen: ${still.c.name} lost 300 ATK.`);
    }
    // Ebon Arrow, Divine Dragon - Excelion: damage for the monster it destroyed and sent to the graveyard.
    if (!still && !foe.c.isToken && BOARDS.some((b) => (out[b].graveyard || []).some((g) => g && sameCopy(g, foe.c)))) {
      for (const [k, on1, n] of [['Ebon Arrow', was.c.ebonTurn === turn, foe.c.def], ['Divine Dragon - Excelion', !!was.c.excelBurn, foe.c.atk]]) {
        const hurt = Math.max(0, Number(n) || 0);
        if (on1 && hurt) { out = damage(out, two.board, hurt); say(`${k}: ${userOf(out, two.board)} takes ${hurt} damage.`); }
      }
    }
    if (still && name === 'Reptilianne Naga') out = setSlot(out, two.board, 'm1', two.index, { ...still.c, nagaTurn: turn });
    if (still || foe.c.isToken) continue;
    const home = BOARDS.find((b) => (ids(out[b].graveyard).get(two.id) || 0) > (ids(previous[b].graveyard).get(two.id) || 0));
    if (!home) continue;
    if (['D.D. Crazy Beast', 'Mystical Beast of Serket', 'Tri-Edge Levia'].includes(name)) {
      const k = out[home].graveyard.map((c) => c && c.id).lastIndexOf(two.id), gone = out[home].graveyard[k];
      out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((_, i) => i !== k), banishedZone: [...(out[home].banishedZone || []), gone] } };
      say(`${name} banished ${gone.name}.`);
    }
    const n = Number(foe.c.baseAtk ?? foe.c.atk) || 0;
    if (name === 'Shinato, King of a Higher Plane' && (foe.c.set || foe.c.defensePosition) && n > 0) { out = damage(out, two.board, n); say(`${name}: ${userOf(out, two.board)} takes ${n} damage.`); }
  }
  // Interplanetary Invader "A": it was attacked in face-up Attack Position.
  const invader = t.id != null && at(previous, t), raider = invader && at(out, a);
  if (raider && invader.c.name === 'Interplanetary Invader "A"' && up(invader.c) && !invader.c.negated && !invader.c.defensePosition) out = setSlot(out, a.board, 'm1', a.index, { ...raider.c, invadedBy: copyKey(invader.c) });
  // Spider Web: the attacker is changed to Defense Position, and stays there until its controller's next turn ends.
  if (upNamed(previous, 'Spider Web').length && upNamed(out, 'Spider Web').length) {
    const x = at(out, a);
    if (x && !x.c.defensePosition) { out = setSlot(out, x.board, 'm1', x.index, { ...x.c, defensePosition: true, webTurn: turn + 2 }); say(`Spider Web: ${x.c.name} was changed to Defense Position.`); }
  }
  // Full-Force Strike, Bull Blader, Kaminote Blow: the monster it battled is destroyed if it survived.
  const FIGHTERS = ['Chu-Ske the Mouse Fighter', 'Monk Fighter', 'Master Monk'];
  if (t.id != null) for (const [one, foe] of [[a, t], [t, a]]) {
    const was = at(previous, one), x = at(out, foe), now = at(out, one);
    if (now && now.c.goringTurn === turn) out = setSlot(out, one.board, 'm1', one.index, { ...now.c, goringTurn: undefined });
    if (!was || !at(previous, foe)) continue;
    const blow = up(was.c) && FIGHTERS.includes(was.c.name) && (previous.duel.locks || []).some((l) => l && l.kind === 'kaminote' && l.turn === turn && l.by === userOf(previous, one.board));
    const source = was.c.goringTurn === turn ? was.c.name : was.c.fullForceTurn === turn && one === a ? 'Full-Force Strike' : blow ? 'Kaminote Blow' : null;
    if (!source || !x) continue;
    const guard = shieldFor(x.c, { cause: 'effect', zone: 'monsters', own: out[x.board], other: out[other(x.board)], turn, by: { name: source, type: source === 'Bull Blader' ? 'Effect Monster' : 'Spell Card' } });
    if (guard) { say(`${x.c.name} isn't destroyed by ${source}.`); continue; }
    out = toGrave(out, x, { destroyed: true });
    say(`${source} destroyed ${x.c.name}.`);
  }
  // Xyz Tribalrivals: an opponent's monster that battled an Xyz Monster with 2 or more materials is destroyed.
  if (t.id != null) for (const [one, foe] of [[a, t], [t, a]]) {
    const was = at(previous, one), now = at(out, one), x = at(out, foe);
    if (!was || !x || !at(previous, foe) || ((now || was).c.xyzMaterials || []).length < 2 || !upNamed(out, 'Xyz Tribalrivals').some((y) => y.board === one.board && !y.c.negated)) continue;
    const guard = shieldFor(x.c, { cause: 'effect', zone: 'monsters', own: out[x.board], other: out[other(x.board)], turn, by: { name: 'Xyz Tribalrivals', type: 'Trap Card' } });
    if (guard) { say(`${x.c.name} isn't destroyed by Xyz Tribalrivals.`); continue; }
    out = toGrave(out, x, { destroyed: true });
    say(`Xyz Tribalrivals destroyed ${x.c.name}.`);
  }
  // Psychic Reactor: both monsters are banished, from the field or from the graveyard the battle sent them to.
  if (t.id != null && [a, t].some((p) => { const x = at(previous, p); return x && x.c.reactorTurn === turn; })) for (const p of [a, t]) {
    const was = at(previous, p), x = at(out, p);
    if (!was || was.c.isToken) { if (x && x.c.isToken) out = toGrave(out, x, {}); continue; }
    if (x) out = toGrave(out, x, {});
    const home = BOARDS.find((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, was.c)));
    if (!home) continue;
    const gone = out[home].graveyard.find((c) => c && sameCopy(c, was.c));
    out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((c) => c !== gone), banishedZone: [...(out[home].banishedZone || []), gone] } };
    say(`Psychic Reactor banished ${gone.name}.`);
  }
  // Iron Chain Snake: its host's controller sends cards equal to the host's Level.
  for (const one of [a, t]) {
    const host = one.id != null && at(previous, one);
    if (!host || at(out, one) || host.c.isToken || !fieldOf(previous, 'hostBoard').concat(fieldOf(previous, 'guestBoard')).some((y) => y.row === 'st' && !y.c.set && !y.c.negated && y.c.name === 'Iron Chain Snake' && y.c.equippedTo && sameCopy(y.c.equippedTo, host.c))) continue;
    if (!BOARDS.some((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, host.c)))) continue;
    const n = Number(host.c.levelNow || host.c.level) || 0;
    if (!n || /XYZ|Link/i.test(host.c.type || '')) continue;
    out = { ...out, [one.board]: { ...out[one.board], returning: [...(out[one.board].returning || []), { mill: n }] } };
    say(`Iron Chain Snake: ${userOf(out, one.board)} sends the top ${n} cards of their Deck to the graveyard.`);
  }
  // Grave Protector: what the battle destroyed goes into the Deck (the server moves board.returning).
  if (t.id != null && upNamed(previous, 'Grave Protector').length) for (const one of [a, t]) {
    const was = at(previous, one);
    if (!was || was.c.isToken || at(out, one)) continue;
    const inGrave = (b) => (b.graveyard || []).findLastIndex((c) => sameCopy(c, was.c));
    const home = BOARDS.find((b) => inGrave(out[b]) >= 0 && (was.c.uid || inGrave(previous[b]) < 0));
    if (!home) continue;
    const k = inGrave(out[home]), gone = out[home].graveyard[k];
    out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((_, i) => i !== k), returning: [...(out[home].returning || []), { pile: /Fusion|Synchro|XYZ/i.test(gone.type || '') ? 'extraDeck' : 'mainDeck', card: gone }] } };
    say(`Grave Protector: ${gone.name} was shuffled into the Deck.`);
  }
  // The Unhappy Girl: what battled her.
  if (t.id != null) for (const [one, foe] of [[a, t], [t, a]]) {
    const x = at(out, one), girl = at(out, foe);
    if (x && girl && girl.c.name === 'The Unhappy Girl' && up(girl.c) && !girl.c.defensePosition && !girl.c.negated) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, unhappyBy: copyKey(girl.c) });
  }
  // Alchemy Cycle: a monster it reduced to 0 ATK, destroyed by battle.
  if (t.id != null) for (const one of [a, t]) {
    const w = at(previous, one);
    if (!w || w.c.alchemyTurn !== turn || at(out, one) || !BOARDS.some((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, w.c)))) continue;
    out = { ...out, [w.board]: { ...out[w.board], returning: [...(out[w.board].returning || []), { draw: 1 }] } };
    say(`Alchemy Cycle: ${userOf(out, w.board)} draws 1 card.`);
  }
  // Ritual of Destruction: what a Ritual Monster of its player destroyed by battle this turn goes on top of the Deck.
  if (t.id != null) for (const [one, foe] of [[a, t], [t, a]]) {
    const was = at(previous, one), by = at(previous, foe);
    if (!was || !by || was.c.isToken || at(out, one) || !/ritual/i.test(`${by.c.frameType || ''} ${by.c.type || ''}`) || !(previous.duel.locks || []).some((l) => l && l.kind === 'ritualToDeck' && l.turn === turn && l.by === userOf(out, by.board))) continue;
    const home = BOARDS.find((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, was.c)));
    if (!home) continue;
    const k = out[home].graveyard.findLastIndex((c) => c && sameCopy(c, was.c)), gone = out[home].graveyard[k];
    out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((_, i) => i !== k), returning: [...(out[home].returning || []), { pile: /Fusion|Synchro|XYZ/i.test(gone.type || '') ? 'extraDeck' : 'mainDeck', top: true, card: gone }] } };
    say(`Ritual of Destruction: ${gone.name} was returned to the top of the Deck.`);
  }
  // Constellar Meteor: the opponent's monster that battled a "Constellar" monster and survived.
  for (const l of (previous.duel.locks || []).filter((x) => x && x.kind === 'constellarMeteor' && x.turn === previous.duel.turn)) for (const [one, foe] of [[a, t], [t, a]]) {
    const x = one.id != null && foe.id != null && userOf(out, one.board) !== l.by && at(out, one), star = x && at(previous, foe);
    if (!star || !String(star.c.name || '').includes('Constellar')) continue;
    const home = ownerBoard(out, x.c, one.board);
    const { xyzMaterials = [], equippedTo, controlTaken, controlUntil, controlBy, controlWhile, ...rest } = x.c;
    out = setSlot(out, one.board, 'm1', one.index, empty());
    out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), ...xyzMaterials.map(off)], ...(x.c.isToken ? {} : { returning: [...(out[home].returning || []), { pile: /Fusion|Synchro|XYZ/i.test(x.c.type || '') ? 'extraDeck' : 'mainDeck', card: off(rest) }] }) } };
    say(`Constellar Meteor shuffled ${x.c.name} into the Deck.`);
  }
  for (const [one, hurt] of [[a, t.board], [t, a.board]]) {
    const n = lp(previous[hurt]) - lp(next[hurt]);
    if (n <= 0) continue;
    if (upNamed(previous, 'Number C92: Heart-eartH Chaos Dragon').some((x) => x.board === one.board)) { out = heal(out, one.board, n); say(`Number C92: Heart-eartH Chaos Dragon: ${userOf(out, one.board)} gains ${n} LP.`); }
    // Mucus Yolk: 1000 ATK in its controller's next Standby Phase, for each time it dealt damage.
    const yolk = at(out, one);
    if (yolk && up(yolk.c) && !yolk.c.negated && yolk.c.name === 'Mucus Yolk') out = setSlot(out, one.board, 'm1', one.index, { ...yolk.c, yolkDue: (yolk.c.yolkDue || 0) + 1 });
    // Hyper Psychic Blaster: the same surplus as Life Points.
    const blaster = one === a && t.id != null && at(previous, a), hit = blaster && at(previous, t);
    if (blaster && hit && up(blaster.c) && !blaster.c.negated && blaster.c.name === 'Hyper Psychic Blaster' && hit.c.defensePosition) { out = heal(out, a.board, n); say(`Hyper Psychic Blaster: ${userOf(out, a.board)} gains ${n} LP.`); }
    // Soul Devouring Bamboo Sword: the monster it chose, still wearing a "Bamboo Sword".
    const sword = at(previous, one), by = sword && sword.c.bambooBy && upNamed(out, 'Soul Devouring Bamboo Sword').find((y) => copyKey(y.c) === sword.c.bambooBy);
    if (by && fieldOf(previous, 'hostBoard').concat(fieldOf(previous, 'guestBoard')).some((y) => y.row === 'st' && !y.c.set && y.c.equippedTo && sameCopy(y.c.equippedTo, sword.c) && /Bamboo Sword/.test(y.c.name))) {
      out = { ...out, duel: { ...out.duel, ...skipNextDraw(out.duel, userOf(out, hurt), userOf(out, by.board)) } };
      say(`Soul Devouring Bamboo Sword: ${userOf(out, hurt)} skips their next Draw Phase.`);
    }
    const x = one === a && t.id == null && at(previous, a);
    if (x && up(x.c) && x.c.name === 'Wattgiraffe') {
      out = { ...out, duel: { ...out.duel, locks: [...(out.duel.locks || []), { by: userOf(out, hurt), turn, kind: 'noOtherActivations', source: 'Wattgiraffe' }] } };
      say(`Wattgiraffe: ${userOf(out, hurt)} can't activate cards or effects this turn.`);
    }
  }
  if (upNamed(previous, 'Begone, Knave!').length && upNamed(out, 'Begone, Knave!').length) for (const [one, hurt] of [[a, t.board], [t, a.board]]) {
    const x = at(out, one);
    if (!x || lp(next[hurt]) >= lp(previous[hurt])) continue;
    const home = ownerBoard(out, x.c, one.board);
    const { xyzMaterials = [], equippedTo, controlTaken, controlUntil, controlBy, controlWhile, ...rest } = x.c;
    out = setSlot(out, one.board, 'm1', one.index, empty());
    out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), ...xyzMaterials.map(off)], ...(x.c.isToken || /Fusion|Synchro|XYZ/i.test(x.c.type || '') ? {} : { hand: [...(out[home].hand || []), off(rest)] }), ...(!x.c.isToken && /Fusion|Synchro|XYZ/i.test(x.c.type || '') ? { returning: [...(out[home].returning || []), { pile: 'extraDeck', card: off(rest) }] } : {}) } };
    say(`Begone, Knave! returned ${x.c.name} to the hand.`);
  }
  return out;
}

// ---- after the duel rules ----
export function applyTopRules(previous, next, writer) {
  if (!next || !next.duel || !next.hostBoard || !next.guestBoard) return next;
  let out = applyLevels(next);
  if (!previous || !previous.duel || !previous.hostBoard || !previous.guestBoard || next.duel.result || (previous.duel.startedAt ?? null) !== (next.duel.startedAt ?? null)) return out;
  const duel = next.duel, was = previous.duel, turn = duel.turn;
  const lines = [];
  const say = (text) => lines.push(text);
  const writerBoard = boardOf(next, writer);
  // A rule already in force before this change (a card doesn't see its own arrival).
  const lasting = (name) => upNamed(out, name).filter((x) => upNamed(previous, name).some((y) => sameCopy(y.c, x.c) && y.board === x.board));
  const battle = was.pendingAttack && !sameAttack(duel.pendingAttack, was.pendingAttack) ? was.pendingAttack : null;

  const clocks = (d) => (d.locks || []).filter((l) => l && l.kind === 'pyroClock' && l.turn === turn).length;
  if (clocks(duel) > clocks(was)) { out = turnTheClock(out); say('Pyro Clock of Destiny: every turn count goes forward by 1'); }

  // Maharaghi, Normal Summoned or flipped face-up: it shows the top card in its player's next Draw Phase, from the hand by then.
  for (const x of upNamed(out, 'Maharaghi')) {
    if (x.row !== 'm1' || x.c.specialSummoned || x.c.foresaw === turn || upNamed(previous, 'Maharaghi').some((y) => sameCopy(y.c, x.c))) continue;
    out = setSlot(out, x.board, x.row, x.index, { ...x.c, foresaw: turn });
  }
  // Sword of the Soul-Eater: once it's equipped, its player's other Normal Monsters are Tributed.
  for (const x of upNamed(out, 'Sword of the Soul-Eater')) {
    if (x.c.negated || !x.c.equippedTo || x.c.souls != null) continue;
    const fed = fieldOf(out, x.board).filter((y) => y.row === 'm1' && !y.c.set && !y.c.isToken && /Normal Monster/.test(y.c.type || '') && !sameCopy(y.c, x.c.equippedTo));
    for (const y of fed) out = toGrave(out, y);
    out = setSlot(out, x.board, x.row, x.index, { ...x.c, souls: fed.length });
    if (fed.length) say(`Sword of the Soul-Eater: ${fed.map((y) => y.c.name).join(' and ')} ${fed.length === 1 ? 'was' : 'were'} Tributed; the equipped monster gains ${1000 * fed.length} ATK.`);
  }
  // Brutal Potion: its player's effect took the opponent's LP, outside a battle.
  if (writerBoard && !was.pendingAttack && !duel.pendingAttack && lp(next[other(writerBoard)]) < lp(previous[other(writerBoard)])) for (const x of lasting('Brutal Potion')) {
    if (x.board !== writerBoard || x.c.negated || !x.c.equippedTo) continue;
    // Kept in the duel, not on the card: the phone writes its own copy of the row when the effect is done.
    const had = out.duel.potion && out.duel.potion.turn === turn ? out.duel.potion.ids : [];
    if (had.includes(copyKey(x.c))) continue;
    out = { ...out, duel: { ...out.duel, potion: { turn, ids: [...had, copyKey(x.c)] } } };
    say('Brutal Potion: the equipped monster gains 1000 ATK until the End Phase.');
  }
  // Geo Genex: switched back once you control no face-up Level 4 or lower "Genex" monster, and when the turn ends.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && y.c.geoSwap)) {
    const ended = duel.turn !== was.turn;
    if (!ended && up(x.c) && fieldOf(out, x.board).some((y) => y.row === 'm1' && up(y.c) && String(y.c.name).includes('Genex') && Number(y.c.levelNow || y.c.level) >= 1 && Number(y.c.levelNow || y.c.level) <= 4)) continue;
    const { geoSwap, setStats, ...rest } = x.c;
    out = setSlot(out, x.board, 'm1', x.index, rest);
    if (!ended && setStats) say("Geo Genex's original ATK and DEF switched back.");
  }
  // Scrap Shark: destroyed when a monster effect, Spell or Trap is activated. Karood: a counter for another monster's.
  const use = duel.did && duel.did.turn === turn && duel.did.lastUse, usedBefore = was.did && was.did.lastUse;
  if (use && !(usedBefore && usedBefore.at === use.at)) {
    for (const x of lasting('Scrap Shark')) { out = toGrave(out, x, { destroyed: true }); say('Scrap Shark was destroyed: a card or effect was activated.'); }
    if (use.kind === 'monster') for (const x of lasting('Powersink Stone')) {
      const n = Number(x.c.counters) || 0;
      if (x.c.negated || n >= 2) continue;
      out = setSlot(out, x.board, x.row, x.index, { ...x.c, counters: n + 1 });
      say(`Powersink Stone got a Spellstone Counter (${n + 1} of 2).${n ? " Monsters' effects are negated until the End Phase." : ''}`);
    }
    if (use.kind === 'monster') for (const x of lasting('Spellstone Sorcerer Karood')) {
      if (isIt(x.c, use.id) || Number(x.c.counters) > 0 || x.c.stoneTurn === turn) continue;
      out = setSlot(out, x.board, x.row, x.index, { ...x.c, counters: 1, stoneTurn: turn });
      say('Spellstone Sorcerer Karood got a Spellstone Counter.');
    }
  }
  if ((duel.turn === was.turn ? duel.phase === 'end' && was.phase !== 'end' : was.phase !== 'end')) for (const x of upNamed(out, 'Powersink Stone')) {
    if (Number(x.c.counters) > 0) { out = setSlot(out, x.board, x.row, x.index, { ...x.c, counters: 0 }); say('Powersink Stone lost its Spellstone Counters.'); }
  }
  // Blast Asmodian: once for each Chain, when a Spell or Trap is added to it.
  const linked = duel.pendingActivation && (duel.pendingActivation.chain || []).length ? { ...duel.pendingActivation, first: duel.pendingActivation.chain[0].at } : duel.reveal && duel.reveal.first && !(was.reveal && was.reveal.at === duel.reveal.at) ? duel.reveal : null;
  if (linked && linked.first != null && /^(?:spell|trap)$/.test(linked.kind) && duel.asmodian !== linked.first) {
    const by = lasting('Blast Asmodian').filter((x) => !x.c.negated);
    for (const x of by) { out = damage(out, other(x.board), 500); say(`Blast Asmodian: ${userOf(out, other(x.board))} takes 500 damage.`); }
    if (by.length) out = { ...out, duel: { ...out.duel, asmodian: linked.first } };
  }
  // Morphtronic Lantron, destroyed by battle in Defense Position: no battle damage to its controller for the rest of the turn.
  if (battle) for (const x of upNamed(previous, 'Morphtronic Lantron')) {
    if (!x.c.defensePosition || x.c.negated || fieldOf(out, x.board).some((y) => sameCopy(y.c, x.c)) || !BOARDS.some((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, x.c)))) continue;
    out = { ...out, duel: { ...out.duel, locks: [...(out.duel.locks || []), { by: userOf(out, x.board), turn, kind: 'noBattleDamage', source: x.c.name }] } };
    say(`Morphtronic Lantron: ${userOf(out, x.board)} takes no battle damage for the rest of this turn.`);
  }
  // Fake Explosion: the battle was fought to the end, so its Summon is offered now (triggers.js).
  const later = battle && !duel.pendingAttack && battle.modifiers && battle.modifiers.afterBattle;
  if (later) out = { ...out, duel: { ...out.duel, followUps: [...(out.duel.followUps || []).filter((x) => x && x.turn === turn), { ...later, afterBattle: true, target: '', at: `battle:${battle.at || out.duel.seq || turn}`, turn }] } };

  // Light Barrier: a coin in its player's Standby Phase; on tails its effects are negated until the next one.
  if (duel.phase === 'standby' && !(was.phase === 'standby' && was.turn === turn)) for (const x of upNamed(out, 'Light Barrier')) {
    if (userOf(out, x.board) !== duel.turnPlayer) continue;
    const tails = Math.random() < 0.5;
    out = setSlot(out, x.board, x.row, x.index, { ...x.c, barrierOff: tails });
    say(`Light Barrier: the coin came up ${tails ? "tails, so its effects are negated until its player's next Standby Phase" : 'heads'}.`);
  }
  // The phone may write the monster first and duel.normalSummon after it.
  // Brain Research Lab: a Psychic Counter for the extra Normal Summon, and 1000 damage for each once it's gone.
  { const ns = duel.normalSummon, had = was.normalSummon, b = ns && ns.name && ns.turn === turn && ns.count > 1 && !(had && had.turn === turn && had.by === ns.by && had.count >= ns.count) && boardOf(out, ns.by);
    const came = b && fieldOf(out, b).some((x) => x.row === 'm1' && !x.c.set && x.c.race === 'Psychic' && x.c.name === ns.name && !x.c.specialSummoned && (x.c.summonedTurn === turn || !fieldOf(previous, b).some((y) => sameCopy(y.c, x.c))));
    if (came) for (const x of lasting('Brain Research Lab').filter((y) => y.board === b)) { out = setSlot(out, x.board, x.row, x.index, withCounters(x.c, countersOf(x.c, 'Psychic') + 1, 'Psychic')); say('Brain Research Lab got a Psychic Counter.'); }
    for (const x of BOARDS.flatMap((h) => fieldOf(previous, h)).filter((y) => y.row === 'st' && !y.c.set && ['Brain Research Lab', 'Spell Chronicle'].includes(y.c.name))) {
      if (BOARDS.some((h) => fieldOf(out, h).some((y) => sameCopy(y.c, x.c)))) continue;
      const n = x.c.name === 'Spell Chronicle' ? 500 * BOARDS.flatMap((h) => out[h].banishedZone || []).filter((c) => c && c.banishedFor != null && c.banishedFor === copyKey(x.c)).length : 1000 * countersOf(x.c, 'Psychic');
      if (n) { out = damage(out, x.board, n); say(`${x.c.name} left the field: ${userOf(out, x.board)} takes ${n} damage.`); }
    } }
  // Vicious Claw, back in the hand instead of the equipped monster's destruction: the rest is its player's to carry out (AFTER_BATTLE).
  if (battle) for (const x of upNamed(previous, 'Vicious Claw')) {
    const home = x.c.equippedTo && BOARDS.find((h) => (out[h].hand || []).some((c) => c && sameCopy(c, x.c) && c.clawTurn === turn) && !(previous[h].hand || []).some((c) => c && sameCopy(c, x.c)));
    if (!home) continue;
    const foe = isIt({ id: battle.attackerId, uid: battle.attackerUid }, x.c.equippedTo.uid ?? x.c.equippedTo.id) ? battle.targetUid ?? battle.targetId : battle.attackerUid ?? battle.attackerId;
    out = { ...out, duel: { ...out.duel, followUps: [...(out.duel.followUps || []).filter((f) => f && f.turn === turn), { user: userOf(out, x.board), id: copyKey(x.c), name: 'Vicious Claw', afterBattle: true, inHand: true, target: '', chosen: [foe], at: `claw:${copyKey(x.c)}:${turn}`, turn }] } };
  }
  // Lucky Chance: "If your call matches the coin toss for that monster effect, draw 1 card" (duel.luckyToss, noted by the phone that tossed).
  { const toss = duel.luckyToss, had = previous.duel.luckyToss;
    if (toss && toss.at !== (had && had.at)) for (const b of BOARDS) {
      const call = (toss.calls || {})[userOf(out, b)];
      if (!call || !upNamed(out, 'Lucky Chance').some((x) => x.board === b)) continue;
      if (call === toss.face) out = { ...out, [b]: { ...out[b], returning: [...(out[b].returning || []), { draw: 1 }] } };
      say(`Lucky Chance: ${userOf(out, b)} called ${call.toLowerCase()} for ${toss.source}, and it came up ${String(toss.face).toLowerCase()}${call === toss.face ? ': they draw 1 card' : ''}.`);
    } }
  // Out of the Blue: the other player's effect targeted a card in a graveyard (duel.graveAim, noted by their phone).
  { const aim = duel.graveAim, was0 = previous.duel.graveAim, b = aim && aim.at !== (was0 && was0.at) && boardOf(next, aim.by);
    for (const x of b ? upNamed(out, 'Out of the Blue').filter((y) => y.board !== b) : []) {
      out = toGrave(out, x, { destroyed: true });
      const back = (out[b].graveyard || []).filter(Boolean);
      out = { ...out, [b]: { ...out[b], graveyard: [], returning: [...(out[b].returning || []), ...back.map((c) => ({ pile: /Fusion|Synchro|XYZ/i.test(c.type || '') ? 'extraDeck' : 'mainDeck', card: off(c) }))] } };
      say(`Out of the Blue was destroyed: ${aim.by} shuffles their graveyard into their Deck.`);
      break;
    } }
  // Super Junior Confrontation: "After that battle, end the Battle Phase."
  if (battle && !duel.pendingAttack && battle.modifiers && battle.modifiers.endsPhase && duel.phase === 'battle') { out = { ...out, duel: { ...out.duel, phase: 'main2' } }; say('Super Junior Confrontation: the Battle Phase ends.'); }

  // The names of the monsters Normal Summoned this turn, in order (Where Arf Thou?).
  const ns = duel.normalSummon;
  if (ns && ns.name && ns.turn === turn && JSON.stringify(ns) !== JSON.stringify(was.normalSummon ?? null)) {
    const kept = out.duel.normalNames && out.duel.normalNames.turn === turn ? out.duel.normalNames : { turn };
    out = { ...out, duel: { ...out.duel, normalNames: { ...kept, [ns.by]: [...(kept[ns.by] || []), ns.name] } } };
  }

  // Nitro Warrior: once in each of your turns, a Spell you activate gives it 1000 ATK in its next attack.
  if (duel.turnPlayer) {
    const board = boardOf(next, duel.turnPlayer);
    const wasUp = (x) => { const c = on(((previous[board] || {}).st || [])[x.index]); return c && sameCopy(c, x.c) && !c.set; };
    if (fieldOf(next, board).some((x) => x.row === 'st' && !x.c.set && !wasUp(x) && /Spell/.test(x.c.type || '') && !isMonster(x.c))) {
      for (const x of fieldOf(out, board)) if (x.row === 'm1' && up(x.c) && x.c.name === 'Nitro Warrior' && x.c.nitroUsed !== turn) { out = setSlot(out, board, 'm1', x.index, { ...x.c, nitroTurn: turn, nitroUsed: turn }); say('Nitro Warrior gains 1000 ATK in its next attack this turn.'); }
    }
  }
  if (battle) for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) if (x.c.nitroTurn && hasIt([battle.attackerUid ?? battle.attackerId, battle.targetUid ?? battle.targetId], x.c)) out = setSlot(out, x.board, x.row, x.index, { ...x.c, nitroTurn: null });

  // Mermaid Knight, The Six Samurai - Nisashi (attacksAllowed): twice while their condition holds.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1') continue;
    // Combo Fighter, Combo Master: a Chain of 2 or more links in its player's Main Phase 1 this turn.
    const combo = ['Combo Fighter', 'Combo Master'].includes(x.c.name) && up(x.c) && duel.turnPlayer === userOf(out, x.board) && !!duel.longChain && duel.longChain.main1 === turn;
    // Rhinotaurus: 2 or more of the opponent's monsters destroyed by battle this turn (card.killedBy).
    const horn = x.c.name === 'Rhinotaurus' && up(x.c) && duel.turnPlayer === userOf(out, x.board) && BOARDS.flatMap((b) => [...(out[b].graveyard || []), ...(out[b].banishedZone || [])]).filter((c) => c && c.killedBy && c.killedBy.turn === turn && ownerBoard(out, c, null) === other(x.board)).length >= 2;
    const twice = combo || horn || simpleTwice(x.c, out[x.board], out[other(x.board)]);
    if (twice !== !!x.c.twiceNow) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, twiceNow: twice || null });
  }
  // Paradox Fusion: the monster banished for it returns during its player's 2nd End Phase (later.js).
  for (const board of BOARDS) {
    const back = (out[board].banishedZone || []).filter((c) => c && c.comesBackBy);
    if (!back.length) continue;
    const user = userOf(out, board), nth = duel.turnPlayer === user && duel.phase !== 'end' ? 1 : 2;
    const entries = back.map((c) => ({ user, turn: laterTurn(duel, user, { whose: 'mine', nth }), at: 'end', kind: 'toField', ids: [copyKey(c)], source: c.comesBackBy }));
    out = { ...out, [board]: { ...out[board], banishedZone: out[board].banishedZone.map((c) => { if (!c || !c.comesBackBy) return c; const { comesBackBy, ...rest } = c; return rest; }) }, duel: { ...out.duel, later: [...(out.duel.later || []), ...entries] } };
  }
  // Superalloy Beast Raptinus: every face-up Gemini monster has its effects while it's there.
  const raptinus = BOARDS.flatMap((b) => fieldOf(out, b)).some((x) => x.row === 'm1' && up(x.c) && !x.c.negated && x.c.name === 'Superalloy Beast Raptinus');
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1' || !/Gemini/.test(x.c.type || '')) continue;
    // Supervise: the Gemini monster it's equipped to.
    const by = !x.c.set && (raptinus || upNamed(out, 'Supervise').some((e) => e.c.equippedTo && sameCopy(e.c.equippedTo, x.c)));
    if (by !== !!x.c.geminiBy) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, geminiBy: by || null });
  }
  if (battle) out = simpleAfterBattle(previous, out, battle, say);
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    // Spark Blaster: destroyed after its third use.
    if (x.c.name === 'Spark Blaster' && x.c.timesUsed >= 3) { out = toGrave(out, x, { destroyed: true }); say('Spark Blaster was destroyed: its effect was used 3 times.'); continue; }
    // Max Warrior: its Level until its controller's next Standby Phase.
    if (x.c.levelMine && !untilLive(x.c.levelMine, duel)) { const { levelMine, levelNow, ...rest } = x.c; out = setSlot(out, x.board, x.row, x.index, rest); }
  }
  // Reptilianne Naga: at the end of the Battle Phase, the ATK of each monster that battled it.
  if (was.phase === 'battle' && (duel.phase !== 'battle' || turn !== was.turn)) for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && y.c.nagaTurn)) {
    const r = applyStep({ mine: out[x.board], theirs: out[other(x.board)], me: userOf(out, x.board), opponent: userOf(out, other(x.board)), turn, self: null, step: { do: 'stats', pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 }, atk: 0, def: 0, set: { atk: 0 }, until: null }, picks: [{ side: 'mine', zone: 'monsters', index: x.index, card: x.c }] });
    out = { ...out, [x.board]: { ...r.mine, m1: r.mine.m1.map((z, i) => (i === x.index ? { ...on(z), nagaTurn: null } : z)) } };
    say(`Reptilianne Naga: the ATK of ${x.c.name} became 0.`);
  }
  // Soul Exchange: only for that turn.
  if (turn !== was.turn) for (const b of ['hostBoard', 'guestBoard']) for (const x of fieldOf(out, b)) if (x.row === 'm1' && x.c.soulExchange) { const { soulExchange, ...rest } = x.c; out = setSlot(out, b, 'm1', x.index, rest); }
  // Silent Swordsman LV5, Skystarray: it inflicted battle damage by a direct attack. Flyfang: by any attack.
  if (battle) {
    const direct = battle.targetId == null, at = boardOf(next, battle.by), foe = at && other(at);
    const hitter = at && fieldOf(out, at).find((x) => x.row === 'm1' && up(x.c) && (direct ? ['Silent Swordsman LV5', 'Skystarray', 'Flyfang'] : ['Flyfang']).includes(x.c.name) && sameCopy(x.c, { id: battle.attackerId, uid: battle.attackerUid }));
    if (hitter && (Number(next[foe].lifePoints) || 0) < (Number(previous[foe].lifePoints) || 0)) out = setSlot(out, at, 'm1', hitter.index, { ...hitter.c, [hitter.c.name === 'Flyfang' ? 'hitTurn' : 'hitDirect']: turn });
  }
  // The battle that just finished.
  if (battle && battle.targetId != null) {
    const mine = boardOf(next, battle.by);
    const places = mine ? [{ id: battle.attackerId, board: mine, index: battle.attackerIndex }, { id: battle.targetId, board: other(mine), index: battle.targetIndex }] : [];
    const find = (room, p) => fieldOf(room, p.board).find((x) => x.row === 'm1' && x.index === p.index && sameCopy(x.c, p));
    for (const [killer, deadAt] of places.length ? [[places[0], places[1]], [places[1], places[0]]] : []) {
      const dead = deadAt.id;
      const gone = find(previous, deadAt);
      if (!gone || find(out, deadAt)) continue;
      // Ojama Trio: "each time 1 is destroyed, its controller takes 300 damage".
      if (gone.c.isToken && gone.c.destroyDamage) { out = damage(out, gone.board, gone.c.destroyDamage); say(`${gone.c.name} was destroyed: ${userOf(out, gone.board)} takes ${gone.c.destroyDamage} damage.`); }
      // Cobra Jar's Token: destroyed by battle, its controller's opponent takes the damage.
      if (gone.c.isToken && gone.c.destroyDamageFoe) { const foe = BOARDS.find((b) => b !== gone.board); out = damage(out, foe, gone.c.destroyDamageFoe); say(`${gone.c.name} was destroyed: ${userOf(out, foe)} takes ${gone.c.destroyDamageFoe} damage.`); }
      // Horseytail's Token, destroyed by battle with a Plant: its controller sends 1 card from their hand (AFTER_BATTLE).
      const foughtPlant = gone.c.isToken && gone.c.name === 'Horseytail Token' && (find(previous, killer) || { c: {} }).c.race === 'Plant';
      const tail = foughtPlant && BOARDS.flatMap((b) => out[b].graveyard || []).find((c) => c && c.name === 'Horseytail');
      if (tail) out = { ...out, duel: { ...out.duel, followUps: [...(out.duel.followUps || []).filter((x) => x && x.turn === turn), { user: userOf(out, gone.board), id: tail.id, name: 'Horseytail', afterBattle: true, target: '', at: `tail:${battle.at || out.duel.seq || turn}`, turn }] } };
      const inGrave = BOARDS.some((b) => (ids(out[b].graveyard).get(dead) || 0) > (ids(previous[b].graveyard).get(dead) || 0));
      const by = find(out, killer);
      if (inGrave && by) for (const b of BOARDS) { const g = out[b].graveyard || [], k = g.map((c) => c && c.id).lastIndexOf(dead); if (k >= (previous[b].graveyard || []).length || (k >= 0 && (ids(g).get(dead) || 0) > (ids(previous[b].graveyard).get(dead) || 0))) out = { ...out, [b]: { ...out[b], graveyard: g.map((c, i) => (i === k ? { ...c, killedBy: { id: killer.id, ...uidOf(killer), turn } } : c)) } }; }
      // Dark Lucius LV4 and LV6: in the Standby Phase of its player's next turn (card.slewTurn).
      const slayer = inGrave && by && /^Dark Lucius LV[46]$/.test(by.c.name) && gone.board !== by.board ? find(out, killer) : null;
      if (slayer) out = setSlot(out, slayer.board, 'm1', slayer.index, { ...slayer.c, slewTurn: turn });
      // Light Barrier: its player gains the original ATK of what their "Arcana Force" monster destroyed.
      if (by && !by.c.set && String(by.c.name || '').includes('Arcana Force') && gone.board !== by.board) for (const x of upNamed(out, 'Light Barrier')) {
        const n = Number(gone.c.originalAtk ?? gone.c.atk) || 0;
        if (x.board === by.board && !x.c.barrierOff && n > 0) { out = heal(out, by.board, n); say(`Light Barrier: ${userOf(out, by.board)} gains ${n} LP.`); }
      }
      // Spellbook of Power: each time its monster destroys one of the opponent's by battle this turn.
      const book = by && by.c.powerBook && by.c.powerBook.turn === turn && gone.board !== by.board ? by.c.powerBook : null;
      if (book) out = { ...out, duel: { ...out.duel, followUps: [...(out.duel.followUps || []).filter((x) => x && x.turn === turn), { user: book.user, id: book.id, name: 'Spellbook of Power', afterBattle: true, target: '', at: `power:${battle.at || out.duel.seq || turn}:${dead}`, turn }] } };
      // Bujintervention: the destroyed monster is banished, with every copy its player has.
      if (inGrave && by && by.c.bujinTurn === turn && Number(currentStats(previous, gone.board, gone.index).atk) >= (Number(by.c.originalAtk ?? by.c.atk) || 0)) {
        const foe = other(by.board), name = gone.c.name, same = (c) => c && c.name === name && isMonster(c);
        for (const b of BOARDS) {
          const g = out[b].graveyard || [], k = g.map((c) => !!(c && isIt(c, copyKey(gone.c)))).lastIndexOf(true), hit = (c, i) => i === k || (b === foe && same(c));
          const hand = b === foe ? (out[b].hand || []).filter(same) : [], went = [...g.filter(hit), ...hand];
          if (went.length || b === foe) out = { ...out, [b]: { ...out[b], graveyard: g.filter((c, i) => !hit(c, i)), ...(hand.length ? { hand: out[b].hand.filter((c) => !same(c)) } : {}), banishedZone: [...(out[b].banishedZone || []), ...went.map(off)], ...(b === foe ? { returning: [...(out[b].returning || []), { banishAll: name }] } : {}) } };
        }
        say(`Bujintervention: every ${name} of ${userOf(out, foe)}'s is banished.`);
      }
      if (!inGrave || !by || by.c.set || isXyz(by.c) || levelOf(by.c) < 10) continue;
      for (const { c } of lasting('Mound of the Bound Creator')) { out = damage(out, gone.board, 1000); say(`${c.name}: ${userOf(out, gone.board)} takes 1000 damage.`); }
    }
  }
  // Gearfried the Iron Knight: an Equip Card on it is destroyed.
  for (const g of upNamed(out, EQUIPS_DESTROYED)) {
    for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
      if (x.row !== 'st' || x.c.set || !x.c.equippedTo || !sameCopy(x.c.equippedTo, g.c) || x.c.equippedTo.board !== g.board || x.c.equippedTo.index !== g.index || !(x.c.race === 'Equip' || x.c.equipMonster || x.c.unionEquip || isMonster(x.c))) continue;
      out = toGrave(out, x, { destroyed: true });
      say(`${g.c.name} destroyed ${x.c.name}.`);
    }
  }
  // Des Wombat: "Any damage to you from a card effect becomes 0."
  if (writerBoard && !battle && lp(out[other(writerBoard)]) < lp(previous[other(writerBoard)]) && fieldOf(out, other(writerBoard)).some((x) => x.row === 'm1' && up(x.c) && x.c.name === 'Des Wombat')) {
    const safe = other(writerBoard);
    out = { ...out, [safe]: { ...out[safe], lifePoints: lp(previous[safe]) } };
    say(`Des Wombat: ${userOf(out, safe)} takes no damage from the effect.`);
  }
  // Power Giant: no effect damage to its controller while it's in battle.
  for (const board of BOARDS) {
    const pa = duel.pendingAttack || was.pendingAttack;
    if (!pa || battle || writerBoard !== other(board) || lp(out[board]) >= lp(previous[board]) || !upNamed(out, 'Power Giant').some((x) => x.board === board && hasIt([pa.attackerUid ?? pa.attackerId, pa.targetUid ?? pa.targetId], x.c))) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: lp(previous[board]) } };
    say(`Power Giant: ${userOf(out, board)} takes no damage from the effect.`);
  }
  // Kuriphoton: "you take no damage this turn".
  for (const board of BOARDS) {
    // Number C6: Life Points made 100 aren't damage.
    if (!battle && writerBoard === other(board) && lp(next[board]) === 100 && upNamed(next, 'Number C6: Chronomaly Chaos Atlandis').some((x) => x.board === writerBoard && !(x.c.xyzMaterials || []).length)) continue;
    const n = Number(previous[board].lifePoints) - Number(out[board].lifePoints);
    if (n <= 0 || !(battle || writerBoard === other(board)) || !(duel.locks || []).some((l) => l && (l.kind === 'noDamage' || (l.kind === 'noEffectDamage' && (!battle || vassalHit(previous, board))) || (l.kind === 'noBattleDamage' && battle && !vassalHit(previous, board))) && l.turn === turn && l.by === userOf(next, board))) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: Number(previous[board].lifePoints) } };
    say(`${userOf(out, board)} takes no damage from it this turn.`);
  }
  // Hero Spirit: the battle that just ended was with that monster.
  const struck = (doc, id) => { const p = doc.duel && doc.duel.pendingAttack; return !!p && id != null && [p.attackerId, p.targetId].includes(id); };
  // Relay Soul: no damage while the monster it Summoned is face-up. Mistral: the next battle damage this turn.
  for (const board of BOARDS) {
    if (!(lp(out[board]) < lp(previous[board])) || !(battle || writerBoard === other(board))) continue;
    const relay = fieldOf(out, board).find((x) => x.row === 'm1' && !x.c.set && x.c.relaySoul);
    const shield = !relay && battle && (out.duel.locks || []).find((l) => l && ((l.kind === 'nextBattleZero') || (l.kind === 'battleZeroFrom' && struck(previous, l.id))) && l.turn === turn && l.by === userOf(next, board));
    if (!relay && !shield) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: Number(previous[board].lifePoints) }, ...(shield ? { duel: { ...out.duel, locks: out.duel.locks.filter((l) => l !== shield || l.kind === 'battleZeroFrom') } } : {}) };
    say(`${relay ? 'Relay Soul' : shield.source}: ${userOf(out, board)} takes no damage.`);
  }
  // Galactic Charity: any damage the other player takes this turn is halved. Butterspy Protection: that you take.
  for (const board of BOARDS) {
    const from = Number(previous[board].lifePoints), n = from - Number(out[board].lifePoints);
    if (n <= 0 || !(battle || writerBoard === other(board)) || !(duel.locks || []).some((l) => l && l.turn === turn && ((l.kind === 'halfDamage' && l.by === userOf(next, other(board))) || (l.kind === 'halfBattle' && battle && l.by === userOf(next, other(board))) || (l.kind === 'halfDamageMine' && l.by === userOf(next, board)) || (l.kind === 'halfEffectMine' && !battle && l.by === userOf(next, board))))) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: from - Math.floor(n / 2) } };
    say(`${userOf(out, board)} takes half the damage this turn.`);
  }
  // Ghostrick Mansion: effect damage, and battle damage from monsters that aren't "Ghostrick", is halved.
  if (upNamed(out, 'Ghostrick Mansion').some((x) => !x.c.negated)) for (const board of BOARDS) {
    const from = lp(previous[board]), n = from - lp(out[board]);
    if (n <= 0 || !(battle || writerBoard === other(board))) continue;
    const by = battle && fieldOf(previous, other(board)).find((x) => x.row === 'm1' && hasIt([battle.attackerUid ?? battle.attackerId, battle.targetUid ?? battle.targetId], x.c));
    if (by && matchesFilter(by.c, { named: 'Ghostrick' })) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: from - Math.floor(n / 2) } };
    say(`Ghostrick Mansion: ${userOf(out, board)} takes half the damage.`);
  }
  // Damage Translation: a "Ghost Token" for each time its player takes effect damage this turn.
  if (!battle) for (const board of BOARDS) {
    if (!(lp(out[board]) < lp(previous[board])) || writerBoard !== other(board) || !(out[board].graveyard || []).some((c) => c && c.ghostTurn === turn)) continue;
    out = { ...out, [board]: { ...out[board], graveyard: out[board].graveyard.map((c) => (c && c.ghostTurn === turn ? { ...c, ghosts: (Number(c.ghosts) || 0) + 1 } : c)) } };
  }
  // Ghostrick Parade: its controller's opponent takes no damage; Life Stream Dragon: no effect damage to its controller.
  for (const board of BOARDS) {
    if (Number(out[board].lifePoints) >= Number(previous[board].lifePoints) || !(battle || writerBoard === other(board))) continue;
    const by = upNamed(out, 'Ghostrick Parade').find((x) => x.board === other(board)) || (!battle && upNamed(out, 'Life Stream Dragon').find((x) => x.board === board));
    if (!by) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: Number(previous[board].lifePoints) } };
    say(`${by.c.name}: ${userOf(out, board)} takes no damage.`);
  }
  // Fatal Abacus: 500 to its owner for each monster that went from the field to the graveyard.
  for (const { c: abacus } of lasting('Fatal Abacus')) for (const home of BOARDS) {
    const gained = [...ids(next[home].graveyard)].filter(([id, n]) => n > (ids(previous[home].graveyard).get(id) || 0)).map(([id]) => id);
    const were = BOARDS.flatMap((b) => fieldOf(previous, b)).filter((x) => x.row === 'm1'), are = BOARDS.flatMap((b) => fieldOf(next, b)).filter((x) => x.row === 'm1');
    const n = gained.reduce((t, id) => t + Math.max(0, countId(were, id) - countId(are, id)), 0);
    if (n) { out = damage(out, home, 500 * n); say(`${abacus.name}: ${userOf(out, home)} takes ${500 * n} damage.`); }
  }
  // Rainbow Life: the damage is gained instead.
  for (const board of BOARDS) {
    const n = lp(previous[board]) - lp(out[board]);
    if (n <= 0 || !(battle || writerBoard === other(board)) || !(duel.locks || []).some((l) => l && l.kind === 'rainbowLife' && l.turn === turn && l.by === userOf(next, board))) continue;
    out = { ...out, [board]: { ...out[board], lifePoints: lp(previous[board]) + n } };
    say(`Rainbow Life: ${userOf(out, board)} gains ${n} LP instead of taking the damage.`);
  }
  // Prime Material Dragon: "Any effect that would inflict damage to a player increases their Life Points by the
  // same amount, instead" (either player; two of them still turn it only once).
  const prime = !battle && writerBoard && lasting('Prime Material Dragon').find((x) => !x.c.negated);
  if (prime) {
    const board = other(writerBoard), n = lp(previous[board]) - lp(out[board]);
    if (n > 0 && lp(next[board]) < lp(previous[board]) && !upNamed(next, 'Number C6: Chronomaly Chaos Atlandis').some((x) => x.board === writerBoard && lp(next[board]) === 100)) {
      out = { ...out, [board]: { ...out[board], lifePoints: lp(previous[board]) + n } };
      say(`Prime Material Dragon: ${userOf(out, board)} gains ${n} LP instead of taking the damage.`);
    }
  }
  // Doppelganger: the damage its player took from the effect of a monster, for the opponent too.
  const last = duel.did && duel.did.turn === turn && duel.did.lastUse;
  if (!battle && last && last.kind === 'monster') for (const x of lasting('Doppelganger')) {
    const n = lp(previous[x.board]) - lp(out[x.board]);
    if (x.c.negated || n <= 0 || writerBoard !== other(x.board) || last.by !== userOf(out, writerBoard)) continue;
    out = damage(out, writerBoard, n);
    say(`Doppelganger: ${userOf(out, writerBoard)} takes ${n} damage too.`);
  }
  // Light of Destruction: a card the opponent sent from their own Deck to the graveyard sends 3 more.
  if (writerBoard) for (const x of lasting('Light of Destruction')) {
    if (x.c.negated || x.board === writerBoard) continue;
    const seen = new Set(BOARDS.flatMap((b) => [...['hand', 'graveyard', 'banishedZone'].flatMap((p) => previous[b][p] || []), ...fieldOf(previous, b).flatMap((y) => [y.c, ...(y.c.xyzMaterials || [])])]).filter(Boolean).map(copyKey));
    if (!(next[writerBoard].graveyard || []).some((c) => c && !seen.has(copyKey(c)) && !c.isToken && !/Fusion|Synchro|XYZ/i.test(c.type || ''))) continue;
    out = { ...out, [writerBoard]: { ...out[writerBoard], returning: [...(out[writerBoard].returning || []), { mill: 3 }] } };
    say(`Light of Destruction: ${userOf(out, writerBoard)} sends the top 3 cards of their Deck to the graveyard.`);
  }
  // Dragon Knight Draco-Equiste: the other player takes the damage their effect would do.
  if (writerBoard && !battle && lp(next[other(writerBoard)]) < lp(previous[other(writerBoard)])) {
    const safe = other(writerBoard), n = lp(previous[safe]) - lp(next[safe]);
    const lantern = fieldOf(out, safe).some((x) => x.row === 'm1' && up(x.c) && !x.c.defensePosition && x.c.name === 'Morphtronic Lantron');
    if (lantern || fieldOf(out, safe).some((x) => x.row === 'm1' && up(x.c) && !x.c.defensePosition && (x.c.name === 'Dragon Knight Draco-Equiste' || (x.c.copied && x.c.copied.name === 'Dragon Knight Draco-Equiste')))) {
      out = damage(heal(out, safe, n), writerBoard, n);
      say(`${lantern ? 'Morphtronic Lantron' : 'Dragon Knight Draco-Equiste'}: ${userOf(out, writerBoard)} takes the ${n} damage instead.`);
    }
  }
  // Extra Veiler: the other player takes the effect damage theirs would do this turn.
  if (writerBoard && !battle && lp(out[other(writerBoard)]) < lp(previous[other(writerBoard)])) {
    const safe = other(writerBoard), n = lp(previous[safe]) - lp(out[safe]);
    if ((duel.locks || []).some((l) => l && l.kind === 'veiler' && l.turn === turn && l.by === userOf(out, safe))) {
      out = damage(heal(out, safe, n), writerBoard, n);
      say(`Extra Veiler: ${userOf(out, writerBoard)} takes the ${n} damage instead.`);
    }
  }
  // Black-Winged Dragon: a counter instead of the damage a card effect would do to its controller.
  if (writerBoard && !battle && lp(next[other(writerBoard)]) < lp(previous[other(writerBoard)])) {
    const hurt = other(writerBoard), wing = fieldOf(out, hurt).find((x) => x.row === 'm1' && up(x.c) && x.c.name === 'Black-Winged Dragon');
    if (wing) {
      out = { ...out, [hurt]: { ...out[hurt], lifePoints: lp(previous[hurt]) } };
      out = setSlot(out, hurt, 'm1', wing.index, { ...wing.c, counters: (Number(wing.c.counters) || 0) + 1 });
      say(`Black-Winged Dragon got a Black Feather Counter instead of ${userOf(out, hurt)} taking the damage.`);
    }
  }
  // Damage by a card effect: Life Points the other player's write took, with no battle just done.
  if (writerBoard && !battle) {
    const hurt = other(writerBoard);
    if (lp(out[hurt]) < lp(previous[hurt])) for (const { c } of lasting('Dark Room of Nightmare').filter((x) => x.board !== hurt)) { out = damage(out, hurt, 300); say(`${c.name}: ${userOf(out, hurt)} takes 300 damage.`); }
  }
  for (const board of BOARDS) {
    const deckDrop = (Number(previous[board].deckCount) || 0) - (Number(next[board].deckCount) || 0);
    const h0 = ids(previous[board].hand), h1 = ids(next[board].hand);
    const gained = [...h1].filter(([id, k]) => k > (h0.get(id) || 0)).map(([id]) => id);
    const left = [...h0].filter(([id, k]) => k > (h1.get(id) || 0)).map(([id]) => id);
    // A draw takes the card off the Deck and into the hand in one update (a search is two).
    const drew = deckDrop > 0 && gained.length > 0 && was.turn != null && gained.length <= deckDrop;
    if (drew) {
      for (const { c } of lasting('Solemn Wishes').filter((x) => x.board === board)) { out = heal(out, board, 500); say(`${c.name}: ${userOf(out, board)} gains 500 LP.`); }
      if (was.phase !== 'draw' && duel.phase !== 'draw' && was.turn === turn) for (const { c } of lasting('Appropriate').filter((x) => x.board !== board)) {
        out = { ...out, [other(board)]: { ...out[other(board)], returning: [...(out[other(board)].returning || []), { draw: 2 }] } };
        say(`${c.name}: ${userOf(out, other(board))} draws 2 cards.`);
      }
    } else if (gained.length) {
      // Shared Ride: a card added from the Main Deck or graveyard to the opponent's hand, not drawn.
      const ride = (duel.locks || []).filter((l) => l && l.kind === 'sharedRide' && l.turn === turn && l.by === userOf(next, other(board)));
      const card = (id) => (next[board].hand || []).find((c) => c && c.id === id);
      const lost = (list) => (id) => (ids(list(previous)).get(id) || 0) > (ids(list(next)).get(id) || 0);
      const elsewhere = (id) => BOARDS.some((b) => lost((r) => fieldOf(r, b).map((x) => x.c))(id) || lost((r) => r[b].banishedZone)(id)) || lost((r) => r[other(board)].hand)(id);
      if (ride.length && gained.some((id) => !elsewhere(id) && !/Fusion|Synchro|XYZ/i.test((card(id) || {}).type || ''))) {
        out = { ...out, [other(board)]: { ...out[other(board)], returning: [...(out[other(board)].returning || []), { draw: 1 }] } };
        say(`Shared Ride: ${userOf(out, other(board))} draws 1 card.`);
      }
    }
    // Chain Energy: 500 LP for each card played from the hand to the field.
    const played = left.filter((id) => countId(fieldOf(next, board), id) > countId(fieldOf(previous, board), id)).length;
    if (played) for (const { c } of lasting('Chain Energy')) { out = damage(out, board, 500 * played); say(`${c.name}: ${userOf(out, board)} pays ${500 * played} LP.`); }
    // The Elemental Lords: "If this face-up card leaves the field, skip the Battle Phase of your next turn."
    for (const x of fieldOf(previous, board)) {
      if (x.row !== 'm1' || !up(x.c) || !SKIPS_BATTLE.test(x.c.desc || '') || slotId(next, board, 'm1', x.index) === x.c.id || BOARDS.reduce((n, b) => n + countId(fieldOf(next, b), x.c.id) - countId(fieldOf(previous, b), x.c.id), 0) >= 0) continue;
      const user = userOf(next, board);
      const skip = duel.turnPlayer === user ? turn + 2 : turn + 1;
      out = { ...out, duel: { ...out.duel, locks: [...(out.duel.locks || []), { by: user, turn: skip, kind: 'noBattlePhase', source: x.c.name, left: true }] } };
      say(`${x.c.name} left the field: ${user} skips the Battle Phase of their next turn.`);
    }
    // Destiny Board: once one of its cards leaves the field, the rest go to the graveyard.
    const parts = (room) => fieldOf(room, board).filter((x) => x.row === 'st' && !x.c.set && (x.c.name === 'Destiny Board' || SPIRIT_MESSAGES.includes(x.c.name)));
    const now = parts(out);
    if (now.length && parts(previous).some((x) => slotId(out, board, 'st', x.index) !== x.c.id)) {
      for (const x of now) out = toGrave(out, x);
      say(`Destiny Board's cards were sent to the graveyard.`);
    }
  }
  out = applyGarden(previous, out, say);
  // Arcana Force EX - The Dark Ruler, heads: after a second attack, to Defense Position at the end of the Battle Phase.
  if (was.phase === 'battle' && (duel.phase !== 'battle' || duel.turn !== was.turn)) for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1' || !up(x.c) || x.c.name !== 'Arcana Force EX - The Dark Ruler' || x.c.arcana !== 'heads' || userOf(out, x.board) !== was.turnPlayer) continue;
    if ((was.attacks || []).filter((i) => i === x.index).length < 2) continue;
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, defensePosition: true, positionLockUntil: was.turn + 2 });
    say(`${x.c.name} attacked twice, so it was changed to Defense Position until the end of its player's next turn.`);
  }
  // Tails: "If this card is destroyed, destroy all cards on the field" (activation-responses.js AFTER_BATTLE).
  for (const x of BOARDS.flatMap((b) => fieldOf(previous, b))) {
    if (x.row !== 'm1' || x.c.set || x.c.negated || x.c.name !== 'Arcana Force EX - The Dark Ruler' || x.c.arcana !== 'tails') continue;
    const gone = BOARDS.flatMap((b) => ['graveyard', 'banishedZone'].flatMap((p) => out[b][p] || [])).find((c) => c && sameCopy(c, x.c));
    if (!gone || !(gone.destroyedTurn === turn || (gone.killedBy && gone.killedBy.turn === turn))) continue;
    const at = `ruler:${copyKey(x.c)}:${turn}`;
    if ((out.duel.followUps || []).some((f) => f && f.at === at)) continue;
    out = { ...out, duel: { ...out.duel, followUps: [...(out.duel.followUps || []).filter((f) => f && f.turn === turn), { user: userOf(out, x.board), ...uidOf(x.c), id: x.c.uid || x.c.id, name: x.c.name, afterBattle: true, target: '', at, turn }] } };
  }
  // Scrap Goblin: attacked in Defense Position this Battle Phase.
  if (was.phase === 'battle' && (duel.phase !== 'battle' || duel.turn !== was.turn)) {
    for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.c.lostAfterBattle)) { out = toGrave(out, x, { destroyed: true }); say(`${x.c.name} was destroyed at the end of the Battle Phase.`); }
  }
  // Mucus Yolk: the ATK it earned, in its controller's Standby Phase.
  if (duel.phase !== 'draw' && !(was.turn === turn && was.phase !== 'draw')) for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && y.c.yolkDue && duel.turnPlayer === userOf(out, y.board))) {
    const more = 1000 * x.c.yolkDue, g = x.c.gained || {};
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, yolkDue: null, gained: { ...g, atk: (Number(g.atk) || 0) + more, def: Number(g.def) || 0 } });
    say(`Mucus Yolk gains ${more} ATK.`);
  }
  // Destiny HERO - Departed: banished when destroyed by battle, or sent from the hand or Deck.
  for (const b of BOARDS) {
    const old = BOARDS.flatMap((h) => [...(previous[h].graveyard || []), ...(previous[h].banishedZone || [])]);
    const goes = (out[b].graveyard || []).filter((c) => c && c.name === 'Destiny HERO - Departed' && !old.some((o) => o && sameCopy(o, c)) && (!BOARDS.some((h) => fieldOf(previous, h).some((y) => sameCopy(y.c, c))) || (battle && hasIt([battle.attackerUid ?? battle.attackerId, battle.targetUid ?? battle.targetId], c))));
    if (!goes.length) continue;
    out = { ...out, [b]: { ...out[b], graveyard: out[b].graveyard.filter((c) => !goes.includes(c)), banishedZone: [...(out[b].banishedZone || []), ...goes] } };
    say('Destiny HERO - Departed was banished instead of going to the graveyard.');
  }
  // Ancient Forest: every monster that attacked.
  if (was.phase === 'battle' && (duel.phase !== 'battle' || duel.turn !== was.turn) && upNamed(out, 'Ancient Forest').length) for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && y.c.attackedTurn === was.turn)) { out = toGrave(out, x, { destroyed: true }); say(`Ancient Forest destroyed ${x.c.name}: it attacked.`); }
  // Leo, the Keeper of the Sacred Tree: open to the opponent's effects in its controller's Main Phase 2.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && y.c.name === 'Leo, the Keeper of the Sacred Tree')) {
    const open = duel.phase === 'main2' && duel.turnPlayer === userOf(out, x.board);
    if (open !== !!x.c.leoOpen) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, leoOpen: open || null });
  }
  // Magical Hats: the cards from the Deck go at the end of the Battle Phase.
  if (was.phase === 'battle' && (duel.phase !== 'battle' || duel.turn !== was.turn)) {
    const hats = BOARDS.flatMap((b) => fieldOf(out, b)).filter((x) => x.c.magicHat);
    for (const x of hats) out = toGrave(out, x, { destroyed: true });
    if (hats.length) say(`Magical Hats: ${hats.map((x) => x.c.name).join(' and ')} ${hats.length === 1 ? 'was' : 'were'} destroyed.`);
  }
  // A Standby Phase starting: Castle of Dark Illusions and Pumpking count theirs (up to 4), and The
  // Eye of Truth gives its Life Points.
  const castle = upNamed(out, 'Castle of Dark Illusions').length > 0;
  const starts = duel.phase === 'standby' && !(was.phase === 'standby' && was.turn === turn);
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (!up(x.c) || x.row !== 'm1') continue;
    const pumpking = x.c.name === 'Pumpking the King of Ghosts';
    if (!pumpking && !(x.c.name === 'Castle of Dark Illusions' && x.c.flippedTurn != null)) continue;
    const have = Number(x.c.castleStandbys) || 0;
    const n = pumpking && !castle ? 0 : starts && duel.turnPlayer === userOf(out, x.board) ? Math.min(4, have + 1) : have;
    if (n !== have) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, castleStandbys: n });
  }
  if (starts) {
    for (const x of upNamed(out, 'The Eye of Truth')) {
      const them = other(x.board);
      if (duel.turnPlayer !== userOf(out, them) || !(out[them].hand || []).some((c) => c && /Spell/.test(c.type || ''))) continue;
      out = heal(out, them, 1000);
      say(`${x.c.name}: ${userOf(out, them)} has a Spell in their hand and gains 1000 LP.`);
    }
  }
  out = applyWatched(previous, out, { starts, say, battle, writerBoard });
  out = applyShared(previous, out, { starts, say, damage });
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

// Rules of single cards about what just arrived, was equipped, changed sides, or took damage.
function applyWatched(previous, room, { starts, say, battle, writerBoard }) {
  let out = room;
  const { duel } = out, was = previous.duel, turn = duel.turn;
  const all = (r) => BOARDS.flatMap((b) => fieldOf(r, b));
  const equipsOn = (x) => all(out).filter((e) => e.row === 'st' && !e.c.set && e.c.equippedTo && sameCopy(e.c.equippedTo, x.c) && (e.c.equippedTo.board == null || e.c.equippedTo.board === x.board) && (e.c.equippedTo.index == null || e.c.equippedTo.index === x.index));
  const wearer = (e) => e.c.equippedTo && all(out).find((x) => x.row === 'm1' && equipsOn(x).some((y) => y.board === e.board && y.index === e.index));
  // Trifortressops, Summoned by its own effect: 500 DEF less each Standby Phase.
  if (starts) for (const x of all(out)) if (x.row === 'm1' && up(x.c) && x.c.fadesDef) { out = setSlot(out, x.board, 'm1', x.index, { ...x.c, gained: { ...(x.c.gained || {}), atk: Number((x.c.gained || {}).atk) || 0, def: (Number((x.c.gained || {}).def) || 0) - 500 } }); say(`${x.c.name} lost 500 DEF.`); }
  // Evil HERO Malicious Fiend: as the opponent's Battle Phase starts, their monsters turn to face-up
  // Attack Position, and must attack it.
  if (duel.phase === 'battle' && was.phase !== 'battle') for (const fiend of upNamed(out, 'Evil HERO Malicious Fiend')) {
    if (duel.turnPlayer !== userOf(out, other(fiend.board))) continue;
    for (const x of fieldOf(out, other(fiend.board))) if (x.row === 'm1') out = setSlot(out, x.board, 'm1', x.index, { ...x.c, set: false, defensePosition: false, ...(x.c.set ? { flippedTurn: turn } : {}), mustAttackTurn: turn, mustAttackId: copyKey(fiend.c), mustAttackBy: fiend.c.name });
    say(`Evil HERO Malicious Fiend: ${userOf(out, other(fiend.board))}'s monsters turn to Attack Position and must attack it.`);
  }
  // Morale Boost: 1000 LP for each Equip Spell equipped, and 1000 damage for each that leaves the field.
  for (const boost of upNamed(out, 'Morale Boost').filter((x) => upNamed(previous, 'Morale Boost').some((y) => sameCopy(y.c, x.c)))) {
    const worn = (r) => all(r).filter((x) => x.row === 'st' && up(x.c) && x.c.race === 'Equip' && /Spell/.test(x.c.type || '') && x.c.equippedTo);
    for (const x of worn(out)) if (!worn(previous).some((y) => sameCopy(y.c, x.c))) { out = heal(out, x.board, 1000); say(`${boost.c.name}: ${userOf(out, x.board)} equipped ${x.c.name} and gains 1000 LP.`); }
    for (const x of worn(previous)) if (!all(out).some((y) => sameCopy(y.c, x.c))) { out = damage(out, x.board, 1000); say(`${boost.c.name}: ${x.c.name} left the field, and ${userOf(out, x.board)} takes 1000 damage.`); }
  }
  // Core Reinforcement: its monster destroyed during its controller's End Phase deals its ATK in damage.
  if (duel.phase === 'end' && was.phase === 'end') for (const x of upNamed(previous, 'Core Reinforcement')) {
    const to = x.c.equippedTo;
    if (!to || x.c.negated || duel.turnPlayer !== userOf(out, x.board)) continue;
    const m = all(previous).find((y) => y.row === 'm1' && sameCopy(y.c, to));
    if (!m || all(out).some((y) => sameCopy(y.c, to)) || !BOARDS.some((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, to)))) continue;
    out = damage(out, x.board, Math.max(0, Number(m.c.atk) || 0));
    say(`${x.c.name}: ${m.c.name} was destroyed, and ${userOf(out, x.board)} takes ${Math.max(0, Number(m.c.atk) || 0)} damage.`);
  }
  // Pyramid of Light: gone, it takes its two sphinxes with it, banished.
  for (const board of BOARDS) {
    if (!fieldOf(previous, board).some((y) => y.row === 'st' && !y.c.set && y.c.name === 'Pyramid of Light' && !fieldOf(out, board).some((z) => sameCopy(z.c, y.c)))) continue;
    for (const x of fieldOf(out, board)) {
      if (x.row !== 'm1' || x.c.set || !['Andro Sphinx', 'Sphinx Teleia'].includes(x.c.name)) continue;
      const home = ownerBoard(out, x.c, board);
      out = setSlot(out, board, 'm1', x.index, { card: { defenseMode: false, exists: false } });
      out = { ...out, [home]: { ...out[home], banishedZone: [...(out[home].banishedZone || []), { ...off(x.c), destroyedTurn: turn }] } };
      say(`Pyramid of Light left the field: ${x.c.name} was destroyed and banished.`);
    }
  }
  // Miracle Jurassic Egg: 2 counters each time Dinosaur monsters go to its player's graveyard.
  for (const x of upNamed(out, 'Miracle Jurassic Egg')) {
    if (!(out[x.board].graveyard || []).some((c) => c && isMonster(c) && c.race === 'Dinosaur' && !(previous[x.board].graveyard || []).some((y) => y && sameCopy(y, c)))) continue;
    if (!fieldOf(previous, x.board).some((y) => sameCopy(y.c, x.c) && !y.c.set)) continue;
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, counters: (Number(x.c.counters) || 0) + 2 });
    say('Miracle Jurassic Egg got 2 counters.');
  }
  // Miracle Fertilizer: gone once a monster it brought back leaves the field.
  for (const board of BOARDS) for (const x of fieldOf(out, board)) {
    if (x.c.name !== 'Miracle Fertilizer' || x.c.set) continue;
    const grown = (r) => all(r).filter((y) => y.row === 'm1' && y.c.grownBy && y.c.grownBy === copyKey(x.c));
    if (grown(previous).some((y) => !grown(out).some((z) => sameCopy(z.c, y.c)))) { out = toGrave(out, x, { destroyed: true }); say('Miracle Fertilizer was destroyed: a monster it brought back left the field.'); }
  }
  // Mini-Guts: the monster it weakened, destroyed by battle this turn.
  if (battle) for (const y of all(previous)) {
    if (y.row !== 'm1' || y.c.gutsTurn !== turn || !hasIt([battle.attackerUid ?? battle.attackerId, battle.targetUid ?? battle.targetId], y.c)) continue;
    const home = BOARDS.find((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, y.c)));
    if (!home) continue;
    const n = Number(y.c.atk) || 0;
    if (n > 0) { out = damage(out, home, n); say(`Mini-Guts: ${userOf(out, home)} takes ${n} damage.`); }
  }
  // Heroic Retribution Sword: battle damage from the equipped monster's battles hurts the other
  // player too, and the opponent's monster it battled is destroyed (the Sword was still there after
  // damage calculation, even when its monster is destroyed).
  if (battle) for (const e of upNamed(previous, 'Heroic Retribution Sword')) {
    const ids = [battle.attackerUid ?? battle.attackerId, battle.targetUid ?? battle.targetId];
    const host = e.c.equippedTo && all(previous).find((y) => y.row === 'm1' && sameCopy(y.c, e.c.equippedTo));
    if (!host || !hasIt(ids, host.c) || duel.phase !== 'battle') continue;
    const n = lp(previous[e.board]) - lp(out[e.board]);
    if (n > 0) { out = damage(out, other(e.board), n); say(`Heroic Retribution Sword: ${userOf(out, other(e.board))} takes ${n} damage too.`); }
    const foe = fieldOf(out, other(e.board)).find((y) => y.row === 'm1' && !sameCopy(y.c, host.c) && hasIt(ids, y.c));
    if (foe && battle.targetId != null) { out = toGrave(out, foe, { destroyed: true }); say(`Heroic Retribution Sword: ${foe.c.name} was destroyed.`); }
  }
  // Kunoichi, Vengeful Servant: control of a face-up monster changed.
  for (const x of all(out)) {
    if (x.row !== 'm1' || x.c.set || fieldOf(previous, x.board).some((y) => y.row === 'm1' && sameCopy(y.c, x.c)) || !fieldOf(previous, other(x.board)).some((y) => y.row === 'm1' && !y.c.set && sameCopy(y.c, x.c))) continue;
    const hand = (out[x.board].hand || []).filter(Boolean);
    if (x.c.name === 'Kunoichi' && !x.c.negated && hand.length) {
      const gone = hand[Math.floor(Math.random() * hand.length)], home = ownerBoard(out, gone, x.board);
      out = { ...out, [x.board]: { ...out[x.board], hand: hand.filter((c) => c !== gone) } };
      out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), gone] } };
      say(`Kunoichi: ${userOf(out, x.board)} discarded ${gone.name}.`);
    }
    for (const e of all(out)) {
      const n = Math.max(0, Number(x.c.originalAtk ?? x.c.atk) || 0);
      if (e.row !== 'st' || !up(e.c) || e.c.name !== 'Vengeful Servant' || !e.c.equippedTo || !sameCopy(e.c.equippedTo, x.c) || !n) continue;
      out = damage(out, x.board, n);
      say(`Vengeful Servant: ${userOf(out, x.board)} takes ${n} damage.`);
    }
  }
  // Bujin Mikazuchi: a "Bujin" monster went from the hand to the graveyard while it was face-up (card.bujinTurn). The Agent
  // of Wisdom - Mercury: no cards in hand as the opponent's End Phase ended (card.emptyHandTurn).
  for (const x of all(out)) {
    if (x.row !== 'm1' || !['Bujin Mikazuchi', 'The Agent of Wisdom - Mercury'].includes(x.c.name)) continue;
    const was0 = previous[x.board] || {}, stood = fieldOf(previous, x.board).some((y) => y.row === 'm1' && !y.c.set && sameCopy(y.c, x.c));
    if (x.c.name === 'The Agent of Wisdom - Mercury') {
      if (was.turn === turn) continue;
      const ready = stood && !x.c.set && was.turnPlayer && was.turnPlayer !== userOf(out, x.board) && !(was0.hand || []).filter(Boolean).length ? turn : null;
      if (ready !== (x.c.emptyHandTurn || null)) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, emptyHandTurn: ready });
      continue;
    }
    const inPile = (b, pile, c) => ((b && b[pile]) || []).some((y) => y && sameCopy(y, c));
    const bujin = (c) => c && String(c.name).includes('Bujin');
    const now = stood && !x.c.set && !x.c.negated && (out[x.board].graveyard || []).some((c) => bujin(c) && isMonster(c) && inPile(was0, 'hand', c));
    const mark = now ? turn : x.c.bujinTurn === turn ? turn : null;
    if (mark !== (x.c.bujinTurn || null)) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, bujinTurn: mark });
  }
  // Spells and Traps each player activated this turn (Great Shogun Shien).
  for (const board of BOARDS) {
    const n = fieldOf(out, board).filter((x) => x.row === 'st' && !x.c.set && !isMonster(x.c) && !x.c.equipMonster && !x.c.unionEquip && !x.c.crystal).filter((x) => { const c = on(((previous[board] || {}).st || [])[x.index]); return !(c && sameCopy(c, x.c) && !c.set) && countId(fieldOf(previous, board).filter((y) => !y.c.set), x.c.id) < countId(fieldOf(out, board).filter((y) => !y.c.set), x.c.id); }).length;
    if (!n) continue;
    const kept = out.duel.stPlayed && out.duel.stPlayed.turn === turn ? out.duel.stPlayed : { turn };
    out = { ...out, duel: { ...out.duel, stPlayed: { ...kept, [userOf(out, board)]: (kept[userOf(out, board)] || 0) + n } } };
  }
  // Monsters that just arrived face-up, or were turned face-up.
  const fresh = all(out).filter((x) => x.row === 'm1' && !x.c.set && countId(all(previous).filter((y) => y.row === 'm1' && !y.c.set), x.c.id) < countId(all(out).filter((y) => y.row === 'm1' && !y.c.set), x.c.id) && !((c) => c && sameCopy(c, x.c) && !c.set)(on(((previous[x.board] || {}).m1 || [])[x.index])));
  const standing = (name) => upNamed(out, name).filter((x) => upNamed(previous, name).some((y) => sameCopy(y.c, x.c)));
  // Queen of Thorns: 1000 LP for each monster Summoned from the hand, Plants aside.
  for (const q of standing('Queen of Thorns')) for (const x of fresh) if (x.c.race !== 'Plant' && (previous[x.board].hand || []).some((c) => c && sameCopy(c, x.c))) { out = damage(out, x.board, 1000); say(`${q.c.name}: ${userOf(out, x.board)} pays 1000 LP for ${x.c.name}.`); }
  // Guard Penalty: the monster it chose went to Defense Position this turn.
  for (const x of all(out)) {
    if (x.row !== 'm1' || x.c.guardTurn !== turn || !x.c.defensePosition || !all(previous).some((y) => sameCopy(y.c, x.c) && !y.c.defensePosition)) continue;
    const by = BOARDS.find((b) => [...(out[b].graveyard || []), ...(out[b].banishedZone || []), ...fieldOf(out, b).map((y) => y.c)].some((c) => c && copyKey(c) === x.c.guardBy));
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, guardTurn: null, guardBy: null });
    if (by) { out = { ...out, [by]: { ...out[by], returning: [...(out[by].returning || []), { draw: 1 }] } }; say(`Guard Penalty: ${userOf(out, by)} draws 1 card.`); }
  }
  // (One flipped by an attack isn't Summoned: it stays as the battle left it.)
  if (standing('Stumbling').length) for (const x of fresh) if (!x.c.defensePosition && !x.c.isTokenSet) { out = setSlot(out, x.board, 'm1', x.index, { ...on(out[x.board].m1[x.index]), defensePosition: true }); say(`Stumbling changed ${x.c.name} to Defense Position.`); }
  if (upNamed(out, 'Kotodama').length) {
    const arrived = !upNamed(previous, 'Kotodama').length;
    const ups = all(out).filter((x) => x.row === 'm1' && !x.c.set);
    const gone = ups.filter((x) => ups.some((y) => y !== x && y.c.name === x.c.name) && (arrived || fresh.some((f) => f.board === x.board && f.index === x.index)));
    for (const x of gone) out = toGrave(out, x, { destroyed: true });
    if (gone.length) say(`Kotodama destroyed ${gone.map((x) => x.c.name).join(' and ')}.`);
  }
  // Remove Brainwashing: every monster goes back to its owner.
  if (upNamed(out, 'Remove Brainwashing').length) for (const x of all(out)) {
    const home = x.row === 'm1' && !x.c.isToken ? ownerBoard(out, x.c, x.board) : x.board;
    const free = home === x.board ? null : [1, 2, 3, 4, 5].find((i) => vacant(out[home].m1[i]));
    if (free == null) continue;
    const { controlTaken, controlUntil, controlBy, controlWhile, ...rest } = x.c;
    out = setSlot(setSlot(out, x.board, 'm1', x.index, empty()), home, 'm1', free, rest);
    say(`Remove Brainwashing: ${x.c.set ? 'a monster' : x.c.name} went back to ${userOf(out, home)}.`);
  }
  // Magical Arm Shield: the monster goes back when the Battle Phase ends (its owner's graveyard if there's no room).
  if (previous.duel && previous.duel.phase === 'battle' && (duel.phase !== 'battle' || previous.duel.turn !== turn)) for (const x of all(out)) {
    if (x.row !== 'm1' || x.c.controlUntilBattle == null) continue;
    const home = ownerBoard(out, x.c, x.board), free = [1, 2, 3, 4, 5].find((i) => vacant(out[home].m1[i]));
    if (home !== x.board && free == null) { out = toGrave(out, x); continue; }
    const { controlTaken, controlUntil, controlUntilBattle, controlBy, controlWhile, ...rest } = x.c;
    out = home === x.board ? setSlot(out, x.board, 'm1', x.index, rest) : setSlot(setSlot(out, x.board, 'm1', x.index, empty()), home, 'm1', free, rest);
    if (home !== x.board) say(`${x.c.name} went back to ${userOf(out, home)}.`);
  }
  // Prevention Star: which monsters were turned to Defense Position this turn (while someone has the
  // card at hand), and the monster it holds is free once it's gone.
  for (const b of ['hostBoard', 'guestBoard']) {
    if (![...(out[b].hand || []), ...(out[b].st || []).map(on)].some((c) => c && c.name === 'Prevention Star')) continue;
    for (const x of all(out)) {
      if (x.board !== b || x.row !== 'm1' || x.c.set || !x.c.defensePosition || x.c.toDefenseTurn === turn) continue;
      const old = all(previous).find((y) => y.board === b && y.row === 'm1' && sameCopy(y.c, x.c));
      if (old && !old.c.set && !old.c.defensePosition) out = setSlot(out, b, 'm1', x.index, { ...x.c, toDefenseTurn: turn });
    }
  }
  for (const x of all(out)) {
    if (x.row !== 'm1' || x.c.starredBy == null || all(out).some((y) => y.row === 'st' && !y.c.set && isIt(y.c, x.c.starredBy))) continue;
    const { starredBy, ...rest } = x.c;
    out = setSlot(out, x.board, 'm1', x.index, { ...rest, starredWas: starredBy });
  }
  // High Tide on Fire Island: cards just sent to the graveyard to use a monster's effect.
  const paid = out.duel.missedTiming;
  if (paid && !(previous.duel.missedTiming && previous.duel.missedTiming.at === paid.at) && /Monster/.test((paid.source && paid.source.type) || '')) {
    const wants = (b) => [...(out[b].hand || []), ...(out[b].st || []).map(on)].some((c) => c && c.name === 'High Tide on Fire Island');
    for (const b of ['hostBoard', 'guestBoard']) if (wants(b) && (out[b].graveyard || []).some((c) => c && hasIt(paid.uids || [], c))) out = { ...out, [b]: { ...out[b], graveyard: out[b].graveyard.map((c) => (c && hasIt(paid.uids || [], c) ? { ...c, paidFor: turn } : c)) } };
  }
  // Don Thousand's Throne, wherever its player has it: how many times they took battle damage this turn.
  if (battle) for (const b of ['hostBoard', 'guestBoard']) {
    if (!((Number(out[b].lifePoints) || 0) < (Number(previous[b].lifePoints) || 0))) continue;
    const hit = (c) => ({ ...c, hits: { turn, n: (c.hits && c.hits.turn === turn ? c.hits.n : 0) + 1 } }), throne = (c) => c && c.name === "Don Thousand's Throne";
    (out[b].st || []).forEach((slot, i) => { if (throne(on(slot))) out = setSlot(out, b, 'st', i, hit(on(slot))); });
    if ((out[b].hand || []).some(throne)) out = { ...out, [b]: { ...out[b], hand: out[b].hand.map((c) => (throne(c) ? hit(c) : c)) } };
  }
  // Great Dezard: how many monsters it destroyed by battle.
  if (battle && battle.targetId != null) for (const x of upNamed(out, 'Great Dezard')) {
    if (x.row !== 'm1') continue;
    const foe = isIt(x.c, battle.attackerUid || battle.attackerId) ? battle.targetUid || battle.targetId : isIt(x.c, battle.targetUid || battle.targetId) ? battle.attackerUid || battle.attackerId : null;
    if (foe == null || !all(previous).some((y) => y.row === 'm1' && isIt(y.c, foe)) || all(out).some((y) => y.row === 'm1' && isIt(y.c, foe))) continue;
    if (!['hostBoard', 'guestBoard'].some((b) => ['graveyard', 'banishedZone'].some((p) => (out[b][p] || []).some((c) => isIt(c, foe))))) continue;
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, dezardKills: (Number(x.c.dezardKills) || 0) + 1 });
  }
  // Mask of Dispel: 500 damage in its controller's Standby Phase, and gone with the card it chose.
  for (const m of upNamed(out, 'Mask of Dispel')) {
    const chosen = all(out).find((x) => isIt(m.c, x.c.dispelledBy) && !x.c.set);
    if (!chosen && all(previous).some((x) => isIt(m.c, x.c.dispelledBy))) { out = toGrave(out, m, { destroyed: true }); say('Mask of Dispel was destroyed: the card it chose left the field.'); continue; }
    if (chosen && starts && duel.turnPlayer === userOf(out, m.board)) { out = damage(out, chosen.board, 500); say(`Mask of Dispel: ${userOf(out, chosen.board)} takes 500 damage.`); }
  }
  // Dark Snake Syndrome: 200 to both players, doubled in each of its controller's Standby Phases after.
  if (starts) for (const x of upNamed(out, 'Dark Snake Syndrome')) {
    if (duel.turnPlayer !== userOf(out, x.board)) continue;
    const n = 200 * 2 ** (Number(x.c.snakeTurns) || 0);
    out = damage(damage(setSlot(out, x.board, 'st', x.index, { ...x.c, snakeTurns: (Number(x.c.snakeTurns) || 0) + 1 }), 'hostBoard', n), 'guestBoard', n);
    say(`Dark Snake Syndrome: both players take ${n} damage.`);
  }
  // Hino-Kagu-Tsuchi: the hand goes as that player's turn begins, before they draw.
  if (duel.turn !== was.turn) for (const l of (duel.locks || []).filter((x) => x && x.kind === 'discardHand' && x.turn === duel.turn && x.by === duel.turnPlayer)) {
    const b = boardOf(out, l.by), hand = ((b && out[b].hand) || []).filter(Boolean);
    if (!hand.length) continue;
    for (const c of hand) { const home = ownerBoard(out, c, b); out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), off(c)] } }; }
    out = { ...out, [b]: { ...out[b], hand: [] } };
    say(`Hino-Kagu-Tsuchi: ${l.by} discarded their hand.`);
  }
  // Spring of Rebirth: 500 LP each time monsters return from the field to the hand.
  for (const x of standing('Spring of Rebirth')) {
    const back = BOARDS.some((b) => fieldOf(previous, b).some((y) => y.row === 'm1' && countId(fieldOf(out, 'hostBoard').concat(fieldOf(out, 'guestBoard')), y.c.id) < countId(all(previous), y.c.id) && BOARDS.some((h) => (ids(out[h].hand).get(y.c.id) || 0) > (ids(previous[h].hand).get(y.c.id) || 0))));
    if (back) { out = heal(out, x.board, 500); say(`Spring of Rebirth: ${userOf(out, x.board)} gains 500 LP.`); }
  }
  // All-Out Attacks: a monster just Special Summoned goes to Attack Position and must attack.
  if (standing('All-Out Attacks').length) for (const x of fresh) if (x.c.specialSummoned) { out = setSlot(out, x.board, 'm1', x.index, { ...on(out[x.board].m1[x.index]), defensePosition: false, mustAttackTurn: turn, mustAttackBy: 'All-Out Attacks' }); }
  // Trap Reclamation, Spell Reclamation: the card they were chained to, sent to the graveyard, goes to its owner's hand.
  for (const b of BOARDS) for (const x of fieldOf(previous, b)) {
    if (x.row !== 'st' || !x.c.reclaimed || !x.c.exists) continue;
    const home = BOARDS.find((h) => (out[h].graveyard || []).some((c) => c && sameCopy(c, x.c)) && !(previous[h].graveyard || []).some((c) => c && sameCopy(c, x.c)));
    if (!home) continue;
    const back = out[home].graveyard.find((c) => c && sameCopy(c, x.c)), owner = ownerBoard(out, back, home);
    out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((c) => c !== back) } };
    out = { ...out, [owner]: { ...out[owner], hand: [...(out[owner].hand || []), off(back)] } };
    say(`${x.c.name} returned to ${userOf(out, owner)}'s hand (${/Trap/.test(x.c.type || '') ? 'Trap' : 'Spell'} Reclamation).`);
  }
  // Double Tool C&D, in the turn of its player's opponent: the monster that battled the equipped one, after the damage.
  if (battle && battle.targetId != null) for (const x of upNamed(previous, 'Double Tool C&D')) {
    const foeBoard = other(x.board), old = (previous.duel.log || []);
    if (x.c.negated || !x.c.equippedTo || boardOf(out, battle.by) !== foeBoard || duel.turnPlayer !== battle.by) continue;
    if (!isIt({ id: battle.targetId, uid: battle.targetUid }, x.c.equippedTo.uid ?? x.c.equippedTo.id)) continue;
    // Not when the attack was stopped, called off or left to be done by hand.
    if ((duel.log || []).slice(-6).some((l) => l && /stopped the attack|negated the attack|called off the attack|resolve the attack by hand|The attack ended/i.test(l.text || '') && !old.some((o) => o && o.at === l.at && o.text === l.text))) continue;
    const foe = fieldOf(out, foeBoard).find((y) => y.row === 'm1' && isIt(y.c, battle.attackerUid ?? battle.attackerId));
    if (!foe || effectProof(foe.c, { boards: [out[foeBoard], out[x.board]], opponent: true, spellTrap: true })) continue;
    out = toGrave(out, foe, { destroyed: true });
    say(`Double Tool C&D destroyed ${foe.c.name}.`);
  }
  // Savage Colosseum: 300 LP for an attack; those that didn't attack are destroyed in the End Phase.
  if (battle && upNamed(out, 'Savage Colosseum').length) { const b = boardOf(out, battle.by); if (b) { out = heal(out, b, 300); say(`Savage Colosseum: ${battle.by} gains 300 LP.`); } }
  if ((duel.turn === was.turn ? duel.phase === 'end' && was.phase !== 'end' : was.phase !== 'end') && upNamed(out, 'Savage Colosseum').length) {
    const b = boardOf(out, was.turnPlayer);
    for (const x of b ? fieldOf(out, b).filter((y) => y.row === 'm1' && !y.c.set && !y.c.defensePosition && y.c.attackedTurn !== was.turn) : []) { out = toGrave(out, x, { destroyed: true }); say(`Savage Colosseum destroyed ${x.c.name}: it did not attack.`); }
  }
  // "A" Cell Incubator: an A-Counter each time one is removed from a monster that stays.
  for (const inc of standing('"A" Cell Incubator')) {
    const fell = all(out).some((x) => { const c = x.row === 'm1' && on(((previous[x.board] || {}).m1 || [])[x.index]); return c && sameCopy(c, x.c) && c.aCounter && (Number(c.counters) || 0) > (Number(x.c.counters) || 0); });
    if (fell) { const c = on(out[inc.board].st[inc.index]); if (c) { out = setSlot(out, inc.board, 'st', inc.index, { ...c, counters: (Number(c.counters) || 0) + 1 }); say('"A" Cell Incubator got an A-Counter.'); } }
  }
  // Ameba, Griggle: their control just shifted away from their owner.
  for (const x of all(out)) {
    if (x.row !== 'm1' || !up(x.c) || x.c.shifted || !['Ameba', 'Griggle'].includes(x.c.name) || ownerBoard(out, x.c, x.board) === x.board) continue;
    if (!(countId(fieldOf(previous, x.board), x.c.id) < countId(fieldOf(out, x.board), x.c.id) && countId(fieldOf(previous, other(x.board)), x.c.id) > countId(fieldOf(out, other(x.board)), x.c.id))) continue;
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, shifted: true });
    out = x.c.name === 'Ameba' ? damage(out, x.board, 2000) : heal(out, other(x.board), 3000);
    say(x.c.name === 'Ameba' ? `Ameba: ${userOf(out, x.board)} takes 2000 damage.` : `Griggle: ${userOf(out, other(x.board))} gains 3000 LP.`);
  }
  // Life Points lost to battle, or to the other player's effect (not a cost of one's own).
  for (const board of BOARDS) {
    const lost = lp(previous[board]) - lp(room[board]);
    if (lost <= 0 || !(battle || writerBoard === other(board))) continue;
    for (const x of fieldOf(out, board).filter((y) => y.row === 'm1' && up(y.c) && y.c.name === 'Gellenduo')) { out = toGrave(out, x, { destroyed: true }); say(`Gellenduo was destroyed: ${userOf(out, board)} took damage.`); }
    if (!battle) continue;
    const by = boardOf(out, battle.by) === other(board) ? { id: battle.attackerId, index: battle.attackerIndex } : { id: battle.targetId, index: battle.targetIndex };
    const hitter = fieldOf(out, other(board)).find((x) => x.row === 'm1' && sameCopy(x.c, by) && x.index === by.index);
    for (const e of hitter ? equipsOn(hitter).filter((y) => y.c.name === 'Cestus of Dagla' && !y.c.negated) : []) { out = heal(out, e.board, lost); say(`Cestus of Dagla: ${userOf(out, e.board)} gains ${lost} LP.`); }
  }
  // The End Phase just began, or the turn passed without one.
  const ending = duel.turn === was.turn ? duel.phase === 'end' && was.phase !== 'end' : was.phase !== 'end';
  // Cyber Shadow Gardna: "during your opponent's End Phase: Set this card in its Spell & Trap Zone."
  if (ending) for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1' || !up(x.c) || x.c.name !== 'Cyber Shadow Gardna' || !x.c.trapMonster || x.board === boardOf(out, was.turnPlayer)) continue;
    const zone = [1, 2, 3, 4, 5].find((i) => vacant((out[x.board].st || [])[i]));
    if (zone == null) continue;
    const { trapMonster, summonedTurn, specialSummoned, originalAtk, originalDef, defensePosition, ...rest } = x.c;
    out = setSlot(setSlot(out, x.board, 'm1', x.index, { exists: false }), x.board, 'st', zone, { ...rest, ...trapMonster, exists: true, set: true, defensePosition: false, setTurn: turn });
    say(`${userOf(out, x.board)}'s Cyber Shadow Gardna was Set again.`);
  }
  // Clear World.
  const worldAt = (board, attribute) => { const c = clearWorldOn(out[board], out[other(board)], attribute); return c && upNamed(previous, 'Clear World').some((x) => sameCopy(x.c, c)) ? c : null; };
  const owes = (board, c, part) => { out = { ...out, duel: { ...out.duel, followUps: [...(out.duel.followUps || []).filter((x) => x && x.turn === turn), { user: userOf(out, board), ...uidOf(c), id: c.uid || c.id, name: `Clear World: ${part}`, afterBattle: true, target: '', at: `world:${part}:${was.turn}:${userOf(out, board)}`, turn }] } }; };
  if (ending && boardOf(out, was.turnPlayer)) {
    const board = boardOf(out, was.turnPlayer);
    if (worldAt(board, 'FIRE')) { out = damage(out, board, 1000); say(`Clear World: ${was.turnPlayer} takes 1000 damage (FIRE).`); }
    const water = worldAt(board, 'WATER');
    if (water && (out[board].hand || []).length) owes(board, water, 'WATER');
  }
  if (duel.phase === 'standby' && (was.phase !== 'standby' || was.turn !== turn) && boardOf(out, duel.turnPlayer)) {
    const board = boardOf(out, duel.turnPlayer), earth = worldAt(board, 'EARTH');
    if (earth && fieldOf(out, board).some((x) => x.row === 'm1' && !x.c.set && x.c.defensePosition)) owes(board, earth, 'EARTH');
  }
  // Simorgh, Bird of Divinity: the player whose End Phase it is.
  if (ending) for (const x of upNamed(out, 'Simorgh, Bird of Divinity').filter((y) => upNamed(previous, y.c.name).some((z) => sameCopy(z.c, y.c)))) {
    const board = userOf(out, 'hostBoard') === was.turnPlayer ? 'hostBoard' : 'guestBoard';
    const n = 1000 - 500 * fieldOf(out, board).filter((y) => y.row === 'st' && !y.c.equipMonster).length;
    if (n > 0) { out = damage(out, board, n); say(`${x.c.name}: ${was.turnPlayer} takes ${n} damage.`); }
  }
  // Lucky Cloud: 2 or more "Cloudian" monsters with the same name Summoned this turn.
  if (ending) for (const l of (was.locks || []).filter((x) => x && x.kind === 'luckyCloud' && x.turn === was.turn)) {
    const did = was.did && was.did.turn === was.turn && was.did[l.by], normal = was.normalNames && was.normalNames.turn === was.turn && was.normalNames[l.by];
    const names = [...((did && did.specials) || []).map((c) => c && c.name), ...(normal || [])].filter((n) => /Cloudian/.test(n || ''));
    const b = boardOf(out, l.by);
    if (b && names.some((n, i) => names.indexOf(n) !== i)) { out = { ...out, [b]: { ...out[b], returning: [...(out[b].returning || []), { draw: 2 }] } }; say(`Lucky Cloud: ${l.by} draws 2 cards.`); }
  }
  if (ending && upNamed(out, 'Infinite Dismissal').length) {
    for (const x of all(out).filter((y) => y.row === 'm1' && !y.c.set && !isXyz(y.c) && levelOf(y.c) <= 3 && ((y.c.summonedTurn === was.turn && !y.c.specialSummoned) || y.c.flipSummoned === was.turn))) { out = toGrave(out, x, { destroyed: true }); say(`Infinite Dismissal destroyed ${x.c.name}.`); }
  }
  for (const e of all(out).filter((x) => x.row === 'st' && up(x.c) && ['Germ Infection', 'Ekibyo Drakmord', 'Cocoon of Evolution'].includes(x.c.name))) {
    const m = wearer(e);
    if (!m) continue;
    const theirTurn = (player) => player === userOf(out, m.board);
    if (e.c.name === 'Germ Infection' && starts && theirTurn(duel.turnPlayer)) out = setSlot(out, e.board, 'st', e.index, { ...e.c, germTurns: (Number(e.c.germTurns) || 0) + 1 });
    if (e.c.name === 'Cocoon of Evolution' && duel.turn !== was.turn && theirTurn(duel.turnPlayer)) out = setSlot(out, m.board, 'm1', m.index, { ...m.c, cocoonTurns: (Number(m.c.cocoonTurns) || 0) + 1 });
    if (e.c.name === 'Ekibyo Drakmord' && ending && theirTurn(was.turnPlayer)) {
      const n = (Number(e.c.drakTurns) || 0) + 1;
      if (n < 2) { out = setSlot(out, e.board, 'st', e.index, { ...e.c, drakTurns: n }); continue; }
      const home = ownerBoard(out, e.c, e.board);
      const { equippedTo, drakTurns, ...rest } = e.c;
      out = setSlot(toGrave(out, m, { destroyed: true }), e.board, 'st', e.index, empty());
      out = { ...out, [home]: { ...out[home], hand: [...(out[home].hand || []), off(rest)] } };
      say(`Ekibyo Drakmord destroyed ${m.c.name}, and went back to the hand.`);
    }
  }
  for (const x of all(out)) {
    if (x.row !== 'm1') continue;
    if (x.c.cocoonTurns && !equipsOn(x).some((e) => e.c.name === 'Cocoon of Evolution')) { const { cocoonTurns, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); }
    // ZW - Asura Strike: the monster it's equipped to can attack each of the opponent's monsters once.
    if (x.row === 'm1') { const sweeps = equipsOn(x).some((e) => !(e.c || e).negated && ((e.c || e).name === 'ZW - Asura Strike' || (x.c.name === 'Super Vehicroid - Stealth Union' && !x.c.negated && (e.c || e).equipMonster))); if (sweeps !== !!x.c.sweeps) { const { sweeps: _, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, sweeps ? { ...rest, sweeps: true } : rest); continue; } }
    if (x.c.name === 'Armed Samurai - Ben Kei' && equipsOn(x).length !== (Number(x.c.equipCount) || 0)) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, equipCount: equipsOn(x).length });
    // Chain Thrasher: 1 more attack for each "Chain Thrasher" in its controller's graveyard (attacksAllowed).
    // Apocatequil: Level 5 while its controller has a face-up Tuner.
    if (x.c.name === 'Apocatequil' && x.row === 'm1') {
      const five = !x.c.negated && fieldOf(out, x.board).some((y) => y.row === 'm1' && !y.c.set && matchesFilter(y.c, { kind: 'monster', frame: 'tuner' }));
      if (five && x.c.levelNow == null) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, levelNow: 5, levelByTuner: true });
      else if (!five && x.c.levelByTuner) { const { levelNow, levelByTuner, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); }
    }
    if (['Tyrant Dragon', 'Helios Trice Megistus'].includes(x.c.name)) { const n = ((out[x.board === 'hostBoard' ? 'guestBoard' : 'hostBoard'] || {}).m1 || []).some((slot) => { const c = slot && slot.card ? slot.card : slot; return c && c.exists; }) ? 1 : 0; if (n !== (Number(x.c.moreAttacks) || 0)) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, moreAttacks: n }); }
    // Rose Tentacles: counted at the start of its player's Battle Phase, then kept for that turn.
    if (x.c.name === 'Rose Tentacles' && !(out.duel && out.duel.phase === 'battle')) { const n = fieldOf(out, x.board === 'hostBoard' ? 'guestBoard' : 'hostBoard').filter((y) => y.row === 'm1' && !y.c.set && y.c.race === 'Plant').length; if (n !== (Number(x.c.moreAttacks) || 0)) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, moreAttacks: n }); }
    if (x.c.name === 'Chain Thrasher') { const n = (out[x.board].graveyard || []).filter((c) => c && c.name === 'Chain Thrasher').length; if (n !== (Number(x.c.moreAttacks) || 0)) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, moreAttacks: n }); }
    if (x.c.name === 'Silent Magician LV4' && Number(x.c.counters) >= 5 && !x.c.fifthCounter) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, fifthCounter: turn });
  }
  // Graverobber: the Spell taken is used (2000 damage), or goes back at the end of the turn.
  for (const board of BOARDS) {
    for (const c of (previous[board].hand || []).filter((x) => x && x.graverobbed)) {
      if ((ids(out[board].hand).get(c.id) || 0) >= (ids(previous[board].hand).get(c.id) || 0)) continue;
      if (countId(fieldOf(out, board), c.id) > countId(fieldOf(previous, board), c.id)) { out = damage(out, board, 2000); say(`Graverobber: ${userOf(out, board)} used ${c.name} and takes 2000 damage.`); }
    }
    if (duel.turn === was.turn || !(out[board].hand || []).some((c) => c && c.graverobbed)) continue;
    for (const c of out[board].hand.filter((x) => x && x.graverobbed)) {
      const home = ownerBoard(out, c, other(board));
      const { graverobbed, exchanged, ...rest } = c;
      out = { ...out, [board]: { ...out[board], hand: out[board].hand.filter((x) => x !== c) } };
      out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), off(rest)] } };
      say(`Graverobber: ${c.name} went back to ${userOf(out, home)}'s graveyard.`);
    }
  }
  // Spellbreaker of the Ice Barrier: Spells are locked only while it stays face-up.
  if ((out.duel.locks || []).some((l) => l && l.source === 'Spellbreaker of the Ice Barrier') && !upNamed(out, 'Spellbreaker of the Ice Barrier').length) out = { ...out, duel: { ...out.duel, locks: out.duel.locks.filter((l) => !(l && l.source === 'Spellbreaker of the Ice Barrier')) } };
  // Star Seraph Sentry: all its materials were detached to save it, so its player takes half battle damage this turn.
  for (const x of upNamed(out, 'Number 102: Star Seraph Sentry')) {
    const old = upNamed(previous, x.c.name).find((y) => sameCopy(y.c, x.c)), n = ((old && old.c.xyzMaterials) || []).length;
    if (!n || (x.c.xyzMaterials || []).length || !(n > 1 || battle || writerBoard === other(x.board))) continue;
    out = { ...out, duel: { ...out.duel, locks: [...(out.duel.locks || []), { by: userOf(out, other(x.board)), turn, kind: 'halfBattle', source: x.c.name }] } };
    say(`${x.c.name}: ${userOf(out, x.board)} takes half battle damage this turn.`);
  }
  // Alien Hypno: in its player's End Phase, 1 A-Counter comes off each monster it took; with none left, it's destroyed.
  if (duel.phase === 'end' && was.phase !== 'end') for (const h of upNamed(out, 'Alien Hypno')) {
    if (duel.turnPlayer !== userOf(out, h.board)) continue;
    for (const x of fieldOf(out, h.board)) {
      if (x.row !== 'm1' || x.c.controlWhile == null || !isIt(h.c, x.c.controlWhile) || !(Number(x.c.counters) > 0)) continue;
      const left = Number(x.c.counters) - 1;
      out = left ? setSlot(out, x.board, 'm1', x.index, { ...x.c, counters: left }) : toGrave(out, x, { destroyed: true });
      say(left ? `Alien Hypno: 1 A-Counter was removed from ${x.c.name}.` : `${x.c.name} lost its last A-Counter and was destroyed (Alien Hypno).`);
    }
  }
  // Magicalized Duston Mop: the monster wearing it can't be Tributed or used as a material.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1') continue;
    const worn = BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'st' && up(y.c) && y.c.name === 'Magicalized Duston Mop' && y.c.equippedTo && sameCopy(y.c.equippedTo, x.c)));
    if (worn && !x.c.mopped) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, mopped: true });
    if (!worn && x.c.mopped) { const { mopped, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); }
  }
  // Corrupted Keys' Tokens, Impenetrable Formation: destroyed once the monster they follow is gone.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    const from = x.c.keysOf ?? (x.c.name === 'Impenetrable Formation' && up(x.c) ? x.c.wallOf : null);
    if (from == null || BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'm1' && isIt(y.c, from) && (x.c.keysOf == null || up(y.c))))) continue;
    out = toGrave(out, x, { destroyed: true });
    say(`${x.c.name} was destroyed: the monster it followed left the field.`);
  }
  // Option Token: gone once the Victory Viper it came from isn't face-up on the field.
  for (const x of upNamed(out, 'Option Token')) {
    if (x.row !== 'm1' || x.c.optionOf == null || BOARDS.some((b) => fieldOf(out, b).some((y) => up(y.c) && isIt(y.c, x.c.optionOf)))) continue;
    out = toGrave(out, x);
    say('The Option Token left the field: its Victory Viper is gone.');
  }
  // Infernal Incinerator: the rest of the hand is discarded for its Normal Summon or Set.
  for (const board of BOARDS) for (const x of fieldOf(out, board)) {
    if (x.row !== 'm1' || x.c.name !== 'Infernal Incinerator' || x.c.specialSummoned || !((previous[board].hand || []).some((c) => c && sameCopy(c, x.c))) || !(out[board].hand || []).length) continue;
    const n = out[board].hand.length;
    out = { ...out, [board]: { ...out[board], hand: [], graveyard: [...(out[board].graveyard || []), ...out[board].hand] } };
    say(`Infernal Incinerator: ${userOf(out, board)} discarded ${n} card${n > 1 ? 's' : ''}.`);
  }
  // Armor Exe: each Standby Phase, 1 Spell Counter from its player's side, or it's destroyed.
  if (duel.phase === 'standby' && was.phase !== 'standby') for (const a of upNamed(out, 'Armor Exe')) {
    const from = fieldOf(out, a.board).find((x) => up(x.c) && countersOf(x.c, 'Spell') > 0);
    if (from) { out = setSlot(out, from.board, from.row, from.index, { ...from.c, counters: Number(from.c.counters) - 1 }); say(`Armor Exe: 1 Spell Counter was removed from ${from.c.name}.`); }
    else { out = toGrave(out, a, { destroyed: true }); say('Armor Exe was destroyed: its player had no Spell Counter to remove.'); }
  }
  // Gradius' Option: destroyed when the "Gradius" it was Summoned with leaves the field.
  for (const x of upNamed(out, "Gradius' Option")) {
    if (x.row !== 'm1' || x.c.optionOf == null || BOARDS.some((b) => fieldOf(out, b).some((y) => isIt(y.c, x.c.optionOf)))) continue;
    out = toGrave(out, x, { destroyed: true });
    say("Gradius' Option was destroyed: its \"Gradius\" left the field.");
  }
  // Kickfire: once per turn, 1 counter for each FIRE monster of its player destroyed by a card effect.
  for (const x of upNamed(out, 'Kickfire')) {
    if (x.row !== 'st' || x.c.kickTurn === turn || battle) continue;
    const lost = fieldOf(previous, x.board).filter((y) => y.row === 'm1' && up(y.c) && y.c.attribute === 'FIRE' && !fieldOf(out, x.board).some((z) => sameCopy(z.c, y.c))
      && BOARDS.some((b) => ['graveyard', 'banishedZone'].some((p) => (out[b][p] || []).some((g) => g && sameCopy(g, y.c) && g.destroyedTurn === turn)))).length;
    if (lost) { out = setSlot(out, x.board, 'st', x.index, { ...x.c, counters: (Number(x.c.counters) || 0) + lost, kickTurn: turn }); say(`Kickfire: ${lost} counter${lost > 1 ? 's' : ''} placed on it.`); }
  }
  // Magical Thorn, Blessings of the Nile: cards that went from a hand straight to the graveyard.
  for (const board of BOARDS) {
    const held = new Set((previous[board].hand || []).filter(Boolean).map(copyKey)), old = new Set(BOARDS.flatMap((b) => previous[b].graveyard || []).filter(Boolean).map(copyKey));
    const n = BOARDS.flatMap((b) => out[b].graveyard || []).filter((c) => c && held.has(copyKey(c)) && !old.has(copyKey(c))).length;
    if (!n) continue;
    for (const x of upNamed(out, 'Magical Thorn').filter((y) => y.board !== board)) { out = damage(out, board, 500 * n); say(`${x.c.name}: ${userOf(out, board)} takes ${500 * n} damage.`); }
    if (writerBoard === other(board)) for (const x of upNamed(out, 'Blessings of the Nile').filter((y) => y.board === board)) { out = heal(out, board, 1000); say(`${x.c.name}: ${userOf(out, board)} gains 1000 LP.`); }
  }
  // Cyber Esper, Pikeru's Second Sight: the cards their opponent draws, named in the log. Greed: 500 each in the End Phase.
  const drew = newDraw(was, duel), drewBoard = drew && boardOf(out, drew.by);
  // Muko: the cards the effect it answered drew, shown and discarded once that effect is over.
  if ((out.duel.locks || []).some((l) => l && l.kind === 'muko')) {
    const locks = [];
    for (const l of out.duel.locks) {
      if (!l || l.kind !== 'muko') { locks.push(l); continue; }
      const drawn = [...(l.ids || []), ...(drew && drew.how === 'effect' ? drew.uids || drew.ids : [])];
      if (!l.over) { locks.push({ ...l, ids: drawn }); continue; }
      for (const b of BOARDS) {
        const gone = (out[b].hand || []).filter((c) => c && drawn.some((k) => isIt(c, k)));
        if (!gone.length) continue;
        out = { ...out, [b]: { ...out[b], hand: out[b].hand.filter((c) => !gone.includes(c)), graveyard: [...(out[b].graveyard || []), ...gone.map(off)] } };
        say(`Muko: ${userOf(out, b)} discarded the cards drawn (${gone.map((c) => c.name).join(', ')}).`);
      }
    }
    out = { ...out, duel: { ...out.duel, locks } };
  }
  if (drewBoard) {
    const shown = [...upNamed(out, 'Cyber Esper').filter((x) => x.board !== drewBoard && !x.c.defensePosition).map((x) => x.c), ...(out[other(drewBoard)].graveyard || []).filter((c) => c && c.name === "Pikeru's Second Sight" && c.seerTurn != null)][0];
    const cards = (drew.uids || drew.ids).map((k) => (out[drewBoard].hand || []).find((c) => isIt(c, k))).filter(Boolean);
    if (shown && cards.length) say(`${shown.name}: ${drew.by} drew ${cards.map((c) => c.name).join(', ')}.`);
    const greed = drew.how === 'effect' ? upNamed(out, 'Greed').length : 0;
    if (greed) { const had = out.duel.greed && out.duel.greed.turn === turn ? out.duel.greed : { turn }; out = { ...out, duel: { ...out.duel, greed: { ...had, [drew.by]: (had[drew.by] || 0) + greed * drew.ids.length } } }; }
  }
  const owed = out.duel.greed;
  if (owed && (duel.phase === 'end' || turn !== owed.turn)) {
    for (const board of BOARDS) { const n = owed[userOf(out, board)]; if (n) { out = damage(out, board, 500 * n); say(`Greed: ${userOf(out, board)} takes ${500 * n} damage.`); } }
    const { greed, ...rest } = out.duel;
    out = { ...out, duel: rest };
  }
  // Marks on used Spells and Traps that have run out: Timidity (the opponent's next End Phase),
  // Ghostrick Vanish (this turn), Pikeru's Second Sight (the opponent's second End Phase).
  for (const board of BOARDS) {
    const theirEnd = duel.phase === 'end' && duel.turnPlayer !== userOf(out, board);
    const over = (c) => (c.timidTurn != null && (turn > c.timidTurn + 1 || theirEnd) && 'timidTurn') || (c.vanishTurn != null && turn !== c.vanishTurn && 'vanishTurn')
      || (c.seerTurn != null && (turn > c.seerTurn + 3 || (theirEnd && turn >= c.seerTurn + 2)) && 'seerTurn');
    if ((out[board].graveyard || []).some((c) => c && over(c))) out = { ...out, [board]: { ...out[board], graveyard: out[board].graveyard.map((c) => { const k = c && over(c); if (!k) return c; const { [k]: gone, ...rest } = c; return rest; }) } };
  }
  // Call of Darkness: what "Monster Reborn" Summoned goes to the graveyard.
  if (upNamed(out, 'Call of Darkness').length) for (const x of all(out)) if (x.row === 'm1' && x.c.summonedBy && x.c.summonedBy.name === 'Monster Reborn') { out = toGrave(out, x); say(`Call of Darkness: ${x.c.name} was sent to the graveyard.`); }
  // Cloak and Dagger: the declared monster, Summoned or flipped face-up by the opponent, is banished with it.
  for (const x of upNamed(out, 'Cloak and Dagger')) {
    const name = x.c.declared && x.c.declared.name, foe = other(x.board);
    const seen = name ? fieldOf(out, foe).filter((y) => y.row === 'm1' && up(y.c) && y.c.name === name && !fieldOf(previous, foe).some((z) => z.row === 'm1' && up(z.c) && sameCopy(z.c, y.c))) : [];
    if (!seen.length) continue;
    for (const y of [...seen, x]) {
      const home = ownerBoard(out, y.c, y.board), { xyzMaterials = [], equippedTo, controlTaken, controlUntil, controlBy, controlWhile, declared, ...rest } = y.c;
      out = setSlot(out, y.board, y.row, y.index, empty());
      out = { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), ...xyzMaterials.map(off)], banishedZone: [...(out[home].banishedZone || []), ...(y.c.isToken ? [] : [off(rest)])] } };
    }
    say(`Cloak and Dagger: ${name} was banished, and so was Cloak and Dagger.`);
  }
  // Monsters just Summoned face-up: Summon Reactor SK, Secret Sanctuary of the Spellcasters, Dora of Fate.
  for (const board of BOARDS) {
    const foe = other(board);
    const fresh = fieldOf(out, foe).filter((x) => x.row === 'm1' && !x.c.set && x.c.summonedTurn === turn && !all(previous).some((y) => y.row === 'm1' && sameCopy(y.c, x.c)));
    if (fresh.length) {
      for (const x of upNamed(out, 'Summon Reactor SK')) {
        if (x.board !== board || x.c.negated || x.c.reactorTurn === turn || fresh.some((y) => sameCopy(y.c, x.c)) || !upNamed(previous, x.c.name).some((y) => sameCopy(y.c, x.c))) continue;
        out = damage(setSlot(out, board, 'm1', x.index, { ...x.c, reactorTurn: turn }), foe, 800);
        say(`Summon Reactor SK: ${userOf(out, foe)} takes 800 damage.`);
      }
      const spells = (b) => fieldOf(out, b).filter((x) => x.row === 'st' && !x.c.set && /Spell/.test(x.c.type || ''));
      const sanctuary = spells(board).find((x) => x.c.name === 'Secret Sanctuary of the Spellcasters' && !x.c.negated);
      if (sanctuary && spells(board).length > 1 && !spells(foe).length) for (const y of fresh.filter((z) => z.c.race !== 'Spellcaster')) {
        out = setSlot(out, foe, 'm1', y.index, { ...y.c, noAttackTurn: turn, sanctuaryTurn: turn });
        say(`Secret Sanctuary of the Spellcasters: ${y.c.name} can't attack or activate its effects this turn.`);
      }
    }
    const mine = fieldOf(out, board).filter((x) => x.row === 'm1' && !x.c.set && x.c.summonedTurn === turn && !x.c.specialSummoned && !x.c.isToken && !all(previous).some((y) => y.row === 'm1' && sameCopy(y.c, x.c)));
    if (mine.length && duel.turnPlayer === userOf(out, board)) for (const dora of (out[board].graveyard || []).filter((c) => c && c.name === 'Dora of Fate' && c.doraTurn === turn - 1)) {
      if (!mine.some((x) => (Number(x.c.level) || 0) === dora.doraLevel - 1)) continue;
      out = damage(out, foe, 500 * dora.doraLevel);
      out = { ...out, [board]: { ...out[board], graveyard: out[board].graveyard.map((c) => (c && sameCopy(c, dora) ? { ...c, doraTurn: undefined } : c)) } };
      say(`Dora of Fate: ${userOf(out, foe)} takes ${500 * dora.doraLevel} damage.`);
    }
  }
  for (const x of upNamed(out, 'Secret Sanctuary of the Spellcasters')) {
    if (x.c.negated || fieldOf(out, x.board).some((y) => y.row === 'm1' && !y.c.set && y.c.race === 'Spellcaster')) continue;
    out = toGrave(out, x, { destroyed: true });
    say('Secret Sanctuary of the Spellcasters was destroyed: its player controls no Spellcaster.');
  }
  // Destructive Draw: 1 more card for a player starting their turn with no hand; 3000 damage once it leaves.
  if (turn !== was.turn && upNamed(out, 'Destructive Draw').some((x) => !x.c.negated)) {
    const b = boardOf(out, duel.turnPlayer);
    if (b && !(previous[b].hand || []).filter(Boolean).length) { out = { ...out, [b]: { ...out[b], returning: [...(out[b].returning || []), { draw: 1 }] } }; say(`Destructive Draw: ${duel.turnPlayer} draws 1 more card.`); }
  }
  for (const x of upNamed(previous, 'Destructive Draw')) {
    if (x.c.negated || all(out).some((y) => sameCopy(y.c, x.c))) continue;
    out = damage(out, x.board, 3000);
    say(`Destructive Draw left the field: ${userOf(out, x.board)} takes 3000 damage.`);
  }
  // Pole Position, gone: the highest ATK on the field is destroyed.
  for (const x of upNamed(previous, 'Pole Position')) {
    if (x.c.negated || all(out).some((y) => sameCopy(y.c, x.c))) continue;
    const ups = BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && !y.c.set), top = Math.max(...ups.map((y) => Number(y.c.atk) || 0));
    for (const y of ups.filter((z) => (Number(z.c.atk) || 0) === top)) {
      if (shieldFor(y.c, { cause: 'effect', zone: 'monsters', own: out[y.board], other: out[other(y.board)], turn, by: x.c })) continue;
      out = toGrave(out, y, { destroyed: true });
      say(`Pole Position left the field: ${y.c.name} was destroyed.`);
    }
  }
  // Brainwashing Beam: 1 A-Counter goes in each of its player's End Phases; without any, or without the monster, it's destroyed.
  for (const x of upNamed(out, 'Brainwashing Beam')) {
    let held = fieldOf(out, x.board).find((y) => y.row === 'm1' && y.c.controlWhile != null && isIt(x.c, y.c.controlWhile));
    if (!held) { if (x.c.beamHeld) { out = toGrave(out, x, { destroyed: true }); say('Brainwashing Beam was destroyed: its monster is gone.'); } continue; }
    if (!x.c.beamHeld) out = setSlot(out, x.board, x.row, x.index, { ...x.c, beamHeld: true });
    if (duel.phase === 'end' && was.phase !== 'end' && duel.turnPlayer === userOf(out, x.board) && Number(held.c.counters) > 0) {
      held = { ...held, c: { ...held.c, counters: Number(held.c.counters) - 1 } };
      out = setSlot(out, held.board, 'm1', held.index, held.c);
      say(`Brainwashing Beam: 1 A-Counter was removed from ${held.c.name}.`);
    }
    if (Number(held.c.counters) > 0) continue;
    const trap = fieldOf(out, x.board).find((y) => sameCopy(y.c, x.c)), foe = other(x.board), free = [1, 2, 3, 4, 5].find((i) => vacant(out[foe].m1[i]));
    if (trap) out = toGrave(out, trap, { destroyed: true });
    if (free) { const { controlTaken, controlUntil, controlBy, controlWhile, ...rest } = held.c; out = setSlot(setSlot(out, held.board, 'm1', held.index, empty()), foe, 'm1', free, rest); }
    say(`Brainwashing Beam was destroyed: ${held.c.name} has no A-Counters.`);
  }
  // Armor Ninjitsu Art of Freezing, with a "Ninja"; Stand-Off: no change of battle position.
  for (const board of BOARDS) {
    const foe = other(board), cold = upNamed(out, 'Armor Ninjitsu Art of Freezing').some((x) => x.board === foe && !x.c.negated) && fieldOf(out, foe).some((x) => x.row === 'm1' && !x.c.set && String(x.c.name || '').includes('Ninja'));
    for (const x of fieldOf(out, board).filter((y) => y.row === 'm1')) {
      const held = cold || (x.c.standoff && !x.c.defensePosition);
      if (held && x.c.noPositionTurn !== turn) out = setSlot(out, board, 'm1', x.index, { ...x.c, noPositionTurn: turn, frozenBy: true });
      if (!held && x.c.frozenBy) out = setSlot(out, board, 'm1', x.index, { ...x.c, noPositionTurn: null, frozenBy: undefined });
    }
  }
  // Zeta Reticulant, in the graveyard: an "Eva Token" each time monsters the other player controls are banished.
  for (const board of BOARDS) {
    const foe = other(board), n = (out[board].graveyard || []).filter((c) => c && c.name === 'Zeta Reticulant' && (previous[board].graveyard || []).some((p) => p && sameCopy(p, c))).length;
    if (!n || !fieldOf(previous, foe).some((x) => x.row === 'm1' && !x.c.isToken && BOARDS.some((b) => (out[b].banishedZone || []).some((c) => c && sameCopy(c, x.c))))) continue;
    const r = applyStep({ mine: out[board], theirs: out[foe], me: userOf(out, board), opponent: userOf(out, foe), turn, self: null, picks: [], step: { do: 'token', n, side: 'mine', token: TOKEN('Eva Token', 'Fiend', 'DARK', 2, 500, 500), position: null, asMany: true } });
    out = { ...out, [board]: r.mine };
    if (r.moved) say(`Zeta Reticulant: ${userOf(out, board)} got an Eva Token.`);
  }
  // Arcana Force XXI - The World, tails: the top card of the other player's graveyard goes to their hand in their Draw Phase.
  if (duel.phase === 'draw' && (was.phase !== 'draw' || was.turn !== turn)) for (const x of upNamed(out, 'Arcana Force XXI - The World')) {
    const foe = other(x.board), pile = out[foe].graveyard || [], card = pile[pile.length - 1];
    if (x.c.arcana !== 'tails' || duel.turnPlayer !== userOf(out, foe) || !card) continue;
    const extra = /Fusion|Synchro|XYZ/i.test(card.type || '');
    out = { ...out, [foe]: { ...out[foe], graveyard: pile.slice(0, -1), ...(extra ? { returning: [...(out[foe].returning || []), { pile: 'extraDeck', card: off(card) }] } : { hand: [...(out[foe].hand || []), off(card)] }) } };
    say(`Arcana Force XXI - The World: ${card.name} went from the graveyard to ${extra ? 'the Extra Deck' : `${duel.turnPlayer}'s hand`}.`);
  }
  // Sinister Yorishiro: used for this turn.
  for (const x of upNamed(out, 'Sinister Yorishiro')) {
    if (x.c.yoriTurn === turn || !upNamed(previous, x.c.name).some((y) => sameCopy(y.c, x.c))) continue;
    if (fieldOf(out, x.board).some((y) => y.row === 'm1' && !y.c.set && y.c.race === 'Fiend' && Number(y.c.level) >= 5 && y.c.summonedTurn === turn && !y.c.specialSummoned && !(y.c.tributes || []).length && !all(previous).some((z) => sameCopy(z.c, y.c)))) out = setSlot(out, x.board, x.row, x.index, { ...x.c, yoriTurn: turn });
  }
  // Moon Dance Ritual: gone with its monster; attached to it in the End Phase of the turn it was activated.
  for (const x of upNamed(out, 'Moon Dance Ritual').filter((y) => y.c.danceWith)) {
    const m = all(out).find((y) => y.row === 'm1' && isIt(y.c, x.c.danceWith));
    if (!m) { out = toGrave(out, x, { destroyed: true }); say('Moon Dance Ritual was destroyed: its monster left the field.'); continue; }
    if (duel.phase !== 'end' || x.c.danceTurn !== turn) continue;
    out = setSlot(out, x.board, x.row, x.index, empty());
    out = setSlot(out, m.board, 'm1', m.index, { ...m.c, xyzMaterials: [...(m.c.xyzMaterials || []), off(x.c)] });
    say(`Moon Dance Ritual was attached to ${m.c.name}.`);
  }
  if (upNamed(previous, 'Moon Dance Ritual').length && !upNamed(out, 'Moon Dance Ritual').length) for (const x of all(out).filter((y) => y.c.negated === 'Moon Dance Ritual')) {
    const { negated, ...free } = x.c;
    out = setSlot(out, x.board, x.row, x.index, free);
  }
  // Condemned Maiden: once per Duel, a Quick-Play Spell from the hand in the other player's turn.
  for (const b of BOARDS) {
    const me = userOf(out, b);
    if (duel.turnPlayer === me || !upNamed(previous, 'Condemned Maiden').some((x) => x.board === b) || (out.duel.locks || []).some((l) => l && l.kind === 'maidenUsed' && l.by === me)) continue;
    // (It is Set for a moment first, which nothing else does in the other player's turn.)
    const held = (previous[b].hand || []).filter(Boolean).map(copyKey);
    if (fieldOf(out, b).some((x) => x.row === 'st' && x.c.race === 'Quick-Play' && /Spell/.test(x.c.type || '') && hasIt(held, x.c))) out = { ...out, duel: { ...out.duel, locks: [...(out.duel.locks || []), { kind: 'maidenUsed', by: me, turn: 999, source: 'Condemned Maiden' }] } };
  }
  // Gravekeeper's Priestess: "Necrovalley", while no Field Spell is face-up.
  for (const x of all(out).filter((y) => y.c.name === "Gravekeeper's Priestess" || y.c.asValley)) {
    const valley = x.row === 'm1' && x.c.name === "Gravekeeper's Priestess" && !x.c.set && !x.c.negated && !all(out).some((y) => y.row === 'st' && !y.c.set && /Spell/.test(y.c.type || '') && y.c.race === 'Field');
    if (valley !== !!x.c.asValley) out = setSlot(out, x.board, x.row, x.index, { ...x.c, asValley: valley || undefined });
  }
  // Maiden of the Aqua: "Umi", while no Field Spell is face-up.
  for (const x of all(out).filter((y) => y.c.name === 'Maiden of the Aqua' || y.c.asUmi)) {
    const sea = x.row === 'm1' && x.c.name === 'Maiden of the Aqua' && !x.c.set && !x.c.negated && !all(out).some((y) => y.row === 'st' && !y.c.set && /Spell/.test(y.c.type || '') && y.c.race === 'Field');
    if (sea !== !!x.c.asUmi) out = setSlot(out, x.board, x.row, x.index, { ...x.c, asUmi: sea || undefined });
  }
  // The Sarcophagus set: one gone from the field, the others go too.
  const TOMBS = ['The First Sarcophagus', 'The Second Sarcophagus', 'The Third Sarcophagus'];
  for (const board of BOARDS) {
    const tombs = (r) => fieldOf(r, board).filter((x) => !x.c.set && TOMBS.includes(x.c.name));
    if (!tombs(previous).some((x) => !tombs(out).some((y) => sameCopy(y.c, x.c)))) continue;
    for (const x of tombs(out)) { out = toGrave(out, x, {}); say(`${x.c.name} was sent to the graveyard with the other Sarcophagus.`); }
  }
  // Different Dimension Gate, destroyed: what it banished comes back as it was.
  // Ninjitsu Art of Shadow Sealing, however it left: to the same Monster Zone.
  for (const gate of ['Different Dimension Gate', 'Ninjitsu Art of Shadow Sealing'].flatMap((n) => upNamed(previous, n))) {
    const gone = BOARDS.flatMap((b) => out[b].graveyard || []).find((c) => c && sameCopy(c, gate.c));
    if (gate.c.name === 'Ninjitsu Art of Shadow Sealing' ? BOARDS.some((b) => fieldOf(out, b).some((x) => sameCopy(x.c, gate.c))) : !gone || !(gone.destroyedTurn || (gone.left && gone.left.destroyed))) continue;
    for (const b of BOARDS) for (const c of (out[b].banishedZone || []).filter((y) => y && y.gatedBy != null && isIt(gate.c, y.gatedBy))) {
      const { gatedBy, gatedAs, gatedTo, ...rest } = c;
      const home = gatedTo && BOARDS.includes(gatedTo.board) && !(on(out[gatedTo.board].m1[gatedTo.index]) || {}).exists ? gatedTo : null;
      const free = home ? home.index : [1, 2, 3, 4, 5].find((i) => vacant(out[b].m1[i]));
      if (!free) continue;
      out = { ...out, [b]: { ...out[b], banishedZone: out[b].banishedZone.filter((y) => y !== c) } };
      out = setSlot(out, home ? home.board : b, 'm1', free, { ...rest, exists: true, set: gatedAs === 'set', defensePosition: gatedAs !== 'attack', specialSummoned: true, summonedTurn: turn, summonedFrom: 'banished' });
      say(`${gate.c.name}: ${gatedAs === 'set' ? 'a face-down monster' : c.name} came back to the field.`);
    }
  }
  // Natural Disaster: a card destroyed by a "Cloudian" monster's effect.
  for (const x of upNamed(out, 'Natural Disaster')) {
    if (x.c.negated || !upNamed(previous, x.c.name).some((y) => sameCopy(y.c, x.c))) continue;
    const foe = other(x.board), hit = fieldOf(previous, foe).some((y) => BOARDS.some((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, y.c) && c.destroyedTurn === turn && c.sentBy && c.sentBy.turn === turn && /Monster/.test(c.sentBy.type || '') && String(c.sentBy.name).includes('Cloudian'))));
    if (hit) { out = damage(out, foe, 500); say(`Natural Disaster: ${userOf(out, foe)} takes 500 damage.`); }
  }
  // Samsara: monsters Tributed for a Ritual Summon go back to the Deck.
  if (upNamed(out, 'Samsara').some((x) => !x.c.negated)) for (const x of all(out).filter((y) => y.row === 'm1' && (y.c.ritualTributes || []).length && !all(previous).some((z) => z.row === 'm1' && sameCopy(z.c, y.c)))) {
    for (const b of BOARDS) {
      const back = (out[b].graveyard || []).filter((c) => c && isMonster(c) && x.c.ritualTributes.some((k) => isIt(c, k)) && !(previous[b].graveyard || []).some((p) => p && sameCopy(p, c)));
      if (!back.length) continue;
      out = { ...out, [b]: { ...out[b], graveyard: out[b].graveyard.filter((c) => !back.includes(c)), returning: [...(out[b].returning || []), ...back.map((c) => ({ pile: /Fusion|Synchro|XYZ/i.test(c.type || '') ? 'extraDeck' : 'mainDeck', card: off(c) }))] } };
      say(`Samsara: ${back.map((c) => c.name).join(', ')} went back to the Deck.`);
    }
  }
  // Narrow Pass counts each player's Normal Summons while it's face-up.
  for (const p of upNamed(out, 'Narrow Pass')) {
    const before = upNamed(previous, p.c.name).some((y) => sameCopy(y.c, p.c)), n = { ...(p.c.passCount || {}) };
    if (before) for (const b of BOARDS) n[b] = (n[b] || 0) + fieldOf(out, b).filter((x) => x.row === 'm1' && !x.c.set && !x.c.specialSummoned && !x.c.isToken && x.c.summonedTurn === turn && !all(previous).some((y) => sameCopy(y.c, x.c))).length;
    if (JSON.stringify(n) !== JSON.stringify(p.c.passCount || {})) out = setSlot(out, p.board, p.row, p.index, { ...p.c, passCount: n });
  }
  // Spiders' Lair: at the end of the Battle Phase, what battled is turned to Defense Position and held there while it's up.
  const lairs = upNamed(out, "Spiders' Lair");
  for (const x of all(out)) {
    if (x.row !== 'm1' || !(x.c.lairFoe || x.c.lair)) continue;
    if (!lairs.some((y) => y.board === (x.c.lairFoe ? other(x.board) : x.board))) { const { lairFoe, lair, noPosition, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, lairFoe === 'held' ? rest : { ...rest, ...(noPosition ? { noPosition } : {}) }); continue; }
    if (x.c.lairFoe !== 'battled' || (duel.phase === 'battle' && turn === was.turn)) continue;
    out = setSlot(out, x.board, 'm1', x.index, { ...x.c, defensePosition: true, noPosition: true, lairFoe: 'held' });
    say(`Spiders' Lair: ${x.c.name} was changed to Defense Position.`);
  }
  // Planet Pollutant Virus: an A-Counter on each monster the opponent Summons, until the end of their 3rd turn.
  for (const board of BOARDS) {
    const theirTurn = duel.turnPlayer === userOf(out, other(board));
    const live = (c) => { const d = turn - c.virusTurn; return d <= ((d % 2 !== 0) === theirTurn ? 5 : 6); };
    const n = (out[board].graveyard || []).filter((c) => c && c.name === 'Planet Pollutant Virus' && c.virusTurn != null && live(c)).length;
    if (n) for (const x of fieldOf(out, other(board))) {
      if (x.row !== 'm1' || !up(x.c) || x.c.summonedTurn !== turn || fieldOf(previous, other(board)).some((y) => y.row === 'm1' && sameCopy(y.c, x.c))) continue;
      out = setSlot(out, x.board, 'm1', x.index, withCounters(x.c, (Number(x.c.counters) || 0) + n, 'A'));
      say(`Planet Pollutant Virus: ${x.c.name} got an A-Counter.`);
    }
  }
  // Galaxy Zero gone: the ATK of the monster it was equipped to becomes 0.
  for (const x of upNamed(previous, 'Galaxy Zero')) {
    if (!x.c.equippedTo || all(out).some((y) => sameCopy(y.c, x.c))) continue;
    const y = all(out).find((z) => z.row === 'm1' && sameCopy(z.c, x.c.equippedTo));
    if (!y) continue;
    const r = applyStep({ mine: out[y.board], theirs: out[other(y.board)], step: { do: 'stats', self: true, atk: 0, def: 0, until: null, set: { atk: 0 } }, picks: [], me: userOf(out, y.board), opponent: userOf(out, other(y.board)), turn, self: { side: 'mine', zone: 'monsters', index: y.index, id: y.c.id, ...uidOf(y.c), card: y.c } });
    out = { ...out, [y.board]: r.mine };
    say(`Galaxy Zero left the field: ${y.c.name}'s ATK becomes 0.`);
  }
  // Fire Formation - Tenken: only during that Main Phase 1.
  if (duel.phase !== 'main1' || turn !== was.turn) for (const x of all(out)) if (x.row === 'm1' && x.c.tenken) { const { tenken, unaffectedTurn, negated, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); }
  // Bujin Arasuda: a "Bujin" card added from the Deck, not drawn, while it's face-up.
  for (const x of upNamed(out, 'Bujin Arasuda')) {
    if (x.row !== 'm1' || x.c.arasudaTurn === turn || !fieldOf(previous, x.board).some((y) => up(y.c) && sameCopy(y.c, x.c))) continue;
    if ((out[x.board].hand || []).some((c) => c && String(c.name).includes('Bujin') && c.addedFrom && c.addedFrom.zone === 'deck' && c.addedFrom.turn === turn && !hasIt((previous[x.board].hand || []).filter(Boolean).map(copyKey), c))) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, arasudaTurn: turn });
  }
  // Pumprincess: destroyed in a Monster Zone, it stays as a Continuous Spell. Tiki Soul: another Trap
  // monster the opponent destroyed is Set again.
  for (const x of all(previous)) {
    if (x.row !== 'm1' || !up(x.c) || !(x.c.name === 'Pumprincess the Princess of Ghosts' ? !x.c.negated : x.c.trapMonster)) continue;
    const tiki = !!x.c.trapMonster, home = BOARDS.find((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, x.c)));
    if (!home || (tiki && home !== x.board)) continue;
    const c = out[home].graveyard.find((y) => y && sameCopy(y, x.c)), hit = battle && [battle.attackerUid ?? battle.attackerId, battle.targetUid ?? battle.targetId].some((k) => k != null && isIt(x.c, k));
    if (!hit && !(c.destroyedTurn === turn && (!tiki || writerBoard === other(x.board)))) continue;
    if (tiki && !fieldOf(previous, x.board).some((y) => y.row === 'm1' && y.c.name === 'Tiki Soul' && y.c.trapMonster && up(y.c) && !sameCopy(y.c, x.c))) continue;
    const free = [1, 2, 3, 4, 5].find((i) => vacant((out[home].st || [])[i]));
    if (free == null) continue;
    const { destroyedTurn, left, ...rest } = c;
    out = { ...out, [home]: { ...out[home], graveyard: out[home].graveyard.filter((y) => y !== c) } };
    out = setSlot(out, home, 'st', free, { ...rest, exists: true, set: tiki, defensePosition: false, counters: 0, ...(tiki ? { setTurn: turn } : { crystal: true }) });
    say(tiki ? `Tiki Soul: ${c.name} was Set instead of going to the graveyard.` : `${c.name} was placed in the Spell & Trap Zone.`);
  }
  // Widespread Dud: tied to the 2 monsters it chose (card.dudBy).
  for (const x of upNamed(previous, 'Widespread Dud')) {
    const chosen = (r) => all(r).filter((y) => y.row === 'm1' && y.c.dudBy != null && isIt(x.c, y.c.dudBy)), here = () => fieldOf(out, x.board).find((y) => y.row === 'st' && sameCopy(y.c, x.c));
    if (here() && chosen(out).length < chosen(previous).length) { out = toGrave(out, here(), { destroyed: true }); say('Widespread Dud was destroyed: a monster it chose left the field.'); }
    if (!here() && BOARDS.some((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, x.c) && c.destroyedTurn === turn))) for (const y of chosen(out)) { out = toGrave(out, y, { destroyed: true }); say(`Widespread Dud: ${y.c.name} was destroyed.`); }
  }
  // Mine Mole: taken off the field by the opponent's card effect, it's banished instead.
  if (!battle) for (const x of upNamed(previous, 'Mine Mole')) {
    if (x.row !== 'm1' || writerBoard !== other(x.board)) continue;
    for (const b of BOARDS) for (const pile of ['graveyard', 'hand']) {
      const at = (out[b][pile] || []).findIndex((c) => c && sameCopy(c, x.c));
      if (at < 0) continue;
      const moved = out[b][pile][at];
      out = { ...out, [b]: { ...out[b], [pile]: out[b][pile].filter((_, i) => i !== at), banishedZone: [...(out[b].banishedZone || []), moved] } };
      say('Mine Mole was banished.');
    }
  }
  return out;
}

// Cards that go with another one, and what a Standby Phase does by itself.
function applyShared(previous, room, { starts, say }) {
  let out = room;
  const { turn, turnPlayer } = out.duel;
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (!up(x.c)) continue;
    const text = String(x.c.desc || '');
    // Tornado Wall: gone when "Umi" is.
    const goes = text.match(GOES_WITH);
    if (goes && anyUp(previous, goes[1]) && !anyUp(out, goes[1])) { out = toGrave(out, x, { destroyed: true }); say(`${x.c.name} was destroyed: "${goes[1]}" left the field.`); continue; }
    // The Earthbound Immortals and Malefics without a Field Spell, Zeradias without its card, Hidden Temples.
    // (Earthbound Linewalker: "Earthbound Immortal" monsters aren't destroyed by their own effects.)
    const why = NEEDS_FIELD_SPELL.test(text) && !(String(x.c.name).includes('Earthbound Immortal') && upNamed(out, 'Earthbound Linewalker').length) && !BOARDS.some((b) => fieldOf(out, b).some((y) => !y.c.set && /Spell/.test(y.c.type || '') && y.c.race === 'Field')) ? 'there is no Field Spell on the field'
      : text.match(NEEDS_FACE_UP) && !anyUp(out, text.match(NEEDS_FACE_UP)[1]) ? `there is no face-up "${text.match(NEEDS_FACE_UP)[1]}"`
      : text.match(NEEDS_CONTROL) && !fieldOf(out, x.board).some((y) => !y.c.set && matchesFilter(y.c, { names: [text.match(NEEDS_CONTROL)[1]] })) ? `its controller doesn't control "${text.match(NEEDS_CONTROL)[1]}"`
      : text.match(NEEDS_IN_GRAVE) && !(out[x.board].graveyard || []).some((c) => c && matchesFilter({ ...c, inGrave: true }, { kind: 'monster', race: text.match(NEEDS_IN_GRAVE)[1] })) ? `there is no ${text.match(NEEDS_IN_GRAVE)[1]} monster in its controller's graveyard`
      : text.match(NEEDS_ANOTHER) && !BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'm1' && !y.c.set && !(y.board === x.board && y.index === x.index) && matchesFilter(y.c, { named: text.match(NEEDS_ANOTHER)[1] }))) ? `there is no other "${text.match(NEEDS_ANOTHER)[1]}" monster`
      : text.match(NEEDS_SMALL_HAND) && (out[x.board].hand || []).filter(Boolean).length >= Number(text.match(NEEDS_SMALL_HAND)[1]) ? `its controller has ${text.match(NEEDS_SMALL_HAND)[1]} or more cards in their hand`
      : text.match(NEEDS_ARCHETYPE) && !fieldOf(out, x.board).some((y) => !y.c.set && !sameCopy(y.c, x.c) && matchesFilter(y.c, { kind: 'card', named: text.match(NEEDS_ARCHETYPE)[1] })) ? `its controller has no "${text.match(NEEDS_ARCHETYPE)[1]}" card`
      : GONE_WITH_OTHERS.test(text) && BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'm1' && !y.c.set && !(y.board === x.board && y.index === x.index))) ? 'there is another face-up monster on the field'
      : GONE_WITH_LIGHT.test(text) && BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'm1' && !y.c.set && y.c.attribute === 'LIGHT')) ? 'a face-up LIGHT monster is on the field'
      : GONE_WITH_MORE.test(text) && fieldOf(out, x.board).filter((y) => y.row === 'm1').length > fieldOf(out, other(x.board)).filter((y) => y.row === 'm1').length ? 'its controller has more monsters'
      : NEEDS_ALONE.test(text) && fieldOf(out, x.board).some((y) => y.row === 'st' && y.index !== x.index && !y.c.equipMonster) ? 'its controller has another Spell or Trap Card'
      : text.match(NEEDS_ON_FIELD) && !anyUp(out, text.match(NEEDS_ON_FIELD)[1].slice(1, -1)) ? `${text.match(NEEDS_ON_FIELD)[1]} is not on the field`
        : text.match(NEEDS_EITHER) && !(anyUp(out, text.match(NEEDS_EITHER)[2]) && BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'm1' && !y.c.set && String(y.c.name).includes(text.match(NEEDS_EITHER)[1])))) ? 'it needs both cards on the field' : null;
    if ((why || (x.c.name === 'Exodia Necross' && PIECES.some((n) => !(out[x.board].graveyard || []).some((c) => c && c.name === n))))) { out = toGrave(out, x, { destroyed: true }); say(`${x.c.name} was destroyed: ${why || 'the 5 Exodia cards are not all in the graveyard'}.`); continue; }
    // Thunder Nyan Nyan: destroyed beside a monster of another Attribute.
    const non = x.row === 'm1' && text.match(NON_ATTRIBUTE);
    if (non && fieldOf(out, x.board).some((y) => y.row === 'm1' && !y.c.set && y.c.attribute !== non[1])) { out = toGrave(out, x, { destroyed: true }); say(`${x.c.name} was destroyed: there is a non-${non[1]} monster on its side.`); continue; }
  }
  // Psychic Tuning: sent to the graveyard from the field, its player takes the Summoned monster's Level x 400.
  for (const x of upNamed(previous, 'Psychic Tuning')) {
    const at = BOARDS.find((b) => (out[b].graveyard || []).some((c) => c && sameCopy(c, x.c))), tie = x.c.equippedTo;
    if (!at || !tie || (previous[at].graveyard || []).some((c) => c && sameCopy(c, x.c))) continue;
    const c = [previous, out].flatMap((r) => BOARDS.flatMap((b) => [...fieldOf(r, b).map((y) => y.c), ...(r[b].graveyard || []), ...(r[b].banishedZone || []), ...(r[b].hand || [])])).find((y) => y && isIt(y, tie.uid ?? tie.id));
    const n = (Number(c && c.level) || 0) * 400;
    if (n) { out = damage(out, x.board, n); say(`Psychic Tuning: ${userOf(out, x.board)} takes ${n} damage.`); }
  }
  // Relay Soul: when the monster it Summoned leaves the field, the other player wins (topWinners).
  for (const b of BOARDS) for (const x of fieldOf(previous, b).filter((y) => y.row === 'm1' && y.c.relaySoul)) {
    if (BOARDS.some((h) => fieldOf(out, h).some((y) => y.row === 'm1' && sameCopy(y.c, x.c)))) continue;
    const loser = userOf(out, x.c.controlTaken ? other(b) : b);
    out = { ...out, duel: { ...out.duel, locks: [...(out.duel.locks || []), { by: loser, turn, kind: 'relayLost', source: 'Relay Soul' }] } };
    say(`Relay Soul: ${x.c.name} left the field, so ${loser} loses the Duel.`);
  }
  // Interplanetary Invader "A": at the end of the Battle Phase it takes the monsters that attacked it.
  if (previous.duel && previous.duel.phase === 'battle' && (out.duel.phase !== 'battle' || out.duel.turn !== previous.duel.turn)) for (const x of BOARDS.flatMap((b) => fieldOf(out, b)).filter((y) => y.row === 'm1' && y.c.invadedBy != null)) {
    const { invadedBy, ...rest } = x.c, home = other(x.board);
    out = setSlot(out, x.board, 'm1', x.index, rest);
    const by = fieldOf(out, home).find((y) => y.row === 'm1' && up(y.c) && !y.c.negated && isIt(y.c, invadedBy));
    if (!by) continue;
    const r = applyStep({ mine: out[home], theirs: out[x.board], me: userOf(out, home), opponent: userOf(out, x.board), turn, self: { card: by.c, id: by.c.id, uid: by.c.uid, side: 'mine', zone: 'monsters', index: by.index }, picks: [{ side: 'theirs', zone: 'monsters', index: x.index, card: rest }],
      step: { do: 'move', to: 'field', control: true, position: 'keep', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, all: false, upTo: false } } });
    if (!r.moved) continue;
    out = { ...out, [home]: r.mine, [x.board]: r.theirs };
    say(`Interplanetary Invader "A": ${userOf(out, home)} took control of ${rest.name}.`);
  }
  // Judgment of the Desert: monsters flipped face-up while it's active keep their battle position. Spider Web's
  // hold ends with the web too.
  const desert = upNamed(out, 'Judgment of the Desert').some((x) => !x.c.negated) && upNamed(previous, 'Judgment of the Desert').length > 0, web = upNamed(out, 'Spider Web').length > 0;
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1') continue;
    if (x.c.webTurn != null && (!web || turn > x.c.webTurn)) { const { webTurn, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); continue; }
    if (x.c.noPosition === 'desert' && (!desert || x.c.set)) { const { noPosition, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); continue; }
    if (desert && !x.c.set && !x.c.noPosition && BOARDS.some((b) => fieldOf(previous, b).some((y) => y.row === 'm1' && y.c.set && sameCopy(y.c, x.c)))) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, noPosition: 'desert' });
  }
  // Dragunity Partisan: the monster wearing it is a Tuner, for as long as it does.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1' || x.c.set) continue;
    const worn = BOARDS.some((b) => fieldOf(out, b).some((y) => y.row === 'st' && !y.c.set && !y.c.negated && y.c.name === 'Dragunity Partisan' && y.c.equippedTo && sameCopy(y.c.equippedTo, x.c)));
    if (worn && !x.c.tunerNow) out = setSlot(out, x.board, 'm1', x.index, { ...x.c, tunerNow: 'Dragunity Partisan' });
    if (!worn && x.c.tunerNow === 'Dragunity Partisan') { const { tunerNow, ...rest } = x.c; out = setSlot(out, x.board, 'm1', x.index, rest); }
  }
  // Clone Token: destroyed once the monster it copies was destroyed and sent to the graveyard.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.row !== 'm1' || !x.c.isToken || x.c.bornFrom == null) continue;
    const pa = previous.duel.pendingAttack;
    const dead = BOARDS.flatMap((b) => out[b].graveyard || []).find((c) => c && isIt(c, x.c.bornFrom));
    if (!dead || !(dead.destroyedTurn === turn || (dead.killedBy && dead.killedBy.turn === turn) || (pa && [pa.attackerUid, pa.targetUid, pa.attackerId, pa.targetId].some((k) => k != null && isIt(dead, k))))) continue;
    out = toGrave(out, x, { destroyed: true });
    say(`${x.c.name} was destroyed: ${dead.name} was destroyed.`);
  }
  // Blazing Hiita and the like: "removed from your side of the field", so also when the other player takes it.
  const CHARMERS = new Set(['Blazing Hiita', 'Raging Eria', 'Storming Wynn', 'Avalanching Aussa']);
  // Brought back by a card that has left the field since (Gladiator Beast Darius: into the Deck; Kinka-byo: banished).
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    // Set before this too: versions of the app up to January 2027 didn't turn a Trap up when it answered a Summon.
    const stillSet = (y) => y.c.set && BOARDS.some((b) => fieldOf(previous, b).some((z) => z.c.set && sameCopy(z.c, y.c)));
    if (!x.c.tiedTo || BOARDS.some((b) => fieldOf(out, b).some((y) => sameCopy(y.c, x.c.tiedTo) && (!y.c.set || stillSet(y)) && !(CHARMERS.has(y.c.name) && b !== ownerBoard(out, x.c, x.board))))) continue;
    const home = ownerBoard(out, x.c, x.board);
    const { tiedTo, xyzMaterials, equippedTo, ...rest } = x.c;
    out = setSlot(out, x.board, x.row, x.index, empty());
    if (tiedTo.to === 'destroy') { out = x.c.isToken ? out : { ...out, [home]: { ...out[home], graveyard: [...(out[home].graveyard || []), ...(xyzMaterials || []).map(off), { ...off(rest), destroyedTurn: turn }] } }; say(`${x.c.name} was destroyed: the card that Summoned it left the field.`); continue; }
    if (tiedTo.to === 'hand') { if (!x.c.isToken) out = { ...out, [home]: { ...out[home], hand: [...(out[home].hand || []), off(rest)] } }; say(`${x.c.name} returned to the hand: the card that Summoned it left the field.`); continue; }
    if (tiedTo.to === 'deck') out = { ...out, [home]: { ...out[home], returning: [...(out[home].returning || []), { pile: 'mainDeck', card: off(rest) }] } };
    else out = { ...out, [home]: { ...out[home], banishedZone: [...(out[home].banishedZone || []), off(rest)] } };
    say(`${x.c.name} was ${tiedTo.to === 'deck' ? 'shuffled into the Deck' : 'banished'}: the card that brought it back left the field.`);
  }
  // Venom Swamp: a monster its Venom Counters brought to 0 ATK.
  if (upNamed(out, 'Venom Swamp').some((x) => !x.c.negated)) {
    for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
      if (x.row !== 'm1' || x.c.set || !(Number(x.c.atk) > 0) || !countersOf(x.c, 'Venom')) continue;
      const now = currentStats(out, x.board, x.index);
      if (now && now.atk === 0) { out = toGrave(out, x, { destroyed: true }); say(`${x.c.name} was destroyed: Venom Swamp brought its ATK to 0.`); }
    }
  }
  // Portable Battery Pack: gone once neither monster it brought back is left.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.c.name !== 'Portable Battery Pack' || x.c.set) continue;
    const held = (r) => BOARDS.some((b) => fieldOf(r, b).some((y) => y.c.tiedTo && sameCopy(y.c.tiedTo, x.c)));
    if (held(previous) && !held(out)) { out = toGrave(out, x, { destroyed: true }); say('Portable Battery Pack was destroyed: both of its monsters left the field.'); }
  }
  // Tuner's Scheme: "Destroy this card when that monster is removed from the field".
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (x.c.name !== "Tuner's Scheme" || x.c.set) continue;
    const took = (r) => BOARDS.some((b) => fieldOf(r, b).some((y) => y.c.controlWhile != null && isIt(x.c, y.c.controlWhile)));
    if (took(previous) && !took(out)) { out = toGrave(out, x, { destroyed: true }); say("Tuner's Scheme was destroyed: its monster left the field."); }
  }
  // Number 106: once it's gone, the monster it held is free.
  for (const x of BOARDS.flatMap((b) => fieldOf(out, b))) {
    if (!x.c.heldBy || BOARDS.some((b) => fieldOf(out, b).some((y) => sameCopy(y.c, x.c.heldBy) && up(y.c)))) continue;
    const { heldBy, negated, ...rest } = x.c;
    out = setSlot(out, x.board, x.row, x.index, negated === true ? rest : { ...rest, negated });
  }
  // A monster that took another's name and effects has its own again in the End Phase, or once it's off the field.
  const ending = out.duel.phase === 'end' || previous.duel.turn !== turn;
  for (const b of BOARDS) for (const pile of ['m1', 'hand', 'graveyard', 'banishedZone']) {
    const list = out[b][pile];
    if (!Array.isArray(list) || !list.some((z) => { const c = cardIn(z); return c && c.copied && (pile !== 'm1' || (ending && !c.copied.stays) || !c.exists); })) continue;
    out = { ...out, [b]: { ...out[b], [pile]: list.map((z) => { const c = cardIn(z); if (!c || !c.copied || (pile === 'm1' && (!ending || c.copied.stays) && c.exists)) return z; const { copied, originalAtk, ...rest } = c; if (copied.stats) delete rest.banishWhenLeaves; return { ...rest, ...(copied.stats || {}), name: copied.name, desc: copied.desc }; }) } };
  }
  // Appointer of the Red Lotus: back to the hand in that End Phase.
  if (out.duel.phase === 'end' && !(previous.duel.phase === 'end' && previous.duel.turn === turn)) {
    for (const b of BOARDS) {
      const back = (out[b].banishedZone || []).filter((c) => c && c.backTurn === turn);
      if (!back.length) continue;
      out = { ...out, [b]: { ...out[b], banishedZone: out[b].banishedZone.filter((c) => !back.includes(c)), hand: [...(out[b].hand || []), ...back.map(({ backTurn, ...c }) => c)] } };
      say(`${back.map((c) => c.name).join(', ')} returned to ${userOf(out, b)}'s hand.`);
    }
  }
  if (!starts) return out;
  const own = boardOf(out, turnPlayer);
  if (!own) return out;
  for (const { c } of upNamed(out, 'Burning Land')) { out = damage(out, own, 500); say(`${c.name}: ${turnPlayer} takes 500 damage.`); }
  const alone = fieldOf(out, own).filter((x) => x.row === 'm1');
  if (alone.length === 1 && up(alone[0].c) && alone[0].c.name === 'Dark Zebra' && !alone[0].c.defensePosition) {
    out = setSlot(out, own, 'm1', alone[0].index, { ...alone[0].c, defensePosition: true, noPositionTurn: turn });
    say('Dark Zebra, the only monster there, changed to Defense Position.');
  }
  // Dogma: Special Summoned by its own effect last turn.
  for (const x of fieldOf(out, other(own))) {
    if (x.row !== 'm1' || !up(x.c) || x.c.name !== 'Destiny HERO - Dogma' || x.c.byOwnEffect !== turn - 1) continue;
    out = { ...out, [own]: { ...out[own], lifePoints: Math.ceil(lp(out[own]) / 2) } };
    say(`Destiny HERO - Dogma halved ${turnPlayer}'s Life Points.`);
  }
  return out;
}

// At the End Phase (src/rules.js duel.atEnd): { room, line } for an entry of these kinds, or null.
//   normalSummonOr  Where Arf Thou?: damage unless a monster with that name was Normal Summoned
//   drawDragons     Super Rejuvenation
export function topAtEnd(room, x) {
  const board = boardOf(room, x.user);
  if (!board) return null;
  if (x.kind === 'normalSummonOr') {
    const did = ((room.duel && room.duel.normalNames) || {});
    if (did.turn === x.turn && (did[x.user] || []).slice(x.from || 0).includes(x.name)) return { room, line: null };
    return { room: damage(room, board, x.amount), line: `${x.source}: ${x.user} didn't Normal Summon ${x.name}, and takes ${x.amount} damage.` };
  }
  if (x.kind === 'drawDragons') {
    const gone = (room.duel && room.duel.dragonsGone) || {};
    const n = gone.turn === x.turn ? gone[x.user] || 0 : 0;
    if (!n) return { room, line: `${x.source}: no Dragon monsters were discarded or Tributed this turn.` };
    return { room: { ...room, [board]: { ...room[board], returning: [...(room[board].returning || []), { draw: n }] } }, line: `${x.source}: ${x.user} draws ${n} card${n === 1 ? '' : 's'}.` };
  }
  return null;
}
export { matchesFilter };
