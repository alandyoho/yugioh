import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// src/components/SwipeCards.js draws pictures, so only its rule is loaded here.
const source = fs.readFileSync(new URL('../../src/components/SwipeCards.js', import.meta.url), 'utf8');
const body = source.slice(source.indexOf('export function swipeTarget'), source.indexOf('export default class'));
const { swipeTarget } = await import(`data:text/javascript,${encodeURIComponent(body)}`);

test('a swipe over an enlarged card goes one card on, and stops at the ends', () => {
  const at = (more) => swipeTarget({ index: 3, count: 10, dx: 0, vx: 0, width: 350, ...more });
  assert.equal(at({ dx: -120 }), 4);
  assert.equal(at({ dx: 120 }), 2);
  assert.equal(at({ dx: -40 }), 3, 'a short, slow drag comes back');
  assert.equal(at({ dx: -40, vx: -0.8 }), 4, 'a quick flick counts');
  assert.equal(at({ dx: -120, index: 9 }), 9);
  assert.equal(at({ dx: 120, index: 0 }), 0);
});
