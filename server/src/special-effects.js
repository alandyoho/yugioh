// The FLIP effects in shared/special-flips.js, carried out on both players' boards and private
// Decks (duelDecks.js keeps the Decks; the phones never see them).
//
//   applySpecial({ room, mine, theirs, username, request, random })
//     room            the room (changed in place)
//     mine, theirs    the two players' stored Decks ({ mainDeck, extraDeck, ... }), changed in place
//     request         { name, id, choice, toHand, order }
//   Returns { result } (Big Eye without an order returns { result: { top } } and changes nothing).
import { sameCopy, copyKey } from '../shared/copies.js';
import { noteDrew } from '../shared/drew.js';
import { useEntry, namesNow } from '../shared/card-actions.js';
import { SPECIAL_FLIPS, SPECIAL_CARDS, specialCardEffect, canConscript, normalSummonable, namedMaterials, virusTributes, virusHits } from '../shared/special-flips.js';
import { FIELD_ONLY, parseCount, countOf } from '../shared/card-actions.js';
import { shuffle, DeckError } from './duelDecks.js';
import { INFERNO, infernoProblem, claimedMoment, faceUpMonsters, momentNames, summonableCopy } from '../shared/inferno.js';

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
const VIRUSES = { 'Crush Card Virus': 'strong', 'Eradicator Epidemic Virus': null, 'Deck Devastation Virus': 'weak' };

