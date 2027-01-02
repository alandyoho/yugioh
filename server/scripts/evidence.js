// Reads what the server wrote down for looking into a problem (src/evidence.js). Changes nothing.
//
//   node scripts/evidence.js                 the latest card problems and errors
//   node scripts/evidence.js <room>          also the latest changes to that room: who, with which
//                                            app code, by which kind of request, and what changed
//   --last=N     how many of each (20)       --json   one JSON object instead of text
//
// The data folder is DATA_DIR, or ./data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(fileURLToPath(import.meta.url));
export function readEvidence({ dataDir, room = null, last = 20 }) {
  const lines = (name) => ['.1', ''].flatMap((end) => {
    try { return fs.readFileSync(path.join(dataDir, `${name}.jsonl${end}`), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
  });
  const of = (list) => list.filter((e) => !room || e.room === room).slice(-last);
  const out = { cards: of(lines('card-problems')), errors: of(lines('server-errors')), writes: [] };
  if (room && fs.existsSync(path.join(dataDir, 'yugioh.sqlite'))) {
    // Read only: it must not wait on the running server, nor make a table in a database that has none yet.
    const db = new DatabaseSync(path.join(dataDir, 'yugioh.sqlite'), { readOnly: true });
    try {
      out.writes = db.prepare('SELECT room, rev, at, who, role, code, route, parts FROM room_writes WHERE room = ? ORDER BY rowid DESC LIMIT ?').all(room, Math.max(1, Math.min(2000, last)))
        .map((r) => ({ ...r, parts: r.parts ? r.parts.split(' ') : [] })).reverse();
    } catch (err) { if (!/no such table/.test(err.message)) throw err; } finally { db.close(); }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => (args.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1];
  const room = args.find((a) => !a.startsWith('--')) || null;
  const dataDir = process.env.DATA_DIR || path.join(here, '..', 'data');
  const out = readEvidence({ dataDir, room, last: Math.max(1, Number(flag('last')) || 20) });
  if (args.includes('--json')) console.log(JSON.stringify(out));
  else {
    const when = (at) => new Date(at).toISOString().replace('T', ' ').slice(0, 19);
    console.log(`Card problems${room ? ` in ${room}` : ''}: ${out.cards.length}`);
    for (const c of out.cards) {
      const s = c.since || {};
      if (c.mended) console.log(`  ${when(c.at)}  ${c.room}  ${c.name}: no longer ${c.kind}, after ${Math.round(c.after / 1000)} s`);
      else console.log(`  ${when(c.at)}  ${c.room}  ${c.kind}: ${c.name} (${c.kind === 'lost' ? `was in ${c.was}` : `in ${(c.in || []).join(' and ')}`}), ${c.why}\n      began at change ${s.rev}, turn ${s.turn} ${s.phase}, by ${s.by} (${s.code || 'no code'}) ${s.route || ''}: ${(s.parts || []).join(' ')}`);
    }
    console.log(`Errors${room ? ` in ${room}` : ''}: ${out.errors.length}`);
    for (const e of out.errors) console.log(`  ${when(e.at)}  ${e.where || ''}  ${e.room || ''}  ${e.by || ''} (${e.code || 'no code'})\n      ${e.message}\n      ${(e.stack || []).slice(1, 4).join('\n      ')}`);
    if (room) {
      console.log(`Changes to ${room}, oldest first: ${out.writes.length}`);
      for (const w of out.writes) console.log(`  ${when(w.at)}  ${String(w.rev).padStart(5)}  ${(w.who || 'server').padEnd(16)} ${(w.code || '-').padEnd(22)} ${(w.route || '-').padEnd(14)} ${w.parts.join(' ')}`);
    }
  }
}
