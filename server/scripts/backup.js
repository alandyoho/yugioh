// Nightly backup of the game server, run on another computer (a Mac), which fetches from the server.
//
//   node scripts/backup.js run [--if-due]     fetch a copy now (--if-due: only if today has none)
//   node scripts/backup.js list               the copies kept, and how the last run went
//   node scripts/backup.js restore <copy|latest> <new folder>   make a data folder from a copy
//   node scripts/backup.js accept             the newest copy is right, though far smaller
//   node scripts/backup.js install            run it every night from now on (macOS)
//   node scripts/backup.js uninstall
//
// Settings: YUGIOH_SERVER=user@host (needed for run and install), YUGIOH_SERVER_DIR (default
// yugioh-server), YUGIOH_BACKUPS (default ~/Backups/yugioh), YUGIOH_BACKUP_STATE (the log, the lock
// and when the owner was last told; default ~/Library/Application Support/yugioh-backup).
//
// A copy is a folder named after when it was made: yugioh.sqlite (accounts, decks, duels), uploads/
// (pictures) and manifest.json (what's in it, with a checksum for each file). A copy is never
// changed or replaced, only removed when it's old. Not in it, because they can be made again: the
// card library, app updates and logs. Not in it either: the keys and passwords beside the database
// (apns.json, *.p8, mail.json, bot-account.json); a restored server runs without them, with
// notifications and emails off.
//
// Only Node's own modules, so the installed copy of this file stands alone.
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOUR = 60 * 60 * 1000;
// The day turns at 4 in the morning: a copy made at 1 AM is the evening's.
const DAY_STARTS = 4;
export const KEEP = { days: 14, weeks: 8, months: 12 };
// Nobody is told about one missed night (the Mac was away from home), only about this long without a copy.
const WORRY_AFTER = 48 * HOUR;
const COPY_RE = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})$/;

const two = (n) => String(n).padStart(2, '0');
const date = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export function dayOf(now) {
  const d = new Date(now);
  d.setHours(d.getHours() - DAY_STARTS);
  return date(d);
}
export const nameOf = (now) => { const d = new Date(now); return `${date(d)}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`; };
const timeOf = (name) => { const [, day, h, m, s] = COPY_RE.exec(name); return new Date(`${day}T${h}:${m}:${s}`).getTime(); };
const dayOfCopy = (name) => dayOf(timeOf(name));

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const filesIn = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
// Whole or not at all: written beside, then put in place.
function writeWhole(file, text) {
  const part = `${file}.${process.pid}.part`;
  const fd = fs.openSync(part, 'w', 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(part, file);
}

// The finished copies, oldest first: [{ name, manifest }]. A folder without a manifest isn't one.
// Ones from the future (the clock was wrong when they were made) are marked, and count for nothing.
export function copiesIn(dest, now = Date.now()) {
  if (!fs.existsSync(dest)) return [];
  return fs.readdirSync(dest).filter((n) => COPY_RE.test(n)).sort()
    .map((name) => ({ name, manifest: readJson(path.join(dest, name, 'manifest.json')) }))
    .filter((c) => c.manifest && c.manifest.counts)
    .map((c) => ({ ...c, ...(timeOf(c.name) > now + 2 * HOUR ? { future: true } : {}) }));
}
const past = (dest, now) => copiesIn(dest, now).filter((c) => !c.future);

// Which copies to keep: the last one of each of the latest 14 days that have one, the first of each
// week for 8 weeks and of each month for 12 months. Counted in copies, not by the calendar: after a
// month away nothing is lost.
export function toKeep(names, keep = KEEP) {
  const sorted = [...names].sort();
  const lastN = (list, n) => (n > 0 ? list.slice(-n) : []);
  const group = (groupOf, last) => {
    const groups = new Map();
    for (const name of sorted) if (last || !groups.has(groupOf(name))) groups.set(groupOf(name), name);
    return [...groups.values()];
  };
  const weekOf = (name) => Math.floor((Date.parse(`${dayOfCopy(name)}T12:00:00Z`) / (24 * HOUR) + 3) / 7);
  return new Set([
    ...lastN(group(dayOfCopy, true), keep.days),
    ...lastN(group(weekOf), keep.weeks),
    ...lastN(group((name) => dayOfCopy(name).slice(0, 7)), keep.months),
  ]);
}

// What a database holds, after checking that it's whole. Throws if it isn't, or if it's empty.
export async function inspect(file) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const verdict = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check).join('; ');
    if (verdict !== 'ok') throw new Error(`The database copy is damaged: ${verdict.slice(0, 200)}`);
    const count = (sql) => db.prepare(sql).get().n;
    const counts = {
      accounts: count('SELECT count(*) n FROM accounts'),
      documents: count('SELECT count(*) n FROM documents'),
      players: count("SELECT count(*) n FROM documents WHERE collection = 'users'"),
      decks: count("SELECT count(*) n FROM documents WHERE collection = 'decks'"),
    };
    if (!counts.accounts || !counts.players) throw new Error('The database copy has no players in it');
    return counts;
  } finally {
    db.close();
  }
}

