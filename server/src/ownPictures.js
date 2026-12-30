// The card pictures scripts/fetch-card-library.js saved on this machine, served as
// /files/<id>.jpg (full size) and /files/<id>_small.jpg: the names the server already uses for
// the pictures it copies, and the ones phones save them under.
import fs from 'node:fs';
import path from 'node:path';

const NAME = /^(\d{1,10})(_small)?\.jpg$/;
const DATABASE_LINK = /https:\/\/images\.ygoprodeck\.com\/images\/cards(_small)?\/(\d{1,10})\.jpg/g;

// dir: the card library's folder, with full/ and small/ in it; null for no library.
export function createOwnPictures(dir) {
  const found = new Set(); // only the hits: a picture may still be downloaded later
  // Where a picture is on this machine, or null if the library doesn't have it.
  const file = (name) => {
    const m = dir ? NAME.exec(name) : null;
    if (!m) return null;
    const at = path.join(dir, m[2] ? 'small' : 'full', `${m[1]}.jpg`);
    if (found.has(name)) return at;
    if (!fs.existsSync(at)) return null;
    found.add(name);
    return at;
  };
  return {
    file,
    // Points the card database's picture links in some JSON at this server, for the pictures it has.
    localize: (json, origin) => (dir ? json.replace(DATABASE_LINK, (link, small, id) => {
      const name = `${id}${small || ''}.jpg`;
      return file(name) ? `${origin}/files/${name}` : link;
    }) : json),
  };
}
