// Protections written on one or two cards each: what keeps a card from being destroyed, and what goes
// in its place. The battle rules (restrictions.js) and the destroy steps (card-actions.js) ask here;
// nothing here asks a player.
//
//   shieldFor(card, x)       why it isn't destroyed ({ by, once }), or null
//   noDamageBattle(...)      the card that keeps a battle from doing damage (Dragon Shield), or null
//   swapFor(boards, ...)     what is paid instead of it being destroyed ({ ops, line }), or null
//   applySwap(boards, ...)   carries that out
//   markSaved(card, turn)    the card, with one more save counted this turn
//   isShieldSentence(card, sentence)  for the coverage report
import { sameCopy, isIt } from './copies.js';
import { matchesFilter } from './card-actions.js';
import { currentStats } from './stats.js';
import { countersOf } from './counters.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const here = (c) => !!(c && c.exists);
const up = (c) => here(c) && !c.set && !c.negated;
const rowOf = (b, row) => ((b && b[row]) || []).map(cardIn);
const monstersOf = (b) => rowOf(b, 'm1').filter(here);
const upOf = (b) => [...rowOf(b, 'm1'), ...rowOf(b, 'st')].filter(up);
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const isSpellTrap = (c) => !!c && /Spell|Trap/.test(c.type || '') && !isMonster(c);
const has = (c, part) => matchesFilter(c, { named: part });
const isToken = (c) => !!c && (c.isToken || /Token/.test(c.type || ''));
const isRitual = (c) => isMonster(c) && /ritual/i.test(`${c.frameType || ''} ${c.type || ''}`);
const isXyz = (c) => /xyz/i.test(`${(c && c.frameType) || ''} ${(c && c.type) || ''}`);
const atkOf = (c) => Number(c && c.atk) || 0;

// How many times it was saved this turn, and the card with one more.
const saves = (card, turn) => (card && card.saves && card.saves.turn === turn ? card.saves.n : 0);
// after: { atk, def } it gains each time it's saved that way (Molting Escape, Trust Guardian).
export const markSaved = (card, turn, after = null) => ({ ...card, battleSavedTurn: turn, saves: { turn, n: saves(card, turn) + 1 },
  ...(after ? { gained: { ...(card.gained || {}), atk: (Number((card.gained || {}).atk) || 0) + after.atk, def: (Number((card.gained || {}).def) || 0) + after.def } } : {}) });