// Makes a copy. getDatabase(file) saves the database there and returns its sha256 as the server
// worked it out. getUploads(dir) makes dir the same as the server's pictures, putting a changed one
// in place as a new file (never writing into it: earlier copies share it), and returns what it
// couldn't fetch, if anything.
export async function makeBackup({ dest, getDatabase, getUploads, now = Date.now(), keep = KEEP }) {
  fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
  fs.chmodSync(dest, 0o700);
  const name = nameOf(now);
  const before = past(dest, now).filter((c) => c.name !== name);
  const part = path.join(dest, `.making-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(part, { mode: 0o700 });
  try {
    // The database first: every picture it names is then there to fetch.
    const file = path.join(part, 'yugioh.sqlite');
    const expected = await getDatabase(file);
    const got = sha256(file);
    if (got !== expected) throw new Error('The database copy arrived changed or cut short');
    const fd = fs.openSync(file, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    const counts = await inspect(file);

    const pool = path.join(dest, '.uploads');
    fs.mkdirSync(pool, { recursive: true, mode: 0o700 });
    // What's waiting there from a run that was cut off is in no manifest, so nothing says it's whole:
    // only the files of the last copy are kept, the rest is fetched.
    const last = before.at(-1);
    const inode = (f) => { try { return fs.statSync(f).ino; } catch { return null; } };
    const inLast = (n) => !!last && inode(path.join(pool, n)) === inode(path.join(dest, last.name, 'uploads', n));
    for (const n of filesIn(pool)) if (!inLast(n)) fs.rmSync(path.join(pool, n), { force: true });
    let missed = await getUploads(pool);
    const hashes = () => Object.fromEntries(filesIn(pool).map((n) => [n, sha256(path.join(pool, n))]));
    let uploads = hashes();
    // The same file as in the last copy, but not what was saved then: damaged on this disk. Again, from the server.
    const damaged = Object.keys(uploads).filter((n) => inLast(n) && last.manifest.uploads[n] !== uploads[n]);
    if (damaged.length) {
      for (const n of damaged) fs.rmSync(path.join(pool, n));
      missed = await getUploads(pool);
      uploads = hashes();
    }
    fs.mkdirSync(path.join(part, 'uploads'), { mode: 0o700 });
    for (const n of Object.keys(uploads)) fs.linkSync(path.join(pool, n), path.join(part, 'uploads', n));

    // Far less than the last copy that was right. It's kept, but until someone says that it's right
    // ("accept") or a full one comes again, nothing is removed.
    const sizes = { ...counts, uploads: Object.keys(uploads).length };
    const good = before.filter((c) => !c.manifest.shrunk).at(-1);
    const goodSizes = good && { ...good.manifest.counts, uploads: Object.keys(good.manifest.uploads).length };
    const shrunk = !!good && ['accounts', 'players', 'decks', 'uploads'].some((k) => sizes[k] < goodSizes[k] / 2);
    const manifest = { at: new Date(now).toISOString(), sha256: got, counts, ...(shrunk ? { shrunk: { since: good.name, from: goodSizes } } : {}), ...(missed ? { missed } : {}), uploads };
    writeWhole(path.join(part, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
    fs.renameSync(part, path.join(dest, name));

    // The copy is saved by now: an old one that can't be removed is worth saying, not worth failing for.
    const removed = [];
    const notRemoved = [];
    if (!shrunk) {
      const all = past(dest, now);
      const small = all.filter((c) => c.manifest.shrunk).map((c) => c.name);
      const kept = new Set([...toKeep(all.filter((c) => !c.manifest.shrunk).map((c) => c.name), keep), ...(keep.days > 0 ? small.slice(-keep.days) : []), name]);
      for (const c of all) if (!kept.has(c.name)) {
        // Out of the list first, so a removal that's cut off leaves no half copy that looks whole.
        const going = path.join(dest, `.removing-${c.name}`);
        try { fs.renameSync(path.join(dest, c.name), going); fs.rmSync(going, { recursive: true }); removed.push(c.name); } catch { notRemoved.push(c.name); }
      }
    }
    return { name, manifest, removed, notRemoved, damaged };
  } finally {
    fs.rmSync(part, { recursive: true, force: true });
  }
}

// A data folder for the server (DATA_DIR) from a copy. Only into an empty or new folder.
export async function restore({ dest, copy, to, now = Date.now() }) {
  const all = copiesIn(dest, now);
  let pick = all.find((c) => c.name === copy);
  if (copy === 'latest') {
    pick = all.filter((c) => !c.future).at(-1);
    if (pick && pick.manifest.shrunk) throw new Error(`The newest copy, ${pick.name}, has far less in it than ${pick.manifest.shrunk.since}. Say which one you want by its name.`);
  }
  if (!pick) throw new Error(`No copy called ${copy}. There are: ${all.map((c) => c.name).join(', ') || 'none'}`);
  if (fs.existsSync(to) && fs.readdirSync(to).length) throw new Error(`${to} isn't empty. Restore into a new folder.`);
  const from = path.join(dest, pick.name);
  if (sha256(path.join(from, 'yugioh.sqlite')) !== pick.manifest.sha256) throw new Error(`The database in ${pick.name} isn't what was saved. Use another copy.`);
  fs.mkdirSync(path.join(to, 'uploads'), { recursive: true, mode: 0o700 });
  fs.copyFileSync(path.join(from, 'yugioh.sqlite'), path.join(to, 'yugioh.sqlite'));
  // Copies, not links: a server running on them may write. A picture that isn't what was saved is
  // left out and named; it's no reason to do without the rest.
  const bad = [];
  for (const [n, hash] of Object.entries(pick.manifest.uploads)) {
    const file = path.join(from, 'uploads', n);
    if (!fs.existsSync(file) || sha256(file) !== hash) bad.push(n);
    else fs.copyFileSync(file, path.join(to, 'uploads', n));
  }
  return { name: pick.name, counts: await inspect(path.join(to, 'yugioh.sqlite')), uploads: Object.keys(pick.manifest.uploads).length - bad.length, bad };
}

// The newest copy is right, though far smaller than the ones before: from now on it's the measure,
// and the small ones just before it are ordinary copies too.
export function accept(dest, now = Date.now()) {
  const all = past(dest, now);
  const newest = all.at(-1);
  if (!newest || !newest.manifest.shrunk) return null;
  // The newest last: cut off half way, it's still to be accepted.
  for (const c of all) {
    const { shrunk, ...manifest } = c.manifest;
    if (shrunk && shrunk.since === newest.manifest.shrunk.since) writeWhole(path.join(dest, c.name, 'manifest.json'), `${JSON.stringify({ ...manifest, accepted: shrunk }, null, 1)}\n`);
  }
  return newest.name;
}

// ---- fetching over SSH ----
const SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=15', '-o', 'StrictHostKeyChecking=yes'];
// The line that says what went wrong, out of all that a program wrote.
export function reason(stderr, status) {
  const lines = String(stderr || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^sha256 |^Node\.js v|^at /.test(l));
  return lines.find((l) => /error|denied|no space|no such|refused|timed out|unreachable|not known|malformed/i.test(l)) || lines.at(-1) || `exit ${status}`;
}
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

function fromServer({ server, dir, pause, say }) {
  // ssh gives 255 when it couldn't connect. The network can take a moment after the Mac wakes.
  const attempt = async (what, run, fine = [0]) => {
    for (let tries = 1; ; tries++) {
      const r = run();
      if (r.error) throw new Error(`${what}: ${r.error.message}`);
      if (fine.includes(r.status)) return r;
      if (r.stderr) for (const line of r.stderr.trim().split('\n').slice(-20)) say(`  ${line}`);
      if (r.status !== 255 || tries === 4) throw new Error(`${what}: ${reason(r.stderr, r.status)}`);
      await sleep(pause);
    }
  };
  return {
    async getDatabase(file) {
      // SQLite makes the copy itself, so it's whole even while people are playing. Read only: if
      // the database isn't there, one mustn't be made.
      const script = `set -e; cd '${dir}/data'; export PATH="$HOME/.local/opt/node/bin:$PATH"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; export T; `
        + `node --no-warnings -e 'const {DatabaseSync}=require("node:sqlite");try{const db=new DatabaseSync("yugioh.sqlite",{readOnly:true});db.exec("PRAGMA busy_timeout=20000");db.prepare("VACUUM INTO ?").run(process.env.T+"/copy")}catch(e){console.error("Database error: "+e.message);process.exit(1)}'; `
        + 'echo "sha256 $(sha256sum < "$T/copy" | cut -d" " -f1)" >&2; cat "$T/copy"';
      const r = await attempt("Couldn't fetch the database", () => {
        const out = fs.openSync(file, 'w', 0o600);
        try { return spawnSync('ssh', [...SSH, server, script], { stdio: ['ignore', out, 'pipe'], timeout: 10 * 60 * 1000, encoding: 'utf8' }); } finally { fs.closeSync(out); }
      });
      const sum = /^sha256 ([0-9a-f]{64})$/m.exec(r.stderr);
      if (!sum) throw new Error("The server didn't say what the database copy should be");
      return sum[1];
    },
    async getUploads(pool) {
      // 23 and 24: some files couldn't be read, or went away meanwhile. The rest is there, and the
      // database is worth keeping without them.
      const r = await attempt("Couldn't fetch the pictures", () => spawnSync('rsync', ['-rt', '--delete', '--exclude', '*.part', '-e', `ssh ${SSH.join(' ')}`, `${server}:${dir}/data/uploads/`, `${pool}/`], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 30 * 60 * 1000, encoding: 'utf8' }), [0, 23, 24]);
      if (r.status) return reason(r.stderr, r.status);
      // Names that differ only in capitals are one file on a Mac's disk, so one of them is missing.
      const twins = await attempt("Couldn't list the pictures", () => spawnSync('ssh', [...SSH, server, `ls -A '${dir}/data/uploads' | tr A-Z a-z | sort | uniq -d`], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60 * 1000, encoding: 'utf8' }));
      return twins.stdout.trim() ? `names that differ only in capitals: ${twins.stdout.trim().split('\n').slice(0, 5).join(', ')}` : null;
    },
  };
}

