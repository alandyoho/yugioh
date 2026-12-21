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

const RACES = ['Aqua', 'Beast-Warrior', 'Beast', 'Dinosaur', 'Divine-Beast', 'Dragon', 'Fairy', 'Fiend', 'Fish',
  'Insect', 'Machine', 'Plant', 'Psychic', 'Pyro', 'Reptile', 'Rock', 'Sea Serpent', 'Spellcaster', 'Thunder',
  'Warrior', 'Winged Beast', 'Zombie'];
const ATTRIBUTES = ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'];
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
const SLOTS = [1, 2, 3, 4, 5];

// ---- which cards: "1 Level 4 or lower Warrior monster", "all Spell and Trap Cards" ----
// Returns { n, all, upTo, filter } or null if any word isn't understood.
export function parseWhich(text) {
  let t = ` ${text.replace(/\s+/g, ' ').trim()} `;
  const out = { n: 1, all: false, upTo: false, filter: {} };
  const f = out.filter;
  const take = (re, fn) => { const m = t.match(re); if (!m) return false; fn(m); t = t.replace(re, ' '); return true; };
  take(/^ (?:up to (\d|one|two|three|five) )/i, (m) => { out.upTo = true; out.n = NUMBERS[m[1].toLowerCase()]; });
  if (!out.upTo) take(/^ (all|\d|an?|one|two|three|four|five) /i, (m) => { if (/^all$/i.test(m[1])) out.all = true; else out.n = NUMBERS[m[1].toLowerCase()]; });
  take(/ other /i, () => { f.other = true; });
  take(/ face-up /i, () => { f.faceUp = true; });
  take(/ face-down /i, () => { f.faceDown = true; });
  take(/ "([^"]+)" /, (m) => { f.named = m[1]; });
  take(/ Level (\d+) or (lower|higher) /i, (m) => { if (/lower/i.test(m[2])) f.levelMax = Number(m[1]); else f.levelMin = Number(m[1]); });
  take(/ Level (\d+) /i, (m) => { f.level = Number(m[1]); });
  take(/ with (\d+) or (less|more) (ATK|DEF) /i, (m) => { f[`${m[3].toLowerCase()}${/less/i.test(m[2]) ? 'Max' : 'Min'}`] = Number(m[1]); });
  for (const a of ATTRIBUTES) take(new RegExp(` ${a} `), () => { f.attribute = a; });
  for (const r of RACES) take(new RegExp(` ${r}(?:-Type)? `), () => { f.race = r; });
  take(/ (Normal|Effect|Ritual|Fusion|Synchro|Xyz|Tuner|Gemini|Spirit|Toon|Union|Flip) (?=monsters?\b|Monsters?\b)/, (m) => { f.frame = m[1].toLowerCase(); });
  // What kind of card.
  const kinds = [
    [/ (?:Spell (?:and|or|\/) Trap|Spell\/Trap) Cards? | Spells? and Traps? | Spell\/Traps? | Spell or Trap Cards? /i, 'spelltrap'],
    [/ (Field|Equip|Continuous|Quick-Play|Ritual|Normal) Spell(?: Cards?|s)? /i, 'spell'],
    [/ (Continuous|Counter|Normal) Trap(?: Cards?|s)? /i, 'trap'],
    [/ Spell(?: Cards?|s)? /i, 'spell'],
    [/ Trap(?: Cards?|s)? /i, 'trap'],
    [/ (?:monsters?|Monsters?|monster\(s\)) /, 'monster'],
    [/ cards?\(?s?\)? | card\(s\) /i, 'card'],
  ];
  for (const [re, kind] of kinds) {
    if (take(re, (m) => { if (m[1] && kind !== 'spelltrap') f.sub = m[1]; })) { f.kind = kind; break; }
  }
  if (!f.kind && f.named) f.kind = 'card';
  if (!f.kind) return null;
  if (t.trim()) return null; // a word we don't understand
  return out;
}

