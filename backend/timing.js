// How long the server takes to answer, as this phone sees it: is the wait the distance, or the app?
// Every so often a summary goes to the server (POST /timing, server/src/timing.js): how many
// requests and the usual and longest waits. No names, cards, addresses or anything about the phone.
//
//   kind: 'write' (a change to a duel), 'deck' (draws and searches) or 'other'
//   total: the whole wait; away: without the server's own work (its X-Took header), so the network
//   trip: an empty request, there and back
export const SEND_EVERY = 40; // requests
const TOO_LONG = 30_000; // the phone was asleep: not a wait
const KEEP = 200;

export const kindOf = (method, path) => (path.startsWith('/duel/deck') ? 'deck' : method !== 'GET' && path.startsWith('/db/rooms/') ? 'write' : 'other');
const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
export function summary(list) {
  const s = [...list].sort((a, b) => a - b);
  return { n: s.length, mid: Math.round(at(s, 0.5)), p90: Math.round(at(s, 0.9)), max: Math.round(s[s.length - 1]) };
}

// send(report): sends it; ping(): resolves after an empty request. Neither may break the app: what
// they throw is dropped.
export function createTiming({ send, ping, now = Date.now, every = SEND_EVERY }) {
  let kinds = {}, count = 0, sending = false;
  const report = async () => {
    const was = kinds;
    kinds = {}; count = 0; sending = true;
    try {
      const trips = [];
      for (let i = 0; i < 3; i++) { const t = now(); await ping(); trips.push(now() - t); }
      const out = { trip: Math.round(Math.min(...trips)), kinds: {} };
      if (out.trip > TOO_LONG) return;
      for (const [kind, { total, away }] of Object.entries(was)) out.kinds[kind] = { total: summary(total), ...(away.length ? { away: summary(away) } : {}) };
      await send(out);
    } catch (e) { /* not worth a word to the player */ } finally { sending = false; }
  };
  return {
    note(method, path, ms, took) {
      if (path === '/timing' || path === '/health' || !(ms >= 0) || ms > TOO_LONG) return null;
      const k = (kinds[kindOf(method, path)] ||= { total: [], away: [] });
      if (k.total.length < KEEP) {
        k.total.push(ms);
        if (Number.isFinite(took) && took >= 0) k.away.push(Math.max(0, ms - took));
      }
      count++;
      return count >= every && !sending ? report() : null;
    },
  };
}