// ---- running it every night (macOS) ----
const LABEL = 'local.yugioh-backup';
const plistFile = () => path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const xml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
// Looks every hour and does nothing when the day has a copy. By the clock, not by an interval:
// launchd makes up for a time missed asleep when the Mac wakes, but skips a missed interval.
export function plist({ node, script, env, log }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${[node, script, 'run', '--if-due'].map((s) => `    <string>${xml(s)}</string>`).join('\n')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(env).map(([k, v]) => `    <key>${xml(k)}</key>\n    <string>${xml(v)}</string>`).join('\n')}
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Minute</key>
    <integer>17</integer>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>ProcessType</key>
  <string>Background</string>
  <key>StandardOutPath</key>
  <string>${xml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(log)}</string>
</dict>
</plist>
`;
}

// A notification on the Mac. Returns why it couldn't be shown, or null.
function tell(message) {
  const r = spawnSync('osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title "Yu-Gi-Oh backup"', '-e', 'end run', message.slice(0, 220)], { timeout: 10000, encoding: 'utf8' });
  return r.error ? r.error.message : r.status ? reason(r.stderr, r.status) : null;
}

// One at a time. A lock is left over from a run that was cut off if its process is gone, or if it's
// older than any run can take (the number may be another program's by now).
export function takeLock(file, now = Date.now(), alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }) {
  if (fs.existsSync(file)) {
    const holder = Number(fs.readFileSync(file, 'utf8'));
    if (holder > 0 && Math.abs(now - fs.statSync(file).mtimeMs) < 2 * HOUR && alive(holder)) return false;
    fs.rmSync(file, { force: true });
  }
  // Only "someone was quicker" means that it's taken. A full disk must not look like that.
  try { fs.writeFileSync(file, String(process.pid), { flag: 'wx' }); return true; } catch (err) { if (err.code === 'EEXIST') return false; throw err; }
}

// What there is to say about a saved copy: [kind, message], or null.
function aboutCopy({ manifest: m }) {
  if (m.shrunk) return ['small', `The newest copy has far less in it than the one from ${m.shrunk.since.slice(0, 10)}. Older copies are kept until you check.`];
  if (m.missed) return ['pictures', `Saved, but some pictures couldn't be fetched: ${m.missed}`];
  return null;
}