// ---- not destroyed ----
//   x: { cause: 'battle' | 'effect', zone, own, other, turn, by (the card destroying it), byOpponent,
//        targeted, attacking, foe }. A rule returns true, 'once' (it counts as a use) or false.
const times = (n) => (c, x) => (saves(c, x.turn) < n ? 'once' : false);
const battle = (x) => x.cause === 'battle';
const effect = (x) => x.cause === 'effect';
const both = () => true;
// On the card itself.
const SELF = {
  'Flint Lock': (c, x) => battle(x) && [x.own, x.other].some((b) => upOf(b).some((e) => e.name === 'Flint' && e.equippedTo && sameCopy(e.equippedTo, c))),
  // Equipped with a "Number" card.
  'Number 43: Manipulator of Souls': (c, x) => [x.own, x.other].some((b) => ((b && b.st) || []).some((z) => { const e = (z && z.card) || z; return e && e.exists && !e.set && e.equippedTo && sameCopy(e.equippedTo, c) && String(e.name).includes('Number'); })),
  'X-Saber Souza': (c, x) => effect(x) && !!x.turn && c.trapproofTurn === x.turn && isSpellTrap(x.by) && /Trap/.test(x.by.type),
  'The Fabled Kudabbi': (c, x) => !((x.own && x.own.hand) || []).filter(Boolean).length,
  'Infernity Guardian': (c, x) => !((x.own && x.own.hand) || []).filter(Boolean).length,
  'Morphtronic Staplen': (c, x) => battle(x) && !!c.defensePosition,
  'Clock Resonator': (c, x) => c.defensePosition && times(1)(c, x),
  "Battlin' Boxer Headgeared": (c, x) => battle(x) && !c.defensePosition && times(1)(c, x),
  'Shield Wing': (c, x) => battle(x) && times(2)(c, x),
  'Evil HERO Infernal Sniper': (c, x) => effect(x) && isSpellTrap(x.by) && /Spell/.test(x.by.type),
  'Different Dimension Dragon': (c, x) => effect(x) && isSpellTrap(x.by) && !x.targeted,
  'Abyssal Kingshark': (c, x) => effect(x) && !x.targeted && times(1)(c, x),
  'Reborn Zombie': (c, x) => battle(x) && !c.defensePosition && !((x.own && x.own.hand) || []).filter(Boolean).length,
  "Koa'ki Meiru Valafar": (c, x) => effect(x) && isSpellTrap(x.by) && /Trap/.test(x.by.type),
  'Vylon Alpha': (c, x) => effect(x) && isSpellTrap(x.by) && x.by.race !== 'Equip' && [x.own, x.other].some((b) => upOf(b).some((y) => y.equippedTo && sameCopy(y.equippedTo, c))),
  'Worm Xex': (c, x) => battle(x) && upOf(x.own).some((y) => y.name === 'Worm Yagan'),
  'Turbo Rocket': (c, x) => battle(x) && !!x.attacking,
  'Driven Daredevil': (c, x) => battle(x) && !x.attacking && atkOf(x.foe) > atkOf(c),
  'Jurrac Brachis': (c, x) => battle(x) && [x.own, x.other].some((b) => upOf(b).some((y) => isMonster(y) && !sameCopy(y, c) && has(y, 'Jurrac'))),
  'Gaia Drake, the Universal Force': (c, x) => effect(x) && isMonster(x.by),
  'Number C73: Abyss Supra Splash': (c, x) => effect(x) && !c.negated && (c.xyzMaterials || []).some((m) => m && m.name === 'Number 73: Abyss Splash'),
  'Hazy Flame Basiltrice': (c, x) => effect(x) && (c.xyzMaterials || []).length >= 5,
  'Cyber Blader': (c, x) => battle(x) && monstersOf(x.other).length === 1,
  'Asmo Token': (c, x) => effect(x),
  'Deus Token': (c, x) => battle(x),
};
// On the monster this card is equipped to, or tied to.
const HOST = {
  'Noble Arms of Destiny': times(1),
  'Dragon Shield': both,
  'Molting Escape': (c, x) => battle(x) && times(1)(c, x) && { after: { atk: 300, def: 0 } },
  'Intrigue Shield': (c, x) => battle(x) && !c.defensePosition && times(1)(c, x),
  'Rocket Pilder': (c, x) => battle(x) && !!x.attacking,
  'Heart of Clear Water': (c, x) => battle(x) || !!x.targeted,
  'Amazoness Heirloom': (c, x) => battle(x) && times(1)(c, x),
  Gagagashield: times(2),
  'Silver Wing': (c, x) => battle(x) && times(2)(c, x),
  "Gladiator Beast's Battle Manica": (c, x) => battle(x),
  'DZW - Chimera Clad': (c, x) => battle(x),
  'Ninjitsu Art of Decoy': (c, x) => battle(x),
  'Safe Zone': (c, x) => battle(x) || !!x.byOpponent,
  // Equipped to the monster its effect took.
  'Metallizing Parasite - Soltite': (c, x, s) => effect(x) && !!x.byOpponent && isMonster(x.by) && !!s.equipMonster,
};
// Each turn, only the first monster of a kind.
const first = (x, test) => (monstersOf(x.own).some((c) => test(c) && saves(c, x.turn)) ? false : 'once');
const forest = (c) => ['Beast', 'Beast-Warrior', 'Plant'].includes(c.race);
// Gravekeeper's Shaman: with "Necrovalley" on the field, the other player's effects can't destroy Field Spells.
const fieldSpell = (c, x) => effect(x) && /Spell/.test(c.type || '') && c.race === 'Field' && [x.own, x.other].some((b) => upOf(b).some((s) => s.name === 'Necrovalley'));
// On cards of the same player's field: (card, x, the card with the rule).
const AURA = {
  "Gravekeeper's Shaman": (c, x, s) => !s.negated && !!x.byOpponent && fieldSpell(c, x),
  'Lone Wolf': (c, x) => battle(x) && isMonster(c) && ['Chu-Ske the Mouse Fighter', 'Monk Fighter', 'Master Monk'].includes(c.name),
  'Xyz Tribalrivals': (c, x) => effect(x) && isMonster(c) && isXyz(c) && (c.xyzMaterials || []).length >= 2,
  // Winged Beasts, Insects and Plants in the same battle position as Alpacaribou.
  'Alpacaribou, Mystical Beast of the Forest': (c, x, s) => isMonster(c) && ['Winged Beast', 'Insect', 'Plant'].includes(c.race) && !!s.defensePosition === !!c.defensePosition && (s.defensePosition ? effect(x) : battle(x)),
  'The Resolute Meklord Army': (c, x) => battle(x) && isMonster(c) && !c.defensePosition && has(c, 'Meklord Army'),
  'Ritual Cage': (c, x) => effect(x) && isMonster(x.by) && isRitual(c),
  'Blackwing - Silverwind the Ascendant': (c, x) => battle(x) && !x.attacking && has(c, 'Blackwing') && first(x, (y) => has(y, 'Blackwing')),
  'Spiritual Forest': (c, x) => battle(x) && forest(c) && first(x, forest),
  'Pandemonium Watchbear': (c, x) => effect(x) && !!x.byOpponent && c.name === 'Pandemonium',
  'Jade Knight': (c, x, s) => effect(x) && isSpellTrap(x.by) && /Trap/.test(x.by.type) && !s.defensePosition && isMonster(c) && c.race === 'Machine' && atkOf(c) <= 1200,
  'ZW - Lightning Blade': (c, x, s) => effect(x) && !!x.byOpponent && !!s.equippedTo && has(c, 'ZW -'),
  'Brotherhood of the Fire Fist - Raven': (c, x) => effect(x) && !!x.byOpponent && isSpellTrap(c) && has(c, 'Fire Formation'),
  'White Dragon Ninja': (c, x) => effect(x) && x.zone === 'spelltraps',
  'Dai-sojo of the Ice Barrier': (c, x) => effect(x) && isSpellTrap(x.by) && isMonster(c) && has(c, 'Ice Barrier'),
  'Mecha Phantom Beast Concoruda': (c) => isToken(c),
  'Morphtronic Boarden': (c, x, s) => battle(x) && !!s.defensePosition && s !== c && !sameCopy(s, c) && has(c, 'Morphtronic'),
  Wattkiwi: (c, x) => battle(x) && !!x.attacking && has(c, 'Watt'),
  'Bujingi Warg': (c, x, s) => effect(x) && !!s.defensePosition && isMonster(c) && !sameCopy(s, c) && has(c, 'Bujin'),
  'Energy Bravery': (c, x) => effect(x) && !!(c.geminiActive || c.geminiBy),
  'Armed Protector Dragon': (c, x) => effect(x) && /Spell/.test(c.type || '') && c.race === 'Equip',
  'Mecha Phantom Beast Turtletracer': (c, x) => battle(x) && isToken(c) && has(c, 'Mecha Phantom Beast') && first(x, (y) => isToken(y) && has(y, 'Mecha Phantom Beast')),
};
// On cards of either field.
const EVERYWHERE = {
  'Number Wall': (c, x) => isMonster(c) && has(c, 'Number') && (effect(x) || !(x.foe && !x.foe.set && has(x.foe, 'Number'))),
};
// On the monster battling the one this card is equipped to (Thorn of Malice: "cannot be destroyed by that battle").
// On the monsters of the other player's field.
const FOES = {
  "Gravekeeper's Shaman": (c, x) => !x.byOpponent && fieldSpell(c, x),
  'Serpent Suppression': (c, x) => battle(x) && !c.defensePosition && atkOf(c) === 0 && has(x.foe, 'Reptilianne'),
};
const FOE_OF_HOST = { 'Thorn of Malice': (c, x) => battle(x) };
const ruleOf = (table, name) => (Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null);
// "Ghostrick" cards, and face-down Defense Position monsters.
export const vanishes = (card, zone) => (card.set ? zone !== 'spelltraps' && isMonster(card) : has(card, 'Ghostrick'));
export function shieldFor(card, x) {
  if (!here(card)) return null;
  if (effect(x) && card.azureTurn && !card.set && x.turn && x.turn <= card.azureTurn) return { by: 'Azure-Eyes Silver Dragon', once: false };
  // Timidity, Ghostrick Vanish: for a turn or two after they're used (the marks are cleared in top-rules.js).
  if (effect(x)) {
    const used = (b, name, key) => !!b && [...(b.graveyard || []), ...rowOf(b, 'st')].some((c) => c && c.name === name && c[key]);
    if (card.set && x.zone === 'spelltraps' && [x.own, x.other].some((b) => used(b, 'Timidity', 'timidTurn'))) return { by: 'Timidity', once: false };
    if (used(x.own, 'Ghostrick Vanish', 'vanishTurn') && vanishes(card, x.zone)) return { by: 'Ghostrick Vanish', once: false };
  }
  const said = (v, by) => (v ? { by, once: v === 'once' || !!v.after, ...(v.after ? { after: v.after } : {}) } : null);
  if (!card.set) {
    if (effect(x) && card.scoutedTurn && (x.turn == null || card.scoutedTurn === x.turn)) return { by: 'Amazoness Scouts', once: false };
    if (card.standoff && !card.defensePosition) return { by: 'Stand-Off', once: false };
    const own = !card.negated && ruleOf(SELF, card.name);
    const got = own && said(own(card, x), null);
    if (got) return got;
    // Trust Guardian: the Synchro Monster made with it, once per turn, for 400 ATK and DEF each time.
    if (battle(x) && !saves(card, x.turn) && /synchro/i.test(`${card.frameType || ''} ${card.type || ''}`) && (card.materialsUsed || []).some((m) => m && m.name === 'Trust Guardian')) return { by: 'Trust Guardian', once: true, after: { atk: -400, def: -400 } };
    // Stardust Phantom: once per turn, for 800 ATK and DEF each time.
    if (battle(x) && card.phantomed && !saves(card, x.turn)) return { by: 'Stardust Phantom', once: true, after: { atk: -800, def: -800 } };
    // Hardened Armed Dragon: Tributed for the Tribute Summon of this Level 7 or higher monster.
    if (effect(x) && Number(card.level) >= 7 && card.tributeSummoned && (card.tributes || []).some((t) => t && t.name === 'Hardened Armed Dragon')) return { by: 'Hardened Armed Dragon', once: false };
    // Viser Des (by battle), Divine Grace - Northwemko (by effects): while a card it chose is on the field (card.wards).
    if (!card.negated && (card.name === 'Viser Des' ? battle(x) : card.name === 'Divine Grace - Northwemko' && effect(x)) && [x.own, x.other].some((b) => ['m1', 'st'].some((r) => rowOf(b, r).some((c) => here(c) && c.wards && isIt(card, c.wards) && (card.name === 'Viser Des' || !c.set))))) return { by: null, once: false };
    // Number 66: while that card is face-up on the field.
    if (effect(x) && card.keyedBy != null && [x.own, x.other].some((b) => upOf(b).some((c) => isIt(c, card.keyedBy)))) return { by: 'Number 66: Master Key Beetle', once: false };
  }
  for (const [b, mine] of [[x.own, true], [x.other, false]]) {
    for (const s of upOf(b)) {
      const host = !card.set && s.equippedTo && sameCopy(s.equippedTo, card) && ruleOf(HOST, s.name);
      const aura = mine && (!card.set || s.name === 'White Dragon Ninja') && ruleOf(AURA, s.name);
      const wide = !card.set && ruleOf(EVERYWHERE, s.name);
      const across = !mine && !card.set && ruleOf(FOES, s.name);
      const got = (across && said(across(card, x), s.name)) || (host && said(host(card, x, s), s.name)) || (aura && said(aura(card, x, s), s.name)) || (wide && said(wide(card, x), s.name));
      if (got) return got;
      const foes = !mine && x.foe && !card.set && s.equippedTo && sameCopy(s.equippedTo, x.foe) && ruleOf(FOE_OF_HOST, s.name);
      if (foes && foes(card, x)) return { by: s.name, once: false };
    }
  }
  return null;
}
export function noDamageBattle(attacker, target, boards) {
  for (const b of boards) for (const s of upOf(b)) if (s.name === 'Dragon Shield' && s.equippedTo && [attacker, target].some((c) => c && sameCopy(c, s.equippedTo))) return s;
  return null;
}
// Safe Zone: the monster can't attack directly, and the other player can't target it.
export const safeZoneOn = (card, boards) => (card ? boards.flatMap(upOf).find((s) => s.name === 'Safe Zone' && s.equippedTo && sameCopy(s.equippedTo, card)) || null : null);

