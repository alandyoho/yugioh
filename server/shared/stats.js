import { sameCopy } from './copies.js';
import { statRuleOf, statRuleChange, battleRuleOf } from './stat-rules.js';
import { parseCount, countOf, geminiAsleep, geminiIsNormal, isEffectMonster, inGroup } from './card-actions.js';
import { isUnaffected } from './restrictions.js';
import { asWorn, isWorn } from './worn.js';
// Current ATK and DEF: a monster's printed stats plus every lasting effect now on the field.
//
// Nothing here is stored. Each time it's asked, it looks at what is face-up on both fields
// (Field Spells, Continuous Spells and Traps, Equip Spells, and monsters' own effects) and works
// the stats out again, so an effect stops counting the moment its card leaves the field.
//
// Card effects are read from their text (parseStatEffects) with a small vocabulary:
//   { scope, filter, atk, def, when, exceptSelf }
//     scope   'equipped' (the monster this card is equipped to), 'self' (this monster),
//             'yours' (monsters its controller controls), 'theirs' (the opponent's), 'all'
//     filter  { races, notRaces, attribute, archetype, frame, position, normal } a monster has to match
//     atk/def the change (negative to lose)
//     when    null (always), 'controllerBattlePhase' ("during your Battle Phase only") or
//             'opponentBattlePhase' ("during their Battle Phase only")
// Effects worded in ways this can't read with confidence ("for each", "during damage
// calculation", "until the end of this turn", effects that need a condition) are left out:
// the player can still adjust by hand, as before.
//
// Used by the app (battle dialog, attack prompt, field cards) and by the practice bot.

const MONSTER_SLOTS = [1, 2, 3, 4, 5];
const ST_SLOTS = [1, 2, 3, 4, 5];
export const FIELD_ZONE = 6; // the Field Zone's index in a board's "st" row (as server/src/rules.js)
const BOARDS = ['hostBoard', 'guestBoard'];

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const faceUp = (c) => !!(c && c.exists && !c.set);
const isMonster = (c) => !!c && !/Spell|Trap/.test(c.type || '');
const RACES = ['Aqua', 'Beast', 'Beast-Warrior', 'Dinosaur', 'Divine-Beast', 'Dragon', 'Fairy', 'Fiend', 'Fish',
  'Insect', 'Machine', 'Plant', 'Psychic', 'Pyro', 'Reptile', 'Rock', 'Sea Serpent', 'Spellcaster', 'Thunder',
  'Warrior', 'Winged Beast', 'Zombie'];
const ATTRIBUTES = ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'];

// Words that mean an effect isn't a simple lasting change, or needs a condition we don't track.
const NOT_LASTING = /for each|for every|x the|damage calculation|until the end|this turn|during the (?:end|battle|standby)|once per turn|when |if |while |each time|that monster|the target|targeted|is halved|halve|double|becomes|become|original|equal to|instead|choose|roll|toss|counter|permanently|currently|detach/i;

// "Fiend-Type monsters", "WATER monsters", "\"Amazoness\" monsters", "Normal Monsters", "Defense Position monsters", "face-up monsters"
function parseFilter(text) {
  const filter = {};
  // "Insect, Beast, Plant, and Beast-Warrior monsters": any of them. Longest names first, so
  // "Beast-Warrior" isn't also read as "Beast".
  // "non-Fairy monsters": every Type but these.
  const nonRace = RACES.find((r) => new RegExp(`\\bnon-${r}(?:-Type)?\\b`).test(text));
  if (nonRace) { filter.notRaces = [nonRace]; text = text.replace(new RegExp(`\\bnon-${nonRace}(?:-Type)?\\b`), ' '); }
  const frame = text.match(/\b(Synchro|Xyz|Fusion|Ritual|Effect|Tuner) Monsters?\b/);
  if (frame) filter.frame = frame[1].toLowerCase();
  let rest = text;
  const races = [];
  for (const r of RACES.slice().sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`\\b${r}(?:-Type)?\\b`);
    if (re.test(rest)) { races.push(r); rest = rest.replace(re, ' '); }
  }
  if (races.length) filter.races = races;
  const attr = ATTRIBUTES.find((a) => new RegExp(`\\b${a}\\b`).test(text));
  if (attr) filter.attribute = attr;
  const arch = text.match(/"([^"]+)"/);
  if (arch) filter.archetype = arch[1];
  if (/Defense Position/i.test(text)) filter.position = 'defense';
  else if (/Attack Position/i.test(text)) filter.position = 'attack';
  if (/Normal Monsters?\b/.test(text)) filter.normal = true;
  return filter;
}

// "gains 500 ATK", "gain 200 ATK/DEF", "gain 300 ATK and DEF", "lose 500 ATK and gain 400 DEF",
// "loses 1000 DEF", "Increase the ATK of ... by 500 points".
function parseChange(text) {
  let atk = 0, def = 0, found = false;
  const re = /\b(gains?|loses?)\s+(\d+)\s+(ATK\s*\/\s*DEF|ATK and DEF|ATK|DEF)\b(?:\s+and\s+(\d+)\s+(DEF)\b)?/gi;
  for (let m; (m = re.exec(text)); ) {
    const sign = /^lose/i.test(m[1]) ? -1 : 1;
    const n = Number(m[2]) * sign;
    const what = m[3].toUpperCase().replace(/\s/g, '');
    if (what.startsWith('ATK')) atk += n;
    if (what === 'DEF' || what.includes('DEF')) def += n;
    if (m[4]) def += Number(m[4]) * sign; // "gains 500 ATK and 1500 DEF"
    found = true;
  }
  // "increases its ATK by 400 points and decreases its DEF by 200 points"
  const its = /\b(increases?|decreases?) its (ATK|DEF)(?: and (DEF))? by (\d+)/gi;
  for (let m; (m = its.exec(text)); ) {
    const n = Number(m[4]) * (/^decrease/i.test(m[1]) ? -1 : 1);
    if (m[2].toUpperCase() === 'ATK') atk += n; else def += n;
    if (m[3]) def += n;
    found = true;
  }
  const inc = text.match(/\b(Increase|Decrease)\s+the\s+(ATK|DEF)(?:\s+and\s+(DEF))?\s+of\s+.*?\bby\s+(\d+)/i);
  if (inc) {
    const n = Number(inc[4]) * (/^decrease/i.test(inc[1]) ? -1 : 1);
    if (inc[2].toUpperCase() === 'ATK') atk += n; else def += n;
    if (inc[3]) def += n;
    found = true;
  }
  return found ? { atk, def } : null;
}

