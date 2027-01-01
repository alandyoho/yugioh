import { madeWithDjinn, DISSERERE } from './ritual-grants.js';
import { sameCopy, isIt, hasIt, copyKey } from './copies.js';
import { simpleAttackProblems, simpleDirect, notTargeted, notTargetedBy, simpleBattle, kishidoSaves, prisonShields, noBattlePhaseBy, doublesDirect } from './simple-rules.js';
import { matchesFilter, isEffectMonster, inGroup, geminiWaiting } from './card-actions.js';
import { shieldFor, vanishes, noDamageBattle, safeZoneOn } from './shields.js';
import { forcedTargetProblem, mustAttack } from './forced-attacks.js';
export { mustAttack };
import { countdownLabel } from './countdowns.js';
import { lastingAttackProblems, lastingPiercing, lastingDirect, lastingProtection } from './lasting-rules.js';
import { asWorn } from './worn.js';
// Restrictions: what a card says can't (or can) happen, read from its text, and checks the duel
// screen and the server use with them.
//
// Read strictly, as card-actions.js is: a sentence counts only when the whole of it matches a
// known wording, so "While you control a Token, this card cannot be destroyed by battle" (which
// depends on the board) or "Once per turn, this card cannot be destroyed by battle" (which needs
// counting) stays the player's call.
//
// Light checking, like the rest of the app: a move a restriction forbids is explained and asked
// about, not refused, since another card can change what's allowed. Battle outcomes (a monster
// that can't be destroyed by battle, piercing damage, no battle damage) are applied as worked out.
//
// Kinds of restriction a card can have (restrictionsOf):
//   cannotAttack                 This card cannot attack.
//   cannotAttackTurnSummoned     Cannot attack the turn it is (Normal/Special) Summoned.
//   cannotAttackTurnSpecial      Cannot attack the turn it is Special Summoned (this way): Hieratic
//                                Dragon of Tefnuit (any Special Summon, card.specialSummoned).
//   cannotAttackAfterEffect      This card cannot attack the turn you activate this effect.
//   cannotAttackDirectly         This card cannot attack your opponent directly.
//   canAttackDirectly            This card can attack your opponent directly.
//   othersCannotAttack           Other monsters you control cannot declare an attack.
//   cannotBeAttacked             Your opponent cannot target this card for attacks.
//   indestructibleByBattle       This card cannot be destroyed by battle.
//   piercing                     If this card attacks a Defense Position monster, inflict piercing battle damage.
//   noBattleDamage               You take no battle damage from battles involving this card.
//   reflectBattleDamage          Your opponent takes the battle damage you would have taken from its battles.
//   cannotNormalSummon           Cannot be Normal Summoned/Set. (A Special Summon is the only way.)
//   cannotNormalSet              Requires 3 Tributes to Normal Summon (cannot be Normal Set).
//   cannotSpecialSummon          Cannot be Special Summoned.
//   onlySummonedBy               Must be Fusion Summoned (or Special Summoned by its own effect, with a
//                                named card) and cannot be Special Summoned by other ways: { method, name }.
//   cannotSpecialSummonFrom      Cannot be Special Summoned from the Deck / Graveyard: ['deck'] or ['graveyard'].
//   untargetable                 Neither player (or: your opponent) can target this card with card effects: 'both' or 'opponent'.
//   neitherPlayerSpecialSummons  Neither player can Special Summon monsters (while it's face-up).
//   locksWhenUsed                Using this card (or its effect) stops you, for the rest of the turn:
//                                ['noBattlePhase'], ['noSpecialSummon'] and/or ['noSummon'] (no Normal, Flip or
//                                Special Summons; Setting is allowed).
//   indestructibleByBattleOnce   Once per turn, this card cannot be destroyed by battle. (card.battleSavedTurn
//                                records the turn it was used; battleWrite sets it.)
//   noNormalSummon               Cannot be Normal Summoned (it can still be Set): with a condition, "unless ...".
//   Cards that affect others, while face-up on the field:
//   opponentMonstersCannotAttack Your opponent's monsters cannot declare an attack (Swords of Revealing Light).
//   controllerNoBattleDamage     You take no battle damage (Spirit Barrier, while you control a monster).
//   noDamageFromAttackers        You take no battle damage from attacking monsters (Tornado Wall).
//   attractsAttacks              Your opponent's monsters can only attack this one (Hamon, in Defense Position).
//   shieldsMonsters              Face-up monsters are unaffected by other Spell or Trap Cards: { kinds, whose:
//                                'own' (Tyrant's Temper: the monsters its controller owns) | 'all', nonEffect (Non-Spellcasting
//                                Area: only monsters that aren't Effect Monsters) }.
//   unaffectedBy                 This card is unaffected by Spell (and/or Trap) effects: ['spell'], ['trap'] or both.
//
// A restriction can hold only while something is true on the board ("While you control a Token, this
// card cannot be destroyed by battle"): rulesOf gives it with its condition (CONDITIONS), and
// inPlay(card, { own, other }) gives what holds now, from the boards of the card's controller
// (own) and the other player. Without boards only the unconditional ones apply.

