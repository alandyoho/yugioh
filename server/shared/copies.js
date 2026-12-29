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
// For replaying a recorded duel, whose uids must come out the same again: a function (n) => n bytes.
export const uidsFrom = (source) => { bytes = source || secure; };
export const newUid = () => bytes(10).map((b) => LETTERS[b % 32]).join('');

const isCard = (c) => !!c && typeof c === 'object' && typeof c.name === 'string' && c.name !== '';
export const sameCopy = (a, b) => !!a && !!b && (a.uid && b.uid ? a.uid === b.uid : a.id === b.id);
export const copyKey = (c) => (c && (c.uid || c.id));
export const uidOf = (c) => (c && c.uid ? { uid: c.uid } : {});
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
