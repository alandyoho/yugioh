// Field rules: continuous cards whose text sets a rule for both players while they're face-up
// (and not negated) on the field.
//
//   oneType / oneAttribute   Rivalry of Warlords, Gozen Match: each player can only control 1 Type
//                            (Attribute) of face-up monster. Summoning another is a problem
//                            (fieldRuleProblems); a player who ends up with more than one chooses
//                            which to keep (duel.keepGroup[board] asks, duel.keepAnswer[board]
//                            answers) and the rest go to the graveyard (applyFieldRules). With no
//                            answer for a minute, the one they have most of stays.
//   setSpellsFirst           Anti-Spell Fragrance: Spells must be Set first, and can be activated
//                            from their controller's next turn after Setting.
//   secretVillage            Secret Village of the Spellcasters: if only its controller has a
//                            Spellcaster, the opponent can't activate Spells; if its controller has
//                            none, they can't.
//   summonLimit              Summon Limit: no more than 2 Summons per turn (shared/turn-locks.js
//                            duel.did counts them: the Normal Summon and the Special Summons).
//   banishMonsters / banishAll  Dimensional Fissure; Macro Cosmos, Banisher of the Radiance: a
//                            monster (any card) sent to the graveyard is banished instead.
//   summonOnly / noSummonOf  Summon limits, for both players (Barrier Statues, Hidden Temples of
//                            Necrovalley, Koa'ki Meiru Drago, Testudo erat Numen, Non-Fusion Area,
//                            Tyrant's Throes, Zombie World, Mask of Restrict) or only the card's
//                            controller (the Monarch Spells, The Seal of Orichalcos, Archfiend
//                            Emperor): { how, filter, own }. Summoning against one is a problem.
//   noActivate               Field Barrier (new Field Spells), Mirage Dragon (the opponent's Traps
//                            during the Battle Phase), Invader of Darkness (Quick-Play Spells).
//   noSet                    Dark Simorgh: its controller's opponent can't Set cards.

import { isEffectMonster } from './card-actions.js';
import { sameCopy, copyKey } from './copies.js';
import { applyLastingRules } from './lasting-rules.js';
import { asWorn } from './worn.js';

const BOARDS = ['hostBoard', 'guestBoard'];
export const KEEP_WAIT_MS = 60000;
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const faceUp = (c) => !!(c && c.exists && !c.set);
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const isSpell = (c) => /Spell/.test((c && c.type) || '');
const isToken = (c) => !!(c && (c.token || /Token/.test(c.type || '')));
const userOf = (room, board) => (board === 'hostBoard' ? room.host : room.opponent);
const boardOf = (room, user) => (user === room.host ? 'hostBoard' : user === room.opponent ? 'guestBoard' : null);

const RULES = [
  { kind: 'oneType', test: /Each player can only control 1 Type of monster/i },
  { kind: 'oneAttribute', test: /Each player can only control 1 Attribute of monster/i },
  { kind: 'setSpellsFirst', test: /Both players must Set Spell Cards before activating them, and cannot activate them until their next turn(?: after Setting them)?/i },
  { kind: 'secretVillage', test: /If only you control a Spellcaster(?:-Type)? monster, your opponent cannot activate Spell Cards\. If you control no Spellcaster(?:-Type)? monsters, you cannot activate Spell Cards/i },
  { kind: 'summonLimit', test: /Neither player can Summon more than two times per turn/i },
  { kind: 'banishMonsters', test: /Any monster sent to the (?:GY|Graveyard) is (?:banished|removed from play) instead/i },
  { kind: 'banishSpells', test: /Spell Cards that have been activated are (?:banished|removed from play) instead of being sent to the (?:GY|Graveyard)/i },
  { kind: 'banishAll', test: /any card sent to the (?:GY|Graveyard) is (?:banished|removed from play) instead/i },
];

