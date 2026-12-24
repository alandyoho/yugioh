import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOG, createTokens, tokenFiles } from '../src/tokens.js';
import { applyDeckRequest } from '../src/duelDecks.js';

test('the Token list: unique keys and picture links only to the two sources', () => {
  assert.ok(CATALOG.length >= 150);
  assert.equal(new Set(CATALOG.map((t) => t.key)).size, CATALOG.length);
  for (const t of CATALOG) {
    assert.match(t.key, /^(ygo|yp)-[a-z0-9-]+$/);
    assert.match(t.full, /^https:\/\/(images\.ygoprodeck\.com|img\.yugipedia\.com)\//);
  }
  assert.ok(CATALOG.some((t) => t.name === 'Sheep Token (1)'));
  assert.ok(CATALOG.some((t) => t.name === 'Token: Kaiba and Blue-Eyes White Dragon'));
});

test('only Tokens whose pictures are saved are offered, and a deck gets its pick when dealt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-'));
  const sheep = CATALOG.find((t) => t.name === 'Sheep Token (1)');
  const kaiba = CATALOG.find((t) => t.from === 'Yugipedia');
  const tokens = createTokens(dir);
  assert.deepEqual(tokens.list(), []);
  fs.writeFileSync(path.join(dir, tokenFiles(sheep).file), 'x');
  fs.writeFileSync(path.join(dir, tokenFiles(sheep).small), 'x');
  fs.writeFileSync(path.join(dir, tokenFiles(kaiba).file), 'x');
  assert.deepEqual(tokens.list().map((t) => [t.key, t.small]), [[sheep.key, tokenFiles(sheep).small], [kaiba.key, tokenFiles(kaiba).file]]);
  assert.equal(tokens.picture('ygo-nope'), null);
  assert.equal(tokens.picture({ key: sheep.key }), null);

  const deck = { token: sheep.key, mainDeck: [{ id: 1, name: 'Battle Ox', quantity: 3, desc: '' }], extraDeck: [] };
  const room = { host: 'yugi', opponent: 'kaiba', hostBoard: { hand: [] }, guestBoard: { hand: [] }, duel: { startedAt: 1 } };
  const out = applyDeckRequest({ room, stored: null, username: 'yugi', request: { op: 'start', deck: 'D' }, loadDeck: () => deck, rules: () => [], tokenPicture: tokens.picture });
  assert.deepEqual(out.room.hostBoard.token, { key: sheep.key, name: 'Sheep Token (1)', file: tokenFiles(sheep).file, small: tokenFiles(sheep).small });
  const plain = applyDeckRequest({ room: structuredClone(room), stored: null, username: 'yugi', request: { op: 'start', deck: 'D' }, loadDeck: () => ({ ...deck, token: undefined }), rules: () => [], tokenPicture: tokens.picture });
  assert.equal(plain.room.hostBoard.token, null);
  fs.rmSync(dir, { recursive: true });
});
