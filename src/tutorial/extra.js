// The Extra Deck, for boards made with `extra: [keys]` (Unit 6). Xyz and Synchro Monsters are Summoned
// with a move of their own, { type: 'special', card, zones, zone }: zones are the materials, zone is
// where it goes. A Fusion Monster comes from casting Polymerization ({ fuse } says which one).
//   from: 'xyz' | 'synchro' | 'fusion' (engine.js, CARDS). An Xyz Monster has a rank and no level, and
//   keeps its materials: `under` is the list of their keys.
import { CARDS } from './engine.js';

export const isExtra = (k) => !!CARDS[k].from;
const free = (zones) => (zones[2] ? zones.findIndex((m) => !m) : 2);

// What it's made from, in a few words.
export const needsOf = (k) => {
  const { from, rank, level, fuse } = CARDS[k];
  if (from === 'xyz') return `2 Level ${rank} monsters`;
  if (from === 'synchro') return `1 Tuner and other monsters, Levels adding up to ${level}`;
  return fuse.map((m) => CARDS[m].name).join(' + ');
};

// Why these monsters don't make it, in words, or null when they do.
export function materialsWrong(board, k, zones) {
  const { name, from, rank, level } = CARDS[k];
  const used = zones.map((z) => board.mine[z]);
  if (from === 'fusion') return `${name} is a Fusion Monster. It needs Polymerization.`;
  if (!used.length) return `${name} needs materials: ${needsOf(k)}.`;
  if (used.some((m) => !m || m.pos === 'set')) return 'Materials have to be face-up monsters you control.';
  const ranked = used.find((m) => !CARDS[m.k].level);
  if (ranked) return `${CARDS[ranked.k].name} has a Rank, not a Level, so it doesn’t count.`;
  const levels = used.map((m) => CARDS[m.k].level);
  if (from === 'xyz') {
    const odd = used.find((m) => CARDS[m.k].level !== rank);
    if (odd) return `${CARDS[odd.k].name} is Level ${CARDS[odd.k].level}. ${name} needs Level ${rank} monsters.`;
    return used.length === 2 ? null : `${name} needs exactly 2 monsters, and you chose ${used.length}.`;
  }
  const tuners = used.filter((m) => CARDS[m.k].tuner).length, sum = levels.reduce((a, b) => a + b, 0);
  if (tuners !== 1) return tuners ? 'A Synchro Summon uses only 1 Tuner.' : 'One of them has to be a Tuner.';
  if (used.length < 2) return 'A Tuner isn’t enough. Add at least one other monster.';
  return sum === level ? null : `${levels.join(' + ')} = ${sum}, and ${name} is Level ${level}. It has to match exactly.`;
}

// The Fusion Monsters you have every material for, in your hand or on your field.
export function fusionsFor(board) {
  const has = (m) => board.hand.includes(m) || board.mine.some((c) => c && c.k === m);
  const room = (k) => board.mine.some((m) => !m || CARDS[k].fuse.includes(m.k));
  return (board.extra || []).filter((k) => CARDS[k].from === 'fusion' && CARDS[k].fuse.every(has) && room(k));
}

// Both change the board they're given, which is already a copy. make: engine.js's monster().
export function fuse(next, k, make, lose) {
  for (const m of CARDS[k].fuse) {
    if (next.hand.includes(m)) next.hand.splice(next.hand.indexOf(m), 1);
    else lose(next, next.mine.findIndex((c) => c && c.k === m));
  }
  next.extra.splice(next.extra.indexOf(k), 1);
  next.mine[free(next.mine)] = make({ k, fresh: true });
}
export function specialSummon(next, { card, zones, zone }, make, lose) {
  const under = zones.map((z) => next.mine[z].k);
  for (const z of zones) lose(next, z);
  next.extra.splice(next.extra.indexOf(card), 1);
  next.mine[zone] = make({ k: card, fresh: true, ...(CARDS[card].from === 'xyz' && { under }) });
}

// A Ritual Summon: what its Ritual Spell Tributes. offer: { zones: [places on your field], hand: [keys] }.
const levelsOf = (board, { zones, hand }) => [...zones.map((z) => board.mine[z]?.k), ...hand].map((k) => (k && CARDS[k].level) || 0);
export function offerWrong(board, spell, offer = { zones: [], hand: [] }) {
  const { name, level } = CARDS[CARDS[spell].makes];
  const left = [...board.hand];
  left.splice(left.indexOf(CARDS[spell].makes), 1); // the monster being Summoned can't pay for itself
  for (const k of offer.hand) { if (!left.includes(k) || CARDS[k].sort) return 'Only monsters can be Tributed.'; left.splice(left.indexOf(k), 1); }
  const levels = levelsOf(board, offer), sum = levels.reduce((a, b) => a + b, 0);
  if (levels.some((n) => !n)) return 'Only monsters with a Level can be Tributed for this.';
  if (sum < level) return levels.length ? `${levels.length > 1 ? `${levels.join(' + ')} = ${sum}` : `Level ${sum}`} isn’t enough. ${name} needs ${level} or more.` : `${name} needs Tributes: Levels adding up to ${level} or more.`;
  if (levels.some((n) => sum - n >= level)) return 'That’s one more than you need. You can’t Tribute extra monsters.';
  return offer.zones.length || board.mine.some((m) => !m) ? null : 'There’s no Monster Zone free for it.';
}
export function ritualSummon(next, k, { zones, hand }, make, lose) {
  for (const z of zones) lose(next, z);
  for (const h of [...hand, k]) next.hand.splice(next.hand.indexOf(h), 1);
  next.mine[zones.length ? zones[0] : free(next.mine)] = make({ k, fresh: true });
}
// Every set of Tributes you could try for it, right or wrong.
export function offersFor(board, spell) {
  const zones = board.mine.map((m, z) => (m ? { z } : null)).filter(Boolean);
  const hand = board.hand.filter((k) => !CARDS[k].sort && k !== CARDS[spell].makes).map((k) => ({ k }));
  return [...zones, ...hand].reduce((all, one) => [...all, ...all.map((set) => [...set, one])], [[]])
    .map((set) => ({ zones: set.filter((o) => o.k === undefined).map((o) => o.z), hand: set.filter((o) => o.k).map((o) => o.k) }));
}

// Every Xyz and Synchro Summon you could try, legal or not.
export function specialMoves(board) {
  const zones = board.mine.map((m, z) => (m ? z : -1)).filter((z) => z >= 0);
  const sets = zones.reduce((all, z) => [...all, ...all.map((s) => [...s, z])], [[]]).filter((s) => s.length > 1);
  return (board.extra || []).filter((k) => CARDS[k].from !== 'fusion').flatMap((card) => sets.map((s) => ({ type: 'special', card, zones: s, zone: s[0] })));
}
