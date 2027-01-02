// A practice opponent: waits for <host> (default "yugi") to open a duel room, joins it with
// the bot's "Kaiba Reloaded Starter Deck", and duels until someone wins (or for --turns of
// its own turns, if given).
//
//   node scripts/duel-bot.js [host] [--turns=N]
//
// The server tosses the coin and keeps whose turn and phase it is in room.duel. On its turn
// the bot goes through the phases: it draws (not on turn 1), uses the Spells that leave the
// board better for it, Normal Summons or Sets its strongest monster (tributing when worth it),
// Sets its Traps, attacks where it would win (not on turn 1), moves monsters that would lose to
// Defense Position, and ends its turn. Its decisions are in scripts/bot-brain.js, and follow
// the same rules code as the duel screen (card restrictions, card effects). It writes the room the same way the drag-and-drop duel screen
// does. It stops when the duel is over or the host leaves (room deleted).
import { ritualPay } from '../shared/rituals.js';
import { sameCopy, uidOf, copyKey, isIt } from '../shared/copies.js';
import { baited } from '../shared/bait-doll.js';
import { vacant } from '../shared/blocked-zones.js';
import { faceUpMonsters, summonableCopy } from '../shared/inferno.js';
import { findResponses, applyResponse, applyModifiers, aimsAtAttacker, aimOf, battleModWrite, fieldChoices } from '../shared/attack-responses.js';
import { matchesFilter, namesNow, upOnField, needsProblem, withoutOne } from '../shared/card-actions.js';
import { applyStep, describeStep, leavesAfterUse, usedAlready, useEntry, triggeredEffects, usedWhileUp, markWhileUp, triggerOf, parseActions } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { boardNeedsProblem, timingProblem, attackStepProblem, turnNeedsProblem, handNeedsProblem, materialNeedsProblem, ownNeedsProblem, banishCostProblem } from '../shared/card-actions.js';
import { findSummonResponses, paySummonResponse, summonLink, summonTributeOptions, summonDiscardOptions } from '../shared/summon-responses.js';
import { findActivationResponses, payResponse, linkFor, activationKind, unanswerable, sealedBy, discardFits, tributeOptions } from '../shared/activation-responses.js';
import { lockedOut } from '../shared/lockdown.js';
import { theirDeckField } from '../shared/their-deck.js';
import { takesControlWhenEquipped } from '../shared/control-equips.js';
import { attackCosts, attackCostProblem, attackCostWords, attackCostTotal, lastingExtraNormal } from '../shared/lasting-rules.js';
import { upkeepOf, resolveUpkeep, upkeepOptions } from '../shared/upkeep.js';
import { laterEntry } from '../shared/later.js';
import { phaseProblem, summonProblems, monsterEffectsBlocked, opponentLock, selfLock, lockModifiers, markOf } from '../shared/restrictions.js';
import { markSaved } from '../shared/shields.js';
import { lockProblems, effectActions, damageTurned, NAME_LOCK, phaseAfter } from '../shared/turn-locks.js';
import { HAND_TRAPS, handTrapEffect, handTrapProblem, handTrapLock, maxxDraws } from '../shared/hand-traps.js';
import { choiceFor, swappable } from '../shared/creature-swap.js';
import { choosingInstead } from '../shared/saving.js';
import { namedMaterials, VIRUS_TRIBUTE, virusTributes, skipsDraw, extraNormalSummon, skipNextDraw } from '../shared/special-flips.js';
import { SLOTS, atk, battle, chooseSummon, chooseExtraSummon, chooseRitual, effectsNow, choosePassive, planEffect, runEffect, chooseAttack, choosePositionChanges } from './bot-brain.js';
import { withCurrentStats, battleStats } from '../shared/stats.js';
import { replayNeeded, replayWrite, chosenAgain } from '../shared/attack-replay.js';
import { findBattleTricks, useBattleTrick, damageStepOptions, battleEffectUsedWrite } from '../shared/battle-tricks.js';
import { API, botLogin, getDoc, sleep } from './lib.js';
import { mustAttack } from '../shared/forced-attacks.js';
import { chooseMove, botAttacks, hidden } from './bot-planner.js';
import { xyzLevelLock } from '../shared/turn-locks.js';
import { isXyzMonster } from '../shared/extra-summon.js';

const args = process.argv.slice(2);
const flag = (name, def) => Number((args.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1]) || def;
// The room to play in (server/src/rooms.js), and its host's name, known once the room is read.
const ROOM = args.find((a) => !a.startsWith('--')) || 'yugi';
let HOST = ROOM;
const TURNS = flag('turns', Infinity);
// --level=easy: one move at a time, as below. normal, hard: plans its turns (bot-planner.js).
const LEVEL = ((args.find((a) => a.startsWith('--level=')) || '').split('=')[1]) || 'easy';
const PLANS = LEVEL !== 'easy';
// Hard looks at more lines of play, and further ahead.
const THINKING = LEVEL === 'hard' ? { width: 10, depth: 8, budget: 2500 } : { width: 5, depth: 5, budget: 1200 };
const PRESENT_MS = 75 * 1000; // the duel is open on your phone: its 30-second heartbeat, with two missed
const ROOM_FRESH_MS = 2 * 60 * 1000; // same rule as the app's room list
const GIVE_UP_MS = 10 * 60 * 1000; // how long to wait for a room to open
// The Decks it may play (--deck=<name>, more than once): one at random each duel.
const DECKS = args.filter((a) => a.startsWith('--deck=')).map((a) => a.slice('--deck='.length));
if (!DECKS.length) DECKS.push('Kaiba Reloaded Starter Deck');
const pickDeck = () => DECKS[Math.floor(Math.random() * DECKS.length)];
let DECK = pickDeck();
const STEP_MS = 1500; // pause between moves, so they can be followed on screen

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const SPELL_SLOTS = [1, 2, 3, 4, 5];
const asGraveCard = (c) => ({ ...c, exists: false, set: false, defensePosition: false });

const { api, username: BOT, token } = await botLogin();
const stored = await getDoc(api, 'decks', `${BOT}-${DECK}`);
if (!stored) throw new Error(`The bot has no "${DECK}". Run scripts/import-structure-decks.js first.`);

// The server keeps the bot's Deck, like the players' (server/src/duelDecks.js).
const deckRequest = (op, extra = {}) => api.request('POST', '/duel/deck', { host: ROOM, username: BOT, op, ...extra });
// Your answer to a question the bot asked (duel.pendingChoice with this time), however long you take.
// Null when the question was closed with no answer: by you (unstick), or with the turn or the duel.
async function choiceAnswered(at) {
  let answer = null, seen = false, present = 0;
  const sent = Date.now();
  while (!answer && !roomGone) {
    await sleep(500);
    const room = await getDoc(api, 'rooms', ROOM);
    if (!room || room.opponent !== BOT) break; // the room is gone
    const duel = room.duel;
    if (!duel || duel.result) break;
    // You've had the duel open for 5 minutes in a row without answering (an older app whose answer
    // was lost can't ask again or close the question): the bot carries on without one.
    present = typeof room.lastSeen === 'number' && Date.now() - room.lastSeen < PRESENT_MS ? present + 500 : 0;
    if (present > 5 * 60 * 1000) { log('No answer in 5 minutes with the duel open: carrying on without one.'); break; }
    if (duel.choiceAnswer && duel.choiceAnswer.at === at) answer = duel.choiceAnswer;
    else if (duel.pendingChoice && duel.pendingChoice.at === at) seen = true;
    else if (seen || Date.now() - sent > 15000) break; // closed, or never opened
  }
  // Closed by the bot only while it's still the bot's: another question may be there by now.
  try {
    const room = await getDoc(api, 'rooms', ROOM);
    if (room && room.duel && room.duel.pendingChoice && room.duel.pendingChoice.at === at) await api.update('rooms', ROOM, { 'duel.pendingChoice': null });
  } catch (err) { log('Closing a question failed:', err.message); }
  return answer;
}
// "Your opponent discards 1 card" from one of the bot's effects: you choose on your screen
// (duel.pendingChoice kind 'discard'); the ids you chose, or null if the question was closed.
async function askHostDiscard(n, name) {
  const at = Date.now();
  await api.update('rooms', ROOM, { 'duel.pendingChoice': { kind: 'discard', n, by: BOT, board: 'guestBoard', chooser: latest.host, at, turn: latest.duel && latest.duel.turn, name } });
  const answer = await choiceAnswered(at);
  return answer ? answer.ids : null;
}
// "Your opponent Tributes 1 monster", or a target you moved (Shift): you choose on your screen among
// cards on the field (kind 'field'); the indexes you chose, or null if the question was closed.
async function askHostField(options, n, name, text) {
  const at = Date.now();
  await api.update('rooms', ROOM, { 'duel.pendingChoice': { kind: 'field', n, by: BOT, board: 'guestBoard', chooser: latest.host, at, turn: latest.duel && latest.duel.turn, name, text, options: fieldChoices(options, 'guestBoard', 'hostBoard') } });
  const answer = await choiceAnswered(at);
  return answer ? answer.picks : null;
}
// Your half of the bot's effect (The Shallow Grave, Exchange), or one of a few answers in words
// (Painful Choice): asked on your screen; null if the question was closed.
async function askHost(kind, fields, name) {
  const at = Date.now();
  await api.update('rooms', ROOM, { 'duel.pendingChoice': { kind, n: 1, by: BOT, board: 'guestBoard', chooser: latest.host, at, turn: latest.duel && latest.duel.turn, name, ...fields } });
  const answer = await choiceAnswered(at);
  latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  return answer;
}
// How you answered the bot's last activation, when it wasn't negated ({ reflect, retarget }).
let lastAnswer = null;
let botDeck = [];
let botExtra = [];

// ---- wait for the host's room ----
log(`Waiting for room ${ROOM} to open (API ${API})…`);
let room;
const waitingSince = Date.now();
for (;;) {
  room = await getDoc(api, 'rooms', ROOM);
  const fresh = room && typeof room.lastSeen === 'number' && Date.now() - room.lastSeen < ROOM_FRESH_MS;
  // A room that already lists the bot is one it was in before a restart: pick it back up.
  if (fresh && (room.opponent === '' || room.opponent === BOT)) break;
  // Nobody came back to it: stop waiting, so the bot isn't held up. A duel it was in stays as
  // it is, and the server brings the bot back once the player opens that room again.
  if (Date.now() - waitingSince > GIVE_UP_MS) {
    log(`Room ${ROOM} didn't open, so the bot stopped waiting.`);
    process.exit(0);
  }
  await sleep(3000);
}
HOST = room.host || ROOM;
const resuming = room.opponent === BOT && !!room.duel;
if (!resuming) {
  await api.update('rooms', ROOM, { opponent: BOT });
  await api.update('users', BOT, { hostedBy: ROOM });
}
// Deals the opening hand for this duel; after a restart it just returns the same Deck.
const dealt = await deckRequest('start', { deck: DECK });
botDeck = dealt.mainDeck || [];
botExtra = dealt.extraDeck || [];
if (dealt.resumed) log(`Rejoined ${HOST}'s duel after a restart (${botDeck.length} cards left in the Deck).`);
else log(`Joined ${HOST}'s room. Drew opening hand: ${dealt.hand.map((c) => c.name).join(', ')}`);

let latest = await getDoc(api, 'rooms', ROOM);
// After a restart: a question the bot had asked you is nobody's now (the effect that asked is gone).
if (resuming && latest && latest.duel && latest.duel.pendingChoice && latest.duel.pendingChoice.by === BOT) {
  const name = latest.duel.pendingChoice.name;
  try {
    await api.update('rooms', ROOM, { 'duel.pendingChoice': null, ...(typeof name === 'string' ? { 'duel.event': { by: BOT, kind: 'interrupted', name } } : {}) });
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  } catch (err) { log('Closing an old question failed:', err.message); }
}

