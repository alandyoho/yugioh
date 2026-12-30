// The waits phones report (backend/timing.js), kept in data/request-times.jsonl: only numbers, and
// the hour. Not who sent them. Read them with: node scripts/request-times.js
import fs from 'node:fs';
import path from 'node:path';

const MAX_LOG = 1024 * 1024;
const KINDS = ['write', 'deck', 'other'];
const ms = (v) => Number.isInteger(v) && v >= 0 && v <= 60_000;
const summaryOf = (s) => (s && Number.isInteger(s.n) && s.n > 0 && s.n <= 1000 && ms(s.mid) && ms(s.p90) && ms(s.max) ? { n: s.n, mid: s.mid, p90: s.p90, max: s.max } : null);

// Only what's expected is kept, whatever else was sent. null when it isn't a report.
export function readReport(body, now = Date.now()) {
  if (!body || !ms(body.trip)) return null;
  const kinds = {};
  for (const kind of KINDS) {
    const given = body.kinds && body.kinds[kind];
    const total = summaryOf(given && given.total), away = summaryOf(given && given.away);
    if (total) kinds[kind] = { total, ...(away ? { away } : {}) };
  }
  if (!Object.keys(kinds).length) return null;
  return { hour: `${new Date(now).toISOString().slice(0, 13)}:00Z`, trip: body.trip, kinds };
}

export function createTimings({ dataDir, log = console }) {
  const file = dataDir && dataDir !== ':memory:' ? path.join(dataDir, 'request-times.jsonl') : null;
  return {
    note(entry) {
      if (!file) return;
      try {
        if (fs.existsSync(file) && fs.statSync(file).size > MAX_LOG) fs.renameSync(file, `${file}.1`);
        fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
      } catch (err) { log.error?.('Could not note request times:', err.message); }
    },
  };
}
