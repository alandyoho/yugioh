// How much of the card pool the app's rules code handles, card by card.
//
// For every card in the downloaded card library (data/card-library/cards.json, about 6,160 cards),
// it works out what the app does with the card's effect:
//   applied   the app carries out the whole effect: an ATK/DEF change it reads
//             (shared/stats.js), an attack response it carries out (shared/attack-responses.js)
//             or card actions like draw, search, Special Summon and destroy (shared/card-actions.js)
//   partly    the app carries out part of it; the rest you play by hand
//   skipped   its text changes ATK/DEF, but in a way the app deliberately doesn't apply yet
//             (a count, dice, "equal to", a condition...); says which
//   manual    the app doesn't handle it; you play it by hand. Says what kind of effect it is
//   none      a Normal Monster: no effect
// and marks the cards in the decks saved in the database.
//
// It writes data/coverage/coverage.json (one record per card) and copies the report page
// (scripts/coverage-report.html) beside it, so data/coverage/ can be opened or published as it is.
//
//   node scripts/coverage-report.js [--cards=path/to/cards.json] [--out=dir] [--no-decks]

import { ALL_MUST, THEIRS_MUST, MUST_ATTACK_THIS } from '../shared/forced-attacks.js';
import { hasTopRule, isTopRuleSentence } from '../shared/top-rules.js';
import { isDrawSentence } from '../shared/normal-draw.js';
import { hasSimpleRule, isSimpleRuleSentence } from '../shared/simple-rules.js';
import { hasShield, isShieldSentence } from '../shared/shields.js';
import { handlerOf } from '../shared/card-handlers/index.js';
import { isStatRuleSentence, statRuleOf, battleRuleOf, isBattleRuleSentence } from '../shared/stat-rules.js';
import { SUBSTITUTE_SENTENCES } from '../shared/substitutes.js';
import { fieldRulesOf, fieldRuleText } from '../shared/field-rules.js';
import { revivalOf, revivalText } from '../shared/revivals.js';
import { takesControlWhenEquipped } from '../shared/control-equips.js';
import { countdownOf } from '../shared/countdowns.js';
import { ELEMENT_KEEPS, rulesOf, tributeBlock, BEFORE_DAMAGE, SAFE_FROM, tributeRule } from '../shared/restrictions.js';
import { SELF_EQUIP, EQUAL_TO_EQUIPPED, HALF_OF_EQUIPPED, GAINS_WHILE_EQUIPPED } from '../shared/stats.js';
import { turnLocksOf, NAME_LOCK } from '../shared/turn-locks.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR } from './lib.js';
import { BATTLE_LOCK, DEFENSE_AFTER_ATTACK, TO_ATTACK_WHEN_ATTACKED, ATTACK_LOCK, END_SWEEP, POSITION_LOCK_NEXT_TURN, LEVEL_UP_AFTER_ATTACK, SENT_END_OF_SUMMON_TURN, DEFENSE_DESTROYS_BOTH } from '../src/rules.js';
import { NAME_SENTENCE, LEVEL_WHILE_DEFENSE, FIELD_BARRIER, GIVE_UP_DRAW, BANISH_LOCKS, SPELL_SHIELD, SIMOCHI, SHIELD_SENTENCE, DIE_SHIELD, TARGET_FRAGILE } from '../shared/card-actions.js';
// Rules the duel screen and the server carry out from the card's own text (Double Coston, Road
// Synchron, Shine Knight, Goblin Attack Force).
const NAMED_NO_ATTACK = /^"[^"]+"(?: monsters)? you control cannot (?:declare an )?attack (?:the turn|during the turn) you activate this (?:card|effect)\.?$/i; // shared/turn-locks.js namedNoAttack
const NO_BATTLE_IN_DEFENSE = /^While this card is in (?:face-up )?Defense Position, your opponent cannot conduct their Battle Phase\.?$/i; // shared/restrictions.js phaseProblem
const isOwnRestriction = (card, t) => {
  const always = rulesOf(card).always || {};
  return (/^Must be Special Summoned by its own effect,? and cannot be Special Summoned by other ways\.?$/i.test(t) && (always.onlySummonedBy || {}).method === 'own')
    || (/^Other monsters you control cannot declare an attack\.?$/i.test(t) && !!always.othersCannotAttack);
};
const NECROSHADE = /^Once, while this card is in the Graveyard, 1 Level 5 or higher "Elemental HERO" monster you Normal Summon can be Summoned without Tributing\.?$/i; // src/utils/tribute.js necroshadeIndex
const DEFENSE_SELF_DESTROY = /^If this card is in face-up Defense Position, destroy (?:it|this card)\.?$/i; // src/rules.js applyDefenseSelfDestroy
const TRIBUTE_COUNT = /^This card cannot be Normal Summoned or Set except by Tributing (?:\d|one|two|three) monsters\.?$/i; // src/utils/tribute.js tributesNeeded
const TWO_TRIBUTES = /can be treated as 2 Tributes for the Tribute Summon of an? (?:DARK|LIGHT|WATER|FIRE|EARTH|WIND|"[^"]+"|[A-Z][a-z-]+?)(?:-Type)? monster/i;
const SYNCHRO_LEVEL_DOWN = /When using this card as Synchro Material for the Synchro Summon of a monster other than "[^"]+", reduce this card's Level by \d+/i;
import { parseStatEffects, parseTemporaryBoosts, parseBattleEffects } from '../shared/stats.js';
import { TRICKS, OWN_BATTLE_EFFECTS, ownBattleEffectOf } from '../shared/battle-tricks.js';
import { RESPONSES, describeResponse } from '../shared/attack-responses.js';
import { SUMMON_RESPONSES, describeSummonResponse } from '../shared/summon-responses.js';
import { monstersOnlyAnswer, unanswerable, isResponseSentence, ACTIVATION_RESPONSES, describeActivationResponse } from '../shared/activation-responses.js';
import { readActivationResponse, readSummonResponse } from '../shared/negation-reader.js';
import { LOCKS } from '../shared/lockdown.js';
import { isLastingSentence, lastingRulesOf, ownAttackCost } from '../shared/lasting-rules.js';
import { NEGATE_BATTLED, NEGATE_BATTLED_TYPE } from '../shared/triggers.js';
import { xyzOnXyz, contactFusion, isXyzOnXyzSentence } from '../shared/extra-summon.js';
import { upkeepOf } from '../shared/upkeep.js';
import { parseActions, describeStep, endPhaseReturn } from '../shared/card-actions.js';
import { isDjinnSentence } from '../shared/ritual-grants.js';
import { isGrantSentence } from '../shared/xyz-grants.js';
import { counterRules, lpRules, ownCounterRules, counterLimitRule, PICKS_UP_COUNTERS, counterWinAt } from '../shared/counters.js';
import { FUTURE_FUSION } from '../shared/special-flips.js';
import { isRitualMonster, WHOLE_TRIBUTE } from '../shared/rituals.js';
// An Equip Spell, or a Spell/Trap/monster that equips itself to a monster (D - Shield, Morphtronic
// Repair Unit): its "the equipped monster" rules apply while it's equipped (card.equippedTo).
const equipper = (card) => card.race === 'Equip' || /\bequip (?:it|this card|that (?:target|monster)) (?:to|with)\b|\band equip it with this card\b|\bequip it with this card\b/i.test(String(card.desc || ''));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const CARDS_FILE = arg('cards', path.join(DATA_DIR, 'card-library', 'cards.json'));
const OUT_DIR = arg('out', path.join(DATA_DIR, 'coverage'));

