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
import fs from 'node:fs';
import path from 'node:path';
import http2 from 'node:http2';
import crypto from 'node:crypto';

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
  const sendOne = (loaded, token, { title, body, data }) => new Promise((resolve) => {
    const host = loaded.config.production ? 'api.push.apple.com' : 'api.sandbox.push.apple.com';
    const payload = JSON.stringify({ aps: { alert: { title, body }, sound: 'default' }, ...(data || {}) });
    let req;
    try {
      req = clientFor(host).request({
        ':method': 'POST',
        ':path': `/3/device/${token}`,
        authorization: `bearer ${signedToken(loaded)}`,
        'apns-topic': loaded.config.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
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

export function duelInviteNotification(from) {
  return {
    title: 'Duel invite',
    body: `${from} invited you to a duel. Tap to join.`,
    data: { type: 'duelInvite', from },
  };
}

// "It's your turn": when a duel's turn passes to a player (not at the duel's start, not once it's
// over, not for the bot). The notification says whose duel it is and which turn; tapping it
// opens the app on the duel (src/HomePage.js). While the app is open no banner shows.
export function turnNotification(previous, next, { botName } = {}) {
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
      data: { type: 'yourTurn', room: next.host, rival },
    },
  };
}

export function deckGiftNotification(from, deck) {
  return {
    title: 'A deck for you',
    body: `${from} sent you their deck "${String(deck).slice(0, 60)}". Open Your Decks to add it.`,
    data: { type: 'deckGift', from },
  };
}
