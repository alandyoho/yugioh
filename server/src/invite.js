// Makes and manages invite codes for new accounts (see invites.js):
//   npm run invite -- "for Sam"           prints a new single-use code
//   npm run invite -- --list              lists every code and who used it
//   npm run invite -- --revoke CODE       deletes a code that hasn't been used
// Works while the server is running. Uses the same DATA_DIR as the server.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { createInvites } from './invites.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data'));
const db = openDatabase(path.join(dataDir, 'yugioh.sqlite'));
const invites = createInvites(db);
const [first, second] = process.argv.slice(2);
const when = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
try {
  if (first === '--list') {
    const all = invites.list();
    if (!all.length) console.log('No invite codes yet.');
    for (const i of all) {
      const status = i.usedBy ? `used by ${i.usedBy} on ${when(i.usedAt)}` : 'unused';
      console.log(`${i.code}  ${status}  (made ${when(i.createdAt)}${i.note ? `, ${i.note}` : ''})`);
    }
  } else if (first === '--revoke') {
    if (!second) throw new Error('Usage: npm run invite -- --revoke <code>');
    console.log(invites.revoke(second) ? 'Deleted.' : 'No unused code matches that.');
  } else {
    const code = invites.create(first || null);
    console.log(`Invite code: ${code}`);
    console.log('It works once. They type it on the Sign Up screen.');
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  db.raw.close();
}
