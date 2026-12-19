// Resets a player's password when they've forgotten it:
//   npm run reset-password -- player@example.com
// Prints a new temporary password to give them; they can change it from their profile.
// Works while the server is running. Uses the same DATA_DIR as the server.
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { createAuth } from './auth.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: npm run reset-password -- <email>');
  process.exit(1);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data'));
const db = openDatabase(path.join(dataDir, 'yugioh.sqlite'));
try {
  const temporary = crypto.randomBytes(9).toString('base64url');
  const user = createAuth(db).resetPassword(email, temporary);
  console.log(`Password reset for ${user.email}${user.displayName ? ` (${user.displayName})` : ''}.`);
  console.log(`Temporary password: ${temporary}`);
  console.log('They have been signed out everywhere. They can change it from their profile after logging in.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  db.raw.close();
}