// ---- follow the room live ----
let roomGone = false;
const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/realtime?token=${encodeURIComponent(token)}`);
ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'subscribe', path: `rooms/${ROOM}` })));
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(String(ev.data));
  if (msg.type !== 'snapshot' || msg.path !== `rooms/${ROOM}`) return;
  if (!msg.exists || msg.data.opponent !== BOT) { roomGone = true; return; }
  latest = msg.data;
  api.noteSeen(latest);
});
ws.addEventListener('close', () => { if (!roomGone) log('Live connection closed.'); });

async function patch(fields) {
  await api.update('rooms', ROOM, fields);
  await sleep(STEP_MS);
  await waitOnSummon();
}
// The bot's own Summon may wait for your answer (duel.pendingSummon): its next move waits too.
async function waitOnSummon() {
  let told = false;
  for (let i = 0; !roomGone && !over(); i++) {
    const top = latest && latest.duel && latest.duel.pendingActivation;
    if (top && top.by === HOST && !top.passed && top.at !== answeringActivation) {
      answeringActivation = top.at;
      try { await answerActivation(top); } catch (err) { log('Answering the Chain failed:', err.message); answeringActivation = null; await sleep(1000); }
      latest = (await getDoc(api, 'rooms', ROOM)) || latest;
      continue;
    }
    const p = (latest && latest.duel && latest.duel.pendingSummon) || (top && top.summon);
    if (!p || p.by !== BOT) return;
    if (!told) { told = true; log(`Waiting for you to respond to the Summon of ${p.summons.map((x) => x.name).join(', ')}.`); }
    try { await answerChoice(); } catch (err) { log('Answering a choice failed:', err.message); }
    await sleep(1000);
    if (i % 5 === 4) latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  }
}
// Your Summon, and the bot has a set card that could answer it: it uses one the app carries
// out when the monster is worth it (1500+ ATK, or Torrential Tribute with you ahead on monsters).
// Before the bot's card's effect: you may negate it (duel.pendingActivation; the server
// answers at once when you have nothing that could). True when it was negated.
async function negatedByYou(card, self, target) {
  const duel = latest.duel;
  lastAnswer = null;
  if (!duel || duel.result || unanswerable(card) || sealedBy(card, [latest.guestBoard, latest.hostBoard])) return false;
  const at = Date.now();
  const zone = self && self.zone;
  await api.update('rooms', ROOM, { 'duel.pendingActivation': { by: BOT, board: 'guestBoard', kind: activationKind(card), ...(/Spell/.test(card.type || '') && card.race === 'Normal' ? { normal: true } : {}), name: card.name, id: card.id, zone, index: self ? self.index : null, at, turn: duel.turn, ...(target ? { target } : {}) }, 'duel.activationAnswer': null });
  let told = false, gone = 0;
  for (let i = 0; !roomGone && !over(); i++) {
    const top = latest.duel && latest.duel.pendingActivation;
    if (top && top.by === HOST && !top.passed && top.at !== answeringActivation) {
      answeringActivation = top.at;
      try { await answerActivation(top); } catch (err) { log('Answering the Chain failed:', err.message); answeringActivation = null; await sleep(1000); }
      latest = (await getDoc(api, 'rooms', ROOM)) || latest;
      continue;
    }
    const a = latest.duel && latest.duel.activationAnswer;
    if (a && a.at === at) {
      if (a.negated) log(`${card.name} was negated by ${a.name || 'your card'}.`);
      lastAnswer = a;
      return !!a.negated;
    }
    // The question is gone and there's no answer to it (the turn ended just then): nobody negated it.
    if (!top) { if (++gone > 8) { log(`No answer about ${card.name}: carrying on.`); return false; } } else gone = 0;
    if (!told && i > 2) { told = true; log(`Waiting for you to respond to ${card.name}.`); }
    try { await answerChoice(); } catch (err) { log('Answering a choice failed:', err.message); }
    await sleep(700);
    if (i % 5 === 4) latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  }
  return false;
}
// Your card's activation (or your response to the bot's), and the bot could negate it: it does
// when the card it negates with costs little (Solemn Judgment only while it has 4000+ LP). Its
// response becomes the top link of the Chain; passing lets the server resolve it.
async function answerActivation(pending) {
  const me = latest.guestBoard;
  const option = findActivationResponses({ board: me, duel: latest.duel, pending, room: latest }).find((o) => o.entry && !o.entry.judged && (o.entry.pay !== 'half' || (Number(me.lifePoints) || 0) >= 4000));
  if (!option) return patch({ 'duel.pendingActivation.passed': true });
  const discard = option.entry.discard ? withoutOne(me.hand, option.card).filter((c) => c && discardFits(c, option.entry.discard)).sort((a, b) => (Number(a.atk) || 0) - (Number(b.atk) || 0))[0] : null;
  // Naturia Barkion: the bot banishes its graveyard's first cards (payResponse picks them).
  // A Tribute (Tytannial): its weakest monster that fits.
  const tribute = option.entry.tribute ? lowest(tributeOptions(me, option.entry, option.card)) : null;
  const paid = payResponse({ option, responder: structuredClone(me), discard, banish: [], tribute, turn: latest.duel.turn });
  const fields = { 'duel.pendingActivation': linkFor({ option, by: BOT, board: 'guestBoard', turn: latest.duel.turn, under: pending }) };
  for (const key of ['m1', 'st', 'hand', 'graveyard', 'banishedZone', 'lifePoints']) fields[`guestBoard.${key}`] = paid[key];
  log(`Responded to ${pending.name} with ${option.card.name}.`);
  return patch(fields);
}
// The weakest of the options ({ card }) by ATK: what the bot gives up for a cost.
const lowest = (opts) => ([...opts].sort((a, b) => (Number(a.card.atk) || 0) - (Number(b.card.atk) || 0))[0] || {}).card || null;
async function answerSummon(pending) {
  // Not one whose condition the app doesn't check (the bot can't judge it).
  const options = findSummonResponses({ board: latest.guestBoard, duel: latest.duel, pending, room: latest }).filter((o) => o.entry && !o.entry.judged);
  const count = (b) => SLOTS.filter((i) => b.m1[i] && (b.m1[i].card ? b.m1[i].card : b.m1[i]).exists).length;
  const best = Math.max(0, ...pending.summons.map((x) => x.atk || 0));
  // A Tribute is worth it only against a monster stronger than the one it gives up.
  const tributeFor = (o) => (o.entry.tribute ? lowest(summonTributeOptions(latest.guestBoard, o.entry, o.card)) : null);
  const worth = (o) => (o.entry.destroy === 'all' ? count(latest.hostBoard) > count(latest.guestBoard)
    : best >= 1500 && (!o.entry.tribute || (Number((tributeFor(o) || {}).atk) || 0) < best));
  const option = options.find(worth);
  if (!option) { log('No response to the Summon.'); return patch({ 'duel.pendingSummon': null, 'duel.event': { by: BOT, kind: 'noSummonResponse' } }); }
  const discard = option.entry.discard ? lowest(summonDiscardOptions(latest.guestBoard, option.entry, option.card)) : null;
  const paid = paySummonResponse({ option, responder: structuredClone(latest.guestBoard), discard, tribute: tributeFor(option) });
  const fields = { 'duel.pendingSummon': null, 'duel.pendingActivation': summonLink({ option, by: BOT, board: 'guestBoard', pending, turn: latest.duel.turn }) };
  for (const key of ['st', 'm1', 'graveyard', 'banishedZone', 'lifePoints', 'hand']) fields[`guestBoard.${key}`] = paid[key];
  log(`Responded with ${option.card.name}.`);
  return patch(fields);
}

// While the other player is carrying out an effect (duel.resolving, written by their screen),
// the bot waits before its next move, answering any activation or choice in the meantime. A mark
// older than 2 minutes is ignored (a screen that closed mid-effect).
const RESOLVING_LIMIT = 120000;
async function waitForTheirEffect() {
  let waited = false;
  for (;;) {
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    const duel = latest && latest.duel;
    const r = duel && duel.resolving;
    // Last Turn: the attack it makes the bot's monster declare is answered first.
    const forced = duel && duel.pendingAttack && duel.pendingAttack.by === BOT && (duel.locks || []).some((l) => l && l.kind === 'lastTurn' && l.turn === duel.turn);
    if (forced && !over() && !roomGone) { waited = true; await sleep(1000); continue; }
    // What goes instead of your monster (saving.js): the bot waits for your choice.
    if (!over() && !roomGone && choosingInstead(latest, HOST)) { waited = true; await sleep(1000); continue; }
    if (!r || r.by !== HOST || Date.now() - (Number(r.at) || 0) > RESOLVING_LIMIT || over()) break;
    if (!waited) { waited = true; log(`Waiting for you to finish ${r.name || 'your effect'}...`); }
    const activation = duel.pendingActivation;
    if (activation && activation.by === HOST && !activation.passed && activation.at !== answeringActivation) {
      answeringActivation = activation.at;
      try { await answerActivation(activation); } catch (err) { log('Answering the activation failed:', err.message); answeringActivation = null; await sleep(1000); }
    }
    try { await answerChoice(); } catch (err) { log('Answering a choice failed:', err.message); }
    await sleep(1000);
  }
  // Give the room a moment to settle after the effect (its last writes, then the rules).
  if (waited) { await sleep(1500); latest = (await getDoc(api, 'rooms', ROOM)) || latest; }
  return waited;
}
// A move the server's engine works out when the room says so (room.engine): its answer, or null when
// it's off or refused, and the bot then writes the result itself as before. (Refused because
// something is still waiting for an answer: it waits and asks again.)
async function act(action) {
  const { duel, engine } = latest || {};
  if (!duel || !(engine || []).includes(action.type)) return null;
  let answer;
  for (let told = false; ;) {
    try {
      answer = await api.request('POST', '/duel/action', { host: ROOM, username: BOT, action: { ...action, turn: duel.turn, phase: duel.phase } });
      break;
    } catch (err) {
      // Something is still waiting for an answer (yours, or the bot's own): the turn doesn't move on
      // under it, and the bot doesn't go round the engine by writing the phase itself.
      if (err.code !== 'waiting') { log(`The engine didn't take "${action.type}": ${err.message}`); return null; }
      if (!told) { told = true; log(`Waiting before "${action.type}": ${err.message}`); }
      if (roomGone || over()) return {};
      // What waits on the bot itself: your Chain link or Summon it hasn't answered, your question.
      const top = latest.duel && latest.duel.pendingActivation, summon = latest.duel && latest.duel.pendingSummon;
      if (top && top.by === HOST && !top.passed && top.at !== answeringActivation) {
        answeringActivation = top.at;
        try { await answerActivation(top); } catch (e) { log('Answering the Chain failed:', e.message); answeringActivation = null; }
      } else if (summon && summon.by === HOST && summon.at !== answeringSummon) {
        answeringSummon = summon.at;
        try { await answerSummon(summon); } catch (e) { log('Answering the Summon failed:', e.message); answeringSummon = null; }
      }
      try { await answerChoice(); } catch (e) { log('Answering a choice failed:', e.message); }
      await sleep(1000);
      latest = (await getDoc(api, 'rooms', ROOM)) || latest;
      const now = latest.duel;
      if (!now || now.result || now.turn !== duel.turn || now.phase !== duel.phase) return {};
    }
  }
  await sleep(STEP_MS);
  await waitOnSummon();
  return answer || {};
}
const phase = async (name) => { await waitForTheirEffect(); return (await act({ type: 'phase', to: name })) || patch({ 'duel.phase': name }); };

// ---- effects that happen when something is done to the bot's cards ----
// The Tributed monsters' effects ("When this card is Tributed:"), and what findTriggers sees in
// the room since before (Summoned, sent to the graveyard, flipped...): each is carried out when
// it leaves the board better for the bot, as the bot plays its Spells.
// The bot's Deck list, fetched again when the room says its size changed (your Morphing Jar).
async function refreshDeck() {
  const count = latest && latest.guestBoard && latest.guestBoard.deckCount;
  if (typeof count !== 'number' || count === botDeck.length) return;
  try { const r = await deckRequest('get'); botDeck = r.mainDeck || botDeck; botExtra = r.extraDeck || botExtra; } catch (err) { log('Fetching the Deck failed:', err.message); }
}

async function useTriggers(before, tributed = []) {
  await refreshDeck();
  const found = [];
  for (const card of tributed) {
    const index = (latest.guestBoard.graveyard || []).map((c) => c && c.id).lastIndexOf(card.id);
    if (index < 0) continue;
    for (const effect of triggeredEffects(card, 'tributed')) found.push({ card, effect, self: { side: 'mine', zone: 'graveyard', index, id: card.id, ...uidOf(card) } });
  }
  if (before) found.push(...findTriggers(before, latest, { me: BOT, board: 'guestBoard' }));
  // "Activate 1 of these effects" (Don Zaloog): the best one only.
  const chosen = new Set();
  for (const { card, effect, self, flip } of found.filter((x) => x.self)) {
    if (effect.choice && chosen.has(`${card.id}:${effect.choice}`)) continue;
    if (effect.choice && found.filter((t) => sameCopy(t.card, card) && t.effect.choice === effect.choice).length > 1) {
      const options = found.filter((t) => sameCopy(t.card, card) && t.effect.choice === effect.choice);
      let best = null;
      for (const o of options) {
        if (effectBlocked(o.card, o.effect, o.self)) continue;
        const plan = await planEffect({ card, effect: o.effect, mine: structuredClone(latest.guestBoard), theirs: structuredClone(latest.hostBoard), self: { ...o.self, card }, me: BOT, opponent: HOST, mainDeck: botDeck, extraDeck: botExtra, turn: latest.duel && latest.duel.turn });
        if (plan && plan.gain > 0 && (!best || plan.gain > best.gain)) best = { gain: plan.gain, o };
      }
      chosen.add(`${card.id}:${effect.choice}`);
      if (best) await carryOut(card, best.o.effect, { ...best.o.self, card }, structuredClone(latest.guestBoard));
      continue;
    }
    if (over() || usedAlready(latest.duel, BOT, card, effect, self) || usedWhileUp(effect, { ...self, card })) continue;
    if (effect.momentText && (boardNeedsProblem(effect, latest.guestBoard, latest.hostBoard, card) || timingProblem(effect, latest.duel, BOT, card))) continue;
    if (effectBlocked(card, effect, self)) continue;
    if (effect.steps.length === 1 && effect.steps[0].do === 'special') { await useSpecial(card, effect.steps[0].name, { ...self, card }); continue; }
    const plan = await planEffect({ card, effect, mine: structuredClone(latest.guestBoard), theirs: structuredClone(latest.hostBoard), self: { ...self, card }, me: BOT, opponent: HOST, mainDeck: botDeck, extraDeck: botExtra, turn: latest.duel && latest.duel.turn });
    if (!plan || plan.gain <= 0) { log(`${card.name}'s effect isn't worth it now.`); continue; }
    // Its Set Trap for this moment (moments.js): turned face-up first.
    let used = card;
    if (flip) {
      if (lockedOut(latest, card)) continue;
      const st = structuredClone(latest.guestBoard.st);
      const slot = st[self.index] && st[self.index].card ? st[self.index].card : st[self.index];
      if (!slot || !slot.set || !sameCopy(slot, card)) continue;
      used = { ...slot, set: false };
      st[self.index] = used;
      await patch({ 'guestBoard.st': st });
    }
    await carryOut(used, effect, { ...self, card: used }, structuredClone(latest.guestBoard));
  }
}

