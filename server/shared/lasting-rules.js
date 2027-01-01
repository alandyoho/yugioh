// Lasting rules: sentences on face-up cards (Continuous and Field Spells and Traps, and monsters'
// continuous effects) that hold for as long as the card is face-up and not negated.
//
//   position     Level Limit - Area B, Dragon Capture Jar, Final Attack Orders: the monsters they
//                name are changed to that position (by the server, applyLastingRules), and with
//                `locked` can't change position.
//   noAttack     Insect Barrier, Grave of the Super Ancient Organ: those monsters can't attack
//                (summonTurn: Vengeful Bog Spirit, only the turn they're Summoned).
//   oneAttack    The Dark Door: only 1 monster can attack each Battle Phase.
//   attackCost   Toll (pay LP), Gravekeeper's Servant (send the top card of the Deck): what a player
//                pays to declare an attack (attackCosts).
//   noEffects    Soul Drain (monsters in the GY or banished), Grave of the Super Ancient Organ
//                (those monsters on the field): their effects can't be activated.
//   protect      Mound of the Bound Creator, March of the Monarchs: those monsters can't be
//                targeted and/or destroyed by card effects.
//   piercing     Dragon's Rage: those monsters inflict piercing damage.
//   gyLock       Necrovalley: effects that would move a card in the GY don't happen, so the app
//                doesn't let them be activated.
//   noSearch / noDeckSpecial  Deck Lockdown.
//   noMonsterSet Light of Intervention.
//   gyDamage     Skull Invitation: each card sent to the GY costs its owner 300 LP.
//   banishGain   Soul Absorption: its controller gains 500 LP for each card banished.
//
// Who a rule reaches: 'own' (the card's controller's monsters), 'opponent' or 'both'.

import { grantedPiercing } from './xyz-grants.js';
import { sameCopy, copyKey, hasIt } from './copies.js';
import { parseWhich, matchesFilter, printedKind, levelOf } from './card-actions.js';
import { asWorn } from './worn.js';

const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const faceUp = (c) => !!(c && c.exists && !c.set);
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const noLevel = (c) => /xyz|link/i.test(`${(c && c.type) || ''} ${(c && c.frameType) || ''}`);

// The materials line of an Extra Deck monster is a sentence of its own.
const sentencesOf = (text) => String(text || '').replace(/^([^\n.]*?(?:monsters?|"))\s*\r?\n/, '$1. ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  .split(/(?<=\.)\s+(?=[A-Z("●])/).map((s) => s.replace(/\.$/, '').trim()).filter(Boolean);

// "Insect-Type monsters your opponent controls" -> { filter, who }; null when it isn't monsters.
function subject(text) {
  let t = String(text || '').trim();
  let who = 'both';
  // Substitoad: ""Frog" monsters, except "Frog the Jam", ..."; The Lady in Wight: "..., except "The Lady in Wight", ...".
  let except = null;
  const ex = t.match(/,?\s+except "([^"]+)",?$/);
  if (ex) { except = ex[1]; t = t.slice(0, ex.index).trim(); }
  t = t.replace(/^Face-up /, 'face-up ');
  const ctl = t.match(/\s+(you control|your opponent controls|on the field)$/i);
  if (ctl) { t = t.slice(0, ctl.index); who = /opponent/i.test(ctl[1]) ? 'opponent' : /^you/i.test(ctl[1]) ? 'own' : 'both'; }
  if (!/monsters?$/i.test(t)) return null;
  const w = parseWhich(/^all /i.test(t) ? t : `all ${t}`);
  if (!w || !w.filter || w.filter.kind !== 'monster') return null;
  const { kind, ...rest } = w.filter;
  const filter = except ? { ...rest, except } : rest;
  return { filter, who, words: `${t.replace(/^all /i, '')}${ctl && who !== 'both' ? ` ${ctl[1]}` : ''}` };
}

