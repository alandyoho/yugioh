// Sends iPhone push notifications straight to Apple's push service (APNs), with no
// third-party service in between.
//
// The settings live in data/apns.json, which only the server owner writes:
//   { "keyId": "ABC123DEFG", "teamId": "EXDGWQ4Y4B", "bundleId": "com.example.app",
//     "keyFile": "AuthKey_ABC123DEFG.p8", "production": true }
// keyFile is the push key downloaded from the Apple Developer site, relative to data/.
// TestFlight and App Store builds use the production service; set "production": false only
// for a build run straight from Xcode. Without the file, pushes are off and invites still
// show up in the app. The file is read when a push is sent, so changes need no restart.
import { savingIn } from '../shared/saving.js';
import fs from 'node:fs';
import path from 'node:path';
import http2 from 'node:http2';
import crypto from 'node:crypto';
import { findResponses } from '../shared/attack-responses.js';
import { unfinished, waitingFor } from './rooms.js';

const TOKEN_MS = 50 * 60_000; // Apple accepts a signed token for up to an hour.

export function createApnsSender(configFile, { log = console, connect = http2.connect } = {}) {
  let cached = null; // { mtimeMs, config, key }
  let jwt = null; // { value, madeAt, keyId }
  let session = null; // { host, client }

  const load = () => {
    let stat;
    try {
      stat = fs.statSync(configFile);
    } catch {
      cached = null;
      return null;
    }
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached;
    try {
      const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      for (const field of ['keyId', 'teamId', 'bundleId', 'keyFile']) {
        if (typeof config[field] !== 'string' || !config[field]) throw new Error(`needs "${field}"`);
      }
      const key = crypto.createPrivateKey(fs.readFileSync(path.resolve(path.dirname(configFile), config.keyFile)));
      cached = { mtimeMs: stat.mtimeMs, config: { production: true, ...config }, key };
      jwt = null;
      return cached;
    } catch (err) {
      log.error(`Push notifications are off: ${configFile} couldn't be used (${err.message})`);
      cached = null;
      return null;
    }
  };

  const signedToken = ({ config, key }) => {
    if (jwt && jwt.keyId === config.keyId && Date.now() - jwt.madeAt < TOKEN_MS) return jwt.value;
    const part = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: config.keyId })}.${part({ iss: config.teamId, iat: Math.floor(Date.now() / 1000) })}`;
    const signature = crypto.sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    jwt = { value: `${unsigned}.${signature}`, madeAt: Date.now(), keyId: config.keyId };
    return jwt.value;
  };

  const clientFor = (host) => {
    if (session && session.host === host && !session.client.closed && !session.client.destroyed) return session.client;
    const client = connect(`https://${host}`);
    client.on('error', (err) => log.error('Push connection error:', err.message));
    client.on('close', () => {
      if (session && session.client === client) session = null;
    });
    // Let the server exit even with the connection open.
    if (client.unref) client.unref();
    session = { host, client };
    return client;
  };

  // Sends one notification to one device. Answers { ok } or { ok: false, status, reason, gone },
  // where gone means Apple says the token is no longer valid and should be forgotten.
  const sendOne = (loaded, token, { title, body, data, collapse }) => new Promise((resolve) => {
    const host = loaded.config.production ? 'api.push.apple.com' : 'api.sandbox.push.apple.com';
    // data goes under "body" too: that's the only part of a push that expo-notifications gives the
    // app as content.data on an iPhone.
    const payload = JSON.stringify({ aps: { alert: { title, body }, sound: 'default', ...(collapse ? { 'thread-id': collapse } : {}) }, ...(data || {}), ...(data ? { body: data } : {}) });
    let req;
    try {
      req = clientFor(host).request({
        ':method': 'POST',
        ':path': `/3/device/${token}`,
        authorization: `bearer ${signedToken(loaded)}`,
        'apns-topic': loaded.config.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        // A newer notification about the same duel replaces the older one (Apple allows 64 bytes).
        ...(collapse ? { 'apns-collapse-id': collapse } : {}),
        'content-type': 'application/json',
      });
    } catch (err) {
      resolve({ ok: false, status: 0, reason: err.message, gone: false });
      return;
    }
    let status = 0;
    let text = '';
    req.setEncoding('utf8');
    req.on('response', (headers) => { status = headers[':status']; });
    req.on('data', (chunk) => { text += chunk; });
    req.on('end', () => {
      if (status === 200) return resolve({ ok: true });
      let reason = '';
      try { reason = JSON.parse(text).reason || ''; } catch { /* no body */ }
      resolve({ ok: false, status, reason, gone: status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered' });
    });
    req.on('error', (err) => resolve({ ok: false, status, reason: err.message, gone: false }));
    req.setTimeout(10_000, () => req.close(http2.constants.NGHTTP2_CANCEL));
    req.end(payload);
  });

  return {
    configured: () => Boolean(load()),
    async send(tokens, message) {
      const loaded = load();
      if (!loaded) return [];
      return Promise.all(tokens.map(async (token) => ({ token, ...(await sendOne(loaded, token, message)) })));
    },
    close() {
      if (session) session.client.close();
      session = null;
    },
  };
}

export function duelInviteNotification(from, match = false) {
  return {
    title: match ? 'Match invite' : 'Duel invite',
    body: `${from} invited you to a ${match ? 'Match (best of 3)' : 'duel'}. Tap to join.`,
    data: { type: 'duelInvite', from },
  };
}

// "It's your turn": when a duel's turn passes to a player (not at the duel's start, not once it's
// over, not for the bot). The notification says whose duel it is and which turn; tapping it
// opens the app on the duel (src/HomePage.js). While the app is open no banner shows.
export function turnNotification(previous, next, { botName, roomId = next && next.host } = {}) {
  const was = previous && previous.duel;
  const duel = next && next.duel;
  if (!was || !duel || duel.result || was.startedAt !== duel.startedAt) return null;
  if (!duel.turnPlayer || duel.turnPlayer === was.turnPlayer || duel.turnPlayer === botName) return null;
  const to = duel.turnPlayer;
  const rival = to === next.host ? next.opponent : next.host;
  if (!rival) return null;
  return {
    to,
    message: {
      title: "It's your turn",
      body: `Turn ${duel.turn || ''}: your duel with ${rival} is waiting for you.`.replace('Turn : ', ''),
      data: { type: 'yourTurn', room: roomId, rival },
      collapse: duelThread(roomId),
    },
  };
}

// "bob is back": when a player opens an unfinished duel again after a while away (presence.js), for
// the other player. data.type is 'yourTurn' so that every version of the app opens the duel.
export function resumeNotification(room, player, { botName, roomId = room && room.host } = {}) {
  if (!room || !room.duel || !unfinished(room) || player === botName) return null;
  if (player !== room.host && player !== room.opponent) return null;
  const to = player === room.host ? room.opponent : room.host;
  if (!to || to === player || to === botName) return null;
  const state = room.duel.result ? 'Your Match goes on.' : waitingFor(room, to) ? "It's waiting for your move." : "It's their move.";
  return {
    to,
    message: { title: `${player} is back`, body: `${player} resumed your duel. ${state}`, data: { type: 'yourTurn', room: roomId, rival: player }, collapse: duelThread(roomId) },
  };
}

export const duelThread = (roomId) => `duel-${crypto.createHash('sha256').update(String(roomId)).digest('hex').slice(0, 32)}`;
const inSlot = (slot) => (slot && slot.card ? slot.card : slot) || null;
const HOW = { normal: 'Normal Summoned', special: 'Special Summoned', flip: 'Flip Summoned' };
const listed = (names) => (names.length < 2 ? names[0] || 'a monster' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// "Do you have a response?": when the duel starts waiting for a player's answer: to a Summon, a
// card or effect (also in the middle of a Chain), an attack, or a choice an effect gives them.
// The server only opens those windows for a player who could answer (or asked to be asked every
// time), and this goes to that player alone. It never names their own cards: it shows on a lock
// screen. data.type is 'yourTurn' so that every version of the app opens the duel when it's tapped.
export function responseNotification(previous, next, { botName, roomId = next && next.host } = {}) {
  const was = previous && previous.duel;
  const duel = next && next.duel;
  if (!was || !duel || duel.result || was.startedAt !== duel.startedAt || !next.host || !next.opponent) return null;
  const say = (from, title, body) => {
    const to = from === next.host ? next.opponent : next.host;
    if ((from !== next.host && from !== next.opponent) || to === botName) return null;
    return { to, message: { title, body, data: { type: 'yourTurn', room: roomId, rival: from }, collapse: duelThread(roomId) } };
  };
  const ASK = 'Do you have a response?';
  const fresh = (key) => duel[key] && !(was[key] && was[key].at === duel[key].at);

  const choice = duel.pendingChoice;
  if (fresh('pendingChoice') && choice.chooser && choice.chooser !== choice.by) return say(choice.by, 'You have a choice to make', `${choice.by} used ${choice.name || 'a card'}. You have about a minute to answer before it's picked for you.`);

  // What goes instead of a monster that would be destroyed (saving.js).
  const saving = savingIn(next).find((s) => !savingIn(previous).some((w) => w.key === s.key && w.at === s.at));
  if (saving) return say(saving.chooser === next.host ? next.opponent : next.host, 'You have a choice to make', `${saving.card.name} would be destroyed. Choose what goes instead.`);

  if (fresh('drawOffer')) return say(duel.drawOffer.by, 'Draw offer', `${duel.drawOffer.by} offers you a draw.`);

  // passed: they already answered, and the Chain is resolving.
  const link = duel.pendingActivation;
  if (fresh('pendingActivation') && !link.passed) {
    const chained = Array.isArray(link.chain) && link.chain.length > 0;
    const verb = chained ? 'chained' : link.kind === 'monster' ? 'activated the effect of' : 'activated';
    return say(link.by, ASK, `${link.by} ${verb} ${link.name || 'a card'}.`);
  }

  const summon = duel.pendingSummon;
  if (fresh('pendingSummon') && (summon.summons || []).length) {
    const [first] = summon.summons;
    const how = summon.summons.every((s) => s.how === first.how) ? HOW[first.how] || 'Summoned' : 'Summoned';
    const atk = summon.summons.length === 1 && Number(first.atk) ? ` (${first.atk} ATK)` : '';
    return say(summon.by, ASK, `${summon.by} ${how} ${listed(summon.summons.map((s) => s.name || 'a Token'))}${atk}.`);
  }

  // One declaration tells the defender once, also when an effect changes the attack's target.
  const attack = duel.pendingAttack;
  // (Not when their own card removed the target: they're looking at the duel.)
  if (attack && attack.status === 'replay' && attack.targetIndex == null && !(was.pendingAttack && was.pendingAttack.status === 'replay')) {
    const defender = attack.by === next.host ? next.opponent : next.host;
    return say(defender, 'Choose what to attack', `${defender} has a monster now, so ${attack.attackerName || 'your monster'} needs a new target.`);
  }
  if (attack && attack.status === 'declared' && (!was.pendingAttack || ['replay', 'own'].includes(was.pendingAttack.status))) {
    const board = next[attack.by === next.host ? 'guestBoard' : 'hostBoard'] || {};
    const target = attack.targetIndex == null ? null : inSlot((board.m1 || [])[attack.targetIndex]);
    const aim = attack.targetIndex == null ? 'you directly' : `your ${!target || target.set ? 'face-down monster' : target.name || attack.targetName || 'monster'}`;
    const could = findResponses({ board, duel, pending: attack }).length > 0;
    return say(attack.by, could ? ASK : "You're under attack", `${attack.by}'s ${attack.attackerName || 'monster'} is attacking ${aim}.`);
  }
  return null;
}

// A question about a Tutorial lesson is waiting (shared/tutorial-units.js).
export const reviewNotification = () => ({
  title: 'Juno has a question',
  body: 'One quick question about something you learned in the Tutorial.',
  data: { type: 'review' },
  collapse: 'tutorial-review',
});

// A friend request, or a yes to one: what another player's write added to this player's profile.
// Returns { kind, from } or null. (Who may add which name: access.js.)
export function friendNews(previous, next) {
  for (const [list, kind] of [['friendRequests', 'friendRequest'], ['friends', 'friendAccepted']]) {
    const had = (previous && previous[list]) || [], from = ((next && next[list]) || []).find((name) => !had.includes(name));
    if (from) return { kind, from };
  }
  return null;
}
export const friendNotification = (kind, from) => ({
  title: kind === 'friendRequest' ? 'Friend request' : 'New friend',
  body: kind === 'friendRequest' ? `${from} sent you a friend request.` : `${from} accepted your friend request.`,
  data: { type: kind, from },
});

export function deckGiftNotification(from, deck) {
  return {
    title: 'A deck for you',
    body: `${from} sent you their deck "${String(deck).slice(0, 60)}". Open Your Decks to add it.`,
    data: { type: 'deckGift', from },
  };
}