// "Send the top 2 cards of your opponent's Deck to the GY" (Don Zaloog, Needle Worm): request
// { name, id, mill: n }. The card must be yours (on the field, in the graveyard or banished) and
// its text must say so, for at most that many cards.
// Shield Worm: "send 1 card from the top of your opponent's Deck to the Graveyard for each face-up
// Insect-Type monster you control": that many times the count, counted here on the boards.
const MILL_THEIRS = /(?:send|mill) (?:the top (\d+|two|three|four|five|card) (?:cards? )?of|(\d+) cards? from the top of) (?:their|your opponent's) Deck to the (?:GY|Graveyard)(?: for (?:each|every) ([^.;]+))?/gi;
// Phantom Fortress Enterblathnir: "Banish the top card of your opponent's Deck" (request.banish).
const BANISH_THEIRS = /banish the top (\d+|two|three|four|five|card) (?:cards? )?of (?:their|your opponent's) Deck/gi;
// Ghostrick Skeleton: "Banish cards from the top of your opponent's Deck face-down, up to the number of
// "Ghostrick" monsters you control."
const BANISH_UP_TO = /banish cards from the top of your opponent's Deck face-down, up to the number of "([^"]+)" monsters you control/i;
const WORDS = { two: 2, three: 3, four: 4, five: 5, card: 1 };
function millTheirs({ room, theirs, username, request }) {
  const meBoard = room.host === username ? 'hostBoard' : 'guestBoard';
  const themBoard = meBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const them = meBoard === 'hostBoard' ? room.opponent : room.host;
  const b = room[meBoard] || {};
  const mineNow = [...(b.m1 || []), ...(b.st || [])].map(on).filter(Boolean).concat(b.graveyard || [], b.banishedZone || []);
  const source = mineNow.find((c) => c && sameCopy(c, request) && c.name === request.name && (!c.user || c.user === username));
  if (!source) throw new DeckError(409, `${request.name} isn't yours on the field, in the graveyard or banished.`);
  const banish = !!request.banish;
  let most = Math.max(0, ...[...String(source.desc || '').matchAll(banish ? BANISH_THEIRS : MILL_THEIRS)].map((m) => {
    const n = WORDS[String(m[1] || m[2]).toLowerCase()] || Number(m[1] || m[2]);
    if (!m[3]) return n;
    const per = parseCount(m[3]);
    return per ? n * countOf(per, { mine: room[meBoard], theirs: room[themBoard], self: source }) : 0;
  }));
  const kin = banish && String(source.desc || '').match(BANISH_UP_TO);
  if (kin) most = Math.max(most, (b.m1 || []).map(on).filter((c) => c && c.exists !== false && !c.set && String(c.name || '').includes(kin[1])).length);
  if (!banish && request.name === 'Poison Chain') most = (b.m1 || []).map(on).filter((c) => c && c.exists !== false && !c.set && String(c.name || '').includes('Iron Chain')).length;
  const n = Math.floor(Number(request.mill));
  if (!most || !(n >= 1) || n > most) throw new DeckError(400, `${request.name} doesn't send that many cards from your opponent's Deck.`);
  if (!theirs) throw new DeckError(409, "Your opponent's Deck isn't ready yet.");
  const milled = theirs.mainDeck.splice(0, n).map(fromDeck);
  const tb = room[themBoard];
  room[themBoard] = banish
    ? { ...tb, banishedZone: [...(tb.banishedZone || []), ...milled], deckCount: theirs.mainDeck.length }
    : { ...tb, graveyard: [...(tb.graveyard || []), ...milled], deckCount: theirs.mainDeck.length };
  const where = banish ? 'banished' : 'sent to the graveyard';
  const text = milled.length ? `${request.name} ${banish ? 'banished' : 'sent'} the top ${milled.length} card${milled.length === 1 ? '' : 's'} of ${them}'s Deck${banish ? '' : ' to the graveyard'}: ${milled.map((c) => c.name).join(', ')}` : `${them}'s Deck is empty (nothing ${where})`;
  room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: request.name, text } };
  return { result: { milled: milled.length } };
}
// "Your opponent draws 1 card" (Destiny HERO - Defender, The Bistro Butcher), "each player draws":
// request { name, id, draw: n }, checked like millTheirs.
// (Heavy Slump: "They shuffle their entire hand into the Deck, then draw 2 cards".)
// (Psi-Impulse: "Then, they draw 3 cards"; Kuraz: "each player can draw 1 card for each of the cards they controlled".)
export const DRAW_THEIRS = /\b(?:your opponent|each player|both players(?: discard \d+ cards?, then)?|they|they shuffle their entire hand into the Deck, then)(?: can)? draws? (\d+|an?|one|two|three) cards?( for each)?/gi;
// The most cards this text lets the other player draw ("for each": as many as 5 times that).
// (Photon Leo, Disturbance Strategy, Mind Wipe: "shuffle their entire hand into the Deck, then they draw the same number of cards".)
const RELOADS = /\b(?:opponent (?:shuffles?|adds?) their (?:entire )?hand (?:in)?to the Deck\b[^.]*?draws? the same number of cards)/i;
// (Fiber Jar: "Each player shuffles all cards from their hand, field, and Graveyard into the Deck, then draws 5 cards.")
const ALL_BACK = /\bEach player shuffles all cards from their hand, field, and (?:Graveyard|GY) into the Deck, then draws (\d+) cards/i;
export const drawsAllowed = (desc) => Math.max(RELOADS.test(desc || '') ? 30 : 0, Number((String(desc || '').match(ALL_BACK) || [])[1]) || 0, ...[...String(desc || '').matchAll(DRAW_THEIRS)].map((m) => (DRAW_WORDS[m[1].toLowerCase()] || Number(m[1])) * (m[2] ? 5 : 1)));
const DRAW_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3 };
function drawTheirs({ room, mine, theirs, username, request }) {
  const meBoard = room.host === username ? 'hostBoard' : 'guestBoard';
  const themBoard = meBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const them = meBoard === 'hostBoard' ? room.opponent : room.host;
  const b = room[meBoard] || {};
  const mineNow = [...(b.m1 || []), ...(b.st || [])].map(on).filter(Boolean).concat(b.graveyard || [], b.banishedZone || [], b.hand || []);
  const source = mineNow.find((c) => c && sameCopy(c, request) && c.name === request.name && (!c.user || c.user === username))
    // Fiber Jar went into the Deck with everything else.
    || ((mine && mine.mainDeck) || []).find((c) => c && c.name === request.name && sameCopy(c, request) && ALL_BACK.test(c.desc || ''));
  if (!source) throw new DeckError(409, `${request.name} isn't yours on the field, in your hand, in the graveyard or banished.`);
  const most = drawsAllowed(source.desc);
  const n = Math.floor(Number(request.draw));
  if (!most || !(n >= 1) || n > most) throw new DeckError(400, `${request.name} doesn't let your opponent draw that many cards.`);
  if (!theirs) throw new DeckError(409, "Your opponent's Deck isn't ready yet.");
  const drawn = theirs.mainDeck.splice(0, n).map(fromDeck);
  const tb = room[themBoard];
  room[themBoard] = { ...tb, hand: [...(tb.hand || []), ...drawn], deckCount: theirs.mainDeck.length };
  const text = drawn.length ? `${request.name}: ${them} drew ${drawn.length === 1 ? 'a card' : `${drawn.length} cards`}` : `${them}'s Deck is empty`;
  room.duel = noteDrew({ ...(room.duel || {}), event: { by: username, kind: 'special', name: request.name, text } }, them, drawn, 'effect');
  return { result: { drawn: drawn.length } };
}
// Declaring a card name: request { name, id, declared }.
//   Gishki Diviner, Archfiend's Oath, Alsei: "declare 1 card name; excavate the top card of your
//   Deck, and if it is the declared card, add it to your hand. Otherwise, send it to the GY"
//   (or "return it to the top of the Deck").
//   Mind Crush: "if that card is in your opponent's hand, they must discard all copies of it,
//   otherwise you discard 1 random card."
export const DECLARE_TOP = /declare 1 card name; (?:excavate|reveal) the top card of your Deck, and if it is the declared card, add it to your hand\. Otherwise, (send it to the (?:GY|Graveyard)|return it to the top of the Deck)/i;
export const DECLARE_HAND = /Declare 1 card name; if that card is in your opponent's hand, they must discard all copies of it, otherwise you discard 1 random card/i;
// Great Phantom Thief: every copy of the declared card, and nothing if there is none.
export const DECLARE_LOOK = /Declare 1 card name; look at your opponent's hand, and if you do, discard all cards with that name in their hand/i;
// D.D. Designator: 1 copy is banished; without one, 1 random card of your own hand is.
export const DECLARE_BANISH = /Declare 1 card name\. Look at your opponent's hand, and if they have the declared card in their hand, remove that 1 card from play\. If they do not have the declared card in their hand, remove 1 random card in your hand from play/i;
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
function declareName({ room, mine, username, request, random }) {
  const meBoard = room.host === username ? 'hostBoard' : 'guestBoard';
  const themBoard = meBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const them = meBoard === 'hostBoard' ? room.opponent : room.host;
  const b = room[meBoard] || {};
  const onField = [...(b.m1 || []), ...(b.st || [])].map(on).filter((c) => c && !c.set);
  const source = onField.concat(b.hand || [], b.graveyard || []).find((c) => c && sameCopy(c, request) && c.name === request.name && (!c.user || c.user === username));
  if (!source) throw new DeckError(409, `${request.name} isn't yours on the field.`);
  const declared = String(request.declared || '').trim().slice(0, 80);
  if (!declared) throw new DeckError(400, 'Declare a card name.');
  const top = DECLARE_TOP.exec(String(source.desc || ''));
  if (top) {
    if (!mine || !mine.mainDeck) throw new DeckError(409, 'Your Deck for this duel has not been dealt yet');
    const card = mine.mainDeck[0];
    let text;
    if (!card) text = `${request.name}: ${username} declared "${declared}", but their Deck is empty`;
    else if (sameName(card.name, declared)) {
      mine.mainDeck.shift();
      room[meBoard] = { ...b, hand: [...(b.hand || []), fromDeck(card)], deckCount: mine.mainDeck.length };
      text = `${request.name}: ${username} declared "${declared}" and excavated ${card.name}, added to their hand`;
    } else if (/send/i.test(top[1])) {
      mine.mainDeck.shift();
      room[meBoard] = { ...b, graveyard: [...(b.graveyard || []), { ...fromDeck(card), ...(room.duel ? { excavated: room.duel.turn } : {}) }], deckCount: mine.mainDeck.length };
      text = `${request.name}: ${username} declared "${declared}" and excavated ${card.name}, sent to the graveyard`;
    } else text = `${request.name}: ${username} declared "${declared}" and revealed ${card.name}, returned to the top of the Deck`;
    room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: request.name, text } };
    return { result: { hit: !!(card && sameName(card.name, declared)), revealed: card ? card.name : null }, mine };
  }
  if (DECLARE_BANISH.test(String(source.desc || '').replace(/\s+/g, ' '))) {
    const tb = room[themBoard] || {};
    const hit = (tb.hand || []).find((c) => c && sameName(c.name, declared));
    const own = (b.hand || []).filter((c) => c && !sameCopy(c, source));
    const lost = hit || (own.length ? own[Math.floor(random() * own.length)] : null);
    const board = hit ? themBoard : meBoard;
    if (lost) room[board] = { ...room[board], hand: (room[board].hand || []).filter((c) => c !== lost), banishedZone: [...(room[board].banishedZone || []), lost] };
    const text = `${request.name}: ${username} declared "${declared}"${hit ? `; it was banished from ${them}'s hand` : `, which wasn't in ${them}'s hand; ${username} banished ${lost ? lost.name : 'nothing (no cards in hand)'} at random`}`;
    room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: request.name, text } };
    return { result: { hit: !!hit } };
  }
  const looks = DECLARE_LOOK.test(String(source.desc || ''));
  if (looks || DECLARE_HAND.test(String(source.desc || ''))) {
    const tb = room[themBoard] || {};
    const hits = (tb.hand || []).filter((c) => c && sameName(c.name, declared));
    let text;
    if (hits.length) {
      room[themBoard] = { ...tb, hand: (tb.hand || []).filter((c) => !hits.includes(c)), graveyard: [...(tb.graveyard || []), ...hits] };
      text = `${request.name}: ${username} declared "${declared}"; ${them} discarded ${hits.length === 1 ? 'it' : `${hits.length} copies`}`;
    } else if (looks) text = `${request.name}: ${username} declared "${declared}", which wasn't in ${them}'s hand`;
    else {
      const hand = [...(b.hand || [])].filter((c) => c && !sameCopy(c, source));
      const lost = hand.length ? hand[Math.floor(random() * hand.length)] : null;
      room[meBoard] = { ...b, hand: (b.hand || []).filter((c) => c !== lost), graveyard: [...(b.graveyard || []), ...(lost ? [lost] : [])] };
      text = `${request.name}: ${username} declared "${declared}", which wasn't in ${them}'s hand; ${username} discarded ${lost ? lost.name : 'nothing (no cards in hand)'} at random`;
    }
    room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: request.name, text } };
    return { result: { hit: hits.length > 0 } };
  }
  throw new DeckError(400, `${request.name} doesn't declare a card name.`);
}
// Cards that look at the top of the other player's Deck, or name a card in it. Asked twice: { name, id,
// theirTop: true } answers with the cards and changes nothing; with `put` it is carried out.
//   ends      put 'top' | 'bottom'          look       they stay as they are (put 'same')
//   order     put: every key, the first to the bottom, the others on top in that order
//   banish    put: the key of the one banished; the others are shuffled into the Deck
//   conscript a monster that can be Normal Summoned/Set goes to your field, anything else to their hand
//   name      { declared }: 1 copy goes from their Deck to their hand, and their Deck is shuffled
export const THEIR_TOP = {
  'Grave Lure': { mode: 'lure' }, "Pharaoh's Treasure": { mode: 'bury' }, 'Parasite Paracide': { mode: 'parasite' },
  'Dragunity Knight - Trident': { mode: 'extra', max: 3 }, 'Xyz Avenger': { mode: 'extra', max: 1 }, 'Contact with the Aquamirror': { n: 2, mode: 'pair' },
  'Success Probability 0%': { mode: 'fusions' }, 'Tri-and-Guess': { mode: 'guess' }, 'Inferno Tempest': { mode: 'purge' },
  'Dark Scorpion - Chick the Yellow': { n: 1, mode: 'ends' },
  'Blizzard Warrior': { n: 1, mode: 'ends' },
  'Diabolos, King of the Abyss': { n: 1, mode: 'ends' },
  'Senri Eye': { n: 1, mode: 'look' },
  'Ancient Telescope': { n: 5, mode: 'look' },
  'Peeking Goblin': { n: 3, mode: 'order', shown: true },
  'Mental Seeker': { n: 3, mode: 'banish', shown: true },
  Conscription: { n: 1, mode: 'conscript', shown: true },
  'Dark Designator': { n: 0, mode: 'name' },
};
function theirTop({ room, mine, theirs, username, request, random }) {
  const rule = Object.prototype.hasOwnProperty.call(THEIR_TOP, request.name) ? THEIR_TOP[request.name] : null;
  if (!rule) throw new DeckError(400, `${request.name} doesn't look at your opponent's Deck.`);
  const meBoard = room.host === username ? 'hostBoard' : 'guestBoard';
  const themBoard = meBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const them = meBoard === 'hostBoard' ? room.opponent : room.host;
  const b = room[meBoard] || {}, tb = room[themBoard] || {};
  const source = [...(b.m1 || []), ...(b.st || [])].map(on).filter((c) => c && c.exists !== false && !c.set).concat(b.graveyard || [], b.banishedZone || []).find((c) => c && sameCopy(c, request) && c.name === request.name);
  if (!source) throw new DeckError(409, `${request.name} isn't yours on the field, in the graveyard or banished.`);
  if (!theirs) throw new DeckError(409, "Your opponent's Deck isn't ready yet.");
  const deck = theirs.mainDeck;
  const said = (text, result = {}) => { room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name: request.name, text } }; return { result: { done: true, ...result } }; };
  if (rule.mode === 'name') {
    const declared = String(request.declared || '').trim().slice(0, 80);
    if (!declared) throw new DeckError(400, 'Declare a card name.');
    const at = deck.findIndex((c) => /Monster/.test(c.type || '') && sameName(c.name, declared));
    if (at < 0) return said(`${username} declared "${declared}", which isn't in ${them}'s Deck`, { hit: false });
    const [got] = deck.splice(at, 1);
    theirs.mainDeck = shuffle(deck, random);
    room[themBoard] = { ...tb, hand: [...(tb.hand || []), fromDeck(got)], deckCount: theirs.mainDeck.length };
    return said(`${username} declared "${got.name}"; 1 went from ${them}'s Deck to their hand`, { hit: true });
  }
  if (rule.mode === 'lure') {
    if (!deck.length) throw new DeckError(409, `${them}'s Deck is empty.`);
    deck[0] = { ...deck[0], lured: true };
    const name = deck[0].name;
    theirs.mainDeck = shuffle(deck, random);
    return said(`${name}, the top card of ${them}'s Deck, was turned face-up and shuffled in`);
  }
  // Parasite Paracide: from its field, or its graveyard once a battle destroyed it.
  if (rule.mode === 'parasite') {
    const without = (list) => (list || []).filter((c) => !(c && sameCopy(c, source)));
    const m1 = (b.m1 || []).map((s) => (on(s) && on(s).exists && sameCopy(on(s), source) ? { card: { defenseMode: false, exists: false } } : s));
    theirs.mainDeck = shuffle([...deck, { ...fromDeck(source), user: source.user || username, parasite: true }], random);
    room[meBoard] = { ...b, m1, graveyard: without(b.graveyard), banishedZone: without(b.banishedZone) };
    room[themBoard] = { ...tb, deckCount: theirs.mainDeck.length };
    return said(`${username} shuffled ${request.name} face-up into ${them}'s Deck`);
  }
  if (rule.mode === 'bury') {
    const at = (b.st || []).findIndex((s) => on(s) && on(s).exists && sameCopy(on(s), source));
    if (at < 0) throw new DeckError(409, `${request.name} isn't on the field.`);
    const st = [...b.st];
    st[at] = { card: { defenseMode: false, exists: false } };
    mine.mainDeck = shuffle([...mine.mainDeck, { ...fromDeck(source), treasure: true }], random);
    room[meBoard] = { ...b, st, deckCount: mine.mainDeck.length };
    return said(`${username} shuffled ${request.name} face-up into their Deck`);
  }
  if (rule.mode === 'extra') {
    const all = theirs.extraDeck;
    if (request.put == null) return { result: { top: [...all] } };
    const picked = [...new Set([].concat(request.put))].map((k) => all.find((c) => copyKey(c) === k));
    if (!picked.length || picked.length > rule.max || picked.includes(undefined)) throw new DeckError(409, "Those cards aren't in that Extra Deck.");
    theirs.extraDeck = all.filter((c) => !picked.includes(c));
    room[themBoard] = { ...tb, graveyard: [...(tb.graveyard || []), ...picked.map(fromDeck)] };
    return said(`${username} looked at ${them}'s Extra Deck; ${picked.map((c) => c.name).join(', ')} went to the graveyard`);
  }
  if (rule.mode === 'fusions') {
    const all = theirs.extraDeck.filter((c) => /Fusion/.test(c.type || ''));
    if (all.length < 2) return said(`${them} doesn't have 2 Fusion Monsters in their Extra Deck`, { hit: false });
    const sent = shuffle([...all], random).slice(0, 2);
    theirs.extraDeck = theirs.extraDeck.filter((c) => !sent.includes(c));
    room[themBoard] = { ...tb, graveyard: [...(tb.graveyard || []), ...sent.map(fromDeck)] };
    return said(`${sent.map((c) => c.name).join(' and ')} went from ${them}'s Extra Deck to the graveyard`, { hit: true });
  }
  if (rule.mode === 'guess') {
    const kind = { Fusion: /Fusion/, Synchro: /Synchro/, Xyz: /XYZ/i }[request.declared];
    if (!kind) throw new DeckError(400, 'Declare Fusion, Synchro or Xyz.');
    if (!mine.extraDeck.length || !theirs.extraDeck.length) return said('Tri-and-Guess did nothing: each player needs an Extra Deck', { hit: false });
    const [a, z] = [mine, theirs].map((d) => d.extraDeck.filter((c) => kind.test(c.type || '')).length);
    const won = a === z ? null : a > z ? meBoard : themBoard;
    if (won) room[won] = { ...room[won], lifePoints: (Number(room[won].lifePoints) || 0) + 3000 };
    return said(`${username} declared ${request.declared}: ${username} has ${a}, ${them} has ${z}${won ? `, so ${a > z ? username : them} gained 3000 LP` : ', so nobody gained LP'}`, { hit: !!won });
  }
  if (rule.mode === 'purge') {
    const isM = (c) => /Monster/.test((c && c.type) || '');
    for (const [name, d] of [[meBoard, mine], [themBoard, theirs]]) {
      const x = room[name], gone = [...d.mainDeck.filter(isM).map(fromDeck), ...(x.graveyard || []).filter(isM)];
      d.mainDeck = shuffle(d.mainDeck.filter((c) => !isM(c)), random);
      room[name] = { ...x, graveyard: (x.graveyard || []).filter((c) => !isM(c)), banishedZone: [...(x.banishedZone || []), ...gone], deckCount: d.mainDeck.length };
    }
    return said("Every monster in both players' Decks and graveyards was banished");
  }
  const top = deck.slice(0, rule.n);
  if (!top.length) throw new DeckError(409, `${them}'s Deck is empty.`);
  const put = request.put;
  if (put == null) return { result: { top } };
  const keys = top.map(copyKey);
  const what = rule.shown ? top.map((c) => c.name).join(', ') : `the top ${top.length === 1 ? 'card' : `${top.length} cards`}`;
  if (rule.mode === 'look') return said(`${username} looked at ${what} of ${them}'s Deck`);
  if (rule.mode === 'ends') {
    if (!['top', 'bottom'].includes(put)) throw new DeckError(400, 'Choose the top or the bottom of the Deck.');
    if (put === 'bottom') deck.push(deck.shift());
    return said(`${username} looked at the top card of ${them}'s Deck and returned it to the ${put}`);
  }
  if (rule.mode === 'pair') {
    if (!['same', 'swap'].includes(put)) throw new DeckError(400, 'Choose the order.');
    if (put === 'swap') deck.splice(0, top.length, ...[...top].reverse());
    return said(`${username} looked at the top ${top.length === 1 ? 'card' : `${top.length} cards`} of ${them}'s Deck and returned ${top.length === 1 ? 'it' : 'them'}`);
  }
  if (rule.mode === 'order') {
    const order = Array.isArray(put) ? put.map((k) => keys.indexOf(k)) : [];
    if (order.length !== top.length || new Set(order).size !== top.length || order.includes(-1)) throw new DeckError(409, "Those aren't the top cards of the Deck.");
    deck.splice(0, top.length, ...order.slice(1).map((i) => top[i]));
    deck.push(top[order[0]]);
    return said(`${them} revealed ${what}; ${top[order[0]].name} went to the bottom of their Deck`);
  }
  if (rule.mode === 'banish') {
    const i = keys.indexOf(put);
    if (i < 0) throw new DeckError(409, "That isn't one of the top cards of the Deck.");
    deck.splice(i, 1);
    theirs.mainDeck = shuffle(deck, random);
    room[themBoard] = { ...tb, banishedZone: [...(tb.banishedZone || []), fromDeck(top[i])], deckCount: theirs.mainDeck.length };
    return said(`${them} revealed ${what}; ${top[i].name} was banished`);
  }
  // Conscription.
  deck.shift();
  const card = fromDeck(top[0]);
  const zone = canConscript(card) ? [1, 2, 3, 4, 5].find((i) => !on((b.m1 || [])[i])) : undefined;
  room[themBoard] = { ...tb, deckCount: deck.length };
  if (zone == null) {
    // No room for the monster: it can't be Summoned, so it goes to the graveyard.
    const pile = canConscript(card) ? 'graveyard' : 'hand';
    room[themBoard][pile] = [...(tb[pile] || []), card];
    return said(`${username} excavated ${card.name}, which went to ${them}'s ${pile}`);
  }
  const m1 = [...b.m1];
  m1[zone] = { ...card, exists: true, set: false, defensePosition: put === 'defense', user: them, specialSummoned: true, summonedFrom: 'deck', ...(room.duel && room.duel.turn ? { summonedTurn: room.duel.turn } : {}) };
  room[meBoard] = { ...b, m1 };
  return said(`${username} excavated ${card.name} and Special Summoned it`);
}
export function applySpecial({ room, mine, theirs, username, request, random = Math.random }) {
  if (request && request.theirTop) return theirTop({ room, mine, theirs, username, request, random });
  if (request && request.mill != null) return millTheirs({ room, theirs, username, request });
  if (request && request.declared != null) return declareName({ room, mine, username, request, random });
  if (request && request.draw != null) return drawTheirs({ room, mine, theirs, username, request });
  const name = request && request.name;
  const special = Object.prototype.hasOwnProperty.call(SPECIAL_CARDS, name) ? SPECIAL_CARDS[name] : null;
  if (!special && !Object.prototype.hasOwnProperty.call(SPECIAL_FLIPS, name)) throw new DeckError(400, `"${name}" has no special effect`);
  const meBoard = room.host === username ? 'hostBoard' : 'guestBoard';
  const themBoard = meBoard === 'hostBoard' ? 'guestBoard' : 'hostBoard';
  const them = meBoard === 'hostBoard' ? room.opponent : room.host;
  // The card must be face-up in your Monster Zone (a Spell: in your Spell & Trap Zone, activated).
  const sourceRow = special && special.zone === 'st' ? 'st' : 'm1';
  const sourceIndex = (room[meBoard][sourceRow] || []).findIndex((slot) => { const c = on(slot); return c && !c.set && c.name === name && (request.id == null || sameCopy(c, request)); });
  const source = sourceIndex >= 0 ? on(room[meBoard][sourceRow][sourceIndex]) : null;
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
        else b.graveyard = [...(b.graveyard || []), { ...fromDeck(c), ...(room.duel ? { excavated: room.duel.turn } : {}) }];
      }
      said.push(`${side.user} shuffled in ${want} and excavated ${excavated.length}, Special Summoning ${summoned.length} face-down`);
    }
    text = said.join('; ');
  } else if (name === 'Magical Merchant') {
    const deck = mine.mainDeck;
    const at = deck.findIndex(isSpellTrap);
    const milled = deck.splice(0, at < 0 ? deck.length : at);
    const b = room[meBoard];
    b.graveyard = [...(b.graveyard || []), ...milled.map((c) => ({ ...fromDeck(c), ...(room.duel ? { excavated: room.duel.turn } : {}) }))];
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
  else if (name === 'Crystal Seer') {
    // The top 2; once the player chose one, it goes to the hand and the other to the bottom.
    const deck = mine.mainDeck;
    const top = deck.slice(0, 2);
    if (!top.length) text = `${username} had no cards in their Deck to excavate`;
    else {
      if (request.choice == null) return { result: { top: top.map(fromDeck) } };
      const i = top.findIndex((c) => c.id === request.choice);
      if (i < 0) throw new DeckError(400, 'Choose one of the 2 excavated cards.');
      deck.splice(0, top.length);
      const [got] = top.splice(i, 1);
      room[meBoard].hand = [...(room[meBoard].hand || []), fromDeck(got)];
      deck.push(...top);
      text = top.length ? `${username} excavated ${got.name} and ${top[0].name}, added ${got.name} to their hand and placed the other on the bottom of their Deck` : `${username} excavated ${got.name} and added it to their hand`;
    }
  }
  else if (special) {
    const out = applySpecialCard({ name, room, mine, theirs, sides, meBoard, username, them, request, random, turn, summon, source });
    if (out.ask) return { result: out.ask };
    text = out.text;
    // A Normal Spell has resolved: to the graveyard.
    if (sourceRow === 'st' && (source.race === 'Normal' || source.race === 'Quick-Play')) {
      const b = room[meBoard];
      b.st = [...b.st];
      const i = b.st.findIndex((slot) => { const c = on(slot); return c && sameCopy(c, source); });
      if (i >= 0) { b.st[i] = emptySlot(); b.graveyard = [...(b.graveyard || []), offField(source)]; }
    }
  }
  room.duel = { ...(room.duel || {}), event: { by: username, kind: 'special', name, text } };
  result.text = text;
  return { result };
}