const clean = (s) => s.trim().replace(/\s+/g, ' ').replace(/\.\)?$/, '').replace(/^\(/, '');

// Sentences of a card's text (an Xyz, Fusion or Synchro Monster's material line is left out).
function sentencesOf(card) {
  const text = String((card && card.desc) || '')
    // Number C73: only while it has that material (shields.js).
    .replace(/If this card has "Number 73: Abyss Splash" as (?:an )?Xyz Material, it gains this effect\.\s*● This card cannot be destroyed by card effects\./, '')
    // Numbers 13 and 31: "While you control "X", this card gains these effects. ● ... ● ...": each with its condition.
    .replace(/While you control ("[^"]+"), this card gains these effects\.\s*● This card cannot be destroyed by battle or by card effects while it has Xyz Material\.\s*● Your opponent takes any battle damage you would have taken from attacks on this card\./,
      (all, name) => `While you control ${name} and this card has Xyz Material, this card cannot be destroyed by battle or card effects. While you control ${name}, your opponent takes any battle damage you would have taken from battles involving this card.`);
  const lines = text.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
  const isExtra = /Fusion|Synchro|XYZ|Xyz/.test((card && card.type) || '');
  const body = isExtra && lines.length > 1 ? lines.slice(1) : lines;
  // Split on ". " outside quotes.
  const out = [];
  for (const line of body) {
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      cur += ch;
      if (ch === '"') quoted = !quoted;
      // A bracketed note ends a sentence too: '(You do not use "Polymerization".) Cannot be destroyed by battle.'
      const noteEnds = ch === ')' && line[i - 1] === '.' && /^(?: [A-Z●"(]|$)/.test(line.slice(i + 1, i + 3));
      if (!quoted && ((ch === '.' && (line[i + 1] === ' ' || i === line.length - 1)) || noteEnds)) {
        out.push(cur);
        cur = '';
      }
    }
    if (cur.trim()) out.push(cur);
  }
  return out.map(clean).filter(Boolean);
}

// [kind, wording, value]: value is true unless given.
// 'Spell' -> ['spell'], 'Spell/Trap' -> ['spell', 'trap'].
const kindsOf = (words) => ['spell', 'trap'].filter((k) => new RegExp(k, 'i').test(words));

const WORDINGS = [
  ['cannotAttack', /^(?:This (?:face-up )?card|This monster) cannot (?:declare an )?attack$/i],
  ['cannotAttackTurnSummoned', /^(?:This card )?(?:cannot|can't) attack (?:during )?the turn (?:it is|it was|this card is|this card was) (?:Normal |Special |Flip )?Summoned$/i],
  // Armor Exe: "This card cannot attack in the same turn it is Normal Summoned, Flip Summoned, or Special Summoned."
  // Kuraz the Light Monarch: "This card cannot attack during the turn it is Normal or Special Summoned."
  ['cannotAttackTurnSummoned', /^This card cannot attack (?:in the same turn|during the turn|the turn) it is (?:Normal Summoned, Flip Summoned,? or Special Summoned|Normal or Special Summoned)$/i],
  ['cannotAttackTurnSpecial', /^This card cannot attack (?:in the same turn|during the turn|the turn) it is Special Summoned(?: this way| by this effect)?$/i],
  ['cannotAttackAfterEffect', /^(?:This card cannot (?:declare an )?attack (?:during )?the turn (?:you activate this effect|this effect is activated|you activate this card's effect)|If you activate this effect, this card cannot (?:declare an )?attack (?:during )?this turn)$/i],
  ['cannotAttackDirectly', /^(?:This card )?cannot attack (?:your opponent )?directly$/i],
  ['canAttackDirectly', /^(?:This card |it )?can attack (?:your opponent )?directly$/i],
  // Old wording (Leghul, Ooguchi, Queen's Double, Rainbow Flower): "This monster may attack your
  // opponent's Life Points directly."
  ['canAttackDirectly', /^This (?:monster|card) (?:may|can) attack (?:your opponent's Life Points|your opponent) directly$/i],
  ['canAttackDirectly', /^This card can attack your opponent's Life Points directly even if there is a monster on your opponent's side of the field$/i],
  ['canAttackDirectly', /^This monster attacks your opponent's Life Points directly$/i],
  // Asura Priest, Berserk Dragon, Ultimate Tyranno: "This card can attack all monsters your opponent
  // controls once each." (attacksAllowed, attackProblems).
  ['attacksTwice', /^This card can attack twice during (?:each|the same) Battle Phase$/i],
  ['attacksAllOnce', /^This card can attack all monsters your opponent controls,? once each$/i],
  // Elemental HERO Wildedge.
  ['attacksAllOnce', /^This card can attack every monster your opponent controls \(one attack on each monster per Battle Phase\)?$/i],
  // Blackwing Armed Wing (its 500 ATK: stat-rules.js BATTLE_RULES).
  ['piercing', /^If this card attacks a Defense Position monster, it gains 500 ATK during the Damage Step only, also inflict piercing battle damage to your opponent$/i],
  ['othersCannotAttack', /^Other monsters you control cannot (?:declare an )?attack$/i],
  ['cannotBeAttacked', /^(?:Your opponent's monsters cannot target this card for attacks|this card cannot be attacked|Your opponent cannot target this card for attacks|Your opponent cannot select this card as an attack target|Monsters your opponent controls cannot target this card for attacks|This card cannot be (?:targeted for|selected as an) attacks?(?: target)?)$/i],
  ['indestructibleByBattle', /^(?:This card )?(?:cannot|can't) be destroyed by battle(?: or (?:by )?(?:card effects|Spell\/Trap effects?))?$/i],
  // Tiras, Neos Wiseman: "This card cannot be destroyed by card effects"; Red Nova Dragon: "by an
  // opponent's card effects"; Exodia Necross: "by battle or Spell/Trap effect". Destroy steps skip it.
  ['indestructibleByEffects', /^(?:This card )?(?:cannot|can't) be destroyed by (?:battle or (?:by )?)?((?:an |your )?opponent's )?(card effects|Spell\/Trap effects?)$/i, (m) => (m[1] ? 'opponent' : /Spell/i.test(m[2]) ? 'spellTrap' : 'any')],
  // Fusion Sword Murasame Blade.
  ['indestructibleByEffects', /^While equipped to a monster, this card cannot be destroyed by card effects$/i, () => 'any'],
  ['indestructibleByBattleOnce', /^(?:Once per turn, this card cannot be destroyed by battle|The first time this card would be destroyed by battle each turn, it is not destroyed)$/i],
  // Stardust Xiaolong.
  ['indestructibleByBattleOnce', /^Once per turn, if this card would be destroyed by battle, it is not destroyed$/i],
  // Number 54: Lion Heart.
  ['echoBattleDamage', /^When you take battle damage from battles involving this card: Inflict damage to your opponent equal to the amount of battle damage you took$/i, () => 'always'],
  // Reaper on the Nightmare.
  ['indestructibleByBattle', /^This card is not destroyed as a result of battle$/i],
  // Red Screen.
  ['opponentMonstersCannotAttack', /^Your opponent's monsters cannot declare attacks$/i],
  ['noNormalSummon', /^Cannot be Normal Summoned$/i],
  // Mystic Swordsman LV4: "Cannot be Normal Summoned (but can be Normal Set)."
  ['noNormalSummon', /^Cannot be Normal Summoned \(but can be Normal Set\)?$/i],
  ['opponentMonstersCannotAttack', /^Your opponent's monsters cannot declare an attack$/i],
  ['controllerNoBattleDamage', /^You take no battle damage$/i],
  // Stone Statue of the Aztecs: "Double any Battle Damage your opponent takes when they attack this monster."
  ['doublesDamageWhenAttacked', /^If this card is attacked, any battle damage your opponent takes from that battle is doubled$/i],
  ['doublesDamageWhenAttacked', /^Double any Battle Damage your opponent takes when they attack this monster$/i],
  // Number 62: "Any battle damage this card inflicts to your opponent is halved unless it has "X" as Xyz Material."
  ['halvesDamage', /^Any battle damage this card inflicts to your opponent is halved unless it has "([^"]+)" as Xyz Material$/i, (m) => m[1]],
  // The Sanctuary in the Sky: "Battle damage to the controller of a Fairy monster from a battle involving that monster becomes 0."
  // Shadowknight Archfiend: "The Battle Damage this card inflicts to your opponent is halved."
  ['halvesDamage', /^The Battle Damage this card inflicts to your opponent(?:'s Life Points)? is halved$/i, () => '(none)'],
  // Phantom of Chaos: "Your opponent takes no battle damage from attacks involving this card."
  // Gyaku-Gire Panda, Koitsu.
  ['piercing', /^When (?:this card|it) attacks with an ATK that is higher than the DEF of (?:your opponent's|a) Defense Position monster, inflict the difference as Battle Damage to your opponent's Life Points$/i],
  // Cloudian - Ghost Fog.
  ['noBattleDamageAny', /^All Battle Damage to either player from a battle involving this monster becomes 0$/i],
  ['foeNoBattleDamage', /^Your opponent takes no battle damage from (?:attacks|battles) involving this card$/i],
  // Exploder Dragon, Barbaros Ür.
  ['noBattleDamageEither', /^Neither player takes any battle damage from attacks involving this attacking card$/i],
  ['foeNoBattleDamage', /^If this card attacks or is attacked, your opponent takes no battle damage$/i],
  // The Familiar-Possessed: piercing once Summoned by their own effect.
  ['piercingIfOwn', /^If this card was Special Summoned by this effect and attacks a Defense Position monster, inflict piercing Battle Damage to your opponent$/i],
  ['piercingIfOwn', /^If this card Special Summoned by its own effect attacks a Defense Position monster, inflict piercing battle damage$/i],
  // Crystal Beast Amethyst Cat (its direct attack is its effect).
  ['directHalf', /^This card can attack your opponent directly, but when it uses this effect, any Battle Damage it inflicts to your opponent is halved$/i],
  ['fairyNoBattleDamage', /^Battle damage to the controller of a Fairy(?:-Type)? monster from a battle involving that monster becomes 0$/i],
  ['noDamageFromAttackers', /^You take no battle damage from attacking monsters$/i],
  ['attractsAttacks', /^(?:Monsters your opponent controls|Your opponent) cannot target monsters for attacks, except this one$/i],
  // Miracle Flipper.
  ['attractsAttacks', /^Your opponent cannot select another face-up monster as an attack target$/i, () => 'faceUp'],
  ['piercing', /^(?:If this card attacks a Defense Position monster, inflict (?:piercing )?battle damage(?: to your opponent)?|During battle between this attacking card and a Defense Position monster whose DEF is lower than the ATK of this card, inflict the difference as Battle Damage to your opponent|This card inflicts piercing battle damage(?: to your opponent)?)$/i],
  // Number 92: Heart-eartH Dragon: "your opponent takes any battle damage you would have taken from
  // battles involving this card".
  ['reflectBattleDamage', /^(?:Y|y)our opponent takes (?:any|all) battle damage (?:that )?you would have taken from (?:battles|a battle) involving this card(?: instead)?$/i],
  // Relinquished (while it has a monster equipped), Number C96: the damage you take, your opponent takes too.
  ['echoBattleDamage', /^While equipped with that monster, any battle damage you take from battles involving this card inflicts equal effect damage to your opponent$/i, () => 'equipped'],
  // Chthonian Soldier.
  ['echoBattleDamage', /^When this card is destroyed by an opponent's attacking monster and sent to the Graveyard, the Battle Damage you took from this battle is also inflicted to your opponent$/i, () => 'destroyed'],
  ['echoBattleDamage', /^all battle damage you take from battles involving this card is also inflicted to your opponent$/i, () => 'always'],
  // Silent Swordsman LV5: only the opponent's.
  ['unaffectedByOpponent', /^(?:This card is )?unaffected by your opponent's (Spell|Trap|Spell\/Trap|card) effects$/i, (m) => (/card/i.test(m[1]) ? ['spell', 'trap', 'monster'] : kindsOf(m[1]))],
  ['noBattleDamage', /^(?:You take no battle damage from (?:battles|attacks) involving this card|Battle damage to you from battles involving this card is 0|Any battle damage you take from battles involving this card becomes 0|Battle Damage to this card's controller from a battle involving this card becomes 0)$/i],
  ['cannotNormalSummon', /^(?:This (?:card|monster) )?(?:cannot|can't) be Normal Summoned(?:\/| or )Set$/i],
  ['cannotNormalSet', /^Requires \d+ (?:"[^"]+" )?Tributes? to Normal Summon \(cannot be Normal Set\)?$|^(?:This card )?cannot be Normal Set$/i],
  ['cannotSpecialSummon', /^(?:This (?:card|monster) )?(?:cannot|can't) be Special Summoned$/i],
  // Only one way to Special Summon it: "Must be Fusion Summoned and cannot be Special Summoned by
  // other ways" (Elemental HERO Flame Wingman), "Must be Special Summoned with "Dark Fusion" ...",
  // "Must be Special Summoned by its own effect ...", "This card cannot be Special Summoned except
  // with "Cyber Laser Dragon" ..." / "except by the effect of "...""): { method, name }.
  ['onlySummonedBy', /^(?:This card )?(?:Must be (Fusion|Synchro|Xyz|Ritual) Summoned(?: with the above (?:Fusion )?Materials?(?: Monsters)?)?,? and cannot be Special Summoned by other ways|Must be Special Summoned (?:with|by) ("[^"]+"|its own effect),? and cannot be Special Summoned by other ways|(?:This card )?cannot be Special Summoned,? except (?:with|by the effect of|by) ("[^"]+"|its own effect))$/i,
    (m) => { const how = m[1] ? m[1].toLowerCase() : null; const by = m[2] || m[3]; return how ? { method: how } : /own effect/i.test(by) ? { method: 'own' } : { method: 'named', name: by.replace(/"/g, '') }; }],
  // Dark Paladin, Elemental HERO Nova Master: "Must be Fusion Summoned.", with nothing after it.
  ['onlySummonedBy', /^(?:This card )?Must be (Fusion|Synchro|Xyz|Ritual) Summoned$/i, (m) => ({ method: m[1].toLowerCase() })],
  // Cyberdark Dragon, Ultimate Axon Kicker, Ally of Justice Field Marshal; Evil HERO Malicious Fiend, Masked HERO Acid.
  ['onlySummonedBy', /^This (?:card|monster) (?:cannot be Special Summoned except by|can only be Special Summoned by) (Fusion|Synchro) Summon(?: \(from the Extra Deck\)?)?$/i, (m) => ({ method: m[1].toLowerCase() })],
  ['onlySummonedBy', /^Must be Special Summoned by a (\w+)-Type Xyz Monster's effect in your possession,? and cannot be Special Summoned by other ways$/i, (m) => ({ method: 'viaXyz', race: m[1] })],
  ['onlySummonedBy', /^Must be Special Summoned with "([^"]+)"$/i, (m) => ({ method: 'named', name: m[1] })],
  // White Dragon Ninja, Hazy Flame Peryton, Flying Fortress SKY FIRE: only by such a card's effect, from
  // anywhere. Vennominaga, Phoenixian Cluster Amaryllis: that card's effect, or its own.
  ['onlySummonedBy', /^(?:This card )?cannot be Special Summoned,? except (?:with|by) (?:a|an) "([^"]+)" (?:card|monster)'s effect$/i, (m) => ({ method: 'via', name: m[1] })],
  ['onlySummonedBy', /^(?:This card )?cannot be Special Summoned,? except with the effect of "([^"]+)"$/i, (m) => ({ method: 'via', name: m[1] })],
  // Fushioh Richie: Great Dezard's own effect Tributes it (batch127-top.js).
  ['onlySummonedBy', /^This card can only be Special Summoned from your hand or your Deck by Tributing 1 "([^"]+)" that has fulfilled the condition$/i, (m) => ({ method: 'via', name: m[1] })],
  ['onlySummonedBy', /^Must first be Special Summoned with "([^"]+)" and cannot be Special Summoned by other ways except by its own effect$/i, (m) => ({ method: 'via', name: m[1], own: true })],
  ['onlySummonedBy', /^(?:This card )?cannot be Special Summoned,? except with its own effect or with "([^"]+)"$/i, (m) => ({ method: 'via', name: m[1], own: true })],
  ['cannotSpecialSummonFrom', /^(?:This card )?cannot be Special Summoned from the (Deck|Graveyard|GY)$/i, (m) => [/deck/i.test(m[1]) ? 'deck' : 'graveyard']],
  // Felgrand Dragon.
  ['cannotSpecialSummonFrom', /^Cannot be Special Summoned except from the (?:Graveyard|GY), and only if it was sent there from the field$/i, () => ['hand', 'deck', 'banished', 'graveUnlessField']],
  // The Big Saturn.
  ['cannotSpecialSummonFrom', /^(?:This card )?cannot be Special Summoned from the hand or (?:the )?Deck$/i, () => ['hand', 'deck']],
  // Darklord Asmodeus: "Cannot be Special Summoned from the Deck or Graveyard."
  ['cannotSpecialSummonFrom', /^(?:This card )?cannot be Special Summoned from the Deck or (?:the )?(?:Graveyard|GY)$/i, () => ['deck', 'graveyard']],
  ['untargetable', /^(?:Neither player can|Your opponent (?:cannot|can't)) target this card with card effects$|^This card cannot be targeted by (?:your opponent's )?card effects$/i, (m) => (/opponent/i.test(m[0]) ? 'opponent' : 'both')],
  ['neitherPlayerSpecialSummons', /^Neither player can Special Summon(?: monsters)?$/i],
  // Horus the Black Flame Dragon LV4/LV6/LV8 and the like: "Control of this face-up card cannot switch."
  ['controlCannotSwitch', /^Control of this (?:face-up )?card cannot (?:switch|change|be switched|be changed)$/i],
  // Mataza the Zapper, Botanical Lion, Blindly Loyal Goblin.
  ['controlCannotSwitch', /^(?:Control of this face-up card on the field cannot switch|As long as this card remains face-up on the field, control of this card cannot switch)$/i],
  // The Last Warrior from Another Planet: no Normal, Flip or Special Summons (Sets are fine).
  ['neitherPlayerSummons', /^Neither player can Summon monsters$/i],
  // Vanity's Ruler.
  ['opponentNoSpecialSummon', /^Your opponent (?:cannot|can't) Special Summon(?: monsters)?$/i],
  // Majesty's Fiend.
  ['noMonsterEffects', /^Neither player can activate monster effects$/i],
  // Photon Thrasher.
  // Cave Dragon: "This card cannot declare an attack unless you control another Dragon-Type monster."
  ['attackNeedsRace', /^This card cannot declare an attack unless you control another ([A-Z][A-Za-z -]+?)(?:-Type)? monster$/i, (m) => m[1]],
  ['cannotAttackWithOthers', /^Cannot attack if you control another monster$/i],
  // Marauding Captain: "Your opponent cannot target Warrior monsters for attacks, except this one."
  // Magician's Valkyria: "Monsters your opponent controls cannot target face-up Spellcaster-Type monsters for attacks, except this one."
  ['attractsTypeAttacks', /^(?:Your opponent|Monsters your opponent controls|Your opponent's monsters) (?:cannot|can't) target (?:face-up )?([A-Za-z]+)(?:-Type)? monsters for attacks, except this one$/i, (m) => m[1]],
  // King Dragun: "Your opponent cannot target Dragon monsters with card effects."
  ['shieldsTypeFromTargets', /^Your opponent (?:cannot|can't) target ([A-Za-z]+)(?:-Type)? monsters with card effects$/i, (m) => m[1]],
  // Synchro Material limits: Ronintoadin; Debris Dragon ("except for the Synchro Summon of a Dragon
  // monster"); Quickdraw Synchron ("... of a monster that lists a "Synchron" Tuner as material").
  // Majestic Dragon, Blackwing - Breeze: "... of a "Majestic" monster" ({ archetype }); Torapart: "...
  // of a Warrior-Type Synchro Monster"; Blackwing - Vayu: "This face-up card on the field cannot ...".
  ['noSynchroMaterial', /^(?:This (?:face-up )?card(?: on the field)? )?(?:Cannot|cannot|can't) be used as (?:a )?Synchro Material(?: Monster)?(?:, except for the Synchro Summon of (?:a|an) (?:([A-Za-z]+(?:-Warrior|-Beast)?)(?:-Type)? (?:Synchro )?(?:monster|Monster)|"([^"]+)" (?:Synchro )?(?:monster|Monster)|monster that lists (?:a|an) "([^"]+)" Tuner as material))?$/i, (m) => (m[1] ? { race: m[1] } : m[2] ? { archetype: m[2] } : m[3] ? { listsTuner: m[3] } : true)],
  // Gladiator Beast Tygerius: "This card cannot be used as a Fusion Material Monster."
  ['noFusionMaterial', /^(?:This card )?(?:Cannot|cannot|can't) be used as (?:a )?Fusion Material(?: Monster)?$/i, () => true],
  // The Dustons: "Cannot be used as a Fusion, Synchro, or Xyz Material for a Summon."
  ['noAnyMaterial', /^(?:This card )?(?:Cannot|cannot|can't) be used as (?:a )?Fusion, Synchro, or Xyz Material(?: for a Summon)?$/i, () => true],
  // Vampire Duke, Garbage Lord: "..., except for the Xyz Summon of a DARK monster" ({ attribute }).
  // Heroic Challenger - Double Lance: "... of a Warrior-Type monster"; Constellar Siat: "... of a "Constellar" monster".
  // Coach Captain Bearman.
  ['noXyzMaterial', /^This card cannot be used as an Xyz Material for an Xyz Summon, except for the Xyz Summon of a (FIRE) (Warrior)-Type monster$/i, (m) => ({ attribute: m[1], race: m[2] })],
  ['noXyzMaterial', /^(?:This card )?(?:Cannot|cannot|can't) be used as (?:an )?Xyz Material(?: for an Xyz Summon)?(?:, except for the Xyz Summon of (?:a|an) (?:(DARK|LIGHT|EARTH|WATER|FIRE|WIND) monster|([A-Za-z]+)(?:-Type)? monster|"([^"]+)" monster))?$/i, (m) => (m[1] ? { attribute: m[1] } : m[2] ? { race: m[2] } : m[3] ? { archetype: m[3] } : true)],
  // Arcana Force 0 - The Fool: only a card effect changes it to Defense Position.
  ['noDefenseChange', /^This card cannot be changed to Defense Position(?:, except (?:with|by) a card effect)?$/i],
  ['unaffectedBy', /^This card is unaffected by (Spell|Trap|Spell\/Trap|Spell and Trap) effects$/i, (m) => kindsOf(m[1])],
  // Deepsea Warrior: "unaffected by any Spell Cards"; Ultimate Insect LV1: "by the effects of Spell Cards";
  // Gravekeeper's Heretic: "by all other card effects".
  ['unaffectedBy', /^This card(?: on the field)? is unaffected by (?:any|the effects of) (Spell|Trap) Cards$/i, (m) => kindsOf(m[1])],
  ['unaffectedBy', /^This card(?: on the field)? is unaffected by all other card effects$/i, () => ['spell', 'trap', 'monster']],
  // Shadow Vampire, Gimmick Puppet Dreary Doll: "Cannot be used as material for an Xyz Summon, except ...".
  ['noXyzMaterial', /^Cannot be used as material for an Xyz Summon(?:, except for the Xyz Summon of (?:a|an) (?:(DARK|LIGHT|EARTH|WATER|FIRE|WIND)|"([^"]+)") monster)?$/i, (m) => (m[1] ? { attribute: m[1] } : m[2] ? { archetype: m[2] } : true)],
  // Trust Guardian.
  ['noSynchroMaterial', /^This card cannot be used as a Synchro Material Monster, except for the Synchro Summon of a Level (\d+) or higher Synchro Monster$/i, (m) => ({ levelMin: Number(m[1]) })],
  // Scrap Chimera (its other half is otherMaterialProblems).
  ['noSynchroMaterial', /^This card cannot be used as a Synchro Material Monster, except for the Synchro Summon of a "([^"]+)" monster, and all other Synchro Material Monsters must also be "[^"]+" monsters$/i, (m) => ({ archetype: m[1] })],
  ['shieldsMonsters', /^All face-up monsters on the field that you own are unaffected by other (Spell|Trap|Spell\/Trap) Cards$/i, (m) => ({ kinds: kindsOf(m[1]), whose: 'own' })],
  ['shieldsMonsters', /^All face-up monsters, except for Effect Monsters, are unaffected by other (Spell|Trap|Spell\/Trap) effects$/i, (m) => ({ kinds: kindsOf(m[1]), whose: 'all', nonEffect: true })],
  ['locksWhenUsed', /^You cannot conduct your Battle Phase (?:during )?the turn you activate this (?:card|effect)$/i, () => ['noBattlePhase']],
  ['locksWhenUsed', /^You cannot Special Summon(?: monsters)? (?:during )?the turn you activate this (?:card|effect)(?:, except by the effect of "[^"]+")?$/i, () => ['noSpecialSummon']],
  // Scapegoat: "You cannot Summon other monsters the turn you activate this card (but you can Normal Set)."
  ['locksWhenUsed', /^You cannot Summon other monsters (?:during )?the turn you activate this card(?: \(but you can (?:Normal )?Set\))?$/i, () => ['noSummon']],
];

// Conditions a restriction can depend on: [wording before the restriction, condition].
// A condition: { token } you control a Token · { another, named } you control another monster
// (whose name includes named) · { tuner } a face-up Tuner · { noMaterial } this card has no Xyz
// Material · { defense } this card is in face-up Defense Position · { anyMonster } you control a
// monster · { fieldHas } that card is face-up on the field · { youControl } you control that card
// face-up · { foeNoST } your opponent's Spell & Trap Zone is empty · { opponentNoToons } your opponent controls no face-up Toon monster · { not: condition }.
const CONDITIONS = [
  // Cactus Bouncer: on either side.
  [/^While another ([A-Z][a-z]+)(?:-Type)? monster is on the field, /, (m) => ({ raceElsewhere: m[1] })],
  [/^While you control a Token, /i, () => ({ token: true })],
  // Number 82: Heartlandraco: "While you control a face-up Spell, your opponent cannot target this card for attacks".
  [/^While you control a face-up (Spell|Trap)(?: Card)?, /i, (m) => ({ faceUpKind: m[1] })],
  // Ultimate Insect LV1: "While this card is on the field, it is unaffected by ...".
  [/^While this card is on the field, (?=it )/i, () => null],
  // The Unhappy Girl: "While this card is in face-up Attack Position on the field, ...".
  [/^While this card is in face-up Attack Position on the field, /i, () => ({ attack: true })],
  // Rocket Warrior: "During your Battle Phase, this card cannot be destroyed by battle": when it attacks.
  [/^During your Battle Phase, /i, () => ({ attacking: true })],
  [/^(?:If|While) you control another "([^"]+)" monster, /i, (m) => ({ another: true, named: m[1] })],
  [/^(?:If|While) you control another monster, /i, () => ({ another: true })],
  // Soul-Absorbing Bone Tower, Solar Flare Dragon: "If you control another Zombie-Type monster, ".
  [/^(?:If|While) you control another ([A-Z][a-z]+(?:-[A-Z][a-z]+)?)(?:-Type)? monster, /, (m) => ({ another: true, race: m[1].replace(/-Type$/, '') })],
  [/^(?:If|While) you control a face-up Tuner monster, /i, () => ({ tuner: true })],
  [/^(?:If|While) this card has no Xyz Materials?, /i, () => ({ noMaterial: true })],
  [/^While this card is in face-up Defense Position, /i, () => ({ defense: true })],
  [/^While this card is in face-up Attack Position, /i, () => ({ attack: true })],
  [/^While you control a monster, /i, () => ({ anyMonster: true })],
  [/^While you control "([^"]+)" and this card has Xyz Material, /i, (m) => ({ all: [{ youControl: m[1] }, { not: { noMaterial: true } }] })],
  [/^While you control "([^"]+)", (?=your opponent takes any battle damage)/i, (m) => ({ youControl: m[1] })],
  // Alien Infiltrator: nothing of the opponent's in its column (their zone 6 - index faces it).
  [/^If no Spell, Trap or Monster Card on your opponent's side of the field is in the same column as this card, /i, () => ({ emptyColumn: true })],
  [/^While you control "([^"]+)" and your opponent controls no Toon monsters, /i, (m) => ({ all: [{ youControl: m[1] }, { opponentNoToons: true }] })],
  [/^While "([^"]+)" is (?:face-up )?on the field, /i, (m) => ({ fieldHas: m[1] })],
  [/^While this card is face-up on the field, /i, () => null],
];
// Whole sentences with their own shape: [wording, kind, condition].
const SPECIAL = [
  // Number 54: Lion Heart.
  [/^This face-up Attack Position card cannot be destroyed by battle$/i, 'indestructibleByBattle', () => ({ attack: true })],
  // Sonic Shooter.
  [/^If there are no cards in your opponent's Spell & Trap Zone, this card can attack your opponent directly$/i, 'canAttackDirectly', () => ({ foeNoST: true })],
  [/^Can attack your opponent directly, unless they control a Toon monster, in which case this card must target a Toon monster for its attacks$/i, 'canAttackDirectly', () => ({ opponentNoToons: true })],
  [/^While "([^"]+)" is on the field, this card is unaffected by Spell effects and cannot be targeted for attacks, but does not prevent your opponent from attacking you directly$/i, 'cannotBeAttacked', (m) => ({ fieldHas: m[1] })],
  [/^While "([^"]+)" is on the field, this card is unaffected by Spell effects and cannot be targeted for attacks, but does not prevent your opponent from attacking you directly$/i, 'unaffectedBy', (m) => ({ fieldHas: m[1] }), ['spell']],
  [/^This card is unaffected by Spell effects and cannot be targeted for attacks, but does not prevent your opponent from attacking you directly$/i, 'unaffectedBy', () => null, ['spell']],
  [/^This card is unaffected by Spell effects and cannot be targeted for attacks, but does not prevent your opponent from attacking you directly$/i, 'cannotBeAttacked', () => null],
  // Deepsea Warrior: "As long as "Umi" is face-up on the field, this card is unaffected by any Spell Cards."
  [/^As long as "([^"]+)" is face-up on the field, this card is unaffected by any Spell Cards$/i, 'unaffectedBy', (m) => ({ fieldHas: m[1] }), ['spell']],
  // Gravekeeper's Heretic: "... unaffected by all other card effects, as long as "Necrovalley" is also on the field."
  [/^This card on the field is unaffected by all other card effects, as long as "([^"]+)" is also on the field$/i, 'unaffectedBy', (m) => ({ fieldHas: m[1] }), ['spell', 'trap', 'monster']],
  // Vennominaga: "This card cannot be targeted by, and is unaffected by, Spell/Trap effects and other Effect Monsters' effects."
  [/^This card cannot be targeted by, and is unaffected by, Spell\/Trap effects and other Effect Monsters' effects$/i, 'unaffectedBy', () => null, ['spell', 'trap', 'monster']],
  [/^This card cannot be targeted by, and is unaffected by, Spell\/Trap effects and other Effect Monsters' effects$/i, 'untargetable', () => null, 'both'],
  // The Unhappy Girl: "... this card is not destroyed as a result of battle".
  [/^While this card is in face-up Attack Position on the field, this card is not destroyed as a result of battle$/i, 'indestructibleByBattle', () => ({ attack: true })],
  // Giant Soldier of Steel.
  [/^This card is unaffected by other monster(?:s'|) effects$/i, 'unaffectedBy', () => null, ['monster']],
  // Grave Ohja: "While there is a face-down Defense Position monster(s) on your side of the field, no player can select this card as an attack target."
  [/^While there is a face-down Defense Position monster(?:\(s\))? on your side of the field, no player can select this card as an attack target$/i, 'cannotBeAttacked', () => ({ setMonster: true })],
  // Catnipped Kitty: "This card cannot be attacked if there is another Beast-Type monster on your side of the field."
  [/^This card cannot be attacked if there is another ([A-Za-z -]+?)(?:-Type)? monster on your side of the field$/i, 'cannotBeAttacked', (m) => ({ another: true, race: m[1] })],
  // Rocket Warrior: two rules for its attacks.
  [/^During your Battle Phase, this card cannot be destroyed by battle and you take no battle damage from attacks involving this card$/i, 'indestructibleByBattle', () => ({ attacking: true })],
  // Metaion, the Timelord.
  [/^You take no battle damage from attacks involving this Attack Position card$/i, 'noBattleDamage', () => ({ attack: true })],
  [/^During your Battle Phase, this card cannot be destroyed by battle and you take no battle damage from attacks involving this card$/i, 'noBattleDamage', () => ({ attacking: true })],
  // Gogogo Golem: "Once per turn, this Defense Position card cannot be destroyed by battle."
  [/^Once per turn, this Defense Position card cannot be destroyed by battle$/i, 'indestructibleByBattleOnce', () => ({ defense: true })],
];
// "Cannot be Normal Summoned, unless you control a "Ghostrick" monster": the restriction holds
// unless the condition does.
const UNLESS = /^(.*), unless you control an? "([^"]+)" monster$/i;

// The condition's words, for Examine.
function conditionText(when) {
  if (!when) return '';
  if (when.not) return `unless ${conditionText(when.not).replace(/^while /, '')}`;
  if (when.all) return when.all.map(conditionText).join(' and ').replace(/ and while /g, ' and ');
  if (when.token) return 'while you control a Token';
  if (when.attacking) return 'when it attacks';
  if (when.faceUpKind) return `while you control a face-up ${when.faceUpKind}`;
  if (when.another) return `while you control another ${when.named ? `"${when.named}" ` : when.race ? `${when.race} ` : ''}monster`;
  if (when.named) return `while you control a "${when.named}" monster`;
  if (when.tuner) return 'while you control a face-up Tuner';
  if (when.noMaterial) return 'while it has no Xyz Material';
  if (when.defense) return 'while it is in face-up Defense Position';
  if (when.attack) return 'while it is in face-up Attack Position';
  if (when.anyMonster) return 'while you control a monster';
  if (when.setMonster) return 'while you control a face-down monster';
  if (when.levelAtLeast) return `while you control a Level ${when.levelAtLeast} or higher monster`;
  if (when.raceElsewhere) return `while another ${when.raceElsewhere} monster is on the field`;
  if (when.fieldHas) return `while "${when.fieldHas}" is on the field`;
  if (when.youControl) return `while you control "${when.youControl}"`;
  if (when.opponentNoToons) return 'while your opponent controls no Toon monster';
  if (when.foeNoST) return 'while your opponent has no cards in their Spell & Trap Zone';
  return '';
}

const cache = new Map();

const addTo = (found, kind, v) => { found[kind] = Array.isArray(v) && Array.isArray(found[kind]) ? [...new Set([...found[kind], ...v])] : v; };
const matchWording = (text) => {
  for (const [kind, re, value] of WORDINGS) {
    const m = clean(text).match(re);
    if (m) return [kind, value ? value(m) : true];
  }
  return null;
};

// A card's restrictions: { always: { kind: value }, conditional: [{ kind, value, when }] }.
export function rulesOf(card) {
  if (!card || !card.desc || (card.negated && card.exists)) return { always: {}, conditional: [] };
  const key = `${card.id}|${card.desc}`;
  if (cache.has(key)) return cache.get(key);
  const always = {};
  const conditional = [];
  for (const sentence of sentencesOf(card)) {
    // "Cannot be Normal Summoned/Set. Must be Special Summoned ..." and the like.
    // "This card cannot be destroyed by battle, also (and) you take no battle damage ...": two rules.
    // Number 13: "● This card cannot be destroyed by battle or by card effects while it has Xyz
    // Material.": both rules; Number 54: "This face-up Attack Position card cannot be destroyed by
    // battle." is the Attack Position condition.
    // An effect that's activated isn't split (Armored Kappa): it only holds once it's used.
    const pieces = sentence.replace(/^●\s*/, '')
      .replace(/^This (?:face-up )?(Attack|Defense) Position card (cannot|can't) /i, (x, pos, no) => `While this card is in face-up ${pos} Position, this card ${no} `)
      .split(/(?<=Set)\.\s+/).flatMap((p) => (ACTIVATED.test(p.replace(/"[^"]*"/g, '')) ? [p] : p.split(/,\s+(?:also|and)\s+(?=you take no battle damage|your opponent takes any battle damage|all battle damage you take)/i)))
      .flatMap((p) => {
        const both = p.match(/^(.*?\b(?:cannot|can't) be destroyed by )battle or (?:by )?((?:an |your )?(?:opponent's )?(?:card effects|Spell\/Trap effects?))(.*)$/i);
        return both ? [`${both[1]}battle${both[3]}`, `${both[1]}${both[2]}${both[3]}`] : [p];
      });
    for (const piece of pieces) {
      const text = clean(piece);
      const specials = SPECIAL.map(([re, kind, when, value]) => [text.match(re), kind, when, value]).filter(([m]) => m);
      if (specials.length) {
        for (const [m, kind, when, value = true] of specials) {
          const w = when(m);
          if (w) conditional.push({ kind, value, when: w }); else addTo(always, kind, value);
        }
        continue;
      }
      const unless = text.match(UNLESS);
      if (unless) {
        const got = matchWording(unless[1]);
        if (got) conditional.push({ kind: got[0], value: got[1], when: { not: { named: unless[2] } } });
        continue;
      }
      const cond = CONDITIONS.map(([re, when]) => [text.match(re), when]).find(([m]) => m);
      if (cond) {
        const rest = text.slice(cond[0][0].length).replace(/^(?:it|this card)\b/i, 'This card');
        const got = matchWording(rest.charAt(0).toUpperCase() + rest.slice(1));
        if (!got) continue;
        const when = cond[1](cond[0]);
        if (when) conditional.push({ kind: got[0], value: got[1], when });
        else addTo(always, got[0], got[1]);
        continue;
      }
      // Cave Dragon: "Cannot be Normal Summoned while you control a monster."; Masked Chameleon:
      // "Cannot be Normal Summoned if you control a Level 5 or higher monster."
      const after = text.match(/^(.+?),? (?:while|if) you control (?:a|any) (?:Level (\d+) or higher )?monsters?$/i);
      if (after) {
        const got = matchWording(after[1]);
        if (got) { conditional.push({ kind: got[0], value: got[1], when: after[2] ? { levelAtLeast: Number(after[2]) } : { anyMonster: true } }); continue; }
      }
      // Evolzar Solda: "This card cannot be destroyed by card effects while it has Xyz Material."
      const tail = text.match(/^(.+?),? while (?:it|this card) has (?:an )?Xyz Materials?$/i);
      if (tail) {
        const got = matchWording(tail[1]);
        if (got) { conditional.push({ kind: got[0], value: got[1], when: { hasMaterial: true } }); continue; }
      }
      const got = matchWording(text);
      if (got) addTo(always, got[0], got[1]);
    }
  }
  // How it has to be Summoned instead, for the message: "Must be Special Summoned by ..."
  const how = sentencesOf(card).find((s) => /^Must (?:first )?be Special Summoned\b/i.test(s));
  if (always.cannotNormalSummon && how) always.summonedBy = how;
  // Tiras, Keeper of Genesis: "This card's effects can only be applied/resolved while it has Xyz
  // Material.": its rules hold only then (its Summon rules still always do).
  if (/This card's effects can only be applied\/resolved while it has Xyz Material/i.test(String(card.desc))) {
    for (const kind of Object.keys(always)) {
      if (/Summon|summonedBy/.test(kind)) continue;
      conditional.push({ kind, value: always[kind], when: { hasMaterial: true } });
      delete always[kind];
    }
  }
  const result = { always, conditional };
  cache.set(key, result);
  return result;
}

// The restrictions a card's own text always gives it: { kind: true | value }.
const ACTIVATED = /: (?:You can|Discard|Detach|Target)\b/;
// (A Gemini monster on the field that hasn't been Gemini Summoned has none of its effects yet.)
export const restrictionsOf = (card) => (geminiWaiting(card) ? {} : rulesOf(card).always);

const cardIn = (z) => (z && z.card ? z.card : z);
const faceUp = (card) => !!(card && card.exists && !card.set);
const monstersOf = (board) => [1, 2, 3, 4, 5].map((i) => cardIn(board && board.m1 && board.m1[i])).filter((c) => c && c.exists);
// A monster equipped to another (worn.js) counts as the Equip Spell it is there, without its monster effects.
const faceUpCardsOf = (board) => [...((board && board.m1) || []).map(cardIn), ...((board && board.st) || []).map((z) => asWorn(cardIn(z), 'st'))].filter(faceUp);
const isToken = (c) => /Token/.test(`${c.type || ''} ${c.name || ''}`);
const isToon = (c) => /Toon/.test(c.type || '') || /^Toon /.test(c.name || '');

// Does this condition hold for this card now? ctx: { own, other } boards.
function holds(when, card, ctx) {
  if (when.hasMaterial) return ((card && card.xyzMaterials) || []).length > 0;
  if (!ctx || !ctx.own) return false;
  const { own, other } = ctx;
  if (when.not) return !holds(when.not, card, ctx);
  if (when.all) return when.all.every((w) => holds(w, card, ctx));
  if (when.token) return monstersOf(own).some((c) => faceUp(c) && isToken(c));
  if (when.attacking) return !!ctx.attacking;
  if (when.faceUpKind) return faceUpCardsOf(own).some((c) => new RegExp(when.faceUpKind).test(c.type || '') && !/Monster/.test(c.type || ''));
  if (when.another) return monstersOf(own).some((c) => !sameCopy(c, card) && (!when.named || (faceUp(c) && (c.name || '').includes(when.named))) && (!when.race || (faceUp(c) && String(c.race || '').toLowerCase() === when.race.toLowerCase())));
  if (when.named) return monstersOf(own).some((c) => (c.name || '').includes(when.named));
  if (when.tuner) return monstersOf(own).some((c) => faceUp(c) && /Tuner/.test(c.type || ''));
  if (when.noMaterial) return !((card.xyzMaterials || []).length);
  if (when.defense) return faceUp(card) && !!card.defensePosition;
  if (when.attack) return faceUp(card) && !card.defensePosition;
  if (when.emptyColumn) { const i = ((own && own.m1) || []).findIndex((z) => { const c = cardIn(z); return c && c.exists && sameCopy(c, card); }); return i > 0 && !['m1', 'st'].some((row) => { const c = cardIn(((other && other[row]) || [])[6 - i]); return c && c.exists; }); }
  if (when.anyMonster) return monstersOf(own).length > 0;
  if (when.setMonster) return monstersOf(own).some((c) => c.set);
  if (when.levelAtLeast) return monstersOf(own).some((c) => faceUp(c) && Number(c.levelNow ?? c.level) >= when.levelAtLeast);
  if (when.raceElsewhere) return [own, other].some((b) => monstersOf(b).some((c) => faceUp(c) && !sameCopy(c, card) && c.race === when.raceElsewhere));
  if (when.fieldHas) return [own, other].some((b) => faceUpCardsOf(b).some((c) => c.name === when.fieldHas || (c.asUmi && when.fieldHas === 'Umi') || (c.asValley && when.fieldHas === 'Necrovalley')));
  if (when.youControl) return faceUpCardsOf(own).some((c) => c.name === when.youControl);
  if (when.foeNoST) return ![1, 2, 3, 4, 5].some((i) => { const c = cardIn(((other && other.st) || [])[i]); return c && c.exists; });
  if (when.opponentNoToons) return !monstersOf(other).some((c) => faceUp(c) && isToon(c));
  return false;
}

// What holds for this card now: its unconditional restrictions and the conditional ones whose
// condition holds. ctx: { own, other }, the boards of the card's controller and the other player.
export function inPlay(card, ctx) {
  if (!card || geminiWaiting(card)) return {};
  const { always, conditional } = rulesOf(card);
  if (!conditional.length) return always;
  const out = { ...always };
  for (const rule of conditional) if (holds(rule.when, card, ctx)) addTo(out, rule.kind, rule.value);
  return out;
}

// Face-up cards on a board whose text affects the field, with what holds for them now.
const fieldCards = (board, other, kind) => faceUpCardsOf(board).filter((c) => inPlay(c, { own: board, other })[kind]);

// Restrictions that last for the rest of a turn: duel.locks, [{ by, turn, kind, source }].
// A lock one player put on the other (Artifact Scythe, Crimson Blader): the duel.locks entry for
// a lockOpponent step. by is the locked player; turn is the turn it holds.
export function opponentLock(duel, step, { opponent, source }) {
  const turn = Number((duel && duel.turn) || 0);
  const at = step.when === 'theirNext' ? (duel && duel.turnPlayer === opponent ? turn + 2 : turn + 1) : turn;
  return { by: opponent, turn: at, kind: step.kind, ...(step.level ? { level: step.level } : {}), source, imposed: true };
}
// A lock a card's effect puts on its own player this turn (lockSelf: Waboku).
export function selfLock(duel, step, { me, source }) {
  return { by: me, turn: Number((duel && duel.turn) || 0), kind: step.kind, source };
}
// This turn's battle locks as battle modifiers (attack-responses.js applyModifiers), for the
// players attacking and defending: Waboku's no battle damage, "cannot be destroyed by battle".
export function lockModifiers(duel, { attacker, defender }) {
  const m = {};
  for (const l of activeLocks(duel)) {
    const side = l.by === defender ? 'Defender' : l.by === attacker ? 'Attacker' : null;
    if (!side) continue;
    if (l.kind === 'noBattleDamage') m[`noDamage${side}`] = true;
    if (l.kind === 'battleSafe') m[`safe${side}`] = true;
  }
  return m;
}
export const activeLocks = (duel, username) => ((duel && duel.locks) || []).filter((l) => l && l.turn === duel.turn && (!username || l.by === username || l.both) && !(l.notEnd && duel.phase === 'end'));

// The locks using this card's effect puts on its player, as duel.locks entries.
export function locksFromUsing(card, { by, turn }) {
  const kinds = restrictionsOf(card).locksWhenUsed || [];
  return kinds.map((kind) => ({ by, turn, kind, source: card.name }));
}

// Why this monster may not attack this target (null for a direct attack), as sentences.
//   attacker, target  the cards (with current stats); attackerIndex is its Monster Zone
//   mine, theirs      the two boards; turn is duel.turn
// An Equip Spell on either field that stops the monster it's equipped to attacking ("The equipped
// monster cannot attack", Mask of the Accursed; "A non Machine-Type monster equipped with this card
// cannot attack", Paralyzing Potion), or null.
const EQUIP_NO_ATTACK = /(?:^|\.\s+)The equipped monster loses \d+ ATK and cannot change its battle position or declare an attack\b|(?:^|\.\s+)(?:The equipped monster|A non[ -]([A-Za-z]+)[ -]Type monster equipped with this card) cannot (?:declare an )?attack\b(?! the turn you activate this effect)(?! the turn)|equip this card from your hand to that monster\. It cannot attack\b|equip it with this card\. It cannot attack\b/i;
// Gravekeeper's Vassal: the battle damage it inflicts to its controller's opponent is effect damage.
// room: before the attack ended; board: who took the damage.
export function vassalHit(room, board) {
  const a = room && room.duel && room.duel.pendingAttack;
  if (!a) return false;
  const from = a.by === room.host ? 'hostBoard' : 'guestBoard', foe = from === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const [who, index] = board === foe ? [from, a.attackerIndex] : [foe, a.targetIndex];
  const c = index == null ? null : cardIn(((room[who] || {}).m1 || [])[index]);
  return faceUp(c) && !c.negated && c.name === "Gravekeeper's Vassal";
}
// Flint Lock is unaffected by the effect of "Flint".
export const flintProof = (monster, equip) => !!monster && !monster.negated && monster.name === 'Flint Lock' && !!equip && equip.name === 'Flint';
export function equipStopsAttack(monster, boards) {
  if (!monster) return null;
  for (const board of boards) {
    for (const slot of (board && board.st) || []) {
      const c = cardIn(slot);
      if (!faceUp(c) || c.negated || !c.equippedTo || !sameCopy(c.equippedTo, monster) || flintProof(monster, c)) continue;
      const m = String(c.desc || '').match(EQUIP_NO_ATTACK);
      if (m && !(m[1] && String(monster.race || '').toLowerCase() === m[1].toLowerCase())) return c;
    }
  }
  return null;
}

// An Equip Spell on either field that keeps the monster it's equipped to from being destroyed by
// battle ("The equipped monster cannot be destroyed by battle", Mist Body), or null.
const EQUIP_NO_BATTLE_DESTRUCTION = /(?:^|\.\s+)The equipped monster cannot be destroyed by battle\b/i;
// "The equipped monster cannot be destroyed by card effects" / "by battle or card effects", and
// "The equipped monster cannot change its battle position" (Morphtronic Repair Unit): the Equip
// on either field, face-up and not negated, that says so, or null.
const EQUIP_NO_EFFECT_DESTRUCTION = /(?:^|\.\s+)The equipped monster cannot be destroyed by (?:battle or (?:by )?)?card effects\b/i;
const EQUIP_NO_FOE_DESTRUCTION = /equip this card to that target\. It gains \d+ (?:ATK|DEF),? and cannot be destroyed by your opponent's card effects\b/i;
export const EQUIP_NO_POSITION_CHANGE = /(?:^|\.\s+)The equipped monster (?:loses \d+ ATK and )?cannot change its (?:battle position|Battle Position)\b/i;
export function equipRuleOn(monster, boards, re) {
  if (!monster) return null;
  for (const board of boards || []) {
    for (const slot of (board && board.st) || []) {
      const c = cardIn(slot);
      if (faceUp(c) && !c.negated && c.equippedTo && sameCopy(c.equippedTo, monster) && !flintProof(monster, c) && re.test(String(c.desc || ''))) return c;
    }
  }
  return null;
}
export function equipSavesFromBattle(monster, boards) {
  if (!monster) return null;
  for (const board of boards) {
    for (const slot of (board && board.st) || []) {
      const c = cardIn(slot);
      if (faceUp(c) && !c.negated && c.equippedTo && sameCopy(c.equippedTo, monster) && EQUIP_NO_BATTLE_DESTRUCTION.test(String(c.desc || ''))) return c;
    }
  }
  return null;
}

// Big Bang Shot, Fairy Meteor Crush, Thorn of Malice: "If the equipped monster attacks a Defense
// Position monster, inflict piercing battle damage to your opponent." The face-up equip, or null.
export const EQUIP_PIERCING = /that monster's original ATK becomes 2000, and if it attacks a Defense Position monster, inflict piercing|also if it attacks a Defense Position monster, inflict piercing battle damage|During battle, when it attacks a Defense Position monster whose DEF is lower than the ATK of the equipped monster, inflict the difference|When the equipped "Gradius" attacks with an ATK that is higher than the DEF of a Defense Position monster, inflict the difference|(?:^|\.\s+)If (?:the equipped monster|a monster equipped with this card|it) attacks a Defense Position monster, inflict piercing (?:battle )?damage(?: to your opponent)?\b/i;
export function equipGivesPiercing(monster, boards) {
  if (!monster) return null;
  for (const board of boards) {
    for (const slot of (board && board.st) || []) {
      const c = cardIn(slot);
      if (faceUp(c) && !c.negated && c.equippedTo && sameCopy(c.equippedTo, monster) && EQUIP_PIERCING.test(String(c.desc || ''))) return c;
    }
  }
  return null;
}

// A face-up monster on either field whose text stops every other monster attacking or changing
// position (Thousand-Eyes Restrict), other than this one, or null.
export function othersLocked(monster, boards) {
  for (const board of boards) {
    for (const slot of (board && board.m1) || []) {
      const c = cardIn(slot);
      if (faceUp(c) && !c.negated && (!monster || !sameCopy(c, monster)) && /Other monsters on the field cannot change their battle positions or attack/i.test(c.desc || '')) return c;
    }
  }
  return null;
}

export function attackProblems({ attacker, attackerIndex, target, mine, theirs, turn, duel }) {
  const problems = [];
  if (!attacker) return problems;
  const r = inPlay(attacker, { own: mine, other: theirs });
  if (r.cannotAttack) problems.push(`${attacker.name} can't attack.`);
  if (attacker.name === 'Elemental HERO Rampart Blaster' && attacker.defensePosition && !attacker.negated && ((theirs && theirs.m1) || []).some((z) => { const c = z && z.card ? z.card : z; return c && c.exists; })) problems.push(`${attacker.name} can attack from Defense Position only while your opponent controls no monsters.`);
  // "You cannot declare an attack the turn you activate this effect" (turn-locks.js 'noAttack').
  const noAttack = duel && duel.turnPlayer ? (duel.locks || []).find((l) => l && l.kind === 'noAttack' && l.turn === (duel.turn ?? turn) && l.by === duel.turnPlayer) : null;
  if (noAttack) problems.push(noAttack.imposed ? `${noAttack.source || 'Your opponent\'s card'} stops you declaring an attack this turn.` : `You activated ${noAttack.source || 'a card'} this turn, so you can't declare an attack.`);
  // Shooting Star Dragon with no Tuner excavated.
  if ((cardIn(attacker) || {}).attackTwiceTurn === turn && turn && Number((cardIn(attacker) || {}).attackExtra) < 0) problems.push(`${attacker.name} can't attack this turn: it excavated no Tuners.`);
  // Attacking each opponent's monster once: after its first attack, only at a monster it hasn't
  // battled this turn (duel.battled), never directly.
  const waves = (cardIn(attacker) || {}).waveTurn; // Diffusion Wave-Motion
  if ((r.attacksAllOnce || (cardIn(attacker) || {}).sweeps || (waves != null && waves === turn)) && duel && (duel.attacks || []).includes(attackerIndex)) {
    if (!target) problems.push(`${attacker.name} can only attack your opponent's monsters after its first attack.`);
    else if (duel.battled && duel.battled.turn === turn && hasIt(duel.battled.uids || duel.battled.ids, attacker) && hasIt(duel.battled.uids || duel.battled.ids, target)) problems.push(`${attacker.name} has already attacked ${target.name} this turn.`);
  }
  // Elemental Absorber: the Attribute of the monster banished for it (card.absorbs).
  const absorber = theirs && faceUpCardsOf(theirs).find((c) => c.name === 'Elemental Absorber' && !c.negated && c.absorbs && c.absorbs === attacker.attribute);
  if (absorber) problems.push(`Elemental Absorber: ${absorber.absorbs} monsters can't attack.`);
  // Geomancer of the Ice Barrier: the Attribute declared (card.geoWard).
  if (target && !target.set && !target.negated && target.name === 'Geomancer of the Ice Barrier' && target.geoWard && target.geoWard === attacker.attribute) problems.push(`${target.name} can't be attacked by ${target.geoWard} monsters.`);
  const equip = equipStopsAttack(attacker, [mine, theirs]);
  if (equip) problems.push(`${equip.name} stops ${attacker.name} attacking.`);
  // Thousand-Eyes Restrict: "Other monsters on the field cannot change their battle positions or attack."
  const restrict = othersLocked(attacker, [mine, theirs]);
  if (restrict) problems.push(`${restrict.name} stops other monsters attacking.`);
  // Nightmare's Steelcage: "While this card is face-up on the field, no monsters can attack."
  const cage = [mine, theirs].flatMap((b) => ((b && b.st) || []).map(cardIn)).find((c) => faceUp(c) && !c.negated && /While this card is face-up on the field, no monsters can attack/i.test(c.desc || ''));
  if (cage) problems.push(`${cage.name} stops all monsters attacking.`);
  // Shien's Advisor: monsters of the declared Type can't attack at all.
  const advisor = [mine, theirs].flatMap((b) => ((b && b.m1) || []).map(cardIn)).find((c) => faceUp(c) && !c.negated && c.name === "Shien's Advisor" && c.declared && c.declared.race && c.declared.race === attacker.race);
  if (advisor) problems.push(`Shien's Advisor: ${attacker.race} monsters can't attack.`);
  // Array of Revealing Light: monsters of the declared Type can't attack the turn they're Summoned.
  const array = [mine, theirs].flatMap((b) => ((b && b.st) || []).map(cardIn)).find((c) => faceUp(c) && !c.negated && c.name === 'Array of Revealing Light' && c.declared && c.declared.race && c.declared.race === attacker.race);
  if (array && attacker.summonedTurn != null && attacker.summonedTurn === ((duel && duel.turn) ?? turn)) problems.push(`${array.name} stops ${attacker.race} monsters attacking the turn they are Summoned.`);
  // Gravity Bind ("Level 4 or higher monsters cannot attack"), Messenger of Peace ("Monsters with
  // 1500 or more ATK cannot declare an attack"): either player's face-up Spell or Trap.
  for (const c of [mine, theirs].flatMap((b) => ((b && b.st) || []).map(cardIn))) {
    if (!faceUp(c) || c.negated) continue;
    const lv = String(c.desc || '').match(/(?:^|\.\s+)Level (\d+) or (higher|lower) monsters cannot (?:declare an )?attack/i);
    if (lv && (lv[2].toLowerCase() === 'higher' ? Number(attacker.levelNow ?? attacker.level) >= Number(lv[1]) : Number(attacker.levelNow ?? attacker.level) <= Number(lv[1])) && !/Xyz|Link/.test(attacker.type || '')) problems.push(`${c.name} stops Level ${lv[1]} or ${lv[2].toLowerCase()} monsters attacking.`);
    const at = String(c.desc || '').match(/(?:^|\.\s+)Monsters with (\d+) or (more|less) ATK cannot (?:declare an )?attack/i);
    if (at && (at[2].toLowerCase() === 'more' ? Number(attacker.atk) >= Number(at[1]) : Number(attacker.atk) <= Number(at[1]))) problems.push(`${c.name} stops monsters with ${at[1]} or ${at[2].toLowerCase()} ATK attacking.`);
  }
  // Ring of Magnetism: "all the monsters on your opponent's side of the field can only attack the monster equipped with this card".
  for (const c of ((theirs && theirs.st) || []).map(cardIn)) {
    if (!faceUp(c) || c.negated || !c.equippedTo || !/monsters on your opponent's side of the field can only attack the monster equipped with this card/i.test(c.desc || '')) continue;
    if (monstersOf(theirs).some((m) => sameCopy(m, c.equippedTo)) && !(target && sameCopy(target, c.equippedTo))) problems.push(`${c.name}: your monsters can only attack the monster equipped with it.`);
  }
  // The Seal of Orichalcos: with 2 or more Attack Position monsters, the one with the lowest ATK can't be attacked.
  if (target && !target.set && ((theirs && theirs.st) || []).map(cardIn).some((c) => faceUp(c) && !c.negated && /While you control 2 or more face-up Attack Position monsters, your opponent cannot target your monster\(s\) with the lowest ATK for an attack/i.test(c.desc || ''))) {
    const up = monstersOf(theirs).filter((m) => !m.set);
    if (up.filter((m) => !m.defensePosition).length >= 2 && (Number(target.atk) || 0) <= Math.min(...up.map((m) => Number(m.atk) || 0))) problems.push(`The Seal of Orichalcos: ${target.name} has the lowest ATK, so it can't be attacked.`);
  }
  // Ogre of the Scarlet Sorrow, the turn it Summons itself.
  const lone = monstersOf(theirs).find((m) => m && !m.set && turn != null && m.soleTargetTurn === turn);
  if (lone && target && !sameCopy(target, lone)) problems.push(`${lone.name} is the only monster that can be attacked this turn.`);
  // Crimson Knight Vampire Bram, Sirocco: "only that monster can attack for the rest of this turn".
  const sole = duel && (duel.locks || []).find((l) => l && l.kind === 'onlyAttacker' && l.turn === duel.turn && l.by === duel.turnPlayer);
  if (target && target.set && duel && (duel.locks || []).some((l) => l && l.kind === 'noFaceDownTargets' && l.turn === duel.turn)) problems.push("A Feint Plan: face-down monsters can't be attacked this turn.");
  const forced = duel && forcedTargetProblem(attacker, target, { mine, theirs, turn: duel.turn });
  if (forced) problems.push(forced);
  const barred = duel && (duel.locks || []).find((l) => l && l.kind === 'nameNoAttack' && l.turn === duel.turn && l.by === duel.turnPlayer && l.name === attacker.name);
  if (barred) problems.push(`${barred.source}: ${attacker.name} can't attack this turn.`);
  if (sole && !sameCopy(attacker, sole)) problems.push(`${sole.source}: only the monster it chose can attack this turn.`);
  if (r.attackNeedsRace && ![1, 2, 3, 4, 5].some((i) => { const c = cardIn(mine && mine.m1 && mine.m1[i]); return i !== attackerIndex && !!(c && c.exists && !c.set && c.race === r.attackNeedsRace); })) problems.push(`${attacker.name} can't attack unless you control another ${r.attackNeedsRace} monster.`);
  if (r.cannotAttackWithOthers && [1, 2, 3, 4, 5].some((i) => { const c = cardIn(mine && mine.m1 && mine.m1[i]); return i !== attackerIndex && !!(c && c.exists); })) problems.push(`${attacker.name} can't attack while you control another monster.`);
  if (r.cannotAttackTurnSummoned && attacker.summonedTurn === turn) problems.push(`${attacker.name} can't attack the turn it's Summoned.`);
  if (r.cannotAttackTurnSpecial && attacker.summonedTurn === turn && attacker.specialSummoned) problems.push(`${attacker.name} can't attack the turn it's Special Summoned.`);
  // Great Poseidon Beetle: its extra attacks are on the monster it just battled.
  if (attacker.beetle && attacker.beetle.turn === turn && attacker.beetle.at && !(target && isIt(target, attacker.beetle.at))) problems.push(`${attacker.name} can only attack the same monster again.`);
  if (attacker.noAttackTurn === turn) problems.push(`${attacker.name} can't attack this turn.`);
  if (attacker.neverAttacks) problems.push(`${attacker.name} can't attack (the effect that Summoned it).`);
  if (duel && (duel.locks || []).some((l) => l && l.kind === 'grisaille' && l.turn === duel.turn) && /synchro|xyz/i.test(`${attacker.frameType || ''} ${attacker.type || ''}`)) problems.push(`Grisaille Prison: ${attacker.name} can't attack.`);
  if (attacker.starredBy != null) problems.push(`${attacker.name} can't attack (Prevention Star).`);
  if (attacker.chainedNoAttack) problems.push(`${attacker.name} can't attack (${attacker.chainedNoAttack}).`);
  const other = [1, 2, 3, 4, 5].map((i) => i !== attackerIndex && cardIn(mine && mine.m1 && mine.m1[i])).find((c) => faceUp(c) && inPlay(c, { own: mine, other: theirs }).othersCannotAttack);
  if (other) problems.push(`${other.name} stops your other monsters attacking.`);
  const swords = fieldCards(theirs, mine, 'opponentMonstersCannotAttack')[0];
  if (swords) problems.push(`${swords.name} stops your monsters attacking.`);
  if (!target) {
    // Number C107, Chimeratech Overdragon: their extra attacks are on monsters only.
    if (((attacker.attackMonstersOnly && attacker.attackMonstersOnly === turn) || (!attacker.negated && MATERIAL_ATTACKS.test(String(attacker.desc || '')))) && duel && (duel.attacks || []).includes(attackerIndex)) problems.push(`${attacker.name} can only attack monsters after its first attack.`);
    if (r.cannotAttackDirectly || (attacker.name === 'Galaxy Dragon' && !attacker.negated)) problems.push(`${attacker.name} can't attack directly.`);
    if (safeZoneOn(attacker, [mine])) problems.push(`Safe Zone: ${attacker.name} can't attack directly.`);
    // Corridor of Agony.
    if (attacker.summonedFrom === 'deck' && [mine, theirs].flatMap((b) => faceUpCardsOf(b)).some((c) => c.name === 'Corridor of Agony' && !c.negated)) problems.push(`Corridor of Agony: ${attacker.name} was Special Summoned from the Deck, so it can't attack.`);
    // Bubble Bringer: both players' Level 4 or higher monsters.
    const bubbles = Number(attacker.levelNow || attacker.level) >= 4 && !/XYZ|Link/i.test(attacker.type || '') && [mine, theirs].flatMap((b) => faceUpCardsOf(b)).find((c) => c.name === 'Bubble Bringer' && !c.negated);
    if (bubbles) problems.push(`Bubble Bringer: ${attacker.name} can't attack directly.`);
    if (attacker.keysOf != null) problems.push(`${attacker.name} can't attack directly (Corrupted Keys).`);
    if (attacker.noDirectTurn === turn) problems.push(`${attacker.name} can't attack directly this turn.`);
  } else {
    if (!target.set && inPlay(target, { own: theirs, other: mine }).cannotBeAttacked) problems.push(`${target.name} can't be attacked.`);
    // Counted, not matched by id: copies of a card share its id, and with two Dupe Frogs neither
    // can be attacked (each says "except this one").
    const ctx = { own: theirs, other: mine };
    const hamons = fieldCards(theirs, mine, 'attractsAttacks');
    const hamon = hamons.filter((c) => !(target.set && inPlay(c, ctx).attractsAttacks === 'faceUp')).length > (inPlay(target, ctx).attractsAttacks ? 1 : 0) ? hamons[0] : null;
    if (hamon) problems.push(/Defense Position/i.test(hamon.desc || '') ? `While ${hamon.name} is in Defense Position, your monsters can only attack it.` : `${hamon.name} stops your monsters attacking any monster but itself.`);
    // Double Tool C&D: during the turn of its player's opponent, only the equipped monster.
    const tool = ((theirs && theirs.st) || []).map(cardIn).find((c) => faceUp(c) && !c.negated && c.name === 'Double Tool C&D' && c.equippedTo && ((theirs.m1) || []).map(cardIn).some((m) => faceUp(m) && sameCopy(m, c.equippedTo)));
    if (tool && !sameCopy(target, tool.equippedTo)) problems.push(`${tool.name} lets your monsters attack only the monster it's equipped to.`);
    const captains = !target.set ? fieldCards(theirs, mine, 'attractsTypeAttacks').filter((c) => target.race === inPlay(c, ctx).attractsTypeAttacks) : [];
    const captain = captains.length > (inPlay(target, ctx).attractsTypeAttacks === target.race ? 1 : 0) ? captains[0] : null;
    if (captain) problems.push(`${captain.name} stops your monsters attacking other ${target.race} monsters.`);
  }
  // Insect Barrier, The Dark Door, Vengeful Bog Spirit and the like (shared/lasting-rules.js):
  // a card already named above (Gravity Bind) isn't said twice.
  problems.push(...simpleAttackProblems(attacker, { mine, theirs, target, attackerIndex, turn, duel }));
  for (const p of lastingAttackProblems(attacker, { mine, theirs, target, duel: duel || (turn != null ? { turn } : null) })) {
    const by = p.slice(0, p.indexOf(':'));
    if (!problems.some((q) => q.includes(by))) problems.push(p);
  }
  return problems;
}

// May this monster attack directly although the opponent controls monsters? ctx: { own, other }.
export const attacksDirectly = (attacker, ctx) => !!inPlay(attacker, ctx).canAttackDirectly
  // Drillago: "If the only cards your opponent controls are face-up monsters with 1600 or more ATK".
  || !!(ctx && ctx.other && attacker && !attacker.negated && /If the only cards your opponent controls are face-up monsters with 1600 or more ATK, this card can attack your opponent directly/i.test(attacker.desc || '')
    && !((ctx.other.st || []).map(cardIn).some((c) => c && c.exists)) && monstersOf(ctx.other).length > 0 && monstersOf(ctx.other).every((m) => !m.set && (Number(m.atk) || 0) >= 1600))
  || simpleDirect(attacker, ctx || {})
  || !!(ctx && ctx.own && lastingDirect(attacker, [ctx.own, ctx.other]))
  // Dyson Sphere and the like: card.directTurn, the turn an effect let it attack directly.
  || !!(attacker && attacker.directTurn && (attacker.directTurn === true || !ctx || ctx.turn == null || attacker.directTurn === ctx.turn));

// Adjusts a battle result (src/utils/battle.js resolveBattle) for what the cards' text says.
// ctx: { attackerBoard, defenderBoard, turn }; without it, only the two monsters' unconditional
// restrictions apply. Also returns notes (what changed, in plain words) and saved: the monsters
// whose "once per turn, cannot be destroyed by battle" was used ([{ side, id }], with turn).
// Destroyed before damage: "At the start of the Damage Step, if this card attacks a face-down
// Defense Position monster: Destroy that face-down monster." (Sasuke Samurai, Mystic Swordsman),
// "... if this card battles a LIGHT monster: Destroy that monster." (Ally of Justice Core
// Destroyer, Catastor's face-up non-DARK), "Before damage calculation, if this card attacks a
// Defense Position monster: Destroy that monster." (Drillroid, Junk Berserker). The monster goes
// without damage calculation. "attacks"/"attacked" only counts this card's own attack; "battles"
// counts either. A face-down monster is judged as it was when attacked, then flipped face-up.
export const BEFORE_DAMAGE = /(?:^|\. |\n)(?:At the start of the Damage Step|Before damage calculation), if this card (attacks|attacked|battles) (?:an? |your opponent's )?(opponent's|face-down Defense Position|face-up Defense Position|Defense Position|face-up non-(?:DARK|LIGHT|EARTH|WATER|FIRE|WIND)|non-(?:DARK|LIGHT|EARTH|WATER|FIRE|WIND)|DARK|LIGHT|EARTH|WATER|FIRE|WIND) monster(?: \([^)]*\))?: Destroy that (?:face-down )?monster\./i;
// "Cannot be destroyed by battle with a monster that has 1900 or more ATK" (Sonic Chick), "... with a
// Level 4 or higher monster" (Reese the Ice Mistress), "... with a DARK, EARTH, WATER, FIRE, or WIND
// monster" (Five-Headed Dragon), "... with a monster that has the same ATK" (Kaiser Glider).
export const SAFE_FROM = /(?:^|\.\s+|\n)(?:This card )?cannot be destroyed by battle with (?:a|an) (?:monster (?:that has|with) (\d+) or (more|less) ATK|monster that has the same ATK|Level (\d+) or (higher|lower) monster|((?:(?:DARK|LIGHT|EARTH|WATER|FIRE|WIND)(?:, | or |, or ))*(?:DARK|LIGHT|EARTH|WATER|FIRE|WIND)) monster)(?=\.|$|, also you take no battle damage from that battle)/i;
export const SPARES_FOES = /(?:^|\.\s+|\n)Monsters cannot be destroyed by battle with this card\./i;
// Consecrated Light: "..., also you take no battle damage from that battle."
const noDamageFrom = (card, foe) => !!card && !card.negated && /, also you take no battle damage from that battle/i.test(String(card.desc || '')) && safeFrom(card, foe);
function safeFrom(card, foe) {
  const m = String((card && card.desc) || '').match(SAFE_FROM);
  if (!m || !foe) return false;
  const atk = Number(foe.atk) || 0;
  if (m[1]) return /more/i.test(m[2]) ? atk >= Number(m[1]) : atk <= Number(m[1]);
  if (m[3]) { const lv = Number(foe.level) || 0; return /higher/i.test(m[4]) ? lv >= Number(m[3]) : lv <= Number(m[3]); }
  if (m[5]) return m[5].toUpperCase().split(/, or |, | or /).includes(String(foe.attribute || '').toUpperCase());
  return atk === (Number(card.atk) || 0);
}
function beforeDamage(card, other, attacking) {
  const m = String((card && card.desc) || '').match(BEFORE_DAMAGE);
  if (!m || !other || (m[1].toLowerCase() !== 'battles' && !attacking)) return false;
  const what = m[2].toLowerCase();
  // X-Saber Souza: "if this card battles an opponent's monster": any.
  if (what === "opponent's") return true;
  if (what === 'face-down defense position') return !!other.set;
  if (what === 'face-up defense position') return !other.set && !!other.defensePosition;
  if (what === 'defense position') return !!(other.set || other.defensePosition);
  const non = what.match(/non-(\w+)$/);
  if (non) return String(other.attribute || '').toUpperCase() !== non[1].toUpperCase();
  return String(other.attribute || '').toUpperCase() === what.toUpperCase();
}
export function applyRestrictions(result, attacker, target, ctx = {}) {
  const { attackerBoard, defenderBoard, turn } = ctx;
  // Forbidden Scripture: every card effect on the field is negated for this battle (stats.js battleStats).
  if (attacker && attacker.scripture && target) return { ...result, notes: [...(result.notes || []), 'Forbidden Scripture: only the original ATK and DEF count.'] };
  if (target && !result.direct) {
    const negatedOrNot = (card) => card && card.exists !== false && !card.negated;
    // Core Blaster: the monster it's on destroys a LIGHT or DARK one it battles.
    const blaster = (c, foe) => !!c && !c.set && ['LIGHT', 'DARK'].includes(foe.attribute) && [attackerBoard, defenderBoard].some((b) => ((b && b.st) || []).map(cardIn).some((e) => faceUp(e) && !e.negated && e.name === 'Core Blaster' && e.equippedTo && sameCopy(e.equippedTo, c)));
    // Disciple of the Forbidden Spell: a monster it attacks with an Attribute it declared (card.forbidden).
    const forbids = !!attacker && attacker.name === 'Disciple of the Forbidden Spell' && !attacker.negated && [].concat(attacker.forbidden || []).includes(target.attribute) && !isUnaffected(target, { by: attacker, own: defenderBoard, other: attackerBoard });
    const first = forbids || blaster(attacker, target) ? 'target' : blaster(target, attacker) ? 'attacker' : negatedOrNot(attacker) && beforeDamage(attacker, target, true) && !isUnaffected(target, { by: attacker, own: defenderBoard, other: attackerBoard }) ? 'target'
      : negatedOrNot(target) && !target.set && beforeDamage(target, attacker, false) && !isUnaffected(attacker, { by: target, own: attackerBoard, other: defenderBoard }) ? 'attacker' : null;
    if (first) {
      const [by, gone] = first === 'target' ? [attacker, target] : [target, attacker];
      return { ...result, damageToDefender: 0, damageToAttacker: 0, attackerDestroyed: first === 'attacker', targetDestroyed: first === 'target', beforeDamage: first,
        notes: [...(result.notes || []), `${by.name} destroys ${gone.set ? 'the face-down monster' : gone.name} before damage calculation.`] };
    }
  }
  result = simpleBattle(result, attacker, target, { attackerBoard, defenderBoard });
  const r = { ...result, notes: [...(result.notes || [])] };
  let a = inPlay(attacker, attackerBoard && { own: attackerBoard, other: defenderBoard, attacking: true });
  const t = target ? inPlay(target, defenderBoard && { own: defenderBoard, other: attackerBoard }) : {};
  const saved = [];
  const survive = (card, rules, side) => {
    // Elemental HERO Tempest: while that card is face-up on the field.
    if (card.shieldedBy != null && [attackerBoard, defenderBoard].some((b) => ((b && b.m1) || []).some((z) => { const c = cardIn(z); return c && c.exists && !c.set && !c.negated && isIt(c, card.shieldedBy); }))) { r.notes.push(`${card.name} can't be destroyed by battle.`); return true; }
    if (rules.indestructibleByBattle) { r.notes.push(`${card.name} can't be destroyed by battle.`); return true; }
    // Necro Defender: until the end of the opponent's next turn.
    if (card.necroGuard != null && (turn == null || turn <= card.necroGuard)) { r.notes.push(`${card.name} can't be destroyed by battle (Necro Defender).`); return true; }
    if (card.battleProof && !card.negated) { r.notes.push(`${card.name} can't be destroyed by battle (${card.battleProof}).`); return true; }
    const p = card.protectedTurn;
    if (card.protectedOnce && card.protectedOnce === turn && card.battleSavedTurn !== turn) {
      saved.push({ side, id: card.id });
      r.notes.push(`${card.name} isn't destroyed this once.`);
      return true;
    }
    if (p && p.battle && (p.turn === true || turn == null || p.turn === turn || p.to === turn)) { r.notes.push(`${card.name} can't be destroyed by battle this turn.`); return true; }
    const foe = side === 'target' ? attacker : target;
    if (!card.negated && safeFrom(card, foe)) { r.notes.push(`${card.name} can't be destroyed by battle with ${foe.name}.`); return true; }
    // Dragonecro Nethersoul Dragon: "Monsters cannot be destroyed by battle with this card."
    if (foe && !foe.negated && !foe.set && SPARES_FOES.test(String(foe.desc || ''))) { r.notes.push(`${card.name} can't be destroyed by battle with ${foe.name}.`); return true; }
    const equip = equipSavesFromBattle(card, [attackerBoard, defenderBoard]);
    if (equip) { r.notes.push(`${card.name} can't be destroyed by battle (${equip.name}).`); return true; }
    const own = side === 'target' ? defenderBoard : attackerBoard;
    const lasting = own && lastingProtection(card, [own, side === 'target' ? attackerBoard : defenderBoard]).noBattleDestroy;
    if (lasting) { r.notes.push(`${card.name} can't be destroyed by battle (${lasting}).`); return true; }
    if (kishidoSaves(attacker, target, own)) { r.notes.push(`${card.name} isn't destroyed: the ATKs are equal (Kishido Spirit).`); return true; }
    const guard = typeGuard(card, side === 'target' ? defenderBoard : attackerBoard);
    if (guard) { r.notes.push(`${card.name} can't be destroyed by battle (${guard.name}).`); return true; }
    // Protections written on a card or two (shields.js).
    const shield = shieldFor(card, { cause: 'battle', zone: 'monsters', own, other: side === 'target' ? attackerBoard : defenderBoard, turn, by: foe, foe, attacking: side === 'attacker' });
    if (shield) {
      if (shield.once) saved.push({ side, id: card.id, ...(shield.after ? { after: shield.after } : {}) });
      r.notes.push(`${card.name} isn't destroyed by battle${shield.by ? ` (${shield.by})` : ''}.`);
      return true;
    }
    if (rules.indestructibleByBattleOnce && turn != null && card.battleSavedTurn !== turn) {
      saved.push({ side, id: card.id });
      r.notes.push(`${card.name} isn't destroyed: once per turn, it can't be destroyed by battle.`);
      return true;
    }
    return false;
  };
  if (target && r.targetDestroyed && survive(target, t, 'target')) r.targetDestroyed = false;
  if (r.attackerDestroyed && survive(attacker, a, 'attacker')) r.attackerDestroyed = false;
  // Dragon's Rage: "Dragon-Type monsters you control inflict piercing Battle Damage" (lasting-rules.js).
  if (a.piercingIfOwn && attacker.byOwnEffect) a = { ...a, piercing: true };
  if (/● Green Gadget: If this card attacks a Defense Position monster, inflict piercing/i.test(String(attacker.desc || '')) && (attacker.tributes || []).some((x) => x.name === 'Green Gadget')) a = { ...a, piercing: true };
  if (!a.piercing && !attacker.negated && attacker.name === 'Super-Electromagnetic Voltech Dragon' && attacker.tributeSummoned && (attacker.tributes || []).some((x) => x.name === 'Batteryman C')) a = { ...a, piercing: true };
  if (!a.piercing && attackerBoard && lastingPiercing(attacker, [attackerBoard, defenderBoard])) a = { ...a, piercing: true };
  // Exarion Universe, Strike Slash: card.pierceTurn, the turn an effect gave it piercing.
  if (!a.piercing && attacker.pierceTurn != null && (attacker.pierceTurn === true || turn == null || attacker.pierceTurn === turn)) a = { ...a, piercing: true };
  // Needle Soldier: a Synchro Monster made with it. Dragunity Angusticlavii: while wearing a Dragon "Dragunity".
  if (!a.piercing && /Synchro/i.test(attacker.type || '') && (attacker.materialsUsed || []).some((m) => m && m.name === 'Needle Soldier')) a = { ...a, piercing: true };
  if (!a.piercing && !attacker.negated && attacker.name === 'Dragunity Angusticlavii' && [attackerBoard, defenderBoard].some((b) => ((b && b.st) || []).map(cardIn).some((c) => c && c.exists && !c.set && c.race === 'Dragon' && String(c.name || '').includes('Dragunity') && c.equippedTo && sameCopy(c.equippedTo, attacker)))) a = { ...a, piercing: true };
  // Laval Dual Slasher: with 3 or more "Laval" monsters in the graveyard.
  if (!a.piercing && !attacker.negated && attacker.name === 'Laval Dual Slasher' && ((attackerBoard && attackerBoard.graveyard) || []).filter((c) => c && matchesFilter(c, { kind: 'monster', named: 'Laval' })).length >= 3) a = { ...a, piercing: true };
  if (!a.piercing && attackerBoard && equipGivesPiercing(attacker, [attackerBoard, defenderBoard])) a = { ...a, piercing: true };
  // Darklord Edeh Arae: only once Special Summoned from the graveyard.
  if (attacker.name === 'Darklord Edeh Arae') a = { ...a, piercing: !attacker.negated && !!attacker.specialSummoned && attacker.summonedFrom === 'graveyard' };
  if (target && r.defending && a.piercing) {
    const atk = Number(attacker.atk) || 0;
    const def = Number(target.def) || 0;
    if (atk > def) {
      r.damageToDefender = (r.damageToDefender || 0) + atk - def;
      r.notes.push(`${attacker.name} inflicts piercing damage.`);
    }
  }
  for (const [card, rules, key] of [[attacker, a, 'damageToDefender'], [target, t, 'damageToAttacker']]) {
    if (!card || !r[key] || !rules.halvesDamage || (card.xyzMaterials || []).some((m) => m && m.name === rules.halvesDamage)) continue;
    r[key] = Math.floor(r[key] / 2);
    r.notes.push(`${card.name}: the battle damage is halved.`);
  }
  if (target && r.damageToAttacker && t.doublesDamageWhenAttacked) {
    r.damageToAttacker *= 2;
    r.notes.push(`${target.name}: the battle damage is doubled.`);
  }
  if (!target && r.damageToDefender && doublesDirect(attacker)) { r.damageToDefender *= 2; r.notes.push(`${attacker.name}: the battle damage is doubled.`); }
  // The Sanctuary in the Sky (on either side): no battle damage to a Fairy monster's controller.
  const sanctuary = [defenderBoard, attackerBoard].filter(Boolean).map((b) => fieldCards(b, b === defenderBoard ? attackerBoard : defenderBoard, 'fairyNoBattleDamage')[0]).find(Boolean);
  const fairy = (c) => !!c && /^Fairy$/i.test(String(c.race || ''));
  if (sanctuary && target && fairy(target) && r.damageToDefender) { r.damageToDefender = 0; r.notes.push(`${sanctuary.name}: no battle damage to the Fairy monster's controller.`); }
  if (sanctuary && fairy(attacker) && r.damageToAttacker) { r.damageToAttacker = 0; r.notes.push(`${sanctuary.name}: no battle damage to the Fairy monster's controller.`); }
  if (!target && a.directHalf && r.damageToDefender && ((defenderBoard && defenderBoard.m1) || []).some((z) => { const c = cardIn(z); return c && c.exists; })) { r.damageToDefender = Math.floor(r.damageToDefender / 2); r.notes.push(`${attacker.name}: battle damage from its direct attack is halved.`); }
  if ((a.noBattleDamageAny || (target && t.noBattleDamageAny)) && (r.damageToDefender || r.damageToAttacker)) { r.damageToDefender = 0; r.damageToAttacker = 0; r.notes.push('No battle damage from this battle.'); }
  // Full-Force Strike: no battle damage from its attacks this turn. Bull Blader: none from this battle.
  if (turn != null && (attacker.fullForceTurn === turn || (target && (attacker.goringTurn === turn || target.goringTurn === turn))) && (r.damageToDefender || r.damageToAttacker)) { r.damageToDefender = 0; r.damageToAttacker = 0; r.notes.push('No battle damage from this battle.'); }
  // Blackwing - Boreas the Sharp: its attack this turn.
  if (turn && attacker.boreasTurn === turn && (r.damageToAttacker || r.attackerDestroyed)) { r.damageToAttacker = 0; r.attackerDestroyed = false; r.notes.push(`Boreas the Sharp: ${attacker.name} isn't destroyed, and its controller takes no battle damage.`); }
  // Destiny HERO - Dreadmaster: no battle damage from battles with these monsters this turn.
  if (turn && attacker.unhurtTurn === turn && r.damageToAttacker) { r.damageToAttacker = 0; r.notes.push(`${attacker.name}: its controller takes no battle damage this turn.`); }
  if (turn && target && target.unhurtTurn === turn && r.damageToDefender) { r.damageToDefender = 0; r.notes.push(`${target.name}: its controller takes no battle damage this turn.`); }
  if (target && a.noBattleDamageEither && (r.damageToDefender || r.damageToAttacker)) { r.damageToDefender = 0; r.damageToAttacker = 0; r.notes.push(`${attacker.name}: neither player takes battle damage from its attack.`); }
  // Number 73: Abyss Splash: card.halfBattleTurn, the turn its battle damage to the opponent is halved.
  const halved = (c) => !!c && c.halfBattleTurn != null && (c.halfBattleTurn === true || turn == null || c.halfBattleTurn === turn);
  if (r.damageToDefender && halved(attacker)) { r.damageToDefender = Math.floor(r.damageToDefender / 2); r.notes.push(`${attacker.name}: battle damage is halved.`); }
  if (r.damageToAttacker && halved(target)) { r.damageToAttacker = Math.floor(r.damageToAttacker / 2); r.notes.push(`${target.name}: battle damage is halved.`); }
  // Rod of the Mind's Eye: battle damage to its controller's opponent from the monster it's on becomes 1000.
  const rod = (c, b) => !!c && [...((b && b.st) || [])].map(cardIn).some((e) => e && e.exists && !e.set && !e.negated && e.name === "Rod of the Mind's Eye" && e.equippedTo && sameCopy(e.equippedTo, c));
  if (r.damageToDefender && rod(attacker, attackerBoard)) { r.damageToDefender = 1000; r.notes.push("Rod of the Mind's Eye: the battle damage becomes 1000."); }
  if (r.damageToAttacker && target && rod(target, defenderBoard)) { r.damageToAttacker = 1000; r.notes.push("Rod of the Mind's Eye: the battle damage becomes 1000."); }
  // Dark Scorpion Combination: a direct attack does 400.
  if (!target && r.damageToDefender && attacker.scorpionTurn != null && (turn == null || attacker.scorpionTurn === turn)) { r.damageToDefender = 400; r.notes.push('Dark Scorpion Combination: the battle damage becomes 400.'); }
  // Bubble Blaster: destroyed in its monster's place (substitutes.js), and that player takes no damage.
  const bubble = (c, b) => !!c && ((b && b.st) || []).map(cardIn).some((e) => faceUp(e) && !e.negated && e.name === 'Bubble Blaster' && e.equippedTo && sameCopy(e.equippedTo, c));
  if (r.attackerDestroyed && r.damageToAttacker && bubble(attacker, attackerBoard)) { r.damageToAttacker = 0; r.notes.push('Bubble Blaster: no battle damage from this battle.'); }
  if (target && r.targetDestroyed && r.damageToDefender && bubble(target, defenderBoard)) { r.damageToDefender = 0; r.notes.push('Bubble Blaster: no battle damage from this battle.'); }
  // Miracle Locus: card.harmlessTurn, the turn its battles don't damage the opponent.
  const mild = (c) => !!c && c.harmlessTurn != null && (c.harmlessTurn === true || turn == null || c.harmlessTurn === turn);
  if (r.damageToDefender && mild(attacker)) { r.damageToDefender = 0; r.notes.push(`${attacker.name}: the opponent takes no battle damage from its battles this turn.`); }
  if (r.damageToAttacker && mild(target)) { r.damageToAttacker = 0; r.notes.push(`${target.name}: the opponent takes no battle damage from its battles this turn.`); }
  // Continuous Destruction Punch: an attacker with less ATK than the DEF of the Defense Position monster it attacked.
  if (target && !r.attackerDestroyed && (target.set || target.defensePosition) && (Number(attacker.atk) || 0) < (Number(target.def) || 0) && ((defenderBoard && defenderBoard.st) || []).map(cardIn).some((c) => c && c.exists && !c.set && !c.negated && c.name === 'Continuous Destruction Punch')) { r.attackerDestroyed = true; r.notes.push(`Continuous Destruction Punch destroys ${attacker.name}.`); }
  const guarded = (c) => !!c && c.necroGuard != null && (turn == null || turn <= c.necroGuard);
  if (r.damageToAttacker && guarded(attacker)) { r.damageToAttacker = 0; r.notes.push('Necro Defender: no battle damage from this battle.'); }
  if (r.damageToDefender && guarded(target)) { r.damageToDefender = 0; r.notes.push('Necro Defender: no battle damage from this battle.'); }
  // Battle Waltz: neither player takes battle damage from attacks involving its Token.
  if ((r.damageToDefender || r.damageToAttacker) && [attacker, target].some((c) => c && c.name === 'Waltz Token')) { r.damageToDefender = 0; r.damageToAttacker = 0; r.notes.push('Waltz Token: neither player takes battle damage from this battle.'); }
  if (r.damageToDefender && attacker.harmless) { r.damageToDefender = 0; r.notes.push(`${attacker.name}: the opponent takes no battle damage from its battles.`); }
  if (r.damageToAttacker && target && target.harmless) { r.damageToAttacker = 0; r.notes.push(`${target.name}: the opponent takes no battle damage from its battles.`); }
  if (r.damageToDefender && a.foeNoBattleDamage) { r.damageToDefender = 0; r.notes.push(`${attacker.name}: the opponent takes no battle damage from its battles.`); }
  if (r.damageToAttacker && target && t.foeNoBattleDamage) { r.damageToAttacker = 0; r.notes.push(`${target.name}: the opponent takes no battle damage from its battles.`); }
  // Submarineroid: its direct attacks inflict its original ATK. Emissary of the Oasis; Daigusto Sphreez.
  if (!target && r.damageToDefender && ['Submarineroid', 'Sonic Shooter'].includes(attacker.name) && !attacker.negated && ((defenderBoard && defenderBoard.m1) || []).some((z) => { const c = cardIn(z); return c && c.exists; })) r.damageToDefender = Number(attacker.originalAtk ?? attacker.atk) || 0;
  const upNamed = (board, name) => faceUpCardsOf(board).some((c) => c.name === name && !c.negated);
  for (const [card, board, key, back] of [[attacker, attackerBoard, 'damageToAttacker', 'damageToDefender'], [target, defenderBoard, 'damageToDefender', 'damageToAttacker']]) {
    if (!card || !board || !r[key]) continue;
    if (upNamed(board, 'Emissary of the Oasis') && /Normal/.test(card.type || '') && /Monster/.test(card.type || '') && Number(card.levelNow || card.level) <= 3) { r[key] = 0; r.notes.push('Emissary of the Oasis: no battle damage is taken.'); }
    else if (target && !card.set && card.name !== 'Naturia Mosquito' && matchesFilter(card, { named: 'Naturia' }) && upNamed(board, 'Naturia Mosquito')) { r[back] = (r[back] || 0) + r[key]; r[key] = 0; r.notes.push('Naturia Mosquito: the battle damage goes to the other player.'); }
    else if (target && !card.set && matchesFilter(card, { named: 'Gusto' }) && upNamed(board, 'Daigusto Sphreez')) { r[back] = (r[back] || 0) + r[key]; r[key] = 0; r.notes.push('Daigusto Sphreez: the battle damage goes to the other player.'); }
  }
  // Heart-eartH: the battle damage its controller would take goes to the other player.
  if (target && r.damageToDefender && t.reflectBattleDamage) {
    r.damageToAttacker = (r.damageToAttacker || 0) + r.damageToDefender; r.damageToDefender = 0;
    r.notes.push(`${target.name}: the battle damage goes to the other player.`);
  }
  if (r.damageToAttacker && a.reflectBattleDamage) {
    r.damageToDefender = (r.damageToDefender || 0) + r.damageToAttacker; r.damageToAttacker = 0;
    r.notes.push(`${attacker.name}: the battle damage goes to the other player.`);
  }
  if (r.damageToDefender) {
    const shield = target && (t.noBattleDamage || noDamageFrom(target, attacker)) ? target
      : defenderBoard && (fieldCards(defenderBoard, attackerBoard, 'controllerNoBattleDamage')[0] || fieldCards(defenderBoard, attackerBoard, 'noDamageFromAttackers')[0]);
    if (shield) {
      r.damageToDefender = 0;
      r.notes.push(shield === target ? `${target.name}: its controller takes no battle damage.` : `${shield.name}: no battle damage is taken.`);
    }
  }
  // Intrigue Shield: no battle damage to the controller of the monster it's equipped to.
  const wearing = (c) => c && [attackerBoard, defenderBoard].flatMap((b) => (b ? faceUpCardsOf(b) : [])).find((s) => s.name === 'Intrigue Shield' && !s.negated && s.equippedTo && sameCopy(s.equippedTo, c));
  if (target && r.damageToDefender && wearing(target)) { r.damageToDefender = 0; r.notes.push('Intrigue Shield: no battle damage is taken.'); }
  if (r.damageToAttacker && wearing(attacker)) { r.damageToAttacker = 0; r.notes.push('Intrigue Shield: no battle damage is taken.'); }
  if (r.damageToAttacker) {
    const shield = a.noBattleDamage || noDamageFrom(attacker, target) ? attacker : attackerBoard && fieldCards(attackerBoard, defenderBoard, 'controllerNoBattleDamage')[0];
    if (shield) {
      r.damageToAttacker = 0;
      r.notes.push(shield === attacker ? `${attacker.name}: its controller takes no battle damage.` : `${shield.name}: no battle damage is taken.`);
    }
  }
  // Dragon Shield: "Neither player takes any battle damage from attacks involving it."
  const calm = target && noDamageBattle(attacker, target, [attackerBoard, defenderBoard]) || (!target && noDamageBattle(attacker, null, [attackerBoard, defenderBoard]));
  if (calm && (r.damageToDefender || r.damageToAttacker)) { r.damageToDefender = 0; r.damageToAttacker = 0; r.notes.push(`${calm.name}: neither player takes battle damage.`); }
  if (r.damageToDefender && prisonShields(defenderBoard)) { r.damageToDefender = 0; r.notes.push('Clock Tower Prison: no battle damage is taken.'); }
  if (r.damageToAttacker && prisonShields(attackerBoard)) { r.damageToAttacker = 0; r.notes.push('Clock Tower Prison: no battle damage is taken.'); }
  const holds = (board, card) => ((board && board.st) || []).map(cardIn).some((c) => c && c.exists && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card));
  const echo = (card, rules, board, n) => (card && n > 0 && rules.echoBattleDamage && (rules.echoBattleDamage === 'always' || (rules.echoBattleDamage === 'destroyed' ? card === target && r.targetDestroyed : holds(board, card))) ? n : 0);
  const toAttacker = echo(target, t, defenderBoard, r.damageToDefender), toDefender = echo(attacker, a, attackerBoard, r.damageToAttacker);
  if (toAttacker) { r.damageToAttacker = (r.damageToAttacker || 0) + toAttacker; r.notes.push(`${target.name}: the other player takes the same damage.`); }
  if (toDefender) { r.damageToDefender = (r.damageToDefender || 0) + toDefender; r.notes.push(`${attacker.name}: the other player takes the same damage.`); }
  if (saved.length) { r.saved = saved; r.turn = turn; }
  return r;
}

// Why the turn player may not go to this phase, as a sentence, or null.
// Queen Dragun Djinn: "Dragon-Type monsters you control cannot be destroyed by battle, except "Queen
// Dragun Djinn"." The face-up card on this monster's side that keeps it safe, or null.
export const TYPE_GUARD = /(?:^|\.\s+|\n)([A-Z][A-Za-z-]+?)(?:-Type)? monsters you control cannot be destroyed by battle(?:, except "([^"]+)")?\./;
export function typeGuard(card, board) {
  if (!card || !board) return null;
  return faceUpCardsOf(board).find((c) => {
    if (c.negated) return false;
    const m = (c.desc || '').match(TYPE_GUARD);
    return m && card.race === m[1] && card.name !== m[2] && /Monster/.test(card.type || '');
  }) || null;
}
// Earthbound Immortal Chacu Challhua: "While this card is in Defense Position, your opponent cannot
// conduct their Battle Phase."
const NO_BATTLE_IN_DEFENSE = /(?:^|\.\s+)While this card is in (?:face-up )?Defense Position, your opponent cannot conduct their Battle Phase\./i;
export function phaseProblem(phase, duel, username, boards = []) {
  if (phase === 'main2' && boards.some((b) => b && faceUpCardsOf(b).some((c) => c.name === 'Terminal World' && !c.negated))) return 'Terminal World: both players skip their Main Phase 2.';
  if (phase !== 'battle') return null;
  const lock = activeLocks(duel, username).find((l) => l.kind === 'noBattlePhase');
  if (lock) return `You activated ${lock.source} this turn, so you can't conduct your Battle Phase.`;
  const line = noBattlePhaseBy(boards);
  if (line) return line;
  const guard = boards[1] && faceUpCardsOf(boards[1]).find((c) => c.defensePosition && NO_BATTLE_IN_DEFENSE.test(c.desc || ''));
  return guard ? `${guard.name} is in Defense Position, so you can't conduct your Battle Phase.` : null;
}

// Why this monster may not be Summoned this way, as sentences.
//   how    'normal' (Normal Summon), 'set' (Normal Set) or 'special'
//   from   for a Special Summon: 'hand', 'deck', 'graveyard', 'banished' or 'extraDeck'
//   boards the Summoning player's board, then the other's; duel and username for locks
//   using  the card whose effect Summons it: what it stops you doing this turn is about other Summons
//          (Scapegoat's own Tokens)
// "This card can only be Special Summoned by ...", "Must be Special Summoned (from your hand) by ...": only by
// what it says, never brought back from the Graveyard ("Must first be" is another matter: once Summoned
// properly, it can be).
const OWN_WAY = new Map();
function ownWayOnly(card) {
  const desc = String((card && card.desc) || '').replace(/\s+/g, ' ');
  if (!OWN_WAY.has(desc)) OWN_WAY.set(desc, readOwnWay(card, desc));
  return OWN_WAY.get(desc);
}
const firstProperly = (card) => /Monster/.test(card.type || '') && /\bMust first be (?:\w+ )?(?:Special |Fusion |Synchro |Xyz |Ritual )?Summoned\b|\bThis (?:card|monster) can only be Special Summoned(?:,| from your (?:hand|Extra Deck)| by| if| while)/i.test(String(card.desc || ''));
function readOwnWay(card, desc) {
  if (!/Monster/.test(card.type || '') || /Must first be/i.test(desc)) return null;
  const fusion = desc.match(/\bMust be (Fusion|Synchro|Xyz|Ritual) Summoned (?:with|using)\b/i);
  if (fusion) return { method: fusion[1].toLowerCase() };
  if (/Must be Special Summoned with "Assault Mode Activate" \(or by its own effect\)/i.test(desc)) return { method: 'via', name: 'Assault Mode Activate', own: true };
  const by = desc.match(/\bMust be Special Summoned (?:by|with)(?: a| an)? "([^"]+)"/i);
  if (by) return { method: 'named', name: by[1] };
  if (/Must be Special Summoned by a card effect/i.test(desc)) return null;
  return /\bThis (?:card|monster) (?:cannot be Special Summoned,? except (?:by|if|while))\b|\bMust be Special Summoned (?:\(from your hand\) )?(?:by|while)\b/i.test(desc) ? { method: 'own' } : null;
}
export function summonProblems(card, { how, from, boards = [], duel, username, own = false, using = null, by = null } = {}) {
  const problems = [];
  const others = (l) => !(using && l.source === using.name);
  if (!card) return problems;
  const r = inPlay(card, boards[0] && { own: boards[0], other: boards[1] });
  // Normal Summons and Sets are for your own Main Phases.
  if ((how === 'normal' || how === 'set') && duel && duel.phase && username && !duel.result) {
    const act = how === 'set' ? 'Set a monster' : 'Normal Summon';
    if (duel.turnPlayer && duel.turnPlayer !== username) problems.push(`It isn't your turn. You can only ${act} in your own Main Phase, unless a card effect lets you.`);
    else if (!['main1', 'main2'].includes(duel.phase)) problems.push(`It's the ${PHASE_NAMES[duel.phase] || duel.phase}. You can only ${act} in Main Phase 1 or 2, unless a card effect lets you.`);
  }
  if ((how === 'normal' || how === 'set') && r.cannotNormalSummon) {
    problems.push(`${card.name} can't be Normal Summoned or Set${r.summonedBy ? `: ${r.summonedBy.replace(/\.$/, '')}` : ''}.`);
  }
  if (how === 'normal' && r.noNormalSummon && !r.cannotNormalSummon) {
    const rule = rulesOf(card).conditional.find((x) => x.kind === 'noNormalSummon');
    problems.push(`${card.name} can't be Normal Summoned${rule ? ` ${conditionText(rule.when)}` : ''}.`);
  }
  // Evilswarm monsters, the Noble Knights' kings: "You can only control 1 "X"." (face-up).
  const single = how !== 'set' && String(card.desc || '').match(/You can only control 1 (?:face-up )?"([^"]+)"/i);
  if (single && single[1] === card.name && faceUpCardsOf(boards[0] || {}).some((c) => c.name === card.name && !sameCopy(c, card))) problems.push(`You can only control 1 "${card.name}".`);
  if (how === 'set' && r.cannotNormalSet && !r.cannotNormalSummon) problems.push(`${card.name} can't be Normal Set.`);
  if (how !== 'set') {
    const warrior = boards.flatMap(faceUpCardsOf).find((c) => !sameCopy(c, card) && restrictionsOf(c).neitherPlayerSummons);
    if (warrior) problems.push(`${warrior.name} stops both players Summoning monsters.`);
  }
  // Tualatin: the Attribute chosen as it was Summoned (card.barsKind), for the other player.
  const barred = how !== 'set' && card.attribute && faceUpCardsOf(boards[1] || {}).find((c) => c.name === 'Tualatin' && !c.negated && c.barsKind === card.attribute);
  if (barred) problems.push(`${barred.name} stops you Summoning ${barred.barsKind} monsters.`);
  const noSummon = how !== 'set' && activeLocks(duel, username).find((l) => others(l) && l.kind === 'noSummon'
    // Genomix Fighter: "you cannot Normal or Special Summon monsters ..., except monsters with the declared Monster Type".
    && !(l.race && (how === 'flip' || !card.race || card.race === l.race)));
  if (noSummon) problems.push(noSummon.race ? `You activated ${noSummon.source} this turn, so you can only Summon ${noSummon.race} monsters.` : noSummon.foe ? `${noSummon.source} stops you Summoning monsters now (you can still Set).` : `You activated ${noSummon.source} this turn, so you can't Summon other monsters (you can still Set).`);
  if (how === 'special') {
    // The First Monarch: "you cannot Special Summon monsters, except monsters with this card's Attribute".
    const monarch = ((boards[0] || {}).m1 || []).map(cardIn).find((c) => c && c.exists && !c.set && !c.negated && c.trapMonster && c.name === 'The First Monarch' && c.attribute !== card.attribute);
    if (monarch) problems.push(`The First Monarch: you can only Special Summon ${monarch.attribute} monsters while you control it.`);
    const freely = IGNORES_CONDITIONS.has(by);
    if (r.cannotSpecialSummon && !freely) problems.push(`${card.name} can't be Special Summoned.`);
    // "Must be Fusion Summoned ...": never from the graveyard or banished (it was never "properly"
    // Summoned for a revival), and a Fusion/Synchro/Xyz one only from the Extra Deck.
    const only = freely ? null : r.onlySummonedBy || ownWayOnly(card);
    // by: the name of the card whose effect Summons it (none when it's moved by hand).
    if (only && only.method === 'via') {
      if (!(by && (by.includes(only.name) || (only.own && by === card.name)))) problems.push(`${card.name} can only be Special Summoned by the effect of a "${only.name}" card${only.own ? ' or its own' : ''}.`);
    } else if (only && only.method === 'viaXyz') {
      if (!faceUpCardsOf(boards[0]).some((c) => c.name === by && /xyz/i.test(`${c.type || ''} ${c.frameType || ''}`) && c.race === only.race)) problems.push(`${card.name} can only be Special Summoned by the effect of a ${only.race} Xyz Monster you control.`);
    } else if (only && !(only.method === 'own' && own)) {
      const way = only.method === 'own' ? 'by its own effect' : only.method === 'named' ? `with "${only.name}"` : `by ${only.method === 'xyz' ? 'Xyz' : only.method.charAt(0).toUpperCase() + only.method.slice(1)} Summon`;
      const revived = from === 'graveyard' || from === 'banished';
      const offPath = ['fusion', 'synchro', 'xyz'].includes(only.method) && (from === 'hand' || from === 'deck');
      if (revived || offPath) problems.push(`${card.name} can only be Special Summoned ${way}, not from the ${{ graveyard: 'graveyard', banished: 'banished cards', hand: 'hand', deck: 'Deck' }[from]}.`);
    }
    // "Must first be ...", and the older "can only be Special Summoned by ...": back from the Graveyard or
    // banished only once it has been Summoned properly (card.left: it went there from the field).
    else if (!freely && !own && (from === 'graveyard' || from === 'banished') && !(card.left && card.left.from === 'field') && firstProperly(card)) problems.push(`${card.name} can't be Special Summoned from there: it must be Summoned the way its text says first.`);
    if ((r.cannotSpecialSummonFrom || []).includes(from)) problems.push(`${card.name} can't be Special Summoned from the ${{ deck: 'Deck', hand: 'hand', banished: 'banished cards' }[from] || 'Graveyard'}.`);
    if (card.name === 'Tyrant Dragon' && from === 'graveyard') problems.push('Tyrant Dragon can only be Special Summoned from the Graveyard if you Tribute 1 Dragon monster.');
    if ((r.cannotSpecialSummonFrom || []).includes('graveUnlessField') && from === 'graveyard' && !(card.left && card.left.from === 'field')) problems.push(`${card.name} can only be Special Summoned from the Graveyard if it was sent there from the field.`);
    const stopper = [[boards[0], boards[1]], [boards[1], boards[0]]].flatMap(([b, o]) => (b ? fieldCards(b, o, 'neitherPlayerSpecialSummons') : []))[0];
    if (stopper) problems.push(`${stopper.name} stops both players Special Summoning.`);
    const ruler = faceUpCardsOf(boards[1]).find((c) => restrictionsOf(c).opponentNoSpecialSummon);
    if (ruler) problems.push(`${ruler.name} stops you Special Summoning.`);
    const lock = activeLocks(duel, username).find((l) => others(l) && l.kind === 'noSpecialSummon' && !l.except && !(l.from && !l.from.includes(from)));
    if (lock) problems.push(`You activated ${lock.source} this turn, so you can't Special Summon.`);
  }
  for (const l of activeLocks(duel, username)) {
    if (l.kind === 'lockedNoExtraSpecial' && how === 'special' && from === 'extraDeck') problems.push(`${l.source} stops you Special Summoning from the Extra Deck this turn.`);
    if (l.kind === 'noHighSpecial' && how === 'special' && (Number(card.level) || 0) >= (l.level || 5)) problems.push(`${l.source}: you can't Special Summon Level ${l.level || 5} or higher monsters this turn.`);
    if (l.kind === 'lockedNoHighSummon' && (how === 'normal' || how === 'special') && (Number(card.level) || 0) >= l.level) problems.push(`${l.source} stops you Normal or Special Summoning Level ${l.level} or higher monsters this turn.`);
  }
  return problems;
}

// May a card effect of this player target this card? byOwner: the effect is its owner's.
// by: the card whose effect it is, for the monsters only some cards can't target.
export function canBeTargeted(card, { byOwner, board, other, by = null }) {
  if (board && notTargetedBy(card, { by, own: board, foe: other, byOwner })) return false;
  // Mound of the Bound Creator, March of the Monarchs (lasting-rules.js).
  if (board && lastingProtection(card, [board, other], { byOpponent: !byOwner }).untargetable) return false;
  // King Dragun: the controller's face-up card shields its Type from the opponent's effects.
  if (!byOwner && board && !card.set && faceUpCardsOf(board).some((c) => restrictionsOf(c).shieldsTypeFromTargets && restrictionsOf(c).shieldsTypeFromTargets === card.race)) return false;
  if (board && vanishes(card, /Monster/.test(card.type || '') ? 'monsters' : 'spelltraps') && [...(board.graveyard || []), ...(board.st || []).map((s) => (s && s.card ? s.card : s))].some((c) => c && c.name === 'Ghostrick Vanish' && c.vanishTurn)) return false;
  if (!byOwner && notTargeted(card, board)) return false;
  // Amazoness Scouts: not by monster effects this turn (dropped at the turn's end: lockdown.js).
  if (card.scoutedTurn && !card.set && by && /Monster/.test(by.type || '')) return false;
  // Dark Fusion: "Your opponent cannot target it with card effects this turn" (dropped at the turn's end: lockdown.js).
  if ((!byOwner || card.untargetableByAll) && card.untargetableTurn && !card.set) return false;
  // Safe Zone: "your opponent cannot target it with card effects" (the player who controls Safe Zone).
  if (!card.set && (byOwner ? safeZoneOn(card, [other]) : safeZoneOn(card, [board]))) return false;
  // Leo, the Keeper of the Sacred Tree: except during its controller's Main Phase 2 (card.leoOpen, top-rules.js).
  if (!byOwner && !card.set && !card.negated && card.name === 'Leo, the Keeper of the Sacred Tree' && !card.leoOpen) return false;
  // Solemn Authority: while that Trap is face-up, by any other card's effect.
  if (card.solemnBy && !card.set && [board, other].some((b) => b && faceUpCardsOf(b).some((c) => c.name === 'Solemn Authority' && !c.negated && copyKey(c) === card.solemnBy))) return false;
  const u = restrictionsOf(card).untargetable;
  if (!u || card.set) return true;
  return u === 'opponent' ? !!byOwner : false;
}

// Is this monster unaffected by the effect of `by` (a card)? Only Spells and Traps are covered:
// the monster's own text ("This card is unaffected by Spell effects", Horus the Black Flame Dragon
// LV6) and face-up cards that shield monsters (Tyrant's Temper: "All face-up monsters on the field
// that you own are unaffected by other Trap Cards"). own / other: the monster's controller's board
// and the other one.
const PHASE_NAMES = { draw: 'Draw Phase', standby: 'Standby Phase', battle: 'Battle Phase', end: 'End Phase' };
export const HOLE_PROOF = /This card is unaffected by the effects of "Hole" Normal Trap Cards/i;
export const WOLVES = ['Chu-Ske the Mouse Fighter', 'Monk Fighter', 'Master Monk'];
export function isUnaffected(monster, { by, own, other }) {
  if (!faceUp(monster) || !by) return false;
  const kind = /Trap/.test(by.type || '') ? 'trap' : /Spell/.test(by.type || '') ? 'spell' : /Monster/.test(by.type || '') ? 'monster' : null;
  if (!kind) return false;
  // Forbidden Lance, Divine Dragon Knight Felgrand: unaffected by other cards this turn
  // (card.unaffectedTurn; the card that gave it still affects it). Dropped at the end of the turn.
  // The Traptrix: "unaffected by the effects of "Hole" Normal Trap Cards".
  if (kind === 'trap' && !monster.negated && by.race === 'Normal' && /\bHole\b/.test(by.name || '') && HOLE_PROOF.test(monster.desc || '')) return true;
  if (kind === 'trap' && madeWithDjinn(monster, DISSERERE)) return true;
  if (monster.name === 'Xyz Avenger' && !monster.negated && /xyz/i.test(by.type || '')) return true;
  // Dust Barrier: face-up Normal Monsters, from the Spells of its controller's opponent.
  if (kind === 'spell' && /Normal/.test(monster.type || '')) {
    const shields = (b) => ((b && b.st) || []).map(cardIn).some((c) => faceUp(c) && !c.negated && c.name === 'Dust Barrier' && c.user && by.user && c.user !== by.user);
    if (shields(own) || shields(other)) return true;
  }
  if (kind === 'spell' && [own, other].some((b) => ((b && b.st) || []).map(cardIn).some((c) => faceUp(c) && !c.negated && c.name === 'Metallizing Parasite - Lunatite' && c.equippedTo && sameCopy(c.equippedTo, monster) && c.user && by.user && c.user !== by.user))) return true;
  if (kind === 'spell' && monster.name === 'Gladiator Beast Alexander' && monster.specialSummoned && !monster.negated) return true;
  if (monster.standoff && !monster.defensePosition && !sameCopy(by, monster)) return true;
  const ups = (b, row) => ((b && b[row]) || []).map(cardIn).filter((c) => faceUp(c));
  // Lone Wolf: its player's only monster, from the opponent's monsters.
  if (kind === 'monster' && WOLVES.includes(monster.name) && ups(own, 'st').some((c) => c.name === 'Lone Wolf' && !c.negated) && !(ups(own, 'm1').some((c) => sameCopy(c, by)) || (own.graveyard || []).some((c) => c && sameCopy(c, by)))) return true;
  // Pole Position: the highest ATK on the field.
  if (kind === 'spell' && [own, other].some((b) => ups(b, 'st').some((c) => c.name === 'Pole Position' && !c.negated)) && (Number(monster.atk) || 0) >= Math.max(...[own, other].flatMap((b) => ups(b, 'm1')).map((c) => Number(c.atk) || 0))) return true;
  // Star Eater, Dododo Bot: while they attack (card.attackProof, lockdown.js), by any other card.
  if (monster.attackProof && !monster.negated && !sameCopy(by, monster)) return true;
  const shield = monster.unaffectedTurn;
  if (shield && shield.kinds && shield.kinds.includes(kind) && by.id !== shield.except) return true;
  // "by other card effects": not its own.
  const self = sameCopy(by, monster) ? null : inPlay(monster, { own, other }).unaffectedBy;
  if (Array.isArray(self) && self.includes(kind)) return true;
  const theirs = sameCopy(by, monster) ? null : inPlay(monster, { own, other }).unaffectedByOpponent;
  if (Array.isArray(theirs) && theirs.includes(kind)) {
    // The opponent's card: on their side of the field, or (used from anywhere) theirs by its owner.
    const on = (b) => ['m1', 'st'].some((row) => ((b && b[row]) || []).map(cardIn).some((c) => c && c.exists && sameCopy(c, by)));
    if (on(other) || (!on(own) && by.user && monster.user && by.user !== monster.user)) return true;
  }
  if (kind === 'monster') return false;
  if (own && lastingProtection(monster, [own, other]).unaffectedSpellTrap) return true;
  for (const [board, mine] of [[own, true], [other, false]]) {
    for (const shield of faceUpCardsOf(board)) {
      if (shield === by || (sameCopy(shield, by) && shield.name === by.name)) continue; // "other" Trap Cards
      const rule = inPlay(shield, { own: board, other: mine ? other : own }).shieldsMonsters;
      if (!rule || !rule.kinds.includes(kind)) continue;
      if (rule.whose === 'own' && !mine) continue;
      if (rule.nonEffect && isEffectMonster(monster)) continue;
      return true;
    }
  }
  return false;
}

// One restriction in plain words (without its condition).
function ruleText(kind, value, card, turn) {
  switch (kind) {
    case 'cannotAttack': return "Can't attack";
    case 'noDefenseChange': return "Can't be changed to Defense Position, except by a card effect";
    case 'cannotAttackTurnSummoned': return card.summonedTurn === turn ? "Can't attack this turn: it was Summoned this turn" : "Can't attack the turn it's Summoned";
    case 'cannotAttackTurnSpecial': return card.summonedTurn === turn && card.specialSummoned ? "Can't attack this turn: it was Special Summoned this turn" : "Can't attack the turn it's Special Summoned";
    case 'cannotAttackDirectly': return "Can't attack directly";
    case 'canAttackDirectly': return 'Can attack directly';
    case 'attacksAllOnce': return 'Can attack each of your opponent\'s monsters once';
    case 'othersCannotAttack': return "Your other monsters can't attack";
    case 'cannotBeAttacked': return "Can't be attacked";
    case 'indestructibleByBattle': return "Can't be destroyed by battle";
    case 'indestructibleByEffects': return `Can't be destroyed by ${value === 'opponent' ? "your opponent's card effects" : value === 'spellTrap' ? 'Spell/Trap effects' : 'card effects'}`;
    case 'indestructibleByBattleOnce': return card.battleSavedTurn === turn ? 'Once per turn, it can\'t be destroyed by battle (used this turn)' : "Once per turn, it can't be destroyed by battle";
    case 'piercing': return 'Inflicts piercing damage';
    case 'noBattleDamage': return 'Its controller takes no battle damage from its battles';
    case 'echoBattleDamage': return 'The other player takes the same battle damage its controller takes from its battles';
    case 'unaffectedByOpponent': return `Unaffected by the opponent's ${value.length > 2 ? 'card' : value.map((k) => (k === 'spell' ? 'Spell' : 'Trap')).join('/')} effects`;
    case 'reflectBattleDamage': return 'The battle damage its controller would take from its battles goes to the other player';
    case 'untargetable': return value === 'both' ? "Card effects can't target it" : "Your opponent's card effects can't target it";
    case 'neitherPlayerSpecialSummons': return "Neither player can Special Summon while it's face-up";
    case 'cannotNormalSummon': return "Can't be Normal Summoned or Set";
    case 'noNormalSummon': return "Can't be Normal Summoned";
    case 'cannotSpecialSummon': return "Can't be Special Summoned";
    case 'opponentMonstersCannotAttack': return "Your opponent's monsters can't attack";
    case 'controllerNoBattleDamage': return 'Its controller takes no battle damage';
    case 'halvesDamage': return `The battle damage it inflicts is halved unless it has "${value}" as material`;
    case 'doublesDamageWhenAttacked': return 'The battle damage its attacker\'s controller takes is doubled';
    case 'fairyNoBattleDamage': return 'No battle damage to the controller of a Fairy monster from its battles';
    case 'noDamageFromAttackers': return 'Its controller takes no battle damage from attacking monsters';
    case 'attractsAttacks': return "Your opponent's monsters can only attack this one";
    case 'unaffectedBy': return `Unaffected by ${value.map((k) => (k === 'spell' ? 'Spell' : k === 'monster' ? 'other monster' : 'Trap')).join(' and ')} effects`;
    case 'shieldsMonsters': return `${value.whose === 'own' ? 'Your face-up monsters are' : value.nonEffect ? 'Face-up monsters, except Effect Monsters, are' : 'Face-up monsters are'} unaffected by other ${value.kinds.map((k) => (k === 'spell' ? 'Spell' : 'Trap')).join(' and ')} Cards`;
    default: return null;
  }
}

// A card's restrictions in plain sentences, for Examine. turn: duel.turn, for this turn's ones;
// ctx: { own, other } boards, to say whether a conditional one applies now.
export function describeRestrictions(card, turn, ctx) {
  if (!card) return [];
  const { always, conditional } = rulesOf(card);
  const out = [];
  if (card.negated && card.exists) out.push(card.negated === true || typeof card.negated === 'number' ? 'Its effects are negated.' : `Its effects are negated by ${card.negated}.`);
  for (const [kind, value] of Object.entries(always)) {
    if (kind === 'cannotNormalSet' && always.cannotNormalSummon) continue;
    const text = kind === 'cannotNormalSet' ? "Can't be Normal Set" : ruleText(kind, value, card, turn);
    if (text) out.push(`${text}.`);
  }
  if (card.noAttackTurn === turn) out.push("Can't attack this turn.");
  if (card.neverAttacks) out.push("Can't attack.");
  if (card.noDirectTurn === turn) out.push("Can't attack directly this turn.");
  if (card.starredBy != null) out.push("Can't attack or change its battle position (Prevention Star).");
  if (card.chainedNoAttack) out.push(`Can't attack (${card.chainedNoAttack}).`);
  for (const rule of conditional) {
    const text = ruleText(rule.kind, rule.value, card, turn);
    if (!text) continue;
    const now = ctx && ctx.own ? (holds(rule.when, card, ctx) ? ' (applies now)' : " (doesn't apply now)") : '';
    out.push(`${text} ${conditionText(rule.when)}${now}.`);
  }
  return out;
}

// Short labels for what holds for a card now, for showing on it ("Can't attack", "Piercing").
// ctx: { own, other } boards, for conditional ones.
export function restrictionLabels(card, turn, ctx) {
  // Elemental HERO Prisma's borrowed name, until the End Phase.
  const r = inPlay(card, ctx);
  const out = card && card.nameAs ? [`Treated as "${card.nameAs}"`] : [];
  if (card.negated && card.exists) out.push('Negated');
  const leaves = countdownLabel(card, turn);
  if (leaves) out.push(leaves);
  if (r.cannotAttack || card.neverAttacks || card.noAttackTurn === turn || (r.cannotAttackTurnSummoned && card.summonedTurn === turn) || (r.cannotAttackTurnSpecial && card.summonedTurn === turn && card.specialSummoned) || (ctx && equipStopsAttack(card, [ctx.own, ctx.other]))) out.push("Can't attack");
  if (r.indestructibleByBattle || (r.indestructibleByBattleOnce && card.battleSavedTurn !== turn)) out.push('Battle-proof');
  if (r.piercing) out.push('Piercing');
  if (r.canAttackDirectly) out.push('Direct attack');
  if (r.cannotBeAttacked) out.push('Unattackable');
  if (r.untargetable && !card.set) out.push('No target');
  // Its own text, or a face-up card shielding it (Tyrant's Temper).
  const proof = ['spell', 'trap'].filter((k) => (Array.isArray(r.unaffectedBy) && r.unaffectedBy.includes(k))
    || (ctx && ctx.own && isUnaffected(card, { by: { id: -1, name: '', type: k === 'spell' ? 'Spell Card' : 'Trap Card' }, own: ctx.own, other: ctx.other })));
  if (proof.length && !card.set) out.push(`${proof.map((k) => (k === 'spell' ? 'Spell' : 'Trap')).join('/')}-proof`);
  return out;
}

export { monstersOf };

// ---- "cannot be Tributed" ----
// Why this monster can't be Tributed (null if it can). use: 'summon' (for a Tribute Summon, of
// summoning) or 'effect' (a card's cost or effect).
//   "While this card is face-up on the field, it cannot be Tributed." (the Dustons, Summoner Monk)
//   "This card cannot be Tributed for a Tribute Summon." (Nimble Musasabi, Fox Fire)
//   "..., except for a Tribute Summon." (Level Eater), "... except for the Tribute Summon of a
//   "Steelswarm" monster" / "of a Warrior-Type monster", "Cannot be Tributed by card effects"
//   card.noTributeSummon: a Token made by an effect that says so (Scapegoat, Multiply).
//   "If you Tribute Summon this card, the Tribute must be DARK": MUST_BE, by the monster Summoned.
const MUST_BE = { 'Simorgh, Bird of Divinity': 'WIND', 'Lich Lord, King of the Underworld': 'DARK', Jawsman: 'WATER', 'Diabolos, King of the Abyss': 'DARK' };
const mustBe = (c) => (c && Object.prototype.hasOwnProperty.call(MUST_BE, c.name) ? MUST_BE[c.name] : null);
// Victory Dragon, Testament of the Arcane Lords ("Tribute 3 Spellcaster-Type monsters"), Troposphere
// ("the Tribute must be Winged Beast-Type"), Flamvell Commando ("by Tributing 1 "Flamvell" monster").
const TRIBUTE_RACE = /(?:must be Tribute Summoned by (?:Tributing|offering)|To Tribute Summon this card, you must Tribute) 3 ([A-Z][A-Za-z-]*(?: [A-Z][a-z]+)?)-Type monsters|If you Tribute Summon this card, the Tribute must be ([A-Z][A-Za-z-]*(?: [A-Z][a-z]+)?)-Type/;
const TRIBUTE_NAMED = /(?:This card can only be Normal Summoned by Tributing 1|Requires 3) "([^"]+)" (?:monster you control|Tributes)/;
// Cards that Special Summon "ignoring its Summoning conditions".
const IGNORES_CONDITIONS = new Set(['Ultimate Ancient Gear Golem', 'Spell Gear', 'Level Modulation', 'Dark Flattop', 'Assault Revival', 'Rainbow Gravity']);
export function tributeRule(card) {
  const d = String((card && card.desc) || ''), race = TRIBUTE_RACE.exec(d), named = TRIBUTE_NAMED.exec(d);
  return race ? { race: race[1] || race[2] } : named ? { named: named[1] } : null;
}
export function tributeBlock(card, use, summoning) {
  if (!card) return null;
  const rule = use === 'summon' && summoning && !summoning.setting ? tributeRule(summoning) : null;
  if (use === 'summon' && summoning && summoning.name === 'Infernal Incinerator' && (Number(card.atk) || 0) < 2000) return `Infernal Incinerator needs a Tribute with 2000 or more ATK (${card.name} has less).`;
  if (rule && !(rule.race ? card.race === rule.race : String(card.name || '').includes(rule.named))) return `${summoning.name} must be Tribute Summoned by Tributing ${rule.race || `"${rule.named}"`} monsters.`;
  const attribute = use === 'summon' && mustBe(summoning);
  if (attribute && card.attribute !== attribute) return `${summoning.name} needs ${attribute} Tributes (${card.name} is ${card.attribute || 'not a monster with one'}).`;
  // Mind Control: "it cannot ... be Tributed" while it's borrowed (card.noTributeTurn).
  if (card.chainedNoAttack === 'Grapple Blocker') return `Grapple Blocker stops ${card.name} being Tributed.`;
  if (card.noUseTurn != null) return `${card.name} can't be Tributed this turn.`; // Duston Roller
  if (card.keysOf != null && use !== 'summon') return `${card.name} can only be Tributed for a Tribute Summon (Corrupted Keys).`;
  if (card.mopped) return `${card.name} can't be Tributed (Magicalized Duston Mop).`;
  if (card.name === 'Ceremonial Token' && use !== 'summon') return `${card.name} can only be Tributed for the Tribute Summon of an "Earthbound Immortal" monster.`;
  if (card.cannotTribute) return `${card.name} can't be Tributed.`; // Zenmailfunction (step.markOnSummon)
  if (card.noTributeTurn != null && card.controlTaken) return `${card.name} can't be Tributed this turn.`;
  // Dandylion's Tokens: not for a Tribute Summon the turn they were Summoned (summoning.turn, when known).
  if (card.noTributeSummonTurn != null && use === 'summon' && (!summoning || summoning.turn == null || summoning.turn === card.noTributeSummonTurn)) return `${card.name} can't be Tributed for a Tribute Summon this turn.`;
  if (card.noTributeSummon && use === 'summon') {
    const only = card.noTributeSummon !== true ? card.noTributeSummon : null;
    if (only && only.attribute ? !(summoning && summoning.attribute === only.attribute) : !only || !summoning || !String(summoning.name || '').includes(only)) return `${card.name} can't be Tributed for a Tribute Summon.`;
  }
  const d = String(card.desc || '').replace(/\([^)]*\)/g, ' ');
  const m = d.match(/(?:^|\.\s+|\n)(?:While this card is face-up on the field, it|This (?:face-up )?card(?: on the field)?|Cannot) (?:cannot )?be Tributed([^.]*)\./i);
  if (!m) return null;
  const rest = m[1].trim();
  const no = `${card.name} can't be Tributed${use === 'summon' ? ' for this' : ''}.`;
  if (/^by card effects/i.test(rest)) return use === 'effect' ? no : null;
  if (/^for a Tribute Summon/i.test(rest)) return use === 'summon' ? no : null;
  // Ra's Disciple: "except for the Tribute Summon of "Slifer the Sky Dragon", "Obelisk the Tormentor", or "The Winged Dragon of Ra"".
  const names = rest.match(/^,?\s*except for the Tribute Summon of ((?:"[^"]+",? )+(?:or|and) "[^"]+")/i);
  if (names) {
    const list = [...names[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    if (use !== 'summon') return no;
    return list.includes(summoning && summoning.name) ? null : `${card.name} can only be Tributed for ${list.join(', ')}.`;
  }
  const except = rest.match(/^,?\s*except for (?:a|the) Tribute Summon(?: of (?:a|an) (?:"([^"]+)"|([A-Za-z]+)(?:-Type)?) monster)?/i);
  if (except) {
    if (use !== 'summon') return no;
    if (!except[1] && !except[2]) return null;
    const ok = except[1] ? String((summoning && summoning.name) || '').includes(except[1]) : summoning && summoning.race === except[2];
    return ok ? null : `${card.name} can only be Tributed for ${except[1] ? `a "${except[1]}"` : `a ${except[2]}`} monster.`;
  }
  return no;
}

// How many attacks a monster may declare in a Battle Phase: 2 for "This card can make a second
// attack during each Battle Phase" (Cyber Twin Dragon), and, with always: false left out, for
// "If this attacking card destroys an opponent's monster by battle: It can make a second attack in
// a row" (Black Luster Soldier - Envoy of the Beginning), which only the player can judge.
export const MATERIAL_ATTACKS = /this card can attack your opponent's monsters a number of times equal to the number of Fusion Materials used for its Fusion Summon/i;
const TWICE_EACH = /(?:^|[.●]\s+|\n)This card can attack twice during (?:each|the same) Battle Phase/;
export function attacksAllowed(slot, { always = false, turn = null } = {}) {
  const card = cardIn(slot);
  if (!card) return 1;
  // Daigusto Phoenix's target: twice this turn.
  // Evil HERO Infernal Gainer's target; Armed Samurai - Ben Kei (card.equipCount, top-rules.js).
  if (card.twiceEachBattle || (card.twiceNow && !card.negated)) return 2;
  if (!card.negated && /For each Equip Card equipped to this card, it gains 1 additional attack/i.test(String(card.desc || ''))) return 1 + (Number(card.equipCount) || 0);
  if (!card.negated && ['Chain Thrasher', 'Tyrant Dragon', 'Helios Trice Megistus', 'Rose Tentacles', 'Vision HERO Trinity'].includes(card.name)) return 1 + (Number(card.moreAttacks) || 0);
  if (turn && card.attackTwiceTurn === turn) return 1 + (card.attackExtra != null ? Number(card.attackExtra) || 0 : 1);
  // Shooting Quasar Dragon: as many times as it had non-Tuner Synchro Materials.
  if (!card.negated && /maximum number of attacks per Battle Phase equals the number of non-Tuner monsters used as its Synchro Material/i.test(String(card.desc || ''))) return Math.max(1, (card.materialsUsed || []).filter((m) => m && !m.tuner).length);
  // Chimeratech Overdragon: as many times as it had Fusion Materials.
  if (!card.negated && MATERIAL_ATTACKS.test(String(card.desc || '')) && (card.materialsUsed || []).length) return card.materialsUsed.length;
  if (card.negated || geminiWaiting(card)) return 1;
  // Arcana Force EX - The Dark Ruler: only when its coin came up heads.
  if (card.name === 'Arcana Force EX - The Dark Ruler') return card.arcana === 'heads' ? 2 : 1;
  const text = String(card.desc || '');
  if (/This card can attack 3 times during each Battle Phase/.test(text)) return 3; // Hydra Viper
  if (/(?:This card can|Can) make a second attack during each Battle Phase/.test(text)) return 2;
  // Darkness Destroyer, Wattmole; Chthonian Emperor Dragon ("the same Battle Phase").
  if (TWICE_EACH.test(text)) return 2;
  // "can attack all monsters your opponent controls once each": up to one attack on each of them
  // (attackProblems keeps the rest to monsters it hasn't battled this turn).
  if (/This card can attack (?:all monsters your opponent controls,? once each|all face-up LIGHT monsters your opponent controls once each|every monster your opponent controls)/i.test(text) || card.sweeps || (card.waveTurn != null && card.waveTurn === turn)) return 5;
  if (!always && /If this attacking card destroys an opponent's monster by battle: It can make a second attack in a row/i.test(text)) return 2;
  return 1;
}

// Majesty's Fiend: "Neither player can activate monster effects." The card stopping it, or null.
export function monsterEffectsBlocked(card, boards) {
  if (!card || !/Monster/.test(card.type || '')) return null;
  return (boards || []).flatMap(faceUpCardsOf).find((c) => restrictionsOf(c).noMonsterEffects) || null;
}

// Why this monster can't be a Synchro or Xyz Material for `summoning`, or null.
//   kind  'synchro' | 'xyz'
export function materialBlock(card, kind, summoning) {
  if (!card) return null;
  if (card.noUseTurn != null) return `${card.name} can't be used as a material this turn.`; // Duston Roller
  if (kind === 'synchro' && ['Steelswarm Cell', 'Steelswarm Scout'].includes(card.name) && !card.negated) return `${card.name} can't be used as a Synchro Material.`;
  if (kind === 'synchro' && card.noSynchroMaterial) return `${card.name} can't be used as a Synchro Material.`;
  // Blackwing - Kochi the Daybreak.
  if (kind === 'synchro' && card.specialSummoned && /If this card was Special Summoned, it cannot be used as a Synchro Material/i.test(card.desc || '')) return `${card.name} was Special Summoned, so it can't be used as a Synchro Material.`;
  if (kind === 'synchro' && card.noSynchroTurn != null) return `${card.name} can't be used as a Synchro Material${card.noSynchroTurn >= 1e6 ? '' : ' this turn'}.`;
  const r = restrictionsOf(card);
  const word = { synchro: 'a Synchro', xyz: 'an Xyz', fusion: 'a Fusion' }[kind];
  if (card.mopped) return `${card.name} can't be used as ${word} Material (Magicalized Duston Mop).`;
  if (r.noAnyMaterial) return `${card.name} can't be used as ${word} Material.`;
  if (kind === 'fusion') return r.noFusionMaterial ? `${card.name} can't be used as a Fusion Material.` : null;
  // "except for the ... of a Warrior-Type / "Constellar" monster".
  const only = (no) => (no.race ? (summoning && String(summoning.race || '').toLowerCase() === no.race.toLowerCase() ? null : `${card.name} can only be ${word} Material for a ${no.race} monster.`)
    : no.archetype ? (summoning && inGroup(summoning, no.archetype) ? null : `${card.name} can only be ${word} Material for a "${no.archetype}" monster.`) : undefined);
  if (kind === 'xyz') {
    // Xyz Remora: the monsters it Summoned.
    if (card.onlyXyzFor && !(summoning && summoning.attribute === card.onlyXyzFor)) return `${card.name} can only be an Xyz Material for a ${card.onlyXyzFor} monster.`;
    const no = r.noXyzMaterial;
    if (!no) return null;
    if (no.attribute && no.race) return summoning && summoning.attribute === no.attribute && summoning.race === no.race ? null : `${card.name} can only be an Xyz Material for a ${no.attribute} ${no.race} monster.`;
    if (no.attribute) return summoning && summoning.attribute === no.attribute ? null : `${card.name} can only be an Xyz Material for a ${no.attribute} monster.`;
    if (no !== true) return only(no);
    return `${card.name} can't be used as an Xyz Material.`;
  }
  // Pain Painter: the monsters it made Level 2.
  if (card.onlySynchroFor && String((summoning && summoning.race) || '').toLowerCase() !== card.onlySynchroFor.toLowerCase()) return `${card.name} can only be a Synchro Material for a ${card.onlySynchroFor} monster.`;
  if (card.onlySynchroNamed && !String((summoning && summoning.name) || '').includes(card.onlySynchroNamed)) return `${card.name} can only be a Synchro Material for a "${card.onlySynchroNamed}" monster.`; // Vylon Element
  const no = r.noSynchroMaterial;
  if (!no) return null;
  if (no === true) return `${card.name} can't be used as a Synchro Material.`;
  if (no.race || no.archetype) return only(no);
  if (no.levelMin) return summoning && Number(summoning.level) >= no.levelMin ? null : `${card.name} can only be a Synchro Material for a Level ${no.levelMin} or higher monster.`;
  const line = String((summoning && summoning.desc) || '').split(/\r?\n/)[0];
  return new RegExp(`"[^"]*${no.listsTuner}[^"]*"`, 'i').test(line) ? null : `${card.name} can only be a Synchro Material for a monster that lists a "${no.listsTuner}" Tuner.`;
}

// Debris Dragon: "The other Synchro Material(s) cannot be Level 4." The problems with these materials.
// Tuners whose other Synchro Materials come (or may come) from the hand (card.fromHand on those chosen there).
//   named: only these; hand: how many must be from the hand; summoning: only for these monsters.
const HAND_TUNERS = {
  'T.G. Cyber Magician': { named: 'T.G.', summoning: 'T.G.', handOnly: true },
  'Mara of the Nordic Alfar': { named: 'Nordic', exactly: 2 },
  'Malefic Parallel Gear': { named: 'Malefic', exactly: 1 },
  'Eccentric Boy': { exactly: 1 },
  'Mecha Phantom Beast Blue Impala': { named: 'Mecha Phantom Beast' },
};
const handTuner = (c, summoning) => { const t = c && !c.negated && HAND_TUNERS[c.name]; return t && (!t.summoning || !summoning || matchesFilter(summoning, { named: t.summoning })) ? t : null; };
// The cards in the hand that could join these materials: [{ card, index }].
export function handMaterials(materials, summoning, hand) {
  const t = materials.map((m) => handTuner(m, summoning)).find(Boolean);
  return t ? (hand || []).map((card, index) => ({ card, index })).filter(({ card }) => card && matchesFilter(card, { kind: 'monster', ...(t.named ? { named: t.named } : {}) }) && !/Tuner|Fusion|Synchro|XYZ/i.test(card.type || '')) : [];
}
export function otherMaterialProblems(materials, levelOf) {
  const out = [];
  for (const m of materials) {
    const t = handTuner(m);
    const rest = materials.filter((o) => o !== m);
    if (t && t.named && !t.handOnly && rest.some((o) => !matchesFilter(o, { named: t.named }))) out.push(`With ${m.name}, all the other materials must be "${t.named}" monsters.`);
    if (t && t.exactly && (rest.length !== t.exactly || rest.some((o) => !o.fromHand))) out.push(`With ${m.name}, the other material${t.exactly === 1 ? '' : 's'} must be ${t.exactly} ${t.named ? `"${t.named}" ` : ''}monster${t.exactly === 1 ? '' : 's'} from your hand.`);
    // Scrap Chimera: "all other Synchro Material Monsters must also be "Scrap" monsters".
    // Vanadis of the Nordic Ascendant: "all other Synchro Materials must be "Nordic" monsters".
    const all = String((m && m.desc) || '').match(/all other Synchro Material(?: Monster)?s must (?:also )?be "([^"]+)" monsters/i);
    if (all && materials.some((o) => o !== m && !String((o && o.name) || '').includes(all[1]))) out.push(`With ${m.name}, all the materials must be "${all[1]}" monsters.`);
    // Royal Swamp Eel: "must be Fish-Type"; Fishborg Blaster: "must be WATER".
    const kindOf = String((m && m.desc) || '').match(/all (?:the )?other Synchro Material Monsters must be (?:([A-Z][a-z-]+)-Type|(DARK|LIGHT|EARTH|WATER|FIRE|WIND))\b/);
    if (kindOf && materials.some((o) => o !== m && !matchesFilter(o, kindOf[1] ? { race: kindOf[1] } : { attribute: kindOf[2] }))) out.push(`With ${m.name}, all the other materials must be ${kindOf[1] || kindOf[2]} monsters.`);
    // Blackwing - Steam the Cloak, once its own effect brought it back (card.steamCloak).
    if (m && m.steamCloak && materials.some((o) => o !== m && !String((o && o.name) || '').includes('Blackwing'))) out.push(`With ${m.name}, all the materials must be "Blackwing" monsters.`);
    const no = String((m && m.desc) || '').match(/The other Synchro Materials?(?:\(s\))? cannot be Level (\d+)/i);
    if (no && materials.some((o) => o !== m && levelOf(o) === Number(no[1]))) out.push(`With ${m.name}, the other materials can't be Level ${no[1]}.`);
  }
  return out;
}

// Horus the Black Flame Dragon LV4: may control of this card change now? (Only while face-up.)
// boards: both players', for the Element monsters ("● WATER": while a WATER monster is on the field).
export const ELEMENT_KEEPS = ['Element Magician', 'Element Soldier', 'Element Valkyrie'];
export const attributeOnField = (boards, attribute) => (boards || []).some((b) => ((b && b.m1) || []).map((s) => (s && s.card ? s.card : s)).some((c) => c && c.exists && !c.set && matchesFilter(c, { attribute })));
export const controlCanSwitch = (card, boards = []) => !(card && card.exists && !card.set && (restrictionsOf(card).controlCannotSwitch || (!card.negated && ELEMENT_KEEPS.includes(card.name) && attributeOnField(boards, 'WATER'))));

// Whether a destroying effect can't destroy this monster ("cannot be destroyed by card effects").
// by: { opponent: the effect is the monster's controller's opponent's, spellTrap: a Spell/Trap's }.
// Malefic Stardust Dragon: "Face-up Field Spell Cards cannot be destroyed by effects"; Imperial Custom: "Face-up
// Continuous Traps cannot be destroyed ..., except "Imperial Custom""; Fusion Sword Murasame Blade for itself.
export const FIELDS_SAFE = /Face-up Field Spell Cards cannot be destroyed by (?:card )?effects/i;
export const TRAPS_SAFE = /Face-up Continuous Traps cannot be destroyed by battle or card effect/i;
// Ancient City - Rainbow Ruins, with a "Crystal Beast" in its player's Spell & Trap Zone.
const ruinsSafe = (card, boards) => !card.negated && card.name === 'Ancient City - Rainbow Ruins' && boards.some((b) => { const st = ((b && b.st) || []).map(cardIn).filter((c) => c && c.exists && !c.set); return st.some((c) => sameCopy(c, card)) && st.some((c) => /Monster/.test(c.type || '') && /Crystal Beast/.test(c.name || '')); });
export function spellTrapProof(card, boards) {
  if (!card || card.set) return false;
  if (ruinsSafe(card, boards)) return true;
  if (!card.negated && (card.name === 'Rising Sun Slash' || inPlay(card).indestructibleByEffects === 'any')) return true;
  const ups = boards.flatMap(faceUpCardsOf).filter((c) => !c.negated);
  if (/Spell/.test(card.type || '') && card.race === 'Field' && ups.some((c) => FIELDS_SAFE.test(c.desc || ''))) return true;
  return /Trap/.test(card.type || '') && card.race === 'Continuous' && card.name !== 'Imperial Custom' && ups.some((c) => TRAPS_SAFE.test(c.desc || ''));
}
export function effectProof(card, by = {}) {
  if (!card) return false;
  if (card.effectProof) return true; // Vehicroid Connection Zone
  // by.boards: [the monster's controller's board, the other] (lasting-rules.js).
  if (by.boards && lastingProtection(card, by.boards, { byOpponent: !!by.opponent }).noEffectDestroy) return true;
  if (by.boards && equipRuleOn(card, by.boards, EQUIP_NO_EFFECT_DESTRUCTION)) return true;
  if (by.boards && by.opponent && equipRuleOn(card, by.boards, EQUIP_NO_FOE_DESTRUCTION)) return true; // Inzektor Gauntlet
  if (card.negated) return false;
  const v = inPlay(card).indestructibleByEffects;
  return v === 'any' || (v === 'opponent' && !!by.opponent) || (v === 'spellTrap' && !!by.spellTrap);
}

// General Raiho of the Ice Barrier: a monster's effect activated on the field costs its player a discard, or
// it's negated. The face-up one on the other side, or null.
export function raihoOver(card, self, theirs) {
  if (!card || !/Monster/.test(card.type || '') || !self || self.zone !== 'monsters' || self.side === 'theirs') return null;
  return ((theirs && theirs.m1) || []).map((s) => (s && s.card ? s.card : s)).find((c) => c && c.exists && !c.set && !c.negated && c.name === 'General Raiho of the Ice Barrier') || null;
}
export const RAIHO_DISCARD = { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard', discard: true };
// A turn-long mark of this player's (Spirit Elimination, Chain Material).
export const markOf = (duel, user, kind) => ((duel && duel.locks) || []).find((l) => l && l.kind === kind && l.by === user && l.turn === duel.turn) || null;
// Spirit Elimination: monsters about to be banished from its player's graveyard, and the monsters that can go
// instead: { gone, instead, n } for that side, or null.
export function spiritSwap(step, picks, board, side) {
  if (step.do !== 'move' || step.to !== 'banished') return null;
  const gone = picks.filter((p) => p.side === side && p.zone === 'graveyard' && p.card && /Monster/.test(p.card.type || ''));
  const instead = ((board && board.m1) || []).map((s, index) => ({ card: s && s.card ? s.card : s, index })).filter((x) => x.card && x.card.exists && !x.card.isToken)
    .map((x) => ({ key: `${side}:monsters:${x.index}`, card: x.card, side, zone: 'monsters', index: x.index }));
  return gone.length && instead.length ? { gone, instead, n: Math.min(gone.length, instead.length) } : null;
}
export const swapped = (picks, swap, chosen) => [...picks.filter((p) => !swap.gone.slice(0, chosen.length).includes(p)), ...chosen.map((o) => ({ ...o }))];
