// Chains, for the boards made with `chains: true` (Unit 5). A card is activated or an attack is
// declared, the other player may answer, that can be answered too, and then the links resolve from the
// last to the first. Only one player is asked at a time: whoever didn't add the last link.
//
// A state: { board, event, chain }
//   event: { type: 'card' }, { type: 'attack', from, to } or, in the rematch, { type: 'summon', zone }
//   chain: links { by: 'you' | 'vex', k, zone, target, on }. target: { side, zone }. on: the link a
//     Counter Trap answers. negated: it does nothing when it resolves
// The rematch (rematch.js, `duel: true` on its board) uses the same rules for both turns: 'you' is then whoever's
// turn it is, and foeHand is a list of cards.
// A used card lies face-up ({ k, up: true }) in its zone until the Chain has resolved.
import { atkOf, CARDS, lose, targetsFor } from './engine.js';

const other = (who) => (who === 'you' ? 'vex' : 'you');
const ROWS = { you: { mine: 'mine', back: 'back' }, vex: { mine: 'foe', back: 'foeBack' } };
const has = (zones) => zones.some(Boolean);
const copy = (b) => ({ ...b, mine: [...b.mine], foe: [...b.foe], back: [...b.back], foeBack: [...b.foeBack], hand: [...b.hand], ...(Array.isArray(b.foeHand) && { foeHand: [...b.foeHand] }) });
const size = (hand) => (Array.isArray(hand) ? hand.length : hand);

// 1: Normal and Equip Spells. 2: Quick-Play Spells and other Traps. 3: Counter Traps.
export const speedOf = (k) => (CARDS[k].kind === 'Counter Trap' ? 3 : ['Quick-Play', 'Trap'].includes(CARDS[k].sort) ? 2 : 1);
export const isTrap = (k) => CARDS[k].sort === 'Trap';
// It has to stay on the field to work, so destroying it is enough.
const staysOn = (k) => CARDS[k].kind === 'Continuous Trap';
const COST = 1000; // Seven Tools of the Bandit

const link = (by, k, zone, more = {}) => ({ by, k, zone, target: null, on: null, ...more });
const faceUp = (board, by, zone, k) => { board[ROWS[by].back][zone] = { k, fresh: false, up: true }; };

// What starts it: your Spell or Trap, your attack, or a card of Vex's ({ type: 'answer', card }).
export function openChain(before, move) {
  const board = copy(before);
  if (move.type === 'attack') return { board, event: { type: 'attack', from: move.from, to: move.to }, chain: [] };
  if (move.type === 'answer') {
    const set = board.foeBack.findIndex((m) => m && m.k === move.card);
    const zone = set >= 0 ? set : board.foeBack.findIndex((m, z) => !m && z >= 2);
    faceUp(board, 'vex', zone, move.card);
    return { board, event: { type: 'card' }, chain: [link('vex', move.card, zone)] };
  }
  const k = move.type === 'cast' ? move.card : board.back[move.zone].k;
  const target = move.target || targetsFor(before, k)?.[0] || null;
  if (move.type === 'cast') board.hand.splice(board.hand.indexOf(k), 1);
  faceUp(board, 'you', move.zone, k);
  return { board, event: { type: 'card' }, chain: [link('you', k, move.zone, { target })] };
}

export const askedNow = ({ chain }) => (chain.length ? other(chain.at(-1).by) : 'vex');

