// The Rematch: the tutorial's last duel. The same turns as the first one (duel.js), at 8000 Life Points, and
// now cards, Summons and attacks can be answered with a Chain (chain.js), by both players. Vex keeps his Counter
// Traps for what would really hurt him.
//
// A move that can be answered is played in three parts: open(), then addLink() for every answer, then settle().
// chain.js sees every turn from the side of whoever's turn it is; everything that leaves this file has "you" as you.
import { addLink as linkOn, askedNow, isTrap, openChain, repliesOf, resolveChain } from './chain.js';
import { best, flip, guardOf, hintFor, list, newDuel, seenBy, take, up, vexMove } from './duel.js';
import { atkOf, CARDS, isSpell, play, refuse, targetsFor } from './engine.js';

export const REMATCH_POINTS = 8000;
export const YOUR_REMATCH_DECK = list({ raider: 3, gemini: 3, ox: 3, soldier: 3, elf: 1, skull: 3, magician: 1, dragon: 2, darkhole: 1, smashing: 3, fissure: 2, typhoon: 3, book: 1, armor: 3, hole: 3, jammer: 3, tools: 2 });
export const VEX_REMATCH_DECK = list({ raider: 3, gemini: 3, ox: 3, doll: 2, soldier: 2, skull: 3, magician: 2, dragon: 2, darkhole: 1, smashing: 2, fissure: 2, typhoon: 2, book: 1, ookazi: 2, armor: 2, hole: 2, jammer: 3, tools: 3 });
export const newRematch = (random, who) => ({ ...newDuel(random, who, { points: REMATCH_POINTS, yourDeck: YOUR_REMATCH_DECK, vexDeck: VEX_REMATCH_DECK }), duel: true });

const swap = (side) => (side === 'you' ? 'vex' : side === 'vex' ? 'you' : side);
const real = (who, side) => (who === 'you' ? side : swap(side)); // from chain.js's side to the real one, and back
const ended = (d) => ({ ...d, over: !d.vex || !d.you ? { won: !d.vex, why: 'points' } : null });

// Whether the other player gets a chance to answer this move.
export const opens = (duel, move) => ['cast', 'activate', 'attack'].includes(move.type) || (move.type === 'summon' && move.how === 'atk')
  || (move.type === 'turn' && seenBy(duel, duel.who).mine[move.zone]?.pos === 'set');

export function open(duel, move) {
  const { who } = duel, before = seenBy(duel, who);
  const state = move.type === 'summon' || move.type === 'turn'
    ? { board: play(before, { ...move, settled: true }).board, event: { type: 'summon', zone: move.zone }, chain: [] }
    : openChain(before, move);
  return { ...state, who, move };
}
export const duelOf = ({ who, board }) => seenBy(board, who);
// The Chain, with each link by the real 'you' or 'vex'.
export const chainOf = ({ who, chain }) => chain.map((l) => ({ ...l, by: real(who, l.by) }));
export const askedSide = (state) => real(state.who, askedNow(state));
export const addLink = linkOn;

// What a side ('you' or 'vex') can answer with now: { can, slow }, one of each card.
export function answersOf(state, side) {
  const { can, slow } = repliesOf(state, real(state.who, side));
  return { can: can.filter((l, i) => can.findIndex((o) => o.k === l.k) === i), slow: [...new Set(slow)].filter((k) => !can.some((l) => l.k === k)) };
}

// Everything after the last answer: the links resolve, then an attack goes on if it still can.
//   steps: one { at, status, damage, hurt, duel } for each link   fight: the duel just before the monsters meet, or null
//   duel, damage, hurt, lost, beat: how it all ended, as take() in duel.js tells it
export function settle(state) {
  const { who, move } = state;
  const duelAt = (board) => ended(seenBy(board, who));
  const links = resolveChain(state);
  const steps = links.map(({ board, hurt, ...step }) => ({ ...step, hurt: real(who, hurt), duel: duelAt(board) }));
  const board = links.length ? links.at(-1).board : state.board;
  const none = { damage: 0, hurt: null, lost: false, beat: false };
  const goes = move.type === 'attack' && board.you && board.vex && board.mine[move.from]?.pos === 'atk' && (move.to === null || board.foe[move.to]);
  if (!goes) return { steps, fight: null, duel: duelAt(board), ...none };
  const { board: after, ...did } = play(board, { ...move, settled: true });
  return { steps, fight: duelAt(board), duel: duelAt(after), ...none, damage: did.damage, hurt: real(who, did.hurt), lost: did.lost, beat: did.beat };
}

