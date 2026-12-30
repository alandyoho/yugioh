// Spells and Traps that leave the field after a set number of turns, carried out by the server:
//   end      "...you must destroy it during the End Phase of your opponent's 3rd turn" (Swords of
//            Revealing Light), "This card remains on the field for 2 of your opponent's turns"
//            (Nightmare's Steelcage): destroyed in the End Phase of the opponent's Nth turn.
//   standby  "Destroy this card during your 2nd Standby Phase after activation" (Swords of
//            Concealing Light, Deck Lockdown): destroyed in its controller's Nth Standby Phase.
//   ekibyo   Ekibyo Drakmord: "Destroy the equipped monster at the end of its controller's 2nd turn
//            after this card is activated. At that time, this card is returned to the owner's hand."
// A card is stamped with the turn it was activated (card.activatedTurn) when it's first seen
// face-up in a Spell & Trap Zone; the turn it goes is worked out from that.

import { sameCopy } from './copies.js';
const SLOTS = [0, 1, 2, 3, 4, 5, 6];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const BOARDS = ['hostBoard', 'guestBoard'];
const otherBoard = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const ORDINAL = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3, one: 1, two: 2, three: 3, 1: 1, 2: 2, 3: 3 };
const empty = () => ({ card: { defenseMode: false, exists: false } });

