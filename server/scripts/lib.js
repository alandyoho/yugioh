// Shared helpers for the scripts in this folder: talking to the game server's HTTP API
// and the bot's account file. Node 24 (global fetch and WebSocket), no extra packages.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/db.js';
import { createInvites } from '../src/invites.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(here, '..', 'data');
// The folder the server was told to use (src/index.js), if it was: the server looks there for the
// practice bot's name, and lets only that name be one that breaks the rules for usernames.
const SERVER_DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DATA_DIR;
export const BOT_ACCOUNT_FILE = path.join(SERVER_DATA_DIR, 'bot-account.json');

// Call the server by the address phones use. The server builds picture links from the
// address it was called on, so "localhost" here would save links a phone can't open.
export const API = (process.env.API_URL || 'http://100.94.219.48:4000').replace(/\/$/, '');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function op(name, values) {
  return values === undefined ? { __op: name } : { __op: name, values };
}

export class Api {
  constructor(token) {
    this.token = token;
  }

  // The room's number this last saw, and an id for each change (the server's writes.js).
  seen = null;
  noteSeen(room) { if (room && Number.isInteger(room.rev)) this.seen = room.rev; }

  async request(method, url, body) {
    if (body && ((/^P/.test(method) && url.startsWith('/db/rooms/')) || url === '/duel/deck')) body = { ...body, _write: { id: crypto.randomUUID(), seen: this.seen, app: 2, code: 'bot' } };
    const res = await fetch(API + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) {
      // The server's errors are { error: { code, message } }: the code tells a caller why.
      const told = json && json.error;
      const err = new Error(`${method} ${url}: ${res.status} ${told && typeof told === 'object' ? told.message : told || text}`);
      err.status = res.status;
      if (told && typeof told === 'object' && told.code) err.code = told.code;
      throw err;
    }
    return json;
  }

  get = (collection, id) => this.request('GET', `/db/${collection}/${encodeURIComponent(id)}`);
  set = (collection, id, data, merge = false) =>
    this.request('PUT', `/db/${collection}/${encodeURIComponent(id)}`, { data, merge });
  update = (collection, id, fields) =>
    this.request('PATCH', `/db/${collection}/${encodeURIComponent(id)}`, { fields });
  mirror = (name, url) => this.request('POST', `/files/${encodeURIComponent(name)}/mirror`, { url });
}

// Reads a document: null when it doesn't exist.
export async function getDoc(api, collection, id) {
  const r = await api.get(collection, id);
  if (collection === 'rooms' && r && r.exists) api.noteSeen(r.data);
  return r && r.exists ? r.data : null;
}

// Signs the bot in, creating its account and profile the first time. The password is kept in
// server/data (which git ignores), never printed.
export async function botLogin(username = 'kaiba-bot') {
  let account;
  if (fs.existsSync(BOT_ACCOUNT_FILE)) {
    account = JSON.parse(fs.readFileSync(BOT_ACCOUNT_FILE, 'utf8'));
  } else {
    account = { username, email: `${username}@bot.local`, password: crypto.randomBytes(18).toString('base64url') };
  }
  const anon = new Api();
  let session;
  try {
    session = await anon.request('POST', '/auth/login', { email: account.email, password: account.password });
  } catch {
    // The bot runs next to the server, so it can make its own invite code for the first signup.
    const db = openDatabase(path.join(SERVER_DATA_DIR, 'yugioh.sqlite'));
    let inviteCode;
    try {
      inviteCode = createInvites(db).create('practice bot');
    } finally {
      db.raw.close();
    }
    session = await anon.request('POST', '/auth/signup', { email: account.email, password: account.password, inviteCode });
    fs.mkdirSync(SERVER_DATA_DIR, { recursive: true });
    fs.writeFileSync(BOT_ACCOUNT_FILE, JSON.stringify(account, null, 2) + '\n', { mode: 0o600 });
  }
  const api = new Api(session.token);
  await api.request('PATCH', '/auth/profile', { displayName: account.username });
  if (!(await getDoc(api, 'users', account.username))) {
    await api.set('users', account.username, {
      hasUpdates: true, hostedBy: '', hosting: false, decks: [], friends: [], friendRequests: [],
      email: account.email, username: account.username, imageURL: null,
    });
  }
  return { api, username: account.username, token: session.token };
}

// Same rule as src/utils/extraDeck.js in the app.
const EXTRA_DECK_FRAMES = ['fusion', 'synchro', 'xyz', 'link'];
export function isExtraDeckCard(card) {
  if (!card) return false;
  const frame = (card.frameType || '').split('_')[0];
  if (frame) return EXTRA_DECK_FRAMES.includes(frame);
  return /\b(Fusion|Synchro|XYZ|Link) /.test(card.type || '');
}
