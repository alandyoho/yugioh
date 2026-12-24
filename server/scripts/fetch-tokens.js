// Slowly downloads the pictures of the Token cards listed in src/token-catalog.json (official Token
// artworks from YGOPRODeck, and the English character Tokens pictured on Yugipedia), so players
// can pick which Token their deck uses. Each picture is saved with the server's other files
// (data/uploads/token-<key>.<ext>, and token-<key>_small.<ext> where there's a small one) and
// served at /files/.
//
// It's as careful as fetch-card-library.js: one request at a time, at least 20 seconds apart
// (about 40 on average), and it stops for an hour after a failure. Pictures already saved are
// skipped, so it can be stopped and started again.
//
//   node scripts/fetch-tokens.js            download what's missing
//   node scripts/fetch-tokens.js --status   show how many are saved and exit

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, sleep } from './lib.js';
import { CATALOG, tokenFiles } from '../src/tokens.js';

const UPLOADS = path.join(DATA_DIR, 'uploads');
const LOG_FILE = path.join(DATA_DIR, 'tokens.log');
const ALLOWED = /^https:\/\/(?:images\.ygoprodeck\.com|img\.yugipedia\.com)\//;
const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png' };
const MAX_BYTES = 3 * 1024 * 1024;

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, `${line}\n`);
}

const jobs = () => CATALOG.flatMap((t) => {
  const f = tokenFiles(t);
  return [[t.full, f.file], ...(t.small ? [[t.small, f.small]] : [])].filter(([, name]) => !fs.existsSync(path.join(UPLOADS, name)));
});

async function main() {
  fs.mkdirSync(UPLOADS, { recursive: true });
  if (process.argv.includes('--status')) {
    const left = jobs().length;
    const all = CATALOG.reduce((n, t) => n + (t.small ? 2 : 1), 0);
    console.log(`${all - left} of ${all} Token pictures saved`);
    return;
  }
  let todo = jobs();
  log(`starting: ${todo.length} pictures to download`);
  let failures = 0;
  while (todo.length) {
    const [url, name] = todo[0];
    if (!ALLOWED.test(url)) throw new Error(`Not a picture address this script fetches: ${url}`);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'yugioh-hobby-app (personal project)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const type = (res.headers.get('content-type') || '').split(';')[0];
      if (!/^image\/(jpeg|png)$/.test(type)) throw new Error(`not a picture (${type})`);
      const body = Buffer.from(await res.arrayBuffer());
      if (!body.length || body.length > MAX_BYTES) throw new Error(`unexpected size ${body.length}`);
      const file = path.join(UPLOADS, name);
      fs.writeFileSync(`${file}.part`, body);
      fs.writeFileSync(`${file}.meta.json`, JSON.stringify({ contentType: TYPES[path.extname(name)] || type }));
      fs.renameSync(`${file}.part`, file);
      todo.shift();
      failures = 0;
      log(`saved ${name} (${body.length} bytes), ${todo.length} left`);
    } catch (err) {
      failures += 1;
      log(`failed ${name}: ${err.message}`);
      if (failures >= 5) { log('5 failures in a row: stopping'); process.exitCode = 1; return; }
      if (/HTTP 404/.test(err.message)) { todo.push(todo.shift()); }
      await sleep(60 * 60 * 1000);
      continue;
    }
    if (todo.length) await sleep(20000 + Math.random() * 40000);
  }
  log('all Token pictures saved');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