export function countdownOf(card) {
  const text = String((card && card.desc) || '');
  let m;
  if ((m = text.match(/you must destroy it during the End Phase of your opponent's (\w+) turn/i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'end', n: ORDINAL[m[1].toLowerCase()] } : null;
  if ((m = text.match(/This card remains on the field for (\w+) of your opponent's turns/i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'end', n: ORDINAL[m[1].toLowerCase()] } : null;
  if ((m = text.match(/(?:^|\.\s+)Destroy this card during your (\w+) Standby Phase after (?:activation|this card's activation|this card is activated)\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'standby', n: ORDINAL[m[1].toLowerCase()] } : null;
  // Solemn Authority.
  if ((m = text.match(/Send this card to the GY during your (\w+) Standby Phase after activation\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'standby', n: ORDINAL[m[1].toLowerCase()] } : null;
  // Dust Barrier.
  if ((m = text.match(/This card is destroyed during your (\w+) Standby Phase after activation\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'standby', n: ORDINAL[m[1].toLowerCase()] } : null;
  // Break! Draw!, Overdoom Line: the turn it's activated counts, when its own End Phase is yet to come.
  if ((m = text.match(/(?:^|\.\s+)Destroy this card during your (\w+) End Phase after activation\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'ownEnd', n: ORDINAL[m[1].toLowerCase()] } : null;
  // Depth Amulet: the opponent's End Phases, this turn's own counted too.
  if ((m = text.match(/Destroy this card during your opponent's (\w+) End Phase after activation\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'theirEnd', n: ORDINAL[m[1].toLowerCase()] } : null;
  // Big Evolution Pill.
  if ((m = text.match(/it remains on the field, but destroy it during your opponent's (\w+) End Phase\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'theirEnd', n: ORDINAL[m[1].toLowerCase()] } : null;
  // Morphtronic Engine: and its controller takes the equipped monster's original ATK as damage.
  if ((m = text.match(/During your (\w+) Standby Phase after this card's activation, destroy this card, and take damage equal to the original ATK of the equipped monster\./i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'standby', n: ORDINAL[m[1].toLowerCase()], hostDamage: true } : null;
  if ((m = text.match(/Destroy the equipped monster at the end of its controller's (\w+) turn after this card is activated\. At that time, this card is returned to the owner's hand/i))) return ORDINAL[m[1].toLowerCase()] ? { kind: 'ekibyo', n: ORDINAL[m[1].toLowerCase()] } : null;
  return null;
}

// The turn it goes, from the turn it was activated and whose turn that was. Turns alternate, so the
// controller's own turns after turn T are T+2, T+4, ... (T+1, T+3, ... if T was the opponent's).
export function countdownTurn(countdown, { activatedTurn, ownTurn, forController }) {
  const { n } = countdown;
  if (countdown.kind === 'ownEnd') return activatedTurn + (ownTurn ? 2 * (n - 1) : 2 * n - 1);
  if (countdown.kind === 'theirEnd') return activatedTurn + (ownTurn ? 2 * n - 1 : 2 * (n - 1));
  if (forController) return activatedTurn + (ownTurn ? 2 * n : 2 * n - 1);
  return activatedTurn + (ownTurn ? 2 * n - 1 : 2 * n);
}

export const STANDBYS_SINCE = /Standby Phases that have passed since this card was activated/i;
// The controller's Standby Phases since turn activatedTurn: their turns after it (T+2, T+4, ... if
// T was theirs; T+1, T+3, ... if not), counted once that turn is past its Draw Phase.
export function standbysPassed({ activatedTurn, ownTurn, turn, phase }) {
  let n = 0;
  for (let t = activatedTurn + (ownTurn ? 2 : 1); t <= turn; t += 2) if (t < turn || phase !== 'draw') n += 1;
  return n;
}
// How many turns are left, for the card's label, or null.
export function countdownLabel(card, turn) {
  const c = countdownOf(card);
  if (!c || !Number.isFinite(Number(turn)) || card.goesTurn == null) return null;
  const left = Math.max(0, Math.ceil((card.goesTurn - Number(turn)) / 2));
  return left === 0 ? 'Leaves this turn' : `Leaves in ${left} turn${left === 1 ? '' : 's'}`;
}

export function applyCountdowns(previous, next) {
  const duel = next && next.duel;
  if (!duel || duel.result || !Number.isFinite(Number(duel.turn))) return next;
  const turn = Number(duel.turn);
  const userOf = (board) => (board === 'hostBoard' ? next.host : next.opponent);
  let out = next;
  // Wave-Motion Cannon: "for each of your Standby Phases that have passed since this card was
  // activated": stamped when first seen face-up, and the count kept on the card (standbysPassed).
  for (const board of BOARDS) {
    const st = (out[board] && out[board].st) || [];
    const was = (previous && previous[board] && previous[board].st) || [];
    let row = null;
    for (const i of SLOTS) {
      const card = cardIn(st[i]);
      if (!exists(card) || card.set || !STANDBYS_SINCE.test(String(card.desc || ''))) continue;
      const old = cardIn(was[i]);
      const fresh = card.activatedTurn == null || !(old && exists(old) && sameCopy(old, card) && !old.set);
      const activatedTurn = fresh ? turn : card.activatedTurn;
      const ownStart = fresh ? duel.turnPlayer === userOf(board) : !!card.activatedOwnTurn;
      const passed = standbysPassed({ activatedTurn, ownTurn: ownStart, turn, phase: duel.phase });
      if (!fresh && card.standbysPassed === passed) continue;
      row = row || [...st];
      row[i] = { ...card, activatedTurn, activatedOwnTurn: ownStart, standbysPassed: passed };
    }
    if (row) out = { ...out, [board]: { ...out[board], st: row } };
  }
  for (const board of BOARDS) {
    const st = (out[board] && out[board].st) || [];
    const was = (previous && previous[board] && previous[board].st) || [];
    let row = null;
    for (const i of SLOTS) {
      const card = cardIn(st[i]);
      if (!exists(card) || card.set) continue;
      const countdown = countdownOf(card);
      if (!countdown) continue;
      const old = cardIn(was[i]);
      let here = card;
      // Stamp it the first time it's seen face-up here (a new card, or one just flipped face-up).
      if (here.goesTurn == null || !(old && exists(old) && sameCopy(old, here) && !old.set)) {
        const forController = countdown.kind !== 'end';
        const ownTurn = duel.turnPlayer === userOf(board);
        here = { ...here, activatedTurn: turn, goesTurn: countdownTurn(countdown, { activatedTurn: turn, ownTurn, forController }) };
        row = row || [...st];
        row[i] = here;
        continue;
      }
      const due = turn > here.goesTurn
        || (turn === here.goesTurn && (countdown.kind === 'standby' ? ['standby', 'main1', 'battle', 'main2', 'end'].includes(duel.phase) : duel.phase === 'end'));
      if (!due) continue;
      row = row || [...st];
      row[i] = empty();
      const owner = here.user && here.user === next.opponent ? 'guestBoard' : here.user && here.user === next.host ? 'hostBoard' : board;
      const { activatedTurn, goesTurn, equippedTo, ...kept } = here;
      if (countdown.hostDamage && equippedTo) {
        const host = [...((out[board] && out[board].m1) || []), ...((out[otherBoard(board)] && out[otherBoard(board)].m1) || [])].map(cardIn).find((c) => exists(c) && sameCopy(c, equippedTo));
        const hurt = host ? Math.max(0, Number(host.originalAtk ?? host.atk) || 0) : 0;
        if (hurt) out = { ...out, [board]: { ...out[board], lifePoints: Math.max(0, (Number(out[board].lifePoints) || 0) - hurt) } };
      }
      if (countdown.kind === 'ekibyo') {
        // The equipped monster is destroyed, and Ekibyo goes back to its owner's hand.
        out = { ...out, [owner]: { ...out[owner], hand: [...(out[owner].hand || []), { ...kept, exists: false, set: false }] } };
        if (equippedTo && out[equippedTo.board]) {
          const m1 = [...(out[equippedTo.board].m1 || [])];
          const mon = cardIn(m1[equippedTo.index]);
          if (exists(mon) && (equippedTo.id === undefined || sameCopy(mon, equippedTo))) {
            m1[equippedTo.index] = empty();
            const monOwner = mon.user && mon.user === next.opponent ? 'guestBoard' : mon.user && mon.user === next.host ? 'hostBoard' : equippedTo.board;
            out = { ...out, [equippedTo.board]: { ...out[equippedTo.board], m1 } };
            out = { ...out, [monOwner]: { ...out[monOwner], graveyard: [...(out[monOwner].graveyard || []), { ...mon, exists: false, set: false, defensePosition: false }] } };
          }
        }
      } else {
        out = { ...out, [owner]: { ...out[owner], graveyard: [...(out[owner].graveyard || []), { ...kept, exists: false, set: false }] } };
      }
    }
    if (row) out = { ...out, [board]: { ...out[board], st: row } };
  }
  return out;
}