// A FLIP effect of its own kind (shared/special-flips.js), done by the server. FLIP effects
// aren't optional, so the bot always carries it out: A Cat of Ill Omen puts its strongest-looking
// Trap on top, Big Eye puts its monsters with the most ATK first.
async function useSpecial(card, name, self) {
  const request = { name, id: card.id };
  if (name === 'A Cat of Ill Omen') {
    const trap = botDeck.find((c) => /Trap/.test(c.type || '') && /destroy/i.test(c.desc || '')) || botDeck.find((c) => /Trap/.test(c.type || ''));
    if (trap) request.choice = trap.id;
  }
  if (name === 'Big Eye') {
    const { top = [] } = await deckRequest('special', request);
    request.order = [...top].sort((a, b) => (Number(b.atk) || 0) - (Number(a.atk) || 0)).map((c) => c.id);
  }
  const worth = (c) => Math.max(Number(c.atk) || 0, Number(c.def) || 0);
  if (name === 'Monster Gate') {
    // Tribute its weakest monster; without one it doesn't use the card.
    const own = (latest.guestBoard.m1 || []).map((slot) => (slot && slot.card ? slot.card : slot)).filter((c) => c && c.exists && !sameCopy(c, card));
    if (!own.length) return;
    request.choice = own.sort((a, b) => worth(a) - worth(b))[0].id;
  }
  if (name === 'Elemental HERO Prisma') {
    const deckNames = new Set(botDeck.filter((c) => /Monster/.test(c.type || '')).map((c) => c.name));
    const fusion = (botExtra || []).find((c) => /Fusion/.test(c.type || '') && namedMaterials(c).some((n) => deckNames.has(n)));
    if (!fusion) return;
    request.fusionId = fusion.id;
    request.choice = namedMaterials(fusion).find((n) => deckNames.has(n));
  }
  // Each player, and your hand and field (the server carries them out).
  const slotsOf = (b, row) => ((b && b[row]) || []).map((slot, index) => ({ c: slot && slot.card ? slot.card : slot, index })).filter((x) => x.c && x.c.exists);
  const weakest = (hand, n) => [...(hand || [])].sort((a, b) => worth(a) - worth(b)).slice(0, n).map((c) => c.id);
  if (name === 'Nobleman of Crossout') {
    const down = slotsOf(latest.hostBoard, 'm1').find((x) => x.c.set);
    if (!down) return;
    request.choice = { board: 'theirs', index: down.index };
  }
  if (name === 'Nobleman of Extermination') {
    const down = slotsOf(latest.hostBoard, 'st').find((x) => x.c.set);
    if (!down) return;
    request.choice = { board: 'theirs', index: down.index };
  }
  if (name === 'Artifact Durendal') return; // the bot keeps its materials
  if (name === 'Trishula, Dragon of the Ice Barrier') {
    request.hand = (latest.hostBoard.hand || []).length > 0;
    // Its strongest face-up monster, else a set Spell/Trap, else any monster.
    const up = slotsOf(latest.hostBoard, 'm1').filter((x) => !x.c.set).sort((a, b) => worth(b.c) - worth(a.c))[0];
    const setST = slotsOf(latest.hostBoard, 'st').find((x) => x.c.set);
    const anyMonster = slotsOf(latest.hostBoard, 'm1')[0];
    if (up) request.field = { row: 'm1', index: up.index };
    else if (setST) request.field = { row: 'st', index: setST.index };
    else if (anyMonster) request.field = { row: 'm1', index: anyMonster.index };
    const gy = [...(latest.hostBoard.graveyard || [])].sort((a, b) => worth(b) - worth(a))[0];
    if (gy) request.gy = gy.id;
  }
  // Magical Mallet: its weakest half of the hand goes back. Into the Void: only with 3 or more cards.
  if (name === 'Magical Mallet') { const hand = latest.guestBoard.hand || []; request.choice = weakest(hand, Math.floor(hand.length / 2)); }
  if (name === 'Into the Void' && (latest.guestBoard.hand || []).length < 3) return;
  if (VIRUS_TRIBUTE[name]) {
    const own = virusTributes(name, latest.guestBoard).sort((a, b) => worth(a.c) - worth(b.c));
    if (!own.length) return;
    request.choice = own[0].c.id;
    if (name === 'Eradicator Epidemic Virus') request.declare = 'trap';
  }
  try {
    const negated = await negatedByYou(card, self);
    if (negated) { log(`${name} was negated.`); return; }
    if (name === 'Dark World Dealings' || name === 'Hand Destruction') {
      const n = name === 'Hand Destruction' ? 2 : 1;
      let hand = latest.guestBoard.hand || [];
      if (name === 'Dark World Dealings') {
        const first = await deckRequest('special', request);
        hand = first.hand || hand;
        request.step = 'discard';
      }
      // You choose yours on your screen (duel.pendingChoice); without an answer the server picks.
      const at = Date.now();
      await api.update('rooms', ROOM, { 'duel.pendingChoice': { kind: 'discard', n, by: BOT, board: 'guestBoard', chooser: latest.host, at, turn: latest.duel && latest.duel.turn, name } });
      const answer = await choiceAnswered(at);
      request.mine = weakest(withoutOne(hand, card).filter(Boolean), n);
      request.theirs = answer ? answer.ids : null;
    }
    if (name === 'Crystal Seer') {
      const { top = [] } = await deckRequest('special', request);
      if (!top.length) return;
      request.choice = ([...top].sort((a, b) => worth(b) - worth(a))[0]).id;
    }
    if (name === 'Pot of Duality') {
      // Adds the strongest monster it sees, else the first card.
      const { top = [] } = await deckRequest('special', request);
      if (!top.length) return;
      request.choice = ([...top].filter((c) => /Monster/.test(c.type || '')).sort((a, b) => worth(b) - worth(a))[0] || top[0]).id;
    }
    if (name === 'Allure of Darkness' || name === 'Common Charity') {
      const first = await deckRequest('special', request);
      if (!first.options) { botDeck = first.mainDeck || botDeck; log(`Carried out ${name}: ${first.text}`); latest = (await getDoc(api, 'rooms', ROOM)) || latest; return; }
      request.step = 'banish';
      request.choice = [...first.options].sort((a, b) => worth(a) - worth(b))[0].id;
    }
    if (name === 'Reasoning') {
      // You declare a Level: the bot asks through duel.pendingChoice and waits for your answer.
      const at = Date.now();
      await api.update('rooms', ROOM, { 'duel.pendingChoice': { kind: 'declareLevel', by: BOT, board: 'guestBoard', chooser: latest.host, at, turn: latest.duel && latest.duel.turn, name } });
      const answer = await choiceAnswered(at);
      if (!answer) { log(`${name}: no Level was declared.`); return; }
      request.level = answer.level;
    }
    const r = await deckRequest('special', request);
    botDeck = r.mainDeck || botDeck;
    log(`Carried out ${name}: ${r.text}`);
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  } catch (err) {
    log(`${name} failed:`, err.message);
  }
}

// Creature Swap (shared/creature-swap.js): the bot gives its weakest monster (a face-down one
// counts as weak, since you don't know what it is).
let answeredChoice = null;
let answeredKeep = null;
// A failed answer is tried again, except a step the bot may have half carried out (ownStep, bait:
// you can close that question from the Duel Menu).
async function answerChoice() {
  try { await answerChoiceNow(); } catch (err) {
    const p = latest.duel && latest.duel.pendingChoice;
    if (p && answeredChoice === p.at && !['ownStep', 'bait'].includes(p.kind)) answeredChoice = null;
    throw err;
  }
}
async function answerChoiceNow() {
  // Rivalry of Warlords or Gozen Match: the bot keeps the Type (Attribute) with the most ATK.
  const keep = latest.duel && latest.duel.keepGroup && latest.duel.keepGroup.guestBoard;
  if (keep && answeredKeep !== keep.at) {
    answeredKeep = keep.at;
    const key = (c) => (keep.kind === 'oneType' ? c.race : c.attribute);
    const mine = (latest.guestBoard.m1 || []).map((slot) => (slot && slot.card ? slot.card : slot)).filter((c) => c && c.exists && !c.set);
    const total = (k) => mine.filter((c) => key(c) === k).reduce((s, c) => s + (Number(c.atk) || 0), 0);
    const pick = [...keep.options].sort((a, b) => total(b) - total(a))[0];
    await api.update('rooms', ROOM, { 'duel.keepAnswer.guestBoard': pick });
    log(`${keep.name}: kept ${pick} monsters.`);
  }
  // What goes instead of the bot's monster (saving.js): its weakest card.
  const saving = choosingInstead(latest, BOT);
  if (saving && saving.options.length) {
    const pick = [...saving.options].sort((a, b) => (Number(a.card.atk) || 0) - (Number(b.card.atk) || 0))[0];
    await patch({ 'duel.savingAnswer': { key: saving.key, uid: copyKey(pick.card) } });
    log(`${pick.card.name} goes instead of ${saving.card.name}.`);
  }
  const p = latest.duel && latest.duel.pendingChoice;
  if (!p || choiceFor(latest.duel) !== BOT) return;
  // Your Dark World Dealings or Hand Destruction: the bot sends its weakest cards.
  if (p.kind === 'discard') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    const ids = [...(latest.guestBoard.hand || [])].sort((a, b) => Math.max(Number(a.atk) || 0, Number(a.def) || 0) - Math.max(Number(b.atk) || 0, Number(b.def) || 0)).slice(0, p.n || 1).map((c) => c.id);
    await api.update('rooms', ROOM, { 'duel.choiceAnswer': { at: p.at, by: BOT, ids } });
    log(`${p.name}: sent ${ids.length} card${ids.length === 1 ? '' : 's'}.`);
    return;
  }
  // Your Share the Pain: the bot gives up its weakest card; your target it moved: its weakest too.
  if (p.kind === 'field') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    const cardAt = (o) => { const z = ((latest[o.board] || {})[o.zone === 'monsters' ? 'm1' : 'st'] || [])[o.index]; return z && z.card ? z.card : z; };
    const worth1 = (c) => (!c ? 0 : c.set ? 500 : Math.max(Number(c.atk) || 0, Number(c.def) || 0));
    const picks = (p.options || []).map((o, i) => ({ i, w: worth1(cardAt(o)) })).sort((a, b) => a.w - b.w).slice(0, p.n || 1).map((x) => x.i);
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, picks } });
    log(`${p.name}: chose ${picks.length} card${picks.length === 1 ? '' : 's'}.`);
    return;
  }
  // Your Painful Choice, Ordeal of a Traveler: any of the answers.
  if (p.kind === 'option') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    // Stopping your effect ("Let it happen" is the last answer): with a reveal, or a payment it can spare.
    const stops = (p.options || []).includes('Let it happen');
    const spare = !/^Pay/.test((p.options || [])[0] || '') || (Number(latest.guestBoard.lifePoints) || 0) > 3000;
    const index = stops ? (spare ? 0 : p.options.length - 1) : Math.floor(Math.random() * Math.max(1, (p.options || []).length));
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, index } });
    log(`${p.name}: chose ${(p.options || [])[index]}.`);
    return;
  }
  // Your Xyz Xtreme !!: the bot reveals its strongest Xyz Monster of a low enough Rank.
  if (p.kind === 'revealXyz') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    await refreshDeck();
    const best = botExtra.filter((c) => c && matchesFilter(c, { kind: 'monster', frame: 'xyz', rankMax: Number((p.options || [])[0]) || 0 })).sort((a, b) => (Number(b.atk) || 0) - (Number(a.atk) || 0))[0];
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, card: best ? { name: best.name, atk: Number(best.atk) || 0 } : null } });
    log(`${p.name}: revealed ${best ? best.name : 'nothing'}.`);
    return;
  }
  // Your Question: with few monsters there it remembers which is at the bottom, or else it guesses.
  if (p.kind === 'name') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    const there = (latest.hostBoard.graveyard || []).filter((c) => c && /Monster/.test(c.type || ''));
    const said = there.length ? there[there.length <= 3 ? 0 : Math.floor(Math.random() * there.length)].name : '';
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, name: said } });
    log(`${p.name}: said ${said}.`);
    return;
  }
  // Your Magician's Circle: the bot carries out its half with its own Deck.
  if (p.kind === 'ownStep') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    await refreshDeck();
    const step = (p.options || [])[0];
    if (step) await carryOut({ id: `choice-${p.at}`, name: p.name, type: 'Spell Card' }, { text: p.text, steps: p.options, note: null, from: [], noResponse: true }, { side: 'mine', zone: 'none', index: -1, id: null }, structuredClone(latest.guestBoard));
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, done: true } });
    return;
  }
  // Your Bait Doll on the bot's Set card.
  if (p.kind === 'bait') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    await refreshDeck();
    const at = (p.options || [])[0], b = structuredClone(latest.guestBoard), slot = at && b.st[at.index], card = slot && slot.card ? slot.card : slot;
    if (card && card.exists && card.set && copyKey(card) === at.uid) {
      const up = { ...card, set: false }, self = { side: 'mine', zone: 'spelltraps', index: at.index, id: card.id, card: up }, trap = /Trap/.test(card.type || '');
      b.st[at.index] = up;
      const judged = trap ? baited(up, { mine: b, theirs: latest.hostBoard, duel: latest.duel, user: BOT, self, mainDeck: botDeck, extraDeck: botExtra, turn: latest.duel && latest.duel.turn }) : null;
      const event = { by: BOT, kind: 'effect', name: 'Bait Doll', steps: [`Reveal ${card.name}: ${!trap ? "it isn't a Trap Card, so it stays face-down" : !judged ? "its timing is wrong, so it's destroyed" : "it's activated"}`] };
      if (!trap) await patch({ 'duel.event': event });
      else {
        await patch({ 'guestBoard.st': b.st, 'duel.event': event });
        if (judged && judged.effect) await carryOut(up, { ...judged.effect, noResponse: true }, self, b);
        const now = structuredClone(latest.guestBoard), left = now.st[at.index], here = left && left.card ? left.card : left;
        if (here && here.exists && copyKey(here) === at.uid && (!judged || leavesAfterUse(here))) {
          const r = applyStep({ mine: now, theirs: structuredClone(latest.hostBoard), step: { do: 'move', to: 'graveyard', ...(judged ? {} : { destroy: true }), pick: { from: ['spelltraps'], side: 'mine', filter: {}, n: 1 } }, picks: [{ ...self, card: here }], me: BOT, opponent: HOST, turn: latest.duel && latest.duel.turn });
          await patch({ 'guestBoard.st': r.mine.st, 'guestBoard.graveyard': r.mine.graveyard });
        }
      }
    }
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, done: true } });
    return;
  }
  // Your Reasoning: the bot declares Level 4, the most common Level in a Deck.
  if (p.kind === 'declareLevel') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    await api.update('rooms', ROOM, { 'duel.choiceAnswer': { at: p.at, by: BOT, level: 4 } });
    log(`Declared Level 4 for ${p.name}.`);
    return;
  }
  // Your Inferno Reckless Summon: the bot picks the face-up monster it has the most other copies
  // of in its hand and graveyard (the strongest, on a tie), to Special Summon them.
  if (p.kind === 'infernoPick') {
    if (answeredChoice === p.at) return;
    answeredChoice = p.at;
    const up = faceUpMonsters(latest, 'guestBoard');
    if (!up.length) return;
    const copies = (card) => { const names = namesNow(card); return [[latest.guestBoard.hand, false], [latest.guestBoard.graveyard, true]].reduce((n, [list, inGrave]) => n + (list || []).filter((c) => summonableCopy(c, names, inGrave)).length, 0); };
    const pick = [...up].sort((x, y) => copies(y.card) - copies(x.card) || (Number(y.card.atk) || 0) - (Number(x.card.atk) || 0))[0];
    await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, index: pick.index, id: pick.card.id } });
    log(`${p.name}: chose ${pick.card.name}.`);
    return;
  }
  const options = swappable(latest.guestBoard, latest.hostBoard);
  if (!options.length) return;
  const worth = (c) => (c.set ? 500 : Math.max(Number(c.atk) || 0, Number(c.def) || 0));
  const pick = options.sort((x, y) => worth(x.card) - worth(y.card))[0];
  await patch({ 'duel.choiceAnswer': { at: p.at, by: BOT, index: pick.index, id: pick.card.id } });
  log(`Creature Swap: gave ${pick.card.name}.`);
}

// Hand traps (shared/hand-traps.js), in your turn: Droll & Lock Bird once you've added a card from
// your Deck to your hand; Maxx "C" once you've started Special Summoning (it draws for the ones
// after). Then Maxx "C"'s draws.
const didIn = (room, user) => (room && room.duel && room.duel.did && room.duel.did.turn === room.duel.turn && room.duel.did[user]) || {};
async function handTraps(before) {
  if (over() || !latest.duel || latest.duel.turnPlayer !== HOST) return;
  const hand = latest.guestBoard.hand || [];
  const droll = hand.find((c) => c.name === 'Droll & Lock Bird');
  if (droll && (didIn(latest, HOST).deckAdds || 0) > (didIn(before, HOST).deckAdds || 0)) await useHandTrap(droll);
  const maxx = hand.find((c) => c.name === 'Maxx "C"');
  if (maxx && latest.duel.phase === 'main1' && (didIn(latest, HOST).specialEvents || 0) > 0) await useHandTrap(maxx);
  const draws = maxxDraws({ duel: latest.duel, me: BOT, them: HOST });
  if (draws) {
    for (let i = 0; i < draws.n; i++) {
      const r = await deckRequest('draw', { reason: 'effect' }).catch(() => null);
      if (r) botDeck = r.mainDeck || botDeck;
    }
    await patch({ 'duel.locks': draws.locks });
    log(`Maxx "C": drew ${draws.n} card${draws.n === 1 ? '' : 's'}.`);
  }
}
async function useHandTrap(card) {
  const effect = handTrapEffect(card);
  if (handTrapProblem(card, { duel: latest.duel, me: BOT, them: HOST })) return;
  const index = latest.guestBoard.hand.findIndex((c) => sameCopy(c, card));
  if (index < 0 || usedAlready(latest.duel, BOT, card, effect, { zone: 'hand', index })) return;
  const me = structuredClone(latest.guestBoard);
  me.hand.splice(index, 1);
  me.graveyard.push(asGraveCard(card));
  await patch({ 'guestBoard.hand': me.hand, 'guestBoard.graveyard': me.graveyard });
  const self = { side: 'mine', zone: 'graveyard', index: me.graveyard.length - 1, id: card.id, card };
  const negated = await negatedByYou(card, self);
  const duel = latest.duel;
  const fields = { 'duel.event': { by: BOT, kind: 'effect', name: card.name, steps: [HAND_TRAPS[card.name]] } };
  if (!negated) fields['duel.locks'] = [...(duel.locks || []).filter((l) => l && l.turn === duel.turn), handTrapLock(card, { duel, me: BOT, them: HOST })];
  const used = useEntry(duel, BOT, card, effect, { zone: 'hand', index });
  if (used) fields['duel.used'] = [...(duel.used || []).filter((u) => u && (u.duel || u.turn === duel.turn)), used];
  await patch(fields);
  log(negated ? `${card.name} was negated.` : `Used ${card.name}.`);
}