// ---- something else goes instead ----
//   ops: { op: 'lp', board, amount | half } · { op: 'pile', board, pile, id, to } (hand or graveyard card)
//        { op: 'field', board, row, index, id, destroyed } · { op: 'detach', board, index, id }
//        { op: 'mark', board, index, id, set }
// "You can ... instead" is always taken, with the weakest card that fits (as in substitutes.js).
const weakest = (list) => [...list].sort((a, b) => atkOf(a.c || a) - atkOf(b.c || b))[0] || null;
const inPile = (b, pile, test) => weakest(((b && b[pile]) || []).filter((c) => c && test(c)));
const others = (b, at, test) => weakest(rowOf(b, 'm1').map((c, index) => ({ c, index })).filter(({ c, index }) => index !== at.index && here(c) && test(c)));
// A monster in its controller's graveyard is banished.
const fromGrave = (b, name, test) => { const c = inPile(b, 'graveyard', (y) => isMonster(y) && test(y)); return c && { ops: [{ op: 'pile', board: name, pile: 'graveyard', id: c.id, uid: c.uid, to: 'banishedZone' }], what: `${c.name} was banished from the graveyard` }; };
const OWN = {
  'Clear Vice Dragon': { cause: 'effect', byOpponent: true, cost: ({ b, name }) => { const c = inPile(b, 'hand', () => true); return c && { ops: [{ op: 'pile', board: name, pile: 'hand', id: c.id, uid: c.uid, to: 'graveyard' }], what: `${c.name} was discarded` }; } },
  'Des Mosquito': { cause: 'battle', cost: ({ name, card, at }) => (Number(card.counters) > 0 ? { ops: [{ op: 'mark', board: name, index: at.index, id: card.id, uid: card.uid, set: { counters: Number(card.counters) - 1 } }], what: '1 counter was removed from it' } : null) },
  // Every monster equipped to it goes.
  "Koa'ki Meiru War Arms": { cause: 'battle', cost: ({ boards, card }) => { const ops = []; for (const [name, b] of Object.entries(boards)) rowOf(b, 'st').forEach((c, index) => { if (here(c) && c.equipMonster && c.equippedTo && sameCopy(c.equippedTo, card)) ops.push({ op: 'field', board: name, row: 'st', index, id: c.id, uid: c.uid, destroyed: true }); }); return ops.length ? { ops, what: 'the monsters equipped to it were destroyed' } : null; } },
  "Gravekeeper's Visionary": { cost: ({ b, name }) => { const c = inPile(b, 'hand', (y) => isMonster(y) && has(y, "Gravekeeper's")); return c && { ops: [{ op: 'pile', board: name, pile: 'hand', id: c.id, to: 'graveyard' }], what: `${c.name} was discarded` }; } },
  'Lady of D.': { cost: ({ b, name }) => { const c = inPile(b, 'hand', (y) => isMonster(y) && y.race === 'Dragon'); return c && { ops: [{ op: 'pile', board: name, pile: 'hand', id: c.id, to: 'graveyard' }], what: `${c.name} was sent from the hand to the graveyard` }; } },
  'Life Stream Dragon': { cost: ({ b, name }) => { const c = inPile(b, 'graveyard', (y) => /Spell/.test(y.type || '') && y.race === 'Equip'); return c && { ops: [{ op: 'pile', board: name, pile: 'graveyard', id: c.id, to: 'banishedZone' }], what: `${c.name} was banished from the graveyard` }; } },
  'Colosseum - Cage of the Gladiator Beasts': { cause: 'effect', cost: ({ b, name, card }) => { const c = inPile(b, 'hand', (y) => y.name === card.name); return c && { ops: [{ op: 'pile', board: name, pile: 'hand', id: c.id, uid: c.uid, to: 'graveyard' }], what: `${c.name} was discarded` }; } },
  'Laval the Greater': { cause: 'effect', cost: ({ b, name }) => fromGrave(b, name, (y) => has(y, 'Laval')) },
  'Genex Gaia': { cost: ({ b, name, at }) => { const o = others(b, at, (y) => !y.set && y.name === 'Genex Controller'); return o && { ops: [{ op: 'field', board: name, row: 'm1', index: o.index, id: o.c.id, destroyed: true }], what: `${o.c.name} was destroyed` }; } },
  'Metal Shooter': { cause: 'effect', cost: ({ name, card, at }) => (Number(card.counters) > 0 ? { ops: [{ op: 'mark', board: name, index: at.index, id: card.id, set: { counters: Number(card.counters) - 1 } }], what: '1 counter was removed from it' } : null) },
  'Realm of Light': { cause: 'effect', cost: ({ name, card, at }) => (countersOf(card, 'Shine') >= 2 ? { ops: [{ op: 'mark', board: name, row: 'st', index: at.index, id: card.id, set: { counters: Number(card.counters) - 2 } }], what: '2 Shine Counters were removed from it' } : null) },
  'Archfiend Giant': { cause: 'effect', cost: ({ b, name, card, at }) => ((Number(b.lifePoints) || 0) > 500 && !card.giantUsed ? { ops: [{ op: 'lp', board: name, amount: -500 }, { op: 'mark', board: name, index: at.index, id: card.id, set: { giantUsed: true } }], what: '500 LP was paid' } : null) },
  'Hieratic Dragon of Asar': { cost: ({ b, name, at }) => { const o = others(b, at, (y) => !y.set && has(y, 'Hieratic')); return o && { ops: [{ op: 'field', board: name, row: 'm1', index: o.index, id: o.c.id }], what: `${o.c.name} was Tributed` }; } },
  'Morphtronic Slingen': { cost: ({ b, name, card, at }) => { const o = card.defensePosition && others(b, at, (y) => !y.set && has(y, 'Morphtronic')); return o ? { ops: [{ op: 'field', board: name, row: 'm1', index: o.index, id: o.c.id, destroyed: true }], what: `${o.c.name} was destroyed` } : null; } },
  'Earthbound Immortal Cusillu': { cause: 'battle', cost: ({ b, name, foe, at }) => { const o = others(b, at, () => true); return o && { ops: [{ op: 'field', board: name, row: 'm1', index: o.index, id: o.c.id }, { op: 'lp', board: foe, half: true }], what: `${o.c.name} was Tributed and the opponent's LP was halved` }; } },
  'Number 66: Master Key Beetle': { cost: ({ boards, card }) => {
    for (const [name, b] of Object.entries(boards)) for (const row of ['m1', 'st']) { const index = rowOf(b, row).findIndex((c) => here(c) && isIt(card, c.keyedBy)); if (index >= 0) { const c = rowOf(b, row)[index]; return { ops: [{ op: 'field', board: name, row, index, id: c.id }], what: `${c.name} was sent to the graveyard` }; } }
    return null;
  } },
  'Xyz Territory': { cause: 'effect', cost: ({ b, name }) => { const index = rowOf(b, 'm1').findIndex((c) => here(c) && !c.set && (c.xyzMaterials || []).length); if (index < 0) return null; const c = rowOf(b, 'm1')[index]; return { ops: [{ op: 'detach', board: name, index, id: c.id }], what: `${c.name} detached ${c.xyzMaterials[0].name}` }; } },
};
// The equipped monster stays, and its Equip Card is destroyed.
const hostGuard = () => ({ fits: (c, s) => !!s.equippedTo && sameCopy(s.equippedTo, c),
  cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id, destroyed: true }], what: `${s.name} was destroyed` }) });
