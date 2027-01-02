// The practice bot's decisions (scripts/duel-bot.js carries them out). Pure functions of the
// boards, so they can be tested (test/bot-brain.test.js).
//
// The bot plays by the same rules code as the duel screen:
//   - battles are worked out with shared/restrictions.js (can't be destroyed by battle,
//     piercing, Spirit Barrier, "once per turn"...), and it won't declare an attack a card's
//     text forbids (Swords of Revealing Light, Toons the turn they're Summoned)
//   - Spells are carried out with shared/card-actions.js, the same steps the screen runs.
//     The bot tries a Spell on a copy of the board first (planEffect) and plays it only when
//     the board is clearly better for it afterwards (valueOf)
//   - it doesn't look at your face-down cards: a face-down monster is attacked only by a
//     monster with 1500 or more ATK
import { sameCopy, copyKey, hasIt, uidOf } from '../shared/copies.js';
import { mustAttack } from '../shared/forced-attacks.js';
import { vacant } from '../shared/blocked-zones.js';
import { BECAME, forOtherPlayer, canBecomeTarget } from '../shared/activation-responses.js';
import { laterIds } from '../shared/later.js';
import { momentHolds } from '../shared/moments.js';
import { currentStats } from '../shared/stats.js';
import { picksArcana } from '../shared/top-rules.js';
import { prisonerOf, parseActions, candidates, deckNeedsProblem, applyStep, movedNone, countOf, levelOf, fusionTerms, parseWhich, matchesFilter, declaredFilter, counterProblem, withCount, fusionMaterials, tossFor, lpChange, notePaid, controlsNow } from '../shared/card-actions.js';
import { xyzLevelLock } from '../shared/turn-locks.js';
import { isSynchroMonster, isTuner, synchroRequirement, isXyzMonster, xyzRequirement, xyzLevelFits } from '../shared/extra-summon.js';
import { detach } from '../shared/xyz.js';
import { summonProblems, attackProblems, applyRestrictions, inPlay, attacksAllowed, materialBlock, tributeBlock, tributeRule, raihoOver, RAIHO_DISCARD, spiritSwap, swapped } from '../shared/restrictions.js';
import { lastingPositionProblem } from '../shared/lasting-rules.js';
import { isRitualMonster, findRitualSpell, ritualRequirement, ritualFromDeck, ritualFromField, ritualPay, levelSum } from '../shared/rituals.js';

import { canEquip } from '../shared/equip-targets.js';
import { backToTheirDeck } from '../shared/their-deck.js';

export const SLOTS = [1, 2, 3, 4, 5];
export const atk = (c) => Number(c && c.atk) || 0;
export const def = (c) => Number(c && c.def) || 0;
const cardIn = (z) => (z && z.card ? z.card : z);
const here = (c) => !!(c && c.exists);
const isMonster = (c) => /Monster/.test((c && c.type) || '') && !/Fusion|Synchro|XYZ|Xyz/.test(c.type);
export const tributesFor = (c) => ((c.level || 0) >= 7 ? 2 : (c.level || 0) >= 5 ? 1 : 0);
export const monsters = (board) => SLOTS.filter((i) => here(cardIn(board.m1 && board.m1[i])));

// ---- how good a board is for its owner ----
// Monsters by their ATK (or DEF, if higher, a little less), cards in the Spell & Trap Zones
// and in the hand, and LP. Used to compare a board before and after a Spell.
const UNKNOWN = { atk: 1200, def: 1200 }; // your face-down monster, whatever it is
const monsterValue = (c) => Math.max(atk(c), def(c) * 0.8) + 200;
//   unseen: copyKeys of your face-down monsters it hasn't seen (all of them, when left out)
export function valueOf(mine, theirs, unseen = null) {
  // ATK and DEF with what's changing them on this board (an Equip Card, a Field Spell, a lasting gain).
  const room = { hostBoard: theirs || {}, guestBoard: mine || {} };
  const now = (b, i, c) => { if (c.set) return c; const key = b === mine ? 'guestBoard' : 'hostBoard'; const st = currentStats(room, key, i); return { atk: st.atk, def: st.def }; };
  const side = (b) => {
    let v = 0;
    for (const i of SLOTS) { const c = cardIn(b.m1 && b.m1[i]); if (here(c)) v += monsterValue(b === theirs && c.set && (!unseen || unseen.has(copyKey(c))) ? UNKNOWN : now(b, i, c)) - (c.negated && !c.set ? 100 : 0); }
    for (const i of [1, 2, 3, 4, 5, 6]) { const c = cardIn(b.st && b.st[i]); if (here(c) && !c.spent) v += 400; }
    v += 350 * ((b.hand || []).length);
    v += 0.25 * (typeof b.lifePoints === 'number' ? b.lifePoints : 8000);
    return v;
  };
  return side(mine) - side(theirs);
}

// ---- Normal Summon or Set ----
// The strongest monster it may Normal Summon (tributing its weakest when that's worth it: 500+ ATK
// more than what it gives up). Set face-down when it would lose to the opponent's strongest
// face-up Attack Position monster and its DEF is the better stat, or for a FLIP monster.
export function chooseSummon({ me, them }) {
  const mine = monsters(me);
  // Scapegoat's and Dandylion's Tokens and the like can't be Tributed for a Tribute Summon.
  const tributable = mine.filter((i) => !tributeBlock(me.m1[i], 'summon', null));
  const weakest = (n) => [...tributable].sort((a, b) => atk(me.m1[a]) - atk(me.m1[b])).slice(0, n);
  const worthIt = (c) => tributesFor(c) === 0 || atk(c) >= Math.max(...weakest(tributesFor(c)).map((i) => atk(me.m1[i]))) + 500;
  const strongest = Math.max(0, ...monsters(them).map((i) => cardIn(them.m1[i])).filter((c) => !c.set && !c.defensePosition).map(atk));
  const options = (me.hand || []).filter(isMonster).filter((c) => !tributeRule(c)) // Victory Dragon and the like need certain Tributes
    .filter((c) => tributesFor(c) <= tributable.length && (tributesFor(c) > 0 || mine.length < SLOTS.length))
    .filter(worthIt)
    .map((c) => {
      const set = /Flip/.test(c.type || '') || (atk(c) < strongest && def(c) > atk(c));
      return { card: c, set, tributes: weakest(tributesFor(c)) };
    })
    .filter(({ card, set }) => !summonProblems(card, { how: set ? 'set' : 'normal', boards: [me, them] }).length)
    .sort((a, b) => atk(b.card) - atk(a.card));
  return options[0] || null;
}

// ---- Synchro and Xyz Summons ----
// The best Synchro or Xyz Monster the bot can bring out of its Extra Deck now, or null:
// { card, kind: 'synchro' | 'xyz', materials: [zone indexes] }. Only when the new monster is
// stronger than every material it uses, and either the board is better for the bot afterwards
// or the new monster is at least 500 ATK stronger than the strongest material.
export function chooseExtraSummon({ me, them, extra = [], duel = null, username = null }) {
  const faceUp = monsters(me).filter((i) => { const c = cardIn(me.m1[i]); return !c.set && !isXyzMonster(c) && /Monster/.test(c.type || ''); });
  const faceUpTheirs = monsters(them).map((i) => cardIn(them.m1[i])).filter((c) => !c.set);
  const options = [];
  const seen = new Set();
  for (const card of extra) {
    if (seen.has(card.name)) continue;
    seen.add(card.name);
    // Mystical Fairy Elfuria: only monsters with one Level can be Xyz Materials.
    const usable = isXyzMonster(card) ? faceUp.filter((i) => !xyzLevelLock(duel, username, cardIn(me.m1[i]))) : faceUp;
    for (const materials of materialSets(card, usable, me)) {
      const strongest = Math.max(...materials.map((i) => atk(cardIn(me.m1[i]))));
      if (atk(card) <= strongest) continue;
      if (summonProblems(card, { how: 'special', from: 'extraDeck', boards: [me, them] }).length) continue;
      const after = { ...me, m1: me.m1.map((z, i) => (materials.includes(i) ? { card: { exists: false } } : z)) };
      after.m1[materials[0]] = { ...card, exists: true };
      // A board that's better for it, one monster clearly stronger than its materials, or one
      // that can win a battle against a face-up monster of theirs that none of its materials can.
      const beaten = (power) => faceUpTheirs.filter((c) => power > (c.defensePosition ? Number(c.def) || 0 : atk(c))).length;
      const newWins = (beaten(atk(card)) - beaten(strongest)) * 600;
      const gain = Math.max(valueOf(after, them) - valueOf(me, them), atk(card) - strongest - 500, newWins);
      if (gain > 0) options.push({ card, kind: isXyzMonster(card) ? 'xyz' : 'synchro', materials, gain });
    }
  }
  options.sort((a, b) => b.gain - a.gain || atk(b.card) - atk(a.card));
  return options[0] ? { card: options[0].card, kind: options[0].kind, materials: options[0].materials } : null;
}

