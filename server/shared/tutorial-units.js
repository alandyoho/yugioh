// The Tutorial's units and their lessons' ids, for the server, which keeps the lessons a player has
// finished and gives a badge for each unit. The lessons themselves are only in the app
// (src/tutorial/lessons.js); a test checks that the two lists agree.
export const TUTORIAL_UNITS = [
  { id: 'first-blood-unit', lessons: ['zero', 'read', 'summon', 'clash', 'path', 'first-blood'] },
  { id: 'hold-the-line', lessons: ['shields', 'face-down', 'surprise', 'price', 'choose', 'three-turns'] },
  { id: 'spells-and-traps', lessons: ['one-shot', 'power-up', 'set-the-trap', 'read-the-when', 'quick-reactions', 'trap-sprung'] },
  { id: 'the-turn', lessons: ['six-stops', 'attack-first', 'going-first', 'cards-are-fuel', 'win-or-survive', 'first-duel'] },
  { id: 'chains', lessons: ['answer-back', 'last-in-first-out', 'destroyed-isnt-cancelled', 'speed-limits', 'take-the-bait', 'chain-reaction'] },
  { id: 'the-extra-deck', lessons: ['the-other-deck', 'whats-underneath', 'do-the-math', 'better-together', 'around-the-trap', 'full-power'] },
  { id: 'card-text', lessons: ['the-semicolon', 'pick-a-target', 'how-did-it-leave', 'once-per-turn', 'when-or-if', 'the-fine-print'] },
  { id: 'battle', lessons: ['straight-through', 'not-yet', 'the-damage-step', 'new-challenger', 'who-hits-what', 'blow-for-blow'] },
  { id: 'strategy', lessons: ['count-the-cards', 'save-it', 'test-the-water', 'keep-one-back', 'keep-the-pressure', 'the-long-game'] },
  { id: 'deck-building', lessons: ['forty', 'the-mix', 'go-find-it', 'one-plus-one', 'best-of-three', 'built-to-win'] },
  { id: 'mastery', lessons: ['work-backwards', 'too-late', 'the-frogs', 'the-heroes', 'the-monarchs', 'eight-thousand'] },
  { id: 'encore', lessons: ['the-blue-cards', 'the-rematch'] },
];

const KNOWN = new Set(TUTORIAL_UNITS.flatMap((unit) => unit.lessons));
export const unitDone = (unit, done) => unit.lessons.every((id) => done.includes(id));

// The finals are played, not asked about.
const FINALS = new Set([...TUTORIAL_UNITS.slice(0, -1).map((unit) => unit.lessons.at(-1)), 'the-rematch']);
export const hasReview = (id) => KNOWN.has(id) && !FINALS.has(id);
// A question about a lesson comes back this many days after it was finished. Each is ready a few hours
// early, so someone who plays every evening isn't told to come back later.
const REVIEW_DAYS = [1, 3, 7];
const DAY = 24 * 60 * 60_000, EARLY = 4 * 60 * 60_000;

// What's kept for a player: { done: [lesson ids], units: { unit id: when it was finished },
// review: { lesson id: { n, from, due } } }, or null for nothing yet. n: how many questions about it were answered;
// from: when it was finished. A reminder's part of it: see reminderFor(). Adds the lessons a phone says are finished: none is ever taken away, so phones can send
// their lists in any order. Answers the same object when there's nothing new.
export function withLessons(kept, lessons, now) {
  const before = kept || { done: [], units: {} };
  const fresh = [...new Set(Array.isArray(lessons) ? lessons : [])].filter((id) => KNOWN.has(id) && !before.done.includes(id));
  if (!fresh.length) return before;
  const done = [...before.done, ...fresh];
  const units = { ...before.units };
  for (const unit of TUTORIAL_UNITS) if (!units[unit.id] && unitDone(unit, done)) units[unit.id] = now;
  const review = { ...before.review };
  for (const id of fresh) if (hasReview(id)) review[id] = { n: 0, from: now, due: now + REVIEW_DAYS[0] * DAY - EARLY };
  return { ...before, done, units, review };
}

// The question that's been waiting longest: { lesson, n, more: how many others wait }, or null.
export function dueReview(kept, now) {
  const ready = Object.entries((kept && kept.review) || {}).filter(([, r]) => r.due <= now).sort((a, b) => a[1].due - b[1].due);
  return ready.length ? { lesson: ready[0][0], n: ready[0][1].n, more: ready.length - 1 } : null;
}

// After an answer. Right: it comes back later, or never after the last time. Wrong: again the next day.
// Only counts while the question is waiting, so an answer sent twice changes nothing.
export function withReview(kept, id, right, now) {
  const r = kept && kept.review && Object.hasOwn(kept.review, id) ? kept.review[id] : null;
  if (!r || r.due > now) return kept;
  const review = { ...kept.review }, tomorrow = now + DAY - EARLY, n = r.n + 1;
  if (!right) review[id] = { ...r, due: tomorrow };
  else if (n < REVIEW_DAYS.length) review[id] = { ...r, n, due: Math.max(tomorrow, r.from + REVIEW_DAYS[n] * DAY - EARLY) };
  else delete review[id];
  return { ...kept, review, unanswered: 0 };
}

// Whether to remind them of a waiting question now: early in their evening, once a day at most, and not after
// three reminders they didn't answer. noReminders: switched off in Preferences. offset: minutes from UTC to
// their time, as their phone last said; without it there's no telling when their evening is.
export function reminderFor(kept, now) {
  if (!kept || kept.noReminders || !Number.isFinite(kept.offset) || (kept.unanswered || 0) >= 3) return false;
  if (kept.reminded && now - kept.reminded < DAY - EARLY) return false;
  const hour = new Date(now + kept.offset * 60_000).getUTCHours();
  return hour >= 17 && hour < 20 && !!dueReview(kept, now);
}
