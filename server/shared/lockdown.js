// Cards that keep negating while they're face-up: Skill Drain (monsters), Jinzo and Royal Decree
// (Traps), Imperial Order and Spell Canceller (Spells). The server marks the cards they negate
// (card.negated = the source's name; server/src/rules.js applyNegationRule) and clears it once
// the source is gone. Jinzo and Spell Canceller also stop the cards being activated; with Royal
// Decree or Imperial Order a card could be activated but would do nothing, so the app doesn't
// let it be either (lockedOut).

import { madeWithDjinn, CURSENCHANTER } from './ritual-grants.js';
import { sameCopy, copyKey, isIt, hasIt } from './copies.js';
import { clearWorldOn } from './clear-world.js';
const SLOTS = [1, 2, 3, 4, 5];
const ST = [1, 2, 3, 4, 5, 6];
const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);

//   zone: where the source must be face-up; negates: 'monsters' | 'traps' | 'spells'
//   blocks: activation is forbidden (not only negated). None negates itself (Royal Decree's
//   "all other Trap effects").
export const LOCKS = {
  'Skill Drain': { zone: 'st', negates: 'monsters' },
  // Only with 2 Spellstone Counters on it.
  'Powersink Stone': { zone: 'st', negates: 'monsters', counters: 2 },
  // Only while the monster it chose is on the field.
  'Moon Dance Ritual': { zone: 'st', negates: 'monsters', dances: true },
  Jinzo: { zone: 'm1', negates: 'traps', blocks: true },
  'Silent Swordsman LV7': { zone: 'm1', negates: 'spells' },
  'Royal Decree': { zone: 'st', negates: 'traps' },
  'Talisman of Trap Sealing': { zone: 'st', negates: 'traps', blocks: true },
  'Talisman of Spell Sealing': { zone: 'st', negates: 'spells', blocks: true },
  "The Emperor's Holiday": { zone: 'st', negates: 'spells', subs: ['Equip'] },
  'Imperial Order': { zone: 'st', negates: 'spells' },
  // "Negate the effects of all face-up monsters on the field, ... except Tribute Summoned monsters'."
  'The Monarchs Erupt': { zone: 'st', negates: 'monsters', exceptTribute: true },
  'Spell Canceller': { zone: 'm1', negates: 'spells', blocks: true },
  // "Negate the effects of all Continuous Spell Cards and Continuous Trap Cards."
  'Silent Insect': { zone: 'm1', negates: ['spells', 'traps'], subs: ['Continuous'] },
  // What it negates depends on what was Tributed for it (negatesFor).
  'Sky Scourge Invicil': { zone: 'm1', negates: ['spells', 'traps'], tributed: { spells: { attribute: 'LIGHT', race: 'Fairy' }, traps: { attribute: 'DARK', race: 'Fiend' } } },
  // "Negate the effects of face-up monsters while your opponent controls them."
  // While the opponent controls exactly 3 monsters.
  'Cyber Blader': { zone: 'm1', negates: ['monsters', 'spells', 'traps'], side: 'opponent', foeMonsters: 3 },
  'Gate Blocker': { zone: 'm1', negates: 'spells', subs: ['Field'], side: 'opponent' },
  'Destiny HERO - Plasma': { zone: 'm1', negates: 'monsters', side: 'opponent' },
  // Only the monsters the card names (when).
  'Alien Mars': { zone: 'm1', negates: 'monsters', when: (c) => !!c.aCounter && Number(c.counters) > 0 && c.name !== 'Alien Mars' },
  'Corridor of Agony': { zone: 'st', negates: 'monsters', when: (c) => c.summonedFrom === 'deck' },
  'Brain Golem': { zone: 'm1', negates: 'monsters', when: (c) => c.attribute === 'LIGHT' },
  'The Resolute Meklord Army': { zone: 'st', negates: 'monsters', side: 'mine', when: (c) => !c.defensePosition && String(c.name).includes('Meklord Army') },
};
// The kinds a lock reaches; for Sky Scourge Invicil, by its Tributes (card.tributes).
const negatesFor = (lock, c) => (lock.tributed ? [].concat(lock.negates).filter((k) => (c.tributes || []).some((t) => t && t.attribute === lock.tributed[k].attribute && t.race === lock.tributed[k].race)) : lock.negates);
const reaches = (lock, kind) => [].concat(lock.negates).includes(kind);
const kindOf = (card, row) => (row === 'm1' ? 'monsters' : /Trap/.test(card.type || '') ? 'traps' : /Spell/.test(card.type || '') ? 'spells' : null);

