// HTTP + WebSocket server that stands in for the Firebase services the app used.
//
//   POST   /auth/signup | /auth/login | /auth/logout      accounts and sessions
//          (signup needs { inviteCode } when the server is invite-only; see invites.js)
//   GET    /auth/me    PATCH /auth/profile                  current account
//   POST   /auth/password | /auth/email                     need the current password
//   POST   /auth/reset/request | /auth/reset/confirm        emailed password-reset codes
//   GET    /db/:collection?filters=[...]&limit=n            query a collection
//   GET    /db/:collection/:id                              read a document
//   PUT    /db/:collection/:id   { data, merge }            set (replace or deep-merge)
//   PATCH  /db/:collection/:id   { fields }                 update (dotted paths, array ops)
//   DELETE /db/:collection/:id
//   PUT    /files/:name  (raw body)                         upload, returns { url }
//   POST   /files/:name/mirror  { url }                     copy a card image from YGOPRODeck, returns { url }
//   GET    /files/:name                                     download (public, so <Image> can load it)
//   GET    /cards/search?q=&type=&limit=&offset=&sort=&<filters>    search the card library (cardSearch.js)
//   GET    /cards/filters?type=                             the values its filters can take
//   GET    /tokens                                          the Token pictures a deck can pick (tokens.js)
//   GET    /stats?username=&of=                         a player's stats, yours or a friend's (playerStats.js)
//   GET    /duel/history?username=&id=                 your finished duels, or one of them move by move (duelHistory.js)
//   POST   /tutorial  { username, done }              adds finished Tutorial lessons, answers all of them: { done }
//   GET    /rank?username=                              your rank, by XP (shared/xp.js, ranks.js): { rank }
//   POST   /badges/show  { username, badge }           the badge beside your name (shared/badges.js), or null
//   POST   /players/rename  { username, name }          change the name you're shown by (playerNames.js)
//   GET    /duel/mine?username=…                            your unfinished duels (rooms.js)
//   GET    /duel/rooms?username=…                           rooms you could join
//   POST   /duel/open     { username, invited?, format? }   opens a room: { room }. `host` below is a room's id
//   POST   /duel/rematch  { host, username, first? }        ask for another duel once one is over, or a
//                                                            Match's next one (rematch.js, match.js)
//   POST   /duel/draw     { host, username, action }        offer, withdraw, accept or decline a draw (drawOffer.js)
//   POST   /duel/nudge    { host, username }                tell the other player the duel waits for them (nudge.js)
//   GET    /starter-decks                                   Starter and Structure Decks to copy (starterDecks.js)
//   GET    /starter-decks/:id                               one of them, card by card
//   POST   /starter-decks/:id/copy  { name? }               copy it into your decks; answers { deck: name }
//   GET    /players                                         everyone signed up: { username, imageURL } and
//                                                            how they relate to you (friend, request sent/received)
//   POST   /push/register | /push/unregister  { token, username? }   this phone's push address (push.js)
//   POST   /push/duel-invite  { from, to }                  push a duel invite to a friend's phones
//   GET    /updates/manifest | /updates/files/:name         the iPhone app's over-the-air updates (updates.js)
//   WS     /realtime?token=...                              live document updates
//
// Every request except signup/login, file downloads and /health needs
// "Authorization: Bearer <token>". Signed-out clients may only ask whether a username is
// taken (GET /db/users/:id answers { exists } and nothing else).
import http from 'node:http';
import fs from 'node:fs';
import { sendFile } from './sendFile.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDatabase } from './db.js';
import { handleUpdates } from './updates.js';
import { createAuth, AuthError, RESET_CODE_MS } from './auth.js';
import { resetCodeEmail } from './mailer.js';
import { duelInviteNotification, reviewNotification, deckGiftNotification, turnNotification, responseNotification, resumeNotification, friendNews, friendNotification } from './push.js';
import { createPresence, PING_MS } from './presence.js';
import { badgesOf } from '../shared/badges.js';
import { arrangeDeck } from '../shared/side-deck.js';
import { xpOf } from '../shared/xp.js';
import { createRanks } from './ranks.js';
import { dueReview, reminderFor, withLessons, withReview } from '../shared/tutorial-units.js';
import crypto from 'node:crypto';
import { checkWrite, canReadDeck, ownFriendLists, nameShadows, forgetPlayer, AccessError } from './access.js';
import { changeName, NameError, namesOfAll, nameProblem, nameTaken } from './playerNames.js';
import { shownName, withShownNames } from '../shared/player-names.js';
import { applySet, applyUpdate, queryDocuments, BadRequestError, NotFoundError } from './documents.js';
import { applyRoomRules } from './rules.js';
import { createWrites } from './writes.js';
import { createEvidence } from './evidence.js';
import { recordReplay, replayFor, REPLAYS } from './replay.js';
import { reduce, ActionError, TOLD } from './engine/reduce.js';
import { createSwitch, engineOf, keepAction, ENGINE } from './engine/store.js';
import { FINISHED, recordDuel } from './finishedDuels.js';
import { RECORDS, monsterTypes } from './duelRecords.js';
import { beforeLeaving, surrenderAnyway } from './duel.js';
import { createMilestones, deckPrint } from './milestones.js';
import { addOlderDuels, duelMoves, historyOf } from './duelHistory.js';
import { rivalsOf, statsOf, versus } from './playerStats.js';
import { roomFor, liveDuels } from './spectate.js';
import { DECKS, deckId, byName, applyDeckRequest, checkDeckOut, DeckError, settleReturns, settleTurnedDecks } from './duelDecks.js';
import { applySpecial } from './special-effects.js';
import { createTokens } from './tokens.js';
import { applyRematch, RematchError } from './rematch.js';
import { applyDrawRequest, DrawError } from './drawOffer.js';
import { applyNudge, NudgeError } from './nudge.js';
import { matchGoing } from './match.js';
import { createTimings, readReport } from './timing.js';
import { createLimiter, DEFAULT_LIMITS, LimitError } from './limits.js';
import { createCardSearch } from './cardSearch.js';
import { sendJson, acceptsLiveCompression, LIVE_COMPRESSION } from './compress.js';
import { createOwnPictures } from './ownPictures.js';
import { createStarterDecks } from './starterDecks.js';
import { cleanDeckName, GIFTS, MAX_PENDING_GIFTS, areFriends, deckSize, deckCopy, freeDeckName } from './deckSharing.js';
import { checkRoomForMore, duelsGoing, duelsOf, MAX_DUELS_AT_ONCE, newRoom, openRooms, pickRoomId, ROOM_FRESH_MS, RoomError } from './rooms.js';

const NO_LIMIT = { check() {}, hit() {}, clear() {}, sweep() {} };

// Duels can be left for days (there's no time limit on a turn), so the bot comes back to any it
// was in that someone opened in the last week.
const BOT_RESUME_MS = 7 * 24 * 60 * 60 * 1000;
// How many duels the practice bot plays at once (one process each, about 60 MB apiece on the Pi).
const MAX_BOTS = 4;
const TUTORIAL = 'tutorial'; // by username: the lessons they've finished (shared/tutorial-units.js)
const COLLECTIONS = new Set(['users', 'decks', 'rooms', 'cards']);
const MAX_JSON_BYTES = 5 * 1024 * 1024;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
// What the app sends on its live connection is one short line ({ type, path }).
const MAX_LIVE_MESSAGE = 16 * 1024;
// A connection that stopped reading: past this much waiting to be sent, it is closed (the app
// reconnects by itself). A room is about 100 KB, so this is dozens of updates nobody took.
const MAX_LIVE_QUEUED = 8 * 1024 * 1024;
// The app follows a handful of documents at a time.
const MAX_LIVE_WATCHED = 200;
const FILE_NAME_RE = /^[A-Za-z0-9._-]{1,200}$/;
// Hosts the server may copy card images from. Kept to a fixed list so the mirror
// endpoint can't be used to make the server fetch arbitrary URLs.
const MIRROR_HOSTS = new Set(['images.ygoprodeck.com']);
// What kind of picture these bytes are, from how such a file starts; null if none the app uses.
export function pictureType(bytes) {
  const starts = (...b) => b.every((v, i) => v === null || bytes[i] === v);
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  // HEIC and HEIF, which iPhones take photos in: an "ftyp" box naming one of their brands.
  if (starts(null, null, null, null, 0x66, 0x74, 0x79, 0x70) && /^(heic|heix|hevc|mif1|msf1|heim|heis)/.test(bytes.subarray(8, 12).toString('latin1'))) return 'image/heic';
  return null;
}
const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic'];
// Saved whole or not at all: someone downloading the file it replaces keeps reading the old one.
function saveFile(file, bytes) {
  const part = `${file}.${crypto.randomBytes(6).toString('hex')}.part`;
  fs.writeFileSync(part, bytes);
  fs.renameSync(part, file);
}
// An account, as kept beside what is its own (a file it sent, a name it left): not its email,
// which can change and be taken by someone else afterwards.
const uploaderOf = (user) => crypto.createHash('sha256').update(`account:${user.uid}`).digest('hex').slice(0, 32);
// Names of players who left, by the name in small letters: { by: the account, at }. Their duels
// are still in other players' history and records under that name, so nobody else gets it.
const FORMER = 'formerPlayers';

const CONTENT_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function send(res, status, body) {
  sendJson(res, status, JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'Request body too large'));
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buffer = await readBody(req, MAX_JSON_BYTES);
  if (!buffer.length) return {};
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Body is not valid JSON');
  }
}

const bearer = (header = '') => (header.startsWith('Bearer ') ? header.slice(7).trim() : null);

// Who's asking, for the attempt limits. A request from this machine with X-Forwarded-For came
// through a local proxy (Tailscale Serve or Funnel), so the address that header names is the
// real one. From anywhere else the header is ignored, since a client could write anything in it.
function clientAddress(req) {
  const direct = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const loopback = direct === '127.0.0.1' || direct === '::1';
  const forwarded = req.headers['x-forwarded-for'];
  if (loopback && typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return direct;
}

// Came through a proxy on this machine (Tailscale Serve or Funnel) rather than straight to the
// server's port over Tailscale or the local network.
const viaProxy = (req) => {
  const direct = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  return (direct === '127.0.0.1' || direct === '::1') && typeof req.headers['x-forwarded-for'] === 'string';
};

// The address the client used to reach the server, for links back to it (uploaded pictures).
function requestOrigin(req) {
  if (viaProxy(req)) {
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host).split(',')[0].trim();
    return `${proto}://${host}`;
  }
  return `http://${req.headers.host}`;
}

// Picture links are stored with whichever address made them (often the Tailscale one), but
// someone coming in over Funnel can't use that address. So links to this server's own /files/
// are rewritten to the address each client used. Links elsewhere are left alone.
const ownHosts = () => {
  const names = new Set(['localhost', '127.0.0.1', '[::1]']);
  for (const i of Object.values(os.networkInterfaces()).flat()) if (i) names.add(i.family === 'IPv6' ? `[${i.address}]` : i.address);
  return names;
};
const OWN_FILE_LINK = /\bhttps?:\/\/((?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+)(?::\d+)?)\/files\//g;
function localizeLinks(json, origin, hosts) {
  return json.replace(OWN_FILE_LINK, (link, hostPort) => {
    const host = hostPort.replace(/:\d+$/, '');
    return hosts.has(host) || host.endsWith('.ts.net') ? `${origin}/files/` : link;
  });
}