export function matchesFilter(card, filter = {}) {
  if (!card) return false;
  const type = card.type || '';
  const monster = /Monster/.test(type);
  if (filter.kind === 'monster' && !monster) return false;
  if (filter.kind === 'spell' && !/Spell/.test(type)) return false;
  if (filter.kind === 'trap' && !/Trap/.test(type)) return false;
  if (filter.kind === 'spelltrap' && monster) return false;
  if (filter.sub && (filter.kind === 'spell' || filter.kind === 'trap') && card.race !== filter.sub) return false;
  if (filter.named && card.name !== filter.named && !(card.name || '').includes(filter.named) && card.archetype !== filter.named) return false;
  if (filter.attribute && card.attribute !== filter.attribute) return false;
  if (filter.race && card.race !== filter.race) return false;
  const level = Number(card.level);
  if (filter.level !== undefined && level !== filter.level) return false;
  if (filter.levelMax !== undefined && !(level <= filter.levelMax)) return false;
  if (filter.levelMin !== undefined && !(level >= filter.levelMin)) return false;
  if (filter.atkMax !== undefined && !(Number(card.atk) <= filter.atkMax)) return false;
  if (filter.atkMin !== undefined && !(Number(card.atk) >= filter.atkMin)) return false;
  if (filter.defMax !== undefined && !(Number(card.def) <= filter.defMax)) return false;
  if (filter.defMin !== undefined && !(Number(card.def) >= filter.defMin)) return false;
  if (filter.frame) {
    const frame = (card.frameType || '').toLowerCase();
    if (filter.frame === 'tuner' || ['gemini', 'spirit', 'toon', 'union', 'flip'].includes(filter.frame)) {
      if (!new RegExp(filter.frame, 'i').test(type)) return false;
    } else if (!frame.startsWith(filter.frame)) return false;
  }
  return true;
}

