// SQLite storage (Node's built-in node:sqlite). Three tables:
//   documents - every app document, keyed by collection + id, data stored as JSON
//   accounts  - login accounts with scrypt password hashes
//   sessions  - bearer tokens handed out at login
//   invites   - single-use codes that let someone create an account (see invites.js)
//   push_tokens - each phone's push address and the player signed in on it (see push.js)
//   room_actions - changes to duel rooms already carried out, for ten minutes (see writes.js)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS documents (
      collection TEXT NOT NULL,
      id         TEXT NOT NULL,
      data       TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (collection, id)
    );
    CREATE TABLE IF NOT EXISTS accounts (
      uid           TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      display_name  TEXT,
      photo_url     TEXT,
      created_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token      TEXT PRIMARY KEY,
      uid        TEXT NOT NULL REFERENCES accounts(uid) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      uid        TEXT PRIMARY KEY REFERENCES accounts(uid) ON DELETE CASCADE,
      code_hash  TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS invites (
      code       TEXT PRIMARY KEY,
      note       TEXT,
      created_at INTEGER NOT NULL,
      used_by    TEXT,
      used_at    INTEGER
    );
    CREATE TABLE IF NOT EXISTS push_tokens (
      token      TEXT PRIMARY KEY,
      username   TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS room_actions (
      id     TEXT PRIMARY KEY,
      at     INTEGER NOT NULL,
      result TEXT
    );
    CREATE INDEX IF NOT EXISTS room_actions_by_time ON room_actions (at);
    CREATE INDEX IF NOT EXISTS push_tokens_by_user ON push_tokens (username);
  `);

  const statements = {
    getDoc: db.prepare('SELECT data FROM documents WHERE collection = ? AND id = ?'),
    putDoc: db.prepare(`INSERT INTO documents (collection, id, data, updated_at) VALUES (?, ?, ?, ?)
                        ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`),
    deleteDoc: db.prepare('DELETE FROM documents WHERE collection = ? AND id = ?'),
    listDocs: db.prepare('SELECT id, data FROM documents WHERE collection = ? ORDER BY id'),
    putPushToken: db.prepare(`INSERT INTO push_tokens (token, username, updated_at) VALUES (?, ?, ?)
                              ON CONFLICT (token) DO UPDATE SET username = excluded.username, updated_at = excluded.updated_at`),
    deletePushToken: db.prepare('DELETE FROM push_tokens WHERE token = ?'),
    deleteUserPushToken: db.prepare('DELETE FROM push_tokens WHERE token = ? AND username = ?'),
    pushTokensFor: db.prepare('SELECT token FROM push_tokens WHERE username = ?'),
  };

  return {
    raw: db,
    getDocument(collection, id) {
      const row = statements.getDoc.get(collection, id);
      return row ? JSON.parse(row.data) : null;
    },
    putDocument(collection, id, data) {
      statements.putDoc.run(collection, id, JSON.stringify(data), Date.now());
    },
    deleteDocument(collection, id) {
      return statements.deleteDoc.run(collection, id).changes > 0;
    },
    listDocuments(collection) {
      return statements.listDocs.all(collection).map(row => ({ id: row.id, data: JSON.parse(row.data) }));
    },
    // A phone's push address belongs to whoever signed in on it last.
    savePushToken(token, username) {
      statements.putPushToken.run(token, username, Date.now());
    },
    // With a username, only if the token is still that player's.
    deletePushToken(token, username) {
      return (username ? statements.deleteUserPushToken.run(token, username) : statements.deletePushToken.run(token)).changes > 0;
    },
    pushTokensFor(username) {
      return statements.pushTokensFor.all(username).map((row) => row.token);
    },
    // Runs fn inside a transaction so read-modify-write updates can't interleave.
    transaction(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    close() {
      db.close();
    },
  };
}
