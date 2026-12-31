// What the server keeps for the engine, apart from the room: never sent to a phone.
//
// duelEngine/<room>: { startedAt, seed, n, log }
//   seed  this duel's secret: whoever has it could work out every shuffle and coin toss
//   log   the last actions taken: [{ n, rev, action, events }]   rev: the room's number afterwards
//
// data/engine.json says which actions phones send to the engine: { "on": ["phase", "endTurn"] }. No
// file means none. It's read again every few seconds, so an action can be turned off without a
// restart or an app update: phones go back to the old way (the room tells them, room.engine).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ACTION_TYPES } from './reduce.js';

export const ENGINE = 'duelEngine';
const KEEP = 400;
const READ_EVERY_MS = 5000;

export function engineOf(db, roomId, room) {
  const startedAt = room.duel?.startedAt ?? null;
  const kept = db.getDocument(ENGINE, roomId);
  return kept && kept.startedAt === startedAt ? kept : { startedAt, seed: crypto.randomBytes(32).toString('hex'), n: 0, log: [] };
}
export function keepAction(db, roomId, kept, { n, rev, action, events }) {
  db.putDocument(ENGINE, roomId, { ...kept, n, log: [...kept.log, { n, rev, action, events }].slice(-KEEP) });
}

// fixed: the list itself, for tests. Returns a function: the actions that are on.
export function createSwitch({ dataDir, fixed = null, now = Date.now, log = console } = {}) {
  if (fixed) return () => fixed;
  if (!dataDir || dataDir === ':memory:') return () => [];
  const file = path.join(dataDir, 'engine.json');
  let on = [], readAt = -Infinity;
  return () => {
    if (now() - readAt < READ_EVERY_MS && now() >= readAt) return on;
    readAt = now();
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8')).on;
      on = Array.isArray(list) ? ACTION_TYPES.filter((t) => list.includes(t)) : [];
    } catch (err) {
      if (err.code !== 'ENOENT') log.error?.("Couldn't read engine.json, so the engine is off:", err.message);
      on = [];
    }
    return on;
  };
}
