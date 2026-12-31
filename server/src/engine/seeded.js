// Chance and the clock, fixed for one action, so running it again gives the same result.
//
// A duel has one secret seed (server/src/engine/store.js); each action draws its numbers from the
// seed and its own number. The rules (rules.js and shared/) read Math.random, Date.now and newUid
// themselves, so for now those are swapped while an action runs. That is safe only because an action
// is carried out in one go: fn must not be async.
import crypto from 'node:crypto';
import { uidsFrom } from '../../shared/copies.js';

// An endless run of bytes for this seed and label: a function (n) => n bytes.
function bytesOf(seed, label) {
  let block = 0, left = [];
  return (n) => {
    while (left.length < n) left.push(...crypto.createHmac('sha256', seed).update(`${label}:${block++}`).digest());
    return left.splice(0, n);
  };
}
// Numbers from 0 up to 1, like Math.random.
export function numbersOf(seed, label) {
  const bytes = bytesOf(seed, label);
  return () => bytes(6).reduce((sum, b) => sum * 256 + b, 0) / 2 ** 48;
}

export function seeded({ seed, n, at }, fn) {
  const { now } = Date, { random } = Math;
  Date.now = () => at;
  Math.random = numbersOf(seed, `${n}:chance`);
  // Its own run of bytes: a card's uid must not use up the numbers that shuffle and toss coins.
  const uids = uidsFrom(bytesOf(seed, `${n}:uid`));
  try {
    const out = fn();
    if (out && typeof out.then === 'function') throw new Error('An action must be carried out in one go');
    return out;
  } finally { Date.now = now; Math.random = random; uidsFrom(uids); }
}