// Summon and activation limits: [re, (m) => { kind, ...details }]. who: 'both' | 'own' | 'opponent'.
const ATTRS = 'LIGHT|DARK|WATER|FIRE|EARTH|WIND|DIVINE';
const LIMITS = [
  [new RegExp(`Neither player can Special Summon monsters, except (${ATTRS}) monsters`), (m) => ({ kind: 'summonOnly', how: ['special'], who: 'both', attribute: m[1], words: `${m[1]} monsters` })],
  // The Barrier Statues' old wording: "No monsters can be Special Summoned, except for WIND monsters."
  [new RegExp(`No monsters can be Special Summoned, except for (${ATTRS}) monsters`), (m) => ({ kind: 'summonOnly', how: ['special'], who: 'both', attribute: m[1], words: `${m[1]} monsters` })],
  [/Neither player can Special Summon monsters, except "([^"]+)" monsters/, (m) => ({ kind: 'summonOnly', how: ['special'], who: 'both', archetype: m[1], words: `"${m[1]}" monsters` })],
  [new RegExp(`Neither player can Special Summon (${ATTRS}) or (${ATTRS}) monsters`), (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'both', attributes: [m[1], m[2]], words: `${m[1]} or ${m[2]} monsters` })],
  [/Neither player can Special Summon monsters with (\d+) or more ATK/, (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'both', atkAtLeast: Number(m[1]), words: `monsters with ${m[1]} or more ATK` })],
  // Power Filter, Numen erat Testudo: "with 1000 or less ATK"; Tyrant's Tummyache: "a Level 6 or higher
  // monster"; Ally of Justice Quarantine: "LIGHT monsters"; Discord: "Neither player can Synchro Summon";
  // Soundproofed: "a Synchro Monster"; Royal Prison: "Monsters cannot be Special Summoned from the GY".
  [/Neither player can Special Summon monsters with (\d+) or less ATK/, (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'both', atkAtMost: Number(m[1]), words: `monsters with ${m[1]} or less ATK` })],
  [/Neither player can Special Summon (?:a |any )?Level (\d+) or higher monsters?/, (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'both', levelAtLeast: Number(m[1]), words: `Level ${m[1]} or higher monsters` })],
  [new RegExp(`Neither player can Special Summon (${ATTRS}) monsters`), (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'both', attributes: [m[1]], words: `${m[1]} monsters` })],
  [/Neither player can (?:Synchro Summon|Special Summon (?:a |any )?Synchro Monsters?)/, () => ({ kind: 'noSummonOf', how: ['special'], who: 'both', synchro: true, words: 'Synchro Monsters' })],
  [/Neither player can Normal Summon (?:a monster|monsters)/, () => ({ kind: 'noSummonOf', how: ['normal'], who: 'both', words: 'monsters' })],
  [/Monsters cannot be Special Summoned from the (?:GY|Graveyard)/, () => ({ kind: 'noSummonOf', how: ['special'], who: 'both', fromGrave: true, words: 'monsters from the graveyard' })],
  // Evilswarm Ophion: "While this card has Xyz Material, Level 5 or higher monsters cannot be Special Summoned."
  [/While this card has (?:Xyz )?Material, Level (\d+) or higher monsters cannot be Special Summoned/, (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'both', levelAtLeast: Number(m[1]), words: `Level ${m[1]} or higher monsters` })],
  [/Neither player can Fusion Summon/, () => ({ kind: 'noSummonOf', how: ['special'], who: 'both', fusion: true, words: 'Fusion Monsters' })],
  [/Neither player can Normal or Special Summon Effect Monsters/, () => ({ kind: 'noSummonOf', how: ['normal', 'special'], who: 'both', effect: true, words: 'Effect Monsters' })],
  [new RegExp(`Neither player can Normal or Special Summon (${ATTRS}) monsters`), (m) => ({ kind: 'noSummonOf', how: ['normal', 'special'], who: 'both', attributes: [m[1]], words: `${m[1]} monsters` })],
  [/Neither player can Tribute Summon monsters, except ([A-Za-z]+)(?:-Type)? monsters/, (m) => ({ kind: 'summonOnly', how: ['tribute'], who: 'both', race: m[1], words: `${m[1]} monsters` })],
  [/Neither player can Tribute cards/, () => ({ kind: 'noSummonOf', how: ['tribute'], who: 'both', words: 'monsters by Tributing' })],
  // Number 30: Acid Golem of Destruction.
  [/You cannot Special Summon any monsters\./, () => ({ kind: 'noSummonOf', how: ['special'], who: 'own', words: 'monsters' })],
  [/You cannot Special Summon monsters from the Extra Deck/, () => ({ kind: 'noSummonOf', how: ['special'], who: 'own', fromExtra: true, words: 'monsters from the Extra Deck' })],
  [/You cannot Special Summon (?:any )?monsters, except ([A-Za-z]+)(?:-Type)? monsters/, (m) => ({ kind: 'summonOnly', how: ['special'], who: 'own', race: m[1], words: `${m[1]} monsters` })],
  // Ido the Supreme Magical Force.
  [/^You cannot Summon monsters\. You can only control 1/, () => ({ kind: 'noSummonOf', how: ['normal', 'special'], who: 'own', exceptName: '(none)', words: 'monsters' })],
  // Jam Breeding Machine: "You cannot Summon any monsters, except "Slime Tokens" (but you can Set)."
  [/You cannot Summon any monsters, except "([^"]+?)s?"/, (m) => ({ kind: 'noSummonOf', how: ['normal', 'special'], who: 'own', exceptName: m[1], words: 'monsters' })],
  // Ra's Disciple: "You cannot Special Summon monsters, except by the effect of "Ra's Disciple"" (which only brings itself).
  [/You cannot Special Summon monsters, except by the effect of "([^"]+)"/, (m) => ({ kind: 'noSummonOf', how: ['special'], who: 'own', exceptName: m[1], words: 'monsters' })],
  [/Neither player can activate a new Field Spell Card/, () => ({ kind: 'noActivate', who: 'both', field: true, words: 'a new Field Spell Card' })],
  [/Your opponent cannot activate Trap Cards during the Battle Phase/, () => ({ kind: 'noActivate', who: 'opponent', trap: true, battle: true, words: 'Trap Cards during the Battle Phase' })],
  [/Your opponent cannot activate Quick-Play Spell Cards/, () => ({ kind: 'noActivate', who: 'opponent', quickPlay: true, words: 'Quick-Play Spell Cards' })],
  // Jinzo - Lord, Royal Decree-style: "Trap Cards cannot be activated".
  [/(?:^|\. )Trap Cards cannot be activated/, () => ({ kind: 'noActivate', who: 'both', anyTrap: true, words: 'Trap Cards' })],
  // Sanguine Swamp.
  [/Face-down Spell and Trap Cards cannot be activated\./, () => ({ kind: 'noActivate', who: 'both', faceDown: true, words: 'face-down Spell and Trap Cards' })],
  // Abyss-sphere, Closed Forest.
  [/You cannot activate any Spell Cards\./, () => ({ kind: 'noActivate', who: 'own', anySpell: true, words: 'Spell Cards' })],
  [/(?:^|\. )Field Spell Cards cannot be activated\./, () => ({ kind: 'noActivate', who: 'both', anySpell: true, onlyField: true, words: 'Field Spell Cards' })],
  // Guardian Dreadscythe: "You cannot Normal or Special Summon monsters (but you can Normal Set)."
  [/You cannot Normal or Special Summon monsters \(but you can Normal Set\)/, () => ({ kind: 'noSummonOf', how: ['normal', 'special'], who: 'own', words: 'monsters' })],
  // Shien's Advisor: the Type declared for it (card.declared).
  [/monsters with (?:the declared Monster Type|that Type) cannot declare an attack or be Special Summoned/, () => ({ kind: 'noSummonOf', how: ['special'], who: 'both', declared: true, words: 'monsters of the declared Type' })],
  // Rocket Arrow Express.
  [/You cannot activate cards or effects, or Set any cards/, () => ({ kind: 'noActivate', who: 'own', everything: true, words: 'cards or effects' })],
  [/You cannot activate cards or effects, or Set any cards\./, () => ({ kind: 'noSet', who: 'own', words: 'cards' })],
  // Starduston.
  [/Your opponent cannot Flip or Special Summon any monsters/, () => ({ kind: 'noSummonOf', how: ['special', 'flip'], who: 'opponent', words: 'monsters' })],
  [/Your opponent cannot [^.]*\bactivate any Set Spell\/Trap Cards on the field/, () => ({ kind: 'noActivate', who: 'opponent', faceDown: true, words: 'Set Spell or Trap Cards' })],
  [/Your opponent cannot Set any cards on the field/, () => ({ kind: 'noSet', who: 'opponent', words: 'cards' })],
];
export const LIMIT_SENTENCES = LIMITS.map(([re]) => re);
// A card whose only field rules are under "While this card has Xyz Material" (Ophion).
const whileMaterialOnly = (card) => LIMITS.every(([re]) => !re.test(String(card.desc || '')) || /While this card has/.test(re.source)) && !RULES.some((r) => r.test.test(String(card.desc || '')));
export function limitsOf(card) {
  const text = String((card && card.desc) || '');
  return LIMITS.map(([re, make]) => { const m = text.match(re); return m ? make(m) : null; }).filter(Boolean);
}