// The face-up sources in play, not negated themselves: [{ name, id, ...LOCKS[name] }]. Two
// that negate each other (Jinzo and Skill Drain): the one already negating the other keeps
// winning, so the result doesn't flip back and forth between updates.
export function activeLocks(room) {
  const found = [];
  for (const board of BOARDS) {
    const b = room && room[board];
    if (!b) continue;
    for (const [row, slots] of [['m1', SLOTS], ['st', ST]]) {
      for (const i of slots) {
        const c = cardIn((b[row] || [])[i]);
        if (row === 'm1' && madeWithDjinn(c, CURSENCHANTER)) found.push({ card: c, row, board, always: true, lock: { name: CURSENCHANTER, id: null, board, zone: 'm1', negates: 'monsters', synchro: true } });
        const lock = c && LOCKS[c.name];
        if (!exists(c) || c.set || !lock || lock.zone !== row) continue;
        if (lock.foeMonsters && ((room[board === 'hostBoard' ? 'guestBoard' : 'hostBoard'] || {}).m1 || []).filter((z) => exists(cardIn(z))).length !== lock.foeMonsters) continue;
        if (lock.counters && (Number(c.counters) || 0) < lock.counters) continue;
        if (lock.dances && !(c.danceWith && BOARDS.some((q) => ((room[q] || {}).m1 || []).map(cardIn).some((m) => exists(m) && isIt(m, c.danceWith))))) continue;
        // Amplifier, on Jinzo: only the other player's Traps.
        const amplified = c.name === 'Jinzo' && BOARDS.some((q) => ((room[q] || {}).st || []).map(cardIn).some((e) => exists(e) && !e.set && e.name === 'Amplifier' && e.equippedTo && sameCopy(e.equippedTo, c)));
        // Negated another way (Effect Veiler, or "its effects are negated"): out.
        if (c.negated && !(typeof c.negated === 'string' && LOCKS[c.negated])) continue;
        found.push({ card: c, row, board, lock: { name: c.name, id: c.id, board, ...lock, negates: negatesFor(lock, c), ...(amplified ? { side: 'opponent', amplified: true } : {}) } });
      }
    }
  }
  // Trap Stun: "Negate all other Trap effects on the field this turn" (duel.locks).
  const stun = ((room && room.duel && room.duel.locks) || []).find((l) => l && l.kind === 'trapStun' && l.turn === room.duel.turn);
  // (Triangle Ecstasy Spark: only the locked player's, stun.oneSide.)
  const from = stun && stun.oneSide ? (stun.by === room.host ? 'guestBoard' : 'hostBoard') : null;
  if (stun) found.push({ card: { name: stun.source || 'Trap Stun' }, row: null, board: from, lock: { name: stun.source || 'Trap Stun', id: null, board: from, zone: 'st', negates: 'traps', ...(from ? { side: 'opponent' } : {}) } });
  if (((room && room.duel && room.duel.locks) || []).some((l) => l && l.kind === 'grisaille' && l.turn === room.duel.turn)) found.push({ card: { name: 'Grisaille Prison' }, row: null, board: null, always: true, lock: { name: 'Grisaille Prison', id: null, board: null, zone: 'st', negates: 'monsters', when: (c) => /synchro|xyz/i.test(`${c.frameType || ''} ${c.type || ''}`) } });
  // Mystic Probe, Metal Detector, World Suppression: such cards for the rest of this turn (subs: the
  // kinds of Spell or Trap, card.race).
  for (const l of ((room && room.duel && room.duel.locks) || [])) {
    if (l && l.kind === 'stun' && l.turn === room.duel.turn) found.push({ card: { name: l.source }, row: null, board: null, lock: { name: l.source, id: null, board: null, zone: 'st', negates: l.negates, subs: l.subs } });
  }
  found.sort((a, b) => (a.card.negated ? 1 : 0) - (b.card.negated ? 1 : 0));
  const active = [];
  for (const f of found) if (f.always || !lockOn(active, f.card, f.row, f.board)) active.push(f.lock);
  return active;
}

