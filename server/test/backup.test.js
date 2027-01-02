import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/db.js';
import { createServer } from '../src/server.js';
import { createInvites } from '../src/invites.js';
import { accept, copiesIn, dayOf, inspect, makeBackup, nameOf, plist, reason, restore, takeLock, toKeep } from '../scripts/backup.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
const sum = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const at = (day, hour = 12) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).getTime();
const names = (dest, now = at('2099-01-01')) => copiesIn(dest, now).map((c) => c.name);
const HOUR = 60 * 60 * 1000;

// A server's data folder with some players, and the two ways to fetch from it.
async function source(players = 4, dir = temp()) {
  const app = createServer({ dataDir: dir, log: { error() {}, log() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  for (let i = 0; i < players; i++) {
    const email = `p${i}@example.test`;
    const res = await fetch(`http://127.0.0.1:${port}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'secret123', inviteCode: createInvites(app.db).create('t') }) });
    assert.equal(res.status, 201); await res.json();
    app.db.putDocument('users', `player${i}`, { username: `player${i}`, email, decks: ['Main'] });
    app.db.putDocument('decks', `player${i}-Main`, { mainDeck: [i] });
  }
  app.server.closeAllConnections();
  await app.close();
  const uploads = path.join(dir, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  fs.writeFileSync(path.join(uploads, 'a.png'), 'picture a');
  return {
    dir,
    uploads,
    async getDatabase(file) { const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(path.join(dir, 'yugioh.sqlite')); db.prepare('VACUUM INTO ?').run(file); db.close(); return sum(file); },
    // As rsync does: a changed file is a new one, put in the old one's place; one that's gone goes.
    async getUploads(pool) {
      const there = fs.readdirSync(uploads);
      for (const n of fs.readdirSync(pool)) if (!there.includes(n)) fs.rmSync(path.join(pool, n));
      for (const n of there) { const to = path.join(pool, n); const s = fs.statSync(path.join(uploads, n)); if (fs.existsSync(to) && fs.statSync(to).size === s.size && Math.abs(fs.statSync(to).mtimeMs - s.mtimeMs) < 5) continue; fs.copyFileSync(path.join(uploads, n), `${to}.tmp`); fs.utimesSync(`${to}.tmp`, s.atime, s.mtime); fs.renameSync(`${to}.tmp`, to); }
      return null;
    },
  };
}

test('a copy restores to a server that works, with everyone in it', async () => {
  const src = await source();
  const dest = path.join(temp(), 'copies');
  const { name, manifest } = await makeBackup({ dest, ...src, now: at('2027-01-05') });
  assert.deepEqual([name, manifest.counts.accounts, manifest.counts.players, manifest.counts.decks, Object.keys(manifest.uploads)], ['2027-01-05_120000', 4, 4, 4, ['a.png']]);
  assert.equal(fs.statSync(dest).mode & 0o777, 0o700, 'for this user only');
  assert.deepEqual(fs.readdirSync(dest).sort(), ['.uploads', name], 'nothing half made is left');

  const to = path.join(temp(), 'data');
  const back = await restore({ dest, copy: 'latest', to, now: at('2027-01-05') });
  assert.deepEqual([back.name, back.uploads, back.bad], [name, 1, []]);
  const app = createServer({ dataDir: to, log: { error() {}, log() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  try {
    const login = await fetch(`http://127.0.0.1:${port}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'p2@example.test', password: 'secret123' }) });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const deck = await (await fetch(`http://127.0.0.1:${port}/db/decks/player2-Main`, { headers: { Authorization: `Bearer ${token}` } })).json();
    assert.deepEqual(deck.data, { mainDeck: [2] });
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/files/a.png`)).text(), 'picture a');
  } finally { app.server.closeAllConnections(); await app.close(); }
  assert.equal(sum(path.join(dest, name, 'yugioh.sqlite')), manifest.sha256, "running on it didn't touch the copy");
});

test('each copy keeps its own pictures, also when one is replaced or removed later', async () => {
  const src = await source(1);
  const dest = temp();
  for (const n of ['b.png', 'c.png']) fs.writeFileSync(path.join(src.uploads, n), n);
  await makeBackup({ dest, ...src, now: at('2027-01-05') });
  fs.writeFileSync(path.join(src.uploads, 'a.png'), 'picture a, changed');
  fs.rmSync(path.join(src.uploads, 'b.png'));
  await makeBackup({ dest, ...src, now: at('2027-01-06') });
  const read = (copy, n) => fs.readFileSync(path.join(dest, copy, 'uploads', n), 'utf8');
  assert.deepEqual(['a.png', 'b.png', 'c.png'].map((n) => read('2027-01-05_120000', n)), ['picture a', 'b.png', 'c.png']);
  assert.equal(read('2027-01-06_120000', 'a.png'), 'picture a, changed');
  assert.ok(!fs.existsSync(path.join(dest, '2027-01-06_120000', 'uploads', 'b.png')), 'gone from the server, gone from new copies');
});

test('a picture damaged on this disk is noticed: fetched again, and named when restoring', async () => {
  const src = await source(1);
  const dest = temp();
  await makeBackup({ dest, ...src, now: at('2027-01-05') });
  const shared = path.join(dest, '2027-01-05_120000', 'uploads', 'a.png');
  const { atime, mtime } = fs.statSync(shared);
  fs.writeFileSync(shared, 'pXcture a'); fs.utimesSync(shared, atime, mtime);
  const next = await makeBackup({ dest, ...src, now: at('2027-01-06') });
  assert.deepEqual(next.damaged, ['a.png']);
  const good = await restore({ dest, copy: 'latest', to: path.join(temp(), 'x'), now: at('2027-01-06') });
  assert.deepEqual([good.uploads, good.bad], [1, []]);
  assert.equal(fs.readFileSync(path.join(dest, '2027-01-06_120000', 'uploads', 'a.png'), 'utf8'), 'picture a');
  const old = await restore({ dest, copy: '2027-01-05_120000', to: path.join(temp(), 'x') });
  assert.deepEqual([old.uploads, old.bad, old.counts.accounts], [0, ['a.png'], 1], 'the rest is restored');
});

test('a bad copy is refused and leaves the ones before alone', async () => {
  const src = await source(2);
  const dest = temp();
  await makeBackup({ dest, ...src, now: at('2027-01-05') });
  const before = sum(path.join(dest, '2027-01-05_120000', 'yugioh.sqlite'));
  const bad = (getDatabase, why) => assert.rejects(makeBackup({ dest, ...src, getDatabase, now: at('2027-01-06') }), why);
  await bad(async (f) => { const s = await src.getDatabase(f); fs.truncateSync(f, 5000); return s; }, /changed or cut short/);
  await bad(async (f) => { await src.getDatabase(f); const size = fs.statSync(f).size; const fd = fs.openSync(f, 'r+'); fs.writeSync(fd, crypto.randomBytes(size - 4096), 0, size - 4096, 4096); fs.closeSync(fd); return sum(f); }, /damaged|malformed|not a database/);
  // Damage where nobody looks at once: in a table that isn't counted.
  await bad(async (f) => {
    await src.getDatabase(f);
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(f); const page = db.prepare("SELECT rootpage FROM sqlite_master WHERE name = 'sessions'").get().rootpage; const size = db.prepare('PRAGMA page_size').get().page_size; db.close();
    const fd = fs.openSync(f, 'r+'); fs.writeSync(fd, Buffer.alloc(size - 100, 0xee), 0, size - 100, (page - 1) * size + 100); fs.closeSync(fd);
    return sum(f);
  }, /damaged|malformed/);
  await bad(async (f) => { openDatabase(f).raw.close(); return sum(f); }, /no players/);
  await bad(async () => { throw new Error('no route to host'); }, /no route/);
  await assert.rejects(makeBackup({ dest, ...src, getUploads() { throw new Error('pictures'); }, now: at('2027-01-06') }), /pictures/);
  assert.deepEqual(fs.readdirSync(dest).sort(), ['.uploads', '2027-01-05_120000']);
  assert.equal(sum(path.join(dest, '2027-01-05_120000', 'yugioh.sqlite')), before);
});

test('far fewer players than before: nothing is removed or replaced until someone says it is right', async () => {
  const full = await source(5);
  const wiped = await source(2);
  const dest = temp();
  const keep = { days: 2, weeks: 0, months: 0 };
  const go = (src, day, hour) => makeBackup({ dest, ...src, now: at(day, hour), keep });
  await go(full, '2027-01-04');
  await go(full, '2027-01-05', 9);
  // The same day, and night after night.
  for (const [day, hour] of [['2027-01-05', 21], ['2027-01-06'], ['2027-01-07'], ['2027-01-08']]) {
    const { manifest, removed } = await go(wiped, day, hour);
    assert.equal(manifest.shrunk.since, '2027-01-05_090000', day);
    assert.deepEqual(removed, []);
  }
  assert.equal(names(dest).length, 6);
  await assert.rejects(restore({ dest, copy: 'latest', to: path.join(temp(), 'x'), now: at('2027-01-08') }), /far less in it than 2027-01-05_090000/);
  assert.equal((await restore({ dest, copy: '2027-01-05_090000', to: path.join(temp(), 'x') })).counts.accounts, 5);

  // Everyone is back: tidied again, and the small ones don't push out the full ones.
  const back = await go(full, '2027-01-09');
  assert.equal(back.manifest.shrunk, undefined);
  assert.deepEqual(names(dest), ['2027-01-05_090000', '2027-01-07_120000', '2027-01-08_120000', '2027-01-09_120000']);

  // Or it is right.
  assert.equal(accept(dest, at('2027-01-09')), null, 'nothing to accept');
  await go(wiped, '2027-01-10');
  assert.equal(accept(dest, at('2027-01-10')), '2027-01-10_120000');
  await go(wiped, '2027-01-11');
  assert.ok(copiesIn(dest, at('2027-01-11')).filter((c) => c.name >= '2027-01-10').every((c) => !c.manifest.shrunk));
  // After many small nights, accepting makes them all ordinary.
  const two = temp();
  await makeBackup({ dest: two, ...full, now: at('2027-01-04') });
  for (const d of ['05', '06', '07']) await makeBackup({ dest: two, ...wiped, now: at(`2027-01-${d}`) });
  accept(two, at('2027-01-07'));
  assert.ok(copiesIn(two, at('2027-01-07')).every((c) => !c.manifest.shrunk));
  assert.equal((await restore({ dest, copy: 'latest', to: path.join(temp(), 'x'), now: at('2027-01-11') })).name, '2027-01-11_120000');
});

test("pictures gone from the server count as far less too", async () => {
  const src = await source(1);
  const dest = temp();
  for (const n of ['b', 'c', 'd']) fs.writeFileSync(path.join(src.uploads, n), n);
  await makeBackup({ dest, ...src, now: at('2027-01-05') });
  for (const n of ['b', 'c', 'd']) fs.rmSync(path.join(src.uploads, n));
  assert.ok((await makeBackup({ dest, ...src, now: at('2027-01-06') })).manifest.shrunk);
});

test('a copy dated in the future counts for nothing', async () => {
  const full = await source(4);
  const dest = temp();
  await makeBackup({ dest, ...full, now: at('2030-01-04') });
  const one = await source(1);
  const { manifest } = await makeBackup({ dest, ...one, now: at('2027-01-05'), keep: { days: 1, weeks: 0, months: 0 } });
  assert.equal(manifest.shrunk, undefined, "it isn't the measure");
  assert.equal((await restore({ dest, copy: 'latest', to: path.join(temp(), 'x'), now: at('2027-01-05') })).name, '2027-01-05_120000');
  assert.equal(names(dest).length, 2, 'and is left alone');
});

test('which copies are kept', () => {
  const all = Array.from({ length: 500 }, (_, i) => `${new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)}_120000`);
  const kept = [...toKeep(all)].sort();
  assert.deepEqual(kept.slice(-14), all.slice(-14));
  assert.ok(kept.length <= 14 + 8 + 12 && kept.length >= 24, String(kept.length));
  for (const n of kept.slice(0, -14)) assert.ok(new Date(`${n.slice(0, 10)}T12:00:00Z`).getUTCDay() === 1 || n.startsWith('-01_', 7), n);
  assert.ok(kept.includes('2026-06-01_120000') && !kept.includes('2026-05-01_120000'), 'a year back');
  let have = [];
  for (const n of all) { have.push(n); const k = toKeep(have); have = have.filter((x) => k.has(x)); }
  assert.deepEqual(have, kept, 'night after night it ends up the same');
  const far = ['2026-01-01_120000', '2026-01-02_120000', '2027-01-01_120000'];
  assert.deepEqual([...toKeep(far)].sort(), far, 'a long gap loses nothing');
  assert.deepEqual([...toKeep(['2027-01-05_090000', '2027-01-05_210000', '2027-01-06_030000', '2027-01-06_120000'], { days: 2, weeks: 0, months: 0 })].sort(), ['2027-01-06_030000', '2027-01-06_120000'], 'the last of each day, which turns at 4');
});

test('the day turns at 4 in the morning', () => {
  assert.equal(dayOf(at('2027-01-06', 3)), '2027-01-05');
  assert.equal(dayOf(at('2027-01-06', 4)), '2027-01-06');
  assert.equal(dayOf(at('2027-01-01', 1)), '2026-12-31');
});

test('restoring: never over something, never from a changed database', async () => {
  const src = await source(1);
  const dest = temp();
  await assert.rejects(restore({ dest, copy: 'latest', to: path.join(temp(), 'x') }), /No copy/);
  await makeBackup({ dest, ...src, now: at('2026-01-05') });
  await assert.rejects(restore({ dest, copy: '2026-01-04_120000', to: path.join(temp(), 'x') }), /No copy called 2026-01-04/);
  await assert.rejects(restore({ dest, copy: 'latest', to: src.dir }), /isn't empty/);
  fs.appendFileSync(path.join(dest, '2026-01-05_120000', 'yugioh.sqlite'), 'x');
  await assert.rejects(restore({ dest, copy: 'latest', to: path.join(temp(), 'x') }), /isn't what was saved/);
  await assert.rejects(inspect(path.join(dest, '2026-01-05_120000', 'manifest.json')));
});

test('one at a time, and a run that was cut off blocks nothing', () => {
  const lock = path.join(temp(), 'lock'), now = Date.now();
  assert.equal(takeLock(lock, now), true);
  assert.equal(takeLock(lock, now), false, 'still running');
  assert.equal(takeLock(lock, now, () => false), true, 'its process is gone');
  fs.utimesSync(lock, new Date(now + 300 * 24 * HOUR), new Date(now + 300 * 24 * HOUR));
  assert.equal(takeLock(lock, now), true, 'made when the clock was wrong');
  assert.equal(takeLock(lock, now + 3 * HOUR), true, 'too old to be a run, whoever has the number now');
  fs.writeFileSync(lock, '');
  assert.equal(takeLock(lock, now), true, 'cut off before the number was written');
  assert.throws(() => takeLock(path.join(path.dirname(lock), 'nowhere', 'lock')), /ENOENT/, "can't write isn't already running");
});

test('what went wrong, out of all that was written', () => {
  assert.equal(reason('node:internal\nError: database disk image is malformed\n    at Object (x)\n\nNode.js v24.1.0\n', 1), 'Error: database disk image is malformed');
  assert.equal(reason('Welcome\nlast words\n', 1), 'last words');
  assert.equal(reason('', 7), 'exit 7');
});

test('the nightly job: by the clock every hour, at login, and names are safe in it', () => {
  const text = plist({ node: '/n', script: '/A & B/<x>.mjs', env: { YUGIOH_SERVER: 'me@host' }, log: '/l' });
  assert.match(text, /<string>\/A &amp; B\/&lt;x&gt;\.mjs<\/string>\s*<string>run<\/string>\s*<string>--if-due<\/string>/);
  assert.match(text, /<key>StartCalendarInterval<\/key>\s*<dict>\s*<key>Minute<\/key>\s*<integer>17<\/integer>\s*<\/dict>/);
  assert.match(text, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.match(text, /<key>YUGIOH_SERVER<\/key>\s*<string>me@host<\/string>/);
});

// The whole command, with an "ssh" that runs what it's given on this computer, in a home of its own.
const noRsync = spawnSync('rsync', ['--version']).error && 'no rsync here';
async function rig(players = 3) {
  const root = temp();
  const home = path.join(root, 'home'), bin = path.join(root, 'bin');
  fs.mkdirSync(path.join(home, 'yugioh-server', 'data'), { recursive: true }); fs.mkdirSync(bin);
  const src = await source(players, path.join(home, 'yugioh-server', 'data'));
  const script = (n, text) => fs.writeFileSync(path.join(bin, n), `#!/bin/bash\n${text}\n`, { mode: 0o755 });
  script('ssh', `while [ "$1" = -o ] || [ "$1" = -l ]; do shift 2; done\n[ -e '${root}/down' ] && { echo "ssh: connect to host: No route to host" >&2; echo x >> '${root}/tries'; exit 255; }\nshift; cd '${home}'; export HOME='${home}'; echo "Welcome to the server" >&2; exec bash -c "$*"`);
  script('osascript', `[ -e '${root}/mute' ] && { echo "execution error: not allowed" >&2; exit 1; }\nfor last; do :; done; echo "$last" >> '${root}/told'`);
  const dest = path.join(root, 'my copies'), state = path.join(root, 'state');
  const lines = (f) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8').trim().split('\n') : []);
  const go = (args, env = {}) => { const r = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/backup.js', import.meta.url)), ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, YUGIOH_SERVER: 'me@host', YUGIOH_BACKUPS: dest, YUGIOH_BACKUP_STATE: state, YUGIOH_BACKUP_PAUSE: '0', ...env } }); return { code: r.status, out: r.stdout + r.stderr }; };
  const status = () => JSON.parse(fs.readFileSync(path.join(state, 'status.json'), 'utf8'));
  // As if the newest copy, and only that, were made that long ago.
  const age = (hours) => { const all = names(dest); for (const n of all.slice(0, -1)) fs.rmSync(path.join(dest, n), { recursive: true }); for (const n of all.slice(-1)) fs.renameSync(path.join(dest, n), path.join(dest, nameOf(Date.now() - hours * HOUR))); };
  return { root, src, dest, state, go, status, age, told: () => lines('told'), tries: () => lines('tries').length, flag: (n, on = true) => (on ? fs.writeFileSync(path.join(root, n), '') : fs.rmSync(path.join(root, n), { force: true })) };
}

test('a night: fetched once, kept private, and nothing left behind', { skip: noRsync }, async () => {
  const r = await rig();
  fs.writeFileSync(path.join(r.src.uploads, 'half.part'), 'x');
  const first = r.go(['run', '--if-due']);
  assert.equal(first.code, 0, first.out);
  assert.match(first.out, /3 accounts, 3 decks, \d+ documents, 1 files/);
  const [name] = names(r.dest);
  assert.deepEqual(fs.readdirSync(r.dest).sort(), ['.uploads', name]);
  assert.ok(!fs.existsSync(path.join(r.state, 'lock')));
  for (const f of ['', 'yugioh.sqlite', 'manifest.json', 'uploads']) assert.equal(fs.statSync(path.join(r.dest, name, f)).mode & 0o077, 0, `${f} is only for this user`);
  assert.deepEqual(r.go(['run', '--if-due']), { code: 0, out: '' }, 'today has one');
  assert.equal(names(r.dest).length, 1);
  // A folder with today's name and nothing in it isn't a copy.
  fs.rmSync(path.join(r.dest, name), { recursive: true }); fs.mkdirSync(path.join(r.dest, name));
  await new Promise((s) => { setTimeout(s, 1100); });
  r.go(['run', '--if-due']);
  assert.equal(names(r.dest).length, 1);

  // The next day: a changed picture is new, the earlier copy has the old one, and what a killed run left goes.
  r.age(30);
  const [old] = names(r.dest);
  fs.writeFileSync(path.join(r.src.uploads, 'a.png'), 'changed!!');
  fs.writeFileSync(path.join(r.dest, '.uploads', '.a.png.AbCdEf1234'), 'half');
  fs.mkdirSync(path.join(r.dest, '.making-1-x'));
  assert.equal(r.go(['run', '--if-due']).code, 0);
  const fresh = names(r.dest).at(-1);
  assert.notEqual(fresh, old);
  assert.equal(fs.readFileSync(path.join(r.dest, old, 'uploads', 'a.png'), 'utf8'), 'picture a');
  assert.equal(fs.readFileSync(path.join(r.dest, fresh, 'uploads', 'a.png'), 'utf8'), 'changed!!');
  assert.deepEqual(fs.readdirSync(path.join(r.dest, fresh, 'uploads')), ['a.png']);
  assert.ok(!fs.existsSync(path.join(r.dest, '.making-1-x')));
  assert.deepEqual(r.told(), []);
  const list = r.go(['list']);
  assert.equal(list.code, 0);
  assert.match(list.out, /The newest is 0 hours old/);
  const to = path.join(r.root, 'back');
  assert.match(r.go(['restore', 'latest', to]).out, /3 accounts, 3 decks, 1 files/);
});

test('no copy for two days is said once a day, whatever the reason', { skip: noRsync }, async () => {
  const r = await rig(1);
  r.go(['run']);
  r.flag('down');
  r.age(40);
  assert.equal(r.go(['run', '--if-due']).code, 1);
  assert.equal(r.tries(), 4, 'tried again: the network may be waking up');
  assert.deepEqual(r.told(), [], 'one missed night is nothing');
  assert.match(r.go(['list']).out, /The last run made no copy: .*No route to host/, 'but it can be seen');
  r.age(50);
  r.flag('mute');
  assert.match(r.go(['run', '--if-due']).out, /Couldn't show a notification: .*not allowed/);
  r.flag('mute', false);
  r.go(['run', '--if-due']); r.go(['run', '--if-due']);
  assert.equal(r.told().length, 1, "one that wasn't shown doesn't count, one that was does");
  assert.match(r.told()[0], /No backup for 2 days\. Couldn't fetch the database: ssh: connect to host: No route/);
  const list = r.go(['list']);
  assert.equal(list.code, 1);
  assert.match(list.out, /No route to host[\s\S]*too old/);
  // A damaged note of when it was told: told again, not never.
  fs.writeFileSync(path.join(r.state, 'status.json'), '{"last');
  r.go(['run', '--if-due']);
  assert.equal(r.told().length, 2);
  // Back again.
  r.flag('down', false);
  assert.equal(r.go(['run', '--if-due']).code, 0);
  assert.equal(r.status().lastError, null);
  assert.doesNotMatch(r.go(['list']).out, /No route|made no copy|too old/);

  // The clock was wrong once: a time still to come isn't the last copy.
  fs.rmSync(path.join(r.root, 'told')); r.flag('down');
  r.age(-300 * 24);
  fs.writeFileSync(path.join(r.state, 'status.json'), JSON.stringify({ lastGood: Date.now() + 300 * 24 * HOUR }));
  r.go(['run', '--if-due']);
  assert.match(r.told()[0] || '', /There is no backup yet/);
  r.flag('down', false);

  // Nowhere to write: also said, not taken for "already running".
  const blocked = path.join(r.root, 'a file'); fs.writeFileSync(blocked, '');
  for (const env of [{ YUGIOH_BACKUPS: path.join(blocked, 'x') }, { YUGIOH_BACKUP_STATE: path.join(blocked, 'x'), YUGIOH_BACKUPS: path.join(r.root, 'none yet') }]) {
    fs.rmSync(path.join(r.root, 'told')); fs.rmSync(path.join(r.state, 'status.json'), { force: true });
    const res = r.go(['run', '--if-due'], env);
    assert.equal(res.code, 1, res.out);
    assert.match(r.told()[0] || '', /There is no backup yet\. (ENOTDIR|ENOENT|EEXIST)/);
  }
});

test("a warning about a saved copy is shown sooner or later, and an old copy that won't go is no failure", { skip: noRsync }, async () => {
  const r = await rig(3);
  r.go(['run']);
  r.age(30);
  // Everyone's decks are gone, and the notification can't be shown at first.
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(r.src.dir, 'yugioh.sqlite')); db.exec("DELETE FROM documents WHERE collection = 'decks'"); db.close();
  r.flag('mute');
  assert.equal(r.go(['run', '--if-due']).code, 0);
  r.flag('mute', false);
  r.go(['run', '--if-due']);
  assert.match(r.told()[0] || '', /far less in it/);
  assert.deepEqual(r.go(['run', '--if-due']), { code: 0, out: '' });
  assert.match(r.go(['list']).out, /FAR LESS[\s\S]*far less in it/);
  // Another kind of problem the same day is said too.
  fs.writeFileSync(path.join(r.src.uploads, 'A.PNG'), 'other');
  if (fs.readdirSync(r.src.uploads).length === 1) return; // a disk that can't have both, like a Mac's
  await new Promise((s) => { setTimeout(s, 1100); });
  r.go(['accept']); r.go(['run']);
  assert.match(r.told()[1] || '', /differ only in capitals: a\.png/);
});

test('an old copy that cannot be removed: said, tried again, and never half there', { skip: noRsync || (process.getuid() === 0 && 'root can remove anything') }, async () => {
  const r = await rig(1);
  r.go(['run']);
  const [one] = names(r.dest);
  // 40 days of copies, the oldest with a folder nobody may write in.
  for (let d = 40; d > 0; d--) fs.cpSync(path.join(r.dest, one), path.join(r.dest, nameOf(Date.now() - d * 24 * HOUR)), { recursive: true });
  fs.rmSync(path.join(r.dest, one), { recursive: true });
  const before = names(r.dest);
  const stuck = before.find((n) => !toKeep([...before, nameOf(Date.now())]).has(n));
  fs.chmodSync(path.join(r.dest, stuck, 'uploads'), 0o500);
  const first = r.go(['run']);
  assert.equal(first.code, 0, first.out);
  assert.match(r.told()[0] || '', /1 old copy couldn't be removed/);
  assert.ok(!names(r.dest).includes(stuck) && names(r.dest).length < 30, 'the others went');
  const left = `.removing-${stuck}`;
  assert.ok(fs.existsSync(path.join(r.dest, left)));
  fs.chmodSync(path.join(r.dest, left, 'uploads'), 0o700);
  await new Promise((s) => { setTimeout(s, 1100); });
  assert.equal(r.go(['run']).code, 0);
  assert.ok(!fs.existsSync(path.join(r.dest, left)));
  assert.equal(r.status().leftover, null);
});

test('what a cut-off run left among the pictures is not trusted', async () => {
  const src = await source(1);
  const dest = temp();
  await makeBackup({ dest, ...src, now: at('2027-01-05') });
  fs.writeFileSync(path.join(src.uploads, 'b.png'), 'picture b');
  await assert.rejects(makeBackup({ dest, ...src, async getUploads(pool) { await src.getUploads(pool); throw new Error('cut off'); }, now: at('2027-01-06') }));
  const waiting = path.join(dest, '.uploads', 'b.png');
  const { atime, mtime } = fs.statSync(waiting);
  fs.writeFileSync(waiting, Buffer.alloc(9)); fs.utimesSync(waiting, atime, mtime);
  const { name } = await makeBackup({ dest, ...src, now: at('2027-01-07') });
  assert.equal(fs.readFileSync(path.join(dest, name, 'uploads', 'b.png'), 'utf8'), 'picture b');
});

test("what's wrong on the server: said in words, and nothing is made there", { skip: noRsync }, async () => {
  const r = await rig(1);
  const db = path.join(r.src.dir, 'yugioh.sqlite');
  fs.renameSync(db, `${db}.aside`);
  assert.match(r.go(['run']).out, /No copy: Couldn't fetch the database: Database error: unable to open database file/);
  assert.ok(!fs.existsSync(db), 'an empty database there would be worse than none');
  assert.deepEqual(names(r.dest), []);
  fs.renameSync(`${db}.aside`, db);
  // A picture that can't be read (not as root, who reads everything): the rest is saved, and it's said.
  if (process.getuid() !== 0) {
    fs.rmSync(path.join(r.root, 'told'), { force: true }); fs.rmSync(path.join(r.state, 'status.json'), { force: true });
    fs.writeFileSync(path.join(r.src.uploads, 'locked.png'), 'x', { mode: 0o000 });
    const res = r.go(['run']);
    assert.equal(res.code, 0, res.out);
    assert.match(r.told()[0] || '', /some pictures couldn't be fetched/);
    const [c] = copiesIn(r.dest);
    assert.deepEqual([c.manifest.counts.accounts, Object.keys(c.manifest.uploads)], [1, ['a.png']]);
  }
});

test('the server is someone@somewhere, and nothing else', () => {
  for (const server of ['', '-oProxyCommand=x@y', 'host', 'a@b c', 'a@b;c']) {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/backup.js', import.meta.url)), 'run'], { encoding: 'utf8', env: { ...process.env, YUGIOH_SERVER: server, YUGIOH_BACKUPS: path.join(temp(), 'x'), YUGIOH_BACKUP_STATE: path.join(temp(), 'x') } });
    assert.deepEqual([r.status, r.stderr], [1, 'Set YUGIOH_SERVER=user@host\n'], server);
  }
});
