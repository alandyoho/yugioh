// Union monsters (X-Head Cannon's Y-Dragon Head and Z-Metal Tank, V-Tiger Jet, the Metallizing
// Parasite...): "Once per turn, you can either: Target 1 "X" you control; equip this card to that
// target, OR: Unequip it and Special Summon it." The card goes to its controller's Spell & Trap
// Zone with unionEquip and equippedTo (stats.js reads "A monster equipped with this card gains 400
// ATK/DEF"); unequipped, it comes back face-up in Attack Position.
//
// Destruction substitutes, also for Relinquished and Thousand-Eyes Restrict ("If this card would
// be destroyed by battle, destroy that equipped monster instead"): applyBattleSubstitutes puts
// back a monster destroyed by battle and sends the equip to the graveyard instead.

import { sameCopy, copyKey, isIt } from './copies.js';
import { equipSubstitute, selfSubstitute, substituteFor, payGuard } from './substitutes.js';
import { applySwap } from './shields.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const BOARDS = ['hostBoard', 'guestBoard'];
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });

const UNION = /Once per turn,(?: during your Main Phase,)?(?: if you control this (?:monster|card) on the field,)? you can (?:either: )?(?:Target 1 ([^;]+?) you control(?:, or 1 Fusion Monster you control that lists "([^"]+)" as (?:a )?Fusion Material)?; equip this card to that target|equip (?:it|this card) to (?:an? |your )?(.+?)(?: you control| on your side of the field)?(?: as an Equip (?:Spell )?Card)?),? OR:? unequip (?:the Union equipment|this card|it) (?:and|to) Special Summon (?:this card|it)(?: in (?:face-up )?Attack Position)?\./i;