const only = (count) => count == null || count === 1;
const GUARDS = {
  'Sinister Yorishiro': { own: true, fits: (c, s, x) => only(x.count) && c.race === 'Fiend' && Number(c.level) >= 5 && !c.specialSummoned, cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id, uid: s.uid }], what: `${s.name} was sent to the graveyard` }) },
  'Galaxy Zero': { ...hostGuard(), phase: 'battle' },
  'Iron Core Armor': { ...hostGuard(), phase: 'end', cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id, uid: s.uid }], what: `${s.name} was sent to the graveyard` }) },
  "Koa'ki Meiru Prototype": { phase: 'end', fits: (c, s) => !sameCopy(c, s) && has(c, "Koa'ki Meiru"), cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id, uid: s.uid, destroyed: true }], what: `${s.name} was destroyed` }) },
  "Koa'ki Meiru Ghoulungulate": { own: true, fits: (c) => has(c, "Koa'ki Meiru"), cost: ({ b, name }) => fromGrave(b, name, (y) => has(y, "Koa'ki Meiru")) },
  'Desert Protector': { own: true, fits: (c, s) => !sameCopy(c, s) && c.race === 'Insect', cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id, uid: s.uid, destroyed: true }], what: `${s.name} was destroyed` }) },
  'Vylon Tetra': hostGuard(),
  // Back to its owner's hand, and what follows is asked after the battle (top-rules.js).
  'Vicious Claw': { ...hostGuard(), cause: 'battle', cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id, uid: s.uid, to: 'hand' }], what: `${s.name} was returned to the hand` }) },
  'Lightsworn Sanctuary': { own: true, cause: 'effect', anyZone: true, fits: (c, s) => has(c, 'Lightsworn') && countersOf(s, 'Shine') >= 2, cost: ({ s, name, row, index }) => ({ ops: [{ op: 'mark', board: name, row, index, id: s.id, set: { counters: Number(s.counters) - 2 } }], what: `2 Shine Counters were removed from ${s.name}` }) },
  'Maestroke the Symphony Djinn': { own: true, fits: (c) => isXyz(c) && has(c, 'Djinn') && (c.xyzMaterials || []).length > 0, cost: ({ card, at }) => ({ ops: [{ op: 'detach', board: at.board, index: at.index, id: card.id }], what: `${card.name} detached ${card.xyzMaterials[0].name}` }) },
  'Bujintei Kagutsuchi': { own: true, fits: (c) => has(c, 'Bujin') && c.race === 'Beast-Warrior', cost: ({ s, name, index }) => ((s.xyzMaterials || []).length ? { ops: [{ op: 'detach', board: name, index, id: s.id }], what: `${s.name} detached ${s.xyzMaterials[0].name}` } : null) },
  "Battlin' Boxer Lead Yoke": { own: true, fits: (c) => has(c, "Battlin' Boxer"), cost: ({ s, name, index }) => ((s.xyzMaterials || []).length ? { ops: [{ op: 'detach', board: name, index, id: s.id }], what: `${s.name} detached ${s.xyzMaterials[0].name}` } : null) },
  'Archfiend Empress': { fits: (c, s, x) => only(x.count) && !sameCopy(c, s) && c.attribute === 'DARK' && c.race === 'Fiend', cost: ({ b, name }) => { const c = inPile(b, 'graveyard', (y) => isMonster(y) && y.attribute === 'DARK' && y.race === 'Fiend'); return c && { ops: [{ op: 'pile', board: name, pile: 'graveyard', id: c.id, to: 'banishedZone' }], what: `${c.name} was banished from the graveyard` }; } },
  'Pyramid of Wonders': { own: true, fits: (c, s, x) => only(x.count) && c.race === 'Zombie', cost: ({ s, name, row, index }) => ({ ops: [{ op: 'field', board: name, row, index, id: s.id }], what: `${s.name} was sent to the graveyard` }) },
  'Telekinetic Shocker': { fits: (c, s) => !sameCopy(c, s) && c.race === 'Psychic', cost: ({ s, b, name, row, index }) => ((Number(b.lifePoints) || 0) > 500 ? { ops: [{ op: 'lp', board: name, amount: -500 }, { op: 'field', board: name, row, index, id: s.id, destroyed: true }], what: `500 LP was paid and ${s.name} was destroyed` } : null) },
};
export function swapFor(boards, at, card, cause, x = {}) {
  if (!up(card)) return null;
  const names = Object.keys(boards);
  const done = (got) => (got ? { ops: got.ops, line: `${card.name} wasn't destroyed: ${got.what} instead.` } : null);
  const own = ruleOf(OWN, card.name);
  if (own && (!own.cause || own.cause === cause) && !(own.byOpponent && !x.byOpponent)) {
    const got = done(own.cost({ boards, b: boards[at.board], name: at.board, foe: names.find((n) => n !== at.board), card, at }));
    if (got) return got;
  }
  for (const name of names) {
    for (const row of ['m1', 'st']) {
      for (const [index, s] of rowOf(boards[name], row).entries()) {
        const g = up(s) && ruleOf(GUARDS, s.name);
        if (!g || (at.zone !== 'monsters' && !g.anyZone) || (g.cause && g.cause !== cause) || (g.phase && g.phase !== x.phase) || (g.own && name !== at.board) || !g.fits(card, s, x)) continue;
        const got = done(g.cost({ b: boards[name], name, s, row, index, card, at }));
        if (got) return got;
      }
    }
  }
  return null;
}
// Changes `boards` in place (each board and row is copied first). owners(card, boardName) is the board
// whose graveyard a card goes to; leaving(card) is the card as it leaves the field.
export function applySwap(boards, ops, { owners, leaving, turn }) {
  const toPile = (name, pile, card) => { boards[name] = { ...boards[name], [pile]: [...(boards[name][pile] || []), card] }; };
  for (const o of ops) {
    const b = boards[o.board];
    if (o.op === 'lp') boards[o.board] = { ...b, lifePoints: o.half ? Math.ceil((Number(b.lifePoints) || 0) / 2) : Math.max(0, (Number(b.lifePoints) || 0) + o.amount) };
    if (o.op === 'pile') {
      const i = b[o.pile].findIndex((c) => c && sameCopy(c, o));
      if (i < 0) continue;
      const card = b[o.pile][i];
      boards[o.board] = { ...b, [o.pile]: b[o.pile].filter((c, k) => k !== i) };
      toPile(owners(card, o.board), o.to, card);
    }
    if (o.op === 'field' || o.op === 'detach' || o.op === 'mark') {
      const row = o.row || 'm1';
      const list = [...b[row]];
      const card = cardIn(list[o.index]);
      if (!here(card) || !sameCopy(card, o)) continue;
      const gone = o.op === 'field' ? card.xyzMaterials || [] : o.op === 'detach' ? card.xyzMaterials.slice(0, 1) : [];
      list[o.index] = o.op === 'field' ? { card: { defenseMode: false, exists: false } } : o.op === 'mark' ? { ...card, ...o.set } : { ...card, xyzMaterials: card.xyzMaterials.slice(1) };
      boards[o.board] = { ...b, [row]: list };
      if (o.to === 'hand') toPile(owners(card, o.board), 'hand', { ...leaving(card), clawTurn: turn });
      else if (o.op === 'field' && !isToken(card)) toPile(owners(card, o.board), 'graveyard', { ...leaving(card), ...(o.destroyed ? { destroyedTurn: turn || true } : {}) });
      for (const m of gone) toPile(owners(m, o.board), 'graveyard', leaving(m));
    }
  }
}