// The link this card would make, or null when it isn't its moment. Speed is checked in repliesOf.
function linkFor({ board, event, chain }, by, k, zone, hand) {
  const last = chain.at(-1), at = chain.length - 1, foe = other(by);
  const his = board[ROWS[foe].mine], up = (side) => board[side].map((m, z) => (m && m.pos !== 'set' ? { side, zone: z } : null)).filter(Boolean);
  if (k === 'jammer') return last && last.by === foe && !isTrap(last.k) && (by === 'you' ? hand > 0 : size(board.foeHand) > 0) ? link(by, k, zone, { on: at }) : null;
  if (k === 'tools') return last && last.by === foe && isTrap(last.k) && board[by] > COST ? link(by, k, zone, { on: at }) : null;
  if (k === 'hole') {
    const m = event.type === 'summon' && by === 'vex' && board.mine[event.zone];
    return m && m.pos === 'atk' && CARDS[m.k].atk >= 1000 ? link(by, k, zone, { target: { side: 'mine', zone: event.zone } }) : null;
  }
  if (board.duel) {
    // Only when they can do something: a face-down card to destroy, a monster in this fight, an attacker that's still there.
    if (k === 'typhoon') {
      const to = board[ROWS[foe].back].findIndex((m) => m && !m.up);
      return to >= 0 ? link(by, k, zone, { target: { side: ROWS[foe].back, zone: to } }) : null;
    }
    if (k === 'book') {
      const targets = up(ROWS[foe].mine), fighting = event.type === 'attack' ? (by === 'vex' ? event.from : event.to) : null;
      const target = targets.find((t) => t.zone === fighting) || targets.sort((a, b) => atkOf(board[b.side][b.zone]) - atkOf(board[a.side][a.zone]))[0];
      return target ? link(by, k, zone, { target }) : null;
    }
    if (k === 'rush' && (event.type !== 'attack' || event.to === null)) return null;
    if (k === 'armor' && (event.type !== 'attack' || board.mine[event.from]?.pos !== 'atk')) return null;
  }
  if (k === 'armor') return event.type === 'attack' && by === 'vex' ? link(by, k, zone, { target: { side: 'mine', zone: event.from } }) : null;
  if (k === 'desserts') return has(his) ? link(by, k, zone) : null;
  if (k === 'typhoon') {
    const shown = chain.findLast((l) => l.by === foe && board[ROWS[foe].back][l.zone]);
    const to = shown ? shown.zone : board[ROWS[foe].back].findIndex(Boolean);
    return to >= 0 ? link(by, k, zone, { target: { side: ROWS[foe].back, zone: to } }) : null;
  }
  if (k === 'book') { const [target] = up(ROWS[foe].mine); return target ? link(by, k, zone, { target }) : null; }
  if (k === 'rush') {
    // Vex powers up what you attack; yours goes on the monster you're attacking with.
    const zoneOn = event.type === 'attack' ? (by === 'vex' ? event.to : event.from) : null;
    const target = up(ROWS[by].mine).find((t) => zoneOn === null ? event.type === 'card' : t.zone === zoneOn);
    return target ? link(by, k, zone, { target }) : null;
  }
  return null;
}

// Your cards that can answer now, and the ones that only aren't fast enough: { can: [link], slow: [key] }.
// Quick-Play Spells can also come from your hand, on your own turn. by: 'vex' for the other player's.
export function repliesOf(state, by = 'you') {
  const { board, chain } = state;
  const cards = board[ROWS[by].back].map((m, zone) => (m && !m.up && !m.fresh && m.on === undefined ? { k: m.k, zone, hand: board.hand.length } : null)).filter(Boolean);
  const room = by === 'you' ? board.back.findIndex((m) => !m) : -1;
  if (!board.foeTurn && room >= 0) for (const k of board.hand) if (CARDS[k].sort === 'Quick-Play') cards.push({ k, zone: room, hand: board.hand.length - 1 });
  const need = chain.length ? speedOf(chain.at(-1).k) : 1;
  const can = [], slow = [];
  for (const { k, zone, hand } of cards) {
    const made = linkFor(state, by, k, zone, hand);
    if (speedOf(k) < 2 || (speedOf(k) < need && (made || isTrap(k)))) slow.push(k);
    else if (made) can.push(made);
  }
  return { can, slow };
}

// Vex answers the first thing he can, every time.
export function vexReply(state) {
  const { board, chain } = state;
  const need = chain.length ? speedOf(chain.at(-1).k) : 1;
  for (const [zone, m] of board.foeBack.entries()) {
    if (!m || m.up || speedOf(m.k) < Math.max(2, need)) continue;
    const made = linkFor(state, 'vex', m.k, zone, 0);
    if (made) return made;
  }
  return null;
}

// Adds a link, and pays for it. Magic Jammer discards made.pay, or the first card of the hand.
export function addLink(state, made) {
  const board = copy(state.board);
  if (made.by === 'you' && !board.back[made.zone]) board.hand.splice(board.hand.indexOf(made.k), 1);
  faceUp(board, made.by, made.zone, made.k);
  if (made.k === 'jammer') {
    const hand = made.by === 'you' ? board.hand : board.foeHand;
    if (Array.isArray(hand)) hand.splice(Math.max(0, hand.indexOf(made.pay)), 1);
    else board.foeHand -= 1;
  }
  if (made.k === 'tools') board[made.by] -= COST;
  return { ...state, board, chain: [...state.chain, made] };
}

