// Client for the local yugioh server (../server). It offers the small slice of the
// Firebase API this app was written against, so the game code didn't need rewriting:
//
//   auth       signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
//              onAuthStateChanged, currentUser.updateProfile, changePassword, changeEmail,
//              requestPasswordReset, confirmPasswordReset
//   firestore  collection(name).doc(id).get/set/update/delete/onSnapshot,
//              collection(name).where(field, op, value).limit(n).get()
//   FieldValue arrayUnion, arrayRemove, delete
//   storage    ref().child(name).put(blob) -> snapshot.ref.getDownloadURL()
//
// Server address: EXPO_PUBLIC_API_URL if set. Otherwise, in development the app assumes
// the server runs on the same computer as the Expo dev server, on port 4000.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as Updates from 'expo-updates';
import { createTiming } from './timing';
import { setPlayerNames } from '../src/utils/playerNames';

const SERVER_PORT = 4000;
const SESSION_KEY = 'yugioh-session';

function defaultApiUrl() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:${SERVER_PORT}`;
  }
  // e.g. "192.168.1.20:8081": the computer running Expo, as the phone sees it.
  const hostUri = Constants.expoConfig?.hostUri || Constants.expoGoConfig?.debuggerHost;
  const host = hostUri ? hostUri.split(':')[0] : 'localhost';
  return `http://${host}:${SERVER_PORT}`;
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || defaultApiUrl()).replace(/\/+$/, '');

// ---------------------------------------------------------------- requests

export class BackendError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

let session = { token: null, user: null };
// How long answers take (timing.js): only numbers, no names.
const timing = createTiming({ send: (body) => request('POST', '/timing', { body }), ping: () => request('GET', '/health') });

async function request(method, path, { body, raw, contentType } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (contentType) headers['Content-Type'] = contentType;
  let response;
  const asked = Date.now();
  try {
    response = await fetch(API_URL + path, {
      method,
      headers,
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new BackendError(`Can't reach the yugioh server at ${API_URL}. Is it running?`, 'unavailable', 0);
  }
  const payload = await response.json().catch(() => ({}));
  if (response.ok && session.token && raw === undefined) timing.note(method, path, Date.now() - asked, parseFloat(response.headers.get('X-Took')));
  if (!response.ok) {
    const error = payload.error || {};
    throw new BackendError(error.message || `Request failed (${response.status})`, error.code || 'error', response.status);
  }
  return payload;
}

// ---- safe writes to a duel room (the server's writes.js) ----
// Each change goes with an id of its own and the room's number this app last saw. When the answer
// doesn't arrive it's sent again with the same id, which the server carries out only once.
const APP_WRITES = 2;
// Which code this phone runs, sent with every change so the server can say which version wrote it
// (server/src/evidence.js): "b56 built-in" for the code an install came with, "b56 2027-01-02T07:56Z"
// for an over-the-air update (when it was published), "b56 web" in a browser, "b56 dev" otherwise.
// b: the build number in app.json when this code was built or published, which after an update is
// not always the build installed on the phone; b0 when it isn't known. Only letters, digits,
// spaces and . : + - or the server drops it.
export function codeStamp() {
  try {
    const build = `b${String(Constants.expoConfig?.ios?.buildNumber || '0').replace(/[^\w.]/g, '').slice(0, 6) || '0'}`;
    if (Platform.OS === 'web') return `${build} web`;
    if (!Updates.isEnabled) return `${build} dev`;
    if (Updates.isEmbeddedLaunch || !Updates.createdAt) return `${build} built-in`;
    return `${build} ${new Date(Updates.createdAt).toISOString().slice(0, 16)}Z`;
  } catch { return 'unknown'; }
}
const CODE = codeStamp();
const RETRY_AFTER = [400, 1200, 3000];
const roomSeen = new Map(); // room -> its last number here
const noteSeen = (room, data) => { if (data && Number.isInteger(data.rev)) roomSeen.set(room, data.rev); };
async function changeRoom(method, path, room, body) {
  const _write = { id: randomUUID(), seen: roomSeen.has(room) ? roomSeen.get(room) : null, app: APP_WRITES, code: CODE };
  for (let i = 0; ; i++) {
    try {
      return await request(method, path, { body: { ...body, _write } });
    } catch (err) {
      const lost = err.status === 0 || err.status === 502 || err.status === 504;
      if (!lost || i >= RETRY_AFTER.length) throw err;
      await new Promise((r) => setTimeout(r, RETRY_AFTER[i]));
    }
  }
}

const docPath = (collection, id) => `/db/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;

// ---------------------------------------------------------------- field values

export const FieldValue = {
  arrayUnion: (...values) => ({ __op: 'arrayUnion', values }),
  arrayRemove: (...values) => ({ __op: 'arrayRemove', values }),
  delete: () => ({ __op: 'delete' }),
  serverTimestamp: () => ({ __op: 'serverTimestamp' }),
};

// ---------------------------------------------------------------- live updates

const subscriptions = new Map(); // "rooms/alice" -> Set of callbacks
let socket = null;
let reconnectTimer = null;
let reconnectDelay = 500;

function sendSubscription(type, key) {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify({ type, path: key }));
}

function connectSocket() {
  if (socket || !session.token || !subscriptions.size) return;
  const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/realtime?token=${encodeURIComponent(session.token)}`);
  socket = ws;
  ws.onopen = () => {
    reconnectDelay = 500;
    for (const key of subscriptions.keys()) sendSubscription('subscribe', key);
  };
  ws.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.type === 'names') return setPlayerNames(msg.names);
    if (msg.type !== 'snapshot') return;
    if (msg.path.startsWith('rooms/')) noteSeen(msg.path.slice(6), msg.data);
    const snapshot = new DocumentSnapshot(msg.path.split('/')[1], msg.exists, msg.data);
    for (const callback of subscriptions.get(msg.path) || []) callback(snapshot);
  };
  ws.onclose = () => {
    if (socket === ws) socket = null;
    // Keep retrying while someone is still listening (e.g. the server restarted).
    if (subscriptions.size && session.token && !reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectSocket();
      }, reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, 10000);
    }
  };
  ws.onerror = () => {};
}