// The server rule for Heart of Clear Water: "If the equipped monster's ATK is 1300 or higher, this card
// is destroyed."
export function applyClearWater(next) {
  if (!next || !next.duel || next.duel.result) return next;
  let out = next;
  for (const name of ['hostBoard', 'guestBoard']) {
    rowOf(out[name], 'st').forEach((c, i) => {
      if (!up(c) || c.name !== 'Heart of Clear Water' || !c.equippedTo) return;
      const { board, index, id } = c.equippedTo;
      const host = cardIn(((out[board] && out[board].m1) || [])[index]);
      if (!here(host) || (id !== undefined && host.id !== id) || currentStats(out, board, index).atk < 1300) return;
      const list = [...out[name].st];
      list[i] = { card: { defenseMode: false, exists: false } };
      out = { ...out, [name]: { ...out[name], st: list } };
      const owner = c.user && c.user === out.host ? 'hostBoard' : c.user && c.user === out.opponent ? 'guestBoard' : name;
      const { equippedTo, ...rest } = c;
      out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), { ...rest, exists: false, set: false, destroyedTurn: out.duel.turn || true }] } };
    });
  }
  return out;
}

// ---- the coverage report ----
const COVERS = {
  'Flint Lock': [/^While equipped with "Flint", this card is unaffected/i, /^This card can only be equipped with 1 "Flint"/i],
  'Lone Wolf': [/^If the 1 and only monster on your side of the field is/i, /^Activate only if the 1 and only monster/i, /^That monster cannot be destroyed as a result of battle/i],
  'Spirit of the Pot of Greed': [/^While this card is in face-up Attack Position on the field, if a player activates "Pot of Greed"/i],
  'Ceremonial Token': [/^Special Summoned with the effect of "Offering to the Immortals"/i, /^This Token cannot be Tributed, except for a Tribute Summon of an "Earthbound Immortal"/i],
  'Alpacaribou, Mystical Beast of the Forest': [/^(?:● )?While in Attack Position: Attack Position Winged Beast/i, /^(?:● )?While in Defense Position: Defense Position Winged Beast/i],
  'Clear Vice Dragon': [/^If this card would be destroyed by an opponent's card effect, you can discard/i],
  'Des Mosquito': [/^If this card would be destroyed by battle, remove 1 of these counters/i],
  "Koa'ki Meiru War Arms": [/^If this card would be destroyed by battle, destroy all monsters equipped/i],
  'Iron Core Armor': [/^If the equipped monster would be destroyed during the End Phase/i],
  "Koa'ki Meiru Prototype": [/^If a face-up "Koa'ki Meiru" monster(?:\(s\))? on the field would be destroyed during the End Phase/i],
  'Ritual Cage': [/^Ritual Monsters you control cannot be targeted by, or destroyed by, monster effects/i],
  'Hazy Flame Basiltrice': [/^(?:● )?5: This card cannot be destroyed by card effects/i],
  'Cyber Blader': [/^While your opponent controls only 1 monster, this card cannot be destroyed by battle/i],
  'Rocket Pilder': [/^While the equipped monster is attacking, it cannot be destroyed by battle/i],
  'Bujintei Kagutsuchi': [/^If a "Bujin" Beast-Warrior/i],
  'Turbo Rocket': [/^While attacking, this card cannot be destroyed by battle/i],
  'Driven Daredevil': [/^This card cannot be destroyed by battle when attacked by a monster with higher ATK/i],
  'Jurrac Brachis': [/^While another face-up "Jurrac" monster is on the field/i],
  'Bujingi Warg': [/^While this card is in face-up Defense Position, other "Bujin" monsters/i],
  'Energy Bravery': [/^Gemini Monsters you control that are being treated as Effect Monsters/i],
  'Armed Protector Dragon': [/^Face-up Equip Cards you control cannot be destroyed/i],
  'Mecha Phantom Beast Turtletracer': [/^Each turn, the first "Mecha Phantom Beast Token"/i],
  'Serpent Suppression': [/^Face-up Attack Position monsters with 0 ATK your opponent controls/i],
  'Colosseum - Cage of the Gladiator Beasts': [/^If this card would be destroyed by a card effect, you can discard/i],
  'Laval the Greater': [/^If this card would be destroyed by a card effect, you can banish/i],
  'Genex Gaia': [/^If this card would be destroyed, you can destroy 1 "Genex Controller"/i],
  'Metal Shooter': [/^If this card would be destroyed by a card effect, remove 1/i],
  "Koa'ki Meiru Ghoulungulate": [/^If a "Koa'ki Meiru" monster you control would be destroyed/i],
  'Desert Protector': [/^If an Insect-Type monster you control would be destroyed/i],
  'Realm of Light': [/^If this card would be destroyed by a card effect, remove 2 Shine Counters from this card instead/i],
  'Number 43: Manipulator of Souls': [/^While equipped with a "Number" card, this card cannot be destroyed/i],
  'Lightsworn Sanctuary': [/^If a "Lightsworn" card(?:\(s\))? you control would be destroyed by a card effect, you can remove 2 Shine Counters/i],
  'Vylon Tetra': [/^If the equipped monster would be destroyed, you can destroy this Equip Card instead/i],
  'The Fabled Kudabbi': [/^This card gains the following effect based on the number/i, /^(?:● )?0: Cannot be destroyed by battle or card effects/i],
  'Infernity Guardian': [/^While you have no cards in your hand, this face-up card cannot be destroyed/i],
  'Morphtronic Slingen': [/^(?:● )?While in Defense Position: If this card would be destroyed, you can destroy another/i],
  'Clock Resonator': [/^Once per turn, this face-up Defense Position card/i],
  "Battlin' Boxer Headgeared": [/^Once per turn, this face-up Attack Position card/i],
  'Shield Wing': [/^Twice per turn, this card cannot be destroyed by battle/i],
  'Evil HERO Infernal Sniper': [/^This card cannot be destroyed by Spell Cards/i],
  'Different Dimension Dragon': [/^This card cannot be destroyed by Spell\/Trap effects that do not target it/i],
  'Abyssal Kingshark': [/^Once per turn, if this card would be destroyed by an effect that does not target it/i],
  'Reborn Zombie': [/^While you have no cards in your hand and this card is in Attack Position/i],
  'Worm Xex': [/^If you control a face-up "Worm Yagan"/i],
  'Darklord Asmodeus': [/^"Asmo Token" cannot be destroyed/i, /^"Deus Token" cannot be destroyed/i],
  'Noble Arms of Destiny': [/^Once per turn, the equipped monster cannot be destroyed/i],
  'Dragon Shield': [/^It cannot be destroyed by battle or by card effects/i, /^Neither player takes any battle damage from attacks involving it/i],
  'Heart of Clear Water': [/^The monster equipped with this card is not destroyed/i, /^If the equipped monster's ATK is 1300 or higher/i],
  'Amazoness Heirloom': [/^Once per turn, that monster cannot be destroyed by battle/i],
  Gagagashield: [/^Twice per turn, it cannot be destroyed/i],
  'Silver Wing': [/^Twice per turn, it cannot be destroyed by battle/i],
  'Molting Escape': [/^Once per turn, if the equipped monster would be destroyed by battle/i, /^The equipped monster gains 300 ATK at the end of the Damage Step/i],
  'Trust Guardian': [/^Once per turn, that Synchro Monster cannot be destroyed by battle/i, /^Each time this effect is applied, that Synchro Monster loses 400/i],
  "Gladiator Beast's Battle Manica": [/^It cannot be destroyed by battle/i],
  'DZW - Chimera Clad': [/^The equipped monster cannot be destroyed by battle/i],
  'Blackwing - Silverwind the Ascendant': [/^During each of your opponent's turns, the first "Blackwing" monster/i],
  'Spiritual Forest': [/^Each turn, the first face-up Beast/i],
  'Pandemonium Watchbear': [/^As long as this card remains face-up on your side of the field, "Pandemonium"/i],
  'Jade Knight': [/^While this card is in Attack Position, Machine-Type monsters/i],
  'ZW - Lightning Blade': [/^While this card is equipped to a monster, face-up "ZW -" cards/i],
  'Brotherhood of the Fire Fist - Raven': [/^"Fire Formation" Spells\/Traps you control cannot be destroyed/i],
  'White Dragon Ninja': [/^Spells\/Traps you control cannot be destroyed/i],
  'Dai-sojo of the Ice Barrier': [/^Face-up "Ice Barrier" monsters you control cannot be destroyed/i],
  'Mecha Phantom Beast Concoruda': [/^Tokens you control cannot be destroyed/i],
  'Morphtronic Boarden': [/^(?:● )?While in Defense Position: Other "Morphtronic"/i],
  Wattkiwi: [/^"Watt" monsters you control cannot be destroyed by battle while/i],
  'Number Wall': [/^"Number" monsters on the field cannot be destroyed/i],
  "Gravekeeper's Visionary": [/^If this face-up card would be destroyed, you can discard/i],
  'Lady of D.': [/^If this card on the field would be destroyed/i],
  'Life Stream Dragon': [/^If this face-up card on the field would be destroyed/i],
  'Archfiend Giant': [/^If this face-up card on the field would be destroyed by a card effect/i],
  'Hieratic Dragon of Asar': [/^If this face-up card on the field would be destroyed/i],
  'Earthbound Immortal Cusillu': [/^If this card would be destroyed by battle, you can Tribute 1 other monster/i],
  'Number 66: Master Key Beetle': [/^If this face-up card on the field would be destroyed/i],
  'Xyz Territory': [/^If this face-up card on the field would be destroyed/i],
  'Maestroke the Symphony Djinn': [/^If a "Djinn" Xyz Monster you control would be destroyed/i],
  "Battlin' Boxer Lead Yoke": [/^If a "Battlin' Boxer" monster\(?s?\)? you control would be destroyed/i],
  'Archfiend Empress': [/^If \(?(?:exactly\)? )?1 face-up DARK Fiend/i],
  'Pyramid of Wonders': [/^If exactly 1 Zombie monster you control/i],
  'Telekinetic Shocker': [/^If a Psychic-Type monster/i],
};
export const hasShield = (card) => !!card && Object.prototype.hasOwnProperty.call(COVERS, card.name);
export const isShieldSentence = (card, s) => hasShield(card) && COVERS[card.name].some((re) => re.test(String(s).trim()));
