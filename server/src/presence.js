// Who has which duel on their screen. A phone listens to a room only while that duel is open, but
// one that went to sleep can look connected for a long time, so every phone is asked regularly
// (a WebSocket ping, answered without the app's help) and counts as there only if it answered.
export const PING_MS = 30_000;
// Two missed answers, with a little to spare.
const HEARD_MS = 75_000;
// Shorter than this is a glance at another app or a lost connection, not a duel resumed.
export const AWAY_MS = 5 * 60_000;

export function createPresence({ awayMs = AWAY_MS, now = Date.now } = {}) {
  const startedAt = now();
  const seen = new Map(); // "room|player" -> when they last had the duel open
  const key = (room, player) => JSON.stringify([room, player]);
  return {
    // This player has the duel open right now.
    saw(room, player) { seen.set(key(room, player), now()); },
    // They just opened it: true if they'd been away long enough to call it resuming. Without a
    // record, they've been away since the server or the duel started, whichever was later.
    cameBack(room, player, duelStartedAt = 0) {
      const last = seen.get(key(room, player)) ?? Math.max(startedAt, Number(duelStartedAt) || 0);
      seen.set(key(room, player), now());
      return now() - last >= awayMs;
    },
    // Is this connection's phone awake? heardAt: when it last said anything.
    awake: (heardAt) => now() - heardAt < HEARD_MS,
  };
}