function closeSocket() {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (socket) {
    const ws = socket;
    socket = null;
    ws.close();
  }
}

function subscribe(key, callback) {
  if (!subscriptions.has(key)) {
    subscriptions.set(key, new Set());
    sendSubscription('subscribe', key);
  }
  subscriptions.get(key).add(callback);
  connectSocket();
  return () => {
    const callbacks = subscriptions.get(key);
    if (!callbacks) return;
    callbacks.delete(callback);
    if (!callbacks.size) {
      subscriptions.delete(key);
      sendSubscription('unsubscribe', key);
      if (!subscriptions.size) closeSocket();
    }
  };
}

// ---------------------------------------------------------------- documents

class DocumentSnapshot {
  constructor(id, exists, data) {
    this.id = id;
    this.exists = exists;
    this._data = data;
  }
  data() {
    return this.exists ? this._data : undefined;
  }
}

class DocumentReference {
  constructor(collection, id) {
    this.collection = collection;
    this.id = String(id);
    this.path = `${collection}/${this.id}`;
  }
  async get() {
    const { exists, data } = await request('GET', docPath(this.collection, this.id));
    if (this.collection === 'rooms') noteSeen(this.id, data);
    return new DocumentSnapshot(this.id, exists, data);
  }
  async set(data, options = {}) {
    const body = { data, merge: !!options.merge };
    if (this.collection === 'rooms') await changeRoom('PUT', docPath(this.collection, this.id), this.id, body);
    else await request('PUT', docPath(this.collection, this.id), { body });
  }
  async update(fields) {
    if (this.collection === 'rooms') await changeRoom('PATCH', docPath(this.collection, this.id), this.id, { fields });
    else await request('PATCH', docPath(this.collection, this.id), { body: { fields } });
  }
  async delete() {
    await request('DELETE', docPath(this.collection, this.id));
  }
  // Calls onNext with the current document and again after every change. Returns unsubscribe.
  onSnapshot(onNext) {
    return subscribe(this.path, onNext);
  }
}

class QuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }
  forEach(callback) {
    this.docs.forEach(callback);
  }
}

class Query {
  constructor(collection, filters = [], limit) {
    this.collection = collection;
    this.filters = filters;
    this._limit = limit;
  }
  where(field, op, value) {
    return new Query(this.collection, [...this.filters, { field, op, value }], this._limit);
  }
  limit(n) {
    return new Query(this.collection, this.filters, n);
  }
  async get() {
    const params = new URLSearchParams({ filters: JSON.stringify(this.filters) });
    if (this._limit !== undefined) params.set('limit', String(this._limit));
    const { docs } = await request('GET', `/db/${encodeURIComponent(this.collection)}?${params}`);
    return new QuerySnapshot(docs.map(d => new DocumentSnapshot(d.id, true, d.data)));
  }
}

class CollectionReference extends Query {
  doc(id) {
    return new DocumentReference(this.collection, id ?? randomUUID());
  }
}

