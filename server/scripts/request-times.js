// What phones reported about waiting for the server (src/timing.js), grouped by how far away they
// seem to be. Usage: node scripts/request-times.js [data folder]
import fs from 'node:fs';
import path from 'node:path';

const file = path.join(process.argv[2] || process.env.DATA_DIR || 'data', 'request-times.jsonl');
const rows = [`${file}.1`, file].filter((f) => fs.existsSync(f)).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n')).filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
if (!rows.length) { console.log('No reports yet.'); process.exit(0); }
const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const groups = [['under 30 ms there and back', 0, 30], ['30 to 60 ms', 30, 60], ['60 to 120 ms', 60, 120], ['over 120 ms', 120, Infinity]];
for (const [label, from, to] of groups) {
  const near = rows.filter((r) => r.trip >= from && r.trip < to);
  if (!near.length) continue;
  console.log(`\n${label}: ${near.length} report${near.length === 1 ? '' : 's'}, usual trip ${mid(near.map((r) => r.trip))} ms`);
  for (const kind of ['write', 'deck', 'other']) {
    const l = near.map((r) => r.kinds[kind]).filter(Boolean);
    if (l.length) console.log(`  ${kind.padEnd(6)} ${String(l.reduce((n, k) => n + k.total.n, 0)).padStart(5)} requests  usual ${mid(l.map((k) => k.total.mid))} ms (network ${mid(l.map((k) => (k.away || k.total).mid))} ms)  1 in 10 over ${mid(l.map((k) => k.total.p90))} ms  longest ${Math.max(...l.map((k) => k.total.max))} ms`);
  }
}