const worth = (k) => (isSpell(k) ? 1500 : CARDS[k].atk);
// What a side answers with, or null. It only looks at its own cards and what's face-up. Counter Traps are
// for the cards that would cost it a strong monster, or the duel.
export function chooseAnswer(state, side) {
  const { event, chain, who } = state;
  const mineNow = side === who; // it's this side's own turn
  const b = mineNow ? state.board : flip(state.board); // seen from this side
  const { can } = answersOf(state, side);
  const has = (k) => can.find((l) => l.k === k) || null;
  const last = chain.at(-1);
  const strong = (m) => !!m && m.pos !== 'set' && atkOf(m) >= 1900;
  if (last) {
    const victim = last.target && last.target.side !== 'back' && last.target.side !== 'foeBack' ? state.board[last.target.side][last.target.zone] : null;
    const mine = up(b.mine), count = (row) => row.filter(Boolean).length;
    const low = best(mine, (m) => -atkOf(m)), high = best(mine, (m) => CARDS[m.k].def);
    const answered = last.on !== null && chain[last.on];
    const bad = last.k === 'darkhole' ? count(b.mine) > count(b.foe) || mine.some(strong)
      : last.k === 'fissure' ? strong(low) : last.k === 'smashing' ? strong(high)
        : last.k === 'ookazi' ? b.you <= 800
          : ['armor', 'hole', 'book'].includes(last.k) ? strong(victim)
            : answered ? ['darkhole', 'smashing', 'fissure', 'armor'].includes(answered.k) : false;
    if (!bad) return null;
    const counter = isTrap(last.k) ? b.you > 2000 && has('tools') : has('jammer');
    if (!counter) return null;
    if (counter.k !== 'jammer') return counter;
    const pay = best(b.hand, (k) => -worth(k));
    return { ...counter, pay };
  }
  if (mineNow) return null;
  if (event.type === 'summon') return strong(b.foe[event.zone]) ? has('hole') : null;
  if (event.type !== 'attack') return null;
  const attacker = b.foe[event.from], target = event.to === null ? null : b.mine[event.to];
  const deadly = !target && atkOf(attacker) >= b.you;
  const loses = target && target.pos !== 'set' && atkOf(attacker) >= guardOf(target);
  if (target && target.pos === 'atk' && loses && atkOf(target) + 700 > atkOf(attacker) && has('rush')) return has('rush');
  if (deadly || strong(attacker)) return has('armor') || (deadly || (loses && strong(target)) ? has('book') : null);
  return null;
}

const SET_FIRST = ['jammer', 'tools', 'book'];
const setting = (b, keep) => {
  const room = b.back.findIndex((m) => !m), card = SET_FIRST.find((k) => b.hand.includes(k));
  return card && b.back.filter(Boolean).length < keep ? { type: 'place', card, zone: room } : null;
};

// Vex's next move, from what he can see (viewOf in duel.js). He practiced: he clears your Set cards, hides
// his Counter Traps, and thinks before attacking something face-down.
export function rematchMove(b) {
  const room = b.back.findIndex((m) => !m), main = b.phase === 'main1' || b.phase === 'main2';
  const cast = (card) => ({ type: 'cast', card, zone: room, target: targetsFor(b, card)?.[0] || null });
  if (main && room >= 0) {
    if (b.phase === 'main1' && b.hand.includes('typhoon') && b.foeBack.some(Boolean)) return cast('typhoon');
    const high = best(up(b.foe), (m) => CARDS[m.k].def);
    if (b.hand.includes('smashing') && high && guardOf(high) >= Math.max(1700, ...up(b.mine).map(atkOf))) return cast('smashing');
  }
  const move = vexMove(b);
  if (main && move.type === 'next') return setting(b, 4) || move;
  if (move.type === 'attack' && move.to !== null && b.foe[move.to].pos === 'set' && atkOf(b.mine[move.from]) <= 2000) return { type: 'next' };
  return move;
}

// Juno's advice, with the cards the first duel didn't have.
export function rematchHint(duel) {
  const main = duel.phase === 'main1' || duel.phase === 'main2', room = duel.back.findIndex((m) => !m);
  const high = best(up(duel.foe), (m) => CARDS[m.k].def);
  if (main && room >= 0 && duel.hand.includes('typhoon') && duel.foeBack.some(Boolean)) return { say: 'Clear a face-down card before you play your best one. Use Mystical Space Typhoon.', move: { type: 'cast', card: 'typhoon', zone: room, target: targetsFor(duel, 'typhoon')[0] } };
  if (main && room >= 0 && duel.hand.includes('smashing') && high && guardOf(high) >= 1900) return { say: `Smashing Ground destroys ${CARDS[high.k].name}. Watch for Magic Jammer.`, move: { type: 'cast', card: 'smashing', zone: room, target: targetsFor(duel, 'smashing')[0] } };
  const hint = hintFor(duel), set = main && hint.move.type === 'next' && setting(duel, 4);
  return set ? { say: `Set ${CARDS[set.card].name}. It can answer him on his turn.`, move: set } : hint;
}

// A whole move at once, with the answers these functions choose. For the tests, and for moves nobody can answer.
export function playMove(duel, move, answers = chooseAnswer) {
  if (!opens(duel, move)) return take(duel, move);
  let state = open(duel, move);
  for (let link = answers(state, askedSide(state)); link; link = answers(state, askedSide(state))) state = addLink(state, link);
  return { ...settle(state), chain: chainOf(state) };
}
export const allowed = (duel, move) => !duel.over && !refuse(seenBy(duel, duel.who), move);