async function run({ dest, state, server, dir, pause, ifDue, now = Date.now() }) {
  const say = (line) => console.log(`${new Date().toISOString()} ${line}`);
  const statusFile = path.join(state, 'status.json');
  const status = { told: {}, ...readJson(statusFile) };
  let locked = false;
  let worry = null;
  let newest = null;
  let code = 0;
  try {
    fs.mkdirSync(state, { recursive: true, mode: 0o700 });
    newest = past(dest, now).at(-1);
    if (ifDue && newest && dayOfCopy(newest.name) === dayOf(now)) {
      // Nothing to fetch, but what there was to say may not have been shown yet.
      worry = aboutCopy(newest) || status.leftover || null;
      if (!worry || !untold(status, worry, now)) return 0;
    } else {
      locked = takeLock(path.join(state, 'lock'), now);
      if (!locked) { say('Already running'); return 0; }
      fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
      // From runs that were cut off. One that can't be removed doesn't stand in the way of a new copy.
      const stuck = [];
      for (const n of fs.readdirSync(dest)) if (/^\.(making|removing)-/.test(n)) try { fs.rmSync(path.join(dest, n), { recursive: true, force: true }); } catch { stuck.push(n); }
      const made = await makeBackup({ dest, ...fromServer({ server, dir, pause, say }), now });
      newest = made;
      const c = made.manifest.counts;
      say(`Saved ${made.name}: ${c.accounts} accounts, ${c.decks} decks, ${c.documents} documents, ${Object.keys(made.manifest.uploads).length} files${made.removed.length ? `; removed ${made.removed.join(', ')}` : ''}`);
      if (made.damaged.length) say(`Fetched again, they were damaged here: ${made.damaged.join(', ')}`);
      stuck.push(...made.notRemoved);
      if (stuck.length) say(`Couldn't remove: ${stuck.join(', ')}`);
      status.leftover = stuck.length ? ['leftover', `Saved, but ${stuck.length} old ${stuck.length === 1 ? 'copy' : 'copies'} couldn't be removed from ${dest}.`] : null;
      status.lastError = null;
      worry = aboutCopy(made) || status.leftover;
    }
  } catch (err) {
    say(`No copy: ${err.message}`);
    code = 1;
    status.lastError = err.message;
    // With the folder out of reach, what was known before. A time still to come doesn't count.
    const lastGood = newest ? timeOf(newest.name) : status.lastGood <= now ? status.lastGood : 0;
    if (now - lastGood >= WORRY_AFTER) worry = ['none', `${lastGood ? `No backup for ${Math.floor((now - lastGood) / (24 * HOUR))} days` : 'There is no backup yet'}. ${err.message}`];
    else if (newest) worry = aboutCopy(newest);
  } finally {
    if (locked) fs.rmSync(path.join(state, 'lock'), { force: true });
  }
  if (newest) status.lastGood = timeOf(newest.name);
  if (worry) {
    say(`WARNING: ${worry[1]}`);
    if (untold(status, worry, now)) {
      const failed = tell(worry[1]);
      if (failed) say(`Couldn't show a notification: ${failed}`); else status.told = { ...status.told, [worry[0]]: now };
    }
  }
  try { writeWhole(statusFile, JSON.stringify(status)); } catch (err) { say(`Couldn't save how it went: ${err.message}`); }
  return code;
}
// Each kind of problem is said at most once a day, and only a notification that was shown counts.
function untold(status, [kind], now) { return Math.abs(now - ((status.told || {})[kind] || 0)) >= 23 * HOUR; }

