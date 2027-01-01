// What a finished duel says about each player, for their stats, rivals and badges.
//
// finishedDuels keeps only the latest duels, with Decks and hands. A record is small and is never
// deleted: { at, startedAt, turns, host, guest, winner, how, bot, match, players: { name: facts } }.
// The totals are added up from the records each time they're asked for, so a stat or badge thought
// of later also counts the duels already played. Not served by the /db API (server.js COLLECTIONS).
//
// facts, collected as the duel is played (recordDuel in finishedDuels.js):
//   cards      { name: times Summoned or activated }, never a card that was only Set
//   summons    { fusion, ritual, synchro, xyz }: how many of those monsters
//   extra      how many monsters they Summoned from their Extra Deck (summons also counts one
//              brought back from a graveyard); not in the oldest records
//   chain      the most links in a Chain this player had a link in
//   types      { Type: how many } of the monsters in their Main Deck; not in the oldest records
//   bigHit     the most damage they did at once
//   bigTurn    the most damage they did in one turn
//   lowest     their lowest Life Points
import { AGREED } from './duel.js';
import { linksOf } from '../shared/chain-links.js';
import { sameCopy } from '../shared/copies.js';

export const RECORDS = 'duelRecords';
const MAX_CARDS = 200;
const BOARDS = ['hostBoard', 'guestBoard'];
const KINDS = ['fusion', 'ritual', 'synchro', 'xyz'];
const NAMELESS = new Set(['a Token', 'a card', 'a monster']);

const cardIn = (slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && c.exists ? c : null; };
// A card nobody could see before: with a Fusion, Synchro or Xyz Monster, that's the Extra Deck.
const wasOut = (room, card) => BOARDS.some((key) => {
  const board = (room && room[key]) || {};
  return ['m1', 'st', 'hand', 'graveyard', 'banished', 'banishedZone'].some((zone) => Array.isArray(board[zone]) && board[zone].some((slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && sameCopy(c, card); }));
});
const points = (board) => (board && Number.isFinite(board.lifePoints) ? board.lifePoints : null);
export const newFacts = () => ({ cards: {}, summons: {}, extra: 0, chain: 0, bigHit: 0, bigTurn: 0, lowest: null });

// The cards one player Summoned or activated, read from the log lines a write added (duel.js writes them).
export function playedCards(name, texts) {
  const summoned = [], activated = new Set();
  for (const text of texts) {
    if (typeof text !== 'string' || !text.startsWith(`${name} `) || !text.endsWith('.')) continue;
    const said = text.slice(name.length + 1, -1);
    let m;
    if ((m = said.match(/^(?:Flip Summoned|Xyz Summoned|summoned) (.+?)(?: in Defense Position)?$/))) summoned.push(m[1]);
    else if ((m = said.match(/^activated (.+)$/)) || (m = said.match(/^used (.+) (?:from their hand|from their graveyard|while it was banished|on the field)$/))) activated.add(m[1]);
  }
  return { summoned: summoned.filter((n) => !NAMELESS.has(n)), activated: [...activated].filter((n) => !NAMELESS.has(n)) };
}

// Damage, not Life Points paid: the other player's phone wrote it, or the write settled a battle
// (the defender's phone does that). An attack a card stopped wasn't settled: that may be a cost.
function wasDamage(owner, writer, previous, next, texts) {
  if (writer && writer !== owner) return true;
  const attack = previous.duel && previous.duel.pendingAttack;
  return !!(attack && !(next.duel && next.duel.pendingAttack)) && !texts.some((t) => / stopped the attack\.$|^The attack ended: /.test(t));
}

