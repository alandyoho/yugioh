// Which lessons a player has finished: kept on this phone, so the Tutorial works without a connection,
// and with their account on the server (server/shared/tutorial-units.js), so it's there on another phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { tutorialProgress } from '../../backend/client';

const key = (username) => `tutorial-done:${username || ''}`;

export async function readDone(username) {
  try {
    const done = JSON.parse((await AsyncStorage.getItem(key(username))) || '[]');
    return Array.isArray(done) ? done.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

// Adds to what's on the phone, one at a time, so that saving a lesson and an answer from the server
// can't undo each other. Answers everything finished.
let last = Promise.resolve();
function add(username, more) {
  const run = last.then(async () => {
    const had = await readDone(username);
    const all = [...new Set([...had, ...more])];
    if (all.length > had.length) await AsyncStorage.setItem(key(username), JSON.stringify(all));
    return all;
  });
  last = run.catch(() => {});
  return run;
}

// Sends what's finished on this phone and adds what the account has. Without a connection it answers
// what's on the phone; the next time sends it. review: the question that's waiting (reviews.js), or null.
export async function syncTutorial(username) {
  const mine = await readDone(username);
  if (!username) return { done: mine, review: null };
  try {
    const { done, review } = await tutorialProgress(username, mine);
    return { done: await add(username, Array.isArray(done) ? done.filter((id) => typeof id === 'string') : []), review: review || null };
  } catch {
    return { done: await readDone(username), review: null };
  }
}
export const syncDone = async (username) => (await syncTutorial(username)).done;

export async function saveDone(username, done) {
  await add(username, done);
  syncDone(username); // not waited for
}