// The turn's restrictions (shared/turn-locks.js, restrictions.js): whether they stop the bot
// using this effect, or Summoning this monster this way ('normal', 'set' or 'special').
function effectBlocked(card, effect, self, quiet = false) {
  const problems = lockProblems(latest, BOT, { kind: 'activate', card, effect, zone: (self && self.zone) || null });
  const fiend = monsterEffectsBlocked(card, [latest.guestBoard, latest.hostBoard]);
  if (fiend && !sameCopy(fiend, card)) problems.push(`${fiend.name} stops monster effects`);
  for (const kind of effectActions(effect)) {
    problems.push(...lockProblems(latest, BOT, { kind, using: card }));
    if (kind === 'special') problems.push(...summonProblems({ name: 'a monster', type: 'Effect Monster' }, { how: 'special', using: card, boards: [latest.guestBoard, latest.hostBoard], duel: latest.duel, username: BOT }).filter((p) => /^You activated/.test(p)));
  }
  const attackStep = attackStepProblem(effect, latest.duel, BOT);
  if (attackStep) problems.push(attackStep);
  const own = ownNeedsProblem(effect, latest.guestBoard, card, latest.duel, latest.hostBoard);
  if (own) problems.push(own);
  const banishCost = banishCostProblem(effect, latest.guestBoard, latest.hostBoard);
  if (banishCost) problems.push(banishCost);
  const material = materialNeedsProblem(effect, card);
  if (material) problems.push(material);
  const board = boardNeedsProblem(effect, latest.guestBoard, latest.hostBoard, card);
  if (board) problems.push(board);
  const handNeeds = handNeedsProblem(effect, latest.hostBoard);
  if (handNeeds) problems.push(handNeeds);
  const needs = turnNeedsProblem(effect, latest.duel, BOT, card);
  if (needs) problems.push(needs);
  if (problems.length && !quiet) log(`Not using ${card.name}: ${problems[0]}`);
  return problems.length > 0;
}
const summonProblem = (card, how) => [...lockProblems(latest, BOT, { kind: how, card }), ...summonProblems(card, { how, boards: [latest.guestBoard, latest.hostBoard], duel: latest.duel, username: BOT }).filter((p) => /^You activated/.test(p))][0] || null;
function summonBlocked(card, how) {
  const problem = summonProblem(card, how);
  if (problem) log(`Not Summoning ${card.name}: ${problem}`);
  return !!problem;
}

// ---- Damage Step tricks (Honest, Rush Recklessly...) ----
// How a battle in the room would go for the bot: the bot's gain in board value.
function battleScore(room) {
  const pending = room.duel && room.duel.pendingAttack;
  if (!pending) return 0;
  const ab = pending.by === BOT ? 'guestBoard' : 'hostBoard', db = ab === 'guestBoard' ? 'hostBoard' : 'guestBoard';
  const target = pending.targetIndex == null ? null : room[db].m1[pending.targetIndex];
  const b = battleStats(room, { attackerBoard: ab, attackerIndex: pending.attackerIndex, defenderBoard: db, targetIndex: pending.targetIndex, targetSet: !!(target && target.set) });
  if (!b.attacker) return 0;
  const r = applyModifiers(battle(b.attacker, b.target, { attackerBoard: room[ab], defenderBoard: room[db], turn: room.duel.turn }), pending.modifiers || {});
  const worth = (c) => (c ? Math.max(atk(c), Number(c.def) || 0) + 200 : 0);
  const botAttacks = ab === 'guestBoard';
  let v = 0;
  if (r.targetDestroyed) v += botAttacks ? worth(b.target) : -worth(b.target);
  if (r.attackerDestroyed) v += botAttacks ? -worth(b.attacker) : worth(b.attacker);
  v += 0.5 * ((botAttacks ? 1 : -1) * (r.damageToDefender || 0) + (botAttacks ? -1 : 1) * (r.damageToAttacker || 0));
  return v;
}

// Uses the bot's best battle trick for this battle, when it changes the battle by more than the
// card is worth. role: 'attacker' | 'defender'. Returns true when one was used.
async function useBestTrick(role) {
  const room = latest;
  const now = battleScore(room);
  let best = null;
  for (const option of findBattleTricks(room, role)) {
    const r = useBattleTrick(room, role, option, BOT);
    if (!r) continue;
    let after = { ...room, [r.boardName]: { ...room[r.boardName], ...r.board }, duel: { ...room.duel, boosts: [...(room.duel.boosts || []), ...r.boosts] } };
    for (const [path, value] of Object.entries(r.writes || {})) { const [b, k] = path.split('.'); if (b === 'hostBoard' || b === 'guestBoard') after = { ...after, [b]: { ...after[b], [k]: value } }; }
    const gain = battleScore(after) - now;
    if (gain > 400 && (!best || gain > best.gain)) best = { option, r, gain };
  }
  if (!best) return false;
  const { r, option } = best;
  const fields = { 'duel.boosts': [...(room.duel.boosts || []), ...r.boosts], 'duel.event': [r.event] };
  for (const key of ['hand', 'st', 'graveyard']) if (r.board[key]) fields[`${r.boardName}.${key}`] = r.board[key];
  Object.assign(fields, r.writes || {});
  await patch(fields);
  latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  log(`Used ${option.card.name} in the Damage Step: ${option.trick.text}`);
  return true;
}

// The bot's own attack, after you answered: it may use a trick, then works the battle out, as
// your screen's Damage Step does.
// The battling monster's own effects for before damage (Yubel, Paladin of White Dragon, Neo-Spacian
// Grand Mole): the bot uses every one it has, each once per battle. Returns true when one was used.
async function useBattleEffects(role) {
  let usedAny = false;
  for (let guard = 0; guard < 4; guard++) {
    const option = damageStepOptions(latest, role)[0];
    if (!option) break;
    await patch(battleEffectUsedWrite(latest, option));
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    await carryOut(option.card, option.trick.effect, option.self);
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    usedAny = true;
    if (!latest.duel || !latest.duel.pendingAttack) break;
  }
  return usedAny;
}

// You got a monster after its direct attack was declared: it attacks a monster that's worth it, or
// calls the attack off.
async function chooseAgain() {
  if (await waitForTheirEffect() && !(latest.duel && latest.duel.pendingAttack)) return;
  const p = latest.duel && latest.duel.pendingAttack;
  if (!p || p.by !== BOT || p.status !== 'replay') return;
  const attacked = [...(latest.duel.attacks || [])];
  const mine = attacked.lastIndexOf(p.attackerIndex);
  if (mine >= 0) attacked.splice(mine, 1); // this attack itself
  const choice = chooseAttack({ me: latest.guestBoard, them: latest.hostBoard, turn: latest.duel.turn, attacked, stats: statsFn(latest), duel: { ...latest.duel, attacks: attacked }, only: p.attackerIndex });
  if (!choice) { log(`${p.attackerName} calls off its attack.`); return patch({ 'duel.pendingAttack': null, 'duel.event': { by: BOT, kind: 'cancelled' } }); }
  const card = choice.targetIndex == null ? null : latest.hostBoard.m1[choice.targetIndex];
  log(`${p.attackerName} attacks ${card ? (card.set ? 'a face-down monster' : card.name) : 'you directly'} instead.`);
  await patch(chosenAgain(p, card ? { index: choice.targetIndex, card } : null));
}

async function finishOwnAttack() {
  await useBattleEffects('attacker');
  if (!latest.duel || !latest.duel.pendingAttack) return;
  await useBestTrick('attacker');
  const pending = latest.duel && latest.duel.pendingAttack;
  if (!pending || pending.by !== BOT) return;
  const me = structuredClone(latest.guestBoard), them = structuredClone(latest.hostBoard);
  const attacker = me.m1[pending.attackerIndex];
  const target = pending.targetIndex == null ? null : them.m1[pending.targetIndex];
  if (!attacker || !attacker.exists || !isIt(attacker, pending.attackerUid ?? pending.attackerId)) return patch({ 'duel.pendingAttack': null, 'duel.event': { by: BOT, kind: 'attackerGone' } });
  if (pending.targetIndex != null && (!target || !target.exists || !isIt(target, pending.targetUid ?? pending.targetId))) return patch({ 'duel.pendingAttack': null, 'duel.event': { by: BOT, kind: 'targetGone' } });
  const b = battleStats(latest, { attackerBoard: 'guestBoard', attackerIndex: pending.attackerIndex, defenderBoard: 'hostBoard', targetIndex: pending.targetIndex, targetSet: !!(target && target.set) });
  const r = applyModifiers(battle(b.attacker, b.target, { attackerBoard: me, defenderBoard: them, turn: latest.duel.turn }), pending.modifiers || {});
  if (target && target.set) them.m1[pending.targetIndex] = { ...target, set: false };
  for (const { side, after } of r.saved || []) {
    const [row, i] = side === 'target' ? [them.m1, pending.targetIndex] : [me.m1, pending.attackerIndex];
    if (row[i]?.exists) row[i] = markSaved(row[i], r.turn, after);
  }
  if (target && r.targetDestroyed) { them.graveyard.push(toGrave(them.m1[pending.targetIndex])); them.m1[pending.targetIndex] = emptySlot(); }
  if (r.attackerDestroyed) { me.graveyard.push(toGrave(me.m1[pending.attackerIndex])); me.m1[pending.attackerIndex] = emptySlot(); }
  const fields = { 'guestBoard.m1': me.m1, 'guestBoard.graveyard': me.graveyard, 'hostBoard.m1': them.m1, 'hostBoard.graveyard': them.graveyard, 'duel.pendingAttack': null };
  if (r.damageToDefender || r.gainToDefender) fields['hostBoard.lifePoints'] = Math.max(0, (them.lifePoints ?? 8000) + (r.gainToDefender || 0) - r.damageToDefender);
  if (r.damageToAttacker) fields['guestBoard.lifePoints'] = Math.max(0, (me.lifePoints ?? 8000) - r.damageToAttacker);
  await patch(fields);
}

// Synchro and Xyz Summons from the Extra Deck, while one is worth making (at most 2 a turn).
// Ritual Summons a Ritual Monster from the hand with a Ritual Spell from the hand, the way the
// duel screen does (finishRitualSummon): the Tributes and the Spell go to the graveyard.
async function ritualSummon() {
  if (over() || roomGone) return;
  const me = structuredClone(latest.guestBoard);
  const choice = chooseRitual({ me, deck: botDeck || [] });
  if (!choice || summonBlocked(choice.monster, 'special')) return;
  const { monster, spell, tributes, fromDeck } = choice;
  const zone = SLOTS.find((i) => vacant(me.m1[i]) || tributes.some((t) => t.from === 'monsters' && t.index === i));
  if (!zone) return;
  const before = structuredClone(latest);
  const sent = [];
  for (const card of fromDeck) {
    const r = await deckRequest('take', { pile: 'mainDeck', id: card.id, uid: card.uid }).catch(() => ({}));
    if (r.card) sent.push(asGraveCard(r.card));
  }
  if (fromDeck.length) {
    if (!sent.length) return;
    await deckRequest('shuffle').catch(() => {});
    botDeck = (botDeck || []).filter((c) => !fromDeck.some((x) => sameCopy(x, c)));
  }
  for (const t of tributes.filter((x) => x.from === 'monsters')) { sent.push(asGraveCard(me.m1[t.index])); me.m1[t.index] = emptySlot(); }
  const handTributes = new Set(tributes.filter((x) => x.from === 'hand').map((x) => copyKey(x.card)));
  for (const c of me.hand.filter((x) => handTributes.has(copyKey(x)))) sent.push(asGraveCard(c));
  me.hand = me.hand.filter((c) => !handTributes.has(copyKey(c)) && !sameCopy(c, monster) && !sameCopy(c, spell));
  me.graveyard = [...me.graveyard, ...sent, asGraveCard(spell)];
  me.lifePoints = (Number(me.lifePoints) || 0) - ritualPay(spell, monster);
  me.m1[zone] = { ...monster, exists: true, set: false, defensePosition: false, user: BOT, specialSummoned: true, ritualBy: copyKey(spell), ritualTributes: tributes.map((t) => copyKey(t.card)) };
  await patch({
    'guestBoard.hand': me.hand, 'guestBoard.m1': me.m1, 'guestBoard.graveyard': me.graveyard, ...(ritualPay(spell, monster) ? { 'guestBoard.lifePoints': me.lifePoints } : {}),
    'duel.event': { by: BOT, kind: 'ritual', name: monster.name, spell: spell.name, tributes: (fromDeck.length ? fromDeck : tributes.map((t) => t.card)).map((c) => c.name), ...(fromDeck.length ? { fromDeck: true } : {}) },
  });
  log(`Ritual Summoned ${monster.name} (ATK ${atk(monster)}) with ${spell.name}`);
  await useTriggers(before, tributes.filter((t) => t.from === 'monsters').map((t) => t.card));
}

// Double Summon: a second Normal Summon this turn (shared/special-flips.js extraNormalSummon).
async function secondNormalSummon(duel) {
  // Constellar Leonis and the like (lasting-rules.js lastingExtraNormal): one more, for that kind of
  // monster, chosen from the cards in hand it allows.
  const lasting = !extraNormalSummon(latest.duel, BOT) && lastingExtraNormal(latest, 'guestBoard', null);
  if (over() || roomGone || !(extraNormalSummon(latest.duel, BOT) || lasting)) return;
  const done = latest.duel && latest.duel.normalSummon;
  if (!done || done.turn !== duel.turn || done.by !== BOT || (done.count || 1) >= 2) return;
  const me = structuredClone(latest.guestBoard);
  const pool = lasting ? { ...me, hand: me.hand.filter((c) => lastingExtraNormal(latest, 'guestBoard', c)) } : me;
  const summon = chooseSummon({ me: pool, them: latest.hostBoard });
  if (!summon || summonBlocked(summon.card, summon.set ? 'set' : 'normal')) return;
  if (lasting && !lastingExtraNormal(latest, 'guestBoard', summon.card, summon.set)) return;
  const { card, set, tributes } = summon;
  const before = structuredClone(latest);
  const tributed = tributes.map((i) => me.m1[i]).filter((c) => c && c.exists);
  for (const i of tributes) { me.graveyard.push(asGraveCard(me.m1[i])); me.m1[i] = emptySlot(); }
  const slot = SLOTS.find((i) => vacant(me.m1[i]));
  if (!slot) return;
  me.hand.splice(me.hand.findIndex((c) => sameCopy(c, card)), 1);
  me.m1[slot] = { ...card, exists: true, set, defensePosition: set };
  await patch({ 'guestBoard.hand': me.hand, 'guestBoard.m1': me.m1, 'guestBoard.graveyard': me.graveyard, 'duel.normalSummon': { ...done, count: 2, name: set ? done.name : card.name } });
  log(set ? 'Set a second monster (Double Summon)' : `Summoned ${card.name} with Double Summon (ATK ${atk(card)})`);
  await useTriggers(before, tributed);
}

