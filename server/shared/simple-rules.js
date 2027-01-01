// Short rules that hold while a card is face-up, each written on a handful of cards: who may attack
// what, who may attack directly or twice, what a battle does to the attacker, and what can't be
// activated. The attack, battle, lock and server rules ask this module; nothing here asks a player.
//
//   simpleAttackProblems(attacker, ctx)  why it can't attack (that target), as sentences
//   simpleDirect(attacker, ctx)          may it attack directly although there are monsters?
//   simpleTwice(card, own, other)        may it attack twice each Battle Phase?
//   simpleBattle(result, attacker, target, ctx)  the battle's result with these rules applied
//   simpleLockProblems(room, user, action)       what can't be activated, drawn or Flip Summoned
//   isSimpleRuleSentence(card, sentence)         for the coverage report
import { sameCopy, isIt } from './copies.js';
import { matchesFilter } from './card-actions.js';
import { countersOf } from './counters.js';
import { clearWorldOn } from './clear-world.js';

const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const here = (c) => !!(c && c.exists);
const up = (c) => here(c) && !c.set && !c.negated;
const rowOf = (b, row) => ((b && b[row]) || []).map(cardIn);
const monstersOf = (b) => rowOf(b, 'm1').filter(here);
const upOf = (b) => [...rowOf(b, 'm1'), ...rowOf(b, 'st')].filter(up);
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const isXyz = (c) => /xyz/i.test(`${(c && c.frameType) || ''} ${(c && c.type) || ''}`);
const isSpellTrap = (c) => /Spell|Trap/.test((c && c.type) || '') && !isMonster(c);
const has = (c, part) => matchesFilter(c, { named: part });
const atkOf = (c) => Number(c && c.atk) || 0;
const defOf = (c) => Number(c && c.def) || 0;
const levelOf = (c) => (/xyz|link/i.test(`${(c && c.frameType) || ''} ${(c && c.type) || ''}`) ? 0 : Number(c && (c.levelNow ?? c.level)) || 0);
// Another face-up monster of this group on that board, with a different name when asked for.
const another = (board, card, part, differs = false) => monstersOf(board).some((c) => !c.set && !sameCopy(c, card) && has(c, part) && !(differs && c.name === card.name));