// The facts so far, with this room write added. all: { players: { name: facts }, hit, back }.
// writer: the player whose phone wrote it. pending: the Chain as that phone sent it, since the
// rules resolve one nobody can respond to before the write is saved.
export function addFacts(all, previous, next, lines, { writer = null, pending = null } = {}) {
  const names = [next.host, next.opponent];
  // "took back their last move": as it was before the last write that changed anything.
  if (all && all.back && lines.some((e) => /^\S.* took back their last move\.$/.test(e.text))) return { ...all.back, back: null };
  const before = all || { players: Object.fromEntries(names.map((n) => [n, newFacts()])), hit: null };
  const { back, ...kept } = before;
  const now = structuredClone(kept);
  const texts = lines.map((e) => e.text);
  BOARDS.forEach((key, i) => {
    const name = names[i], other = names[1 - i];
    const facts = now.players[name] || (now.players[name] = newFacts());
    const foe = now.players[other] || (now.players[other] = newFacts());
    const board = next[key] || {};
    const played = playedCards(name, texts);
    for (const card of [...played.summoned, ...played.activated]) {
      if (Object.hasOwn(facts.cards, card)) facts.cards[card] += 1;
      else if (Object.keys(facts.cards).length < MAX_CARDS) facts.cards[card] = 1;
    }
    for (const card of played.summoned) {
      const there = (board.m1 || []).map(cardIn).find((c) => c && c.name === card);
      const kind = there && KINDS.find((k) => new RegExp(k, 'i').test(there.type || ''));
      if (kind) facts.summons[kind] = (facts.summons[kind] || 0) + 1;
      if (kind && kind !== 'ritual' && Number.isFinite(facts.extra) && !wasOut(previous, there)) facts.extra += 1;
    }
    const lp = points(board), had = previous && previous.duel && previous.duel.startedAt === next.duel.startedAt ? points(previous[key]) : null;
    if (lp !== null && (facts.lowest === null || lp < facts.lowest)) facts.lowest = lp;
    if (had !== null && lp !== null && lp < had && wasDamage(name, writer, previous, next, texts)) {
      const { turn } = next.duel, lost = had - Math.max(0, lp);
      const hit = now.hit && now.hit.turn === turn ? now.hit : { turn };
      hit[other] = (hit[other] || 0) + lost;
      now.hit = hit;
      foe.bigHit = Math.max(foe.bigHit, lost);
      foe.bigTurn = Math.max(foe.bigTurn, hit[other]);
    }
  });
  const links = [linksOf(next.duel.pendingActivation), linksOf(pending)].sort((a, b) => b.length - a.length)[0];
  for (const name of new Set(links.map((l) => l && l.by))) if (now.players[name]) now.players[name].chain = Math.max(now.players[name].chain, links.length);
  if (JSON.stringify(now) === JSON.stringify(kept)) return before;
  return { ...now, back: kept };
}

// How it was won, in one word.
export function howItEnded(duel) {
  const { result } = duel;
  if (!result.winner) return result.reason === AGREED ? 'agreed' : 'draw';
  if (duel.surrender) return 'surrender';
  if (duel.deckOut) return 'deck';
  if (/Exodia/.test(result.reason)) return 'exodia';
  if (/Life Points reached 0/.test(result.reason)) return 'life';
  return 'card';
}

export function monsterTypes(cards) {
  const types = {};
  for (const c of Array.isArray(cards) ? cards : []) if (c && /Monster/.test(c.type || '') && typeof c.race === 'string') types[c.race] = (types[c.race] || 0) + Math.max(1, Math.min(3, Number(c.quantity) || 1));
  return types;
}

// deckOf(name) is that player's Deck name, or null; typesOf(name) its monsters' Types. isBot(name): the practice bot.
export function recordOf(room, all, { startedAt, at, deckOf = () => null, typesOf = () => null, isBot = () => false }) {
  const { duel, match } = room;
  const names = [room.host, room.opponent];
  const end = Object.fromEntries(names.map((n, i) => [n, points(room[BOARDS[i]])]));
  return {
    at, startedAt, turns: duel.turn, first: duel.firstPlayer || null, host: names[0], guest: names[1],
    winner: duel.result.winner || null, how: howItEnded(duel), bot: names.some(isBot),
    match: match ? { over: !!match.over, winner: match.winner || null, wins: { [names[0]]: match.wins.host, [names[1]]: match.wins.guest } } : null,
    players: Object.fromEntries(names.map((n) => [n, { ...((all && all.players[n]) || newFacts()), end: end[n], deck: deckOf(n), types: typesOf(n) }])),
  };
}