async function extraSummons() {
  for (let n = 0; n < 2 && !over() && !roomGone; n++) {
    const me = structuredClone(latest.guestBoard);
    const choice = chooseExtraSummon({ me, them: latest.hostBoard, extra: botExtra, duel: latest.duel, username: BOT });
    if (!choice) return;
    if (summonBlocked(choice.card, 'special')) return;
    if (!await extraSummon(choice)) return;
  }
}
async function extraSummon({ card, kind, materials }) {
    const me = structuredClone(latest.guestBoard);
    const taken = await deckRequest('take', { pile: 'extraDeck', id: card.id, uid: card.uid }).catch(() => ({}));
    if (!taken.card) { log(`Couldn't take ${card.name} from the Extra Deck.`); return false; }
    botExtra = botExtra.filter((c, i) => i !== botExtra.findIndex((x) => sameCopy(x, card)));
    const before = structuredClone(latest);
    const used = materials.map((i) => me.m1[i]);
    const xyzMaterials = [];
    for (const i of materials) {
      const { xyzMaterials: under = [], ...rest } = me.m1[i];
      const off = { ...rest, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 };
      if (kind === 'xyz') xyzMaterials.push(off, ...under); else me.graveyard.push(off, ...under);
      me.m1[i] = emptySlot();
    }
    me.m1[materials[0]] = { ...taken.card, exists: true, set: false, defensePosition: false, user: BOT, specialSummoned: true, ...(kind === 'xyz' ? { xyzMaterials } : {}) };
    const fields = { 'guestBoard.m1': me.m1, 'guestBoard.graveyard': me.graveyard };
    if (kind === 'synchro') fields['duel.event'] = { by: BOT, kind: 'synchro', name: card.name, materials: used.map((c) => c.name) };
    await patch(fields);
    log(`${kind === 'xyz' ? 'Xyz' : 'Synchro'} Summoned ${card.name} (ATK ${atk(card)}) with ${used.map((c) => c.name).join(' and ')}`);
    await useTriggers(before);
    return true;
}

// Carries out an effect on the boards, then writes them, logs it and records a once-per-turn use.
// The bot's costs come first, as on the duel screen: the steps before the first non-cost one are
// carried out and written, then you may respond. A negated effect keeps its costs paid and still
// counts as used ("once per turn"). Returns { rest, paid, negated } (rest: the effect without
// its costs), or null when the costs couldn't be paid.
async function payThenAsk(card, effect, self, io, decks, want = null) {
  const first = effect.steps.findIndex((s) => !s.cost);
  const k = first < 0 ? effect.steps.length : first;
  let paid = [];
  if (k > 0) {
    const r = await runEffect({ card, effect: { ...effect, steps: effect.steps.slice(0, k) }, mine: structuredClone(latest.guestBoard), theirs: structuredClone(latest.hostBoard), self, me: BOT, opponent: HOST, io, decks, want, turn: latest.duel && latest.duel.turn });
    if (!r || r.done.length < k) return null;
    const fields = {};
    for (const key of ['m1', 'st', 'hand', 'graveyard', 'banishedZone', 'lifePoints']) {
      if (r.mine[key] !== undefined) fields[`guestBoard.${key}`] = r.mine[key];
      if (r.theirs[key] !== undefined) fields[`hostBoard.${key}`] = r.theirs[key];
    }
    // The cards the costs sent to a graveyard miss the timing of their "When ... : You can"
    // effects (shared/triggers.js).
    const arrived = [];
    for (const [after, before] of [[r.mine, latest.guestBoard], [r.theirs, latest.hostBoard]]) {
      const had = new Map();
      for (const c of (before && before.graveyard) || []) if (c) had.set(copyKey(c), (had.get(copyKey(c)) || 0) + 1);
      for (const c of (after && after.graveyard) || []) { if (!c) continue; const n = had.get(copyKey(c)) || 0; if (n > 0) had.set(copyKey(c), n - 1); else arrived.push(c); }
    }
    if (arrived.length) fields['duel.missedTiming'] = { ids: arrived.map((c) => c.id), uids: arrived.map(copyKey), at: Date.now(), source: { name: card.name, type: card.type, attribute: card.attribute, race: card.race } };
    await patch(fields);
    paid = r.done;
  }
  if (effect.noResponse) lastAnswer = null;
  const negated = effect.noResponse ? false : await negatedByYou(card, self);
  if (negated) {
    const duel = latest.duel;
    const fields = {};
    const used = duel ? useEntry(duel, BOT, card, effect, self) : null;
    if (used) fields['duel.used'] = [...(duel.used || []).filter((u) => u && (u.duel || u.turn === duel.turn)), used];
    const once = markWhileUp(latest.guestBoard, effect, self);
    if (once) fields[`guestBoard.${once.row}`] = once.list;
    if (Object.keys(fields).length) await patch(fields);
    if (paid.length) log(`Paid for ${card.name}: ${paid.map(describeStep).join('; ')}`);
  }
  return { rest: { ...effect, steps: effect.steps.slice(k) }, paid, negated };
}

async function carryOut(card, effect, self, me, want = null) {
  const decks = { mainDeck: [...botDeck], extraDeck: [...botExtra] };
  let searched = false;
  const io = {
    take: async (pile, c) => {
      const r = await deckRequest('take', { pile, id: c.id, uid: c.uid });
      if (!r.card) return null;
      decks[pile] = decks[pile].filter((x, i) => i !== decks[pile].findIndex((y) => sameCopy(y, c)));
      if (pile === 'mainDeck') { searched = true; botDeck = decks.mainDeck; } else botExtra = decks.extraDeck;
      return r.card;
    },
    draw: async () => {
      const r = await deckRequest('draw', { reason: 'effect' });
      if (!r.drawn) return null;
      botDeck = r.mainDeck || botDeck;
      decks.mainDeck = [...botDeck];
      return r.hand[r.hand.length - 1];
    },
    put: async (pile, c, position = 'shuffle') => { await deckRequest('put', { pile, card: c, position }); },
    mill: async (count) => { if (upOnField(latest.guestBoard, latest.hostBoard, 'Dimension Fortress Weapon')) return latest.guestBoard.graveyard || []; const r = await deckRequest('mill', { count, by: { name: card.name, type: card.type, race: card.race } }); botDeck = r.mainDeck || botDeck; decks.mainDeck = [...botDeck]; return r.graveyard; },
    show: async (cards, why) => { const at = Date.now(); await patch({ 'duel.shown': [...((latest.duel && latest.duel.shown) || []).slice(-8), ...cards.map((c) => ({ by: BOT, id: c.id, name: c.name, at, why }))] }); },
    theirDiscard: (n, name) => askHostDiscard(n, name),
    theirField: (options, n, name, text) => askHostField(options, n, name, text),
    theirOption: async (options, name, text) => { const a = await askHost('option', { options, text }, name); return a ? a.index : null; },
    turnPlayer: latest.duel && latest.duel.turnPlayer,
    spiritElimination: !!markOf(latest.duel, HOST, 'spiritElimination'),
    theirStep: async (step, { mine, theirs, name }) => {
      // What the bot has done so far goes on the board first, so your screen shows it.
      const fields = {};
      for (const key of ['m1', 'st', 'hand', 'graveyard', 'banishedZone', 'lifePoints']) { if (mine[key] !== undefined) fields[`guestBoard.${key}`] = mine[key]; if (theirs[key] !== undefined) fields[`hostBoard.${key}`] = theirs[key]; }
      await patch(fields);
      await askHost('ownStep', { options: [].concat(step), text: [].concat(step).map((s) => describeStep(s)).join('; ') }, name);
      return { mine: structuredClone(latest.guestBoard), theirs: structuredClone(latest.hostBoard) };
    },
  };
  const asked = await payThenAsk(card, effect, self, io, decks, want);
  if (!asked) { log(`${card.name} couldn't be carried out.`); return null; }
  if (asked.negated) return null;
  me = structuredClone(latest.guestBoard);
  // Its costs may have moved the card using it (Machina Fortress, once the cards beside it in the
  // hand are discarded).
  if (asked.paid.length && ['hand', 'graveyard'].includes(self.zone)) {
    const at = (me[self.zone] || []).findIndex((c) => c && sameCopy(c, card));
    if (at >= 0) self = { ...self, index: at };
  }
  const handBefore = new Set((me.hand || []).map((c) => c && c.id));
  const r = await runEffect({ card, answer: lastAnswer || (damageTurned(latest.duel, BOT) ? { reflect: 1 } : null), effect: asked.rest, mine: me, theirs: structuredClone(latest.hostBoard), self, me: BOT, opponent: HOST, io, decks, want, turn: latest.duel && latest.duel.turn });
  if (r) r.done = [...asked.paid, ...r.done];
  if (!r || !r.done.length) { log(`${card.name} couldn't be carried out.`); return null; }
  const fields = {};
  for (const key of ['m1', 'st', 'hand', 'graveyard', 'banishedZone', 'lifePoints']) {
    if (r.mine[key] !== undefined) fields[`guestBoard.${key}`] = r.mine[key];
    if (r.theirs[key] !== undefined) fields[`hostBoard.${key}`] = r.theirs[key];
  }
  fields['duel.event'] = { by: BOT, kind: 'effect', name: card.name, steps: r.done.map(describeStep) };
  const duel = latest.duel;
  // Your cards it returns to your Deck: the server puts them back (src/rules.js applyToTheirDeck).
  if (r.toTheirDeck && r.toTheirDeck.length) fields['duel.toTheirDeck'] = theirDeckField('hostBoard', r.toTheirDeck, Date.now());
  if (r.powerBond && duel) fields['duel.powerBond'] = [...(duel.powerBond || []).filter((x) => x && x.turn >= duel.turn), { user: BOT, turn: duel.turn, damage: r.powerBond }];
  // Cardcar D: the turn goes straight to the End Phase.
  if (duel && r.toEndPhase && duel.turnPlayer === BOT) { fields['duel.phase'] = 'end'; fields['duel.pendingAttack'] = null; }
  if (duel && r.skipDraw) fields['duel.skipDraws'] = (r.skipDraw === 'theirs' ? skipNextDraw(duel, latest.host, BOT) : skipNextDraw(duel, BOT)).skipDraws;
  if (duel && r.later && r.later.length) fields['duel.later'] = [...(duel.later || []).filter((x) => x && x.turn >= duel.turn), ...r.later.filter((x) => x.ids.length).map((x) => laterEntry(duel, { ...x.step, gainId: card.id }, { me: BOT, ids: x.ids, source: card.name }))];
  if (duel && r.atEnd && r.atEnd.length) fields['duel.atEnd'] = [...(duel.atEnd || []).filter((x) => x && x.turn >= duel.turn), ...r.atEnd.map((x) => ({ user: BOT, turn: duel.turn, ...x, source: card.name }))];
  if (duel && ((r.lockOpponent && r.lockOpponent.length) || (r.lockSelf && r.lockSelf.length))) fields['duel.locks'] = [...(duel.locks || []).filter((l) => l && l.turn >= duel.turn), ...(r.lockOpponent || []).map((st) => opponentLock(duel, st, { opponent: latest.host, source: card.name })), ...(r.lockSelf || []).map((st) => selfLock(duel, st, { me: BOT, source: card.name }))];
  // Effects used during damage calculation: this battle's result (shared/attack-responses.js).
  if (duel && duel.pendingAttack && r.battleMods && r.battleMods.length) {
    let d = duel;
    for (const mod of r.battleMods) { const w = battleModWrite(d, mod, BOT); if (w) d = { ...d, pendingAttack: { ...d.pendingAttack, modifiers: w['duel.pendingAttack.modifiers'] } }; }
    fields['duel.pendingAttack.modifiers'] = d.pendingAttack.modifiers;
  }
  // Krebons, Battle Fader: the attack stops; the Battle Phase ends.
  if (duel && (r.stopAttack || r.endBattle) && duel.pendingAttack) { fields['duel.pendingAttack'] = null; fields['duel.event'] = [fields['duel.event'], { by: BOT, kind: 'stopped' }]; }
  if (duel && r.endBattle && duel.phase === 'battle') fields['duel.phase'] = 'main2';
  // Sangan: no cards with the name of the card it added, for the rest of the turn (shared/turn-locks.js).
  if (duel && effect.note && NAME_LOCK.test(effect.note)) {
    const names = [...new Set((r.mine.hand || []).filter((c) => c && !handBefore.has(c.id)).map((c) => c.name))];
    if (names.length) fields['duel.locks'] = [...(duel.locks || []).filter((l) => l && l.turn === duel.turn), { by: BOT, turn: duel.turn, kind: 'name', names, source: card.name }];
  }
  const used = duel ? useEntry(duel, BOT, card, effect, self) : null;
  if (used) fields['duel.used'] = [...(duel.used || []).filter((u) => u && (u.duel || u.turn === duel.turn)), used];
  const once = markWhileUp(r.mine, effect, self);
  if (once) fields[`guestBoard.${once.row}`] = once.list;
  await patch(fields);
  // Don Zaloog: the server mills your Deck (server/src/special-effects.js).
  if (r.millTheirs && !upOnField(latest.guestBoard, latest.hostBoard, 'Dimension Fortress Weapon')) await deckRequest('special', { name: card.name, id: card.id, mill: r.millTheirs });
  if (r.banishTheirs) await deckRequest('special', { name: card.name, id: card.id, mill: r.banishTheirs, banish: true });
  if (r.drawTheirs) await deckRequest('special', { name: card.name, id: card.id, draw: r.drawTheirs });
  for (const declared of r.declaredNames || []) await deckRequest('special', { name: card.name, id: card.id, declared });
  if (searched) await deckRequest('shuffle');
  log(`Used ${card.name}: ${r.done.map(describeStep).join('; ')}`);
  return r;
}

// ---- the bot's turn (decisions in scripts/bot-brain.js) ----
const statsFn = (room) => (side, i) => withCurrentStats(room, side === 'mine' ? 'guestBoard' : 'hostBoard', i);

// Plays a Spell from the hand: puts it face-up in a Spell & Trap Zone, then carries out its effect
// with the bot's choices, the way the duel screen does.
async function useSpell(card, effect, want = null) {
  const me = structuredClone(latest.guestBoard);
  const slot = SPELL_SLOTS.find((i) => vacant(me.st[i]));
  if (!slot) return false;
  me.hand.splice(me.hand.findIndex((c) => sameCopy(c, card)), 1);
  me.st[slot] = { ...card, exists: true, set: false, defensePosition: false };
  await patch({ 'guestBoard.hand': me.hand, 'guestBoard.st': me.st });
  await carryOut(card, effect, { card: me.st[slot], side: 'mine', zone: 'spelltraps', index: slot, id: card.id }, structuredClone(latest.guestBoard), want);
  // A Normal or Quick-Play Spell goes to the graveyard once it resolves (a negated one is there already).
  const mine = structuredClone(latest.guestBoard);
  const here = mine.st[slot];
  if (leavesAfterUse(card) && here?.exists && sameCopy(here, card) && !here.equippedTo) {
    mine.st[slot] = emptySlot();
    await patch({ 'guestBoard.st': mine.st, 'guestBoard.graveyard': [...mine.graveyard, asGraveCard(here)] });
  }
  return true;
}