// "During your Main Phase, you can Normal Summon 1 "Constellar" monster in addition to your Normal
// Summon/Set." (Constellar Leonis, Atlantean Heavy Infantry, Fire Formation - Tensu, Gem-Knight
// Seraphinite, Ghostrick Mummy, Brain Research Lab): one more Normal Summon a turn, for that kind of
// monster, while the card is face-up (lastingExtraNormal).
function extraNormalRule(m) {
  const set = /\/Set|or Set/i.test(m[1]);
  const what = m[2].trim();
  if (/^monster$/i.test(what)) return { kind: 'extraNormal', filter: {}, set, words: 'monster' };
  const w = parseWhich(`1 ${what}`);
  if (!w || !w.filter || w.filter.kind !== 'monster') return null;
  const { kind, ...filter } = w.filter;
  return { kind: 'extraNormal', filter, set, words: what };
}
const READERS = [
  // Nikitama: only the turn it was Normal Summoned or flipped face-up (lastingExtraNormal).
  [/^During the turn this card was Normal Summoned or flipped face-up, you can (Normal Summon(?:\/Set)?) 1 (.+?) in addition to your Normal Summon(?:\/Set| or Set)$/i, (m) => { const r = extraNormalRule(m); return r && { ...r, arrivedNow: true }; }],
  [/^(?:While this card is face-up on the field, )?(?:(?:once per turn,? )?during your Main Phase,? |Once per turn,? )?you can (Normal Summon(?:\/Set)?) 1 (.+?) in addition to your Normal Summon(?:\/Set| or Set)$/i, extraNormalRule],
  // Level Limit - Area B: "Change all face-up Level 4 or higher monsters to Defense Position."
  // Dragon Capture Jar: "..., also they cannot change their battle positions."
  [/^Change all (.+?) to (Defense|Attack) Position(,? (?:also|and) they cannot change their battle positions)?$/i, (m) => {
    const s = subject(m[1]); return s && { kind: 'position', ...s, pos: m[2].toLowerCase(), locked: !!m[3] };
  }],
  // Final Attack Orders: "All face-up monsters on the field are changed to Attack Position and their battle positions cannot be changed."
  [/^(All .+?) are changed to (Attack|Defense) Position,? (?:and|also) their battle positions cannot be changed$/i, (m) => {
    const s = subject(m[1]); return s && { kind: 'position', ...s, pos: m[2].toLowerCase(), locked: true };
  }],
  // Insect Princess: "All Insect monsters your opponent controls are changed to Attack Position."
  [/^(All .+?) are changed to (Attack|Defense) Position$/i, (m) => { const s = subject(m[1]); return s && { kind: 'position', ...s, pos: m[2].toLowerCase(), locked: false }; }],
  [/^Monsters cannot attack the turn they are Summoned$/i, () => ({ kind: 'noAttack', filter: {}, who: 'both', words: 'monsters', summonTurn: true })],
  [/^Only 1 monster can attack during each Battle Phase$/i, () => ({ kind: 'oneAttack', who: 'both' })],
  // Grave of the Super Ancient Organ: "... cannot declare attacks or activate their effects."
  [/^(.+?) cannot declare attacks or activate their effects$/i, (m) => {
    const s = subject(m[1]); return s && [{ kind: 'noAttack', ...s }, { kind: 'noEffects', ...s, zone: 'field' }];
  }],
  // Gora Turtle: "monsters with an ATK equal to 1900 or more cannot declare an attack".
  [/^(?:As long as this card remains face-up on the field, )?monsters with an ATK equal to (\d+) or more cannot declare an attack$/i, (m) => ({ kind: 'noAttack', filter: { atkMin: Number(m[1]) }, who: 'both', words: `monsters with ${m[1]} or more ATK` })],
  // Insect Barrier: "Insect-Type monsters your opponent controls cannot declare an attack."
  [/^(.+?) cannot (?:declare an attack|declare attacks|attack)$/i, (m) => {
    const s = subject(m[1]); return s && { kind: 'noAttack', ...s };
  }],
  // Lord of D.: "Neither player can target Dragon monsters on the field with card effects."
  [/^Neither player can target (.+? monsters)( on the field)? with card effects$/i, (m) => {
    const s = subject(`${m[1]}${m[2] || ''}`); return s && { kind: 'protect', ...s, untargetable: true, noEffectDestroy: false, byOpponent: false };
  }],
  // Atlantean Dragoons: "All Level 3 or lower Sea Serpent-Type monsters you control can attack your opponent directly."
  [/^(All .+?) can attack your opponent directly$/i, (m) => { const s = subject(m[1]); return s && { kind: 'direct', ...s }; }],
  // Wall of Revealing Light: the amount paid is kept on the card (card.paidLp).
  [/^Monsters your opponent controls cannot attack if their ATK is less than or equal to the amount you paid$/i, () => ({ kind: 'noAttack', filter: {}, who: 'opponent', atkMaxOfPaid: true, words: 'monsters' })],
  // Light of Intervention: the duel screen offers face-up Defense Position instead (noMonsterSet).
  [/^If a Monster Card would be Set, it must be Normal Summoned in face-up Defense Position$/i, () => ({ kind: 'setsFaceUp', who: 'both' })],
  // Enraged Battle Ox: "If a Beast, Beast-Warrior, or Winged Beast-Type monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent."
  [/^If an? ([A-Z][A-Za-z, -]+?)(?:-Type)? monster you control attacks a Defense Position monster, inflict piercing (?:battle )?damage(?: to your opponent)?$/, (m) => {
    const races = m[1].split(/, or |, | or /).map((r) => r.replace(/-Type$/, '').trim()).filter(Boolean);
    return races.length ? { kind: 'piercing', filter: { anyOf: races.map((race) => ({ race })) }, who: 'own', words: `${m[1]} monsters` } : null;
  }],
  // Chronomaly Mud Golem; Ally of Justice Thunder Armor (the older wording).
  [/^If an? "([^"]+)" monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent$/, (m) => ({ kind: 'piercing', filter: { named: m[1] }, who: 'own', words: `"${m[1]}" monsters` })],
  [/^During the battle between an attacking "([^"]+)" monster you control and a Defense Position monster whose DEF is lower than the ATK of the attacking monster, inflict the difference as Battle Damage to your opponent$/, (m) => ({ kind: 'piercing', filter: { named: m[1] }, who: 'own', words: `"${m[1]}" monsters` })],
  // Infernity Dwarf.
  [/^While you have no cards in your hand, if a monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent$/, () => ({ kind: 'piercing', filter: {}, who: 'own', words: 'monsters', emptyHand: true })],
  // Cross-Sword Beetle, Lion Alligator: "While you control an Insect monster (other than this card), if an Insect monster you control attacks ..."
  // (itself included, as long as there is another one).
  [/^While you control an? ([A-Z][a-z]+)-Type monster ?(?:\(other than this card\))? ?, if an? \1-Type monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent$/, (m) => ({ kind: 'piercing', filter: { race: m[1] }, who: 'own', words: `${m[1]} monsters`, needsOther: m[1] })],
  // Spiral Spear Strike.
  [/^If ((?:"[^"]+"(?:, or |, | or )?)+) you control attacks a Defense Position monster, inflict piercing battle damage to your opponent$/i, (m) => ({ kind: 'piercing', filter: { names: [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) }, who: 'own', words: m[1] })],
  // Geartown: "Both players can Normal Summon "Ancient Gear" monsters for 1 less Tribute."
  // Simorgh, Bird of Ancestry.
  [/^Both players Tribute Summon (WIND) monsters with 1 less Tribute than required$/i, (m) => ({ kind: 'fewerTributes', filter: { attribute: m[1] }, n: 1, who: 'both' })],
  // Hazy Pillar: only its controller.
  [/^You can Normal Summon "([^"]+)" monsters for (\d) less Tribute$/i, (m) => ({ kind: 'fewerTributes', filter: { named: m[1] }, n: Number(m[2]), who: 'own' })],
  [/^Both players can Normal Summon "([^"]+)" monsters for (\d) less Tribute$/i, (m) => ({ kind: 'fewerTributes', filter: { named: m[1] }, n: Number(m[2]), who: 'both' })],
  [/^(.+?),? cannot activate their effects$/i, (m) => {
    if (/^Monsters that are banished, as well as monsters in the (?:GY|Graveyard)$/i.test(m[1])) return { kind: 'noEffects', filter: {}, who: 'both', words: 'monsters in the GY or banished', zone: 'grave' };
    const s = subject(m[1]); return s && { kind: 'noEffects', ...s, zone: 'field' };
  }],
  // Twilight Rose Knight: "Monsters your opponent controls cannot target Plant monsters for attacks";
  // Prickle Fairy: "Your opponent cannot attack Insect monsters"; Amazoness Tiger: "Your opponent
  // cannot attack any face-up "Amazoness" monsters, except this one": the controller's monsters of
  // that kind can't be attacked (noAttackTarget).
  [/^(?:Monsters your opponent controls cannot target|Your opponent cannot attack|Your opponent cannot target) (?:any )?(.+? monsters(?: you control)?)(?:,? except (this one|this card))?(?: for attacks)?$/i, (m) => {
    const s = subject(m[1]); return s && { kind: 'noAttackTarget', ...s, who: 'own', ...(m[2] ? { filter: { ...s.filter, other: true } } : {}) };
  }],
  [/^Each player must pay (\d+) (?:Life Points|LP) to declare an attack$/i, (m) => ({ kind: 'attackCost', who: 'both', lp: Number(m[1]) })],
  [/^Your opponent must send 1 card from the top of their Deck to the (?:GY|Graveyard) to declare an attack$/i, () => ({ kind: 'attackCost', who: 'opponent', mill: 1 })],
  // Mound of the Bound Creator: "Level 10 or higher monsters on the field cannot be targeted or destroyed by card effects."
  // March of the Monarchs: "Tribute Summoned monsters you control cannot be targeted by, or destroyed by, card effects."
  [/^(.+?) cannot be (targeted or destroyed|targeted by, or destroyed|targeted|destroyed) by,? (card effects|your opponent's card effects)$/i, (m) => {
    const s = subject(m[1]);
    return s && { kind: 'protect', ...s, untargetable: /target/i.test(m[2]), noEffectDestroy: /destroy/i.test(m[2]), byOpponent: /opponent/i.test(m[3]) };
  }],
  // The Lady in Wight: "... cannot be destroyed by battle and are unaffected by Spell/Trap effects."
  [/^(.+?),? cannot be destroyed by battle and are unaffected by Spell\/Trap effects$/i, (m) => {
    const s = subject(m[1]); return s && { kind: 'protect', ...s, noBattleDestroy: true, unaffectedSpellTrap: true, noEffectDestroy: false, untargetable: false, byOpponent: false };
  }],
  // Horus' Servant, Gate Blocker: "Your opponent cannot target face-up "X" monsters with Spells, Traps, or card effects".
  [/^Your opponent cannot target (?:any )?(other )?(.+? monsters)( you control)? with (?:card effects|effects|Spells, Traps, or card effects)( or for attacks)?$/i, (m) => {
    const s = subject(`${m[2]}${m[3] || ''}`);
    if (!s) return null;
    const own = { ...s, who: 'own', filter: { ...s.filter, ...(m[1] ? { other: true } : {}) } };
    return [{ kind: 'protect', ...own, untargetable: true, byOpponent: true }, ...(m[4] ? [{ kind: 'noAttackTarget', ...own }] : [])];
  }],
  // Ghostrick Alucard: "Monsters your opponent controls cannot target face-up "Ghostrick" monsters, or any
  // face-down Defense Position monsters, for attacks, except this one."
  [/^Monsters your opponent controls cannot target (face-up .+? monsters), or any face-down Defense Position monsters, for attacks, except this one$/i, (m) => {
    const s = subject(m[1]);
    return s && [{ kind: 'noAttackTarget', ...s, who: 'own', filter: { ...s.filter, other: true } }, { kind: 'noAttackTarget', filter: {}, faceDown: true, who: 'own', words: 'face-down monsters' }];
  }],
  // Decoyroid: "... your opponent cannot select a face-up monster as an attack target except "Decoyroid"".
  [/^While this card is face-up on your side of the field, your opponent cannot select a face-up monster as an attack target except "([^"]+)"$/i, (m) => ({ kind: 'noAttackTarget', filter: { faceUp: true, except: m[1] }, who: 'own', words: `face-up monsters other than "${m[1]}"` })],
  // The Regulation of Tribe: "Monsters of the declared Type cannot attack" (card.declared.race).
  [/^Monsters of the declared Type cannot attack$/i, () => ({ kind: 'noAttack', declared: 'race', filter: {}, who: 'both', words: 'monsters of the declared Type' })],
  // Consecrated Light: "Neither player can ... declare an attack with a DARK monster."
  [/^Neither player can Normal or Special Summon (LIGHT|DARK|EARTH|WATER|FIRE|WIND) monsters or declare an attack with an? \1 monster$/i, (m) => ({ kind: 'noAttack', filter: { attribute: m[1] }, who: 'both', words: `${m[1]} monsters` })],
  [/^All monsters on the field and in the (?:GYs|GY|Graveyards|Graveyard) become [A-Z][a-z]+(?:-Type)?(?: monsters)?$/, () => ({ kind: 'declaredKind', who: 'both' })],
  // Aurkus, Lightsworn Druid: "Neither player can target "Lightsworn" monsters (anywhere) with card effects."
  [/^Neither player can target ("[^"]+" monsters) \(anywhere\) with card effects$/i, (m) => { const s = subject(m[1]); return s && { kind: 'protect', ...s, untargetable: true, noEffectDestroy: false, byOpponent: false }; }],
  // DNA Surgery, DNA Transplant: applyDeclaredRule.
  [/^All face-up monsters(?: on the field)? become that (?:Type|Attribute)$/i, () => ({ kind: 'declaredKind', who: 'both' })],
  // Amazoness Queen: ""Amazoness" monsters you control cannot be destroyed by battle." Substitoad,
  // The Lady in Wight ("... cannot be destroyed by battle and are unaffected by Spell/Trap effects"
  // is read for battle only when that's all of it), Aegis-style "by battle or card effects".
  // Token Stampede (the ATK is stat-rules.js's).
  [/^All Tokens in Attack Position gain 1000 ATK, also they cannot be destroyed by battle$/i, () => ({ kind: 'protect', filter: { kind: 'monster', frame: 'token', attackPosition: true }, who: 'both', words: 'Tokens in Attack Position', noBattleDestroy: true, noEffectDestroy: false, untargetable: false, byOpponent: false })],
  [/^(.+?) cannot be destroyed by battle( or (?:by )?card effects?)?$/i, (m) => {
    const s = subject(m[1]);
    return s && { kind: 'protect', ...s, noBattleDestroy: true, noEffectDestroy: !!m[2], untargetable: false, byOpponent: false };
  }],
  // Dragon's Rage: "Dragon-Type monsters you control inflict piercing Battle Damage when they attack a Defense Position monster."
  [/^(.+?) inflict piercing (?:battle )?damage(?: to your opponent)?(?: when they attack a Defense Position monster)?$/i, (m) => {
    const s = subject(m[1]); return s && { kind: 'piercing', ...s };
  }],
  [/^Negate any card effect that would move a card in the (?:GY|Graveyard) to a different place$/i, () => ({ kind: 'gyLock', who: 'both' })],
  // Nothing in the app changes a card's Type or Attribute in the graveyard.
  [/^Negate any card effect that changes Types or Attributes in the (?:GY|Graveyard)$/i, () => ({ kind: 'none' })],
  [/^Neither player can add cards from (?:the|their) Deck to their hand except by drawing them$/i, () => ({ kind: 'noSearch', who: 'both' })],
  [/^Monsters cannot be Special Summoned from the Main Deck$/i, () => ({ kind: 'noDeckSpecial', who: 'both' })],
  [/^(?:While this card is on the field, )?Monster Cards cannot be Set or flipped face-down$/i, () => ({ kind: 'noMonsterSet', who: 'both' })],
  [/^Each time a card\(s\) is sent to the (?:GY|Graveyard), inflict (\d+) damage to its owner for each card sent$/i, (m) => ({ kind: 'gyDamage', amount: Number(m[1]) })],
  [/^(?:Each time|If) a card\(s\) is (?:banished|removed from play)(?::|,) (?:Gain|increase your Life Points by) (\d+) (?:LP |Life Points |points )?for each(?: card)?$/i, (m) => ({ kind: 'banishGain', amount: Number(m[1]) })],
];

