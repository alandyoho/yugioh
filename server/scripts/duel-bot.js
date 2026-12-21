// A practice opponent: waits for <host> (default "yugi") to open a duel room, joins it with
// the bot's "Kaiba Reloaded Starter Deck", and duels until someone wins (or for --turns of
// its own turns, if given).
//
//   node scripts/duel-bot.js [host] [--turns=N]
//
// The server tosses the coin and keeps whose turn and phase it is in room.duel. On its turn
// the bot goes through the phases: it draws (not on turn 1), normal summons its strongest
// monster (tributing when needed), sets a spell or trap, attacks where it would win (not on
// turn 1), and ends its turn. It writes the room the same way the drag-and-drop duel screen
// does. It stops when the duel is over or the host leaves (room deleted).
import { API, botLogin, getDoc, isExtraDeckCard, sleep } from './lib.js';

const args = process.argv.slice(2);
const flag = (name, def) => Number((args.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1]) || def;
const HOST = args.find((a) => !a.startsWith('--')) || 'yugi';
const TURNS = flag('turns', Infinity);
const ROOM_FRESH_MS = 2 * 60 * 1000; // same rule as the app's room list
const DECK = 'Kaiba Reloaded Starter Deck';
const STEP_MS = 1500; // pause between moves, so they can be followed on screen

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const MONSTER_SLOTS = [1, 2, 3, 4, 5]; // the zones the duel screen draws
const SPELL_SLOTS = [1, 2, 3, 4, 5];
const isMonster = (c) => /Monster/.test(c.type) && !isExtraDeckCard(c);
const tributesFor = (c) => ((c.level || 0) >= 7 ? 2 : (c.level || 0) >= 5 ? 1 : 0);
const atk = (c) => Number(c.atk) || 0;
const def = (c) => Number(c.def) || 0;
const asGraveCard = (c) => ({ ...c, exists: false, set: false, defensePosition: false });

function shuffle(cards) {
  for (let m = cards.length; m; ) {
    const i = Math.floor(Math.random() * m--);
    [cards[m], cards[i]] = [cards[i], cards[m]];
  }
  return cards;
}

const { api, username: BOT, token } = await botLogin();
const stored = await getDoc(api, 'decks', `${BOT}-${DECK}`);
if (!stored) throw new Error(`The bot has no "${DECK}". Run scripts/import-structure-decks.js first.`);

// Expand quantities like the app does (GameLogic.initialShuffleDeck).
let deck = shuffle(stored.mainDeck.flatMap((c) =>
  Array.from({ length: Number(c.quantity) || 1 }, () => ({
    ...c, user: BOT, ...(/counter/i.test(c.desc || '') ? { counters: 0 } : {}),
  }))));

// ---- wait for the host's room ----
log(`Waiting for ${HOST} to open a duel room (API ${API})…`);
let room;
for (;;) {
  room = await getDoc(api, 'rooms', HOST);
  if (room && room.opponent === '' && typeof room.lastSeen === 'number' && Date.now() - room.lastSeen < ROOM_FRESH_MS) break;
  await sleep(3000);
}
await api.update('rooms', HOST, { opponent: BOT });
await api.update('users', BOT, { hostedBy: HOST });
log(`Joined ${HOST}'s room.`);

// Opening hand.
const hand = deck.splice(0, 5);
await api.update('rooms', HOST, { 'guestBoard.hand': hand });
log(`Drew opening hand: ${hand.map((c) => c.name).join(', ')}`);

let latest = await getDoc(api, 'rooms', HOST);