// Uses the Spells in the hand that leave the board clearly better for the bot (up to 3).
async function useGoodSpells() {
  for (let n = 0; n < 3 && !over(); n++) {
    const me = latest.guestBoard;
    const slot = SPELL_SLOTS.find((i) => vacant(me.st[i]));
    if (!slot) return;
    let best = null;
    for (const card of me.hand) {
      if (!/Spell/.test(card.type || '') || /Field|Equip|Continuous|Ritual/.test(card.race || '') || lockedOut(latest, card)) continue;
      if (effectBlocked(card, { text: '', steps: [], from: ['spelltraps'] }, null, true)) continue;
      const placed = structuredClone(me);
      placed.hand.splice(placed.hand.findIndex((c) => sameCopy(c, card)), 1);
      placed.st[slot] = { ...card, exists: true, set: false, spent: true };
      const self = { card: placed.st[slot], side: 'mine', zone: 'spelltraps', index: slot, id: card.id };
      for (const effect of effectsNow(card, 'spelltraps', { mine: placed, theirs: latest.hostBoard, turn: latest.duel.turn })) {
        if (!canUse(card, effect, self)) continue;
        const plan = await planEffect({ card, effect, mine: structuredClone(placed), theirs: structuredClone(latest.hostBoard), self, me: BOT, opponent: HOST, mainDeck: botDeck, extraDeck: botExtra, turn: latest.duel && latest.duel.turn });
        if (plan && plan.gain > 300 && (!best || plan.gain > best.gain)) best = { card, effect, gain: plan.gain };
      }
    }
    if (!best) return;
    log(`${best.card.name} looks worth it (+${Math.round(best.gain)}).`);
    await useSpell(best.card, best.effect);
  }
}

// Whether one of its effects can be used now: its limits, timing, needs, and the turn's locks.
function canUse(card, effect, self) {
  if (lockedOut(latest, card) || usedAlready(latest.duel, BOT, card, effect, self) || usedWhileUp(effect, self)) return false;
  if (timingProblem(effect, latest.duel, BOT, card) || (effect.needs && needsProblem(effect, latest.guestBoard))) return false;
  return !effectBlocked(card, effect, self, true);
}

// The effects of the bot's own cards it can use in its Main Phase: monsters and face-up Spells and
// Traps on the field, and those used from the hand or graveyard. The best one first, each planned on
// a copy of the board, until nothing is worth 300; at most 8 a turn, and no card's effect twice.
async function useCardEffects() {
  const done = new Set();
  for (let n = 0; n < 8 && !over() && !roomGone; n++) {
    const me = latest.guestBoard;
    const cards = [];
    for (const index of SLOTS) { const c = me.m1[index]; if (c && c.exists && !c.set && !c.negated) cards.push({ card: c, zone: 'monsters', index }); }
    for (const index of [1, 2, 3, 4, 5, 6]) { const c = me.st[index]; if (c && c.exists && !c.set && !c.negated) cards.push({ card: c, zone: 'spelltraps', index }); }
    (me.hand || []).forEach((c, index) => { if (c && /Monster/.test(c.type || '')) cards.push({ card: c, zone: 'hand', index }); });
    (me.graveyard || []).forEach((c, index) => { if (c) cards.push({ card: c, zone: 'graveyard', index }); });
    let best = null;
    for (const { card, zone, index } of cards) {
      const self = { side: 'mine', zone, index, id: card.id, card };
      for (const effect of effectsNow(card, zone, { mine: me, theirs: latest.hostBoard, turn: latest.duel.turn })) {
        const key = `${zone}:${zone === 'graveyard' || zone === 'hand' ? '' : index}:${card.id}:${effect.text}`;
        if (done.has(key) || !canUse(card, effect, self)) continue;
        const plan = await planEffect({ card, effect, mine: structuredClone(me), theirs: structuredClone(latest.hostBoard), self, me: BOT, opponent: HOST, mainDeck: botDeck, extraDeck: botExtra, turn: latest.duel && latest.duel.turn });
        if (!plan || plan.gain <= 300) { done.add(key); continue; }
        if (!best || plan.gain > best.gain) best = { card, effect, self, key, gain: plan.gain };
      }
    }
    if (!best) return;
    done.add(best.key);
    log(`${best.card.name}'s effect looks worth it (+${Math.round(best.gain)}).`);
    await carryOut(best.card, best.effect, best.self, structuredClone(latest.guestBoard));
    await waitForTheirEffect();
  }
}

// Field, Continuous and Equip Spells that make its monsters stronger (or yours weaker).
async function usePassiveSpells() {
  for (let n = 0; n < 3 && !over() && !roomGone; n++) {
    const choice = choosePassive({ mine: latest.guestBoard, theirs: latest.hostBoard,
      allowed: (card) => !upkeepOf(card) && !takesControlWhenEquipped(card) && !lockedOut(latest, card) && !lockProblems(latest, BOT, { kind: 'activate', card, from: 'hand' }).length && !/pay(?:ing)? \d+ (?:LP|Life Points)|you take \d+/i.test(card.desc || '') });
    if (!choice) return;
    await playPassive(choice);
  }
}
async function playPassive({ card, slot, equip, gain }) {
    const me = structuredClone(latest.guestBoard);
    me.hand.splice(me.hand.findIndex((c) => sameCopy(c, card)), 1);
    me.st[slot] = { ...card, exists: true, set: false, defensePosition: false };
    await patch({ 'guestBoard.hand': me.hand, 'guestBoard.st': me.st });
    if (await negatedByYou(card, { zone: 'spelltraps', index: slot })) return;
    if (equip) {
      const st = structuredClone(latest.guestBoard.st);
      const target = latest.guestBoard.m1[equip.index];
      if (!st[slot]?.exists || !sameCopy(st[slot], card) || !target?.exists || !sameCopy(target, equip.card)) return;
      st[slot] = { ...st[slot], equippedTo: { board: 'guestBoard', index: equip.index, id: equip.card.id, ...uidOf(equip.card) } };
      await patch({ 'guestBoard.st': st, 'duel.event': { by: BOT, kind: 'equipped', name: card.name, target: target.name } });
    }
    log(`Played ${card.name}${equip ? ` on ${equip.card.name}` : ''}${gain ? ` (+${Math.round(gain)})` : ''}.`);
}

// Monsters in the hand with a Summon procedure of their own (Chaos Sorcerer: banish 1 LIGHT and 1
// DARK monster from the graveyard; Dark Armed Dragon: exactly 3 DARK monsters there).
async function useSummonProcedures() {
  for (let n = 0; n < 3 && !over(); n++) {
    const me = latest.guestBoard;
    if (!SLOTS.some((i) => !me.m1[i]?.exists)) return;
    let best = null;
    me.hand.forEach((card, index) => {
      if (!/Monster/.test(card.type || '')) return;
      const effect = parseActions(card).effects.find((e) => e.from.includes('hand') && (e.steps.some((s) => s.cost) || e.needs)
        && e.steps[e.steps.length - 1].to === 'field' && e.steps[e.steps.length - 1].pick && e.steps[e.steps.length - 1].pick.self);
      if (!effect || (effect.needs && needsProblem(effect, me)) || summonBlocked(card, 'special') || effectBlocked(card, effect)) return;
      const worth = Math.max(Number(card.atk) || 0, Number(card.def) || 0);
      if (!best || worth > best.worth) best = { card, effect, index, worth };
    });
    if (!best) return;
    const self = { side: 'mine', zone: 'hand', index: best.index, id: best.card.id, card: best.card };
    const plan = await planEffect({ card: best.card, effect: best.effect, mine: structuredClone(me), theirs: structuredClone(latest.hostBoard), self, me: BOT, opponent: HOST, mainDeck: botDeck, extraDeck: botExtra, turn: latest.duel && latest.duel.turn });
    if (!plan) return;
    log(`Special Summoning ${best.card.name} by its own procedure.`);
    const before = me.hand.length;
    await carryOut(best.card, best.effect, self, structuredClone(me));
    if ((latest.guestBoard.hand || []).length >= before) return;
  }
}

// The Normal Summon or Set, with its Tributes.
async function normalSummon(summon, duel) {
  const { card, set, tributes } = summon;
  const me = structuredClone(latest.guestBoard);
  const beforeSummon = structuredClone(latest);
  const tributedCards = tributes.map((i) => me.m1[i]).filter((c) => c && c.exists);
  for (const i of tributes) {
    me.graveyard.push(asGraveCard(me.m1[i]));
    log(`Tributed ${me.m1[i].name}`);
    me.m1[i] = emptySlot();
  }
  const slot = SLOTS.find((i) => vacant(me.m1[i]));
  me.hand.splice(me.hand.findIndex((c) => sameCopy(c, card)), 1);
  me.m1[slot] = { ...card, exists: true, set, defensePosition: set };
  await patch({
    'guestBoard.hand': me.hand, 'guestBoard.m1': me.m1, 'guestBoard.graveyard': me.graveyard,
    'duel.normalSummon': { turn: duel.turn, by: BOT, name: set ? null : card.name },
  });
  log(set ? 'Set a monster face-down in Defense Position' : `Summoned ${card.name} (ATK ${atk(card)})`);
  await useTriggers(beforeSummon, tributedCards);
}

// ---- planned turns (Normal and Hard; decisions in scripts/bot-planner.js) ----
// Checks a rule on a board the bot is only thinking about.
const as = (state, mine, check) => {
  const real = latest;
  latest = { ...real, guestBoard: mine || state.mine, hostBoard: state.theirs, duel: state.duel };
  try { return check(); } finally { latest = real; }
};
const keepable = (card) => !upkeepOf(card) && !takesControlWhenEquipped(card) && !lockedOut(latest, card) && !lockProblems(latest, BOT, { kind: 'activate', card, from: 'hand' }).length && !/pay(?:ing)? \d+ (?:LP|Life Points)|you take \d+/i.test(card.desc || '');
const RULES = {
  canUse: (state, card, effect, self, mine) => as(state, mine, () => canUse(card, effect, self)),
  canSummon: (state, card, how) => as(state, null, () => !summonProblem(card, how)),
  canPlay: (state, card) => as(state, null, () => !lockedOut(latest, card) && !effectBlocked(card, { text: '', steps: [], from: ['spelltraps'] }, null, true)),
  canKeep: (state, card) => as(state, null, () => keepable(card)),
  materials: (state, card, faceUp) => (isXyzMonster(card) ? faceUp.filter((i) => !xyzLevelLock(state.duel, BOT, state.mine.m1[i])) : faceUp),
};
// A Main Phase: the first move of the best plan, then a new plan, until stopping is best.
async function plannedMain(attacks) {
  const tried = new Set();
  const place = () => JSON.stringify([latest.guestBoard.m1, latest.guestBoard.st, (latest.guestBoard.hand || []).map(copyKey), latest.guestBoard.graveyard?.length, latest.hostBoard.m1, latest.hostBoard.st, latest.hostBoard.lifePoints]);
  for (let n = 0; n < 14 && !over() && !roomGone; n++) {
    await waitForTheirEffect();
    if (!['main1', 'main2'].includes(latest.duel.phase)) return;
    const began = Date.now();
    const move = await chooseMove({ mine: structuredClone(latest.guestBoard), theirs: structuredClone(latest.hostBoard), duel: latest.duel, bot: BOT, host: HOST, mainDeck: botDeck || [], extraDeck: botExtra || [], rules: RULES, attacks, tried, ...THINKING });
    if (!move) { log(`No better move. Hand: ${(latest.guestBoard.hand || []).map((c) => c.name).join(', ') || 'empty'}`); return; }
    const { action } = move;
    log(`Plan (+${move.gain > 100000 ? 'win' : Math.round(move.gain)}, ${Date.now() - began} ms): ${move.line.join(', ')}`);
    const before = place();
    try { await carryOutMove(action); } catch (err) { log(`${action.card.name} failed:`, err.message); }
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    // Each effect once a turn, and nothing twice that changed nothing.
    if (action.kind !== 'position' || before === place()) tried.add(action.key);
  }
}
async function carryOutMove(action) {
  const { kind, card } = action;
  if (kind === 'summon') return normalSummon(action, latest.duel);
  if (kind === 'spell') return useSpell(card, action.effect, action.want);
  if (kind === 'passive') return playPassive(action);
  if (kind === 'extra') return extraSummon({ card, kind: action.extra, materials: action.materials });
  if (kind === 'position') {
    const before = structuredClone(latest);
    const m1 = structuredClone(latest.guestBoard.m1);
    const now = m1[action.index];
    if (!now?.exists || !sameCopy(now, card)) return null;
    m1[action.index] = { ...now, set: false, defensePosition: now.set ? false : !now.defensePosition, positionTurn: latest.duel.turn };
    await patch({ 'guestBoard.m1': m1 });
    log(action.flip ? `Flip Summoned ${card.name}` : `Changed ${card.name} to ${m1[action.index].defensePosition ? 'Defense' : 'Attack'} Position`);
    return useTriggers(before);
  }
  const before = structuredClone(latest);
  await carryOut(card, action.effect, action.self, structuredClone(latest.guestBoard), action.want);
  return action.self.zone === 'hand' ? useTriggers(before) : null;
}
// The next attack of the best plan for this Battle Phase, in chooseAttack's form.
function plannedAttack() {
  const state = { mine: latest.guestBoard, theirs: hidden(latest.hostBoard), duel: latest.duel, bot: BOT, host: HOST };
  const [first] = botAttacks(state).steps;
  if (first) return { attackerIndex: first.a.i, targetIndex: first.t ? first.t.i : null };
  // One that must attack still does.
  const forced = chooseAttack({ me: latest.guestBoard, them: latest.hostBoard, turn: latest.duel.turn, attacked: latest.duel.attacks || [], stats: statsFn(latest), duel: latest.duel });
  return forced && mustAttack(latest.guestBoard.m1[forced.attackerIndex], { mine: latest.guestBoard, theirs: latest.hostBoard, turn: latest.duel.turn }) ? forced : null;
}

