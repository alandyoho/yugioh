// Card pictures saved on the phone, so they show at once instead of being downloaded every time.
//
// Files live in <documents>/CARD_IMAGES_2/, named after the card's id and the picture's size:
// "46986414.jpg" for the full picture, "46986414_small.jpg" and "46986414_cropped.jpg" for the
// others, whether the link is our server's /files/ or the card database's /cards_small/ folder.
// (The first folder, CARD_IMAGES/, named database thumbnails "46986414.jpg" too, so a full-size
// picture could be shown from a saved thumbnail. It's deleted on start.) Only file names are remembered: iOS can move the app's documents folder when the
// app is updated, so a full path saved earlier can stop working. Paths are rebuilt from the
// current folder every launch.
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

// The web build has no file system; pictures load straight from their links there.
const HAS_FILE_SYSTEM = Platform.OS !== 'web';
const DIR = HAS_FILE_SYSTEM ? `${FileSystem.documentDirectory}CARD_IMAGES_2/` : null;
const OLD_DIR = HAS_FILE_SYSTEM ? `${FileSystem.documentDirectory}CARD_IMAGES/` : null;
const MAX_DOWNLOADS = 4;

const saved = new Set(); // file names in DIR
const pending = new Map(); // file name -> Promise of a usable link
const queue = [];
let active = 0;
let indexReady = null;
const listeners = new Set();

const isRemote = (uri) => typeof uri === 'string' && /^https?:\/\//i.test(uri);

// "http://server/files/46986414.jpg?x" -> "46986414.jpg". Anything unusual becomes "_".
// The card database keeps sizes in folders (cards/, cards_small/, cards_cropped/) with the same
// file name in each; our server puts the size in the name ("46986414_small.jpg"). Both end up
// as the same name here.
export function cacheFileName(uri) {
  const parts = String(uri).split('?')[0].split('#')[0].split('/');
  const last = parts.pop() || 'card';
  const folder = parts.pop() || '';
  let name;
  try {
    name = decodeURIComponent(last);
  } catch {
    name = last;
  }
  name = name.replace(/\.jpe?g$/i, '').replace(/[^A-Za-z0-9._-]/g, '_');
  const size = /^cards_(small|cropped)$/i.exec(folder);
  if (size && !name.endsWith(`_${size[1].toLowerCase()}`)) name += `_${size[1].toLowerCase()}`;
  return `${name}.jpg`;
}

// Reads which pictures are already saved. Safe to call more than once.
export function loadCacheIndex() {
  if (!HAS_FILE_SYSTEM) return Promise.resolve();
  if (!indexReady) {
    indexReady = (async () => {
      // The old folder may hold thumbnails saved under full-size names: start again without it.
      FileSystem.deleteAsync(OLD_DIR, { idempotent: true }).catch(() => {});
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
