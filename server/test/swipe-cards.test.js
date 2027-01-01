import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// src/components/SwipeCards.js draws pictures, so only its rule is loaded here. The phone app's code
// isn't next to the server on the Pi: skipped there.
const file = new URL('../../src/components/SwipeCards.js', import.meta.url);
const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
const body = source && source.slice(source.indexOf('export function swipeTarget'), source.indexOf('export default class'));
const { swipeTarget } = body ? await import(`data:text/javascript,${encodeURIComponent(body)}`) : {};

test('a swipe over an enlarged card goes one card on, and stops at the ends', { skip: !source && 'the phone code is not here' }, () => {
  const at = (more) => swipeTarget({ index: 3, count: 10, dx: 0, vx: 0, width: 350, ...more });
  assert.equal(at({ dx: -120 }), 4);
  assert.equal(at({ dx: 120 }), 2);
  assert.equal(at({ dx: -40 }), 3, 'a short, slow drag comes back');
  assert.equal(at({ dx: -40, vx: -0.8 }), 4, 'a quick flick counts');
  assert.equal(at({ dx: -120, index: 9 }), 9);
  assert.equal(at({ dx: 120, index: 0 }), 0);
});
