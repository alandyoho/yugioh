// Each player's Deck and Extra Deck during a duel, kept on the server.
//
// They live in the "duelDecks" collection, which isn't one of the collections the /db API or
// live updates serve (server.js COLLECTIONS), so neither phone can read them. A player asks for
// changes through POST /duel/deck and gets back their own cards, with the Deck sorted by name
// so its order stays secret. The room shows everyone each Deck's size (deckCount, extraDeckCount).
//
// Keeping them here means a duel survives the app being closed or reloaded: the Deck is dealt
// once per duel (room.duel.startedAt), not each time the duel screen opens.

import { noteDrew } from '../shared/drew.js';
import { stampCards, copyIndex } from '../shared/copies.js';
import { deckProblems, LIST_NAME } from '../shared/banlist.js';
import { arrangeDeck, cardCount, layoutOf, PILES } from '../shared/side-deck.js';
import { matchGoing } from './match.js';
import { virusHits, skipsDraw } from '../shared/special-flips.js';

export const DECKS = 'duelDecks';
const HAND_SIZE = 5;
const MAX_TAKE = 60;

const deckId = (host, username) => `${host}~${username}`;
const boardOf = (room, username) => (room.host === username ? 'hostBoard' : room.opponent === username ? 'guestBoard' : null);
// By name, then uid: copies of a card must not show which of them is nearer the top.
export const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : (a.uid || '') < (b.uid || '') ? -1 : (a.uid || '') > (b.uid || '') ? 1 : 0);
const offField = ({ originalAtk, levelWas, exchanged, sentBy, addedFrom, materialFor, left, ...card }) => ({ ...card, ...(levelWas != null ? { level: levelWas } : {}), exists: false, set: false, defensePosition: false, highlighted: false });

export function shuffle(cards, random = Math.random) {
  const out = [...cards];
  for (let m = out.length; m; ) {
    const i = Math.floor(random() * m--);
    [out[m], out[i]] = [out[i], out[m]];
  }
  return out;
}

// A card without what a duel never uses: the sets it was printed in alone are most of its size,
// and every change sends the whole duel to both phones.
export const forDuel = ({ card_sets, card_prices, misc_info, banlist_info, ygoprodeck_url, ...card }) => card;

// One card per copy, owned by the player (as the app's GameLogic did).
function expand(list, username) {
  return (Array.isArray(list) ? list : []).flatMap((card) =>
    Array.from({ length: Math.max(1, Math.min(3, Number(card.quantity) || 1)) }, () => ({
      ...forDuel(card), user: username, ...(/counter/i.test(card.desc || '') ? { counters: 0 } : {}),
    })));
}

// This player's own cards already out of the Deck: hand, field, piles and Xyz Materials.
function cardsInPlay(room, board, username) {
  const b = room[board] || {};
  const zones = [...(b.m1 || []), ...(b.st || []), ...(room.linkZones || []).map((z) => z.card || z)]
    .map((z) => (z && z.card ? z.card : z)).filter((c) => c && c.exists);
  const all = [...(b.hand || []), ...(b.graveyard || []), ...(b.banishedZone || []), ...zones,
    ...zones.flatMap((c) => c.xyzMaterials || [])];
  // Cards on this board that belong to the other player (taken control of) aren't from this Deck.
  return all.filter((c) => c && c.name && (!c.user || c.user === username));
}

// "I couldn't draw" loses the duel, so it only counts when the Deck the server keeps is empty. A
// phone that says so while its Deck is still loading keeps its draw for the turn instead.
//   storedDeck (username) => that player's private Deck, or null
export function checkDeckOut(previous, next, storedDeck) {
  const player = next && next.duel && next.duel.deckOut;
  const was = (previous && previous.duel) || {};
  if (!player || player === was.deckOut) return next;
  const stored = storedDeck(player);
  if (!stored || stored.startedAt !== (next.duel.startedAt ?? null) || !stored.mainDeck.length) return next;
  return { ...next, duel: { ...next.duel, deckOut: was.deckOut ?? null, drawnTurn: was.drawnTurn ?? null } };
}

