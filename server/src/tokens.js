// The Token pictures players can pick for their decks: the cards in token-catalog.json (official
// Token artworks from YGOPRODeck, and English character Tokens pictured on Yugipedia) whose
// pictures scripts/fetch-tokens.js has saved with the server's files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CATALOG = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'token-catalog.json'), 'utf8'));

const extOf = (url) => (/\.png$/i.test(url) ? '.png' : '.jpg');
// The file names a Token's pictures are saved under. A Token with no small picture uses its one
// picture for both.
export const tokenFiles = (t) => ({ file: `token-${t.key}${extOf(t.full)}`, small: t.small ? `token-${t.key}_small${extOf(t.small)}` : null });

export function createTokens(uploadsDir) {
  const byKey = new Map(CATALOG.map((t) => [t.key, t]));
  const saved = (t) => fs.existsSync(path.join(uploadsDir, tokenFiles(t).file));
  const entry = (t) => {
    const f = tokenFiles(t);
    const small = f.small && fs.existsSync(path.join(uploadsDir, f.small)) ? f.small : f.file;
    return { key: t.key, name: t.name, from: t.from, set: t.set || null, file: f.file, small };
  };
  return {
    // Every Token whose picture is saved, in the catalog's order.
    list: () => CATALOG.filter(saved).map(entry),
    // The Token a deck names, or null if there's no such Token or its picture isn't saved yet.
    picture: (key) => {
      const t = typeof key === 'string' ? byKey.get(key) : null;
      return t && saved(t) ? entry(t) : null;
    },
  };
}
