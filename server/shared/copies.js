// Telling two copies of a card apart.
//
//   card.id   the passcode printed on the card (Scapegoat is 73915051): the same on every copy. It's
//             what pictures, saved decks, the ban list and the card library go by. Never changed.
//   card.uid  this one copy, for this duel only: given when the Deck is dealt, or when the server
//             first sees a card without one (a Token, or a duel begun before cards had them). It goes
//             wherever the card goes, and is random, so it says nothing about the order of a Deck.
//
//   sameCopy(a, b)          whether they're the same copy; by id when either has no uid
//   copyKey(card)           for Sets and Maps of copies: the uid, or the id without one
//   uidOf(card)             { uid } to spread into a saved reference beside its id, or {}
//   copyIndex(list, ref)    where the copy `ref` ({ id, uid }) is in a list of cards, or -1
//   stampCards(list) / stampRoom(room)   the same, with a uid on every card that had none
const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32, so every byte gives one evenly
// Not Math.random: a uid must not use up the numbers that shuffle the Deck and toss the coins.
const secure = (n) => {
  if (globalThis.crypto && globalThis.crypto.getRandomValues) return [...globalThis.crypto.getRandomValues(new Uint8Array(n))];
  return Array.from({ length: n }, () => Math.floor(Math.random() * 256));
};
let bytes = secure;
// For a duel whose uids must come out the same again: a function (n) => n bytes. Returns the one used until now.
export const uidsFrom = (source) => { const before = bytes; bytes = source || secure; return before; };
export const newUid = () => bytes(10).map((b) => LETTERS[b % 32]).join('');

const isCard = (c) => !!c && typeof c === 'object' && typeof c.name === 'string' && c.name !== '';
export const sameCopy = (a, b) => !!a && !!b && (a.uid && b.uid ? a.uid === b.uid : a.id === b.id);
export const copyKey = (c) => (c && (c.uid || c.id));
export const uidOf = (c) => (c && c.uid ? { uid: c.uid } : {});
// A mark that names a card by one value: its uid, or its id from an app that didn't know uids.
//   isIt(card, mark)   whether the card is the one marked; hasIt(marks, card)  the same for a list
export const isIt = (c, mark) => !!c && mark != null && (c.uid === mark || c.id === mark);
export const hasIt = (marks, c) => !!c && (marks || []).some((m) => isIt(c, m));

// ---- attacks ----
// duel.pendingAttack names its monsters by zone and id; the server adds attackerUid and targetUid.
const slotCard = (slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && c.exists ? c : null; };
export function stampAttack(previous, room) {
  const pa = room && room.duel && room.duel.pendingAttack;
  if (!pa) return room;
  const mine = pa.by === room.host ? 'hostBoard' : 'guestBoard', theirs = mine === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const was = (previous && previous.duel && previous.duel.pendingAttack) || {};
  const out = { ...pa };
  for (const [who, board] of [['attacker', mine], ['target', theirs]]) {
    const index = pa[`${who}Index`], id = pa[`${who}Id`], key = `${who}Uid`;
    const c = index == null || id == null ? null : slotCard(((room[board] || {}).m1 || [])[index]);
    // The same attack, not moved: the copy it was, even once that left and another is in its zone.
    if (id != null && was[key] && was.at === pa.at && was.by === pa.by && was[`${who}Id`] === id && was[`${who}Index`] === index) out[key] = was[key];
    else if (c && c.id === id && c.uid) out[key] = c.uid;
    else delete out[key];
  }
  return out.attackerUid === pa.attackerUid && out.targetUid === pa.targetUid ? room : { ...room, duel: { ...room.duel, pendingAttack: out } };
}
// Whether two pendingAttacks are one attack: the same copy attacking.
export const sameAttack = (a, b) => !!a && !!b && a.by === b.by && (a.attackerUid && b.attackerUid ? a.attackerUid === b.attackerUid : a.attackerId === b.attackerId);