// The lock that negates this face-up card where it is (row 'm1' or 'st'; board: whose field), or
// null. A lock with side 'opponent' (Destiny HERO - Plasma) reaches only the other field.
export function lockOn(locks, card, row, board) {
  const kind = kindOf(card, row);
  if (!kind) return null;
  const l = locks.find((x) => reaches(x, kind) && !sameCopy(x, card) && !(x.subs && !x.subs.includes(card.race)) && !(x.exceptTribute && card.tributeSummoned) && !(x.synchro && !/Synchro/i.test(card.type || '')) && !(x.side === 'opponent' && (!board || x.board === board)) && !(x.side === 'mine' && x.board !== board) && !(x.when && !x.when(card)));
  return l ? l.name : null;
}

// The turn lock about this very copy: duel.locks { kind: 'thatCard', uids, onField }.
export const stoppedThisTurn = (room, card) => { const d = room && room.duel; return (d && (d.locks || []).find((l) => l && l.turn === d.turn && l.kind === 'thatCard' && hasIt(l.uids, card))) || null; };

// Why this Spell or Trap can't be activated now (room: the whole room), or null.
// Clear World: a player with a WIND monster pays 500 LP for each Spell Card (not with Spell Economics).
export function spellToll(room, board) {
  const own = room[board], foe = room[board === 'hostBoard' ? 'guestBoard' : 'hostBoard'];
  return !!clearWorldOn(own, foe, 'WIND') && !((own && own.st) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === 'Spell Economics');
}
export function lockedOut(room, card) {
  if (!card || /Monster/.test(card.type || '')) return null;
  // Xing Zhen Hu: the 2 Set cards it chose.
  if (card.xingBy && card.set && BOARDS.some((b) => ((room && room[b] && room[b].st) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === 'Xing Zhen Hu'))) return "Xing Zhen Hu: this Set card can't be activated.";
  // Number 87: Queen of the Night: only while that same Queen is still face-up.
  if (card.queenBy && card.set && BOARDS.some((b) => ((room && room[b] && room[b].m1) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && copyKey(c) === card.queenBy))) return "Number 87: Queen of the Night stops this Set card being activated.";
  // Sergeant Electro, Cursed Fig: this Set card, while the card that chose it is face-up (or, for
  // Cursed Fig, in the Graveyard): card.stoppedBy, card.stoppedByGrave.
  if (card.set && card.stoppedBy != null) {
    const by = BOARDS.flatMap((b) => ['m1', 'st'].flatMap((r) => ((room && room[b] && room[b][r]) || []).map(cardIn))).find((c) => exists(c) && !c.set && !c.negated && isIt(c, card.stoppedBy));
    if (by) return `${by.name} stops this Set card being activated.`;
  }
  if (card.set && card.stoppedByGrave != null) {
    const by = BOARDS.flatMap((b) => ((room && room[b]) || {}).graveyard || []).find((c) => isIt(c, card.stoppedByGrave));
    if (by) return `${by.name} stops this Set card being activated.`;
  }
  // Ancient Gear Drill, Fairy of the Spring: "that card cannot be activated this turn" (a turn lock).
  const that = stoppedThisTurn(room, card);
  if (that) return `${card.name} can't be activated this turn (${that.source}).`;
  const kind = /Trap/.test(card.type || '') ? 'traps' : 'spells';
  // Clear World, WIND: a Spell needs 500 LP.
  const home = room && card.user && (card.user === room.host ? 'hostBoard' : card.user === room.opponent ? 'guestBoard' : null);
  if (kind === 'spells' && home && spellToll(room, home) && (Number((room[home] || {}).lifePoints) || 0) <= 500) return "Clear World: you can't pay the 500 LP a Spell Card costs you.";
  const l = activeLocks(room).find((x) => reaches(x, kind) && (x.side !== 'opponent' || (x.amplified && card.user && card.user !== (x.board === 'hostBoard' ? room.host : room.opponent))) && !sameCopy(x, card) && !(x.subs && !x.subs.includes(card.race)));
  if (!l) return null;
  const what = kind === 'traps' ? 'Trap Cards' : 'Spell Cards';
  return l.blocks ? `${what} can't be activated while ${l.name} is on the field.` : `${l.name} negates ${what}, so it would do nothing.`;
}