// One sentence's rules ([] when it isn't one).
export function lastingRuleOf(sentence) {
  let s = String(sentence || '').replace(/\.$/, '').trim();
  // Mermail Abyssgaios: "While this face-up card has Xyz Material, ...": only while it has some.
  const whileMaterial = /^While this (?:face-up )?card has (?:Xyz )?Materials?, /i.test(s);
  if (whileMaterial) {
    s = s.replace(/^While this (?:face-up )?card has (?:Xyz )?Materials?, /i, '');
    s = s.charAt(0).toUpperCase() + s.slice(1);
    return lastingRuleOf(s).map((r) => ({ ...r, whileMaterial: true }));
  }
  for (const [re, make] of READERS) {
    const m = s.match(re);
    if (!m) continue;
    const r = make(m);
    if (r) return [].concat(r);
  }
  return [];
}

const memo = new Map();
// A card's lasting rules, each with the sentence it's from (text).
export function lastingRulesOf(card) {
  if (!card || !card.desc) return [];
  // A Normal, Quick-Play or Counter card's "Change all ..." happens once, as it resolves.
  if (/Spell|Trap/.test(card.type || '') && !/Monster/.test(card.type || '') && !['Continuous', 'Field'].includes(card.race)) return [];
  const key = `${card.name}\n${card.desc}`;
  if (memo.has(key)) return memo.get(key);
  const out = [];
  for (const s of sentencesOf(card.desc)) for (const r of lastingRuleOf(s)) if (r.kind !== 'none') out.push({ ...r, text: s });
  memo.set(key, out);
  return out;
}
// Whether this sentence is one the app carries out (the coverage report).
export const isLastingSentence = (s) => lastingRuleOf(s).length > 0;