export class DeckError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// A draw from the Deck's own Draw button (request.reason 'deck') is checked: outside the turn's
// normal draw (your Draw Phase, not turn 1, not drawn yet this turn) it's refused with code
// 'extra-draw', so the screen can ask first. An extra one the player chose to make anyway
// (reason 'extra') is logged as such. Card effects ('effect') and the automatic Draw Phase draw
// aren't checked, and neither are draws from older app builds, which send no reason.
export function isNormalDraw(duel, username) {
  return !!duel && duel.turnPlayer === username && duel.phase === 'draw' && duel.turn !== 1 && duel.drawnTurn !== duel.turn;
}

// Applies one request to the room and the player's private Deck. Called inside a transaction.
//   room     the current room document (it is changed in place)
//   stored   the player's private { startedAt, deck, mainDeck, extraDeck, side, layout } or null.
//            side: how many cards their Side Deck has, if any. layout: how they swapped it during this Match;
//            played: the same, as it was dealt for the current duel
//   loadDeck (name) => the saved deck document, for "start"
//   rules    (deck) => the reasons it can't be used: the 2014 Forbidden & Limited list and deck sizes
//   tokenPicture (key) => the Token picture a deck picked ({ key, name, file, small }) or null;
//            "start" puts it on the board as board.token, so both players see that deck's Tokens
// Returns { stored, room, result }.
export function applyDeckRequest({ room, stored, username, request, loadDeck, random = Math.random, rules = deckProblems, tokenPicture = () => null }) {
  const board = boardOf(room, username);
  if (!board) throw new DeckError(403, "You aren't in this duel");
  const startedAt = room.duel?.startedAt ?? null;
  const { op } = request;
  const result = {};

  // Between the duels of a Match: 'side' answers the Deck as it stands, 'swap' rearranges it for the
  // next duel. Nothing about it goes in the room, so the opponent isn't told.
  if (op === 'side' || op === 'swap') {
    if (!stored || stored.startedAt !== startedAt || !matchGoing(room) || !room.duel?.result) throw new DeckError(409, 'You can only use your Side Deck between the duels of a Match.');
    const saved = loadDeck(stored.deck);
    if (!saved) throw new DeckError(404, `No deck called "${stored.deck}"`);
    if (op === 'swap') {
      if ((Array.isArray(room.rematch) ? room.rematch : []).includes(username)) throw new DeckError(409, "You've already said you're ready for the next duel.");
      const swapped = arrangeDeck(saved, request.layout);
      if (!swapped) throw new DeckError(422, 'Swap cards one for one: your Side Deck must keep the same number of cards.');
      const problems = rules(swapped);
      if (problems.length) throw new DeckError(422, problems.join(' '));
      stored = { ...stored, layout: layoutOf(swapped) };
    }
    const now = arrangeDeck(saved, stored.layout) || saved;
    for (const pile of PILES) result[pile] = (now[pile] || []).map(forDuel);
    result.original = layoutOf(saved);
    return { stored, room, result };
  }

  if (op === 'start') {
    // Already dealt for this duel (the screen was reopened): change nothing.
    // (Whatever deck name is sent: "Return to your duel" doesn't know which deck was chosen.)
    if (stored && stored.startedAt === startedAt) {
      room[board] = { ...room[board], deckCount: stored.mainDeck.length, extraDeckCount: stored.extraDeck.length };
      return { stored, room, result: { resumed: true, deck: stored.deck, side: stored.side || 0, mainDeck: [...stored.mainDeck].sort(byName), extraDeck: stored.extraDeck, hand: room[board].hand || [], graveyard: room[board].graveyard || [] } };
    }
    // The later duels of a Match use the Deck the first one was played with, even if the app was
    // reopened in between and has another one selected.
    // It also stands in when the app sends no name: a rematch after the app was reopened.
    const later = room.match && room.match.number > 1;
    const name = stored && stored.deck && (later || !request.deck) ? stored.deck : request.deck;
    const original = loadDeck(name);
    if (!original) throw new DeckError(404, `No deck called "${name}"`);
    // As swapped with the Side Deck, for the rest of this Match only. (A Deck edited since then is
    // no longer the one that was swapped: it's used as saved.)
    const layout = later && stored && stored.deck === name ? stored.layout : null;
    const swapped = layout ? arrangeDeck(original, layout) : null;
    const saved = swapped || original;
    // Only a deck that follows the rules is dealt (a duel already under way keeps its Deck, above).
    const problems = rules(saved);
    if (problems.length) throw new DeckError(422, `"${name}" can't be used under the ${LIST_NAME}. ${problems.join(' ')}`);
    let mainDeck = shuffle(stampCards(expand(saved.mainDeck, username)), random);
    let extraDeck = stampCards(expand(saved.extraDeck, username)).sort(byName);
    const inPlay = cardsInPlay(room, board, username);
    if (inPlay.length) {
      // A duel that began before the server kept Decks: this player already has cards out, so
      // rebuild the Deck from the rest instead of dealing a new hand over them.
      for (const card of inPlay) {
        const pile = extraDeck.some((c) => c.id === card.id) ? extraDeck : mainDeck;
        const i = pile.findIndex((c) => c.id === card.id);
        if (i >= 0) pile.splice(i, 1);
      }
      result.rebuilt = true;
    } else {
      const hand = mainDeck.splice(0, HAND_SIZE);
      room[board] = { ...(room[board] || {}), hand };
      result.dealt = hand.length;
    }
    const token = saved.token ? tokenPicture(saved.token) : null;
    room[board] = { ...(room[board] || {}), token: token ? { key: token.key, name: token.name, file: token.file, small: token.small } : null };
    const side = cardCount(saved.sideDeck);
    stored = { startedAt, deck: name, mainDeck, extraDeck, ...(side ? { side } : {}), ...(swapped ? { layout, played: layout } : {}) };
    result.side = side;
  } else {
    if (!stored || stored.startedAt !== startedAt) throw new DeckError(409, 'Your Deck for this duel has not been dealt yet');
    stored = { ...stored, mainDeck: [...stored.mainDeck], extraDeck: [...stored.extraDeck] };
    const b = { ...(room[board] || {}) };
    room[board] = b;
    const count = Math.max(1, Math.min(MAX_TAKE, Number(request.count) || 1));
    switch (op) {
      case 'get':
        // Looking through the Deck in draw order is logged: the opponent sees that you looked.
        if (request.order === 'draw' && room.duel) room.duel = { ...room.duel, event: { by: username, kind: 'deckOrder' } };
        break;
      case 'draw': {
        const reason = request.reason;
        if (reason === 'deck' && room.duel && !room.duel.result && !isNormalDraw(room.duel, username)) {
          throw new DeckError(409, room.duel.turnPlayer !== username
            ? "It's not your turn: you only draw on your own turn, or for a card's effect."
            : room.duel.turn === 1 ? "The player who goes first doesn't draw on their first turn."
            : "You've already drawn your card for this turn. Only draw more for a card's effect.", 'extra-draw');
        }
        // Reckless Greed: this Draw Phase is skipped.
        if (reason === 'deck' && skipsDraw(room.duel, username) && room.duel.phase === 'draw') throw new DeckError(409, 'You skip this Draw Phase.', 'skip-draw');
        if (reason === 'extra') room.duel = { ...room.duel, event: { by: username, kind: 'extraDraw' } };
        const drawn = stored.mainDeck.splice(0, count);
        // Eradicator Epidemic Virus / Deck Devastation Virus: what they draw is checked, and the
        // cards of the kind it named are destroyed.
        const viruses = ((room.duel && room.duel.viruses) || []).filter((v) => v && v.user === username && room.duel.turn <= v.until);
        const destroyed = viruses.length ? drawn.filter((c) => viruses.some((v) => virusHits(v.kind, c))) : [];
        if (destroyed.length) {
          b.graveyard = [...(b.graveyard || []), ...destroyed];
          room.duel = { ...room.duel, event: { by: username, kind: 'special', name: viruses[0].name, text: `${username} drew ${destroyed.map((c) => c.name).join(', ')}, destroyed by ${viruses[0].name}` } };
        }
        // Grave Lure, Pharaoh's Treasure: a card lying face-up in the Deck goes to the graveyard when drawn.
        for (const c of drawn.filter((d) => (d.lured || d.treasure) && !destroyed.includes(d))) {
          const { lured, treasure, ...sent } = c;
          destroyed.push(c);
          b.graveyard = [...(b.graveyard || []), { ...sent, ...(treasure ? { treasureTurn: (room.duel || {}).turn } : {}) }];
          room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: lured ? 'Grave Lure' : c.name, text: `${username} drew ${c.name}, which was face-up in the Deck, so it went to the graveyard` } };
        }
        // Parasite Paracide goes to the field instead of the hand.
        const parasites = drawn.filter((c) => lurking(c, username) && !destroyed.includes(c));
        if (parasites.length) {
          destroyed.push(...parasites);
          Object.assign(b, seatParasites(b, parasites, room, username));
          room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: 'Parasite Paracide', text: `${username} drew Parasite Paracide, which was face-up in the Deck: they take ${1000 * parasites.length} damage` } };
        }
        b.hand = [...(b.hand || []), ...drawn.filter((c) => !destroyed.includes(c))];
        room.duel = noteDrew(room.duel, username, drawn.filter((c) => !destroyed.includes(c)), !['effect', 'extra'].includes(reason) && isNormalDraw(room.duel, username) ? 'normal' : 'effect');
        // The turn's normal draw made from the Deck itself: reopening the duel mustn't draw another.
        if (reason === 'deck' && drawn.length && room.duel && isNormalDraw(room.duel, username)) room.duel = { ...room.duel, drawnTurn: room.duel.turn };
        result.drawn = drawn.length;
        result.empty = drawn.length < count;
        break;
      }
      case 'mill': {
        // by: the card whose effect sends them (Garoth: "by the effect of a "Lightsworn" monster").
        const by = request.by && typeof request.by.name === 'string' && room.duel ? { name: request.by.name.slice(0, 100), type: String(request.by.type || '').slice(0, 60), race: String(request.by.race || '').slice(0, 40), turn: room.duel.turn } : null;
        const milled = stored.mainDeck.splice(0, count).map(offField).map((c) => (by ? { ...c, sentBy: by } : c));
        if (request.banish) { b.banishedZone = [...(b.banishedZone || []), ...milled]; result.banishedZone = b.banishedZone; }
        else b.graveyard = [...(b.graveyard || []), ...milled];
        result.milled = milled.length;
        break;
      }
      case 'excavate': {
        // Kuribandit: "excavate the top 5 cards of your Deck": the caller then takes them one by one.
        const top = stored.mainDeck.slice(0, Math.min(count, 10));
        result.top = top;
        const name = String(request.name || 'A card').slice(0, 100);
        room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name, text: `${username} excavated ${top.map((c) => c.name).join(', ') || 'nothing'}` } };
        break;
      }
      case 'shuffle':
        stored.mainDeck = shuffle(stored.mainDeck, random);
        room.duel = { ...(room.duel || {}), event: { by: username, kind: 'shuffled' } };
        break;
      case 'take': {
        // A card leaves the Deck or Extra Deck by the player's own move (to the field, say).
        const pile = request.pile === 'extraDeck' ? 'extraDeck' : 'mainDeck';
        const i = copyIndex(stored[pile], request);
        result.card = i >= 0 ? stored[pile].splice(i, 1)[0] : null;
        break;
      }
      case 'put': {
        // A card goes back: to the bottom of the Deck (or shuffled in), or into the Extra Deck.
        const card = request.card;
        if (!card || typeof card !== 'object' || typeof card.name !== 'string') throw new DeckError(400, 'card is required');
        const pile = request.pile === 'extraDeck' ? 'extraDeck' : 'mainDeck';
        const back = offField({ ...card, xyzMaterials: undefined, counters: card.counters === undefined ? undefined : 0 });
        for (const key of Object.keys(back)) if (back[key] === undefined) delete back[key];
        if (pile === 'extraDeck') stored.extraDeck = [...stored.extraDeck, back].sort(byName);
        else if (request.position === 'top') stored.mainDeck.unshift(back);
        else if (request.position === 'shuffle') stored.mainDeck = shuffle([...stored.mainDeck, back], random);
        else stored.mainDeck.push(back);
        break;
      }
      default:
        throw new DeckError(400, `Unknown Deck request "${op}"`);
    }
  }
  // A Deck dealt before cards had a uid, or a card put back without one.
  stored = { ...stored, mainDeck: stampCards(stored.mainDeck), extraDeck: stampCards(stored.extraDeck) };
  room[board] = { ...room[board], deckCount: stored.mainDeck.length, extraDeckCount: stored.extraDeck.length };
  result.mainDeck = [...stored.mainDeck].sort(byName);
  // The Deck as it will be drawn (the first card is the next draw), only when asked for.
  if (request.order === 'draw') result.drawOrder = [...stored.mainDeck];
  result.extraDeck = stored.extraDeck;
  // The player's hand and graveyard as they now are, so the phone needn't wait for the room.
  result.hand = room[board].hand || [];
  result.graveyard = room[board].graveyard || [];
  return { stored, room, result };
}