// ---- follow the room live ----
let roomGone = false;
const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/realtime?token=${encodeURIComponent(token)}`);
ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'subscribe', path: `rooms/${HOST}` })));
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(String(ev.data));
  if (msg.type !== 'snapshot' || msg.path !== `rooms/${HOST}`) return;
  if (!msg.exists || msg.data.opponent !== BOT) { roomGone = true; return; }
  latest = msg.data;
});
ws.addEventListener('close', () => { if (!roomGone) log('Live connection closed.'); });

async function patch(fields) {
  await api.update('rooms', HOST, fields);
  await sleep(STEP_MS);
}

const phase = (name) => patch({ 'duel.phase': name });

async function playTurn(duel) {
  const me = structuredClone(latest.guestBoard);
  const them = structuredClone(latest.hostBoard);
  const firstTurn = duel.turn === 1;
  log(`--- Turn ${duel.turn}: the bot's turn ---`);

  // Draw Phase: the player going first doesn't draw on turn 1.
  if (!firstTurn && duel.drawnTurn !== duel.turn) {
    if (!deck.length) {
      await patch({ 'duel.deckOut': BOT, 'duel.drawnTurn': duel.turn });
      log('Out of cards to draw: the bot loses.');
      return;
    }
    const card = deck.shift();
    me.hand.push(card);
    await patch({ 'guestBoard.hand': me.hand, 'duel.drawnTurn': duel.turn });
    log(`Drew ${card.name} (${deck.length} left in deck)`);
  }
  await phase('standby');
  await phase('main1');

  // Normal summon: strongest monster it can pay for.
  const mine = () => MONSTER_SLOTS.filter((i) => me.m1[i]?.exists);
  const weakest = (n) => mine().sort((a, b) => atk(me.m1[a]) - atk(me.m1[b])).slice(0, n);
  // A tribute is only worth it for a monster clearly stronger (500+ ATK) than what it gives up.
  const worthIt = (c) => tributesFor(c) === 0 || atk(c) >= Math.max(...weakest(tributesFor(c)).map((i) => atk(me.m1[i]))) + 500;
  const candidates = me.hand.filter(isMonster)
    .filter((c) => tributesFor(c) <= mine().length && (tributesFor(c) > 0 || mine().length < MONSTER_SLOTS.length))
    .filter(worthIt)
    .sort((a, b) => atk(b) - atk(a));
  if (candidates.length) {
    const card = candidates[0];
    const tributes = weakest(tributesFor(card));
    for (const i of tributes) {
      me.graveyard.push(asGraveCard(me.m1[i]));
      log(`Tributed ${me.m1[i].name}`);
      me.m1[i] = emptySlot();
    }
    const strongest = Math.max(0, ...MONSTER_SLOTS.filter((i) => them.m1[i]?.exists && !them.m1[i].set && !them.m1[i].defensePosition).map((i) => atk(them.m1[i])));
    const defend = atk(card) < strongest && def(card) > atk(card);
    const slot = MONSTER_SLOTS.find((i) => !me.m1[i]?.exists);
    me.hand.splice(me.hand.indexOf(card), 1);
    me.m1[slot] = { ...card, exists: true, set: defend, defensePosition: defend };
    await patch({ 'guestBoard.hand': me.hand, 'guestBoard.m1': me.m1, 'guestBoard.graveyard': me.graveyard });
    log(defend ? `Set a monster face-down in defense` : `Summoned ${card.name} (ATK ${atk(card)})`);
  }

  // Set one spell or trap face-down (traps first).
  const backrow = me.hand.filter((c) => /Spell|Trap/.test(c.type) && !/Field/.test(c.race || ''))
    .sort((a, b) => (/Trap/.test(b.type) ? 1 : 0) - (/Trap/.test(a.type) ? 1 : 0));
  const stSlot = SPELL_SLOTS.find((i) => !me.st[i]?.exists);
  if (backrow.length && stSlot) {
    const card = backrow[0];
    me.hand.splice(me.hand.indexOf(card), 1);
    me.st[stSlot] = { ...card, exists: true, set: true, defensePosition: false };
    await patch({ 'guestBoard.hand': me.hand, 'guestBoard.st': me.st });
    log(`Set a card face-down (${card.name})`);
  }

  // Battle Phase (none on turn 1): each attack-position monster attacks only when it wins
  // (or hits directly).
  if (!firstTurn) await phase('battle');
  for (const a of firstTurn ? [] : MONSTER_SLOTS) {
    const attacker = me.m1[a];
    if (!attacker?.exists || attacker.set || attacker.defensePosition) continue;
    if (them.lifePoints <= 0) break;
    const targets = MONSTER_SLOTS.filter((i) => them.m1[i]?.exists);
    if (!targets.length) {
      them.lifePoints = Math.max(0, them.lifePoints - atk(attacker));
      await patch({ 'hostBoard.lifePoints': them.lifePoints, 'duel.battle': { by: BOT, attacker: attacker.name, target: null } });
      log(`${attacker.name} attacks directly for ${atk(attacker)} (you: ${them.lifePoints} LP)`);
      continue;
    }
    const inAttack = targets.filter((i) => !them.m1[i].set && !them.m1[i].defensePosition && atk(them.m1[i]) < atk(attacker))
      .sort((x, y) => atk(them.m1[y]) - atk(them.m1[x]));
    const inDefense = targets.filter((i) => them.m1[i].set || them.m1[i].defensePosition);
    if (inAttack.length) {
      const t = inAttack[0];
      const target = them.m1[t];
      them.lifePoints = Math.max(0, them.lifePoints - (atk(attacker) - atk(target)));
      them.graveyard.push(asGraveCard(target));
      them.m1[t] = emptySlot();
      await patch({ 'hostBoard.m1': them.m1, 'hostBoard.graveyard': them.graveyard, 'hostBoard.lifePoints': them.lifePoints, 'duel.battle': { by: BOT, attacker: attacker.name, target: target.name } });
      log(`${attacker.name} destroys your ${target.name} (you: ${them.lifePoints} LP)`);
    } else if (inDefense.length && atk(attacker) >= 1500) {
      const t = inDefense[0];
      const target = them.m1[t];
      if (atk(attacker) > def(target)) {
        them.graveyard.push(asGraveCard(target));
        them.m1[t] = emptySlot();
        await patch({ 'hostBoard.m1': them.m1, 'hostBoard.graveyard': them.graveyard, 'duel.battle': { by: BOT, attacker: attacker.name, target: target.set ? 'a face-down monster' : target.name } });
        log(`${attacker.name} destroys your defending ${target.name}`);
      } else {
        them.m1[t] = { ...target, set: false }; // the attack flips it face-up
        me.lifePoints = Math.max(0, me.lifePoints - (def(target) - atk(attacker)));
        await patch({ 'hostBoard.m1': them.m1, 'guestBoard.lifePoints': me.lifePoints, 'duel.battle': { by: BOT, attacker: attacker.name, target: target.set ? 'a face-down monster' : target.name } });
        log(`${attacker.name} bounces off your ${target.name} (bot: ${me.lifePoints} LP)`);
      }
    }
  }
  if (!firstTurn) await phase('main2');
  await phase('end');
}

