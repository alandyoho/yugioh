// A practice opponent: waits for <host> (default "yugi") to open a duel room, joins it with
// the bot's "Kaiba Reloaded Starter Deck", and plays <turns> turns (default 5).
//
//   node scripts/duel-bot.js [host] [--turns=5] [--quiet=15]
//
// The app has no turn button, so the bot treats your turn as over once you've changed your
// side of the board and then left it alone for --quiet seconds. On its turn it draws, normal
// summons its strongest monster (tributing when needed), sets a spell or trap, and attacks
// where it would win. It writes the room the same way the drag-and-drop duel screen does.
// It stops when its turns are done, a player hits 0, or the host leaves (room deleted).
import { API, botLogin, getDoc, isExtraDeckCard, sleep } from './lib.js';

const args = process.argv.slice(2);
const flag = (name, def) => Number((args.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1]) || def;
const HOST = args.find((a) => !a.startsWith('--')) || 'yugi';
const TURNS = flag('turns', 5);
const QUIET_MS = flag('quiet', 15) * 1000;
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

// The host's screen deals their opening hand just after we join. Wait for it to arrive and
// settle, so it isn't mistaken for the host's first move.
let latest = await getDoc(api, 'rooms', HOST);
for (let i = 0, stableFor = 0, last = ''; i < 30 && stableFor < 3; i++) {
  await sleep(1000);
  latest = (await getDoc(api, 'rooms', HOST)) || latest;
  const now = JSON.stringify(latest.hostBoard);
  stableFor = latest.hostBoard.hand.length > 0 && now === last ? stableFor + 1 : 0;
  last = now;
}

// ---- follow the room live ----
let hostBaseline = JSON.stringify(latest.hostBoard);
let hostChangedAt = 0;
let botBusy = false;
let roomGone = false;
const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/realtime?token=${encodeURIComponent(token)}`);
ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'subscribe', path: `rooms/${HOST}` })));
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(String(ev.data));
  if (msg.type !== 'snapshot' || msg.path !== `rooms/${HOST}`) return;
  if (!msg.exists || msg.data.opponent !== BOT) { roomGone = true; return; }
  latest = msg.data;
  const hostNow = JSON.stringify(latest.hostBoard);
  if (!botBusy && hostNow !== hostBaseline) {
    hostBaseline = hostNow;
    hostChangedAt = Date.now();
  }
});
ws.addEventListener('close', () => { if (!roomGone) log('Live connection closed.'); });

async function patch(fields) {
  await api.update('rooms', HOST, fields);
  await sleep(STEP_MS);
}

async function playTurn(turn) {
  const me = structuredClone(latest.guestBoard);
  const them = structuredClone(latest.hostBoard);
  log(`--- Bot turn ${turn} of ${TURNS} ---`);

  // Draw.
  if (deck.length) {
    const card = deck.shift();
    me.hand.push(card);
    await patch({ 'guestBoard.hand': me.hand });
    log(`Drew ${card.name} (${deck.length} left in deck)`);
  }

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

  // Battle: each attack-position monster attacks only when it wins (or hits directly).
  for (const a of MONSTER_SLOTS) {
    const attacker = me.m1[a];
    if (!attacker?.exists || attacker.set || attacker.defensePosition) continue;
    if (them.lifePoints <= 0) break;
    const targets = MONSTER_SLOTS.filter((i) => them.m1[i]?.exists);
    if (!targets.length) {
      them.lifePoints = Math.max(0, them.lifePoints - atk(attacker));
      await patch({ 'hostBoard.lifePoints': them.lifePoints });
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
      await patch({ 'hostBoard.m1': them.m1, 'hostBoard.graveyard': them.graveyard, 'hostBoard.lifePoints': them.lifePoints });
      log(`${attacker.name} destroys your ${target.name} (you: ${them.lifePoints} LP)`);
    } else if (inDefense.length && atk(attacker) >= 1500) {
      const t = inDefense[0];
      const target = them.m1[t];
      if (atk(attacker) > def(target)) {
        them.graveyard.push(asGraveCard(target));
        them.m1[t] = emptySlot();
        await patch({ 'hostBoard.m1': them.m1, 'hostBoard.graveyard': them.graveyard });
        log(`${attacker.name} destroys your defending ${target.name}`);
      } else {
        them.m1[t] = { ...target, set: false }; // the attack flips it face-up
        me.lifePoints = Math.max(0, me.lifePoints - (def(target) - atk(attacker)));
        await patch({ 'hostBoard.m1': them.m1, 'guestBoard.lifePoints': me.lifePoints });
        log(`${attacker.name} bounces off your ${target.name} (bot: ${me.lifePoints} LP)`);
      }
    }
  }
}

process.on('SIGTERM', async () => {
  // Stopped from outside: leave the room so the host can be joined again.
  try {
    await api.update('rooms', HOST, { opponent: '' });
    await api.update('users', BOT, { hostedBy: '' });
  } catch {}
  process.exit(0);
});

let turn = 0;
log(`Your move. When you're done, leave your side alone for ${QUIET_MS / 1000} s and the bot will play.`);
// Live updates may not report a deleted room, so check it directly every few seconds too.
async function checkRoom() {
  const r = await getDoc(api, 'rooms', HOST).catch(() => latest);
  if (!r || r.opponent !== BOT) roomGone = true;
}
let ticks = 0;
while (!roomGone && turn < TURNS) {
  await sleep(1000);
  if (++ticks % 3 === 0) await checkRoom();
  if (roomGone) break;
  if (!hostChangedAt || Date.now() - hostChangedAt < QUIET_MS) continue;
  if (latest.hostBoard.lifePoints <= 0 || latest.guestBoard.lifePoints <= 0) break;
  turn += 1;
  botBusy = true;
  try {
    await playTurn(turn);
  } catch (err) {
    log('Turn failed:', err.message);
  }
  await sleep(1500);
  latest = (await getDoc(api, 'rooms', HOST)) || latest;
  hostBaseline = JSON.stringify(latest.hostBoard);
  hostChangedAt = 0;
  botBusy = false;
  log(turn < TURNS ? 'Your turn.' : `That was the bot's last turn.`);
}

if (roomGone) log('The room closed; the bot left.');
else if (latest.hostBoard.lifePoints <= 0) log('You hit 0 LP: the bot wins.');
else if (latest.guestBoard.lifePoints <= 0) log('The bot hit 0 LP: you win!');
else log(`Done after ${turn} turns. The bot stays in the room until you leave.`);

// Wait in the room until the host leaves, then tidy up.
while (!roomGone) { await sleep(3000); await checkRoom(); }
ws.close();
await api.update('users', BOT, { hostedBy: '' }).catch(() => {});
process.exit(0);
