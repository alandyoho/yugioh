import { test as run } from 'node:test';
import assert from 'node:assert/strict';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { boardTiles, cardScale, tileGap, CARD } = await import('../../src/utils/boardTiles.js').catch(missing);
const test = (name, body) => run(name, { skip: !boardTiles }, body);

const SCREENS = [[402, 874], [375, 667], [430, 932]];

test("the field's tiles stay on the screen and never touch each other", () => {
  for (const [width, height] of SCREENS) {
    const tiles = boardTiles({ width, height, zone: height / 12, opponentBottom: height * 12 / 32, myBottom: height - 150 });
    assert.equal(tiles.length, 30); // 14 zones and a Banished pile for each player
    for (const t of tiles) assert.ok(t.x > 0 && t.x + t.width < width);
    tiles.forEach((a, i) => tiles.slice(i + 1).forEach((b) => {
      const apart = a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y;
      assert.ok(apart, `${width}x${height}: ${JSON.stringify([a, b])}`);
    }));
  }
});

test('a card fits on its tile', () => {
  for (const [w, h] of SCREENS) {
    const space = { width: w / 7.1, height: h / 12 };
    const scale = cardScale(space);
    assert.ok(scale > 0.5 && scale <= 1);
    assert.ok(CARD.width * scale < space.width - tileGap(space.width));
    assert.ok(CARD.height * scale < space.height - tileGap(space.width));
  }
});
