// Finished duels (src/finishedDuels.js), read on the server:
//   node scripts/finished-duels.js [player]            the latest 20, newest first
//   node scripts/finished-duels.js --show <id>         one duel: Decks, final boards and every line
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const db = new DatabaseSync(path.join(dir, 'yugioh.sqlite'), { readOnly: true });
const all = () => db.prepare("SELECT id, data FROM documents WHERE collection = 'finishedDuels' ORDER BY id DESC").all().map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
const [first, second] = process.argv.slice(2);
if (first === '--show') {
  const d = all().find((x) => x.id === second);
  if (!d) { console.error('No such duel.'); process.exit(1); }
  console.log(JSON.stringify({ ...d, lines: undefined }, null, 1));
  for (const l of d.lines) console.log(`${new Date(l.at).toISOString().slice(11, 19)}  turn ${l.turn}  ${l.text}`);
} else {
  const shown = all().filter((d) => !first || d.host === first || d.guest === first).slice(0, 20);
  for (const d of shown) console.log(`${d.id}  ${d.host} vs ${d.guest}: ${d.result.winner ? `${d.result.winner} won` : 'a draw'} on turn ${d.turns} (${d.result.reason})`);
  if (!shown.length) console.log('No finished duels yet.');
}
