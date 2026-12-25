// Publishes an over-the-air update for the iPhone app (served by src/updates.js).
//
//   node scripts/publish-update.mjs --export <dir> --out <updatesDir> --runtime 1 --config <app.json> [--message "..."]
//
// <dir> is the output of `npx expo export --platform ios` (run with the same EXPO_PUBLIC_API_URL as
// the TestFlight build). <updatesDir> is the game server's <dataDir>/updates (or a copy of it to
// rsync there). <app.json> is `npx expo config --type public --json`, the config the update runs
// with (Constants.expoConfig). Files are stored by content hash, so a phone downloads only what
// changed (usually just the JS bundle).
//
// The runtime version must match the app's native code: bump it in app.json (and make a new
// TestFlight build) whenever a native module is added or upgraded.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
for (const need of ['export', 'out', 'runtime', 'config']) if (!args[need]) { console.error(`missing --${need}`); process.exit(2); }
const platform = 'ios';
const exportDir = path.resolve(args.export);
const outDir = path.resolve(args.out);

const metadata = JSON.parse(fs.readFileSync(path.join(exportDir, 'metadata.json'), 'utf8'));
const files = metadata.fileMetadata && metadata.fileMetadata[platform];
if (!files || !files.bundle) { console.error(`no ${platform} bundle in ${exportDir}/metadata.json`); process.exit(1); }
const config = JSON.parse(fs.readFileSync(args.config, 'utf8'));
const expoClient = config.expo || config;
if (String(expoClient.runtimeVersion) !== String(args.runtime)) {
  console.error(`app config's runtimeVersion is ${JSON.stringify(expoClient.runtimeVersion)}, not ${args.runtime}`);
  process.exit(1);
}

const sha256 = (data) => crypto.createHash('sha256').update(data);
const base64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', json: 'application/json' };

fs.mkdirSync(path.join(outDir, 'files'), { recursive: true });
let copied = 0;
// Stores a file by its content; returns its manifest entry.
function store(rel, ext, contentType) {
  const data = fs.readFileSync(path.join(exportDir, rel));
  const digest = sha256(data).digest();
  const name = `${digest.toString('hex')}.${ext}`;
  const dest = path.join(outDir, 'files', name);
  if (!fs.existsSync(dest)) { fs.writeFileSync(`${dest}.tmp`, data); fs.renameSync(`${dest}.tmp`, dest); copied++; }
  return {
    hash: base64url(digest),
    // The asset's key is its md5, as the bundle's asset registry names it.
    key: crypto.createHash('md5').update(data).digest('hex'),
    contentType,
    fileExtension: `.${ext}`,
    // Relative to the manifest's address (/updates/manifest).
    url: `files/${name}`,
  };
}

const launchAsset = store(files.bundle, 'bundle', 'application/javascript');
const assets = files.assets.map((a) => store(a.path, a.ext, TYPES[a.ext] || 'application/octet-stream'));
const createdAt = new Date().toISOString();
const manifest = {
  id: crypto.randomUUID(),
  createdAt,
  runtimeVersion: String(args.runtime),
  launchAsset,
  assets,
  metadata: { message: args.message || '' },
  extra: { expoClient },
};
const dir = path.join(outDir, platform, String(args.runtime));
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${createdAt.replace(/[:.]/g, '-')}-${manifest.id}.json`);
fs.writeFileSync(`${file}.tmp`, JSON.stringify(manifest));
fs.renameSync(`${file}.tmp`, file);
console.log(JSON.stringify({ id: manifest.id, createdAt, runtimeVersion: manifest.runtimeVersion, assets: assets.length, newFiles: copied, manifest: path.relative(outDir, file) }));