function checkDocumentPath(collection, id) {
  if (!COLLECTIONS.has(collection)) throw new HttpError(404, `Unknown collection "${collection}"`);
  if (id !== undefined && (!id || id.length > 300 || id.includes('/'))) throw new HttpError(400, 'Invalid document id');
}

// Passwords never belong in the database; the old app wrote them into user documents.
function stripSecrets(collection, data) {
  if (collection === 'users' && data && typeof data === 'object') {
    const { password, ...rest } = data;
    return rest;
  }
  return data;
}

// Another player's profile as you may see it: without their email address or account id.
// Your own profile (the one with your email) comes back whole.
const PRIVATE_PROFILE_FIELDS = ['email', 'uid'];
export function profileFor(viewer, collection, data) {
  if (collection !== 'users' || !data || typeof data !== 'object') return data;
  if (viewer && viewer.email && typeof data.email === 'string' && data.email.toLowerCase() === String(viewer.email).toLowerCase()) return data;
  const shown = { ...data };
  for (const field of PRIVATE_PROFILE_FIELDS) delete shown[field];
  return shown;
}

// The practice bot's levels: easy plays one move at a time, normal plans its turns, and hard plans
// them with a stronger Deck (bot-decks.json). A room remembers its own (room.botLevel).
const BOT_LEVELS = ['easy', 'normal', 'hard'];
const BOT_DECKS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bot-decks.json');
const BOT_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'duel-bot.js');

// One account's email, however its letters are cased (as access.js compares them).
const sameEmail = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
// Errors that are an answer to the request, not the server going wrong.
const expected = (err) => err instanceof HttpError || err instanceof AuthError || err instanceof BadRequestError || err instanceof NotFoundError || err instanceof LimitError || err instanceof AccessError;