// The sets of the bot's face-up monsters (zone indexes) that fit the card's materials, weakest
// first: Xyz, the number of monsters with its Level; Synchro, its Tuner(s) and non-Tuners whose
// Levels add up to its Level.
export function materialSets(card, faceUp, me) {
  const c = (i) => cardIn(me.m1[i]);
  // Debris Dragon, Ronintoadin and the like: only the monsters that may be materials for this card.
  const byAtk = [...faceUp].filter((i) => !materialBlock(c(i), isXyzMonster(card) ? 'xyz' : 'synchro', card)).sort((a, b) => atk(c(a)) - atk(c(b)));
  if (isXyzMonster(card)) {
    const req = xyzRequirement(card);
    if (!req.level) return [];
    // "2 Level 6 Dragon monsters", '2 Level 4 "Constellar" monsters', "2 Level 4 LIGHT monsters":
    // what's between the Level and "monsters" has to fit too.
    const kind = String(req.text || '').replace(/^\d+(?:\+| or more)?\s+Level \d+\s*/i, '').replace(/\s*monsters?$/i, '').trim();
    const which = kind ? parseWhich(`1 ${kind} monster`) : null;
    if (kind && !which) return [];
    const fit = byAtk.filter((i) => xyzLevelFits(c(i), req.level) && (!which || matchesFilter(c(i), which.filter)));
    return fit.length >= req.min ? [fit.slice(0, req.min)] : [];
  }
  if (!isSynchroMonster(card)) return [];
  const req = synchroRequirement(card);
  const level = Number(card.level) || 0;
  if (!level || req.tuners !== 1) return [];
  const sets = [];
  for (const t of byAtk.filter((i) => isTuner(c(i)) && (!req.tunerNames.length || req.tunerNames.includes(c(i).name)))) {
    // Debris Dragon: "The other Synchro Material(s) cannot be Level 4."
    const notLevel = String(c(t).desc || '').match(/The other Synchro Materials?(?:\(s\))? cannot be Level (\d+)/i);
    const others = byAtk.filter((i) => i !== t && !isTuner(c(i)) && !(notLevel && levelOf(c(i)) === Number(notLevel[1])));
    // Every group of non-Tuners (at most 4 of them on the field), smallest first.
    for (let mask = 1; mask < 1 << others.length; mask++) {
      const group = others.filter((_, k) => mask & (1 << k));
      if (group.length < req.min || (req.max != null && group.length > req.max)) continue;
      if (levelOf(c(t)) + group.reduce((sum, i) => sum + levelOf(c(i)), 0) === level) sets.push([t, ...group]);
    }
  }
  return sets.sort((a, b) => a.length - b.length);
}

// ---- Fusion Summons ----
// The Fusion Monster to make and the materials (in the shape candidates() gives) for it: the
// strongest one it can, with each term filled by its weakest fitting card (hand first, since
// monsters on the field are already doing something). null if none fits.
export function chooseFusion({ mine, extra = [], filter = {}, from = ['hand', 'monsters'], self }) {
  const pool = [];
  if (from.includes('hand')) (mine.hand || []).forEach((c, index) => { if (c && /Monster/.test(c.type || '')) pool.push({ key: `mine:hand:${c.id}:${index}`, card: c, side: 'mine', zone: 'hand', index, rank: 0 }); });
  if (from.includes('monsters')) for (const i of monsters(mine)) {
    const c = cardIn(mine.m1[i]);
    if (self && self.zone === 'monsters' && self.index === i) continue;
    pool.push({ key: `mine:monsters:${i}`, card: c, side: 'mine', zone: 'monsters', index: i, rank: 1 });
  }
  // Miracle Fusion and the like: materials in the graveyard (used first) or banished (Parallel World Fusion).
  for (const zone of ['graveyard', 'banished']) {
    if (!from.includes(zone)) continue;
    (mine[zone === 'banished' ? 'banishedZone' : zone] || []).forEach((c, index) => { if (c && /Monster/.test(c.type || '')) pool.push({ key: `mine:${zone}:${c.id}:${index}`, card: c, side: 'mine', zone, index, rank: 0 }); });
  }
  pool.sort((a, b) => a.rank - b.rank || atk(a.card) - atk(b.card));
  // Gladiator Beast Tygerius, the Dustons: "cannot be used as a Fusion Material".
  for (let i = pool.length - 1; i >= 0; i--) if (materialBlock(pool[i].card, 'fusion', null)) pool.splice(i, 1);
  const options = [];
  for (const card of extra) {
    if (!/Fusion/.test(card.type || '') || !matchesFilter(card, filter)) continue;
    if (summonProblems(card, { how: 'special', from: 'extraDeck', boards: [mine] }).length) continue;
    const terms = fusionTerms(card);
    if (!terms || terms.more || terms.sameName) continue;
    const used = new Set();
    const materials = [];
    // Named terms first, so a generic one doesn't take a card a name needs.
    for (const term of [...terms.terms].sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1))) {
      const fit = pool.find((o) => !used.has(o.key) && (term.name ? (o.card.name === term.name || o.card.nameAs === term.name) : matchesFilter(o.card, term.filter) && !term.nonEffect));
      if (!fit) break;
      used.add(fit.key);
      materials.push(fit);
    }
    if (materials.length === terms.terms.length) options.push({ card, materials });
  }
  options.sort((a, b) => atk(b.card) - atk(a.card));
  return options[0] || null;
}

// ---- Spells ----
// Effects the bot will use: a Spell's, from the Spell & Trap Zone, that the shared code carries
// out in full, with no timing or condition the bot can't judge ("When...", "If you control...").
// Effects of a card the bot may use from this zone now: carried out in full, not set off by something
// else, and with any condition in words true on the board. The caller checks limits, timing and locks.
//   ctx: { mine, theirs, turn }
export function effectsNow(card, zone, ctx) {
  const spell = /Spell/.test((card && card.type) || '') && !/Monster/.test(card.type || '');
  const parsed = parseActions(card);
  // A Spell is used up, or stays: only when all of it is read.
  if (spell && zone === 'spelltraps' && parsed.left.length) return [];
  return parsed.effects.filter((e) => !e.note && !e.trigger && (e.from || []).includes(zone)
    && (!e.whenText || momentHolds(e.whenText, { ...ctx, card }) === true)
    && !e.steps.some((st) => PHONE_STEPS.includes(st.do) || (st.do === 'uncounter' && ['any', 'all'].includes(st.n)))
    // Coming out by its own procedure is planned apart (useSummonProcedures).
    && !(zone === 'hand' && e.steps.some((st) => st.to === 'field' && st.pick && st.pick.self))
    // Nothing the planner can weigh: a lasting rule, a change until the end of the turn.
    && e.steps.some((st) => !['lasting', 'remind'].includes(st.do)))
    .map((e) => (e.whenText ? { ...e, whenText: null } : e));
}
// Which monsters an Equip Spell can go on ("Equip only to a Machine monster"); null when the app
// can't read it.
export function equipTargets(card, { mine, theirs }) {
  const weak = String(card.desc || '').match(/Only a monster with an ATK of (\d+) points or less can be equipped/i);
  const only = weak ? [null, `monster with ${weak[1]} or less ATK`] : String(card.desc || '').match(/(?:Equip only to|You can only equip this card to) (?:an? |1 )?(.+?)\./i);
  let side = 'mine', filter = { kind: 'monster' };
  if (only) {
    const words = only[1].replace(/ (you control|your opponent controls)$/i, (all, who) => { side = /opponent/i.test(who) ? 'theirs' : 'mine'; return ''; });
    const which = parseWhich(`1 ${/monster$|^monster with/i.test(words) || /^"/.test(words) ? words : `${words} monster`}`);
    if (!which || !which.filter) return null;
    filter = which.filter;
  }
  const board = side === 'mine' ? mine : theirs;
  return monsters(board).filter((i) => { const c = cardIn(board.m1[i]); return canEquip(card, c, { sameSide: side === 'mine', alone: monsters(board).length === 1 }) && matchesFilter(c, filter); }).map((index) => ({ side, index, card: cardIn(board.m1[index]) }));
}
// A Field, Continuous or Equip Spell in the hand worth playing for what it does while it's face-up:
// the board is worth 300 more with it there. -> { card, slot, equip? } or null.
//   allowed(card): not locked, not one that costs LP to keep
export function choosePassive({ mine, theirs, allowed = () => true }) {
  const free = [1, 2, 3, 4, 5].find((i) => vacant(mine.st && mine.st[i]));
  const base = valueOf(mine, theirs);
  let best = null;
  (mine.hand || []).forEach((card, at) => {
    if (!card || !/Spell/.test(card.type || '') || !['Field', 'Continuous', 'Equip'].includes(card.race) || !allowed(card)) return;
    const slot = card.race === 'Field' ? 6 : free;
    if (!slot || (slot === 6 && here(cardIn(mine.st[6])))) return;
    const hand = mine.hand.filter((_, i) => i !== at);
    const places = card.race === 'Equip' ? equipTargets(card, { mine, theirs }) : [null];
    for (const to of places || []) {
      if (to && to.side !== 'mine') continue;
      const st = [...mine.st];
      st[slot] = { ...card, exists: true, set: false, spent: true, ...(to ? { equippedTo: { board: 'guestBoard', index: to.index, id: to.card.id, ...uidOf(to.card) } } : {}) };
      // The hand card it was counts for nothing here: only what it changes on the field does.
      const gain = valueOf({ ...mine, hand: [...hand, {}], st }, theirs) - base;
      if (gain >= 300 && (!best || gain > best.gain)) best = { card, slot, gain, ...(to ? { equip: to } : {}) };
    }
  });
  return best;
}

