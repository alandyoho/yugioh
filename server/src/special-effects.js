// The FLIP effects in shared/special-flips.js, carried out on both players' boards and private
// Decks (duelDecks.js keeps the Decks; the phones never see them).
//
//   applySpecial({ room, mine, theirs, username, request, random })
//     room            the room (changed in place)
//     mine, theirs    the two players' stored Decks ({ mainDeck, extraDeck, ... }), changed in place
//     request         { name, id, choice, toHand, order }
//   Returns { result } (Big Eye without an order returns { result: { top } } and changes nothing).
import { SPECIAL_FLIPS } from '../shared/special-flips.js';
import { FIELD_ONLY } from '../shared/card-actions.js';
import { shuffle, DeckError } from './duelDecks.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const on = (slot) => { const c = cardIn(slot); return c && c.exists ? c : null; };
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const isMonster = (c) => /Monster/.test((c && c.type) || '');
const isSpellTrap = (c) => /Spell|Trap/.test((c && c.type) || '');
const isExtra = (c) => /Fusion|Synchro|Xyz|Link/.test((c && c.type) || '');
const isToken = (c) => /Token/.test((c && c.type) || '') || Number(c && c.id) >= 1e9;
const level = (c) => Number(c && c.level) || 0;
// A card leaving the field, as the app has it (card-actions.js leaving).
function offField(card) {
  const out = { ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 };
  delete out.equippedTo; delete out.setTurn; delete out.xyzMaterials; delete out.controlTaken;
  for (const key of FIELD_ONLY) delete out[key];
  return out;
}
const fromDeck = (card) => offField(card);