// One sentence of card text → an effect, or null.
// "While you control 2 or more other "Six Samurai" monsters, ..." (Legendary Six Samurai - Kizan),
// "While you have no cards in your hand, ..." (Cybernetic Cyclopean): a lasting change that counts
// only while it holds. { count, min, max } | { fieldSpell } | { selfDefense }, checked by currentStats.
const NUM_WORDS = { no: 0, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
function whileOf(text) {
  let m;
  if (/^While a Field Spell(?: Card)? is face-up on the field$/i.test(text)) return { fieldSpell: true };
  if (/^While this card is in (?:face-up )?Defense Position$/i.test(text)) return { selfDefense: true };
  if ((m = text.match(/^While you control (a|an|\d+|two|three) (or more )?(other )?(.+?)(?:\(s\))?$/i))) {
    const n = NUM_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    const what = m[4].replace(/\bmonsters\b/i, 'monster').replace(/\bCards\b/, 'Card');
    const count = parseCount(`${what} you control`);
    if (!count || !count.places) return null;
    if (!m[2] && n !== 1) return null;
    return { count: m[3] ? { ...count, excludeSelf: true } : count, min: n };
  }
  if ((m = text.match(/^While you have (no|\d+|one|two|three) (or (?:less|fewer|more) )?cards? in your hand$/i))) {
    const n = NUM_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    const count = parseCount('card in your hand');
    return /more/i.test(m[2] || '') ? { count, min: n } : m[2] || n === 0 ? { count, max: n } : { count, min: n, max: n };
  }
  if ((m = text.match(/^While your opponent has (\d+) or (less|fewer|more) cards in their (?:GY|Graveyard)$/i))) {
    const count = parseCount("card in your opponent's GY");
    return /more/i.test(m[2]) ? { count, min: Number(m[1]) } : { count, max: Number(m[1]) };
  }
  return null;
}
export function whileHolds(cond, { mine, theirs, self }) {
  if (!cond) return true;
  if (cond.selfDefense) return !!(self && self.defensePosition && !self.set);
  if (cond.fieldSpell) return [mine, theirs].some((b) => ((b && b.st) || []).map(cardIn).some((c) => c && c.exists && !c.set && c.race === 'Field'));
  const n = countOf(cond.count, { mine, theirs, self });
  return (cond.min == null || n >= cond.min) && (cond.max == null || n <= cond.max);
}

function parseSentence(sentence, card) {
  let s = sentence.trim();
  let cond = null;
  { const w = s.match(/^(While [^,]+), (?=(?:this card|all|face-up|it)\b)/i);
    if (w) { cond = whileOf(w[1]); if (!cond) return null; s = s.slice(w[0].length); s = s.charAt(0).toUpperCase() + s.slice(1); } }
  const out = parseSentenceBody(s, card);
  return out && cond ? { ...out, cond } : out;
}
function parseSentenceBody(sentence, card) {
  let s = sentence.trim();
  // Chaos Necromancer (0 ATK): "The ATK of this card is the number of Monster Cards in your
  // Graveyard x 300" is "This card gains 300 ATK for each ...".
  // Also "This card's ATK/DEF are each equal to the number of your banished cards x 400" (Gren Maju
  // Da Eiza), "The original ATK of this card is ..." (Tyranno Infinity), "... its Level x 400"
  // (Fortune Lady Dark), "... (excluding this card) x 1000" (Goblin King).
  s = s.replace(/^If your opponent controls (?:any|a) monsters?, /i, '');
  s = s.replace(/^(?:Increase|Decrease) the (ATK|DEF|ATK and DEF) of this card by (\d+)(?: points)? for (each|every) /i, (all, what, n, each) => `This card ${/^Decrease/i.test(all) ? 'loses' : 'gains'} ${n} ${what} for ${each} `);
  const times = s.match(/^(?:The (?:original )?(ATK|DEF|ATK and DEF) of this card|This card's (?:original )?(ATK\/DEF|ATK and DEF|ATK|DEF)) (?:is|are|becomes?)(?: each)? (?:equal to )?(?:the number of (.+?)|(its Level)) (?:x|×) (\d+)\.?$/i);
  if (times && isMonster(card)) {
    const what = (times[1] || times[2]).replace('/', ' and ');
    const base = what === 'DEF' ? card.def : card.atk;
    const counted = times[4] ? 'its Level' : times[3].replace(/\bcards\b/, 'card').replace(/\bmonsters\b/, 'monster').replace(/\bs(?= in| on|$)/, '');
    if (Number(base) <= 0 || base == null || base === '?') s = `This card gains ${times[5]} ${what} for each ${counted}.`;
  }
  // "Gains 500 ATK for each Dragon monster on the field and in the GY": the change counts that.
  let per = null;
  const forEach = s.match(/^(.*?\b(?:gains?|loses?)\s+\d+\s+(?:ATK\s*\/\s*DEF|ATK and DEF|ATK|DEF))\s+for (?:each|every) (.+?)\.?$/i);
  if (forEach) {
    per = parseCount(forEach[2]);
    if (!per) return null;
    s = forEach[1];
    // Dark Paladin: "Gains 500 ATK for each ..." with no subject is about the card itself.
    if (isMonster(card) && /^gains?\b|^loses?\b/i.test(s)) s = `This card ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  }
  const change = parseChange(s);
  if (!change) return null;
  const effect = parseFixed(s, card, change);
  return effect && per ? { ...effect, per } : effect;
}
function parseFixed(s, card, change) {
  let when = null;
  let body = s;
  if (/during your Battle Phase(?: only)?/i.test(body)) {
    when = 'controllerBattlePhase';
    body = body.replace(/,?\s*during your Battle Phase(?: only)?/i, '');
  } else if (/during (?:their|your opponent's) Battle Phase(?: only)?/i.test(body)) {
    when = 'opponentBattlePhase';
    body = body.replace(/,?\s*during (?:their|your opponent's) Battle Phase(?: only)?/i, '');
  }
  if (NOT_LASTING.test(body)) return null;
  const isEquip = card.type === 'Spell Card' && card.race === 'Equip';
  // "The equipped monster gains 1000 ATK", or, after "Equip only to ...", "It gains 800 ATK".
  // "Increase the ATK and DEF of a Fiend-Type monster equipped with this card by 300 points",
  // "A FIRE monster equipped with this card increases its ATK by 400 points ..."
  const equippedWho = body.match(/^(?:(?:Increase|Decrease) the (?:ATK|DEF)(?: and DEF)? of )?(?:a|an|the|1)\s+(.*?)\bmonster equipped with this card/i);
  if (/^(?:the )?equipped monster\b/i.test(body) || (isEquip && /^it\b/i.test(body))
    || /^(?:Increase|Decrease) the (?:ATK|DEF)(?: and DEF)? of the equipped monster\b/i.test(body) || equippedWho) {
    // The "Beast-Type" in "A Beast-Type monster equipped with this card" says what it can equip to,
    // so it isn't a condition on the change.
    return { scope: 'equipped', filter: {}, ...change, when, exceptSelf: false };
  }
  // A monster about itself: "This card gains 500 ATK ..." (no condition left by now).
  if (isMonster(card) && /^this card\b/i.test(body)) {
    return { scope: 'self', filter: {}, ...change, when, exceptSelf: false };
  }
  // "All ... monsters [you control | your opponent controls | on the field] gain ..."
  // "Increase the ATK of all ... monsters by ..."
  // Newer wording drops the "All": "Face-up monsters you control gain 200 ATK and DEF" (Gachi Gachi Gantetsu).
  if (/^(?:face-up )?(?:[A-Z][\w-]* )*monsters (?:you control|your opponent controls|on the field) (?:gain|lose)\b/i.test(body)) body = `All ${body}`;
  const m = body.match(/^(?:All|Increase the (?:ATK|DEF)(?: and DEF)? of all|Decrease the (?:ATK|DEF)(?: and DEF)? of all)\s+(.*?)\s*\b(?:gains?|loses?|by)\b/i);
  if (!m) return null;
  const who = m[1];
  if (!/monsters?/i.test(who)) return null;
  // "with 1500 or less ATK", "Level 2 or lower", "Aqua-Type/WATER": conditions we don't check.
  if (/\bwith\b|\bLevel\b|\//i.test(who)) return null;
  let scope = 'all';
  if (/your opponent controls|your opponent's|on your opponent's side/i.test(who)) scope = 'theirs';
  else if (/you control|on your side/i.test(who)) scope = 'yours';
  const filter = parseFilter(who.replace(/you control|your opponent controls|on the field|face-up/gi, ''));
  return { scope, filter, ...change, when, exceptSelf: /except this card/i.test(body) };
}

const parsed = new Map();
// The lasting stat effects a card's text describes ([] if none we can read).
const LP_SWING = /While your LP is lower than your opponent's, the equipped monster's ATK becomes double its original ATK\.\s*While your LP is higher, the equipped monster's ATK becomes half its original ATK\./i;
// A card that equips itself to a monster by its effect (Kunai with Chain, the ZWs, Archfiend of Gilfer):
// its "It gains 500 ATK" is about the equipped monster. card.selfEquip: the report's one-sentence pieces.
export const SELF_EQUIP = /\bequip this (?:face-up )?(?:card|monster)\b|\bequip (?:that target|that monster|it) with this card\b/i;
const EQUIPPED_LEAD = /^(?:While (?:this card is )?equipped(?: to a monster)?(?: by this (?:card's )?effect)?|When equipped to a monster by this card's effect), /i;
const EQUIPPED_WHO = /^(?:it|that (?:target|monster)|the equipped monster|the monster equipped with this card) (?=gains?\b|loses?\b)/i;
export function parseStatEffects(card) {
  if (!card || !card.desc || geminiAsleep(card)) return [];
  const key = `${card.id}|${card.name}`;
  if (parsed.has(key)) return parsed.get(key);
  const selfEquip = !(card.race === 'Equip') && (card.selfEquip || SELF_EQUIP.test(card.desc));
  // Monster text before the first ":" or ";" is often a condition or cost; keep whole sentences
  // and let NOT_LASTING throw out the conditional ones.
  let text = card.desc.replace(/\((excluding|except|other than) this card\)/gi, '$1 this card').replace(/\([^)]*\)/g, ' ');
  // Megamorph: "While your LP is lower than your opponent's, the equipped monster's ATK becomes
  // double its original ATK. While your LP is higher, the equipped monster's ATK becomes half its
  // original ATK." Worked out from both players' LP (currentStats).
  const lpSwing = LP_SWING.test(text);
  if (lpSwing) text = text.replace(LP_SWING, ' ');
  // "..., also all Fairy monsters on the field lose 200 ATK/DEF." is a second effect. A line
  // break ends a sentence too (a Fusion Monster's materials line has no full stop).
  // "As long as this card remains face-up on the field, increase the ATK of all WIND monsters by 500
  // points and decrease the ATK of all EARTH monsters by 400 points." (Bladefly): two changes.
  text = text.replace(/As long as this card remains face-up on (?:the|your side of the) field, (increase|decrease) /gi, (_, v) => `${v.charAt(0).toUpperCase()}${v.slice(1)} `)
    .replace(/((?:Increase|Decrease) the (?:ATK|DEF) of all [\w-]+ monsters by \d+ points),? and (increase|decrease)(?: the (ATK|DEF) of)? (all [\w-]+ monsters)/g, (_, a, v, k, w) => `${a}. ${v.charAt(0).toUpperCase()}${v.slice(1)} the ${k || 'ATK'} of ${w}`);
  const effects = text.split(/(?<=\.)\s+|\s*\r?\n+\s*/).filter(Boolean)
    // "gains 1000 ATK, also its effects are negated": two parts.
    .flatMap((s) => s.split(/,\s+also\s+/i).map((part) => part.replace(/^all\b/, 'All')))
    .flatMap((s) => {
      // Text after ";" is what an activated effect does (the part before is its cost or target),
      // so it's a one-time change. Except an Equip Spell's "Equip only to ...; it gains 800 ATK".
      const [first, ...rest] = s.split(/;\s+/);
      const isEquip = card.type === 'Spell Card' && card.race === 'Equip';
      return rest.length ? (isEquip && /^equip only/i.test(first) ? rest : []) : [first];
    })
    .map((s) => {
      if (!selfEquip) return parseSentence(s, card);
      const body = s.replace(EQUIPPED_LEAD, '').replace(/ while (?:it is )?equipped with this card(?=\.?$)/i, '');
      if (!EQUIPPED_WHO.test(body)) return parseSentence(s, card);
      const got = parseSentence(body.replace(EQUIPPED_WHO, 'The equipped monster '), card);
      return got && got.scope === 'equipped' ? got : null;
    }).filter(Boolean);
  if (lpSwing) effects.push({ scope: 'equipped', filter: {}, atk: 0, def: 0, when: null, exceptSelf: false, lpSwing: true });
  // Equip text whose "It gains" follows the "Equip only to ..." sentence, which also says who.
  parsed.set(key, effects);
  return effects;
}

function matches(monster, filter) {
  if (filter.races && !filter.races.includes(monster.race)) return false;
  if (filter.notRaces && filter.notRaces.includes(monster.race)) return false;
  if (filter.frame === 'tuner' ? !/tuner/i.test(monster.type || '') : filter.frame === 'effect' ? !isEffectMonster(monster) : filter.frame && !(geminiIsNormal(monster) ? 'normal' : monster.frameType || '').startsWith(filter.frame)) return false;
  if (filter.attribute && monster.attribute !== filter.attribute) return false;
  if (filter.archetype && !inGroup(monster, filter.archetype)) return false;
  if (filter.position === 'defense' && !monster.defensePosition) return false;
  if (filter.position === 'attack' && monster.defensePosition) return false;
  if (filter.normal && !/normal/i.test(monster.frameType || '') && !geminiIsNormal(monster)) return false;
  return true;
}

// Every face-up card on the field that could change stats, with where it is and who controls it.
function sources(room) {
  const out = [];
  for (const board of BOARDS) {
    const b = room && room[board];
    if (!b) continue;
    for (const i of ST_SLOTS.concat(FIELD_ZONE)) {
      const c = asWorn(cardIn((b.st || [])[i]), 'st');
      // (Nothing about equipping in its text: an equipped monster that changes nothing.)
      if (faceUp(c) && (c.desc || c.unionEquip || !isWorn(c, 'st'))) out.push({ card: c, board, zone: 'st', index: i });
    }
    for (const i of MONSTER_SLOTS) {
      const c = cardIn((b.m1 || [])[i]);
      // Any monster with an effect: Effect Monsters, and Fusion, Synchro, Xyz and Ritual Monsters
      // (Dark Paladin), but not a Normal Monster's flavor text.
      if (faceUp(c) && ((!/normal|token/i.test(c.frameType || c.type || '') && !/Normal Monster/.test(c.type || '')) || (c.isToken && statRuleOf(c)))) out.push({ card: c, board, zone: 'm1', index: i });
    }
  }
  // Phantom Beast Cross-Wing: from the graveyard.
  for (const board of BOARDS) for (const c of (room && room[board] && room[board].graveyard) || []) { const r = statRuleOf(c); if (r && r.fromGrave) out.push({ card: c, board, zone: 'graveyard', index: -1 }); }
  return out;
}

const otherBoard = (board) => (board === 'hostBoard' ? 'guestBoard' : 'hostBoard');
// Is this monster (on that board) unaffected by source's effects? See restrictions.js.
const unaffected = (room, board, monster, source) => !!source && isUnaffected(monster, { by: source, own: room?.[board], other: room?.[otherBoard(board)] });

// ---- changes that last until the end of the turn (or of the Battle Phase) ----
//
// Cards like Rush Recklessness ("Target 1 face-up monster on the field; it gains 700 ATK until
// the end of this turn") change stats for a while. When one is used, the duel screen records the
// change in room.duel.boosts, one entry per monster:
//   { name, board, index, id, atk, def, until: 'turn' | 'battle' | 'nextTurn', turn, by }
// currentStats counts it while that monster stays in that zone, and the server drops it when the
// turn ends ('battle': when the Battle Phase ends).
//
// parseTemporaryBoosts reads what such a card does:
//   { pick: 'one' | 'self' | 'none', side: 'mine' | 'theirs' | 'any', filter, atk, def, until }
//     pick 'one': you choose a monster (side says whose); 'self': the monster itself (a monster's
//     own effect); 'none': every face-up monster that matches (side, filter) when it's used.
const UNTIL = /until the end of (?:this|the) Battle Phase|until the end of (?:this|the) turn(?: this card is activated)?|until the end of your opponent's(?: next)? turn|until (?:the|your opponent's|your) End Phase|until the End Phase(?: of (?:this|that) turn)?/i;
const NOT_SIMPLE = /for each|for every|x 100|x the|equal to|halve|original|roll|die\b|dice|toss|during damage calculation|during the damage step|total|difference/i;

function untilOf(text) {
  const m = text.match(UNTIL);
  if (!m) return null;
  if (/Battle Phase/i.test(m[0])) return 'battle';
  // "until the end of your opponent's turn": through the next turn too.
  if (/opponent's(?: next)? turn|your opponent's End Phase/i.test(m[0])) return 'nextTurn';
  return 'turn';
}
function sideOf(text) {
  if (/your opponent controls|your opponent's side|on your opponent's/i.test(text)) return 'theirs';
  if (/you control|on your side|your side of the field/i.test(text)) return 'mine';
  return 'any';
}

const boostCache = new Map();
export function parseTemporaryBoosts(card) {
  if (geminiAsleep(card)) return [];
  if (!card || !card.desc) return [];
  const key = `${card.id}|${card.name}`;
  if (boostCache.has(key)) return boostCache.get(key);
  const out = [];
  const text = card.desc.replace(/\([^)]*\)/g, ' ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ');
  // Join "Select 1 face-up monster. It gains 500 ATK, until the End Phase." into one piece.
  const sentences = text.split(/(?<=\.)\s+/);
  for (let i = 0; i < sentences.length; i++) {
    let piece = sentences[i];
    if (/^(?:Target|Select) 1\b[^.;]*\.$/i.test(piece) && sentences[i + 1] && /^(?:It|That (?:target|monster))\b/i.test(sentences[i + 1])) {
      piece = `${piece.replace(/\.$/, ';')} ${sentences[++i]}`;
    }
    const until = untilOf(piece);
    if (!until || NOT_SIMPLE.test(piece)) continue;
    // What it does is in the last part: after the activation condition (":") and cost/target (";").
    const parts = piece.split(/;\s*/);
    // "...; place 1 Spell Counter on it, and if you do, this card gains 600 ATK" → the gain.
    const effect = parts[parts.length - 1].replace(/^.*?,? and if you do,\s*/i, '');
    const change = parseChange(effect.replace(UNTIL, ''))
    if (!change || (!change.atk && !change.def)) continue;
    const before = parts.length > 1 ? parts[parts.length - 2].replace(/^.*:\s*/, '') : '';
    const pickOne = /(?:Target|Select|select|target) 1\b([^;]*?)\bmonster/.exec(before) || /\bof 1 (face-up )?([^.]*?)monster\b/i.exec(effect);
    const bare = effect.replace(/^.*:\s*/, '');
    if (!/Spell|Trap/.test(card.type || '') && (/^(?:this card|until [^,]+, this card)\b/i.test(bare) || /\bhave this card gain\b/i.test(bare))) {
      out.push({ pick: 'self', side: 'mine', filter: {}, ...change, until });
    } else if (/^that monster\b/i.test(bare) && !pickOne) {
      // "When a monster you control is attacking or being attacked: ...; that monster gains 1000 ATK"
      out.push({ pick: 'one', side: /monster you control|your monster/i.test(piece) ? 'mine' : 'any', filter: {}, ...change, until });
    } else if (pickOne && /^(?:until [^,]+, )?(?:it|that target|that monster|the selected monster|increase|decrease)\b/i.test(effect.replace(/^.*:\s*/, ''))) {
      const who = pickOne[0];
      if (/\bwith\b|\bLevel\b|\//i.test(who)) continue;
      out.push({ pick: 'one', side: sideOf(before || effect), filter: parseFilter(who.replace(/you control|your opponent controls|on the field|face-up/gi, '')), ...change, until });
    } else {
      // "All monsters you control gain 300 ATK until the end of this turn", "Decrease the ATK of all monsters on your opponent's side ... by 500 points".
      const all = effect.replace(/^.*:\s*/, '').match(/^(?:All|Decrease the (?:ATK|DEF)(?: and DEF)? of all|Increase the (?:ATK|DEF)(?: and DEF)? of all)\s+(.*?)\s*\b(?:currently\s+)?(?:gains?|loses?|by)\b/i);
      if (!all || !/monsters?/i.test(all[1]) || /\bwith\b|\bLevel\b|\//i.test(all[1])) continue;
      out.push({ pick: 'none', side: sideOf(all[1]), filter: parseFilter(all[1].replace(/you control|your opponent controls|on the field|face-up|currently/gi, '')), ...change, until });
    }
  }
  boostCache.set(key, out);
  return out;
}

// The monsters a 'none' boost applies to right now, as [{ board, index }].
// source: the card whose effect it is, so a monster unaffected by it (Horus the Black Flame
// Dragon LV6 and Spells, Tyrant's Temper and Traps) is left out.
export function boostTargets(room, controllerBoard, boost, source) {
  const boards = boost.side === 'mine' ? [controllerBoard] : boost.side === 'theirs' ? [otherBoard(controllerBoard)] : BOARDS;
  const out = [];
  for (const board of boards) {
    for (const index of MONSTER_SLOTS) {
      const m = cardIn(room?.[board]?.m1?.[index]);
      if (faceUp(m) && matches(m, boost.filter || {}) && !unaffected(room, board, m, source)) out.push({ board, index });
    }
  }
  return out;
}

// Whether a monster can be chosen for a 'one' boost (face-up, right side, matching).
export function canBoost(room, controllerBoard, boost, board, index, source) {
  const m = cardIn(room?.[board]?.m1?.[index]);
  if (!faceUp(m) || unaffected(room, board, m, source)) return false;
  if (boost.side === 'mine' && board !== controllerBoard) return false;
  if (boost.side === 'theirs' && board === controllerBoard) return false;
  return matches(m, boost.filter || {});
}

// A monster's current ATK and DEF, and the changes that make them up.
//   room      the duel room (both boards and room.duel)
//   board     'hostBoard' | 'guestBoard': the field the monster is on
//   index     its Monster Zone (1-5)
// Returns { atk, def, baseAtk, baseDef, changes: [{ name, atk, def }] }. A face-down monster
// gets nothing: its stats aren't known, and effects don't apply to it.
// "This card's ATK/DEF become equal to that equipped monster's"; "Gains ATK equal to half the
// original ATK of the monster equipped to it by this effect".
export const EQUAL_TO_EQUIPPED = /This card's ATK\/DEF become equal to that equipped monster's/i;
export const HALF_OF_EQUIPPED = /Gains ATK equal to half the original ATK of the monster equipped to it by this effect/i;
// "This card gains 1000 ATK while equipped with a monster(s) by this effect" (Sea Lancer).
export const GAINS_WHILE_EQUIPPED = /This card gains (\d+) ATK(?: and DEF)? while (?:it is )?equipped with (?:a )?monsters?(?:\(s\))? by this effect/i;
function equipMonsterOf(room, board, monster) {
  for (const b of BOARDS) {
    for (const slot of (room?.[b]?.st || [])) {
      const c = cardIn(slot);
      if (c && c.exists && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, monster) && (!c.equippedTo.board || c.equippedTo.board === board)) return c;
    }
  }
  return null;
}
// "until your next Standby Phase" (card.gainedUntil, setStats.untilMine: { turn, who, phase }): until
// that phase of who's next turn starts. phase 'end' on who's own turn is this turn's End Phase.
export function untilLive(u, duel) {
  if (!u || !duel || duel.turn == null || u.turn === true) return true;
  const passed = duel.turn - u.turn;
  const their = duel.turnPlayer === u.who;
  const before = u.phase === 'end' ? duel.phase !== 'end' : duel.phase === 'draw';
  if (passed <= 0) return !(u.phase === 'end' && their && duel.phase === 'end');
  if (passed === 1) return !their || before;
  return passed === 2 && their && before && u.phase !== 'end';
}
const HALVERS = ['Mirror Wall', 'The Wicked Dreadroot'];
// The Wicked Dreadroot halves what the other changes leave.
const halversLast = (list) => (list.some((x) => x.card.name === 'The Wicked Dreadroot') ? [...list.filter((x) => x.card.name !== 'The Wicked Dreadroot'), ...list.filter((x) => x.card.name === 'The Wicked Dreadroot')] : list);
export function currentStats(room, board, index) {
  const monster = cardIn(room?.[board]?.m1?.[index]);
  // originalAtk: the original ATK a card set for itself (Hieratic Dragon of Eset Summoned without Tributes).
  // originalDef: "make its ATK and DEF 0" (the Hieratic Dragons' Tributed effects).
  // A printed "?" (stored as -1) counts as 0.
  const baseAtk = Math.max(0, num(monster?.originalAtk ?? monster?.atk)), baseDef = Math.max(0, num(monster?.originalDef ?? monster?.def));
  const result = { atk: baseAtk, def: baseDef, baseAtk, baseDef, changes: [] };
  if (!faceUp(monster)) return result;
  // Reverse Trap: "Until the End Phase, all effects that add or subtract ATK or DEF are reversed" (duel.locks).
  const turned = ((room && room.duel && room.duel.locks) || []).some((l) => l && l.kind === 'reversed' && l.turn === room.duel.turn) && room.duel.phase !== 'end';
  const adds = (v) => (turned && num(v) ? -num(v) : num(v));
  // "It gains ATK equal to ..." while it stays on the field (Junk Warrior): card.gained.
  const gained = monster.gained || {};
  if (num(gained.atk) || num(gained.def)) {
    result.atk += adds(gained.atk);
    result.def += adds(gained.def);
    result.changes.push({ name: monster.name, atk: adds(gained.atk), def: adds(gained.def) });
  }
  // "Its ATK becomes 0" and the like (card.setStats, until the end of its turn if turn is set),
  // then "gains 500 ATK until the end of this turn" (card.gainedTurn), from card-actions.js.
  const turnNow = room?.duel?.turn;
  const live = (t) => t == null || t === true || t === turnNow;
  const set = monster.setStats;
  // "during that damage calculation only" (set.battle, card.gainedBattle): while the attack is on.
  const attackOn = !!(room && room.duel && room.duel.pendingAttack);
  // "until the end of the Battle Phase" (set.battlePhase, card.gainedPhase): while the Battle Phase is on.
  const battlePhaseOn = !!(room && room.duel && room.duel.phase === 'battle');
  // set.next: "until the end of your opponent's next turn" (Excalibur); set.untilMine: see untilLive.
  const setLive = set && (set.untilMine ? untilLive(set.untilMine, room && room.duel) : live(set.turn) || (set.next && turnNow === set.turn + 1));
  if (setLive && (!set.battle || attackOn) && (!set.battlePhase || battlePhaseOn)) {
    for (const k of ['atk', 'def']) {
      if (set[k] == null) continue;
      const to = num(set[k]) + (set.original ? adds(gained[k]) : 0);
      const by = to - result[k];
      result[k] = to;
      result.changes.push({ name: monster.name, atk: k === 'atk' ? by : 0, def: k === 'def' ? by : 0 });
    }
  }
  const forTurn = monster.gainedTurn;
  if (forTurn && forTurn.turn != null && live(forTurn.turn) && (num(forTurn.atk) || num(forTurn.def))) {
    result.atk += adds(forTurn.atk);
    result.def += adds(forTurn.def);
    result.changes.push({ name: monster.name, atk: adds(forTurn.atk), def: adds(forTurn.def), until: 'turn' });
  }
  const forPhase = monster.gainedPhase;
  if (forPhase && battlePhaseOn && live(forPhase.turn) && (num(forPhase.atk) || num(forPhase.def))) {
    result.atk += adds(forPhase.atk);
    result.def += adds(forPhase.def);
    result.changes.push({ name: monster.name, atk: adds(forPhase.atk), def: adds(forPhase.def), until: 'battlePhase' });
  }
  const forBattle = monster.gainedBattle;
  if (forBattle && attackOn && live(forBattle.turn) && (num(forBattle.atk) || num(forBattle.def))) {
    result.atk += adds(forBattle.atk);
    result.def += adds(forBattle.def);
    result.changes.push({ name: monster.name, atk: adds(forBattle.atk), def: adds(forBattle.def), until: 'attack' });
  }
  // "until the end of your opponent's turn" (card.gainedNext): this turn and the next.
  const forNext = monster.gainedNext;
  if (forNext && forNext.turn != null && (forNext.turn === true || turnNow == null || (turnNow >= forNext.turn && turnNow <= forNext.turn + 1)) && (num(forNext.atk) || num(forNext.def))) {
    result.atk += adds(forNext.atk);
    result.def += adds(forNext.def);
    result.changes.push({ name: monster.name, atk: adds(forNext.atk), def: adds(forNext.def), until: 'nextTurn' });
  }
  for (const u of Array.isArray(monster.gainedUntil) ? monster.gainedUntil : []) {
    if (!untilLive(u, room && room.duel) || !(num(u.atk) || num(u.def))) continue;
    result.atk += adds(u.atk);
    result.def += adds(u.def);
    result.changes.push({ name: monster.name, atk: adds(u.atk), def: adds(u.def), until: 'nextTurn' });
  }
  // A monster it equipped to itself (Thousand-Eyes Restrict, Relinquished, Destiny HERO - Plasma).
  const equipped = equipMonsterOf(room, board, monster);
  if (equipped) {
    const text = String(monster.desc || '');
    let atk = 0, def = 0;
    if (EQUAL_TO_EQUIPPED.test(text)) { atk = num(equipped.atk) - baseAtk; def = num(equipped.def) - baseDef; }
    else if (/Gains ATK equal to the original ATK of the monster equipped to it by this effect/i.test(text)) atk = Math.max(0, num(equipped.atk));
    else if (HALF_OF_EQUIPPED.test(text)) atk = Math.floor(num(equipped.atk) / 2);
    else if (GAINS_WHILE_EQUIPPED.test(text)) { const g = text.match(GAINS_WHILE_EQUIPPED); atk = Number(g[1]); if (/ATK and DEF/i.test(g[0])) def = atk; }
    if (!EQUAL_TO_EQUIPPED.test(text)) { atk = adds(atk); def = adds(def); }
    if (atk || def) { result.atk += atk; result.def += def; result.changes.push({ name: equipped.name, atk, def }); }
  }
  // Des Mosquito: 500 for each counter on it. Koa'ki Meiru War Arms: half the combined ATK of the monsters equipped to it.
  if (faceUp(monster) && !monster.negated) {
    const st = ((room && room[board] && room[board].st) || []).map(cardIn);
    const up = monster.name === 'Des Mosquito' ? 500 * num(monster.counters)
      : monster.name === "Koa'ki Meiru War Arms" ? Math.floor(st.filter((c) => c && c.exists && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, monster)).reduce((n, c) => n + Math.max(0, num(c.atk)), 0) / 2) : 0;
    if (up) { result.atk += adds(up); result.changes.push({ name: monster.name, atk: adds(up), def: 0 }); }
  }
  const duel = room.duel || {};
  const ownerOf = (b) => (b === 'hostBoard' ? room.host : room.opponent);
  for (const src of halversLast(sources(room))) {
    // A monster unaffected by Spells (Horus the Black Flame Dragon LV6) doesn't get an Equip or Field Spell's change.
    if (src.card !== monster && unaffected(room, board, monster, src.card)) continue;
    // Changes of the card's own kind (stat-rules.js).
    if (statRuleOf(src.card) && !src.card.negated) {
      const to = src.card.equippedTo;
      const got = statRuleChange(src.card, { room, m: monster, c: src.card, own: room[src.board], foe: room[otherBoard(src.board)], side: src.board === board ? 'yours' : 'theirs',
        isSelf: src.zone === 'm1' && src.board === board && src.index === index, base: { atk: baseAtk, def: baseDef }, now: { atk: result.atk, def: result.def },
        equipped: !!to && to.board === board && to.index === index && (to.id === undefined || sameCopy(to, monster)) });
      // (Mirror Wall and The Wicked Dreadroot halve, so it isn't turned around.)
      const by = got && !HALVERS.includes(src.card.name) ? { atk: adds(got.atk), def: adds(got.def) } : got;
      if (by) { result.atk += by.atk; result.def += by.def; result.changes.push({ name: src.card.name, atk: by.atk, def: by.def }); }
      continue;
    }
    for (const effect of parseStatEffects(src.card)) {
      if (effect.when === 'controllerBattlePhase' && !(duel.turnPlayer === ownerOf(src.board) && duel.phase === 'battle')) continue;
      if (effect.when === 'opponentBattlePhase' && !(duel.turnPlayer === ownerOf(otherBoard(src.board)) && duel.phase === 'battle')) continue;
      if (effect.cond && !whileHolds(effect.cond, { mine: room[src.board], theirs: room[otherBoard(src.board)], self: src.card })) continue;
      let applies = false;
      if (effect.scope === 'equipped') {
        const to = src.card.equippedTo;
        applies = !!to && to.board === board && to.index === index && (to.id === undefined || sameCopy(to, monster));
        if (src.card.name === 'Flint' && monster && monster.name === 'Flint Lock' && !monster.negated) applies = false;
      } else if (effect.scope === 'self') {
        applies = src.zone === 'm1' && src.board === board && src.index === index;
      } else {
        if (effect.exceptSelf && src.zone === 'm1' && src.board === board && src.index === index) continue;
        const sideOk = effect.scope === 'all'
          || (effect.scope === 'yours' && src.board === board)
          || (effect.scope === 'theirs' && src.board === otherBoard(board));
        applies = sideOk && matches(monster, effect.filter);
      }
      if (applies && effect.lpSwing) {
        // Its controller's LP (the Equip Spell's) against the other player's.
        const own = num(room[src.board] && room[src.board].lifePoints), their = num(room[otherBoard(src.board)] && room[otherBoard(src.board)].lifePoints);
        const atk = own < their ? baseAtk : own > their ? Math.ceil(baseAtk / 2) - baseAtk : 0;
        if (atk) { result.atk += atk; result.changes.push({ name: src.card.name, atk, def: 0 }); }
        continue;
      }
      if (!applies || (!effect.atk && !effect.def)) continue;
      // "for each ...": counted from the side of the card whose effect it is.
      const times = effect.per ? countOf(effect.per, { mine: room[src.board], theirs: room[otherBoard(src.board)], self: src.card }) : 1;
      if (!times) continue;
      result.atk += adds(effect.atk * times);
      result.def += adds(effect.def * times);
      result.changes.push({ name: src.card.name, atk: adds(effect.atk * times), def: adds(effect.def * times) });
    }
  }
  for (const boost of Array.isArray(duel.boosts) ? duel.boosts : []) {
    if (!boost || boost.board !== board || boost.index !== index || (boost.id !== undefined && !sameCopy(boost, monster))) continue;
    const atk = adds(boost.atk), def = adds(boost.def);
    if (!atk && !def) continue;
    result.atk += atk;
    result.def += def;
    result.changes.push({ name: String(boost.name || 'a card'), atk, def, until: boost.until });
  }
  result.atk = Math.max(0, result.atk);
  result.def = Math.max(0, result.def);
  return result;
}

// A copy of the monster in that zone with its current ATK and DEF in place of the printed ones,
// for code that just reads card.atk / card.def (battle, the bot). The printed values are kept as
// baseAtk / baseDef.
export function withCurrentStats(room, board, index) {
  const monster = cardIn(room?.[board]?.m1?.[index]);
  if (!monster) return monster;
  if (!faceUp(monster)) return monster;
  const s = currentStats(room, board, index);
  return { ...monster, atk: s.atk, def: s.def, baseAtk: s.baseAtk, baseDef: s.baseDef, statChanges: s.changes };
}

// Short text for a change list: "+200 ATK (Banner of Courage), −500 ATK (Acidic Downpour)".
export function describeChanges(changes) {
  const part = (n, what) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} ${what}` : '');
  return changes.map((c) => {
    const both = c.atk && c.atk === c.def ? part(c.atk, 'ATK/DEF') : [part(c.atk, 'ATK'), part(c.def, 'DEF')].filter(Boolean).join(', ');
    return `${both} (${c.name})`;
  }).join(', ');
}

export const isEquipSpell = (card) => !!card && card.type === 'Spell Card' && card.race === 'Equip';

// ---- effects that only count while two monsters battle ("during damage calculation only") ----
//
// Field Spells like Skyscraper ("If an "Elemental HERO" monster attacks a monster that has a
// higher ATK, the attacking monster gains 1000 ATK during damage calculation only"), Equip Spells
// like Ballista of Rampart Smashing, and monsters like Cyber Ogre 2 change stats only for the
// battle. parseBattleEffects reads the common wordings:
//   { who, role, filter, cond, atk, def, mode, perRank }
//     who     'attacker' | 'target' (whichever monster attacks / is attacked, if it matches filter),
//             'battling' (each battling monster that matches), 'self' (this monster, when it
//             battles), 'equipped' (the monster this card is equipped to, when it battles)
//     role    for 'self'/'equipped': 'attacker' if it only counts when attacking
//     cond    { targetHigherAtk, attackerLowerAtk, targetFaceDown, targetFilter, opponentAttribute }
//     mode    'add' (atk/def), 'set' (ATK becomes atk), 'halfOpponent' (gains half the other
//             monster's ATK), 'twiceOpponent' (ATK becomes twice the other's), 'opponentOriginal'
//             (gains the other monster's printed ATK)
//     perRank multiply by the monster's Rank (Xyz Territory)
const battleCache = new Map();
export function parseBattleEffects(card) {
  if (geminiAsleep(card)) return [];
  if (!card || !card.desc) return [];
  const key = `${card.id}|${card.name}`;
  if (battleCache.has(key)) return battleCache.get(key);
  const out = [];
  const text = card.desc.replace(/\([^)]*\)/g, ' ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ');
  const filterOf = (who) => parseFilter(who.replace(/you control|your opponent controls|on the field|face-up/gi, ''));
  for (const s of text.split(/(?<=\.)\s+/)) {
    let m;
    if ((m = s.match(/^If an? (.+?) monster attacks a monster (?:that has a|with(?: a)?) higher ATK, the attacking monster gains (\d+) ATK during damage calculation only/i))) {
      out.push({ who: 'attacker', filter: filterOf(m[1]), cond: { targetHigherAtk: true }, atk: Number(m[2]), def: 0, mode: 'add' });
    } else if ((m = s.match(/^When an? (.+?) monster attacks, if its ATK is lower than the ATK of the attack target, the attacking monster gains (\d+) ATK during damage calculation only/i))) {
      out.push({ who: 'attacker', filter: filterOf(m[1]), cond: { targetHigherAtk: true }, atk: Number(m[2]), def: 0, mode: 'add' });
    } else if ((m = s.match(/^When an? (.+?) monster is attacked, the attacking monster loses (\d+) ATK during damage calculation only/i))) {
      out.push({ who: 'attacker', filter: {}, cond: { targetFilter: filterOf(m[1]) }, atk: -Number(m[2]), def: 0, mode: 'add' });
    } else if ((m = s.match(/^If the equipped monster attacks a face-down Defense Position monster, it gains (\d+) ATK during damage calculation only/i))) {
      out.push({ who: 'equipped', role: 'attacker', filter: {}, cond: { targetFaceDown: true }, atk: Number(m[1]), def: 0, mode: 'add' });
    } else if ((m = s.match(/^If (?:it|the equipped monster) attacks, it gains ATK equal to half the ATK of the attack target, during damage calculation only/i))) {
      out.push({ who: 'equipped', role: 'attacker', filter: {}, cond: {}, atk: 0, def: 0, mode: 'halfOpponent' });
    } else if ((m = s.match(/^When this card attacks, it gains ATK equal to half the ATK of the attack target, during damage calculation/i))) {
      out.push({ who: 'self', role: 'attacker', filter: {}, cond: {}, atk: 0, def: 0, mode: 'halfOpponent' });
    } else if ((m = s.match(/^When this card attacks an opponent's face-down Defense Position monster, this card's ATK becomes (\d+) during damage calculation only/i))) {
      out.push({ who: 'self', role: 'attacker', filter: {}, cond: { targetFaceDown: true }, atk: Number(m[1]), def: 0, mode: 'set' });
    } else if ((m = s.match(/^If this card attacks an opponent's monster, the ATK of this card becomes twice the ATK of the attack target, during damage calculation only/i))) {
      out.push({ who: 'self', role: 'attacker', filter: {}, cond: {}, atk: 0, def: 0, mode: 'twiceOpponent' });
    } else if ((m = s.match(/^During damage calculation only, this card gains ATK equal to the original ATK of the opponent's monster it (?:is battling|battles)/i))) {
      out.push({ who: 'self', filter: {}, cond: {}, atk: 0, def: 0, mode: 'opponentOriginal' });
    } else if ((m = s.match(/^If this card battles an? (DARK|LIGHT|EARTH|WATER|FIRE|WIND) monster, during damage calculation: This card gains (\d+) ATK during damage calculation only/i))) {
      out.push({ who: 'self', filter: {}, cond: { opponentAttribute: m[1].toUpperCase() }, atk: Number(m[2]), def: 0, mode: 'add' });
    } else if ((m = s.match(/^If this card (attacks|is attacked by|battles(?: with)?) (?:an opponent's |an? )?(.*?)monster(?:, during damage calculation)?[:,] (?:it|this card) (gains|loses) (\d+) (ATK and DEF|ATK\/DEF|ATK|DEF) during (?:the Damage Step|(?:that )?damage calculation) only/i))) {
      // Insect Soldiers of the Sky, Cyber Dragon Zwei, Steamroid, Cipher Soldier.
      const kind = m[2].trim(); const n = Number(m[4]) * (/loses/i.test(m[3]) ? -1 : 1);
      const atk = /ATK/.test(m[5]) ? n : 0, def = /DEF/.test(m[5]) ? n : 0;
      const cond = !kind ? {} : /^(DARK|LIGHT|EARTH|WATER|FIRE|WIND|DIVINE)$/i.test(kind) ? { opponentAttribute: kind.toUpperCase() } : { opponentFilter: filterOf(kind) };
      out.push({ who: 'self', ...(/^attacks/i.test(m[1]) ? { role: 'attacker' } : /^is attacked/i.test(m[1]) ? { role: 'target' } : {}), filter: {}, cond, atk, def, mode: 'add' });
    } else if ((m = s.match(/^When an Xyz Monster battles another monster, that Xyz Monster gains (\d+) ATK & DEF x its Rank, during damage calculation only/i))) {
      out.push({ who: 'battling', filter: { frame: 'xyz' }, cond: {}, atk: Number(m[1]), def: Number(m[1]), mode: 'add', perRank: true });
    } else if ((m = s.match(/^(.+?) monsters gain (\d+) ATK during damage calculation only/i)) && !/\bif\b|\bwhen\b/i.test(m[1])) {
      out.push({ who: 'battling', filter: filterOf(m[1]), cond: {}, atk: Number(m[2]), def: 0, mode: 'add' });
    }
  }
  battleCache.set(key, out);
  return out;
}

// The two monsters of a battle with their ATK and DEF for damage calculation: their current
// stats (currentStats) plus the battle-only effects on the field. attackerBoard/defenderBoard are
// 'hostBoard' | 'guestBoard'; targetIndex is null for a direct attack. targetSet: the target was
// face-down when attacked (it's flipped by the attack). Returns { attacker, target } as card
// copies (like withCurrentStats), each with battleChanges: [{ name, atk, def }].
export function battleStats(room, { attackerBoard, attackerIndex, defenderBoard, targetIndex, targetSet = false }) {
  const flip = (r) => (targetIndex == null || !targetSet ? r : { ...r, [defenderBoard]: { ...r[defenderBoard], m1: r[defenderBoard].m1.map((c, i) => (i === targetIndex ? { ...cardIn(c), set: false } : c)) } });
  const live = flip(room);
  // Forbidden Scripture: "negate all other card effects on the field ..., also damage calculation for this battle uses
  // each monster's original ATK and DEF" (duel.pendingAttack.modifiers, battle-tricks.js).
  const mods = live.duel && live.duel.pendingAttack && live.duel.pendingAttack.modifiers;
  if (targetIndex != null && mods && mods.scripture) {
    const bare = (board, index, more) => { const c = cardIn(((live[board] || {}).m1 || [])[index]); return c && c.exists ? { ...c, atk: Math.max(0, num(c.originalAtk ?? c.atk)), def: Math.max(0, num(c.originalDef ?? c.def)), negated: true, scripture: true, battleChanges: [], ...more } : c; };
    return { attacker: bare(attackerBoard, attackerIndex), target: bare(defenderBoard, targetIndex, { set: targetSet }) };
  }
  const a = withCurrentStats(live, attackerBoard, attackerIndex);
  const t = targetIndex == null ? null : withCurrentStats(live, defenderBoard, targetIndex);
  if (!a || !faceUp(a)) return { attacker: a, target: t };
  const out = { attacker: { ...a, battleChanges: [] }, target: t ? { ...t, set: targetSet || t.set, battleChanges: [] } : null };
  // The card's own battle changes (stat-rules.js BATTLE_RULES), a direct attack included.
  const at = { attacker: [attackerBoard, attackerIndex], target: [defenderBoard, targetIndex] };
  const isAt = (role, src) => src.zone === 'm1' && src.board === at[role][0] && src.index === at[role][1];
  const equips = (role, src) => { const to = src.card.equippedTo; return !!to && to.board === at[role][0] && to.index === at[role][1]; };
  const ownRules = () => {
    for (const src of sources(live)) {
      const rule = battleRuleOf(src.card);
      if (!rule) continue;
      for (const [role, foeRole, me, foe] of [['attacker', 'target', a, t], ['target', 'attacker', t, a]]) {
        if (!me) continue;
        const got = rule.change({ turn: live.duel && live.duel.turn, me, foe, attacking: role === 'attacker', sameColumn: targetIndex != null && attackerIndex === 6 - targetIndex, c: src.card, isSelf: isAt(role, src), foeIsC: !!foe && isAt(foeRole, src), equipped: equips(role, src), foeEquipped: !!foe && equips(foeRole, src), yours: at[role][0] === src.board,
          theirField: MONSTER_SLOTS.map((i) => withCurrentStats(live, otherBoard(src.board), i)).filter((x) => x && x.exists && !x.set) });
        if (!got || (!got.atk && !got.def)) continue;
        out[role].atk = Math.max(0, num(out[role].atk) + got.atk);
        out[role].def = Math.max(0, num(out[role].def) + got.def);
        out[role].battleChanges.push({ name: src.card.name, atk: got.atk, def: got.def });
      }
    }
  };
  ownRules();
  // Double or Nothing!: the target's ATK is doubled during the Damage Step of its second attack.
  if (a.doubleAttackTurn && a.doubleAttackTurn === (live.duel && live.duel.turn)) {
    const n = num(out.attacker.atk);
    out.attacker.atk = n * 2;
    out.attacker.battleChanges.push({ name: 'Double or Nothing!', atk: n, def: 0 });
  }
  if (!t) return out;
  const before = { attacker: a, target: t };
  const roleOf = (board, index) => (board === attackerBoard && index === attackerIndex ? 'attacker' : board === defenderBoard && index === targetIndex ? 'target' : null);
  const apply = (role, effect, name) => {
    const me = before[role], other = before[role === 'attacker' ? 'target' : 'attacker'];
    const c = effect.cond || {};
    if (c.targetHigherAtk && !(num(before.target.atk) > num(before.attacker.atk))) return;
    if (c.targetFaceDown && !targetSet) return;
    if (c.targetFilter && !matches(before.target, c.targetFilter)) return;
    if (c.opponentAttribute && other.attribute !== c.opponentAttribute) return;
    if (effect.role === 'attacker' && role !== 'attacker') return;
    if (effect.role === 'target' && role !== 'target') return;
    if (c.opponentFilter && !matches(other, c.opponentFilter)) return;
    const card = out[role];
    let atk = 0, def = 0;
    if (effect.mode === 'add') { const k = effect.perRank ? num(me.level) : 1; atk = effect.atk * k; def = effect.def * k; }
    else if (effect.mode === 'set') atk = effect.atk - num(card.atk);
    else if (effect.mode === 'halfOpponent') atk = Math.floor(num(other.atk) / 2);
    else if (effect.mode === 'twiceOpponent') atk = num(other.atk) * 2 - num(card.atk);
    else if (effect.mode === 'opponentOriginal') atk = num(other.baseAtk ?? other.atk);
    if (!atk && !def) return;
    card.atk = Math.max(0, num(card.atk) + atk);
    card.def = Math.max(0, num(card.def) + def);
    card.battleChanges.push({ name, atk, def });
  };
  for (const src of sources(live)) {
    for (const effect of parseBattleEffects(src.card)) {
      if (effect.who === 'attacker' || effect.who === 'target') {
        const role = effect.who;
        if (matches(before[role], effect.filter || {})) apply(role, effect, src.card.name);
      } else if (effect.who === 'battling') {
        for (const role of ['attacker', 'target']) if (matches(before[role], effect.filter || {})) apply(role, effect, src.card.name);
      } else if (effect.who === 'self') {
        const role = src.zone === 'm1' ? roleOf(src.board, src.index) : null;
        if (role) apply(role, effect, src.card.name);
      } else if (effect.who === 'equipped') {
        const to = src.card.equippedTo;
        const role = to ? roleOf(to.board, to.index) : null;
        if (role) apply(role, effect, src.card.name);
      }
    }
  }
  // The A-Counter rule: "If a monster with an A-Counter battles an "Alien" monster, it loses 300
  // ATK and DEF for each A-Counter during damage calculation only."
  for (const role of ['attacker', 'target']) {
    const me = before[role], other = before[role === 'attacker' ? 'target' : 'attacker'];
    const n = me && me.aCounter ? num(me.counters) : 0;
    if (!n || !/\bAlien\b/.test(String((other && other.name) || ''))) continue;
    const card = out[role];
    card.atk = Math.max(0, num(card.atk) - 300 * n);
    card.def = Math.max(0, num(card.def) - 300 * n);
    card.battleChanges.push({ name: 'A-Counters', atk: -300 * n, def: -300 * n });
  }
  return out;
}
