// Card pictures saved on the phone, so they show at once instead of being downloaded every time.
//
// Files live in <documents>/CARD_IMAGES/, named after the end of their link, which for card
// pictures is the card's id ("46986414.jpg", whether from our server's /files/ or the card
// database). Only file names are remembered: iOS can move the app's documents folder when the
// app is updated, so a full path saved earlier can stop working. Paths are rebuilt from the
// current folder every launch.
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

// The web build has no file system; pictures load straight from their links there.
const HAS_FILE_SYSTEM = Platform.OS !== 'web';
const DIR = HAS_FILE_SYSTEM ? `${FileSystem.documentDirectory}CARD_IMAGES/` : null;
const MAX_DOWNLOADS = 4;

const saved = new Set(); // file names in DIR
const pending = new Map(); // file name -> Promise of a usable link
const queue = [];
let active = 0;
let indexReady = null;
const listeners = new Set();

const isRemote = (uri) => typeof uri === 'string' && /^https?:\/\//i.test(uri);

// "http://server/files/46986414.jpg?x" -> "46986414.jpg". Anything unusual becomes "_".
export function cacheFileName(uri) {
  const last = String(uri).split('?')[0].split('#')[0].split('/').pop() || 'card';
  let name;
  try {
    name = decodeURIComponent(last);
  } catch {
    name = last;
  }
  return `${name.replace(/\.jpe?g$/i, '').replace(/[^A-Za-z0-9._-]/g, '_')}.jpg`;
}

// Reads which pictures are already saved. Safe to call more than once.
export function loadCacheIndex() {
  if (!HAS_FILE_SYSTEM) return Promise.resolve();
  if (!indexReady) {
    indexReady = (async () => {
      await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
      const names = await FileSystem.readDirectoryAsync(DIR);
      for (const name of names) {
        if (name.endsWith('.jpg')) saved.add(name);
        // A download cut off last time.
        else if (name.endsWith('.part')) FileSystem.deleteAsync(DIR + name, { idempotent: true }).catch(() => {});
      }
    })().catch((err) => console.warn("Couldn't read the saved card pictures", err));
  }
  return indexReady;
}

// The saved copy of a picture, or null if there isn't one yet.
export function localUri(uri) {
  if (!HAS_FILE_SYSTEM || !isRemote(uri)) return null;
  const name = cacheFileName(uri);
  return saved.has(name) ? DIR + name : null;
}

// The best link to show: the saved copy if there is one, otherwise the original.
export const resolveUri = (uri) => localUri(uri) || uri;

// { cardId: saved copy } for every saved picture (the app's storedCards).
export function storedCardsMap() {
  const map = {};
  for (const name of saved) map[name.slice(0, -4)] = DIR + name;
  return map;
}

// Called with storedCardsMap() whenever pictures finish saving (a batch at a time).
export function onCacheChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
let changeTimer = null;
const changed = () => {
  if (changeTimer) return;
  changeTimer = setTimeout(() => {
    changeTimer = null;
    const map = storedCardsMap();
    for (const listener of listeners) listener(map);
  }, 500);
};

function pump() {
  while (active < MAX_DOWNLOADS && queue.length) {
    const job = queue.shift();
    active++;
    job().finally(() => {
      active--;
      pump();
    });
  }
}

// Saves a picture in the background (once, however often it's asked for). Resolves to the
// saved copy, or to the original link if saving failed.
export function cacheImage(uri) {
  if (!HAS_FILE_SYSTEM || !isRemote(uri)) return Promise.resolve(uri);
  const name = cacheFileName(uri);
  if (saved.has(name)) return Promise.resolve(DIR + name);
  if (pending.has(name)) return pending.get(name);
  const promise = new Promise((resolve) => {
    queue.push(async () => {
      try {
        await loadCacheIndex();
        if (saved.has(name)) return resolve(DIR + name);
        // Download beside the real name, so a cut-off download is never mistaken for a picture.
        const part = `${DIR}${name}.part`;
        const result = await FileSystem.downloadAsync(uri, part);
        if (result && result.status === 200) {
          await FileSystem.moveAsync({ from: part, to: DIR + name });
          saved.add(name);
          changed();
          return resolve(DIR + name);
        }
        await FileSystem.deleteAsync(part, { idempotent: true });
        resolve(uri);
      } catch (err) {
        resolve(uri);
      } finally {
        pending.delete(name);
      }
    });
    pump();
  });
  pending.set(name, promise);
  return promise;
}

// Saves every card's small picture that isn't saved yet.
export function cacheCards(cards = []) {
  const links = cards.map((card) => card?.card_images?.[0]?.image_url_small).filter((uri) => isRemote(uri) && !localUri(uri));
  return Promise.all([...new Set(links)].map(cacheImage));
}