// Sets card.negated for every face-up card a lock reaches, and clears the ones whose lock is
// gone (and "until the end of this turn" negations from an earlier turn).
// Rainbow Veil, ZW - Unicorn Spear, Gravity Blaster (on the equipped monster) and Koa'ki Meiru Powerhand:
// a monster that battles theirs has its effects negated for that Battle Phase (card.quietBattle: { turn, by }).
const QUIET_EQUIPS = ['Rainbow Veil', 'ZW - Unicorn Spear', 'Gravity Blaster', 'Double Tool C&D'];
// Equip Cards that negate the effects of the monster they're on.
const MUTE_EQUIPS = ['Axe of Fools', 'Wattjustment'];
const mutedBy = (room, card) => { const e = BOARDS.flatMap((b) => ((room[b] || {}).st || []).map(cardIn)).find((c) => exists(c) && !c.set && !c.negated && MUTE_EQUIPS.includes(c.name) && c.equippedTo && sameCopy(c.equippedTo, card)); return e ? e.name : null; };
export const quietedBy = (card, duel) => (card && card.quietBattle && duel && duel.phase === 'battle' && card.quietBattle.turn === duel.turn ? card.quietBattle.by : null);
// "If this card attacks, it is unaffected by other card effects until the end of the Damage Step."
const ATTACK_PROOF = ['Star Eater', 'Dododo Bot'];
export function markAttackProof(room) {
  const pa = room.duel && room.duel.phase === 'battle' ? room.duel.pendingAttack : null;
  let out = room;
  for (const board of BOARDS) for (const i of SLOTS) {
    const c = cardIn(((out[board] || {}).m1 || [])[i]);
    if (!exists(c) || !(c.attackProof || ATTACK_PROOF.includes(c.name))) continue;
    const now = !!(pa && !c.set && !c.negated && ATTACK_PROOF.includes(c.name) && isIt(c, pa.attackerUid || pa.attackerId) && pa.attackerIndex === i);
    if (now === !!c.attackProof) continue;
    const { attackProof, ...rest } = c;
    const m1 = [...out[board].m1];
    m1[i] = now ? { ...rest, attackProof: true } : rest;
    out = { ...out, [board]: { ...out[board], m1 } };
  }
  return out;
}
export function markQuieted(room) {
  const pa = room.duel.pendingAttack;
  if (!pa || room.duel.phase !== 'battle' || pa.targetId == null) return room;
  const at = (mark) => { for (const board of BOARDS) for (const i of SLOTS) { const c = cardIn(((room[board] || {}).m1 || [])[i]); if (exists(c) && isIt(c, mark)) return { board, i, c }; } return null; };
  const pair = [at(pa.attackerUid || pa.attackerId), at(pa.targetUid || pa.targetId)];
  if (!pair[0] || !pair[1] || pair[0].board === pair[1].board) return room;
  const equips = BOARDS.flatMap((b) => ((room[b] || {}).st || []).map(cardIn)).filter((c) => exists(c) && !c.set && !c.negated && c.equippedTo && QUIET_EQUIPS.includes(c.name));
  let out = room;
  for (const [x, y] of [pair, [pair[1], pair[0]]]) {
    if (y.c.set || quietedBy(y.c, room.duel)) continue;
    // Double Tool C&D: only what it attacks, in its player's own turn.
    const equip = !x.c.set && equips.find((e) => sameCopy(e.equippedTo, x.c) && (e.name !== 'Double Tool C&D' || x === pair[0]));
    const own = !x.c.set && !x.c.negated && x.c.name === "Koa'ki Meiru Powerhand" && ['LIGHT', 'DARK'].includes(y.c.attribute);
    // Advanced Dark: the target of an "Ultimate Crystal" monster's attack.
    const dark = !equip && !own && x === pair[0] && !x.c.set && /Ultimate Crystal/.test(x.c.name || '') && BOARDS.flatMap((b) => ((room[b] || {}).st || []).map(cardIn)).some((c) => exists(c) && !c.set && !c.negated && c.name === 'Advanced Dark');
    // Rank-Down-Magic Numeron Fall: what the monster it Summoned battles.
    const fallen = !x.c.set && !x.c.negated && x.c.fallen;
    if (!equip && !own && !dark && !fallen) continue;
    const m1 = [...out[y.board].m1];
    m1[y.i] = { ...cardIn(m1[y.i]), quietBattle: { turn: room.duel.turn, by: equip ? equip.name : dark ? 'Advanced Dark' : x.c.name } };
    out = { ...out, [y.board]: { ...out[y.board], m1 } };
  }
  return out;
}
export function applyLocks(room) {
  if (!room || !room.duel) return room;
  const next = markAttackProof(markQuieted(room));
  const turn = next.duel.turn;
  const locks = activeLocks(next);
  let out = next;
  for (const board of BOARDS) {
    for (const row of ['m1', 'st']) {
      const list = out[board] && out[board][row];
      if (!Array.isArray(list)) continue;
      let changed = false;
      const updated = list.map((slot) => {
        const c = cardIn(slot);
        if (!exists(c)) return slot;
        let negated = c.negated;
        const quiet = quietedBy(c, next.duel);
        if (typeof negated === 'number' && negated < turn) negated = undefined;
        if (typeof negated === 'string' && negated !== quiet && !locks.some((l) => l.name === negated)) negated = undefined;
        if (!c.set) {
          const by = lockOn(locks, c, row, board) || quiet || (row === 'm1' ? mutedBy(next, c) : null);
          if (by && (!negated || typeof negated === 'string')) negated = by;
          else if (!by && typeof negated === 'string') negated = undefined;
        }
        // Forbidden Lance's "unaffected ... this turn" (card.unaffectedTurn) ends with the turn too.
        const dropShield = !!(c.unaffectedTurn && typeof c.unaffectedTurn.turn === 'number' && c.unaffectedTurn.turn < turn);
        // Dark Fusion's "cannot target it ... this turn" too.
        const dropTarget = typeof c.untargetableTurn === 'number' && c.untargetableTurn < turn;
        const dropScout = c.scoutedTurn != null && c.scoutedTurn < turn;
        // Cherry Inmato: "cannot be used as Synchro Material Monsters this turn".
        const dropUse = c.noUseTurn != null && c.noUseTurn < turn;
        const dropSynchro = c.noSynchroTurn != null && c.noSynchroTurn < turn;
        if (negated === c.negated && !dropShield && !dropTarget && !dropScout && !dropSynchro && !dropUse) return slot;
        changed = true;
        const { negated: _, ...kept } = c;
        const { unaffectedTurn: __, ...rest } = dropShield ? kept : { ...kept, unaffectedTurn: undefined };
        if (!dropShield && c.unaffectedTurn) rest.unaffectedTurn = c.unaffectedTurn;
        if (dropScout) delete rest.scoutedTurn;
        if (dropUse) delete rest.noUseTurn;
        if (dropSynchro) delete rest.noSynchroTurn;
        if (dropTarget) { delete rest.untargetableTurn; delete rest.untargetableByAll; }
        const card = negated ? { ...rest, negated } : rest;
        return slot && slot.card ? { ...slot, card } : card;
      });
      if (changed) out = { ...out, [board]: { ...out[board], [row]: updated } };
    }
  }
  return out;
}