async function main([command, ...args]) {
  process.umask(0o077);
  const env = process.env;
  const dest = path.resolve(env.YUGIOH_BACKUPS || path.join(os.homedir(), 'Backups', 'yugioh'));
  const state = path.resolve(env.YUGIOH_BACKUP_STATE || path.join(os.homedir(), 'Library', 'Application Support', 'yugioh-backup'));
  const server = env.YUGIOH_SERVER || '';
  const dir = env.YUGIOH_SERVER_DIR || 'yugioh-server';
  if (command === 'run' || command === 'install') {
    if (!/^[\w.-]+@[\w.-]+$/.test(server)) throw new Error('Set YUGIOH_SERVER=user@host');
    if (!/^[\w./-]+$/.test(dir)) throw new Error('YUGIOH_SERVER_DIR has characters it can\'t have');
  }

  if (command === 'run') {
    process.exitCode = await run({ dest, state, server, dir, pause: Number(env.YUGIOH_BACKUP_PAUSE ?? 20) * 1000, ifDue: args.includes('--if-due') });
  } else if (command === 'list') {
    const all = copiesIn(dest);
    for (const { name, manifest: m, future } of all) console.log(`${name}  ${m.counts.accounts} accounts, ${m.counts.decks} decks, ${Object.keys(m.uploads).length} files${m.shrunk ? '  FAR LESS than before' : ''}${m.missed ? '  some pictures missing' : ''}${future ? '  dated in the future' : ''}`);
    const newest = all.filter((c) => !c.future).at(-1);
    const status = readJson(path.join(state, 'status.json'));
    console.log(newest ? `The newest is ${Math.round((Date.now() - timeOf(newest.name)) / HOUR)} hours old.` : 'There are no copies.');
    for (const line of [newest && (aboutCopy(newest) || [])[1], status && (status.leftover || [])[1], status && status.lastError && `The last run made no copy: ${status.lastError}`]) if (line) console.log(line);
    if (!newest || Date.now() - timeOf(newest.name) >= WORRY_AFTER) { console.log('That is too old.'); process.exitCode = 1; }
  } else if (command === 'restore') {
    const [copy, to] = args;
    if (!copy || !to) throw new Error('restore <copy|latest> <new folder>');
    const r = await restore({ dest, copy, to: path.resolve(to) });
    console.log(`Restored ${r.name} into ${path.resolve(to)}: ${r.counts.accounts} accounts, ${r.counts.decks} decks, ${r.uploads} files`);
    if (r.bad.length) { console.log(`Left out, they aren't what was saved: ${r.bad.join(', ')}`); process.exitCode = 1; }
  } else if (command === 'accept') {
    const name = accept(dest);
    console.log(name ? `${name} is the measure from now on.` : 'The newest copy is already taken as right.');
  } else if (command === 'install') {
    if (process.platform !== 'darwin') throw new Error('install is for macOS; elsewhere run "run --if-due" from cron');
    fs.mkdirSync(state, { recursive: true });
    fs.mkdirSync(path.dirname(plistFile()), { recursive: true });
    // Its own copy, so switching branches in the repository doesn't change what runs at night.
    const script = path.join(state, 'backup.mjs');
    writeWhole(script, fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'));
    // Homebrew's link, which stays the same when Node is updated.
    const node = ['/opt/homebrew/bin/node', '/usr/local/bin/node'].find((f) => fs.existsSync(f)) || process.execPath;
    const log = path.join(state, 'backup.log');
    writeWhole(plistFile(), plist({ node, script, log, env: { YUGIOH_SERVER: server, YUGIOH_SERVER_DIR: dir, YUGIOH_BACKUPS: dest, YUGIOH_BACKUP_STATE: state } }));
    spawnSync('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`]);
    execFileSync('launchctl', ['bootstrap', `gui/${process.getuid()}`, plistFile()]);
    const failed = tell('The nightly backup is on. Problems will show up like this.');
    console.log(`On. Copies go to ${dest}; the log is ${log}`);
    console.log(failed ? `Notifications don't work, so problems will only be in the log: ${failed}` : 'You should see a notification now. If not, allow them for Script Editor in System Settings > Notifications.');
  } else if (command === 'uninstall') {
    spawnSync('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`]);
    fs.rmSync(plistFile(), { force: true });
    console.log(`Off. The copies in ${dest} are still there.`);
  } else {
    throw new Error('run [--if-due] | list | restore <copy|latest> <new folder> | accept | install | uninstall');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
}