async function playTurn(duel) {
  let me = structuredClone(latest.guestBoard);
  const firstTurn = duel.turn === 1;
  log(`--- Turn ${duel.turn}: the bot's turn ---`);
  await refreshDeck();

  // Draw Phase: the player going first doesn't draw on turn 1.
  if (!firstTurn && duel.drawnTurn !== duel.turn && skipsDraw(duel, BOT)) {
    await patch({ 'duel.drawnTurn': duel.turn });
    log('Skipped the Draw Phase (Reckless Greed).');
  } else if (!firstTurn && duel.drawnTurn !== duel.turn) {
    const done = await act({ type: 'draw' }); // notes the draw, or the loss, itself
    const drew = done || await deckRequest('draw');
    botDeck = drew.mainDeck || botDeck;
    if (!drew.drawn) {
      if (!done) await patch({ 'duel.deckOut': BOT, 'duel.drawnTurn': duel.turn });
      log('Out of cards to draw: the bot loses.');
      return;
    }
    if (!done) await patch({ 'duel.drawnTurn': duel.turn });
    log(`Drew ${drew.hand[drew.hand.length - 1].name} (${botDeck.length} left in deck)`);
  }
  // Solomon's Lawbook, Timeater: a phase it skips.
  if (phaseAfter(latest.duel) === 'standby') { await phase('standby'); await payUpkeep(); }
  const noMain1 = phaseAfter(latest.duel) !== 'main1';
  if (!noMain1) {
  await phase('main1');
  if (PLANS) { await ritualSummon(); await plannedMain(!firstTurn && !phaseProblem('battle', latest.duel, BOT, [latest.guestBoard, latest.hostBoard])); }

  // Easy, Main Phase 1: Spells that clear the way (Dark Hole...), the Normal Summon, then Spells
  // that need a monster (Tribute to the Doomed...), then Set the Traps.
  if (!PLANS) {
  await useGoodSpells();
  await waitForTheirEffect();
  me = structuredClone(latest.guestBoard);
  const summon = chooseSummon({ me, them: latest.hostBoard });
  if (summon && !summonBlocked(summon.card, summon.set ? 'set' : 'normal')) await normalSummon(summon, duel);
  await useGoodSpells();
  await ritualSummon();
  await secondNormalSummon(duel);
  await useSummonProcedures();
  await extraSummons();
  await usePassiveSpells();
  await useCardEffects();
  }
  me = structuredClone(latest.guestBoard);
  let setAny = false;
  for (const card of me.hand.filter((c) => /Trap/.test(c.type))) {
    const slot = SPELL_SLOTS.find((i) => vacant(me.st[i]));
    if (!slot) break;
    me.hand.splice(me.hand.indexOf(card), 1);
    me.st[slot] = { ...card, exists: true, set: true, defensePosition: false, setTurn: duel.turn };
    setAny = true;
    log(`Set a card face-down (${card.name})`);
  }
  if (setAny) await patch({ 'guestBoard.hand': me.hand, 'guestBoard.st': me.st });

  }

  // Battle Phase (none on turn 1; An Unfortunate Report: twice): the next attack worth making, until there's none. Each attack
  // waits, with no time limit, for the host to answer it.
  for (let again = true; again;) {
  if (!firstTurn && !phaseProblem('battle', latest.duel, BOT, [latest.guestBoard, latest.hostBoard])) {
    await phase('battle');
    for (let n = 0; n < 5 && !over() && !roomGone && latest.duel.phase === 'battle'; n++) {
      if ((latest.hostBoard.lifePoints ?? 8000) <= 0) break;
      if (await waitForTheirEffect() && latest.duel.phase !== 'battle') break;
      const choice = PLANS ? plannedAttack() : chooseAttack({ me: latest.guestBoard, them: latest.hostBoard, turn: latest.duel.turn, attacked: latest.duel.attacks || [], stats: statsFn(latest), duel: latest.duel });
      if (!choice) break;
      const a = choice.attackerIndex, t = choice.targetIndex;
      const attacker = withCurrentStats(latest, 'guestBoard', a);
      const target = t == null ? null : latest.hostBoard.m1[t];
      const targetName = target ? (target.set ? 'a face-down monster' : target.name) : null;
      // Toll, Gravekeeper's Servant: pay to attack, while it leaves the bot more than 1000 LP.
      const costs = attackCosts({ mine: latest.guestBoard, theirs: latest.hostBoard, attacker });
      const paid = {};
      if (costs.length) {
        const total = attackCostTotal(costs);
        if (total.tribute || total.bounce) break; // it keeps its cards
        if (attackCostProblem(costs, { lifePoints: latest.guestBoard.lifePoints, deckCount: botDeck.length }) || (Number(latest.guestBoard.lifePoints) || 0) - total.lp <= 1000 || botDeck.length - total.mill < 5) break;
        if (total.mill) { const r = await deckRequest('mill', { count: total.mill }); botDeck = r.mainDeck || botDeck; }
        if (total.lp) paid['guestBoard.lifePoints'] = Math.max(0, (Number(latest.guestBoard.lifePoints) || 0) - total.lp);
        log(`Paid to attack: ${attackCostWords(costs)}.`);
      }
      // Your screen gives the bot a Damage Step only when it has a card it could use there.
      const tricks = findBattleTricks({ ...latest, duel: { ...latest.duel, pendingAttack: { by: BOT, attackerIndex: a, attackerId: attacker.id, targetIndex: t, targetId: target ? target.id : null } } }, 'attacker').length > 0;
      await patch({
        ...paid,
        'duel.pendingAttack': { by: BOT, status: 'declared', noDamageStep: !tricks, attackerIndex: a, attackerId: attacker.id, attackerName: attacker.name, attackerAtk: attacker.atk, targetIndex: t, targetId: target ? target.id : null, targetName },
        'duel.battle': { by: BOT, attacker: attacker.name, target: targetName },
        'duel.attacks': [...(latest.duel.attacks || []), a],
      });
      log(`${attacker.name} attacks ${targetName || 'you directly'}. Waiting for your answer…`);
      while (!roomGone && !over() && latest.duel && latest.duel.pendingAttack) {
        await sleep(1000);
        if (++ticks % 3 === 0) await checkRoom();
        try { await answerChoice(); } catch (err) { log('Answering a choice failed:', err.message); }
        // Your response to the attack started a Chain the bot could answer (Trap Jammer).
        const top = latest.duel && latest.duel.pendingActivation;
        if (top && top.by === HOST && !top.passed && top.at !== answeringActivation) {
          answeringActivation = top.at;
          try { await answerActivation(top); } catch (err) { log('Answering the Chain failed:', err.message); answeringActivation = null; await sleep(1000); }
          latest = (await getDoc(api, 'rooms', ROOM)) || latest;
          continue;
        }
        // You Summoned a monster in answer to it, and the bot has a card that could respond.
        const summon = latest.duel && latest.duel.pendingSummon;
        if (summon && summon.by === HOST && summon.at !== answeringSummon) {
          answeringSummon = summon.at;
          try { await answerSummon(summon); } catch (err) { log('Answering the Summon failed:', err.message); answeringSummon = null; await sleep(1000); }
          latest = (await getDoc(api, 'rooms', ROOM)) || latest;
          continue;
        }
        const p = latest.duel && latest.duel.pendingAttack;
        if (p && p.by === BOT && p.status === 'replay') {
          try { await chooseAgain(); } catch (err) { log('Choosing again failed:', err.message); }
          latest = (await getDoc(api, 'rooms', ROOM)) || latest;
          continue;
        }
        if (p && p.by === BOT && p.status === 'damageStep') {
          try { await finishOwnAttack(); } catch (err) { log('The Damage Step failed:', err.message); }
          latest = (await getDoc(api, 'rooms', ROOM)) || latest;
        }
      }
      log(`You answered (you: ${latest.hostBoard.lifePoints} LP, bot: ${latest.guestBoard.lifePoints} LP).`);
      await sleep(STEP_MS);
    }
  }
  if (over() || roomGone) return;
  if (!firstTurn && latest.duel.phase !== 'main2') await phase('main2');
  again = phaseAfter(latest.duel) === 'battle' && !phaseProblem('battle', latest.duel, BOT, [latest.guestBoard, latest.hostBoard]);
  }

  // Main Phase 2: monsters that would lose to your strongest go to Defense Position.
  if (PLANS && latest.duel.phase === 'main2') await plannedMain(false);
  const changes = PLANS ? [] : choosePositionChanges({ me: latest.guestBoard, them: latest.hostBoard, turn: latest.duel.turn, attacked: latest.duel.attacks || [], stats: statsFn(latest) });
  if (changes.length) {
    const m1 = structuredClone(latest.guestBoard.m1);
    for (const i of changes) { m1[i] = { ...m1[i], defensePosition: true }; log(`Changed ${m1[i].name} to Defense Position`); }
    await patch({ 'guestBoard.m1': m1 });
  }
  await phase('end');
  await payUpkeep();
}

// "Pay 100 LP or destroy this card": the bot pays while it keeps 3000 LP or more. Koa'ki Meiru,
// Yubel: it reveals a card when it can, else sends one (an Iron Core), else Tributes its weakest
// other monster when the card is stronger.
async function payUpkeep() {
  latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  for (const entry of (latest.duel && latest.duel.upkeep) || []) {
    const board = latest.guestBoard;
    let pay = false;
    if (entry.costs) {
      const self = ((board[entry.row] || [])[entry.index] || {});
      const strength = (c) => Number(c && c.atk) || 0;
      for (const kind of ['reveal', 'send', 'tribute', 'sendHand']) {
        const cost = entry.costs.find((c) => c.kind === kind);
        const options = cost ? upkeepOptions(board, entry, cost) : [];
        if (kind === 'tribute') options.sort((a, b) => strength(a.card) - strength(b.card));
        const best = options[0];
        if (best && (kind !== 'tribute' || strength(best.card) < strength(self.card || self))) { pay = { kind, index: best.index }; break; }
      }
    } else pay = (Number(board.lifePoints) || 0) - entry.pay >= 3000;
    const r = resolveUpkeep(board, entry, pay, BOT);
    const rest = (latest.duel.upkeep || []).filter((e) => !sameCopy(e, entry));
    await patch({ [`guestBoard.${entry.row}`]: r.board[entry.row], 'guestBoard.m1': r.board.m1, 'guestBoard.hand': r.board.hand, 'guestBoard.graveyard': r.board.graveyard, 'guestBoard.lifePoints': r.board.lifePoints, 'duel.upkeep': rest.length ? rest : null, ...(r.event ? { 'duel.event': r.event } : {}) });
    log(pay ? `Kept ${entry.name}${pay === true ? ` for ${entry.pay} LP` : ''}.` : `Let ${entry.name} be destroyed.`);
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
  }
}

process.on('SIGTERM', async () => {
  // Stopped from outside: leave the room so the host can be joined again.
  try {
    await api.update('rooms', ROOM, { opponent: '' });
    await api.update('users', BOT, { hostedBy: '' });
  } catch {}
  process.exit(0);
});

// ---- answering the host's attacks ----
// The bot uses the same table of cards as the duel screen (shared/attack-responses.js): it plays
// an automated card that stops the attack or removes the attacker, else one that softens it
// when the battle would cost it, else it doesn't respond.
const STOPS = (o) => o.entry.stop || o.entry.destroy || o.entry.banishAttacker || o.entry.returnAttacker;

// The battle as the duel screen works it out (bot-brain.js battle: restrictions included), then
// the modifiers from the bot's response card.
// This turn's battle locks (Waboku) join the modifiers: the host attacks, the bot defends.
const resolveAgainstBot = (attacker, target, modifiers, ctx) => applyModifiers(battle(attacker, target, ctx), { ...lockModifiers(latest && latest.duel, { attacker: latest && latest.host, defender: BOT }), ...modifiers });

// Normal and Hard keep their Traps for an attack that matters: one that would beat a monster worth
// keeping, do 1000 or more damage, or bring the bot low, by a monster worth stopping. A card that
// destroys every attacker waits for two of them, unless it's needed now.
function worthStopping(options, pending, { a, t }) {
  if (!options.length || !a) return null;
  const me = latest.guestBoard, them = latest.hostBoard;
  const r = resolveAgainstBot(a, t, {}, { attackerBoard: them, defenderBoard: me, turn: latest.duel.turn });
  const life = Number(me.lifePoints ?? 8000), damage = r.damageToDefender || 0;
  if (!r.targetDestroyed && !damage) return null;
  // What your other monsters that haven't attacked could still do this turn.
  const later = SLOTS.map((i) => ({ i, c: them.m1[i] })).filter(({ i, c }) => c?.exists && !c.set && !c.defensePosition && i !== pending.attackerIndex && !(latest.duel.attacks || []).includes(i));
  const more = later.reduce((n, { i }) => n + atk(withCurrentStats(latest, 'hostBoard', i)), 0);
  const danger = life - damage - (SLOTS.some((i) => me.m1[i]?.exists && i !== pending.targetIndex) ? 0 : more) <= 1500;
  const strongest = Math.max(0, ...later.map(({ i }) => atk(withCurrentStats(latest, 'hostBoard', i))));
  const matters = danger || damage >= 1000 || (r.targetDestroyed && Math.max(atk(t), Number(t && t.def) || 0) >= 1500);
  if (!matters) return null;
  const wide = (o) => o.entry.destroy && o.entry.destroy !== 'attacker';
  const stops = options.filter(STOPS);
  const single = stops.filter((o) => !wide(o)), all = stops.filter(wide);
  if (later.length && all.length) return all[0];
  // A stronger monster of yours is still to attack: keep the last card for that one.
  if (single.length === 1 && !danger && strongest >= atk(a) + 400) return null;
  return single[0] || (danger || atk(a) >= 2300 ? all[0] : null) || options.find((o) => o.entry.modifiers) || null;
}

