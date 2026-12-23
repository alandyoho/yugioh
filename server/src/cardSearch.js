// Card search over the card library on this machine (data/card-library/cards.json, written by
// scripts/fetch-card-library.js): every card in the game's pool, so searching never has to ask
// YGOPRODeck. Matches card names first, then card text, type and archetype.
import fs from 'node:fs';
import { limitOf } from '../shared/banlist.js';

const SPELL = 'Spell Card';
const TRAP = 'Trap Card';
const NEVER = new Set(['Skill Card', 'Token']);
const EXTRA_FRAMES = new Set(['fusion', 'synchro', 'xyz']);
// The deck builder's sections: which cards each one may search.
const TYPE_FILTERS = {
  spells: (c) => c.type === SPELL,
  traps: (c) => c.type === TRAP,
  monsters: (c) => c.type !== SPELL && c.type !== TRAP,
  extra: (c) => EXTRA_FRAMES.has(c.frameType),
};

// "Blue-Eyes  White Dragon!" -> "blue eyes white dragon", so punctuation and spacing don't matter.
export const normalize = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
// A number filter: a card with no such number (a Spell's ATK) never passes, and "?" ATK
// (-1 in the data) counts as 0.
const inRange = (value, min, max) => {
  if (min === null && max === null) return true;
  if (value === undefined || value === null) return false;
  const v = Math.max(0, Number(value));
  return (min === null || v >= min) && (max === null || v <= max);
};

// The kinds of monster a card can be ("Synchro", "Tuner"...), from its typeline, in the order the
// deck builder offers them.
export const KINDS = ['Normal', 'Effect', 'Ritual', 'Fusion', 'Synchro', 'Xyz', 'Tuner', 'Flip', 'Gemini', 'Spirit', 'Union', 'Toon'];
const kindsOf = (c) => (Array.isArray(c.typeline) ? c.typeline : String(c.type || '').replace(/XYZ/g, 'Xyz').split(' ')).filter((t) => KINDS.includes(t));

// Filters from the deck builder; every one is optional.
//   kind       a monster kind from KINDS
//   attribute  DARK, LIGHT...      race       Dragon, Spellcaster... (or Equip, Counter... for Spells/Traps)
//   archetype  exact archetype     minLevel / maxLevel (Rank for Xyz)
//   minAtk / maxAtk / minDef / maxDef          hideForbidden  true to leave out Forbidden cards
function filterOf(filters = {}) {
  const f = {
    attribute: filters.attribute || null,
    kind: KINDS.includes(filters.kind) ? filters.kind : null,
    race: filters.race || null,
    archetype: filters.archetype ? normalize(filters.archetype) : null,
    minLevel: num(filters.minLevel), maxLevel: num(filters.maxLevel),
    minAtk: num(filters.minAtk), maxAtk: num(filters.maxAtk),
    minDef: num(filters.minDef), maxDef: num(filters.maxDef),
    hideForbidden: filters.hideForbidden === true || filters.hideForbidden === 'true' || filters.hideForbidden === '1',
  };
  const active = Object.entries(f).some(([k, v]) => (k === 'hideForbidden' ? false : v !== null));
  const pass = (c) =>
    (!f.attribute || c.attribute === f.attribute) &&
    (!f.kind || kindsOf(c).includes(f.kind)) &&
    (!f.race || c.race === f.race) &&
    (!f.archetype || normalize(c.archetype) === f.archetype) &&
    inRange(c.level, f.minLevel, f.maxLevel) &&
    inRange(c.atk, f.minAtk, f.maxAtk) &&
    inRange(c.def, f.minDef, f.maxDef) &&
    (!f.hideForbidden || limitOf(c) > 0);
  return { active, pass };
}

const STAT_SORTS = { atk: 'atk', def: 'def', level: 'level' };

