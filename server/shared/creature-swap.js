// Creature Swap: "Each player chooses 1 monster they control and switches control of those
// monsters with each other. Those monsters cannot change their battle positions for the rest of
// this turn."
//
// The player using it picks their monster on their screen and writes duel.pendingChoice; the other
// player picks theirs on their screen (or the bot does) and writes duel.choiceAnswer. The server
// (applyCreatureSwap) then switches the two and closes the choice.
//
//   duel.pendingChoice: { kind: 'creatureSwap', by, board, chooser, at, turn, name, mine: { index, id } }
//   duel.choiceAnswer:  { at, by, index, id }
// A swapped monster keeps its owner (card.user) and has controlTaken; card.noPositionTurn stops
// it changing position this turn.

import { sameCopy } from './copies.js';
import { controlCanSwitch } from './restrictions.js';

const SLOTS = [1, 2, 3, 4, 5];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const otherBoard = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');

export const CREATURE_SWAP_TEXT = /^Each player chooses 1 monster they control and switches control of those monsters with each other\./i;
export const isCreatureSwap = (card) => !!(card && CREATURE_SWAP_TEXT.test(String(card.desc || '').trim()));
export const creatureSwapEffect = (card) => ({ text: card.desc, steps: [{ do: 'swap' }], note: null, from: ['spelltraps'] });

// The monsters a player can give: face-up or face-down, in their Monster Zones.
// Not one whose control can't switch while it's face-up (Horus the Black Flame Dragon LV4).
export const swappable = (board, other = null) => SLOTS.filter((i) => exists(cardIn(board && board.m1 && board.m1[i])) && controlCanSwitch(cardIn(board.m1[i]), [board, other])).map((index) => ({ index, card: cardIn(board.m1[index]) }));

// Why it can't be used now, or null: both players need a monster.
export function swapProblem(room, board) {
  if (!swappable(room[board], room[otherBoard(board)]).length) return "You don't control a monster to switch.";
  if (!swappable(room[otherBoard(board)], room[board]).length) return "Your opponent doesn't control a monster to switch.";
  if (room.duel && room.duel.pendingChoice) return 'Another choice is still waiting for an answer.';
  return null;
}

// Whose choice it is now (a username), or null.
export const choiceFor = (duel) => (duel && duel.pendingChoice && !(duel.choiceAnswer && duel.choiceAnswer.at === duel.pendingChoice.at) ? duel.pendingChoice.chooser : null);

// The server rule.
export function applyCreatureSwap(previous, next) {
  const duel = next && next.duel;
  const p = duel && duel.pendingChoice;
  if (!p) return next;
  // A question of any kind is over with the duel or the turn it was asked in: the phone or bot
  // that asked may be gone, and nobody else closes it. (No timer: within its turn it waits.)
  if (duel.result) return { ...next, duel: { ...duel, pendingChoice: null } };
  if (p.kind === 'creatureSwap' ? p.turn !== duel.turn : Number.isInteger(p.turn) && p.turn !== duel.turn) {
    // Asked just as the turn changed (its phone still showed the old turn): it's for this turn.
    const wasOpen = !!(previous && previous.duel && previous.duel.pendingChoice && previous.duel.pendingChoice.at === p.at);
    // Or asked in the seconds before the turn was ended, before it could be seen (by the server's
    // clock: duel.waiting).
    const w = previous && previous.duel && previous.duel.waiting;
    const justAsked = !!(wasOpen && w && w.what === 'choice' && w.at === p.at && Date.now() - w.since < 5000);
    if (p.kind !== 'creatureSwap' && (!wasOpen || justAsked)) return { ...next, duel: { ...duel, pendingChoice: { ...p, turn: duel.turn } } };
    return { ...next, duel: { ...duel, pendingChoice: null } };
  }
  if (p.kind !== 'creatureSwap') return next;
  const a = duel.choiceAnswer;
  if (!a || a.at !== p.at || a.by !== p.chooser) return next;
  const mineBoard = p.board, theirBoard = otherBoard(p.board);
  const mine = cardIn(next[mineBoard].m1[p.mine.index]);
  const theirs = cardIn(next[theirBoard].m1[a.index]);
  const ev = duel.event;
  const before = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
  const both = [next.hostBoard, next.guestBoard];
  if (!controlCanSwitch(mine, both) || !controlCanSwitch(theirs, both)) {
    const stuck = !controlCanSwitch(mine, both) ? mine : theirs;
    return { ...next, duel: { ...duel, pendingChoice: null, event: [...before, { by: p.by, kind: 'effect', name: p.name, steps: [`Control of ${stuck.name} can't switch, so nothing was switched`] }] } };
  }
  if (!exists(mine) || !sameCopy(mine, p.mine) || !exists(theirs) || !sameCopy(theirs, a)) {
    return { ...next, duel: { ...duel, pendingChoice: null, event: [...before, { by: p.by, kind: 'effect', name: p.name, steps: ["The monsters weren't there any more, so nothing was switched"] }] } };
  }
  const moved = (card, toOwner) => {
    const { controlTaken, controlUntil, controlBy, equippedTo, ...rest } = card;
    return { ...rest, ...(toOwner ? {} : { controlTaken: true }), noPositionTurn: duel.turn };
  };
  const m1Mine = [...next[mineBoard].m1];
  const m1Theirs = [...next[theirBoard].m1];
  // Each goes to the zone the other left; it's back with its owner if it was borrowed.
  m1Mine[p.mine.index] = moved(theirs, theirs.user === p.by);
  m1Theirs[a.index] = moved(mine, mine.user === p.chooser);
  return {
    ...next,
    [mineBoard]: { ...next[mineBoard], m1: m1Mine },
    [theirBoard]: { ...next[theirBoard], m1: m1Theirs },
    duel: { ...duel, pendingChoice: null, event: [...before, { by: p.by, kind: 'effect', name: p.name, steps: [`Switched control of ${mine.set ? 'a face-down monster' : mine.name} and ${theirs.set ? 'a face-down monster' : theirs.name}`] }] },
  };
}