// The server's clock in milliseconds, for comparing against server timestamps.
// Ask the server to send the practice bot into this player's open duel room.
// Searches the server's card library (GET /cards/search): { cards, total }, the cards from
// offset on and how many match in all. Throws with status 503 when the server has no card library.
export async function searchCardLibrary(query, type, limit = 20, filters = {}, sort = 'relevance', offset = 0) {
  const params = new URLSearchParams({ q: query || '', limit: String(limit) });
  if (offset) params.set('offset', String(offset));
  if (type) params.set('type', type);
  if (sort && sort !== 'relevance') params.set('sort', sort);
  for (const [key, value] of Object.entries(filters || {})) {
    if (value === null || value === undefined || value === '' || value === false) continue;
    params.set(key, value === true ? '1' : String(value));
  }
  const { cards, total } = await request('GET', `/cards/search?${params.toString()}`);
  return { cards, total: typeof total === 'number' ? total : cards.length };
}

// The values the card search's filters can take in a deck builder section (GET /cards/filters).
export async function cardSearchFilters(type) {
  const params = new URLSearchParams();
  if (type) params.set('type', type);
  return request('GET', `/cards/filters?${params.toString()}`);
}

// The Token pictures a deck can pick (the server's tokens.js): [{ key, name, from, set, image, smallImage }].
export async function listTokens() {
  const { tokens } = await request('GET', '/tokens');
  return tokens;
}
// The link to one of the server's saved files, such as a board's Token picture (board.token.file).
export const serverFileUrl = (file) => `${API_URL}/files/${encodeURIComponent(file)}`;

// Starter and Structure Decks to copy (see the server's starterDecks.js).
export async function listStarterDecks() {
  const { decks } = await request('GET', '/starter-decks');
  return decks;
}
export async function getStarterDeck(id) {
  return request('GET', `/starter-decks/${encodeURIComponent(id)}`);
}
// Copies one into your decks; answers the new deck's name.
export async function copyStarterDeck(id, name) {
  const { deck } = await request('POST', `/starter-decks/${encodeURIComponent(id)}/copy`, { body: name ? { name } : {} });
  return deck;
}

// Everyone signed up (see the server's GET /players).
export async function listPlayers() {
  const { players } = await request('GET', '/players');
  return players;
}

// level: 'easy', 'normal' or 'hard'.
export async function inviteBot(username, room, level) {
  return request('POST', '/bot/invite', { body: { username, room, level } });
}

// A request about this player's Deck or Extra Deck in a duel, which the server keeps (see
// server/src/duelDecks.js): { host, username, op: start | get | draw | mill | shuffle | take | put, ... }.
// The answer holds the player's own cards: mainDeck (sorted by name) and extraDeck.
export async function duelDeck(body) {
  return changeRoom('POST', '/duel/deck', body.host, body);
}

// One of this player's moves, worked out by the server (server/src/engine/reduce.js), for the
// actions room.engine lists. Refused with code 'engine-off' when it has been turned off since.
export async function duelAction({ host, username, action }) {
  return changeRoom('POST', '/duel/action', host, { host, username, action });
}

// Push notifications (see the server's /push endpoints): where to reach this phone, and a
// nudge to a friend's phones once a duel invite is in place.
// Asks for another duel in a finished duel's room, or a Match's next duel (the server's rematch.js):
// { started, waitingFor }. first: who goes first in it, if this player chooses (a Match's last loser).
export async function requestRematch({ host, username, first }) {
  return request('POST', '/duel/rematch', { body: { host, username, ...(first ? { first } : {}) } });
}
// Offers a draw, takes the offer back, or answers the other player's (the server's drawOffer.js).
// action: 'offer' | 'withdraw' | 'accept' | 'decline'
export async function requestDraw({ host, username, action }) {
  return request('POST', '/duel/draw', { body: { host, username, action } });
}
// "Your duel is waiting for you", as a notification to the other player (the server's nudge.js).
// { sent }: false when they have no phone that gets notifications.
export async function nudgeOpponent({ host, username }) {
  return request('POST', '/duel/nudge', { body: { host, username } });
}
export async function registerPushToken(token, username) {
  return request('POST', '/push/register', { body: { token, username } });
}

export async function unregisterPushToken(token, username) {
  return request('POST', '/push/unregister', { body: { token, username } });
}

export async function pushDuelInvite(from, to, room) {
  return request('POST', '/push/duel-invite', { body: { from, to, room } });
}