export function usableEffect(card) {
  if (!/Spell/.test((card && card.type) || '') || /Field|Equip|Continuous|Ritual/.test(card.race || '')) return null;
  const parsed = parseActions(card);
  if (parsed.left.length || parsed.effects.length !== 1) return null;
  const effect = parsed.effects[0];
  if (effect.note || !effect.from.includes('spelltraps')) return null;
  if (/^(?:If|When|While|During|Once per turn)\b|:\s/.test(effect.text)) return null;
  if (effect.steps.some((s) => s.do === 'detach')) return null;
  // "Remove any number of counters" and "Detach ... you control": the bot leaves them to you.
  if (effect.steps.some((s) => s.do === 'uncounter' && s.n === 'any')) return null;
  return effect;
}

// Which cards a step is used on: the opponent's best cards for what removes cards; for what
// brings a monster out or into the hand, the bot's best; for a cost, its least useful.
//   ctx: { want, seen, self }: the planner's own choice of targets (want, optionKeys to take first),
//   where to note what there was to choose from (seen), and the card using it.
export const optionKey = (o) => `${o.side}:${o.zone}:${o.card ? copyKey(o.card) : o.index}`;
function pickFor(step, options, ctx = {}) {
  const wanted = (list) => (ctx.want ? [...list.filter((o) => ctx.want.includes(optionKey(o))), ...list.filter((o) => !ctx.want.includes(optionKey(o)))] : list);
  const ranked = rankFor(step, options, ctx, wanted);
  if (ctx.seen && !step.pick.all && !step.pick.self && options.length > ranked.length) ctx.seen.push({ cost: !!step.cost, options, picked: ranked });
  return ranked;
}
function rankFor(step, options, ctx, wanted) {
  // Machina Fortress: "discard Machine monsters whose total Levels equal 8 or more": the least it can.
  if (step.cost && step.pick.minTotalLevel) {
    const use = [], pool = options.filter((o) => !(ctx.self && ctx.self.card && sameCopy(o.card, ctx.self.card))).sort((a, b) => atk(a.card) - atk(b.card));
    const total = () => use.reduce((k, o) => k + (Number(o.card.level) || 0), 0);
    for (const o of pool) if (total() < step.pick.minTotalLevel) use.push(o);
    for (const o of [...use]) if (total() - (Number(o.card.level) || 0) >= step.pick.minTotalLevel) use.splice(use.indexOf(o), 1);
    return total() >= step.pick.minTotalLevel ? use : [];
  }
  const n = step.pick.all || step.pick.self ? options.length : Math.min(step.pick.n || 1, options.length);
  const removing = ['graveyard', 'banished', 'hand', 'deck'].includes(step.to) && !step.cost;
  // Your face-down cards are unknown to it.
  const worth = (o) => (o.side === 'theirs' && o.card && o.card.set ? (o.zone === 'monsters' ? 1200 : 300) : isMonster(o.card) ? Math.max(atk(o.card), def(o.card)) : 300);
  const ranked = wanted([...options].sort((a, b) => {
    if (step.cost) return worth(a) - worth(b);
    if (removing && ['monsters', 'spelltraps'].includes(a.zone)) {
      // Take the opponent's cards from the field first, strongest first; the bot's own last.
      if (a.side !== b.side) return a.side === 'theirs' ? -1 : 1;
      return a.side === 'theirs' ? worth(b) - worth(a) : worth(a) - worth(b);
    }
    return worth(b) - worth(a);
  }));
  // "up to": only what helps (the opponent's field cards, or the bot's own gains).
  if ((step.pick.upTo || step.optional) && removing) return ranked.filter((o) => o.side === 'theirs' || !['monsters', 'spelltraps'].includes(o.zone)).slice(0, n);
  // Obedience Schooled: "with different names": one of each name.
  if (step.pick.differentNames) return ranked.filter((o, i) => ranked.findIndex((x) => x.card && o.card && x.card.name === o.card.name) === i).slice(0, n);
  if (step.pick.differentLevels) return ranked.filter((o, i) => ranked.findIndex((x) => x.card && o.card && Number(x.card.level) === Number(o.card.level)) === i).slice(0, n);
  return ranked.slice(0, n);
}