export function createServer({ dataDir, log = console, fetchImpl = fetch, startBot = null, downloadsDir = null, inviteOnly = false, limits = {}, cardLibraryFile = null, mailer = null, push = null, awayMs = undefined, engine = null } = {}) {
  const db = openDatabase(dataDir === ':memory:' ? ':memory:' : path.join(dataDir, 'yugioh.sqlite'));
  // Cards the room rules sent back to a stored Deck (board.returning): moved there now.
  const settle = (host, room) => {
    const io = [(u) => db.getDocument(DECKS, deckId(host, u)), (u, stored) => db.putDocument(DECKS, deckId(host, u), stored)];
    return settleTurnedDecks(settleReturns(room, ...io), ...io);
  };
  // Finished duels are written down (finishedDuels.js). A problem there never stops a move.
  const deckAs = (host, room) => (username) => {
    const dealt = username && db.getDocument(DECKS, deckId(host, username));
    const original = dealt && dealt.deck ? db.getDocument('decks', `${username}-${dealt.deck}`) : null;
    // As it was played: swapped with the Side Deck, in a Match's later duels.
    const saved = (original && dealt.played && arrangeDeck(original, dealt.played)) || original;
    if (!dealt || dealt.startedAt !== (room.duel.startedAt ?? null)) return null;
    const cards = (list) => (Array.isArray(list) ? list : []).map((c) => ({ id: c.id, name: c.name, n: Math.max(1, Math.min(3, Number(c.quantity) || 1)) }));
    return { name: dealt.deck || null, mainDeck: cards(saved && saved.mainDeck), extraDeck: cards(saved && saved.extraDeck), types: monsterTypes(saved && saved.mainDeck) };
  };
  const keepDuel = (host, previous, room, writer, pending = null) => {
    try { recordDuel(db, host, previous, room, room && room.duel ? deckAs(host, room) : undefined, { writer, pending, isBot: (name) => name === practiceBotName() }); } catch (err) { log.error?.('Could not write the duel down:', err.message); }
  };
  // Surrender always works. The card rules already end the duel on a surrender when one of them
  // throws (rules.js); this is for anything else on the way that does (a stored Deck, the replay,
  // the save's own checks): the duel is ended from the room as it was and nothing else is done.
  // Returns { previous, room }, or null when this isn't that player's surrender of a duel going on.
  const surrenderOnly = (host, username, write, who, cause) => db.transaction(() => {
    const previous = db.getDocument('rooms', host);
    if (!previous || ![previous.host, previous.opponent].includes(username)) return null;
    const ended = surrenderAnyway(previous, { duel: { surrender: username } }, username);
    if (!ended) return null;
    log.error?.(`Ending ${host}'s duel on ${username}'s surrender without the usual steps, after:`, cause);
    evidence.error(cause, { where: 'a surrender, ended without the usual steps', room: host, who: username, code: write && write.code });
    const room = writes.save(host, previous, ended, { by: username, ...write, fields: { 'duel.surrender': username }, told: ['duel.surrender'], route: 'surrender only' });
    if (write && write.id) writes.remember(who, write.id, {});
    try { recordReplay(db, host, previous, room); } catch (err) { log.error?.('Could not record the surrender for the replay:', err.message); }
    keepDuel(host, previous, room, username);
    return { previous, room };
  });
  // The actions the duel engine carries out (engine/store.js); engine: a fixed list, for tests.
  const engineOn = createSwitch({ dataDir, fixed: engine, log });
  // What is written down for looking into a problem afterwards (evidence.js).
  const evidence = createEvidence({ db, dataDir, log });
  const writes = createWrites({ db, dataDir, log, engine: engineOn, evidence });
  // The card rules, for a change by `who` to `room`: a rule that threw on a surrender is written down
  // (the duel ended anyway). One that threw on anything else fails the request, and is written down there.
  const ruled = (room, who, more = {}) => ({ writer: who, ...more, onError: (err, { surrendered }) => { if (surrendered) evidence.error(err, { where: 'card rules, on a surrender', room, who }); } });
  // After a change to a room is saved: is every copy of a card still in one place?
  const checkCards = (host) => {
    const room = db.getDocument('rooms', host);
    if (!room) return evidence.forgetCards(host);
    // Only a Deck dealt for this duel: one left from the duel before isn't part of it.
    const dealt = (name) => { const d = name ? db.getDocument(DECKS, deckId(host, name)) : null; return d && room.duel && d.startedAt === (room.duel.startedAt ?? null) ? d : null; };
    evidence.cards(host, room, { host: dealt(room.host), guest: dealt(room.opponent) });
  };
  const timings = createTimings({ dataDir, log });
  const auth = createAuth(db);
  const uploadsDir = dataDir === ':memory:' ? fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'yugioh-uploads-')) : path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const tokens = createTokens(uploadsDir);
  // Files the owner puts here for testers (the iPhone app): read-only, nothing can upload to it.
  const downloads = downloadsDir || (dataDir === ':memory:' ? null : path.join(dataDir, 'downloads'));

  // path ("rooms/alice") -> Set of sockets watching it
  const watchers = new Map();
  // Sends to a live connection, unless it has stopped reading: then it's closed, not queued for.
  const sendLive = (socket, message) => {
    if (socket.bufferedAmount > MAX_LIVE_QUEUED) return socket.terminate();
    socket.send(message);
  };
  const notify = (collection, id) => {
    if (collection === 'rooms') { try { checkCards(id); } catch (err) { log.error?.('Could not check the cards of a duel:', err.message); } }
    const key = `${collection}/${id}`;
    const sockets = watchers.get(key);
    if (!sockets || !sockets.size) return;
    const data = db.getDocument(collection, id);
    // One message per (address, owner or not): a profile's owner gets it whole, others without the email.
    const messages = new Map();
    for (const socket of sockets) {
      if (socket.readyState !== socket.OPEN) continue;
      if (collection === 'rooms' && !socket.names) socket.names = namesOf(socket.user);
      const shown = shownTo(socket.user, collection, data, socket.names);
      const variant = `${socket.origin}\n${shown === data}`;
      if (!messages.has(variant)) messages.set(variant, withOwnLinks({ type: 'snapshot', path: key, exists: data !== null, data: shown }, socket.origin));
      // One connection that can't be written to must not fail the change for everyone else.
      try { sendLive(socket, messages.get(variant)); } catch (err) { log.error?.("Couldn't send an update to a connection:", err.message); }
    }
  };

  // The account's usernames (normally one), for showing it a room as a player or a watcher.
  const namesOf = (viewer) => new Set(viewer && viewer.email ? db.listDocuments('users')
    .filter(({ data }) => data && typeof data.email === 'string' && data.email.toLowerCase() === String(viewer.email).toLowerCase())
    .map(({ id }) => id) : []);
  // A document as this viewer sees it: other players' profiles without their email; a room
  // they're not playing in without the players' hidden cards (spectate.js).
  const shownTo = (viewer, collection, data, names) => (collection === 'rooms' ? roomFor(names || namesOf(viewer), data) : profileFor(viewer, collection, data));

  const baseUrl = requestOrigin;
  // This machine's own addresses, worked out once (see localizeLinks).
  const hosts = ownHosts();
  // The card library's pictures, used instead of YGOPRODeck's wherever this server has them.
  const libraryFile = cardLibraryFile || (dataDir === ':memory:' ? null : path.join(dataDir, 'card-library', 'cards.json'));
  const pictures = createOwnPictures(libraryFile && path.dirname(libraryFile));
  const withOwnLinks = (body, origin) => pictures.localize(localizeLinks(JSON.stringify(body), origin, hosts), origin);
  const sendDocs = (res, req, status, body) => {
    sendJson(res, status, withOwnLinks(body, requestOrigin(req)));
  };

  // Card search; without a card library the app searches YGOPRODeck instead.
  const cards = createCardSearch(libraryFile || '/nonexistent');
  const starterDecks = createStarterDecks(cards);
  const botDecks = createStarterDecks(cards, { file: BOT_DECKS_FILE });

  // "It's your turn" and "Do you have a response?" (push.js): sent after the write that passed the
  // turn or opened a response window, to the player the duel now waits for. Failures are only logged.
  const pushTurn = (roomId, previous, next) => {
    if (!push || !push.configured()) return;
    const names = { botName: practiceBotName(), roomId };
    pushDuel(turnNotification(previous, next, names) || responseNotification(previous, next, names));
  };
  // A notification with the players' shown names in it: messages are written with their IDs.
  const named = (message, ...ids) => {
    const all = playerNames(), names = Object.fromEntries(ids.filter((id) => id && Object.hasOwn(all, id)).map((id) => [id, all[id]]));
    return { ...message, title: withShownNames(message.title, names), body: withShownNames(message.body, names) };
  };
  const pushDuel = (turn) => {
    if (!turn) return false;
    const tokens = db.pushTokensFor(turn.to);
    if (!tokens.length) return false;
    push.send(tokens, named(turn.message, turn.to, turn.message.data.rival)).then((results) => {
      for (const r of results || []) if (r && r.gone) db.deletePushToken(r.token);
    }).catch((err) => log.error("Couldn't send the duel notification:", err.message));
    return true;
  };

  // "bob sent you a friend request", "bob accepted your friend request".
  const pushFriendNews = (to, previous, next) => {
    const news = push && push.configured() && friendNews(previous, next);
    const tokens = news ? db.pushTokensFor(to) : [];
    if (!tokens.length) return;
    // Asked, turned down and asked again: not a notification every time.
    const pair = `${news.kind}\n${news.from}\n${to}`;
    try { limiter.friendPushPerPair.check(pair); } catch (err) { if (err instanceof LimitError) return; throw err; }
    limiter.friendPushPerPair.hit(pair);
    const message = friendNotification(news.kind, playerName(news.from));
    push.send(tokens, { ...message, data: { ...message.data, from: news.from } }).then((results) => {
      for (const r of results || []) if (r && r.gone) db.deletePushToken(r.token);
    }).catch((err) => log.error("Couldn't send the friend notification:", err.message));
  };

  // "bob is back": a player opened a duel they'd left a while ago, and the other one doesn't have
  // it open (presence.js).
  const presence = createPresence({ awayMs });
  const playerOf = (ws, room) => (room ? [room.host, room.opponent].find((name) => name && ws.names && ws.names.has(name)) : null);
  const openedDuel = (ws, roomId, room) => {
    const player = playerOf(ws, room);
    if (!player || !presence.cameBack(roomId, player, room.duel && room.duel.startedAt)) return;
    if (!push || !push.configured()) return;
    const news = resumeNotification(room, player, { botName: practiceBotName(), roomId });
    if (!news) return;
    const there = [...(watchers.get(`rooms/${roomId}`) || [])].some((other) => other !== ws && presence.awake(other.heardAt) && other.names && other.names.has(news.to));
    if (!there) pushDuel(news);
  };

  // The practice bot's username, so it isn't offered as a friend.
  let botNameFound = null;
  const practiceBotName = () => {
    if (botNameFound || dataDir === ':memory:') return botNameFound;
    try {
      botNameFound = JSON.parse(fs.readFileSync(path.join(dataDir, 'bot-account.json'), 'utf8')).username || null;
      return botNameFound;
    } catch {
      return null;
    }
  };
  try { db.transaction(() => addOlderDuels(db, FINISHED, { isBot: (name) => name === practiceBotName() })); } catch (err) { log.error?.("Couldn't add older duels to the history:", err.message); }

  // A practice bot per room, up to MAX_BOTS at once. Each writes to data/bot.log and exits when
  // its duel is over, or when the room it's waiting for doesn't open.
  const bots = new Map(); // host -> child process
  const running = (child) => child && child.exitCode === null && !child.killed;
  const botCount = () => [...bots.values()].filter(running).length;
  const launchBot = (host, apiUrl) => {
    const { botLevel } = db.getDocument('rooms', host) || {};
    const level = BOT_LEVELS.includes(botLevel) ? botLevel : 'easy';
    const child = (startBot || spawnBot)(host, apiUrl, { level, decks: level === 'hard' ? readyBotDecks() : [] });
    child.host = host;
    bots.set(host, child);
    if (typeof child.on === 'function') child.on('exit', () => { if (bots.get(host) === child) bots.delete(host); });
    return child;
  };
  // With every bot taken, one in a duel its player doesn't have open leaves it, so paused duels
  // don't keep the bots from everyone else. It's back when that player is (rejoinBot).
  const botFree = () => {
    if (botCount() < MAX_BOTS) return true;
    const away = ([id, child]) => {
      const room = running(child) && typeof child.kill === 'function' ? db.getDocument('rooms', id) : null;
      return room && room.opponent && !(Date.now() - room.lastSeen < ROOM_FRESH_MS);
    };
    const idle = [...bots.entries()].find(away);
    if (!idle) return false;
    idle[1].kill();
    bots.delete(idle[0]);
    log.log(`The practice bot left room ${idle[0]}, paused, for another duel`);
    return true;
  };
  // Hard's Decks, put in the bot's account from the card library each time it starts, so a change to
  // bot-decks.json counts at once. Without a card library it plays its usual Deck.
  const readyBotDecks = () => {
    const botName = practiceBotName();
    try {
      const list = botName ? botDecks.list() : null;
      return (list || []).map(({ id, title }) => {
        const { deck } = botDecks.build(id, (card) => db.getDocument('cards', card));
        db.putDocument('decks', `${botName}-${title}`, deck);
        return title;
      });
    } catch (err) {
      log.error?.("Couldn't build the practice bot's Decks:", err.message);
      return [];
    }
  };
  const spawnBot = (host, apiUrl, { level = 'easy', decks = [] } = {}) => {
    const logFile = path.join(dataDir === ':memory:' ? uploadsDir : dataDir, 'bot.log');
    const out = fs.openSync(logFile, 'a');
    const child = spawn(process.execPath, [BOT_SCRIPT, host, `--level=${level}`, ...decks.map((name) => `--deck=${name}`)], {
      cwd: path.dirname(path.dirname(BOT_SCRIPT)),
      env: { ...process.env, API_URL: apiUrl },
      stdio: ['ignore', out, out],
    });
    fs.closeSync(out);
    child.on('error', (err) => log.error('The practice bot failed to start:', err.message));
    return child;
  };

  // Who is shown by which name (shared/player-names.js); phones get it when they connect and
  // whenever it changes.
  const playerNames = () => namesOfAll(db.listDocuments('users'));
  const playerName = (id) => shownName(id, playerNames());
  const connected = new Set();
  const namesMessage = () => JSON.stringify({ type: 'names', names: playerNames() });
  const tellNames = () => { const message = namesMessage(); for (const ws of connected) if (ws.readyState === ws.OPEN) { try { ws.send(message); } catch { /* that connection is going away */ } } };

  // The signed-in account's own profile by username, or a 403.
  // Which request an error came from, without what names a player: '/db/rooms', '/duel/action',
  // and only '/friends' of /friends/<name>/decks.
  const whereOf = (req) => {
    const [, first = '', second = ''] = String(req.url || '').split('?')[0].split('/');
    return `${req.method} /${first}${['db', 'duel', 'bot', 'auth', 'engine'].includes(first) && second ? `/${second}` : ''}`.slice(0, 80);
  };
  const ownProfile = (me, username) => {
    const profile = typeof username === 'string' && username ? db.getDocument('users', username) : null;
    if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
    return { ...profile, username };
  };
  const pictureOf = (username) => (db.getDocument('users', username) || {}).imageURL || null;
  // The practice bot has a picture, but no rank.
  const milestones = createMilestones(db, { starters: new Set(starterDecks.mains().map(deckPrint)), botName: practiceBotName });
  const ranks = createRanks(db, TUTORIAL, milestones);
  const rankOf = (username) => (username === practiceBotName() ? null : ranks(username));
  // Saves a copy of a deck among the player's decks, under a name they don't have yet, and
  // answers that name. hasUpdates makes the app save the new pictures on the phone.
  const saveDeckCopy = (username, wanted, deck) => {
    let name;
    db.transaction(() => {
      const profile = db.getDocument('users', username);
      const taken = new Set(Array.isArray(profile.decks) ? profile.decks : []);
      name = freeDeckName(wanted, (n) => taken.has(n) || !!db.getDocument('decks', `${username}-${n}`));
      // copyOf: what it's a copy of, so it only counts for a badge once it's changed.
      db.putDocument('decks', `${username}-${name}`, { ...deck, copyOf: deckPrint(deck.mainDeck) });
      db.putDocument('users', username, applyUpdate(profile, { decks: { __op: 'arrayUnion', values: [name] }, hasUpdates: true }));
    });
    notify('decks', `${username}-${name}`);
    notify('users', username);
    return name;
  };

  // A player came back to a duel with the bot that has no bot running (it stopped waiting, or
  // the server restarted): start one, which picks the duel back up.
  const rejoinBot = (host, room, apiUrl) => {
    const botName = practiceBotName();
    if (!botName || !room || room.opponent !== botName || !room.duel || (room.duel.result && !matchGoing(room) && !(room.rematch || []).includes(room.host))) return;
    if (running(bots.get(host)) || !(Date.now() - room.lastSeen < ROOM_FRESH_MS) || !botFree()) return;
    launchBot(host, apiUrl);
    log.log(`Brought the practice bot back to ${host}'s room`);
  };

  // A restart stops the bot mid-duel (systemd ends the whole service). On start, bring it back
  // to a duel it was in: a room that still lists it as the opponent, unfinished and recently open.
  const resumeBot = (apiUrl) => {
    try {
      const account = JSON.parse(fs.readFileSync(path.join(dataDir === ':memory:' ? uploadsDir : dataDir, 'bot-account.json'), 'utf8'));
      const rooms = db.listDocuments('rooms').map(({ id, data }) => ({ id, ...data }));
      const waiting = rooms
        .filter((r) => r.opponent === account.username && !(r.duel && r.duel.result && !matchGoing(r)) && typeof r.lastSeen === 'number' && Date.now() - r.lastSeen < BOT_RESUME_MS)
        .sort((a, b) => b.lastSeen - a.lastSeen);
      for (const room of waiting) {
        if (running(bots.get(room.id)) || botCount() >= MAX_BOTS) continue;
        launchBot(room.id, apiUrl);
        log.log(`Resumed the practice bot in ${room.id}'s room`);
      }
    } catch {
      // No bot account here, or nothing to resume.
    }
  };

  // Attempt limits (limits.js). index.js turns on DEFAULT_LIMITS; a rule left out has no limit.
  const limiter = Object.fromEntries(Object.keys(DEFAULT_LIMITS).map((name) => [name, limits[name] ? createLimiter(limits[name]) : NO_LIMIT]));
  // For what runs outside a request (a timer, a live connection's listener): an error there that
  // nobody catches ends the process, so it's written down here and the server goes on.
  const guarded = (what, fn) => (...args) => {
    try { return fn(...args); } catch (err) { log.error?.(`Something went wrong outside a request (${what}):`, err); }
  };
  const sweeper = setInterval(guarded('sweeping the limits', () => Object.values(limiter).forEach((l) => l.sweep())), 10 * 60_000);
  sweeper.unref();
  // Runs a password check, counting a wrong password against each [limiter, key].
  const countFailures = (check, counters) => {
    try {
      return check();
    } catch (err) {
      if (err instanceof AuthError && (err.code === 'auth/invalid-credential' || err.code === 'auth/invalid-code')) for (const [l, key] of counters) l.hit(key);
      throw err;
    }
  };

  // A name nobody may take: its player left (they may come back to it themselves).
  const nameRetired = (id, me = null) => {
    const left = db.getDocument(FORMER, String(id).toLowerCase());
    return !!left && !(me && left.by === uploaderOf(me));
  };
  const allowWrite = (me, collection, id, method, body, previous, next) => checkWrite({
    me, collection, id, method, body, previous, next,
    profiles: db.listDocuments('users'),
    botName: practiceBotName(),
    roomOf: (id) => (id && !id.includes('/') ? db.getDocument('rooms', id) : null),
    duelsGoing: (name) => duelsGoing(db.listDocuments('rooms'), name),
  });

  async function handle(req, res) {
    // What an error in this request is written down with (evidence.js): the room, who, their app's code.
    const about = (req.about = {});
    let url, parts;
    try {
      url = new URL(req.url, 'http://local');
      parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    } catch {
      throw new BadRequestError("That address can't be read");
    }
    const token = bearer(req.headers.authorization);
    const user = auth.userForToken(token);
    const requireUser = () => {
      if (!user) throw new HttpError(401, 'Sign in first', 'auth/unauthenticated');
      return user;
    };

    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, time: Date.now() });
    // The iPhone app's over-the-air updates (updates.js): public, like file downloads.
    if (handleUpdates(req, res, url, path.join(dataDir, 'updates'))) return;

    // ---- card search (deck builder) ----
    if (req.method === 'GET' && url.pathname === '/cards/search') {
      requireUser();
      // A page of at most 50 cards; offset asks for the next ones, and total says how many match.
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20));
      const offset = Math.min(20000, Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0)));
      const filters = {};
      for (const key of ['attribute', 'kind', 'race', 'archetype', 'minLevel', 'maxLevel', 'minAtk', 'maxAtk', 'minDef', 'maxDef', 'hideForbidden']) {
        if (url.searchParams.has(key)) filters[key] = url.searchParams.get(key);
      }
      const found = cards.searchPage({ query: url.searchParams.get('q') || '', type: url.searchParams.get('type'), limit, offset, filters, sort: url.searchParams.get('sort') || 'relevance' });
      if (found === null) throw new HttpError(503, 'No card library on this server', 'unavailable');
      return sendDocs(res, req, 200, { cards: found.cards, total: found.total, offset });
    }
    if (req.method === 'GET' && url.pathname === '/cards/filters') {
      requireUser();
      const options = cards.options(url.searchParams.get('type'));
      if (options === null) throw new HttpError(503, 'No card library on this server', 'unavailable');
      return send(res, 200, options);
    }

    // ---- Token pictures a deck can pick (tokens.js) ----
    if (req.method === 'GET' && url.pathname === '/tokens') {
      requireUser();
      const files = `${baseUrl(req)}/files/`;
      return send(res, 200, { tokens: tokens.list().map((t) => ({ ...t, image: files + encodeURIComponent(t.file), smallImage: files + encodeURIComponent(t.small) })) });
    }

    // ---- starter decks ----
    if (parts[0] === 'starter-decks') {
      const me = requireUser();
      const unavailable = () => new HttpError(503, 'No card library on this server', 'unavailable');
      if (req.method === 'GET' && parts.length === 1) {
        const list = starterDecks.list();
        if (list === null) throw unavailable();
        return sendDocs(res, req, 200, { decks: list });
      }
      if (req.method === 'GET' && parts.length === 2) {
        const deck = starterDecks.get(parts[1]);
        if (deck === undefined) throw new HttpError(404, 'No such starter deck');
        if (deck === null) throw unavailable();
        return sendDocs(res, req, 200, deck);
      }
      if (req.method === 'POST' && parts.length === 3 && parts[2] === 'copy') {
        const body = await readJson(req).catch(() => ({}));
        if (starterDecks.list() === null) throw unavailable();
        const built = starterDecks.build(parts[1], (id) => db.getDocument('cards', id));
        if (built === undefined) throw new HttpError(404, 'No such starter deck');
        const profile = db.listDocuments('users').find(({ data }) => data && data.email === me.email);
        if (!profile) throw new HttpError(409, 'Set up your profile first');
        // The name you asked for, or the deck's own; "(2)", "(3)"... if you already have one by that name.
        return send(res, 201, { deck: saveDeckCopy(profile.id, (body && body.name) || built.title, built.deck) });
      }
      throw new HttpError(404, 'Not found');
    }

    // ---- sharing decks between friends (deckSharing.js) ----
    if (parts[0] === 'decks' || (parts[0] === 'friends' && parts[2] === 'decks')) {
      const me = requireUser();
      const body = req.method === 'POST' ? await readJson(req).catch(() => ({})) : {};
      const mine = ownProfile(me, (body && (body.username || body.from)) || url.searchParams.get('username'));
      // Send a copy of one of your decks to a friend.
      if (req.method === 'POST' && url.pathname === '/decks/send') {
        const friend = typeof body.to === 'string' && body.to ? db.getDocument('users', body.to) : null;
        if (!areFriends(mine, friend)) throw new HttpError(403, 'You can only send decks to friends', 'permission-denied');
        const deck = typeof body.deck === 'string' && body.deck ? db.getDocument('decks', `${mine.username}-${body.deck}`) : null;
        if (!deck) throw new HttpError(404, "You don't have that deck");
        const pending = db.listDocuments(GIFTS).filter(({ data }) => data.to === friend.username);
        if (pending.length >= MAX_PENDING_GIFTS) throw new HttpError(409, `${playerName(friend.username)} has ${MAX_PENDING_GIFTS} decks waiting already`, 'resource-exhausted');
        const id = `${friend.username}~${mine.username}~${Date.now()}`;
        db.putDocument(GIFTS, id, { to: friend.username, from: mine.username, name: body.deck, deck: deckCopy(deck), at: Date.now() });
        if (push && push.configured()) {
          push.send(db.pushTokensFor(friend.username), deckGiftNotification(playerName(mine.username), body.deck)).then((results) => {
            for (const r of results) if (r.gone) db.deletePushToken(r.token);
          }).catch((err) => log.error('A deck push failed:', err.message));
        }
        return send(res, 201, { ok: true, id });
      }
      // Rename one of your decks. The name is part of the deck's id, so the deck moves and your list
      // changes together; it keeps its place in the list. A duel in progress has its own copy.
      if (req.method === 'POST' && url.pathname === '/decks/rename') {
        const from = body.deck, name = cleanDeckName(body.name);
        if (!name) throw new HttpError(400, 'Type a name for the deck');
        db.transaction(() => {
          const profile = db.getDocument('users', mine.username);
          const decks = Array.isArray(profile.decks) ? profile.decks : [];
          const deck = typeof from === 'string' && decks.includes(from) ? db.getDocument('decks', `${mine.username}-${from}`) : null;
          if (!deck) throw new HttpError(404, "You don't have that deck");
          if (name === from) return;
          if (decks.includes(name) || db.getDocument('decks', `${mine.username}-${name}`)) throw new HttpError(409, `You already have a deck called "${name}"`, 'already-exists');
          db.putDocument('decks', `${mine.username}-${name}`, deck);
          db.deleteDocument('decks', `${mine.username}-${from}`);
          db.putDocument('users', mine.username, { ...profile, decks: decks.map((d) => (d === from ? name : d)) });
        });
        if (name !== from) { notify('decks', `${mine.username}-${from}`); notify('decks', `${mine.username}-${name}`); notify('users', mine.username); }
        return send(res, 200, { deck: name });
      }
      // Decks friends sent you, newest first.
      if (req.method === 'GET' && url.pathname === '/decks/gifts') {
        const gifts = db.listDocuments(GIFTS).filter(({ data }) => data.to === mine.username)
          .map(({ id, data }) => ({ id, from: data.from, name: data.name, at: data.at, ...deckSize(data.deck) }))
          .sort((a, b) => b.at - a.at);
        return send(res, 200, { gifts });
      }
      if (parts[0] === 'decks' && parts[1] === 'gifts' && parts.length >= 3) {
        const id = parts[2];
        const gift = db.getDocument(GIFTS, id);
        if (!gift || gift.to !== mine.username) throw new HttpError(404, 'That deck is gone');
        if (req.method === 'POST' && parts[3] === 'accept') {
          const name = saveDeckCopy(mine.username, gift.name, gift.deck);
          db.deleteDocument(GIFTS, id);
          return send(res, 201, { deck: name });
        }
        if (req.method === 'DELETE' && parts.length === 3) {
          db.deleteDocument(GIFTS, id);
          return send(res, 200, { ok: true });
        }
      }
      // A friend's decks, and copying one of them.
      if (parts[0] === 'friends') {
        const friend = db.getDocument('users', parts[1]);
        if (!areFriends(mine, friend)) throw new HttpError(403, "You can only see your friends' decks", 'permission-denied');
        const names = Array.isArray(friend.decks) ? friend.decks : [];
        if (req.method === 'GET' && parts.length === 3) {
          const decks = names.map((name) => ({ name, deck: db.getDocument('decks', `${friend.username}-${name}`) }))
            .filter((d) => d.deck).map((d) => ({ name: d.name, ...deckSize(d.deck) }));
          return send(res, 200, { decks });
        }
        if (req.method === 'POST' && parts.length === 5 && parts[4] === 'copy') {
          const deck = names.includes(parts[3]) ? db.getDocument('decks', `${friend.username}-${parts[3]}`) : null;
          if (!deck) throw new HttpError(404, `${playerName(friend.username)} doesn't have that deck`);
          return send(res, 201, { deck: saveDeckCopy(mine.username, parts[3], deckCopy(deck)) });
        }
      }
      throw new HttpError(404, 'Not found');
    }

    // ---- a player's stats: yours, or a friend's (playerStats.js) ----
    if (req.method === 'GET' && url.pathname === '/stats') {
      const me = requireUser();
      const username = url.searchParams.get('username');
      const mine = username ? db.getDocument('users', username) : null;
      if (!mine || mine.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      const of = url.searchParams.get('of') || username;
      const records = db.listDocuments(RECORDS).map(({ data }) => data);
      const pictureOf = (name) => (db.getDocument('users', name) || {}).imageURL || null;
      const shown = (name) => {
        const stats = statsOf(records, name);
        const card = stats.favoriteCard && cards.card(stats.favoriteCard.name);
        if (card) stats.favoriteCard.card_images = (card.card_images || []).slice(0, 1);
        const { badge = null } = db.getDocument('users', name) || {};
        const tutorial = db.getDocument(TUTORIAL, name), badges = badgesOf(records, name, tutorial, db.transaction(() => milestones.record(name)));
        const xp = xpOf(records, name, tutorial, Date.now(), badges);
        return { username: name, imageURL: pictureOf(name), rank: xp.rank, xp, badge, badges, stats };
      };
      if (of !== username) {
        if (!areFriends(mine, db.getDocument('users', of))) throw new HttpError(403, "You can only see your friends' stats", 'permission-denied');
        return sendDocs(res, req, 200, { ...shown(of), versus: versus(records, username, of) });
      }
      const friends = (Array.isArray(mine.friends) ? mine.friends : []).filter((name) => name !== practiceBotName() && areFriends(mine, db.getDocument('users', name)));
      const { rivals, month } = rivalsOf(records, username, friends, Date.now());
      return sendDocs(res, req, 200, { ...shown(username), rivals: rivals.map((r) => ({ ...r, imageURL: pictureOf(r.username), rank: rankOf(r.username) })), month });
    }

    // ---- your finished duels, and one of them move by move (duelHistory.js) ----
    if (req.method === 'GET' && url.pathname === '/duel/history') {
      const me = requireUser();
      const username = url.searchParams.get('username');
      ownProfile(me, username);
      const id = url.searchParams.get('id');
      if (id) {
        const duel = duelMoves(db, id, username, (name) => cards.card(name));
        if (!duel) throw new HttpError(404, "That duel isn't in your history");
        return sendDocs(res, req, 200, duel);
      }
      const pictures = new Map();
      const pictureOf = (name) => { if (!pictures.has(name)) pictures.set(name, (db.getDocument('users', name) || {}).imageURL || null); return pictures.get(name); };
      return sendDocs(res, req, 200, { duels: historyOf(db, username).map((d) => ({ ...d, imageURL: pictureOf(d.opponent), rank: rankOf(d.opponent) })) });
    }

    // ---- the Tutorial lessons you've finished: adds the phone's, answers all of them ----
    if (req.method === 'POST' && url.pathname === '/tutorial') {
      const me = requireUser();
      // offset: the phone's minutes from UTC. reminders: the switch in Preferences, when it was just changed.
      const { username, done, offset, reminders } = await readJson(req);
      ownProfile(me, username);
      const kept = db.transaction(() => {
        const before = db.getDocument(TUTORIAL, username);
        let next = withLessons(before, done, Date.now());
        if (Number.isInteger(offset) && Math.abs(offset) <= 14 * 60 && next.offset !== offset) next = { ...next, offset };
        if (typeof reminders === 'boolean' && !next.noReminders !== reminders) next = { ...next, noReminders: !reminders };
        if (before ? next !== before : next.done.length || next.noReminders) db.putDocument(TUTORIAL, username, next);
        return next;
      });
      return send(res, 200, { done: kept.done, review: dueReview(kept, Date.now()), reminders: !kept.noReminders });
    }

    // ---- an answer to the question about an earlier lesson; answers the next one that's waiting ----
    if (req.method === 'POST' && url.pathname === '/tutorial/review') {
      const me = requireUser();
      const { username, lesson, right } = await readJson(req);
      ownProfile(me, username);
      const kept = db.transaction(() => {
        const before = db.getDocument(TUTORIAL, username);
        const next = withReview(before, String(lesson), right === true, Date.now());
        if (next !== before) db.putDocument(TUTORIAL, username, next);
        return next;
      });
      return send(res, 200, { review: dueReview(kept, Date.now()) });
    }

    // ---- your rank, for the ring around your own picture ----
    if (req.method === 'GET' && url.pathname === '/rank') {
      const { username } = ownProfile(requireUser(), url.searchParams.get('username'));
      db.transaction(() => milestones.record(username));
      return send(res, 200, { rank: rankOf(username) });
    }

    // ---- the badge shown beside your name: one you've earned, or null for none ----
    if (req.method === 'POST' && url.pathname === '/badges/show') {
      const me = requireUser();
      const { username, badge = null } = await readJson(req);
      ownProfile(me, username);
      if (badge !== null) {
        const has = badgesOf(db.listDocuments(RECORDS).map(({ data }) => data), username, db.getDocument(TUTORIAL, username), milestones.of(username)).find((b) => b.id === badge);
        if (!has || !has.earned) throw new HttpError(403, "You haven't earned that badge", 'permission-denied');
      }
      db.transaction(() => db.putDocument('users', username, { ...db.getDocument('users', username), badge }));
      notify('users', username);
      return send(res, 200, { badge });
    }

    // ---- the name you're shown by ----
    if (req.method === 'POST' && url.pathname === '/players/rename') {
      const me = requireUser();
      const { username, name } = await readJson(req);
      ownProfile(me, username);
      const wanted = typeof name === 'string' ? name.trim() : name;
      try {
        db.transaction(() => changeName(db, username, wanted, { botName: practiceBotName() }));
      } catch (err) {
        if (err instanceof NameError) throw new HttpError(err.status, err.message, err.code);
        throw err;
      }
      tellNames();
      notify('users', username);
      return send(res, 200, { name: wanted });
    }

    // ---- everyone signed up, for adding friends without searching ----
    // Only names and pictures: other players' email addresses, decks and friend lists stay private.
    if (req.method === 'GET' && url.pathname === '/players') {
      const me = requireUser();
      const profiles = db.listDocuments('users').map(({ data }) => data).filter((p) => p && typeof p.username === 'string' && p.username);
      const mine = profiles.find((p) => p.email === me.email);
      const botName = practiceBotName();
      const players = profiles
        .filter((p) => p !== mine && p.username !== botName)
        .map((p) => ({
          username: p.username,
          imageURL: p.imageURL || null,
          rank: rankOf(p.username),
          friend: !!mine && Array.isArray(mine.friends) && mine.friends.includes(p.username),
          // I've asked them / they've asked me.
          requestSent: !!mine && Array.isArray(p.friendRequests) && p.friendRequests.includes(mine.username),
          requestReceived: !!mine && Array.isArray(mine.friendRequests) && mine.friendRequests.includes(p.username),
        }))
        .sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }));
      return sendDocs(res, req, 200, { players });
    }

    // ---- friends' duels under way, to watch (see spectate.js) ----
    if (req.method === 'GET' && url.pathname === '/duel/live') {
      const me = requireUser();
      const profiles = db.listDocuments('users').map(({ data }) => data).filter((p) => p && typeof p.username === 'string');
      const username = url.searchParams.get('username');
      const mine = profiles.find((p) => p.username === username && typeof p.email === 'string' && p.email.toLowerCase() === String(me.email).toLowerCase())
        || profiles.find((p) => typeof p.email === 'string' && p.email.toLowerCase() === String(me.email).toLowerCase());
      return send(res, 200, { duels: liveDuels({ rooms: db.listDocuments('rooms'), me: mine, profiles }) });
    }

    // ---- a player's own duels (rooms.js) ----
    // Those they can come back to, the ones waiting for them first.
    if (req.method === 'GET' && url.pathname === '/duel/mine') {
      const mine = ownProfile(requireUser(), url.searchParams.get('username'));
      const duels = duelsOf(db.listDocuments('rooms'), mine.username).map((d) => ({ ...d, imageURL: pictureOf(d.opponentName), rank: rankOf(d.opponentName) }));
      return send(res, 200, { duels, most: MAX_DUELS_AT_ONCE });
    }
    // Rooms they could join.
    if (req.method === 'GET' && url.pathname === '/duel/rooms') {
      const mine = ownProfile(requireUser(), url.searchParams.get('username'));
      return send(res, 200, { rooms: openRooms(db.listDocuments('rooms'), mine.username).map((r) => ({ ...r, imageURL: pictureOf(r.username), rank: rankOf(r.username) })) });
    }
    // Opens a room, beside any duels they have going: { username, invited?, format? } -> { room }.
    if (req.method === 'POST' && url.pathname === '/duel/open') {
      const me = requireUser();
      const { username, invited, format } = await readJson(req);
      const mine = ownProfile(me, username);
      if (invited && (typeof invited !== 'string' || invited === mine.username || !db.getDocument('users', invited))) throw new HttpError(404, 'No such player');
      try {
        const id = db.transaction(() => {
          const rooms = db.listDocuments('rooms');
          checkRoomForMore(rooms, mine.username);
          const roomId = pickRoomId(rooms, mine.username, (name) => !!db.getDocument('users', name));
          const previous = db.getDocument('rooms', roomId);
          const room = applyRoomRules(previous, newRoom(mine.username, { invited: invited || '', format: format === 'match' ? 'match' : 'duel' }), ruled(roomId, mine.username));
          writes.save(roomId, previous, settle(roomId, room), { by: mine.username, route: 'open' });
          return roomId;
        });
        notify('rooms', id);
        return send(res, 201, { room: id });
      } catch (err) {
        if (err instanceof RoomError) throw new HttpError(err.status, err.message, err.code);
        throw err;
      }
    }

    // ---- practice bot: the host of an open room asks for the bot to join it ----
    if (req.method === 'POST' && url.pathname === '/bot/invite') {
      const me = requireUser();
      // Versions of the app without the choice of level get the usual one, normal.
      const { username, room: asked, level = 'normal' } = await readJson(req);
      if (!BOT_LEVELS.includes(level)) throw new HttpError(400, `level must be one of: ${BOT_LEVELS.join(', ')}`);
      const profile = typeof username === 'string' && username ? db.getDocument('users', username) : null;
      if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      // Older versions of the app don't say which room: it's the one under their name.
      const roomId = typeof asked === 'string' && asked && !asked.includes('/') ? asked : username;
      const room = db.getDocument('rooms', roomId);
      if (room && (room.host || roomId) !== username) throw new HttpError(403, "That isn't your room", 'permission-denied');
      if (!room) throw new HttpError(404, 'Open a duel room first', 'not-found');
      if (room.opponent) throw new HttpError(409, 'Your room already has an opponent', 'already-exists');
      if (running(bots.get(roomId))) return send(res, 200, { ok: true, alreadyRunning: true });
      if (!botFree()) throw new HttpError(409, `The practice bot is already in ${MAX_BOTS} duels. Try again in a few minutes.`, 'resource-exhausted');
      db.transaction(() => writes.save(roomId, room, { ...room, botLevel: level }, { who: username, route: 'bot invite' }));
      notify('rooms', roomId);
      launchBot(roomId, `http://127.0.0.1:${req.socket.localPort}`);
      log.log(`Started the practice bot (${level}) in room ${roomId}`);
      return send(res, 202, { ok: true });
    }

    // ---- rematches (rematch.js) ----
    // Asks for another duel in the same room once this one is over; the second player to ask starts it.
    if (req.method === 'POST' && url.pathname === '/duel/rematch') {
      const me = requireUser();
      const { host, username, first } = await readJson(req);
      ownProfile(me, username);
      if (typeof host !== 'string' || !host || host.includes('/')) throw new HttpError(400, 'host is required');
      try {
        const out = db.transaction(() => {
          const previous = db.getDocument('rooms', host);
          const result = applyRematch(previous, username, { first });
          writes.save(host, previous, result.room, { who: username, route: 'rematch' });
          return result;
        });
        notify('rooms', host);
        if (out.started) log.log(`${out.room.match ? `Match duel ${out.room.match.number}` : 'Rematch'} started in ${host}'s room`);
        return send(res, 200, { started: out.started, waitingFor: out.waitingFor });
      } catch (err) {
        if (err instanceof RematchError) throw new HttpError(err.status, err.message);
        throw err;
      }
    }

    // ---- offering a draw (drawOffer.js) ----
    if (req.method === 'POST' && url.pathname === '/duel/draw') {
      const me = requireUser();
      const { host, username, action } = await readJson(req);
      ownProfile(me, username);
      if (typeof host !== 'string' || !host || host.includes('/')) throw new HttpError(400, 'host is required');
      try {
        const { previous, room } = db.transaction(() => {
          const previous = db.getDocument('rooms', host);
          const room = applyDrawRequest(previous, username, action, { botName: practiceBotName() });
          if (room !== previous) {
            writes.save(host, previous, room, { by: username, route: 'draw offer' });
            recordReplay(db, host, previous, room);
            keepDuel(host, previous, room, username);
          }
          return { previous, room };
        });
        notify('rooms', host);
        pushTurn(host, previous, room);
        return send(res, 200, { ok: true });
      } catch (err) {
        if (err instanceof DrawError) throw new HttpError(err.status, err.message);
        throw err;
      }
    }

    // ---- a nudge (nudge.js) ----
    // sent: false when they have no phone that gets notifications.
    if (req.method === 'POST' && url.pathname === '/duel/nudge') {
      const me = requireUser();
      const { host, username } = await readJson(req);
      ownProfile(me, username);
      if (typeof host !== 'string' || !host || host.includes('/')) throw new HttpError(400, 'host is required');
      try {
        const turn = db.transaction(() => {
          const previous = db.getDocument('rooms', host);
          const out = applyNudge(previous, username, { botName: practiceBotName(), roomId: host });
          writes.save(host, previous, out.room, { by: username, route: 'nudge' });
          return out.turn;
        });
        notify('rooms', host);
        return send(res, 200, { sent: !!push && push.configured() && pushDuel(turn) });
      } catch (err) {
        if (err instanceof NudgeError) throw new HttpError(err.status, err.message);
        throw err;
      }
    }

    // ---- how long phones wait for answers (timing.js) ----
    if (req.method === 'POST' && url.pathname === '/timing') {
      requireUser();
      const report = readReport(await readJson(req));
      if (!report) throw new HttpError(400, 'Not a timing report');
      timings.note(report);
      return send(res, 200, { ok: true });
    }

    // ---- push notifications (push.js) ----
    // Apple's push address for this phone, for the signed-in player.
    if (req.method === 'POST' && (url.pathname === '/push/register' || url.pathname === '/push/unregister')) {
      const me = requireUser();
      const { token: pushToken, username } = await readJson(req);
      if (typeof pushToken !== 'string' || !/^[0-9a-fA-F]{32,200}$/.test(pushToken)) throw new HttpError(400, 'A push token is required');
      const profile = typeof username === 'string' && username ? db.getDocument('users', username) : null;
      if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      if (url.pathname === '/push/register') db.savePushToken(pushToken.toLowerCase(), username);
      else db.deletePushToken(pushToken.toLowerCase(), username);
      return send(res, 200, { ok: true });
    }

    // Tells a friend's phones about a duel invite. Only for a real one: the sender's open room
    // invites that friend and has no opponent yet.
    if (req.method === 'POST' && url.pathname === '/push/duel-invite') {
      const me = requireUser();
      const { from, to, room: asked } = await readJson(req);
      const profile = typeof from === 'string' && from ? db.getDocument('users', from) : null;
      if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      const room = db.getDocument('rooms', typeof asked === 'string' && asked && !asked.includes('/') ? asked : from);
      if (room && room.host && room.host !== from) throw new HttpError(403, "That isn't your room", 'permission-denied');
      if (typeof to !== 'string' || !to || !room || room.invited !== to || room.opponent || room.inviteDeclined) {
        throw new HttpError(409, "Your room isn't inviting that player", 'failed-precondition');
      }
      if (!push || !push.configured()) return send(res, 200, { ok: true, sent: 0, pushOff: true });
      const pair = `${from}\n${to}`;
      try {
        limiter.invitePushPerPair.check(pair);
      } catch (err) {
        if (err instanceof LimitError) return send(res, 200, { ok: true, sent: 0, limited: true });
        throw err;
      }
      limiter.invitePushPerPair.hit(pair);
      const tokens = db.pushTokensFor(to);
      const results = await push.send(tokens, { ...duelInviteNotification(playerName(from), Boolean(room.match)), data: duelInviteNotification(from).data });
      for (const r of results) {
        if (r.gone) db.deletePushToken(r.token);
        else if (!r.ok) log.error(`A duel-invite push failed (${r.status} ${r.reason})`);
      }
      return send(res, 200, { ok: true, sent: results.filter((r) => r.ok).length });
    }

    // ---- the other player's last turn, move by move (see replay.js) ----
    if (req.method === 'GET' && url.pathname === '/duel/replay') {
      const me = requireUser();
      const host = url.searchParams.get('host');
      const username = url.searchParams.get('username');
      const profile = username ? db.getDocument('users', username) : null;
      if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      const room = host && !host.includes('/') ? db.getDocument('rooms', host) : null;
      if (!room || ![room.host, room.opponent].includes(username)) throw new HttpError(404, 'That duel room is gone');
      return send(res, 200, { replay: replayFor(db.getDocument(REPLAYS, host), room, username) });
    }

    // ---- a player's Deck and Extra Deck during a duel (see duelDecks.js) ----
    if (req.method === 'POST' && url.pathname === '/duel/deck') {
      const me = requireUser();
      const request = await readJson(req);
      const { host, username } = request;
      const profile = typeof username === 'string' && username ? db.getDocument('users', username) : null;
      if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      if (typeof host !== 'string' || !host || host.includes('/')) throw new HttpError(400, 'host is required');
      const write = writes.read(request, username);
      Object.assign(about, { room: host, who: username, code: write.code });
      const looking = ['get', 'peek', 'side'].includes(request.op);
      let result;
      try {
        result = db.transaction(() => {
          const again = looking ? null : writes.done(me.email, write.id);
          if (again) return again.result;
          const previous = db.getDocument('rooms', host);
          if (!previous) throw new DeckError(404, 'That duel room is gone');
          // A FLIP effect that works on both Decks (shared/special-flips.js).
          if (request.op === 'special') {
            const other = previous.host === username ? previous.opponent : previous.host;
            if (previous.host !== username && previous.opponent !== username) throw new DeckError(403, "You aren't in this duel");
            const mine = db.getDocument(DECKS, deckId(host, username));
            const theirs = other ? db.getDocument(DECKS, deckId(host, other)) : null;
            if (!mine || mine.startedAt !== (previous.duel?.startedAt ?? null)) throw new DeckError(409, "Your Deck isn't dealt yet.");
            const next = structuredClone(previous);
            const out = applySpecial({ room: next, mine, theirs: theirs && theirs.startedAt === mine.startedAt ? theirs : null, username, request });
            if (out.result.top) return out.result;
            const board = previous.host === username ? 'hostBoard' : 'guestBoard';
            const otherBoard = board === 'hostBoard' ? 'guestBoard' : 'hostBoard';
            next[board] = { ...next[board], deckCount: mine.mainDeck.length, extraDeckCount: mine.extraDeck.length };
            next[otherBoard] = { ...next[otherBoard], deckCount: theirs.mainDeck.length, extraDeckCount: theirs.extraDeck.length };
            db.putDocument(DECKS, deckId(host, username), mine);
            db.putDocument(DECKS, deckId(host, other), theirs);
            const room = settle(host, applyRoomRules(previous, next, ruled(host, username, { trusted: true })));
            writes.save(host, previous, room, { by: username, ...write, told: [`${board}.hand`, `${board}.graveyard`], route: `deck ${/^[a-z]{1,16}$/i.test(request.op) ? request.op : '?'}` });
            recordReplay(db, host, previous, room);
            keepDuel(host, previous, room, username);
            const answer = { ...out.result, mainDeck: [...mine.mainDeck].sort(byName), extraDeck: mine.extraDeck, hand: room[board].hand || [], graveyard: room[board].graveyard || [] };
            writes.remember(me.email, write.id, answer);
            return answer;
          }
          const out = applyDeckRequest({
            room: structuredClone(previous),
            stored: db.getDocument(DECKS, deckId(host, username)),
            username,
            request,
            loadDeck: (name) => (typeof name === 'string' && name ? db.getDocument('decks', `${username}-${name}`) : null),
            tokenPicture: tokens.picture,
          });
          db.putDocument(DECKS, deckId(host, username), out.stored);
          const room = settle(host, applyRoomRules(previous, out.room, ruled(host, username)));
          const board = previous && previous.host === username ? 'hostBoard' : 'guestBoard';
          writes.save(host, previous, room, { by: username, ...write, told: [`${board}.hand`, `${board}.graveyard`], route: `deck ${/^[a-z]{1,16}$/i.test(request.op) ? request.op : '?'}` });
          recordReplay(db, host, previous, room);
          keepDuel(host, previous, room, username);
          if (!looking) writes.remember(me.email, write.id, out.result);
          return out.result;
        });
      } catch (err) {
        if (err instanceof DeckError) throw new HttpError(err.status, err.message, err.code);
        throw err;
      }
      notify('rooms', host);
      // Deck cards' picture links go out with the address this client used, like room updates
      // (a Deck stored with the Tailscale address showed no pictures over Funnel).
      return sendDocs(res, req, 200, result);
    }

    // ---- a player's action, carried out by the duel engine (engine/reduce.js) ----
    if (req.method === 'POST' && url.pathname === '/duel/action') {
      const me = requireUser();
      const request = await readJson(req);
      const { host, username } = request;
      const sent = request.action && typeof request.action === 'object' && !Array.isArray(request.action) ? request.action : {};
      const profile = typeof username === 'string' && username ? db.getDocument('users', username) : null;
      if (!profile || profile.email !== me.email) throw new HttpError(403, "That isn't your account", 'permission-denied');
      if (typeof host !== 'string' || !host || host.includes('/')) throw new HttpError(400, 'host is required');
      const write = writes.read(request, username);
      Object.assign(about, { room: host, who: username, code: write.code });
      let outcome;
      try {
        outcome = db.transaction(() => {
          // Before the switch: an action that went through is still done if it was turned off since.
          const again = writes.done(me.email, write.id);
          if (again) return { result: again.result };
          if (!engineOn().includes(sent.type)) throw new ActionError(409, 'The engine is off for this action', 'engine-off');
          const previous = db.getDocument('rooms', host);
          if (!previous) throw new ActionError(404, 'That duel room is gone', 'no-room');
          const kept = engineOf(db, host, previous);
          // Only what an action may say, with the server's clock.
          const action = { type: sent.type, by: username, at: Date.now(), turn: sent.turn, phase: sent.phase, ...(typeof sent.to === 'string' ? { to: sent.to } : {}), ...(sent.anyway === true ? { anyway: true } : {}) };
          const before = {};
          for (const name of [previous.host, previous.opponent]) {
            const stored = name && db.getDocument(DECKS, deckId(host, name));
            if (stored) before[name] = stored;
          }
          const { state, events, result } = reduce({ room: previous, decks: before, seed: kept.seed, n: kept.n }, action, ruled(host, username));
          for (const [name, stored] of Object.entries(state.decks)) db.putDocument(DECKS, deckId(host, name), stored);
          const board = previous.host === username ? 'hostBoard' : 'guestBoard';
          const room = writes.save(host, previous, state.room, { by: username, ...write, told: [`${board}.hand`, `${board}.graveyard`, ...TOLD], route: `action ${action.type}` });
          keepAction(db, host, kept, { n: state.n, rev: room.rev, action, events });
          writes.remember(me.email, write.id, result);
          recordReplay(db, host, previous, room);
          keepDuel(host, previous, room, username);
          return { result, previous, room };
        });
      } catch (err) {
        if (err instanceof ActionError || err instanceof DeckError) throw new HttpError(err.status, err.message, err.code);
        const ended = sent.type === 'surrender' && !expected(err) ? surrenderOnly(host, username, write, me.email, err) : null;
        if (!ended) throw err;
        outcome = { result: {}, ...ended };
      }
      if (outcome.room) {
        notify('rooms', host);
        pushTurn(host, outcome.previous, outcome.room);
        rejoinBot(host, outcome.room, `http://127.0.0.1:${req.socket.localPort}`);
      }
      return sendDocs(res, req, 200, outcome.result);
    }

    // ---- accounts ----
    if (parts[0] === 'auth') {
      const route = `${req.method} ${parts.slice(1).join('/')}`;
      switch (route) {
        case 'POST signup': {
          const address = clientAddress(req);
          limiter.signupPerAddress.check(address);
          limiter.signupPerAddress.hit(address);
          const { email, password, inviteCode } = await readJson(req);
          return send(res, 201, auth.signUp(email, password, { inviteCode, requireInvite: inviteOnly }));
        }
        case 'POST login': {
          const { email, password } = await readJson(req);
          const address = clientAddress(req);
          const account = String(email || '').trim().toLowerCase();
          limiter.loginPerAddress.check(address);
          limiter.loginPerEmail.check(account);
          const session = countFailures(() => auth.signIn(email, password), [
            [limiter.loginPerAddress, address],
            [limiter.loginPerEmail, account],
          ]);
          limiter.loginPerEmail.clear(account);
          return send(res, 200, session);
        }
        case 'POST logout':
          if (token) auth.signOut(token);
          return send(res, 200, { ok: true });
        case 'GET me':
          return send(res, 200, { user: requireUser() });
        case 'PATCH profile': {
          const { displayName, photoURL } = await readJson(req);
          const me = requireUser();
          // The name an account goes by is its profile's, or one a profile could be made under:
          // app versions from before usernames had rules set it first and make the profile after.
          if (displayName !== undefined && displayName !== null && displayName !== me.displayName) {
            const profiles = db.listDocuments('users');
            const own = profiles.find((p) => p.id === displayName);
            const isMine = !!(own && own.data && typeof own.data.email === 'string' && own.data.email.toLowerCase() === String(me.email).toLowerCase());
            if (!isMine && displayName !== practiceBotName()) {
              const problem = typeof displayName === 'string' ? nameProblem(displayName) : 'Use letters, numbers and _.';
              if (problem) throw new HttpError(400, `That username can't be used. ${problem}`, 'invalid-argument');
              if (own || nameTaken(profiles, displayName) || nameShadows(profiles, displayName) || nameRetired(displayName, me)) throw new HttpError(409, 'That username is taken.', 'already-exists');
            }
          }
          return send(res, 200, { user: auth.updateProfile(me.uid, { displayName, photoURL }) });
        }
        case 'POST password': {
          const { currentPassword, newPassword } = await readJson(req);
          const { uid } = requireUser();
          limiter.passwordPerAccount.check(uid);
          countFailures(() => auth.updatePassword(uid, token, currentPassword, newPassword), [[limiter.passwordPerAccount, uid]]);
          return send(res, 200, { ok: true });
        }
        // Emails a reset code. The answer is the same whether or not the email has an account,
        // so this can't be used to find out who plays. 503 when the server can't send email.
        case 'POST reset/request': {
          if (!mailer || !mailer.configured()) throw new AuthError('auth/reset-unavailable', "This server can't email reset codes. Ask the person who runs it to reset your password.", 503);
          const { email } = await readJson(req);
          const address = clientAddress(req);
          const account = String(email || '').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) throw new AuthError('auth/invalid-email', "That email address isn't valid.");
          limiter.resetRequestPerAddress.check(address);
          limiter.resetRequestPerEmail.check(account);
          limiter.resetRequestPerAddress.hit(address);
          limiter.resetRequestPerEmail.hit(account);
          const reset = auth.createResetCode(account);
          if (reset) {
            mailer.send({ to: reset.user.email, ...resetCodeEmail(reset.code, Math.round(RESET_CODE_MS / 60_000)) })
              .catch((err) => log.error(`Couldn't email a reset code: ${err.message}`));
          }
          return send(res, 200, { ok: true });
        }
        case 'POST reset/confirm': {
          const { email, code, newPassword } = await readJson(req);
          const address = clientAddress(req);
          limiter.resetConfirmPerAddress.check(address);
          const session = countFailures(() => auth.confirmReset(email, code, newPassword), [[limiter.resetConfirmPerAddress, address]]);
          return send(res, 200, session);
        }
        case 'POST email': {
          const { currentPassword, newEmail } = await readJson(req);
          const { uid, email: oldEmail } = requireUser();
          limiter.passwordPerAccount.check(uid);
          const updated = countFailures(() => auth.updateEmail(uid, currentPassword, newEmail), [[limiter.passwordPerAccount, uid]]);
          // The profile says whose it is by email (access.js), so it follows the account.
          for (const { id: name, data } of db.listDocuments('users')) {
            if (data && typeof data.email === 'string' && data.email.toLowerCase() === oldEmail.toLowerCase()) {
              db.putDocument('users', name, { ...data, email: updated.email });
              notify('users', name);
            }
          }
          return send(res, 200, { user: updated });
        }
        default:
          throw new HttpError(404, 'Not found');
      }
    }

    // ---- documents ----
    if (parts[0] === 'db' && (parts.length === 2 || parts.length === 3)) {
      const [, collection, id] = parts;
      checkDocumentPath(collection, id);

      if (id === undefined) {
        if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
        let filters = [];
        try {
          filters = JSON.parse(url.searchParams.get('filters') || '[]');
        } catch {
          throw new HttpError(400, 'filters must be JSON');
        }
        const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : undefined;
        const viewer = requireUser();
        // Filters on private fields would let anyone test a guess at someone's email.
        if (collection === 'users' && Array.isArray(filters) && filters.some((f) => f && PRIVATE_PROFILE_FIELDS.includes(String(f.field).split('.')[0]))) {
          throw new HttpError(400, "Players can't be looked up by email");
        }
        const viewerNames = collection === 'rooms' ? namesOf(viewer) : null;
        // A deck is its owner's to read (friends see each other's through /friends/<name>/decks).
        const profiles = collection === 'decks' ? db.listDocuments('users') : null;
        const all = profiles ? db.listDocuments(collection).filter((doc) => canReadDeck(viewer, profiles, doc.id)) : db.listDocuments(collection);
        const docs = queryDocuments(all, filters, limit).map((doc) => ({ ...doc, data: shownTo(viewer, collection, doc.data, viewerNames) }));
        return sendDocs(res, req, 200, { docs });
      }

      switch (req.method) {
        case 'GET': {
          const data = db.getDocument(collection, id);
          if (!user) {
            if (collection !== 'users') requireUser();
            // Signing up asks this: a name someone is shown by is taken too.
            // (Also one no profile could be made under: app versions from before names had rules make the account first.)
            return send(res, 200, { id, exists: data !== null || nameTaken(db.listDocuments('users'), id) || nameShadows(db.listDocuments('users'), id) || nameRetired(id) || !!nameProblem(id) });
          }
          if (collection === 'decks' && !canReadDeck(user, db.listDocuments('users'), id)) throw new AccessError('That deck belongs to another player');
          return sendDocs(res, req, 200, { id, exists: data !== null, data: shownTo(user, collection, data) });
        }
        case 'PUT':
        case 'PATCH': {
          const me = requireUser();
          const body = await readJson(req);
          const write = collection === 'rooms' ? writes.read(body, me.email) : null;
          if (collection === 'rooms') Object.assign(about, { room: id, code: write.code });
          const attempt = () => db.transaction(() => {
            const previous = db.getDocument(collection, id);
            // Sent again because the answer got lost: it's done already.
            if (write && writes.done(me.email, write.id)) return { skipped: true, data: previous };
            let updated = stripSecrets(collection, req.method === 'PUT' ? applySet(previous, body.data, { merge: !!body.merge }) : applyUpdate(previous, body.fields));
            if (collection === 'rooms') updated = checkDeckOut(previous, updated, (u) => db.getDocument(DECKS, deckId(id, u)));
            // Which player of the room wrote this (the Standby revivals ask whose effect sent a card).
            const writer = collection === 'rooms' && previous ? [previous.host, previous.opponent].find((name) => name && sameEmail((db.getDocument('users', name) || {}).email, me.email)) : undefined;
            if (collection === 'rooms') Object.assign(about, { who: writer || null });
            let next = collection === 'rooms' ? applyRoomRules(previous, updated, ruled(id, writer)) : updated;
            // Your own profile: your lists of friends only grow by what the other player did first.
            if (collection === 'users' && next && typeof next.email === 'string' && next.email.toLowerCase() === String(me.email).toLowerCase() && (!previous || String(previous.email).toLowerCase() === next.email.toLowerCase())) {
              // And its email is the account's, letter for letter, wherever the two are compared.
              next = { ...ownFriendLists(id, previous, next), email: me.email };
            }
            if (collection === 'users' && !previous && nameRetired(id, me)) throw new AccessError('That username is taken');
            // Who may change what: access.js.
            if (allowWrite(me, collection, id, req.method, body, previous, next) === 'skip') return { skipped: true, data: previous };
            // A Deck is about to go: it still counts.
            if (collection === 'users' && previous && (next.decks || []).length < (previous.decks || []).length) milestones.record(id);
            if (collection === 'rooms') next = settle(id, next);
            if (collection === 'rooms') {
              // For what is written down: someone joining, or opening the room, is not yet one of its players.
              const asked = writer || [next.host, next.opponent].find((name) => typeof name === 'string' && name && sameEmail((db.getDocument('users', name) || {}).email, me.email)) || null;
              next = writes.save(id, previous, next, { by: writer, who: asked, ...write, fields: req.method === 'PUT' ? body.data : body.fields, route: req.method === 'PUT' ? 'set' : 'update' });
              writes.remember(me.email, write.id);
              const before = beforeLeaving(previous, next);
              recordReplay(db, id, before, next);
              keepDuel(id, before, next, writer, updated.duel && updated.duel.pendingActivation);
            } else db.putDocument(collection, id, next);
            return { data: next, previous };
          });
          let outcome;
          try { outcome = attempt(); } catch (err) {
            // Surrender always works (surrenderOnly): whatever else this write carried is dropped.
            const sent = req.method === 'PUT' ? body && body.data && body.data.duel && body.data.duel.surrender : body && body.fields && body.fields['duel.surrender'];
            if (collection !== 'rooms' || typeof sent !== 'string' || expected(err)) throw err;
            // Only the player themself: the account that sent this is that player's.
            const ended = sameEmail((db.getDocument('users', sent) || {}).email, me.email) ? surrenderOnly(id, sent, write, me.email, err) : null;
            if (!ended) throw err;
            outcome = { data: ended.room, previous: ended.previous };
          }
          if (!outcome.skipped) notify(collection, id);
          if (!outcome.skipped && collection === 'rooms') pushTurn(id, outcome.previous, outcome.data);
          // Someone else's write to this player's profile: a request to be friends, or a yes to one.
          if (!outcome.skipped && collection === 'users' && outcome.previous && outcome.previous.email !== me.email) pushFriendNews(id, outcome.previous, outcome.data);
          if (!outcome.skipped && collection === 'rooms') rejoinBot(id, outcome.data, `http://127.0.0.1:${req.socket.localPort}`);
          // Not the document itself: it reaches the app as a live update, and a duel is large.
          return send(res, 200, { id, exists: outcome.data !== null });
        }
        case 'DELETE': {
          const me = requireUser();
          const previous = db.getDocument(collection, id);
          if (previous === null) return send(res, 200, { ok: true });
          allowWrite(me, collection, id, 'DELETE', null, previous, null);
          // The name can be taken again: nothing of this player's is left for whoever takes it.
          const gone = collection === 'users' ? db.transaction(() => {
            const left = forgetPlayer(db, id, { gifts: GIFTS });
            db.putDocument(FORMER, id.toLowerCase(), { by: uploaderOf(me), at: Date.now() });
            db.deleteDocument(collection, id);
            db.deleteDocument(TUTORIAL, id); milestones.forget(id);
            return left;
          }) : null;
          if (!gone) db.deleteDocument(collection, id);
          if (collection === 'rooms') { writes.forget(id); evidence.forgetCards(id); db.deleteDocument(ENGINE, id); }
          if (gone) {
            // Nothing written down about their changes is kept either.
            evidence.forgetPlayer(id, gone.rooms);
            for (const room of gone.rooms) { writes.forget(room); db.deleteDocument(ENGINE, room); notify('rooms', room); }
            for (const other of gone.users) notify('users', other);
          }
          notify(collection, id);
          return send(res, 200, { ok: true });
        }
        default:
          throw new HttpError(405, 'Method not allowed');
      }
    }

    // ---- files ----
    if (parts[0] === 'files' && parts.length === 3 && parts[2] === 'mirror' && req.method === 'POST') {
      requireUser();
      const name = parts[1];
      if (!FILE_NAME_RE.test(name)) throw new HttpError(400, 'Invalid file name');
      const { url: source } = await readJson(req);
      // The card library has it already: nothing to copy.
      if (pictures.file(name)) return send(res, 201, { url: `${baseUrl(req)}/files/${encodeURIComponent(name)}` });
      let sourceUrl;
      try {
        sourceUrl = new URL(source);
      } catch {
        throw new HttpError(400, 'url must be an absolute URL');
      }
      if (sourceUrl.protocol !== 'https:' || !MIRROR_HOSTS.has(sourceUrl.hostname)) {
        throw new HttpError(400, `Can only copy images from ${[...MIRROR_HOSTS].join(', ')}`);
      }
      const file = path.join(uploadsDir, name);
      if (!fs.existsSync(file)) {
        const upstream = await fetchImpl(sourceUrl, { redirect: 'error' });
        if (!upstream.ok) throw new HttpError(502, `Image download failed (${upstream.status})`);
        const body = Buffer.from(await upstream.arrayBuffer());
        if (body.length > MAX_FILE_BYTES) throw new HttpError(502, 'Image too large');
        // What it is comes from the file itself, as for uploads.
        const contentType = pictureType(body);
        if (!contentType) throw new HttpError(502, 'That URL is not an image');
        saveFile(file, body);
        fs.writeFileSync(`${file}.meta.json`, JSON.stringify({ contentType }));
      }
      return send(res, 201, { url: `${baseUrl(req)}/files/${encodeURIComponent(name)}` });
    }
    // Over Tailscale only: through Funnel (a local proxy) the downloads page doesn't exist.
    if (parts[0] === 'downloads' && downloads && !viaProxy(req) && parts.length <= 2 && (req.method === 'GET' || req.method === 'HEAD')) {
      const listed = () => (fs.existsSync(downloads) ? fs.readdirSync(downloads) : []).filter((n) => FILE_NAME_RE.test(n) && !n.startsWith('.')).sort();
      if (parts.length === 1) {
        // A plain page with a link to each file.
        const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        const items = listed().map((n) => `<li><a href="/downloads/${encodeURIComponent(n)}">${esc(n)}</a> (${(fs.statSync(path.join(downloads, n)).size / 1048576).toFixed(1)} MB)</li>`).join('');
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Downloads</title></head><body style="font-family:-apple-system,sans-serif;padding:20px;font-size:18px;line-height:1.6"><h1>Downloads</h1><ul>${items || '<li>Nothing here yet.</li>'}</ul></body></html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(html), 'Cache-Control': 'no-store' });
        return res.end(req.method === 'HEAD' ? undefined : html);
      }
      const name = parts[1];
      if (!listed().includes(name)) throw new HttpError(404, 'No such file');
      const file = path.join(downloads, name);
      const types = { '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
      const inline = Object.hasOwn(types, path.extname(name).toLowerCase());
      res.writeHead(200, {
        'Content-Type': types[path.extname(name).toLowerCase()] || 'application/octet-stream',
        'Content-Length': fs.statSync(file).size,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') return res.end();
      return sendFile(file, res);
    }
    if (parts[0] === 'files' && parts.length === 2) {
      const name = parts[1];
      if (!FILE_NAME_RE.test(name)) throw new HttpError(400, 'Invalid file name');
      const file = path.join(uploadsDir, name);
      const metaFile = `${file}.meta.json`;
      if (req.method === 'PUT' || req.method === 'POST') {
        const me = requireUser();
        const body = await readBody(req, MAX_FILE_BYTES);
        if (!body.length) throw new HttpError(400, 'Empty upload');
        const link = { url: `${baseUrl(req)}/files/${encodeURIComponent(name)}` };
        // A name that's in use stays whoever's it is: only the account that sent a file may send
        // it again. (Answered as done, since a card's picture is the same whoever sends it.)
        if (name.endsWith('.meta.json') || pictures.file(name)) return send(res, 201, link);
        if (fs.existsSync(file)) {
          let by = null;
          try { by = JSON.parse(fs.readFileSync(metaFile, 'utf8')).by || null; } catch { /* sent before files had an owner */ }
          if (!by || by !== uploaderOf(me)) return send(res, 201, link);
        }
        // What it is comes from the file itself, never from what the sender calls it: a picture is
        // shown as that kind of picture, and anything else is only ever downloaded.
        const contentType = pictureType(body) || 'application/octet-stream';
        saveFile(file, body);
        fs.writeFileSync(metaFile, JSON.stringify({ contentType, by: uploaderOf(me) }));
        return send(res, 201, link);
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const own = pictures.file(name);
        const file = own || path.join(uploadsDir, name);
        if (name.endsWith('.meta.json') || !fs.existsSync(file)) throw new HttpError(404, 'No such file');
        let contentType = CONTENT_TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream';
        if (!own && fs.existsSync(metaFile)) {
          // Only the kinds of picture an upload can be; anything else (also from before uploads were checked) is a download.
          let noted = null;
          try { noted = JSON.parse(fs.readFileSync(metaFile, 'utf8')).contentType; } catch { /* a damaged note */ }
          if (noted) contentType = PICTURE_TYPES.includes(noted) ? noted : 'application/octet-stream';
        }
        const { size } = fs.statSync(file);
        // Pictures never change once saved (card pictures are named after the card), so phones
        // may keep them for a year.
        res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': size, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
        if (req.method === 'HEAD') return res.end();
        return sendFile(file, res);
      }
      throw new HttpError(405, 'Method not allowed');
    }

    throw new HttpError(404, 'Not found');
  }

  const server = http.createServer(async (req, res) => {
    // The web build of the app runs on another port, so allow cross-origin calls.
    res.setHeader('Access-Control-Allow-Origin', '*');
    // How long the answer took here, for the phone's own timing (timing.js).
    const started = performance.now(), writeHead = res.writeHead;
    res.writeHead = function (...args) { if (!res.headersSent) res.setHeader('X-Took', (performance.now() - started).toFixed(1)); return writeHead.apply(this, args); };
    res.setHeader('Access-Control-Expose-Headers', 'X-Took');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
    try {
      await handle(req, res);
    } catch (err) {
      const known = expected(err);
      if (err instanceof LimitError && !res.headersSent) res.setHeader('Retry-After', String(err.retryAfter));
      // A phone that hung up in the middle of sending isn't the server going wrong.
      const hungUp = !known && err?.code === 'ECONNRESET' && req.aborted && !res.headersSent;
      if (hungUp) return res.destroy();
      if (!known) log.error(err);
      if (!known) evidence.error(err, { where: whereOf(req), ...(req.about || {}) });
      if (!res.headersSent) {
        send(res, known ? err.status : 500, { error: { code: err.code || (err.status === 404 ? 'not-found' : 'error'), message: known ? err.message : 'Internal server error' } });
      } else {
        res.destroy();
      }
    }
  });

  // ---- live updates ----
  // Node closes idle keep-alive connections after 5 s by default. A client reusing one at that
  // moment gets "connection reset", which phones on slow links and scripts hit now and then.
  // Keep them open longer than clients do (headersTimeout must stay above keepAliveTimeout).
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  // Nothing a connection sends may end the process (an error nobody catches does, and with it every
  // duel's live connection): each listener below catches its own (guarded), and a connection always
  // has an 'error' listener, since an emitter without one throws.
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: LIVE_COMPRESSION, maxPayload: MAX_LIVE_MESSAGE });
  wss.on('error', (err) => log.error?.('The live connections went wrong:', err));
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {}); // a phone that went away in the middle
    const refuse = (line) => { socket.write(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    let wsUser = null;
    try {
      // An address that can't be read (new URL throws on one) is a bad request, before anyone is signed in.
      const url = new URL(req.url, 'http://local');
      wsUser = url.pathname === '/realtime' ? auth.userForToken(url.searchParams.get('token')) : null;
    } catch {
      return refuse('400 Bad Request');
    }
    if (!wsUser) return refuse('401 Unauthorized');
    try {
      if (!acceptsLiveCompression(req)) delete req.headers['sec-websocket-extensions'];
      const origin = requestOrigin(req);
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.origin = origin;
        ws.user = wsUser;
        wss.emit('connection', ws);
      });
    } catch (err) {
      log.error?.("Couldn't open a live connection:", err);
      socket.destroy();
    }
  });
  wss.on('connection', guarded('a connection opening', (ws) => {
    // A frame that breaks the rules, or a message over the limit: ws closes that connection itself.
    ws.on('error', () => {});
    const watching = new Set();
    const forget = (key) => {
      const sockets = watchers.get(key);
      if (sockets && sockets.delete(ws) && !sockets.size) watchers.delete(key);
      watching.delete(key);
    };
    ws.on('close', guarded('a connection closing', () => {
      connected.delete(ws);
      for (const key of [...watching]) forget(key);
    }));
    connected.add(ws);
    // If the rest can't be set up, a connection left open would never answer: close it, and the app tries again.
    try {
      if (Object.keys(playerNames()).length) ws.send(namesMessage());
    } catch (err) {
      log.error?.("Couldn't set up a live connection:", err);
      return ws.terminate();
    }
    // The phone answered: whoever holds it still has these duels open.
    const heard = () => {
      ws.heardAt = Date.now();
      for (const key of watching) {
        if (!key.startsWith('rooms/')) continue;
        const id = key.slice(6);
        const player = playerOf(ws, db.getDocument('rooms', id));
        if (player) presence.saw(id, player);
      }
    };
    ws.heardAt = Date.now();
    ws.on('pong', guarded('a connection answering', heard));
    ws.on('message', guarded('a message', (raw, isBinary) => {
      ws.heardAt = Date.now();
      if (isBinary) return;
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      // The app sends { type, path } and nothing else: null, a number or a list is not a message.
      if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.path !== 'string') return;
      const [collection, id, more] = msg.path.split('/');
      try {
        // A live connection follows one document: "rooms/ann", never a whole collection.
        if (id === undefined || more !== undefined) throw new HttpError(400, 'Invalid document id');
        checkDocumentPath(collection, id);
        if (collection === 'decks' && !canReadDeck(ws.user, db.listDocuments('users'), id)) throw new AccessError('That deck belongs to another player');
      } catch (err) {
        return ws.send(JSON.stringify({ type: 'error', path: msg.path, message: err.message }));
      }
      const key = `${collection}/${id}`;
      if (msg.type === 'subscribe') {
        if (!watching.has(key) && watching.size >= MAX_LIVE_WATCHED) return ws.send(JSON.stringify({ type: 'error', path: msg.path, message: 'Following too many things at once' }));
        if (!watchers.has(key)) watchers.set(key, new Set());
        watchers.get(key).add(ws);
        watching.add(key);
        if (collection === 'rooms') ws.names = namesOf(ws.user);
        const doc = db.getDocument(collection, id);
        const data = shownTo(ws.user, collection, doc, ws.names);
        sendLive(ws, withOwnLinks({ type: 'snapshot', path: key, exists: data !== null, data }, ws.origin));
        if (collection === 'rooms' && doc) openedDuel(ws, id, doc);
      } else if (msg.type === 'unsubscribe') {
        heard();
        forget(key);
      }
    }));
  }));

  // Reminds players of a waiting Tutorial question, each in their own evening.
  const remindReviews = (now = Date.now()) => {
    if (!push || (push.configured && !push.configured())) return;
    for (const { id, data } of db.listDocuments(TUTORIAL)) {
      if (!reminderFor(data, now)) continue;
      const tokens = db.pushTokensFor(id);
      if (!tokens.length) continue;
      db.putDocument(TUTORIAL, id, { ...data, reminded: now, unanswered: (data.unanswered || 0) + 1 });
      push.send(tokens, reviewNotification()).then((results) => {
        for (const r of results) if (r.gone) db.deletePushToken(r.token);
      }).catch((err) => log.error("Couldn't send the Tutorial reminder:", err.message));
    }
  };
  const reminder = setInterval(guarded('Tutorial reminders', () => remindReviews()), 15 * 60_000);
  reminder.unref();

  const pinger = setInterval(guarded('checking connections', () => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }), PING_MS);
  pinger.unref();

  return {
    server,
    db, // for tests and the scripts that run beside the server
    evidence,
    remindReviews, // for tests
    async listen(port, host) {
      const address = await new Promise((resolve) => server.listen(port, host, () => resolve(server.address())));
      resumeBot(`http://127.0.0.1:${address.port}`);
      return address;
    },
    async close() {
      clearInterval(sweeper);
      clearInterval(pinger);
      clearInterval(reminder);
      if (push && push.close) push.close();
      for (const child of bots.values()) if (running(child)) child.kill();
      for (const client of wss.clients) client.terminate();
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}