// The rule kinds a card's text sets (empty for most cards).
export function fieldRulesOf(card) {
  const text = String((card && card.desc) || '');
  return [...RULES.filter((r) => r.test.test(text)).map((r) => r.kind), ...limitsOf(card).map((l) => l.kind)];
}

// Whether a limit applies to this player's action, and why not, in words (or null).
const isExtra = (c) => /Fusion|Synchro|Xyz|Link/.test((c && c.type) || '') || ['fusion', 'synchro', 'xyz', 'link'].includes(String((c && c.frameType) || '').toLowerCase());
function limitProblem(limit, r, user, mineBoard, action, duel) {
  const card = action.card || null;
  const ownerIsMe = r.board === mineBoard;
  if ((limit.who === 'own' && !ownerIsMe) || (limit.who === 'opponent' && ownerIsMe)) return null;
  const by = `${r.card.name}: ${limit.who === 'both' ? 'neither player can' : "you can't"}`;
  if (limit.kind === 'noSet') return action.kind === 'set' ? `${r.card.name}: you can't Set cards.` : null;
  if (limit.kind === 'noActivate') {
    if (action.kind !== 'activate' || !card) return null;
    if (limit.everything) return `${by} activate cards or effects.`;
    const type = String(card.type || '');
    if (limit.field && /Spell/.test(type) && card.race === 'Field' && action.from !== 'field') return `${by} activate ${limit.words}.`;
    if (limit.trap && /Trap/.test(type) && (!limit.battle || (duel && duel.phase === 'battle'))) return `${by} activate ${limit.words}.`;
    if (limit.quickPlay && /Spell/.test(type) && card.race === 'Quick-Play') return `${by} activate ${limit.words}.`;
    // The effect of a Spell that's already face-up isn't the card being activated.
    const already = action.from === 'field' || (action.effect && card.exists && !card.set && ['Continuous', 'Field', 'Equip'].includes(card.race));
    if (limit.faceDown && /Spell|Trap/.test(type) && card.exists && card.set) return `${by} activate ${limit.words}.`;
    if (limit.anySpell && /Spell/.test(type) && !already && (!limit.onlyField || card.race === 'Field')) return `${by} activate ${limit.words}.`;
    if (limit.anyTrap && /Trap/.test(type)) return `${r.card.name}: Trap Cards can't be activated.`;
    return null;
  }
  if (!card || !isMonster(card)) return null;
  const tribute = (action.kind === 'normal' || action.kind === 'set') && (Number(card.level) || 0) >= 5 && !isExtra(card);
  const how = action.kind === 'special' ? 'special' : action.kind === 'flip' ? 'flip' : action.kind === 'normal' ? 'normal' : null;
  const applies = limit.how.includes(how) || (limit.how.includes('tribute') && tribute);
  if (!applies) return null;
  if (limit.declared) return r.card.declared && r.card.declared.race && r.card.declared.race === card.race ? `${by} Special Summon ${card.race} monsters.` : null;
  const fits = (c) => (!limit.attribute || c.attribute === limit.attribute)
    && (!limit.archetype || String(c.name || '').includes(limit.archetype))
    && (!limit.race || String(c.race || '').toLowerCase() === limit.race.toLowerCase());
  const hit = (c) => (limit.exceptName ? c.name !== limit.exceptName : false) || (limit.attributes && limit.attributes.includes(c.attribute))
    || (limit.atkAtLeast != null && (Number(c.atk) || 0) >= limit.atkAtLeast)
    || (limit.fusion && /Fusion/.test(c.type || ''))
    || (limit.effect && isEffectMonster(c))
    || (limit.fromExtra && isExtra(c) && (!action.from || action.from === 'extraDeck'))
    || (limit.atkAtMost != null && (Number(c.atk) || 0) <= limit.atkAtMost)
    || (limit.levelAtLeast != null && (Number(c.level) || 0) >= limit.levelAtLeast && !/Xyz|Link/.test(c.type || ''))
    || (limit.synchro && /Synchro/.test(c.type || ''))
    || (limit.fromGrave && action.from === 'graveyard')
    || (!limit.attributes && limit.atkAtLeast == null && limit.atkAtMost == null && limit.levelAtLeast == null && !limit.fusion && !limit.effect && !limit.fromExtra && !limit.synchro && !limit.fromGrave);
  if (limit.kind === 'summonOnly' && !fits(card)) return `${by} ${limit.how.includes('tribute') ? 'Tribute' : 'Special'} Summon monsters, except ${limit.words}.`;
  if (limit.kind === 'noSummonOf' && hit(card)) return `${by} ${limit.how.includes('tribute') && !limit.words.includes('Tribut') ? 'Tribute Summon' : limit.how.includes('tribute') ? 'Summon' : limit.how.length > 1 ? 'Normal or Special Summon' : limit.how[0] === 'normal' ? 'Normal Summon' : 'Special Summon'} ${limit.words}.`;
  return null;
}