process.on('SIGTERM', async () => {
  // Stopped from outside: leave the room so the host can be joined again.
  try {
    await api.update('rooms', HOST, { opponent: '' });
    await api.update('users', BOT, { hostedBy: '' });
  } catch {}
  process.exit(0);
});

let turns = 0;
// Live updates may not report a deleted room, so check it directly every few seconds too.
async function checkRoom() {
  const r = await getDoc(api, 'rooms', HOST).catch(() => latest);
  if (!r || r.opponent !== BOT) roomGone = true;
  else latest = r;
}
const over = () => !!(latest.duel && latest.duel.result);
let announced = '';
let ticks = 0;
while (!roomGone && !over() && turns < TURNS) {
  await sleep(1000);
  if (++ticks % 3 === 0) await checkRoom();
  if (roomGone || over()) break;
  const duel = latest.duel;
  if (!duel) continue;
  if (duel.turnPlayer !== BOT) {
    const note = `${duel.turn}:${duel.turnPlayer}`;
    if (note !== announced) { announced = note; log(`Turn ${duel.turn}: your turn. Tap "End Turn" on your screen when you're done.`); }
    continue;
  }
  turns += 1;
  try {
    await playTurn(duel);
    latest = (await getDoc(api, 'rooms', HOST)) || latest;
    if (!over()) await patch({ 'duel.turn': duel.turn + 1, 'duel.turnPlayer': HOST, 'duel.phase': 'draw' });
  } catch (err) {
    log('Turn failed:', err.message);
    await sleep(5000);
  }
  latest = (await getDoc(api, 'rooms', HOST)) || latest;
}

const result = latest.duel && latest.duel.result;
if (roomGone) log('The room closed; the bot left.');
else if (result) log(result.winner === BOT ? `The bot wins: ${result.reason}.` : result.winner ? `You win: ${result.reason}.` : `Draw: ${result.reason}.`);
else log(`Done after ${turns} turns. The bot stays in the room until you leave.`);

// Wait in the room until the host leaves, then tidy up.
while (!roomGone) { await sleep(3000); await checkRoom(); }
ws.close();
await api.update('users', BOT, { hostedBy: '' }).catch(() => {});
process.exit(0);