// Whether this player may Normal Summon (or Set) this card as a second Normal Summon this turn
// because of a face-up card they control (see extraNormalRule). board: the player's board key.
export function lastingExtraNormal(room, board, card, set = false) {
  return activeLastingRules(room).some((r) => r.kind === 'extraNormal' && r.board === board
    && (!r.arrivedNow || arrivedThisTurn(r.source, room.duel))
    && (!set || r.set) && (!card || (isMonster(card) && matchesFilter(card, r.filter))));
}
const arrivedThisTurn = (c, duel) => !!duel && ((c.summonedTurn === duel.turn && !c.specialSummoned) || c.flippedTurn === duel.turn || c.flipSummoned === duel.turn);
// The rules in force: [{ ...rule, source, board }] from face-up, not negated cards on either field.
// rooms: a room ({ hostBoard, guestBoard }) or [boardA, boardB] (board names are then 0 and 1).
function boardsOf(room) {
  if (Array.isArray(room)) return room.map((b, i) => [i, b]);
  return BOARDS.map((k) => [k, room && room[k]]);
}
export function activeLastingRules(room) {
  const out = [];
  for (const [board, b] of boardsOf(room)) {
    if (!b) continue;
    for (const row of ['m1', 'st']) {
      for (const slot of b[row] || []) {
        const c = asWorn(cardIn(slot), row);
        if (!faceUp(c) || c.negated) continue;
        // Harpie's Pet Phantasmal Dragon: "This card's effects can only be applied/resolved while it has Xyz Material."
        const needs = /This card's effects can only be applied\/resolved while it has Xyz Material/i.test(c.desc || '');
        for (const r of lastingRulesOf(c)) {
          if ((r.whileMaterial || needs) && !(c.xyzMaterials || []).length) continue;
          if (r.atkMaxOfPaid) { if (c.paidLp) out.push({ ...r, filter: { atkMax: Number(c.paidLp) }, words: `monsters with ${c.paidLp} or less ATK`, source: c, board }); continue; }
          if (r.declared) { const value = c.declared && c.declared[r.declared]; if (!value) continue; out.push({ ...r, filter: { ...r.filter, [r.declared]: value }, words: `${value} monsters`, source: c, board }); continue; }
          out.push({ ...r, source: c, board });
        }
      }
    }
  }
  return out;
}

// Does this rule reach this monster? mineBoard: the monster's controller's board key; the rule's
// board is its source's controller's.
function reaches(rule, monster, monsterBoard) {
  if (!monster || !isMonster(monster)) return false;
  // Talaya: "Other Plant monsters on the field".
  if (rule.filter && rule.filter.other && rule.source && sameCopy(monster, rule.source)) return false;
  if (rule.who === 'own' && rule.board !== monsterBoard) return false;
  if (rule.who === 'opponent' && rule.board === monsterBoard) return false;
  const f = rule.filter || {};
  if ((f.levelMin !== undefined || f.levelMax !== undefined || f.level !== undefined) && noLevel(monster)) return false;
  return matchesFilter(monster, f);
}

// ---- the checks ----