// The field rules in force: [{ kind, card, board }] from face-up, not negated cards.
export function activeFieldRules(room) {
  const out = [];
  if (!room) return out;
  for (const board of BOARDS) {
    const b = room[board] || {};
    for (const row of ['m1', 'st']) {
      for (const slot of b[row] || []) {
        const c = asWorn(cardIn(slot), row);
        if (!faceUp(c) || c.negated) continue;
        // Evilswarm Ophion: "While this card has Xyz Material, ...".
        if (/^While this (?:face-up )?card has (?:Xyz )?Materials?, /im.test(String(c.desc || '').replace(/\. /g, '.\n')) && !(c.xyzMaterials || []).length && whileMaterialOnly(c)) continue;
        // Warlock of the Ice Barrier: only while its controller has another "Ice Barrier" monster face-up.
        if (c.name === 'Warlock of the Ice Barrier' && !(b.m1 || []).map(cardIn).some((o) => faceUp(o) && !sameCopy(o, c) && String(o.name || '').includes('Ice Barrier'))) continue;
        for (const kind of fieldRulesOf(c)) out.push({ kind, card: c, board });
      }
    }
  }
  return out;
}

const faceUpMonsters = (b) => ((b && b.m1) || []).map(cardIn).filter((c) => faceUp(c) && isMonster(c));
const groupKey = (kind, c) => (kind === 'oneType' ? c.race : c.attribute);
const groupWord = (kind) => (kind === 'oneType' ? 'Type' : 'Attribute');