// ---- what kind of effect a piece of text is (for cards the app doesn't handle) ----
const KINDS = [
  ['Search', /\badd\b[^.]*\bfrom your (?:Deck|Graveyard|GY)\b[^.]*\bto your hand|\badd 1\b[^.]*\bto your hand/i],
  ['Add to hand', /\badd\b[^.]*\bto (?:your|the|its|their)?\s*(?:owner's )?hand/i],
  ['Fusion Summon', /\bFusion Summon|\bPolymerization/],
  ['Xyz Materials', /\bdetach|\bXyz Materials?\b|\bmaterials? from this card/i],
  ['Extra Normal Summon', /\bNormal Summons?\/Sets?\b|\badditional Normal Summon|\bNormal Summon 1\b/],
  ['Win the duel', /\bwin the Duel/i],
  ['Special Summon', /\bSpecial Summons?\b/],
  ['Pay LP', /\bpay(?:ing)?\b[^.]*\b(?:LP|Life Points)\b/i],
  ['Destroy', /\bdestroy\b/i],
  ['Negate', /\bnegate\b/i],
  ['Draw', /\bdraws? (?:1|2|3|a|cards?|\d)\b/i],
  ['Damage', /\binflict\b[^.]*\bdamage\b/i],
  ['Gain LP', /\bgain\b[^.]*\bLife Points|\bgain \d+ LP|\bincrease your Life Points/i],
  ['Banish', /\bbanish|\bremove[sd]? from play/i],
  ['Send to graveyard', /\bsend\b[^.]*\bto the (?:Graveyard|GY)/i],
  ['Return to Deck', /\b(?:on (?:the )?top of|on the bottom of|shuffle[^.]*into) (?:your|the|its owner's|their owner's|their) (?:Main )?Deck|\breturn\b[^.]*\bto the (?:Main )?Deck/i],
  ['Return to hand', /\breturn\b[^.]*\bto (?:the|its|their|your)?\s*(?:owner's )?hand/i],
  ['Battle position', /\bchange\b[^.]*\bbattle position|\bto (?:face-up |face-down )?(?:Defense|Attack) Position/i],
  ['Counters', /\bCounters?\b/],
  ['Tokens', /\bTokens?\b/],
  ['Discard', /\bdiscard/i],
  ['Take control', /\btake control|\bgain control/i],
  ['Attack rules', /\battack directly|\battack twice|\bcannot attack|\bcan attack\b|\bpiercing|\bmore than once/i],
  ['Restriction', /\bcannot\b|\bcan't\b|\bneither player can/i],
  ['Look or reveal', /\blook at|\breveal|\bexcavate/i],
  ['Summon condition', /\bMust (?:first )?be (?:Special Summoned|Ritual Summoned)|\bcannot be Normal Summoned|\bRitual Summon|^You must also (?:Tribute|offer) monsters whose total Level Stars equal \d+ or more|^This monster can only be Ritual Summoned with the Ritual Spell Card/i],
  ['Coin or dice', /\btoss a coin|\broll a (?:six-sided )?die|\bcoin\b/i],
  // An effect's condition the app can't check yet (effect.note), e.g. "Only if this card was Tributed this turn".
  ['Condition', /^⟨condition⟩/],
];
// Follow-on sentences the reader puts in the effect before them, so they don't read on their own.
const FOLLOW_ONS = {
  'Mysterious Triangle': /^Then, you can Special Summon 1 Level 4 "Alien" monster/, 'Nimble Sunfish': /^Then, you can Special Summon 1 "Nimble Sunfish"/,
  'Psi-Impulse': /^Then, they draw 3 cards/, 'Shield Worm': /^Then, send 1 card from the top of your opponent's Deck/,
  'Amazoness Shamanism': /^Then, you can Special Summon any number of Level 4 or lower "Amazoness"/, 'Orbital Bombardment': /^Send 1 "Alien" monster/,
  "Tyrant's Temper": /^Tribute 1 monster to activate this card/, 'Core Compression': /^Reveal 1 "Iron Core of Koa'ki Meiru"/,
};
const kindsOf = (text) => KINDS.filter(([, re]) => re.test(text)).map(([k]) => k);
// A sentence none of the kinds above names, for a card the app does nothing with, is still an
// effect to carry out (Shield & Sword, Time Seal): list it so it shows up in the rankings.
const NOT_AN_EFFECT = /^\(?This card is (?:always )?treated as|^\d+ (?:Level|\+|"|[A-Z])|^"[^"]+" \+ |^Equip only to|^You can only equip this card to|^Only a monster with an ATK of \d+ points or less can be equipped|^Must (?:first )?be (?:Fusion|Synchro|Xyz|Ritual) Summoned\.?$/i;
// Limits and conditions the app checks from the text itself (usedAlready, boardNeeds, faceUpDefense), and
// rulings in brackets: not something left to carry out.
const BOILERPLATE = /^\(?(?:You can only (?:use|activate|gain|control|apply|Special Summon)\b|This (?:card|monster) must (?:be|remain)\b.*(?:activate|resolve)|You must (?:control|have)\b.*(?:activate|resolve)|This effect can only be (?:used|activated)|You can use (?:this|each) effect|Each effect\b.*once|Negated |.* must be (?:face-up )?(?:on the field|in your (?:GY|Graveyard)) to activate|FLIP: Apply these effects|Activate only if|This card can be used as a substitute|For a Synchro Summon, you can substitute|.* cannot be negated\.?$|Then shuffle|The effect of .* can only be used once per turn|\(?Flip (?:Effects|monsters' effects) are not activated|This card's name is treated as|A player can only)/i;
const leftOver = (text) => kindsOf(text).length > 0 || (effectLike(text) && !BOILERPLATE.test(text.trim()));
const effectLike = (text) => kindsOf(text).length > 0 || (text.trim().length > 12 && !NOT_AN_EFFECT.test(text.trim()));

// ---- why an ATK/DEF change was skipped ----
const STAT = /\b(?:gains?|loses?|increase|decrease|becomes?|halve|double)\b[^.]*\b(?:ATK|DEF)\b|\b(?:ATK|DEF)\b[^.]*\b(?:increase|decrease|becomes?|is halved|is doubled|equal to)\b/i;
const REASONS = [
  ['Depends on a count ("for each")', /for each|for every|x 100|\bx \d|number of/i],
  ['Equal to another card\'s ATK/DEF, or halved/doubled', /equal to|halve|half|double|original/i],
  ['Coin or dice', /toss|coin|roll|die\b|dice/i],
  ['Only during battle (damage calculation, Damage Step)', /damage calculation|Damage Step|during battle|battles?\b/i],
  ['Sets ATK/DEF to a number ("becomes")', /becomes?\b/i],
  ['Depends on a condition', /\bwhile\b|as long as|\bif\b|\bwhen\b|\bonly\b|\bunless\b/i],
  ['One-time effect with a cost', /\bTribute|\bdiscard|\bpay\b|\bbanish|\bremove from play|\bdetach|\bsend\b/i],
];
const reasonOf = (text) => (REASONS.find(([, re]) => re.test(text)) || ['Wording the app doesn\'t read yet'])[0];

const RITUAL_USE = /^This card (?:is|can be) used to Ritual Summon (?:any (?:1 )?(?:(?:"[^"]+"|[A-Z]+) )?Ritual Monster|"[^"]+"(?: or "[^"]+")?)\.?$/i;
const RITUAL_COST = /^You must also (?:(?:Tribute|offer) (?:a monster|monsters)(?: from (?:your hand or field|the field or your hand))?(?: as a Tribute)?|send Normal Monsters from your Deck to the (?:GY|Graveyard)) whose (?:total )?(?:Levels?|Level Stars) (?:(?:exactly )?equals?|is) (?:exactly )?(?:\d+(?: or more)?|the Level of (?:the Ritual Monster you Ritual Summon|that Ritual Monster))(?: as a Tribute)?(?: from (?:the field or your hand|your hand or field))?\.?$/i;
// The material line on its own line ("3 Level 9 monsters\n...") is a sentence of its own.
const sentences = (desc) => desc.replace(/^([^\n.]*?(?:monsters?|"))\s*\r?\n/, '$1. ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').split(/(?<=[.!])\s+(?=[A-Z●"(])/)
  // A dot inside a quoted name ("T.G. Warwolf") doesn't end the sentence.
  .reduce((out, x) => { const last = out[out.length - 1]; if (last && (last.match(/"/g) || []).length % 2) out[out.length - 1] = `${last} ${x}`; else out.push(x); return out; }, []).map((s) => s.trim()).filter(Boolean);

function kindOf(card) {
  const t = card.type || '';
  if (/Spell/.test(t)) return { kind: 'Spell', sub: card.race || '' };
  if (/Trap/.test(t)) return { kind: 'Trap', sub: card.race || '' };
  if (/Fusion|Synchro|XYZ|Xyz/.test(t)) return { kind: 'Extra Deck monster', sub: t.replace(/ Monster$/, '') };
  if (/Normal Monster/.test(t)) return { kind: 'Normal Monster', sub: '' };
  return { kind: 'Effect monster', sub: t.replace(/ Monster$/, '') };
}

// An Extra Deck monster with nothing but its materials ('"A" + "B"', "1 Tuner + 1 or more non-Tuner
// monsters") has no effect. Its type doesn't say, and some have no materials line at all (Masked HERO Acid).
export function onlyMaterials(desc) {
  const lines = String(desc || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length <= 1 + (/^\(This card is always treated as an? "[^"]+" card\.\)$/.test(lines[1] || '') ? 1 : 0) && !/[.:;]\s*$|[.:;] [A-Z]|\b(?:cannot|Must be|you can|this card)\b/i.test((lines[0] || '').replace(/"[^"]*"/g, ''));
}

// What the app does with one card.
export function coverageOf(card) {
  const { kind, sub } = kindOf(card);
  const desc = card.desc || '';
  const base = { id: card.id, name: card.name, kind, sub, views: card.misc_info?.[0]?.views || 0, text: desc };
  // A Token card (Sheep Token, Laval Token) stands for a Token; it has no effect of its own.
  if (/Token/.test(card.type || '') && /^This card can be used as (?:an? "[^"]+"|any Token)\./i.test(desc)) return { ...base, status: 'none', handled: [], left: [], reason: '' };
  // A Normal Monster's frame (Flamvell Guard, a Normal Tuner; Labradorite Dragon): flavor text.
  if (kind === 'Normal Monster' || card.frameType === 'normal' || (kind === 'Extra Deck monster' && !/Effect/.test(card.type) && onlyMaterials(desc))) {
    return { ...base, status: 'none', handled: [], left: [], reason: '' };
  }
  const handled = [];
  const response = RESPONSES[card.name];
  if (response) handled.push(`Attack response: ${describeResponse(response)}`);
  // Damage Step cards (shared/battle-tricks.js): Honest, Battle Fusion, Number 96's own effect.
  if (TRICKS[card.name]) handled.push(`Damage Step: ${TRICKS[card.name].text}`);
  if (OWN_BATTLE_EFFECTS[card.name] || ownBattleEffectOf(card)) handled.push('Damage Step: its own battle effect');
  // Answers to a Summon or an activation, carried out as a whole: nothing of their text is left.
  if (SUMMON_RESPONSES[card.name]) return { ...base, status: 'applied', handled: [`Summon response: ${describeSummonResponse(SUMMON_RESPONSES[card.name])}`], left: [], reason: '' };
  if (FUTURE_FUSION.test(card.desc || '')) return { ...base, status: 'applied', handled: ['Future Fusion: shows a Fusion Monster and sends its materials at the 1st Standby Phase, Summons it at the 2nd, tied to this card'], left: [], reason: '' };
  if (card.name === 'Exodia the Forbidden One') return { ...base, status: 'applied', handled: ['Wins the duel with all five pieces in the hand (the server checks)'], left: [], reason: '' };
  if (LOCKS[card.name]) return { ...base, status: 'applied', handled: [`Negates ${[].concat(LOCKS[card.name].negates).join(' and ')} on the field by itself`], left: [], reason: '' };
  if (takesControlWhenEquipped(card)) return { ...base, status: 'applied', handled: ['Equip: takes control of the equipped monster while equipped (and the Standby Phase LP)'], left: [], reason: '' };
  if (ACTIVATION_RESPONSES[card.name] && !ACTIVATION_RESPONSES[card.name].partial) return { ...base, status: 'applied', handled: [`Activation response: ${describeActivationResponse(ACTIVATION_RESPONSES[card.name])}`], left: [], reason: '' };
  // Read from its text (shared/negation-reader.js): the negate sentence is carried out; the card's
  // other sentences go through the reader like any card's.
  {
    const act = readActivationResponse(card);
    const sum = readSummonResponse(card);
    if (act || sum) {
      const read = [...(sum ? [`Summon response: ${describeSummonResponse(sum)}`] : []), ...(act ? [`Activation response: ${describeActivationResponse(act)}`] : [])];
      const others = (act || sum).others;
      if (!others.length) return { ...base, status: 'applied', handled: read, left: [], reason: '' };
      // A Spell or Trap with more text is carried out by hand (negation-reader.js usable()).
      if (!/Monster/.test(card.type || '')) return { ...base, status: 'partly', handled: read, left: others, reason: '' };
      const rest = parseActions({ ...card, id: `neg:${card.id}`, desc: others.join(' ') });
      const done = rest.effects.map((e) => `Carries out: ${e.steps.map(describeStep).join('; ')}`);
      // Ryu Senshi: its shield from Spells, and how it's Fusion Summoned, are checked elsewhere.
      const over = rest.left.filter((t) => !(upkeepOf({ ...card, id: `up:${card.id}`, desc: t }) || isOwnRestriction(card, t) || isStatRuleSentence(card, t) || SHIELD_SENTENCE.test(t) || BOILERPLATE.test(t.trim()) || /^A Fusion Summon of this card can only be done with the above Fusion Materials/i.test(t) || /^This card must be face-up on the field to activate/i.test(t)));
      return { ...base, status: over.length ? 'partly' : 'applied', handled: [...read, ...done], left: over, leftText: over, reason: '' };
    }
  }
  if (battleRuleOf(card)) handled.push('Changes ATK/DEF in its battles');
  const lasting = parseStatEffects(card);
  if (lasting.length || statRuleOf(card)) handled.push(card.race === 'Equip' ? 'Equip: changes the equipped monster\'s ATK/DEF' : 'Changes ATK/DEF while it\'s on the field');
  const temporary = parseTemporaryBoosts(card);
  if (temporary.length) handled.push('Changes ATK/DEF until the end of the turn');
  if (parseBattleEffects(card).length) handled.push('Changes ATK/DEF during damage calculation');
  const actions = parseActions(card);
  for (const effect of actions.effects) handled.push(`Carries out: ${effect.steps.map(describeStep).join('; ')}`);
  // What the server does by itself as the duel goes (shared/counters.js).
  if (counterRules(card).length) handled.push('Places its counters by itself');
  { const own = ownCounterRules(card); if (own.onActivate) handled.push('Gets its counters when activated'); if (own.destroyWhenEmpty) handled.push('Is destroyed when its last counter is removed'); if (counterLimitRule(card)) handled.push('Is destroyed, with damage, when its counters reach the limit'); }
  if (lpRules(card).length) handled.push('Changes Life Points by itself');
  if (ELEMENT_KEEPS.includes(card.name) || ['Grave Protector', 'Elemental Mistress Doriado'].includes(card.name) || hasTopRule(card) || hasSimpleRule(card) || hasShield(card)) handled.push('Its own rule is carried out by the duel');
  // A Ritual Monster with nothing but its Ritual Summon (Black Luster Soldier, Hungry Burger).
  if (isRitualMonster(card)) handled.push('Its Ritual Summon is carried out by the duel screen');
  if (upkeepOf(card)) handled.push('Asks for its Standby Phase payment by itself');
  if (countdownOf(card)) handled.push('Leaves the field by itself when its turns are up');
  // Field rules and Standby Phase revivals the server keeps (shared/field-rules.js, shared/revivals.js).
  if (fieldRulesOf(card).length) handled.push('Its field rule is kept by the duel');
  if (revivalOf(card)) handled.push('Comes back from the graveyard in the Standby Phase by itself');
  if (/Spell|Trap/.test(card.type || '') && /(?:^|\.\s+)(?:Level \d+ or (?:higher|lower) monsters|Monsters with \d+ or (?:more|less) ATK) cannot (?:declare an )?attack/i.test(desc)) handled.push('Stops those monsters attacking');
  // Restrictions the attack, battle and Summon checks enforce (shared/restrictions.js).
  const hasRules = (c) => { const r = rulesOf(c); return Object.keys(r.always || {}).length > 0 || (r.conditional || []).length > 0; };
  if (hasRules(card)) handled.push('Its restrictions are enforced by the duel checks');
  // Gemini monsters: the second Normal Summon that makes it an Effect Monster (the duel screen).
  if (/Monster/.test(card.type || '') && /(?:^|\.\s+|\n)This card is treated as (?:a|an) Normal Monster while face-up on the field or in the (?:GY|Graveyard)\./i.test(desc)) handled.push('Its Gemini Summon is offered by the duel screen');
  if (NECROSHADE.test(desc.trim())) handled.push('Lets a Level 5+ Elemental HERO be Normal Summoned without Tributing, once');
  if (SENT_END_OF_SUMMON_TURN.test(desc)) handled.push('Goes to the graveyard in the End Phase of its Summon turn, by the server');
  if (DEFENSE_DESTROYS_BOTH.test(desc)) handled.push('Is destroyed with its monster once that monster is in Defense Position, by the server');
  if (/(?:^|\.\s+)Field Spell Cards on the field cannot be destroyed\./.test(desc)) handled.push("Field Spells can't be destroyed while it's face-up");
  if (GIVE_UP_DRAW.test(desc)) handled.push('The duel screen offers it instead of the normal draw');
  if (SIMOCHI.test(desc)) handled.push("Your opponent's LP gains become damage while it's face-up");
  if (SPELL_SHIELD.test(desc)) handled.push("Your opponent's Spells that target it do nothing to it");
  if (WHOLE_TRIBUTE.test(desc)) handled.push('Can be the whole Tribute for a Ritual Summon');
  if (SHIELD_SENTENCE.test(desc)) handled.push('Spells or Traps that target it do nothing to it (and are destroyed)');
  if (DIE_SHIELD.test(desc)) handled.push("Rolls a die when your opponent's effect targets it");
  for (const [re] of BANISH_LOCKS) if (re.test(desc)) handled.push("Stops cards being banished while it's face-up");
  if (lastingRulesOf(card).length) handled.push("Its lasting rules are carried out while it's face-up");
  if (ownAttackCost(card)) handled.push('Its attack cost is paid when it attacks');
  if (/This card's name becomes "[^"]+" while (?:it is )?(?:(?:face-up )?on the field|in the (?:GY|Graveyard))/i.test(card.desc || '')) handled.push('Its other name counts where it has it');
  if (/^There is no limit to the number of cards in players' hands\.?$/i.test(String(card.desc || '').trim())) handled.push('No hand size limit: the duel screen skips the end-of-turn discard');
  if (/You can substitute this card for any 1 Fusion[- ]Material Monster/i.test(card.desc || "")) handled.push('Fusion substitute: the duel screen lets the player pick the materials');
  if (/(?:^|\.\s+)Monsters your opponent controls cannot change their battle positions\./.test(desc)) handled.push("Your opponent's monsters can't change position while it's face-up");
  if (TWO_TRIBUTES.test(desc)) handled.push('Counts as 2 Tributes when the Tribute Summon asks for them');
  if (SYNCHRO_LEVEL_DOWN.test(desc)) handled.push('Its Level as Synchro Material is worked out by the Synchro Summon');
  if (LEVEL_WHILE_DEFENSE.test(desc)) handled.push('Its Level in Defense Position is worked out by the duel');
  if (/Monster/.test(card.type || '') && DEFENSE_AFTER_ATTACK.test(desc)) handled.push('Goes to Defense Position after attacking, by the server');
  if (equipper(card) && /(?:^|\.\s+)(?:The equipped monster|A non[ -][A-Za-z]+[ -]Type monster equipped with this card) cannot (?:declare an )?attack\b/i.test(desc)) handled.push("Equip: the equipped monster can't attack");
  if (equipper(card) && /during your Standby Phase: Inflict \d+ damage to the controller of the equipped monster/i.test(desc)) handled.push("Equip: damages the equipped monster's controller each Standby Phase");
  if (equipper(card) && /(?:^|\.\s+)The equipped monster cannot be destroyed by battle\b/i.test(desc)) handled.push("Equip: the equipped monster can't be destroyed by battle");
  if (/Monster/.test(card.type || '') && BEFORE_DAMAGE.test(desc)) handled.push('Destroys the monster it battles before damage, as the battle works out');
  if (/Monster/.test(card.type || '') && SAFE_FROM.test(desc)) handled.push("Can't be destroyed by battle with those monsters, as the battle works out");
  if (SUBSTITUTE_SENTENCES.some((re) => re.test(desc))) handled.push('Its "would be destroyed (or leave the field) ... instead" is carried out by the duel');
  const removesCounters = actions.effects.some((e) => e.steps.some((st) => st.do === 'uncounter'));

  // Which sentences that's from, so what's left over can be described.
  const parts = sentences(desc);
  // (A sentence gets its own id: the stats code remembers its answer per card id and name.)
  // The reader read the whole card with nothing left over (Power Bond, Metamorphosis: their
  // sentences are read together, so no one sentence reads on its own).
  // Only the cards whose sentences the reader joins on purpose: elsewhere a card with nothing
  // left may still have lost a condition (see the trigger check in the tests).
  // A coin's two branches (Time Wizard: "call it right ... If you call it wrong ..."), read as one.
  const joined = actions.effects.some((e) => e.steps.some((st) => st.powerBond || st.coinWrong || (st.materials && (st.materials.sameLevel || st.materials.listed))));
  // A per-card handler (shared/card-handlers) stands in for the whole text.
  const readWhole = (joined || actions.handler) && actions.effects.length > 0 && !actions.left.length && !actions.effects.some((e) => e.note);
  const covered = (s, i) => {
    if (readWhole && !/^You can only control 1\b/i.test(s)) return true;
    // "... would be destroyed, ... instead" and the like (shared/substitutes.js): the rules do it.
    if (SUBSTITUTE_SENTENCES.some((re) => re.test(s))) return true;
    // "activate 1 of these effects" (Daigusto Emeral): the choice line of bullets the app reads.
    if (actions.effects.some((e) => e.choice && e.choice.replace(/\.$/, '') === s.replace(/\.$/, ''))) return true;
    if (/^Each effect can (?:only be used|be used only) once while this card is face-up on the field\.?$/i.test(s) && actions.effects.some((e) => typeof e.whileUp === 'string')) return true;
    // "(This is treated as a Fusion Summon.)" in front of the next sentence: that sentence counts.
    // "(This card is always treated as an "Ultimate Crystal" card.)" (matchesFilter, treatedAs),
    // "(You do not use "Polymerization".)" and "(This card is also still a Trap.)": notes, not effects.
    const after = s.replace(/^\(This is treated as an? [A-Za-z]+ Summon\.\)\s*/i, '')
      .replace(/^\((?:This card(?:'s name)? is (?:also )?always treated as (?:an? )?"[^"]+"(?: card| monster)?|You do not use "[^"]+"|This card is also still a Trap(?: Card)?)\.\)\s*/i, '');
    if (after !== s) return !after || /^You can only (?:activate|use) 1 "[^"]+" per turn\.?$/i.test(after) || covered(after, i);
    // Declaring a card name for the top of the Deck (the server's declareName): both sentences.
    if (actions.effects.some((e) => e.steps.some((st) => st.do === 'declareName' && st.where === 'top'))
      && (/declare 1 card name; (?:excavate|reveal) the top card of your Deck, and if it is the declared card, add it to your hand\.?$/i.test(s) || /^Otherwise, (?:send it to the (?:GY|Graveyard)|return it to the top of the Deck)\.?$/i.test(s))) return true;
    // Tribe-Infecting Virus: the declare, read with the sentence that uses it.
    if (/\bdeclare 1 (?:Type of monster|Monster Type|Attribute)\.?$/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.do === 'declare'))) return true;
    // Read with the card's other sentences: a Summon procedure's once-per-turn limit, the bond
    // between Call of the Haunted and its monster, Creature Swap's position lock.
    if (/^You can only Special Summon "[^"]+" once per turn this way\.?$/i.test(s) && actions.effects.some((e) => e.from.includes('hand') && e.limit && e.limit.hard)) return true;
    if (/^When (?:this card (?:leaves the field|is destroyed)|that monster is destroyed|the equipped monster (?:is destroyed|leaves the field)), destroy (?:that monster|the equipped monster|this card)\.?$/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.bond))) return true;
    if (/^This card cannot (?:declare an )?attack (?:the turn (?:this effect is activated|you activate this effect)|(?:for the rest of )?this turn)\.?$/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.do === 'selfNoAttack'))) return true;
    // A Ritual Spell's own Ritual Summon (the duel screen's Ritual Summon, with the Levels it asks for).
    if (card.race === 'Ritual' && /Spell/.test(card.type || '') && (RITUAL_USE.test(s) || RITUAL_COST.test(s))) return true;
    // Rules the attack, battle, Summon, Tribute and material checks enforce, sentence by sentence.
    const alone = { ...card, id: `${card.id}#rule${i}`, desc: s };
    if (hasRules(alone) || tributeBlock(alone, 'summon', { name: '' }) || tributeBlock(alone, 'effect')) return true;
    // Carried out by the server's End Phase rule (shared/card-actions.js endPhaseReturn).
    if (/^Once per turn, during the End Phase, if this card was Special Summoned: Send it to the (?:GY|Graveyard)\.?$/i.test(s)) return true;
    // The Toons, the Malefics and the attackers that end in Defense Position (rules.js applyDependsRule).
    if (/^(?:If "[^"]+" on the field is destroyed, destroy this card|If there is no face-up Field Spell Card on the field, destroy this card|If this card attacks, it is changed to Defense Position at the end of the (?:Battle Phase|Damage Step))\.?$/i.test(s)) return true;
    // The Spirit monsters' return to the hand: the server's End Phase rule (endPhaseReturn).
    if (endPhaseReturn(card) === 'spirit' && /^(?:Once per turn, )?during the End Phase(?: of the turn this card is| of the turn this card was|, if this card was) Normal Summoned or flipped face-up(?: this turn)?: Return it to the (?:owner's )?hand\.?$/i.test(s)) return true;
    // A Ritual Monster's "You can Ritual Summon this card with X": the duel screen's Ritual Summon.
    if (isRitualMonster(card) && /^(?:You can|This (?:card|monster) can only be) Ritual Summon(?:ed)? (?:this card )?with (?:the Ritual Spell Card, )?"[^"]+"\.?$/i.test(s)) return true;
    // Debris Dragon: checked with the Synchro materials (src/utils/synchro.js, the bot).
    if (/^The other Synchro Materials?(?:\(s\))? cannot be Level \d+\.?$/i.test(s)) return true;
    // The Gods: no Summon response window opens for their Normal Summon (shared/summon-responses.js).
    if (/^(?:This card's Normal Summon cannot be negated|When Normal Summoned, (?:other )?cards and effects cannot be activated)\.?$/i.test(s)) return true;
    // "Requires 3 Tributes to Normal Summon (cannot be Normal Set)": the Tribute Summon count.
    if (/^Requires \d+ Tributes? to Normal Summon(?: \(cannot be Normal Set\))?\.?$/i.test(s)) return true;
    // A Fusion material line in front of the first sentence ("Lord of D." + "Divine Dragon Ragnarok" ...).
    const unlisted = s.replace(/^(?:"[^"]+"\s*\+\s*)+"[^"]+"\s+(?=[A-Z])/, '');
    if (unlisted !== s) return covered(unlisted, i);
    if (card.name === 'Creature Swap' && /^Those monsters cannot change their battle positions for the rest of this turn\.?$/i.test(s)) return true;
    const piece = { ...card, id: `${card.id}#${i}`, desc: s, ...(SELF_EQUIP.test(card.desc || '') ? { selfEquip: true } : {}) };
    const acts = parseActions(piece);
    if (counterRules(piece).length || lpRules(piece).length || upkeepOf(piece)) return true;
    { const own = ownCounterRules(piece); if (own.onActivate || own.destroyWhenEmpty || counterLimitRule(piece)) return true; }
    if (PICKS_UP_COUNTERS.test(s)) return true;
    // shared/rituals.js ritualProblems: Ritual Raven as the entire Tribute.
    if (/^If you Ritual Summon (?:an? )?[A-Z]+ Ritual Monster, this 1 card can be used as the entire Tribute\.?$/.test(s)) return true;
    // triggers.js battleNegator: the graveyard effects of a monster destroyed by battle with it don't go off.
    if (/^Negate the effects of (?:an opponent's monster|(?:your )?opponent's monsters|monsters|Effect Monsters) destroyed by battle with (?:this card|[A-Z][\w-]*(?:-Type)? monsters you control|the equipped monster)(?: \(including in the (?:GY|Graveyard)\))?\.?$/i.test(s)) return true;
    // Vennominaga, Number 88: the server ends the duel (src/duel.js counterWinners).
    if (counterWinAt(piece) && /you win the Duel\.?$/i.test(s)) return true;
    // The turn's restrictions the server keeps (shared/turn-locks.js).
    if (turnLocksOf(piece).length) return true;
    // Rules the whole card's reading uses: counter costs for its bullets, the Gemini reminder,
    // "once while this card is face-up", Tokens that can't be Tributed.
    if (removesCounters && /^You can remove (?:any number of )?.*Counters? from .* to activate/i.test(s)) return true;
    // Limiter Removal, Book of Eclipse: the delayed End Phase part, read into the effect (do: 'atEnd').
    if (actions.effects.some((e) => e.steps.some((st) => st.do === 'atEnd')) && /^During the End Phase of this turn, /i.test(s)) return true;
    // The Gemini reminder: the Gemini Summon itself is carried out (isGemini, the duel screen).
    if (/^(?:This card is treated as (?:a|an) Normal Monster while face-up|While this card is (?:a Normal Monster|face-up) on the field, you can Normal Summon it)/i.test(s)) return true;
    if (actions.effects.some((e) => e.whileUp) && /once while this card is face-up on the field\.?$/i.test(s)) return true;
    if (actions.effects.some((e) => e.steps.some((st) => st.noTributeSummon)) && /cannot be Tributed for a Tribute Summon/i.test(s)) return true;
    if (/^Negate the effects of all face-up monsters while they are face-up on the field/i.test(s)) return true;
    // The A-Counter reminder (stats.js battleStats), and the original ATK of a monster Normal Summoned
    // without its Tributes (src/utils/tribute.js noTributeAtk, noTributeDef).
    if (/^\(?If a monster with an A-Counter battles an "Alien" monster, it loses 300 ATK and DEF for each A-Counter during damage calculation only\.?\)?$/i.test(s)) return true;
    if (/^You can Normal Summon(?:\/Set)? this card without Tributing, but its original ATK (?:becomes \d+|and DEF become halved)\.?$/i.test(s)) return true;
    // The Element monsters (restrictions.js controlCanSwitch, triggers.js battleNegator), Doriado (card-actions.js
    // matchesFilter), Nerokius (rules.js BATTLE_LOCK), Grave Protector (top-rules.js simpleAfterBattle).
    if (ELEMENT_KEEPS.includes(card.name) && /^\(This card is not treated as a "Valkyrie" card\.\).* ● FIRE: This card gains 500 ATK\.?$/i.test(s)) return true;
    // Restrictions read by restrictions.js: only by its own effect, and no attacks by your other monsters.
    if (isOwnRestriction(card, s)) return true;
    if (ELEMENT_KEEPS.includes(card.name) && /● (?:WATER: Control of this card cannot switch|EARTH: Negate the effect of an Effect Monster that this card destroyed by battle)\.?$/i.test(s)) return true;
    if (/^The Attribute of this card is also treated as WIND, WATER, FIRE, and EARTH while it is face-up on the field\.?$/i.test(s) || BATTLE_LOCK.test(s) || /^Any monster destroyed by battle is shuffled into the Deck instead of going to the Graveyard\.?$/i.test(s)) return true;
    // Magical Citadel of Endymion paying another card's counters (card-actions.js counterLoan), and Blade
    // Knight against Flip monsters (triggers.js battleNegator).
    if (/^Once per turn, if you would activate a card effect by removing a Spell Counter(?:\(s\))? from a card you control, you can remove that many Spell Counters from this card instead\.?$/i.test(s)) return true;
    if (/^If you control no other monsters, the effects of Flip monsters destroyed by battle with this card are negated\.?$/i.test(s)) return true;
    // Rules of single cards the server carries out (shared/top-rules.js), and what the duel screen and the
    // checks do for a sentence: Berserk Gorilla leaving the Battle Phase, 7 Completed's choice as it is
    // equipped, the Traptrix and "Hole" Traps, Steam the Cloak's Synchro materials (its handler).
    if (isDrawSentence(card, s) || isTopRuleSentence(card, s) || isSimpleRuleSentence(card, s) || isShieldSentence(card, s) || isGrantSentence(card, s) || isResponseSentence(card, s)) return true;
    // Read elsewhere by what they say: responses (activation-responses.js monstersOnlyAnswer, unanswerable), the
    // Tribute Summon (src/utils/tribute.js, lasting-rules.js fewerTributes), attacks (restrictions.js), targeting
    // (card-actions.js candidates), upkeep (upkeep.js), position locks (rules.js), the Spirits' return.
    if (monstersOnlyAnswer({ desc: s }) || unanswerable({ desc: s })) return true;
    if (/^You can Tribute Summon this card(?: in (?:face-up )?Attack Position| face-up)? by Tributing 1 [A-Z][A-Za-z-]+ monster\.?$/i.test(s) || /^This card can be Tribute Summoned in face-up Attack Position by Tributing 1 [A-Z][a-z]+(?:-Type)? "[^"]+" monster\.?$/i.test(s) || /^You can Tribute Summon this card with 1 Tribute\.?$/i.test(s) || /^If you control a Level \d+ monster, you can Normal Summon this card without Tributing\.?$/i.test(s) || /^If your opponent controls a monster, you can Tribute Summon this card(?: face-up)? with 1 Tribute\.?$/i.test(s) || /^You can Tribute 3 monsters to Tribute Summon(?: \(but not Set\))? this card\.?$/i.test(s)) return true;
    if (/^If your opponent controls a monster and you control no monsters, you can Normal Summon(?:\/Set)? this card without Tribut(?:ing|es)\.?$/i.test(s) || /^You can Normal Summon this card without Tributing\.?$/i.test(s)) return true;
    if (/^This card cannot be targeted by the effects of Level \d+ or lower monsters\.?$/i.test(s) || /^While face-up on the field, this card is also (?:[A-Z]+, )*(?:and )?[A-Z]+-Attribute\.?$/i.test(s) || /^You can only equip this card to a monster on your side of the field\.?$/i.test(s)) return true;
    if (/can only attack the monster equipped with this card, if they attack\.?$/i.test(s) || /^Once per turn, this card cannot be destroyed by card effects\.?$/i.test(s) || /^While you control 2 or more face-up Attack Position monsters, your opponent cannot target your monster\(s\) with the lowest ATK/i.test(s)) return true;
    if (/^If the only cards your opponent controls are face-up monsters with 1600 or more ATK, this card can attack your opponent directly\.?$/i.test(s) || /^While this card is in Attack Position, negate any Spell\/Trap effects that target 1 Machine monster/i.test(s)) return true;
    if (isDjinnSentence(card, s)) return true;
    // Spirits that stay (src/rules.js spiritStays).
    if (['Izanagi', 'Mirror of Yata', 'Spiritual Energy Settle Machine'].includes(card.name) && /not have to have (?:its|their) effects? that returns? (?:it|them) to the hand|all Spirit monsters remain face-up on the field and do not return|^Discard 1 card from your hand during each of your End Phases/i.test(s)) return true;
    // Forgotten Temple of the Deep (card-actions.js treatedAs).
    if (/^While this card is on the field, this card's name becomes "[^"]+"\.?$/i.test(s)) return true;
    // Hundred-Footed Horror (src/utils/tribute.js SKIPS_ALONE, noTributeAtk).
    if (/^If your opponent controls a monster and you control no monsters, you can Normal Summon this card without Tributing, but its original ATK becomes \d+\.?$/i.test(s)) return true;
    // Spirit's Invitation (upkeep.js); Vylon Component (restrictions.js equipGivesPiercing).
    if (upkeepOf(card) && /^(?:Pay \d+ Life Points during each of your Standby Phases|If you do not, destroy this card)\.?$/i.test(s)) return true;
    if (equipper(card) && /^If it attacks a Defense Position monster, inflict piercing Battle Damage to your opponent\.?$/i.test(s)) return true;
    if (upkeepOf(card) && (/^Tribute 1 of your monsters on the field \(excluding this monster\) during each of your Standby Phases\.?$/i.test(s) || /^If you do not, this card is destroyed\.?$/i.test(s))) return true;
    if (['spirit', 'spiritSpecial'].includes(endPhaseReturn({ desc: s })) || SIMOCHI.test(s) || POSITION_LOCK_NEXT_TURN.test(s)) return true;
    if (actions.effects.some((e) => e.steps.some((st) => st.do === 'equipTo')) && /^Gains ATK equal to the original ATK of the monster equipped to it by this effect\.?$/i.test(s)) return true;
    // The Neos Fusions' return, and notes in brackets that ask nothing of the player.
    if (endPhaseReturn({ desc: s }) === 'extraDeck' || /^\(Damage calculation is applied normally\.?\)?$/i.test(s) || /^\(This (?:is|Special Summon is) treated as an? [A-Za-z]+ Summon\.?\)?$/i.test(s)) return true;
    if (/^But when it uses this effect, any Battle Damage it inflicts to your opponent is halved\.?$/i.test(s) && hasRules({ ...card, id: `${card.id}#half`, desc: String(card.desc || '').split('. ')[0] + '.' })) return true;
    if (/^(?:This card )?cannot declare an attack unless you Tribute 1 monster\.?$/i.test(s)) return true;
    if (/^If you have \d+ or more [A-Z]+ monsters with different names in your (?:GY|Graveyard), you can Tribute Summon this card by Tributing 1 [A-Z]+ monster\.?$/i.test(s)) return true;
    // Sasuke Samurai #4: the toss and what it does, read as one Damage Step effect.
    if (/^If this card battles a monster, toss a coin and call heads or tails before damage calculation\.?$|^If you call it right, destroy the opponent's monster with this effect\.?$/i.test(s) && actions.effects.some((e) => e.trigger === 'damageStep' && e.steps[0] && e.steps[0].do === 'coin')) return true;
    // Chain Link numbers (chain-links.js), forced attacks (forced-attacks.js), and a direct attack through an empty column.
    if (/^(?:Activate (?:only )?as Chain Link \d+ or higher|You cannot activate this card if multiple cards)/i.test(s) && actions.effects.length) return true;
    if (/^While you control "[^"]+", this card gains these effects\.?$|^● Your opponent takes any battle damage you would have taken from attacks on this card\.?$/i.test(s) && /gains these effects\.\s*● This card cannot be destroyed by battle or by card effects while it has Xyz Material/.test(card.desc || '')) return true;
    if (ALL_MUST.test(s) || THEIRS_MUST.test(s) || MUST_ATTACK_THIS.test(s)) return true;
    // The counter Magic Reflector places is what saves the card (step.shield, substitutes.js).
    if (/^If it would ever be destroyed, remove the counter instead\.?$/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.shield))) return true;
    if (/● Green Gadget: If this card attacks a Defense Position monster/i.test(s)) return true;
    if (/^If Summoned this way, this card is destroyed during the End Phase\.?$/i.test(s) || /^You can Normal Summon this card without Tributing, but its original ATK\/DEF become halved\.?$/i.test(s)) return true;
    // Blind Destruction: the roll and what each face does, read as one effect (step.ifRoll).
    if (/^(?:Once per turn, during your Standby Phase: Roll a six-sided die|If the result is 1-5, destroy all monsters|If it is 6, destroy all Level 6 and higher)/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.ifRoll))) return true;
    // The effect behind "If this card has "X" as an Xyz Material" asks for it (effect.materialNeeds).
    if (/^If this card has "[^"]+" as an Xyz Material, it gains this effect\.?$/i.test(s) && actions.effects.some((e) => e.materialNeeds)) return true;
    if (/^\(If attacked, this effect resolves after damage calculation\.?\)$/i.test(s) || /^If this card is used as a Synchro Material Monster, all (?:the )?other Synchro Material Monsters must be (?:"[^"]+" monsters|[A-Z][a-z-]+-Type|WATER)\.?$/.test(s) || /^If this card was Special Summoned, it cannot be used as a Synchro Material\.?$/i.test(s) || /^If this card is used as Synchro Material, all other Synchro Materials must be "[^"]+" monsters\.?$/i.test(s) || /^This card can only be used to equip [A-Z][a-z-]+ monsters\.?$/i.test(s) || /^If this is the only card in your hand, you can Normal Summon it without Tributing\.?$/i.test(s)) return true;
    // Destiny HERO - Doom Lord: the banished monster's return (a 'later' step).
    if (/^The banished monster returns to the opponent's side of the field, in the same battle position, during your 2nd Standby Phase/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.do === 'later'))) return true;
    // Read in src/utils/position.js, src/utils/tribute.js and restrictions.js tributeRule. ("Wins the Match" is
    // server/src/match.js; in a single duel, 0 LP wins anyway.)
    if (/^While this card is face-up on the field, it cannot change its battle position\.?$/i.test(s)) return true;
    if (tributeRule(card) && /^(?:This card must be Tribute Summoned by|To Tribute Summon this card, you must Tribute|If you Tribute Summon this card, the Tribute must be|This card can only be Normal Summoned by Tributing 1) /.test(s)) return true;
    if (/^If this card attacks your opponent(?:'s Life Points)? directly and (?:makes them 0|reduces their Life Points to 0), (?:the controller of this card wins|you win) the Match\.?$/i.test(s)) return true;
    if (/^If (?:you control a face-up (?:[A-Z][A-Za-z ]*?(?:-Type)? monster|"[^"]+")|your opponent controls a card and you control no cards), you can Normal Summon this card without Tributing\.?$/.test(s)) return true;
    if (/^If (?:your opponent controls \d+ or more|you control no) monsters, you can Normal Summon this card without Tributing\.?$/i.test(s) || /^You can (?:Tribute|Normal) Summon this (?:card|monster)(?: in (?:face-up )?Attack Position)? by Tributing 1 (?:"[^"]+"|Tribute Summoned|[A-Z][a-z]+(?:-Type)? "[^"]+") monster\.?$/i.test(s) || /^If you're Tributing an? "[^"]+" monster or "[^"]+", this card can be Normal Summoned with 1 Tribute\.?$/i.test(s)
      || /^(?:When Tribute Summoning|If you Tribute Summon) an? [A-Z]+ (?:Normal )?[Mm]onster, you can treat this 1 monster as 2 Tributes\.?$/i.test(s)) return true;
    // One Union Monster per monster: the equip step only offers monsters without one.
    if (/^This card can be treated as 2 Tributes for the Tribute Summon of an? [A-Z]+ [A-Z][a-z-]+ monster\.?$/i.test(s)) return true;
    if (/^\(?(?:A|1) monster can only be equipped with 1 Union [Mm]onster at a time/i.test(s)) return true;
    // Dandylion's Tokens (card.noTributeSummonTurn), Dragonecro, Ryu Senshi, Galaxy Knight (src/utils/tribute.js canSkipTributes).
    if (/^These Tokens cannot be Tributed for a Tribute Summon during the turn they are Special Summoned\.?$/i.test(s) && actions.effects.some((e) => e.steps.some((st) => st.noTributeSummonTurn))) return true;
    if (/^Monsters cannot be destroyed by battle with this card\.?$/i.test(s)) return true;
    if (/^A Fusion Summon of this (?:card|monster) can only be (?:done|conducted) with the above Fusion Material(?:s| Monsters)\.?$/i.test(s)) return true;
    if (/^This card can only be Special Summoned from your Extra Deck/i.test(s) && contactFusion(card)) return true;
    if (/^If you control exactly 3 "Blackwing" monsters(?: \(and no other monsters\))?, you can activate this card from your hand\.?$/i.test(s)) return true; // src/utils/tribute.js handTrapCondition
    if (/^If it is not the first turn of the Duel and there are no cards on the field, you can Normal Summon this card without Tributing\.?$/i.test(s)) return true; // canSkipTributes
    if (/^While this card is face-up on the field its Attribute is also treated as [A-Z]+\.?$/.test(s)) return true; // matchesFilter
    if (['Artifact Achilleshield', 'Artifact Aegis', 'Artifact Failnaught'].includes(card.name) && /^If this card is Special Summoned during your opponent's turn/i.test(s)) return true;
    if (/^Must first be Fusion Summoned with the above Fusion Material(?:s| Monsters)\.?$/i.test(s)) return true;
    if (NEGATE_BATTLED.test(s) || NEGATE_BATTLED_TYPE.test(s) || BATTLE_LOCK.test(s) || ATTACK_LOCK.test(s) || TARGET_FRAGILE.test(s)) return true;
    if (/^If you control an? [A-Z]+ monster, you can Normal Summon this card without Tributing\.?$/.test(s)) return true; // Cyber Shark
    // Rider of the Storm Winds: a monster that equips itself (restrictions.js equipGivesPiercing).
    if (/^If a monster equipped with this card attacks a Defense Position monster, inflict piercing battle damage to your opponent\.?$/i.test(s)) return true;
    if (/^If you control an? "[^"]+"(?: or "[^"]+")? monster, you can Normal Summon this card without Tributing\.?$/i.test(s)) return true;
    if (/^This card must attack if able\.?$/i.test(s)) return true;
    if (/^Activate this card by choosing ATK or DEF; equip only to an? [A-Za-z-]+ monster\.?$/i.test(s)) return true;
    if (/^This card is unaffected by the effects of "Hole" Normal Trap Cards\.?$/i.test(s)) return true;
    if (/^\(This card is not treated as a "[^"]+" card\.\) Equip only to an? [A-Za-z-]+ monster\.?$/i.test(s)) return true;
    if (/this card can attack your opponent's monsters a number of times equal to the number of Fusion Materials used for its Fusion Summon\.?$/i.test(s)) return true;
    // How it is Summoned from the Extra Deck, with the card that can do it named (Amulet Dragon).
    if (/^Must be Fusion Summoned with the above Fusion Materials or with "[^"]+"\.?$/i.test(s)) return true;
    if (isRitualMonster(card) && /^(?:You must also|This monster can only be) /i.test(s) && (RITUAL_COST.test(s) || /^You must also Tribute monsters whose total Level Stars equal \d+ or more from the field or your hand\.?$/i.test(s) || /^This monster can only be Ritual Summoned with the Ritual Spell Card, "[^"]+"\.?$/i.test(s))) return true;
    // Lasting ATK/DEF changes of the card's own kind (shared/stat-rules.js).
    if (isStatRuleSentence(card, s) || isBattleRuleSentence(card, s)) return true;
    if (fieldRulesOf(piece).length || revivalOf(piece)) return true;
    // Level Limit - Area B, Soul Drain, Necrovalley and other lasting rules (shared/lasting-rules.js).
    if (isLastingSentence(s) && lastingRulesOf(card).length) return true;
    // "You must pay 500 LP to declare an attack with this monster." (the Toons): attackCosts.
    if (/^(?:You must pay \d+ (?:LP|Life Points) to declare an attack with this (?:monster|card)|This (?:card|monster) requires a cost of \d+ of your own Life Points to attack)\.?$/i.test(s) && ownAttackCost(card)) return true;
    // Proto-Cyber Dragon, Harpie Dancer, The Lady in Wight: treatedAs (card-actions.js).
    if (NAME_SENTENCE.test(s.replace(/^●\s*/, ''))) return true;
    // Tiras, Harpie's Pet Phantasmal Dragon: rulesOf and activeLastingRules check the material.
    if (/^This card's effects can only be applied\/resolved while it has Xyz Material\.?$/i.test(s)) return true;
    // Infinite Cards: the duel screen skips the hand size discard while it's face-up.
    if (/^There is no limit to the number of cards in players' hands\.?$/i.test(s)) return true;
    // Fusion substitutes (Goddess with the Third Eye, King of the Swamp's old text): the duel screen
    // lets the player pick the materials, so a substitute is used like any other.
    if (/^(?:You can substitute this card for any 1 Fusion[- ]Material Monster|When you do this, the other Fusion[- ]Material Monster\(s\) must be the correct one\(s\))\.?$/i.test(s)) return true;
    // Contact Fusion: the duel screen banishes or shuffles in the materials (extra-summon.js contactFusion).
    if (contactFusion(card) && /^Must (?:first )?be Special Summoned \(from your Extra Deck\) by (?:banishing|shuffling) the above cards you control/i.test(s.replace(/be Special Summoned by/i, 'be Special Summoned (from your Extra Deck) by'))) return true;
    // Xyz Summoned on top of another Xyz Monster (shared/extra-summon.js xyzOnXyz), and its turn rule.
    if (xyzOnXyz(card) && (isXyzOnXyzSentence(s) || /^\(?Xyz Materials attached to that monster also become Xyz Materials on this card\.\)? If Summoned this way, the following effect cannot be activated this turn\.?$/i.test(s))) return true;
    // Read into the effect before it: Fiendish Chain's tie (step.tie), the LV monsters' turn rule.
    if (actions.effects.some((e) => e.steps.some((st) => st.tie)) && /^When (?:it|that monster|that target) is destroyed, destroy this card\.?$/i.test(s)) return true;
    if (actions.effects.some((e) => e.turnNeeds && e.turnNeeds.notArrivedTurn) && /^You cannot activate this effect (?:during )?the turn this card (?:is|was) (?:Normal )?Summoned(?: or flipped face-up)?\.?$/i.test(s)) return true;
    const inRule = (texts) => texts.some((t) => t && t.toLowerCase().includes(s.replace(/\.$/, '').replace(/^Once per turn,\s*/i, '').trim().toLowerCase()));
    if (inRule(fieldRuleText(card)) || inRule([revivalText(card)])) return true;
    // The rest of those cards' text, carried out with them.
    const rules = fieldRulesOf(card);
    if ((rules.includes('oneType') || rules.includes('oneAttribute')) && /^Send all other face-up monsters they control to the (?:GY|Graveyard)\.?$/i.test(s)) return true;
    if (rules.includes('secretVillage') && /^If you control no Spellcaster(?:-Type)? monsters?, you cannot activate Spell Cards\.?$/i.test(s)) return true;
    if (revivalOf(card) && /^(?:If|When) you do: Destroy all (?:Spells and Traps|other monsters) on the field\.?$/i.test(s)) return true;
    // Read into the step before it: End Phase marks and Gold Sarcophagus's return.
    if (actions.effects.some((e) => e.steps.some((st) => st.endPhase)) && /during the End Phase/i.test(s)) return true;
    if (actions.effects.some((e) => e.steps.some((st) => st.returnAt)) && /^During your second Standby Phase after this card's activation/i.test(s)) return true;
    // Equip Spells the server or the attack checks carry out: Megamorph's LP swing (stats), "the
    // equipped monster cannot attack" (restrictions), Mask of the Accursed's Standby Phase damage.
    if (hasRules(piece)) return true;
    if (/^Other monsters on the field cannot change their battle positions or attack\.?$/i.test(s)) return true;
    if (actions.effects.some((e) => e.steps.some((st) => st.do === 'equipTo')) && (EQUAL_TO_EQUIPPED.test(s) || HALF_OF_EQUIPPED.test(s) || GAINS_WHILE_EQUIPPED.test(s))) return true;
    if (countdownOf(card) && countdownOf({ desc: s })) return true;
    if (/^While this card is face-up on the field, no monsters can attack\.?$/i.test(s)) return true;
    if (/^(?:● )?(?:If this attacking card destroys an opponent's monster by battle: It can make a second attack in a row|This card can make a second attack during each Battle Phase)\.?$/i.test(s)) return true;
    if (/^Neither player can activate cards or effects in response to this card's (?:activation|effect's activation)\.?$/i.test(s)) return true;
    if (/Spell|Trap/.test(card.type || '') && /^(?:Level \d+ or (?:higher|lower) monsters|Monsters with \d+ or (?:more|less) ATK) cannot (?:declare an )?attack\.?$/i.test(s)) return true;
    if (countdownOf(card) && /^At that time, this card is returned to the owner's hand\.?$/i.test(s)) return true;
    if (lasting.some((e) => e.lpSwing) && /^While your LP is (?:lower|higher)\b/i.test(s)) return true;
    if (equipper(card) && /^(?:The equipped monster|A non[ -][A-Za-z]+[ -]Type monster equipped with this card) cannot (?:declare an )?attack\.?$/i.test(s)) return true;
    if (equipper(card) && /^Once per turn, during your Standby Phase: Inflict \d+ damage to the controller of the equipped monster\.?$/i.test(s)) return true;
    if (equipper(card) && /^The equipped monster cannot be destroyed by battle\.?$/i.test(s)) return true;
    // restrictions.js equipRuleOn: effect destruction and battle position (Morphtronic Repair Unit).
    if (equipper(card) && /^The equipped monster cannot be destroyed by (?:battle or (?:by )?)?card effects\.?$/i.test(s)) return true;
    if (equipper(card) && /^The equipped monster cannot change its battle position\.?$/i.test(s)) return true;
    // Equip piercing (restrictions.js equipGivesPiercing) and the Equip Spells that take their
    // monster with them when they leave (src/rules.js EQUIP_LEAVES, applyBondRule).
    if (equipper(card) && /^If the equipped monster attacks a Defense Position monster, inflict piercing (?:battle )?damage(?: to your opponent)?\.?$/i.test(s)) return true;
    if (equipper(card) && /^When this card (?:is destroyed|leaves the field|is removed from the field), (?:destroy|banish) the equipped monster\.?$/i.test(s)) return true;
    // Worked out with the battle (shared/restrictions.js applyRestrictions).
    if (/Monster/.test(card.type || '') && (BEFORE_DAMAGE.test(s) || SAFE_FROM.test(s))) return true;
    // The server's battle and End Phase rules (src/rules.js): attackers that end in Defense
    // Position, Big Shield Gardna, Ancient Gear Golem's lock, Red Dragon Archfiend, and the
    // Dragon Rulers' return to the hand (endPhaseReturn).
    if (/Monster/.test(card.type || '') && [DEFENSE_AFTER_ATTACK, TO_ATTACK_WHEN_ATTACKED, ATTACK_LOCK, END_SWEEP].some((re) => re.test(s))) return true;
    // The sentence after it is read into that effect's steps (each checked by hand).
    if (FOLLOW_ONS[card.name] && FOLLOW_ONS[card.name].test(s)) return true;
    // Call of the Haunted, Limit Reverse: the tie to the summoned monster (step.bond).
    if (actions.effects.some((e) => e.steps.some((st) => st.bond)) && /^When (?:this card leaves the field|this card is destroyed|the target is destroyed|that monster is destroyed|the target leaves the field|that monster leaves the field), destroy (?:the target|that monster|this card|it)\.?$/i.test(s)) return true;
    if (BANISH_LOCKS.some(([re]) => re.test(s)) || SPELL_SHIELD.test(s) || SHIELD_SENTENCE.test(s) || TARGET_FRAGILE.test(s) || /^When this card is targeted by the effect of a card controlled by your opponent, when resolving the effect, roll a six-sided die\.?$|^If the result is [\d, or]+, negate the effect and destroy the opponent's card\.?$/i.test(s) || DIE_SHIELD.test(s) || SIMOCHI.test(s) || /^Monsters your opponent controls cannot change their battle positions\.?$/i.test(s) || /^This card cannot activate the following effects the turn it is Special Summoned\.?$/i.test(s)) return true;
    if ([TWO_TRIBUTES, TRIBUTE_COUNT, DEFENSE_SELF_DESTROY, NECROSHADE, NAMED_NO_ATTACK, NO_BATTLE_IN_DEFENSE, SYNCHRO_LEVEL_DOWN, LEVEL_WHILE_DEFENSE, POSITION_LOCK_NEXT_TURN, LEVEL_UP_AFTER_ATTACK, SENT_END_OF_SUMMON_TURN, DEFENSE_DESTROYS_BOTH, FIELD_BARRIER, GIVE_UP_DRAW].some((re) => re.test(s))) return true;
    if (endPhaseReturn({ desc: s }) === 'opponent') return true;
    // The server's end-of-Battle-Phase rule (src/rules.js CLEARS_AFTER_BATTLE).
    if (/^At the end of the Battle Phase, if this card battled, remove all [A-Za-z -]*Counters? (?:on|from) (?:it|this card)\.?$/i.test(s)) return true;
    if (actions.effects.some((e) => e.steps.some((st) => st.negateSummoned)) && /^(?:Its|Their) effects are negated\s*\.?$/i.test(s)) return true;
    // Damage calculation changes (stats.js parseBattleEffects, used by battleStats); a Damage Step
    // trick's own sentence (battle-tricks.js TRICKS).
    if (parseBattleEffects(piece).length > 0) return true;
    if ((TRICKS[card.name] || OWN_BATTLE_EFFECTS[card.name] || ownBattleEffectOf(card)) && /\b(?:ATK|DEF)\b/.test(s) && /Damage Step|damage calculation|battles|attack/i.test(s)) return true;
    return !!response || parseStatEffects(piece).length > 0 || parseTemporaryBoosts(piece).length > 0 || (handlerOf(card) && handlerOf(card).keepText ? acts.left.length === 0 : acts.effects.length > 0);
  };
  if (card.race === 'Ritual' && /Spell/.test(card.type || '') && parts.some((p) => RITUAL_USE.test(p))) handled.push('Ritual Summon: the duel screen asks for the Tributes it names');
  const rest = handled.length && !response ? parts.filter((s, i) => !covered(s, i)) : [];
  // Material lines ("2 Level 4 monsters") and summoning conditions aren't effects to carry out.
  const leftover = rest.filter((s) => leftOver(s) && !/^\d+ (?:Level|\+|"|[A-Z])/.test(s) && !/^(?:Equip only to|You can only equip this card to|Only a monster with an ATK of \d+ points or less can be equipped)/i.test(s) && !/^Must (?:first )?be (?:Fusion|Synchro|Xyz|Ritual) Summoned\.?$/i.test(s));
  // What's left of a sentence the app carries out (", but banish it during the End Phase").
  for (const effect of actions.effects) if (effect.note && !NAME_LOCK.test(effect.note)) leftover.push(kindsOf(effect.note).length ? effect.note : `⟨condition⟩ ${effect.note}`);

  if (handled.length) {
    const left = [...new Set(leftover.flatMap((t) => (kindsOf(t).length ? kindsOf(t) : ['Other'])))].filter((k) => k !== 'Summon condition');
    return { ...base, status: left.length ? 'partly' : 'applied', handled, left, leftText: leftover.filter((t) => !kindsOf(t).length || kindsOf(t).some((k) => k !== 'Summon condition')).map((t) => t.replace(/^⟨condition⟩ /, '')), reason: '' };
  }
  // Every sentence is carried out by a check or a rule (Fusilier Dragon, Berserk Gorilla).
  if (parts.length && !actions.effects.length && parts.every((s, i) => covered(s, i))) return { ...base, status: 'applied', handled: [...handled, 'Its rules are carried out by the duel'], left: [], reason: '' };
  // The same for a card whose other sentences only say how it's Summoned (Armades, Gem-Knight Citrine).
  const rules = parts.filter((s) => leftOver(s) && !/^(?:\d+|"[^"]+") (?:Level|\+|"|[A-Z])/.test(s) && !/^Must (?:first )?be (?:Fusion|Synchro|Xyz|Ritual) Summoned\.?$/i.test(s));
  if (kind === 'Extra Deck monster' && parts.length && !actions.effects.length && rules.length && rules.every((s) => covered(s, parts.indexOf(s)))) return { ...base, status: 'applied', handled: [...handled, 'Its rules are carried out by the duel'], left: [], reason: '' };
  const statText = parts.filter((s) => STAT.test(s));
  if (statText.length) {
    return { ...base, status: 'skipped', handled, left: [...new Set(parts.filter((s) => !STAT.test(s)).flatMap(kindsOf))], reason: reasonOf(statText.join(' ')) };
  }
  return { ...base, status: 'manual', handled, left: [...new Set(kindsOf(desc))], leftText: parts.filter((p, i) => effectLike(p) && !covered(p, i)), reason: '' };
}

// Card name -> the saved decks it's in ("yugi: Alans deck").
function deckMembership() {
  const file = path.join(DATA_DIR, 'yugioh.sqlite');
  const decks = new Map();
  if (process.argv.includes('--no-decks') || !fs.existsSync(file)) return decks;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    for (const row of db.prepare("select id, data from documents where collection = 'decks'").all()) {
      const deck = JSON.parse(row.data);
      const label = row.id.replace(/^([^-]+)-/, '$1: ');
      for (const card of [...(Array.isArray(deck.mainDeck) ? deck.mainDeck : []), ...(Array.isArray(deck.extraDeck) ? deck.extraDeck : [])]) {
        if (!card || !card.name) continue;
        if (!decks.has(card.name)) decks.set(card.name, new Set());
        decks.get(card.name).add(label);
      }
    }
  } finally {
    db.close();
  }
  return decks;
}

function main() {
  const raw = JSON.parse(fs.readFileSync(CARDS_FILE, 'utf8'));
  // Only the game's card pool: English cards released before 2014-07-10 (the library holds only
  // those already; a full YGOPRODeck download needs this).
  const cards = (Array.isArray(raw) ? raw : raw.data).filter((c) => (c.misc_info?.[0]?.tcg_date || '9999') < '2014-07-10');
  const decks = deckMembership();
  const rows = cards.map((card) => ({ ...coverageOf(card), decks: [...(decks.get(card.name) || [])].sort() }));
  rows.sort((a, b) => b.views - a.views);
  // Popularity rank among cards with an effect (1 = most viewed on YGOPRODeck).
  let rank = 0;
  for (const r of rows) r.rank = r.status === 'none' ? null : ++rank;
  const counts = {};
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const report = { made: new Date().toISOString(), cards: rows.length, counts, rows };
  fs.writeFileSync(path.join(OUT_DIR, 'coverage.json'), JSON.stringify(report));
  fs.copyFileSync(path.join(HERE, 'coverage-report.html'), path.join(OUT_DIR, 'index.html'));
  console.log(`${rows.length} cards:`, Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', '));
  console.log(`Wrote ${path.join(OUT_DIR, 'coverage.json')} and index.html`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