// Why this monster can't attack now, from lasting rules: sentences. boards: [mine, theirs];
// duel: for this turn's attacks and the turn.
export function lastingAttackProblems(attacker, { mine, theirs, duel, target = null }) {
  const out = [];
  if (!attacker) return out;
  for (const r of activeLastingRules([mine, theirs])) {
    // board 1: the target is on the attacked player's side (theirs).
    if (r.kind === 'noAttackTarget' && target && !!r.faceDown === !!target.set && reaches(r, target, 1)) out.push(`${r.source.name}: ${r.words} can't be attacked.`);
    if (r.kind === 'noAttack' && reaches(r, attacker, 0)) {
      if (r.summonTurn) { if (duel && attacker.summonedTurn === duel.turn) out.push(`${r.source.name}: monsters can't attack the turn they're Summoned.`); }
      else out.push(`${r.source.name}: ${r.words} can't attack.`);
    }
    if (r.kind === 'oneAttack' && duel && (duel.attacks || []).length >= 1) out.push(`${r.source.name}: only 1 monster can attack each Battle Phase.`);
  }
  return [...new Set(out)];
}

// What declaring an attack costs this player: [{ lp } | { mill }, source]. mine is the
// attacking player's board.
// attacker: the attacking monster; its own "You must pay 500 LP to declare an attack with this
// monster." (the Toons, Manga Ryu-Ran, Machina Force) is added.
// Dark Elf's old wording: "This card requires a cost of 1000 of your own Life Points to attack."
const OWN_ATTACK_COST = /(?:^|\.\s+)(?:You must pay (\d+) (?:LP|Life Points) to declare an attack with this (?:monster|card)|This (?:card|monster) requires a cost of (\d+) of your own Life Points to attack)\./i;
export const ownAttackCost = (card) => { const m = String((card && card.desc) || '').match(OWN_ATTACK_COST); return m ? Number(m[1] || m[2]) : 0; };
export function attackCosts({ mine, theirs, attacker }) {
  const out = [];
  const own = ownAttackCost(attacker);
  if (own) out.push({ lp: own, source: attacker.name });
  // Panther Warrior, Insect Queen: "cannot declare an attack unless you Tribute 1 monster".
  if (/cannot declare an attack unless you Tribute 1 monster/i.test(String((attacker && attacker.desc) || '')) && !attacker.negated) out.push({ tribute: 1, source: attacker.name });
  // Hydra Viper: an Aqua monster; Mist Valley Falcon: 1 other card you control goes back to the hand.
  if (attacker && !attacker.negated && attacker.name === 'Hydra Viper') out.push({ tribute: 1, race: 'Aqua', source: attacker.name });
  if (attacker && !attacker.negated && attacker.name === 'Mist Valley Falcon') out.push({ bounce: 1, source: attacker.name });
  for (const r of activeLastingRules([mine, theirs])) {
    if (r.kind !== 'attackCost') continue;
    if (r.who === 'opponent' && r.board === 0) continue;
    out.push({ ...(r.lp ? { lp: r.lp } : {}), ...(r.mill ? { mill: r.mill } : {}), source: r.source.name });
  }
  return out;
}
export const attackCostWords = (costs) => costs.map((c) => (c.bounce ? `return 1 card you control to the hand (${c.source})` : c.tribute ? `Tribute 1 ${c.race ? `${c.race} ` : ''}monster (${c.source})` : c.lp ? `pay ${c.lp} LP (${c.source})` : `send the top card of your Deck to the graveyard (${c.source})`)).join(' and ');
// Why this player can't pay them, or null. deckCount: cards left in their Main Deck.
export function attackCostProblem(costs, { lifePoints, deckCount, others = null, cards = null }) {
  if (cards != null && costs.some((c) => c.bounce) && cards < 1) return 'You need another card on your field to return to the hand to attack.';
  if (others != null && costs.some((c) => c.tribute) && others < 1) return 'You need another monster to Tribute to attack.';
  const need = costs.reduce((s, c) => s + (c.lp || 0), 0);
  const mills = costs.reduce((s, c) => s + (c.mill || 0), 0);
  if (need && Number(lifePoints) < need) return `You need at least ${need} LP to attack (${costs.filter((c) => c.lp).map((c) => c.source).join(', ')}).`;
  if (mills && deckCount != null && Number(deckCount) < mills) return `You need a card in your Deck to attack (${costs.filter((c) => c.mill).map((c) => c.source).join(', ')}).`;
  return null;
}
// What they come to: { lp, mill } (the LP to pay and the cards to send from the top of the Deck).
export const attackCostTotal = (costs) => ({ lp: costs.reduce((s, c) => s + (c.lp || 0), 0), mill: costs.reduce((s, c) => s + (c.mill || 0), 0), tribute: costs.reduce((s, c) => s + (c.tribute || 0), 0), bounce: costs.reduce((s, c) => s + (c.bounce || 0), 0), race: (costs.find((c) => c.race) || {}).race || null });

// Why this monster can't change its battle position now, or null. boards: [mine, theirs].
export function lastingPositionProblem(monster, boards) {
  // Morphtronic Bind: the other player's, while they control a face-up "Morphtronic" monster.
  const bind = boards && boards[1] && faceUp(monster) && levelOf(monster) >= 4 && !/XYZ|Link/i.test(monster.type || '') && (boards[1].st || []).map(cardIn).some((c) => faceUp(c) && !c.negated && c.name === 'Morphtronic Bind')
    && (boards[1].m1 || []).map(cardIn).some((c) => faceUp(c) && matchesFilter(c, { named: 'Morphtronic' }));
  if (bind) return "Morphtronic Bind: your Level 4 or higher monsters can't change their battle positions.";
  for (const r of activeLastingRules(boards)) {
    if (r.kind === 'position' && r.locked && !monster.set && reaches(r, monster, 0)) return `${r.source.name}: ${r.words} can't change their battle positions.`;
    if (r.kind === 'position' && !r.locked && !monster.set && reaches(r, monster, 0) && (r.pos === 'defense') === !!monster.defensePosition) return `${r.source.name} keeps ${r.words} in ${r.pos === 'defense' ? 'Defense' : 'Attack'} Position.`;
  }
  return null;
}

