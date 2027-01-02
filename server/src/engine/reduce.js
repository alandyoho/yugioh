// The duel engine: one action in, the new state out (ENGINE-ROADMAP.md, phase 3).
//
//   reduce(state, action) -> { state, events, result }
//     state   { room, decks: { username: stored Deck }, seed, n }   n: actions done so far
//     action  { type, by, at, turn, phase, ... }   at: when the server took it; turn and phase: what
//             the player's screen showed, so a second tap can't act on a turn that has moved on
//     events  what happened, in order, for finding triggers later (phase 4). No card names.
//     result  the answer for the player who acted
//
// The state passed in is never changed, and the same state and action always give the same result.
// An action that isn't allowed throws an ActionError and changes nothing.
//
// Actions so far:
//   { type: 'draw' }                   the turn's normal draw (or skipping it, or having no card left)
//   { type: 'phase', to, anyway? }     the next phase, or past the Battle Phase; anyway: into a Battle
//                                      Phase a card says you can't conduct (the player was asked)
//   { type: 'endTurn' }                from the End Phase. The hand limit is still the screen's to ask.
//   { type: 'surrender' }
import { applyRoomRules } from '../rules.js';
import { applyDeckRequest, boardOf, isNormalDraw, settleReturns, settleTurnedDecks } from '../duelDecks.js';
import { phaseAfter } from '../../shared/turn-locks.js';
import { phaseProblem } from '../../shared/restrictions.js';
import { skipsDraw } from '../../shared/special-flips.js';
import { seeded } from './seeded.js';
import { stuckOn } from '../../shared/unstick.js';
import { savingIn, SAVING_MS } from '../../shared/saving.js';

export class ActionError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const refuse = (message, code, status = 409) => { throw new ActionError(status, message, code); };

// The parts of the room each action may change that its player then knows about (writes.js: told).
export const TOLD = ['duel.phase', 'duel.turn', 'duel.turnPlayer', 'duel.drawnTurn', 'duel.deckOut', 'duel.surrender'];

// The turn doesn't move on under something that is waiting for an answer: a response window, a
// Chain link being carried out, a question, a Summon's window or an attack. (Not the note that an
// effect is being carried out, which a closed phone can leave behind.) What is really stuck is
// cleared from the Duel Menu first (shared/unstick.js).
const WAITS = {
  link: (s) => `${s.name || 'A Chain link'} is still being carried out.`,
  window: (s) => `${s.on || 'Your opponent'} can still respond${s.name ? ` to ${s.name}` : ''}.`,
  choice: (s) => `${s.on || 'A player'} still has a choice to make${s.name ? ` for ${s.name}` : ''}.`,
  summon: (s) => `${s.on || 'Your opponent'} can still respond to the Summon.`,
  attack: () => 'An attack is still going on.',
};
function nothingWaiting(room, at) {
  const stuck = stuckOn(room);
  if (stuck && WAITS[stuck.what]) refuse(`${WAITS[stuck.what](stuck)} If the duel is stuck, use "Duel Stuck?" in the Duel Menu.`, 'waiting');
  // "What goes instead?" (saving.js: Sea Lancer, Power Tool Dragon): asked of a player through the
  // card itself, and answered for them once it has waited SAVING_MS, so this can't hold a turn for good.
  const saving = savingIn(room).find((s) => s.options.length && at - s.at < SAVING_MS);
  if (saving) refuse(`${saving.chooser} is still choosing what goes instead of ${saving.card.name}.`, 'waiting');
}

