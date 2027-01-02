// Over-the-air updates for the iPhone app (the expo-updates protocol, version 1).
//
//   GET /updates/manifest        the newest update for the phone's runtime version
//   GET /updates/files/:name     one of its files (the JS bundle, pictures, sounds)
//
// The phone asks on launch (app.json "updates.url"), with these headers:
//   expo-platform: ios, expo-runtime-version: "1", expo-current-update-id: <uuid>.
// It runs a new update only if its runtime version matches the app's native code, and falls
// back to the code built into the app if an update fails to load.
//
// Updates are published by scripts/publish-update.mjs into <dataDir>/updates:
//   updates/<platform>/<runtimeVersion>/<createdAt>-<id>.json   one manifest per update
//   updates/files/<sha256 hex>.<ext>                            every file, by its content
// The newest manifest for the platform and runtime version is served. To roll back, publish
// the older code again (a phone never moves to an update older than the one it runs).
import fs from 'node:fs';
import { sendFile } from './sendFile.js';
import path from 'node:path';

const TYPES = { bundle: 'application/javascript', js: 'application/javascript', hbc: 'application/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', json: 'application/json' };
export const contentTypeFor = (ext) => TYPES[String(ext).replace(/^\./, '').toLowerCase()] || 'application/octet-stream';

// The newest manifest for this platform and runtime version, or null.
export function latestManifest(updatesDir, platform, runtimeVersion) {
  if (!/^[a-z]+$/.test(platform || '') || !/^[\w.-]+$/.test(runtimeVersion || '')) return null;
  const dir = path.join(updatesDir, platform, runtimeVersion);
  let names;
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return null; }
  // Names start with the publish time (ISO, so they sort by time).
  names.sort();
  for (let i = names.length - 1; i >= 0; i--) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, names[i]), 'utf8')); } catch { /* a half-written file: try the one before */ }
  }
  return null;
}

// A multipart/mixed body with one JSON part.
function multipart(name, json) {
  const boundary = `update-${Math.random().toString(36).slice(2)}`;
  const body = [
    `--${boundary}`,
    `Content-Disposition: form-data; name="${name}"`,
    'Content-Type: application/json; charset=utf-8',
    '',
    JSON.stringify(json),
    `--${boundary}--`,
    '',
  ].join('\r\n');
  return { boundary, body };
}

// Answers /updates/* requests; returns false for any other path.
export function handleUpdates(req, res, url, updatesDir) {
  if (!url.pathname.startsWith('/updates/')) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return true; }

  if (url.pathname === '/updates/manifest') {
    const platform = String(req.headers['expo-platform'] || url.searchParams.get('platform') || '');
    const runtimeVersion = String(req.headers['expo-runtime-version'] || url.searchParams.get('runtime-version') || '');
    const protocol = Number(req.headers['expo-protocol-version'] || 0);
    const manifest = latestManifest(updatesDir, platform, runtimeVersion);
    const headers = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' };
    if (!manifest) {
      // Nothing published for this runtime: the phone keeps the code it has.
      res.writeHead(protocol >= 1 ? 204 : 404, headers);
      res.end();
      return true;
    }
    const current = String(req.headers['expo-current-update-id'] || '').toLowerCase();
    const { boundary, body } = protocol >= 1 && current === manifest.id.toLowerCase()
      ? multipart('directive', { type: 'noUpdateAvailable' })
      : multipart('manifest', manifest);
    res.writeHead(200, { ...headers, 'content-type': `multipart/mixed; boundary=${boundary}` });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  }

  const file = url.pathname.match(/^\/updates\/files\/([0-9a-f]{64})\.([a-z0-9]{1,8})$/);
  if (file) {
    const full = path.join(updatesDir, 'files', `${file[1]}.${file[2]}`);
    let stat;
    try { stat = fs.statSync(full); } catch { res.writeHead(404); res.end(); return true; }
    // A file's name is its content's hash, so it never changes.
    res.writeHead(200, { 'content-type': contentTypeFor(file[2]), 'content-length': stat.size, 'cache-control': 'public, max-age=31536000, immutable' });
    if (req.method === 'HEAD') { res.end(); return true; }
    sendFile(full, res);
    return true;
  }
  res.writeHead(404); res.end();
  return true;
}