// A player's duel rooms (the server's rooms.js). They can have several duels going at once, so a
// room is known by its id, which isn't always its host's name.
// Opens one; answers its id. invited: only that friend can join. format: "duel" or "match".
export async function openDuelRoom({ username, invited, format }) {
  return (await request('POST', '/duel/open', { body: { username, invited, format } })).room;
}
// Their unfinished duels, those waiting for them first: { duels: [{ room, hosting, opponentName,
// imageURL, turn, yourMove, lastMoveAt, match }], most }.
export async function myDuels(username) {
  return request('GET', `/duel/mine?username=${encodeURIComponent(username)}`);
}
// Rooms they could join: [{ room, username, imageURL, invitedYou, match }].
export async function joinableRooms(username) {
  return (await request('GET', `/duel/rooms?username=${encodeURIComponent(username)}`)).rooms;
}

export async function serverNow() {
  const { time } = await request('GET', '/health');
  return time;
}

export const firestore = {
  collection: (name) => new CollectionReference(name),
};

// ---------------------------------------------------------------- accounts

const authListeners = new Set();
let authReady = false;

function makeCurrentUser(user) {
  if (!user) return null;
  return {
    ...user,
    async updateProfile(profile) {
      const { user: updated } = await request('PATCH', '/auth/profile', { body: profile });
      await setSession(session.token, updated, { notify: false });
    },
  };
}

async function setSession(token, user, { notify = true } = {}) {
  const changedUser = (session.user && session.user.uid) !== (user && user.uid);
  session = { token, user };
  auth.currentUser = makeCurrentUser(user);
  if (token) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ token, user }));
  else await AsyncStorage.removeItem(SESSION_KEY);
  if (!token) closeSocket();
  if (notify && changedUser) for (const listener of authListeners) listener(auth.currentUser);
}

// Restore the saved session when the app starts.
const restored = (async () => {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(SESSION_KEY)) || 'null');
    if (saved && saved.token) {
      session = saved;
      try {
        const { user } = await request('GET', '/auth/me');
        session.user = user;
        await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } catch (err) {
        // Signed out elsewhere (or the password changed): drop the session.
        // If the server just isn't reachable, keep it and let later requests report that.
        if (err.status === 401) {
          session = { token: null, user: null };
          await AsyncStorage.removeItem(SESSION_KEY);
        }
      }
    }
  } catch {
    session = { token: null, user: null };
  }
  auth.currentUser = makeCurrentUser(session.user);
  authReady = true;
  for (const listener of authListeners) listener(auth.currentUser);
})();

export const auth = {
  currentUser: null,

  onAuthStateChanged(listener) {
    authListeners.add(listener);
    if (authReady) listener(auth.currentUser);
    return () => authListeners.delete(listener);
  },

  // inviteCode: needed when the server is invite-only (it's ignored otherwise).
  async createUserWithEmailAndPassword(email, password, inviteCode) {
    await restored;
    const { token, user } = await request('POST', '/auth/signup', { body: { email, password, inviteCode } });
    await setSession(token, user);
    return { user: auth.currentUser };
  },

  async signInWithEmailAndPassword(email, password) {
    await restored;
    const { token, user } = await request('POST', '/auth/login', { body: { email, password } });
    await setSession(token, user);
    return { user: auth.currentUser };
  },

  // A new account has its player profile now: tell the app, which goes on to the home screen.
  // (Signing up itself can't do that, since the profile doesn't exist yet at that point.)
  profileReady() {
    for (const listener of authListeners) listener(auth.currentUser);
  },

  async signOut() {
    await restored;
    if (session.token) await request('POST', '/auth/logout').catch(() => {});
    await setSession(null, null);
  },

  // Forgotten password: the server emails a 6-digit code (it answers the same for any
  // address), then the code and a new password sign this device in.
  async requestPasswordReset(email) {
    await request('POST', '/auth/reset/request', { body: { email } });
  },

  async confirmPasswordReset(email, code, newPassword) {
    await restored;
    const { token, user } = await request('POST', '/auth/reset/confirm', { body: { email, code, newPassword } });
    await setSession(token, user);
    return { user: auth.currentUser };
  },

  // Both need the current password, like Firebase's reauthenticate-then-update flow.
  async changePassword(currentPassword, newPassword) {
    await request('POST', '/auth/password', { body: { currentPassword, newPassword } });
  },

  async changeEmail(currentPassword, newEmail) {
    const { user } = await request('POST', '/auth/email', { body: { currentPassword, newEmail } });
    await setSession(session.token, user, { notify: false });
  },
};

// ---------------------------------------------------------------- files

