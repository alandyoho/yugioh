import { test as run } from 'node:test';
import assert from 'node:assert/strict';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { driftCards, CARD_COUNT, pictureLevel } = await import('../../src/utils/driftCards.js').catch(missing);
const test = (name, body) => run(name, { skip: !driftCards }, body);

const SCREENS = [{ width: 375, height: 667 }, { width: 402, height: 874 }, { width: 1024, height: 1366 }];

test('drifting cards repeat a whole number of times, so the loop has no seam', () => {
  for (const card of driftCards(SCREENS[1])) {
    for (const n of [card.climbs, card.turnX.turns, card.turnY.turns]) assert.ok(Number.isInteger(n));
    assert.ok(card.climbs >= 1);
  }
});

test('a card starts and ends its climb off the screen', () => {
  for (const screen of SCREENS) for (const card of driftCards(screen)) {
    const reach = Math.hypot(card.width, card.height);
    assert.ok(card.from >= screen.height + (reach - card.height) / 2);
    assert.ok(card.to + card.height / 2 + reach / 2 <= 0);
  }
});

test('cards fill the screen from side to side, with the nearest drawn last', () => {
  for (const screen of SCREENS) {
    const cards = driftCards(screen);
    assert.equal(cards.length, CARD_COUNT);
    for (let i = 0; i < 4; i += 1) {
      const inQuarter = cards.filter((c) => Math.min(3, Math.max(0, Math.floor(((c.left + c.width / 2) / screen.width) * 4))) === i);
      assert.ok(inQuarter.length >= CARD_COUNT / 8, `quarter ${i} of ${screen.width}: ${inQuarter.length}`);
    }
    for (let i = 1; i < cards.length; i += 1) assert.ok(cards[i].width >= cards[i - 1].width);
  }
});

test('a turned card is drawn from a smaller copy of its picture, never past the smallest', () => {
  const at = (turnY, turnX = 0) => pictureLevel({ pixels: 400, across: 400, turnX, turnY, last: 3 });
  assert.equal(at(0), 0);
  assert.ok(at(Math.PI / 3) < 1e-9); // half as wide: still the full picture
  assert.ok(Math.abs(at(Math.acos(0.25)) - 1) < 1e-9); // a quarter as wide: the half-size copy
  assert.ok(at(1.45) > at(1.35) && at(1.35) > at(1.2));
  assert.equal(at(Math.PI / 2), 3); // edge-on
  assert.equal(at(Math.PI), 0); // seen from behind, but flat
  assert.ok(at(1.2, 0.8) > at(1.2));
  assert.equal(pictureLevel({ pixels: 200, across: 400, turnX: 0, turnY: 0, last: 3 }), 0); // drawn larger than it is
});