// May an effect target this monster / destroy it? side: whose effect, relative to the monster's
// controller ('own' | 'opponent'). boards: [the monster's controller's, the other].
export function lastingProtection(monster, boards, { byOpponent = false } = {}) {
  const out = { untargetable: null, noEffectDestroy: null, noBattleDestroy: null };
  if (!monster || monster.set) return out;
  for (const r of activeLastingRules(boards)) {
    if (r.kind !== 'protect' || !reaches(r, monster, 0)) continue;
    if (r.byOpponent && !byOpponent) continue;
    if (r.untargetable && !out.untargetable) out.untargetable = r.source.name;
    if (r.noEffectDestroy && !out.noEffectDestroy) out.noEffectDestroy = r.source.name;
    if (r.noBattleDestroy && !out.noBattleDestroy) out.noBattleDestroy = r.source.name;
    if (r.unaffectedSpellTrap && !out.unaffectedSpellTrap) out.unaffectedSpellTrap = r.source.name;
  }
  return out;
}

// Atlantean Dragoons: may this monster attack directly because of a face-up card? boards: [its controller's, the other].
export const lastingDirect = (monster, boards) => activeLastingRules(boards).some((r) => r.kind === 'direct' && reaches(r, monster, 0));
// Geartown: how many fewer Tributes this monster needs. room: the room.
// Evil HERO Malicious Edge: "If your opponent controls a monster, you can Tribute Summon this card face-up with 1 Tribute."
// Majestic Mech - Goryu: always.
const ALWAYS_ONE = /This card can be Normal Summoned or Set with 1 Tribute\.|You can (?:Tribute Summon(?: \(but not Set\))?|Normal Summon) this card with 1 Tribute\./i;
const WITH_ONE = /If your opponent controls a monster, you can Tribute Summon this card(?: face-up)? with 1 Tribute/i;
// Amarylease: "you can Normal Summon 1 monster this turn for 1 less Tribute".
const lessThisTurn = (room, board, card) => { const d = room && room.duel, me = board && (board === 'hostBoard' ? room.host : room.opponent); return d && me && (d.locks || []).some((l) => l && l.kind === 'lessTribute' && l.turn === d.turn && l.by === me && (!l.named || String((card && card.name) || '').includes(l.named))) ? 1 : 0; };
// Big Evolution Pill: "you can Normal Summon Level 5 or higher Dinosaur-Type monsters without Tributing".
const pill = (room, card, board) => (board && room && room[board] && card && card.race === 'Dinosaur' && (room[board].st || []).map(cardIn).some((c) => c && c.exists && !c.set && !c.negated && c.name === 'Big Evolution Pill') ? 3 : 0);
// Sinister Yorishiro: 1 Level 5 or higher Fiend each turn, without Tributing.
const yorishiro = (room, card, board) => (board && room && room[board] && room.duel && card && card.race === 'Fiend' && Number(card.level) >= 5 && (room[board].st || []).map(cardIn).some((c) => c && c.exists && !c.set && !c.negated && c.name === 'Sinister Yorishiro' && c.yoriTurn !== room.duel.turn) ? 3 : 0);
export const fewerTributes = (room, card, board = null) => pill(room, card, board) + yorishiro(room, card, board) + (ALWAYS_ONE.test((card && card.desc) || '') ? 1 : 0) + (board && WITH_ONE.test((card && card.desc) || '') && ((room && room[board === 'hostBoard' ? 'guestBoard' : 'hostBoard'] && room[board === 'hostBoard' ? 'guestBoard' : 'hostBoard'].m1) || []).some((z) => { const c = cardIn(z); return c && c.exists; }) ? 1 : 0) + lessThisTurn(room, board, card) + activeLastingRules(room).filter((r) => r.kind === 'fewerTributes' && !(r.who === 'own' && board && r.board !== board) && matchesFilter(card, r.filter)).reduce((n, r) => n + r.n, 0);
// Light of Intervention: monsters are Normal Summoned in face-up Defense Position instead of Set.
export const setsFaceUp = (room) => activeLastingRules(room).some((r) => r.kind === 'setsFaceUp');

// Does a lasting rule give this attacker piercing damage? boards: [attacker's, defender's].
export function lastingPiercing(attacker, boards) {
  const r = activeLastingRules(boards).find((x) => x.kind === 'piercing' && reaches(x, attacker, 0) && (!x.emptyHand || !((boards[0] && boards[0].hand) || []).filter(Boolean).length) && (!x.needsOther || ((boards[0] && boards[0].m1) || []).map((z) => (z && z.card ? z.card : z)).filter((c) => c && c.exists && !c.set && c.race === x.needsOther).length > 1));
  return r ? r.source.name : grantedPiercing(attacker);
}

// What a lasting rule stops this player doing: for shared/turn-locks.js lockProblems.
//   action.kind 'activate' (with action.card, and action.zone: where it is), 'search',
//   'fromGrave', 'deckSpecial', 'set' (with action.card)
export function lastingLockProblems(room, user, action) {
  const out = [];
  const rules = activeLastingRules(room);
  // Dododo Warrior: while it attacks, nothing in the other player's graveyard can be activated.
  const pa = room && room.duel && room.duel.pendingAttack;
  if (pa && pa.by !== user && action.kind === 'activate' && action.zone === 'graveyard') {
    const at = cardIn((((pa.by === room.host ? room.hostBoard : room.guestBoard) || {}).m1 || [])[pa.attackerIndex]);
    if (at && at.exists && at.name === 'Dododo Warrior' && !at.negated) out.push('Dododo Warrior: effects in your graveyard are negated while it attacks.');
  }
  if (!rules.length) return out;
  const mine = user === (room && room.host) ? 'hostBoard' : 'guestBoard';
  const card = action.card || null;
  for (const r of rules) {
    if (r.kind === 'noEffects' && action.kind === 'activate' && card && isMonster(card)) {
      const zone = action.zone || (card.exists ? 'monsters' : null);
      if (r.zone === 'grave' && (zone === 'graveyard' || zone === 'banished')) out.push(`${r.source.name}: monsters in the GY or banished can't activate their effects.`);
      if (r.zone === 'field' && zone === 'monsters' && reaches(r, card, mine)) out.push(`${r.source.name}: ${r.words} can't activate their effects.`);
    }
    // Rite of Spirit, Gravekeeper's Chief: "unaffected by "Necrovalley"".
    if (r.kind === 'gyLock' && action.kind === 'fromGrave' && (/(?:unaffected by|cannot be negated by the effect of) "Necrovalley"/i.test((action.card && action.card.desc) || '') || ['hostBoard', 'guestBoard'].some((b) => (b === 'hostBoard' ? room.host : room.opponent) === user && (((room[b] || {}).m1) || []).some((z) => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && /Your (?:GY|Graveyard) is unaffected by "Necrovalley"/i.test(c.desc || ''); })))) continue;
    if (r.kind === 'gyLock' && action.kind === 'fromGrave') out.push(`${r.source.name} negates effects that would move a card in the graveyard.`);
    if (r.kind === 'noSearch' && action.kind === 'search') out.push(`${r.source.name}: neither player can add cards from the Deck to the hand except by drawing.`);
    if (r.kind === 'noDeckSpecial' && action.kind === 'deckSpecial') out.push(`${r.source.name}: monsters can't be Special Summoned from the Main Deck.`);
    if (r.kind === 'noMonsterSet' && action.kind === 'set' && card && isMonster(card)) out.push(`${r.source.name}: monsters can't be Set.`);
  }
  return [...new Set(out)];
}

