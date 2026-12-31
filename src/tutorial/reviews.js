// The question that comes back 1, 3 and 7 days after a lesson: one of the lesson's own, a different one each
// time if it has more. When they're due is kept on the server (server/shared/tutorial-units.js).
import { lessonOf } from './lessons.js';

export const questionsOf = (lesson) => lesson.steps.filter((step) => step.ask && !step.ask.here).map((step) => ({ ...step, say: step.ask.alone || step.say }));

/** n: which review of the lesson this is, from 0. Null for a lesson this version of the app doesn't have. */
export function reviewOf(id, n = 0) {
  const lesson = lessonOf(id), all = lesson ? questionsOf(lesson) : [];
  return all.length ? { lesson, step: all[n % all.length] } : null;
}
