// Attempt limits for logins, signups and password checks, so passwords and invite codes can't
// be guessed by trying many in a row. Counts live in memory: a restart clears them, which is
// fine for slowing guessing down.
export class LimitError extends Error {
  constructor(retryAfterMs) {
    super(`Too many attempts. Try again in ${Math.max(1, Math.ceil(retryAfterMs / 60_000))} minutes.`);
    this.code = 'auth/too-many-requests';
    this.status = 429;
    this.retryAfter = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }
}

// At most `max` hits per key in any `windowMs`.
export function createLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map();
  const recent = (key) => {
    const cutoff = now() - windowMs;
    const list = (hits.get(key) || []).filter((t) => t > cutoff);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  };
  return {
    // Throws LimitError if the key has used up its attempts.
    check(key) {
      const list = recent(key);
      if (list.length >= max) throw new LimitError(list[0] + windowMs - now());
    },
    hit(key) {
      const list = recent(key);
      list.push(now());
      hits.set(key, list);
    },
    clear(key) {
      hits.delete(key);
    },
    // Keeps memory bounded on a server that stays up for months.
    sweep() {
      for (const key of [...hits.keys()]) recent(key);
    },
  };
}

const MINUTE = 60_000;
export const DEFAULT_LIMITS = {
  loginPerEmail: { max: 5, windowMs: 15 * MINUTE },   // wrong passwords for one account
  loginPerAddress: { max: 20, windowMs: 15 * MINUTE }, // wrong passwords from one address
  signupPerAddress: { max: 10, windowMs: 60 * MINUTE }, // every signup attempt, including bad invite codes
  passwordPerAccount: { max: 5, windowMs: 15 * MINUTE }, // wrong current password when changing password or email
  resetRequestPerEmail: { max: 3, windowMs: 60 * MINUTE }, // reset codes emailed to one address
  resetRequestPerAddress: { max: 10, windowMs: 60 * MINUTE }, // reset codes asked for from one address
  resetConfirmPerAddress: { max: 20, windowMs: 15 * MINUTE }, // wrong reset codes from one address
  friendPushPerPair: { max: 2, windowMs: 60 * MINUTE }, // friend-request pushes from one player to another
  invitePushPerPair: { max: 3, windowMs: 10 * MINUTE }, // duel-invite pushes from one player to one friend
};