// ---- places: "from your Deck", "in either GY", "your opponent controls" ----
const PLACES = [
  [/\bfrom your hand or Deck\b/i, ['hand', 'deck'], 'mine'],
  [/\bfrom your Deck or (?:GY|Graveyard)\b/i, ['deck', 'graveyard'], 'mine'],
  [/\bfrom your (?:GY|Graveyard) or Deck\b/i, ['graveyard', 'deck'], 'mine'],
  [/\bfrom your hand or (?:GY|Graveyard)\b/i, ['hand', 'graveyard'], 'mine'],
  [/\bfrom your Extra Deck\b/i, ['extraDeck'], 'mine'],
  [/\bfrom your Deck\b/i, ['deck'], 'mine'],
  [/\bfrom your hand\b/i, ['hand'], 'mine'],
  [/\bfrom your (?:GY|Graveyard)\b/i, ['graveyard'], 'mine'],
  [/\bfrom (?:either player's|either) (?:GY|Graveyard)\b|\bin (?:either player's|either) (?:GY|Graveyard)\b/i, ['graveyard'], 'either'],
  [/\bin your opponent's (?:GY|Graveyard)\b|\bfrom your opponent's (?:GY|Graveyard)\b/i, ['graveyard'], 'theirs'],
  [/\bin your (?:GY|Graveyard)\b/i, ['graveyard'], 'mine'],
  [/\bthat are banished\b|\bbanished\b(?= ?$)/i, ['banished'], 'either'],
  [/\byour opponent controls\b|\bon your opponent's (?:side of the )?field\b/i, ['field'], 'theirs'],
  [/\byou control\b|\bon your (?:side of the )?field\b/i, ['field'], 'mine'],
  [/\bon the field\b/i, ['field'], 'either'],
];
function place(text) {
  for (const [re, from, side] of PLACES) {
    if (re.test(text)) return { from, side, rest: text.replace(re, ' ').replace(/\s+/g, ' ').trim() };
  }
  return null;
}
const fieldZones = (filter) => (filter.kind === 'monster' ? ['monsters'] : filter.kind === 'spell' || filter.kind === 'trap' || filter.kind === 'spelltrap' ? ['spelltraps'] : ['monsters', 'spelltraps']);
function pickOf(text, defaults) {
  const p = place(text) || (defaults ? { ...defaults, rest: text } : null);
  if (!p) return null;
  const which = parseWhich(p.rest);
  if (!which) return null;
  const from = p.from.flatMap((z) => (z === 'field' ? fieldZones(which.filter) : [z]));
  return { from, side: p.side, filter: which.filter, n: which.n, all: which.all, upTo: which.upTo };
}

// "this card", "this card from your hand", "this card from your GY": the card being used.
const SELF = /^this card(?: from your (hand|GY|Graveyard|hand or GY|hand or Graveyard))?(?: to the (?:GY|Graveyard))?$/i;
const selfPick = (text) => (SELF.test(text.trim()) ? { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false } : null);

// ---- one clause ----
const PRONOUN = /^(?:it|them|that target|those targets|that monster|that card|the targets?|those monsters|those cards)\b/i;
const COUNT = '(\\d|an?|one|two|three)';
function clause(raw, target) {
  const c = raw.replace(/^(?:you can|then|and|also)\s+/i, '').replace(/[.,]$/, '').trim();
  let m;
  if ((m = c.match(new RegExp(`^draw ${COUNT} cards?$`, 'i')))) return { do: 'draw', n: NUMBERS[m[1].toLowerCase()] };
  if ((m = c.match(/^(you|your opponent) gains? (\d+) (?:LP|Life Points)$/i)) || (m = c.match(/^gain (\d+) (?:LP|Life Points)$/i))) {
    const who = m.length === 3 && /opponent/i.test(m[1]) ? 'opponent' : 'me';
    return { do: 'lp', who, amount: Number(m[m.length - 1]) };
  }
  if ((m = c.match(/^inflict (\d+) damage to your opponent$/i))) return { do: 'lp', who: 'opponent', amount: -Number(m[1]) };
  if ((m = c.match(/^(?:pay|activate (?:this card )?by paying) (\d+) (?:LP|Life Points)$/i))) return { do: 'lp', who: 'me', amount: -Number(m[1]), cost: true };
  if (/^pay half your (?:LP|Life Points)$/i.test(c)) return { do: 'lp', who: 'me', amount: 'half', cost: true };
  // "Add 1 X from your Deck to your hand"
  if ((m = c.match(/^add (.+?) to your hand$/i))) {
    if (PRONOUN.test(m[1])) return target && target.side === 'mine' && target.from.every((z) => ['graveyard', 'banished'].includes(z)) ? { do: 'move', pick: { ...target, target: true }, to: 'hand' } : null;
    const pick = pickOf(m[1]);
    return pick && pick.side === 'mine' && pick.from.every((z) => ['deck', 'graveyard', 'banished'].includes(z)) ? { do: 'move', pick, to: 'hand' } : null;
  }
  // "Send 1 monster from your Deck to the GY"
  if ((m = c.match(/^send (.+?) to the (?:GY|Graveyard)$/i))) {
    const pick = selfPick(m[1]) || pickOf(m[1]);
    return pick ? { do: 'move', pick, to: 'graveyard' } : null;
  }
  // "Discard 1 card", "discard 2 cards", "Discard 1 Level 8 monster"
  if (/^discard this card(?: to the (?:GY|Graveyard))?$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'graveyard', cost: true };
  if (/^Tribute this card$/i.test(c)) return { do: 'move', pick: selfPick('this card'), to: 'graveyard', cost: true };
  if ((m = c.match(/^discard (.+)$/i))) {
    const which = parseWhich(m[1]);
    return which ? { do: 'move', pick: { from: ['hand'], side: 'mine', filter: which.filter, n: which.n, all: which.all }, to: 'graveyard', cost: true } : null;
  }
  // "Special Summon it", "Special Summon 1 Level 1 monster from your hand or Deck", "... in Attack Position"
  if ((m = c.match(/^Special Summon (.+?)(?: in (face-up )?(Attack|Defense) Position)?$/))) {
    const position = m[3] ? m[3].toLowerCase() : null;
    if (PRONOUN.test(m[1])) return target && target.from.every((z) => z !== 'monsters') ? { do: 'move', pick: { ...target, target: true }, to: 'field', position } : null;
    if (selfPick(m[1])) return { do: 'move', pick: selfPick(m[1]), to: 'field', position };
    const pick = pickOf(m[1]);
    return pick && pick.side === 'mine' && !pick.from.includes('monsters') ? { do: 'move', pick, to: 'field', position } : null;
  }
  // "Destroy all monsters your opponent controls", "destroy that target"
  if ((m = c.match(/^destroy (.+)$/i))) {
    if (PRONOUN.test(m[1])) return target && target.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick: { ...target, target: true }, to: 'graveyard', destroy: true } : null;
    const pick = pickOf(m[1]);
    return pick && pick.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick, to: 'graveyard', destroy: true } : null;
  }
  // "banish that target", "banish all cards in your opponent's GY"
  if ((m = c.match(/^banish (.+?)(?:,? face-up)?$/i))) {
    if (PRONOUN.test(m[1])) return target ? { do: 'move', pick: { ...target, target: true }, to: 'banished' } : null;
    const pick = selfPick(m[1]) || pickOf(m[1]);
    return pick ? { do: 'move', pick, to: 'banished' } : null;
  }
  // "return that target to the hand"
  if ((m = c.match(/^return (.+?) to (?:the|its owner's|their owner's|the owner's) hand$/i))) {
    if (PRONOUN.test(m[1])) return target && target.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick: { ...target, target: true }, to: 'hand' } : null;
    const pick = pickOf(m[1]);
    return pick && pick.from.every((z) => z === 'monsters' || z === 'spelltraps') ? { do: 'move', pick, to: 'hand' } : null;
  }
  // "shuffle all 5 into the Deck" (Pot of Avarice) — only for targets
  if ((m = c.match(/^shuffle (?:all \d+|them|those targets|that target|it) into (?:the|your|its owner's) Deck$/i))) {
    return target ? { do: 'move', pick: { ...target, target: true }, to: 'deck' } : null;
  }
  // "change that target to face-down Defense Position"
  if ((m = c.match(/^change (.+?) to (face-down Defense|face-up Defense|face-up Attack|Defense|Attack) Position$/i))) {
    const to = /face-down/i.test(m[2]) ? 'set' : /Defense/i.test(m[2]) ? 'defense' : 'attack';
    if (PRONOUN.test(m[1])) return target && target.from.every((z) => z === 'monsters') ? { do: 'position', pick: { ...target, target: true }, to } : null;
    const pick = pickOf(m[1]);
    return pick && pick.from.every((z) => z === 'monsters') ? { do: 'position', pick, to } : null;
  }
  return null;
}

// "Target 1 Spell/Trap on the field" -> the pick the next clause refers to.
function targetOf(raw) {
  const m = raw.replace(/^(?:you can|then)\s+/i, '').match(/^(?:target|activate (?:this card )?by targeting|select) (.+?)$/i);
  if (!m) return null;
  return pickOf(m[1], null);
}

// Splits an effect into clauses: "A; B, then C, and if you do, D. E".
const splitClauses = (s) => s.split(/;\s*|,? then\s+|,? and if you do,?\s+|,? also,?\s+(?:after that,?\s+)?/i).map((x) => x.trim()).filter(Boolean);

const cache = new Map();
export function parseActions(card) {
  const empty = { effects: [], steps: [], left: [] };
  if (!card || !card.desc || /Normal Monster/.test(card.type || '')) return empty;
  const key = `${card.id}|${card.name}|${card.desc.length}`;
  if (cache.has(key)) return cache.get(key);
  // Leave out notes in brackets, material lines and the "You can only use this effect once per turn" rules.
  let text = card.desc.replace(/\([^)]*\)/g, ' ').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (/Fusion|Synchro|XYZ|Xyz/.test(card.type || '')) text = text.replace(/^[^.:;]*?(?:monsters?|\+[^.:;]*)\s+(?=[A-Z])/, '');
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z●"])/).map((s) => s.trim()).filter(Boolean)
    .filter((s) => !/^You can only (?:use|activate)|^Once per turn\.?$|^You can only control 1/i.test(s));
  const effects = [];
  const left = [];
  for (const sentence of sentences) {
    // The timing or condition ("When a monster is Summoned:", "Once per turn:") is the player's call.
    let body = sentence.replace(/^(?:[^:"]|"[^"]*")*?\s?:\s+(?=[A-Z])/, '').replace(/\.$/, '')
      // "If only your opponent controls a monster, you can Special Summon this card"
      .replace(/^(?:If|When|While)\b[^,;:]*,\s+you can\s+/i, '');
    // ", but it cannot attack", ", but banish it during the End Phase": a restriction or a
    // later effect, left to the player; what comes before is still carried out.
    const but = body.search(/,\s+but\s+/i);
    let restriction = null;
    if (but > 0) { restriction = body.slice(but).replace(/^,\s+/, ''); body = body.slice(0, but); }
    const clauses = splitClauses(body);
    let target = null;
    const got = [];
    let ok = clauses.length > 0;
    for (const raw of clauses) {
      const t = targetOf(raw);
      if (t) { target = t; continue; }
      const step = clause(raw, target);
      if (!step) { ok = false; break; }
      got.push(step);
    }
    if (ok && got.length) {
      const note = restriction ? restriction.charAt(0).toUpperCase() + restriction.slice(1) : null;
      effects.push({ text: sentence, steps: got, note });
      if (note) left.push(note);
    } else left.push(sentence);
  }
  const result = { effects, steps: effects.flatMap((e) => e.steps), left };
  cache.set(key, result);
  return result;
}

// ---- describing a step ----
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function describeWhich(pick) {
  const f = pick.filter;
  const words = [];
  if (f.faceUp) words.push('face-up');
  if (f.faceDown) words.push('face-down');
  if (f.level !== undefined) words.push(`Level ${f.level}`);
  if (f.levelMax !== undefined) words.push(`Level ${f.levelMax} or lower`);
  if (f.levelMin !== undefined) words.push(`Level ${f.levelMin} or higher`);
  if (f.attribute) words.push(f.attribute);
  if (f.race) words.push(f.race);
  if (f.frame) words.push(f.frame.charAt(0).toUpperCase() + f.frame.slice(1));
  if (f.named) words.push(`"${f.named}"`);
  if (f.sub) words.push(f.sub);
  const noun = { monster: 'monster', spell: 'Spell', trap: 'Trap', spelltrap: 'Spell/Trap', card: 'card' }[f.kind];
  const n = pick.all ? 'all' : pick.upTo ? `up to ${pick.n}` : String(pick.n);
  let s = `${n} ${words.join(' ')}${words.length ? ' ' : ''}${pick.all || pick.n !== 1 ? `${noun}s` : noun}`;
  if (f.atkMax !== undefined) s += ` with ${f.atkMax} or less ATK`;
  if (f.atkMin !== undefined) s += ` with ${f.atkMin} or more ATK`;
  if (f.defMax !== undefined) s += ` with ${f.defMax} or less DEF`;
  if (f.defMin !== undefined) s += ` with ${f.defMin} or more DEF`;
  return s;
}
const ZONE_WORDS = { deck: 'Deck', extraDeck: 'Extra Deck', hand: 'hand', graveyard: 'graveyard', banished: 'banished cards', monsters: 'field', spelltraps: 'field' };
function describeFrom(pick) {
  const zones = [...new Set(pick.from.map((z) => ZONE_WORDS[z]))];
  const whose = pick.side === 'mine' ? 'your' : pick.side === 'theirs' ? "your opponent's" : 'either';
  if (zones.length === 1 && zones[0] === 'field') return pick.side === 'mine' ? 'you control' : pick.side === 'theirs' ? 'your opponent controls' : 'on the field';
  return `from ${whose} ${zones.join(' or ')}`;
}
export function describeStep(step) {
  if (step.pick && step.pick.self) {
    if (step.to === 'field') return 'Special Summon this card';
    if (step.to === 'banished') return 'Banish this card';
    return 'Send this card to the graveyard';
  }
  if (step.do === 'draw') return `Draw ${plural(step.n, 'card')}`;
  if (step.do === 'lp') {
    if (step.amount === 'half') return 'Pay half your LP';
    const who = step.who === 'me' ? 'You' : 'Your opponent';
    return step.amount >= 0 ? `${who} ${step.who === 'me' ? 'gain' : 'gains'} ${step.amount} LP` : step.who === 'opponent' ? `Inflict ${-step.amount} damage to your opponent` : `Pay ${-step.amount} LP`;
  }
  const which = describeWhich(step.pick);
  const from = describeFrom(step.pick);
  if (step.do === 'position') return `Change ${which} ${from} to ${{ set: 'face-down Defense', defense: 'Defense', attack: 'Attack', flip: 'face-up' }[step.to]} Position`;
  if (step.to === 'hand') return step.pick.from.some((z) => z === 'monsters' || z === 'spelltraps') ? `Return ${which} ${from} to the hand` : `Add ${which} ${from} to your hand`;
  if (step.to === 'field') return `Special Summon ${which} ${from}${step.position ? ` in ${step.position === 'attack' ? 'Attack' : 'Defense'} Position` : ''}`;
  if (step.to === 'banished') return `Banish ${which} ${from}`;
  if (step.to === 'deck') return `Shuffle ${which} ${from} into the Deck`;
  if (step.destroy) return `Destroy ${which} ${from}`;
  if (step.pick.from.length === 1 && step.pick.from[0] === 'hand' && step.pick.side === 'mine') return `Discard ${which}`;
  return `Send ${which} ${from} to the graveyard`;
}

// ---- the cards a step can be used on ----
const exists = (c) => !!(c && c.exists);
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
export function candidates({ mine, theirs, mainDeck = [], extraDeck = [], step, self }) {
  const pick = step.pick;
  if (!pick) return [];
  if (pick.self) return self ? [{ key: 'self', card: self.card, side: self.side, zone: self.zone, index: self.index }] : [];
  const out = [];
  const sides = pick.side === 'mine' ? [['mine', mine]] : pick.side === 'theirs' ? [['theirs', theirs]] : [['mine', mine], ['theirs', theirs]];
  const ok = (card) => matchesFilter(card, pick.filter) && !(pick.filter.faceUp && card.set) && !(pick.filter.faceDown && !card.set);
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
          if (!exists(card) || !ok(card)) continue;
          if (self && self.zone === zone && self.side === side && self.index === i) continue; // not the card being used
          out.push({ key: `${side}:${zone}:${i}`, card, side, zone, index: i });
        }
      } else {
        const list = board[zone === 'banished' ? 'banishedZone' : zone] || [];
        list.forEach((card, index) => {
          if (!card || !ok(card)) return;
          if (self && self.zone === zone && self.side === side && card.id === self.id) return;
          out.push({ key: `${side}:${zone}:${card.id}:${index}`, card, side, zone, index });
        });
      }
    }
  }
  return out;
}

// ---- carrying out a step that doesn't touch a Deck ----
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => {
  const out = { ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 };
  delete out.equippedTo; delete out.setTurn; delete out.xyzMaterials;
  return out;
};
const copy = (board) => ({
  ...board,
  m1: [...(board.m1 || [])], st: [...(board.st || [])],
  hand: [...(board.hand || [])], graveyard: [...(board.graveyard || [])], banishedZone: [...(board.banishedZone || [])],
});

// picks: the candidates chosen (all of them for an "all" step). A card from a Deck must already
// have been taken from the server; pass it with zone 'taken'.
// Returns { mine, theirs, toDeck: [{ side, card }], summoned: [names], moved: n }.
export function applyStep({ mine, theirs, step, picks, me, opponent, position }) {
  const boards = { mine: copy(mine), theirs: copy(theirs) };
  const ownerSide = (card, fallback) => (card.user === me ? 'mine' : card.user === opponent ? 'theirs' : fallback);
  const toDeck = [];
  const result = { toDeck, summoned: [], moved: 0, full: false };
  // Take every picked card out first (indexes in lists shift, so by id, last first).
  const taken = [];
  const sorted = [...picks].sort((a, b) => b.index - a.index);
  for (const p of sorted) {
    const b = boards[p.side];
    let card = p.card;
    if (p.zone === 'monsters' || p.zone === 'spelltraps') {
      const row = p.zone === 'monsters' ? b.m1 : b.st;
      const here = cardIn(row[p.index]);
      if (!exists(here)) continue;
      card = here;
      if (step.do === 'position') {
        const turned = { ...here };
        if (step.to === 'set') Object.assign(turned, { set: true, defensePosition: true });
        if (step.to === 'defense') Object.assign(turned, { set: false, defensePosition: true });
        if (step.to === 'attack') Object.assign(turned, { set: false, defensePosition: false });
        row[p.index] = turned;
        result.moved++;
        continue;
      }
      row[p.index] = emptySlot();
      // An Xyz Monster's materials go to the graveyard with it.
      for (const mat of here.xyzMaterials || []) boards[ownerSide(mat, p.side)].graveyard.push(leaving(mat));
    } else if (p.zone !== 'taken') {
      const list = b[p.zone === 'banished' ? 'banishedZone' : p.zone];
      const i = list.findIndex((c, k) => c && c.id === p.card.id && (k === p.index || list[p.index]?.id !== p.card.id));
      if (i < 0) continue;
      card = list.splice(i, 1)[0];
    }
    taken.push({ card, side: p.zone === 'taken' ? 'mine' : p.side });
  }
  for (const { card, side } of taken.reverse()) {
    const owner = ownerSide(card, side);
    if (step.to === 'hand') boards[owner].hand.push(leaving(card));
    else if (step.to === 'graveyard') boards[owner].graveyard.push(leaving(card));
    else if (step.to === 'banished') boards[owner].banishedZone.push(leaving(card));
    else if (step.to === 'deck') toDeck.push({ side: owner, card: leaving(card) });
    else if (step.to === 'field') {
      const zone = SLOTS.find((i) => !exists(cardIn(boards.mine.m1[i])));
      if (!zone) { result.full = true; boards[owner].graveyard.push(leaving(card)); continue; }
      const pos = step.position || position || 'attack';
      boards.mine.m1[zone] = { ...leaving(card), exists: true, set: false, defensePosition: pos === 'defense', user: card.user || me };
      result.summoned.push(card.name);
    }
    result.moved++;
  }
  return { mine: boards.mine, theirs: boards.theirs, ...result };
}

// After a Normal or Quick-Play Spell, or a Normal Trap, resolves, it goes to the graveyard.
export const leavesAfterUse = (card) => !!card && ((/Spell/.test(card.type || '') && ['Normal', 'Quick-Play', 'Ritual'].includes(card.race)) || (/Trap/.test(card.type || '') && card.race === 'Normal'));