// What a field rule stops this player doing, in words. action: { kind: 'normal' | 'special' |
// 'set' | 'activate', card, from? ('hand' | 'field') }.
export function fieldRuleProblems(room, user, action) {
  const out = [];
  const rules = activeFieldRules(room);
  if (!rules.length || !room || !room.duel) return out;
  const duel = room.duel;
  const mine = boardOf(room, user);
  const card = action.card || null;
  const summoning = action.kind === 'normal' || action.kind === 'special' || action.kind === 'flip';
  for (const r of rules) {
    if (r.kind === 'summonOnly' || r.kind === 'noSummonOf' || r.kind === 'noActivate' || r.kind === 'noSet') {
      for (const limit of limitsOf(r.card).filter((l) => l.kind === r.kind)) {
        const p = limitProblem(limit, r, user, mine, action, duel);
        if (p && !out.includes(p)) out.push(p);
      }
      continue;
    }
    if ((r.kind === 'oneType' || r.kind === 'oneAttribute') && summoning && card && isMonster(card) && mine) {
      const have = [...new Set(faceUpMonsters(room[mine]).filter((c) => !sameCopy(c, card)).map((c) => groupKey(r.kind, c)).filter(Boolean))];
      const key = groupKey(r.kind, card);
      if (have.length && key && !have.includes(key)) out.push(`${r.card.name}: each player can only control 1 ${groupWord(r.kind)} of monster, and you control ${have.join(' and ')}.`);
    }
    if (r.kind === 'summonLimit' && summoning) {
      const did = (duel.did && duel.did.turn === duel.turn && duel.did[user]) || {};
      const count = (did.summoned ? 1 : 0) + (did.specials || []).length + (Number(did.flips) || 0);
      if (count >= 2) out.push(`${r.card.name}: neither player can Summon more than twice per turn.`);
    }
    if (r.kind === 'setSpellsFirst' && action.kind === 'activate' && card && isSpell(card)) {
      const from = action.from || (card.setTurn != null ? 'field' : 'hand');
      if (from === 'hand') out.push(`${r.card.name}: Spell Cards must be Set before they're activated.`);
      else if (card.setTurn != null && duel.turn < card.setTurn + 2) out.push(`${r.card.name}: a Spell Card can't be activated until your next turn after Setting it.`);
    }
    if (r.kind === 'secretVillage' && action.kind === 'activate' && card && isSpell(card) && mine) {
      const spellcasters = (board) => faceUpMonsters(room[board]).some((c) => c.race === 'Spellcaster');
      const owner = r.board;
      if (mine === owner && !spellcasters(owner)) out.push(`${r.card.name}: you control no Spellcaster, so you can't activate Spell Cards.`);
      if (mine !== owner && spellcasters(owner) && !spellcasters(mine)) out.push(`${r.card.name}: only your opponent controls a Spellcaster, so you can't activate Spell Cards.`);
    }
  }
  return out;
}