// ---- the server rule ----
// Puts the monsters a position rule names into that position, takes LP for cards sent to the
// graveyard (Skull Invitation) and gives LP for cards banished (Soul Absorption). Rules in force
// both before and after the change count for the LP ones, so a card doesn't count itself leaving.
const countIds = (list) => { const n = new Map(); for (const c of list || []) if (c && !c.token && !/Token/.test(c.type || '')) n.set(c.id, (n.get(c.id) || 0) + 1); return n; };
const added = (before, after) => { const b = countIds(before); let n = 0; for (const [id, k] of countIds(after)) n += Math.max(0, k - (b.get(id) || 0)); return n; };
const ownerOf = (room, board) => (board === 'hostBoard' ? room.host : room.opponent);
// DNA Surgery, DNA Transplant (card.declared: { race } or { attribute }): face-up monsters have the
// declared Type or Attribute. The printed one is kept in card.kindWas, and comes back once the
// Trap is gone, or the monster is face-down or off the field.
export const DECLARES_KIND = /^All face-up monsters(?: on the field)? become that (Type|Attribute)$/i;
// Zombie World: "All monsters on the field and in the GYs become Zombie monsters": in the graveyards too.
export const ALL_BECOME = /^All monsters on the field and in the (?:GYs|GY|Graveyards|Graveyard) become ([A-Z][a-z]+)(?:-Type)?(?: monsters)?$/;
const ARMED_KNIGHTS = /^Noble Knight (?:Medraut|Borz|Peredur)$/;
export function applyDeclaredRule(next) {
  if (!next || !next.duel || !next.hostBoard || !next.guestBoard) return next;
  const want = {};
  let graves = null;
  for (const board of BOARDS) for (const slot of next[board].st || []) {
    const c = cardIn(slot);
    const all = faceUp(c) && !c.negated ? sentencesOf(c.desc).map((s) => s.match(ALL_BECOME)).find(Boolean) : null;
    if (all) { want.race = all[1]; graves = { race: all[1] }; continue; }
    if (!faceUp(c) || c.negated || !c.declared || !sentencesOf(c.desc).some((s) => DECLARES_KIND.test(s))) continue;
    Object.assign(want, c.declared);
  }
  const keys = Object.keys(want);
  // One monster's own: Homunculus (card.kindNow), and the one Scroll of Bewitchment is equipped to.
  const scrolls = BOARDS.flatMap((b) => (next[b].st || []).map(cardIn)).filter((c) => faceUp(c) && !c.negated && c.name === 'Scroll of Bewitchment' && c.declared && c.equippedTo);
  const dragons = BOARDS.flatMap((b) => (next[b].st || []).map(cardIn)).filter((c) => faceUp(c) && !c.negated && c.name === 'Dragonic Attack' && c.equippedTo).map((c) => copyKey(c.equippedTo));
  // D. Tribe (card.dragonTurn): a Dragon until that turn's End Phase, over any other Type of its own.
  const tribe = (c) => c.dragonTurn != null && c.dragonTurn === next.duel.turn && next.duel.phase !== 'end';
  // Reptilianne Rage: the equipped monster is a Reptile; Ivy Shackles: your opponent's face-up
  // monsters are Plants during your turns.
  const reptiles = BOARDS.flatMap((b) => (next[b].st || []).map(cardIn)).filter((c) => faceUp(c) && !c.negated && c.name === 'Reptilianne Rage' && c.equippedTo).map((c) => copyKey(c.equippedTo));
  // Naturia Pineapple: all face-up monsters its player controls are Plants.
  const pineapple = BOARDS.filter((b) => (next[b].m1 || []).map(cardIn).some((c) => faceUp(c) && !c.negated && c.name === 'Naturia Pineapple')).flatMap((b) => (next[b].m1 || []).map(cardIn)).filter(faceUp).map(copyKey);
  // Parasite Paracide, on the field an opponent's draw put it on: the monsters there are Insects.
  const infested = BOARDS.filter((b) => (next[b].m1 || []).map(cardIn).some((c) => faceUp(c) && !c.negated && c.parasiteOn)).flatMap((b) => (next[b].m1 || []).map(cardIn)).filter(faceUp).map(copyKey);
  const shackled = BOARDS.filter((b) => ownerOf(next, b) === next.duel.turnPlayer && (next[b].st || []).map(cardIn).some((c) => faceUp(c) && !c.negated && c.name === 'Ivy Shackles'))
    .flatMap((b) => (next[b === 'hostBoard' ? 'guestBoard' : 'hostBoard'].m1 || []).map(cardIn)).filter(faceUp).map(copyKey);
  // The Noble Knights: "While equipped with a "Noble Arms" Equip Spell Card, ... this card becomes DARK and its Level is
  // increased by 1". Stygian Dirge: "Reduce the Levels of all monsters your opponent controls by 1".
  const armed = BOARDS.flatMap((b) => (next[b].st || []).map(cardIn)).filter((c) => faceUp(c) && !c.negated && c.equippedTo && /Noble Arms/.test(c.name || '')).map((c) => copyKey(c.equippedTo));
  const dirges = (b) => (next[b === 'hostBoard' ? 'guestBoard' : 'hostBoard'].st || []).map(cardIn).filter((c) => faceUp(c) && !c.negated && c.name === 'Stygian Dirge').length;
  const lowered = Object.fromEntries(BOARDS.map((b) => [b, dirges(b)]));
  const levelled = (c) => {
    const up = !c.negated && ARMED_KNIGHTS.test(c.name || '') && hasIt(armed, c) ? 1 : 0;
    const down = BOARDS.reduce((n, b) => n + (lowered[b] && (next[b].m1 || []).map(cardIn).some((x) => x && sameCopy(x, c)) ? lowered[b] : 0), 0);
    const plain = Number(printedKind(c).level) || 0;
    if ((!up && !down) || !plain || /XYZ|Link/i.test(c.type || '')) return null;
    return { ...(up ? { attribute: 'DARK' } : {}), level: Math.max(1, plain + up - down) };
  };
  const ownKind = (c) => { const kind = plainKind(c), race = hasIt(infested, c) ? 'Insect' : hasIt(shackled, c) || hasIt(pineapple, c) ? 'Plant' : hasIt(reptiles, c) ? 'Reptile' : null, level = levelled(c); return race || level ? { ...(level || {}), ...(kind || {}), ...(race ? { race } : {}) } : kind; };
  // Advanced Dark: "Crystal Beast" monsters on the field and in the graveyard are DARK. Skelesaurus:
  // an EARTH Dinosaur once Gemini Summoned.
  const darkField = BOARDS.flatMap((b) => (next[b].st || []).map(cardIn)).some((c) => faceUp(c) && !c.negated && c.name === 'Advanced Dark');
  const darkened = (c) => darkField && /Crystal Beast/.test(c.name || '');
  const dino = (c) => c.name === 'Skelesaurus' && c.geminiActive && !c.negated;
  const plainKind = (c) => { const k = kindBefore(c); return darkened(c) ? { ...(k || {}), attribute: 'DARK' } : dino(c) ? { attribute: 'EARTH', race: 'Dinosaur', ...(k || {}) } : k; };
  const kindBefore = (c) => tribe(c) ? { ...(chosenKind(c) || {}), race: 'Dragon' } : hasIt(dragons, c) ? { race: 'Dragon', ...(chosenKind(c) || {}) } : chosenKind(c);
  const chosenKind = (c) => { const s = scrolls.find((x) => sameCopy(x.equippedTo, c)); return s ? { attribute: s.declared.attribute } : (c.kindTurn == null || (c.kindTurn === next.duel.turn && next.duel.phase !== 'end')) && c.kindNow ? c.kindNow : null; };
  let out = next;
  const fix = (c, active, want, keys) => {
    if (!c) return c;
    if (!active || !keys.length) return c.kindWas ? printedKind(c) : c;
    const plain = printedKind(c);
    const kindWas = Object.fromEntries(keys.map((k) => [k, plain[k]]));
    if (c.kindWas && keys.every((k) => c[k] === want[k]) && Object.keys(c.kindWas).length === keys.length) return c;
    return { ...plain, ...want, kindWas };
  };
  for (const board of BOARDS) {
    for (const pile of ['m1', 'st', 'hand', 'graveyard', 'banishedZone']) {
      const list = out[board][pile];
      if (!Array.isArray(list)) continue;
      let changed = false;
      const fixed = list.map((slot) => {
        const c = cardIn(slot);
        const inGrave = pile === 'graveyard' && (!!graves || !!(c && darkened(c)));
        const grave = inGrave ? { ...(graves || {}), ...(darkened(c) ? { attribute: 'DARK' } : {}) } : null;
        const n = inGrave ? fix(c, isMonster(c), grave, Object.keys(grave)) : pile === 'm1' && faceUp(c) && isMonster(c) && ownKind(c) ? fix(c, true, { ...ownKind(c), ...want }, Object.keys({ ...ownKind(c), ...want })) : fix(c, pile === 'm1' && faceUp(c) && isMonster(c), want, keys);
        if (n === c) return slot;
        changed = true;
        return slot && slot.card ? { ...slot, card: n } : n;
      });
      if (changed) out = { ...out, [board]: { ...out[board], [pile]: fixed } };
    }
  }
  return out;
}

