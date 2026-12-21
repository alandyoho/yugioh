// Slowly downloads, over about a week, everything the app needs to stop asking YGOPRODeck for
// cards: the details of every card allowed under the game's Master Rule 2 card pool (English
// cards released before 2014-07-10, about 6,160), each card's small and full-size pictures
// (about 12,600 in all, roughly 1.1 GB), and the lists of card sets and archetypes.
//
// It is deliberately cautious about YGOPRODeck's limits (20 API requests a second; IPs that
// pull many images quickly get blacklisted). It makes one request at a time, waits a random
// while between requests (on average about a minute and a half, never less than 20 seconds),
// takes random longer breaks, and backs off for hours if anything goes wrong.
//
// It saves its progress after every request, so it can be stopped and started again, and picks
// up where it left off after a restart. Run it as a long-lived service; see server/README.md.
//
//   node scripts/fetch-card-library.js            run (or resume) the download
//   node scripts/fetch-card-library.js --status   show progress and exit
//   node scripts/fetch-card-library.js --verify   check that everything is downloaded and intact;
//                                                 exits 0 if so, 1 with a list of problems if not
//   --days=7                                      how long the whole download should take

import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, sleep } from './lib.js';

const API = 'https://db.ygoprodeck.com/api/v7/cardinfo.php';
const IMAGE_HOST = 'https://images.ygoprodeck.com/';
const LAST_CARD_DATE = '2014-07-09';
const LIBRARY_DIR = path.join(DATA_DIR, 'card-library');
const PICTURE_DIRS = { small: path.join(LIBRARY_DIR, 'small'), full: path.join(LIBRARY_DIR, 'full') };
// Lists fetched once each, after the card details.
const EXTRAS = {
  'card-sets.json': 'https://db.ygoprodeck.com/api/v7/cardsets.php',
  'archetypes.json': 'https://db.ygoprodeck.com/api/v7/archetypes.php',
};
const STATE_FILE = path.join(LIBRARY_DIR, 'state.json');
const CARDS_FILE = path.join(LIBRARY_DIR, 'cards.json');
const LOG_FILE = path.join(DATA_DIR, 'card-library.log');
const LOCK_FILE = path.join(LIBRARY_DIR, 'running.lock');

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};
const DAYS = Number(arg('days', '7'));

const MIN_GAP = 20 * 1000; // never two requests closer than this
const PAGE_SIZE = [25, 90]; // card details come in pages of a random size in this range
// After any request, a small chance of a longer break. Over the ~12,700 requests that is
// about 40 breaks, a day or two in all; the gaps between requests shrink to make up for it.
const BREAK_CHANCE = 0.003;
const BREAK_LENGTH = [20 * 60 * 1000, 2 * 60 * 60 * 1000];
const BACKOFF = [60 * 60 * 1000, 3 * 60 * 60 * 1000]; // first wait after a failure; doubles each time
const GIVE_UP_AFTER = 6; // failures in a row before it stops and asks for a person

const random = (lo, hi) => lo + Math.random() * (hi - lo);
const minutes = (ms) => `${Math.round(ms / 60000)} min`;

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, `${line}\n`);
}

function writeJson(file, value) {
  // Write to a side file and rename, so a crash or power cut never leaves half a file.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
  fs.renameSync(`${file}.tmp`, file);
}

function loadState() {
  if (fs.existsSync(STATE_FILE)) return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  return { startedAt: Date.now(), offset: 0, totalCards: null, detailsDone: false, failures: 0, requests: 0 };
}

const loadCards = () => (fs.existsSync(CARDS_FILE) ? JSON.parse(fs.readFileSync(CARDS_FILE, 'utf8')) : []);

// Every picture still to fetch, small and full-size: a card can have several (alternate artwork).
function picturesToFetch(cards) {
  const wanted = [];
  for (const card of cards) {
    for (const image of card.card_images || []) {
      for (const [size, url] of [['small', image.image_url_small], ['full', image.image_url]]) {
        if (!url || !url.startsWith(IMAGE_HOST)) continue;
        const file = path.join(PICTURE_DIRS[size], path.basename(new URL(url).pathname));
        if (!fs.existsSync(file)) wanted.push({ url, file, size });
      }
    }
  }
  return wanted;
}
const pictureCount = (cards) => cards.reduce((n, c) => n + 2 * (c.card_images || []).length, 0);
const extrasToFetch = () => Object.entries(EXTRAS).filter(([name]) => !fs.existsSync(path.join(LIBRARY_DIR, name)));