// The server rule: a player with face-up monsters of more than 1 Type (Attribute) under Rivalry
// of Warlords (Gozen Match) sends the others to the graveyard, then cards new to a graveyard
// under Dimensional Fissure or Macro Cosmos are banished instead.
export function applyFieldRules(previous, next) {
  if (!next || !next.duel || !next.hostBoard || !next.guestBoard) return next;
  // Level Limit - Area B, Skull Invitation, Soul Absorption (shared/lasting-rules.js).
  next = applyLastingRules(previous, next);
  const now = activeFieldRules(next);
  const before = activeFieldRules(previous);
  if (!now.length && !before.some((r) => /^banish/.test(r.kind))) return next;
  let out = next;
  const lines = [];
  const ownerBoard = (c, fallback) => (c.user && c.user === out.host ? 'hostBoard' : c.user && c.user === out.opponent ? 'guestBoard' : fallback);

  for (const r of now.filter((x) => x.kind === 'oneType' || x.kind === 'oneAttribute')) {
    for (const board of BOARDS) {
      const monsters = faceUpMonsters(out[board]).filter((c) => groupKey(r.kind, c));
      const groups = new Map();
      for (const c of monsters) groups.set(groupKey(r.kind, c), [...(groups.get(groupKey(r.kind, c)) || []), c]);
      const asked = (out.duel.keepGroup || {})[board];
      if (groups.size < 2) {
        if (asked) out = { ...out, duel: { ...out.duel, keepGroup: { ...out.duel.keepGroup, [board]: null }, keepAnswer: { ...(out.duel.keepAnswer || {}), [board]: null } } };
        continue;
      }
      // The player chooses which to keep (duel.keepGroup asks, duel.keepAnswer answers, on their
      // screen or the bot's). Unanswered for a minute: the group they have most of (ties: the
      // higher total ATK).
      const atk = (list) => list.reduce((s, c) => s + (Number(c.atk) || 0), 0);
      const keys = [...groups.keys()];
      const answer = (out.duel.keepAnswer || {})[board];
      const now = Date.now();
      let keep = asked && answer && keys.includes(answer) ? answer : null;
      if (!keep && asked && now - (Number(asked.at) || 0) > KEEP_WAIT_MS) keep = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || atk(b[1]) - atk(a[1]))[0][0];
      if (!keep) {
        const same = asked && asked.kind === r.kind && asked.options.length === keys.length && keys.every((k) => asked.options.includes(k));
        if (!same) out = { ...out, duel: { ...out.duel, keepGroup: { ...(out.duel.keepGroup || {}), [board]: { kind: r.kind, by: userOf(out, board), name: r.card.name, options: keys, at: now } } } };
        continue;
      }
      out = { ...out, duel: { ...out.duel, keepGroup: { ...(out.duel.keepGroup || {}), [board]: null }, keepAnswer: { ...(out.duel.keepAnswer || {}), [board]: null } } };
      const sent = [];
      const m1 = [...out[board].m1];
      m1.forEach((slot, i) => {
        const c = cardIn(slot);
        if (!faceUp(c) || !isMonster(c) || !groupKey(r.kind, c) || groupKey(r.kind, c) === keep) return;
        m1[i] = { card: { defenseMode: false, exists: false } };
        sent.push(c);
      });
      out = { ...out, [board]: { ...out[board], m1 } };
      for (const c of sent) {
        const owner = ownerBoard(c, board);
        const { xyzMaterials, equippedTo, controlTaken, controlUntil, controlBy, ...rest } = c;
        const materials = (xyzMaterials || []).map((m) => ({ ...m, exists: false, set: false, defensePosition: false }));
        out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), ...materials, { ...rest, exists: false, set: false, defensePosition: false }] } };
      }
      if (sent.length) lines.push(`${r.card.name}: ${userOf(out, board)} keeps only ${keep} monsters; ${sent.map((c) => c.name).join(', ')} went to the graveyard.`);
    }
  }

  // Banished instead: under a rule in force before or after this change (other than the card itself).
  const banishing = [...before, ...now].filter((r) => /^banish(?:Monsters|All|Spells)$/.test(r.kind));
  if (banishing.length) {
    // Winged Kuriboh LV9: Spells that were face-up (activated), not ones discarded or destroyed while Set.
    const played = (c) => /Spell/.test(c.type || '') && BOARDS.some((b) => ((previous && previous[b] && previous[b].st) || []).map(cardIn).some((x) => x && x.exists && !x.set && sameCopy(x, c)));
    for (const board of BOARDS) {
      const was = new Set(((previous && previous[board] && previous[board].graveyard) || []).map(copyKey));
      const grave = out[board].graveyard || [];
      const keep = [];
      const gone = [];
      for (const c of grave) {
        const rule = c && !was.has(copyKey(c)) && !isToken(c) && banishing.find((r) => !sameCopy(r.card, c) && (r.kind === 'banishAll' || (r.kind === 'banishSpells' ? played(c) : isMonster(c))));
        if (rule) gone.push({ c, rule }); else keep.push(c);
      }
      if (!gone.length) continue;
      out = { ...out, [board]: { ...out[board], graveyard: keep, banishedZone: [...(out[board].banishedZone || []), ...gone.map(({ c }) => ({ ...c, exists: false, set: false, defensePosition: false }))] } };
      for (const { c, rule } of gone) lines.push(`${c.name} was banished instead of going to the graveyard (${rule.card.name}).`);
    }
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}


// The text of a card's field rules, as printed (the coverage report uses it).
export const fieldRuleText = (card) => RULES.map((r) => (String((card && card.desc) || '').match(r.test) || [])[0]).filter(Boolean);