export { deckId, boardOf };

// Convulsion of Nature: while it's face-up both Decks lie upside down, so what was the bottom card is on top, in plain
// sight (board.deckTop); they're turned back when it goes. Run after every change to the room or a Deck.
export function settleTurnedDecks(room, getStored, putStored) {
  if (!room || !room.duel || !room.hostBoard || !room.guestBoard) return room;
  const boards = [['hostBoard', room.host], ['guestBoard', room.opponent]], was = !!room.duel.upsideDown;
  const up = boards.some(([b]) => (room[b].st || []).some((s) => { const c = s && s.card ? s.card : s; return c && c.exists && !c.set && !c.negated && c.name === 'Convulsion of Nature'; }));
  if (!up && !was && !boards.some(([b]) => room[b].deckTop)) return room;
  const out = { ...room, duel: { ...room.duel, upsideDown: up } };
  for (const [b, username] of boards) {
    const stored = username ? getStored(username) : null, { deckTop, ...rest } = out[b];
    const dealt = stored && Array.isArray(stored.mainDeck) && (stored.startedAt ?? null) === (room.duel.startedAt ?? null) ? stored : null;
    const mainDeck = dealt ? (up !== was ? [...dealt.mainDeck].reverse() : dealt.mainDeck) : [];
    if (dealt && up !== was) putStored(username, { ...dealt, mainDeck });
    out[b] = up && mainDeck[0] ? { ...rest, deckTop: mainDeck[0] } : rest;
  }
  return out;
}