export function applyLastingRules(previous, next) {
  if (!next || !next.duel || !next.hostBoard || !next.guestBoard || next.duel.result) return next;
  const now = activeLastingRules(next);
  if (!now.length) return next;
  let out = next;
  const lines = [];
  for (const r of now.filter((x) => x.kind === 'position')) {
    for (const board of BOARDS) {
      const m1 = [...(out[board].m1 || [])];
      let changed = false;
      m1.forEach((slot, i) => {
        const c = cardIn(slot);
        if (!faceUp(c) || !reaches(r, c, board)) return;
        const want = r.pos === 'defense';
        if (!!c.defensePosition === want) return;
        m1[i] = slot && slot.card ? { ...slot, card: { ...c, defensePosition: want } } : { ...c, defensePosition: want };
        changed = true;
        lines.push(`${r.source.name} changed ${c.name} to ${want ? 'Defense' : 'Attack'} Position.`);
      });
      if (changed) out = { ...out, [board]: { ...out[board], m1 } };
    }
  }
  if (previous && previous.hostBoard && previous.guestBoard) {
    const before = activeLastingRules(previous);
    const lasting = (kind) => now.filter((r) => r.kind === kind && before.some((b) => b.kind === kind && sameCopy(b.source, r.source) && b.board === r.board));
    const gy = lasting('gyDamage');
    const ban = lasting('banishGain');
    if (gy.length || ban.length) {
      const sentTo = {};
      const banished = { hostBoard: 0, guestBoard: 0 };
      for (const board of BOARDS) {
        sentTo[board] = added(previous[board].graveyard, out[board].graveyard);
        banished[board] = added(previous[board].banishedZone, out[board].banishedZone);
      }
      const lp = { hostBoard: 0, guestBoard: 0 };
      for (const r of gy) for (const board of BOARDS) if (sentTo[board]) { lp[board] -= r.amount * sentTo[board]; lines.push(`${r.source.name}: ${ownerOf(out, board)} takes ${r.amount * sentTo[board]} damage for ${sentTo[board]} card${sentTo[board] > 1 ? 's' : ''} sent to the graveyard.`); }
      const total = banished.hostBoard + banished.guestBoard;
      for (const r of ban) if (total) { lp[r.board] += r.amount * total; lines.push(`${r.source.name}: ${ownerOf(out, r.board)} gains ${r.amount * total} LP for ${total} banished card${total > 1 ? 's' : ''}.`); }
      for (const board of BOARDS) if (lp[board]) out = { ...out, [board]: { ...out[board], lifePoints: Math.max(0, (Number(out[board].lifePoints) || 0) + lp[board]) } };
    }
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}