// Carries out an effect on these boards with the bot's choices. io gives the Deck: take(pile,
// card) -> card or null, draw() -> card or null, put(pile, card); it keeps decks (the cards a
// step can search for: { mainDeck, extraDeck }) up to date. Returns the boards after it,
// the steps done (for the log) and how many cards it drew, or null when it can't be carried out.
// answer: how the other player answered its activation ({ reflect, retarget }: activation-responses.js).
const PHONE_STEPS = ['bait', 'lastTurn', 'xyzDuel', 'tributeNow', 'equipShot', 'clash', 'lastCounter', 'juniors', 'theyChoose', 'iChoose', 'swapLp', 'theyPickAttribute', 'copyChosen', 'orderTop', 'lookTop', 'theirTop', 'xyzNow', 'peekHand', 'myGuess', 'theirChoiceOf', 'zoneDie', 'shuffleDeck', 'blockZones', 'shiftZone', 'distribute', 'swapAttacker', 'tradeAttack', 'declareAny', 'payMultiple', 'lockBoth', 'synchroNow', 'theirGuess', 'magicHats', 'turnLock', 'excavateTop', 'heroEmerges', 'reequip', 'bottomCard', 'tuckTop', 'gatherEquips', 'soulExchange', 'synchroLend', 'copyCard'];
export async function runEffect({ card, effect, mine, theirs, self, me, opponent, io, decks = {}, turn, answer = null, want = null, seen = null }) {
  const reflect = Number(answer && answer.reflect) || 0;
  const absorb = !!answer && answer.reflect === 'absorb'; // Energy-Absorbing Monolith
  const stopped = answer && ['guard', 'void'].includes(answer.reflect) ? answer.reflect : null; // Trap of Board Eraser, Ring of Defense
  // White Hole: Dark Hole destroys only its own player's monsters.
  if (answer && answer.reflect === 'spare') effect = { ...effect, steps: effect.steps.map((st) => (st.pick && st.destroy ? { ...st, pick: { ...st.pick, side: 'mine' } } : st)) };
  if (answer && answer.reflect === 'fake') effect = { ...effect, steps: effect.steps.map((st) => (st.destroy ? { ...st, sparesTraps: true } : st)) };
  let retarget = (answer && answer.retarget) || null;
  // Dragonic Knight: the card it targeted is gone.
  if (retarget && retarget.where === 'gone') { retarget = null; const i = effect.steps.findIndex((st) => !st.cost && st.destroy && st.pick); effect = { ...effect, steps: effect.steps.filter((st, k) => k !== i) }; }
  if (retarget && retarget.where === 'player') { retarget = null; effect = { ...effect, steps: effect.steps.map((st) => (st.cost ? st : forOtherPlayer(st))) }; }
  // Artifact Durendal: the effect becomes "Destroy 1 Spell/Trap Card your opponent controls" (its costs were paid).
  if (retarget && BECAME[retarget.where]) { const became = BECAME[retarget.where === 'dianaira' ? 'discards' : retarget.where]; retarget = null; effect = { ...effect, steps: [...effect.steps.filter((st) => st.cost), became] }; }
  let lastPicks = [];
  let paidPicks = [], summonedSelf = null; // as in the duel screen: cards paid as a cost; this card once it Summons itself
  let lastTargetPick = null;
  let lastTargets = [] // the cards targeted, for a later step on "that target"
  let lastMoved = 0;
  const done = [];
  let drawn = 0;
  let powerBond = 0;
  let drawTheirs = 0;
  const declaredNames = [];
  let stopAttack = false, endBattle = false, millTheirs = 0, banishTheirs = 0, toEndPhase = false, skipDraw = false;
  const lockOpponent = [];
  const lockSelf = [];
  const later = [];
  const atEnd = [];
  const battleMods = [], toTheirDeck = [];
  const times = (step) => (step.per ? countOf(step.per, { mine, theirs, self: self && self.card, moved: lastMoved }) : 1);
  let coinWon = null;
  let lastRoll = null;
  let declared = null;
  let raihoAnswered = false;
  if (effect.needsDamage && !(self && self.damage > 0)) return null;
  for (const [stepIndex, written] of effect.steps.entries()) {
    if ((written.coinRight && coinWon === false) || (written.coinWrong && coinWon !== false)) continue;
    if (written.ifRoll && !written.ifRoll.includes(lastRoll)) continue;
    if (written.ifOwns) { lastMoved = 0; continue; } // the bot leaves Dark Sage where it is
    if (written.unlessGrave && ((written.who === 'me' ? mine : theirs).graveyard || []).some((c) => c && c.name === written.unlessGrave)) continue;
    if ((written.ifControl || written.ifMoved) && !controlsNow(written, mine, lastMoved)) { lastMoved = 0; continue; }
    const step = withCount(written, mine, (written.paid || (written.pick && written.pick.paid)) && paidPicks.length ? paidPicks : lastPicks, lastMoved, declared, { theirs, self: summonedSelf || self, turn, myTurn: io.turnPlayer === undefined || io.turnPlayer === me });
    if (movedNone(step)) { lastMoved = 0; continue; }
    // "declare 1 Type of monster": the one that most of the opponent's face-up monsters have, and
    // fewest of the bot's.
    if (step.do === 'declare' && ['kind', 'number'].includes(step.what)) return null;
    if (step.do === 'declare') {
      const key = step.what === 'attribute' ? 'attribute' : 'race';
      const tally = new Map();
      for (const [b, w] of [[theirs, 1], [mine, -1]]) for (const z of (b && b.m1) || []) { const c = z && z.card ? z.card : z; if (c && c.exists && !c.set && c[key]) tally.set(c[key], (tally.get(c[key]) || 0) + w * (Number(c.atk) || 1)); }
      const best = [...tally].sort((x, y) => y[1] - x[1])[0];
      if (!best || best[1] <= 0) return null;
      declared = step.also ? { race: declared, [key]: best[0] } : best[0];
      done.push({ ...step, value: declared });
      continue;
    }
    // General Raiho of the Ice Barrier: the bot discards 1 card when it can; with none, its effect is negated.
    if (!raihoAnswered && !step.cost && step.do !== 'lasting') {
      raihoAnswered = true;
      if (raihoOver(card, self, theirs)) {
        const held = candidates({ mine, theirs, step: RAIHO_DISCARD, self, source: card });
        if (!held.length) return null;
        const paid = applyStep({ mine, theirs, step: RAIHO_DISCARD, picks: [held.reduce((x, y) => ((Number(y.card.atk) || 1200) < (Number(x.card.atk) || 1200) ? y : x))], me, opponent, turn, self });
        mine = paid.mine; theirs = paid.theirs;
        done.push(RAIHO_DISCARD);
      }
    }
    const prev = effect.steps[stepIndex - 1];
    if (step.ifDone && prev && (prev.do === 'move' || prev.do === 'token') && lastMoved === 0) break;
    if (step.unlessDone && lastMoved > 0) continue;
    if (step.ifLastIs && !(lastPicks[0] && lastPicks[0].card && matchesFilter(lastPicks[0].card, declaredFilter(step.ifLastIs, declared)))) { lastMoved = 0; continue; }
    if (step.do === 'lasting') { done.push(step); continue; }
    if (step.do === 'comeBack') {
      const r = applyStep({ mine, theirs, step, picks: [], me, opponent, turn, self: self && (self.card || self) });
      mine = r.mine;
      done.push(step);
      continue;
    }
    if (step.do === 'coin' || step.do === 'die') {
      // Light Barrier: an "Arcana Force" monster's effect is chosen, and the bot takes heads.
      const toss = step.do === 'coin' && effect.trigger === 'summoned' && picksArcana(card, mine) ? { ok: true, count: 1, result: 'Heads' } : tossFor(step);
      done.push({ ...step, result: toss.result });
      coinWon = toss.ok;
      lastMoved = toss.count;
      if (toss.roll) lastRoll = toss.roll;
      if (toss.faces != null) lastRoll = toss.faces;
      if (!toss.ok && !step.wrong) break;
      continue;
    }
    // Steps the bot doesn't plan for: it leaves those effects alone (and answers yours).
    if (PHONE_STEPS.includes(step.do) || step.sameTarget || step.keepMoved || (step.do === 'fusion' && step.materials.withSelf) || (step.do === 'atEnd' && !['destroyLast', 'eclipse'].includes(step.kind)) || (step.pick && (step.pick.including || step.pick.atkTotal || step.pick.exactTotalLevel || step.pick.totalLevel || step.pick.sameAtk || step.pick.nextMessage))) return null;
    if (step.do === 'mill' && step.to === 'banished') return null;
    // Your half (The Shallow Grave, Exchange): you do it on your screen (io.theirStep), after what the bot
    // has done so far is on the board. In a plan, the best you could do from what's in sight.
    // Ectoplasmer, Unification: the turn player does this with their own cards.
    if (step.do === 'turnPlayer') {
      const own = io.turnPlayer === undefined || io.turnPlayer === me;
      if (!own && io.theirStep) {
        const live = await io.theirStep(step.steps, { mine, theirs, name: card.name });
        if (live) { mine = live.mine; theirs = live.theirs; }
      } else {
        const r = await runEffect({ card: { id: 'turn', name: card.name, type: 'Spell Card' }, effect: { text: '', steps: step.steps, from: [] }, mine: own ? mine : theirs, theirs: own ? theirs : mine, self: null, me: own ? me : opponent, opponent: own ? opponent : me, io, decks: own ? decks : {}, turn });
        if (r) { mine = own ? r.mine : r.theirs; theirs = own ? r.theirs : r.mine; }
      }
      done.push(step);
      continue;
    }
    // Your opponent can pay, discard or reveal a card to stop the rest (Dark Scheme, Battle Break).
    if (step.do === 'theyMayStop') {
      const fits = (theirs.hand || []).filter((c) => c && matchesFilter(c, step.filter || { kind: 'card' }));
      const able = step.act === 'pay' ? (Number(theirs.lifePoints) || 0) > step.amount : fits.length > 0;
      const ways = step.act === 'pay' ? [`Pay ${step.amount} LP`] : step.act === 'discard' ? ['Discard 1 card'] : fits.map((c) => `Reveal ${c.name}`);
      const index = able && io.theirOption ? await io.theirOption([...ways, 'Let it happen'], card.name, 'You can stop its effect') : null;
      done.push(step);
      if (index == null || !ways[index]) continue;
      const rest = step.act === 'pay' ? { do: 'lp', who: 'opponent', amount: -step.amount }
        : step.act === 'discard' ? { do: 'move', pick: { from: ['hand'], side: 'theirs', filter: { kind: 'card' }, n: 1, all: false, upTo: false, theirChoice: true }, to: 'graveyard', discard: true } : null;
      if (!rest) break;
      const r = await runEffect({ card, effect: { text: '', steps: [rest], from: [] }, mine, theirs, self, me, opponent, io, decks, turn });
      if (r) { mine = r.mine; theirs = r.theirs; }
      break;
    }
    if (step.do === 'theirStep') {
      const sees = !(step.step.pick && step.step.pick.from.some((z) => z === 'deck' || z === 'extraDeck'));
      if (io.theirStep) {
        const live = await io.theirStep(step.step, { mine, theirs, name: card.name });
        if (live) { mine = live.mine; theirs = live.theirs; }
      } else if (sees) {
        const r = await runEffect({ card: { id: 'theirs', name: card.name, type: 'Spell Card' }, effect: { text: '', steps: [step.step], from: [] }, mine: theirs, theirs: mine, self: null, me: opponent, opponent: me, io, decks: {}, turn });
        if (r) { mine = r.theirs; theirs = r.mine; }
      } else return null;
      done.push(step);
      continue;
    }
    // Painful Choice, Power Tool Dragon: the bot shows its best cards; you (or chance) choose which it keeps.
    if (step.do === 'revealPick') {
      const options = candidates({ mine, theirs, mainDeck: decks.mainDeck || [], extraDeck: [], step, self });
      if (options.length < step.pick.n) return null;
      // Your face-down cards are unknown to it.
  const worth = (o) => (o.side === 'theirs' && o.card && o.card.set ? (o.zone === 'monsters' ? 1200 : 300) : isMonster(o.card) ? atk(o.card) : 1200);
      const shown = [...options].sort((a, b) => worth(b) - worth(a)).slice(0, step.pick.n);
      const answer = step.chooser === 'opponent' && io.theirOption ? await io.theirOption(shown.map((o) => o.card.name), card.name, step.question) : null;
      const keep = answer != null && shown[answer] ? answer : Math.floor(Math.random() * shown.length);
      for (const [i, o] of shown.entries()) {
        if (i !== keep && step.rest !== 'graveyard') continue;
        const got = await io.take('mainDeck', o.card);
        if (!got) return null;
        mine = applyStep({ mine, theirs, step: { do: 'move', pick: step.pick, to: i === keep ? 'hand' : 'graveyard' }, picks: [{ ...o, card: got, zone: 'taken' }], me, opponent, turn, self }).mine;
      }
      done.push(step);
      continue;
    }
    if (step.do === 'redirectAttack') return null; // the bot doesn't move attacks
    if (step.do === 'swap') return null; // Creature Swap is the duel screen's (and the bot only answers it)
    // Detach materials from this card (an Xyz Monster's cost): the oldest ones.
    if (step.do === 'detach' && (step.from === 'field' || step.pick)) return null;
    if (step.do === 'detach') {
      if (!self || self.zone !== 'monsters') return null;
      const b = { ...mine, m1: [...mine.m1], graveyard: [...(mine.graveyard || [])] };
      const o = { ...theirs, graveyard: [...(theirs.graveyard || [])] };
      const holder = b.m1[self.index] && (b.m1[self.index].card || b.m1[self.index]);
      const n = step.anyNumber ? Math.max(step.n, ((holder && holder.xyzMaterials) || []).length) : step.n;
      if (!detach({ board: b, other: o, index: self.index, n, owner: me })) return null;
      if (step.anyNumber) lastMoved = n;
      mine = b;
      theirs = o;
      done.push(step);
      continue;
    }
    // Polymerization: the strongest Fusion Monster whose materials it has, made from its weakest ones.
    // Metamorphosis (Tribute 1, a Fusion Monster of its Level) and The Eye of Timaeus (a Fusion Monster
    // that lists the target): the strongest match for its weakest monster.
    if (step.do === 'fusion' && (step.materials.sameLevel || step.materials.listed)) {
      const extra = (decks.extraDeck || []).filter((c) => /Fusion/.test(c.type || '') && !summonProblems(c, { how: 'special', from: 'extraDeck', boards: [mine] }).length);
      const fits = (o, f) => (step.materials.sameLevel ? Number(f.level) === Number(o.card.level) && !o.card.set : fusionMaterials(f).text.includes(`"${o.card.name}"`));
      const firstStep = step.materials.listed ? { do: 'move', pick: step.materials.target, to: 'graveyard' } : { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster' }, n: 1 }, to: 'graveyard', cost: true, tribute: true };
      let best = null;
      for (const o of candidates({ mine, theirs, step: firstStep, self })) {
        for (const f of extra) if (fits(o, f) && atk(f) > atk(o.card) && (!best || atk(f) - atk(o.card) > atk(best.f) - atk(best.o.card))) best = { o, f };
      }
      if (!best) return null;
      const taken = await io.take('extraDeck', best.f);
      if (!taken) return null;
      const sent = applyStep({ mine, theirs, step: { ...firstStep, to: 'graveyard' }, picks: [best.o], me, opponent, turn, self });
      const summoned = applyStep({ mine: sent.mine, theirs: sent.theirs, step: { do: 'move', pick: { from: ['extraDeck'], side: 'mine', filter: step.filter, n: 1 }, to: 'field' }, picks: [{ key: 'fusion', card: taken, side: 'mine', zone: 'taken', index: 0 }], me, opponent, position: 'attack', turn, self });
      mine = summoned.mine;
      theirs = summoned.theirs;
      if (decks.extraDeck) decks.extraDeck = decks.extraDeck.filter((c, i) => i !== decks.extraDeck.findIndex((x) => sameCopy(x, taken)));
      done.push(step);
      continue;
    }
    if (step.do === 'fusion') {
      const plan = chooseFusion({ mine, extra: decks.extraDeck || [], filter: step.filter, from: step.materials.from, self });
      if (!plan) return null;
      const taken = await io.take('extraDeck', plan.card);
      if (!taken) return null;
      const sent = applyStep({ mine, theirs, step: { do: 'move', pick: { from: step.materials.from, side: 'mine', filter: { kind: 'monster' }, n: plan.materials.length }, to: step.materials.to || 'graveyard' }, picks: plan.materials, me, opponent, turn, self });
      for (const { side, card: back } of sent.toDeck || []) if (side === 'mine') await io.put(/Fusion|Synchro|XYZ/.test(back.type || '') ? 'extraDeck' : 'mainDeck', back, 'shuffle');
      const strongest = Math.max(0, ...monsters(theirs).map((i) => cardIn(theirs.m1[i])).filter((c) => !c.set).map(atk));
      // Power Bond: it gains its original ATK, owed as damage in the End Phase (result.powerBond).
      // De-Fusion and Fusion Recovery: the materials are remembered (materialsUsed, usedAsMaterial).
      const usedIds = plan.materials.map((o) => copyKey(o.card));
      sent.mine = { ...sent.mine, graveyard: sent.mine.graveyard.map((c) => (c && usedIds.includes(copyKey(c)) ? { ...c, usedAsMaterial: 'fusion' } : c)) };
      const remembered = { ...taken, materialsUsed: plan.materials.map((o) => ({ id: o.card.id, name: o.card.name, atk: Number(o.card.atk) || 0 })) };
      const bonded = step.powerBond ? { ...remembered, gained: { ...(taken.gained || {}), atk: (Number(taken.gained && taken.gained.atk) || 0) + atk(taken) } } : remembered;
      if (step.powerBond) powerBond += atk(taken);
      const summoned = applyStep({ mine: sent.mine, theirs: sent.theirs, step: { do: 'move', pick: { from: ['extraDeck'], side: 'mine', filter: step.filter, n: 1 }, to: 'field', ...(step.endPhase ? { endPhase: step.endPhase } : {}) },
        picks: [{ key: 'fusion', card: bonded, side: 'mine', zone: 'taken', index: 0 }], me, opponent, position: atk(taken) >= strongest ? 'attack' : 'defense', turn, self });
      mine = summoned.mine;
      theirs = summoned.theirs;
      if (decks.extraDeck) decks.extraDeck = decks.extraDeck.filter((c, i) => i !== decks.extraDeck.findIndex((x) => sameCopy(x, taken)));
      done.push(step);
      continue;
    }
    if ((step.do === 'counter' && !step.pick) || step.do === 'uncounter' || step.do === 'needCounters') {
      if (step.n === 'any' || step.from === 'any') return null;
      if (counterProblem({ mine, theirs, steps: [step], self })) return null;
      const r = applyStep({ mine, theirs, step, picks: [], me, opponent, turn, self });
      mine = r.mine;
      theirs = r.theirs;
      done.push(step);
      continue;
    }
    // A step on this card alone, with nothing to pick ("This card can't attack this turn").
    if (!step.pick && step.do === 'selfNoAttack') {
      const r = applyStep({ mine, theirs, step, picks: [], me, opponent, turn, self });
      mine = r.mine;
      theirs = r.theirs;
      done.push(step);
      continue;
    }
    if (step.do === 'token') {
      const r = applyStep({ mine, theirs, step, picks: [], me, opponent, position: step.position || 'defense', turn, self });
      mine = r.mine;
      theirs = r.theirs;
      lastMoved = r.moved;
      done.push(step);
      continue;
    }
    // Swap Frog's extra Normal Summon: the bot doesn't use it (its decks have no "Frog" monsters).
    if (step.do === 'bonusNormal') { done.push(step); continue; }
    // De-Fusion, De-Synchro: the materials of the monster just returned, if all are in the graveyard.
    if (step.do === 'summonMaterials') {
      const back = lastPicks[0] && lastPicks[0].card;
      const used = (back && back.materialsUsed) || [];
      const where = used.map((u) => (mine.graveyard || []).findIndex((c) => c && sameCopy(c, u)));
      const free = SLOTS.filter((i) => vacant(mine.m1[i])).length;
      if (!used.length || where.some((i) => i < 0) || free < used.length) continue;
      const picks = where.map((i) => ({ key: `mine:graveyard:${mine.graveyard[i].id}:${i}`, card: mine.graveyard[i], side: 'mine', zone: 'graveyard', index: i }));
      const r = applyStep({ mine, theirs, step: { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: {}, n: picks.length, all: false, upTo: false }, to: 'field' }, picks, me, opponent, position: 'defense', turn, self, boardNames: { mine: 'guestBoard', theirs: 'hostBoard' } });
      mine = r.mine;
      theirs = r.theirs;
      done.push(step);
      continue;
    }
    // Don Zaloog: duel-bot.js has the server mill your Deck.
    if (step.do === 'millTheirs' && step.to === 'banished') { banishTheirs += step.n * times(step); done.push(step); continue; }
    if (step.do === 'millTheirs' && effect.steps[stepIndex + 1] && effect.steps[stepIndex + 1].pick && effect.steps[stepIndex + 1].pick.countLast) return null; // Digvorzhak: it can't see what was sent
    if (step.do === 'millTheirs') { millTheirs += step.n * times(step); done.push(step); continue; }
    if (step.do === 'drawTheirs') { drawTheirs += step.n * times(step); done.push(step); continue; }
    // Gishki Diviner, Archfiend's Oath: the name it has most copies of left in its Deck (the server
    // excavates). Mind Crush would need the opponent's hand, which the bot doesn't look at.
    if (step.do === 'declareName') {
      if (step.where !== 'top') return null;
      const tally = new Map();
      for (const c of decks.mainDeck || []) if (c && c.name) tally.set(c.name, (tally.get(c.name) || 0) + 1);
      const best = [...tally].sort((x, y) => y[1] - x[1])[0];
      if (!best) return null;
      declaredNames.push(best[0]);
      done.push({ ...step, value: best[0] });
      continue;
    }
    // Krebons, Battle Fader: duel-bot.js stops the attack and ends the Battle Phase.
    if (step.do === 'toEndPhase') { toEndPhase = true; done.push(step); continue; }
    if (step.do === 'skipDraw') { skipDraw = step.theirs ? 'theirs' : true; done.push(step); continue; }
    if (step.do === 'lockOpponent') { lockOpponent.push(step); done.push(step); continue; }
    // Dice Re-Roll, Chain Material, Spirit Elimination: only the duel screen uses these.
    if (step.do === 'lockSelf' && ['pyroClock', 'reRoll', 'chainMaterial', 'spiritElimination'].includes(step.kind)) return null;
    if (step.do === 'lockSelf') { lockSelf.push(step); done.push(step); continue; }
    // Different Dimension Capsule: finished by the server later (shared/later.js).
    if (step.do === 'later') { later.push({ step, ids: laterIds(step, card, lastPicks) }); done.push(step); continue; }
    // "you take no battle damage from that battle" (duel-bot.js writes duel.pendingAttack.modifiers).
    if (step.do === 'battleMod' && step.revives) return null; // Reanimation Wave: what comes after the battle
    if (step.do === 'battleMod') { battleMods.push(step.mod); done.push(step); continue; }
    if (step.do === 'atEnd') { atEnd.push({ kind: step.kind, ids: lastPicks.map((p) => p && copyKey(p.card)).filter((id) => id != null) }); done.push(step); continue; }
    if (step.do === 'negateAttack' || step.do === 'endBattle') {
      if (step.do === 'negateAttack') stopAttack = true; else endBattle = true;
      done.push(step);
      continue;
    }
    if (step.do === 'mill') {
      const graveyard = io.mill ? await io.mill(step.n * times(step)) : null;
      if (!graveyard) return null;
      const had = (mine.graveyard || []).length;
      mine = { ...mine, graveyard };
      lastPicks = graveyard.slice(had).map((c, k) => ({ key: `mine:graveyard:${c && c.id}:${had + k}`, card: c, side: 'mine', zone: 'graveyard', index: had + k }));
      lastMoved = lastPicks.length;
      done.push(step);
      continue;
    }
    if (step.do === 'draw') {
      for (let i = 0; i < step.n * times(step); i++) {
        const got = await io.draw();
        if (!got) return null;
        mine = { ...mine, hand: [...(mine.hand || []), got] };
        drawn += 1;
      }
      done.push(step);
      continue;
    }
    if (step.do === 'lp') {
      let side = step.who === 'me' ? 'mine' : 'theirs';
      // Barrel Behind the Door: damage meant for you is the bot's instead.
      const reflected = reflect > 0 && side === 'theirs' && !step.cost && step.amount !== 'half' && step.amount !== 'toLeave' && (step.equalTo || step.ofAll ? step.sign < 0 : step.amount < 0);
      if (reflected) side = 'mine';
      const board = side === 'mine' ? mine : theirs;
      const lp = typeof board.lifePoints === 'number' ? board.lifePoints : 8000;
      if (step.amount === 'toLeave') {
        // Ra: pay down to step.keep; the card gains what was paid.
        const paid = Math.max(0, lp - step.keep);
        mine = { ...mine, lifePoints: Math.min(lp, step.keep) };
        if (step.gainSelf && self && self.card) mine = { ...mine, m1: (mine.m1 || []).map((c) => (c && sameCopy(c, self.card) ? { ...c, gained: { atk: Number((c.gained || {}).atk || 0) + paid, def: Number((c.gained || {}).def || 0) + paid } } : c)) };
        done.push(step);
        continue;
      }
      let amount = step.amount === 'half' ? 0 : step.amount * times(step);
      if (step.ofAll) { const total = lastPicks.reduce((sum, p) => sum + (Number(p.card && p.card.atk) || 0), 0); amount = step.sign * (step.half ? Math.floor(total / 2) : total); }
      else if (step.equalTo) {
        const from = step.ofSelf ? self && self.card : lastPicks[0] && lastPicks[0].card;
        const value = Number(from && from[step.equalTo]) || 0;
        amount = step.sign * (step.half ? Math.floor(value / 2) : value);
      }
      if (reflected) amount *= reflect;
      if (absorb && side === 'theirs' && !step.cost && amount < 0) amount = -amount;
      if (stopped && !step.cost && amount < 0 && (stopped === 'void' || side === 'theirs')) { done.push(step); continue; }
      amount = lpChange(amount, side, { mine, theirs });
      const next = step.amount === 'half' ? Math.ceil(lp / 2) : Math.max(0, lp + amount);
      if (side === 'mine') mine = step.cost ? notePaid({ ...mine, lifePoints: next }, lp - next, turn) : { ...mine, lifePoints: next }; else theirs = { ...theirs, lifePoints: next };
      done.push(reflected ? { do: 'lp', who: 'me', amount } : step);
      continue;
    }
    // A step on this card alone, with nothing to pick ("this card gains 600 ATK"), as the duel screen does.
    if (!step.pick) {
      const r = applyStep({ mine, theirs, step, picks: [], me, opponent, turn, self: summonedSelf || self });
      mine = r.mine; theirs = r.theirs;
      done.push(step);
      continue;
    }
    const options = candidates({ mine, theirs, mainDeck: decks.mainDeck || [], extraDeck: decks.extraDeck || [], step, self: (step.pick && step.pick.self && summonedSelf) || self, source: card })
      // A monster its own text says can't be Special Summoned this way isn't brought out.
      .filter((o) => step.to !== 'field' || !summonProblems(o.card, { how: 'special', from: o.zone === 'deck' ? 'deck' : o.zone, by: card && card.name, boards: [mine, theirs] }).length)
      // The bot never pays a cost with the monster using the effect (only a player chooses to,
      // as with Swap Frog).
      .filter((o) => !(step.cost && !step.tribute && o.zone === 'monsters' && o.side === 'mine' && card && sameCopy(o.card, card)));
    // Fengsheng Mirror: "Look at your opponent's hand": nothing to change.
    if (step.do === 'look') { done.push(step); continue; }
    if (step.do === 'show') {
      const sets = [...(mine.m1 || []), ...(mine.st || [])].map((z) => (z && z.card ? z.card : z)).filter((c) => c && c.exists && c.set);
      const seen = step.what === 'self' ? [card] : step.what === 'set' ? sets : (mine.hand || []).filter(Boolean);
      if (io.show && seen.length) await io.show(seen, `revealed for ${card.name}`);
      if (step.what === 'self') mine = applyStep({ mine, theirs, step, picks: [], self, me, opponent, turn }).mine;
      done.push(step);
      continue;
    }
    if (step.do === 'choose') {
      if (!options.length) return null;
      const many = step.pick.n || 1;
      if (options.length < many) return null;
      lastPicks = step.pick.battled || step.pick.battling ? options : pickFor({ ...step, pick: { ...step.pick, n: many } }, options, { want, seen, self });
      done.push(step);
      continue;
    }
    if (!options.length) {
      if (step.cost || step.pick.self) return null;
      if (step.do === 'move') lastMoved = 0;
      continue;
    }
    if (step.cost && !step.pick.all && !step.pick.upTo && options.length < (step.pick.n || 1)) return null;
    // "that target" again (Forbidden Lance: "it loses 800 ATK, but is unaffected ..."): the same target pick
    // as the step before means the card already chosen.
    const again = step.pick.target && lastTargetPick === JSON.stringify(step.pick) && lastTargets.length ? options.filter((o) => lastTargets.some((l) => l.key === o.key)) : null;
    // Rescue Rabbit: "with the same name": a name it has enough copies of.
    const named = step.pick.sameName ? (() => { const by = new Map(); for (const o of options) by.set(o.card.name, [...(by.get(o.card.name) || []), o]); return [...by.values()].find((g) => g.length >= (step.pick.n || 1)) || []; })() : null;
    // "Your opponent discards 1 card": they choose (io.theirDiscard asks them on their screen);
    // without an answer, at random.
    let theirs1 = null;
    if (step.pick.theirChoice) {
      const n = Math.min(step.pick.n || 1, options.length);
      const onField = !step.pick.from.includes('hand');
      const picked = options.length > n && onField && io.theirField ? (await io.theirField(options, n, card.name, step.theirTribute ? 'to Tribute' : 'to send to the graveyard')) || [] : [];
      const ids = options.length > n && !onField && io.theirDiscard ? (await io.theirDiscard(n, card.name)) || [] : [];
      const chosen = options.length <= n ? options : options.filter((o, i) => (onField ? picked.includes(i) : hasIt(ids, o.card))).slice(0, n);
      theirs1 = chosen.length < n ? [...chosen, ...options.filter((o) => !chosen.includes(o)).sort(() => Math.random() - 0.5).slice(0, n - chosen.length)] : chosen;
    }
    let picks = (theirs1 || (again && again.length ? again : step.pick.battled || step.pick.battling || step.pick.random ? options : pickFor(step, named || options, { want, seen, self }))).map((o) => ({ ...o }));
    if (step.pick.target) lastTargetPick = JSON.stringify(step.pick);
    // A cost it can't pay in full: the effect can't be used.
    if (!picks.length && step.cost && !step.optional) return null;
    if (!picks.length) continue;
    // Skill Prisoner: the effect is negated.
    if (prisonerOf(card, step, picks, turn)) return null;
    // Shift, Fairy's Hand Mirror: you choose the new target of the bot's effect.
    if (retarget && step.pick.target && picks.length === 1 && ['monsters', 'spelltraps'].includes(picks[0].zone)) {
      const others = options.filter((o) => o.key !== picks[0].key && canBecomeTarget(retarget, o));
      if (others.length) {
        const chosen = others.length === 1 || !io.theirField ? [0] : (await io.theirField(others, 1, retarget.name, `as the new target of ${card.name}`)) || [];
        picks = [{ ...(others[chosen[0] ?? Math.floor(Math.random() * others.length)] || others[0]) }];
      }
      retarget = null;
    }
    // Your Spirit Elimination: monsters you control are banished instead of the ones in your graveyard.
    const swap = io.spiritElimination && spiritSwap(step, picks, theirs, 'theirs');
    if (swap) {
      const said = swap.instead.length > swap.n && io.theirField ? (await io.theirField(swap.instead, swap.n, 'Spirit Elimination', 'to be banished instead')) || [] : [];
      const chosen = swap.instead.filter((o, i) => said.includes(i)).slice(0, swap.n);
      picks = swapped(picks, swap, [...chosen, ...swap.instead.filter((o) => !chosen.includes(o))].slice(0, swap.n));
    }
    for (const p of picks.filter((x) => x.zone === 'deck' || x.zone === 'extraDeck')) {
      const pile = p.zone === 'deck' ? 'mainDeck' : 'extraDeck';
      const got = await io.take(pile, p.card);
      if (!got) return null;
      p.card = got;
      p.zone = 'taken';
    }
    const strongest = Math.max(0, ...monsters(theirs).map((i) => cardIn(theirs.m1[i])).filter((c) => !c.set).map(atk));
    const position = step.defenseOrSet ? 'defense' : step.attackOrSet ? (atk(picks[0].card) >= strongest ? 'attack' : 'set') : step.to === 'field' && !step.position && step.do === 'move'
      ? (atk(picks[0].card) >= strongest ? 'attack' : 'defense') : null;
    // The bot is the guest.
    const r = applyStep({ mine, theirs, step, picks, me, opponent, position, turn, self: summonedSelf || self, boardNames: { mine: 'guestBoard', theirs: 'hostBoard' } });
    if (step.cost && picks.length) paidPicks = picks;
    if (self && step.pick.self && step.do === 'move' && step.to === 'field' && r.placed.length) summonedSelf = { ...self, zone: 'monsters', side: 'mine', index: r.placed[0].index, id: r.placed[0].id };
    if (step.pick.target && picks.length) lastTargets = picks;
    lastPicks = picks;
    lastMoved = r.moved;
    mine = r.mine;
    theirs = r.theirs;
    // Cards of the other player's go back into their own Deck, by the server.
    if (r.toDeck.some((x) => x.side === 'theirs')) toTheirDeck.push(...backToTheirDeck(picks, step, me));
    for (const { side, card: back, top, bottom } of r.toDeck) if (side === 'mine') await io.put(/Fusion|Synchro|XYZ/.test(back.type || '') ? 'extraDeck' : 'mainDeck', back, top ? 'top' : bottom ? 'bottom' : 'shuffle');
    done.push(step);
  }
  return { mine, theirs, done, drawn, drawTheirs, declaredNames, powerBond, stopAttack, endBattle, millTheirs, banishTheirs, toEndPhase, skipDraw, lockOpponent, lockSelf, later, atEnd, battleMods, toTheirDeck };
}