function status() {
  const state = loadState();
  const cards = loadCards();
  const pictures = pictureCount(cards);
  const missing = state.detailsDone ? picturesToFetch(cards) : null;
  const elapsed = Date.now() - state.startedAt;
  console.log(`Started ${new Date(state.startedAt).toLocaleString()} (${(elapsed / 86400000).toFixed(1)} days ago), ${state.requests} requests so far.`);
  console.log(`Card details: ${cards.length}${state.totalCards ? ` of ${state.totalCards}` : ''}${state.detailsDone ? ' (done)' : ''}`);
  if (state.detailsDone) {
    for (const size of ['small', 'full']) {
      const left = missing.filter((p) => p.size === size).length;
      console.log(`${size === 'small' ? 'Small' : 'Full-size'} pictures: ${pictures / 2 - left} of ${pictures / 2}`);
    }
    console.log(`Card set and archetype lists: ${Object.keys(EXTRAS).length - extrasToFetch().length} of ${Object.keys(EXTRAS).length}`);
  } else console.log('Pictures and lists: start after the card details');
  const bytes = ['small', 'full'].flatMap((d) => (fs.existsSync(PICTURE_DIRS[d]) ? fs.readdirSync(PICTURE_DIRS[d]).map((f) => fs.statSync(path.join(PICTURE_DIRS[d], f)).size) : [])).reduce((a, b) => a + b, 0);
  console.log(`Pictures on disk: ${(bytes / 1e6).toFixed(0)} MB`);
  if (state.failures) console.log(`Failures in a row: ${state.failures}`);
  if (state.stopped) console.log(`Stopped: ${state.stopped}`);
}

// Checks the finished library from the files on disk, not the saved progress: every card's
// details, both pictures of every card (real JPEGs), and both lists. Makes no requests.
function verify() {
  const problems = [];
  const state = loadState();
  let cards = [];
  try { cards = loadCards(); } catch (error) { problems.push(`cards.json can't be read: ${error.message}`); }
  const ids = new Set(cards.map((c) => c.id));
  if (ids.size !== cards.length) problems.push(`cards.json has ${cards.length - ids.size} repeated cards`);
  if (!state.totalCards) problems.push('the total number of cards was never recorded');
  else if (ids.size !== state.totalCards) problems.push(`${ids.size} cards saved, but YGOPRODeck said there are ${state.totalCards}`);
  const late = cards.filter((c) => !(c.misc_info && c.misc_info[0] && c.misc_info[0].tcg_date < '2014-07-10'));
  if (late.length) problems.push(`${late.length} saved cards are outside the card pool, e.g. ${late[0].name}`);
  let checked = 0;
  const bad = [];
  for (const card of cards) {
    for (const image of card.card_images || []) {
      for (const [size, url] of [['small', image.image_url_small], ['full', image.image_url]]) {
        if (!url) { bad.push(`${card.name}: no ${size} picture address`); continue; }
        const file = path.join(PICTURE_DIRS[size], path.basename(new URL(url).pathname));
        checked += 1;
        let head = null;
        try {
          const fd = fs.openSync(file, 'r');
          head = Buffer.alloc(3);
          fs.readSync(fd, head, 0, 3, 0);
          fs.closeSync(fd);
        } catch { bad.push(`${card.name}: ${size} picture missing`); continue; }
        if (fs.statSync(file).size < 1000 || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) bad.push(`${card.name}: ${size} picture is not a JPEG`);
      }
    }
  }
  if (bad.length) problems.push(`${bad.length} of ${checked} pictures missing or damaged, e.g. ${bad.slice(0, 3).join('; ')}`);
  for (const name of Object.keys(EXTRAS)) {
    try { JSON.parse(fs.readFileSync(path.join(LIBRARY_DIR, name), 'utf8')); } catch { problems.push(`${name} missing or unreadable`); }
  }
  if (problems.length) {
    console.log(`NOT COMPLETE (${problems.length} problem${problems.length > 1 ? 's' : ''}):`);
    for (const p of problems) console.log(`- ${p}`);
    process.exitCode = 1;
  } else {
    console.log(`COMPLETE: ${ids.size} cards, ${checked} pictures (all JPEGs), ${Object.keys(EXTRAS).length} lists.`);
  }
}

// How long to wait before the next request, so the rest finishes around the deadline.
function nextGap(state, requestsLeft) {
  const deadline = state.startedAt + DAYS * 86400000;
  const timeLeft = Math.max(deadline - Date.now(), 0);
  const average = Math.max(timeLeft / Math.max(requestsLeft, 1), MIN_GAP * 2);
  let gap = Math.max(random(0.3, 1.7) * average, MIN_GAP);
  if (Math.random() < BREAK_CHANCE) gap += random(...BREAK_LENGTH);
  return gap;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function getPicture(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (!/^image\//.test(res.headers.get('content-type') || '') || body.length < 1000) {
    throw new Error(`${url} did not return a picture (${res.headers.get('content-type')}, ${body.length} bytes)`);
  }
  fs.writeFileSync(`${file}.tmp`, body);
  fs.renameSync(`${file}.tmp`, file);
}

// Is the copy that wrote this lock still running? A lock is left behind if the Pi loses power,
// and after a reboot its process number can belong to something else, so on Linux the process
// must also be this script.
function lockHolderAlive(pid) {
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code !== 'EPERM') return false; // no such process (EPERM: it exists, someone else's)
  }
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('fetch-card-library');
  } catch {
    return true; // not Linux: going by the process number alone
  }
}