// Parasite Paracide, drawn from the Deck an opponent's effect put it in: Special Summoned to this field in Defense
// Position (to the graveyard with no free zone), and 1000 damage. Returns the board after it.
const lurking = (c, username) => !!c && !!c.parasite && c.user !== username;
export function seatParasites(b, cards, room, username, toGrave = null) {
  const m1 = [...(b.m1 || [])];
  let graveyard = b.graveyard || [];
  for (const { parasite, ...card } of cards) {
    const i = [1, 2, 3, 4, 5].find((k) => { const s = m1[k], c = s && s.card ? s.card : s; return !(c && c.exists); });
    if (!i) { if (toGrave) toGrave([{ ...card, exists: false }]); else graveyard = [...graveyard, { ...card, exists: false }]; continue; }
    m1[i] = { ...card, exists: true, set: false, defensePosition: true, specialSummoned: true, summonedTurn: (room.duel || {}).turn, summonedFrom: 'deck', controlTaken: true, parasiteOn: true };
  }
  return { ...b, m1, graveyard, lifePoints: Math.max(0, (Number(b.lifePoints) || 0) - 1000 * cards.length) };
}

// Cards a room rule sent back to a Deck (board.returning: [{ pile, card }], e.g. the Neos Fusions
// shuffled into the Extra Deck in the End Phase): moved into that player's stored Deck; and draws
// or mills ([{ draw: n }], [{ mill: n }]) from it. The queue is then cleared. getStored(username) / putStored(username, stored) read and write the stored Deck.
export function settleReturns(room, getStored, putStored) {
  if (!room) return room;
  let out = room;
  for (const [board, username] of [['hostBoard', room.host], ['guestBoard', room.opponent]]) {
    const queue = out[board] && out[board].returning;
    if (!Array.isArray(queue) || !queue.length) continue;
    const stored = username ? getStored(username) : null;
    const { returning, ...rest } = out[board];
    if (stored && Array.isArray(stored.mainDeck) && Array.isArray(stored.extraDeck)) {
      const next = { ...stored, mainDeck: [...stored.mainDeck], extraDeck: [...stored.extraDeck] };
      let hand = rest.hand || [];
      let graveyard = rest.graveyard || [], banishedZone = rest.banishedZone || [];
      for (const item of queue) {
        // { draw: n } (Dark Bribe: the activator draws) and { mill: n } (Naturia Beast's cost).
        if (item && (Number.isInteger(item.draw) || Number.isInteger(item.mill))) {
          const n = Math.min(Math.max(0, item.draw || item.mill), next.mainDeck.length, 10);
          const top = next.mainDeck.slice(0, n);
          next.mainDeck = next.mainDeck.slice(n);
          if (item.draw) {
            hand = [...hand, ...top.filter((c) => !lurking(c, username))];
            const parasites = top.filter((c) => lurking(c, username));
            if (parasites.length) Object.assign(rest, seatParasites({ ...rest, graveyard: [] }, parasites, room, username, (gone) => { graveyard = [...graveyard, ...gone]; }), { graveyard: rest.graveyard });
          }
          else graveyard = [...graveyard, ...top];
          continue;
        }
        // { banishAll: name } (Bujintervention): every monster with that name in the Deck and Extra Deck.
        if (item && typeof item.banishAll === 'string') {
          const same = (c) => c && c.name === item.banishAll && /Monster/.test(c.type || '');
          banishedZone = [...banishedZone, ...next.mainDeck.filter(same), ...next.extraDeck.filter(same)];
          next.mainDeck = next.mainDeck.filter((c) => !same(c));
          next.extraDeck = next.extraDeck.filter((c) => !same(c));
          continue;
        }
        // { purge: name } (Spell Vanishing): every Spell with that name in the Deck goes to the graveyard.
        if (item && typeof item.purge === 'string') {
          const same = (c) => c && c.name === item.purge && /Spell/.test(c.type || '');
          graveyard = [...graveyard, ...next.mainDeck.filter(same)];
          next.mainDeck = next.mainDeck.filter((c) => !same(c));
          continue;
        }
        if (!item || !item.card || typeof item.card.name !== 'string') continue;
        const back = offField({ ...item.card, xyzMaterials: undefined });
        for (const key of Object.keys(back)) if (back[key] === undefined) delete back[key];
        // Written twice (a phone that hadn't seen it leave its hand yet): there's still one copy.
        if (item.pile === 'extraDeck') next.extraDeck = back.uid && next.extraDeck.some((c) => c && c.uid === back.uid) ? next.extraDeck : [...next.extraDeck, back].sort(byName);
        else if (item.top) next.mainDeck = [back, ...next.mainDeck]; // "on top of the Deck" (Archlord Kristya)
        else if (item.bottom) next.mainDeck = [...next.mainDeck, back]; // Gravekeeper's Ambusher
        else next.mainDeck = shuffle([...next.mainDeck, back]);
      }
      putStored(username, next);
      out = { ...out, [board]: { ...rest, hand, graveyard, ...(rest.banishedZone || banishedZone.length ? { banishedZone } : {}), deckCount: next.mainDeck.length, extraDeckCount: next.extraDeck.length } };
    } else {
      // No stored Deck (a duel from before the server kept them): the cards go to the graveyard.
      out = { ...out, [board]: { ...rest, graveyard: [...(rest.graveyard || []), ...queue.map((x) => x && x.card).filter(Boolean)] } }; // (draws and mills need a stored Deck)
    }
  }
  return out;
}
