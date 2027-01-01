// "If this card would be destroyed, you can destroy 1 of those cards instead" (Sea Lancer, Power Tool
// Dragon): its controller chooses which, or lets it be destroyed.
//
// Until they have, the monster stays where it is with card.saving { at, turn } (substitutes.js for a
// card effect, unions.js for a battle). Their screen asks and writes duel.savingAnswer { key, uid }: the
// card that goes, or uid null for the monster itself. applySaving, on the server, carries it out. With no
// answer once the turn has passed or SAVING_MS are over, the first of the cards goes.
import { copyKey, isIt, sameCopy } from './copies.js';

export const SAVING_MS = 180_000;
const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot);
const exists = (c) => !!(c && c.exists);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });

// The cards that could go instead: the monsters an effect equipped to it (Sea Lancer), or its Equip Spells.
export function insteadOptions(room, card, index) {
  const spells = /Equip Spell Card(?:\(s\))?, you can send 1 of those/i.test(String(card.desc || '').replace(/\s+/g, ' '));
  const fits = (c) => (spells ? !c.set && c.race === 'Equip' && /Spell/.test(c.type || '') : !!c.equipMonster);
  return BOARDS.flatMap((board) => (((room[board] || {}).st) || []).map((slot, i) => ({ board, index: i, card: cardIn(slot) })))
    .filter(({ card: c }) => exists(c) && c.equippedTo && sameCopy(c.equippedTo, card) && (c.equippedTo.index == null || c.equippedTo.index === index) && fits(c));
}
// The choices waiting: [{ board, index, card, key, chooser, at, options }].
export function savingIn(room) {
  if (!room || !room.duel || room.duel.result) return [];
  return BOARDS.flatMap((board) => (((room[board] || {}).m1) || []).map((slot, index) => ({ board, index, card: cardIn(slot) })))
    .filter(({ card }) => exists(card) && card.saving)
    .map((x) => ({ ...x, key: copyKey(x.card), at: x.card.saving.at, chooser: x.board === 'hostBoard' ? room.host : room.opponent, options: insteadOptions(room, x.card, x.index) }));
}
// The player whose choice the other one waits for, or null.
export const choosingInstead = (room, name, now = Date.now()) => savingIn(room).find((s) => s.chooser === name && now - s.at < SAVING_MS) || null;

const leaving = ({ equippedTo, equipMonster, unionEquip, saving, xyzMaterials, ...c }, turn) => ({ ...c, exists: false, set: false, defensePosition: false, destroyedTurn: turn });

export function applySaving(previous, next, { writer = null, now = Date.now() } = {}) {
  if (!next || !next.duel) return next;
  const { savingAnswer: answer, ...duel } = next.duel;
  const waiting = savingIn(next);
  if (!waiting.length) return answer ? { ...next, duel } : next;
  let out = answer ? { ...next, duel } : next;
  const lines = [];
  const ownerOf = (c, board) => (c.user && c.user === out.host ? 'hostBoard' : c.user && c.user === out.opponent ? 'guestBoard' : board);
  const take = (board, row, index, card) => {
    const cards = [...out[board][row]];
    cards[index] = emptySlot();
    out = { ...out, [board]: { ...out[board], [row]: cards } };
    for (const c of [card, ...(card.xyzMaterials || [])]) { const o = ownerOf(c, board); out = { ...out, [o]: { ...out[o], graveyard: [...(out[o].graveyard || []), leaving(c, duel.turn)] } }; }
  };
  for (const s of waiting) {
    const answered = !!answer && answer.key === s.key && (!writer || writer === s.chooser);
    // Nothing left that could go instead (the same effect destroyed them too): it's destroyed after all.
    const late = !s.options.length || duel.turn !== s.card.saving.turn || now - s.at > SAVING_MS;
    if (!answered && !late) continue;
    const pick = answered && answer.uid == null ? null : (answered && s.options.find((o) => isIt(o.card, answer.uid))) || s.options[0] || null;
    if (pick) {
      take(pick.board, 'st', pick.index, pick.card);
      const m1 = [...out[s.board].m1];
      const { saving, ...kept } = s.card;
      m1[s.index] = kept;
      out = { ...out, [s.board]: { ...out[s.board], m1 } };
      lines.push(`${pick.card.name} was destroyed instead of ${s.card.name}.`);
      continue;
    }
    take(s.board, 'm1', s.index, s.card);
    lines.push(`${s.card.name} was destroyed.`);
    const attack = out.duel.pendingAttack;
    if (attack && isIt(s.card, attack.attackerUid ?? attack.attackerId)) {
      out = { ...out, duel: { ...out.duel, pendingAttack: null } };
      lines.push('The attack ended: the attacking monster is no longer on the field.');
    }
  }
  if (!lines.length) return out;
  return { ...out, duel: { ...out.duel, log: [...(out.duel.log || []), ...lines.map((text) => ({ at: now, text }))].slice(-200) } };
}