// A dry run of an effect: the board's value for the bot afterwards minus before, with the Deck
// copied (a drawn card counts as an unknown card in the hand). null when it can't be used.
export async function planEffect({ card, effect, mine, theirs, self, me, opponent, mainDeck = [], extraDeck = [], turn, want = null, seen = null }) {
  if (deckNeedsProblem(effect, mainDeck)) return null; // Artifact Ignition
  const decks = { mainDeck: [...mainDeck], extraDeck: [...extraDeck] };
  const io = {
    take: async (pile, c) => { const i = decks[pile].findIndex((x) => sameCopy(x, c)); if (i < 0) return null; const [got] = decks[pile].splice(i, 1); return got; },
    draw: async () => (decks.mainDeck.length ? { ...decks.mainDeck.shift(), unknown: true } : null),
    put: async () => {},
  };
  const before = valueOf(mine, theirs);
  // One that goes face-down now, it saw first (The Shallow Grave, Book of Moon).
  const unseen = new Set(monsters(theirs).map((i) => cardIn(theirs.m1[i])).filter((c) => c.set).map(copyKey));
  const after = await runEffect({ card, effect, mine, theirs, self, me, opponent, io, decks, turn, want, seen });
  if (!after) return null;
  // A stopped attack, or an ended Battle Phase, saves what the attack would have cost.
  const saved = (after.stopAttack || after.endBattle ? 1000 : 0) + 100 * (after.millTheirs || 0) - 300 * (after.drawTheirs || 0);
  return { gain: valueOf(after.mine, after.theirs, unseen) - before + saved, after };
}