// The cards in SPECIAL_CARDS. Returns { text } once done, or { ask } (and changes nothing) when the
// screen has to choose first.
function applySpecialCard({ name, room, mine, sides, meBoard, username, them, request, random, turn, summon, source }) {
  const b = room[meBoard];
  const deck = mine.mainDeck;
  const names = (list) => list.map((c) => c.name).join(', ') || 'nothing';
  const toGrave = (list) => { b.graveyard = [...(b.graveyard || []), ...list.map(fromDeck)]; };
  // Excavate until a monster that can be Normal Summoned/Set: [the others before it, the monster].
  const excavate = () => {
    const at = deck.findIndex(normalSummonable);
    const before = deck.splice(0, at < 0 ? deck.length : at);
    const [monster] = at < 0 ? [null] : deck.splice(0, 1);
    return [before, monster];
  };

  // ---- each player, and your opponent's hand, field and Deck ----
  const theirSide = sides[1];
  const tb = room[theirSide.board];
  const ownerOf = (c, fallback) => sides.find((s) => s.user === c.user) || fallback;
  const banishTo = (side, list) => { const ob = room[side.board]; ob.banishedZone = [...(ob.banishedZone || []), ...list.map(offField)]; };
  const graveTo = (side, list) => { const ob = room[side.board]; ob.graveyard = [...(ob.graveyard || []), ...list.map(offField)]; };
  const randomFromHand = (sb) => {
    const hand = [...(sb.hand || [])];
    if (!hand.length) return null;
    const [c] = hand.splice(Math.floor(random() * hand.length), 1);
    sb.hand = hand;
    return c;
  };
  // A card leaving a zone of side's board: the zone is emptied, its Xyz Materials go to the graveyard.
  const takeFrom = (side, row, index) => {
    const sb = room[side.board];
    const c = on((sb[row] || [])[index]);
    if (!c) return null;
    sb[row] = [...sb[row]];
    sb[row][index] = emptySlot();
    if (c.xyzMaterials && c.xyzMaterials.length) graveTo(ownerOf(c, side), c.xyzMaterials);
    return c;
  };
  const draw = (side, n) => { const sb = room[side.board]; sb.hand = [...(sb.hand || []), ...side.deck.mainDeck.splice(0, n).map(fromDeck)]; };
  const justSummoned = () => { if (source.summonedTurn !== turn) throw new DeckError(409, `Only right after ${name} is Summoned.`); };

  if (name === 'Dark World Dealings' || name === 'Hand Destruction') {
    // Dealings: both draw (the first request), then both discard 1 (request.mine, request.theirs:
    // the ids each player chose; a missing choice is made at random). Hand Destruction: both send
    // 2, then both draw 2, in one request.
    const n = name === 'Hand Destruction' ? 2 : 1;
    const drawFirst = name === 'Dark World Dealings';
    if (drawFirst && request.step !== 'discard') {
      for (const side of sides) draw(side, 1);
      room.duel = { ...(room.duel || {}), handSwap: { by: username, id: source.id, turn } };
      return { ask: { hand: b.hand } };
    }
    if (drawFirst) {
      const pending = room.duel && room.duel.handSwap;
      if (!pending || pending.by !== username || !sameCopy(pending, source) || pending.turn !== turn) throw new DeckError(409, 'Draw first.');
      room.duel = { ...room.duel, handSwap: null };
    }
    const said = [];
    for (const [side, ids] of [[sides[0], request.mine], [sides[1], request.theirs]]) {
      const sb = room[side.board];
      const hand = [...(sb.hand || [])];
      const k = Math.min(n, hand.length);
      const chosen = [];
      for (const id of Array.isArray(ids) ? ids : []) {
        const i = hand.findIndex((c) => c && c.id === id);
        if (i >= 0 && chosen.length < k) chosen.push(...hand.splice(i, 1));
      }
      while (chosen.length < k) chosen.push(...hand.splice(Math.floor(random() * hand.length), 1));
      sb.hand = hand;
      graveTo(side, chosen);
      said.push(`${side.user} ${drawFirst ? 'discarded' : 'sent'} ${names(chosen)}`);
    }
    if (!drawFirst) for (const side of sides) draw(side, n);
    return { text: `${said.join('; ')}${drawFirst ? '' : `; then each player drew ${n}`}` };
  }
  if (name === 'Double Summon') {
    room.duel = { ...(room.duel || {}), extraNormal: { user: username, turn } };
    return { text: `${username} can Normal Summon or Set twice this turn` };
  }
  if (name === 'Reckless Greed') {
    draw(sides[0], 2);
    // Your next 2 Draw Phases: your next two turns.
    const next = room.duel && room.duel.turnPlayer === username ? turn + 2 : turn + 1;
    room.duel = { ...(room.duel || {}), skipDraws: [...((room.duel && room.duel.skipDraws) || []).filter((x) => x && x.turns.some((t) => t >= turn)), { user: username, turns: [next, next + 2] }] };
    return { text: `${username} drew 2 cards and skips their next 2 Draw Phases` };
  }
  if (name === 'Magical Mallet') {
    const ids = new Set(Array.isArray(request.choice) ? request.choice : []);
    const back = (b.hand || []).filter((c) => c && ids.has(c.id));
    b.hand = (b.hand || []).filter((c) => !(c && ids.has(c.id)));
    mine.mainDeck = shuffle([...mine.mainDeck, ...back.map(fromDeck)], random);
    sides[0].deck = mine;
    draw(sides[0], back.length);
    return { text: `${username} shuffled ${back.length} card${back.length === 1 ? '' : 's'} into their Deck and drew ${back.length}` };
  }
  if (name === 'Into the Void') {
    if ((b.hand || []).length < 3) throw new DeckError(409, 'You need 3 or more cards in your hand.');
    draw(sides[0], 1);
    room.duel = { ...(room.duel || {}), endDiscard: [...((room.duel && room.duel.endDiscard) || []).filter((x) => x && x.turn >= turn), { user: username, turn }] };
    return { text: `${username} drew 1 card, and discards their whole hand in this End Phase` };
  }
  if (name === 'One Day of Peace') {
    for (const side of sides) draw(side, 1);
    room.duel = { ...(room.duel || {}), noDamage: [...((room.duel && room.duel.noDamage) || []).filter((x) => x && x.until >= turn), ...sides.map((s) => ({ user: s.user, until: turn + 1, name }))] };
    return { text: `each player drew 1 card; neither player takes damage until the end of ${them}'s next turn` };
  }
  if (name === 'Nobleman of Extermination') {
    const pick = request.choice || {};
    const side = pick.board === 'mine' ? sides[0] : theirSide;
    const target = on(((room[side.board] || {}).st || [])[pick.index]);
    if (!target || !target.set || sameCopy(target, source)) throw new DeckError(400, 'Choose a face-down Spell or Trap Card.');
    takeFrom(side, 'st', pick.index);
    banishTo(ownerOf(target, side), [target]);
    if (!/Trap/.test(target.type || '')) return { text: `${target.name} was destroyed and banished` };
    const said = [];
    for (const s of sides) {
      const gone = s.deck.mainDeck.filter((c) => c.name === target.name);
      s.deck.mainDeck = s.deck.mainDeck.filter((c) => c.name !== target.name);
      banishTo(s, gone);
      said.push(`${s.user} banished ${gone.length} from their Deck`);
    }
    return { text: `${target.name} was destroyed and banished; it's a Trap, so ${said.join(' and ')}` };
  }
  if (name === 'Artifact Durendal') {
    const at = (b.m1 || []).findIndex((slot) => { const c = on(slot); return c && sameCopy(c, source); });
    const mats = [...(source.xyzMaterials || [])];
    if (!mats.length) throw new DeckError(409, `${name} has no material to detach.`);
    const [gone] = mats.splice(0, 1);
    b.m1 = b.m1.map((slot, i) => (i === at ? { ...source, xyzMaterials: mats } : slot));
    graveTo(ownerOf(gone, sides[0]), [gone]);
    const said = [];
    for (const side of sides) {
      const sb = room[side.board];
      const hand = (sb.hand || []).filter(Boolean);
      if (!hand.length) continue;
      sb.hand = [];
      side.deck.mainDeck = shuffle([...side.deck.mainDeck, ...hand.map(fromDeck)], random);
      draw(side, hand.length);
      said.push(`${side.user} shuffled ${hand.length} card${hand.length === 1 ? '' : 's'} into their Deck and drew ${hand.length}`);
    }
    return { text: said.join('; ') || 'neither player had cards in their hand' };
  }
  if (name === 'Nobleman of Crossout') {
    const pick = request.choice || {};
    const side = pick.board === 'mine' ? sides[0] : theirSide;
    const target = on(((room[side.board] || {}).m1 || [])[pick.index]);
    if (!target || !target.set) throw new DeckError(400, 'Choose a face-down monster.');
    takeFrom(side, 'm1', pick.index);
    const owner = ownerOf(target, side);
    banishTo(owner, [target]);
    const flip = /Flip/i.test(target.type || '') || /(?:^|\n)FLIP:/.test(target.desc || '');
    if (!flip) return { text: `${target.name} was destroyed and banished` };
    const said = [];
    for (const s of sides) {
      const gone = s.deck.mainDeck.filter((c) => c.name === target.name);
      s.deck.mainDeck = s.deck.mainDeck.filter((c) => c.name !== target.name);
      banishTo(s, gone);
      said.push(`${s.user} banished ${gone.length} from their Deck`);
    }
    return { text: `${target.name} was destroyed and banished; it's a Flip monster, so ${said.join(' and ')}` };
  }
  if (name === 'Trishula, Dragon of the Ice Barrier') {
    justSummoned();
    const said = [];
    if (request.hand) { const c = randomFromHand(tb); if (c) { banishTo(theirSide, [c]); said.push(`${c.name} from ${them}'s hand`); } }
    const f = request.field;
    if (f && (f.row === 'm1' || f.row === 'st')) { const c = takeFrom(theirSide, f.row, f.index); if (c) { banishTo(ownerOf(c, theirSide), [c]); said.push(`${c.set ? 'a face-down card' : c.name} from the field`); } }
    if (request.gy != null) {
      const i = (tb.graveyard || []).findIndex((c) => c && c.id === request.gy);
      if (i >= 0) { const gy = [...tb.graveyard]; const [c] = gy.splice(i, 1); tb.graveyard = gy; banishTo(theirSide, [c]); said.push(`${c.name} from the graveyard`); }
    }
    return { text: said.length ? `banished ${said.join(', ')}` : 'banished nothing' };
  }
  if (name === 'Thestalos the Firestorm Monarch') {
    justSummoned();
    const c = randomFromHand(tb);
    if (!c) return { text: `${them} had no cards in their hand` };
    graveTo(theirSide, [c]);
    if (!isMonster(c)) return { text: `${them} discarded ${c.name} at random` };
    const damage = level(c) * 100;
    const peace = room.duel && Array.isArray(room.duel.noDamage) && room.duel.noDamage.some((x) => x && x.user === them && turn <= x.until);
    if (!peace) tb.lifePoints = Math.max(0, (Number(tb.lifePoints) || 0) - damage);
    return { text: `${them} discarded ${c.name} at random${peace ? '' : `, and took ${damage} damage`}` };
  }
  if (Object.prototype.hasOwnProperty.call(VIRUSES, name)) {
    // The Tribute (request.choice), then the cards it looks at: their hand and field now, and for
    // two of them what they draw until the end of their 3rd turn (duel.viruses, duelDecks.js).
    const tribute = virusTributes(name, b).find((x) => x.c.id === request.choice);
    if (!tribute) throw new DeckError(400, 'Choose a DARK monster to Tribute that fits the cost.');
    takeFrom(sides[0], 'm1', tribute.index);
    graveTo(ownerOf(tribute.c, sides[0]), [tribute.c]);
    const kind = name === 'Eradicator Epidemic Virus' ? (request.declare === 'trap' ? 'trap' : request.declare === 'spell' ? 'spell' : null) : VIRUSES[name];
    if (!kind) throw new DeckError(400, 'Declare Spell or Trap.');
    const rows = kind === 'spell' || kind === 'trap' ? ['st'] : ['m1'];
    const hit = [];
    for (const row of rows) (tb[row] || []).forEach((slot, i) => { const c = on(slot); if (c && virusHits(kind, c)) { takeFrom(theirSide, row, i); graveTo(ownerOf(c, theirSide), [c]); hit.push(c); } });
    const seen = [...(tb.hand || [])];
    const fromHand = seen.filter((c) => virusHits(kind, c));
    tb.hand = seen.filter((c) => !virusHits(kind, c));
    graveTo(theirSide, fromHand);
    const duel = room.duel || {};
    const extra = {};
    if (name === 'Crush Card Virus') extra.noDamage = [...(duel.noDamage || []).filter((x) => x && x.until >= turn), { user: them, until: turn + 1, name }];
    else extra.viruses = [...(duel.viruses || []).filter((x) => x && x.until >= turn), { user: them, kind, until: turn + (duel.turnPlayer === them ? 6 : 5), name }];
    room.duel = { ...duel, ...extra };
    const what = { spell: 'Spells', trap: 'Traps', strong: 'monsters with 1500 or more ATK', weak: 'monsters with 1500 or less ATK' }[kind];
    return { text: `${username} Tributed ${tribute.c.name} and looked at ${them}'s hand (${names(seen)}): destroyed ${names([...hit, ...fromHand])} (${what})${name === 'Crush Card Virus' ? `; ${them} takes no damage until the end of the next turn` : `, and the ${what} they draw until the end of their 3rd turn are destroyed too`}` };
  }

  if (name === 'Pot of Duality') {
    const top = deck.slice(0, 3);
    if (request.choice == null) return { ask: { top: top.map(fromDeck) } };
    const i = top.findIndex((c) => c.id === request.choice);
    if (i < 0) throw new DeckError(400, 'Choose one of the 3 excavated cards.');
    deck.splice(0, top.length);
    const [got] = top.splice(i, 1);
    b.hand = [...(b.hand || []), fromDeck(got)];
    mine.mainDeck = shuffle([...deck, ...top], random);
    return { text: `${username} excavated ${names([got, ...top])}, added ${got.name} to their hand and shuffled the rest into their Deck` };
  }
  if (name === 'Exchange of the Spirit') {
    if ((room.duel.exchanged || []).includes(username)) throw new DeckError(409, 'You can only activate 1 "Exchange of the Spirit" per Duel.');
    for (const side of sides) if ((room[side.board].graveyard || []).length < 15) throw new DeckError(409, 'Both players need 15 or more cards in their graveyards.');
    const lp = Number(b.lifePoints);
    if (!(lp >= 1000)) throw new DeckError(409, 'You need 1000 Life Points.');
    b.lifePoints = lp - 1000;
    for (const side of sides) {
      const sb = room[side.board], old = side.deck.mainDeck, back = (sb.graveyard || []).map(offField);
      const extra = (c) => /Fusion|Synchro|Xyz/i.test(c.type || '');
      side.deck.mainDeck = shuffle(back.filter((c) => !extra(c)), random);
      side.deck.extraDeck = [...side.deck.extraDeck, ...back.filter(extra)];
      sb.graveyard = old.map(fromDeck);
    }
    // graveSwap: these cards weren't sent to the graveyard, so nothing that waits for that happens.
    room.duel = { ...room.duel, exchanged: [...(room.duel.exchanged || []), username], graveSwap: (Number(room.duel.graveSwap) || 0) + 1, used: [...(room.duel.used || []), useEntry(room.duel, username, source, specialCardEffect(source), null)] };
    return { text: `${username} paid 1000 LP: each player swapped the cards in their graveyard with the cards in their Deck` };
  }
  if (name === 'Card Destruction') {
    const said = [];
    for (const side of sides) {
      const sb = room[side.board];
      const n = (sb.hand || []).length;
      sb.graveyard = [...(sb.graveyard || []), ...(sb.hand || []).map(offField)];
      sb.hand = side.deck.mainDeck.splice(0, n).map(fromDeck);
      said.push(`${side.user} discarded ${n} and drew ${sb.hand.length}`);
    }
    return { text: said.join('; ') };
  }
  if (name === 'Allure of Darkness' || name === 'Common Charity') {
    const fits = (c) => (name === 'Common Charity' ? /Normal/.test(c.type || '') && /Monster/.test(c.type || '') : /Monster/.test(c.type || '') && c.attribute === 'DARK');
    const what = name === 'Common Charity' ? 'Normal Monster' : 'DARK monster';
    // Two requests: the draw (request.step absent), then the DARK monster to banish (request.choice).
    const pending = room.duel && room.duel.allure;
    if (request.step !== 'banish') {
      const drawn = deck.splice(0, 2);
      b.hand = [...(b.hand || []), ...drawn.map(fromDeck)];
      const dark = b.hand.filter(fits);
      if (!dark.length) {
        const sent = b.hand;
        b.graveyard = [...(b.graveyard || []), ...sent.map(offField)];
        b.hand = [];
        return { text: `${username} drew ${drawn.length} cards, had no ${what}, and sent their hand (${names(sent)}) to the graveyard` };
      }
      room.duel = { ...(room.duel || {}), allure: { by: username, id: source.id, turn } };
      return { ask: { drawn: drawn.map(fromDeck), options: dark } };
    }
    if (!pending || pending.by !== username) throw new DeckError(409, 'Draw first.');
    const i = (b.hand || []).findIndex((c) => c.id === request.choice && fits(c));
    if (i < 0) throw new DeckError(400, `Choose a ${what} in your hand.`);
    const [gone] = b.hand.splice(i, 1);
    b.hand = [...b.hand];
    b.banishedZone = [...(b.banishedZone || []), offField(gone)];
    room.duel = { ...room.duel, allure: null };
    return { text: `${username} drew 2 cards and banished ${gone.name}` };
  }
  if (name === 'Monster Gate' || name === 'Reasoning') {
    if (name === 'Monster Gate') {
      // The Tribute: request.choice, one of your monsters.
      const i = (b.m1 || []).findIndex((slot) => { const c = on(slot); return c && c.id === request.choice; });
      if (i < 0) return { ask: { tribute: true } };
      const t = on(b.m1[i]);
      b.m1 = [...b.m1];
      b.m1[i] = emptySlot();
      const owner = sides.find((x) => x.user === t.user) || sides[0];
      if (!isToken(t)) room[owner.board].graveyard = [...(room[owner.board].graveyard || []), offField(t)];
    }
    const declared = name === 'Reasoning' ? Number(request.level) : null;
    if (name === 'Reasoning' && !(declared >= 1 && declared <= 12)) throw new DeckError(400, 'Your opponent declares a Level from 1 to 12 first.');
    const [before, monster] = excavate();
    if (!monster) { toGrave(before); return { text: `${username} excavated their whole Deck (${before.length} cards) without a monster that can be Normal Summoned` }; }
    if (declared != null && level(monster) === declared) {
      toGrave([...before, monster]);
      return { text: `${them} declared Level ${declared}; ${username} excavated ${before.length + 1} card${before.length ? 's' : ''} to ${monster.name} (Level ${level(monster)}) and sent them all to the graveyard` };
    }
    toGrave(before);
    const mine0 = sides[0];
    const placed = summon(mine0, monster, false);
    if (!placed) toGrave([monster]);
    else { const zone = b.m1.findIndex((slot) => { const c = on(slot); return c && sameCopy(c, monster); }); if (zone >= 0 && turn) b.m1[zone] = { ...b.m1[zone], summonedTurn: turn }; }
    return { text: `${declared != null ? `${them} declared Level ${declared}; ` : ''}${username} excavated ${before.length + 1} card${before.length ? 's' : ''} and ${placed ? `Special Summoned ${monster.name}` : `had no room for ${monster.name}`}; the rest went to the graveyard` };
  }
  if (name === INFERNO) {
    // When it can be used: shared/inferno.js. request.theirs: { index, id }, the monster your
    // opponent picked (one at random if they didn't). Its condition was checked when it was
    // activated; if it was answered and the monsters have moved since, as many as possible.
    const moment = claimedMoment(room, meBoard, source.id);
    if (!moment) throw new DeckError(409, infernoProblem(room, meBoard) || 'It can only be activated right after exactly 1 monster is Special Summoned to your field.');
    const theirFaceUp = faceUpMonsters(room, theirSide.board);
    const picked = request.theirs && theirFaceUp.find((x) => x.index === request.theirs.index && sameCopy(x.card, request.theirs));
    const theirMonster = picked || (theirFaceUp.length ? theirFaceUp[Math.floor(random() * theirFaceUp.length)] : null);
    const myNames = momentNames(room, meBoard), theirNames = theirMonster ? namesNow(theirMonster.card) : [];
    room.duel = { ...(room.duel || {}), summonMoment: null };
    const freeOf = (sb) => (sb.m1 || []).findIndex((slot, i) => i >= 1 && i <= 5 && !on(slot));
    const callCopies = (side, names) => {
      const sb = room[side.board];
      const placed = [];
      const take = (list, inGrave = false) => {
        const kept = [];
        for (const c of list || []) {
          if (summonableCopy(c, names, inGrave) && freeOf(sb) >= 0) {
            const zone = freeOf(sb);
            sb.m1 = [...sb.m1];
            sb.m1[zone] = { ...fromDeck(c), exists: true, set: false, defensePosition: false, user: side.user, specialSummoned: true, ...(turn ? { summonedTurn: turn } : {}) };
            placed.push(c);
          } else kept.push(c);
        }
        return kept;
      };
      sb.hand = take(sb.hand);
      const before = placed.length;
      const deckLeft = take(side.deck.mainDeck);
      side.deck.mainDeck = placed.length > before ? shuffle(deckLeft, random) : deckLeft;
      sb.graveyard = take(sb.graveyard, true);
      return placed;
    };
    const ours = callCopies(sides[0], myNames);
    const theirsPlaced = theirMonster ? callCopies(theirSide, theirNames) : [];
    const said = (who, list, n) => (list.length ? `${who} Special Summoned ${list.length} more ${n}` : `${who} had no more ${n} to Special Summon`);
    return { text: `${said(username, ours, myNames[0])}; ${theirMonster ? `${them} chose ${theirMonster.card.name}: ${said(them, theirsPlaced, theirNames[0])}` : `${them} had no face-up monster`}` };
  }
  if (name === 'Elemental HERO Prisma') {
    const fusion = mine.extraDeck.find((c) => c.id === request.fusionId);
    if (!fusion) throw new DeckError(400, 'Reveal a Fusion Monster from your Extra Deck.');
    const listed = namedMaterials(fusion);
    if (!listed.includes(request.choice)) throw new DeckError(400, `${request.choice} isn't listed on ${fusion.name}.`);
    const i = deck.findIndex((c) => c.name === request.choice && /Monster/.test(c.type || ''));
    if (i < 0) throw new DeckError(400, `There's no ${request.choice} in your Deck.`);
    const [sent] = deck.splice(i, 1);
    toGrave([sent]);
    const at = b.m1.findIndex((slot) => { const c = on(slot); return c && sameCopy(c, source); });
    if (at >= 0) { b.m1 = [...b.m1]; b.m1[at] = { ...on(b.m1[at]), nameAs: sent.name, nameAsTurn: turn }; }
    return { text: `${username} revealed ${fusion.name} and sent ${sent.name} from their Deck to the graveyard: Elemental HERO Prisma is treated as ${sent.name} until the End Phase` };
  }
  throw new DeckError(400, `"${name}" has no special effect`);
}
