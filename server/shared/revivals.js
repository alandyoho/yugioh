// Cards that come back in a later Standby Phase.
//
// Stamps (applyGraveStamps): a card that goes from the field to a graveyard gets
//   card.wentToGrave = { turn, battle, turnPlayer, by }
// (battle: it was the attacker or the target of the attack that just resolved; by: the player whose
// change sent it, when the server knows). It stays on the
// card while it's in the graveyard.
//
// The Standby rule (applyStandbyRule), once the turn player is past their Draw Phase:
//   - "during your next Standby Phase after this card was destroyed (by a card effect) and sent
//     to the GY: Special Summon this card from the GY" (Vampire Lord, Sacred Phoenix of Nephthys,
//     Fire King High Avatar Garunix): in its owner's next turn (Garunix: the next turn), from its
//     owner's graveyard to their field, face-up in Attack Position. Sacred Phoenix then destroys
//     all Spells and Traps on the field; Garunix all other monsters. "By a card effect" is any way
//     but battle; Vampire Lord's "by an opponent's card effect": the opponent's change sent it.
//   - Gold Sarcophagus's card (card.returnsToHand = { turn }, set when it's banished): from the
//     banished cards to its owner's hand in that turn.
//   - card.comesBack = { when: 'standby' | 'end', afterTurn, owner, position } (Revival Jam in the
//     graveyard; Drill Warrior and Shooting Star Dragon banished by their own effect): to its
//     owner's field in their next Standby Phase after that turn, or in the next End Phase (that
//     turn's own End Phase counts). applyComeBackRule.

import { sameCopy, copyKey, hasIt } from './copies.js';
import { vacant } from './blocked-zones.js';
const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const SLOTS = [1, 2, 3, 4, 5];
const userOf = (room, board) => (board === 'hostBoard' ? room.host : room.opponent);
const ownerBoardOf = (room, card, fallback) => (card && card.user && card.user === room.host ? 'hostBoard' : card && card.user && card.user === room.opponent ? 'guestBoard' : fallback);
const off = (c) => { const { equippedTo, xyzMaterials, controlTaken, ...rest } = c; return { ...rest, exists: false, set: false, defensePosition: false }; };