// Each changes work.room and work.decks (copies), and returns { events, result }.
const ACTIONS = {
  draw(work, { by }) {
    const { duel } = work.room;
    if (!isNormalDraw(duel, by)) refuse("You've already drawn your card for this turn.", 'already-drawn');
    // Reckless Greed: this Draw Phase is skipped.
    if (skipsDraw(duel, by)) {
      work.room.duel = { ...duel, drawnTurn: duel.turn };
      return { events: [{ type: 'drawSkipped', by }], result: { skipped: true } };
    }
    const out = applyDeckRequest({ room: work.room, stored: work.decks[by] || null, username: by, request: { op: 'draw' } });
    work.decks[by] = out.stored;
    work.room = out.room;
    const drawn = out.result.drawn;
    work.room.duel = { ...work.room.duel, drawnTurn: duel.turn, ...(drawn ? {} : { deckOut: by }) };
    return { events: [drawn ? { type: 'drew', by, count: drawn } : { type: 'deckOut', by }], result: out.result };
  },

  phase(work, { by, to, anyway, at }) {
    const { room } = work, { duel } = room;
    const next = phaseAfter(duel);
    if (!next) refuse('This is the End Phase: end your turn instead.', 'not-next');
    nothingWaiting(room, at);
    if (Array.isArray(duel.upkeep) && duel.upkeep.length) refuse('A card is waiting for you to pay for it first.', 'upkeep');
    const past = next === 'battle' ? (duel.phase === 'main2' ? 'end' : 'main2') : null;
    if (to !== next && to !== past) refuse("That isn't the next phase.", 'not-next');
    const mine = boardOf(room, by), theirs = mine === 'hostBoard' ? 'guestBoard' : 'hostBoard';
    const problem = phaseProblem(to, duel, by, [room[mine], room[theirs]]);
    if (problem && !anyway) refuse(problem, 'phase-problem');
    room.duel = { ...duel, phase: to };
    return { events: [{ type: 'phase', by, from: duel.phase, to }] };
  },

  endTurn(work, { by, at }) {
    const { room } = work, { duel } = room;
    if (phaseAfter(duel)) refuse('Go to your End Phase first.', 'not-next');
    nothingWaiting(room, at);
    if (Array.isArray(duel.upkeep) && duel.upkeep.length) refuse('A card is waiting for you to pay for it first.', 'upkeep');
    const them = by === room.host ? room.opponent : room.host;
    // Gamble: "skip your next turn".
    const skipped = (duel.locks || []).some((l) => l && l.kind === 'skipTurn' && l.by === them && l.turn === duel.turn + 1);
    const turnPlayer = skipped ? by : them, turn = duel.turn + (skipped ? 2 : 1);
    room.duel = { ...duel, turn, turnPlayer, phase: 'draw' };
    return { events: [{ type: 'turnEnded', by, turn: duel.turn }, ...(skipped ? [{ type: 'turnSkipped', by: them }] : []), { type: 'turnStarted', by: turnPlayer, turn }] };
  },

  surrender(work, { by }) {
    work.room.duel = { ...work.room.duel, surrender: by };
    return { events: [{ type: 'surrendered', by }] };
  },
};
export const ACTION_TYPES = Object.keys(ACTIONS);

// rules: more for the card rules (rules.js applyRoomRules options: onError).
export function reduce(state, action, rules = {}) {
  const { type, by, at } = action || {};
  if (!ACTION_TYPES.includes(type)) refuse(`Unknown action "${type}"`, 'unknown-action', 400);
  if (!state.room || !boardOf(state.room, by)) refuse("You aren't in this duel", 'not-yours', 403);
  const { duel } = state.room;
  if (!duel || !state.room.opponent) refuse("The duel hasn't started yet.", 'no-duel');
  if (duel.result) refuse('This duel is over.', 'over');
  if (type !== 'surrender') {
    if (action.turn !== duel.turn || action.phase !== duel.phase) refuse('The duel has already moved on.', 'moved-on');
    if (duel.turnPlayer !== by) refuse("It isn't your turn.", 'not-your-turn');
  }
  const n = state.n + 1;
  return seeded({ seed: state.seed, n, at }, () => {
    const work = { room: structuredClone(state.room), decks: structuredClone(state.decks) };
    const { events, result = {} } = ACTIONS[type](work, action);
    const io = [(u) => work.decks[u] || null, (u, stored) => { work.decks[u] = stored; }];
    const room = settleTurnedDecks(settleReturns(applyRoomRules(state.room, work.room, { ...rules, writer: by }), ...io), ...io);
    if (room.duel.result) events.push({ type: 'duelEnded', winner: room.duel.result.winner });
    return { state: { room, decks: work.decks, seed: state.seed, n }, events, result };
  });
}
