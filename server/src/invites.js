// Invite codes. When the server is invite-only (the default for `npm start`), creating an
// account needs one of these, and each works once. Whoever runs the server makes them:
//   npm run invite -- "note about who it's for"     prints a new code
//   npm run invite -- --list                         lists codes and whether they've been used
//   npm run invite -- --revoke ABCD-EFGH-JKLM        deletes an unused code
import crypto from 'node:crypto';

// No 0/O, 1/I/L, so codes read out or typed from a message don't get mixed up.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Codes are stored as 12 letters; people may type them with dashes, spaces or lower case.
export function normalizeInviteCode(code) {
  if (typeof code !== 'string') return null;
  const clean = code.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{12}$/.test(clean) ? clean : null;
}

export const formatInviteCode = (code) => code.match(/.{4}/g).join('-');

export function createInvites(db) {
  const sql = db.raw;
  const q = {
    insert: sql.prepare('INSERT INTO invites (code, note, created_at) VALUES (?, ?, ?)'),
    list: sql.prepare(`SELECT i.*, a.email FROM invites i LEFT JOIN accounts a ON a.uid = i.used_by ORDER BY i.created_at`),
    revoke: sql.prepare('DELETE FROM invites WHERE code = ? AND used_by IS NULL'),
  };
  return {
    create(note = null) {
      // 31^12 is about 2^59 possible codes: far too many to guess, even without the attempt limits.
      const bytes = crypto.randomBytes(12);
      const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
      q.insert.run(code, note, Date.now());
      return formatInviteCode(code);
    },
    list() {
      return q.list.all().map((row) => ({
        code: formatInviteCode(row.code),
        note: row.note,
        createdAt: row.created_at,
        usedBy: row.email || (row.used_by ? '(deleted account)' : null),
        usedAt: row.used_at,
      }));
    },
    revoke(code) {
      const clean = normalizeInviteCode(code);
      return clean ? q.revoke.run(clean).changes === 1 : false;
    },
  };
}