// Resolves the links, last to first: one { at, board, status, damage, hurt } for each. status: 'done',
// 'negated', or 'nothing' when it no longer had anything to work on. The duel ends the moment someone is out.
export function resolveChain({ board: start, event, chain: links }) {
  const chain = links.map((l) => ({ ...l })), steps = [];
  let board = start;
  for (let at = chain.length - 1; at >= 0 && board.you && board.vex; at -= 1) {
    const { by, k, zone, target, on, negated } = chain[at], foe = other(by), row = ROWS[by].back;
    board = copy(board);
    const there = target && board[target.side][target.zone];
    const step = { at, status: negated ? 'negated' : 'done', damage: 0, hurt: null };
    const burn = (damage) => { board[foe] = Math.max(0, board[foe] - damage); step.damage = damage; step.hurt = foe; };
    const change = (more) => { board[target.side][target.zone] = { ...there, ...more }; };
    const gone = !board[row][zone];
    if (!negated) {
      if (k === 'hinotama') burn(500);
      else if (k === 'ookazi') burn(800);
      else if (k === 'darkhole') { board.mine.forEach((m, z) => m && lose(board, z)); board.foe = board.foe.map(() => null); }
      else if (k === 'smashing') {
        const his = board[ROWS[foe].mine], high = his.filter((m) => m && m.pos !== 'set').sort((a, b) => CARDS[b.k].def - CARDS[a.k].def)[0];
        if (high) his[his.indexOf(high)] = null; else step.status = 'nothing';
      }
      else if (k === 'hole') { if (there && there.pos !== 'set') lose(board, target.zone); else step.status = 'nothing'; }
      else if (k === 'desserts') { const count = board[ROWS[foe].mine].filter(Boolean).length; if (count) burn(500 * count); else step.status = 'nothing'; }
      else if (k === 'jammer' || k === 'tools') { chain[on].negated = true; board[ROWS[chain[on].by].back][chain[on].zone] = null; }
      else if (k === 'typhoon') { if (there) board[target.side][target.zone] = null; else step.status = 'nothing'; }
      else if (k === 'fissure') {
        const mine = board[ROWS[foe].mine], low = mine.filter((m) => m && m.pos !== 'set').sort((a, b) => atkOf(a) - atkOf(b))[0];
        if (!low) step.status = 'nothing';
        else if (foe === 'you') lose(board, mine.indexOf(low));
        else mine[mine.indexOf(low)] = null;
      } else if (k === 'gravity') { if (gone) step.status = 'nothing'; }
      else if (!there || there.pos === 'set') step.status = 'nothing';
      else if (k === 'rush') change({ rush: there.rush + 700 });
      else if (k === 'book') change({ pos: 'set', rush: 0 });
      else if (k === 'armor') { if (there.pos === 'atk' && target.zone === event.from) lose(board, target.zone); else step.status = 'nothing'; }
    }
    // A finished card leaves, unless it stays on the field to work.
    if (negated || !staysOn(k)) board[row][zone] = null;
    steps.push({ ...step, board });
  }
  return steps;
}

// The whole thing at once. replies: what you answer each time you can, a card's key or null.
// Comes back with the board, whether anyone was asked more than was answered, and every link.
export function runChain(board, move, replies = []) {
  let state = openChain(board, move), i = 0;
  const asked = [];
  for (;;) {
    let made = null;
    if (askedNow(state) === 'vex') made = vexReply(state);
    else {
      const { can } = repliesOf(state);
      if (can.length) { asked.push(can.map((l) => l.k)); made = can.find((l) => l.k === replies[i]) || null; i += 1; }
    }
    if (!made) break;
    state = addLink(state, made);
  }
  const steps = resolveChain(state);
  return { board: steps.length ? steps.at(-1).board : state.board, chain: state.chain, steps, asked };
}

// Every way to answer during a move, for the tests and for "can this still be won?".
export function allReplies(board, move, replies = []) {
  const { asked } = runChain(board, move, replies);
  if (asked.length <= replies.length) return [replies];
  return [null, ...asked[replies.length]].flatMap((k) => allReplies(board, move, [...replies, k]));
}