export function applySpecial({ room, mine, theirs, username, request, random = Math.random }) {
  const name = request && request.name;
  if (!Object.prototype.hasOwnProperty.call(SPECIAL_FLIPS, name)) throw new DeckError(400, `"${name}" has no special effect`);
  const meBoard = room.host === username ? 'hostBoard' : 'guestBoard';
  const themBoard = meBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const them = meBoard === 'hostBoard' ? room.opponent : room.host;
  // The card must be face-up in your Monster Zone.
  const source = (room[meBoard].m1 || []).map(on).find((c) => c && !c.set && c.name === name && (request.id == null || c.id === request.id));
  if (!source) throw new DeckError(409, `${name} isn't face-up on your field.`);
  if (!theirs) throw new DeckError(409, "Your opponent's Deck isn't ready yet.");
  const turn = room.duel && room.duel.turn;
  const sides = [
    { user: username, board: meBoard, deck: mine },
    { user: them, board: themBoard, deck: theirs },
  ];
  const boardOfOwner = (card, fallback) => sides.find((s) => s.user === card.user) || fallback;
  const result = {};
  let text = '';
  const freeZones = (b) => (b.m1 || []).map((slot, i) => (on(slot) ? -1 : i)).filter((i) => i >= 0);
  const summon = (side, card, faceDown) => {
    const b = room[side.board];
    const [zone] = freeZones(b);
    if (zone == null) return false;
    b.m1 = [...b.m1];
    b.m1[zone] = { ...fromDeck(card), exists: true, set: faceDown, defensePosition: faceDown, user: side.user, specialSummoned: true, ...(faceDown && turn ? { setTurn: turn } : {}) };
    return true;
  };
  // Every monster on the field leaves it: (side it belongs to, card). Xyz Materials go to the graveyard.
  const clearMonsters = (each) => {
    for (const side of sides) {
      const b = room[side.board];
      b.m1 = (b.m1 || []).map((slot) => {
        const c = on(slot);
        if (!c) return slot;
        const owner = boardOfOwner(c, side);
        for (const m of c.xyzMaterials || []) room[boardOfOwner(m, owner).board].graveyard = [...(room[boardOfOwner(m, owner).board].graveyard || []), offField(m)];
        each(owner, c);
        return emptySlot();
      });
    }
  };

  if (name === 'Morphing Jar') {
    for (const side of sides) {
      const b = room[side.board];
      b.graveyard = [...(b.graveyard || []), ...(b.hand || []).map(offField)];
      b.hand = side.deck.mainDeck.splice(0, 5).map(fromDeck);
    }
    text = 'both players discarded their hands and drew 5 cards';
  } else if (name === 'Cyber Jar') {
    clearMonsters((owner, c) => { if (!isToken(c)) room[owner.board].graveyard = [...(room[owner.board].graveyard || []), offField(c)]; });
    const said = [];
    for (const side of sides) {
      const revealed = side.deck.mainDeck.splice(0, 5);
      const summoned = [];
      const b = room[side.board];
      for (const c of revealed) {
        // Face-up Attack Position when it's at least as strong attacking, else face-down Defense.
        if (isMonster(c) && level(c) <= 4 && !isExtra(c) && summon(side, c, (Number(c.atk) || 0) < (Number(c.def) || 0))) summoned.push(c.name);
        else b.hand = [...(b.hand || []), fromDeck(c)];
      }
      said.push(`${side.user} revealed ${revealed.map((c) => c.name).join(', ') || 'nothing'}${summoned.length ? ` and Special Summoned ${summoned.join(', ')}` : ''}`);
    }
    text = `all monsters were destroyed; ${said.join('; ')}`;
  } else if (name === 'Morphing Jar #2') {
    const count = new Map(sides.map((s) => [s.user, 0]));
    clearMonsters((owner, c) => {
      if (isToken(c)) return;
      if (isExtra(c)) { owner.deck.extraDeck = [...owner.deck.extraDeck, fromDeck(c)]; return; }
      owner.deck.mainDeck.push(fromDeck(c));
      count.set(owner.user, count.get(owner.user) + 1);
    });
    const said = [];
    for (const side of sides) {
      side.deck.mainDeck = shuffle(side.deck.mainDeck, random);
      const want = count.get(side.user);
      const excavated = [];
      let found = 0;
      while (found < want && side.deck.mainDeck.length) {
        const c = side.deck.mainDeck.shift();
        excavated.push(c);
        if (isMonster(c)) found++;
      }
      const b = room[side.board];
      const summoned = [];
      for (const c of excavated) {
        if (isMonster(c) && level(c) <= 4 && summon(side, c, true)) summoned.push(c.name);
        else b.graveyard = [...(b.graveyard || []), fromDeck(c)];
      }
      said.push(`${side.user} shuffled in ${want} and excavated ${excavated.length}, Special Summoning ${summoned.length} face-down`);
    }
    text = said.join('; ');
  } else if (name === 'Magical Merchant') {
    const deck = mine.mainDeck;
    const at = deck.findIndex(isSpellTrap);
    const milled = deck.splice(0, at < 0 ? deck.length : at);
    const b = room[meBoard];
    b.graveyard = [...(b.graveyard || []), ...milled.map(fromDeck)];
    if (at >= 0) { const [got] = deck.splice(0, 1); b.hand = [...(b.hand || []), fromDeck(got)]; text = `${username} excavated ${milled.length + 1} cards and added ${got.name} to their hand`; }
    else text = `${username} excavated their whole Deck without finding a Spell or Trap`;
  } else if (name === 'Dekoichi the Battlechanted Locomotive') {
    const extra = (room[meBoard].m1 || []).map(on).filter((c) => c && !c.set && c.name === 'Bokoichi the Freightening Car').length;
    const drawn = mine.mainDeck.splice(0, 1 + extra);
    room[meBoard].hand = [...(room[meBoard].hand || []), ...drawn.map(fromDeck)];
    text = `${username} drew ${drawn.length} card${drawn.length === 1 ? '' : 's'}`;
  } else if (name === 'A Cat of Ill Omen') {
    const traps = mine.mainDeck.filter((c) => /Trap/.test(c.type || ''));
    if (!traps.length) text = `${username} had no Trap in their Deck`;
    else {
      const i = mine.mainDeck.findIndex((c) => /Trap/.test(c.type || '') && (request.choice == null || c.id === request.choice));
      if (i < 0) throw new DeckError(400, 'That Trap isn\'t in your Deck.');
      const [trap] = mine.mainDeck.splice(i, 1);
      const necrovalley = sides.some((s) => [...(room[s.board].st || []), ...(room[s.board].fieldZone ? [room[s.board].fieldZone] : [])].map(on).some((c) => c && !c.set && c.name === 'Necrovalley'));
      if (request.toHand && necrovalley) { room[meBoard].hand = [...(room[meBoard].hand || []), fromDeck(trap)]; text = `${username} added ${trap.name} to their hand`; }
      else { mine.mainDeck.unshift(trap); text = `${username} put a Trap on top of their Deck`; }
    }
  } else if (name === 'Big Eye') {
    const top = mine.mainDeck.slice(0, 5);
    if (!Array.isArray(request.order)) return { result: { top: top.map(fromDeck) } };
    const order = request.order.map((id) => top.find((c) => c.id === id));
    const sameCards = order.length === top.length && order.every(Boolean) && [...top].map((c) => c.id).sort().join() === order.map((c) => c.id).sort().join();
    if (!sameCards) throw new DeckError(400, 'Put back exactly the cards you looked at.');
    mine.mainDeck.splice(0, top.length, ...order);
    text = `${username} looked at the top ${top.length} cards of their Deck and put them back in an order of their choice`;
  } else if (name === 'Dice Jar') {
    const roll = () => 1 + Math.floor(random() * 6);
    let a, b;
    do { a = roll(); b = roll(); } while (a === b);
    const [winner, loser, high] = a > b ? [sides[0], sides[1], a] : [sides[1], sides[0], b];
    const damage = high === 6 ? 6000 : high * 500;
    const lb = room[loser.board];
    lb.lifePoints = Math.max(0, (Number(lb.lifePoints) || 0) - damage);
    result.rolls = { [username]: a, [them]: b };
    text = `${username} rolled ${a}, ${them} rolled ${b}: ${loser.user} took ${damage} damage`;
  }
  room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name, text } };
  result.text = text;
  return { result };
}