// Only one copy may download at a time, or requests would be repeated. Returns false if another
// copy is running.
function takeLock() {
  for (;;) {
    try {
      fs.writeFileSync(LOCK_FILE, String(process.pid), { flag: 'wx' });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const holder = Number(fs.readFileSync(LOCK_FILE, 'utf8'));
      if (holder && holder !== process.pid && lockHolderAlive(holder)) return false;
      fs.rmSync(LOCK_FILE, { force: true }); // left by a copy that is gone
    }
  }
  const release = () => {
    try {
      if (Number(fs.readFileSync(LOCK_FILE, 'utf8')) === process.pid) fs.rmSync(LOCK_FILE);
    } catch { /* already gone */ }
  };
  process.on('exit', release);
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => process.exit(0));
  return true;
}

async function run() {
  for (const dir of Object.values(PICTURE_DIRS)) fs.mkdirSync(dir, { recursive: true });
  if (!takeLock()) {
    log(`Not starting: another copy is already downloading (process ${fs.readFileSync(LOCK_FILE, 'utf8')}).`);
    return;
  }
  let state = loadState();
  if (state.stopped) {
    log(`Not starting: it stopped earlier (${state.stopped}). Delete "stopped" from ${STATE_FILE} to try again.`);
    return;
  }
  const save = () => writeJson(STATE_FILE, state);
  save();
  log(`Resuming: ${loadCards().length} card details saved, aiming to finish within ${DAYS} days of ${new Date(state.startedAt).toISOString()}.`);

  let cards = loadCards();
  let wanted = null; // pictures still to fetch, worked out once the card details are all in
  for (;;) {
    let job;
    let requestsLeft;
    if (!state.detailsDone) {
      const num = Math.round(random(...PAGE_SIZE));
      const params = new URLSearchParams({ enddate: LAST_CARD_DATE, dateregion: 'tcg_date', misc: 'yes', sort: 'id', num: String(num), offset: String(state.offset) });
      // Until the first page says how many cards there are, guess the usual number.
      const cardsLeft = (state.totalCards || 6200) - state.offset;
      requestsLeft = Math.ceil(cardsLeft / 57) + 12600 + Object.keys(EXTRAS).length;
      job = {
        what: `card details ${state.offset + 1}-${state.offset + num}`,
        go: async () => {
          const page = await getJson(`${API}?${params}`);
          const known = new Set(cards.map((c) => c.id));
          cards = cards.concat(page.data.filter((c) => !known.has(c.id)));
          writeJson(CARDS_FILE, cards);
          state.totalCards = page.meta.total_rows;
          state.offset += page.data.length;
          if (page.meta.rows_remaining === 0 || !page.data.length) {
            state.detailsDone = true;
            log(`All ${cards.length} card details saved.`);
          }
        },
      };
    } else if (extrasToFetch().length) {
      const [name, url] = extrasToFetch()[0];
      if (!wanted) wanted = picturesToFetch(cards);
      requestsLeft = wanted.length + extrasToFetch().length;
      job = { what: `list ${name}`, go: async () => writeJson(path.join(LIBRARY_DIR, name), await getJson(url)) };
    } else {
      if (!wanted) wanted = picturesToFetch(cards);
      if (!wanted.length) {
        state.finishedAt = Date.now();
        save();
        log(`Done: ${cards.length} cards, their small and full-size pictures, and the card set and archetype lists are saved in ${LIBRARY_DIR}.`);
        return;
      }
      requestsLeft = wanted.length;
      // A random one, so the requests don't walk through the picture server in order.
      const index = Math.floor(Math.random() * wanted.length);
      const pick = wanted[index];
      job = {
        what: `${pick.size} picture ${path.basename(pick.file)} (${wanted.length - 1} left)`,
        go: async () => { await getPicture(pick.url, pick.file); wanted.splice(index, 1); },
      };
    }

    try {
      state.requests += 1;
      await job.go();
      state.failures = 0;
    } catch (error) {
      state.failures += 1;
      if (state.failures >= GIVE_UP_AFTER) {
        state.stopped = `${state.failures} failures in a row; the last was: ${error.message}`;
        save();
        log(`Stopping: ${state.stopped}. Nothing more will be requested until someone looks at this.`);
        return;
      }
      const wait = random(...BACKOFF) * 2 ** (state.failures - 1);
      save();
      log(`Failed (${error.message}). Waiting ${minutes(wait)} before trying again.`);
      await sleep(wait);
      continue;
    }
    save();
    const gap = nextGap(state, requestsLeft - 1);
    log(`Got ${job.what}. Next request in ${minutes(gap)}.`);
    await sleep(gap);
  }
}

if (process.argv.includes('--status')) status();
else if (process.argv.includes('--verify')) verify();
else await run();
