import { test as run } from 'node:test';
import assert from 'node:assert/strict';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { mazeGrid, mazeLoops } = await import('../../src/utils/mazeGrid.js').catch(missing);
const test = (name, body) => run(name, { skip: !mazeGrid }, body);

const screen = (width, height) => ({ width, height, zone: height / 12, opponentBottom: height * 12 / 32, myBottom: height - 150 });
const SCREENS = [screen(375, 667), screen(402, 874), screen(1024, 1366), screen(844, 390)];

test('the grid lines run between the rows of both boards, and never bunch up', () => {
  const s = SCREENS[1];
  const { xs, ys } = mazeGrid(s);
  const has = (y) => ys.some((v) => Math.abs(v - y) < 0.5);
  for (const k of [0, 1, 2, 3]) { assert.ok(has(s.opponentBottom - k * s.zone)); assert.ok(has(s.myBottom - k * s.zone)); }
  assert.equal(xs.length, 8);
  for (let i = 1; i < ys.length; i += 1) assert.ok(ys[i] - ys[i - 1] > s.zone * 0.6);
});

test('each pulse travels a closed loop along the lines, turning at every corner', () => {
  for (const s of SCREENS) {
    const grid = mazeGrid(s);
    for (const { points, at, length } of mazeLoops(grid)) {
      assert.deepEqual(points[0], points[points.length - 1]);
      assert.ok(length > 0 && at[0] === 0 && at[at.length - 1] === 1);
      points.forEach((p, i) => {
        assert.ok(grid.xs.includes(p.x) && grid.ys.includes(p.y));
        if (!i) return;
        const prev = points[i - 1];
        assert.ok((p.x === prev.x) !== (p.y === prev.y), 'one direction at a time');
        assert.ok(at[i] > at[i - 1]);
        assert.equal(p.y === prev.y, i % 2 === 1, 'across, then up or down');
      });
    }
  }
});
