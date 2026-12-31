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
];

const KNOWN = new Set(TUTORIAL_UNITS.flatMap((unit) => unit.lessons));
export const unitDone = (unit, done) => unit.lessons.every((id) => done.includes(id));

// What's kept for a player: { done: [lesson ids], units: { unit id: when it was finished } }, or null for
// nothing yet. Adds the lessons a phone says are finished: none is ever taken away, so phones can send
// their lists in any order. Answers the same object when there's nothing new.
export function withLessons(kept, lessons, now) {
  const before = kept || { done: [], units: {} };
  const fresh = [...new Set(Array.isArray(lessons) ? lessons : [])].filter((id) => KNOWN.has(id) && !before.done.includes(id));
  if (!fresh.length) return before;
  const done = [...before.done, ...fresh];
  const units = { ...before.units };
  for (const unit of TUTORIAL_UNITS) if (!units[unit.id] && unitDone(unit, done)) units[unit.id] = now;
  return { done, units };
}