export const storage = {
  // Has the server copy a card image from YGOPRODeck and returns its local URL.
  async mirror(url, name) {
    const fileName = String(name).replace(/[^A-Za-z0-9._-]/g, '_');
    const { url: localUrl } = await request('POST', `/files/${encodeURIComponent(fileName)}/mirror`, { body: { url } });
    return localUrl;
  },
  ref() {
    return {
      child(name) {
        const fileName = String(name).replace(/[^A-Za-z0-9._-]/g, '_');
        return {
          async put(blob) {
            const { url } = await request('PUT', `/files/${encodeURIComponent(fileName)}`, {
              raw: blob,
              contentType: (blob && blob.type) || 'application/octet-stream',
            });
            return { ref: { getDownloadURL: async () => url } };
          },
        };
      },
    };
  },
};

// The other player's latest turn in this duel, move by move (server/src/replay.js):
// { replay: { turn, player, frames: [{ lines, phase, boards: { hostBoard, guestBoard } }] } | null }.
// Friends' duels under way, to watch (see the server's GET /duel/live): [{ room, host, opponent, turn, turnPlayer }].
// Changes the name you're shown by. Your username stays your ID (server/shared/player-names.js).
export async function changeShownName(username, name) {
  const { name: now } = await request('POST', '/players/rename', { body: { username, name } });
  return now;
}

// A player's stats, yours or a friend's (server playerStats.js): { username, imageURL, stats, ... }
// with rivals and month for your own, versus for a friend's.
export async function playerStats(username, of = username) {
  return request('GET', `/stats?username=${encodeURIComponent(username)}&of=${encodeURIComponent(of)}`);
}

// Your finished duels, the newest first (server duelHistory.js), and one of them move by move:
// { ...the duel, mine: "hostBoard" or "guestBoard", cards, frames }, packed (server/shared/duel-moves.js).
export async function duelHistory(username) {
  return request('GET', `/duel/history?username=${encodeURIComponent(username)}`);
}
export async function duelMoves(username, id) {
  return request('GET', `/duel/history?username=${encodeURIComponent(username)}&id=${encodeURIComponent(id)}`);
}

// Adds the Tutorial lessons finished on this phone to your account: { done: every one you've finished,
// review: { lesson, n, more } for a question that's waiting, or null, reminders: whether you get reminders of them }.
// reminders: true or false to change that.
export async function tutorialProgress(username, done, reminders) {
  return request('POST', '/tutorial', { body: { username, done, offset: -new Date().getTimezoneOffset(), reminders } });
}
// Your answer to that question: { review } is the next one, or null.
export async function answerReview(username, lesson, right) {
  return request('POST', '/tutorial/review', { body: { username, lesson, right } });
}

// Your rank (server/shared/ranks.js), or null before the first one.
export async function myRank(username) {
  const { rank } = await request('GET', `/rank?username=${encodeURIComponent(username)}`);
  return rank;
}

// The badge beside your name in duels (one you've earned), or null for none.
export async function showBadge(username, badge) {
  return request('POST', '/badges/show', { body: { username, badge } });
}

export async function liveDuels(username) {
  const { duels } = await request('GET', `/duel/live?username=${encodeURIComponent(username)}`);
  return duels;
}

export async function duelReplay(host, username) {
  return request('GET', `/duel/replay?host=${encodeURIComponent(host)}&username=${encodeURIComponent(username)}`);
}

// Sharing decks between friends (the server's deckSharing.js).
export async function sendDeck(from, deck, to) {
  return request('POST', '/decks/send', { body: { from, deck, to } });
}
// Gives one of your decks another name; answers the name it has now.
export async function renameDeck(username, deck, name) {
  const saved = await request('POST', '/decks/rename', { body: { username, deck, name } });
  return saved.deck;
}
export async function deckGifts(username) {
  const { gifts } = await request('GET', `/decks/gifts?username=${encodeURIComponent(username)}`);
  return gifts;
}
export async function acceptDeckGift(username, id) {
  const { deck } = await request('POST', `/decks/gifts/${encodeURIComponent(id)}/accept`, { body: { username } });
  return deck;
}
export async function declineDeckGift(username, id) {
  return request('DELETE', `/decks/gifts/${encodeURIComponent(id)}?username=${encodeURIComponent(username)}`);
}
export async function friendDecks(username, friend) {
  const { decks } = await request('GET', `/friends/${encodeURIComponent(friend)}/decks?username=${encodeURIComponent(username)}`);
  return decks;
}
export async function copyFriendDeck(username, friend, deck) {
  const { deck: name } = await request('POST', `/friends/${encodeURIComponent(friend)}/decks/${encodeURIComponent(deck)}/copy`, { body: { username } });
  return name;
}