// ---- stays on the field ----
// card.stay: a number a card gets each time it arrives on the field (duel.stays counts them), so an
// effect for later ("destroy it during the End Phase") can tell that the card left and came back.
// Those entries (duel.later, duel.atEnd) remember it as stays: { mark: stay }. The server writes both.
const FIELD_ROWS = ['m1', 'st'], FIELD_SIDES = ['hostBoard', 'guestBoard'];
const onField = (room) => FIELD_SIDES.flatMap((b) => FIELD_ROWS.flatMap((row) => (((room && room[b]) || {})[row] || []).map(slotCard).filter(Boolean)));
// c.arrived: a new mark each time an effect puts the card on the field, so one that left and came
// back in a single update shows it.
export const newArrival = (before, c) => !!(before && c && c.arrived && c.arrived !== before.arrived);
// Whether a monster on `board` was on the other player's side before this change and only its control
// switched (Creature Swap, or a borrowed monster going home): it wasn't Summoned. One that left the
// field and was Summoned to this side in the same update has a new c.arrived.
export function switchedSides(previous, board, c) {
  if (!c || !c.uid) return false;
  const was = (((previous && previous[board === 'hostBoard' ? 'guestBoard' : 'hostBoard']) || {}).m1 || []).map(slotCard).find((o) => o && o.uid === c.uid);
  return !!was && (!was.user || was.user === c.user) && !newArrival(was, c); // its owner stays the same
}
export function stampStays(previous, room) {
  if (!room || !room.duel) return room;
  const was = new Map(onField(previous).filter((c) => c.uid).map((c) => [c.uid, c]));
  const start = (previous && previous.duel && previous.duel.startedAt === room.duel.startedAt && previous.duel.stays) || 0;
  let n = start, out = room;
  for (const b of FIELD_SIDES) for (const row of FIELD_ROWS) {
    const list = (room[b] || {})[row];
    if (!Array.isArray(list)) continue;
    let changed = false;
    const next = list.map((slot) => {
      const c = slotCard(slot);
      if (!c || !c.uid) return slot;
      const stay = was.has(c.uid) && !newArrival(was.get(c.uid), c) ? was.get(c.uid).stay : ++n;
      if (c.stay === stay) return slot;
      changed = true;
      const { stay: _, ...rest } = c, card = stay === undefined ? rest : { ...rest, stay };
      return slot.card && typeof slot.card === 'object' ? { ...slot, card } : card;
    });
    if (changed) out = { ...out, [b]: { ...out[b], [row]: next } };
  }
  const duel = { ...out.duel };
  if (n) duel.stays = n; else delete duel.stays;
  const field = onField(out);
  for (const key of ['later', 'atEnd']) {
    if (!Array.isArray(duel[key]) || !duel[key].some((x) => x && Array.isArray(x.ids) && !x.stays)) continue;
    duel[key] = duel[key].map((x) => (!x || !Array.isArray(x.ids) || x.stays ? x
      : { ...x, stays: Object.fromEntries(x.ids.map((id) => [id, (field.find((c) => isIt(c, id)) || {}).stay]).filter(([, stay]) => stay !== undefined)) }));
  }
  return { ...out, duel };
}
// Whether the card on the field is still in the stay the entry was about.
export const sameStay = (entry, card) => { const s = (entry && entry.stays) || {}, was = s[card.uid] ?? s[card.id]; return was == null || card.stay === was; };

// Two rooms to compare copy by copy: every card in `before` with the uid it has in `after`, and the
// attack's attackerId and targetId as marks (isIt), when both rooms' attacks have them.
export function byCopy(before, after) {
  if (!before || !after) return [before, after];
  const knows = (room) => { const pa = room.duel && room.duel.pendingAttack; return !pa || pa.attackerId == null || !!pa.attackerUid; };
  const old = carryUids(after, before);
  if (!knows(before) || !knows(after)) return [old, after];
  const marked = (room) => { const pa = room.duel && room.duel.pendingAttack; return !pa ? room : { ...room, duel: { ...room.duel, pendingAttack: { ...pa, attackerId: pa.attackerUid ?? pa.attackerId, targetId: pa.targetUid ?? pa.targetId } } }; };
  return [marked(old), marked(after)];
}
export function copyIndex(list, ref) {
  if (!ref) return -1;
  const exact = ref.uid ? list.findIndex((c) => c && c.uid === ref.uid) : -1;
  if (exact >= 0) return exact;
  // Not that copy: any with its passcode will do only if one of the two sides doesn't know copies.
  return list.findIndex((c) => c && c.id === ref.id && !(ref.uid && c.uid));
}