// ---- Battle ----
const plainBattle = (a, t) => {
  if (!t) return { direct: true, damageToDefender: atk(a), damageToAttacker: 0, attackerDestroyed: false, targetDestroyed: false };
  if (t.set || t.defensePosition) {
    const d = def(t);
    return { defending: true, flip: !!t.set, attackerDestroyed: false, targetDestroyed: atk(a) > d, damageToDefender: 0, damageToAttacker: atk(a) < d ? d - atk(a) : 0 };
  }
  const x = atk(a), y = atk(t);
  return { attackerDestroyed: x <= y, targetDestroyed: x >= y, damageToDefender: x > y ? x - y : 0, damageToAttacker: x < y ? y - x : 0 };
};
// The outcome of a battle, as the duel screen works it out (with the boards' restrictions).
export const battle = (attacker, target, ctx) => applyRestrictions(plainBattle(attacker, target), attacker, target, ctx);

// The next attack to declare, or null. stats(board, index) gives a monster with its current
// ATK/DEF. Attacks the opponent's strongest monster that some attacker beats, with the weakest
// attacker that still wins it; with nothing to beat, attacks directly where it can.
//   attacked: zone indexes that already attacked this turn
export function chooseAttack({ me, them, turn, attacked = [], stats, duel = null, only = null }) {
  // only: the zone of the one monster choosing (a replay, shared/attack-replay.js).
  // Cyber Twin Dragon and the like attack twice.
  const ready = monsters(me).filter((i) => (only == null || i === only) && attacked.filter((x) => x === i).length < attacksAllowed(cardIn(me.m1[i]), { always: true, turn })).map((i) => ({ i, c: stats('mine', i) }))
    .filter(({ c }) => c && !c.set && !c.defensePosition);
  const foes = monsters(them).map((i) => ({ i, c: stats('theirs', i) }));
  const ctx = { attackerBoard: me, defenderBoard: them, turn };
  const allowed = (a, t) => !attackProblems({ attacker: a.c, attackerIndex: a.i, target: t ? t.c : null, mine: me, theirs: them, turn, duel: { ...(duel || {}), turn, attacks: attacked } }).length;
  const good = [];
  for (const t of foes) {
    for (const a of ready) {
      if (!allowed(a, t)) continue;
      // A face-down monster's DEF is unknown to the bot: attack it only with 1500+ ATK.
      if (t.c.set) { if (atk(a.c) >= 1500) good.push({ a, t, worth: 500, cost: atk(a.c) }); continue; }
      const r = battle(a.c, t.c, ctx);
      if (r.targetDestroyed && !r.attackerDestroyed) good.push({ a, t, worth: monsterValue(t.c), cost: atk(a.c) });
      else if (!r.attackerDestroyed && !r.targetDestroyed && r.damageToDefender > 0) good.push({ a, t, worth: r.damageToDefender / 4, cost: atk(a.c) });
    }
  }
  good.sort((x, y) => y.worth - x.worth || x.cost - y.cost);
  if (good.length) return { attackerIndex: good[0].a.i, targetIndex: good[0].t.i };
  // Directly: with no monsters in the way, or a monster that can attack directly anyway.
  const direct = ready.filter((a) => (!foes.length || inPlay(a.c, { own: me, other: them }).canAttackDirectly) && allowed(a, null))
    .sort((x, y) => atk(y.c) - atk(x.c));
  if (direct.length) return { attackerIndex: direct[0].i, targetIndex: null };
  // One that must attack does, on the monster that costs it least.
  for (const a of ready) {
    if (attacked.includes(a.i) || !mustAttack(cardIn(me.m1[a.i]), { mine: me, theirs: them, turn })) continue;
    const t = foes.filter((x) => allowed(a, x)).sort((x, y) => (x.c.defensePosition ? def(x.c) : atk(x.c)) - (y.c.defensePosition ? def(y.c) : atk(y.c)))[0];
    if (t) return { attackerIndex: a.i, targetIndex: t.i };
  }
  return null;
}