const GHOSTRICK_FIELDS = ['Ghostrick Parade', 'Ghostrick Museum', 'Ghostrick Mansion'];
export const NO_TRAPS = /When this card is Normal Summoned(?: successfully[,:] no Trap Cards can be activated|, Trap Cards cannot be activated)/i;
// The sentences each rule stands for.
const COVERS = {
  'The End of Anubis': [/^While this card is face-up on the field, all effects of Spell, Trap, and Monster Cards that target/i],
  'Out of the Blue': [/^Destroy this card if your opponent activates a card or effect that targets/i, /^When this card is destroyed by this effect and sent to the Graveyard/i],
  'Fabled Dianaira': [/^You can Tribute Summon this card in face-up Attack Position by Tributing 1 "Fabled"/i, /^Once per turn, the first opponent's Normal Spell Card effect to resolve becomes/i],
  "Koa'ki Meiru Doom": [/^Negate the effects of LIGHT and DARK monsters that activate during the Main Phase/i],
  "Gravekeeper's Shaman": [/^Negate all monster effects that activate in the (?:GY|Graveyard), except "Gravekeeper's" monsters/i, /^While "Necrovalley" is on the field, your opponent cannot activate Field Spell Cards/i],
  Horseytail: [/^When this Token is destroyed by battle with a Plant/i],
  "Gravekeeper's Oracle": [/^You can Tribute 3 monsters or 1 "Gravekeeper's" monster to Tribute Summon/i],
  'Number C43: High Manipulator of Chaos': [/^All Tokens you control can make a second attack/i],
  'Star Drawing': [/^If this card is used for an Xyz Summon, you can treat it as a Level 5/i],
  'Morphtronic Magnen Bar': [/^(?:● )?While in Defense Position: Monsters you control cannot attack/i],
  "Cosmic Horror Gangi'el": [/^If you're Tributing a monster on your side of the field that is owned by your opponent/i, /^\(If a monster with an A-Counter battles an "Alien" monster/i],
  // Its Normal Summon is src/utils/tribute.js's.
  'Hammer Bounzer': [/^If your opponent controls a card and you control no cards, you can Normal Summon this card without Tributing/i, /^If this card attacks an opponent's monster, as long as you control no Spell\/Trap Cards/i],
  'Genex Ally Triforce': [/^(?:● )?EARTH: If this card attacks, your opponent cannot activate Spell\/Trap Cards/i],
  'Number C65: King Overfiend': [/^While this card has "Number 65: Djinn Buster" as an Xyz Material/i, /^(?:● )?Effect Monsters your opponent controls cannot activate their effects/i],
  // The Summoned monster is tied to it (tiedTo, top-rules.js).
  'Abyss-sphere': [/^When this card leaves the field, destroy that monster/i],
  // fewerTributes (lasting-rules.js); what follows is each card's handler.
  'Majestic Mech - Goryu': [/^You can Tribute Summon \(but not Set\) this card with 1 Tribute/i],
  'Emissary from Pandemonium': [/^You can Normal Summon this card with 1 Tribute/i],
  // triggers.js battleNegator; restrictions.js isUnaffected; top-rules.js applyFieldRules and applyTopEvents.
  'Element Doom': [/EARTH: Negate the effect of an Effect Monster that this card destroyed by battle/i],
  'Metallizing Parasite - Lunatite': [/^While equipped to a monster by this card's effect, that monster will be unaffected by the effects of Spell Cards controlled by your opponent/i],
  'Venom Swamp': [/^Destroy a monster if its ATK becomes 0 by this effect/i],
  'Gimmick Puppet Shadow Feeler': [/^If this card is an Xyz Material and would be sent to the Graveyard, banish it instead/i],
  // upkeep.js and simpleAttackProblems; restrictions.js isUnaffected; card-actions.js withCount; summon-responses.js.
  'Mind Protector': [/^This card's controller must pay 500 Life Points/i, /^If they cannot, destroy this card/i, /^Monsters with 2000 or less ATK cannot declare an attack, except for Psychic/i],
  // xyz.js standIns.
  'Number 19: Freezadon': [/^Once per turn, if an Xyz Monster you control would activate an effect by detaching/i],
  'Xyz Override': [/^If an Xyz Monster on the field would activate its effect by detaching/i, /^Each player can only use this effect once per turn/i],
  'Rising Sun Slash': [/^Equip only to a "Utopia" monster/i, /^It cannot be destroyed by card effects/i, /^Each time an attack is negated, place 1 Rising Sun Counter/i, /^If the equipped monster you control would detach its Xyz Material/i],
  // clear-world.js; upkeep.js.
  'Clear World': [/^During each of your End Phases, pay 500 Life Points/i, /^Each player receives effects, depending on/i, /^(?:● )?(?:LIGHT|DARK|EARTH|WATER|FIRE|WIND):/],
  'Clear Vice Dragon': [/^You are unaffected by the effects of "Clear World"/i, /^If this card would be destroyed by an opponent's card effect, you can discard/i],
  // activation-responses.js drawing; top-rules.js.
  Muko: [/^(?:Activate only )?when an effect of drawing/i, /^Both players see the cards drawn/i],
  'Xyz Unit': [/^If the equipped monster you control would detach its Xyz Material to activate its effect/i],
  'Dust Barrier': [/^Face-up Normal Monsters on the field are unaffected by your opponent's Spell Cards/i],
  'Telekinetic Charging Cell': [/^You do not have to pay Life Points to activate its effect/i],
  'Dimension Slice': [/^If the Summon is an Xyz Summon, you can activate this card the turn it was Set/i],
  // restrictions.js applyRestrictions, src/utils/synchro.js, rituals.js ritualPay, src/rules.js applyBanishOnLeaveRule.
  'Core Blaster': [/^If it battles a LIGHT or DARK monster, destroy that monster without applying damage calculation/i],
  'Bubble Blaster': [/^If the equipped monster would be destroyed as a result of battle, destroy this card instead/i],
  'Needle Soldier': [/^If this card is used as a Synchro Material Monster for a Synchro Monster, during battle/i],
  'Dragunity Angusticlavii': [/^While this card is equipped with a Dragon-Type "Dragunity" monster, during battle/i],
  'Laval Dual Slasher': [/^(?:● )?3\+: If this card attacks a Defense Position monster, inflict piercing/i],
  Tuningware: [/^This card can be treated as a Level 2 monster when used for a Synchro Summon/i],
  'Phantom King Hydride': [/^If you use this card you control for a Synchro Summon, you can treat it as a non-Tuner/i],
  'Gishki Photomirror': [/^You must also pay Life Points equal to the Level of the Ritual Summoned monster/i],
  'Lady of the Lake': [/^If this card is used for a Synchro Summon, banish it/i],
  // lockdown.js LOCKS, top-rules.js GOES_WITH and ONLY_WHILE.
  'Talisman of Trap Sealing': [/^You can only activate this card while there is a face-up "Sealmaster Meisei"/i, /^While this card is face-up on the field, Trap Cards cannot be activated/i, /^When "Sealmaster Meisei" is removed from the field/i],
  'Talisman of Spell Sealing': [/^You can only activate this card while there is a face-up "Sealmaster Meisei"/i, /^While this card is face-up on the field, Spell Cards cannot be activated/i, /^When "Sealmaster Meisei" is removed from the field/i],
  // activation-responses.js cannotBeNegated, sealedBy; lockdown.js markAttackProof; summon-responses.js quietSummon.
  'Constellar Belt': [/^The activation of LIGHT monsters' effects cannot be negated/i],
  'Splendid Venus': [/^The activation and effects of Spell\/Trap Cards activated on your field cannot be negated/i],
  'Traptrix Atrax': [/^The activation and effects of Normal Trap Cards activated on your side of the field cannot be negated/i],
  'Inzektor Crossbow - Zektarrow': [/^Your opponent cannot activate cards or effects in response to the activation of the equipped monster's effects/i],
  'Star Eater': [/^This card's Synchro Summon cannot be negated/i, /^When Synchro Summoned, cards and effects cannot be activated/i, /^If this card attacks, it is unaffected by other card effects/i],
  'Dododo Bot': [/^If this card attacks, it is unaffected by other card effects/i],
  'Rainbow Veil': [/^If the equipped monster battles an opponent's monster, while that monster is on the field its effect/i],
  'ZW - Unicorn Spear': [/^If the equipped monster battles an opponent's monster, the opponent's monster's effect is negated/i],
  'Gravity Blaster': [/^If it battles an opponent's monster, that monster's effect is negated/i],
  "Koa'ki Meiru Powerhand": [/^If this card battles a LIGHT or DARK monster, any of that monster's effects/i],
  Torapart: [/^If the Synchro Monster that used this card as a Synchro Material Monster attacks/i],
  'Evo-Karma': [/^When a monster(?:\(s\))? is Special Summoned by the effect of an "Evoltile" monster you control/i],
  'Blackwing - Kogarashi the Wanderer': [/^When a monster is Synchro Summoned using this card as a Synchro Material/i],
  'Noble Knight Eachtar': [/^A Synchro or Xyz Summon of a "Noble Knight" monster using this card as a Material cannot be negated/i],
  'Ritual Cage': [/^You take no battle damage from attacks involving a Ritual Monster you control/i],
  Canyon: [/^If a Rock-Type monster in Defense Position is attacked, double any Battle Damage/i],
  'Mist Valley Falcon': [/^This card cannot declare an attack unless you return 1 card you control to the hand/i],
  'Hydra Viper': [/^Each time this card declares an attack, you must Tribute 1 Aqua-Type monster/i, /^This card can attack 3 times during each Battle Phase/i],
  'Worm Rakuyeh': [/^This card can only declare an attack the turn it was flipped face-up/i],
  'Hazy Flame Basiltrice': [/^(?:● )?4 or more: This card cannot be targeted by your opponent's card effects/i],
  'Elemental HERO Knospe': [/^While you control another face-up "Elemental HERO" monster/i],
  // restrictions.js (applyRestrictions).
  "Rod of the Mind's Eye": [/^If a monster equipped with this card inflicts Battle Damage to your opponent, the damage becomes 1000/i],
  'Continuous Destruction Punch': [/^If the DEF of the attacked Defense Position monster/i, /^Damage calculation is applied normally/i],
  // The Summon already banishes it later (banishOnLeave).
  'Galaxy Mirror Sage': [/^Banish it when it leaves the field/i],
  'D.D. Esper Star Sparrow': [/^If Summoned this way, banish it when it leaves the field/i],
  'Thorn of Malice': [/^An opponent's monster that battles with the equipped monster cannot be destroyed/i],
  'Hardened Armed Dragon': [/^If you Tribute this card for the Tribute Summon of a Level 7 or higher monster/i],
  'Lich Lord, King of the Underworld': [/^If you Tribute Summon this card, the Tribute must be DARK/],
  'Diabolos, King of the Abyss': [/^If you Tribute Summon this card, the Tributes must be DARK/],
  'Des Mosquito': [/^It gains 500 ATK for each of these counters/i],
  "Koa'ki Meiru War Arms": [/^This card gains ATK equal to half the combined ATK/i],
  'Sword of Kusanagi': [/^During battle, when it attacks a Defense Position monster/i],
  Jawsman: [/^If you Tribute Summon this card, all Tributes must be WATER/],
  'Number C73: Abyss Supra Splash': [/^If this card has "Number 73: Abyss Splash" as (?:an )?Xyz Material/i, /^(?:● )?This card cannot be destroyed by card effects/i],
  'Scary Moth': [/^Each player can only Special Summon/i],
  'And the Band Played On': [/^Neither player can Special Summon monsters with the same (?:Level|Rank)/i],
  'Naturia Spiderfang': [/^This card cannot declare an attack unless your opponent activated/i],
  "Alligator's Sword Dragon": [/^This card can attack your opponent directly if the only face-up monsters they control are EARTH, WATER, or FIRE/i],
  'Elemental HERO Mariner': [/^While you have any face-down card\(s\) in your Spell & Trap Card Zones, this card can attack your opponent directly/i],
  'Elemental HERO Neos Knight': [/^Can make a second attack during each Battle Phase/i],
  'Fiend Skull Dragon': [/^Negate the effects of Flip Effect Monsters/i],
  'Superalloy Beast Raptinus': [/^All Gemini Monsters on the field are treated as Effect Monsters, and gain their effects/i],
  'Jurrac Titano': [/^Cannot be targeted by Trap or monster effects/i],
  'Gaia Drake, the Universal Force': [/This card cannot be targeted by, or destroyed by, the effects of Effect Monsters/i],
  'Noble Arms - Excaliburn': [/^It cannot be targeted by an opponent's card effects/i],
  'Vylon Segment': [/^It cannot be targeted by the opponent's monster effects or Trap effects/i],
  'Morphtronic Cameran': [/^(?:● )?While in Defense Position: "Morphtronic" monsters on the field cannot be targeted by effects/i],
  'Xyz Veil': [/^Face-up Xyz Monsters with Xyz Material cannot be targeted by card effects/i],
  'Secret Guards of the Ice Barrier': [/^Face-up "Ice Barrier" monsters you control cannot be targeted by effects of your opponent's Effect Monsters/i],
  'Meklord Fortress': [/^"Meklord Emperor" monsters you control cannot be targeted by the effects of Synchro Monsters/i],
  'Vylon Epsilon': [/^Equip Cards equipped to this card cannot be targeted by cards or effects/i],
  'Belial - Marquis of Darkness': [/^Your opponent cannot target any face-up monster you control, except "Belial/i],
  'Metallizing Parasite - Soltite': [/^While equipped by this effect, the equipped monster cannot be targeted or destroyed by your opponent's monster effects/i],
  'ZW - Tornado Bringer': [/^While this card is equipped to a monster, your opponent cannot target that monster with card effects/i],
  'Metalsilver Armor': [/^As long as you control the monster equipped with this card, your opponent cannot use the effect/i],
  'Infernity Beast': [/^If this card attacks while you have no cards in your hand, your opponent cannot activate any Spell or Trap/i],
  'Vylon Filament': [/^If the equipped monster attacks, your opponent cannot activate any Spell\/Trap Cards until the end/i],
  'Dragunity Pilum': [/^While this card is equipped to a monster, that monster can attack your opponent directly/i, /^When you do, Battle Damage inflicted to your opponent (?:\(by the equipped monster\) )?is halved/i],
  'Infernity Archer': [/^If you have no cards in your hand, this card can attack your opponent directly/i],
  'Darklord Edeh Arae': [/^If this card is Special Summoned from the (?:Graveyard|GY), it gains this effect/i],
  'Photon Circle': [/^Any Battle Damage you take from battles involving this card is halved/i],
  'Blackwing - Abrolhos the Megaquake': [/^This card cannot destroy monsters by battle/i],
  'Hunter Owl': [/^While you control another face-up WIND monster, your opponent cannot select this card/i],
  Majioshaleon: [/^Your opponent cannot select this card as an attack target while they control any Spell\/Trap/i],
  'Twinheaded Beast': [/^This card can attack twice during the same Battle Phase/i],
  'Snowdust Dragon': [/^Other monsters with Ice Counters cannot attack or change their battle positions/i],
  'Photon Cerberus': [/^During the turn this card was Normal Summoned, neither player can activate Trap Cards/i],
  'Ultimate Tyranno': [/^During your Battle Phase, if you control an "Ultimate Tyranno" that can attack/i],
  'Morphtronic Boarden': [/^(?:● )?While in Attack Position: "Morphtronic" monsters you control can attack/i],
  'Black Tyranno': [/^If the only cards your opponent controls are Defense Position monsters, this card can attack directly/i],
  'Giant Axe Mummy': [/^If the ATK of a monster on your opponent's side of the field that attacks this card in face-down Defense Position/i],
  'Des Kangaroo': [/^If the ATK of a monster that attacks this monster in Defense Position is lower than the DEF/i, /^\(Damage calculation is applied normally/i],
  'Harpie Lady 3': [/^An opponent's monster that battles this card cannot declare an attack during your opponent's next 2 turns/i],
  "Harpie's Pet Baby Dragon": [/^This card gains effects based on the number of "Harpie" monsters/i, /^● 1 or more: Your opponent cannot target "Harpie" monsters/i],
  'Ghostrick Mansion': [/^Monsters cannot attack face-down Defense Position monsters, but can attack directly/i, /^All effect damage, and battle damage inflicted by monsters other than "Ghostrick" monsters, is halved/i],
  'Ghostrick Parade': [/^Monsters cannot attack face-down Defense Position monsters, but can attack directly/i, /^Your opponent takes no damage/i],
  'Ghostrick Museum': [/^Monsters you control, except "Ghostrick" monsters, cannot attack/i, /^Monsters cannot attack face-down Defense Position monsters, but can attack directly/i, /^At the end of the Damage Step, change any monster that inflicted battle damage/i],
  'Defender of the Ice Barrier': [/^While you control another face-up "Ice Barrier" monster, monsters your opponent controls cannot declare an attack/i],
  'Cryomancer of the Ice Barrier': [/^While you control another "Ice Barrier" monster, Level 4 or higher monsters cannot declare an attack/i],
  'Noble Knight Brothers': [/^This card can only attack if you control exactly 3 "Noble Knight" monsters/i],
  'Number 48: Shadow Lich': [/^(?:\(This is a Quick Effect\.\) )?While you control a "Phantom Token", your opponent cannot target this card for attacks/i],
  'Raregold Armor': [/^As long as you control the monster equipped with this card, your opponent cannot attack other monsters/i],
  'Vilepawn Archfiend': [/^As long as this card remains on the field, your opponent cannot attack any Archfiend Monster Card/i],
  'Tyr of the Nordic Champions': [/^Your opponent's monsters cannot target "Nordic" monsters for attacks/i],
  Hieracosphinx: [/^Your opponent cannot select a face-down Defense Position monster as an attack target/i],
  'Mermaid Knight': [/^While "Umi" is face-up on the field, this card can attack twice/i],
  'The Six Samurai - Yariza': [/^While you control a face-up "Six Samurai" monster with a different name, this card can attack your opponent directly/i],
  'The Six Samurai - Nisashi': [/^While you control a face-up "Six Samurai" monster with a different name, this card can attack twice/i],
  'Shooting Star Bow - Ceal': [/^The equipped monster loses 1000 ATK, but it can attack your opponent directly/i],
  'Opti-Camouflage Armor': [/^A monster equipped with this card can attack your opponent's Life Points directly/i],
  'Kishido Spirit': [/^Monsters on your side of the field cannot be destroyed in a battle if the monsters' ATK are equal/i],
  'Clock Tower Prison': [/^While there are 4 or more Clock Counters on this card, you do not take any battle damage/i],
  'D.D. Borderline': [/^When there are no Spell Cards in your Graveyard, neither player can conduct their Battle Phase/i],
  'Mechanical Hound': [/^While you have no cards in your hand, your opponent cannot activate Spell Cards/i],
  'Naturia Bamboo Shoot': [/^If this card is Tribute Summoned by Tributing a "Naturia" monster, while this card remains face-up/i],
  'Protector of the Sanctuary': [/^Your opponent cannot draw cards except during Draw Phases/i],
  'Royal Command': [/^Flip monsters' effects cannot be activated, also their effects are negated/i],
  'Ghostrick Night': [/^While a "Ghostrick" monster is on the field, your opponent cannot Flip Summon/i],
  'Mind Drain': [/^Effects of monsters in the hand cannot be activated/i],
  "Tyrant's Tirade": [/^Effects of Effect Monsters that activate in the hand or on the field cannot be activated/i],
  'Goblin of Greed': [/^As long as this card remains face-up on your side of the field, neither player can activate an effect by discarding/i],
  'Terrorking Archfiend': [/^This card cannot be Normal Summoned or Flip Summoned unless you have an Archfiend/i, /^The effects of an Effect Monster that this card destroyed as a result of battle are negated/i],
  // The negation is shared/triggers.js battleNegator's.
  'Harpie Lady 2': [/Negate the effects of Flip monsters this card destroys by battle/i],
  'Cyclon Laser': [/^When the equipped "Gradius" attacks with an ATK that is higher/i],
  // Carried out after the battle, or as damage is done (shared/top-rules.js).
  'Life Stream Dragon': [/^You take no effect damage/i],
  'Fatal Abacus': [/^Each time 1 monster is sent from the field to the Graveyard/i],
  Wattgiraffe: [/^If this card inflicts battle damage to your opponent by a direct attack: Your opponent cannot activate/i],
  'Number C92: Heart-eartH Chaos Dragon': [/^When a monster you control inflicts battle damage to your opponent: You gain Life Points/i],
  'D.D. Crazy Beast': [/^A monster that this card destroys as a result of battle is removed from play/i],
  'Mystical Beast of Serket': [/^Banish any monster destroyed by battle with this card/i],
  'Shinato, King of a Higher Plane': [/^When this card destroys a Defense Position monster and sends it to the Graveyard as a result of battle, inflict damage/i],
  'Begone, Knave!': [/^If a monster inflicts battle damage to a player: Return that monster to the hand/i],
  'Catnipped Kitty': [/^This card cannot be attacked if there is another Beast/i],
  Oshaleon: [/^While you control this face-up Attack Position card, your opponent cannot select a monster other than "Oshaleon"/i],
  'Marshmallon Glasses': [/^While "Marshmallon" is in your Monster Zone, your opponent cannot target monsters other than/i],
  'Batteryman D': [/^Your opponent cannot select a Thunder-Type monster you control as an attack target/i],
  'Princess Cologne': [/^If you control another monster, your opponent cannot target this card with cards, effects, or for attacks/i],
  'Noble Knight Drystan': [/^While you control another "Noble Knight" monster, your opponent cannot target your monsters with less than 1800 ATK/i],
  'Big-Tusked Mammoth': [/^Monsters your opponent controls cannot attack the turn they are Summoned/i],
  'Galaxy Dragon': [/^This card cannot attack directly, and can only attack Dragon-Type monsters/i],
  'Dewdark of the Ice Barrier': [/^If the only face-up monsters you control are Level 2 or lower, this card can attack your opponent directly/i],
  'Cyber Tutu': [/^If the ATK of each monster your opponent controls is higher than the ATK of this card, this card can attack your opponent directly/i],
  Shadowslayer: [/^If all monsters your opponent controls are in Defense Position, this card can attack your opponent directly/i],
  'Morphtronic Boomboxen': [/^(?:● )?While in Attack Position, this card can attack twice during each Battle Phase/i],
  'Gladiator Beast Dimacari': [/^If this card was Special Summoned by the effect of a "Gladiator Beast" monster, it can attack twice/i],
  'Ultimate Obedient Fiend': [/^This card can only attack if this card is the only card on your side of the field/i, /^The effects of Effect Monsters that this card destroys are negated/i],
  // The negation is shared/triggers.js battleNegator's.
  'Twin-Headed Wolf': [/^While you control another Fiend monster, negate the effects of Flip monsters destroyed by battle/i],
  'Element Saurus': [/^(?:● )?EARTH: Negate the effects of Effect Monsters destroyed by battle with this card/i],
  // The Summon window skips Trap Cards (shared/summon-responses.js).
  'Piranha Army': [/^The Battle Damage this card inflicts by attacking your opponent's Life Points directly is doubled/i],
  'Enervating Mist': [/^Your opponent's hand size limit becomes 5/i],
  Gentlemander: [/^Your opponent's monsters cannot attack any monsters, except this one/i],
  // Battle damage: shared/restrictions.js applyRestrictions.
  'Degenerate Circuit': [/^Monster Cards that would be returned from the field to the hand are removed from play instead/i],
  'Hero Ring': [/^Monsters your opponent controls with 1900 or more ATK cannot attack that target/i],
  'Reverse Buster': [/^This card can only attack face-down Defense Position monsters/i],
  'Gagaga Caesar': [/^Cannot attack unless you control another face-up "Gagaga" monster/i],
  'Mecha Phantom Beast Sabre Hawk': [/^If you have a monster in your Graveyard that is not a "Mecha Phantom Beast"/i],
  'Ally of Justice Thousand Arms': [/^This card can attack all face-up LIGHT monsters/i],
  'Poisonous Winds': [/^WIND monsters cannot be Special Summoned/i],
  'Gladiator Beast Alexander': [/^If this card was Special Summoned, it is unaffected by the effects of Spell Cards/i],
  "Koa'ki Meiru Valafar": [/^This card cannot be destroyed by the effects of Trap Cards/i],
  'Vylon Alpha': [/^While this card is equipped with an Equip Card, it cannot be destroyed by Spell\/Trap effects/i],
  'Electromagnetic Shield': [/^Destroy this card if you control a face-up Attack Position monster/i],
  'Goblin Marauding Squad': [/^When this card declares an attack, your opponent cannot activate/i],
  'Inzektor Axe - Zektahawk': [/^When the equipped monster declares an attack, your opponent cannot activate/i],
  'Daigusto Sphreez': [/^Your opponent takes any Battle Damage you would have taken from battles involving a face-up "Gusto"/i],
  "Queen's Bodyguard": [/^"Allure Queen" monsters on your side of the field cannot be selected as an attack target/i],
  'Madolche Chouxvalier': [/^Your opponent cannot target face-up "Madolche" monsters for attacks, except/i],
  Watthopper: [/^Your opponent cannot select another face-up "Watt" monster as an attack target, or target them/i],
  'Freya, Spirit of Victory': [/^While you control a Fairy-Type monster other than "Freya, Spirit of Victory", your opponent's monsters cannot target/i],
  'Rocket Jumper': [/^If the only cards on your opponent's side of the field are Defense Position monsters, this card can attack/i],
  'Master Monk': [/^This card can attack twice during the same turn/i],
  'Eagle Eye': [NO_TRAPS],
  // summon-responses.js findSummonResponses.
  'Goblin Pothole Squad': [NO_TRAPS, /^Also, "Trap Hole" Trap Cards cannot be activated when a monster is Summoned/i],
  // card-actions.js withCount; src/utils/tribute.js tributeWorth; restrictions.js handMaterials.
  'Spell Economics': [/^You do not pay Life Points to activate Spell Cards/i],
  'Advance Force': [/^You can Tribute 1 Level 5 or higher monster to Tribute Summon/i],
  'T.G. Cyber Magician': [/^If this card you control would be used as Synchro Material for a "T\.G\." monster/i],
  'Mara of the Nordic Alfar': [/^When using this card as Synchro Material, the other/i],
  'Eccentric Boy': [/^When using this card as a Synchro Material Monster, the other/i, /^The Synchro Monster that used this card as a Synchro Material Monster cannot activate/i],
  'Malefic Parallel Gear': [/^When using this card as a Synchro Material Monster, the other/i],
  'Mecha Phantom Beast Blue Impala': [/^The other Synchro Material Monster(?:\(s\))? (?:is|are) "Mecha Phantom Beast"/i],
  'Invasion of Flames': [NO_TRAPS], 'Tactical Espionage Expert': [NO_TRAPS], 'Creeping Doom Manta': [NO_TRAPS],
  'Arcane Archer of the Forest': [/^While there is a Plant-Type monster on your side of the field, this card cannot be attacked/i],
  'Heliosphere Dragon': [/^While your opponent has 4 or less cards in their hand and this card is the only monster you control/i],
  'Swords of Burning Light': [/^While you control no monsters, monsters your opponent controls cannot declare attacks/i, /^If you control a monster, or if your opponent has 5 or more cards/i],
  'Attraffic Control': [/^If your opponent controls 3 or more monsters, they cannot declare an attack/i],
  Zerozerock: [/^Your opponent cannot target face-up Attack Position monsters with 0 ATK for attacks/i],
  'Valkyrian Knight': [/^Monsters your opponent controls cannot target face-up Warrior-Type monsters for attacks, except/i],
  'Emissary of the Oasis': [/^While a face-up Level 3 or lower Normal Monster is on your side of the field, your opponent cannot select this card/i, /^While this card is face-up on your side of the field, any Battle Damage to the controller of this card/i],
  'Elemental HERO Poison Rose': [/^Your opponent can only target "Elemental HERO Poison Rose" for attacks/i],
  'Naturia Mosquito': [/^While you control another face-up "Naturia" monster\(?s?\)?, your opponent cannot select this card/i, /^Your opponent takes any Battle Damage you would have taken from battles involving a face-up "Naturia"/i],
  'Alien Psychic': [/^Monsters with A-Counters cannot declare an attack/i],
  'Morphtronic Magnen': [/^(?:● )?While in Defense Position: Your opponent cannot select another monster/i, /^(?:● )?While in Attack Position: If your opponent controls a face-up monster, this card can only select/i],
  'Dragunity Brandistock': [/^While this card is equipped to a monster, that monster can attack twice/i],
  'Reptilianne Naga': [/^The ATK of any monster that battles this card becomes 0 at the end of that Battle Phase/i],
};
export const isSimpleRuleSentence = (card, s) => ((card && Object.prototype.hasOwnProperty.call(COVERS, card.name) && COVERS[card.name]) || []).some((re) => re.test(String(s).trim()));

export const hasSimpleRule = (card) => !!card && Object.prototype.hasOwnProperty.call(COVERS, card.name);

// Princess Cologne, Noble Knight Drystan: the monster can't be targeted by the other player, for
// attacks or with card effects (restrictions.js canBeTargeted). The card that says so, or null.
export function notTargeted(card, own) {
  if (!here(card) || card.set) return null;
  if (up(card) && card.name === 'Princess Cologne' && monstersOf(own).some((c) => !sameCopy(c, card))) return card.name;
  // Watthopper: your other face-up "Watt" monsters.
  if (isMonster(card) && has(card, 'Watt') && monstersOf(own).some((c) => up(c) && c.name === 'Watthopper' && !sameCopy(c, card))) return 'Watthopper';
  const knight = isMonster(card) && atkOf(card) < 1800 && monstersOf(own).find((c) => up(c) && c.name === 'Noble Knight Drystan' && !sameCopy(c, card) && another(own, c, 'Noble Knight'));
  return knight ? knight.name : null;
}

// Who can't target it depends on the card whose effect it is (by; restrictions.js canBeTargeted).
//   own: the board of the card's controller; foe: the other one; byOwner: the effect is its controller's
export function notTargetedBy(card, { by = null, own, foe, byOwner = false } = {}) {
  if (!here(card) || card.set) return null;
  const monster = isMonster(card), byMonster = !!by && isMonster(by), byTrap = !!by && !byMonster && /Trap/.test(by.type || '');
  const bySpellTrap = !!by && !byMonster && /Spell|Trap/.test(by.type || '');
  const mineUp = upOf(own), all = [...mineUp, ...upOf(foe)];
  if (up(card) && card.name === 'Jurrac Titano' && (byMonster || byTrap)) return card.name;
  if (up(card) && card.name === 'Gaia Drake, the Universal Force' && byMonster) return card.name;
  if (up(card) && card.name === 'Hazy Flame Basiltrice' && !byOwner && (card.xyzMaterials || []).length >= 4) return card.name;
  if (up(card) && card.name === 'Vylon Segment' && !byOwner && (byMonster || byTrap)) return card.name;
  if (monster && card.defensePosition && ['Winged Beast', 'Insect', 'Plant'].includes(card.race) && mineUp.some((c) => c.name === 'Alpacaribou, Mystical Beast of the Forest' && c.defensePosition)) return 'Alpacaribou, Mystical Beast of the Forest';
  if (monster && has(card, 'Morphtronic') && all.some((c) => c.name === 'Morphtronic Cameran' && c.defensePosition)) return 'Morphtronic Cameran';
  if (monster && isXyz(card) && (card.xyzMaterials || []).length && all.some((c) => c.name === 'Xyz Veil')) return 'Xyz Veil';
  if (monster && !byOwner && byMonster && has(card, 'Ice Barrier') && mineUp.some((c) => c.name === 'Secret Guards of the Ice Barrier')) return 'Secret Guards of the Ice Barrier';
  if (monster && byMonster && /synchro/i.test(by.frameType || by.type || '') && has(card, 'Meklord Emperor') && mineUp.some((c) => c.name === 'Meklord Fortress')) return 'Meklord Fortress';
  if (monster && byMonster && /ritual/i.test(`${card.frameType || ''} ${card.type || ''}`) && mineUp.some((c) => c.name === 'Ritual Cage')) return 'Ritual Cage';
  if (card.equippedTo && all.some((c) => c.name === 'Vylon Epsilon' && sameCopy(c, card.equippedTo))) return 'Vylon Epsilon';
  if (monster && !byOwner) {
    if (bySpellTrap && card.name !== 'Belial - Marquis of Darkness' && mineUp.some((c) => c.name === 'Belial - Marquis of Darkness')) return 'Belial - Marquis of Darkness';
    if (byMonster && all.some((c) => c.name === 'Metallizing Parasite - Soltite' && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card))) return 'Metallizing Parasite - Soltite';
    if (mineUp.some((c) => c.name === 'Noble Arms - Excaliburn' && c.equippedTo && sameCopy(c.equippedTo, card))) return 'Noble Arms - Excaliburn';
    if (mineUp.some((c) => c.name === 'ZW - Tornado Bringer' && c.equippedTo && sameCopy(c.equippedTo, card))) return 'ZW - Tornado Bringer';
  }
  // Metalsilver Armor: its controller's opponent can only target the monster equipped with it.
  const armor = monster && upOf(byOwner ? foe : own).find((c) => c.name === 'Metalsilver Armor' && c.equippedTo && monstersOf(byOwner ? foe : own).some((m) => sameCopy(m, c.equippedTo)));
  return armor && !sameCopy(armor.equippedTo, card) ? armor.name : null;
}

// What the other player can't activate while this monster attacks, until the end of the Damage Step
// (src/rules.js): 'spelltrap' or null.
export function attackLockOf(attacker, own, foe) {
  if (!here(attacker) || attacker.set) return null;
  // Genex Ally Triforce, Synchro Summoned with an EARTH non-Tuner.
  if (up(attacker) && attacker.name === 'Genex Ally Triforce' && (attacker.materialsUsed || []).some((m) => m && !m.tuner && m.attribute === 'EARTH')) return 'spelltrap';
  if (up(attacker) && attacker.name === 'Hammer Bounzer' && !((own && own.st) || []).map(cardIn).some((c) => c && c.exists)) return 'spelltrap';
  if (up(attacker) && attacker.name === 'Infernity Beast' && !((own && own.hand) || []).filter(Boolean).length) return 'spelltrap';
  return [own, foe].some((b) => upOf(b).some((c) => ['Vylon Filament', 'Inzektor Axe - Zektahawk'].includes(c.name) && c.equippedTo && sameCopy(c.equippedTo, attacker))) ? 'spelltrap' : null;
}

// Snowdust Dragon: other monsters with Ice Counters can't attack or change position (src/utils/position.js).
// The Unhappy Girl: a monster that battled her can't attack or change its position while she's in face-up Attack Position.
export const unhappy = (card, boards) => !!(card && card.unhappyBy) && boards.flatMap(upOf).some((c) => c.name === 'The Unhappy Girl' && !c.defensePosition && isIt(c, card.unhappyBy));
export const snowbound = (card, boards) => countersOf(card, 'Ice') > 0 && boards.flatMap(upOf).some((c) => c.name === 'Snowdust Dragon' && !sameCopy(c, card));

// ---- attacks ----
//   ctx: { mine, theirs, target, attackerIndex, turn, duel }, the attacking player's board first
export function simpleAttackProblems(attacker, { mine, theirs, target, attackerIndex, turn, duel } = {}) {
  const out = [];
  if (!attacker) return out;
  const now = (duel && duel.turn) ?? turn;
  if (up(attacker) && attacker.race !== 'Psychic' && (Number(attacker.atk) || 0) <= 2000 && [...monstersOf(mine), ...monstersOf(theirs)].some((c) => up(c) && c.name === 'Mind Protector')) out.push('Mind Protector: monsters with 2000 or less ATK can\'t attack, except Psychic monsters.');
  for (const e of upOf(mine)) if (e.name === 'Train Connection' && e.equippedTo && !e.negated && !sameCopy(e.equippedTo, attacker)) out.push(`Train Connection: only the monster it's equipped to can attack.`);
  if (up(attacker) && attacker.name === 'Reverse Buster' && !(target && target.set)) out.push('Reverse Buster can only attack face-down Defense Position monsters.');
  if (up(attacker) && attacker.name === 'Gagaga Caesar' && !monstersOf(mine).some((c) => !c.set && !sameCopy(c, attacker) && has(c, 'Gagaga'))) out.push('Gagaga Caesar can\'t attack unless you control another face-up "Gagaga" monster.');
  if (up(attacker) && attacker.name === 'Mecha Phantom Beast Sabre Hawk' && ((mine && mine.graveyard) || []).some((c) => c && isMonster(c) && !has(c, 'Mecha Phantom Beast'))) out.push('Mecha Phantom Beast Sabre Hawk can\'t attack while a monster that isn\'t a "Mecha Phantom Beast" is in your graveyard.');
  if (up(attacker) && attacker.name === 'Ally of Justice Thousand Arms' && duel && (duel.attacks || []).includes(attackerIndex) && target && (target.set || target.attribute !== 'LIGHT')) out.push('Ally of Justice Thousand Arms can only attack face-up LIGHT monsters after its first attack.');
  if (monstersOf(mine).length >= 2 && clearWorldOn(mine, theirs, 'DARK')) out.push("Clear World: you control a DARK monster and 2 or more monsters, so you can't declare an attack.");
  if (attacker.harpieUntil && now != null && now <= attacker.harpieUntil) out.push(`Harpie Lady 3 stops ${attacker.name} attacking until turn ${attacker.harpieUntil} ends.`);
  const foeDid = up(attacker) && attacker.name === 'Naturia Spiderfang' && duel && duel.did;
  if (foeDid && !(foeDid.turn === duel.turn && Object.entries(foeDid).some(([u, d]) => u !== duel.turnPlayer && d && (d.activated || []).length))) out.push("Naturia Spiderfang can't attack unless your opponent activated a card or effect this turn.");
  // Artifact Achilleshield: its opponent's attacks this turn.
  const spared = target && !target.set && duel && (duel.locks || []).find((l) => l && l.kind === 'noAttackOn' && l.turn === duel.turn && l.by === duel.turnPlayer && has(target, l.named));
  if (spared) out.push(`${spared.source || 'A card'}: "${spared.named}" monsters can't be attacked this turn.`);
  if (unhappy(attacker, [mine, theirs])) out.push(`The Unhappy Girl stops ${attacker.name} attacking: they battled.`);
  if (snowbound(attacker, [mine, theirs])) out.push("Snowdust Dragon: monsters with Ice Counters can't attack.");
  if (up(attacker) && attacker.name === 'Noble Knight Brothers') {
    const all = monstersOf(mine);
    if (all.length !== 3 || !all.every((c) => !c.set && has(c, 'Noble Knight'))) out.push('Noble Knight Brothers can only attack while you control exactly 3 "Noble Knight" monsters and no others.');
  }
  if (up(attacker) && attacker.name === 'Ultimate Obedient Fiend' && ([...rowOf(mine, 'm1'), ...rowOf(mine, 'st')].filter(here).length > 1 || ((mine && mine.hand) || []).filter(Boolean).length)) out.push('Ultimate Obedient Fiend can only attack while it is the only card you control and you have no cards in your hand.');
  if (up(attacker) && attacker.name === 'Worm Rakuyeh' && now != null && attacker.flippedTurn !== now && attacker.flipSummoned !== now) out.push('Worm Rakuyeh can only attack the turn it was flipped face-up.');
  // Artifacts Unleashed: only this group attacks for the rest of the turn.
  const group = duel && (duel.locks || []).find((l) => l && l.kind === 'onlyNamedAttack' && l.turn === duel.turn && l.by === duel.turnPlayer);
  if (group && !has(attacker, group.named)) out.push(`${group.source || 'A card'}: only "${group.named}" monsters can attack this turn.`);
  if (now != null && attacker.summonedTurn === now && upOf(theirs).some((c) => c.name === 'Big-Tusked Mammoth')) out.push(`Big-Tusked Mammoth: ${attacker.name} can't attack the turn it's Summoned.`);
  // Ultimate Tyranno: the others wait until it has attacked.
  if (attacker.name !== 'Ultimate Tyranno') {
    const waits = rowOf(mine, 'm1').some((c, i) => up(c) && c.name === 'Ultimate Tyranno' && !c.defensePosition && i !== attackerIndex && c.noAttackTurn !== now && !((duel && duel.attacks) || []).includes(i));
    if (waits) out.push('Ultimate Tyranno has to attack before your other monsters can.');
  }
  for (const [board, foe] of [[theirs, true], [mine, false]]) {
    for (const c of monstersOf(board).filter(up)) {
      if (foe && c.name === 'Defender of the Ice Barrier' && another(board, c, 'Ice Barrier') && atkOf(attacker) >= defOf(c)) out.push(`Defender of the Ice Barrier stops monsters with ${defOf(c)} or more ATK attacking.`);
      if (c.name === 'Cryomancer of the Ice Barrier' && another(board, c, 'Ice Barrier') && levelOf(attacker) >= 4) out.push('Cryomancer of the Ice Barrier stops Level 4 or higher monsters attacking.');
    }
  }
  if (!has(attacker, 'Ghostrick') && upOf(mine).some((c) => c.name === 'Ghostrick Museum')) out.push('Ghostrick Museum: your monsters other than "Ghostrick" monsters can\'t attack.');
  const parade = [mine, theirs].flatMap(upOf).find((c) => GHOSTRICK_FIELDS.includes(c.name));
  // Who may not attack at all.
  if (upOf(mine).some((c) => c.name === 'Morphtronic Magnen Bar' && c.defensePosition)) out.push("Morphtronic Magnen Bar: your monsters can't attack while it's in Defense Position.");
  if (attacker.cannotAttack) out.push("A card effect stops this monster attacking while it's face-up.");
  if (levelOf(attacker) >= 4 && !/XYZ|Link/i.test(attacker.type || '') && upOf(theirs).some((c) => c.name === 'Morphtronic Bind') && upOf(theirs).some((c) => /Monster/.test(c.type || '') && has(c, 'Morphtronic'))) out.push("Morphtronic Bind: your Level 4 or higher monsters can't attack.");
  const foes = monstersOf(theirs), theirUps = upOf(theirs), handOf = (b) => ((b && b.hand) || []).filter(Boolean).length;
  if (foes.length === 1 && up(foes[0]) && foes[0].name === 'Heliosphere Dragon' && handOf(mine) <= 4) out.push("Heliosphere Dragon: you can't attack while you have 4 or less cards in your hand and it's their only monster.");
  if (!foes.length && theirUps.some((c) => c.name === 'Swords of Burning Light')) out.push("Swords of Burning Light: you can't attack while your opponent controls no monsters.");
  if (monstersOf(mine).length >= 3 && theirUps.some((c) => c.name === 'Attraffic Control')) out.push("Attraffic Control: you can't attack while you control 3 or more monsters.");
  if (attacker.aCounter && Number(attacker.counters) > 0 && [mine, theirs].flatMap(upOf).some((c) => c.name === 'Alien Psychic')) out.push("Alien Psychic: monsters with A-Counters can't attack.");
  if (!target) return out;
  if (target.set && parade) out.push(`${parade.name}: face-down monsters can't be attacked.`);
  if (target.set && upOf(theirs).some((c) => c.name === 'Hieracosphinx')) out.push("Hieracosphinx: your opponent's face-down monsters can't be attacked.");
  if (duel && (duel.locks || []).some((l) => l && l.kind === 'directOnly' && l.turn === duel.turn && l.by === duel.turnPlayer)) out.push('Absolute End: attacks can only be direct this turn.');
  if (up(attacker) && attacker.name === 'Galaxy Dragon' && (target.set || target.race !== 'Dragon')) out.push('Galaxy Dragon can only attack Dragon monsters.');
  const ups = upOf(theirs);
  if (atkOf(attacker) >= 1900 && ups.some((c) => c.name === 'Hero Ring' && c.equippedTo && sameCopy(c.equippedTo, target))) out.push("Hero Ring: monsters with 1900 or more ATK can't attack the monster it's equipped to.");
  if (target.name !== 'Oshaleon' && monstersOf(theirs).some((c) => up(c) && c.name === 'Oshaleon' && !c.defensePosition)) out.push('Oshaleon: no other monster can be attacked.');
  if (target.name !== 'Gentlemander' && ups.some((c) => c.name === 'Gentlemander')) out.push('Gentlemander: no other monster can be attacked.');
  if (target.name !== 'Marshmallon' && ups.some((c) => c.name === 'Marshmallon Glasses') && monstersOf(theirs).some((c) => c.name === 'Marshmallon')) out.push('Marshmallon Glasses: only "Marshmallon" can be attacked.');
  // The only monster that may be attacked while it's there.
  const lure = monstersOf(theirs).find((c) => up(c) && (c.name === 'Elemental HERO Poison Rose' || (c.name === 'Morphtronic Magnen' && c.defensePosition) || (c.name === 'Morphtronic Staplen' && !c.defensePosition)));
  if (lure && target.name !== lure.name) out.push(`${lure.name}: no other monster can be attacked.`);
  if (up(attacker) && attacker.name === 'Morphtronic Magnen' && !attacker.defensePosition) {
    const seen = monstersOf(theirs).filter((c) => !c.set);
    if (seen.length && (target.set || atkOf(target) < Math.max(...seen.map(atkOf)))) out.push("Morphtronic Magnen can only attack your opponent's face-up monster with the highest ATK.");
  }
  if (!target.set) {
    const besides = (test) => monstersOf(theirs).some((c) => !c.set && !sameCopy(c, target) && test(c));
    if (!target.defensePosition && atkOf(target) === 0 && ups.some((c) => c.name === 'Zerozerock')) out.push("Zerozerock: Attack Position monsters with 0 ATK can't be attacked.");
    if (target.race === 'Warrior' && target.name !== 'Valkyrian Knight' && ups.some((c) => c.name === 'Valkyrian Knight')) out.push("Valkyrian Knight: your opponent's other Warrior monsters can't be attacked.");
    if (up(target) && target.name === 'Arcane Archer of the Forest' && besides((c) => c.race === 'Plant')) out.push("Arcane Archer of the Forest can't be attacked while there is a Plant monster with it.");
    if (up(target) && target.name === 'Naturia Mosquito' && another(theirs, target, 'Naturia')) out.push("Naturia Mosquito can't be attacked while there is another \"Naturia\" monster with it.");
    if (/\bMachina\b/.test(target.name || '') && target.name !== 'Machina Sniper' && ups.some((c) => c.name === 'Machina Sniper')) out.push('Machina Sniper: "Machina" monsters can\'t be attacked, except "Machina Sniper".');
    if (up(target) && target.name === 'Elemental HERO Knospe' && another(theirs, target, 'Elemental HERO')) out.push("Elemental HERO Knospe can't be attacked while there is another \"Elemental HERO\" monster with it.");
    if (up(target) && target.name === 'Emissary of the Oasis' && besides((c) => matchesFilter(c, { frame: 'normal' }) && levelOf(c) > 0 && levelOf(c) <= 3)) out.push("Emissary of the Oasis can't be attacked while there is a Level 3 or lower Normal Monster with it.");
    const guard = (name, part) => { if (target.name !== name && has(target, part) && ups.some((c) => c.name === name)) out.push(`${name}: your opponent's other "${part}" monsters can't be attacked.`); };
    guard('Vilepawn Archfiend', 'Archfiend');
    if (target.race === 'Thunder' && target.name !== 'Batteryman D' && ups.some((c) => c.name === 'Batteryman D')) out.push("Batteryman D: your opponent's other Thunder monsters can't be attacked.");
    if (up(target) && target.name === 'Catnipped Kitty' && monstersOf(theirs).some((c) => !c.set && c.race === 'Beast' && !sameCopy(c, target))) out.push("Catnipped Kitty can't be attacked while there is another Beast monster with it.");
    if (!target.set && target.name !== 'Belial - Marquis of Darkness' && ups.some((c) => c.name === 'Belial - Marquis of Darkness')) out.push("Belial - Marquis of Darkness: your opponent's other face-up monsters can't be attacked.");
    if (up(target) && target.name === 'Hunter Owl' && besides((c) => c.attribute === 'WIND')) out.push("Hunter Owl can't be attacked while there is another face-up WIND monster with it.");
    if (up(target) && target.name === 'Majioshaleon' && rowOf(mine, 'st').some((c) => here(c) && isSpellTrap(c))) out.push("Majioshaleon can't be attacked while you control a Spell or Trap Card.");
    const aside = notTargeted(target, theirs);
    if (aside) out.push(`${aside}: ${target.name} can't be attacked.`);
    guard('Tyr of the Nordic Champions', 'Nordic');
    guard("Queen's Bodyguard", 'Allure Queen');
    guard('Madolche Chouxvalier', 'Madolche');
    if (up(target) && target.name === 'Freya, Spirit of Victory' && monstersOf(theirs).some((c) => !c.set && c.race === 'Fairy' && c.name !== target.name)) out.push("Freya, Spirit of Victory can't be attacked while there is another Fairy monster with it.");
    guard("Harpie's Pet Baby Dragon", 'Harpie');
    if (up(target) && target.name === 'Number 48: Shadow Lich' && monstersOf(theirs).some((c) => c.name === 'Phantom Token')) out.push("Number 48: Shadow Lich can't be attacked while there is a Phantom Token.");
  }
  const armor = ups.find((c) => c.name === 'Raregold Armor' && c.equippedTo && monstersOf(theirs).some((m) => sameCopy(m, c.equippedTo)));
  if (armor && !sameCopy(target, armor.equippedTo)) out.push('Raregold Armor: only the monster equipped with it can be attacked.');
  return out;
}

// Dragunity Pilum, equipped to this monster: it can attack directly, for half the damage.
const pilum = (card, own) => rowOf(own, 'st').some((c) => here(c) && !c.set && !c.negated && c.name === 'Dragunity Pilum' && c.equippedTo && sameCopy(c.equippedTo, card));

export function simpleDirect(attacker, { own, other } = {}) {
  if (!attacker || !other) return false;
  const foes = monstersOf(other);
  if (up(attacker) && attacker.name === "Alligator's Sword Dragon") { const seen = foes.filter((c) => !c.set); return seen.length > 0 && seen.every((c) => ['EARTH', 'WATER', 'FIRE'].includes(c.attribute)); }
  if (up(attacker) && attacker.name === 'Elemental HERO Mariner' && rowOf(own, 'st').some((c, i) => i >= 1 && i <= 5 && here(c) && c.set)) return true;
  if (up(attacker) && ['Black Tyranno', 'Rocket Jumper'].includes(attacker.name)) return foes.length > 0 && foes.every((c) => c.set || c.defensePosition) && !rowOf(other, 'st').some(here);
  if (up(attacker) && attacker.name === 'Dewdark of the Ice Barrier' && monstersOf(own).filter((c) => !c.set).every((c) => levelOf(c) > 0 && levelOf(c) <= 2)) return true;
  if (up(attacker) && pilum(attacker, own)) return true;
  if (up(attacker) && attacker.name === 'Infernity Archer' && !((own && own.hand) || []).filter(Boolean).length) return true;
  if (up(attacker) && attacker.name === 'Cyber Tutu' && foes.length > 0 && foes.every((c) => !c.set && atkOf(c) > atkOf(attacker))) return true;
  if (up(attacker) && attacker.name === 'Shadowslayer' && foes.length > 0 && foes.every((c) => c.set || c.defensePosition)) return true;
  if (up(attacker) && attacker.name === 'Elemental HERO Knospe' && another(own, attacker, 'Elemental HERO')) return true;
  if (up(attacker) && attacker.name === 'The Six Samurai - Yariza' && another(own, attacker, 'Six Samurai', true)) return true;
  if ([own, other].some((b) => upOf(b).some((c) => ['Opti-Camouflage Armor', 'Shooting Star Bow - Ceal'].includes(c.name) && c.equippedTo && sameCopy(c.equippedTo, attacker)))) return true;
  if (up(attacker) && has(attacker, 'Morphtronic') && upOf(own).some((c) => c.name === 'Morphtronic Boarden' && !c.defensePosition)) return true;
  return foes.length > 0 && foes.every((c) => c.set) && [own, other].some((b) => upOf(b).some((c) => GHOSTRICK_FIELDS.includes(c.name)));
}

export function simpleTwice(card, own, other) {
  if (!up(card)) return false;
  // Number C43: every Token its player controls.
  if (card.isToken && upOf(own).some((c) => c.name === 'Number C43: High Manipulator of Chaos' && !c.negated)) return true;
  if ([own, other].some((b) => upOf(b).some((c) => c.name === 'Dragunity Brandistock' && c.equippedTo && sameCopy(c.equippedTo, card)))) return true;
  if (card.name === 'Master Monk' || card.name === 'Twinheaded Beast') return true;
  if (card.name === 'Morphtronic Boomboxen') return !card.defensePosition;
  if (card.name === 'Gladiator Beast Dimacari') return !!card.specialSummoned && has(card.summonedBy || {}, 'Gladiator Beast');
  if (card.name === 'Mermaid Knight') return [own, other].some((b) => upOf(b).some((c) => matchesFilter(c, { names: ['Umi'] })));
  return card.name === 'The Six Samurai - Nisashi' && another(own, card, 'Six Samurai', true);
}

// ---- the battle ----
// Piranha Army: its direct attacks do twice the battle damage.
export const doublesDirect = (attacker) => up(attacker) && attacker.name === 'Piranha Army';
// How many cards this player may keep at the end of their turn (Silent Wobby, Enervating Mist).
// Hieroglyph Lithograph: 7 for the rest of the Duel (duel.locks 'handOfSeven').
export function handLimit(own, other, usual = 6, duel = null, user = null) {
  if (duel && (duel.locks || []).some((l) => l && l.kind === 'handOfSeven' && l.by === user)) usual = Math.max(usual, 7);
  if (upOf(own).some((c) => /The hand size limit of this card's controller becomes 3/i.test(c.desc || ''))) return 3;
  return upOf(other).some((c) => c.name === 'Enervating Mist') ? Math.min(usual, 5) : usual;
}
// Before the protections: an attacker weaker than the monster it ran into is destroyed too.
export function simpleBattle(result, attacker, target, { attackerBoard = null, defenderBoard = null } = {}) {
  // Canyon: a Rock monster in Defense Position was attacked, so its attacker's player takes double.
  if (target && target.race === 'Rock' && (target.set || target.defensePosition) && result.damageToAttacker > 0 && [attackerBoard, defenderBoard].some((b) => upOf(b).some((c) => c.name === 'Canyon'))) {
    result = { ...result, damageToAttacker: result.damageToAttacker * 2, notes: [...(result.notes || []), 'Canyon: the battle damage is doubled.'] };
  }
  // Dragunity Pilum: a direct attack past the opponent's monsters deals half.
  if (!target && attacker && pilum(attacker, attackerBoard) && result.damageToDefender > 0) result = { ...result, damageToDefender: Math.floor(result.damageToDefender / 2), notes: [...(result.notes || []), 'Dragunity Pilum: the battle damage is halved.'] };
  // Ritual Cage: none to its controller from battles with their Ritual Monsters.
  for (const [c, b, key] of [[attacker, attackerBoard, 'damageToAttacker'], [target, defenderBoard, 'damageToDefender']]) {
    if (here(c) && isMonster(c) && /ritual/i.test(`${c.frameType || ''} ${c.type || ''}`) && result[key] && upOf(b).some((s) => s.name === 'Ritual Cage')) result = { ...result, [key]: 0, notes: [...(result.notes || []), 'Ritual Cage: no battle damage.'] };
  }
  // Photon Circle: its controller's battle damage from its battles is halved.
  for (const [c, key] of [[attacker, 'damageToAttacker'], [target, 'damageToDefender']]) if (c && !c.negated && c.name === 'Photon Circle' && result[key]) result = { ...result, [key]: Math.floor(result[key] / 2), notes: [...(result.notes || []), 'Photon Circle: the battle damage is halved.'] };
  // Abrolhos the Megaquake cannot destroy monsters by battle.
  const gentle = (c) => !!c && !c.negated && c.name === 'Blackwing - Abrolhos the Megaquake';
  if (target && gentle(attacker) && result.targetDestroyed) result = { ...result, targetDestroyed: false };
  if (target && gentle(target) && result.attackerDestroyed) result = { ...result, attackerDestroyed: false };
  if (!target || result.attackerDestroyed || target.negated || !(target.set || target.defensePosition)) return result;
  const hits = target.name === 'Des Kangaroo' || (target.name === 'Giant Axe Mummy' && target.set);
  if (!hits || atkOf(attacker) >= defOf(target)) return result;
  return { ...result, attackerDestroyed: true, notes: [...(result.notes || []), `${target.name} destroys ${attacker.name}: its ATK is lower than ${target.name}'s DEF.`] };
}
// Kishido Spirit: no monster of its controller is destroyed by a battle of equal ATKs.
export const kishidoSaves = (attacker, target, own) => !!target && !target.set && !target.defensePosition && atkOf(attacker) === atkOf(target) && upOf(own).some((c) => c.name === 'Kishido Spirit');
export const prisonShields = (own) => upOf(own).some((c) => c.name === 'Clock Tower Prison' && (Number(c.counters) || 0) >= 4);
// D.D. Borderline: no Battle Phase while its controller has no Spell in the graveyard.
export function noBattlePhaseBy(boards = []) {
  return boards.some((b) => b && upOf(b).some((c) => c.name === 'D.D. Borderline') && !(b.graveyard || []).some((c) => c && /Spell/.test(c.type || '') && !isMonster(c)))
    ? "D.D. Borderline: there's no Spell Card in its controller's graveyard, so neither player can conduct their Battle Phase." : null;
}

// ---- what can't be done ----
export function simpleLockProblems(room, user, action) {
  const board = room && user && (user === room.host ? 'hostBoard' : user === room.opponent ? 'guestBoard' : null);
  const out = [];
  if (!board) return out;
  const foe = room[board === 'hostBoard' ? 'guestBoard' : 'hostBoard'];
  const card = action.card || null;
  const duel = room.duel || {};
  if (['normal', 'set'].includes(action.kind) && (!card || isMonster(card)) && upOf(room[board]).some((c) => c.name === 'Boss Rush')) out.push("Boss Rush: you can't Normal Summon or Set.");
  if (action.kind === 'draw' && duel.phase !== 'draw' && upOf(foe).some((c) => c.name === 'Protector of the Sanctuary')) out.push("Protector of the Sanctuary: you can't draw cards except during the Draw Phase.");
  if (action.kind === 'flip' && upOf(foe).some((c) => c.name === 'Ghostrick Night') && BOARDS.some((b) => monstersOf(room[b]).some((c) => !c.set && has(c, 'Ghostrick')))) out.push("Ghostrick Night: you can't Flip Summon.");
  if (action.kind === 'flip' && (duel.locks || []).some((l) => l && l.kind === 'noNormalSummon' && l.source === 'Tour of Doom' && l.turn === duel.turn && l.by === user)) out.push("Tour of Doom: you can't Flip Summon this turn.");
  if (['normal', 'flip'].includes(action.kind) && card && /cannot be Normal Summoned or Flip Summoned unless you have an Archfiend Monster Card/i.test(card.desc || '') && !monstersOf(room[board]).some((c) => !c.set && !sameCopy(c, card) && has(c, 'Archfiend'))) out.push(`${card.name} can't be Normal or Flip Summoned unless you control an Archfiend monster.`);
  const live = [...upOf(room[board]), ...upOf(foe)];
  if (action.kind === 'special') {
    if (card && card.attribute === 'WIND' && live.some((c) => c.name === 'Poisonous Winds')) out.push("Poisonous Winds: WIND monsters can't be Special Summoned.");
    const did = duel.did && duel.did.turn === duel.turn && duel.did[user];
    if (did && did.specialEvents >= 1 && live.some((c) => c.name === 'Scary Moth')) out.push('Scary Moth: each player can only Special Summon once per turn, and you already have.');
    const xyz = (c) => /xyz/i.test(c.type || '');
    if (card && live.some((c) => c.name === 'And the Band Played On') && monstersOf(room[board]).some((c) => !c.set && xyz(c) === xyz(card) && Number(c.level) > 0 && Number(c.levelNow || c.level) === Number(card.level))) out.push(`And the Band Played On: you can't Special Summon a monster with the same ${xyz(card) ? 'Rank' : 'Level'} as one you control.`);
  }
  const noSet = ['set', 'setCard'].includes(action.kind) && (duel.locks || []).find((l) => l && l.kind === 'noSet' && l.turn === duel.turn && l.by === user);
  if (noSet) out.push(`${noSet.source}: you can't Set cards this turn.`);
  const anubis = (action.kind === 'aimGrave' || (action.kind === 'activate' && action.zone === 'graveyard')) && live.some((c) => c.name === 'The End of Anubis' && !c.negated);
  if (anubis) out.push('The End of Anubis: effects that target cards in the graveyard, or activate there, are negated.');
  if (action.kind !== 'activate' || !card) return out;
  const quiet = isMonster(card) && action.effect && ['hand', 'graveyard'].includes(action.zone) && (duel.locks || []).find((l) => l && l.kind === 'noHandGraveMonsters' && l.turn === duel.turn && l.by === user && (!l.phase || l.phase === duel.phase));
  if (quiet) out.push(`${quiet.source}: you can't activate monster effects in the hand or graveyard during this Battle Phase.`);
  const everyone = [...upOf(room[board]), ...upOf(foe)];
  const effect = action.effect;
  if (isMonster(card) && ['LIGHT', 'DARK'].includes(card.attribute) && ['main1', 'main2'].includes(duel.phase) && everyone.some((c) => c.name === "Koa'ki Meiru Doom" && !c.negated)) out.push("Koa'ki Meiru Doom: the effects of LIGHT and DARK monsters that activate during the Main Phase are negated.");
  if (isMonster(card) && action.zone === 'graveyard' && !has(card, "Gravekeeper's") && everyone.some((c) => c.name === "Gravekeeper's Shaman" && !c.negated)) out.push("Gravekeeper's Shaman: monster effects that activate in the graveyard are negated.");
  if (/Spell/.test(card.type || '') && card.race === 'Field' && everyone.some((c) => c.name === 'Necrovalley') && upOf(foe).some((c) => c.name === "Gravekeeper's Shaman" && !c.negated)) out.push("Gravekeeper's Shaman: you can't activate Field Spell Cards while \"Necrovalley\" is on the field.");
  if (isMonster(card) && effect && !card.exists) {
    // A Summon by its own procedure (Cyber Dragon) isn't an effect that activates.
    const fromHand = action.zone === 'hand' || (!action.zone && (effect.from || []).length > 0 && effect.from.every((z) => z === 'hand'));
    const procedure = (effect.steps || []).some((st) => st.to === 'field' && st.pick && st.pick.self) && !/:/.test(effect.text || '');
    const stop = fromHand && !procedure && everyone.find((c) => c.name === 'Mind Drain' || c.name === "Tyrant's Tirade");
    if (stop) out.push(`${stop.name}: effects of monsters in the hand can't be activated.`);
  }
  const overfiend = isMonster(card) && effect && card.exists && action.zone !== 'hand' && action.zone !== 'graveyard' && upOf(foe).find((c) => c.name === 'Number C65: King Overfiend' && (c.xyzMaterials || []).some((x) => x && x.name === 'Number 65: Djinn Buster'));
  if (overfiend) out.push(`${overfiend.name}: your opponent's Effect Monsters can't activate their effects.`);
  if (isMonster(card) && effect && card.exists && action.zone !== 'hand' && action.zone !== 'graveyard' && everyone.some((c) => c.name === "Tyrant's Tirade")) out.push("Tyrant's Tirade: effects of monsters on the field can't be activated.");
  if (effect && (effect.steps || []).some((st) => st.cost && st.discard) && everyone.some((c) => c.name === 'Goblin of Greed')) out.push("Goblin of Greed: neither player can activate an effect by discarding.");
  const spellTrap = !isMonster(card) && /Spell|Trap/.test(card.type || '');
  if (spellTrap && /Spell/.test(card.type) && !((foe && foe.hand) || []).filter(Boolean).length && upOf(foe).some((c) => c.name === 'Mechanical Hound')) out.push("Mechanical Hound: your opponent has no cards in their hand, so you can't activate Spell Cards.");
  if (spellTrap && upOf(foe).some((c) => c.name === 'Naturia Bamboo Shoot' && c.tributeSummoned && (c.tributes || []).some((t) => String(t.name || '').includes('Naturia')))) out.push("Naturia Bamboo Shoot: you can't activate Spell or Trap Cards.");
  const traps = /Trap/.test(card.type || '') && !isMonster(card) && (duel.locks || []).find((l) => l && l.kind === 'noTraps' && l.turn === duel.turn && (l.both || l.by === user) && (!l.phase || l.phase === duel.phase) && (!l.race || l.race === card.race));
  if (traps) out.push(`${traps.source || 'A card'}: you can't activate ${traps.race ? `${traps.race} ` : ''}Trap Cards${traps.phase ? ' during this Battle Phase' : ' this turn'}.`);
  const fields = spellTrap && /Spell/.test(card.type) && card.race === 'Field' && !(action.effect && card.exists && !card.set) && (duel.locks || []).find((l) => l && l.kind === 'noFieldSpells' && l.turn === duel.turn);
  if (fields) out.push(`${fields.source || 'A card'}: Field Spell Cards can't be activated this turn.`);
  const spells = spellTrap && /Spell/.test(card.type) && (duel.locks || []).find((l) => l && l.kind === 'noSpells' && l.turn === duel.turn && (l.both || l.by === user));
  if (spells) out.push(`${spells.source || 'A card'}: you can't activate Spell Cards this turn.`);
  if (/Trap/.test(card.type || '') && !isMonster(card) && everyone.some((c) => c.name === 'Photon Cerberus' && c.summonedTurn === duel.turn && !c.specialSummoned)) out.push('Photon Cerberus was Normal Summoned this turn: neither player can activate Trap Cards.');
  if (isMonster(card) && action.effect && action.effect.trigger === 'flip' && BOARDS.some((b) => upOf(room[b]).some((c) => c.name === 'Royal Command'))) out.push("Royal Command: Flip monsters' effects can't be activated.");
  if (isMonster(card) && action.effect && action.effect.trigger === 'flip' && BOARDS.some((b) => upOf(room[b]).some((c) => c.name === 'Fiend Skull Dragon'))) out.push("Fiend Skull Dragon negates Flip monsters' effects.");
  return out;
}