function stampCard(card) {
  if (!isCard(card) || card.hidden) return card;
  const under = Array.isArray(card.xyzMaterials) ? stampCards(card.xyzMaterials) : card.xyzMaterials;
  if (card.uid && under === card.xyzMaterials) return card;
  return { ...card, uid: card.uid || newUid(), ...(under !== card.xyzMaterials ? { xyzMaterials: under } : {}) };
}
// A zone is a card, or { card } while the app's older code still writes it that way.
const stampSlot = (slot) => {
  if (!slot || !slot.card || typeof slot.card !== 'object') return stampCard(slot);
  const card = stampCard(slot.card);
  return card === slot.card ? slot : { ...slot, card };
};
export function stampCards(list) {
  if (!Array.isArray(list)) return list;
  const out = list.map((slot) => stampSlot(slot));
  return out.some((c, i) => c !== list[i]) ? out : list;
}

const ROWS = ['m1', 'st', 'hand', 'graveyard', 'banishedZone'];
export function stampRoom(room) {
  if (!room || typeof room !== 'object') return room;
  let out = room;
  for (const board of ['hostBoard', 'guestBoard']) {
    for (const row of ROWS) {
      const list = out[board] && out[board][row];
      const stamped = stampCards(list);
      if (stamped !== list) out = { ...out, [board]: { ...out[board], [row]: stamped } };
    }
  }
  const links = stampCards(out.linkZones);
  return links === out.linkZones ? out : { ...out, linkZones: links };
}

// The room just written, with every card's uid: a card that arrives without the one it had (a write
// that began before the server gave it) gets it back, from the same zone first.
export function carryUids(previous, next) {
  if (!previous || !next) return next;
  const here = (room) => copiesIn(room);
  const missing = here(next).filter((c) => !c.uid && !c.hidden);
  if (!missing.length) return next;
  const present = new Set(here(next).map((c) => c.uid).filter(Boolean));
  const spare = here(previous).filter((c) => c.uid && !present.has(c.uid));
  if (!spare.length) return next;
  const claim = (id, uid) => { const i = spare.findIndex((c) => c.id === id && (!uid || c.uid === uid)); return i < 0 ? null : spare.splice(i, 1)[0].uid; };
  const at = (slot) => (slot && slot.card && typeof slot.card === 'object' ? slot.card : slot);
  const give = new Map();
  for (const sameZone of [true, false]) {
    for (const board of ['hostBoard', 'guestBoard']) for (const row of ROWS) ((next[board] && next[board][row]) || []).forEach((slot, i) => {
      const c = at(slot);
      if (!isCard(c) || c.uid || c.hidden || give.has(c)) return;
      const old = sameZone ? at(((previous[board] || {})[row] || [])[i]) : null;
      if (sameZone && !(old && old.uid && old.id === c.id)) return;
      const uid = claim(c.id, old && old.uid);
      if (uid) give.set(c, uid);
    });
  }
  if (!give.size) return next;
  const out = { ...next };
  for (const board of ['hostBoard', 'guestBoard']) {
    if (!out[board]) continue;
    out[board] = { ...out[board] };
    for (const row of ROWS) if (Array.isArray(out[board][row])) out[board][row] = out[board][row].map((slot) => {
      const c = at(slot);
      if (!give.has(c)) return slot;
      const card = { ...c, uid: give.get(c) };
      return c === slot ? card : { ...slot, card };
    });
  }
  return out;
}

// Every copy on the boards and in the Decks given, for checking that none is lost or doubled.
export function copiesIn(room, decks = []) {
  const cards = [];
  const add = (slot) => {
    const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot;
    if (!isCard(c)) return;
    cards.push(c);
    (Array.isArray(c.xyzMaterials) ? c.xyzMaterials : []).forEach(add);
  };
  for (const board of ['hostBoard', 'guestBoard']) for (const row of ROWS) ((room && room[board] && room[board][row]) || []).forEach(add);
  for (const d of decks) for (const pile of ['mainDeck', 'extraDeck']) ((d && d[pile]) || []).forEach(add);
  return cards;
}
