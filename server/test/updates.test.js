import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { handleUpdates } from '../src/updates.js';

const SCRIPT = new URL('../scripts/publish-update.mjs', import.meta.url).pathname;

// A fake `expo export`: a bundle and one picture.
function fakeExport(dir, code) {
  fs.mkdirSync(path.join(dir, '_expo/static/js/ios'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, '_expo/static/js/ios/index-1.hbc'), code);
  fs.writeFileSync(path.join(dir, 'assets/abc'), 'png bytes');
  fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ version: 0, bundler: 'metro', fileMetadata: { ios: { bundle: '_expo/static/js/ios/index-1.hbc', assets: [{ path: 'assets/abc', ext: 'png' }] } } }));
}
function publish(root, code) {
  const exp = fs.mkdtempSync(path.join(root, 'export-'));
  fakeExport(exp, code);
  fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ name: 'Dungeon Dice', runtimeVersion: '1' }));
  return JSON.parse(execFileSync('node', [SCRIPT, '--export', exp, '--out', path.join(root, 'updates'), '--runtime', '1', '--config', path.join(root, 'app.json')]).toString());
}
async function serve(updatesDir) {
  const server = http.createServer((req, res) => { if (!handleUpdates(req, res, new URL(req.url, 'http://x'), updatesDir)) { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
const ask = (base, headers = {}) => fetch(`${base}/updates/manifest`, { headers: { 'expo-protocol-version': '1', 'expo-platform': 'ios', 'expo-runtime-version': '1', ...headers } });
const part = async (res) => {
  const type = res.headers.get('content-type');
  const boundary = type.match(/boundary=(.+)$/)[1];
  const body = await res.text();
  const chunk = body.split(`--${boundary}`)[1];
  const [head, json] = chunk.split('\r\n\r\n');
  return { name: head.match(/name="([^"]+)"/)[1], json: JSON.parse(json.trim()) };
};

test('nothing published: 204, so the phone keeps its code', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  const { server, base } = await serve(path.join(root, 'updates'));
  try {
    const res = await ask(base);
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('expo-protocol-version'), '1');
  } finally { server.close(); }
});

test('the newest update is served, its files match their hashes, and a phone on it gets "no update"', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  publish(root, 'old code');
  await new Promise((r) => setTimeout(r, 5));
  const newest = publish(root, 'new code');
  const { server, base } = await serve(path.join(root, 'updates'));
  try {
    const res = await ask(base);
    assert.equal(res.status, 200);
    const { name, json } = await part(res);
    assert.equal(name, 'manifest');
    assert.equal(json.id, newest.id);
    assert.equal(json.runtimeVersion, '1');
    assert.equal(json.extra.expoClient.name, 'Dungeon Dice');
    for (const asset of [json.launchAsset, ...json.assets]) {
      const file = await fetch(new URL(asset.url, `${base}/updates/manifest`));
      assert.equal(file.status, 200);
      const data = Buffer.from(await file.arrayBuffer());
      assert.equal(crypto.createHash('sha256').update(data).digest('base64url'), asset.hash);
      assert.equal(crypto.createHash('md5').update(data).digest('hex'), asset.key);
    }
    assert.equal(Buffer.from(await (await fetch(new URL(json.launchAsset.url, `${base}/updates/manifest`))).arrayBuffer()).toString(), 'new code');
    const same = await part(await ask(base, { 'expo-current-update-id': newest.id }));
    assert.deepEqual(same, { name: 'directive', json: { type: 'noUpdateAvailable' } });
  } finally { server.close(); }
});

test('another runtime version gets nothing, and file names are checked', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  publish(root, 'code');
  const { server, base } = await serve(path.join(root, 'updates'));
  try {
    assert.equal((await ask(base, { 'expo-runtime-version': '2' })).status, 204);
    assert.equal((await ask(base, { 'expo-runtime-version': '../..' })).status, 204);
    assert.equal((await fetch(`${base}/updates/files/..%2F..%2Fapp.json`)).status, 404);
  } finally { server.close(); }
});