// ---- Battle positions (Main Phase 2) ----
// A face-up Attack Position monster that would lose to the opponent's strongest face-up monster
// goes to Defense Position when its DEF holds better; not the turn it was Summoned, after it
// attacked, or twice a turn. Returns the zone indexes to change.
export function choosePositionChanges({ me, them, turn, attacked = [], changed = [], stats }) {
  const threat = Math.max(0, ...monsters(them).map((i) => stats('theirs', i)).filter((c) => c && !c.set && !c.defensePosition).map(atk));
  if (!threat) return [];
  return monsters(me).filter((i) => {
    const c = stats('mine', i);
    if (!c || c.set || c.defensePosition || c.summonedTurn === turn || attacked.includes(i) || changed.includes(i)) return false;
    if (lastingPositionProblem(c, [me, them])) return false; // Dragon Capture Jar, Final Attack Orders
    return atk(c) < threat && def(c) > atk(c);
  });
}

// A Ritual Summon worth making: a Ritual Monster in the hand, a Ritual Spell in the hand that
// can summon it, and Tributes from the hand or field whose Levels add up to what it asks. Hand
// cards are Tributed before field monsters, weakest first, and only when the Ritual Monster beats
// the field monsters it uses up. Advanced Ritual Art sends Normal Monsters from the Deck instead.
// -> { monster, spell, tributes: [{ from: 'hand' | 'monsters', index, card }], fromDeck: [card] } or null
export function chooseRitual({ me, deck = [] }) {
  const hand = me.hand || [];
  let best = null;
  for (const monster of hand) {
    if (!isRitualMonster(monster)) continue;
    const spell = findRitualSpell(monster, hand, []);
    if (!spell || ritualFromField(spell.card) || (ritualPay(spell.card, monster) && (Number(me.lifePoints) || 0) <= ritualPay(spell.card, monster) + 2000)) continue;
    const need = ritualRequirement(spell.card, monster);
    if (!need.level) continue;
    const pick = (pool) => {
      // Smallest set (fewest cards, then weakest) reaching the Level; an exact one when asked.
      const worth = (c) => Math.max(atk(c), Number(c && c.def) || 0) + (c && c.exists ? 1000 : 0);
      const sorted = [...pool].sort((x, y) => worth(x.card) - worth(y.card));
      let found = null;
      const n = Math.min(sorted.length, 12);
      const walk = (i, chosen, sum) => {
        if (need.exact ? sum === need.level : sum >= need.level) {
          if (!found || chosen.length < found.length) found = [...chosen];
          return;
        }
        if (i >= n || (need.exact && sum > need.level) || (found && chosen.length >= found.length)) return;
        chosen.push(sorted[i]); walk(i + 1, chosen, sum + levelOf(sorted[i].card)); chosen.pop();
        walk(i + 1, chosen, sum);
      };
      walk(0, [], 0);
      return found;
    };
    let tributes = null, fromDeck = [];
    if (ritualFromDeck(spell.card)) {
      const normals = deck.map((card, index) => ({ from: 'deck', index, card })).filter((o) => /Normal Monster/.test(o.card.type || ''));
      const got = pick(normals);
      if (got) fromDeck = got.map((o) => o.card);
    }
    if (!fromDeck.length) {
      const pool = [
        ...hand.map((card, index) => ({ from: 'hand', index, card })).filter((o) => !sameCopy(o.card, monster) && !sameCopy(o.card, spell.card) && /Monster/.test(o.card.type || '') && levelOf(o.card) > 0),
        ...SLOTS.map((index) => ({ from: 'monsters', index, card: me.m1[index] })).filter((o) => o.card && o.card.exists && !o.card.isToken && levelOf(o.card) > 0),
      ].filter((o) => !tributeBlock(o.card, 'ritual'));
      tributes = pick(pool);
      if (!tributes) continue;
      const lost = tributes.filter((o) => o.from === 'monsters').reduce((sum, o) => sum + atk(o.card), 0);
      if (atk(monster) <= lost) continue;
    }
    const score = atk(monster) - (tributes || []).length * 100;
    if (!best || score > best.score) best = { monster, spell: spell.card, tributes: tributes || [], fromDeck, score };
  }
  return best && levelSum(best.fromDeck.length ? best.fromDeck : best.tributes.map((o) => o.card)) ? best : null;
}
