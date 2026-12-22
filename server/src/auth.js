// Email/password accounts. Passwords are hashed with scrypt (salted, never stored in
// plain text); login hands out a random bearer token stored in the sessions table.
import crypto from 'node:crypto';
import { normalizeInviteCode } from './invites.js';

export class AuthError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 6;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  const [scheme, N, r, p, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(actual, expected);
}

function validateEmail(email) {
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    throw new AuthError('auth/invalid-email', "That email address isn't valid.");
  }
  return email.trim();
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw new AuthError('auth/weak-password', `Password should be at least ${MIN_PASSWORD} characters.`);
  }
  return password;
}

const publicUser = (row) => ({
  uid: row.uid,
  email: row.email,
  displayName: row.display_name || null,
  photoURL: row.photo_url || null,
});

export function createAuth(db) {
  const sql = db.raw;
  const q = {
    byEmail: sql.prepare('SELECT * FROM accounts WHERE email = ?'),
    byUid: sql.prepare('SELECT * FROM accounts WHERE uid = ?'),
    insert: sql.prepare('INSERT INTO accounts (uid, email, password_hash, created_at) VALUES (?, ?, ?, ?)'),
    setProfile: sql.prepare('UPDATE accounts SET display_name = ?, photo_url = ? WHERE uid = ?'),
    setPassword: sql.prepare('UPDATE accounts SET password_hash = ? WHERE uid = ?'),
    setEmail: sql.prepare('UPDATE accounts SET email = ? WHERE uid = ?'),
    newSession: sql.prepare('INSERT INTO sessions (token, uid, created_at) VALUES (?, ?, ?)'),
    session: sql.prepare('SELECT a.* FROM sessions s JOIN accounts a ON a.uid = s.uid WHERE s.token = ?'),
    endSession: sql.prepare('DELETE FROM sessions WHERE token = ?'),
    endOtherSessions: sql.prepare('DELETE FROM sessions WHERE uid = ? AND token != ?'),
    endAllSessions: sql.prepare('DELETE FROM sessions WHERE uid = ?'),
    invite: sql.prepare('SELECT * FROM invites WHERE code = ?'),
    useInvite: sql.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL'),
  };

  const startSession = (uid) => {
    const token = crypto.randomBytes(32).toString('base64url');
    q.newSession.run(token, uid, Date.now());
    return token;
  };

  const requirePassword = (row, password) => {
    if (!row || typeof password !== 'string' || !verifyPassword(password, row.password_hash)) {
      throw new AuthError('auth/invalid-credential', 'Invalid email or password.', 401);
    }
  };

  return {
    // With requireInvite, a new account needs an unused invite code (see invites.js). The code
    // is checked first, so without one the server says nothing about which emails have accounts.
    signUp(email, password, { inviteCode, requireInvite = false } = {}) {
      const code = requireInvite ? normalizeInviteCode(inviteCode) : null;
      if (requireInvite) {
        const invite = code ? q.invite.get(code) : null;
        if (!invite || invite.used_by) {
          throw new AuthError('auth/invalid-invite', "That invite code isn't valid, or it has already been used.", 403);
        }
      }
      email = validateEmail(email);
      validatePassword(password);
      if (q.byEmail.get(email)) {
        throw new AuthError('auth/email-already-in-use', 'An account with that email already exists.', 409);
      }
      const uid = crypto.randomUUID();
      const hash = hashPassword(password);
      sql.exec('BEGIN IMMEDIATE');
      try {
        if (code && q.useInvite.run(uid, Date.now(), code).changes !== 1) {
          throw new AuthError('auth/invalid-invite', "That invite code isn't valid, or it has already been used.", 403);
        }
        q.insert.run(uid, email, hash, Date.now());
        sql.exec('COMMIT');
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
      return { token: startSession(uid), user: publicUser(q.byUid.get(uid)) };
    },
    signIn(email, password) {
      const row = typeof email === 'string' ? q.byEmail.get(email.trim()) : null;
      requirePassword(row, password);
      return { token: startSession(row.uid), user: publicUser(row) };
    },
    signOut(token) {
      q.endSession.run(token);
    },
    // Returns the account for a bearer token, or null.
    userForToken(token) {
      if (!token) return null;
      const row = q.session.get(token);
      return row ? publicUser(row) : null;
    },
    updateProfile(uid, { displayName, photoURL }) {
      const row = q.byUid.get(uid);
      q.setProfile.run(
        displayName === undefined ? row.display_name : displayName,
        photoURL === undefined ? row.photo_url : photoURL,
        uid,
      );
      return publicUser(q.byUid.get(uid));
    },
    // Changing the password signs out every other device.
    updatePassword(uid, token, currentPassword, newPassword) {
      requirePassword(q.byUid.get(uid), currentPassword);
      q.setPassword.run(hashPassword(validatePassword(newPassword)), uid);
      q.endOtherSessions.run(uid, token);
    },
    // For whoever runs the server, when a player forgets their password (there is no email to
    // send a reset link). Sets a new password and signs the account out everywhere.
    resetPassword(email, newPassword) {
      const row = q.byEmail.get(String(email || '').trim());
      if (!row) throw new AuthError('auth/user-not-found', 'No account has that email.', 404);
      q.setPassword.run(hashPassword(validatePassword(newPassword)), row.uid);
      q.endAllSessions.run(row.uid);
      return publicUser(row);
    },
    updateEmail(uid, currentPassword, newEmail) {
      requirePassword(q.byUid.get(uid), currentPassword);
      newEmail = validateEmail(newEmail);
      const owner = q.byEmail.get(newEmail);
      if (owner && owner.uid !== uid) {
        throw new AuthError('auth/email-already-in-use', 'An account with that email already exists.', 409);
      }
      q.setEmail.run(newEmail, uid);
      return publicUser(q.byUid.get(uid));
    },
  };
}