export function createCardSearch(file) {
  let loaded = null; // { mtimeMs, cards: [{ card, name, text }] }

  const load = () => {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return null;
    }
    if (!loaded || loaded.mtimeMs !== stat.mtimeMs) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const list = Array.isArray(raw) ? raw : raw.data || [];
      loaded = {
        mtimeMs: stat.mtimeMs,
        cards: list.filter((c) => c && c.name && !NEVER.has(c.type)).map((card) => ({
          card,
          name: ` ${normalize(card.name)} `,
          // "Mystical Space Typhoon" -> "mst", so the short names players use find the card.
          initials: normalize(card.name).split(' ').map((w) => w[0]).join(''),
          text: ` ${normalize([card.desc, card.race, card.archetype, card.attribute, card.type].join(' '))} `,
        })),
      };
    }
    return loaded;
  };

  return {
    available: () => load() !== null,
    // Best matches first: exact name, name starting with the words, initials ("MST"), name
    // containing the words in order, every word somewhere in the name, then the same for the card's text.
    // With filters but no words, every card that passes the filters, by name.
    // sort: 'relevance' (the default), 'name', or 'atk' / 'def' / 'level', highest first.
    // The matching cards from offset on, at most limit of them: an array.
    search(options) {
      const page = this.searchPage(options);
      return page && page.cards;
    },
    // The same, with how many cards match in all: { cards, total }.
    searchPage({ query, type, limit = 20, offset = 0, filters, sort = 'relevance' }) {
      const library = load();
      if (!library) return null;
      const q = normalize(query);
      const filter = filterOf(filters);
      if (!q && !filter.active) return { cards: [], total: 0 };
      const words = q ? q.split(' ') : [];
      // Words match whole words, except the last, which may be unfinished: "dark mag" finds
      // Dark Magician, "mst" doesn't find Hamstrat, "destroy all" doesn't find Destroyer.
      const allIn = (haystack) => words.every((w, i) => haystack.includes(i === words.length - 1 ? ` ${w}` : ` ${w} `));
      const initials = words.length === 1 && q.length >= 2 ? q : null;
      const keep = TYPE_FILTERS[type] || (() => true);
      const scored = [];
      for (const entry of library.cards) {
        if (!keep(entry.card) || !filter.pass(entry.card)) continue;
        let score = 0;
        if (!q) score = 1;
        else if (entry.name === ` ${q} `) score = 1000;
        else if (entry.name.startsWith(` ${q}`)) score = 800;
        else if (initials && entry.initials === initials) score = 700;
        else if (entry.name.includes(` ${q}`)) score = 600;
        else if (allIn(entry.name)) score = 400;
        else if (entry.text.includes(` ${q} `)) score = 200;
        else if (allIn(entry.name + entry.text)) score = 100;
        if (score) scored.push([score, entry]);
      }
      const byName = (a, b) => a[1].card.name.localeCompare(b[1].card.name);
      const stat = STAT_SORTS[sort];
      if (stat) {
        // Cards without the number (Spells, Traps) go last; "?" counts as 0.
        const value = (entry) => (entry.card[stat] === undefined || entry.card[stat] === null ? -Infinity : Math.max(0, Number(entry.card[stat])));
        scored.sort((a, b) => value(b[1]) - value(a[1]) || byName(a, b));
      } else if (sort === 'name') {
        scored.sort(byName);
      } else {
        scored.sort((a, b) => b[0] - a[0] || byName(a, b));
      }
      return { cards: scored.slice(offset, offset + limit).map(([, entry]) => entry.card), total: scored.length };
    },
    // One card by its exact name, or null (undefined without a card library).
    card(name) {
      const library = load();
      if (!library) return undefined;
      if (!library.byName) library.byName = new Map(library.cards.map(({ card }) => [card.name, card]));
      return library.byName.get(name) || null;
    },
    // The values the filters can take in a deck builder section, for the app's filter choices.
    options(type) {
      const library = load();
      if (!library) return null;
      const keep = TYPE_FILTERS[type] || (() => true);
      const sets = { attributes: new Set(), races: new Set(), archetypes: new Set(), kinds: new Set() };
      for (const { card } of library.cards) {
        if (!keep(card)) continue;
        if (card.attribute) sets.attributes.add(card.attribute);
        if (card.race) sets.races.add(card.race);
        if (card.archetype) sets.archetypes.add(card.archetype);
        if (card.type !== SPELL && card.type !== TRAP) kindsOf(card).forEach((k) => sets.kinds.add(k));
      }
      const sorted = (set) => [...set].sort((a, b) => a.localeCompare(b));
      return { attributes: sorted(sets.attributes), races: sorted(sets.races), archetypes: sorted(sets.archetypes), kinds: KINDS.filter((k) => sets.kinds.has(k)) };
    },
  };
}
