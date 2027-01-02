// Card actions: what a card's effect does, read from its text as a list of simple steps the duel
// screen can carry out (draw, add to hand, send to the graveyard, Special Summon, destroy,
// banish, return to the hand, change LP, change position). Shared by the duel screen and
// scripts/coverage-report.js.
//
//   parseActions(card) -> { effects, steps, left }
//     effects: the card's separate effects the app can carry out, one per sentence (a FLIP
//              effect and a Standby Phase effect are two): [{ text, steps, note }]; note is
//              a part of that sentence left to the player (", but banish it during the End Phase")
//     steps:   all their steps, for counting
//     left:    sentences the app doesn't understand, which the player does by hand
//              (empty, with no notes, when the app carries out the whole card)
//   applyStep({ mine, theirs, step, picks, me, opponent }) -> { mine, theirs }
//     the boards after a step that moves cards on the field, in the graveyards, banished zones
//     or hands (steps that touch the Deck go through the server: see the duel screen)
//   candidates({ mine, theirs, mainDeck, extraDeck, step }) -> [{ key, card, side, zone, index }]
//     the cards a step can be used on
//   describeStep(step) -> "Draw 2 cards", "Add 1 Field Spell from your Deck to your hand"...
//
// It reads conservatively. When a description of which cards it applies to has any word it
// doesn't know ("1 Ritual Monster or 1 Ritual Spell", "a monster that was destroyed"), that part
// is left to the player rather than guessed. Timing ("When a monster is Summoned:") isn't checked:
// the player decides when a card is used, as at a real table. Chains, negation and "in response"
// aren't handled yet.
//
// A step:
//   { do: 'draw', n }
//   { do: 'mill', n }            the top n cards of your Deck go to the graveyard
//   { do: 'lp', who: 'me' | 'opponent', amount: number | 'half' }    // amount < 0 loses LP
//   { do: 'move', pick, to, position }
//     pick: { from: [zones], side: 'mine' | 'theirs' | 'either', filter, n, all, upTo, target }
//       zones: deck, extraDeck, hand, graveyard, banished, monsters, spelltraps
//       all: every card that matches (Raigeki), n: how many to choose, upTo: up to n,
//       target: the card was targeted (the step says so; it changes nothing here)
//     to: hand (its owner's), graveyard (its owner's), banished, field (Special Summon, mine),
//         deck (shuffled into its owner's Deck)
//     position: 'attack' | 'defense' | null (ask) for a Special Summon
//     destroy: true when it's destroyed (for the log)
//   { do: 'position', pick, to: 'set' | 'attack' | 'defense' | 'flip' }
//   { do: 'detach', n }                       // detach n Xyz Materials from this card (a cost)
//   { do: 'choose', pick }                    // choose a card an amount is read from
//   { do: 'fusion', filter, materials }
// Extras on a step:
//   per: a count (parseCount) the amount or number of draws is multiplied by ("for each ...")
//   equalTo: 'atk' | 'def', original, sign: an LP change equal to the chosen card's ATK or DEF
//   bond: the card using the effect is tied to the monster Special Summoned (Call of the
//     Haunted): the server destroys the monster when the card leaves the field, and the other way
//   banishOnLeave: the Special Summoned monster is banished when it leaves the field

import { costWords } from './cost-words.js';
import { withPrompts, withConditions } from './card-handlers/prompts.js';
import { sameCopy, newUid, uidOf, copyKey, isIt, hasIt } from './copies.js';
import { vacant } from './blocked-zones.js';
import { modernWords } from './old-wordings.js';
import { applyTopStep, TOP_STEPS } from './top-steps.js';
import { nextSpiritMessage } from './top-rules.js';
import { ritualGrants } from './ritual-grants.js';
import { SPECIAL_FLIPS, isSpecialFlip, specialFlipEffect, isSpecialCard, specialCardEffect, SPECIAL_CARDS } from './special-flips.js';
import { HAND_TRAPS, isHandTrap, handTrapEffect } from './hand-traps.js';
import { isCreatureSwap, creatureSwapEffect } from './creature-swap.js';
import { handlerOf } from './card-handlers/index.js';
import { isXyzOnXyzSentence } from './extra-summon.js';
import { isUnion, unionEffects, unionTargetOk, UNION_SENTENCE, namedOrListed } from './unions.js';
import { replaceDestruction, withoutSubstitutes, SUBSTITUTE_SENTENCES } from './substitutes.js';
import { shieldFor, markSaved } from './shields.js';
import { maxCounters, counterRules, counterKind, countersOf, withCounters, counterBlocker } from './counters.js';
import { currentStats } from './stats.js';
import { canBeTargeted, isUnaffected, tributeBlock, controlCanSwitch, effectProof, spellTrapProof } from './restrictions.js';

const RACES = ['Aqua', 'Beast-Warrior', 'Beast', 'Dinosaur', 'Divine-Beast', 'Dragon', 'Fairy', 'Fiend', 'Fish',
  'Insect', 'Machine', 'Plant', 'Psychic', 'Pyro', 'Reptile', 'Rock', 'Sea Serpent', 'Spellcaster', 'Thunder',
  'Warrior', 'Winged Beast', 'Zombie'];
const ATTRIBUTES = ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'];
// 9 is also the count the reader writes for "the same number of" (MOVED_N).
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 9: 9 };
const SLOTS = [1, 2, 3, 4, 5];

// ---- "for each ...": what to count ----
// parseCount('card in your hand') -> { places: [{ zone, side }], filter, text } or { self: 'materials' |
// 'counters', text }, or null. zone: hand, graveyard, banished, monsters, spelltraps; side: mine,
// theirs. countOf(spec, { mine, theirs, self }) counts it on those boards (face-up cards only on
// the field); self is the card whose effect it is.
const COUNT_PLACES = [
  [/ on the field and in (?:the|either player's|both) (?:GYs?|Graveyards?)$/i, [['monsters', 'mine'], ['monsters', 'theirs'], ['graveyard', 'mine'], ['graveyard', 'theirs']]],
  [/ in (?:either player's|the|both players'|each player's|any) (?:GYs?|Graveyards?)$| in either (?:GY|Graveyard)$/i, [['graveyard', 'mine'], ['graveyard', 'theirs']]],
  [/ in (?:your opponent's|their) (?:GY|Graveyard)$/i, [['graveyard', 'theirs']]],
  [/ in your (?:GY|Graveyard)$/i, [['graveyard', 'mine']]],
  [/ in your opponent's hand$| in their hand$/i, [['hand', 'theirs']]],
  [/ in your hand$/i, [['hand', 'mine']]],
  [/ (?:your opponent controls|they control|on your opponent's side of the field|on your opponent's field)$/i, [['field', 'theirs']]],
  [/ (?:you control|on your side of the field|on your field)$/i, [['field', 'mine']]],
  [/ on the field$/i, [['field', 'mine'], ['field', 'theirs']]],
  [/ (?:your opponent has|they have) banished$/i, [['banished', 'theirs']]],
  [/ you have banished$/i, [['banished', 'mine']]],
  [/ (?:that is |that are )?banished$/i, [['banished', 'mine'], ['banished', 'theirs']]],
];
export function parseCount(raw) {
  let text = String(raw || '').replace(/[.,]$/, '').trim()
    // "your banished cards", "removed from play monsters", "of your opponent's banished cards",
    // "your opponents side": the forms COUNT_PLACES reads.
    .replace(/^of /i, '')
    .replace(/\bremoved from play ([\w-]+(?: [\w-]+)?)$/i, 'banished $1')
    .replace(/^(?:your opponent's|their) banished (.+)$/i, '$1 your opponent has banished')
    .replace(/^banished (.+)$/i, '$1 that is banished')
    .replace(/\byour opponents\b/g, "your opponent's");
  // Minerva: '"Lightsworn" monsters with different names in your Graveyard': each name counted once.
  { const dn = text.match(/^(.+?) with different names( .+)$/i); if (dn) { const inner = parseCount(`${dn[1]}${dn[2]}`); return inner && inner.places ? { ...inner, distinct: true, text } : null; } }
  // Secret Barrel: "for each card in their hand and for each card they control": both counted.
  const both = text.match(/^(.+?) and for (?:each|every) (.+)$/i);
  if (both) {
    const a = parseCount(both[1]), b = parseCount(both[2]);
    if (a && b && a.places && b.places && JSON.stringify(a.filter) === JSON.stringify(b.filter)) return { places: [...a.places, ...b.places], filter: a.filter, text };
    return null;
  }
  if (/^(?:Xyz )?Materials? attached to (?:it|this card)$/i.test(text)) return { self: 'materials', text };
  if (/^(?:its|this card's) Level$/i.test(text)) return { self: 'level', text };
  if (/^Equip Cards? equipped to (?:it|this card)$/i.test(text)) return { self: 'equips', text };
  // Goblin King: "Fiend-Type monster on the field (excluding this card)".
  { const ex = text.match(/^(.+?),? \(?(?:excluding|except|other than) this card\)?$/i); if (ex) { const inner = parseCount(ex[1]); return inner && inner.places ? { ...inner, excludeSelf: true, text } : null; } }
  // Buster Blader: "Dragon monster your opponent controls or is in their GY".
  { const both = text.match(/^(.+?) (your opponent controls|you control) or (?:is |are )?in (their|your opponent's|your) (?:GY|Graveyard)$/i);
    if (both) { const a = parseCount(`${both[1]} ${both[2]}`); const b = parseCount(`${both[1]} in ${/your$/i.test(both[3]) ? 'your' : "your opponent's"} GY`); if (a && b && a.places && b.places) return { ...a, places: [...a.places, ...b.places], text }; } }
  // Shien's Dojo: "Bushido Counters on this card"; Arcane Barrier: "Spell Counter that was on this card".
  if (/^(?:[A-Z][\w'-]*(?:[ -][A-Z][\w'-]*)? )?Counters? (?:on|(?:that (?:was|were) )on) (?:it|this card)$/i.test(text)) return { self: 'counters', text };
  // Wave-Motion Cannon: the server keeps the count on the card (shared/countdowns.js standbysPassed).
  if (/^(?:of )?your Standby Phases? that (?:have|has) passed since this card was activated$/i.test(text)) return { self: 'standbys', text };
  // Soul Charge: "for each monster Special Summoned by this effect": the cards the step before moved.
  if (/^(?:monster|card)s? (?:Special Summoned|destroyed|banished|returned|sent to the (?:GY|Graveyard)) by this effect$/i.test(text)) return { moved: true, text };
  // Emergency Provisions: "for each card sent to the Graveyard this way"; "for each card discarded".
  if (/^(?:monster|card)s? (?:sent to the (?:GY|Graveyard)|discarded|destroyed|banished|returned)(?: (?:this way|by this effect))?$/i.test(text)) return { moved: true, text };
  // Full Salvo: "for each card you sent to the Graveyard by this effect"; Token Feastevil: "for each
  // Token destroyed"; Metaion: "for each card returned to the hand"; Magical Thorn-like "for each
  // card that was discarded".
  if (/^(?:monster|card|Token)s? (?:(?:you|that (?:was|were)) )?(?:sent to the (?:GY|Graveyard)|discarded(?: to the (?:GY|Graveyard))?|destroyed|banished|returned(?: to the (?:hand|Deck))?)(?: (?:this way|by this effect))?$/i.test(text)) return { moved: true, text };
  let except = null;
  const ex = text.match(/,?\s+except\s+"([^"]+)"$/);
  if (ex) { except = ex[1]; text = text.slice(0, ex.index).trim(); }
  let which = text;
  let places = null;
  // "of your banished cards" / "your banished cards"
  const banished = text.match(/^(?:of )?your banished (.+)$/i);
  if (banished) { which = banished[1].replace(/s$/, ''); places = [['banished', 'mine']]; }
  for (const [re, where] of COUNT_PLACES) {
    if (places) break;
    if (re.test(` ${text}`)) { which = ` ${text}`.replace(re, '').trim(); places = where; }
  }
  if (!places) return null;
  const w = parseWhich(`1 ${which}`);
  if (!w || w.upTo || w.all) return null;
  const filter = { ...w.filter, ...(except ? { except } : {}) };
  const zones = places.flatMap(([zone, side]) => (zone === 'field' ? fieldZonesOf(filter).map((z) => [z, side]) : [[zone, side]]));
  return { places: zones.map(([zone, side]) => ({ zone, side })), filter, text: String(raw).replace(/[.,]$/, '').trim() };
}
const fieldZonesOf = (filter) => (filter.kind === 'monster' ? ['monsters'] : filter.kind === 'card' ? ['monsters', 'spelltraps'] : ['spelltraps']);
export function countOf(spec, { mine, theirs, self, moved = 0 } = {}) {
  if (!spec) return 0;
  if (spec.fixed != null) return spec.fixed;
  if (spec.moved) return moved;
  // Memory Crusher: the cards in a player's Extra Deck (the server keeps the count on the board).
  if (spec.extraDeck) return Number(((spec.extraDeck === 'theirs' ? theirs : mine) || {}).extraDeckCount) || 0;
  // self is the card itself, or where it is ({ zone, index, card }) as the duel screen and bot pass it,
  // taken when the effect started: "the counters that were on this card" after it's sent as a cost.
  const own = self && self.card && !self.desc ? self.card : self;
  if (spec.self === 'materials') return ((own && own.xyzMaterials) || []).length;
  // "for each Ice Counter on the field".
  if (spec.countersOn) return [mine, theirs].flatMap((b) => ['m1', 'st'].flatMap((row) => ((b && b[row]) || []).map(cardIn))).filter((c) => exists(c)).reduce((n, c) => n + countersOf(c, spec.countersOn), 0);
  if (spec.self === 'counters') return Number((own && own.counters) || 0);
  if (spec.self === 'leftEquips') return Number((own && own.left && own.left.equips) || 0);
  if (spec.self === 'standbys') return Number((own && own.standbysPassed) || 0);
  // Fortune Lady Dark: "its Level x 400".
  if (spec.self === 'level') return Number((own && (own.levelNow || own.level)) || 0);
  // Maha Vailo: "for each Equip Card equipped to this card".
  if (spec.self === 'equips') {
    let k = 0;
    for (const b of [mine, theirs]) for (const slot of (b && b.st) || []) { const c = cardIn(slot); if (exists(c) && c.equippedTo && self && sameCopy(c.equippedTo, self)) k++; }
    return k;
  }
  let n = 0;
  const names = spec.distinct ? new Set() : null;
  const hit = (c) => { if (!names) { n++; return; } const by = spec.distinct === 'race' ? c.race : c.name; if (!names.has(by)) { names.add(by); n++; } };
  // Goblin King: "(excluding this card)": itself isn't counted.
  if (spec.excludeSelf && self && exists(self) && !self.set && matchesFilter(self, spec.filter)) n -= 1;
  for (const { zone, side } of spec.places) {
    const b = side === 'mine' ? mine : theirs;
    if (!b) continue;
    if (zone === 'monsters' || zone === 'spelltraps') {
      const row = (zone === 'monsters' ? b.m1 : b.st) || [];
      for (const i of zone === 'monsters' ? SLOTS : [1, 2, 3, 4, 5, 6]) {
        const c = cardIn(row[i]);
        // A face-down card counts when nothing about it but being a card (or a monster) is asked:
        // "for each card your opponent controls" (Chaos Emperor Dragon, Card of Safe Return).
        const plain = c && c.set && Object.keys(spec.filter || {}).every((k) => k === 'kind') && ['card', 'monster'].includes((spec.filter || {}).kind || 'card');
        if (exists(c) && (!c.set || plain) && matchesFilter(c, spec.filter)) hit(c);
      }
    } else {
      for (const c of b[zone === 'banished' ? 'banishedZone' : zone] || []) if (c && matchesFilter(zone === 'graveyard' ? { ...c, inGrave: true } : c, spec.filter)) hit(c);
    }
  }
  return n;
}

// ---- which cards: "1 Level 4 or lower Warrior monster", "all Spell and Trap Cards" ----
// Returns { n, all, upTo, filter } or null if any word isn't understood.
export function parseWhich(text) {
  // Dragon Shrine: "send 1 more Dragon monster": "1 more" is 1.
  text = String(text).replace(/^(\d+|an?|one) more\b/i, '$1')
    // Cyber Raider: "1 Equip Card": an Equip Spell (a monster equipped as one isn't counted).
    .replace(/\bEquip Cards?\b/g, (w) => (/s$/.test(w) ? 'Equip Spell Cards' : 'Equip Spell Card'));
  // "1 Ritual Monster or 1 Ritual Spell" (Manju of the Ten Thousand Hands): 1 card that is either.
  const either = String(text).replace(/\s+/g, ' ').trim().match(/^(1|an?|one) (.+?) or (?:1|an?|one) (.+)$/i);
  if (either) {
    const a = parseWhich(`1 ${either[2]}`);
    const b = parseWhich(`1 ${either[3]}`);
    if (a && b && !a.upTo && !b.upTo) return { n: 1, all: false, upTo: false, filter: { kind: 'card', anyOf: [a.filter, b.filter] } };
  }
  // Miracle Restoring: '1 "Dark Magician" or "Buster Blader"': a card with either name.
  const twoNames = String(text).replace(/\s+/g, ' ').trim().match(/^(1|an?|one) "([^"]+)" or "([^"]+)"$/i);
  if (twoNames) return { n: 1, all: false, upTo: false, filter: { kind: 'card', names: [twoNames[2], twoNames[3]] } };
  let t = ` ${text.replace(/\s+/g, ' ').trim()} `;
  const out = { n: 1, all: false, upTo: false, filter: {} };
  const f = out.filter;
  const take = (re, fn) => { const m = t.match(re); if (!m) return false; fn(m); t = t.replace(re, ' '); return true; };
  take(/^ (?:up to (\d|one|two|three|five) )/i, (m) => { out.upTo = true; out.n = NUMBERS[m[1].toLowerCase()]; });
  if (!out.upTo && take(/^ any number (?:of )?/i, () => { out.upTo = true; out.n = 99; })) { /* "any number of monsters" */ }
  // "a total of 2 EARTH and/or Dragon monsters" (the Dragon Rulers): 2 cards between them.
  take(/^ a total of (?=\d )/i, () => { });
  if (!out.upTo) take(/^ (all|\d|an?|one|two|three|four|five) /i, (m) => { if (/^all$/i.test(m[1])) out.all = true; else out.n = NUMBERS[m[1].toLowerCase()]; });
  take(/ other /i, () => { f.other = true; });
  // Number 103: Ragnazero: "1 face-up Attack Position monster your opponent controls, whose current
  // ATK is different from its original ATK".
  take(/,? whose current ATK is different from its original ATK /i, () => { f.atkChanged = true; });
  // The Alien cards: "1 monster with an A-Counter(s)", "monsters without A-Counters".
  take(/ (?:with (?:an|at least 1) A-Counter(?:\(s\)|s)?(?: on (?:it|them))?|that (?:each )?ha(?:s|ve) an A-Counter(?:\(s\))?(?: on (?:it|them))?) /i, () => { f.aCounter = true; });
  take(/ without A-Counters /i, () => { f.aCounter = false; });
  // "1 Special Summoned monster" (Silent Honor ARK); "that can be Normal Summoned/Set" (Brain Control).
  take(/ Special Summoned (?=monsters?\b)/, () => { f.specialSummoned = true; });
  // "Tribute Summoned monsters you control" (March of the Monarchs): card.tributeSummoned, set by the server.
  take(/ Tribute Summoned (?=monsters?\b)/, () => { f.tributeSummoned = true; });
  take(/ that can be Normal Summoned\/Set /i, () => { f.normalSummonable = true; });
  // Galaxy Storm, Numbers Overlay Boost: "Xyz Monster ... that has no Xyz Material(s)"; Kurivolt, Xyz
  // Encore: "that has (Xyz) material" (card.xyzMaterials).
  take(/ (?:that has|with) no (?:Xyz )?Materials? /i, () => { f.noMaterial = true; });
  take(/ (?:that has|with) (?:Xyz )?Materials? /i, () => { f.hasMaterial = true; });
  // Fusion Recovery: "1 monster ... that was used as material for a Fusion Summon" (card.usedAsMaterial).
  take(/ that (?:was|were) used as (?:a )?(?:Fusion )?Materials? for a (Fusion|Synchro) Summon /i, (m) => { f.usedAsMaterial = m[1].toLowerCase(); });
  take(/ in\s+(?:face-up\s+)?(?=(?:Attack|Defense) Position )/i, () => { });
  // Silent Abyss, Raging Earth: "all face-down and non-WATER monsters": face-down, or not WATER.
  take(new RegExp(` face-down and non-(${ATTRIBUTES.join('|')}) (?=monsters?\\b)`), (m) => { f.anyOf = [{ faceDown: true }, { notAttribute: m[1] }]; });
  take(/ face-up /i, () => { f.faceUp = true; });
  take(/ face-down /i, () => { f.faceDown = true; });
  // "1 Set Spell/Trap" (Uria): face-down.
  take(/ Set (?=Spells?\b|Traps?\b|Spell\/Traps?\b|cards?\b)/, () => { f.faceDown = true; });
  // A bare quoted name is that card ('add 1 "Polymerization"': not Super Polymerization). An
  // archetype is followed by what kind of card ('1 "HERO" monster', '"Frog" monsters').
  // Shien's Dojo: '1 "Six Samurai" or "Shien" Effect Monster': either archetype.
  take(/ "([^"]+)" or "([^"]+)" (?=(?:[A-Z][\w-]*(?:-Type)? ){0,3}(?:cards?|monsters?|Monsters?|Spells?|Traps?|Spell\/Traps?|Tuners?)\b)/, (m) => { f.anyOf = [{ named: m[1] }, { named: m[2] }]; });
  take(/ "([^"]+)" /, (m) => {
    f.named = m[1];
    const after = t.slice(t.indexOf(m[0]) + m[0].length);
    // Up to 3 words in between: a Type or Attribute, a frame ('"Atlantean" Sea Serpent-Type monster',
    // '"Synchron" Tuner', '"HERO" Fusion Monster').
    if (!/^(?:[A-Z][\w-]*(?:-Type)? ){0,3}(?:cards?|monsters?|Monsters?|Spells?|Traps?|Spell\/Traps?|Spell Cards?|Trap Cards?|Tuners?)\b/.test(after)) f.exactName = true;
  });
  take(/ Level (\d+) or (lower|higher) /i, (m) => { if (/lower/i.test(m[2])) f.levelMax = Number(m[1]); else f.levelMin = Number(m[1]); });
  // "Level 3, 4 or 5" (Mermaid Shark), "Level 5 or 6".
  take(/ Level ((?:\d+, )*\d+),? (?:or|and\/or) (\d+) (?!or (?:lower|higher))/i, (m) => { f.levels = [...m[1].split(/,\s*/), m[2]].map(Number); });
  take(/ Level (\d+) /i, (m) => { f.level = Number(m[1]); });
  take(/ Rank (\d+) or (lower|higher) /i, (m) => { if (/lower/i.test(m[2])) f.rankMax = Number(m[1]); else f.rankMin = Number(m[1]); });
  take(/ Rank (\d+) /i, (m) => { f.rank = Number(m[1]); });
  take(/ with (\d+) or (less|more) (ATK|DEF) /i, (m) => { f[`${m[3].toLowerCase()}${/less/i.test(m[2]) ? 'Max' : 'Min'}`] = Number(m[1]); });
  // "1 monster with 0 DEF" (Masked Chameleon): exactly that.
  take(/ with (\d+) (ATK|DEF) /i, (m) => { const k = m[2].toLowerCase(); f[`${k}Min`] = Number(m[1]); f[`${k}Max`] = Number(m[1]); });
  take(/ (?:face-up )?Defense Position /i, () => { f.defensePosition = true; });
  take(/ (?:face-up )?Attack Position /i, () => { f.attackPosition = true; });
  // "EARTH and/or Dragon-Type monsters": a card that is either.
  for (const a of ATTRIBUTES) for (const r of RACES) take(new RegExp(` ${a} (?:and/or|or) ${r}(?:-Type)? `), () => { f.anyOf = [{ attribute: a }, { race: r }]; });
  // "LIGHT or DARK monster" (Galaxy Expedition, Accellight): a card of either Attribute.
  { const A = ATTRIBUTES.join('|');
    take(new RegExp(` ((?:(?:${A}), )*(?:${A}),? (?:or|and/or) (?:${A})) `), (m) => { f.anyOf = m[1].split(/,\s*(?:or |and\/or )?|\s+(?:or|and\/or)\s+/).filter(Boolean).map((attribute) => ({ attribute })); }); }
  for (const a of ATTRIBUTES) take(new RegExp(` ${a} `), () => { f.attribute = a; });
  // "Fish, Sea Serpent, and Aqua-Type monsters" / "Fish or Aqua monsters" (Sea Lancer): a card of any of them.
  const R = RACES.map((r) => r.replace(/[-]/g, '\\-')).join('|');
  take(new RegExp(` ((?:(?:${R})(?:-Type)?, )+(?:(?:${R})(?:-Type)?,? (?:and|or|and/or) )(?:${R})(?:-Type)?|(?:${R})(?:-Type)? (?:or|and/or) (?:${R})(?:-Type)?) `), (m) => {
    f.anyOf = m[1].split(/,\s*(?:and\/or |and |or )?|\s+(?:and\/or|or|and)\s+/).map((x) => x.replace(/-Type$/, '').trim()).filter(Boolean).map((race) => ({ race }));
  });
  // Longest first: "Winged Beast" before "Beast".
  for (const r of [...RACES].sort((x, y) => y.length - x.length)) take(new RegExp(` ${r}(?:-Type)? `), () => { f.race = r; });
  // Daigusto Emeral: "1 non-Effect Monster"; "1 non-Tuner monster".
  take(/ non-(Effect|Tuner|Fusion|Synchro|Xyz|Token) (?=monsters?\b|Monsters?\b)/, (m) => { f.notFrame = m[1].toLowerCase(); });
  // Night Assailant: "1 Flip Effect Monster" is a Flip monster.
  take(/ Flip Effect (?=monsters?\b|Monsters?\b)/, () => { f.frame = 'flip'; });
  take(/ (Normal|Effect|Ritual|Fusion|Synchro|Xyz|Tuner|Gemini|Spirit|Toon|Union|Flip) (?=monsters?\b|Monsters?\b)/, (m) => { f.frame = m[1].toLowerCase(); });
  // "1 Dragon Tuner with 1000 or less ATK": a Tuner monster.
  if (!f.frame && take(/ Tuners? (?=with |$)/, () => { f.frame = 'tuner'; })) t = `${t} monster `;
  // What kind of card.
  const kinds = [
    // Mei-Kou: "1 face-up Continuous Spell or Continuous Trap Card".
    [/ (Continuous|Field|Equip) Spell (?:Card )?or (?:Continuous|Field|Equip) Trap Cards? /i, 'spelltrap'],
    [/ (?:Spell (?:and|or|\/) Trap|Spell\/Trap) Cards? | Spells? and Traps? | Spell\/Traps? | Spell or Trap Cards? /i, 'spelltrap'],
    [/ (Field|Equip|Continuous|Quick-Play|Ritual|Normal) Spell(?: Cards?|s)? /i, 'spell'],
    [/ (Continuous|Counter|Normal) Trap(?: Cards?|s)? /i, 'trap'],
    [/ Spell(?: Cards?|s)? /i, 'spell'],
    [/ Trap(?: Cards?|s)? /i, 'trap'],
    [/ (?:Monster Cards?|monsters?|Monsters?|monster\(s\)) /, 'monster'],
    [/ cards?\(?s?\)? | card\(s\) /i, 'card'],
  ];
  for (const [re, kind] of kinds) {
    if (take(re, (m) => { if (m[1]) f.sub = m[1]; })) { f.kind = kind; break; }
  }
  // Token Thanksgiving: "Destroy all tokens on the field"; "Tribute 2 Tokens".
  if (!f.kind && !f.named && take(/ (?:Tokens?|tokens?) /, () => {})) { f.kind = 'monster'; f.frame = 'token'; }
  if (!f.kind && f.named) f.kind = 'card';
  if (!f.kind) return null;
  if (t.trim()) return null; // a word we don't understand
  return out;
}

// Can this card have this kind of counter: its text puts them on itself or takes them off itself
// ("place 1 Spell Counter on this card", "remove 3 Spell Counters from this card"), not on others.
function holdsCounters(card, kind) {
  if (counterKind(card) !== kind) return false;
  const k = kind.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${k} Counters?(?: \\(max\\.? \\d+\\))? (?:on|from) (?:it|this card)\\b|\\b${k} Counters? (?:are )?on (?:it|this card)\\b`, 'i').test(String(card.desc || ''));
}
// "(This card is always treated as an "Ultimate Crystal" card.)" (Rainbow Dragon), "(This card is
// always treated as a "Harpie Lady".)": the names it also counts as, for "X" monsters.
const TREATED_AS = /\b(?:is )?(?:also )?always treated as (?:an? )?"([^"]+)"/gi;
// Proto-Cyber Dragon: "This card's name becomes "Cyber Dragon" while on the field"; Harpie Dancer: "...
// while on the field or in the GY"; The Lady in Wight: "... while it is in the Graveyard". A card on the
// field has exists set; candidates and countOf mark one in a graveyard (inGrave). card.nameAs: a name an effect
// gave it for now (Elemental HERO Prisma, Cyber Dragon Zwei).
export const NAME_SENTENCE = /^This card's name becomes "[^"]+" while (?:it is )?(?:(?:face-up )?on the field(?: or in the (?:GY|Graveyard))?|in the (?:GY|Graveyard))\.?$/i;
const NAME_BECOMES = /This card's name becomes "([^"]+)" while (?:it is )?((?:face-up )?on the field(?: or in the (?:GY|Graveyard))?|in the (?:GY|Graveyard))/gi;
// Card texts that spell a name differently from the card itself.
const OTHER_SPELLINGS = { 'Red-Eyes Black Dragon': 'Red-Eyes B. Dragon', 'Gamma the Magnet Warrior': 'Gamma The Magnet Warrior', 'Elemental HERO Bubbleman': 'Elemental Hero Bubbleman', 'Elemental HERO Neos': 'Elemental Hero Neos',
  // "This card's name is also treated as ..."
  'Neo-Spacian Marine Dolphin': 'Neo-Spacian Aqua Dolphin', 'Neo-Spacian Twinkle Moss': 'Neo-Spacian Glow Moss' };
export function treatedAs(card) {
  // Forgotten Temple of the Deep puts it the other way round.
  const text = String((card && card.desc) || '').replace(/While this card is on the field, this card's name becomes ("[^"]+")/i, "This card's name becomes $1 while on the field");
  const out = [...text.matchAll(TREATED_AS)].map((m) => m[1]);
  if (card && OTHER_SPELLINGS[card.name]) out.push(OTHER_SPELLINGS[card.name]);
  if (card && card.nameAs && card.exists) out.push(card.nameAs);
  // Pain Painter: another name only while face-up on the field.
  if (card && card.name === 'Pain Painter' && card.exists && !card.set && !card.negated) out.push('Plaguespreader Zombie');
  // Elemental HERO Neos Alius: only once it's an Effect Monster (Gemini).
  if (text.includes("name becomes") && !(/Gemini/.test(card.type || '') && !card.geminiActive)) {
    for (const m of text.matchAll(NAME_BECOMES)) {
      if ((/on the field/i.test(m[2]) && card.exists && !card.negated) || (/in the/i.test(m[2]) && card.inGrave)) out.push(m[1]);
    }
  }
  return out;
}
// The card database's group tag is loose: it files Judgment Dragon under "Lightsworn" and Great Shogun Shien
// under "Six Samurai", which neither is. It only counts when the name has the group in it, whatever the
// capitals (Daigusto Phoenix is a "Gusto" monster, Evigishki Mind Augus a "Gishki" one).
const taggedAs = (card, name) => card.archetype === name && String(card.name || '').toLowerCase().includes(String(name).toLowerCase());
// Whether a card is an "X" card: by its name, or by what its text says it's treated as.
export const inGroup = (card, name) => !!card && (String(card.name || '').includes(name) || taggedAs(card, name) || treatedAs(card).some((n) => n.includes(name)));
// What a card is called where it is now, for "the same name as": Ronintoadin on the field is "Des Frog"
// and nothing else, and the ones in the Deck are "Ronintoadin". Mark a card in a graveyard inGrave.
// "This card is always treated as an "Archfiend" card" isn't about its name.
export function namesNow(card) {
  if (!card) return [];
  if (card.nameAs && card.exists) return [card.nameAs];
  const desc = String(card.desc || '').replace(/This card is (?:also )?always treated as an? "[^"]+" card/gi, '')
    .replace(/name is treated as ("[^"]+") while it is face-up on the field/i, 'name becomes $1 while on the field');
  const others = treatedAs({ ...card, desc });
  const also = OTHER_SPELLINGS[card.name];
  const instead = others.filter((n) => n !== also);
  return instead.length ? instead : [card.name, ...(also ? [also] : [])];
}
const lower = (names) => names.map((n) => String(n).toLowerCase());
export const shareName = (a, b) => { const names = lower(b); return lower(a).some((n) => names.includes(n)); };
// A list (hand, graveyard) without this one card. Copies of a card share its id, so only one copy
// goes: the one at index when that's it, or else the first (Swap Frog discarding another Swap Frog).
export function withoutOne(list, card, index) {
  const out = [...(list || [])];
  if (!card) return out;
  const i = index != null && out[index] && sameCopy(out[index], card) ? index : out.findIndex((c) => c && sameCopy(c, card));
  if (i >= 0) out.splice(i, 1);
  return out;
}
// "Number 101: Silent Honor ARK", "Number C101: ...": 101.
export const numberOf = (card) => { const m = String((card && card.name) || '').match(/^Number C?(\d+)\b/); return m ? Number(m[1]) : null; };
export function matchesFilter(card, filter = {}) {
  if (!card) return false;
  // Fusion Recovery: "a monster ... that was used as material for a Fusion Summon" (card.usedAsMaterial).
  if (filter.usedAsMaterial && card.usedAsMaterial !== filter.usedAsMaterial) return false;
  // Hyper Synchron: the Synchro Monster just Summoned using this card (card.materialsUsed).
  if (filter.madeWith && !((card.materialsUsed || []).some((m) => m && m.name === filter.madeWith))) return false;
  // Evo-Miracle: Special Summoned by the effect of such a card (card.summonedBy).
  if (filter.summonedByNamed && !(card.summonedBy && String(card.summonedBy.name || '').includes(filter.summonedByNamed))) return false;
  const type = card.type || '';
  // A Token is a monster too (those made before 2026-12-29 only have "Token" as their type).
  const monster = /Monster/.test(type) || !!card.isToken || /^Token/.test(type);
  if (filter.kind === 'monster' && !monster) return false;
  if (filter.kind === 'spell' && !/Spell/.test(type)) return false;
  if (filter.kind === 'trap' && !/Trap/.test(type)) return false;
  if (filter.kind === 'spelltrap' && monster) return false;
  // A Spirit (Union, Gemini, Toon) monster: in its card type.
  // With no kind (inside notAnyOf and anyOf: Tornado, Z-ONE), a Spell or Trap of that type or a monster of that kind.
  if (filter.sub && (!filter.kind || filter.kind === 'card') && !(/Monster/.test(card.type || '') ? String(card.type).includes(filter.sub) : card.race === filter.sub)) return false;
  if (filter.sub && filter.kind === 'monster' && !String(card.type || '').includes(filter.sub)) return false;
  if (filter.sub && (filter.kind === 'spell' || filter.kind === 'trap' || filter.kind === 'spelltrap') && card.race !== filter.sub) return false;
  if (filter.except && card.name === filter.except) return false;
  // Worm Opera: "except Reptile-Type "Worm" monsters".
  if (filter.notAnyOf && filter.notAnyOf.some((one) => matchesFilter(card, one))) return false;
  // Necroface: "shuffled into the Main Deck".
  if (filter.mainDeck && /Fusion|Synchro|XYZ|Link/i.test(type)) return false;
  // Guardian Eatos: an Equip Card equipped to this card (withCount: filter.equippedToSelf).
  if (filter.equippedToAny && !filter.equippedToAny.some((h) => sameCopy(card.equippedTo, h))) return false; // Dragon Laser
  if (filter.equippedToId !== undefined && !sameCopy(card.equippedTo, filter.equippedToId)) return false;
  if (filter.noMaterial && (card.xyzMaterials || []).length) return false;
  if (filter.hasMaterial && !(card.xyzMaterials || []).length) return false;
  // Black and White Wave: with a Synchro Monster as material; Turnabout: a Level that isn't its original one.
  if (filter.materialFrame && !(card.xyzMaterials || []).some((x) => x && matchesFilter(x, { kind: 'monster', frame: filter.materialFrame }))) return false;
  if (filter.levelChanged && (card.levelNow == null || Number(card.levelNow) === Number(card.level) || /xyz/i.test(type))) return false;
  // "a card that you can place a Spell Counter on": its text uses that kind, and it isn't full.
  if (filter.aCounter === true && !(card.aCounter && Number(card.counters) > 0)) return false;
  if (filter.aCounter === false && card.aCounter && Number(card.counters) > 0) return false;
  if (filter.holdsCounter && !(holdsCounters(card, filter.holdsCounter) && (Number(card.counters) || 0) < maxCounters(card))) return false;
  if (filter.names && !(card.asUmi && filter.names.includes('Umi')) && !(card.asValley && filter.names.includes('Necrovalley')) && !filter.names.includes(card.name) && !treatedAs(card).some((n) => filter.names.includes(n))) return false;
  // Ancient Fairy Dragon: "with a different name than the destroyed card(s)" (withCount: pick.notNamesOfLast).
  if (filter.notNames && (filter.notNames.includes(card.name) || treatedAs(card).some((n) => filter.notNames.includes(n)))) return false;
  // Dawn of the Herald: "1 of the monsters ... that was Tributed for that Ritual Summon" (withCount: pick.tributedFor).
  if (filter.ids && !hasIt(filter.ids, card)) return false;
  // Heart-eartH Dragon: "Normal or Special Summoned, or were Set, this turn" (withCount: filter.arrived).
  // One Special Summoned earlier in this same effect has no turn yet: the server adds it (Decoy Dragon).
  if (filter.arrivedTurn !== undefined && !(card.summonedTurn === filter.arrivedTurn || card.setTurn === filter.arrivedTurn || (card.exists && !card.set && card.specialSummoned && card.summonedTurn == null))) return false;
  // Reaper of the Cards, De-Spell: a face-up card of that kind, or any Set one (revealed first).
  if (filter.trapOrSet && !card.set && !new RegExp(filter.trapOrSet, 'i').test(type)) return false;
  // Exchange: not a card just taken from the other player.
  if (filter.notExchanged && card.exchanged) return false;
  if (filter.effectMonster && !(monster && isEffectMonster(card))) return false;
  if (filter.numbers && !(numberOf(card) >= filter.numbers[0] && numberOf(card) <= filter.numbers[1])) return false;
  if (filter.battledNow && !(card.battledTurn && (filter.battledNow === true || card.battledTurn === filter.battledNow))) return false;
  if (filter.defense && !card.defensePosition) return false;
  if (filter.notTuner && /Tuner/.test(type)) return false;
  // Miracle Contact, Miracle Synchro Fusion: a Fusion Monster whose materials line names that card or kind.
  if (filter.lists && !String(card.desc || '').split(/\r?\n/)[0].includes(filter.lists)) return false;
  if (filter.cocoonMin && !(Number(card.cocoonTurns) >= filter.cocoonMin)) return false;
  if (filter.markedAs && !card[filter.markedAs]) return false;
  // The cards one copy's effect banished (move step.holds, card.banishedFor): Hushed Psychic Cleric.
  if (filter.bannedBySelf && !(card.banishedFor != null && card.banishedFor === filter.bannedBySelf)) return false;
  // The Forgiving Maiden: destroyed by battle this turn (card.killedBy, top-rules.js).
  if (filter.notIds && hasIt(filter.notIds, card)) return false;
  // Skyscraper 2: destroyed by battle at any time; Captain Tenacious: since a turn (battleLost: { since }).
  if (filter.battleLost && !(card.killedBy && (!filter.battleLost.since || card.killedBy.turn >= filter.battleLost.since))) return false;
  // Destiny Mirage: "destroyed ... this turn", however it was.
  if (filter.destroyedNow && !(card.destroyedTurn && (filter.destroyedNow === true || card.destroyedTurn === true || card.destroyedTurn === filter.destroyedNow))) return false;
  if (filter.killedNow && !(card.killedBy && (filter.killedNow === true || card.killedBy.turn === filter.killedNow))) return false;
  // Supernatural Regeneration; Fairy Guardian: sent to the graveyard this turn (card.left), by the opponent.
  if (filter.bannedNow && !(card.left && card.left.to === 'banished' && card.left.turn === filter.bannedNow)) return false;
  if (filter.notDefenseUp && card.defensePosition && !card.set) return false;
  if (filter.mothered && !card.mothered) return false;
  if (filter.ribboned && !card.ribboned) return false;
  if (filter.seedsNow && !card.seedLoss) return false;
  // Level Down!?: the same name with a lower LV, and the same owner.
  if (filter.lvBelow) { const lv = String(card.name || '').match(/^(.*) LV(\d+)$/), b = filter.lvBelow; if (!lv || lv[1] !== b.base || Number(lv[2]) >= b.lv || (b.user && card.user && card.user !== b.user)) return false; }
  // Dark World Grimoire: discarded this turn for the hand size limit.
  if (filter.limitNow && !(card.limitTurn && card.limitTurn === filter.limitNow)) return false;
  if (filter.leftNow && !(card.left && card.left.to === 'graveyard' && card.left.turn === filter.leftNow)) return false;
  if (filter.leftByFoe && !(card.left && card.left.to === 'graveyard' && card.left.turn === filter.leftByFoe && card.left.by && card.user && card.left.by !== card.user)) return false;
  if (filter.uidsIn && !filter.uidsIn.some((c) => sameCopy(c, card))) return false;
  if (filter.killedBySelf && !(card.killedBy && sameCopy(card.killedBy, filter.killedBySelf) && (filter.killedBySelf.turn == null || card.killedBy.turn === filter.killedBySelf.turn))) return false;
  if (filter.nameHas && !(card.name !== filter.nameHas && String(card.name || '').includes(filter.nameHas))) return false;
  if (filter.attackedTurn && !card.attackedTurn) return false;
  if (filter.spellCounters && !(Number(card.counters) > 0 && /Spell Counter/i.test(card.desc || ''))) return false;
  if (filter.hasCounters && !(Number(card.counters) > 0)) return false;
  if (filter.counterOf && countersOf(card, filter.counterOf) < (filter.countersMin || 1)) return false;
  if (filter.notRace && card.race === filter.notRace) return false;
  if (filter.notRaces && filter.notRaces.includes(card.race)) return false;
  if (filter.notIds && hasIt(filter.notIds, card)) return false;
  // Monster Recovery: "a monster you control that is owned by you" (not one you took control of).
  if (filter.notTaken && card.controlTaken) return false;
  // Equipped to a monster now: an Equip Spell, or a monster or Trap equipped by an effect.
  if (filter.equipCard && !(card.equippedTo && ((/Spell/.test(type) && card.race === 'Equip') || !card.equippedTo.bond))) return false;
  if (filter.heldMonster && !card.equipMonster) return false; // Meklord Emperor Skiel
  if (filter.taken && !card.controlTaken) return false; // Rescue Warrior: "that you own"
  // Oath of Companionship: a Fusion, Synchro or Xyz Monster Special Summoned, and not from anywhere else (card.summonedFrom).
  if (filter.fromExtra && !(card.specialSummoned && /Fusion|Synchro|XYZ/i.test(card.type || '') && (!card.summonedFrom || card.summonedFrom === 'extraDeck'))) return false;
  if (filter.notLevel && (!levelOf(card) || levelOf(card) === filter.notLevel)) return false;
  // Rank-Up-Magic Quick Chaos: 'a "Number C" monster with the same number in its name as that target'.
  if (filter.number !== undefined && numberOf(card) !== filter.number) return false;
  // '"Number" Xyz Monster, except a "Number C" monster'.
  if (filter.exceptNamed && String(card.name || '').includes(filter.exceptNamed)) return false;
  if (filter.nameOrMaterial && !namedOrListed(card, filter.nameOrMaterial)) return false;
  if (filter.specialSummoned && !card.specialSummoned) return false;
  // Vylon Omega: Normal Summoned or Set.
  if (filter.normalSummoned && card.specialSummoned) return false;
  if (filter.tributeSummoned && !card.tributeSummoned) return false;
  if (filter.normalSummonable && (!monster || /Fusion|Synchro|XYZ|Ritual|Link|Token/i.test(type) || /\bCannot be Normal Summoned/i.test(card.desc || ''))) return false;
  // "Cyber Dragons" (Photon Generator Unit) means "Cyber Dragon".
  const plural = filter.named && /s$/.test(filter.named) ? filter.named.slice(0, -1) : null;
  // Harpie Lady 1-3: "(This card's name is always treated as "Harpie Lady".)" (treatedAs).
  if (filter.named && filter.exactName && card.name !== filter.named && card.name !== plural && !treatedAs(card).includes(filter.named)) return false;
  if (filter.named && card.name !== filter.named && card.name !== plural && !inGroup(card, filter.named)) return false;
  // Light and Darkness Dragon: "While face-up on the field, this card is also DARK-Attribute."
  // Elemental Mistress Doriado: the other four as well.
  if (filter.attribute && card.attribute !== filter.attribute && !(card.exists && !card.set && !card.negated && card.name === 'Elemental Mistress Doriado' && ['WIND', 'WATER', 'FIRE', 'EARTH'].includes(filter.attribute)) && !(card.exists && !card.set && !card.negated && new RegExp(`While this card is face-up on the field,? its Attribute is also treated as ${filter.attribute}\\b`, 'i').test(card.desc || '')) && !(card.exists && !card.set && !card.negated && new RegExp(`While face-up on the field, this card is also (?:[A-Z]+, )*(?:and )?${filter.attribute}(?:, [A-Z]+)*(?:,? and [A-Z]+)?-Attribute`, 'i').test(card.desc || ''))) return false;
  if (filter.notAttribute && card.attribute === filter.notAttribute) return false;
  if (filter.anyOf && !filter.anyOf.some((one) => matchesFilter(card, one) && !(one.faceDown && !card.set))) return false;
  if (filter.defensePosition && !(card.defensePosition || card.set)) return false;
  if (filter.attackPosition && (card.defensePosition || card.set)) return false;
  if (filter.race && card.race !== filter.race) return false;
  const level = levelOf(card);
  if (filter.level !== undefined && level !== filter.level) return false;
  if (filter.levels && !filter.levels.includes(level)) return false;
  if (filter.levelMax !== undefined && !(level <= filter.levelMax)) return false;
  if (filter.levelMin !== undefined && !(level >= filter.levelMin)) return false;
  // An Xyz Monster's Rank is in its level field.
  if ((filter.rank !== undefined || filter.rankMax !== undefined || filter.rankMin !== undefined) && !/xyz/i.test(card.frameType || type)) return false;
  if (filter.rank !== undefined && level !== filter.rank) return false;
  if (filter.rankMax !== undefined && !(level <= filter.rankMax)) return false;
  if (filter.rankMin !== undefined && !(level >= filter.rankMin)) return false;
  if (filter.atkMax !== undefined && !(Number(card.atk) <= filter.atkMax)) return false;
  if (filter.atkMin !== undefined && !(Number(card.atk) >= filter.atkMin)) return false;
  if (filter.defMax !== undefined && !(Number(card.def) <= filter.defMax)) return false;
  if (filter.defMin !== undefined && !(Number(card.def) >= filter.defMin)) return false;
  const normalNow = geminiIsNormal(card);
  if (filter.frame) {
    const frame = normalNow ? 'normal' : (card.frameType || '').toLowerCase();
    if (filter.frame === 'tuner' || ['gemini', 'spirit', 'toon', 'union', 'flip'].includes(filter.frame)) {
      if (!new RegExp(filter.frame, 'i').test(type)) return false;
    } else if (filter.frame === 'effect') {
      // Breakthrough Skill: an Xyz, Synchro, Fusion or Ritual Monster with an effect is one too.
      if (!isEffectMonster(card)) return false;
    } else if (!frame.startsWith(filter.frame)) return false;
  }
  // Its ATK was changed by an effect (card.gained, an ATK set by an effect).
  if (filter.atkChanged && !((card.gained && Number(card.gained.atk)) || (card.setStats && card.setStats.atk != null) || (card.originalAtk != null && Number(card.originalAtk) !== Number(card.atk)))) return false;
  // Goes into the Main Deck, not the Extra Deck (Lavalval Dragon, Daigusto Gulldos).
  if (filter.mainDeck && /Fusion|Synchro|XYZ|Link/i.test(type)) return false;
  if (filter.notFrame) {
    const frame = normalNow ? 'normal' : (card.frameType || '').toLowerCase();
    // An Effect Monster: its type says so (Effect, Flip, Tuner with an effect...) or its frame is "effect".
    const is = filter.notFrame === 'effect' ? isEffectMonster(card)
      : filter.notFrame === 'tuner' ? /Tuner/.test(type) : frame.startsWith(filter.notFrame);
    if (is) return false;
  }
  return true;
}

// ---- places: "from your Deck", "in either GY", "your opponent controls" ----
const PLACES = [
  [/\bfrom your hand, Deck,? (?:or|and\/or) (?:GY|Graveyard)\b/i, ['hand', 'deck', 'graveyard'], 'mine'],
  [/\bfrom your hand (?:or|and\/or) Deck\b/i, ['hand', 'deck'], 'mine'],
  [/\bfrom your hand or (?:face-up )?field\b|\bfrom your hand or your side of the field\b/i, ['hand', 'field'], 'mine'],
  // Swap Frog: "from your Deck or face-up field".
  [/\bfrom your Deck or (?:face-up )?field\b/i, ['deck', 'field'], 'mine'],
  [/\bfrom your Deck or (?:GY|Graveyard)\b/i, ['deck', 'graveyard'], 'mine'],
  [/\bfrom your (?:GY|Graveyard) or Deck\b/i, ['graveyard', 'deck'], 'mine'],
  [/\bfrom your hand (?:or|and\/or) (?:GY|Graveyard)\b/i, ['hand', 'graveyard'], 'mine'],
  [/\bon the field or in (?:either player's|either) (?:GY|Graveyard)\b/i, ['field', 'graveyard'], 'either'],
  [/\bfrom your Extra Deck\b/i, ['extraDeck'], 'mine'],
  [/\bfrom your Deck\b/i, ['deck'], 'mine'],
  // Shien's Dojo: "from your Main Deck" is the Deck.
  [/\bfrom your Main Deck\b/i, ['deck'], 'mine'],
  [/\bfrom your hand\b|\bin your hand\b/i, ['hand'], 'mine'],
  // Confiscation and the like, after "look at your opponent's hand": a card the player chooses.
  [/\bfrom (?:your opponent's|their) hand\b|\bin (?:your opponent's|their) hand\b/i, ['hand'], 'theirs'],
  [/\bfrom your (?:side of the )?field\b/i, ['field'], 'mine'],
  [/\bfrom your (?:GY|Graveyard)\b/i, ['graveyard'], 'mine'],
  [/\b(?:from|in) (?:either player's|either|any) (?:GY|Graveyard)\b/i, ['graveyard'], 'either'],
  [/\bin your opponent's (?:GY|Graveyard)\b|\bfrom your opponent's (?:GY|Graveyard)\b/i, ['graveyard'], 'theirs'],
  [/\bin your (?:GY|Graveyard)\b/i, ['graveyard'], 'mine'],
  [/\bof your banished\b/i, ['banished'], 'mine'],
  [/\bthat are banished\b|\bbanished\b(?= ?$)|(?<=^(?:\d|an?|one|two|three|all) )banished\b/i, ['banished'], 'either'],
  [/\byour opponent controls\b|\bon your opponent's (?:side of the )?field\b/i, ['field'], 'theirs'],
  [/\byou control\b|\bon your (?:side of the )?field\b/i, ['field'], 'mine'],
  [/\bon the field\b/i, ['field'], 'either'],
];
function place(text) {
  for (const [re, from, side] of PLACES) {
    const m = text.match(re);
    if (m) return { from, side, rest: text.replace(re, ' ').replace(/\s+/g, ' ').trim(), ...(/face-up field/i.test(m[0]) && from.includes('deck') ? { faceUp: true } : {}) };
  }
  return null;
}
const fieldZones = (filter) => (filter.kind === 'monster' ? ['monsters'] : filter.kind === 'spell' || filter.kind === 'trap' || filter.kind === 'spelltrap' ? ['spelltraps'] : ['monsters', 'spelltraps']);
// The monster this card battled ("that monster" in a battle effect: see BATTLE_SENTENCE): the
// duel screen and the bot give it as self.battled; candidates finds it on the field or in a GY.
export const BATTLED = '⟦battled⟧';
const battledPick = () => ({ battled: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false });
// "that monster you control", "your battling monster" in an effect used during damage calculation
// (Hedge Guard, Shien's Squire, Number C73): your monster in the battle (self.battling).
export const OURS = '⟦ours⟧';
const oursPick = () => ({ battling: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false });
// "Target the attacking monster" (Sakuretsu Armor and the like): the attack in progress (self.attacker).
const attackerPick = () => ({ attacker: true, target: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false });
// "the equipped monster" (Magical Labyrinth, Wonder Wand): the monster this card is equipped to
// (self.card.equippedTo), wherever it is on the field.
const EQUIPPED = /^the (?:equipped monster|monster equipped with this card)$/i;
const equippedPick = () => ({ equipped: true, from: ['monsters'], side: 'either', filter: { kind: 'monster' }, n: 1, all: false, upTo: false });
function pickOf(text, defaults) {
  if (EQUIPPED.test(String(text).trim())) return equippedPick();
  if (String(text).trim() === BATTLED) return battledPick();
  if (String(text).trim() === OURS) return oursPick();
  const p = place(text) || (defaults ? { ...defaults, rest: text } : null);
  if (!p) return null;
  const which = parseWhich(p.rest);
  if (!which) return null;
  const from = p.from.flatMap((z) => (z === 'field' ? fieldZones(which.filter) : [z]));
  return { from, side: p.side, filter: p.faceUp ? { ...which.filter, faceUp: true } : which.filter, n: which.n, all: which.all, upTo: which.upTo };
}

// "this card", "this card from your hand", "this card from your GY": the card being used.
const SELF = /^this (?:face-up )?card(?: from (?:your|the) (hand|GY|Graveyard|hand or GY|hand or Graveyard))?(?: to the (?:GY|Graveyard))?$/i;
const selfPick = (text) => (SELF.test(text.trim()) ? { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false } : null);

// ---- one clause ----
const PRONOUN = /^(?:it|them|both|that opponent's monster|that target|those targets|that monster|that card|the targets?|those monsters|those cards)\b/i;
// The whole object is the pronoun: "destroy that target, and if it was face-up, ..." is not just "destroy that target".
const ONLY_PRONOUN = new RegExp(`${PRONOUN.source.replace(/\\b$/, '')}$`, 'i');
const COUNT = '(\\d|an?|one|two|three)';
// The ATK/DEF change a clause makes, null if it's one but can't be read, undefined if it isn't one.
const STAT_WHO = /^(this card|⟦battled⟧|the equipped monster|it|that target|that monster|that face-up monster|the target|the targeted monster|that opponent's monster)/i;
const STAT_UNTIL = /,?\s*(?:until the (?:end of (?:this|the) turn|End Phase(?: of (?:this|the|that) turn(?: this card is activated)?)?|end of your opponent's (?:next )?turn|end of (?:the|this) Battle Phase)|until your opponent's (?:next )?End Phase|until your next (?:Standby|End) Phase|during (?:this|the) turn(?: this card is activated)?|for the rest of this turn)$/i;
// "until the end of your opponent's (next) turn": through the next turn too (card.gainedNext).
// "until the end of the Battle Phase" (Fairy Box): 'battlePhase', counted only while the Battle
// Phase is on (stats.js).
// "until your next Standby Phase" (Blustering Winds, Gagagatag): 'myStandby', "until your next End
// Phase" (Lumenize): 'myEnd' (card.gainedUntil, stats.js untilLive).
const untilOfStat = (c) => { const m = c.match(STAT_UNTIL); return m ? (/next Standby/i.test(m[0]) ? 'myStandby' : /your next End/i.test(m[0]) ? 'myEnd' : /opponent's/i.test(m[0]) ? 'next' : /Battle Phase/i.test(m[0]) ? 'battlePhase' : 'turn') : null; };
// "it gains ATK equal to its current DEF" (Wild Nature's Release), "this card gains ATK equal to
// that monster's ATK" (Majestic Red Dragon), "this card's ATK/DEF become equal to that monster's
// original ATK/DEF" (Copycat), "it loses ATK equal to half its original ATK": step.equal says where
// the amount comes from. of 'same': the card being changed (applyStep); of 'last': the card chosen
// by the step before (withCount turns it into a number).
//   { do: 'stats', self | pick, atk: 0, def: 0, equal: { of, stat, original, half, sign, set } }
const untilWords = (u) => (u === 'myStandby' ? ' until your next Standby Phase' : u === 'myEnd' ? ' until your next End Phase' : u === 'next' ? " until the end of your opponent's turn" : u === 'attack' ? ' during this damage calculation' : u === 'battlePhase' ? ' until the end of the Battle Phase' : u ? ' until the end of this turn' : '');
function equalStatClause(c, target) {
  // Bazoo the Soul-Eater: "banish up to 3 monsters from your Graveyard; this card gains 300 ATK for
  // each": as many as the step before moved (withCount, lastMoved).
  { const pm = c.replace(STAT_UNTIL, '').trim().match(/^(?:this card|it) gains (\d+) (ATK and DEF|ATK\/DEF|ATK|DEF) for each(?: (?:discarded card|card (?:removed|banished|discarded|sent)|monster (?:banished|removed|discarded)))?$/i);
    if (pm) { const n = Number(pm[1]); return { do: 'stats', self: true, atk: /ATK/.test(pm[2]) ? n : 0, def: /DEF/.test(pm[2]) ? n : 0, until: untilOfStat(c), perMoved: true }; } }
  if (!/equal to/i.test(c) || !/\b(?:ATK|DEF)\b/.test(c)) return undefined;
  // "the original ATK of the sent monster", "the Tributed monster's ATK": the card moved or chosen
  // by the step before, even with nothing targeted.
  const MOVED_MONSTER = '(?:sent|Tributed|banished|discarded|destroyed|revealed|returned) (?:monster|card)';
  c = c.replace(new RegExp(`the (original |current )?(ATK\\/DEF|ATK and DEF|ATK|DEF) of (?:the|that) (${MOVED_MONSTER}|target|monster|selected monster)$`, 'i'), (_, how, st, who) => `the ${who}'s ${how || ''}${st}`)
    .replace(/(half )?the (selected monster)'s/i, "$1that monster's");
  let movedOne = false;
  c = c.replace(new RegExp(`(?:the|that) ${MOVED_MONSTER}'s`, 'i'), () => { movedOne = true; return "that monster's"; }).replace(/ the monster's/i, " that monster's");
  const thisTurn = untilOfStat(c) || (/^(?:until the end of (?:this|the) turn|until the End Phase|this turn),/i.test(c) ? 'turn' : null);
  const body = c.replace(STAT_UNTIL, '').replace(/^(?:until the end of (?:this|the) turn|until the End Phase|this turn),\s*/i, '').trim();
  const m = body.match(/^(this card|it|that target|that monster|that face-up monster)(?:'s)? ?(?:(gains?|loses?) (ATK and DEF|ATK\/DEF|ATK|DEF)|(ATK and DEF|ATK\/DEF|ATK|DEF) (?:becomes?|become)) equal to (half )?(its|that target's|that monster's|that face-up monster's|that opponent's monster's|the target's) (current |original )?(ATK\/DEF|ATK and DEF|ATK|DEF)$/i);
  if (!m) return undefined;
  const subjectIsTarget = /^(?:that target|that monster|that face-up monster)$/i.test(m[1]) || (/^it$/i.test(m[1]) && target && target.from.every((z) => z === 'monsters'));
  const subject = subjectIsTarget ? (target && target.from.every((z) => z === 'monsters') ? { pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } } } : null) : { self: true };
  if (!subject) return null;
  // "its" is the card being changed; another monster's is the one chosen before.
  const of = /^its$/i.test(m[6]) ? 'same' : subjectIsTarget ? 'same' : 'last';
  if (of === 'last' && !target && !movedOne) return null;
  const from0 = movedOne ? 'last' : of;
  const which = (m[3] || m[4]).toUpperCase();
  const src = m[8].toUpperCase();
  const both = /\//.test(which) || /AND/.test(which);
  if (both && !(/\//.test(src) || /AND/.test(src))) return null;
  const set = !!m[4];
  const sign = /^lose/i.test(m[2] || '') ? -1 : 1;
  return { do: 'stats', ...subject, atk: 0, def: 0, until: thisTurn, ...(movedOne ? { paid: true } : {}),
    equal: { of: from0, stats: both ? ['atk', 'def'] : [which.toLowerCase()], from: both ? ['atk', 'def'] : [src.toLowerCase()], original: /original/i.test(m[7] || ''), half: !!m[5], sign, set } };
}
// The amounts of a stats step with step.equal, from card (the card the amount comes from).
export function equalAmounts(step, card) {
  const e = step.equal; if (!e || !card) return null;
  const base = (k) => Math.max(0, Number(e.original ? (k === 'atk' ? card.originalAtk ?? card.atk : card.originalDef ?? card.def) : card[k]) || 0);
  const out = {};
  e.stats.forEach((k, i) => { let v = base(e.from[i]); if (e.half) v = Math.floor(v / 2); out[k] = v * e.sign; });
  return out;
}
function resolveEqual(step, card, here) {
  const amounts = equalAmounts(step, card);
  if (!amounts) return step;
  const { equal: _, ...rest } = step;
  if (step.equal.set) return { ...rest, set: amounts, atk: undefined, def: undefined };
  return { ...rest, atk: amounts.atk || 0, def: amounts.def || 0 };
}
const DC_ONLY = /,?\s*during (?:that |this )?damage calculation(?: only)?$/i;
// A stats clause that lasts one damage calculation (the duration already taken off).
function battleStatClause(c, target) {
  // Number 62: Galaxy-Eyes Prime Photon Dragon: "this card gains ATK equal to the combined Ranks of
  // all Xyz Monsters currently on the field x 200" (withCount counts them).
  const rk = c.match(/^this card gains ATK equal to the combined Ranks of all Xyz Monsters (?:currently )?on the field x (\d+)$/i);
  if (rk) return { do: 'stats', self: true, atk: 0, def: 0, rankSum: Number(rk[1]) };
  const own = oursStatClause(c);
  if (own !== undefined) return own;
  const eq = equalStatClause(c, target);
  if (eq !== undefined) return eq;
  return statClause(c, target);
}
// Your monster in the battle (OURS): "⟦ours⟧ gains 500 ATK", "the ATK of ⟦ours⟧ becomes double its
// original ATK" (Bujingi Crane), "halve the ATK of ⟦ours⟧" (Hedge Guard), "⟦ours⟧ gains ATK equal to
// ⟦battled⟧'s ATK" (Number C73: equal.of 'battled', withCount).
function oursStatClause(c) {
  if (!c.includes(OURS)) return undefined;
  const thisTurn = untilOfStat(c);
  const body = c.replace(STAT_UNTIL, '').trim();
  const pick = { ...oursPick(), filter: { kind: 'monster', faceUp: true } };
  let m;
  if ((m = body.match(/^⟦ours⟧ (gains?|loses?) (\d+) (ATK and DEF|ATK|DEF)$/i))) {
    const n = Number(m[2]) * (/^lose/i.test(m[1]) ? -1 : 1);
    return { do: 'stats', pick, atk: /ATK/.test(m[3]) ? n : 0, def: /DEF/.test(m[3]) ? n : 0, until: thisTurn };
  }
  if ((m = body.match(/^the (ATK|DEF) of ⟦ours⟧ becomes (double|half) its original \1$/i))) return { do: 'stats', pick, set: { [m[1].toLowerCase()]: `${m[2].toLowerCase()}Original` }, until: thisTurn };
  if ((m = body.match(/^halve the (ATK|DEF) of ⟦ours⟧$/i))) return { do: 'stats', pick, set: { [m[1].toLowerCase()]: 'half' }, until: thisTurn };
  // Half Counter: "⟦ours⟧ gains ATK equal to half the original ATK of ⟦battled⟧".
  if ((m = body.match(/^⟦ours⟧ gains (ATK|DEF) equal to (half (?:of )?)?(?:the (original )?(ATK|DEF) of ⟦battled⟧|⟦battled⟧'s (original )?(ATK|DEF))$/i))) {
    const k = m[1].toLowerCase(), from = (m[4] || m[6]).toLowerCase();
    return { do: 'stats', pick, atk: 0, def: 0, until: thisTurn, equal: { of: 'battled', stats: [k], from: [from], original: !!(m[3] || m[5]), half: !!m[2], sign: 1, set: false } };
  }
  return null;
}
// Amounts that are worked out when the effect resolves:
//   step.per       "gains 200 ATK for each card in your hand" (a count: withCount multiplies)
//   step.perOwn    "for each Xyz Material attached to it", "x its Level" of each monster changed (applyStep)
//   step.levelOfLast  "equal to that monster's Level x 200" (the card chosen before; withCount)
function statClause(c, target) {
  { const until = (c.match(STAT_UNTIL) || [''])[0];
    const lead = (c.match(/^(?:until the end of (?:this|the) turn|until the End Phase|this turn),\s*/i) || [''])[0];
    const body = c.slice(lead.length, c.length - until.length);
    const fe = body.match(/^(.+? (?:gains?|loses?) \d+ (?:ATK and DEF|ATK\/DEF|ATK|DEF)) for (?:each|every) (.+)$/i);
    if (fe && !/^this card\b.*\bfor each$/i.test(body)) {
      const inner = statClause(`${lead}${fe[1]}${until}`, target);
      if (!inner || inner.set || inner.perMoved) return inner === undefined ? undefined : null;
      if (inner.pick && /^(?:Xyz )?Materials? attached to it$/i.test(fe[2])) return { ...inner, perOwn: 'materials' };
      const per = parseCount(fe[2].replace(/\b(you|your opponent) currently (controls?)\b/i, '$1 $2').replace(/ currently (on|in) /i, ' $1 ').replace(/ currently$/i, ''));
      if (!per || per.moved) return per ? { ...inner, perMoved: true } : null;
      return { ...inner, per };
    }
    const lv = body.match(/^(.+?) (gains?|loses?) (ATK and DEF|ATK\/DEF|ATK|DEF) equal to (its|that target's|that monster's|that card's|the target's|the (?:sent|Tributed|banished|discarded) monster's) (?:Level|Rank) (?:x|×) (\d+)$/i)
      || (() => { const x = body.match(/^(.+?) (gains?|loses?) (\d+) (ATK and DEF|ATK\/DEF|ATK|DEF) (?:x|×) (its|the Level of that monster|that monster's)(?: own)?(?: Level| Rank)?$/i); return x ? [x[0], x[1], x[2], x[4], /that monster/i.test(x[5]) ? "that monster's" : x[5], x[3]] : null; })();
    if (lv) {
      const inner = statClause(`${lead}${lv[1]} ${lv[2]} ${lv[5]} ${lv[3]}${until}`, target);
      if (!inner || inner.set) return null;
      return /^its$/i.test(lv[4]) && inner.pick ? { ...inner, perOwn: 'level' } : /^its$/i.test(lv[4]) && !target ? { ...inner, per: { self: 'level', text: 'its Levels' } } : { ...inner, levelOfLast: true, ...(/sent|Tributed|banished|discarded/i.test(lv[4]) ? { paid: true } : {}) };
    } }
  // "make its ATK become double its original ATK" (Speed Warrior).
  c = c.replace(/^make (its|that target's|this card's) (ATK|DEF) become /i, '$1 $2 becomes ');
  // "increase its ATK by 500", "reduce the DEF of that target by 300": gains and loses.
  c = c.replace(/^(increase|decrease|reduce) (its|that target's|that monster's|this card's) (ATK and DEF|ATK\/DEF|ATK|DEF) by (\d+)(?: points)?/i, (_, v, w, st, n) => `${/^its$/i.test(w) ? 'it' : w.replace(/'s$/, '')} ${/^inc/i.test(v) ? 'gains' : 'loses'} ${n} ${st}`)
    .replace(/^(increase|decrease|reduce) the (ATK and DEF|ATK\/DEF|ATK|DEF) of (it|that target|that monster|this card|the target) by (\d+)(?: points)?/i, (_, v, st, w, n) => `${w} ${/^inc/i.test(v) ? 'gains' : 'loses'} ${n} ${st}`)
    .replace(/^(increase|decrease|reduce) the (ATK and DEF|ATK\/DEF|ATK|DEF) of (all (?:face-up )?.*?monsters?.*?) by (\d+)(?: points)?/i, (_, v, st, w, n) => `${w} ${/^inc/i.test(v) ? 'gain' : 'lose'} ${n} ${st}`);
  if (!/\b(?:ATK|DEF)\b/.test(c) || /\bfor (?:each|every)\b|equal to|damage|battle|original ATK and DEF|\bx\b/i.test(c.replace(/⟦battled⟧/g, 'it').replace(STAT_UNTIL, ''))) return undefined;
  const thisTurn = untilOfStat(c) || (/^(?:until the end of (?:this|the) turn|until the End Phase|this turn),/i.test(c) ? 'turn' : null);
  const body = c.replace(STAT_UNTIL, '').replace(/^(?:until the end of (?:this|the) turn|until the End Phase|this turn),\s*/i, '').replace(/\b(?:currently|now)\s+(?=control|on the field)/gi, '');
  const stats = (w) => ({ atk: /ATK/i.test(w), def: /DEF/i.test(w) });
  const who = (w) => {
    if (/^this card/i.test(w)) return { self: true };
    // Number 96: Dark Mist: the monster in the battle (⟦battled⟧).
    if (String(w).trim() === BATTLED) return { pick: { ...battledPick(), filter: { kind: 'monster', faceUp: true } } };
    if (/^the equipped monster/i.test(w)) return { pick: { ...equippedPick(), filter: { kind: 'monster', faceUp: true } } };
    if (target && target.from.every((z) => z === 'monsters')) return { pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } } };
    // "it" with nothing targeted: the monster using the effect.
    if (/^it$/i.test(w)) return { self: true };
    return null;
  };
  let m;
  // "this card gains 500 ATK", "it loses 1000 ATK and DEF", "that target gains 300 ATK/DEF"
  if ((m = body.match(new RegExp(`${STAT_WHO.source}\\s+(gains?|loses?)\\s+(\\d+)\\s+(ATK and DEF|ATK\\/DEF|ATK|DEF)$`, 'i')))) {
    const w = who(m[1]); if (!w) return null;
    const n = Number(m[3]) * (/^lose/i.test(m[2]) ? -1 : 1); const st = stats(m[4]);
    return { do: 'stats', ...w, atk: st.atk ? n : 0, def: st.def ? n : 0, until: thisTurn };
  }
  // Limiter Removal: "Double the ATK of all Machine monsters you (currently) control, until the end
  // of this turn".
  if ((m = body.match(/^double the (ATK and DEF|ATK|DEF) of all ((?:face-up )?(?:[\w-]+ )?monsters (?:your opponent controls|you (?:currently )?control|on the field))(,? until the end of (?:this|the) turn)?$/i))) {
    const pick = pickOf(`all ${m[2].replace(/ currently /, ' ')}`, { from: ['field'] });
    if (!pick || !pick.all || !pick.from.every((z) => z === 'monsters')) return null;
    const st = stats(m[1]);
    return { do: 'stats', pick: { ...pick, filter: { ...pick.filter, faceUp: true } }, set: { ...(st.atk ? { atk: 'double' } : {}), ...(st.def ? { def: 'double' } : {}) }, until: !!m[3] };
  }
  // Elemental HERO Great Tornado: "Halve the ATK and DEF of all face-up monsters your opponent controls".
  if ((m = body.match(/^halve the (ATK and DEF|ATK|DEF) of all ((?:face-up )?monsters (?:your opponent controls|you control|on the field))$/i))) {
    const pick = pickOf(`all ${m[2]}`, { from: ['field'] });
    if (!pick || !pick.all || !pick.from.every((z) => z === 'monsters')) return null;
    const st = stats(m[1]);
    return { do: 'stats', pick: { ...pick, filter: { ...pick.filter, faceUp: true } }, set: { ...(st.atk ? { atk: 'half' } : {}), ...(st.def ? { def: 'half' } : {}) }, ...(thisTurn ? { until: thisTurn } : {}) };
  }
  // "all face-up monsters your opponent controls lose 500 ATK", "monsters you control gain 300 ATK"
  if ((m = body.match(/^(?:all )?((?:(?:other )?(?:face-up )?[^,;.]*?)monsters?(?: your opponent controls| you control| on the field| on your side of the field)?(?:, except (?:"[^"]+"|this card))?)\s+(gain|lose)\s+(\d+)\s+(ATK and DEF|ATK\/DEF|ATK|DEF)$/i)) && !/^(?:that|this|the|each|those|a|an|1)\b/i.test(m[1])) {
    const notSelf = /^other /i.test(m[1]) || /, except this card$/i.test(m[1]);
    const ex = m[1].match(/, except "([^"]+)"$/i);
    let who = m[1].replace(/^other /i, '').replace(/, except .+$/i, '').replace(/ on your side of the field$/i, ' you control');
    if (!/(?:controls?|on the field)$/i.test(who)) who += ' on the field';
    let pick = pickOf(`all ${who}`, { from: ['field'] });
    if (pick && notSelf) pick = { ...pick, notSelf: true };
    if (pick && ex) pick = { ...pick, filter: { ...pick.filter, except: ex[1] } };
    if (!pick || !pick.all || !pick.from.every((z) => z === 'monsters')) return null;
    const n = Number(m[3]) * (/^lose/i.test(m[2]) ? -1 : 1); const st = stats(m[4]);
    return { do: 'stats', pick: { ...pick, filter: { ...pick.filter, faceUp: true } }, atk: st.atk ? n : 0, def: st.def ? n : 0, until: thisTurn };
  }
  // "The ATK of all monsters your opponent controls become(s) 0" (Ghost of a Grudge, Zero Force).
  if ((m = body.match(/^the (original )?(ATK and DEF|ATK|DEF) of all ((?:face-up )?[^,;.]*?monsters (?:your opponent controls|you control|on the field)) (?:becomes?|become) (\d+)$/i))) {
    const pick = pickOf(`all ${m[3]}`, { from: ['field'] });
    if (!pick || !pick.all || !pick.from.every((z) => z === 'monsters')) return null;
    const st = stats(m[2]);
    return { do: 'stats', pick: { ...pick, filter: { ...pick.filter, faceUp: true } }, set: { ...(st.atk ? { atk: Number(m[4]) } : {}), ...(st.def ? { def: Number(m[4]) } : {}) }, until: thisTurn };
  }
  // "its ATK becomes 0", "that target's ATK and DEF become 0", "its ATK becomes half its original ATK"
  if ((m = body.match(/^(?:(its|that target's|that monster's|this card's|the target's)|the (?:ATK|DEF)(?: and DEF)? of (that target|that monster|it|this card)) (ATK and DEF|ATK\/DEF|ATK|DEF)?\s*(?:each )?(?:becomes?|become) (\d+|(?:half|double) (?:its|their) (?:original|current) (?:ATK and DEF|ATK\/DEF|ATK|DEF))$/i))) {
    const owner = m[1] || m[2];
    const w = who(/^this card/i.test(owner) ? 'this card' : 'it'); if (!w) return null;
    const which = m[3] || (/the (ATK|DEF)(?: and DEF)? of/i.exec(body) || [])[0] || 'ATK';
    const value = /^half/i.test(m[4]) ? (/original/i.test(m[4]) ? 'halfOriginal' : 'half') : /^double/i.test(m[4]) ? (/original/i.test(m[4]) ? 'doubleOriginal' : 'double') : Number(m[4]);
    const st = stats(which);
    return { do: 'stats', ...w, set: { ...(st.atk ? { atk: value } : {}), ...(st.def ? { def: value } : {}) }, until: thisTurn };
  }
  // Elemental HERO Gaia: "its ATK is halved and this card gains the same amount of ATK".
  if ((m = body.match(/^(its|that target's|⟦battled⟧'s) ATK is halved,? and this card gains (?:the same amount of ATK|ATK equal to the (?:amount|ATK) lost)$/i))) {
    const w = who(/⟦battled⟧/.test(m[1]) ? BATTLED : 'it'); if (!w || !w.pick) return null;
    return { do: 'stats', ...w, set: { atk: 'half' }, until: thisTurn, selfGainsLost: true };
  }
  // Karate Man: "double the original ATK of this card"; "double its ATK".
  if ((m = body.match(/^double (?:(its|that target's|that monster's|this card's) (original )?(ATK|DEF)|the (original )?(ATK|DEF) of (this card|it|that target))$/i))) {
    const owner = m[1] || m[6];
    const w = who(/^this card/i.test(owner) ? 'this card' : 'it'); if (!w) return null;
    const original = !!(m[2] || m[4]);
    return { do: 'stats', ...w, set: { [(m[3] || m[5]).toLowerCase()]: original ? 'doubleOriginal' : 'double' }, until: thisTurn };
  }
  // "halve its ATK", "its ATK is halved"
  if ((m = body.match(/^(?:halve (its|that target's|this card's) (ATK|DEF)|(its|that target's|this card's) (ATK|DEF) is halved)$/i))) {
    const owner = m[1] || m[3];
    const w = who(/^this card/i.test(owner) ? 'this card' : 'it'); if (!w) return null;
    return { do: 'stats', ...w, set: { [(m[2] || m[4]).toLowerCase()]: 'half' }, until: thisTurn };
  }
  return undefined;
}

function clause(raw, target) {
  let c = raw.replace(/^(?:you can|then|and|also)\s+/i, '').replace(/[.,]$/, '').trim();
  // Armed Dragon LV5 and LV7, Throwstone Unit: "destroy all monsters your opponent controls with ATK less
  // than or equal to that sent monster's ATK" (pick.capLast: { stat, of }, the card paid before; withCount),
  // "... the ATK of this card" (pick.capSelf).
  { const cap = c.match(/^(.+?),? (?:with (?:an? )?|whose )(ATK|DEF)(?: is)? (?:less than or equal to|equal to or less than|lower than or equal to) (?:(?:that|the) (?:sent|Tributed|discarded|banished) (?:monster|card)'s (ATK|DEF)|the (ATK|DEF) (?:of|that) the (?:sent|Tributed|discarded|banished) (?:monster|card)(?: had on the field)?|(this card's (?:ATK|DEF)|the (?:ATK|DEF) of this card))(| to the .+)$/i);
    if (cap) {
      const st = clause(`${cap[1]}${cap[6]}`, target);
      if (!st || Array.isArray(st) || !st.pick || st.pick.self) return null;
      const stat = cap[2].toLowerCase();
      st.pick = { ...st.pick, filter: { ...st.pick.filter, faceUp: true } };
      return cap[5] ? { ...st, pick: { ...st.pick, capSelf: { stat, of: /DEF/.test(cap[5]) ? 'def' : 'atk' } } } : { ...st, pick: { ...st.pick, paid: true, capLast: { stat, of: (cap[3] || cap[4]).toLowerCase() } } };
    } }
  // Black Whirlwind: "add 1 "Blackwing" monster from your Deck to your hand with less ATK than that
  // monster" (the one just Summoned; pick.atkBelowBattled, worked out by withCount).
  { const lt = c.match(/^(add .+? from your Deck to your hand) with less ATK than ⟦battled⟧$/i);
    if (lt) { const st = clause(lt[1], target); return st && !Array.isArray(st) && st.pick ? { ...st, pick: { ...st.pick, atkBelowBattled: true } } : null; } }
  // Rescue Rabbit: "Special Summon 2 Level 4 or lower Normal Monsters with the same name from your
  // Deck" (pick.sameName: the cards chosen all share a name).
  { const sn = c.match(/^((?:special summon|add|send) \d+ .+?) with the same name( from .+)$/i);
    if (sn) { const st = clause(sn[1] + sn[2], target); return st && !Array.isArray(st) && st.pick && st.pick.n > 1 ? { ...st, pick: { ...st.pick, sameName: true } } : null; } }
  // Viser Des: "...; during your third Standby Phase after this effect's activation, destroy that monster".
  { const lz = c.match(new RegExp(`^${LATER_WHEN}, (.+)$`, 'i'));
    if (lz) {
      const more = laterSteps([lz[0], lz[1], lz[2], lz[3]]);
      // "Target 1 monster ...; during your third Standby Phase ..., destroy that monster": the target is chosen now.
      if (more && target && !more.some((st) => st.self)) return [{ do: 'choose', pick: { ...target, target: true } }, ...more];
      if (more) return more.length === 1 ? more[0] : more;
    } }
  // Different Dimension Capsule: "banish 1 card from your Deck face-down" (step.faceDown).
  { const fd = c.match(/^banish (\d|an?|one) cards? from your Deck,? face-down$/i);
    if (fd) return { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { kind: 'card' }, n: NUMBERS[fd[1].toLowerCase()] || Number(fd[1]) || 1, all: false, upTo: false }, to: 'banished', faceDown: true }; }
  // Swap Frog: "you can Normal Summon 1 "Frog" monster during your Main Phase this turn, except
  // "Swap Frog", in addition to your Normal Summon/Set" (duel.bonusNormal, special-flips.js).
  const bonus = c.match(/^Normal Summon 1 "([^"]+)" monster(?: during your Main Phase)?(?: this turn)?(?:, except "([^"]+)")?,? in addition to your Normal Summon\/Set(?: this turn)?$/i);
  if (bonus) return { do: 'bonusNormal', name: bonus[1], ...(bonus[2] ? { except: bonus[2] } : {}) };
  // "Destroy Spells/Traps on the field, up to the number of "HERO" monsters you control" (Elemental
  // HERO Stratos): up to as many as you have of those when the effect resolves (pick.countOf,
  // worked out by withCount).
  // R - Righteous Justice: "Destroy Spell/Trap Cards equal to the number of "Elemental HERO" cards
  // you control": as many as that, on the field.
  let cm = c.match(/^(destroy|banish|return|send) (?:any number of )?(.+?),? (?:up to|equal to) the number of (.+?) you control((?:,? except this card)?)(.*)$/i);
  if (cm && !/^(?:it|them|those)/i.test(cm[2])) {
    const w = parseWhich(`1 ${cm[3].replace(/\bmonsters\b/, 'monster').replace(/\bCards\b/, 'Card').replace(/\bcards\b/, 'card')}`);
    const where = /\b(?:on the field|you control|your opponent controls|in |from )/i.test(cm[2]) ? '' : ' on the field';
    const step = w && clause(`${cm[1]} up to 5 ${cm[2].replace(/^Spells\/Traps\b/i, 'Spell/Trap Cards')}${where}${cm[4]}${cm[5]}`, target);
    if (step && !Array.isArray(step) && step.pick && step.pick.upTo) return { ...step, pick: { ...step.pick, ...(/\bequal to the number of\b/i.test(c) ? { upTo: false } : {}), countOf: { filter: w.filter, text: cm[3] } } };
  }
  // Mask Change: "if it left the field by this effect, Special Summon 1 "Masked HERO" monster from
  // your Extra Deck with the same Attribute that the sent monster had": only if the card went
  // (ifDone), and only that Attribute (pick.attributeOfLast, worked out by withCount).
  const same = c.match(/^if it left the field by this effect, (special summon 1 .+? from your extra deck) with the same attribute (?:that|as) the sent monster(?: had when it was on the field)?$/i);
  if (same) {
    const step = clause(same[1], target);
    return step && !Array.isArray(step) && step.pick ? { ...step, ifDone: true, pick: { ...step.pick, attributeOfLast: true } } : null;
  }
  // Machine Duplication: "Special Summon up to 2 monsters from your Deck with the same name as that
  // face-up monster": only that name (pick.nameOfLast, the card targeted before).
  const sameNm = c.match(/^(special summon (?:up to )?\d monsters? from your (?:deck|hand|graveyard|gy)(?:(?:,| or) (?:deck|hand|graveyard|gy))*) with the same name as (?:that face-up monster|that target|that monster|the target)$/i);
  if (sameNm) {
    const step = clause(sameNm[1], target);
    if (!step || Array.isArray(step) || !step.pick) return null;
    const summon = { ...step, pick: { ...step.pick, nameOfLast: true } };
    return target ? [{ do: 'choose', pick: { ...target, target: true } }, summon] : summon;
  }
  // Hero Blast: "then if your opponent controls any monsters with ATK less than or equal to that
  // target's ATK, destroy 1 of them": 1 of theirs with ATK up to the card chosen before
  // (pick.atkOfLast, worked out by withCount); with none, nothing happens.
  const upTo = c.match(/^if your opponent controls any (face-up )?monsters? with ATK less than or equal to (?:that target's|its|that monster's|that card's) ATK, (destroy|banish|return) 1 of them(?: to the hand)?$/i);
  if (upTo) {
    const step = clause(`${upTo[2]} 1 ${upTo[1] || ''}monster your opponent controls${/return/i.test(upTo[2]) ? ' to the hand' : ''}`, target);
    return step && !Array.isArray(step) && step.pick ? { ...step, pick: { ...step.pick, atkOfLast: true } } : null;
  }
  // ", except this card": the step can't pick the card being used.
  const notSelf = /,?\s+except this card,?(?=\s|$)/i;
  if (notSelf.test(c)) {
    const step = clause(c.replace(notSelf, ' ').replace(/\s+/g, ' ').trim(), target);
    if (step && !Array.isArray(step) && step.pick && !step.pick.self) return { ...step, pick: { ...step.pick, notSelf: true } };
    return null;
  }
  // ', except "Spellbook of Secrets"': the step can't pick a card of that name. In the middle
  // ('1 "Batteryman" monster, except "Batteryman Charger", from your hand or Deck') it's moved to the end.
  const middle = c.match(/,\s+except\s+("[^"]+"),\s+(?=(?:from|in|on)\b)/);
  if (middle) c = `${c.slice(0, middle.index)} ${c.slice(middle.index + middle[0].length)}, except ${middle[1]}`;
  const except = c.match(/,?\s+except\s+"([^"]+)"$/);
  if (except) {
    c = c.slice(0, except.index).trim();
    const step = clause(c, target);
    // A cost and a Summon (Grapha, Fallen Angel of Roses): the exception is the cost's.
    if (Array.isArray(step)) {
      const i = step.findIndex((st) => st && st.pick && !st.pick.self);
      return i >= 0 ? step.map((st, j) => (j === i ? { ...st, pick: { ...st.pick, filter: { ...st.pick.filter, except: except[1] } } } : st)) : null;
    }
    if (step && step.pick && !step.pick.self) step.pick = { ...step.pick, filter: { ...step.pick.filter, except: except[1] } };
    return step && step.pick && !step.pick.self ? step : null;
  }
  return plainClause(c, target);
}
// The value a "declare" step chose, filled in when the effect resolves (withCount).
// The Types and Attributes a player can declare (DNA Surgery: any of them, step.any).
export const ALL_TYPES = ['Aqua', 'Beast', 'Beast-Warrior', 'Dinosaur', 'Dragon', 'Fairy', 'Fiend', 'Fish', 'Insect', 'Machine', 'Plant', 'Psychic', 'Pyro', 'Reptile', 'Rock', 'Sea Serpent', 'Spellcaster', 'Thunder', 'Warrior', 'Winged Beast', 'Zombie'];
export const ALL_ATTRIBUTES = ['DARK', 'EARTH', 'FIRE', 'LIGHT', 'WATER', 'WIND'];
export const DECLARED = '⟦declared⟧';
function plainClause(c, target) {
  if (/^you take no battle damage from (?:that|this) battle$/i.test(c)) return { do: 'battleMod', mod: 'noDamage' };
  if (/^you return this card to your hand$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'hand' };
  if (/^(?:monsters you control|⟦ours⟧|this card) cannot be destroyed by (?:this|that) battle$/i.test(c)) return { do: 'battleMod', mod: 'safe' };
  if (/^your opponent takes any battle damage you would have taken from (?:that|this) battle$/i.test(c)) return { do: 'battleMod', mod: 'reflect' };
  let m;
  // Red-Eyes Zombie Dragon: "Special Summon that Zombie monster" (the monster it destroyed by battle,
  // from its graveyard to your field).
  if ((m = c.match(/^Special Summon ⟦battled⟧(?: to your (?:side of the )?field)?(?: in (Attack|Defense|face-up Defense) Position)?$/i))) {
    return { do: 'move', pick: battledPick(), to: 'field', position: m[1] ? (/Attack/i.test(m[1]) ? 'attack' : 'defense') : null, control: false };
  }
  // Declaring a card name, carried out by the server (src/special-effects.js declareName): Gishki
  // Diviner, Archfiend's Oath, Alsei (the top card of your Deck), Mind Crush (your opponent's hand).
  if ((m = c.match(/^declare 1 card name for the top of your Deck, or else (send it to the GY|leave it on top)$/i))) return { do: 'declareName', where: 'top', otherwise: /send/i.test(m[1]) ? 'graveyard' : 'top' };
  if (/^declare 1 card name for your opponent's hand$/i.test(c)) return { do: 'declareName', where: 'theirHand' };
  // Tribe-Infecting Virus: "declare 1 Type of monster"; "declare 1 Attribute". The player picks one
  // (from the face-up monsters on the field), and later steps' "the declared Type" use it (withCount).
  if (/^declare (?:1|one|a) (?:Type of monster|Monster Type|Type)$/i.test(c)) return { do: 'declare', what: 'race' };
  if (/^declare (?:1|one|an) Attribute$/i.test(c)) return { do: 'declare', what: 'attribute' };
  if ((m = c.match(/^(destroy|banish) all face-up monsters (?:of|with) the declared (Type|Monster Type|Attribute)( on the field| your opponent controls| you control)?$/i))) {
    const stand = /Attribute/i.test(m[2]) ? 'LIGHT' : 'Zombie';
    const step = plainClause(`${m[1]} all face-up ${stand} monsters${m[3] || ' on the field'}`, target);
    if (!step || Array.isArray(step) || !step.pick) return null;
    const key = /Attribute/i.test(m[2]) ? 'attribute' : 'race';
    return { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, [key]: DECLARED } } };
  }
  // In answer to an attack (Krebons, Kid Guard): the attack stops; the Battle Phase ends.
  if (/^negate (?:the|that) attack$/i.test(c)) return { do: 'negateAttack' };
  if (/^end the Battle Phase$/i.test(c)) return { do: 'endBattle' };
  // Don Zaloog, Dark Scorpion - Cliff: "send the top 2 cards of their Deck to the GY". The server
  // mills the opponent's stored Deck (board.returning: [{ mill: n }], duelDecks.js settleReturns).
  if ((m = c.match(/^(?:send|mill) the top (\d+|two|three|four|five|card) (?:cards? )?of (?:their|your opponent's) Deck to the (?:GY|Graveyard)$/i))
    || (m = c.match(/^send (\d+|one|two|three) cards? from the top of (?:their|your opponent's) Deck to the (?:GY|Graveyard)$/i))) {
    if (/^one$/i.test(m[1])) m[1] = 'card';
    return { do: 'millTheirs', n: m[1].toLowerCase() === 'card' ? 1 : NUMBERS[m[1].toLowerCase()] || Number(m[1]) };
  }
  // Phantom Fortress Enterblathnir: "Banish the top card of your opponent's Deck, face-up".
  if ((m = c.match(/^banish the top (\d+|two|three|four|five|card) (?:cards? )?of (?:their|your opponent's) Deck(?:, face-up)?$/i))) {
    return { do: 'millTheirs', n: m[1].toLowerCase() === 'card' ? 1 : NUMBERS[m[1].toLowerCase()] || Number(m[1]), to: 'banished' };
  }
  // "your opponent draws 1 card" (Destiny HERO - Defender, The Bistro Butcher), "each player draws
  // 1 card" (Morphing Jar's cousins): the server draws from the opponent's stored Deck
  // (special-effects.js drawTheirs).
  if ((m = c.match(new RegExp(`^(?:your opponent|they|(each player|both players)) draws? ${COUNT} cards?$`, 'i')))) {
    const n = NUMBERS[m[2].toLowerCase()];
    return m[1] ? [{ do: 'draw', n }, { do: 'drawTheirs', n }] : { do: 'drawTheirs', n };
  }
  // "... for each card in your hand": the amount is counted when the effect is used.
  if (!/\b(?:gains?|loses?) \d+ (?:ATK|DEF)/i.test(c) && (m = c.match(/^(.+?) for (?:each|every) (.+)$/i))) {
    const per = parseCount(m[2]);
    const step = per && plainClause(m[1], target);
    // Shield Worm, Malice Ascendant: a mill of the opponent's Deck, counted too.
    // Cloudian: "place 1 Fog Counter on it for each "Cloudian" monster on the field" (on itself only).
    if (!step || Array.isArray(step) || !(step.do === 'draw' || step.do === 'millTheirs' || (step.do === 'counter' && !step.pick) || (step.do === 'lp' && typeof step.amount === 'number'))) return null;
    return { ...step, per };
  }
  // "inflict damage to your opponent equal to the destroyed monster's ATK" in a battle effect.
  // Kuribon: "your opponent gains LP equal to the attacking monster's ATK".
  if ((m = c.match(/^your opponent gains (?:LP|Life Points) equal to ⟦battled⟧'s (original )?(ATK|DEF)$/i))) {
    return [{ do: 'choose', pick: battledPick() }, { do: 'lp', who: 'opponent', amount: 0, equalTo: m[2].toLowerCase(), original: !!m[1], sign: 1 }];
  }
  // Turbo Rocket: "equal to half of ⟦battled⟧'s ATK".
  if ((m = c.match(/^(inflict damage to your opponent|(?:you )?gain (?:LP|Life Points)) equal to (half (?:of )?)?⟦battled⟧'s (original )?(ATK|DEF)(?: in the (?:GY|Graveyard)| on the field)?$/i))) {
    return [{ do: 'choose', pick: battledPick() }, { do: 'lp', who: /opponent/i.test(m[1]) ? 'opponent' : 'me', amount: 0, equalTo: m[4].toLowerCase(), original: !!m[3], sign: /gain/i.test(m[1]) ? 1 : -1, ...(m[2] ? { half: true } : {}) }];
  }
  // "inflict damage to your opponent equal to its ATK", "gain LP equal to that target's original ATK"
  // "inflict damage to your opponent equal to its ATK", "gain LP equal to that target's original
  // ATK", "take damage equal to half the Tributed monster's ATK on the field" (Catapult Turtle),
  // "equal to the ATK it had on the field" (Destiny End Dragoon), "of this card" (the card itself).
  if ((m = c.match(/^(inflict damage to your opponent|inflict damage|(?:you )?gain (?:LP|Life Points)|(?:you )?take damage|(?:you )?lose (?:LP|Life Points)) equal to (half (?:of )?)?(?:the |its |that target's |that monster's |that face-up monster's |the target's |the destroyed monster's |that destroyed monster's |the Tributed monster's |the sent monster's |this card's )?(original )?(ATK|DEF)(?: of (?:that|the) (?:target|monster|destroyed monster|Tributed monster)| of (this card))?(?: (?:it|that monster|the destroyed monster) had)?(?: on the field| in the (?:GY|Graveyard))?$/i))) {
    const who = /opponent|^inflict/i.test(m[1]) ? 'opponent' : 'me';
    const sign = /gain/i.test(m[1]) ? 1 : -1;
    const self = !!m[5] || /this card's/i.test(c);
    return { do: 'lp', who, amount: 0, equalTo: m[4].toLowerCase(), original: !!m[3], sign, ...(m[2] ? { half: true } : {}), ...(self ? { ofSelf: true } : { needsPick: true }) };
  }
  // Counters (counters.js): "place 1 Spell Counter on it", "remove 2 Spell Counters from this card"
  // or "from your field" (a cost), "Tribute this card with 3 Spell Counters on it", "send this
  // card with 2 or more Greed Counters to the GY" (it needs that many).
  const KIND = "(?:[A-Z][\\w'-]*(?:[ -][A-Z][\\w'-]*)? |A-)?[Cc]ounters?";
  // An A-Counter (the Alien cards): the monster holds A-Counters (step.kind 'A', card.aCounter),
  // which the battle rule reads (stats.js battleStats).
  const kindWord = (c.match(/\b(A-|[A-Z][\w'-]*(?:[ -][A-Z][\w'-]*)? )Counters?\b/) || [])[1];
  const aKind = kindWord ? { kind: kindWord === 'A-' ? 'A' : kindWord.trim() } : {};
  // "place 1 A-Counter on 1 face-up monster your opponent controls" ("A" Cell Breeding Device,
  // Corruption Cell "A"), "on ⟦battled⟧" (Alien Warrior: the monster that destroyed it).
  if ((m = c.match(new RegExp(`^place (\\d+|an?|one|two|three) ${KIND} on (1|a|each) (face-up monster (?:your opponent controls|on your opponent's side of the field)|face-up monsters your opponent controls)$`, 'i')))) {
    const each = /^each$/i.test(m[2]);
    const pick = pickOf(`${each ? 'all face-up monsters' : '1 face-up monster'} your opponent controls`, null);
    if (pick) return { do: 'counter', n: (NUMBERS[m[1].toLowerCase()] || Number(m[1])), pick, ...aKind };
  }
  if ((m = c.match(new RegExp(`^place (\\d+|an?|one|two|three) ${KIND} on ⟦battled⟧$`, 'i')))) return { do: 'counter', n: (NUMBERS[m[1].toLowerCase()] || Number(m[1])), pick: battledPick(), ...aKind };
  // "place 1 Spell Counter on that target" (Apprentice Magician): on the card chosen; "on it"
  // after a target is that card too.
  if ((m = c.match(new RegExp(`^place (\\d+|an?|one|two|three|four|five) ${KIND} on (that target|that card|that monster|it)$`, 'i'))) && (target || !/^it$/i.test(m[2]))) {
    return target && target.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'counter', n: (NUMBERS[m[1].toLowerCase()] || Number(m[1])), pick: { ...target, target: true }, ...aKind } : null;
  }
  // Magical Plant Mandragola: "place 1 Spell Counter on each face-up card on the field that you can
  // place a Spell Counter on" (every one); "on a face-up card you control that ..." (1 you choose).
  if ((m = c.match(new RegExp(`^place (\\d+|an?|one|two|three|four|five) ${KIND} on (each|a|1) (face-up card on the field|face-up card you control|face-up card your opponent controls) that you can place an? ([A-Z][\\w'-]*(?:[ -][A-Z][\\w'-]*)?) Counter on$`, 'i')))) {
    const each = /^each$/i.test(m[2]);
    const pick = pickOf(`${each ? 'all' : '1'} ${m[3].replace(/^face-up card/, each ? 'face-up cards' : 'face-up card')}`, null);
    return pick ? { do: 'counter', n: (NUMBERS[m[1].toLowerCase()] || Number(m[1])), pick: { ...pick, filter: { ...pick.filter, holdsCounter: m[4] } } } : null;
  }
  if ((m = c.match(new RegExp(`^place (\\d+|an?|one|two|three|four|five) ${KIND} on (?:it|this card)$`, 'i')))) return { do: 'counter', n: (NUMBERS[m[1].toLowerCase()] || Number(m[1])) };
  // Magical Exemplar: "remove any number of Spell Counters from this card": the player says how
  // many (the duel screen asks, n: 'any'); the next step can use that number (levelOfRemoved).
  if ((m = c.match(new RegExp(`^remove any number of ${KIND} from (?:it|this card)$`, 'i')))) return { do: 'uncounter', n: 'any', from: 'self', cost: true };
  // "add 1 "Ghostrick" monster from your Deck to your hand whose Level is less than or equal to the
  // number of "Ghostrick" monsters you control" (Ghostrick Jiangshi): the Level limit is counted on
  // your side when the effect resolves (withCount).
  if ((m = c.match(/^(.+?),? whose Level is (?:less than or )?equal to(?: or less than)? the (?:total )?number of (.+?)$/i)) && /less than/i.test(c)) {
    const per = parseCount(m[2]);
    const step = per && ((per.places && per.places.every((p) => p.side === 'mine')) || per.self === 'counters') && plainClause(m[1], target);
    return step && !Array.isArray(step) && step.pick && step.do === 'move' ? { ...step, pick: { ...step.pick, levelMaxOf: per } } : null;
  }
  // "Special Summon 1 Spellcaster monster from your hand or GY whose Level is equal to the number
  // of Spell Counters you removed".
  if ((m = c.match(new RegExp(`^(special summon 1 .+?) whose Level is equal to the number of ${KIND} (?:you )?removed$`, 'i')))) {
    const step = plainClause(m[1], target);
    return step && !Array.isArray(step) && step.pick && step.do === 'move' ? { ...step, pick: { ...step.pick, levelOfRemoved: true } } : null;
  }
  if ((m = c.match(new RegExp(`^remove (\\d+|an?|one|two|three|four|five) ${KIND} from (it|this card|your (?:side of the )?field|a card you control|cards you control|anywhere on the field)$`, 'i')))) {
    // Disenchanter: "from anywhere on the field" can take either player's.
    return { do: 'uncounter', n: (NUMBERS[m[1].toLowerCase()] || Number(m[1])), from: /^(it|this card)$/i.test(m[2]) ? 'self' : /anywhere/i.test(m[2]) ? 'any' : 'field', ...(/^(it|this card)$/i.test(m[2]) ? {} : aKind), cost: true };
  }
  if ((m = c.match(new RegExp(`^(Tribute this card|send this card) with (\\d+|an?|one|two|three|four|five)(?: or more)? ${KIND}(?: on it)?((?: to the (?:GY|Graveyard))?)$`, 'i')))) {
    const rest = plainClause(`${m[1]}${m[3]}`, target);
    if (!rest || Array.isArray(rest)) return null;
    return [{ do: 'needCounters', n: (NUMBERS[m[2].toLowerCase()] || Number(m[2])), cost: true }, { ...rest, cost: true }];
  }
  // Revival Jam: "Special Summon it in face-up Defense Position during your next turn's Standby
  // Phase" (card.comesBack on the card in the graveyard; revivals.js brings it back).
  if ((m = c.match(/^Special Summon (?:it|this card) in face-up (Attack|Defense) Position during your next turn's Standby Phase$/i))) {
    return { do: 'comeBack', pick: selfPick('this card'), when: 'standby', position: m[1].toLowerCase() };
  }
  // Cyber Dragon Drei: "it cannot be destroyed by battle or card effects this turn"
  // (card.protectedTurn: { turn, battle, effects }, read by the battle rules and destroy steps).
  if ((m = c.match(/^(this card|it|that target|that monster|they|those monsters) (?:cannot|can't) be destroyed by (battle|card effects)(?: or (?:by )?(battle|card effects))?(?:,? (?:until the end of )?this turn)$/i))) {
    const kinds = [m[2], m[3]].filter(Boolean).map((k) => k.toLowerCase());
    const protect = { battle: kinds.includes('battle'), effects: kinds.includes('card effects') };
    if (/^this card$/i.test(m[1]) || (/^it$/i.test(m[1]) && !target)) return { do: 'protect', pick: selfPick('this card'), ...protect };
    return target && target.from.every((z) => z === 'monsters') ? { do: 'protect', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } }, ...protect } : null;
  }
  // Cardcar D: "then it becomes the End Phase".
  if (/^it becomes the End Phase(?: of this turn)?$/i.test(c)) return { do: 'toEndPhase' };
  // Artifact Scythe: "Your opponent cannot Special Summon monsters from the Extra Deck for the rest
  // of this turn"; Crimson Blader: "Your opponent cannot Normal or Special Summon Level 5 or higher
  // monsters during their next turn" (duel.locks, checked by restrictions.js summonProblems).
  // Threatening Roar, Teva: "Your opponent cannot declare an attack (this turn | during their next
  // turn)": the 'noAttack' lock (restrictions.js attackProblems) on them.
  if ((m = c.match(/^your opponent cannot declare an attack (this turn|for the rest of this turn|during (?:their|his\/her|his or her|your opponent's) next turn)$/i))) return { do: 'lockOpponent', kind: 'noAttack', when: /next/i.test(m[1]) ? 'theirNext' : 'thisTurn' };
  // Waboku, Winged Kuriboh: "you take no battle damage (from your opponent's monsters) this turn" and
  // "your monsters cannot be destroyed by battle this turn": locks on yourself (duel.locks), read when
  // a battle resolves (restrictions.js lockModifiers).
  if (/^(?:for the rest of this turn, you take no battle damage|you take no battle damage(?: from (?:your opponent's|battles with your opponent's) monsters)? (?:this turn|for the rest of this turn))$/i.test(c)) return { do: 'lockSelf', kind: 'noBattleDamage' };
  if (/^(?:your monsters|monsters you control) cannot be destroyed by battle (?:this turn|for the rest of this turn)$/i.test(c)) return { do: 'lockSelf', kind: 'battleSafe' };
  if (/^your opponent cannot activate any card effects in their (?:GY|Graveyard) this turn$/i.test(c)) return { do: 'lockOpponent', kind: 'noGraveyardActivations', when: 'now' };
  if (/^your opponent cannot Special Summon(?: monsters)? from the Extra Deck(?: for the rest of (?:this|the) turn| this turn)$/i.test(c)) return { do: 'lockOpponent', kind: 'lockedNoExtraSpecial', when: 'thisTurn' };
  if ((m = c.match(/^your opponent cannot Normal or Special Summon Level (\d+) or higher monsters during their next turn$/i))) return { do: 'lockOpponent', kind: 'lockedNoHighSummon', level: Number(m[1]), when: 'theirNext' };
  if ((m = c.match(/^⟦atend:(destroyLast|eclipse)⟧$/))) return { do: 'atEnd', kind: m[1] };
  // Caius the Shadow Monarch: "..., and if you do, inflict 1000 damage to your opponent if it is a DARK
  // monster": only if the card the step before moved is one (step.ifLastIs).
  if ((m = c.match(/^inflict (\d+) damage to your opponent if (?:it|that card|that monster) (?:is|was) an? (.+?)$/i))) {
    const w = parseWhich(`1 ${/\b(?:monster|card)s?$/i.test(m[2]) ? m[2] : `${m[2]} card`}`);
    return w && !w.all && !w.upTo ? { do: 'lp', who: 'opponent', amount: -Number(m[1]), ifLastIs: w.filter } : null;
  }
  // Offerings to the Doomed: "skip your next Draw Phase" (duel.skipDraws, shared/special-flips.js).
  if (/^skip your next Draw Phase$/i.test(c)) return { do: 'skipDraw' };
  // Time Seal: "Skip the Draw Phase of your opponent's next turn" (duel.skipDraws, entry by the player).
  if (/^skip the Draw Phase of your opponent's next turn$|^your opponent skips (?:the Draw Phase of their next turn|their next Draw Phase)$/i.test(c)) return { do: 'skipDraw', theirs: true };
  if (/^⟦wrong⟧$/.test(c)) return { do: 'coinWrong' };
  if (/^take damage equal to half the total ATK of the destroyed monsters$/i.test(c)) return { do: 'lp', who: 'me', amount: 0, equalTo: 'atk', sign: -1, ofAll: true, half: true };
  if ((m = c.match(/^toss ⟦coin:(\d+):(\d+)⟧$/i))) return { do: 'coin', times: Number(m[1]), atLeast: Number(m[2]) };
  if ((m = c.match(/^toss ⟦die:([\d,]+)⟧$/))) return { do: 'die', unless: m[1].split(',').map(Number) };
  if (/^roll ⟦die⟧$/i.test(c)) return { do: 'die', unless: [] };
  if ((m = c.match(/^⟦on ([\d,]+)⟧$/))) return { do: 'rollIs', faces: m[1].split(',').map(Number) };
  // Blind Destruction: "destroy all monsters on the field with the same Level as the number rolled"
  // (pick.levelOfRemoved: the count the step before reported, here the die).
  { const lv = c.match(/^(destroy|banish|special summon|add) (.+?),? (?:with the same Level as the number rolled|whose Level is equal to the (?:number rolled|result))( from .+)?$/i);
    if (lv) { const st = clause(`${lv[1]} ${lv[2]}${lv[3] || ''}`, target); return st && !Array.isArray(st) && st.pick ? { ...st, pick: { ...st.pick, levelOfRemoved: true } } : null; } }
  // "detach 1 material from this card" (an Xyz Monster's cost)
  if ((m = c.match(new RegExp(`^detach ${COUNT} (?:Xyz )?materials? from this card$`, 'i')))) return { do: 'detach', n: NUMBERS[m[1].toLowerCase()], cost: true };
  // Xyz Energy: "Detach 1 Xyz Material you control": from any Xyz Monster of yours.
  if ((m = c.match(new RegExp(`^detach ${COUNT} (?:Xyz )?materials? (?:you control|from (?:a|an Xyz) monster you control)$`, 'i')))) return { do: 'detach', n: NUMBERS[m[1].toLowerCase()], from: 'field', cost: true };
  if ((m = c.match(/^(?:you )?take (\d+) damage$/i))) return { do: 'lp', who: 'me', amount: -Number(m[1]) };
  if ((m = c.match(/^your opponent takes (\d+) damage$/i))) return { do: 'lp', who: 'opponent', amount: -Number(m[1]) };
  if ((m = c.match(/^inflict (\d+) (?:points of )?damage to (?:each player|both players)(?:' Life Points)?$/i)) || (m = c.match(/^(?:each player takes|both players take) (\d+) damage$/i))) {
    return [{ do: 'lp', who: 'me', amount: -Number(m[1]) }, { do: 'lp', who: 'opponent', amount: -Number(m[1]) }];
  }
  if ((m = c.match(/^(?:each player gains|both players gain) (\d+) (?:LP|Life Points)$/i))) return [{ do: 'lp', who: 'me', amount: Number(m[1]) }, { do: 'lp', who: 'opponent', amount: Number(m[1]) }];
  // "Tribute 1 monster", "Tribute 1 face-up Plant monster" (a cost, from your field)
  // 'Special Summon 4 "Sheep Tokens" ⟪Beast|EARTH|1|0|0⟫ in Defense Position' (Scapegoat), '... 3
  // "Ojama Tokens" ⟪...⟫ to your opponent's field in Defense Position' (Ojama Trio).
  // Phantom Skyblaster, Cosmic Compass: "Special Summon any number of "X Tokens" ⟪...⟫, up to the
  // number of monsters you control": the player picks how many (step.upToCount, at most the count
  // when it resolves; applyStep makes the most without a choice).
  if ((m = c.match(/^Special Summon (?:any number of|a number of) "([^"]+?) Tokens?" (⟪[^⟫]+⟫),? up to the number of (.+?)(?:,? in (face-up )?(Attack|Defense) Position)?$/i))) {
    const per = parseCount(m[3]);
    const step = per && clause(`Special Summon 5 "${m[1]} Tokens" ${m[2]}${m[5] ? ` in ${m[4] || ''}${m[5]} Position` : ''}`, target);
    return step && !Array.isArray(step) && step.do === 'token' ? { ...step, asMany: true, upToCount: per } : null;
  }
  // Multiply, Number 42: "Special Summon as many "Kuriboh Tokens" ⟪...⟫ as possible, in Defense
  // Position": one for each free Monster Zone (step.asMany).
  if ((m = c.match(/^Special Summon as many "([^"]+?) Tokens?" (⟪[^⟫]+⟫) as possible,?( to your opponent's (?:field|side of the field))?(?:,? in (face-up )?(Attack|Defense) Position)?$/i))) {
    const step = clause(`Special Summon 5 "${m[1]} Tokens" ${m[2]}${m[3] || ''}${m[5] ? ` in ${m[4] || ''}${m[5]} Position` : ''}`, target);
    return step && !Array.isArray(step) && step.do === 'token' ? { ...step, asMany: true } : null;
  }
  if ((m = c.match(/^Special Summon (\d|an?|one|two|three|four|five) "([^"]+?) Tokens?" ⟪([^|]+)\|([^|]+)\|(\d+)\|(\d+)\|(\d+)⟫(?: (?:to|on) your opponent's (?:field|side of the field)| (?:to|on) your (?:side of the )?field)?(?:,? in (face-up )?(Attack|Defense) Position)?$/i))) {
    const name = `${m[2]} Token`;
    return {
      do: 'token', n: NUMBERS[m[1].toLowerCase()], side: /opponent's/i.test(c) ? 'theirs' : 'mine',
      token: { name, race: m[3].trim(), attribute: m[4], level: Number(m[5]), atk: Number(m[6]), def: Number(m[7]) },
      position: m[9] ? m[9].toLowerCase() : null,
    };
  }
  // "All face-up monsters on the field that you own are unaffected by other Trap Cards" (Tyrant's
  // Temper): lasts while the card is face-up, applied by shared/restrictions.js (isUnaffected).
  if (/^All face-up monsters(?: on the field that you own|, except for Effect Monsters,) are unaffected by other (?:Spell|Trap|Spell\/Trap) (?:Cards|effects)$/i.test(c)) {
    return { do: 'lasting', text: c.replace(/^All face-up monsters on the field that you own/i, 'Your face-up monsters') };
  }
  // ATK/DEF changes (do: 'stats'): "this card gains 500 ATK", "it loses 1000 ATK until the end
  // of this turn", "its ATK becomes 0", "its ATK is halved", "all monsters your opponent controls
  // lose 300 ATK". Kept on the card: gained (lasting), gainedTurn and setStats (see stats.js).
  // "..., during that damage calculation only" (Fabled Ashenveil, Number 62): until the attack is
  // over (until 'attack': card.gainedBattle, stats.js).
  { const dc = c.match(DC_ONLY);
    if (dc) { const step = battleStatClause(c.replace(DC_ONLY, '').trim(), target); if (step) return { ...step, until: 'attack' }; if (step === null) return null; } }
  // "equip this card to that target" (Kunai with Chain, Metalmorph), "equip this monster from your hand
  // or your side of the field to that target" (the ZWs), "equip that target with this card" (Archfiend
  // of Gilfer), "equip this card to 1 Gemini monster you control" (Gemini Booster): do 'equipSelf', the
  // card goes to (or stays in) your Spell & Trap Zone with equippedTo. What it gives the monster is
  // lasting text (stats.js, restrictions.js). fromZones: where it can be used from, when the text says.
  { const eq = c.match(/^equip this (?:face-up )?(?:card|monster)(?: you control)?( from your hand or (?:your side of the |the )?field| from your hand or (?:GY|Graveyard)| from (?:your|the) hand| from (?:your|the) (?:GY|Graveyard)| on the field)? to (?:(that target|it|that monster|that opponent's monster|the attacking monster)|((?:1|an?|the) .+?))(?: as an Equip (?:Card|Spell Card|Spell))?$/i)
      || c.match(/^equip (that target|that monster|it) with this card$/i);
    if (eq) {
      const w = eq[1] && /^ /.test(eq[1]) ? eq[1] : '';
      const zones = /hand or (?:your side|the field|field)/i.test(w) ? ['hand', 'monsters'] : /hand or/i.test(w) ? ['hand', 'graveyard'] : /hand/i.test(w) ? ['hand'] : /GY|Graveyard/i.test(w) ? ['graveyard'] : /on the field/i.test(w) ? ['monsters'] : null;
      let pick = null;
      if (eq[3]) { const p = pickOf(eq[3].replace(/^(?:an?|the) /i, '1 '), { from: ['field'] }); pick = p && p.from.every((z) => z === 'monsters') && !p.all && !p.upTo && p.n === 1 ? { ...p, filter: { ...p.filter, faceUp: true } } : null; }
      else if (target && target.from.every((z) => z === 'monsters')) pick = { ...target, target: true, filter: { ...target.filter, faceUp: true } };
      if (!pick) return null;
      return { do: 'equipSelf', pick: { ...pick, notSelf: true }, ...(zones ? { fromZones: zones } : {}) };
    } }
  // Magicians Unite: "other Spellcaster monsters you control cannot attack this turn" (do:
  // 'noAttackTurn': card.noAttackTurn, read by attackProblems); "other": not the ones just chosen.
  { const na = c.match(/^(other )?((?:face-up )?[^,;.]*?monsters you control) cannot (?:declare an )?attack(?: this turn| for the rest of this turn)$/i);
    const pick = na && pickOf(`all ${na[2]}`, { from: ['field'] });
    if (pick && pick.all && pick.from.every((z) => z === 'monsters')) return { do: 'noAttackTurn', pick: { ...pick, ...(na[1] ? { notLast: true } : {}) } }; }
  { const own = oursStatClause(c); if (own !== undefined) return own; }
  const equalStep = equalStatClause(c, target);
  if (equalStep !== undefined) return equalStep;
  const statStep = statClause(c, target);
  if (statStep !== undefined) return statStep;
  // "It gains ATK equal to the total ATK of all Level 2 or lower monsters you currently control"
  // (Junk Warrior): this card gains it while it stays on the field (card.gained).
  if ((m = c.match(/^(?:it|this card) gains (ATK|DEF) equal to the (?:total|combined) (ATK|DEF) of (all .+?)$/i))) {
    const pick = pickOf(m[3].replace(/\bcurrently\s+/i, ''), { from: ['field'] });
    if (!pick || !pick.all || !pick.from.every((z) => z === 'monsters')) return null;
    return { do: 'gain', stat: m[1].toLowerCase(), totalOf: m[2].toLowerCase(), pick };
  }
  // Cyber Dragon Zwei, High Priestess of Prophecy, Spellbook of the Master: "reveal 1 Spell in your
  // hand", "reveal 3 "Spellbook" Spells in your hand" (a cost: the cards are shown, and stay). Gallis
  // the Star Beast, Infernity Archfiend: "reveal this card (in your hand)".
  if ((m = c.match(/^reveal (\d|an?|one|two|three) (?:other )?(.+?) (?:in|from) your hand$/i))) {
    const n = NUMBERS[m[1].toLowerCase()] || Number(m[1]) || 1;
    const which = parseWhich(`1 ${m[2].replace(/s$/, '').replace(/\bSpells?$/, 'Spell').replace(/\bmonsters$/, 'monster')}`);
    if (!which || which.all) return null;
    return { do: 'choose', pick: { from: ['hand'], side: 'mine', filter: which.filter, n, all: false, upTo: false }, cost: true, reveal: true };
  }
  // 'Reveal 1 "Iron Core of Koa'ki Meiru" in your hand and discard 1 "Koa'ki Meiru" monster'
  // (Core Compression): the card to reveal has to be there; then the discard.
  if ((m = c.match(/^reveal (.+?) and (discard .+)$/i))) {
    const pick = pickOf(m[1]);
    const rest = clause(m[2], target);
    if (!pick || pick.side !== 'mine' || !pick.from.every((z) => z === 'hand') || !rest) return null;
    return [{ do: 'choose', pick, cost: true, reveal: true }, ...(Array.isArray(rest) ? rest : [rest])];
  }
  // "Tribute 1 each of WIND, WATER, FIRE, and EARTH monsters" (Elemental Burst): one Tribute per kind.
  if ((m = c.match(/^Tribute 1 each of (.+) monsters$/i))) {
    const kinds = m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).map((k) => k.trim()).filter(Boolean);
    const steps = kinds.map((k) => pickOf(`1 ${k} monster`, { from: ['field'], side: 'mine' }));
    if (kinds.length < 2 || steps.some((p) => !p || p.side !== 'mine' || !p.from.every((z) => z === 'monsters'))) return null;
    return steps.map((pick) => ({ do: 'move', pick, to: 'graveyard', cost: true, tribute: true }));
  }
  // Magical Dimension: "Target 1 monster you control; Tribute that target".
  if (/^Tribute (?:that target|it|that monster)$/i.test(c)) return target && target.side === 'mine' && target.from.every((z) => z === 'monsters') ? { do: 'move', pick: { ...target, target: true }, to: 'graveyard', tribute: true } : null;
  // Magical Labyrinth: "Tribute the equipped monster" (you control it).
  if (/^Tribute the equipped monster$/i.test(c)) return { do: 'move', pick: { ...equippedPick(), side: 'mine' }, to: 'graveyard', cost: true, tribute: true };
  if ((m = c.match(/^Tribute (.+)$/)) && !/^this card$/i.test(m[1])) {
    // 'Tribute 2 "Cyber Dragons"': a name with no "monsters" after it.
    const what = m[1].replace(/^(\d+) ("[^"]+")$/, '$1 $2 monsters');
    const pick = pickOf(what, { from: ['field'], side: 'mine' });
    return pick && pick.side === 'mine' && pick.from.every((z) => z === 'monsters' || z === 'hand') ? { do: 'move', pick, to: 'graveyard', cost: true, tribute: true } : null;
  }
  // Endymion, the Master Magician: "Special Summon this card by removing 6 Spell Counters from a
  // "Magical Citadel of Endymion" you control": the counters off that card, then this card.
  if ((m = c.match(new RegExp(`^Special Summon this card by removing (\\d+|an?|one|two|three|four|five|six) ${KIND} from (?:a|an|1) "([^"]+)" you control$`, 'i')))) {
    const n = NUMBERS[m[1].toLowerCase()] || Number(m[1]) || (/six/i.test(m[1]) ? 6 : 0);
    return n ? [{ do: 'uncounter', n, from: 'field', named: m[2], cost: true }, { do: 'move', pick: selfPick('this card'), to: 'field', position: null }] : null;
  }
  // Garbage Lord: "Special Summon this card by paying 2000 Life Points".
  if ((m = c.match(/^(?:Special Summon this card|(?:Must (?:first )?be|can only be) Special Summoned) by paying (\d+) (?:Life Points|LP)$/i))) return [{ do: 'lp', who: 'me', amount: -Number(m[1]), cost: true }, { do: 'move', pick: selfPick('this card'), to: 'field', position: null }];
  // Fallen Angel of Roses, Grapha: "by returning 1 Plant monster you control to the hand, except X".
  if ((m = c.match(/^(?:Special Summon this card|(?:Must (?:first )?be|can only be) Special Summoned) by returning (.+?) to the hand$/i))) {
    const pick = pickOf(m[1], { from: ['field'], side: 'mine' });
    return pick && pick.side === 'mine' ? [{ do: 'move', pick, to: 'hand', cost: true }, { do: 'move', pick: selfPick('this card'), to: 'field', position: null }] : null;
  }
  // The Familiar-Possessed monsters, Ma'at, Neos Wiseman, Beast Machine King Barbaros Ür: "by sending
  // 1 face-up "Aussa the Earth Charmer" and 1 face-up EARTH monster you control to the GY": one of each.
  { const pair = c.match(/^(?:Special Summon this card|(?:Must (?:first )?be|can only be) Special Summoned) by (banishing|removing from play|Tributing|sending) (1 .+?)(?: you control)? and (1 .+?)( you control| from your .+?)?(?: to the (?:GY|Graveyard))?$/i);
    if (pair && !/^1 (?:"[^"]+",? )+$/.test(`${pair[2]} `)) {
      const tail = pair[4] || ' you control';
      const picks = [pair[2], pair[3]].map((p) => pickOf(`${p.replace(/ you control$/, '')}${tail}`, { from: ['field'], side: 'mine' }));
      const verb = pair[1].toLowerCase();
      if (picks.every((p) => p && p.side === 'mine')) return [...picks.map((pick) => ({ do: 'move', pick, to: /banish|removing/.test(verb) ? 'banished' : 'graveyard', cost: true, tribute: verb === 'tributing' })), { do: 'move', pick: selfPick('this card'), to: 'field', position: null }];
    } }
  // "You can Special Summon this card by banishing 1 face-up Dragon monster you control",
  // "Must first be Special Summoned by Tributing 2 monsters": the cost, then the card itself.
  if ((m = c.match(/^(?:Special Summon this card|(?:Must (?:first )?be|can only be) Special Summoned|This card cannot be Special Summoned,? except) by (banishing|removing from play|Tributing|sending|discarding) (.+?)(?: to the (?:GY|Graveyard))?$/i))) {
    const verb = m[1].toLowerCase();
    const to0 = verb === 'banishing' || verb === 'removing from play' ? 'banished' : 'graveyard';
    // Two kinds: "1 LIGHT and 1 DARK monster from your GY" -> one of each.
    const two = m[2].match(/^(\d|one) ([A-Z]+|[A-Z][a-z]+(?:-Type)?) and (\d|one) ([A-Z]+|[A-Z][a-z]+(?:-Type)?) (monsters?)(.*)$/);
    // Named ones: 'Tributing 1 "Sanga of the Thunder", "Kazejin", and "Suijin"' -> one of each.
    const named = m[2].match(/^1 ((?:"[^"]+",? )+)and ("[^"]+")(.*)$/);
    if (named) {
      const names = [...`${named[1]}${named[2]}`.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
      const where = /hand and\/or field|hand or field/i.test(named[3]) ? ['hand', 'monsters'] : /hand/i.test(named[3]) ? ['hand'] : ['monsters'];
      return [...names.map((n) => ({ do: 'move', pick: { from: where, side: 'mine', filter: { kind: 'monster', names: [n] }, n: 1, all: false, upTo: false }, to: to0, cost: true, tribute: verb === 'tributing' })),
        { do: 'move', pick: selfPick('this card'), to: 'field', position: null }];
    }
    if (two) {
      const picks = [[two[1], two[2]], [two[3], two[4]]].map(([n, kind]) => pickOf(`${n} ${kind} ${Number(NUMBERS[String(n).toLowerCase()] || n) > 1 ? 'monsters' : 'monster'}${two[6]}`, { from: ['field'], side: 'mine' }));
      if (picks.every((p) => p && p.side === 'mine')) return [...picks.map((pick) => ({ do: 'move', pick, to: to0, cost: true, tribute: verb === 'tributing' })), { do: 'move', pick: selfPick('this card'), to: 'field', position: null }];
      return null;
    }
    const pick = verb === 'discarding' ? (() => { const w = parseWhich(m[2]); return w ? { from: ['hand'], side: 'mine', filter: w.filter, n: w.n, all: w.all } : null; })()
      : pickOf(m[2], { from: ['field'], side: 'mine' });
    if (!pick || pick.side !== 'mine') return null;
    const to = verb === 'banishing' || verb === 'removing from play' ? 'banished' : 'graveyard';
    return [{ do: 'move', pick, to, cost: true, tribute: verb === 'tributing' }, { do: 'move', pick: selfPick('this card'), to: 'field', position: null }];
  }
  // "Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material"
  if ((m = c.match(/^Fusion Summon (.+?) from your Extra Deck,? using (?:monsters )?(from your hand or field|from either field|you control|from your field|from your hand|monsters you control) as (?:Fusion )?Materials?( ⟦powerbond⟧)?$/i))) {
    const which = parseWhich(m[1]);
    if (!which || which.filter.frame !== 'fusion') return null;
    const from = /hand or field/i.test(m[2]) ? ['hand', 'monsters'] : /hand/i.test(m[2]) ? ['hand'] : ['monsters'];
    return { do: 'fusion', filter: which.filter, materials: { from, side: /either/i.test(m[2]) ? 'either' : 'mine' }, ...(m[3] ? { powerBond: true } : {}) };
  }
  // Miracle Fusion, Dragon's Mirror, Overload Fusion: "Fusion Summon 1 X from your Extra Deck, by
  // banishing Fusion Materials listed on it from your field or GY". Parallel World Fusion: "by
  // shuffling your banished Fusion Materials listed on it into your Deck".
  if ((m = c.match(/^Fusion Summon (.+?) from your Extra Deck,? by (banishing Fusion Materials listed on it from your (?:field or (?:your )?(?:GY|Graveyard)|(?:GY|Graveyard) or field)|shuffling your banished Fusion Materials listed on it into your Deck)$/i))) {
    const which = parseWhich(m[1]);
    if (!which || (which.filter.frame !== 'fusion' && !which.filter.name)) return null;
    const filter = { ...which.filter, frame: 'fusion' };
    return /^shuffling/i.test(m[2])
      ? { do: 'fusion', filter, materials: { from: ['banished'], side: 'mine', to: 'deck' } }
      : { do: 'fusion', filter, materials: { from: ['monsters', 'graveyard'], side: 'mine', to: 'banished' } };
  }
  // Metamorphosis: "Tribute 1 monster. Special Summon 1 Fusion Monster from your Extra Deck with the
  // same Level as the Tributed monster." (Rewritten into one clause before reading.)
  if (/^Special Summon 1 Fusion Monster from your Extra Deck with the same Level as the Tributed monster ⟦metamorphosis⟧$/i.test(c)) {
    return { do: 'fusion', filter: { kind: 'monster', frame: 'fusion' }, materials: { from: ['monsters'], side: 'mine', to: 'graveyard', tribute: true, sameLevel: true } };
  }
  // The Eye of Timaeus: "Target 1 "Dark Magician" monster you control; Fusion Summon 1 Fusion
  // Monster from your Extra Deck that lists that monster on the field as Fusion Material, using it as the Fusion Material."
  if (/^Fusion Summon 1 Fusion Monster from your Extra Deck that lists that monster on the field as Fusion Material, using it as the Fusion Material$/i.test(c) && target) {
    return { do: 'fusion', filter: { kind: 'monster', frame: 'fusion' }, materials: { from: ['monsters'], side: 'mine', to: 'graveyard', target: { ...target, target: true }, listed: true } };
  }
  if ((m = c.match(new RegExp(`^draw ${COUNT} cards?(?: from your Deck)?$`, 'i')))) return { do: 'draw', n: NUMBERS[m[1].toLowerCase()] };
  // "Send the top 3 cards of your Deck to the GY" (Lightsworn): straight from the Deck, unseen.
  if ((m = c.match(/^send the top (\d|one|two|three|four|five) cards? (?:of|from) your Deck to the (?:GY|Graveyard)$/i))) return { do: 'mill', n: NUMBERS[m[1].toLowerCase()] };
  // Glow-Up Bulb: "send the top card of your Deck to the GY".
  if (/^send the top card (?:of|from) your Deck to the (?:GY|Graveyard)$/i.test(c)) return { do: 'mill', n: 1 };
  if ((m = c.match(/^(you|your opponent) gains? (\d+) (?:LP|Life Points)$/i)) || (m = c.match(/^gain (\d+) (?:LP|Life Points)$/i))) {
    const who = m.length === 3 && /opponent/i.test(m[1]) ? 'opponent' : 'me';
    return { do: 'lp', who, amount: Number(m[m.length - 1]) };
  }
  if ((m = c.match(/^inflict (\d+) damage to your opponent$/i))) return { do: 'lp', who: 'opponent', amount: -Number(m[1]) };
  // The older wordings: "Increase your Life Points by 1000 points", "Inflict 200 points of damage
  // to your opponent's Life Points" (Tremendous Fire: "... and 500 points of damage to your Life Points").
  if ((m = c.match(/^increase your Life Points by (\d+)(?: points)?$/i))) return { do: 'lp', who: 'me', amount: Number(m[1]) };
  // Token Thanksgiving: "Increase your Life Points by the number of tokens destroyed x 800 points."
  if ((m = c.match(/^increase your Life Points by the number of (.+?) x (\d+)(?: points)?$/i))) return clause(`gain ${m[2]} LP for each ${m[1].replace(/s$/, '')}`, target);
  if ((m = c.match(/^inflict (\d+) points of damage to your opponent's Life Points$/i))) return { do: 'lp', who: 'opponent', amount: -Number(m[1]) };
  if ((m = c.match(/^inflict (\d+) points of damage to your opponent's Life Points and (\d+) points of damage to your (?:own )?Life Points$/i))) {
    return [{ do: 'lp', who: 'opponent', amount: -Number(m[1]) }, { do: 'lp', who: 'me', amount: -Number(m[2]) }];
  }
  if ((m = c.match(/^(?:you )?lose (\d+) (?:LP|Life Points)$/i))) return { do: 'lp', who: 'me', amount: -Number(m[1]) };
  if ((m = c.match(/^(?:pay|activate (?:this card )?by paying) (\d+) (?:LP|Life Points)$/i))) return { do: 'lp', who: 'me', amount: -Number(m[1]), cost: true };
  if (/^pay half your (?:LP|Life Points)$/i.test(c)) return { do: 'lp', who: 'me', amount: 'half', cost: true };
  // Number 85: Crazy Box: "Halve your Life Points" (a result, not a cost).
  if (/^halve your (?:LP|Life Points)$/i.test(c)) return { do: 'lp', who: 'me', amount: 'half' };
  // "Add 1 X from your Deck to your hand"
  if ((m = c.match(/^add (.+?) to your hand$/i))) {
    // Gem-Knight Fusion, Kuriphoton: "add this card (from your GY) to your hand" from where it is.
    if (selfPick(m[1])) return { do: 'move', pick: selfPick(m[1]), to: 'hand' };
    if (PRONOUN.test(m[1])) return target && target.side === 'mine' && target.from.every((z) => ['graveyard', 'banished'].includes(z)) ? { do: 'move', pick: { ...target, target: true }, to: 'hand' } : null;
    const pick = pickOf(m[1]);
    return pick && pick.side === 'mine' && pick.from.every((z) => ['deck', 'graveyard', 'banished'].includes(z)) ? { do: 'move', pick, to: 'hand' } : null;
  }
  // "Send 1 monster from your Deck to the GY"
  // Ceruli, Dangerous Machine Type-6, Number 85: "Your opponent (must) discard(s) 1 card": they choose
  // which, on their screen or by the bot (pick.theirChoice: duel.pendingChoice kind 'discard'); with
  // no answer in time, at random.
  if ((m = c.match(/^(?:your opponent|they) (?:must )?discards? (\d|an?|one|two|three) cards?(?: of their choice)?(?: from their hand)?$/i))) {
    return { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n: NUMBERS[m[1].toLowerCase()] || Number(m[1]) || 1, all: false, upTo: false, theirChoice: true }, to: 'graveyard' };
  }
  // Share the Pain: "make your opponent Tribute 1 monster"; "your opponent sends 1 monster they control
  // to the GY": they choose which (duel.pendingChoice kind 'field').
  if ((m = c.match(/^(?:make your opponent|your opponent(?: must)?) (Tributes?|sends?) 1 (face-up )?(monster|card)(?: (?:they control|from (?:their|his\/her) (?:side of the )?field))?( to the (?:GY|Graveyard))?(?: \(for no effect\)| for no effect)?$/i)) && (/^Tribute/i.test(m[1]) || m[4])) {
    return { do: 'move', pick: { from: /card/i.test(m[3]) ? ['monsters', 'spelltraps'] : ['monsters'], side: 'theirs', filter: { ...(/monster/i.test(m[3]) ? { kind: 'monster' } : {}), ...(m[2] ? { faceUp: true } : {}) }, n: 1, all: false, upTo: false, theirChoice: true }, to: 'graveyard', ...(/^Tribute/i.test(m[1]) ? { theirTribute: true } : {}) };
  }
  // Elemental HERO Aqua Neos, Marine Neos: "destroy 1 random card in your opponent's hand".
  if ((m = c.match(/^destroy (\d|an?|one|two) random cards? in (?:their|your opponent's) hand$/i))) {
    return { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n: NUMBERS[m[1].toLowerCase()] || Number(m[1]) || 1, all: false, upTo: false, random: true }, to: 'graveyard', destroy: true };
  }
  // Psi-Impulse: "Return all cards in your opponent's hand to the Deck" (shuffled in).
  if (/^return all cards in (?:their|your opponent's) hand to the Deck$/i.test(c)) {
    return { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: { kind: 'card' }, n: 1, all: true, upTo: false }, to: 'deck' };
  }
  // Fengsheng Mirror, Mind Haxorz: "Look at your opponent's hand": it's shown to you (pick.reveal).
  if (/^look at (?:their|your opponent's) hand$/i.test(c)) return { do: 'look', pick: { from: ['hand'], side: 'theirs', filter: {}, n: 1, all: true, upTo: false } };
  // Evilswarm Ouroboros: "Send 1 random card from your opponent's hand to the Graveyard": chosen at random.
  if ((m = c.match(/^send (\d|an?|one|two) random cards? from (?:their|your opponent's) hand to the (?:GY|Graveyard)$/i))) {
    return { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n: NUMBERS[m[1].toLowerCase()] || Number(m[1]) || 1, all: false, upTo: false, random: true }, to: 'graveyard' };
  }
  // Phantom Fortress Enterblathnir: "Banish 1 random card from your opponent's hand".
  if ((m = c.match(/^banish (\d|an?|one|two) random cards? from (?:their|your opponent's) hand(?:,? face-(up|down))?$/i))) {
    return { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n: NUMBERS[m[1].toLowerCase()] || Number(m[1]) || 1, all: false, upTo: false, random: true }, to: 'banished', ...(m[2] && m[2].toLowerCase() === 'down' ? { faceDown: true } : {}) };
  }
  if ((m = c.match(/^send (.+?) to the (?:GY|Graveyard)$/i))) {
    // "send that target to the GY" (Mask Change).
    // Only the pronoun: "send that target to the Graveyard, and send 1 random card ..." (Ruthless
    // Denial) isn't one clause it can read.
    if (PRONOUN.test(m[1])) return target && new RegExp(`${PRONOUN.source.replace(/\\b$/, '')}$`, 'i').test(m[1]) && target.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick: { ...target, target: true }, to: 'graveyard' } : null;
    const pick = selfPick(m[1]) || pickOf(m[1]);
    return pick ? { do: 'move', pick, to: 'graveyard' } : null;
  }
  // "Discard 1 card", "discard 2 cards", "Discard 1 Level 8 monster"
  if (/^discard this card(?: to the (?:GY|Graveyard))?$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'graveyard', cost: true };
  // The Dragon Rulers: "discard this card and 1 WIND monster to the GY" (both a cost).
  if ((m = c.match(/^discard this card and (1 .+? monster)(?: to the (?:GY|Graveyard))?$/i))) {
    const other = pickOf(`${m[1]} from your hand`);
    return other && other.side === 'mine' && other.from.every((z) => z === 'hand')
      ? [{ do: 'move', pick: selfPick('this card'), to: 'graveyard', cost: true }, { do: 'move', pick: { ...other, notSelf: true }, to: 'graveyard', cost: true, discard: true }] : null;
  }
  if (/^Tribute this card$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'graveyard', cost: true };
  // Gaia Soul: "During the End Phase: Destroy this card."
  if (/^destroy this card$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'graveyard', destroy: true };
  // Jowgen the Spiritualist: "discard 1 random card from your hand (to the Graveyard)": your own.
  if ((m = c.match(/^discard (\d|an?|one|two) random cards? from your hand(?: to the (?:GY|Graveyard))?$/i))) {
    return { do: 'move', pick: { from: ['hand'], side: 'mine', filter: {}, n: NUMBERS[m[1].toLowerCase()] || Number(m[1]) || 1, all: false, upTo: false, random: true }, to: 'graveyard', discard: true };
  }
  // Spirit Reaper, Toon Gemini Elf: "discard 1 random card from their hand"; "your opponent
  // discards 1 random card". The duel screen and the bot choose it at random (pick.random).
  if ((m = c.match(/^(?:(?:make your opponent )?discard (\d|an?|one|two) random cards?(?: from (?:their|your opponent's) hand)?|your opponent discards (\d|an?|one|two) (?:random cards?|cards? (?:at )?random(?:ly)?)(?: from (?:their|his\/her|his or her) hand)?)$/i))) {
    const n = NUMBERS[(m[1] || m[2]).toLowerCase()] || Number(m[1] || m[2]) || 1;
    return { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: {}, n, all: false, upTo: false, random: true }, to: 'graveyard' };
  }
  // After "look at your opponent's hand" (Confiscation, Trap Dustshoot): the player chooses.
  if ((m = c.match(/^(discard|shuffle) (1 (?:card|monster)) from your opponent's hand(?: (?:in)?to the Deck)?$/i))) {
    const which = parseWhich(m[2]);
    return which ? { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: which.filter, n: 1, all: false, upTo: false, look: true }, to: /^shuffle/i.test(m[1]) ? 'deck' : 'graveyard' } : null;
  }
  if ((m = c.match(/^discard (.+)$/i))) {
    // Fabled Kushano: 'discard 1 "Fabled" monster to the GY, except "Fabled Kushano"'.
    const which = parseWhich(m[1].replace(/ to the (?:GY|Graveyard)(?=,? except\b|$)/i, ''));
    return which ? { do: 'move', pick: { from: ['hand'], side: 'mine', filter: which.filter, n: which.n, all: which.all, ...(which.upTo ? { upTo: true } : {}) }, to: 'graveyard', cost: true } : null;
  }
  // "Special Summon it", "Special Summon 1 Level 1 monster from your hand or Deck", "... in Attack Position"
  // "Special Summon that target in Attack Position and equip it with this card" (Premature Burial)
  if ((m = c.match(/^(Special Summon .+?),? and equip it with this card$/))) {
    const step = plainClause(m[1], target);
    return step && !Array.isArray(step) && step.to === 'field' && !step.pick.self ? { ...step, bond: true } : null;
  }
  if ((m = c.match(/^Special Summon (.+?)(?: to your (?:side of the )?field)?(?:,? in (face-up |face-down )?(Attack|Defense) Position)?$/))) {
    // "in face-down Defense Position" (Super-Nimble Mega Hamster): Set, to be flipped later.
    const position = m[2] && /down/i.test(m[2]) && m[3] === 'Defense' ? 'set' : m[3] ? m[3].toLowerCase() : null;
    if (PRONOUN.test(m[1])) return target && target.from.every((z) => z !== 'monsters') ? { do: 'move', pick: { ...target, target: true }, to: 'field', position } : null;
    if (selfPick(m[1])) return { do: 'move', pick: selfPick(m[1]), to: 'field', position };
    const pick = pickOf(m[1]);
    return pick && pick.side === 'mine' && !pick.from.includes('monsters') ? { do: 'move', pick, to: 'field', position } : null;
  }
  // "destroy them" after "target 1 card you control and 1 card your opponent controls" (Scrap Dragon)
  if (/^destroy (?:them|those targets|both)$/i.test(c) && target && target.both) {
    return target.both.map((p) => ({ do: 'move', pick: { ...p, target: true }, to: 'graveyard', destroy: true }));
  }
  // "Destroy the 1 face-up monster your opponent controls that has the lowest ATK" (Fissure;
  // Smashing Ground: the highest DEF). Ties: the player picks.
  if ((m = c.match(/^destroy the 1 face-up monster your opponent controls that has the (lowest|highest) (ATK|DEF)$/i))) {
    return { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster', faceUp: true, extreme: { way: m[1].toLowerCase(), stat: m[2].toLowerCase() } }, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true };
  }
  // "then you can Set 1 Spell/Trap from your hand" (Dust Tornado).
  // Traptrix Dionaea: "target 1 "Hole" Normal Trap Card in your Graveyard; Set that target".
  if (/^Set (?:that target|it|that card)$/i.test(c)) {
    return target && target.side === 'mine' && target.from.every((z) => z === 'graveyard' || z === 'banished') && target.filter && ['spell', 'trap', 'spelltrap'].includes(target.filter.kind) ? { do: 'move', pick: { ...target, target: true }, to: 'spelltraps' } : null;
  }
  // Alchemic Magician: "Set 1 Spell Card from your Deck" (into your Spell & Trap Zone, face-down).
  if ((m = c.match(/^Set 1 (Spell\/Trap|Spell|Trap)(?: Card)? from your (hand|Deck)$/i))) {
    const kind = m[1] === 'Spell' ? 'spell' : m[1] === 'Trap' ? 'trap' : 'spelltrap';
    return { do: 'move', pick: { from: [m[2].toLowerCase() === 'deck' ? 'deck' : 'hand'], side: 'mine', filter: { kind }, n: 1, all: false, upTo: false }, to: 'spelltraps' };
  }
  // "Destroy all monsters your opponent controls", "destroy that target"
  if ((m = c.match(/^destroy (.+)$/i))) {
    if (PRONOUN.test(m[1])) {
      if (!ONLY_PRONOUN.test(m[1])) return null;
      return target && target.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick: { ...target, target: true }, to: 'graveyard', destroy: true } : null;
    }
    // "destroy all face-down and non-WATER monsters" (Silent Abyss): on the whole field.
    const pick = pickOf(m[1]) || (/^all face-down and non-[A-Z]+ monsters$/.test(m[1]) ? pickOf(m[1], { from: ['field'], side: 'either' }) : null);
    return pick && pick.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick, to: 'graveyard', destroy: true } : null;
  }
  // "banish that target", "banish all cards in your opponent's GY"
  if ((m = c.match(/^banish (.+?)(?:,? face-up)?$/i))) {
    // "banish that target until the End Phase" / "banish it until your next Standby Phase": it comes back (revivals.js).
    const until = m[1].match(/^(.+?)(?: until (?:the End Phase(?: of this turn)?|your next Standby Phase)|,? and during the End Phase of this turn, return it to the field)$/i);
    // Strike Ninja: "banish this face-up card until the End Phase": it comes back then.
    if (until && /^this (?:face-up )?card$/i.test(until[1])) return { do: 'move', pick: selfPick('this card'), to: 'banished', comesBack: { when: /End/.test(m[1]) ? 'end' : 'standby', keepPosition: true } };
    if (until && ONLY_PRONOUN.test(until[1])) return target ? { do: 'move', pick: { ...target, target: true }, to: 'banished', comesBack: { when: /End/.test(m[1]) ? 'end' : 'standby', keepPosition: true } } : null;
    if (PRONOUN.test(m[1])) {
      if (!ONLY_PRONOUN.test(m[1])) return null;
      return target ? { do: 'move', pick: { ...target, target: true }, to: 'banished' } : null;
    }
    const pick = selfPick(m[1]) || pickOf(m[1]);
    return pick ? { do: 'move', pick, to: 'banished' } : null;
  }
  // "return that target to the hand"
  if ((m = c.match(/^return (.+?) to (?:the|its owner's|their owner's|the owner's) hand$/i))) {
    if (PRONOUN.test(m[1])) {
      if (!ONLY_PRONOUN.test(m[1])) return null;
      return target && target.from.every((z) => ['monsters', 'spelltraps', 'graveyard'].includes(z)) ? { do: 'move', pick: { ...target, target: true }, to: 'hand' } : null;
    }
    const pick = pickOf(m[1]);
    return pick && pick.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick, to: 'hand' } : null;
  }
  // Plaguespreader Zombie: "place 1 card from your hand on the top of the Deck" (a cost).
  if ((m = c.match(/^(?:place|put) (.+?) from your hand on (?:the )?top of (?:your|the) Deck$/i))) {
    const which = parseWhich(m[1]);
    return which && !which.all ? { do: 'move', pick: { from: ['hand'], side: 'mine', filter: which.filter, n: which.n, all: false, upTo: false }, to: 'deck', top: true } : null;
  }
  // Field-Commander Rahz: "place 1 Warrior monster from your Deck on top of your Deck".
  if ((m = c.match(/^place (.+?) from your Deck on top of (?:your|the) Deck(,? except "[^"]+")?$/i))) {
    const which = parseWhich(`${m[1]}${m[2] ? m[2].replace(/^,?/, ',') : ''}`);
    return which && !which.all && !which.upTo ? { do: 'move', pick: { from: ['deck'], side: 'mine', filter: which.filter, n: which.n, all: false, upTo: false }, to: 'deck', top: true } : null;
  }
  // Vortex Trooper: "shuffle 2 cards from your hand into the Deck".
  // Card Destruction-style refreshes (Magical Mallet, Reload, Durendal): "shuffle your entire hand into
  // the Deck"; the draw after it is "that many" (MOVED_N).
  if (/^(?:shuffle|return) (?:your entire hand|all cards in your hand) (?:in)?to (?:the|your) Deck$/i.test(c)) return { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: true, upTo: false }, to: 'deck' };
  if ((m = c.match(/^(?:shuffle|return) (.+?) from your hand (?:in)?to (?:the|your) Deck$/i))) {
    const which = parseWhich(m[1]);
    return which && !which.all && !which.upTo ? { do: 'move', pick: { from: ['hand'], side: 'mine', filter: which.filter, n: which.n, all: false, upTo: false }, to: 'deck' } : null;
  }
  // The Gladiator Beasts: "shuffle it into the Deck"; "return this card to the hand": this card, from the field.
  if (/^(?:shuffle|return) (?:this (?:face-up )?card|it) (?:in)?to (?:the|your) Deck$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'deck' };
  if (/^return (?:this (?:face-up )?card|it) to (?:the|your) hand$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'hand' };
  // "place this card on the top of your Deck" (Axe of Despair, Sword of Deep-Seated): from where it is now.
  if (/^(?:place|put|return) (?:this card|it) (?:on|to) (?:the )?top of (?:your|its owner's|the) Deck$/i.test(c)) {
    return { do: 'move', pick: selfPick('this card'), to: 'deck', top: true };
  }
  // "equip that target to this card (max. 1)" (Thousand-Eyes Restrict, Relinquished, Destiny HERO
  // - Plasma): the monster goes to your Spell & Trap Zone as an equip of this card (equipMonster).
  // "equip them to this card" (Sea Lancer: any number of your banished Fish, Sea Serpent and Aqua
  // monsters); "(max. 1)": only while it has none equipped this way.
  if ((m = c.match(/^equip (?:that target|it|that monster|them|those targets|those monsters) to this card(\s*\(max\.? 1\))?$/i))) {
    const zones = ['monsters', 'graveyard', 'banished'];
    return target && target.from.every((z) => zones.includes(z)) && (target.filter.kind === 'monster' || target.from.every((z) => z === 'monsters'))
      ? { do: 'equipTo', pick: { ...target, target: true }, max1: !!m[1] || (target.n === 1 && !target.upTo && target.from.every((z) => z === 'monsters')) } : null;
  }
  // The monster this card battled (BATTLED): "Place that monster on the top of the Deck" (Legendary
  // Jujitsu Master), "Negate the effects of that monster" (Armed Sea Hunter), "That attack target
  // loses 500 ATK until the end of this turn" (Rocket Warrior).
  // Ehren, Lightsworn Monk: "Shuffle that monster into the Deck"; Neo-Spacian Grand Mole: "return both
  // the opponent's monster and this card to the hand".
  // During damage calculation (Arcana Force XIV - Temperance, Shield Warrior, Number 54: Lion
  // Heart): changes to this battle's result (do: 'battleMod', duel.pendingAttack.modifiers).
  if (/^(?:shuffle|return) ⟦battled⟧ (?:in)?to (?:the|its owner's) Deck$/i.test(c)) return { do: 'move', pick: battledPick(), to: 'deck' };
  if (/^return ⟦battled⟧ to the hand along with this card$/i.test(c)) return [{ do: 'move', pick: battledPick(), to: 'hand' }, { do: 'move', pick: selfPick('this card'), to: 'hand' }];
  if (/^(?:return|place) ⟦battled⟧ (?:to|on) the top of (?:the|its owner's) Deck$/i.test(c)) return { do: 'move', pick: battledPick(), to: 'deck', top: true };
  if (/^negate the effects of ⟦battled⟧\s*(?:\(including in the (?:GY|Graveyard)\))?$/i.test(c)) return { do: 'negate', pick: { ...battledPick(), filter: { kind: 'monster', faceUp: true } } };
  if ((m = c.match(/^⟦battled⟧ (loses|gains) (\d+) (ATK and DEF|ATK|DEF) until the end of (?:this|the) turn$/i))) {
    const n = Number(m[2]) * (/loses/i.test(m[1]) ? -1 : 1);
    return { do: 'stats', pick: { ...battledPick(), filter: { kind: 'monster', faceUp: true } }, atk: /ATK/.test(m[3]) ? n : 0, def: /DEF/.test(m[3]) ? n : 0, until: 'turn' };
  }
  // The Winged Dragon of Ra: "pay LP so that you only have 100 left; this card gains ATK/DEF equal
  // to the amount of LP paid" (rewritten into one clause): card.gained, while it's face-up.
  if ((m = c.match(/^pay LP down to (\d+) and this card gains that much ATK and DEF$/i))) return { do: 'lp', who: 'me', amount: 'toLeave', keep: Number(m[1]), gainSelf: true };
  // "(but) it is unaffected by the effects of other Spells/Traps" (Forbidden Lance), "it is
  // unaffected by other card effects this turn" (Divine Dragon Knight Felgrand).
  if ((m = c.match(/^(?:but )?(?:it|that target|that monster)? ?is unaffected by (?:the effects of )?other (Spells?\/Traps?|Spell\/Trap Cards?|card|Spell|Trap)(?: effects| Cards)?(?: this turn)?$/i))) {
    if (!target || !target.from.every((z) => z === 'monsters')) return null;
    const kinds = /^card/i.test(m[1]) ? ['spell', 'trap', 'monster'] : /Spell\/Trap|Spells\/Traps/i.test(m[1]) ? ['spell', 'trap'] : [/Trap/i.test(m[1]) ? 'trap' : 'spell'];
    return { do: 'unaffected', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } }, kinds };
  }
  // "return that target to the top of the Deck" (Crystal Beast Cobalt Eagle)
  if ((m = c.match(/^(?:return|place) (?:that target|it|that card|that monster) (?:to|on) the top of (?:the|its owner's|your) Deck$/i))) {
    return target ? { do: 'move', pick: { ...target, target: true }, to: 'deck', top: true } : null;
  }
  // Gravekeeper's Ambusher, Red Dragon Ninja: "place that target on the bottom of their Deck".
  if ((m = c.match(/^(?:return|place) (?:that target|it|that card|those targets|them) (?:to|on) the bottom of (?:the|its owner's|their|your|the owner's) Deck$/i))) {
    return target ? { do: 'move', pick: { ...target, target: true }, to: 'deck', bottom: true } : null;
  }
  // De-Fusion, De-Synchro: "return that target to the Extra Deck, then, if all the Fusion Materials
  // that were used for its Fusion Summon are in your GY, you can Special Summon all of them". The
  // monster remembers its materials (card.materialsUsed); summonMaterials brings them back.
  if ((m = c.match(/^return (?:that target|it) to the Extra Deck(?:, then, if all (?:of )?the (?:Fusion Materials|monsters) that were used for (?:its (Fusion|Synchro) Summon|the (Fusion|Synchro) Summon of that monster) are in your (?:GY|Graveyard), you can Special Summon all of them)?$/i))) {
    if (!target || !target.from.every((z) => z === 'monsters')) return null;
    const back = { do: 'move', pick: { ...target, target: true }, to: 'deck' };
    const kind = (m[1] || m[2] || '').toLowerCase();
    return kind ? [back, { do: 'summonMaterials', kind, optional: true }] : back;
  }
  // "shuffle all 5 into the Deck" (Pot of Avarice) — only for targets
  if ((m = c.match(/^shuffle (?:all \d+|them|those targets|that target|it) into (?:the|your|its owner's) Deck$/i))) {
    return target ? { do: 'move', pick: { ...target, target: true }, to: 'deck' } : null;
  }
  // "attach it to this card as material" (Number 101: Silent Honor ARK): the target goes under
  // this card (card.xyzMaterials); its own materials go to the graveyard.
  // Number C9: Chaos Dyson Sphere: "attach ⟦battled⟧ to this card as a face-up Xyz Material".
  if (/^attach ⟦battled⟧ to this card as (?:an? )?(?:face-up )?(?:Xyz )?Materials?$/i.test(c)) return { do: 'attach', pick: battledPick() };
  // Number 9: Dyson Sphere: "attach those targets to this card as Xyz Materials" (from the GY too).
  if ((m = c.match(/^attach (?:it|that target|that monster|those targets|those monsters) to this card as (?:an? )?(?:face-up )?(?:Xyz )?Materials?$/i))) {
    return target && target.from.every((z) => ['monsters', 'graveyard', 'hand'].includes(z)) ? { do: 'attach', pick: { ...target, target: true } } : null;
  }
  // Number 47: Nightmare Shark: "attach 1 Level 3 WATER monster from your hand or your side of the
  // field to this card as an Xyz Material".
  if ((m = c.match(/^attach (.+?) to this card as (?:an? )?(?:face-up )?(?:Xyz )?Materials?$/i)) && !/^(?:it|that|those|this card)\b/i.test(m[1])) {
    const pick = pickOf(m[1]);
    return pick && pick.side === 'mine' && pick.from.every((z) => ['monsters', 'graveyard', 'hand'].includes(z)) && !pick.all ? { do: 'attach', pick } : null;
  }
  // Overlay Regen: "Target 1 face-up Xyz Monster on the field; attach this card to it as an Xyz
  // Material" (this card goes under that monster: step.attachSelf).
  if (/^attach this card to (?:it|that target|that monster|the target) as (?:an? )?(?:face-up )?(?:Xyz )?Materials?$/i.test(c)) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'attach', pick: { ...target, target: true }, attachSelf: true } : null;
  }
  // "your opponent takes no further damage this turn" (Evilswarm Exciton Knight): a reminder;
  // the player keeps to it.
  if (/^your opponent takes no (?:further )?damage (?:for the rest of )?this turn$/i.test(c)) return { do: 'remind', text: 'Your opponent takes no further damage this turn' };
  // Shien's Spy: "give control of that target to your opponent until the End Phase of this turn".
  if ((m = c.match(/^give control of (?:it|that target|that monster|the selected monster) to your opponent(,? until the End Phase(?: of this turn)?)?$/i))) {
    return target && target.side === 'mine' && target.from.every((z) => z === 'monsters') ? { do: 'move', pick: { ...target, target: true }, to: 'field', give: true, ...(m[1] ? { untilEndPhase: true } : {}) } : null;
  }
  // Owner's Seal.
  if (/^return control of all monsters on the field to their (?:original )?owners$/i.test(c)) return { do: 'returnControl' };
  // "take control of that monster" (Number 11: Big Eye): it moves to your field as it is.
  // Hieratic Dragon of Eset: "the Levels of all face-up "Hieratic" monsters currently on the field
  // become the Level of that monster, until the End Phase" (card.levelNow, until the End Phase).
  if ((m = c.match(/^the Levels of all (face-up )?(.+?) monsters (?:currently )?on the field become the Level of (?:that monster|that target|the target),? until the End Phase$/i))) {
    const which = parseWhich(`${m[2]} monster`);
    if (!which || !target || !target.from.every((z) => z === 'monsters')) return null;
    return { do: 'level', pick: { ...target, target: true }, of: which.filter, ofWords: `${m[1] || ''}${m[2]}`.trim() };
  }
  // Feedback Warrior: "it becomes Level 3"; Harmonic Waves: "it becomes Level 4 until the End
  // Phase"; Key Man the Key Warrior: "make this card Level 3 until the End Phase" (card.levelNow).
  if ((m = c.match(/^(?:it|that target|that monster) becomes Level (\d+)(,? until the End Phase)?$/i))) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'level', pick: { ...target, target: true }, set: Number(m[1]), ...(m[2] ? { untilEndPhase: true } : {}) } : null;
  }
  // Risebell, Mystic Macrocarpa Seed: "increase its Level by 1"; Wind-Up Shark: "Increase this
  // card's Level by 1, until the End Phase"; Galaxy Wizard: "... until the end of this turn"
  // (card.levelNow; never below 1).
  if ((m = c.match(/^(increase|reduce|decrease|lower|raise) (its|that target's|that monster's|this card's) Level by (\d+)(,? until the (?:End Phase|end of this turn))?$/i))) {
    const by = Number(m[3]) * (/^(?:increase|raise)$/i.test(m[1]) ? 1 : -1);
    const self = /^this card's$/i.test(m[2]);
    if (!self && !(target && target.from.every((z) => z === 'monsters'))) return null;
    return { do: 'level', pick: self ? selfPick('this card') : { ...target, target: true }, by, ...(m[4] ? { untilEndPhase: true } : {}) };
  }
  // Vanadis of the Nordic Ascendant, The Agent of Entropy: "this card's Level becomes the Level of that
  // monster(, until the end of this turn)": the card chosen just before (withCount: step.levelOfLast).
  if ((m = c.match(/^this card's Level becomes the Level of (?:that monster|the monster sent to the (?:GY|Graveyard)(?: by this effect)?|that card)(,? until the (?:End Phase|end of this turn))?$/i))) return { do: 'level', pick: selfPick('this card'), set: 1, levelOfLast: true, ...(m[1] ? { untilEndPhase: true } : {}) };
  if ((m = c.match(/^make this card Level (\d+)(,? until the End Phase)?$/i))) return { do: 'level', pick: selfPick('this card'), set: Number(m[1]), ...(m[2] ? { untilEndPhase: true } : {}) };
  // "until the End Phase" (Enemy Controller, Brain Control): it goes back in the End Phase
  // (server/src/rules.js). "while this card is face-up" is left to the player.
  // Mind Control: "until the End Phase, take control of that target, but it cannot declare an
  // attack or be Tributed" (card.noAttackTurn, card.noTributeTurn).
  if ((m = c.match(/^until the End Phase, take control of (.+?)(, but it cannot declare an attack or be Tributed)?$/i))) {
    const step = clause(`take control of ${m[1]} until the End Phase`, target);
    return step && !Array.isArray(step) ? { ...step, ...(m[2] ? { noAttack: true, noTribute: true } : {}) } : null;
  }
  // The Charmers: "take control of that target while this card is face-up on the field", "Take
  // control of 1 DARK monster your opponent controls, while this card remains face-up on the field"
  // (card.controlWhile: back to its owner once this card isn't face-up on that field, server rule);
  // Dragon Manipulator: "Take control of 1 face-up Dragon-Type monster on your opponent's side of the
  // field until the end of the End Phase" (no target).
  if ((m = c.match(/^while this card is face-up on the field, take control of (.+)$/i))) {
    const step = clause(`take control of ${m[1]}`, target);
    return step && !Array.isArray(step) && step.control ? { ...step, whileFaceUp: true } : null;
  }
  if ((m = c.match(/^take control of (.+)$/i))) {
    let what = m[1];
    const whileUp = what.match(/^(.+?),? while this card (?:is|remains) face-up on the field$/i);
    if (whileUp) what = whileUp[1];
    const until = what.match(/^(.+?),? until the (?:End Phase(?: of this turn| of your turn)?|end of (?:this turn|the End Phase|the turn(?: that this card's effect is activated)?))$/i);
    if (until) what = until[1];
    const extra = { ...(until ? { untilEndPhase: true } : {}), ...(whileUp ? { whileFaceUp: true } : {}) };
    if (/^(?:it|that monster|that target|the target)$/i.test(what)) {
      return target && target.side === 'theirs' && target.from.every((z) => z === 'monsters') ? { do: 'move', pick: { ...target, target: true }, to: 'field', control: true, position: 'keep', ...extra } : null;
    }
    // Possessed Dark Soul: "all face-up Level 3 or lower monsters your opponent currently controls".
    const pick = pickOf(what.replace(/\bon your opponent's side of the field$/i, 'your opponent controls').replace(/\byour opponent currently controls$/i, 'your opponent controls'));
    return pick && pick.side === 'theirs' && pick.from.every((z) => z === 'monsters') && !pick.upTo ? { do: 'move', pick, to: 'field', control: true, position: 'keep', ...extra } : null;
  }
  // Number 9: Dyson Sphere: "this card can attack your opponent directly this turn"; Number 82:
  // "this turn, this card can attack your opponent directly, but other monsters cannot attack"
  // (card.directTurn, read by attacksDirectly in restrictions.js; the rest is left to the player).
  if ((m = c.match(/^(?:this turn, )?(this card|that monster|it|that target) can attack (?:your opponent )?directly(?: this turn)?(?:,? but other monsters cannot attack)?$/i))) {
    if (/^this card$/i.test(m[1])) return { do: 'attackDirect', pick: selfPick('this card') };
    return target && target.from.every((z) => z === 'monsters') ? { do: 'attackDirect', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } } } : null;
  }
  // Daigusto Phoenix: "this turn, it can attack twice during each Battle Phase" (card.attackTwiceTurn,
  // read by attacksAllowed in restrictions.js).
  // Kachi Kochi Dragon: "this card can make a second attack in a row" (the same: one more attack).
  // Trident Dragion: "for each destroyed card, this card gains 1 additional attack during each
  // Battle Phase this turn" (step.extraOfLast: as many more attacks as cards the step before moved).
  if (/^for each (?:destroyed card|card destroyed), this card gains 1 additional attack during each Battle Phase this turn$/i.test(c)) return { do: 'attackTwice', pick: selfPick('this card'), extraOfLast: true };
  // (Every Battle Phase, not just this turn's: a rule of the card's own, restrictions.js attacksAllowed.)
  if (/^this card can attack twice during (?:each|the same) Battle Phase$/i.test(c)) return null;
  if (/^(?:this turn, )?this card can (?:attack twice|make a second attack(?: in a row)?)(?: during each Battle Phase)?(?: this turn)?$/i.test(c)) return { do: 'attackTwice', pick: selfPick('this card') };
  if (/^(?:this turn, )?(?:it|that target|that monster) can (?:attack twice|make a second attack) during each Battle Phase(?: this turn)?$/i.test(c)) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'attackTwice', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } } } : null;
  }
  // "negate the effects of that face-up monster your opponent controls, until the end of this
  // turn" (Effect Veiler), "negate its effects until the end of this turn" (Breakthrough Skill),
  // "negate that target's effects": card.negated (see isNegated).
  if ((m = c.match(/^(?:negate (?:the effects of (?:that face-up monster|that monster|that target|it)(?: your opponent controls)?|(?:its|that target's|that monster's|the target's) effects)|(?:that face-up monster|that target|that monster|it)(?: your opponent controls)? has its effects negated)(,? until the end of (?:this|the) turn|,? until the End Phase)?$/i))) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'negate', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } }, untilEndOfTurn: !!m[1] } : null;
  }
  // Fiendish Chain: "that face-up monster cannot attack" while it's on the field (card.chainedNoAttack:
  // the card that stops it; read by the battle rules in restrictions.js).
  if (/^(?:that face-up monster|that target|that monster|it) (?:cannot|can't) attack$/i.test(c)) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'noAttackWhile', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } } } : null;
  }
  // "inflict 500 damage to its controller" after a target on one side of the field.
  if ((m = c.match(/^inflict (\d+) damage to (?:its|that target's|that card's|that monster's) controller$/i))) {
    if (!target) return null;
    // Stamping Destruction: a target on either side; whoever controlled it (withCount, at the time).
    if (!['mine', 'theirs'].includes(target.side)) return { do: 'lp', who: 'controllerOfLast', amount: -Number(m[1]) };
    return { do: 'lp', who: target.side === 'mine' ? 'me' : 'opponent', amount: -Number(m[1]) };
  }
  // Thor, Lord of the Aesir: "negate the effects of all face-up monsters your opponent controls,
  // until the end of this turn" (each of them, no target).
  if ((m = c.match(/^negate the effects of (all (?:other )?face-up (?:Effect |Xyz |Synchro |Fusion |Ritual )?Monsters (?:your opponent controls|you control|on the field))(,? until the end of this turn)?$/i))) {
    const which = pickOf(m[1]);
    return which && which.all && which.from.every((z) => z === 'monsters') ? { do: 'negate', pick: { ...which, filter: { ...which.filter, faceUp: true } }, untilEndOfTurn: !!m[2] } : null;
  }
  // Number 85: Crazy Box: "Negate the effects of 1 face-up card on the field until the end of this
  // turn" (no target: chosen as it resolves).
  if ((m = c.match(/^negate the effects of (1 face-up (?:card|monster|Spell\/Trap|Spell|Trap)(?: Card)? (?:on the field|your opponent controls|you control))(,? until the end of this turn)?$/i))) {
    const which = pickOf(m[1]);
    return which && !which.all && which.n === 1 && which.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'negate', pick: { ...which, filter: { ...which.filter, faceUp: true } }, untilEndOfTurn: !!m[2] } : null;
  }
  // Divine Dragon Knight Felgrand: "this turn, its effects are negated" (until the end of this turn).
  if (/^this turn, (?:its|that target's|that monster's) effects are negated$/i.test(c)) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'negate', pick: { ...target, target: true, filter: { ...target.filter, faceUp: true } }, untilEndOfTurn: true } : null;
  }
  // "change that target to face-down Defense Position"
  // "change this card to face-down Defense Position" (Stealth Bird), "flip this card into
  // face-down Defense Position" (Medusa Worm).
  // Maiden with Eyes of Blue: "change the battle position of this card" (Attack <-> Defense).
  if (/^change (?:the battle position of this card|this card's battle position)$/i.test(c)) return { do: 'position', pick: selfPick('this card'), to: 'other' };
  if ((m = c.match(/^(?:change|flip) this card (?:to|into) (face-down Defense|face-up Defense|face-up Attack|Defense|Attack) Position$/i))) {
    const to = /face-down/i.test(m[1]) ? 'set' : /Defense/i.test(m[1]) ? 'defense' : 'attack';
    return { do: 'position', pick: selfPick('this card'), to };
  }
  // "change that target's battle position" (Avenging Knight Parshath): Attack <-> Defense, a
  // face-down monster to face-up Attack Position.
  if ((m = c.match(/^change (that target's|its|that monster's|the battle position of that target|the battle position of that monster)(?: battle position)?$/i))) {
    return target && target.from.every((z) => z === 'monsters') ? { do: 'position', pick: { ...target, target: true }, to: 'other' } : null;
  }
  // VWXYZ-Dragon Catapult Cannon: the monster it battled (the attack's target).
  if (/^change the battle position of ⟦battled⟧$/i.test(c)) return { do: 'position', pick: battledPick(), to: 'other' };
  // Aqua Spirit: "change the battle position of 1 of your opponent's face-up Monster Cards".
  if ((m = c.match(/^change the battle position of (\d|one) of your opponent's face-up Monster Cards$/i))) {
    return { do: 'position', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster', faceUp: true }, n: NUMBERS[m[1].toLowerCase()] || 1, all: false, upTo: false }, to: 'other' };
  }
  // Zero Gravity: "Change the battle positions of all face-up monsters on the field".
  if ((m = c.match(/^change the battle positions? of ((?:all|1|\d) .+)$/i)) && !PRONOUN.test(m[1])) {
    const pick = pickOf(m[1]);
    return pick && pick.from.every((z) => z === 'monsters') ? { do: 'position', pick, to: 'other' } : null;
  }
  if ((m = c.match(/^change (.+?) to (face-down Defense|face-up Defense|face-up Attack|Defense|Attack) Position$/i))) {
    const to = /face-down/i.test(m[2]) ? 'set' : /Defense/i.test(m[2]) ? 'defense' : 'attack';
    // Ganbara Knight: "change it to Defense Position" with nothing targeted: this card.
    if (/^it$/i.test(m[1]) && !target) return { do: 'position', pick: selfPick('this card'), to };
    if (PRONOUN.test(m[1])) return target && target.from.every((z) => z === 'monsters') ? { do: 'position', pick: { ...target, target: true }, to } : null;
    const pick = pickOf(m[1]);
    return pick && pick.from.every((z) => z === 'monsters') ? { do: 'position', pick, to } : null;
  }
  return null;
}

// What a Fusion Monster's first line asks for: '"Dark Magician" + "Buster Blader"' is 2 monsters,
// '2+ "Elemental HERO" monsters' 2 or more. { text, count, upTo }
export function fusionMaterials(card) {
  const line = String((card && card.desc) || '').split(/\r?\n/)[0].trim();
  const any = line.match(/Must be Fusion Summoned using any (\d+) ((?:"[^"]+"(?:, or |, | or )?)+ monsters)/i);
  if (any) return { text: `${any[1]} ${any[2]}`, count: Number(any[1]), upTo: false };
  if (!/\+|\d\+/.test(line)) return { text: 'its Fusion Materials', count: 2, upTo: true };
  let count = 0;
  for (const term of line.split(/\s+\+\s+/)) count += Number((term.match(/^(\d+)/) || [0, 1])[1]);
  return { text: line, count: Math.max(2, count), upTo: /\d\+/.test(line) };
}

// Elemental HERO Divine Neos: "using any 5 "Neos", "Neo Space", "Neo-Spacian", or "HERO" monsters, including at least 1
// "Neos" or "Neo Space" monster, 1 "Neo-Spacian" monster, and 1 "HERO" monster": what's wrong with these, or null.
// One monster counts for one of the three only.
const DIVINE = [['Neos', 'Neo Space'], ['Neo-Spacian'], ['HERO']];
// Old spellings on a Fusion Monster's first line.
const MATERIAL_NAMES = { 'Elemental Hero Neos': 'Elemental HERO Neos' };
// Its materials, one term each: { name } or { filter }; more: the term that may be used any number of times ("1+");
// sameName: they share a name (Pair Cycroid). null if the line can't be read, so nothing is stopped.
export function fusionTerms(card) {
  const line = String((card && card.desc) || '').split(/\r?\n/)[0].trim();
  if (!/\s\+\s|^\d/.test(line)) return null;
  const terms = [];
  let more = null, sameName = false;
  for (const raw of line.split(/\s+\+\s+/)) {
    let t = raw.trim();
    const named = t.match(/^(?:(\d+) )?"([^"]+)"$/);
    if (named) { for (let k = 0; k < Number(named[1] || 1); k++) terms.push({ name: MATERIAL_NAMES[named[2]] || named[2] }); continue; }
    const many = /^\d+(?:\+| or more)/i.test(t), nonEffect = /\bnon-Effect\b/i.test(t);
    if (/ with the same name$/i.test(t)) { sameName = true; t = t.replace(/ with the same name$/i, ''); }
    const which = parseWhich(t.replace(/^(\d+)(?:\+| or more)/i, '$1').replace(/\bnon-Effect /i, '').replace(/^(?!\d)/, '1 '));
    if (!which || !which.n || which.all || which.upTo) return null;
    const term = { filter: { ...which.filter, kind: 'monster' }, ...(nonEffect ? { nonEffect: true } : {}) };
    for (let k = 0; k < which.n; k++) terms.push(term);
    if (many) more = term;
  }
  return { terms, more, sameName };
}
const fitsTerm = (m, t) => (t.name ? matchesFilter(m, { named: t.name, exactName: true, kind: 'monster' }) : matchesFilter(m, t.filter) && !(t.nonEffect && isEffectMonster(m)));
// King of the Swamp: "a substitute for any 1 Fusion Material whose name is specifically listed on the Fusion Monster
// Card, but the other Fusion Material(s) must be correct." Older cards: "You can substitute this card for any 1 Fusion
// Material Monster", which also only stands in for a named one.
const SUBSTITUTE = /\bsubstitute (?:this card )?for any 1 Fusion[ -]Material\b/i;
const isSubstitute = (m) => SUBSTITUTE.test((m && m.desc) || '');
// Whether these materials fill every term, each monster counted once. exact: none may be left over.
function fillsTerms({ terms, more, sameName }, materials, exact) {
  if (sameName) return materials.some((m) => { const same = materials.filter((x) => x.name === m.name && fitsTerm(x, terms[0])); return same.length >= terms.length && (!exact || same.length === materials.length); });
  const go = (k, left, spare) => {
    if (k === terms.length) return !exact || !left.length || (!!more && left.every((m) => fitsTerm(m, more)));
    return left.some((m, i) => (fitsTerm(m, terms[k]) && go(k + 1, left.filter((_, j) => j !== i), spare))
      || (spare && !!terms[k].name && isSubstitute(m) && go(k + 1, left.filter((_, j) => j !== i), false)));
  };
  return go(0, materials, true);
}
// The monsters that could be one of its materials (all of them if its line can't be read).
export function mayBeMaterial(card, m) {
  if (card && card.name === 'Elemental HERO Divine Neos') return DIVINE.flat().some((named) => matchesFilter(m, { named }));
  const read = fusionTerms(card);
  return !read || read.terms.some((t) => fitsTerm(m, t) || (!!t.name && isSubstitute(m)));
}
// Whether its materials can be found among these monsters.
export function canFuse(card, pool) {
  const read = card && card.name !== 'Elemental HERO Divine Neos' ? fusionTerms(card) : null;
  return !read || fillsTerms(read, pool.filter((m) => mayBeMaterial(card, m)), false);
}
export function fusionProblem(card, materials) {
  if (!card) return null;
  if (card.name !== 'Elemental HERO Divine Neos') {
    const read = fusionTerms(card);
    return !read || fillsTerms(read, materials, true) ? null : `${card.name}'s Fusion Materials are ${fusionMaterials(card).text}.`;
  }
  const is = (m, names) => names.some((named) => matchesFilter(m, { named }));
  if (materials.length !== 5 || materials.some((m) => !is(m, DIVINE.flat()))) return `${card.name} needs 5 "Neos", "Neo Space", "Neo-Spacian" or "HERO" monsters.`;
  const fits = (k, left) => k === DIVINE.length || left.some((m, i) => is(m, DIVINE[k]) && fits(k + 1, left.filter((_, j) => j !== i)));
  return fits(0, materials) ? null : `${card.name} needs at least 1 "Neos" or "Neo Space" monster, 1 "Neo-Spacian" monster and 1 "HERO" monster among its materials.`;
}

// "Target 1 Spell/Trap on the field" -> the pick the next clause refers to.
// Two targets named in turn (targetOf's ordered pair): a clause about "the first target" or "the
// second target" is read with that one as its target. useTarget false: the clause names neither.
function ofTwoTargets(raw, target) {
  if (!target || !target.ordered) return { text: raw, useTarget: target };
  if (/^destroy (?:them|those targets|both)$/i.test(raw)) return { text: raw, useTarget: target };
  const which = /\bthe first target\b/i.test(raw) ? 0 : /\bthe second target\b/i.test(raw) ? 1 : -1;
  if (which < 0) return { text: raw, useTarget: false };
  return { text: raw.replace(/\bthe (?:first|second) target\b/gi, 'that target'), useTarget: target.both[which] };
}
function targetOf(raw) {
  const m = raw.replace(/^(?:you can|then)\s+/i, '').match(/^(?:target|activate (?:this card )?by targeting|select) (.+?)$/i);
  if (!m) return null;
  if (/^(?:the|that) attacking monster$/i.test(m[1])) return attackerPick();
  const two = m[1].match(/^(1 (?:card|monster) you control) and (1 (?:card|monster) your opponent controls)$/i);
  if (two) {
    const a = pickOf(two[1], null), b = pickOf(two[2], null);
    return a && b ? { ...a, both: [a, b] } : null;
  }
  // Mystic Box: "Target 1 monster your opponent controls and 1 monster you control; destroy the first
  // target, then give control of the second target to your opponent": two targets, each named after.
  const pair = m[1].match(/^(1 .+?) and (1 .+)$/i);
  if (pair) {
    const a = pickOf(pair[1], null), b = pickOf(pair[2], null);
    if (a && b) return { ...a, both: [a, b], ordered: true };
  }
  // Armed Dragon LV5: "target 1 monster your opponent controls with ATK less than or equal to the sent
  // monster's ATK" (pick.capLast), Fabled Gallabas: "... this card's ATK" (pick.capSelf).
  { const cap = m[1].match(/^(.+?),? with (?:an )?(ATK|DEF) (?:less than or equal to|equal to or less than|lower than or equal to) (?:(?:that|the) (?:sent|Tributed|discarded|banished) (?:monster|card)'s (ATK|DEF)|this card's(?: (ATK|DEF))?)$/i);
    if (cap) {
      const p = pickOf(cap[1], null) || pickOf(cap[1], { from: ['field'], side: 'either' });
      if (!p) return null;
      const f = { ...p, filter: { ...p.filter, faceUp: true } }; const stat = cap[2].toLowerCase();
      return cap[3] ? { ...f, paid: true, capLast: { stat, of: cap[3].toLowerCase() } } : { ...f, capSelf: { stat, of: (cap[4] || cap[2]).toLowerCase() } };
    } }
  // Apprentice Magician: "Target 1 face-up card on the field that you can place a Spell Counter on".
  const holds = m[1].match(/\s+that you can place an? ([A-Z][\w'-]*(?:[ -][A-Z][\w'-]*)?) Counter on$/);
  if (holds) { const p = pickOf(m[1].slice(0, holds.index), null); return p ? { ...p, filter: { ...p.filter, holdsCounter: holds[1] } } : null; }
  // Blackwing - Silverwind: "Target up to 2 face-up monsters on the field with DEF lower than this
  // card's ATK" (pick.belowSelf, worked out by withCount).
  const below = m[1].match(/^(.+?) with (ATK|DEF) (?:lower|less) than this card's (ATK|DEF)$/i) || m[1].match(/^(.+?) with less (ATK|DEF) than (?:this card)()$/i);
  if (below) { const p = pickOf(below[1], null); return p ? { ...p, belowSelf: { stat: below[2].toLowerCase(), of: (below[3] || below[2]).toLowerCase() } } : null; }
  // "Target 1 Flip Effect Monster in your Graveyard, except this card" (Night Assailant).
  const notSelf = /,?\s+except this card$/i;
  if (notSelf.test(m[1])) { const p = pickOf(m[1].replace(notSelf, ''), null); return p ? { ...p, notSelf: true } : null; }
  // 'Target 2 "roid" monsters in your GY, except "Expressroid"': not a card of that name.
  const except = m[1].match(/,?\s+except\s+"([^"]+)"$/);
  if (except) { const p = pickOf(m[1].slice(0, except.index), null); return p ? { ...p, filter: { ...p.filter, except: except[1] } } : null; }
  // "Target 1 face-up monster" / "target 1 Set Spell/Trap Card", with no place: on the field.
  return pickOf(m[1], null) || (/\b(?:in|from|on|you control|controls|banished)\b/i.test(m[1]) ? null : pickOf(m[1], { from: ['field'], side: 'either' }));
}

// Splits an effect into clauses: "A; B, then C, and if you do, D. E".
// A clause after "and if you do" starts with IF_DONE: its steps only happen if the step before
// did something (step.ifDone; the duel screen and the bot skip it when nothing moved).
const IF_DONE = '⟦ifdone⟧ ';
// Dragon Shrine: "..., then, if that monster in your GY is a Dragon Normal Monster, you can ...":
// the next step only if the card the step before moved matches (step.ifLastIs; the duel screen and
// the bot skip it otherwise).
const IF_LAST = /^⟦iflast:([^⟧]+)⟧\s*/;
function ifLastOf(piece) {
  const m = piece.match(IF_LAST);
  if (!m) return { piece, ifLastIs: null };
  const w = parseWhich(`1 ${m[1]}`);
  return { piece: piece.slice(m[0].length), ifLastIs: w && !w.all && !w.upTo ? w.filter : false };
}
// "You can ..." inside an effect: a ⟦may⟧ bullet, or "..., then you can draw 1 card" after its first
// part. Returns the clause without it and whether it's optional.
const MAY = /^(?:then,?\s+|and\s+|also,?\s+)?you can\s+/i;
function optionalPart(raw, index) {
  const optional = /^⟦may⟧\s*/.test(raw) || (index > 0 && MAY.test(raw));
  const rest = raw.replace(/^⟦may⟧\s*/, '');
  return { raw: optional ? rest.replace(MAY, '') : rest, optional };
}
const markOptional = (step) => (Array.isArray(step) ? step.map((x, i) => (i === 0 ? { ...x, optional: true } : x)) : { ...step, optional: true });

// "You can Tribute this card to target 1 monster on the field" (Exiled Force), "discard 1 card to
// target ...": the cost, then the target.
const splitClauses = (s) => s
  // Number C102: "change that target's ATK to 0"; Bujintei Tsukuyomi: "send your entire hand to the
  // GY (min. 1)"; "discard your entire hand".
  .replace(/\bchange (its|that target's|that monster's|the target's) (ATK and DEF|ATK|DEF) to (\d+)/gi, '$1 $2 becomes $3')
  // Cyber Dragon Drei: 'target 1 "Cyber Dragon" you control' (a name with no "monster" after it).
  .replace(/\b(target (?:1|one) "[^"]+")(?= (?:you control|your opponent controls|on the field)\b)/gi, '$1 monster')
  .replace(/\b(?:send your entire hand to the (?:GY|Graveyard)|discard your entire hand)(?:\s*\(min\. 1\))?/gi, 'Send all cards in your hand to the GY')
  // Legendary Flame Lord: "Remove 3 Spell Counters from this card to destroy all monsters on the
  // field"; Anti-Spell: "Remove 2 Spell Counters on your side of the field to negate ...": the cost first.
  .replace(/^((?:⟦may⟧\s*)?(?:you can )?remove (?:\d+|an?|one|two|three|four|five) (?:[\w'-]+ )?Counters?) on your side of the field\b/i, '$1 from your side of the field')
  .replace(/^((?:⟦may⟧\s*)?(?:you can )?remove (?:\d+|an?|one|two|three|four|five) (?:[\w'-]+ )?Counters? from (?:this card|it|your side of the field|your field|anywhere on the field|a card you control)) to (?=(?:destroy|draw|special summon|negate|add|inflict|target|banish|send|return|gain|change|make|increase|decrease|have)\b)/i, '$1; ')
  // Ally of Justice Decisive Armor: "look at your opponent's hand and send all LIGHT monsters in their
  // hand to the Graveyard": the look, then the rest (their hand is shown with what's chosen from it).
  .replace(/^((?:⟦may⟧\s*)?(?:you can )?)look at (?:their|your opponent's) hand,? (?:and|then) (?=(?:send|discard|banish|destroy|shuffle|return)\b)/i, "$1look at your opponent's hand; ")
  .replace(/\b(all|\d) ([^;]*?) in their hand\b/gi, "$1 $2 in your opponent's hand")
  // Multiply: 'Tribute 1 face-up "Kuriboh"' (a monster you control is face-up).
  .replace(/\b(Tribute (?:1|one|2|two)) face-up ("[^"]+")(?! (?:monsters?|cards?|Monsters?)\b)/gi, '$1 $2')
  .replace(/,\s+to target\s+|(?<=\bmaterials? you control)\s+to target\s+|\s+to target\s+(?=(?:\d|an?|one|two|three|up to)\s)/i, '; target ')
  // Daigusto Phoenix: "detach 1 Xyz Material from this card to target 1 face-up WIND monster";
  // Ice Princess Zereort: "detach 1 Xyz Material from this card, then target 1 face-up monster".
  .replace(/^((?:⟦may⟧\s*)?(?:you can )?detach \S+ (?:Xyz )?materials? from this card)(?: to|, then) target\s+/i, '$1; target ')
  // Number 22: Zombiestein: "detach 1 Xyz Material from this card and send 1 card from your hand to the
  // Graveyard": two costs.
  .replace(/^((?:⟦may⟧\s*)?(?:you can )?detach \S+ (?:Xyz )?materials? from this card) and (?=(?:send|discard|banish|Tribute|pay) )/i, '$1; ').replace(/,? and if (?:you do|it does|they do),?\s+/gi, `; ${IF_DONE}`)
  .replace(/,? then,? if (?:that monster|that card|the sent monster|it)(?: in your (?:GY|Graveyard))? is an? ([^,]+?),\s+(?=you can\b)/gi, '; ⟦iflast:$1⟧ ')
  .split(/;\s*|,? then\s+|,? also,?\s+(?:after that,?\s+)?/i).map((x) => x.trim()).filter(Boolean);

// Adds a clause's steps. An amount "equal to its ATK" needs a card chosen earlier in the effect,
// or the target, which is then chosen first. False if there's no such card.
function addSteps(got, step, target) {
  for (const one of Array.isArray(step) ? step : [step]) {
    if ((one.needsPick || one.levelOfLast || (one.equal && one.equal.of === 'last')) && !got.some((g) => g.pick && !g.pick.self)) {
      if (!target) return false;
      got.push({ do: 'choose', pick: { ...target, target: true } });
    }
    got.push(one);
  }
  return true;
}

const unmark = (s) => s.replace(/\s*⟨[a-z]*⟩/g, '');

// Where a card has to be for this effect to be used: 'hand', 'monsters' (face-up on the field),
// 'spelltraps', 'graveyard' or 'banished'. Spells and Traps are used on the field (activating
// one from the hand puts it there first), monsters on the field unless the text says otherwise.
const IN_GY = /\bthis card from your hand or (?:GY|Graveyard)|\bthis card is in (?:your|the) (?:GY|Graveyard)|\bthis card is in your hand (?:or|and\/or) (?:GY|Graveyard)|\bthis card from (?:your|the) (?:GY|Graveyard)|\bthis (?:face-up )?card(?: you control)? is (?:sent|destroyed|discarded|Tributed)\b|\bthis card in your (?:GY|Graveyard)|\bsent from the field to the (?:GY|Graveyard)/i;
// "When this card is X, (you can) do Y." (see parseActions).
const OLD_LEFT = /(^|\. )((?:When|If) this (?:face-down )?card(?: you control| on the field)? is destroyed(?: and sent to (?:the|your) (?:Graveyard|GY))?(?: by a card effect)?|(?:When|If) this card destroys (?:a|an opponent's) monster by battle(?: and sends it to the (?:Graveyard|GY))?|When this card is destroyed by battle with a [A-Z]+ monster and sent to the Graveyard), (inflict|add|Special Summon|select|draw)\b(?![^.]*:)/g;
const OLD_TRIGGER = /(^|\. )((?:When|If) this card is (?:(?:Normal |Special |Tribute |Flip |Synchro |Fusion |Xyz |Ritual )?Summoned|Normal Summoned or flipped face-up|Normal or Flip Summoned|flipped face-up|removed from play|banished|destroyed(?: by battle)?(?: and sent to (?:the|your) (?:Graveyard|GY)(?: by battle| as a result of battle)?)?|sent (?:directly )?(?:from (?:the field|your hand|the hand|your side of the field) )?to (?:the|your) (?:Graveyard|GY)(?: as a result of battle| by battle)?)), (?!it is changed\b|(?:destroy|banish) (?:that monster|the equipped monster|that target|the target|it)\b)(you can )?([a-z])(?![^.]*:)/g;
const IN_HAND = /\bthis card is in your hand|\bthis card from your hand|\bdiscard this card|\breveal this card\b|\bsend this card from your hand/i;
function usedFrom(sentence, card) {
  const from = new Set();
  const marker = (sentence.match(/⟨([a-z]*)⟩/) || [])[1] || '';
  if (marker.includes('hand') || IN_HAND.test(sentence)) from.add('hand');
  if (marker.includes('gy') || IN_GY.test(sentence)) from.add('graveyard');
  if (/\bthis card is banished|\bthis card from your banished/i.test(sentence)) from.add('banished');
  if (!from.size) from.add(/Spell|Trap/.test(card.type || '') ? 'spelltraps' : 'monsters');
  return [...from];
}

// The effects of a card that can be used where it is now (zone as in usedFrom).
// "During your opponent's Main Phase (Quick Effect):", "During your Standby Phase:": when the
// effect can be used. { turn: 'mine' | 'opponent' | null (either), phases: [...] | null (any) }.
const PHASE_WORDS = { 'Main Phase': ['main1', 'main2'], 'Main Phase 1': ['main1'], 'Main Phase 2': ['main2'], 'Battle Phase': ['battle'], 'Standby Phase': ['standby'], 'End Phase': ['end'], 'Draw Phase': ['draw'], 'Damage Step': ['battle'] };
export function timingOf(sentence) {
  const s = unmark(sentence || '').replace(/^Once per turn,?\s*/i, '');
  const m = s.match(/^During (your opponent's|your|either player's|each player's) (turn|Main Phase 1|Main Phase 2|Main Phase|Battle Phase|Standby Phase|End Phase|Draw Phase|Damage Step)\b(?! or)/i);
  if (!m) return null;
  const turn = /opponent/i.test(m[1]) ? 'opponent' : /^your$/i.test(m[1]) ? 'mine' : null;
  const key = Object.keys(PHASE_WORDS).find((k) => k.toLowerCase() === m[2].toLowerCase());
  const phases = key ? PHASE_WORDS[key] : null;
  if (!turn && !phases) return null;
  return { turn, phases };
}
// When a Spell or Trap can be activated (2014 rules), or why not now: from: 'hand' or 'field'
// (a set card). Traps: either player's turn, not the turn they were set (Temple of the Kings
// aside). Quick-Play Spells: from the hand only in your own turn; set, in either turn but not
// the turn they were set. Other Spells: only in your own Main Phase.
export function activationTimingProblem(card, { from, duel, me, temple = false }) {
  if (!card || !duel || !duel.turnPlayer || /Monster/.test(card.type || '')) return null;
  const mine = duel.turnPlayer === me;
  const setThisTurn = from === 'field' && card.setTurn != null && card.setTurn === duel.turn;
  if (/Trap/.test(card.type || '')) return setThisTurn && !temple ? "A Trap Card can't normally be activated the turn it was set." : null;
  if (!/Spell/.test(card.type || '')) return null;
  if (card.race === 'Quick-Play') {
    if (from === 'hand' && !mine) return "A Quick-Play Spell can only be activated from the hand during your own turn. Set it first to use it in your opponent's turn.";
    if (setThisTurn && !mine) return "A set Quick-Play Spell can't be activated in your opponent's turn if it was set this turn.";
    return null;
  }
  const phases = /You can only activate this card during your Standby Phase/i.test(card.desc || '') ? ['standby'] : ['main1', 'main2'];
  if (mine && phases[0] === 'standby' && duel.phase !== 'standby') return `${card.name} can only be activated during your Standby Phase.`;
  if (!mine || !phases.includes(duel.phase)) return `A ${card.race && card.race !== 'Normal' ? `${card.race} ` : ''}Spell Card can only be activated during your own Main Phase.`;
  return null;
}

// What the effect's condition says about this turn (the duel's record, duel.normalSummon and
// duel.did): "if this card was Normal Summoned this turn" (Cardcar D, Kuribandit), "if you did
// not Normal Summon/Set a monster this turn" (Red-Eyes Wyvern), "if you have not Special Summoned
// this turn". Other conditions stay the player's call.
const TURN_NEEDS = [
  [/\bif this card was Normal Summoned this turn\b/i, { selfNormal: true }],
  [/\bif you (?:did not|have not|didn't) Normal Summon(?:\/Set)?(?: or Set)?(?: a monster)? this turn\b/i, { noNormal: true }],
  [/\bif you (?:did not|have not|didn't) Special Summon(?: a monster)? this turn\b/i, { noSpecial: true }],
  [/\bif you have Normal Summoned(?:\/Set)?(?: a monster)? this turn\b/i, { didNormal: true }],
  // Temperance of Prophecy, Justice of Prophecy.
  [/\bif you have activated a "Spellbook" Spell Card previously this turn\b/i, { spellbookSpell: true }],
];
// Trap Dustshoot: "Activate only while your opponent has 4 or more cards in their hand".
const HAND_NEEDS = /^Activate (?:this card )?only (?:while|if|when) your opponent has (\d+) or more cards in their hand\.?$/i;
export const handNeedsOf = (sentence) => { const m = String(sentence || '').match(HAND_NEEDS); return m ? { theirs: Number(m[1]) } : null; };
// Why the hand condition isn't met (theirs: the opponent's board), or null.
// Why an effect this card gains from a material can't be used: it doesn't have that material.
export function materialNeedsProblem(effect, card) {
  const n = effect && effect.materialNeeds;
  if (!n) return null;
  const mats = (card && card.xyzMaterials) || [];
  return mats.some((x) => x && matchesFilter(x, n.filter)) ? null : `This effect needs ${n.text} as an Xyz Material of this card.`;
}
// Bubbleman: no other cards on your field and none in your hand (mine: your board; card: this one).
export function ownNeedsProblem(effect, mine, card, duel, theirs = null) {
  const n = effect && effect.ownNeeds;
  if (!n) return null;
  // Magic Hand: "can only be used once while this card is face-up on the field" (a mark on the card).
  // Worm Linx: only once it was flipped face-up.
  if (n.flipped && !(card && card.flippedTurn != null)) return `${card ? card.name : 'This card'} must have been flipped face-up.`;
  // Skill Prisoner: "except the turn this card was sent to the Graveyard".
  if (n.notSentNow && !ownNeedsProblem({ ownNeeds: { sentNow: true } }, mine, card, duel, theirs)) return `${card ? card.name : 'This card'} can't be used the turn it was sent to the graveyard.`;
  // Silent Swordsman LV5: its player's next Standby Phase after it did battle damage directly.
  if (n.hitDirect && !(card && card.hitDirect != null && duel && duel.turn > card.hitDirect && duel.turn <= card.hitDirect + 2)) return `${card ? card.name : 'This card'} must have inflicted battle damage by a direct attack since your last Standby Phase.`;
  if (n.notMarked && card && card[n.notMarked]) return `${card.name} has already used this effect${n.notMarked === 'plantedOnce' ? ' while in the Graveyard' : ' while face-up on the field'}.`;
  if (n.notSpecialTurn && card && card.specialSummoned && duel && card.summonedTurn === duel.turn) return `${card.name} can't use this effect the turn it's Special Summoned.`;
  // Genex Ally Triarm: the Attribute of a non-Tuner it was Synchro Summoned with (one not recorded is up to the players).
  if (n.madeOf && !((card && card.materialsUsed) || []).some((m) => m && !m.tuner && (m.attribute == null || m.attribute === n.madeOf))) return `${card ? card.name : 'This card'} must have been Synchro Summoned with a ${n.madeOf} non-Tuner monster.`;
  // Number C6: a "Number" monster equipped to it.
  if (n.holdsNumber && !((mine && mine.st) || []).map(cardIn).some((c) => exists(c) && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card) && matchesFilter(c, { named: 'Number' }))) return `${card ? card.name : 'This card'} must have a "Number" monster equipped by its effect.`;
  // Worm Zero: Fusion Summoned with that many monsters of different names.
  if (n.namesUsed) { const names = new Set(((card && card.materialsUsed) || []).map((m) => m && m.name).filter(Boolean)).size; if (names < n.namesUsed) return `${card ? card.name : 'This card'} must have been Fusion Summoned with ${n.namesUsed} or more monsters with different names (it was with ${names}).`; }
  // Trial of the Princesses: what the monster it's equipped to destroyed this turn.
  // Advance Zone, Trial and Tribulation: the monsters its player Tributed this turn (duel.tributed, top-rules.js).
  if (n.tributed) {
    const did = card && duel && duel.tributed && duel.tributed.turn === duel.turn && duel.tributed[card.user], many = did ? (n.tributed.summon ? did.summon : did.any) : 0;
    if (many < n.tributed.count[0] || many > n.tributed.count[1]) return `You Tributed ${many} monster${many === 1 ? '' : 's'} this turn.`;
  }
  // Divine Dragon - Excelion: an effect it gained; Assault Spirits: not yet an Equip Card; Behemoth: how many Tributes.
  // Lineage of Destruction, Inherited Fortune (activated in the turn before), Blasting Fuse.
  if (n.brokeDefense && !(duel && theirs && ['graveyard', 'banishedZone'].some((p) => (theirs[p] || []).some((c) => c && /Monster/.test(c.type || '') && c.left && c.left.turn === duel.turn && c.left.defense && (c.left.battle || c.destroyedTurn === duel.turn))))) return "You haven't destroyed a Defense Position monster your opponent controlled this turn.";
  // Confusion Chaff (duel.directs, top-rules.js).
  if (n.secondDirect && !(duel && duel.directs && duel.directs.turn === duel.turn && duel.directs.n >= 2)) return 'No monster attacked directly before this one.';
  if (n.markAbove && !(card && Number(card[n.markAbove]) > 0)) return 'No Spells were activated after it resolved.';
  if (n.markLast && !(card && duel && card[n.markLast] != null && duel.turn > card[n.markLast] && duel.turn <= card[n.markLast] + 2)) return `${card ? card.name : 'This card'} wasn't activated last turn.`;
  if (n.emptyField && [...((mine && mine.m1) || []), ...((mine && mine.st) || [])].some((s) => exists(cardIn(s)))) return 'You control a card.';
  // Treaty on Uniform Nomenclature: the most face-up monsters sharing a name, except Tokens.
  if (n.sameNames) {
    const names = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && !c.isToken).map((c) => c.name), most = Math.max(0, ...names.map((x) => names.filter((y) => y === x).length));
    if (most !== n.sameNames) return `You don't control exactly ${n.sameNames} face-up monsters with the same name.`;
  }
  if (n.someoneHolds && ![mine, theirs].some((b) => holding(b) >= n.someoneHolds)) return `No player has ${n.someoneHolds} or more cards in their hand and on the field.`;
  if (n.allTributed && !(((card && card.tributes) || []).length && card.tributes.every((t) => matchesFilter(t, n.allTributed)))) return `${card ? card.name : 'This card'} wasn't Tribute Summoned with only such monsters.`;
  if (n.sentNow && !(card && duel && card.wentToGrave && card.wentToGrave.turn === duel.turn) && !(card && duel && card.left && card.left.to === 'graveyard' && card.left.turn === duel.turn)) return `${card ? card.name : 'This card'} wasn't sent to the graveyard this turn.`;
  if (n.lostInBattle && !(duel && ((mine && mine.graveyard) || []).some((c) => c && c.killedBy && c.killedBy.turn === duel.turn && matchesFilter(c, n.lostInBattle)))) return 'No such monster of yours was destroyed by battle this turn.';
  // Mosaic Manticore: Tribute Summoned on your turn before this one.
  if (n.tributedLastTurn && !(card && duel && (card.tributes || []).length && !card.specialSummoned && card.summonedTurn === duel.turn - 2)) return `${card ? card.name : 'This card'} wasn't Tribute Summoned on your last turn.`;
  if (n.columnFull) {
    const i = ((mine && mine.st) || []).findIndex((s) => exists(cardIn(s)) && sameCopy(cardIn(s), card));
    if (!(i >= 1 && i <= 5 && theirs && [mine.m1[i], theirs.m1[6 - i], theirs.st[6 - i]].every((s) => exists(cardIn(s))))) return "Not every zone in this card's column is occupied.";
  }
  if (n.marked && !(card && card[n.marked])) return `${card ? card.name : 'This card'} doesn't have this effect.`;
  if (n.notEquipped && card && card.equippedTo) return `${card.name} is already equipped to a monster.`;
  if (n.tributesNow && !(card && duel && card.summonedTurn === duel.turn && !card.specialSummoned && (card.tributes || []).length === n.tributesNow)) return `${card ? card.name : 'This card'} wasn't Tribute Summoned with ${n.tributesNow} Tribute${n.tributesNow > 1 ? 's' : ''} this turn.`;
  // Maharaghi: marked on your own turn, or on the turn before this one.
  if (n.dezardKills && !(card && Number(card.dezardKills) >= n.dezardKills)) return `${card ? card.name : 'This card'} must have destroyed ${n.dezardKills} monsters by battle.`; // Great Dezard
  if (n.markBefore && !(card && duel && card[n.markBefore] != null && duel.turn > card[n.markBefore] && duel.turn - card[n.markBefore] <= 2)) return `${card ? card.name : 'This card'} wasn't Normal Summoned or flipped face-up since your last Draw Phase.`;
  // Roar of the Earthbound Immortal: such a monster of yours has more ATK than the attacker.
  if (n.beatsAttacker) {
    const live = liveMonsters(mine, theirs), a = duel && duel.pendingAttack;
    const foe = a && live.find((m) => m.side === 'theirs' && isIt(m.card, a.attackerUid || a.attackerId));
    if (!foe || !live.some((m) => m.side === 'mine' && !m.card.set && matchesFilter(m.card, n.beatsAttacker) && m.atk > foe.atk)) return `You must control an "${n.beatsAttacker.named}" monster with more ATK than the attacking monster.`;
  }
  // Vylon Soldier: an Equip Card on it.
  if (n.wearsEquip && !(card && [mine, theirs].some((b) => ((b && b.st) || []).map(cardIn).some((c) => exists(c) && !c.set && c.equippedTo && sameCopy(c.equippedTo, card))))) return `${card ? card.name : 'This card'} has no Equip Card.`;
  if (n.inDefense && !(card && card.defensePosition)) return `${card ? card.name : 'This card'} must be in Defense Position.`;
  if (n.atkMin && !(card && statNow(card, 'atk', duel && duel.turn) >= n.atkMin)) return `${card ? card.name : 'This card'} needs ${n.atkMin} or more ATK.`;
  // "At the start of Main Phase 1": nothing on the field changed since it began but this card itself.
  if (n.startOfMain && duel && duel.did && duel.did.turn === duel.turn && (duel.did.main1 || []).some((k) => !card || k !== copyKey(card))) return `${card ? card.name : 'This card'} can only be used at the start of Main Phase 1.`;
  // Van'Dalgyon: what the Counter Trap negated (duel.lastNegated).
  if (n.negatedKind && !(duel && duel.lastNegated && duel.lastNegated.turn === duel.turn && (duel.lastNegated.links || []).some((l) => l.counterTrap && l.kind === n.negatedKind))) return `The Counter Trap didn't negate a ${n.negatedKind === 'monster' ? "monster's effect" : `${n.negatedKind[0].toUpperCase()}${n.negatedKind.slice(1)} Card`}.`;
  if (n.markNow && !(card && duel && card[n.markNow] === duel.turn)) return `${card ? card.name : 'This card'} wasn't activated this turn.`;
  if (n.hostNamed || n.hostKilled || n.hostAttacked) {
    const to = card && card.equippedTo, host = to && [mine, theirs].flatMap((b) => ((b && b.m1) || []).map(cardIn)).find((c) => exists(c) && sameCopy(c, to));
    if (n.hostAttacked && !(host && duel && host.attackedTurn === duel.turn)) return `The monster equipped with ${card ? card.name : 'this card'} hasn't attacked this turn.`;
    if (n.hostNamed && !(host && host.name === n.hostNamed)) return `${card ? card.name : 'This card'} must be equipped to "${n.hostNamed}".`;
    if (n.hostKilled && !(host && [mine, theirs].some((b) => ((b && b.graveyard) || []).some((c) => c && c.killedBy && c.killedBy.turn === (duel && duel.turn) && sameCopy(c.killedBy, host) && (Number(c.level) || 0) >= n.hostKilled && !/xyz/i.test(c.type || ''))))) return `The equipped monster must have destroyed a Level ${n.hostKilled} or higher monster by battle this turn.`;
  }
  if (n.killed && !((mine && mine.graveyard) || []).some((c) => c && matchesFilter(c, { ...n.killed, killedNow: (duel && duel.turn) || true }))) return 'None of your monsters it counts were destroyed by battle this turn.';
  if (n.killedNamed && !((mine && mine.graveyard) || []).some((c) => c && matchesFilter(c, { kind: 'monster', named: n.killedNamed, killedNow: (duel && duel.turn) || true }))) return `A "${n.killedNamed}" monster of yours must have been destroyed by battle and sent to the graveyard this turn.`;
  if (n.ownHand && card && card.user && ((mine && mine.hand) || []).some((c) => c && c.user && c.user !== card.user)) return `You can't activate ${card.name} while a card your opponent owns is in your hand.`;
  if (n.emptyHand && withoutOne(mine && mine.hand, card).some(Boolean)) return 'You must have no cards in your hand to use this effect.';
  // Elemental HERO Dark Neos: "If this card is not already targeting a monster with its effect".
  if (n.notHolding && card && [mine, theirs].some((b) => ((b && b.m1) || []).map(cardIn).some((c) => exists(c) && c.heldBy && sameCopy(c.heldBy, card)))) return `${card.name} is already targeting a monster with its effect.`;
  // Splendid Rose: only once it has attacked this turn; the Fortune Ladies: up to Level 12.
  // Ape Fighter: only if it did not attack this turn. The B.E.S. ships: with a counter left, or with none.
  // D - Formation; Vylon Sphere, while it's an Equip Card.
  if (n.counters && (Number(card && card.counters) || 0) < n.counters) return `${card ? card.name : 'This card'} needs ${n.counters} or more counters.`;
  if (n.equipped && !(card && card.equippedTo)) return `${card ? card.name : 'This card'} must be equipped to a monster.`;
  if (n.attackedNow === false && card && duel && card.attackedTurn === duel.turn) return `${card.name} attacked this turn.`;
  if (n.holdsCounter != null && !!Number(card && card.counters) !== n.holdsCounter) return `${card ? card.name : 'This card'} must have ${n.holdsCounter ? 'a counter' : 'no counters'} on it.`;
  // Mermail Abyssbalaen: Special Summoned by its own effect.
  if (n.byOwnEffect && !(card && card.byOwnEffect)) return `${card ? card.name : 'This card'} must have been Special Summoned by its own effect.`;
  if (n.attackedNow && !(card && duel && card.attackedTurn === duel.turn)) return `${card ? card.name : 'This card'} must have attacked this turn to use this effect.`;
  if (n.levelBelow && card && levelOf(card) >= n.levelBelow) return `${card.name} is already Level ${levelOf(card)}.`;
  // The Allure Queens: with (or without) a monster equipped to them by their effect; Summoned by the level before.
  if ((n.equipHeld || n.noEquipHeld) && card) {
    const held = [mine, theirs].some((b) => ((b && b.st) || []).map(cardIn).some((c) => exists(c) && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card)));
    if (n.equipHeld && !held) return `${card.name} must have a monster equipped by its effect.`;
    if (n.noEquipHeld && held) return `${card.name} already has a monster equipped by its effect.`;
  }
  // Number 53, Googly-Eyes Drum Dragon: whether it had Xyz Materials when it left the field.
  if (n.hadMaterials != null && !!(((card && card.left && card.left.materials) || []).length) !== n.hadMaterials) return `${card ? card.name : 'This card'} must have had ${n.hadMaterials ? '' : 'no '}Xyz Materials when it was destroyed.`;
  // Dragon Queen of Tragic Endings: in the graveyard, sent there from the field on any turn.
  if (n.cameFromField && !(card && card.left && card.left.from === 'field' && card.left.to === 'graveyard')) return `${card ? card.name : 'This card'} wasn't sent to the graveyard from the field.`;
  // Three of a Kind: that many of your monsters share a name (Tokens don't count).
  if (n.sameNameMine) {
    const names = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && !c.isToken && !/Token/.test(c.type || '')).map((c) => c.nameAs || c.name);
    if (!names.some((x) => names.filter((y) => y === x).length >= n.sameNameMine)) return `You must control ${n.sameNameMine} or more monsters with the same name.`;
  }
  // Mist Archfiend: Normal Summoned without Tributes, whichever turn that was.
  if (n.noTributes && !(card && card.summonedTurn != null && !card.specialSummoned && !(card.tributes || []).length)) return `${card ? card.name : 'This card'} wasn't Normal Summoned without Tributes.`;
  // Majestic Mech - Goryu, Emissary from Pandemonium: only the turn it was Normal Summoned with 1 Tribute.
  if (n.oneTributeNow && !(card && duel && card.summonedTurn === duel.turn && !card.specialSummoned && (card.tributes || []).length === 1)) return `${card ? card.name : 'This card'} wasn't Normal Summoned with 1 Tribute this turn.`;
  // Majestic Mech - Ohka: only the turn it was Normal Summoned without Tributes.
  if (n.noTributesNow && !(card && duel && card.summonedTurn === duel.turn && !card.specialSummoned && !(card.tributes || []).length)) return `${card ? card.name : 'This card'} wasn't Normal Summoned without Tributes this turn.`;
  // Jenis: a card sent from your Deck by such a card's effect this turn (card.sentBy, duelDecks.js mill).
  if (n.milledBy && !((mine && mine.graveyard) || []).some((c) => c && c.sentBy && duel && c.sentBy.turn === duel.turn && String(c.sentBy.name || '').includes(n.milledBy))) return `No card was sent from your Deck to the graveyard by a "${n.milledBy}" card this turn.`;
  // Double Dude: destroyed since your last Standby Phase (two turns ago), and still in the graveyard.
  if (n.destroyedSinceStandby) {
    const at = ((mine && mine.graveyard) || []).find((c) => sameCopy(c, card)), since = ((duel && duel.turn) || 0) - 2;
    if (!at || !((at.destroyedTurn && (at.destroyedTurn === true || at.destroyedTurn >= since)) || (at.killedBy && at.killedBy.turn >= since))) return `${card ? card.name : 'This card'} must be in your graveyard, destroyed since your last Standby Phase.`;
  }
  // Swift Birdman Joe: such a monster was Tributed for its Tribute Summon.
  if (n.tributedWith && !((card && card.tributes) || []).some((t) => matchesFilter(t, n.tributedWith))) return `${card ? card.name : 'This card'} must have been Tribute Summoned by Tributing ${describeWhich({ filter: { kind: 'monster', ...n.tributedWith }, n: 1 })}.`;
  // Boss Rush: such a card was destroyed this turn and is in a graveyard.
  if (n.destroyedNow && ![mine, theirs].some((b) => ((b && b.graveyard) || []).some((c) => c && matchesFilter({ ...c, inGrave: true }, n.destroyedNow) && duel && (c.destroyedTurn === true || c.destroyedTurn === duel.turn || (c.killedBy && c.killedBy.turn === duel.turn))))) return 'No such monster was destroyed and sent to the graveyard this turn.';
  // The Arcana Force monsters: the side their coin came up.
  if (n.arcana && !(card && card.arcana === n.arcana)) return `${card ? card.name : 'This card'}'s coin toss must have been ${n.arcana} to use this effect.`;
  if (n.summonedByNamed && !(card && card.summonedBy && String(card.summonedBy.name || '').includes(n.summonedByNamed))) return `${card ? card.name : 'This card'} must have been Special Summoned by the effect of a "${n.summonedByNamed}" card.`;
  // Red-Headed Oni.
  if (n.summonedByRace && !(card && card.summonedBy && card.summonedBy.race === n.summonedByRace && /Monster/.test(card.summonedBy.type || ''))) return `${card ? card.name : 'This card'} must have been Special Summoned by the effect of a ${n.summonedByRace} monster.`;
  if (n.summonedFrom && !(card && card.summonedFrom === n.summonedFrom)) return `${card ? card.name : 'This card'} must have been Special Summoned from the ${n.summonedFrom}.`;
  if (n.summonedBy && !(card && card.summonedBy && card.summonedBy.name === n.summonedBy)) return `${card ? card.name : 'This card'} must have been Special Summoned by "${n.summonedBy}".`;
  if (n.equipped && !(card && card.equippedTo)) return `${card ? card.name : 'This card'} must be equipped to a monster to use this effect.`;
  // The Morphtronics: "While in Attack Position:".
  // Brotherhood of the Fire Fist - Leopard: the turn it was Normal or Special Summoned.
  if (n.summonedNow && !(card && duel && card.summonedTurn === duel.turn)) return `${card ? card.name : 'This card'} must have been Summoned this turn.`;
  if (n.faceUpAttack && card) {
    const now = ((mine && mine.m1) || []).map(cardIn).find((c) => exists(c) && sameCopy(c, card)) || card;
    if (now.set || now.defensePosition) return `${card.name} must be in Attack Position to use this effect.`;
  }
  if (n.faceUpDefense && card) {
    const now = ((mine && mine.m1) || []).map(cardIn).find((c) => exists(c) && sameCopy(c, card)) || card;
    if (now.set || !now.defensePosition) return `${card.name} must be in face-up Defense Position to use this effect.`;
  }
  if (n.noOtherCards) {
    const others = ['m1', 'st'].flatMap((row) => ((mine && mine[row]) || []).map(cardIn)).filter((c) => exists(c) && (!card || !sameCopy(c, card)));
    if (others.length) return 'You must control no other cards to use this effect.';
  }
  return null;
}
// "If you control a "Six Samurai" monster:", "If your opponent controls a monster and you control no
// monsters:", "If you have no cards in your hand:", "If your LP are 2000 or less:": what an effect
// needs on the board when it's used (effect.boardNeeds: a list of { side, filter, min, none } or
// { hand: 'empty' } or { lpMax }). null: a head that isn't one of these; false: one that is but
// can't be read (the effect then keeps it as a note for the player).
const COUNT_WORD = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
function controlNeed(side, what) {
  const t = what.trim();
  if (/^no (?:other )?(?:monsters|cards)$/i.test(t)) return { side, none: true, filter: /monsters/i.test(t) ? { kind: 'monster' } : {}, other: /other/i.test(t) };
  if (/^no (?:face-up )?monsters$/i.test(t)) return { side, none: true, filter: { kind: 'monster', ...(/face-up/i.test(t) ? { faceUp: true } : {}) } };
  // "If you control no Spell/Trap Cards" (Treeborn Frog's sort), "no other "Kuriboh" monsters".
  { const no = t.match(/^no (other )?(.+)$/i);
    if (no) { const w = parseWhich(`1 ${no[2].replace(/\bmonsters\b/, 'monster').replace(/\bCards\b/i, 'Card')}`); if (!w || w.all || w.upTo) return false; return { side, none: true, filter: w.filter, other: !!no[1] }; } }
  // "If you control another "Six Samurai" monster": not counting this card.
  if (/^another /i.test(t)) { const need = controlNeed(side, `a ${t.slice(8)}`); return need ? { ...need, other: true } : need; }
  // Legendary Six Samurai - Kizan: 'a "Six Samurai" monster with a different name' (than this card).
  { const d = t.match(/^(.+) with a different name$/i); if (d) { const need = controlNeed(side, d[1]); return need && need.min ? { ...need, other: true, differentName: true } : false; } }
  // 'If you control "Dark Magician"' (no count), '... other than "Blackwing - Gale the Whirlwind"'.
  let rest = /^"/.test(t) ? `a ${t}` : t;
  let except = null;
  const ex = rest.match(/,?\s+(?:other than|except)\s+"([^"]+)"$/i);
  if (ex) { except = ex[1]; rest = rest.slice(0, ex.index).trim(); }
  const m = rest.match(/^(a|an|one|two|three|four|five|\d+)(?: or more)? (.+)$/i);
  if (!m) return false;
  const min = COUNT_WORD[m[1].toLowerCase()] || Number(m[1]);
  const which = parseWhich(`1 ${m[2].replace(/\bmonsters\b/, 'monster').replace(/\bcards\b/, 'card')}`);
  if (!which || which.all || which.upTo) return false;
  const filter = except ? { ...which.filter, except } : which.filter;
  // A name or other detail can only be seen face-up.
  const faceUp = filter.named || filter.names || filter.race || filter.attribute || filter.frame || filter.levelMin != null || filter.levelMax != null || filter.atkMin != null || filter.atkMax != null;
  return { side, min, filter: faceUp ? { ...filter, faceUp: true } : filter };
}
function pileNeed(what) {
  let t = what.trim(); let pile = null;
  const where = t.match(/ in your (?:GY|Graveyard)$/i);
  if (where) { pile = 'graveyard'; t = t.slice(0, where.index); }
  else if (/^(?:no|exactly \S+|\S+(?: or more)?) banished /i.test(t)) { pile = 'banishedZone'; t = t.replace(/ banished /i, ' '); }
  if (!pile) return false;
  if (/^no monsters$/i.test(t)) return { pile, none: true, filter: { kind: 'monster' } };
  // "If you have no Trap Cards in your Graveyard" (Treacherous Trap Hole).
  { const no = t.match(/^no (.+)$/i);
    if (no) { const w = parseWhich(`1 ${no[1].replace(/\bmonsters\b/, 'monster').replace(/\bCards\b/i, 'Card')}`); if (!w || w.all || w.upTo) return false; return { pile, none: true, filter: w.filter }; } }
  const m = t.match(/^(exactly )?(a|an|one|two|three|four|five|\d+)( or more)? (.+)$/i);
  if (!m || (m[1] && m[3])) return false;
  // "with different names" (Laval Coatl): counted once per name.
  let body = m[4];
  const distinct = / with different names$/i.test(body);
  if (distinct) body = body.replace(/ with different names$/i, '');
  if (/\bdifferent\b|\bsame\b/i.test(body)) return false;
  const which = parseWhich(`1 ${body.replace(/\bmonsters\b/, 'monster').replace(/\bcards\b/, 'card')}`);
  if (!which || which.all || which.upTo) return false;
  return { pile, min: COUNT_WORD[m[2].toLowerCase()] || Number(m[2]), exactly: !!m[1], distinct, filter: which.filter };
}
export function boardNeedsOf(head) {
  const h = String(head || '').replace(/^Once per turn, /i, '').trim();
  const m = h.match(/^If (.+)$/i);
  if (!m) return null;
  // "... in your Graveyard and control no monsters" (XX-Saber Gardestrike), "If you control at least
  // 1 face-up monster and have no monsters in your Graveyard" (Mirror Ladybug): the second part
  // is the player's too.
  const parts = m[1].replace(/\bat least (\d+|one|two|three) /gi, '$1 or more ').split(/,? and (?=you |your |control |have )/i)
    .map((p) => p.replace(/^(control|have) /i, 'you $1 '));
  const out = [];
  let any = false;
  for (const part of parts) {
    let x;
    if ((x = part.match(/^you control (.+)$/i))) { any = true; const need = controlNeed('mine', x[1]); if (!need) return false; out.push(need); continue; }
    if ((x = part.match(/^your opponent controls (.+)$/i))) {
      any = true;
      if (/^more monsters than you do$/i.test(x[1])) { out.push({ more: 'theirs' }); continue; }
      { const by = x[1].match(/^(\d+|one|two|three) or more (?:more )?cards than you(?: do)?$/i);
        if (by) { out.push({ more: 'theirs', by: COUNT_WORD[by[1].toLowerCase()] || Number(by[1]), cards: true }); continue; } }
      // "at least 2 more monsters than you do" (The Fiend Megacyber), after the rewrite above.
      { const by = x[1].match(/^(\d+|one|two|three) or more more monsters than you(?: do)?$/i);
        if (by) { out.push({ more: 'theirs', by: COUNT_WORD[by[1].toLowerCase()] || Number(by[1]) }); continue; } }
      const need = controlNeed('theirs', x[1]); if (!need) return false; out.push(need); continue;
    }
    if (/^you have no cards in your hand$/i.test(part)) { any = true; out.push({ hand: 'empty' }); continue; }
    if ((x = part.match(/^your (?:LP|Life Points) (?:is|are) (\d+) or less$/i))) { any = true; out.push({ lpMax: Number(x[1]) }); continue; }
    if ((x = part.match(/^you have (\d+) (?:LP|Life Points) or less$/i))) { any = true; out.push({ lpMax: Number(x[1]) }); continue; }
    if ((x = part.match(/^you have (\d+) or more (?:LP|Life Points)$/i)) || (x = part.match(/^your (?:LP|Life Points) (?:is|are) (\d+) or more$/i))) { any = true; out.push({ lpMin: Number(x[1]) }); continue; }
    if (/^you have no cards in your Spell (?:&|and) Trap (?:Card )?Zones?$/i.test(part)) { any = true; out.push({ side: 'mine', none: true, filter: { kind: 'spelltrap' }, anyFace: true }); continue; }
    // "If you have 2 or more "X-Saber" monsters in your Graveyard", "exactly 4 Fairy monsters in your
    // GY" (Archlord Kristya), "no monsters in your Graveyard" (Guardian Eatos), "3 or more banished
    // Fish ... monsters" (Fish and Kicks): counted in that pile when the effect is used.
    if ((x = part.match(/^you have /i))) { any = true; const need = pileNeed(part.slice(x[0].length)); if (!need) return false; out.push(need); continue; }
    if (any || /^(?:you control|your opponent controls|you have|your LP)/i.test(part)) return false;
    return null;
  }
  return any ? out : null;
}
// A monster card in the Spell & Trap Zone is a Spell Card while it's there: equipped by Sea Lancer
// or Relinquished, or placed there by an effect. Treeborn Frog's "you control no Spell/Trap Cards"
// counts it.
export const asSpellTrap = (c) => (c && /monster/i.test(c.type || '') ? { ...c, type: 'Spell Card', race: 'Equip', frameType: 'spell' } : c);
// Sacred Serpent's Wake: how many of Ritual, Fusion, Synchro and Xyz you control face-up.
export const extraKinds = (board) => { const up = ((board && board.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set); return [/ritual/i, /fusion/i, /synchro/i, /xyz/i].filter((k) => up.some((c) => k.test(`${c.frameType || ''} ${c.type || ''}`))).length; };
const countOn = (board, filter, not) => ['m1', 'st'].flatMap((row) => ((board && board[row]) || []).map(cardIn).map((c) => (row === 'st' ? asSpellTrap(c) : c)))
  .filter((c) => exists(c) && !(not && sameCopy(c, not)) && (!filter.faceUp || !c.set) && (!filter.faceDown || c.set) && matchesFilter(c, filter)).length;
export function boardNeedsProblem(effect, mine, theirs, card) {
  const needs = effect && effect.boardNeeds;
  if (!needs) return null;
  for (const n of needs) {
    // Morphtronic Magnen Bar: exactly that many other monsters, all in face-up Attack Position.
    if (n.othersInAttack) { const rest = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !(card && sameCopy(c, card))); if (rest.length !== n.othersInAttack || rest.some((c) => c.set || c.defensePosition)) return `You must control exactly ${n.othersInAttack} other monsters, all in face-up Attack Position.`; }
    // Element Dragon, Ancient Pixie Dragon: such a card anywhere on the field.
    if (n.fieldHas && ![mine, theirs].some((b) => ['m1', 'st'].some((row) => ((b && b[row]) || []).map(cardIn).some((c) => exists(c) && !c.set && matchesFilter(c, n.fieldHas))))) return `There must be a ${describeWhich({ filter: n.fieldHas, n: 1 }).replace(/^\d+ /, '')} on the field to use this effect.`;
    // Neo Flamvell Origin; Hunter of Black Feathers (all their face-up monsters, at least 2, share a Type); Supremacy Berry.
    if (n.theirGraveMax != null && ((theirs && theirs.graveyard) || []).filter(Boolean).length > n.theirGraveMax) return `Your opponent must have ${n.theirGraveMax} or fewer cards in their graveyard to use this effect.`;
    if (n.theirsShareType) { const ups = ((theirs && theirs.m1) || []).map(cardIn).filter((x) => exists(x) && !x.set); if (ups.length < n.theirsShareType || new Set(ups.map((x) => x.race)).size > 1) return `Your opponent must control ${n.theirsShareType} or more face-up monsters, all of the same Type.`; }
    if (n.theirsShareAttribute) { const by = {}; for (const x of ((theirs && theirs.m1) || []).map(cardIn)) if (exists(x) && !x.set && x.attribute) by[x.attribute] = (by[x.attribute] || 0) + 1; if (!Object.values(by).some((k) => k >= n.theirsShareAttribute)) return `Your opponent must control ${n.theirsShareAttribute} or more face-up monsters with the same Attribute.`; }
    if (n.theirHandMore && ((theirs && theirs.hand) || []).filter(Boolean).length - ((mine && mine.hand) || []).filter(Boolean).length < n.theirHandMore) return `Your opponent must have at least ${n.theirHandMore} more cards in their hand than you.`; // Fabled Topi
    if (n.lpHigher && !(Number(mine && mine.lifePoints) > Number(theirs && theirs.lifePoints))) return "Your LP must be higher than your opponent's to use this effect.";
    // Phantasmal Martyrs: cards in your hand, not counting this one.
    if (n.handMin && withoutOne(mine && mine.hand, card).filter(Boolean).length < n.handMin) return `You must have ${n.handMin} or more cards in your hand to use this effect.`;
    // Gimmick Puppet Magnet Doll: every monster you control is such a monster, and you have one.
    if (n.allMine) { const own = ((mine && mine.m1) || []).map(cardIn).filter(exists); if (!own.length || own.some((c) => c.set || !matchesFilter(c, n.allMine))) return `All monsters you control must be ${describeWhich({ filter: n.allMine, n: 2 }).replace(/^\d+ /, '')}.`; continue; }
    // Vampire Takeover: your Field Zone is empty, and every face-up monster you control is one, with at least one.
    if (n.noFieldZone && exists(cardIn(((mine && mine.st) || [])[6]))) return 'You must have no card in your Field Zone to use this effect.';
    if (n.faceUpMine) { const ups = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set); if (!ups.length || ups.some((c) => !matchesFilter(c, n.faceUpMine))) return `All face-up monsters you control must be ${n.faceUpMine.race || `"${n.faceUpMine.named}" monsters`}, and you must control one.`; }
    // Number 9: Dyson Sphere.
    if (n.foeAboveSelf) { const ms = liveMonsters(mine, theirs), own = card && ms.find((m) => m.side === 'mine' && sameCopy(m.card, card)); if (!own || !ms.some((m) => m.side === 'theirs' && !m.card.set && m.atk > own.atk)) return 'Your opponent must control a monster with higher ATK than this card to use this effect.'; }
    if (n.onField && ![mine, theirs].some((b) => ['m1', 'st'].some((row) => ((b && b[row]) || []).map(cardIn).some((c) => exists(c) && !c.set && matchesFilter(c, { names: [n.onField] }))))) return `"${n.onField}" must be face-up on the field to use this effect.`;
    // Bottomless Shifting Sand.
    if (n.handMax != null && withoutOne(mine && mine.hand, card).filter(Boolean).length > n.handMax) return `You must have ${n.handMax} or fewer cards in your hand to use this effect.`;
    if (n.hand === 'noMonsters' && withoutOne(mine && mine.hand, card).some((c) => c && matchesFilter(c, { kind: 'monster' }))) return 'You must have no monsters in your hand to use this effect.';
    // Card of Sacrifice: your Attack Position monsters together, against their weakest monster.
    if (n.weaker) {
      const live = liveMonsters(mine, theirs).filter((m) => !m.card.set), own = live.filter((m) => m.side === 'mine' && !m.card.defensePosition), foes = live.filter((m) => m.side === 'theirs');
      if (own.length < n.weaker) return `You must control ${n.weaker} or more face-up Attack Position monsters.`;
      if (!foes.length || own.reduce((sum, m) => sum + m.atk, 0) >= Math.min(...foes.map((m) => m.atk))) return "Your monsters' combined ATK must be less than the lowest ATK among your opponent's face-up monsters.";
      continue;
    }
    // Crystal Beacon: that many such cards in your Spell & Trap Zone.
    if (n.inBackRow) { const have = ((mine && mine.st) || []).map(cardIn).filter((c) => exists(c) && !c.set && matchesFilter(c, n.filter)).length; if (have < n.inBackRow) return `You must have ${n.inBackRow} or more "${n.filter.named}" cards in your Spell & Trap Zone to use this effect.`; continue; }
    if (n.hand === 'empty' && withoutOne(mine && mine.hand, card).some(Boolean)) return 'You must have no cards in your hand to use this effect.';
    if (n.lpMax != null && Number(mine && mine.lifePoints) > n.lpMax) return `Your LP must be ${n.lpMax} or less to use this effect.`;
    if (n.lpLower && !(Number(mine && mine.lifePoints) < Number(theirs && theirs.lifePoints))) return "Your LP must be lower than your opponent's to use this effect.";
    if (n.theirLpMin != null && Number(theirs && theirs.lifePoints) < n.theirLpMin) return `Your opponent must have more than ${n.theirLpMin - 1} LP to use this effect.`; // Meteor Flare
    if (n.lpMin != null && Number(mine && mine.lifePoints) < n.lpMin) return `Your LP must be ${n.lpMin} or more to use this effect.`;
    if (n.more) {
      const count = (b) => (n.cards ? ['m1', 'st'].flatMap((row) => ((b && b[row]) || []).map(cardIn)).filter(exists).length : countOn(b, { kind: 'monster' }));
      // Scramble!! Scramble!!: your Tokens don't count.
      const tokens = n.notToken ? ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && c.isToken).length : 0;
      if (n.notToken && count(theirs) > count(mine) - tokens) continue;
      if (n.by ? count(theirs) - count(mine) < n.by : !(count(theirs) > count(mine))) return `Your opponent must control ${n.by ? `at least ${n.by} more ${n.cards ? 'cards' : 'monsters'}` : 'more monsters'} than you to use this effect.`;
    }
    // Noble Knights of the Round Table: different names in your graveyard and among your face-up cards.
    if (n.spread) {
      const found = [...((mine && mine.graveyard) || []).filter(Boolean), ...['m1', 'st'].flatMap((row) => ((mine && mine[row]) || []).map(cardIn)).filter((c) => exists(c) && !c.set)].filter((c) => matchesFilter(c, n.filter));
      const have = new Set(found.map((c) => c.name)).size;
      if (have < n.spread) return `You must have ${n.spread} or more "${n.filter.named}" cards with different names in your graveyard or on your field (you have ${have}).`;
      continue;
    }
    if (n.kinds) { if (extraKinds(mine) < n.kinds) return `You must control ${n.kinds} different kinds of monsters (Ritual, Fusion, Synchro or Xyz).`; continue; }
    if (n.pile) {
      const whose = n.side === 'theirs' ? theirs : mine;
      // Slushy: "either banished and/or in your GY (combined)".
      const fit = [n.pile].flat().flatMap((pile) => ((whose && whose[pile]) || []).concat(n.side === 'either' ? (theirs && theirs[pile]) || [] : []).filter((c) => c && matchesFilter(pile === 'graveyard' ? { ...c, inGrave: true } : c, n.filter) && !(n.other && card && sameCopy(c, card))));
      const have = n.distinct ? new Set(fit.map((c) => c.name)).size : fit.length;
      const where = Array.isArray(n.pile) ? 'banished or in your graveyard' : n.pile === 'graveyard' ? `in ${n.side === 'either' ? 'any' : n.side === 'theirs' ? "your opponent's" : 'your'} graveyard` : n.pile === 'hand' ? 'in your hand' : 'banished';
      const what = `${describeWhich({ filter: n.filter, n: 2 }).replace(/^\d+ /, '')}${n.distinct ? ' with different names' : ''}`;
      if (n.none && have > 0) return `You must have no ${describeWhich({ filter: n.filter, n: 2 }).replace(/^\d+ /, '')} ${where} to use this effect.`;
      if (n.exactly && have !== n.min) return `You must have exactly ${n.min} ${what} ${where} to use this effect (you have ${have}).`;
      if (!n.none && !n.exactly && have < n.min) return `You must have ${n.min} or more ${what} ${where} to use this effect (you have ${have}).`;
      continue;
    }
    if (!n.filter) continue;
    const on = (board) => (n.row ? ((board && board[n.row]) || []).map(cardIn).filter((c) => exists(c) && !(n.filter.faceUp && c.set) && matchesFilter(c, n.filter)).length : countOn(board, n.differentName && card ? { ...n.filter, except: card.name } : n.filter, n.other || n.side === 'mine' ? card : undefined));
    // "on the field": both sides.
    const have = n.side === 'either' ? on(mine) + on(theirs) : on(n.side === 'mine' ? mine : theirs);
    const who = n.side === 'mine' ? 'You' : 'Your opponent';
    if (n.side === 'either') {
      const what = describeWhich({ filter: n.filter, n: n.none ? 2 : n.min }).replace(/^\d+ /, '');
      if (n.none ? have > 0 : n.exactly ? have !== n.min : have < n.min) return n.none ? `There must be no ${what} on the field to use this effect.` : `There must be ${n.exactly ? 'exactly ' : ''}${n.min}${n.exactly ? '' : ' or more'} ${what} on the field to use this effect.`;
      continue;
    }
    if (n.none && have > 0) return `${who} must control no ${n.filter.kind === 'monster' && Object.keys(n.filter).length <= 2 ? 'monsters' : n.filter.kind === 'card' && Object.keys(n.filter).length === 1 ? 'cards' : describeWhich({ filter: n.filter, n: 2 }).replace(/^\d+ /, '')} to use this effect.`;
    if (n.exactly && have !== n.min) return `${who} must control exactly ${n.min} ${describeWhich({ filter: n.filter, n: n.min }).replace(/^\d+ /, '')} to use this effect (${who === 'You' ? 'you' : 'they'} control ${have}).`;
    if (!n.none && have < n.min) return `${who} must control ${n.min > 1 ? `${n.min} or more` : 'a'} ${describeWhich({ filter: n.filter, n: n.min }).replace(/^\d+ /, '')} to use this effect.`;
  }
  return null;
}
export function handNeedsProblem(effect, theirs) {
  const n = effect && effect.handNeeds;
  if (!n || !n.theirs) return null;
  const have = ((theirs && theirs.hand) || []).filter(Boolean).length;
  // Penalty Game!: "When your opponent has 4 cards in their hand".
  if (n.exactly) return have === n.theirs ? null : `Your opponent needs exactly ${n.theirs} cards in their hand (they have ${have}).`;
  return have >= n.theirs ? null : `Your opponent needs ${n.theirs} or more cards in their hand (they have ${have}).`;
}
export function turnNeedsOf(sentence) {
  const head = String(sentence || '').split(':')[0];
  const found = TURN_NEEDS.filter(([re]) => re.test(head)).map(([, v]) => v);
  return found.length ? Object.assign({}, ...found) : null;
}
// Breakthrough Skill, Skill Successor, Mischief of the Yokai: its Graveyard effect waits a turn.
const NOT_SENT_TURN = /(?:except|cannot be activated|not)[^.]{0,40} the turn this card (?:was|is) sent (?:there|to the (?:GY|Graveyard))/i;
const sentThisTurn = (effect, duel, card) => !!(effect && duel && duel.turn && card && (effect.from || []).includes('graveyard') && !effect.trigger && !effect.whenText
  && card.left && card.left.to === 'graveyard' && card.left.turn === duel.turn && NOT_SENT_TURN.test(card.desc || ''));
export function turnNeedsProblem(effect, duel, me, card) {
  if (sentThisTurn(effect, duel, card)) return "This effect can't be used the turn this card was sent to the graveyard.";
  const n = effect && effect.turnNeeds;
  if (!n || !duel || !duel.turn) return null;
  const ns = duel.normalSummon && duel.normalSummon.turn === duel.turn ? duel.normalSummon : null;
  const did = (duel.did && duel.did.turn === duel.turn && duel.did[me]) || {};
  if (n.selfNormal && !(ns && ns.by === me && card && (sameCopy(ns, card) || ns.name === card.name))) return "This effect needs this card to have been Normal Summoned this turn.";
  if (n.noNormal && (did.normal || (ns && ns.by === me))) return "You've already Normal Summoned or Set this turn.";
  if (n.noSpecial && (did.specials || []).length) return "You've already Special Summoned this turn.";
  if (n.spellbookSpell && !did.spellbookSpell) return 'You must have activated a "Spellbook" Spell Card this turn to use this effect.';
  if (n.chronomalySpell && !did.chronomalySpell) return 'You must have activated a "Chronomaly" Spell Card this turn to use this effect.';
  // Trifortressops: "if your opponent Summoned 3 or more monsters this turn".
  if (n.theirSummons) {
    const d = (duel.did && duel.did.turn === duel.turn && Object.entries(duel.did).find(([k, v]) => k !== 'turn' && k !== me && v && typeof v === 'object')) || [null, {}];
    const have = (d[1].specials || []).length + (Number(d[1].flips) || 0) + (ns && ns.by !== me && ns.name ? 1 : 0);
    if (have < n.theirSummons) return `Your opponent must have Summoned ${n.theirSummons} or more monsters this turn (they have Summoned ${have}).`;
  }
  if (n.didNormal && !(ns && ns.by === me && ns.name)) return 'You must have Normal Summoned a monster this turn to use this effect.';
  if (n.selfDefense && card && !card.defensePosition) return 'This effect needs this card to be in Defense Position.';
  if (n.selfAttack && card && card.defensePosition) return 'This effect needs this card to be in Attack Position.';
  if (n.notOverlayTurn && card && card.overlaySummonedTurn === duel.turn) return "This effect can't be used the turn this card was Xyz Summoned on top of another Xyz Monster.";
  if (n.notArrivedTurn && card && (card.summonedTurn === duel.turn || card.flipSummoned === duel.turn || card.flippedTurn === duel.turn)) return "This effect can't be used the turn this card was Summoned or flipped face-up.";
  return null;
}

// Why the effect can't be used now (duel: room.duel; me: the player), or null. card: for the
// turn's conditions (turnNeedsProblem).
export function timingProblem(effect, duel, me, card) {
  const t = effect && effect.timing;
  const needs = turnNeedsProblem(effect, duel, me, card);
  if (needs) return needs;
  if (!t || !duel || !duel.turnPlayer) return null;
  const mine = duel.turnPlayer === me;
  const when = `${t.turn === 'opponent' ? "your opponent's" : t.turn === 'mine' ? 'your' : "either player's"} ${t.phases ? phaseName(t.phases) : 'turn'}`;
  if ((t.turn === 'opponent' && mine) || (t.turn === 'mine' && !mine)) return `This effect can only be used during ${when}.`;
  if (t.phases && duel.phase && !t.phases.includes(duel.phase)) return `This effect can only be used during ${when}.`;
  return null;
}
const phaseName = (phases) => (phases.length === 2 ? 'Main Phase' : { main1: 'Main Phase 1', main2: 'Main Phase 2', battle: 'Battle Phase', standby: 'Standby Phase', end: 'End Phase', draw: 'Draw Phase' }[phases[0]]);

// Why an effect that answers an attack can't be used now, or null: "Negate the attack" needs an
// attack by the other player waiting (duel.pendingAttack), "End the Battle Phase" the Battle Phase.
export function attackStepProblem(effect, duel, username) {
  const steps = (effect && effect.steps) || [];
  const p = duel && duel.pendingAttack;
  if (steps.some((s) => s.do === 'negateAttack') && !(p && (p.by !== username || p.status === 'own'))) return "There's no attack to negate right now.";
  if (steps.some((s) => s.do === 'endBattle') && !(duel && duel.phase === 'battle')) return "It's not the Battle Phase.";
  return null;
}
export function effectsUsableFrom(card, zone) {
  // Evilswarm Obliviwisp destroyed it: no effects while it stays in the graveyard.
  if (zone === 'graveyard' && card && card.muted) return [];
  const own = parseActions(card).effects.filter((e) => e.from.includes(zone));
  // Majestic Star Dragon (card.borrowed): 1 of the effects of the monster it negated, once, this turn.
  if (zone === 'monsters' && card && card.borrowed && !card.negated) own.push(...copyableEffects(card.borrowed, 'monsters').map((e) => ({ ...e, from: ['monsters'], limit: { per: 'turn', index: 91 }, ownNeeds: { ...(e.ownNeeds || {}), markNow: 'borrowedTurn' } })));
  // Diamond Dude (card.dudeTurn): the effect of that Normal Spell from the graveyard, without its costs.
  if (zone !== 'graveyard' || !card || !card.dudeTurn) return own;
  return [...own, ...copyableEffects(card).map((e) => ({ ...e, from: ['graveyard'], steps: e.steps.filter((s) => !s.cost), limit: { per: 'turn', index: 90 }, timing: { turn: 'mine', phases: ['main1', 'main2'] }, ownNeeds: { ...(e.ownNeeds || {}), markNow: 'dudeTurn' } }))];
}

// What sets off an effect that happens when something is done to the card ("When this card is
// Tributed:", "If this card is sent to the GY:"): { trigger, how?, fromField? }, or null for an
// effect used when the player chooses. The duel screen offers these when it sees it happen
// (shared/triggers.js).
//   tributed     the card was Tributed (offered by the Tribute itself, not from Use Effect)
//   graveyard    it arrived in its owner's graveyard; fromField: only from the field
//   banished     it was banished
//   summoned     it was Summoned face-up; how: normal, special, flip, synchro, xyz, fusion, ritual,
//                tribute or any ("Normal or Special Summoned")
//   flip         FLIP: it was turned face-up
//   battleKill   it destroyed a monster by battle
const DESTROYED_TRIGGER = /^(?:When|If) this (?:face-up )?card(?: on the field| in (?:a|the|your) Monster Zone)? is destroyed(?: and sent to the (?:GY|Graveyard))?(?:,? (by battle|by (?:a |an opponent's |your opponent's )?card effect|by battle or card effect|by your opponent's card(?: \(either by battle or by card effect\))?|as a result of battle|by the effect of an? "[^"]+" card))?(?: and sent to the (?:GY|Graveyard))?:/i;
// "When this card is destroyed by battle and sent to the Graveyard, inflict 500 damage to your
// opponent." reads as "...Graveyard: Inflict 500 damage to your opponent."
export function colonTrigger(sentence) {
  return String(sentence || '')
    // Pursuit Chaser, Domino Effect: "When a Defense Position monster is destroyed by battle and sent
    // to the Graveyard, inflict 500 damage ...": the colon form (OTHER_DESTROYED).
    .replace(/^((?:Once per turn, )?(?:When|If|Each time) (?:a|an|1|one or more) [^:,]*? (?:is|are) destroyed[^:,]*?), (?!or |while )(you can )?(.)/, (all, head, can, c) => (OTHER_DESTROYED.test(`${head.replace(/^Once per turn, /i, '')}:`) ? `${head}: ${can ? `You can ${c}` : c.toUpperCase()}` : all))
    // "During each of your opponent's Standby Phases, you can change ..." (Aqua Spirit): the colon form.
    .replace(/^((?:Once per turn, )?During (?:your|your opponent's|each of your|each of your opponent's|the|each) (?:End|Standby) Phases?), you can (.)/i, (all, head, c) => `${head}: You can ${c.toLowerCase()}`)
    // Ebon Magician Curran: "During your Standby Phase, inflict 300 damage ..."; The Monarchs Erupt:
    // "During your End Phase, if you control no Tribute Summoned monsters, send this card to the
    // Graveyard." The colon form, for what happens by itself.
    .replace(/^((?:Once per turn, )?During (?:your|your opponent's|each of your|each of your opponent's|the|each) (?:End|Standby) Phases?(?:, if [^,:;]+)?), (inflict|destroy|send|draw|gain|take|banish|return) /i, (all, head, verb) => `${head}: ${verb.charAt(0).toUpperCase()}${verb.slice(1).toLowerCase()} `)
    // VWXYZ-Dragon Catapult Cannon: "target the attack target; change that attack target's battle position".
    .replace(/\byou can target the attack target; change that attack target's battle position/i, `You can change the battle position of ${BATTLED}`)
    // Shooting Star Dragon, Red Nova Dragon: the attacker is targeted only to negate its attack.
    .replace(/^((?:Once per turn, )?when an opponent's monster declares an attack: You can )target the attacking monster; banish this card, and if you do, negate that attack/i, '$1banish this card, and if you do, negate the attack')
    // Older Summon wordings: "Normal Summoned or Flip Summoned" is "Normal or Flip Summoned";
    // "Summoned (including Flip Summon and Special Summon)" is any Summon; "When this card is
    // Flip Summoned, destroy 1 monster ..." reads as "...Flip Summoned: Destroy 1 monster ...".
    .replace(/^((?:When|If) this card is )(Normal|Special) Summoned or (Flip|Special) Summoned\b/i, '$1$2 or $3 Summoned')
    // "..., you can select 1 "Scrap" Tuner monster in your Graveyard and Special Summon it" (the
    // older "select" is "target"): "...: You can target 1 ...; Special Summon that target".
    .replace(/((?:^|: |, )(?:you can )?)select (\d|an?|one|two) ([^;:]+?),? and (Special Summon|destroy|banish|return) (?:it|them)\b(?: to (?:its|their) owners?'s? hand)?/i, (all, lead, n, what, verb) => `${lead}target ${n} ${what}; ${verb} ${/^(?:1|an?|one)$/i.test(n) ? 'that target' : 'those targets'}${/^return/i.test(verb) ? " to the hand" : ''}`)
    .replace(/((?:^|: |, )(?:you can )?)select (\d|an?|one) ([^;:]+?),? and change its battle position/i, '$1target $2 $3; change that target\'s battle position')
    // Infernity Necromancer: "When this card is Normal Summoned, it is changed to Defense Position."
    .replace(/^((?:When|If) this card is [A-Za-z ]*?Summoned), it is changed to (Defense|Attack) Position/i, '$1: Change this card to $2 Position')
    .replace(/^((?:When|If) this card is Summoned) \(including Flip Summon(?:s)? and Special Summon(?:s)?\)/i, '$1')
    .replace(/^((?:When|If) this card is (?:(?:Normal|Special|Flip|Tribute|Synchro|Xyz|Fusion|Ritual)(?: or (?:Normal|Special|Flip))? )?Summoned(?: successfully)?)\s*, (?!you can\b|and\b|if\b|while\b|it is\b|this card\b|during\b|look\b|you control\b)(.)/i, (all, head, c) => `${head}: ${c.toUpperCase()}`)
    // "When this card is flipped face-up, select 1 card ..." (Mecha Bunny): the FLIP trigger.
    .replace(/^((?:When|If) this card is flipped face-up)\s*, (?!you can\b|and\b|if\b|while\b|it is\b|this card\b|during\b)(.)/i, (all, head, c) => `${head}: ${c.toUpperCase()}`)
    // "When this card inflicts Battle Damage to your opponent's Life Points, your opponent discards 1 random card."
    // Robbin' Goblin: "Each time a monster you control inflicts Battle Damage to your opponent, ..."
    .replace(/^(Each time (?:a|an) (?:[A-Z][\w-]*(?:-Type)? )?monster(?: you control)? inflicts (?:Battle Damage|battle damage) to (?:your opponent's Life Points|your opponent)), (.)/, (all, head, c) => `${head}: ${c.toUpperCase()}`)
    .replace(/^((?:When|If) this card inflicts (?:Battle Damage|battle damage) to (?:your opponent's Life Points|your opponent)(?: (?:by|with) a direct attack| by direct attack)?), (?!you can\b)(.)/i, (all, head, c) => `${head}: ${c.toUpperCase()}`).replace(/^((?:When|If) this card is (?:destroyed|sent to the (?:GY|Graveyard))[^,:;"]*?), (?!you can\b)(?=(?:inflict|destroy|draw|special summon|add|target|select|return|send|banish|gain|place|shuffle|take|both|each|your opponent|change)\b)(.)/i, (all, head, c) => `${head}: ${c.toUpperCase()}`);
}
// The fields an effect keeps from triggerOf's answer.
export const triggerFields = (when) => (when ? Object.fromEntries(Object.entries(when).filter(([k, v]) => v && ['trigger', 'damage', 'selfSavedThisTurn', 'left', 'lastTurnSummoned', 'watched', 'how', 'foeLevelMax', 'foeAttribute', 'defAbove', 'foeHigherAtk', 'dcWho', 'dcRole', 'dcFilter', 'dcWouldTakeDamage', 'tributeRace', 'destroyedThisTurn', 'selfActivatedThisTurn', 'controlNone', 'theirTurn', 'fromField', 'cause', 'byOpponent', 'fromHand', 'fromDeck', 'direct', 'race', 'phase', 'turn', 'killed', 'battledThisTurn', 'selfNormal', 'summonedThisTurn', 'noNormal', 'attacked', 'races', 'survived', 'onMonster', 'destroyed', 'attacker', 'defense', 'foeEffect', 'dsWhen', 'dsRole', 'dsFoe', 'dsSelf'].includes(k))) : {});
// "When this face-up card on the field is sent to the Graveyard (unless it was attacked while
// face-down and destroyed by battle), you can draw 1 card" (Poison Draw Frog, Vylon Segment,
// Castle of Dragon Souls): read as "When this card is sent from the field to the Graveyard: ...".
// "this face-up card (you control) is destroyed" is "this card is destroyed". Not a card that
// replaces its own destruction ("..., instead": the Crystal Beasts).
function faceUpTrigger(s) {
  // Ganbara Knight: "When this face-up Attack Position card is targeted for an attack".
  s = s.replace(/^((?:When|If) )this face-up (?:Attack|Defense) Position card is targeted for an attack\b/i, '$1this card is targeted for an attack');
  if (!/^(?:When|If) this face-up card\b/i.test(s) || /\binstead\b/i.test(s)) return s;
  return s.replace(/^((?:When|If) )this face-up card on the field is sent to (the|your) (GY|Graveyard)/i, '$1this card is sent from the field to $2 $3')
    .replace(/^((?:When|If) )this face-up card (?:on the field |you control )?is (destroyed|sent)/i, '$1this card is $2')
    .replace(/^([^:]*?)\s*\((?:unless|either)\b[^)]*\)(?=[,:])/i, '$1');
}
export const OTHER_DESTROYED = /^(?:When|If|Each time) (?:a|an|1|one or more) (face-up )?((?:[A-Za-z"'!&.,\- ]*? )?)(?:monsters?|Monsters?|monster\(s\)|Monster\(s\))( you control| your opponent controls| on the field)? (?:is|are) destroyed( by battle or (?:by )?(?:a )?card effects?| by (?:a )?card effects?| by battle| by your opponent's card effect| by an opponent's card effect)?(?: and sent to (?:the|your|its owner's) (?:GY|Graveyard))?:/;
// Another monster Summoned (trigger otherSummoned): "When a [kind of] monster(s) is [Normal|Special|
// Flip] Summoned [to your opponent's field]:", "When your opponent [Normal|Special] Summons a [kind
// of] monster(s):" (King Tiger Wanghu, Black Whirlwind, Future Visions). self.battled is the
// Summoned monster.
export const OTHER_SUMMONED = /^(?:When|If|Each time) (?:(?:a|an|1|one or more) (face-up )?((?:[A-Za-z"'!&.,\- ]*? )?)(?:monsters?|monster\(s\))( with \d+ or (?:less|more) ATK)? (?:is|are) (Normal |Special |Flip |Normal or Special |Normal Summoned or Special |Normal or Flip )?Summoned(?: to (your|your opponent's|the) (?:side of the )?field)?|your opponent (Normal |Special |Flip |Normal or Special )?Summons (?:a|an|1) ((?:[A-Za-z"'!&.,\- ]*? )?)(?:monsters?|monster\(s\))( with \d+ or (?:less|more) ATK)?)(?: \(except during the Damage Step\))?\s*:/i;
function otherSummonedOf(m) {
  const opp = m[6] !== undefined || m[7] !== undefined || m[8] !== undefined || /^your opponent/i.test(m[0].replace(/^(?:When|If|Each time) /i, ''));
  const words = ((opp ? m[7] : m[2]) || '').trim();
  const atk = (opp ? m[8] : m[3]) || '';
  const which = words || atk ? parseWhich(`1 ${words ? `${words} ` : ''}monster${atk}`) : { filter: { kind: 'monster' } };
  if (!which || !which.filter) return null;
  const how = ((opp ? m[6] : m[4]) || '').replace(/Summoned /i, '').trim().toLowerCase();
  const kinds = !how ? null : how.split(/ or /).map((k) => k.trim());
  const side = opp || /opponent/i.test(m[5] || '') ? 'theirs' : /^your$/i.test(m[5] || '') ? 'mine' : null;
  return { trigger: 'otherSummoned', watched: { filter: { ...which.filter, kind: 'monster' }, ...(side ? { side } : {}), ...(kinds ? { how: kinds } : {}) } };
}
function otherDestroyedOf(m) {
  const words = (m[2] || '').trim();
  const which = words ? parseWhich(`1 ${m[1] || ''}${words} monster`) : { filter: { kind: 'monster' } };
  if (!which || !which.filter) return null;
  const how = (m[4] || '').toLowerCase();
  const cause = /battle or/.test(how) ? null : /battle/.test(how) ? 'battle' : /effect/.test(how) ? 'effect' : null;
  const side = m[3] ? (/opponent/.test(m[3]) ? 'theirs' : /you control/.test(m[3]) ? 'mine' : null) : null;
  return { trigger: 'otherDestroyed', watched: { filter: { ...which.filter, kind: 'monster' }, ...(side ? { side } : {}), ...(cause ? { cause } : {}), ...(/opponent/.test(how) ? { byOpponent: true } : {}) } };
}
// "At the start of the Damage Step, if this [face-up Attack Position] card attacks|battles|is attacked
// by [an opponent's] [face-down] [Defense Position] monster [your opponent controls]:".
const DS_HEAD = /^(At the start of the Damage Step|Before damage calculation), if this (face-up |face-down )?(Attack Position |Defense Position )?card (attacks|battles|is attacked by) ([^:]+?):/i;
function damageStepTrigger(m) {
  let m2;
  const dsSelf = {};
  if (/face-up/i.test(m[2] || '')) dsSelf.faceUp = true;
  if (/face-down/i.test(m[2] || '')) dsSelf.faceDown = true;
  if (/Attack/i.test(m[3] || '')) dsSelf.attack = true;
  if (/Defense/i.test(m[3] || '')) dsSelf.defense = true;
  if (/⟨atLeastFoeAtk⟩/.test(m[5])) dsSelf.atLeastFoeAtk = true;
  if (/⟨foeDefAbove⟩/.test(m[5])) dsSelf.foeDefAbove = true;
  let foe = m[5].replace(/\s*⟨\w+⟩/g, '').trim().replace(/\s+(?:your opponent controls|on the field)$/i, '').replace(/^(?:an opponent's|your opponent's|a|an) /i, '');
  const dsFoe = {};
  if (/^face-down /i.test(foe)) { dsFoe.faceDown = true; foe = foe.slice(10); }
  if (/^face-up /i.test(foe)) { dsFoe.faceUp = true; foe = foe.slice(8); }
  if (/^Defense Position /i.test(foe)) { dsFoe.defense = true; foe = foe.slice(17); }
  if (/^Attack Position /i.test(foe)) { dsFoe.attack = true; foe = foe.slice(16); }
  if ((m2 = foe.match(/^non-(LIGHT|DARK|EARTH|WATER|FIRE|WIND) /))) { dsFoe.notAttribute = m2[1]; foe = foe.slice(m2[0].length); }
  if (!/^monster$/i.test(foe)) return null;
  return { trigger: 'damageStep', dsWhen: /^At the start/i.test(m[1]) ? 'start' : 'before', dsRole: /^attacks$/i.test(m[4]) ? 'attacker' : /attacked/i.test(m[4]) ? 'target' : 'any', dsFoe, dsSelf };
}
// The other wordings of those heads, made into that form (and "that monster" in what follows is
// the monster it battles, BATTLED).
function damageStepHeads(text) {
  return text
    // Reverse Buster: "If this card attacked a face-down Defense Position monster, at the start of the Damage Step:".
    .replace(/\bIf this card attacked (a face-down Defense Position monster), at the start of the Damage Step: You can destroy that face-down monster\./g, `At the start of the Damage Step, if this card attacks $1: You can destroy ${BATTLED}.`)
    // Ally of Justice Thousand Arms: "If this card battles a non-LIGHT monster, destroy this card before damage calculation.".
    .replace(/\bIf this card battles a non-(LIGHT|DARK|EARTH|WATER|FIRE|WIND) monster, destroy this card before damage calculation\./g, 'Before damage calculation, if this card battles a non-$1 monster: Destroy this card.')
    // Fox Fire, Umbral Horror Will o' the Wisp: a monster destroyed by battle was face-up at the
    // start of the Damage Step (a face-down one is flipped face-up then).
    .replace(/(destroyed by battle[^:.]*?),? and was (?:face-up|in face-up Attack Position) at the start of the Damage Step(?=:)/g, '$1')
    // "If this card attacks a Defense Position monster, before damage calculation:" (Ehren, Night Watchman), Cameraclops.
    .replace(/\bIf this (face-up |face-down )?(Attack Position |Defense Position )?card (attacks|battles|is attacked by) ([^,:.]+?), (before damage calculation|at the start of the Damage Step):/g,
      (all, up, pos, role, foe, when) => `${/start/i.test(when) ? 'At the start of the Damage Step' : 'Before damage calculation'}, if this ${up || ''}${pos || ''}card ${role} ${foe}:`)
    // Yubel: "Before damage calculation, when this face-up Attack Position card is attacked by an opponent's monster:".
    .replace(/\bBefore damage calculation, when this (face-up )?(Attack Position )?card is attacked by/g, 'Before damage calculation, if this $1$2card is attacked by')
    // Reflect Bounder: "..., if this card is being attacked by an opponent's monster, and was in face-up Attack Position at the start of the Damage Step:".
    .replace(/\bBefore damage calculation, if this card is being attacked by (an opponent's monster|a monster), and was in face-up Attack Position at the start of the Damage Step:/g, 'Before damage calculation, if this face-up Attack Position card is attacked by $1:')
    // Mystic Swordsman LV4: "At the start of the Damage Step, if this card attacked a face-down Defense Position monster:".
    .replace(/\bAt the start of the Damage Step, if this card attacked /g, 'At the start of the Damage Step, if this card attacks ')
    // Exploder Dragonwing: "This card's ATK must be greater than or equal to the ATK of that monster to
    // activate and to resolve this effect."; Cameraclops: "Its DEF must be higher than this card's ATK
    // ...": a mark on the head (damageStepTrigger reads it).
    .replace(/((?:At the start of the Damage Step|Before damage calculation), if this[^:]*)(:[^.]*\.)\s*This card's ATK must be greater than or equal to the ATK of that monster to activate and to resolve this effect\./g, '$1 ⟨atLeastFoeAtk⟩$2')
    .replace(/((?:At the start of the Damage Step|Before damage calculation), if this[^:]*)(:[^.]*\.)\s*Its DEF must be higher than this card's ATK to activate and to resolve this effect\./g, '$1 ⟨foeDefAbove⟩$2')
    .replace(/((?:^|\. |\n|(?<!●) (?=At the start of the Damage Step|Before damage calculation))(?:At the start of the Damage Step|Before damage calculation), if this (?:face-up |face-down )?(?:Attack Position |Defense Position )?card (?:attacks|battles|is attacked by) [^:.]+:[^.]*)/g, (sentence) => (!(() => { const h = sentence.replace(/^[.\s]+/, '').match(DS_HEAD); return h && damageStepTrigger(h); })() ? sentence : sentence
      // Neo-Spacian Grand Mole: "return both the opponent's monster and this card to the hand".
      .replace(/\breturn both (?:the opponent's monster|that monster|the attacking monster) and this card to (?:the|their owners'|its owner's) hands?\b/gi, `return ${BATTLED} to the hand along with this card`)
      // Exploder Dragonwing: "equal to the ATK the destroyed monster had on the field".
      .replace(/\bequal to the ATK the destroyed monster had on the field\b/gi, `equal to ${BATTLED}'s ATK`)
      .replace(/\b(?:that (?:face-down |face-up |attacking |Defense Position )?monster|the attacking monster|the opponent's monster|that opponent's monster|the monster it battles)('s)?/gi, (x, poss) => `${BATTLED}${poss || ''}`)
      .replace(/\bInflict damage to your opponent equal to (⟦battled⟧)'s ATK\b/g, "Inflict damage to your opponent equal to $1's ATK")));
}
// During damage calculation (battle-tricks.js offers these then), as damageCalcHeads writes them:
// "During damage calculation, if this card battles:", "..., if this card attacks:", "..., if this
// card is attacked:", "..., if a [Beast-Warrior-Type] ["Bujin"] monster you control battles:", with
// ⟨wouldTakeDamage⟩ for "and you would take damage" (Advanced Dark).
const DC_HEAD = /^During damage calculation, if (this card|a (?:([\w-]+)-Type )?(?:"([^"]+)" )?monster you control) (battles|attacks|is attacked)( ⟨wouldTakeDamage⟩)?:/i;
function damageCalcTrigger(m) {
  const filter = m[2] || m[3] ? { ...(m[2] ? { race: m[2] } : {}), ...(m[3] ? { named: m[3] } : {}) } : null;
  return { trigger: 'damageCalc', dcWho: /^this card/i.test(m[1]) ? 'self' : 'mine', dcRole: /^attacks$/i.test(m[4]) ? 'attacker' : /^is attacked$/i.test(m[4]) ? 'target' : 'any', dcFilter: filter, dcWouldTakeDamage: !!m[5] };
}
const DC_WHEN = "\\s*(?:\\((?:Quick Effect|in either player's turn)\\))?\\s*";
function damageCalcHeads(text) {
  // Half Counter: "During damage calculation, if a monster you control is being attacked: Target that
  // monster you control; that target gains ATK equal to half the original ATK of the attacking
  // monster, until the End Phase.".
  text = text.replace(/\bDuring damage calculation, if a monster you control is being attacked: Target that monster you control; that target gains (ATK|DEF) equal to half the original ATK of the attacking monster, until the End Phase\./g,
    `During damage calculation, if a monster you control is attacked: ${OURS} gains $1 equal to half the original ATK of ${BATTLED} until the end of this turn.`);
  const out = text
    // Number 62, Fabled Ashenveil, Number 54: "[Once per battle, ]If this card battles [an opponent's monster], during damage calculation (Quick Effect):".
    .replace(new RegExp(`\\b(?:Once per battle, )?[Ii]f this card battles(?: an opponent's monster)?, during damage calculation${DC_WHEN}:`, 'g'), 'During damage calculation, if this card battles:')
    // Number C73, Brotherhood of the Fire Fist - Rhino: "If a ["Fire Fist"] monster you control battles an opponent's monster | attacks or is attacked, during damage calculation (in either player's turn):".
    .replace(new RegExp(`\\bIf an? (?:"([^"]+)" )?monster you control (?:battles(?: an opponent's monster)?|attacks or is attacked), during damage calculation${DC_WHEN}:`, 'g'), (x, n) => `During damage calculation, if a ${n ? `"${n}" ` : ''}monster you control battles:`)
    // Hedge Guard, Shien's Squire, Advanced Dark, Bujingi Crane.
    .replace(/\bDuring damage calculation\s*(?:, in either player's turn|\(in either player's turn\))?\s*, (?:if|when) (an? (?:[\w-]+-Type )?(?:"[^"]+" )?monster you control) (?:battles(?: an opponent's monster)?|attacks or is attacked)( and you would take damage)?:/g,
      (x, who, dmg) => `During damage calculation, if ${who.replace(/^an /, 'a ')} battles${dmg ? ' ⟨wouldTakeDamage⟩' : ''}:`)
    // Shield Warrior, Arcana Force XIV - Temperance: any battle of yours.
    .replace(/\bDuring damage calculation\s*(?:, in either player's turn|\(in either player's turn\))?\s*:/g, 'During damage calculation, if a monster you control battles:')
    // Gem-Elephant, Kuribon.
    .replace(/\bDuring damage calculation, if this card attacked or was attacked:/g, 'During damage calculation, if this card battles:')
    .replace(/\bDuring damage calculation, if this card is attacked by (?:your opponent's|an opponent's) monster:/g, 'During damage calculation, if this card is attacked:')
    // Blackwing - Jetstream the Blue Sky.
    .replace(/\bDuring damage calculation, you can send this card from your hand to the Graveyard to prevent an? "([^"]+)" monster you control from being destroyed by this battle\./g,
      `During damage calculation, if a "$1" monster you control battles: You can send this card from your hand to the Graveyard; ${OURS} cannot be destroyed by this battle.`);
  // In those effects: your monster in the battle (OURS), the other one (BATTLED).
  return out.replace(/(During damage calculation, if (this card|a [^:]*?monster you control) [^:]*:)([^.]*)/g, (all, head, who, body) => {
    if (!DC_HEAD.test(head)) return all;
    const mine = !/^this card/i.test(who);
    // Kuribon: "You can activate this effect;" (no cost).
    let b = body.replace(/^\s*You can activate this effect; (\w)/, (x, c) => ` You can ${c.toLowerCase()}`).replace(/,? once per battle(?=;)/gi, '')
      .replace(/\bthe (ATK|DEF) of the opponent's monster it is battling\b/gi, `${BATTLED}'s $1`)
      .replace(/\b(?:the attacking monster|the opponent's monster it is battling|the opponent's monster)('s)?/gi, (x, p) => `${BATTLED}${p || ''}`)
      .replace(/\b(?:that monster you control|your battling monster|your attacking\/attacked monster|your monster)\b/gi, OURS)
      // Shien's Squire: "cannot be destroyed by battle this turn" (this battle is the one that counts).
      .replace(/\bcannot be destroyed by battle this turn\b/gi, 'cannot be destroyed by this battle')
      .replace(/, but (⟦ours⟧|that monster)/g, ', also $1')
      .replace(/, your opponent gains LP\b/g, ', also your opponent gains LP');
    if (mine) b = b.replace(/\bthat monster\b/g, OURS);
    return head + b;
  });
}
// After the battle (triggerOf 'battled'): the older and shorter wordings, as one standard head
// "At the end of the Damage Step, if this card battled|attacked|was attacked by a monster ⟨marks⟩:"
// with the other monster as BATTLED.
const BATTLE_END = 'At the end of the Damage Step, if this card';
function battleEndForms(text) {
  const foe = (race, level, attr) => `${race ? ` ⟨race=${race.split(/ or /).map((r) => r.replace(/-Type$/, '')).join('|')}⟩` : ''}${level ? ` ⟨levelMax=${level}⟩` : ''}${attr ? ` ⟨attr=${attr}⟩` : ''}`;
  const after = '(?:after damage calculation|at the end of the Damage Step)';
  return text
    // Thousand Needles, Two Thousand Needles.
    .replace(/\bWhen this Defense Position card is attacked and (?:if )?(?:the DEF of this card is higher than the ATK of the attacking monster|the ATK of the attacking monster is lower than the DEF of this card), destroy the attacking monster at the end of the Damage Step\./g,
      `${BATTLE_END} was attacked by a monster ⟨defPos⟩ ⟨defAbove⟩: Destroy ${BATTLED}.`)
    // Driven Daredevil.
    .replace(/\bAfter damage calculation, if this card was attacked by a monster with higher ATK:/g, `${BATTLE_END} was attacked by a monster ⟨foeHigherAtk⟩:`)
    // Getsu Fuhma, Karakuri Spider, Turbo Rocket, Red Dragon Archfiend/Assault Mode, Wattsquirrel:
    // "If this card attacks|battles [a Fiend or Zombie-Type | a DARK | a Level 4 or lower] monster, <step> after damage calculation|at the end of the Damage Step."
    .replace(new RegExp(`\\bIf this card (attacks|battles)(?: (?:a|an) (?:(?!(?:LIGHT|DARK|WATER|FIRE|EARTH|WIND|DIVINE) )([A-Z][\\w-]*(?: or [A-Z][\\w-]*)?(?:-Type)?) |(LIGHT|DARK|WATER|FIRE|EARTH|WIND|DIVINE) |Level (\\d+) or lower )?monster)?, ([^,.:]+?),? ${after}( \\(including in the (?:GY|Graveyard)\\))?\\.`, 'g'),
      (all, how, race, attr, level, step, incl) => `${BATTLE_END} ${how === 'attacks' ? 'attacked' : 'battled'} a monster${foe(race, level, attr)}: ${step.charAt(0).toUpperCase()}${step.slice(1)}${incl || ''}.`)
    .replace(new RegExp(`\\bIf this card (attacks|battles)(?: (?:a|an) (?:(?!(?:LIGHT|DARK|WATER|FIRE|EARTH|WIND|DIVINE) )([A-Z][\\w-]*(?: or [A-Z][\\w-]*)?(?:-Type)?) |(LIGHT|DARK|WATER|FIRE|EARTH|WIND|DIVINE) |Level (\\d+) or lower )?monster)?, ${after}[:,] (you can )?(\\w)`, 'g'),
      (all, how, race, attr, level, can, first) => `${BATTLE_END} ${how === 'attacks' ? 'attacked' : 'battled'} a monster${foe(race, level, attr)}: ${can ? 'You can ' + first : first.toUpperCase()}`)
    .replace(/\bIf this card battles, (negate the effects of the monster it battled), after damage calculation( \(including in the (?:GY|Graveyard)\))?\s*\./g, (all, step, incl) => `${BATTLE_END} battled a monster: N${step.slice(1)}${incl || ''}.`)
    // Elemental HERO Neo Bubbleman, Heraldic Beast Basilisk, Kangaroo Champ.
    .replace(/\bDestroy an opponent's monster that battles this card at the end of the Damage Step\./g, `${BATTLE_END} battled a monster: Destroy ${BATTLED}.`)
    .replace(/\bAfter damage calculation: Destroy any opponent's monster that battles this card\./g, `${BATTLE_END} battled a monster: Destroy ${BATTLED}.`)
    .replace(/\bA monster that battles with this card is changed to Defense Position after damage calculation\./g, `${BATTLE_END} battled a monster: Change ${BATTLED} to Defense Position.`)
    // Divine Knight Ishzark: "After damage calculation, when this card destroys a monster by battle:".
    .replace(/\bAfter damage calculation, (?:when|if) this card destroys (an opponent's|a) monster by battle: ([^.]*)\./g, (all, who, body) => `When this card destroys ${who} monster by battle: ${body.replace(/\b(?:that|the destroyed) monster\b/g, BATTLED)}.`);
}
function battleEndHeads(text) {
  return battleEndForms(text).replace(/(At the end of the Damage Step, if this card (?:battled|attacked|was attacked by) (?:a|an opponent's) monster(?: ⟨[^⟩]+⟩)*:)([^.]*\.?)/g, (all, head, body) => head + body
    .replace(/\b(?:the monster (?:it|this card) battled|the opponent's monster it battled|the attacking monster|the attack target|that attack target|that opponent's monster|the opponent's monster|that monster)('s)?/gi, (x, p) => `${BATTLED}${p || ''}`)
    .replace(/\bthe (original )?(ATK|DEF) of ⟦battled⟧/g, "⟦battled⟧'s $1$2")
    .replace(/\b(its) (ATK|DEF)\b/g, (x, its, st) => `${BATTLED}'s ${st}`)
    .replace(/\b([Ii])nflict damage equal to (half )?(⟦battled⟧'s (?:ATK|DEF)) to your opponent\b/g, (x, i, half, what) => `${i}nflict damage to your opponent equal to ${half || ''}${what}`)
    .replace(/\bequal to half ⟦battled⟧'s/g, "equal to half of ⟦battled⟧'s")
    .replace(/^ Destroy all other monsters\./, ' Destroy all other monsters on the field.')
    .replace(/, and you gain Life Points\b|, and gain Life Points\b| and gain Life Points\b/g, ', also you gain Life Points'));
}
export function triggerOf(sentence) {
  // "When this card is Synchro Summoned, you can ..." reads as "When this card is Synchro Summoned: ...".
  const s = colonTrigger(faceUpTrigger(unmark(sentence || '').trim().replace(/^Once per turn,\s*/i, ''))).replace(/^((?:When|If) this card [^,:;]*?), you can\s+/i, '$1: ');
  let m;
  if (/^(?:When|If) this card(?: on the field)? is Tributed(?: by a card effect)?(?: and sent to the (?:GY|Graveyard))?:/i.test(s)) return { trigger: 'tributed' };
  // Tragoedia, Gorz: damage you take (from the hand or a face-up card; triggers.js damageTaken).
  // A Trap's stays with the player, who activates it (its amount is the last damage they took).
  if (/^(?:When|If|Each time) you take battle damage(?: from an opponent's attacking monster| from a direct attack)?:/i.test(s)) return { trigger: 'tookDamage', damage: 'battle' };
  if (/^(?:When|If|Each time) you take damage(?: from a card in your opponent's possession)?:/i.test(s)) return { trigger: 'tookDamage' };
  // Before damage is worked out (battle-tricks.js offers these in the Damage Step): "At the start of
  // the Damage Step, if this card attacks a face-down Defense Position monster:" (Paladin of White
  // Dragon), "Before damage calculation, if this face-up Attack Position card is attacked by an
  // opponent's monster:" (Yubel, Reflect Bounder), the standard forms damageStepHeads makes.
  { const ds = s.match(DS_HEAD); if (ds) { const t = damageStepTrigger(ds); if (t) return t; } }
  { const dc = s.match(DC_HEAD); if (dc) return damageCalcTrigger(dc); }
  // Another monster destroyed (Torrential Reborn, Verdant Sanctuary, Domino Effect): "When a [kind
  // of] monster [you control | your opponent controls | on the field] is destroyed [by battle | by a
  // card effect] [and sent to the GY]:" (trigger otherDestroyed, offered from a face-up card on
  // your field; self.battled is the destroyed monster, in its owner's graveyard).
  if ((m = s.match(OTHER_SUMMONED))) { const t = otherSummonedOf(m); if (t) return t; }
  if ((m = s.match(OTHER_DESTROYED) || s.replace(/^((?:When|If|Each time) [^:,]*? destroyed[^:,]*?), (?:you can )?/i, '$1: ').match(OTHER_DESTROYED))) return otherDestroyedOf(m);
  if (/^(?:When|If) this card is sent from the field to the (?:GY|Graveyard)\b[^:]*:/i.test(s)) return { trigger: 'graveyard', fromField: true };
  // Destroyed: by battle or by a card effect, or by the opponent's card ("cause", "byOpponent").
  if ((m = s.match(DESTROYED_TRIGGER))) {
    const how = (m[1] || '').toLowerCase();
    // Scrap Beast: "destroyed by the effect of a "Scrap" card": any card effect (the player sees which).
    const cause = /result of battle|^by battle$/.test(how) ? 'battle' : (/card effect/.test(how) && !/battle/.test(how)) || /^by the effect of/.test(how) ? 'effect' : null;
    return { trigger: 'graveyard', fromField: true, destroyed: true, ...(cause ? { cause } : {}), ...(/opponent/.test(how) ? { byOpponent: true } : {}) };
  }
  if ((m = s.match(/^(?:When|If) this card is sent to (?:the|your) (?:GY|Graveyard)(?: by (a card effect|your opponent's card effect|a card effect your opponent controls))?:/i))) {
    return { trigger: 'graveyard', ...(m[1] ? { cause: 'effect' } : {}), ...(m[1] && /opponent/i.test(m[1]) ? { byOpponent: true } : {}) };
  }
  // The Fableds, the Dark World monsters: "If this card is discarded (to the GY) (by a card effect)";
  // Reign-Beaux: "... discarded from your hand to your Graveyard by an opponent's card effect".
  if ((m = s.match(/^(?:When|If) this card is discarded(?: directly)?(?: from your hand)?(?: (?:to|into) (?:the|your) (?:GY|Graveyard))?(?: by (a card effect|an opponent's card effect|your opponent's card effect|a card effect your opponent controls|an effect of a card controlled by your opponent))?:/i))) {
    return { trigger: 'graveyard', fromHand: true, ...(m[1] && /opponent/i.test(m[1]) ? { byOpponent: true } : {}) };
  }
  // Night Assailant: "When this card is sent from the hand to the Graveyard:".
  if (/^(?:When|If) this card is sent from (?:the|your) hand to (?:the|your) (?:GY|Graveyard):/i.test(s)) return { trigger: 'graveyard', fromHand: true };
  // Wulf, Lightsworn Beast: "If this card is sent from your Deck to the GY:".
  if (/^(?:When|If) this card is sent from (?:the|your) Deck to (?:the|your) (?:GY|Graveyard)(?: by a card effect)?:/i.test(s)) return { trigger: 'graveyard', fromDeck: true };
  if (/^(?:When|If) this card is banished(?: from the field)?:/i.test(s)) return { trigger: 'banished' };
  if (/^(?:When|If) this card destroys (?:an opponent's|a|your opponent's|1) monster by battle(?: and sends it to the (?:GY|Graveyard))?(?:, after damage calculation)?:/i.test(s)) return { trigger: 'battleKill' };
  // D.D. Assailant: "After damage calculation, when this card is destroyed by battle with an
  // opponent's monster:": destroyed by battle, with the monster it battled.
  if (/^After damage calculation, (?:when|if) this card is destroyed by battle(?: with (?:an opponent's|a) monster)?:/i.test(s)) return { trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle' };
  // Wall of Illusion: "If this card is attacked by a monster, after damage calculation:".
  if (/^(?:When|If) this card is attacked(?: by (?:a|an opponent's) monster)?, after damage calculation:/i.test(s)) return { trigger: 'battled', attacked: true };
  // Ryu Kokki: "At the end of the Damage Step, if this card battled a Warrior or Spellcaster-Type
  // monster:"; Hyper Hammerhead: "..., if an opponent's monster that battled this card is not destroyed:".
  if ((m = s.match(/^At the end of the Damage Step, if this (?:face-up )?(?:Attack Position )?card (?:battled|battles) (?:a|an|an opponent's) (?:([A-Z][\w-]*?)(?: or ([A-Z][\w-]*?))?(?:-Type)? )?monster:/))) {
    return { trigger: 'battled', ...(m[1] ? { races: [m[1], m[2]].filter(Boolean) } : {}) };
  }
  if (/^At the end of the Damage Step, if an opponent's monster that battled this card is not destroyed:/i.test(s)) return { trigger: 'battled', survived: true };
  // The forms battleEndHeads writes: "At the end of the Damage Step, if this card battled|attacked|was
  // attacked by a monster ⟨race=Fiend|Zombie⟩ ⟨levelMax=4⟩ ⟨attr=DARK⟩ ⟨defPos⟩ ⟨defAbove⟩ ⟨foeHigherAtk⟩:".
  if ((m = s.match(/^At the end of the Damage Step, if this card (battled|attacked|was attacked by) (?:a|an opponent's) monster((?: ⟨[^⟩]+⟩)*):/))) {
    const marks = Object.fromEntries([...m[2].matchAll(/⟨([^=⟩]+)(?:=([^⟩]+))?⟩/g)].map((x) => [x[1], x[2] == null ? true : x[2]]));
    return { trigger: 'battled', ...(m[1] === 'attacked' ? { attacker: true } : m[1] === 'was attacked by' ? { attacked: true } : {}),
      ...(marks.race ? { races: marks.race.split('|') } : {}), ...(marks.levelMax ? { foeLevelMax: Number(marks.levelMax) } : {}), ...(marks.attr ? { foeAttribute: marks.attr } : {}),
      ...(marks.defPos ? { defense: true } : {}), ...(marks.defAbove ? { defAbove: true } : {}), ...(marks.foeHigherAtk ? { foeHigherAtk: true } : {}) };
  }
  // Blackwing Armor Master, Zanji: "At the end of the Damage Step, if this card attacked (a monster):";
  // Barbaroid: "After damage calculation, if this card attacked an opponent's monster:"; Rocket
  // Warrior: "If this card attacks a monster, after damage calculation:".
  if (/^(?:At the end of the Damage Step|After damage calculation), if this card attacked(?: (?:a|an|an opponent's) monster)?:/i.test(s)
    || /^(?:If|When) this card attacks (?:a|an|an opponent's) monster, (?:after damage calculation|at the end of the Damage Step):/i.test(s)) return { trigger: 'battled', attacker: true };
  // Prickle Fairy, Legendary Jujitsu Master: "If this (Defense Position) card battled a monster, at
  // the end of the Damage Step:"; Neos Wiseman: "At the end of the Damage Step, if this card battled
  // an opponent's monster:" (above); "After damage calculation, if this card battles an Effect Monster:".
  if ((m = s.match(/^If this (Defense Position )?card battled (?:a|an|an opponent's) monster, at the end of the Damage Step:/i))) return { trigger: 'battled', ...(m[1] ? { defense: true } : {}) };
  if (/^After damage calculation, if this card battles an Effect Monster:/i.test(s)) return { trigger: 'battled', foeEffect: true };
  // "When this card declares an attack (on an opponent's monster):" (Vylon Soldier, VWXYZ-Dragon Catapult Cannon).
  if ((m = s.match(/^(?:When|If) this card declares an attack( on an opponent's monster)?:/i))) return { trigger: 'attacks', ...(m[1] ? { onMonster: true } : {}) };
  // An attack being declared: "When this card is targeted for an attack:" (Krebons, Decoy Dragon),
  // "When an opponent's monster declares an (direct) attack:" (from the field).
  if (/^(?:When|If) this (?:card|face-up card) is (?:targeted for an attack|selected as an attack target)(?: by an opponent's monster)?:/i.test(s)) return { trigger: 'attackTargeted' };
  if ((m = s.match(/^(?:When|If) (?:an|your) opponent's monster declares (?:an attack|a (direct) attack):/i))) return { trigger: 'attackDeclared', ...(m[1] ? { direct: true } : {}) };
  // Robbin' Goblin, Poison Fangs (a Beast-Type monster): any of your monsters' battle damage.
  if ((m = s.match(/^Each time (?:a|an) (?:([A-Z][\w-]*?)(?:-Type)? )?monster(?: you control)? inflicts (?:Battle Damage|battle damage) to (?:your opponent's Life Points|your opponent):/i))) {
    return { trigger: 'anyBattleDamage', ...(m[1] ? { race: m[1] } : {}) };
  }
  // D.D. Warrior Lady: "After damage calculation, when this card battles an opponent's monster:".
  if (/^After damage calculation, (?:when|if) this card battles (?:an opponent's|a|your opponent's) monster:/i.test(s)) return { trigger: 'battled' };
  // "When this card inflicts battle damage to your opponent (by a direct attack):" (Spirit Reaper's
  // discard, Don Zaloog, Kycoo). A comma instead of the colon is the older wording.
  if ((m = s.match(/^(?:When|If) this card inflicts (?:Battle Damage|battle damage) to (?:your opponent|your opponent's Life Points)( (?:by|with) a direct attack| by direct attack)?(?::|, (?!you can\b))/i))) {
    return { trigger: 'battleDamage', ...(m[1] ? { direct: true } : {}) };
  }
  // Tiger Dragon: "When this card is Tribute Summoned by Tributing a Dragon monster:" (tributeRace).
  if ((m = s.match(/^(?:When|If) this card is Tribute Summoned by Tributing (?:a|an) ([A-Z][A-Za-z-]*(?: [A-Z][A-Za-z-]*)??)(?:-Type)? monster:/))) return { trigger: 'summoned', how: 'tribute', tributeRace: m[1] };
  // Artifact Scythe: "If this card is Special Summoned during your opponent's turn:" (theirTurn).
  if ((m = s.match(/^(?:When|If) this card is (Normal or Special|Normal or Flip|Normal|Special|Flip|Synchro|Xyz|Fusion|Ritual|Tribute) Summoned(?: successfully)?( during your opponent's turn)?:/i))) {
    const how = { 'normal or special': 'any', 'normal or flip': 'normalOrFlip' }[m[1].toLowerCase()] || m[1].toLowerCase();
    return { trigger: 'summoned', how, ...(m[2] ? { theirTurn: true } : {}) };
  }
  // Swap Frog: "When this card is Summoned:" is any Summon, Flip Summons included.
  if (/^(?:When|If) this card is Summoned(?: successfully)?:/i.test(s)) return { trigger: 'summoned', how: 'all' };
  if (/^(?:FLIP|(?:When|If) this card is flipped face-up):/i.test(s)) return { trigger: 'flip' };
  return phaseTrigger(s);
}

// When a phase starts: "During your End Phase:", "During each of your Standby Phases:", "During
// the End Phase, if this card destroyed a monster by battle this turn:" (Horus the Black Flame
// Dragon LV6), "At the end of the Battle Phase, if this card attacked or was attacked:" (the
// Gladiator Beasts). { trigger: 'phase', phase: 'standby' | 'end' | 'battleEnd', turn: 'mine' |
// 'opponent' | null, killed?, battledThisTurn? }. Only the conditions the duel screen can check;
// with another one it stays an effect the player uses (timingOf). The server's own End Phase
// rules (endPhaseReturn: the Dragon Rulers, the Spirits, the Neos Fusions) aren't offered again.
const PHASE_IFS = [
  [/^this card destroyed (?:a|an opponent's) monster by battle this turn$/i, { killed: true }],
  [/^this card is in your (?:GY|Graveyard)$/i, {}],
  // The Monarchs Erupt: "if you control no Tribute Summoned monsters" (controlNone: a filter).
  [/^you control no (.+?) monsters?$/i, (m) => { const w = parseWhich(`1 ${m[1]} monster`); return w && w.filter ? { controlNone: w.filter } : null; }],
  // Treeborn Frog: "you do not control "Treeborn Frog"", "you control no Spell/Trap Cards" (a list of filters).
  [/^you do not control "([^"]+)"$/i, (m) => ({ controlNone: [{ named: m[1], exactName: true, kind: 'card' }] })],
  [/^you control no Spell\/Trap Cards$/i, { controlNone: [{ kind: 'spelltrap', anyFace: true }] }],
  // Twin-Headed Behemoth: card.destroyedTurn (battle, effects and the server's rules mark it).
  [/^this card is in (?:your|the) (?:GY|Graveyard) because it was destroyed (?:on the field )?and sent there this turn$/i, { destroyedThisTurn: true }],
  // How this card left the field or hand this turn (card.left, stamped by the server: revivals.js
  // applyLeftStamps, leftFits). Fox Fire, XX-Saber Darksoul, Hysteric Sign, Evil HERO Infernal
  // Prodigy, Triple Star Trion, Caribou, the Aesir, D.D. Survivor, D.D. Scout Plane.
  [/^this card was destroyed by battle(?: and sent to (?:the|your) (?:GY|Graveyard))? this turn$/i, { left: { to: 'graveyard', from: ['field'], battle: true } }],
  [/^this card was destroyed by battle and sent to the (?:GY|Graveyard) this turn and was face-up at the start of the Damage Step$/i, { left: { to: 'graveyard', from: ['field'], battle: true, faceUp: true } }],
  [/^this card was sent from (?:your side of the field|the field|your field) to (?:your|the) (?:GY|Graveyard) this turn$/i, { left: { to: 'graveyard', from: ['field'], ownField: true } }],
  [/^this card is in (?:the|your) (?:GY|Graveyard) because it was sent there from the hand or field this turn$/i, { left: { to: 'graveyard', from: ['hand', 'field'] } }],
  [/^this card was Tributed this turn to Tribute Summon a "([^"]+)" monster$/i, (m) => ({ left: { to: 'graveyard', from: ['field'], tributeFor: m[1] } })],
  [/^this card is in (?:the|your) (?:GY|Graveyard) because it was sent there this turn as a Tribute for a (?:successful )?Tribute Summon$/i, { left: { to: 'graveyard', from: ['field'], tributeFor: true } }],
  [/^this card is in (?:the|your) (?:GY|Graveyard) because it was destroyed by a card effect and sent there this turn$/i, { left: { to: 'graveyard', from: ['field'], battle: false, destroyed: true } }],
  [/^this face-up card you controlled was destroyed by your opponent's card and sent to your (?:GY|Graveyard) this turn$/i, { left: { to: 'graveyard', from: ['field'], faceUp: true, ownField: true, destroyed: true, byOpponent: true } }],
  [/^this card was banished while face-up,? on your side of the field,? this turn$/i, { left: { to: 'banished', from: ['field'], faceUp: true, ownField: true } }],
  [/^this card is currently banished, and was banished this turn$/i, { left: { to: 'banished' } }],
  [/^this card (?:attacked or was attacked|battled)(?: this turn)?$/i, { battledThisTurn: true }],
  [/^this card was Normal Summoned this turn$/i, { selfNormal: true }],
  // Stardust Dragon: "if this effect was activated this turn" (its Tribute-self negate marks it).
  [/^this effect was activated this turn$/i, { selfActivatedThisTurn: true }],
  [/^this effect was used this turn$/i, { selfSavedThisTurn: true }],
  // Dark Magician of Chaos: "if this card was Normal or Special Summoned this turn" (card.summonedTurn,
  // recorded by the server's Summon rule; a flip doesn't count).
  [/^this card was (?:Normal or Special|Special or Normal) Summoned this turn$/i, { summonedThisTurn: true }],
  [/^you (?:did not|have not|didn't) Normal Summon(?:\/Set)?(?: or Set)?(?: a monster)? this turn$/i, { noNormal: true }],
];
function phaseTrigger(s) {
  let m = s.match(/^(?:Once per turn, )?During (your opponent's|your|each of your opponent's|each of your|the|each|each player's|either player's) (End|Standby) Phases?(?:, if ([^:]+))?:\s/i);
  let phase, turn = null, cond = null;
  if (m) {
    phase = m[2].toLowerCase();
    turn = /opponent/i.test(m[1]) ? 'opponent' : /^(?:your|each of your)$/i.test(m[1]) ? 'mine' : null;
    cond = m[3] || null;
  } else if ((m = s.match(/^At the end of the Battle Phase(?:, if ([^:]+))?:\s/i))) {
    phase = 'battleEnd';
    cond = m[1] || null;
  } else return null;
  if (endPhaseReturn({ desc: s })) return null;
  let extra = {};
  if (cond) {
    // "if this card is in your Graveyard and you do not control "Treeborn Frog"": each part.
    for (const part of cond.trim().split(/ and (?=you |this card )/i)) {
      const known = PHASE_IFS.find(([re]) => re.test(part.trim()));
      if (!known) return null;
      const more = typeof known[1] === 'function' ? known[1](part.trim().match(known[0])) : known[1];
      if (!more) return null;
      const none = [extra.controlNone, more.controlNone].flat().filter(Boolean);
      extra = { ...extra, ...more, ...(none.length ? { controlNone: none.length === 1 && !Array.isArray(more.controlNone) && !Array.isArray(extra.controlNone) ? none[0] : none } : {}) };
    }
  }
  return { trigger: 'phase', phase, ...(turn ? { turn } : {}), ...extra };
}

// "(Rock-Type/DARK/Level 4/ATK 1800/DEF 1000)", "(Fiend-Type/Tuner/EARTH/Level 2/ATK 0/DEF 0)":
// what a Trap monster is on the field, or null (ATK "?" and the like stay the player's).
export function trapMonsterStats(desc) {
  const m = String(desc || '').match(/as an? (?:Normal|Effect) Monster \(([^)]+)\)/i);
  if (!m) return null;
  const parts = m[1].split('/').map((x) => x.trim());
  const level = parts.find((x) => /^Level \d+$/i.test(x));
  const atk = parts.find((x) => /^ATK \d+$/i.test(x));
  const def = parts.find((x) => /^DEF \d+$/i.test(x));
  const attribute = parts.find((x) => /^(DARK|LIGHT|EARTH|WATER|FIRE|WIND|DIVINE)$/.test(x));
  if (!level || !atk || !def || !attribute || parts.length < 5) return null;
  return { race: parts[0].replace(/-Type$/i, ''), attribute, level: Number(level.slice(6)), atk: Number(atk.slice(4)), def: Number(def.slice(4)), tuner: parts.includes('Tuner') };
}

const zeroOf = (which) => (/ATK and DEF|ATK\/DEF/i.test(which) ? { atk: true, def: true } : /DEF/i.test(which) ? { def: true } : { atk: true });

// ---- once per turn ----
// The key a use of this effect is recorded under in duel.used (see usedAlready). "Once per turn"
// alone is for each copy: the key includes where that copy is. A limit by name ("You can only use
// this effect of X once per turn") counts every copy. The use also records the copy's uid, so the
// copy is still known after it moves to another zone, and another in its place isn't mistaken for it.
export function limitKey(card, effect, self) {
  const limit = effect && effect.limit;
  if (!card || !limit) return null;
  const which = limit.shared ? `#${limit.shared}` : `#${limit.index}`;
  const copy = limit.hard ? '' : `@${self ? `${self.zone}:${self.index}` : 'hand'}`;
  return `${card.name}${which}${copy}`;
}
// Whether this player has used it already: this turn, or this Duel for "once per Duel".
export function usedAlready(duel, username, card, effect, self) {
  // Perditious Puppeteer: the monsters it took can't activate their effects that turn.
  if (card && card.exists && card.puppetTurn != null && duel && card.puppetTurn === duel.turn) return true;
  const key = limitKey(card, effect, self);
  if (!key || !duel) return false;
  const perDuel = effect.limit.per === 'duel';
  const soft = !effect.limit.hard, name = key.replace(/@[^@]*$/, '');
  // u.stay: the stay on the field it was used in (copies.js); one that left and came back starts again.
  const again = (u) => u.stay != null && card.stay != null && u.stay !== card.stay;
  const same = (u) => (soft && !perDuel && again(u) ? false : soft && u.uid && card.uid ? u.uid === card.uid && u.key.replace(/@[^@]*$/, '') === name : u.key === key);
  // Artifact Durendal: changing an effect and the shuffle are one choice (activation-responses.js: oneChoice).
  const reply = (u) => !!effect.limit.withResponse && u.key === `xyzResponse:${card.id}` && (!u.uid || !card.uid || u.uid === card.uid);
  const uses = (duel.used || []).filter((u) => u && u.by === username && (same(u) || reply(u)) && (perDuel ? u.duel : u.turn === duel.turn)).length;
  return uses >= (effect.limit.times || 1);
}
// "once while this card is face-up": whether it's been used, and the board with the use recorded.
// Evilswarm Ouroboros: "Each effect can only be used once while this card is face-up": effect.whileUp
// is that bullet's own key ('each:N'), recorded in card.onceWhileUpKeys.
export const usedWhileUp = (effect, self) => !!(effect && effect.whileUp && self && self.card
  && (typeof effect.whileUp === 'string' ? (self.card.onceWhileUpKeys || []).includes(effect.whileUp) : self.card.onceWhileUp));
export function markWhileUp(board, effect, self) {
  const row = self && ({ monsters: 'm1', spelltraps: 'st' })[self.zone];
  if (!effect || !effect.whileUp || !row || !board || !board[row]) return null;
  const slot = board[row][self.index];
  const here = slot && slot.card ? slot.card : slot;
  if (!here || !here.exists || !sameCopy(here, self)) return null;
  const list = [...board[row]];
  const mark = typeof effect.whileUp === 'string' ? { onceWhileUpKeys: [...(here.onceWhileUpKeys || []), effect.whileUp] } : { onceWhileUp: true };
  list[self.index] = slot && slot.card ? { ...slot, card: { ...here, ...mark } } : { ...here, ...mark };
  return { row, list };
}
// The entry to add to duel.used for a use of it.
export function useEntry(duel, username, card, effect, self) {
  const key = limitKey(card, effect, self);
  if (!key || !duel) return null;
  return { by: username, key, turn: duel.turn, ...(effect.limit.hard ? {} : { ...uidOf(card), ...(card.exists && card.stay != null ? { stay: card.stay } : {}) }), ...(effect.limit.per === 'duel' ? { duel: true } : {}) };
}
// Effects that happen when something is done to the card ("When this card is Tributed:").
export function triggeredEffects(card, trigger) {
  // The Djinns of Rituals give theirs to the monster Ritual Summoned with them.
  return [...parseActions(card).effects.filter((e) => e.trigger === trigger), ...ritualGrants(card, trigger)];
}

// ---- returning to the hand in the End Phase ----
// "During your opponent's End Phase, if this card was Special Summoned: Return it to the hand."
// (the Dragon Rulers): 'opponent'. Spirit monsters ("During the End Phase of the turn this card is
// Normal Summoned or flipped face-up: Return it to the hand."): 'spirit'.
export function endPhaseReturn(card) {
  const d = (card && card.desc) || '';
  if (/During your opponent's End Phase, if (?:this card was Special Summoned|you control this Special Summoned card): Return it to the hand/i.test(d)) return 'opponent';
  // Slifer the Sky Dragon, Obelisk the Tormentor: "during the End Phase, if this card was Special Summoned: Send it to the GY."
  if (/during the End Phase, if this card was Special Summoned: Send it to the (?:GY|Graveyard)/i.test(d)) return 'graveyardIfSpecial';
  // The Neos Fusions: "Once per turn, during the End Phase: Shuffle this card into the Extra Deck."
  if (/during (?:the|each) End Phase: (?:Shuffle|Return) this card (?:in)?to the Extra Deck|This card returns to the Extra Deck during the End Phase/i.test(d)) return 'extraDeck';
  if (/This card returns to its owner's hand during the End Phase of the turn it is Special Summoned/i.test(d)) return 'spiritSpecial'; // Yamato-no-Kami
  if (/This card returns to (?:its|the) owner's hand during the End Phase of the turn (?:it|that this card) is Normal Summoned or flipped face-up/i.test(d)) return 'spirit';
  if (/During the End Phase of the turn this card (?:is|was) Normal Summoned or flipped face-up: Return it to the hand|during the End Phase, if this card was Normal Summoned or flipped face-up this turn: Return it to the hand/i.test(d)) return 'spirit';
  return null;
}

// Madolche Chateau: a "Madolche" monster's effect that would return monsters in your graveyard to
// the Deck. You may add them to your hand instead.
export function chateauSaves(step, card, mine, picks) {
  return !!(step && step.do === 'move' && step.to === 'deck' && card && /Monster/.test(card.type || '') && matchesFilter(card, { named: 'Madolche' })
    && picks.length > 0 && picks.every((p) => p.side === 'mine' && p.zone === 'graveyard' && /Monster/.test((p.card && p.card.type) || ''))
    && ((mine && mine.st) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === 'Madolche Chateau'));
}
// A step in words, with what it does to the monster afterwards.
// Without the double space an empty "from" leaves (the monster it battled).
// A coin toss or die roll: { ok, result } (result in words, for the log).
export function tossFor(step, random = Math.random) {
  if (step.do === 'coin') {
    const heads = Array.from({ length: step.times }, () => random() < 0.5);
    const n = heads.filter(Boolean).length;
    return { ok: n >= step.atLeast, count: n, result: step.times === 1 ? (n ? 'Heads' : 'Tails') : `${n} of ${step.times} heads`, ...(step.faces ? { faces: n } : {}) }; // faces: step.ifRoll goes by the heads (Sand Gambler)
  }
  // Roulette Barrel: "roll a six-sided die twice": both faces (count, for pick.levelsOfRoll).
  if (step.rolls === 2) {
    const a = 1 + Math.floor(random() * 6), b = 1 + Math.floor(random() * 6);
    return { ok: true, count: [a, b], roll: a, result: `Rolled a ${a} and a ${b}` };
  }
  // Fire Darts: three rolls, added up.
  if (step.rolls === 3) {
    const all = [0, 0, 0].map(() => 1 + Math.floor(random() * 6));
    return { ok: true, count: all.reduce((a, b) => a + b, 0), result: `Rolled a ${all[0]}, a ${all[1]} and a ${all[2]}` };
  }
  const roll = 1 + Math.floor(random() * 6);
  return { ok: !step.unless.includes(roll), count: roll, roll, result: `Rolled a ${roll}` };
}
export const describeStep = (...args) => describeStepText(...args).replace(/ {2,}/g, ' ').replace(/\bup to 60 /g, 'any number of ').replace(/^Tribute 1 undefined\b/, 'Tribute this card').replace(/ :/g, ':').replace(/ ([,.])/g, '$1')
  .replace(/(\S+ )⟦declared⟧ (monsters?)\b/g, (all, before, mons) => `${before}${mons} of the declared ${args[0] && args[0].pick && args[0].pick.filter && args[0].pick.filter.attribute === DECLARED ? 'Attribute' : 'Type'}`).trim();
// The same, for an effect about a monster that was Summoned or is attacking, not one it battled
// (Slifer: "that monster loses 2000 ATK").
const NOT_BATTLED = ['otherSummoned', 'otherDestroyed', 'attackDeclared', 'attackTargeted', 'attacks'];
export const sayWords = (effect, text) => (effect && NOT_BATTLED.includes(effect.trigger) ? String(text).replace(/\bThe monster it battled\b/g, 'That monster').replace(/\bthe monster it battled\b/g, 'that monster') : text);
export const sayStep = (effect, step) => sayWords(effect, describeStep(step));
function describeStepText(step) {
  // A step with words of its own (the handlers' rare ones).
  if (step && step.say) return step.say;
  let s = describeStepOnly(step);
  if (step && step.optional && s) s = `You can ${/^Special Summon/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)}`;
  if (step && step.zero) {
    const which = step.zero.atk && step.zero.def ? 'ATK and DEF' : step.zero.def ? 'DEF' : 'ATK';
    const n = step.zero.value || 0;
    s += step.do === 'position' ? `, and its ${which} becomes ${n}${step.zero.thisTurn ? ' until the end of this turn' : ''}` : `, with ${n} ${which}`;
  }
  if (step && step.untilEndPhase && !step.noAttack) s += ' until the End Phase';
  if (step && step.ifRoll && s) s = `On a ${step.ifRoll.length > 1 ? `${step.ifRoll.slice(0, -1).join(', ')} or ${step.ifRoll[step.ifRoll.length - 1]}` : step.ifRoll[0]}: ${s}`;
  if (step && step.pick && step.pick.countOf) s = `${s.replace(step.pick.upTo ? /\bup to \d+ / : /\b(?:up to )?\d+ /, '')}, ${step.pick.upTo ? 'up' : 'equal'} to the number of ${step.pick.countOf.text} you control`;
  if (step && step.pick && step.pick.levelsOfRoll) s += ' whose Level equals one of the numbers rolled';
  if (step && step.pick && step.pick.notNamesOfLast) s += ' with a different name than the destroyed cards';
  if (step && step.pick && step.pick.tributedFor) s += ' that was Tributed for that Ritual Summon';
  if (step && (step.levelPlusOfLast || step.levelPlus)) s += step.levelPlus ? `, and increase its Level by ${step.levelPlus}` : ', and increase its Level by the Level of that monster';
  if (step && step.pick && step.pick.levelOfRemoved) s += step.ifRoll ? ' whose Level equals the number rolled' : ' whose Level equals the number of counters removed';
  if (step && step.pick && step.pick.levelMaxOf) s += `, whose Level is at most the number of ${step.pick.levelMaxOf.text}`;
  const many = step && step.pick && (step.pick.n > 1 || step.pick.upTo || step.pick.all);
  if (step && step.negateSummoned) s += `, with ${many ? 'their' : 'its'} effects negated`;
  if (step && step.noSynchroMaterial) s += ', and it can\'t be a Synchro Material';
  if (step && step.neverAttacks) s += `, but ${many ? 'they' : 'it'} can't attack`;
  if (step && step.noAttackThisTurn && !/can't attack|cannot attack/.test(s)) s += `, and ${many ? 'they' : 'it'} can't attack ${step.direct ? 'directly ' : ''}this turn`;
  if (step && step.endPhase) s += `, but ${{ destroy: 'destroy', banish: 'banish', deck: 'shuffle', hand: 'return', send: 'send' }[step.endPhase]} ${step.pick && (step.pick.n > 1 || step.pick.upTo) ? 'them' : 'it'} ${step.endPhase === 'deck' ? 'into the Deck ' : step.endPhase === 'hand' ? 'to the hand ' : step.endPhase === 'send' ? 'to the GY ' : ''}during the End Phase${step.endPhaseTurn === 'yourNext' ? ' of your next turn' : ''}`;
  if (step && step.returnAt === 'secondStandby') s += ' (it comes to your hand in your second Standby Phase)';
  if (step && step.comesBack) s += ` (it comes back in the next ${step.comesBack.when === 'end' ? 'End' : 'Standby'} Phase)`;
  return s;
}

// A monster's Level now: an effect may have changed it until the End Phase (card.levelNow).
// Shine Knight: "This card is Level 4 while in face-up Defense Position."
const LEVEL_WHILE_DEFENSE = /(?:This card is|While this card is in face-up Defense Position, it is) Level (\d+)(?: while in face-up Defense Position|\.|$)/i;
export const levelOf = (card) => {
  if (!card) return 0;
  if (card.levelNow != null) return Number(card.levelNow) || 0;
  const m = card.defensePosition && !card.set && !card.negated && LEVEL_WHILE_DEFENSE.exec(card.desc || '');
  return Number(m ? m[1] : card.level) || 0;
};
export { LEVEL_WHILE_DEFENSE };

const cache = new Map();
// A Gemini monster in a duel is a Normal Monster until it's Normal Summoned again on the field
// (card.geminiActive, set by "Gemini Summon"); until then it has no effects.
export const isGemini = (card) => /Gemini/.test((card && card.type) || '');
// "Treated as a Normal Monster while face-up on the field or in the GY": anywhere else, face-down, or
// once Gemini Summoned, it's an Effect Monster. inGrave: the card is being looked at in a graveyard.
export const geminiIsNormal = (card) => isGemini(card) && !!card.user && (!!card.inGrave || (!!card.exists && !card.set && !card.geminiActive && !card.geminiBy));
// An Effect Monster, whatever the colour of its card. The type of an Xyz, Synchro or Fusion Monster
// doesn't say ("XYZ Monster"), so its typeline does; without one, its text has more than its materials.
export function isEffectMonster(card) {
  const type = String((card && card.type) || '');
  const frame = String((card && card.frameType) || '').toLowerCase();
  if (!card || geminiIsNormal(card) || /Normal|Token/.test(type) || /^(?:normal|token)/.test(frame)) return false;
  if (frame.startsWith('effect') || /Effect|Flip|Tuner|Toon|Union|Gemini|Spirit/.test(type)) return true;
  if (!/Fusion|Synchro|XYZ/i.test(type)) return false;
  if (Array.isArray(card.typeline)) return card.typeline.includes('Effect');
  const [materials, ...rest] = String(card.desc || '').replace(/\([^)]*always treated as[^)]*\)/gi, '').split(/\r?\n/);
  return /\S/.test(rest.join('')) || /\b(?:must|this card|gains)\b/i.test(materials);
}
// On the field and not Gemini Summoned yet: a Normal Monster, so nothing its text says applies.
export const geminiWaiting = (card) => isGemini(card) && !!card.user && !!card.exists && !card.geminiActive && !(card.geminiBy && !card.set);
export const geminiAsleep = (card) => (isGemini(card) && !!card.user && !card.geminiActive && !(card.exists && !card.set && card.geminiBy)) || isNegated(card);
// A face-up card whose effects are negated (card.negated: a turn number, "until the end of that
// turn", cleared by the server's End Phase rule; true until it leaves the field; or the name of
// the card doing it, such as "Skill Drain", kept up by the server's negation rule).
export const isNegated = (card) => !!(card && card.negated && card.exists);
// A "declare" whose value no later step of that effect uses (The Hunter with 7 Weapons: "When
// battling that Type of monster, ...", a rule the app doesn't keep) isn't carried out: the effect
// is left for the player.
// "(but|also) destroy it during the End Phase (of this turn | of your next turn)", "send it to the
// GY during the End Phase", "Destroy it during your End Phase": the summoned monster leaves then
// (card.endPhaseGo, server/src/rules.js). [1] the verb, [2] "next turn".
export const END_DELAY = /^(?:but |also |and )?(destroy|banish|shuffle|return|send) (?:it|them|that monster|those monsters|that target|those targets)(?: to (?:the|its owner's|your) hand| into the (?:Main )?Deck| to the (?:GY|Graveyard))? during (?:the|your) End Phase(?: of this turn| this turn|( of your next turn))?(?: if it is still on the field)?\.?$/i;
// "During your (opponent's) 2nd Standby Phase after (this card's) activation, <what>" and Doom Lord's
// "The banished monster returns to the opponent's side of the field, in the same battle position,
// during your 2nd Standby Phase after activation."
const LATER_WHEN = "(?:during|in) (your|your opponent's) (next|first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th) Standby Phase(?: after (?:this card's |this effect's |its )?activation)?";
const LATER_SENTENCE = new RegExp(`^(?:${LATER_WHEN}, (.+?)|The (?:banished|removed) (?:monster|card) returns to (?:the opponent's|its owner's|your opponent's) side of the field(?:, in the same battle position)?, ${LATER_WHEN.replace(/\((your|your opponent's)\)/, '(your|your opponent\'s)')})\.?$`, 'i');
const LATER_DOES = [
  [/^destroy this card and add the (?:removed|banished) card to your hand$/i, [{ kind: 'destroy', self: true }, { kind: 'toHand' }]],
  [/^return (?:that|the (?:removed|banished)) card to (?:their|its owner's|your|your opponent's) hand$/i, [{ kind: 'toHand' }]],
  [/^add (?:that|the (?:removed|banished)) card to your hand$/i, [{ kind: 'toHand' }]],
  [/^destroy (?:that monster|that target|that card|it)$/i, [{ kind: 'destroy' }]],
  [/^destroy this card$/i, [{ kind: 'destroy', self: true }]],
];
function laterSteps(z) {
  const whose = z[1] || z[4], nth = z[2] || z[5];
  if (!whose) return null;
  const base = { do: 'later', at: 'standby', whose: /opponent/i.test(whose) ? 'theirs' : 'mine', nth: { next: 1, first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 }[nth.toLowerCase()] || 1 };
  if (!z[3]) return [{ ...base, kind: 'toField' }];
  const known = LATER_DOES.find(([re]) => re.test(z[3].trim()));
  return known ? known[1].map((k) => ({ ...base, ...k })) : null;
}
// The faces a die result names: "1-5", "1 or 2", "3, 4 or 5", "1, 3, or 6", "6".
const facesOf = (t) => { const r = String(t).match(/^(\d)-(\d)$/); if (r) return Array.from({ length: Number(r[2]) - Number(r[1]) + 1 }, (_, i) => Number(r[1]) + i); const all = String(t).match(/\d/g); return all ? all.map(Number) : []; };
const FACES = '(\\d-\\d|\\d(?:,? (?:or )?\\d)*(?:,? or \\d)?)';
function rollResults(text) {
  return text
    // "Roll a six-sided die. If the result is 1-5, A. If it is 6, B."
    .replace(new RegExp(`\\b(roll|Roll) a six-sided die\\.((?:\\s*If (?:the result is|it is|you roll(?: a)?) ${FACES}, [^.]+\\.)+)`, 'g'), (all, verb, parts) =>
      `${verb} ⟦die⟧; ${[...parts.matchAll(new RegExp(`If (?:the result is|it is|you roll(?: a)?) ${FACES}, ([^.]+)\\.`, 'g'))].map((p) => `⟦on ${facesOf(p[1]).join(',')}⟧; ${p[2]}`).join('; ')}.`)
    // Dark Master - Zorc: "roll a six-sided die, then A if you roll 1 or 2, B if you roll 3, 4 or 5, or C if you roll 6."
    .replace(new RegExp(`\\broll a six-sided die, then ((?:(?:or )?[^.,]+? if you roll ${FACES},? )*(?:or )?[^.,]+? if you roll ${FACES})\\.`, 'gi'), (all, parts) =>
      `roll ⟦die⟧; ${[...parts.matchAll(new RegExp(`(?:^|,? )(?:or )?([^.,]+?) if you roll ${FACES}`, 'g'))].map((p) => `⟦on ${facesOf(p[2]).join(',')}⟧; ${p[1].replace(/^or /, '')}`).join('; ')}.`)
    // Number 85: Crazy Box: "roll a six-sided die and apply the result. 1: A. 2: B. ... 6: F."
    .replace(/\broll a six-sided die and apply the result\.((?:\s*\d: [^.]+\.)+)/gi, (all, parts) =>
      `roll ⟦die⟧; ${[...parts.matchAll(/(\d): ([^.]+)\./g)].map((p) => `⟦on ${p[1]}⟧; ${p[2]}`).join('; ')}.`);
}
// "the same number of", "up to the number of cards destroyed by this effect", "equal to the number of
// monsters removed from play for this effect": written as this count, which withCount replaces with
// what the step before moved. (No card prints it.)
export const MOVED_N = 9;
// A "that many" step (after withCount) whose count came out as 0.
export const movedNone = (step) => !!step && ((step.pick && step.pick.sameAsMoved && !step.pick.n) || (step.movedCount && !step.n));
const MOVED_THINGS = "(?:cards?|monsters?|Monster Cards?|Spell\\/Trap Cards?)(?: you)? (?:destroyed|banished|removed from play|sent to the (?:GY|Graveyard)|returned(?: to the hand)?|discarded(?: to the (?:GY|Graveyard))?|Tributed|shuffled into the Deck)(?: (?:by|for) this effect| this way)?";
// An End Phase part left as the effect's note ("Special Summon that target, but its effects are
// negated, also destroy it during the End Phase": Iron Call) goes onto the effect's Summon.
function endDelayFromNote(e) {
  const z = e && typeof e.note === 'string' && e.note.trim().match(END_DELAY);
  const summon = z && [...e.steps].reverse().find((st) => st.to === 'field' || st.do === 'fusion');
  if (!summon || summon.endPhase) return e;
  const kind = { destroy: 'destroy', banish: 'banish', shuffle: 'deck', return: 'hand', send: 'send' }[z[1].toLowerCase()];
  return { ...e, note: null, steps: e.steps.map((st) => (st === summon ? { ...st, endPhase: kind, ...(z[2] ? { endPhaseTurn: 'yourNext' } : {}) } : st)) };
}
const usesDeclared = (st) => !!(st && st.do === 'excavateTop' && st.filter && st.filter.kind === DECLARED) || !!(st && (st.saidRoll != null || st.setSaid || st.timesSaid)) || !!(st && st.ifLastIs && Object.values(st.ifLastIs).includes(DECLARED)) || !!(st && st.set && Object.values(st.set).includes('declared')) || !!(st && (st.do === 'keepDeclared' || st.do === 'theirStep')) || !!(st && st.pick && st.pick.filter && (st.pick.filter.race === DECLARED || st.pick.filter.attribute === DECLARED || st.pick.filter.notAttribute === DECLARED));
const lonelyDeclare = (e) => e.steps.some((st) => st.do === 'declare') && !e.steps.some((st) => st.set && st.set.kindNow) && !e.steps.some(usesDeclared);
// A limit written by the card's name that no effect has yet, whoever made the effects (the reader, a
// card handler): "You can only use the effect of "X" once per turn", "You can only activate 1 "X" per
// turn", "You can only use this effect of "X" once per turn" (the effect written just before it).
const NAMED_LIMITS = [
  [/You can only activate 1 "[^"]+" per (turn|Duel)\b/i, (m) => ({ per: m[1], shared: 'activate' })],
  [/You can only activate "[^"]+" once per (turn|Duel)\b/i, (m) => ({ per: m[1], shared: 'activate' })],
  [/You can only use the effect of "[^"]+" once per (turn|Duel)\b/i, (m) => ({ per: m[1], shared: 'effect' })],
  [/The effect of "[^"]+" can only be used once per (turn|Duel)\b/i, (m) => ({ per: m[1], shared: 'effect' })],
  [/You can only use this effect of "[^"]+" once per (turn|Duel)\b/i, (m) => ({ per: m[1], last: true })],
  [/You can use this effect of "[^"]+" up to twice per (turn)\b/i, (m) => ({ per: m[1], last: true, times: 2 })],
];
// Small words the steps need, from the effect's own text:
// - "send 1 monster from your hand to the GY" (One for One) isn't a discard: step.sends, so "if this
//   card is discarded" effects don't start (card.sentBy.sent).
// - "Special Summon it, but it cannot attack." (Silent Doom), with no time limit: step.neverAttacks.
// "Target 3 monsters in your Graveyard": with fewer than that the effect can't be activated.
// Returns how many it needs, or 1.
export function targetsNeeded(effect, step) {
  const p = (step && step.pick) || {}, n = Number(p.n) || 1;
  if (n < 2 || p.upTo || p.all) return 1;
  const said = String((effect && effect.text) || '').match(/\btarget (?:exactly )?(\d+)\b/i);
  return said && Number(said[1]) === n ? n : 1;
}
function withWords(read, card) {
  const change = (e, s) => {
    const text = String(e.text || '');
    // "remove 1 Spell Counter ..., and if you do, return that target" (Disenchanter): not a cost.
    if (s.do === 'uncounter' && s.cost && /: [^:]*\bremove [^;:]*counters?[^;:]*, and if you do/i.test(text)) return { ...s, cost: false };
    if (s.do === 'move' && s.to === 'graveyard' && s.pick && s.pick.side === 'mine' && (s.pick.from || []).includes('hand') && !s.discard && !s.sends && !s.pick.random && !s.tribute && !s.destroy && /\bsen[dt](?:ing)?\b/i.test(text) && !/discard/i.test(text)) return { ...s, sends: true };
    if (s.do === 'stats' && s.set && s.set.atk === 'halfOriginal' && !s.original && /\boriginal ATK becomes? halved\b/i.test((card && card.desc) || '')) return { ...s, original: true };
    // The Fortune Ladies: "Increase this card's Level by 1 (max. 12)".
    if (s.do === 'level' && s.by > 0 && !s.levelCap && s.pick && s.pick.self && /\(max\.? 12\)/i.test((card && card.desc) || '')) return { ...s, levelCap: 12 };
    // The ATK it gives up isn't its own; the monster that was just turned to Attack Position; this card stays; the Summon does no damage.
    if (card && card.name === 'Elemental HERO Terra Firma' && s.tribute && s.pick && !s.pick.notSelf) return { ...s, pick: { ...s.pick, notSelf: true } };
    if (card && card.name === 'Photon Papilloperative' && s.do === 'stats' && !s.sameTarget) { const { defensePosition, ...filter } = s.pick.filter; return { ...s, sameTarget: true, pick: { ...s.pick, filter } }; }
    if (s.do === 'stats' && s.atk > 0 && !s.set && ['Satellite Cannon', 'Ape Fighter'].includes(card && card.name)) return { ...s, ownGain: true };
    // Tin Archduke, Ally of Justice Searcher: "(Flip monsters' effects are not activated.)"
    if (s.do === 'position' && ['Tin Archduke', 'Ally of Justice Searcher'].includes(card && card.name)) return { ...s, noFlip: true };
    // "destroy as many monsters as possible, but not more than the number of heads": all of them.
    if (card && card.name === 'Gatling Dragon' && s.destroy && s.pick && s.pick.upTo) return { ...s, pick: { ...s.pick, upTo: false } };
    if (card && card.name === 'Giant Trunade' && s.pick && !s.pick.notSelf) return { ...s, pick: { ...s.pick, notSelf: true } };
    if (card && card.name === 'Ring of Destruction' && s.do === 'move' && s.pick && !s.pick.atkToTheirLp) return { ...s, pick: { ...s.pick, atkToTheirLp: true } };
    // 'Tribute 1 "Cyber Dragon"' (no "monster" after it): that card, not "Cyber Dragon Zwei".
    if (s.do === 'move' && s.pick && s.pick.filter && s.pick.filter.named && !s.pick.filter.exactName && new RegExp(`\\bTribute \\d+ (?:face-up )?"${s.pick.filter.named.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"(?=[.;,:]| you control[.;,:])`, 'i').test(text) && (s.pick.from || []).includes('monsters')) return { ...s, pick: { ...s.pick, filter: { ...s.pick.filter, exactName: true } } };
    if (s.noAttackThisTurn && /,? but (?:it|that monster|they) cannot (?:declare an )?attack\.?$/i.test(text)) { const { noAttackThisTurn, ...rest } = s; return { ...rest, neverAttacks: true }; }
    return s;
  };
  // - "When this face-up card on the field is sent to the GY" (Poison Draw Frog): not while it was Set (effect.leftUp).
  const left = (e) => (e.trigger === 'graveyard' && e.fromField && !e.wasUp && !e.leftUp && /^(?:When|If) this face-up card\b/i.test(e.text || '') ? { ...e, leftUp: true } : e);
  // - "destroyed by the effect of a "Scrap" card": not by Dark Hole (effect.causeNamed); "after being flipped face-up" (Puny Penguin).
  const how = (e) => {
    if (e.trigger !== 'graveyard' || !e.fromField) return e;
    const by = String(e.text || '').match(/destroyed by the effect of an? "([^"]+)" card\b/i);
    if (by && !e.causeNamed) return { ...e, causeNamed: by[1] };
    return /after being flipped face-up/i.test(e.text || '') && !e.wasFlipped ? { ...e, wasFlipped: true } : e;
  };
  const only = (e, zone) => (e.from || []).length === 1 && e.from[0] === zone;
  // - "If this card is added from your Deck to your hand" (Watapon, Ancient Gear Box): it's used in the hand.
  const added = (e) => (only(e, 'monsters') && /^(?:when|if) this card is added from (?:the|your) Deck\b.* to your hand\b/i.test(e.whenText || '') ? { ...e, from: ['hand'] } : e);
  // - "You can Special Summon this card (from your hand or Deck) by ..." (the Familiar-Possessed).
  const fromDeck = /You can Special Summon this card \(from your hand or Deck\)/i.test((card && card.desc) || '');
  const both = (e) => { const last = (e.steps || [])[e.steps.length - 1]; return fromDeck && only(e, 'hand') && last && last.to === 'field' && last.pick && last.pick.self ? { ...e, from: ['hand', 'deck'] } : e; };
  const up = (e) => costWords(card, both(added(how(left(e)))));
  let changed = false;
  const effects = read.effects.map((one) => { const e = up(one); if (e !== one) changed = true; const steps = (e.steps || []).map((s) => change(e, s)); if (steps.every((s, i) => s === e.steps[i])) return e; changed = true; return { ...e, steps }; });
  return changed ? { ...read, effects, steps: effects.flatMap((e) => e.steps) } : read;
}
// Limits that got mixed up between a card's effects:
// - "You can only activate 1 "X" per turn" is for activating the card, not for what it does once it has been
//   destroyed or sent away (Artifact Sanctum, Special Schedule).
// - "Once per turn" (this copy) and "only use this effect of "X" once per turn" (by name) are never the same
//   limit, whatever number each was given (Raiden, Ghostrick Skeleton).
const OWN_LIMIT = 50;
function separateLimits(read) {
  const { effects } = read;
  if (effects.length < 2) return read;
  const named = new Set(effects.filter((e) => e.limit && e.limit.hard && !e.limit.shared).map((e) => e.limit.index));
  let changed = false;
  const out = effects.map((e) => {
    if (!e.limit) return e;
    if (e.limit.shared === 'activate' && /^if this (?:Set )?card\b/i.test(e.whenText || '')) { changed = true; const { limit: _, ...rest } = e; return rest; }
    if (!e.limit.hard && !e.limit.shared && named.has(e.limit.index)) { changed = true; return { ...e, limit: { ...e.limit, index: OWN_LIMIT + (Number(e.limit.index) || 0) } }; }
    return e;
  });
  return changed ? { ...read, effects: out } : read;
}
function withNamedLimit(card, read) {
  const { effects } = read, desc = String((card && card.desc) || '');
  // (card.handled: part of a card handler being read; the whole card comes back through here.)
  if (!effects.length || card.handled || effects.some((e) => e.limit)) return read;
  for (const [pattern, limitOf] of NAMED_LIMITS) {
    const m = desc.match(pattern);
    if (!m) continue;
    const { last, shared, ...rest } = limitOf(m), only = effects.length === 1;
    const written = (e) => { const words = String(e.text || '').replace(/\s+/g, ' ').trim(); for (const part of [words.slice(-30), words.slice(0, 30)]) { const at = part.length > 9 ? desc.replace(/\s+/g, ' ').lastIndexOf(part, desc.replace(/\s+/g, ' ').indexOf(m[0])) : -1; if (at >= 0) return at; } return -1; };
    const before = last ? effects.reduce((best, e, i) => (written(e) >= written(effects[best]) ? i : best), 0) : -1;
    return { ...read, effects: effects.map((e, i) => (last && i !== before ? e : { ...e, limit: { hard: true, ...rest, per: rest.per.toLowerCase(), ...(shared && (shared === 'activate' || !only) ? { shared } : {}), index: i } })) };
  }
  return read;
}
export function parseActions(card) {
  const read = separateLimits(withNamedLimit(card, withWords(withConditions(card, withPrompts(card, parseActionsRead(card))), card)));
  const r = read.effects.some((e) => e.note && END_DELAY.test(String(e.note).trim())) ? { ...read, effects: read.effects.map(endDelayFromNote) } : read;
  if (r !== read) {
    const moved = new Set(read.effects.filter((e, i) => e.note && r.effects[i].note === null).map((e) => String(e.note).trim().replace(/\.$/, '')));
    r.steps = r.effects.flatMap((e) => e.steps);
    r.left = (r.left || []).filter((t) => !moved.has(String(t).trim().replace(/\.$/, '')));
  }
  if (!r.effects.some(lonelyDeclare)) return r;
  const effects = r.effects.filter((e) => !lonelyDeclare(e));
  return { ...r, effects, steps: effects.flatMap((e) => e.steps), left: [...r.left, ...r.effects.filter(lonelyDeclare).map((e) => e.text || 'Declare ...')] };
}
function parseActionsRead(card) {
  const empty = { effects: [], steps: [], left: [] };
  if (!card || !card.desc || /Normal Monster/.test(card.type || '') || geminiAsleep(card)) return empty;
  const key = `${card.handled ? 'own|' : ''}${card.id}|${card.name}|${card.desc.length}`;
  if (cache.has(key)) return cache.get(key);
  // A per-card handler (shared/card-handlers): its text, read as the card's, and its own effects.
  const handler = handlerOf(card);
  if (handler) {
    const read = handler.text ? parseActions({ ...card, handled: true, id: `handler:${card.id}`, desc: handler.text }) : { effects: [], left: [] };
    const own = handler.keepText ? parseActions({ ...card, handled: true }) : { effects: [], left: [] };
    const covers = handler.covers || [];
    // replaces: the effects read from the covered sentences give way to the handler's.
    const kept = handler.replaces ? own.effects.filter((e) => !covers.some((re) => re.test(String(e.text || '')) || (e.note && re.test(String(e.note))))) : own.effects;
    const effects = [...kept, ...read.effects, ...(handler.effects || [])];
    const left = [...own.left.filter((t) => !covers.some((re) => re.test(t))), ...read.left];
    const result = { effects, steps: effects.flatMap((e) => e.steps), left, handler: true };
    cache.set(key, result);
    return result;
  }
  if (isSpecialFlip(card) || isSpecialCard(card) || isHandTrap(card) || isCreatureSwap(card)) {
    const effects = [isCreatureSwap(card) ? creatureSwapEffect(card) : isHandTrap(card) ? handTrapEffect(card) : isSpecialCard(card) ? specialCardEffect(card) : specialFlipEffect(card)];
    const result = { effects, steps: effects.flatMap((e) => e.steps), left: [] };
    cache.set(key, result);
    return result;
  }
  // Leave out notes in brackets, material lines and the "You can only use this effect once per turn" rules.
  // "(from your hand)" says where an effect is used from: kept as a marker, the rest of the notes in
  // brackets go.
  // A Token's stats ('"Sheep Tokens" (Beast/EARTH/Level 1/ATK 0/DEF 0)') are kept as a marker,
  // ⟪race|attribute|level|atk|def⟫, before the notes in brackets go.
  let text = card.desc.replace(/("[^"]+ Tokens?")\s*\(([^)]+)\)/g, (all, name, stats) => {
    // Cobra Jar: "(Reptile-Type/EARTH/3 Stars/ATK 1200/DEF 1200)".
    const m = stats.match(/^\s*([A-Za-z -]+?)(?:-Type)?\s*\/\s*(DARK|LIGHT|EARTH|WATER|FIRE|WIND|DIVINE)\s*\/\s*(?:(?:Level|LEVEL) (\d+)|(\d+) Stars?)\s*\/\s*ATK (\d+)\s*\/\s*DEF (\d+)\s*$/);
    return m ? `${name} ⟪${m[1]}|${m[2]}|${m[3] || m[4]}|${m[5]}|${m[6]}⟫` : all;
  });
  text = modernWords(text, card);
  // Wonder Wand: "If you control the equipped monster and this card: You can send both to the GY;
  // draw 2 cards." Both are sent as the cost.
  text = text.replace(/\bIf you control the equipped monster and this card: You can send both to the (GY|Graveyard);/g, 'You can send the equipped monster to the $1; send this card to the $1;');
  // Older wording, "Select 1 monster on the field and return it to its owner's hand" (Hane-Hane),
  // reads as the current "Target 1 monster on the field; return that target to its owner's hand".
  text = text.replace(/\b([Ss])elect (\d|one|two|up to \d) ((?:(?!\band\b)[^.;:"]|"[^"]*")+?),? and (destroy|return|banish|send|add|change) (it|them)\b/g,
    (all, s, n, what, verb, it) => `${s === 'S' ? 'T' : 't'}arget ${n} ${what.replace(/ on (your opponent's|their) side of the field\b/i, ' your opponent controls').replace(/ on your side of the field\b/i, ' you control')}; ${verb} ${it === 'them' ? 'those targets' : 'that target'}`);
  // Wind-Up Soldier: "increase this card's Level by 1 and ATK by 400, until the End Phase" reads as
  // the Level change, also the ATK gain (both until the End Phase, or both lasting).
  // Gallis the Star Beast, Infernity Archfiend: "You can reveal this card (in your hand); ...": it is
  // shown as it's activated from the hand, so the cost changes nothing here.
  text = text.replace(/\b(You can |you can )?reveal this card(?: in your hand)?; ([A-Za-z])/g, (all, can, ch) => `${can || ''}${ch}`);
  // Different Dimension Capsule (older wording): "Select 1 card from your Deck and remove it from play face-down."
  text = text.replace(/\bSelect (\d) card from your Deck and (?:remove it from play|banish it) face-down\./g, 'Banish $1 card from your Deck face-down.');
  // Detonate, Aslla piscu: "Destroy as many X you control as possible" is all of them. Detonate's
  // ""Kuriboh" and "Kuriboh Tokens"" are the monsters named "Kuriboh".
  text = text.replace(/\b(Destroy|Banish|Return) as many ("[^"]+") and "[^"]+ Tokens?" (you control|your opponent controls) as possible/g, '$1 all $2 monsters $3')
    .replace(/\b(Destroy|Banish|Return) as many ([^.,;]+?) (you control|your opponent controls|on the field) as possible/g, '$1 all $2 $3');
  // Counts from the step before (MOVED_N): "destroy cards your opponent controls, up to the number of
  // cards destroyed by this effect" (Detonate), "target the same number of cards" (Brionac), "send the
  // same number of cards from the top of their Deck" (Delg), "Destroy a number of Spell/Trap Cards on
  // the field equal to the number of monsters removed from play for this effect".
  text = text
    .replace(new RegExp(`\\b(destroy|banish|return|send|Special Summon|add|target) ((?:any number of )?[^.,;]+?),? up to the number of ${MOVED_THINGS}`, 'gi'), (all, verb, what) => `${verb} up to ${MOVED_N} ${what.replace(/^any number of /i, '')}`)
    .replace(new RegExp(`\\b(destroy|banish|return|send|target) a number of ([^.,;]+?) equal to the number of ${MOVED_THINGS}`, 'gi'), (all, verb, what) => `${verb} ${MOVED_N} ${what}`)
    .replace(/\b(target|send|draw|banish|destroy|return|discard) the same number of (cards?|monsters?)\b(?! (?:you|they) (?:drew|shuffled))/gi, (all, verb, what) => `${verb} ${MOVED_N} ${what}`)
    .replace(/\bthen draws? the same number of cards(?: (?:they|you) shuffled into the Deck)?/gi, `then draw ${MOVED_N} cards`)
    .replace(/\bthen draw (?:cards )?equal to the number of cards (?:you )?shuffled(?: into the Deck)?\b/gi, `then draw ${MOVED_N} cards`);
  // Rescue Rabbit: "You can banish this face-up card you control;" is the usual self-banish cost.
  text = text.replace(/\b(You can )?banish this face-up card (?:you control|on the field)(?=;)/g, '$1banish this card');
  text = text.replace(/\b(increase|raise) (its|this card's|that target's) Level by (\d+) and (?:its )?ATK by (\d+)(,? until the End Phase)?/gi,
    (all, verb, whose, lv, atk, until) => `${verb} ${whose} Level by ${lv}${until ? ' until the End Phase' : ''}, also ${/^this/i.test(whose) ? 'this card' : 'it'} gains ${atk} ATK${until ? ' until the End Phase' : ''}`);
  // Doctor Cranium, Pandaborg: "you can pay 800 Life Points to add 1 Psychic-Type monster ..." reads
  // as the payment, then the rest ("pay 800 LP; add ...").
  text = text.replace(/\b(you can )?pay (\d+) (?:Life Points|LP) to (add|Special Summon|destroy|draw|banish|return|target|send) /gi, (all, can, n, verb) => `${can || ''}pay ${n} LP; ${verb} `);
  // "monster you currently control" (Magical Android): counted when the effect resolves, as always.
  text = text.replace(/\b(you|your opponent) currently (control|controls)\b/gi, '$1 $2');
  // "Look at your opponent's hand" and choose from it (the duel screen shows their hand to pick
  // from): Confiscation, Trap Dustshoot, Thestalos, Spiritual Water Art - Aoi, Machina Fortress.
  // Confiscation: "Pay 1000 LP. Look at ..." on a Spell or Trap: the payment is the cost of what follows.
  if (/Spell|Trap/.test(card.type || '')) text = text.replace(/^Pay (\d+) (LP|Life Points)\.\s+Look at/, (all, n, w) => `Pay ${n} ${w}; look at`);
  // Fiendish Chain: "negate the effects of that face-up monster while it is on the field, also that
  // face-up monster cannot attack" (both last while the monster is on the field).
  text = text.replace(/\bnegate the effects of that face-up monster while it is on the field, also that face-up monster cannot attack\b/gi, 'negate the effects of that face-up monster, also that face-up monster cannot attack');
  // Swords of Concealing Light: "When this card resolves, change ..." is what activating it does;
  // Burning Land: "When this card is activated: If there are any Field Spell Cards on the field,
  // destroy them."; Ojamagic: "Add 1 each of "A", "B" and "C" from your Deck to your hand".
  text = text
    .replace(/(^|\.\s+)When this card resolves, ([a-z])/g, (all, lead, c) => `${lead}${c.toUpperCase()}`)
    .replace(/\bWhen this card is activated: If there are any Field Spell Cards on the field, destroy them\./g, 'Destroy all Field Spells on the field.')
    .replace(/\bAdd 1 each of ("[^"]+"), ("[^"]+") and ("[^"]+") from your Deck to your hand\b/g, 'Add 1 $1 from your Deck to your hand, also add 1 $2 from your Deck to your hand, also add 1 $3 from your Deck to your hand');
  // Field-Commander Rahz: 'Choose 1 Level 4 or lower Warrior-Type monster from your Deck, except
  // "Field-Commander Rahz", and place it on top of your Deck'.
  text = text.replace(/\b(C|c)hoose (1 [^.;]+?) from your Deck(,? except "[^"]+")?,? and place it on top of your Deck\b/g, (all, c, which, ex) => `${c === 'C' ? 'P' : 'p'}lace ${which} from your Deck on top of your Deck${ex ? ex.replace(/^,?/, ',') : ''}`);
  // Rainbow Dragon: "This card cannot activate the following effects the turn it is Special
  // Summoned." (its effects: effect.ownNeeds.notSpecialTurn, set after the sentences are read).
  const notSpecialTurn = /This card cannot activate the following effects the turn it is Special Summoned\.\s*/i.test(text);
  if (notSpecialTurn) text = text.replace(/This card cannot activate the following effects the turn it is Special Summoned\.\s*(?:\(Quick Effect\):\s*)?/i, '');
  // Yubel: "When this card is destroyed, except by its own effect: Its owner can Special Summon 1
  // "Yubel - Terror Incarnate" from their hand, Deck, or Graveyard." (its owner is you, here).
  text = text.replace(/\bIts owner can (Special Summon 1 "[^"]+") from their hand, Deck, or (?:Graveyard|GY)\b/g, 'You can $1 from your hand, Deck, or Graveyard')
    .replace(/\bWhen this card is destroyed, except by its own effect:/g, 'When this card is destroyed:');
  const keepCase = (all, out) => (all[0] === 'L' ? out[0].toUpperCase() + out.slice(1) : out);
  text = text
    .replace(/\blook at your opponent's hand,? select 1 card in it,? and discard that card\b/gi, (all) => keepCase(all, "discard 1 card from your opponent's hand"))
    .replace(/\blook at your opponent's hand,? select 1 Monster Card in it,? and return that card to its owner's Deck\b/gi, (all) => keepCase(all, "shuffle 1 monster from your opponent's hand into the Deck"))
    .replace(/\blook at your opponent's hand,? (?:and|then) (?:discard 1 card from their hand|send 1 card from their hand to the (?:GY|Graveyard))/gi, (all) => keepCase(all, "discard 1 card from your opponent's hand"));
  // The Dark World monsters' bonus "if this card was discarded ... by an opponent's card effect":
  // its own sentence, left to the player, so the rest is carried out.
  text = text
    .replace(/,? plus another card if this card was discarded from your hand to your (?:GY|Graveyard) by an opponent's card effect\./gi, ". If it was your opponent's card effect that discarded it, draw 1 more card.")
    .replace(/,? then,? if this card was discarded from your hand to your (?:GY|Graveyard) by an opponent's card effect, ([^.]+)\./gi, ". If it was your opponent's card effect that discarded it, $1.");
  // Coin tosses (the app tosses and logs it; heads is calling it right): Time Wizard "toss a coin
  // and call it. If you call it right, ..."; Barrel Dragon "toss a coin 3 times and destroy it if
  // at least 2 of the results are heads"; Twin-Barrel Dragon "toss a coin twice, and if the
  // result is 2 Heads, destroy it"; Snipe Hunter "roll a six-sided die, and destroy that target
  // unless you roll a 1 or 6". The "call it wrong" part is left to the player.
  // Sasuke Samurai #4: "If this card battles a monster, toss a coin and call heads or tails before
  // damage calculation. If you call it right, destroy the opponent's monster with this effect.".
  text = text.replace(/\bIf this card battles a monster, toss a coin and call heads or tails before damage calculation\. If you call it right, destroy the opponent's monster with this effect\./g,
    `Before damage calculation, if this card battles a monster: Toss ⟦coin:1:1⟧; destroy ${BATTLED}.`);
  text = text
    // Time Wizard: "If you call it wrong, destroy as many monsters you control as possible, and if
    // you do, take damage equal to half the total ATK those destroyed monsters had": a branch of
    // its own (⟦wrong⟧; the steps after it are marked coinWrong, the ones before coinRight).
    .replace(/\.\s*If you call it wrong, destroy as many monsters you control as possible, and if you do, take damage equal to half the total ATK (?:those|the) destroyed monsters had(?: while face-up on the field)?(?=\.)/gi,
      '; ⟦wrong⟧; destroy all monsters you control; take damage equal to half the total ATK of the destroyed monsters')
    // Cup of Ace: "Toss a coin: ● Heads: Draw 2 cards. ● Tails: Your opponent draws 2 cards." (one
    // sentence each): Heads is the coin's right branch, Tails its wrong one.
    .replace(/\btoss a coin(?: and (?:gain|apply) the appropriate effect)?\s*[:.]\s*●\s*Heads:\s*([^.●]+)\.\s*●\s*Tails:\s*([^.●]+)\.?(?=\s*(?:$|[A-Z]))/gi,
      (all, heads, tails) => `toss ⟦coin:1:1⟧; ${heads}; ⟦wrong⟧; ${tails}.`)
    .replace(/\b(t)oss a coin and call (?:it|heads or tails)\.\s*If you call it right,\s*/gi, (all, t) => `${t}oss ⟦coin:1:1⟧; `)
    .replace(/\btoss a coin (\d|twice|three times)(?: times)?,? and (destroy (?:it|that target|them))(?: if at least (\d) of the results are heads)/gi,
      (all, n, act, k) => `toss ⟦coin:${({ twice: 2, 'three times': 3 })[n] || n}:${k}⟧; ${act}`)
    .replace(/\btoss a coin (\d|twice|three times)(?: times)?,? and if the result is (\d) Heads,\s*/gi,
      (all, n, k) => `toss ⟦coin:${({ twice: 2, 'three times': 3 })[n] || n}:${k}⟧; `)
    .replace(/\broll a six-sided die,? and (destroy (?:it|that target)) unless you roll a (\d)(?: or (\d))?/gi,
      (all, act, a, b) => `toss ⟦die:${[a, b].filter(Boolean).join(',')}⟧; ${act}`);
  // Die results (Blind Destruction, Dark Master - Zorc, Number 85: Crazy Box): the roll, then each
  // result's part marked with its faces (⟦roll⟧ / ⟦on N,M⟧; the steps after a mark run only on those).
  text = text.replace(/\b(reduce|increase) the Level of this card by (\d+)/gi, "$1 this card's Level by $2");
  text = rollResults(text).replace(/\bLevel (\d+) and (higher|lower)\b/g, 'Level $1 or $2');
  // Gatling Dragon: "toss a coin 3 times and destroy as many monsters on the field as possible, but not
  // more than the number of heads": up to as many as the heads (the toss reports them, MOVED_N).
  text = text.replace(/\btoss a coin (\d|twice|three times)(?: times)? and destroy as many (monsters|cards) on the field as possible, but not more than the number of heads/gi,
    (all, n, what) => `toss ⟦coin:${({ twice: 2, 'three times': 3 })[n] || n}:0⟧; destroy up to ${MOVED_N} ${what} on the field`);
  // "(from your hand or Deck)": the duel screen Summons it from the hand.
  text = text.replace(/\(from your hand or Deck\)/gi, '(from your hand)');
  text = text.replace(/\(from your (hand|GY|Graveyard)(?: or (?:GY|Graveyard|hand))?\)/gi, (m) => ` ⟨${/hand/i.test(m) ? 'hand' : ''}${/GY|Graveyard/i.test(m) ? 'gy' : ''}⟩ `)
    .replace(/\([^)]*\)/g, ' ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  // The older wording of a trigger, with a comma ("When this card is flipped face-up, select 1 card
  // on the field", "When this card is sent to the Graveyard, increase your Life Points by 1000
  // points"): read as the colon wording ("When this card is flipped face-up: Select ...").
  // "all monsters your opponent currently controls", "you currently control": the same.
  text = text.replace(/\b(you|your opponent) currently (controls?)\b/g, '$1 $2').replace(/\bcurrently on the field\b/g, 'on the field');
  // Older counting wordings, read as the current ones (White Magician Pikeru, D.D. Dynamite,
  // Graverobber's Retribution, Arcane Barrier): "increase your Life Points by 400 points for each",
  // "inflict 100 points of damage to your opponent's Life Points for each", "of their removed from
  // play cards", "for each Spell Counter that was on this card".
  const capLike = (all, word) => (/^[A-Z]/.test(all) ? word[0].toUpperCase() + word.slice(1) : word);
  text = text.replace(/\bincrease your Life Points by (\d+)(?: points)? for each\b/gi, (all, n) => `${capLike(all, 'gain')} ${n} LP for each`)
    .replace(/\binflict (\d+) points of damage to your opponent's Life Points for each\b/gi, (all, n) => `${capLike(all, 'inflict')} ${n} damage to your opponent for each`)
    .replace(/\bfor each of (?:their|your opponent's) removed from play cards\b/gi, 'for each card your opponent has banished')
    .replace(/\bfor each of your opponent's monsters that (?:have been|are) removed from play\b/gi, 'for each monster your opponent has banished')
    .replace(/\bfor each ([^.;,]*?Counters?) that (?:was|were) on this card\b/gi, 'for each $1 on this card');
  // Declaring a card name (the step declareName): the whole of what it does, in one clause.
  text = text.replace(/\bdeclare 1 card name; (?:excavate|reveal) the top card of your Deck, and if it is the declared card, add it to your hand\. Otherwise, (send it to the (?:GY|Graveyard)|return it to the top of the Deck)\./gi,
    (all, other) => `declare 1 card name for the top of your Deck, or else ${/send/i.test(other) ? 'send it to the GY' : 'leave it on top'}.`)
    .replace(/\bDeclare 1 card name; if that card is in your opponent's hand, they must discard all copies of it, otherwise you discard 1 random card\./g, 'Declare 1 card name for your opponent\'s hand.');
  // Tribe-Infecting Virus: "Discard 1 card from your hand and declare 1 Type of monster. Destroy all
  // face-up monsters of the declared Type on the field." The discard is the cost.
  text = text.replace(/^Discard 1 card(?: from your hand)? and (declare 1 (?:Type of monster|Monster Type|Attribute))(?=\.)/i, 'Discard 1 card; $1')
    .replace(/\b(declare 1 (?:Type of monster|Monster Type|Attribute))\.\s+(Destroy|Banish) all face-up monsters (of|with) the declared/i,
      (all, decl, verb, of) => `${decl}, then ${verb.toLowerCase()} all face-up monsters ${of} the declared`);
  // Ghostrick Jiangshi: "add from your Deck to your hand, 1 "Ghostrick" monster whose Level ...".
  text = text.replace(/\badd from your (Deck|GY|Graveyard) to your hand, (\d+ [^.;]+?) whose Level\b/gi, 'add $2 from your $1 to your hand whose Level');
  text = text.replace(OLD_LEFT, (all, lead, when, verb) => `${lead}${when}: ${verb[0].toUpperCase()}${verb.slice(1)}`);
  text = text.replace(OLD_TRIGGER, (all, lead, when, can, first) => `${lead}${when}: ${can ? 'You can ' : ''}${can ? first : first.toUpperCase()}`);
  // Limiter Removal: "... until the end of this turn. During the End Phase of this turn, destroy those
  // monsters." Book of Eclipse: "... During the End Phase of this turn, change as many face-down
  // Defense Position monsters your opponent controls as possible to face-up Defense Position, then
  // your opponent draws cards equal to the number ...". The same effect's last step: done at the
  // End Phase (do: 'atEnd', duel.atEnd, server/src/rules.js).
  text = text
    .replace(/\.\s+During the End Phase of this turn, destroy (?:those|these|them|that|the) monsters?\./g, '; ⟦atend:destroyLast⟧.')
    .replace(/\.\s+During the End Phase of this turn, change as many face-down Defense Position monsters your opponent controls as possible to face-up Defense Position, then your opponent draws cards equal to the number of (?:monsters|cards) changed (?:to )?face-up (?:by this effect|this way)\./g, '; ⟦atend:eclipse⟧.');
  // A Summon procedure ("Must first be Special Summoned (from your hand) by banishing 1 LIGHT and 1
  // DARK monster from your GY", Chaos Sorcerer): read as the monster's own effect from the hand.
  // "Cannot be Normal Summoned/Set" stays for the Summon checks.
  // Older wording: "This card cannot be Special Summoned except by Tributing 1 "Ocean's Keeper""
  // (Thousand-Eyes Jellyfish, Malefic Cyber End Dragon, Megarock Dragon): the same procedure.
  text = text.replace(/\bThis card cannot be Special Summoned,? except by (?=banishing |removing from play |Tributing |sending |discarding )/g, 'This card must be Special Summoned by ');
  text = text.replace(/\b(?:This card )?(?:Must (?:first )?be|must (?:first )?be|can only be) Special Summoned(?: ⟨(hand|gy|handgy)⟩| from your (hand|GY|Graveyard))? by ((?:banishing|removing from play|Tributing|sending|discarding) [^.]+?)(?:,? and cannot be Special Summoned by other ways)?\./gi,
    // A cost with a condition in brackets ("(1 "Blackwing" Tuner and 1 non-Tuner)") was lost with
    // the brackets: left to the player.
    (all, mark, from, cost) => (/\bwhile you control\b|\bduring your \d|\bincluding\b/i.test(cost) || PROCEDURE_IN_BRACKETS.test(String(card.desc || '')) ? all
      : `You can Special Summon this card ⟨${mark || (from && !/hand/i.test(from) ? 'gy' : 'hand')}⟩ by ${cost}.`));
  // "If this card is discarded to the GY: Special Summon it." (the Fableds, Wulf, the Dark World
  // monsters, Sinister Serpent): "it" is this card, where it is now.
  text = text.replace(/((?:^|\. |\n)(?:During your Standby Phase, if this card is in your (?:GY|Graveyard)|(?:When|If) this card is (?:discarded|sent from (?:the|your) (?:hand|Deck)|in your (?:GY|Graveyard))[^:]*): (?:You can )?)(Special Summon|add) it\b/gi, (all, head, verb) => `${head}${verb} this card`);
  // Red-Eyes Zombie Dragon: "When this card destroys a Zombie monster by battle": the trigger is
  // for a monster of that Type (effect.battledRace, checked by findTriggers).
  const battledRace = (text.match(/\b(?:When|If) this card destroys an? ([A-Z][a-z]+(?:-[A-Z][a-z]+)?)(?:-Type)? monster by battle\b/) || [])[1] || null;
  if (battledRace) text = text.replace(/\b((?:When|If) this card destroys) an? [A-Z][a-z]+(?:-[A-Z][a-z]+)?(?:-Type)? monster by battle\b/, '$1 a monster by battle').replace(new RegExp(`\\bthat ${battledRace}(?:-Type)? monster\\b`, 'g'), 'that monster');
  // Battle effects: "the monster it battled" (BATTLED) in "When this card destroys a monster by
  // battle", "When this card inflicts battle damage" and "If this card is destroyed by battle".
  text = text.replace(/((?:^|\. |\n)(?:When|If) this card (?:destroys (?:an opponent's|a|your opponent's|1) monster by battle|inflicts (?:Battle Damage|battle damage) to (?:your opponent|your opponent's Life Points)|is destroyed by battle(?: and sent to the (?:GY|Graveyard))?)[^.:]*[:,][^.]*|(?:^|\. |\n)After damage calculation, (?:when|if) this card (?:battles (?:an opponent's|a|your opponent's) monster|is destroyed by battle[^:]*):[^.]*|(?:^|\. |\n)(?:When|If) this card is attacked[^.:]*, after damage calculation:[^.]*|(?:^|\. |\n)At the end of the Damage Step, if [^.:]*:[^.]*|(?:^|\. |\n)(?:When|If) this card declares an attack[^.:]*:[^.]*|(?:^|\. |\n)(?:When|If) this card is targeted for an attack[^.:]*:[^.]*)/gi,
    (sentence) => (/\btarget\b/i.test(sentence) ? sentence : sentence
      .replace(/\b(?:the monster that destroyed (?:this card|it)|the monster (?:it|this card) battled|the destroyed monster(?: in the (?:GY|Graveyard))?|the attacking monster|that opponent's monster|the opponent's monster|that (?:destroyed )?monster)\b/gi, BATTLED)
      // "the ATK of the destroyed monster" (Flame Wingman), "Inflict damage equal to that monster's ATK to your opponent" (Yubel).
      .replace(/\bthe (original )?(ATK|DEF) of ⟦battled⟧/g, "⟦battled⟧'s $1$2")
      .replace(/\bInflict damage equal to (⟦battled⟧'s (?:original )?(?:ATK|DEF)) to your opponent\b/gi, 'Inflict damage to your opponent equal to $1'))
      // Kycoo: "target up to 2 monsters in their Graveyard" (their: your opponent's).
      .replace(/\btheir (GY|Graveyard|hand|Deck)\b/g, "your opponent's $1"));
  text = battleEndHeads(text);
  // "A" Cell Breeding Device: "put 1 A-Counter on ..." is place; "During each of your Standby Phases, put".
  text = text.replace(/(A-Counters?(?:\(s\))?) ,/g, '$1,')
    // Detonator Circle "A": "Destroy 1 face-up monster with an A-Counter(s), and then inflict".
    .replace(/\b(Destroy 1 face-up monster with an A-Counter(?:\(s\))?), and then\b/g, '$1 on the field, then');
  text = text.replace(/\b([Pp])ut (\d+|an?) (A-Counters?) on\b/g, (all, p, n, k) => `${p === 'P' ? 'P' : 'p'}lace ${n} ${k} on`)
    .replace(/\b(During each of your Standby Phases), (place \d+ A-Counters?)/g, (all, head, body) => `${head}: P${body.slice(1)}`);
  // The newer battle-end forms (triggerOf 'battled' with attacker/defense/foeEffect): Zanji's "the
  // monster this card attacked", Rocket Warrior's "That attack target", Prickle Fairy's "that monster".
  text = text.replace(/((?:^|\. |\n)(?:(?:At the end of the Damage Step|After damage calculation), if this card (?:attacked|battled|battles)|(?:If|When) this card attacks (?:a|an|an opponent's) monster, (?:after damage calculation|at the end of the Damage Step)|If this (?:Defense Position )?card battled (?:a|an|an opponent's) monster, at the end of the Damage Step)[^.:]*:[^.]*)/g,
    (sentence) => (/\btarget\b(?! loses| gains)/i.test(sentence.replace(/\b(?:that|the) attack target\b/gi, '')) ? sentence : sentence
      .replace(/\b(?:the monster (?:it|this card) (?:battled|attacked)|that attack target|the attack target|that monster|that opponent's monster)\b/gi, BATTLED)));
  text = text.replace(/\bYou can pay LP so that you only have (\d+) left; this card gains ATK\/DEF equal to the amount of LP paid\./g, 'You can pay LP down to $1 and this card gains that much ATK and DEF.');
  text = damageCalcHeads(damageStepHeads(text));
  // Treeborn Frog: "...: You can Special Summon this card. You must control no Spell/Trap Cards to
  // activate and to resolve this effect.": part of the condition.
  text = text.replace(/(, if [^:]+): (You can [^.]+)\. You must control no Spell\/Trap Cards to activate and to resolve this effect\./g, '$1 and you control no Spell/Trap Cards: $2.');
  // Chaosrider Gustaph: "Once per turn, you can remove from play up to 2 Spell Cards from your
  // Graveyard. This card gains 300 ATK for each card removed, ...": one effect.
  text = text.replace(/\bOnce per turn, you can (?:remove from play|banish) (up to \d+ [^.]+? from your (?:GY|Graveyard))\. This card gains (\d+ ATK) for each card removed,/g, (all, what, gain) => `Once per turn: You can banish ${what.replace(/\bSpell Cards\b/, 'Spells')}; this card gains ${gain} for each card removed,`);
  // "remove from play" is the older word for banish: "You can remove from play 1 card from your
  // opponent's Graveyard" (Gladiator Beast Retiari); "your removed from play monsters".
  text = text.replace(/\bremove from play\b/g, 'banish').replace(/\bRemove from play\b/g, 'Banish')
    .replace(/\b(your|their|your opponent's) removed from play (cards?|monsters?)\b/g, '$1 banished $2')
    .replace(/\bShuffle all banished cards into the Deck(?:\(s\)|s)?\./g, "Shuffle all banished cards into their owners' Decks.");
  // The older cost form: "you can send 1 monster you control to the Graveyard to destroy 1 monster
  // your opponent controls" (Domino Effect), "you can remove from play 2 Beast-Type monsters in your
  // Graveyard to Special Summon this card" (Yellow Baboon): "send ... to the GY; destroy ...".
  text = text.replace(/(\b[Yy]ou can )send (\d+|an?|one|two) ([^.;:]+?) to the (?:GY|Graveyard) to (destroy|Special Summon|inflict|draw) /g, '$1send $2 $3 to the GY; $4 ')
    .replace(/(\b[Yy]ou can )(?:remove from play|banish) (\d+|an?|one|two) ([^.;:]+? in your (?:GY|Graveyard)) to (destroy|Special Summon|inflict|draw) /g, '$1banish $2 $3; $4 ');
  // Shrink: "its original ATK becomes halved" is "its ATK becomes half its original ATK";
  // Adhesion Trap Hole: "Halve that monster(s)'s original ATK" (it lasts).
  text = text.replace(/\b(its|that target's|that monster's|this card's) original (ATK|DEF) becomes halved\b/g, '$1 $2 becomes half its original $2')
    .replace(/\b([Hh])alve (that monster(?:\(s\))? ?'s|its|their|that target's) original (ATK|DEF)\b/g, (all, h, who, st) => `${h === 'H' ? 'Its' : 'its'} ${st} becomes half its original ${st}`)
    // Karate Man: "You can double the original ATK of this card once per turn."
    .replace(/^You can double the original ATK of this card once per turn\./m, 'Once per turn: You can double the original ATK of this card.');
  // Inferno Fire Blast: "Target 1 "Red-Eyes B. Dragon" in your Monster Zone" is one you control.
  text = text.replace(/\b([Tt]arget (?:1|a|an|one) (?:face-up )?(?:"[^"]+"|[A-Z][\w-]* monster|monster)) in your Monster Zone\b/g, '$1 you control');
  // Cloudian: "When you Normal Summon this card, place ...": the old "When this card is Normal Summoned, ..." form.
  text = text.replace(/(^|\. )When you (Normal|Special|Tribute|Flip) Summon this card, /g, '$1When this card is $2 Summoned, ');
  // Nobleman of Extermination: "Select, destroy, and remove from play 1 face-down Spell or Trap Card."
  text = text.replace(/^Select, destroy, and (?:remove from play|banish) 1 face-down Spell or Trap Card\./m, 'Target 1 face-down Spell/Trap Card on the field; destroy that target, and if you do, banish it.');
  // Newer printings say "detach 1 material from this card" for "detach 1 Xyz Material".
  text = text.replace(/\b([Dd]etach (?:1|one|2|two|3|three|all)) (materials?)( from this card)(?=;)/g, (x, d, mat, rest) => `${d} Xyz ${mat[0].toUpperCase()}${mat.slice(1)}${rest}`);
  // Another monster destroyed (OTHER_DESTROYED): "that monster", "the destroyed monster" is it.
  // Another monster Summoned (OTHER_SUMMONED): "that monster", "that Special Summoned monster", "it".
  text = text.split(/(?<=\.)\s+/).map((whole) => {
    // An Xyz Monster's materials line can come first, with no full stop after it.
    const at = Math.max(0, whole.search(/\b(?:Once per turn, )?(?:When|If|Each time) /));
    const lead = whole.slice(0, at), sentence = whole.slice(at);
    const head = sentence.replace(/^Once per turn,\s*/i, '');
    if (!OTHER_SUMMONED.test(head)) return whole;
    const [h, ...rest] = sentence.split(':');
    // Future Visions: "Target that monster; banish it." is that monster.
    const body = rest.join(':').replace(/^\s*Target that monster; (\w+) it\b/i, (x, verb) => ` ${verb[0].toUpperCase()}${verb.slice(1)} that monster`);
    if (/\btarget\b/i.test(body)) return whole;
    return `${lead}${h.replace(/\s+$/, '')}:${body.replace(/\b(?:that (?:Special |Normal )?Summoned monster(?:\(s\))?|that monster(?:\(s\))?|those monsters(?: with \d+ or (?:less|more) ATK)?)(?=\W|$)/gi, BATTLED)}`;
  }).join(' ');
  text = text.split(/(?<=\.)\s+/).map((sentence) => {
    const head = sentence.replace(/^Once per turn,\s*/i, '');
    if (!OTHER_DESTROYED.test(head.replace(/^((?:When|If|Each time) [^:,]*? destroyed[^:,]*?), (?:you can )?/i, '$1: ')) || /\btarget\b/i.test(sentence)) return sentence;
    return sentence.replace(/\b(?:that destroyed monster|the destroyed monster(?: in the (?:GY|Graveyard))?|that monster)\b/gi, BATTLED);
  }).join(' ');
  // Power Bond: "..., and it gains ATK equal to its original ATK. During the End Phase of the turn
  // this card is activated, you take damage equal to the amount of ATK gained ..." (step.powerBond).
  text = text.replace(/(using monsters from your hand or field as Fusion Material), and it gains ATK equal to its original ATK\. During the End Phase of the turn this card is activated, you take damage equal to the amount of ATK gained from this effect at the time of the Summon\./i, '$1 ⟦powerbond⟧.');
  // Metamorphosis: its Tribute and its Summon are one step (the Level comes from the Tribute).
  text = text.replace(/\bTribute 1 monster\. Special Summon 1 Fusion Monster from your Extra Deck with the same Level as the Tributed monster\./i, 'Special Summon 1 Fusion Monster from your Extra Deck with the same Level as the Tributed monster ⟦metamorphosis⟧.');
  if (isGemini(card)) {
    text = text.replace(/This card is treated as (?:a|an) Normal Monster while face-up on the field or in the (?:GY|Graveyard)\.\s*/i, '')
      .replace(/While this card is (?:a Normal Monster|face-up) on the field, you can Normal Summon it to have it (?:become|be treated as) an Effect Monster with (?:this|these|the following) effects?[.:]?\s*/i, '')
      // One effect after the reminder is written as a bullet: it's the card's text, not a choice.
      .replace(/^\s*●\s*(?=[^●]*$)/, '');
  }
  // The material line ("1 Tuner + 1+ non-Tuner monsters", "\"A\" + \"B\""): up to the monsters or
  // the closing quote, not into the first effect ("When this card is Synchro Summoned:").
  // Shien's Spy: "Select 1 face-up monster you control to activate this card. Give control of the selected monster ...".
  text = text.replace(/^Select (1 face-up monster you control) to activate this card\.\s+Give control of the selected monster/i, 'Target $1; give control of that target');
  if (/Fusion|Synchro|XYZ|Xyz/.test(card.type || '')) {
    // ("T.G." has periods of its own; "2 Level 8 Normal Monsters" a capital.)
    const plain = text.replace(/"[^"]*"/g, (q) => q.replace(/[.:;]/g, '_')), line = plain.match(/^[^.:;]*?(?:\+[^.:;]*?(?:[Mm]onsters?|")|[Mm]onsters?)\s+(?=[A-Z])/);
    if (line) text = text.slice(line[0].length);
  }
  // "Tribute 2 "Cyber Dragons". Special Summon 1 ..." (Photon Generator Unit): a Tribute written
  // as a sentence of its own is the cost of the next.
  // "Tribute 1 monster to activate this card. Destroy ..." (Tyrant's Temper, Elemental Burst): the
  // cost of the sentence after it.
  text = text.replace(/^((?:Tribute|Send|Discard|Banish|Remove from play|Reveal) [^.;:]*?) to activate this card\.\s+(?=[A-Z])/, '$1; ');
  text = text.replace(/^(Tribute (?:\d+|one|two)\b[^.;:]*)\.\s+(?=[A-Z])/, '$1; ');
  // "activate 1 of these effects. ● A. ● B.": each bullet is an effect of its own, after any cost
  // that comes before the choice ("discard 1 card, then activate 1 of these effects").
  // "You can remove Bushido Counters from your field to activate these effects. ● 2 Counters: ..."
  // (Gateway of the Six, The World Tree): each bullet's counters are its cost.
  const payWith = text.match(/(?:^|\.\s+)You can remove (?:any number of )?(?:[A-Z][\w'-]*(?:[ -][A-Z][\w'-]*)? )?Counters? from (this card|your (?:side of the )?field) to activate (?:these|1 of these|the following) effects\.?/i);
  if (payWith) {
    const from = /this card/i.test(payWith[1]) ? 'this card' : 'your field';
    text = text.replace(payWith[0], payWith[0].startsWith('.') ? '.' : '').replace(/●\s*(\d+) Counters?:\s*/g, (all, n) => `● Remove ${n} Counters from ${from}; `);
  }
  let bullets = [];
  const bulletAt = text.indexOf('●');
  if (bulletAt >= 0) {
    bullets = text.slice(bulletAt).split('●').map((x) => x.trim()).filter(Boolean);
    text = text.slice(0, bulletAt).trim();
  }
  // A Union's equip / unequip (shared/unions.js), and destruction substitutes, which the server
  // carries out (applyBattleSubstitutes): not read as effects here.
  const union = isUnion(card) ? unionEffects(card) : null;
  if (union) text = text.replace(UNION_SENTENCE, ' ').replace(/\s+/g, ' ').trim();
  text = text.replace(/,? also if the equipped monster would be destroyed by battle(?: or card effect)?, destroy this card instead\./i, '.');
  if (SUBSTITUTE_SENTENCES.some((re) => re.test(text))) text = withoutSubstitutes(text);
  // A period inside a card name ("Red-Eyes B. Chick") doesn't end the sentence.
  const sentences = text.replace(/"[^"]*"/g, (q) => q.replace(/\. /g, '\u2024 ')).split(/(?<=\.)\s+(?=[A-Z●"])/).map((s) => s.replace(/\u2024/g, '.').trim()).filter(Boolean)
    .filter((s) => !/^You can only (?:use (?!this effect of)|activate)|^Once per turn\.?$|^You can only control 1|^Cannot be Normal Summoned\/Set\.?$|^You can only Special Summon .* once per turn/i.test(s));
  const handNeeds = sentences.map(handNeedsOf).find(Boolean) || null;
  if (handNeeds) sentences.splice(0, sentences.length, ...sentences.filter((x) => !handNeedsOf(x)));
  const effects = union ? [...union.effects] : [];
  let left = [];
  // Counters placed by themselves are the server's (counters.js: applyCounterRule).
  const byServer = new Set(counterRules(card).length ? sentences.filter((x) => /^Each time\b.*\bplace\b.*\bcounters?\b/i.test(x)) : []);
  const CHOOSE = /^(?:you can )?(?:activate|apply|use|choose) (?:1|one|either|1 of the following|1 of these)(?: of (?:these|the following)(?: effects?)?| effect)?[.;:]?$/i;
  let chooser = null;
  const EACH_ONCE = /^Each effect can (?:only be used|be used only) once while this card is face-up on the field\.?$/i;
  const eachOnce = bullets.length && sentences.some((x) => EACH_ONCE.test(x));
  if (eachOnce) sentences.splice(0, sentences.length, ...sentences.filter((x) => !EACH_ONCE.test(x)));
  if (bullets.length && sentences.length && /\b(?:activate|apply|use|choose) (?:1|one|either)\b[^.]*effects?|\bof these effects\b/i.test(sentences[sentences.length - 1])) {
    chooser = sentences.pop();
  } else if (bullets.length && sentences.length && !bullets.some((b) => /^[^.]*:\s/.test(b)) && /\bapply (?:these|the following|both|all of these) effects?\b/i.test(sentences[sentences.length - 1])) {
    // "FLIP: Apply these effects. ● You can destroy 1 card on the field. ● Send the top 3 cards of
    // your Deck to the GY." (Ryko): every bullet, one after the other, as one effect.
    const lead = sentences.pop().replace(/\bapply (?:these|the following|both|all of these) effects?\b.*$/i, '').trim();
    // A "You can" bullet is optional: marked ⟦may⟧ for read() below.
    const parts = bullets.map((b) => b.replace(/\.$/, '').replace(/^you can (.)/i, (all, c) => `⟦may⟧ ${c.toUpperCase()}`));
    sentences.push(`${lead} ${parts.map((p, i) => (i && !p.startsWith('⟦') ? p.charAt(0).toLowerCase() + p.slice(1) : p)).join(', then ')}.`.trim());
    bullets = [];
  }
  const read = (sentence, extraCosts = []) => {
    let body = unmark(sentence).replace(/^Once per turn,\s*/i, '').replace(/^(?:[^:"]|"[^"]*")*?\s?:\s+(?=[A-Z⟦])/, '').replace(/\.$/, '')
      .replace(/^(?:If|When|While)\b[^,;:]*,\s+you can\s+/i, '');
    const but = body.search(/,\s+but\s+/i);
    let restriction = null;
    if (but > 0) { restriction = body.slice(but).replace(/^,\s+/, ''); body = body.slice(0, but); }
    let target = null;
    const got = [...extraCosts];
    const clauses = splitClauses(body).filter((x) => !CHOOSE.test(x));
    for (const [pieceIndex, lastPiece] of clauses.entries()) {
      const { piece, ifLastIs } = ifLastOf(lastPiece);
      if (ifLastIs === false) return null;
      const ifDone = piece.startsWith(IF_DONE.trim());
      const { raw, optional } = optionalPart(ifDone ? piece.slice(IF_DONE.trim().length).trim() : piece, pieceIndex);
      const t = targetOf(raw);
      if (t) { target = t; continue; }
      const { text, useTarget } = ofTwoTargets(raw, target);
      if (useTarget === false) return null;
      const made = clause(text, useTarget);
      if (!made) return null;
      let step = ifDone ? (Array.isArray(made) ? made.map((x, i) => (i === 0 ? { ...x, ifDone: true } : x)) : { ...made, ifDone: true }) : made;
      if (optional) step = markOptional(step);
      if (ifLastIs) step = Array.isArray(step) ? step.map((x, i) => (i === 0 ? { ...x, ifLastIs } : x)) : { ...step, ifLastIs };
      if (!addSteps(got, step, useTarget)) return null;
    }
    return { steps: got, note: restriction ? restriction.charAt(0).toUpperCase() + restriction.slice(1) : null };
  };
  if (chooser) {
    const costs = read(chooser);
    for (const bullet of bullets) {
      // A name's own full stop ("Red-Eyes B. Dragon") doesn't end the sentence.
      const [first, ...more] = bullet.replace(/"[^"]*"/g, (q) => q.replace(/\. /g, '\u2024 ')).split(/(?<=\.)\s+(?=[A-Z"])/).map((x) => x.replace(/\u2024/g, '.').trim()).filter(Boolean);
      const got = costs && read(first, costs.steps);
      if (got && got.steps.length > costs.steps.length) {
        // "This card cannot attack the turn this effect is activated" after the bullet's effect.
        const noAttack = more.findIndex((x) => SELF_NO_ATTACK.test(x));
        if (noAttack >= 0) { got.steps.push({ do: 'selfNoAttack' }); more.splice(noAttack, 1); }
        const note = [got.note, ...more].filter(Boolean).join(' ') || null;
        // Don Zaloog: "When this card inflicts battle damage to your opponent: You can activate 1 of these effects."
        // choice: the bullets of one "activate 1 of these effects" share it; only 1 of them is used.
        effects.push({ text: unmark(`${chooser} ● ${bullet}`), steps: got.steps, note, from: usedFrom(`${chooser} ${bullet}`, card), choice: unmark(chooser), ...triggerFields(triggerOf(chooser)), ...(eachOnce ? { whileUp: `each:${bullets.indexOf(bullet)}` } : {}) });
        // The lead sentence's "Once per turn" and timing are the bullets' (one use between them).
        const made = effects[effects.length - 1];
        const lead = chooser.replace(/[⟦⟨][^⟧⟩]*[⟧⟩]/g, '').trim();
        if (/^Once per turn\b/i.test(lead) && !made.limit) made.limit = { per: 'turn', shared: 'choice' };
        const timing = timingOf(lead);
        if (timing && !made.timing) made.timing = timing;
        const turnNeeds = turnNeedsOf(lead);
        if (turnNeeds && !made.turnNeeds) made.turnNeeds = turnNeeds;
        if (note) left.push(note);
      } else left.push(`● ${bullet}`);
    }
  } else sentences.push(...bullets);
  // "When this card leaves the field, destroy that monster." ties the card to the monster its
  // effect Special Summoned (Call of the Haunted); "If Summoned this way, banish it when it leaves
  // the field." marks that monster.
  const BOND = /^When this card (?:leaves the field|is destroyed), destroy (?:that monster|the equipped monster|that target|the target|it)\.?$/i;
  const BOND_BACK = /^When (?:that monster|the equipped monster|that target|the target) (?:is destroyed|leaves the field), destroy this card\.?$/i;
  const BANISH = /^(?:If Summoned this way, )?banish it when it leaves the field\.?$/i;
  // "Destroy it during the End Phase." / ", but banish it during the End Phase of this turn":
  // the summoned monster is marked (card.endPhaseGo) for the server's End Phase rule.
  const END_GO = END_DELAY;
  const END_PASSIVE = /,?\s+(?:also|and)\s+(?:it|they|that monster|those monsters) (?:is|are) (destroyed|banished|returned to the hand|shuffled into the Deck) during the End Phase(?: of this turn| this turn)?$/i;
  // The same as a sentence after the Summon: "Their effects are negated, and they are destroyed
  // during the End Phase." (Obedience Schooled, Onslaught of the Fire Kings)
  const END_SENTENCE = /^(?:(?:Its|Their|Those monsters') effects are negated,? (?:and|also) )?(?:it|they) (?:is|are) (destroyed|banished|returned to the hand|shuffled into the Deck) during the End Phase(?: of this turn| this turn)?\.?$/i;
  const passiveKind = (verb) => (/^destroyed/i.test(verb) ? 'destroy' : /^banished/i.test(verb) ? 'banish' : /hand/i.test(verb) ? 'hand' : 'deck');
  const endGoKind = (verb) => ({ destroy: 'destroy', banish: 'banish', shuffle: 'deck', return: 'hand', send: 'send' }[verb.toLowerCase()]);
  // Gold Sarcophagus: "During your second Standby Phase after this card's activation, add that card to the hand."
  const SECOND_STANDBY = /^During your second Standby Phase after this card's activation, add that card to (?:the|your) hand\.?$/i;
  // Drill Warrior: "During your next Standby Phase: Special Summon this card banished by this
  // effect, then ..."; Shooting Star Dragon: "During the next End Phase: Special Summon this card
  // banished by this effect." The banished card comes back then (card.comesBack, revivals.js).
  const COME_BACK = /^During (?:your|the) next (Standby|End) Phase: Special Summon this card banished by this effect(?:,? then (.+?))?\.?$/i;
  // "It cannot attack this turn." after a Special Summon: the summoned monster can't attack
  // (step.noAttackThisTurn; the duel screen marks it, see shared/restrictions.js).
  const NO_ATTACK = /^(?:It|That monster|They|Those monsters) cannot (?:declare an )?attack this turn\.?$/i;
  const NO_ATTACK_BUT = /^but (?:it|that monster|they|those monsters) cannot (?:declare an )?attack(?: this turn)?$/i;
  const lastSummon = () => { const e = effects[effects.length - 1]; return e && [...e.steps].reverse().find((st) => st.do === 'move' && st.to === 'field' && !st.pick.self); };
  // "You can only use this effect of "X" once per turn": the effect just before it.
  const HAVING = /^(?:This card )?(?:must|can only) (?:first )?be Special Summoned(?: from your hand)? by having (exactly )?(\d+)( or more)? (.+?)( with different names)? (in your (?:GY|Graveyard)|on your field and\/or (?:GY|Graveyard))(?:,? and cannot be Special Summoned by other ways)?\.?$/i;
  const THIS_LIMIT = /^You can only use this effect of "[^"]+" once per (turn|Duel)\.?$/i;
  // "Its ATK and DEF become 0." after a Special Summon (Hieratic Dragon King of Atum).
  const ZERO_AFTER = /^(?:Its|Their) (ATK and DEF|ATK\/DEF|ATK|DEF) (?:become|becomes) 0\.?$/i;
  let previous = null; // the effect the sentence before made, if it made one
  // Number C107, C104, Utopia Ray V: "If this card has "Number 107: ..." as an Xyz Material, it gains
  // this effect." The effects after it (its bullet) need that material (effect.materialNeeds).
  let materialFrom = -1, materialNeeds = null, anyMaterial = false;
  // Constellar Ptolemy M7: "If Summoned this way, the following effect cannot be activated this
  // turn." The next effect (turnNeeds.notOverlayTurn: card.overlaySummonedTurn, set when it's Xyz
  // Summoned on top of another Xyz Monster).
  let overlayAt = -1;
  let phaseNote = null;
  for (const original of sentences) {
    if (byServer.has(original)) continue;
    const gains = unmark(original).trim().match(/^(?:If|While) this card has (.+?) as (?:an? )?Xyz Material, it gains this effect\.?$/i);
    // Trap monsters (Metal Reflect Slime, Embodiment of Apophis): "Special Summon this card (in
    // Defense Position) as an Effect Monster (Aqua/WATER/Level 10/ATK 0/DEF 3000)." The stats come
    // from the card's own text (the reader drops what is in brackets).
    {
      const tm = unmark(original).trim().match(/^(?:During (either player's|your opponent's|your) Main Phase: )?Special Summon this card(?: in (Attack|Defense) Position)? as an? (Normal|Effect) Monster\s*\.?$/i);
      const stats = tm && /Trap/.test(card.type || '') ? trapMonsterStats(card.desc) : null;
      if (stats) {
        const effect = { text: unmark(original).trim(), steps: [{ do: 'trapMonster', normal: /normal/i.test(tm[3]), defense: /defense/i.test(tm[2] || ''), stats }], note: null, from: ['spelltraps'] };
        if (tm[1]) effect.timing = { turn: /opponent/i.test(tm[1]) ? 'opponent' : /^your$/i.test(tm[1]) ? 'mine' : null, phases: ['main1', 'main2'] };
        effects.push(effect);
        previous = effect;
        continue;
      }
    }
    // "During the End Phase, if this effect was activated this turn: Destroy this card." A phase
    // condition the duel can't check: the effect is still the player's to use, with the condition
    // as its note (and left over).
    {
      const pc = unmark(original).trim().match(/^(?:Once per turn, )?During (?:your opponent's|your|each of your opponent's|each of your|the|each|each player's|either player's) (?:End|Standby) Phases?, (if [^:]+):/i);
      phaseNote = pc && !phaseTrigger(colonTrigger(unmark(original).trim())) ? `Only ${pc[1]}` : null;
    }
    // "You can also Xyz Summon this card by using ..." is a Summon procedure (extra-summon.js xyzOnXyz).
    if (isXyzOnXyzSentence(unmark(original).trim())) continue;
    if (/^\(?Xyz Materials attached to that monster also become Xyz Materials on this card\.\)? If Summoned this way, the following effect cannot be activated this turn\.?$|^If Summoned this way, the following effect cannot be activated this turn\.?$/i.test(unmark(original).trim())) { overlayAt = effects.length; continue; }
    // Tiras, Keeper of Genesis: "This card's effects can only be applied/resolved while it has Xyz Material."
    if (/^This card's effects can only be applied\/resolved while it has (?:Xyz )?Materials?\.?$/i.test(unmark(original).trim())) { anyMaterial = true; continue; }
    if (gains) {
      const named = gains[1].match(/^"([^"]+)"$/);
      const which = named ? { filter: { names: [named[1]] } } : parseWhich(gains[1].replace(/^an? /i, '1 '));
      if (which && which.filter) { materialFrom = effects.length; materialNeeds = { filter: which.filter, text: gains[1].replace(/"/g, '') }; continue; }
    }
    // Only a trigger it understands: "while equipped" and the like stay the player's.
    const sentence = triggerOf(original) ? colonTrigger(original) : original;
    const plain = unmark(original).trim(); // as printed: triggerOf reads the comma form itself
    const madeBefore = previous;
    previous = null;
    let z;
    // "Must be Special Summoned (from your hand) by having exactly 3 DARK monsters in your GY"
    // (Dark Armed Dragon): its own Special Summon from the hand, with a condition (effect.needs,
    // checked by needsProblem) instead of a cost.
    // Elemental HERO Bubbleman: "If this is the only card in your hand, you can Special Summon it
    // (from your hand)." (needs.onlyInHand, checked by needsProblem).
    if (/^If this is the only card in your hand, you can Special Summon it(?: \(from your hand\))?\s*\.?$/i.test(plain)) {
      effects.push({ text: plain, from: ['hand'], note: null, needs: { onlyInHand: true, text: 'this to be the only card in your hand' },
        steps: [{ do: 'move', pick: selfPick('this card'), to: 'field', position: null }] });
      continue;
    }
    // Bubbleman: "You must control no other cards and have no cards in your hand to activate and to
    // resolve this effect." (effect.ownNeeds, checked by ownNeedsProblem).
    // Destiny HERO - Defender: "This card must be in face-up Defense Position to activate and to
    // resolve this effect." (effect.ownNeeds.faceUpDefense).
    // Shield Worm: "... Change this card to Defense Position. Then, send 1 card from the top of your
    // opponent's Deck to the Graveyard for each ..."; Numinous Healer: "... Also, gain 500 LP for
    // each ...": more steps of the effect before.
    if ((z = plain.match(/^(?:Then|Also), (.+?)\.?$/)) && madeBefore && madeBefore.steps && !/[:;]/.test(z[1])) {
      const step = clause(z[1], null);
      if (step && addSteps(madeBefore.steps, step, null)) { previous = madeBefore; continue; }
    }
    if (/^This card must be in face-up Defense Position to activate and to resolve this effect\.?$/i.test(plain) && madeBefore) {
      madeBefore.ownNeeds = { ...(madeBefore.ownNeeds || {}), faceUpDefense: true };
      previous = madeBefore;
      continue;
    }
    // Quillbolt Hedgehog: "You must control a Tuner monster to activate and to resolve this effect.";
    // Explosive Urchin: "Your opponent must control a face-up Trap Card for you to ..."; Ice Queen:
    // "You must have 3 or more Spellcaster monsters in your GY to ...": the same as "If you control ...:".
    if ((z = plain.match(/^(You|Your opponent) must (control|have) (.+?)(?: for you)? to activate and (?:to )?resolve this effect\.?$/i)) && madeBefore && madeBefore.steps && !madeBefore.boardNeeds && !/this (?:face-up )?(?:Attack Position |Defense Position )?card|no other cards and have/i.test(z[3])) {
      const mine = /^you$/i.test(z[1]), needs = boardNeedsOf(`If ${mine ? 'you' : 'your opponent'} ${mine ? z[2].toLowerCase() : /control/i.test(z[2]) ? 'controls' : 'has'} ${z[3]}`);
      if (Array.isArray(needs) && needs.length) { madeBefore.boardNeeds = needs; previous = madeBefore; continue; }
    }
    if (/^You must control no other cards and have no(?: other)? cards in your hand to activate and to resolve this effect\.?$/i.test(plain) && madeBefore) {
      madeBefore.ownNeeds = { emptyHand: true, noOtherCards: true };
      previous = madeBefore;
      continue;
    }
    if ((z = plain.match(HAVING))) {
      // '7 "Crystal Beast" cards' (they're monsters, also in the Spell & Trap Zone)
      const w = parseWhich(`${z[2]} ${z[4]}`) || parseWhich(`${z[2]} ${z[4].replace(/\bcards\b/, 'monsters')}`);
      if (w && !w.all) {
        w.n = Number(z[2]);
        const field = /field/i.test(z[6]);
        effects.push({ text: plain, from: ['hand'], note: null, needs: { zone: field ? 'fieldAndGraveyard' : 'graveyard', filter: w.filter, n: w.n, exactly: !!z[1], distinct: !!z[5],
          text: `${z[1] ? 'exactly ' : ''}${z[2]}${z[3] || ''} ${z[4]}${z[5] || ''} ${field ? 'on your field and in your graveyard' : 'in your graveyard'}` },
          steps: [{ do: 'move', pick: selfPick('this card'), to: 'field', position: null }] });
        continue;
      }
    }
    // Skill Drain's "Negate the effects of all face-up monsters while they are face-up on the
    // field.": the server's negation rule (rules.js) keeps it up.
    if (/^Negate the effects of all face-up monsters while they are face-up on the field\s*\.?$/i.test(plain)) continue;
    // Destiny HERO - Plasma: the same rule, for the other player's monsters (lockdown.js).
    if (/^Negate the effects of face-up monsters while your opponent controls them\s*\.?$/i.test(plain) && card.name === 'Destiny HERO - Plasma') continue;
    // "Special Summon 1 ... from your GY. Its effects are negated." (Coach Soldier Wolfbark)
    if (/^(?:Its|Their) effects are negated\s*\.?$/i.test(plain) && madeBefore && madeBefore.steps.some((st) => st.to === 'field')) {
      madeBefore.steps.filter((st) => st.to === 'field').forEach((st) => { st.negateSummoned = true; });
      previous = madeBefore;
      continue;
    }
    // 'They cannot be Tributed for a Tribute Summon.' (Scapegoat): the Tokens it made can't be.
    if ((z = plain.match(/^(?:They|These Tokens|This Token|The tokens) cannot be (?:Tributed for a Tribute Summon|used as a Tribute for a Tribute Summon)(?:, unless it is for a (?:"([^"]+)"|(DARK|LIGHT|EARTH|WATER|FIRE|WIND)) monster)?\.?$/i))) {
      const made = madeBefore && madeBefore.steps.find((st) => st.do === 'token');
      if (made) { made.noTributeSummon = z[1] || (z[2] ? { attribute: z[2].toUpperCase() } : true); previous = madeBefore; continue; }
    }
    // Dandylion: "These Tokens cannot be Tributed for a Tribute Summon during the turn they are
    // Special Summoned." Photon Sanctuary: "These Tokens cannot attack or be used as Synchro
    // Material Monsters." Kept on the Tokens (card.noTributeSummonTurn, chainedNoAttack, noSynchroMaterial).
    if ((z = plain.match(/^(?:They|These Tokens|This Token|The tokens) cannot (?:(be Tributed for a Tribute Summon during the turn (?:they are|it is) Special Summoned)|(attack|declare an attack)(?: or (be used as (?:a )?Synchro Materials?(?: Monsters?)?))?|(be used as (?:a )?Synchro Materials?(?: Monsters?)?))\.?$/i))) {
      const made = madeBefore && madeBefore.steps.find((st) => st.do === 'token');
      if (made) {
        if (z[1]) made.noTributeSummonTurn = true;
        if (z[2]) made.noAttack = card.name;
        if (z[3] || z[4]) made.noSynchroMaterial = true;
        previous = madeBefore;
        continue;
      }
    }
    // "This effect can only be used once while this card is face-up on the field." (Wind-Up
    // monsters): card.onceWhileUp records the use until the card leaves the field.
    if (/^This effect can (?:only be used|be used only) once while this card is face-up on the field\.?$/i.test(plain)) {
      if (madeBefore) madeBefore.whileUp = true;
      continue;
    }
    // Fiendish Chain: "When it is destroyed, destroy this card." after a step on a target monster:
    // this card is tied to that monster (step.tie: equippedTo, as an Equip; the server's Equip rule
    // sends it to the graveyard when the monster leaves).
    if (/^When (?:it|that monster|that target) is destroyed, destroy this card\.?$/i.test(plain) && madeBefore && /Trap|Spell/.test(card.type || '')) {
      const on = madeBefore.steps.find((st) => st.pick && st.pick.target && st.pick.from.every((zz) => zz === 'monsters') && ['negate', 'noAttackWhile'].includes(st.do));
      if (on) { on.tie = true; previous = madeBefore; continue; }
    }
    if (SELF_NO_ATTACK.test(plain) && madeBefore) {
      madeBefore.steps.push({ do: 'selfNoAttack' });
      previous = madeBefore;
      continue;
    }
    if ((z = plain.match(THIS_LIMIT))) {
      if (madeBefore) madeBefore.limit = { hard: true, per: /Duel/i.test(z[1]) ? 'duel' : 'turn' };
      continue;
    }

    if ((z = plain.match(ZERO_AFTER)) && lastSummon()) { lastSummon().zero = zeroOf(z[1]); continue; }
    // The LV monsters (Silent Swordsman LV3): "You cannot activate this effect the turn this card is
    // Summoned or flipped face-up." About the effect before it (turnNeeds.notArrivedTurn).
    if (/^You cannot activate this effect (?:during )?the turn this card (?:is|was) (?:Normal )?Summoned(?: or flipped face-up)?\.?$/i.test(plain) && effects.length) {
      const last = effects[effects.length - 1];
      last.turnNeeds = { ...(last.turnNeeds || {}), notArrivedTurn: true };
      continue;
    }
    if ((BOND.test(plain) || BOND_BACK.test(plain)) && lastSummon()) { lastSummon().bond = true; continue; }
    if (NO_ATTACK.test(plain) && effects.length && [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field')) {
      [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field').noAttackThisTurn = true;
      continue;
    }
    // Different Dimension Capsule, Lightforce Sword, Destiny HERO - Doom Lord: the effect finishes in a
    // later Standby Phase (do: 'later', shared/later.js), with the cards it chose.
    if ((z = plain.match(LATER_SENTENCE)) && effects.length) {
      const more = laterSteps(z);
      if (more) { effects[effects.length - 1].steps.push(...more); continue; }
    }
    if ((z = plain.match(END_SENTENCE)) && effects.length && [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field' || st.do === 'fusion')) {
      const summon = [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field' || st.do === 'fusion');
      summon.endPhase = passiveKind(z[1]);
      if (/effects are negated/i.test(plain)) summon.negateSummoned = true;
      continue;
    }
    if ((z = plain.match(END_GO)) && effects.length && [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field' || st.do === 'fusion')) {
      const summon = [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field' || st.do === 'fusion');
      summon.endPhase = endGoKind(z[1]);
      if (z[2]) summon.endPhaseTurn = 'yourNext';
      continue;
    }
    if ((z = plain.match(COME_BACK)) && effects.length && [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'banished' && st.pick && st.pick.self)) {
      [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'banished' && st.pick && st.pick.self).comesBack = { when: z[1].toLowerCase() };
      if (z[2]) left.push(`When it comes back: ${z[2]}.`);
      continue;
    }
    if (SECOND_STANDBY.test(plain) && effects.length && [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'banished')) {
      [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'banished').returnAt = 'secondStandby';
      continue;
    }
    if (BANISH.test(plain) && effects.length && [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field')) {
      [...effects[effects.length - 1].steps].reverse().find((st) => st.to === 'field').banishOnLeave = true;
      continue;
    }
    // The timing or condition ("When a monster is Summoned:", "Once per turn:") is the player's call.
    let body = unmark(sentence).replace(/^Once per turn,\s*/i, '').replace(/^(?:[^:"]|"[^"]*")*?\s?:\s+(?=[A-Z⟦])/, '').replace(/\.$/, '')
      // "If only your opponent controls a monster, you can Special Summon this card"
      .replace(/^(?:If|When|While)\b[^,;:]*,\s+you can\s+/i, '');
    // ", but it cannot attack", ", but banish it during the End Phase": a restriction or a
    // later effect, left to the player; what comes before is still carried out.
    const but = body.search(/,\s+but\s+/i);
    let restriction = null;
    if (but > 0) { restriction = body.slice(but).replace(/^,\s+/, ''); body = body.slice(0, but); }
    if (!restriction) {
      const atkNote = body.search(/,?\s+and(?: if you do,)? (?:its|their) (?:ATK|DEF|ATK\/DEF|ATK and DEF) becomes? [^;]*$/i);
      if (atkNote > 0) { restriction = body.slice(atkNote).replace(/^,?\s+and(?: if you do,)?\s+/i, ''); body = body.slice(0, atkNote); }
    }
    // Forbidden Lance: ", but is unaffected by the effects of other Spells/Traps": one more step.
    if (restriction && /^but (?:it )?is unaffected by (?:the effects of )?other (?:Spells?\/Traps?|Spell\/Trap Cards?|card|Spell|Trap)(?: effects| Cards)?(?: this turn)?$/i.test(restriction)) {
      body = `${body}, also ${restriction.replace(/^but (?:it )?/i, 'it ')}`; restriction = null;
    }
    let banishOnLeave = false;
    if (restriction && /^but banish it when it leaves the field$/i.test(restriction)) { banishOnLeave = true; restriction = null; }
    let endGo = null;
    let endNext = false;
    if (restriction && (z = restriction.match(END_GO))) { endGo = endGoKind(z[1]); endNext = !!z[2]; restriction = null; }
    // "..., but it cannot attack, also it is destroyed during the End Phase" (Instant Fusion): the
    // End Phase part is the server's; the rest is read as before.
    if (restriction && (z = restriction.match(END_PASSIVE))) { endGo = passiveKind(z[1]); restriction = restriction.slice(0, z.index).trim(); }
    let noAttack = false;
    if (restriction && NO_ATTACK_BUT.test(restriction)) { noAttack = true; restriction = null; }
    // Mind Control: the monster taken can't attack or be Tributed.
    let borrowedOnly = false;
    if (restriction && /^but it cannot declare an attack or be Tributed$/i.test(restriction)) { borrowedOnly = true; restriction = null; }
    // "but its effects are negated" (Junk Synchron, Rescue Cat, Tour Guide From the Underworld):
    // the monster summoned has card.negated until it leaves the field. Another "also ..." or
    // "and ..." after it is still left to the player.
    let negateSummoned = false;
    if (restriction && (z = restriction.match(/^but (?:(?:its|their) effects are negated|(?:it has its|they have their) effects negated|negate (?:its|their) effects)(?:,? (?:also|and) (.+))?$/i))) {
      negateSummoned = true;
      restriction = z[1] ? z[1].charAt(0).toUpperCase() + z[1].slice(1) : null;
    }
    // Tour Guide From the Underworld: "..., also it cannot be used as Synchro Material".
    let noSynchro = false;
    if (restriction && /^(?:it|they) cannot be used as (?:a )?Synchro Materials?$/i.test(restriction)) { noSynchro = true; restriction = null; }
    // "and make its ATK and DEF 0", "but make its ATK/DEF 0": set on the monster summoned.
    let zero = null;
    if (!restriction) {
      const at = body.search(/,?\s+and make (?:its|their) (?:ATK and DEF|ATK\/DEF|ATK|DEF) 0$/i);
      if (at > 0) { restriction = body.slice(at).replace(/^,?\s+/, ''); body = body.slice(0, at); }
    }
    if (restriction && (z = restriction.match(/^(?:and|but) make (?:its|their) (ATK and DEF|ATK\/DEF|ATK|DEF) 0$/i))) { zero = { summon: zeroOf(z[1]) }; restriction = null; }
    // Twin-Headed Behemoth: "Special Summon this card, but its ATK/DEF become 1000".
    if (restriction && (z = restriction.match(/^(?:and|but) (?:its|their) (ATK and DEF|ATK\/DEF|ATK|DEF) (?:become|becomes) (\d+)$/i))) { zero = { summon: { ...zeroOf(z[1]), ...(Number(z[2]) ? { value: Number(z[2]) } : {}) } }; restriction = null; }
    // Black Rose Dragon: "its ATK becomes 0 until the end of this turn", on the monster it turned.
    if (restriction && (z = restriction.match(/^(?:its|their) (ATK and DEF|ATK\/DEF|ATK|DEF) (?:becomes?) 0 until the end of this turn$/i))) { zero = { last: { ...zeroOf(z[1]), thisTurn: true } }; restriction = null; }
    const clauses = splitClauses(body);
    // What comes before the first ";" is a cost: with nothing to pay it with, the effect stops.
    const costClauses = body.includes(';') ? splitClauses(body.slice(0, body.indexOf(';'))).length : 0;
    let target = null;
    const got = [];
    let ok = clauses.length > 0;
    for (const [n, lastPiece] of clauses.entries()) {
      const { piece, ifLastIs } = ifLastOf(lastPiece);
      if (ifLastIs === false) { ok = false; break; }
      const ifDone = piece.startsWith(IF_DONE.trim());
      const { raw, optional } = optionalPart(ifDone ? piece.slice(IF_DONE.trim().length).trim() : piece, n);
      const t = targetOf(raw);
      if (t) { target = t; continue; }
      const { text, useTarget } = ofTwoTargets(raw, target);
      if (useTarget === false) { ok = false; break; }
      const made = clause(text, useTarget);
      let step = made && ifDone ? (Array.isArray(made) ? made.map((x, i) => (i === 0 ? { ...x, ifDone: true } : x)) : { ...made, ifDone: true }) : made;
      if (step && optional) step = markOptional(step);
      if (step && ifLastIs) step = Array.isArray(step) ? step.map((x, i) => (i === 0 ? { ...x, ifLastIs } : x)) : { ...step, ifLastIs };
      const before = got.length;
      if (!step || !addSteps(got, step, useTarget)) { ok = false; break; }
      if (n < costClauses) for (const one of got.slice(before)) if (one.do === 'move' && one.pick && one.pick.side === 'mine' && !one.pick.target) one.cost = true;
    }
    if (ok && got.length && endGo) {
      // Traptrix Dionaea: a card Set by the effect goes too (st.to 'spelltraps').
      const summon = [...got].reverse().find((st) => st.to === 'field' || st.to === 'spelltraps');
      if (summon) { summon.endPhase = endGo; if (endNext) summon.endPhaseTurn = 'yourNext'; } else ok = false;
    }
    if (ok && got.length && banishOnLeave) {
      const summon = [...got].reverse().find((st) => st.to === 'field');
      if (summon) summon.banishOnLeave = true; else ok = false;
    }
    if (ok && got.length && noAttack) {
      const summon = [...got].reverse().find((st) => st.to === 'field');
      if (summon) summon.noAttackThisTurn = true; else ok = false;
    }
    if (ok && got.length && borrowedOnly) {
      const taken = got.find((st) => st.control);
      if (taken) { taken.noAttack = true; taken.noTribute = true; } else ok = false;
    }
    if (ok && got.length && negateSummoned) {
      const summons = got.filter((st) => st.to === 'field');
      if (summons.length) summons.forEach((st) => { st.negateSummoned = true; }); else ok = false;
    }
    if (ok && got.length && noSynchro) {
      const summons = got.filter((st) => st.to === 'field');
      if (summons.length) summons.forEach((st) => { st.noSynchroMaterial = true; }); else ok = false;
    }
    if (ok && got.length && zero) {
      const on = zero.summon ? [...got].reverse().find((st) => st.do === 'move' && st.to === 'field' && !st.control) : got[got.length - 1];
      if (on && (zero.summon || on.do === 'position')) on.zero = zero.summon || zero.last; else ok = false;
    }
    // ATK/DEF changes that are lasting text, applied by stats.js all the time: an Equip Spell's "It
    // gains 700 ATK", or "All Warrior monsters you control gain 400 ATK" (Command Knight) with
    // nothing that starts it (no trigger, condition, cost, target or once-per-turn).
    if (ok && got.some((st) => st.do === 'stats')) {
      if (/Spell|Trap/.test(card.type || '') && got.some((st) => st.do === 'stats' && !st.pick)) ok = false;
      const lasting = got.every((st) => st.do === 'stats' && !st.until && !st.set && !(st.pick && st.pick.target));
      // "FIRE: This card gains 500 ATK" (Element Dragon), "3 or more: ..." (Reaper of Prophecy): a
      // label for a lasting effect, not something that starts one.
      const startsIt = triggerOf(plain) || got.some((st) => st.cost) || /^(?:Also,\s*)?(?:Once\b|When\b|If\b|Each time\b|During\b|At the\b|FLIP:)/i.test(plain);
      if (lasting && !startsIt) ok = false;
    }
    if (ok && got.length) {
      const note = restriction ? restriction.charAt(0).toUpperCase() + restriction.slice(1) : null;
      // "When this card is Tributed:" happens on its own when the card is Tributed: it's offered
      // then (the duel screen), not from the Use Effect menu.
      // A Trap you activate yourself when you take damage (Damage Condenser): no trigger, the player says when.
      const seen = triggerOf(plain);
      const when = seen && seen.trigger === 'tookDamage' && leavesAfterUse(card) ? null : seen;
      const tributed = when && when.trigger === 'tributed';
      // "This card cannot be destroyed by that battle" (Construction Train Signal Red) changes a
      // battle's result: only in an effect used during one, never one used any time.
      if (!when && got.some((st) => st && st.do === 'battleMod')) { left.push(plain); continue; }
      const effect = { text: unmark(sentence), steps: got, note, from: tributed ? [] : usedFrom(sentence, card), ...triggerFields(when) };
      { const eq = got.find((st) => st.do === 'equipSelf' && st.fromZones); if (eq && !when) effect.from = eq.fromZones; }
      if (/^Once per turn\b/i.test(plain)) effect.limit = { per: 'turn' };
      // Little Fairy, Constellar Kaus: "Up to twice per turn: ..." (limit.times).
      if (/^Up to twice per turn\b/i.test(plain)) effect.limit = { per: 'turn', times: 2 };
      if (/^Once,? while (?:this card is )?face-up on the field\b/i.test(plain)) effect.whileUp = true;
      const timing = timingOf(plain);
      if (timing) effect.timing = timing;
      const turnNeeds = turnNeedsOf(plain);
      if (turnNeeds) effect.turnNeeds = turnNeeds;
      if (phaseNote) { effect.note = effect.note ? `${effect.note}. ${phaseNote}` : phaseNote; left.push(phaseNote); }
      effects.push(effect);
      previous = effect;
      if (note) left.push(note);
    } else left.push(sentence);
  }
  // Limits written for the whole card, last sentence: they override "Once per turn".
  if (/You can only use 1 "[^"]+" effect per turn/i.test(text)) effects.forEach((e) => { e.limit = { hard: true, per: 'turn', shared: 'effect' }; });
  else if (/You can only use each effect of "[^"]+" once per turn/i.test(text)) effects.forEach((e) => { e.limit = { hard: true, per: 'turn' }; });
  // Mystic Macrocarpa Seed: "You can use the effect of "X" up to twice per turn." (one effect).
  if (/You can use the effect of "[^"]+" up to twice per turn/i.test(text) && effects.length === 1) effects[0].limit = { hard: true, per: 'turn', times: 2 };
  if (/You can only activate 1 "[^"]+" per turn/i.test(text)) effects.forEach((e) => { e.limit = { hard: true, per: 'turn', shared: 'activate' }; });
  // "You can only Special Summon "X" once per turn this way": the Summon procedure's own limit.
  if (/You can only Special Summon "[^"]+" once per turn this way/i.test(text)) {
    const own = effects.find((e) => e.from.includes('hand') && e.steps.length && e.steps[e.steps.length - 1].to === 'field' && e.steps[e.steps.length - 1].pick && e.steps[e.steps.length - 1].pick.self);
    if (own) own.limit = { hard: true, per: 'turn', index: effects.indexOf(own) };
  }
  effects.forEach((e, i) => { if (e.limit) e.limit.index = i; });
  for (const e of effects) e.text = e.text.replace(/⟦may⟧ ?([A-Z])/g, (all, c) => `You can ${c.toLowerCase()}`);
  // Card Guard, Magic Reflector: the counter placed on the chosen card is removed instead of that
  // card being destroyed (substitutes.js reads card.counterShield).
  const SHIELD = /\bif (?:it|that card) would ever be destroyed, remove (?:1 [A-Za-z-]+ Counter|the counter) (?:from it )?instead\b/i;
  if (SHIELD.test(String(card.desc || ''))) {
    const placing = effects.flatMap((e) => e.steps).filter((st) => st.do === 'counter' && st.pick);
    placing.forEach((st) => { st.shield = true; });
    if (placing.length) left = left.filter((t) => !SHIELD.test(t));
  }
  if (handNeeds) for (const e of effects) e.handNeeds = handNeeds;
  if (materialNeeds) for (const e of effects.slice(materialFrom)) e.materialNeeds = materialNeeds;
  if (anyMaterial) for (const e of effects) if (!e.materialNeeds) e.materialNeeds = { filter: {}, text: 'at least 1 Xyz Material' };
  if (overlayAt >= 0 && effects[overlayAt]) effects[overlayAt].turnNeeds = { ...(effects[overlayAt].turnNeeds || {}), notOverlayTurn: true };
  if (battledRace) for (const e of effects) if (e.trigger === 'battleKill') e.battledRace = battledRace;
  // Interdimensional Matter Transporter: "banish it, and during the End Phase of this turn, return
  // it to the field" (it comes back in the End Phase, revivals.js).
  if (/\bbanish (?:it|that target|that monster), and during the End Phase of this turn, return it to the field\b/i.test(text)) {
    for (const e of effects) for (const st of e.steps) if (st.to === 'banished' && st.pick && !st.cost) st.comesBack = { when: 'end', keepPosition: true };
  }
  // "if this card was sent to the GY this turn": used from where it went.
  for (const e of effects) if (e.left && e.left.to) e.from = [e.left.to];
  if (notSpecialTurn) for (const e of effects) if (!(e.from || []).includes("hand")) e.ownNeeds = { ...(e.ownNeeds || {}), notSpecialTurn: true };
  // "When this card is flipped face-up: ...", "When a Level 4 or lower monster is Special Summoned:
  // ..." with no trigger the app watches for: the player says when (effect.whenText: the duel
  // screen asks "did that just happen?"; the bot doesn't use it).
  // "If you control a ... monster:" and the like (boardNeedsOf): checked when the effect is used. One
  // that can't be read is kept as a note for the player.
  for (const e of effects) {
    const head = ((e.text || '').match(/^((?:Once per turn, )?If [^:]+?)(?::|, you can\b)/i) || [])[1];
    if (!head) continue;
    if (e.turnNeeds && e.note === head) e.note = null;
    const needs = boardNeedsOf(head);
    if (needs) e.boardNeeds = needs;
    else if (needs === false && !e.note && !e.turnNeeds) e.note = head;
  }
  for (const e of effects) {
    if (e.trigger || e.phase || e.response || e.choice) continue;
    // "Once per turn, when the battle position of ... is changed:" (Attack the Moon!) has a moment too;
    // "Once per turn, if you control ...:" is a condition (boardNeeds, or the player's note).
    const once = (e.text.match(/^Once per turn, ((?:when|if) [^:]+?)\s*:/i) || [])[1];
    const head = (e.text.match(/^((?:When|If) [^:]+?)(?::|, you can\b)/i) || [])[1] || (once && !e.boardNeeds && !e.ownNeeds && !e.turnNeeds && !/^if (?:this card has|"[^"]+" is on|you control|your opponent controls)\b/i.test(once) ? once : null);
    if (!head || UNTIMED_IF.test(head)) continue;
    // "An Xyz Monster that was Summoned using this card ... gains this effect": that monster's (xyz-grants.js), not this one's.
    if (/^(?:if|when) it is Xyz Summoned$/i.test(head) && /An Xyz Monster that was Summoned using/i.test(text)) { e.granted = true; continue; }
    e.whenText = head.replace(/^When/, 'when').replace(/^If/, 'if');
  }
  for (let i = effects.length - 1; i >= 0; i--) if (effects[i].granted) effects.splice(i, 1);
  // Fiendish Chain: "negate the effects of that monster, also that monster cannot attack" is one
  // step on the one target (asked for once): negate.noAttack.
  for (const e of effects) {
    e.steps = e.steps.reduce((out, st) => {
      const last = out[out.length - 1];
      if (st.do === 'noAttackWhile' && last && last.do === 'negate' && last.pick && st.pick && JSON.stringify(last.pick) === JSON.stringify(st.pick)) { out[out.length - 1] = { ...last, noAttack: true }; return out; }
      out.push(st);
      return out;
    }, []);
  }
  // Time Wizard: the steps after ⟦wrong⟧ run only when the call was wrong; the ones between the
  // coin and it only when it was right (the coin step has a wrong branch: coin.wrong).
  for (const e of effects) {
    const w = e.steps.findIndex((st) => st.do === 'coinWrong');
    const coin = e.steps.findIndex((st) => st.do === 'coin');
    if (w < 0) continue;
    if (coin < 0 || coin > w) { e.steps.splice(w, 1); continue; }
    e.steps = e.steps.flatMap((st, i) => (i === w ? [] : i === coin ? [{ ...st, wrong: true }] : i > coin && i < w ? [{ ...st, coinRight: true }] : i > w ? [{ ...st, coinWrong: true }] : [st]));
  }
  // Infernal Flame Emperor: "You can banish up to 5 FIRE monsters ... Destroy a number of Spell/Trap
  // Cards equal to the number of monsters removed for this effect." The second sentence counts what
  // the first moved, so it's the same effect.
  for (let i = effects.length - 1; i > 0; i--) {
    const e = effects[i];
    const first = e.steps[0];
    // ... or "for each token destroyed" (Token Thanksgiving: per.moved).
    const counted = first && ((first.pick && first.pick.n === MOVED_N) || first.n === MOVED_N || (first.per && first.per.moved));
    if (counted && !/:/.test(e.text || '') && !e.trigger && !e.limit) { effects[i - 1].steps.push(...e.steps); effects.splice(i, 1); }
  }
  // Die results: the steps after ⟦on 1,2⟧ (to the next mark) run only on those faces (step.ifRoll).
  for (const e of effects) {
    if (!e.steps.some((st) => st.do === 'rollIs')) continue;
    let faces = null;
    e.steps = e.steps.flatMap((st) => { if (st.do === 'rollIs') { faces = st.faces; return []; } return faces ? [{ ...st, ifRoll: faces }] : [st]; });
  }
  const result = { effects, steps: effects.flatMap((e) => e.steps), left };
  cache.set(key, result);
  return result;
}

// ---- describing a step ----
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function describeWhich(pick) {
  if (pick.equipped) return 'the equipped monster';
  if (pick.battled) return 'the monster it battled';
  if (pick.battling) return 'your monster in the battle';
  if (pick.attacker) return 'the attacking monster';
  if (pick.random) return `${pick.n || 1} random card${(pick.n || 1) > 1 ? 's' : ''}`;
  const f = pick.filter;
  // "1 Ritual Monster or 1 Ritual Spell": each one in words.
  if (f.kind === 'card' && f.anyOf && f.anyOf.every((one) => one.kind)) return f.anyOf.map((one) => describeWhich({ filter: one, n: 1 })).join(' or ');
  const words = [];
  if (f.other) words.push('other');
  if (f.notAttribute) words.push(`non-${f.notAttribute}`);
  if (f.faceUp) words.push('face-up');
  if (f.specialSummoned) words.push('Special Summoned');
  if (f.tributeSummoned) words.push('Tribute Summoned');
  if (f.faceDown) words.push('face-down');
  if (f.level !== undefined) words.push(`Level ${f.level}`);
  if (f.levels) words.push(f.levels.length > 1 ? `Level ${f.levels.slice(0, -1).join(', ')} or ${f.levels[f.levels.length - 1]}` : `Level ${f.levels[0] ?? '(none)'}`);
  if (f.levelMax !== undefined) words.push(`Level ${f.levelMax} or lower`);
  if (f.rank !== undefined) words.push(`Rank ${f.rank}`);
  if (f.rankMax !== undefined) words.push(`Rank ${f.rankMax} or lower`);
  if (f.rankMin !== undefined) words.push(`Rank ${f.rankMin} or higher`);
  if (f.levelMin !== undefined) words.push(`Level ${f.levelMin} or higher`);
  if (f.defensePosition) words.push('Defense Position');
  if (f.attackPosition) words.push('Attack Position');
  if (f.anyOf && f.anyOf.some((one) => one.notAttribute)) words.push(`face-down and non-${f.anyOf.find((one) => one.notAttribute).notAttribute}`);
  else if (f.anyOf && f.anyOf.every((one) => one.named)) words.push(f.anyOf.map((one) => `"${one.named}"`).join(' or '));
  else if (f.anyOf && !f.anyOf.every((one) => one.kind)) words.push(f.anyOf.map((one) => one.attribute || one.race).join(' and/or '));
  if (f.attribute) words.push(f.attribute);
  if (f.race) words.push(f.race);
  if (f.frame) words.push(f.frame.charAt(0).toUpperCase() + f.frame.slice(1));
  if (f.named) words.push(`"${f.named}"`);
  if (f.names && f.names.some((n) => n !== '(none)')) words.push(f.names.filter((n) => n !== '(none)').map((n) => `"${n}"`).join(' or '));
  if (f.nameOrMaterial) words.push(`"${f.nameOrMaterial}" (or a Fusion Monster that lists it)`);
  if (f.sub) words.push(f.sub);
  // No kind given ("1 of your other cards"): a monster if it's only picked from Monster Zones.
  const noun = { monster: 'monster', spell: 'Spell', trap: 'Trap', spelltrap: 'Spell/Trap', card: 'card' }[f.kind] || ((pick.from || []).length && pick.from.every((z) => z === 'monsters') ? 'monster' : 'card');
  const n = pick.all ? 'all' : pick.n === MOVED_N ? (pick.upTo ? 'up to that many' : 'that many') : pick.upTo && pick.n >= 99 ? 'any number of' : pick.upTo ? `up to ${pick.n}` : String(pick.n);
  let s = `${n} ${words.join(' ')}${words.length ? ' ' : ''}${pick.all || pick.n !== 1 ? `${noun}s` : noun}`;
  if (f.normalSummonable) s += ' that can be Normal Summoned/Set';
  if (f.aCounter === true) s += ' with an A-Counter';
  if (f.aCounter === false) s += ' without A-Counters';
  if (f.madeWith) s += ` Summoned using "${f.madeWith}"`;
  if (f.summonedByNamed) s += ` Summoned by the effect of a "${f.summonedByNamed}" monster`;
  if (f.usedAsMaterial) s += ` that was used as material for a ${f.usedAsMaterial === 'synchro' ? 'Synchro' : 'Fusion'} Summon`;
  if (f.extreme) s += ` with the ${f.extreme.way} ${f.extreme.stat.toUpperCase()}`;
  for (const k of ['atk', 'def']) {
    const max = f[`${k}Max`];
    const min = f[`${k}Min`];
    if (max !== undefined && max === min) s += ` with ${max} ${k.toUpperCase()}`;
    else {
      if (max !== undefined) s += ` with ${max} or less ${k.toUpperCase()}`;
      if (min !== undefined) s += ` with ${min} or more ${k.toUpperCase()}`;
    }
  }
  if (f.noMaterial) s += ' with no Xyz Material';
  if (f.hasMaterial) s += ' with Xyz Material';
  return s;
}
const ZONE_WORDS = { deck: 'Deck', extraDeck: 'Extra Deck', hand: 'hand', graveyard: 'graveyard', banished: 'banished cards', monsters: 'field', spelltraps: 'field' };
function describeFrom(pick) {
  if (pick.battled || pick.attacker || pick.battling || pick.equipped) return '';
  if (pick.nameOfLast) return `${describeFrom({ ...pick, nameOfLast: false })} with the same name as the target`;
  if (pick.attributeOfLast) return `${describeFrom({ ...pick, attributeOfLast: false })} with the same Attribute as the sent monster`;
  // Hero Blast: after where it is.
  if (pick.capLast || pick.capSelf) { const { capLast, capSelf, ...rest } = pick; const cap = capLast || capSelf; return `${describeFrom(rest)} with ${cap.stat.toUpperCase()} up to ${capLast ? "that card's" : "this card's"} ${cap.of.toUpperCase()}`; }
  if (pick.atkOfLast) return `${describeFrom({ ...pick, atkOfLast: false })} with ATK up to that card's`;
  if (pick.atkBelowBattled) return `${describeFrom({ ...pick, atkBelowBattled: false })} with less ATK than that monster`;
  if (pick.sameName) return `${describeFrom({ ...pick, sameName: false })}, with the same name`;
  if (pick.belowSelf) return `${describeFrom({ ...pick, belowSelf: null })} with ${pick.belowSelf.stat.toUpperCase()} lower than this card's ${pick.belowSelf.of.toUpperCase()}`;
  if (pick.random) return pick.side === 'mine' ? 'from your hand' : "from your opponent's hand";
  const zones = [...new Set(pick.from.map((z) => ZONE_WORDS[z]))];
  const whose = pick.side === 'mine' ? 'your' : pick.side === 'theirs' ? "your opponent's" : 'either';
  if (zones.length === 1 && zones[0] === 'field') return pick.side === 'mine' ? 'you control' : pick.side === 'theirs' ? 'your opponent controls' : 'on the field';
  if (zones.length === 1 && zones[0] === 'banished cards' && pick.side === 'either') return 'that is banished';
  return `from ${whose} ${zones.join(' or ')}`;
}
function describeStepOnly(step) {
  if (step.do === 'look') return step.setMonsters ? "Look at your opponent's face-down cards" : step.setCards ? "Look at your opponent's Set Spells and Traps" : "Look at your opponent's hand";
  if (step.pick && step.pick.theirChoice && !step.pick.from.includes('hand')) return `Your opponent ${step.theirTribute ? 'Tributes' : 'sends'} ${step.pick.n || 1} ${step.pick.filter.faceUp ? 'face-up ' : ''}${step.pick.filter.kind === 'monster' ? 'monster' : 'card'} they control${step.theirTribute ? '' : ' to the graveyard'} (their choice)`;
  if (step.pick && step.pick.theirChoice) return `Your opponent discards ${plural(step.pick.n || 1, 'card')} of their choice`;
  if (step.do === 'noAttackWhile') return `${describeWhich(step.pick)} ${describeFrom(step.pick)} can't attack while it's on the field`;
  if (step.do === 'lp' && step.ofDamage) return step.who === 'me' ? `${step.ofDamage > 0 ? 'Gain' : 'Lose'} LP equal to the damage you took` : `Inflict damage to your opponent equal to ${step.ofDamage === -1 ? '' : `${Math.abs(step.ofDamage)} times `}the damage you took`;
  if (step.do === 'token' && step.statsOfDamage) return `Special Summon 1 "${step.token.name}" (${step.token.race}/${step.token.attribute}/Level ${step.token.level}) with ATK and DEF equal to the damage you took`;
  if (step.do === 'lp' && step.ofAll) return `${step.who === 'me' ? 'Take' : 'Your opponent takes'} damage equal to ${step.half ? 'half ' : ''}the total ATK of the destroyed monsters`;
  if (step.do === 'protect') return `${step.pick && step.pick.self ? 'This card' : `${describeWhich(step.pick)} ${describeFrom(step.pick)}`} can't be destroyed by ${[step.battle && 'battle', step.effects && 'card effects'].filter(Boolean).join(' or ')} this turn`;
  if (step.do === 'toEndPhase') return 'It becomes the End Phase';
  if (step.do === 'theirTop') return { ends: "Look at the top card of your opponent's Deck, then return it to the top or bottom", look: "Look at the top of your opponent's Deck", order: "Your opponent reveals the top 3 cards of their Deck; put 1 on the bottom and the others back on top in any order", banish: "Reveal the top 3 cards of your opponent's Deck, banish 1 and shuffle the rest back", conscript: "Excavate the top card of your opponent's Deck: Summon it if it can be Normal Summoned or Set, or else it goes to their hand", name: "Declare 1 monster's name; if it's in your opponent's Deck, 1 goes to their hand" }[step.mode];
  if (step.do === 'xyzNow') return `Xyz Summon 1 ${step.filter && step.filter.attribute ? `${step.filter.attribute} ` : ''}Xyz Monster using ${step.using ? `"${step.using}" monsters you control` : 'those 2 monsters'}`;
  if (step.do === 'stealMaterial') return "Detach 1 Xyz Material from a monster your opponent controls and attach it to that monster";
  if (step.rankUp) return `Special Summon 1 ${step.pick.filter.named ? `"${step.pick.filter.named}" ` : step.pick.filter.anyOf ? '"Number C" or "CXyz" ' : ''}monster ${step.rankUp.by} Rank${step.rankUp.by === 1 ? '' : 's'} higher from your Extra Deck, using that Xyz Monster as the material`;
  if (step.do === 'nameAs') return `This card's name becomes "${step.name}" until the End Phase`;
  if (step.do === 'keepDeclared') return `This card keeps the declared ${step.what === 'attribute' ? 'Attribute' : 'Type'}`;
  if (step.do === 'redirectAttack') return step.direct ? 'The attack becomes a direct attack' : `The attack goes to ${step.self ? 'this card' : `${describeWhich(step.pick)} ${describeFrom(step.pick)}`} instead`;
  if (step.do === 'skipDraw') return step.theirs ? "Your opponent skips their next Draw Phase" : 'Skip your next Draw Phase';
  if (step.do === 'battleMod') return step.mod === 'noDamage' ? 'You take no battle damage from this battle' : step.mod === 'safe' ? 'Your monsters cannot be destroyed by this battle' : 'Your opponent takes the battle damage you would have taken from this battle';
  if (step.do === 'atEnd') return step.kind === 'destroyLast' ? 'During the End Phase, destroy those monsters' : 'During the End Phase, your opponent\'s face-down Defense Position monsters are changed face-up, and they draw 1 card for each';
  if (step.do === 'swapLp' || step.do === 'iChoose' || step.do === 'theyMayStop' || step.do === 'theyChoose' || step.do === 'theyPickAttribute' || step.do === 'turnPlayer') return step.say;
  if (step.do === 'summonMaterials') return `Special Summon all the monsters used for its ${step.kind === 'synchro' ? 'Synchro' : 'Fusion'} Summon, if they're all in your graveyard`;
  if (step.do === 'die' && step.rolls === 2) return `Roll a die twice${step.result ? ` (${step.result})` : ''}`;
  if (step.do === 'die' && !(step.unless || []).length) return `Roll a die${step.result ? ` (${step.result})` : ''}`;
  if (step.do === 'later') {
    const when = step.at === 'battleEnd' ? 'the end of the Battle Phase' : step.thisTurn ? 'the End Phase of this turn' : `${step.whose === 'theirs' ? "your opponent's" : 'your'} ${['next', '2nd', '3rd', '4th', '5th'][(step.nth || 1) - 1] || `${step.nth}th`} ${step.at === 'end' ? 'End' : 'Standby'} Phase`;
    if (step.at === 'battleEnd') return `At the end of the Battle Phase: ${step.kind === 'toField' ? 'the banished cards come back to the field' : step.kind === 'toHand' ? 'those cards go to their owner\'s hand' : 'those cards are destroyed'}`;
    const what = step.kind === 'toField' ? 'the banished card comes back to the field' : step.kind === 'toHand' ? 'that card goes to its owner\'s hand' : step.kind === 'banish' ? (step.self ? 'banish this card' : 'banish that card') : (step.self ? 'destroy this card' : 'destroy that card');
    return `During ${when}: ${what}`;
  }
  if (step.do === 'lockSelf') return step.kind === 'battleSafe' ? 'Your monsters cannot be destroyed by battle this turn' : 'You take no battle damage this turn';
  if (step.do === 'lockOpponent' && step.kind === 'noAttack') return `Your opponent cannot declare an attack ${step.when === 'theirNext' ? 'during their next turn' : 'this turn'}`;
  if (step.do === 'lockOpponent' && step.kind === 'noGraveyardActivations') return "Your opponent can't activate card effects in their graveyard this turn";
  if (step.do === 'lockOpponent') return step.kind === 'lockedNoExtraSpecial' ? 'Your opponent cannot Special Summon from the Extra Deck this turn' : `Your opponent cannot Normal or Special Summon Level ${step.level} or higher monsters during their next turn`;
  if (step.do === 'comeBack') return `This card comes back to the field in ${step.position === 'defense' ? 'Defense' : 'Attack'} Position in your next Standby Phase`;
  if (step.do === 'coin') return `Toss a coin${step.times > 1 ? ` ${step.times} times` : ''} (${step.times === 1 ? 'heads' : `${step.atLeast} or more heads`} goes on)${step.result ? `: ${step.result}` : ''}`;
  if (step.do === 'die') return `Roll a die (a ${step.unless.join(' or ')} stops it)${step.result ? `: ${step.result}` : ''}`;
  if (step.do === 'selfNoAttack') return "This card can't attack this turn";
  if (step.do === 'attackDirect') return step.pick && step.pick.self ? 'This card can attack directly this turn' : `${describeWhich(step.pick)} ${describeFrom(step.pick)} can attack directly this turn`;
  if (step.do === 'negateAttack') return 'Negate the attack';
  if (step.do === 'trapMonster') { const t = step.stats; return `Special Summon this card${step.defense ? ' in Defense Position' : ''} as a${step.normal ? ' Normal' : 'n Effect'} Monster (${t.race}/${t.tuner ? 'Tuner/' : ''}${t.attribute}/Level ${t.level}/ATK ${t.atk}/DEF ${t.def})`; }
  if (step.do === 'endBattle') return 'End the Battle Phase';
  if (step.do === 'bonusNormal') return `Get 1 more Normal Summon this turn, for a "${step.name}" monster${step.except ? ` other than "${step.except}"` : ''}`;
  if (step.do === 'drawTheirs') return `Your opponent draws ${plural(step.n, 'card')}`;
  if (step.do === 'millTheirs') return `${step.to === 'banished' ? 'Banish' : 'Send'} the top ${step.n === MOVED_N ? 'that many' : step.n} card${step.n === 1 ? '' : 's'} of your opponent's Deck${step.to === 'banished' ? '' : ' to the graveyard'}${step.per ? ` for each ${step.per.text}` : ''}`;
  const s = describePlain(step);
  if (step.pick && step.pick.notSelf) return `${s}, except this card`;
  return step.pick && step.pick.filter && step.pick.filter.except ? `${s}, except "${step.pick.filter.except}"` : s;
}
function describePlain(step) {
  if (step.do === 'detach' && step.anyNumber) return 'Detach any number of materials from this card';
  if (step.do === 'detach' && step.pick) return `Detach ${plural(step.n, 'material')} from ${step.pick.side === 'mine' ? 'an Xyz Monster you control' : 'an Xyz Monster on the field'}`;
  if (step.do === 'detach') return `Detach ${plural(step.n, 'material')} from ${step.from === 'field' ? 'an Xyz Monster you control' : 'this card'}`;
  if (step.do === 'attach' && step.attachSelf) return `Attach this card to ${describeWhich(step.pick)} ${describeFrom(step.pick)} as material`;
  if (step.do === 'attach') return `Attach ${describeWhich(step.pick)} ${describeFrom(step.pick)} to ${step.attachToLast ? 'that monster' : 'this card'} as material`;
  if (step.do === 'remind') return step.text;
  if (step.do === 'swap') return 'Each player chooses 1 monster they control, and the two switch control (neither can change position this turn)';
  if (step.do === 'returnControl') return 'Return every monster on the field to its owner';
  if (step.give) return `Give control of ${describeWhich(step.pick)} ${describeFrom(step.pick)} to your opponent`;
  if (step.do === 'lasting') return `${step.text}, while this card is face-up`;
  if (step.do === 'counter') return `Place ${plural(step.n, step.kind ? `${step.kind === 'A' ? 'A-' : `${step.kind} `}Counter` : 'counter')} on ${step.pick ? `${describeWhich(step.pick)} ${describeFrom(step.pick)}${step.pick.filter.holdsCounter ? ` that can have ${step.pick.filter.holdsCounter} Counters` : ''}` : 'this card'}${step.per ? ` for each ${step.per.text}` : ''}`;
  if (step.do === 'uncounter' && step.n === 'any') return 'Remove any number of counters from this card';
  if (step.do === 'uncounter') return `Remove ${plural(step.n, 'counter')} from ${step.from === 'self' ? 'this card' : step.named ? `a "${step.named}" you control` : step.from === 'any' ? 'any card on the field' : 'your cards'}`;
  if (step.do === 'needCounters') return `This card needs ${step.n} or more counters on it`;
  if (step.do === 'token') {
    const rules = [step.noAttack && "they can't attack", step.noTributeSummon && "they can't be Tributed for a Tribute Summon", step.noTributeSummonTurn && "they can't be Tributed for a Tribute Summon this turn"].filter(Boolean);
    if (rules.length) return `${describeStep({ ...step, noAttack: null, noTributeSummon: null, noTributeSummonTurn: null, noSynchroMaterial: null })}; ${rules.join(', and ')}`;
    const t = step.token;
    if (step.upToCount) return `Special Summon up to as many "${t.name}s" (${t.race}/${t.attribute}/Level ${t.level}/ATK ${t.atk}/DEF ${t.def}) as ${step.upToCount.text}`;
    if (step.asMany) return `Special Summon as many "${t.name}s" (${t.race}/${t.attribute}/Level ${t.level}/ATK ${t.atk}/DEF ${t.def}) as possible${step.position ? ` in ${step.position === 'defense' ? 'Defense' : 'Attack'} Position` : ''}`;
    return `Special Summon ${step.n === 1 ? `1 "${t.name}"` : `${step.n} "${t.name}s"`} (${t.race}/${t.attribute}/Level ${t.level}/ATK ${t.atk}/DEF ${t.def})${step.side === 'theirs' ? " to your opponent's field" : ''}${step.position ? ` in ${step.position === 'defense' ? 'Defense' : 'Attack'} Position` : ''}`;
  }
  if (step.do === 'stats') {
    // Before the LP is paid (Bark of Dark Ruler): the amount isn't known yet.
    if (step.ofPaid && step.pick) return `${step.pick.battled ? "The opponent's battling monster" : 'It'} loses that much ${[step.atk && 'ATK', step.def && 'DEF'].filter(Boolean).join(' and ')} until the end of this turn`;
    const whom = step.pick ? `${describeWhich(step.pick)} ${describeFrom(step.pick)}` : 'this card';
    if (step.ofDamage) return `${whom.charAt(0).toUpperCase()}${whom.slice(1)}: ${(step.ofDamage.atk || step.ofDamage.def) > 0 ? 'gains' : 'loses'} ${step.ofDamage.atk ? 'ATK' : 'DEF'} equal to the damage`;
    if (step.rankSum) return `This card: gains ${step.rankSum} ATK for each Rank of the Xyz Monsters on the field${untilWords(step.until)}`;
    if (step.equal) {
      const e = step.equal;
      const src = `${e.half ? 'half ' : ''}${e.of === 'same' ? 'its' : e.of === 'battled' ? "the opponent's monster's" : "the chosen card's"} ${e.original ? 'original ' : ''}${e.from.map((k) => k.toUpperCase()).join('/')}`;
      const what = e.stats.map((k) => k.toUpperCase()).join('/');
      return `${whom.charAt(0).toUpperCase()}${whom.slice(1)}: ${e.set ? `${what} becomes equal to ${src}` : `${e.sign < 0 ? 'loses' : 'gains'} ${what} equal to ${src}`}${untilWords(step.until)}`;
    }
    const half = (v) => (v === 'half' ? 'half its current' : v === 'double' ? 'double its current' : v === 'halfOriginal' ? 'half its original' : v === 'doubleOriginal' ? 'double its original' : v);
    const change = step.set && ['swapOriginal', 'swapKept'].includes(step.set.atk) ? 'its original ATK and DEF are switched'
      : step.set
      ? Object.entries(step.set).map(([k, v]) => `${k.toUpperCase()} becomes ${half(v)}${typeof v === 'string' ? ` ${k.toUpperCase()}` : ''}`).join(', ')
      : [step.atk && step.def && step.atk === step.def ? `${step.atk > 0 ? 'gains' : 'loses'} ${Math.abs(step.atk)} ATK and DEF`
        : [step.atk ? `${step.atk > 0 ? 'gains' : 'loses'} ${Math.abs(step.atk)} ATK` : '', step.def ? `${step.def > 0 ? 'gains' : 'loses'} ${Math.abs(step.def)} DEF` : ''].filter(Boolean).join(' and ')][0];
    if (!step.set && !step.atk && !step.def) return `${whom.charAt(0).toUpperCase()}${whom.slice(1)}: no ATK or DEF change`;
    const verb = step.pick && step.pick.all ? change.replace(/\b(gain|lose)s\b/g, '$1') : change;
    return `${whom.charAt(0).toUpperCase()}${whom.slice(1)}: ${verb}${step.perMoved ? (step.rolled ? ' x the roll' : ' for each card the step before moved') : ''}${step.perOwn === 'synchroMaterials' ? ' for each material used to Summon it' : step.perOwn === 'materials' ? ' for each material attached to it' : step.perOwn === 'level' ? ' for each of its Levels' : ''}${step.levelOfLast ? " for each of that monster's Levels" : ''}${step.per ? ` for each ${step.per.text}` : ''}${step.perLast ? `${step.perLast.any ? ' if any of those cards is' : ' for each of those cards that is'} ${step.perLast.filter.mainDeck ? 'a Main Deck card' : describeWhich({ filter: step.perLast.filter, n: 1 })}` : ''}${step.selfGainsLost ? ', and this card gains the same amount of ATK' : ''}${untilWords(step.until)}`;
  }
  if (step.do === 'noAttackTurn') return `${describeWhich(step.pick).replace(/^./, (x) => x.toUpperCase())} ${describeFrom(step.pick)} can't attack this turn`;
  if (step.do === 'theirStep') return `Your opponent does the same: ${describeStep(step.step)}`;
  if (step.do === 'gain') return `This card gains ${step.stat.toUpperCase()} equal to the total ${step.totalOf.toUpperCase()} of ${describeWhich(step.pick)} ${describeFrom(step.pick)}`;
  if (step.do === 'level' && step.by) return `${step.by > 0 ? 'Increase' : 'Reduce'} the Level of ${step.pick && step.pick.self ? 'this card' : `${describeWhich(step.pick)} ${describeFrom(step.pick)}`} by ${step.choose ? `up to ${step.choose}` : Math.abs(step.by)}`;
  if (step.do === 'level' && step.levelOfLast) return "This card's Level becomes that monster's Level";
  if (step.do === 'level' && step.set) return `${step.pick && step.pick.self ? 'This card' : `${describeWhich(step.pick)} ${describeFrom(step.pick)}`} becomes Level ${step.set}`;
  if (step.do === 'level') return `The Levels of all ${step.ofWords} monsters on the field become the Level of ${describeWhich(step.pick)} ${describeFrom(step.pick)}, until the End Phase`;
  if (step.do === 'choose') return `${step.reveal ? 'Reveal' : 'Choose'} ${describeWhich(step.pick)} ${describeFrom(step.pick)}`;
  if (step.do === 'lp' && step.equalTo) {
    const what = `${step.half ? 'half ' : ''}${step.original ? 'the original ' : step.half ? 'the ' : ''}${step.equalTo.toUpperCase()} of ${step.ofSelf ? 'this card' : 'the chosen card'}`;
    if (step.who === 'opponent') return step.sign > 0 ? `Your opponent gains LP equal to ${what}` : `Inflict damage to your opponent equal to ${what}`;
    return step.sign > 0 ? `Gain LP equal to ${what}` : `Lose LP equal to ${what}`;
  }
  if (step.per && step.do !== 'stats') return `${describeSimple(step)} for each ${step.per.text}`;
  return describeSimple(step);
}
function describeSimple(step) {
  if (step.do === 'declareName') return step.where === 'top'
    ? `Declare 1 card name, then excavate the top card of your Deck: if it's that card, add it to your hand (otherwise ${step.otherwise === 'graveyard' ? 'send it to the graveyard' : 'it goes back on top'})`
    : "Declare 1 card name: if it's in your opponent's hand, they discard every copy; otherwise you discard 1 random card";
  if (step.do === 'declare') return `Declare 1 ${step.what === 'attribute' ? 'Attribute' : 'Type of monster'}${step.value ? ` (${step.value})` : ''}`;
  if (step.do === 'fusion' && step.powerBond) return `Fusion Summon ${describeWhich({ filter: step.filter, n: 1 })} from your Extra Deck, using monsters from your hand or field; it gains its original ATK, and you take that much damage in the End Phase`;
  if (step.do === 'fusion' && step.materials.sameLevel) return 'Tribute 1 monster, then Special Summon 1 Fusion Monster with its Level from your Extra Deck';
  if (step.do === 'fusion' && step.materials.listed) return `Fusion Summon 1 Fusion Monster that lists the target, using it as the material`;
  if (step.do === 'fusion' && step.materials.to === 'banished') return `Fusion Summon ${describeWhich({ filter: step.filter, n: 1 })} from your Extra Deck, banishing its materials from your ${step.materials.from ? step.materials.from.map((z) => (z === 'graveyard' ? 'graveyard' : z === 'monsters' ? 'field' : z)).join(' or ') : 'field or graveyard'}`;
  if (step.do === 'fusion' && step.materials.to === 'deck') return `Fusion Summon ${describeWhich({ filter: step.filter, n: 1 })} from your Extra Deck, shuffling its banished materials into your Deck`;
  if (step.do === 'fusion') return `Fusion Summon ${describeWhich({ filter: step.filter, n: 1 })} from your Extra Deck, using monsters ${step.materials.side === 'either' ? 'from either field' : step.materials.from.includes('hand') && step.materials.from.includes('monsters') ? 'from your hand or field' : step.materials.from.includes('hand') ? 'from your hand' : 'you control'}`;
  if (step.tribute) return `Tribute ${describeWhich(step.pick)}`;
  if (step.do === 'unionUnequip') return 'Unequip this card and Special Summon it';
  if (step.pick && step.pick.self && step.do === 'position' && step.to !== 'other') return `Change this card to ${{ set: 'face-down Defense', defense: 'Defense', attack: 'Attack' }[step.to]} Position`;
  if (step.pick && step.pick.self) {
    if (step.do === 'attackTwice' && step.extraOfLast) return 'This card can attack once more this turn for each card destroyed';
    if (step.do === 'attackTwice') return 'This card can attack once more this turn';
    if (step.do === 'position') return step.to === 'other' ? "Change this card's battle position" : `Change this card to ${{ set: 'face-down Defense', defense: 'Defense', attack: 'Attack' }[step.to] || step.to} Position`;
    if (step.do === 'attackDirect') return 'This card can attack directly this turn';
    if (step.to === 'field') return 'Special Summon this card';
    if (step.to === 'banished') return 'Banish this card';
    if (step.to === 'deck') return step.top ? 'Place this card on top of your Deck' : step.bottom ? 'Place this card on the bottom of your Deck' : 'Shuffle this card into the Deck';
    if (step.to === 'hand') return 'Add this card to your hand';
    return 'Send this card to the graveyard';
  }
  if (step.do === 'draw') return step.n === MOVED_N ? 'Draw that many cards' : `Draw ${plural(step.n, 'card')}`;
  if (step.do === 'special') return SPECIAL_FLIPS[step.name] || (SPECIAL_CARDS[step.name] && SPECIAL_CARDS[step.name].text) || step.name;
  if (step.do === 'handTrap') return HAND_TRAPS[step.name] || step.name;
  if (step.do === 'mill') return `Send the top ${step.choose ? `1 to ${step.n} cards` : plural(step.n, 'card')} of your Deck to the graveyard`;
  if (step.do === 'lp') {
    if (step.amount === 'toLeave') return `Pay LP until you have ${step.keep} left${step.gainSelf ? '; this card gains that much ATK/DEF' : ''}`;
    if (step.amount === 'half') return step.cost ? 'Pay half your LP' : 'Halve your LP';
    if (step.who === 'controllerOfLast') return `Inflict ${-step.amount} damage to its controller`;
    const who = step.who === 'me' ? 'You' : 'Your opponent';
    return step.amount >= 0 ? `${who} ${step.who === 'me' ? 'gain' : 'gains'} ${step.amount} LP` : step.who === 'opponent' ? `Inflict ${-step.amount} damage to your opponent` : !step.cost ? `You lose ${-step.amount} LP` : `Pay ${-step.amount} LP`;
  }
  const which = describeWhich(step.pick);
  const from = describeFrom(step.pick);
  if (step.pick.random && step.to === 'graveyard') return `Discard ${which} ${from}`;
  if (step.do === 'attackTwice') return `${which.charAt(0).toUpperCase()}${which.slice(1)} ${from} can attack twice this turn`;
  if (step.do === 'unaffected') return `${which} ${from}: unaffected by other ${step.kinds.length === 3 ? 'card' : step.kinds.map((k) => (k === 'spell' ? 'Spell' : k === 'trap' ? 'Trap' : 'monster')).join('/')} effects this turn`;
  if (step.do === 'negate') return `Negate the effects of ${which} ${from}${step.untilEndOfTurn ? ' until the end of this turn' : ''}${step.noAttack ? ", and it can't attack" : ''}`;
  if (step.do === 'equipTo') return `Equip ${which} ${from} to this card`;
  if (step.do === 'equipSelf') return `Equip this card to ${which} ${from}`;
  if (step.do === 'unionEquip') return `Equip this card to ${which} ${from}`;
  if (step.do === 'unionUnequip') return 'Unequip this card and Special Summon it';
  if (step.do === 'position' && step.to === 'other') return `Change the battle position of ${which} ${from}`;
  if (step.do === 'position') return `Change ${which} ${from} to ${{ set: 'face-down Defense', defense: 'Defense', attack: 'Attack', flip: 'face-up' }[step.to]} Position`;
  if (step.control) return `Take control of ${which} ${from}${step.whileFaceUp ? ' while this card is face-up on the field' : ''}${step.noAttack ? `${step.untilEndPhase ? ' until the End Phase' : ''}, but it can't attack or be Tributed` : ''}`;
  if (step.to === 'hand') return step.pick.from.some((z) => z === 'monsters' || z === 'spelltraps') ? `Return ${which} ${from} to the hand` : `Add ${which} ${from} to your hand`;
  if (step.to === 'field') return `Special Summon ${which} ${from}${step.toTheirs ? " to your opponent's field" : ''}${step.levelOnSummon ? ` (its Level goes ${step.levelOnSummon > 0 ? 'up' : 'down'} by ${Math.abs(step.levelOnSummon)})` : ''}${step.gainOnSummon && step.gainOnSummon.atk ? ` (it ${step.gainOnSummon.atk > 0 ? 'gains' : 'loses'} ${Math.abs(step.gainOnSummon.atk)} ATK)` : step.halveOnSummon ? ' (its ATK is halved)' : ''}${step.position ? ` in ${step.position === 'attack' ? 'Attack' : step.position === 'set' ? 'face-down Defense' : 'Defense'} Position` : ''}`;
  if (step.to === 'banished') return `Banish ${which} ${from}`;
  if (step.to === 'deck' && step.top) return `Place ${which} ${from} on top of the Deck`;
  if (step.to === 'deck' && step.bottom) return `Place ${which} ${from} on the bottom of the Deck`;
  if (step.to === 'deck') return `Shuffle ${which} ${from} into the Deck`;
  if (step.destroy) return `Destroy ${which} ${from}`;
  if (step.to === 'spelltraps') return `Set ${which} ${describeFrom(step.pick)}`;
  if (step.pick.from.length === 1 && step.pick.from[0] === 'hand' && step.pick.side === 'mine') return step.sends ? `Send ${which} from your hand to the graveyard` : `Discard ${which}`;
  return `Send ${which} ${from} to the graveyard`;
}

// ---- the cards a step can be used on ----
const exists = (c) => !!(c && c.exists);
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
// Whether the effect's Tributes can all be paid before any is: several Tributes in a row
// (Elemental Burst's WIND, WATER, FIRE and EARTH monster) need a different monster each. The
// first one that can't be paid ("Tribute 1 FIRE monster"), or null.
export function unpaidTribute({ mine, theirs, mainDeck = [], extraDeck = [], steps, self, source }) {
  const used = new Set();
  for (const step of steps) {
    if (!step.tribute || !step.cost || !step.pick || step.pick.self || step.pick.all) continue;
    const options = candidates({ mine, theirs, mainDeck, extraDeck, step, self, source }).filter((o) => !used.has(o.key));
    // "Tribute any number of monsters" (Virus Cannon) needs only one.
    const n = step.pick.upTo ? 1 : step.pick.n || 1;
    if (options.length < n) return describeStep(step);
    options.slice(0, n).forEach((o) => used.add(o.key));
  }
  return null;
}

// source: the card whose effect it is (self.card if not given), so a monster unaffected by it
// (Tyrant's Temper, Horus the Black Flame Dragon LV6) is left out, except to pay a cost.
export function candidates({ mine, theirs, mainDeck = [], extraDeck = [], step, self, source = self && self.card }) {
  // An effect that targets can't choose a face-up card that "can't be targeted" (Obelisk);
  // "your opponent cannot target" only stops the other player's effects. See restrictions.js.
  const targetable = (card, side) => !step.pick || !step.pick.target || canBeTargeted(card, { by: source, byOwner: side === 'mine', board: side === 'mine' ? mine : theirs, other: side === 'mine' ? theirs : mine });
  // Dimension Fortress Weapon: nothing goes from the Deck to the graveyard.
  if (step.pick && step.to === 'graveyard' && (step.pick.from || []).includes('deck') && upOnField(mine, theirs, 'Dimension Fortress Weapon')) step = { ...step, pick: { ...step.pick, from: step.pick.from.filter((z) => z !== 'deck') } };
  const pick = step.pick;
  if (!pick) return [];
  // A battle position is only for a card still on the field (Submarineroid, Kangaroo Champ after a lost battle).
  const standing = (zone) => !['position', 'negate'].includes(step.do) || zone === 'monsters' || zone === 'spelltraps';
  if (pick.self) return self && standing(self.zone) ? [{ key: 'self', card: self.card, side: self.side, zone: self.zone, index: self.index }] : [];
  if (pick.setOf && !pick.setOf.every((n) => mainDeck.some((c) => c && c.name === n))) return []; // Contact Out
  // The monster this card battled (self.battled, from findTriggers), wherever it is now; "the
  // attacking monster" (self.attacker, the attack in progress).
  if (pick.battled || pick.attacker || pick.battling) {
    const b = self && (pick.attacker ? self.attacker : pick.battling ? self.battling : self.battled);
    if (!b || !standing(b.zone)) return [];
    const board = b.side === 'mine' ? mine : theirs;
    const row = b.zone === 'monsters' ? board && board.m1 : b.zone === 'graveyard' ? board && board.graveyard : b.zone === 'banished' ? board && board.banishedZone : null; // Dimensional Inversion
    // A card that left the pile since (Infernity Avenger, Summoned from it) moves the others up.
    const at = !row || b.zone === 'monsters' || (row[b.index] && sameCopy(row[b.index], b)) ? b.index : row.findIndex((x) => x && sameCopy(x, b));
    const here = row && (b.zone === 'monsters' ? cardIn(row[at]) : row[at]);
    if (!here || !sameCopy(here, b) || (b.zone === 'monsters' && !exists(here))) return [];
    // Dice-nied: only when its Level is the number rolled.
    if (pick.filter && pick.filter.levels && !pick.filter.levels.includes(levelOf(here))) return [];
    // Slifer: "if its ATK has been reduced to 0 as a result".
    if (pick.onlyZeroAtk && !(b.zone === 'monsters' && !here.set && currentStats({ hostBoard: mine, guestBoard: theirs }, b.side === 'mine' ? 'hostBoard' : 'guestBoard', b.index).atk === 0)) return [];
    if (b.zone === 'monsters' && !step.cost && isUnaffected(here, { by: source, own: board, other: b.side === 'mine' ? theirs : mine })) return [];
    if (pick.filter && pick.filter.places && b.zone === 'monsters' && !pick.filter.places.includes(`${b.side}:${at}`)) return []; // Dark Diviner: only a stronger one
    return [{ key: `${pick.attacker ? 'attacker' : pick.battling ? 'battling' : 'battled'}:${b.zone}:${b.index}`, card: here, side: b.side, zone: b.zone, index: at }];
  }
  if (pick.equipped) {
    // As it is now: Spellbook of Life is only equipped by its own first step.
    const now = self && self.card && self.zone === 'spelltraps' && cardIn(((mine && mine.st) || [])[self.index]);
    const to = self && self.card && (self.card.equippedTo || (now && exists(now) && sameCopy(now, self.card) && now.equippedTo));
    if (!to) return [];
    for (const [side, board] of [['mine', mine], ['theirs', theirs]].filter(([side]) => pick.side === 'either' || pick.side === side)) {
      const index = ((board && board.m1) || []).findIndex((slot) => { const c = cardIn(slot); return exists(c) && sameCopy(c, to); });
      if (index >= 0) return [{ key: `${side}:monsters:${index}`, card: cardIn(board.m1[index]), side, zone: 'monsters', index }];
    }
    return [];
  }
  // "1 random card from their hand": chosen at random.
  if (pick.random) {
    const hand = [...(((pick.side === 'mine' ? mine : theirs) || {}).hand || [])].map((card, index) => ({ key: `${pick.side}:hand:${card.id}:${index}`, card, side: pick.side, zone: 'hand', index }));
    for (let i = hand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [hand[i], hand[j]] = [hand[j], hand[i]]; }
    return hand.slice(0, pick.n || 1);
  }
  const out = [];
  const sides = pick.side === 'mine' ? [['mine', mine]] : pick.side === 'theirs' ? [['theirs', theirs]] : [['mine', mine], ['theirs', theirs]];
  // Vennominon: "Cannot be Special Summoned by another Effect Monster's effect."
  const barred = (card) => step.to === 'field' && !card.exists && card.name === 'Vennominon the King of Poisonous Snakes' && !!source && /Monster/.test(source.type || '') && !sameCopy(source, card);
  const ok = (card) => matchesFilter(card, pick.filter) && !(pick.filter.faceUp && card.set) && !(pick.filter.faceDown && !card.set) && !barred(card);
  // A monster in the Spell & Trap Zone is a Spell there: Set (Artifacts, Silver Sentinel), an Equip Spell, or a Crystal Beast.
  const asSpell = (card) => (/Monster/.test(card.type || '') ? { ...card, type: 'Spell Card', frameType: 'spell', race: card.equippedTo ? 'Equip' : card.crystal ? 'Continuous' : 'Normal', attribute: undefined, level: undefined } : null);
  const okIn = (card, zone) => ok(card) || (zone === 'spelltraps' && !!asSpell(card) && ok(asSpell(card)));
  for (const zone of pick.from) {
    if (zone === 'deck' || zone === 'extraDeck') {
      (zone === 'deck' ? mainDeck : extraDeck).forEach((card, index) => { if (ok(card)) out.push({ key: `mine:${zone}:${card.id}:${index}`, card, side: 'mine', zone, index }); });
      continue;
    }
    for (const [side, board] of sides) {
      if (!board) continue;
      if (zone === 'monsters' || zone === 'spelltraps') {
        const row = board[zone === 'monsters' ? 'm1' : 'st'] || [];
        const slots = zone === 'monsters' ? SLOTS : [1, 2, 3, 4, 5, 6];
        for (const i of slots) {
          const card = cardIn(row[i]);
          if (!exists(card) || !okIn(card, zone) || !targetable(card, side)) continue;
          if (pick.filter.places && zone === 'monsters' && !pick.filter.places.includes(`${side}:${i}`)) continue;
          if (pick.filter.column && i !== (side === 'mine' ? pick.filter.column : 6 - pick.filter.column)) continue; // Blasting Fuse
          // Turbo Warrior: "cannot be targeted by the effects of Level 6 or lower monsters".
          if (pick.target && !card.set && !card.negated && source && /Monster/.test(source.type || '')) { const lv = String(card.desc || '').match(/This card cannot be targeted by the effects of Level (\d+) or lower monsters/i); if (lv && levelOf(source) > 0 && !/xyz/i.test(source.frameType || '') && levelOf(source) <= Number(lv[1])) continue; }
          if (zone === 'monsters' && !step.cost && isUnaffected(card, { by: source, own: board, other: side === 'mine' ? theirs : mine })) continue;
          if (zone === 'monsters' && step.tribute && tributeBlock(card, 'effect')) continue;
          // Change of Heart, Shien's Spy: not a monster whose control can't switch (Horus the Black Flame Dragon LV4).
          if (zone === 'monsters' && (step.control || step.give) && !controlCanSwitch(card, [mine, theirs])) continue;
          // Miracle Jurassic Egg: "While face-up on the field, this card cannot be banished."
          if (step.to === 'banished' && zone === 'monsters' && card.name === 'Miracle Jurassic Egg' && !card.set && !card.negated) continue;
          // Not the card being used, except as a Tribute (Lonefire Blossom can Tribute itself).
          // "Destroy all cards on the field" takes this card too (Black Rose Dragon, Heavy Storm).
          // "all other cards" (filter.other) never takes it.
          const exceptSelf = pick.notSelf || !!(pick.filter && pick.filter.other);
          // A face-up monster's effect can target the monster itself unless it says "other" or
          // "except this card" (Daigusto Phoenix on itself); a Spell or Trap being activated can't.
          const targetsItself = (pick.target || pick.selfToo || step.sameTarget) && !exceptSelf && zone === 'monsters' && source && /Monster/.test(source.type || '') && !step.cost;
          // A monster's own cost can be paid with the monster itself, unless it says "other"
          // (Swap Frog returns itself to the hand).
          const paysWithItself = step.cost && !exceptSelf && zone === 'monsters' && source && /Monster/.test(source.type || '');
          // Counters spread over your monsters can go on the monster itself (Tempest Magician).
          const countersItself = step.do === 'distribute' && !exceptSelf && zone === 'monsters' && source && /Monster/.test(source.type || '');
          if (self && self.zone === zone && self.side === side && self.index === i && (!step.tribute || exceptSelf) && !(pick.all && !exceptSelf) && !targetsItself && !paysWithItself && !countersItself) continue;
          out.push({ key: `${side}:${zone}:${i}`, card, side, zone, index: i });
        }
      } else {
        const list = board[zone === 'banished' ? 'banishedZone' : zone] || [];
        // The card being used, once: copies share its id, so by its place when that's known.
        const using = self && !self.uid && self.card ? self.card : self;
        const selfAt = self && self.zone === zone && self.side === side
          ? (self.index != null && list[self.index] && sameCopy(list[self.index], using) ? self.index : list.findIndex((c) => c && sameCopy(c, using))) : -1;
        list.forEach((card, index) => {
          if (!card || !ok(zone === 'graveyard' ? { ...card, inGrave: true } : card)) return;
          if (card.isToken) return; // a Token just Tributed: gone, once the server has seen it
          if (index === selfAt) return;
          out.push({ key: `${side}:${zone}:${card.id}:${index}`, card, side, zone, index });
        });
      }
    }
  }
  // Soul Exchange: "if you Tribute a monster, you must Tribute that target, as if you controlled it" (card.soulExchange
  // "player:turn", taken off at the end of the turn by top-rules.js).
  if (step.tribute && (pick.from || []).includes('monsters') && pick.side === 'mine' && !pick.all && source) {
    const row = (theirs && theirs.m1) || [], index = row.findIndex((z) => { const c = cardIn(z); return exists(c) && String(c.soulExchange || '').startsWith(`${source.user}:`); });
    const card = index >= 0 ? cardIn(row[index]) : null;
    if (card && ok(card) && !tributeBlock(card, 'effect')) {
      const option = { key: `theirs:monsters:${index}`, card, side: 'theirs', zone: 'monsters', index };
      if ((pick.n || 1) === 1 && !pick.upTo) return [option];
      out.unshift(option);
    }
  }
  // Targets are marked, for "after resolving a card effect that targets this face-up card" (Spirit Reaper).
  if (pick.target) out.forEach((o) => { o.targeted = true; });
  // "the 1 ... that has the lowest ATK": only the cards with it (ties stay, for the player to pick).
  const extreme = pick.filter && pick.filter.extreme;
  if (extreme && out.length) {
    const val = (o) => Number(o.card[extreme.stat]) || 0;
    const best = extreme.way === 'lowest' ? Math.min(...out.map(val)) : Math.max(...out.map(val));
    return out.filter((o) => val(o) === best);
  }
  return out;
}

// ---- carrying out a step that doesn't touch a Deck ----
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
// What a card keeps only while it's on the field.
const PROCEDURE_IN_BRACKETS = /Special Summoned(?: \(from your (?:hand|GY|Graveyard)\))? by (?:banishing|removing from play|Tributing|sending|discarding) [^.(]*\([^)]*\)/i;
// "This card cannot attack the turn this effect is activated" (Chaos Sorcerer, Black Luster Soldier).
const SELF_NO_ATTACK = /^This card cannot (?:declare an )?attack (?:the turn (?:this effect is activated|you activate this effect)|(?:for the rest of )?this turn)\.?$/i;
// Magical Blast: given up instead of the normal draw, from the graveyard (the duel screen asks).
export const GIVE_UP_DRAW = /During your Draw Phase, if this card is in your (?:GY|Graveyard), before you draw: You can give up your normal draw this turn, and if you do, add this card to your hand/i;
// Bad Reaction to Simochi: "any effect that would make your opponent gain Life Points inflicts the
// same amount of damage instead." gained is the LP change for the player on side (mine or theirs);
// the other side's face-up Simochi turns a gain into the same damage.
export const SIMOCHI = /any effect that would make your opponent gain LP inflicts the same amount of damage to them, instead|any effect that would make your opponent gain Life Points inflicts the same amount of damage instead|any effect of increasing your opponent's Life Points is changed to inflict the same amount of points in damage to your opponent's Life Points/i;
export function lpChange(amount, side, boards) {
  if (!(amount > 0)) return amount;
  const other = side === 'mine' ? boards.theirs : boards.mine;
  const flips = [...((other && other.m1) || []), ...((other && other.st) || [])].map(cardIn).some((c) => exists(c) && !c.set && !c.negated && SIMOCHI.test(c.desc || ''));
  return flips ? -amount : amount;
}
// Silent Swordsman LV3/LV5/LV7.
export const SPELL_SHIELD = /(?:^|\.\s+)Negate your opponent's Spell effects that target this card\./;
// Freed the Matchless General: "Negate any Spell effects that target this card, and if you do,
// destroy that Spell Card." Tyrant Dragon, Ancient Gear Engineer: "Negate any Trap effects that
// target this card (on the field), and if you do, destroy that Trap (Card)." Fushioh Richie: "...
// negate the activation and effects of all Spell and Trap Cards that target this card and destroy
// them." What a face-up monster shields itself from: { spell, trap, opponentOnly, destroy }, or null.
export const SHIELD_SENTENCE = /(?:^|\.\s+)(?:As long as this monster remains face-up on the field, )?(?:Negate (your opponent's|any) (Spell|Trap) effects that target this card(?: on the field)?(?:, and if you do, destroy (?:that|the) (?:Spell|Trap)(?: Card)?)?|negate the activation and effects of all Spell and Trap Cards that target this card and destroy them|Negate the effects of any (Spell) Card that targets this card and destroy it)\./i;
// The Archfiends: "When this card is targeted by the effect of a card controlled by your opponent,
// when resolving the effect, roll a six-sided die. If the result is 3, negate the effect and destroy
// the opponent's card." Skull Archfiend of Lightning: "Before resolving an opponent's card effect that
// targets this card, roll a six-sided die, negate the effect if you roll 1, 3, or 6, and if you do,
// destroy that card." { faces }: the die is rolled as the effect resolves.
export const DIE_SHIELD = /(?:^|\.\s+)(?:When this card is targeted by the effect of a card controlled by your opponent, when resolving the effect, roll a six-sided die\. If the result is ([\d, or]+), negate the effect and destroy the opponent's card|Before resolving an opponent's card effect that targets this card, roll a six-sided die, negate the effect if you roll ([\d, or]+), and if you do, destroy that card)\./i;
// Spirit Reaper: "After resolving a card effect that targets this face-up card, destroy this card."
export const TARGET_FRAGILE = /(?:^|\.\s+)(?:After resolving a card effect that targets this (?:face-up )?card, destroy this card|Destroy this card when it is targeted by the effect of a Spell(?:, Trap, or Effect Monster| or Trap Card))\./i;
export function targetShieldOf(card) {
  if (!card || card.negated || card.set) return null;
  const die = String(card.desc || '').match(DIE_SHIELD);
  if (die) return { spell: true, trap: true, monster: true, opponentOnly: true, destroy: true, faces: (die[1] || die[2]).match(/\d/g).map(Number) };
  // Arcana Force 0 - The Fool: its own player's effects (heads) or the opponent's (tails).
  if (card.name === 'Arcana Force 0 - The Fool') return card.arcana ? { spell: true, trap: true, monster: true, opponentOnly: card.arcana === 'tails', ownOnly: card.arcana === 'heads', destroy: true } : null;
  // Great Dezard: once it destroyed a monster by battle.
  if (card.name === 'Great Dezard') return Number(card.dezardKills) >= 1 ? { spell: true, trap: true, opponentOnly: false, destroy: true } : null;
  const m = String(card.desc || '').match(SHIELD_SENTENCE);
  if (!m) return null;
  if (m[3]) return { spell: true, trap: false, opponentOnly: false, destroy: true }; // Ryu Senshi
  if (!m[2]) return { spell: true, trap: true, opponentOnly: false, destroy: true };
  return { spell: /Spell/i.test(m[2]), trap: /Trap/i.test(m[2]), opponentOnly: /opponent/i.test(m[1]), destroy: /destroy/i.test(m[0]) };
}
// Cards that stop banishing while face-up (and not negated): [pattern, who it binds, graveyard only].
// who: 'opponent' (the opponent of the card's controller) or 'both'.
export const BANISH_LOCKS = [
  [/(?:^|\.\s+)Your opponent cannot banish cards from either player's (?:GY|Graveyard)\./, 'opponent', true],
  [/(?:^|\.\s+)Cards in the (?:GY|Graveyard) cannot be banished\./, 'both', true],
  [/(?:^|\.\s+)Your opponent cannot banish cards\./, 'opponent', false],
  [/(?:^|\.\s+)Neither player can banish cards\./, 'both', false],
];
// The name of the card that stops "mine" (the player acting) banishing from zone, or null.
// Is a face-up monster or Spell/Trap of this name, not negated, on either field?
export const upOnField = (mine, theirs, name) => [mine, theirs].some((b) => [...((b && b.m1) || []), ...((b && b.st) || [])].map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === name));
export function banishLockOf(mine, theirs, zone) {
  for (const [side, board] of [['mine', mine], ['theirs', theirs]]) {
    const cards = [...((board && board.m1) || []), ...((board && board.st) || [])].map(cardIn);
    for (const c of cards) {
      if (!exists(c) || c.set || c.negated) continue;
      for (const [re, who, gyOnly] of BANISH_LOCKS) {
        if (!re.test(c.desc || '')) continue;
        if (who === 'opponent' && side === 'mine') continue;
        if (gyOnly && zone !== 'graveyard') continue;
        return c.name;
      }
    }
  }
  return null;
}
// An effect whose cost banishes can't be activated while banishing is locked.
export function banishCostProblem(effect, mine, theirs) {
  for (const st of (effect && effect.steps) || []) {
    if (!st.cost || st.to !== 'banished' || !st.pick) continue;
    for (const zone of st.pick.from || []) {
      const lock = banishLockOf(mine, theirs, zone);
      if (lock) return `${lock}: cards can't be banished, so this cost can't be paid.`;
    }
  }
  return null;
}
// "If this card is in your GY: You can ..." and the like are used whenever the player chooses.
const UNTIMED_IF = /^If (?:this card is in your (?:hand|GY|Graveyard|Spell & Trap Zone|Monster Zone)|this card is face-up|you control|your opponent controls|you have|you do not|you don't|this card has|there (?:is|are)|all |your LP|you are|each player|both players|your opponent has|only )/i;
// Field Barrier face-up and not negated on either field.
export const FIELD_BARRIER = /^Field Spell Cards on the field cannot be destroyed\.?$/i;
const FIELD_BARRIER_UP = (boards) => ['mine', 'theirs'].some((side) => ((boards[side] && boards[side].st) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && /(?:^|\.\s+)Field Spell Cards on the field cannot be destroyed\./.test(c.desc || '')));
// Life Absorbing Machine: the Life Points you pay each turn, kept on the card (your Spell & Trap Zones or hand): { turn: total }.
export function notePaid(board, amount, turn) {
  const machine = (c) => c && c.name === 'Life Absorbing Machine';
  const st = (board && board.st) || [], hand = (board && board.hand) || [];
  if (!(amount > 0) || turn == null || !(st.some((s) => machine(cardIn(s)) && exists(cardIn(s))) || hand.some(machine))) return board;
  const add = (c) => ({ ...c, paidLog: { ...Object.fromEntries(Object.entries(c.paidLog || {}).filter(([t]) => Number(t) >= turn - 2)), [turn]: (Number((c.paidLog || {})[turn]) || 0) + amount } });
  return { ...board, st: st.map((s) => (machine(cardIn(s)) && exists(cardIn(s)) ? add(cardIn(s)) : s)), hand: hand.map((c) => (machine(c) ? add(c) : c)) };
}
export const paidLastTurn = (card, turn) => Number(((card && card.paidLog) || {})[turn - 2]) || 0;
// Time Wizard for Dark Sage: a step only when that card is in your hand or Deck (step.ifOwns).
export const ownsNow = (step, mine, mainDeck) => !step.ifOwns || [...((mine && mine.hand) || []), ...(mainDeck || [])].some((c) => c && c.name === step.ifOwns);
// High Tide on Fire Island: a step only while you control such a monster (step.ifControl), or after the last step moved a card (step.ifMoved).
export const controlsNow = (step, mine, lastMoved) => (!step.ifControl || ((mine && mine.m1) || []).map(cardIn).some((c) => exists(c) && !c.set && matchesFilter(c, step.ifControl))) && !(step.ifMoved && !lastMoved);
// What Trap of Darkness can become: the effects of a Normal Trap used without a trigger.
export const copyableEffects = (card, zone = 'spelltraps') => (card ? parseActions({ ...card, negated: undefined }).effects.filter((e) => (e.from || []).includes(zone) && !e.trigger && !e.whenText && !e.note) : []);
// Fiendish Chain, Safe Zone: this card (self, in your Spell & Trap Zones) is tied to the monster picked, on that board.
export function tieCard(mine, self, card, on, board) {
  if (!self || self.zone !== 'spelltraps' || !on || on.zone !== 'monsters') return mine;
  const st = [...((mine && mine.st) || [])], here = cardIn(st[self.index]);
  if (!exists(here) || !sameCopy(here, card)) return mine;
  st[self.index] = { ...here, equippedTo: { board, index: on.index, id: on.card.id, ...uidOf(on.card) } };
  return { ...mine, st };
}
// House Duston: as many for each side of the field, so at most half of them, and as many as both sides have room for.
export const evenSplitMost = (options, mine, theirs) => Math.min(Math.floor(options.length / 2), ...[mine, theirs].map((b) => [1, 2, 3, 4, 5].filter((i) => !exists(cardIn(((b && b.m1) || [])[i]))).length));
// A card its effect needs in your Main Deck ("You must have an "Artifact" monster in your Main Deck to activate this card").
export const deckNeedsProblem = (effect, mainDeck) => (effect && effect.deckNeeds && Array.isArray(mainDeck) && !mainDeck.some((c) => c && matchesFilter(c, effect.deckNeeds)) ? `You need ${effect.deckNeeds.named ? `a "${effect.deckNeeds.named}" card` : 'that card'} in your Main Deck to use this.` : null);
export const FIELD_ONLY = ['borrowed', 'borrowedTurn', 'geoSwap', 'takesControl', 'plantedOnce', 'ownGain', 'hitDirect', 'hitTurn', 'slewTurn', 'azureTurn', 'powerBook', 'neverAttacks', 'saving', 'parasiteOn', 'lastTurn', 'reclaimed', 'foilsMonsters', 'synchroLent', 'barrierOff', 'monarch', 'forbidden', 'genomix', 'genomixTurn', 'standInTurn', 'overrideTurns', 'bujinTurn', 'soleTargetTurn', 'quietAttackTurn', 'prisonerTurn', 'requisition', 'paidLog', 'hits', 'dezardKills', 'toDefenseTurn', 'starredBy', 'starredWas', 'onlySynchroNamed', 'controlUntilBattle', 'blessed', 'barsKind', 'capsuled', 'particled', 'fogHeld', 'souled', 'phantomed', 'souls', 'asUmi', 'asValley', 'forceTurn', 'yoriTurn', 'danceWith', 'danceTurn', 'beetle', 'passCount', 'standoff', 'frozenBy', 'beamHeld', 'reactorTurn', 'sanctuaryTurn', 'lair', 'lairFoe', 'motherTurn', 'tenken', 'arasudaTurn', 'dudBy', 'keysOf', 'glowLevel', 'wallOf', 'frameGap', 'gauntlets', 'ogres', 'ebonTurn', 'excelAtk', 'excelTwice', 'excelBurn', 'tributedOn', 'alchemyTurn', 'unhappyBy', 'optionOf', 'paybackTurn', 'kickTurn', 'mopped', 'onlySynchroFor', 'souzaTurn', 'trapproofTurn', 'boreasTurn', 'balaenTurn', 'unhurtTurn', 'breakTurn', 'onlyXyzFor', 'waveTurn', 'declaredRaces', 'fallen', 'scorpionTurn', 'reactorTurn', 'relaySoul', 'invadedBy', 'webTurn', 'puppetTurn', 'luresTurn', 'goringTurn', 'fullForceTurn', 'bornFrom', 'bambooBy', 'yolkDue', 'leoOpen', 'solemnBy', 'guardBy', 'guardTurn', 'gutsTurn', 'grownBy', 'absorbs', 'geoWard', 'wards', 'fadesDef', 'bujinTurn', 'emptyHandTurn', 'handLevel', 'effectProof', 'necroGuard', 'watchedBy', 'watchedTurn', 'attackProof', 'quietBattle', 'kindTurn', 'cannotAttack', 'coilBy', 'coilTimes', 'supplyBy', 'overdoomBy', 'pierceTurn', 'harmlessTurn', 'halfBattleTurn', 'noSynchroTurn', 'noUseTurn', 'harmless', 'controlUntilMine', 'ritualWith', 'levelByTuner', 'moreAttacks', 'stoppedBy', 'stoppedByGrave', 'cannotTribute', 'scoutedTurn', 'noPosition', 'geminiBy', 'counterOf', 'timesUsed', 'levelMine', 'tunerNow', 'dragonTurn', 'sweeps', 'arcana', 'queenBy', 'stay', 'arrived', 'harpieUntil', 'handUsed', 'answered', 'keyedBy', 'giantUsed', 'saves', 'nagaTurn', 'twiceNow', 'untargetableByAll', 'snakeTurns', 'huntedRace', 'dispelledBy', 'kindNow', 'shieldedBy', 'battledTurn', 'mustAttackTurn', 'mustAttackId', 'mustAttackBy', 'cocoonTurns', 'germTurns', 'drakTurns', 'equipCount', 'fifthCounter', 'shifted', 'xingBy', 'twiceEachBattle', 'flipSilenced', 'tiedTo', 'starredBy', 'attackedTurn', 'mirageDrew', 'orichalcosTurn', 'byOwnEffect', 'summonedBy', 'summonedFrom', 'tributes', 'nitroUsed', 'steamCloak', 'attackMonstersOnly', 'destroyDamage', 'tachyonTurn', 'mirrorWalls', 'castleStandbys', 'byBlackGarden', 'paidLp', 'magicHat', 'statChoice', 'doubleAttackTurn', 'cowboyTurn', 'nitroTurn', 'protectedOnce', 'soulExchange', 'crystal', 'armoryArm', 'gainedUntil', 'savedTurn', 'guardTurn', 'counterLoanTurn', 'battleProof', 'untargetableTurn', 'declared', 'left', 'noDirectTurn', 'gainedBattle', 'gainedPhase', 'ritualBy', 'ritualTributes', 'aCounter', 'usedFaceUp', 'positionLockUntil', 'overlaySummonedTurn', 'materialsUsed', 'chainedNoAttack', 'chainNegated', 'gainedTurn', 'gainedNext', 'setStats', 'attackTwiceTurn', 'attackExtra', 'directTurn', 'protectedTurn', 'cameBack', 'originalAtk', 'originalDef', 'statsUntilTurn', 'specialSummoned', 'tributeSummoned', 'flippedTurn', 'controlUntil', 'summonedTurn', 'noAttackTurn', 'noTributeTurn', 'levelNow', 'levelUntil', 'gained', 'geminiActive', 'onceWhileUp', 'onceWhileUpKeys', 'negated', 'endPhaseGo', 'nameAs', 'nameAsTurn', 'unionEquip', 'flipSummoned', 'noSynchroMaterial'];
// A monster whose Type or Attribute an effect changed (DNA Surgery): its printed one again.
export const printedKind = (card) => {
  if (!card || !card.kindWas) return card;
  const { kindWas, ...rest } = card;
  return { ...rest, ...kindWas };
};
const leaving = (card) => {
  const out = { ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 };
  delete out.equippedTo; delete out.setTurn; delete out.xyzMaterials; delete out.controlTaken; delete out.destroyedTurn;
  for (const key of FIELD_ONLY) delete out[key];
  delete out.gatedBy; delete out.gatedAs; delete out.gatedTo; // the same for Different Dimension Gate's
  delete out.banishedFor; // kept while the card stays banished, so it isn't one of FIELD_ONLY
  return printedKind(out);
};
// A Token's id: a number no card has (card ids are 8 digits), unique on the field.
// The turn and zone keep it apart from the other Tokens on the field.
const tokenId = (turn, side, zone) => 1e9 + ((Number(turn) || 0) % 100000) * 100 + (side === 'theirs' ? 50 : 0) + zone;
// Whether an effect's Tokens fit: the first Token step there isn't room for, in words, or null.
export function tokenRoom({ mine, theirs, steps }) {
  for (const step of steps) {
    if (step.do !== 'token') continue;
    const board = step.side === 'theirs' ? theirs : mine;
    const free = SLOTS.filter((i) => vacant(board && board.m1 && board.m1[i])).length;
    if (free < (step.asMany ? 1 : step.n)) return `${describeStep(step)} (it needs ${step.asMany ? 'a free Monster Zone' : `${step.n} free Monster Zones`})`;
  }
  return null;
}
const copy = (board) => ({
  ...board,
  m1: [...(board.m1 || [])], st: [...(board.st || [])],
  hand: [...(board.hand || [])], graveyard: [...(board.graveyard || [])], banishedZone: [...(board.banishedZone || [])],
});

// picks: the candidates chosen (all of them for an "all" step). A card from a Deck must already
// have been taken from the server; pass it with zone 'taken'.
// Returns { mine, theirs, toDeck: [{ side, card }], summoned: [names], moved: n }.
// "and make its ATK and DEF 0": the stats a step sets on the cards it summons or turns.
const zeroed = (step, turn) => (!step.zero ? {} : {
  ...(step.zero.atk ? { originalAtk: step.zero.value || 0 } : {}),
  ...(step.zero.def ? { originalDef: step.zero.value || 0 } : {}),
  ...(step.zero.thisTurn && turn ? { statsUntilTurn: turn } : {}),
});
const ROW = { monsters: 'm1', spelltraps: 'st' };
// A monster after a 'stats' step: gained (lasting), gainedTurn { turn, atk, def } or setStats
// { atk, def, turn } ("becomes"; half of its ATK now, or of its original ATK).
// A monster's ATK or DEF as the stats steps see it (equips and field cards aside).
const statNow = (card, k, when) => (Number(card[k]) || 0) + (Number(card.gained && card.gained[k]) || 0) + (card.gainedBattle && card.gainedBattle.turn === when ? Number(card.gainedBattle[k]) || 0 : 0) + (card.gainedTurn && card.gainedTurn.turn === when ? Number(card.gainedTurn[k]) || 0 : 0) + (card.gainedNext && when != null && (card.gainedNext.turn === when || card.gainedNext.turn === when - 1) ? Number(card.gainedNext[k]) || 0 : 0);
const UNTIL_MINE = { myStandby: 'standby', myEnd: 'end' };
function changeStats(card, step, turn) {
  const when = step.until ? (turn || true) : null;
  // "during that damage calculation only": card.gainedBattle (setStats.battle), counted while the
  // attack is on (stats.js) and taken off when it ends (server/src/duel.js).
  if (step.until === 'attack' && !step.set) {
    const prev = card.gainedBattle && card.gainedBattle.turn === when ? card.gainedBattle : { turn: when, atk: 0, def: 0 };
    return { ...card, gainedBattle: { turn: when, atk: (Number(prev.atk) || 0) + step.atk, def: (Number(prev.def) || 0) + step.def } };
  }
  // Number 107: "their ATK/DEF become their original ATK/DEF": every change made to it so far is gone.
  if (step.set && step.set.atk === 'original' && step.set.def === 'original') {
    const { gained, gainedTurn, gainedNext, gainedUntil, gainedPhase, gainedBattle, setStats, originalAtk, originalDef, statsUntilTurn, ...plain } = card;
    return plain;
  }
  if (step.set && step.set.atk === 'dropOwn') { const { ownGain, ...rest } = card, g = card.gained || {}; return { ...rest, gained: { ...g, atk: (Number(g.atk) || 0) - (Number(ownGain) || 0) } }; }
  // Naturia Beetle: its original ATK and DEF trade places each time, and back.
  if (step.set && step.set.atk === 'swapKept') return { ...card, originalAtk: Math.max(0, Number(card.originalDef ?? card.def) || 0), originalDef: Math.max(0, Number(card.originalAtk ?? card.atk) || 0) };
  if (step.set) {
    const now = (k) => statNow(card, k, when);
    // 'swapOriginal': Shield & Sword, "switch the original ATK and DEF": each takes the other's printed value.
    // 'swapNow': Chaos King Archfiend, the current ATK and DEF.
    const value = (k, v) => (v === 'swapNow' ? Math.max(0, now(k === 'atk' ? 'def' : 'atk')) : v === 'swapOriginal' ? Math.max(0, Number(card[k === 'atk' ? 'def' : 'atk']) || 0) : v === 'half' ? Math.ceil(now(k) / 2) : v === 'double' ? now(k) * 2 : v === 'halfOriginal' ? Math.ceil((Number(card[k]) || 0) / 2) : v === 'doubleOriginal' ? Math.max(0, Number(card[k]) || 0) * 2 : Number(v) || 0);
    const set = { ...(card.setStats || {}), turn: when, ...(step.until === 'attack' ? { battle: true } : {}), ...(step.until === 'battlePhase' ? { battlePhase: true } : {}), ...(step.until === 'next' ? { next: true } : {}), ...(UNTIL_MINE[step.until] ? { untilMine: { turn: when, who: step.who, phase: UNTIL_MINE[step.until] } } : {}) };
    for (const [k, v] of Object.entries(step.set)) set[k] = value(k, v);
    // Shrink: its original ATK changes, so what it gained counts on top (stats.js).
    if (step.original) set.original = true; else delete set.original;
    return { ...card, setStats: set };
  }
  // "until the end of the Battle Phase": card.gainedPhase, counted while the Battle Phase is on (stats.js).
  if (when && step.until === 'battlePhase') {
    const prev = card.gainedPhase && card.gainedPhase.turn === when ? card.gainedPhase : { turn: when, atk: 0, def: 0 };
    return { ...card, gainedPhase: { turn: when, atk: (Number(prev.atk) || 0) + step.atk, def: (Number(prev.def) || 0) + step.def } };
  }
  // "until your next Standby Phase": card.gainedUntil, one entry per effect (stats.js untilLive).
  if (when && UNTIL_MINE[step.until]) return { ...card, gainedUntil: [...(card.gainedUntil || []), { turn: when, who: step.who, phase: UNTIL_MINE[step.until], atk: step.atk, def: step.def }] };
  if (when && step.until === 'next') {
    const prev = card.gainedNext && card.gainedNext.turn === when ? card.gainedNext : { turn: when, atk: 0, def: 0 };
    return { ...card, gainedNext: { turn: when, atk: (Number(prev.atk) || 0) + step.atk, def: (Number(prev.def) || 0) + step.def } };
  }
  if (when) {
    const prev = card.gainedTurn && card.gainedTurn.turn === when ? card.gainedTurn : { turn: when, atk: 0, def: 0 };
    return { ...card, gainedTurn: { turn: when, atk: (Number(prev.atk) || 0) + step.atk, def: (Number(prev.def) || 0) + step.def } };
  }
  const gained = { atk: 0, def: 0, ...(card.gained || {}) };
  // Satellite Cannon, Ape Fighter: what its own effect gave it, to take off again (set.atk 'dropOwn').
  if (step.ownGain) return { ...card, ownGain: (Number(card.ownGain) || 0) + step.atk, gained: { ...gained, atk: (Number(gained.atk) || 0) + step.atk } };
  return { ...card, gained: { ...gained, atk: (Number(gained.atk) || 0) + step.atk, def: (Number(gained.def) || 0) + step.def } };
}
// The face-up card of yours with the most counters: { side, row, index } or null.
function mostCounters(board, side = 'mine', best = null, named = null, kind = null) {
  for (const row of ['m1', 'st']) (board[row] || []).forEach((slot, index) => {
    const c = cardIn(slot);
    if (exists(c) && !c.set && (!named || c.name === named) && countersOf(c, kind) > 0 && (!best || c.counters > best.n)) best = { side, row, index, n: Number(c.counters) };
  });
  return best;
}
// Why an effect's counter costs can't be paid ("This card has 1 counter; it needs 3."), or null.
// Magical Citadel of Endymion: once per turn, your card's counter cost can be paid with its counters
// (card.counterLoanTurn: the turn it did). Its zone, or null.
export function counterLoan(mine, n, turn, selfId) {
  const i = ((mine && mine.st) || []).findIndex((slot) => { const c = cardIn(slot); return exists(c) && !c.set && !c.negated && !isIt(c, selfId) && c.name === 'Magical Citadel of Endymion' && (turn == null || c.counterLoanTurn !== turn) && (Number(c.counters) || 0) >= n; });
  return i >= 0 ? i : null;
}
export function counterProblem({ mine, theirs, steps, self, turn }) {
  const card = self && self.card;
  const has = Number(card && card.counters) || 0;
  for (const step of steps || []) {
    if ((step.do === 'needCounters' || (step.do === 'uncounter' && step.from === 'self')) && has < (step.n === 'any' ? 1 : step.n)
      && !(step.do === 'uncounter' && step.n !== 'any' && counterLoan(mine, step.n, turn, copyKey(card)) != null)) {
      return `${card ? card.name : 'This card'} has ${has === 0 ? 'no counters' : has === 1 ? '1 counter' : `${has} counters`}; this needs ${step.n}.`;
    }
    if (step.do === 'uncounter' && (step.from === 'field' || step.from === 'any')) {
      let total = 0;
      // A named card ("from a "Magical Citadel of Endymion" you control"): one of them has to have them all.
      if (step.named) {
        for (const row of ['m1', 'st']) for (const slot of (mine && mine[row]) || []) { const c = cardIn(slot); if (exists(c) && !c.set && c.name === step.named) total = Math.max(total, Number(c.counters) || 0); }
        if (total < step.n) return `You need a face-up "${step.named}" with ${step.n} counters (yours ${total === 0 ? 'has none' : `has ${total}`}).`;
        continue;
      }
      for (const b of step.from === 'any' ? [mine, theirs] : [mine]) for (const row of ['m1', 'st']) for (const slot of (b && b[row]) || []) { const c = cardIn(slot); if (exists(c) && !c.set) total += countersOf(c, step.kind); }
      const kind = step.kind ? `${step.kind === 'A' ? 'A-' : `${step.kind} `}Counter` : 'counter';
      if (total < step.n) return `${step.from === 'any' ? 'The cards on the field' : 'Your cards'} have ${total === 0 ? `no ${kind}s` : total === 1 ? `1 ${kind}` : `${total} ${kind}s`}; this needs ${step.n}.`;
    }
  }
  return null;
}

const ONLY_ON_FIELD = new Set(['position', 'negate', 'protect', 'unaffected', 'attackDirect', 'attackTwice', 'noAttackWhile']);
const PILES_TO = new Set(['hand', 'graveyard', 'banished', 'deck', 'extraDeck', 'field']);

// Ninjitsu Art of Shadow Sealing: the Monster Zone a banished monster goes back to.
const gatedZone = (picks, card, boardNames) => { const p = (picks || []).find((x) => x.card && sameCopy(x.card, card)); return p && p.zone === 'monsters' ? { gatedTo: { board: boardNames[p.side], index: p.index } } : {}; };
// boardNames: { mine, theirs } ('hostBoard' / 'guestBoard'), for what an equip is tied to.
export function applyStep({ mine, theirs, step, picks, me, opponent, position, turn, self, boardNames, phase }) {
  if (step.do === 'comeBack') {
    const id = (self && (self.id || (self.card && self.card.id))) || null;
    const grave = [...((mine && mine.graveyard) || [])];
    const i = id != null ? grave.map((c) => c && c.id).lastIndexOf(id) : -1;
    if (i < 0) return { mine, theirs, moved: 0 };
    grave[i] = { ...grave[i], comesBack: { when: step.when, afterTurn: turn || 0, owner: grave[i].user || me, position: step.position || 'attack' } };
    return { mine: { ...mine, graveyard: grave }, theirs, moved: 1 };
  }
  // Silent Swordsman: "Negate your opponent's Spell effects that target this card." Your Spell's
  // effect does nothing to it (the other picks go ahead).
  if (step.pick && step.pick.target && self && self.card && (picks || []).length && !step.cost && !step.shieldsChecked) {
    const isSpell = /Spell/.test(self.card.type || '');
    const kind = isSpell ? 'spell' : /Trap/.test(self.card.type || '') ? 'trap' : 'monster';
    const at = (p) => cardIn(((p.side === 'theirs' ? theirs : mine).m1 || [])[p.index]) || {};
    const shieldFor = (p) => {
      if (p.zone !== 'monsters') return null;
      const c = at(p);
      if (p.side === 'theirs' && isSpell && SPELL_SHIELD.test(c.desc || '') && !c.negated && !c.set) return { destroy: false, words: 'Spell' };
      // Cyber Phoenix: "While this card is in Attack Position, negate any Spell/Trap effects that target 1 Machine monster you control (and no other cards)".
      if ((isSpell || kind === 'trap') && picks.length === 1 && !c.set && c.race === 'Machine' && ((p.side === 'theirs' ? theirs : mine).m1 || []).map(cardIn).some((g) => exists(g) && !g.set && !g.negated && !g.defensePosition && /While this card is in Attack Position, negate any Spell\/Trap effects that target 1 Machine monster you control/i.test(g.desc || ''))) return { destroy: false, words: isSpell ? 'Spell' : 'Trap' };
      // Confronting the "C", Summoned by its own effect: "unaffected by monster effects that target this card".
      if (kind === 'monster' && c.foilsMonsters && exists(c) && !c.set && !c.negated && !sameCopy(c, self.card)) return { destroy: false, words: 'monster' };
      const shields = [targetShieldOf(c)];
      // Darkbishop Archfiend: the same die for every "Archfiend" monster on its side.
      if (p.side === 'theirs' && exists(c) && !c.set && matchesFilter(c, { kind: 'monster', named: 'Archfiend' })) {
        const bishop = ((theirs && theirs.m1) || []).map(cardIn).find((g) => exists(g) && !g.set && !g.negated && g.name === 'Darkbishop Archfiend');
        if (bishop) shields.push({ spell: true, trap: true, monster: true, opponentOnly: true, destroy: true, faces: [1, 3, 6], by: bishop.name });
      }
      let missed = null;
      for (const sh of shields) {
        if (!sh || !sh[kind] || (sh.opponentOnly && p.side !== 'theirs') || (sh.ownOnly && p.side !== 'mine')) continue;
        if (!sh.faces) return { destroy: sh.destroy, words: isSpell ? 'Spell' : kind === 'trap' ? 'Trap' : 'monster' };
        const roll = 1 + Math.floor(Math.random() * 6), name = sh.by || c.name;
        if (sh.faces.includes(roll)) return { destroy: true, words: '', roll, name };
        missed = { pass: true, roll, name };
      }
      return missed;
    };
    const checked = picks.map((p) => [p, shieldFor(p)]).filter(([, sh]) => sh);
    const rolledOnly = checked.filter(([, sh]) => sh.pass);
    const shielded = checked.filter(([, sh]) => !sh.pass);
    const fragile = picks.filter((p) => p.zone === 'monsters' && !shielded.some(([s]) => s === p) && (() => { const c = at(p); return exists(c) && !c.negated && !c.set && TARGET_FRAGILE.test(c.desc || ''); })());
    if (checked.length || fragile.length) {
      const rest = applyStep({ mine, theirs, step: { ...step, shieldsChecked: true }, picks: picks.filter((p) => !shielded.some(([s]) => s === p)), me, opponent, position, turn, self, boardNames });
      const lines = [...rolledOnly.map(([, sh]) => `${sh.name} rolled a ${sh.roll}: the effect goes ahead.`),
        ...shielded.map(([p, sh]) => (sh.roll ? `${sh.name} rolled a ${sh.roll}: it negates the effect and destroys ${self.card.name}.` : `${at(p).name} negates ${sh.words} effects that target it${sh.destroy ? `, and destroys ${self.card.name}` : ''}.`))];
      // "and if you do, destroy that Spell Card": a Continuous or Equip one left on the field goes.
      let out = rest;
      // The Archfiends destroy the opponent's monster too.
      if (shielded.some(([, sh]) => sh.destroy) && (self.zone === 'spelltraps' || self.zone === 'monsters')) {
        const row = self.zone === 'spelltraps' ? 'st' : 'm1';
        const list = [...((out.mine && out.mine[row]) || [])];
        const i = list.findIndex((slot) => { const c = cardIn(slot); return exists(c) && sameCopy(c, self.card); });
        if (i >= 0) { const c = cardIn(list[i]); list[i] = { card: { exists: false } }; out = { ...out, mine: { ...out.mine, [row]: list, graveyard: [...(out.mine.graveyard || []), { ...leaving(c), exists: false, set: false }] } }; }
      }
      // Spirit Reaper: destroyed once the effect has resolved, if it is still on the field.
      for (const p of fragile) {
        const side = p.side === 'theirs' ? 'theirs' : 'mine';
        const b = out[side];
        const i = ((b && b.m1) || []).findIndex((slot) => { const c = cardIn(slot); return exists(c) && sameCopy(c, p.card); });
        if (i < 0) continue;
        const c = cardIn(b.m1[i]);
        const m1 = [...b.m1]; m1[i] = { card: { defenseMode: false, exists: false } };
        out = { ...out, [side]: { ...b, m1, graveyard: [...(b.graveyard || []), { ...leaving(c), exists: false, set: false, destroyedTurn: turn != null ? turn : true }] } };
        lines.push(`${c.name} is destroyed: it was targeted.`);
      }
      return { ...out, replaced: [...(out.replaced || []), ...lines] };
    }
  }
  const boards = { mine: copy(mine), theirs: copy(theirs) };
  if (TOP_STEPS.includes(step.do)) return applyTopStep({ boards, step, picks: picks || [], me, opponent, turn, self, leaving, boardNames });
  const ownerSide = (card, fallback) => (card.user === me ? 'mine' : card.user === opponent ? 'theirs' : fallback);
  const toDeck = [];
  const result = { toDeck, summoned: [], placed: [], moved: 0, full: false };
  // Counters (counters.js): on this card, up to its maximum, or taken off it (or off the card of
  // yours with the most, for "from your field").
  // A Trap monster: this face-up Trap moves to a free Monster Zone as a monster with the printed
  // stats (card.trapMonster keeps what it was; server/src/rules.js applyTrapMonsterRule turns it
  // back into a Trap once it leaves the field).
  if (step.do === 'trapMonster') {
    const here = self && self.zone === 'spelltraps' ? cardIn(boards.mine.st[self.index]) : null;
    if (!here || !exists(here) || !sameCopy(here, self)) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const free = boards.mine.m1.findIndex((slot, i) => i >= 1 && i <= 5 && !exists(cardIn(slot)));
    if (free < 0) return { mine: boards.mine, theirs: boards.theirs, ...result, full: true, blocked: 'No Monster Zone is free.' };
    // Copy Knight: the name and Level of the monster just Normal Summoned.
    const like = step.likeSummoned && self.battled ? cardIn((boards[self.battled.side] || boards.mine).m1[self.battled.index]) : null;
    if (step.likeSummoned && !exists(like)) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const t = like ? { ...step.stats, level: Number(like.levelNow ?? like.level) || step.stats.level } : step.stats;
    const was = { ...(like ? { name: here.name } : {}), type: here.type, frameType: here.frameType, race: here.race, attribute: here.attribute, level: here.level, atk: here.atk, def: here.def };
    boards.mine.st[self.index] = emptySlot();
    const monster = { ...here, ...(like ? { name: like.name } : {}), trapMonster: was, type: step.normal ? (t.tuner ? 'Normal Tuner Monster' : 'Normal Monster') : (t.tuner ? 'Tuner Monster' : 'Effect Monster'),
      frameType: step.normal ? 'normal' : 'effect', race: t.race, attribute: t.attribute, level: t.level, atk: t.atk, def: t.def,
      exists: true, set: false, defensePosition: !!step.defense, specialSummoned: true, ...(turn ? { summonedTurn: turn } : {}) };
    boards.mine.m1[free] = monster;
    result.summoned.push({ index: free, card: monster });
    result.moved++;
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Barian's Force: a material off the chosen monster goes under the monster just Summoned.
  if (step.do === 'stealMaterial') {
    const p = (picks || [])[0];
    const from = p && p.zone === 'monsters' ? cardIn(boards[p.side].m1[p.index]) : null;
    const at = boards.mine.m1.findIndex((slot) => { const c = cardIn(slot); return exists(c) && isIt(c, step.toId); });
    if (!exists(from) || !(from.xyzMaterials || []).length || at < 0) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const mats = [...from.xyzMaterials];
    const got = mats.shift();
    boards[p.side].m1[p.index] = { ...from, xyzMaterials: mats };
    const to = cardIn(boards.mine.m1[at]);
    boards.mine.m1[at] = { ...to, xyzMaterials: [...(to.xyzMaterials || []), got] };
    result.moved = 1;
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // This card itself: another name until the End Phase (Cyber Dragon Zwei), or the Type or
  // Attribute declared for it (DNA Surgery: applyDeclaredRule in lasting-rules.js uses it).
  if (step.do === 'nameAs' || step.do === 'keepDeclared') {
    const row = self && ROW[self.zone];
    const here = row ? cardIn(boards.mine[row][self.index]) : null;
    if (here && exists(here) && here.id === (self.id != null ? self.id : self.card && self.card.id)) {
      boards.mine[row][self.index] = step.do === 'nameAs' ? { ...here, nameAs: step.name, ...(turn ? { nameAsTurn: turn } : {}) } : step.also ? { ...here, declaredRaces: [...new Set([...(here.declaredRaces || []), step.value])] } : { ...here, declared: { [step.what]: step.value } };
      result.moved = 1;
    }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // "This card cannot attack the turn this effect is activated" (Black Luster Soldier - Envoy of the Beginning).
  // Golden Ladybug: shown to the other player for the rest of the turn (the duel screen draws it face-up).
  if (step.do === 'show') {
    if (step.what === 'self' && self) boards.mine.hand = (boards.mine.hand || []).map((c) => (c && sameCopy(c, self) ? { ...c, revealedTurn: turn } : c));
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  if (step.do === 'selfNoAttack') {
    const here = self && self.zone === 'monsters' ? cardIn(boards.mine.m1[self.index]) : null;
    if (here && exists(here) && sameCopy(here, self) && turn) boards.mine.m1[self.index] = { ...here, noAttackTurn: turn };
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  if (step.do === 'counter' || step.do === 'uncounter' || step.do === 'needCounters') {
    if (step.do === 'needCounters' || (step.do === 'counter' && counterBlocker(boards.theirs))) return { mine: boards.mine, theirs: boards.theirs, ...result };
    if (step.do === 'uncounter' && (step.from === 'field' || step.from === 'any')) {
      // Off the card with the most (of either player's, for "anywhere on the field"), unless the
      // player chose one (picks).
      let left = step.every ? Infinity : step.n;
      const chosen = (picks || []).map((p) => ({ side: p.side, row: ROW[p.zone], index: p.index })).filter((p) => p.row);
      const next = () => {
        while (chosen.length) { const p = chosen.shift(); const c = cardIn(boards[p.side][p.row][p.index]); if (exists(c) && countersOf(c, step.kind) > 0) return { ...p, n: Number(c.counters) }; }
        return step.from === 'any' ? mostCounters(boards.theirs, 'theirs', mostCounters(boards.mine, 'mine', null, null, step.kind), null, step.kind) : mostCounters(boards.mine, 'mine', null, step.named || null, step.kind);
      };
      for (let best = next(); left > 0 && best; best = next()) {
        const here = cardIn(boards[best.side][best.row][best.index]);
        const take = Math.min(left, best.n);
        boards[best.side][best.row][best.index] = { ...here, counters: best.n - take };
        left -= take;
        result.moved += take;
      }
      return { mine: boards.mine, theirs: boards.theirs, ...result };
    }
    // On the cards chosen (Apprentice Magician), up to each one's maximum.
    if (step.do === 'counter' && step.pick) {
      for (const p of picks || []) {
        const row = ROW[p.zone];
        const card = row && cardIn(boards[p.side][row][p.index]);
        if (!exists(card)) continue;
        const have = Number(card.counters) || 0;
        const counters = have + Math.max(0, Math.min(step.n, maxCounters(card) - have));
        boards[p.side][row][p.index] = { ...withCounters(card, counters, step.kind), ...(step.shield ? { counterShield: true } : {}) };
        result.moved += counters - have;
      }
      return { mine: boards.mine, theirs: boards.theirs, ...result };
    }
    const at = self && ROW[self.zone] ? { side: self.side || 'mine', row: ROW[self.zone], index: self.index } : null;
    const here = at && cardIn(boards[at.side][at.row][at.index]);
    if (!exists(here)) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const have = Number(here.counters) || 0;
    const loan = step.do === 'uncounter' && step.n !== 'any' && at.side === 'mine' && (step.loan || have < step.n) ? counterLoan(boards.mine, step.n, turn, copyKey(here)) : null;
    if (loan != null) {
      const c = cardIn(boards.mine.st[loan]);
      boards.mine.st[loan] = { ...c, counters: Number(c.counters) - step.n, ...(turn ? { counterLoanTurn: turn } : {}) };
      result.moved = step.n;
      return { mine: boards.mine, theirs: boards.theirs, ...result };
    }
    const n = step.do === 'counter' && step.per ? step.n * countOf(step.per, { mine: boards.mine, theirs: boards.theirs, self: here }) : step.n;
    const counters = step.do === 'counter' ? have + Math.max(0, Math.min(n, maxCounters(here) - have)) : Math.max(0, have - n);
    boards[at.side][at.row][at.index] = { ...here, counters };
    result.moved = Math.abs(counters - have);
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Remind the player of something they keep to (Evilswarm Exciton Knight's "no further damage").
  if (step.do === 'remind') return { mine: boards.mine, theirs: boards.theirs, ...result };
  // Owner's Seal: every monster goes back to its owner's field (or their graveyard, with no room).
  if (step.do === 'returnControl') {
    for (const [side, otherSide, owner] of [['mine', 'theirs', opponent], ['theirs', 'mine', me]]) {
      for (const i of SLOTS) {
        const here = cardIn(boards[side].m1[i]);
        if (!exists(here) || !here.user || here.user !== owner) continue;
        boards[side].m1[i] = emptySlot();
        const { controlTaken, controlUntil, controlBy, equippedTo, ...back } = here;
        const free = SLOTS.find((k) => vacant(boards[otherSide].m1[k]));
        if (free) boards[otherSide].m1[free] = { ...back, exists: true };
        else boards[otherSide].graveyard.push(leaving(here));
        result.moved++;
      }
    }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Attach the picked monster to this card as material (Number 101: Silent Honor ARK).
  // Overlay Regen: this card goes under the chosen Xyz Monster (either side).
  if (step.do === 'attach' && step.attachSelf) {
    const p = (picks || [])[0];
    const own = self && self.card;
    if (!p || !own || p.zone !== 'monsters') return { mine: boards.mine, theirs: boards.theirs, ...result };
    const b = boards[p.side];
    const host = cardIn(b.m1[p.index]);
    if (!exists(host) || !sameCopy(host, p.card)) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const row = self.zone === 'spelltraps' ? 'st' : self.zone === 'monsters' ? 'm1' : null;
    if (row) { const i = (boards.mine[row] || []).findIndex((slot) => { const c = cardIn(slot); return exists(c) && sameCopy(c, own); }); if (i >= 0) boards.mine[row][i] = { card: { exists: false } }; }
    else for (const pile of ['hand', 'graveyard']) { const i = (boards.mine[pile] || []).findIndex((c) => c && sameCopy(c, own)); if (i >= 0) { boards.mine[pile].splice(i, 1); break; } }
    b.m1[p.index] = { ...host, xyzMaterials: [...(host.xyzMaterials || []), { ...leaving(own), user: own.user || me }] };
    result.moved += 1;
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  if (step.do === 'attach') {
    const onto = step.attachToLast ? step.host && { ...step.host.card, zone: 'monsters', index: step.host.index } : self;
    const zone = onto && onto.zone === 'monsters' ? onto.index : null;
    const slot0 = zone != null ? boards.mine.m1[zone] : null;
    const host = slot0 && slot0.card ? slot0.card : slot0;
    if (!host || !host.exists || (onto.id != null && !sameCopy(host, onto))) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const mats = [...(host.xyzMaterials || [])];
    for (const p of picks) {
      // From your hand or graveyard (Number 47, Dyson Sphere).
      // Number C5: Chaos Chimera Dragon takes one from either graveyard.
      if ((p.zone === 'hand' && p.side === 'mine') || p.zone === 'graveyard') {
        const pile = boards[p.side][p.zone] || [];
        const i = pile.findIndex((c) => c && sameCopy(c, p.card));
        if (i < 0) continue;
        const [card] = pile.splice(i, 1);
        mats.push({ ...leaving(card), user: card.user || (p.side === 'mine' ? me : opponent) });
        result.moved += 1;
        continue;
      }
      if (p.zone !== 'monsters') continue;
      const b = boards[p.side];
      const slot = b.m1[p.index];
      const here = slot && slot.card ? slot.card : slot;
      if (!here || !here.exists || !sameCopy(here, p.card) || (p.side === 'mine' && p.index === zone)) continue;
      b.m1[p.index] = { card: { defenseMode: false, exists: false } };
      for (const mat of here.xyzMaterials || []) boards[ownerSide(mat, p.side)].graveyard.push(leaving(mat));
      mats.push({ ...leaving(here), user: here.user || (p.side === 'mine' ? me : opponent) });
      result.moved += 1;
    }
    boards.mine.m1[zone] = { ...host, xyzMaterials: mats };
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Tokens: new monsters in the free Monster Zones of that side (tokenRoom says whether they fit).
  if (step.do === 'token') {
    const side = step.side === 'theirs' ? 'theirs' : 'mine';
    const owner = side === 'mine' ? me : opponent;
    const free = SLOTS.filter((i) => vacant(boards[side].m1[i]));
    const most = step.upToCount ? Math.min(step.n, countOf(step.upToCount, { mine: boards.mine, theirs: boards.theirs, self: self && self.card })) : step.n;
    free.slice(0, most).forEach((i) => {
      const t = step.token;
      boards[side].m1[i] = {
        id: tokenId(turn, side, i), name: t.name, type: 'Token Monster', frameType: 'token', isToken: true,
        race: t.race, attribute: t.attribute, level: t.level, atk: t.atk, def: t.def, desc: t.desc || '',
        card_images: [{ image_url: '', image_url_small: '' }],
        exists: true, set: false, defensePosition: step.position === 'defense' || (!step.position && position === 'defense'),
        specialSummoned: true, summonedTurn: turn, ...(owner ? { user: owner } : {}), ...(step.noTributeSummon ? { noTributeSummon: step.noTributeSummon } : {}),
        ...(step.noTributeSummonTurn && turn ? { noTributeSummonTurn: turn } : {}), ...(step.bornFrom ? { bornFrom: step.bornFrom } : {}), ...(step.keysOf ? { keysOf: step.keysOf } : {}), ...(step.optionOf && self && self.card ? { optionOf: copyKey(self.card) } : {}), ...(step.optionOfMarked ? { optionOf: copyKey((mine.m1 || []).map(cardIn).find((c) => exists(c) && c[step.optionOfMarked]) || {}) } : {}), ...(step.noAttack ? { chainedNoAttack: step.noAttack } : {}), ...(step.noSynchroMaterial ? { noSynchroMaterial: true } : {}), ...(step.destroyDamage ? { destroyDamage: step.destroyDamage } : {}), ...(step.destroyDamageFoe ? { destroyDamageFoe: step.destroyDamageFoe } : {}), ...(step.endPhase && turn ? { endPhaseGo: { kind: step.endPhase, turn } } : {}),
      };
      result.summoned.push(t.name);
      result.placed.push({ index: i, id: boards[side].m1[i].id });
    });
    result.moved = Math.min(most, free.length);
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  if (step.do === 'noAttackTurn') {
    for (const p of picks.filter((x) => x.zone === 'monsters')) {
      const here = cardIn(boards[p.side].m1[p.index]);
      if (exists(here) && turn) { boards[p.side].m1[p.index] = { ...here, [step.direct ? 'noDirectTurn' : 'noAttackTurn']: turn }; result.moved++; }
    }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // ATK/DEF changes on the chosen monsters, or on this card.
  if (step.do === 'stats') {
    const at = step.pick ? picks.filter((p) => p.zone === 'monsters').map((p) => ({ side: p.side, index: p.index }))
      : self && self.zone === 'monsters' ? [{ side: self.side || 'mine', index: self.index }] : [];
    let lost = 0;
    for (const t of at) {
      const here = cardIn(boards[t.side].m1[t.index]);
      if (!exists(here) || here.set) continue;
      const when = step.until ? (turn || true) : null;
      const before = statNow(here, 'atk', when);
      // "it gains ATK equal to its current DEF": the amount from the card itself (with its current stats).
      const k = step.perOwn === 'materials' ? (here.xyzMaterials || []).length : step.perOwn === 'synchroMaterials' ? (here.materialsUsed || []).length : step.perOwn === 'level' ? Number(here.levelNow || here.level) || 0 : 1;
      if (step.perOwn) { boards[t.side].m1[t.index] = changeStats(here, { ...step, perOwn: undefined, atk: (step.atk || 0) * k, def: (step.def || 0) * k, who: me }, turn); result.moved++; continue; }
      const own = step.equal && step.equal.of === 'same' ? resolveEqual(step, step.equal.original ? here : { ...here, atk: statNow(here, 'atk', when), def: statNow(here, 'def', when) }) : step;
      boards[t.side].m1[t.index] = changeStats(here, { ...own, who: me }, turn);
      // Spellbook of Power: each monster it destroys by battle this turn lets its player search (top-rules.js).
      if (step.powerBook) boards[t.side].m1[t.index] = { ...boards[t.side].m1[t.index], powerBook: { turn, user: me, id: self && self.card ? copyKey(self.card) : null } };
      lost += Math.max(0, before - Math.ceil(before / 2));
      result.moved++;
    }
    // "and this card gains the same amount of ATK" (Elemental HERO Gaia).
    if (step.selfGainsLost && lost && self && self.zone === 'monsters') {
      const side = self.side || 'mine';
      const me = cardIn(boards[side].m1[self.index]);
      if (exists(me) && !me.set) boards[side].m1[self.index] = changeStats(me, { atk: lost, def: 0, until: step.until }, turn);
    }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // picks: the monsters whose ATK (or DEF) is added up; self: where this card is.
  if (step.do === 'gain') {
    const total = picks.reduce((n, p) => n + (Number(p.card && p.card[step.totalOf]) || 0), 0);
    const at = self && self.zone === 'monsters' ? self : null;
    const here = at && cardIn(boards[at.side || 'mine'].m1[at.index]);
    if (!exists(here) || here.set || !total) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const gained = { atk: 0, def: 0, ...(here.gained || {}) };
    gained[step.stat] += total;
    boards[at.side || 'mine'].m1[at.index] = { ...here, gained };
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Photon Satellite, Tannhauser Gate: each Level becomes theirs added together (combine 'withSelf': this card too).
  if (step.do === 'level' && step.combine) {
    const at = [...picks.map((p) => ({ side: p.side, index: p.index })), ...(step.combine === 'withSelf' && self && self.zone === 'monsters' ? [{ side: self.side || 'mine', index: self.index }] : [])].filter((p) => { const c = cardIn(boards[p.side].m1[p.index]); return exists(c) && !c.set && levelOf(c) > 0; });
    if (at.length < 2) return { mine: boards.mine, theirs: boards.theirs, ...result };
    const sum = at.reduce((n, p) => n + levelOf(cardIn(boards[p.side].m1[p.index])), 0);
    for (const p of at) { boards[p.side].m1[p.index] = { ...cardIn(boards[p.side].m1[p.index]), levelNow: sum }; result.moved++; }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Card handlers write a Level change for the turn as until: 'turn' (Tragoedia), the reader as untilEndPhase.
  if (step.do === 'level' && step.until === 'turn' && !step.untilEndPhase) step = { ...step, untilEndPhase: true };
  if (step.do === 'level' && step.by) {
    for (const p of picks) {
      // Star Blast: a monster in the hand, which keeps the Level once it's Summoned.
      if (p && p.zone === 'hand') {
        const at = (boards[p.side].hand || []).findIndex((c) => c && sameCopy(c, p.card)), held = boards[p.side].hand[at];
        if (!held || !levelOf(held)) continue;
        boards[p.side].hand = boards[p.side].hand.map((c, i) => (i === at ? { ...held, levelNow: Math.max(1, levelOf(held) + step.by), ...(turn ? { handLevel: turn } : {}), ...(step.untilEndPhase ? { levelUntil: turn || true } : {}) } : c));
        result.moved++;
        continue;
      }
      const here = p && cardIn(boards[p.side].m1[p.index]);
      if (!exists(here) || here.set || !levelOf(here)) continue;
      boards[p.side].m1[p.index] = { ...here, levelNow: Math.min(step.levelCap ? Math.max(step.levelCap, levelOf(here)) : Infinity, Math.max(1, levelOf(here) + step.by * (step.perPicked ? picks.length : 1))), ...(step.untilEndPhase ? { levelUntil: turn || true } : {}) };
      result.moved++;
    }
    // The step after counts the same cards (its ATK for each discard).
    if (step.movedBefore != null) result.moved = step.movedBefore;
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  if (step.do === 'level' && step.set) {
    for (const p of picks) {
      // Level Conversion Lab: a monster in the hand, which keeps the Level once it's Summoned.
      if (p && p.zone === 'hand') {
        const at = (boards[p.side].hand || []).findIndex((c) => c && sameCopy(c, p.card)), held = boards[p.side].hand[at];
        if (!held) continue;
        boards[p.side].hand = boards[p.side].hand.map((c, i) => (i === at ? { ...held, levelNow: step.set, ...(turn ? { handLevel: turn } : {}), ...(step.untilEndPhase ? { levelUntil: turn || true } : {}) } : c));
        result.moved++;
        continue;
      }
      const here = p && cardIn(boards[p.side].m1[p.index]);
      if (!exists(here) || here.set) continue;
      boards[p.side].m1[p.index] = { ...here, levelNow: step.set, ...(step.untilEndPhase ? { levelUntil: turn || true } : {}) };
      result.moved++;
    }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  if (step.do === 'level') {
    const chosen = picks[0] && cardIn(boards[picks[0].side].m1[picks[0].index]);
    const level = chosen && levelOf(chosen);
    if (!level) return { mine: boards.mine, theirs: boards.theirs, ...result };
    for (const side of ['mine', 'theirs']) {
      boards[side].m1 = boards[side].m1.map((slot) => {
        const here = cardIn(slot);
        if (!exists(here) || here.set || !matchesFilter(here, step.of)) return slot;
        result.moved++;
        return { ...here, levelNow: level, levelUntil: turn || true };
      });
    }
    return { mine: boards.mine, theirs: boards.theirs, ...result };
  }
  // Rank-Up-Magic: the target leaves its zone for under the monster coming out (step.onto).
  let under = null;
  if (step.onto && picks.length) {
    const b = boards[step.onto.side];
    const here = b && cardIn(b.m1[step.onto.index]);
    if (!exists(here) || !sameCopy(here, step.onto)) return { mine: boards.mine, theirs: boards.theirs, ...result, blocked: "The targeted Xyz Monster isn't there any more." };
    b.m1[step.onto.index] = emptySlot();
    under = [...(here.xyzMaterials || []), { ...leaving(here), user: here.user || me }];
  }
  // Admiration of the Thousands: the targets leave the graveyards for under it.
  if (step.graveUnder && picks.length) {
    under = [];
    for (const g of step.graveUnder) {
      const b = boards[g.side], i = (b.graveyard || []).findIndex((c) => c && isIt(c, g.key));
      if (i < 0) continue;
      under.push({ ...b.graveyard[i], user: b.graveyard[i].user || (g.side === 'mine' ? me : opponent) });
      b.graveyard = b.graveyard.filter((_, k) => k !== i);
    }
    if (!under.length) return { mine: boards.mine, theirs: boards.theirs, ...result, blocked: "The targeted Xyz Monsters aren't in the graveyards any more." };
  }
  // Take every picked card out first (indexes in lists shift, so by id, last first).
  const guards = new Set(), turned = new Set();
  const taken = [];
  const sorted = [...picks].sort((a, b) => b.index - a.index);
  for (const p of sorted) {
    const b = boards[p.side];
    let card = p.card;
    // These change a card where it stands. One that has left the field since (destroyed in the battle the effect
    // follows: Submarineroid, Wattsquirrel) stays where it is now.
    if (ONLY_ON_FIELD.has(step.do) && !['monsters', 'spelltraps'].includes(p.zone) && !PILES_TO.has(step.to)) continue;
    // Kycoo, Necrovalley, Chaos Hunter, Imperial Iron Wall: banishing is locked.
    if (step.to === 'banished' && p.zone !== 'taken') {
      const lock = banishLockOf(boards.mine, boards.theirs, p.zone);
      if (lock) { (result.replaced = result.replaced || []).push(`${(card && card.name) || 'That card'} can't be banished (${lock}).`); continue; }
    }
    // Transmigration Break: banished in place of going back to the Deck from a graveyard.
    if (step.to === 'deck' && p.zone === 'graveyard' && upOnField(boards.mine, boards.theirs, 'Transmigration Break')) turned.add(copyKey(card));
    // Nopenguin: the same for a card a "Penguin" card would return from the field to the hand.
    if (step.to === 'hand' && ['monsters', 'spelltraps'].includes(p.zone) && /Penguin/.test((self && self.card && self.card.name) || '') && upOnField(boards.mine, boards.theirs, 'Nopenguin')) turned.add(copyKey(card));
    // G.B. Hunter: cards on the field stay out of the Deck.
    if (step.to === 'deck' && ['monsters', 'spelltraps'].includes(p.zone) && upOnField(boards.mine, boards.theirs, 'G.B. Hunter')) { (result.replaced = result.replaced || []).push(`${(card && card.name) || 'That card'} can't be returned to the Deck (G.B. Hunter).`); continue; }
    if (p.zone === 'monsters' || p.zone === 'spelltraps') {
      const row = p.zone === 'monsters' ? b.m1 : b.st;
      const here = cardIn(row[p.index]);
      if (!exists(here)) continue;
      card = here;
      if (step.do === 'equipSelf') {
        // This card, wherever it is, to your Spell & Trap Zone, equipped to the monster chosen.
        if (p.zone !== 'monsters' || here.set || !self) continue;
        const to = { ...(boardNames ? { board: boardNames[p.side] } : {}), index: p.index, id: here.id };
        if (self.zone === 'spelltraps') {
          const own = cardIn(boards.mine.st[self.index]);
          if (!exists(own) || !sameCopy(own, self)) { result.blocked = "This card isn't in your Spell & Trap Zone any more."; continue; }
          boards.mine.st[self.index] = { ...own, set: false, equippedTo: to };
          result.moved++;
          continue;
        }
        const zone = [1, 2, 3, 4, 5].find((i) => vacant(boards.mine.st[i]));
        if (!zone) { result.blocked = 'Your Spell & Trap Zones are full.'; continue; }
        let own = null;
        if (self.zone === 'monsters') { own = cardIn(boards.mine.m1[self.index]); if (exists(own) && sameCopy(own, self) && !(p.side === 'mine' && p.index === self.index)) boards.mine.m1[self.index] = emptySlot(); else own = null; }
        else if (self.zone === 'hand' || self.zone === 'graveyard') { const i = boards.mine[self.zone].findIndex((c, k) => c && sameCopy(c, self) && (k === self.index || (boards.mine[self.zone][self.index] || {}).id !== self.id)); if (i >= 0) own = boards.mine[self.zone].splice(i, 1)[0]; }
        // Dragunity Javelin, banished instead of going to the Graveyard.
        else if (self.zone === 'banished') { const i = (boards.mine.banishedZone || []).findIndex((c) => c && sameCopy(c, self)); if (i >= 0) own = boards.mine.banishedZone.splice(i, 1)[0]; }
        if (!own) { result.blocked = "This card isn't there any more."; continue; }
        for (const mat of own.xyzMaterials || []) boards[ownerSide(mat, 'mine')].graveyard.push(leaving(mat));
        boards.mine.st[zone] = { ...leaving(own), exists: true, set: false, defensePosition: false, user: own.user || me, ...(step.union ? { unionEquip: true } : {}), equippedTo: to };
        result.moved++;
        continue;
      }
      if (step.do === 'unionEquip') {
        // A Union: this card (in your Monster Zone) goes to your Spell & Trap Zone, equipped to the pick.
        const holder = self && self.zone === 'monsters' ? cardIn(boards.mine.m1[self.index]) : null;
        const zone = [1, 2, 3, 4, 5].find((i) => vacant(boards.mine.st[i]));
        if (!exists(holder) || !sameCopy(holder, self)) { result.blocked = 'Only this card on the field can do this.'; continue; }
        if (p.side !== 'mine' || sameCopy(here, holder)) continue;
        if (!zone) { result.blocked = 'Your Spell & Trap Zones are full.'; continue; }
        boards.mine.m1[self.index] = emptySlot();
        const { equippedTo, specialSummoned, summonedTurn, ...kept } = holder;
        boards.mine.st[zone] = { ...kept, exists: true, set: false, defensePosition: false, unionEquip: true,
          equippedTo: { ...(boardNames ? { board: boardNames.mine } : {}), index: p.index, id: here.id, ...uidOf(here) } };
        result.moved++;
        continue;
      }
      if (step.do === 'unionUnequip') {
        // Unequipped: back to a Monster Zone, face-up in Attack Position, as a Special Summon.
        if (p.zone !== 'spelltraps' || !here.unionEquip) { result.blocked = 'This card is not equipped to a monster.'; continue; }
        const zone = [1, 2, 3, 4, 5].find((i) => vacant(boards.mine.m1[i]));
        if (!zone) { result.blocked = 'Your Monster Zones are full.'; continue; }
        row[p.index] = emptySlot();
        const { equippedTo, unionEquip, ...kept } = here;
        boards.mine.m1[zone] = { ...kept, exists: true, set: false, defensePosition: step.position === 'defense', specialSummoned: true, ...(turn ? { summonedTurn: turn } : {}) };
        result.placed.push({ index: zone, id: here.id, ...uidOf(here) });
        result.moved++;
        continue;
      }
      if (step.do === 'equipTo') {
        // Only one at a time: not while this card already has a monster equipped this way.
        const holder = step.host ? (exists(cardIn(boards.mine.m1[step.host.index])) && sameCopy(cardIn(boards.mine.m1[step.host.index]), step.host) ? step.host : null) : self && self.zone === 'monsters' ? self : null;
        const already = step.max1 && holder && (boards.mine.st || []).some((z) => { const c = cardIn(z); return exists(c) && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, holder); });
        const zone = [1, 2, 3, 4, 5].find((i) => vacant(boards.mine.st[i]));
        if (!holder || already) { result.blocked = already ? 'This card already has a monster equipped.' : 'Only a monster on the field can do this.'; continue; }
        row[p.index] = emptySlot();
        for (const mat of here.xyzMaterials || []) boards[ownerSide(mat, p.side)].graveyard.push(leaving(mat));
        const { xyzMaterials, equippedTo, controlTaken, controlUntil, controlBy, ...kept } = here;
        if (!zone) { result.full = true; boards[ownerSide(here, p.side)].graveyard.push(leaving(kept)); continue; }
        boards.mine.st[zone] = { ...kept, exists: true, set: false, defensePosition: false, ...(step.union ? { unionEquip: true } : { equipMonster: true }), user: here.user || (p.side === 'mine' ? me : opponent),
          equippedTo: { ...(boardNames ? { board: boardNames.mine } : {}), index: holder.index, id: holder.id, ...uidOf(holder.uid ? holder : holder.card) } };
        result.moved++;
        continue;
      }
      if (step.do === 'protect') {
        if ((here.set && !step.anyFace) || p.zone !== 'monsters') continue;
        row[p.index] = { ...here, protectedTurn: { turn: turn || true, ...(step.battlePhase ? { battlePhase: true } : {}), ...(step.byOpponent ? { byOpponent: true } : {}), ...(step.untilNext && turn ? { to: turn + 1 } : {}), battle: !!step.battle, effects: !!step.effects } };
        result.moved++;
        continue;
      }
      if (step.do === 'attackDirect') {
        if (here.set || p.zone !== 'monsters') continue;
        row[p.index] = { ...here, directTurn: turn || true };
        result.moved++;
        continue;
      }
      if (step.do === 'attackTwice') {
        if (here.set || p.zone !== 'monsters') continue;
        row[p.index] = { ...here, attackTwiceTurn: turn || true, ...(step.extraOfLast ? { attackExtra: Math.max(1, Number(step.extra) || 1) } : {}), ...(step.extraSet != null ? { attackExtra: step.extraSet } : {}), ...(step.monstersOnly ? { attackMonstersOnly: turn || true } : {}),
          // DZW - Chimera Clad: "a second attack on the same monster" (read in restrictions.js, as Great Poseidon Beetle's is).
          ...(step.sameTarget && self && self.battled ? { beetle: { turn, n: 0, at: copyKey(self.battled) } } : {}) };
        result.moved++;
        continue;
      }
      if (step.do === 'noAttackWhile' || (step.do === 'negate' && step.noAttack && !here.set && p.zone === 'monsters')) {
        if (here.set || p.zone !== 'monsters') continue;
        if (step.do === 'negate') {
          row[p.index] = { ...here, negated: step.untilEndOfTurn ? turn || true : true, chainNegated: true, chainedNoAttack: (self && self.card && self.card.name) || 'a card effect' };
          result.moved++;
          continue;
        }
        // Prevention Star is equipped to another monster: this one is only held by it.
        if (step.apart) { row[p.index] = { ...here, starredBy: self && self.card ? copyKey(self.card) : null }; result.moved++; continue; }
        row[p.index] = { ...here, chainedNoAttack: (self && self.card && self.card.name) || 'a card effect' };
        result.moved++;
        continue;
      }
      // Forbidden Lance: "it is unaffected by the effects of other Spells/Traps" this turn
      // (card.unaffectedTurn, read by isUnaffected in restrictions.js).
      if (step.do === 'unaffected') {
        if (here.set) continue;
        row[p.index] = { ...here, unaffectedTurn: { turn: step.stays ? true : turn || true, kinds: step.kinds, except: self && self.card ? self.card.id : null } };
        result.moved++;
        continue;
      }
      if (step.do === 'negate') {
        if (here.set || here.effectProof) continue;
        // turns: 1, "until the end of your opponent's turn" (Tiger King).
        row[p.index] = { ...here, negated: step.untilEndOfTurn ? (turn ? turn + (step.turns || 0) : true) : true };
        result.moved++;
        continue;
      }
      if (step.do === 'position') {
        // Raging Cloudian: "It cannot be changed to Defense Position by a card effect".
        if (here.fogHeld && !here.defensePosition && ['defense', 'set', 'other'].includes(step.to)) continue;
        const turned = { ...here };
        // Face-down, a Gemini Monster is a Normal Monster again.
        if (step.to === 'set') Object.assign(turned, { set: true, defensePosition: true, ...(here.geminiActive ? { geminiActive: false } : {}) });
        if (step.to === 'defense') Object.assign(turned, { set: false, defensePosition: true });
        if (step.to === 'attack') Object.assign(turned, { set: false, defensePosition: false, ...(step.noFlip && here.set ? { flipSilenced: turn || true } : {}) });
        if (step.to === 'other') Object.assign(turned, here.set ? { set: false, defensePosition: false, ...(step.noFlip ? { flipSilenced: turn || true } : {}) } : { defensePosition: !here.defensePosition });
        if (step.to === 'set' && turn) turned.setTurn = turn;
        Object.assign(turned, zeroed(step, turn));
        row[p.index] = turned;
        result.moved++;
        continue;
      }
      // Reaper of the Cards, De-Spell: a Set card is revealed, and destroyed only if it's that kind.
      if (step.onlyKind && !matchesFilter(here, { kind: step.onlyKind })) {
        (result.replaced = result.replaced || []).push(`${here.name} was revealed: it isn't a ${step.onlyKind === 'spell' ? 'Spell' : 'Trap'}, so it stays.`);
        continue;
      }
      if (step.destroy && p.zone === 'spelltraps' && !here.set && !here.negated && turn && here.orichalcosTurn !== turn && /(?:^|\.\s+)Once per turn, this card cannot be destroyed by card effects\./i.test(here.desc || '')) {
        row[p.index] = { ...here, orichalcosTurn: turn };
        (result.replaced = result.replaced || []).push(`${here.name} isn't destroyed: once per turn, card effects can't destroy it.`);
        continue;
      }
      // Stardust Spark Dragon: "once during this turn, it cannot be destroyed by battle or card effects".
      if (step.destroy && here.protectedOnce && here.protectedOnce === turn && here.battleSavedTurn !== turn) {
        row[p.index] = { ...here, protectedOnce: null };
        (result.replaced = result.replaced || []).push(`${here.name} isn't destroyed this once.`);
        continue;
      }
      // "If this card would be destroyed, ... instead" (substitutes.js): it stays, and its
      // substitute goes instead.
      // Field Barrier: "Field Spell Cards on the field cannot be destroyed."
      if (step.destroy && /Spell/.test(here.type || '') && here.race === 'Field' && FIELD_BARRIER_UP(boards)) {
        (result.replaced = result.replaced || []).push(`${here.name} can't be destroyed (Field Barrier).`);
        continue;
      }
      // Fake Trap was destroyed instead of that player's Trap Cards.
      if (step.destroy && step.sparesTraps && p.side === 'theirs' && p.zone === 'spelltraps' && /Trap/.test(here.type || '')) { (result.replaced = result.replaced || []).push(`${here.set ? 'A Set card' : here.name} isn't destroyed (Fake Trap).`); continue; }
      if (step.destroy && p.zone === 'spelltraps' && !here.set && spellTrapProof(here, [boards.mine, boards.theirs])) { (result.replaced = result.replaced || []).push(`${here.name} can't be destroyed by card effects.`); continue; }
      if (step.destroy && p.zone === 'monsters' && effectProof(here, { boards: p.side === 'theirs' ? [boards.theirs, boards.mine] : [boards.mine, boards.theirs], opponent: p.side === 'theirs', spellTrap: !!(self && self.card && /Spell|Trap/.test(self.card.type || '')) })) {
        (result.replaced = result.replaced || []).push(`${here.name} can't be destroyed by card effects.`);
        continue;
      }
      // Protections written on a card or two (shields.js).
      if (step.destroy) {
        const shield = shieldFor(here, { cause: 'effect', zone: p.zone, own: boards[p.side], other: boards[p.side === 'mine' ? 'theirs' : 'mine'], turn, by: self && self.card, byOpponent: p.side === 'theirs', targeted: !!(step.pick && step.pick.target) });
        if (shield) {
          if (shield.once) row[p.index] = markSaved(here, turn);
          (result.replaced = result.replaced || []).push(`${here.name} isn't destroyed${shield.by ? ` (${shield.by})` : ''}.`);
          continue;
        }
      }
      if (step.destroy && here.protectedTurn && here.protectedTurn.effects && (here.protectedTurn.turn === true || !turn || here.protectedTurn.turn === turn || here.protectedTurn.to === turn)
        && !(here.protectedTurn.battlePhase && phase && phase !== 'battle') && !(here.protectedTurn.byOpponent && p.side === 'mine')) {
        (result.replaced = result.replaced || []).push(`${here.name} can't be destroyed by card effects this turn.`);
        continue;
      }
      if (step.destroy && step.to === 'graveyard') {
        const line = replaceDestruction(boards, { board: p.side, zone: p.zone, index: p.index }, ownerSide, leaving, { turn, guards, count: picks.length, phase, byOpponent: p.side === 'theirs' });
        if (line) { (result.replaced = result.replaced || []).push(line); continue; }
      }
      row[p.index] = emptySlot();
      // Ojama Trio's Tokens: "each time 1 is destroyed, its controller takes 300 damage".
      if (step.destroy && here.isToken && here.destroyDamage) {
        b.lifePoints = Math.max(0, (Number(b.lifePoints) || 0) - here.destroyDamage);
        (result.replaced = result.replaced || []).push(`${here.name} was destroyed: its controller takes ${here.destroyDamage} damage.`);
      }
      // An Xyz Monster's materials go to the graveyard with it (they stay with a monster that
      // only changes control).
      if (!step.control && !step.give) for (const mat of here.xyzMaterials || []) boards[ownerSide(mat, p.side)].graveyard.push(leaving(mat));
    } else if (p.zone !== 'taken') {
      if (step.do === 'equipTo' && step.host) { const h = cardIn(boards[step.host.theirs ? 'theirs' : 'mine'].m1[step.host.index]); if (!exists(h) || !sameCopy(h, step.host)) { result.blocked = 'That monster is no longer there.'; continue; } }
      if (step.do === 'equipTo' && !step.host && !(self && self.zone === 'monsters' && exists(cardIn(boards.mine.m1[self.index])))) { result.blocked = 'Only a monster on the field can do this.'; continue; }
      const list = b[p.zone === 'banished' ? 'banishedZone' : p.zone];
      const i = list.findIndex((c, k) => c && sameCopy(c, p.card) && (k === p.index || !sameCopy(list[p.index], p.card)));
      if (i < 0) continue;
      card = list.splice(i, 1)[0];
    }
    taken.push({ card, side: p.zone === 'taken' ? 'mine' : p.side, zone: p.zone });
  }
  for (const { card, side, zone: from } of taken.reverse()) {
    const owner = ownerSide(card, side);
    // No free zone for it: it stays in the pile it was in (Cyber Network, with more monsters than zones).
    const stay = () => { result.full = true; const pile = { graveyard: 'graveyard', banished: 'banishedZone', hand: 'hand' }[from]; if (pile) boards[side][pile].push(card); else boards[owner].graveyard.push(leaving(card)); };
    if (step.do === 'equipTo') {
      // From the GY or banished cards (Sea Lancer): to your Spell & Trap Zone, equipped to this card.
      const zone = [1, 2, 3, 4, 5].find((i) => vacant(boards.mine.st[i]));
      if (!zone) { stay(); continue; }
      boards.mine.st[zone] = { ...leaving(card), exists: true, set: false, defensePosition: false, ...(/Spell|Trap/.test(card.type || '') ? {} : step.union ? { unionEquip: true } : { equipMonster: true }), user: card.user || (side === 'mine' ? me : opponent),
        // (host.theirs: a monster the opponent controls, for Masked Beast Des Gardius.)
        equippedTo: { ...(boardNames ? { board: step.host && step.host.theirs ? boardNames.theirs : boardNames.mine } : {}), ...(step.host ? { ...step.host, theirs: undefined } : { index: self.index, id: self.id, ...uidOf(self.uid ? self : self.card) }) } };
      result.moved++;
      continue;
    }
    if (turned.has(copyKey(card)) && !card.isToken) { boards[owner].banishedZone.push(leaving(card)); (result.replaced = result.replaced || []).push(`${card.name} was banished instead (${step.to === 'hand' ? 'Nopenguin' : 'Transmigration Break'}).`); result.moved++; continue; }
    if (step.to === 'hand') {
      const was = picks.find((p) => p.card && sameCopy(p.card, card));
      const zone = was && (was.zone === 'taken' ? 'deck' : was.zone);
      // "Add 1 "Spellbook" card": the other player is shown a card that had to match something
      // (server/src/duel.js names it). "Add 1 card", and excavated cards, have an empty filter.
      const shown = zone === 'deck' && step.pick && Object.keys(step.pick.filter || {}).length > 0;
      boards[owner].hand.push({ ...leaving(card), ...(turn && (zone === 'deck' || zone === 'graveyard') ? { addedFrom: { zone, turn, ...(shown ? { shown: true } : {}), ...(self && self.card && self.card.name ? { by: { name: self.card.name, type: self.card.type, race: self.card.race } } : {}) } } : {}) });
    }
    else if (step.to === 'graveyard') boards[owner].graveyard.push({ ...(step.destroy && card.exists !== false ? { ...leaving(card), destroyedTurn: turn || true } : leaving(card)), ...(step.tribute && turn ? { tributedOn: turn } : {}), ...(step.sentMark ? { [step.sentMark]: true } : {}), ...(turn && self && self.card && self.card.name ? { sentBy: { name: self.card.name, type: self.card.type, race: self.card.race, turn, ...(step.sends ? { sent: true } : {}) } } : {}) });
    else if (step.to === 'banished') boards[owner].banishedZone.push({ ...leaving(card), ...(turn && self && self.card && self.card.name ? { sentBy: { name: self.card.name, type: self.card.type, race: self.card.race, turn } } : {}), ...(step.gated && self ? { ...(step.gated === 'zone' && boardNames ? gatedZone(picks, card, boardNames) : {}), gatedBy: copyKey(self.card || self), gatedAs: card.set ? 'set' : card.defensePosition ? 'defense' : 'attack' } : {}), ...(step.holds && self && self.card ? { banishedFor: copyKey(self.card) } : {}), ...(step.sentMark ? { [step.sentMark]: true } : {}), ...(step.faceDown ? { set: true } : {}), ...(step.backAtTheirEnd && turn ? { backTurn: turn + 1 } : {}), ...(step.returnAt === 'secondStandby' && turn ? { returnsToHand: { turn: turn + 4 } } : {}),
      ...(step.comesBack ? { comesBack: { when: step.comesBack.when, afterTurn: turn || 0, owner: card.user || me, position: step.comesBack.keepPosition && card.defensePosition ? 'defense' : 'attack' } } : {}) });
    else if (step.to === 'deck') { if (!card.isToken) toDeck.push({ side: owner, card: leaving(card), ...(step.top ? { top: true } : {}), ...(step.bottom || (step.askEnd && !step.top) ? { bottom: true } : {}) }); }
    else if (step.to === 'spelltraps') {
      // Set face-down in your Spell & Trap Zone (no room: it stays in your hand).
      const zone = [1, 2, 3, 4, 5].find((i) => vacant(boards.mine.st[i]));
      if (!zone) { boards[owner].hand.push(leaving(card)); continue; }
      boards.mine.st[zone] = { ...leaving(card), exists: true, set: true, ...(turn ? { setTurn: turn } : {}), user: card.user || me,
        ...(step.endPhase && turn ? { endPhaseGo: { kind: step.endPhase, turn: step.endPhaseTurn === 'yourNext' ? turn + 2 : step.endPhaseTurn === 'next' ? turn + 1 : turn } } : {}) };
    }
    else if (step.to === 'field' && step.give) {
      // Shien's Spy: your monster goes to your opponent's field until the End Phase.
      const zone = SLOTS.find((i) => vacant(boards.theirs.m1[i]));
      if (!zone) { const was = picks.find((p) => p.card && sameCopy(p.card, card)); if (was) boards.mine.m1[was.index] = card; continue; }
      const { equippedTo, ...kept } = card;
      boards.theirs.m1[zone] = { ...kept, exists: true, user: card.user || me, controlTaken: true, ...(step.directWhenTaken ? { directTurn: turn || true } : {}), ...(step.banishOnLeave ? { banishWhenLeaves: true } : {}), ...(step.untilEndPhase || step.untilMyEnd ? { controlUntil: turn || true } : {}), ...(step.untilMyEnd ? { controlUntilMine: true } : {}) };
      result.moved++;
    }
    // Number 32: Shark Drake: a monster from a graveyard to your opponent's field.
    else if (step.to === 'field' && step.toTheirs) {
      // Space-Time Police: a Spell or Trap is Set in its owner's Spell & Trap Zone.
      if (/Spell|Trap/.test(card.type || '')) {
        const at = SLOTS.find((i) => vacant(boards.theirs.st[i]));
        if (!at) { stay(); continue; }
        boards.theirs.st[at] = { ...leaving(card), exists: true, set: true, defensePosition: false, user: card.user || opponent, ...(turn ? { setTurn: turn } : {}) };
        result.moved++;
        continue;
      }
      const zone = SLOTS.find((i) => vacant(boards.theirs.m1[i]));
      if (!zone) { stay(); continue; }
      boards.theirs.m1[zone] = { ...leaving(card), exists: true, set: step.position === 'set', defensePosition: ['defense', 'set'].includes(step.position), user: card.user || opponent, specialSummoned: true, ...(turn ? { summonedTurn: turn } : {}), ...(step.gainOnSummon ? { gained: { ...step.gainOnSummon } } : {}), ...(step.markOnSummon && typeof step.markOnSummon === 'object' ? step.markOnSummon : {}) };
      if (step.tiedTo && self) boards.theirs.m1[zone] = { ...boards.theirs.m1[zone], tiedTo: { id: self.id != null ? self.id : self.card && self.card.id, to: step.tiedTo } };
      if (step.levelOnSummon) boards.theirs.m1[zone] = { ...boards.theirs.m1[zone], levelNow: levelOf(card) + step.levelOnSummon };
      result.summoned.push(card.name);
      result.moved++;
      continue;
    }
    else if (step.to === 'field') {
      const zone = SLOTS.find((i) => vacant(boards.mine.m1[i]));
      if (!zone) { stay(); continue; }
      if (step.control) {
        const { equippedTo, ...kept } = card;
        const whileId = step.whileFaceUp && self && copyKey(self.card || self);
        boards.mine.m1[zone] = { ...kept, exists: true, user: card.user || opponent, controlTaken: true, ...(step.directWhenTaken ? { directTurn: turn || true } : {}), ...(step.banishOnLeave ? { banishWhenLeaves: true } : {}), ...(step.untilEndPhase || step.untilMyEnd ? { controlUntil: turn || true } : {}), ...(step.untilMyEnd ? { controlUntilMine: true } : {}), ...(whileId != null ? { controlWhile: whileId } : {}), ...(step.noAttack && turn ? { noAttackTurn: turn } : {}), ...(step.noTribute && turn ? { noTributeTurn: turn } : {}) };
        result.placed.push({ index: zone, id: card.id, ...uidOf(card) });
        result.moved++;
        continue;
      }
      const pos = step.position || position || 'attack';
      // Put on the field by an effect: a Special Summon (the Dragon Rulers go back in the End Phase).
      // From the Extra Deck, with what a Fusion Summon put on it: its materials (De-Fusion) and Power Bond's ATK.
      const made = from === 'taken' ? { ...(card.materialsUsed ? { materialsUsed: card.materialsUsed } : {}), ...(card.gained ? { gained: card.gained } : {}) } : {};
      boards.mine.m1[zone] = { ...leaving(card), ...made, exists: true, ...(step.neverAttacks ? { neverAttacks: true } : {}), set: pos === 'set', defensePosition: pos === 'defense' || pos === 'set', ...(pos === 'set' && turn ? { setTurn: turn } : {}), user: card.user || me, specialSummoned: true, ...(step.banishOnLeave ? { banishWhenLeaves: true } : {}), ...(step.negateSummoned ? { negated: true } : {}), ...(step.noSynchroMaterial ? { noSynchroMaterial: true } : {}), ...(step.levelPlus ? { levelNow: Math.max(1, levelOf(card) + step.levelPlus) } : {}), ...zeroed(step, turn) };
      // "..., but destroy it during the End Phase" (Emergency Teleport, Flash Fusion): marked for the server's End Phase rule.
      if (step.endPhase && turn) boards.mine.m1[zone] = { ...boards.mine.m1[zone], endPhaseGo: { kind: step.endPhase, turn: step.endPhaseTurn === 'yourNext' ? turn + 2 : step.endPhaseTurn === 'next' ? turn + 1 : turn } };
      // Rope of Life: "and if you do, it gains 800 ATK"; Celestial Transformation: "That monster's ATK is halved".
      if (step.gainOnSummon) boards.mine.m1[zone] = { ...boards.mine.m1[zone], gained: { ...step.gainOnSummon } };
      // Genex Ally Axel: "The ATK of that monster is doubled".
      if (step.doubleOnSummon) boards.mine.m1[zone] = { ...boards.mine.m1[zone], gained: { atk: Math.max(0, Number(card.atk) || 0), def: 0 } };
      // Geargiagear: "and increase their Levels by 1".
      if (step.levelOnSummon) boards.mine.m1[zone] = { ...boards.mine.m1[zone], levelNow: levelOf(card) + step.levelOnSummon };
      // How it was Summoned, for effects that ask (shared/moments.js): by its own effect, or by which card's.
      { const src = self && (self.card || (self.name ? self : null)); const own = step.pick && step.pick.self;
        const was = picks.find((p) => p.card && sameCopy(p.card, card));
        boards.mine.m1[zone] = { ...boards.mine.m1[zone], ...(own ? { byOwnEffect: turn || true } : src && src.name ? { summonedBy: step.summonAs || { name: src.name, type: src.type, race: src.race } } : {}), ...(was ? { summonedFrom: was.from || (was.zone === 'taken' ? (step.pick && step.pick.from.includes('extraDeck') && /Fusion|Synchro|XYZ/i.test(card.type || '') ? 'extraDeck' : 'deck') : own && self && self.zone !== 'monsters' ? self.zone : was.zone) } : {}) }; }
      if (step.noSynchroEver) boards.mine.m1[zone] = { ...boards.mine.m1[zone], noSynchroTurn: 1e6 }; // Chaos Goddess: for good
      if (step.noSynchroNow && turn) boards.mine.m1[zone] = { ...boards.mine.m1[zone], noSynchroTurn: turn };
      if (step.markOnSummon) boards.mine.m1[zone] = { ...boards.mine.m1[zone], ...(typeof step.markOnSummon === 'string' ? { [step.markOnSummon]: true } : Object.fromEntries(Object.entries(step.markOnSummon).map(([k, v]) => [k, v === 'self' && self && self.card ? copyKey(self.card) : v]))) };
      // Gladiator Beast Darius, Kinka-byo: it goes to the Deck, or is banished, once this card leaves the field.
      if (step.tiedTo && self) boards.mine.m1[zone] = { ...boards.mine.m1[zone], tiedTo: { id: self.id != null ? self.id : self.card && self.card.id, to: step.tiedTo } };
      if (step.halveOnSummon) boards.mine.m1[zone] = { ...boards.mine.m1[zone], setStats: { turn: null, atk: Math.ceil(Math.max(0, Number(card.atk) || 0) / 2), ...(step.halveOnSummon === 'both' ? { def: Math.ceil(Math.max(0, Number(card.def) || 0) / 2) } : {}) } };
      if (under) { boards.mine.m1[zone] = { ...boards.mine.m1[zone], xyzMaterials: under }; under = null; }
      // Dark Fusion: "Your opponent cannot target it with card effects this turn."
      if (step.battleProof) boards.mine.m1[zone] = { ...boards.mine.m1[zone], battleProof: (self && self.card && self.card.name) || 'a card effect' };
      if (step.effectProof) boards.mine.m1[zone] = { ...boards.mine.m1[zone], effectProof: true }; // Vehicroid Connection Zone
      if (step.untargetable) boards.mine.m1[zone] = { ...boards.mine.m1[zone], untargetableTurn: turn || true };
      // A new mark each time it's put on the field: the server can tell it left and came back even when
      // both reach it in one update (shared/copies.js stampStays).
      if (card.uid) boards.mine.m1[zone] = { ...boards.mine.m1[zone], arrived: newUid() };
      result.summoned.push(card.name);
      result.placed.push({ index: zone, id: card.id, ...uidOf(card) });
    }
    result.moved++;
  }
  return { mine: boards.mine, theirs: boards.theirs, ...result };
}

// After a Normal or Quick-Play Spell, or a Normal Trap, resolves, it goes to the graveyard.
// Swords of Revealing Light: "After this card's activation, it remains on the field" (countdowns.js takes it off).
export const leavesAfterUse = (card) => !!card && !/\bit remains on the field\b|\bremains face-up on the field after activation\b/i.test(card.desc || '') && ((/Spell/.test(card.type || '') && ['Normal', 'Quick-Play', 'Ritual'].includes(card.race)) || (/Trap/.test(card.type || '') && ['Normal', 'Counter'].includes(card.race)));

// Why a Summon procedure's condition (effect.needs) isn't met now, or null.
export function needsProblem(effect, mine) {
  const need = effect && effect.needs;
  if (!need) return null;
  if (need.onlyInHand) {
    const n = ((mine && mine.hand) || []).filter(Boolean).length;
    return n === 1 ? null : `It needs ${need.text}; you have ${n} cards in your hand.`;
  }
  const onField = need.zone === 'fieldAndGraveyard' ? ['m1', 'st'].flatMap((row) => ((mine && mine[row]) || []).map((slot) => (slot && slot.card ? slot.card : slot)).filter((c) => c && c.exists && !c.set)) : [];
  const pile = [...((mine && mine.graveyard) || []).map((c) => c && { ...c, inGrave: true }), ...onField];
  const fit = pile.filter((c) => c && matchesFilter(c, need.filter));
  const n = need.distinct ? new Set(fit.map((c) => c.name)).size : fit.length;
  if (need.exactly ? n === need.n : n >= need.n) return null;
  return `It needs ${need.text}; you have ${n}.`;
}

// A step whose number is "up to the number of X you control" (pick.countOf): the same step with
// that number now (face-up cards in your Monster and Spell & Trap Zones).
// Every monster on the field with its current ATK and DEF: [{ side, index, card, atk, def }].
function liveMonsters(mine, theirs) {
  const room = { hostBoard: mine || {}, guestBoard: theirs || {} };
  return [['mine', mine, 'hostBoard'], ['theirs', theirs, 'guestBoard']].flatMap(([side, b, key]) => SLOTS.map((index) => ({ side, index, card: cardIn(((b && b.m1) || [])[index]) }))
    .filter((m) => exists(m.card)).map((m) => { const st = m.card.set ? m.card : currentStats(room, key, m.index); return { ...m, atk: Number(st.atk) || 0, def: Number(st.def) || 0 }; }));
}
// Picks whose cards depend on the board as it is now:
//   aboveSelf / belowSelfNow  monsters whose current ATK is higher / lower than this card's
//   fillZones                 as many as fit in your Monster Zones ("as many as possible")
//   listedByLast              a monster named in the text of the card before (Level Up!)
//   nameHasLast               its name includes that card's name (Assault Mode Activate)
//   levelOverLast: n          its Level is that card's plus n (Insect Imitation)
//   notNameOfBattled          not the name of the monster this is about (Return of the Monarchs)
//   equippedMonsters          monsters with an Equip Card (Eternal Rest)
//   kindOfLast                the Type and Attribute of the card before (Transmodify)
//   levelLastPlusSelf         its Level is that card's plus this card's (Blackwing - Vayu)
//   defMaxOfSelf              DEF up to this card's current ATK (Throwstone Unit)
//   usedForSelf               a monster this card was Tribute Summoned with (Spawn Alligator)
//   killerNow                 a monster that destroyed another by battle this turn (Laevateinn)
//   ritualUsed                as many as the monsters used for this card's Ritual Summon
//   nonTunersUsed             as many as the non-Tuners used for this card's Synchro Summon (Junk Destroyer)
//   atkSumOf: name            ATK up to the combined ATK of the monsters with that name
//   inColumn                  your opponent's cards in this card's column
//   countMark: key            as many as this card's mark says (Mirage of Nightmare)
//   countEquips               as many as the Equip Cards on this card (Vylon Soldier)
//   copies: n                 a monster with n copies in that Graveyard (Symbol of Heritage)
//   downTo: n                 as many as that hand holds over n (Mist Valley Windmaster)
//   levelMaxLastPlusSelf      its Level is at most that card's plus this card's (Unibird)
//   levelSumOfLast            its Level is the total of the cards of the steps before (Psychic Feel Zone)
const PICK_NOW = ['newest', 'fill', 'notLevelOfSelf', 'levelOverTheirs', 'atkToTheirLp', 'rankMaxOfBattled', 'usableSpell', 'sameRankAsLast', 'nJudged', 'paidThisTurn', 'copyable', 'nReturned', 'tuckedBySelf', 'turnedDefense', 'heldBySelf', 'wearsNamed', 'wornBySelf', 'unionWorn', 'wearsUnion', 'nGained', 'listedSet', 'hasUnion', 'unionFits', 'madeFrom', 'tributedForSelf', 'listedOnBattled', 'materialsOfLast', 'heldTo', 'lvBelowLast', 'purged', 'ownColumn', 'nCounters', 'levelMaxSumOfLast', 'rankOfLast', 'rankSumOfLast', 'cardGap', 'ritualUsed', 'likeLast', 'atkHalfOfLast', 'atkBelowLast', 'levelMaxLastPlusSelf', 'levelSumOfLast', 'countEquips', 'copies', 'downTo', 'notNamesOfMine', 'hasEquip', 'notLevelOfLast', 'levelOfMine', 'namedInLast', 'levelHalfOfLast', 'aboveSelf', 'belowSelfNow', 'fillZones', 'listedByLast', 'nameHasLast', 'levelOverLast', 'notNameOfBattled', 'equippedMonsters', 'countMark', 'kindOfLast', 'levelLastPlusSelf', 'defMaxOfSelf', 'nonTunersUsed', 'atkSumOf', 'inColumn', 'sameAtkAsLast', 'notNameOfLast', 'countAt', 'weakerThanBattled', 'levelUpToLast', 'sameLevelAsLast', 'countLast', 'zeroAtkNow', 'atLeastSelf', 'levelUpToCounters', 'levelUpToBattled', 'levelOfBattled', 'levelMaxOfLast', 'notLast', 'belowLast', 'defUpToLastAtk'];
const holding = (b) => ((b && b.hand) || []).filter(Boolean).length + ['m1', 'st'].reduce((n, r) => n + ((b && b[r]) || []).map(cardIn).filter(exists).length, 0);
function pickNow(step, { mine, theirs, self, lastPicks, turn }) {
  const p = { ...step.pick };
  const extra = {};
  const before = lastPicks[0] && lastPicks[0].card;
  // Shreddder's cost: a Level that reaches at least one of their face-up monsters.
  if (p.levelOverTheirs) { const lv = liveMonsters(mine, theirs).filter((m) => m.side === 'theirs').map((m) => cardIn(theirs.m1[m.index])).filter((c) => exists(c) && !c.set).map((c) => Number(c.levelNow ?? c.level) || 0).filter((n) => n > 0 ); extra.levelMin = lv.length ? Math.min(...lv) : 99; }
  // Ring of Destruction: ATK no higher than its controller's LP.
  if (p.atkToTheirLp) extra.places = liveMonsters(mine, theirs).filter((m) => m.side === 'theirs' && m.atk <= Number(theirs && theirs.lifePoints)).map((m) => `${m.side}:${m.index}`);
  if (p.aboveSelf || p.belowSelfNow) {
    const all = liveMonsters(mine, theirs), own = all.find((m) => m.side === ((self && self.side) || 'mine') && self && self.zone === 'monsters' && m.index === self.index);
    extra.places = own ? all.filter((m) => (p.aboveSelf ? m.atk > own.atk : m.atk < own.atk)).map((m) => `${m.side}:${m.index}`) : [];
  }
  // Star Light, Star Bright: an ATK or DEF equal to that monster's. Armored Axon Kicker: ATK up to half of that card's.
  if (p.likeLast) { const all = liveMonsters(mine, theirs).filter((m) => !m.card.set), to = lastPicks[0], it = to && all.find((m) => m.side === to.side && m.index === to.index); extra.places = it ? all.filter((m) => m.atk === it.atk || m.def === it.def).map((m) => `${m.side}:${m.index}`) : []; }
  if (p.atkHalfOfLast) extra.atkMax = before ? Math.floor((Number(before.atk) || 0) / 2) : -1;
  if (p.countEquips) p.n = [mine, theirs].flatMap((b) => ((b && b.st) || []).map(cardIn)).filter((x) => exists(x) && !x.set && x.equippedTo && self && sameCopy(x.equippedTo, self.card || self)).length;
  if (p.copies) { const g = ((mine && mine.graveyard) || []).filter((x) => x && /Monster/.test(x.type || '')); extra.names = [...new Set(g.map((x) => x.name))].filter((n) => g.filter((x) => x.name === n).length >= p.copies); }
  // The Tyrant Neptune: the monsters Tributed for its own Summon.
  if (p.tributedForSelf) { const own = self && cardIn(((mine && mine.m1) || [])[self.index]); extra.ids = ((own && own.tributes) || []).map((t) => t.uid).filter(Boolean); }
  // Xyz Encore: what was attached to the monster just returned.
  if (p.materialsOfLast) extra.ids = ((before && before.xyzMaterials) || []).map(copyKey);
  // Bubble Crash: as many as that player's hand and field hold over n, besides this card.
  if (p.heldTo) { const b = p.side === 'theirs' ? theirs : mine; p.n = Math.max(0, holding(b) - (p.side !== 'theirs' && self && (b.st || []).map(cardIn).some((c) => exists(c) && sameCopy(c, self)) ? 1 : 0) - p.heldTo); if (!p.n) extra.names = []; }
  if (p.downTo) p.n = Math.max(0, (((p.side === 'theirs' ? theirs : mine) || {}).hand || []).filter(Boolean).length - p.downTo);
  if ((p.countEquips || p.downTo) && !p.n) extra.names = []; // none to choose
  if (p.fillZones) p.n = SLOTS.filter((i) => vacant(((mine && mine.m1) || [])[i])).length;
  if (p.listedByLast) extra.names = before ? [...String(p.listedAny ? lastPicks.map((o) => (o && o.card && o.card.desc) || '').join(' ') : before.desc || '').matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((n) => n !== before.name && (p.listedAny || /\bLV\d+/.test(n))) : []; // listedAny: Contact, any name in the text
  // Contact Out: every material that monster lists by name, or none (setOf: candidates needs one of each).
  if (p.listedSet) { const line = String((before && before.desc) || '').split(/\r?\n/)[0], names = [...line.matchAll(/"([^"]+)"/g)].map((m) => m[1].replace(/^Elemental Hero /, 'Elemental HERO ')), known = names.length > 0 && names.length === line.split(/\s+\+\s+/).length; extra.names = known ? names : ['']; p.setOf = extra.names; p.n = names.length || 1; p.differentNames = true; }
  // Roll Out!: the Union monsters in your graveyard, and the monsters they may be equipped to.
  if (p.hasUnion || p.unionFits) {
    // Formation Union: 'field', the Union monsters you control.
    const field = p.hasUnion === 'field' || p.unionFits === 'field';
    const unions = field ? ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && isUnion(c)) : ((mine && mine.graveyard) || []).filter(isUnion), fits = (u, m) => unionTargetOk({ ...m, exists: true }, unionEffects(u).effects[0].steps[0].pick.filter);
    if (p.hasUnion) extra.places = ((mine && mine.m1) || []).map(cardIn).map((m, i) => (exists(m) && !m.set && unions.some((u) => !(field && sameCopy(u, m)) && fits(u, m)) ? `mine:${i}` : null)).filter(Boolean);
    else extra.ids = before ? unions.filter((u) => !(field && sameCopy(u, before)) && fits(u, before)).map(copyKey) : [];
  }
  // The Union monsters you have equipped, and the monsters wearing one (Combination Attack).
  // Dragunity Arma Leyvaten: monsters wearing such a card; the monsters that were equipped to it.
  if (p.wearsNamed) {
    const worn = [mine, theirs].flatMap((b) => ((b && b.st) || []).map(cardIn)).filter((c) => exists(c) && !c.set && c.equippedTo && !c.equippedTo.bond && (matchesFilter(c, { named: p.wearsNamed }) && !(p.wearsExactly && c.name !== p.wearsNamed)));
    extra.ids = ((mine && mine.m1) || []).map(cardIn).filter((m) => exists(m) && worn.some((u) => sameCopy(u.equippedTo, m))).map(copyKey);
  }
  // Prevention Star: changed to Defense Position this turn; the monster it holds (or held).
  if (p.turnedDefense) extra.ids = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && c.defensePosition && c.toDefenseTurn != null && c.toDefenseTurn === turn).map(copyKey);
  if (p.heldBySelf) { const key = self && self.card ? copyKey(self.card) : null; extra.ids = [mine, theirs].flatMap((b) => ((b && b.m1) || []).map(cardIn)).filter((c) => exists(c) && key != null && (c.starredBy === key || c.starredWas === key)).map(copyKey); }
  // Major Riot: as many as the monsters just returned from that side of the field.
  if (p.nJudged) p.n = Math.max(1, Number(self && self.card && self.card.judged) || 0); // Spellbook of Judgment
  if (p.nReturned) { p.n = lastPicks.filter((o) => o.zone === 'monsters' && o.side === p.nReturned && !(o.card && o.card.isToken)).length; if (!p.n) { p.n = 1; extra.names = []; } }
  // High Tide on Fire Island: sent to the graveyard to use a monster effect this turn, as many as there are zones for.
  if (p.paidThisTurn) {
    const fits = ((mine && mine.graveyard) || []).filter((c) => c && c.paidFor === turn && matchesFilter({ ...c, inGrave: true }, p.filter || {}));
    extra.ids = fits.map(copyKey);
    p.n = Math.max(1, Math.min(fits.length, [1, 2, 3, 4, 5].filter((i) => !exists(cardIn(((mine && mine.m1) || [])[i]))).length));
  }
  // Fake Feather, Double Spell: a card in the other player's graveyard.
  if (p.copyable) extra.ids = (((p.side === 'theirs' ? theirs : mine) || {}).graveyard || []).filter((c) => c && copyableEffects(c).length).map(copyKey);
  // Double Spell: one that stays on the field, or one the app can carry out.
  if (p.usableSpell) extra.ids = ((theirs || {}).graveyard || []).filter((c) => c && (/Continuous|Field/.test(c.race || '') || copyableEffects(c).length)).map(copyKey);
  if (p.tuckedBySelf) extra.ids = ((mine && mine.banishedZone) || []).filter((c) => c && self && isIt(self.card || self, c.tuckedBy)).map(copyKey);
  if (p.wornBySelf) extra.ids = (self && self.wore) || [];
  if (p.unionWorn || p.wearsUnion) {
    const worn = ((mine && mine.st) || []).map(cardIn).filter((c) => exists(c) && c.unionEquip && c.equippedTo);
    extra.ids = p.unionWorn ? worn.map(copyKey) : ((mine && mine.m1) || []).map(cardIn).filter((m) => exists(m) && worn.some((u) => sameCopy(u.equippedTo, m))).map(copyKey);
  }
  // Vylon Element: as many as the cards its moment is about.
  // Psi-Curse: "your destroyed Psychic-Type monster", the last one to get there.
  if (p.newest) { const fits = ((mine && mine.graveyard) || []).filter((c) => c && matchesFilter(c, { ...p.filter, ...(p.filter && p.filter.killedNow === true ? { killedNow: turn || true } : {}) })); extra.ids = fits.slice(-1).map(copyKey); }
  // Ultimate Fire Formation - Seito: "as many ... as possible", by your free Monster Zones.
  if (p.fill) { const free = [1, 2, 3, 4, 5].filter((i) => vacant(((mine && mine.m1) || [])[i])).length; p.n = Math.max(1, Math.min(free, ((mine && mine.graveyard) || []).filter((c) => c && matchesFilter(c, p.filter || {})).length)); }
  if (p.nGained) { p.n = ((self && self.gained) || []).length; if (!p.n) extra.names = []; }
  // Particle Fusion: the materials of the monster its moment is about (self.gained).
  if (p.madeFrom) extra.names = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && self && (self.gained || []).includes(copyKey(c))).flatMap((c) => (c.materialsUsed || []).map((u) => u.name));
  if (p.nameHasLast) extra.nameHas = before ? before.name : '(none)';
  if (p.levelOverLast) extra.level = before ? levelOf(before) + p.levelOverLast : -1;
  if (p.notNameOfBattled) { const b = self && self.battled, row = b && (b.side === 'theirs' ? theirs : mine); const c = row && b.zone === 'monsters' && cardIn((row.m1 || [])[b.index]); if (c) extra.notNames = [c.name]; }
  if (p.equippedMonsters) extra.places = [['mine', mine], ['theirs', theirs]].flatMap(([side, b]) => SLOTS.filter((i) => { const c = cardIn(((b && b.m1) || [])[i]); return exists(c) && [mine, theirs].some((o) => ((o && o.st) || []).some((s) => { const e = cardIn(s); return exists(e) && !e.set && e.equippedTo && sameCopy(e.equippedTo, c) && (e.race === 'Equip' || /Monster/.test(e.type || '')); })); }).map((i) => `${side}:${i}`));
  if (p.kindOfLast) { extra.race = before ? before.race : '(none)'; extra.attribute = before ? before.attribute : '(none)'; }
  if (p.levelMaxLastPlusSelf) extra.levelMax = before && self ? levelOf(before) + levelOf(self.card || self) : -1;
  // Xyz Shift: its Rank. Xyz Universe: their Ranks added together, or 1 less.
  const rankOf = (c) => Number(c && (c.level || c.rank)) || 0;
  // Dark Catapulter: as many as the counters on this card. Super-Transformation: their original Levels together, at most.
  if (p.nCounters) { const row = self && mine && (self.zone === 'spelltraps' ? mine.st : mine.m1), c = row && cardIn(row[self.index]); p.n = Math.max(1, Number(c && c.counters) || 0); }
  if (p.levelMaxSumOfLast) extra.levelMax = lastPicks.reduce((n, x) => n + (Number(x && x.card && !/xyz/i.test(x.card.type || '') && (x.card.levelWas ?? x.card.level)) || 0), 0) || -1;
  if (p.rankOfLast) extra.rank = rankOf(before) || -1;
  if (p.rankSumOfLast) { const n = lastPicks.reduce((sum, x) => sum + rankOf(x && x.card), 0); extra.rankMin = n - 1; extra.rankMax = n; }
  // Core Blast: until the opponent controls as many cards as you control monsters.
  if (p.cardGap) p.n = Math.max(1, ['m1', 'st'].flatMap((row) => ((theirs && theirs[row]) || []).map(cardIn)).filter(exists).length - countOn(mine, { kind: 'monster' }));
  if (p.levelSumOfLast) extra.level = lastPicks.reduce((n, x) => n + (x && x.card ? levelOf(x.card) : 0), 0) || -1;
  if (p.levelLastPlusSelf) extra.level = before && self ? levelOf(before) + levelOf(self.card || self) : -1;
  if (p.defMaxOfSelf) {
    const all = liveMonsters(mine, theirs), own = all.find((m) => m.side === 'mine' && self && self.zone === 'monsters' && m.index === self.index);
    extra.places = own ? all.filter((m) => m.def <= own.atk).map((m) => `${m.side}:${m.index}`) : [];
  }
  // Ghostrick Socuteboss: ATK up to the combined ATK of the monsters with that name.
  if (p.atkSumOf) { const all = liveMonsters(mine, theirs).filter((m) => !m.card.set), sum = all.filter((m) => matchesFilter(m.card, { named: p.atkSumOf })).reduce((n, m) => n + m.atk, 0); extra.places = all.filter((m) => m.atk <= sum).map((m) => `${m.side}:${m.index}`); }
  // Asceticism of the Six Samurai: the same ATK as the card before, another name.
  if (p.sameAtkAsLast) { const n = before ? Number(before.atk) || 0 : -1; extra.atkMin = n; extra.atkMax = n; }
  if (p.notNameOfLast && before) extra.notNames = [before.name];
  // Backs to the Wall: not a name you control already.
  if (p.notNamesOfMine) extra.notNames = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set).map((c) => c.name);
  // Dark Highlander: monsters with an Equip Card on them.
  if (p.hasEquip) { const on = [mine, theirs].flatMap((b) => ((b && b.st) || []).map(cardIn)).filter((c) => exists(c) && !c.set && c.equippedTo && (p.hasEquip === true || c.name === p.hasEquip || (p.hasEquip[0] === '*' && String(c.name || '').includes(p.hasEquip.slice(1))))); extra.places = liveMonsters(mine, theirs).filter((m) => on.some((c) => sameCopy(c.equippedTo, m.card))).map((m) => `${m.side}:${m.index}`); }
  // As many as the cards that fit there now (Flip Flop Frog, Des Frog).
  if (p.countAt) { const b = p.countAt.side === 'theirs' ? theirs : mine; p.n = ((b && b[p.countAt.zone]) || []).map(cardIn).filter((c) => c && (!/^(?:m1|st)$/.test(p.countAt.zone) || exists(c)) && !(p.countAt.filter.faceUp && c.set) && matchesFilter(p.countAt.zone === 'graveyard' ? { ...c, inGrave: true } : c, p.countAt.filter)).length; }
  if (p.levelUpToLast) { extra.levelMin = 1; extra.levelMax = before ? levelOf(before) + p.levelUpToLast : -1; }
  // Gagaga Child: a Level other than this card's.
  if (p.notLevelOfSelf) { const s = self && self.card && (((mine && mine.m1) || []).map(cardIn).find((c) => exists(c) && sameCopy(c, self.card)) || self.card); extra.notLevel = s ? levelOf(s) : null; }
  // Unification: the ones whose Level isn't the one kept.
  if (p.notLevelOfLast) extra.notLevel = before ? levelOf(before) : null;
  // Crashbug Road: a Level among your face-up monsters, up to this one.
  if (p.levelOfMine) extra.levels = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && !/xyz/i.test(c.type || '')).map(levelOf).filter((n) => n > 0 && n <= p.levelOfMine);
  // Cocoon Rebirth: named in the text of the card before.
  if (p.namedInLast) extra.names = before ? [...String(before.desc || '').matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((x) => x.includes(p.namedInLast)) : [];
  if (p.sameRankAsLast) extra.rank = before ? Number(before.level) || Number(before.rank) || 0 : -1; // Admiration of the Thousands
  if (p.sameLevelAsLast) extra.level = before ? levelOf(before) : -1;
  // As many as the cards of the step before that were theirs, or that fit (Crystal Abundance, Ghostrick Scare).
  if (p.countLast) p.n = lastPicks.filter((x) => x && x.card && (!p.countLast.side || x.side === p.countLast.side) && (!p.countLast.filter || matchesFilter(x.card, p.countLast.filter))).length;
  // Machina Armored Unit: the Attribute of the monster this is about, and less ATK.
  if (p.weakerThanBattled) { const b = self && self.battled, row = b && (b.side === 'theirs' ? theirs : mine); const c = row && (b.zone === 'graveyard' ? row.graveyard[b.index] : cardIn((row.m1 || [])[b.index])); extra.attribute = c ? c.attribute : '(none)'; extra.atkMax = c ? (Number(c.atk) || 0) - 1 : -1; }
  // Blasting Fuse: every zone in this card's column.
  if (p.ownColumn) extra.column = (self && self.index) || -1;
  // Storm Shooter: the zones facing this card.
  if (p.inColumn) extra.places = self && self.zone === 'monsters' ? [`theirs:${6 - self.index}`] : [];
  // Ljosalf: up to the Level of the monster chosen before; Kurogane: not the monster just Tributed.
  // Vampire Genesis, Double Attack: a lower Level than the card just discarded.
  // ZERO-MAX: less ATK, as it stands now, than the monster just Summoned.
  if (p.atkBelowLast) { const now = before && liveMonsters(mine, theirs).find((m) => sameCopy(m.card, before)); extra.atkMax = (now ? now.atk : before ? Number(before.atk) || 0 : 0) - 1; }
  if (p.belowLast) { extra.levelMin = 1; extra.levelMax = before ? levelOf(before) - 1 : -1; }
  // Makiu: DEF up to the current ATK of the monster chosen before.
  if (p.defUpToLastAtk) {
    const all = liveMonsters(mine, theirs), one = before && all.find((m) => sameCopy(m.card, before));
    // Burst Breath: the monster was Tributed, so its ATK as it was picked.
    const most = one ? one.atk : before ? (Number(before.atk) || 0) + (Number(before.gained && before.gained.atk) || 0) : -1;
    extra.places = before ? all.filter((m) => !m.card.set && m.def <= most).map((m) => `${m.side}:${m.index}`) : [];
  }
  // Over Destiny, Mind Trust: "less than or equal to half of that target's Level".
  if (p.levelHalfOfLast) { extra.levelMin = 1; extra.levelMax = before ? Math.floor(levelOf(before) / 2) || -1 : -1; }
  if (p.levelMaxOfLast) { extra.levelMin = 1; extra.levelMax = before ? levelOf(before) || -1 : -1; }
  if (p.notLast) extra.notIds = lastPicks.map((x) => x && copyKey(x.card));
  // Reptilianne Vaskii: monsters whose ATK is 0 now.
  if (p.zeroAtkNow) extra.places = liveMonsters(mine, theirs).filter((m) => !m.card.set && m.atk === 0).map((m) => `${m.side}:${m.index}`);
  // Cyber Laser Dragon: ATK or DEF at least this card's ATK.
  if (p.atLeastSelf) { const all = liveMonsters(mine, theirs), own = all.find((m) => m.side === 'mine' && self && self.zone === 'monsters' && m.index === self.index); extra.places = own ? all.filter((m) => !m.card.set && (m.atk >= own.atk || m.def >= own.atk)).map((m) => `${m.side}:${m.index}`) : []; }
  // Machine Assembly Line: up to the counters that were on the card just sent.
  if (p.levelUpToCounters) { extra.levelMin = 1; extra.levelMax = Number(before && before.counters) || -1; }
  // Amazoness Village: up to the Level of the monster this is about, now in a graveyard.
  // Verdant Sanctuary: the same Level as the monster this is about.
  // Xyz Xtreme !!: at most the Rank of the monster just destroyed, wherever it went.
  if (p.rankMaxOfBattled) { const b = self && self.battled, all = [mine, theirs].flatMap((x) => (x ? [...(x.graveyard || []), ...(x.banishedZone || []), ...(x.extraDeck || [])] : [])); const c = b && (b.card || all.find((x) => x && sameCopy(x, b))); extra.rankMax = c ? Number(c.level || c.rank) || 0 : 0; }
  if (p.levelOfBattled) { const b = self && self.battled, row = b && (b.side === 'theirs' ? theirs : mine); const c = row && (b.zone === 'graveyard' ? (row.graveyard || []).find((x) => x && sameCopy(x, b)) : cardIn((row.m1 || [])[b.index])); extra.level = c ? levelOf(c) || -1 : -1; }
  // Centrifugal Field: a Fusion Material Monster named on the one destroyed.
  if (p.listedOnBattled) { const b = self && self.battled, row = b && (b.side === 'theirs' ? theirs : mine), c = row && (row.graveyard || []).find((x) => x && sameCopy(x, b)); extra.names = c ? [...String(c.desc || '').split(/\r?\n/)[0].matchAll(/"([^"]+)"(?! monster)/g)].map((m) => m[1]) : []; }
  if (p.levelUpToBattled) { const b = self && (self.battled || self.attacker), row = b && (b.side === 'theirs' ? theirs : mine); const c = row && (b.zone === 'graveyard' ? (row.graveyard || []).find((x) => x && sameCopy(x, b)) : cardIn((row.m1 || [])[b.index])); extra.levelMin = 1; extra.levelMax = c ? levelOf(c) || -1 : -1; }
  // Divine Grace - Northwemko: the monsters used for its Ritual Summon.
  if (p.ritualUsed) { const c = self && cardIn(((mine && mine.m1) || [])[self.index]); p.n = Math.max(1, ((c && c.ritualTributes) || []).length); }
  if (p.nonTunersUsed) { const c = self && cardIn(((mine && mine.m1) || [])[self.index]); p.n = Math.max(1, ((c && c.materialsUsed) || []).length - 1); }
  // Purge Ray: the Tributed monster's Type, 1 Rank lower.
  if (p.purged) { const c = (self && self.card) || {}; extra.race = c.purgeRace || '(none)'; extra.rank = (Number(c.purgeRank) || 0) - 1; }
  if (p.lvBelowLast) { const lv = String((before && before.name) || '').match(/^(.*) LV(\d+)$/); extra.lvBelow = { base: lv ? lv[1] : '(none)', lv: lv ? Number(lv[2]) : 0, user: (before && before.user) || null }; }
  if (p.countMark) p.n = Number(self && (self.card || self)[p.countMark]) || 0;
  for (const k of PICK_NOW) delete p[k];
  return { ...step, pick: { ...p, filter: { ...p.filter, ...extra } } };
}
// How many of the cards the step before moved fit; "face-up" is how they were then (Kasha).
const countMoved = (picks, filter) => picks.filter((p) => p && p.card && matchesFilter(p.card, filter) && !(filter && filter.faceUp && p.card.set)).length;
// A filter with "the declared kind" filled in (Hazy Flame Sphynx: "if it was the declared card type").
// What was declared for this key: one value, or { race, attribute } when both were (Gishki Psychelone).
const saidOf = (declared, k) => (declared && typeof declared === 'object' ? declared[k] : declared);
export const declaredFilter = (filter, declared) => (filter && Object.values(filter).includes(DECLARED) ? Object.fromEntries(Object.entries(filter).map(([k, v]) => [k, v === DECLARED ? saidOf(declared, k) || '(none declared)' : v])) : filter);
export function withCount(step, mine, lastPicks = [], lastMoved = 0, declared = null, { theirs = null, self = null, turn = null, myTurn = true } = {}) {
  if (turn != null) for (const k of ['leftNow', 'leftByFoe', 'bannedNow', 'limitNow']) for (const at of ['pick', 'per']) if (step && step[at] && step[at].filter && step[at].filter[k] === true) step = { ...step, [at]: { ...step[at], filter: { ...step[at].filter, [k]: turn } } };
  // Box of Friends: "your next End Phase", from the opponent's turn, is the very next turn's.
  // Jinzo - Returner: "during your End Phase": this turn's, or the next turn's when it isn't yours.
  if (step && step.endPhaseTurn === 'yours') step = { ...step, endPhaseTurn: myTurn ? undefined : 'next' };
  if (step && step.endPhaseTurn === 'yourNext' && !myTurn) step = { ...step, endPhaseTurn: 'next' };
  // Vertical Landing: "an equal number of" Tokens as the monsters Tributed.
  if (step && step.do === 'token' && step.asMany && step.n === MOVED_N) step = { ...step, n: Math.max(1, Number(lastMoved) || 0) };
  // Sixth Sense, BIG Win!?: the number rolled (the count the roll left), and the number declared before it.
  if (step && step.nRolled) { const { nRolled, ...st } = step; step = st.do === 'level' ? { ...st, set: Number(lastMoved) || 1 } : { ...st, n: Number(lastMoved) || 0 }; }
  if (step && step.setSaid) { const { setSaid, ...st } = step; step = { ...st, set: Number([].concat(declared)[0]) || 1 }; }
  if (step && step.timesSaid) { const { timesSaid, ...st } = step; step = { ...st, amount: st.amount * (Number([].concat(declared)[0]) || 0) }; }
  // Spell Economics: your Spell Cards cost no Life Points.
  if (step && step.do === 'lp' && step.cost && step.who === 'me' && self && self.zone === 'spelltraps' && /Spell/.test((self.card && self.card.type) || '') && ((mine && mine.st) || []).map(cardIn).some((e) => exists(e) && !e.set && !e.negated && e.name === 'Spell Economics')) step = { ...step, amount: 0, say: 'Spell Economics: no Life Points to pay' };
  // Telekinetic Charging Cell: the equipped monster's effects cost no Life Points.
  if (step && step.do === 'lp' && step.cost && step.who === 'me' && self && self.zone === 'monsters') {
    const host = cardIn(((mine && mine.m1) || [])[self.index]);
    const free = exists(host) && [mine, theirs].some((b) => ((b && b.st) || []).map(cardIn).some((e) => exists(e) && !e.set && !e.negated && e.name === 'Telekinetic Charging Cell' && e.equippedTo && sameCopy(e.equippedTo, host)));
    if (free) step = { ...step, amount: 0, say: 'Telekinetic Charging Cell: no Life Points to pay' };
  }
  // The cards this effect is about, just drawn or added to a hand (moments.js: self.gained).
  // Life Stream Dragon: "make your LP become 4000".
  // The Big Saturn: damage to yourself, so what keeps effect damage off you counts.
  if (step && step.do === 'lp' && step.ownDamage && step.who === 'me') {
    const shield = ((mine && mine.m1) || []).map(cardIn).find((c) => exists(c) && !c.set && !c.negated && ['Des Wombat', 'Life Stream Dragon'].includes(c.name));
    step = { ...step, ownDamage: undefined, ...(shield ? { equalTo: undefined, ofSelf: undefined, sign: undefined, amount: 0, say: `${shield.name}: you take no damage` } : {}) };
  }
  if (step && step.do === 'lp' && step.become != null) { const b = step.who === 'opponent' ? theirs : mine; step = { ...step, become: undefined, amount: step.become - (Number(b && b.lifePoints) || 0) }; }
  if (step && step.pick && step.pick.filter && step.pick.filter.gained) {
    const { gained, ...f } = step.pick.filter;
    const ids = (self && self.gained) || [];
    step = { ...step, pick: { ...step.pick, ...(step.pick.all ? {} : { n: Math.min(step.pick.n || 1, Math.max(1, ids.length)) }), filter: { ...f, ids } } };
  }
  // "whose total Levels equal the Level of the selected monster": pick.totalLevel { of: 'last', times, most }.
  if (step && step.pick && step.pick.totalLevel && step.pick.totalLevel.of === 'last') {
    const t = step.pick.totalLevel, c = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, totalLevel: { sum: c ? levelOf(c) * (t.times || 1) : -1, ...(t.most ? { most: true } : {}) } } };
  }
  // Dragunity Primus Pilus: equipped to the monster just chosen, not to this card.
  // Human-Wave Tactics: as many as were destroyed by battle this turn.
  if (step && step.pick && step.pick.killedCount) { const { killedCount, ...p } = step.pick; step = { ...step, pick: { ...p, n: Math.max(1, ((mine && mine.graveyard) || []).filter((c) => c && matchesFilter(c, { ...killedCount, killedNow: turn || true })).length) } }; }
  // Swords at Dawn: on the monster chosen before.
  if (step && step.do === 'equipHere' && step.toLast) { const o = lastPicks[0]; step = { ...step, toLast: undefined, onto: o && o.card ? { side: o.side, index: o.index, id: o.card.id, ...uidOf(o.card) } : { side: 'mine', index: -1 } }; }
  if (step && step.ifKinds) { const enough = extraKinds(mine) >= step.ifKinds; step = { ...step, ifKinds: undefined, ...(enough ? {} : { pick: { ...step.pick, filter: { ...step.pick.filter, names: [''] } } }) }; }
  // The monster just chosen, or just Special Summoned (Noble Knights of the Round Table).
  if (step && step.do === 'equipTo' && step.onLast) { const o = lastPicks[0], now = o && o.card ? ((mine && mine.m1) || []).findIndex((z) => { const c = cardIn(z); return exists(c) && sameCopy(c, o.card); }) : -1, index = o && o.card && o.side === 'mine' && o.zone === 'monsters' ? o.index : now; step = { ...step, host: index >= 0 ? { index, id: o.card.id, ...uidOf(o.card) } : o && o.card && o.side === 'theirs' && o.zone === 'monsters' ? { theirs: true, index: o.index, id: o.card.id, ...uidOf(o.card) } : { index: -1 } }; }
  if (step && step.pick && step.pick.filter && step.pick.filter.arrived) {
    const { arrived, ...f } = step.pick.filter;
    step = { ...step, pick: { ...step.pick, filter: { ...f, arrivedTurn: turn != null ? turn : -1 } } };
  }
  // Neo-Spacian Aqua Dolphin: "a monster with ATK greater than or equal to the ATK of the chosen card".
  if (step && step.pick && step.pick.atkMaxOfMine) {
    const row = (mine && mine.m1) || [];
    const best = Math.max(-1, ...row.map((slot, i) => { const c = cardIn(slot); return exists(c) && !c.set ? currentStats({ hostBoard: mine, guestBoard: theirs }, 'hostBoard', i).atk : -1; }));
    step = { ...step, pick: { ...step.pick, atkMaxOfMine: undefined, filter: { ...step.pick.filter, atkMax: best } } };
  }
  // Black Garden: "with ATK equal to the total ATK of all Plant monsters on the field".
  if (step && step.pick && step.pick.atkOfPlants) {
    const total = [['hostBoard', mine], ['guestBoard', theirs]].reduce((n, [key, b]) => n + ((b && b.m1) || []).reduce((k, slot, i) => { const c = cardIn(slot); return exists(c) && !c.set && c.race === 'Plant' ? k + currentStats({ hostBoard: mine, guestBoard: theirs }, key, i).atk : k; }, 0), 0);
    step = { ...step, pick: { ...step.pick, atkOfPlants: undefined, filter: { ...step.pick.filter, atkMin: total, atkMax: total } } };
  }
  // Garoth: "draw 1 card for each "Lightsworn" monster sent": among the cards the step before moved.
  if (step && step.do === 'draw' && step.perLast) step = { ...step, perLast: undefined, movedCount: true, n: step.n * countMoved(lastPicks, step.perLast.filter) };
  // Where Arf Thou?: the name of the card just added.
  if (step && step.do === 'atEnd' && step.kind === 'normalSummonOr') { const before = lastPicks[0] && lastPicks[0].card; step = { ...step, name: before ? before.name : null }; }
  if (step && step.pick && PICK_NOW.some((k) => step.pick[k] !== undefined)) step = pickNow(step, { mine, theirs, self, lastPicks, lastMoved, turn });
  // Number 64: "its ATK becomes equal to the current ATK of the monster on the field that has the highest ATK".
  if (step && step.do === 'token' && step.highestAtk) step = { ...step, highestAtk: undefined, token: { ...step.token, atk: Math.max(0, ...liveMonsters(mine, theirs).filter((m) => !m.card.set).map((m) => m.atk)) } };
  // Morphtronic Magnen Bar: the ATK of your other monsters.
  if (step && step.do === 'stats' && step.sumMyOthers) step = { ...step, sumMyOthers: undefined, atk: liveMonsters(mine, theirs).filter((m) => m.side === 'mine' && !m.card.set && !(self && m.index === self.index)).reduce((n, m) => n + m.atk, 0) };
  // Sirocco: "the total ATK of all "Blackwing" monsters currently on the field, except itself" (the target).
  if (step && step.do === 'stats' && step.sumAtk) {
    const to = lastPicks[0];
    const total = liveMonsters(mine, theirs).filter((m) => !m.card.set && matchesFilter(m.card, step.sumAtk) && !(step.sumMine && m.side !== 'mine') && !(to && m.side === to.side && m.index === to.index)).reduce((n, m) => n + m.atk, 0);
    step = { ...step, sumAtk: undefined, atk: total };
  }
  // Riryoku: the ATK the monster before has now is what it lost.
  // Gravekeeper's Oracle: by the monsters Tributed for it (card.tributes), their Levels as they were on the field.
  if (step && (step.perTributeLevel || step.upToTributed)) {
    const own = self && (cardIn(((mine && mine.m1) || [])[self.index]) || self.card), used = (own && own.tributes) || [];
    if (step.perTributeLevel) step = { ...step, perTributeLevel: undefined, atk: step.perTributeLevel * used.reduce((n, t) => n + (Number(t && t.level) || 0), 0) };
    else step = { ...step, upToTributed: undefined, upTo: used.filter((t) => t && String(t.name || '').includes(step.upToTributed)).length };
  }
  // Common Soul: the printed ATK of the card just moved.
  if (step && step.do === 'stats' && step.atkOfCardLast) step = { ...step, atkOfCardLast: undefined, atk: Math.max(0, Number(lastPicks[0] && lastPicks[0].card && lastPicks[0].card.atk) || 0) };
  // Reversal Quiz: the kind of card that was called.
  if (step && step.do === 'excavateTop' && step.filter && step.filter.kind === DECLARED) step = { ...step, filter: { ...step.filter, kind: saidOf(declared, 'kind') || '(none declared)' } };
  // Number 7: the larger of the two faces, times that. Double Dragon Descent: the ATK that monster has now.
  if (step && step.do === 'stats' && step.maxRollTimes) step = { ...step, maxRollTimes: undefined, set: { atk: step.maxRollTimes * Math.max(0, ...[].concat(lastMoved || 0).map(Number)) } };
  if (step && step.do === 'stats' && step.setAtkOfLastNow) { const to = lastPicks[0], m = to && liveMonsters(mine, theirs).find((x) => x.side === to.side && x.index === to.index); step = { ...step, setAtkOfLastNow: undefined, set: { atk: m ? m.atk : 0 } }; }
  // Number C43: half the opponent's LP as they are now.
  if (step && step.do === 'token' && step.halfTheirLp) { const n = Math.ceil((Number(theirs && theirs.lifePoints) || 0) / 2); step = { ...step, halfTheirLp: undefined, token: { ...step.token, atk: n, def: n } }; }
  if (step && step.do === 'stats' && step.atkOfLastNow) { const to = lastPicks[0], m = to && liveMonsters(mine, theirs).find((x) => x.side === to.side && x.index === to.index); step = { ...step, atkOfLastNow: undefined, atk: m ? m.atk : 0 }; }
  // Stygian Street Patrol: "equal to the Level of that monster x 100"; Black-Winged Dragon: "700 for each
  // Counter you removed", as far as its ATK went.
  // Destruction of Destiny: "1000 damage for each Spell or Trap Card sent to the Graveyard this way".
  // Pestilence, Worm Millidith: the equipped monster's controller takes it.
  if (step && step.do === 'lp' && step.ofEquipped) {
    const host = self && (self.card || self).equippedTo, holds = (b) => host && ((b && b.m1) || []).map(cardIn).some((c) => exists(c) && sameCopy(c, host));
    step = { ...step, ofEquipped: undefined, who: holds(mine) ? 'me' : 'opponent', ...(host ? {} : { amount: 0 }) };
  }
  // Ghostrick Ghoul: the combined original ATK of the monsters that fit, on both sides.
  if (step && step.do === 'stats' && step.sumOriginal) step = { ...step, sumOriginal: undefined, set: { atk: [mine, theirs].flatMap((b) => ((b && b.m1) || []).map(cardIn)).filter((c) => exists(c) && !c.set && matchesFilter(c, step.sumOriginal)).reduce((n, c) => n + Math.max(0, Number(c.originalAtk ?? c.atk) || 0), 0) } };
  // Endless Decay: half the opponent's Life Points.
  // Ma'at: ATK and DEF for each card the last step moved.
  if (step && step.do === 'stats' && step.setPerMoved) step = { ...step, setPerMoved: undefined, set: { atk: step.setPerMoved * (Number(lastMoved) || 0), def: step.setPerMoved * (Number(lastMoved) || 0) } };
  if (step && step.do === 'stats' && step.halfTheirLp) step = { ...step, halfTheirLp: undefined, set: { atk: Math.ceil((Number(theirs && theirs.lifePoints) || 0) / 2) } };
  // Overlay Sentinel: for each Xyz Material attached to your monsters.
  if (step && step.do === 'stats' && step.perMaterials) step = { ...step, perMaterials: undefined, atk: (step.atk || 0) * ((mine && mine.m1) || []).map(cardIn).filter(exists).reduce((n, c) => n + (c.xyzMaterials || []).length, 0) };
  // Meklord Astro Dragon Asterisk: the combined original ATK of the monsters it sent.
  if (step && step.do === 'stats' && step.sumLast) step = { ...step, sumLast: undefined, set: { atk: (lastPicks || []).reduce((n, p) => n + Math.max(0, Number(p && p.card && (p.card.originalAtk ?? p.card.atk)) || 0), 0) } };
  // Telekinetic Power Well: their total Levels x 300.
  if (step && step.do === 'lp' && step.sumLevels) step = { ...step, sumLevels: undefined, amount: step.sumLevels * (lastPicks || []).reduce((n, p) => n + (Number(p && p.card && (p.card.levelWas ?? p.card.level)) || 0), 0) };
  if (step && step.do === 'lp' && step.perLast) step = { ...step, perLast: undefined, amount: step.amount * countMoved(lastPicks, step.perLast.filter) };
  if (step && step.do === 'lp' && step.levelTimes) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, levelTimes: undefined, amount: step.levelTimes * (Number(c && (c.levelWas ?? c.level)) || 0) }; }
  if (step && step.do === 'lp' && step.lostAtk) { const to = lastPicks[0], m = to && liveMonsters(mine, theirs).find((x) => x.side === to.side && x.index === to.index); step = { ...step, lostAtk: undefined, amount: -Math.min(m ? m.atk : 0, step.lostAtk * (Number(lastMoved) || 0)) }; }
  if (step && step.pick && step.pick.filter && step.pick.filter.battledNow === true && turn != null) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, battledNow: turn } } };
  if (step && step.pick && step.pick.filter && step.pick.filter.destroyedNow === true && turn != null) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, destroyedNow: turn } } };
  if (step && step.pick && step.pick.filter && step.pick.filter.killedNow === true && turn != null) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, killedNow: turn } } };
  // Captain Tenacious: only those destroyed while it was face-up on your field.
  if (step && step.pick && step.pick.filter && step.pick.filter.lostBesideSelf) {
    const { lostBesideSelf, battleLost, ...f } = step.pick.filter, own = self && (self.card || cardIn(((mine && mine.m1) || [])[self.index]));
    step = { ...step, pick: { ...step.pick, filter: { ...f, battleLost: { since: Math.max((Number(turn) || 0) - (Number(battleLost) || 0), Number(own && own.summonedTurn) || 0) } } } };
  }
  if (step && step.pick && step.pick.filter && typeof step.pick.filter.battleLost === 'number') step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, battleLost: { since: (Number(turn) || 0) - step.pick.filter.battleLost } } } };
  // Maju Garzett: the original ATK of every monster Tributed for it.
  if (step && step.do === 'stats' && step.sumTributed) { const c = self && cardIn(((mine && mine.m1) || [])[self.index]); step = { do: 'mark', say: step.say, set: { originalAtk: ((c && c.tributes) || []).reduce((n, t) => n + Math.max(0, Number(t.atk) || 0), 0), ...(step.withDef ? { originalDef: ((c && c.tributes) || []).reduce((n, t) => n + Math.max(0, Number(t.def) || 0), 0) } : {}) } }; }
  // Inferno Wing: the ATK or DEF of the card before, whichever is higher.
  // Forced Requisition: as many cards as you just discarded (moments.js).
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.nDiscarded) step = { ...step, step: { ...step.step, pick: { ...step.step.pick, nDiscarded: undefined, n: Math.max(1, Number(self && self.discarded) || 0) } } };
  if (step && step.do === 'lp' && step.higherOfLast) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, higherOfLast: undefined, amount: step.higherOfLast * Math.max(0, Number(c && c.atk) || 0, Number(c && c.def) || 0) }; }
  // Number 33, Ragnafinity: how far the chosen monster's ATK is from its original ATK.
  // Ghostrick Skeleton: a card for each "Ghostrick" monster you control.
  if (step && step.do === 'millTheirs' && step.per) step = { ...step, per: undefined, movedCount: true, n: step.n * countOf(step.per, { mine, theirs, self }) };
  // Prideful Roar: the difference in ATK between your battling monster and the one it battles.
  if (step && step.battleGap) {
    const at = (p) => (p ? liveMonsters(mine, theirs).find((x) => x.side === p.side && x.index === p.index) : null);
    const a = at(self && self.battling), b = at(self && self.battled);
    const gap = a && b ? Math.max(0, b.atk - a.atk) : 0;
    step = { ...step, battleGap: undefined, ...(step.do === 'lp' ? { amount: (step.amount || 0) + step.battleGap * gap } : { atk: (step.atk || 0) + step.battleGap * gap }) };
  }
  // Prepare to Strike Back: how far the attacking monster's ATK is above the attacked monster's DEF.
  if (step && step.overDef) {
    const at = (p) => (p ? liveMonsters(mine, theirs).find((x) => x.side === p.side && x.index === p.index) : null);
    const a = at(self && self.attacker), b = at(self && self.battled);
    step = { ...step, overDef: undefined, amount: (step.amount || 0) + step.overDef * (a && b ? Math.max(0, a.atk - b.def) : 0) };
  }
  if (step && step.atkDiffOfLast) {
    const to = lastPicks[0], m = to && liveMonsters(mine, theirs).find((x) => x.side === to.side && x.index === to.index);
    const gap = m ? Math.abs(m.atk - Math.max(0, Number(m.card.originalAtk != null ? m.card.originalAtk : m.card.atk) || 0)) : 0;
    step = { ...step, atkDiffOfLast: undefined, ...(step.do === 'lp' ? { amount: step.atkDiffOfLast * gap } : { atk: step.atkDiffOfLast * gap }) };
  }
  // Arcane Barrier: the counters that were on the card just sent; Sasuke Samurai #3: up to so many in their hand.
  if (step && step.do === 'draw' && step.countersOfLast) step = { ...step, countersOfLast: undefined, countersPer: undefined, movedCount: true, n: step.n * Math.floor((Number(lastPicks[0] && lastPicks[0].card && lastPicks[0].card.counters) || 0) / (step.countersPer || 1)) };
  // Crystal Tree: as many as the counters that were on the card the step before moved.
  if (step && step.pick && step.pick.countersOfLast) step = { ...step, pick: { ...step.pick, countersOfLast: undefined, sameAsMoved: true, n: Math.min(5, Number(lastPicks[0] && lastPicks[0].card && lastPicks[0].card.counters) || 0) } };
  // Several cards placed at once (Crystal Tree): no more than the free Spell & Trap Zones.
  if (step && step.do === 'placeSpell' && step.pick && step.pick.n > 1) {
    const free = [1, 2, 3, 4, 5].filter((i) => vacant(((mine || {}).st || [])[i])).length;
    if (free && free < step.pick.n) step = { ...step, pick: { ...step.pick, n: free } };
  }
  if (step && step.do === 'drawTheirs' && step.upToHand) step = { ...step, upToHand: undefined, n: Math.max(0, step.upToHand - ((theirs && theirs.hand) || []).filter(Boolean).length) };
  // Hope for Escape: 1 card for every so many points between the two players' LP.
  // The Agent of Judgment - Saturn: how much higher your Life Points are.
  if (step && step.do === 'lp' && step.lpGap) step = { ...step, lpGap: undefined, amount: -Math.max(0, (Number(mine && mine.lifePoints) || 0) - (Number(theirs && theirs.lifePoints) || 0)) };
  // Soul Drain Dragon: as much as your LP are lower.
  if (step && step.do === 'stats' && step.lpDiff) step = { ...step, lpDiff: undefined, atk: Math.max(0, Number(theirs && theirs.lifePoints) - Number(mine && mine.lifePoints)) };
  if (step && step.do === 'draw' && step.lpDiff) step = { ...step, lpDiff: undefined, movedCount: true, n: Math.floor(Math.max(0, Number(theirs && theirs.lifePoints) - Number(mine && mine.lifePoints)) / step.lpDiff) };
  // Megarock Dragon, Montage Dragon: original ATK (and DEF) from the cards just paid.
  if (step && step.setFromLast) {
    const u = step.setFromLast, n = u.perLevel ? u.perLevel * lastPicks.reduce((k, p) => k + (levelOf((p && p.card) || {}) || 0), 0) : u.perCard * lastPicks.length;
    step = { ...step, setFromLast: undefined, markOnSummon: { ...(typeof step.markOnSummon === 'object' ? step.markOnSummon : {}), originalAtk: n, ...(u.def ? { originalDef: n } : {}) } };
  }
  // Poseidra: only if at least so many cards were returned.
  if (step && step.minMoved) step = (Number(lastMoved) || 0) >= step.minMoved ? { ...step, minMoved: undefined } : { ...step, minMoved: undefined, atk: 0, def: 0 };
  // Amazoness Spellcaster: the monster chosen before is the other half of the switch.
  if (step && (step.do === 'swapAtk' || (step.do === 'swapControl' && step.withLast) || (step.do === 'copyCard' && step.ontoLast))) step = { ...step, with: lastPicks[0] ? { side: lastPicks[0].side, index: lastPicks[0].index, id: lastPicks[0].card.id, ...(step.ontoLast ? uidOf(lastPicks[0].card) : {}) } : null };
  // Homunculus: the Attribute just declared.
  if (step && step.do === 'mark' && step.set && step.set.kindNow) step = { ...step, set: { ...step.set, kindNow: Object.fromEntries(Object.entries(step.set.kindNow).map(([k, v]) => [k, v === 'declared' ? declared : v === 'last' ? (lastPicks[0] && lastPicks[0].card && ((lastPicks[0].card.kindNow || {})[k] || lastPicks[0].card[k])) : v])) } };
  // Particle Fusion: which card made it (this one).
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('thisCard')) step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'thisCard' ? (self ? copyKey(self.card || self) : true) : v])) };
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('declared')) step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'declared' ? declared : v])) };
  // Balloon Lizard: the counters it had as it left the field (card.left.counters).
  // Venom Burn: the counters on the card chosen before.
  if (step && step.do === 'lp' && step.countersOfLast) step = { ...step, countersOfLast: undefined, amount: step.countersOfLast * (Number(lastPicks[0] && lastPicks[0].card && lastPicks[0].card.counters) || 0) };
  if (step && step.do === 'lp' && step.countersLeft) { const c = self && (self.card || self); step = { ...step, countersLeft: undefined, amount: step.countersLeft * (Number(c && c.left && c.left.counters) || 0) }; }
  // The Dragon Dwelling in the Deep: the same, for ATK.
  if (step && step.do === 'stats' && step.countersLeft) { const c = self && (self.card || self); step = { ...step, countersLeft: undefined, atk: step.countersLeft * (Number(c && c.left && c.left.counters) || 0) }; }
  // Sabatiel: the highest ATK on the field.
  if (step && step.do === 'stats' && step.equal && step.equal.of === 'highest') step = { ...step, equal: undefined, atk: Math.max(0, ...liveMonsters(mine, theirs).filter((m) => !m.card.set).map((m) => m.atk)), def: 0 };
  // Thestalos the Mega Monarch: only if such a monster was Tributed for this card.
  if (step && step.ifTributed) { const c = self && (cardIn(((mine && mine.m1) || [])[self.index]) || self.card); step = { ...step, ifTributed: undefined, ...(((c && c.tributes) || []).some((t) => Object.entries(step.ifTributed).every(([k, v]) => t[k] === v)) ? {} : { amount: 0 }) }; }
  // Cloudian - Nimbusman: one for each WATER monster Tributed for it.
  // Double Payback: 1 for every 1000 damage you took. Ghostrick Doll: up to the number the last step changed.
  if (step && step.do === 'counter' && step.perDamage) step = { ...step, perDamage: undefined, n: step.n * Math.floor((Number(self && self.damage) || 0) / step.perDamage) };
  if (step && step.pick && step.pick.levelMaxMoved) step = { ...step, pick: { ...step.pick, levelMaxMoved: undefined, filter: { ...step.pick.filter, levelMax: Number(lastMoved) || 0 } } };
  if (step && step.do === 'counter' && step.perTributed) { const c = self && (cardIn(((mine && mine.m1) || [])[self.index]) || self.card); step = { ...step, perTributed: undefined, n: step.n * ((c && c.tributes) || []).filter((t) => t.attribute === step.perTributed).length }; }
  // Strong Wind Dragon: half the ATK of the Dragon Tributed for it (the strongest).
  if (step && step.do === 'stats' && step.halfTributed) { const c = self && cardIn(((mine && mine.m1) || [])[self.index]); step = { ...step, halfTributed: undefined, atk: Math.floor(Math.max(0, ...((c && c.tributes) || []).filter((t) => t.race === step.halfTributed).map((t) => Number(t.atk) || 0)) / 2) }; }
  // Great Maju Garzett.
  if (step && step.do === 'stats' && step.twiceTributed) { const c = self && cardIn(((mine && mine.m1) || [])[self.index]); step = { ...step, twiceTributed: undefined, set: { atk: 2 * Math.max(0, ...((c && c.tributes) || []).map((t) => Number(t.atk) || 0)) } }; }
  // Xyz Reborn: the monster just Summoned.
  if (step && step.do === 'attachThis') step = { ...step, to: lastPicks[0] && lastPicks[0].card ? lastPicks[0].card.id : null };
  // Dark Diviner: "becomes equal to this face-up card's current ATK".
  // Ogre of the Scarlet Sorrow (self.firstDirect, triggers.js): nothing once that monster is gone.
  if (step && step.do === 'stats' && step.set && step.set.atk === 'firstDirect') { const f = self && self.firstDirect; step = { ...step, set: f ? { atk: f.atk, def: f.def } : undefined }; }
  if (step && step.do === 'stats' && step.set && step.set.atk === 'selfNow') { const own = self && liveMonsters(mine, theirs).find((m) => sameCopy(m.card, self.card || self)); if (own) step = { ...step, set: { ...step.set, atk: own.atk } }; }
  // Staunch Defender: the monster chosen before, in a mark.
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('self')) step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'self' ? copyKey((self && (self.card || self)) || {}) : v])) };
  // Elemental Absorber: the Attribute of the monster banished for it.
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('attributeOfLast')) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'attributeOfLast' ? (c ? c.attribute : null) : v])) }; }
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('nameOfLast')) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'nameOfLast' ? (c ? c.name : null) : v])) }; }
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('last')) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'last' ? (c ? copyKey(c) : null) : v])) }; }
  // Number C40: the highest original ATK among the cards the step before destroyed.
  if (step && step.do === 'lp' && step.highestOfLast) step = { ...step, highestOfLast: undefined, amount: step.highestOfLast * Math.max(0, ...lastPicks.map((p) => Number(p && p.card && p.card.atk) || 0)) };
  if (step && step.pick && step.pick.filter && step.pick.filter.bannedBySelf === true) { const own = self && (self.card || self); step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, bannedBySelf: (own && copyKey(own)) || '(none)' } } }; }
  // Sword Hunter: the monsters this card destroyed by battle this turn (card.killedBy, top-rules.js).
  // Evigishki Gustkraken: "1 of them", the cards chosen before.
  if (step && step.pick && step.pick.amongLast) { const { amongLast, ...p } = step.pick; step = { ...step, pick: { ...p, filter: { ...p.filter, uidsIn: lastPicks.map((o) => o.card).filter(Boolean) } } }; }
  // Tuner Capture: the materials of the monster it reacts to.
  if (step && step.pick && step.pick.usedForBattled) {
    const at = self && self.battled, there = at && cardIn((((at.side === 'mine' ? mine : theirs) || {}).m1 || [])[at.index]);
    // Branch!: the monster is gone, so what it was made with is on the card that left.
    const made = at && at.materials ? { materialsUsed: at.materials } : there;
    const { usedForBattled, ...p } = step.pick;
    step = { ...step, pick: { ...p, filter: { ...p.filter, uidsIn: (made && made.materialsUsed) || [] } } };
  }
  if (step && step.pick && step.pick.filter && step.pick.filter.killedBySelf === true) { const own = self && (self.card || self); step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, killedBySelf: { id: own && own.id, turn } } } }; }
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('moved')) step = { ...step, movedBefore: Number(lastMoved) || 0 };
  if (step && step.do === 'draw' && step.upToHand) step = { ...step, upToHand: undefined, movedCount: true, n: Math.max(0, step.upToHand - ((mine && mine.hand) || []).filter(Boolean).length) };
  // Destiny Board: the next Spirit Message in order.
  if (step && step.pick && step.pick.nextMessage) step = { ...step, pick: { ...step.pick, nextMessage: undefined, filter: { ...step.pick.filter, named: nextSpiritMessage(mine) || '(none)', exactName: true } } };
  // Chain Destruction, Chain Disappearance: the name of the card chosen before, for that step too.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.nameOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, step: { ...step.step, pick: { ...step.step.pick, nameOfLast: undefined, filter: { ...step.step.pick.filter, names: [(before && before.name) || '(none)'] } } } };
  }
  // Darkfall: the names of all the cards the step before moved.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.namesOfLast) {
    step = { ...step, step: { ...step.step, pick: { ...step.step.pick, namesOfLast: undefined, filter: { ...step.step.pick.filter, names: ['(none)', ...lastPicks.map((p) => p && p.card && p.card.name).filter(Boolean)] } } } };
  }
  // Final Fusion: the ATK those monsters have now, together.
  if (step && step.do === 'lp' && step.liveSum) {
    const live = liveMonsters(mine, theirs);
    step = { ...step, liveSum: undefined, amount: -lastPicks.reduce((n, p) => { const m = live.find((x) => x.side === p.side && x.index === p.index); return n + ((m && m.atk) || 0); }, 0) };
  }
  // Vampire Lord: the kind of card declared, for the step the other player carries out.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.filter && step.step.pick.filter.kind === DECLARED) {
    step = { ...step, step: { ...step.step, pick: { ...step.step.pick, filter: { ...step.step.pick.filter, kind: declared || 'none' } } } };
  }
  // Spell Chronicle: the cards this copy banished, for the player who chooses among them.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.filter && step.step.pick.filter.bannedBySelf === true) {
    const own = self && (self.card || self);
    step = { ...step, step: { ...step.step, pick: { ...step.step.pick, filter: { ...step.step.pick.filter, bannedBySelf: (own && copyKey(own)) || '(none)' } } } };
  }
  // Abyssal Designator: a Type and an Attribute.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.filter && [step.step.pick.filter.race, step.step.pick.filter.attribute].includes(DECLARED)) {
    step = { ...step, step: { ...step.step, pick: { ...step.step.pick, filter: declaredFilter(step.step.pick.filter, declared) } } };
  }
  // Physical Double: a Token with the Level, Type, Attribute, ATK and DEF of the monster chosen before.
  // Star Siphon: a Token with that monster's current Level.
  if (step && step.do === 'token' && step.levelOfLast) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, levelOfLast: undefined, token: { ...step.token, level: (c && levelOf(c)) || 1 } }; }
  if (step && step.do === 'token' && step.copyOfLast) {
    let c = lastPicks[0] && lastPicks[0].card;
    // Battle Waltz: its current ATK, DEF, Type and Attribute.
    const live = step.copyNow && c && liveMonsters(mine, theirs).find((m) => sameCopy(m.card, c));
    if (live) c = { ...live.card, ...(live.card.kindNow || {}), atk: live.atk, def: live.def };
    step = { ...step, copyOfLast: undefined, copyNow: undefined, bornOfLast: undefined, ...(step.bornOfLast && c ? { bornFrom: copyKey(c) } : {}), token: { ...step.token, ...(c ? { race: c.race, attribute: c.attribute, level: Number(c.levelNow || c.level) || 1, atk: Math.max(0, Number(c.atk) || 0), def: Math.max(0, Number(c.def) || 0) } : {}) } };
  }
  // Dragonecro: a Token with the original Level and ATK of the monster it battled (the pick before).
  if (step && step.do === 'token' && step.statsOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, statsOfLast: undefined, token: { ...step.token, level: Number(before && (before.levelWas ?? before.level)) || 1, atk: Math.max(0, Number(before && before.atk) || 0) } };
  }
  // Neo Galaxy-Eyes Photon Dragon: "it can attack up to that many times".
  // Snowman Creator: as many counters as WATER monsters you control.
  if (step && step.do === 'distribute' && step.per) step = { ...step, per: undefined, n: countOf(step.per, { mine, theirs, self: self && self.card }) };
  // Feather Shot: an attack for each monster you control.
  if (step && step.extraMonsters) step = { ...step, extraMonsters: undefined, extraSet: Math.max(0, ((mine && mine.m1) || []).map(cardIn).filter(exists).length - 1) };
  if (step && step.attacksOfMoved) step = { ...step, attacksOfMoved: undefined, extraOfLast: undefined, orNone: undefined, extraSet: Math.max(step.orNone ? -1 : 0, (Number(lastMoved) || 0) - 1) };
  // Number 62: "ATK equal to the combined Ranks of all Xyz Monsters on the field x 200".
  if (step && step.do === 'stats' && step.rankSum) {
    const ranks = [mine, theirs].flatMap((b) => ((b && b.m1) || []).map(cardIn)).filter((c) => exists(c) && !c.set && /xyz/i.test(`${c.frameType || ''} ${c.type || ''}`))
      .reduce((n, c) => n + (Number(c.rank != null ? c.rank : c.level) || 0), 0);
    step = { ...step, rankSum: undefined, atk: ranks * step.rankSum };
  }
  // Utopia Roots, Naturia Strawberry: only if the card before is (or isn't) that kind.
  if (step && step.do === 'stats' && (step.lastIs || step.lastIsNot)) {
    const before = lastPicks[0] && lastPicks[0].card;
    const ok = before && (!step.lastIs || matchesFilter(before, step.lastIs)) && (!step.lastIsNot || !matchesFilter(before, step.lastIsNot));
    step = ok ? { ...step, lastIs: undefined, lastIsNot: undefined } : { ...step, lastIs: undefined, lastIsNot: undefined, levelOfLast: undefined, equal: undefined, atk: 0, def: 0 };
  }
  // Dark Highlander: the cards equipped to the monster chosen before.
  if (step && step.pick && step.pick.filter && step.pick.filter.equippedToLast) {
    const { equippedToLast, ...f } = step.pick.filter, last = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...f, equippedToId: last ? { id: last.id, ...uidOf(last) } : null } } };
  }
  // Dragon Laser: '1 "Trigon" equipped to a face-up "Delta Tri" you control'.
  if (step && step.pick && step.pick.filter && typeof step.pick.filter.wearer === 'string') {
    const { wearer, ...f } = step.pick.filter;
    const hosts = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && c.name === wearer);
    step = { ...step, pick: { ...step.pick, filter: { ...f, equippedToAny: hosts.map((c) => ({ id: c.id, ...uidOf(c) })) } } };
  }
  if (step && step.pick && step.pick.filter && step.pick.filter.equippedToSelf) {
    const { equippedToSelf, ...f } = step.pick.filter;
    step = { ...step, pick: { ...step.pick, filter: { ...f, equippedToId: self ? { id: (self.card || self).id, ...uidOf(self.card || self) } : null } } };
  }
  // "gains 200 ATK for each card in your opponent's hand" (step.per), "equal to that monster's Level
  // x 200" (step.levelOfLast: a Rank is kept as the Level).
  if (step && step.do === 'stats' && (step.per || step.levelOfLast)) {
    const own = self && self.card && !self.desc ? self.card : self;
    const before = lastPicks[0] && lastPicks[0].card;
    const k = step.per ? countOf(step.per, { mine, theirs, self: own, moved: lastMoved }) : Number(before && (before.level || before.rank)) || 0;
    step = { ...step, per: undefined, levelOfLast: undefined, atk: (step.atk || 0) * k, def: (step.def || 0) * k };
  }
  // Amounts of the damage you just took (self.damage, triggers.js damageTaken): "ATK less than or equal
  // to the battle damage you took" (Damage Condenser), "Its ATK/DEF are each equal to ..." (Gorz's
  // Token), "gain LP equal to ..." (The Golden Apples).
  if (step && step.pick && step.pick.atkMaxDamage) step = { ...step, pick: { ...step.pick, atkMaxDamage: undefined, filter: { ...step.pick.filter, atkMax: Number(self && self.damage) || -1 } } };
  if (step && step.do === 'lp' && step.ofDamage) step = { ...step, ofDamage: undefined, amount: step.ofDamage * (Number(self && self.damage) || 0) };
  if (step && step.do === 'token' && step.statsOfDamage) step = { ...step, statsOfDamage: undefined, token: { ...step.token, atk: Number(self && self.damage) || 0, def: Number(self && self.damage) || 0 } };
  // Beelze: "This card gains ATK equal to the damage you took" (stats step.ofDamage: { atk, def } times it).
  if (step && step.do === 'stats' && step.ofDamage) { const n = Number(self && self.damage) || 0; step = { ...step, ofDamage: undefined, atk: (step.ofDamage.atk || 0) * n, def: (step.ofDamage.def || 0) * n }; }
  // Blast Magician: "with ATK less than or equal to the number of counters you removed x 700".
  if (step && step.pick && step.pick.atkPerMoved) step = { ...step, pick: { ...step.pick, atkPerMoved: undefined, filter: { ...step.pick.filter, atkMax: step.pick.atkPerMoved * (Number(lastMoved) || 0) } } };
  // That Wacky Magic!: "DEF less than or equal to the number of Spell Cards you banished x 300".
  if (step && step.pick && step.pick.defPerMoved) step = { ...step, pick: { ...step.pick, defPerMoved: undefined, filter: { ...step.pick.filter, defMax: step.pick.defPerMoved * (Number(lastMoved) || 0) } } };
  // Psychic Commander, Bark of Dark Ruler: that many times the LP just paid (payMultiple, card.paidLp).
  // Star Blast: 1 Level for each 500 LP paid.
  if (step && step.do === 'level' && step.perPaid) { const row = self && mine && (self.zone === 'spelltraps' ? mine.st : mine.m1), c = row && cardIn(row[self.index]); step = { ...step, perPaid: undefined, by: -Math.floor((Number(c && c.paidLp) || 0) / step.perPaid) }; }
  if (step && step.do === 'stats' && step.ofPaid) { const row = self && mine && (self.zone === 'spelltraps' ? mine.st : mine.m1), c = row && cardIn(row[self.index]), n = Number(c && c.paidLp) || 0; step = { ...step, ofPaid: undefined, atk: step.atk * n, def: step.def * n }; }
  // Heroic Advance: a monster other than the one attacked.
  if (step && step.pick && step.pick.notBattled) { const b = self && self.battled; step = { ...step, pick: { ...step.pick, notBattled: undefined, ...(b ? { filter: { ...step.pick.filter, places: ((mine && mine.m1) || []).map((_, i) => i).filter((i) => i !== b.index).map((i) => `mine:${i}`) } } : {}) } }; }
  // Blockman: how many of your turns it was face-up for, this one included.
  if (step && step.upToCount && step.upToCount.self === 'myTurnsUp') {
    const c = (self && (self.card || self)) || {}, from = Number(c.flippedTurn ?? c.summonedTurn ?? turn), last = myTurn === false ? turn - 1 : turn;
    step = { ...step, upToCount: { ...step.upToCount, fixed: last < from ? 0 : Math.floor((last - from) / 2) + 1 } };
  }
  // Future Glow: the Level of the monster banished for it.
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('raceOfLast')) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'raceOfLast' ? (c && c.race) || null : v])) }; }
  if (step && step.toOwnerOfLast) step = { ...step, toOwnerOfLast: undefined, ...(lastPicks[0] && lastPicks[0].side === 'theirs' ? { toTheirs: true } : {}) };
  if (step && step.do === 'token' && step.nSeeds) step = { ...step, nSeeds: undefined, asMany: true, n: Math.max(1, ...((mine && mine.graveyard) || []).map((c) => (c && c.seedLoss && c.seedLoss.turn === turn ? Math.floor(c.seedLoss.n / 500) : 0))) };
  if (step && step.do === 'token' && step.nMark) step = { ...step, nMark: undefined, asMany: true, n: Math.max(1, Number(self && self.card && self.card[step.nMark]) || 0) };
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('levelOfLast')) { const c = lastPicks[0] && lastPicks[0].card; step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'levelOfLast' ? Number(c && (c.levelNow || c.level)) || 0 : v])) }; }
  // Counterforce: the difference in ATK the moment found; Spirit of the Pot of Greed: 1 more card for each.
  if (step && step.momentGap) step = { ...step, momentGap: undefined, amount: step.momentGap * Math.abs(Number(self && self.battled && self.battled.gap) || 0) };
  if (step && step.do === 'draw' && self && self.card && self.card.name === 'Pot of Greed') step = { ...step, n: (Number(step.n) || 0) + [mine, theirs].flatMap((b) => ((b && b.m1) || []).map(cardIn)).filter((c) => exists(c) && !c.set && !c.negated && !c.defensePosition && c.name === 'Spirit of the Pot of Greed').length };
  // Power Frame: how far the attacked monster's ATK is below the attacker's (self.battled: moments.js).
  if (step && step.do === 'mark' && step.set && Object.values(step.set).includes('gap')) step = { ...step, set: Object.fromEntries(Object.entries(step.set).map(([k, v]) => [k, v === 'gap' ? Math.max(0, Number(self && self.battled && self.battled.gap) || 0) : v])) };
  // Corrupted Keys: Tokens with the ATK the chosen Xyz Monster has now, gone when it is (top-rules.js).
  if (step && step.do === 'token' && step.keysOfLast) {
    const o = lastPicks[0], there = o && liveMonsters(mine, theirs).find((x) => x.side === o.side && x.index === o.index);
    step = { ...step, keysOfLast: undefined, ...(o && o.card ? { keysOf: copyKey(o.card) } : {}), token: { ...step.token, atk: Math.max(0, Number(there && there.atk) || 0) } };
  }
  // Covering Fire: a monster other than the one in the battle.
  if (step && step.pick && step.pick.notBattling) { const b = self && self.battling; step = { ...step, pick: { ...step.pick, notBattling: undefined, ...(b ? { filter: { ...step.pick.filter, places: ((mine && mine.m1) || []).map((_, i) => i).filter((i) => i !== b.index).map((i) => `mine:${i}`) } } : {}) } }; }
  // Tragoedia: "with the same Level the sent monster had"; Fabled Raven-like costs: the card before.
  if (step && step.pick && step.pick.levelOfLast) { const before = lastPicks[0] && lastPicks[0].card; step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, level: Number(before && before.level) || -1 } } }; }
  // Amounts added up from the field. tally 'materials': every Xyz Material (Night Papilloperative);
  // 'foeXyzAtk': the ATK of their face-up Xyz Monsters (Unformed Void); 'myDef': the original DEF of
  // your face-up monsters (Unity).
  if (step && step.do === 'stats' && step.tally) {
    const ups = (b) => ((b && b.m1) || []).map(cardIn).filter((c) => c && c.exists && !c.set);
    const add = (list, f) => list.reduce((n, c) => n + Math.max(0, Number(f(c)) || 0), 0);
    const n = step.tally === 'materials' ? add([...ups(mine), ...ups(theirs)], (c) => (c.xyzMaterials || []).length)
      : step.tally === 'foeXyzAtk' ? add(ups(theirs).filter((c) => /xyz/i.test(`${c.frameType || ''} ${c.type || ''}`)), (c) => c.atk)
        : add(ups(mine), (c) => c.originalDef ?? c.def);
    step = step.set ? { ...step, tally: undefined, set: { def: n } } : { ...step, tally: undefined, atk: (step.atk || 0) * n, def: (step.def || 0) * n };
  }
  // Number C73: "equal to the ATK of the opponent's monster it is battling" (self.battled).
  if (step && step.do === 'stats' && step.equal && step.equal.of === 'battled') {
    const b = self && self.battled;
    const board = b && (b.side === 'mine' ? mine : theirs);
    const here = b && board && board.m1 && cardIn(board.m1[b.index]);
    step = here && sameCopy(here, b) ? resolveEqual(step, here) : { ...step, equal: undefined, atk: 0, def: 0 };
  }
  // "the declared Type": what the "declare" step before chose.
  if (step && step.pick && step.pick.filter && (step.pick.filter.race === DECLARED || step.pick.filter.attribute === DECLARED || step.pick.filter.notAttribute === DECLARED || step.pick.filter.kind === DECLARED)) {
    const f = { ...step.pick.filter };
    if (f.notAttribute === DECLARED) f.notAttribute = saidOf(declared, 'attribute') || '(none declared)';
    for (const k of ['race', 'attribute', 'kind']) if (f[k] === DECLARED) f[k] = saidOf(declared, k) || '(none declared)';
    step = { ...step, pick: { ...step.pick, filter: f } };
  }
  // "whose Level is equal to the number of Spell Counters you removed" (Magical Exemplar).
  if (step && step.pick && step.pick.levelOfRemoved) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, level: Number(lastMoved) || -1 } } };
  if (step && step.pick && step.pick.levelMaxOf) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, levelMax: countOf(step.pick.levelMaxOf, { mine, self }) } } };
  // "the same Attribute that the sent monster had" (Mask Change): the card chosen before.
  if (step && step.pick && step.pick.attributeOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, attribute: (before && before.attribute) || 'none' } } };
  }
  // Jewels of the Valiant: any other Attribute.
  if (step && step.pick && step.pick.notAttributeOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, notAnyOf: [{ attribute: (before && before.attribute) || 'none' }] } } };
  }
  // Tail Swipe: face-down, or a lower Level than the monster chosen before.
  if (step && step.pick && step.pick.lowerOrDown) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, anyOf: [{ faceDown: true }, { faceUp: true, levelMin: 1, levelMax: (before ? levelOf(before) : 0) - 1 }] } } };
  }
  // "with the same Type as that monster" (Tribe-Shocking Virus).
  if (step && step.pick && step.pick.raceOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, race: (before && before.race) || 'none' } } };
  }
  // "attach ... to that face-up Xyz Monster" (Numbers Overlay Boost): the monster chosen before.
  if (step && step.attachToLast) {
    const at = lastPicks[0];
    // Evo-Singularity: the monster the step before Summoned (picked from the Extra Deck), or the one that
    // step's card went under.
    const under = (c) => at && at.card && c && c.exists && (sameCopy(c, at.card) || (c.xyzMaterials || []).some((m) => sameCopy(m, at.card)));
    const i = at && !(at.zone === 'monsters' && at.side === 'mine') ? ((mine && mine.m1) || []).findIndex((z) => under(cardIn(z))) : -1;
    step = { ...step, host: i >= 0 ? { index: i, card: cardIn(mine.m1[i]) } : at && at.zone === 'monsters' && at.side === 'mine' ? { index: at.index, card: at.card } : null };
  }
  if (step && step.extraOfLast) step = { ...step, extra: Number(lastMoved) || 0 };
  // Rank-Up-Magic: the monster to bring out, from the target chosen before it: Ranks higher, and the
  // same Type, Attribute or number. onto: the target goes under it, with its materials.
  if (step && step.rankUp) {
    const at = lastPicks[0];
    const was = at && at.card;
    const u = step.rankUp;
    const rankNow = was ? Number(was.level) || Number(was.rank) || 0 : -1;
    // Excaliburn: any Rank. Numeron Fall: a lower Rank.
    const filter = { ...step.pick.filter, ...(!was ? { rank: -1 } : u.any ? {} : u.below ? { rankMax: rankNow - 1 } : { rank: rankNow + u.by }),
      ...(u.sameRace && was ? { race: was.race } : {}), ...(u.sameAttribute && was ? { attribute: was.attribute } : {}), ...(u.sameNumber ? { number: was ? numberOf(was) : -1 } : {}) };
    step = { ...step, rankUp: undefined, ...(u.fromGrave ? { graveUnder: lastPicks.map((o) => ({ side: o.side, key: copyKey(o.card) })) } : { onto: was ? { side: at.side, index: at.index, id: was.id } : null }), pick: { ...step.pick, filter } };
  }
  // Rank-Up-Magic Astral Force: "the 1 Xyz Monster you control with the highest Rank".
  if (step && step.pick && step.pick.highestRank) {
    const ranks = ((mine && mine.m1) || []).map(cardIn).filter((c) => exists(c) && !c.set && /xyz/i.test(`${c.frameType || ''} ${c.type || ''}`)).map((c) => Number(c.level) || Number(c.rank) || 0);
    step = { ...step, pick: { ...step.pick, highestRank: undefined, filter: { ...step.pick.filter, rank: ranks.length ? Math.max(...ranks) : -1 } } };
  }
  // Numeron Force: "cards other than this card and the monster Summoned by it".
  if (step && step.pick && step.pick.notLast) step = { ...step, pick: { ...step.pick, notLast: undefined, filter: { ...step.pick.filter, notIds: lastPicks.map((p) => p && copyKey(p.card)) } } };
  // Barian's Force: the material goes to the monster the step before Summoned.
  if (step && step.do === 'stealMaterial') step = { ...step, toId: lastPicks[0] && copyKey(lastPicks[0].card) };
  // DNA Surgery: the declared Type stays on this card.
  if (step && step.do === 'keepDeclared') step = { ...step, value: declared };
  // Galaxy-Eyes Photon Dragon: "gains 500 ATK for each material it had when it was banished".
  if (step && step.do === 'later' && step.gainPerMaterial) {
    const had = lastPicks[0] && lastPicks[0].card;
    step = { ...step, gainPerMaterial: undefined, gain: step.gainPerMaterial * (((had && had.xyzMaterials) || []).length) };
  }
  // Ancient Fairy Dragon: not the names the step before took.
  if (step && step.pick && step.pick.notNamesOfLast) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, notNames: lastPicks.map((p) => p && p.card && p.card.name).filter(Boolean) } } };
  // Roulette Barrel: "roll a six-sided die twice, choose 1 result": either face (lastMoved, the rolls).
  if (step && step.pick && step.pick.levelsOfRoll) step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, levels: (Array.isArray(lastMoved) ? lastMoved : [lastMoved]).map(Number) } } };
  // Spore: "increase its Level by the Level of that banished monster" (the cost before).
  if (step && step.levelPlusOfLast) { const before = lastPicks[0] && lastPicks[0].card; step = { ...step, levelPlusOfLast: undefined, levelPlus: Number(before && before.level) || 0 }; }
  // Kuraz the Light Monarch: "each player can draw 1 card for each of the cards they controlled that
  // was destroyed": the cards the step before took from that player's side.
  if (step && step.drawOfSide) step = { ...step, n: lastPicks.filter((p) => p && p.side === step.drawOfSide).length, drawOfSide: undefined, movedCount: true };
  // Pineapple Blast: until they control as many monsters as you.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.nGap) { const held = (b) => ((b && b.m1) || []).map(cardIn).filter(exists).length; step = { ...step, step: { ...step.step, pick: { ...step.step.pick, nGap: undefined, n: Math.max(1, held(theirs) - held(mine)) } } }; }
  // Virus Cannon: as many as were Tributed.
  // Extra Gate: the Level declared.
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.levelDeclared) step = { ...step, step: { ...step.step, pick: { ...step.step.pick, levelDeclared: undefined, filter: { ...step.step.pick.filter, level: Number([].concat(declared)[0]) || -1 } } } };
  // Pandemonium: a lower Level than the monster destroyed, in either player's Deck.
  const under = step && ((step.pick && step.pick.levelUnderBattled && step) || (step.step && step.step.pick && step.step.pick.levelUnderBattled && step.step));
  if (under) {
    const b = self && self.battled, row = b && (b.side === 'theirs' ? theirs : mine), c = row && (row.graveyard || []).find((x) => x && sameCopy(x, b));
    const low = { ...under, pick: { ...under.pick, levelUnderBattled: undefined, filter: { ...under.pick.filter, levelMin: 1, levelMax: c ? levelOf(c) - 1 : -1 } } };
    step = under === step ? low : { ...step, step: low };
  }
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.nReturned) step = { ...step, step: pickNow(step.step, { mine, theirs, self, lastPicks, turn }) };
  if (step && step.do === 'lp' && step.halfPaidLastTurn) { const c = self && mine && cardIn((mine.st || [])[self.index]); step = { ...step, halfPaidLastTurn: undefined, amount: Math.floor(paidLastTurn(c, turn) / 2) }; }
  // Don Thousand's Throne: 500 for each time you took battle damage this turn (card.hits).
  if (step && step.do === 'lp' && step.perHit) { const c = self && mine && cardIn((mine.st || [])[self.index]); step = { ...step, perHit: undefined, amount: (step.amount || 0) + step.perHit * (c && c.hits && c.hits.turn === turn ? c.hits.n : 0) }; }
  if (step && step.do === 'theirStep' && step.step && step.step.pick && step.step.pick.nMoved) step = { ...step, step: { ...step.step, pick: { ...step.step.pick, nMoved: undefined, n: Math.max(1, Number(lastMoved) || 0) } } };
  // Spawn Alligator: a monster this card was Tribute Summoned with.
  if (step && step.pick && step.pick.usedForSelf) step = { ...step, pick: { ...step.pick, usedForSelf: undefined, filter: { ...step.pick.filter, names: ((self && self.card && (self.card.tributes || (self.card.left && (self.card.left.used || []).map((name) => ({ name }))))) || []).map((t) => t && t.name).filter(Boolean).concat('(none)') } } };
  // Nordic Relic Laevateinn: a monster that destroyed another by battle this turn (card.killedBy on that one).
  if (step && step.pick && step.pick.killerNow) step = { ...step, pick: { ...step.pick, killerNow: undefined, filter: { ...step.pick.filter, ids: [mine, theirs].flatMap((b) => [...((b && b.graveyard) || []), ...((b && b.banishedZone) || [])]).filter((c) => c && c.killedBy && c.killedBy.turn === turn).map((c) => c.killedBy.uid || c.killedBy.id) } } };
  // Dawn of the Herald: the monsters Tributed for the Ritual Summon it saw (self.battled).
  if (step && step.pick && step.pick.tributedFor) {
    const b = self && self.battled;
    const board = b && (b.side === 'theirs' ? theirs : mine);
    const here = b && board && board.m1 && cardIn(board.m1[b.index]);
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, ids: (here && sameCopy(here, b) && here.ritualTributes) || [] } } };
  }
  // Mirror Ladybug: the total Levels of your other face-up monsters.
  if (step && step.do === 'level' && step.sumOthers) {
    const at = self && self.zone === 'monsters' ? self.index : -1;
    step = { ...step, set: ((mine && mine.m1) || []).reduce((n, z, i) => { const c = cardIn(z); return i !== at && exists(c) && !c.set ? n + levelOf(c) : n; }, 0) };
  }
  // Egotistical Ape: by the Level of the monster just sent. Symphonic Warrior Basses: by the cards in your hand.
  if (step && step.do === 'level' && (step.byLevelOfLast || step.byHand)) {
    const last = lastPicks[0] && lastPicks[0].card;
    step = { ...step, by: step.byHand ? ((mine && mine.hand) || []).filter(Boolean).length : step.byLevelOfLast * (Number(last && last.level) || 0) };
  }
  if (step && step.pick && step.pick.nameOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, named: (before && before.name) || '(none)', exactName: true } } };
  }
  if (step && step.pick && step.pick.atkBelowBattled) {
    const b = self && self.battled;
    const room = { hostBoard: mine, guestBoard: theirs };
    const atk = b && b.zone === 'monsters' ? currentStats(room, b.side === 'theirs' ? 'guestBoard' : 'hostBoard', b.index).atk : null;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, atkMax: atk == null ? -1 : atk - 1 } } };
  }
  // Blackwing - Silverwind: "with DEF lower than this card's ATK": this card's ATK now.
  if (step && step.pick && step.pick.belowSelf && self && self.zone === 'monsters') {
    const own = currentStats({ hostBoard: mine, guestBoard: theirs }, 'hostBoard', self.index);
    const key = step.pick.belowSelf.stat === 'def' ? 'defMax' : 'atkMax';
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, [key]: (own[step.pick.belowSelf.of] || 0) - 1 } } };
  }
  // The cards an amount is capped by: the one paid or chosen before (its ATK as it was there), or this card.
  if (step && step.pick && (step.pick.capLast || step.pick.capSelf)) {
    const { capLast, capSelf, paid, ...pick } = step.pick;
    const cap = capLast || capSelf;
    const before = lastPicks[0];
    const own = self && self.zone === 'monsters' ? currentStats({ hostBoard: mine, guestBoard: theirs }, 'hostBoard', self.index) : self && (self.card || self);
    const from = capLast ? before && before.card : own;
    step = { ...step, pick: { ...pick, filter: { ...pick.filter, [cap.stat === 'def' ? 'defMax' : 'atkMax']: from ? Math.max(0, Number(from[cap.of]) || 0) : -1 } } };
  }
  // "ATK less than or equal to that target's ATK" (Hero Blast): the card chosen before.
  if (step && step.pick && step.pick.atkOfLast) {
    const before = lastPicks[0] && lastPicks[0].card;
    step = { ...step, pick: { ...step.pick, filter: { ...step.pick.filter, atkMax: before ? Number(before.atk) || 0 : -1 } } };
  }
  // "for each "Bujin" card sent by this effect" (step.perLast: { filter }), "if any "Lightsworn" monsters
  // were sent" (step.perLast.any): among the cards the step before moved.
  if (step && step.do === 'stats' && step.perLast) {
    const hits = countMoved(lastPicks, step.perLast.filter);
    const k = step.perLast.any ? Math.min(1, hits) : hits;
    step = { ...step, perLast: undefined, atk: (step.atk || 0) * k, def: (step.def || 0) * k };
  }
  if (step && step.do === 'stats' && step.perMoved) {
    const k = Number(lastMoved) || 0;
    step = { ...step, perMoved: undefined, atk: (step.atk || 0) * k, def: (step.def || 0) * k };
  }
  // Fabled Raven: a Level for each card the step before moved.
  if (step && step.do === 'level' && step.perMoved) step = { ...step, perMoved: undefined, movedBefore: Number(lastMoved) || 0, by: (step.by || 0) * (Number(lastMoved) || 0) };
  if (step && step.do === 'level' && step.levelOfLast) {
    // Greed Quasar: the monster it destroyed by battle (step.killed).
    const at = step.killed && self && self.battled, row = at && (at.side === 'theirs' ? theirs : mine);
    const before = at ? at.card || (row && ((row.graveyard || []).find((x) => x && sameCopy(x, at)) || cardIn((row.m1 || [])[at.index]))) : lastPicks[0] && lastPicks[0].card;
    const own = self && (self.card || self);
    // Give and Take: "increase the Level of 1 monster you control by the Level of the Special Summoned monster".
    if (step.by) step = { ...step, levelOfLast: undefined, by: step.by * (Number(before && before.level) || 0) };
    else step = { ...step, levelOfLast: undefined, set: Math.max(1, (before ? levelOf(before) : Number(own && own.level)) || 1) };
  }
  // "this card gains ATK equal to that monster's ATK" (step.equal.of 'last'): the card chosen before.
  if (step && step.do === 'stats' && step.equal && step.equal.of === 'last') {
    const before = lastPicks[0] && lastPicks[0].card;
    step = before ? resolveEqual(step, before) : { ...step, equal: undefined, atk: 0, def: 0 };
  }
  // "inflict 500 damage to its controller" (Stamping Destruction): the side of the card picked before.
  if (step && step.do === 'lp' && step.who === 'controllerOfLast') {
    const before = lastPicks[0];
    step = before ? { ...step, who: before.side === 'theirs' ? 'opponent' : 'me' } : { ...step, who: 'opponent', amount: 0 };
  }
  // Brionac, Detonate, Delg: "the same number of", "up to the number of cards destroyed by this
  // effect": as many as the step before moved (the reader wrote MOVED_N for it).
  if (step && step.pick && step.pick.n === MOVED_N) step = { ...step, pick: { ...step.pick, n: Math.max(0, Number(lastMoved) || 0), sameAsMoved: true } };
  if (step && ['draw', 'millTheirs', 'drawTheirs', 'mill'].includes(step.do) && step.n === MOVED_N && !step.movedCount) step = { ...step, n: Math.max(0, Number(lastMoved) || 0), movedCount: true };
  const of = step && step.pick && step.pick.countOf;
  if (!of) return step;
  // Bujintei Tsukuyomi: the Xyz Materials it had when it left the field (card.left, revivals.js).
  if (of.leftMaterials) { const own = self && (self.card || self); return { ...step, pick: { ...step.pick, n: ((own && own.left && own.left.materials) || []).length } }; }
  const yours = ['m1', 'st'].flatMap((row) => ((mine && mine[row]) || []).map(cardIn)).filter((c) => exists(c) && !c.set && matchesFilter(c, of.filter));
  return { ...step, pick: { ...step.pick, n: yours.length } };
}

// What's wrong with the cards chosen for pick.totalLevel { sum, most }, or null.
export function totalLevelProblem(total, cards) {
  if (!total || total.sum == null) return null;
  const got = cards.reduce((n, c) => n + levelOf(c), 0);
  if (total.most ? got <= total.sum : got === total.sum) return null;
  return `Their Levels add up to ${got}, and must add up to ${total.most ? `${total.sum} or less` : `exactly ${total.sum}`}.`;
}
// Whether some of these cards can add up to that total at all.
export function totalLevelPossible(total, cards) {
  if (!total || total.sum == null) return true;
  let sums = new Set([0]);
  for (const c of cards) { const l = levelOf(c); if (l > 0) sums = new Set([...sums, ...[...sums].map((n) => n + l).filter((n) => n <= total.sum)]); }
  return total.most ? sums.size > 1 : total.sum > 0 && sums.has(total.sum);
}

// Skill Prisoner: a monster effect that targeted a guarded card is negated when it resolves.
export const prisonerOf = (card, step, picks, turn) => (step && step.pick && step.pick.target && !step.cost && /Monster/.test((card && card.type) || '') ? (picks || []).map((p) => p && p.card).find((c) => c && turn != null && c.prisonerTurn === turn) || null : null);