const REVIVALS = [
  { test: /during your next Standby Phase after this card in your possession was destroyed and sent to your (?:GY|Graveyard) by an opponent's card effect: Special Summon this card from the (?:GY|Graveyard)/i, next: 'yours', cause: 'opponentEffect' },
  { test: /during your next Standby Phase after this card was destroyed by a card effect and sent to the (?:GY|Graveyard): Special Summon this card from the (?:GY|Graveyard)\. If you do: Destroy all Spells and Traps on the field/i, next: 'yours', cause: 'effect', then: 'spellsTraps' },
  { test: /During the next Standby Phase after this card was destroyed by a card effect and sent to the (?:GY|Graveyard): Special Summon this card from the (?:GY|Graveyard)\. When you do: Destroy all other monsters on the field/i, next: 'any', cause: 'effect', then: 'otherMonsters' },
  // Ido the Supreme Magical Force: only its controller's.
  { test: /If this card is destroyed by a card effect and sent to the (?:GY|Graveyard), Special Summon it from your (?:GY|Graveyard) during the next turn's Standby Phase and destroy all other monsters you control/i, next: 'any', cause: 'effect', then: 'otherMonsters', own: true },
];
export const revivalOf = (card) => REVIVALS.find((r) => r.test.test(String((card && card.desc) || '').replace(/\s+/g, ' '))) || null;

// ---- stamps ----
export function applyGraveStamps(previous, writer, next) {
  if (!previous || !previous.duel || !next || !next.duel || !previous.hostBoard || !next.hostBoard) return next;
  const onField = new Map();
  for (const b of BOARDS) for (const row of ['m1', 'st']) for (const slot of (previous[b] && previous[b][row]) || []) { const c = cardIn(slot); if (exists(c)) onField.set(copyKey(c), c); }
  if (!onField.size) return next;
  const was = previous.duel.pendingAttack;
  const cleared = was && !(next.duel.pendingAttack && next.duel.pendingAttack.at === was.at);
  let out = next;
  for (const b of BOARDS) {
    const before = new Set(((previous[b] && previous[b].graveyard) || []).map(copyKey));
    const grave = (out[b] && out[b].graveyard) || [];
    if (!grave.some((c) => c && !before.has(copyKey(c)) && onField.has(copyKey(c)))) continue;
    out = { ...out, [b]: { ...out[b], graveyard: grave.map((c) => {
      if (!c || before.has(copyKey(c)) || !onField.has(copyKey(c))) return c;
      const battle = !!(cleared && hasIt([was.attackerUid || was.attackerId, was.targetUid || was.targetId], c));
      const { revivalDone, ...rest } = c;
      return { ...rest, wentToGrave: { turn: next.duel.turn, battle, turnPlayer: next.duel.turnPlayer, ...(writer ? { by: writer } : {}) } };
    }) } };
  }
  return out;
}

// How a card got to a graveyard or was banished this turn, for "During the End Phase, if this card
// was ... this turn" (triggers.js, effect.left): card.left = { turn, to, from: 'field' | 'hand',
// faceUp, side, battle, by, tributeFor }.
//   side        the board it left the field from (or the hand of); by: whose change it was
//   tributeFor  { name } the monster it was Tributed for, in the same change as its Tribute Summon
export function applyLeftStamps(previous, writer, next) {
  if (!previous || !previous.duel || !next || !next.duel || !previous.hostBoard || !next.hostBoard) return next;
  const was = new Map();
  for (const b of BOARDS) {
    for (const c of (previous[b] && previous[b].hand) || []) if (c) was.set(copyKey(c), { from: 'hand', side: b, faceUp: false });
    for (const row of ['m1', 'st']) for (const slot of (previous[b] && previous[b][row]) || []) { const c = cardIn(slot); if (exists(c)) was.set(copyKey(c), { from: 'field', side: b, faceUp: !c.set, monster: row === 'm1', defense: row === 'm1' && !!c.defensePosition, ...(c.name === 'Guardian Tryce' && (c.tributes || []).length ? { used: c.tributes.map((t) => t && t.name).filter(Boolean) } : {}), ...(c.name === 'Vylon Vanguard' ? { equips: BOARDS.flatMap((h) => (previous[h] && previous[h].st) || []).map(cardIn).filter((e) => exists(e) && e.equippedTo && sameCopy(e.equippedTo, c)).length } : {}), ...(Number(c.counters) ? { counters: Number(c.counters) } : {}), materials: (c.xyzMaterials || []).map((m) => m && m.name).filter(Boolean) }); }
  }
  if (!was.size) return next;
  const attack = previous.duel.pendingAttack;
  const cleared = attack && !(next.duel.pendingAttack && next.duel.pendingAttack.at === attack.at);
  // A monster Tribute Summoned in this change: it came from that player's hand, face-up.
  const tributeSummon = {};
  for (const b of BOARDS) for (const slot of (next[b] && next[b].m1) || []) {
    const c = cardIn(slot);
    const w = exists(c) && was.get(copyKey(c));
    if (w && w.from === 'hand' && w.side === b && !c.set && !c.specialSummoned && Number(c.level) >= 5) tributeSummon[b] = c.name;
  }
  // Evilswarm Obliviwisp: what it destroys by battle has no effects in the graveyard either (card.muted).
  const fighters = cleared ? BOARDS.flatMap((b) => ((previous[b] && previous[b].m1) || []).map(cardIn)).filter((c) => exists(c) && hasIt([attack.attackerUid || attack.attackerId, attack.targetUid || attack.targetId], c)) : [];
  const wisp = fighters.find((c) => c.name === 'Evilswarm Obliviwisp' && !c.negated);
  let out = next;
  for (const b of BOARDS) for (const pile of ['graveyard', 'banishedZone']) {
    const before = new Set(((previous[b] && previous[b][pile]) || []).map(copyKey));
    const list = (out[b] && out[b][pile]) || [];
    const isNew = (c) => c && !before.has(copyKey(c)) && was.has(copyKey(c));
    if (!list.some(isNew)) continue;
    out = { ...out, [b]: { ...out[b], [pile]: list.map((c) => {
      if (!isNew(c)) return c;
      const w = was.get(copyKey(c));
      const battle = !!(cleared && hasIt([attack.attackerUid || attack.attackerId, attack.targetUid || attack.targetId], c));
      const forName = w.monster && !battle && tributeSummon[w.side];
      const { muted: _m, tributedTurn: _t, ...rest } = c;
      return { ...rest, ...(battle && wisp && pile === 'graveyard' && !sameCopy(c, wisp) ? { muted: true } : {}), ...(forName && pile === 'graveyard' ? { tributedTurn: next.duel.turn } : {}), left: { turn: next.duel.turn, to: pile === 'graveyard' ? 'graveyard' : 'banished', from: w.from, side: w.side, faceUp: w.faceUp, battle, ...(w.from === 'field' && !w.monster ? { st: true } : {}), ...(w.defense ? { defense: true } : {}), ...(w.counters ? { counters: w.counters } : {}), ...(w.equips ? { equips: w.equips } : {}), ...(w.used ? { used: w.used } : {}), ...(writer ? { by: writer } : {}), ...(forName ? { tributeFor: { name: forName } } : {}), ...(w.materials && w.materials.length ? { materials: w.materials } : {}) } };
    }) } };
  }
  return out;
}
// Does card.left fit what an effect asks (effect.left)? { from: [...], to, battle, faceUp, ownField,
// byOpponent, tributeFor: name part or true, destroyed, material: an Xyz Material it had }
export function leftFits(card, need, { turn, me, board }) {
  const w = card && card.left;
  if (!w || w.turn !== turn) return false;
  // from: 'monsters' | 'spelltraps', that row of the field (w.st: it left the Spell & Trap Zone), or a list of 'field' and 'hand'.
  if (typeof need.from === 'string' && ['monsters', 'spelltraps'].includes(need.from) ? w.from !== 'field' || !!w.st !== (need.from === 'spelltraps') : need.from && !need.from.includes(w.from)) return false;
  if (need.set && w.faceUp) return false;
  if (need.to && w.to !== need.to) return false;
  if (need.battle != null && w.battle !== need.battle) return false;
  if (need.faceUp && !w.faceUp) return false;
  if (need.ownField && w.side !== board) return false;
  // "destroyed by your opponent's card": by battle with their monster, or by their change.
  if (need.byOpponent && !w.battle && !(w.by && w.by !== me)) return false;
  if (need.destroyed && !w.battle && !(card.destroyedTurn === true || card.destroyedTurn === turn)) return false;
  if (need.material && !(w.materials || []).includes(need.material)) return false;
  if (need.hadMaterial && !(w.materials || []).length) return false;
  if (need.tributeFor && !(w.tributeFor && (need.tributeFor === true || String(w.tributeFor.name).includes(need.tributeFor)))) return false;
  return true;
}

// ---- the Standby rule ----
export function applyStandbyRule(previous, next) {
  const duel = next && next.duel;
  if (!duel || !duel.turn || !duel.turnPlayer || duel.result || duel.phase === 'draw' || !next.hostBoard || !next.guestBoard) return next;
  const turnBoard = duel.turnPlayer === next.host ? 'hostBoard' : duel.turnPlayer === next.opponent ? 'guestBoard' : null;
  if (!turnBoard) return next;
  let out = next;
  const lines = [];

  // Gold Sarcophagus: back to the hand.
  for (const b of BOARDS) {
    const banished = (out[b] && out[b].banishedZone) || [];
    const due = banished.filter((c) => c && c.returnsToHand && c.returnsToHand.turn <= duel.turn && b === turnBoard);
    if (!due.length) continue;
    const ids = new Set(due.map(copyKey));
    out = { ...out, [b]: { ...out[b], banishedZone: banished.filter((c) => !(c && ids.has(copyKey(c)))), hand: [...(out[b].hand || []), ...due.map(({ returnsToHand, ...c }) => c)] } };
    lines.push(`${due.map((c) => c.name).join(', ')} came to ${userOf(out, b)}'s hand (Gold Sarcophagus).`);
  }

  // Revivals.
  for (const b of BOARDS) {
    for (const c of [...((out[b] && out[b].graveyard) || [])]) {
      const r = c && c.wentToGrave && revivalOf(c);
      if (!r || c.revivalDone) continue;
      const w = c.wentToGrave;
      const owner = ownerBoardOf(out, c, b);
      const ownerName = userOf(out, owner);
      if (w.turn >= duel.turn) continue;
      if (r.next === 'yours' && (owner !== turnBoard || duel.turn > w.turn + 2)) continue;
      if (r.next === 'any' && duel.turn !== w.turn + 1) continue;
      // "By an opponent's card effect": the opponent made the change (w.by), or, when that isn't known, it was their turn.
      const byOpponent = w.by ? w.by !== ownerName : w.turnPlayer !== ownerName;
      const qualifies = !w.battle && (r.cause === 'effect' || (r.cause === 'opponentEffect' && byOpponent));
      if (!qualifies) continue;
      const grave = out[b].graveyard.filter((x) => !(x && sameCopy(x, c)));
      const zone = SLOTS.find((i) => vacant(((out[owner] || {}).m1 || [])[i]));
      if (!zone) {
        out = { ...out, [b]: { ...out[b], graveyard: [...grave, { ...c, revivalDone: true }] } };
        lines.push(`${c.name} couldn't come back: ${ownerName}'s Monster Zones are full.`);
        continue;
      }
      const { wentToGrave, revivalDone, ...card } = c;
      out = { ...out, [b]: { ...out[b], graveyard: grave } };
      const m1 = [...out[owner].m1];
      m1[zone] = { ...card, exists: true, set: false, defensePosition: false, specialSummoned: true, summonedTurn: duel.turn, user: c.user || ownerName };
      out = { ...out, [owner]: { ...out[owner], m1 } };
      lines.push(`${c.name} was Special Summoned from the graveyard (Standby Phase).`);
      if (r.then === 'spellsTraps' || r.then === 'otherMonsters') {
        const row = r.then === 'spellsTraps' ? 'st' : 'm1';
        const gone = [];
        for (const fb of r.own ? [owner] : BOARDS) {
          const list = [...((out[fb] && out[fb][row]) || [])];
          list.forEach((slot, i) => {
            const x = cardIn(slot);
            if (!exists(x) || (row === 'm1' && sameCopy(x, c))) return;
            list[i] = emptySlot();
            gone.push(x);
            const to = ownerBoardOf(out, x, fb);
            const mats = (x.xyzMaterials || []).map(off);
            out = { ...out, [to]: { ...out[to], graveyard: [...(out[to].graveyard || []), ...mats, off(x)] } };
          });
          out = { ...out, [fb]: { ...out[fb], [row]: list } };
        }
        if (gone.length) lines.push(`${c.name} destroyed ${gone.map((x) => (x.set ? 'a face-down card' : x.name)).join(', ')}.`);
      }
    }
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}

// The text of a card's revival, as printed (the coverage report uses it).
export const revivalText = (card) => { const r = revivalOf(card); return r ? (String(card.desc || '').replace(/\s+/g, ' ').match(r.test) || [])[0] || null : null; };

// ---- comesBack (Revival Jam, Drill Warrior, Shooting Star Dragon) ----
export function applyComeBackRule(previous, next) {
  const duel = next && next.duel;
  if (!duel || !duel.turn || duel.result || !next.hostBoard || !next.guestBoard) return next;
  let out = next;
  const lines = [];
  for (const b of BOARDS) {
    for (const pile of ['graveyard', 'banishedZone']) {
      const list = (out[b] && out[b][pile]) || [];
      if (!list.some((c) => c && c.comesBack)) continue;
      for (const c of [...list]) {
        const cb = c && c.comesBack;
        if (!cb) continue;
        const due = cb.when === 'end' ? duel.phase === 'end' && duel.turn >= (cb.afterTurn || 0)
          : duel.phase !== 'draw' && duel.turn > (cb.afterTurn || 0) && (!cb.owner || duel.turnPlayer === cb.owner);
        if (!due) continue;
        const home = ownerBoardOf(out, c, b);
        const row = [...(out[home].m1 || [])];
        const zone = SLOTS.find((i) => vacant(row[i]));
        const { comesBack, ...card } = c;
        const left = { ...out[b], [pile]: (out[b][pile] || []).filter((x) => !(x && sameCopy(x, c))) };
        out = { ...out, [b]: left };
        if (!zone) { out = { ...out, [b]: { ...out[b], [pile]: [...out[b][pile], card] } }; lines.push(`${c.name} couldn't come back: no free Monster Zone.`); continue; }
        row[zone] = { ...card, exists: true, set: false, defensePosition: cb.position === 'defense', specialSummoned: true, summonedTurn: duel.turn, cameBack: duel.turn };
        out = { ...out, [home]: { ...out[home], m1: row } };
        lines.push(`${c.name} came back to the field${cb.position === 'defense' ? ' in Defense Position' : ''}.`);
      }
    }
  }
  if (!lines.length) return out;
  const at = Date.now();
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at, text }))].slice(-200) } };
}