async function answerAttack(pending) {
  const done = (...kinds) => ({ 'duel.pendingAttack': null, 'duel.event': kinds.map((kind) => ({ by: BOT, kind })) });
  // Its monster's own effects for before damage (Yubel, Reflect Bounder) first.
  if (damageStepOptions(latest, 'defender').length) {
    await useBattleEffects('defender');
    if (!latest.duel || !latest.duel.pendingAttack) return;
    pending = latest.duel.pendingAttack;
  }
  let host = latest.hostBoard;
  const attacker = host.m1[pending.attackerIndex];
  if (!attacker?.exists || !isIt(attacker, pending.attackerUid ?? pending.attackerId)) return patch(done('attackerGone'));
  await sleep(2000); // a moment to "think"

  let me = latest.guestBoard;
  const target = pending.targetIndex == null ? null : me.m1[pending.targetIndex];
  if (pending.targetIndex != null && (!target?.exists || !isIt(target, pending.targetUid ?? pending.targetId))) return patch(done('targetGone'));
  // The monsters with their current ATK/DEF, as a face-up monster (a face-down target is flipped).
  const statsOf = (room) => {
    // With effects that count only in this battle (Skyscraper and the like), a direct attack too (Cyberdark Edge).
    const b = battleStats(room, { attackerBoard: 'hostBoard', attackerIndex: pending.attackerIndex, defenderBoard: 'guestBoard', targetIndex: pending.targetIndex, targetSet: !!(target && target.set) });
    return { a: b.attacker, t: b.target };
  };
  const hurts = (() => { const { a, t } = statsOf(latest); const r = resolveAgainstBot(a, t, {}, { attackerBoard: latest.hostBoard, defenderBoard: me, turn: latest.duel.turn }); return r.damageToDefender > 0 || r.targetDestroyed; })();
  const options = findResponses({ board: me, duel: latest.duel, pending, me: BOT }).filter((o) => o.entry && !lockedOut(latest, o.card));
  let option = PLANS ? worthStopping(options, pending, statsOf(latest)) : options.find(STOPS) || (hurts ? options.find((o) => o.entry.modifiers) : null);
  let attackOver = false;

  // Activating it starts a Chain: a set card is turned face-up, and you may respond to it (Trap
  // Jammer, Book of Moon...) before it resolves.
  if (option) {
    const card = { ...option.card, set: false };
    if (option.from === 'st') {
      const st = [...me.st];
      st[option.index] = card;
      await patch({ 'guestBoard.st': st });
    }
    const zone = option.from === 'st' ? 'spelltraps' : option.from === 'm1' ? 'monsters' : option.from;
    const negated = await negatedByYou(card, { zone, index: option.index }, aimOf(option.entry, attacker.name));
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    me = latest.guestBoard;
    host = latest.hostBoard;
    const leave = (fields = {}) => {
      // A card that was negated, or has nothing left to do, goes to the graveyard (one in the hand too).
      const gone = (c) => ({ ...c, exists: false, set: false, defensePosition: false });
      if (option.from === 'st' && me.st[option.index]?.exists && sameCopy(me.st[option.index], card)) {
        const st = [...me.st]; st[option.index] = { card: { defenseMode: false, exists: false } };
        Object.assign(fields, { 'guestBoard.st': st, 'guestBoard.graveyard': [...me.graveyard, gone(card)] });
      } else if (option.from === 'hand' && me.hand.some((c) => c && sameCopy(c, card))) {
        Object.assign(fields, { 'guestBoard.hand': me.hand.filter((c) => !(c && sameCopy(c, card))), 'guestBoard.graveyard': [...me.graveyard, gone(card)] });
      }
      return fields;
    };
    const still = latest.duel && latest.duel.pendingAttack;
    const attackerNow = host.m1[pending.attackerIndex];
    attackOver = !still || !attackerNow?.exists || !isIt(attackerNow, pending.attackerUid ?? pending.attackerId) || !!attackerNow.set || !!attackerNow.defensePosition;
    if (negated) {
      log(`${option.card.name} was negated.`);
      const fields = leave();
      if (Object.keys(fields).length) await patch(fields);
      option = null;
      if (!still) return;
    } else if (attackOver && aimsAtAttacker(option.entry)) {
      // The attack is over before it resolves (Book of Moon turned the attacker face-down): a card
      // that does something to "the attacking monster" does nothing (the Sakuretsu Armor ruling).
      log(`${option.card.name} had nothing left to do.`);
      const fields = leave({ 'duel.event': { by: BOT, kind: 'fizzled', name: option.card.name } });
      if (still) Object.assign(fields, { 'duel.pendingAttack': null });
      if (still) fields['duel.event'] = [fields['duel.event'], { by: BOT, kind: attackerNow?.exists && isIt(attackerNow, pending.attackerUid ?? pending.attackerId) ? 'stopped' : 'attackerGone' }];
      return patch(fields);
    } else {
      option = { ...option, card };
    }
  }

  let modifiers = {};
  let defender = me;
  let attackerBoard = host;
  if (option) {
    const r = applyResponse({ option, defender: me, attacker: host, pending, defenderName: BOT, attackerName: HOST, turn: latest.duel.turn, attackerBoardName: 'hostBoard' });
    const events = [{ by: BOT, kind: 'responded' }];
    const stays = option.from === 'st' && r.defender.st[option.index]?.exists && !r.defender.st[option.index].set;
    // A set card was turned face-up when it was activated (logged then).
    if (option.from !== 'st' && option.from !== 'hand') events.push({ by: BOT, kind: 'usedCard', name: option.card.name, from: option.from });
    else if (option.from === 'hand' && !stays) events.push({ by: BOT, kind: 'usedCard', name: option.card.name, from: option.from });
    const fields = { 'duel.event': events };
    for (const key of ['m1', 'st', 'hand', 'graveyard', 'banishedZone', 'lifePoints']) {
      fields[`guestBoard.${key}`] = r.defender[key];
      fields[`hostBoard.${key}`] = r.attacker[key];
    }
    if (r.endBattle && latest.duel.phase === 'battle') fields['duel.phase'] = 'main2';
    // Threatening Roar: this attack goes on, and no more are declared this turn.
    if (r.then && r.then.do === 'lockOpponent') fields['duel.locks'] = [...(latest.duel.locks || []).filter((l) => l && l.turn >= latest.duel.turn), opponentLock(latest.duel, r.then, { opponent: HOST, source: option.card.name })];
    log(`Used ${option.card.name} against ${attacker.name}.`);
    if (r.replaced.length) events.push({ by: BOT, kind: 'spared', lines: r.replaced });
    if (r.stop || r.attackerGone || attackOver) {
      Object.assign(fields, { 'duel.pendingAttack': null });
      if (latest.duel && latest.duel.pendingAttack) fields['duel.event'].push({ by: BOT, kind: r.attackerGone ? 'attackerGone' : 'stopped' });
      return patch(fields);
    }
    await patch(fields);
    modifiers = r.modifiers;
    defender = r.defender;
    attackerBoard = r.attacker;
    // Your monster would be destroyed, and you choose what goes instead: the attack waits for it.
    if (choosingInstead({ ...latest, hostBoard: attackerBoard }, HOST)) {
      do { await sleep(1000); latest = (await getDoc(api, 'rooms', ROOM)) || latest; } while (!over() && !roomGone && choosingInstead(latest, HOST));
      if (over() || roomGone || !latest.duel || !latest.duel.pendingAttack) return;
      defender = latest.guestBoard;
      attackerBoard = latest.hostBoard;
    }
  }

  // A trick of the bot's own (from the hand or a set card), when it changes the battle.
  {
    const roomThen = { ...latest, hostBoard: attackerBoard, guestBoard: defender, duel: { ...latest.duel, pendingAttack: { ...pending, modifiers: { ...(pending.modifiers || {}), ...modifiers } } } };
    const saved = latest;
    latest = roomThen;
    let used = false;
    try { used = await useBestTrick('defender'); } finally { if (!used) latest = saved; }
    if (used) { defender = latest.guestBoard; attackerBoard = latest.hostBoard; }
  }

  // It has a monster now that it didn't when you attacked directly: you choose again.
  if (latest.duel && replayNeeded(latest.duel.pendingAttack, latest.guestBoard)) return patch(replayWrite(BOT));

  // You may have a card to use in the Damage Step (Honest, Battle Fusion...): your duel screen
  // asks, then works the battle out itself.
  const roomNow = { ...latest, hostBoard: attackerBoard, guestBoard: defender, duel: { ...latest.duel, pendingAttack: pending } };
  if (findBattleTricks(roomNow, 'attacker').length) {
    const fields = { 'duel.pendingAttack.status': 'damageStep', 'duel.event': [{ by: BOT, kind: option ? 'continued' : 'noResponse' }, { by: HOST, kind: 'damageStep' }] };
    if (Object.keys(modifiers).length) fields['duel.pendingAttack.modifiers'] = { ...(pending.modifiers || {}), ...modifiers };
    log(`Waiting for you in the Damage Step.`);
    return patch(fields);
  }

  // The attack resolves, with any modifiers from the bot's card.
  const meNow = structuredClone(defender);
  const them = structuredClone(attackerBoard);
  const live = statsOf({ ...latest, hostBoard: attackerBoard, guestBoard: defender });
  const r = resolveAgainstBot(live.a || attacker, live.t || target, modifiers, { attackerBoard, defenderBoard: defender, turn: latest.duel.turn });
  if (target && target.set) meNow.m1[pending.targetIndex] = { ...target, set: false };
  // "Once per turn, this card cannot be destroyed by battle": remember it was used this turn.
  for (const { side, after } of r.saved || []) {
    const [row, i] = side === 'target' ? [meNow.m1, pending.targetIndex] : [them.m1, pending.attackerIndex];
    if (row[i]?.exists) row[i] = markSaved(row[i], r.turn, after);
  }
  if (target && r.targetDestroyed) { meNow.graveyard.push(toGrave(target)); meNow.m1[pending.targetIndex] = emptySlot(); }
  // (As it is now: a response may have taken a material or a counter off it.)
  if (r.attackerDestroyed) { them.graveyard.push(toGrave(them.m1[pending.attackerIndex])); them.m1[pending.attackerIndex] = emptySlot(); }
  const fields = { 'guestBoard.m1': meNow.m1, 'guestBoard.graveyard': meNow.graveyard, 'hostBoard.m1': them.m1, 'hostBoard.graveyard': them.graveyard, ...done(option ? 'continued' : 'noResponse') };
  if (r.damageToDefender || r.gainToDefender) fields['guestBoard.lifePoints'] = Math.max(0, meNow.lifePoints + r.gainToDefender - r.damageToDefender);
  if (r.damageToAttacker) fields['hostBoard.lifePoints'] = Math.max(0, them.lifePoints - r.damageToAttacker);
  await patch(fields);
  if (!option) log(`No response to ${attacker.name}'s attack.`);
}
const toGrave = (c) => ({ ...c, exists: false, set: false, defensePosition: false, highlighted: false });

let turns = 0;
// Live updates may not report a deleted room, so check it directly every few seconds too.
async function checkRoom() {
  const r = await getDoc(api, 'rooms', ROOM).catch(() => latest);
  if (!r || r.opponent !== BOT) roomGone = true;
  else latest = r;
}
const over = () => !!(latest.duel && latest.duel.result);
let announced = '';
let answering = null;
let answeringSummon = null; // the .at of the last Summon answered
let answeringActivation = null;
let ticks = 0;
// The room as the bot last looked at it in your turn, to see what happened to its cards since
// (your Dark Hole destroys its Sangan: it searches, as you would).
let watched = null;
const tookBack = (before, after) => {
  const was = (before.duel && before.duel.log) || [], now = (after.duel && after.duel.log) || [];
  return now.slice(was.length).some((l) => /took back their last move/.test((l && l.text) || ''));
};
async function reactToYourMoves() {
  if (!watched) { watched = latest; return; }
  if (watched === latest) return;
  const before = watched;
  watched = latest;
  if (tookBack(before, latest)) return;
  try { await handTraps(before); } catch (err) { log('Using a hand trap failed:', err.message); }
  try { await answerChoice(); } catch (err) { log('Answering a choice failed:', err.message); }
  try { await useTriggers(before); } catch (err) { log('Using an effect failed:', err.message); }
  watched = latest;
}
// You asked to see the bot's hand or graveyard (a long press on them): it always lets you, as
// your duel screen would ask the other player to (backend/methods.js answerRequest).
async function answerPileRequests() {
  const mine = latest.guestBoard || {};
  const fields = {};
  for (const flag of ['requestingAccessToHand', 'requestingAccessToGraveyard']) {
    if (!(mine[flag] && mine[flag].popupVisible)) continue;
    fields[`guestBoard.${flag}`] = { popupVisible: false, approved: false };
    fields[`hostBoard.${flag}`] = { popupVisible: false, approved: true };
  }
  if (!Object.keys(fields).length) return;
  await api.update('rooms', ROOM, fields);
  latest = (await getDoc(api, 'rooms', ROOM)) || latest;
}
for (;;) {
while (!roomGone && !over() && turns < TURNS) {
  await sleep(1000);
  if (++ticks % 3 === 0) await checkRoom();
  if (roomGone || over()) break;
  const duel = latest.duel;
  if (!duel) continue;
  try { await answerPileRequests(); } catch (err) { log('Answering a request to see a pile failed:', err.message); }
  const activation = duel.pendingActivation;
  if (activation && activation.by === HOST && !activation.passed && activation.at !== answeringActivation) {
    answeringActivation = activation.at;
    try { await answerActivation(activation); } catch (err) { log('Answering the activation failed:', err.message); answeringActivation = null; await sleep(1000); }
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    continue;
  }
  const summon = duel.pendingSummon;
  if (summon && summon.by === HOST && summon.at !== answeringSummon) {
    answeringSummon = summon.at;
    try { await answerSummon(summon); } catch (err) { log('Answering the Summon failed:', err.message); answeringSummon = null; await sleep(1000); }
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    continue;
  }
  if (duel.turnPlayer !== BOT) {
    const pending = duel.pendingAttack;
    if (pending && pending.by === HOST && pending.status === 'declared' && pending !== answering) {
      answering = pending;
      // "When this card is targeted for an attack" (Krebons) and "When an opponent's monster
      // declares an attack" (Gentlemander) first; the attack may be over after them.
      await reactToYourMoves();
      latest = (await getDoc(api, 'rooms', ROOM)) || latest;
      const still = latest.duel && latest.duel.pendingAttack;
      if (!still || still.attackerId !== pending.attackerId) continue;
      try { await answerAttack(still); } catch (err) { log('Answering the attack failed:', err.message); }
      latest = (await getDoc(api, 'rooms', ROOM)) || latest;
      continue;
    }
    if (!(duel.pendingAttack && duel.pendingAttack.status !== 'declared')) await reactToYourMoves();
    const note = `${duel.turn}:${duel.turnPlayer}`;
    if (note !== announced) { announced = note; log(`Turn ${duel.turn}: your turn. Tap "End Turn" on your screen when you're done.`); }
    continue;
  }
  turns += 1;
  try {
    await playTurn(duel);
    latest = (await getDoc(api, 'rooms', ROOM)) || latest;
    watched = latest;
    await waitForTheirEffect();
    // Gamble: "skip your next turn".
    const skipped = ((latest.duel && latest.duel.locks) || []).some((l) => l && l.kind === 'skipTurn' && l.by === HOST && l.turn === duel.turn + 1);
    if (!over() && !(await act({ type: 'endTurn' }))) await patch({ 'duel.turn': duel.turn + (skipped ? 2 : 1), 'duel.turnPlayer': skipped ? BOT : HOST, 'duel.phase': 'draw' });
  } catch (err) {
    log('Turn failed:', err.message);
    await sleep(5000);
  }
  latest = (await getDoc(api, 'rooms', ROOM)) || latest;
}

const result = latest.duel && latest.duel.result;
if (roomGone) log('The room closed; the bot left.');
else if (result) log(result.winner === BOT ? `The bot wins: ${result.reason}.` : result.winner ? `You win: ${result.reason}.` : `Draw: ${result.reason}.`);
else log(`Done after ${turns} turns. The bot stays in the room until you leave.`);

// Wait in the room until the host leaves, then tidy up. If they ask for a rematch, the bot
// accepts (server/src/rematch.js), gets a new Deck and plays again.
const playedStart = latest.duel && latest.duel.startedAt;
let again = false;
while (!roomGone) {
  await sleep(3000);
  await checkRoom();
  const asked = Array.isArray(latest.rematch) ? latest.rematch : [];
  if (latest.duel && latest.duel.result && asked.includes(HOST) && !asked.includes(BOT)) {
    await api.request('POST', '/duel/rematch', { host: ROOM, username: BOT }).catch((err) => log('Accepting the rematch failed:', err.message));
    latest = (await getDoc(api, 'rooms', ROOM).catch(() => latest)) || latest;
  }
  if (latest.duel && !latest.duel.result && latest.duel.startedAt !== playedStart) { again = true; break; }
}
if (!again) break;
DECK = pickDeck();
const redealt = await deckRequest('start', { deck: DECK });
botDeck = redealt.mainDeck || [];
botExtra = redealt.extraDeck || [];
log(`Rematch! Drew opening hand: ${(redealt.hand || []).map((c) => c.name).join(', ')}`);
turns = 0; announced = ''; answering = null; answeringSummon = null; answeringActivation = null; watched = null;
latest = (await getDoc(api, 'rooms', ROOM)) || latest;
}
ws.close();
await api.update('users', BOT, { hostedBy: '' }).catch(() => {});
process.exit(0);
