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
  const re = /\b(gains?|loses?)\s+(\d+)\s+(ATK\s*\/\s*DEF|ATK and DEF|ATK|DEF)\b/gi;
  for (let m; (m = re.exec(text)); ) {
    const n = Number(m[2]) * (/^lose/i.test(m[1]) ? -1 : 1);
    const what = m[3].toUpperCase().replace(/\s/g, '');
    if (what.startsWith('ATK')) atk += n;
    if (what === 'DEF' || what.includes('DEF')) def += n;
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
function parseSentence(sentence, card) {
  const s = sentence.trim();
  const change = parseChange(s);
  if (!change) return null;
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
export function parseStatEffects(card) {
  if (!card || !card.desc) return [];
  const key = `${card.id}|${card.name}`;
  if (parsed.has(key)) return parsed.get(key);
  // Monster text before the first ":" or ";" is often a condition or cost; keep whole sentences
  // and let NOT_LASTING throw out the conditional ones.
  const text = card.desc.replace(/\([^)]*\)/g, ' ').replace(/\r?\n/g, ' ');
  // "..., also all Fairy monsters on the field lose 200 ATK/DEF." is a second effect.
  const effects = text.split(/(?<=\.)\s+/)
    // "gains 1000 ATK, also its effects are negated": two parts.
    .flatMap((s) => s.split(/,\s+also\s+/i).map((part) => part.replace(/^all\b/, 'All')))
    .flatMap((s) => {
      // Text after ";" is what an activated effect does (the part before is its cost or target),
      // so it's a one-time change. Except an Equip Spell's "Equip only to ...; it gains 800 ATK".
      const [first, ...rest] = s.split(/;\s+/);
      const isEquip = card.type === 'Spell Card' && card.race === 'Equip';
      return rest.length ? (isEquip && /^equip only/i.test(first) ? rest : []) : [first];
    })
    .map((s) => parseSentence(s, card)).filter(Boolean);
  // Equip text whose "It gains" follows the "Equip only to ..." sentence, which also says who.
  parsed.set(key, effects);
  return effects;
}

function matches(monster, filter) {
  if (filter.races && !filter.races.includes(monster.race)) return false;
  if (filter.notRaces && filter.notRaces.includes(monster.race)) return false;
  if (filter.frame === 'tuner' ? !/tuner/i.test(monster.type || '') : filter.frame && !(monster.frameType || '').startsWith(filter.frame)) return false;
  if (filter.attribute && monster.attribute !== filter.attribute) return false;
  if (filter.archetype && !(monster.name || '').includes(filter.archetype) && monster.archetype !== filter.archetype) return false;
  if (filter.position === 'defense' && !monster.defensePosition) return false;
  if (filter.position === 'attack' && monster.defensePosition) return false;
  if (filter.normal && !/normal/i.test(monster.frameType || '')) return false;
  return true;
}

// Every face-up card on the field that could change stats, with where it is and who controls it.
function sources(room) {
  const out = [];
  for (const board of BOARDS) {
    const b = room && room[board];
    if (!b) continue;
    for (const i of ST_SLOTS.concat(FIELD_ZONE)) {
      const c = cardIn((b.st || [])[i]);
      if (faceUp(c)) out.push({ card: c, board, zone: 'st', index: i });
    }
    for (const i of MONSTER_SLOTS) {
      const c = cardIn((b.m1 || [])[i]);
      if (faceUp(c) && /effect/i.test(c.frameType || c.type || '')) out.push({ card: c, board, zone: 'm1', index: i });
    }
  }
  return out;
}

const otherBoard = (board) => (board === 'hostBoard' ? 'guestBoard' : 'hostBoard');

// A monster's current ATK and DEF, and the changes that make them up.
//   room      the duel room (both boards and room.duel)
//   board     'hostBoard' | 'guestBoard': the field the monster is on
//   index     its Monster Zone (1-5)
// Returns { atk, def, baseAtk, baseDef, changes: [{ name, atk, def }] }. A face-down monster
// gets nothing: its stats aren't known, and effects don't apply to it.
export function currentStats(room, board, index) {
  const monster = cardIn(room?.[board]?.m1?.[index]);
  const baseAtk = num(monster?.atk), baseDef = num(monster?.def);
  const result = { atk: baseAtk, def: baseDef, baseAtk, baseDef, changes: [] };
  if (!faceUp(monster)) return result;
  const duel = room.duel || {};
  const ownerOf = (b) => (b === 'hostBoard' ? room.host : room.opponent);
  for (const src of sources(room)) {
    for (const effect of parseStatEffects(src.card)) {
      if (effect.when === 'controllerBattlePhase' && !(duel.turnPlayer === ownerOf(src.board) && duel.phase === 'battle')) continue;
      if (effect.when === 'opponentBattlePhase' && !(duel.turnPlayer === ownerOf(otherBoard(src.board)) && duel.phase === 'battle')) continue;
      let applies = false;
      if (effect.scope === 'equipped') {
        const to = src.card.equippedTo;
        applies = !!to && to.board === board && to.index === index && (to.id === undefined || to.id === monster.id);
      } else if (effect.scope === 'self') {
        applies = src.zone === 'm1' && src.board === board && src.index === index;
      } else {
        if (effect.exceptSelf && src.zone === 'm1' && src.board === board && src.index === index) continue;
        const sideOk = effect.scope === 'all'
          || (effect.scope === 'yours' && src.board === board)
          || (effect.scope === 'theirs' && src.board === otherBoard(board));
        applies = sideOk && matches(monster, effect.filter);
      }
      if (!applies || (!effect.atk && !effect.def)) continue;
      result.atk += effect.atk;
      result.def += effect.def;
      result.changes.push({ name: src.card.name, atk: effect.atk, def: effect.def });
    }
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