// What a Union can equip to, as a filter: names in quotes, a Type, or any face-up monster.
function unionFilter(who) {
  const names = [...String(who).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  // One name: as the reader's "named" (a card, or an archetype such as "Vylon"); several: exact names.
  if (names.length === 1) return { named: names[0] };
  if (names.length) return { names };
  const type = String(who).match(/\b([A-Z][a-z]+(?:-(?!Type)[A-Z][a-z]+)?)(?:-Type)? monster\b/);
  if (type && !/^(?:Face|Monster)$/i.test(type[1])) return { race: type[1] };
  return {};
}

// The monster is "name", or a Fusion Monster whose materials (its first line) list "name".
export const namedOrListed = (card, name) => !!card && (card.name === name
  || (/Fusion/.test(card.type || '') && String(card.desc || '').split(/\r?\n/)[0].includes(`"${name}"`)));

export const UNION_SENTENCE = UNION;
export function isUnion(card) {
  return !!(card && /Union/.test(card.type || '') && UNION.test(String(card.desc || '').replace(/\s+/g, ' ')));
}

// The two effects, sharing one use per turn, and the sentence they come from.
export function unionEffects(card) {
  const text = String(card.desc || '').replace(/\s+/g, ' ');
  const m = text.match(UNION);
  if (!m) return null;
  // Armored Cybern: "Cyber Dragon", or a Fusion Monster that lists it as a material.
  const filter = m[2] ? { nameOrMaterial: m[2] } : unionFilter(m[1] || m[3]);
  const limit = { per: 'turn', shared: 'union', index: 0 };
  return {
    sentence: m[0],
    effects: [
      { text: m[0], from: ['monsters'], limit, note: null,
        steps: [{ do: 'unionEquip', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster', faceUp: true, ...filter }, n: 1, all: false, upTo: false, target: true, notSelf: true } }] },
      { text: m[0], from: ['spelltraps'], limit, note: null,
        steps: [{ do: 'unionUnequip', pick: { key: 'self', self: true, from: ['spelltraps'], side: 'mine', n: 1 } }] },
    ],
  };
}

// Whether a monster may be the Union's target (the filter above).
export function unionTargetOk(target, filter) {
  if (!exists(target) || target.set) return false;
  if (filter.names && !filter.names.includes(target.name)) return false;
  if (filter.named && !String(target.name || '').includes(filter.named) && target.archetype !== filter.named) return false;
  if (filter.race && target.race !== filter.race) return false;
  if (filter.nameOrMaterial && !namedOrListed(target, filter.nameOrMaterial)) return false;
  return true;
}

// ---- destruction substitutes ----
// Read in substitutes.js; these two are kept for the callers that ask about one card.
export const isEquipSubstitute = (card) => !!equipSubstitute(card);
export const isSelfSubstitute = (card) => !!selfSubstitute(card);

// The server rule: an attack just resolved (duel.pendingAttack gone) and its attacker or target
// went from the Monster Zone to a graveyard while it had a substitute: it comes back to its zone
// and the substitute goes to its owner's graveyard instead.
export function applyBattleSubstitutes(previous, next) {
  const was = previous && previous.duel && previous.duel.pendingAttack;
  if (!was || !next || !next.duel || (next.duel.pendingAttack && next.duel.pendingAttack.at === was.at)) return next;
  let out = next;
  const lines = [];
  const attackerBoard = was.by === previous.host ? 'hostBoard' : 'guestBoard';
  const defenderBoard = attackerBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  // A card answering the attack took the attacker away (Sakuretsu Armor): a card effect, not the battle.
  const cause = [].concat(next.duel.event || []).some((e) => e && e.kind === 'attackerGone') ? 'effect' : 'battle';
  for (const [board, index, id] of [[attackerBoard, was.attackerIndex, was.attackerUid ?? was.attackerId], [defenderBoard, was.targetIndex, was.targetUid ?? was.targetId]]) {
    if (index == null || id == null) continue;
    const before = cardIn(((previous[board] || {}).m1 || [])[index]);
    if (!exists(before) || !isIt(before, id)) continue;
    const now = cardIn(((out[board] || {}).m1 || [])[index]);
    if (exists(now)) continue; // still there (or another card is)
    // It went to a graveyard (not banished, not returned to the hand).
    const graveBoard = BOARDS.find((b) => ((out[b] || {}).graveyard || []).some((c) => c && sameCopy(c, before)) && !((previous[b] || {}).graveyard || []).some((c) => c && sameCopy(c, before)));
    if (!graveBoard) continue;
    const sub = substituteFor({ hostBoard: previous.hostBoard, guestBoard: previous.guestBoard }, { board, zone: 'monsters', index }, before, cause, { turn: previous.duel.turn });
    if (!sub) continue;
    // Something else paid instead (shields.js): the monster and its materials back in place first.
    if (sub.kind === 'swap') {
      const ids = new Set([before, ...(before.xyzMaterials || [])].map(copyKey));
      const boards = {};
      for (const b of BOARDS) {
        const old = new Set(((previous[b] || {}).graveyard || []).map(copyKey));
        boards[b] = { ...out[b], graveyard: ((out[b] || {}).graveyard || []).filter((c) => !(c && ids.has(copyKey(c)) && !old.has(copyKey(c)))) };
      }
      boards[board] = { ...boards[board], m1: boards[board].m1.map((z, i) => (i === index ? { ...before } : z)) };
      applySwap(boards, sub.ops, { turn: previous.duel.turn, leaving: ({ equippedTo, equipMonster, unionEquip, ...c }) => ({ ...c, exists: false, set: false, defensePosition: false }),
        owners: (c, b) => (c.user && c.user === out.host ? 'hostBoard' : c.user && c.user === out.opponent ? 'guestBoard' : b) });
      out = { ...out, ...boards };
      lines.push(sub.line);
      continue;
    }
    if (sub.kind === 'detach' || sub.kind === 'counter' || sub.kind === 'guard') {
      // Detach 1 material, or remove 1 counter, instead: the monster back, its other materials
      // out of the graveyard.
      const kept = sub.kind === 'detach' ? before.xyzMaterials.slice(sub.n || 1) : before.xyzMaterials || [];
      const ids = new Set([before, ...kept].map(copyKey));
      for (const b of BOARDS) {
        const list = (out[b] || {}).graveyard || [];
        const was = new Set(((previous[b] || {}).graveyard || []).map(copyKey));
        if (list.some((c) => c && ids.has(copyKey(c)) && !was.has(copyKey(c)))) out = { ...out, [b]: { ...out[b], graveyard: list.filter((c) => !(c && ids.has(copyKey(c)) && !was.has(copyKey(c)))) } };
      }
      // The app sends a destroyed Xyz Monster to the graveyard with its materials still on it, so
      // the detached ones went when it was taken out again: to their owners' graveyards.
      for (const mat of sub.kind === 'detach' ? before.xyzMaterials.slice(0, sub.n || 1) : []) {
        if (BOARDS.some((b) => ((out[b] || {}).graveyard || []).some((c) => c && sameCopy(c, mat)))) continue;
        const owner = mat.user && mat.user === out.host ? 'hostBoard' : mat.user && mat.user === out.opponent ? 'guestBoard' : board;
        out = { ...out, [owner]: { ...out[owner], graveyard: [...((out[owner] || {}).graveyard || []), { ...mat, exists: false, set: false, defensePosition: false }] } };
      }
      const m1 = [...out[board].m1];
      m1[index] = sub.kind === 'guard' ? { ...before } : sub.kind === 'detach' ? { ...before, xyzMaterials: kept, savedTurn: previous.duel.turn } : { ...before, counters: Number(before.counters) - 1 };
      out = { ...out, [board]: { ...out[board], m1 } };
      // Defender, the Magical Knight: the counter comes off its controller's field.
      if (sub.kind === 'guard') { out = { ...out, [sub.board]: payGuard(out[sub.board], sub, previous.duel.turn) }; lines.push(`${sub.name} removed a Spell Counter instead of ${before.name} being destroyed.`); continue; }
      lines.push(sub.kind === 'detach' ? `${before.name} detached ${before.xyzMaterials.slice(0, sub.n || 1).map((m) => m.name).join(' and ')} instead of being destroyed.` : `${before.name} removed a counter instead of being destroyed.`);
      continue;
    }
    // Which one goes is its controller's choice (saving.js): the monster back, waiting for it.
    if (sub.choose) {
      out = { ...out, [graveBoard]: { ...out[graveBoard], graveyard: out[graveBoard].graveyard.filter((c) => !(c && sameCopy(c, before))) } };
      const m1 = [...out[board].m1];
      m1[index] = { ...before, saving: { at: Date.now(), turn: previous.duel.turn } };
      out = { ...out, [board]: { ...out[board], m1 } };
      lines.push(`${before.name} would be destroyed: its controller chooses what goes instead.`);
      continue;
    }
    // The substitute (an equip, or another monster you control): still in its zone in this room?
    const subRow = sub.kind === 'destroyOther' ? 'm1' : 'st';
    const subNow = cardIn(((out[sub.board] || {})[subRow] || [])[sub.index]);
    const subGrave = BOARDS.find((b) => ((out[b] || {}).graveyard || []).some((c) => c && sameCopy(c, sub.card)));
    if (!(exists(subNow) && sameCopy(subNow, sub.card)) && !subGrave) continue;
    // The monster back in its zone.
    const grave = out[graveBoard].graveyard.filter((c) => !(c && sameCopy(c, before)));
    out = { ...out, [graveBoard]: { ...out[graveBoard], graveyard: grave } };
    const m1 = [...out[board].m1];
    m1[index] = { ...before };
    out = { ...out, [board]: { ...out[board], m1 } };
    // The substitute to its owner's graveyard (unless it's there already).
    if (exists(subNow) && sameCopy(subNow, sub.card)) {
      const st = [...out[sub.board][subRow]];
      st[sub.index] = emptySlot();
      const owner = sub.card.user && sub.card.user === out.host ? 'hostBoard' : sub.card.user && sub.card.user === out.opponent ? 'guestBoard' : sub.board;
      const { equippedTo, equipMonster, unionEquip, ...rest } = subNow;
      const { xyzMaterials = [], ...plain } = rest;
      out = { ...out, [sub.board]: { ...out[sub.board], [subRow]: st } };
      out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), { ...plain, exists: false, set: false, defensePosition: false }, ...xyzMaterials] } };
    }
    lines.push(`${sub.card.name} was destroyed instead of ${before.name}.`);
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

